"""Synthetic interoperability cases for the browser heat balance.

Regenerate with pythermalcomfort 4.9.1. No measured body data are used.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import pythermalcomfort
from pythermalcomfort.models import JOS3

TARGET = Path(__file__).resolve().parents[2] / "tests/thermal_reference.json"


def sample(m, steps=0, seconds=60, **inputs):
    for key, val in inputs.items():
        setattr(m, key, val)
    if steps:
        m.simulate(steps, seconds)
    r = m._history[-1]
    return {
        "inputs": inputs,
        "steps": steps,
        "seconds": seconds,
        "nodes": [round(float(x), 10) for x in m.t_body],
        "cardiac": float(r.cardiac_output),
        "generation": float(r.q_thermogenesis_total),
        "respiration": float(r.q_res),
        "skinFlow": [float(x) for x in vars(r.bf_skin).values()],
        "evaporation": [float(x) for x in vars(r.e_skin).values()],
        "sweatCapacity": [float(x) for x in vars(r.e_max).values()],
        "effective": [float(x) for x in vars(r.e_sweat).values()],
        "respiratoryVapor": float(r.q_res_latent),
        "gramsPerSecond": float(r.weight_loss_by_evap_and_res),
    }


def sequence(**person):
    m = JOS3(**person)
    t = float(m.to[0])
    par = max(1.0, 58.15 / m.bmr)
    trials = [
        sample(m),
        sample(m, 30, posture="sitting", tdb=26, tr=27, rh=47, v=0.1, clo=0.6, par=par),
        sample(m, 5, v=[0.1, 2.9] + [0.1] * 15, clo=[0.6, 0.0] + [0.6] * 15),
        sample(m, 12, 30, posture="standing", tdb=32, tr=36, rh=65, v=0.5, par=4.8),
        sample(m, 14, 60, tdb=35, tr=38, rh=75, par=6.0, v=1.9),
        sample(m, 45, 60, tdb=16, tr=15, rh=45, par=1.3, v=0.5, clo=0.45),
        sample(m, 35, posture="lying", tdb=21, tr=20, rh=45, v=0.1, clo=0.9, par=1.05),
        sample(
            m,
            4,
            20,
            tdb=[16 + 0.4 * i for i in range(17)],
            tr=24,
            rh=[60 - i for i in range(17)],
            v=[i * 0.1 for i in range(17)],
        ),
    ]
    return {"person": person, "neutral": t, "bmr": m.bmr, "trials": trials}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--write", action="store_true")
    args = p.parse_args()
    if pythermalcomfort.__version__ != "4.9.1":
        raise RuntimeError("Use 4.9.1")
    tests = [
        sequence(),
        sequence(height=1.55, weight=47, age=33, sex="female", fat=21),
        sequence(height=1.85, weight=85, age=45, sex="male", fat=10),
        sequence(height=1.70, weight=72, age=57, sex="female", fat=25),
        sequence(height=1.75, weight=81, age=64, sex="male", fat=30),
        sequence(height=1.61, weight=56, age=72, sex="female", fat=19),
    ]
    content = (
        "[\n"
        + ",\n".join(
            json.dumps(a, separators=(",", ":"), allow_nan=False) for a in tests
        )
        + "\n]\n"
    )
    if args.write:
        TARGET.write_text(content)
    elif TARGET.read_text() != content:
        raise ValueError("Stale reference")
    print(len(tests), "synthetic profiles verified")


if __name__ == "__main__":
    main()
