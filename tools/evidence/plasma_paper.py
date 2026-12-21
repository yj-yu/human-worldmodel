"""Render tables and accessible figures for the paired glucose manuscript.

The renderer requires only Python. It reads pinned aggregate records.
See CHALLENGE.md, CHALLENGE_INSULIN.md and CHALLENGE_SITES.md for the
separate analyses and source-level checks that produce these records.
"""

from __future__ import annotations

import argparse
import json
import re
from hashlib import sha256
from html import escape
from itertools import pairwise
from pathlib import Path

if __package__:
    from . import meal_paper as art
else:
    import meal_paper as art

HERE = Path(__file__).resolve().parent
PAPER = HERE.parents[1] / "docs/research/plasma.html"
FILES = {
    "results": "6ea4a36696366ffef2605906d25550db35b89f4e5df3c375e3a1e83fdc940e35",
    "insulin_results": "355874bc8066caa96f1b978eab995120c7ed94f91c4e64a3c21c8ac00e559671",
    "sites_results": "844dce1b447bcffb1bd4911c8eb8bd2dca52643f953f9967490f4b85fe5cde6a",
    "fit": "a2c2fd056b1d7bc96ca2647de6ad8ef4c60cdb20bc5ce667ebff07a6268ec5cb",
    "insulin_fit": "b6fca83aef8f060daa58c375ef4f9343aa98cf9e085e6375b9d2d2a40e9ddc2a",
}
VISITS = (("rest", "Rest"), ("exercise", "Cycling"))
COORD = {"level": "L", "rise": "R", "late": "T"}
tr, fp, sg, ci, txt, line, dot, diamond = (
    art.tr,
    art.fp,
    art.signed,
    art.interval,
    art.txt,
    art.line,
    art.dot,
    art.diamond,
)
SOURCES = (
    (
        "Isaksen VT, Larsen MA, Goll R et al. Correlations between modest weight loss and leptin to adiponectin ratio, insulin and leptin resensitization in a small cohort of Norwegian individuals with obesity. Endocr Metab Sci. 2023, 12, 100134.",
        "10.1016/j.endmts.2023.100134",
    ),
    (
        "Isaksen VT, Larsen MA, Goll R et al. Replication data for the Norwegian study of weight loss and resensitization. DataverseNO, 2019, v1.3.",
        "10.18710/KRYLXN",
    ),
    (
        "de Boer IH, Zelnick L, Afkarian M et al. Impaired glucose and insulin homeostasis in moderate-severe CKD. J Am Soc Nephrol. 2016, 27, 2861–2871.",
        "10.1681/ASN.2015070756",
    ),
    (
        "Ahmadi A, Gamboa J, Norman J et al. Impaired incretin homeostasis in nondiabetic moderate-to-severe CKD. Clin J Am Soc Nephrol. 2025, 20, 12–22.",
        "10.2215/CJN.0000000000000566",
    ),
    (
        "Ahmadi A. SUGAR study metadata. Figshare, 2024, v1.",
        "10.6084/m9.figshare.24978102.v1",
    ),
    (
        "Edinburgh RM, Hengist A, Smith HA et al. Prior exercise alters the difference between arterialised and venous glycaemia. Implications for blood sampling procedures. Br J Nutr. 2017, 117, 1414–1421.",
        "10.1017/S0007114517001362",
    ),
    (
        "Edinburgh R, Hengist A, Smith H et al. Dataset for the study of prior exercise and arterialised and venous glycaemia. University of Bath Research Data Archive, 2017, v1.",
        "10.15125/BATH-00352",
    ),
    (
        "Knopp JL, Holder-Pearson L, Chase JG. Insulin units and conversion factors. A story of truth, boots, and faster half-truths. J Diabetes Sci Technol. 2019, 13, 597–600.",
        "10.1177/1932296818805074",
    ),
    (
        "Collins GS, Moons KGM, Dhiman P et al. TRIPOD+AI statement. Updated guidance for reporting clinical prediction models that use regression or machine learning methods. BMJ. 2024, 385, e078378.",
        "10.1136/bmj-2023-078378",
    ),
    (
        "Fisher A, Rudin C, Dominici F. All models are wrong, but many are useful. Learning a variable’s importance by studying an entire class of prediction models simultaneously. J Mach Learn Res. 2019, 20(177), 1–81.",
        "https://jmlr.org/papers/v20/18-760.html",
    ),
)


