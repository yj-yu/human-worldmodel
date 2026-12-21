"""Evaluate two fixed OGTT learners with simultaneous, paired draws.

Run on separately obtained BATH-00352 files outside the checkout. Emit
summaries only. The sampling site, visit label and ID never enter the fits.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np

if __package__:
    from . import challenge_insulin_study as h
else:
    import challenge_insulin_study as h

PLAN = "adf746cb0c62ffa6e1627065ffd267079beac92c"
SOURCE = "https://doi.org/10.15125/BATH-00352"
BOOK = "f36089ded84d982e27fc2dcd6fdbafd2905174a6f58e7b23b9729ac21d4f65d0"
GUIDE = "ca2e88bceb663d94d063b8cbadd42189afc301963da8ec7d7499631c8bc3adb1"
OUTPUT = Path(__file__).with_name("challenge_sites_results.json")
VISITS = ("Rest", "Exercise")
SITES = ("V", "A")
TIMES = (0, 30, 60, 90, 120)
# Axes: person, visit, site, time, assay. Only the first three times may be inputs.
FILLED = 2
COMPLETE = np.arange(1, 11) != FILLED


def checked(root, name, digest):
    file = (root / name).resolve()
    if (
        file.is_relative_to(OUTPUT.resolve().parents[2])
        or hashlib.sha256(file.read_bytes()).hexdigest() != digest
    ):
        raise ValueError("Expected the original Bath file outside the checkout")
    return file


def from_rows(rows):
    labels = tuple(next(rows))
    if labels[:2] != ("Participant", "Trial"):
        raise ValueError("Wrong header")

    def column(t, site, k):
        name = ("Glucose", "Insulin")[k]
        unit = ("mmol", "pmol")[k]
        title = f"OGTT {t} Plasma {name} ({site}) ({unit}/L)"
        if labels.count(title) != 1:
            raise ValueError(title)
        return labels.index(title)

    idx = [[[column(t, site, k) for k in range(2)] for t in TIMES] for site in SITES]
    panel = np.full((10, 2, 2, len(TIMES), 2), np.nan)
    seen = set()
    for row in rows:
        if all(x is None for x in row):
            continue
        person, visit = row[:2]
        if person not in range(1, 11) or visit not in VISITS or (person, visit) in seen:
            raise ValueError("Unknown or repeated visit")
        seen.add((person, visit))
        panel[int(person) - 1, VISITS.index(visit)] = np.asarray(row, object)[
            idx
        ].astype(float)
    if len(seen) != 20 or not np.isfinite(panel).all() or np.min(panel) <= 0:
        raise ValueError("Incomplete paired study")
    filled = panel[FILLED - 1, 1]
    if not np.array_equal(filled[:, 3], filled[:, 4]):
        raise ValueError("Last observation carry-forward changed")
    return panel * np.array([18.0156, 1 / 6])


def read(root):
    import openpyxl

    checked(root, "README_FILE_FOR_ARCHIVE.docx", GUIDE)
    path = checked(root, "Final_Data.xlsx", BOOK)
    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        return from_rows(iter(book["Sheet2"].values))
    finally:
        book.close()


def predict(known, models, fits):
    """Divide by visit/site only after forecasting the flat batch."""
    if known.ndim != 5 or known.shape[1:] != (2, 2, 3, 2):
        raise ValueError("Provide both visits and sites through minute 60 only")
    prefix = known.reshape(-1, 3, 2)
    vectors = {key: h.d.predict(key, coef, prefix) for key, coef in fits.items()}
    vectors.update(
        {key: models[key].predict(prefix)[0][:, -1, 0] for key in h.d.f.m.METHODS}
    )
    vectors.update(
        last=prefix[:, 2, 0],
        fasting=prefix[:, 0, 0],
        midpoint=prefix[:, [0, 2], 0].mean(1),
    )
    return {key: value.reshape(known.shape[:3]) for key, value in vectors.items()}


def compare(y, v, base):
    result = h.s.compare(y, v, base)
    result["reference_mae"] = result.pop("last")
    result["reference_bias"] = result.pop("last_bias")
    return result


def primary(y, proposals):
    c = compare(y, proposals["late"], proposals["none"])
    n = int(c["better"] + c["worse"])
    k = int(min(c["better"], c["worse"]))
    c["sign_p"] = min(1.0, 2 * sum(math.comb(n, j) for j in range(k + 1)) / (2**n))
    return c


def location(values):
    if not np.isfinite(values).all() or values.ndim != 1 or len(values) < 5:
        raise ValueError("Expected finite person measurements")
    rng = np.random.default_rng(h.s.SEED)
    v = values[rng.integers(len(values), size=(h.s.TRIALS, len(values)))].mean(1)
    return {
        "mean": values.mean(),
        "interval": np.quantile(v, [0.025, 0.975]),
        "mean_abs": np.abs(values).mean(),
    }


def gap(y, forecast, last):
    use = (forecast != 0) & (y != 0)
    return {
        "measured": location(y),
        "predicted": location(forecast),
        "last": location(last),
        "vs_zero": compare(y, forecast, np.zeros_like(y)),
        "vs_last": compare(y, forecast, last),
        "agree": (np.sign(y[use]) == np.sign(forecast[use])).sum(),
        "directions": use.sum(),
    }


def scores(truth, values, width):
    out = {}
    for name, v in values.items():
        key = "none" if name in h.d.KEYS else "last"
        result = compare(truth, v, values[key])
        if name == "full":
            result["contained"] = (np.abs(truth - v) <= width).sum()
            result["width"] = (v + width - np.maximum(0, v - width)).mean()
        out[name] = {"reference": key, **result}
    return {"measured": location(truth), "results": out}


def switch(known, truth, pred, last, model):
    """All arguments here refer to one visit, with site ordered V then A."""
    if known.shape != (len(truth), 2, 3, 2):
        raise ValueError("Both sites through minute 60 are required")
    v, a = known[:, 0], known[:, 1]
    _, coeff = h.affine(model)
    enc = h.d.f.m.encode
    terms = 40 * (enc(a) - enc(v)) * coeff[:, :, 0]
    change = pred[:, 1] - pred[:, 0]
    flat = known.reshape(-1, 3, 2)
    impl, raw = model.predict(flat)
    observed = impl[:, -1, 0].reshape(len(truth), 2)
    floor = (raw < 0).reshape(len(truth), -1).any(1)
    residual = change - terms.sum((1, 2))
    if (
        not np.allclose(observed, pred, atol=1e-9, rtol=0)
        or (np.abs(residual[~floor]) > 1e-9).any()
    ):
        raise ArithmeticError("Failed affine site decomposition")
    swaps = {}
    for label, mask in (("glucose", [True, False]), ("insulin", [False, True])):
        hybrid = np.where(mask, a, v)
        alt = model.predict(hybrid)[0][:, -1, 0]
        swaps[label] = {
            "toward_A": location(alt - pred[:, 0]),
            "vs_V": compare(truth[:, 0], alt, pred[:, 0]),
        }
    return {
        "difference": gap(truth[:, 1] - truth[:, 0], change, last[:, 1] - last[:, 0]),
        "A_to_V": compare(truth[:, 0], pred[:, 1], pred[:, 0]),
        "V_to_A": compare(truth[:, 1], pred[:, 0], pred[:, 1]),
        "terms": [[location(col) for col in t.T] for t in terms.transpose(1, 0, 2)],
        "floor_pairs": floor.sum(),
        "remainder": location(residual),
        "swaps": swaps,
    }


def contrasts(y, pred, last, mask):
    dy, dp, dl = (a[mask, 1] - a[mask, 0] for a in (y, pred, last))
    out = {name: gap(dy[:, i], dp[:, i], dl[:, i]) for i, name in enumerate(SITES)}
    out["interaction"] = gap(*(a[:, 1] - a[:, 0] for a in (dy, dp, dl)))
    return out


def study(panel):
    if (
        panel.shape != (10, 2, 2, 5, 2)
        or not np.isfinite(panel).all()
        or panel.min() <= 0
    ):
        raise ValueError("Expected 10 men, two visits, two sites and five paired draws")
    record, models = h.s.frozen()
    fits = h.direct_fits()
    width = record["main"]["full"]["half_width"][2][-1][0]
    known = panel[:, :, :, :3].copy()
    outcome = panel[:, :, :, 4, 0]
    forecasts = predict(known, models, fits)
    full, last = forecasts["full"], forecasts["last"]
    alt = predict(known * [1, 6 / 6.945], models, fits)

    def main(predictions):
        return primary(
            outcome[:, 0, 0], {k: v[:, 0, 0] for k, v in predictions.items()}
        )

    by_visit = {}
    for label, visit, mask in (
        ("rest", 0, slice(None)),
        ("exercise", 1, COMPLETE),
        ("exercise_filled", 1, slice(None)),
    ):
        y = outcome[mask, visit]
        section = {}
        for j, key in enumerate(SITES):
            section[key] = scores(
                y[:, j], {k: v[mask, visit, j] for k, v in forecasts.items()}, width
            )
        section["switch"] = switch(
            known[mask, visit], y, full[mask, visit], last[mask, visit], models["full"]
        )
        by_visit[label] = section
    return h.s.formatter.clean(
        {
            "plan": PLAN,
            "source": SOURCE,
            "book": BOOK,
            "guide": GUIDE,
            "transition": h.s.FREEZE,
            "fits": h.FREEZE,
            "times": TIMES,
            "seed": h.s.SEED,
            "resamples": h.s.TRIALS,
            "primary": main(forecasts),
            "divisor_6_945": main(alt),
            "visits": by_visit,
            "paired": contrasts(outcome, full, last, COMPLETE),
            "paired_filled": contrasts(outcome, full, last, slice(None)),
        }
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    opts = parser.parse_args()
    result = study(read(opts.folder))
    if opts.check:
        if result != json.loads(OUTPUT.read_bytes()):
            raise SystemExit("Sampling site results changed")
    else:
        OUTPUT.write_text(h.s.formatter.format_json(result) + "\n")
    print(json.dumps(result["primary"]))


if __name__ == "__main__":
    main()
