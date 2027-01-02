"""Disposition of dapagliflozin and its 3-O-glucuronide after study dosing.

van der Walt et al. (2013), doi:10.1038/psp.2013.20, Table 1 and the
supplementary model equations. Normal hepatic function. Units are hours,
litres, ng/mL and mg of parent-equivalents. This is a population model
for retrospective experiments. Do not use for treatment decisions.
"""

from __future__ import annotations

from dataclasses import dataclass
from math import lgamma

import numpy as np

# One 10 mg tablet at each event in the studies. The metabolite gained
# mass in glucuronidation. The study converted 409 -> 585, in whole Da.
INPUT_MG = 10.0
CONVERSION = 585.0 / 409.0
TRANSIT = 5.45
MTT = 0.475
F = 0.858
RATE = (TRANSIT + 1) / MTT
# Gamma density into the last absorption compartment has shape NN+1.
# Exit from that compartment adds one more exponential at the same rate.
SHAPE = TRANSIT + 2


@dataclass(frozen=True)
class Disposition:
    """Column vectors, one row per virtual adult."""

    formation: np.ndarray
    other: np.ndarray
    renal: np.ndarray
    central_l: np.ndarray
    flow: np.ndarray
    tissue_l: np.ndarray
    metabolite_clearance: np.ndarray
    metabolite_l: np.ndarray
    bioavailability: np.ndarray
    rate: np.ndarray
    shape: np.ndarray

    @property
    def clearance(self):
        return self.formation + self.other + self.renal

    @property
    def terminal_rates(self):
        a = (self.clearance + self.flow) / self.central_l
        b = self.flow / self.tissue_l
        fast = (
            a + b + np.sqrt((a - b) ** 2 + 4 * b * self.flow / self.central_l)
        ) * 0.5
        return fast, self.clearance / self.central_l * b / fast


@dataclass(frozen=True)
class Inventory:
    """The mass balance includes D3OG in units of parent mg.

    Each matrix has shape (number of adults, number of sample times).
    The peripheral amount is a mathematical compartment shared by many
    tissues. It is not an identified anatomical organ.
    """

    hours: np.ndarray
    gut_mg: np.ndarray
    unavailable_mg: np.ndarray
    central_mg: np.ndarray
    tissue_mg: np.ndarray
    urine_mg: np.ndarray
    other_mg: np.ndarray
    d3og_mg: np.ndarray
    urine_d3og_mg: np.ndarray
    plasma_ng_ml: np.ndarray
    d3og_ng_ml: np.ndarray
    auc_ng_h_ml: np.ndarray

    @property
    def balance_mg(self):
        return (
            self.gut_mg
            + self.unavailable_mg
            + self.central_mg
            + self.tissue_mg
            + self.urine_mg
            + self.other_mg
            + self.d3og_mg
            + self.urine_d3og_mg
        )


def _column(values, lo, hi, name):
    x = np.atleast_1d(values)
    if (
        x.ndim != 1
        or not x.size
        or x.dtype.kind not in "fiu"
        or not np.all((x >= lo) & (x <= hi))
    ):
        raise ValueError(f"Invalid {name}")
    return x.astype(float)[:, None]


def cohort(*, age, kg, female, crcl_ibw):
    """Study effects at fixed demographic inputs and zero random effects.

    crcl_ibw is absolute creatinine clearance in mL/min using ideal
    body weight. An indexed eGFR in mL/min/1.73 m² is not a substitute.
    Female is a boolean specifying the study's recorded sex coefficient.
    Additional recruitment categories never enter this equation.
    """
    a = _column(age, 18, 85, "age")
    mass = _column(kg, 40, 160, "kg")
    cl = _column(crcl_ibw, 15, 140, "creatinine clearance")
    sex = np.atleast_1d(female)
    if (
        sex.ndim != 1
        or sex.dtype.kind != "b"
        or not (len(sex) == len(a) == len(mass) == len(cl))
    ):
        raise ValueError("One age, kg, boolean female and crcl_ibw per adult required")
    v = mass / 70
    s = v**0.75
    factor = 1 - 0.167 * sex[:, None]
    return Disposition(
        formation=7.54 * s * (1 + 0.00502 * (cl - 80.14)) * factor,
        other=5.35 * s * (1 - 0.0204 * (a - 53.50)) * factor,
        renal=0.00310 * cl * factor,
        central_l=39 * v,
        flow=7.07 * s,
        tissue_l=71.5 * v,
        metabolite_clearance=0.0799 * cl * (1 - 0.196 * sex[:, None]),
        metabolite_l=2.26 * v,
        bioavailability=np.full_like(mass, F),
        rate=np.full_like(mass, RATE),
        shape=np.full_like(mass, SHAPE),
    )


