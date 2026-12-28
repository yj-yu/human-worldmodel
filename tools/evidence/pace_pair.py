"""Reproduce the aggregate pulse and gait contrasts in PACE_PAIR_PROTOCOL.md.

Only the five verified public files are used. Preserve local subject codes
only long enough to screen and align bouts within the same publication.
"""

from __future__ import annotations

import argparse
import io
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
RESULT = HERE / "pace_pair_results.json"
GROUPS = {"young": (21, 40), "middle": (41, 60), "older": (61, 80)}
SPEEDS = [1.0, 1.5, 2.0, 3.0, 3.5]
CANDIDATES = ("zero", "constant", "default", "adjusted", "level", "base", "augmented")
FEATURES = ["age_years", "rest_bpm", "mean_low_residual_bpm", "change_low_residual_bpm"]


def pulse_codes(frame, older):
    """Check the entire source before selecting rows, especially in the older file."""
    import numpy as np
    import pandas as pd

    fields = ["Age_years", "HeightCMAvg", "WeightKGAvg", "RestHR_bpm"]
    speed = "TreadmillSpeed_MPH"
    if frame.ID.isna().any():
        raise ValueError("Missing participant code")
    identity = frame.groupby("ID")[fields]
    stable = (identity.nunique(dropna=False) == 1).all(axis=1)
    complete = identity.first().notna().all(axis=1)
    eligible = set(stable[stable & complete].index)
    if older:
        # Same complete half-mph sequence check as walk_response.coherent.
        ordered = frame.groupby("ID")[speed].apply(
            lambda xs: sorted(xs) == [0.5 * (j + 1) for j in range(len(xs))]
        )
        eligible &= set(ordered[ordered].index)
    valid = frame[frame.ID.isin(eligible)]
    if valid.duplicated(["ID", speed]).any():
        raise ValueError("Duplicate speed for an otherwise eligible code")
    index = valid.groupby("ID")[fields].first()
    if not index.Age_years.between(*((61, 85) if older else (21, 60))).all():
        raise ValueError("Unexpected age band")
    pulse = valid.pivot(index="ID", columns=speed, values="HR_bpm").reindex(columns=SPEEDS)
    pulse = pulse.where((pulse > 0) & np.isfinite(pulse))
    subjects = pd.concat([index[["Age_years", "RestHR_bpm"]], pulse], axis=1)
    keep = subjects.Age_years.between(21, 80) & subjects.RestHR_bpm.between(40, 105)
    return subjects[keep].reset_index(drop=True), {
        "rows": len(frame),
        "codes": int(frame.ID.nunique()),
        "consistent": len(eligible),
        "within_profile": int(keep.sum()),
        "duplicate_speed_rows": int(frame.duplicated(["ID", speed]).sum()),
    }


def inputs(directory):
    # Raw-file helpers are needed only when running this script. The
    # packaged artifact and numerical tests need no spreadsheet reader.
    import pandas as pd
    import cadence
    import walk_response as heart
    from ergometry import verify

    def get(pin):
        return io.BytesIO(verify(directory / pin[0], pin[1]))

    first, first_n = pulse_codes(pd.read_csv(get(heart.YOUNG)), False)
    second, second_n = pulse_codes(pd.read_excel(get(heart.OLDER)), True)
    heart_rows = pd.concat([first, second], ignore_index=True)
    gait = {}
    for name, (a, b) in GROUPS.items():
        d = cadence.treadmill(directory, name)
        gait[name] = d[d.age.between(a, b) & d.mph.isin(SPEEDS[2:])].copy()
    return heart_rows, gait, {"21-60": first_n, "61-85": second_n}


def solve(profiles, heights):
    import numpy as np

    js = subprocess.run(
        ["node", str(HERE / "pace_pair.cjs")],
        input=json.dumps({"profiles": profiles, "heights": heights}, allow_nan=False),
        check=True,
        capture_output=True,
        text=True,
        timeout=180,
    )
    values = json.loads(js.stdout)
    for key, shape in (("pulse", (len(profiles), 8)), ("cadence", (len(heights), 3)), ("oxygen", (3,))):
        v = np.array(values[key], dtype=float)
        if v.shape != shape or not np.isfinite(v).all():
            raise ValueError("Nonfinite clock output or unexpected dimensions")
        values[key] = v
    return values


