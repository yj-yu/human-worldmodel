"""Non-persistent synthetic cohort reports for the command line or notebooks."""

from __future__ import annotations

from hashlib import sha256

import numpy as np

from . import generator as g
from . import intersections as cross
from . import parallel as trial
from . import response as r
from . import screening as screen

NOTICE = "Synthetic research model of empagliflozin. No validated individual, subgroup, safety or dosing predictions."


def distribution(values):
    p10, median, p90 = np.quantile(values, [0.1, 0.5, 0.9])
    return {
        "mean": float(np.mean(values)),
        "p10": float(p10),
        "median": float(median),
        "p90": float(p90),
    }


def paired(y, mask):
    n = int(mask.sum())
    if not n:
        return {"n": 0}
    return {
        "n": n,
        "below_4": int(np.sum(y["a1c"][mask] < 4)),
        "delta_a1c_pp": distribution(y["delta_a1c"][mask]),
        "delta_fpg_mg_dl": distribution(y["delta_fpg"][mask]),
        "auc_ss_ng_h_ml": distribution(y["auc"][mask]),
    }


def cohort(
    *,
    n=500,
    seed=1245,
    low=20,
    high=79,
    female_share=None,
    mix=None,
    mode="joint",
    mg=10,
    weeks=24,
    background="none",
    smoking="never",
    variable=True,
    measured=False,
    arms=None,
    scheme="simple",
    sd=trial.REFERENCE_SD,
    draw=1,
    preset=None,
    filters=None,
    reported=False,
    open_bmi=None,
    intersections=False,
):
    """Compare matched effects and optionally randomized arms. No store input.

    Up to 250,000 synthetic adults for paired summaries and 5,000 for
    the finite allocation experiment. A size of 2 or 3 for arms adds a
    separate parallel trial to the paired report. With a screen, n counts
    candidates. Each passing candidate keeps all their original innovations.
    """
    if not isinstance(intersections, bool):
        raise TypeError("Expected boolean intersections")
    if arms is not None:
        g.integer(arms, 2, 3, "arms")
        g.integer(n, arms, trial.MAX_N, "n")
        if scheme not in trial.SCHEMES:
            raise ValueError("Unknown randomization scheme")
        r.number(sd, 0, 2, "endpoint SD")
        g.integer(draw, 1, trial.DRAWS, "draw")
    elif scheme != "simple" or sd != trial.REFERENCE_SD or draw != 1:
        raise ValueError("Select two or three parallel arms first")
    if not r.protocol(mg):
        raise ValueError("Use one of the two active research protocols")
    restricted = (
        preset is not None
        or filters is not None
        or reported is not False
        or open_bmi is not None
    )
    rule = screen.make(preset, filters, reported=reported, open_bmi=open_bmi)
    q = g.generate(
        n=n,
        seed=seed,
        low=low,
        high=high,
        female_share=female_share,
        mix=mix,
        mode=mode,
    )
    # Freeze membership on baseline traits before evaluating any outcomes.
    all_rows = np.ones(n, dtype=bool)
    keep, review = screen.audit(rule, q) if restricted else (all_rows, None)
    p = r.parameters(
        q, background=background, smoking=smoking, variable=variable, measured=measured
    )
    y = r.response(p, mg, weeks)
    age = q["age"]
    masks = {
        "age": {
            "20-44": age < 45,
            "45-64": (age >= 45) & (age < 65),
            "65-79": age >= 65,
        },
        "recorded_sex": {"F": q["female"], "M": ~q["female"]},
        "us_survey_group": {k: q["group"] == i for i, k in enumerate(g.GROUPS)},
    }
    if mix is not None and not isinstance(mix, str):
        mix = [float(x) for x in mix]
    record = {
        "schema": "hwm.cohort.v1",
        "notice": NOTICE,
        "generator_sha256": sha256(g.FILE.read_bytes()).hexdigest(),
        "recruitment": {
            "seed": int(seed),
            "n": int(n),
            "low": int(low),
            "high": int(high),
            "female_share": None if female_share is None else float(female_share),
            "mix": mix,
            "mode": mode,
        },
        "protocol": {
            "study_mg": int(mg),
            "weeks": float(weeks),
            "background": background,
            "smoking": smoking,
            "random_effects": variable,
            "direct_fpg": measured,
        },
        "paired": paired(y, keep),
        "strata": {
            k: {lab: paired(y, mask & keep) for lab, mask in groups.items()}
            for k, groups in masks.items()
        },
    }
    if restricted:
        record["screening"] = {
            **review,
            "all": paired(y, all_rows),
            "excluded": paired(y, ~keep),
            "strata": {
                level: {
                    k: {"candidates": int(z.sum()), "eligible": int((z & keep).sum())}
                    for k, z in bands.items()
                }
                for level, bands in masks.items()
            },
        }
    if intersections:
        record["intersections"] = cross.summarize(
            {k: col[keep] for k, col in q.items()} if restricted else q,
            mg=mg,
            weeks=weeks,
            background=background,
            smoking=smoking,
            variable=variable,
            measured=measured,
        )
    if arms is not None:
        if int(keep.sum()) < arms:
            record["parallel_unavailable"] = (
                "Too few eligible candidates to fill the requested arms"
            )
            return record
        selected = {k: col[keep] for k, col in q.items()} if restricted else q
        model = {k: col[keep] for k, col in p.items()} if restricted else p
        if restricted:
            try:
                trial.blocks(selected, scheme, arms)
            except ValueError as exc:
                record["parallel_unavailable"] = str(exc)
                return record
        record["parallel"] = trial.run(
            selected,
            model,
            candidates=np.flatnonzero(keep) if restricted else None,
            seed=seed,
            mg=mg,
            weeks=weeks,
            arms=arms,
            scheme=scheme,
            sd=sd,
            draw=draw,
        )
    return record


