"""Score trajectory forecasts, keeping all visits by a participant together."""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np
from scipy.special import ndtr, ndtri
from scipy.stats import qmc

from human_worldmodel.learning import _passage as core

if __package__:
    from . import passage_fit as fit
else:
    import passage_fit as fit

FROZEN = "7db69279b44a345bbcbfae722691bdfa0d7a4e6c"
DIGEST = "db6396a2545df56a70029f3d5c21bca9653350bd8345d403588bfc826fb2357c"
N = fit.BINS
AT = 3
REPS = 5000
DESIGN = 37203


def locked(training):
    raw = fit.FIT.read_bytes()
    if sha256(raw).hexdigest() != DIGEST or json.loads(raw) != training.snapshot():
        raise ValueError("Training must reproduce the frozen parameters")
    return fit.Parameters.load(json.loads(raw)["fit"])


def sobol():
    # 2**15 is a complete scrambled base-2 net. This independent design
    # quantifies quadrature error, not sensitivity to patient sampling.
    return ndtri(qmc.Sobol(d=N, seed=DESIGN, scramble=True).random_base2(15))


@dataclass(frozen=True)
class Design:
    ids: np.ndarray
    target: np.ndarray
    x: np.ndarray
    scheduled: np.ndarray | None

    @classmethod
    def build(cls, population, sequence):
        rows = [e for e in population if np.isfinite(e.target[:N]).all()]
        if not rows:
            raise ValueError("No complete records")
        return cls(
            np.array([e.person for e in rows]),
            np.stack([e.target[:N] - e.history[-1] for e in rows]),
            np.stack([e.design("first")[:N] for e in rows]),
            np.stack([e.design("timed")[:N] for e in rows]) if sequence else None,
        )


def cdf_gaussian(mean, second, d):
    return 1 - np.cumprod(ndtr((d - mean) / np.sqrt(np.diag(second))), axis=1)


def factors(k):
    long = core.factor(k)
    short = core.factor(k, "adjacent")
    for l in long, short:
        err = l @ l.T - k
        if any(np.max(np.abs(np.diag(err, offset))) > 1e-9 for offset in [0, 1]):
            raise ValueError("Different marginal or adjacent moments")
    return long, short


def last_only(mean, k, last):
    beta = k[AT:, AT - 1] / k[AT - 1, AT - 1]
    error = last - mean[:, AT - 1]
    conditional = k[AT:, AT:] - np.outer(beta, k[AT - 1, AT:])
    return mean[:, AT:] + np.outer(error, beta), np.linalg.cholesky(conditional)


def revised(mean, k, past, rise, long, short, original, draws=None):
    """Only past contains observations, restricted to the first three bins."""
    if past.shape != (len(mean), AT) or (past >= rise).any():
        raise ValueError("Expect a correctly censored prefix without visits")
    base = original[:, AT - 1 : AT]
    survival = 1 - base
    if (survival == 0).any():
        raise ValueError("No sample survivors by the reissue")
    out = {"frozen": (original[:, AT:] - base) / survival}
    mu, l = core.condition(mean, long, past)
    out["full"] = core.cumulative(mu, core.offsets(l, draws), rise)
    mu, l = last_only(mean, k, past[:, -1])
    out["last"] = core.cumulative(mu, core.offsets(l, draws), rise)
    mu, l = core.condition(mean, short, past)
    target_mu, target_l = last_only(mean, short @ short.T, past[:, -1])
    if not (
        np.allclose(mu, target_mu, rtol=0, atol=1e-10)
        and np.allclose(l, target_l, rtol=0, atol=1e-10)
    ):
        raise ValueError("Earlier observations affect a first-order prediction")
    out["adjacent"] = core.cumulative(mu, core.offsets(l, draws), rise)
    return out


def fill(pred, mask, key, array, width=N):
    out = pred.setdefault(key, np.full((len(mask), width), np.nan))
    if not np.isnan(out[mask]).all() or array.shape != out[mask].shape:
        raise ValueError("Check fold assignment")
    out[mask] = array


def predictions(design, folds, external, validate):
    ids, target = design.ids, design.target
    previous = np.max(target[:, :AT], axis=1) < 20
    draws = sobol() if validate else None
    rises = fit.RISES if validate else (20,)
    estimates = {d: {} for d in rises}
    later = {}
    for recipient, p in folds.items():
        mask = np.ones(len(ids), bool) if external else ids == recipient
        if not mask.any():
            continue
        x = design.x[mask]
        mean = 25 * (x @ p.readout)
        neutral = 25 * (x[:, :, :12] @ p.history_readout)
        long, short = factors(p.second)
        full, adjacent, history = (
            core.offsets(l) for l in (long, short, core.factor(p.history_second))
        )
        for rise in rises:
            row = estimates[rise]
            for name, values in {
                "full": core.cumulative(mean, full, rise),
                "adjacent": core.cumulative(mean, adjacent, rise),
                "independent": cdf_gaussian(mean, p.second, rise),
                "history": core.cumulative(neutral, history, rise),
                "point": fit.visits(mean, rise),
                "frequency": np.broadcast_to(p.reference[rise], mean.shape),
            }.items():
                fill(row, mask, name, values)
        if design.scheduled is not None:
            scheduled = 25 * (design.scheduled[mask] @ p.readout)
            fill(estimates[20], mask, "scheduled", core.cumulative(scheduled, full, 20))
        if validate:
            for name, l in [("full", long), ("adjacent", short)]:
                fill(
                    estimates[20],
                    mask,
                    name + "_sobol",
                    core.cumulative(mean, core.offsets(l, draws), 20),
                )
            keep = previous[mask]
            if keep.any():
                q = revised(
                    mean[keep],
                    p.second,
                    target[mask & previous, :AT],
                    20,
                    long,
                    short,
                    estimates[20]["full"][mask & previous],
                )
                for name, arr in q.items():
                    fill(later, mask[previous], name, arr, width=N - AT)
    return estimates, previous, later


