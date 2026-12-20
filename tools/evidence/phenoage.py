"""Reproduce the aggregate Phenotypic Age audit specified in PHENOAGE.md.

Only released survey data and intended, within-cycle links are used.
No records, survey IDs or fitted individual risks are written out.
"""

from __future__ import annotations

import argparse
import json
import math
from hashlib import sha256
from pathlib import Path

from human_worldmodel.biology import compute_phenoage_levine_2018

HASHES = {
    "DEMO_E.xpt": "02b8e97703d04bc99769c751881bece51ac9ba68cf18a2992a45d3bdfb856147",
    "CBC_E.xpt": "e83558b948eaf1b002e029d69731c01c81935ebf85013358d59d2aa95ad38a26",
    "BIOPRO_E.xpt": "6c2cec1e790c09e0319bf5a576a2ab64861d4270679c8113663f83a6b7087ced",
    "GLU_E.xpt": "1b9248c4ef597a900e89e66c302e98bf07ce8978a47a32a7a41d3e31ef188aad",
    "CRP_E.xpt": "5cf3fc87d8c5eb8b8c053e5a8ea183b62dd29b417c4aeaaa53dc4b354ef611ab",
    "DEMO_L.xpt": "ca4374a158b493b8b0163e1388da21d57a18d1b9cecff2aa4e2fa2bec494fe23",
    "CBC_L.xpt": "4405da2a5899dcd11e3ef4dbec0b4d2fca6d736a3efa7a85afee668baa95923f",
    "BIOPRO_L.xpt": "912b345aad6b71d53a3bc299a7f3bb0d5530e9fa5b6e76d2d00103979861a476",
    "GLU_L.xpt": "70f773ab37e3d8485341f32137e280e05b9279e5fe9b6f0362e4052d8fe9a201",
    "HSCRP_L.xpt": "c56098d7c33509087a4645dfdf39936c14213d9123e1e718831a10d5bc4e3a1b",
    "NHANES_2007_2008_MORT_2019_PUBLIC.dat": "75f89bd545a13ba726a7eb56de4d62f6dfc8f0f76d505dc18ced9752d5e2c77d",
}
LMF = "NHANES_2007_2008_MORT_2019_PUBLIC.dat"
HERE = Path(__file__).resolve().parent
OUTPUT = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_age_study.js"
FIELDS = (
    "age_years",
    "albumin_g_l",
    "serum_creatinine_mg_dl",
    "fasting_glucose_mg_dl",
    "hs_crp_mg_l",
    "lymphocyte_pct",
    "mcv_fl",
    "rdw_pct",
    "alp_u_l",
    "wbc_10e9_l",
)
GAMMA = 0.0076927
DURATION = math.expm1(120 * GAMMA) / GAMMA
COEFFICIENTS = (
    0.0804,
    -0.0336,
    0.0095,
    0.1953,
    0.0954,
    -0.0120,
    0.0268,
    0.3306,
    0.00188,
    0.0554,
)
LIMITS = (
    (18, 110),
    (20, 60),
    (25, math.inf),
    (2.5, math.inf),
    (0.005, math.inf),
    (5, 70),
    (60, 125),
    (10, 25),
    (20, 500),
    (1.5, 30),
)


def years(xb: float, liu: bool = False) -> float:
    if liu:
        return 141.50 + (math.log(0.00553 * 1.51714 / GAMMA) + xb) / 0.09165
    return 141.50225 + (math.log(0.00553 * DURATION) + xb) / 0.090165


def age_only(age: float) -> float:
    return -math.expm1(-math.exp(0.090165 * (age - 141.50225)) / 0.00553)


