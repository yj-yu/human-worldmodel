"""Separate renal clearance from the total rate of loss at fixed exposure.

Use early study plasma measurements, with an optional time-limited collection
of unchanged parent. No individual clearance estimates. See EXPOSURE_PARTITION.md.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from functools import lru_cache

import numpy as np

from . import exposure_entry as e
from . import exposure_recovery as r
from . import exposure_revision as kidney

model = r.l.model
# FDA 204629, unaccompanied by metformin, glimepiride and probenecid.
CONTROLS = (34.5, 43.5, 32.7)
CENTER = sorted(CONTROLS)[1]
SPREAD = 0.25
WIDTH = {2: 0.25, 4: 0.16, 8: 0.12, 12: 0.10}
SIX = r.SETTING
MODES = ("linked", "fixed", "varied")


def split(p, target):
    """Convert mL/min to L/h and project to the attainable interval."""
    if type(target) not in (int, float) or not 0.0 < target < 500:
        raise ValueError("Study clearance")
    lo, hi = p.renal_window()
    rate = 0.06 * target
    actual = min(hi, max(lo, rate))
    return p.partition(actual), actual != rate


def nodes(mode, center=CENTER, spread=SPREAD, n=5):
    if mode == "linked":
        return [(None, 1.0)]
    if mode == "fixed":
        return [(center, 1.0)]
    if mode != "varied" or n not in (3, 5, 7) or not 0.01 <= spread <= 0.5:
        raise ValueError("Unknown clearance spread")
    x, w = np.polynomial.hermite_e.hermegauss(n)
    return [
        (float(center * math.exp(float(z) * spread)), float(t / math.sqrt(2 * math.pi)))
        for z, t in zip(x, w, strict=True)
    ]


@dataclass(frozen=True)
class Circuit:
    net: model.Support
    candidates: tuple
    rate: np.ndarray
    capped: np.ndarray

    def loss(self):
        """Percent of one event recovered since the start of this interval."""
        return 100 * (self.net.parent - self.net.parent[:, [0]])

    def infer(self, mg, blood, urine=None):
        return e.update(self.net, mg, r.l.PANEL, blood, *SIX, collection=urine)


@lru_cache(maxsize=20)
def design(
    events,
    mode,
    clock=r.HOURS,
    egfr=100.0,
    total="power",
    center=CENTER,
    spread=SPREAD,
    n=5,
    order=3,
):
    if (
        not clock
        or clock[0] != 0
        or not {1, 2, 4, 6}.issubset(clock)
        or 24 not in clock
    ):
        raise ValueError("Sampling protocol")
    groups = []
    rates = []
    capped = []
    g = kidney.fraction(egfr)
    if total not in ("power", "renal", "low", "high", "unchanged"):
        raise ValueError("Unknown kidney filtration model")
    levels = nodes(mode, center, spread, n)
    for key, p, w in model.w.prior("fast", order):
        ref = kidney.variant(p, egfr, total) if g != 1 else p
        for level, prior in levels:
            q, b = (ref, False) if level is None else split(ref, level * g)
            groups.append((key, q, w * prior))
            rates.append(q.disposition()["renal_clearance"] / 0.06)
            capped.append(b)
    net = model.assemble(
        clock, events, 1, "direct", groups, limit=96 if events == 1 else 72
    )
    if len(groups) != len(net.weights) or not np.isclose(net.weights.sum(), 1):
        raise ArithmeticError("Check direct-input weights")
    return Circuit(
        net, tuple(p for _, p, _ in groups), np.array(rates), np.array(capped)
    )


def predict(circuit, mg, blood, urine=None, *, through=24.0, interval=True):
    """Interrogate the same posterior for all reported states up to through."""
    adj = circuit.infer(mg, blood, urine)
    p = adj.prob
    scaled = p * adj.mean
    net = circuit.net
    if through < 24 or through not in net.clock:
        raise ValueError("Protocol endpoint")
    j = np.searchsorted(net.clock, through)
    loss = circuit.loss()
    return {
        "plasma": mg * (scaled @ net.plasma),
        "recovery": scaled @ loss,
        "fraction": float(scaled @ net.absorbed),
        "area": float(mg * (scaled @ net.area)),
        "rate": float(p @ circuit.rate),
        "effective": float(1.0 / (p @ p)),
        "capped": float(p @ circuit.capped),
        "interval": [adj.quantile(loss[:, j], v) for v in (0.05, 0.95)]
        if interval
        else [],
    }


def balance(path, start, stop):
    """Exact transient occupation by integrating the linear balance equations.

    Inputs are *amounts* on one path, with no new event in the interval.
    These identities use the arterial rather than sparse venous exposure.
    """
    n = len(model.STATES)
    idx = model.regional.INDEX
    m = n - len(model.regional.SINK)
    for x in (start, stop):
        if x.shape != (n,) or not np.all(np.isfinite(x)) or np.any(x < 0):
            raise ValueError("Endpoint masses")
    q = model.regional.generator(path)
    occ = np.linalg.solve(-q[:m, :m].T, (start - stop)[:m])
    if np.min(occ) < -1.0e-8 or not np.allclose(
        occ @ q[:m], stop - start, atol=2.0e-8, rtol=2.0e-8
    ):
        raise ArithmeticError("Invalid single-interval balance")
    fs = path.disposition()
    auc = {k: 1000 * occ[idx[k]] / path.capacity()[k] for k in ("artery", "vein")}
    amount = stop[idx["urine"]] - start[idx["urine"]]
    storage = fs["renal_extraction"] * (stop[idx["kidney"]] - start[idx["kidney"]])
    flux = fs["renal_clearance"] * auc["artery"] / 1000.0
    if abs(amount - flux + storage) > 2.0e-8:
        raise ArithmeticError("Renal flux")
    return {**auc, "urinary": amount, "arterial_term": flux, "storage_term": storage}
