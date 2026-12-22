"""Equilibrium chest timing from a guidance clock with no held-out belt.

The observed belt enters the definition of the outcome. Only the controls
enter the equilibrium estimate. See RHYTHM_CLOCK_PROTOCOL.md.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import rhythm_phase as phase
else:
    import rhythm_phase as phase

fit = phase.fit
data = fit.source
PROTOCOL = "3e607d917173765f7f79daa05616a5f59c54d72d"
OUT = Path(__file__).with_name("rhythm_clock_results.json")
NAMES = ("mean", "equilibrium", "direct", "inverted", "recent", "earlier")
PAIRS = (
    ("equilibrium", "mean"),
    ("direct", "equilibrium"),
    ("equilibrium", "inverted"),
    ("equilibrium", "recent"),
    ("earlier", "equilibrium"),
)


def features(frequency, cue, horizon):
    phase_angle = frequency[:, None] * 2 * np.pi * horizon
    s, d = cue.T
    projected = d[:, None] * np.sin(phase_angle) + s[:, None] * np.cos(phase_angle)
    quadrature = d[:, None] * np.cos(phase_angle) - s[:, None] * np.sin(phase_angle)
    z = (frequency[:, None] - 0.35) / 0.20
    return np.stack([projected, quadrature, projected * z, quadrature * z], axis=2)


def direct(d, a, train):
    mask = fit.available(d) & train[:, None]
    w = fit.weights(d, mask)[mask]
    a = a[mask]
    y = d.target[mask]
    model = np.linalg.solve(
        a.T @ (w[:, None] * a) + fit.RIDGE * np.eye(4), a.T @ (w * y)
    )
    augmented = np.r_[a * np.sqrt(w)[:, None], np.sqrt(fit.RIDGE) * np.eye(4)]
    other = np.linalg.lstsq(augmented, np.r_[y * np.sqrt(w), np.zeros(4)], rcond=None)[
        0
    ]
    np.testing.assert_allclose(model, other, atol=1e-12, rtol=0)
    return model


def project(d, joint):
    hist = d.history
    inputs = fit.input_state(hist)
    output = [{key: np.zeros_like(d.target) for key in NAMES} for _ in range(2)]
    designs = [features(hist.frequency, hist.cue, h) for h in (fit.H, fit.H - 0.5)]
    np.testing.assert_allclose(designs[0], inputs.features, atol=1e-12, rtol=0)
    p, q = hist.chest.T
    used = np.zeros(len(d.subject), int)
    for person in np.unique(d.subject):
        who = d.subject == person
        for r in np.unique(d.ratio[who]) if joint else [None]:
            test = who if r is None else who & (d.ratio == r)
            train = ~who if r is None else ~who & (d.ratio != r)
            used[test] += 1
            model = fit.learn(d, inputs, train, "driven", verify=True)
            beta = direct(d, designs[0], train)
            for x, h, a in zip(output, (fit.H, fit.H - 0.5), designs, strict=True):
                base = a[test] @ model.coefficients
                x["equilibrium"][test] = base
                x["inverted"][test] = -base
                x["direct"][test] = a[test] @ beta
                x["earlier"][test] = (
                    a[test, :, :2] * hist.calibration[test, None, :]
                ).sum(axis=2)
                angle = 2 * np.pi * hist.frequency[test, None] * h
                carry = p[test, None] * np.cos(angle) + q[test, None] * np.sin(angle)
                keep = np.exp(-model.decay * h)
                x["recent"][test] = keep * carry + (1.0 - keep) * base
    np.testing.assert_array_equal(used, np.ones_like(used))
    return output


def agreement(measured, predicted):
    match = np.sign(measured) * np.sign(predicted)
    return 0.5 + 0.5 * match


def direction(yhat, actual, group, subject):
    # Each whole bout contributes at most once per person, irrespective of the
    # number of available issues and the number of repeated measurement bins.
    acc = agreement(actual, yhat)
    correct = []
    balanced = []
    balanced_who = []
    unique, first = np.unique(group, return_index=True)
    for trial in unique:
        take = group == trial
        ok = take & (actual > 0)
        neg = take & (actual < 0)
        correct.append(acc[take].mean())
        if ok.any() and neg.any():
            balanced.append(0.5 * (acc[ok].mean() + acc[neg].mean()))
            balanced_who.append(subject[take][0])
    people = subject[first]
    per = np.array(
        [np.mean(np.asarray(correct)[people == i]) for i in np.unique(people)]
    )
    balance = np.array(
        [
            np.mean(np.asarray(balanced)[np.array(balanced_who) == i])
            for i in np.unique(balanced_who)
        ]
    )
    out = {
        "agreement": float(per.mean()),
        "balanced_bouts": len(balanced),
        "balanced_people": len(balance),
        "balanced_accuracy": float(balance.mean()) if len(balance) >= 10 else None,
    }
    return out, per


def gain(d):
    z = phase.study.contrast(d)
    z["improved"] = int(np.sum(d > 0))
    return z


def participant_loss(error, bouts, labels):
    ids, first = np.unique(bouts, return_index=True)
    per_trial = np.stack([error[bouts == i].mean(axis=0) for i in ids])
    return np.stack(
        [per_trial[labels[first] == j].mean(axis=0) for j in np.unique(labels)]
    )


def evaluate(d, previous, views, subset):
    end, start = views
    mask = fit.available(d, True) & np.isfinite(previous) & subset[:, None]
    out = {}
    for i, h in enumerate(fit.H):
        include = mask[:, i]
        label, bout = d.subject[include], d.bout[include]
        uniq = np.unique(label)
        if len(uniq) < 10:
            continue
        actual = d.target[include, i]
        change = actual - previous[include, i]
        slopes = {k: (end[k] - start[k])[include, i] for k in NAMES if k != "mean"}
        slopes["rising"] = np.ones(len(change))
        table = {}
        rates = {}
        for key, pred in slopes.items():
            table[key], rates[key] = direction(pred, change, bout, label)
        rates["chance"] = np.full(len(uniq), 0.5)
        errors = np.stack([end[k][include, i] - actual for k in NAMES], axis=1)
        mae = participant_loss(np.abs(errors), bout, label)
        rmse = np.sqrt(participant_loss(errors**2, bout, label).mean(0))
        out[str(h)] = {
            "people": len(uniq),
            "bouts": len(np.unique(bout)),
            "forecasts": len(label),
            "ties": int((change == 0).sum()),
            "mae": dict(zip(NAMES, mae.mean(0), strict=True)),
            "rmse": dict(zip(NAMES, rmse, strict=True)),
            "loss_changes": {
                a + "-" + b: phase.study.contrast(
                    mae[:, NAMES.index(a)] - mae[:, NAMES.index(b)]
                )
                for a, b in PAIRS
            },
            "direction": table,
            "agreement_changes": {
                a + "-" + b: gain(rates[a] - rates[b])
                for a, b in (
                    ("equilibrium", "chance"),
                    ("equilibrium", "rising"),
                    ("equilibrium", "inverted"),
                    ("direct", "equilibrium"),
                    ("earlier", "equilibrium"),
                    ("recent", "equilibrium"),
                )
            },
        }
    return out


def report(folder):
    d, previous = data.load(folder, previous=True)
    np.testing.assert_array_equal(previous[:, 0], d.history.last)
    ends = np.isin(d.ratio, [1.5, 4])
    info = json.loads(phase.OUT.read_text(encoding="utf-8"))
    result = {
        "source": info["source"],
        "belt": info["belt"],
        "credit": info["credit"],
        "protocol": PROTOCOL,
    }
    for split in ("joint", "person"):
        predictions = project(d, split == "joint")
        panels = {}
        for g, take in [
            ("all", np.ones_like(ends)),
            ("interior", ~ends),
            ("extremes", ends),
        ]:
            panels[g] = evaluate(d, previous, predictions, take)
            for h, v in panels[g].items():
                for method in ("mae", "rmse"):
                    np.testing.assert_allclose(
                        v[method]["recent"],
                        info[split][g]["base"][h][method]["driven"],
                        atol=5.1e-9,
                        rtol=0,
                    )
        result[split] = panels
    return phase.study.rounded(result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    res = report(args.source)
    text = (
        json.dumps(res, sort_keys=True, ensure_ascii=False, allow_nan=False, indent=2)
        + "\n"
    )
    if args.check:
        if text != OUT.read_text(encoding="utf-8"):
            raise ValueError("Changed equilibrium forecasts")
    else:
        OUT.write_text(text, encoding="utf-8")
    print(
        "Equilibrium minus prior mean, 2 s",
        res["joint"]["all"]["2.0"]["loss_changes"]["equilibrium-mean"],
    )
