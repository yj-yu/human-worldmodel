"""Paired experiments for published empagliflozin trial protocols.

Baron et al. (2016), doi:10.1007/s13300-016-0174-y, equations 1 and 2
and supplement S1-S4. This is an explicitly simplified implementation.
It cannot predict clinical outcomes for an individual or recommend treatment.
"""

from __future__ import annotations

import numpy as np

from .generator import integer

HOURS = 168.0
PERIOD = 24.0
LAG = 0.5
NM = 0.45091  # ng/mL per nM, molecular weight 450.91 g/mol
MM = 18.0156  # mg/dL per mM glucose
Q = 6.34
KOUT = 0.0407
RATIO = 0.466
AUC50 = 703.0
PROTOCOLS = (0, 10, 25)
BACKGROUNDS = ("none", "metformin", "metformin+su", "pioglitazone")
SMOKING = ("never", "former", "current")
LIMITS = {
    "age": (20.0, 79.0),
    "bmi": (18.0, 48.0),
    "fpg": (75.0, 260.0),
    "egfr": (30.0, 135.0),
    "a1c": (6.5, 10.5),
    "duration": (0.0, 59.0),
}


def number(value, lo, hi, name):
    if (
        isinstance(value, (bool, np.bool_))
        or not isinstance(value, (int, float, np.integer, np.floating))
        or not lo <= value <= hi
    ):
        raise ValueError(f"Invalid {name}")
    return float(value)


def profile(
    *, age=50, female=False, bmi=25.0, egfr=100.0, duration=1.5, fpg=8 * MM, a1c=8.0
):
    """Explicit single synthetic profile. No identifiers, group code or persistent data."""
    if not isinstance(female, (bool, np.bool_)):
        raise TypeError("Expected boolean recorded sex")
    age = integer(age, 20, 79, "age")
    values = {
        "age": age,
        "bmi": bmi,
        "egfr": egfr,
        "duration": duration,
        "fpg": fpg,
        "a1c": a1c,
    }
    data = {
        key: np.array([number(val, *LIMITS[key], key)]) for key, val in values.items()
    }
    if duration > age - 20:
        raise ValueError("Diagnosis precedes age 20")
    return {**data, "female": np.array([female]), "effects": np.zeros((1, 6))}


