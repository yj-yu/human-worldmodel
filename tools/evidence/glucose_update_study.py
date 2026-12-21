"""Train, forecast, compare and export aggregate results. No visit records saved."""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import glucose_transit_study as data
    from . import glucose_update as m
    from . import glucose_update_plot as figure
else:
    import glucose_transit_study as data
    import glucose_update as m
    import glucose_update_plot as figure

PROTOCOL = "eeef769938e93b6754da755b9c85a07f2c32ccc7"
RESULT = Path(__file__).with_name("glucose_update_results.json")
ASSET = data.ASSET.with_name("hwm_update_data.js")
ENDPOINTS = ("rate", "glucose")


@dataclass(frozen=True)
class Models:
    joint: m.Prior
    glucose: m.Prior
    linear: m.Linear

    def bank(self, history):
        x = m.HISTORY[[history]]
        return {
            name: getattr(self, name).predict(x)[0] for name in ("joint", "glucose")
        }


def fit(obs, holdout=None):
    if holdout is not None:
        if not 0 <= holdout < len(obs):
            raise ValueError("Invalid participant")
        obs = np.delete(obs, holdout, axis=0)
    return Models(m.train(obs, "joint"), m.train(obs, "glucose"), m.linear(obs))


def issue(models, bank, h, times, y, others=None):
    """Predictions for one history. Inputs contain no later observations.

    Shapes are replicates × outcome × sample time. Replication only
    applies to the deliberate wrong-person observation check.
    """
    if h not in range(4) or not times or times not in ((30,), (30, 60)):
        raise ValueError("Unsupported study task")
    y = np.asarray(y)
    if y.shape != (len(times),):
        raise ValueError("Unexpected observations")
    cols = m.TIMES
    joint = bank["joint"]
    out = {
        "joint_prior": m.forecast(joint)[:, cols],
        "joint": m.forecast(joint, times, y)[:, cols],
        "glucose_prior": m.forecast(bank["glucose"])[:, cols],
        "glucose": m.forecast(bank["glucose"], times, y)[:, cols],
        "sigma_7_5": m.forecast(joint, times, y, 7.5)[:, cols],
        "sigma_30": m.forecast(joint, times, y, 30)[:, cols],
        "mean": models.linear.means[h],
        "linear": models.linear.predict(h, times, y),
        "carry": np.full((1, len(cols)), y[-1]),
        "joint_point": m.transit.evaluate(models.joint.center, m.HISTORY[[h]])[0][
            :, cols
        ],
    }
    if h == 3:
        out["additive"] = models.linear.means[4]
        out["additive_linear"] = models.linear.predict(4, times, y)
    if len(times) == 2:
        out["first_only"] = m.forecast(joint, times[:1], y[:1])[:, cols]
        out["linear_first"] = models.linear.predict(h, times[:1], y[:1])
    output = {k: v[None] for k, v in out.items()}
    if others is not None:
        if len(times) != 1 or others.ndim != 1 or not len(others):
            raise ValueError("Invalid replacement vector")
        output["mismatched"] = m.forecast(joint, times, others[:, None])[:, :, cols]
    return output


def stack(rows):
    return {key: np.stack([row[key] for row in rows]) for key in rows[0]}


def crossover(obs, folds, times):
    columns = np.searchsorted(m.TIMES, times)
    predictions = []
    if len(obs) != len(folds):
        raise ValueError("Invalid number of folds")
    for i, models in enumerate(folds):
        ys = obs[i, :, 1, :][:, columns]
        visits = []
        for h, y in enumerate(ys):
            others = np.delete(obs[:, h, 1, columns[0]], i) if len(times) == 1 else None
            visits.append(issue(models, models.bank(h), h, times, y, others))
        predictions.append(stack(visits))
    return stack(predictions)


def external(changes, model):
    bank = model.bank(3)
    preds = [
        issue(model, bank, 3, (30,), [v], np.delete(changes, i))
        for i, v in enumerate(changes)
    ]
    return {k: arr[:, None] for k, arr in stack(preds).items()}


def contrast(new, ref):
    delta = new - ref
    n = len(delta)
    if n < 2 or delta.ndim != 1:
        raise ValueError("Expected paired errors for independent people")
    indices = np.random.default_rng(26109).integers(0, n, size=(10000, n))
    return {
        "delta": delta.mean(),
        "improved": int((delta < 0).sum()),
        "people": n,
        "limits": np.quantile(delta[indices].mean(axis=1), [0.025, 0.975]),
    }