def fit(x, y):
    import numpy as np

    n, k = x.shape
    center = x.mean(axis=0)
    scale = x.std(axis=0, ddof=0)
    if n <= k or not np.isfinite(x).all() or not np.isfinite(y).all() or (scale <= 0).any():
        raise ValueError("Insufficient or invalid training variation")
    z = (x - center) / scale
    slopes = np.linalg.solve(z.T @ z + np.eye(k) * n / 4, z.T @ (y - y.mean()))
    return {
        "n": n,
        "features": FEATURES[:k],
        "center": center.tolist(),
        "scale": scale.tolist(),
        "intercept": float(y.mean()),
        "coefficient": slopes.tolist(),
    }


def predict(model, x):
    import numpy as np

    k = len(model["coefficient"])
    z = (np.asarray(x)[:, :k] - model["center"]) / model["scale"]
    return model["intercept"] + z @ model["coefficient"]


def delta_stats(y):
    import numpy as np

    return {
        "n": len(y),
        "mean": float(np.mean(y)),
        "p10_p50_p90": np.quantile(y, [0.1, 0.5, 0.9]).tolist(),
    }


def errors(y, p):
    import numpy as np

    return {"mean": float(np.mean(p)), "bias": float(np.mean(p - y)), "mae": float(np.mean(np.abs(p - y)))}


def features(people, fixed):
    """No endpoint readings enter either feature matrix."""
    import numpy as np

    low = people[[1.0, 1.5]].to_numpy(float) - fixed[:, :2]
    return np.column_stack([people.Age_years, people.RestHR_bpm, low.mean(axis=1), low[:, 1] - low[:, 0]])


def pulse_dataset(people, fixed, name, fast):
    lo, hi = GROUPS[name]
    complete = people[[1.0, 1.5, 2.0, fast]].notna().all(axis=1)
    use = people.Age_years.between(lo, hi) & complete
    part = people[use]
    pred = fixed[use.to_numpy()]
    if len(part) < 5:
        raise ValueError("No reliable aggregate for this band")
    k = SPEEDS.index(fast)
    observed = part[[2.0, fast]].to_numpy(float)
    endpoints = pred[:, [2, k]]
    return {
        "x": features(part, pred),
        "y": observed[:, 1] - observed[:, 0],
        "default": pred[:, k] - pred[:, 2],
        "level": pred[:, k + 3] - pred[:, 5],
        "endpoints": [errors(observed[:, i], endpoints[:, i]) for i in range(2)],
    }


def candidates(train, models, frame):
    import numpy as np

    d = frame["default"]
    return {
        "zero": np.zeros_like(d),
        "constant": np.full_like(d, train["y"].mean()),
        "default": d,
        "adjusted": d + (train["y"] - train["default"]).mean(),
        "level": frame["level"],
        **{k: d + predict(model, frame["x"]) for k, model in models.items()},
    }


def interval(v, samples):
    import numpy as np

    return {"change": float(v), "bounds": np.quantile(samples, [0.025, 0.975]).tolist()}


def evaluate(people, fixed, fast, seed):
    data = {name: pulse_dataset(people, fixed, name, fast) for name in GROUPS}
    return transfer(data["young"], {k: data[k] for k in ("middle", "older")}, fast, seed)


