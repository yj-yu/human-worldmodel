"""Fit return forecasts with and without previous spell length on ATUS 2022–24."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from typing import NamedTuple

import numpy as np

if __package__:
    from . import destination_model as model
    from . import destination_study as study
    from . import time_use_browser as browser
    from . import time_use_data as data
    from . import time_use_model as base
else:
    import destination_model as model
    import destination_study as study
    import time_use_browser as browser
    import time_use_data as data
    import time_use_model as base

FILE = Path(__file__).with_name("prior_duration_fit.json")
CUTS = (5, 15, 30, 60, 120)
N, A, B = data.N, data.BINS - 1, len(CUTS) + 1
RIDGE = 25.0
BASE_DIMS = (N * N * A, N * 2 * 6)
LENGTH_DIMS = (N * B, N * B, A * B)
MODELS = ("history", "calibration", "duration")


class Rows(NamedTuple):
    i: np.ndarray
    k: np.ndarray
    a: np.ndarray
    p: np.ndarray
    b: np.ndarray
    y: np.ndarray
    w: np.ndarray
    offset: np.ndarray

    @property
    def returns(self) -> np.ndarray:
        return self.y == self.p

    @property
    def period(self) -> np.ndarray:
        return (self.k // data.SLOTS) * 6 + (self.k % data.SLOTS) // 16


def rows(
    g: data.Grid,
    previous: np.ndarray,
    minutes: np.ndarray,
    mask: np.ndarray,
    t: study.Tables,
) -> Rows:
    # Promote byte-coded cells before multiplying or flattening indices.
    i, k, a, p, y = (
        x[mask].astype(np.int64)
        for x in (g.current, g.clock, g.age, previous, g.future)
    )
    if np.any(minutes[mask] < 1) or (a >= A).any() or (p >= N).any() or (p == i).any():
        raise ValueError("Missing or inconsistent previous spell")
    b = np.searchsorted(CUTS, minutes[mask], side="right")
    w = np.broadcast_to(g.weight[:, None], mask.shape)[mask]
    r = t.destination[i, k, a, p, p]
    return Rows(i, k, a, p, b, y, w, np.log(r) - np.log1p(-r))


def design(r: Rows, duration: bool) -> tuple[list[np.ndarray], int]:
    # One active coefficient per table. Column zero adjusts the offset slope.
    cells = [(r.i * N + r.p) * A + r.a, r.p * 12 + r.period]
    dims = BASE_DIMS
    if duration:
        cells.extend(x * B + r.b for x in (r.p, r.i, r.a))
        dims += LENGTH_DIMS
    start = 1
    for j, width in enumerate(dims):
        cells[j] += start
        start += width
    return cells, start


def linear(u: np.ndarray, cols: list[np.ndarray], beta: np.ndarray) -> np.ndarray:
    z = (1 + beta[0]) * u
    for col in cols:
        z += beta[col]
    return z


def fit(r: Rows, duration: bool) -> np.ndarray:
    """Newton updates for weighted logistic ridge with a fixed offset."""
    if np.any(r.i == r.y) or not len(r.y):
        raise ValueError("Fit only on eligible changed origins")
    cols, size = design(r, duration)
    eye = RIDGE * np.eye(size)
    u, y = r.offset, r.returns
    beta = np.zeros(size)
    for _ in range(50):
        p = base.sigmoid(linear(u, cols, beta))
        resid = r.w * (p - y)
        weight = r.w * p * (1 - p)
        g = RIDGE * beta
        g[0] += u @ resid
        h = eye.copy()
        h[0, 0] += weight @ (u * u)
        for j, col in enumerate(cols):
            g += np.bincount(col, weights=resid, minlength=size)
            cross = np.bincount(col, weights=weight * u, minlength=size)
            h[0] += cross
            h[:, 0] += cross
            diagonal = np.arange(size)
            h[diagonal, diagonal] += np.bincount(col, weights=weight, minlength=size)
            for other in cols[:j]:
                block = np.bincount(
                    col * size + other, weights=weight, minlength=size**2
                ).reshape(size, size)
                h += block + block.T
        step = np.linalg.solve(h, g)
        largest = float(np.max(np.abs(step)))
        beta -= step * min(1.0, 2.0 / max(largest, 1e-15))
        if largest < 1e-10:
            return beta
    raise RuntimeError("Return model did not converge")


def predict(r: Rows, fit: dict, key: str) -> np.ndarray:
    if key == "history":
        return r.offset
    cols, size = design(r, key == "duration")
    beta = np.asarray(fit[key])
    if beta.shape != (size,) or not np.isfinite(beta).all():
        raise ValueError("Invalid fitted parameters")
    return linear(r.offset, cols, beta)


def transfer(
    t: study.Tables, r: Rows, logits: np.ndarray
) -> tuple[np.ndarray, np.ndarray]:
    """Repartition the conditional probabilities, preserving switch risk and other odds."""
    grid = (r.i, r.k, r.a)
    d = t.destination[(*grid, r.p)]
    pos = (np.arange(len(r.p)), r.p)
    prob = base.sigmoid(logits)
    d *= ((1 - prob) / (1 - d[pos]))[:, None]
    d[pos] = prob
    q = t.switch[grid]
    full = d * q[:, None]
    full[np.arange(len(r.i)), r.i] = 1 - q
    return d, full


def history(directory: Path) -> tuple[study.Tables, str, list[dict]]:
    models, reports = model.learn(directory)
    digest = hashlib.sha256(browser.render(models).encode()).hexdigest()
    return study.probabilities(models.clock, models.history), digest, reports


def train(directory: Path, download: bool = False) -> dict:
    data.files(directory, download, data.TRAIN)
    t, digest, reports = history(directory)
    samples = []
    for rep in reports:
        diaries, _ = data.read(directory, rep["year"])
        g, p, minutes = data.with_spells(diaries)
        keep = (g.current != g.future) & (minutes > 0)
        rep["eligible_changes"] = int(keep.sum())
        samples.append(rows(g, p, minutes, keep, t))
    r = Rows(*(np.concatenate(field) for field in zip(*samples, strict=True)))
    return {
        "train": reports,
        "history_browser_sha256": digest,
        "length_cuts": list(CUTS),
        "penalty": RIDGE,
        "calibration": fit(r, False).tolist(),
        "duration": fit(r, True).tolist(),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = train(args.root, args.download)
    print(result["train"], result["history_browser_sha256"])
    args.output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
