"""One-hour stochastic meal world with immutable prefixes and local branching.

See docs/61-passage.md. Predictions concern a sensor on a five-minute grid.
These experimental models are not intended for individual care or alerts.
"""

from __future__ import annotations

import json
from collections.abc import Callable, Iterable
from dataclasses import dataclass, replace
from functools import lru_cache
from importlib.resources import files
from math import erfc, isfinite, sqrt
from numbers import Real

import numpy as np

from . import _passage as core

TIMES = tuple(range(5, 61, 5))
LIMITS = (150.0, 60.0, 75.0)
MEMORIES = ("full", "adjacent", "independent")


def _number(x):
    return isinstance(x, Real) and not isinstance(x, bool) and isfinite(x)


def _reading(x):
    return _number(x) and 40 <= x <= 400


@dataclass(frozen=True)
class Portion:
    """Uniform rate. Start and duration in minutes, nutrients in grams."""

    at: float
    minutes: float
    carbs: float
    fat: float = 0
    protein: float = 0

    def __post_init__(self):
        if not all(_number(x) for x in (self.at, self.minutes, *self.grams)):
            raise ValueError("Expected finite time and nutrients")
        if not 0 <= self.at <= 120 or not 1 <= self.minutes <= 120:
            raise ValueError("Expected a start in 0–120 and duration in 1–120 minutes")
        if min(self.grams) < 0:
            raise ValueError("Negative nutrient amount")

    @property
    def grams(self):
        return self.carbs, self.fat, self.protein


def _schedule(plan):
    items = tuple(plan)
    if len(items) > 500 or not all(isinstance(m, Portion) for m in items):
        raise ValueError("Supply a sequence of up to 500 portions")
    if any(
        sum(m.grams[j] for m in items) > limit + 1e-9 for j, limit in enumerate(LIMITS)
    ):
        raise ValueError("Beyond the 150/60/75 g carbohydrate/fat/protein limits")
    return tuple(sorted(items, key=lambda m: m.at))


def _delivered(items, t):
    return tuple(
        sum(m.grams[j] * min(1.0, max(0.0, (t - m.at) / m.minutes)) for m in items)
        for j in range(3)
    )


def _same_past(previous, proposed, minute):
    # Cumulative input is piecewise linear. Check every knot, so two
    # rate changes inside a sensor bin cannot cancel at its endpoint.
    times = {minute}
    for m in previous + proposed:
        times.update(t for t in (m.at, m.at + m.minutes) if 0 < t < minute)
    for t in times:
        if any(
            abs(a - b) > 1e-9
            for a, b in zip(
                _delivered(previous, t), _delivered(proposed, t), strict=True
            )
        ):
            raise ValueError("Cannot rewrite a nutrient input in the past")


@lru_cache(maxsize=1)
def _fit():
    return json.loads(files(__package__).joinpath("passage_weights.json").read_bytes())


@dataclass(frozen=True, repr=False)
class SensorModel:
    """Numeric local parameters only. Even fitted weights can be sensitive."""

    source: str
    weights: tuple[float, ...]
    second: tuple[tuple[float, ...], ...]

    def __post_init__(self):
        if self.source not in ("synthetic", "local"):
            raise ValueError("Unknown model source")
        w, k = self.weights, self.second

        # The ridge objective at the zero vector bounds the readout's norm
        # by (400-40)/25/sqrt(0.005) < 204 over the allowed sensor range.
        def vector(x, n, bound):
            return (
                isinstance(x, (tuple, list))
                and len(x) == n
                and all(_number(v) and abs(v) <= bound for v in x)
            )

        if not vector(w, 21, 204) or sum(float(v) ** 2 for v in w) > 204**2:
            raise ValueError("Invalid ridge coefficients")
        if (
            not isinstance(k, (tuple, list))
            or len(k) != core.STEPS
            or not all(vector(row, core.STEPS, 1e8) for row in k)
        ):
            raise ValueError("Invalid second moments")
        try:
            l = core.factor(k)
        except np.linalg.LinAlgError as exc:
            raise ValueError("Expected positive definite second moments") from exc
        if np.diag(l).min() < 0.00099:
            raise ValueError("Unstable conditional variance")
        object.__setattr__(self, "weights", tuple(map(float, w)))
        object.__setattr__(self, "second", tuple(tuple(map(float, row)) for row in k))

    def dumps(self) -> str:
        return json.dumps(
            {
                "format": "hwm.cgm-path.v1",
                "source": self.source,
                "weights": self.weights,
                "second": self.second,
            },
            allow_nan=False,
            separators=(",", ":"),
        )

    @classmethod
    def loads(cls, text: str) -> SensorModel:
        if not isinstance(text, str) or len(text.encode("utf-8")) > 32768:
            raise ValueError("Expected a small CGM model")
        try:
            data = json.loads(text)
            if (
                not isinstance(data, dict)
                or set(data) != {"format", "source", "weights", "second"}
                or data["format"] != "hwm.cgm-path.v1"
            ):
                raise ValueError("Unsupported CGM model")
            return cls(data["source"], data["weights"], data["second"])
        except (TypeError, RecursionError, OverflowError, ValueError) as exc:
            raise ValueError("Invalid CGM model") from exc


