"""Pinned public group means from the independent curation and one figure.

Attribution, protocol discrepancies and usage in EXPOSURE_CURATED.md.
Only aggregate study curves, never the external repository's executable
code, model simulations or subject files. All downloads are optional.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import math
from pathlib import Path
from urllib.request import Request, urlopen

from . import exposure_model as m

PLAN = "048e884b533a63c4d69dcc8eed47158d073ee514"
COMMIT = "14369f425c66c87e1a65e0aca561edc35fb839ea"
BASE = (
    "https://raw.githubusercontent.com/matthiaskoenig/empagliflozin-model/"
    + COMMIT
    + "/simulations/"
)
FIGURE = "https://pmc-oa-opendata.s3.amazonaws.com/PMC12931065.1/13065_2026_1726_Fig5_HTML.jpg"
FIGURE_HASH = "15080cd52809a187f8c0f7f31962437f97a64ee964005e946715f145ada96ef1"
ROOT = Path(__file__).resolve().parents[2]
FILES = {
    "chen_fast": (
        "Chen2020_Fasting_R_EMP10",
        "7e981fc53bddd0a3f47809e79ac7b874184b3a8aef41c635712d8dc7e7fdd1b8",
    ),
    "chen_fed": (
        "Chen2020_Fed_R_EMP10",
        "684275cfc65e718e2c896b92d88fbd8eea25f0db88ebcc2574f5eecd19a12abe",
    ),
    "hailat_fast": (
        "Hailat2022_fasting_reference",
        "d4c5b677cc513457691def1343e842a21093badc18bd450d2bb855faecbd243e",
    ),
    "hailat_fed": (
        "Hailat2022_fed_reference",
        "c8b3a3245a6d1b5f737bc133b2e85a32d2a428763fd2aaf9e4d1ecfb93d659cd",
    ),
    "heise10": (
        "Heise2013_empagliflozin_EMP10",
        "553623c41e6ee503607cad881e0ffb19bff0202583941e7d6319e9618377a0cc",
    ),
    "heise25": (
        "Heise2013_empagliflozin_EMP25",
        "6f94cbbc3a6513118cb9c165696c43170a3ccec424e06c78e66b5c429666aa59",
    ),
    "li_fast": (
        "Li2020_empagliflozin_ref_fasting",
        "7e3f4bf849251364477a965212ad329c17778bf541e10c12fa90a06152221e17",
    ),
    "li_fed": (
        "Li2020_empagliflozin_ref_fed",
        "45c0161c7cc8f3b74c1c9b614dfa4061c3cf6d55f3e239428f992c73bb772584",
    ),
    "vera0": (
        "Macha2013d_empagliflozin_emp25_single",
        "1fba45010abd4e8e88ee9669e831da30d546e89d2318b744f07955d63f856377",
    ),
    "vera": (
        "Macha2013d_empagliflozin_emp25_single__ver120_single",
        "b81ef604be4c7c57b11179458b90f7f39189a05c1220f8723659ef76f52ca4b7",
    ),
    "war0": (
        "Macha2013e_empagliflozin_emp",
        "31922e253ba6765b25bda3433fb06f833a9430425f84dce16f4fb6d9bbcc874f",
    ),
    "war": (
        "Macha2013e_empagliflozin_emp__war",
        "887780269688ee4387921c59869669692664e22419f1a7d3a83756017a5aa431",
    ),
    "prob0": (
        "Macha2014_empagliflozin_EMP10_P",
        "cc191e46e556be62b63d43ed1b1159729469309c2be66853858f0b520c04050e",
    ),
    "prob": (
        "Macha2014_empagliflozin_EMP10_PROB",
        "3e6c5e66f53308c2b4f6feee2276232b552efa1d5ac2b976d1c664adb25145a9",
    ),
    "rif0": (
        "Macha2014_empagliflozin_EMP10_R",
        "28999ec4414f640f0e771ee103ec1df370d896bd1e91dff3e0aaf2d86243f04f",
    ),
    "rif": (
        "Macha2014_empagliflozin_EMP10_RIF",
        "eeb608ec8f94bbf01bd294122bb2c8bfeee8d5603305e5437b134f5bf1a77d68",
    ),
    "gem0": (
        "Macha2014_empagliflozin_EMP25",
        "488aad8ba072cd28648cfdaa7ea00cea90126eeac586e2ed97922dcbda25895a",
    ),
    "gem": (
        "Macha2014_empagliflozin_EMP25_GEM",
        "7604c52d9848f2e38179462a5a694f095b154a0ffe37e00ef250d9fb0cd44a5d",
    ),
    "mild": (
        "Sarashina2014_empagliflozin_mild",
        "831455147a5e3badd7f85613978307193485aee3fdf617fae52f1dc5c5c5a814",
    ),
    "moderate": (
        "Sarashina2014_empagliflozin_moderate",
        "9189ff8e3f2129d18cc6bc2b13462e9d9e890b49bd85ce24ee0aad3ef70e4798",
    ),
    "normal": (
        "Sarashina2014_empagliflozin_normal",
        "2699504c3d0d1bca238f51dee2d20b189c47a07cf7b15cbf12a6469e244ea4d7",
    ),
    "severe": (
        "Sarashina2014_empagliflozin_severe",
        "67b98654355c29d8629656465f4a3fb41b5bb6e8fcad6fed5970e35f192873c4",
    ),
    "zhao10": (
        "Zhao2015_empagliflozin_SING10",
        "3d9bca8f2d8e1e206759f9fb53de8e5baa5916541d12ffaa581968c721c4f196",
    ),
    "zhao25": (
        "Zhao2015_empagliflozin_SING25",
        "e846b3eaa38cfdb24f0978e751389415696fe15db50a90327587b21168b86b4f",
    ),
}


def requests():
    for name, sha in FILES.values():
        path = name + ".tsv"
        yield path, BASE + name.split("_")[0] + "/datasets/" + path, sha
    yield "fkfig5.jpg", FIGURE, FIGURE_HASH


def check(data, digest):
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Wrong source version")


def fetch(folder, resources=None):
    folder = folder.resolve()
    if folder.is_relative_to(ROOT):
        raise ValueError("Use external folder")
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    for name, url, digest in requests() if resources is None else resources:
        path = folder / name
        if path.is_symlink():
            raise ValueError("Refusing symbolic link")
        if path.exists():
            check(path.read_bytes(), digest)
        else:
            with urlopen(
                Request(
                    url,
                    headers={"User-Agent": "human-worldmodel/1.0 study mean replay"},
                ),
                timeout=60,
            ) as conn:
                if not conn.url.startswith("https://"):
                    raise ValueError("Expected HTTPS")
                data = conn.read(300000)
            check(data, digest)
            with path.open("xb") as stream:
                stream.write(data)
        print(name, digest, flush=True)


def clock(t):
    for anchor in (1.0, 2.0, 4.0, 24.0):
        if abs(t - anchor) <= (0.12 if anchor == 24.0 else 0.06) + 1.0e-12:
            return anchor
    return round(t, 2)


def read(folder, k):
    return read_profile(folder, *FILES[k])


def read_profile(folder, name, digest):
    raw = (folder / (name + ".tsv")).read_bytes()
    check(raw, digest)
    rows = csv.DictReader(raw.decode().splitlines(), delimiter="\t")
    record = {}
    for row in rows:
        study = name.split("_")[0]
        if (
            row.get("individual")
            or row["time_unit"] != "hr"
            or row.get("measurement_type", row.get("measurement")) != "concentration"
            or row["substance"] != "empagliflozin"
            or row["tissue"] != "plasma"
            or float(row["count"]) < 2
            or row["study"] != ("Macha2013" if study == "Macha2013d" else study)
        ):
            raise ValueError("Unexpected public profile")
        scale = {"mole/meter^3": m.MASS * 1000.0, "nmol/l": m.NM}[
            row["mean_unit"].lower()
        ]
        hour = clock(float(row["time"]))
        value = float(row["mean"] or 0.0) * scale
        if not (0.0 < hour <= 24.0 and value > 0.0 and math.isfinite(value)):
            continue
        if hour in record:
            raise ValueError("Ambiguous measurement")
        record[hour] = value
    return dict(sorted(record.items()))


def combination(folder):
    # Black squares in PMC12931065 Fig 5 (794 x 522). The black two-hour
    # symbol is obscured. 16 h absent. 24 h below the HPLC LLOQ of 50 ng/mL.
    check((folder / "fkfig5.jpg").read_bytes(), FIGURE_HASH)
    return {
        t: 1000.0 * (449.5 - y) / (449.5 - 13.5)
        for t, y in [
            (0.5, 297),
            (1.0, 240),
            (1.5, 191),
            (3.0, 319),
            (4.0, 341),
            (8.0, 367),
            (12.0, 393),
        ]
    }


def study(folder):
    rows = {k: read(folder, k) for k in FILES}
    rows["triple"] = combination(folder)
    # Two panels, same study arm and clock. Give each reading half the
    # weight, then count that reference group just once.
    a, b = rows["rif0"], rows["prob0"]
    if a.keys() != b.keys():
        raise ValueError("Shared reference schedule")
    rows["shared"] = {t: (v + b[t]) * 0.5 for t, v in a.items()}
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    fetch(parser.parse_args().folder)
