"""Forecast descriptive 12-week differences before inspecting EFFISAEM outcomes.

Only baseline summaries are used. Never use a country as a patient factor.
The change equations take no baseline HbA1c input other than for validation.
Absolute endpoints and target rates are outside the chosen support.
"""

from __future__ import annotations

import argparse
import json
import math
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import margins, transport
from human_worldmodel.trials import response as r

from . import cohort_effisaem_source as src
from .cohort_korea import same
from .exposure_train import simplify

FILE = Path(__file__).with_name("cohort_effisaem_lock.json")
SEED = 124527
N = 65536
CUTS = {"age": (51,), "bmi": (23, 27.5), "a1c": (8.5, 10), "egfr": (60, 90)}


def support(b):
    y = b["baseline"]["a1c"]
    n = b["n"]
    frac = (n - 1) / n
    a, z = 7.5, r.LIMITS["a1c"][1]
    m = y["mean"]

    # (X-a)(z-X)>=0 gives the bound. Even moving the rounded mean
    # toward the center, the smallest rounded SD remains infeasible.
    def maximum(t):
        return math.sqrt((t - a) * (z - t) / frac)

    near = m - 0.05
    return {
        "min": a,
        "max": z,
        "mean": m,
        "sd": y["sd"],
        "largest_sd": maximum(m),
        "sd_upper_rounding": maximum(near),
        "sd_lower_reported": y["sd"] - 0.05,
        "required_max_rounding": near + frac * (y["sd"] - 0.05) ** 2 / (near - a),
        "feasible": maximum(near) >= y["sd"] - 0.05,
    }


def transported(b, *, seed=SEED, n=N, independent=False):
    size = b["n"]

    def values(label):
        v = b["partitions"][label]
        return {k: r0["n"] / size for k, r0 in v.items()}

    def below(label):
        v = values(label)
        keys = src.FAMILIES[label]
        if label == "egfr":
            keys = keys[::-1]
        return [
            (x, sum(v[key] for key in keys[: i + 1])) for i, x in enumerate(CUTS[label])
        ]

    def fit(label, grid, *, factor=1.0):
        spec = b["baseline"][label]
        return transport.fit(
            grid,
            mean=factor * spec["mean"],
            sd=factor * spec["sd"],
            n=size,
            below=below(label) if label in CUTS else (),
        )

    ages = fit("age", np.arange(20, 71))
    laws = {
        "height": fit("height", np.linspace(130, 208, 781)),
        "bmi": fit("bmi", np.linspace(18, 48, 601)),
        "egfr": fit("egfr", np.linspace(30, 135, 1051)),
        # The proxy marks band membership only. The highest published
        # band cannot be represented as a continuous HbA1c measurement.
        "a1c": transport.fit([8.0, 9.25, 10.25], below=below("a1c")),
        "fpg": fit("fpg_mmol", np.linspace(75, 260, 1851), factor=r.MM),
    }
    return transport.cohort(
        n,
        seed=seed,
        ages=ages,
        female_share=values("sex")["female"],
        laws=laws,
        independent=independent,
    )


def survey(seed=SEED, mode="pooled"):
    samples = g.generate(g.MAX_N, seed=seed, low=20, high=70, mode=mode)
    ok = samples["a1c"] >= 7.5
    return {k: v[ok] for k, v in samples.items() if k != "group"}


def strata(q):
    v = {}
    for name, keys in src.FAMILIES.items():
        if name == "sex":
            i = q["female"].astype(int)
        else:
            i = np.searchsorted(CUTS[name], q[name], side="right")
            if name == "egfr":
                i = len(keys) - 1 - i
        v.update({k: i == j for j, k in enumerate(keys)})
    return v


def constraints(q, b, *, condition=True, anthropometry=True):
    """Marginal moments and optional contrasts of coarse severity scores."""
    n = b["n"]
    t = b["baseline"]
    cols = {}
    for k in ("age", "bmi", "height", "weight", "egfr", "fpg"):
        if not anthropometry and k in ("height", "weight"):
            continue
        y = t["fpg_mmol" if k == "fpg" else k]
        x = q[k] / r.MM if k == "fpg" else q[k]
        d = x - y["mean"]
        cols[k] = d
        cols[k + "_variance"] = d * d - y["sd"] ** 2 * (n - 1) / n
    groups = strata(q)
    part = b["partitions"]
    anchors = sum(groups[k] * v["baseline"]["mean"] for k, v in part["a1c"].items())
    for name, keys in src.FAMILIES.items():
        data = part[name]
        ref = keys[-1]

        def mass(k, rows=data):
            return rows[k]["n"] / n

        for k in keys[:-1]:
            cols[k + "_mass"] = groups[k] - mass(k)
            # We know marginal baseline means in each stratum, but no
            # cross-table. This equates *contrasts*, leaving one common
            # intercept free per partition for rounding of reported means.
            if name != "a1c" and condition:
                delta = data[k]["baseline"]["mean"] - data[ref]["baseline"]["mean"]
                cols[k + "_severity"] = (anchors - 10) * (
                    groups[k] / mass(k) - groups[ref] / mass(ref)
                ) - delta
    return cols


