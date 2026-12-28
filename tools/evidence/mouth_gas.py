"""Fit, test and export aggregate respiratory exchange models.

Usage in GAS_EXCHANGE.md. Only the development collection estimates the
coefficients. The transfer release is evaluated once with the fit fixed.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import numpy as np

if __package__:
    from .gas_source import RELEASES, read, reduce_files
else:
    from gas_source import RELEASES, read, reduce_files

HERE = Path(__file__).resolve().parent
OUT = HERE / "mouth_gas_results.json"
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_gas_data.js"
DRY = (760 - 47) / 760 * 273.15 / 310.15
PLAN = "289e495b006aa425600cd4202635f090133b869d"
TRIALS = {"main": {}, "offset30": {"offset": 30}, "equal": {"equal": True}, "expired": {"expired": True}}
RULES = ("fixed", "ratio", "lag", "carry", "prior_c", "forecast")


def weights(d):
    """A vote per code, divided equally over its files then over their pairs."""
    if len(d) == 0:
        raise ValueError("No eligible pairs")
    codes, group = np.unique(d["code"], return_inverse=True)
    _, first, source, counts = np.unique(
        d["file"], return_index=True, return_inverse=True, return_counts=True
    )
    if not np.all(group[first][source] == group):
        raise ValueError("Inconsistent grouping")
    nfiles = np.bincount(group[first])
    return 1 / (len(codes) * nfiles[group] * counts[source])


def solve(x, y, w):
    """Exact nonnegative least-squares candidate set for one or two inputs."""
    x, y, w = map(lambda v: np.asarray(v, dtype=float), (x, y, w))
    if (
        x.ndim != 2
        or x.shape[1] not in (1, 2)
        or y.shape != (x.shape[0],)
        or w.shape != y.shape
        or not len(y)
        or not np.isfinite(x).all()
        or not np.isfinite(y).all()
        or not np.all(np.isfinite(w) & (w > 0))
    ):
        raise ValueError("Expect one or two columns and finite, positively weighted responses")
    design = x * np.sqrt(w[:, None])
    b = y * np.sqrt(w)
    p = x.shape[1]
    candidates = [np.zeros(p)]
    for j, v in enumerate(design.T):
        if v @ v > 0:
            candidates.append(np.eye(p)[j] * max(0, (v @ b) / (v @ v)))
    result = np.linalg.lstsq(design, b, rcond=None)[0]
    if np.all(result >= 0):
        candidates.append(result)
    return min(candidates, key=lambda a: float(np.sum((design @ a - b) ** 2)))


def fit(d):
    w = weights(d)

    def coefficients(*names):
        return solve(np.stack([d[k] for k in names], axis=1), d["c"], w).tolist()

    return {
        "ratio": coefficients("u")[0],
        "lag": coefficients("u", "u0"),
        "prior_c": coefficients("c0")[0],
        "forecast": coefficients("u0", "c0"),
    }


def predict(params, u0, c0, u):
    b, c = params["lag"]
    e, f = params["forecast"]
    return {
        "fixed": 0.85 * u,
        "ratio": params["ratio"] * u,
        "lag": b * u + c * u0,
        "carry": c0,
        "prior_c": params["prior_c"] * c0,
        "forecast": e * u0 + f * c0,
    }


def held_out(d, extra=None):
    """Never refit on the transfer release, even to center/normalize it."""
    memory = {k: np.empty(len(d)) for k in RULES}
    for code in np.unique(d["code"]):
        mask = d["code"] == code
        model = fit(d[~mask])
        out = predict(model, d["u0"][mask], d["c0"][mask], d["u"][mask])
        for k in RULES:
            memory[k][mask] = out[k]
    model = fit(d)
    second = None if extra is None else predict(model, extra["u0"], extra["c0"], extra["u"])
    return model, memory, second


def metrics(err, w):
    return {"mae": w @ np.abs(err), "bias": w @ err, "rmse": np.sqrt(w @ (err**2))}


def paired(d, errs, w, new, base):
    diff = np.abs(errs[new]) - np.abs(errs[base])
    group, ids = np.unique(d["code"], return_inverse=True)
    n = len(group)
    per_code = np.bincount(ids, weights=diff * w) * n
    deleted = (per_code.sum() - per_code) / (n - 1)
    boot = np.random.default_rng(20873).choice(per_code, size=(10_000, n), replace=True).mean(axis=1)
    return {
        "mean": np.mean(per_code),
        "improved": int((per_code < 0).sum()),
        "ties": int((per_code == 0).sum()),
        "omit_one": [deleted.min(), deleted.max()],
        "resampled95": np.percentile(boot, [2.5, 97.5]).tolist(),
    }


def evaluate(d, pred, all_rules=True):
    out = {"pairs": len(d), "files": len(np.unique(d["file"])), "codes": len(np.unique(d["code"]))}
    if out["codes"] < 5:
        return {**out, "suppressed": True}
    w = weights(d)
    errs = {k: q - d["c"] for k, q in pred.items() if all_rules or k in ("ratio", "lag")}
    out["errors"] = {k: metrics(e, w) for k, e in errs.items()}
    out["lag_minus_ratio"] = paired(d, errs, w, "lag", "ratio")
    if all_rules:
        out["forecast_minus_carry"] = paired(d, errs, w, "forecast", "carry")
    return out


def balance(ve, u, c):
    dry = 1000 * DRY * ve
    inspired = dry + u - c
    o2 = (0.2093 * inspired - u) / dry * 100
    co2 = (0.0004 * inspired + c) / dry * 100
    valid = (o2 > 0) & (co2 > 0) & (o2 + co2 < 100) & (inspired > 0)
    return valid, o2, co2


def audit_expired(d, pred):
    result = {}
    for key, c in (("observed_c", d["c"]), ("lag_c", pred["lag"])):
        ok, o2, co2 = balance(d["ve"], d["u"], c)
        keep = d[ok]
        report = {"invalid": int((~ok).sum()), "pairs": len(keep), "codes": len(np.unique(keep["code"]))}
        if report["codes"] >= 5:
            w = weights(keep)
            for name, gas in (("o2", o2), ("co2", co2)):
                report[name] = metrics(gas[ok] - keep[name], w)
        result[key] = report
    return result


def report(d, pred, counts, trial):
    out = {"counts": counts}
    if trial == "expired":
        out["fractions_pp"] = audit_expired(d, pred)
    else:
        out["all"] = evaluate(d, pred)
        if trial == "main":
            rise = d["u"] >= 1.2 * d["u0"]
            fall = d["u"] <= 0.8 * d["u0"]
            for label, mask in (("rise", rise), ("fall", fall), ("middle", ~(rise | fall))):
                out[label] = evaluate(d[mask], {k: q[mask] for k, q in pred.items()}, False)
    return out


def display_bands(d):
    """Post hoc UI context. No clipping, refit or decision on transfer performance.

    Weighted empirical percentiles on measured development fractions and flows.
    Endpoints describe single columns, not a joint range or clinical interval.
    """
    w = weights(d)
    if len(np.unique(d["code"])) < 5:
        raise ValueError("Need at least five codes for aggregate display")
    bounds = {}
    for field in ("u", "c", "ve", "o2", "co2"):
        a = d[field]
        if not np.isfinite(a).all() or (a <= 0).any():
            raise ValueError("Expected positive measured values")
        order = np.argsort(a, kind="stable")
        cumulative = np.cumsum(w[order])
        index = np.searchsorted(cumulative, [0.01, 0.99])
        bounds[field] = [round(float(x), 2) for x in a[order[index]]]
    return bounds


def analyze(panels):
    result = {"plan": PLAN, "source": RELEASES, "dry_fraction": DRY}
    for trial in TRIALS:
        d, counts = panels["lateral"][trial]
        extra, extra_counts = panels["walk"][trial]
        model, pred, transfer = held_out(d, extra)
        result[trial] = {
            "parameters": model,
            "held_out": report(d, pred, counts, trial),
            "transfer": report(extra, transfer, extra_counts, trial),
        }
    main = result["main"]

    def improved(part):
        row = main[part]["all"]
        x = row["lag_minus_ratio"]
        return x["mean"] < 0 and 2 * x["improved"] > row["codes"]

    main["use_lag"] = all(map(improved, ("held_out", "transfer")))
    result["display_bands"] = display_bands(panels["lateral"]["expired"][0])
    return result


def rounded(item):
    if isinstance(item, dict):
        return {k: rounded(v) for k, v in item.items()}
    if isinstance(item, list):
        return list(map(rounded, item))
    if isinstance(item, (float, np.floating)):
        return round(float(item), 9)
    return item


def browser_data(results):
    base = results["main"]
    data = {"parameters": base["parameters"], "useLag": base["use_lag"]}
    data["bands"] = results["display_bands"]
    for view in ("held_out", "transfer"):
        summary = base[view]["all"]
        data[view] = {
            "codes": summary["codes"],
            "pairs": summary["pairs"],
            "mae": {k: q["mae"] for k, q in summary["errors"].items()},
            "lagImproved": summary["lag_minus_ratio"]["improved"],
            "forecastImproved": summary["forecast_minus_carry"]["improved"],
        }
    return (
        "// Generated by tools/evidence/mouth_gas.py. Aggregate coefficients and errors.\n"
        "// Biancardi et al. and Torres et al., REDATA (2025), CC BY 4.0. See GAS_EXCHANGE.md.\n"
        "globalThis.HWMStudio.GasData = Object.freeze("
        + json.dumps(data, allow_nan=False, separators=(",", ":"))
        + ");\n"
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path, help="Contains lateral.json and walk.json from REDATA")
    group = cli.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = cli.parse_args()
    panels = {}
    for key in RELEASES:
        files = read(args.directory / (key + ".json"), key)
        panels[key] = {k: reduce_files(files, **opts) for k, opts in TRIALS.items()}
        del files
    result = rounded(analyze(panels))
    for path, content in (
        (OUT, json.dumps(result, indent=2, allow_nan=False) + "\n"),
        (ASSET, browser_data(result)),
    ):
        if args.write:
            path.write_text(content, encoding="utf8")
        elif path.read_text(encoding="utf8") != content:
            raise SystemExit("Check " + path.name)
    print(browser_data(result))


if __name__ == "__main__":
    main()
