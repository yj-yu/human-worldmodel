"""Sleep Cassette slow-wave activity vs the browser's Process S.

See SLEEP.md for the locked analysis. The EDF reader is intentionally
specific to the two Sleep Cassette file types, not a general EDF reader.
Never write per-subject results into the repository or the browser bundle.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

if __package__:
    from .ergometry import DYNAMICS, verify
else:
    from ergometry import DYNAMICS, verify

SUMS = "1bc88e19e2e921f7851d7cf61e31ceb8f6d670211ca546a323e9db5a77525edf"
FLOOR = 0.30479484
CHANNELS = ("Fpz-Cz", "Pz-Oz")
SAMPLE_RATE = 100
SECONDS = 30
SAMPLES = SAMPLE_RATE * SECONDS
WINDOW = 2 * 3600 // SECONDS
LIMIT = 3 * WINDOW
SLEEP = "1234R"
TAL = re.compile(rb"\+(\d+)\x15(\d+)\x14(Sleep stage [W1234R?]|Movement time)\x14\x00")


def index(directory):
    """Build a local manifest from the authenticated version of SHA256SUMS."""
    rows = verify(directory / "SHA256SUMS.txt", SUMS).decode("ascii").splitlines()
    out = {}
    for row in rows:
        digest, key = row.split()
        if key == "SC-subjects.xls" or re.fullmatch(
            r"sleep-cassette/SC4[0-9]{2}[12][A-Z0-9]{2}-(Hypnogram|PSG)\.edf", key
        ):
            out[key] = digest
    if len(out) != 307:
        raise ValueError("Unexpected Sleep Cassette manifest")
    return out


def records(directory, files):
    import xlrd  # Only needed to read the source workbook.

    book = xlrd.open_workbook(
        file_contents=verify(directory / "SC-subjects.xls", files["SC-subjects.xls"])
    )
    sheet = book.sheet_by_index(0)
    if sheet.row_values(0) != ["subject", "night", "age", "sex (F=1)", "LightsOff"]:
        raise ValueError("Unexpected SC worksheet columns")
    for i in range(1, sheet.nrows):
        code, night, age, _, lights = sheet.row_values(i)
        prefix = f"sleep-cassette/SC4{int(code):02d}{int(night)}"
        keys = [k for k in files if k.startswith(prefix)]
        (psg,) = [k for k in keys if k.endswith("-PSG.edf")]
        (labels,) = [k for k in keys if k.endswith("-Hypnogram.edf")]
        yield int(code), int(age), round(lights * 86400), psg, labels


def annotations(blob, *, allow_gaps=False):
    """Decode 30 s labels. Telemetry gaps, when allowed, remain unscored."""
    if (
        blob[192:197] != b"EDF+C"
        or int(blob[184:192]) != 512
        or int(blob[252:256]) != 1
    ):
        raise ValueError("Invalid Sleep Cassette annotation header")
    events = blob[512:]
    if not events.startswith(b"+0\x14\x14\x00") or len(events) != 2 * int(
        blob[472:480]
    ):
        raise ValueError("Invalid EDF+ record")
    cursor = 5
    stages = []
    for m in TAL.finditer(events):
        onset, duration, label = m.groups()
        gap = int(onset) - len(stages) * SECONDS
        if (
            cursor != m.start()
            or gap < 0
            or gap % SECONDS
            or (gap and not allow_gaps)
            or int(duration) % SECONDS
        ):
            raise ValueError("Non-contiguous stage annotations")
        stages.extend("?" * (gap // SECONDS))
        cursor = m.end()
        key = "M" if label == b"Movement time" else label[-1:].decode("ascii")
        stages.extend([key] * (int(duration) // SECONDS))
    if not stages or events[cursor:].strip(b"\x00"):
        raise ValueError("Unknown stage annotation")
    return "".join(stages)


def eeg_records(blob):
    """Decode both 30 s and 60 s records into aligned 30 s epochs."""
    n = int(blob[236:244])
    duration = int(blob[244:252])
    if (
        int(blob[252:256]) != 7
        or int(blob[184:192]) != 2048
        or duration not in (30, 60)
    ):
        raise ValueError("Unexpected PSG layout")

    def fields(offset, width):
        loc = 256 + offset * 7
        return [
            blob[p : p + width].strip().decode("ascii")
            for p in range(loc, loc + 7 * width, width)
        ]

    if fields(0, 16)[:2] != ["EEG " + c for c in CHANNELS] or fields(96, 8)[:2] != [
        "uV",
        "uV",
    ]:
        raise ValueError("Unexpected EEG derivations or units")
    counts = [int(x) for x in fields(216, 8)]
    length = SAMPLE_RATE * duration
    if counts[:2] != [length, length] or len(blob) != 2048 + 2 * n * sum(counts):
        raise ValueError("Unexpected PSG record length")
    matrix = np.frombuffer(blob, dtype="<i2", offset=2048).reshape(n, sum(counts))
    bounds = [[float(x) for x in fields(k, 8)[:2]] for k in (104, 112, 120, 128)]
    # The long records store two consecutive epochs of the first
    # derivation before both epochs of the second, not interleaved.
    pairs = matrix[:, : 2 * length].reshape(n, 2, -1, SAMPLES).swapaxes(1, 2)
    return pairs.reshape(-1, 2, SAMPLES), np.array(bounds).T


def epoch_index(header, lights):
    h, m, s = map(int, header[176:184].split(b"."))
    delay = (lights - (h * 3600 + m * 60 + s)) % 86400
    if delay % SECONDS:
        raise ValueError("Lights off does not align to an epoch")
    return delay // SECONDS


def power(samples, bounds, summary=None):
    """Absolute 0.75–4.5 Hz power per artifact-screened epoch in µV²."""
    from scipy.signal import welch

    lo, hi, low, high = bounds
    if lo >= hi or low >= high:
        raise ValueError("Invalid signal scaling")
    clean = (samples.min(axis=1) > low) & (samples.max(axis=1) < high)
    uv = (samples.astype(np.float64) - low) * ((hi - lo) / (high - low)) + lo
    extent = np.ptp(uv, axis=1)
    clean &= (extent >= 5) & (extent <= 300)
    freq, spectrum = welch(
        uv,
        fs=SAMPLE_RATE,
        window="hann",
        nperseg=400,
        noverlap=200,
        detrend="constant",
        scaling="density",
    )
    slow = spectrum[:, (freq >= 0.75) & (freq <= 4.5)].sum(axis=1) * (freq[1] - freq[0])
    if summary is not None:
        # One-Hz columns [1,2), ..., [19,20) using 0.25-Hz Welch bins.
        # Pool in power space including all scored stages, even wake.
        bands = (
            spectrum[:, (freq >= 1) & (freq < 20)].reshape(len(samples), 19, 4).sum(2)
            * 0.25
        )
        summary.append(np.where(clean[:, None], np.column_stack([slow, bands]), np.nan))
    return np.where(clean, slow, np.nan)


def drives(stage_lists):
    """Send only scored stage sequences to the production process."""
    script = """
    require(process.argv[1]);
    const D = globalThis.HWMStudio.Dynamics;
    const sequences = JSON.parse(require('fs').readFileSync(0, 'utf8'));
    console.log(JSON.stringify(sequences.map(stages => {
      let level = D.sleepStart;
      return Array.from(stages, label => {
        if(!'1234WR'.includes(label)) throw Error('Unscored epoch');
        const asleep = label !== 'W';
        const mid = D.sleepStep(level, 15 / 3600, asleep);
        level = D.sleepStep(mid, 15 / 3600, asleep);
        return mid;
      });
    })));
    """
    out = subprocess.run(
        ["node", "-e", script, str(DYNAMICS)],
        input=json.dumps(stage_lists),
        text=True,
        check=True,
        capture_output=True,
    )
    return json.loads(out.stdout)


def eligible(directory, split):
    """Yield EEGs from one partition, keeping each person's nights together."""
    files = index(directory)
    for code, age, lights, psg, labels in records(directory, files):
        if code % 2 != split:
            continue
        label_data = verify(directory / labels, files[labels])
        stages = annotations(label_data)
        start = epoch_index(label_data, lights)
        anchor = stages.find("2", start)
        blob = verify(directory / psg, files[psg])
        if label_data[168:184] != blob[168:184]:
            raise ValueError("Mismatched EEG and hypnogram clocks")
        samples, bounds = eeg_records(blob)
        if anchor < 0 or min(len(samples), len(stages)) < anchor + LIMIT:
            yield code, None
            continue
        seq = stages[anchor : anchor + LIMIT]
        if set(seq) - set("1234RW"):
            yield code, None
            continue
        yield code, (seq, samples[anchor : anchor + LIMIT], bounds)


