"""Rebuild the late-entry article from five checksummed aggregate reports."""

from __future__ import annotations

import argparse
import json
import re
from html import escape
from pathlib import Path

if __package__:
    from . import arrival_assets as archive
    from . import intake_paper as prior
    from . import meal_paper as art
    from .plasma_paper import forest
else:
    import arrival_assets as archive
    import intake_paper as prior
    import meal_paper as art
    from plasma_paper import forest

HERE = Path(__file__).resolve().parent
PAPER = HERE.parents[1] / "docs/research/arrival.html"
FILES = {
    "fits": "fb549dd87f369ee4506e3a284dbd1c254b4e589ff2510d2da9c9b562f90ca273",
    "results": archive.REPORT,
    "shift_results": archive.FOLLOW,
    "pair_results": "3902c9f668c18574271f9b5cac38b383795397cdf280b3f0d160e52c2141b225",
    "match_results": "b34fce818cde47b4f4c92d9a1bc48d8fce93f797e93025066e30b83517aa0b22",
}
SITES = ("brno", "duke")
tr, txt, line, dot, diamond = art.tr, art.txt, art.line, art.dot, art.diamond
f, sg, ci = prior.f, prior.sg, prior.ci

SOURCES = (
    *prior.SOURCES[:2],
    (
        "Gutierrez-Osuna R, Kerr D, Mortazavi B, Das A. CGMacros. PhysioNet, 2025, version 1.0.0. CC BY-NC-SA 4.0.",
        "10.13026/3z8q-x658",
    ),
    (
        "Fukuo W, Yoshiuchi K, Ohashi K et al. Development of a hand-held personal digital assistant-based food diary with food photographs for Japanese subjects. J Am Diet Assoc. 2009. Abstract consulted.",
        "10.1016/j.jada.2009.04.013",
    ),
    (
        "Daniels J, Herrero P, Georgiou P. A Deep Learning Framework for Automatic Meal Detection and Estimation in Artificial Pancreas Systems. Sensors. 2022.",
        "10.3390/s22020466",
    ),
    (
        "Lubasinski N, Thabit H, Nutter PW, Harper S. Blood Glucose Prediction from Nutrition Analytics in Type 1 Diabetes: A Review. Nutrients. 2024.",
        "10.3390/nu16142214",
    ),
    (
        "Zhao C, Dassau E, Jovanovič L et al. Predicting subcutaneous glucose concentration using a latent-variable-based statistical method for type 1 diabetes mellitus. J Diabetes Sci Technol. 2012.",
        "10.1177/193229681200600317",
    ),
    (
        "Martinsson J, Schliep A, Eliasson B, Mogren O. Blood Glucose Prediction with Variance Estimation Using Recurrent Neural Networks. J Healthc Inform Res. 2020.",
        "10.1007/s41666-019-00059-y",
    ),
    (
        "Das A, Kerr D, Glantz N et al. CGMacros: a pilot scientific dataset for personalized nutrition and diet monitoring. Sci Data. 2025.",
        "10.1038/s41597-025-05851-7",
    ),
    (
        "Saha P. Auditing CGMacros: Interpolated Glucose Series Leak the Future, and a Leak-Free Participant-Held-Out Benchmark for Glucose Forecasting. Zenodo preprint. 2026. Abstract consulted.",
        "10.5281/zenodo.23526695",
    ),
    (
        "Calzavara A, Prendin F, Cappon G et al. PhyNet: A Physiology-Constrained Monotonic Neural Network for Safe and Explainable Blood Glucose Forecasting. IEEE Trans Biomed Eng. 2026. Abstract consulted.",
        "10.1109/tbme.2026.3730324",
    ),
)


def refs():
    for i, (source, doi) in enumerate(SOURCES, 1):
        yield f'<li id="ref{i}">{escape(source)} <a href="https://doi.org/{doi}">{doi}</a></li>'


