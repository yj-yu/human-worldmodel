"""Independent dense refits and Monte Carlo check of the clinical linkage stress test.

No input rows or fitted individual parameters leave memory.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from human_worldmodel.trials import landmark as lm

from . import cohort_chicago_linkage as link
from . import cohort_chicago_source as src


def verify(a, b):
    x = src.read(a, b, through=24)
    f = lm.period(x, 1)
    t = lm.period(x, 2)
    z = link.blocks(x, t)["combined"]
    out = json.loads(link.FILE.read_bytes())
    test = t.available & np.isfinite(x["h24"])
    valid = lm.fit_needed(f, lm.labs(x["h12"]))
    for scope, ids in [("complete", test), ("available", t.available)]:
        use = np.where(ids)[0]
        labs = t.mid[use]
        coefs = []
        for i in use:
            ok = valid.copy()
            ok[i] = False
            real = np.vstack(
                [f.design[ok, :9], np.diag([0, 0] + [lm.PENALTY**0.5] * 7)]
            )
            val = np.r_[x["h12"][ok], np.zeros(9)]
            beta = np.linalg.lstsq(real, val, rcond=None)[0]
            coefs.append([t.design[i, :8] @ beta[:8], beta[8]])
        offset, slope = np.array(coefs).T
        ys = x["h24"][use]
        rng = np.random.default_rng(481)
        checks = out[scope]["update"]["combined"]
        linked = np.nanmean(abs(offset + slope * (labs - 9) - ys))
        if abs(checks["linked_mae"] - linked) > 1.0e-7:
            raise ValueError("Linked estimates differ between solvers")
        sampled = []
        for _ in range(40):
            mid = np.broadcast_to(labs, (1024, len(labs))).copy()
            for block in np.unique(z[use]):
                k = z[use] == block
                mid[:, k] = rng.permuted(mid[:, k], axis=1)
            sampled.append(np.nanmean(abs(offset + slope * (mid - 9) - ys), axis=1))
        obs = np.concatenate(sampled)
        print(scope, len(obs), linked, obs.mean(), obs.std())
        if (
            abs(checks["shuffled_mae"] - obs.mean())
            >= 5 * obs.std() / np.sqrt(len(obs))
            or abs(checks["shuffle_sd"] - obs.std()) >= 0.001
        ):
            raise ValueError("Check permutation moments")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("baseline", type=Path)
    p.add_argument("visits", type=Path)
    args = p.parse_args()
    verify(args.baseline, args.visits)
