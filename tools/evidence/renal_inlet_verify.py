"""Independently solve in SI units and re-score all MRI inlet grids.

Uses the shared public segment table and CMR volume points. Composes
complex two-port matrices by whole branch. Does not run Node or read
any of the selected load multipliers while fitting the grid.
"""

from __future__ import annotations

import argparse
import itertools
import json
from math import ceil
from pathlib import Path

import numpy as np

from . import renal_wave_verify as digitized

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / "src/human_worldmodel/studio3d/assets"
SEGMENTS = json.loads(
    (ASSETS / "hwm_pulse_data.js")
    .read_text()
    .split("Object.freeze(")[1]
    .split(".map(")[0]
)
VOLUME = json.loads(
    (ASSETS / "hwm_lv_data.js").read_text().split("LVData = ")[1].split(";")[0]
)["volume"]
W = 1j * 2 * np.pi * np.arange(33) * 70 / 60
TIME = np.arange(50, 651, 10)
KIDNEYS = (38, 36)
DENSITY = 1050
ROOT = 5.17 - 0.01 * 15 / 37
TARGET = HERE / "renal_inlet_results.json"
CHILDREN = {i: [j for j, v in enumerate(SEGMENTS, 1) if v[0] == i] for i in range(56)}


def terms(width=None, speed=1):
    branches = {}
    for k, (_, _, cm, b0, b1, v0, v1, R, C) in enumerate(SEGMENTS, 1):
        length = cm / 100
        n = max(2, ceil(length / 0.015), ceil(abs(b0 - b1) / min(b0, b1) / 0.025))
        q = (np.arange(n) + 0.5) / n
        dscale = width / ROOT if k in KIDNEYS and width else 1
        area = np.pi * ((b0 + (b1 - b0) * q) * dscale / 2000) ** 2
        v = (v0 + (v1 - v0) * q) * speed
        dz = length / n
        # Pressure in Pa and volume flow in m^3/s.
        visc = 22 * np.pi * 0.002 * dz / area**2
        z = visc[:, None] + np.outer(DENSITY * dz / area, W)
        y = np.outer(area * dz / (DENSITY * v**2), W)
        e = np.sqrt(z * y)
        f = np.sinc(1j * e / np.pi)
        line = np.empty((n, len(W), 2, 2), complex)
        line[:, :, 0, 0] = line[:, :, 1, 1] = np.cosh(e)
        line[:, :, 0, 1] = z * f
        line[:, :, 1, 0] = y * f
        transfer = line[0]
        for pair in line[1:]:
            transfer = transfer @ pair
        characteristic = DENSITY * v1 * speed / (np.pi * (b1 * dscale / 2000) ** 2)
        branches[k] = (visc.sum(), R * 1e10, C * 1e-10, characteristic, transfer, line)
    return branches


def fraction(branches, multiplier):
    """Equivalent resistances and fraction entering the two distal beds."""
    flows = {}
    resist = {}
    for k in range(55, 0, -1):
        pipe, R, *_ = branches[k]
        if R:
            resist[k] = pipe + R * (multiplier if k in KIDNEYS else 1)
            flows[k] = float(k in KIDNEYS)
        else:
            l, r = CHILDREN[k]
            tot = resist[l] + resist[r]
            flows[k] = (flows[l] * resist[r] + flows[r] * resist[l]) / tot
            resist[k] = pipe + resist[l] * resist[r] / tot
    return flows[1]


def resistance(branches, target):
    if target is None:
        return 1.0
    # Geometric bisection of the scalar steady circuit.
    lo, hi = 0.02, 50.0
    for _ in range(58):
        mid = np.sqrt(lo * hi)
        if fraction(branches, mid) < target:
            hi = mid
        else:
            lo = mid
    return hi


def transfer(branches, ratio, width=None, mm=15.0):
    unit = {}
    imp = {}
    for k in range(55, 0, -1):
        _, R, C, Z, T, _ = branches[k]
        if R:
            if k in KIDNEYS:
                R *= ratio
            a = min(R, Z)
            tip = a + (R - a) / (1 + W * (R - a) * C)
        else:
            ids = CHILDREN[k]
            tip = 1 / (1 / imp[ids[0]] + 1 / imp[ids[1]])
        b = np.stack((tip, np.ones(len(W))), axis=1)
        start = np.einsum("nij,nj->ni", T, b)
        imp[k] = start[:, 0] / start[:, 1]
        unit[k] = b / start[:, 1, None]
    # Pass pressure to the daughter branch and solve for its proximal flow.
    end = {}
    for k, row in enumerate(SEGMENTS, 1):
        q = 1 if k == 1 else end[row[0]][:, 0] / imp[k]
        end[k] = unit[k] * np.asarray(q)[..., None]
    vel = []
    for k in KIDNEYS:
        field = [end[k]]
        M = branches[k][-1]
        for step in reversed(M):
            field.append(np.einsum("nij,nj->ni", step, field[-1]))
        i = mm * len(M) / 37
        m = int(i)
        value = (1 - i + m) * field[-1 - m][:, 1] + (i - m) * field[-2 - m][:, 1]
        d = (5.17 - 0.01 * mm / 37) * (width / ROOT if width else 1)
        # Debit per harmonic, in m^3/s. Divide by m^2, then convert to mm/s.
        vel.append(value * (72 * 70 / 60 * 1e-6) / (np.pi * (d / 2000) ** 2) * 1000)
    return np.stack(vel)