def transfer(train, data, fast, seed):
    import numpy as np

    if tuple(data) != ("middle", "older"):
        raise ValueError("Paired bootstrap requires the two ordered age bands")
    residual = train["y"] - train["default"]
    models = {model: fit(train["x"][:, :k], residual) for model, k in (("base", 2), ("augmented", 4))}
    result = {
        "mph": [2, fast],
        "train": delta_stats(train["y"]),
        "fits": models,
        "seed": seed,
        "bootstrap": 10000,
        "shuffle": 2000,
        "shuffle_seed": seed + 2,
        "transfer": {},
    }
    rng = np.random.default_rng(seed)
    shuffle = np.random.default_rng(seed + 2)
    all_draws = []
    changes = []
    controls = [k for k in CANDIDATES if k != "augmented"]
    for name, frame in data.items():
        x, y = frame["x"], frame["y"]
        estimates = candidates(train, models, frame)
        abs_error = {k: np.abs(a - y) for k, a in estimates.items()}
        loss = np.column_stack([abs_error["augmented"] - abs_error[k] for k in controls])
        idx = rng.integers(len(y), size=(result["bootstrap"], len(y)))
        draws = loss[idx].mean(axis=1)
        all_draws.append(draws)
        changes.append(loss.mean(axis=0))
        paired = {k: interval(loss[:, j].mean(), draws[:, j]) for j, k in enumerate(controls)}
        shuffled = x.copy()
        scores = []
        for _ in range(result["shuffle"]):
            shuffled[:, 2:] = x[shuffle.permutation(len(x)), 2:]
            wrong = frame["default"] + predict(models["augmented"], shuffled)
            scores.append(float(np.abs(wrong - y).mean()))
        result["transfer"][name] = {
            "observed": delta_stats(y),
            "endpoints_default": frame["endpoints"],
            "metrics": {k: errors(y, p) for k, p in estimates.items()},
            "augmented_minus": paired,
            "shuffled_mae": float(np.mean(scores)),
            "intact_minus_shuffled": float(abs_error["augmented"].mean() - np.mean(scores)),
        }
    means = np.mean(changes, axis=0)
    draws = np.mean(all_draws, axis=0)
    result["equal_band_mae"] = {
        k: float(np.mean([v["metrics"][k]["mae"] for v in result["transfer"].values()])) for k in CANDIDATES
    }
    result["equal_band_augmented_minus"] = {
        k: interval(means[j], draws[:, j]) for j, k in enumerate(controls)
    }
    result["clears_gain_rule"] = bool(result["equal_band_augmented_minus"]["base"]["bounds"][1] < 0)
    return result


def gait_pair(table, lookup, oxygen, fast):
    import numpy as np

    lower = table[table.mph == 2.0].set_index("ID")
    higher = table[table.mph == fast].set_index("ID")
    shared = lower.index.intersection(higher.index)
    a, b = lower.loc[shared], higher.loc[shared]
    if len(shared) < 5 or not (a.height == b.height).all():
        raise ValueError("Unmatched gait pairs")
    slot = SPEEDS.index(fast) - 2
    observed = [(b.cadence - a.cadence).to_numpy(), (b.oxygen - a.oxygen).to_numpy()]
    predicted = [
        np.array([lookup[h][slot] - lookup[h][0] for h in a.height]),
        np.full(len(shared), oxygen[slot] - oxygen[0]),
    ]
    return {
        k: {"observed": delta_stats(y), "default": errors(y, p)}
        for k, y, p in zip(["cadence", "oxygen"], observed, predicted, strict=True)
    }


def run(directory):
    people, gait, screens = inputs(directory)
    profiles = people[["Age_years", "RestHR_bpm"]].to_numpy(float).tolist()
    heights = sorted({float(h) for table in gait.values() for h in table.height})
    predicted = solve(profiles, heights)
    lookup = dict(zip(heights, predicted["cadence"], strict=True))
    result = {
        "protocol": "PACE_PAIR_PROTOCOL.md",
        "window": "165–285 s of each 300 s bout",
        "bands": GROUPS,
        "pulse_screens": screens,
        "pulse": {},
        "gait": {},
    }
    for k, speed, seed in [("primary", 3.0, 33027), ("secondary", 3.5, 33028)]:
        result["pulse"][k] = evaluate(people, predicted["pulse"], speed, seed)
        result["gait"][k] = {
            band: gait_pair(t, lookup, predicted["oxygen"], speed) for band, t in gait.items()
        }
    return result


def rounded(d):
    if isinstance(d, dict):
        return {k: rounded(v) for k, v in d.items()}
    if isinstance(d, (tuple, list)):
        return [rounded(v) for v in d]
    return round(d, 9) if isinstance(d, float) else d


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    obj = rounded(run(args.directory))
    text = json.dumps(obj, ensure_ascii=False, allow_nan=False, indent=2) + "\n"
    if args.check:
        if text != RESULT.read_text():
            raise SystemExit("Aggregate pace results differ.")
        print("Paired pace aggregates and fitted coefficients match.")
    elif args.write:
        RESULT.write_text(text)
    else:
        print(text, end="")


if __name__ == "__main__":
    main()
