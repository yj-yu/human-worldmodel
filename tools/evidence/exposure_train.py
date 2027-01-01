"""Development only. Fit the two locked trials before reading other outcomes."""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from pathlib import Path

import numpy as np

from . import exposure_model as m
from . import exposure_sources as s


def simplify(obj, n=10):
    if isinstance(obj, dict):
        return {k: simplify(v, n) for k, v in obj.items()}
    if isinstance(obj, (list, tuple, np.ndarray)):
        return [simplify(a, n) for a in obj]
    if isinstance(obj, (np.floating, float)):
        return round(float(obj), n)
    return obj


def pk_rule(data, mask):
    return {k: np.median(data[k][mask] * m.NM / s.DOSE[mask]) for k in ["peak", "auc"]}


def calibration(pk, data, food, mask):
    fast, fed, extent, anchor = m.calibrate_food(pk, food)
    response = m.fit_pd(pk, data, mask)
    fe = np.mean(data["fe"][mask]) * 0.01 / pk.parts(72.0)[3]
    return m.Calibration(pk, fast, fed, extent, anchor, fe, response)


def fit(data, food, mask):
    two, cost = m.fit_pk(data, True, mask)
    fast, slow = m.ordered(two)
    one, cost_single = m.fit_pk(data, False, mask)
    main = calibration(fast, data, food, mask)
    # The same plasma concentrations imply identical response and
    # unchanged parent recovery. Do not let optimizer noise separate them.
    alt_fast, alt_fed, extent, anchor = m.calibrate_food(slow, food)
    models = {
        "exchange": main,
        "alternate": m.Calibration(
            slow, alt_fast, alt_fed, extent, anchor, main.urine_oral, main.response
        ),
        "single": calibration(one, data, food, mask),
    }
    return models, {"exchange": cost, "single": cost_single}


def compare(pk, pd, data, mask):
    dose = s.DOSE[mask]
    y = m.concentration(pk, s.TIME) * dose[:, None]
    actual = data["series"][mask] * m.NM
    log = np.log(y / actual)
    out = {
        "logRms": np.sqrt(np.nanmean(log**2)),
        "normalizedCurveMae": np.nanmean(
            abs(y - actual) / np.nanmax(actual, axis=1)[:, None]
        ),
    }
    for key, value in m.summaries(pk).items():
        if key in ("peak", "auc"):
            err = value * dose / (data[key][mask] * m.NM)
        else:
            err = value / data[key][mask]
        out[key] = np.mean(abs(np.log(err)))
    background = np.repeat(
        np.array([data["g24"][0] / 24, (data["g72"][0] - data["g24"][0]) / 48]),
        [24 * m.STEPS, 48 * m.STEPS],
    )
    curve = m.grams(
        pd,
        m.concentration(pk, m.grid(72)) * dose[:, None],
        data["auec"][0] / 24,
        background=background,
    )
    for j, t in enumerate([24, 72]):
        key = "g" + str(t)
        out[key] = np.mean(
            abs(curve[:, t * m.STEPS - 1] + data[key][0] - data[key][1:][mask])
        )
    return out