def _fixed(t, rate, shape, decay):
    """Integral from 0 to t of Gamma(u; shape,rate) exp(-decay*(t-u)) du.

    All fixed-effect rates in this domain are below the transit rate.
    The lower gamma series has positive terms. Beyond x=65, the omitted
    regularized upper tail for the two allowed shapes is below 2e-18.
    """
    if (
        not np.all(rate == RATE)
        or not np.all(shape == shape.flat[0])
        or shape.flat[0] not in (SHAPE, SHAPE + 1)
        or np.any(decay >= rate)
    ):
        raise ValueError("Variable transit requires a general convolution")
    k = float(shape.flat[0])
    x = (RATE - decay) * t
    # Away from the absorption phase, only disposition exponentials remain.
    right = x >= 65
    out = np.exp(-decay * t - k * np.log1p(-decay / RATE))
    z = x[~right]
    if z.size:
        term = np.ones_like(z)
        total = term.copy()
        for j in range(1, 190):
            term *= z / (k + j)
            total += term
            if j > k and np.all(term <= 1e-17 * total):
                break
        u = np.broadcast_to(t, x.shape)[~right] * RATE
        out[~right] = u**k * np.exp(-u - lgamma(k + 1)) * total
    return out


def _residence(t, p, loss, elim, parent, met, conv):
    """Cascade of two exponential decays following the gamma delay.

    At coincident rates use the first moment of the same tilted gamma.
    Evaluating it at the midpoint incurs second order error near a tie.
    """
    delta = elim - loss
    close = np.abs(delta) <= 2e-6 * np.minimum(elim, loss)
    v = (parent - met) / np.where(close, 1.0, delta)
    if np.any(close):
        take = close[:, 0]
        mid = (elim[take] + loss[take]) / 2
        k, s = p.rate[take], p.shape[take]
        v[take] = t * conv(t, k, s, mid) - s / k * conv(t, k, s + 1, mid)
    return v


def _one(p, t, conv):
    # t is elapsed time since a single input. Compartment impulse
    # responses are sums of two exponentials with opposite exchange.
    fast, slow = p.terminal_rates
    elim = p.metabolite_clearance / p.metabolite_l
    a = (fast - p.flow / p.tissue_l) / (fast - slow)
    f = conv(t, p.rate, p.shape, fast)
    g = conv(t, p.rate, p.shape, slow)
    m = conv(t, p.rate, p.shape, elim)
    arrived = conv(t, p.rate, p.shape, np.zeros_like(fast))
    available = INPUT_MG * p.bioavailability
    central = available * (a * f + (1 - a) * g)
    tissue = available * p.flow / p.central_l * (g - f) / (fast - slow)
    # The amount removed from the parent equals CL times its integrated
    # concentration. Separate metabolized and unchanged fractions.
    area = (available * arrived - central - tissue) / p.clearance
    metab = (
        available
        * p.formation
        / p.central_l
        * (
            a * _residence(t, p, fast, elim, f, m, conv)
            + (1 - a) * _residence(t, p, slow, elim, g, m, conv)
        )
    )
    return (
        INPUT_MG * (1 - arrived),
        (INPUT_MG - available) * arrived,
        central,
        tissue,
        area * p.renal,
        area * p.other,
        metab,
        area * p.formation - metab,
        area,
    )


def profile(p, hours, *, history=(0,), convolution=_fixed):
    """Follow one fixed study regimen after the last event.

    History is an increasing list of event hours ending at zero, relative
    to the last event. Earlier events continue to distribute and clear.
    Sample times start at zero. No additional events are inferred, even
    for draws more than 24 hours after the last study tablet.
    """
    t = _column(hours, 0, 365 * 24, "hours").ravel()
    events = _column(history, -365 * 24, 0, "history").ravel()
    if len(events) > 365 or events[-1] != 0 or np.any(np.diff(events) < 24):
        raise ValueError(
            "Expected a study schedule ending at zero, at least 24 h apart"
        )
    if t.size * len(p.formation) * len(events) > 4_000_000:
        raise ValueError("Split large evaluations into smaller batches")
    elapsed, inverse = np.unique(
        (t[None, :] - events[:, None]).ravel(), return_inverse=True
    )

    def combine(x):
        return x[:, inverse.ravel()].reshape(len(x), -1, len(t)).sum(axis=1)

    states = _one(p, elapsed[None, :], convolution)
    # Roundoff in complementary fractions near zero is at most a few
    # ulps of a dose. Never mask a physically significant negative value.
    if any(not np.all(np.isfinite(x) & (x >= -1e-10)) for x in states):
        raise ArithmeticError("Unphysical concentration or amount")
    parts = [combine(np.maximum(x, 0.0)) for x in states]
    plasma = parts[2] * 1000 / p.central_l
    metabolite = parts[6] * (1000 * CONVERSION) / p.metabolite_l
    return Inventory(t, *parts[:-1], plasma, metabolite, parts[-1] * 1000)
