"""SUPPORT2 programmatic split for the paired clinical forecasting study.

Use the unmodified UCI data.csv locally. Only aggregate quantities and
checksums are written. Running 'score' must reconstruct the masked lock
before the script can evaluate held outcomes. No external requests.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import sys
import warnings
from pathlib import Path

import numpy as np
import sklearn
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.exceptions import ConvergenceWarning
from sklearn.linear_model import LogisticRegression

warnings.simplefilter("error", ConvergenceWarning)
ROOT = Path(__file__).resolve().parent
PROOF = ROOT / "proofs"
FILE = PROOF / "support-lock.json"
VITALS = "meanbp wblc hrt resp temp pafi alb bili crea sod ph glucose bun urine".split()
OTHER = "num.co diabetes dementia hday scoma".split()
CATEGORIES = "dzgroup ca".split()
CHECKS = ["meanbp", "wblc", "hrt", "resp", "pafi", "alb", "crea", "sod"]


def sha(b):
    return hashlib.sha256(b).hexdigest()


def fingerprint(path):
    return sha(Path(path).read_bytes())


def pretty(data):
    return json.dumps(data, sort_keys=True, allow_nan=False, indent=2) + "\n"


def freeze(path, data):
    text = pretty(data)
    if path.is_file():
        if text != path.read_text():
            raise ValueError(f"Mismatch in {path.name}")
    else:
        with path.open("x") as out:
            out.write(text)


def num(r, key):
    s = r[key].strip()
    return np.nan if s.lower() in ("na", "nan", "", "null", "?") else float(s)


def endpoint(row):
    t = num(row, "d.time")
    status = num(row, "death")
    if t >= 180 and (t > 180 or status in (0, 1)):
        return float(t == 180 and status == 1)
    if status == 1 and t <= 180:
        return 1.0
    return np.nan


def read(path, *, unlock=False):
    if fingerprint(path) != (PROOF / "data.sha256").read_text().strip():
        raise ValueError("Use unmodified UCI 880 data.csv")
    if (
        fingerprint(PROOF / "support-plan.md")
        != (PROOF / "plan.sha256").read_text().split()[0]
    ):
        raise ValueError("Plan changed")
    counts = {"loaded": 0, "not_at_landmark": 0, "no_age_or_sex": 0}
    keep = []
    identifiers = set()
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for r in csv.DictReader(stream):
            counts["loaded"] += 1
            i = int(r["id"])
            if i in identifiers:
                raise ValueError("Duplicate key")
            identifiers.add(i)
            key = hashlib.sha256(f"hwm-support-v1/{i}".encode("ascii")).digest()
            test = int.from_bytes(key[:4], "big") % 3 == 0
            if not (num(r, "slos") > 3 and num(r, "d.time") > 3):
                counts["not_at_landmark"] += 1
                continue
            sex = r["sex"].strip().lower()
            age = num(r, "age")
            if not np.isfinite(age) or sex not in ("female", "male"):
                counts["no_age_or_sex"] += 1
                continue
            # In the first pass, only the day-three eligibility test above
            # sees d.time on test rows. No held death indicator enters.
            y = endpoint(r) if (not test or unlock) else np.nan
            z = {k: num(r, k) for k in VITALS + OTHER}
            z.update({k: r[k].strip() or "missing" for k in CATEGORIES})
            keep.append(
                dict(
                    key=key.hex(),
                    test=test,
                    age=age,
                    female=float(sex == "female"),
                    y=y,
                    **z,
                )
            )
    if counts["loaded"] != 9105:
        raise ValueError("Unexpected dataset")
    arrays = {k: np.array([i[k] for i in keep]) for k in keep[0]}
    return counts, arrays


def features(x, tr):
    """Order of the first 4 columns permits a recipient's prefix to be retained."""

    def standard(v):
        scale = v[tr].std()
        return (v - v[tr].mean()) / (scale if scale > 1e-9 else 1.0)

    def continuous(k):
        v = x[k]
        lo, med, hi = np.nanpercentile(v[tr], [1, 50, 99])
        t = standard(np.clip(np.where(np.isfinite(v), v, med), lo, hi))
        return t, ~np.isfinite(v)

    age, _ = continuous("age")
    f = x["female"]
    a = [age, standard(age**2), f, age * f]
    for k in CATEGORIES:
        a.extend(x[k] == level for level in np.unique(x[k][tr])[1:])
    for k in OTHER + VITALS:
        z, miss = continuous(k)
        a.extend([z, miss])
        if k in VITALS:
            a.append(standard(z**2))
    result = np.column_stack(a)
    if not np.isfinite(result).all():
        raise ValueError("Nonfinite model input")
    return result


def train(z, y):
    m = lambda: LogisticRegression(C=0.25, max_iter=2000, solver="lbfgs", tol=1e-9)
    tree = HistGradientBoostingClassifier(
        learning_rate=0.06,
        max_iter=100,
        max_leaf_nodes=15,
        min_samples_leaf=40,
        l2_regularization=2,
        early_stopping=False,
        random_state=1389,
    )
    return m().fit(z[:, :4], y), {"ridge": m().fit(z, y), "tree": tree.fit(z, y)}


