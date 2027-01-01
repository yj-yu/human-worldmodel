"""Render the rate reports' numeric tables directly from reviewed archives.

Keep narrative, units and notes at the source. Do not round at an
intermediate precision in one report then reuse the printed numbers.
"""

from __future__ import annotations

import argparse
import re
from difflib import unified_diff

from tools.evidence import cohort_rates_paper as r

ROOT = r.old.HERE


def historical(x):
    details = []
    for key, design in x["rates"]["designs"].items():
        if key in r.NAMES:
            continue
        y0, x0 = r.rate(design, "control")
        for dose in r.DOSES[1:]:
            if dose not in design["n"]:
                continue
            y1, x1 = r.rate(design, dose)
            details.append(
                (
                    key,
                    dose,
                    r.n(y1 - y0),
                    r.n(x1 - x0),
                    r.sig((x1 - x0) - (y1 - y0)),
                    r.sig(x0 - y0),
                    r.sig(x1 - y1),
                )
            )
    scenarios = x["threshold_score"]["scenarios"]
    s = scenarios["primary"]["summary"]
    main = []
    for m, t in s.items():
        row = t["contrast"]
        main.append(
            (
                m.title(),
                number(row["mae"]),
                r.sig(row["bias"], 3),
                number(row["rmse"]),
                number(t["arms"]["mae"]),
                number(t["active"]["mae"]),
            )
        )
    drop = [
        (key, *(number(s[m]["drop_mae"][key]) for m in r.METHOD))
        for key in s["linked"]["drop_mae"]
    ]
    conditions = {
        "primary": "As planned",
        "exact": "SD 0",
        "narrow": "SD 0.30",
        "wide": "SD 1.00",
        "fall": "Drift −0.20",
        "rise": "Drift +0.20",
        "replication": "New seed",
        "pooled": "Pooled recruitment",
        "measured": "Measured fasting glucose",
    }
    sens = []
    for key, label in conditions.items():
        t = scenarios[key]["summary"]
        sens.append(
            (
                label,
                *(number(t[m]["contrast"]["mae"]) for m in r.METHOD),
                number(t["linked"]["arms"]["mae"]),
            )
        )
    return {
        "Study | mg | Observed gap": details,
        "Method | Gap MAE": main,
        "Study excluded |": drop,
        "Assumption | Linked": sens,
    }


def number(z):
    return r.n(z, 3)


def score(x):
    a = x["korea_score"]
    primary = a["primary"]["7.0"]["summary"]
    rates = []
    changes = []
    for key, label in r.NAMES.items():
        design = x["rates"]["designs"][key]
        digits = 1 if key == r.LEE else 2
        for dose in r.DOSES:
            parts = []
            for limit in ["7.0", "6.5"]:
                y, v = r.rate(design, dose, limit)
                _, t = r.rate(design, dose, limit, branch="trained")
                parts += [
                    a["observed"][key]["rates"][limit]["printed_percent"][dose] + "%",
                    r.sig(v - y, 3),
                    r.sig(t - y, 3),
                ]
            rates.append((label, arm(dose), *parts))
            if dose == "control":
                continue
            row = []
            for k, dec in (("a1c", 3), ("fpg", 2)):
                model, obs, lo, hi = design["continuous"][dose][k]
                row += [ci(obs, lo, hi, digits), r.n(model, dec)]
            changes.append((label, dose, *row))

    metrics = []
    for branch in ("original", "trained", "shifts", "scale"):
        for key, label in {**r.NAMES, "overall": "Both"}.items():
            name = f"{label} {branch}"
            if branch in ("shifts", "scale"):
                if key != "overall":
                    continue
                name = "Shifts only" if branch == "shifts" else "SD only"
            t = primary[branch][key]
            z = t["arms"]
            metrics.append(
                (
                    name,
                    number(z["mae"]),
                    r.sig(z["bias"], 3),
                    number(z["rmse"]),
                    *(number(t["gaps"][k]["mae"]) for k in r.METHOD),
                )
            )

    groups = []
    for dose, record in a["a1c_strata"][r.LIM].items():
        row = []
        for side in ("lower", "upper"):
            se = a["observed"][r.LIM]["a1c_strata"][side]["se"][dose]
            row += [
                f"{r.n(record[side]['observed'])} ± {r.n(se)}",
                number(record[side]["predicted"]),
            ]
        diff = record["upper_minus_lower"]
        groups.append(
            (arm(dose), *row, f"{r.n(diff['observed'])} / {number(diff['predicted'])}")
        )

    scenarios = {
        "primary": "Primary",
        "means": "Means and renal margin",
        "screen": "Screen only",
        "replication": "New seed",
        "pooled": "Pooled generator",
        "measured": "Direct FPG",
    }
    sens = []
    for key, name in scenarios.items():
        row = a["summary"][key]
        cont = row["continuous"]
        vals = []
        for branch in ("original", "trained"):
            stats = (
                primary[branch]["overall"] if key == "primary" else row["7.0"][branch]
            )
            vals.append(
                number(stats["arms"]["mae"])
                + " / "
                + number(stats["gaps"]["linked"]["mae"])
            )
        sens.append(
            (
                name,
                number(cont["a1c"]["linked"]["mae"]),
                r.n(cont["fpg"]["linked"]["mae"]),
                *vals,
            )
        )
    return {
        "Study | Arm | Observed": rates,
        "<7% | Arm MAE": metrics,
        "Study | mg | Observed HbA1c": changes,
        "Lim | <8% observed": groups,
        "Scenario | HbA1c": sens,
    }


