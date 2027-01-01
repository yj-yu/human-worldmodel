"""Verify paired group-level PK summaries and selected registry results.

Read only pinned public aggregates. Keep downloads outside the repository.
See EXPOSURE_PARTITION_PLAN.md for the predeclared comparison.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
from pathlib import Path
from urllib.request import Request, urlopen

from . import exposure_curated as c
from . import exposure_revision as rev
from . import exposure_strata as s

LOCK = "043327369c1633a44dd2592b2b47942404e499fc"
DIGEST = json.loads(Path(__file__).with_suffix(".json").read_text())
JP, KIDNEY, HEPATIC, CN = "Sarashina2014", "Macha2014f", "Macha2014b", "Zhao2015"
PRIMARY = (JP, KIDNEY)
EXTRA = (HEPATIC, CN)
STRATA = rev.STRATA
COUNTS = (8, 9, 7, 8)
JP_URINE = (7, 7, 8, 6)
FDA = (16.1, 11.7, 7.69, 3.64)  # NDA 204629, printed page 100
FDA_CLR = (28.5, 18.6, 11.8, 3.95)
GEOMETRIC = (15.6, 10.9, 6.16, 3.36)
REGISTRY = {JP: "NCT01581658", KIDNEY: "NCT01907113", HEPATIC: "NCT01111318"}
SCHEDULE = {
    JP: (0, 96),
    KIDNEY: (0, 96),
    HEPATIC: (4, 8, 12, 24, 36, 48, 72, 96),
    CN: (24,),
}
GROUPS = {JP: STRATA, KIDNEY: STRATA, HEPATIC: STRATA[1:], CN: ("SING10", "SING25")}


def resources():
    for name, sha in sorted(DIGEST.items()):
        path = name + ".tsv"
        yield path, c.BASE + name.split("_")[0] + "/datasets/" + path, sha


def design(study, group):
    if group not in GROUPS[study]:
        raise ValueError("Unplanned group")
    if study == CN:
        mg = int(group[4:])
        return mg, "EMP" + str(mg), group, 9, 9, 100.0
    index = STRATA.index(group)
    mg = 25 if study == JP else 50
    n = COUNTS[index] if study == KIDNEY else 8
    nu = JP_URINE[index] if study == JP else n
    g = rev.EGFR[study][index] if study in PRIMARY else 100.0
    return mg, group, "EMP" + str(mg), n, nu, g


def series(folder, study, group, which):
    mg, arm, event, n, nu, _ = design(study, group)
    name = study + "_" + which + "_" + group
    raw = (folder / (name + ".tsv")).read_bytes()
    c.check(raw, DIGEST[name])
    plasma = which == "empagliflozin"
    amount = which == "empagliflozin_urine"
    kind = "concentration" if plasma else "cumulative amount" if amount else "recovery"
    out = {}
    for row in csv.DictReader(raw.decode().splitlines(), delimiter="\t"):
        if (
            row.get("individual")
            or row.get("value")
            or row["time_unit"] != "hr"
            or row["study"] != study
            or row["group"] != arm
            or row["intervention"] != event
            or row["substance"] != "empagliflozin"
            or row["measurement_type"] != kind
            or row["tissue"] != ("plasma" if plasma else "urine")
            or float(row["count"]) != (n if plasma else nu)
        ):
            raise ValueError("Unexpected aggregate or group")
        time = float(row["time"])
        v = float(row["mean"])
        unit = row["mean_unit"]
        if plasma:
            if unit != "nmol/l":
                raise ValueError("Expected plasma nmol/L")
            time = c.clock(time)
            if time > 24:
                continue
            v *= c.m.NM
        elif amount:
            v *= 100 * c.m.MASS * {"mole": 1000, "µmole": 0.001}[unit] / mg
        elif unit != "percent":
            raise ValueError("Expected percent")
        if (
            not 0 <= time <= 96
            or time in out
            or not math.isfinite(v)
            or v < 0
            or (not plasma and v > 100)
        ):
            raise ValueError("Unexpected outcome")
        out[time] = v
    if plasma:
        if not all(out.get(i, 0) > 0 for i in (1, 2, 6, 24)):
            raise ValueError("Missing panel")
        # The renal and Chinese plasma records must agree with the
        # exact files used in the earlier, plasma-only comparisons.
        if study == KIDNEY:
            prior = c.read_profile(folder, s.name(group), s.HASH[group])
        elif study in (JP, CN):
            prior = c.read(folder, group if study == JP else "zhao" + str(mg))
        else:
            prior = out
        if prior != out:
            raise ValueError("New plasma data")
    elif tuple(sorted(out)) != SCHEDULE[study]:
        raise ValueError("Collection clock")
    return dict(sorted(out.items()))


def read(folder, study, group):
    mg, _, _, n, nu, g = design(study, group)
    plasma = series(folder, study, group, "empagliflozin")
    mass = series(folder, study, group, "empagliflozin_urine")
    urine = mass if study == CN else series(folder, study, group, "recovery")
    diff = max(abs(x - mass[t]) for t, x in urine.items())
    if diff > 0.001:
        raise ValueError("Mass and percentage disagree")
    horizon = max(urine) if study in PRIMARY else 24
    decreases = [
        t
        for (a, x), (t, y) in zip(
            list(urine.items())[:-1], list(urine.items())[1:], strict=True
        )
        if y < x
    ]
    if any(t <= horizon for t in decreases) or urine[horizon] <= 0:
        raise ValueError("Invalid cumulative series")
    if study == KIDNEY and abs(urine[96] - FDA[STRATA.index(group)]) > 0.05:
        raise ValueError("Check against FDA p 100")
    return {
        "study": study,
        "group": group,
        "mg": mg,
        "plasma_n": n,
        "urine_n": nu,
        "egfr": g,
        "plasma": plasma,
        "urine": urine,
        "through": horizon,
        "conversion": diff,
        "decreases": decreases,
    }


def load(folder):
    return {s: {k: read(folder, s, k) for k in groups} for s, groups in GROUPS.items()}


def verify_registry(data, study):
    if data["protocolSection"]["identificationModule"]["nctId"] != REGISTRY[study]:
        raise ValueError("Wrong registry record")
    outcomes = data["resultsSection"]["outcomeMeasuresModule"]["outcomeMeasures"]

    def check(o, kind, titles, counts, values=None):
        if o["paramType"] != kind:
            raise ValueError("Different summary type")
        denom = {row["groupId"]: int(row["value"]) for row in o["denoms"][0]["counts"]}
        ids = {g["title"].split()[0].lower(): g["id"] for g in o["groups"]}
        if tuple(denom[ids[k]] for k in titles) != counts:
            raise ValueError("Different population")
        if values:
            points = {
                item["groupId"]: float(item["value"])
                for item in o["classes"][0]["categories"][0]["measurements"]
            }
            if tuple(points[ids[k]] for k in titles) != values:
                raise ValueError("Different registry values")

    recovery = [q for q in outcomes if "fe0-96" in q["title"].lower()]
    if study == JP:
        if recovery:
            raise ValueError("Review new endpoint")
        (area,) = [q for q in outcomes if q["title"].startswith("Area Under")]
        check(area, "GEOMETRIC_MEAN", STRATA, (8, 8, 8, 8))
    elif study == KIDNEY:
        (r,) = recovery
        check(r, "GEOMETRIC_MEAN", STRATA, COUNTS, GEOMETRIC)
        (area,) = [q for q in outcomes if q["title"].startswith("AUC0-∞")]
        check(area, "GEOMETRIC_MEAN", STRATA, COUNTS)
    else:
        (r,) = recovery
        check(
            r, "MEAN", ("healthy", *STRATA[1:]), (12, 8, 8, 8), (16.6, 15.2, 16.7, 20.3)
        )


def registries():
    for study, nct in REGISTRY.items():
        req = Request(
            "https://clinicaltrials.gov/api/v2/studies/" + nct,
            headers={"User-Agent": "human-worldmodel/1.0 group outcome verification"},
        )
        with urlopen(req, timeout=60) as f:
            if not f.url.startswith("https://"):
                raise ValueError("Registry URL")
            verify_registry(json.loads(f.read(2000000)), study)
        print(nct, "verified", flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--fetch", action="store_true")
    p.add_argument("--registries", action="store_true")
    a = p.parse_args()
    if a.fetch:
        c.fetch(a.folder, resources())
    if a.registries:
        registries()
    for study, groups in load(a.folder).items():
        print(
            study,
            max(g["conversion"] for g in groups.values()),
            {k: v["decreases"] for k, v in groups.items()},
        )