def scenario(q, b, *, switch=False, measured=False, variable=False, smoking="never"):
    """Reported background frequencies as a common mixture, prior to titration."""
    weights = [b["n"] - b["metformin"], b["metformin"] - b["su"], b["su"]]
    y = {}
    for count, bg in zip(weights, r.BACKGROUNDS[:3], strict=True):
        p = r.parameters(
            q, background=bg, measured=measured, variable=variable, smoking=smoking
        )
        df = np.zeros_like(p["cl"])
        dh = np.zeros_like(df)
        df, dh = r.transition(p, 10, 6 * r.HOURS, df, dh)
        df, dh = r.transition(p, 25 if switch else 10, 6 * r.HOURS, df, dh)
        for k, v in {
            "a1c": dh,
            "fpg": df * r.MM,
            "auc": r.area(p, 25 if switch else 10),
        }.items():
            y[k] = y.get(k, 0.0) + (count / b["n"]) * v
    return y


def matrix(cols):
    return np.column_stack(list(cols.values()))


def diagnostic(w, cols):
    gap = max(abs(w @ v) for v in cols.values())
    effective = 1 / (w @ w)
    if (
        gap > 1e-6
        or abs(w.sum() - 1) > 1e-11
        or w.min() <= 0
        or not np.isfinite(w).all()
    ):
        raise ValueError("Check calibration weights")
    return {
        "candidates": len(w),
        "constraints": len(cols),
        "effective": effective,
        "max_weight": w.max(),
        "flag": bool(effective < 500 or w.max() > 0.01),
        "max_gap": gap,
    }


def group_results(q, w, y):
    g0 = strata(q)
    data = {}
    for k, z in {"all": np.ones(len(w), dtype=bool), **g0}.items():
        u = w * z
        mass = u.sum()
        if mass <= 0:
            raise ValueError("Unsupported partition")
        u /= mass
        data[k] = {
            "share": mass,
            "effective": 1 / (u @ u),
            **{key: u @ v for key, v in y.items()},
        }
    return data


CONTRASTS = {"sex": ("female", "male"), "age": ("young", "older")}
COVARIATES = ("fpg", "egfr", "bmi", "age", "duration")
RADII = (0.01, 0.05)


def contrasts(q, w, y):
    masks = strata(q)
    results = {}
    for label, (k, j) in CONTRASTS.items():
        d = w * masks[k]
        e = w * masks[j]
        a = d / d.sum() - e / e.sum()
        results[label] = {
            **{k: a @ q[k] for k in COVARIATES},
            **{"delta_" + k: a @ v for k, v in y.items()},
        }
    return results


def paired(q, w, base, b):
    """A symmetric decomposition using both weighted sex groups as references."""
    mask = q["female"]
    mu = []
    for flag in (True, False):
        y = scenario({**q, "female": np.full(len(w), flag)}, b)
        if not np.allclose(
            y["a1c"][mask == flag], base["a1c"][mask == flag], rtol=0, atol=1e-12
        ):
            raise ValueError("Paired calculation disagrees")
        mu.append(y)
    out = {}
    u = w * mask
    v = w * (~mask)
    u /= u.sum()
    v /= v.sum()
    for k, (x, z) in [(k, (mu[0][k], mu[1][k])) for k in base]:
        total = u @ x - v @ z
        direct = 0.5 * (u + v) @ (x - z)
        composition = 0.5 * (u - v) @ (x + z)
        if abs(total - direct - composition) > 1e-9:
            raise ValueError("Sex decomposition does not add up")
        out[k] = {
            "total": total,
            "fixed_profiles": direct,
            "composition": composition,
            "pooled_profiles": w @ (x - z),
        }
    return out


