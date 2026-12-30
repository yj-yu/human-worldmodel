"""A compositional input drives three delay filters for glucose change.

The memory is a signal representation, never a physiological mass balance.
Food and person identities are used only to exclude training examples.
See FOOD_TRANSFER_PROTOCOL.md.
"""

from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_repeats_data as samples
else:
    import meal_repeats_data as samples

PROTOCOL = "6319befb5dbff65dd2495b682d9b1a95be314a7a"
WORKBOOK = "b386e1920bacbe82aea5d3e89f98ea176da9d1063e123167620e46ebd50114b0"
ASSETS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets"
FROZEN = {
    "hwm_dynamics.js": "90796ff79d5a3be589510899f87f8ce850c9b24a38ffbe56573a630ecd21a0e4",
    "hwm_rollout.js": "6d8bedd9c81278a24dcb008e8d5fbec217a451bfa1b36f350743eadbc1518b35",
    "hwm_rollout_data.js": "24d5090bf089b06610087a5c8e33a0d8d2aeaccb641add6892ff04760b746e83",
}
PEAKS = np.array([20.0, 50.0, 105.0])
DIM = {"total": 1, "available": 1, "macros": 4, "label": 5, "index": 1}
HALL_SUGAR = {"CF": 35.2, "PB": 12.0, "Bar": 19.0}
# Zero-based indices in the release. Read only the nutrient table.
NUTRIENTS = {
    5: "Total Carbohydrate (g)",
    4: "Total Fat (g)",
    6: "Total Protein (g)",
    21: "Total Dietary Fiber (g)",
    151: "Total Sugars (g)",
    171: "Glycemic Index (glucose reference)",
}
ORDER = ("Pasta", "Rice", "Potatoes", "Grapes", "Beans", "Berries", "Bread")


def asset(path, name):
    if name in ("hwm_dynamics.js", "hwm_rollout.js") and path == ASSETS:
        return Path(__file__).with_name("frozen") / name
    return path / name


def check_assets(path=ASSETS):
    for name, digest in FROZEN.items():
        if sha256(asset(path, name).read_bytes()).hexdigest() != digest:
            raise ValueError("Use the frozen comparator at 56b4ec1: " + name)


def recipes(path):
    from openpyxl import load_workbook

    samples.checked(path, WORKBOOK)
    book = load_workbook(path, data_only=True, read_only=True)
    try:
        rows = list(book["Table_S6"].iter_rows(values_only=True))
    finally:
        book.close()
    if len(rows) != 9 or any(rows[1][j] != k for j, k in NUTRIENTS.items()):
        raise ValueError("Unexpected nutrient table")
    nutrients = {
        key: [float(row[j]) for j in NUTRIENTS]
        for key, row in zip(ORDER, rows[2:], strict=True)
    }
    return np.array([nutrients[k] for k in samples.PLAIN])


def breakfasts():
    return np.array(
        [[*samples.transfer.RECIPES[k], HALL_SUGAR[k]] for k in samples.HALL]
    )


def features(food, kind):
    x = np.array(food, dtype=float)
    if (
        kind not in DIM
        or x.ndim != 2
        or x.shape[1] < {"label": 5, "index": 6}.get(kind, 4)
    ):
        raise ValueError("Missing components")
    c, f, p, b = x[:, :4].T
    if not np.isfinite(x).all() or (x < 0).any() or (c <= b).any():
        raise ValueError("Invalid composition")
    if x.shape[1] >= 5 and np.any(x[:, 4] + b > c + 1e-8):
        raise ValueError("Sugars are part of carbohydrate")
    dose = (c - b) / 50
    if kind == "total":
        return c[:, None] / 50
    if kind == "available":
        return dose[:, None]
    if kind == "index":
        if np.any((x[:, 5] <= 0) | (x[:, 5] > 100)):
            raise ValueError("Use population GI on the glucose=100 scale")
        return dose[:, None] * x[:, 5:6] / 65

    def ratio(v, h):
        return (v - h * c) / (v + h * c)

    signals = [dose] + [dose * ratio(v, 0.2) for v in (f, p, b)]
    if kind == "label":
        signals.append(dose * ratio(x[:, 4], 0.5))
    return np.stack(signals, axis=-1)


def pulse():
    signal = np.exp(-0.5 * ((np.arange(46) + 0.5 - 8) / 6) ** 2)
    return signal / signal.sum()


def impulse(at):
    """z2(t) after a unit pulse delivered at the left edge of minute 0."""
    s = np.maximum(np.asarray(at)[..., None], 0.0) / PEAKS
    return s**2 * np.exp(2 * (1 - s))


def design(food, kind, times=samples.TIMES):
    intake = pulse()
    delay = np.asarray(times)[:, None] - np.arange(len(intake))
    response = np.einsum("tdh,d->th", impulse(delay), intake)
    # Order is feature then peak delay in both Python and JavaScript.
    return np.einsum("fj,th->ftjh", features(food, kind), response).reshape(
        len(food), len(times), -1
    )


def penalty(dim):
    regularizer = np.full(dim, 0.05)
    regularizer[:3] = 0.01
    return regularizer


@dataclass(frozen=True)
class Training:
    mass: np.ndarray  # total participant-balanced weight for each food
    weighted: np.ndarray  # weighted mean changes, still multiplied by mass

    @property
    def average(self):
        return self.weighted.sum(axis=0)

    @property
    def by_food(self):
        return np.divide(
            self.weighted,
            self.mass[:, None],
            out=np.full_like(self.weighted, np.nan),
            where=self.mass[:, None] > 0,
        )


def aggregate(panel, omit=None, hidden=()):
    """Exclude people and foods before averaging or forming any weights."""
    x = np.delete(panel, omit, axis=0) if omit is not None else panel.copy()
    if hidden:
        x[:, list(hidden)] = np.nan
    count = np.isfinite(x[..., 0]).sum(axis=2)
    available = count > 0
    people = available.any(axis=1).sum()
    if people == 0:
        raise ValueError("Empty training set")
    weight = available / (people * np.maximum(1, available.sum(axis=1, keepdims=True)))
    values = np.nansum(x, axis=2) / np.maximum(count, 1)[..., None]
    return Training(weight.sum(axis=0), (values * weight[..., None]).sum(axis=0))


def fit(data, matrices):
    support = data.mass > 0
    weights = {}
    for name, matrix in matrices.items():
        x = matrix[support]
        p = data.mass[support] / x.shape[1]
        gram = np.einsum("fij,fik,f->jk", x, x, p)
        rhs = np.einsum("fij,fi->j", x, data.weighted[support]) / x.shape[1]
        weights[name] = np.linalg.solve(gram + np.diag(penalty(x.shape[2])), rhs)
    return weights


def grid(food, times=samples.TIMES):
    return {
        k: design(food, k, times)
        for k in DIM
        if food.shape[1] >= {"label": 5, "index": 6}.get(k, 4)
    }