def load():
    data = {}
    for key, digest in FILES.items():
        raw = (HERE / f"challenge_{key}.json").read_bytes()
        if sha256(raw).hexdigest() != digest:
            raise ValueError(f"Review changed aggregate {key}")
        data[key] = json.loads(raw)
    first, ex, bath, model, reduced = data.values()
    if not (
        first["plan"] == model["plan"]
        and ex["plan"] == reduced["plan"]
        and bath["fits"] == ex["freeze"]
        and bath["transition"] == ex["recurrent_freeze"] == first["fit"]
    ):
        raise ValueError("Freeze mismatch")
    if first["primary"]["n"] != ex["n"] or ex["exchange"]["pairs"] != ex["n"] * (
        ex["n"] - 1
    ):
        raise ValueError("Exchange population")
    for key, _ in VISITS:
        section = bath["visits"][key]
        diff = section["switch"]["difference"]
        if (
            abs(
                sum(x["mean"] for pair in section["switch"]["terms"] for x in pair)
                - diff["predicted"]["mean"]
            )
            > 1e-6
        ):
            raise ValueError("Paired term decomposition")
    return data


def refs():
    for i, (text, uri) in enumerate(SOURCES, 1):
        link = uri if uri.startswith("https:") else "https://doi.org/" + uri
        label = "Article" if link == uri else uri
        yield f'<li id="ref{i}">{escape(text)} <a href="{link}">{label}</a></li>'


def performance(d):
    first = d["results"]
    for k, name in (
        ("full", "Two assays"),
        ("last", "Last value"),
        ("fasting", "Fasting"),
        ("midpoint", "Midpoint"),
        ("glucose", "Glucose only"),
        ("levels", "No velocity"),
        ("direct", "Direct, both"),
        ("humet", "Hourly transfer"),
    ):
        rec = first["control_60_120"][k]
        v = (
            first["primary"]
            if k == "last"
            else d["insulin_results"]["secondary"].get(k)
        )
        delta = (
            f"{sg(v['change'])} {ci(v['interval'])}"
            if v
            else ("Reference" if k == "full" else "—")
        )
        yield tr(name, fp(rec["mae"][0]), sg(rec["bias"][0]), delta)


def horizon(d):
    for t, rec in d["results"]["by_issue"].items():
        z = rec["full"]
        yield tr(
            t + " min",
            fp(z["mae"][-1][0]),
            sg(z["bias"][-1][0]),
            str(z["contained"][-1][0]) + "/95",
            fp(z["width"][-1][0]),
            fp(z["mae"][-1][1]),
        )


def exchange(d):
    for row in d["insulin_results"]["exchange"]["subsets"]:
        label = " + ".join(COORD[k] for k in row["keep"]) or "None"
        yield tr(
            label, fp(row["mae"], 3), row["clipped_pairs"], row["clipped_forecasts"]
        )


def direct(d):
    for k, r in d["insulin_results"]["direct"].items():
        fit = d["insulin_fit"]["models"][k]
        label = {**COORD, "none": "None", "all": "L + R + T", "ratio": "Log ratio"}[k]
        diff = f"{sg(r['change'])} {ci(r['interval'])}" if k != "none" else "Reference"
        yield tr(
            label,
            fp(fit["penalty"], 0),
            fp(min(fit["development_mae"])),
            fp(r["mae"]),
            diff,
            r["better"] if k != "none" else "—",
        )


def sites(d):
    for visit, label in VISITS:
        batch = d["sites_results"]["visits"][visit]
        for site, other in (("V", "A"), ("A", "V")):
            rec = batch[site]["results"]
            change = batch["switch"][f"{other}_to_{site}"]
            yield tr(
                label + " " + site,
                fp(rec["midpoint"]["mae"]),
                fp(rec["full"]["mae"]),
                sg(rec["full"]["bias"]),
                fp(change["mae"]),
                f"{sg(change['change'])} {ci(change['interval'])}",
            )


