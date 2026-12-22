"""Refresh the ATUS manuscript from two pinned aggregate reports, without survey files."""

from __future__ import annotations

import argparse
import json
import math
import re
from hashlib import sha256
from html import escape
from pathlib import Path

if __package__:
    from . import meal_paper as art
else:
    import meal_paper as art

ROOT = Path(__file__).resolve().parents[2]
PAPER = ROOT / "docs/research/destination.html"
REPORTS = {
    "results": "d7c788deda64b570b365baac6ba8682315988b5c19ce287e52a458489b25ed56",
    "returns": "ecd7c4c206e1604210c6f7e4919fc31a83cf2e87a6bc4b6f3475f74a9ad931cd",
}


def load():
    data = {}
    for k, digest in REPORTS.items():
        path = Path(__file__).with_name(f"destination_{k}.json")
        raw = path.read_bytes()
        if sha256(raw).hexdigest() != digest:
            raise ValueError(f"Review the manuscript against {path.name}")
        data[k] = json.loads(raw)
    verify(data["results"], data["returns"])
    return data["results"], data["returns"]


def verify(d, r):
    """Keep the exploratory decomposition tied to the correct denominator."""
    if not all(d["checks"].values()) or not r["exploratory"]:
        raise ValueError("Review study status")
    for key in ["transfer", "forward"]:
        x, y = d[key], r[key]
        if (
            x["known"]["changes"] != y["changes"]
            or x["return"]["changes"] != y["returns"]
        ):
            raise ValueError("Review denominators")
        for m in ["history", "elapsed"]:
            observed = y["observed"]
            t = y[m]
            vals = [
                (x["known"]["nll"][m], t["destination_nll"]),
                (
                    t["destination_nll"],
                    t["return_binary_nll"] + (1 - observed) * t["nonreturn_choice_nll"],
                ),
                (
                    x["full"][m]["nll"],
                    x["switch"]["nll"]
                    + x["switch"]["frequency"] * x["conditional"]["nll"][m],
                ),
                (sum(z["share"] * z["observed"] for z in t["bins"]), observed),
                (sum(z["share"] * z["predicted"] for z in t["bins"]), t["return_mean"]),
            ]
            if any(abs(a - b) > 1e-10 for a, b in vals):
                raise ValueError("Review log score and calibration identities")
        terms = [
            x[g]["weight_share_of_changes"] * x[g]["history_minus_elapsed"]
            for g in GROUPS
        ]
        if abs(sum(terms) - x["conditional"]["history_minus_elapsed"]) > 1e-10:
            raise ValueError("Review conditional loss partition")


GROUPS = {
    "return": "Return",
    "different": "Third class",
    "left_censored": "Unknown prior",
}
MODELS = {"clock": "Clock", "elapsed": "Elapsed", "history": "History"}
ORIGINS = {
    "household": "Household",
    "eat": "Food or drink",
    "other": "Other",
    "leisure": "Leisure",
    "work": "Work or study",
    "sleep": "Sleep",
    "exercise": "Exercise",
}


def s(x, digits=5):
    return ("+" if x > 0 else "") + f"{x:.{digits}f}".replace("-", "−")


def tab(name, caption, heads, rows):
    return [
        f'<div class="tablewrap"><table id="t-{name}">',
        f"<caption>{caption}</caption>",
        "<thead><tr>"
        + "".join(f'<th scope="col">{escape(h)}</th>' for h in heads)
        + "</tr></thead>",
        "<tbody>",
        *(
            f'<tr><th scope="row">{escape(k)}</th>'
            + "".join(f"<td>{escape(v)}</td>" for v in row)
            + "</tr>"
            for k, *row in rows
        ),
        "</tbody></table></div>",
    ]


def cohort(d):
    rows = []
    for r in d["train"] + d["test"]:
        y = r["year"]
        which = "Fit" if r in d["train"] else "Check" if y == 2025 else "Test"
        rows.append(
            [
                f"{y} · {which}",
                *[
                    f"{r[k]:,}"
                    for k in [
                        "respondents",
                        "ineligible",
                        "diaries",
                        "weekend",
                        "origins",
                    ]
                ],
            ]
        )
    return tab(
        "cohort",
        "Table 1. Respondents and complete adult diaries by survey year.",
        ["Survey year", "Respondents", "Excluded", "Diaries", "Weekends", "Origins"],
        rows,
    )


