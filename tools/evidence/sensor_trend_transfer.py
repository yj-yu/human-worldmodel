"""Replay the separate calibration partition or test two held-out CGM sites.

Read the pinned model only. Evaluation has no fit callback or calibration
labels and can neither choose an epoch nor update a multiplier.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import sensor_trend_data as data
    from . import sensor_trend_fit as training
    from . import sensor_trend_model as m
    from . import sensor_trend_score as score
else:
    import sensor_trend_data as data
    import sensor_trend_fit as training
    import sensor_trend_model as m
    import sensor_trend_score as score

FIT = "598ac34e69b475bd9a311e7d92994557c20ddf804b52633872ef9302cd5b6501"
EXTERNAL = ("hupa", "stanford")


def load(raw=None):
    if raw is None:
        raw = m.FIT.read_bytes()
    if sha256(raw).hexdigest() != FIT:
        raise ValueError("Unexpected neural checkpoint")
    fit = json.loads(raw)
    if (
        m.encoded(fit) != raw
        or fit["spec"] != m.SPEC
        or fit["previous"] != m.reference()
        or fit["source"] != {s: data.DIGESTS[s] for s in training.SITES}
        or set(fit["models"]) != set(m.HEADS)
        or set(fit["factor"]) != set(m.METHODS)
        or min(fit["factor"].values()) <= 0
    ):
        raise ValueError("Model and prior plan disagree")
    return fit


def header(sites):
    return {
        "fit": FIT,
        "plan": m.PLAN,
        "sources": {s: data.DIGESTS[s] for s in sites},
        "draws": score.DRAWS,
        "seed": score.SEED,
    }


def calibration(brno, shanghai):
    fit = load()
    counts, _, samples = training.development(brno, shanghai)
    if counts != fit["development"]:
        raise ValueError("Development series changed")
    factors = training.calibrate(samples, fit["models"])
    for k in m.METHODS:
        np.testing.assert_allclose(factors[k], fit["factor"][k], rtol=1e-11, atol=1e-11)
    sites = {name: score.evaluate(p, v, fit) for name, (v, p) in samples.items()}
    for k in m.METHODS:
        coverage = [v["all"]["metrics"][k]["coverage"] for v in sites.values()]
        # An observation on the estimated quantile can round across
        # the boundary on multiplying the chosen factor back by the radius.
        if np.mean(coverage) < 0.8999:
            raise ValueError("Calibration coverage check failed")
    return {**header(training.SITES), "development": counts, "sites": sites}


def transfer(hupa, stanford):
    fit = load()
    counts, sites = {}, {}
    for name, source in zip(EXTERNAL, (hupa, stanford), strict=True):
        p, counts[name] = data.read(name, source)
        print(name, counts[name], flush=True)
        inputs = m.features(p.past, fit["previous"])
        sites[name] = score.evaluate(p, inputs, fit)
    return {
        **header(EXTERNAL),
        "observations": counts,
        "sites": sites,
        "decisions": score.decisions(sites),
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    options = cli.add_subparsers(required=True)
    for key, fn, out, names in (
        ("calibration", calibration, m.DEV, training.SITES),
        ("evaluate", transfer, m.EXT, EXTERNAL),
    ):
        cmd = options.add_parser(key)
        cmd.set_defaults(fn=fn, path=out, names=names)
        for site in names:
            cmd.add_argument(site, type=Path)
        cmd.add_argument("--check", action="store_true")
    args = cli.parse_args()
    m.save(args.fn(*(getattr(args, s) for s in args.names)), args.path, args.check)


if __name__ == "__main__":
    main()
