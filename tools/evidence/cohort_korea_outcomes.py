"""Read numerical week-24 outcomes in Lee (2026) and Lim (2026).

Figure entries are transcriptions of printed numbers. File checks protect
the versions used for these transcriptions, not their interpretation.
See EXPOSURE_COHORT_KOREA.md for the transcription checks and estimands.
"""

from __future__ import annotations

import re
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

from . import cohort_korea_sources as src

# Primary files are already pinned by cohort_korea_sources. Include the
# labelled figures, but never copy article assets into the repository.
IMAGES = {
    "DOM-28-2027-g003.jpg": (
        src.LEE,
        "33884a6674b8e1e98c08db76e1287b28af45d031c1aa67f06b979a69abc0d672",
    ),
    "DOM-28-4847-g001.jpg": (
        src.LIM,
        "b427d0b79beaa7b79ee1bb7cad2237b90774c31ac6bcaa3156e6262c15cace29",
    ),
    "word/media/image3.png": (
        src.LIM,
        "f5053c48efc56ee1f3017c5c46085b203eca98ba6f3efefdb4d568493251b3ae",
    ),
}
DOSES = ("10", "25")
# Left to right in each active comparison, strictly less than each target.
FIGURES = {
    src.LEE: {
        "7.0": ("3", "47.4", "43.1", "21.4"),
        "6.5": ("3", "21.1", "17.2", "3.6"),
    },
    src.LIM: {
        "7.0": ("1G", "53.95", "55.41", "25.00"),
        "6.5": ("S3A", "18.42", "13.51", "6.58"),
    },
}
# Fig 1C and D. Direct difference at 25 mg in C differs from subtraction
# of the displayed changes by 0.01 pp. Use the printed difference.
STRATA = {
    "lower": {
        "figure": "1D",
        "arm_changes": {"10": -0.49, "25": -0.53, "control": -0.05},
        "differences": {"10": -0.44, "25": -0.48},
        "se": {"10": 0.13, "25": 0.13},
    },
    "upper": {
        "figure": "1C",
        "arm_changes": {"10": -1.34, "25": -1.51, "control": -0.60},
        "differences": {"10": -0.74, "25": -0.92},
        "se": {"10": 0.27, "25": 0.27},
    },
}


def verify_image(folder, name, *, download=False):
    if name not in IMAGES:
        raise ValueError("Unknown source image")
    k, digest = IMAGES[name]
    pmc, _, _, supp = src.PAPERS[k]
    if name.startswith("word/"):
        with ZipFile(BytesIO(src.checked(folder, supp))) as z:
            data = z.read(name)
    else:
        path = (Path(folder) / name).resolve()
        if path.is_relative_to(src.ROOT):
            raise ValueError("Use a directory outside the checkout")
        if not any(
            g.get("{http://www.w3.org/1999/xlink}href") == name
            for g in src.article(folder, k).findall("body//fig/graphic")
        ):
            raise ValueError("Figure missing from article")
        if path.exists():
            data = path.read_bytes()
        elif download:
            with urlopen(f"{src.PM}{pmc}/{name}", timeout=60) as response:
                data = response.read(2_000_000)
            if sha256(data).hexdigest() != digest:
                raise ValueError("Review the changed image")
            with path.open("xb") as stream:
                path.chmod(0o600)
                stream.write(data)
        else:
            raise FileNotFoundError(name)
    if sha256(data).hexdigest() != digest:
        raise ValueError("Review the changed image")


def rates(k):
    return {
        level: {"figure": fig, "printed_percent": {"control": p, "10": ten, "25": high}}
        for level, (fig, ten, high, p) in FIGURES[k].items()
    }


def difference(point, low, high):
    x, a, b = map(float, (point, low, high))
    if not a < x < b:
        raise ValueError("Unexpected 95% interval")
    return {"estimate": x, "ci95": [a, b]}


def adjusted_lee(p, unit):
    token = "%" if unit == "a1c" else " mg/dL"
    if not all(
        t in p
        for t in (
            "week 24",
            "10 and 25 mg",
            "placebo",
            "adjusted mean differences",
            "HbA1c" if unit == "a1c" else "FPG",
        )
    ):
        raise ValueError("Unexpected Lee endpoint")
    number = r"(-?[0-9]+\.[0-9])"
    values = re.findall(
        number + token + r" \(95% CI " + number + ", " + number + ";",
        re.sub("− *", "-", p),
    )
    if len(values) != 2:
        raise ValueError("Expected two adjusted comparisons")
    return {
        "differences": dict(zip(DOSES, [difference(*v) for v in values], strict=True))
    }


