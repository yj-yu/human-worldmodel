"""Baseline-only, aggregate audit for the public SAFE-PAK workbook.

Aamir, Mendeley Data v1, doi:10.17632/9g3bvkyjzw.1, CC BY 4.0.
Read the pinned workbook outside the checkout. Never export a row, a
participant-level forecast, a submission form or a free-text field.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile, is_zipfile

import numpy as np

from human_worldmodel.trials import response

SHA = "d09aae18e568bddaba00b2aa3e76fe3edb8c3afb3256a0bf2d440a8985cb51da"
DOI = "10.17632/9g3bvkyjzw.1"
SIZE = 812032
ROWS = 244
ROOT = Path(__file__).resolve().parents[2]
LOCK = Path(__file__).with_name("cohort_safepak_lock.json")
BASELINE = {
    0: "Gender",
    2: "Age",
    6: "BMI_V1",
    20: "HbA1c",
    31: "eGFR",
    35: "Eligible",
    36: "Enrolled",
    37: "TreatmentGroup",
    43: "Smoking_Status",
    44: "Duration_DM",
    69: "FBS_V1",
    83: "Biguanides",
    84: "Sulphonylurea",
    85: "DDP4",
    86: "Insulin",
}
ARMS = ("Group B (Usual Care)", "Group A (Empagliflozin)")
TOBACCO = ("Never", "Ex-Smoker", "Smoker")
WEEKS = (12, 24)


def verified(path: Path) -> bytes:
    """Accept either published format. Read only the digest-pinned member."""
    path = path.resolve(strict=True)
    if path.is_relative_to(ROOT):
        raise ValueError("Keep the source and its archive outside this repository")
    if not path.is_file() or path.stat().st_size > 3_000_000:
        raise ValueError("Unexpected SAFE-PAK file")
    if is_zipfile(path):
        with ZipFile(path) as archive:
            candidates = [
                x
                for x in archive.infolist()
                if x.file_size == SIZE and x.filename.lower().endswith(".xls")
            ]
            if len(candidates) != 1:
                raise ValueError("Expected one SAFE-PAK workbook")
            content = archive.read(candidates[0])
    else:
        content = path.read_bytes()
    if len(content) != SIZE or hashlib.sha256(content).hexdigest() != SHA:
        raise ValueError("Use the pinned SAFE-PAK v1 workbook")
    return content


def workbook(path: Path):
    import xlrd

    book = xlrd.open_workbook(file_contents=verified(path))
    if book.nsheets != 1:
        raise ValueError("Unexpected workbook")
    tab = book.sheet_by_index(0)
    if (tab.nrows, tab.ncols) != (ROWS + 1, 240):
        raise ValueError("Unexpected sheet size")
    return tab


def column(tab, idx, name):
    if tab.cell_value(0, idx) != name:
        raise ValueError(f"Unexpected heading for {name}")
    return tab.col_values(idx, 1)


def baseline(tab):
    """Only a whitelist of V1 and assignment fields is accessed here."""
    cols = {name: column(tab, k, name) for k, name in BASELINE.items()}

    def numeric(name):
        v = np.asarray(cols[name])
        if v.dtype.kind not in "ifu" or not np.isfinite(v).all():
            raise ValueError(f"Non-numeric baseline {name}")
        return v.astype(float)

    def code(name, choices=("No", "Yes")):
        v = np.asarray(cols[name])
        if not np.all(np.isin(v, choices)):
            raise ValueError(f"Unknown code for {name}")
        return np.array([choices.index(t) for t in v], dtype=int)

    if not (code("Eligible").all() and code("Enrolled").all()):
        raise ValueError("Unexpected eligibility or enrollment")
    return {
        "age": numeric("Age"),
        "female": code("Gender", ("Male", "Female")).astype(bool),
        "a1c": numeric("HbA1c"),
        "fpg": numeric("FBS_V1"),
        "bmi": numeric("BMI_V1"),
        "duration": numeric("Duration_DM"),
        "egfr": numeric("eGFR"),
        "active": code("TreatmentGroup", ARMS).astype(bool),
        "smoking": code("Smoking_Status", TOBACCO),
        "biguanide": code("Biguanides").astype(bool),
        "su": code("Sulphonylurea").astype(bool),
        "dpp4": code("DDP4").astype(bool),
        "insulin": code("Insulin").astype(bool),
    }


def unsupported(x):
    reasons = {}
    for k, (lo, hi) in response.LIMITS.items():
        reasons[k] = (x[k] < lo) | (x[k] > hi)
    reasons["age_at_diagnosis"] = x["age"] - x["duration"] < 20
    reasons["noninteger_age"] = np.mod(x["age"], 1) != 0
    return reasons


def supported(x):
    return ~np.logical_or.reduce(list(unsupported(x).values()))


def subset(x, mask):
    return {k: v[mask] for k, v in x.items()}


def strata(x):
    """True group minus False group for each predeclared split."""
    return {
        "female": x["female"],
        "age_ge55": x["age"] >= 55,
        "a1c_ge8": x["a1c"] >= 8,
        "fpg_ge140": x["fpg"] >= 140,
        "bmi_ge30": x["bmi"] >= 30,
        "egfr_lt90": x["egfr"] < 90,
    }


def increments(x, *, measured=False, background=True):
    """Two daily regimens simulated on every supported profile. No labels."""
    if not supported(x).all():
        raise ValueError("Unsupported predictor in SAFE-PAK forecast")
    n = len(x["age"])
    met = x["biguanide"]
    bg = (
        np.where(met, 1 + x["su"].astype(int), 0)
        if background
        else np.zeros(n, dtype=int)
    )
    amounts = (10, 25)
    results = {w: {mg: np.full((n, 2), np.nan) for mg in amounts} for w in WEEKS}
    for b in (0, 1, 2):
        for j, smoking in enumerate(response.SMOKING):
            mask = (bg == b) & (x["smoking"] == j)
            if not np.any(mask):
                continue
            q = {k: x[k][mask] for k in (*response.LIMITS, "female")}
            p = response.parameters(
                q,
                background=response.BACKGROUNDS[b],
                smoking=smoking,
                variable=False,
                measured=measured,
            )
            for w in WEEKS:
                for mg in amounts:
                    y = response.response(p, mg, w)
                    results[w][mg][mask] = np.column_stack(
                        [y["delta_a1c"], y["delta_fpg"]]
                    )
    for row in results.values():
        row["mix"] = (row[10] + row[25]) / 2
        if not np.all(np.isfinite(row["mix"])):
            raise ValueError("Incomplete simulated contrasts")
    return results


def variants(x):
    main = increments(x)
    return {
        "equal": {w: main[w]["mix"] for w in WEEKS},
        "ten": {w: main[w][10] for w in WEEKS},
        "twenty_five": {w: main[w][25] for w in WEEKS},
        "measured": {w: p["mix"] for w, p in increments(x, measured=True).items()},
        "no_background": {
            w: p["mix"] for w, p in increments(x, background=False).items()
        },
    }


def splits(x, tau):
    return {"larger_model_effect": tau < np.median(tau), **strata(x)}


def rounded(v):
    return round(float(v), 7)


def describe(x):
    res = {}
    for arm, label in [(False, "usual"), (True, "active")]:
        flag = x["active"] == arm
        res[label] = {
            "n": int(flag.sum()),
            "counts": {
                k: int(x[k][flag].sum())
                for k in ("female", "biguanide", "su", "dpp4", "insulin")
            },
            "means": {k: rounded(x[k][flag].mean()) for k in response.LIMITS},
        }
    return res


def lock(x):
    mask = supported(x)
    q = subset(x, mask)
    f = variants(q)
    default = f["equal"][24][:, 0]

    def summary(d):
        return {
            "a1c": rounded(d[:, 0].mean()),
            "fpg": rounded(d[:, 1].mean()),
            "sd_a1c": rounded(d[:, 0].std(ddof=1)),
        }

    cut = {}
    for k, sel in splits(q, default).items():
        if min(sel.sum(), (~sel).sum()) < 30:
            continue
        cut[k] = {
            "n": int(sel.sum()),
            "yes": rounded(default[sel].mean()),
            "no": rounded(default[~sel].mean()),
            "gradient": rounded(default[sel].mean() - default[~sel].mean()),
        }
    return {
        "doi": DOI,
        "sha256": SHA,
        "scope": "Enrollment and baseline only. Simulated increments. No outcomes.",
        "n": len(mask),
        "baseline": describe(x),
        "excluded": {k: int(z.sum()) for k, z in unsupported(x).items()},
        "supported": int(mask.sum()),
        "analysis": describe(q),
        "predictions": {
            k: {str(w): summary(arr) for w, arr in v.items()} for k, v in f.items()
        },
        "splits": cut,
    }


def verify_lock(x):
    if lock(x) != json.loads(LOCK.read_bytes()):
        raise ValueError("Frozen baseline forecasts changed")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    x = baseline(workbook(args.source))
    doc = lock(x)
    if args.write:
        LOCK.write_text(
            json.dumps(doc, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
        )
    else:
        verify_lock(x)
    print(doc["baseline"], doc["analysis"], doc["predictions"], doc["splits"], sep="\n")


if __name__ == "__main__":
    main()
