"""Generate the figures, tables and references in the intake manuscript.

Requires only the Python standard library. The illustration is an analytic
convolution using the frozen weights. No study participant enters the artwork.
"""

from __future__ import annotations

import argparse
import math
import re
from html import escape
from pathlib import Path

if __package__:
    from . import intake_assets as archive
    from . import meal_paper as art
    from .plasma_paper import forest
else:
    import intake_assets as archive
    import meal_paper as art
    from plasma_paper import forest

HERE = Path(__file__).resolve().parent
PAPER = HERE.parents[1] / "docs/research/intake.html"
tr, txt, line, dot, diamond = art.tr, art.txt, art.line, art.dot, art.diamond
SITES = ("brno", "duke")
ARMS = (
    ("timed", "Logged starts"),
    ("merged", "Merged at first"),
    ("first", "First only"),
    ("spread", "Spread across span"),
    ("midpoint", "Midpoint pulses"),
    ("none", "No food input"),
    ("persistence", "Hold last value"),
)

SOURCES = (
    (
        "Šaclová L, Nemcova A, Goldschmidt T, Kralik M, Chlíbková D, Smital L, Smisek R, Hubálek J. Brno University of Technology Continuous Glycaemia, ECG, Activity and Food Intake Database (BUT CGM). PhysioNet, 2026, version 1.0.0. CC BY 4.0.",
        "10.13026/hv8f-3w60",
    ),
    (
        "Cho P, Kim J, Bent B, Dunn J. BIG IDEAs Lab Glycemic Variability and Wearable Device Data. PhysioNet, 2026, version 1.1.3. ODC-By 1.0.",
        "10.13026/aw6y-fc44",
    ),
    (
        "Gillis R, Palerm CC, Zisser H et al. Glucose estimation and prediction through meal responses using ambulatory subject data for advisory mode model predictive control. J Diabetes Sci Technol. 2007.",
        "10.1177/193229680700100605",
    ),
    (
        "Zecchin C, Facchinetti A, Sparacino G et al. Neural network incorporating meal information improves accuracy of short-time prediction of glucose concentration. IEEE Trans Biomed Eng. 2012. Abstract consulted.",
        "10.1109/tbme.2012.2188893",
    ),
    (
        "Mirshekarian S, Shen H, Bunescu R, Marling C. LSTMs and Neural Attention Models for Blood Glucose Prediction. Comparative Experiments on Real and Synthetic Data. IEEE EMBC. 2019.",
        "10.1109/embc.2019.8856940",
    ),
    (
        "Gallardo-García C, Hernando ME, Subías D et al. Interpretable Multihorizon Glucose Forecasting for Assessing Nutritional Information Impact in Type 1 Diabetes Management. JMIR AI. 2026.",
        "10.2196/105049",
    ),
    (
        "Donmez TB, Mansour M. Thirty minute ahead risk modeling of CGM derived personalized glycemic excursions from food log, contextual, and wearable features. Med Eng Phys. 2026. Abstract consulted.",
        "10.1088/1873-4030/aec5fa",
    ),
    (
        "Ibrahim A, Banjar A, Harper S et al. Forecasting accuracy is not enough. Safety-oriented evaluation of neural digital twins prior to in-silico insulin and carbohydrate intervention in type 1 diabetes. Front Endocrinol. 2026.",
        "10.3389/fendo.2026.1958918",
    ),
    (
        "Saito Y, Kajiyama S, Nitta A et al. Eating Fast Has a Significant Impact on Glycemic Excursion in Healthy Women. Randomized Controlled Cross-Over Trial. Nutrients. 2020.",
        "10.3390/nu12092767",
    ),
    (
        "Imai S, Kajiyama S, Kitta K et al. Eating Vegetables First Regardless of Eating Speed Has a Significant Reducing Effect on Postprandial Blood Glucose and Insulin in Young Healthy Women. Nutrients. 2023.",
        "10.3390/nu15051174",
    ),
    (
        "Liu Z, van Bruinessen M, Heuven LAJ et al. Influence of natural variations in eating rate and bolus properties on postprandial glucose and insulin responses in healthy adults. Eur J Nutr. 2026.",
        "10.1007/s00394-026-04051-2",
    ),
)


