"""Local CSV format and artificial trajectories for recurrent training."""

from __future__ import annotations

import csv
import math
import random
import re

import numpy as np

from ._dynamics_fit import Session, eligible
from .observer import ACTIVITIES, FOOD

FIELDS = (
    "person",
    "session",
    "minute",
    "glucose_mg_dl",
    "pulse_bpm",
    "carb_g",
    "fat_g",
    "protein_g",
    *ACTIVITIES,
)
MAX_ROWS = 250000


def _integer(s):
    if not re.fullmatch("[0-9]{1,10}", s):
        raise ValueError("Use numeric group codes and local minutes")
    return int(s)


def _number(s, lo, hi):
    if not re.fullmatch(r"[0-9]{1,8}(?:\.[0-9]{1,12})?", s):
        raise ValueError("Use plain nonnegative decimal numbers")
    x = float(s)
    if not lo <= x <= hi:
        raise ValueError(f"Expected a value in [{lo:g}, {hi:g}]")
    return x


def _log(cells, bounds):
    if not any(cells):
        return [0.0] * len(bounds), False
    if not all(cells):
        raise ValueError("Use all numeric or all empty cells within each diary group")
    return [_number(v, 0, hi) for v, hi in zip(cells, bounds, strict=True)], True


def _session(person, minute, pairs, logs):
    diary = np.asarray(logs, dtype=np.float32)
    at = minute // 5
    angle = 2 * math.pi * ((np.arange(len(diary)) + at) % 288) / 288
    diary[:, 0] = np.sin(angle)
    diary[:, 1] = np.cos(angle)
    return Session(person, at, np.asarray(pairs, dtype=np.float32), diary)


def read_csv(stream):
    """Parse contiguous five-minute bins. Never interpolate or echo a data row."""
    rows = csv.reader(stream, strict=True)
    if tuple(next(rows, ())) != FIELDS:
        raise ValueError("Use the exact header from the sample CSV")
    seen = set()
    recordings = []
    key = None
    minute, pairs, logs = 0, [], []
    for line, row in enumerate(rows, 2):
        if line > MAX_ROWS + 1:
            raise ValueError("Use a maximum of 250,000 time bins per file")
        if len(row) != len(FIELDS):
            raise ValueError(f"Wrong field count at row {line}")
        try:
            person, session, clock = map(_integer, row[:3])
            if clock >= 1440 or clock % 5:
                raise ValueError(
                    "Use a local left-edge minute 0 to 1435 in five-minute steps"
                )
            if (person, session) != key:
                if (person, session) in seen:
                    raise ValueError("Rows of a recording must stay together")
                if key is not None:
                    recordings.append(_session(key[0], minute, pairs, logs))
                key = (person, session)
                seen.add(key)
                if len(seen) > 1024:
                    raise ValueError("Use at most 1024 sessions per file")
                minute, pairs, logs = clock, [], []
            if clock != (minute + 5 * len(pairs)) % 1440:
                raise ValueError("Insert rows for missing times or start a new session")
            glucose = _number(row[3], 40, 400) if row[3] else math.nan
            pulse = _number(row[4], 35, 220) if row[4] else math.nan
            grams, diet = _log(row[5:8], 3 * FOOD)
            movement, motion = _log(row[8:], (1,) * 6)
        except ValueError as exc:
            raise ValueError(f"Row {line}. {exc}") from None
        pairs.append((glucose, pulse))
        logs.append(
            (0, 0, any(grams), *(grams / FOOD), *movement, diet, diet, motion, motion)
        )
    if key is None:
        raise ValueError("The CSV contains no recordings")
    recordings.append(_session(key[0], minute, pairs, logs))
    return tuple(recordings)


def _segment(s, start, stop):
    return Session(
        s.person, (s.start + start) % 288, s.series[start:stop], s.diary[start:stop]
    )


