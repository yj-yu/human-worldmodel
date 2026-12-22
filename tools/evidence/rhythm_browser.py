"""Check browser outputs against independent full fits using local pipes only."""

from __future__ import annotations

import argparse
import json
import math
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import rhythm_assets as assets
else:
    import rhythm_assets as assets

t = assets.transfer
ph = assets.phase


def signals(row):
    return [float(x) if math.isfinite(x) else None for x in row]


def cases(d, p):
    models = t.fit.simulation(d, t.fit.deployment(d))
    walk = [
        [
            signals(d.baseline[i]),
            d.cadence[i],
            2 * r,
            signals(d.early[i]),
            {k: signals(v[i]) for k, v in models.items()},
        ]
        for i, r in enumerate(d.ratio)
    ]
    transfer = []
    for method, k in t.all_weights(d).items():
        u, v = t.paired(d, successive=method == "successive")
        values = d.outcome[u] * np.exp(
            np.log(d.ratio[v] / d.ratio[u])[:, None] * np.asarray(k)
        )
        for i, j, y in zip(u, v, values, strict=True):
            transfer.append(
                [
                    signals(d.outcome[i]),
                    2 * d.ratio[j],
                    2 * d.ratio[i] if method == "successive" else None,
                    signals(y),
                ]
            )
    history = p.history
    model = ph.deploy(p)["driven"]
    phase = []
    for i in np.flatnonzero(history.eligible):
        hz = history.frequency[i]
        chest = history.chest[i]
        cue = history.cue[i]
        a, b, u, v = model.coefficients
        g = complex(a, b) + complex(u, v) * (hz - 0.35) / 0.2
        expected = []
        for seconds in ph.H:
            y, c = ph.transition(chest, cue, hz, model, seconds)
            # Independent complex-valued projection from the origin.
            z = complex(*cue) * np.exp(-2j * math.pi * hz * seconds) * g.conjugate()
            expected.append([seconds, y.tolist(), c.tolist(), [z.real, z.imag]])
        phase.append([hz, chest.tolist(), cue.tolist(), expected])
    return {"walk": walk, "transfer": transfer, "phase": phase}


def check(path):
    data = cases(*assets.inputs(path))
    run = subprocess.run(
        ["node", str(Path(__file__).with_suffix(".cjs"))],
        input=json.dumps(data, allow_nan=False).encode(),
        stdout=subprocess.PIPE,
        check=True,
    )
    return json.loads(run.stdout)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    print(json.dumps(check(p.parse_args().folder), indent=2))
