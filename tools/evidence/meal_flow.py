"""Score the fixed group-level laboratory test and export reproducible summaries."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from .meal_flow_model import (
    BASIS_DOSE,
    GUT,
    MEALS,
    OUTPUT,
    OUTPUTS,
    PARAMS,
    PENALTY,
    PLAN,
    STUDIES,
    UNITS,
    dataset,
    fit,
    observations,
    predict,
    regress,
)

ROOT = Path(__file__).parent
FIT = ROOT / "meal_flow_fit.json"
RESULTS = ROOT / "meal_flow_results.json"
# Balks et al., PMID 42333994, Tables 2–3, group HR and net mL/beat.
MRI_HR = np.array([64.7, 67.1])
MRI_SV = {
    "BULB": (105.8, 107.3),
    "AAO": (93.3, 98.5),
    "ARCH": (70.1, 76.7),
    "DAO": (64.9, 71.9),
}
# Muller et al., PMID 1459353, abstract. Repeated peak HR at 15 and 30.
MULLER = np.array([[65, 4.8, 463], [77, 6.1, 854]])
# Siebner et al., PMID 38622189, Table 1. From L/min to mL/min.
PEAKS = {"young": (690, 28.8), "older": (700, 30.2)}
# Gasbjerg et al., PMID 42373095, Table 3. Glucose and water arms.
SMA_GLUCOSE = (735, 1145)
SMA_WATER = (708, 741)


def change(pair):
    return pair[1] - pair[0]


def sites(response):
    dh, dq, _ = response
    ans = {}
    for key, v in MRI_SV.items():
        q = MRI_HR * v / 1000
        sv0 = v[0]
        observed = np.array([change(MRI_HR), change(q), change(v)])
        simulated = np.array([dh, dq, 1000 * (q[0] + dq) / (MRI_HR[0] + dh) - sv0])
        start = np.array([MRI_HR[0], q[0], sv0])
        ans[key] = {
            "start": start,
            "observed": observed,
            "predicted": simulated,
            "bias": simulated - observed,
            "error": abs(simulated - observed),
            "observedPercent": 100 * observed / start,
            "predictedPercent": 100 * simulated / start,
        }
    return ans


def endpoints(beta):
    # At both HR peaks the observed change was the same. Aggregate the
    # two absolute differences within Muller before averaging over papers.
    aorta = predict(beta, 650, 40, 10)
    meal = predict(beta, 800, [30, 45], 15)
    t = np.arange(46)
    peak = predict(beta, 398, 2 + t, 2)[:, 2]
    oral = predict(beta, 300, np.arange(10, 91, 10))[:, 2].mean()
    return {
        "hr": np.r_[aorta[0], meal[:, 0]],
        "q": np.r_[aorta[1], meal[1, 1]],
        "sma": np.r_[meal[1, 2], peak.max(), oral],
    }


def measured():
    dh, dq, ds = change(MULLER)
    return {
        "hr": np.r_[change(MRI_HR), dh, dh],
        "q": np.r_[change(MRI_HR * MRI_SV["BULB"] / 1000), dq],
        "sma": np.r_[ds, PEAKS["young"][0], change(SMA_GLUCOSE)],
    }


def primary(beta, blind):
    y = measured()
    guesses = {
        "none": {k: np.zeros_like(v) for k, v in y.items()},
        "clock": endpoints(blind),
        "dose": endpoints(beta),
    }
    order = {
        "hr": ["Balks", "Muller15", "Muller30"],
        "q": ["Balks", "Muller30"],
        "sma": ["Muller30", "Siebner", "Gasbjerg"],
    }
    out = {}
    for key, obs in y.items():
        w = [0.5, 0.25, 0.25] if key == "hr" else None
        table = {}
        for name, values in guesses.items():
            pred = values[key]
            bias = pred - obs
            table[name] = {
                "predicted": pred,
                "bias": bias,
                "error": abs(bias),
                "mae": np.average(abs(bias), weights=w),
            }
        better = table["dose"]["error"] < table["none"]["error"]
        lower = table["dose"]["mae"] < table["clock"]["mae"]
        out[key] = {
            "order": order[key],
            "observed": obs,
            "models": table,
            "beatsZero": better,
            "supported": better.all(),
            "lowerThanClock": lower,
            "doseUseful": better.all() and lower,
        }
    return out


def details(beta):
    grid = []
    for energy in (600, 650, 700):
        for minutes in (20, 30, 40, 60, None):
            t = minutes if minutes is not None else np.arange(30, 40) + 0.5
            value = predict(beta, energy, 10 + t, 10).reshape(-1, 3).mean(axis=0)
            comparison = sites(value)["BULB"]
            grid.append(
                {
                    "kcal": energy,
                    "after": minutes if minutes is not None else "30-40",
                    "predicted": comparison["predicted"],
                    "error": comparison["error"],
                }
            )
    peaks = {}
    for end in (30, 45, 60):
        t = np.arange(end + 1)
        p = predict(beta, 398, t + 2, 2)[:, 2]
        peaks[str(end)] = {
            "flow": p.max(),
            "after": t[p.argmax()],
            "groups": {
                k: {
                    "observed": [v, m],
                    "bias": [p.max() - v, t[p.argmax()] - m],
                    "error": [abs(p.max() - v), abs(t[p.argmax()] - m)],
                }
                for k, (v, m) in PEAKS.items()
            },
        }
    glucose = change(SMA_GLUCOSE)
    adjusted = glucose - change(SMA_WATER)
    times = np.arange(10, 91, 10)
    mean = {}
    for duration in (0, 5):
        p = predict(beta, 300, times, duration)[:, 2]
        mean[str(duration)] = {
            "observed": [glucose, adjusted],
            "samples": p,
            "avg": p.mean(),
            "bias": p.mean() - np.array([glucose, adjusted]),
            "error": abs(p.mean() - np.array([glucose, adjusted])),
        }
    return {
        "sites": sites(predict(beta, 650, 40, 10)),
        "grid": grid,
        "peaks": peaks,
        "glucose": mean,
    }


def challenge(rows):
    """Internal diagnostics. Repeated meals in one cohort are correlated."""
    out = {}
    for label in (*MEALS[:3], *STUDIES):
        remaining = [r for r in rows if label not in (r.meal, r.study)]
        test = [r for r in rows if label in (r.meal, r.study)]
        if not remaining or not test:
            continue
        table = {}
        for blind in (False, True):
            x, y, w = dataset(test, blind)
            b = regress(*dataset(remaining, blind))
            table["none"] = np.average(abs(y), weights=w)
            table["clock" if blind else "dose"] = np.average(abs(x @ b - y), weights=w)
        out[label] = {"n": len(test), "mae": table}
    return out


def jitter(data):
    rng = np.random.default_rng(190)
    # Spacing of a few source pixels. Also perturb all dots in the same direction.
    rows = [dataset(data[k], False) for k in OUTPUTS]
    bounds = [0.3, 0.06, 20]
    draws = []
    for i in range(502):
        coefficients = []
        for (x, y, w), b in zip(rows, bounds, strict=True):
            residual = b * ((2 * i - 1) if i < 2 else rng.uniform(-1, 1, size=len(y)))
            coefficients.append(regress(x, y + residual, w))
        draws.append(endpoints(np.array(coefficients)))
    return {
        k: {
            "coherent": [d[k] for d in draws[:2]],
            "minMax": np.stack(
                [
                    np.min([d[k] for d in draws[2:]], axis=0),
                    np.max([d[k] for d in draws[2:]], axis=0),
                ]
            ),
        }
        for k in OUTPUTS
    }


def sanitize(item):
    if isinstance(item, dict):
        return {k: sanitize(v) for k, v in item.items()}
    if isinstance(item, (np.ndarray, list, tuple)):
        return [sanitize(v) for v in item]
    if isinstance(item, (np.floating, float)):
        return round(float(item), 9)
    if isinstance(item, np.generic):
        return item.item()
    return item


def report():
    data = observations()
    beta = fit(data)
    blind = fit(data, blind=True)
    fitted = {
        "plan": PLAN,
        "basisKcal": BASIS_DOSE,
        "params": PARAMS,
        "penalty": PENALTY,
        "outputs": OUTPUTS,
        "units": UNITS,
        "dose": beta,
        "clock": blind,
    }
    spans = np.array([15, 15, 30, 30, 30])
    checks = {
        "approxOutputLitres": OUTPUT @ spans,
        "reportedOutputLitres": [80.1, 104.1, 244.0],
        "approxSmaLitres": GUT @ spans / 1000,
        "reportedSmaLitres": [12.1, 32.9, 47.7],
    }
    variants = {
        "fiveMin": {"eat": 5},
        "spotPulse": {"interval": False},
        "lateRice": {"late": 120},
    }
    comparison = {
        "plan": PLAN,
        "rows": {k: len(v) for k, v in data.items()},
        "areas": checks,
        "primary": primary(beta, blind),
        "dose": details(beta),
        "clock": details(blind),
        "variants": {
            k: endpoints(fit(observations(**settings)))
            for k, settings in variants.items()
        },
        "reading": jitter(data),
        "holdouts": {k: challenge(data[k]) for k in OUTPUTS},
    }
    return sanitize(fitted), sanitize(comparison)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    check = parser.parse_args().check
    fit_row, score = report()
    for path, row in ((FIT, fit_row), (RESULTS, score)):
        text = json.dumps(row, sort_keys=True, allow_nan=False, indent=2) + "\n"
        if check:
            if path.read_text(encoding="utf-8") != text:
                raise SystemExit(f"Out of date: {path.name}")
        else:
            path.write_text(text, encoding="utf-8")
    for key, result in score["primary"].items():
        print(
            key,
            {k: round(m["mae"], 4) for k, m in result["models"].items()},
            "dose passes both:",
            result["doseUseful"],
        )


if __name__ == "__main__":
    main()
