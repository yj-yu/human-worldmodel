"""Compare prefix length, recency and continual fitting on identical held targets."""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path

import numpy as np

if __package__:
    from . import local_match as earlier
else:
    import local_match as earlier

sim = earlier.sim
PLAN = "9491e3d473f62b2e6eea88c21215737e2d1f887f"
PARENT = "e3c911534edadd828fa656b27dda318719d0cb954020c49cc6e8d608fba46c9f"
OUTPUT = Path(__file__).with_name("local_length_results.json")
POLICIES = (
    "prefix192",
    "last96",
    "last48",
    "first96",
    "first48",
    "continue",
    "rolling96",
)
PAIRS = (
    ("prefix192", "last96"),
    ("prefix192", "last48"),
    ("last96", "last48"),
    ("last96", "first96"),
    ("last48", "first48"),
    ("prefix192", "first96"),
    ("prefix192", "first48"),
    ("continue", "prefix192"),
    ("continue", "rolling96"),
    ("rolling96", "last96"),
    ("rolling96", "prefix192"),
)


def windows(stop, policy):
    zeros = np.zeros_like(stop)
    limits = {
        "prefix192": (zeros, zeros + 192),
        "last96": (zeros + 96, zeros + 192),
        "last48": (zeros + 144, zeros + 192),
        "first96": (zeros, zeros + 96),
        "first48": (zeros, zeros + 48),
        "continue": (zeros, stop),
        "rolling96": (stop - 96, stop),
    }
    if (stop < 192).any():
        raise ValueError("Not yet calibrated")
    return limits[policy]


def estimates(x, z, before, test, *, check=True):
    if len(test) != len(before) or (before > len(x)).any():
        raise ValueError("Missing origin")
    xx = x[:, :, None] * x[:, None, :]
    xy = x * z[:, None]
    gram = np.concatenate((np.zeros((1, 11, 11)), xx.cumsum(0)))
    product = np.vstack((np.zeros(11), xy.cumsum(0)))
    result = {}
    for policy in POLICIES:
        start, end = windows(before, policy)
        if ((end > before) | (start < 0) | (end <= start)).any():
            raise ValueError("Future label or empty prefix")
        for name, width in (("context", 6), ("action", 11)):
            lhs = (
                gram[end, :width, :width]
                - gram[start, :width, :width]
                + 32 * np.eye(width)
            )
            rhs = product[end, :width] - product[start, :width]
            delta = np.linalg.solve(lhs, rhs[:, :, None])[:, :, 0]
            shift = (test[:, :width] * delta).sum(1).clip(-1, 1)
            if check:
                # Compare with direct windows of resolved pairs at each issue.
                cache = {}
                for i, (left, right) in enumerate(zip(start, end, strict=True)):
                    key = (int(left), int(right))
                    if key not in cache:
                        a = x[left:right, :width]
                        cache[key] = np.linalg.solve(
                            a.T @ a + 32 * np.eye(width), a.T @ z[left:right]
                        )
                    b = float(test[i, :width] @ cache[key])
                    if abs(shift[i] - min(1, max(-1, b))) > 1e-10:
                        raise ValueError("Direct window mismatch")
            result[name + "_" + policy] = 20 * shift
    return result


def evaluation(stream):
    view = sim.features(stream, 0, 0)
    valid = np.flatnonzero(np.isfinite(view.target))
    arrival = view.step[valid] + 6
    counts = np.searchsorted(arrival, view.step, side="right")
    keep = (counts >= 192) & (view.step >= sim.s.DAY) & np.isfinite(view.target)
    if not keep.any():
        return None
    z = ((view.target[valid] - view.frozen[valid]) / 20).clip(-2, 2)
    shifts = estimates(view.design[valid], z, counts[keep], view.design[keep])
    reference = sim.run(view, 6)[0]
    y = view.target[keep]
    v = view.frozen[keep]
    predictions = {"fixed": v, **{k: v + d for k, d in shifts.items()}}
    for col, name in ((2, "context"), (3, "action")):
        if not np.allclose(
            predictions[name + "_continue"], reference[keep, col], rtol=0, atol=1e-9
        ):
            raise ValueError("Changed continuing forecasts")
    return stream.exposure[keep, 0] * 50 >= 10 - 1e-5, {
        k: abs(p - y) for k, p in predictions.items()
    }


def contrasts():
    for name in ("action", "context"):
        for policy in POLICIES:
            yield name + "_" + policy, "fixed"
        for a, b in PAIRS:
            yield name + "_" + a, name + "_" + b
    for policy in POLICIES:
        yield "action_" + policy, "context_" + policy


def report(groups, old, external):
    counts = [sum(len(a["fixed"]) for a in rows) for _, rows in sorted(groups.items())]
    eligible = [row for row, n in zip(sorted(groups), counts, strict=True) if n]
    n = len(eligible)
    result = {"people": n, "issues": sum(counts)}
    if n != old["people"] or sum(counts) != old["issues"] or old["singleton_groups"]:
        raise ValueError("Eligible target set changed")
    if n < 10:
        return result
    errors = {
        k: np.array(
            [np.concatenate([s[k] for s in groups[i]]).mean() for i in eligible]
        )
        for k in groups[eligible[0]][0]
    }
    result["mae"] = {k: float(v.mean()) for k, v in errors.items()}
    for key in ("fixed", "context", "action"):
        method = key if key == "fixed" else key + "_prefix192"
        if abs(result["mae"][method] - old["mae"][key]) > 1e-7:
            raise ValueError("Old result changed")
    result["paired"] = {}
    draw = np.random.default_rng(60861 + int(external)).integers(n, size=(10000, n))
    for first, second in contrasts():
        d = errors[first] - errors[second]
        result["paired"][first + "-" + second] = {
            "mean": float(d.mean()),
            "interval": np.percentile(d[draw].mean(1), [2.5, 97.5]).tolist(),
            "improved": int((d < 0).sum()),
        }
    return result


def run(brno, duke, fits):
    if sim.s.digest(earlier.OUTPUT) != PARENT:
        raise ValueError("Missing original report")
    parent = json.loads(earlier.OUTPUT.read_text())
    summary = {"protocol": PLAN, "parent": PARENT, "model": parent["model"]}
    for label, root in [("brno", brno), ("duke", duke)]:
        external = label == "duke"
        strata = {k: defaultdict(list) for k in ["meal", "all"]}
        for stream in sim.dataset(root, fits, external):
            result = evaluation(stream)
            if result is None:
                continue
            meal, data = result
            strata["all"][stream.person].append(data)
            if meal.any():
                strata["meal"][stream.person].append(
                    {k: a[meal] for k, a in data.items()}
                )
        summary[label] = {}
        for name, groups in strata.items():
            z = report(groups, parent[label]["192"][name], external)
            summary[label][name] = z
            print(label, name, z["people"], z["issues"])
            for a, b in PAIRS:
                if "paired" not in z:
                    continue
                v = z["paired"]["action_" + a + "-action_" + b]
                print(
                    a,
                    b,
                    *(round(x, 4) for x in (v["mean"], *v["interval"])),
                    v["improved"],
                )
    return summary


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("brno", "duke", "fits"):
        p.add_argument(name, type=Path)
    group = p.add_mutually_exclusive_group()
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = p.parse_args()
    content = earlier.study.render(run(args.brno, args.duke, args.fits))
    if args.write:
        OUTPUT.write_text(content)
    if args.check and OUTPUT.read_text() != content:
        raise ValueError("Calibration length report changed")
