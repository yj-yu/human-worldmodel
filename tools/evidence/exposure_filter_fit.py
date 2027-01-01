"""Fit positive transit profiles to protocol means, then freeze a mixture.

Only prior development studies are read. The independent interaction
and profile figures must not enter the estimator. See EXPOSURE_FILTER_PLAN.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from pathlib import Path

import numpy as np

from human_worldmodel.biology.kinetic_flow import TransitPK

from . import exposure_marks as marks
from . import exposure_model as m
from . import exposure_sources as s
from .exposure_outcomes import journals
from .exposure_train import simplify

LOCK = Path(__file__).with_name("exposure_filter.json")
PLAN = "4a536969d6bb6c7cc59f1dfc05c19e1c0209ff4e"


def curves(folder):
    jp = s.japan(folder / "fgJapan.pdf")
    condition = {}
    japan = []
    for k, mg in enumerate(s.DOSE):
        z = jp["series"][k]
        ok = np.isfinite(z)
        japan.append((s.TIME[ok], z[ok] * m.NM / mg))
    condition["JP"] = ("fast", japan)
    cn = journals(folder)["time"]
    for j, name in enumerate(["fast", "fed"]):
        condition["CN_" + name] = (name, [(cn[:, 0], cn[:, j + 1] / 10.0)])
    for i, dose in enumerate([25.0, 5.0, 12.5, 12.5, 12.5]):
        t, ref, _, pair, _ = marks.decode(i).T
        y = np.where(np.isfinite(ref), ref, pair)
        ok = (y >= 2.0) & (t <= 48.0)
        name = "MX_fed" if i else "MX_fast"
        if name not in condition:
            condition[name] = ("fed" if i else "fast", [])
        condition[name][1].append((t[ok], y[ok] / dose))
    return condition


def fit(rows):
    from scipy.optimize import least_squares

    def unpack(v):
        # Two macro rates (a,b) and a fraction of the AUC in the
        # fast mode. Then convert back to physical positive transfers.
        area, ka, r, a, b, odds = np.exp(v)
        share = odds / (1 + odds)
        w = share * a / (share * a + (1 - share) * b)
        k21 = a * (1 - w) + b * w
        vc = 1000.0 / area / (share * a + (1 - share) * b)
        cl = 1000.0 / area
        q = (a + b - k21 - a * b / k21) * vc
        return TransitPK(ka, 0.0, vc, cl, q / k21, q, r)

    center = np.array([120.0, 1.6, 5.0, 0.24, 0.064, 2.3])
    spread = np.array([0.52, 0.88, 0.9, 0.58, 0.40, 1.2])

    def objective(x):
        p = unpack(x)
        terms = []
        for t, y in rows:
            pred = m.concentration(p, t)
            terms.extend(
                [
                    np.sqrt(0.48 / len(t)) * np.log(pred / y),
                    np.sqrt(0.52 / len(t)) * (pred - y) / max(y),
                ]
            )
        # Soft regularization for weakly determined tails and peaks.
        return np.r_[
            np.concatenate(terms) / np.sqrt(len(rows)),
            0.023 * (x - np.log(center)) / spread,
        ]

    candidates = []
    for guess in [
        center,
        [95.0, 2.8, 8.0, 0.18, 0.065, 4.0],
        [165.0, 1.0, 1.8, 0.19, 0.08, 3.0],
    ]:
        z = least_squares(
            objective,
            np.log(guess),
            bounds=(
                np.log([55.0, 0.30, 0.7, 0.135, 0.026, 0.25]),
                np.log([225.0, 7.0, 30.0, 0.68, 0.104, 24.0]),
            ),
            diff_step=2e-5,
            ftol=1e-11,
            gtol=1e-10,
            xtol=1e-11,
            max_nfev=650,
        )
        if z.success:
            candidates.append((float(np.sqrt(2 * z.cost)), unpack(z.x)))
    error, profile = min(candidates, key=lambda u: u[0])
    if profile.ka < profile.modes()[0]:
        profile = m.swap(profile)
    return profile, error


def train(folder):
    profiles = {}
    for k, (meal, rows) in curves(folder).items():
        profile, loss = fit(rows)
        profiles[k] = {
            "meal": meal,
            "curves": len(rows),
            "n": sum(len(t) for t, _ in rows),
            "pk": asdict(profile),
            "loss": loss,
            "summary": m.summaries(profile),
        }
    return simplify(
        {
            "plan": PLAN,
            "profiles": profiles,
            "log_sd": {"arrival": 0.29, "input": 0.18, "tempo": 0.12, "exposure": 0.21},
            "observation": [0.18, 0.115, 0.09],
            "reveal": [1.0, 2.0, 4.0],
            "quadrature": 3,
        }
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--out", type=Path, default=LOCK)
    args = parser.parse_args()
    d = train(args.folder)
    args.out.write_text(json.dumps(d, indent=2, allow_nan=False) + "\n")
    for k, v in d["profiles"].items():
        print(k, v["n"], v["loss"], list(v["summary"].values()))


if __name__ == "__main__":
    main()
