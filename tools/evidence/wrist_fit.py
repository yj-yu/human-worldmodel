"""Train grouped wrist forecasts and freeze the all-Duke weights."""

from __future__ import annotations

import argparse
import json
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

if __package__:
    from . import wrist_model as m
else:
    import wrist_model as m

HERE = Path(__file__).resolve().parent


def run(job):
    root, fold, control = job
    start = time.monotonic()
    data = m.d.load(root, "fit")
    d = data.take(m.training_pool(data.person, fold))
    members = [m.train(d, seed, control) for seed in m.SEEDS]
    record = {
        "fold": fold,
        "control": control,
        "protocol": m.d.PROTOCOL,
        "n": len(d),
        "members": members,
    }
    m.save_fit(root, fold, control, record)
    summary = {
        "digest": m.digest(record),
        "n": len(d),
        "loss": [[x["first_loss"], x["last_loss"]] for x in members],
    }
    print(
        m.label(fold, control),
        len(d),
        round(time.monotonic() - start, 1),
        "seconds",
        flush=True,
    )
    return m.label(fold, control), summary


def export(root, meta):
    joint = m.load_fit(root, m.FOLDS, False, meta)
    weights = {
        "protocol": m.d.PROTOCOL,
        "source": "Cho, Kim, Bent & Dunn. BIG IDEAs Lab v1.1.3. PhysioNet. https://doi.org/10.13026/aw6y-fc44 ODC-By 1.0. Five-minute aggregation and model fitting by Human Worldmodel.",
        "fit_digest": meta[m.label(m.FOLDS, False)]["digest"],
        "signals": m.d.NAMES,
        "units": m.d.UNITS,
        "center": m.d.CENTER.tolist(),
        "scale": m.d.SCALE.tolist(),
        "lower": m.d.LO.tolist(),
        "upper": m.d.HI.tolist(),
        "transform": ["linear"] * 3 + ["log1p"],
        "history": m.d.PAST,
        "horizon": m.d.FUTURE,
        "step_min": 5,
        "features": m.FEATURES,
        "gate_order": m.GATES,
        "hidden": m.HIDDEN,
        "nutrient_scales": m.d.grids.DOSE.tolist(),
        "dose_clip": 3,
        "fit": joint,
    }
    return (
        json.dumps(weights, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        + "\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("--jobs", type=int, default=1)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    root = m.d.files.outside(args.root)
    jobs = [(root, k, c) for k in range(m.FOLDS + 1) for c in (False, True)]
    if args.jobs > 1:
        with ProcessPoolExecutor(max_workers=args.jobs) as pool:
            meta = dict(pool.map(run, jobs))
    else:
        meta = dict(run(job) for job in jobs)
    outputs = {
        "wrist_fits.json": json.dumps(meta, indent=2, sort_keys=True, allow_nan=False)
        + "\n",
        "wrist_fit.json": export(root, meta),
    }
    for name, data in outputs.items():
        if args.check:
            if (HERE / name).read_text() != data:
                raise ValueError("Fit changed: " + name)
        else:
            (HERE / name).write_text(data)


if __name__ == "__main__":
    main()
