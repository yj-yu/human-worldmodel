"""Generate illustrative six-month readings for synthetic profiles only.

Trained on the first six-month visit from Chicago. This extra regression
never enters scoring, where updates use a measured intermediate value.
Rebuild with the original v1 UIC sources kept outside the checkout.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

from human_worldmodel.trials import landmark as lm

from . import cohort_chicago as audit
from . import cohort_chicago_source as src

FILE = Path(__file__).with_name("cohort_chicago_example.json")


def train(q):
    first = lm.period(q, 1)
    idx = lm.FEATURES["entry"]
    x = first.design[first.available][:, idx]
    y = first.mid[first.available]
    penalty = np.diag([0, 0] + [lm.PENALTY] * (len(idx) - 2))
    if len(x) < 30:
        raise ValueError("Insufficient examples")
    beta = np.linalg.solve(x.T @ x + penalty, x.T @ y)
    return {
        "source": src.DOI,
        "usage": "Synthetic scenario input only. No assumed clinical accuracy.",
        "months": 6,
        "n": len(y),
        "model": "entry",
        "columns": [lm.COLUMNS[j] for j in idx],
        "penalty": lm.PENALTY,
        "coef": np.round(beta, 10).tolist(),
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("baseline", type=Path)
    cli.add_argument("visits", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    audit.run(args.baseline)
    z = train(src.read(args.baseline, args.visits, through=6))
    audit.verify(FILE, z, create=args.write)
    print(z["n"], "six-month visits")


if __name__ == "__main__":
    main()
