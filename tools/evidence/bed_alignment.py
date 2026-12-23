"""Sharp alignment bounds for two displayed rotation clocks on HAPT.

See BED_ALIGNMENT_PLAN.md. Only the aggregate sensitivity curves leave
the analysis. Time is in seconds. Positive offsets delay the animation.
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from dataclasses import dataclass, field
from math import fsum
from pathlib import Path

import numpy as np

if __package__:
    from . import bed_render as render
else:
    import bed_render as render

bed, study = render.bed, render.study
OUTPUT = Path(__file__).with_name("bed_alignment_results.json")
RADII = (0.0, 0.02, 0.05, 0.1, 0.25, 0.5, 1.0, 2.0)


def inverse(t, cdf, knots):
    """One-sided quantiles on open probability intervals.

    On a plateau the two limits at one probability differ. The plateau
    itself contributes no mass. Do not interpolate across this time gap.
    """
    t, cdf = np.asarray(t), np.asarray(cdf)
    if (
        len(t) != len(cdf)
        or cdf[0] != 0
        or cdf[-1] != 1
        or not (np.diff(t) > 0).all()
        or not (np.diff(cdf) >= 0).all()
    ):
        raise ValueError("Expected a continuous linear CDF")
    i = np.searchsorted(cdf, knots[:-1], side="right") - 1
    if np.any(knots[1:] > cdf[i + 1]):
        raise ValueError("Missing probability knot")

    def at(q):
        u = (q - cdf[i]) / (cdf[i + 1] - cdf[i])
        return (1 - u) * t[i] + u * t[i + 1]

    return np.array([at(knots[:-1]), at(knots[1:])])


@dataclass(frozen=True)
class Mixture:
    """A signed sum of uniform intervals and atoms of specified mass."""

    lo: np.ndarray
    hi: np.ndarray
    weight: np.ndarray

    @classmethod
    def residual(cls, x, f, y, g):
        """Observed quantile less proposed, for a common uniform rank."""
        p = np.union1d(f, g)
        a, b = inverse(y, g, p) - inverse(x, f, p)
        return cls(np.minimum(a, b), np.maximum(a, b), np.diff(p))

    @classmethod
    def combine(cls, terms):
        rows = [(m.lo, m.hi, m.weight * w) for m, w in terms]
        return cls(*(np.concatenate(v) for v in zip(*rows, strict=True)))

    def mean(self):
        return fsum((self.lo + self.hi) * self.weight / 2)

    def polynomial(self):
        # The mass per second is the coefficient of the quadratic
        # term. A running +/- sum loses precision for narrow uniforms.
        # Recompute the sum of the active heights at each event.
        edges, idx = np.unique(np.r_[self.lo, self.hi], return_inverse=True)
        start, stop = np.split(idx, 2)
        n = len(edges)
        if not n:
            raise ValueError("Empty mixture")
        changes = defaultdict(list)
        atoms = np.zeros(n)
        for i, (a, b, m) in enumerate(zip(start, stop, self.weight, strict=True)):
            if a == b:
                atoms[a] += m
            else:
                changes[a].append(i)
                changes[b].append(i)
        active = {}
        density = np.zeros(n)
        for j in range(n):
            for i in changes[j]:
                if start[i] == j:
                    active[i] = self.weight[i] / (self.hi[i] - self.lo[i])
                else:
                    del active[i]
            density[j] = fsum(active.values())
        total = fsum(self.weight)
        # Identical unit masses cancel in a contrast. Avoid extending
        # a rounding residual as a nonzero slope into a constant tail.
        if abs(total) < 1e-13:
            total = 0.0
        dx = np.diff(edges)
        slope = -total + 2 * (
            np.cumsum(atoms) + np.r_[0.0, np.cumsum(density[:-1] * dx)]
        )
        value = (
            self.mean()
            - edges[0] * total
            + np.r_[0.0, np.cumsum(dx * (slope[:-1] + density[:-1] * dx))]
        )
        if not (
            abs(slope[-1] - total) < 1e-10
            and abs(value[-1] + self.mean() - total * edges[-1]) < 1e-10
        ):
            raise ArithmeticError("Inconsistent tails")
        slope[-1] = total
        return Piecewise(edges, value, slope, density)


@dataclass
class Piecewise:
    """E |residual − offset|, or a signed contrast of such losses."""

    x: np.ndarray
    y: np.ndarray
    slope: np.ndarray
    square: np.ndarray
    candidates: np.ndarray = field(init=False)
    radius: np.ndarray = field(init=False)
    low: np.ndarray = field(init=False)
    high: np.ndarray = field(init=False)

    def __call__(self, z):
        z = np.asarray(z)
        j = np.maximum(np.searchsorted(self.x, z, side="right") - 1, 0)
        d = z - self.x[j]
        return np.where(
            z < self.x[0],
            self.y[0] - self.slope[-1] * (z - self.x[0]),
            self.y[j] + d * (self.slope[j] + d * self.square[j]),
        )

    def __post_init__(self):
        moving = np.flatnonzero(self.square[:-1])
        d = -0.5 * self.slope[moving] / self.square[moving]
        inside = (d > 0) & (d < np.diff(self.x)[moving])
        turn = self.x[moving[inside]] + d[inside]
        points = np.r_[0.0, self.x, turn]
        self.candidates = points[np.argsort(np.abs(points))]
        self.radius = np.abs(self.candidates)
        values = self(self.candidates)
        self.low = np.minimum.accumulate(values)
        self.high = np.maximum.accumulate(values)

    def extrema(self, r=None):
        if r is None:
            if self.slope[-1] != 0:
                raise ValueError("Unbounded loss")
            return np.array([self.low[-1], self.high[-1]])
        if r < 0 or not np.isfinite(r):
            raise ValueError("Invalid radius")
        k = np.searchsorted(self.radius, r, side="right") - 1
        a, b = self([-r, r])
        return np.array([min(self.low[k], a, b), max(self.high[k], a, b)])


def envelope(curves):
    """Vary offsets independently between curves, then average equally."""

    def bounds(radius=None):
        return np.mean([c.extrema(radius) for c in curves], axis=0)

    start = bounds(0)
    limits = bounds()
    critical = None
    if start[1] >= 0:
        critical = 0.0
    elif limits[1] >= 0:
        low = 0.0
        high = max(c.radius[-1] for c in curves)
        for _ in range(45):
            mid = (high + low) / 2
            if bounds(mid)[1] >= 0:
                high = mid
            else:
                low = mid
        critical = float(high)
    return {
        "radius_s": critical,
        "unrestricted": limits.tolist(),
        "bounds": [[r, *bounds(r)] for r in RADII],
    }


def compare_alignment(cells, index):
    methods = {}
    for method in ("direct", "revised"):
        methods[method] = np.array(
            [
                [
                    np.mean([row[method][index] for row in cells[p, a]])
                    for a in study.ACTIONS
                ]
                for p in study.pairs(cells)
            ]
        )
    return study.comparison(methods, reference="revised")


def assess(models, clips, known):
    # For these 36 movements, equal weights on bouts and equal weights
    # within person and direction coincide. Check rather than assume.
    cells = defaultdict(list)
    laws = []
    shifts = np.linspace(-2, 2, 81)
    for c in clips:
        omega = c.omega[1:-1]
        g, _ = render.normalize(np.linalg.norm(omega, axis=1) / bed.HZ)
        y = np.arange(len(g)) / bed.HZ
        row = {}
        proposals = {}
        for name, x, f in render.predict(models[c.direction], y[-1] if known else None):
            if name not in ("direct", "revised"):
                continue
            law = Mixture.residual(x, f, y, g)
            proposals[name] = law
            curve = law.polynomial()
            # Check against exact, independent integration on the time
            # axis every 50 ms. Include negative and positive onsets.
            area = [render.distances(x + t, f, y, g)[0] for t in shifts]
            np.testing.assert_allclose(curve(shifts), area, atol=1e-10, rtol=0)
            row[name] = (float(curve(0)), curve.low[-1], float(curve(law.mean())))
        cells[c.person, c.direction].append(row)
        laws.append(
            Mixture.combine([(proposals["revised"], 1), (proposals["direct"], -1)])
        )
    if (
        len(study.pairs(cells)) != 9
        or len(cells) != 18
        or {len(v) for v in cells.values()} != {2}
    ):
        raise ValueError("Equal weighting not justified")
    pooled = Mixture.combine((m, 1 / len(laws)) for m in laws).polynomial()
    individual = [law.polynomial() for law in laws]
    np.testing.assert_allclose(
        pooled(shifts),
        np.mean([f(shifts) for f in individual], axis=0),
        atol=1e-10,
        rtol=0,
    )
    return {
        "aligned": compare_alignment(cells, 0),
        "optimal": compare_alignment(cells, 1),
        "centroid": compare_alignment(cells, 2),
        "triangle_radius_s": float(-pooled(0) / 2),
        "one_shift": envelope([pooled]),
        "by_bout": envelope(individual),
        "delay_curve": [
            [float(x), float(v)] for x, v in zip(shifts, pooled(shifts), strict=True)
        ],
    }


def evaluate(archive):
    train = bed.observations(bed.load(archive, "Train"))
    if bed.asset(bed.fit(train)) != bed.ASSET.read_text():
        raise ValueError("Unfrozen training fit")
    models = study.clocks(train)
    render.render(models)
    clips = bed.load(archive, "Test")
    result = {}
    previous = json.loads(
        Path(__file__).with_name("bed_render_results.json").read_text()
    )
    for k in ("typical", "known"):
        group = assess(models, clips, k == "known")
        if (
            study.rounded(group["aligned"]["direct"])
            != previous[k]["revised_minus_direct"]
        ):
            raise ValueError("Changed zero-offset result")
        result[k] = group
    return study.rounded(result)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = evaluate(args.archive)
    snapshot = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.check:
        if OUTPUT.read_text() != snapshot:
            raise SystemExit("Alignment results changed")
    else:
        OUTPUT.write_text(snapshot)
    for k, g in result.items():
        print(
            k,
            "radii",
            g["triangle_radius_s"],
            g["by_bout"]["radius_s"],
            g["one_shift"]["radius_s"],
        )
        print(
            k,
            "aligned, optimum and centroid contrasts",
            *(
                g[m]["direct"]["both_minus_baseline"]["delta"]
                for m in ("aligned", "optimal", "centroid")
            ),
        )


if __name__ == "__main__":
    main()