def load():
    d = {
        k: json.loads(archive.read(HERE / f"arrival_{k}.json", v))
        for k, v in FILES.items()
    }
    r = d["results"]
    p = d["pair_results"]
    m = d["match_results"]
    s = d["shift_results"]
    if not (
        d["fits"]["plan"] == r["plan"]
        and r["fits_sha256"] == FILES["fits"]
        and s["results_sha256"] == FILES["results"]
        and p["model"] == m["model"] == archive.PIN
        and p["source"] == m["source"]
        and p["protocol"] == m["parent"]
    ):
        raise ValueError("Provenance mismatch")
    for site in SITES:
        cohort = r[site]
        a = primary(d, site)
        cnt = cohort["counts"]["30"]
        if (
            cnt["starts"] != sum(v for k, v in cnt.items() if k != "starts")
            or a["issued"] != cnt["issued"]
            or a["scored"] != s[site]["replay_vs_omit"]["starts"]
        ):
            raise ValueError("Check reported counts")
        for compared in ("now", "omit"):
            change = a["paired"]["replay-" + compared]["mae_change"]
            if abs(a["mae"]["replay"] - a["mae"][compared] - change) > 2e-6:
                raise ValueError("Direction error")
    for cut, conditions in p["estimates"].items():
        for key, entry in conditions.items():
            follow = m["estimates"][cut][key]
            if entry["people"] != follow["people"] or follow["discarded"]:
                raise ValueError("Check exchange sample")
            matched = follow["device"]["same"]["mae"]["matched"]["estimate"]
            if matched != entry["device"]["same"]["difference"]["mae"]["reported"]:
                raise ValueError("Check reference error")
    return d


def primary(d, k):
    return d["results"][k]["scores"]["30"]["glucose"]["30"]


def flow(d):
    for name, label in [
        ("starts", "Food bins"),
        ("invalid", "Missing or negative nutrient amount"),
        ("small", "Carbohydrate below 10 g"),
        ("large", "Above a nutrient limit"),
        ("grid", "Insufficient span"),
        ("coverage", "Insufficient recent measurements"),
        ("issued", "Issued"),
    ]:
        yield tr(
            label, *(f"{d['results'][s]['counts']['30'].get(name, 0):,}" for s in SITES)
        )
    for k, label in [
        ("scored", "Scored for glucose"),
        ("people", "People contributing"),
    ]:
        yield tr(label, *(f"{primary(d, s)[k]:,}" for s in SITES))


def performance(d):
    for arm, label in [
        ("replay", "Replay"),
        ("omit", "Omit"),
        ("now", "Now"),
        ("hold", "Hold"),
        ("previous_replay", "Earlier GRU¹"),
    ]:
        cells = []
        for site in SITES:
            a = primary(d, site)
            if arm == "replay":
                cells.extend([f(a["mae"][arm]), "—"])
            else:
                q = a["paired"]["replay-" + arm]
                cells.extend([f(a["mae"][arm]), sg(q["mae_change"])])
        yield tr(label, *cells)


def swaps(d):
    for code, name in [
        ("now_vs_replay", "Now − Replay"),
        ("replay_vs_omit", "Replay − Omit"),
    ]:
        for s in SITES:
            a = d["shift_results"][s][code]["swaps"]
            yield tr(
                name + " · " + s.capitalize(),
                f"{a['ordered_pairs']:,}",
                f(a["alternative"]),
                f(a["exchange"]),
                sg(a["paired"]["mean"]),
                ci(a["paired"]["interval"]),
            )


def recipes(d):
    for key, title in [
        ("D", "24 g carbohydrate"),
        ("B", "66 g protein"),
        ("C", "42 g fat"),
    ]:
        r = d["pair_results"]["estimates"]["guard"][key]
        yield tr(
            title,
            r["people"],
            " / ".join(map(str, r["occasions"])),
            r["reference_first"],
            art.signed(r["differences"]["observed"]["both"]["mean"]),
            art.signed(r["differences"]["reported"]["both"]["mean"]),
        )


