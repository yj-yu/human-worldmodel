"""Train a local CGM path model on isolated meal windows.

Run python -m human_worldmodel.learning.meal_training --help.
Only a parameter snapshot and an optional aggregate report leave memory.
See docs/62-train.md for the grid, purging rule, and interpretation.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
from dataclasses import asdict, dataclass
from decimal import Decimal
from itertools import pairwise
from math import isfinite
from pathlib import Path

import numpy as np

from . import _passage as core
from .passage import MealWorld, Portion, SensorModel, _features

FIELDS = (
    "source",
    "person",
    "start_min",
    "offset_min",
    "duration_min",
    "carbs_g",
    "fat_g",
    "protein_g",
    *(f"pre_{i:02d}" for i in range(1, 25)),
    *(f"post_{i:02d}" for i in range(1, 25)),
)
FUTURE = tuple(range(5, 121, 5))
RIDGE = 0.005
CHANGE = 20
SMALL = 1e-6


@dataclass(frozen=True, repr=False)
class MealRecord:
    source: str
    person: int
    start: int
    intake: Portion
    history: tuple
    response: tuple

    def __post_init__(self):
        if self.source not in ("synthetic", "local"):
            raise ValueError("Expected synthetic or local source")
        if type(self.person) is not int or not 0 <= self.person <= 2**31 - 1:
            raise ValueError("Use a small nonnegative integer person code")
        if (
            type(self.start) is not int
            or not 0 <= self.start <= 2**31 - 1
            or self.start % 5
        ):
            raise ValueError("Use an elapsed start minute divisible by five")
        if (
            not isinstance(self.intake, Portion)
            or self.intake.at >= 5
            or self.intake.carbs < 10
        ):
            raise ValueError("Use a first-bin start and at least 10 g carbohydrate")
        checked = MealWorld(self.history, self.start % 1440, (self.intake,))
        values = tuple(self.response)
        if (
            len(values) != 24
            or sum(y is not None for y in values) < 20
            or not all(
                y is None or (type(y) in (int, float) and 40 <= y <= 400)
                for y in values
            )
        ):
            raise ValueError("Need at least 20 of 24 future bins in range")
        object.__setattr__(self, "history", checked.history)
        object.__setattr__(self, "response", values)

    def fields(self):
        m = self.intake
        return (
            self.source,
            self.person,
            self.start,
            m.at,
            m.minutes,
            *m.grams,
            *self.history,
            *self.response,
        )


def number(s):
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", s) or not isfinite(float(s)):
        raise ValueError("Expected a nonnegative decimal number")
    return float(s)


def integer(s):
    if not re.fullmatch(r"[0-9]{1,10}", s):
        raise ValueError("Use integer codes and elapsed minutes")
    return int(s)


def read_csv(stream):
    """Strict numeric schema. Error messages contain line numbers only."""
    rows = csv.reader(stream, strict=True)
    header = next(rows, None)
    if not header or tuple(header) != FIELDS:
        raise ValueError(
            "Check the meal CSV header and order. No extra fields are allowed."
        )
    for raw in rows:
        try:
            if len(raw) != len(FIELDS):
                raise ValueError("Wrong number of fields")
            values = [v.strip() for v in raw]
            meal = Portion(*map(number, values[3:8]))
            levels = tuple(number(v) if v else None for v in values[8:])
            yield MealRecord(
                values[0],
                integer(values[1]),
                integer(values[2]),
                meal,
                levels[:24],
                levels[24:],
            )
        except (ValueError, OverflowError) as exc:
            raise ValueError(f"CSV row {rows.line_num}: {exc}") from None


def sample():
    """An independent deterministic fixture for exercising the workflow."""
    rng = np.random.default_rng(3103)
    grid = np.arange(-115, 121, 5)
    for person in range(1, 9):
        for day in range(10):
            start = day * 1440 + (480, 750, 1080)[day % 3]
            grams = int(rng.integers(20, 88))
            fat = int(rng.integers(2, 29))
            protein = int(rng.integers(5, 25))
            duration = int(rng.choice([10, 15, 20, 30]))
            size = grams * (0.3 + 0.04 * person) + 0.5 * protein
            x = np.maximum(0, grid - duration / 2) / (22 + fat)
            baseline = 90 + person + rng.normal(0, 6) + np.sin(grid / 39 + day) * 4
            increments = rng.normal(0, 3, len(x))
            for j in range(1, len(x)):
                increments[j] += 0.8 * increments[j - 1]
            values = np.clip(
                np.round(baseline + increments + size * x * np.exp(1 - x), 1), 40, 400
            ).tolist()
            yield MealRecord(
                "synthetic",
                person,
                start,
                Portion(0, duration, grams, fat, protein),
                tuple(values[:24]),
                tuple(values[24:]),
            )


def write_csv(stream, rows):
    writer = csv.writer(stream, lineterminator="\n")
    writer.writerow(FIELDS)
    for row in rows:
        # Keep fractional onset and trace values round-trippable even when
        # Python would normally choose scientific notation.
        writer.writerow(
            format(Decimal(str(v)), "f") if isinstance(v, float) else v
            for v in row.fields()
        )


@dataclass(frozen=True, repr=False)
class _Series:
    source: str
    people: np.ndarray
    times: np.ndarray
    x: np.ndarray
    delta: np.ndarray
    complete: np.ndarray

    @classmethod
    def assemble(cls, records):
        rows = sorted(records, key=lambda r: (r.person, r.start))
        if not rows or len({r.source for r in rows}) != 1:
            raise ValueError("Supply records from just one source")
        for a, b in pairwise(rows):
            if a.person == b.person and b.start - a.start < 120:
                raise ValueError("Overlapping or duplicate meal windows for one person")
        people = np.array([r.person for r in rows])
        times = np.array([r.start for r in rows])
        x = np.stack(
            [_features(r.history, r.start % 1440, [r.intake], FUTURE) for r in rows]
        )
        delta = (
            np.array([r.response for r in rows], float)
            - np.array([r.history[-1] for r in rows])[:, None]
        )
        return cls(
            rows[0].source,
            people,
            times,
            x,
            delta,
            np.isfinite(delta[:, : core.STEPS]).all(axis=1),
        )


def _votes(people):
    _, inverse, counts = np.unique(people, return_inverse=True, return_counts=True)
    if not len(counts):
        raise ValueError("Need a complete first hour on both sides of each split")
    return 1 / (len(counts) * counts[inverse])


def _fit(data, take):
    """The frozen first-visit recipe, with no access to the test rows."""
    full = take & data.complete
    person = _votes(data.people[full])
    x = data.x[take]
    y = data.delta[take]
    observed = np.isfinite(y)
    votes = (
        _votes(data.people[take])[:, None] * observed / observed.sum(axis=1)[:, None]
    )
    design = x.reshape(-1, 21)
    weighted = design.T * votes.ravel()
    w = np.linalg.solve(
        weighted @ design + RIDGE * np.eye(21), weighted @ np.nan_to_num(y / 25).ravel()
    )
    target = data.delta[full, : core.STEPS]
    error = target - 25 * (data.x[full, : core.STEPS] @ w)
    k = error.T @ (error * person[:, None])
    k = 0.5 * (k + k.T) + SMALL * np.eye(core.STEPS)
    frequency = person @ np.maximum.accumulate(target >= CHANGE, axis=1)
    model = SensorModel(data.source, w.tolist(), k.tolist())
    return model, frequency


def _folds(data):
    people = np.unique(data.people)
    if len(people) == 1:
        # Time runs within one person's clock. A row covers [t-120,t+120).
        # Embargo the entire window, including context, across this boundary.
        usable = np.flatnonzero(data.complete)
        if len(usable) < 2:
            raise ValueError("Need two or more complete records for a time split")
        first = data.times[usable[-((len(usable) + 3) // 4)]]
        take = data.times + 240 <= first
        valid = (data.times >= first) & data.complete
        if not np.any(take & data.complete):
            raise ValueError("No complete records left after the four-hour embargo")
        yield take, valid
        return
    # Whole-person splits. Bound work for large files and keep repeats
    # together. Use leave-one-person-out for small development studies.
    folds = len(people) if len(people) <= 64 else 10
    for i in range(folds):
        test = np.isin(data.people, people[i::folds])
        if (test & data.complete).any():
            yield ~test, test & data.complete


def _probability(mean, k, mode):
    return core.cumulative(mean, core.offsets(core.factor(k, mode)), CHANGE)


def _score(data, folds):
    ids = []
    values = []
    for take, test in folds:
        model, freq = _fit(data, take)
        y = data.delta[test, : core.STEPS]
        target = np.maximum.accumulate(y >= CHANGE, axis=1)
        mean = 25 * (data.x[test, : core.STEPS] @ model.weights)
        full = _probability(mean, model.second, "full")
        short = _probability(mean, model.second, "adjacent")

        def score(estimate, target=target):
            return ((estimate - target) ** 2).mean(axis=1)

        ids.append(data.people[test])
        values.append(
            np.column_stack(
                (score(full), score(short), score(freq), full[:, -1], target[:, -1])
            )
        )
    if not ids:
        raise ValueError("Need observed first-hour trajectories for held-out scoring")
    groups = np.concatenate(ids)
    metrics = _votes(groups) @ np.vstack(values)
    return groups, metrics


@dataclass(frozen=True)
class Validation:
    """Group-balanced held-out results, independent of the final refit."""

    source: str
    people: int
    meals: int
    complete_hours: int
    split: str
    folds: int
    scored_people: int
    scored_meals: int
    embargoed: int
    full_score: float
    adjacent_score: float
    frequency_score: float
    predicted_by_60: float
    observed_by_60: float
    rank_warning: bool

    def dumps(self) -> str:
        return json.dumps(asdict(self), allow_nan=False, indent=2)


def train(records):
    """Score by held-out person or time, then return a fresh all-row model."""
    data = _Series.assemble(records)
    people = len(np.unique(data.people))
    folds = list(_folds(data))
    groups, metrics = _score(data, folds)
    model, _ = _fit(data, np.ones(len(data.people), bool))
    embargoed = 0
    if people == 1:
        take, valid = folds[0]
        embargoed = int((~take & (data.times < data.times[valid].min())).sum())
    report = Validation(
        data.source,
        people,
        len(data.people),
        int(data.complete.sum()),
        "forward" if people == 1 else "person",
        len(folds),
        len(np.unique(groups)),
        len(groups),
        embargoed,
        *map(float, metrics),
        bool(any((take & data.complete).sum() <= core.STEPS for take, _ in folds)),
    )
    return model, report


def _private(path: Path):
    """Exclusive creation and owner-only read/write even under a permissive umask."""
    return open(
        path,
        "x",
        encoding="utf-8",
        newline="",
        opener=lambda p, flags: os.open(p, flags, 0o600),
    )


def main(argv=None):
    _cli(
        argv,
        __doc__,
        sample,
        write_csv,
        read_csv,
        train,
        "validate by person or forward in time and refit locally",
    )


def _cli(argv, description, sample, write_csv, read_csv, train, fit_help):
    """Same local-only input and exclusive file policy for both trainers."""
    cli = argparse.ArgumentParser(description=description)
    commands = cli.add_subparsers(dest="command", required=True)
    template = commands.add_parser(
        "sample", help="create a CSV of synthetic meal records"
    )
    template.add_argument("path", type=Path)
    fit = commands.add_parser("fit", help=fit_help)
    fit.add_argument("path", type=Path)
    fit.add_argument(
        "model", type=Path, help="new JSON file for the numeric parameters"
    )
    fit.add_argument(
        "--report", type=Path, help="new JSON file for aggregate validation"
    )
    args = cli.parse_args(argv)
    try:
        if args.command == "sample":
            data = list(sample())
            with _private(args.path) as stream:
                write_csv(stream, data)
            print(
                f"Wrote {len(data)} synthetic examples. They have no medical interpretation."
            )
            return
        if args.report is not None and args.model.resolve() == args.report.resolve():
            cli.error("Choose distinct targets for the model and report")
        for output in (args.model, args.report):
            if output is None:
                continue
            if output.exists() or output.is_symlink():
                cli.error("An output file already exists. Choose new paths.")
            if not output.parent.is_dir() or not os.access(
                output.parent, os.W_OK | os.X_OK
            ):
                cli.error("Choose an existing writable output folder.")
        with args.path.open("r", encoding="utf-8-sig", newline="") as stream:
            model, report = train(read_csv(stream))
        with _private(args.model) as out:
            out.write(model.dumps() + "\n")
        if args.report is not None:
            with _private(args.report) as out:
                out.write(report.dumps() + "\n")
        print(report.dumps())
        if isinstance(report, Validation) and report.rank_warning:
            print(
                "Small training fold. The 12-step covariance may be rank deficient before regularization."
            )
        print("Research only. Treat the fitted parameters as private.")
    except (ValueError, OSError, csv.Error, np.linalg.LinAlgError) as exc:
        cli.error(str(exc))


if __name__ == "__main__":
    main()
