"""Score the locked fifth-event trajectories without refitting."""

from __future__ import annotations

import argparse
import hashlib
import itertools
import json
from pathlib import Path

import numpy as np

from . import exposure_carryover as m
from . import exposure_profiles as p
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
LOCK = "ee9c5ceafbb934f6e07629bf68dd8d11c4d719dc"
DIGEST = "f9447a870592c562c5fc2d2b168609b4785139f7905661f6d7ba77dbb94cde92"
# Linear panels, excluding log insets. All symbols had sufficient visible
# contour to locate their center. Positions include partially covered marks.
Y = {
    0: [
        2781,
        2400,
        1799,
        1533,
        1408,
        1357,
        1393,
        1534,
        1682,
        2082,
        2279,
        2397,
        2532,
        2757,
    ],
    2: [276, 248, 172, 132, 114, 118, 130, 142, 160, 181, 202, 224, 250, 274],
    3: [1143, 1027, 656, 515, 505, 543, 588, 634, 713, 850, 943, 1046, 1142],
}
COLUMNS = (*m.PROJECTIONS, *m.EMPIRICAL, "reference")
SHIFTS = (-1, 0, 1)


def locked(path=m.OUT):
    b = path.read_bytes()
    if hashlib.sha256(b).hexdigest() != DIGEST:
        raise ValueError("Changed forecasts")
    d = json.loads(b)
    if d["plan"] != m.PLAN or d["deviation"] != m.DEVIATION:
        raise ValueError("Protocol changed")
    return d


def measured(i, shifts=(0, 0, 0, 0)):
    if len(shifts) != 4 or not set(shifts) <= set(SHIFTS):
        raise ValueError("Invalid reading shift")
    clock = np.array(p.CLOCK[i])
    mark = np.array(Y[i], dtype=float)
    if not np.array_equal(mark[np.searchsorted(clock, m.REVEAL)], m.EARLY[i]):
        raise ValueError("Changed early readings")
    _, _, _, zero, scale, margin = p.CAL[i]
    mark[np.searchsorted(clock, m.REVEAL)] += margin * np.array(shifts[:3])
    mark[clock > 2] += margin * shifts[3]
    if np.any(mark >= zero):
        raise ArithmeticError("Nonpositive concentration")
    return (zero - mark) / scale


def metrics(clock, actual, predicted):
    valid = (clock > 2) & (clock <= 24) & np.isfinite(actual)
    if valid.sum() < 4 or 24 not in clock[valid]:
        raise ValueError("Incomplete publication")
    x = np.array(predicted)
    if (
        not np.isfinite(x).all()
        or np.min(actual[valid]) <= 0
        or np.min(x) <= 0
        or x.shape != actual.shape
    ):
        raise ValueError("Invalid comparison")
    error = x[valid] - actual[valid]
    mean_abs = np.mean(abs(error))
    f = np.mean(abs(np.log(x[valid] / actual[valid])))
    return {
        "mae": mean_abs,
        "normalized": mean_abs / np.nanmax(actual),
        "factor": np.exp(f),
        "bias": np.mean(error),
        "last": error[-1],
        "before6": abs(error[clock[valid] <= 6]).mean(),
        "after6": abs(error[clock[valid] > 6]).mean(),
    }


def group(cases):
    out = {}
    for name in COLUMNS:
        rows = [r["scores"][name] for r in cases.values()]
        out[name] = {
            k: np.exp(np.mean(np.log([r[k] for r in rows])))
            if k == "factor"
            else np.mean([r[k] for r in rows])
            for k in rows[0]
        }
    return out


def better(scores):
    return bool(
        all(
            scores["trough"][field] < scores[base][field]
            for base in ("published", "two")
            for field in ("normalized", "factor")
        )
    )


def changes(clock, y, models):
    r = {k: metrics(clock, y, models[k]) for k in ("trough", "two", "published")}

    def contrast(name):
        row = r["trough"]
        other = r[name]
        return [
            row["normalized"] - other["normalized"],
            np.log(row["factor"] / other["factor"]),
        ]

    return [*contrast("two"), *contrast("published")]


def stress(i, case):
    other = case["variants"]
    h = np.array(case["hours"])
    delta = []
    for changeset in itertools.product(SHIFTS, repeat=4):
        y = measured(i, changeset)
        f = other[m.tag(changeset[:3])] if any(changeset[:3]) else case
        np.testing.assert_allclose(y[h == 2], f["plasma"]["carry"][0], atol=1e-7)
        delta.append(changes(h, y, f["plasma"]))
    return np.array(delta)


