"""Locked late-plasma comparison in five single-event adult studies.

Read EXPOSURE_TAIL_PLAN.md. Group observations only. Group means and
nominal times remain separate from individual concentrations.
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from dataclasses import replace
from itertools import product
from pathlib import Path

import numpy as np

from . import exposure_routes as w

p = w.p
s = w.s
src = p.r.src
PROTOCOL = "cf35d0ad2db6ff68751085736b1b73943ad6f769"
OUT = Path(__file__).with_suffix(".json")
FACTORS = (0.5, 1.0, 2.0, 4.0)
PAIRS = tuple(product(FACTORS, repeat=2))
REFERENCE = (1.0, 1.0)
SINGLE = "Seman2013"
STUDIES = (SINGLE, s.CN, s.HEPATIC, s.JP, s.KIDNEY)
CLOCK = tuple(sorted(set(w.t.CLOCK) | {34.0}))


def tail(folder, recovery, k, v):
    study, kind = v["study"], v["group"]
    if k in w.CONTROL:
        a = src.ARMS[k]
        name = a.file(a.plasma)
        digest = src.FILES[name]
        file = recovery / (name + ".tsv")
        arm, event = a.group, a.intervention
    else:
        name = study + "_empagliflozin_" + kind
        digest = s.DIGEST[name]
        file = folder / (name + ".tsv")
        _, arm, event, *_ = s.design(study, kind)
    raw = file.read_bytes()
    s.c.check(raw, digest)
    values = {}
    for r in csv.DictReader(raw.decode().splitlines(), delimiter="\t"):
        if (
            r["study"] != study
            or r["intervention"] != event
            or r["group"] != arm
            or r["individual"]
            or r["value"]
            or float(r["count"]) != v["plasma_n"]
            or r["substance"] != "empagliflozin"
            or r["tissue"] != "plasma"
            or r["measurement_type"] != "concentration"
            or r["time_unit"] != "hr"
            or r["mean_unit"] != "nmol/l"
        ):
            raise ValueError("Review aggregate clock or units")
        time = float(r["time"])
        x = float(r["mean"]) * s.c.m.NM
        if not (np.isfinite(time) and 0 <= x < 1e5):
            raise ValueError("Unexpected plasma mean")
        if time <= 24:
            continue
        if time in values or time not in CLOCK:
            raise ValueError("Unexpected later time")
        values[time] = x
    if study == SINGLE:
        expected = [34, 48, 72]
    elif study == s.CN:
        expected = [36, 48]
    elif k in ("ckd_normal", "jp_normal", "jp_mild"):
        expected = [36, 48, 72]
    else:
        expected = [36, 48, 72, 96]
    if sorted(values) != expected:
        raise ValueError((k, "Confirm non-imputed late times", sorted(values)))
    return values


def load(folder, recovery):
    result = {}
    for k, v in w.data(folder, recovery):
        if v["events"] != 1:
            continue
        later = tail(folder, recovery, k, v)
        early = {h: x for h, x in v["plasma"].items() if h <= 24}
        if (
            v["study"] not in STUDIES
            or set(early) - set(CLOCK)
            or not all(early[i] > 0 for i in (1, 2, 6, 24))
        ):
            raise ValueError((k, "Wrong group", set(early) - set(CLOCK)))
        result[k] = {
            "study": v["study"],
            "group": v["group"],
            "mg": v["mg"],
            "egfr": v["egfr"],
            "n": v["plasma_n"],
            "nu": v["urine_n"],
            "through": v["through"],
            "measured": v["urine"][v["through"]],
            "early": early,
            "later": later,
        }
    if len(result) != 17 or sum(len(v["later"]) for v in result.values()) != 58:
        raise ValueError("Change in eligible trials")
    return result


def change(path, pair):
    if pair not in PAIRS:
        raise ValueError("Unplanned exchange")
    slow, ps = pair
    q = replace(path, slow=path.slow * slow, ps=path.ps * ps)
    if path.disposition() != q.disposition():
        raise ArithmeticError("Physical endpoint changed")
    return q


def support(egfr, pair, order):
    groups = []
    for key, path, weight in p.model.w.prior("fast", order):
        base = p.kidney.variant(path, egfr, "power") if egfr != 100 else path
        groups.append((key, change(base, pair), weight))
    net = p.model.assemble(CLOCK, 1, 1, "direct", groups, limit=96)
    if (
        net.error > 1e-7
        or not np.isclose(net.weights.sum(), 1)
        or tuple(net.clock) != CLOCK
    ):
        raise ArithmeticError("Invalid circuit")
    return net


def predict(net, mg, draws, through):
    fit = p.e.update(net, mg, p.r.l.PANEL, draws, *p.SIX)
    weights = fit.prob * fit.mean
    blood = mg * (weights @ net.plasma)
    recovered = 100 * float(weights @ net.parent[:, CLOCK.index(through)])
    if not (
        np.isfinite(blood).all() and np.min(blood[1:]) > 0 and 0 <= recovered <= 100
    ):
        raise ArithmeticError("Nonpositive projection")
    return {
        "c": blood,
        "percent": recovered,
        "area": float(mg * (weights @ net.area)),
        "effective": 1 / float(fit.prob @ fit.prob),
    }


def original(name):
    if name in w.CONTROL:
        return w.archive(w.first.OUT)["cases"][name]["estimates"]["linked"]
    key, label = name.split("_") if "_" in name else ("zhao", "SING" + name[4:])
    study = {v: k for k, v in w.LABEL.items()}[key]
    return w.archive(w.t.OUT)["profiles"][study][label]["models"]["linked"]


def label(pair):
    return "x".join(f"{v:g}" for v in pair)


def compute(groups, order=3, pairs=PAIRS):
    by = defaultdict(list)
    for k, v in groups.items():
        by[v["egfr"]].append(k)
    outputs = {k: {} for k in groups}
    for egfr, names in by.items():
        for pair in pairs:
            net = support(egfr, pair, order)
            for k in names:
                v = groups[k]
                draws = [v["early"][t] for t in (1, 2, 6)]
                result = predict(net, v["mg"], draws, v["through"])
                if pair == REFERENCE and order == 3:
                    ref = original(k)
                    np.testing.assert_allclose(
                        [result["area"], result["percent"]],
                        [ref["area"], ref.get("dose_percent", ref.get("percent"))],
                        atol=1e-7,
                        rtol=1e-7,
                    )
                outputs[k][label(pair)] = result
        print("propagated", order, egfr, names, flush=True)
    return outputs


BASE = label(REFERENCE)
METHODS = ("base", "exchange", "capacity", "conductance", "offset", "scale6")


def mean(xs):
    a = list(xs)
    if not a or not np.isfinite(a).all():
        raise ArithmeticError("Missing or invalid aggregate")
    return float(np.mean(a))


def score(v, pred, factor=1.0):
    c = pred["c"]
    values = {h: factor * c[CLOCK.index(h)] for h in v["later"]}
    delta = np.array([x - v["later"][h] for h, x in values.items()])
    logs = [np.log(x / v["later"][h]) for h, x in values.items() if v["later"][h] > 0]
    early = v["early"]
    before = [abs(factor * c[CLOCK.index(h)] - x) for h, x in early.items() if h > 6]
    return {
        "later": values,
        "mae": mean(abs(delta)),
        "bias": mean(delta),
        "malr": mean(map(abs, logs)),
        "mlr": mean(logs),
        "first": 100 * mean(before) / max(early.values()),
        "c24": factor * c[CLOCK.index(24)],
    }


def group_mean(groups, values):
    by = defaultdict(list)
    for k, y in values.items():
        by[groups[k]["study"]].append(y)
    return mean(mean(items) for items in by.values())


def choose(groups, outputs, held):
    train = {k: v for k, v in groups.items() if v["study"] != held}
    if held not in STUDIES or {v["study"] for v in train.values()} != set(STUDIES) - {
        held
    }:
        raise ValueError("Training must omit exactly one publication")
    scores = {}
    offset = {}
    for pair in PAIRS:
        key = label(pair)
        metrics = {k: score(v, outputs[k][key]) for k, v in train.items()}
        scores[key] = group_mean(train, {k: y["malr"] for k, y in metrics.items()})
        if key == BASE:
            offset = {k: y["mlr"] for k, y in metrics.items()}

    def rank(pair):
        return scores[label(pair)], sum(abs(np.log2(x)) for x in pair), pair

    return {
        "training": [j for j in STUDIES if j != held],
        "scores": scores,
        "base": BASE,
        "exchange": label(min(PAIRS, key=rank)),
        "capacity": label(min((q for q in PAIRS if q[1] == 1), key=rank)),
        "conductance": label(min((q for q in PAIRS if q[0] == 1), key=rank)),
        "offset": float(np.exp(-group_mean(train, offset))),
    }


def forecasts(v, output, model, methods=METHODS):
    selected = {}
    for k in methods:
        base = output[BASE]
        pred = output[model.get(k, BASE)] if k not in ("offset", "scale6") else base
        if k == "scale6":
            scale = v["early"][6] / base["c"][CLOCK.index(6)]
        elif k == "offset":
            scale = model["offset"]
        else:
            scale = 1.0
        row = score(v, pred, scale)
        row["scale"] = scale
        if k not in ("offset", "scale6"):
            row.update((k, pred[k]) for k in ("area", "percent", "effective"))
            row["recovery"] = abs(pred["percent"] - v["measured"])
        selected[k] = row
    return selected


def aggregate(items, methods=METHODS):
    table = {}
    for m in methods:
        fields = ["malr", "mlr", "mae", "bias", "first"]
        if m not in ("offset", "scale6"):
            fields.append("recovery")
        row = {
            f: group_mean(items, {k: r["fit"][m][f] for k, r in items.items()})
            for f in fields
        }
        table[m] = {**row, "factor": np.exp(row["malr"])}
    return table


def secondary(items, accept, methods=METHODS):
    data = {}
    for k, row in items.items():
        vals = {t: y for t, y in row["later"].items() if accept(t, y, row["later"])}
        if vals:
            data[k] = vals
    out = {
        "n": sum(map(len, data.values())),
        "groups": len(data),
        "studies": len({items[k]["study"] for k in data}),
    }
    for m in methods:
        log, mae = {}, {}
        for k, vals in data.items():
            pred = items[k]["fit"][m]["later"]
            ratios = [abs(np.log(pred[t] / y)) for t, y in vals.items() if y > 0]
            if ratios:
                log[k] = mean(ratios)
            mae[k] = mean(abs(pred[t] - y) for t, y in vals.items())
        out[m] = {
            "mae": group_mean(items, mae),
            "factor": np.exp(group_mean(items, log)),
        }
    return out


def verdict(all_rows, by_study):
    base, fit = all_rows["base"], all_rows["exchange"]
    wins = sum(v["exchange"]["malr"] < v["base"]["malr"] for v in by_study.values())
    rules = {
        "malr": fit["malr"] < base["malr"],
        "mae": fit["mae"] < base["mae"],
        "trials": wins >= 3,
        "first": fit["first"] <= base["first"] + 0.1,
        "recovery": fit["recovery"] <= base["recovery"] + 0.20,
    }
    return {"passed": all(rules.values()), "wins": wins, "rules": rules}


def summarize(groups, outputs):
    folds = {study: choose(groups, outputs, study) for study in STUDIES}
    items = {}
    for k, v in groups.items():
        fits = forecasts(v, outputs[k], folds[v["study"]])
        before = original(k)
        np.testing.assert_allclose(
            fits["base"]["first"] / 100,
            before.get("peak_error", before.get("error")),
            rtol=1e-7,
            atol=1e-7,
        )
        items[k] = {**v, "fit": fits}
    by = {
        study: aggregate({k: v for k, v in items.items() if v["study"] == study})
        for study in STUDIES
    }
    drop = {
        study: aggregate({k: v for k, v in items.items() if v["study"] != study})
        for study in STUDIES
    }
    renal = aggregate(
        {
            k: v
            for k, v in items.items()
            if v["study"] in s.PRIMARY and v["group"] != "normal"
        }
    )
    overall = aggregate(items)
    times = sorted(set().union(*(set(v["later"]) for v in items.values())))
    stats = {str(int(h)): secondary(items, lambda t, y, c, h=h: t == h) for h in times}
    return {
        "protocol": PROTOCOL,
        "folds": folds,
        "groups": items,
        "overall": overall,
        "trials": by,
        "verdict": verdict(overall, by),
        "omit": drop,
        "impaired": renal,
        "by_time": stats,
        "above_one": secondary(items, lambda t, y, c: y >= 1),
        "omit_last": secondary(items, lambda t, y, c: t != max(c)),
        "zeros": sum(y == 0 for v in items.values() for y in v["later"].values()),
    }


def refine(groups, result):
    methods = ("base", "exchange")
    items = {}
    for study in STUDIES:
        fold = result["folds"][study]
        selected = tuple(
            pair for pair in PAIRS if label(pair) in (BASE, fold["exchange"])
        )
        train = {k: v for k, v in groups.items() if v["study"] == study}
        outputs = compute(train, 5, selected)
        for k, v in train.items():
            fits = forecasts(v, outputs[k], fold, methods)
            items[k] = {**v, "fit": fits}
    by = {
        study: aggregate(
            {k: v for k, v in items.items() if v["study"] == study}, methods
        )
        for study in STUDIES
    }
    overall = aggregate(items, methods)
    return {
        "protocol": PROTOCOL,
        "overall": overall,
        "trials": by,
        "verdict": verdict(overall, by),
        "groups": items,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("recovery", type=Path)
    parser.add_argument("--refine", action="store_true")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    data = load(args.folder, args.recovery)
    if args.refine:
        frozen = json.loads(OUT.read_text())
        if frozen["protocol"] != PROTOCOL:
            raise ValueError("Unknown selection")
        result = refine(data, frozen)
        dst = OUT.with_name("exposure_tail_refined.json")
    else:
        result = summarize(data, compute(data))
        dst = OUT
    (args.out or dst).write_text(
        json.dumps(w.simplify(result), indent=2, allow_nan=False) + "\n"
    )
    print(result["overall"])
    print(result["verdict"])
