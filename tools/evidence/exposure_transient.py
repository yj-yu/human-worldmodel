"""Can one transient hepatic loss term explain a paired plasma profile?

Group-level reanalysis. No fitted dose, participant estimate or clinical use.
The input archive contains derived numbers. The optional replay checks the
upstream release, inserts one assignment in memory, and validates the
assigned term against an independent calculation on every integration grid.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np

from . import exposure_external as x
from .exposure_train import simplify

PLAN = "dde589e6e70931cef05d044bb8034861a233f775"
OUT = Path(__file__).with_suffix(".json")
INPUTS = OUT.with_name("exposure_transient_profiles.json")
DRUG = "LI__f_oatp"
# Mori et al., CPT 2020 Fig. 1. Historical group means in µM.
# Derived from geometry of the main panel and inset, documented in the note.
HOURS = (0, 0.5, 1, 2, 4, 8, 12, 24)
MORI = (0, 9.4584, 19.8749, 15.8331, 13.7914, 7.1455, 3.2917, 0.2291)
INSET = (0, 9.4039, 19.7983, 15.7257, 13.8022, 7.1332, 3.2856, 0.2290)
K = 3.29
FREE = 0.11  # From a separate clinical study, used for sensitivity only.
# Lagged input sensitivity. Table 1, PMID 35652251 (reference covariates).
LAG, WIDTH = 0.401, 0.716
V, CL = 38.3, 6.35
LEVEL = 600 * 1000 / 822.95 / WIDTH / CL  # oral event and apparent CL
FIXED = {"control": 1.0, "released": 0.35, "zero": 0.0}
PRIMARY = "transient"
DRIVERS = {
    PRIMARY: ("linear", K),
    "log_decline": ("log", K),
    "inset": ("inset", K),
    "matched_min": ("linear", max(MORI) * 0.35 / 0.65),
    "cpi": ("linear", 0.17 / FREE),
    "cpi_low": ("linear", 0.12 / FREE),
    "cpi_high": ("linear", 0.22 / FREE),
    "total_cpi": ("linear", 1.15),
    "total_rsv": ("linear", 2.23),
    "lag": ("lag", K),
    "lag_native": ("lag", 0.345),
}
CASES = (*FIXED, *DRIVERS)
SAMPLE = (0.3, 0.6, 1, 1.5, 2, 2.5, 3, 4, 6, 8, 12, 24, 36, 48)
REGISTRY = (1 / 3, 2 / 3, *SAMPLE[2:], 72)
RETAIN = sorted(
    {0, *HOURS, *SAMPLE, *REGISTRY, 0.25, 0.75, 5, 10, 16, 20, 30, 42, 60, 96, 240}
)
DECAY = CL / V
FLUXES = ("LI__EMP2EG", "KI__EMP2EG", "KI__EMPEX", "GU__EMPABS")
MONITOR = (
    DRUG,
    *FLUXES,
    "[Cpo_emp]",
    "[Cli_plasma_emp]",
    "[Cki_plasma_emp]",
    "[Car_emp]",
)
TRACES = ("control", "released", PRIMARY, "zero")
MODEL_SOURCE = "Alejandro, Elias, Babaeva & König, Zenodo 18480677, v0.6.0, CC BY-SA 4.0. Recomputed with separate hepatic activity functions."


def forcing(driver, time):
    """Total plasma µM for an external historical event, independent of the victim."""
    h = np.asarray(time, dtype=float)
    if np.any(h < 0) or not np.all(np.isfinite(h)):
        raise ValueError("Expected nonnegative hours")
    if driver == "lag":
        duration = np.maximum(h - LAG, 0)
        return (
            -LEVEL
            * np.expm1(-DECAY * np.minimum(WIDTH, duration))
            * np.exp(-DECAY * np.maximum(duration - WIDTH, 0))
        )
    if driver not in {"linear", "inset", "log"}:
        raise ValueError("Unknown time course")
    a = INSET if driver == "inset" else MORI
    v = np.interp(h, HOURS, a)
    if driver == "log":
        v = np.where(h > 1, np.exp(np.interp(h, HOURS[2:], np.log(a[2:]))), v)
    slope = math.log(a[-1] / a[-2]) / (HOURS[-1] - HOURS[-2])
    return v * np.exp(slope * np.maximum(h - HOURS[-1], 0))


def activity(key, time):
    if key in FIXED:
        return np.full_like(time, FIXED[key], dtype=float)
    kind, ki = DRIVERS[key]
    return ki / (ki + forcing(kind, time))


def assignment(key):
    """Time-varying factor as dimensionless SBML Level 3 MathML."""
    kind, ki = DRIVERS[key]

    def num(n, unit="dimensionless"):
        return f'<cn sbml:units="{unit}">{n:.16f}</cn>'

    def f(op, *args):
        return f"<apply><{op}/>" + "".join(args) + "</apply>"

    h = f(
        "divide",
        '<csymbol encoding="text" definitionURL="http://www.sbml.org/sbml/symbols/time">time</csymbol>',
        num(60, "min"),
    )

    def dt(t):
        return f("minus", h, num(t))

    def piece(end, expr):
        return "<piece>" + expr + f("lt", h, num(end)) + "</piece>"

    def exponential(scale, rate, start):
        return f("times", num(scale), f("exp", f("times", num(rate), dt(start))))

    if kind == "lag":
        part = piece(LAG, num(0)) + piece(
            LAG + WIDTH, f("minus", num(LEVEL), exponential(LEVEL, -DECAY, LAG))
        )
        tail = exponential(LEVEL * (1 - math.exp(-DECAY * WIDTH)), -DECAY, LAG + WIDTH)
    else:
        data = INSET if kind == "inset" else MORI
        part = ""
        for i, last in enumerate(HOURS[1:]):
            start = HOURS[i]
            a, b = data[i : i + 2]
            if kind == "log" and start >= 1:
                expr = exponential(a, math.log(b / a) / (last - start), start)
            else:
                expr = f(
                    "plus", num(a), f("times", num((b - a) / (last - start)), dt(start))
                )
            part += piece(last, expr)
        tail = exponential(
            data[-1], math.log(data[-1] / data[-2]) / (HOURS[-1] - HOURS[-2]), HOURS[-1]
        )
    value = "<piecewise>" + part + "<otherwise>" + tail + "</otherwise></piecewise>"
    ratio = f("divide", num(ki), f("plus", num(ki), value))
    return (
        f'<assignmentRule variable="{DRUG}">'
        '<math xmlns="http://www.w3.org/1998/Math/MathML" xmlns:sbml="http://www.sbml.org/sbml/level3/version2/core">'
        f"{ratio}</math></assignmentRule>"
    )


def replace_activity(xml, key):
    """Alter only the declared factor and add a single rule to the pinned file."""
    tag = f'id="{DRUG}"'
    loc = "<listOfRules>"
    if (
        xml.count(tag) != 1
        or xml.count(loc) != 1
        or xml.count(DRUG) != 2
        or 'timeUnits="min"' not in xml
    ):
        raise ValueError("Source structure changed")
    i = xml.index(tag)
    before = xml[i : xml.index(">", i)]
    if before.count('constant="true"') != 1:
        raise ValueError("Expected a constant uptake factor")
    return xml.replace(
        before, before.replace('constant="true"', 'constant="false"')
    ).replace(loc, loc + assignment(key))


def cumtrap(y, t):
    """Composite trapezoid, including zero at the original time."""
    return np.r_[0, np.cumsum(0.5 * (y[1:] + y[:-1]) * np.diff(t))]


def positions(h, points):
    ids = np.searchsorted(h, points)
    if np.any(ids >= len(h)) or not np.allclose(h[ids], points, rtol=0, atol=1e-12):
        raise ValueError("Not on the simulated clock")
    return ids


def ledger(sol, h):
    """Drug mass in parent mg equivalents, fluxes in parent mg equivalents/h."""
    d = sol["detail"]

    def mg(*ids):
        return x.MW * sum(d[k] for k in ids)

    totals = {
        "oral": d["PODOSE_emp"]
        + mg("Cgu_emp", *(f"GU__emp_intestine_{n}" for n in range(5))),
        "plasma": mg(
            "Cki_plasma_emp",
            "Cli_plasma_emp",
            "Clu_plasma_emp",
            "Cgu_plasma_emp",
            "Cre_plasma_emp",
            "Car_emp",
            "Cve_emp",
            "Cpo_emp",
            "Chv_emp",
        ),
        "lung": mg("Clu_emp"),
        "other": mg("Cre_emp"),
        "deep": mg("Cre_deep_emp"),
        "conjugate": mg(*(k for k in d if k.startswith("C") and k.endswith("_eg"))),
        "urine": mg("Aurine_emp"),
        "urine_conjugate": mg("Aurine_eg"),
        "feces": mg("Afeces_emp"),
    }
    if np.max(abs(sum(totals.values()) - 10)) > 1e-7:
        raise ArithmeticError("Unassigned material")
    flux = {k: mg(k) * 60 for k in FLUXES}
    paths = {k: cumtrap(v, h) for k, v in flux.items()}
    all_conjugate = totals["conjugate"] + totals["urine_conjugate"]
    check = {
        "urine": max(abs(paths["KI__EMPEX"] - totals["urine"])),
        "conjugate": max(
            abs(paths["LI__EMP2EG"] + paths["KI__EMP2EG"] - all_conjugate)
        ),
        "absorption": max(
            abs(10 - totals["oral"] - totals["feces"] - paths["GU__EMPABS"])
        ),
    }
    return totals, flux, paths, check


def curve(key, xml, cfg, h, tight):
    if key in FIXED:
        cfg = {**cfg, DRUG: FIXED[key]}
    else:
        xml = replace_activity(xml, key)
    sol = x.replay(xml, cfg, h, tight, monitor=MONITOR)
    d = sol["detail"]
    err = float(np.max(abs(d[DRUG] - activity(key, h))))
    if err > 1e-9:
        raise ArithmeticError("Check hepatic clock")
    amounts, rates, cumulative, check = ledger(sol, h)
    plasma = sol["plasma"]
    auc = cumtrap(plasma, h)
    i = positions(h, RETAIN)
    j = positions(h, REGISTRY)
    stop = positions(h, [240])[0]
    peak = j[np.argmax(plasma[j])]
    continuous = np.argmax(plasma[: stop + 1])
    v = {
        "plasma": plasma[i],
        "auc": auc[stop],
        "residual_auc": auc[-1] - auc[stop],
        "sample_peak": plasma[peak],
        "sample_hour": h[peak],
        "continuous_peak": plasma[continuous],
        "continuous_hour": h[continuous],
        "driver_error": err,
        "mass_error": sol["mass_error"],
        "integral_error": check,
        "active_end": sum(
            amounts[k][-1] for k in ("plasma", "lung", "other", "deep", "oral")
        ),
    }
    if key in TRACES:
        v["active"] = d[DRUG][i]
        v["sites"] = {
            k: 1000 * x.MW * d[name][i]
            for k, name in zip(
                ("portal", "liver", "kidney", "arterial"), MONITOR[-4:], strict=True
            )
        }
        for name, s in (
            ("mg_equivalent", amounts),
            ("rate", rates),
            ("cumulative", cumulative),
        ):
            v[name] = {k: a[i] for k, a in s.items()}
    return v, plasma


def external(folder, fetch=False):
    """Compute the bound, compare the full reference and integrate over time."""
    import roadrunner

    xml, sets = x.sources(folder, fetch)
    ctrl = x.preinit("rif0", x.groups()["rif0"], sets)
    if (
        x.preinit("rif", x.groups()["rif"], sets) != {**ctrl, DRUG: FIXED["released"]}
        or ctrl["PODOSE_emp"] != 10
    ):
        raise ValueError("Recheck single-event experiments")
    # Include the registry fractions exactly in both numerical meshes.
    grids = [np.unique(np.r_[np.arange(480 * n + 1) / n, RETAIN]) for n in (60, 120)]
    rows = {}
    controls = {}
    for key in ("control", "zero", *(k for k in CASES if k not in {"control", "zero"})):
        pair = []
        for high, h in enumerate(grids):
            row, plasma = curve(key, xml, ctrl, h, bool(high))
            pair.append(row)
            if key in ("control", "zero"):
                controls[key, high] = plasma
            if key != "control":
                row["bound_violation"] = max(
                    0.0,
                    float(np.max(controls["control", high] - plasma)),
                    float(np.max(plasma - controls["zero", high])),
                )
                if row["bound_violation"] > 0.001:
                    raise ArithmeticError("Hepatic loss bound")
        a, v = pair
        v["refinement"] = {
            **{
                n: abs(v[n] - a[n])
                for n in ("auc", "sample_peak", "continuous_peak", "continuous_hour")
            },
            "retained": max(abs(a["plasma"] - v["plasma"])),
        }
        rows[key] = v
    return simplify(
        {
            "plan": PLAN,
            "release": x.REV,
            "attribution": MODEL_SOURCE,
            "version": str(roadrunner.__version__),
            "hours": RETAIN,
            "profiles": rows,
        },
        n=15,
    )


def read_profiles(src=INPUTS):
    j = json.loads(src.read_text())
    if (
        j["plan"] != PLAN
        or j["release"] != x.REV
        or set(j["profiles"]) != set(CASES)
        or not np.allclose(j["hours"], RETAIN, rtol=0, atol=1e-12)
    ):
        raise ValueError("Unrecognized replay")
    return j


def check_replay(s):
    p = s["profiles"]
    low = np.array(p["control"]["plasma"])
    high = np.array(p["zero"]["plasma"])
    if len(low) != len(RETAIN) or len(high) != len(RETAIN):
        raise ValueError("Site clock mismatch")
    for k, a in p.items():
        z = np.array(a["plasma"])
        if (
            z.shape != low.shape
            or z[0] != 0
            or np.min(z[1:]) <= 0
            or not np.isfinite(z).all()
            or np.any(z < low - 0.0001)
            or np.any(z > high + 0.0001)
        ):
            raise ValueError("Hepatic plasma order")
        if not (
            a["mass_error"] < 1e-7
            and a["driver_error"] < 1e-8
            and max(a["integral_error"].values()) < 0.0001
            and a["refinement"]["retained"] < 0.001
            and a["refinement"]["continuous_peak"] < 0.01
            and a["refinement"]["auc"] < 0.01
            and 0 < a["residual_auc"] / a["auc"] < 0.0002
            and a["active_end"] < 0.0001
        ):
            raise ArithmeticError("Replay tolerance")
        if k in TRACES:
            np.testing.assert_allclose(
                a["active"], activity(k, RETAIN), rtol=0, atol=1e-9
            )
            amounts = np.array(list(a["mg_equivalent"].values()))
            if amounts.shape != (9, len(RETAIN)) or amounts.min() < -1e-7:
                raise ValueError("Mass cells")
            np.testing.assert_allclose(amounts.sum(axis=0), 10, rtol=0, atol=1e-6)
    # Match the earlier sparse run for the two unchanged configurations.
    refs = x.read_external()
    for k, g in (("control", "rif0"), ("released", "rif")):
        v = refs[g]
        loc = positions(np.array(RETAIN), v["times"])
        a = p[k]
        np.testing.assert_allclose(
            np.array(a["plasma"])[loc], v["released"]["plasma"], rtol=0, atol=0.001
        )
        np.testing.assert_allclose(
            np.array(a["mg_equivalent"]["urine"])[loc] * 10,
            v["released"]["parent"],
            rtol=0,
            atol=0.001,
        )


def endpoints():
    r = json.loads(OUT.with_name("exposure_transfer.json").read_text())
    (a,) = [
        v
        for v in r["ddi"]["rows"]
        if v["agent"] == "rifampicin" and v["trial"] == "NCT01634100"
    ]
    return {k: a[k] for k in ("auc", "peak")}


def clinical():
    g = x.groups()

    def read(k):
        a = {**g[k]["early"], **g[k]["later"]}
        if tuple(sorted(a)) != SAMPLE:
            raise ValueError("Mismatched study times")
        return np.array([a[t] for t in SAMPLE])

    return {k: read(k) for k in ("rif", "rif0", "prob0")}


def readouts(profiles, clock):
    ix = positions(np.array(RETAIN), clock)
    return {k: np.array(a["plasma"])[ix] for k, a in profiles.items()}


def paired(readings, observed, denom, keep):
    ratio = observed / denom
    pairs = {k: v / readings["control"] for k, v in readings.items()}
    anchor = SAMPLE.index(24)
    early = slice(0, anchor + 1)
    late = slice(anchor + 1, None)
    carry = np.full(len(SAMPLE) - anchor - 1, ratio[anchor])
    result = {
        "carry": x.metrics(carry, ratio[late]),
        "control_ng_ml": {
            label: x.metrics(readings["control"][sl], denom[sl])
            for label, sl in (("day", early), ("later", late))
        },
        "scores": {},
    }
    for key, v in pairs.items():
        after = v[late] * ratio[anchor] / v[anchor]
        result["scores"][key] = {
            "day": x.metrics(v[early], ratio[early]),
            "later": x.metrics(v[late], ratio[late]),
            "anchored": x.metrics(after, ratio[late]),
        }
        if keep:
            result["scores"][key].update(
                {
                    "ratio": v,
                    "from24": after,
                    "coadministered_ng_ml": {
                        label: x.metrics(readings[key][sl], observed[sl])
                        for label, sl in (("day", early), ("later", late))
                    },
                }
            )
    if keep:
        result.update(
            {
                "observed": ratio,
                "outside_above_zero": [
                    t
                    for t, a, b in zip(SAMPLE, ratio, pairs["zero"], strict=True)
                    if a > b
                ],
                "below_control": [
                    t for t, a in zip(SAMPLE, ratio, strict=True) if a < 1
                ],
            }
        )
    return result


def analyze(s):
    check_replay(s)
    p = s["profiles"]
    labels = endpoints()
    ratios = {}
    for key, z in p.items():
        m = {
            k: z[f] / p["control"][f]
            for k, f in (
                ("auc", "auc"),
                ("peak", "sample_peak"),
                ("continuous", "continuous_peak"),
            )
        }
        ratios[key] = {
            "ratios": m,
            "absolute_log_error": {
                k: abs(math.log(m[k] / v[0])) for k, v in labels.items()
            },
            "inside_reported_interval": {
                k: bool(v[1] <= m[k] <= v[2]) for k, v in labels.items()
            },
        }
    obs = clinical()
    alt = obs["prob0"]
    avg = (obs["rif0"] + alt) / 2
    r = readouts(p, SAMPLE)
    a = paired(r, obs["rif"], obs["rif0"], True)
    sensitivity = {}
    for times, clock in (("registry", REGISTRY[:-1]), ("original", SAMPLE)):
        v = readouts(p, clock)
        for label, d in (("rif0", obs["rif0"]), ("prob0", alt), ("mean", avg)):
            if label == "rif0" and times == "original":
                continue
            b = paired(v, obs["rif"], d, False)
            sensitivity[times + "_" + label] = {
                "carry": b["carry"]["factor"],
                "factors": {
                    k: [m[q]["factor"] for q in ("day", "later", "anchored")]
                    for k, m in b["scores"].items()
                },
                "control_ng_ml": b["control_ng_ml"],
            }
    passed = {
        k: a["scores"][PRIMARY][k]["factor"] < a["scores"]["released"][k]["factor"]
        for k in ("day", "later")
    }
    for k in labels:
        passed[k] = (
            ratios[PRIMARY]["absolute_log_error"][k]
            <= ratios["released"]["absolute_log_error"][k]
        )
    return simplify(
        {
            "plan": PLAN,
            "release": x.REV,
            "attribution": MODEL_SOURCE,
            "hours": SAMPLE,
            "curves": obs,
            "endpoints": labels,
            "registry": ratios,
            "paired": a,
            "sensitivity": sensitivity,
            "primary": passed,
            "all_passed": all(passed.values()),
        },
        n=10,
    )


def verify_pdf(filename):
    """Check both plasma axes against the published vector paths, locally."""
    import pymupdf

    if (
        x.digest(filename.read_bytes())
        != "26f33aadddc4b0181fc10d5a1755e0bb0f0bce5e717e6736cdc6f5ff205a9ba2"
    ):
        raise ValueError("Expected the PMC7158214.1 PDF")
    with pymupdf.open(filename) as doc:
        drawings = doc[2].get_drawings()

    def ticks(i, axis):
        return np.array(
            [(r[axis] + r[axis + 2]) / 2 for _, r, _ in drawings[i]["items"][1:]]
        )

    def center(i, axis):
        if drawings[i]["fill"] != (0.0, 0.0, 1.0):
            raise ValueError("Expected 600 mg series")
        r = drawings[i]["rect"]
        return (r[axis] + r[axis + 2]) / 2

    areas = []
    for ix, iy, j, ref in [(907, 914, 982, MORI), (1002, 1008, 1068, INSET)]:
        xt = ticks(ix, 0)[:5]
        yt = ticks(iy, 1)
        points = np.array([[center(k, q) for q in (0, 1)] for k in range(j, j + 14, 2)])
        t = (points[:, 0] - xt[0]) * 24 / (xt[4] - xt[0])
        y = (points[:, 1] - yt[0]) / (min(yt) - yt[0])
        c = 25 * y if ref is MORI else 10 ** (4 * y - 2)
        np.testing.assert_allclose(t, HOURS[1:], rtol=0, atol=0.016)
        np.testing.assert_allclose(c, ref[1:], rtol=0, atol=0.00006)
        auc = float(cumtrap(np.r_[0, c], np.array(HOURS))[-1])
        if abs(auc - 141) > 0.5:
            raise ArithmeticError("Check area units")
        areas.append(auc)
    return areas


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--verify-pdf", type=Path)
    p.add_argument("--model-dir", type=Path)
    p.add_argument("--fetch", action="store_true")
    p.add_argument("--save-profiles", type=Path)
    p.add_argument("--profiles", type=Path)
    p.add_argument("--out", type=Path, default=OUT)
    args = p.parse_args()
    if (args.fetch or args.save_profiles) and not args.model_dir:
        p.error("Replaying needs --model-dir")
    if args.profiles and args.model_dir:
        p.error("Choose replay or an archive")
    if args.verify_pdf:
        print("Main and inset 0–24 h µM h", verify_pdf(args.verify_pdf))
    s = (
        external(args.model_dir, args.fetch)
        if args.model_dir
        else read_profiles(args.profiles or INPUTS)
    )
    result = analyze(s)
    if args.save_profiles:
        x.write(s, args.save_profiles)
    x.write(result, args.out)
    print("Primary comparison", result["primary"])
    print("Across endpoints", result["all_passed"])


if __name__ == "__main__":
    main()
