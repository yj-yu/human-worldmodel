"""Pin and validate independent adult study group records, never individuals.

Treatment periods, figure choices and additional FDA checks are documented
in EXPOSURE_RECOVERY.md. Aggregate curation credited in EXPOSURE_CURATED.md.
The tables and FDA review stay outside the checkout.
"""

from __future__ import annotations

import argparse
import csv
import math
from dataclasses import dataclass
from pathlib import Path

from . import exposure_curated as c
from . import exposure_fed_inputs as f

FILES = {
    "Brand2012_empagliflozin_EMP50_D5": "44b4ecae45fc3be964f73ed74a3e7d2e15167e8500a17aee2ce3df89bf42fc82",
    "Brand2012_empagliflozin_recovery_EMP50_D5": "640e35165e618c131b975fa1033802d125d1961955265e51f2fe32e16e5a6f00",
    "Brand2012_empagliflozin_urine_EMP50_D5": "074bf47858f4e3e710f219cb9f7bcfdf23b7e866e838d98d9f008cbe12d9c09a",
    "Friedrich2013_empagliflozin_EMP50_D5": "d2a8100651ae2cb7bcdd19bb620d3eaf71af686ae44348037857af5718131e04",
    "Friedrich2013_empagliflozin_recovery_EMP50_D5": "2711217bacdac630cd307768ecb620cc4e6ee9cd93db5cd20a6c46be2b57dcf3",
    "Friedrich2013_empagliflozin_urine_EMP50_D5": "e8b01f7df3b91a6c303fe2e3077653534b553201f50af4166bc1001fa556b9b2",
    "Seman2013_empagliflozin_EMP10": "b6eeec586297357c7864b10985d925827c1d4415f8a1ff961c2c9e9e25e06670",
    "Seman2013_empagliflozin_EMP25": "08a008112aac5dd5f859d745920f382ed1b95ccc5250156bf8172550ee3623ba",
    "Seman2013_empagliflozin_EMP50": "e5044ba24c7a479be103303995ff850fc9111adff95c0ebacc976443d927a9f5",
    "Seman2013_empagliflozin_urine_EMP10": "b2116f858895d94eb2a07e3bb756694e3e8339e7e08a2a7a27c46e2c3bcf4860",
    "Seman2013_empagliflozin_urine_EMP25": "93d3d2d1306bcdfd14a26b3b35f320572a9ef325ccc57dd239700e8f12a13994",
    "Seman2013_empagliflozin_urine_EMP50": "63c37e050b1a8980487eb4f22472ec291c8f8eb76e1c08bc45ac039bb996a00f",
    "Macha2014b_empagliflozin_normal": "17ccf2a02c05e0b59bd44521986ea67fb922fd7b0141c1e65522116c4d5e7ca6",
    "Macha2014b_empagliflozin_urine_normal": "bdf0e1d5a2395b615a44dce13d67c7e8f50acfdd800366f24599847e706be65a",
    "Macha2014b_recovery_normal": "8b02ec17cf5fe89e06053fe74486c1a0f5c9d9421db28fc1d68a7bfc285cc2f6",
    "Macha2015b_empagliflozin_emp50": "fd528b999703a3b0f1f1291f0850992186dfdff5239677bdee023db282b3c0e6",
    "Chen2015a_EMP_plasma": "29bbf4f54232e6adeddb5933795e78a06ed9067435fefe1725710a7f86e1c7e4",
    "Chen2015a_EMP_urine": "f31baa36ff04625acd745813278045f277f4a9b36de8696227f9342c8d8e7e1e",
}
FDA = "204629Orig1s000ClinPharmR.pdf"
FDA_FRACTION = {"brand": 17.1, "friedrich": 20.7, "pio": 20.1}


@dataclass(frozen=True)
class Group:
    name: str
    mg: int
    repeats: int
    count: int
    group: str
    intervention: str
    plasma: str
    urine: str = ""
    percent: str = ""

    def file(self, slug):
        return self.name + "_" + slug


def seman(mg):
    key = f"EMP{mg}"
    return Group(
        "Seman2013",
        mg,
        1,
        5 if mg == 50 else 6,
        key,
        key,
        "empagliflozin_" + key,
        "empagliflozin_urine_" + key,
    )


def crossover(study):
    return Group(
        study,
        50,
        5,
        16,
        "all",
        "EMP50_D5",
        "empagliflozin_EMP50_D5",
        "empagliflozin_urine_EMP50_D5",
        "empagliflozin_recovery_EMP50_D5",
    )


ARMS = {
    "seman10": seman(10),
    "seman25": seman(25),
    "seman50": seman(50),
    "brand": crossover("Brand2012"),
    "friedrich": crossover("Friedrich2013"),
    "pio": Group("Macha2015b", 50, 5, 18, "all", "emp50", "empagliflozin_emp50"),
    "liver0": Group(
        "Macha2014b",
        50,
        1,
        12,
        "normal",
        "EMP50",
        "empagliflozin_normal",
        "empagliflozin_urine_normal",
        "recovery_normal",
    ),
}