def score(outputs, target, times, channel):
    """Take absolute errors before averaging replicates, visits and people."""
    if target.ndim != 3 or target.shape[-1] != len(times) or channel not in ENDPOINTS:
        raise ValueError("Target shape")
    columns = np.searchsorted(m.TIMES, times)
    if not np.array_equal(m.TIMES[columns], times):
        raise ValueError("Off-grid target")
    stats, person = {}, {}
    for k, p in outputs.items():
        if k == "carry" and channel == "rate":
            continue
        if p.ndim != 5 or p.shape[:2] != target.shape[:2]:
            raise ValueError("Prediction shape")
        estimates = p[:, :, :, 0 if channel == "rate" else -1, :][..., columns]
        err = estimates - target[:, :, None, :]
        if not np.isfinite(err).all():
            raise ValueError("Nonfinite error")
        absolute = np.abs(err)
        person[k] = absolute.mean(axis=(1, 2, 3))
        row = {
            **data.summary(err),
            "byTime": {
                "mae": absolute.mean(axis=(0, 1, 2)),
                "bias": err.mean(axis=(0, 1, 2)),
            },
        }
        if channel == "rate":
            row["negative"] = int((estimates < 0).sum())
            row["predictions"] = estimates.size
        stats[k] = row
    paired = {
        k: contrast(person["joint"], v) for k, v in person.items() if k != "joint"
    }
    return {"times": times, "scores": stats, "jointMinus": paired}


def results(obs, stanford, folds, population):
    out = {}
    for times, name in [((30,), "after30"), ((30, 60), "after60")]:
        predictions = crossover(obs, folds, times)
        future = m.TIMES > times[-1]
        out[name] = {
            k: score(predictions, obs[:, :, i, :][..., future], m.TIMES[future], k)
            for i, k in enumerate(ENDPOINTS)
        }
    out["external"] = score(
        external(stanford[:, 0], population), stanford[:, None, 1:], [120], "glucose"
    )
    checks = {}
    for method in METHODS:
        models = [getattr(f, method) for f in [*folds, population]]
        checks[method] = {
            "hypotheses": len(models[-1].points),
            "maxEvaluations": max(f.evaluations for f in models),
            "clippedCoordinates": models[-1].clipped,
            "rangeClippedAcrossFolds": [
                min(f.clipped for f in models[:-1]),
                max(f.clipped for f in models[:-1]),
            ],
            "maxBalanceErrorG": format(max(f.conservation() for f in models), ".2e"),
        }
    return {
        "protocol": PROTOCOL,
        "people": {"crossover": len(obs), "external": len(stanford)},
        "noise": m.NOISE,
        "numerics": checks,
        **out,
        "points": {k: getattr(population, k).points for k in METHODS},
    }


METHODS = ("joint", "glucose")


def prepare(dev, external_dir):
    obs, _ = data.measurements(dev)
    stanford, _ = data.concentrations(external_dir)
    folds = [fit(obs, i) for i in range(len(obs))]
    population = fit(obs)
    return obs, stanford, folds, population


def web(result):
    """Population only. Keep model comparisons compact."""

    def abridged(info):
        return {k: v["mae"] for k, v in info["scores"].items()}

    fields = {k: result[k] for k in ["points", "noise", "people"]}
    for name in ["after30", "after60"]:
        fields[name] = {k: abridged(result[name][k]) for k in ENDPOINTS}
    fields["external"] = abridged(result["external"])
    return (
        "/* Aggregate hypotheses and forecast errors. See GLUCOSE_UPDATE.md. */\n(globalThis.HWMStudio ||= {}).UpdateData = "
        + json.dumps(fields, allow_nan=False, separators=(",", ":"), sort_keys=True)
        + ";\n"
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("bath", type=Path)
    p.add_argument("stanford", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    result = data.rounded(results(*prepare(args.bath, args.stanford)))
    data.save_or_check(
        RESULT,
        json.dumps(result, sort_keys=True, indent=2, allow_nan=False) + "\n",
        args.check,
    )
    data.save_or_check(ASSET, web(result), args.check)
    data.save_or_check(figure.PLOT, figure.render(result), args.check)
    for k in ENDPOINTS:
        primary = result["after30"][k]["jointMinus"]["joint_prior"]
        print(k, "joint update minus prior", primary)
    print("external", result["external"]["jointMinus"]["joint_prior"])


if __name__ == "__main__":
    main()
