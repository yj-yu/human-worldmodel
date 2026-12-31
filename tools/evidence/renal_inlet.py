"""Test a conservative 55-artery model against repeat renal MRI speed.

The old and new comparisons reuse the same published figure. This study
explores attribution and parameter ambiguity, not a new validation data set.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from . import renal_wave as wave
from .renal_wave_source import GRID, HASH, pixels, require, traces

PLAN = "c025b498917a8c351218eb22d3b829d1492304dd"
ULTRASOUND = "10.1038/s41598-018-33675-6"
RESULT = Path(__file__).with_name("renal_inlet_results.json")
SOLVER = Path(__file__).with_suffix(".cjs")
PARAMS = ("width", "fraction", "speed", "open", "peak", "close", "power")


def solve(replay=None):
    args = ["node", str(SOLVER)]
    inputs = None
    if replay is not None:
        args.append("replay")
        inputs = json.dumps(replay)
    return json.loads(
        subprocess.check_output(args, input=inputs, text=True, timeout=180)
    )


@dataclass(frozen=True)
class Grid:
    params: np.ndarray
    curves: np.ndarray
    subsets: dict[str, np.ndarray]

    def site(self, index):
        a = self.params[index].tolist()
        return {"width": a[0], "fraction": a[1], "speed": a[2], "events": a[3:]}


def synthesize(raw):
    """Apply each normalized inlet to every unit harmonic response."""
    require(np.array_equal(raw["time"], GRID), "Clock mismatch")
    freq = np.arange(33, dtype=float)
    pulse = np.array([row["spectrum"] for row in raw["spectra"]])
    inp = pulse[:, :, 0] + 1j * pulse[:, :, 1]
    tran = np.array([row["transfer"] for row in raw["networks"]])
    transfer = tran[:, :, 0::2] + 1j * tran[:, :, 1::2]
    x = np.exp((1j * 2 * np.pi * raw["constants"]["hr"] / 60000) * np.outer(freq, GRID))
    x[1:] *= 2
    tables = (transfer[:, None] * inp[None, :, None, :]) @ x
    params = np.array(
        [
            net["params"] + src["events"]
            for net in raw["networks"]
            for src in raw["spectra"]
        ]
    )
    curves = np.ascontiguousarray(tables.real.reshape(len(params), 2, len(GRID)))
    require(np.isfinite(curves).all(), "Non-finite reconstruction")
    require(sorted(params.tolist()) == params.tolist(), "Lexicographic parameter order")
    times = raw["constants"]["reference"]
    subsets = {
        "geometry": np.flatnonzero(
            (params[:, 2] == 1) & (params[:, 3:] == times).all(axis=1)
        ),
        "constrained": np.flatnonzero((params[:, 3] >= 42) & (params[:, 4] >= 106)),
        "diagnostic": np.arange(len(params)),
    }
    require([len(v) for v in subsets.values()] == [25, 6075, 10800], "Grid size")
    return Grid(params, curves, subsets)


def losses(obs, grid):
    """One vector of squared errors per person, not per target artery."""
    return obs.group(
        np.stack(
            [
                ((grid.curves[:, s] - v) ** 2).mean(axis=1)
                for s, v in zip(obs.side, obs.y, strict=True)
            ]
        )
    )


def choose(training, subset):
    mean = training.mean(axis=0)
    return subset[np.argmin(mean[subset])]


def bounds(values):
    return {k: [v.min(), v.max()] for k, v in zip(PARAMS, values.T, strict=True)}


def fit(obs, grid):
    error = losses(obs, grid)
    people = np.unique(obs.person)
    require(len(people) > 1, "At least two people")
    predictions = {}
    settings = {}
    indices = set()
    for name, subset in grid.subsets.items():
        picks = []
        pred = np.empty_like(obs.y)
        for volunteer in people:
            k = choose(error[people != volunteer], subset)
            test = obs.person == volunteer
            pred[test] = grid.curves[k, obs.side[test]]
            picks.append(k)
        predictions[name] = pred
        best = choose(error, subset)
        loss = error.mean(axis=0)
        near = subset[loss[subset] <= 1.05 * loss[best]]
        held = grid.params[picks]
        diagnostic = (held[:, 3] == 0) | (held[:, 4] == 73)
        settings[name] = {
            "choices": len(subset),
            "foldRange": bounds(held),
            "usesExtra": int(diagnostic.sum()),
            "distinct": len(set(picks)),
            "pooled": grid.site(best),
            "pooledMSE": loss[best],
            "nearCount": len(near),
            "nearRange": bounds(grid.params[near]),
        }
        indices.update(picks + [best])
    return predictions, settings, sorted(indices)


def compare(obs, grid, fixed):
    predicted, settings, indices = fit(obs, grid)
    ref, _ = wave.heldout(obs)
    for k in ("mean", "shrink", "copy"):
        predicted[k] = ref[k]
    fixed_curves = {k: np.asarray(row["curves"])[obs.side] for k, row in fixed.items()}
    errors = wave.metrics(obs, predicted)
    anchor = wave.mae_by_person(obs, ref["mean"])
    for k, v in predicted.items():
        errors[k]["betterThanMean"] = int((wave.mae_by_person(obs, v) < anchor).sum())
    return {
        "n": obs.n,
        "pairs": len(obs),
        "observedPeakTime": obs.group(obs.time[obs.y.argmax(axis=1)]).mean(),
        "observedMaximum": obs.group(obs.y.max(axis=1)).mean(),
        "fixed": wave.metrics(obs, fixed_curves),
        "models": errors,
        "grid": settings,
    }, indices


def guard(raw):
    require(
        raw["constants"]["hr"] == 70 and raw["constants"]["stroke"] == 72,
        "Generic cycle",
    )
    old = json.loads(wave.FIT.read_bytes())
    require(
        old["order"] == ["right", "left"] and old["source"] == wave.DOI, "MRI metadata"
    )
    prior = np.array(raw["fixed"]["rootCMR"]["curves"])
    ts, existing = wave.pulse()
    require(
        np.allclose(
            prior, [np.interp(GRID, ts, v) for v in existing], rtol=0, atol=1e-9
        ),
        "Arterial reference",
    )
    for config in raw["fixed"].values():
        require([row["id"] for row in config["sites"]] == [38, 36], "Side order")
    return old


def run(jpeg):
    raw = solve()
    old = guard(raw)
    grid = synthesize(raw)
    rgb = pixels(jpeg)
    comparisons = {}
    selected = set()
    for level in (55, 35, 85):
        obs = wave.pairs(traces(rgb, level))
        require((len(obs), obs.n) == (19, 10), "Repeat panel")
        report, indices = compare(obs, grid, raw["fixed"])
        selected.update(indices)
        comparisons[str(level)] = report
    # Recover all winning responses independently of the vectorized table.
    lookup = sorted(selected)
    replays = solve([grid.site(i) for i in lookup])
    diff = max(
        float(abs(grid.curves[j] - row["curves"]).max())
        for j, row in zip(lookup, replays, strict=True)
    )
    require(diff < 1e-8, "Check Fourier normalization")
    primary = comparisons.pop("55")
    fits = {}
    for name, r in primary["grid"].items():
        fits[name] = next(v for v in replays if v["inputs"] == r["pooled"])
    return wave.canonical(
        {
            "format": "hwm.renal-inlet.v1",
            "plan": PLAN,
            "doi": [wave.DOI, ULTRASOUND],
            "image": HASH,
            "order": old["order"],
            "ms": GRID,
            "constants": raw["constants"],
            "fixed": raw["fixed"],
            "pooled": fits,
            "main": primary,
            "thresholds": comparisons,
            "directChecks": len(replays),
            "directError": diff,
        }
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("jpeg", type=Path)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check", action="store_true")
    group.add_argument("--write", action="store_true")
    options = parser.parse_args()
    report = run(options.jpeg)
    blob = json.dumps(report, indent=2, sort_keys=True, allow_nan=False) + "\n"
    if options.check:
        require(RESULT.read_text() == blob, "Renal clock report stale")
    else:
        RESULT.write_text(blob)
    for field in ("fixed", "models"):
        for k, v in report["main"][field].items():
            print(
                f"{k:16s} speed {v['mae']:7.2f} mm/s · peak {v['peakTimeMAE']:6.1f} ms"
            )
    print("Direct harmonic checks", report["directChecks"])


if __name__ == "__main__":
    main()
