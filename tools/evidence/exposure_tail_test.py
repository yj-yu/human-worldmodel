"""Apply the frozen trajectory mixtures to late plasma in four further papers.

Protocol EXPOSURE_TAIL_TEST_PLAN.md. The late drug interaction contrasts use
observed early concentrations on *both* arms. No prospective effect claim.
"""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

import numpy as np

from . import exposure_curated as c
from . import exposure_guard as a
from . import exposure_replication as r

t = a.t
OUT = Path(__file__).with_suffix(".json")
PLAN = "e722073dd1d69a17ebc3e28f23dc8ff52203bf62"
FIXED = OUT.with_name("exposure_tail_test_weights.json")
METHODS = ("base", "double", "exchange", "fixed_clearance")
AGENTS = {
    "rif": "rifampicin",
    "prob": "probenecid",
    "gem": "gemfibrozil",
    "vera": "verapamil",
}
FILES = {
    "chen_fast": (30, "Fasting_R", "EMP10"),
    "chen_fed": (29, "Fed_R", "EMP10"),
    "li_fast": (24, "fasting", "ref"),
    "li_fed": (24, "fed", "ref"),
    "vera0": (16, "vera", "EMP"),
    "vera": (16, "vera", "VER, EMP1"),
    "rif0": (18, "rifampicin_probenecid", "EMP10"),
    "prob0": (18, "rifampicin_probenecid", "EMP10"),
    "rif": (18, "rifampicin_probenecid", "EMP10, RIF"),
    "prob": (16, "rifampicin_probenecid", "EMP10, PROB"),
    "gem0": (18, "gemfibrozil", "EMP25"),
    "gem": (18, "gemfibrozil", "EMP25, GEM"),
}
# Keep the exact breakfast clocks, even though the trained prior's input
# times are the same for each group.
CLOCK = tuple(sorted(set(t.CLOCK) | {15.0, 23.0, 47.0, 71.0}))


def read(folder, k):
    name, digest = c.FILES[k]
    early = c.read(folder, k)
    data = (folder / (name + ".tsv")).read_bytes()
    c.check(data, digest)
    count, group, arm = FILES[k]
    study = name.split("_")[0]
    values = {}
    for row in csv.DictReader(data.decode().splitlines(), delimiter="\t"):
        if (
            float(row["count"]) != count
            or row["group"] != group
            or row["intervention"] != arm
            or row.get("value")
        ):
            raise ValueError("Wrong arm")
        # c.read checked analyte, material, cohort, units and clock on all rows.
        h = float(row["time"])
        if h <= 24:
            continue
        scale = {"mole/meter^3": c.m.MASS * 1000.0, "nmol/l": c.m.NM}[
            row["mean_unit"].lower()
        ]
        y = scale * float(row["mean"])
        if not 0 <= y < 1e5 or h not in CLOCK or h in values:
            raise ValueError("Late mean")
        values[h] = y
    expected = [36, 47] if k.startswith("gem") else [36, 48]
    if k.startswith(("chen", "li")) or k == "prob":
        expected.append(72)
    if k == "gem":
        expected.append(71)
    if sorted(values) != expected or not all(early.get(x, 0) > 0 for x in (1, 2, 6)):
        raise ValueError("Unexpected exposure schedule")
    ref = k + "0" if k in AGENTS else k
    return {
        "study": study,
        "n": count,
        "mg": 25 if ref in r.TWENTY_FIVE else 10,
        "meal": "fed" if ref in r.MEALS else "fast",
        "early": early,
        "later": values,
    }


def load(folder):
    series = {key: read(folder, key) for key in FILES}
    ra, pa = series["rif0"], series["prob0"]
    shared = ra.copy()
    for field in ("early", "later"):
        if ra[field].keys() != pa[field].keys():
            raise ValueError("Mismatched reference draws")
        shared[field] = {h: (y + pa[field][h]) / 2 for h, y in ra[field].items()}
    series["shared"] = shared
    primary = {k: s for s, names in r.PRIMARY.items() for k in names}
    if any(series[k]["study"] != s for k, s in primary.items()) or len(primary) != 7:
        raise ValueError("Unexpected comparator")
    return series


def frozen():
    fit = json.loads(FIXED.read_text())
    return dict(
        base={a.code(a.BASE): 1.0},
        double={a.code(a.SLOW): 1.0},
        **{k: v["weights"] for k, v in fit.items()},
    )


def banks(meal, weights, order):
    paths = tuple(a.p.model.w.prior(meal, order))
    selected = {idx for d in weights.values() for idx in d}
    out = {}
    for key in a.GRID:
        tag = a.code(key)
        if tag not in selected:
            continue
        net = a.p.model.assemble(
            CLOCK,
            1,
            1,
            "direct",
            [(k, a.adjust(v, key), pr) for k, v, pr in paths],
            limit=96,
        )
        if net.error > 1e-7 or tuple(net.clock) != CLOCK:
            raise ArithmeticError("Check integration")
        out[tag] = net
    if set(out) != selected:
        raise ValueError("Unknown grid")
    return out