def refs():
    for i, (title, doi) in enumerate(SOURCES, 1):
        yield f'<li id="ref{i}">{escape(title)} <a href="https://doi.org/{doi}">{doi}</a></li>'


def load():
    d = {k: archive.read("intake_" + k) for k in ("fit", "results", "update_results")}
    r, u = d["results"], d["update_results"]
    if not (
        r["fit_sha256"] == u["fit_sha256"] == archive.PIN["intake_fit"]
        and u["original_sha256"] == archive.PIN["intake_results"]
        and r["plan"] == d["fit"]["plan"]
    ):
        raise ValueError("Mismatched releases")
    for k in SITES:
        a, b = r[k], u[k]
        s = a["sequence"]
        if (
            a["selection"]["quiet"] != a["single"]["starts"] + s["starts"]
            or sum(b["population"].values()) != s["starts"]
            or b["population"]["use"] != b["starts"]
            or not a["prefix_invariant"]
        ):
            raise ValueError("Check selection")
        estimates = b["estimates"]
        parts = sum(
            estimates[q]["average"]
            for q in ("avoid_early_before", "avoid_early_after", "add_later_after")
        )
        if abs(parts - s["reference_minus"]["merged"]["mae"]) > 2e-7 or any(
            t["omitted"] for t in estimates.values()
        ):
            raise ValueError("Check full score and denominators")
    return d


def f(x):
    return art.fp(x, 3)


def sg(x):
    return art.signed(x, 3)


def ci(x):
    return art.interval(x, 3)


def flow(d):
    cohorts = [d["results"][k] for k in SITES]
    for k, label in [
        ("starts", "Occupied food bins"),
        ("inconsistent_start", "Multiple first times"),
        ("invalid_initial", "Incomplete or invalid nutrients"),
        ("under_ten", "Below 10 g carbohydrate"),
        ("short_span", "Insufficient time span"),
        ("short_history", "Missing CGM history"),
        ("sparse_target", "Sparse targets"),
        ("invalid_later", "Invalid subsequent nutrients"),
        ("out_of_range", "Nutrient totals above limits"),
        ("earlier_food", "Food logged in prior 2 h"),
        ("quiet", "Eligible starts"),
    ]:
        yield tr(label, *(f"{a['selection'].get(k, 0):,}" for a in cohorts))


def singles(d):
    for k in SITES:
        r = d["results"][k]["single"]
        yield tr(
            k.capitalize(),
            r["people"],
            r["starts"],
            f"{r['bins']:,}",
            *[f(r["mae"][method]) for method in ("timed", "none", "persistence")],
        )


def sequences(d):
    for arm, label in ARMS:
        cells = []
        for k in SITES:
            r = d["results"][k]["sequence"]
            cells.extend(
                [
                    f(r["mae"][arm]),
                    sg(r["reference_minus"][arm]["mae"]) if arm != "timed" else "—",
                ]
            )
        yield tr(label, *cells)


def strata(d):
    for which, label in [("second_60_or_more", "Late"), ("later_ten", "Early ≥10 g")]:
        for k in SITES:
            r = d["results"][k][which]
            yield tr(
                k.capitalize() + " · " + label,
                r["people"],
                r["starts"],
                *[sg(r["reference_minus"][a]["mae"]) for a in ("merged", "first")],
            )


def timing(d):
    for kind, label in [("quiet", "No prior entry"), ("all", "Allow prior entries")]:
        q = d["results"]["duke"]["duration"][kind]
        yield tr(
            label,
            q["people"],
            q["starts"],
            *[f(q["mae"][k]) for k in ("reported", "timed", "reported_midpoint")],
        )


def updates(d):
    for arm, label in [
        ("first", "First entry"),
        ("logged", "Both entries"),
        ("revised_first", "First + CGM"),
        ("revised_logged", "Both + CGM"),
        ("persist", "Hold latest CGM"),
    ]:
        yield tr(
            label,
            *(
                f(d["update_results"][k]["estimates"]["30/mae/" + arm]["average"])
                for k in SITES
            ),
        )