def arm(d):
    return "Control" if d == "control" else d + " mg"


def ci(y, lo, hi, digits=2):
    return f"{r.n(y, digits)} [{r.n(lo, digits)}, {r.n(hi, digits)}]"


def diagnostics(x):
    a = x["korea_diagnostics"]
    bands = []
    for key, name in r.NAMES.items():
        for d in r.DOSES:
            row = a["band_percent"][key][d]
            label = (
                f"[{name} 2026](https://doi.org/{x['korea_score']['observed'][key]['doi']})"
                if d == "control"
                else name
            )
            bands.append(
                (
                    label,
                    arm(d),
                    *(r.pct(row[k]) for k in ("observed", "original", "trained")),
                )
            )
    centered = []
    for d in r.DOSES:
        t = a["lim_location_percent"][d]
        for level in ("7.0", "6.5"):
            centered.append(
                (
                    arm(d),
                    "<7%" if level == "7.0" else "<6.5%",
                    *(
                        r.pct(t[k][level]["predicted"])
                        for k in ("original", "control_change", "arm_change")
                    ),
                    r.pct(t["original"][level]["observed"]),
                )
            )
    effects = []
    gradients = []
    for key, labels in {
        "sex": ("Male", "Female", "Female minus male"),
        "age": ("<65 years", "≥65 years", "≥65 minus <65"),
        "bmi": ("BMI ≥25", "BMI <25", "BMI <25 minus ≥25"),
    }.items():
        cut = a["subgroup_pp"][key]
        for label, v, m in zip(labels[:2], a["s3"][key], cut["cells"], strict=True):
            effects.append(
                (
                    label,
                    f"{v['active']} / {v['control']}",
                    ci(v["estimate"], *v["ci95"]),
                    number(m["pooled"]["predicted"]),
                )
            )
        row = cut["second_minus_first"]
        gradients.append(
            (
                labels[2],
                r.sig(row["observed"], 3),
                r.sig(row["predicted"], 3),
                r.sig(cut["equal_mix"], 3),
                " to ".join(r.sig(v, 3) for v in cut["allocation_range"]),
            )
        )
    return {
        "Study | Group": bands,
        "Arm | Target": centered,
        "Subgroup | Active": effects,
        "Difference between effects": gradients,
    }


def render(text, tables):
    for label, rows in tables.items():
        header, past, md = next(
            (
                (m[1], m[2], m[0])
                for m in re.finditer(
                    r"^(\| [^\n]+\|\n\|[-:|]+\|\n)((?:\| [^\n]+\|\n)+)",
                    text,
                    flags=re.MULTILINE,
                )
                if m[1].startswith("| " + label)
            ),
            (None, None, None),
        )
        if not header or text.count(md) != 1 or len(rows) != past.count("\n"):
            raise ValueError(f"Review table structure for {label}")
        lines = []
        for row in rows:
            if len(row) + 1 != header.splitlines()[0].count("|"):
                raise ValueError(label)
            lines.append("| " + " | ".join(row) + " |\n")
        text = text.replace(md, header + "".join(lines))
    return text


def reports():
    x = r.read()
    for name, make in (
        ("THRESHOLD", historical),
        ("KOREA", score),
        ("KOREA_DIAGNOSTICS", diagnostics),
    ):
        f = ROOT / ("EXPOSURE_COHORT_" + name + ".md")
        yield f, render(f.read_text(), make(x))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    changed = False
    for f, new in list(reports()):
        raw = f.read_text()
        if new != raw:
            print(
                "".join(
                    unified_diff(
                        raw.splitlines(True),
                        new.splitlines(True),
                        fromfile=f.name,
                        tofile="computed",
                        n=0,
                    )
                )
            )
            if args.write:
                f.write_text(new)
            changed = True
    if changed and not args.write:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
