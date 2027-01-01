"""Baseline-only inputs for a retrospective comparison of registered trials.

Arm labels, weeks and selection rules are specified in the locked plan.
No endpoint measurements, contrasts, tests or participant flow are read.
"""

from __future__ import annotations

import json
from dataclasses import dataclass

from . import cohort_sources as src

PLAN = "feea37abe2116a11ab678f1ef78705fb641ca94f"
FIT = "233c38d3349caa101f5dc4964bd919b7e0e224ee"
BARON = (
    "NCT00558571",
    "NCT00749190",
    "NCT00789035",
    "NCT00885118",
    "NCT01011868",
    "NCT01159600",
    "NCT01164501",
    "NCT01177813",
    "NCT01210001",
    "NCT01924767",
)
STEP = "NCT02182830"


@dataclass(frozen=True)
class Protocol:
    weeks: int
    a1c: tuple[float, float]
    arms: tuple[int, ...] = (10, 25)
    age: tuple[int, int] = (20, 79)
    bmi: tuple[float, float] = (18, 48)
    min_gfr: int = 45
    max_fpg: int = 260
    metformin: bool = False
    stepped: bool = False


STUDIES = {
    "NCT01193218": Protocol(12, (7, 10), min_gfr=60, max_fpg=240),
    "NCT01306214": Protocol(18, (7.5, 10), max_fpg=240),
    "NCT01370005": Protocol(12, (7, 10), max_fpg=240),
    "NCT01649297": Protocol(16, (7, 10), bmi=(18, 45), max_fpg=240, metformin=True),
    "NCT01734785": Protocol(24, (8, 10.5), bmi=(18, 45), metformin=True),
    "NCT02453555": Protocol(24, (7.5, 10), arms=(10,), bmi=(18, 40)),
    "NCT02589639": Protocol(16, (7.5, 10), age=(20, 74), bmi=(22, 40)),
    "NCT03351478": Protocol(26, (7, 11), arms=(25,), bmi=(20, 45)),
    "NCT04233801": Protocol(24, (7.5, 11), age=(20, 75), bmi=(18.5, 45)),
    "NCT04531462": Protocol(52, (7, 10), arms=(10,), age=(65, 79), bmi=(22, 48)),
    STEP: Protocol(24, (7, 11), arms=(25,), stepped=True),
}
PRIMARY = tuple(k for k in STUDIES if k != STEP)
ADDITIONAL = {
    STEP: {
        "a1c": (4, "Baseline hemoglobin A1c (HbA1c) [%]", "percentage of HbA1c"),
        "egfr": (
            5,
            "Baseline estimated glomerular filtration rate (eGFR)",
            "mL/min/1.73m²",
        ),
    },
    "NCT02589639": {
        "a1c": (3, "Baseline glycosylated haemoglobin A1c (HbA1c) [%]", "% of HbA1c")
    },
    "NCT03351478": {"a1c": (4, "Hemoglobin A1c (HbA1c)", "percentage of HbA1c")},
    "NCT04233801": {
        "a1c": (
            3,
            "Glycosylated haemoglobin A1c (HbA1c)",
            "Percentage of glycosylated hemoglobin",
        ),
        "duration": (4, "Time since diagnosis of diabetes", "Years"),
    },
    "NCT04531462": {
        "a1c": (
            4,
            "Percentage of glycated haemoglobin (HbA1c)",
            "Percentage of glycated haemoglobin",
        )
    },
}


def check():
    if {k + ".json" for k in STUDIES} != set(src.HASHES["trials"]) or set(
        STUDIES
    ) & set(BARON):
        raise ValueError("Trial overlap or missing record")


def record(folder, k):
    if k not in STUDIES:
        raise ValueError("Trial outside plan")
    obj = json.loads(src.checked(folder, "trials", k + ".json"))
    if obj["protocolSection"]["identificationModule"]["nctId"] != k:
        raise ValueError("Unexpected trial identifier")
    return obj["resultsSection"]


def single(items):
    v = list(items)
    if len(v) != 1:
        raise ValueError("Expected exactly one registered field")
    return v[0]


def measure(module, ix, title, unit, category=None):
    group = single(g["id"] for g in module["groups"] if g["title"] == "Total")
    m = module["measures"][ix]
    if (
        m["title"] != title
        or m["unitOfMeasure"].lower() != unit.lower()
        or m["paramType"] != ("MEAN" if category is None else "COUNT_OF_PARTICIPANTS")
    ):
        raise ValueError("Unexpected baseline field")
    cls = single(m["classes"])
    row = single(
        a
        for a in cls["categories"]
        if a.get("title") == category or (not a.get("title") and category is None)
    )
    return float(
        single(v["value"] for v in row["measurements"] if v["groupId"] == group)
    )


def extract(folder):
    check()
    result = {}
    for k in STUDIES:
        b = record(folder, k)["baselineCharacteristicsModule"]
        female, male = (
            measure(b, 1, "Sex: Female, Male", "Participants", key)
            for key in ("Female", "Male")
        )
        age = measure(b, 0, "Age, Continuous", "years")
        if (
            not 20 <= age <= 79
            or min(female, male) <= 0
            or not all(v.is_integer() for v in (female, male))
        ):
            raise ValueError("Invalid baseline demographics")
        result[k] = {
            "n": int(female + male),
            "targets": {
                "age": age,
                "female": female / (female + male),
                **{
                    key: measure(b, *info)
                    for key, info in ADDITIONAL.get(k, {}).items()
                },
            },
        }
    return result
