"""Finite-bank scores and sharp missing-label sensitivity on a fixed grid.

See NIGHT_GAPS_PROTOCOL.md. No refitting or participant files in outputs.
"""

from __future__ import annotations

import argparse
import itertools
import json
import math
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import night_reassign as study
else:
    import night_reassign as study

base = study.base
NAMES = ("memory_minus_duration", "matched_minus_random", "matched_minus_memory")
OUT = Path(__file__).with_name("night_gaps_results.json")
CHUNK = 32768
# Keep near ties for explicit evaluation. Scores here are tens of minutes.
MARGIN = 1e-9


def choices(gaps):
    """Minutes are half-integers. Enumerate count vectors, not label strings."""
    grid = np.empty((1, 0), np.int8)
    for m in gaps:
        if not isinstance(m, (int, np.integer)) or not 1 <= m <= 60:
            raise ValueError("Expected 1 to 60 missing epochs per affected half hour")
        # Four dividers among m stars.
        bars = np.array(list(itertools.combinations(range(m + 4), 4)), np.int16)
        counts = np.diff(bars, axis=1, prepend=-1, append=m + 4) - 1
        grid = np.column_stack(
            (
                np.repeat(grid, len(counts), axis=0),
                np.tile(counts.astype(np.int8), (len(grid), 1)),
            )
        )
    return grid


def sq(x):
    return np.einsum("...i,...i->...", x, x)


@dataclass
class Envelope:
    value: np.ndarray
    linear: np.ndarray
    zero: np.ndarray
    lower: np.ndarray
    upper: np.ndarray

    def interval(self, h):
        """Score bounds in a ball, h measured in minutes from the anchor."""
        q = sq(h)
        u = np.column_stack((h, q))
        tangent = self.value + u @ self.linear.T + np.sqrt(q[:, None]) * self.zero

        def evaluate(forms):
            return tangent + np.column_stack(
                [np.einsum("ij,ij->i", u @ a, u) for a in forms]
            )

        return evaluate(self.lower), evaluate(self.upper)


def soft_enclosure(bank, spread, truth, weights):
    """Independent outer bounds allowing *fractional* missing labels.

    No integer grid, search or local envelopes. At the center of each
    simplex, h points to a completion, Q=||h||² <= R². For each prediction
    let r be its distance to the center, f the norm on untouched blocks.
    The remainder after the linear term is in
         [ Q f² / (2 r² (r+R)), Q / (2 r) ]  if r > 0.
    See NIGHT_GAPS.md for the direct geometric argument.
    """
    y = truth.reshape(-1, 60)
    m = (y < 0).sum(axis=1)
    center = (
        np.stack([(y == i).sum(axis=1) for i in range(5)], axis=1) * 0.5
        + m[:, None] / 10
    )
    radius2 = float(m @ m) / 5
    radius = math.sqrt(radius2)
    contributions = []
    for x, s in zip(bank, spread, strict=True):
        v = center - x
        r = np.linalg.norm(v.reshape(len(v), -1), axis=1)
        zero = r == 0
        inv = np.divide(1.0, r, out=np.zeros_like(r), where=~zero)
        fixed = np.sum(v[:, m == 0] ** 2, axis=(1, 2))
        bottom = 0.5 * np.divide(
            fixed * inv**2, r + radius, out=np.zeros_like(r), where=~zero
        )
        gradient = np.einsum("i,ijk->jk", inv, v) / len(v)
        contributions.append(
            (r.mean() - s, gradient, bottom.mean(), 0.5 * inv.mean(), zero.mean())
        )
    score, gradient, low, high, exact = map(np.array, zip(*contributions, strict=True))

    def upper(w):
        coef = np.maximum(w, 0) @ high + np.minimum(w, 0) @ low
        g = np.tensordot(w, gradient, axes=1)
        linear = (g.max(axis=2) - g.mean(axis=2)) @ (m * 0.5)
        return (
            w @ score
            + linear
            + np.maximum(coef, 0) * radius2
            + np.maximum(w @ exact, 0) * radius
        )

    return -upper(-weights), upper(weights)


