"""Cross-visit tracer reconstruction. No participant records are exported.

The estimand, comparisons and numerical gates are in ORAL_HISTORY_PLAN.md.
Each fold fits on entire people. The omitted man's inputs consist exclusively
of the calibration visit(s) defined before scoring.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from itertools import combinations
import json
from pathlib import Path

import numpy as np

from .oral_label import ARMS, TIMES, observations

PLAN = "0a05c2ce950dd15a55a8c1c20fc0088990f9b0a7"
OUTPUT = Path(__file__).with_name("oral_history_summary.json")
N = 12
B = 10000
SEED = 13147
TOL = 1e-12
METHODS = ("learned", "mean", "transfer", "copy", "scale")
K = ARMS.index("BE")
# Predicted difference, then the calibration arm. No endpoint is a predictor.
CONTRASTS = {"exercise": ("BE", "BR", "FE"), "breakfast": ("BE", "FE", "BR")}


def check(y):
    if y.shape != (N, len(ARMS), len(TIMES)) or not np.isfinite(y).all():
        raise ValueError("Need complete paired tracer visits")


def coefficient(x, y, *, signed=False):
    """One parameter, no intercept, common across all post-dose times."""
    xx = np.sum(x * x)
    return float(np.clip(np.sum(x * y) / xx, -1 if signed else 0, 1)) if xx > 0 else 0.0


@dataclass(frozen=True)
class Calibration:
    target: np.ndarray
    sources: np.ndarray
    weight: float

    @classmethod
    def fit(cls, training, j):
        if j not in range(len(ARMS)):
            raise ValueError("Unknown visit")
        mu = training.mean(axis=0)
        centered = training - mu
        inputs = np.delete(centered, j, axis=1).mean(axis=1)
        return cls(mu[j], np.delete(mu, j, axis=0), coefficient(inputs, centered[:, j]))

    def predict(self, calibration):
        """Input is a pair of calibration curves, or a batch of such pairs."""
        if calibration.shape[-2:] != self.sources.shape or not np.isfinite(calibration).all():
            raise ValueError("Two calibration visits required")
        energy = np.sum(self.sources**2)
        if energy <= 0:
            raise ValueError("Zero training calibration norm")
        gain = np.sum(calibration * self.sources, axis=(-2, -1)) / energy
        residual = (calibration - self.sources).mean(axis=-2)
        return dict(
            learned=self.target + self.weight * residual,
            mean=np.broadcast_to(self.target, residual.shape),
            transfer=self.target + residual,
            copy=calibration.mean(axis=-2),
            scale=self.target * gain[..., None],
        )


def mae(true, estimated):
    return np.abs(estimated - true).mean(axis=-1)


def differences(fitted, other, idx):
    """Participant-level scores. The same resamples serve every comparison."""
    delta = fitted - other
    n = len(delta)
    estimate = delta.mean()
    summary = delta[idx].mean(axis=1)
    deletes = (delta.sum() - delta) / (n - 1)
    return dict(
        delta=estimate,
        improved=int((delta < -TOL).sum()),
        ties=int((abs(delta) <= TOL).sum()),
        worse=int((delta > TOL).sum()),
        resampled=np.percentile(summary, [2.5, 97.5]),
        omit_one_mean_interval=[deletes.min(), deletes.max()],
    )


def centers(matrix):
    # No imputation or clipping. The scale cancels when the sum is positive.
    den = matrix.sum(axis=-1)
    out = np.full(den.shape, np.nan)
    return np.divide(matrix @ np.asarray(TIMES, dtype=float), den, out=out, where=den > 0)


def time_error(observed, predicted):
    target = centers(observed)
    fitted = centers(predicted)
    present = np.isfinite(target) & np.isfinite(fitted)
    return dict(
        negative_predictions=int((predicted < 0).sum()),
        nonpositive_sums=int((predicted.sum(axis=-1) <= 0).sum()),
        available=int(present.sum()),
        undefined=int((~present).sum()),
        mae_min=mae(target, fitted) if present.all() else None,
    )


def distribution(data):
    return [np.min(data), np.median(data), np.max(data)]


def visit_fold(y, j, i):
    """All candidate inputs for one fitted fold, including its matching pair."""
    check(y)
    model = Calibration.fit(np.delete(y, i, axis=0), j)
    return model.weight, model.predict(np.delete(y, j, axis=1))


def reconstruct(y, j, idx):
    check(y)
    target = y[:, j, :]
    pred = {k: np.empty_like(target, dtype=float) for k in METHODS}
    weights = []
    matched = np.empty((N, N))
    for i in range(N):
        w, batch = visit_fold(y, j, i)
        weights.append(w)
        for name, rows in batch.items():
            pred[name][i] = rows[i]
        matched[i] = mae(target[i], batch["learned"])
    loss = {name: mae(target, curve) for name, curve in pred.items()}
    if not np.allclose(np.diag(matched), loss["learned"], atol=TOL, rtol=0):
        raise ArithmeticError("Paired reconstruction mismatch")
    comparison = {name: differences(loss["learned"], loss[name], idx) for name in METHODS[1:]}
    gain = bool(comparison["mean"]["delta"] < 0 and comparison["mean"]["improved"] >= 7)
    learned = bool(gain and max(comparison[name]["delta"] for name in ("copy", "transfer")) < 0)
    report = dict(
        held=ARMS[j],
        calibration=[a for i, a in enumerate(ARMS) if i != j],
        folds=len(weights),
        weight=distribution(weights),
        mae={name: values.mean() for name, values in loss.items()},
        center={name: time_error(target, curve) for name, curve in pred.items()},
        comparison=comparison,
        calibration_gain=gain,
        learned_gain=learned,
        observed_mean=target.mean(axis=0),
        mean_prediction={k: v.mean(axis=0) for k, v in pred.items()},
    )
    if j == K:
        primary = loss["learned"] - loss["mean"]
        report["omit_one_mean_deltas_sorted"] = np.round(np.sort((primary.sum() - primary) / (N - 1)), 4)
        report["matching"] = permutation(y, j, matched)
    return report


def permutation(y, j, matched):
    mask = ~np.eye(N, dtype=bool)
    same = matched.diagonal()
    diff = matched - same[:, None]
    ranks = 1 + np.sum((diff < -TOL) & mask, axis=1) + 0.5 * np.sum((abs(diff) <= TOL) & mask, axis=1)
    direct = []
    swapped = []
    for a, b in combinations(range(N), 2):
        training = np.delete(y, [a, b], axis=0)
        m = Calibration.fit(training, j)
        # Both targets and both calibration pairs were outside this fit.
        actual = y[[a, b], j]
        predicted = m.predict(np.delete(y[[a, b]], j, axis=1))["learned"]
        direct.append(mae(actual, predicted).mean())
        swapped.append(mae(actual, predicted[::-1]).mean())
    swap_delta = np.subtract(direct, swapped)
    return dict(
        mismatches=int(mask.sum()),
        mismatch_mae=matched[mask].mean(),
        gap=same.mean() - matched[mask].mean(),
        mean_rank=ranks.mean(),
        rank_span=distribution(ranks),
        first=int((ranks == 1).sum()),
        pairs=len(direct),
        pair_matched_mae=np.mean(direct),
        pair_swapped_mae=np.mean(swapped),
        pair_gap=swap_delta.mean(),
        pair_wins=int((swap_delta < -TOL).sum()),
        pair_ties=int((abs(swap_delta) <= TOL).sum()),
    )


def contrast_fold(training, calibration, task):
    high, low, source = map(ARMS.index, CONTRASTS[task])
    x = training[:, source]
    z = training[:, high] - training[:, low]
    a, b = x.mean(axis=0), z.mean(axis=0)
    w = coefficient(x - a, z - b, signed=True)
    return w, dict(learned=b + w * (calibration - a), mean=b, zero=np.zeros_like(b))


def held_contrast(y, task, i):
    """Exclude both held outcome curves. Only their complementary visit is visible."""
    check(y)
    source = ARMS.index(CONTRASTS[task][2])
    return contrast_fold(np.delete(y, i, axis=0), y[i, source], task)


def contrast(y, task, idx):
    check(y)
    high, low, _ = map(ARMS.index, CONTRASTS[task])
    target = y[:, high] - y[:, low]
    estimates = {k: np.empty_like(target, dtype=float) for k in ("learned", "mean", "zero")}
    weights = []
    for i in range(N):
        w, pred = held_contrast(y, task, i)
        weights.append(w)
        for k, row in pred.items():
            estimates[k][i] = row
    losses = {k: mae(target, q) for k, q in estimates.items()}
    compare = {k: differences(losses["learned"], losses[k], idx) for k in ("mean", "zero")}
    # Signs of exact zeros are distinct. Average the signed differences
    # before taking the absolute error for this secondary outcome.
    mean = target.mean(axis=1)
    estimates_mean = {k: q.mean(axis=1) for k, q in estimates.items()}
    return dict(
        held=[ARMS[high], ARMS[low]],
        calibration=CONTRASTS[task][2],
        folds=len(weights),
        weight=distribution(weights),
        mae={k: err.mean() for k, err in losses.items()},
        comparison=compare,
        average_contrast_mae={k: mae(mean, q) for k, q in estimates_mean.items()},
        sign_matches={k: int((np.sign(mean) == np.sign(q)).sum()) for k, q in estimates_mean.items()},
        contrast_gain=bool(compare["mean"]["delta"] < 0 and compare["mean"]["improved"] >= 7),
        observed_mean=target.mean(axis=0),
        mean_prediction={k: q.mean(axis=0) for k, q in estimates.items()},
    )


def analyze(y):
    check(y)
    draws = np.random.default_rng(SEED).integers(0, N, size=(B, N))
    return dict(
        plan=PLAN,
        doi="10.15125/bath-00608",
        units="plasma MPE percentage points",
        people=N,
        visits=N * len(ARMS),
        points=int(y.size),
        minutes=TIMES,
        seed=SEED,
        resamples=B,
        primary=ARMS[K],
        histories={name: reconstruct(y, i, draws) for i, name in enumerate(ARMS)},
        contrasts={name: contrast(y, name, draws) for name in CONTRASTS},
    )


def clean(obj):
    if isinstance(obj, np.ndarray):
        return clean(obj.tolist())
    if isinstance(obj, (tuple, list)):
        return [clean(x) for x in obj]
    if isinstance(obj, dict):
        return {k: clean(v) for k, v in obj.items()}
    if isinstance(obj, (np.floating, float)):
        return round(float(obj), 10)
    if isinstance(obj, np.integer):
        return int(obj)
    return obj


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path, help="Local directory with the verified Bath files")
    mode = cli.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = cli.parse_args()
    text = json.dumps(clean(analyze(observations(args.directory))), indent=2, allow_nan=False) + "\n"
    if args.write:
        OUTPUT.write_text(text, encoding="utf8")
    elif args.check:
        if text != OUTPUT.read_text(encoding="utf8"):
            raise SystemExit("Different held-visit results")
        print("Aggregate cross-visit estimates reproduced")
    else:
        print(text, end="")


if __name__ == "__main__":
    main()
