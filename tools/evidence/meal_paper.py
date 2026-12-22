"""Generate all tables, charts and citations for the repeated-meal draft.
The inputs are group summaries. No participant files
or nonstandard packages are needed to reproduce the static article.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
from hashlib import sha256
from html import escape
from pathlib import Path

if __package__:
    from . import pulse_paper as mark
else:
    import pulse_paper as mark

tr, fp, line, txt, dot, diamond = (
    mark.tr,
    mark.fp,
    mark.line,
    mark.txt,
    mark.dot,
    mark.diamond,
)
HERE = Path(__file__).resolve().parent
PAPER = HERE.parents[1] / "docs/research/meals.html"
FILES = {
    "meal_repeats": "d119b0a4d46eaf4fc6d085e31d87eb77e661b4f43ef99ebbea0a96045f1e7b58",
    "dual_cgm": "116e079b35ecc9e1cf05338b56ef86c699b1bc641383d007576fd6bd9d6bddf9",
    "meal_common": "e2b570579f184787f6e09e583604321210094ed72c1d581a60ec5715f6589523",
    "meal_objective": "6f295f3c3a9f32e068497a8c51d6b16e0d4ffe1a807a94d14d82e400491525c0",
    "meal_memory": "776182dcbbd9bbb83708e6bccbbbb17244b46e2c484eae7a159004b3f4ed7d75",
    "food_transfer": "d3c798ed0696bd13b35aac618cf43c0e04e7c270358f73b9ca5b4bce5b04b41d",
}
PANELS = {
    "wu": "Wu",
    "rice": "Rice subset",
    "hall": "Hall",
    "same": "CGMacros, same",
    "switched": "CGMacros, switched",
}
SOURCES = (
    "pmid:40467897",
    "pmid:30040822",
    "pmid:39755436",
    "pmid:38866975",
    "pmid:40754388",
    "pmid:42177949",
    "pmid:32766882",
    "pmid:35134821",
    "pmid:43077697",
    "10.21203/rs.3.rs-11558064/v1",
    "STANFORD-CGMDB",
    "10.1371/journal.pbio.2005143.s015",
    "pmid:40998842",
    "10.13026/3z8q-x658",
    "pmid:10851218",
    "10.5281/zenodo.23526695",
    "pmid:42783796",
    "10.13026/hv8f-3w60",
    "10.13026/aw6y-fc44",
)


def load():
    out = {}
    for k, h in FILES.items():
        raw = (HERE / (k + "_results.json")).read_bytes()
        if sha256(raw).hexdigest() != h:
            raise ValueError(f"Review figures, tables and interpretation of {k}")
        out[k] = json.loads(raw)
    obj = out["meal_objective"]
    sensor = out["dual_cgm"]
    base = out["meal_common"]
    if (
        base["archive"] != sensor["archive"]
        or sensor["archive"] != obj["releases"][2]
        or sensor["wu"] != obj["releases"][0]
        or base["wu"] != sensor["wu"]
    ):
        raise ValueError("Source revisions differ")
    return out


def signed(x, places=2):
    return ("+" if x > 0 else "") + fp(x, places)


def interval(x, places=2):
    return "[" + ", ".join(signed(v, places) for v in x) + "]"


def flow(r):
    s = r["meal_repeats"]["sample"]
    c = r["dual_cgm"]["eligibility"]
    for k, tag, records in [
        ("wu", "7 foods", s["wu"]["plain"]),
        ("rice", "Rice ± preload", s["wu"]["rice"]),
        ("hall", "3 breakfasts", s["hall"]),
        ("switched", "4 shakes", {"ids": c["files"], "completeEpisodes": c["usable"]}),
    ]:
        p = r["meal_objective"]["panels"][k]
        yield tr(
            "CGMacros" if k == "switched" else PANELS[k],
            tag,
            records["ids"],
            records["completeEpisodes"],
            p["participants"],
            p["pairs"],
        )


def fit_results(r):
    src = r["meal_repeats"]["results"]["wu"]
    for k, label in [
        ("zero", "No difference"),
        ("mean", "Recipe mean"),
        ("copy", "Copy"),
        ("scale", "Scale"),
        ("both", "Scale + detail"),
        ("shrink", "One weight"),
    ]:
        m = src["metrics"][k]
        yield tr(
            label,
            fp(m["levelMAE"]) if "levelMAE" in m else "—",
            fp(m["mae"]),
            fp(m["meanGapMAE"]),
            fp(100 * m["directionAgreement"], 1) + "%",
        )


def crossed(r):
    s = r["dual_cgm"]["scores"]
    for key, label in [
        ("zero", "Zero"),
        ("mean", "Recipe mean"),
        ("copy", "Copy"),
        ("shrink", "Retain 22.96%"),
        ("averaged", "Two histories¹"),
    ]:
        yield tr(
            label,
            *(
                fp(s[m][key][k], 3 if k == "switched" and m == "contrast" else 2)
                for m in ("meal", "contrast")
                for k in ("same", "switched")
            ),
        )


def copy_errors(r):
    for k, label in PANELS.items():
        row = r["meal_objective"]["panels"][k]
        c = row["copy"]
        n = row["participants"]
        a, b = c["meal"], c["contrast"]
        yield tr(
            label,
            signed(b["change"] / 2),
            signed(c["sharedError"]["change"]),
            signed(a["change"]),
            a["improved"],
            n - b["improved"] - b["tied"],
            f"{row['copyReversal']} / {n}",
        )


def objective_table(r):
    for k, label in PANELS.items():
        row = r["meal_objective"]["panels"][k]
        v = row["mae"]
        yield tr(
            label,
            *(
                fp(v[fit][task])
                for task in ("meal", "contrast")
                for fit in ("fitMeal", "fitContrast")
            ),
            f"{row['objectiveReversal']} / {row['participants']}",
        )


def breakfast_lunch(r):
    base = r["meal_common"]
    for key, mode, label in [
        ("repeated", "switched", "Same recipes¹"),
        ("repeated", "same", "Same, one device¹"),
        ("primary", "switched", "New lunches"),
        ("primary", "same", "New, one device"),
        ("early", "switched", "Earlier baseline"),
        ("excludeFromReference", "switched", "Restricted means²"),
    ]:
        row = base[key]
        v = row[mode]["level"]
        a, b = ("shrink", "separate") if key == "repeated" else ("mean", "common")
        d = v["comparison"]
        yield tr(
            label,
            row["people"],
            fp(v["mae"][a]),
            fp(v["mae"][b]),
            signed(d["change"]),
            interval(d["limits"]),
        )


def generalization(r):
    for k, label in [("brno", "Brno"), ("duke", "Duke")]:
        v = r["meal_memory"][k]["after3"]
        raw = v["metrics"]
        yield tr(
            label,
            v["people"],
            *(
                fp(raw[a]["mae"])
                for a in ("zero", "population", "other_adaptive", "adaptive")
            ),
            fp(r["meal_common"][k]["contrast"]["mae"]["common"]),
        )


def references(source_ids=SOURCES):
    with (HERE / "sources.tsv").open(encoding="utf-8") as f:
        rows = {r["id"]: r for r in csv.DictReader(f, delimiter="\t")}
    versions = {
        "10.13026/3z8q-x658": "1.0.0",
        "10.13026/aw6y-fc44": "1.1.3",
        "10.13026/hv8f-3w60": "1.0.0",
    }
    for i, key in enumerate(source_ids, 1):
        r = rows[key]

        def short(name):
            last, _, first = name.partition(", ")
            return last + (" " + "".join(x[0] for x in first.split()) if first else "")

        author = r["authors"].split("|")
        names = ", ".join(short(x) for x in author[:3]) + (
            " et al." if len(author) > 3 else "."
        )
        if r["doi"]:
            doi = escape(r["doi"])
            link = f'<a href="https://doi.org/{doi}">{doi}</a>'
        else:
            site = escape(r["site"])
            link = f'<a href="https://{site}">{site}</a>'
        info = {"dataset": " [data]", "preprint": " [preprint]"}.get(r["kind"], "")
        if key in versions:
            info = f" [data, v{versions[key]}]"
        ref = f"{escape(names)} {escape(r['title'].rstrip('.'))}{info}. <i>{escape(r['venue'])}</i> ({r['year']}). {link}"
        yield f'<li id="ref{i}">{ref}</li>'


def illustration(*, compact=False):
    def pos(x):
        return 13 + 7 * x if compact else 135 + 6 * x

    if not compact:
        yield txt(6, 15, "Two meals", "head")
        yield txt(486, 15, "Meal error", "head", "end")
        yield txt(634, 15, "Difference error", "head", "end")
    for tick in range(0, 41, 10):
        x = pos(tick)
        if not compact:
            yield line(x, 23, x, 134)
        yield txt(x, 15, str(tick), "tick", "middle")
    for j, (name, a, b) in enumerate(
        [("Observed", 20, 30), ("Estimate 1", 10, 20), ("Estimate 2", 18, 36)]
    ):
        y = 38 + 55 * j if compact else 42 + 39 * j
        if compact:
            for tick in range(0, 41, 10):
                yield line(pos(tick), y - 11, pos(tick), y + 11)
        yield txt(5, y + (26 if compact else 4), name, "head" if not j else "label")
        yield line(pos(a), y, pos(b), y, "tie")
        yield dot(pos(a), y, "teal")
        yield diamond(pos(b), y, "rust")
        for loc, v, g, label in [
            (
                183 if compact else 486,
                (abs(a - 20) + abs(b - 30)) / 2,
                "accent",
                "Meal error",
            ),
            (308 if compact else 634, abs(b - a - 10), "warm", "Diff. error"),
        ]:
            val = f"{v:g}" if j else "—"
            yield txt(
                loc,
                y + (26 if compact else 4),
                f"{label} {val}" if compact else val,
                g if j == 2 else "label",
                "end",
            )


def changes(r, copy=False, *, compact=False):
    """Paired changes. In portrait mode the labels sit above each row."""
    ticks, lo, hi = (
        ((-20, -15, -10, -5, 0, 5, 10), -22, 13)
        if copy
        else ((-8, -6, -4, -2, 0, 2, 4), -8, 4)
    )

    def pos(x):
        if not lo <= x <= hi:
            raise ValueError("Figure range")
        if compact:
            return 13 + 127 * (x - lo) / (hi - lo)
        return 167 + 264 * (x - lo) / (hi - lo)

    end = 307 if compact else 635
    if not compact:
        yield txt(6, 15, "Evaluation", "head")
    yield txt(end, 15, "Change [95% limits]", "head", "end")
    for tick in ticks:
        if not compact:
            yield line(pos(tick), 26, pos(tick), 262, "grid" if tick else "mark")
        if not compact or not tick or tick % 4 == 0 or tick in (ticks[0], ticks[-1]):
            yield txt(
                pos(tick), 15, fp(tick, 0), "head" if tick == 0 else "tick", "middle"
            )
    for i, (key, name) in enumerate(PANELS.items()):
        r0 = r["meal_objective"]["panels"][key]
        y = 65 + 81 * i if compact else 44 + 48 * i
        yield txt(
            5,
            y + (-22 if compact else 12),
            name,
            "head" if key == "switched" or compact else "label",
        )
        if compact:
            for t in ticks:
                yield line(pos(t), y - 12, pos(t), y + 29, "grid" if t else "mark")
        for j, k in enumerate(("meal", "contrast")):
            row = r0["copy" if copy else "objective"][k]
            limits = r0["reweightedCopy"][k] if copy else row["limits"]
            a, b = map(pos, limits)
            z = y + (20 if compact else 17) * j
            yield line(a, z, b, z, "slope" if j else "bar")
            x = pos(row["change"])
            yield diamond(x, z, "rust") if j else dot(x, z, "teal")
            yield txt(
                end,
                z + 4,
                signed(row["change"]) + "   " + interval(limits),
                "warm" if j else "accent",
                "end",
            )
        if i < 4:
            bottom = y + (36 if compact else 32)
            yield line(6, bottom, end, bottom)


def switch_plot(*, compact=False):
    def pos(x):
        return 14 + 56 * x if compact else 159 + 50 * x

    if not compact:
        yield txt(5, 15, "Observation order", "head")
        for x, tag in [(474, "Same"), (555, "Switch"), (634, "Δ MAE")]:
            yield txt(x, 15, tag, "head", "end")
    for tick in range(6):
        if not compact:
            yield line(pos(tick), 24, pos(tick), 187)
        yield txt(pos(tick), 15, str(tick), "tick", "middle")
    for j, (name, u, v) in enumerate(
        [("No overlap", 4, 5), ("Same order", 1, 2), ("Reversed", 2, 1)]
    ):
        y = 36 + j * 78 if compact else 41 + j * 57
        if compact:
            for tick in range(6):
                yield line(pos(tick), y - 10, pos(tick), y + 31)
        yield txt(5, y + (49 if compact else 13), name, "head")
        for row, (a, b) in enumerate([(0, 3), (u, v)]):
            z = y + row * 20
            style = "teal" if not row else "rust"
            yield line(pos(a), z, pos(b), z, "slope" if row else "bar")
            yield dot(pos(a), z, style)
            yield diamond(pos(b), z, style)
        same = (abs(u) + abs(v - 3)) / 2
        other = (abs(v) + abs(u - 3)) / 2
        for loc, loss, label in [
            (164 if compact else 474, same, "Same"),
            (241 if compact else 555, other, "Switch"),
        ]:
            yield txt(
                loc,
                y + (49 if compact else 13),
                (label + " " if compact else "") + fp(loss, 1),
                "label",
                "end",
            )
        yield txt(
            308 if compact else 634,
            y + (49 if compact else 13),
            ("Δ " if compact else "") + signed(other - same, 1),
            "warm" if other > same else "accent",
            "end",
        )


def labels(html):
    """Reuse each table's headings for the stacked small-screen view."""

    def fill(match):
        header, body = match.groups()
        keys = re.findall(r'<th scope="col">([^<>]+)</th>', header)[1:]
        cells = re.findall(r"<td>([^<>]*)</td>", body)
        if not keys or not cells or len(cells) != len(keys) * body.count("<tr>"):
            raise ValueError("Check each column has a heading")
        seq = iter(keys * (len(cells) // len(keys)))
        return header + re.sub(
            "<td>", lambda _: '<td data-label="' + next(seq) + '">', body
        )

    return re.sub(r"(<thead>.*?</thead>)(.*?)(?=</tbody>)", fill, html, flags=re.DOTALL)


def render(source):
    r = load()
    refs = list(references())
    sections = {
        "illustration": illustration(),
        "m_illustration": illustration(compact=True),
        "m_copyplot": changes(r, True, compact=True),
        "m_objectiveplot": changes(r, compact=True),
        "m_switchplot": switch_plot(compact=True),
        "flow": flow(r),
        "fit": fit_results(r),
        "crossed": crossed(r),
        "copyerrors": copy_errors(r),
        "copyplot": changes(r, True),
        "objectives": objective_table(r),
        "objectiveplot": changes(r),
        "switchplot": switch_plot(),
        "transfer": breakfast_lunch(r),
        "logs": generalization(r),
        "references": refs[:10],
        "releases": refs[10:],
    }
    for marker in ("begin", "end"):
        if sorted(re.findall(r"<!-- " + marker + r" (\w+) -->", source)) != sorted(
            sections
        ):
            raise ValueError("Expected a unique marker for each section")
    for name, rows in sections.items():
        left, right = f"<!-- begin {name} -->", f"<!-- end {name} -->"
        pre, rest = source.split(left)
        _, post = rest.split(right)
        source = pre + left + "\n" + "\n".join(rows) + "\n" + right + post
    return labels(source)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    old = PAPER.read_text(encoding="utf8")
    result = render(old)
    if args.check:
        if result != old:
            raise SystemExit("Rebuild the repeated-meal article")
    else:
        PAPER.write_text(result, encoding="utf8")
