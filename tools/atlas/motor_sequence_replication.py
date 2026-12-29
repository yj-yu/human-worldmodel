"""Independent numerical checks of MSC motor signals and locked primary comparisons.

Use after the production check. Requires SciPy and NiBabel. Optional image
check uses the first available motor run (visit 1, run 1) of each participant.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from scipy.linalg import lstsq
from scipy.stats import gamma

if __package__:
    from . import motor_sequence_io as io, motor_time_replication as reference
else:
    import motor_sequence_io as io
    import motor_time_replication as reference


def image_check(scans, folder, ibc, download):
    points = reference.locations(ibc)
    pins = io.hashes()
    checked = []
    errors = []
    for (tag, person), scan in zip(io.inventory(), scans, strict=True):
        if not tag.endswith("_ses-func01_task-motor_run-01"):
            continue
        checked.append(person)
        subject, session = tag.split("_")[:2]
        suffix = "/".join((subject, session, "func", tag + "_"))
        with TemporaryDirectory(dir=folder) as tmp:
            paths = []
            for i, field in enumerate(io.PARTS[1:], 1):
                name = tag + "_" + field
                source = folder / name
                if not source.exists():
                    source = Path(tmp) / name
                paths.append(io.mt.io.acquire(source, io.IMAGES + suffix + field, pins[tag][i], download))
            result = reference.scanner_contrast(paths[2], paths[1], paths[0], points, 104)
        for series, values in zip(result, (scan.observed, scan.sensitivity), strict=True):
            expected = values[:, :2].mean(1) - values[:, 2:].mean(1)
            if not np.array_equal(np.isfinite(series), scan.keep):
                raise ValueError("Censored indices disagree")
            errors.append(float(np.abs(series[scan.keep] - expected[scan.keep]).max()))
    if checked != list(range(10)) or max(errors) > 1e-8:
        raise ValueError("Independent MSC regional signal check failed")
    print("10 native scans × 2 adjustment sets, maximum discrepancy (pp)", max(errors), flush=True)


def hand_foot(values):
    return values[..., :2].mean(axis=-1) - values[..., 2:].mean(axis=-1)


def check_summary(scans, estimates, usable, summary):
    obs = np.stack([s.observed for s in scans])
    pred = np.stack(estimates)
    valid = np.stack(usable)
    if int(valid.sum()) != summary["frames"]:
        raise ValueError("Different selected frame count")
    for name, calculate in (
        ("handFoot", hand_foot),
        ("leftRightHand", lambda a: a[..., 0] - a[..., 1]),
        ("leftRightFoot", lambda a: a[..., 2] - a[..., 3]),
    ):
        if name not in summary:
            if "rmse" in summary and name == "handFoot":
                source = summary
            else:
                continue
        else:
            source = summary[name]
        outcome = calculate(obs)
        forecasts = calculate(pred)
        per = []
        for subject in range(10):
            pick = valid & np.array([s.person == subject for s in scans])[:, None]
            diff = forecasts[pick] - outcome[pick, None]
            per.append(np.linalg.norm(diff, axis=0) / np.sqrt(len(diff)))
        fixed, learned = np.array(per).T
        delta = fixed - learned
        paired = source["paired"]["fixed"]
        for values, target in (
            (fixed, source["rmse"]["fixed"]),
            (learned, source["rmse"]["learned"]),
            (delta, paired["quartiles"]),
        ):
            np.testing.assert_allclose(np.quantile(values, [0.25, 0.5, 0.75]), target, rtol=0, atol=5.1e-7)
        if ((delta > 0).sum(), (delta < 0).sum(), (delta == 0).sum()) != (
            paired["improved"],
            paired["worse"],
            paired["tied"],
        ):
            raise ValueError("Participant sign counts differ")
        print(name, len(per), "paired medians and quartiles verified", flush=True)


def previous(scans, summary):
    source = io.frozen()
    weights = {k: np.asarray(v) for k, v in source["weights"].items()}
    h = gamma.pdf(np.arange(14) * 2.5, 6) - gamma.pdf(np.arange(14) * 2.5, 16) / 6
    h = h / h.sum()
    forecasts = []
    masks = []
    for scan in scans:
        pred = np.zeros((104, 2, 4))
        pred[:, 0] = weights["fixed"][0]
        pred[:, 1] = weights["learned"][0]
        valid = scan.keep.copy()
        for i in range(104):
            stamp = 22 * i
            for start, duration, action in scan.order:
                if action == "Tongue":
                    if start <= stamp < start + duration + 350:
                        valid[i] = False
                    continue
                channel = 0 if action.endswith("Hand") else 1
                for j in range(14):
                    if 0 <= stamp - 25 * j - start < duration:
                        pred[i, 0] += h[j] * weights["fixed"][1 + channel]
                        if j < 10:
                            pred[i, 1] += weights["learned"][1 + 3 * j + channel]
        forecasts.append(pred)
        masks.append(valid)
    check_summary(scans, forecasts, masks, summary)


def design(order):
    inputs = np.zeros((104, 5))
    for start, length, key in order:
        inputs[
            start // 22 : (start + length) // 22, ("LHand", "RHand", "LFoot", "RFoot", "Tongue").index(key)
        ] = 1
    clock = np.arange(16) * 2.2
    h = gamma.pdf(clock, 6) - gamma.pdf(clock, 16) / 6
    fixed = np.column_stack([np.convolve(column, h / h.sum())[:104] for column in inputs.T])
    # Channel-major instead of lag-major columns. No cross-product shortcuts.
    learned = np.column_stack([np.convolve(column, lag)[:104] for column in inputs.T for lag in np.eye(12)])
    return np.column_stack([fixed, np.ones(104)]), np.column_stack([learned, np.ones(104)])


def refitted(scans, summary):
    fixed, learned = map(np.stack, zip(*(design(s.order) for s in scans), strict=True))
    y = np.stack([s.observed for s in scans])
    valid = np.stack([s.keep for s in scans])
    forecasts = np.full((len(scans), 104, 2, 4), np.nan)
    folds = sorted({(s.person, s.order) for s in scans})
    if len(folds) != summary["folds"]:
        raise ValueError("Group count differs")
    ridge = np.pad(np.eye(60) * np.sqrt(10), ((0, 0), (0, 1)))
    for i, (person, order) in enumerate(folds, 1):
        train = np.array([s.person != person and s.order != order for s in scans])
        test = np.array([s.person == person and s.order == order for s in scans])
        mask = valid & train[:, None]
        x, y1 = fixed[mask], y[mask]
        w = lstsq(x, y1, lapack_driver="gelsy")[0]
        b = lstsq(np.vstack([learned[mask], ridge]), np.pad(y1, ((0, 60), (0, 0))), lapack_driver="gelsy")[
            0
        ]
        forecasts[test, :, 0] = fixed[test] @ w
        forecasts[test, :, 1] = learned[test] @ b
        if i % 50 == 0:
            print("Direct least squares", i, "of", len(folds), flush=True)
    check_summary(scans, forecasts, valid, dict(summary, frames=summary["handFoot"]["frames"]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument(
        "--images",
        type=Path,
        metavar="IBC_DIR",
        help="Also repeat ten native image checks using the original IBC archive",
    )
    parser.add_argument(
        "--download", action="store_true", help="Allow temporary downloads for image verification"
    )
    args = parser.parse_args()
    catalog = io.load(args.folder)
    scans, screening = io.select(catalog)
    results = json.loads((io.HERE / "motor_sequence_results.json").read_text(encoding="utf8"))
    if any(results["sample"][k] != v for k, v in screening.items()):
        raise ValueError("Screening count changed")
    previous(scans, results["frozen"]["main"])
    refitted(scans, results["refit"])
    if args.images:
        image_check(catalog, args.folder, args.images, args.download)


if __name__ == "__main__":
    main()
