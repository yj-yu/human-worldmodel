"""Exploratory analysis after the primary test. Split the destination loss by return."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import destination_study as study
    from . import time_use_data as data
else:
    import destination_study as study
    import time_use_data as data


def returns(models: study.model.Models, diaries: data.Diaries) -> dict:
    """Score on the same changed origins with observed history throughout."""
    g, previous = data.with_history(diaries)
    select = (g.current != g.future) & (previous != data.N)
    weight = np.broadcast_to(g.weight[:, None], select.shape)[select]
    back = (previous == g.future)[select]

    def mean(x):
        return float(np.average(x, weights=weight))

    result = {
        "changes": len(back),
        "returns": int(back.sum()),
        "observed": mean(back),
    }
    for key in ("elapsed", "history"):
        table = study.probabilities(models.clock, getattr(models, key))
        scores = study.score(g, previous, table)
        p = scores.return_probability[select]
        destination = scores.conditional[select]
        binary = -np.where(back, np.log(p), np.log1p(-p))
        other = destination[~back] + np.log1p(-p[~back])
        conditional = float(np.average(other, weights=weight[~back]))
        if not np.isclose(
            mean(destination),
            mean(binary) + (1 - mean(back)) * conditional,
            atol=1e-12,
            rtol=0,
        ):
            raise ArithmeticError("Return decomposition")
        bins = []
        for j in range(10):
            mask = (p * 10).astype(int) == j
            if mask.any():
                bins.append(
                    {
                        "low": j / 10,
                        "n": int(mask.sum()),
                        "share": mean(mask),
                        "predicted": float(np.average(p[mask], weights=weight[mask])),
                        "observed": float(np.average(back[mask], weights=weight[mask])),
                    }
                )
        result[key] = {
            "return_mean": mean(p),
            "brier": mean((p - back) ** 2),
            "destination_nll": mean(destination),
            "return_binary_nll": mean(binary),
            "nonreturn_choice_nll": conditional,
            "bins": bins,
        }
    return result


def report(directory: Path) -> dict:
    years = study.model.TRANSFER
    data.files(directory, False, (*years, *data.TRAIN, data.TEST))
    models, _ = study.model.learn(directory)
    early = [data.read(directory, y)[0] for y in years]
    pooled = data.Diaries(
        *(np.concatenate(column) for column in zip(*early, strict=True))
    )
    return {
        "exploratory": True,
        "transfer": returns(models, pooled),
        "forward": returns(models, data.read(directory, data.TEST)[0]),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, help="Verified external ATUS releases")
    print(
        json.dumps(
            report(parser.parse_args().root), indent=2, sort_keys=True, allow_nan=False
        )
    )
