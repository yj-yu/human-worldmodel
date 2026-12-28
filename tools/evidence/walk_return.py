"""Fit one-minute returns to measured anchors and freeze the transfer.

See WALK_RETURN_PROTOCOL.md. Only aggregate estimates leave memory.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import walk_return_data as data, walk_return_bound as shape
else:
    import walk_return_data as data
    import walk_return_bound as shape

HERE = Path(__file__).resolve().parent
OUT = HERE / "walk_return_results.json"
PLAN = "ee8c2ed7b5fc303b0b00ac0525b204b1f43b2ccd"
SEED = 260120
NBOOT = 2000
SCALES = np.array([10.0, 2.0])
DISPLAY = np.array([5.0, 1.5])
DECAY = np.array([126.0, 72.0])
RISE = np.array([39.0, 45.0])
MODELS = ("persist", "reset", "half", "fixed", "shared", "separate")


def weights(groups, n=None, rng=None):
    """One vote per code, split among its eligible bouts. Resample whole codes."""
    _, inverse, count = np.unique(groups, return_inverse=True, return_counts=True)
    m = len(count)
    if not m:
        raise ValueError("No eligible codes")
    if n is None:
        return 1 / (m * count[inverse])
    draws = rng.integers(0, m, (n, m))
    freq = np.zeros((n, m), dtype=int)
    np.add.at(freq, (np.arange(n)[:, None], draws), 1)
    return freq[:, inverse] / (m * count[inverse])


def quantile(x, w, q=0.5):
    """Lower weighted quantile, supporting a leading bootstrap dimension."""
    order = np.argsort(x, kind="stable")
    total = np.cumsum(w[..., order], axis=-1)
    if np.any(total[..., -1] <= 0):
        raise ValueError("Missing positive weight")
    reached = total >= q * total[..., [-1]] - np.finfo(float).eps * total[..., [-1]] * 8
    return x[order[np.argmax(reached, axis=-1)]]


def fit(x, w):
    """Constrained L1 fit to first-window retention on positive excursions."""
    base, end, target = x[:, 0], x[:, 1], x[:, 2]
    d = end - base
    ratio = np.divide(target - base, d, out=np.zeros_like(d), where=d > 0)
    slope = w[..., None] * np.maximum(0, d) / SCALES
    per_signal = np.stack([quantile(ratio[:, i], slope[..., i]) for i in range(2)], axis=-1)
    shared = quantile(ratio.ravel(), slope.reshape((*slope.shape[:-2], -1)))
    return {
        "separate": np.clip(per_signal, 0, 1),
        "shared": np.repeat(np.clip(shared, 0, 1)[..., None], 2, axis=-1),
    }


def fractions(rate, center):
    """Analytic mean over 30 s centred on the requested elapsed time."""
    if center not in data.CENTERS:
        raise ValueError("Unsupported recovery window")
    if center == 60:
        return rate
    return rate * shape.inverse(rate) ** ((center - 60) // 30)


def predict(anchors, center, params):
    """No target is accepted at inference. Keep the rising branch unchanged."""
    if anchors.ndim != 3 or anchors.shape[1:] != (2, 2):
        raise ValueError("Need only reference and end anchors for two signals")
    b, e = anchors[:, 0], anchors[:, 1]
    diff = e - b
    rise = fractions(shape.average(np.exp(-30 / RISE)), center)
    out = {"persist": e, "reset": b, "half": 0.5 * (b + e)}
    for key, r in {"fixed": shape.average(np.exp(-30 / DECAY)), **params}.items():
        portion = fractions(r, center)[..., None, :]
        out[key] = b + diff * np.where(diff > 0, portion, rise)
    return out


def blocked(first, target, center):
    """Hold every recording of a participant together, even at a later target."""
    x, groups, _ = first
    obs, held, _ = target
    out = {k: np.full_like(obs[:, 2], np.nan) for k in MODELS}
    for key in np.unique(held):
        train = groups != key
        test = held == key
        model = fit(x[train], weights(groups[train]))
        for name, p in predict(obs[test, :2], center, model).items():
            out[name][test] = p
    return out


def report(target, pred):
    x, g, counts = target
    w = weights(g)
    result = {
        **counts,
        "nonpositive_end_share": w @ (x[:, 1] <= x[:, 0]),
        "observed": np.einsum("i,ijk->jk", w, x),
    }
    errors = {k: pred[k] - x[:, 2] for k in MODELS}
    result["mae"] = {k: w @ np.abs(v) for k, v in errors.items()}
    result["bias"] = {k: w @ v for k, v in errors.items()}
    return result


def bootstrap(first, targets):
    """Independently resample both sets of participant codes with a refit."""
    x, train, _ = first
    rng = np.random.default_rng(SEED)
    params = fit(x, weights(train, NBOOT, rng))
    out = {}
    for center, (y, test, _) in targets.items():
        w = weights(test, NBOOT, rng)
        pred = predict(y[:, :2], center, params)
        loss = np.abs(pred["separate"] - y[:, 2])
        rows = {}
        for key in ("fixed", "shared"):
            diff = loss - np.abs(pred[key] - y[:, 2])
            boot = np.einsum("bn,bnc->bc", w, diff)
            rows[key] = np.quantile(boot, [0.025, 0.975], axis=0)
        out[str(center)] = rows
    return out


def compatibility(bouts):
    paired = [b for b in bouts if len(b.means) >= 4]
    x = np.stack([b.means[:4] for b in paired], axis=0)
    groups = np.array([b.code for b in paired])
    w = weights(groups)
    limits = shape.bounds(*(x[:, j] for j in range(4)))
    if any(
        (limits[a] + 1e-8 < limits[b]).any() for a, b in (("single", "mixture"), ("mixture", "movable"))
    ):
        raise ValueError("Nesting of admissible models failed")
    panel = {"codes": len(np.unique(groups)), "bouts": len(groups)}
    for name, vec in limits.items():
        panel[name] = {
            "median": [quantile(col, w) for col in vec.T],
            "p90": [quantile(col, w, 0.9) for col in vec.T],
            "over_share": w @ (vec > DISPLAY + 1e-9),
        }
    return panel


def clean(obj):
    if isinstance(obj, np.ndarray):
        return clean(obj.tolist())
    if isinstance(obj, dict):
        return {k: clean(v) for k, v in obj.items()}
    if isinstance(obj, (tuple, list)):
        return [clean(x) for x in obj]
    if isinstance(obj, (float, np.floating)):
        if not np.isfinite(obj):
            raise ValueError("Non-finite result")
        return round(float(obj), 8)
    return obj


def seconds(retentions):
    return [None if z == 1 else 0.0 if z == 0 else -30 / np.log(z) for z in shape.inverse(retentions)]


def analyze(folder):
    sets = {}
    counts = {}
    for name in ("lateral", "walk"):
        sets[name], counts[name] = data.read(folder / (name + ".json"), name)
    first = data.cohort(sets["lateral"])
    params = fit(first[0], weights(first[1]))
    targets = {t: data.cohort(sets["walk"], t) for t in data.CENTERS}
    internal = {}
    independent = {}
    for center, target in targets.items():
        develop = data.cohort(sets["lateral"], center)
        internal[str(center)] = report(develop, blocked(first, develop, center))
        independent[str(center)] = report(target, predict(target[0][:, :2], center, params))
    checks = {}
    for name, kwargs in (("equal", {"equal": True}), ("cadence", {"cadence": True})):
        sub = data.cohort(sets["walk"], **kwargs)
        checks[name] = report(sub, predict(sub[0][:, :2], 60, params))
    ci = bootstrap(first, targets)
    mae = independent["60"]["mae"]
    passes = bool(
        np.all(ci["60"]["fixed"][1] < 0)
        and all(np.all(mae["separate"] < mae[alt]) for alt in ("half", "reset", "persist"))
    )
    return clean(
        {
            "plan": PLAN,
            "sources": data.RELEASES,
            "flow": counts,
            "channels": data.SIGNALS,
            "units": ["bpm", "mL/kg/min"],
            "shared_scales": SCALES,
            "comparison_scales": DISPLAY,
            "rise_seconds": RISE,
            "decay_seconds": DECAY,
            "retention": {**params, "fixed": shape.average(np.exp(-30 / DECAY))},
            "fit_seconds": {k: seconds(v) for k, v in params.items()},
            "held_out": internal,
            "transfer": independent,
            "sensitivity": checks,
            "bootstrap": {"n": NBOOT, "seed": SEED, "separate_minus": ci},
            "limits": {k: compatibility(v) for k, v in sets.items()},
            "promising": passes,
        }
    )


ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_walk_return_data.js"


def for_browser(result):
    """Export fitted time constants, transfer errors and uncertainty only."""
    compact = {key: result[key] for key in ("fit_seconds", "rise_seconds", "decay_seconds", "promising")}
    compact["scores"] = {
        name: {t: {k: r[k] for k in ("bouts", "codes", "mae")} for t, r in entries.items()}
        for name, entries in (("transfer", result["transfer"]), ("held_out", result["held_out"]))
    }
    compact["intervals"] = result["bootstrap"]["separate_minus"]["60"]["fixed"]
    compact["limits"] = result["limits"]["walk"]
    return (
        "/* CC BY 4.0 aggregate fits. See tools/evidence/WALK_RETURN.md. */\n"
        "globalThis.HWMStudio.WalkReturnData = "
        + json.dumps(compact, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Folder containing lateral.json and walk.json")
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--check", action="store_true")
    action.add_argument("--write", action="store_true")
    args = parser.parse_args()
    result = analyze(args.directory)
    text = json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    if args.write:
        OUT.write_text(text, encoding="utf8")
        ASSET.write_text(for_browser(result), encoding="utf8")
    elif OUT.read_text(encoding="utf8") != text or ASSET.read_text(encoding="utf8") != for_browser(result):
        raise SystemExit("Aggregate recovery results changed")
    print(f"{OUT.name} checked. Transfer screen passed = {result['promising']}")


if __name__ == "__main__":
    main()
