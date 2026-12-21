"""Recreate the fixed-target manuscript from aggregate results only.

Every data table, plot and citation is local. The checks preserve the
distinction between pre-gap eligibility and ordinary issuance. Nothing
in this script reads participant files or needs nonstandard packages.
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
    from . import meal_paper as layout
else:
    import meal_paper as layout

tr, fp, txt, line, dot, diamond = (
    layout.tr,
    layout.fp,
    layout.txt,
    layout.line,
    layout.dot,
    layout.diamond,
)
HERE = Path(__file__).resolve().parent
PAPER = HERE.parents[1] / "docs/research/memory.html"
FILES = {
    "stream": "07ad861c8d869d8e2988868a384ec063191a2921dfe3576aed387eda00573446",
    "recovery": "d29a0892215fd19aa878056996ebe8a6059abbb8280f039d39cd9a6746a928dd",
    "state": "2f8cf394037be06a86431b55cb97754aba8840d65c2f205eeb7d82fd970791d7",
    "glucdict": "e22872931916e10ff9ce81e52e57dcdc23cb86293968f5831cfb9a1abfc85f98",
    "personal": "701014e789147ffe2500cb7abd14ef64a9c08846e16671fcd5f18ebff2ab7aed",
}
SOURCES = (
    "pmid:43061619",
    "pmid:43039081",
    "pmid:37106674",
    "pmid:29666385",
    "pmid:43054389",
    "pmid:22865931",
    "pmid:34073433",
    "10.1016/j.ijforecast.2013.04.002",
    "10.1016/j.ijforecast.2025.01.006",
    "10.1016/j.ijforecast.2025.07.002",
    "10.3115/v1/d14-1179",
    "10.13026/hv8f-3w60",
    "10.13026/aw6y-fc44",
    "pmid:34079049",
    "10.6084/m9.figshare.25939312.v1",
    "pmid:39024327",
    "pmid:38626948",
    "pmid:38636956",
    "pmid:42313825",
)
SITES = {"brno": "Brno", "duke": "Duke", "local": "Glucdict", "utc": "Glucdict UTC"}
BASES = {"fixed": "Fixed", "window": "Window", "summary": "Summary", "stream": "Stream"}
PRIMARY = "archive_minus_restart"


def rows(data, key):
    if key in ("brno", "duke"):
        return data["recovery"][key], data["state"][key]
    other = data["glucdict"][key]
    return other["recovery"], other["state"]


def support(z):
    return z["people"] if "people" in z else z["folders"]


def load():
    out = {}
    for key, sha in FILES.items():
        raw = (HERE / (key + "_results.json")).read_bytes()
        if sha256(raw).hexdigest() != sha:
            raise ValueError("Aggregate result changed for " + key)
        out[key] = json.loads(raw)
    if out["personal"]["reference_sha256"] != {
        k: v for k, v in FILES.items() if k != "personal"
    }:
        raise ValueError("Different online controls")
    for key in SITES:
        rec, state = rows(out, key)
        personal = out["personal"][key]
        overlap = rec["complete"]["none"]
        for first, second in (
            (state["ordinary"], personal["ordinary"]),
            (overlap, personal["overlap"]),
        ):
            if any(
                first[n] != second[n] for n in ("issued", "available", "used")
            ) or support(first) != support(second):
                raise ValueError("Issue support differs")
        z = overlap["changes"]
        if (
            abs(
                z["stream_minus_restart"]["scaled"]["change"]
                - z[PRIMARY]["scaled"]["change"]
                - z["stream_minus_archive"]["scaled"]["change"]
            )
            > 2e-6
        ):
            raise ValueError("Inconsistent aligned contrasts")
        for old, new in (
            ("stream", "stream_raw"),
            ("archive", "window_raw"),
            ("linear", "fixed_linear"),
        ):
            if (
                abs(
                    overlap["mae"][old]["scaled"]
                    - personal["overlap"]["mae"][new]["scaled"]
                )
                > 2e-6
            ):
                raise ValueError("Unreconciled archive estimates")
    return out


def signed(x, places=5):
    return ("+" if x > 0 else "") + fp(x, places)


def interval(z, places=5):
    return (
        signed(z["change"], places)
        + " ["
        + ", ".join(signed(v, places) for v in z["limits"])
        + "]"
    )


def units(mae, k):
    return " / ".join(fp(h[k]) for h in mae["horizons"])


def flow(data):
    for key, label in SITES.items():
        rec, state = rows(data, key)
        all_issues = data["personal"][key]["issues"]
        ordinary = state["ordinary"]
        vals = (
            all_issues,
            ordinary["issued"],
            state["restore"]["0"]["issued"],
            rec["anchors"],
            rec["complete"]["none"]["issued"],
        )
        yield tr(label, support(ordinary), *(f"{v:,}" for v in vals))


def revision(data):
    for key, label in SITES.items():
        z = rows(data, key)[0]["complete"]["none"]
        rev = z["revision"]["restart"]
        diff = z["changes"][PRIMARY]
        g, p = (diff[k]["change"] for k in ("glucose", "pulse"))
        yield tr(
            label,
            *(" / ".join(fp(row[k]) for row in rev) for k in (0, 1)),
            signed(g, 3),
            signed(p, 3),
            f"{diff['scaled']['improved']} / {support(z)}",
        )


def gap(data):
    for key, label in SITES.items():
        z = rows(data, key)[0]["complete"]["none"]
        for method, tag in [
            ("restart", "Restart"),
            ("archive", "Archive"),
            ("stream", "Stream"),
            ("linear", "Linear"),
            ("last_anchor", "Hold"),
        ]:
            item = z["mae"][method]
            yield tr(
                label + " · " + tag,
                units(item, 0),
                units(item, 1),
                fp(item["scaled"], 5),
            )


def partial(data):
    for key, label in SITES.items():
        rec = rows(data, key)[0]
        for name, title in (
            ("restart", "Restart"),
            ("continue", "Continue"),
            ("stream", "Stream"),
        ):

            def value(case, rec=rec, name=name):
                return fp(rec["complete"][case]["mae"][name]["scaled"], 4)

            yield tr(
                label + " · " + title,
                *(
                    value(k)
                    for k in (
                        "none",
                        "last_5",
                        "last_15",
                        "last_30",
                        "all",
                        "glucose",
                        "pulse",
                    )
                ),
            )


def missing(data):
    for key, label in SITES.items():
        rec = rows(data, key)[0]
        z = rec["natural"]
        yield tr(
            label,
            z["issued"],
            support(z),
            rec["silent"]["issued"],
            *(" / ".join(str(x[k]) for x in z["used"]) for k in (0, 1)),
            interval(z["changes"]["stream_minus_restart"]["scaled"], 4),
        )


def ablation(data):
    for item in data["state"]["arms"]:
        yield tr(
            item.title(),
            *(
                fp(rows(data, k)[1][task]["mae"][item]["scaled"], 5)
                if task == "ordinary"
                else fp(rows(data, k)[1]["restore"]["0"]["mae"][item]["scaled"], 5)
                for task in ("ordinary", "gap")
                for k in ("brno", "duke", "local")
            ),
        )


def hidden(data):
    for key, label in SITES.items():
        state = rows(data, key)[1]

        def contrast(condition):
            return condition["changes"]["stream_minus_summary"]["scaled"]

        yield tr(
            label,
            interval(contrast(state["restore"]["0"])),
            *(signed(contrast(item)["change"]) for item in state["seeds"].values()),
            signed(contrast(state["restore"]["1"])["change"]),
            signed(contrast(state["ordinary"])["change"]),
        )


def timing(data):
    for key, label in SITES.items():
        z = rows(data, key)[1]["ordinary"]
        diff = z["changes"]["stream_minus_window"]
        val = (
            interval(
                data["stream"][key]["timing"]["primary"]["changes"][
                    "stream_minus_stream_reset"
                ]["scaled"],
                4,
            )
            if key in ("brno", "duke")
            else "—"
        )
        yield tr(
            label,
            interval(diff["scaled"], 4),
            f"{diff['scaled']['improved']} / {support(z)}",
            val,
        )


def adjusted(data):
    for key, label in SITES.items():
        z = data["personal"][key]["ordinary"]
        change = z["changes"]
        result = change["summary_linear_minus_window_linear"]
        yield tr(
            label,
            signed(change["summary_raw_minus_window_raw"]["scaled"]["change"]),
            interval(result["scaled"]),
            f"{result['scaled']['improved']} / {support(z)}",
            signed(result["glucose"]["change"], 3),
            signed(result["pulse"]["change"], 3),
        )


def correction(data):
    for key, label in SITES.items():
        s = data["personal"][key]
        for name, model in BASES.items():
            code = name + "_linear_minus_" + name + "_raw"
            item = s["ordinary"]["changes"][code]["scaled"]
            mae = s["ordinary"]["mae"]
            yield tr(
                label + " · " + model,
                *(
                    fp(mae[name + "_" + suffix]["scaled"], 5)
                    for suffix in ("raw", "offset", "linear")
                ),
                str(item["improved"]) + " / " + str(support(s["ordinary"])),
                signed(s["first_day"]["changes"][code]["scaled"]["change"], 5),
                fp(s["overlap"]["mae"][name + "_linear"]["scaled"], 5),
            )


def labels_table(data):
    for name in ("overlap", "restore", "ordinary"):
        for key, label in SITES.items():
            rec, state = rows(data, key)
            z = {
                "overlap": rec["complete"]["none"],
                "restore": state["restore"]["0"],
                "ordinary": state["ordinary"],
            }[name]
            tag = {"overlap": "Aligned", "restore": "Masked", "ordinary": "Ordinary"}[
                name
            ]
            yield tr(
                tag + " · " + label,
                f"{z['issued']:,}",
                *(" / ".join(f"{pair[i]:,}" for pair in z["used"]) for i in (0, 1)),
            )


def bibliography():
    versions = {
        "10.6084/m9.figshare.25939312.v1": "1",
        "10.13026/aw6y-fc44": "1.1.3",
        "10.13026/hv8f-3w60": "1.0.0",
    }
    with (HERE / "sources.tsv").open(encoding="utf-8") as fh:
        records = {r["id"]: r for r in csv.DictReader(fh, delimiter="\t")}
    for i, k in enumerate(SOURCES, 1):
        r = records[k]
        if not r["doi"]:
            raise ValueError("Missing persistent identifier")

        def short(name):
            family, _, first = name.partition(", ")
            initials = "".join(p[0] for p in first.split())
            return (family + " " + initials).strip()

        byline = r["authors"].split("|") if r["authors"] else []
        if byline:
            authors = ", ".join(short(x) for x in byline[:4]) + (
                " et al. " if len(byline) > 4 else ". "
            )
        else:
            authors = ""
        title = r["title"].rstrip(".")
        if k in versions:
            title += f" [dataset, v{versions[k]}]"
        doi = escape(r["doi"])
        ref = f'{escape(authors + title)}. <i>{escape(r["venue"])}</i> ({r["year"]}). <a href="https://doi.org/{doi}">{doi}</a>'
        yield f'<li id="ref{i}">{ref}</li>'


def rect(x, y, w, h, style, radius=3):
    return f'<rect class="{style}" x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="{h:.2f}" rx="{radius}"/>'


def timeline(mobile):
    """One square per 5 min. Half-open history includes the latest pair."""
    # Body spans 48 bins, 36 in history, 12 still in the future.
    start = 12 if mobile else 136
    dx = 5.75 if mobile else 10

    def pos(n):
        return start + dx * n

    y1, y2 = (74, 155) if mobile else (65, 120)
    for j, x in enumerate((0, 12, 24, 36, 48)):
        yield txt(
            pos(x),
            15,
            ["06", "07", "08", "09", "10"][j] + ("" if mobile else ":00"),
            "head" if x in (24, 36) else "tick",
            "middle",
        )
        yield line(pos(x), 22, pos(x), y2 + 30, "mark" if j in (2, 3) else "grid")
    yield txt(pos(24), 36, "A", "accent", "middle")
    yield txt(pos(36), 36, "T", "warm", "middle")
    for y, begin, end, title, fill in (
        (y1, 0, 24, "Archive at A", "teal"),
        (y2, 12, 36, "Restart at T", "rust"),
    ):
        yield txt(8, y - 12 if mobile else y + 11, title, "head")
        for j in range(begin, end):
            yield rect(pos(j) + 0.75, y, dx - 1.5, 14, fill if j < 24 else "blank", 1)
        yield line(pos(end), y + 7, pos(48), y + 7, "bar" if begin == 0 else "slope")
        for x in (42, 48):
            yield dot(pos(x), y + 7, "cross", 4.6)
    y = y2 + 36
    yield line(pos(42), y1 + 13, pos(42), y - 14, "mark")
    yield txt(pos(42), y + 2, "09:30", "tick", "middle")
    yield txt(pos(48), y + 2, "10:00" if not mobile else "10", "tick", "middle")
    for i, (col, name) in enumerate(
        [
            ("teal", "Earlier input"),
            ("rust", "Retained"),
            ("blank", "Hidden"),
            ("cross", "Target"),
        ]
    ):
        x = 8 + i * (76 if mobile else 157)
        if i == 3:
            yield dot(x + 6, y + 24, "cross", 4)
        else:
            yield rect(x, y + 19, 10, 10, col, 1)
        yield txt(x + 15, y + 28, name if not mobile or i > 0 else "Earlier", "tick")


def forest(data, mobile, *, learn=False):
    """Each strip uses a common sign convention and one horizontal scale."""
    if learn:
        series = [
            ("Summary − Window, raw", "summary_raw_minus_window_raw"),
            ("Summary − Window, corrected", "summary_linear_minus_window_linear"),
            ("Stream − Summary, corrected", "stream_linear_minus_summary_linear"),
        ]

        def extract(key, contrast):
            return data["personal"][key]["ordinary"]["changes"][contrast]["scaled"]

        ticks = [-0.02, -0.01, 0, 0.01]
        lo, hi = -0.032, 0.018
    else:
        series = [
            ("Stream − Restart", "stream_minus_restart"),
            ("Archive − Restart", PRIMARY),
            ("Stream − Archive", "stream_minus_archive"),
        ]

        def extract(key, contrast):
            return rows(data, key)[0]["complete"]["none"]["changes"][contrast]["scaled"]

        ticks = [-0.06, -0.04, -0.02, 0, 0.02]
        lo, hi = -0.07, 0.022
    start, end = (91, 302) if mobile else (115, 402)
    row, step = (39, 190) if mobile else (20, 113)

    def x(v):
        return start + (end - start) * (v - lo) / (hi - lo)

    for t in ticks:
        yield txt(x(t), 14, fp(t, 2) if t else "0", "tick", "middle")
    if not mobile:
        yield txt(630, 14, "Scaled MAE change [95% limits]", "tick", "end")
    for i, (label, contrast) in enumerate(series):
        top = 37 + step * i
        yield txt(5, top, label, "warm" if i == 1 else "head")
        for t in ticks:
            yield line(
                x(t),
                top + 7,
                x(t),
                top + 4 * row + 5 - (13 if mobile else 0),
                "mark" if t == 0 else "grid",
            )
        for j, (key, site) in enumerate(SITES.items()):
            z = extract(key, contrast)
            l, h = z["limits"]
            if not lo <= l <= z["change"] <= h <= hi:
                raise ValueError("Forest interval outside axis")
            cy = top + row * (j + 1) - (20 if mobile else 4)
            hot = i == 1
            yield txt(5, cy + 4, site, "tick" if mobile else "")
            col = "slope" if hot else "bar"
            yield line(x(l), cy, x(h), cy, col)
            for v in (l, h):
                yield line(x(v), cy - 2.6, x(v), cy + 2.6, col)
            if key == "utc":
                yield diamond(x(z["change"]), cy, "cross")
            else:
                yield dot(x(z["change"]), cy, "rust" if hot else "teal", 3.95)
            if mobile:
                yield rect(82, cy + 6, 224, 15, "paper", 0)
            yield txt(
                301 if mobile else 630,
                cy + (18 if mobile else 4),
                interval(z, 5),
                "tick" if mobile else "value",
                "end",
            )


def restoration(data, mobile):
    """Revealing the last few minutes can flip the history contrast."""
    left, right = (38, 295) if mobile else (51, 612)
    top, low = -0.006, 0.004

    def x(minute):
        return left + (right - left) * minute / 60.0

    def y(value):
        return 16 + (250 if mobile else 194) * (low - value) / (low - top)

    for v in (-0.006, -0.004, -0.002, 0, 0.002, 0.004):
        yield line(left, y(v), right, y(v), "mark" if v == 0 else "grid")
        yield txt(left - 6, y(v) + 4, fp(v, 3) if v else "0", "tick", "end")
    for minute in (0, 5, 15, 30, 60):
        yield txt(x(minute), y(top) + 20, str(minute), "tick", "middle")
    yield txt((left + right) / 2, y(top) + 41, "Minutes restored", "tick", "middle")
    for i, (key, col, stroke) in enumerate(
        [
            ("brno", "teal", "bar"),
            ("duke", "rust", "slope"),
            ("local", "indigo", "contrast"),
        ]
    ):
        vals = rows(data, key)[1]["restore"]
        prev = None
        for n in (0, 1, 3, 6, 12):
            value = vals[str(n)]["changes"]["stream_minus_summary"]["scaled"]["change"]
            if not top <= value <= low:
                raise ValueError("Restore result outside axis")
            coord = x(5 * n), y(value)
            if prev:
                yield line(*prev, *coord, stroke)
            yield diamond(*coord, col) if i == 2 else dot(*coord, col, 4)
            prev = coord
        lx = 20 + i * (89 if mobile else 172)
        ly = y(top) + 64
        yield line(lx - 9, ly, lx + 9, ly, stroke)
        yield diamond(lx, ly, col) if i == 2 else dot(lx, ly, col, 4)
        yield txt(lx + 15, ly + 4, SITES[key], "tick")


def render(source):
    data = load()
    refs = list(bibliography())
    sections = {
        "flow": flow(data),
        "revision": revision(data),
        "gap": gap(data),
        "partial": partial(data),
        "missing": missing(data),
        "timing": timing(data),
        "ablation": ablation(data),
        "hidden": hidden(data),
        "adjusted": adjusted(data),
        "correction": correction(data),
        "labels": labels_table(data),
        "references": refs[:10],
        "releases": refs[10:],
    }
    for flag in (False, True):
        key = "m_" if flag else ""
        sections[key + "timeline"] = timeline(flag)
        sections[key + "archiveplot"] = forest(data, flag)
        sections[key + "learnplot"] = forest(data, flag, learn=True)
        sections[key + "restoreplot"] = restoration(data, flag)
    for marker in ("begin", "end"):
        if sorted(re.findall(r"<!-- " + marker + r" (\w+) -->", source)) != sorted(
            sections
        ):
            raise ValueError("Expected one of each generated region")
    for name, values in sections.items():
        before, after = f"<!-- begin {name} -->", f"<!-- end {name} -->"
        pre, rest = source.split(before)
        _, post = rest.split(after)
        source = pre + before + "\n" + "\n".join(values) + "\n" + after + post
    return layout.labels(source)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    raw = PAPER.read_text(encoding="utf8")
    generated = render(raw)
    if args.check:
        if generated != raw:
            raise SystemExit("Regenerate with tools/evidence/memory_paper.py")
    else:
        PAPER.write_text(generated, encoding="utf8")