def envelope(q, bal, cols, y, which, *, extra=(), radii=RADII):
    """Extreme signed mean differences under all supplied constraints.

    The two group shares are already fixed, so the contrast is linear.
    Optional extra margins pin subgroup differences to their reference
    values and are hypothetical. They are not extracted measurements.
    """
    w = bal.weights
    key = CONTRASTS[which][0]
    sel = strata(q)[key]
    p = w @ sel
    a = (sel - p) / (p * (1 - p))
    d = a * y["a1c"]
    x = {**cols}
    for k in extra:
        v = a * q[k]
        x[k + "_contrast"] = v - w @ v
    if extra:
        bal = margins.fit(matrix(x), prior=w)
        if abs(bal.weights - w).sum() > 1e-8:
            raise ValueError("Added contrasts must leave reference weights feasible")
    report = {}
    for radius in radii:
        pair = {}
        for sign, label in ((-1, "lower"), (1, "upper")):
            sol = bal.extreme(sign * d, radius)
            u = sol.weights
            checks = diagnostic(u, x)
            gap = sign * sol.mean
            if (
                abs(u @ d - gap) > 1e-9
                or abs(u @ (np.log(u) - np.log(w)) - radius) > 1e-8
                or abs(sol.dual - sol.mean) > 1e-8
            ):
                raise ValueError("Check primal or dual certificate")
            pair[label] = {
                "gap": gap,
                "dual": sign * sol.dual,
                "kl": sol.divergence,
                **checks,
                **{k: u @ (a * q[k]) for k in COVARIATES},
            }
        pair["width"] = pair["upper"]["gap"] - pair["lower"]["gap"]
        report[str(radius)] = pair
    return report


def null_distance(q, bal, cols, y, which):
    """Nearest balanced population with equal simulated group means."""
    k = CONTRASTS[which][0]
    sel = strata(q)[k]
    w = bal.weights
    p = w @ sel
    d = (sel - p) / (p * (1 - p)) * y["a1c"]
    x = {**cols, "gap": d}
    z = margins.fit(matrix(x), prior=w)
    u = z.weights
    return {
        "kl": u @ (np.log(u) - np.log(w)),
        **diagnostic(u, x),
        "contrast": contrasts(q, u, y)[which],
    }


def stress(q, bal, cols, y, which):
    return {
        "free": envelope(q, bal, cols, y, which),
        **{
            k: envelope(q, bal, cols, y, which, extra=items, radii=(0.05,))
            for k, items in {
                "fpg": ("fpg",),
                "egfr": ("egfr",),
                "both": ("fpg", "egfr"),
            }.items()
        },
        "null": null_distance(q, bal, cols, y, which),
    }


def primary(b):
    q = transported(b)
    cols = constraints(q, b)
    bal = margins.fit(matrix(cols))
    w = bal.weights
    y = scenario(q, b)
    root = {
        "balance": diagnostic(w, cols),
        "groups": group_results(q, w, y),
        "contrast": contrasts(q, w, y),
        "paired": paired(q, w, y, b),
        "stress": {k: stress(q, bal, cols, y, k) for k in CONTRASTS},
    }
    variants = {}

    def add(label, q, w, c, y):
        variants[label] = {
            "balance": diagnostic(w, c),
            "contrast": contrasts(q, w, y),
            "mean": {k: w @ v for k, v in y.items()},
        }

    for k, s in {
        "switch": {"switch": True},
        "measured": {"measured": True},
        "variable": {"variable": True},
        "smoking": {"smoking": "current"},
    }.items():
        add(k, q, w, cols, scenario(q, b, **s))
    for k, kw in {
        "marginal": {"condition": False},
        "reduced": {"anthropometry": False},
    }.items():
        c = constraints(q, b, **kw)
        add(k, q, margins.fit(matrix(c)).weights, c, y)
    for k in ("replication", "independent", "survey"):
        alt = (
            survey()
            if k == "survey"
            else transported(
                b, seed=SEED + (k == "replication"), independent=k == "independent"
            )
        )
        c = constraints(alt, b)
        z = margins.fit(matrix(c))
        f = scenario(alt, b)
        add(k, alt, z.weights, c, f)
        if k == "replication":
            variants[k]["envelope"] = {
                label: envelope(alt, z, c, f, label, radii=(0.05,))
                for label in CONTRASTS
            }
    return root, variants


def build():
    b = src.read()
    root, variants = primary(b)
    return simplify(
        {
            "baseline": sha256(src.FILE.read_bytes()).hexdigest(),
            "generator": sha256(g.FILE.read_bytes()).hexdigest(),
            "seed": SEED,
            "n": N,
            "week": 12,
            "support": support(b),
            "main": root,
            "sensitivity": variants,
        }
    )


def read():
    d = json.loads(FILE.read_bytes())
    for k, f in [("baseline", src.FILE), ("generator", g.FILE)]:
        if d[k] != sha256(f.read_bytes()).hexdigest():
            raise ValueError("Check locked inputs")
    return d


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    data = build()
    if cli.parse_args().write:
        with FILE.open("x") as file:
            json.dump(data, file, indent=2, allow_nan=False)
            file.write("\n")
    if not same(data, read()):
        raise ValueError("Review prediction changes")
    print(data["main"]["balance"])
    print(data["main"]["contrast"])


if __name__ == "__main__":
    main()
