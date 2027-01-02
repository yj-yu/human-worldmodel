# SPDX-License-Identifier: MIT
"""Reconstruct two forecasts and display rules for the very same binary events."""

from __future__ import annotations

import json
from dataclasses import dataclass

import numpy as np

import aggregate
import display
import held_profiles as hp
import held_time as ht
import personal_fit as fit
import personal_time as pt
import small_display as sd

HOURS = (6, 24)
SCHEMES = ("raw", "adaptive")
COLS = [pt.TESTS.index(k) for k in ht.LABS]


@dataclass(frozen=True)
class Bank:
    rows: np.ndarray
    baseline: np.ndarray
    frequencies: dict
    variance: np.ndarray
    codes: np.ndarray


def build(baseline, center, residual, kernels, hour):
    """Baseline is always the last observation before the six-hour cutoff."""
    cube = np.maximum(0, center[:, None, :] + residual)
    if not np.isfinite(cube).all() or not np.isfinite(baseline).all():
        raise ValueError("Incomplete measurements for recipient or donor")
    codes = ((cube > baseline[:, None, :]) @ hp.BITS).astype(np.uint8)
    raw = display.ns.distribution(codes, profiles=hp.N)
    laws = {"uniform": raw}
    for name, kernel in kernels.items():
        laws[name] = display.ns.select(raw, kernel, profiles=hp.N)[0]
    sizes = 2 if hour == 6 else sd.MAX_SIZE
    variance = np.asarray(
        [sd.variances(hp.PATTERNS[row], sizes=sizes) for row in codes]
    )
    return (
        {
            "profiles": aggregate.numeric(codes),
            "laws": {k: aggregate.numeric(v) for k, v in laws.items()},
            "variance": aggregate.numeric(variance),
        },
        {name: law @ hp.PATTERNS for name, law in laws.items()},
        variance,
        codes,
    )


def check_inputs(panels, populations, ref):
    for key, frame in zip(("fit", "feedback", "calibration"), panels, strict=True):
        source = ref["source"][key]
        if (
            aggregate.numeric(frame.x) != source["histories"]
            or aggregate.numeric(frame.y) != source["measurements"]
        ):
            raise ValueError("Different development panels")
    for site, (ids, x, _) in populations.items():
        records = ref["predictions"][site]
        if (
            aggregate.numeric(ids) != records["order"]
            or aggregate.numeric(x) != records["histories"]
        ):
            raise ValueError("Different first day histories")


def generate(train, populations, kernels):
    ref = json.loads(aggregate.reference("personal_forecast").read_text())
    check_inputs(train, populations, ref)
    a, _, cal = train
    scales = fit.scales(a)
    donors = cal.mask[:, COLS].all(1)
    active = cal.early[donors][:, COLS]
    results = {}
    evidence = {}
    for site, (_, x, _) in populations.items():
        early = pt.level(x[:, 0])[:, COLS]
        rows = np.isfinite(early).all(1)
        nn = display.neighbors(early[rows], active, scales[COLS])
        results[site] = (rows, early[rows], nn, {})
        evidence[site] = {
            "recipients": int(rows.sum()),
            "rows": aggregate.numeric(np.flatnonzero(rows)),
            "early": aggregate.numeric(early[rows]),
            "neighbors": aggregate.numeric(nn),
            "screens": {},
        }
    for hour in HOURS:
        model = fit.train(*train, hour, scales)
        center, spread = model.predict(cal.x)
        error = (cal.y - center)[donors][:, COLS]
        width = spread[donors][:, COLS]
        if not np.all(width > 0):
            raise ValueError("Nonpositive donor radius")
        for site, (_, x, _) in populations.items():
            print(
                "Reproducing point and width before assignment", site, hour, flush=True
            )
            p, radius = model.predict(x)
            old = ref["predictions"][site]["forecasts"]
            if (
                aggregate.numeric(p) != old["point"][f"learned_{hour}"]
                or aggregate.numeric(radius) != old["adaptive"][str(hour)]
                or not np.all(radius > 0)
            ):
                raise ValueError("Forecast mismatch")
            rows, baseline, nn, banks = results[site]
            for scheme in SCHEMES:
                residual = error[nn]
                if scheme == "adaptive":
                    residual = residual * (radius[rows][:, None, COLS] / width[nn])
                proof, frequencies, variance, codes = build(
                    baseline, p[rows][:, COLS], residual, kernels, hour
                )
                banks[scheme, hour] = Bank(rows, baseline, frequencies, variance, codes)
                evidence[site]["screens"][f"{scheme}_{hour}"] = proof
    lock = {
        "labs": ht.LABS,
        "units": ht.UNITS,
        "training": aggregate.digest(ref),
        "clock": list(HOURS),
        "donors": int(donors.sum()),
        "donor_indices": aggregate.numeric(np.flatnonzero(donors)),
        "positions": display.NEIGHBORS,
        "max_size": sd.MAX_SIZE,
        "similarities": {k: aggregate.numeric(v) for k, v in kernels.items()},
        "text": hp.TEXT_SHA,
        "embeddings": hp.VECTOR_SHA,
        "recipients": evidence,
    }
    return lock, {k: v[3] for k, v in results.items()}


def forecast(folder, demo, notes, output=None):
    kernels = hp.similarities(notes)
    train = pt.training(folder)
    sites = pt.populations(folder, demo)
    lock, banks = generate(train, sites, kernels)
    aggregate.emit("budget_forecast", lock, output)
    return lock, banks, sites
