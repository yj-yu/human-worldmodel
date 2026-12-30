"""Fit on paired Bath changes after holding out each person and condition."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_pair_model as m
    from . import meal_pair_score as score
else:
    import meal_pair_model as m
    import meal_pair_score as score


def training_data(meter, cgm, reference):
    n = len(meter)
    if (
        cgm.shape != (n, 7, 9)
        or meter.shape != (n, 7, 7)
        or reference.shape != (7, 5, 2)
        or not (np.isfinite(meter).all() and np.isfinite(cgm).all())
    ):
        raise ValueError("Incomplete crossover")
    change = cgm - cgm[..., :1]
    targets = np.array(m.TARGETS) // 15
    body = np.broadcast_to(reference, (n, *reference.shape))
    inputs = m.features(change[..., targets - 2], change[..., targets - 1], body)
    truth = np.stack([meter[..., 2:] - meter[..., :1], change[..., targets]], axis=-1)
    return inputs, truth


def split(x, y, person, food):
    if x.shape[:2] != y.shape[:2] or not (
        0 <= person < len(x) and 0 <= food < x.shape[1]
    ):
        raise ValueError("Invalid test cell")
    include = (np.arange(len(x))[:, None] != person) & (np.arange(x.shape[1]) != food)
    return x[include], y[include]


def crossfit(x, y):
    outputs = {k: np.empty_like(y, dtype=float) for k in m.METHODS}
    for person, food in np.ndindex(y.shape[:2]):
        params = m.fit(*split(x, y, person, food))
        pred = m.predict(x[person, food], params)
        for name in m.METHODS:
            outputs[name][person, food] = pred[name]
    return outputs


def develop(meter, cgm, reference):
    inputs, y = training_data(meter, cgm, reference)
    preds = crossfit(inputs, y)
    width = m.band(y.reshape(-1, 5, 2), preds["paired"].reshape(-1, 5, 2))
    idx = np.indices(y.shape[:-1])
    result = score.report(
        idx[0].ravel(),
        idx[2].ravel(),
        y.reshape(-1, 2),
        {k: v.reshape(-1, 2) for k, v in preds.items()},
        width,
    )
    menu = {}
    for i, name in enumerate(m.source.FOODS):
        # Only same-condition means of measured changes and held-out estimates.
        menu[name] = {
            "observed": y[:, i].mean(axis=0),
            "forecast": preds["paired"][:, i].mean(axis=0),
            "body": reference[i],
            "error": abs(preds["paired"][:, i] - y[:, i]).mean(axis=0),
            "raw_error": abs(reference[i] - y[:, i]).mean(axis=0),
        }
    fit = m.fit(inputs.reshape(-1, 5, 4), y.reshape(-1, 5, 2))
    return {**m.SPEC, "params": fit, "half": width}, {
        **m.SPEC,
        "n": len(meter),
        "menu": menu,
        "results": result,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bath", type=Path)
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    saved, dev = develop(*m.source.read(args.bath, args.download), m.reference())
    score.common.dump(m.FIT, saved, args.check)
    score.common.dump(m.DEV, dev, args.check)
    report = dev["results"]
    print(
        "Bath",
        report["cross"]["people"],
        report["cross"]["checks"],
        report["cross"]["mae"],
    )
    for model, metric in report["methods"].items():
        print(model, metric["mae"])
    print("Both covered", report["both_covered"])


if __name__ == "__main__":
    main()
