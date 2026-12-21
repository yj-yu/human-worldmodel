"""Evaluate compartment-specific updates and transfer across visits.

All comparisons in GLUCOSE_TRANSFER_PROTOCOL.md are exploratory.
No fitted folds, visit-specific weights or predictions are serialized.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import glucose_transfer as m
    from . import glucose_transfer_plot as figure
    from . import glucose_update_study as earlier
else:
    import glucose_transfer as m
    import glucose_transfer_plot as figure
    import glucose_update_study as earlier

PROTOCOL = "82b5c719dd1de5f3bf9f44c8420c294d11c9d3e8"
OUTPUT = Path(__file__).with_name("glucose_transfer_results.json")
ASSET = earlier.ASSET.with_name("hwm_transfer_data.js")
INDEX = np.searchsorted(m.TIMES, m.MEASURE)
CHANNELS = ("rate", "glucose")
EPSILON = 1e-10
stack = earlier.stack


def paired(new, old):
    if not new.shape == old.shape or new.ndim != 1 or len(new) < 2:
        raise ValueError("Expected paired person scores")
    delta = new - old
    delta[np.abs(delta) < EPSILON] = 0
    return earlier.contrast(delta, np.zeros_like(delta))


def magnitude(z):
    return np.abs(z).reshape(len(z), -1).mean(axis=1)


def summaries(errors, comparisons, time=False):
    """Errors keep people first and time last, including all donor trials."""
    out, values = {}, {}
    for name, error in errors.items():
        if not np.isfinite(error).all():
            raise ValueError("Nonfinite errors")
        row = earlier.data.summary(error)
        values[name] = magnitude(error)
        if time:
            row["byTime"] = np.abs(error).reshape(-1, error.shape[-1]).mean(axis=0)
        out[name] = row
    differences = {}
    for name, ref in comparisons:
        differences.setdefault(name, {})[ref] = paired(values[name], values[ref])
    return {"scores": out, "minus": differences}


def within(models, curve, history, times, readings):
    """No later samples or withheld outcomes are passed in here."""
    ll = m.evidence(curve, times, readings)
    result = {
        name: m.average(w, curve[None, ..., m.TIMES])[..., 0, :, :]
        for name, w in m.choices(ll).items()
    }
    estimate = models.linear.predict(history, times, readings)
    result["mean"] = np.broadcast_to(models.linear.means[history], estimate.shape)
    result["linear"] = estimate
    # A disconnected output comparison. It need not have common state weights.
    result["split"] = np.stack(
        [result["diagonal_none"][..., 0, :], result["diagonal"][..., 1, :]], axis=-2
    )
    return result


def decompose(old, new):
    revision = new - old
    sq = (revision**2).mean()
    alignment = 2 * (old * revision).mean()
    delta = (new**2 - old**2).mean()
    if not np.isclose(sq + alignment, delta, atol=1e-9):
        raise ValueError("Squared error identity")
    return {"revisionSquared": sq, "alignment": alignment, "delta": delta}


def within_scores(
    forecasts, truth, times, first=None, decomposition=False, glucose_only=False
):
    idx = np.searchsorted(m.TIMES, times)
    out = {"minutes": times}
    for endpoint, channel in enumerate(CHANNELS):
        if glucose_only and channel != "glucose":
            continue
        target = truth if glucose_only else truth[..., endpoint, idx]
        errors = {k: v[..., endpoint, idx] - target for k, v in forecasts.items()}
        refs = list(m.BASE.items())
        refs += [
            ("product_response", k)
            for k in ("product_both", "diagonal", "mean", "linear", "split")
        ]
        refs += [("mixed_response", "mixed_both"), ("product_both", "diagonal")]
        info = summaries(errors, refs, time=decomposition)
        if first is not None:
            info["minusFirst"] = {
                k: paired(
                    magnitude(v), magnitude(first[k][..., endpoint, idx] - target)
                )
                for k, v in errors.items()
            }
            info["firstScores"] = {
                k: earlier.data.summary(v[..., endpoint, idx] - target)
                for k, v in first.items()
            }
        if decomposition:
            info["squared"] = {
                k: decompose(errors[base], errors[k]) for k, base in m.BASE.items()
            }
        out[channel] = info
    return out


def sensitivity(models, grid, history):
    """Home point is a training mean. All derivatives are checked by differences."""
    curve = grid[history]
    g = models.linear.means[history, 1, INDEX[0]]
    weights = m.choices(m.evidence(curve, [30], [g]))
    result = {}
    eps = 0.001
    y = np.array([[g - eps], [g + eps]])
    trial = within(models, curve, history, (30,), y)
    # This is precisely the column for glucose at 30 minutes.
    j = len(m.TIMES) + INDEX[0]
    c = models.linear.covariance
    result["linear"] = (c[j] / (c[j, j] + m.NOISE**2)).reshape(2, -1)
    for name in m.BASE:
        rule = "both" if name == "diagonal" else name.split("_")[1]
        result[name] = m.gain(weights[name], curve, rule)[:, m.TIMES]
    for name, val in result.items():
        fd = (trial[name][1] - trial[name][0]) / (2 * eps)
        np.testing.assert_allclose(fd, val, rtol=1e-6, atol=1e-8)
    return {k: v[:, m.TIMES > 30] for k, v in result.items()}


def gain_summary(gains):
    result = {"minutes": m.TIMES[m.TIMES > 30]}
    for j, channel in enumerate(CHANNELS):
        stats = {}
        baseline = gains["linear"][:, :, j, :]
        for k, v in gains.items():
            a = v[:, :, j, :]
            flat = (np.abs(a) < EPSILON) | (np.abs(baseline) < EPSILON)
            opposite = (np.sign(a) != np.sign(baseline)) & ~flat
            stats[k] = {
                "mean": a.mean(axis=(0, 1)),
                "absolute": np.abs(a).mean(),
                "opposite": int(opposite.sum()),
                "flatEither": int(flat.sum()),
                "n": a.size,
            }
        result[channel] = stats
    return result


def branches(training, grid, ref, positive, negative, readings):
    """One observation series informs a matched pair of held-out conditions."""
    targets = [positive, negative]
    ll = m.evidence(grid[ref], m.MEASURE, readings)
    curves = grid[targets][..., m.TIMES]
    forecasts = {name: m.average(w, curves) for name, w in m.choices(ll).items()}
    forecasts.update(m.transfer(training, ref, targets, readings))
    return forecasts


def transfer_data(obs, i, grid):
    """Donor zero is the correctly paired reference. All others are controls."""
    training = np.delete(obs, i, axis=0)
    held = obs[i]
    tasks = []
    for ref, positive, negative in m.ACTIONS.values():
        order = [i] + [j for j in range(len(obs)) if j != i]
        readings = obs[order, ref, 1, :][:, INDEX]
        tasks.append(branches(training, grid, ref, positive, negative, readings))
    target = np.stack([held[[a, b]] for _, a, b in m.ACTIONS.values()])
    return stack(tasks), target


def action_scores(transfer, observations, selection):
    """Separate absolute levels and within-person action contrasts.

    predictions: person × rotation × donor × target × channel × minute.
    The two primary rotations are pooled before resampling.
    """
    results = {}
    for j, channel in enumerate(CHANNELS):
        levels = observations[:, selection][..., j, :]
        subset = {k: v[:, selection][..., j, :] for k, v in transfer.items()}

        def score(truth, predictions, contrasts):
            # First donor is the correct visit. All others are deliberate mismatches.
            errors = {k: v[:, :, 0] - truth for k, v in predictions.items()}
            if contrasts:
                errors["zero"] = -truth
            refs = [(k, "mean") for k in errors if k != "mean"]
            refs += list(m.BASE.items())
            result = summaries(errors, refs)
            result["observedMean"] = truth.mean()
            result["predictedMean"] = {
                k: v[:, :, 0].mean() for k, v in predictions.items()
            }
            result["unpaired"] = {}
            for name, value in predictions.items():
                if name.endswith("_none") or name == "mean":
                    continue
                mismatched = value[:, :, 1:] - truth[:, :, None]
                good = errors[name]
                result["unpaired"][name] = {
                    **earlier.data.summary(mismatched),
                    "pairedMinusUnpaired": paired(
                        magnitude(good), magnitude(mismatched)
                    ),
                }
            result["changeFromPrior"] = {
                k: np.abs(
                    v[:, :, 0] - predictions[m.BASE.get(k, "mean")][:, :, 0]
                ).mean()
                for k, v in predictions.items()
                if k in m.BASE or k in ("linear", "common")
            }
            return result

        results[channel] = {
            "levels": score(levels, subset, False),
            "contrast": score(
                levels[:, :, 0] - levels[:, :, 1],
                {k: v[:, :, :, 0] - v[:, :, :, 1] for k, v in subset.items()},
                True,
            ),
        }
    return results


def study(obs, external, folds, population):
    first, second, gains, actions, truth = [], [], [], [], []
    for i, models in enumerate(folds):
        grid = m.bank(models.joint.points)
        for times, collect in (([30], first), (m.MEASURE, second)):
            ys = obs[i, :, 1, :][:, INDEX[: len(times)]]
            collect.append(
                stack([within(models, grid[h], h, times, y) for h, y in enumerate(ys)])
            )
        gains.append(stack([sensitivity(models, grid, h) for h in range(3)]))
        predictions, y = transfer_data(obs, i, grid)
        actions.append(predictions)
        truth.append(y)
    first, second = stack(first), stack(second)
    ext = within(
        population, m.bank(population.joint.points)[3], 3, [30], external[:, 0:1]
    )
    stats = within_scores(ext, external[:, 1:2], [120], glucose_only=True)
    rotations = {"single": [0, 1], **{k: [i] for i, k in enumerate(m.ACTIONS)}}
    answers = stack(actions)
    truth = np.stack(truth)
    return {
        "protocol": PROTOCOL,
        "people": {"bath": len(obs), "stanford": len(external)},
        "after30": within_scores(first, obs, m.TIMES[m.TIMES > 30], decomposition=True),
        "after60": within_scores(second, obs, m.TIMES[m.TIMES > 60], first=first),
        "stanford": stats,
        "sensitivity": gain_summary(stack(gains)),
        "transfer": {
            k: action_scores(answers, truth, ids) for k, ids in rotations.items()
        },
    }


def check_earlier(result, path=earlier.RESULT):
    original = json.loads(path.read_text())
    for name in ("after30", "after60", "stanford"):
        for channel in CHANNELS if name != "stanford" else ["glucose"]:
            baseline = original["external" if name == "stanford" else name]
            baseline = (
                baseline["scores"]
                if name == "stanford"
                else baseline[channel]["scores"]
            )
            now = result[name][channel]["scores"]
            for old, new in (
                ("joint_prior", "diagonal_none"),
                ("joint", "diagonal"),
                ("mean", "mean"),
                ("linear", "linear"),
            ):
                for metric in ("mae", "bias"):
                    if abs(now[new][metric] - baseline[old][metric]) > 1e-8:
                        raise ValueError("Earlier study mismatch")
            if channel == "rate":
                for prefix in ("product", "mixed"):
                    np.testing.assert_allclose(
                        now[prefix + "_response"]["mae"],
                        now["diagonal_none"]["mae"],
                        rtol=0,
                        atol=1e-11,
                    )


def browser_table(results):
    """Only aggregate errors for the two prespecified single-action contrasts."""
    contrasts = results["transfer"]["single"]
    table = {
        model: [
            contrasts[target]["contrast"]["scores"][model]["mae"]
            for target in ("glucose", "rate")
        ]
        for model in (
            "mean",
            "linear",
            "product_none",
            "product_both",
            "product_response",
            "product_transit",
        )
    }
    return (
        "/* Held-out contrast MAE in mg/dL and g/min. See GLUCOSE_TRANSFER.md. */\n"
        "(globalThis.HWMStudio ||= {}).TransferErrors = "
        + json.dumps(table, sort_keys=True, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bath", type=Path)
    parser.add_argument("stanford", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = study(*earlier.prepare(args.bath, args.stanford))
    check_earlier(result)
    data = earlier.data.rounded(result)
    earlier.data.save_or_check(
        OUTPUT,
        json.dumps(data, indent=2, allow_nan=False, sort_keys=True) + "\n",
        args.check,
    )
    earlier.data.save_or_check(figure.PLOT, figure.render(data), args.check)
    earlier.data.save_or_check(ASSET, browser_table(data), args.check)
    for key in CHANNELS:
        print(
            key,
            "response minus both",
            data["after30"][key]["minus"]["product_response"]["product_both"],
        )
        print(
            key,
            "linear minus training mean for contrasts",
            data["transfer"]["single"][key]["contrast"]["minus"]["linear"]["mean"],
        )


if __name__ == "__main__":
    main()
