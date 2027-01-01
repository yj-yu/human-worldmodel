"""Check aggregate SAFE-PAK tables or export unrounded model errors to CSV.

The CSV is long-format with one row per endpoint, arm, model and analysis
set. Repeated lab sensitivities are post hoc, not independent cohorts.
This module cannot access individual patient records.
"""

from __future__ import annotations

import argparse
import csv
import sys
from difflib import unified_diff

from tools.evidence import cohort_followup_paper as p
from tools.evidence import cohort_rates_tables as tables
from tools.evidence import cohort_safepak_rates as rates

FILE = p.old.HERE / "EXPOSURE_COHORT_SAFEPAK.md"
MODELS = {
    "other_mean": "Mean of other participants in arm",
    "simple": "Baseline HbA1c and assignment",
    "full": "All 11 features and assignment",
    "offset": "All features, assignment and fixed simulated offset",
    "visit": "All features, assignment and week 12 HbA1c",
    "last": "Carry week 12 forward",
    "update": "Week 12 with simulated remaining change",
}
SUBGROUPS = {
    "larger_model_effect": "Larger simulated reduction",
    "female": "Female",
    "age_ge55": "Age ≥55 years",
    "a1c_ge8": "Baseline HbA1c ≥8%",
    "fpg_ge140": "Fasting glucose ≥140 mg/dL",
    "bmi_ge30": "BMI ≥30",
    "egfr_lt90": "eGFR <90",
}
EXCLUSIONS = {
    "all": "None",
    "all_18": "All 18 equal",
    "both_plus_13": "Both glucose fields and ≥13 others equal",
    "both": "HbA1c and fasting glucose equal",
}
UNITS = {"a1c": "pp", "fpg": "mg/dL"}
AMOUNTS = (
    "baseline",
    "common",
    "equal",
    "ten",
    "twenty_five",
    "measured",
    "no_background",
)


def reports(b, s):
    y = p.visit(s)
    study = p.profile_sets(s)
    obs, learned = p.error_sets(study["all"])

    def both(title, items, field="n"):
        return (title, *(str(n) for n in p.both(items, field)))

    people = [
        both("Enrolled", b["baseline"]),
        both(
            "Week 24 measurement before input screen",
            s["audit"]["before_screen"]["a1c"]["cells"],
        ),
        both("Supported baseline", b["analysis"]),
        both("Supported with week 12 measurement", p.visit(s, 12)["cells"]),
        both("Supported with week 24 measurement", y["cells"]),
        both("Both visits and supported", obs),
    ]
    outcomes = []
    errors = []
    for k, lab, d in (("a1c", "HbA1c", 3), ("fpg", "Fasting", 2)):
        for w in (12, 24):
            item = p.visit(s, w, k)
            outcomes.append(
                (
                    str(w),
                    lab + " " + UNITS[k],
                    *(p.sig(m, d) for m in p.both(item["cells"], "change")),
                    p.sig(item["contrast"], d) + " " + p.interval(item, d),
                    p.sig(b["predictions"]["equal"][str(w)][k], d),
                )
            )
        estimates = p.visit(s, 24, k)["cells"]["active"]["models"]
        errors.append(
            (
                lab + " MAE " + UNITS[k],
                *(p.n(estimates[name]["mae"], d) for name in AMOUNTS),
            )
        )
    groups = []
    for k, lab in SUBGROUPS.items():
        g = s["gradients"][k]
        groups.append((lab, p.sig(g["model"]), p.sig(g["observed"]), p.interval(g)))
    fits = []
    for k, lab in MODELS.items():
        items = obs if k in {"last", "update"} else learned
        fits.append((lab, *(p.n(items[a]["models"][k]["mae"], 3) for a in p.ARMS)))
    sensitivities = []
    for key, label in EXCLUSIONS.items():
        scenario = study[key]
        f = scenario["followup"]["a1c"]
        counts = " / ".join(map(str, p.both(f, "n")))
        sensitivities.append(
            (
                label,
                counts,
                p.n(f["active"]["models"]["original"]["mae"], 3),
                *(p.n(f[a]["models"]["last"]["mae"], 3) for a in p.ARMS),
                p.sig(scenario["contrast"]["contrast"]),
            )
        )

    def percentages(u):
        return tuple(f"{k} / {n} ({p.pct(k / n)})" for k, n in (u[a] for a in p.ARMS))

    hits = [
        (str(w), *percentages(rates.BEFORE[w]), *percentages(rates.AFTER[w]))
        for w in rates.PUBLISHED
    ]
    return {
        "Participants": people,
        "Visit | Measurement": outcomes,
        "A, week 24": errors,
        "First group vs complement": groups,
        "Information for 24-week HbA1c": fits,
        "Exclusion": sensitivities,
        "Week | Before A": hits,
    }


def metrics(s, stream):
    writer = csv.writer(stream, lineterminator="\n")
    writer.writerow(
        (
            "dataset_doi",
            "excluded_if_equal",
            "endpoint",
            "week",
            "arm",
            "method",
            "n",
            "error_unit",
            "bias",
            "mae",
            "rmse",
        )
    )

    def write(label, k, w, cell, arm, method):
        values = cell["models"][method]
        writer.writerow(
            (
                s["source"],
                label,
                k,
                w,
                arm,
                method,
                cell["n"],
                UNITS[k],
                *(values[stat] for stat in ("bias", "mae", "rmse")),
            )
        )

    for w, measurements in s["visits"].items():
        for k, pair in measurements.items():
            for arm, cell in pair["cells"].items():
                for method in cell["models"]:
                    write("none", k, w, cell, arm, method)
    for key, scenario in p.profile_sets(s).items():
        label = key if key != "all" else "none"
        for k, measurements in scenario["followup"].items():
            for arm, cell in measurements.items():
                for method in cell["models"]:
                    if method == "original" and key == "all":
                        # Already included in the per-visit results above.
                        continue
                    write(label, k, 24, cell, arm, method)
        for arm, cell in scenario["learned"]["cells"].items():
            for method in cell["models"]:
                write(label, "a1c", 24, cell, arm, method)


def render():
    return tables.render(FILE.read_text(), reports(*p.read()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    flags = parser.add_mutually_exclusive_group()
    flags.add_argument("--write", action="store_true")
    flags.add_argument("--csv", action="store_true")
    args = parser.parse_args()
    if args.csv:
        metrics(p.read()[1], sys.stdout)
        return
    raw = FILE.read_text()
    result = render()
    if result == raw:
        return
    print(
        "".join(
            unified_diff(
                raw.splitlines(True),
                result.splitlines(True),
                fromfile=FILE.name,
                tofile="computed",
                n=0,
            )
        )
    )
    if not args.write:
        raise SystemExit(1)
    FILE.write_text(result)


if __name__ == "__main__":
    main()