def window_stats(slow, stages, pressure):
    """Require 15 minutes of usable non-REM data in each two-hour window."""
    if len(stages) != LIMIT or set(stages) - set("1234RW"):
        raise ValueError("Invalid scoring interval")
    nrem = np.array([c in "1234" for c in stages])
    clean = nrem & np.isfinite(slow)
    if clean.reshape(3, -1).sum(1).min() < 30:
        return None
    means = np.where(clean, [slow, pressure], np.nan).reshape(2, 3, -1)
    raw = np.nanmean(means, axis=2)
    if np.any(raw[:, 0] <= 0):
        raise ValueError("Invalid first-window means")
    return raw[:, 1:] / raw[:, :1]


def partition(directory, split, tracks=None):
    plan = []
    for code, payload in eligible(directory, split):
        if payload is None:
            plan.append((code, None, None))
            continue
        stages, samples, bounds = payload
        traces = [] if tracks is not None else None
        values = [power(samples[:, ch, :], bounds[ch], traces) for ch in range(2)]
        if tracks is not None:
            tracks[code].append(night_profile(stages, traces))
        plan.append((code, stages, values))
    inputs = [stages for _, stages, _ in plan if stages is not None]
    trajectory = iter(drives(inputs))
    observed = [defaultdict(list) for _ in CHANNELS]
    rejected = [Counter() for _ in CHANNELS]
    for code, stages, values in plan:
        if stages is None:
            for counts in rejected:
                counts["incomplete"] += 1
            continue
        pressure = next(trajectory)
        for ch in range(2):
            ratios = window_stats(values[ch], stages, pressure)
            if ratios is None:
                rejected[ch]["insufficient"] += 1
            else:
                observed[ch][code].append(ratios)
    out = []
    for results, counts in zip(observed, rejected, strict=True):
        n = sum(len(nights) for nights in results.values())
        if n + sum(counts.values()) != len(plan):
            raise ValueError("Failed to account for all recordings")
        out.append(
            {
                "people": len(results),
                "nights": n,
                "incomplete": counts["incomplete"],
                "insufficient": counts["insufficient"],
                "totalPeople": len({k for k, _, _ in plan}),
                "totalNights": len(plan),
            }
        )
    return out, observed