def paired(d):
    a = d["pair_results"]["estimates"]["guard"]["D"]
    b = a["device"]["same"]
    for code, title in [
        ("reported", "Reported"),
        ("midpoint", "45 g twice"),
        ("exchanged", "Swap recipes"),
        ("omit", "Omit"),
        ("now", "Now"),
        ("hold", "Hold"),
    ]:
        gap = a["differences"][code]["both"]["mean"]
        measure = b["difference"]["reported_minus"].get(code)
        yield tr(
            title,
            art.signed(gap),
            f(b["difference"]["mae"][code]),
            sg(measure["change"]) if measure else "—",
            ci([measure["lower"], measure["upper"]]) if measure else "—",
            f(b["meal"]["mae"][code]),
        )


def donors(d):
    a = d["match_results"]["estimates"]["guard"]["D"]["device"]["same"]
    for code, label in [
        ("matched", "Own change"),
        ("donor", "All 31 donors in turn"),
        ("common", "Mean of other changes"),
        ("history", "Symmetric part alone"),
        ("site_only", "Mean of other outcomes¹"),
        ("site_matched", "Adjusted own prediction¹"),
        ("site_history", "Adjusted symmetric part¹"),
    ]:
        m = a["matched_minus"].get(code)
        yield tr(
            label,
            f(a["mae"][code]["estimate"]),
            sg(m["estimate"]) if m else "—",
            ci([m["lower"], m["upper"]]) if m else "—",
        )


def paths(d, small):
    """The meal belongs to an input. The sensor dots are shared across policies."""
    left, right = (78, 290) if small else (115, 617)
    x = lambda minutes: left + (right - left) * (minutes + 15) / 75
    for t, name in [(0, "08:00"), (30, "08:30"), (60, "09:00")]:
        yield txt(x(t), 18, name, "head", "end" if t == 60 else "middle")
        yield line(x(t), 28, x(t), 217, "mark")
    for i, label in enumerate(["Sensors", "Replay", "Omit", "Now"]):
        y = 50 + 48 * i
        yield txt(3, y + 4, label, "head")
        yield line(left, y, x(30), y, "tie")
        yield line(x(30), y, right, y, "future")
        yield diamond(right, y, "rust")
        if not i:
            for t in range(-15, 31, 5):
                yield dot(x(t), y, "cross", 3.6)
        if i in (1, 3):
            t = 0 if i == 1 else 30
            yield f'<rect class="teal" x="{x(t):.2f}" y="{y - 6}" width="{x(15) - x(0):.2f}" height="12" rx="2"/>'
    yield txt(x(30), 234, "Issue forecast", "head", "middle")
    yield txt(4, 261, "■  Meal input", "accent")
    yield txt(right, 261, "◆  Same target", "warm", "end")


def comparisons(d, small):
    rows = []
    for k, label in [("omit", "Omit"), ("now", "Now"), ("hold", "Hold")]:
        for site in SITES:
            p = primary(d, site)["paired"]["replay-" + k]
            rows.append(
                (
                    site.capitalize() + " · vs " + label,
                    p["mae_change"],
                    p["interval"],
                    site == "duke",
                )
            )
    return forest(rows, small, -6.3, 3.3, (-6, -4, -2, 0, 2), 51 if small else 38)


