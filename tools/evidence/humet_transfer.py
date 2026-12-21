"""Apply a fixed HuMet transition and frozen gains to two different trials.

No Bath data enter the training functions. Each forecast function sees only
the current visit's first two sets of measurements. See HUMET_TRANSFER_PROTOCOL.md.
"""

from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO

import numpy as np

if __package__:
    from . import humet_update as u
else:
    import humet_update as u

m = u.m
GLUCOSE = 18.0156
LACTATE = 9.008
INSULIN = 6.0
EP = m.data.EPISODES["glucose"]
ARMS = ("BR", "FE", "BE")
CONTRASTS = ("BE-BR", "BE-FE", "FE-BR")


def exercise(folder):
    """Read the matching visit keys, guide and measurements from Bath 608."""
    if __package__:
        from . import glucose_flux as reader
    else:
        import glucose_flux as reader
    groups = reader.load(folder)
    if set(groups) != set(ARMS):
        raise ValueError("Unexpected arm")
    content = reader.verify(folder / "bath.xlsx", reader.SHEET)
    book = reader.openpyxl.load_workbook(
        BytesIO(content), data_only=True, read_only=True
    )
    try:
        titles, times, units = list(
            book["Sheet1"].iter_rows(max_row=3, values_only=True)
        )
    finally:
        book.close()
    indices = []
    for label, start, unit in (
        ("glucose", "O", "mmol/L"),
        ("insulin", "AF", "pmol/L"),
        ("lactate", "CE", "mmol/L"),
    ):
        first = reader.col(start)
        if str(titles[first]).strip() != f"Plasma {label} concentrations":
            raise ValueError(f"Unexpected {label} field")
        selected = []
        for t in range(0, 121, 10):
            j = first + 4 + t // 10
            if times[j] != f"OGTT {t}" or units[j] != unit:
                raise ValueError(f"Clock or unit for {label}")
            if t in (0, 60, 120):
                selected.append(j)
        indices.append(selected)
    lookup = np.array(indices).T
    visits = []
    for arm in ARMS:
        visits.append(
            [
                reader.numeric([row[j] for j in lookup.ravel()]).reshape(3, 3)
                for row in groups[arm]
            ]
        )
    return check(np.stack(visits, axis=1), (12, 3, 3, 3))


def water(workbook):
    """Serum at the common challenge times. No lactate is available."""
    if __package__:
        from . import overnight_data as source
    else:
        import overnight_data as source
    if source.ARMS != ("HYPO", "RE"):
        raise ValueError("Hydration labels")
    x = source.load(workbook)
    panels = []
    for key in ("glucose", "insulin"):
        clock = source.SHEETS[key][2]
        panels.append(x[key][:, :, [clock.index(t) for t in (0, 60, 120)]])
    return check(np.stack(panels, axis=-1), (16, 2, 3, 2))


def check(x, shape):
    if x.shape != shape or not np.isfinite(x).all() or x.min() < 0:
        raise ValueError("Unexpected dimensions, missing or negative assays")
    return x


def convert(data, pmol=INSULIN):
    if pmol not in (INSULIN, 6.945) or data.shape[-1] not in (2, 3):
        raise ValueError("Invalid assay conversion")
    return data * np.array([GLUCOSE, 1 / pmol, LACTATE])[: data.shape[-1]]


@dataclass(frozen=True)
class Model:
    weights: np.ndarray
    initial_lactate: float
    lunch_gain: float
    drink_gain: float


def train(a):
    bank = u.Bank.from_data(a)
    folds = [bank.train((i,))[0] for i in range(len(a))]
    counts = np.ones(len(a))
    usual, log = u.study.fitted(bank.direct, counts)
    if not log.converged:
        raise ArithmeticError("Unconverged trajectory fit")
    excluded, no_history = u.study.fitted(bank.direct, counts, memory=False)
    restart, reset = u.study.fitted(bank.resets, counts)
    if not reset.converged or not no_history.converged:
        raise ArithmeticError("Unconverged secondary fit")
    weights = {
        **usual,
        "restart": restart["trajectory"],
        "no_history": excluded["trajectory"],
    }
    lactate = m.observe(a, "glucose")[0][:, 2].mean()
    result = {}
    for key, w in weights.items():
        # No calibrated gain is tested for the feature ablation.
        if key == "no_history":
            result[key] = Model(w, lactate, 0.0, 0.0)
            continue
        inner = np.stack([z[key] for z in folds])
        lunches = u.reissue(a, inner, 1.0)
        gain = u.calibrate(lunches.original, lunches.corrected, u.truth(a))["paired"]
        onset, mem = m.observe(a, "glucose")
        y = m.truth(a, "glucose")
        keep = m.predict(inner, onset, mem, EP)[0][:, 1, 0]
        replace = np.maximum(
            u.study.project(inner, onset, mem, "glucose", observed=y[:, 0])[:, 1, 0], 0
        )
        drink = u.estimate(replace - keep, y[:, 1, 0] - keep)
        result[key] = Model(w, lactate, gain, drink)
    return result


@dataclass(frozen=True)
class Issued:
    onset: np.ndarray
    first_raw: np.ndarray
    at_60: np.ndarray
    observed: np.ndarray
    value: np.ndarray
    final_raw: np.ndarray

    @property
    def at_120(self):
        return np.maximum(self.final_raw, 0)


def forecast(model, known, amount):
    """The final measurement is absent by construction. No mixing of visits."""
    if known.ndim < 2 or known.shape[-2] != 2 or known.shape[-1] not in (2, 3):
        raise ValueError("Supply only the first two times")
    check(known, known.shape)
    c = known.shape[-1]
    amount = np.broadcast_to(amount, (c,))
    if not (np.isfinite(amount).all() and amount.max() <= 1 and amount.min() >= 0):
        raise ValueError("Gain outside [0,1]")
    start = known[..., 0, :]
    observed = known[..., 1, :]
    if c == 2:
        fill = np.full_like(start[..., :1], model.initial_lactate, dtype=float)
        start = np.concatenate((start, fill), axis=-1)

    def advance(x, h):
        trace = m.trace(EP) * m.DECAY**h
        inputs = m.predictors(m.scale(x), trace, np.zeros_like(x))
        return m.CENTER + (inputs @ model.weights) * m.SCALE

    one = advance(start, 0)
    f = np.maximum(one, 0)
    state = f.copy()
    state[..., :c] += amount * (observed - f[..., :c])
    return Issued(start, one, f, observed, state, advance(state, 1))


def controls(model, c):
    if c not in (2, 3):
        raise ValueError("Unknown number of assays")
    return {
        "preserve": 0.0,
        "replace": 1.0,
        "lunch": model.lunch_gain,
        "drink": model.drink_gain,
    }
