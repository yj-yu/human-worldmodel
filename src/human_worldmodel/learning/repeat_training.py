"""Learn a sensor change and the contrast between two repeat responses.

Run python -m human_worldmodel.learning.repeat_training --help. These are
experimental forecasts of sensor readings. A difference across two observed
prefixes does not identify the effect of changing a meal or a treatment.
"""

from __future__ import annotations

import csv
import json
from collections import defaultdict
from dataclasses import asdict, dataclass
from decimal import Decimal
from itertools import pairwise
from math import isfinite

import numpy as np

from . import meal_training as meals
from .passage import LIMITS

HORIZONS = tuple(range(35, 61, 5))
SOURCES = ("synthetic", "local")
FORMAT = "hwm.cgm-repeat.v1"
FIELDS = (
    "source",
    "person",
    "start_min",
    "carbs_g",
    "fat_g",
    "protein_g",
    "pre",
    "at_10",
    "at_15",
    *(f"at_{t}" for t in HORIZONS),
)
PENALTY = 0.01
INPUTS = {
    "average": (0,),
    "nutrients": (0, 1, 2, 3),
    "state": (0, 4, 5, 6),
    "joint": tuple(range(7)),
}


def _number(v):
    return type(v) in (int, float) and isfinite(v)


def _readings(values, size):
    return (
        isinstance(values, (tuple, list))
        and len(values) == size
        and all(_number(v) and 40 <= v <= 400 for v in values)
    )


@dataclass(frozen=True, repr=False)
class MealState:
    """Total grams (carbohydrate, fat, protein) and CGM through minute 15.

    Supply the final premeal median and medians from bins ending at +10 and
    +15. At the +30 issue the intervening readings are deliberately withheld.
    """

    grams: tuple[float, float, float]
    pre: float
    ten: float
    fifteen: float

    def __post_init__(self):
        g = self.grams
        if (
            not isinstance(g, (tuple, list))
            or len(g) != 3
            or not all(
                _number(v) and 0 <= v <= lim for v, lim in zip(g, LIMITS, strict=True)
            )
            or g[0] < 10
        ):
            raise ValueError(
                "Expected 10–150 g carbohydrate, 0–60 g fat and 0–75 g protein"
            )
        if not _readings((self.pre, self.ten, self.fifteen), 3):
            raise ValueError("Use three sensor readings from 40 to 400 mg/dL")
        object.__setattr__(self, "grams", tuple(g))

    def _inputs(self):
        c, f, p = self.grams
        return np.array(
            (
                1,
                c / 50,
                f / 20,
                p / 25,
                (self.fifteen - 110) / 25,
                (self.fifteen - self.pre) / 20,
                (self.fifteen - self.ten) / 10,
            )
        )


@dataclass(frozen=True, repr=False)
class Visit:
    """One anonymous meal. Later values are levels, not precomputed changes."""

    source: str
    person: int
    start: int
    state: MealState
    later: tuple[float, ...]

    def __post_init__(self):
        if self.source not in SOURCES or not isinstance(self.state, MealState):
            raise ValueError("Expected synthetic or local meal states")
        if not all(
            type(v) is int and 0 <= v <= 2**31 - 1 for v in (self.person, self.start)
        ):
            raise ValueError(
                "Expected nonnegative person code and elapsed start minute"
            )
        if not _readings(self.later, len(HORIZONS)):
            raise ValueError("Need six later readings in 40–400 mg/dL")
        object.__setattr__(self, "later", tuple(self.later))

    def fields(self):
        state = self.state
        return (
            self.source,
            self.person,
            self.start,
            *state.grams,
            state.pre,
            state.ten,
            state.fifteen,
            *self.later,
        )

    @classmethod
    def from_meal(cls, meal: meals.MealRecord):
        """Project an existing full meal window. All nine bins must be present."""
        state = MealState(meal.intake.grams, meal.history[-1], *meal.response[1:3])
        return cls(meal.source, meal.person, meal.start, state, meal.response[6:12])


def read_csv(stream):
    reader = csv.reader(stream, strict=True)
    if tuple(next(reader, ())) != FIELDS:
        raise ValueError("Check the repeat CSV header and column order")
    for row in reader:
        try:
            if len(row) != len(FIELDS):
                raise ValueError("Wrong number of fields")
            fields = [v.strip() for v in row]
            x = tuple(map(meals.number, fields[3:]))
            yield Visit(
                fields[0],
                meals.integer(fields[1]),
                meals.integer(fields[2]),
                MealState(x[:3], *x[3:6]),
                x[6:],
            )
        except (ValueError, OverflowError) as exc:
            raise ValueError(f"CSV row {reader.line_num}: {exc}") from None


def write_csv(stream, rows):
    writer = csv.writer(stream, lineterminator="\n")
    writer.writerow(FIELDS)
    for row in rows:
        writer.writerow(
            format(Decimal(str(v)), "f") if isinstance(v, float) else v
            for v in row.fields()
        )


