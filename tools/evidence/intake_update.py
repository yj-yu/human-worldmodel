"""How much value is there in a new entry at the second intake?

The full-study partition and second-start subset have different denominators.
Use the original single-start fit without changing its coefficients.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import intake_score as base
else:
    import intake_score as base

d = base.d
m = base.m
PLAN = "0748435c251eceec899d1b040b492d5069edec04"
ORIG = "fb30dbf9a785cf0c5a50b695a95d0a6684d4eb8ec47c5a0f77f41a0ae6e78778"
OUT = d.HERE / "intake_update_results.json"
CHANNELS = ("logged", "first", "revised_logged", "revised_first", "persist")
PAIRS = (
    ("revised_logged", "revised_first"),
    ("logged", "first"),
    ("revised_logged", "logged"),
    ("revised_first", "first"),
    ("revised_logged", "persist"),
    ("revised_first", "persist"),
)


def subset(e):
    s = e.second
    if not np.isfinite(s):
        return "no_second"
    k = int(s // 5)
    if k > 18:
        return "late"
    if not np.isfinite(e.target[k - 1]):
        return "missing_at_issue"
    if np.isfinite(e.target[k : k + 6]).sum() < 5:
        return "sparse"
    if any(s < a.at < 5 * k + 30 for a in e.items):
        return "third"
    return "use"


def one_person(mass):
    """Original per-start denominator. Some time slices may be empty."""
    if mass.ndim != 2:
        raise ValueError("Expected start-by-bin mask")
    keep = mass.any(1)
    if not keep.any():
        return None
    return mass / np.maximum(1, mass.sum(1, keepdims=True)) / keep.sum()


@dataclass
class Panel:
    target: np.ndarray
    baseline: np.ndarray
    x: dict
    after: np.ndarray
    selected: np.ndarray
    position: np.ndarray

    @classmethod
    def prepare(cls, rows):
        if len({e.person for e in rows}) != 1 or any(e.single for e in rows):
            raise ValueError("One sequence donor at a time")
        y = np.stack([r.target for r in rows])
        g = np.array([r.history[-1] for r in rows])[:, None]
        x = {
            mode: np.stack([e.design(mode) for e in rows])
            for mode in ("timed", "first", "merged")
        }
        after = m.ENDPOINTS[None, :] > np.array([e.second for e in rows])[:, None]
        np.testing.assert_array_equal(x["timed"][~after], x["first"][~after])
        selected = np.array([subset(e) == "use" for e in rows])
        position = np.array(
            [int(e.second // 5) for e in rows if subset(e) == "use"], dtype=int
        )
        if len(position):
            # Restrict the diary to the two available timestamps. There is
            # no evaluation-time lookup of later entries for these paths.
            x["new"] = np.stack(
                [
                    m.features(
                        e.history,
                        e.minute,
                        tuple(a for a in e.items if a.at <= e.second),
                    )
                    for e in rows
                    if subset(e) == "use"
                ]
            )
        return cls(y, g, x, after, selected, position)

    def errors(self, w):
        if w.ndim != 2:
            raise ValueError("Expected a batch of weights")
        y = self.target
        delta = np.where(np.isfinite(y), y - self.baseline, 0.0)

        def forecast(x):
            return (25 * (w @ x.reshape(-1, m.N).T)).reshape(len(w), len(x), -1)

        def loss(mode):
            return np.abs(forecast(self.x[mode]) - delta)

        f_m = loss("first") - loss("merged")
        l_f = loss("timed") - loss("first")
        mask = np.isfinite(y)
        weight = one_person(mask)
        if weight is None:
            raise ValueError("No targets for participant")

        def avg(z, mass=weight):
            return np.einsum("bij,ij->b", z, mass)

        results = {
            "avoid_early_before": avg(f_m * (~self.after)),
            "avoid_early_after": avg(f_m * self.after),
            "add_later_after": avg(l_f * self.after),
            "full": avg(f_m + l_f),
        }
        after = one_person(mask & self.after)
        if after is not None:
            results["conditional_after"] = avg(l_f, after)
        if not len(self.position):
            return results
        idx = np.arange(len(self.position))[:, None]
        at = self.position[:, None] + np.arange(6)[None, :]
        prefix = self.x["first"][self.selected]
        actual = delta[self.selected]
        local = actual[idx, at]
        latest = actual[idx, self.position[:, None] - 1]
        valid = mask[self.selected][idx, at]
        # Both paths see exactly the same pre-entry CGM residual. The
        # next observations are used solely for evaluation.
        yhat = {
            k: forecast(x[idx, at])
            for k, x in (("first", prefix), ("logged", self.x["new"]))
        }
        observed_error = latest - forecast(prefix[idx, self.position[:, None] - 1])
        change = observed_error * np.exp(-np.arange(1, 7) / 6)
        yhat["revised_first"] = yhat["first"] + change
        yhat["revised_logged"] = yhat["logged"] + change
        yhat["persist"] = np.broadcast_to(latest, yhat["first"].shape)
        err = {k: abs(v - local) for k, v in yhat.items()}
        for part, cols in (
            ("30", slice(None)),
            ("early", slice(3)),
            ("late", slice(3, None)),
        ):
            mass = one_person(valid[:, cols])
            if mass is None:
                raise ValueError("Expected 5 or 6 targets")
            for key in CHANNELS:
                results[f"{part}/mae/{key}"] = avg(err[key][:, :, cols], mass)
            for a, b in PAIRS:
                key = a + "-" + b
                results[f"{part}/diff/{key}"] = avg((err[a] - err[b])[:, :, cols], mass)
                results[f"{part}/shift/{key}"] = avg(
                    abs(yhat[a] - yhat[b])[:, :, cols], mass
                )
        return results


def evaluate(training, sequences, external, original, reps=base.REPS):
    people = np.unique([e.person for e in sequences])
    seed = 52702 if external else 52701
    rng = np.random.default_rng(seed)
    a = base.resample(rng, len(training.ids), reps)
    if external:
        b = base.resample(rng, len(people), reps)
        all_weights = training.solve(a)
        point = base.checked_readout(training)
    else:
        np.testing.assert_array_equal(people, training.ids)
        b = a
    totals = {}
    mass = {}
    each = {}
    for j, p in enumerate(people):
        panel = Panel.prepare([e for e in sequences if e.person == p])
        include = b[:, j] > 0
        if not external:
            point = training.held_out(p)
        w = all_weights[include] if external else training.held_out(p, a[include])
        values = panel.errors(np.vstack([point, w]))
        for key, x in values.items():
            each.setdefault(key, []).append(float(x[0]))
            totals.setdefault(key, np.zeros(reps))[include] += b[include, j] * x[1:]
            mass.setdefault(key, np.zeros(reps))[include] += b[include, j]
    result = {}
    for key, values in each.items():
        ok = mass[key] > 0
        samples = totals[key][ok] / mass[key][ok]
        result[key] = {
            "n": len(values),
            "average": float(np.mean(values)),
            "omitted": int((~ok).sum()),
            "interval": np.percentile(samples, [2.5, 97.5]).tolist(),
        }
        if "/diff/" in key or key in ("conditional_after", "full"):
            result[key]["improved"] = int(np.sum(np.array(values) < 0))
    np.testing.assert_allclose(
        totals["full"],
        totals["avoid_early_before"]
        + totals["avoid_early_after"]
        + totals["add_later_after"],
        rtol=0,
        atol=1e-10,
    )
    np.testing.assert_allclose(
        result["full"]["average"],
        original["sequence"]["reference_minus"]["merged"]["mae"],
        rtol=0,
        atol=6e-8,
    )
    np.testing.assert_allclose(
        result["add_later_after"]["average"],
        original["sequence"]["reference_minus"]["first"]["mae"],
        rtol=0,
        atol=6e-8,
    )
    eligible = [e for e in sequences if subset(e) == "use"]

    def bins(e):
        return int(
            np.isfinite(e.target[int(e.second // 5) : int(e.second // 5) + 6]).sum()
        )

    available = [
        e for e in sequences if np.isfinite(e.target[int(e.second // 5) :]).any()
    ]
    return {
        "seed": seed,
        "refits": reps,
        "population": dict(Counter(subset(e) for e in sequences)),
        "starts": len(eligible),
        "people": len({e.person for e in eligible}),
        "bins": sum(bins(e) for e in eligible),
        "after_starts": len(available),
        "after_bins": sum(
            int(np.isfinite(e.target[int(e.second // 5) :]).sum()) for e in available
        ),
        "estimates": result,
    }


def study(brno, duke):
    if sha256(d.RESULTS.read_bytes()).hexdigest() != ORIG:
        raise ValueError("Unexpected prior experiment")
    original = json.loads(d.RESULTS.read_text(encoding="utf-8"))
    group = d.load(brno, "brno")
    training = base.fit.training(group.single)
    base.checked_readout(training)
    out = {
        "plan": PLAN,
        "original_sha256": ORIG,
        "fit_sha256": base.DIGEST,
        "units": "mg/dL",
    }
    for name, data in (("brno", group), ("duke", d.load(duke, "duke"))):
        out[name] = evaluate(training, data.sequence, name == "duke", original[name])
        print(
            name,
            out[name]["population"],
            out[name]["estimates"]["30/diff/revised_logged-revised_first"],
            flush=True,
        )
    return base.rounded(out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("duke", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    base.fit.write(OUT, study(args.brno, args.duke), args.check)
