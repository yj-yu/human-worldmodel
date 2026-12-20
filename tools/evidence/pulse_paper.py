"""Rebuild tables, vector plots and references in the pulse manuscript.

    python tools/evidence/pulse_paper.py [--check]

All inputs are public group summaries and citation metadata. No raw sensor files.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
from hashlib import sha256
from html import escape
from pathlib import Path

HERE = Path(__file__).resolve().parent
PAPER = HERE.parents[1] / "docs" / "research" / "pulse.html"
LABELS = {
    "development": "Spain",
    "italy": "Italy",
    "survey": "Apr–May",
    "early": "Earlier",
}
SCALE = {
    "pooled": "Common width",
    "level": "Pulse strata",
    "recent": "Recent steps",
    "scale": "Learned scale",
    "hold": "Last reading",
    "oracle": "Future label¹",
}


def digest(filename):
    return sha256((HERE / filename).read_bytes()).hexdigest()


def load():
    fit, test, watch, cue = (
        json.loads((HERE / (f + ".json")).read_text(encoding="utf8"))
        for f in ("activity_fit", "activity_test", "activity_watch", "cue_results")
    )
    if any(
        r["weights"] != digest("rollout_fit.json")
        or r["scale_sha256"] != fit["scale_sha256"]
        for r in (fit, test, watch)
    ):
        raise ValueError("Different point or scale models")
    if cue["fit"] != digest("cue_train.json") or cue["snapshots"] != [
        r["snapshot"] for r in (fit, watch, test)
    ]:
        raise ValueError("Different source or watch models")
    sets = {
        "development": fit,
        "italy": test["primary"],
        "survey": watch["primary"],
        "early": watch["early"],
    }
    for key, r in sets.items():
        if (
            cue[key]["origins"] != r["counts"]["windows"]
            or cue[key]["groups"] != r["60"]["overall"]["people"]
        ):
            raise ValueError("Origin counts differ")
        g = r["60"]["matched"]
        if (
            cue[key]["60"]["eligible"] != g["all"]["people"]
            or cue[key]["60"]["matched_events"] != g["high"]["origins"]
        ):
            raise ValueError("Matched sets differ")
    return sets, cue


def fp(x, places=2):
    return f"{x:.{places}f}".replace("-", "−")


def interval(change, places=2):
    return f"{fp(change['delta'], places)} [{', '.join(fp(y, places) for y in change['interval'])}]"


def tr(name, *cells):
    label = f'<th scope="row">{escape(name)}</th>'
    return (
        "<tr>" + label + "".join(f"<td>{escape(str(c))}</td>" for c in cells) + "</tr>"
    )


def flow(sets):
    cols = [
        "origins",
        "incomplete_past_rate",
        "incomplete_pulse",
        "incomplete_steps",
        "windows",
    ]
    for k, r in sets.items():
        counts = r["counts"]
        if counts["origins"] != sum(counts[z] for z in cols[1:]):
            raise ValueError("Flow is inconsistent")
        yield tr(
            LABELS[k], r["60"]["overall"]["people"], *(f"{counts[z]:,}" for z in cols)
        )


def comparison(sets):
    for name, data in sets.items():
        all_ = data["60"]["overall"]
        a = all_["methods"]["pooled"]
        b = all_["methods"]["scale"]

        def pair(key, factor=1, places=2, both=(a, b)):
            return " / ".join(fp(x[key] * factor, places) for x in both)

        yield tr(
            LABELS[name],
            fp(a["mae"]),
            pair("coverage", 100, 1),
            pair("width"),
            pair("score"),
            interval(all_["score_change"]["scale"]),
        )


def methods(matched):
    for method, label in SCALE.items():
        a, b = [matched[q]["methods"][method] for q in ("all", "high")]
        yield tr(
            label,
            fp(a["mae"]),
            fp(b["mae"]),
            fp(a["width"]),
            fp(b["width"]),
            fp(a["score"]),
            fp(b["score"]),
        )


def quantiles(cue):
    for site, label in LABELS.items():
        r = cue[site]["60"]
        v = r["steps"]["direct"]
        n = r["eligible"]
        yield tr(
            label,
            n,
            f"{r['matched_events']:,}",
            *(
                fp(100 * v[x]["coverage"], 1) if n >= 5 else "—"
                for x in ("matched", "high")
            ),
            interval(v["gap_pp"]) if n >= 5 else "Withheld",
            fp(v["high"]["width"]) if n >= 5 else "—",
        )


def cues(cue):
    for site in ("development", "survey", "early"):
        d = cue[site]["60"]["cue"]
        lim = d["threshold_at_80"]
        yield tr(
            LABELS[site],
            cue[site]["groups"],
            fp(100 * d["prevalence"]),
            fp(d["A"]["score"]),
            fp(d["B"]["score"]),
            fp(100 * lim["root"]),
            "–".join(fp(100 * x) for x in lim["range"]),
        )


def txt(x, y, s, kind="", align="start"):
    return f'<text x="{x:.2f}" y="{y:.2f}" text-anchor="{align}" class="{kind}">{escape(s)}</text>'


def line(x, y, x2, y2, style="grid"):
    return f'<path class="{style}" d="M{x:.2f} {y:.2f} L{x2:.2f} {y2:.2f}"/>'


def dot(x, y, style, r=4.5):
    return f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{r}" class="{style}"/>'


def diamond(x, y, style):
    return f'<path d="M{x:.2f} {y - 5:.2f} l5 5 -5 5 -5 -5 z" class="{style}"/>'


def coverage_plot(matched):
    yield txt(6, 16, "Interval rule", "head")
    yield txt(541, 16, "All", "accent", "end")
    yield txt(631, 16, "High steps", "warm", "end")

    def pos(x):
        return 154 + 3.23 * x

    for v in (0, 25, 50, 75, 90, 100):
        x = pos(v)
        yield line(x, 29, x, 211, "mark" if v == 90 else "grid")
        yield txt(x, 16, str(v), "head" if v == 90 else "tick", "middle")
    for i, (method, label) in enumerate(SCALE.items()):
        a, b = [
            matched[q]["methods"][method]["coverage"] * 100 for q in ("all", "high")
        ]
        y = 43 + i * 31
        yield txt(6, y + 4, label, "head" if method == "scale" else "label")
        yield line(pos(b), y, pos(a), y, "tie")
        yield dot(pos(a), y, "teal")
        yield diamond(pos(b), y, "rust")
        yield txt(541, y + 4, fp(a, 1) + "%", "accent", "end")
        yield txt(631, y + 4, fp(b, 1) + "%", "warm", "end")


def sensitivity(sets, cue):
    survey = sets["survey"]

    def pos(x):
        return 160 + 3.38 * (x + 90)

    yield txt(6, 14, "Comparison", "head")
    for v in range(-90, 1, 15):
        x = pos(v)
        yield line(x, 26, x, 235, "grid" if v else "mark")
        yield txt(x, 14, fp(v, 0), "tick", "middle")
    yield txt(633, 14, "Gap in pp [95% limits]", "head", "end")
    cases = [
        ("60 min, 300 steps", survey["60"]),
        ("30 min", survey["30"]),
        ("120 min", survey["120"]),
        ("200 steps", survey["steps_200"]),
        ("400 steps", survey["steps_400"]),
        ("Italian calibration", survey["external"]),
        ("Earlier period", sets["early"]["60"]),
        ("Direct quantiles", None),
    ]
    for i, (label, data) in enumerate(cases):
        r = (
            data["matched"]["gap_pp"]["scale"]
            if data
            else cue["survey"]["60"]["steps"]["direct"]["gap_pp"]
        )
        y = 38 + i * 26
        x = pos(r["delta"])
        a, b = map(pos, r["interval"])
        yield txt(6, y + 4, label, "head" if i in (0, 7) else "label")
        yield line(a, y, b, y, "bar" if data else "slope")
        yield dot(x, y, "teal") if data else diamond(x, y, "rust")
        yield txt(633, y + 4, interval(r, 1), "label", "end")


def tradeoff(cue):
    # Same scales. Exact expectations use all eligible IDs within each data source.
    def pos(f):
        return 48 + f * 4250

    def level(z):
        return 180 - 7 * z

    yield txt(0, 15, "Change in mean interval score (bpm)", "head")
    yield txt(491, 15, "At 5% false positives", "head")
    for y in (-5, 0, 5, 10, 15, 20):
        dy = level(y)
        yield txt(34, dy + 4, fp(y, 0), "tick", "end")
        yield line(pos(0), dy, pos(0.1), dy, "mark" if y == 0 else "grid")
    for f in range(0, 11, 2):
        yield txt(pos(f / 100), 237, str(f) + "%", "tick", "middle")
    for site, style, Y, label in (
        ("development", "slope", 62, "Spain"),
        ("survey", "bar", 163, "Apr–May"),
    ):
        data = cue[site]["60"]["cue"]
        left = 0.8 * data["A"]["score"]
        right = left + 0.1 * data["B"]["score"]
        point = next(g for g in data["grid"] if g["s"] == 0.8 and g["f"] == 0.05)[
            "score_change"
        ]
        x = pos(data["threshold_at_80"]["root"])
        yield line(pos(0), level(left), pos(0.1), level(right), style)
        yield dot(x, level(0), "cross", 4)
        a = pos(0.05)
        ymin, ymax = map(level, point["interval"])
        yield line(a, ymin, a, ymax, style)
        for b in (ymin, ymax):
            yield line(a - 4, b, a + 4, b, style)
        offsets = (a, level(point["delta"]))
        yield dot(*offsets, "teal") if site == "survey" else diamond(*offsets, "rust")
        yield txt(491, Y, label, "warm" if site == "development" else "accent")
        yield txt(491, Y + 19, interval(point), "label")
        yield txt(
            491,
            Y + 38,
            "Equal at " + fp(data["threshold_at_80"]["root"] * 100) + "%",
            "tick",
        )
    yield txt(
        263, 256, "False-positive rate among low-step endpoints", "head", "middle"
    )


# Order of first use in the manuscript. Keep article and release distinct.
SOURCES = (
    "pmid:35009581",
    "pmid:41266785",
    "pmid:40807812",
    "10.1093/imaiai/iaaa017",
    "pmid:39789790",
    "10.13026/hv8f-3w60",
    "pmid:38948410",
    "10.17632/3hbcscwz44.1",
    "10.3390/data5040091",
    "10.13026/cerq-fc86",
    "10.5281/zenodo.53894",
    "10.1198/016214506000001437",
    "10.2307/1913643",
    "10.48550/arxiv.1905.03222",
    "pmid:38626948",
)


def references():
    with (HERE / "sources.tsv").open(encoding="utf8") as f:
        rows = {r["id"]: r for r in csv.DictReader(f, delimiter="\t")}

    def doi(r):
        value = escape(r["doi"])
        return f'<a href="https://doi.org/{value}">{value}</a>'

    for i, key in enumerate(SOURCES, 1):
        r = rows[key]
        names = r["authors"].split("|")
        parts = []
        for raw in names[:3]:
            family, _, given = raw.partition(", ")
            parts.append(family + " " + "".join(t[0] for t in given.split()))
        authors = ", ".join(parts) + (" et al." if len(names) > 3 else ".")
        title = r["title"].rstrip(".")
        ref = f"{escape(authors)} {escape(title)}. <i>{escape(r['venue'])}</i> ({r['year']}). {doi(r)}"
        if key == "pmid:38626948":
            ref += f" · Affiliation correction {doi(rows['pmid:38636956'])}"
        yield f'<li id="ref{i}">{ref}</li>'


def render(source):
    sets, cue = load()
    g = sets["survey"]["60"]["matched"]
    sections = {
        "coverage": coverage_plot(g),
        "flow": flow(sets),
        "comparison": comparison(sets),
        "methods": methods(g),
        "sensitivity": sensitivity(sets, cue),
        "quantiles": quantiles(cue),
        "tradeoff": tradeoff(cue),
        "cues": cues(cue),
        "references": references(),
    }
    if sorted(re.findall(r"<!-- begin (\w+) -->", source)) != sorted(sections):
        raise ValueError("Expected one of each generated region")
    for key, rows in sections.items():
        first = f"<!-- begin {key} -->"
        last = f"<!-- end {key} -->"
        pre, rest = source.split(first)
        _, post = rest.split(last)
        source = pre + first + "\n" + "\n".join(rows) + "\n" + last + post
    return source


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    check = p.parse_args().check
    old = PAPER.read_text(encoding="utf8")
    filled = render(old)
    if check:
        if old != filled:
            raise SystemExit(
                "Regenerate the pulse paper with tools/evidence/pulse_paper.py"
            )
    else:
        PAPER.write_text(filled, encoding="utf8")
