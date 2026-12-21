"""How much of a late message's contribution is specific to its own start?"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from fractions import Fraction
from functools import lru_cache
from pathlib import Path

import numpy as np

if __package__:
    from . import arrival_study as original
else:
    import arrival_study as original

f = original.f
s = f.s
PLAN = "9b9108bd2d127c6c164660bc9bd1ec5b59a0fa4a"
INITIAL = "484572f89642bd35cc18acfbdc74043072ac2f05"
PIN = "438855fa7e08ced9b3c06dfd72ce0f09fecae2503f7cc6d2ee6f133009a30108"
OUTPUT = s.HERE / "arrival_shift_results.json"
KEYS = ("replay", "omit", "now")
DRAWS = 10000


@dataclass(frozen=True)
class Series:
    y: np.ndarray
    replay: np.ndarray
    omit: np.ndarray
    now: np.ndarray

    def common(self):
        complete = np.isfinite(self.y).all(1)
        return Series(
            *(x[complete] for x in (self.y, self.replay, self.omit, self.now))
        )

    def __len__(self):
        return len(self.y)


def collect(folder, root, old, external):
    sessions, foods = f.load(folder, external)
    subjects = {}
    for k in (7,) if external else range(7):
        test = [j for j, z in enumerate(sessions) if k == 7 or z.person % 7 == k]
        logs = [sessions[i] for i in test]
        idx, _ = f.cases(logs, [foods[i] for i in test], f.PRIMARY)
        nets = f.models(f.weights(root, old, k)[0])
        hist = f.record(nets, logs)
        paths, _ = f.branches(nets, logs, idx, hist, f.PRIMARY)
        y = f.observations(logs, idx)[:, :, 0]
        for person in np.unique(idx.people):
            if person in subjects:
                raise ValueError("Repeated fold")
            rows = (idx.people == person) & np.isfinite(y[:, 1])
            if rows.any():
                preds = [
                    paths[m].mean[rows, :, 0][:, np.subtract(f.STEPS, 1)] for m in KEYS
                ]
                subjects[person] = Series(y[rows], *preds)
    return [subjects[k] for k in sorted(subjects)]


@lru_cache(maxsize=8)
def draws(n, external):
    rng = np.random.default_rng(94301 + int(external))
    return rng.integers(n, size=(DRAWS, n))


def estimate(values, external, bootstrap=None):
    delta = np.asarray(values)
    if delta.ndim != 1 or len(delta) < 10 or not np.isfinite(delta).all():
        raise ValueError("Insufficient finite paired values")
    if bootstrap is None:
        bootstrap = delta[draws(len(delta), external)].mean(axis=1)
    return {
        "mean": delta.mean(),
        "improved": int((delta < 0).sum()),
        "interval": np.quantile(bootstrap, [0.025, 0.975]),
    }


def replacement(anchor, target, change):
    """Uniformly choose a different change for each start in this participant."""
    size = len(target)
    if size < 2:
        raise ValueError("No alternative")
    cost = np.abs(anchor[:, None] + change[None, :] - target[:, None])
    np.fill_diagonal(cost, 0.0)
    direct = cost.sum(axis=1) / (size - 1)
    # Independent O(n log n) expectation. Sort shifts and split at each residual.
    shifts = np.sort(change)
    prefix = np.r_[0.0, shifts.cumsum()]
    residual = target - anchor
    insert = np.searchsorted(shifts, residual)
    lower = residual * insert - prefix[insert]
    upper = prefix[-1] - prefix[insert] - residual * (size - insert)
    alternate = (lower + upper - np.abs(change - residual)) / (size - 1)
    if not np.allclose(direct, alternate, atol=1e-10, rtol=0):
        raise ValueError("Exchange computation")
    return direct.mean()


def per_person(z, first, second, fixed):
    alt = getattr(z, first)[:, 1]
    baseline = getattr(z, second)[:, 1]
    y = z.y[:, 1]
    shift = alt - baseline
    base_error = np.abs(baseline - y)
    alt_error = np.abs(alt - y)
    delta = alt_error - base_error
    below = y < np.minimum(alt, baseline)
    above = y > np.maximum(alt, baseline)
    groups = {"below": below, "above": above, "between": ~(below | above)}
    signs = {"positive": shift > 0, "nonpositive": shift <= 0}
    out = {
        "anchor": base_error.mean(),
        "alternative": alt_error.mean(),
        "fixed": np.abs(baseline + fixed - y).mean(),
        "average": np.abs(baseline + shift.mean() - y).mean(),
        "anchor_signed": (baseline - y).mean(),
        "alternative_signed": (alt - y).mean(),
        "absolute_shift": np.abs(shift).mean(),
    }
    if len(z) > 1:
        out["exchange"] = replacement(baseline, y, shift)
    for subsets in (groups, signs):
        total = 0.0
        for label, m in subsets.items():
            out["fraction_" + label] = m.mean()
            out["contribution_" + label] = amount = np.where(m, delta, 0.0).mean()
            total += amount
        if abs(total - delta.mean()) > 1e-10:
            raise ValueError("Decomposition error")
    return out


def comparison(groups, external, first, second, fixed):
    data = [per_person(z, first, second, fixed) for z in groups]
    report = {"people": len(data), "starts": sum(len(z) for z in groups)}
    if len(data) < 10:
        return report, None
    all_keys = set.intersection(*(set(row) for row in data))
    report["estimates"] = {
        k: np.mean([z[k] for z in data]) for k in all_keys if k != "exchange"
    }
    report["delta"] = {
        key: estimate([d["alternative"] - d[key] for d in data], external)
        for key in ("anchor", "fixed", "average")
    }
    keep = [d for d in data if "exchange" in d]
    subset = {
        "people": len(keep),
        "starts": sum(len(z) for z in groups if len(z) > 1),
        "ordered_pairs": sum(len(z) * (len(z) - 1) for z in groups),
    }
    report["swaps"] = subset
    if len(keep) < 10:
        return report, None
    changes = np.array([d["alternative"] - d["exchange"] for d in keep])
    for key in ("exchange", "anchor", "alternative"):
        subset[key] = np.mean([d[key] for d in keep])
    subset["paired"] = estimate(changes, external)
    return report, changes


def trajectory(groups, external):
    common = [x for g in groups if len(x := g.common())]
    rows = {"people": len(common), "starts": sum(len(z) for z in common)}
    if len(common) < 10:
        return rows
    record = []
    for z in common:
        shift = z.now[:, 1:2] - z.replay[:, 1:2]
        variants = (z.replay, z.now, z.replay + shift, z.now - shift)
        if not (
            np.allclose(variants[2][:, 1], z.now[:, 1])
            and np.allclose(variants[3][:, 1], z.replay[:, 1])
        ):
            raise ValueError("Mismatched +30 anchor")
        record.append(np.abs(np.stack(variants) - z.y).mean(1))
    costs = np.stack(record)
    labels = ("replay", "now", "replay_plus", "now_minus")
    rows["leads"] = {}
    for j, minute in enumerate((15, 30, 60, 120, None)):
        scores = costs[:, :, j] if minute else costs.mean(2)
        rows["leads"][str(minute or "all")] = {
            "mae": dict(zip(labels, scores.mean(0), strict=True)),
            "now-replay": estimate(scores[:, 1] - scores[:, 0], external),
            "now-replay_plus": estimate(scores[:, 1] - scores[:, 2], external),
            "now_minus-replay": estimate(scores[:, 3] - scores[:, 0], external),
        }
    return rows


def exclude_medians(ids, weights):
    """Sorted residual locations for each draw, omitting all copies of a person."""
    n = weights.shape[1]
    counts = np.bincount(ids, minlength=n)
    if len(counts) != n or not counts.all() or np.any(weights < 0):
        raise ValueError("Missing participant or invalid weight")
    prefix = np.cumsum(np.eye(n, dtype=int)[ids], axis=0)
    fractions = prefix / counts
    if np.any((weights > 0).sum(axis=1) < 2):
        raise ValueError("Two different participants required")
    result = np.empty_like(weights, dtype=int)
    cols = np.arange(n)[None, :]
    for start in range(0, len(weights), 256):
        block = weights[start : start + 256]
        rows = np.arange(len(block))[:, None]
        total = block.sum(1, keepdims=True) - block
        cumulative = block @ fractions.T
        left, right = np.zeros_like(block), np.full_like(block, len(ids) - 1)
        while (right > left).any():
            mid = (left + right) // 2
            gap = 2 * (cumulative[rows, mid] - block * fractions[mid, cols]) - total
            enough = (gap >= 0) | (left == right)
            # Resolve exact ties in rational arithmetic, including duplicated people.
            for i, j in zip(
                *np.nonzero((np.abs(gap) < 1e-10) & (left < right)), strict=True
            ):
                w = block[i].copy()
                w[j] = 0
                top = w * prefix[mid[i, j]]
                exact = sum(
                    Fraction(int(x), int(y))
                    for x, y in zip(top, counts, strict=True)
                    if x
                )
                enough[i, j] = 2 * exact >= int(total[i, j])
            left = np.where(enough, left, mid + 1)
            right = np.where(enough, mid, right)
        result[start : start + len(block)] = left
    return result


def recalibration(groups, external):
    people = len(groups)
    midpoint = np.concatenate(
        [z.y[:, 1] - (z.now[:, 1] + z.replay[:, 1]) / 2 for z in groups]
    )
    who = np.repeat(np.arange(people), list(map(len, groups)))
    order = np.argsort(midpoint)
    offsets = midpoint[order]
    selected = draws(people, external)
    counts = np.zeros((DRAWS, people), dtype=int)
    np.add.at(counts, (np.arange(DRAWS)[:, None], selected), 1)
    eligible = counts.max(1) < people
    all_weights = np.vstack((np.ones(people, dtype=int), counts[eligible]))
    locations = exclude_medians(who[order], all_weights)
    costs = {}
    for label in ("now", "replay"):
        pooled = np.stack(
            [
                np.abs(
                    (getattr(z, label)[:, 1] - z.y[:, 1])[None, :] + offsets[:, None]
                ).mean(axis=1)
                for z in groups
            ]
        )
        costs[label] = pooled[np.arange(people)[None, :], locations]
    diff = costs["now"] - costs["replay"]
    boot = (diff[1:] * counts[eligible]).sum(1) / people
    held = offsets[locations[0]]
    return {
        "omitted_draws": int((~eligible).sum()),
        "offset_range": [held.min(), held.max()],
        "mae": {label: cost[0].mean() for label, cost in costs.items()},
        "paired": estimate(diff[0], external, boot),
    }


def evaluate(groups, external, previous):
    a, c = comparison(groups, external, "now", "replay", 4.0)
    b, d = comparison(groups, external, "replay", "omit", 5.0)
    if a["people"] != previous["people"] or a["starts"] != previous["scored"]:
        raise ValueError("Different primary observations")
    for doc, u, v in ((a, "now", "replay"), (b, "replay", "omit")):
        if (
            abs(doc["estimates"]["alternative"] - previous["mae"][u]) > 1e-6
            or abs(doc["estimates"]["anchor"] - previous["mae"][v]) > 1e-6
        ):
            raise ValueError("Initial scores did not reproduce")
    result = {
        "now_vs_replay": a,
        "replay_vs_omit": b,
        "matched_trajectory": trajectory(groups, external),
        "leave_person_out_recalibration": recalibration(groups, external),
    }
    if c is not None and d is not None:
        result["matching_change_now_vs_replay"] = estimate(c - d, external)
    return result


def study(brno, duke, root, old):
    if s.digest(original.OUTPUT) != PIN:
        raise ValueError("Check earlier analysis")
    initial = json.loads(original.OUTPUT.read_text())
    result = {"plan": PLAN, "original": INITIAL, "results_sha256": PIN}
    for label, source in (("brno", brno), ("duke", duke)):
        external = label == "duke"
        groups = collect(source, root, old, external)
        report = evaluate(
            groups, external, initial[label]["scores"]["30"]["glucose"]["30"]
        )
        print(label, report["now_vs_replay"]["swaps"], flush=True)
        result[label] = report
    return result


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("brno", "duke", "new", "old"):
        p.add_argument(name, type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    text = (
        json.dumps(
            original.pack(study(args.brno, args.duke, args.new, args.old)),
            sort_keys=True,
            indent=2,
            allow_nan=False,
        )
        + "\n"
    )
    if args.check:
        if OUTPUT.read_text() != text:
            raise ValueError("Changed decomposition")
    else:
        OUTPUT.write_text(text)
    print(s.digest(OUTPUT))
