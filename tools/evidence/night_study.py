"""Compare observed-prefix forecasts and six-hour autonomous distributions.

See NIGHT_PROTOCOL.md. Local source files only, frozen parameters. No fitting.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import night_data as data
    from . import night_kernel as k
else:
    import night_data as data
    import night_kernel as k

WEIGHTS = "e947b0987f2f231a2d9ec250ef95f06c716b2e73c57d8f0e3be1f6cda82444ed"
WEIGHT_REF = "12296e3e35033f545d2d2be7a6b527555540c4c2"
OUT = Path(__file__).with_name("night_results.json")
DRAWS = 32768
BLOCKS = 16
CONTRASTS = (
    ("memory", "duration"),
    ("duration", "chain"),
    ("recurrent", "duration"),
    ("memory", "clock"),
)
TARGETS = ("log_loss", "energy_minutes", "switch_crps")


def trained():
    raw = k.OUT.read_bytes()
    if hashlib.sha256(raw).hexdigest() != WEIGHTS:
        raise ValueError("Generator weights changed after the freeze")
    return k.Predictor(json.loads(raw))


def observed_scores(obs, p):
    """Mean over valid targets within each night."""
    if (
        p.shape != (*obs.label.shape, 5)
        or not np.isfinite(p).all()
        or not np.all(p > 0)
    ):
        raise ValueError("Invalid probability")
    np.testing.assert_allclose(p.sum(axis=2), 1.0, atol=1e-11, rtol=0.0)
    idx = np.indices(obs.label.shape)
    row, col = idx
    take = obs.valid
    n = take.sum(axis=0)
    if n.min() < 1:
        raise ValueError("No valid pairs")

    def mean(x):
        return ((x * take).sum(axis=0) / n)[:, None]

    return {
        "log_loss": mean(-np.log(p[row, col, obs.label])),
        "brier": mean(((k.HOT[obs.label] - p) ** 2).sum(axis=2)),
        "predicted_change": mean(1 - p[row, col, obs.current]),
        "observed_change": mean(obs.current != obs.label),
    }


def allocation(path):
    """Half-hour stage minutes, then changes, with time on the first axis."""
    if len(path) % 60 or np.any((path < 0) | (path >= 5)):
        raise ValueError("Need full, scored half-hour blocks")
    slots = path.reshape(-1, 60, path.shape[1])
    bins = np.stack([(slots == m).sum(axis=1) for m in range(5)], axis=2)
    return bins.transpose(1, 0, 2) * 0.5, path[1:] != path[:-1]


@dataclass
class Summary:
    times: np.ndarray
    flips: np.ndarray
    actual: np.ndarray
    count: int


def masked(path, base, truth):
    """Mask the exact same missing epochs and both incident edges in every draw."""
    times, switches = base
    valid = truth >= 0
    edges = valid[1:] & valid[:-1]
    if not np.all(valid):
        times = times.copy()
        for i in np.flatnonzero(~valid):
            times[:, i // 60] -= 0.5 * k.HOT[path[i]]
    actual = (k.HOT[np.maximum(truth, 0)] * valid[:, None]).reshape(-1, 60, 5).sum(
        axis=1
    ) * 0.5
    count = np.count_nonzero(edges & (truth[1:] != truth[:-1]))
    return Summary(times, switches[edges].sum(axis=0), actual, count)


def energy(draws, y, blocks):
    """One score per Monte Carlo block. The final axis spans coordinates."""
    if len(draws) % (2 * blocks):
        raise ValueError("Every block needs whole pairs")
    distance = np.linalg.norm(draws - y, axis=1)
    spread = np.linalg.norm(draws[::2] - draws[1::2], axis=1)
    return distance.reshape(blocks, -1).mean(axis=1) - 0.5 * spread.reshape(
        blocks, -1
    ).mean(axis=1)


def autonomous(path, labels, blocks=BLOCKS):
    base = allocation(path)
    if len(labels) != len(path):
        raise ValueError("Mismatched horizon")
    rows = []
    for truth in labels.T:
        w = masked(path, base, truth)
        flat = w.times.reshape(path.shape[1], -1)
        scores = {
            "energy_minutes": energy(flat, w.actual.ravel(), blocks),
            "switch_crps": energy(w.flips[:, None], w.count, blocks),
            "switches": np.array([w.flips.mean()]),
            "actual_switches": np.array([w.count]),
        }
        for name, a in (
            ("minutes", w.times.mean(axis=0)),
            ("actual_minutes", w.actual),
        ):
            for stage, value in zip(data.STAGES, a.sum(axis=0), strict=True):
                scores[name + "_" + stage] = np.array([value])
        rows.append(scores)
    return {m: np.stack([row[m] for row in rows]) for m in rows[0]}


def participants(nights, keep):
    ids = sorted({n.person for n, take in zip(nights, keep, strict=True) if take})
    matrix = np.array(
        [
            [int(n.person == person and ok) for n, ok in zip(nights, keep, strict=True)]
            for person in ids
        ],
        float,
    )
    return matrix / matrix.sum(axis=1, keepdims=True)


def paired(delta, resamples):
    # First collapse simulation replicates for each person. To quantify
    # simulation noise, instead collapse people within each independent block.
    people = delta.mean(axis=1)
    blocks = delta.mean(axis=0)
    interval = np.percentile(people[resamples].mean(axis=1), [2.5, 97.5])
    return {
        "difference": float(people.mean()),
        "interval": list(map(float, interval)),
        "wins": int((people < 0).sum()),
        "mc_se": float(blocks.std(ddof=1) / np.sqrt(blocks.size))
        if blocks.size > 1
        else None,
    }


def cohort(nights, obs, rows, complete):
    keep = np.array([not complete or n.known == data.SCORED for n in nights])
    mix = participants(nights, keep)
    draws = np.random.default_rng(310810).integers(0, len(mix), (5000, len(mix)))
    person = {m: {key: mix @ x for key, x in row.items()} for m, row in rows.items()}
    overall = {
        m: {key: float(z.mean()) for key, z in row.items()} for m, row in person.items()
    }
    changes = {
        a + "_minus_" + b: {
            metric: paired(person[a][metric] - person[b][metric], draws)
            for metric in TARGETS
        }
        for a, b in CONTRASTS
    }
    return {
        "people": len(mix),
        "nights": int(keep.sum()),
        "pairs": int(obs.valid[:, keep].sum()),
        "methods": overall,
        "contrasts": changes,
    }


def report(directory):
    generator = trained()
    samples = {group: data.read(directory, group) for group in ("home", "hospital")}
    obs = {g: k.design(n, data.SCORED) for g, (n, _) in samples.items()}
    u = np.random.default_rng(804377).random((data.SCORED, DRAWS))
    rows = {g: {} for g in samples}
    for method in k.METHODS:
        print("Scoring", method, flush=True)
        path = generator.draws(method, u)
        for g, targets in obs.items():
            score = observed_scores(targets, generator.observe(method, targets))
            rows[g][method] = score | autonomous(path, targets.label)
    result = {
        "frozen": WEIGHT_REF,
        "draws": DRAWS,
        "blocks": BLOCKS,
        "stages": list(data.STAGES),
    }
    for g, (nights, summary) in samples.items():
        result[g] = {"sample": summary} | {
            key: cohort(nights, obs[g], rows[g], flag)
            for key, flag in (("all", False), ("complete", True))
        }
    return result


def snapshot(obj):
    if isinstance(obj, dict):
        return {k: snapshot(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [snapshot(v) for v in obj]
    if isinstance(obj, float):
        return round(obj, 8)
    return obj


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    text = (
        json.dumps(
            snapshot(report(args.directory)),
            allow_nan=False,
            ensure_ascii=False,
            indent=2,
        )
        + "\n"
    )
    if args.write:
        OUT.write_text(text)
    elif text != OUT.read_text():
        raise SystemExit("Results differ")
    print("Verified aggregate comparison")