def sample():
    """Freshly generated repeat observations for practice, never patient data."""
    rng = np.random.default_rng(7614)
    doses = rng.integers([22, 3, 5], [85, 29, 25], size=(6, 3)).tolist()
    times = np.array([10, 15, *HORIZONS])
    for person in range(1, 13):
        level = rng.uniform(86, 118)
        sensitivity = rng.uniform(0.34, 0.80)
        order = rng.permutation(2 * len(doses))
        for day, meal in enumerate(order):
            grams = tuple(doses[meal % len(doses)])
            carb, fat, protein = grams
            pre = float(round(level + rng.normal(0, 6), 1))
            t = times / (27 + 0.65 * fat + rng.uniform(-7, 7))
            signal = (
                (sensitivity * carb + 0.3 * protein + rng.normal(0, 6))
                * t
                * np.exp(1 - t)
            )
            drift = rng.normal(0, 7) * times / 60
            y = np.clip(pre + signal + drift + rng.normal(0, 3, len(t)), 40, 400)
            ten, fifteen, *later = np.round(y, 1).tolist()
            yield Visit(
                "synthetic",
                person,
                day * 1440 + 480,
                MealState(grams, pre, ten, fifteen),
                later,
            )


@dataclass(frozen=True)
class Comparison:
    """All quantities are changes from the respective +15 reading, mg/dL."""

    first: tuple[float, ...]
    second: tuple[float, ...]
    direct: tuple[float, ...]

    @property
    def subtracted(self):
        return tuple(b - a for a, b in zip(self.first, self.second, strict=True))


def _checked(matrix, n, intercept):
    if (
        not isinstance(matrix, (list, tuple))
        or len(matrix) != n
        or not all(
            isinstance(row, (list, tuple))
            and len(row) == len(HORIZONS)
            and all(_number(v) and abs(v) <= 6500 for v in row)
            for row in matrix
        )
    ):
        raise ValueError("Expected a finite coefficient matrix")
    # Ridge slope norm is bounded by the loss at the zero vector. The
    # largest standardized target is 360/25 for a visit, twice that for
    # a pair. With a free intercept its magnitude is at most the target
    # bound plus 144 times the largest possible feature norm (< 43).
    limit = (360 if intercept else 720) / 25 / np.sqrt(PENALTY)
    if (
        np.max(np.linalg.norm(np.asarray(matrix)[int(intercept) :], axis=0))
        > limit + 1e-8
    ):
        raise ValueError("Unstable slope estimates")
    return tuple(tuple(map(float, row)) for row in matrix)


@dataclass(frozen=True, repr=False)
class RepeatModel:
    """Two separate linear maps. Fit privately, then use on new early readings."""

    source: str
    joint: tuple[tuple[float, ...], ...]
    direct: tuple[tuple[float, ...], ...]

    def __post_init__(self):
        if self.source not in SOURCES:
            raise ValueError("Unknown source")
        object.__setattr__(self, "joint", _checked(self.joint, 7, True))
        object.__setattr__(self, "direct", _checked(self.direct, 3, False))

    def predict(self, state: MealState):
        """Forecast six within-visit changes to +35, +40, …, +60."""
        if not isinstance(state, MealState):
            raise TypeError("Expected an early meal state")
        return tuple((25 * (state._inputs() @ self.joint)).tolist())

    def compare(self, first: MealState, second: MealState):
        if (
            not all(isinstance(v, MealState) for v in (first, second))
            or first.grams != second.grams
        ):
            raise ValueError("Use matching nutrients for a repeat contrast")
        difference = second._inputs()[4:] - first._inputs()[4:]
        return Comparison(
            self.predict(first),
            self.predict(second),
            tuple((25 * (difference @ self.direct)).tolist()),
        )

    def dumps(self):
        return json.dumps(
            {"format": FORMAT, **asdict(self)}, allow_nan=False, separators=(",", ":")
        )

    @classmethod
    def loads(cls, text):
        if not isinstance(text, str) or len(text.encode("utf-8")) > 16384:
            raise ValueError("Expected small numeric repeat parameters")
        try:
            v = json.loads(text)
            if (
                not isinstance(v, dict)
                or set(v) != {"format", "source", "joint", "direct"}
                or v["format"] != FORMAT
            ):
                raise ValueError("Unsupported format")
            return cls(v["source"], v["joint"], v["direct"])
        except (TypeError, RecursionError, ValueError, OverflowError) as exc:
            raise ValueError("Invalid repeat model") from exc


