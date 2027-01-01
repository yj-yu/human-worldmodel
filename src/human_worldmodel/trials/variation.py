"""Conditional spread on a fixed synthetic profile and its paired edit.

No inference about a specific person. Scores use published random effect
variances, independently of the observed recruitment variables. Matching
the draws across edits is a modeling convention.
"""

from __future__ import annotations

import numpy as np

from . import fasting as f
from . import generator as g
from . import response as r

DRAWS = 1024
# Disjoint from generated cohorts (1 through 250000).
OFFSET = 1 << 20
SOURCES = ("all", "pk", "response", "fixed")


def innovations(*, seed=1245, n=DRAWS, source="all"):
    """The first three slots drive apparent PK, the last three response."""
    if source not in SOURCES:
        raise ValueError("Unknown source of variation")
    n = g.integer(n, 1, 8192, "n")
    z = g.normals(g.uniforms(seed, n, offset=OFFSET))[:, 6:].copy()
    if source in ("response", "fixed"):
        z[:, :3] = 0
    if source in ("pk", "fixed"):
        z[:, 3:] = 0
    return z


def _one(q, k):
    a = np.asarray(q[k])
    if a.shape != (1,):
        raise ValueError(f"Expected a single profile for {k}")
    return a


def _repeat(q, z, *, fasting=None):
    fields = {
        k: np.repeat(_one(q, k), len(z))
        for k in (*r.LIMITS, "female")
        if k != "fpg" or fasting is None
    }
    if fasting is not None:
        fields["fpg"] = np.full(len(z), fasting)
    return {**fields, "effects": z}


def _contrast(a, b):
    return {
        name: np.quantile(values, f.PROBS).tolist()
        for name, values in [("original", a), ("current", b), ("difference", b - a)]
    }


def compare(
    original,
    current=None,
    *,
    seed=1245,
    n=DRAWS,
    source="all",
    mg=10,
    weeks=24,
    hour=1.5,
    steady=True,
    background="none",
    smoking="never",
    measured=False,
):
    """Compare two one-row profiles on identical latent draws.

    Returns P10/P50/P90 for each profile and for each paired change.
    AUC is always a steady 24-hour exposure. The hour and steady arguments
    select the separate plasma concentration and cumulative AUC.
    """
    z = innovations(seed=seed, n=n, source=source)

    def run(q):
        p = r.parameters(
            _repeat(q, z), background=background, smoking=smoking, measured=measured
        )
        y = r.response(p, mg, weeks)
        pk = r.plasma(p, mg, [hour], steady=steady)
        return {**y, "plasma": pk["plasma"][:, 0], "cumulative": pk["auc"][:, 0]}

    a = run(original)
    b = a if current is None else run(current)
    return {
        "n": len(z),
        "source": source,
        "flagged": int(np.count_nonzero(b["a1c"] < 4)),
        "metrics": {
            k: _contrast(a[k], b[k])
            for k in ("auc", "delta_a1c", "delta_fpg", "plasma", "cumulative")
        },
    }


def scenarios(
    q,
    *,
    mg=10,
    weeks=24,
    variable=True,
    background="none",
    smoking="never",
    measured=False,
):
    """Explore synthetic baseline scenarios with one shared set of effects.

    This path excludes any existing FPG and does not mutate q. The locked
    decision rule selected HbA1c only. Return the actual proposed value
    even if it lies outside the response range. Never extrapolate a response.
    """
    levels = f.quantiles({"a1c": _one(q, "a1c")}, "a1c")[0]
    z = np.asarray(q["effects"]) if variable else np.zeros((1, 6))
    if z.shape != (1, 6):
        raise ValueError("Expected one set of random effects")
    rows = []
    for u, x in zip(f.PROBS, levels, strict=True):
        row = {"quantile": u, "fpg": float(x), "response": None}
        if r.LIMITS["fpg"][0] <= x <= r.LIMITS["fpg"][1]:
            p = r.parameters(
                _repeat(q, z, fasting=x),
                variable=variable,
                background=background,
                smoking=smoking,
                measured=measured,
            )
            y = r.response(p, mg, weeks)
            row["response"] = {
                "baseline": float(p["baseline"][0] * r.MM),
                **{k: float(v[0]) for k, v in y.items()},
            }
        rows.append(row)
    return rows


def renal_scenarios(
    q,
    bun,
    *,
    mg=10,
    weeks=24,
    hour=1.5,
    steady=True,
    variable=True,
    background="none",
    smoking="never",
    measured=False,
):
    """Hold all effects fixed and vary the missing filtration input.

    q is a one-row synthetic cohort dictionary. Serum creatinine, the
    original eGFR and survey labels are never read. bun is an assumed
    LBXSBU in mg/dL on the reference instrument scale. The 10/50/90
    probabilities apply to the baseline alone. Do not interpret the three
    outputs as quantiles of response or as treatment advice.
    """
    from . import renal

    bun = r.number(bun, 2, 75, "BUN")
    r.protocol(mg)
    r.number(weeks, 0, 52, "follow-up")
    r.number(hour, 0, 24, "hour")
    if not all(isinstance(option, bool) for option in (variable, measured, steady)):
        raise TypeError("Expected boolean model options")
    if background not in r.BACKGROUNDS or smoking not in r.SMOKING:
        raise ValueError("Unsupported protocol context")
    known = {key: _one(q, key) for key in renal.SCALE}
    levels = renal.quantiles({**known, "bun": [bun]})[0]
    z = np.asarray(q["effects"]) if variable else np.zeros((1, 6))
    if z.shape != (1, 6) or z.dtype.kind not in "iuf" or not np.all(np.abs(z) <= 8):
        raise ValueError("Expected one set of random effects")
    fpg = r.number(_one(q, "fpg")[0], *r.LIMITS["fpg"], "fpg")
    common = {**known, "effects": z, "fpg": np.array([fpg])}
    rows = []
    for u, level in zip(renal.PROBS, levels, strict=True):
        row = {"quantile": u, "egfr": float(level), "response": None}
        if r.LIMITS["egfr"][0] <= level <= r.LIMITS["egfr"][1]:
            p = r.parameters(
                {**common, "egfr": np.array([level])},
                variable=variable,
                background=background,
                smoking=smoking,
                measured=measured,
            )
            response = r.response(p, mg, weeks)
            pk = r.plasma(p, mg, [hour], steady=steady)
            row["response"] = {
                **{key: float(value[0]) for key, value in response.items()},
                "plasma": float(pk["plasma"][0, 0]),
                "cumulative": float(pk["auc"][0, 0]),
                "cl": float(p["cl"][0]),
            }
        rows.append(row)
    return rows
