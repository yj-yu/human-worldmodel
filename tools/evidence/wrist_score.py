"""Evaluate the frozen wrist forecast without supplying future sensor targets."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import wrist_model as m
else:
    import wrist_model as m
d = m.d
HERE = Path(__file__).resolve().parent
SOURCE = "4bdd2c863fc50e2f1e5e66ae30c2607a8fb9e700"
SEED = 122112
DRAWS = 10000
POLICIES = {
    "skin": {},
    "masked": {"skin": "off"},
    "temperature": {"skin": "temp"},
    "eda": {"skin": "eda"},
    "early": {"skin": "early"},
    "late": {"skin": "late"},
    "recent": {"gap": False},
    "recent_mask": {"gap": False, "skin": "off"},
    "refit": {"skin": "off"},
}
ACTIVE = {
    "both": {"glucose": True, "gap": False, "diary": True},
    "food": {"glucose": True, "gap": False, "diary": True, "skin": "off"},
    "skin": {"glucose": True, "gap": False},
    "neither": {"glucose": True, "gap": False, "skin": "off"},
}


def paired(change):
    if change.ndim != 1 or not np.isfinite(change).all() or len(change) == 0:
        raise ValueError("Paired change")
    rng = np.random.default_rng(SEED)
    n = len(change)
    result = {
        "difference": float(change.mean()),
        "better": int((change < 0).sum()),
        "ties": int((change == 0).sum()),
        "n": n,
    }
    if n >= 5:
        draws = change[rng.integers(0, n, (DRAWS, n))].mean(axis=1)
        result["fixed_95"] = np.quantile(draws, [0.025, 0.975]).tolist()
        jack = (change.sum() - change) / (n - 1)
        result["omit_one"] = [float(jack.min()), float(jack.max())]
    return result


def average(person, session, values):
    """Within person weight each available recording equally."""
    out = []
    for pid in np.unique(person):
        mask = person == pid
        visits = [
            values[mask & (session == v)].mean(axis=0) for v in np.unique(session[mask])
        ]
        out.append(np.mean(visits, axis=0))
    return np.asarray(out)


def predictions(data, root, meta, study, policies):
    if study not in ("duke", "exam"):
        raise ValueError("Unknown study")
    out = {k: np.full((len(data), d.FUTURE, 4), np.nan) for k in policies}
    bound = {k: np.zeros(arr.shape, dtype=bool) for k, arr in out.items()}
    visited = np.zeros(len(data), dtype=int)
    for fold in range(m.FOLDS) if study == "duke" else [m.FOLDS]:
        ok = (
            ~m.training_pool(data.person, fold)
            if study == "duke"
            else np.ones(len(data), dtype=bool)
        )
        sub = data.take(ok)
        visited[ok] += 1
        for control in (True, False):
            fit = m.load_fit(root, fold, control, meta)
            for key, policy in policies.items():
                if control != (key == "refit"):
                    continue
                out[key][ok], bound[key][ok] = m.predict(sub, fit, **policy)
    if not (visited == 1).all() or not all(
        np.isfinite(arr).all() for arr in out.values()
    ):
        raise ValueError("Incomplete held-person forecasts")
    return out, bound


def one(data, mask, steps, forecasts, bound, active=False):
    if not mask.any():
        return None
    where = data.take(mask)
    channels = [0, 1, 2, 3] if active else [1, 2, 3]

    def group(values):
        return average(where.person, where.session, values)

    truth = where.state[:, d.PAST + steps - 1, channels]
    pred = {key: arr[mask, steps - 1][:, channels] for key, arr in forecasts.items()}
    held = where.state[:, d.PAST - 1, channels].astype(float)
    if active:
        pred["last"] = held
        pairs = [
            ("both", "food"),
            ("skin", "neither"),
            ("both", "skin"),
            ("food", "neither"),
            ("both", "last"),
        ]
    else:
        pred["last_recent"] = held.copy()
        held[:, 0] = where.state[:, d.PAST - 7, 1]
        pred["last"] = held
        pairs = [
            (key, "masked")
            for key in ("skin", "temperature", "eda", "early", "late", "refit")
        ]
        pairs += [
            ("skin", "last"),
            ("skin", "refit"),
            ("recent", "recent_mask"),
            ("recent", "last_recent"),
            ("skin", "early"),
            ("skin", "late"),
        ]
    errors = {k: group(np.abs(y - truth)) for k, y in pred.items()}
    report = {
        "signals": [d.NAMES[k] for k in channels],
        "n": len(np.unique(where.person)),
        "sessions": len(np.unique(where.session)),
        "origins": len(where),
        "observed": group(truth).mean(0).tolist(),
        "predicted": {k: group(v).mean(0).tolist() for k, v in pred.items()},
        "mae": {k: v.mean(0).tolist() for k, v in errors.items()},
        "projected": {
            k: v[mask, steps - 1][:, channels].sum(0).tolist() for k, v in bound.items()
        },
        "contrasts": {},
    }
    for a, b in pairs:
        change = errors[a][:, 0] - errors[b][:, 0]
        report["contrasts"][a + "-" + b] = {
            **paired(change),
            "forecast_displacement": float(
                group(np.abs(pred[a][:, 0] - pred[b][:, 0])).mean()
            ),
        }
    return report


def score(root, study, meta):
    data = d.load(root, study)
    if study == "duke" and not np.array_equal(
        np.unique(data.person), np.unique(d.load(root, "fit").person)
    ):
        raise ValueError("Keep the original group assignment")
    quality = json.loads((root / (study + "_quality.json")).read_text())
    forecasts, bound = predictions(data, root, meta, study, POLICIES)
    result = {
        "quality": quality,
        "pulse": {
            str(h * 5): one(data, data.score_mask(h), h, forecasts, bound)
            for h in (3, 6, 12)
        },
    }
    if study == "duke":
        forecasts, bound = predictions(data, root, meta, study, ACTIVE)
        meal = (data.logs[:, d.PAST : d.PAST + 3, 0] > 0).any(1)
        for key, mask in [("joint", np.ones(len(data), dtype=bool)), ("meal", meal)]:
            result[key] = {
                str(h * 5): one(
                    data, mask & data.score_mask(h, True), h, forecasts, bound, True
                )
                for h in (3, 6, 12)
            }
    return result


def rounded(o):
    if isinstance(o, float):
        return round(o, 8)
    if isinstance(o, dict):
        return {k: rounded(v) for k, v in o.items()}
    if isinstance(o, list):
        return [rounded(x) for x in o]
    return o


def evaluate(root):
    meta = json.loads((HERE / "wrist_fits.json").read_bytes())
    result = {
        "protocol": d.PROTOCOL,
        "training": SOURCE,
        "weights": m.digest(meta),
        "seed": SEED,
        "draws": DRAWS,
    }
    for study in ["duke", "exam"]:
        result[study] = score(root, study, meta)
    return rounded(result)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("root", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    result = evaluate(d.files.outside(args.root))
    target = HERE / "wrist_results.json"
    if args.check:
        if result != json.loads(target.read_text()):
            raise ValueError("Results changed")
    else:
        target.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    print(result["exam"]["pulse"]["15"]["contrasts"]["skin-masked"])


if __name__ == "__main__":
    main()
