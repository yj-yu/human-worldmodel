"""Evaluate transport after fitting. Aggregates only, no participant identifiers."""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from pathlib import Path

import numpy as np

from . import gallbladder_digitize as graph
from .gallbladder import (
    BARI_CLOCK,
    CLOCK,
    DOSES,
    FIT,
    NAMES,
    PLAN,
    Response,
    fit,
    mae,
    rmse,
)


def held_drinks(y):
    scores = []
    for i, f in enumerate(DOSES):
        keep = np.arange(len(y)) != i
        truth = y[i]
        trained = fit(DOSES[keep], y[keep])
        blind = fit(np.ones(keep.sum()), y[keep])
        scores.append(
            {
                "g": f,
                "mean": mae(y[keep].mean(0) - truth),
                "blind": mae(blind.drop(1, CLOCK) - truth),
                "dose": mae(trained.drop(f, CLOCK) - truth),
            }
        )
    return {
        "byDose": scores,
        "maePp": {
            k: np.mean([s[k] for s in scores]) for k in ("mean", "blind", "dose")
        },
    }


def profile(y, model):
    # Profile the decay time, refitting all other rates, *without* access
    # to later study outcomes. Look for models within 0.25 pp RMSE.
    rows = []
    for tau in (5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90, 120, 150, 180):
        candidate = fit(DOSES, y, tau=tau)
        rows.append(
            {
                "tau": tau,
                "rmsePp": rmse(candidate.drop(DOSES, CLOCK) - y),
                "drop12g120min": candidate.drop(12, [120])[0, 0],
                "model": asdict(candidate),
            }
        )
    error = rmse(model.drop(DOSES, CLOCK) - y)
    close = [r for r in rows if r["rmsePp"] <= error + 0.25]
    endpoints = sorted(close, key=lambda r: r["drop12g120min"])
    return {
        "profile": [{k: v for k, v in r.items() if k != "model"} for r in rows],
        "nearModels": [endpoints[0]["model"], endpoints[-1]["model"]],
    }


def bari(model, vol):
    """Grade later time points only after state estimation at 45 minutes."""
    volumes = np.asarray(vol, float)
    if (
        volumes.shape != (3, BARI_CLOCK.size)
        or not np.isfinite(volumes).all()
        or np.any(volumes <= 0)
    ):
        raise ValueError("Need three complete ultrasound arms")
    t = BARI_CLOCK
    fast = volumes[:, 0]
    known = volumes[:, t == 45].ravel()
    scales, residual = model.calibrate(12.0, fast, known)
    prediction = model.drop([12] * 3, t)
    update = model.drop([12] * 3, t, scales)
    observed = 100 * (1.0 - volumes / fast[:, None])
    persist = 100 * (1 - known / fast)[:, None]
    early = (t > 0) & (t <= 60)
    late = t >= 75
    held = t > 45

    def errors(arm, est, mask):
        e = est[arm] - observed[arm]
        return mae(e[mask])

    def score(i):
        result = {
            "scale": scales[i],
            "residualPp": residual[i],
            "minimumMin": {
                "blind": int(t[prediction[i].argmax()]),
                "observed": int(t[observed[i].argmax()]),
            },
        }
        for label, mask in (("to60", early), ("from75", late)):
            pp = errors(i, prediction, mask)
            result[label] = {
                "maePp": pp,
                "maeMl": pp * fast[i] / 100,
                "biasPp": float(np.mean((prediction[i] - observed[i])[mask])),
            }
        result["heldPp"] = {
            k: errors(i, v, held)
            for k, v in (("blind", prediction), ("carry", persist), ("update", update))
        }
        return result

    by_arm = {k: score(i) for i, k in enumerate(NAMES)}
    pooled = {
        k: np.mean([r["heldPp"][k] for r in by_arm.values()])
        for k in ("blind", "carry", "update")
    }
    return {"arms": by_arm, "heldPp": pooled}


