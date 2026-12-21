"""Independent point checks for the second-entry study, using direct convolution."""

from __future__ import annotations

import argparse
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

if __package__:
    from . import intake_check as conv
    from . import intake_update as u
else:
    import intake_check as conv
    import intake_update as u


def contrast(row, w):
    times = sorted({a.at for a in row.items})
    t = times[1]
    p = {
        mode: row.history[-1] + 25 * (conv.independent(row, mode) @ w)
        for mode in ("timed", "merged", "first")
    }
    seen = np.flatnonzero(np.isfinite(row.target))
    pre = [j for j in seen if (j + 1) * 5 <= t]
    post = [j for j in seen if j not in pre]
    if pre:
        np.testing.assert_allclose(p["timed"][pre], p["first"][pre], atol=2e-10, rtol=0)
    err = {k: abs(row.target - v) for k, v in p.items()}
    a, b, c = err["timed"], err["first"], err["merged"]
    out = {
        "full": (a - c)[seen].mean(),
        "avoid_early_before": (b - c)[pre].sum() / len(seen),
        "avoid_early_after": (b - c)[post].sum() / len(seen),
        "add_later_after": (a - b)[post].sum() / len(seen),
    }
    if post:
        out["conditional_after"] = (a - b)[post].mean()
    j0 = next(i for i in range(24) if 5 * (i + 1) > t)
    at = [j for j in seen if j0 <= j < j0 + 6]
    if j0 > 18:
        reason = "late"
    elif j0 - 1 not in pre:
        reason = "missing_at_issue"
    elif len(at) < 5:
        reason = "sparse"
    elif len(times) > 2 and times[2] < 5 * (j0 + 6):
        reason = "third"
    else:
        reason = "use"
    if reason != u.subset(row):
        raise ValueError("Selection mismatch")
    if reason != "use":
        return out, len(post), reason, 0
    now = row.target[j0 - 1]
    adjustment = now - p["first"][j0 - 1]
    for step in ("early", "late", "30"):
        preds = defaultdict(list)
        y = []
        for j in at:
            if step == "early" and j - j0 >= 3 or step == "late" and j - j0 < 3:
                continue
            y.append(row.target[j])
            for k, s in (("first", "first"), ("logged", "timed")):
                pred = p[s][j]
                preds[k].append(pred)
                preds["revised_" + k].append(
                    pred + math.exp(-(j - j0 + 1) / 6) * adjustment
                )
            preds["persist"].append(now)
        for k, v in preds.items():
            out[f"{step}/mae/{k}"] = np.abs(np.subtract(v, y)).mean()
        for x, z in u.PAIRS:
            out[f"{step}/diff/{x}-{z}"] = (
                out[f"{step}/mae/{x}"] - out[f"{step}/mae/{z}"]
            )
            out[f"{step}/shift/{x}-{z}"] = np.abs(
                np.subtract(preds[x], preds[z])
            ).mean()
    return out, len(post), reason, len(at)


def verify(brno, duke):
    train = u.d.load(brno, "brno")
    mats = conv.matrices(train.single)
    expected = json.loads(u.OUT.read_text(encoding="utf-8"))
    for site, data in (("brno", train), ("duke", u.d.load(duke, "duke"))):
        block = expected[site]
        table = defaultdict(lambda: defaultdict(list))
        counts = Counter()
        targets = total = after = 0
        models = {}
        for e in data.sequence:
            if e.person not in models:
                models[e.person] = conv.solve(
                    mats, e.person if site == "brno" else None
                )
            values, n, reason, bins = contrast(e, models[e.person])
            counts[reason] += 1
            targets += bins
            total += n
            after += int(n > 0)
            for key, value in values.items():
                table[key][e.person].append(value)
        assert (dict(counts), targets, total, after) == (
            block["population"],
            block["bins"],
            block["after_bins"],
            block["after_starts"],
        )
        assert set(table) == set(block["estimates"])
        for key, subject in table.items():
            y = np.array([np.mean(vals) for vals in subject.values()])
            item = block["estimates"][key]
            assert len(y) == item["n"]
            assert abs(y.mean() - item["average"]) < 6e-8, key
            if "improved" in item:
                assert item["improved"] == int((y < 0).sum())
        print(
            site, len(table), "point estimates verified", targets, "second-intake bins"
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("duke", type=Path)
    args = parser.parse_args()
    verify(args.brno, args.duke)