def positions(x, tr, te, extra):
    refs = {}
    for k in np.flatnonzero(tr):
        group = (x["female"][k], x["dzgroup"][k] if extra else "")
        refs.setdefault(group, []).append(k)
    for k, v in refs.items():
        a = np.array(v)
        refs[k] = a[np.argsort(x["key"][a])]
    for i in np.flatnonzero(te):
        group = (x["female"][i], x["dzgroup"][i] if extra else "")
        a = refs.get(group, np.array([], int))
        if len(a) < (30 if extra else 128):
            if not extra:
                raise ValueError("Insufficient reference records")
            yield None
        else:
            yield a[np.argsort(abs(x["age"][a] - x["age"][i]), kind="stable")[:128]]


def bank(z, x, tr, te, models, extra):
    donors = list(positions(x, tr, te, extra))
    sizes = np.array([0 if d is None else len(d) for d in donors])
    take = np.flatnonzero(te)
    valid = sizes > 0
    index = np.zeros((len(sizes), 128), dtype=int)
    mask = np.arange(128)[None, :] < sizes[:, None]
    for row, d in enumerate(donors):
        if d is not None:
            index[row, : len(d)] = d
    refs = index[mask]
    if not tr[refs].all() or np.intersect1d(take, refs).size:
        raise ValueError("Invalid donor set")
    recipient = np.repeat(take, sizes)
    zfull = z[refs].copy()
    zfull[:, :4] = z[recipient, :4]
    if not np.all(x["female"][recipient] == x["female"][refs]):
        raise ValueError("Conditioning mismatch")
    if extra and not np.all(x["dzgroup"][recipient] == x["dzgroup"][refs]):
        raise ValueError("Disease mismatch")
    gaps = abs(x["age"][refs] - x["age"][recipient])
    predictions = {}
    for name, model in models.items():
        a = np.zeros(mask.shape)
        a[mask] = model.predict_proba(zfull)[:, 1]
        predictions[name] = a
    info = {
        "eligible": int(valid.sum()),
        "excluded": int((~valid).sum()),
        "smallest_bank": int(np.min(sizes[valid])),
        "gap_mean_years": float(gaps.mean()),
        "gap_p95_years": float(np.percentile(gaps, 95)),
    }
    return predictions, mask, index, info


def hash_array(a):
    return sha(np.asarray(a).round(8).astype("<f8").tobytes())


def prepare(path):
    flow, x = read(path)
    te = x["test"]
    known = np.isfinite(x["y"])
    if np.any(known & te):
        raise ValueError("Labels must be masked")
    tr = (~te) & known
    y = x["y"][tr]
    flow.update(
        training=int(tr.sum()),
        training_censored=int((~te & ~known).sum()),
        test_landmark=int(te.sum()),
    )
    z = features(x, tr)
    demo, models = train(z[tr], y)
    scores = {
        "constant": np.full(te.sum(), y.mean()),
        "demo": demo.predict_proba(z[te, :4])[:, 1],
    }
    scores.update({k: m.predict_proba(z[te])[:, 1] for k, m in models.items()})
    rows = {}
    stamps = {k: hash_array(a) for k, a in scores.items()}
    meta = {}
    for key, extra in (("age_sex", False), ("age_sex_disease", True)):
        b, mask, ind, info = bank(z, x, tr, te, models, extra)
        rows[key] = (b, mask, ind)
        meta[key] = info
        stamps[key + "_mask"] = hash_array(mask.astype(int))
        for name, value in b.items():
            stamps[key + "_" + name] = hash_array(value)
    lock = {
        "analysis": fingerprint(__file__),
        "plan": fingerprint(PROOF / "support-plan.md"),
        "source_digest": fingerprint(path),
        "flow": flow,
        "banks": meta,
        "n_features": z.shape[1],
        "digests": stamps,
        "test_means": {k: round(float(v.mean()), 9) for k, v in scores.items()},
        "python": list(sys.version_info[:3]),
        "numpy": np.__version__,
        "sklearn": sklearn.__version__,
    }
    return lock, x, scores, rows


def recover(path):
    lock, x, scores, rows = prepare(path)
    if pretty(lock) != FILE.read_text():
        raise ValueError("Mismatch with sealed forecasts")
    _, observed = read(path, unlock=True)
    if not all(
        np.array_equal(x[k], observed[k], equal_nan=True)
        if x[k].dtype.kind == "f"
        else np.array_equal(x[k], observed[k])
        for k in x
        if k != "y"
    ):
        raise ValueError("Baseline differs across passes")
    return lock, x, scores, rows, observed["y"][x["test"]]


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("csv", type=Path)
    args = p.parse_args()
    snapshot, *_ = prepare(args.csv)
    freeze(FILE, snapshot)
    print(snapshot["flow"], snapshot["banks"], fingerprint(FILE))
