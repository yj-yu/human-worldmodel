"""A fixed comparison of current and preceding light. See PUPIL_PROTOCOL.md.

The input stays outside the repository. Only the aggregate Field fit,
counts and participant-level summary statistics leave this program.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np

DIGEST = "8da5d1ff490b4f741e686e2903f8d16493042f4c69859ccca83e402fd9f737bd"
FIT = Path(__file__).with_name("pupil_fit.json")
REPORT = Path(__file__).with_name("pupil_score.json")
KNOTS = np.arange(0.5, 5, 0.5)
PENALTY = 0.05
N_RESAMPLES = 50000


@dataclass(frozen=True)
class Image:
    phase: str
    number: int
    age: float
    lux: float
    edi: float
    size: float
    confidence: float

    def exposed(self):
        return 0 < self.lux < np.inf and 0 < self.edi < np.inf

    def usable(self):
        return 1 <= self.size <= 9 and 0.6 <= self.confidence < np.inf


def number(s):
    return np.nan if s in {"NA", "NaN", ""} else float(s)


def fields(path):
    if hashlib.sha256(path.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Expected Figshare 24230848 v3, file 45842568")
    keys = (
        "id",
        "exp_phase",
        "sample_nr",
        "age",
        "phot_lux",
        "Mel_EDI",
        "diameter_3d",
        "confidence",
    )
    with path.open(encoding="latin-1", newline="") as f:
        rows = csv.reader(f)
        head = next(rows)
        columns = [head.index(k) for k in keys]
        for row in rows:
            yield tuple(row[i] for i in columns)


def partition(keys):
    pool = sorted(set(keys))
    if len(pool) != 83:
        raise ValueError("Expected 83 participants")
    ids = np.random.default_rng(191613).permutation(pool).tolist()
    return ids[28:], ids[:28]


def load(path):
    rows = list(fields(path))
    develop, test = partition(row[0] for row in rows)
    return rows, develop, test


def extract(rows, keys, phase, *, triplets=False):
    selected = {key: {} for key in keys}
    stats = Counter()
    for key, group, index, *v in rows:
        if key not in selected or group != phase:
            continue
        i = int(index)
        if i in selected[key]:
            raise ValueError("Duplicate sample counter")
        selected[key][i] = Image(group, i, *(number(x) for x in v))
    blocks = []
    for sequence in selected.values():
        pairs = []
        for i, s in sorted(sequence.items()):
            stats["records"] += 1
            stats["missing_or_low_quality_pupil"] += int(not s.usable())
            stats["missing_exposure"] += int(not s.exposed())
            if not (s.usable() and s.exposed() and np.isfinite(s.age)):
                continue
            before, after = sequence.get(i - 1), sequence.get(i + 1)
            if before is None or not before.exposed():
                stats["no_valid_previous_light"] += 1
                continue
            if triplets and (after is None or not after.exposed()):
                stats["no_valid_next_light"] += 1
                continue
            pairs.append(
                [
                    s.size,
                    s.age,
                    s.lux,
                    s.edi,
                    before.lux,
                    before.edi,
                    after.lux if triplets else np.nan,
                    after.edi if triplets else np.nan,
                ]
            )
        if len(pairs) >= 10:
            blocks.append(np.array(pairs, dtype=float))
        else:
            stats["below_pair_minimum"] += len(pairs)
    stats.update(people=len(blocks), rows=sum(map(len, blocks)))
    return blocks, dict(stats)


def design(v, kind):
    age = (v[:, 1] - 50.0) / 25.0
    x, m = np.log10(v[:, 2:4].T)
    c = m - x
    columns = [np.ones(len(v)), age, x, age * x]
    columns.extend(np.maximum(x - k, 0) for k in KNOTS)
    if kind != "photopic":
        columns.extend([c, age * c])
        columns.extend(np.maximum(m - k, 0) for k in KNOTS)
    if kind in {"history", "future"}:
        idx = 4 if kind == "history" else 6
        delta = np.log10(v[:, idx : idx + 2]) - np.column_stack([x, m])
        for row in delta.T:
            columns.extend((np.maximum(row, 0), np.maximum(-row, 0)))
    elif kind not in {"static", "photopic"}:
        raise ValueError("Unknown predictor")
    result = np.column_stack(columns)
    if not np.isfinite(result).all():
        raise ValueError("Missing exposure")
    return result


def fit(blocks, kind):
    v = np.vstack(blocks)
    a = design(v, kind)
    w = np.repeat([1 / len(b) for b in blocks], list(map(len, blocks)))
    r = np.eye(a.shape[1]) * PENALTY
    r[0, 0] = 0
    sol = np.linalg.solve(a.T @ (w[:, None] * a) + r, a.T @ (w * v[:, 0]))
    return sol.round(10).tolist()


def watson(lux, age):
    """Watson & Yellott Eq. 21. Assume a 60-degree binocular disc."""
    term = (lux * 3600.0 / 846.0) ** 0.41
    base = 7.75 - 5.75 * term / (term + 2.0)
    return base + (age - 28.58) * (0.02132 - 0.009562 * base)


def predict(kind, coef, rows):
    if kind == "watson":
        return watson(rows[:, 2], rows[:, 1])
    if kind == "constant":
        return np.full(len(rows), coef)
    return np.clip(design(rows, kind) @ coef, 1.0, 9.0)


def train(rows, keys):
    blocks, counts = extract(rows, keys, "Field")
    matched, subset = extract(rows, keys, "Field", triplets=True)
    x = np.vstack(blocks)
    return {
        "source_sha256": DIGEST,
        "development": counts,
        "support": {
            "age": np.percentile(x[:, 1], [0, 100]).tolist(),
            "lux": np.percentile(x[:, 2], [0, 1, 50, 99, 100]).round(4).tolist(),
            "medi": np.percentile(x[:, 3], [0, 1, 50, 99, 100]).round(4).tolist(),
        },
        "coefficients": {
            "constant": round(float(np.mean([b[:, 0].mean() for b in blocks])), 10),
            **{k: fit(blocks, k) for k in ("static", "history", "photopic")},
        },
        "development_triplets": subset,
        "diagnostics": {k: fit(matched, k) for k in ("static", "history", "future")},
    }


def paired(v):
    if len(v) == 0:
        raise ValueError("Expected participants")
    result = {"n": len(v), "mean": float(np.mean(v)), "improved": int((v < 0).sum())}
    if len(v) >= 5:
        rng = np.random.default_rng(10483)
        draws = rng.choice(v, (N_RESAMPLES, len(v))).mean(axis=1)
        result["interval"] = np.percentile(draws, [2.5, 97.5]).tolist()
    return result


def describe(blocks, coefs):
    if not blocks:
        return {"people": 0, "rows": 0}
    result = {"people": len(blocks), "rows": sum(map(len, blocks))}
    scores = {}
    for k, f in coefs.items():
        errors = [predict(k, f, b) - b[:, 0] for b in blocks]
        mse = scores[k] = np.array([(e**2).mean() for e in errors])
        result[k] = {
            "bias": float(np.mean([e.mean() for e in errors])),
            "mae": float(np.mean([np.abs(e).mean() for e in errors])),
            "rmse": float(np.sqrt(mse).mean()),
            "mse": float(mse.mean()),
        }
    result["delta_mse"] = {
        k: paired(v - scores["static"]) for k, v in scores.items() if k != "static"
    }
    if "future" in scores:
        result["history_minus_future"] = paired(scores["history"] - scores["future"])
    return result


def subset(blocks, criterion, minimum):
    filtered = [b[criterion(b)] for b in blocks]
    return [b for b in filtered if len(b) >= minimum]


def evaluate(rows, keys, fitted):
    coef = fitted["coefficients"]
    out = {"fit_sha256": hashlib.sha256(FIT.read_bytes()).hexdigest()}
    for phase in ("Field", "Lab"):
        blocks, inventory = extract(rows, keys, phase)
        out[phase] = {"assessment": inventory, "all": describe(blocks, coef)}
        for k, test in (
            ("brighter", lambda b: b[:, 2] >= 2 * b[:, 4]),
            ("darker", lambda b: b[:, 4] >= 2 * b[:, 2]),
        ):
            out[phase][k] = describe(subset(blocks, test, 3), coef)
        supported = subset(blocks, lambda b: (b[:, 1] >= 20) & (b[:, 1] <= 80), 10)
        out[phase]["ages20to80"] = describe(supported, {**coef, "watson": None})
    triplets, inventory = extract(rows, keys, "Field", triplets=True)
    out["triplets"] = {
        "assessment": inventory,
        "all": describe(triplets, fitted["diagnostics"]),
    }
    return out


def tidy(obj):
    if isinstance(obj, dict):
        return {k: tidy(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [tidy(v) for v in obj]
    if isinstance(obj, float):
        return round(obj, 8)
    return obj


def save(path, summary, check):
    content = json.dumps(summary, indent=2, allow_nan=False) + "\n"
    if check:
        if content != path.read_text():
            raise ValueError(f"Mismatch in {path}")
    else:
        path.write_text(content)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--fit", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    rows, development, test = load(args.csv)
    coefficients = train(rows, development)
    save(FIT, coefficients, not args.fit or args.check)
    print(coefficients["development"], coefficients["support"])
    if not args.fit:
        report = tidy(evaluate(rows, test, coefficients))
        save(REPORT, report, args.check)
        for phase in ("Field", "Lab", "triplets"):
            item = report[phase]
            print(phase, item["assessment"], item["all"]["delta_mse"]["history"])
