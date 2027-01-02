# SPDX-License-Identifier: MIT
"""Integrate all ten unobserved ternary fields given the history prefix.

All probabilities below are conditional on the two fitted components.
The exact model mean is held fixed while measuring pair availability.
"""

from __future__ import annotations

import numpy as np
from scipy.special import expit

import explicit_codes
import note_selection as ns
import poisson_pairs as pp
import source_study as ss

N = 3**10
TARGET = ns.FIELDS.index("language")
BIT = ns.BITS[TARGET]
SEEDS = (731421, 4753802)


def prior(x):
    from human_worldmodel.trials import stroke_population as pop

    z = pop.roots(np.where(x[:, 0] < 0, 70, x[:, 0]), x[:, 1])
    for j in pop.STEPS[:6]:
        z = pop.expand(z, pop.simplify(x[:, j], j), j)
    return z


class Paths:
    """Lexicographic order of states matches the fitted sampler.

    History features enter the remaining conditional logits additively.
    Store the contributions from earlier signs once per partial path.
    In the outcome logits the interaction with history is linear in age.
    """

    def __init__(self, par):
        from human_worldmodel.trials import stroke
        from human_worldmodel.trials import stroke_population as pop

        import ist_pairs as ist

        self.model = par["outcomes"]
        self.stages = par["enrollment"]["stages"][6:]
        cols = pop.STEPS[6:]
        if tuple(sorted(cols)) != tuple(range(8, 18)):
            raise ValueError("Unexpected field order")
        self.states = np.zeros((N, 18))
        self.states[:, :4] = [70.0, 0.0, 160.0, 24.0]
        self.codes = np.indices((3,) * len(cols), dtype=int).reshape(len(cols), -1).T
        self.states[:, cols] = self.codes
        self.terms = []
        d = prior(self.states[:1]).shape[1]
        z = np.empty((1, 0))
        for col, stage in zip(cols, self.stages, strict=True):
            if stage["j"] != col or list(stage["levels"]) != [0, 1, 2]:
                raise ValueError("Expected a ternary field")
            beta = np.asarray(stage["coefficients"]).T
            self.terms.append((beta[:d], z @ beta[d:]))
            values = np.tile(np.arange(3), len(z))
            z = pop.expand(np.repeat(z, 3, axis=0), values, col)
        self.beta = np.array([self.model["clinical"][k] for k in stroke.STAGES]).T
        self.base = self.offset(70)
        self.slope = self.offset(80) - self.base
        flags = ist.flags(self.states)
        self.profiles = np.column_stack([flags[k] for k in ns.FIELDS]) @ ns.BITS
        self.complete = ss.assessment(self.states).all(axis=1)
        self.keep = np.flatnonzero(self.complete)
        if len(self.keep) != 3456:
            raise ValueError("Incomplete grid")
        # Each set contains 9 states per alert profile, 18 if the
        # consciousness flag covers both drowsy and unconscious.
        base = np.flatnonzero((np.arange(ns.N) & BIT) == 0)
        self.groups = np.full((2, len(base), 18), -1, dtype=int)
        for i in (0, 1):
            for j, t in enumerate(base + i * BIT):
                indices = np.flatnonzero(self.profiles[self.keep] == t)
                if len(indices) != (18 if t & 1 else 9):
                    raise ArithmeticError("Invalid partition")
                self.groups[i, j, : len(indices)] = indices

    def offset(self, age):
        from human_worldmodel.trials import stroke

        data = self.states.copy()
        data[:, 0] = age
        z = stroke.design(stroke.features(data), 0, 0)
        return (z - z[:1]) @ self.beta

    def probabilities(self, history):
        prefix = prior(history)
        mass = np.ones((len(history), 1))
        for beta, delta in self.terms:
            v = expit((prefix @ beta)[:, None, :] + delta[None, :, :])
            a, b = v[:, :, 0], v[:, :, 1]
            rest = mass * (1 - a)
            mass = np.stack((mass * a, rest * b, rest * (1 - b)), axis=2).reshape(
                len(prefix), -1
            )
        return mass

    def forecast(self, history, arms):
        from human_worldmodel.trials import stroke

        x = np.column_stack((history, np.zeros((len(history), 10))))
        z = stroke.design(stroke.features(x), *arms.T)
        baseline = z @ self.beta
        years = np.where(x[:, 0] >= 0, (x[:, 0] - 70) / 10, 0)
        logit = (
            baseline[:, None, :]
            + self.base[None, :, :]
            + years[:, None, None] * self.slope[None, :, :]
        )
        expit(logit, out=logit)
        return stroke.probabilities(logit.reshape(-1, 4)).reshape(len(x), N, 5)

    def verify(self, history, arms, mass, pred, indices):
        """Direct conditional and outcome logits on a deterministic subset."""
        from human_worldmodel.trials import stroke
        from human_worldmodel.trials import stroke_population as pop

        n = len(indices)
        x = self.states[indices].copy()
        x[:, :8] = history
        p = stroke.forward(self.model, x, *arms)
        z = prior(x)
        m = np.ones(n)
        for stage in self.stages:
            j = stage["j"]
            v = x[:, j]
            tail = np.ones(n)
            choice = np.zeros(n)
            for label, beta in enumerate(stage["coefficients"]):
                rate = stroke.logistic(z @ beta)
                choice += np.where(v == label, tail * rate, 0)
                tail *= 1 - rate
            m *= np.where(v == 2, tail, choice)
            z = pop.expand(z, v, j)
        return max(abs(m - mass[indices]).max(), abs(p - pred[indices]).max())


