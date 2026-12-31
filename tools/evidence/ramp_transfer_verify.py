"""Independent implementation of the ramp evaluation.

Read the CSVs with a separate parser, check treadmill fits with a least
squares solver, find cyclic lags by correlation, and enumerate holdouts.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import numpy as np

if __package__:
    from . import joint_power_verify as v
else:
    import joint_power_verify as v

HERE = Path(__file__).resolve().parent
eq = v.equal


def treadmill(archive, result):
    train, _ = v.extract(
        archive, json.loads((HERE / "joint_power_results.json").read_bytes())["quality"]
    )
    slope = np.stack([2 * v.weights(train, s).ravel() - 1 for s in (-1, 1)])
    eq(slope, result["source"]["b"])
    # Resample by explicit interpolation from sample index to sample index.
    j = np.linspace(0, 149, 100)
    k = np.minimum(j.astype(int), 148)
    source = []
    for speed in range(3):
        p = np.stack([v.bench(train, speed, r)[0] for r in (0, -10, 10)])
        source.append(p[..., k] * (k + 1 - j) + p[..., k + 1] * (j - k))
    return np.round(slope, 12)[..., None], source


def load(root, suffix):
    people = []
    records = json.loads((HERE / "ramp_transfer_files.json").read_bytes())["files"]
    wanted = [joint + "PowerZ" + suffix for joint in ("Hip", "Knee", "Ankle")] + [
        "GroundReactionForceZ"
    ]
    for i, record in enumerate(records, 1):
        path = root / f"Subject{i}.zip"
        if hashlib.sha256(path.read_bytes()).hexdigest() != record["sha256"]:
            raise ValueError("Checksum mismatch")
        conditions = []
        with ZipFile(path) as z:
            for task in (
                "Normal level walking",
                "Ramp descent (10deg)",
                "Ramp ascent (10deg)",
            ):

                def fields(kind, i=i, task=task):
                    header, _, raw = z.read(
                        f"Subject{i}/{task} - {kind}.csv"
                    ).partition(b"\n")
                    names = header.decode().strip().split(",")
                    return np.genfromtxt(
                        BytesIO(raw),
                        delimiter=",",
                        usecols=tuple(names.index(f) for f in wanted),
                    ).T

                x, c = fields("means"), fields("cnt")
                if (
                    x.shape != (4, 100)
                    or not np.isfinite([x, c]).all()
                    or c.min() <= 0
                    or not x.any(axis=1).all()
                ):
                    break
                conditions.append(x)
        if len(conditions) == 3:
            people.append(np.stack(conditions))
    return np.stack(people)


def lag(mean):
    f = abs(mean[0, 3])
    r = abs(mean[2, 3])
    sim = np.fft.irfft(np.fft.rfft(r) * np.fft.rfft(f).conj(), n=100)
    return int(sim.argmax())


def predict(base, level, slope, step):
    # The two inputs both start at initial contact, the ascent outcome does not.
    timed = np.column_stack([np.arange(100), (np.arange(100) - step) % 100])
    residual = level - base[0]
    aligned = np.array([residual[:, a] for a in timed.T])
    return {
        "group": base[1:],
        "own": np.array([level[:, a] for a in timed.T]),
        "frozen": base[1:] + slope * aligned,
        "unshifted": base[1:] + slope * residual,
        "full": base[1:] + aligned,
    }


def direct(base, level, slope):
    paths = predict(base, level, slope, 0)
    return {
        name: np.stack([a[0], a[1][:, (np.arange(100) + 64) % 100]])
        for name, a in paths.items()
        if name in ("group", "frozen", "full")
    }


def expect(delta, record):
    eq(delta.mean(), record["delta"])
    eq(len(delta), record["people"])
    eq(np.count_nonzero(delta < 0), record["improved"])
    samples = np.random.default_rng(72101).choice(delta, (10000, len(delta)))
    eq(np.percentile(samples.mean(1), [2.5, 97.5]), [record["low"], record["high"]])


def compare(people, rows, ref):
    goals = people[:, 1:, :3]
    losses = {}
    for name, r in ref["metrics"].items():
        pred = np.stack([x[name] for x in rows])
        e = abs(pred - goals).mean(axis=3)
        losses[name] = e.mean((1, 2))
        eq(e.mean(), r["mae"])
        eq(e.mean(0), r["byCondition"])
        eq(e.mean((0, 1)), r["joint"])
        eq(e.mean((0, 2)), r["direction"])
        for sign, key in [(1, "generation"), (-1, "absorption")]:

            def extreme(t, sign=sign):
                return np.clip(t * sign, 0, None).max(axis=3)

            eq(abs(extreme(pred) - extreme(goals)).mean(), r[key])
    for k, contrast in ref["frozenVs"].items():
        expect(losses["frozen"] - losses[k], contrast)


def evaluate(people, slope, curves, ref):
    n = len(people)
    eq(n, ref["quality"]["complete"])
    paths = []
    lags = []
    pair_lags = []
    own = []
    donor = []
    for i, case in enumerate(people):
        avg = np.delete(people, i, 0).mean(0)
        shift = lag(avg)
        paths.append(predict(avg[:, :3], case[0, :3], slope, shift))
        lags.append(shift)
        rows = []
        for j, peer in enumerate(people):
            if i == j:
                continue
            group = np.delete(people, [i, j], 0).mean(0)
            delay = lag(group)
            pair_lags.append(delay)
            rows.append(
                [
                    abs(
                        predict(group[:, :3], x[0, :3], slope, delay)["frozen"]
                        - case[1:, :3]
                    ).mean()
                    for x in (case, peer)
                ]
            )
        a, b = np.mean(rows, 0)
        own.append(a)
        donor.append(b)
    eq([min(lags), max(lags)], ref["lag"])
    eq([min(pair_lags), max(pair_lags)], ref["pairLag"])
    paired = ref["identity"]
    eq(np.mean(own), paired["own"])
    eq(np.mean(donor), paired["donor"])
    expect(np.subtract(own, donor), paired["ownVsDonor"])
    compare(people, paths, ref["local"])
    for group, item in zip(curves, ref["direct"], strict=True):
        compare(people, [direct(group, x[0, :3], slope) for x in people], item)


def verify(archive, folder):
    ref = json.loads((HERE / "ramp_transfer_results.json").read_bytes())
    b, train = treadmill(archive, ref)
    for name, suffix in [("primary", ""), ("filtered", "_filt")]:
        people = load(folder, suffix)
        evaluate(people, b, train, ref[name])
        print(f"{len(people)} complete people • {name} errors and intervals verified")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    verify(args.archive, args.folder)
