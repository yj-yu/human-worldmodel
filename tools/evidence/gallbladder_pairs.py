"""Control-only individual fits on the pinned, local Ankara paired scans."""

from __future__ import annotations

import hashlib
from io import BytesIO
from zipfile import ZipFile

import numpy as np

DIGESTS = {
    "GBdata v2.xlsx": "154f03b406b32c644bcf12576361cae042137b78e865b0aae1dd7deef1848b77",
    "GBdata.xlsx": "c9a66657bcd2f8aaa30b5463ffb7072b27a1f47abe758e1e95e37b37e2f51fa9",
}
COLS = (
    "group",
    "FastingGBvolume",
    "age",
    "BMI",
    "sex",
    "FBG",
    "PostprandialGBvolume",
    "GBejectionfracPct",
)
METHODS = ("typical", "fraction", "linear", "ridge", "noSex", "mri")
FAT = 10.48


def read(path):
    import openpyxl

    books = {}
    with ZipFile(path) as z:
        for file, sha in DIGESTS.items():
            names = [a for a in z.infolist() if a.filename.rsplit("/", 1)[-1] == file]
            if len(names) != 1 or names[0].file_size > 1000000:
                raise ValueError("Unexpected workbook members")
            payload = z.read(names[0])
            if hashlib.sha256(payload).hexdigest() != sha:
                raise ValueError("Unverified workbook")
            wb = openpyxl.load_workbook(
                BytesIO(payload), read_only=True, data_only=True
            )
            try:
                rows = [
                    row
                    for row in wb.worksheets[0].values
                    if any(v is not None for v in row)
                ]
                header = tuple("sex" if c == "gender" else c for c in rows[0])
                if header[0] != "ID" or len(set(header)) != len(header):
                    raise ValueError("Unexpected workbook schema")
                books[file] = (header, rows[1:])
            finally:
                wb.close()
    (header, rows), other = books.values()
    if (header, rows) != other:
        raise ValueError("Workbook disagreement")
    if any(r[0] is None for r in rows) or len({r[0] for r in rows}) != len(rows):
        raise ValueError("Missing or duplicate participant key")
    a = np.array([[row[header.index(c)] for c in COLS] for row in rows], float)
    if (
        not np.isfinite(a).all()
        or np.any(a[:, [1, 6]] <= 0)
        or not np.isin(a[:, [0, 4]], [0, 1]).all()
    ):
        raise ValueError("Revisit missing or out-of-definition entries")
    a[:, [1, 6]] /= 1000  # mm^3 to mL, confirmed against the article.
    err = np.abs(a[:, 7] - 100 * (1.0 - a[:, 6] / a[:, 1]))
    if np.max(err) > 1e-8:
        raise ValueError("Fraction not reproduced")
    return (a[a[:, 0] == 0, 1:7], a[a[:, 0] == 1, 1:7]), {
        "n": len(a),
        "matched": True,
        "completePairs": len(a),
        "fractionMismatch": int(np.sum(err > 1.0e-8)),
    }


def valid(x, d):
    x = np.asarray(x, float)
    if (
        x.ndim != 2
        or len(x) == 0
        or x.shape[1] != d
        or not np.isfinite(x).all()
        or np.any(x[:, 0] <= 0)
    ):
        raise ValueError("Expected finite rows with a positive fasting volume")
    if d == 6 and np.any(x[:, 5] <= 0):
        raise ValueError("Expected positive outcome")
    return x


def predict(train, features, mri_fraction):
    """Predict held-out 45-minute volume in mL. No outcome/group in features."""
    train = valid(train, 6)
    test = valid(features, 5)
    x, v = train[:, :5], train[:, 5]

    def line(idx, penalty):
        cols = x[:, idx]
        mu = cols.mean(0)
        sd = cols.std(0)
        sd = np.where(sd > 1.0e-12, sd, 1.0)
        z = (cols - mu) / sd
        gram = z.T @ z + np.eye(len(idx)) * penalty * len(z)
        beta = np.linalg.pinv(gram, hermitian=True) @ (z.T @ (v - v.mean()))
        return v.mean() + (test[:, idx] - mu) / sd @ beta

    return np.column_stack(
        (
            np.full(len(test), np.median(v)),
            test[:, 0] * np.median(v / x[:, 0]),
            line([0], 0.0),
            line([0, 1, 2, 3, 4], 0.1),
            line([0, 1, 2, 4], 0.1),
            test[:, 0] * mri_fraction,
        )
    )


def loo(train, mri_fraction):
    return np.vstack(
        [
            predict(np.delete(train, i, axis=0), train[i : i + 1, :5], mri_fraction)
            for i in range(len(train))
        ]
    )


def score(data, pred):
    v0, v = data[:, 0:1], data[:, 5:6]
    d = pred - v
    ejection = 100 * (1 - v / v0)
    med = np.percentile(ejection, [10, 25, 50, 75, 90]).tolist()
    return {
        "n": len(data),
        "meanFastMl": v0.mean(),
        "median45Ml": np.median(v),
        "meanDropPct": ejection.mean(),
        "sdDropPct": np.std(ejection, ddof=1),
        "dropPercentiles": med,
        "errors": {
            k: {
                "maeMl": np.abs(d[:, j]).mean(),
                "biasMl": np.mean(d[:, j]),
                "maePp": np.abs(d[:, j] / v0[:, 0]).mean() * 100,
                "outOfBounds": int(((pred[:, j] < 0) | (pred[:, j] > v0[:, 0])).sum()),
            }
            for j, k in enumerate(METHODS)
        },
    }


def evaluate(groups, model, draws=4096):
    control, test = [valid(x, 6) for x in groups]
    fraction = 1 - model.drop(FAT, 45)[0, 0] / 100
    y0 = loo(control, fraction)
    y = predict(control, test[:, :5], fraction)
    err = np.abs(y - test[:, 5:6])
    base = METHODS.index("fraction")
    rng = np.random.default_rng(67035)
    samples = []
    for _ in range(draws):
        a = control[rng.integers(len(control), size=len(control))]
        b = test[rng.integers(len(test), size=len(test))]
        errors = np.abs(predict(a, b[:, :5], fraction) - b[:, 5:6]).mean(axis=0)
        samples.append(errors - errors[base])
    bounds = np.percentile(samples, [2.5, 97.5], axis=0).T
    return {
        "mriDropPct": 100 * (1 - fraction),
        "control": score(control, y0),
        "transfer": score(test, y),
        "replicates": draws,
        "vsFraction": {
            k: {
                "meanMl": float((err[:, j] - err[:, base]).mean()),
                "ciMl": bounds[j].tolist(),
                "improved": int(np.sum(err[:, j] < err[:, base])),
            }
            for j, k in enumerate(METHODS)
            if j != base
        },
    }
