"""Evaluate the locked plasma, food, glucose and interaction forecasts.

No optimization against held-out concentrations or urine results.
Only the explicitly conditional interaction diagnostic observes AUC.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import replace
from pathlib import Path

import numpy as np

from . import exposure_model as m
from . import exposure_outcomes as read
from .exposure_train import simplify

FIT = "b203195be2618039eadeba5d6370285a523b038c"
OUTPUT = Path(__file__).with_name("exposure_transfer.json")


def forecast(model, condition, dose):
    pk, extent = model.formulation(condition)
    pred = m.summaries(pk)
    for k in ("peak", "auc"):
        pred[k] *= extent * dose
    return pred


def ratios(pred, actual):
    return {k: pred[k] / value for k, value in actual.items() if k in pred}


def summary(series):
    """Each independent trial gets one vote."""
    groups = {}
    for metrics in series.values():
        for model, values in metrics.items():
            for k, x in values.items():
                groups.setdefault(model, {}).setdefault(k, []).append(x)

    def fold(v):
        y = np.array(v)
        return {
            "n": len(y),
            "aafe": np.exp(np.mean(abs(np.log(y)))),
            "bias": np.exp(np.mean(np.log(y))),
            "mape_pct": np.mean(abs(y - 1)) * 100.0,
            "within_25": int(np.sum((y >= 0.8) & (y <= 1.25))),
        }

    return {
        k: {name: fold(v) for name, v in group.items()} for k, group in groups.items()
    }


def primary(rows, data, models):
    rule = {k: data["rule"][k] for k in ("peak", "auc")}
    ref = models["exchange"]
    result = {}
    for trial, dose, actual in rows:
        if trial in result:
            raise ValueError("Trial duplication")
        result[trial] = {
            "rule": ratios({k: v * dose for k, v in rule.items()}, actual),
            "single": ratios(forecast(models["single"], "fast", dose), actual),
            "exchange": ratios(forecast(ref, "fast", dose), actual),
            "original": ratios(forecast(ref, "source", dose), actual),
        }
    return {"arms": result, "scores": summary(result)}


def trace_scores(time, actual, pred):
    ok = (time >= 0.5) & (actual > 0)
    a = actual[ok]
    p = pred[ok]
    if np.any(p <= 0):
        raise ValueError("Zero in evaluated window")
    return {
        "n": len(actual),
        "positive": int(ok.sum()),
        "mae": np.mean(abs(actual - pred)),
        "normalized": np.mean(abs(actual - pred)) / np.max(actual),
        "log_mae": np.mean(abs(np.log(p / a))),
        "bias": np.exp(np.mean(np.log(p / a))),
        "early_mae": np.mean(abs(actual[time <= 3] - pred[time <= 3])),
        "late_mae": np.mean(abs(actual[time >= 12] - pred[time >= 12])),
    }


def time_course(series, models):
    t = series[:, 0]
    out = {}
    for k, v in models.items():
        scores = {}
        for condition, j in [("fast", 1), ("fed", 2)]:
            pk, extent = v.formulation(condition)
            pred = m.concentration(pk, t, 10.0 * extent)
            scores[condition] = trace_scores(t, series[:, j], pred)
        scores["aafe"] = np.exp(np.mean([s["log_mae"] for s in scores.values()]))
        scores["normalized"] = (
            scores["fast"]["normalized"] + scores["fed"]["normalized"]
        ) / 2
        out[k] = scores
    v = models["exchange"]
    orig = m.concentration(v.source, t, 10.0)
    out["preAnchor"] = trace_scores(t, series[:, 1], orig)
    return out


def clearance_hypothesis(pk, auc_ratio, n):
    """One ratio as input. Scale clearance, assess Cmax without fitting it.

    For repeated intervals actually simulate the finite dose train.
    The alternative computes the asymptotic value for sensitivity.
    """
    if n == 1:
        factor = 1.0 / auc_ratio
    else:
        target = pk.interval_auc(doses=n) * auc_ratio
        low, high = 0.1, 4.0
        for _ in range(48):
            f = (low + high) / 2
            test = replace(pk, clearance=pk.clearance * f)
            if test.interval_auc(doses=n) > target:
                low = f
            else:
                high = f
        factor = (low + high) * 0.5
    altered = replace(pk, clearance=pk.clearance * factor)
    t0, c0 = pk.peak(doses=n)
    t, c = altered.peak(doses=n)
    return {"clearance": factor, "peak": c / c0, "time_shift": t - t0}


def conditional(models, auc_ratio, n):
    """Never take Cmax as an argument."""
    out = {k: clearance_hypothesis(v.fast, auc_ratio, n) for k, v in models.items()}
    return out


def collapse(groups):
    """Mean within each trial, then across trials."""
    out = {}
    for name, entries in groups.items():
        by_study = {}
        for k, v in entries:
            by_study.setdefault(k, []).append(v)
        absolute = np.array(
            [np.mean(np.abs(np.array(x) - 1)) for x in by_study.values()]
        )
        logs = np.array([np.mean(abs(np.log(x))) for x in by_study.values()])
        out[name] = {
            "contrasts": len(entries),
            "studies": len(absolute),
            "aafe": np.exp(np.mean(logs)),
            "mape_pct": np.mean(absolute) * 100.0,
        }
    return out


def interaction(pairs, models):
    errors = {}
    strict = {}
    rows = []
    for pair in pairs:
        q, _low, _high = pair["auc"]
        n = pair["doses"]
        paths = conditional(models, q, n)
        pred = {"none": 1.0, "input": q, **{k: g["peak"] for k, g in paths.items()}}
        actual = pair["peak"][0]
        for name, v in pred.items():
            errors.setdefault(name, []).append((pair["trial"], v / actual))
            if pair["agent"] != "verapamil":
                strict.setdefault(name, []).append((pair["trial"], v / actual))
        # A ratio is dimensionless within each matched pair. Retain the
        # uncertain registry unit in the report as a separate sensitivity.
        rows.append(
            dict(
                **pair,
                paths=paths,
                unit_caveat=pair["agent"] == "verapamil",
                input_max_f=1.0 / q,
                ceiling_f=models["exchange"].urine_oral
                / (1.0 - paths["exchange"]["clearance"])
                if paths["exchange"]["clearance"] < 1.0
                else None,
            )
        )
    bounds = {}
    for f in [0.55, 0.75, 1.0]:
        fraction = models["exchange"].urine_oral / f
        bounds[str(f)] = {
            "clearance_share": fraction,
            "auc_max": 1.0 / (1.0 - fraction),
            "input_max": 1.0 / f,
        }
    return {
        "rows": rows,
        "all": collapse(errors),
        "strict": collapse(strict),
        "bounds": bounds,
    }


def background(ref, end):
    # Extend the later placebo rate beyond 72 h only for the 96 h stress case.
    a = ref["background24"] / 24.0
    b = (ref["background72"] - ref["background24"]) / 48.0
    return np.where(m.grid(end) < 24, a, b)


def glucose_path(model, dose, ref, end=24, condition="fast"):
    pk, extent = model.formulation(condition)
    plasma = m.concentration(pk, m.grid(end), np.atleast_1d(dose)[:, None] * extent)
    base = background(ref, end)
    extra = m.grams(model.response, plasma, ref["glucose"], ref["filtration"], base)
    return extra + np.cumsum(base) / m.STEPS


def healthy(folder, journal, records, data, models):
    dose, obs = read.seman(folder)
    ref = data["reference"]

    def predict(f):
        return {
            **{
                k: glucose_path(v, f, ref)[:, -1]
                for k, v in models.items()
                if k != "alternate"
            },
            "original": glucose_path(models["exchange"], f, ref, condition="source")[
                :, -1
            ],
            "rule": m.emax(data["rule"]["glucose"], np.atleast_1d(f))
            + ref["background24"],
        }

    def compare(pred, target):
        return {
            k: {
                "mae": np.mean(abs(y - target)),
                "bias": np.mean(y - target),
                "errors": y - target,
            }
            for k, y in pred.items()
        }

    cross = journal["glucose"]
    seman = compare(predict(dose), obs)
    # In the text, 69 and 39 are specified as 24 h values. The table
    # prints them in a 12–24 h row. Do not infer a trustworthy time series.
    egypt = compare(predict(10.0), cross[-1])
    text = obs.copy()
    text[0] = 3.1
    text[4] = 71.7
    other = records["01111318"][12]
    if other["groups"][0]["title"] != "Healthy" or "Ae0-96" not in other["description"]:
        raise ValueError("Check 96 h excretion")
    long = read.values(other, "mg")[0] / 1000.0
    wide = glucose_path(models["exchange"], 50.0, ref, 96)[0]
    return {
        "dose": dose,
        "seman": seman,
        "egypt": egypt,
        "balanced": {k: (seman[k]["mae"] + egypt[k]["mae"]) * 0.5 for k in seman},
        "seman_text": compare(predict(dose), text),
        "egypt_interval_sum": compare(predict(10.0), np.sum(cross, axis=0)),
        "egypt_fed": compare(
            {
                "exchange": glucose_path(
                    models["exchange"], 10.0, ref, condition="fed"
                )[:, -1]
            },
            cross[-1],
        ),
        "extended": {
            "trial": "NCT01111318",
            "hour": 96,
            "observed": long,
            "error": wide[-1] - long,
        },
    }


def renal(records, model, data):
    """Stress inputs may differ from the trial. Keep them explicit."""
    ref = data["reference"]
    q = np.array([100.0, 75.0, 45.0, 22.5])
    fraction = model.urine_oral / 0.75
    trial = records["01907113"]
    auc = read.values(trial[0], "nmol*h/L")[:4]
    fe = read.values(trial[9], "percentage of analyte")[:4] * 0.01
    clr = read.values(trial[10], "mL/min")[:4]
    # Ratios, because the time frame describes 96 h samples and
    # a 24 h baseline without specifying an aligned 24 h contrast.
    uge = read.values(trial[13], "mg")[:4]
    relative_clr = clr / clr[0]
    expected = 1.0 / (1.0 - fraction + fraction * q / 100.0)
    measured_clr_case = 1.0 / (1.0 - fraction + fraction * relative_clr)
    obs = auc / auc[0]
    j = records["01581658"][0]
    if "24 hours" not in j["timeFrame"]:
        raise ValueError("Check duration")
    target = read.values(j, "mg") / 1000.0
    actual_renal = fe[0] / 0.75
    limits = {}
    for sugar in (100.0, 150.0, 200.0):
        values = []
        for flow, ratio in zip(q, expected, strict=True):
            pk = replace(model.fast, clearance=model.fast.clearance / ratio)
            conc = m.concentration(pk, m.grid(24), 25.0)
            values.append(m.grams(model.response, conc, sugar, flow)[-1])
        limits[f"{sugar:.0f}"] = {
            "errors": np.array(values) - target,
            "mae": np.mean(abs(np.array(values) - target)),
        }
    return {
        "filtration": q,
        "assumed_F": 0.75,
        "model": expected,
        "filtration_stress": limits,
        "targets": target,
        "reported": {
            "auc": obs,
            "renal_clearance": relative_clr,
            "parent": fe,
            "uge_ratio": uge / uge[0],
        },
        "using_clearance": measured_clr_case,
        "using_clearance_and_recovery": 1.0
        / (1.0 - actual_renal + actual_renal * relative_clr),
        "mean_absolute_ratio_error": np.mean(abs(expected[1:] - obs[1:])),
        "glucose_reference": ref["glucose"],
    }


def repetition(records, model, data):
    o = records["01316341"]
    targets = (
        read.values(o[27], "mg", 0)[1:] / 1000.0,
        read.values(o[27], "mg", 1)[1:] / 1000.0,
    )
    # Day 1, no day 2, one daily event on days 3–9.
    hours = [0] + list(range(48, 193, 24))
    series = m.input_curves(model.fast, [(h, 1.0) for h in hours], m.grid(216))
    auc1 = read.values(o[2], "nmol*h/L") * m.NM
    auc9 = read.values(o[14], "nmol*h/L") * m.NM
    peak1 = read.values(o[0], "nmol/L") * m.NM
    peak9 = read.values(o[12], "nmol/L") * m.NM
    # Exact interval integrals by mass, including the remote day-1 input.
    last = hours[-1]
    pk = model.fast
    amount = sum(pk.parts(last + 24 - h)[3] - pk.parts(last - h)[3] for h in hours)
    peak_last = np.max(series[-24 * m.STEPS :])
    rows = []
    for j, dose in enumerate([10.0, 25.0]):
        first = series[: 24 * m.STEPS] * dose
        final = series[-24 * m.STEPS :] * dose
        curve = {}
        for glucose in (data["reference"]["glucose"], 150.0, 200.0):
            pred = np.array(
                [m.grams(model.response, p, glucose)[-1] for p in [first, final]]
            )
            curve[f"{glucose:.1f}"] = pred - [r[j] for r in targets]
        rows.append(
            {
                "mg": dose,
                "auc_ratio": np.array(
                    [
                        1000.0 * dose / pk.clearance / auc1[j],
                        1000.0 * amount * dose / pk.clearance / auc9[j],
                    ]
                ),
                "peak_ratio": np.array(
                    [pk.peak()[1] * dose / peak1[j], peak_last * dose / peak9[j]]
                ),
                "excretion_error": curve,
            }
        )
    return rows


def score(folder, registry):
    data, models = m.load()
    ref = models["exchange"]
    o = read.studies(registry)
    papers = read.journals(folder)
    rows, pairs = read.registry_pk(o)
    other = papers["other"]
    extra = {
        k: ratios(forecast(ref, mode, 10.0), y)
        for k, mode, y in [
            ("CHN_fed", "fed", other["fed"]),
            ("JOR_unknown", "fast", other["jordan"]),
            ("EGY_evening", "fast", other["periods"][0]),
            ("EGY_morning", "fast", other["periods"][1]),
        ]
    }
    extra["verapamil_unit_assumed"] = forecast(ref, "fast", 25.0)["peak"] / (
        read.values(o["01276301"][1], "nmol")[0] * m.NM
    )
    return simplify(
        {
            "fit": FIT,
            "primary": primary(rows + papers["main"], data, models),
            "sensitivity": extra,
            "series": time_course(papers["time"], models),
            "ddi": interaction(pairs, models),
            "glucose": healthy(folder, papers, o, data, models),
            "renal": renal(o, ref, data),
            "repeat": repetition(o, ref, data),
        },
        n=8,
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("registry", type=Path)
    p.add_argument("--out", type=Path, default=OUTPUT)
    args = p.parse_args()
    result = score(args.folder, args.registry)
    args.out.write_text(json.dumps(result, allow_nan=False, indent=2) + "\n")
    print(
        "AUC and peak AAFE",
        [
            (k, x["auc"]["aafe"], x["peak"]["aafe"])
            for k, x in result["primary"]["scores"].items()
        ],
    )
    print("Urinary glucose MAE (g)", result["glucose"]["balanced"])
    print("Food transfer", result["series"]["exchange"]["normalized"])
    print(
        "Interaction peak MAPE",
        [(k, x["mape_pct"]) for k, x in result["ddi"]["strict"].items()],
    )


if __name__ == "__main__":
    main()
