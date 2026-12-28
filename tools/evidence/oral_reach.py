"""Retrospective reachability of the sampled oral enrichment trajectories.

The unknown positive scale is shared by all post-dose times of one visit.
No other visit contributes information. The fitted paths are witnesses of
feasibility using ALL observations. They are not forecasts.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import oral_label as m
else:
    import oral_label as m

PLAN = "d358582c85facdaa7e54cc7750860c0b9a0b9527"
OUTPUT = m.BASE / "oral_reach_summary.json"


def endpoints():
    raw = json.loads(
        subprocess.check_output(
            ["node", str(m.BASE / "oral_label_sweep.cjs"), "--endpoint-maps"], text=True
        )
    )
    if tuple(x["key"] for x in raw) != m.ARMS:
        raise ValueError("History order")
    z = np.asarray([x["endpoints"] for x in raw])
    if z.shape != (3, 2, 120, 2) or not np.all((0 < z) & (z <= 1)) or np.any(z[:, 1] > z[:, 0]):
        raise ValueError("Change in endpoint maps")
    return z


def center(v, times):
    return np.sum(v * times, axis=-1) / np.sum(v, axis=-1)


def switches(bounds, times):
    """Sharp temporal center range over all independent minute rates."""
    n = bounds.shape[1]

    def paths(first):
        f = np.zeros(n + 1)
        out = []
        for t in range(1, n + 1):
            # Path k uses first for k steps then the other endpoint.
            h, b = bounds[first, t - 1]
            g, d = bounds[1 - first, t - 1]
            f[t:] = h * f[t:] + b
            f[:t] = g * f[:t] + d
            if t in times:
                out.append(f.copy())
        return np.array(out).T

    results = []
    for first, which in ((0, np.argmin), (1, np.argmax)):
        paths_at_t = paths(first)
        c = center(paths_at_t, times)
        k = int(which(c))
        results.append((float(c[k]), k, paths_at_t[k]))
    return results


def blocks(bounds, times):
    """Compose minute maps across all ordered pairs of sample times."""
    if (
        np.ndim(bounds) != 3
        or bounds.shape[0] != 2
        or bounds.shape[2] != 2
        or not np.all((bounds > 0) & (bounds <= 1))
        or np.any(bounds[1] > bounds[0])
    ):
        raise ValueError("Invalid interval maps")
    if list(times) != sorted(set(times)) or times[0] < 1 or times[-1] != bounds.shape[1]:
        raise ValueError("Sample times")
    pairs = []
    table = []
    for i, p in enumerate([0, *times[:-1]]):
        h = np.ones(2)
        b = np.zeros(2)
        for j, t in enumerate(times[i:], start=i + 1):
            for q in range(p, t):
                a, d = bounds[:, q, :].T
                h = h * a
                b = a * b + d
            pairs.append((i, j))
            table.append((h.copy(), b.copy()))
            p = t
    return np.asarray(pairs), np.asarray(table)


def reconstruct(y, pairs, table, gain, epsilon):
    """Build a witness inside each observation band and verify each step."""
    ix = pairs[:, 1] - pairs[:, 0] == 1
    maps = table[ix]
    lo = [0.0]
    hi = [0.0]
    tol = max(y) * 1e-10
    for value, ((a, c), (b, d)) in zip(y, maps, strict=True):
        lo.append(max(value - epsilon, c * lo[-1] + d * gain))
        hi.append(min(value + epsilon, a * hi[-1] + b * gain))
        if lo[-1] > hi[-1] + tol:
            raise ValueError("Empty reachable interval")
    z = [(lo[-1] + hi[-1]) / 2]
    for j in reversed(range(len(y))):
        (a, c), (b, d) = maps[j]
        x = max(lo[j], (z[-1] - b * gain) / a)
        u = min(hi[j], (z[-1] - d * gain) / c)
        if x > u + tol:
            raise ValueError("Empty predecessor")
        z.append((x + u) / 2)
    z = np.array(z[::-1])
    z[0] = 0.0
    upper = maps[:, 0, 0] * z[:-1] + maps[:, 1, 0] * gain
    lower = maps[:, 0, 1] * z[:-1] + maps[:, 1, 1] * gain
    if not (
        np.all(z[1:] <= upper + tol)
        and np.all(z[1:] >= lower - tol)
        and np.max(np.abs(z[1:] - y)) <= epsilon + tol
        and np.all(z <= gain + tol)
    ):
        raise ValueError("Witness invalid")
    return z[1:]


def best(y, transfer):
    """Eliminate latent values, then solve all affine scale bounds at once."""
    if np.ndim(y) != 1 or not np.all(np.isfinite(y) & (y > 0)):
        raise ValueError("Positive post-dose series required")
    pairs, table = transfer
    i, j = pairs.T
    v = np.r_[0, y]
    a, b = table[:, :, 0].T  # maximal response for given incoming fraction
    c, d = table[:, :, 1].T  # minimal response
    # Exact observation at time zero is not given a tolerance.
    lower = (v[j] - a * v[i]) / b
    down = (1 + a * (i != 0)) / b
    upper = (v[j] - c * v[i]) / d
    up = (1 + c * (i != 0)) / d
    # Include 0 as another lower bound, to rule out a negative gain.
    lower = np.r_[lower, 0.0]
    down = np.r_[down, 0.0]
    limits = (lower[:, None] - upper) / (down[:, None] + up)
    error = max(0.0, float(np.max(limits)))
    gain = (np.max(lower - error * down) + np.min(upper + error * up)) / 2
    if gain <= 0:
        raise ValueError("No positive scale")
    lower_idx, upper_idx = np.unravel_index(np.argmax(limits), limits.shape)
    active = [pairs[lower_idx].tolist() if lower_idx < len(pairs) else None, pairs[upper_idx].tolist()]
    return dict(error=error, gain=float(gain), active=active, fit=reconstruct(y, pairs, table, gain, error))


def constant(y, grid):
    # Same free gain, but each candidate is one fixed fraction curve.
    x = grid[:, None, :]
    z = grid[:, :, None]
    e = (y[:, None] * x - y * z) / (x + z)
    loss = e.max(axis=(1, 2))
    j = int(np.argmin(loss))
    return float(loss[j]), j


def distribution(v):
    return {
        "min": float(np.min(v)),
        "median": float(np.median(v)),
        "max": float(np.max(v)),
        "exceeds_pct": {str(x): int(np.sum(v > x)) for x in [5, 10, 20]},
    }


def analyze(y, edges, grid):
    if y.shape != (12, 3, len(m.TIMES)):
        raise ValueError("Incomplete set")
    all_errors = []
    summary = {}
    for j, arm in enumerate(m.ARMS):
        v = y[:, j]
        transfer = blocks(edges[j], m.TIMES)
        (lo, k, early), (hi, latest_at, late) = switches(edges[j], m.TIMES)
        c = center(v, m.TIMES)

        def compare(z):
            fit = best(z, transfer)
            gap, index = constant(z, grid[:, j])
            if gap + 1e-10 < fit["error"]:
                raise ValueError("Variable exchange must include all constant paths")
            return {
                "variable_pct": 100 * fit["error"] / z.max(),
                "grid_pct": 100 * gap / z.max(),
                "grid_rate": m.GRID[index],
                "witness": fit["fit"].tolist(),
                "gain": fit["gain"],
                "max_abs_error": fit["error"],
                "active_pairs_min": [
                    [0 if a == 0 else m.TIMES[a - 1] for a in pair] if pair is not None else []
                    for pair in fit["active"]
                ],
            }

        errors = np.array([[fit["variable_pct"], fit["grid_pct"]] for fit in map(compare, v)])
        all_errors.append(errors)
        avg = v.mean(axis=0)
        summary[arm] = {
            "center": {
                "earliest": lo,
                "latest": hi,
                "zero_then_five_at": k,
                "five_then_zero_at": latest_at,
                "visits_earlier": int((c < lo).sum()),
                "visits_later": int((c > hi).sum()),
                "early_fractions": early.tolist(),
                "late_fractions": late.tolist(),
            },
            "variable": distribution(errors[:, 0]),
            "grid": distribution(errors[:, 1]),
            "mean_curve": {"observed": avg.tolist(), "center": float(center(avg, m.TIMES)), **compare(avg)},
        }
    total = np.concatenate(all_errors)
    return {
        "plan": PLAN,
        "post_hoc": True,
        "histories": summary,
        "overall": {"variable": distribution(total[:, 0]), "grid": distribution(total[:, 1])},
    }


def render(y, edges, grid):
    def tidy(v):
        if isinstance(v, dict):
            return {k: tidy(x) for k, x in v.items()}
        if isinstance(v, list):
            return [tidy(x) for x in v]
        if isinstance(v, (float, np.floating)):
            return round(float(v), 9)
        return v

    return json.dumps(tidy(analyze(y, edges, grid)), indent=2, allow_nan=False) + "\n"


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    g = p.add_mutually_exclusive_group()
    g.add_argument("--check", action="store_true")
    g.add_argument("--write", action="store_true")
    opts = p.parse_args()
    y = m.observations(opts.directory)
    model = m.curves()
    if m.render(y, model) != m.OUTPUT.read_text(encoding="utf-8"):
        raise SystemExit("The original result changed")
    text = render(y, endpoints(), model[0])
    if opts.check:
        if OUTPUT.read_text(encoding="utf-8") != text:
            raise SystemExit("Reachability analysis changed")
        print("Reachability analysis reproduced")
    elif opts.write:
        OUTPUT.write_text(text, encoding="utf-8")
    else:
        print(text, end="")


if __name__ == "__main__":
    main()
