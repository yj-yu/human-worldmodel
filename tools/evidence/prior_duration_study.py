"""Score the frozen previous-duration hypothesis. Export aggregates only."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import destination_study as study
    from . import prior_duration as fit
    from . import time_use_data as data
    from . import time_use_model as base
else:
    import destination_study as study
    import prior_duration as fit
    import time_use_data as data
    import time_use_model as base

HOLDOUT = (2016, 2017)
SEED = 20261227
CONTROL_SEED = SEED + 1
PERMUTATIONS = 100
LABELS = ("1–4", "5–14", "15–29", "30–59", "60–119", "120+")


def loss(z: np.ndarray, y: np.ndarray) -> np.ndarray:
    return np.logaddexp(0, z) - y * z


def shuffle_groups(r: fit.Rows) -> np.ndarray:
    return ((r.p * fit.N + r.i) * fit.A + r.a) * 12 + r.period


def shuffle(
    b: np.ndarray, group: np.ndarray, target: np.ndarray, rng: np.random.Generator
) -> np.ndarray:
    # A uniformly random order followed by a stable sort gives a separate
    # uniform permutation in each stratum, including length-one blocks.
    order = rng.permutation(len(b))
    result = np.empty_like(b)
    result[target] = b[order[np.argsort(group[order], kind="stable")]]
    return result


def control(years: list[fit.Rows], params: dict) -> dict:
    rng = np.random.default_rng(CONTROL_SEED)
    losses = np.zeros(PERMUTATIONS)
    count = 0
    for r in years:
        group = shuffle_groups(r)
        target = np.argsort(group, kind="stable")
        for rep in range(PERMUTATIONS):
            b = shuffle(r.b, group, target, rng)
            z = fit.predict(r._replace(b=b), params, "duration")
            losses[rep] += r.w @ loss(z, r.returns)
            count += np.count_nonzero(r.b != b)
    losses /= sum(r.w.sum() for r in years)
    return {
        "seed": CONTROL_SEED,
        "permutations": PERMUTATIONS,
        "changed_fraction": count / (PERMUTATIONS * sum(len(r.b) for r in years)),
        "mean_loss": float(losses.mean()),
        "sd_loss": float(losses.std(ddof=1)),
    }


def conditional(r: fit.Rows, scores: dict, mask: np.ndarray) -> dict:
    if not mask.any():
        return {"changes": 0}

    def mean(x: np.ndarray) -> float:
        return float(np.average(x[mask], weights=r.w[mask]))

    return {
        "changes": int(mask.sum()),
        "observed": mean(r.returns),
        **{k: {name: mean(x) for name, x in v.items()} for k, v in scores.items()},
    }


def evaluate(
    diaries: data.Diaries,
    t: study.Tables,
    params: dict,
    *,
    offset: int = 0,
    sizes: list[int] | None = None,
    detail: bool = False,
    controls: list[fit.Rows] | None = None,
) -> dict:
    g, p, minutes = data.with_spells(diaries, offset)
    eligible = minutes > 0
    change = g.current != g.future
    keep = eligible & change
    all_w = np.broadcast_to(g.weight[:, None], p.shape)
    # Compute the seven-class accuracy on every origin, including cases
    # where a new modal alternative displaces staying on an unchanged row.
    ref = study.score(g, p, t)
    all_rows = fit.rows(g, p, minutes, eligible, t)
    changed = change[eligible]
    r = fit.Rows(*(x[changed] for x in all_rows))
    if controls is not None:
        controls.append(r)
    scores = {}
    overall = {}
    identities = {}
    index = np.arange(len(r.i))
    for name in fit.MODELS:
        z = fit.predict(all_rows, params, name)
        if name == "history":
            cond = ref.conditional[keep]
            exact = ref.correct_destination[keep]
            total, right = ref.loss, ref.right
        else:
            d, full = fit.transfer(t, all_rows, z)
            cond = -np.log(d[changed][index, r.y])
            exact = d.argmax(axis=-1)[changed] == r.y
            total, right = ref.loss.copy(), ref.right.copy()
            total[eligible] = -np.log(full[np.arange(len(z)), all_rows.y])
            right[eligible] = full.argmax(axis=-1) == all_rows.y
            del d, full
        prob = base.sigmoid(z[changed])
        scores[name] = {
            "p": prob,
            "binary": loss(z[changed], r.returns),
            "brier": (prob - r.returns) ** 2,
            "six": cond,
            "accuracy": exact,
        }
        overall[name] = {
            "loss": float(np.average(total, weights=all_w)),
            "accuracy": float(np.average(right, weights=all_w)),
        }
        binary = scores[name]["binary"] - scores["history"]["binary"]
        six = cond - ref.conditional[keep]
        seven = total - ref.loss
        np.testing.assert_allclose(six, binary, atol=1e-12, rtol=0)
        np.testing.assert_allclose(seven[keep], binary, atol=1e-12, rtol=0)
        np.testing.assert_array_equal(seven[~keep], 0)
        unnormalised = (binary @ r.w, six @ r.w, np.sum(seven * all_w))
        np.testing.assert_allclose(unnormalised, unnormalised[0], atol=1e-8, rtol=1e-12)
        identities[name] = [float(x) for x in unnormalised]
    result = {
        "offset": offset,
        "origins": p.size,
        "eligible": int(eligible.sum()),
        "changes": int(change.sum()),
        "diaries": len(g.weight),
        "eligible_share": float(all_w[eligible].sum() / all_w.sum()),
        "eligible_change_share": float(r.w.sum() / all_w[change].sum()),
        "seven": overall,
        "loss_sums_vs_history": identities,
        "primary": conditional(r, scores, np.ones(len(r.y), dtype=bool)),
        "non_other": conditional(
            r,
            scores,
            (r.i != data.CLASSES.index("other")) & (r.p != data.CLASSES.index("other")),
        ),
    }
    if sizes is not None:
        deltas = np.zeros(keep.shape)
        deltas[keep] = scores["duration"]["binary"] - scores["calibration"]["binary"]
        result["duration_minus_calibration"] = float(np.sum(deltas * all_w) / r.w.sum())
        result["interval"] = study.interval(deltas, keep, g.weight, sizes, seed=SEED)
    if detail:
        result.update(
            {
                "length": {
                    label: conditional(r, scores, r.b == b)
                    for b, label in enumerate(LABELS)
                },
                "previous": {
                    label: conditional(r, scores, r.p == j)
                    for j, label in enumerate(data.CLASSES)
                },
                "return": conditional(r, scores, r.returns),
                "third": conditional(r, scores, ~r.returns),
            }
        )
    return result


def gates(primary: dict, yearly: dict, shifted: dict, shuffled: dict) -> dict:
    def best(row: dict) -> bool:
        return all(
            row["duration"]["binary"] < row[k]["binary"]
            for k in ("calibration", "history")
        )

    return {
        "interval": primary["interval"][1] < 0,
        **{str(y): best(yearly[str(y)]["primary"]) for y in HOLDOUT},
        "plus_7": best(shifted["primary"]),
        "non_other": best(primary["non_other"]),
        "shuffle": primary["primary"]["duration"]["binary"] < shuffled["mean_loss"],
    }


def report(directory: Path, test_directory: Path, download: bool = False) -> dict:
    params = json.loads(fit.FILE.read_text())
    data.files(directory, download, (*data.TRAIN, data.TEST))
    t, digest, _ = fit.history(directory)
    if (
        digest != params["history_browser_sha256"]
        or list(fit.CUTS) != params["length_cuts"]
    ):
        raise ValueError("Mismatched History tables or length bands")
    data.files(test_directory, download, HOLDOUT)
    pairs = [data.read(test_directory, year) for year in HOLDOUT]
    pooled = data.Diaries(*(np.concatenate([d[i] for d, _ in pairs]) for i in range(3)))
    sizes = [rep["diaries"] for _, rep in pairs]
    primary = evaluate(pooled, t, params, sizes=sizes, detail=True)
    samples = []
    yearly = {
        str(rep["year"]): evaluate(d, t, params, controls=samples) for d, rep in pairs
    }
    shifted = evaluate(pooled, t, params, offset=7)
    shuffled = control(samples, params)
    forward, summary = data.read(directory, data.TEST)
    checks = gates(primary, yearly, shifted, shuffled)
    return {
        "fit_sha256": hashlib.sha256(fit.FILE.read_bytes()).hexdigest(),
        "test": [rep for _, rep in pairs] + [summary],
        "replicates": study.REPLICATES,
        "seed": SEED,
        "transfer": primary,
        "by_year": yearly,
        "plus_7": shifted,
        "permuted": shuffled,
        "forward": evaluate(forward, t, params),
        "checks": checks,
        "enable_option": all(checks.values()),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument(
        "--test-directory", type=Path, help="2016 and 2017 ZIP folder, defaults to root"
    )
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = report(args.root, args.test_directory or args.root, args.download)
    print(
        result["transfer"]["primary"], result["transfer"]["interval"], result["checks"]
    )
    args.output.write_text(
        json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    )
