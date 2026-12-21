"""Compare a prescribed water contrast with the training-people mean.

All reported errors are from paired, person-held-out predictions. Coefficients
for a subsequent demo are estimated separately on all eligible people.
See OVERNIGHT_PROTOCOL.md. Do not write intermediate participant tables.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import overnight_data as data
    from . import overnight_model as model
else:
    import overnight_data as data
    import overnight_model as model

PROTOCOL = "e543ffb9308f6d04f9e03da4a71b7b5b8bea80ac"
OUTPUT = Path(__file__).with_name("overnight_results.json")


def clean(v):
    if isinstance(v, dict):
        return {k: clean(t) for k, t in v.items()}
    if isinstance(v, (list, tuple)):
        return [clean(t) for t in v]
    if isinstance(v, np.ndarray):
        return clean(v.tolist())
    if isinstance(v, (float, np.floating)):
        if not np.isfinite(v):
            raise ValueError("Missing aggregate")
        return round(float(v), 9)
    if isinstance(v, np.integer):
        return int(v)
    return v


def overview(a):
    return {
        "n": np.isfinite(a).sum(0),
        "mean": np.nanmean(a, axis=0),
        "sd": np.nanstd(a, axis=0, ddof=1),
    }


def score(error, forecast):
    return {
        "mean": forecast.mean(),
        "mae": np.abs(error).mean(),
        "rmse": np.sqrt(np.mean(error**2)),
    }


def summarize(arms, paths):
    """Arms and model predictions restricted to the same paired support."""
    y = data.gap(arms)
    return {
        "n": len(y),
        "arm_means": arms.mean(axis=0),
        "target": y.mean(),
        "estimates": {key: score(v - y, v) for key, v in paths.items()},
    }


def extremes(x, h, arms):
    result = {}
    for region, indices in [
        ("low", np.argsort(x, kind="stable")[:4]),
        ("high", np.argsort(x, kind="stable")[-4:]),
    ]:
        keep = np.ones(len(x), bool)
        keep[indices] = False
        fit = model.fit(x[keep], data.gap(arms[keep]), h[keep])
        paths = model.apply(fit, x[indices], h[indices])
        result[region] = summarize(arms[indices], paths)
        result[region]["dose_gap_mean"] = x[indices].mean() * 40
    return result


def morning(q):
    out = {}
    for key, a in q["morning"].items():
        k = np.isfinite(a).all(1)
        x = q["x"][k]
        v = data.gap(a[k])
        h = q["h"][k] if key == "urine" else None
        paths = model.validate(x, v, h=h)
        out[key] = {**summarize(a[k], paths), "demo_fit": model.fit(x, v, h)}
    return out


def cases(q, key, bridge, complete):
    """Yield one mask and set of input coordinates per time."""
    arms = q["challenge"][key]
    ok = np.isfinite(arms).all(axis=1)
    common = np.isfinite(q["x"])
    z = q["z"]
    g0 = data.gap(q["morning"]["glucose"])
    if bridge:
        common &= np.isfinite(z).all(axis=1) & np.isfinite(g0)
    if complete:
        common &= ok.all(axis=1)
    times = data.T15 if key == "glucose" else data.T30
    for j, m in enumerate(times):
        k = common & ok[:, j]
        extras = {"z": z[k], "g0": g0[k]} if bridge else {}
        yield m, k, arms[k, :, j], extras


def challenge(q, key="glucose", bridge=False, complete=False):
    if bridge and key != "glucose":
        raise ValueError("Readouts target glucose")
    table = {}
    errors = []
    labels = model.BRIDGE if bridge else model.REFERENCES
    for m, k, a, kwargs in cases(q, key, bridge, complete):
        x = q["x"][k]
        v = data.gap(a)
        paths = model.validate(x, v, **kwargs)
        fit = model.fit_bridge(x, v, **kwargs) if bridge else model.fit(x, v)
        table[str(m)] = {**summarize(a, paths), "demo_fit": fit}
        if bridge:
            # In a single-input linear transition the apparent three-state
            # forecast is just one effective slope at each future time.
            expected = x * (fit["state"] @ fit["raw"])
            np.testing.assert_allclose(
                expected, model.forecast(fit, x)["forecast"], rtol=0, atol=1e-12
            )
        row = np.full((len(k), len(labels)), np.nan)
        row[k] = np.stack([paths[name] - v for name in labels], axis=1)
        errors.append(row)
    full = np.stack(errors, axis=1)
    mask = np.isfinite(full[:, :, 0]).any(axis=1)
    a = full[mask]
    person = np.nanmean(np.abs(a), axis=1)
    mae = person.mean(0)
    rms = np.sqrt(np.nanmean(a * a, axis=1).mean(0))
    result = {
        "times": table,
        "people": mask.sum(),
        "paired_samples": np.isfinite(a[:, :, 0]).sum(),
        "mae": dict(zip(labels, mae, strict=True)),
        "rmse": dict(zip(labels, rms, strict=True)),
    }
    if bridge:
        update = {}
        for variant in ("morning", "fasting", "fasting_hydration"):
            d = person[:, labels.index(variant)] - person[:, labels.index("forecast")]
            update[variant] = {
                "mean_shift": d.mean(),
                "improved_tied_worse": [(d < 0).sum(), (d == 0).sum(), (d > 0).sum()],
            }
        result["vs_sealed"] = update
    return result


def exclusion(q):
    """Mutate each person's future in isolation and re-run all their fits."""
    worst = 0.0
    for _, mask, a, extra in cases(q, "glucose", True, False):
        x = q["x"][mask]
        observed = model.validate(x, data.gap(a), **extra)
        for i in range(len(x)):
            changed = a.copy()
            changed[i] += [7, -36]
            post = model.validate(x, data.gap(changed), **extra)
            for key, v in observed.items():
                worst = max(worst, abs(v[i] - post[key][i]))
            altered = {k: v.copy() for k, v in extra.items()}
            altered["z"][i] += [13.0, -4.0, 19.0]
            altered["g0"][i] += 22.0
            day = model.validate(x, data.gap(changed), **altered)
            for key in (*model.REFERENCES, "forecast"):
                worst = max(worst, abs(observed[key][i] - day[key][i]))
    for key, a in q["morning"].items():
        k = np.isfinite(a).all(1)
        x = q["x"][k]
        inputs = {"h": q["h"][k]} if key == "urine" else {}
        observed = model.validate(x, data.gap(a[k]), **inputs)
        for i in range(len(x)):
            changed = a[k].copy()
            changed[i] += [46, -7]
            new = model.validate(x, data.gap(changed), **inputs)
            for name, v in observed.items():
                worst = max(worst, abs(v[i] - new[name][i]))
    if worst > 1.0e-11:
        raise ValueError("A future label changed a held-out forecast")
    return worst


