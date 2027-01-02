# SPDX-License-Identifier: MIT
"""What survives when all four displayed examinations must have been recorded?

Only the ten omitted entries define a precedent. Development histories
and outcomes play no role in this screen. Integrate the same risk and
count the same 256 draws even when restricting which states may appear.
"""

from __future__ import annotations

import numpy as np

import count_pairs
import integrated
import poisson_pairs

N = 3**10
LEVELS = ("eight", "ten", "ten_alert")
SCREENS = ("any", "recorded", "five_sites")
FLOORS = ("strict", "quarter", "close")
BUDGETS = (256, 4096, 65536)


def lookup(x):
    """Index by ten joint entries, using a sentinel off the ternary grid."""
    a = np.asarray(x, float)
    if a.ndim != 2 or a.shape[1] != 10 or not np.isfinite(a).all():
        raise ValueError("Expected ten finite entries")
    valid = np.isin(a, (0, 1, 2)).all(axis=1)
    idx = np.full(len(a), N, int)
    idx[valid] = a[valid].astype(int) @ (3 ** np.arange(9, -1, -1))
    return idx


def references(cases, groups):
    """Count distinct development sites where this examination occurs."""
    keys = lookup(cases)
    _, site = np.unique(groups, return_inverse=True)
    distinct = np.unique(np.column_stack((keys, site)), axis=0)[:, 0]
    return np.bincount(distinct, minlength=N + 1)[:N]


def strata(states, bits, eligible, exact):
    """Pair the two dysphasia values at fixed seven codes and optional alert level."""
    ix = np.flatnonzero(eligible)
    sign = (bits[ix] & integrated.BIT) != 0
    labels = bits[ix] & ~int(integrated.BIT)
    if exact:
        labels = labels * 3 + states[ix, 8].astype(int)
    names, pos = np.unique(labels, return_inverse=True)
    table = [[ix[(pos == k) & (sign == s)] for s in (0, 1)] for k in range(len(names))]
    width = max(len(a) for group in table for a in group)
    indices = np.full((len(names), 2, width), -1, int)
    for i, group in enumerate(table):
        for j, a in enumerate(group):
            indices[i, j, : len(a)] = a
    if not np.array_equal(np.sort(indices[indices >= 0]), ix):
        raise ArithmeticError("Invalid group partition")
    return indices


def direct(d, mass):
    """Return feasibility and the greatest attainable minimum state probability.

    Enumerate the possible edges in each half. The two pairs must use
    the same stratum, but can be optimized independently in that stratum.
    A zero deviation or zero mass means this state is ineligible.
    """
    if d.shape != mass.shape or d.ndim != 4 or d.shape[2] != 2 or (mass < 0).any():
        raise ValueError("Expected two profiles per stratum")
    d = np.where(mass > 0, d, 0)
    a = -d[..., None, :]
    b = d[..., None]
    ok = (a > 0) & (b > 0)
    small = np.minimum(a, b)
    combined = a + b
    possible = []
    for floor in poisson_pairs.FLOORS:
        available = ok & (small >= floor * combined)
        possible.append(available.any(axis=(-1, -2)).all(axis=2).any(axis=1))
    rare = np.minimum(mass[..., None, :], mass[..., None])
    best = np.where(available, rare, 0).max(axis=(-1, -2)).min(axis=2).max(axis=1)
    result = np.column_stack(possible)
    if not np.array_equal(result[:, -1], best > 0):
        raise ArithmeticError("Invalid bottleneck")
    return result, best


def build(paths, dev, groups, held):
    keys = lookup(paths.states[:, 8:])
    if not np.array_equal(np.sort(keys), np.arange(N)):
        raise ArithmeticError("Invalid state enumeration")
    refs = references(dev[:, 8:], groups)[keys]
    inverse = np.full(N + 1, -1, int)
    inverse[keys] = np.arange(N)
    held_ids = inverse[lookup(held[:, 8:])]
    stages = {}
    for level in LEVELS:
        ok = paths.complete.copy()
        if level != "eight":
            ok &= (paths.states[:, 16:18] < 2).all(axis=1)
        for screen, threshold in zip(SCREENS, (0, 1, 5), strict=True):
            mask = ok & (refs >= threshold)
            hit = np.append(mask, False)[held_ids]
            groups = strata(paths.states, paths.profiles, mask, level == "ten_alert")
            stages[level + "." + screen] = (mask, hit, groups)
    return stages