def rescore(row):
    """Compare published coefficients and input clipping on exactly the same measurements."""
    if len(row) != 10 or not all(math.isfinite(v) and v > 0 for v in row):
        raise ValueError("incomplete panel")
    score = compute_phenoage_levine_2018(**dict(zip(FIELDS, row, strict=True)))
    raw = list(row)
    raw[2] *= 88.4017
    raw[3] /= 18.0182
    raw[4] /= 10
    limited = [max(lo, min(hi, v)) for v, (lo, hi) in zip(raw, LIMITS, strict=True)]

    def predictor(x, constant=-19.9067, alp=0.00188):
        a = [*x]
        a[4] = math.log(a[4])
        b = list(COEFFICIENTS)
        b[8] = alp
        return constant + math.fsum(c * v for c, v in zip(b, a, strict=True))

    xb = predictor(limited)
    gap = score.phenoage_years - score.chronological_age
    p = -math.expm1(-math.exp(xb) * DURATION)
    if (
        abs(xb - score.linear_predictor_xb) > 1e-9
        or abs(years(xb) - score.phenoage_years) > 1e-9
        or abs(p - score.mortality_score_10yr) > 1e-9
    ):
        raise ArithmeticError("scorer and independent calculation differ")
    return {
        "age": row[0],
        "score": score.phenoage_years,
        "gap": gap,
        "impl": p,
        "chronological": age_only(row[0]),
        "limited": int(limited != raw),
        "levine": years(predictor(limited, alp=0.0019)) - score.phenoage_years,
        "liu": years(predictor(limited, constant=-19.907), True) - score.phenoage_years,
        "open": years(predictor(raw)) - score.phenoage_years,
    }


def weighted_auc(obs, prob, weights):
    """Weighted concordance. Coalesce ties before crediting half their cross-class mass."""
    from itertools import groupby

    data = sorted(zip(prob, obs, weights, strict=True))
    den0 = den1 = num = 0.0
    for _, rows in groupby(data, key=lambda r: r[0]):
        pos = neg = 0.0
        for x, y, w in rows:
            if not (0 <= x <= 1 and y in (0, 1) and 0 <= w < math.inf):
                raise ValueError("malformed observation")
            if y:
                pos += w
            else:
                neg += w
        num += pos * (den0 + neg / 2)
        den0 += neg
        den1 += pos
    if min(den0, den1) <= 0:
        raise ValueError("need both outcomes")
    return num / (den0 * den1)


def endpoint(status, month, include_last=True):
    """Known binary endpoint or None for unknown/censored records."""
    if status not in (0, 1) or not math.isfinite(month) or month < 0:
        return None
    if status == 1:
        return int(month <= 120 if include_last else month < 120)
    return 0 if month >= (120 if include_last else 119) else None


def pct(x, w, probs=(0.1, 0.5, 0.9)):
    import numpy as np

    order = np.argsort(x)
    c = np.cumsum(np.asarray(w)[order])
    if not len(c) or c[-1] <= 0:
        raise ValueError("missing denominator")
    return [
        round(float(v), 3)
        for v in np.asarray(x)[order][np.searchsorted(c, np.asarray(probs) * c[-1])]
    ]


def open_file(folder, name):
    path = folder / name
    if sha256(path.read_bytes()).hexdigest() != HASHES[name]:
        raise ValueError(f"Unexpected data file {name}")
    return path


