"""Nested candidate budgets. Each bank splits into disjoint blocks per size."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from human_worldmodel.trials import stroke
from tools.evidence import cohort_stroke_fit as fit

import cohort_stroke_completion as cc
import ist_pairs as ist
import stroke_completion as comp
import support

ROOT = Path(__file__).parent


def evaluate(p, indicators, y):
    n, b = p.shape
    if n != len(y) or b & (b - 1):
        raise ValueError("Power-of-two banks, one per outcome")
    results = {}
    for j in range(int(np.log2(b)) + 1):
        k = 2**j
        t = p.reshape(n, -1, k)
        m = t.mean(axis=2)
        d = abs(t - m[:, :, None])
        eligible = d <= d.min(axis=2, keepdims=True) + 2e-15
        w = eligible / eligible.sum(axis=2, keepdims=True)
        ctr = np.sum(w * t, axis=2)
        loss = (w * (t - y[:, None, None]) ** 2).sum(axis=2).mean(axis=1)
        v = t.var(axis=2)
        order = np.sort(t, axis=2)
        mir = (order + order[:, :, ::-1]) / 2
        drift = ((w * (t - m[:, :, None]) ** 2).sum(axis=2)).mean(axis=1)
        mean_loss = ((m - y[:, None]) ** 2).mean(axis=1)
        data = {
            "nearest": loss,
            "mean": mean_loss,
            "nearest_deviation": drift,
            "signed_deviation": (ctr - m).mean(axis=1),
            "iid_cost": 0.5 * v.mean(axis=1),
            "mirror_cost": mir.var(axis=2).mean(axis=1),
        }
        for key, indicator in indicators.items():
            data[key] = (w * indicator.reshape(n, -1, k)).sum(axis=2).mean(axis=1)
        results[k] = data
    return results


def collect(batches):
    return {
        k: {v: np.concatenate([b[k][v] for b in batches]) for v in batches[0][k]}
        for k in batches[0]
    }


def summarize(x, site=None, disease=None):
    out = {}
    for k, q in x.items():
        t = {v: float(f.mean()) for v, f in q.items()}
        if site is not None:
            change = {
                name: q[name] - x[1][name]
                for name in ("impaired", "arm+leg", "nearest")
            }
            change["vs_mean"] = q["nearest"] - q["mean"]
            t["paired"] = cc.intervals(change, site)
            t["mean_abs_joint"] = float(
                np.mean(
                    [
                        abs(q[name].mean() - x[1][name].mean())
                        for name in q
                        if "+" in name
                    ]
                )
            )
        if disease is not None:
            t["tv"] = 0.5 * sum(
                abs(q[name].mean() - x[1][name].mean()) for name in disease
            )
        out[str(k)] = t
    return out


def study1(study):
    x, a, site, y, _, par = ist.prepared(study)
    b = cc.DRAWS
    rng = np.random.default_rng(cc.SEED)
    parts = []
    for i in range(0, len(x), cc.BATCH):
        sl = slice(i, i + cc.BATCH)
        n = len(x[sl])
        u = rng.random((n * b, len(comp.ORDER)))
        profiles = comp.complete(
            par["enrollment"], np.repeat(comp.prefix(x[sl], "age_sex"), b, axis=0), u
        )
        state = stroke.forward(
            par["outcomes"], profiles, *np.repeat(a[sl], b, axis=0).T
        )
        risk = state[:, :3].sum(axis=1).reshape(n, b)
        parts.append(evaluate(risk, ist.flags(profiles), y[sl]))
    result = summarize(collect(parts), site=site)
    check = json.loads((ROOT / "report" / f"ist-pairs-{cc.SEED}.json").read_text())
    for k, v in check["rates"]["nearest_weight"].items():
        assert abs(result[str(b)][k] - v) < 1e-8
    return result


def study2(path):
    _, x, _, rows, labels = support.recover(path)
    forecasts, mask, index = rows["age_sex"]
    assert mask.all() and np.isfinite(labels).all()
    dz = x["dzgroup"][index]
    levels = {f"d{i}": dz == k for i, k in enumerate(np.unique(dz))}
    result = {
        k: summarize(evaluate(bank, levels, labels), disease=levels)
        for k, bank in forecasts.items()
    }
    check = json.loads((ROOT / "report" / "support.json").read_text())["analyses"][
        "age_sex"
    ]["methods"]
    for k, v in result.items():
        assert abs(v["128"]["tv"] - check[k]["diagnosis_tv"]["nearest_weight"]) < 1e-8
        for r in v.values():
            for key in levels:
                r.pop(key)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("study", type=Path)
    parser.add_argument("csv", type=Path)
    args = parser.parse_args()
    results = fit.simplify(
        {"stroke": study1(args.study), "support": study2(args.csv)}, 11
    )
    support.freeze(ROOT / "report" / "budgets.json", results)
    for k, v in results["stroke"].items():
        print(
            k,
            " ".join(
                f"{v[q]:.5f}"
                for q in (
                    "nearest",
                    "mean",
                    "impaired",
                    "arm+leg",
                    "mean_abs_joint",
                    "mirror_cost",
                )
            ),
        )
