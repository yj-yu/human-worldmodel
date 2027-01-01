"""A 12-week dapagliflozin exposure and HbA1c challenge.

Kobuchi et al. 2025 (doi:10.7150/ijms.111519), equations 2-6 and
Tables 2-3. Fixed oral input every 24 h, first dose at time zero.
This is a population model for research. No patient-specific random
effects have been measured. The absolute amounts are oral equivalents.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .generator import integer

KA = 57.4  # /day
CL = 229.3  # L/day, apparent, at 77 kg
VOLUME = 73.9  # L, apparent
HALF = 16.1  # days, HbA1c turnover
EC50 = 23.7  # ng/mL
EMAX = 0.034  # HbA1c percentage points/day at 8%
STUDY_HOURS = 84 * 24


@dataclass(frozen=True)
class Trace:
    """Rows are profiles, columns correspond to requested hours from the start."""

    hours: np.ndarray
    doses: np.ndarray
    clearance_l_day: np.ndarray
    depot_mg: np.ndarray
    central_mg: np.ndarray
    removed_mg: np.ndarray
    auc_ng_h_ml: np.ndarray
    plasma_ng_ml: np.ndarray
    hba1c_pct: np.ndarray


def _vector(v, lo, hi, field):
    x = np.atleast_1d(v)
    if (
        x.ndim != 1
        or not x.size
        or x.dtype.kind not in "ifu"
        or not np.all((x >= lo) & (x <= hi))
    ):
        raise ValueError(f"Invalid {field}")
    return x.astype(float)


def _profiles(kg, h0):
    w = _vector(kg, 30, 240, "weight in kg")
    h = _vector(h0, 5, 14, "baseline HbA1c")
    if w.shape != h.shape:
        raise ValueError("One weight and HbA1c per participant required")
    return w, h


def _mass(rate, dose, n, phase):
    """Superpose exactly n current and past doses at phase in [0,1] days."""

    def remaining(k):
        return np.exp(-k * phase) * np.expm1(-k * n) / np.expm1(-k)

    depot = dose * remaining(KA)
    central = (dose * remaining(rate) - depot) * KA / (KA - rate)
    return depot, central


def _reduction(rate, kout, dose, n, fraction, nodes):
    """HbA1c displacement at a reference baseline of 8%, with zero initial displacement.

    Eq. 2 and dH(0)/dt=0 imply kin=kout*H0. The prose division would
    change HbA1c even without drug and has inconsistent units. Integrate
    the forcing with an exponential decay kernel instead of sampling a
    single concentration or applying Emax to an average concentration.
    """
    z, w = nodes
    t = fraction * z
    _, central = _mass(rate, dose, n, t)
    concentration = central * (1000 / VOLUME)
    effect = EMAX * concentration / (EC50 + concentration)
    return fraction * ((np.exp(-kout * (fraction - t)) * effect) @ w)[:, None]


def _path(rate, kout, dose, days, phase, order):
    # Integrate the first few transients. Once exp(-ke*n) < 2e-18 for
    # everyone, repeated forcing is identical at double precision.
    z, w = np.polynomial.legendre.leggauss(order)
    # t=f*s^2 resolves the sharp rise after dosing. dt=2*f*s ds.
    s = (z + 1) * 0.5
    nodes = s * s, w * s
    y = np.zeros((len(rate), int(days.max()) + 1))
    decay = np.exp(-kout)
    latest = int(np.ceil(41.0 / rate.min()))
    for j in range(1, y.shape[1]):
        if j <= latest:
            shift = _reduction(rate, kout, dose, j, 1.0, nodes)
        y[:, j : j + 1] = y[:, j - 1 : j] * decay + shift
    final = y[:, days] * np.exp(-kout * phase)
    # Partial last days depend on both phase and dose count. Share them
    # after convergence without rounding or moving any blood draw.
    nonzero = phase > 0
    if nonzero.any():
        pairs = np.column_stack((np.minimum(days[nonzero] + 1, latest), phase[nonzero]))
        grid, index = np.unique(pairs, axis=0, return_inverse=True)
        inc = np.hstack([_reduction(rate, kout, dose, n, f, nodes) for n, f in grid])
        final[:, nonzero] += inc[:, index.reshape(-1)]
    return final


def simulate(weight_kg, hba1c, hours, *, mg=10, order=48):
    """First day to one year. Hour zero is just after the first oral event.

    Exact positive multiples of 24 h are troughs *before* the next event.
    The 0 and 5 mg simulations are controls for the study's 10 mg input.
    All three share the same parameters. No dose selection is implemented.
    """
    kg, h0 = _profiles(weight_kg, hba1c)
    t = _vector(hours, 0, 365 * 24, "elapsed hours")
    mg = integer(mg, 0, 10, "study mg")
    if mg not in (0, 5, 10):
        raise ValueError("Unsupported study protocol")
    order = integer(order, 8, 96, "quadrature order")
    if t.size > 10_000 or len(kg) * max(len(t), 366) > 2_000_000:
        raise ValueError("Split into smaller batches")
    days = np.maximum(np.ceil(t / 24).astype(int) - 1, 0)
    phase = (t - days * 24) / 24
    n = days + 1
    cl = CL * (kg / 77) ** 0.41
    rate = cl[:, None] / VOLUME
    gut, central = _mass(rate, mg, n, phase)
    gut = np.broadcast_to(gut, central.shape)
    removed = np.maximum(n * mg - gut - central, 0.0)
    delta = _path(rate, np.log(2) / np.full_like(rate, HALF), mg, days, phase, order)
    return Trace(
        t,
        n,
        cl,
        gut,
        central,
        removed,
        removed * (24_000 / cl[:, None]),
        central * (1000 / VOLUME),
        h0[:, None] - delta * ((h0 - 5) / 3)[:, None],
    )


@dataclass(frozen=True)
class Mixture:
    """Week-12 latent locations under specified random-effects assumptions."""

    weights: np.ndarray
    means_pct: np.ndarray
    residual_sd: float = 0.24

    def mean(self):
        return self.means_pct @ self.weights

    def sd(self):
        centered = self.means_pct - self.mean()[:, None]
        return np.sqrt(centered**2 @ self.weights + self.residual_sd**2)

    def cdf(self, threshold):
        from .levels import normal

        values = _vector(threshold, 0, 25, "threshold")
        if len(values) not in (1, len(self.means_pct)):
            raise ValueError("Expected a common threshold or one per profile")
        return (
            normal((values[:, None] - self.means_pct) / self.residual_sd) @ self.weights
        )


def week12_mixture(weight_kg, hba1c, *, nodes=13, log_sd=False):
    """Sensitivity only. Integrate independent lognormal CL and turnover.

    Interpret 13.9% and 103.9% as CV. The alternative treats them as
    log-scale SD times 100. Residual lab variation is added only once,
    at the endpoint. Plasma measurement error does not drive the ODE.
    """
    kg, h0 = _profiles(weight_kg, hba1c)
    nodes = integer(nodes, 3, 23, "nodes")
    if type(log_sd) is not bool or kg.size * nodes**2 > 150_000:
        raise ValueError("Invalid variability option or batch size")
    z, wt = np.polynomial.hermite.hermgauss(nodes)
    z *= np.sqrt(2.0)
    wt /= np.sqrt(np.pi)
    cv = np.array([0.139, 1.039])
    s = cv if log_sd else np.sqrt(np.log1p(cv**2))
    rate = (CL / VOLUME) * (kg / 77) ** 0.41
    k = np.log(2.0) / HALF
    # Decouple the two latent axes. A pre-specified pharmacology
    # sensitivity, never adjusted to the target cohort's outcomes.
    out = []
    for u in z:
        r = np.repeat(rate * np.exp(s[0] * u), nodes)[:, None]
        kout = np.tile(k * np.exp(-s[1] * z), len(kg))[:, None]
        delta = _path(r, kout, 10, np.array([84]), np.array([0.0]), 48)
        out.append(
            h0[:, None] - delta.reshape(len(kg), nodes) * ((h0 - 5) / 3)[:, None]
        )
    return Mixture(np.outer(wt, wt).ravel(), np.hstack(out))