def delays(d, small):
    """Time in minutes, plotted at the six tested delays."""
    width = 302 if small else 640
    left = 37
    right = width - 14
    bottom = 199
    step = 240 if small else 0
    panel = width if small else 310
    for i, k in enumerate(("omit", "now")):
        off_x = (0 if small else 331) * i
        off_y = step * i
        x = lambda t, off_x=off_x: off_x + left + (panel - left - 18) * (t - 5) / 85
        y = lambda z, off_y=off_y: off_y + bottom - (4 + z) * 29
        yield txt(4 + off_x, 20 + off_y, "Replay minus " + k.capitalize(), "head")
        for value in range(-4, 2):
            yield line(
                x(5), y(value), x(90), y(value), "mark" if value == 0 else "grid"
            )
            yield txt(x(5) - 8, y(value) + 4, art.signed(value, 0), "tick", "end")
        lags = (5, 15, 30, 45, 60, 90)
        for lag in lags:
            yield txt(x(lag), off_y + bottom + 18, str(lag), "tick", "middle")
        for site, mark, color, stroke in [
            ("brno", dot, "teal", "bar"),
            ("duke", diamond, "rust", "slope"),
        ]:
            past = None
            values = d["results"][site]["matched_starts"]
            if len({a["scored"] for a in values.values()}) != 1:
                raise ValueError("Changed denominator across delays")
            for lag in lags:
                effect = values[str(lag)]["paired"]["replay-" + k]["mae_change"]
                point = x(lag), y(effect)
                if not -4 <= effect <= 1.75:
                    raise ValueError("Effect outside plot")
                if past:
                    yield line(*past, *point, stroke)
                yield mark(*point, color)
                past = point
    y = step + 250
    yield dot(11, y, "teal")
    yield txt(21, y + 4, "Brno", "accent")
    yield diamond(79, y, "rust")
    yield txt(89, y + 4, "Duke", "warm")
    yield txt(right + 6, y + 4, "Delay (min)", "tick", "end")


def change(d, small):
    rows = []
    for cut, key, label in [
        ("guard", "D", "Carb"),
        ("start", "D", "From 0"),
        ("pre", "D", "From −15"),
        ("both", "D", "Both −15"),
        ("guard", "B", "Protein"),
        ("guard", "C", "Fat"),
    ]:
        a = d["pair_results"]["estimates"][cut][key]["device"]["same"]["difference"][
            "reported_minus"
        ]["midpoint"]
        rows.append((label, a["change"], (a["lower"], a["upper"]), key != "D"))
    return forest(rows, small, -8, 1, (-8, -6, -4, -2, 0), 51 if small else 33)


def coverage(d, small):
    rows = []
    for name in SITES:
        a = primary(d, name)["interval90"]["replay"]
        rows.append((name.capitalize(), a["coverage"], a["mean_width"]))
    for name, q in d["pair_results"]["estimates"]["guard"]["D"]["nominal90"].items():
        rows.append(("Shake · " + name.capitalize(), q["coverage"], q["mean_width"]))
    left, right = (8, 294) if small else (137, 463)
    x = lambda z: left + (right - left) * z
    y0 = 43 if small else 49
    step = 51 if small else 42
    bottom = y0 + 3 * step + 18
    yield txt(4 if small else 453, 16, "In band (%)", "head")
    yield txt(298 if small else 632, 16, "Width (mg/dL)", "head", "end")
    if small:
        y0 += 18
        bottom += 18
    for tick in (0, 25, 50, 75, 90, 100):
        for i in range(4):
            y = y0 + i * step
            yield line(
                x(tick / 100),
                y - 12,
                x(tick / 100),
                y + 12,
                "mark" if tick == 90 else "grid",
            )
        yield txt(x(tick / 100), bottom + 15, str(tick), "tick", "middle")
    for i, (name, val, width) in enumerate(rows):
        y = y0 + step * i
        ty = y - 20 if small else y + 4
        yield txt(4, ty, name, "head")
        yield txt(
            218 if small else 535,
            ty,
            f"{val:.1%}",
            "accent" if i < 2 else "warm",
            "end",
        )
        yield txt(298 if small else 632, ty, art.fp(width), "head", "end")
        yield line(left, y, x(val), y, "bar" if i < 2 else "slope")
        yield (dot if i < 2 else diamond)(x(val), y, "teal" if i < 2 else "rust")


def render(source):
    data = load()
    parts = {
        g.__name__: g(data) for g in (flow, performance, swaps, recipes, paired, donors)
    }
    parts["refs"] = refs()
    for small in (False, True):
        for fig in (paths, comparisons, delays, change, coverage):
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
            raise SystemExit("Regenerate arrival manuscript")
    else:
        PAPER.write_text(after, encoding="utf-8")
