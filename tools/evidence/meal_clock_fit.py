"""Learn how strongly to include the meal response at each causal step.

The absolute-error fit is a bounded, weighted L1 isotonic regression. Each
clock is trained on the very same out-of-fold glucose predictions.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_clock_data as data
else:
    import meal_clock_data as data

CLOCKS = ("elapsed", "issue", "shared")
FIT = data.HERE / "meal_clock_fit.json"


def median(ratios, mass):
    """Lower weighted median, with input sorted by ratio."""
    cumulative = np.cumsum(mass)
    if not len(mass) or cumulative[-1] <= 0:
        raise ValueError("Empty support")
    pivot = np.searchsorted(cumulative, cumulative[-1] * 0.5, side="left")
    return float(ratios[pivot])


def isotonic(ratios, weights, levels, n):
    """Weighted median pooling with lower endpoints at ties."""
    blocks = []
    for level in range(1, n + 1):
        ok = (levels == level) & (weights > 0)
        if not ok.any():
            continue
        value = median(ratios[ok], weights[ok])
        start = level
        while blocks and blocks[-1][2] > value:
            start = blocks.pop()[0]
            ok = (levels >= start) & (levels <= level) & (weights > 0)
            value = median(ratios[ok], weights[ok])
        blocks.append((start, level, value))
    result = np.zeros(n)
    for start, end, value in blocks:
        result[start - 1 :] = value
    return result


def masses(ids, mask):
    """Equal people, then equal eligible origins, then equal steps."""
    count = mask.sum(axis=1)
    people, inverse = np.unique(ids, return_inverse=True)
    origins = np.bincount(
        inverse, weights=(count > 0).astype(float), minlength=len(people)
    )
    step = np.maximum(1, count) * np.maximum(1, origins[inverse])
    return mask / step[:, None] / max(1, int((origins > 0).sum()))


class Calibration:
    def __init__(self, w):
        w.validate()
        self.people, person = np.unique(w.person, return_inverse=True)
        all_mass = masses(w.person, w.valid)
        keep = w.valid & (w.change != 0)
        raw = (w.glucose[keep] - w.empty[keep]) / w.change[keep]
        order = np.argsort(raw, kind="stable")

        def arr(matrix):
            return np.broadcast_to(matrix, keep.shape)[keep][order]

        self.ratio = np.clip(raw[order], 0, 1)
        self.mass = arr(all_mass * np.abs(w.change))
        self.levels = {"elapsed": arr(w.elapsed), "issue": arr(data.STEPS)}
        self.person = arr(person[:, None])
        if not len(self.mass) or not np.isfinite(self.mass).all():
            raise ValueError("No calibration support")
        self.support = {}
        for label, levels in self.levels.items():
            key = (
                w.elapsed
                if label == "elapsed"
                else np.broadcast_to(data.STEPS, keep.shape)
            )
            self.support[label] = {
                "steps": np.bincount(key[w.valid], minlength=13)[1:].tolist(),
                "nonzero": np.bincount(levels, minlength=13)[1:].tolist(),
                "mass": np.bincount(levels, weights=self.mass, minlength=13)[
                    1:
                ].tolist(),
            }

    def fit(self, multiplicity=None):
        weights = self.mass
        if multiplicity is not None:
            if multiplicity.shape != self.people.shape or (multiplicity < 0).any():
                raise ValueError("Calibration counts")
            weights = weights * multiplicity[self.person]
        fits = {
            k: isotonic(self.ratio, weights, levels, data.N)
            for k, levels in self.levels.items()
        }
        fits["shared"] = np.full(data.N, median(self.ratio, weights))
        return fits


def usable(steps, clock):
    return np.clip(steps - 1, 0, len(clock) - 1)


def predict(w, fits):
    pred = {"full": w.full, "empty": w.empty, "unknown": w.unknown, "last": w.last}
    for name in CLOCKS:
        values = np.asarray(fits[name])
        if (
            values.shape != (data.N,)
            or not np.isfinite(values).all()
            or (values < 0).any()
            or (values > 1).any()
            or (np.diff(values) < 0).any()
            or (name == "shared" and np.ptp(values) != 0)
        ):
            raise ValueError("Invalid clock")
        key = w.elapsed if name == "elapsed" else data.STEPS
        pred[name] = w.empty + w.change * values[usable(key, values)]
    return pred


def risks(w, forecasts):
    weight = masses(w.person, w.valid)
    return {
        name: float(np.sum(weight * np.abs(pred - w.glucose)))
        for name, pred in forecasts.items()
    }


def fit(root):
    w = data.make(root, "duke")
    model = Calibration(w)
    fits = model.fit()
    pred = predict(w, fits)
    train = risks(w, pred)
    if (
        any(train[t] > train["shared"] + 1e-9 for t in ("elapsed", "issue"))
        or train["shared"] > min(train["empty"], train["full"]) + 1e-9
    ):
        raise ValueError("Nonminimal calibration objective")
    return {
        "plan": data.PLAN,
        "protocol": data.d.PROTOCOL,
        "base": data.f.RELEASE,
        "source": "Cho, Kim, Bent & Dunn. BIG IDEAs Lab 1.1.3. PhysioNet. doi 10.13026/aw6y-fc44. ODC-By 1.0. Forecast weights from held-person predictions by Human Worldmodel.",
        "step_min": 5,
        "coverage": w.coverage(),
        "support": model.support,
        "parameters": {k: v.tolist() for k, v in fits.items()},
        "calibration_mae": train,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("root", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    out = fit(data.d.files.outside(args.root))
    if args.check:
        if json.loads(FIT.read_bytes()) != out:
            raise ValueError("Weights changed")
    else:
        FIT.write_text(json.dumps(out, indent=2, allow_nan=False) + "\n")
    print(out["coverage"])
    for k, values in out["parameters"].items():
        print(k, *np.round(values, 3))


if __name__ == "__main__":
    main()
