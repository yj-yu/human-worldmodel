"""A research bridge from empirical plasma kinetics to glucose in urine.

Forward solver, calibration targets and loss definitions. Data readers,
outcome scoring and visualization remain separate. See EXPOSURE_PLAN.md.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, replace
from pathlib import Path

import numpy as np

from human_worldmodel.biology.exposure import GlucoseLoss, OralPK
from human_worldmodel.biology.kinetic_flow import TransitPK

from .exposure_sources import DOSE, TIME

PLAN = "4ec4c21c30cc72c0d8680db076b6b323f143ace8"
LOCK = Path(__file__).with_name("exposure_fit.json")
MASS = 450.91  # g/mol of parent
NM = MASS / 1000.0  # nmol/L to ng/mL
REFERENCE_FILTRATION = 100.0  # absolute mL/min, not measured for each person
STEPS = 60  # samples/h for integrating glucose loss


def transit_concentration(pk, time, dose=1.0):
    """Batched plasma ng/mL. Use the positive integral at coincident rates."""
    try:
        from scipy.special import hyp1f1
    except ImportError:
        # The research accelerator is optional for simulation and CI.
        grid = np.asarray(time)
        unit = np.array([pk.concentration(max(0.0, float(t)), 1.0) for t in grid.flat])
        return dose * unit.reshape(grid.shape)

    t = np.maximum(np.asarray(time) - pk.lag, 0.0)
    r = pk.transit
    ka = pk.ka

    def surviving(rate):
        # Integral of r² s exp(-r s) exp(-rate*(t-s)) for s in [0,t].
        return (
            0.5
            * (r * t) ** 2
            * np.exp(-min(rate, r) * t)
            * hyp1f1(2 if r >= rate else 1, 3, -abs(rate - r) * t)
        )

    remaining = surviving(ka)

    def received(rate):
        # Divided difference of the surviving fractions.
        if abs(ka - rate) <= 1e-6 * max(ka, rate):
            # Symmetric derivative at the midpoint, O((ka-rate)^2).
            k = (ka + rate) * 0.5
            return (
                ka
                * t
                * (r * t) ** 2
                / 6
                * np.exp(-min(k, r) * t)
                * hyp1f1(2, 4, -abs(k - r) * t)
            )
        return ka * (surviving(rate) - remaining) / (ka - rate)

    a, b, w, _ = pk.modes()
    return 1000.0 * dose / pk.central * (w * received(a) + (1.0 - w) * received(b))


def concentration(pk, t, dose=1.0):
    """Vectorized closed-form transfer function. Units h, mg and ng/mL."""
    if isinstance(pk, TransitPK):
        return transit_concentration(pk, t, dose)
    t = np.maximum(0.0, np.asarray(t) - pk.lag)

    def part(k):
        d = abs(pk.ka - k)
        span = -np.expm1(-d * t) / d if d else t
        return pk.ka * np.exp(-min(pk.ka, k) * t) * span

    a, b, w, v = pk.modes()
    x = part(a)
    return (1000 * dose / pk.central) * (w * x + (1.0 - w) * (part(b) if v else x))


def summaries(pk):
    """Per mg. Use the maximum of a smooth curve for the typical peak.
    A published mean of individual peaks can exceed this quantity.
    """
    time, peak = pk.peak()
    return {
        "peak": peak,
        "auc": 1000.0 / pk.clearance,
        "tmax": time,
        "half": pk.terminal_half_life,
    }


def fit_pk(data, exchange=True, mask=None):
    from scipy.optimize import least_squares

    if mask is None:
        mask = np.ones(5, dtype=bool)
    series = data["series"][mask] * NM
    dose = DOSE[mask]

    def unpack(p):
        return OralPK(*np.exp(p))

    def errors(p):
        pk = unpack(p)
        pred = concentration(pk, TIME)
        e = np.log((pred * dose[:, None]) / series)
        # Equal weight per dose in spite of more missing values in the tail.
        e = e / np.sqrt(np.isfinite(e).sum(axis=1))[:, None]
        terms = [e[np.isfinite(e)] * np.sqrt(0.52)]
        summary = summaries(pk)
        for k, w in [("peak", 0.16), ("auc", 0.16), ("half", 0.1), ("tmax", 0.06)]:
            ratio = summary[k] / data[k][mask]
            if k in ("peak", "auc"):
                ratio = ratio * dose / NM
            terms.append(np.log(ratio) * np.sqrt(w))
        return np.concatenate(terms) / np.sqrt(len(dose))

    lower = [0.12, 0.005, 4, 1, 1, 0.07]
    upper = [9.0, 0.45, 200.0, 40.0, 600.0, 80.0]
    n = 6 if exchange else 4
    fits = []
    for guess in [
        [1.1, 0.22, 46, 9, 52, 5],
        [3.0, 0.33, 59, 9, 84, 12],
        [0.5, 0.1, 21, 11, 32, 9],
    ]:
        fits.append(
            least_squares(
                errors,
                np.log(guess[:n]),
                bounds=(np.log(lower[:n]), np.log(upper[:n])),
                ftol=1e-11,
                xtol=1e-11,
                gtol=1e-10,
                diff_step=1e-5,
                max_nfev=800,
            )
        )
    result = min(fits, key=lambda r: r.cost)
    if not result.success:
        raise ArithmeticError(result.message)
    return unpack(result.x), np.sqrt(result.cost * 2)


def calibrate_food(pk, food):
    """Match the fasting exposure anchor, then the food ratios.

    Scaling all volumes and clearances equally leaves the two rate
    constants and normalized shape unchanged. Relative absorption
    extent multiplies plasma values. The target for the rate removes
    that extent factor before solving for ka.
    """
    a, fc, b = food["auc"] * NM
    ratio = np.sqrt(a / 25 * b / 10) / (1000.0 / pk.clearance)
    fast = replace(
        pk,
        central=pk.central / ratio,
        peripheral=pk.peripheral / ratio,
        clearance=pk.clearance / ratio,
        exchange=pk.exchange / ratio,
    )
    extent = fc / a
    target = food["peak"][1] / food["peak"][0] / extent * fast.peak()[1]
    ka_low, ka_high = 0.01, 60.0
    for _ in range(52):
        ka = (ka_low + ka_high) / 2
        if replace(fast, ka=ka).peak()[1] < target:
            ka_low = ka
        else:
            ka_high = ka
    fed = replace(fast, ka=(ka_low + ka_high) / 2)
    if abs(fed.peak()[1] - target) > 1e-5:
        raise ArithmeticError("Cannot fit the food effect")
    return fast, fed, extent, ratio


def effect(pd, plasma):
    """Incremental loss of otherwise recovered glucose, bounded by one."""
    x = (np.asarray(plasma) / pd.ec50) ** pd.hill
    return pd.ceiling * x / (1 + x)


def grid(end, steps=STEPS):
    return (np.arange(0, end * steps) + 0.5) / steps


def input_curves(pk, events, t):
    out = np.zeros_like(t, dtype=float)
    for hour, amount in events:
        out += concentration(pk, t - hour, amount)
    return out


def grams(pd, plasma, glucose, flow=REFERENCE_FILTRATION, background=0.0, steps=STEPS):
    """Cumulative extra urinary glucose (g) from concentrations at bin centres.

    The baseline loss rate in g/h is distinct from the incremental effect.
    """
    filtered = np.asarray(glucose) * np.asarray(flow) * 0.0006
    available = filtered - np.asarray(background)
    if (
        np.any(np.asarray(background) < 0)
        or np.any(available < 0)
        or np.any(np.asarray(plasma) < 0)
        or not all(np.all(np.isfinite(x)) for x in [available, plasma])
    ):
        raise ValueError("Invalid filtered glucose or exposure")
    return np.cumsum(effect(pd, plasma) * available, axis=-1) / steps


def fit_pd(pk, data, mask=None):
    from scipy.optimize import least_squares

    if mask is None:
        mask = np.ones(5, dtype=bool)
    dose = DOSE[mask]
    plasma = concentration(pk, grid(72)) * dose[:, None]
    daily = np.array([data["g24"][0], data["g72"][0] - data["g24"][0]])
    background = np.repeat(daily / np.array([24.0, 48.0]), np.array([24, 48]) * STEPS)
    target = np.array([data[k][1:][mask] - data[k][0] for k in ("g24", "g72")]).T

    def err(p):
        curve = grams(
            GlucoseLoss(*p), plasma, data["auec"][0] / 24, background=background
        )
        pred = curve[:, [24 * STEPS - 1, -1]]
        return np.log(pred / target).ravel()

    result = least_squares(
        err,
        [0.6, 4.0, 1.0],
        bounds=([0.1, 0.01, 0.2], [1.0, 200.0, 3.0]),
        ftol=1e-12,
        gtol=1e-12,
    )
    if not result.success:
        raise ArithmeticError(result.message)
    return GlucoseLoss(*result.x)


def emax(x, amount):
    return x[0] * amount / (x[1] + amount)


def dose_fit(data, mask):
    from scipy.optimize import least_squares

    dose = DOSE[mask]
    values = data["g24"][1:][mask] - data["g24"][0]
    result = least_squares(
        lambda x: np.log(emax(x, dose) / values),
        [80, 3],
        bounds=([0.1, 0.01], [148.0, 200.0]),
    )
    if not result.success:
        raise ArithmeticError(result.message)
    return result.x


@dataclass(frozen=True)
class Calibration:
    source: OralPK
    fast: OralPK
    fed: OralPK
    extent: float
    anchor: float
    urine_oral: float
    response: GlucoseLoss

    @classmethod
    def from_dict(cls, d):
        return cls(
            OralPK(**d["source"]),
            OralPK(**d["fast"]),
            OralPK(**d["fed"]),
            d["extent"],
            d["anchor"],
            d["urine_oral"],
            GlucoseLoss(**d["response"]),
        )

    def formulation(self, mode):
        if mode == "fast":
            return self.fast, 1.0
        if mode == "source":
            return self.source, 1.0
        if mode == "fed":
            return self.fed, self.extent
        raise ValueError("Unknown condition")


def load():
    data = json.loads(LOCK.read_text())
    if data["plan"] != PLAN:
        raise ValueError("Unrecognized development lock")
    return data, {k: Calibration.from_dict(v) for k, v in data["models"].items()}


def swap(pk):
    """Second positive realization obtained by exchanging two poles.

    In the Laplace domain C(s)/D is proportional to
    ka/Vc (s+k21) / ((s+ka)(s+alpha)(s+beta)) times the same delay.
    Swap ka and alpha, keeping the zero and numerator fixed. This is
    an exact structural ambiguity and persists with arbitrary input
    times when the rate constants do not change.
    """
    a, b, _, _ = pk.modes()
    if not pk.exchange:
        raise ValueError("Need exchange")
    k21 = pk.exchange / pk.peripheral
    vc = pk.central * a / pk.ka
    k10 = pk.ka * b / k21
    k12 = pk.ka + b - k21 - k10
    if k12 <= 0:
        raise ValueError("No positive alternative for these rates")
    q = k12 * vc
    return replace(pk, ka=a, central=vc, peripheral=q / k21, exchange=q)


def ordered(pk):
    """Stable naming regardless of the pole order found by the optimizer."""
    if pk.ka < pk.modes()[0]:
        return swap(pk), pk
    return pk, swap(pk)