def stress(model):
    # Reported group GBEFs have no explicit averaging convention. Descriptive only.
    return [
        {
            "fat": f,
            "observedPct": obs,
            "expected40": model.drop(f, 40)[0, 0],
            "scanSpacing": dt,
            "atSpacing": model.drop(f, dt)[0, 0],
        }
        for f, obs, dt in [
            (15 * 0.998, 5.11, 48),
            (20 * 0.998, 23.47, 46),
            (20.0, 62.84, 46.5),
        ]
    ]


def jitter(y, v, model, n=80):
    """Vary recovered marker centres, not a confidence interval on people."""
    rng = np.random.default_rng(42071)
    samples = []
    for _ in range(n):
        perturbed = y + rng.uniform(-2.0, 2.0, y.shape) / 32.54
        perturbed[[0, 1, 3], 0] += rng.uniform(-0.5, 0.5, 3)
        volumes = v.copy()
        volumes[:, 1:-1] += rng.uniform(-2.0, 2.0, (3, len(BARI_CLOCK) - 2)) / 10.63
        candidate = fit(DOSES, perturbed, warm=model)
        report = bari(candidate, volumes)
        held = report["heldPp"]
        samples.append(
            {
                "a45": candidate.drop(10.48, 45)[0, 0],
                "probe120": candidate.drop(12, 120)[0, 0],
                "deltaPp": held["update"] - held["blind"],
                "overCarryPp": held["update"] - held["carry"],
            }
        )
    return {
        "draws": n,
        "ranges": {
            k: np.percentile([s[k] for s in samples], [0, 100]).tolist()
            for k in samples[0]
        },
    }


def training(table):
    model = fit(DOSES, table)
    return dict(
        plan=PLAN,
        model=asdict(model),
        trainRmsePp=rmse(model.drop(DOSES, CLOCK) - table),
        fold=held_drinks(table),
        **profile(table, model),
    )


def transfer(frozen, table, volumes):
    model = Response(**frozen["model"])
    return {
        "bari": bari(model, volumes),
        "stress": stress(model),
        "sensitivity": jitter(table, volumes, model),
    }


def compact(x):
    if isinstance(x, dict):
        return {k: compact(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [compact(v) for v in x]
    if isinstance(x, (np.floating, float)):
        return round(float(x), 11)
    if isinstance(x, np.integer):
        return int(x)
    return x


def run(mri, us, ankara):
    # No comparative data enters training, including selection of sensitivity curves.
    matrix = graph.mri_series(graph.extract(mri, True))
    frozen = training(matrix)
    volumes = graph.ultrasound_series(graph.extract(us, False))
    tests = transfer(frozen, matrix, volumes)
    from . import gallbladder_pairs as pairs

    data, quality = pairs.read(ankara)
    test = pairs.evaluate(data, Response(**frozen["model"]))
    return compact({**frozen, **tests, "pairs": dict(audit=quality, **test)})


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("mri", type=Path)
    p.add_argument("us", type=Path)
    p.add_argument("ankara", type=Path)
    p.add_argument(
        "--check",
        action="store_true",
        help="Check numerical reproducibility against committed aggregates",
    )
    args = p.parse_args()
    result = run(args.mri, args.us, args.ankara)
    if args.check:
        compare(result, json.loads(FIT.read_text()))
        print("Fit, sensitivity and held-out results match.")
    else:
        print(json.dumps(result, indent=2, allow_nan=False))


def compare(actual, expected):
    if type(actual) is not type(expected):
        raise ValueError("Schema mismatch")
    if isinstance(expected, dict):
        if set(actual) != set(expected):
            raise ValueError("Unexpected fields")
        for k, v in expected.items():
            compare(actual[k], v)
    elif isinstance(expected, list):
        for a, v in zip(actual, expected, strict=True):
            compare(a, v)
    elif isinstance(expected, float):
        np.testing.assert_allclose(actual, expected, rtol=5e-5, atol=0.0002)
    elif actual != expected:
        raise ValueError("Aggregate mismatch")


if __name__ == "__main__":
    main()