def estimate(people):
    """Minimize squared residuals giving each person equal weight."""
    numerator = denominator = 0.0
    for nights in people.values():
        y, x = np.moveaxis(np.asarray(nights), 1, 0)
        numerator += np.mean((y - x) * (1 - x))
        denominator += np.mean((1 - x) ** 2)
    if denominator == 0:
        raise ValueError("No variation in predictions")
    return round(float(np.clip(numerator / denominator, 0, 1)), 8)


def scores(people):
    """Return signed and absolute error in percentage points of bin one."""
    per_person = []
    for nights in people.values():
        y, s = np.moveaxis(np.asarray(nights), 1, 0)
        calibrated = FLOOR + (1 - FLOOR) * s
        rows = np.stack([y, np.ones_like(y), s, calibrated], axis=1)
        # Average the errors (not just the predictions) over the person's
        # eligible nights before drawing bootstrap resamples.
        errors = rows[:, 1:] - y[:, None, :]
        per_person.append(
            (
                rows.mean(0),
                errors.mean((0, 2)),
                np.abs(errors).mean((0, 2)),
            )
        )
    means, bias, losses = [100 * np.array(col) for col in zip(*per_person, strict=True)]
    rng = np.random.default_rng(314159)
    ids = rng.integers(len(losses), size=(5000, len(losses)))
    change = losses[:, 2:3] - losses[:, :2]
    ci = np.percentile(change[ids].mean(axis=1), [2.5, 97.5], axis=0).T
    return {
        "curves": np.round(means.mean(0), 2).tolist(),
        "bias": np.round(bias.mean(0), 2).tolist(),
        "mae": np.round(losses.mean(0), 2).tolist(),
        "change": np.round(change.mean(0), 2).tolist(),
        "interval": np.round(ci, 2).tolist(),
        "improved": (change < 0).sum(0).tolist(),
    }


def evaluate(directory):
    counts, test = partition(directory, 1)
    return [
        summary | scores(results) for summary, results in zip(counts, test, strict=True)
    ]