def tables(folder, cycle, fasting):
    import pandas as pd

    def read(file, *columns):
        path = open_file(folder, f"{file}_{cycle}.xpt")
        table = pd.read_sas(path, format="xport").set_index("SEQN")[list(columns)]
        if not table.index.is_unique:
            raise ValueError("non-unique survey key")
        return table.mask(table.abs() < 1e-65, 0.0)

    old = cycle == "E"
    glucose = "LBXGLU" if fasting else "LBXSGL"
    weight = "WTSAF2YR" if fasting else "WTMEC2YR" if old else "WTPH2YR"
    d = read("DEMO", "RIDAGEYR", "WTMEC2YR", "SDMVSTRA", "SDMVPSU")
    design = d.loc[d.WTMEC2YR > 0, ["SDMVSTRA", "SDMVPSU"]].drop_duplicates()
    if design.isna().any().any():
        raise ValueError("missing PSU")
    d = d[d.RIDAGEYR.between(20, 79) & (d.WTMEC2YR > 0)]
    d = d.join(
        read(
            "BIOPRO",
            "LBDSALSI",
            "LBXSCR",
            "LBXSAPSI",
            "LBXSGL",
            *(() if old else ("WTPH2YR",)),
        )
    )
    d = d.join(read("CBC", "LBXLYPCT", "LBXMCVSI", "LBXRDW", "LBXWBCSI"))
    if old:
        d = d.join(read("CRP", "LBXCRP"))
        d["LBXHSCRP"] = 10 * d.LBXCRP
    else:
        d = d.join(read("HSCRP", "LBXHSCRP"))
    if fasting:
        d = d.join(read("GLU", "LBXGLU", weight))
    d = d[d[weight] > 0].copy()
    count = len(d)
    x = d[
        [
            "RIDAGEYR",
            "LBDSALSI",
            "LBXSCR",
            glucose,
            "LBXHSCRP",
            "LBXLYPCT",
            "LBXMCVSI",
            "LBXRDW",
            "LBXSAPSI",
            "LBXWBCSI",
        ]
    ]
    x = x[(x > 0).all(axis=1)].copy()
    if not x.LBDSALSI.gt(10).all():
        raise ValueError("ambiguous albumin units")
    scores = pd.DataFrame(
        [rescore(v) for v in x.itertuples(index=False, name=None)], index=x.index
    )
    x.columns = list(FIELDS)
    # Never emit a survey row. Only population summaries leave this script.
    d = (
        d.loc[x.index, ["SDMVSTRA", "SDMVPSU", weight]]
        .rename(columns={weight: "weight"})
        .join(scores)
    )
    return d, x, design, count


def link(folder, frame):
    import pandas as pd

    records = pd.read_fwf(
        open_file(folder, LMF),
        colspecs=[(0, 6), (14, 15), (15, 16), (45, 48)],
        names=["SEQN", "eligible", "status", "months"],
        na_values=["."],
    ).set_index("SEQN")
    if not records.index.is_unique:
        raise ValueError("non-unique outcome key")
    d = frame.join(records)
    if d.eligible.isna().any():
        raise ValueError("incomplete linkage file")
    return d[d.eligible == 1].copy()


def assess(obs, prob, weights):
    import numpy as np

    return np.array(
        [
            np.average(prob, weights=weights),
            np.average((obs - prob) ** 2, weights=weights),
            weighted_auc(obs, prob, weights),
        ],
        dtype=float,
    )


def paired(d, weights):
    y = d["outcome"].to_numpy()
    return [assess(y, d[f].to_numpy(), weights) for f in ("chronological", "impl")]


def interval(d, design, estimate, recalculate):
    """Paired stratified delete-one-PSU jackknife. Include PSUs empty in this domain."""
    import numpy as np
    from scipy.stats import t

    v = np.zeros_like(estimate, dtype=float)
    df = 0
    for stratum, psus in design.groupby("SDMVSTRA"):
        m = len(psus)
        if m < 2 or psus.SDMVPSU.nunique() != m:
            raise ValueError("bad survey design")
        here = (d.SDMVSTRA == stratum).to_numpy()
        reps = []
        for unit in psus.SDMVPSU:
            w = d.weight.to_numpy(copy=True, dtype=float)
            w[here] *= m / (m - 1)
            w[here & (d.SDMVPSU == unit).to_numpy()] = 0.0
            reps.append(recalculate(d, w))
        df += m - 1
        v += (m - 1) / m * np.sum((np.array(reps) - np.mean(reps, axis=0)) ** 2, axis=0)
    if not df:
        raise ValueError("missing design")
    h = t.ppf(0.975, df) * np.sqrt(v)
    return df, np.column_stack([estimate, estimate - h, estimate + h])


