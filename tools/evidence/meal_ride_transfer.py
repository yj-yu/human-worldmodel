"""External group contrasts against five frozen cycling protocols.

Adapted and rounded means under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
Euring, Niederer, Groneberg & Engeroff (2026), Front Sports Act Living,
doi:10.3389/fspor.2026.1979309, Table 2, and Reynolds & Venn (2018),
Nutrients, doi:10.3390/nu10111743, Table 2. No participant records.
"""

from __future__ import annotations

import argparse
import json

import numpy as np

if __package__:
    from . import meal_ride_fit as fit
else:
    import meal_ride_fit as fit

m, c, w = fit.m, fit.c, fit.w
FREEZE = "9dc871518eb5022ca00cfcf3cc67a105a41fabf1"
SHA_FIT = "6ec25e3e3ac2e137f3d81dd61cc5c7a3cb8c48098fbebc9bc8ad98f120c376f0"
SHA_PRED = "bfd8fd9272de475f07581a02ffc504d5428fdec0c48edbaff7cb66298b049346"

# Euring et al. mg/dL, pre-meal, four 30-minute blocks, printed two-hour mean.
FRANKFURT = {
    "seated": (96.2, 136, 133, 114, 111, 123),
    "immediate": (94.3, 113, 120, 116, 109, 115),
    "delayed": (96.8, 125, 109, 124, 113, 118),
    "breaks": (96.4, 133, 123, 108, 110, 119),
}
# Reynolds and Venn. mmol/L, 0, 15, 30, 45, 60, 90, 120 min from first bite.
DUNEDIN = {
    "early": {
        "seated": (4.7, 5.0, 6.3, 6.6, 6.3, 5.7, 5.4),
        "active": (4.6, 4.9, 6.2, 6.5, 6.2, 5.5, 5.2),
    },
    "late": {
        "seated": (4.7, 5.1, 6.3, 6.7, 6.1, 5.5, 5.3),
        "active": (4.7, 5.2, 6.5, 6.7, 5.6, 5.8, 5.4),
    },
}

ARMS = {
    "sensor": ("sensor", "zero", "filtered_capillary", "filtered_studio"),
    "capillary": ("capillary", "zero"),
}


def target(signal, label, baseline=False):
    if label not in fit.SCHEDULES[signal]:
        raise ValueError("Wrong instrument for this trial")
    if signal == "sensor":
        d = np.subtract(FRANKFURT[label], FRANKFURT["seated"])
        return np.arange(30, 121, 30), d[1:5] - (d[0] if baseline else 0)
    t = np.array((0, *fit.CHECKS))
    eligible = t > ({"early": 15, "late": 45}[label])
    data = DUNEDIN[label]
    delta = np.subtract(data["active"], data["seated"]) * c.MG
    return t[eligible], delta[eligible]


def schedule(signal, label, input_row, baseline=False):
    time, obs = target(signal, label, baseline)
    field = "blocks" if signal == "sensor" else "minutes"
    if set(input_row) != {
        field,
        *set(ARMS[signal]).difference({"zero"}),
    } or not np.array_equal(input_row[field], time):
        raise ValueError("Misaligned or incomplete frozen schedule")
    out = {field: time, "observed": obs, "methods": {}}
    for key in ARMS[signal]:
        p = np.zeros_like(obs) if key == "zero" else np.array(input_row[key], float)
        stats = m.assess(obs, p)
        stats.update(
            prediction=p,
            errors=p - obs,
            directions=int(np.count_nonzero(np.sign(p) == np.sign(obs))),
        )
        if signal == "sensor":
            printed = FRANKFURT[label][-1] - FRANKFURT["seated"][-1]
            if baseline:
                printed -= FRANKFURT[label][0] - FRANKFURT["seated"][0]
            stats["two_hour_estimate"] = np.mean(p)
            stats["two_hour_error"] = np.mean(p) - printed
            out["two_hour_printed"] = printed
            out["block_average"] = np.mean(obs)
        out["methods"][key] = stats
    return out