def night_profile(stages, traces):
    """One complete night in ten-minute steps, kept in memory only."""
    if len(stages) != LIMIT or set(stages) - set("1234RW"):
        raise ValueError("Incomplete night")
    stage = np.array(
        [[c in label for label in ("W", "1", "2", "34", "R")] for c in stages]
    )
    share = stage.reshape(36, 20, 5).mean(1)
    spectra = np.array(traces).reshape(2, 36, 20, 20)
    counts = np.isfinite(spectra[:, :, :, 0]).sum(2)
    mean = np.nansum(spectra, axis=2) / np.maximum(counts[:, :, None], 1)
    return share, np.where(counts[:, :, None] >= 10, mean, np.nan)


def equal_people(nights):
    """Average a repeated visit only where it has valid EEG data."""
    share, spectrum = [np.asarray(rows) for rows in zip(*nights, strict=True)]
    count = np.isfinite(spectrum).sum(0)
    avg = np.nansum(spectrum, axis=0) / np.maximum(1, count)
    return share.mean(0), np.where(count > 0, avg, np.nan)


def cohort(tracks, ages, lo, hi):
    ids = [code for code in tracks if lo <= ages[code] <= hi]
    means = [equal_people(tracks[code]) for code in ids]
    share, power = [np.asarray(rows) for rows in zip(*means, strict=True)]
    count = np.isfinite(power[:, :, :, 0]).sum(0)
    if count.min() < 10:
        raise ValueError("Insufficient contributors to release a cell")
    average = np.nanmean(power, axis=0)
    if (average <= 0).any() or not np.isfinite(average).all():
        raise ValueError("Invalid EEG power")
    # Levels in tenths of dB re 1 µV². Only take log after averaging.
    return {
        "ages": [min(ages[i] for i in ids), max(ages[i] for i in ids)],
        "people": len(ids),
        "nights": sum(len(tracks[i]) for i in ids),
        "stage": np.round(100 * share.mean(0), 2).tolist(),
        "count": count.tolist(),
        "slow": np.round(average[:, :, 0], 1).tolist(),
        "bands": np.rint(100 * np.log10(average[:, :, 1:])).astype(int).tolist(),
    }


def report(directory):
    tracks = defaultdict(list)
    ages = {k: age for k, age, *_ in records(directory, index(directory))}
    train_counts, train = partition(directory, 0, tracks)
    if estimate(train[0]) != FLOOR:
        raise ValueError("Sleep Cassette fit changed")
    test_counts, test = partition(directory, 1, tracks)
    summaries = [c | scores(p) for c, p in zip(test_counts, test, strict=True)]
    age_ranges = [(25, 101), (25, 39), (40, 69), (70, 101)]
    return {
        "floor": FLOOR,
        "fit": train_counts[0],
        "evaluation": summaries,
        "cohorts": [cohort(tracks, ages, *group) for group in age_ranges],
    }


def encode(result):
    return (
        "/* Aggregate derivatives of PhysioNet Sleep-EDF Expanded v1.0.0, "
        "DOI 10.13026/C2X676 (ODC-By 1.0).\n"
        " * Generated with tools/evidence/sleep.py. See tools/evidence/SLEEP.md. */\n"
        "globalThis.HWMStudio.SleepData=Object.freeze("
        + json.dumps(result, allow_nan=False, separators=(",", ":"))
        + ");\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    actions = parser.add_mutually_exclusive_group(required=True)
    actions.add_argument("--fit", action="store_true")
    actions.add_argument("--evaluate", action="store_true")
    actions.add_argument("--check", action="store_true")
    actions.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if args.write or args.check:
        result = report(args.directory)
        js = encode(result)
        target = DYNAMICS.with_name("hwm_sleep_data.js")
        if args.check:
            if target.read_text(encoding="utf-8") != js:
                raise SystemExit("Sleep data differ, inspect the source and method")
        else:
            target.write_text(js, encoding="utf-8")
        for group in result["cohorts"]:
            print(
                group["ages"], group["people"], group["nights"], np.min(group["count"])
            )
        return
    if args.evaluate:
        print(json.dumps(evaluate(args.directory), allow_nan=False))
        return
    counts, train = partition(args.directory, 0)
    fitted = estimate(train[0])
    print(json.dumps({"even": counts, "floor": fitted}, indent=2))
    if fitted != FLOOR:
        raise ValueError("Sleep Cassette fit changed")


if __name__ == "__main__":
    main()
