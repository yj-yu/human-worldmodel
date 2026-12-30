"""Compare a new sensor forecast with the shipped recurrent model.

Development and external evaluation are separate commands. Neither writes
individual measurements or forecasts. See SENSOR_CALIBRATION_PLAN.md.
"""

from __future__ import annotations

import argparse
import json
import os
import time
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import calibration_data as data
    from . import calibration_fit as fit
    from . import calibration_metrics as metrics
else:
    import calibration_data as data
    import calibration_fit as fit
    import calibration_metrics as metrics

c, Paths = data.c, metrics.Paths
GRU_SHA = data.stream.replay.FROZEN
NOTICE = (
    "Experimental 5-minute sensor forecasts, no individual clinical validation. "
    "Sensor CGM is not a blood or urine assay."
)


def read_fold(directory, k):
    row = json.loads((directory / f"personal-{k}.json").read_bytes())
    if (row["plan"], row["recipe"], row["fold"]) != (data.PLAN, fit.RECIPE, k):
        raise ValueError("Unexpected training configuration")
    if row["people"] != (56 if k == 7 else 40) or len(row["net"]) != len(fit.SEEDS):
        raise ValueError("Unexpected training population or seed count")
    return row


def original(path, k, *, stamp=None, count=None):
    raw = path.read_bytes()
    entry = json.loads(raw)
    if entry["fold"] != k or k == 7 and sha256(raw).hexdigest() != GRU_SHA:
        raise ValueError("Unexpected baseline model")
    if k < 7 and (
        entry["split_digest"] != stamp
        or entry["train"] != {"people": 40, "windows": count}
    ):
        raise ValueError("Baseline split has changed")
    return data.train.restore(entry)[0]


