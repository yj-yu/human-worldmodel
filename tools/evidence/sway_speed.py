"""One-minute across-task head speed prediction. See SWAY_SPEED_PROTOCOL.md.

--fit only reads PDS development participants. The evaluation checks the fit
against development data before opening the two assessment sets.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import defaultdict
from pathlib import Path

import numpy as np

if __package__:
    from . import sway_data as pds
    from . import sway_delft as tu
    from . import sway_surface_data as source
    from .sway_fit import SEED
else:
    import sway_data as pds
    import sway_delft as tu
    import sway_surface_data as source
    from sway_fit import SEED


TASKS = ("CR", "OF", "CF")
MODELS = ("population", "regression", "ratio", "persistence")
FIT = Path(__file__).with_name("sway_speed_fit.json")
SCORES = Path(__file__).with_name("sway_speed.json")


def steps(x):
    """Sum distances only across adjacent valid times in this recording."""
    head = x[:, 4:]
    if head.shape[1] != 2:
        raise ValueError("Expected six coordinates")
    valid = np.isfinite(x).all(axis=1)
    consecutive = valid[:-1] & valid[1:]
    distances = np.linalg.norm(np.diff(head, axis=0)[consecutive], axis=1)
    return len(distances), float(distances.sum())


def minute_speed(positions):
    if len(positions) < pds.LENGTH:
        return None, 0
    n, d = steps(positions[: pds.LENGTH])
    return (pds.RATE * d / n if n >= 1100 else None), n


def pooled_speed(trials):
    count = 0
    total = 0
    for row in trials:
        n, d = steps(row)
        count += n
        total += d
    return (pds.RATE * total / count if count >= 1100 else None), count


def logarithm(values):
    a = np.asarray(values, dtype=float)
    if not (np.isfinite(a) & (a > 0)).all():
        raise ValueError("A positive finite mean speed is required")
    return np.log(a)


def read_pds(folder, development=True):
    participants = pds.TRAIN if development else pds.TEST

    def read(key):
        trials, incomplete = pds.trials(folder, participants, key)
        if incomplete:
            raise ValueError("Unexpected PDS exclusions")
        return dict(zip(participants, trials, strict=True))

    original = read("OR")
    others = source.labelled(folder) if development else {c: read(c) for c in TASKS}
    return align(original, others)


def align(original, others):
    ids = sorted(set(original).intersection(*(set(others[c]) for c in TASKS)))
    x = [minute_speed(original[p][0])[0] for p in ids]
    y = {c: [pooled_speed(others[c][p])[0] for p in ids] for c in TASKS}
    return logarithm(x), {k: logarithm(v) for k, v in y.items()}


def coefficients(x, y):
    x = np.asarray(x)
    y = np.asarray(y)
    diff = x - x.mean()
    if x.shape != y.shape or not np.isfinite((x, y)).all() or diff @ diff <= 0:
        raise ValueError("Expected paired, variable log speeds")
    slope = float(diff @ (y - y.mean()) / (diff @ diff))
    return {
        "x_mean": float(x.mean()),
        "y_mean": float(y.mean()),
        "slope": slope,
        "intercept": float(y.mean() - slope * x.mean()),
    }


def train(folder):
    x, targets = read_pds(folder)
    if len(x) != 38:
        raise ValueError("Development membership changed")
    return {
        "people": len(x),
        "units": "ln(mm/s relative to 1 mm/s)",
        "OR_manifest": pds.RELEASE,
        "extra_training": source.DIGEST,
        "models": {
            c: {key: round(v, 12) for key, v in coefficients(x, y).items()}
            for c, y in targets.items()
        },
    }


def predictions(c, x):
    return {
        "population": np.full(x.shape, c["y_mean"]),
        "regression": c["intercept"] + c["slope"] * x,
        "ratio": x + c["y_mean"] - c["x_mean"],
        "persistence": x.copy(),
    }


def evaluation_input(trials):
    # Acquisition order in a zip file need not follow trial numbers.
    for trial in sorted(trials):
        speed, n = minute_speed(trials[trial])
        if speed is not None:
            return speed, n
    return None, 0


def delft_records(folder):
    tail = (folder / "delft.tail").read_bytes()
    refs = json.loads(SCORES.with_name("sway_external.json").read_text())
    source_digest = hashlib.sha256()
    people = defaultdict(lambda: {"V": {}, "NV": {}})
    for r in tu.records(tail):
        y, reason, checksum = tu.read(folder, r)
        source_digest.update(bytes.fromhex(checksum))
        if reason:
            continue
        trial = int(r.stem.split("_")[1][1:])
        if trial in people[r.person][r.condition]:
            raise ValueError("Duplicate repetition number")
        people[r.person][r.condition][trial] = y
    if source_digest.hexdigest() != refs["external_members_sha256"]:
        raise ValueError("Expected the original preferred-stance records")
    return people


def delft(folder):
    people = delft_records(folder)
    inputs, targets = [], []
    used = {"people": 0, "open_steps": 0, "closed_steps": 0, "closed_trials": 0}
    for person in sorted(people):
        d = people[person]
        x, n = evaluation_input(d["V"])
        y, m = pooled_speed(d["NV"].values())
        if x is None or y is None:
            continue
        used["people"] += 1
        used["open_steps"] += n
        used["closed_steps"] += m
        used["closed_trials"] += len(d["NV"])
        inputs.append(x)
        targets.append(y)
    return logarithm(inputs), logarithm(targets), used


def paired(values):
    n = len(values)
    out = {
        "mean": round(float(values.mean()), 8),
        "improved": int((values < 0).sum()),
        "ties": int((values == 0).sum()),
        "median": round(float(np.median(values)), 8),
    }
    if n >= 5:
        rng = np.random.default_rng(SEED)
        dist = rng.choice(values, (20000, n)).mean(axis=1)
        loo = (values.sum() - values) / (n - 1)
        out.update(
            interval=np.percentile(dist, [2.5, 97.5]).round(8).tolist(),
            leave_one_out_range=np.array([loo.min(), loo.max()]).round(8).tolist(),
        )
    return out


def score(model, x, y):
    if not len(y):
        return {"people": 0}
    forecasts = predictions(model, x)
    squared = {k: (v - y) ** 2 for k, v in forecasts.items()}
    truth = np.exp(y)
    return {
        "people": len(y),
        "input_mean_mm_s": round(float(np.exp(x).mean()), 6),
        "target_mean_mm_s": round(float(truth.mean()), 6),
        "rms_log": {k: round(float(np.sqrt(squared[k].mean())), 6) for k in MODELS},
        "mae_mm_s": {
            k: round(float(np.mean(np.abs(np.exp(v) - truth))), 6)
            for k, v in forecasts.items()
        },
        "delta_mse_log": {
            k: paired(squared["regression"] - loss)
            for k, loss in squared.items()
            if k != "regression"
        },
    }


def evaluate(fit, folder, external):
    models = fit["models"]
    x, targets = read_pds(folder, False)
    a, b, coverage = delft(external)
    return {
        "fit_sha256": hashlib.sha256(FIT.read_bytes()).hexdigest(),
        "test_manifest": pds.TRANSFER,
        "PDS": {c: score(models[c], x, y) for c, y in targets.items()},
        "Delft": score(models["CR"], a, b),
        "Delft_coverage": coverage,
    }


def save(path, data, check):
    content = json.dumps(data, allow_nan=False, indent=2) + "\n"
    if check:
        if path.read_text() != content:
            raise ValueError(f"Stale {path.name}")
    else:
        path.write_text(content)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pds", type=Path)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--fit", action="store_true")
    action.add_argument("--delft", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    fitted = train(args.pds)
    save(FIT, fitted, args.check or not args.fit)
    if args.fit:
        print(fitted["models"])
    else:
        report = evaluate(fitted, args.pds, args.delft)
        save(SCORES, report, args.check)
        print(report["Delft_coverage"])
        for k, row in {**report["PDS"], "Delft": report["Delft"]}.items():
            print(
                k,
                row["people"],
                row.get("rms_log"),
                row.get("delta_mse_log", {}).get("population"),
            )
