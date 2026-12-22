"""Train the two-channel recurrent transition on local five-minute records."""

from __future__ import annotations

import argparse
import csv
import io
import json
import os
import sys
from pathlib import Path

import numpy as np

from . import _dynamics as core
from . import _dynamics_fit as backend
from . import _streams as streams
from ._dynamics_eval import evaluate
from .dynamics import Dynamics
from .observer import PUBLIC_SHA256


def _sample_input(records):
    # Label a known demonstration even after changes to CSV line endings.
    if len(records) != 12 or any(len(s.series) != 864 for s in records):
        return False
    demo = io.StringIO()
    streams.write_sample(demo)
    demo.seek(0)
    return all(
        x.person == y.person
        and x.start == y.start
        and np.array_equal(x.diary, y.diary)
        and np.array_equal(x.series, y.series, equal_nan=True)
        for x, y in zip(records, streams.read_csv(demo), strict=True)
    )


def train(records, *, epochs=16, progress=None):
    """Fit only the training partition, then evaluate. No final refit on the test set."""
    try:
        import torch
    except ImportError as exc:
        raise ValueError(
            "Install human-worldmodel[dynamics] with CPU PyTorch for training"
        ) from exc
    if not records:
        raise ValueError("Provide time series to train")
    if type(epochs) is not int or not 1 <= epochs <= 64:
        raise ValueError("Choose 1 through 64 training epochs")
    train_group, test_group, kind = streams.split(records)
    usable = tuple(s for s in train_group if len(backend.eligible(s)))
    evaluation = tuple(s for s in test_group if len(backend.eligible(s)))
    if not usable or not evaluation:
        raise ValueError("Need eligible windows for training and evaluation")
    report = {
        "format": "hwm.dynamics-report/1",
        "split": kind,
        "evaluation": backend.support(evaluation, backend.locations(evaluation)),
        "skipped_recordings": {
            "training": len(train_group) - len(usable),
            "evaluation": len(test_group) - len(evaluation),
        },
        "public": PUBLIC_SHA256,
        "recipe": {**core.CONFIG, "epochs": epochs},
        "numpy": np.__version__,
        "torch": str(torch.__version__),
        "objectives": [],
    }
    weights = []
    with backend.cpu_training():
        data = backend.Dataset(usable)
        report["training"] = data.summary
        for i, seed in enumerate(core.CONFIG["seeds"]):
            if progress:
                progress(
                    f"Training member {i + 1}/2, {data.summary['origins']} starts, {epochs} epochs"
                )
            net, trace = backend.fit(data, seed, epochs=epochs)
            weights.append(net)
            report["objectives"].append(trace)
        del data
    artifact = Dynamics.from_weights(
        weights, source="synthetic" if _sample_input(records) else "local"
    )
    if progress:
        progress("Evaluating both models without future readings")
    report.update(
        source=artifact.source,
        model=artifact.pin,
        errors=evaluate(evaluation, artifact),
    )
    return artifact, report


def _target(path):
    return open(
        path,
        "x",
        encoding="utf-8",
        newline="",
        opener=lambda p, flags: os.open(p, flags, 0o600),
    )


def _preflight(*paths):
    used = set()
    for path in paths:
        if path is None:
            continue
        if path.exists() or path.is_symlink():
            raise ValueError("An output file exists. Use a new path.")
        if not path.parent.is_dir() or not os.access(path.parent, os.W_OK | os.X_OK):
            raise ValueError("Choose an existing writable output directory")
        if path.resolve() in used:
            raise ValueError("Choose distinct output files")
        used.add(path.resolve())


def _summary(info):
    print(
        "Split",
        info["split"],
        "• training",
        info["training"],
        "• evaluation",
        info["evaluation"],
    )
    print("Provenance", info["source"], "• SHA-256", info["model"])
    print("Mean absolute error at +30 / +60 / +120 min and centered first-hour RMSE")
    forecasts = info["errors"]
    for signal in ("glucose_mg_dl", "pulse_bpm"):
        print(signal)
        for key in ("last", "public", "local"):
            for policy in (
                ("hold",)
                if key == "last"
                else ("plan", "delay10", "withheld", "unplanned")
            ):
                scores = (forecasts[key] if key == "last" else forecasts[key][policy])[
                    signal
                ]
                mae = " / ".join(f"{scores[str(k)]['mae']:6.2f}" for k in (30, 60, 120))
                curve = scores["curve60"].get("centered_rmse")
                print(
                    f"  {key:6} {policy:10} {mae}   ",
                    f"{curve:6.2f}" if curve is not None else "n/a",
                )
    print(
        "Research only. Respect missing diary entries. Keep fitted parameters and reports private."
    )


def main(argv=None):
    cli = argparse.ArgumentParser(description=__doc__)
    sub = cli.add_subparsers(required=True, dest="command")
    sample = sub.add_parser("sample", help="write a synthetic example CSV")
    sample.add_argument("csv", type=Path)
    fit = sub.add_parser("fit", help="fit two recurrent networks on CPU")
    fit.add_argument("csv", type=Path)
    fit.add_argument("model", type=Path)
    fit.add_argument("--epochs", type=int, default=core.CONFIG["epochs"])
    fit.add_argument("--report", type=Path)
    window = sub.add_parser(
        "window", help="export a private four-hour replay from the held-out partition"
    )
    window.add_argument("csv", type=Path)
    window.add_argument("output", type=Path)
    window.add_argument(
        "--index",
        type=int,
        default=1,
        help="one-based evaluation origin, as ordered in the CSV",
    )
    inspect = sub.add_parser("inspect", help="check a portable model without PyTorch")
    inspect.add_argument("model", type=Path)
    args = cli.parse_args(argv)
    try:
        if args.command == "inspect":
            d = Dynamics.load(args.model)
            print("hwm.dynamics/1", d.source, d.pin)
        elif args.command == "sample":
            _preflight(args.csv)
            with _target(args.csv) as f:
                streams.write_sample(f)
            print(
                "12 artificial people, three simulated days each. For pipeline tests only."
            )
        elif args.command == "window":
            from . import feedback

            _preflight(args.output)
            with args.csv.open("r", encoding="utf-8-sig", newline="") as f:
                records = streams.read_csv(f)
            _, held, split = streams.split(records)
            item = feedback.select(
                held,
                args.index,
                source="synthetic" if _sample_input(records) else "local",
            )
            payload = feedback.dumps(item)
            with _target(args.output) as out:
                out.write(payload)
            print(
                "Window",
                args.index,
                "of",
                len(backend.locations(held)),
                split,
                item["source"],
            )
            print(
                "Contains four hours of sensor readings, diary entries and local time. Keep private."
            )
        else:
            _preflight(args.model, args.report)
            with args.csv.open("r", encoding="utf-8-sig", newline="") as f:
                records = streams.read_csv(f)
            model, info = train(
                records,
                epochs=args.epochs,
                progress=lambda m: print(m, file=sys.stderr, flush=True),
            )
            report = json.dumps(info, indent=2, allow_nan=False) + "\n"
            with _target(args.model) as f:
                f.write(model.dumps())
            if args.report:
                with _target(args.report) as f:
                    f.write(report)
            _summary(info)
    except (ValueError, OSError, csv.Error, RuntimeError) as exc:
        cli.error(str(exc))


if __name__ == "__main__":
    main()