def _features(history, clock, plan, times=TIMES):
    """Integrate each delay's impulse response directly over the portion."""
    c = _fit()
    h = np.array(history, dtype=float)
    recent = np.nanmean(h[-3:])
    theta = clock * np.pi / 720
    summary = [
        1,
        (h[-1] - 110) / 25,
        (h[-1] - recent) / 10,
        (recent - np.nanmean(h[:-3])) / 25,
        np.sin(theta),
        np.cos(theta),
    ]
    t = np.asarray(times, dtype=float)
    slow = np.outer(-np.expm1(-t / 60), summary)
    fast = np.outer((t / 15) * np.exp(1 - t / 15), summary)
    food = np.zeros((len(t), 3, 3))
    k = 2 / np.array(c["peak_min"])

    def area(minutes):
        v = np.maximum(minutes, 0)[:, None] * k
        return np.exp(2) * (1 - np.exp(-v) * (1 + v + v * v / 2)) / (2 * k)

    for m in plan:
        amount = np.asarray(m.grams) / c["scale_grams"]
        response = (area(t - m.at) - area(t - (m.at + m.minutes))) / m.minutes
        food += response[:, :, None] * amount
    return np.column_stack((slow, fast, food.reshape(len(t), 9)))


@dataclass(frozen=True)
class Estimate:
    """Conditional moments for an elapsed interval with no measurement."""

    minute: int
    mean: float
    sd: float