def limits(risk, target, codes, ok):
    score = explicit_codes.profiles_in_pairs(risk - target[:, None], codes, ok)
    no = np.flatnonzero((np.arange(ns.N) & BIT) == 0)
    best = np.minimum(score[:, no], score[:, no + BIT]).max(axis=1)
    return (best[:, None] > 0) & (best[:, None] >= pp.FLOORS)


def integrate(paths, history, arms, *, check_all=False):
    mass = paths.probabilities(history)
    pred = paths.forecast(history, arms)
    worst = max(abs(mass.sum(axis=1) - 1).max(), abs(pred.sum(axis=2) - 1).max())
    if (mass <= 0).any() or (pred < 0).any():
        raise ArithmeticError("Invalid grid support")
    for i in range(len(history)):
        ix = (
            np.arange(N)
            if check_all and i == 0
            else np.linspace(0, N - 1, 19, dtype=int)
        )
        worst = max(worst, paths.verify(history[i], arms[i], mass[i], pred[i], ix))
    if worst > 1e-10:
        raise ArithmeticError("Direct calculation disagrees")
    avg = np.einsum("ni,nij->nj", mass, pred)
    target = avg[:, :3].sum(axis=1)
    take = paths.keep
    risk = pred[:, take, :3].sum(axis=2)
    p = mass[:, take]
    support, prob = pp.matched(risk - target[:, None], p, paths.groups)
    # Check feasibility independently using adjacent opposite signs.
    fast = limits(
        risk,
        target,
        np.broadcast_to(paths.profiles[take], risk.shape),
        np.ones(risk.shape, bool),
    )
    if not np.array_equal(support, fast):
        raise ArithmeticError("Support checks disagree")
    return avg, p.sum(axis=1), support, prob, worst


def run(study):
    from tools.evidence import cohort_stroke_fit as fit

    import cohort_stroke_completion as cc
    import ist_pairs as ist

    x, arms, sites, y, _, par = ist.prepared(study)
    paths = Paths(par)
    batch = 12
    results = []
    for j in range(0, len(y), batch):
        if j % (batch * 20) == 0:
            print("Integrating history", j, flush=True)
        sl = slice(j, j + batch)
        results.append(integrate(paths, x[sl, :8], arms[sl], check_all=j == 0))
    average, fraction, support, prob, worst = zip(*results, strict=True)
    mean = np.vstack(average)
    target = mean[:, :3].sum(axis=1)
    feasible = np.vstack(support)
    chances = np.vstack(prob)
    truth = (target - y) ** 2
    common = {"brier": truth, "complete": np.concatenate(fraction)}
    names = [s for s, _ in explicit_codes.FLOORS]
    if not np.array_equal(pp.FLOORS, [a for _, a in explicit_codes.FLOORS]):
        raise ValueError("Inconsistent weight floors")
    for j, key in enumerate(names):
        common[key + ".possible"] = feasible[:, j].astype(float)
        for i, size in enumerate(pp.RATES):
            common[key + "." + str(size)] = chances[:, j, i]

    def stats(table):
        return {
            "estimates": cc.intervals(table, sites),
            "counts": {
                k: int(v.sum()) for k, v in table.items() if k.endswith(".possible")
            },
        }

    report = {
        "n": len(y),
        "states": N,
        "assessed": len(paths.keep),
        "max_residual": max(worst),
        "integrated": stats(common),
    }
    for seed in SEEDS:
        print("Comparing draws", seed, flush=True)
        pred, codes, _, outcome, units, h = ss.assemble(
            study, seed, "history", with_assessment=True
        )
        if not np.array_equal(units, sites) or not np.array_equal(outcome, y):
            raise ArithmeticError("Recipient mismatch")
        risk = pred[:, :, :3].sum(axis=2)
        bank = risk.mean(axis=1)
        complete = h.all(axis=2)
        fresh = limits(risk, target, codes, complete)
        if (fresh & ~feasible).any():
            raise ArithmeticError("Sample outside model support")
        original = limits(risk, bank, codes, complete)
        compare = {
            "brier": (bank - y) ** 2,
            "brier_shift": (bank - y) ** 2 - truth,
            "error": bank - target,
            "abs_error": abs(bank - target),
            "squared_error": (bank - target) ** 2,
            "five_tv": abs(pred.mean(axis=1) - mean).sum(axis=1) / 2,
            "complete": complete.mean(axis=1),
        }
        for j, key in enumerate(names):
            compare[key + ".possible"] = fresh[:, j].astype(float)
            compare[key + ".own.possible"] = original[:, j].astype(float)
        report[str(seed)] = stats(compare)
    return fit.simplify(report, 12)
