"""Estimate the image-derived liver coordinate on people excluded from fitting.

Use the two published, filtered human tables specified in LIVER_POSITION_PLAN.md.
Only shared fits and summaries with adequate person counts leave this analysis.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np


HERE = Path(__file__).resolve().parent
REFERENCE = "dc411ed87b53b54d0556d03a70eb4b5bd99a6cec"
PLAN = "f48249d03f38ff47a3039e9f810f17cd6e559458"
SOURCE = "10.1038/s42255-026-01459-2"
CHECKSUMS = {
    "scDVP_filtered.tsv": "1c8828f7d950fa52ed8b7ff22dbccfec562215ef998b5894dc21556195d305c6",
    "all_scores.tsv": "8c41cfd7b8ca44547f2e404f7b3d903c613b2f9df2d74aa5e1c4cd6e2f817a3a",
}
PANEL = ("GLUL", "CYP2E1", "CYP1A2", "CYP3A4", "CPS1", "ASS1", "ASL", "HAL")
PAIR = (0, 4)
MODELS = ("middle", "mean", "detection", "pair", "pair_local", "shared", "local", "wide", "wide_local")
BOOT = 10000


@dataclass(frozen=True)
class Study:
    values: np.ndarray
    names: tuple[str, ...]
    position: np.ndarray
    groups: np.ndarray
    control: np.ndarray

    def panel(self):
        by_name = {v: i for i, v in enumerate(self.names)}
        a = np.full((len(self.position), len(PANEL)), np.nan)
        for j, protein in enumerate(PANEL):
            if protein in by_name:
                a[:, j] = self.values[:, by_name[protein]]
        return a


def load_study(folder: Path):
    """Align by cell key before casting to arrays. Do not log source keys."""
    folder = folder.resolve()
    if folder.is_relative_to(HERE.parents[1]):
        raise ValueError("Place source files outside the repository")
    for name, digest in CHECKSUMS.items():
        if hashlib.sha256((folder / name).read_bytes()).hexdigest() != digest:
            raise ValueError(f"Unexpected input digest for {name}")
    with (folder / "all_scores.tsv").open(encoding="utf-8") as f:
        keys, _, locations = list(csv.reader(f, delimiter="\t"))
        if locations[0] != "score" or len(set(keys)) != len(keys):
            raise ValueError("Invalid location table")
        by_cell = dict(zip(keys[1:], map(float, locations[1:]), strict=True))
    with (folder / "scDVP_filtered.tsv").open(encoding="utf-8") as f:
        data = csv.reader(f, delimiter="\t")
        cells = next(data)[1:]
        if len(cells) != 649 or len(set(cells)) != len(cells) or not set(cells) <= by_cell.keys():
            raise ValueError("Unmatched cells")
        position = np.array([by_cell[c] for c in cells])
        if not ((position >= 0) & (position <= 1)).all():
            raise ValueError("Position outside image bounds")
        labels = []
        columns = []
        for name, *values in data:
            labels.append(name)
            columns.append([float(v) if v else np.nan for v in values])
    counts = Counter(labels)
    keep = [i for i, v in enumerate(labels) if counts[v] == 1]
    names = tuple(labels[i] for i in keep)
    values = normalize(np.asarray(columns, dtype=np.float64)[keep].T)

    # Groups follow the source analysis/LMM_analysis.py convention.
    def person(cell):
        # One group has an underscore before its number. Both spellings
        # share the same source convention for the numerical groups.
        match = re.fullmatch(r"Individual_?(\d+)_shape_\d+", cell)
        if match is None:
            raise ValueError("Invalid shape key")
        return int(match.group(1))

    groups = np.asarray([person(c) for c in cells])
    if set(groups) != set(range(1, 19)):
        raise ValueError("Unexpected groups")
    control = (groups <= 13) | (groups == 18)
    return Study(values, names, position, groups, control)


def normalize(a):
    """Cell-level reference on detected unambiguous proteins only."""
    a = np.asarray(a, dtype=float)
    valid = np.isfinite(a) & (a > 0)
    if not valid.any(axis=1).all():
        raise ValueError("A cell has no measured proteins")
    logged = np.log2(np.where(valid, a, np.nan))
    return logged - np.nanmedian(logged, axis=1, keepdims=True)


def local_reference(a, groups):
    """Cell minus other cells of the same person measured for the same protein."""
    out = np.full(a.shape, np.nan)
    for g in np.unique(groups):
        idx = groups == g
        section = a[idx]
        # Each observed value is subtracted before computing its reference.
        others = np.isfinite(section).sum(axis=0) - 1
        ok = others >= 2
        out[idx] = np.where(
            ok, section - (np.nansum(section, axis=0) - section) / np.maximum(others, 1), np.nan
        )
    return out


def weights(groups):
    unique, idx, n = np.unique(groups, return_inverse=True, return_counts=True)
    return 1.0 / (len(unique) * n[idx])


@dataclass(frozen=True)
class Fit:
    center: np.ndarray
    scale: np.ndarray
    intercept: float
    slope: np.ndarray

    def predict(self, a):
        z = standardize(a, self.center, self.scale)
        return np.clip(z @ self.slope + self.intercept, 0, 1)

    def export(self):
        return dict(
            center=self.center.tolist(),
            scale=self.scale.tolist(),
            intercept=self.intercept,
            slope=self.slope.tolist(),
        )


def standardize(a, center, scale):
    valid = np.isfinite(a) & (scale > 0)
    return np.divide(a - center, scale, out=np.zeros(a.shape, dtype=float), where=valid)


def fit(a, y, groups, alpha=0.1):
    """Person-weighted training statistics, mean imputation, free intercept."""
    if len(y) == 0 or len(y) != len(groups) or a.shape[0] != len(y) or alpha <= 0:
        raise ValueError("Invalid fit")
    w = weights(groups)
    valid = np.isfinite(a)
    raw = np.where(valid, a, 0)
    support = w @ valid
    center = (w @ raw) / np.where(support > 0, support, 1)
    var = (w @ np.where(valid, (a - center) ** 2, 0)) / np.where(support > 0, support, 1)
    scale = np.where(var > 1e-24, np.sqrt(var), 0)
    z = standardize(a, center, scale)
    # Include the small residual weighted mean after imputation in the intercept.
    mean = w @ z
    offset = w @ y
    x = (z - mean) * np.sqrt(w[:, None])
    response = (y - offset) * np.sqrt(w)
    rows, width = x.shape
    if width > rows:
        coef = x.T @ np.linalg.solve(x @ x.T + alpha * np.eye(rows), response)
    else:
        coef = np.linalg.solve(x.T @ x + alpha * np.eye(width), x.T @ response)
    return Fit(center, scale, float(offset - mean @ coef), coef)


@dataclass(frozen=True)
class Inputs:
    panel: np.ndarray
    relative: np.ndarray
    wide: np.ndarray
    wide_local: np.ndarray

    @staticmethod
    def from_study(d):
        # This transform has no access to positions and never combines people.
        localized = local_reference(d.values, d.groups)
        p = d.panel()
        return Inputs(p, local_reference(p, d.groups), d.values, localized)


def fold(d, inputs, train, test):
    if np.intersect1d(d.groups[train], d.groups[test]).size:
        raise ValueError("Training and test people intersect")
    g, y = d.groups[train], d.position[train]
    w = weights(g)
    p, r = inputs.panel, inputs.relative
    keep = np.isfinite(inputs.wide[train]).mean(axis=0) >= 0.70
    width = int(keep.sum())
    if not width:
        raise ValueError("No broad panel")
    predictions = {"middle": np.full(test.sum(), 0.5), "mean": np.full(test.sum(), w @ y)}
    coefficients = {}
    for name, values in (
        ("detection", np.isfinite(p).astype(float)),
        ("pair", p[:, PAIR]),
        ("pair_local", r[:, PAIR]),
        ("shared", p),
        ("local", r),
        ("wide", inputs.wide[:, keep]),
        ("wide_local", inputs.wide_local[:, keep]),
    ):
        fitted = fit(values[train], y, g, 0.1 * width / 8 if name.startswith("wide") else 0.1)
        predictions[name] = fitted.predict(values[test])
        if name in ("local", "shared"):
            coefficients[name] = fitted
    return predictions, coefficients, width


def ranks(a):
    _, inverse, counts = np.unique(a, return_inverse=True, return_counts=True)
    return (np.cumsum(counts) - (counts + 1) / 2)[inverse]


def rho(x, y):
    u, v = ranks(x), ranks(y)
    u -= u.mean()
    v -= v.mean()
    denom = np.linalg.norm(u) * np.linalg.norm(v)
    return float(u @ v / denom) if denom > 0 else None


def per_person(values, groups):
    return np.asarray([values[groups == i].mean() for i in np.unique(groups)])


def metrics(y, guess, g):
    error = guess - y
    rs = [rho(y[g == i], guess[g == i]) for i in np.unique(g)]
    valid = [r for r in rs if r is not None]
    return dict(
        mae=float(per_person(np.abs(error), g).mean()),
        rmse=float(np.sqrt(per_person(error**2, g).mean())),
        bias=float(per_person(error, g).mean()),
        spearman=float(np.mean(valid)) if valid else None,
        ranked=len(valid),
    )


def contrast(truth, predictions, groups, bootstrap=False):
    errors = {name: per_person(abs(predictions[name] - truth), groups) for name in ("shared", "local")}
    diff = errors["local"] - errors["shared"]
    result = dict(
        delta=float(diff.mean()),
        median=float(np.median(diff)),
        better=int((diff < 0).sum()),
        equal=int((diff == 0).sum()),
    )
    if bootstrap:
        index = np.random.default_rng(5301).integers(0, len(diff), size=(BOOT, len(diff)))
        result["interval"] = np.quantile(diff[index].mean(axis=1), [0.025, 0.975]).tolist()
    return result


def describe(y, groups, guess, bootstrap=False):
    return dict(
        people=int(len(np.unique(groups))),
        cells=len(y),
        results={name: metrics(y, v, groups) for name, v in guess.items()},
        contrast=contrast(y, guess, groups, bootstrap),
    )


def summary(values, groups):
    """Publish only person-weighted aggregates supported by at least five individuals."""
    valid = np.isfinite(values)
    avg = per_person(values[valid], groups[valid])
    if len(avg) < 5:
        return None
    return dict(n=int(len(avg)), cells=int(valid.sum()), mean=float(avg.mean()), sd=float(avg.std(ddof=1)))


def zones(d, inputs, predictions):
    control = d.control
    location = d.position[control]
    group = d.groups[control]
    buckets = np.minimum(4, np.floor(location * 5)).astype(int)
    out = []
    for zone in range(5):
        idx = buckets == zone
        y = location[idx]
        g = group[idx]
        if len(np.unique(g)) < 5:
            raise ValueError("Sparse zone")

        def proteins(matrix):
            values = matrix[control][idx]
            return [summary(values[:, j], g) for j in range(values.shape[1])]

        out.append(
            dict(
                start=zone / 5,
                end=(zone + 1) / 5,
                observed=summary(y, g),
                shared=proteins(inputs.panel),
                local=proteins(inputs.relative),
                estimates={key: summary(v[idx], g) for key, v in predictions.items()},
                mae={key: summary(abs(v[idx] - y), g)["mean"] for key, v in predictions.items()},
            )
        )
    return out


def evaluate(study):
    d = study
    inputs = Inputs.from_study(d)
    controls = d.control
    n = len(d.position)
    held = {name: np.full(n, np.nan) for name in MODELS}
    held["permuted"] = np.full(n, np.nan)
    rng = np.random.default_rng(5302)
    permuted = d.position.copy()
    people = np.unique(d.groups[controls])
    for g in people:
        idx = d.groups == g
        permuted[idx] = rng.permutation(d.position[idx])
    widths = []
    for g in people:
        test = d.groups == g
        train = controls & ~test
        pred, _, width = fold(d, inputs, train, test)
        widths.append(width)
        check = fit(inputs.relative[train], permuted[train], d.groups[train])
        pred["permuted"] = check.predict(inputs.relative[test])
        for name, values in pred.items():
            held[name][test] = values
    oof = {name: p[controls] for name, p in held.items()}
    if not all(np.isfinite(v).all() for v in oof.values()):
        raise ValueError("Missing held-out prediction")
    transfer, coefs, size = fold(d, inputs, controls, ~controls)
    return dict(
        source=SOURCE,
        revision=REFERENCE,
        plan=PLAN,
        panel=list(PANEL),
        proteins=len(d.names),
        coverage=[summary(x, d.groups[controls]) for x in inputs.panel[controls].T],
        control=describe(d.position[controls], d.groups[controls], oof, True),
        disrupted=describe(d.position[~controls], d.groups[~controls], transfer),
        wide=[min(widths), max(widths), size],
        zones=zones(d, inputs, oof),
        fits={k: obj.export() for k, obj in coefs.items()},
    )


def stable(q):
    if isinstance(q, dict):
        return {k: stable(v) for k, v in q.items()}
    if isinstance(q, list):
        return [stable(v) for v in q]
    if isinstance(q, float):
        return round(q, 9)
    return q


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "folder", type=Path, help="External folder containing the two checksum-pinned human tables"
    )
    p.add_argument("--output", type=Path, default=HERE / "liver_position_results.json")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    study = load_study(args.folder)
    result = stable(evaluate(study))
    body = json.dumps(result, indent=2, allow_nan=False, ensure_ascii=False) + "\n"
    if args.check:
        if body != args.output.read_text(encoding="utf-8"):
            raise SystemExit("Liver position summary differs")
    else:
        args.output.write_text(body, encoding="utf-8")
    print("Control and disrupted position MAE, person weighted")
    for key in MODELS:
        print(
            f"{key:14}",
            *[format(result[k]["results"][key]["mae"], ".5f") for k in ("control", "disrupted")],
        )
    print("Local minus shared control MAE", result["control"]["contrast"])
    print("Permuted training targets", result["control"]["results"]["permuted"]["mae"])


if __name__ == "__main__":
    main()
