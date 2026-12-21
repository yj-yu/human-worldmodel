"""Second implementation of the paired-challenge comparison.

Reads the source workbook again and works with centered, scaled regression
on levels. Does not import the moment model, score code or their data loader.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
EXPECTED = "ea8f046cfb14ad9ed84ca77de79b339fe4a63f1faabeb66ddbd4b430485b1797"


def read(root):
    from openpyxl import load_workbook

    path = (root / "SUGAR incretin metadata.xlsx").resolve()
    if (
        HERE.parents[1] in path.parents
        or sha256(path.read_bytes()).hexdigest() != EXPECTED
    ):
        raise ValueError("Expected the external v1 SUGAR workbook")
    book = load_workbook(path, read_only=True, data_only=True)
    try:
        columns = list(book.active.values)[1:]
    finally:
        book.close()
    header = columns[0]

    def series(keys):
        where = [header.index(key) for key in keys]
        if any(header.count(key) != 1 for key in keys):
            raise ValueError("Multiple labels")
        return np.array(
            [
                [np.nan if row[i] == "NA" else row[i] for i in where]
                for row in columns[1:]
            ],
            float,
        )

    ids = series(["patient"])
    assert len(np.unique(ids)) == len(ids) == 99
    times = [2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 20, 22, 24, 27, 30]
    joined = []
    for name in ["g", "i"]:
        matrix = series(
            ["o" + name + "." + str(t) for t in range(0, 121, 30)]
            + [name + ".." + k for k in ["10", "5", "1"]]
            + [name + "." + str(t) for t in times]
        )
        if name == "i":
            matrix = np.log1p(matrix)
        oral = matrix[:, :5]
        base = matrix[:, 5:8].mean(1)
        # Midpoint quadrature in every one-minute interval exactly integrates
        # the piecewise linear curve on this integer sampling grid.
        part = (
            np.stack(
                [np.interp(np.arange(2.5, 30), times, row) for row in matrix[:, 8:]]
            )
            - base[:, None]
        )
        joined.append(
            np.column_stack(
                (
                    oral[:, 0],
                    base,
                    part[:, :8].mean(1),
                    part[:, 8:].mean(1),
                    oral[:, 1:] - oral[:, :1],
                )
            )
        )
    both = np.stack(joined, axis=2).reshape(99, 16)
    clean = both[np.isfinite(both).all(1)]
    if clean.shape != (95, 16):
        raise ValueError("Check eligible visits")
    return clean


def predict(data, counts, width):
    """Solve two ridge systems by standardization, not conditional moments."""
    x = data[:, :width]
    y = data[:, 8:]
    if counts.ndim != 1 or len(counts) != len(x):
        raise ValueError("Weights")
    w = counts[None, :] * (~np.eye(len(x), dtype=bool))
    w = w / w.sum(1, keepdims=True)
    a = w @ x
    b = w @ y
    u = x[None] - a[:, None]
    v = y[None] - b[:, None]
    std = np.sqrt((w[..., None] * u**2).sum(1))
    z = u / std[:, None]
    left = (w[..., None] * z).transpose(0, 2, 1)
    gram = left @ z + np.eye(width) * 0.2
    beta = np.linalg.solve(gram, left @ v)
    est = b + (((x - a) / std)[:, :, None] * beta).sum(1)
    raw = est.reshape(-1, 4, 2) + data[:, None, :2]
    raw[:, :, 1] = np.expm1(raw[:, :, 1])
    return raw


def audit_updates(data, ref):
    """Build 16 designs from scratch and check the held-out 60–120 min errors."""
    group = ref["views"]
    n = len(data)
    all_indices = np.arange(n)
    y = data[:, [10, 12, 14]]
    hist = {
        "oral": [0, 1],
        "fasting": [0, 1, 2, 3],
        "prior": list(range(8)),
        "iv_insulin": [0, 1, 2, 3, 5, 7],
    }
    delta = {}
    for key, extra in [
        ("none", []),
        ("glucose", [8]),
        ("insulin", [9]),
        ("both", [8, 9]),
    ]:
        scores = {}
        for method, cols in hist.items():
            pred = []
            panel = data[:, cols + extra]
            for i in all_indices:
                keep = all_indices != i
                x = panel[keep]
                center = x.mean(axis=0)
                spread = x.std(axis=0)
                matrix = (x - center) / spread
                rhs = y[keep]
                d = matrix.shape[-1]
                augmented = np.vstack((matrix, np.eye(d) * np.sqrt(0.2 * len(matrix))))
                targets = np.vstack((rhs - rhs.mean(axis=0), np.zeros((d, 3))))
                coef = np.linalg.lstsq(augmented, targets, rcond=None)[0]
                pred.append(rhs.mean(axis=0) + ((panel[i] - center) / spread) @ coef)
            scores[method] = np.abs(np.asarray(pred) - y).mean(axis=1)
            np.testing.assert_allclose(
                scores[method].mean(), group[key][method]["mean"], atol=1e-7, rtol=0
            )
        delta[key] = scores["prior"] - scores["fasting"]
        np.testing.assert_allclose(
            delta[key].mean(), group[key]["prior_delta"]["mean"], atol=1e-7, rtol=0
        )
        if extra:
            diff = delta[key] - delta["none"]
            rec = group[key]["prior_T"]
            np.testing.assert_allclose(diff.mean(), rec["mean"], atol=1e-7, rtol=0)
            if int((diff > 0).sum()) != rec["positive"]:
                raise ValueError("Direction changed")
    print(
        "Same future draws, interaction", float((delta["both"] - delta["none"]).mean())
    )


def audit(root, check_draws=True):
    ref = json.loads((HERE / "prior_results.json").read_text())
    fit = json.loads((HERE / "prior_fit.json").read_text())
    data = read(root)
    np.testing.assert_allclose(data.mean(0), fit["mean"], atol=1e-11, rtol=0)
    np.testing.assert_allclose(
        np.cov(data, rowvar=False, bias=True), fit["cov"], atol=1e-9, rtol=0
    )
    truth = data[:, 8:].reshape(-1, 4, 2) + data[:, None, :2]
    truth[..., 1] = np.expm1(truth[..., 1])
    count = len(data)
    forecasts = [predict(data, np.ones(count), j) for j in [4, 8]]
    errors = [np.abs(x - truth) for x in forecasts]
    for code, err in zip(("fasting", "prior"), errors, strict=True):
        target = ref["by_cut"]["0"]["errors"][code]
        np.testing.assert_allclose(err.mean(0), target["per_draw"], atol=1e-7, rtol=0)
    paired = (errors[1] - errors[0]).mean(1)[:, 0]
    main = ref["primary"]
    np.testing.assert_allclose(paired.mean(), main["change"], atol=1e-7, rtol=0)
    assert int(np.sum(paired < 0)) == main["improving"]
    print(
        len(data),
        "eligible. Independent absolute error contrast",
        float(paired.mean()),
        flush=True,
    )
    audit_updates(data, json.loads((HERE / "prior_update_results.json").read_text()))
    if check_draws:
        rng = np.random.default_rng(122123)
        draws = []
        for _ in range(5000):
            counts = np.bincount(
                rng.choice(count, count, replace=True), minlength=count
            )
            base, full = [
                np.abs(predict(data, counts, j)[:, :, 0] - truth[:, :, 0]).mean(1)
                for j in (4, 8)
            ]
            draws.append(np.average(full - base, weights=counts))
        bounds = np.percentile(draws, [2.5, 97.5])
        np.testing.assert_allclose(bounds, main["refit95"], atol=1e-7, rtol=0)
        print("Refit percentiles", bounds.tolist())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("--skip-draws", action="store_true")
    args = parser.parse_args()
    audit(args.root, not args.skip_draws)