def bounds(arrays):
    # Cartesian product of reading settings across papers. Counts are
    # descriptive, not independent draws or a probability of superiority.
    n = len(arrays)
    if not 1 <= n <= 3:
        raise ValueError("Reading scenarios")
    combined = arrays[0]
    for a in arrays[1:]:
        combined = (combined[:, None, :] + a[None, :, :]).reshape(-1, 4)
    combined = combined / n
    return {
        "settings": len(combined),
        "pass": int((combined < 0).all(axis=1).sum()),
        "wins_vs_two": [int(n) for n in (combined[:, :2] < 0).sum(axis=0)],
        "min": combined.min(axis=0),
        "max": combined.max(axis=0),
    }


def analyze():
    f = locked()
    cases = {}
    sensitivity = {}
    for i in Y:
        k = p.IDS[i]
        case = f["predictions"][k]
        t, control = p.series(i)
        if (
            not np.array_equal(t, case["hours"])
            or case["source"] != p.SHA["fi" + k + ".pdf"]
        ):
            raise ValueError("Changed sampling plan")
        obs = measured(i)
        forecasts = {**case["plasma"], "reference": control}
        scores = {name: metrics(t, obs, curve) for name, curve in forecasts.items()}
        delta = stress(i, case)
        sensitivity[k] = delta
        row = {
            "n_future": int(sum(t > 2)),
            "observed": obs,
            "scores": scores,
            "pass": better(scores),
            "reading": bounds([delta]),
            "differences": delta,
        }
        if "fed" in case:
            side = {**case["fed"]["plasma"], "reference": control}
            row["fed"] = {name: metrics(t, obs, curve) for name, curve in side.items()}
        cases[k] = row

    def summary(cases):
        mean = group(cases)
        return {
            "scores": mean,
            "pass": len(cases) >= 2 and better(mean),
            "reading": bounds([sensitivity[k] for k in cases]),
        }

    return simplify(
        {
            "lock": LOCK,
            "sha256": DIGEST,
            "deviation": m.DEVIATION,
            "cases": cases,
            "all": summary(cases),
            "other_two": summary({k: v for k, v in cases.items() if k != p.IDS[0]}),
        },
        8,
    )


def verify_pdfs(folder):
    """Check visible symbol support against the pinned linear panels.

    This tests registration, not uniqueness. Adjacent black comparator
    symbols cover some of the colored markers. In particular an SD cap is
    directly above the red square at the evogliptin trough.
    """
    import pymupdf as pdf

    locations = []
    for i, positions in Y.items():
        file = folder / ("fi" + p.IDS[i] + ".pdf")
        if hashlib.sha256(file.read_bytes()).hexdigest() != p.SHA[file.name]:
            raise ValueError("Changed article")
        ref, x0, speed, *_ = p.CAL[i]
        with pdf.open(file) as doc:
            z = pdf.Pixmap(doc, ref)
            if z.colorspace.n == 4:
                z = pdf.Pixmap(pdf.csRGB, z)
            rgb = np.frombuffer(z.samples, dtype=np.uint8).reshape(
                z.height, z.width, z.n
            )
        w = {0: 44, 2: 7, 3: 14}[i]
        for h, y in zip(p.CLOCK[i], positions, strict=True):
            x = round(x0 + speed * h)
            xx = np.arange(max(x - w, 0), min(x + w + 1, z.width))
            yy = np.arange(max(y - w, 0), min(y + w + 1, z.height))
            r, g, b = (
                rgb[yy[0] : yy[-1] + 1, xx[0] : xx[-1] + 1]
                .astype(np.int16)
                .transpose(2, 0, 1)
            )
            dx = abs(xx - x)
            dy = yy[:, None] - y
            if i == 0:
                radius = abs(dy) + dx
                symbol = (radius >= 21) & (radius <= 42)
                match = (abs(r - 128) < 16) & (abs(r - g) < 12) & (abs(r - b) < 12)
            else:
                symbol = (
                    ((abs(dy) <= 14) & (dx <= 14))
                    if i == 3
                    else ((dy >= -5) & (dy <= 4) & (dx <= 0.6 * (dy + 5)))
                )
                match = (r > g + 45) & (r > b + 36) & (r > 90)
            n = int((match & symbol).sum())
            if n < {0: 950, 2: 14, 3: 135}[i]:
                raise ValueError((i, h, n))
            locations.append((i, h, n))
    return len(locations)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--verify-pdfs", type=Path)
    args = parser.parse_args()
    d = analyze()
    if args.verify_pdfs:
        print("Markers checked", verify_pdfs(args.verify_pdfs))
    if args.write:
        OUT.write_text(
            json.dumps(d, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
        )
    else:
        m.a.same(d, json.loads(OUT.read_text()))
    for k in (*d["cases"], "all", "other_two"):
        print(k)
        r = d[k] if k in d else d["cases"][k]
        print(r["pass"], r["reading"])
        for name, s in r["scores"].items():
            print(name, *[round(v, 4) for v in s.values()])


if __name__ == "__main__":
    main()