def one_block(paths, history, arms, stages, sl):
    p = paths.probabilities(history)
    pred = paths.forecast(history, arms)
    mu = np.einsum("ni,nij->nj", p, pred)[:, :3].sum(axis=1)
    values = pred[:, :, :3].sum(axis=2) - mu[:, None]
    d = np.column_stack((values, np.zeros(len(p))))
    mass = np.column_stack((p, np.zeros(len(p))))
    estimates = {}
    for name, (mask, h, ix) in stages.items():
        eligible = mass[:, ix]
        risks = d[:, ix]
        possible, rare = direct(risks, eligible)
        q = estimates[name] = {}
        q["mass"] = p[:, mask].sum(axis=1)
        q["held"] = h[sl].astype(float)
        q["mass_minus_held"] = q["mass"] - q["held"]
        for j, key in enumerate(FLOORS):
            q[key] = possible[:, j].astype(float)
        for k in BUDGETS:
            q["at_" + str(k)] = (rare >= 1 / k).astype(float)
        for j, floor in enumerate(poisson_pairs.FLOORS):
            if j != 2 and not name.startswith("eight."):
                continue
            chance, _, _ = count_pairs.probability(risks, eligible, 256, floor)
            if (chance > possible[:, j] + 1e-10).any():
                raise ArithmeticError("Probability without a witness")
            q["chance_" + FLOORS[j]] = chance
        q["bottleneck"] = rare
    for i, level in enumerate(LEVELS):
        for j, screen in enumerate(SCREENS):
            row = estimates[level + "." + screen]
            for a, b in ((i - 1, j), (i, j - 1)):
                if a < 0 or b < 0:
                    continue
                outer = estimates[LEVELS[a] + "." + SCREENS[b]]
                for key, v in row.items():
                    if key != "mass_minus_held" and (v > outer[key] + 1e-10).any():
                        raise ArithmeticError(f"Screen increased {key}")
            for key in ("close", "chance_close"):
                row[key + "_lost"] = estimates["eight.any"][key] - row[key]
    return estimates


def run(study, *, limit=None):
    from tools.evidence import cohort_stroke_fit as fit
    from tools.evidence import cohort_stroke_source as src

    import cohort_stroke_completion as cc
    import ist_pairs as ist

    x, arms, sites, _, _, par = ist.prepared(study)
    all_x, _, units, held, _ = src.load(study)
    if np.intersect1d(units[~held], sites).size:
        raise ValueError("Overlapping development and test hospitals")
    paths = integrated.Paths(par)
    x, sites = x[:limit], sites[:limit]
    stages = build(paths, all_x[~held], units[~held], x)
    blocks = []
    batch = 12
    for j in range(0, len(x), batch):
        if j % (20 * batch) == 0:
            print("Testing development support", j, len(x), flush=True)
        sl = slice(j, j + batch)
        blocks.append(one_block(paths, x[sl, :8], arms[sl], stages, sl))
    doc = {}
    for name, (mask, _, _) in stages.items():
        rows = {
            key: np.concatenate([b[name][key] for b in blocks])
            for key in blocks[0][name]
        }
        binary = [
            "strict",
            "quarter",
            "close",
            "held",
            *["at_" + str(k) for k in BUDGETS],
        ]
        doc[name] = {
            "states": int(mask.sum()),
            "estimates": cc.intervals(rows, sites),
            "counts": {key: int(rows[key].sum()) for key in binary},
        }
    return fit.simplify(
        {"n": len(x), "development": int((~held).sum()), "rules": doc}, 15
    )