def contrasts(d):
    rec = d["sites_results"]
    rows = [
        (label + " A−V", rec["visits"][key]["switch"]["difference"])
        for key, label in VISITS
    ]
    rows.extend(
        (label, rec["paired"][k])
        for k, label in (
            ("V", "Exercise − rest V"),
            ("A", "Exercise − rest A"),
            ("interaction", "Interaction"),
        )
    )
    for name, v in rows:
        yield tr(
            name,
            sg(v["measured"]["mean"]),
            sg(v["predicted"]["mean"]),
            fp(v["vs_zero"]["mae"]),
            fp(v["vs_zero"]["reference_mae"]),
            fp(v["vs_last"]["reference_mae"]),
            f"{v['agree']}/{v['directions']}",
        )


def clock(d, small):
    # x labels are actual assay minutes, not wall time.
    end = 298 if small else 632
    left = 27 if small else 35
    right = end - 24
    xx = [left + i * (right - left) / 4 for i in range(5)]
    y = 99 if small else 75
    yield txt(4, 15, "In the forecast", "accent")
    yield txt(end, 15, "After issue", "warm", "end")
    yield line(left, y, xx[2], y, "bar")
    yield line(xx[2], y, right, y, "future")
    for i, x in enumerate(xx):
        before = i < 3
        if before:
            yield dot(x, y, "teal", 5.7)
        elif i == 3:
            yield dot(x, y, "cross", 5.2)
        else:
            yield diamond(x, y, "rust")
        yield txt(x, y + 25, str(i * 30), "head", "middle")
        yield txt(
            x,
            y - 18,
            ("Load", "Draw", "Issue", "Roll", "Score")[i],
            "accent" if before else "warm",
            "middle",
        )
    yield txt(xx[2], y + 49, "Minutes from oral glucose", "tick", "middle")
    if small:
        yield txt(4, 38, "Glucose and insulin", "tick")
        yield txt(end, 53, "No 90 min result", "tick", "end")
    else:
        yield txt(4, 34, "Three glucose and insulin pairs", "tick")
        yield txt(end, 34, "No measured values after minute 60", "tick", "end")


def error_curve(d, small):
    lo, hi = 44, 278 if small else 605
    x = lambda k: lo + int(k) * (hi - lo) / 90
    y = lambda v: 173 - 2.4 * v
    for tick in (0, 15, 30, 45, 60):
        yield line(lo, y(tick), hi, y(tick))
        yield txt(lo - 22, y(tick) + 4, str(tick), "tick", "end")
    yield txt(lo, 15, "Two assays", "accent")
    yield txt(hi, 15, "Carry", "warm", "end")
    for k, style in (("last", "slope"), ("full", "bar")):
        pairs = [
            (x(t), y(r[k]["mae"][-1][0]), fp(r[k]["mae"][-1][0], 1))
            for t, r in d["results"]["by_issue"].items()
        ]
        for (x1, y1, _), (x2, y2, _) in pairwise(pairs):
            yield line(x1, y1, x2, y2, style)
        for pos, row, label in pairs:
            if k == "full":
                yield dot(pos, row, "teal")
                yield txt(pos, row + 16, label, "accent", "middle")
            else:
                yield diamond(pos, row, "rust")
                yield txt(pos, row - 10, label, "warm", "middle")
    for t in d["results"]["by_issue"]:
        yield txt(x(t), 193, t + " min", "tick", "middle")


