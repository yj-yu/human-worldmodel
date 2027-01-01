"""Exact single-reading perturbations for the four paired time courses.

Changing an observation is a check on the estimator. It is not a dose
change and leaves the reference 3D replay alone. See EXPOSURE_INFLUENCE.md.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import exposure_influence as f

e, m, d = f.e, f.m, f.d
OFFSETS = (-5, -1, 1, 5)
ASSET = d.ASSET.with_name("hwm_exposure_offsets_data.js")


def shift(bank, mg, panel, x, i, pct):
    """Recompute all weights from the prior after editing just one mean."""
    from scipy.special import log_ndtr

    if type(i) is not int or not 0 <= i < len(panel) or pct not in OFFSETS:
        raise ValueError("Expected one input and a registered perturbation")
    observed = list(x)
    observed[i] *= 1 + pct / 100
    return m.observe(bank, mg, panel, observed, logcdf=log_ndtr)[0]


def outcomes(net, v, mode, hours, record):
    if mode not in d.MODES:
        raise ValueError("Unknown observation panel")
    bank = net.central() if mode == m.BASE else net
    panel = m.panel(mode.split("_")[1], max(v["early"]))
    if tuple(record["panel"]) != panel or tuple(record["late"][:2]) != tuple(hours):
        raise ValueError("Check input and outcome schedules")
    ix = [m.CLOCK.index(h) for h in hours]
    baseline = np.array(record["estimates"][:2])
    x = [v["early"][t] for t in panel]
    forecasts = []
    for i in range(len(panel)):
        forecasts.append([shift(bank, v["mg"], panel, x, i, a)[ix] for a in OFFSETS])
    q = np.array(forecasts)
    if not np.all(q > 0) or not np.isfinite(q).all():
        raise ArithmeticError("Nonpositive perturbed forecast")
    return {
        "hours": panel,
        "baseline": baseline,
        "gradient": record["derivative"][:2],
        "edits": q,
    }


def run():
    prior = json.loads(f.OUT.read_text())
    data = m.inputs()
    out = {}
    for meal in ("fed", "fast"):
        bank = e.pool([e.net(meal, seed) for seed in e.SEEDS])
        for k, partner in d.PAIRS.items():
            if data[k]["meal"] != meal:
                continue
            hours = sorted(set(data[k]["later"]) & set(data[k + "0"]["later"]))
            if len(hours) != 2 or min(hours) <= 24:
                raise ValueError("Two common late times")
            out[partner] = {}
            for mode in d.MODES:
                out[partner][mode] = {
                    name: outcomes(bank, data[g], mode, hours, prior[g][mode])
                    for g, name in [(k + "0", "alone"), (k, "together")]
                }
                print(partner, mode, flush=True)
    return {"offsets": OFFSETS, "replays": out}


def render(data):
    return (
        "// Sensitivity to single shifts of early means. Source observations adapted under CC BY-SA 4.0, Alejandro et al. 2026, 10.5281/zenodo.18480677. See EXPOSURE_INFLUENCE.md.\n"
        "(globalThis.HWMStudio ||= {}).ExposureOffsetsData = "
        + json.dumps(d.w.simplify(data, n=9), separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--asset", type=Path, default=ASSET)
    dest = parser.parse_args().asset
    dest.write_text(render(run()))