def training_check(data, food):
    full = np.ones(5, dtype=bool)
    models, loss = fit(data, food, full)
    checks = {k: compare(v.source, v.response, data, full) for k, v in models.items()}
    dose = m.dose_fit(data, full)
    pk = pk_rule(data, full)
    out = {
        "models": {k: asdict(v) for k, v in models.items()},
        "weights": {
            "peak": 0.16,
            "auc": 0.16,
            "half": 0.10,
            "tmax": 0.06,
            "series": 0.52,
        },
        "rule": dict(**pk, glucose=dose),
        "rms": loss,
        "apparent": checks,
    }
    given = models["exchange"]
    out["reference"] = {
        "glucose": data["auec"][0] / 24,
        "filtration": m.REFERENCE_FILTRATION,
        "background24": data["g24"][0],
        "background72": data["g72"][0],
        "area_cv": np.median(data["cv_auc"]) / 100,
        "peak_cv": np.median(data["cv_peak"]) / 100,
        "glucose_cv": np.median(data["cv_glucose"][1:]) / 100,
    }
    out["markers"] = {
        "count": int(np.isfinite(data["series"]).sum()),
        "minimum_match": np.nanmin(data["similarity"]),
        "log_per_pixel": abs(data["slope"]),
    }
    swapped = models["alternate"]
    t = np.linspace(0.0, 120.0, 12001)
    out["ambiguity"] = {
        "depot2": [z.source.parts(2.0)[0] for z in [given, swapped]],
        "max_error": float(
            np.max(
                abs(
                    m.concentration(given.source, t)
                    - m.concentration(swapped.source, t)
                )
            )
        ),
    }
    return out


def held(data, food):
    folds = []
    for j in range(5):
        mask = np.arange(5) != j
        models, _ = fit(data, food, mask)
        est = {
            k: compare(v.source, v.response, data, ~mask)
            for k, v in models.items()
            if k != "alternate"
        }
        rule = pk_rule(data, mask)
        est["rule"] = {
            k: abs(np.log(v * s.DOSE[j] / (data[k][j] * m.NM))) for k, v in rule.items()
        }
        est["rule"]["g24"] = abs(
            m.emax(m.dose_fit(data, mask), s.DOSE[j])
            + data["g24"][0]
            - data["g24"][j + 1]
        )
        folds.append(est)
    score = {}
    for k, metrics in folds[0].items():
        score[k] = {}
        for a in metrics:
            value = np.mean([f[k][a] for f in folds])
            score[k][a] = (
                value
                if a in ("g24", "g72", "logRms", "normalizedCurveMae")
                else np.exp(value)
            )
    return score


def uncertainty(data, food):
    rng = np.random.default_rng(10773)
    shape = data["series"].shape
    full = np.ones(5, dtype=bool)

    # Test systematic calibration shifts and independent integer perturbations.
    def fit_shift(shift):
        changed = {**data, "series": data["series"] * 10.0 ** (data["slope"] * shift)}
        pk, _ = m.fit_pk(changed, True)
        result = calibration(m.ordered(pk)[0], changed, food, full)
        plasma = m.concentration(result.fast, m.grid(24), 10.0)
        g = m.grams(result.response, plasma, data["auec"][0] / 24)[-1]
        return [
            *m.summaries(result.source).values(),
            result.source.ka,
            result.fed.ka,
            g,
        ]

    runs = np.array([fit_shift(x) for x in [-3, 3, *rng.integers(-3, 4, (12, *shape))]])
    return {
        k: [np.min(x), np.max(x)]
        for k, x in zip(
            (
                "peak_per_mg",
                "auc_per_mg",
                "tmax",
                "terminal",
                "ka",
                "fed_ka",
                "extra_glucose_10mg_g",
            ),
            runs.T,
            strict=True,
        )
    }


def develop(pdf, registry):
    data = s.japan(pdf)
    food = s.food(registry)
    return simplify(
        dict(
            plan=m.PLAN,
            source=s.JAPAN_SHA,
            food="NCT01451775",
            mass=m.MASS,
            steps=m.STEPS,
            **training_check(data, food),
            heldDose=held(data, food),
            digitizing=uncertainty(data, food),
        )
    )


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("pdf", type=Path)
    ap.add_argument("registry", type=Path)
    ap.add_argument("--out", type=Path, default=m.LOCK)
    args = ap.parse_args()
    result = develop(args.pdf, args.registry)
    args.out.write_text(
        json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2) + "\n"
    )
    print(
        "Read", result["markers"]["count"], "markers, five dose arms and one food trial"
    )
    for k, values in result["heldDose"].items():
        print(k, values)


if __name__ == "__main__":
    main()