def follow_up(d, design, inclusive):
    import numpy as np

    known = d.assign(
        outcome=[
            endpoint(s, m, inclusive) for s, m in zip(d.status, d.months, strict=True)
        ]
    ).dropna(subset=["outcome"])
    w = known.weight.to_numpy()
    a, b = paired(known, w)

    def difference(frame, weights):
        first, second = paired(frame, weights)
        return (second - first)[1:]

    df, uncertainty = interval(known, design, (b - a)[1:], difference)
    return {
        "eligible": len(d),
        "n": len(known),
        "events": int(known.outcome.sum()),
        "observed": round(float(np.average(known.outcome, weights=w)), 6),
        "age": a.round(6).tolist(),
        "panel": b.round(6).tolist(),
        "df": df,
        "brier": uncertainty[0].round(6).tolist(),
        "auc": uncertainty[1].round(6).tolist(),
    }


def summarise(d, x, lo):
    group = d[d.age.between(lo, lo + 19)]
    w = group.weight
    if len(group) < 100:
        raise ValueError("too few observations")
    return {
        "lo": lo,
        "n": len(group),
        "score": pct(group.score, w),
        "gap": pct(group.gap, w),
        "markers": [
            pct(x.loc[group.index, field], w, (0.1, 0.25, 0.5, 0.75, 0.9))
            for field in FIELDS
        ],
    }


def audit(folder, cycle, fasting):
    import numpy as np

    d, x, design, count = tables(folder, cycle, fasting)

    def mean(values):
        return round(float(np.average(values, weights=d.weight)), 6)

    report = {
        "cycle": cycle,
        "fasting": fasting,
        "sample": count,
        "n": len(d),
        "limited": int(d.limited.sum()),
        "fraction": mean(d.limited),
        "mean": {key: mean(d[key]) for key in ("age", "score", "gap")},
        "sensitivity": {
            variant: [
                mean(d[variant].abs()),
                pct(d[variant].abs(), d.weight, (0.95,))[0],
            ]
            for variant in ("levine", "liu", "open")
        },
        "groups": [summarise(d, x, lo) for lo in (20, 40, 60)],
    }
    if cycle == "E":
        linked = link(folder, d)
        report["inclusive"] = follow_up(linked, design, True)
        report["strict"] = follow_up(linked, design, False)
    return report


def download(folder):
    """Opt-in download of the exact eleven CDC input files outside the repository."""
    import urllib.request

    if folder.resolve().is_relative_to(HERE.parents[1]):
        raise ValueError("Choose a directory outside the checkout.")
    folder.mkdir(parents=True, exist_ok=True)
    for name, digest in HASHES.items():
        path = folder / name
        if path.exists():
            open_file(folder, name)
            continue
        year = 2007 if name.endswith("_E.xpt") else 2021
        url = (
            f"https://ftp.cdc.gov/pub/Health_Statistics/NCHS/datalinkage/linked_mortality/{name}"
            if name == LMF
            else f"https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/{year}/DataFiles/{name}"
        )
        with urllib.request.urlopen(url, timeout=90) as response:
            blob = response.read()
        if sha256(blob).hexdigest() != digest:
            raise ValueError(f"Unexpected download {name}")
        with path.open("xb") as output:
            output.write(blob)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument(
        "--download",
        action="store_true",
        help="accept CDC terms and fetch public data externally",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="verify the checked-in aggregate instead of writing it",
    )
    args = parser.parse_args()
    if args.download:
        download(args.folder)
    reports = [
        audit(args.folder, cycle, fasting)
        for cycle in ("E", "L")
        for fasting in (True, False)
    ]
    script = (
        "// Generated by tools/evidence/phenoage.py. US CDC/NCHS survey aggregates.\n"
        "// Reproduction, weights, uncertainty and limitations in tools/evidence/PHENOAGE.md.\n"
        "globalThis.HWMStudio.AgeStudy = Object.freeze("
        + json.dumps(reports, separators=(",", ":"), allow_nan=False)
        + ");\n"
    )
    if args.check:
        if OUTPUT.read_text(encoding="utf-8") != script:
            raise SystemExit("stale examination summaries")
    else:
        OUTPUT.write_text(script, encoding="utf-8")
    for report in reports:
        print(json.dumps({k: v for k, v in report.items() if k != "groups"}))
    print(sha256(script.encode()).hexdigest(), OUTPUT.name)


if __name__ == "__main__":
    main()
