"""Check all seven outputs of the browser GRU on both simulated holdouts."""

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
import torch

if __package__:
    from . import home_forecast as F
else:
    import home_forecast as F


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    args = parser.parse_args()
    torch.set_num_threads(1)
    config = json.loads((F.HERE / "home_forecast_fit.json").read_bytes())
    report = json.loads((F.HERE / "home_forecast_results.json").read_bytes())
    raw = subprocess.check_output(
        ["node", F.HERE / "check_home_forecast.cjs", "--outputs"], text=True
    )
    outputs = iter(raw.splitlines())
    people = set()
    for split in ("ordinary", "challenge"):
        d = F.load_split(args.directory, split, people)
        assert d.coverage == report[split]["coverage"]
        expected = F.predict(d, "gru_rest", config["models"])[d.mask]
        actual = np.concatenate([json.loads(next(outputs)) for _ in d.mask], axis=0)
        np.testing.assert_allclose(actual, expected, atol=0.001, rtol=0)
        print(split, len(actual), float(np.abs(expected - actual).max()))
    if next(outputs, None) is not None:
        raise ValueError("Unexpected extra readings")


if __name__ == "__main__":
    main()
