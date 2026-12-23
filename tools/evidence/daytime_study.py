"""Study-weighted daytime meal audit. Reproduction needs Node and NumPy.

Data adapted from Leung et al., Taylor & Francis, CC BY 4.0.
https://doi.org/10.6084/m9.figshare.11298530
See DAYTIME_PLAN.md for the frozen design, proxy choices and exclusions.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import subprocess
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from statistics import fmean

import numpy as np

HERE = Path(__file__).resolve().parent
DATA = HERE / "daytime_areas.tsv"
OUTPUT = HERE / "daytime_results.json"
PAPERS = {
    "glucose": (3, "2273fc19361b9c678928e841ca76a08926191c7dd6f9dc6f39b3cdd3676dbcbf"),
    "insulin": (4, "4b4493c34edcb96d16b23676b1eb9f052b9d812b1c21ddb756fb4917b4b6c8d3"),
}
ANALYTES = tuple(PAPERS)
GROUPS = (*ANALYTES, "joint")
ORIGINAL = (0.22, 0.0)
NULL = (0.0, 0.0)
PAIRS = ("shipped", "action", "release", "both", "constant")
Key = tuple[str, str]
Gain = tuple[float, float]
Values = dict[Key, float]


def contrast(day, night):
    denominator = abs(night) + abs(day)
    return 200 * (night - day) / denominator if denominator else 0.0


def minutes(clock):
    return int(clock[:2]) * 60 + int(clock[2:])


def table():
    with DATA.open(encoding="utf8") as f:
        rows = list(csv.DictReader(f, delimiter="\t"))
    if len(rows) != 24 or len({(r["arm"], r["analyte"]) for r in rows}) != 24:
        raise ValueError("Expected 24 unique area pairs")
    return rows


def verify_source(directory):
    """Check both printed numbers and the condition metadata against the PDFs."""
    for name, (n, digest) in PAPERS.items():
        path = directory / f"Appendix{n}.pdf"
        if not path.is_file():
            path = directory / f"ICBI_A_1683856_Appendix{n}.pdf"
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Supplement changed: {path}")
        data = subprocess.check_output(
            ["pdftotext", "-layout", str(path), "-"], encoding="utf8"
        )
        lines = [
            line
            for line in data.splitlines()
            if line.count("±") == 2 and "SD" not in line
        ]
        records = [r for r in table() if r["analyte"] == name]
        for row, line in zip(records, lines, strict=True):
            result = re.search(
                r"(\d{4}),\s+(\d{4})h?\s+([\d.]+)\s+±\s+([\d.]+)\s+([\d.]+)\s+±\s+([\d.]+)\s*$",
                line,
            )
            expected = tuple(
                row[k]
                for k in (
                    "day",
                    "night",
                    "day_mean",
                    "day_adjusted_sd",
                    "night_mean",
                    "night_adjusted_sd",
                )
            )
            label = row["label"].split()[0].lower()
            units = row["printed_units"]
            if (
                not result
                or result.groups() != expected
                or label not in line.lower()
                or row["source_year"] not in line
                or f"{row['area']} ({units})" not in line
            ):
                raise ValueError(f"Mismatch at {name} {row['arm']}: {line}")
        print(f"Verified {len(records)} pairs in Appendix {n}")


@dataclass(frozen=True)
class Observation:
    key: Key
    family: str
    actual: float


def observations(arms):
    audit = {row[0]: row for row in arms}
    result = []
    for r in table():
        key = (r["arm"], r["analyte"])
        condition = audit[r["arm"]]
        if (
            list(map(minutes, (r["day"], r["night"]))) != condition[2:4]
            or int(r["area"] == "iAUC") != condition[6]
            or not condition[4 + ANALYTES.index(key[1])]
        ):
            raise ValueError(f"Clock, window or area mismatch at {key}")
        value = contrast(float(r["day_mean"]), float(r["night_mean"]))
        result.append(Observation(key, condition[1], value))
    if sum(bool(a[4]) + bool(a[5]) for a in arms) != len(result):
        raise ValueError("An observation is missing")
    return result


def pairs(arms, runs):
    for arm, (day, night) in zip(arms, runs, strict=True):
        for name, u, v in zip(ANALYTES, day, night, strict=True):
            if u is not None and v is not None:
                yield (arm[0], name), (u, v)
            elif u != v:
                raise ValueError("Unmatched model output")


def summarize(rows: list[Observation], values: Values):
    """First average arms within an outcome, then outcomes within a family."""
    out = {k: defaultdict(list) for k in ANALYTES}
    for r in rows:
        out[r.key[1]][r.family].append(values[r.key])
    scores = {k: {f: fmean(v) for f, v in g.items()} for k, g in out.items()}
    families = sorted({r.family for r in rows})
    scores["joint"] = {
        k: fmean(scores[m][k] for m in ANALYTES if k in scores[m]) for k in families
    }
    return scores


def errors(rows, estimate):
    return summarize(rows, {r.key: abs(estimate[r.key] - r.actual) for r in rows})


def pick(rows, grid, allow: Callable[[Gain], bool]):
    losses = {
        k: fmean(errors(rows, v)["joint"].values()) for k, v in grid.items() if allow(k)
    }
    best = min(losses.values())

    def tie(k):
        return (round((k[0] - ORIGINAL[0]) ** 2 + k[1] ** 2, 14), *k)

    return min((k for k in losses if losses[k] <= best + 1e-10), key=tie)


def constant(rows, name):
    # The best family-weighted absolute error occurs at an observed value.
    choices = sorted({r.actual for r in rows if r.key[1] == name})

    def criterion(v):
        return fmean(
            summarize(rows, {r.key: abs(r.actual - v) for r in rows})[name].values()
        )

    return min(choices, key=lambda v: round(criterion(v), 12))


def predict(rows, grid):
    curves = {
        "null": grid[NULL],
        "shipped": grid[ORIGINAL],
        "action": {},
        "release": {},
        "both": {},
        "constant": {},
    }
    config = {}
    for held in sorted({r.family for r in rows}):
        train = [r for r in rows if r.family != held]
        fit = {
            "action": pick(train, grid, lambda g: g[1] == 0),
            "release": pick(train, grid, lambda g: g[0] == ORIGINAL[0]),
            "both": pick(train, grid, lambda g: True),
        }
        fixed = {a: constant(train, a) for a in ANALYTES}
        for row in rows:
            if row.family != held:
                continue
            for name, key in fit.items():
                curves[name][row.key] = grid[key][row.key]
            curves["constant"][row.key] = fixed[row.key[1]]
        config[held] = {**fit, "constant": fixed}
    return curves, config


def paired(test: dict, reference: dict):
    if test.keys() != reference.keys():
        raise ValueError("Reference family mismatch")
    by_group = {k: test[k] - reference[k] for k in sorted(test)}
    x = np.array(list(by_group.values()))
    n = len(x)
    rng = np.random.Generator(np.random.PCG64(12873))
    sample = rng.choice(x, size=(50000, n), replace=True).mean(axis=1)
    deletion = (x.sum() - x) / (n - 1)
    return {
        "families": n,
        "differences": by_group,
        "mean": x.mean().item(),
        "improved": int((x < 0).sum()),
        "interval": np.quantile(sample, [0.025, 0.975]).tolist(),
        "drop_one": [deletion.min().item(), deletion.max().item()],
    }


def score(rows, curve):
    absolute = errors(rows, curve)
    signs = summarize(rows, {r.key: curve[r.key] - r.actual for r in rows})
    return {
        k: {
            "mae": fmean(absolute[k].values()),
            "bias": fmean(signs[k].values()),
            "families": absolute[k],
        }
        for k in GROUPS
    }


def compare(scores):
    pairs = {}
    for method in PAIRS:
        for ref in ("null", "shipped"):
            if method == ref:
                continue
            pairs[method + "-" + ref] = {
                k: paired(scores[method][k]["families"], scores[ref][k]["families"])
                for k in GROUPS
            }
    return pairs


def propagation(folds):
    gains = sorted({NULL, ORIGINAL} | {fit["both"] for fit in folds.values()})
    return json.loads(
        subprocess.check_output(
            ["node", str(HERE / "daytime_spill.cjs")],
            input=json.dumps(gains),
            text=True,
            timeout=30,
        )
    )


def run():
    model = json.loads(
        subprocess.check_output(["node", str(HERE / "daytime_probe.cjs")], timeout=100)
    )
    arms = model["arms"]
    design = {a[0]: a for a in arms}
    rows = observations(arms)

    def contrast_map(sim):
        return {k: contrast(*v) for k, v in pairs(arms, sim)}

    grid = {
        (s["action"], s["release"]): contrast_map(s["simulations"])
        for s in model["scores"]
    }
    original = next(
        s for s in model["scores"] if (s["action"], s["release"]) == ORIGINAL
    )
    areas = dict(pairs(arms, original["simulations"]))
    if any(grid[NULL].values()):
        raise ValueError("Clockless condition was not invariant")
    forecasts, folds = predict(rows, grid)
    scores = {name: score(rows, values) for name, values in forecasts.items()}
    variants = {
        name: score(rows, contrast_map(sim))
        for name, sim in original["variants"].items()
    }
    observed = {r.key: r.actual for r in rows}
    results = []
    for r in rows:
        key, name = r.key
        start, stop, g, i, base, *rest = design[key][2:]
        results.append(
            {
                "family": r.family,
                "arm": key,
                "analyte": name,
                "day": start,
                "night": stop,
                "minutes": g if name == "glucose" else i,
                "area": "iAUC" if base else "AUC",
                "proxy": rest[0] if rest else "mixed",
                "observed": r.actual,
                "simulated_areas": areas[r.key],
                "predicted": {m: x[r.key] for m, x in forecasts.items()},
            }
        )
    matches = []
    for a in arms:
        if not a[5]:
            continue
        key = a[0]
        x, y = (key, "glucose"), (key, "insulin")
        matches.append(
            {
                "arm": key,
                "same_publication": not key.startswith("holm_"),
                "same_window": a[4] == a[5],
                "observed_opposite": observed[x] * observed[y] < 0,
                "shipped_opposite": grid[ORIGINAL][x] * grid[ORIGINAL][y] < 0,
            }
        )
    family = summarize(rows, observed)
    return {
        "solver": model["hash"],
        "data_sha256": hashlib.sha256(DATA.read_bytes()).hexdigest(),
        "observed": {k: fmean(family[k].values()) for k in ANALYTES},
        "rows": results,
        "fits": folds,
        "comparisons": compare(scores),
        "scores": scores,
        "variants": variants,
        "directions": matches,
        "illustrations": propagation(folds),
    }


def clean(obj):
    if isinstance(obj, float):
        return round(obj, 7)
    if isinstance(obj, (list, tuple)):
        return [clean(v) for v in obj]
    if isinstance(obj, dict):
        return {k: clean(v) for k, v in obj.items()}
    return obj


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--verify-pdfs",
        type=Path,
        help="Optional directory with original appendix PDFs",
    )
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    if args.verify_pdfs:
        verify_source(args.verify_pdfs)
    study = clean(run())
    text = json.dumps(study, indent=2, allow_nan=False, ensure_ascii=False) + "\n"
    if args.check:
        if OUTPUT.read_text(encoding="utf8") != text:
            raise SystemExit("Daytime predictions or summary changed")
    else:
        OUTPUT.write_text(text, encoding="utf8")
    print("Mean absolute error in percentage points")
    print("Model        Glucose    Insulin    Joint")
    for k, stats in study["scores"].items():
        print(f"{k:12}" + "".join(f"{stats[n]['mae']:9.3f}" for n in GROUPS))
    for key in ("shipped-null", "both-shipped"):
        for k, stats in study["comparisons"][key].items():
            print(
                key,
                k,
                "change",
                stats["mean"],
                stats["interval"],
                "drop",
                stats["drop_one"],
                "improved",
                stats["improved"],
            )


if __name__ == "__main__":
    main()