def average(rows, signal):
    summary = {}
    for key in ARMS[signal]:
        methods = [rows[k]["methods"][key] for k in fit.SCHEDULES[signal]]
        summary[key] = {
            "mae": np.mean([q["mae"] for q in methods]),
            "bias": np.mean([q["bias"] for q in methods]),
            "directions": sum(q["directions"] for q in methods),
            "n": sum(len(q["prediction"]) for q in methods),
        }
        if signal == "sensor":
            summary[key]["two_hour_mae"] = np.mean(
                [abs(q["two_hour_error"]) for q in methods]
            )
    return summary


def decide(summary, rows, signal):
    wins = all(
        summary[signal]["mae"] < summary[key]["mae"]
        for key in ARMS[signal]
        if key != signal
    )
    per = all(
        row["methods"][signal]["mae"] < row["methods"]["zero"]["mae"]
        for row in rows.values()
    )
    return {
        "smaller_average_than_all": wins,
        "beats_zero_each_time": per,
        "gain": wins and per,
    }


def evaluate(forecasts, signal, baseline=False):
    rows = {
        key: schedule(signal, key, forecasts[key], baseline)
        for key in fit.SCHEDULES[signal]
    }
    summary = average(rows, signal)
    return {"schedules": rows, "summary": summary, **decide(summary, rows, signal)}


def perturbation():
    clocks = w.simulate()
    variants = m.train(clocks["dublin"].design(), "pixels")
    y = fit.external(variants)
    summary = {}
    for endpoint, labels in fit.SCHEDULES.items():
        means = []
        for key in labels:
            target_values = target(endpoint, key)[1]
            p = y[key][endpoint]
            if p.shape != (len(target_values), m.REPS):
                raise ValueError("Invalid perturbation shape")
            means.append(np.mean(abs(p - target_values[:, None]), axis=0))
        avg = np.mean(means, axis=0)
        summary[endpoint] = {"quantiles": np.quantile(avg, [0.025, 0.50, 0.975])}
    return summary


def locked():
    if m.digest(m.PREDICTIONS) != SHA_PRED or m.digest(m.FIT) != SHA_FIT:
        raise ValueError("Use the original external forecasts and coefficients")
    return json.loads(m.PREDICTIONS.read_text())


def run():
    forecasts = locked()
    out = {
        "plan": m.PLAN,
        "freeze": FREEZE,
        "fit": SHA_FIT,
        "predictions": SHA_PRED,
        "units": "mg/dL, cycling minus seated, error = prediction minus observed",
        "pixels": perturbation(),
    }
    # Primary analysis consumes the file from the freeze, not a new fit.
    for signal in m.SIGNALS:
        base = evaluate(forecasts["primary"], signal)
        variants = ["appendix", "centered", "constant", "light", "heavy", "short"]
        variants += (
            ["lag5", "lag15", "breaks_25", "baseline"]
            if signal == "sensor"
            else ["unloaded"]
        )
        sensitivity = {}
        for v in variants:
            results = evaluate(
                forecasts["primary" if v == "baseline" else v], signal, v == "baseline"
            )
            sensitivity[v] = {
                "gain": results["gain"],
                "mae": {k: r["mae"] for k, r in results["summary"].items()},
            }
        out[signal] = {**base, "sensitivity": sensitivity}
    return m.rounded(out, 6)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = run()
    text = m.serialize(result)
    if args.check:
        if m.TRANSFER.read_text() != text:
            raise SystemExit("Stale transfer report")
    else:
        m.TRANSFER.write_text(text, encoding="utf-8")
    print(m.TRANSFER.name, m.digest(m.TRANSFER))
    for key in m.SIGNALS:
        print(key, "gain", result[key]["gain"])
        for tag, row in result[key]["summary"].items():
            print(tag, row)
        for name, s in result[key]["schedules"].items():
            print(name, "MAE", {k: round(d["mae"], 3) for k, d in s["methods"].items()})
        print("pixels", result["pixels"][key])


if __name__ == "__main__":
    main()