def ls_diff(value):
    number = r"(-?[0-9]+\.[0-9]{2})"
    m = re.fullmatch(
        number + r" \[" + number + ", " + number + r"\]",
        value.replace("−", "-").replace("–", "-"),
    )
    if not m:
        raise ValueError("Missing least squares contrast")
    return difference(*m.groups())


def lim_table(rows):
    if rows[0] != ["", "E10 (N = 76)", "E25 (N = 74)", "Placebo (N = 76)"]:
        raise ValueError("Unexpected analysis set or dose order")
    result = {}
    for unit, j, label in (("a1c", 1, "HbA1c, %"), ("fpg", 5, "FPG, mg/dL")):
        if (rows[j][0], rows[j + 1][0], rows[j + 2][0], rows[j + 2][-1]) != (
            label,
            "LS mean ± SE",
            "LS mean difference [95% CI]",
            "",
        ):
            raise ValueError("Unexpected Table 2 field or units")
        changes = {}
        for key, v in zip((*DOSES, "control"), rows[j + 1][1:], strict=True):
            m = re.fullmatch(
                r"(-?[0-9]+\.[0-9]{2}) ± ([0-9]+\.[0-9]{2})", v.replace("−", "-")
            )
            if not m or float(m[2]) <= 0:
                raise ValueError("Missing LS change or SE")
            changes[key] = {"estimate": float(m[1]), "se": float(m[2])}
        effects = {d: ls_diff(v) for d, v in zip(DOSES, rows[j + 2][1:-1], strict=True)}
        for d, eff in effects.items():
            if (
                abs(
                    changes[d]["estimate"]
                    - changes["control"]["estimate"]
                    - eff["estimate"]
                )
                > 0.01501
            ):
                raise ValueError("Contrast inconsistent with arm changes")
        result[unit] = {"changes": changes, "differences": effects}
    return result


def extract(folder, *, download=False):
    for name in src.links():
        src.checked(folder, name, download=download)
    for name in IMAGES:
        verify_image(folder, name, download=download)
    result = {}
    for k, (pmc, pmid, doi, _) in src.PAPERS.items():
        root = src.article(folder, k)
        efficacy = root.findall("body/sec")[2].findall("sec")[1]
        paragraphs = [src.text(a) for a in efficacy.findall("p")]
        methods = src.text(root.findall("body/sec")[1])
        if k == src.LEE:
            if (
                "LOCF" not in methods
                or "Figure 3" not in paragraphs[2]
                or "<7% or <6.5% at week 24" not in paragraphs[2]
            ):
                raise ValueError("Changed Lee analysis")
            endpoints = {
                u: adjusted_lee(paragraphs[i], u) for u, i in (("a1c", 0), ("fpg", 2))
            }
            analysis = "FAS, ANCOVA for primary, LOCF"
            n = {"control": 56, "10": 57, "25": 58}
        else:
            caption = src.text(efficacy.find("fig/caption"))
            s2 = src.cell(src.supplement(folder, k).findall("{*}tbl")[1])
            if (
                "MMRM" not in methods
                or "(< 8.0%, ≥ 8.0%)" not in methods
                or "(≥ 8.0%)" not in caption
                or "(< 8.0%)" not in caption
                or "(G) achievement" not in caption
                or "not achieving the target" not in s2
                or "Figure S3A" not in paragraphs[2]
                or f"Week 24 ({FIGURES[k]['7.0'][1]}% for E10 and {FIGURES[k]['7.0'][2]}% for E25)"
                not in paragraphs[2]
            ):
                raise ValueError("Changed Lim analysis")
            table = root.findall("body//table-wrap")[1]
            endpoints = lim_table(
                [[src.text(c) for c in row] for row in table.findall(".//tr")]
            )
            endpoints["a1c_strata"] = STRATA
            analysis = "FAS, MMRM for continuous, missing target treated as nonresponse"
            n = {"control": 76, "10": 76, "25": 74}
        result[k] = {
            "doi": doi,
            "pmid": pmid,
            "pmc": pmc,
            "analysis": analysis,
            "week": 24,
            "n": n,
            "rates": rates(k),
            **endpoints,
        }
    return result
