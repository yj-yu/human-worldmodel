"""Can a sensor learner use yesterday's schedule without always trusting it?

Compare three information policies at the same issued forecasts. See
PROPOSAL_PROTOCOL.md. Local aggregates only. No recording leaves the process.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import rollout_replay as replay
else:
    import rollout_replay as replay

data, model, score = replay.data, replay.model, replay.score
DAY = 288
RIDGE = 4
PROTOCOL = "4625ff654f8016dc1d03d793337be4cdeb24e216"
RULES = ("history", "literal", "weighted")
POLICIES = ("repeat", "hindsight", "alternating")
OUTPUT = replay.HERE / "proposal_results.json"


def sparse(diary):
    """Keep positive entries only. A blank bin cannot assert known inactivity."""
    x = diary.copy()
    x[..., :2] = 0
    x[..., 12] *= x[..., 2] > 0
    x[..., 13] *= x[..., 12]
    x[..., 14] *= np.any(x[..., 6:11] > 0, axis=-1)
    x[..., 15] *= x[..., 11] > 0
    x[..., 2] *= x[..., 12]
    x[..., 3:6] *= x[..., 13:14]
    x[..., 6:11] *= x[..., 14:15]
    x[..., 11] *= x[..., 15]
    return x


def propose(diary, elapsed, policy):
    """Elapsed is the number of completed bins. All starts are after day one."""
    if (
        policy not in POLICIES
        or elapsed.ndim != 1
        or not np.issubdtype(elapsed.dtype, np.integer)
        or (elapsed < DAY).any()
        or (elapsed > len(diary)).any()
    ):
        raise ValueError("proposal origin")
    at = elapsed[:, None] + np.arange(data.STEPS)
    if policy == "repeat":
        return sparse(diary[at - DAY])
    if policy == "alternating":
        at = np.where((elapsed[:, None] // DAY) % 2 == 0, at - DAY, at)
    entries = np.zeros((*at.shape, len(data.COLUMNS)), dtype=diary.dtype)
    ok = at < len(diary)
    entries[ok] = diary[at[ok]]
    return sparse(entries)


def condition(ensemble, origins, histories, entries):
    """No past diary, no future measurements, only the selected proposal."""
    clock = origins[:, None] + np.arange(-data.HISTORY, data.STEPS)
    theta = 2 * np.pi * (clock % DAY) / DAY
    exo = np.zeros((*clock.shape, len(data.COLUMNS)), dtype=np.float32)
    exo[:, :, 0], exo[:, :, 1] = np.sin(theta), np.cos(theta)
    exo[:, data.HISTORY :, 2:] = entries[..., 2:]
    x = np.concatenate((exo, model.sensors(histories)), axis=2)
    return np.mean([model.numpy_predict(w, x) for w in ensemble], axis=0)


def fit(origins, x, residual):
    """Solve one scalar regression for each available prefix and channel.

    Rows are already in issuance order. With immediate five-minute release,
    labels at a fixed lead have the same order even when some are missing.
    """
    if (
        np.any(np.diff(origins) <= 0)
        or x.shape != residual.shape
        or len(x) != len(origins)
    ):
        raise ValueError("unordered proposals")
    present = np.isfinite(residual)
    xx = np.where(present, x * x, 0)
    xz = x * np.where(present, np.clip(residual, -2, 2), 0)
    zero = np.zeros((1, *x.shape[1:]))
    gram = np.concatenate((zero, np.cumsum(xx, axis=0)))
    rhs = np.concatenate((zero, np.cumsum(xz, axis=0)))
    latest = origins[:, None] - np.arange(1, 1 + x.shape[1])
    count = np.searchsorted(origins, latest, side="right")
    indices = (count, np.arange(x.shape[1]))
    return np.clip(rhs[indices] / (RIDGE + gram[indices]), 0, 1)


@dataclass
class PathForecast:
    person: int
    origins: np.ndarray
    final: np.ndarray
    affected: np.ndarray
    history: np.ndarray
    literal: np.ndarray
    weight: np.ndarray

    @property
    def weighted(self):
        return self.history + self.weight * (self.literal - self.history)


def paths(record, ensemble):
    if record.diary is None:
        raise ValueError("missing diary")
    initial, _ = replay.replay(record, ensemble)
    if initial is None:
        return {}
    keep = initial.origins - record.start >= DAY
    if not keep.any():
        return {}
    origins = initial.origins[keep]
    elapsed = origins - record.start
    histories = record.series[elapsed[:, None] + np.arange(-data.HISTORY, 0)]
    base = initial.values["linear"][keep]
    fixed = initial.values["fixed"][keep]
    final = initial.final[keep]
    residual = (final - base) / data.SCALE
    forecasts = {}
    for policy in POLICIES:
        entries = propose(record.diary, elapsed, policy)
        any_action = entries[..., 12:].any(-1)
        affected = np.maximum.accumulate(any_action, axis=1)
        d = condition(ensemble, origins, histories, entries) - fixed
        if not np.isfinite(d).all() or np.any(np.abs(d[~affected]) > 1e-8):
            raise ValueError("nonzero action before first cue")
        d[~affected] = 0
        weights = fit(origins, d / data.SCALE, residual)
        forecasts[policy] = PathForecast(
            record.person, origins, final, affected, base, base + d, weights
        )
    return forecasts


def compare(table):
    """Paired differences in the order of RULES, the last axis."""
    if len(table) < 5 or not np.isfinite(table).all():
        raise ValueError("insufficient people")
    rng = np.random.default_rng(7314)
    ix = rng.integers(0, len(table), (10000, len(table)))
    result = {"mean": dict(zip(RULES, table.mean(0), strict=True)), "paired": {}}
    for a, b in ((2, 1), (2, 0), (1, 0)):
        delta = table[:, a] - table[:, b]
        bounds = np.percentile(delta[ix].mean(1), (2.5, 97.5))
        result["paired"][RULES[a] + "-" + RULES[b]] = {
            "delta": delta.mean(),
            "bounds": bounds,
            "lower": int((delta < 0).sum()),
        }
    return result


def summarize(paths):
    ids = np.concatenate([np.full(len(p.origins), p.person) for p in paths])
    truth = np.concatenate([p.final for p in paths])
    affected = np.concatenate([p.affected for p in paths])
    weight = np.concatenate([p.weight for p in paths])
    err = np.stack(
        [np.abs(np.concatenate([getattr(p, k) for p in paths]) - truth) for k in RULES],
        axis=-1,
    )
    out = {
        "issued": len(ids),
        "sessions": len(paths),
        "people": len(np.unique(ids)),
        "by_horizon": {},
    }
    for h in data.ENDPOINTS:
        j = h - 1
        stats = {}
        out["by_horizon"][str(5 * h)] = stats
        for key, mask in (
            ("all", np.ones(len(ids), bool)),
            ("affected", affected[:, j]),
        ):
            group = {"issued": int(mask.sum())}
            stats[key] = group
            observed = np.isfinite(truth[:, j]) & mask[:, None]
            people = [np.unique(ids[ok]) for ok in observed.T]
            common = np.intersect1d(*people)
            group["people"] = len(common)
            rows = []
            for i, name in enumerate(replay.SIGNALS):
                ok = observed[:, i] & np.isin(ids, common)
                channel = {
                    "observed": int(observed[:, i].sum()),
                    "people_with_target": len(people[i]),
                    "scored": int(ok.sum()),
                }
                group[name] = channel
                if len(common) < 5:
                    continue
                mae = score.person_mean(ids[ok], err[ok, j, i])
                rows.append(mae / data.SCALE[i])
                channel.update(compare(mae))
                if key == "affected":
                    channel["mean_weight"] = score.person_mean(
                        ids[ok], weight[ok, j, i]
                    ).mean()
            if len(common) >= 5:
                group["joint"] = compare(np.mean(rows, axis=0))
    return out


def samples(directory, folder=None):
    traces, models, hashes = replay.sources(directory, folder, keep_diary=True)
    saved = json.loads(replay.OUTPUT.read_text(encoding="utf8"))[
        "duke" if folder is None else "brno"
    ]
    if saved["weights"] != hashes:
        raise ValueError("model mismatch")
    return traces, models, hashes


def evaluate(directory, folder=None):
    traces, models, hashes = samples(directory, folder)
    runs = {p: [] for p in POLICIES}
    for record in traces:
        for policy, path in paths(record, models[record.person]).items():
            runs[policy].append(path)
    cohorts = {policy: summarize(v) for policy, v in runs.items()}
    for policy, summary in cohorts.items():
        print(
            policy,
            summary["issued"],
            score.clean(summary["by_horizon"]["60"]["all"]["joint"]),
            flush=True,
        )
    return {
        "weights": hashes,
        "selected_people": len(models),
        "selected_sessions": len(traces),
        "policies": cohorts,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("folds", type=Path)
    parser.add_argument("duke", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = {
        "protocol": PROTOCOL,
        "credit": replay.CREDITS,
        "minutes": [5 * h for h in data.ENDPOINTS],
        "penalty": RIDGE,
        "brno": evaluate(args.brno, args.folds),
        "duke": evaluate(args.duke),
    }
    text = (
        json.dumps(score.clean(result), sort_keys=True, indent=2, allow_nan=False)
        + "\n"
    )
    if args.check:
        if OUTPUT.read_text(encoding="utf8") != text:
            raise ValueError("result mismatch")
    else:
        OUTPUT.write_text(text, encoding="utf8")


if __name__ == "__main__":
    main()
