"""Numerical checks and arm integration for the dapagliflozin study.

Only the general, variable-transit kernel and independent verification
need SciPy. No external measurement file enters the functions here.
"""

from __future__ import annotations

from dataclasses import replace
from math import exp, lgamma, log

import numpy as np

from human_worldmodel.trials import dapa_disposition as pk

SEED = 587401
DRAWS = 8192


def normals(n=DRAWS, seed=SEED):
    """Deterministic paired latent draws shared by studies and conditions."""
    if n < 2 or n % 2:
        raise ValueError("Expected a positive even count")
    rng = np.random.Generator(np.random.PCG64(seed))
    half = rng.standard_normal(size=(n // 2, 11))
    return np.stack((half, -half), axis=1).reshape(-1, 11)


def population(p, z):
    """Apply Table 1's log-normal CVs and one retained correlation.

    The BIO footnote applies the delta method to the logit. Invert the
    stated CV of 11.1 percent. Use neither observation error nor noise
    in mean age/weight to broaden the expected concentration.
    """
    if (
        p.formation.shape != (1, 1)
        or z.ndim != 2
        or z.shape[1] != 11
        or len(z) < 1
        or not np.isfinite(z).all()
    ):
        raise ValueError("Expected one profile and n by 11 finite effects")

    def mult(cv, i):
        return np.exp(np.sqrt(np.log1p(cv * cv)) * z[:, i : i + 1])

    factor = np.exp(0.111 / (1 - pk.F) * z[:, 0:1])
    bio = pk.F * factor / (1 - pk.F + pk.F * factor)
    corr = 0.562
    v = corr * z[:, 1:2] + np.sqrt(1 - corr**2) * z[:, 10:11]
    exponent = pk.TRANSIT * mult(1.89, 8)
    return replace(
        p,
        bioavailability=bio,
        formation=p.formation * mult(0.368, 1),
        other=p.other * mult(0.313, 2),
        renal=p.renal * mult(0.619, 3),
        central_l=p.central_l * mult(0.236, 4),
        flow=p.flow * mult(0.391, 5),
        tissue_l=p.tissue_l * mult(0.463, 6),
        rate=(exponent + 1) / (pk.MTT * mult(0.603, 7)),
        shape=exponent + 2,
        metabolite_clearance=p.metabolite_clearance * mult(0.249, 9),
        metabolite_l=p.metabolite_l * np.exp(np.sqrt(np.log1p(0.447**2)) * v),
    )


def general(t, rate, shape, decay):
    """Convolve a normalized gamma PDF and a unit-amplitude exponential.

    Kummer's identity handles a slow absorption rate or a small result
    near time zero. Otherwise use the regularized incomplete gamma.
    """
    from scipy.special import gammainc, gammaln, hyp1f1, xlogy

    u, s, z = np.broadcast_arrays(rate * t, shape, decay * t)
    x = u - z
    fast = x >= s
    y = np.zeros_like(x)
    if fast.any():
        d = x[fast]
        k = s[fast]
        y[fast] = np.exp(-z[fast] + k * np.log(u[fast] / d)) * gammainc(k, d)
    if (~fast).any():
        a = u[~fast]
        k = s[~fast]
        v = x[~fast]
        y[~fast] = np.exp(xlogy(k, a) - a - gammaln(k + 1)) * hyp1f1(1, k + 1, v)
    return y


def average(p, t, history, z, batch=384):
    """Return means of parent and metabolite in ng/mL at the given times."""
    parts = []
    for j in range(0, len(z), batch):
        cohort = population(p, z[j : j + batch])
        curve = pk.profile(cohort, t, history=history, convolution=general)
        if np.max(abs(curve.balance_mg - len(history) * pk.INPUT_MG)) > 2e-9:
            raise ArithmeticError("Unbalanced dose")
        parts.append(np.stack([curve.plasma_ng_ml, curve.d3og_ng_ml], axis=1))
    return np.concatenate(parts, axis=0).mean(axis=0)


def independent(age, kg, female, crcl, hours):
    """Single-dose ODE check using a *separate* last transit state.

    Rebuild every coefficient directly. Track cumulative fluxes as
    separate ODE states, without deriving them from the dose balance.
    """
    from scipy.integrate import solve_ivp

    z = kg / 70
    metab = 7.54 * z**0.75 * (1 + 0.00502 * (crcl - 80.14))
    other = 5.35 * z**0.75 * (1 - 0.0204 * (age - 53.5))
    unchanged = 0.00310 * crcl
    sex = 0.833 if female else 1.0
    cm = 0.0799 * crcl * (0.804 if female else 1.0)
    q = 7.07 * z**0.75
    k = 6.45 / 0.475

    def model(t, y):
        dose = 0 if t <= 0 else 10 * k * exp(5.45 * log(k * t) - k * t - lgamma(6.45))
        last, central, tissue, d3og = y[:4]
        c = central / (39 * z)
        m = d3og / (2.26 * z)
        exchange = q * (c - tissue / (71.5 * z))
        f = metab * c * sex
        o = other * c * sex
        r = unchanged * c * sex
        return (
            dose - k * last,
            0.858 * k * last - exchange - f - o - r,
            exchange,
            f - m * cm,
            m * cm,
            o,
            r,
            0.142 * k * last,
            1000 * c,
        )

    grid = np.asarray(hours)
    values = solve_ivp(
        model,
        (0, grid.max()),
        [0.0] * 9,
        method="DOP853",
        t_eval=grid,
        atol=1e-13,
        rtol=3.0e-13,
        first_step=1e-3,
        max_step=0.105,
    )
    if not values.success:
        raise ArithmeticError("ODE solution failed")
    _, central, tissue, d3og, urine, other, renal, unavailable, auc = values.y
    return {
        "central_mg": central,
        "tissue_mg": tissue,
        "d3og_mg": d3og,
        "urine_d3og_mg": urine,
        "other_mg": other,
        "urine_mg": renal,
        "unavailable_mg": unavailable,
        "auc_ng_h_ml": auc,
        "plasma_ng_ml": 1000 * central / (39 * z),
        "d3og_ng_ml": 1000 * d3og * 585 / (409 * 2.26 * z),
    }


def check():
    hours = np.unique(
        np.r_[0, np.geomspace(0.00001, 48, 167), np.arange(0.4, 4, 0.02), 64, 96, 168]
    )
    worst = {}
    for age, kg, female, crcl in (
        (42, 73, False, 100),
        (69, 65, True, 32),
        (18, 40, False, 140),
        (85, 160, True, 15),
    ):
        calc = pk.profile(
            pk.cohort(age=age, kg=kg, female=female, crcl_ibw=crcl), hours
        )
        for k, v in independent(age, kg, female, crcl, hours).items():
            worst[k] = max(worst.get(k, 0.0), float(abs(v - getattr(calc, k)[0]).max()))
    if max(worst.values()) > 1e-7:
        raise ArithmeticError(worst)
    return worst


if __name__ == "__main__":
    print(check())
