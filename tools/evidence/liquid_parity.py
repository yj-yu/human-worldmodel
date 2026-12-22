"""Compare independent liquid solvers on every minute of every curve."""

import json
import subprocess
from pathlib import Path

import numpy as np

from human_worldmodel.learning.liquid import History


def discrepancy(history: History, schedule, *, age=24.3, height=170) -> float:
    """Schedule is a sequence of triples (start, grams, minutes)."""
    p = history.profile
    n = len(history.inputs)
    config = {
        "person": {
            "mass": p.mass_kg,
            "glucose": p.glucose_mg_dl,
            "age": age,
            "height": height,
        },
        "start": p.start_minute,
        "n": n,
        "rates": [[r.gastric, r.intestinal] for r in history.rates],
        "drinks": [
            {"at": at, "amount": amount, "duration": duration, "drinkRate": p.capacity}
            for at, amount, duration in schedule
        ],
    }
    run = subprocess.run(
        ["node", str(Path(__file__).with_name("liquid_order_parity.cjs"))],
        input=json.dumps(config, allow_nan=False).encode(),
        stdout=subprocess.PIPE,
        timeout=60,
        check=True,
    )
    g = history.glucose
    expected = np.stack(
        (
            np.broadcast_to(history.consumed, g.shape),
            history.stomach,
            history.intestine,
            history.absorbed,
            history.appearance,
            g,
            history.insulin,
        ),
        axis=1,
    )
    observed = np.frombuffer(run.stdout, dtype=np.float64).reshape(expected.shape)
    error = float(np.max(np.abs(observed - expected)))
    if not error <= 1e-8:
        raise ArithmeticError(f"Liquid JS/Python disagreement {error}")
    return error