def scores(x):
    rows = []
    c = x["conditional"]
    for k, name in MODELS.items():
        f = x["full"][k]
        rows.append(
            [
                name,
                f"{c['nll'][k]:.5f}",
                f"{c['accuracy'][k]:.2%}",
                f"{f['nll']:.5f}",
                f"{f['accuracy']:.3%}",
            ]
        )
    return tab(
        "scores",
        "Table 2. Weighted loss in nats and top choice accuracy, 2018–19.",
        ["Model", "Change loss", "Change top 1", "Full loss", "Full top 1"],
        rows,
    )


def outcomes(x):
    rows = []
    for k, name in GROUPS.items():
        row = x[k]
        frac = row["weight_share_of_changes"]
        delta = row["history_minus_elapsed"]
        rows.append(
            [name, f"{row['changes']:,}", f"{frac:.2%}", s(delta), s(frac * delta)]
        )
    return tab(
        "outcomes",
        "Table 3. Partition of the loss difference among all changed origins.",
        ["Outcome", "Count", "Share", "Within group", "Contribution"],
        rows,
    )


def decompose(r):
    keys = {
        "return_mean": "Mean forecast of return",
        "brier": "Brier score of return",
        "return_binary_nll": "Binary return loss",
        "nonreturn_choice_nll": "Five-way loss if no return",
        "destination_nll": "Six-way loss",
    }
    rows = []
    for key, name in keys.items():
        fmt = ".2%" if key == "return_mean" else ".5f"
        a, b = r["elapsed"][key], r["history"][key]
        rows.append(
            [
                name,
                format(a, fmt),
                format(b, fmt),
                s(b - a) if key != "return_mean" else f"{100 * (b - a):+.2f} pp",
            ]
        )
    return tab(
        "return",
        "Table 4. Exploratory scores among changes with a known prior class.",
        ["Quantity", "Elapsed", "History", "Difference"],
        rows,
    )


def takeaway(x):
    c = x["conditional"]
    lo, hi = x["history_minus_elapsed_interval"]
    diff = c["history_minus_elapsed"]
    delta = x["full"]["history"]["nll"] - x["full"]["elapsed"]["nll"]
    return [
        '<div class="result">',
        f"<div><b>{s(diff)}</b>nats per change<small>95% interval [{s(lo)}, {s(hi)}]</small></div>",
        f"<div><b>{s(delta)}</b>nats per origin<small>{x['switch']['frequency']:.2%} of weighted origins changed</small></div>",
        "</div>",
    ]


def figure(name, desc, width, height, mobile):
    size = "narrow" if mobile else "wide"
    return [
        f'<svg class="{size}" viewBox="0 0 {width} {height}" role="img" aria-labelledby="{name}-{size}">',
        f'<title id="{name}-{size}">{escape(desc)}</title>',
    ]


def text(x, y, t, style="", anchor="start"):
    return f'<text x="{x:.2f}" y="{y:.2f}" class="{style}" text-anchor="{anchor}">{escape(str(t))}</text>'


def line(x, y, x1, y1, style="grid"):
    return (
        f'<line x1="{x:.2f}" x2="{x1:.2f}" y1="{y:.2f}" y2="{y1:.2f}" class="{style}"/>'
    )


def sensitivity(d):
    return {
        "2018–19": d["transfer"]["conditional"],
        "2018": d["by_year"]["2018"]["conditional"],
        "2019": d["by_year"]["2019"]["conditional"],
        "Seven minutes later": d["plus_7"]["conditional"],
        "Awake at home": d["transfer"]["awake_home"],
        "Neither class Other": d["transfer"]["no_other_history"],
        "2025": d["forward"]["conditional"],
    }