def resources():
    for name, digest in FILES.items():
        path = name + ".tsv"
        yield path, c.BASE + name.split("_")[0] + "/datasets/" + path, digest


def fetch(folder):
    c.fetch(folder, resources())
    f.fetch_pdfs(folder, (r for r in f.resources() if r[0] == FDA))


def check_fda(folder):
    import pymupdf

    b = (folder / FDA).read_bytes()
    c.check(b, f.NDA["204629"][-1])
    with pymupdf.open(stream=b, filetype="pdf") as d:
        for k, page, phrase in [
            ("brand", 83, "compared to empagliflozin alone"),
            ("friedrich", 85, "without linagliptin"),
            ("pio", 79, "empagliflozin was administered alone"),
        ]:
            text = " ".join(d[page - 1].get_text().split())
            if phrase + f" ({FDA_FRACTION[k]:.1f}% of dose)" not in text:
                raise ValueError("Check FDA period")


def fields(folder, name):
    b = (folder / (name + ".tsv")).read_bytes()
    c.check(b, FILES[name])
    for record in csv.DictReader(b.decode().splitlines(), delimiter="\t"):
        if record["individual"] or record["value"] or float(record["count"]) < 2:
            raise ValueError("Only group averages")
        yield record


def read(folder, group, key, kind):
    values = {}
    for row in fields(folder, group.file(key)):
        if (
            row["study"] != group.name
            or row["group"] != group.group
            or row["intervention"] != group.intervention
            or float(row["count"]) != group.count
            or row["substance"] != "empagliflozin"
            or row["time_unit"] != "hr"
            or row["measurement_type"] != kind
        ):
            raise ValueError("Check group assignment")
        unit = row["mean_unit"]
        raw = float(row["mean"])
        hour = float(row["time"])
        t = 6.0 if abs(hour - 6) <= 0.06 + 1e-12 else c.clock(hour)
        if not 0 <= t <= 24:
            continue
        if kind == "concentration":
            if unit != "nmol/l" or row["tissue"] != "plasma":
                raise ValueError("Need parent in plasma")
            y = raw * c.m.NM
        else:
            if row["tissue"] != "urine":
                raise ValueError("Need parent in urine")
            if kind == "cumulative amount":
                # Use the unit of the mean, not the empty individual value field.
                y = (
                    raw
                    * {"mole": 1000, "µmole": 0.001}[unit]
                    * c.m.MASS
                    * 100
                    / group.mg
                )
            elif kind == "recovery" and unit == "percent":
                y = raw
            else:
                raise ValueError("Recovery units")
        if t in values or not math.isfinite(y) or y < 0:
            raise ValueError("Readings")
        values[t] = y
    return dict(sorted(values.items()))


def read_arm(folder, arm):
    plasma = read(folder, arm, arm.plasma, "concentration")
    mass = read(folder, arm, arm.urine, "cumulative amount") if arm.urine else {}
    frac = read(folder, arm, arm.percent, "recovery") if arm.percent else {}
    diff = 0.0
    if frac:
        if mass.keys() != frac.keys():
            raise ValueError("Recovery time mismatch")
        diff = max(abs(mass[t] - frac[t]) for t in mass)
        if diff > 0.001:
            raise ValueError("Revisit percent conversion")
    urinary = frac or mass
    if urinary and (
        24 not in urinary
        or max(urinary.values()) > 100
        or list(urinary.values()) != sorted(urinary.values())
    ):
        raise ValueError("Unmatched collection interval")
    return {"plasma": plasma, "urinary": urinary, "difference": diff}


def label_check(folder):
    # Chen's curation uses a different substance designation. Check the
    # discrepancy without treating radiolabel as established parent.
    rows = {}
    for name in ("EMP_plasma", "EMP_urine"):
        rows[name] = list(fields(folder, "Chen2015a_" + name))
        if any(v["substance"] != "C14-empagliflozin" for v in rows[name]):
            raise ValueError("Check analyte")
    vals = {
        float(v["time"]): float(v["mean"])
        for v in rows["EMP_urine"]
        if v["mean_unit"] == "nmol"
    }
    return {str(t): vals[t] * c.m.MASS * 1.0e-6 * 100 / 50 for t in (24, 144)}


def study(folder):
    check_fda(folder)
    return {k: read_arm(folder, g) for k, g in ARMS.items()}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--fetch", action="store_true")
    s = p.parse_args()
    if s.fetch:
        fetch(s.folder)
    for k, a in study(s.folder).items():
        print(k, len(a["plasma"]), a["urinary"].get(24), a["difference"])
    print("Radiolabel flag", label_check(s.folder))
