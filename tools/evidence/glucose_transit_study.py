"""Reproduce the held-person tracer and external concentration comparison.

No source rows, join keys, individual errors or fold parameters are saved.
See TRANSIT_PROTOCOL.md and TRANSIT.md for attribution and interpretation.
"""

from __future__ import annotations

import argparse
import csv
import json
import sqlite3
import subprocess
from collections import defaultdict
from contextlib import closing
from io import StringIO
from pathlib import Path

import numpy as np

if __package__:
    from . import glucose_flux as bath
    from . import glucose_transit_model as model
    from . import glucose_transit_plot as figure
else:
    import glucose_flux as bath
    import glucose_transit_model as model
    import glucose_transit_plot as figure

PROTOCOL = "7e305a23cec6adc6e3e33f40e150578cbbf2d6ae"
S5 = "fa1a43cc870bc4bc98f6af47b5e59e1168d77ec9664a3187cad2b9e623911ad6"
S8 = "082470c6d9c3a7add37169b85dd1fbed34a4bdedd0e314d0780d8661a63df168"
SOLVER = "90796ff79d5a3be589510899f87f8ce850c9b24a38ffbe56573a630ecd21a0e4"
RESULT = Path(__file__).with_name("glucose_transit_results.json")
ASSET = bath.DYNAMICS.with_name("hwm_transit_data.js")
KEYS = ("rate", "glucose")


def concentrations(directory):
    # S5 is a SQLite database despite the content type at some mirrors.
    db = directory / "s014.tsv"
    bath.verify(db, S5)
    with closing(
        sqlite3.connect(db.resolve().as_uri() + "?mode=ro&immutable=1", uri=True)
    ) as conn:
        conn.execute("PRAGMA trusted_schema=OFF")
        conn.execute("PRAGMA query_only=ON")
        members = dict(conn.execute('SELECT userID,"ogtt.2hr" FROM clinical'))
    text = bath.verify(directory / "s017.tsv", S8).decode("utf-8-sig")
    table = csv.DictReader(StringIO(text), delimiter="\t")
    if table.fieldnames != ["userID", "date", "timepoint_mins", "value", "parameter"]:
        raise ValueError("Unexpected Stanford header")
    rows = defaultdict(dict)
    dates = {}
    for row in table:
        if row["parameter"] != "OGTT":
            continue
        key = row["userID"]
        t = int(row["timepoint_mins"])
        val = float(row["value"])
        if (
            dates.setdefault(key, row["date"]) != row["date"]
            or t in rows[key]
            or t not in (0, 30, 120)
        ):
            raise ValueError("Unexpected repeated or off-grid measurement")
        if not np.isfinite(val) or val <= 0:
            raise ValueError("Missing glucose")
        rows[key][t] = val
    end = []
    complete = []
    for key in sorted(members):
        values = rows.get(key, {})
        if 0 in values and 120 in values:
            if not abs(values[120] - float(members[key])) < 0.5:
                raise ValueError("Discrepant 120-minute endpoint")
            end.append(values[120] - values[0])
            if 30 in values:
                complete.append([values[t] - values[0] for t in (30, 120)])
    counts = [
        len(members),
        len(rows),
        len(members.keys() & rows.keys()),
        len(end),
        len(complete),
    ]
    if counts != [57, 64, 55, 54, 51]:
        raise ValueError("Cohort mismatch")
    return np.array(complete), np.array(end)


def measurements(directory):
    groups = bath.load(directory)
    rows = [bath.observations(groups[key]) for key in model.ARMS[:3]]
    # participant × arm × measurement × post-drink times
    obs = np.stack(
        [np.stack([row[k][:, 1:] for k in KEYS], axis=1) for row in rows], axis=1
    )
    summaries = {
        k: np.stack([x[k] for x in rows], axis=1) for k in ("total", "trapezoid")
    }
    if obs.shape != (12, 3, 2, 12) or not np.isfinite(obs).all():
        raise ValueError("Expected 12 complete crossovers")
    return obs, summaries


def node(script, argv, inputs=None):
    proc = subprocess.run(
        ["node", "-e", script, *map(str, argv)],
        text=True,
        check=True,
        capture_output=True,
        timeout=45,
        input=json.dumps(inputs, allow_nan=False),
    )
    return json.loads(proc.stdout)