def summarize(ids, seen, pred, seed):
    if not pred or len(ids) != len(seen):
        raise ValueError("Check evaluation masks")
    people, inv, counts = np.unique(ids, return_inverse=True, return_counts=True)
    votes = fit.equal_weight(ids)

    def by_person(rows):
        return np.bincount(inv, weights=np.mean(rows, axis=1)) / counts

    def summary(grid):
        return (votes @ grid[:, AT - 1 :: AT]).tolist()

    risk = {}
    report = {}
    for name, values in pred.items():
        if (
            values.shape != seen.shape
            or not np.isfinite(values).all()
            or values.min() < -1e-12
            or values.max() > 1 + 1e-12
            or np.min(np.diff(values)) < -1e-12
        ):
            raise ValueError("Invalid cumulative probability: " + name)
        error = values - seen
        risk[name] = by_person(error**2)
        report[name] = {
            "score": float(risk[name].mean()),
            "by_quarter": summary(values),
            "movement_from_full": float(
                by_person(np.abs(values - pred["full"])).mean()
            ),
        }
    rng = np.random.default_rng(seed)
    sample = rng.integers(len(people), size=(REPS, len(people)))

    def compare(a, b):
        diff = risk[a] - risk[b]
        return {
            "delta": float(diff.mean()),
            "improved": int(np.sum(diff < 0)),
            "tied": int(np.sum(diff == 0)),
            "interval95": np.quantile(
                diff[sample].mean(axis=1), [0.025, 0.975]
            ).tolist(),
        }

    out = {
        "people": len(people),
        "starts": len(ids),
        "visitors": int(seen[:, -1].sum()),
        "by_quarter": summary(seen),
        "models": report,
        "full_minus": {
            name: compare("full", name)
            for name in pred
            if name != "full" and not name.endswith("_sobol")
        },
    }
    if "adjacent_sobol" in pred:
        out["numerics"] = {
            "long_minus_adjacent_sobol": compare("full_sobol", "adjacent_sobol"),
            "mean_abs_cdf": {
                k: float(by_person(np.abs(pred[k] - pred[k + "_sobol"])).mean())
                for k in ("full", "adjacent")
            },
            "worst_abs_cdf": {
                k: float(np.abs(pred[k] - pred[k + "_sobol"]).max())
                for k in ("full", "adjacent")
            },
        }
    return out


def incomplete(pop):
    y = np.stack([e.target[:N] - e.history[-1] for e in pop])
    ids = np.array([e.person for e in pop])
    observed = (y >= 20).any(axis=1)
    missing = ~np.isfinite(y).all(axis=1)
    uncertain = missing & ~observed
    weight = fit.equal_weight(ids)
    return {
        "starts": len(ids),
        "people": len(np.unique(ids)),
        "incomplete": int(missing.sum()),
        "uncertain": int(uncertain.sum()),
        "frequency_min": float(weight @ observed),
        "frequency_max": float(weight @ (observed | uncertain)),
    }


def assessment(population, folds, external):
    seed = 37202 if external else 37201
    res = {"seed": seed, "missing": incomplete(population.single)}
    for sequence, group in enumerate([population.single, population.sequence]):
        d = Design.build(group, sequence)
        origin, valid, later = predictions(d, folds, external, not sequence)
        for rise, pred in origin.items():
            seen = fit.visits(d.target, rise)
            result = summarize(d.ids, seen, pred, seed)
            key = "multiple" if sequence else "rise" + str(rise)
            res[key] = result
            print(
                "Duke" if external else "Brno",
                key,
                result["starts"],
                result["people"],
                "full minus adjacent",
                result["full_minus"]["adjacent"],
                flush=True,
            )
        if not sequence:
            seen = fit.visits(d.target[valid, AT:], 20)
            res["after15"] = summarize(d.ids[valid], seen, later, seed)
    return res


def rounded(x):
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    if isinstance(x, list):
        return [rounded(v) for v in x]
    return round(x, 9) if isinstance(x, float) else x


def study(brno, duke):
    source = fit.data.load(brno, "brno")
    tr = fit.Development(source.single)
    frozen = locked(tr)
    result = {
        "plan": fit.PLAN,
        "fit_commit": FROZEN,
        "fit_sha256": DIGEST,
        "paired_resamples": REPS,
        "units": "RPS / number of cutoffs, probabilities in [0, 1]",
        "halton_paths": len(core.normals()),
        "sobol_paths": len(sobol()),
        "sobol_seed": DESIGN,
    }
    folds = {q: tr.estimate(q) for q in tr.base.ids}
    result["brno"] = assessment(source, folds, False)
    result["duke"] = assessment(fit.data.load(duke, "duke"), {None: frozen}, True)
    return rounded(result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("duke", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    fit.base.write(fit.RESULTS, study(args.brno, args.duke), args.check)