def parameters(q, *, background="none", smoking="never", variable=True, measured=False):
    """Apparent PK and turnover coefficients for generated or explicit profiles.

    The six innovations are log clearance, peripheral volume, absorption,
    baseline glucose, maximal stimulation and HbA1c turnover, in that order.
    """
    if smoking not in SMOKING or background not in BACKGROUNDS:
        raise ValueError("Unsupported background scenario")
    if not isinstance(variable, bool) or not isinstance(measured, bool):
        raise TypeError("Expected boolean model switch")
    female = np.asarray(q["female"])
    if female.ndim != 1 or not len(female) or female.dtype.kind != "b":
        raise ValueError("Invalid recorded sex")
    n = len(female)
    x = {}
    for key, (lo, hi) in LIMITS.items():
        v = np.asarray(q[key])
        if (
            v.shape != (n,)
            or v.dtype.kind not in "iuf"
            or not np.all((v >= lo) & (v <= hi))
        ):
            raise ValueError(f"Invalid {key}")
        x[key] = v.astype(float, copy=False)
    if not np.all((x["age"] == np.floor(x["age"])) & (x["duration"] <= x["age"] - 20)):
        raise ValueError("Age or duration outside survey support")
    z = np.asarray(q["effects"]) if variable else np.zeros((n, 6))
    if (
        z.shape != (n, 6)
        or z.dtype.kind not in "iuf"
        or not np.all(np.isfinite(z) & (np.abs(z) <= 8))
    ):
        raise ValueError("Invalid innovations")
    clnoise, volnoise, kanoise, basenoise, gnoise, hnoise = z.T
    age = x["age"] / 50
    bmi = x["bmi"] / 25
    r = x["egfr"] / 100
    met = background in ("metformin", "metformin+su")
    su = background == "metformin+su"
    pio = background == "pioglitazone"
    smoke = (1.0, 1.02, 1.06)[SMOKING.index(smoking)]
    cl = (
        10.6
        * age ** (-0.241)
        * bmi**0.320
        * r**0.333
        * np.where(female, 0.886, 1.0)
        * smoke
        * np.exp(np.sqrt(0.142) * clnoise)
    )
    vc = 3.14 * age**0.795 * bmi**1.04 * np.where(female, 1.25, 1.0)
    logvp = (
        0.0447 / np.sqrt(0.142) * clnoise
        + np.sqrt(0.0744 - 0.0447**2 / 0.142) * volnoise
    )
    vp = 70.6 * age**0.135 * bmi**0.672 * np.where(female, 0.831, 1.0) * np.exp(logvp)
    ka = (
        0.196
        * age**0.108
        * np.where(female, 1.17, 1.0)
        * np.exp(np.sqrt(0.0262) * kanoise)
    )
    d = np.where(x["duration"] < 1, 0.5, np.where(x["duration"] <= 5, 1.0, 1.5))
    observed = x["fpg"] / MM
    baseline = (
        observed
        if measured
        else 14.2
        * np.exp(-0.497 * 8 / observed)
        * age ** (-0.100)
        * bmi**0.0248
        * r ** (-0.0364)
        * np.where(female, 0.996, 1.0)
        * d**0.0512
        * (0.995 if met else 1.0)
        * (1.01 if su else 1.0)
        * (0.999 if pio else 1.0)
        * np.exp(np.sqrt(0.0165) * basenoise)
    )
    g = (
        0.217
        * (baseline / 8) ** 1.76
        * age ** (-0.401)
        * bmi ** (-0.288)
        * r**0.512
        * np.where(female, 0.890, 1.0)
        * d**0.0117
        * (0.931 if met else 1.0)
        * (1.27 if su else 1.0)
        * (1.02 if pio else 1.0)
        * np.exp(np.sqrt(0.237) * gnoise)
    )
    kh = (
        0.00159
        * age ** (-0.241)
        * bmi**0.328
        * r ** (-0.119)
        * np.where(female, 0.858, 1.0)
        * d ** (-0.577)
        * (1.48 if met else 1.0)
        * np.exp(np.sqrt(0.0242) * hnoise)
    )
    return {
        "cl": cl,
        "vc": vc,
        "vp": vp,
        "ka": ka,
        "baseline": baseline,
        "gmax": g,
        "kh": kh,
        "a1c": x["a1c"],
    }


def protocol(mg):
    mg = integer(mg, 0, 25, "protocol")
    if mg not in PROTOCOLS:
        raise ValueError("Only placebo, 10 and 25 mg study arms are supported")
    return mg


def area(p, mg):
    """Period at steady state or first exposure through infinity, in ng·h/mL."""
    return 1000.0 * protocol(mg) / p["cl"]


def turnover(p, mg):
    auc_nm = area(p, mg) / NM
    stim = p["gmax"] * auc_nm / (AUC50 + auc_nm)
    return -p["baseline"] * stim / (1 + stim), KOUT * (1 + stim)


def transition(p, mg, hours, df, dh):
    """Carry both differences relative to the common background into the next phase."""
    if hours == 0:
        return df, dh
    target, kf = turnover(p, mg)
    kh = p["kh"]
    ef = np.exp(-kf * hours)
    eh = np.exp(-kh * hours)
    gap = kf - kh
    cross = np.divide(eh - ef, gap, out=hours * eh, where=np.abs(gap) > 1.0e-10)
    new_f = df * ef - target * np.expm1(-kf * hours)
    new_h = eh * dh + RATIO * (
        -target * np.expm1(-kh * hours) + (df - target) * kh * cross
    )
    return new_f, new_h


