"""A local stream of actions, observations and immutable forecast receipts.

Minute 0 is the beginning of the supplied history. Sensor times denote bin
ends, action times denote interval starts. Recording, prediction and scoring
are independent operations. The journal can contain private measurements.
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass, replace
from math import isfinite

from .dynamics import Dynamics
from .observer import ACTIVITIES, PUBLIC_SHA256, Memory, Observer

STEP = 5
MAX_MINUTES = 31 * 1440
LIMITS = (150.0, 60.0, 75.0)
SIGNALS = ("glucose", "pulse")


def _finite(x):
    return type(x) in (int, float) and isfinite(x)


def _boundary(t):
    if type(t) is not int or t % STEP or not 0 <= t <= MAX_MINUTES:
        raise ValueError("Expected an elapsed five-minute boundary within 31 days")


def _interval(start, duration):
    if not (
        _finite(start)
        and _finite(duration)
        and 0 <= start < start + duration <= MAX_MINUTES
    ):
        raise ValueError("Expected a positive interval in the recording")


@dataclass(frozen=True)
class Meal:
    start: float
    duration: float
    carbs: float
    fat: float
    protein: float

    def __post_init__(self):
        _interval(self.start, self.duration)
        if not all(
            _finite(d) and 0 <= d <= limit
            for d, limit in zip(self.amounts, LIMITS, strict=True)
        ):
            raise ValueError(
                "Enter a supported dose in grams. Limits are 150, 60 and 75 per start bin"
            )

    @property
    def amounts(self):
        return self.carbs, self.fat, self.protein


@dataclass(frozen=True)
class Activity:
    start: float
    duration: float
    kind: str

    def __post_init__(self):
        _interval(self.start, self.duration)
        if self.kind not in ACTIVITIES:
            raise ValueError("Unknown movement or sleep type")


@dataclass(frozen=True)
class Point:
    end: int
    glucose: float
    pulse: float
    glucose_radius: float
    pulse_radius: float


@dataclass(frozen=True)
class Forecast:
    serial: int
    at: int
    with_plan: bool
    points: tuple[Point, ...]
    notes: tuple[str, ...]
    model: str = PUBLIC_SHA256


@dataclass(frozen=True)
class Score:
    serial: int
    at: int
    end: int
    received: int
    signal: str
    estimate: float
    measured: float

    @property
    def error(self):
        """Signed error, prediction minus first measurement."""
        return self.estimate - self.measured


def _inputs(actions, t, *, keep_motion=True):
    grams = [0.0] * 3
    movement = [0.0] * len(ACTIVITIES)
    for event in actions:
        stop = event.start + event.duration
        overlap = min(stop, t + STEP) - max(event.start, t)
        if overlap <= 0:
            continue
        if isinstance(event, Meal):
            for j, g in enumerate(event.amounts):
                grams[j] += g * (overlap / event.duration)
        elif keep_motion:
            j = ACTIVITIES.index(event.kind)
            movement[j] = min(1.0, movement[j] + overlap / STEP)
    return grams, movement


def _valid(events):
    totals = {}
    for action in events:
        if isinstance(action, Meal):
            bucket = totals.setdefault(int(action.start // STEP), [0.0] * 3)
            for i, g in enumerate(action.amounts):
                bucket[i] += g
                if bucket[i] > LIMITS[i] + 1e-8:
                    raise ValueError(
                        "Combined meals exceed an onset limit in a five-minute bin"
                    )


class Timeline:
    """Single virtual person, local population model, no automatic weight fitting.

    Use post() to insert, revise or retract a named action at the current
    receipt time. Use observe() for one or both sensors, advance() to move
    time forward and issue() to store a prediction. fork() makes an isolated
    branch. Do not identify a real person in the action keys.
    """

    def __init__(self, start_minute: int, *, diary=(True, True)):
        if (
            type(start_minute) is not int
            or not 0 <= start_minute < 1440
            or start_minute % STEP
        ):
            raise ValueError("Start on a local five-minute boundary within one day")
        if len(diary) != 2 or not all(type(k) is bool for k in diary):
            raise ValueError("Set two flags for diet and movement diary availability")
        self._start = start_minute
        self._diary = tuple(diary)
        self._model = Observer.public()
        self._time = 0
        self._synthetic_through = 0
        self._actions = {}
        self._pairs = {}
        self._states = [Memory.blank()]
        self._archive = []
        self._scored = []
        self._pending = {}
        self._journal = []

    @property
    def time(self):
        return self._time

    @property
    def synthetic_through(self):
        """End of an explicitly marked simulated prefix, or zero if unmarked.

        An absent label cannot establish that any subsequent entry is genuine.
        """
        return self._synthetic_through

    def mark_simulated(self):
        """Label the entire history so far, including any assumed readings."""
        self._synthetic_through = self.time

    @property
    def forecasts(self):
        return tuple(self._archive)

    @property
    def scores(self):
        return tuple(self._scored)

    @property
    def actions(self):
        return self._actions.copy()

    def fork(self):
        """Share immutable prefix values. No edits, scores or issues cross branches."""
        other = object.__new__(Timeline)
        other.__dict__ = self.__dict__.copy()
        for attr in (
            "_actions",
            "_pairs",
            "_states",
            "_archive",
            "_scored",
            "_pending",
            "_journal",
        ):
            setattr(other, attr, getattr(self, attr).copy())
        return other

    def _rewind(self, start):
        # Checkpoint at index k excludes the interval beginning at k*STEP.
        del self._states[int(start // STEP) + 1 :]

    def post(self, key: str, action: Meal | Activity | None):
        """An existing key replaces a plan, None retracts it. Preserve old forecasts."""
        if type(key) is not str or not key.strip() or len(key) > 120:
            raise ValueError("Choose a short nonempty event key")
        if action is not None and not isinstance(action, (Meal, Activity)):
            raise ValueError("Expected a meal, an activity or a retraction")
        before = self._actions.get(key)
        next_actions = self._actions.copy()
        if action is None:
            if before is None:
                raise ValueError("No action to retract")
            del next_actions[key]
        else:
            if not self._diary[int(isinstance(action, Activity))]:
                raise ValueError("The requested log is disabled")
            next_actions[key] = action
            _valid(next_actions.values())
        earliest = min(e.start for e in (before, action) if e is not None)
        self._rewind(earliest)
        self._actions = next_actions
        name = (
            "remove"
            if action is None
            else "meal"
            if isinstance(action, Meal)
            else "activity"
        )
        self._journal.append((self.time, name, key, asdict(action) if action else {}))

    def observe(self, end: int, *, glucose=None, pulse=None):
        """Associate the first available value with any prediction of its bin.

        This accepts partial and delayed reports. Duplicate observations are
        rejected, so a new arrival cannot silently rewrite a prior score.
        """
        _boundary(end)
        if not STEP <= end <= self.time or (glucose is None and pulse is None):
            raise ValueError("Use a completed measurement bin and at least one sensor")
        pair = list(self._pairs.get(end, (None, None)))
        updates = []
        for i, value in enumerate((glucose, pulse)):
            if value is None:
                continue
            if pair[i] is not None:
                raise ValueError("Measurement already received")
            bounds = ((40, 400), (35, 220))[i]
            if not _finite(value) or not bounds[0] <= value <= bounds[1]:
                raise ValueError("Reading outside the source filters")
            pair[i] = value
            updates.append(i)
        new = []
        for i in updates:
            key = end, i
            for serial, at, estimate in self._pending.pop(key, ()):
                new.append(
                    Score(serial, at, end, self.time, SIGNALS[i], estimate, pair[i])
                )
        self._scored.extend(new)
        self._pairs[end] = tuple(pair)
        self._rewind(end - STEP)
        self._journal.append(
            (
                self.time,
                "observe",
                None,
                {"end": end, "glucose": glucose, "pulse": pulse},
            )
        )
        return tuple(new)

    def _step(
        self,
        state,
        t,
        actions,
        *,
        history=False,
        with_plan=False,
        motion="plan",
        stop=0,
    ):
        g, m = _inputs(actions, t, keep_motion=history or with_plan)
        y = self._pairs.get(t + STEP) if history else None
        if y is not None:
            y = tuple(float("nan") if v is None else v for v in y)
        known = self._diary if history or with_plan else (False, False)
        if not history and motion != "plan":
            if motion == "reverse":
                _, m = _inputs(actions, self.time + stop - t - STEP)
            elif motion == "delay10" and t >= self.time + 10:
                _, m = _inputs(actions, t - 10)
            else:
                m = [0.0] * len(ACTIVITIES)
                if motion == "withheld":
                    known = (known[0], False)
        return self._model.advance(
            state, self._start + t, grams=g, activity=m, known=known, observed=y
        )

    def _refresh(self):
        for t in range((len(self._states) - 1) * STEP, self.time, STEP):
            state, _ = self._step(
                self._states[-1], t, self._actions.values(), history=True
            )
            self._states.append(state)

    def advance(self, through: int):
        """Set receipt time. No new information is inferred from a time advance."""
        _boundary(through)
        if through < self.time:
            raise ValueError(
                "Reconstruct an earlier prefix instead of backdating an arrival"
            )
        self._time = through

    def _warnings(self, events):
        recent = [
            self._pairs.get(t, (None, None))
            for t in range(self.time - 115, self.time + 1, STEP)
        ]
        notes = []
        if (
            self.time < 120
            or None in recent[-1]
            or any(sum(v[k] is not None for v in recent) < 18 for k in range(2))
        ):
            notes.append("insufficient_sensor_history")
        if any(isinstance(z, Meal) and z.duration != 15 for z in events):
            notes.append("custom_intake_duration")
        if any(isinstance(z, Meal) and z.start % STEP for z in events):
            notes.append("sub_bin_intake")
        return notes

    def _predict(self, minutes, with_plan, motion):
        if (
            type(minutes) is not int
            or minutes % STEP
            or not STEP <= minutes <= 120
            or type(with_plan) is not bool
        ):
            raise ValueError(
                "Choose a 5–120 minute horizon in five-minute steps and a Boolean policy"
            )
        if self.time + minutes > MAX_MINUTES:
            raise ValueError("Forecast ends beyond day 31")
        self._refresh()
        state = self._states[-1]
        events = tuple(
            e
            for e in self._actions.values()
            if e.start < self.time + (minutes if with_plan else 0)
        )
        notes = self._warnings(events)
        points = []
        for t in range(self.time, self.time + minutes, STEP):
            state, dist = self._step(
                state,
                t,
                events,
                with_plan=with_plan,
                motion=motion,
                stop=self.time + minutes,
            )
            mu, half = dist.mean[0], dist.radius[0]
            if not all(isfinite(v) for v in (*mu, *half)):
                raise ValueError("Nonfinite forecast")
            if (
                not (40 <= mu[0] <= 400 and 35 <= mu[1] <= 220)
                and "outside_sensor_range" not in notes
            ):
                notes.append("outside_sensor_range")
            points.append(
                Point(
                    t + STEP, float(mu[0]), float(mu[1]), float(half[0]), float(half[1])
                )
            )

        if motion != "plan":
            notes.append("motion_" + motion)
        return Forecast(0, self.time, with_plan, tuple(points), tuple(notes))

    def project(
        self,
        minutes: int = 60,
        *,
        model: Dynamics | None = None,
        with_plan: bool = True,
        motion: str = "plan",
    ):
        """Make a comparison without issuing or scoring a forecast.

        A local model starts from a blank memory and replays this person's
        current history. Motion may be plan, reverse, delay10 or withheld.
        These alternatives keep meals and past actions fixed. Reversal is
        over the supplied horizon. The returned forecast always has serial 0.
        """
        if motion not in ("plan", "reverse", "delay10", "withheld") or (
            motion != "plan" and not with_plan
        ):
            raise ValueError("Choose a motion schedule with the future plan enabled")
        if model is None:
            return self._predict(minutes, with_plan, motion)
        if not isinstance(model, Dynamics):
            raise TypeError("Load a Dynamics model before comparing")
        copy = self.fork()
        copy._states = [Memory.blank()]
        copy._model = model.observer
        result = copy._predict(minutes, with_plan, motion)
        return replace(
            result,
            model=model.pin,
            notes=(*result.notes, "local_model", model.source + "_training"),
        )

    def issue(self, minutes: int = 120, *, with_plan: bool = False):
        """Forecast without future measurements and archive exactly what was issued.

        With the future hidden, only portions of meals started before issue
        continue. Known future activities are included only with with_plan=True.
        """
        serial = len(self._archive) + 1
        result = replace(self._predict(minutes, with_plan, "plan"), serial=serial)
        for row in result.points:
            for col, value in enumerate((row.glucose, row.pulse)):
                key = row.end, col
                self._pending[key] = (
                    *self._pending.get(key, ()),
                    (serial, self.time, value),
                )
        self._archive.append(result)
        self._journal.append(
            (self.time, "issue", None, {"minutes": minutes, "with_plan": with_plan})
        )
        return result

    def personal(self, *, measured: bool = False):
        """Replay experimental updates from this person's measured records.

        Call with measured=True only for an observed journal. This is an
        explicit assertion by the caller, never inferred from sensor values.
        Simulated prefixes disable personal learning for the entire journal.
        Returns the first eligible forecast per sensor, issue time and lead
        with its original and local estimates, including unresolved targets.
        Plans and histories with insufficient recent measurements are skipped.
        No state in the original journal changes. See learning.personal.
        """
        if self.synthetic_through:
            raise ValueError("Simulated prefixes cannot train a personal readout")
        if measured is not True:
            raise ValueError("Confirm an observed journal with measured=True")
        from .personal import _review

        return _review(self._start, self._journal, self._archive)

    def dump(self):
        """Return a private JSON checkpoint. May contain all entered measurements."""
        return json.dumps(
            {
                "format": "hwm.timeline/1",
                "model": PUBLIC_SHA256,
                "start": self._start,
                "diary": self._diary,
                "through": self.time,
                "entries": self._journal,
                **(
                    {"synthetic_through": self.synthetic_through}
                    if self.synthetic_through
                    else {}
                ),
            },
            ensure_ascii=False,
            separators=(",", ":"),
            allow_nan=False,
        )

    @classmethod
    def load(cls, text: str, *, through: int | None = None):
        """Replay an own checkpoint with the same model. Stop at any earlier receipt time."""
        if not isinstance(text, str) or len(text) > 8_000_000:
            raise ValueError("Expected a local journal under 8 MB")
        try:
            data = json.loads(text)
            if data["format"] != "hwm.timeline/1" or data["model"] != PUBLIC_SHA256:
                raise ValueError("Unsupported journal or model")
            _boundary(data["through"])
            cutoff = data["through"] if through is None else through
            _boundary(cutoff)
            if cutoff > data["through"]:
                raise ValueError("Cutoff after the journal")
            result = cls(data["start"], diary=data["diary"])
            if "synthetic_through" in data:
                synthetic = data["synthetic_through"]
                _boundary(synthetic)
                if not 0 < synthetic <= data["through"]:
                    raise ValueError("Invalid synthetic history range")
                result._synthetic_through = min(cutoff, synthetic)
            last = 0
            for at, kind, key, payload in data["entries"]:
                _boundary(at)
                if not last <= at <= data["through"]:
                    raise ValueError("Out-of-order receipt time")
                last = at
                if at > cutoff:
                    continue
                result.advance(at)
                if kind == "issue" and key is None:
                    result.issue(**payload)
                elif kind == "observe" and key is None:
                    result.observe(**payload)
                elif kind == "meal":
                    result.post(key, Meal(**payload))
                elif kind == "activity":
                    result.post(key, Activity(**payload))
                elif kind == "remove" and payload == {}:
                    result.post(key, None)
                else:
                    raise ValueError("Invalid journal action")
            result.advance(cutoff)
            return result
        except (KeyError, TypeError, OverflowError) as exc:
            raise ValueError("Malformed timeline journal") from exc
