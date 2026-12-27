"""Two visits, a five-minute scapular patch and the effect of rest between stages.

See SCAPULA_PROTOCOL.md. Only group aggregates leave the analysis.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
REPORT = Path(__file__).with_suffix(".json")
PACK = ROOT / "src/human_worldmodel/studio3d/assets/hwm_scapula_data.js"
SOURCE = "10.1371/journal.pone.0278652.s003"
SHA = "36fc839d0bec7829b54caacc4138d29d9f217fa7c3bcec4bee306bce8f88d879"
COLUMNS = {
    "temperature": (4, "Temp (°C)"),
    "humidity": (13, "RH%"),
    "deep": (22, "Core Temp (°C)"),
    "skin": (31, "Skin Temp (°C)"),
    "power": (54, "Wk (W)"),
    "loss": (89, "Whole-body sweat loss (g)"),
    "patch": (98, "Local sweat rate (mg/cm2/min)"),
    "count": (107, "Gland number 9cm2"),
    "area": (161, "Area covered 9cm2"),
}


def data(path):
    from openpyxl import load_workbook

    if hashlib.sha256(path.read_bytes()).hexdigest() != SHA:
        raise ValueError("Unexpected Peel et al. S1 Data")
    book = load_workbook(path, read_only=True, data_only=True)
    try:
        head, labels, *rows = book["Sheet1"].values
    finally:
        book.close()
    if len({r[0] for r in rows[:12]}) != 12 or labels[1:3] != (
        "Height (cm)",
        "Weight (kg)",
    ):
        raise ValueError("Unexpected people or units")
    out = {}

    def num(x):
        return float(x) if isinstance(x, (int, float)) else np.nan

    for key, (i, title) in COLUMNS.items():
        stages = ["200", "250", "300"]
        if key != "power":
            stages.insert(0, "Rest")
        times = [f"{s} T{t}" for s in stages for t in (1, 2)]
        if head[i] != title or list(labels[i : i + len(times)]) != times:
            raise ValueError("Column or trial order changed for " + key)
        out[key] = np.array(
            [
                [
                    [num(r[j + trial]) for j in range(i, i + len(times), 2)]
                    for trial in range(2)
                ]
                for r in rows[:12]
            ]
        )
    out["area"] *= (
        100  # percent. The 9cm2 label refers to an entire 9 x 9 cm field (paper, Tables 2 and 3).
    )
    keep = ((out["power"] >= 50) & (out["power"] <= 200)).all(axis=(1, 2))
    all_patches = np.isfinite(out["patch"][:, :, 1:]).all(axis=(1, 2))
    if keep.sum() != 9 or not all_patches[keep].all():
        raise ValueError("Recheck supported trials")
    cases = {k: x[keep] for k, x in out.items()}
    if not all(np.isfinite(v).all() for k, v in cases.items() if k != "deep"):
        raise ValueError("Incomplete paired records")
    inputs = []
    for r, ok in zip(rows[:12], keep, strict=True):
        if not ok:
            continue
        for _ in range(2):
            i, t = divmod(len(inputs), 2)
            inputs.append(
                {
                    "height": r[1],
                    "mass": r[2],
                    **{
                        k: cases[k][i, t].tolist()
                        for k in ("power", "temperature", "humidity")
                    },
                }
            )
    return cases, out["patch"][all_patches, :, 1:], inputs


def sensitivity(train):
    """Nonnegative slopes for two higher loads using only paired T1 columns."""
    if np.ptp(train[:, 0]) == 0:
        return np.zeros(2)
    z = train - train.mean(axis=0)
    return np.maximum(0, z[:, 0] @ z[:, 1:] / (z[:, 0] @ z[:, 0]))


def forecast(first):
    """Leave one person out. This interface accepts only the first visits."""
    x = np.asarray(first, dtype=float)
    if x.ndim != 2 or x.shape[1] != 3 or len(x) < 3 or not np.isfinite(x).all():
        raise ValueError("Expected three complete trial-one exercise stages")
    pop = []
    slopes = []
    for i in range(len(x)):
        train = x[np.arange(len(x)) != i]
        mean = train.mean(axis=0)
        pop.append(mean)
        slopes.append(sensitivity(train))
    base = np.array(pop)
    offset = x[:, 0:1] - base[:, 0:1]
    return {
        "population": base[:, 1:],
        "personal": np.maximum(0, base[:, 1:] + offset),
        "slope": np.maximum(0, base[:, 1:] + offset * np.array(slopes)),
        "carry": np.repeat(x[:, 0:1], 2, axis=1),
        "repeat": x[:, 1:].copy(),
    }


def resampled(raw, indices):
    """Refit the population estimator without any copy of the target person."""
    n = len(raw)
    if indices.ndim != 2 or indices.shape[1] != n:
        raise ValueError("Bootstrap shape")
    counts = (indices[:, :, None] == np.arange(n)).sum(axis=1)
    counts = counts[(counts < n).all(axis=1)]
    x, y = raw[:, 0], raw[:, 1, 1:]
    mean = ((counts @ x)[:, None, :] - counts[:, :, None] * x) / (
        n - counts[:, :, None]
    )
    baseline = mean[:, :, 1:]
    delta = x[:, 0:1] - mean[:, :, :1]
    personal = np.maximum(0, baseline + delta)
    paired = (abs(personal - y) - abs(baseline - y)).mean(axis=2)
    return np.sum(paired * counts, axis=1) / n


def scores(pred, observed):
    d = np.asarray(pred) - np.asarray(observed)
    if not np.isfinite(d).all():
        raise ValueError("Nonfinite score")
    return {
        "mae": np.abs(d).mean(),
        "bias": d.mean(),
        "stage_mae": np.abs(d).mean(axis=0),
        "estimated": np.asarray(pred).mean(axis=0),
    }


def paired(first, second):
    d = np.array(first) - np.array(second)
    return {
        "difference": d.mean(),
        "better": int((d < -1e-10).sum()),
        "worse": int((d > 1e-10).sum()),
    }


def learning(raw, bootstrap=False):
    preds = forecast(raw[:, 0])
    y = raw[:, 1, 1:]
    errors = {k: np.abs(p - y).mean(axis=1) for k, p in preds.items()}
    result = {
        "n": len(y),
        "observed": y.mean(axis=0),
        "models": {
            k: {**scores(p, y), **paired(errors[k], errors["population"])}
            for k, p in preds.items()
        },
    }
    if bootstrap:
        samples = np.random.default_rng(108411).integers(len(y), size=(10000, len(y)))
        means = resampled(raw, samples)
        result.update(resamples=len(means), interval=np.percentile(means, [2.5, 97.5]))
    return result


def replays(inputs):
    run = subprocess.run(
        ["node", Path(__file__).with_name("scapula_replay.cjs")],
        check=False,
        text=True,
        input=json.dumps(inputs, allow_nan=False),
        capture_output=True,
    )
    if run.returncode:
        raise RuntimeError(run.stderr)
    return json.loads(run.stdout)


def summarize(observed, replay):
    """Average paired errors across measured blocks and visits within each person."""
    n = len(observed["loss"])
    result = {}
    body = observed["loss"].reshape(-1, 4)
    patch = observed["patch"].reshape(-1, 4)[:, 1:]
    by_clock = {}
    for clock in ("straight", "pause"):
        records = [row[clock] for row in replay]
        models = {
            "activity": [r["activity"] for r in records],
            "lagged": [r["lagged"] for r in records],
        }
        details = {}
        for eq in ("male", "female"):
            trials = [r[eq] for r in records]
            for name in ("liquid", "sweat", "reference"):
                models[f"{eq}_{name}"] = [r[name] for r in trials]
            local = {}
            for name in ("demand", "effective"):
                rates = np.array([r[name] for r in trials])
                local[name] = {
                    **scores(rates[:, 1:], patch),
                    "rest": rates[:, 0].mean(),
                }
            for site in ("skin", "deep"):
                keep = np.isfinite(observed[site]).all(axis=(1, 2))
                measured = observed[site][keep].reshape(-1, 4)
                for name in (site, site + "All"):
                    sim = np.array([r[name] for r in trials])[np.repeat(keep, 2)]
                    delta = measured[:, 1:] - measured[:, 0:1]
                    local[name] = {
                        "n": int(keep.sum()),
                        "observed": delta.mean(axis=0),
                        **scores(sim[:, 1:] - sim[:, 0:1], delta),
                        "absolute_mae": abs(sim[:, 1:] - measured[:, 1:]).mean(),
                    }
            details[eq] = local

        def person_errors(x):
            return abs(x).reshape(n, -1).mean(axis=1)

        losses = {}
        errors = {}
        for name, model in models.items():
            stages = np.array([r["stages"] for r in model])
            total = np.array([r["total"] for r in model])
            blocks = stages.sum(axis=1)
            target = body.sum(axis=1)
            losses[name] = {
                **scores(stages, body),
                "blocks": scores(blocks, target),
                "elapsed": scores(total, target),
                "gap_loss": (total - blocks).mean(),
            }
            errors[name] = {
                "stage": person_errors(stages - body),
                "blocks": person_errors(blocks - target),
                "elapsed": person_errors(total - target),
            }
        result[clock] = {"loss": losses, "local": details}
        by_clock[clock] = errors
    result["break_effect"] = {
        k: {
            measure: paired(e, by_clock["straight"][k][measure])
            for measure, e in vals.items()
        }
        for k, vals in by_clock["pause"].items()
    }
    return result


def rounded(obj):
    if isinstance(obj, dict):
        return {k: rounded(v) for k, v in obj.items()}
    if isinstance(obj, np.ndarray):
        return rounded(obj.tolist())
    if isinstance(obj, list):
        return [rounded(x) for x in obj]
    if isinstance(obj, float):
        return round(float(obj), 7)
    return obj


def analyze(path):
    cases, complete, inputs = data(path)
    groups = {}
    for key, rows in cases.items():
        keep = np.isfinite(rows).all(axis=(1, 2))
        means = rows[keep].mean(axis=0)
        groups[key] = {
            "n": int(keep.sum()),
            "visits": means,
            "average": means.mean(axis=0),
        }
    return rounded(
        {
            "source": SOURCE,
            "sha256": SHA,
            "plan": "554fab9",
            "group": groups,
            "new_person": {
                "t1_slopes": sensitivity(cases["patch"][:, 0, 1:]),
                "n": len(cases["patch"]),
            },
            "paired": learning(cases["patch"][:, :, 1:], True),
            "all_patches": learning(complete, True),
            "mass": learning(cases["loss"][:, :, 1:], True),
            "replay": summarize(cases, replays(inputs)),
        }
    )


def display(report):
    """Keep the browser pack small. No individual training examples."""
    comp = report["paired"]
    values = {k: v["visits"] for k, v in report["group"].items() if k != "deep"}
    est = report["replay"]["pause"]["local"]["male"]
    model = {k: [est[k]["rest"], *est[k]["estimated"]] for k in ("demand", "effective")}
    models = comp["models"]
    return {
        "source": SOURCE,
        "n": comp["n"],
        "visits": values,
        "model": model,
        "population": models["population"]["mae"],
        "personal": models["personal"]["mae"],
        "difference": models["personal"]["difference"],
        "better": models["personal"]["better"],
        "slopes": report["new_person"]["t1_slopes"],
        "secondary": {
            "error": models["slope"]["mae"],
            "better": models["slope"]["better"],
        },
        "mass": [
            report["mass"]["models"][k]["mae"] for k in ("population", "personal")
        ],
        "interval": comp["interval"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path, help="Peel et al. S1 Data xlsx")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    report = analyze(args.file)
    data = json.dumps(report, indent=2, allow_nan=False) + "\n"
    if args.write:
        REPORT.write_text(data, encoding="utf-8")
        payload = json.dumps(display(report), separators=(",", ":"), allow_nan=False)
        PACK.write_text(
            "/* Group means derived from Peel et al. (2022), doi:"
            + SOURCE
            + " (CC BY 4.0).\n"
            " * Rebuild with tools/evidence/scapula.py. Model estimates are separate. */\n"
            "globalThis.HWMStudio.ScapulaData=Object.freeze(" + payload + ");\n",
            encoding="utf-8",
        )
    else:
        print(data, end="")


if __name__ == "__main__":
    main()