def forest(items, small, low, high, ticks, step):
    end = 297 if small else 634
    left, right = (10, 290) if small else (135, 444)
    x = lambda v: left + (v - low) * (right - left) / (high - low)
    y0 = 39 if small else 17
    bottom = y0 + (len(items) - 1) * step + 14
    for val in ticks:
        if small and val != 0:
            for i in range(len(items)):
                yield line(x(val), y0 + i * step - 10, x(val), y0 + i * step + 10)
        else:
            if small:
                for i in range(len(items)):
                    yield line(
                        x(val), y0 + i * step - 12, x(val), y0 + i * step + 12, "mark"
                    )
            else:
                yield line(x(val), 3, x(val), bottom, "mark" if val == 0 else "grid")
        yield txt(x(val), bottom + 16, sg(val, 0), "tick", "middle")
    for i, (name, val, interval, warm) in enumerate(items):
        if interval[0] < low or interval[1] > high:
            raise ValueError("Chart domain")
        y = y0 + i * step
        text_y = y - 20 if small else y + 4
        yield txt(4, text_y, name, "head")
        yield txt(
            end,
            text_y,
            sg(val) + " " + ci(interval),
            "warm" if warm else "accent",
            "end",
        )
        style = "slope" if warm else "bar"
        yield line(x(interval[0]), y, x(interval[1]), y, style)
        for bound in interval:
            yield line(x(bound), y - 4, x(bound), y + 4, style)
        yield diamond(x(val), y, "rust") if warm else dot(x(val), y, "teal", 5)


def reliance(d, small):
    e = d["insulin_results"]["exchange"]
    items = []
    for label, rec in zip(
        ("Level", "Rise", "Late", "Total"),
        [*e["allocations"].values(), e["total"]],
        strict=True,
    ):
        items.append((label, rec["gain"], rec["interval"], label == "Late"))
    yield from forest(items, small, -0.4, 5.2, (0, 1, 2, 3, 4, 5), 56 if small else 36)


def transfer(d, small):
    seed = d["insulin_results"]["direct"]["late"]
    rows = [("SUGAR", seed["change"], seed["interval"], False)]
    visits = d["sites_results"]["visits"]
    for k, name in VISITS:
        for site in ("V", "A"):
            r = visits[k][site]["results"]["late"]
            rows.append(
                (
                    name + " " + site,
                    r["change"],
                    r["interval"],
                    name == "Rest" and site == "V",
                )
            )
    yield from forest(
        rows, small, -3.5, 2.3, (-3, -2, -1, 0, 1, 2), 56 if small else 35
    )


def terms(d, small):
    left, right = (79, 247) if small else (108, 571)
    x = lambda v: left + (v + 6) * (right - left) / 18
    dy = 40 if small else 31
    y0 = 51 if small else 45
    bottom = y0 + 5 * dy + 17
    for v in (-6, -3, 0, 3, 6, 9, 12):
        yield line(x(v), y0 - 19, x(v), bottom, "mark" if v == 0 else "grid")
        yield txt(x(v), bottom + 18, sg(v, 0), "tick", "middle")
    yield txt(3, 15, "Rest", "accent")
    yield txt(298 if small else 633, 15, "Cycling", "warm", "end")
    for i, lab in enumerate(("G0", "G30", "G60", "I0", "I30", "I60")):
        y = y0 + i * dy
        yield txt(2, y + 3, lab, "head")
        for j, (visit, _) in enumerate(VISITS):
            value = d["sites_results"]["visits"][visit]["switch"]["terms"][i % 3][
                i // 3
            ]["mean"]
            row = y + (-8 if j == 0 else 8)
            yield line(x(0), row, x(value), row, "bar" if j == 0 else "slope")
            yield diamond(x(value), row, "rust") if j else dot(x(value), row, "teal")
            on_left = value < 0
            yield txt(
                x(value) + (-8 if on_left else 9),
                row + 4,
                sg(value),
                "warm" if j else "accent",
                "end" if on_left else "start",
            )


def render(source):
    data = load()
    parts = {
        g.__name__: g(data)
        for g in (performance, horizon, exchange, direct, sites, contrasts)
    }
    parts["refs"] = refs()
    for small in (False, True):
        for fig in (clock, error_curve, reliance, transfer, terms):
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
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    before = PAPER.read_text(encoding="utf-8")
    after = render(before)
    if args.check:
        if before != after:
            raise SystemExit("Regenerate plasma manuscript")
    else:
        PAPER.write_text(after, encoding="utf-8")
