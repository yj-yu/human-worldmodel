"""Reproduce the paired sensor/meter study from a private, verified archive.

First write the development release. Run transfer only with the frozen file.
No raw timestamp, participant, reading or per-recording estimate is exported.
"""

from __future__ import annotations

import argparse
import json
import os
from functools import lru_cache
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import sensor_gap_model as m
    from . import sensor_gap_source as source
else:
    import sensor_gap_model as m
    import sensor_gap_source as source

HERE = Path(__file__).resolve().parent
DEV = HERE / "sensor_gap_develop.json"
FROZEN = "2d87785871c414d006548f9781f85998a375ae366c706d83ecb3e9edbff8c9f7"
REPLICATES = 10000
SEED = 11729


@lru_cache(maxsize=32)
def indices(n):
    return np.random.default_rng(SEED).integers(n, size=(REPLICATES, n), dtype=np.int32)


def paired(difference):
    means = np.mean(difference[indices(len(difference))], axis=1)
    return {
        "delta": float(np.mean(difference)),
        "interval": np.quantile(means, [0.025, 0.975]).tolist(),
        "improved": int(np.sum(difference < 0)),
        "tied": int(np.sum(difference == 0)),
    }


def summary(data, predictions, subset):
    sample = data.take(subset)
    person, ix, n = np.unique(sample.person, return_counts=True, return_inverse=True)
    counts = {
        "people": len(person),
        "pairs": len(ix),
        "records": len(np.unique(sample.record)),
    }
    if len(person) < 2:
        return counts

    def avg(v):
        return np.bincount(ix, weights=v) / n

    target = sample.difference
    algorithms = {}
    errors = {}
    for key, y in predictions.items():
        residual = y[subset] - target
        errors[key] = avg(np.abs(residual))
        algorithms[key] = {
            "mae": float(errors[key].mean()),
            "rmse": float(np.sqrt(avg(residual**2)).mean()),
            "bias": float(avg(residual).mean()),
        }
    comparisons = {}
    for baseline in ("raw", "fixed", "simple", "level"):
        comparisons[f"updated_vs_{baseline}"] = paired(
            errors["updated"] - errors[baseline]
        )
    for key in ("fixed", "derivative", "intercept", "level", "simple"):
        comparisons[f"{key}_vs_raw"] = paired(errors[key] - errors["raw"])
    comparisons["fixed_vs_level"] = paired(errors["fixed"] - errors["level"])
    return {
        **counts,
        "observed_gap": float(avg(target).mean()),
        "methods": algorithms,
        "contrasts": comparisons,
    }


def alignment(data):
    # Only this diagnostic uses the next sample. Match all shifts on the same rows.
    data = data.take(np.isfinite(data.following))
    people, ix, n = np.unique(data.person, return_inverse=True, return_counts=True)
    results = {"people": len(people), "pairs": len(ix)}

    def avg(v):
        return np.bincount(ix, weights=v) / n

    center = avg(np.abs(data.meter - data.sensor))
    for label, x in (
        ("earlier", data.previous),
        ("same", data.sensor),
        ("later", data.following),
    ):
        gap = data.meter - x
        mae = avg(np.abs(gap))
        results[label] = {
            "mae": float(mae.mean()),
            "observed_gap": float(avg(gap).mean()),
            "vs_same": paired(mae - center),
        }
    return results


def score(data, frozen, *, full=True):
    all_pairs = np.ones(len(data.time), dtype=bool)
    forecasts, prior = m.replay(data, frozen)
    result = {"all": summary(data, forecasts, all_pairs)}
    if full:
        for k, mask in (
            ("first", prior == 0),
            ("later", prior > 0),
            ("falling", data.rate <= -1),
            ("stable", np.abs(data.rate) < 1),
            ("rising", data.rate >= 1),
        ):
            result[k] = summary(data, forecasts, mask)
        for delay in (15, 60):
            changed, _ = m.replay(data, frozen, delay)
            result[f"delay_{delay}"] = summary(data, changed, all_pairs)
        result["alignment"] = alignment(data)
    return result


def development(source_dir, download=False):
    data, counts = source.read(source_dir, "T2DM", download)
    coefficients = m.fit(data)
    main = score(data, m.crossfit(data))
    other, extra = source.read(source_dir, "T2DM", unitless=True)
    return {
        "coefficients": coefficients,
        "counts": counts,
        "loo": main,
        "unitless_sensitivity": {
            "counts": extra,
            "loo": score(other, m.crossfit(other), full=False),
        },
    }


def checkpoint():
    raw = DEV.read_bytes()
    if sha256(raw).hexdigest() != FROZEN:
        raise ValueError("Freeze and verify development fits before transfer")
    obj = json.loads(raw)
    if obj["plan"] != m.PLAN or obj["archive"] != source.ARCHIVE:
        raise ValueError("Wrong study version")
    return obj["T2DM"]["coefficients"]


def transfer(source_dir, download=False):
    trained = checkpoint()
    data, counts = source.read(source_dir, "T1DM", download)
    frozen = m.estimates(data.sensor, data.previous, trained)
    return {"checkpoint": FROZEN, "counts": counts, "transfer": score(data, frozen)}


def numeric(value):
    if isinstance(value, dict):
        return {k: numeric(v) for k, v in value.items()}
    if isinstance(value, list):
        return [numeric(v) for v in value]
    if isinstance(value, float):
        return round(value, 10)
    return value


def render(phase, source_dir, download=False):
    if phase == "develop":
        sites = {"T2DM": development(source_dir, download)}
    elif phase == "transfer":
        sites = {"T1DM": transfer(source_dir, download)}
    else:
        raise ValueError("Unknown evaluation")
    obj = {
        "plan": m.PLAN,
        "archive": source.ARCHIVE,
        "source": "Jinhao Zhu. ShanghaiT1DM and ShanghaiT2DM v3. CC BY 4.0. https://doi.org/10.6084/m9.figshare.20444397.v3",
        "changes": "Selected paired measurements, derived rates, fitted robust regressions and evaluated aggregate errors.",
        "units": "mg/dL",
        "bootstrap": {"people_with_replacement": REPLICATES, "seed": SEED},
        **sites,
    }
    return (
        json.dumps(
            numeric(obj), ensure_ascii=False, allow_nan=False, sort_keys=True, indent=2
        )
        + "\n"
    ).encode()


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("phase", choices=("develop", "transfer"))
    args.add_argument("directory", type=Path)
    args.add_argument("--download", action="store_true")
    args.add_argument("--check", action="store_true")
    opt = args.parse_args()
    os.umask(0o077)
    blob = render(opt.phase, opt.directory, opt.download)
    dst = HERE / f"sensor_gap_{opt.phase}.json"
    if opt.check:
        if blob != dst.read_bytes():
            raise SystemExit("Aggregate comparison changed")
    elif dst.exists() and dst.read_bytes() != blob:
        raise SystemExit("Refusing to replace a different result")
    elif not dst.exists():
        dst.write_bytes(blob)
    print(dst.name, sha256(blob).hexdigest())


if __name__ == "__main__":
    main()