def segments(d):
    for s, label in [("early", "First 3 bins"), ("late", "Final 3 bins")]:
        out = []
        for k in SITES:
            r = d["update_results"][k]["estimates"][
                s + "/diff/revised_logged-revised_first"
            ]
            out.extend([sg(r["average"]), ci(r["interval"])])
        yield tr(label, *out)


# The charts use an invented 08:00 history of 100 mg/dL and 45 + 30 g
# carbohydrate 60 min apart. Evaluate the published basis independently,
# using the integrated response of a third-order filter.
def illustration(fit, arm, t):
    meals = {"merged": [(0, 75)], "first": [(0, 45)], "logged": [(0, 45), (60, 30)]}[
        arm
    ]
    theta = 2 * math.pi / 3
    q = [1, -0.4, 0, 0, math.sin(theta), math.cos(theta)]
    features = [
        x * g for g in (-math.expm1(-t / 60), t / 15 * math.exp(1 - t / 15)) for x in q
    ]
    for peak in fit["peak_min"]:
        k = 2 / peak

        def integral(dt, k=k):
            x = k * max(0, dt)
            return (1 - math.exp(-x) * (1 + x + x * x / 2)) * math.exp(2) / (2 * k)

        a = sum(
            grams
            / fit["scale_grams"][0]
            / 15
            * (integral(t - at) - integral(t - at - 15))
            for at, grams in meals
        )
        features.extend([a, 0, 0])
    return 100 + 25 * sum(w * f for w, f in zip(fit["readout"], features, strict=True))


def poly(points, color, dash="", thin=False):
    path = " ".join(f"{x:.2f},{y:.2f}" for x, y in points)
    dashes = f' stroke-dasharray="{dash}"' if dash else ""
    return f'<polyline points="{path}" stroke="{color}" fill="none" stroke-width="{1.5 if thin else 2.3}"{dashes}/>'


def example(d, small, revise=False):
    fit = d["fit"]
    width = 302 if small else 640
    left, right = 34, width - 16

    def x(v):
        return left + (right - left) * v / 120

    def y(v):
        return 197 - 150 * (v - 95) / 45

    def path(arm, minute, corrected=False):
        value = illustration(fit, arm, minute)
        if corrected and minute >= 60:
            value += (132 - illustration(fit, "first", 60)) * math.exp(
                -(minute - 60) / 30
            )
        if not 95 <= value <= 140:
            raise ValueError("Synthetic axis range")
        return x(minute), y(value)

    yield txt(left, 15, "mg/dL", "tick")
    yield txt(x(60), 15, "Second start", "head", "middle")
    for q in (100, 110, 120, 130, 140):
        yield line(left, y(q), right, y(q))
        yield txt(left - 7, y(q) + 4, str(q), "tick", "end")
    for q in (0, 30, 60, 90, 120):
        yield line(x(q), 193, x(q), 199, "tie")
        yield txt(x(q), 214, str(q), "tick", "middle")
    yield line(x(60), 22, x(60), 197, "mark")
    tint = "#086e72"
    warm = "#ad4423"
    ink = "#304653"
    if revise:
        yield line(x(60), 31, x(90), 31, "bar")
        for q in (60, 90):
            yield line(x(q), 27, x(q), 35, "bar")
        yield poly([path("logged", m) for m in range(121)], ink, "3 4", True)
        for arm, c, dash in (("logged", tint, ""), ("first", warm, "6 4")):
            yield poly([path(arm, m, True) for m in range(60, 121)], c, dash)
            for m in range(65, 91, 5):
                u, v = path(arm, m, True)
                yield (
                    dot(u, v, "teal", 3.6) if arm == "logged" else diamond(u, v, "rust")
                )
        yield dot(x(60), y(132), "cross")
        yield txt(x(60) - 9, y(132) + 3, "132", "head", "end")
        labels = ("Both + CGM", "First + CGM", "Original")
    else:
        yield poly([path("merged", m) for m in range(121)], warm, "6 4")
        yield poly([path("logged", m) for m in range(121)], tint)
        yield poly([path("first", m) for m in range(60, 121)], ink, "3 4")
        for a, b in ((0, 15), (60, 75)):
            yield line(x(a), 193, x(b), 193, "bar")
        labels = ("Logged", "Merged", "First only")
    for label, c, pos, dash in zip(
        labels,
        (tint, warm, ink),
        ((4, 111, 221) if small else (66, 253, 442)),
        ("", "6 4", "3 4"),
        strict=True,
    ):
        yield poly([(pos, 237), (pos + 16, 237)], c, dash)
        yield txt(pos + 22, 241, label, "tick")