def forecast(net, history, logs, check=False):
    """Fast evaluation and comparison against independent deployment math."""
    import torch

    ref = c.reference(history)
    x = np.concatenate((logs, c.features(history, ref)), axis=2)
    points, widths = [], []
    torch.set_num_threads(1)
    with torch.inference_mode():
        for member in net:
            model = fit.model()
            model.load_state_dict(
                {k: torch.tensor(w, dtype=torch.float32) for k, w in member.items()}
            )
            model.eval()
            results = [model(chunk) for chunk in torch.from_numpy(x).split(384)]
            points.append(torch.cat([a for a, _ in results]).numpy())
            widths.append(torch.cat([a for _, a in results]).numpy())
    pred = np.mean(points, axis=0) * ref.scale[:, None] + history[:, -1:]
    lo, hi = np.split(np.mean(widths, axis=0), 2, axis=-1)
    result = Paths(pred, lo * ref.scale[:, None], hi * ref.scale[:, None])
    if check:
        subset = slice(None, None, max(1, len(x) // 41))
        params = [
            {
                k: np.asarray(v, dtype=np.float32).astype(float)
                for k, v in member.items()
            }
            for member in net
        ]
        a, b, d, _ = c.predict_arrays(params, history[subset], logs[subset])
        for first, other in zip((a, b, d), vars(result).values(), strict=True):
            np.testing.assert_allclose(first, other[subset], atol=0.00015, rtol=1e-6)
    return result


def run(rows, model, baseline, mode, check=False):
    logs = rows.logs * data.mask(mode)
    full = forecast(model, rows.history, logs, check=check)
    recent = rows.history[:, -c.RECENT :]
    short = forecast(model, recent, logs).point
    x = np.concatenate((logs, data.m.sensors(recent)), axis=2)
    plain = data.m.predict(baseline, x)
    ones = np.ones_like(plain)
    return {"gru": Paths(plain, ones, ones), "personal": full}, short


def factors(rows, paths):
    return {
        k: metrics.calibrate(rows.people, rows.targets, p) for k, p in paths.items()
    }


def development(rows, source, training, modes):
    """Test a person only with models and range scales that excluded them."""
    out = {}
    for mode in modes:
        size = rows.targets.shape
        out[mode] = {
            "points": {
                k: Paths(*(np.empty(size) for _ in range(3)))
                for k in ("gru", "personal")
            },
            "limits": {k: np.empty(size) for k in ("gru", "personal")},
            "short": np.empty(size),
        }
    eligible = rows.trainable
    sample = rows.take(eligible)
    windows = data.d.Windows(
        sample.people,
        sample.logs,
        np.concatenate([sample.history[:, -c.RECENT :], sample.targets], axis=1),
    )
    stamp = data.train.signature(windows)
    seen = np.zeros(len(rows), int)
    for k in range(7):
        train, cal, test = data.m.split(rows.people, k)
        if not np.all(train.astype(int) + cal + test == 1):
            raise ValueError("Development partitions overlap")
        count = int((train & eligible).sum())
        selected = cal | test
        both = rows.take(selected)
        is_cal = cal[selected]
        is_test = test[selected]
        seen[test] += 1
        base = original(source / f"fit-{k}.json", k, stamp=stamp, count=count)
        entry = read_fold(training, k)
        if entry["windows"] != count:
            raise ValueError("Personal model split has changed")
        net = entry["net"]
        for mode, group in out.items():
            estimates, short = run(both, net, base, mode, check=True)
            scales = factors(
                both.take(is_cal), {key: p.take(is_cal) for key, p in estimates.items()}
            )
            group["short"][test] = short[is_test]
            for key, p in estimates.items():
                group["limits"][key][test] = scales[key]
                other = group["points"][key]
                other.point[test] = p.point[is_test]
                other.left[test] = p.left[is_test]
                other.right[test] = p.right[is_test]
        print("Tested Brno fold", k, int(test.sum()), "issues", flush=True)
    assert (seen == 1).all()
    # Deployment uses out-of-fold predictions for scale calibration, never
    # predictions on the same people used to optimize the network.
    package = {mode: factors(rows, group["points"]) for mode, group in out.items()}
    scores = {}
    for mode, g in out.items():
        intervals = {k: p.scaled(g["limits"][k]) for k, p in g["points"].items()}
        scores[mode] = metrics.summarize(rows, intervals, g["short"], "brno")
    return scores, package


def transfer(rows, view, frozen):
    base = original(data.train.FIT, 7)
    scores = {}
    for mode in ("blind",) if view == "glucdict" else data.MODES:
        estimates, short = run(rows, frozen["net"], base, mode, check=True)
        paths = {
            k: p.scaled(np.asarray(frozen["scales"][mode][k]))
            for k, p in estimates.items()
        }
        scores[mode] = metrics.summarize(rows, paths, short, view)
    return scores


def clean(item):
    if isinstance(item, dict):
        return {k: clean(v) for k, v in item.items()}
    if isinstance(item, (list, tuple)):
        return [clean(x) for x in item]
    if isinstance(item, (float, np.floating)):
        return float(f"{item:.7g}")
    if isinstance(item, np.integer):
        return int(item)
    return item


def show(name, scores):
    for mode, panels in scores.items():
        panel = panels["later"]["60"]
        print(name, mode, panel["units"], panel["pairs"], flush=True)
        for v in ("scaled", "cgm", "pulse"):
            r = panel[v]
            print(
                v,
                "MAE",
                {k: round(x, 4) for k, x in r["mae"].items()},
                "vs GRU",
                clean(r["vs"]["gru"]),
                flush=True,
            )


def export(model):
    return c.PREFIX + data.train.dump(model).strip() + c.SUFFIX


def check_refit(path):
    """Require numerical agreement for the local refit, never replace the release.

    PyTorch can choose different kernels on different CPUs. The published
    bytes remain mandatory for the actual external comparison in transfer().
    """
    published = original(data.train.FIT, 7)
    raw = path.read_bytes()
    entry = json.loads(raw)
    refit = data.train.restore(entry)[0]
    if entry["fold"] != 7 or entry["train"] != {"people": 56, "windows": 22006}:
        raise ValueError("Unexpected refit")
    delta = 0.0
    for a, b in zip(published, refit, strict=True):
        for key in a:
            np.testing.assert_allclose(a[key], b[key], atol=1e-5, rtol=0)
            delta = max(delta, float(np.abs(a[key].astype(float) - b[key]).max()))
    return {
        "published_sha256": GRU_SHA,
        "refit_sha256": sha256(raw).hexdigest(),
        "max_weight_difference": delta,
    }


def develop(args):
    refit = check_refit(args.original / "fit-7.json")
    data_path = data.brno(args.brno)
    scores, scale = development(data_path, args.original, args.training, data.MODES)
    show("Brno", scores)
    entry = read_fold(args.training, 7)
    if entry["windows"] != data_path.trainable.sum():
        raise ValueError("Mismatched full-sample fit")
    frozen = {
        "schema": c.SCHEMA,
        "notice": NOTICE,
        "plan": data.PLAN,
        "source": data.SOURCE,
        "transform": "5-minute summaries, personal normalization, two GRUs, cross-fitted widths",
        "people": entry["people"],
        "origins": entry["windows"],
        "recipe": entry["recipe"],
        "net": entry["net"],
        "scales": scale,
        "base": GRU_SHA,
    }
    model = export(frozen).encode()
    digest = sha256(model).hexdigest()
    with (args.output / c.ASSET).open("xb") as f:
        f.write(model)
    return {
        "model_sha256": digest,
        "brno": scores,
        "recipe": entry["recipe"],
        "training_loss": entry["loss"],
        "comparator": refit,
        "plan": data.PLAN,
    }


def external(args):
    if __package__:
        from . import glucdict_data
    else:
        import glucdict_data
    # Only a frozen deployment file can be used for this comparison.
    packed = c.CalibratedSensors.public()
    frozen = json.loads(c.checkpoint())
    groups, _, _ = glucdict_data.release(args.glucdict)
    duke = data.panel(data.stream.load(args.duke, external=True)[0])
    scores = {}
    for site, view, rows in (
        ("duke", "duke", duke),
        ("glucdict", "glucdict", data.panel(groups["local"])),
        ("utc", "glucdict", data.panel(groups["utc"])),
    ):
        scores[site] = transfer(rows, view, frozen)
        show(site, scores[site])
    return {"model_sha256": packed.fingerprint, "plan": data.PLAN, **scores}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    command = parser.add_subparsers(dest="mode", required=True)
    internal = command.add_parser("develop")
    outside = command.add_parser("external")
    for name in ("brno", "original", "training", "output"):
        internal.add_argument(name, type=Path)
    for name in ("duke", "glucdict", "output"):
        outside.add_argument(name, type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    args.output = data.train.private(args.output)
    t0 = time.monotonic()
    report = (develop if args.mode == "develop" else external)(args)
    with (args.output / f"calibration_{args.mode}.json").open(
        "x", encoding="utf-8"
    ) as f:
        json.dump(
            clean(report),
            f,
            ensure_ascii=False,
            sort_keys=True,
            allow_nan=False,
            indent=1,
        )
        f.write("\n")
    print(
        "Wrote aggregate report", args.mode, round(time.monotonic() - t0, 1), "seconds"
    )


if __name__ == "__main__":
    main()
