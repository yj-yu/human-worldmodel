"""Compare masked 75 g blood draws under one renal equation, aggregates only.

Run with two local folders outside the repository. See SPARSE_COLLECTION_PLAN.md.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import challenge_sites as bath
    from . import humet_data as hu
    from . import sparse_collection_fit as fit
else:
    import challenge_sites as bath
    import humet_data as hu
    import sparse_collection_fit as fit

d, s = fit.d, fit.s
FREEZE = "2ff29ef18f851a4776b5130a15044fadbb99e2f9"
DIGEST = "36772ec404a9c285ec5ecbc19a743da956703a9d52263b134a1a95313bc0f62a"
OUTPUT = Path(__file__).with_name("sparse_collection_results.json")
SEED = 75901
BATH = tuple(range(0, 121, 15))
HUMET = (0, 15, 30, 45, 60, 90, 120)
SETTINGS = {
    "main": {},
    "h171": {"threshold": 171},
    "f180": {"filtration": 180},
    "zero": {"trace": 0},
    "maxTrace": {"trace": 0.12},
    "instant": {"delay": 0},
    "delay15": {"delay": 15},
}
METHODS = ("line", "template", "ridge", "median", "average")


def bath_draws(folder):
    import openpyxl

    panel = bath.read(folder)[..., 0]
    path = bath.checked(folder, "Final_Data.xlsx", bath.BOOK)
    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        it = iter(book["Sheet2"].values)
        titles = next(it)

        def column(t, label):
            key = f"OGTT {t} Plasma Glucose ({label}) (mmol/L)"
            if titles.count(key) != 1:
                raise ValueError("Unknown Bath draw")
            return titles.index(key)

        idx = [[column(t, c) for t in BATH] for c in bath.SITES]
        result = np.full((10, 2, 2, 9), np.nan)
        for row in it:
            if all(x is None for x in row):
                continue
            person, visit = row[:2]
            result[person - 1, bath.VISITS.index(visit)] = np.asarray(row, object)[
                idx
            ].astype(float)
    finally:
        book.close()
    result *= d.GLUCOSE
    d.validate(result)
    if not np.array_equal(result[..., ::2], panel):
        raise ValueError("Nested Bath samples changed")
    return result


def humet_draws(folder):
    sample = hu.read_file(folder, "sample")
    stamps = {
        r.timepoint: (r.day, (r.timepoint_time - 8) * 60)
        for r in sample[sample.Plasma].itertuples()
    }
    if [stamps[i] for i in range(21, 28)] != [(3, t) for t in HUMET]:
        raise ValueError("HuMet draw times changed")
    g = hu.load(folder)[:, 20:27, 0]
    d.validate(g)
    return g


def panels(folder, humet):
    if any(
        p.resolve().is_relative_to(OUTPUT.resolve().parents[2]) for p in (folder, humet)
    ):
        raise ValueError("Individual data must stay outside this checkout")
    usa, below = d.external(folder)
    study = {"sugar": (usa[..., 0], s.CLOCK), "humet": (humet_draws(humet), HUMET)}
    visits = bath_draws(folder)
    for v, name in enumerate(("rest", "exercise")):
        for k, label in enumerate(bath.SITES):
            study[name + label] = (
                visits[:, v, k] if v == 0 else visits[bath.COMPLETE, v, k],
                BATH,
            )
    return study, below


def summary(m):
    return {
        "quartiles": np.quantile(m, [0.25, 0.5, 0.75]),
        "mean": m.mean(),
        "at20": (m >= 20).sum(),
    }


def error(estimate, reference):
    diff = estimate - reference
    return {
        "mae": abs(diff).mean(),
        "bias": diff.mean(),
        "medae": np.median(abs(diff)),
        "log_mae": abs(np.log1p(estimate) - np.log1p(reference)).mean(),
        "over20": (estimate >= 20).sum(),
        "missed": ((estimate < 20) & (reference >= 20)).sum(),
        "extra": ((estimate >= 20) & (reference < 20)).sum(),
    }


def interval(low, high, reference):
    outside = np.maximum(low - reference, 0) + np.maximum(reference - high, 0)
    width = high - low
    return {
        "inside": (outside == 0).sum(),
        "coverage": (outside == 0).mean(),
        "width": width.mean(),
        "score": (width + 20 * outside).mean(),
        "below": (reference < low).sum(),
        "above": (reference > high).sum(),
    }


def paired(current, base, reference):
    target = np.log1p(reference)
    ae = abs(np.log1p(current) - target)
    before = abs(np.log1p(base) - target)
    diff = ae - before
    n = len(diff)
    omit = (diff.sum() - diff) / (n - 1)
    rng = np.random.default_rng(SEED)
    means = diff[rng.integers(n, size=(10000, n))].mean(1)
    return {
        "n": n,
        "mae": ae.mean(),
        "base": before.mean(),
        "change": diff.mean(),
        "better": (diff < -1e-12).sum(),
        "tie": (abs(diff) <= 1e-12).sum(),
        "worse": (diff > 1e-12).sum(),
        "omit": [omit.min(), omit.max()],
        "interval": np.quantile(means, [0.025, 0.975]),
    }


def bounds(g, fine, times):
    lo = np.max(abs(np.diff(g, axis=1)), axis=1) / 30
    min_all = np.max(abs(np.diff(fine, axis=1)) / np.diff(times), axis=1)
    dense = s.mass(fine, times)
    results = {}
    for name, speed in (
        ("two", np.full(len(g), 2.0)),
        ("three", np.full(len(g), 3.0)),
        ("minimal", lo),
        ("flex", np.maximum(lo, 3.0)),
    ):
        ok = speed + 1e-12 >= lo
        counts = {"incompatible": (~ok).sum(), "n": ok.sum()}
        results[name] = counts
        if not ok.any():
            continue
        lower, upper = s.envelope(g[ok], speed[ok]).T
        inside = (lower <= dense[ok] + 1e-9) & (upper >= dense[ok] - 1e-9)
        both = min_all[ok] <= speed[ok] + 1e-12
        if np.any(both & ~inside):
            raise ArithmeticError("Feasible curve outside envelope")
        counts.update(
            medians=[np.median(lower), np.median(upper)],
            fixed=(lower >= 20).sum(),
            possible=(upper >= 20).sum(),
            central=np.median(s.mass(g[ok])),
        )
        if len(times) > 5:
            counts.update(finer_compatible=both.sum(), finer_mass_inside=inside.sum())
    return results


def needed(base, zero):
    """Root of an ordered aggregate. The median profile can switch as trace changes."""
    f = 120 * 20 / np.median(base)
    changes = (base - zero) / 0.03
    if np.min(changes) <= 0:
        raise ValueError("Need positive trace response")
    high = 100.0
    low = 0.0
    if np.median(zero) > 20 or np.median(zero + high * changes) < 20:
        trace = None
    else:
        for _ in range(60):
            mid = (low + high) / 2
            if np.median(zero + mid * changes) < 20:
                low = mid
            else:
                high = mid
        trace = high
    return {
        "filtration": f,
        "inFlow": 55 <= f <= 180,
        "trace": trace,
        "inTrace": trace is not None and trace <= 0.12,
    }


def scale(g, fine, times):
    stats = {"n": len(g)}
    if len(g) < 5:
        return stats
    m = {k: s.mass(g, **cfg) for k, cfg in SETTINGS.items()}
    stats.update(
        above190=(g.max(1) > 190).sum(),
        settings={k: summary(v) for k, v in m.items()},
        for20=needed(m["main"], m["zero"]),
        bounds=bounds(g, fine, times),
    )
    return stats


def cohort(fine, times, models):
    g = fine[:, [times.index(t) for t in s.CLOCK]]
    subset = (g[:, 0] < 100) & (g[:, -1] < 140)
    m5 = s.mass(g)
    dense = s.mass(fine, times)
    result = {
        "times": times,
        "all": scale(g, fine, times),
        "restricted": scale(g[subset], fine[subset], times),
        "masks": {},
    }
    if len(times) > 5:
        result["dense"] = {
            "reference": summary(dense),
            "above190": (fine.max(1) > 190).sum(),
            "five": error(m5, dense),
        }
    if models is None:
        return result
    preds = {}
    for key, model in models.items():
        visible = g[:, model.shown]
        paths, mg = model.predict(visible)
        _, check = model.predict(visible, 15)
        preds[key] = mg
        hidden = model.hidden
        blood = {}
        for k, v in paths.items():
            err = v[:, hidden] - g[:, hidden]
            blood[k] = {
                "mae": abs(err).mean(1).mean(),
                "bias": err.mean(),
                "by_time": abs(err).mean(0),
                "peak_under": ((v.max(1) <= 190) & (g.max(1) > 190)).sum(),
                "peak_over": ((v.max(1) > 190) & (g.max(1) <= 190)).sum(),
            }
        obj = {
            "blood": blood,
            "mg": {k: error(mg[k], m5) for k in METHODS},
            "band": interval(mg["low"], mg["high"], m5),
            "band15": interval(check["low"], check["high"], m5),
            "quadrature": {
                k: abs(check[k] - mg[k]).mean()
                for k in ("average", "low", "median", "high")
            },
            "mg15": {k: error(check[k], m5) for k in ("median", "average")},
        }
        if len(times) > 5:
            obj["dense"] = {k: error(mg[k], dense) for k in METHODS}
        result["masks"][key] = obj
    comparisons = {
        "t60_vs_ends": (("t60", "line"), ("ends", "line")),
        "ridge60_vs_ends": (("t60", "ridge"), ("ends", "ridge")),
        "60_vs_learned_ends": (("t60", "line"), ("ends", "ridge")),
    }
    for k in models:
        comparisons[k + "_vs_line"] = ((k, "ridge"), (k, "line"))
        comparisons[k + "_vs_template"] = ((k, "ridge"), (k, "template"))
        comparisons[k + "_median_vs_ridge"] = ((k, "median"), (k, "ridge"))
    result["paired"] = {
        k: paired(preds[a][b], preds[c][dd], m5)
        for k, ((a, b), (c, dd)) in comparisons.items()
    }
    return result


def analyze(folder, humet):
    if hashlib.sha256(fit.OUTPUT.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Expected the frozen Norwegian fits")
    models = fit.read()
    data, below = panels(folder, humet)
    out = {key: cohort(g, times, models) for key, (g, times) in data.items()}
    usa = data["sugar"][0]
    for name, mask in (("below60", below), ("from60", ~below)):
        out[name] = cohort(usa[mask], s.CLOCK, models)
    out["training"] = cohort(d.development(folder)[0][..., 0], s.CLOCK, None)
    sites = {}
    for label in ("rest", "exercise"):
        v, a = [data[label + c][0] for c in ("V", "A")]

        def gap(x, y):
            diff = x - y
            return {
                "n": len(x),
                "mean": diff.mean(),
                "mae": abs(diff).mean(),
                "median": np.median(diff),
                "positive": (diff > 0).sum(),
            }

        sites[label] = {
            "five": gap(s.mass(a[:, ::2]), s.mass(v[:, ::2])),
            "dense": gap(s.mass(a, BATH), s.mass(v, BATH)),
        }
    return {
        "plan": fit.PLAN,
        "freeze": FREEZE,
        "digest": DIGEST,
        "seed": SEED,
        "units": "plasma mg/dL, simulated mass mg, natural log(1 + mg)",
        "source": [d.TRAIN, d.TEST, bath.SOURCE, hu.RELEASE],
        "primary": out["sugar"]["paired"]["t60_vs_ends"],
        "cohorts": out,
        "site_gap": sites,
    }


def serial(data):
    def rounded(v):
        if isinstance(v, dict):
            return {k: rounded(y) for k, y in v.items()}
        if isinstance(v, list):
            return [rounded(y) for y in v]
        if isinstance(v, float):
            return round(v, 7)
        return v

    return (
        json.dumps(
            rounded(fit.numerical(data)), allow_nan=False, ensure_ascii=True, indent=2
        )
        + "\n"
    ).encode()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("humet", type=Path)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = p.parse_args()
    obj = analyze(args.folder, args.humet)
    raw = serial(obj)
    if args.write:
        OUTPUT.write_bytes(raw)
    elif raw != OUTPUT.read_bytes():
        raise RuntimeError("Score mismatch")
    print(obj["primary"])
    print(hashlib.sha256(raw).hexdigest())
