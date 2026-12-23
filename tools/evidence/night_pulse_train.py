"""Fit only the 21 development nights. Requires the original Walch files."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import night_pulse_data as data
    from . import night_pulse_model as m
else:
    import night_pulse_data as data
    import night_pulse_model as m


def development(group):
    """Leave one person out of development fit, including all repeats."""
    runs = {mode: [m.design(n, mode) for n in group] for mode in m.MODELS}

    def score(rows):
        return np.round(np.mean(rows, axis=0), 6).tolist()

    report = {}
    for penalty in [0.0003, 0.003, 0.01, 0.03, 0.1]:
        row = {}
        for mode, mats in runs.items():
            values = []
            for i, n in enumerate(group):
                w = m.estimate(mats[:i] + mats[i + 1 :], penalty)
                pred = m.predict(n.level, m.observed(n.stages), mode, w)
                errors = (pred - n.bpm)[n.mask]
                values.append(
                    [np.abs(errors).mean(), np.abs(errors - errors.mean()).mean()]
                )
            row[mode] = score(values)
        report[str(penalty)] = row
    return report


def fit(group):
    if len(group) != data.N_TRAIN or not all(n.eligible for n in group):
        raise ValueError("Expected the full training set")
    return {
        "source": "Walch 2019, sleep-accel 1.0.0, doi:10.13026/hmhs-py35 (ODC-By 1.0)",
        "generator_sha256": hashlib.sha256(m.generator.OUT.read_bytes()).hexdigest(),
        "coverage": data.coverage(group),
        "lag_min": list(m.LAGS),
        "penalty": m.PENALTY,
        "contrasts": m.contrasts(group),
        "fits": {mode: m.train(group, mode).round(9).tolist() for mode in m.MODELS},
        "development_mae_and_centered_bpm": development(group),
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--fetch", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    train = data.read(args.directory, "train", args.fetch)
    result = fit(train)
    text = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.check:
        if m.OUT.read_text() != text:
            raise SystemExit("Pulse fit changed")
    else:
        m.OUT.write_text(text)
    print(result["coverage"])
    print(result["contrasts"])


if __name__ == "__main__":
    main()