def audit(raw):
    """Descriptive source reconciliation. Never called by the fitting code."""
    out = {}
    pre, post, listed = raw["heat"].transpose(2, 0, 1)
    out["loss_max_discrepancy_kg"] = np.max(np.abs(pre - post - listed))
    out["urine_by_visit_day"] = overview(raw["urine"])
    out["urine_change_unpaired"] = overview(
        raw["urine"][:, :, 1] - raw["urine"][:, :, 0]
    )
    out["mass_by_visit_day"] = overview(raw["weight"])
    for key in ("glucose", "insulin"):
        a = raw[key]
        first = np.where(np.isfinite(a[:, :, 1]), a[:, :, 1], a[:, :, 2])
        out[key] = {"at_zero": overview(a[:, :, 2]), "first_available": overview(first)}
    return out


def run(file):
    raw = data.load(file)
    q = data.construct(raw)
    x = q["x"]
    arms = q["morning"]["urine"]
    report = {
        "source": data.DOI,
        "sha256": data.SHA256,
        "plan": PROTOCOL,
        "implementation": {
            Path(path).name: hashlib.sha256(Path(path).read_bytes()).hexdigest()
            for path in [data.__file__, model.__file__, __file__]
        },
        "arm_order": data.ARMS,
        "n": len(x),
        "seed": model.SEED,
        "resamples": model.DRAWS,
        "water_liters": overview(raw["water"][:, :, 0]),
        "dose_ml_kg": overview(q["dose"]),
        "dose_gap_ml_kg": overview(x * 40),
        "dose_range_ml_kg": [q["dose"].min(0), q["dose"].max(0)],
        "gap_range_ml_kg": [np.min(x) * 40, np.max(x) * 40],
        "heat_loss_g_kg": overview(q["loss"]),
        "primary": model.primary(x, data.gap(arms)),
        "morning": morning(q),
        "edges": extremes(x, q["h"], arms),
        "challenge": {key: challenge(q, key) for key in q["challenge"]},
        "updates": {
            key: challenge(q, bridge=True, complete=flag)
            for key, flag in [("paired", False), ("complete", True)]
        },
        "source_audit": audit(raw),
        "exclusion_max_abs": exclusion(q),
    }
    return clean(report)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("workbook", type=Path)
    opts = p.add_mutually_exclusive_group()
    opts.add_argument("--check", action="store_true")
    opts.add_argument("--write", action="store_true")
    args = p.parse_args()
    report = run(args.workbook)
    text = json.dumps(report, indent=2, allow_nan=False) + "\n"
    if args.write:
        OUTPUT.write_text(text, encoding="utf-8")
    if args.check and OUTPUT.read_text(encoding="utf-8") != text:
        raise ValueError("Published scores changed")
    print(
        json.dumps(
            {"primary": report["primary"], "mae": report["updates"]["paired"]["mae"]},
            indent=2,
        )
    )
    print("Max change under hidden-label perturbation", report["exclusion_max_abs"])


if __name__ == "__main__":
    main()
