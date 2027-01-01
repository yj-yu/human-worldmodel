"""Generate new synthetic adult profiles from fitted survey aggregates.

Age and the NHANES sex and race/origin categories are sampling variables.
The drug simulator deliberately has no argument for race or ethnicity.
Counter-indexed noise keeps repeat draws paired across design changes.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import numpy as np

GROUPS = ("hispanic", "white", "black", "asian", "other")
TRAITS = ("height", "bmi", "egfr", "a1c", "duration", "fpg")
BOUNDS = (
    (130.0, 208.0),
    (18.0, 48.0),
    (30.0, 135.0),
    (6.5, 10.5),
    (0.0, 1.0),
    (75.0, 260.0),
)
MODES = ("joint", "pooled", "independent")
AGE_MIN, AGE_MAX = 20, 79
MAX_N = 250000
FILE = Path(__file__).with_name("cohort.json")


@lru_cache(maxsize=1)
def _model():
    record = json.loads(FILE.read_bytes())
    if (
        record["version"] != 1
        or tuple(record["groups"]) != GROUPS
        or tuple(record["traits"]) != TRAITS
        or record["bounds"] != [list(pair) for pair in BOUNDS]
    ):
        raise ValueError("Incompatible cohort model")
    return record


def integer(value, lo, hi, name):
    if (
        isinstance(value, (bool, np.bool_))
        or not isinstance(value, (int, np.integer))
        or not lo <= int(value) <= hi
    ):
        raise ValueError(f"{name} must be an integer in [{lo}, {hi}]")
    return int(value)


def uniforms(seed, n, offset=0):
    """32 independent slots per index. The same 32-bit operations run in JS."""
    n = integer(n, 1, MAX_N, "n")
    seed = integer(seed, 0, 2**32 - 1, "seed")
    offset = integer(offset, 0, 2**27 - n, "offset")
    # Use the low word of a Weyl sequence and the MurmurHash3 fmix32 finalizer.
    # Monte Carlo only. No state or subject identifiers are retained.
    x = np.arange(1 + offset * 32, 1 + (offset + n) * 32, dtype=np.uint32).reshape(
        n, 32
    )
    x *= np.uint32(0x9E3779B9)
    x += np.uint32(seed)
    x ^= x >> 16
    x *= np.uint32(0x85EBCA6B)
    x ^= x >> 13
    x *= np.uint32(0xC2B2AE35)
    x ^= x >> 16
    return (x.astype(np.float64) + 0.5) / 4294967296.0


def normals(u):
    """First six columns drive physiology. Last six drive random effects."""
    phase = 2 * np.pi * u[:, 5:16:2]
    radius = np.sqrt(-2 * np.log(u[:, 4:16:2]))
    return np.stack((radius * np.cos(phase), radius * np.sin(phase)), axis=-1).reshape(
        len(u), 12
    )


def _shares(value, size):
    if value is None:
        return None
    a = np.asarray(value)
    if (
        a.shape != (size,)
        or a.dtype.kind not in "iuf"
        or not np.all(np.isfinite(a) & (a >= 0) & (a <= 1.0e6))
        or a.sum() <= 0
    ):
        raise ValueError(
            f"Expected {size} nonnegative finite recruitment weights with positive sum"
        )
    return a / a.sum()


def probabilities(model, low, high, female_share, mix):
    """Group, recorded sex and age inverse CDFs including custom recruitment."""
    low = integer(low, AGE_MIN, AGE_MAX, "minimum age")
    high = integer(high, low, AGE_MAX, "maximum age")
    if isinstance(mix, str):
        if mix not in GROUPS:
            raise ValueError("Unknown survey category")
        mix = [int(g == mix) for g in GROUPS]
    group = _shares(mix, len(GROUPS))
    if female_share is not None:
        if (
            isinstance(female_share, (bool, np.bool_))
            or not isinstance(female_share, (int, float, np.floating, np.integer))
            or not 0 <= female_share <= 1
        ):
            raise ValueError("female_share must lie in [0, 1]")
        female_share = float(female_share)
    ages = np.arange(low, high + 1)
    w = np.asarray(model["age_mass"])[:, :, ages - AGE_MIN]
    # Shape [5,2,#ages]. Reweight the sex margin before forming group shares.
    sx = w.sum(axis=-1)
    if np.any(sx <= 0):
        raise ValueError("Missing sampling support")
    if female_share is not None:
        sx = sx / sx.sum(axis=0) * np.array([1 - female_share, female_share])
    if group is None:
        group = sx.sum(axis=1) / sx.sum()
    # Two explicitly requested margins override the survey association.
    male = (
        np.full(len(GROUPS), 1.0 - female_share)
        if female_share is not None and mix is not None
        else sx[:, 0] / sx.sum(axis=1)
    )
    age_cdf = np.cumsum(w, axis=-1)
    age_cdf /= age_cdf[:, :, [-1]]
    cdf = np.cumsum(group)
    cdf[np.flatnonzero(group)[-1] :] = 1.0
    return cdf, male, age_cdf


def design(age, female, group):
    centered = (np.asarray(age) - 60.0) / 15.0
    return np.column_stack(
        (
            np.ones(len(age)),
            centered,
            centered**2,
            np.asarray(female, dtype=float) - 0.5,
            np.eye(len(GROUPS))[group],
        )
    )


def latent_traits(model, age, female, group, z, mode):
    """Conditional Gaussian ranks before inversion of the survey margins."""
    if mode not in MODES:
        raise ValueError("Invalid dependence model")
    if mode == "independent":
        latent = z
    else:
        params = model[mode]
        latent = (
            design(age, female, group) @ np.asarray(params["mean"]).T
            + z @ np.asarray(params["scale"]).T
        )
    return latent


def traits(model, age, female, group, z, mode):
    """Draw the fitted conditional Gaussian and invert each pooled marginal."""
    latent = latent_traits(model, age, female, group, z, mode)
    data = {
        key: np.interp(latent[:, j], model["grid"], model["curves"][j])
        for j, key in enumerate(TRAITS)
    }
    data["duration"] = np.floor(0.5 + data["duration"] * (age - 20)).astype(int)
    data["weight"] = data["bmi"] * (data["height"] / 100) ** 2
    return data


def condition(age, female, group, innovations, mode="joint"):
    """For aggregate survey checks. No copying of other clinical measurements."""
    age = np.asarray(age)
    female = np.asarray(female)
    group = np.asarray(group)
    innovations = np.asarray(innovations)
    if (
        age.ndim != 1
        or female.shape != age.shape
        or group.shape != age.shape
        or age.dtype.kind not in "iu"
        or group.dtype.kind not in "iu"
        or not np.all(
            (age >= 20)
            & (age <= 79)
            & (group >= 0)
            & (group < len(GROUPS))
            & np.isin(female, [False, True])
        )
        or innovations.shape != (len(age), 6)
        or not np.all(np.isfinite(innovations))
    ):
        raise ValueError(
            "Expected one valid age, recorded sex, survey code and six innovations per row"
        )
    return traits(_model(), age, female, group, innovations, mode)


def generate(
    n=1000,
    *,
    seed=42,
    low=20,
    high=79,
    female_share=None,
    mix=None,
    mode="joint",
    offset=0,
):
    """Draw n synthetic adults. Values are in cm, kg, kg/m², years, %, mg/dL
    and mL/min/1.73 m². Group is an index into GROUPS. Female is boolean.

    mix accepts one group name or five nonnegative relative recruitment
    weights in GROUPS order. Requested shares are sampling probabilities.
    The same seed and index keep random effects fixed when settings change.
    """
    model = _model()
    groups, males, ages = probabilities(model, low, high, female_share, mix)
    u = uniforms(seed, n, offset)
    g = np.searchsorted(groups, u[:, 0], side="right")
    f = u[:, 1] >= males[g]
    age = np.empty(len(g), dtype=int)
    for j in range(len(GROUPS)):
        for k in range(2):
            ids = (g == j) & (f == k)
            age[ids] = low + np.searchsorted(ages[j, k], u[ids, 2], side="right")
    z = normals(u)
    return {
        "age": age,
        "female": f,
        "group": g,
        **traits(model, age, f, g, z[:, :6], mode),
        "effects": z[:, 6:],
    }
