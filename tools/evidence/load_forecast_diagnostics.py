"""Unplanned checks of transport and grid behavior of the frozen forecasts."""

import argparse
import json
from pathlib import Path

import numpy as np

from . import load_forecast_data as data
from . import load_forecast_fit as model
from . import load_forecast_scores as score
from .load_forecast import FIT, REPORT


def grid(test):
    axes = [
        np.arange(65.0, 180.0),
        np.arange(20.0, 80.0, 5.0),
        [18, 22, 26, 30, 35, 40],
        [4.5, 5, 5.5, 6, 6.5, 7],
    ]
    axes = axes[: test["n"]]
    x = np.stack(np.meshgrid(*axes, indexing="ij"), axis=-1)
    q, _ = model.predict(test, x.reshape(-1, len(axes)))
    med = q[:, 1].reshape(x.shape[:-1])
    return [np.mean(np.diff(med, axis=i) < -0.01) for i in range(len(axes))]


def diagnose(folder):
    fit = json.loads(FIT.read_text())
    report = json.loads(REPORT.read_text())
    for k, m in fit["models"].items():
        print(k, "fraction declining on adjacent steps", np.round(grid(m), 6))
    for key, (x, y) in data.external(folder).items():
        rows = (x[:, 1] >= 20) & (x[:, 1] <= 79)
        sub = score.compare(fit, x[rows], y[rows], np.ones(rows.sum()))
        assert report["external"][key]["n"] == len(x)
        m = sub["models"]["body_net"]
        print(
            key,
            "N in age range, MAE, bias, coverage",
            sub["n"],
            m["mae"],
            m["bias"],
            m["coverage"],
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("challenges", type=Path)
    diagnose(parser.parse_args().challenges)
