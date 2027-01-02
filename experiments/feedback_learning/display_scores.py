# SPDX-License-Identifier: MIT
"""Score display probabilities separately from one case drawn from those probabilities."""

import numpy as np

import display
import scoring


def terms(law, y):
    """One row per stay. Distinguish a probability forecast from a sample."""
    p = law @ display.ns.PROFILES
    if np.any(p < -1e-12) or np.any(p > 1.0 + 1e-12):
        raise ArithmeticError("Invalid marginal probability")
    p = np.clip(p, 0.0, 1.0)
    brier = (p - y) ** 2
    mismatch = np.where(y == 1, 1 - p, p)
    variance = p * (1 - p)
    np.testing.assert_allclose(mismatch, brier + variance, rtol=0, atol=2e-15)
    return p, brier, mismatch


def exchange(english, korean):
    """Exact expectation over other recipients only. Exclude the diagonal."""
    n = len(english)
    if n < 2 or korean.shape != english.shape:
        raise ValueError("Need matched stays")
    observed = (english * korean).sum(1)
    expected = (english @ (korean.sum(0)) - observed) / (n - 1)
    return {
        "same": float(observed.mean()),
        "different": float(expected.mean()),
        "gap": float((observed - expected).mean()),
    }


def summaries(laws, y):
    reference = laws["uniform"] @ display.ns.PROFILES
    aggregate = {}
    rows = {}
    for label, q in laws.items():
        p, b, m = terms(q, y)
        shift = np.abs(p - reference)
        rows[label] = np.column_stack((b.mean(1), m.mean(1), shift.mean(1)))
        aggregate[label] = {
            "brier": float(b.mean()),
            "mismatch": float(m.mean()),
            "mean_absolute_shift": float(shift.mean()),
            "mean_variance": float((p * (1 - p)).mean()),
            "frequency": p.mean(0),
            "lab_brier": b.mean(0),
            "lab_mismatch": m.mean(0),
            "lab_shift": shift.mean(0),
        }
    agreement = {
        name: exchange(laws["en" + suffix], laws["ko" + suffix])
        for name, suffix in (("single", ""), ("balanced", "_mean"))
    }
    return {"displays": aggregate, "agreement": agreement}, rows


def resample(rows, complete, repeats):
    """Use the same whole-stay draws as the point experiment before masking."""
    results = []
    for w in scoring.boot(len(complete), repeats=repeats):
        weights = w[:, complete]
        results.append((weights @ rows) / weights.sum(1, keepdims=True))
    return np.concatenate(results)


def evaluate(draws, recipients, last, outcomes, *, repeats=scoring.REPEATS):
    complete = recipients & np.isfinite(outcomes).all(1)
    truth = (outcomes[complete] > last[complete]).astype(float)
    report = {
        "total": len(outcomes),
        "displayable": int(recipients.sum()),
        "complete": int(complete.sum()),
        "observed": truth.mean(0),
        "fraction_equal_last": (outcomes[complete] == last[complete]).mean(0),
        "columns": ["brier", "mismatch", "mean_absolute_shift"],
    }
    keep = complete[recipients]
    rows = {}
    for method, laws in draws.items():
        report[method], rows[method] = summaries(
            {k: v[keep] for k, v in laws.items()}, truth
        )
    deltas = {}
    for label in rows["last"]:
        deltas[f"hybrid-last/{label}"] = rows["hybrid"][label] - rows["last"][label]
        if label != "uniform":
            for key in display.METHODS:
                deltas[f"{key}/{label}-uniform"] = (
                    rows[key][label] - rows[key]["uniform"]
                )
    data = np.column_stack(list(deltas.values()))
    replicates = resample(data, complete, repeats).reshape(repeats, len(deltas), 3)
    report["paired"] = {
        key: {"difference": v.mean(0), "ci95": scoring.ci(replicates[:, j, :])}
        for j, (key, v) in enumerate(deltas.items())
    }
    return report
