"""Audit the fit with discrete convolution, alternate linear solve and table extraction."""

from __future__ import annotations

import argparse
import json
import math
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_ride_precision as pr
else:
    import meal_ride_precision as pr

t, c, m = pr.t, pr.c, pr.m
HASHES = {
    "PMC13792078": "b5d98c0c86578b0f37aaf0e9e37e3587a135a1dc021ab5bc032fafbb0b76de96",
    "PMC6267507": "cc03dc73af377fbc6644619ac02494ecf7fff5096bd70a884dac2145ed18787a",
}


def cnv(u, count, tau):
    """Exact impulse response for k discrete first-order filters in series."""
    a = 1 - math.exp(-1 / tau)
    kernel = np.zeros(len(u))
    for i in range(count, len(u)):
        kernel[i] = math.comb(i - 1, count - 1) * a**count * (1 - a) ** (i - count)
    return np.convolve(u, kernel)[: len(u)]


def design(clock):
    q = clock.condition
    rate = (3.5 + 10.8 * q.watts / q.person["mass"]) / 19.71
    series = np.zeros(121)
    for minute, n in q.bouts:
        for tick in range(minute, minute + n):
            series[tick] = min(rate, 1.5) * min(1.5, max(0.5, clock.rest[tick] / 120))
    return np.column_stack(
        [cnv(series, 1, 4), *[cnv(series, j, 8) for j in (2, 4, 6, 8)]]
    )


def independent():
    if m.digest(m.TRANSFER) != pr.HASH:
        raise ValueError("Unexpected transfer file")
    data = json.loads(m.FIT.read_text())
    checks = t.locked()["primary"]
    external = json.loads(m.TRANSFER.read_text())
    clocks = t.w.simulate()
    x = design(clocks["dublin"])
    b = {}
    for code, signal in (("C", "capillary"), ("G", "sensor")):
        panel = c.PANELS[code]
        idx = np.flatnonzero(panel.time > 30)
        a = x[panel.time[idx]]
        y = (panel.pixels[1, idx] - panel.pixels[0, idx]) * 18.0156 / panel.scale
        b[signal] = np.linalg.solve(a.T @ a + 0.10 * np.eye(5), a.T @ y)
        np.testing.assert_allclose(
            b[signal], data["weights"][signal], rtol=0, atol=6e-9
        )
    for tag, fields in checks.items():
        clock = clocks[tag]
        a = design(clock)
        np.testing.assert_allclose(a, clock.design(), rtol=0, atol=1e-13)
        if "blocks" in fields:
            arm = {
                "filtered_capillary": cnv(a @ b["capillary"], 1, 10),
                "filtered_studio": cnv(clock.effect, 1, 10),
                "sensor": a @ b["sensor"],
            }
            weights = np.array([0.5] + [1.0] * 29 + [0.5]) / 30
            for k, values in arm.items():
                pred = [values[j : j + 31] @ weights for j in range(0, 120, 30)]
                np.testing.assert_allclose(pred, fields[k], rtol=0, atol=6e-9)
        else:
            ts = fields["minutes"]
            pred = (a @ b["capillary"])[ts]
            np.testing.assert_allclose(pred, fields["capillary"], rtol=0, atol=6e-9)

    for signal, arms in t.ARMS.items():
        for field in arms:
            rows = []
            for tag in t.fit.SCHEDULES[signal]:
                if signal == "sensor":
                    target = [
                        a - b
                        for a, b in zip(
                            t.FRANKFURT[tag][1:5],
                            t.FRANKFURT["seated"][1:5],
                            strict=True,
                        )
                    ]
                else:
                    first = 2 if tag == "early" else 4
                    raw = t.DUNEDIN[tag]
                    target = [
                        18.0156 * (raw["active"][i] - raw["seated"][i])
                        for i in range(first, 7)
                    ]
                p = checks[tag].get(field, [0.0] * len(target))
                err = [value - y for value, y in zip(p, target, strict=True)]
                rows.append([sum(map(abs, err)) / len(err), sum(err) / len(err)])
            result = external[signal]["summary"][field]
            np.testing.assert_allclose(
                np.mean(rows, axis=0),
                [result["mae"], result["bias"]],
                rtol=0,
                atol=6e-7,
            )


def check_tables(directory):
    """Optional local check. The exact XML hashes are enforced before parsing."""
    from defusedxml import ElementTree as ET

    def read(key):
        blob = (directory / f"{key}.xml").read_bytes()
        if sha256(blob).hexdigest() != HASHES[key]:
            raise ValueError("Expected archived article " + key)
        doc = ET.fromstring(blob)
        return [
            [" ".join("".join(n.itertext()).split()) for n in row]
            for row in doc.findall(".//table-wrap")[1].findall(".//tr")
        ]

    rows = read("PMC13792078")
    if rows[0][2:6] != ["Control", "Instant", "Delayed", "Breaks"]:
        raise ValueError("Unexpected Frankfurt headers")
    for j, arm in enumerate(("seated", "immediate", "delayed", "breaks")):
        v = [float(rows[i][j + 1].split("±")[0]) for i in range(3, 8)]
        v.append(float(rows[2][j + 2].split("±")[0]))
        np.testing.assert_array_equal(v, t.FRANKFURT[arm])
    rows = read("PMC6267507")
    if rows[1] != ["Sedentary", "Active"] * 2:
        raise ValueError("Unexpected Dunedin headers")
    np.testing.assert_array_equal(
        [int(v[0]) for v in rows[2:]], [0, 15, 30, 45, 60, 90, 120]
    )
    for j, arm in enumerate(("early", "late")):
        for i, label in enumerate(("seated", "active")):
            v = [float(row[1 + 2 * j + i].split()[0]) for row in rows[2:]]
            np.testing.assert_array_equal(v, t.DUNEDIN[arm][label])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--articles", type=Path)
    args = parser.parse_args()
    independent()
    print("Convolution, coefficients, 5 schedules and 6 aggregate pairs agree.")
    if args.articles:
        check_tables(args.articles)
        print("52 source means match two independently parsed Table 2s.")


if __name__ == "__main__":
    main()