@dataclass(frozen=True, repr=False)
class _Panel:
    source: str
    ids: np.ndarray
    group: np.ndarray
    x: np.ndarray
    y: np.ndarray
    first: np.ndarray
    second: np.ndarray
    cells: dict

    @classmethod
    def assemble(cls, records):
        rows = list(records)
        if (
            not rows
            or not all(isinstance(r, Visit) for r in rows)
            or len({r.source for r in rows}) != 1
        ):
            raise ValueError("Supply visits from one source")
        rows.sort(key=lambda r: (r.person, r.start))
        if any(
            a.person == b.person and b.start - a.start < 65 for a, b in pairwise(rows)
        ):
            raise ValueError("Overlapping visit windows")
        ids = np.array([r.person for r in rows])
        _, group = np.unique([r.state.grams for r in rows], axis=0, return_inverse=True)
        group = group.ravel()
        x = np.stack([r.state._inputs() for r in rows])
        y = np.stack([np.subtract(r.later, r.state.fifteen) for r in rows])
        cells = defaultdict(list)
        for j, key in enumerate(zip(ids, group, strict=True)):
            cells[key].append(j)
        # Disjoint chronological repeats. A last singleton can still
        # contribute to single-visit training and scoring.
        pairs = [(a, b) for idx in cells.values() for a, b in zip(idx[::2], idx[1::2])]
        if not pairs:
            raise ValueError("No matched repeats")
        first, second = np.asarray(pairs).T
        return cls(rows[0].source, ids, group, x, y, first, second, dict(cells))

    def contrasts(self, values):
        return values[self.second] - values[self.first]


def _ridge(x, y, people, intercept=True):
    if not len(x):
        raise ValueError("A holdout leaves no independent training rows")
    weighted = x.T * meals._votes(people)
    penalty = np.eye(x.shape[1]) * PENALTY
    if intercept:
        penalty[0, 0] = 0
    return np.linalg.solve(weighted @ x + penalty, weighted @ (y / 25))


def _held_out(p):
    """One fit per person and nutrient triple, with both excluded entirely."""
    single = {name: np.full(p.y.shape, np.nan) for name in INPUTS}
    single["zero"] = np.zeros(p.y.shape)
    paired = p.contrasts(p.y)
    diff = p.contrasts(p.x[:, 4:])
    direct = np.full(paired.shape, np.nan)
    for (person, dose), index in p.cells.items():
        take = (p.ids != person) & (p.group != dose)
        for key, cols in INPUTS.items():
            x = p.x[:, cols]
            w = _ridge(x[take], p.y[take], p.ids[take])
            single[key][index] = 25 * (x[index] @ w)
        if len(index) > 1:
            keep = take[p.first]
            which = (p.ids[p.first] == person) & (p.group[p.first] == dose)
            w = _ridge(diff[keep], paired[keep], p.ids[p.first[keep]], False)
            direct[which] = 25 * (diff[which] @ w)
    if not all(np.isfinite(v).all() for v in [direct, *single.values()]):
        raise ArithmeticError("Missing held-out forecasts")
    return single, {
        "zero": np.zeros_like(direct),
        "subtracted": p.contrasts(single["joint"]),
        "direct": direct,
    }


@dataclass(frozen=True)
class Error:
    rmse: float
    mae: float


@dataclass(frozen=True)
class Validation:
    """All losses are held out, aggregated by person, without refitting."""

    source: str
    people: int
    visits: int
    compositions: int
    folds: int
    paired_people: int
    pairs: int
    single: dict[str, Error]
    repeat: dict[str, Error]
    after_35: dict[str, Error]
    improved: int

    def dumps(self):
        return json.dumps(asdict(self), allow_nan=False, indent=2)


def _scores(predicted, y, ids):
    votes = meals._votes(ids)
    rows = {}
    for name, prediction in predicted.items():
        e = prediction - y
        rows[name] = Error(
            float(np.sqrt(votes @ (e * e).mean(axis=1))),
            float(votes @ np.abs(e).mean(axis=1)),
        )
    return rows


def _increments(x):
    """Changes from +35 to the five later times share no +15 measurement."""
    return x[:, 1:] - x[:, 0:1]


def train(records) -> tuple[RepeatModel, Validation]:
    """Evaluate first, then refit both maps using all available observations."""
    panel = _Panel.assemble(records)
    ids = panel.ids
    pair_ids = ids[panel.first]
    single, contrasts = _held_out(panel)
    truth = panel.contrasts(panel.y)
    inc = {k: _increments(v) for k, v in contrasts.items()}
    gain = ((contrasts["direct"] - truth) ** 2 - truth**2).mean(axis=1)
    people, inverse = np.unique(pair_ids, return_inverse=True)
    validation = Validation(
        panel.source,
        len(np.unique(ids)),
        len(ids),
        len(np.unique(panel.group)),
        len(panel.cells),
        len(people),
        len(pair_ids),
        _scores(single, panel.y, ids),
        _scores(contrasts, truth, pair_ids),
        _scores(inc, _increments(truth), pair_ids),
        int((np.bincount(inverse, weights=gain) < -1e-9).sum()),
    )
    joint = _ridge(panel.x, panel.y, ids)
    direct = _ridge(panel.contrasts(panel.x[:, 4:]), truth, pair_ids, False)
    return RepeatModel(panel.source, joint.tolist(), direct.tolist()), validation


def main(argv=None):
    meals._cli(
        argv,
        __doc__,
        sample,
        write_csv,
        read_csv,
        train,
        "score on unseen people and nutrient compositions, then refit both maps",
    )


if __name__ == "__main__":
    main()
