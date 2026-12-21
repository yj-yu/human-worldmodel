"""Fit the common intake readout on single-start Brno episodes only."""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import intake_data as data
else:
    import intake_data as data

m = data.model


@dataclass(frozen=True)
class Training:
    ids: np.ndarray
    normal: np.ndarray

    def solve(self, multiplicity=None):
        """Weighted resampling of entire people, with each one normalized first."""
        if multiplicity is None:
            multiplicity = np.ones(len(self.ids))
        mass = np.asarray(multiplicity, dtype=float)
        if (
            mass.ndim < 1
            or mass.shape[-1] != len(self.ids)
            or not np.isfinite(mass).all()
            or (mass < 0).any()
            or (mass.sum(-1) <= 0).any()
        ):
            raise ValueError("Invalid resampling weights")
        stats = (
            (mass / mass.sum(-1, keepdims=True))
            @ self.normal.reshape(len(self.ids), -1)
        ).reshape(mass.shape[:-1] + (m.N, m.N + 1))
        return np.linalg.solve(
            stats[..., :-1] + np.eye(m.N) * m.PENALTY, stats[..., -1:]
        )[..., 0]

    def held_out(self, person, multiplicity=None):
        mask = self.ids != person
        return self.solve(mask if multiplicity is None else mask * multiplicity)


def training(episodes):
    if not episodes or not all(e.single and e.quiet for e in episodes):
        raise ValueError("Need isolated single starts")
    ids, inverse, counts = np.unique(
        [e.person for e in episodes], return_inverse=True, return_counts=True
    )
    normal = np.zeros((len(ids), m.N, m.N + 1))
    for p, e in zip(inverse, episodes, strict=True):
        ok = np.isfinite(e.target)
        x = e.design()[ok]
        y = (e.target[ok] - e.history[-1]) / 25
        normal[p] += x.T @ np.column_stack((x, y)) / (ok.sum() * counts[p])
    return Training(ids, normal)


def coverage(episodes):
    counts = np.unique([e.person for e in episodes], return_counts=True)[1]
    dose = np.array([np.sum([a.grams for a in e.items], axis=0) for e in episodes])
    return {
        "people": len(counts),
        "starts": len(episodes),
        "bins": sum(int(np.isfinite(e.target).sum()) for e in episodes),
        "per_person_range": [int(counts.min()), int(counts.max())],
        "grams_min": dose.min(0).tolist(),
        "grams_max": dose.max(0).tolist(),
    }


def fit(selection):
    t = training(selection.single)
    return {
        "plan": data.PLAN,
        "credit": "Šaclová et al. BUT CGM 1.0.0, PhysioNet, 10.13026/hv8f-3w60, CC BY 4.0. Fitted coefficients from CGM and food logs.",
        "source_sha256sums": data.d.source.MANIFEST,
        "train": coverage(selection.single),
        "scale_grams": m.DOSE.tolist(),
        "peak_min": list(m.TAU),
        "penalty": m.PENALTY,
        "minutes": m.ENDPOINTS.tolist(),
        "readout": t.solve().tolist(),
    }


def write(path, record, check):
    text = (
        json.dumps(
            record, ensure_ascii=False, allow_nan=False, indent=2, sort_keys=True
        )
        + "\n"
    )
    if check:
        if not path.is_file() or json.loads(path.read_text(encoding="utf-8")) != record:
            raise ValueError("Mismatch in " + path.name)
    else:
        path.write_text(text, encoding="utf-8")
    print(path.name, sha256(path.read_bytes()).hexdigest(), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = fit(data.load(args.brno, "brno"))
    print(result["train"])
    write(data.FIT, result, args.check)