def response(p, mg=10, weeks=24, *, stepped=False):
    """Within-person modeled contrast. HbA1c in percentage points, FPG in mg/dL.

    stepped=True is limited to the separate four-week 10 → 25 mg protocol.
    Exposure is an interval driver, not a claim of instantaneous steady state.
    """
    mg = protocol(mg)
    weeks = number(weeks, 0, 52, "follow-up")
    if not isinstance(stepped, bool) or stepped and mg != 25:
        raise ValueError("Unsupported stepped protocol")
    df = np.zeros_like(p["cl"])
    dh = np.zeros_like(df)
    if stepped:
        df, dh = transition(p, 10, min(weeks, 4) * HOURS, df, dh)
        df, dh = transition(p, 25, max(0, weeks - 4) * HOURS, df, dh)
    else:
        df, dh = transition(p, mg, weeks * HOURS, df, dh)
    return {
        "delta_fpg": df * MM,
        "delta_a1c": dh,
        "a1c": p["a1c"] + dh,
        "auc": area(p, 10 if stepped and weeks <= 4 else mg),
    }


def _source(rate, t, steady):
    value = np.exp(-rate * t)
    return value / (-np.expm1(-rate * PERIOD)) if steady else value


def _absorb(ka, rate, t, steady):
    """Convolution of oral absorption with a central impulse mode."""
    gap = rate - ka
    start = _source(ka, t, steady)
    other = _source(rate, t, steady)
    # l'Hôpital limit at equal rates includes the preceding periods.
    limit = start * (t + (PERIOD / np.expm1(ka * PERIOD) if steady else 0.0))
    return ka * np.divide(start - other, gap, out=limit, where=np.abs(gap) > 1.0e-8)


def _mass(p, t, steady):
    """Apparent fractions of a single event, potentially including carryover."""
    cl, vc, vp, ka = [p[k][:, None] for k in ("cl", "vc", "vp", "ka")]
    k10 = cl / vc
    k12 = Q / vc
    k21 = Q / vp
    total = k10 + k12 + k21
    alpha = 0.5 * (total + np.sqrt(total * total - 4 * k10 * k21))
    beta = k10 * k21 / alpha
    pending = t < LAG
    tau = np.mod(t - LAG, PERIOD) if steady else np.maximum(t - LAG, 0.0)
    a = _absorb(ka, alpha, tau, steady)
    b = _absorb(ka, beta, tau, steady)
    central = ((alpha - k21) * a + (k21 - beta) * b) / (alpha - beta)
    peripheral = k12 * (b - a) / (alpha - beta)
    depot = _source(ka, tau, steady)
    gut = depot + pending if steady else depot
    return np.stack((gut, central, peripheral), axis=-1)


def plasma(p, mg, times, *, steady=True):
    """Profile for one or more people over a closed 24 h window.

    Times are hours from the event. Rows are people. Apparent amounts are
    oral-dose equivalents in mg, including the lagged event. No individual
    organ concentrations can be inferred from either compartment.
    """
    mg = protocol(mg)
    t = np.asarray(times)
    if (
        not isinstance(steady, bool)
        or t.ndim != 1
        or not t.size
        or t.dtype.kind not in "ifu"
        or not np.all((t >= 0) & (t <= PERIOD))
        or t.size * len(p["cl"]) > 2_000_000
    ):
        raise ValueError("Expected a bounded vector of hours in [0, 24]")
    # At exactly 24 h the next event has not been added.
    mass = _mass(p, t.astype(float)[None, :], steady) * mg
    opening = (
        _mass(p, np.zeros((1, 1)), True).sum(axis=-1) * mg if steady else float(mg)
    )
    gone = opening - mass.sum(axis=-1)
    depot, central, peripheral = np.moveaxis(mass, -1, 0)
    return {
        "plasma": 1000 * central / p["vc"][:, None],
        "depot": depot,
        "central": central,
        "peripheral": peripheral,
        "eliminated": gone,
        "auc": 1000 * gone / p["cl"][:, None],
    }