def simulator():
    """Use the original clock and actual JS solver. Subtract background
    appearance at every minute so that porridge never becomes test glucose.
    """
    frozen = Path(__file__).with_name("frozen") / "hwm_dynamics.js"
    bath.verify(frozen, SOLVER)
    script = """
    require(process.argv[1]);
    const D=globalThis.HWMStudio.Dynamics, event=D.makeEvent;
    const profile={glucose:90,mass:76,height:180,fitness:53,age:23};
    const data=[];
    for(const key of ["BR","FE","BE","FR"]){
      const events=[];
      if(key[0]==="B")events.push(event('meal',0,{amount:65,gi:.69,duration:10,fat:11,protein:19}));
      if(key[1]==="E")events.push(event('ergometer',120,{amount:160,duration:60}));
      const base=D.metabolism(D.plan(profile,events,300)).mass;
      const drink=event('meal',180,{amount:75,gi:1,drinkRate:2.5,duration:5});
      const full=D.plan(profile,[...events,drink],300);
      const mass=D.metabolism(full).mass;
      const curve=k=>Array.from({length:121},(_,i)=>mass[k][180+i]-base[k][180+i]);
      const g=full.data.glucose;
      data.push({rate:curve("systemicRate"),glucose:Array.from(g.slice(180),v=>v-g[180]),grams:curve("systemic")[120]});
    }
    console.log(JSON.stringify(data));
    """
    out = node(script, [frozen])
    series = np.asarray([[row[k] for k in KEYS] for row in out])
    grams = np.array([row["grams"] for row in out])
    np.testing.assert_allclose(
        series[:, 0], np.broadcast_to(series[0, 0], (4, 121)), atol=1e-11
    )
    np.testing.assert_allclose(grams, grams[0], atol=1e-10)
    return series, grams


def summary(delta):
    return {"mae": float(np.abs(delta).mean()), "bias": float(delta.mean())}


def contrast(new, base):
    """Differences between errors. Bootstrap units are whole people."""
    if new.shape != base.shape or new.ndim != 1 or len(new) < 2:
        raise ValueError("Expected equal-length vectors of person errors")
    diff = new - base
    take = np.random.default_rng(26081).integers(0, len(diff), size=(10000, len(diff)))
    return {
        "delta": float(diff.mean()),
        "improved": int((diff < 0).sum()),
        "people": len(diff),
        "limits": np.quantile(diff[take].mean(axis=1), [0.025, 0.975]),
    }


def held_out(obs, fixed, grams):
    curves = defaultdict(list)
    mass = defaultdict(list)
    fits = []
    maximum = 0
    for i in range(len(obs)):
        means = model.training(obs, i)
        current = model.models(means)
        fits.append(current)
        for name, fit in current.items():
            full = fit.predict(model.settings()[:3])
            curves[name].append(full[:, :, model.TIMES])
            mass[name].append(full[:, 0, :120].sum(axis=1))
            maximum = max(maximum, *fit.evaluations)
        curves["arm_mean"].append(means)
        curves["mean"].append(np.broadcast_to(means.mean(axis=0), means.shape))
        curves["simulator"].append(fixed[:3, :, model.TIMES])
        mass["simulator"].append(grams[:3])
    return (
        {k: np.stack(v) for k, v in curves.items()},
        {k: np.stack(v) for k, v in mass.items()},
        fits,
        maximum,
    )


def score_bath(obs, summaries, curves, mass):
    actual = obs.mean(axis=0)
    result = {"people": len(obs), "visits": len(obs) * 3}
    for i, key in enumerate(KEYS):
        endpoint = {name: y[:, :, i] for name, y in curves.items()}
        if key == "glucose":
            endpoint["zero"] = np.zeros_like(obs[:, :, i])
        target = obs[:, :, i]
        scores = {}
        each = {}
        for name, y in endpoint.items():
            scores[name] = summary(y - target)
            each[name] = np.abs(y - target).mean(axis=(1, 2))
        contrasts = {k: contrast(each[k], each["glucose"]) for k in ("joint", "first")}
        pooled = {k: contrast(each[k], each["pooled_" + k]) for k in model.METHODS}
        changes = {}
        for arm, index in (("cycling", 0), ("breakfast", 1)):
            delta = target[:, 2] - target[:, index]
            changes[arm] = {
                "observedMeanChange": float(delta.mean()),
                "errors": {
                    k: summary(y[:, 2] - y[:, index] - delta)
                    for k, y in endpoint.items()
                },
            }
            changes[arm]["errors"]["zero_contrast"] = summary(-delta)
        profiles = {k: y.mean(axis=0) for k, y in endpoint.items()}
        profiles["observed"] = actual[:, i]
        result[key] = {
            "scores": scores,
            "vsGlucose": contrasts,
            "vsPooled": pooled,
            "actions": changes,
            "meanCurves": profiles,
            "peakTimes": {
                k: model.TIMES[np.argmax(u, axis=1)] for k, u in profiles.items()
            },
        }
    result["grams"] = {
        key: {
            "observed": float(v.mean()),
            "errors": {k: summary(u - v) for k, u in mass.items()},
        }
        for key, v in summaries.items()
    }
    result["criterion"] = bool(
        result["rate"]["vsGlucose"]["joint"]["delta"] <= -0.01
        and result["glucose"]["vsGlucose"]["joint"]["delta"] <= 2
    )
    return result


def score_stanford(complete, end, forecasts):
    result = {"complete": len(complete), "expanded": len(end)}
    for sample, target, ts in (
        ("paired", complete, [30, 120]),
        ("expanded120", end[:, None], [120]),
    ):
        scores = {}
        each = {}
        for name, curve in forecasts.items():
            error = curve[3, 1, ts] - target
            each[name] = np.abs(error).mean(axis=1)
            scores[name] = {
                "overall": summary(error),
                "minutes": {str(t): summary(error[:, j]) for j, t in enumerate(ts)},
            }
        result[sample] = {
            "observed": target.mean(axis=0),
            "scores": scores,
            "jointMinusGlucose": contrast(each["joint"], each["glucose"]),
        }
    return result