def describe(report):
    a = report["protocol"]
    d = report["recruitment"]
    lines = [
        NOTICE,
        f"n={d['n']}   seed={d['seed']}   ages {d['low']}–{d['high']}   {d['mode']}   {a['study_mg']} mg vs placebo at week {a['weeks']:g}",
        "Paired model means     n       HbA1c (pp)     FPG (mg/dL)    AUCss (ng·h/mL)",
    ]

    def add(label, v):
        if not v["n"]:
            return
        lines.append(
            f"{label:18s} {v['n']:>6} {v['delta_a1c_pp']['mean']:14.3f} {v['delta_fpg_mg_dl']['mean']:15.1f} {v['auc_ss_ng_h_ml']['mean']:18.1f}"
        )

    if "screening" in report:
        w = report["screening"]
        label = w["preset"] or "Custom"
        precision = "reported" if w["reported"] else "continuous"
        lines.insert(
            2,
            f"Numerical screen {label} ({precision})   {w['eligible']}/{w['candidates']} pass   {w['overlap']} fail multiple rules",
        )
        add("Candidates", w["all"])
        add("Excluded", w["excluded"])
        add("Eligible", report["paired"])
    else:
        add("All", report["paired"])
    for rows in report["strata"].values():
        for label, v in rows.items():
            add(label, v)
    lines.append(
        "US survey labels affect sampling only. Values for strata with fewer than 30 synthetic profiles may be unstable."
    )
    if "screening" in report:
        w = report["screening"]
        for name, v in w["reasons"].items():
            if v["any"]:
                lines.append(
                    f"{name} outside limits   {v['any']} total   {v['only']} alone   {v['share']:.2f} equally shared"
                )
        for level in w["strata"].values():
            lines.append(
                "   ".join(
                    f"{k} {v['eligible']}/{v['candidates']}"
                    for k, v in level.items()
                    if v["candidates"]
                )
            )
    if "intersections" in report:
        lines.extend(cross.describe(report["intersections"]))
    if "parallel_unavailable" in report:
        lines.append(report["parallel_unavailable"])
    if report["paired"].get("below_4"):
        lines.append(
            f"Retained {report['paired']['below_4']} simulated HbA1c values below 4%. These may be implausible."
        )
    if "parallel" in report:
        p = report["parallel"]
        lines.extend(
            [
                f"Randomization {p['scheme']}   allocation {p['draw']}/{p['draws']}   hypothetical background SD {p['background_sd']:g} pp",
                "Contrast (mg)    assigned      paired    allocation SD    simulated P2.5 to P97.5 (pp)",
            ]
        )
        for label, v in p["contrasts"].items():
            lo, _, hi = v["p025_p50_p975"]
            lines.append(
                f"{label:14s}{v['estimate']:>11.3f} {v['paired']:>11.3f} {v['allocation_sd']:>16.3f} {lo:>15.3f} to {hi:.3f}"
            )
        lines.append(
            "Reassignments of these fixed participants only. The ranges do not estimate clinical uncertainty."
        )
    return "\n".join(lines)
