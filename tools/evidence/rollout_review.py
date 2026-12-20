"""Independent calculation of the 60-min HUPA-UCM pulse result.

Uses only raw watch tables in HUPA-UCM v1, CC BY 4.0 (Hidalgo et al.,
10.17632/3hbcscwz44.1). No dependency on the first parser, binning,
forecast, calibration or interval code. Requires NumPy >= 2 and pandas.
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent


def aggregate(z, members, *, with_steps=False):
    days = {}
    for path in members:
        key = path.rsplit("_", 1)[1][:-4]
        raw = z.read(path).decode("utf-8-sig").split("\n", 1)[1].strip()
        if not raw:
            continue
        x = np.fromstring(raw.replace(",", " ").replace(":", " "), sep=" ").reshape(
            (-1, 4)
        )
        stamp = (x[:, :3] @ np.array([3600, 60, 1])).astype("int64")
        values = pd.Series(x[:, 3], index=stamp)
        if "_heart_" in path:
            rates = values[(values >= 35) & (values <= 220)]
            pulses = rates.groupby(level=0).median()
            g = pulses.groupby(pulses.index // 300)
            table = g.median().where(g.size() >= 20)
            column = "pulse"
        else:
            v = values[~values.index.duplicated(keep=False)]
            table = v.where(v >= 0).reindex(np.arange(0, 86400, 60))
            table = table.groupby(table.index // 300).sum(min_count=5)
            column = "steps"
        if key not in days:
            days[key] = pd.DataFrame(index=np.arange(288))
        days[key][column] = table
    frames = []
    for day, d in days.items():
        d.index = pd.date_range(day, periods=288, freq="5min")
        frames.append(d)
    frame = pd.concat(frames).sort_index().asfreq("5min")
    # The last observed 23:55 bin ends at the next midnight. Include
    # that right boundary so the final two-hour endpoint still exists.
    frame = frame.reindex(
        pd.date_range(frame.index[0], periods=len(frame) + 1, freq="5min")
    )
    # Index now identifies forecast origin. Each signal belongs to the
    # preceding left-closed interval, hence shift once before selecting.
    # A session begins at its first valid pulse bin, not the preceding
    # midnight. Require the 2 h history to start within that span.
    first_origin = frame.pulse.first_valid_index() + pd.Timedelta(hours=2)
    paired = frame.notna().all(axis=1).shift(1, fill_value=False)
    pulse = frame.pulse.shift(1)
    valid = (
        (frame.index.minute % 30 == 0)
        & (frame.index >= first_origin)
        & pulse.notna()
        & (pulse.rolling(24).count() >= 18)
    )
    for k in [6, 12, 24]:
        valid &= paired.shift(-k, fill_value=False)
    hist = np.stack(
        [pulse.shift(j)[valid].to_numpy() for j in range(23, -1, -1)], axis=1
    )
    origin = frame.index[valid]
    time = (origin.hour * 60 + origin.minute).to_numpy()
    sample = (
        hist,
        time,
        pulse.shift(-12)[valid].to_numpy(),
        frame.steps.shift(-11)[valid].to_numpy(),
    )
    if with_steps:
        past = np.stack(
            [frame.steps.shift(j)[valid].to_numpy() for j in range(24, 0, -1)], axis=1
        )
        return *sample, past
    return sample


def load(path, *, with_steps=False):
    with ZipFile(path) as z:
        source = defaultdict(list)
        sums = []
        for file in sorted(z.namelist()):
            parts = Path(file).parts
            if "Raw_Data" not in parts or not file.endswith(".csv"):
                continue
            if "_heart_" in file or "_steps_" in file:
                source[parts[2]].append(file)
            elif "_free_style_sensor_" not in file:
                continue
            sums.append(f"{sha256(z.read(file)).hexdigest()} {file}\n")
        digest = sha256("".join(sums).encode()).hexdigest()
        if digest != "45713b9d9a1cedcfb2b81ab5520b08bc06d8cee0d6c03f161ca235c0687598bf":
            raise ValueError("unexpected content")
        return [aggregate(z, v, with_steps=with_steps) for v in source.values()]


def recurrent(params, hist, clock):
    """Full-precision direct transition for the pulse-only, no-events branch."""
    opt = {k: np.asarray(a, dtype=np.float64) for k, a in params.items()}
    w = opt["state.weight_ih_l0"]
    u = opt["state.weight_hh_l0"]
    n = len(hist)
    state = np.zeros((n, u.shape[1]))
    z = np.zeros((n, w.shape[1]))
    z[:, 20:] = 1
    for i in range(36):
        phi = (clock + (i - 24) * 5) * np.pi / 720
        z[:, 0] = np.sin(phi)
        z[:, 1] = np.cos(phi)
        present = np.isfinite(hist[:, i]) if i < 24 else np.zeros(n, bool)
        if i < 24:
            z[present, 17] = (hist[present, i] - 75) / 15
        z[:, 19] = present
        z[:, 21] = np.where(present, 0, np.minimum(1, z[:, 21] + 1 / 24))
        sensors = z @ w.T + opt["state.bias_ih_l0"]
        memory = state @ u.T + opt["state.bias_hh_l0"]
        r, g, _ = np.split(sensors + memory, 3, axis=1)
        reset = 0.5 + 0.5 * np.tanh(r / 2)
        keep = 0.5 + 0.5 * np.tanh(g / 2)
        trial = np.tanh(sensors[:, -u.shape[1] :] + reset * memory[:, -u.shape[1] :])
        state = trial + keep * (state - trial)
    return hist[:, -1] + 15 * (state @ opt["read.weight"][1] + opt["read.bias"][1])


def check(rows, net, trial):
    if len(rows) != 25:
        raise ValueError("cohort mismatch")
    by_person = []
    total = 0
    for h, t, y, steps in rows:
        total += len(y)
        yhat = np.mean([recurrent(m, h, t) for m in net], axis=0)
        by_person.append((np.abs(y - yhat), steps >= 300))
    assert total == trial["counts"]["windows"], total
    eligible = []
    for i, (errors, active) in enumerate(by_person):
        if active.sum() < 5:
            continue
        others = [pair[0] for j, pair in enumerate(by_person) if j != i]
        weights = np.concatenate([np.full(len(v), 1 / len(v)) for v in others])
        radius = np.quantile(
            np.concatenate(others), 0.90, method="inverted_cdf", weights=weights
        )
        hit = errors <= radius
        eligible.append(
            [
                len(errors),
                active.sum(),
                errors.mean(),
                errors[active].mean(),
                hit.mean(),
                hit[active].mean(),
                radius * 2,
            ]
        )
    df = np.asarray(eligible)
    ref = trial["primary"]["300"]["60"]
    assert len(df) == ref["people"]
    assert list(df[:, :2].sum(0)) == [ref["origins"], ref["high_origins"]]
    a, b = ref["all"], ref["high"]
    target = [
        a["mae"],
        b["mae"],
        a["pooled"]["coverage"],
        b["pooled"]["coverage"],
        b["pooled"]["width"],
    ]
    np.testing.assert_allclose(df[:, 2:].mean(0), target, rtol=0, atol=2e-5)
    assert np.sum(df[:, 5] < df[:, 4]) == ref["pooled_gap_pp"]["lower"]
    print("reproduced, participants", len(df), "coverage", df[:, 4:6].mean(axis=0))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    args = p.parse_args()
    trial = json.loads((HERE / "rollout_hupa.json").read_text())
    net = json.loads((HERE / "rollout_fit.json").read_text())["net"]
    check(load(args.archive), net, trial)


if __name__ == "__main__":
    main()
