"""Urine fraction predictions from group plasma AUC, without recovery data.

See EXPOSURE_URINARY_TRIAL_PLAN.md. Three ClinicalTrials.gov records.
This reader accesses plasma AUC rows only. No medical or dosing use.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from . import exposure_horizon as h
from . import exposure_horizon_score as s
from .exposure_train import simplify

PLAN = "d4a6304223888e48cfc357007421ad6900120456"
OUT = Path(__file__).with_name("exposure_urinary_trial_fit.json")
TRAIN = "c4eee641737bbbfc283c64855f856968f08fc05891678b41dcec4f39a7f0220b"
API = "https://clinicaltrials.gov/api/v2/studies/"
FILES = {
    "NCT00558571": (
        "1245.4",
        "3e204e96e5683dd528194b52ca691a57d1407930a169d9ad0efb5349c9856d56",
    ),
    "NCT00885118": (
        "1245.15",
        "0bea275ea41cda9c6416c8c6af164bc9007187d5a45af40d503d1ef712396d23",
    ),
    "NCT01924767": (
        "1245.2",
        "391e62d883053ebdb3153ca5548bdda16cb1a0e89b84b916d3b1cf5a9257b791",
    ),
}
LABEL = {
    "NCT00558571": "{}mg Empagliflozin",
    "NCT00885118": "Empa {} mg",
    "NCT01924767": "Empagliflozin {} mg qd",
}
AUC = {
    "NCT00558571": (
        (5, "AUC0-∞ of Empagliflozin", "AUC0-∞"),
        (5, "AUC0-∞ of Empagliflozin", "AUCτ,ss"),
    ),
    "NCT00885118": ((10, "AUCτ,1", ""), (20, "AUCτ,ss", "")),
    "NCT01924767": tuple(
        (
            5,
            "Area Under the Concentration-time Curve of the Analyte in Plasma Over the Time Interval (AUC)",
            c,
        )
        for c in ("AUC0-24 after first dose", "AUC0-tau at steady state (N=9,8,9,8)")
    ),
}
MG = (10, 25)
OCCASIONS = ("first", "steady")
P = h.d.PARENT
I = h.I
NM = h.f.source.m.NM


def requests():
    for k, (_, digest) in FILES.items():
        yield k + ".json", API + k, digest


def record(folder, k):
    if k not in FILES:
        raise ValueError("Trial")
    path = folder / (k + ".json")
    if path.is_symlink():
        raise ValueError("Invalid path")
    raw = path.read_bytes()
    number, digest = FILES[k]
    h.f.source.check(raw, digest)
    data = json.loads(raw)
    name = data["protocolSection"]["identificationModule"]
    if (
        name["nctId"] != k
        or name["orgStudyIdInfo"]["id"] != number
        or not data["hasResults"]
    ):
        raise ValueError("Identification")
    return data["resultsSection"]["outcomeMeasuresModule"]["outcomeMeasures"]


def extract(rows, k, fields, unit):
    out = {}
    for pos, (index, title, category) in zip(OCCASIONS, fields, strict=True):
        row = rows[index]
        if (
            row["paramType"] != "GEOMETRIC_MEAN"
            or row["unitOfMeasure"] != unit
            or row["title"] != title
        ):
            raise ValueError("Measurement definition")
        groups = {g["title"]: g["id"] for g in row["groups"]}
        if len(groups) != len(row["groups"]) or len(set(groups.values())) != len(
            groups
        ):
            raise ValueError("Study groups")
        classes = [c for c in row["classes"] if c.get("title", "") == category]
        if len(classes) != 1 or len(classes[0]["categories"]) != 1:
            raise ValueError("Ambiguous field")
        bucket = classes[0]["categories"][0]["measurements"]
        for mg in MG:
            gid = groups[LABEL[k].format(mg)]
            selected = [v for v in bucket if v["groupId"] == gid]
            if len(selected) != 1:
                raise ValueError("Missing or duplicate group")
            value = float(selected[0]["value"])
            if not np.isfinite(value) or value <= 0:
                raise ValueError("Nonpositive mean")
            out.setdefault(str(mg), {})[pos] = value
    return out


def read(folder):
    return {k: extract(record(folder, k), k, AUC[k], "nmol*h/L") for k in FILES}


def training():
    frozen = s.OUT.read_bytes()
    if hashlib.sha256(frozen).hexdigest() != TRAIN:
        raise ValueError("Training record changed")
    r = s.subset(json.loads(frozen)["cases"], h.CONTROL)
    return s.fit_fraction(r), s.fold(r, "none", 24)


def integrated(op, volume, verify=False):
    """Occupancy in mg h for 1 mg, over first 24 h and at periodicity."""
    if not np.isfinite(volume) or volume <= 0:
        raise ValueError("Volume")
    block = op[np.ix_(P, P)]
    if np.max(np.real(np.linalg.eigvals(block))) >= 0:
        raise ArithmeticError("Parent persistence")
    e = np.eye(len(P))[P.index(I["input"])]
    U = h.o.STEP(op, 24.0)[np.ix_(P, P)]
    if verify:
        from scipy.linalg import expm

        np.testing.assert_allclose(U, expm(block * 24), rtol=2.0e-7, atol=1.0e-10)
    result = {}
    for phase in OCCASIONS:
        rhs = e - e @ U if phase == "first" else e
        x = np.linalg.solve(-block.T, rhs)
        if min(x) < -1.0e-10:
            raise ArithmeticError("Nonphysical occupancy")
        kidney = x[P.index(I["kidney"])]
        total = 100 * op[I["kidney"], list(h.RENAL)].sum() * kidney
        expected = total * h.partition(op)
        # The finite repeat approximation includes exits from prior events.
        m = 1 if phase == "first" else 64
        current = h.o.STEP(op, 24.0 * m)[I["input"]]
        np.testing.assert_allclose(
            current[I["urine"]] * 100, expected, rtol=1.0e-8, atol=1.0e-8
        )
        if verify:
            aug = np.zeros((len(P) * 2, len(P) * 2))
            aug[: len(P), : len(P)] = block
            aug[: len(P), len(P) :] = np.eye(len(P))
            area = expm(aug * 24.0)[: len(P), len(P) :]
            start = sum(
                (e @ np.linalg.matrix_power(U, j) for j in range(m)), np.zeros_like(e)
            )
            np.testing.assert_allclose(start @ area, x, rtol=2.0e-7, atol=1.0e-9)
        result[phase] = {
            "area": 1000 * x[h.d.V] / volume,
            "renal": total,
            "urine": expected,
        }
    return result


def enter(op, entry):
    if not 0 < entry < 1:
        raise ValueError("Entry fraction")
    out = op.copy()
    row = out[I["lumen"]]
    total = -row[I["lumen"]]
    row[I["gut"]] = total * entry
    row[I["gut0"]] = total * (1 - entry)
    return out


def predict(auc, verify=False):
    if set(auc) != set(FILES):
        raise ValueError("Study keys")
    bank = h.d.pinned()
    op = h.d.rates(bank, h.f.NEUTRAL, np.ones(4))
    volume = bank["systems"][h.f.NEUTRAL]["volumes"]["vein"]
    base = integrated(op, volume, verify)
    ref = op[I["lumen"], I["gut"]] / -op[I["lumen"], I["lumen"]]
    train, duration = training()
    p = {
        "nominal": h.partition(op),
        "calibrated": train["p"],
        "duration": duration["p"],
    }
    studies = {}
    for k, events in auc.items():
        study = {}
        if set(events) != {str(m) for m in MG}:
            raise ValueError("Amounts")
        for mg, values in events.items():
            if set(values) != set(OCCASIONS):
                raise ValueError("Occasions")
            group = {}
            for phase in OCCASIONS:
                basis = "steady" if k == "NCT00558571" else phase
                a = values[phase]
                if not np.isfinite(a) or a <= 0:
                    raise ValueError("Plasma exposure")
                ratio = a * NM / (float(mg) * base[basis]["area"])
                entry = ref * ratio
                scaled = base[phase]["renal"] * ratio
                if not 0 < entry < 1:
                    raise ArithmeticError("No physical forecast")
                methods = {"constant": train["constant"]}
                for name, q in p.items():
                    methods[name] = base[phase]["renal"] * q
                    methods["auc_" + name] = scaled * q
                    alt = integrated(h.split(enter(op, entry), q), volume)
                    np.testing.assert_allclose(
                        alt[basis]["area"] * float(mg), a * NM, rtol=1.0e-9
                    )
                    np.testing.assert_allclose(
                        alt[phase]["urine"], scaled * q, rtol=1.0e-9
                    )
                group[phase] = {
                    "auc_nmol_h_l": a,
                    "basis": "whole" if basis == "steady" else "day",
                    "scale": ratio,
                    "entry": entry,
                    "predicted": methods,
                }
            study[mg] = group
        studies[k] = study
    return simplify(
        {
            "plan": PLAN,
            "training": TRAIN,
            "source": bank["source"],
            "documents": FILES,
            "network": h.d.NETWORK,
            "conversion": NM,
            "template": base,
            "entry": ref,
            "partition": p,
            "studies": studies,
        },
        10,
    )


def included():
    archived = json.loads(OUT.read_bytes())["studies"]
    return {
        k: {
            m: {t: b["auc_nmol_h_l"] for t, b in cells.items()}
            for m, cells in row.items()
        }
        for k, row in archived.items()
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--sources", type=Path)
    cli.add_argument("--verify", action="store_true")
    cli.add_argument("--fetch", action="store_true")
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if args.write and not (args.verify and args.sources):
        cli.error("Writing requires --verify and --sources")
    if args.fetch:
        if not args.sources:
            cli.error("Fetching requires --sources")
        h.f.source.fetch(args.sources, requests())
    auc = read(args.sources) if args.sources else included()
    result = predict(auc, args.verify)
    if args.write:
        with OUT.open("x") as stream:
            json.dump(result, stream, ensure_ascii=False, indent=2, allow_nan=False)
            stream.write("\n")
    elif args.sources and auc != included():
        raise ValueError("Exposures differ")
    for k, v in result["studies"].items():
        for mg, cell in v.items():
            print(
                k,
                mg,
                [
                    (
                        b["auc_nmol_h_l"],
                        round(b["entry"], 4),
                        round(b["predicted"]["auc_calibrated"], 3),
                    )
                    for b in cell.values()
                ],
            )


if __name__ == "__main__":
    main()
