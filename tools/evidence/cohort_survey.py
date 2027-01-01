"""Build NHANES analysis blocks. Only aggregate parameters leave this process."""

from __future__ import annotations

from io import BytesIO

import numpy as np
import pandas as pd

from . import cohort_sources as source

# RIDRETH3 combines origin and race. Order matches trials.generator.GROUPS.
CODE = {1: 0, 2: 0, 3: 1, 4: 2, 6: 3, 7: 4}


def bridge(cycle, creatinine, fasting):
    # CDC P_BIOPRO, GLU_I. L discourages additional creatinine adjustment.
    cr = (
        0.9515 * creatinine + 0.06608
        if cycle in ("E", "F", "G", "H", "I")
        else creatinine
    )
    fpg = 1.023 * fasting - 0.5108 if cycle in ("E", "F", "G", "H") else fasting
    return cr, fpg


def egfr(age, female, cr):
    """Vectorized CKD-EPI 2021 creatinine, mL/min/1.73 m²."""
    z = cr / np.where(female, 0.7, 0.9)
    return (
        142
        * np.minimum(z, 1) ** np.where(female, -0.241, -0.302)
        * np.maximum(z, 1) ** -1.2
        * 0.9938**age
        * np.where(female, 1.012, 1.0)
    )


def bun_bridge(cycle, bun):
    """LBXSBU in mg/dL on the 2017–March 2020 Cobas 6000 scale."""
    if cycle not in source.YEARS:
        raise ValueError("Unknown lab release")
    if cycle == "L":
        return 0.09386 + 1.021 * bun
    if cycle == "P":
        return bun
    return 0.9992 * bun - 0.4484


def cycle_block(
    folder, cycle, *, design=False, harmonize=True, mask_egfr=False, keep_fasting=False
):
    """The masked kidney task retains all targets outside the PK model range."""
    if mask_egfr and not design:
        raise ValueError("The renal task requires survey design fields")
    earlier = cycle in source.EARLIER
    block = "earlier" if earlier else "survey"
    # Earlier releases cannot distinguish all RIDRETH3 categories.
    # Retain a sentinel instead of projecting participants into those cells.
    if earlier and not design:
        raise ValueError("Earlier waves are reserved for masked assay checks")

    def read(part, columns):
        data = source.checked(folder, block, source.name(cycle, part))
        frame = pd.read_sas(BytesIO(data), format="xport").set_index(
            "SEQN", verify_integrity=True
        )
        return frame[list(columns)].rename(columns=columns)

    phlebotomy = cycle == "L"
    demo = {
        "RIDAGEYR": "age",
        "RIAGENDR": "sex",
        **({} if earlier else {"RIDRETH3": "origin"}),
        "RIDEXPRG": "preg",
    }
    if design:
        demo.update(SDMVSTRA="stratum", SDMVPSU="psu")
    heme = {"LBXGH": "a1c"}
    if phlebotomy:
        heme["WTPH2YR"] = "main"
    else:
        demo["WTMECPRP" if cycle == "P" else "WTMEC2YR"] = "main"
    data = read("DEMO", demo)
    if design:
        units = data[["stratum", "psu"]].dropna().drop_duplicates().copy()
        units["cycle"] = cycle
    for kind, names in [
        ("DIQ", {"DIQ010": "diagnosis", "DID040": "onset"}),
        ("BMX", {"BMXHT": "height", "BMXBMI": "bmi"}),
        ("GHB", heme),
        ("BIOPRO", {"LBXSCR": "scr", **({"LBXSBU": "bun"} if mask_egfr else {})}),
        (
            "GLU",
            {"LBXGLU": "plasma", "WTSAFPRP" if cycle == "P" else "WTSAF2YR": "fast"},
        ),
    ]:
        other = read(kind, names)
        if not other.index.isin(data.index).all():
            raise ValueError("Survey component has unmatched keys")
        data = data.join(other, how="left", validate="one_to_one")
    data = data[
        (data.main > 0)
        & data.age.between(20, 79)
        & data.sex.isin([1, 2])
        & (True if earlier else data.origin.isin(CODE))
        & data.preg.ne(1)
        & data.diagnosis.eq(1)
        & data.onset.between(20, data.age)
        & data.height.between(130, 208)
        & data.bmi.between(18, 48)
        & data.a1c.between(6.5, 10.5)
        & (data.scr >= 0.2)
    ].copy()
    data["group"] = -1 if earlier else data.origin.map(CODE).astype(int)
    data["female"] = data.sex.eq(2)
    data["age"] = data.age.astype(int)
    cr, data["fpg"] = (
        bridge(cycle, data.scr, data.plasma) if harmonize else (data.scr, data.plasma)
    )
    data["egfr"] = egfr(data.age, data.female, cr)
    data["duration"] = data.age - data.onset
    data["fraction"] = data.duration / np.maximum(1, data.age - 20)
    factor = 1.0 if phlebotomy else (3.2 if cycle == "P" else 2.0) / 9.2
    data[["main", "fast"]] *= 0.5 if earlier else factor
    data["cycle"] = cycle
    columns = [
        "age",
        "female",
        "group",
        "height",
        "bmi",
        "egfr",
        "a1c",
        "duration",
        "fraction",
        "fpg",
        "main",
        "fast",
        "cycle",
    ]
    if design:
        columns += ["stratum", "psu"]
    if mask_egfr:
        if harmonize:
            data["bun"] = bun_bridge(cycle, data.bun)
        columns = [k for k in columns if k not in ("fast", "fpg", "fraction")] + ["bun"]
        if keep_fasting:
            columns += ["fast", "fpg"]
    else:
        data = data.loc[data.egfr.between(30, 135)]
    selected = data[columns].reset_index(drop=True)
    return (selected, units) if design else selected


def fasting(data):
    return data[data.fpg.between(75, 260) & (data.fast > 0)].copy()


def train(folder):
    return pd.concat([cycle_block(folder, c) for c in source.TRAIN], ignore_index=True)


def weights(data, fast=False):
    raw = data["fast" if fast else "main"].to_numpy(float)
    if np.any(~np.isfinite(raw)) or np.any(raw <= 0):
        raise ValueError("Invalid analysis weights")
    return raw / raw.sum()


def effective(w):
    return float(w.sum() ** 2 / (w @ w))
