"""Retrospective replay with one or two new sensors. See FEEDBACK_PROTOCOL.md."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from human_worldmodel.learning import _dynamics_fit as fit
from human_worldmodel.learning import _streams as streams
from human_worldmodel.learning import dynamics_training as training
from human_worldmodel.learning import feedback
from human_worldmodel.learning._dynamics_eval import SIGNALS

if __package__:
    from . import dynamics_cli_check as check
else:
    import dynamics_cli_check as check

PLAN = "3adf41607ddf53cb8c07e40d1b207a062f4efdf1"
PIN = "cd5518681cf288f8e79aaca4eb7cbaf55659602c1d86ca99a13ecc9e7e400cce"
OUTPUT = Path(__file__).with_name("feedback.json")
ENDS = [11, 23]
ARMS = (*feedback.MASKS, "pseudo_glucose", "pseudo_pulse")


def paired(delta, draws):
    n = len(delta)
    means = delta[draws].mean(1)
    loo = (delta.sum() - delta) / (n - 1)
    return {
        "change": float(delta.mean()),
        "interval": np.quantile(means, [0.025, 0.975]).tolist(),
        "improved": int((delta < 0).sum()),
        "omit_one_range": [float(loo.min()), float(loo.max())],
    }


def score(people, draws, observed, means, radii, holds):
    _, idx, n = np.unique(people, return_counts=True, return_inverse=True)

    def group(x):
        return np.bincount(idx, weights=x) / n

    rows = {}
    for s, signal in enumerate(SIGNALS):
        target = "glucose" if s == 0 else "pulse"
        pseudo = "pseudo_pulse" if s == 0 else "pseudo_glucose"
        col = rows[signal] = {}
        for k, end in enumerate(ENDS):
            pred = {key: m[:, k, s] for key, m in means.items()} | {
                key: v[:, s] for key, v in holds.items()
            }
            y = observed[:, k, s]
            err = {key: group(abs(value - y)) for key, value in pred.items()}
            summary = col[str(5 * (end + 1))] = {
                "mae": {key: float(x.mean()) for key, x in err.items()}
            }
            intervals = summary["nominal90"] = {}
            for key, r in radii.items():
                width = r[:, k, s]
                intervals[key] = {
                    "coverage": float(group(abs(y - pred[key]) <= width).mean()),
                    "full_width": float(group(2 * width).mean()),
                }
            changes = summary["both_minus"] = {}
            for comparator in (target, pseudo, "none", "hold30"):
                changes[comparator] = {
                    **paired(err["both"] - err[comparator], draws),
                    "mean_absolute_shift": float(
                        group(abs(pred["both"] - pred[comparator])).mean()
                    ),
                }
    return rows


def one_site(
    sessions,
    engine,
    seed,
    baseline=None,
    *,
    sensors_only=False,
    remove_past_pulse=False,
):
    loc = fit.locations(sessions)
    support = fit.support(sessions, loc)
    if not sensors_only and support != baseline["evaluation"]:
        raise ValueError("Unexpected evaluation population")
    count = support["people"]
    draws = np.random.default_rng(seed).integers(0, count, size=(10000, count))
    result = {"evaluation": support, "seed": seed}
    offsets = np.arange(-24, 24)
    shape = len(loc), 2, 2
    policies = ["plan"] if sensors_only else ["plan", "unplanned"]
    for policy in policies:
        mu = {key: np.empty(shape) for key in ARMS}
        radii = {key: np.empty(shape) for key in ARMS}
        held = {key: np.empty((len(loc), 2)) for key in ["hold0", "hold30"]}
        clipped = {"pseudo_glucose": 0, "pseudo_pulse": 0}
        y = np.empty(shape)
        counts = np.zeros(2, dtype=int)
        for left in range(0, len(loc), 512):
            rows = slice(left, left + 512)
            starts = [
                (sessions[i], int(t))
                for i, t in zip(loc.session[rows], loc.step[rows], strict=True)
            ]
            diary = np.stack([s.diary[t + offsets] for s, t in starts])
            minute = np.array([((s.start + t - 24) % 288) * 5 for s, t in starts])
            past = np.stack([s.series[t - 24 : t] for s, t in starts])
            if sensors_only:
                # Held origins are fixed by the unmasked recordings.
                diary[:, :, 2:] = 0
            held["hold0"][rows] = past[:, -1]
            if remove_past_pulse:
                past[:, :, 1] = np.nan
            issue = feedback.prepare(engine, minute, diary, past, policy=policy)
            arrivals = np.stack([s.series[t : t + 6] for s, t in starts])
            counts += np.isfinite(arrivals).sum((0, 1))
            held["hold30"][rows] = arrivals[:, -1]
            first = None
            for key in ARMS:
                if key in feedback.MASKS:
                    pred = feedback.rollout(issue, arrivals, mask=key)
                else:
                    pred = feedback.rollout(
                        issue, arrivals, substitute=int(key == "pseudo_pulse")
                    )
                    clipped[key] += pred.clipped
                initial = np.concatenate([pred.mean[:, 0], pred.radius[:, 0]], axis=1)
                if first is None:
                    first = initial
                if not np.array_equal(first, initial):
                    raise ValueError("A first forecast varied by arm")
                mu[key][rows] = pred.mean[:, ENDS]
                radii[key][rows] = pred.radius[:, ENDS]
            # No outcome after +30 until after all of the predictions.
            y[rows] = np.stack([s.series[t + np.array(ENDS)] for s, t in starts])
        scores = score(loc.people, draws, y, mu, radii, held)
        if sensors_only:
            if remove_past_pulse:
                return scores[SIGNALS[0]]["60"]["both_minus"]["glucose"]
            return {
                **result,
                "arrivals": counts.tolist(),
                "clipped": clipped,
                "scores": scores,
            }
        for signal in SIGNALS:
            for h in ("60", "120"):
                for key, original in (
                    ("none", baseline["errors"]["local"][policy]),
                    ("hold0", baseline["errors"]["last"]),
                ):
                    if (
                        abs(scores[signal][h]["mae"][key] - original[signal][h]["mae"])
                        > 1e-9
                    ):
                        raise ValueError(f"Prior mismatch for {signal} at {h}")
        result[policy] = {
            "arrivals": counts.tolist(),
            "clipped": clipped,
            "scores": scores,
        }
        print(
            policy,
            [
                scores[s]["60"]["both_minus"][k]
                for s, k in zip(SIGNALS, ["glucose", "pulse"], strict=True)
            ],
            flush=True,
        )
    return result


def recreate(brno, duke):
    prior = json.loads(check.OUTPUT.read_text())
    records = check.check(brno, False)
    external = check.check(duke, True)
    model, info = training.train(
        records, progress=lambda message: print(message, flush=True)
    )
    if (
        model.pin != PIN
        or model.pin != prior["model"]
        or info["training"] != prior["training"]
    ):
        raise ValueError("Failed to reproduce the frozen fit")
    print("Frozen fit reproduced", model.pin, flush=True)
    _, held, _ = streams.split(records)
    return prior, model, held, external


def run(brno, duke):
    prior, model, held, external = recreate(brno, duke)
    return {
        "format": "hwm.feedback-study/1",
        "plan": PLAN,
        "model": model.pin,
        "sources": prior["sources"],
        "training": prior["training"],
        "brno": one_site(held, model.observer, 40107, prior),
        "duke": one_site(external, model.observer, 40108, prior["duke"]),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("duke", type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    text = json.dumps(run(args.brno, args.duke), allow_nan=False, indent=2) + "\n"
    if args.write:
        OUTPUT.write_text(text)
    elif OUTPUT.read_text() != text:
        raise ValueError("Feedback replay differs from saved report")
    print(check.published.stream.digest(OUTPUT))


if __name__ == "__main__":
    main()
