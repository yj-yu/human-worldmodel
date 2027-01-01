"""Learn conservative circulation profiles from the original 200 public points.

Only the profile development sources enter the fit. No updates to the
locked exposure filter or physical counterexample. See EXPOSURE_REWEIGHT.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from pathlib import Path

import numpy as np

from human_worldmodel.biology.regional import Circulation

from . import exposure_filter as bank
from . import exposure_filter_fit as fit
from . import exposure_regional as r
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")


def construct(area, ka, transit, scale, slow, ps, meal):
    """F is a convention for this realization. Oral recovery scales with F."""
    if meal not in ("fast", "fed"):
        raise ValueError("Unknown meal")
    anchor = r.m.load()[1]["exchange"]
    ratio = 1.0 if meal == "fast" else anchor.extent
    return build(
        area, ka, transit, scale, slow, ps, 0.75 * ratio, anchor.urine_oral * ratio
    )


def build(area, ka, transit, scale, slow, ps, availability, parent):
    return Circulation.from_apparent(
        availability=float(availability),
        clearance=1000.0 / float(area),
        parent=float(parent),
        ka=float(ka),
        transit=float(transit),
        scale=float(scale),
        slow=float(slow),
        ps=float(ps),
    )


def runfit(rows, meal):
    from scipy.optimize import least_squares

    ref = construct(120.0, 2.0, 4.0, 0.7, 20.0, 1.5, meal).disposition()
    times, inverse = np.unique(
        np.concatenate([t for t, _ in rows]), return_inverse=True
    )
    ticks = np.rint(times * 300.0).astype(int)
    if not np.allclose(ticks / 300.0, times):
        raise ValueError("Check development clock")
    dy = np.diff(np.r_[0, ticks])

    def unpack(x):
        return build(*np.exp(x), ref["availability"], ref["urine"])

    center = np.array([120.0, 1.6, 4.0, 0.7, 20.0, 1.5])
    spread = np.array([0.52, 0.88, 0.9, 0.55, 0.85, 1.1])

    def objective(x):
        p = unpack(x)
        dt = r.matrix(p, 1.0 / 300.0)
        step = {k: np.linalg.matrix_power(dt, int(k)) for k in np.unique(dy)}
        y = np.eye(len(r.STATES))[0]
        history = []
        for k in dy:
            y = y @ step[k]
            history.append(y)
        pred = r.plasma(p, np.array(history))[inverse]
        i = 0
        terms = []
        for t, obs in rows:
            c = pred[i : i + len(t)]
            terms.extend(
                [
                    np.sqrt(0.48 / len(t)) * np.log(c / obs),
                    np.sqrt(0.52 / len(t)) * (c - obs) / max(obs),
                ]
            )
            i += len(t)
        return np.r_[
            np.concatenate(terms) / np.sqrt(len(rows)),
            0.023 * (x - np.log(center)) / spread,
        ]

    attempts = []
    for start in [
        center,
        [95.0, 2.8, 8.0, 0.8, 24.0, 2.5],
        [165.0, 0.65, 2.0, 0.5, 10.0, 1.0],
    ]:
        result = least_squares(
            objective,
            np.log(start),
            bounds=np.log(
                [
                    [65.0, 0.15, 0.5, 0.07, 1.0, 0.05],
                    [225.0, 12.0, 40.0, 1.8, 90.0, 30.0],
                ]
            ),
            diff_step=2.0e-5,
            max_nfev=650,
            ftol=1.0e-10,
            xtol=1.0e-10,
            gtol=1.0e-9,
        )
        if result.success:
            attempts.append((unpack(result.x), float(np.sqrt(2 * result.cost))))
    if not attempts:
        raise ArithmeticError("No successful fit")
    return min(attempts, key=lambda v: v[1])


def learn(folder):
    records = {}
    for name, (meal, rows) in fit.curves(folder).items():
        p, error = runfit(rows, meal)
        t, y = r.profile(p, hours=12)
        c = r.plasma(p, y)
        print(
            name,
            error,
            p.disposition()["auc"],
            float(c.max()),
            float(t[c.argmax()]),
            flush=True,
        )
        records[name] = {
            "meal": meal,
            "n": sum(len(t) for t, _ in rows),
            "pk": asdict(p),
            "loss": error,
            "auc": p.disposition()["auc"],
            "peak": float(c.max()),
            "tmax": float(t[c.argmax()]),
        }
    d = bank.load()
    return simplify(
        {
            "profiles": records,
            **{z: d[z] for z in ("reveal", "observation", "log_sd", "quadrature")},
        }
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.out.write_text(
        json.dumps(learn(args.folder), indent=2, allow_nan=False) + "\n"
    )


if __name__ == "__main__":
    main()
