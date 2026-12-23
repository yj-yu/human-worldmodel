"""Apply the frozen pulse comparison to MIT-BIH polysomnography.

Moody (1999), doi:10.13026/C23K5S. The database is available under
ODC-By 1.0. No raw recordings or subject results are distributed.
See NIGHT_PULSE_EXTERNAL_PLAN.md.
"""

from __future__ import annotations

import argparse
import json
import re
from itertools import pairwise
from pathlib import Path

import numpy as np

if __package__:
    from . import night_pulse_data as data
    from . import night_pulse_study as study
else:
    import night_pulse_data as data
    import night_pulse_study as study

SOURCE = "https://physionet.org/files/slpdb/1.0.0/"
MANIFEST = "c07dc13222cbf509d0efc8b598b31b69b71357141f97562ddc97ade72341a7ac"
OUTPUT = data.HERE / "night_pulse_external.json"


def records(directory, fetch=False):
    def get(key, digest):
        return data.fetch_file(directory, key, digest, fetch, source=SOURCE)

    files = {
        key: digest
        for digest, key in (
            s.split() for s in get("SHA256SUMS.txt", MANIFEST).decode().splitlines()
        )
    }
    keys = get("RECORDS", files["RECORDS"]).decode().split()
    groups = {}
    for key in keys:
        found = re.fullmatch(r"slp([0-9]+)[a-z]?", key)
        if not found:
            raise ValueError("Unexpected public record key")
        for ext in (".hea", ".ecg", ".st"):
            get(key + ext, files[key + ext])
        groups.setdefault(found[1], []).append(directory / key)
    if len(groups) != 16 or len(keys) != 18:
        raise ValueError("Unexpected segment grouping")
    return list(groups.values())


# First token is the stage. Later tokens are events. M or MT alone
# is movement time. Some auxiliary fields have NUL padding.
STAGE = {"W": 0, "1": 1, "2": 2, "3": 3, "4": 3, "R": 4, "M": -1, "MT": -1}


def stage_grid(sample, note, period, epochs):
    out = np.full(epochs, -1, dtype=np.int8)
    previous = -1
    for t, raw in zip(sample, note, strict=True):
        i = round(int(t) / period)
        # 13 initial annotations are at sample one. The next is on
        # the 30-second boundary, as are all other starts.
        if (
            i < 0
            or i <= previous
            or t - i * period not in (0, 1)
            or (t % period and t != 1)
        ):
            raise ValueError("Unexpected epoch alignment")
        previous = i
        key = raw.split("\x00")[0].split()[0]
        if key not in STAGE:
            raise ValueError("Unknown stage")
        if i < epochs:
            out[i] = STAGE[key]
    return out


def bins(samples, fs, length, stages, *, deep4=0):
    """Median of interval rates and a beat-count sensitivity check."""
    if fs != 250 or len(samples) < 2 or not np.all(np.diff(samples) > 0):
        raise ValueError("Expected increasing reviewed ECG beats at 250 Hz")
    period = fs * data.SECONDS
    epochs = len(stages)
    if epochs * period > length:
        raise ValueError("Truncated interval")
    edges = np.searchsorted(samples, np.arange(epochs + 1) * period)
    rates = 60 * fs / np.diff(samples)
    median = np.full(epochs, np.nan)
    count = median.copy()
    for i, (lo, hi) in enumerate(pairwise(edges)):
        if hi > lo:
            count[i] = 2 * (hi - lo)
        if hi > max(1, lo):
            median[i] = np.median(rates[max(1, lo) - 1 : hi - 1])

    def series(values):
        labels = np.full(data.EPOCHS, -1, dtype=np.int8)
        bpm = np.full(data.EPOCHS, np.nan)
        labels[:epochs] = stages
        bpm[:epochs] = values
        return data.Night(labels, bpm, samples=int(edges[-1]), deep4=int(deep4))

    return series(median), series(count)


def read(key):
    import wfdb
    from wfdb.io.annotation import is_qrs

    header = wfdb.rdheader(str(key))
    annotation = wfdb.rdann(str(key), "st")
    ecg = wfdb.rdann(str(key), "ecg", return_label_elements=["label_store"])
    period = int(header.fs * data.SECONDS)
    epochs = min(data.EPOCHS, int(header.sig_len // period))
    stages = stage_grid(annotation.sample, annotation.aux_note, period, epochs)
    beats = ecg.sample[np.asarray(is_qrs)[ecg.label_store]]
    deep4 = sum(
        t < epochs * period and raw.split("\x00")[0].split()[0] == "4"
        for t, raw in zip(annotation.sample, annotation.aux_note, strict=True)
    )
    return bins(beats, header.fs, header.sig_len, stages, deep4=deep4), int(
        header.sig_len // period
    )


def evaluate(directory, fetch=False):
    fit = study.frozen()
    items = [[read(key) for key in segment] for segment in records(directory, fetch)]
    paths = study.m.bank()
    pop = study.m.population(paths)
    w = fit["fits"]
    offsets = study.draw_offsets(paths, w["stage"])
    coeff = fit["contrasts"]["bpm"]
    report = {}
    for name, index, method in (("first", 0, 0), ("last", -1, 0), ("count", 0, 1)):
        group = [r[index][0][method] for r in items]
        raw = [r[index][1] for r in items]
        summary = {
            "record_minutes": {
                "min": min(raw) / 2,
                "max": max(raw) / 2,
                "available": sum(raw) / 2,
                "capped": sum(min(x, data.EPOCHS) for x in raw) / 2,
            },
            "coverage": data.coverage(group),
            "forecast": study.forecast(
                group, w, pop, offsets if name == "first" else None
            ),
            "contrast": study.contrast_scores(group, coeff, 1),
        }
        if name == "first":
            summary.update(
                one_minute=study.forecast(group, w, pop, anchor=2),
                earlier=study.forecast(group, w, pop, shift=-1),
                later=study.forecast(group, w, pop, shift=1),
                ten_bins=study.contrast_scores(group, coeff, 10),
                display=study.display(group, coeff),
            )
        report[name] = summary
    return study.rounded(report)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--fetch", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    report = evaluate(args.directory, args.fetch)
    text = json.dumps(report, indent=2, allow_nan=False) + "\n"
    if args.check:
        if text != OUTPUT.read_text():
            raise SystemExit("External pulse check changed")
    else:
        OUTPUT.write_text(text)
    for name, r in report.items():
        print(name, r["record_minutes"], r["coverage"])
        print(r["forecast"]["mae"]["bpm"])
        print("sleep minus wake", r["contrast"]["sleep"])


if __name__ == "__main__":
    main()
