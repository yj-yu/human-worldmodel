"""Prepare aggregate normal equations for the in-browser observer refit."""

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import humet_observer as o
else:
    import humet_observer as o

DEST = Path(__file__).with_name("humet_observer_moments.json")


def calculate(a):
    frozen = o.load()
    answer = {}
    for k, w in o.cross_fit(a).items():
        x, y = o.residuals(a, w)
        xx = (x.T @ x).round(10)
        xy = (x.T @ y).round(10)
        np.testing.assert_allclose(
            np.linalg.solve(xx + np.eye(2), xy), frozen[k].correction, atol=1e-9, rtol=0
        )
        answer[k] = {"xx": xx.tolist(), "xy": xy.tolist()}
    return answer


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    record = calculate(o.m.data.load(args.folder))
    if args.check:
        if record != json.loads(DEST.read_bytes()):
            raise SystemExit("Residual cross-products changed")
    else:
        DEST.write_text(json.dumps(record, indent=2) + "\n")


if __name__ == "__main__":
    main()