def predict(nets, weights, mg, draws):
    profiles = {}
    for tag, net in nets.items():
        fit = a.p.e.update(net, mg, a.p.r.l.PANEL, draws, *a.p.SIX)
        profiles[tag] = (mg * fit.mean * fit.prob) @ net.plasma
    out = {}
    for name, wgt in weights.items():
        if min(wgt.values()) < 0 or abs(sum(wgt.values()) - 1) > 1e-7:
            raise ValueError("Weights")
        y = sum(value * profiles[j] for j, value in wgt.items())
        if not np.isfinite(y).all() or np.min(y[1:]) <= 0:
            raise ArithmeticError("Profile")
        out[name] = dict(zip(CLOCK, y, strict=True))
    return out


def evaluate(v, profile):
    estimates = {k: profile[k] for k in v["later"]}
    earlier = {k: profile[k] for k in v["early"] if k > 6}
    error = np.array([x - v["later"][h] for h, x in estimates.items()])
    log = np.array(
        [np.log(x / v["later"][h]) for h, x in estimates.items() if v["later"][h] > 0]
    )
    if not log.size:
        raise ValueError("No positive late measurements")
    return {
        "later": estimates,
        "earlier": earlier,
        "mae": t.mean(abs(error)),
        "bias": t.mean(error),
        "malr": t.mean(abs(log)),
        "mlr": t.mean(log),
        "first": 100
        * t.mean(abs(y - v["early"][h]) for h, y in earlier.items())
        / max(v["early"].values()),
    }


def score(rows):
    out = {}
    for name in METHODS:
        v = {
            key: t.group_mean(rows, {k: q["fit"][name][key] for k, q in rows.items()})
            for key in ("malr", "mlr", "mae", "bias", "first")
        }
        out[name] = {**v, "factor": np.exp(v["malr"])}
    return out


def ratios(k, rows):
    src = json.loads(OUT.with_name("exposure_transfer.json").read_text())["ddi"]["rows"]
    target = next(x for x in src if x["agent"] == AGENTS[k])
    a, b = rows[k + "0"], rows[k]
    times = sorted(set(a["later"]) & set(b["later"]))

    def ratio(x, y):
        return np.array([y["later"][h] / x["later"][h] for h in times])

    values = ratio(a, b)
    if not np.all(np.isfinite(values) & (values > 0)):
        raise ArithmeticError("Undefined contrast")
    vectors = {m: ratio(a["fit"][m], b["fit"][m]) for m in METHODS}
    vectors.update(
        stable=np.ones_like(values), area=np.full_like(values, target["auc"][0])
    )
    return {
        "agent": AGENTS[k],
        "trial": target["trial"],
        "hours": times,
        "observed": values,
        "estimates": vectors,
        "malr": {m: t.mean(abs(np.log(r / values))) for m, r in vectors.items()},
    }


def summary(rows):
    main = {k: rows[k] for names in r.PRIMARY.values() for k in names}
    if sum(len(row["later"]) for row in main.values()) != 18:
        raise ValueError("Late sample count")
    studies = {s: score({k: main[k] for k in names}) for s, names in r.PRIMARY.items()}
    overall = score(main)
    drop = {
        s: score({k: v for k, v in main.items() if v["study"] != s}) for s in r.PRIMARY
    }

    def verdict(test):
        wins = sum(row[test]["malr"] < row["base"]["malr"] for row in studies.values())
        b, x = overall["base"], overall[test]
        rules = {
            "mae": x["mae"] < b["mae"],
            "log": x["malr"] < b["malr"],
            "trials": wins >= 3,
            "first": x["first"] <= b["first"] + 0.10,
        }
        return {"rules": rules, "wins": wins, "passed": all(rules.values())}

    return {
        "studies": studies,
        "overall": overall,
        "omit": drop,
        "verdict": {k: verdict(k) for k in METHODS[1:]},
        "above_zero": t.secondary(main, lambda h, y, z: y > 0, METHODS),
        "hour36": t.secondary(main, lambda h, y, z: h == 36, METHODS),
        "omit_last": t.secondary(main, lambda h, y, z: h != max(z), METHODS),
        "contrasts": {k: ratios(k, rows) for k in AGENTS},
        "groups": rows,
    }


def run(folder, order=3):
    observed = load(folder)
    rows = {}
    fit = frozen()
    for meal in ("fast", "fed"):
        nets = banks(meal, fit, order)
        for k, v in observed.items():
            if v["meal"] != meal:
                continue
            draws = [v["early"][j] for j in (1, 2, 6)]
            y = predict(nets, fit, v["mg"], draws)
            rows[k] = {**v, "fit": {j: evaluate(v, o) for j, o in y.items()}}
        print(meal, order, flush=True)
    return dict(plan=PLAN, order=order, **summary(rows))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--order", type=int, choices=(3, 5), default=3)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    result = run(args.folder, args.order)
    dest = OUT if args.order == 3 else OUT.with_name("exposure_tail_test_refined.json")
    (args.out or dest).write_text(
        json.dumps(a.w.simplify(result), indent=2, allow_nan=False) + "\n"
    )
    print(result["overall"])
    print(result["verdict"])