class Task:
    """One night. Models share both the completion and the forecast grid."""

    def __init__(self, bank, spread, truth, weights):
        # bank[model,simulation,half hour,stage] is unmasked.
        labels = truth.reshape(-1, 60)
        if np.any((truth < -1) | (truth > 4)) or bank.shape[2:] != (len(labels), 5):
            raise ValueError("Invalid grid")
        lost = (labels < 0).sum(axis=1)
        varying = lost > 0
        self.gaps = lost[varying]
        observed = (
            np.stack([np.sum(labels == i, axis=1) for i in range(5)], axis=1) * 0.5
        )
        a, b = bank.shape[:2]
        if spread.shape != (a,) or weights.shape[1] != a or not b:
            raise ValueError("Mismatched forecast bank")
        self.weights = weights
        self.spread = spread
        self.fixed2 = sq(
            (observed[~varying] - bank[:, :, ~varying, :]).reshape(a, b, -1)
        )
        self.diff = np.ascontiguousarray(
            (observed[varying] - bank[:, :, varying, :]).reshape(a, b, -1)
        )

    def distances(self, count):
        return np.sqrt(self.fixed2 + sq(self.diff + count * 0.5))

    def score(self, count):
        return self.weights @ (self.distances(count).mean(axis=1) - self.spread)

    def enclose(self, count, radius):
        """A quadratic enclosure in [h, ||h||²], valid for ||h|| <= radius.

        For distance r at the anchor and s after the shift, let D=s²-r².
        Then s = r + D/(2r) - D²/(2r(r+s)²). D is linear in the augmented
        coordinates, so the last term is bounded using two matrices per
        forecast. A path at r=0 contributes ||h|| exactly.
        """
        z = self.diff + count * 0.5
        r = np.sqrt(self.fixed2 + sq(z))
        zero = r == 0
        half = np.divide(0.5, r, out=np.zeros_like(r), where=~zero)
        low = r + np.maximum(r - radius, np.sqrt(self.fixed2))
        high = 2 * r + radius
        low[zero] = high[zero] = 1
        linear = []
        left = []
        right = []
        for v, q, l, h in zip(z, half, low, high, strict=True):
            col = np.column_stack((2 * v, np.ones(len(v))))
            linear.append((q @ col) / len(q))
            for terms, scale in ((left, l), (right, h)):
                terms.append(-(col.T @ ((q / (scale * scale))[:, None] * col)) / len(q))
        # Negative coefficients reverse the two bounding inequalities.
        w = self.weights
        p = np.maximum(w, 0)
        m = np.minimum(w, 0)

        def combine(a, b):
            return np.tensordot(p, a, axes=1) + np.tensordot(m, b, axes=1)

        return Envelope(
            w @ (r.mean(axis=1) - self.spread),
            w @ linear,
            w @ zero.mean(axis=1),
            combine(left, right),
            combine(right, left),
        )

    def surround(self, grid, anchor):
        # In a block of m epochs any two feasible completions are at
        # most m/sqrt(2) minutes apart. Tighten for the remaining grid.
        blocks = range(0, len(grid), CHUNK)
        radius = 0.5 * math.sqrt(
            max(sq((grid[i : i + CHUNK] - anchor).astype(float)).max() for i in blocks)
        )
        env = self.enclose(anchor, radius)
        lo = np.empty((len(grid), len(self.weights)))
        hi = np.empty_like(lo)
        for i in blocks:
            window = slice(i, i + CHUNK)
            lo[window], hi[window] = env.interval(0.5 * (grid[window] - anchor))
        return env.value, lo, hi

    def extrema(self):
        """Keep feasible endpoints and eliminate only dominated completions."""
        grid = choices(self.gaps)
        if len(grid) <= 32:
            scores = np.stack([self.score(row) for row in grid])
            return scores.min(axis=0), scores.max(axis=0)
        # A balanced, feasible anchor. Use the same first pass for all
        # comparisons. Later passes can specialize to one signed objective.
        origin = np.concatenate(
            [np.full(5, m // 5) + (np.arange(5) < m % 5) for m in self.gaps]
        )
        value, lo, hi = self.surround(grid, origin)

        def minimize(j, sign, lower):
            keep = (lower <= sign * value[j] + MARGIN) & np.any(grid != origin, axis=1)
            rows = grid[keep]
            bound = lower[keep]
            best = sign * value[j]
            while len(rows):
                i = int(np.argmin(bound))
                if len(rows) <= 6:
                    return min(best, min(sign * self.score(x)[j] for x in rows))
                here, l, h = self.surround(rows, rows[i])
                best = min(best, sign * here[j])
                bound = np.maximum(bound, l[:, j] if sign > 0 else -h[:, j])
                keep = bound <= best + MARGIN
                keep[i] = False
                rows, bound = rows[keep], bound[keep]
            return best

        return (
            np.array([minimize(j, 1, x) for j, x in enumerate(lo.T)]),
            -np.array([minimize(j, -1, -x) for j, x in enumerate(hi.T)]),
        )


def bank(directory):
    cohorts = {g: study.data.read(directory, g)[0] for g in ("home", "hospital")}
    groups = sorted(
        {study.age.bucket(n.age) for rows in cohorts.values() for n in rows}
    )
    u = np.random.default_rng(804377).random((study.data.SCORED, base.DRAWS))
    params = study.frozen()
    paths = []
    spreads = []
    masked = {g: [] for g in cohorts}
    for ix, key in enumerate(["memory", "duration", *groups]):
        print("Forecast", ix + 1, "of", len(groups) + 2, flush=True)
        generator = base.trained() if ix < 2 else study.age.generator(params, key)
        path = generator.draws(key if ix < 2 else "memory", u)
        times, _ = base.allocation(path)
        paths.append(times)
        flat = times.reshape(len(times), -1)
        spreads.append(0.5 * np.linalg.norm(flat[::2] - flat[1::2], axis=1).mean())
        for g, nights in cohorts.items():
            labels = np.stack([n.stages[: len(u)] for n in nights], axis=1)
            masked[g].append(
                base.autonomous(path, labels)["energy_minutes"].mean(axis=1)
            )
    return cohorts, groups, np.stack(paths), np.array(spreads), masked


def coefficients(nights, groups):
    """One vote per participant, even when two nights contribute."""
    donors = Counter(study.age.bucket(a) for a in study.cues(nights).values())
    size = sum(donors.values())
    random = np.array([0.0, 0.0, *[donors[g] / size for g in groups]])
    eyes = np.eye(len(groups) + 2)
    memory, duration = eyes[:2]
    for n in nights:
        assigned = eyes[2 + groups.index(study.age.bucket(n.age))]
        yield np.stack([memory - duration, assigned - random, assigned - memory])


def cohort(nights, groups, paths, spreads, masked):
    mix = base.participants(nights, [True] * len(nights))
    outer = []
    low = []
    high = []
    original = []
    slow = []
    model = paths[:, :, :, 3].sum(axis=2).mean(axis=1)
    total = largest = 0
    for i, (n, w) in enumerate(zip(nights, coefficients(nights, groups), strict=True)):
        truth = n.stages[: study.data.SCORED]
        task = Task(paths, spreads, truth, w)
        count = math.prod(math.comb(int(m) + 4, 4) for m in task.gaps)
        largest = max(largest, count)
        total += count
        if count > 1000:
            print("Distinct vectors in one search", count, flush=True)
        a, b = task.extrema()
        limits = soft_enclosure(paths, spreads, truth, w)
        if np.any(a < limits[0] - MARGIN) or np.any(b > limits[1] + MARGIN):
            raise ValueError("Discrete result outside soft-label enclosure")
        outer.append(limits)
        low.append(a)
        high.append(b)
        original.append(w @ masked[:, i])
        actual = np.count_nonzero(truth == 3) * 0.5
        slow.append(
            [
                actual,
                actual + task.gaps.sum() * 0.5,
                model[0],
                model[2 + groups.index(study.age.bucket(n.age))],
            ]
        )
    l = mix @ low
    h = mix @ high
    observed = mix @ original
    soft = np.tensordot(mix.mean(axis=0), outer, axes=1)
    stats = {}
    for j, name in enumerate(NAMES):
        stats[name] = {
            "masked": float(observed[:, j].mean()),
            "completed": [float(l[:, j].mean()), float(h[:, j].mean())],
            "soft_outer": [float(soft[0, j]), float(soft[1, j])],
            "masked_improved": int((observed[:, j] < 0).sum()),
            "improved": [int((h[:, j] < 0).sum()), int((l[:, j] < 0).sum())],
        }
    left, right, plain, assigned = map(float, (mix @ slow).mean(axis=0))
    return {
        "people": len(mix),
        "nights": len(nights),
        "missing": int(sum(study.data.SCORED - n.known for n in nights)),
        "vectors": total,
        "largest_search": largest,
        "contrasts": stats,
        "slow_minutes": {
            "observed": [left, right],
            "memory": plain,
            "matched": assigned,
        },
    }


def report(directory):
    reference = json.loads(base.OUT.read_text())
    cue = json.loads(study.OUT.read_text())
    samples, groups, paths, spreads, masked = bank(directory)
    result = {"draws": base.DRAWS, "age_fit": study.REF, "base": base.WEIGHT_REF}
    for g, nights in samples.items():
        print("Completing", g, flush=True)
        out = cohort(nights, groups, paths, spreads, np.array(masked[g]))
        scores = cue[g]["all"]["scores"]["energy_minutes"]
        ref = reference[g]["all"]["contrasts"][NAMES[0]]["energy_minutes"]
        expected = (
            (ref["difference"], ref["wins"]),
            (scores["assignment"], scores["better_than_random_mean"]),
            (
                scores["matched_minus_free"]["difference"],
                scores["matched_minus_free"]["wins"],
            ),
        )
        for x, (d, wins) in zip(out["contrasts"].values(), expected, strict=True):
            if abs(x["masked"] - d) > 1e-8 or x["masked_improved"] != wins:
                raise ValueError("Masked benchmark mismatch")
        result[g] = out
        print(base.snapshot(out), flush=True)
    return result


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("directory", type=Path)
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()
    payload = (
        json.dumps(base.snapshot(report(args.directory)), allow_nan=False, indent=2)
        + "\n"
    )
    if args.write:
        OUT.write_text(payload)
    elif OUT.read_text() != payload:
        raise SystemExit("Completion limits changed")
    print("Verified complete-grid bounds")
