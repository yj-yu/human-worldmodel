"""Estimate first-hour error dynamics on the exact INTAKE single starts.

No transfers, scoring, or protected individual traces in this step. Published
parameters refer to the cohort, not individual subjects. Run with one BLAS thread.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import intake_fit as base
else:
    import intake_fit as base

data = base.data
m = base.m
PLAN = "653f1ac349a6300bfbb1854b28af49dcdc98297e"
HERE = Path(__file__).resolve().parent
FIT = HERE / "passage_fit.json"
RESULTS = HERE / "passage_results.json"
BINS = 12
RISES = (10, 20, 30)
NOISE = 1e-6


def equal_weight(ids):
    """Equal votes per person, then within-person start."""
    people, inverse, counts = np.unique(ids, return_inverse=True, return_counts=True)
    if not len(people):
        raise ValueError("No eligible people")
    return 1.0 / (len(people) * counts[inverse])


def truncated(tr, ids):
    """Same regularizer and histories, retrained without the food terms."""
    w = tr.normal[ids].mean(axis=0)
    return np.linalg.solve(w[:12, :12] + np.eye(12) * m.PENALTY, w[:12, -1])


def visits(delta, rise):
    return np.maximum.accumulate(delta >= rise, axis=-1)


@dataclass(frozen=True)
class Parameters:
    readout: np.ndarray
    second: np.ndarray
    history_readout: np.ndarray
    history_second: np.ndarray
    reference: dict

    def snapshot(self):
        return {
            "weights": self.readout.tolist(),
            "second": self.second.tolist(),
            "history_weights": self.history_readout.tolist(),
            "history_second": self.history_second.tolist(),
            "reference": {str(k): v.tolist() for k, v in self.reference.items()},
        }

    @classmethod
    def load(cls, record):
        return cls(
            np.array(record["weights"]),
            np.array(record["second"]),
            np.array(record["history_weights"]),
            np.array(record["history_second"]),
            {int(k): np.array(v) for k, v in record["reference"].items()},
        )


def moment(x, y, weight, coef):
    error = y - 25 * (x[:, :, : len(coef)] @ coef)
    k = error.T @ (error * weight[:, None]) + NOISE * np.eye(BINS)
    k = (k + k.T) * 0.5
    np.linalg.cholesky(k)
    return k


class Development:
    def __init__(self, singles):
        self.base = base.training(singles)
        self.origin = base.coverage(singles)
        complete = [e for e in singles if np.isfinite(e.target[:BINS]).all()]
        self.ids = np.asarray([e.person for e in complete])
        self.x = np.stack([e.design()[:BINS] for e in complete])
        self.y = np.stack([e.target[:BINS] - e.history[-1] for e in complete])
        self.hits = {d: visits(self.y, d) for d in RISES}

    def estimate(self, omit=None):
        if omit is not None and omit not in self.base.ids:
            raise ValueError("Unknown development participant")
        train = self.base.ids != omit
        use = self.ids != omit
        w = self.base.solve(train)
        h = truncated(self.base, train)
        x, y = self.x[use], self.y[use]
        votes = equal_weight(self.ids[use])
        return Parameters(
            w,
            moment(x, y, votes, w),
            h,
            moment(x, y, votes, h),
            {d: votes @ indicator[use] for d, indicator in self.hits.items()},
        )

    def snapshot(self):
        model = self.estimate()
        published = json.loads(data.FIT.read_bytes())
        if np.max(np.abs(model.readout - published["readout"])) > 1e-13:
            raise ValueError(
                "Check INTAKE readout before fitting the path distribution"
            )
        return {
            "protocol": PLAN,
            "origin_fit_plan": data.PLAN,
            "credit": published["credit"],
            "source_sha256sums": data.d.source.MANIFEST,
            "units": "CGM in mg/dL and second moments in (mg/dL)^2",
            "noise": NOISE,
            "origin": self.origin,
            "complete_hour": {
                "people": len(np.unique(self.ids)),
                "starts": len(self.ids),
            },
            "minutes": m.ENDPOINTS[:BINS].tolist(),
            "fit": model.snapshot(),
        }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    snapshot = Development(data.load(args.brno, "brno").single).snapshot()
    print(snapshot["complete_hour"])
    base.write(FIT, snapshot, args.check)