def paths(d, small):
    return example(d, small)


def revised(d, small):
    return example(d, small, True)


def quarters(d, small):
    yield txt(10, 17, "vs merged", "accent")
    yield txt(147 if small else 185, 17, "vs first only", "warm")
    for j, site in enumerate(SITES):
        dx = 0 if small else j * 328
        dy = j * 220 if small else 0
        x = lambda i, dx=dx: dx + 59 + i * 69
        y = lambda v, dy=dy: dy + 96 - 49 * v
        yield txt(dx + 7, 44 + dy, site.capitalize(), "head")
        for val in (-2.5, -2.0, -1.5, -1.0, -0.5, 0, 0.5):
            yield txt(dx + 36, y(val) + 4, art.fp(val, 1), "tick", "end")
            yield line(
                dx + 44, y(val), dx + 289, y(val), "mark" if val == 0 else "grid"
            )
        for key, c in (("merged", "#086e72"), ("first", "#ad4423")):
            points = [
                (x(i), y(q["reference_minus"][key]["mae"]))
                for i, q in enumerate(d["results"][site]["quarters"])
            ]
            yield poly(points, c, "" if key == "merged" else "5 4")
            for a, b in points:
                if b < dy + 52 or b > dy + 224:
                    raise ValueError("Check quarter scale")
                yield dot(a, b, "teal") if key == "merged" else diamond(a, b, "rust")
        for i, k in enumerate(("5–30", "35–60", "65–90", "95–120")):
            yield txt(x(i), 241 + dy, k, "tick", "middle")


def decomposition(d, small):
    rows = []
    for q, label in [
        ("avoid_early_before", "Before"),
        ("avoid_early_after", "After"),
        ("add_later_after", "Add diary"),
    ]:
        for s in SITES:
            r = d["update_results"][s]["estimates"][q]
            rows.append(
                (
                    s.capitalize() + " · " + label,
                    r["average"],
                    r["interval"],
                    s == "duke",
                )
            )
    return forest(rows, small, -2, 2, (-2, -1, 0, 1, 2), 50 if small else 34)


def changes(d, small):
    rows = []
    for q, label in [
        ("revised_logged-revised_first", "Add entry"),
        ("revised_logged-logged", "Add CGM"),
        ("revised_logged-persist", "vs hold"),
    ]:
        for s in SITES:
            r = d["update_results"][s]["estimates"]["30/diff/" + q]
            rows.append(
                (
                    s.capitalize() + " · " + label,
                    r["average"],
                    r["interval"],
                    s == "duke",
                )
            )
    return forest(rows, small, -11, 6, (-10, -5, 0, 5), 50 if small else 34)


def render(source):
    data = load()
    parts = {
        g.__name__: g(data)
        for g in (flow, singles, sequences, strata, timing, updates, segments)
    }
    parts["refs"] = refs()
    for small in (False, True):
        for fig in (paths, quarters, decomposition, revised, changes):
            parts[("m_" if small else "") + fig.__name__] = fig(data, small)
    for tag in ("begin", "end"):
        if sorted(re.findall(r"<!-- " + tag + r" (\w+) -->", source)) != sorted(parts):
            raise ValueError("Review manuscript markers")
    for key, body in parts.items():
        start, stop = f"<!-- begin {key} -->", f"<!-- end {key} -->"
        pre, tail = source.split(start)
        _, post = tail.split(stop)
        source = pre + start + "\n" + "\n".join(body) + "\n" + stop + post
    return art.labels(source)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    before = PAPER.read_text(encoding="utf-8")
    after = render(before)
    if args.check:
        if before != after:
            raise SystemExit("Regenerate intake manuscript")
    else:
        PAPER.write_text(after, encoding="utf-8")