def split(sessions):
    """Reserve entire people or a later disjoint segment of a single stream.

    The split is independent of measured values. No shared history, target
    windows, unfinished food, gradients or optimizer state across the boundary.
    """
    people = np.unique([s.person for s in sessions])
    if len(people) > 1:
        order = np.random.default_rng(408).permutation(people)
        held = set(order[: math.ceil(len(order) / 5)])
        train = [s for s in sessions if s.person not in held]
        test = [s for s in sessions if s.person in held]
        kind = "held_people"
    elif len(sessions) > 1:
        boundary = len(sessions) - math.ceil(len(sessions) / 4)
        train, test = list(sessions[:boundary]), list(sessions[boundary:])
        kind = "later_sessions"
    else:
        s = sessions[0]
        n = len(s.series)
        first = 48 + (-s.start) % 6
        if n < first + 48:
            raise ValueError(
                "For a single recording supply at least two independent four-hour blocks aligned on half-hours"
            )
        boundary = max(first, min(n - 48, n * 3 // 4))
        boundary -= (s.start + boundary) % 6
        train, test = [_segment(s, 0, boundary)], [_segment(s, boundary, n)]
        kind = "later_bins"
    for label, group in (("training", train), ("evaluation", test)):
        if not any(len(eligible(s)) for s in group):
            raise ValueError(
                f"No valid {label} starts. Need two hours of history and two hours of follow-up with paired endpoints"
            )
    return tuple(train), tuple(test), kind


def sample(people=12, days=3, seed=192):
    """Generate toy actions, missing entries and two coupled noisy sensors.

    Equations vary between simulated people. The inputs have no connection to
    the frozen observer or the public participants. These numbers only exercise
    the training and transfer pipeline.
    """
    rng = random.Random(seed)
    for person in range(1, people + 1):
        gain = rng.uniform(0.82, 1.26)
        response = rng.uniform(0.7, 1.2)
        rest = rng.uniform(61, 78)
        baseline = rng.uniform(87, 102)
        store = transit = effect = load = stress = 0.0
        motion_carry = 0.0
        for day in range(days):
            food = {}
            motion = [None] * 288
            wake = rng.randint(70, 99)
            sleep = rng.randint(262, 286)
            for i in range(288):
                if i < wake or i >= sleep:
                    motion[i] = 5
            for _ in range(rng.randint(3, 7)):
                start = rng.randrange(wake, sleep - 2)
                kind = rng.choices(range(5), [8, 3, 3, 2, 2])[0]
                for t in range(start, min(sleep, start + rng.randint(2, 14))):
                    motion[t] = kind
            for at in (wake + 4, 152, 220):
                food[at + rng.randint(-4, 10)] = (
                    rng.randint(23, 99),
                    rng.randint(1, 32),
                    rng.randint(6, 35),
                )
            if rng.random() < 0.7:
                food[rng.randrange(173, 207)] = (
                    rng.randint(10, 38),
                    rng.randint(0, 10),
                    rng.randint(0, 5),
                )
            for i in range(288):
                meal = food.get(i, (0, 0, 0))
                kind = motion[i]
                active = tuple(int(kind == j) for j in range(6))
                intensity = (28, 67, 45, 36, 19, -11)[kind] if kind is not None else 0
                motion_carry = 0.4 * motion_carry + 0.6 * response * intensity
                stress = 0.92 * stress + rng.gauss(0, 1.3)
                store += meal[0] + 0.12 * meal[2]
                load = 0.91 * load + meal[1]
                flux = 0.24 * store / (1 + load / 45)
                store -= flux
                transit = 0.83 * transit + flux
                effect = 0.88 * effect + 0.2 * transit - 0.015 * max(0, motion_carry)
                rhythm = math.cos(2 * math.pi * (i - 178) / 288)
                pulse = (
                    rest
                    + motion_carry
                    + 0.12 * effect
                    + stress
                    + rhythm * 3
                    + rng.gauss(0, 2)
                )
                glucose = (
                    baseline
                    + gain * effect
                    + 4 * rhythm
                    + stress * 0.45
                    + rng.gauss(0, 1.8)
                )
                readings = [
                    round(min(400, max(40, glucose)), 2),
                    round(min(220, max(35, pulse)), 2),
                ]
                for j in range(2):
                    if rng.random() < 0.035:
                        readings[j] = ""
                diet = meal if rng.random() > 0.025 else ("",) * 3
                move = active if rng.random() > 0.02 else ("",) * 6
                yield (person, 1, 5 * i, *readings, *diet, *move)


def write_sample(stream):
    out = csv.writer(stream, lineterminator="\n")
    out.writerow(FIELDS)
    out.writerows(sample())