def contrasts(rows, interval, mobile):
    width, step = (320, 44) if mobile else (640, 27)
    height = step * len(rows) + 58
    start, end = (12, 306) if mobile else (167, 466)

    def pos(v):
        return end + v * (end - start) / 0.05

    fig = figure(
        "transfer" if interval else "origin",
        "Loss differences at changes, History minus Elapsed. "
        + ". ".join(
            f"{name} {s(r['history_minus_elapsed'])} nats over {r['changes']:,} changes"
            for name, r in rows.items()
        ),
        width,
        height,
        mobile,
    )
    if not mobile:
        fig.extend(
            [
                text(2, 14, "Sample" if interval else "Current class", "head"),
                text(560, 14, "Changes", "head", "end"),
                text(637, 14, "Difference", "head", "end"),
                text(start, 14, "Lower loss with History", "accent"),
            ]
        )
    for j in range(6):
        v = -j / 100
        x = pos(v)
        fig.append(line(x, 21, x, height - 25, "grid" if j else "dark"))
        fig.append(text(x, height - 6, f"−.{j:02}" if j else "0", "tick", "middle"))
    for i, (name, row) in enumerate(rows.items()):
        dx = row["history_minus_elapsed"]
        y = 22 + i * step + (27 if mobile else 12)
        x = pos(dx)
        fig.append(line(x, y, end, y, "stem"))
        if not i and interval:
            lo, hi = map(pos, interval)
            fig.extend(
                [
                    line(lo, y, hi, y, "ci"),
                    line(lo, y - 6, lo, y + 6, "ci"),
                    line(hi, y - 6, hi, y + 6, "ci"),
                ]
            )
        fig.append(f'<circle cx="{x:.2f}" cy="{y}" r="3.9" class="teal"/>')
        h = y - 11 if mobile else y + 4
        fig.extend(
            [
                text(1, h, name, "head" if not i and interval else ""),
                text(228 if mobile else 560, h, f"{row['changes']:,}", "tick", "end"),
                text(width - 2, h, s(dx), "accent", "end"),
            ]
        )
    return [*fig, "</svg>"]


def calibration(r, mobile):
    width, height = (320, 574) if mobile else (640, 287)
    size = 211
    fig = figure(
        "calibration",
        "Return reliability in tenths. Elapsed tends to understate return frequency. History draws closer to the diagonal. The top bins are sparse.",
        width,
        height,
        mobile,
    )
    for i, m in enumerate(("elapsed", "history")):
        left, base = (58, 246 + i * 287) if mobile else (58 + i * 320, 246)
        col = "teal" if i else "rust"
        fig.extend(
            [
                text(left, base - size - 18, MODELS[m], "accent" if i else "warm"),
                text(left + size, base - size - 18, "Observed ↑", "tick", "end"),
                text(
                    left + size / 2,
                    base + 36,
                    "Forecast probability →",
                    "tick",
                    "middle",
                ),
            ]
        )
        for j in range(6):
            frac = j / 5
            x = left + size * frac
            y = base - size * frac
            t = f"{frac:.0%}"
            fig.extend(
                [
                    line(x, base, x, base - size),
                    line(left, y, left + size, y),
                    text(x, base + 16, t, "tick", "middle"),
                    text(left - 9, y + 4, t, "tick", "end"),
                ]
            )
        fig.append(line(left, base, left + size, base - size, "dark"))
        for b in r[m]["bins"]:
            x = left + b["predicted"] * size
            y = base - b["observed"] * size
            radius = max(2.1, 12 * math.sqrt(b["share"]))
            desc = f"{b['n']:,} changes, predicted {b['predicted']:.2%}, observed {b['observed']:.2%}"
            fig.append(
                f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{radius:.2f}" class="{col}"><title>{desc}</title></circle>'
            )
    return [*fig, "</svg>"]


def render(source):
    d, r = load()
    x = d["transfer"]
    parts = {
        "takeaway": takeaway(x),
        "cohort": cohort(d),
        "scores": scores(x),
        "outcomes": outcomes(x),
        "decompose": decompose(r["transfer"]),
    }
    origins = {label: x["by_origin"][k] for k, label in ORIGINS.items()}
    for small in [False, True]:
        prefix = "m_" if small else ""
        parts[prefix + "checks"] = contrasts(
            sensitivity(d), x["history_minus_elapsed_interval"], small
        )
        parts[prefix + "origins"] = contrasts(origins, None, small)
        parts[prefix + "calibration"] = calibration(r["transfer"], small)
    for tag in ("begin", "end"):
        if sorted(re.findall(r"<!-- " + tag + r" (\w+) -->", source)) != sorted(parts):
            raise ValueError("Review document markers")
    for name, lines in parts.items():
        first, last = f"<!-- begin {name} -->", f"<!-- end {name} -->"
        head, body = source.split(first)
        _, tail = body.split(last)
        source = head + first + "\n" + "\n".join(lines) + "\n" + last + tail
    return art.labels(source)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    old = PAPER.read_text(encoding="utf-8")
    new = render(old)
    if args.check:
        if new != old:
            raise SystemExit("Rebuild the activity history draft")
    else:
        PAPER.write_text(new, encoding="utf-8")
