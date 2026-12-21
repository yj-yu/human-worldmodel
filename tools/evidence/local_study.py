"""Score the predeclared personal adjustments. Export group summaries only."""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

import numpy as np

if __package__:
    from . import arrival_assets as source
    from . import local_replay as sim
else:
    import arrival_assets as source
    import local_replay as sim

OUTPUT = sim.s.HERE / "local_results.json"
ARMS = sim.NAMES
CONTRASTS = (
    ("offset", "fixed"),
    ("context", "fixed"),
    ("action", "fixed"),
    ("action", "context"),
    ("context", "offset"),
    ("action", "hold"),
)


def losses(error, w):
    return {
        "wis": (0.5 * error + 0.1 * w + np.maximum(0, error - w)) / 1.5,
        "covered": error <= w,
        "width": 2 * w,
    }


@lru_cache(maxsize=64)
def samples(n, external):
    return np.random.default_rng(60841 + int(external)).integers(n, size=(10000, n))


def paired(vector, external):
    n = len(vector)
    if n < 10 or not np.isfinite(vector).all():
        raise ValueError("Check contributor set")
    limits = np.percentile(vector[samples(n, external)].mean(1), [2.5, 97.5])
    loo = (vector.sum() - vector) / (n - 1)
    return {
        "mean": float(vector.mean()),
        "interval": limits.tolist(),
        "improved": int((vector < 0).sum()),
        "omit_one": [float(loo.min()), float(loo.max())],
    }


def score(a, subset, external):
    use = subset & np.isfinite(a["truth"])
    ids, inverse, num = np.unique(
        a["person"][use], return_inverse=True, return_counts=True
    )
    n = len(ids)
    row = {"issued": int(subset.sum()), "scored": int(use.sum()), "people": n}
    if n < 10:
        return row

    def pool(values):
        return np.bincount(inverse, weights=values, minlength=n) / num

    def mean(values):
        return float(pool(values).mean())

    earlier = a["previous"][use]
    row["prior"] = {
        "mean": mean(earlier),
        "range": [int(earlier.min()), int(earlier.max())],
        "cold": int((earlier == 0).sum()),
    }
    y = a["truth"][use]
    radius = a["initial"][use]
    cost = {"hold": pool(np.abs(y - a["hold"][use]))}
    wis = {}
    records = {}
    for i, arm in enumerate(ARMS):
        error = np.abs(y - a["estimate"][use, i])
        cost[arm] = pool(error)
        records[arm] = {}
        for label, w in [("initial", radius), ("updated", a["updated"][use, i])]:
            criteria = losses(error, w)
            wis[arm, label] = pool(criteria["wis"])
            records[arm][label] = {k: mean(value) for k, value in criteria.items()}
    row["mae"] = {k: float(v.mean()) for k, v in cost.items()}
    row["point"] = {
        first + "-" + second: paired(cost[first] - cost[second], external)
        for first, second in CONTRASTS
    }
    row["bands"] = records
    row["wis"] = {
        key: paired(wis[key, "updated"] - wis[key, "initial"], external) for key in ARMS
    }
    row["wis"]["action-fixed"] = paired(
        wis["action", "updated"] - wis["fixed", "initial"], external
    )
    return row


def groups(a, external):
    later = a["step"] >= sim.s.DAY
    flags = {
        "all": np.ones(len(later), bool),
        "first": ~later,
        "later": later,
        "meal": later & a["meal"],
        "other": later & ~a["meal"],
        "active": later & a["active"],
    }
    return {key: score(a, v, external) for key, v in flags.items()}


def check_baseline(g, old):
    if any(g[k] != old[k] for k in ("people", "issued", "scored")):
        raise ValueError("Counts changed")
    z = g["bands"]["fixed"]["initial"]
    pairs = [
        (g["mae"]["fixed"], old["mae"]["replay"]),
        (g["mae"]["hold"], old["mae"]["hold"]),
        (z["covered"], old["interval90"]["replay"]["coverage"]),
        (z["width"], old["interval90"]["replay"]["mean_width"]),
    ]
    if any(abs(x - y) > 1e-6 for x, y in pairs):
        raise ValueError("Frozen forecasts changed")


def study(brno, duke, fits):
    past = json.loads(source.read(source.HERE / "arrival_results.json", source.REPORT))
    report = {
        "plan": sim.PROTOCOL,
        "model": source.PIN,
        "original": source.REPORT,
        "fit_receipt": past["fits_sha256"],
        "inputs": past["release_sha256"],
    }
    for site, root in [("brno", brno), ("duke", duke)]:
        external = site == "duke"
        data = defaultdict(list)
        for stream in sim.dataset(root, fits, external):
            for c, channel in enumerate(sim.SIGNALS):
                for lead in sim.LEADS:
                    data[channel, str(lead * 5)].append(sim.panels(stream, lead, c))
        report[site] = {}
        for (channel, mins), rows in data.items():
            a = {k: np.concatenate([row[k] for row in rows]) for k in rows[0]}
            results = groups(a, external)
            check_baseline(
                results["all"], past[site]["scores"]["rolling"][channel][mins]
            )
            report[site].setdefault(channel, {})[mins] = results
    return report


def pack(value):
    if isinstance(value, dict):
        return {k: pack(v) for k, v in value.items()}
    if isinstance(value, (tuple, list)):
        return [pack(v) for v in value]
    if isinstance(value, float):
        return round(value, 8)
    return value


def render(report):
    return json.dumps(pack(report), allow_nan=False, sort_keys=True, indent=2) + "\n"


def show(report):
    for place in ("brno", "duke"):
        for sample in ("meal", "later", "all"):
            item = report[place]["glucose"]["30"][sample]
            print(place, sample, item["issued"], item["scored"], item["people"])
            if item["people"] < 10:
                continue
            print("MAE", {k: round(v, 4) for k, v in item["mae"].items()})
            for a, b in (
                ("point", "action-context"),
                ("point", "action-fixed"),
                ("wis", "action-fixed"),
            ):
                q = item[a][b]
                print(
                    a,
                    b,
                    *(round(x, 4) for x in [q["mean"], *q["interval"]]),
                    q["improved"],
                )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for label in ("brno", "duke", "fits"):
        p.add_argument(label, type=Path)
    group = p.add_mutually_exclusive_group()
    group.add_argument("--check", action="store_true")
    group.add_argument("--write", action="store_true")
    args = p.parse_args()
    report = study(args.brno, args.duke, args.fits)
    content = render(report)
    if args.check and content != OUTPUT.read_text():
        raise ValueError("Aggregate replay results changed")
    if args.write:
        OUTPUT.write_text(content)
    show(report)