def score_table(forecasts):
    # Table 1, doi:10.1017/S0007114517001362. Two different sampling sites.
    source = {
        "arterialized": [6.50 - 5.43, 6.23 - 4.88],
        "venous": [5.84 - 5.24, 5.85 - 4.95],
    }
    report = {}
    for site, values in source.items():
        expected = np.asarray(values) * bath.MG_PER_MMOL
        report[site] = {"observed": expected, "errors": {}}
        for name, curve in forecasts.items():
            err = curve[[3, 1], 1, 120] - expected
            report[site]["errors"][name] = {
                "rest": err[0],
                "cycling": err[1],
                "effect": err[1] - err[0],
            }
    return report


def external(fits, fixed, means):
    values = {k: v.predict(model.settings()) for k, v in fits.items()}
    pooled = np.full_like(fixed, np.nan)
    pooled[:, :, model.TIMES] = means.mean(axis=0)
    values.update(simulator=fixed, mean=pooled, zero=np.zeros_like(fixed))
    return values


def scale_check(fit):
    design = model.settings()
    original = fit.predict(design)
    other = model.evaluate(fit.theta, design, scale=0.75)
    dg = np.max(np.abs(original[:, 1] - other[:, 1]))
    dr = np.max(np.abs(0.75 * original[:, 0] - other[:, 0]))
    if dg > 1e-8 or dr > 1e-10:
        raise ArithmeticError("Failed joint scale test")
    return {
        "glucoseMaxError": dg,
        "rateMaxError": dr,
        "baseGrams": original[:, 0, :120].sum(axis=1),
        "otherGrams": other[:, 0, :120].sum(axis=1),
    }


def report(dev, stanford):
    obs, sums = measurements(dev)
    fixed, grams = simulator()
    curves, masses, folds, n = held_out(obs, fixed, grams)
    internal = score_bath(obs, sums, curves, masses)
    means = model.training(obs)
    fits = model.models(means)
    forecasts = external(fits, fixed, means)
    # Do not read external outcomes until all training is over.
    stan = score_stanford(*concentrations(stanford), forecasts)
    table = score_table(forecasts)
    data = {
        "protocol": PROTOCOL,
        "hashes": {
            "s5": S5,
            "s8": S8,
            "workbook": bath.SHEET,
            "guide": bath.GUIDE,
            "solver": SOLVER,
        },
        "armOrder": model.ARMS,
        "bath": internal,
        "stanford": stan,
        "bathTable": table,
        "scale": scale_check(fits["glucose"]),
        "maxEvaluations": max(n, *(u for v in fits.values() for u in v.evaluations)),
        "means": means,
        "models": {k: v.encode() for k, v in fits.items()},
    }
    return data, folds, fits


def rounded(data):
    if isinstance(data, dict):
        return {k: rounded(v) for k, v in data.items()}
    if isinstance(data, np.ndarray):
        return rounded(data.tolist())
    if isinstance(data, (list, tuple)):
        return list(map(rounded, data))
    if isinstance(data, (float, np.floating)):
        return round(float(data), 10)
    return data


def save_or_check(path, value, check):
    if check:
        if path.read_text() != value:
            raise ValueError(f"Generated content mismatch in {path.name}")
    else:
        path.write_text(value)


def web(result):
    """A small inference-only export of the population fit and evaluation."""
    scores = {k: result["bath"][k]["scores"] for k in KEYS}
    data = {
        "weights": result["models"],
        "scores": scores,
        "external": result["stanford"]["paired"],
        "protocol": result["protocol"],
        "source": [
            "Edinburgh et al., University of Bath, 10.15125/BATH-00608, CC BY 4.0",
            "Hall et al., 10.1371/journal.pbio.2005143.s014 and .s017, CC BY 4.0",
        ],
    }
    return (
        "/* Group fits and errors. Sources and changes in tools/evidence/TRANSIT.md. */\n"
        "(globalThis.HWMStudio ||= {}).TransitData = "
        + json.dumps(data, sort_keys=True, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bath", type=Path)
    parser.add_argument("stanford", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data, _, _ = report(args.bath, args.stanford)
    result = rounded(data)
    save_or_check(
        RESULT,
        json.dumps(result, indent=2, sort_keys=True, allow_nan=False) + "\n",
        args.check,
    )
    save_or_check(ASSET, web(result), args.check)
    save_or_check(figure.PLOT, figure.render(result), args.check)
    print("Maximum evaluations", result["maxEvaluations"])
    for key in KEYS:
        print(key, result["bath"][key]["vsGlucose"])
        for method, m in result["bath"][key]["scores"].items():
            print(method, m)
    s = result["stanford"]["paired"]
    print("Stanford", s["jointMinusGlucose"])
    for method, v in s["scores"].items():
        print(method, v["overall"])


if __name__ == "__main__":
    main()