@dataclass(frozen=True)
class Forecast:
    """First rise on the original grid, including no visit through +60."""

    issued: int
    threshold: float
    observed: tuple[float | None, ...]
    expected: tuple[float, ...]
    sd: tuple[float, ...]
    by: tuple[float, ...]

    gaps: tuple[Estimate, ...] = ()

    @property
    def already(self):
        """Chance of a visit by issue, including during unobserved bins."""
        return self.by[self.issued // 5 - 1] if self.issued else 0.0

    @property
    def if_no_visit(self):
        """CDF at future bins given separate knowledge of no past visit.

        Undefined when no mass remains. A separate question, not an
        assumption applied to the returned paths or predictive moments.
        """
        p = self.already
        if p >= 1:
            return None
        return tuple((q - p) / (1 - p) for q in self.by[self.issued // 5 :])

    @property
    def first(self):
        """Masses at +5, +10, ..., +60 in that order."""
        return tuple(p - q for p, q in zip(self.by, (0.0,) + self.by[:-1], strict=True))

    @property
    def none(self):
        return 1 - self.by[-1]


@dataclass(frozen=True)
class Frame:
    """Information given to a simulated policy at one boundary."""

    minute: int
    baseline: float
    observed: tuple[float | None, ...]
    generated: tuple[float, ...]
    plan: tuple[Portion, ...]

    @property
    def delivered(self):
        return _delivered(self.plan, self.minute)


@dataclass(frozen=True)
class Path:
    """A single hypothetical continuation, never stored as measured data."""

    observed: tuple[float | None, ...]
    generated: tuple[float, ...]
    plan: tuple[Portion, ...]
    changed: tuple[int, ...]
    inferred: tuple[tuple[int, float], ...] = ()

    @property
    def values(self):
        """Complete simulated sequence. Consult observed for provenance."""
        estimates = dict(self.inferred)
        prefix = tuple(
            estimates[(i + 1) * 5] if x is None else x
            for i, x in enumerate(self.observed)
        )
        return prefix + self.generated


Policy = Callable[[Frame], Iterable[Portion] | None]


@dataclass(frozen=True)
class MealWorld:
    """CGM history, start minute in a day, scheduled meals and observations.

    History has 24 five-minute bin medians ending just before the first
    intake bin. Use None for a missing bin, including for elapsed bins
    after the start. Use receive() when a value reaches the model late.
    """

    history: tuple[float | None, ...]
    minute: float
    plan: tuple[Portion, ...]
    memory: str = "full"
    observed: tuple[float | None, ...] = ()
    model: SensorModel | None = None

    def __post_init__(self):
        if self.model is not None and not isinstance(self.model, SensorModel):
            raise ValueError("Expected checked sensor parameters")
        history, observed = tuple(self.history), tuple(self.observed)
        if (
            len(history) != 24
            or not _reading(history[-1])
            or sum(x is not None for x in history) < 18
            or not all(x is None or _reading(x) for x in history)
        ):
            raise ValueError("Need at least 18 of 24 prior readings including the last")
        if not _number(self.minute) or not 0 <= self.minute < 1440:
            raise ValueError("Start minute must be local time in [0,1440)")
        if len(observed) > core.STEPS or not all(
            x is None or _reading(x) for x in observed
        ):
            raise ValueError(
                "Use up to 12 values from 40 to 400 mg/dL or None for a gap"
            )
        if self.memory not in MEMORIES:
            raise ValueError("Unknown memory")
        object.__setattr__(self, "history", history)
        object.__setattr__(self, "observed", observed)
        object.__setattr__(self, "plan", _schedule(self.plan))

    @property
    def elapsed(self):
        return len(self.observed) * 5

    def observe(self, minute: int, value: float | None) -> MealWorld:
        """Advance one bin with an actual value, or None if it is missing."""
        if type(minute) is not int or minute != self.elapsed + 5 or minute > 60:
            raise ValueError("Expected the very next five-minute endpoint through +60")
        return replace(self, observed=(*self.observed, value))

    def receive(self, minute: int, value: float) -> MealWorld:
        """Fill one earlier gap at the current issue. Never rewrite a value."""
        if (
            type(minute) is not int
            or minute not in TIMES
            or minute > self.elapsed
            or self.observed[minute // 5 - 1] is not None
            or not _reading(value)
        ):
            raise ValueError("Need a missing elapsed bin and a valid sensor value")
        i = minute // 5 - 1
        return replace(
            self, observed=self.observed[:i] + (value,) + self.observed[i + 1 :]
        )

    @property
    def innovation_minutes(self):
        """In order, elapsed gaps then future bins. Exact values need no draw."""
        return tuple(
            t for t in TIMES if t > self.elapsed or self.observed[t // 5 - 1] is None
        )

    def fork(self, plan: Iterable[Portion]) -> MealWorld:
        future = _schedule(plan)
        _same_past(self.plan, future, self.elapsed)
        return replace(self, plan=future)

    def _conditional(self):
        weights = self.model.weights if self.model else _fit()["weights"]
        second = self.model.second if self.model else _fit()["second"]
        mu = self.history[-1] + 25 * (
            _features(self.history, self.minute, self.plan) @ weights
        )
        lower = core.factor(second, self.memory)
        known = tuple(i for i, x in enumerate(self.observed) if x is not None)
        values = np.array([self.observed[i] for i in known], dtype=float)
        return core.given(mu, lower, known, values)

    def forecast(self, rise: float = 20) -> Forecast:
        """CDF of the first bin at or above the original baseline plus rise."""
        if not _number(rise) or rise <= 0 or not isfinite(self.history[-1] + rise):
            raise ValueError("Rise must be positive and finite")
        target = self.history[-1] + rise
        mu, lower = self._conditional()
        sd = np.linalg.norm(lower, axis=1)
        latent = self.innovation_minutes
        missing = len(latent) - (core.STEPS - len(self.observed))
        gaps = tuple(
            Estimate(t, float(mu[j]), float(sd[j]))
            for j, t in enumerate(latent[:missing])
        )
        # Probability of the first crossing on the *original* clock. A
        # hidden past visit remains possible even when the last value fell.
        exact = np.array(
            [x is not None and x >= target for x in self.observed]
            + [False] * (core.STEPS - len(self.observed))
        )
        by = exact.astype(float)
        if not by[0] and latent:
            if self.memory == "independent":
                below = [
                    erfc((v - target) / (sqrt(2) * s)) / 2
                    for v, s in zip(mu, sd, strict=True)
                ]
                cumulative = 1 - np.cumprod(below)
            else:
                cumulative = core.cumulative(mu[None, :], core.offsets(lower), target)[
                    0
                ]
            by[np.asarray(latent) // 5 - 1] = cumulative
        return Forecast(
            self.elapsed,
            target,
            self.observed,
            tuple(map(float, mu[missing:])),
            tuple(map(float, sd[missing:])),
            tuple(map(float, np.maximum.accumulate(by))),
            gaps,
        )

    def rollout(
        self, innovations: Iterable[float], policy: Policy | None = None
    ) -> Path:
        """Advance using one draw per entry of innovation_minutes.

        The first draws sample any gaps jointly with the future. Neither
        the policy nor the observations receive the hidden values.

        For a stochastic path supply independent standard normal draws.
        The optional policy returns a full revised plan, or None. Changes
        take effect after the current reading. Generated readings are
        unbounded model outputs, not values to pass to observe().
        """
        z = tuple(innovations)
        n = len(self.observed)
        remaining = self.innovation_minutes
        if len(z) != len(remaining) or not all(_number(v) for v in z):
            raise ValueError("Need one finite innovation per missing and future bin")
        world = self
        mu, lower = world._conditional()
        generated = ()
        changed = ()
        inferred = ()
        for j, t in enumerate(remaining):
            value = mu[j] + lower[j, : j + 1] @ z[: j + 1]
            if not isfinite(value):
                raise ValueError("Nonfinite simulation")
            if t <= n * 5:
                inferred += ((t, float(value)),)
                continue
            generated += (float(value),)
            if policy is None or t == 60:
                continue
            future = policy(
                Frame(t, self.history[-1], self.observed, generated, world.plan)
            )
            if future is not None:
                next_plan = _schedule(future)
                _same_past(world.plan, next_plan, t)
                if next_plan != world.plan:
                    world = replace(world, plan=next_plan)
                    changed += (t,)
                    mu, lower = world._conditional()
        return Path(self.observed, generated, world.plan, changed, inferred)