def cmr():
    high = max(VOLUME)
    curve = np.array([high, *VOLUME, high])
    unit = (high - curve) / (high - min(VOLUME))
    prev = np.diff(unit)
    after = np.roll(prev, -1)
    m = np.zeros_like(prev)
    mask = (prev * after) > 0
    m[mask] = 2 * prev[mask] * after[mask] / (prev[mask] + after[mask])
    m = np.r_[m[-1], m]
    k = unit.argmax()
    xs = np.linspace(0, k, 1025)
    j = xs.astype(int)
    z = xs - j
    # Cubic Hermite polynomials, relative to each sample interval.
    d = unit[j + 1] - unit[j]
    y = (
        unit[j]
        + z * m[j]
        + z * z * (3 * d - 2 * m[j] - m[j + 1])
        + z**3 * (m[j] + m[j + 1] - 2 * d)
    )
    return (xs[:-1] + xs[1:]) / 2 / len(prev) * 60 / 70, np.diff(y)


def waveform(events):
    if events is None:
        t, v = cmr()
    else:
        a, b, c, k = events
        z = (np.arange(1024) + 0.5) / 1024
        t = (a + (c - a) * z) * 0.001
        mass = (z * (1 - z) ** ((c - b) / (b - a))) ** k
        v = mass / mass.sum()
    return (np.exp(-np.outer(W, t)) @ v) * np.sinc(np.arange(33) / 33) ** 2


def sample(values):
    phase = np.exp(np.outer(W, TIME * 0.001))
    phase[1:] *= 2
    return np.real(values @ phase)


def agree(x, y):
    np.testing.assert_allclose(x, y, rtol=1e-9, atol=2e-7)


def verify_fixed(rows):
    for name, record in rows.items():
        x = record["inputs"]
        width = x.get("width")
        share = x.get("fraction")
        # The JSON display rounds ratios at nine places. Independently
        # recover both Table 1 inputs from the published measurement units.
        if name not in {"geometry", "constrained", "diagnostic"}:
            if width is not None:
                width = np.sqrt(4 * 413000 / (60 * 253.5 * np.pi))
                agree(width, x["width"])
            if share is not None:
                share = 2 * 413 / (70 * 72)
                agree(share, x["fraction"])
        system = terms(width, x.get("speed", 1))
        ratio = resistance(system, share)
        agree(ratio, record["ratio"])
        spec = waveform(x.get("events", [55, 128, 342, 1.5]))
        combined = transfer(system, ratio, width, x.get("mm", 15)) * spec
        agree(sample(combined), record["curves"])
        for i, site in enumerate(record["sites"]):
            agree(site["meanSpeed"], combined[i, 0].real)
        agree(72.0, record["check"]["total"])
        agree(72.0, record["check"]["volume"])
        print(name, "matched")


def grid():
    sources = list(
        itertools.product(
            (0, 42, 55, 68), (73, 106, 128, 150), (312, 342, 372), (1, 1.5, 2)
        )
    )
    waves = np.stack([waveform(s) for s in sources])
    trees = {}
    params = []
    curves = []
    for d, q, v in itertools.product(
        (4.8, 5.2, 5.6, 6, 6.4), (0.14, 0.17, 0.2, 0.23, 0.26), (0.8, 1, 1.2)
    ):
        if (d, v) not in trees:
            trees[d, v] = terms(d, v)
        tree = trees[d, v]
        ratio = resistance(tree, q)
        agree(fraction(tree, ratio), q)
        H = transfer(tree, ratio, d)
        curves.append(sample(waves[:, None, :] * H[None, :, :]))
        params.extend((d, q, v, *s) for s in sources)
    return np.array(params), np.concatenate(curves)


def verify_scores(truth, report):
    parameters, curves = grid()
    sets = {
        "diagnostic": np.arange(len(curves)),
        "geometry": np.flatnonzero(
            (parameters[:, 2:] == [1, 55, 128, 342, 1.5]).all(axis=1)
        ),
        "constrained": np.flatnonzero((parameters[:, 3] > 0) & (parameters[:, 4] > 73)),
    }
    loss = []
    mae = []
    delay = []
    for p in sorted(truth):
        sse = []
        err = []
        peak = []
        for s, data in truth[p].items():
            y = np.array(data)[:, 1]
            z = curves[:, s]
            sse.append(np.mean((y - z) ** 2, axis=1))
            err.append(np.mean(abs(y - z), axis=1))
            peak.append(10 * abs(z.argmax(axis=1) - y.argmax()))
        loss.append(np.mean(sse, axis=0))
        mae.append(np.mean(err, axis=0))
        delay.append(np.mean(peak, axis=0))
    total = np.sum(loss, axis=0)
    for name, indices in sets.items():
        result = report["main"]["grid"][name]
        target = report["main"]["models"][name]
        j = indices[np.argmin(total[indices])]
        choice = result["pooled"]
        agree(
            parameters[j],
            [choice["width"], choice["fraction"], choice["speed"], *choice["events"]],
        )
        agree(total[j] / len(truth), result["pooledMSE"])
        agree(np.sum(total[indices] <= 1.05 * total[j]), result["nearCount"])
        errors = []
        times = []
        for i, person in enumerate(loss):
            at = indices[(total[indices] - person[indices]).argmin()]
            errors.append(mae[i][at])
            times.append(delay[i][at])
        agree(np.mean(errors), target["mae"])
        agree(np.mean(times), target["peakTimeMAE"])
        print(
            name,
            "independent errors",
            round(float(np.mean(errors)), 5),
            round(float(np.mean(times)), 3),
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    report = json.loads(TARGET.read_text())
    verify_fixed({**report["fixed"], **report["pooled"]})
    verify_scores(
        digitized.data(digitized.read(parser.parse_args().image), "cross"), report
    )
