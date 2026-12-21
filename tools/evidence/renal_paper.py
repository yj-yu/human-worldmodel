"""Regenerate a self-contained draft from attributed, digitized figures.

Only the Python standard library is required. See RENAL_CLOCK_PROTOCOL.md
for the distinction between reconstruction and the in-sample bounds.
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
    from . import meal_paper as art
    from . import renal_clock_exact as check
else:
    import meal_paper as art
    import renal_clock_exact as check

HERE = Path(__file__).resolve().parent
PAPER = HERE.parents[1] / "docs/research/renal.html"
FILES = {
    "renal_time_pixels": "06e94912455cfdf9e1e8a3565fc2a826246d5380992feb3cdb17168726d6ae56",
    "renal_time_results": "7328082b2f36d6d40b6129e517466534274cc95c5882fa880e4a5d3b45796054",
    "renal_history_results": "c4f36c241e364d1da40b7ad9d8c677e33d25fe57c2a22f1ea41f5cf531754341",
    "renal_clock_results": "77f837c2e712a5c36eff72ee88d50f2e96ebdbbe921a26aeec6c76fd707316bf",
    "renal_clock_pairs": "af5a3ab747a2f4068b8601bb02e7c8235630bebe2392f605e454bc78bc9a1aae",
}
SOURCES = (
    "pmid:24489817",
    "pmid:23735727",
    "pmid:32423964",
    "pmid:26526605",
    "pmid:29456266",
    "10.33993/jnaat301-682",
    "10.1214/15-sts524",
)
tr, fp, line, dot, txt, diamond = (
    art.tr,
    art.fp,
    art.line,
    art.dot,
    art.txt,
    art.diamond,
)


def load():
    reports = {}
    for key, expected in FILES.items():
        value = (HERE / (key + ".json")).read_bytes()
        if sha256(value).hexdigest() != expected:
            raise ValueError("Audit changed report " + key)
        reports[key] = json.loads(value)
    raw, first, second, third, proof = reports.values()
    origin = FILES["renal_time_pixels"]
    if (
        not first["source"]
        == second["pixels_sha256"]
        == third["pixels_sha256"]
        == origin
    ):
        raise ValueError("Figures differ")
    observed = [y for r in first["main"]["reconstruction"] for y in r["loss"]]
    if (
        observed != third["observed"]
        or len(observed) != second["n"]
        or second["n"] != 50
    ):
        raise ValueError("Inconsistent reading set")
    if second["common"][-1] != third["settings"][0]["upper"]:
        raise ValueError("Aligned histories disagree")
    if len(list(check.original.verify())) != 6:
        raise ValueError("History certificates")
    rows = list(check.verify())
    primary = proof["1"]["unordered"][0]
    if (
        len(rows) != 5
        or len(primary) != 13
        or len({i for pair in primary for i in pair}) != 26
    ):
        raise ValueError("Pair certificate")
    # The plotted disjoint pairs must themselves certify the primary result.
    low = check.bound(1, [primary], independent=True)
    if rows[2][0] != 1 or not 0 <= rows[2][2] - low < check.Q(1, 10**8):
        raise ValueError("Pair sum")
    return raw, first, second, third, proof


def references():
    with (HERE / "sources.tsv").open(encoding="utf-8") as f:
        src = {r["id"]: r for r in csv.DictReader(f, delimiter="\t")}
    for i, key in enumerate(SOURCES, 1):
        r = src[key]

        def initials(name):
            a, _, b = name.partition(", ")
            return (a + " " + "".join(y[0] for y in b.split())).strip()

        names = r["authors"].split("|")
        authors = ", ".join(initials(a) for a in names[:5]) + (
            " et al. " if len(names) > 5 else ". "
        )
        title = escape(authors + r["title"].rstrip("."))
        doi = escape(r["doi"])
        yield f'<li id="ref{i}">{title}. <i>{escape(r["venue"])}</i> ({r["year"]}). <a href="https://doi.org/{doi}">{doi}</a></li>'


def profiles(data):
    raw, first = data[:2]
    for i, r in enumerate(first["main"]["reconstruction"]):
        yield tr(
            str(i + 1),
            fp(raw["filtration_ml_min"][i], 1),
            len(raw["F2"]["plasma"][i]),
            len(r["minute"]),
            r["minute"][-1],
            fp(max(r["loss"])),
        )


def models(data):
    case = data[1]["main"]
    for key, title in [
        ("zero", "Zero at every time"),
        ("fixed", "Fixed saturation, immediate"),
        ("fixed_shift", "Fixed saturation, shift"),
        ("fixed_pools", "Fixed saturation, two pools"),
        ("instant", "Fitted saturation, immediate"),
        ("shift", "Fitted saturation and shift"),
        ("pools", "Fitted saturation and pools"),
    ]:
        yield tr(title, fp(case["mae"][key], 3), fp(case["area_mae"][key]))


def leverage(data):
    case = data[1]["main"]
    for i, params in enumerate(case["fits"]):
        delay, sat = params["pools"]
        yield tr(
            str(i + 1),
            fp(sat),
            fp(delay, 1),
            fp(case["area_observed"][i], 1),
            fp(case["area_reconstructed"]["pools"][i], 1),
            fp(case["pools_minus"]["instant"]["pairs"][i], 5),
        )


def history(data):
    z = data[2]
    for w in [0, 5, 15, 60]:
        row = z["models"][str(w)]
        yield tr(
            str(w),
            *(
                fp(a, 3)
                for a in [z["common"][w], row["gain2"], row["order"], z["separate"][w]]
            ),
        )


def intervals(data):
    r = data[3]
    for a, z in zip(r["settings"], r["common_offset"], strict=True):
        yield tr(
            str(a["minutes"]), fp(a["upper"], 5), fp(z, 5), fp(a["stress_lower"], 5)
        )


def summary(data):
    stress = data[2]["stress"]
    for d in stress:
        yield tr(
            str(int(d["spread"] * 100)) + "%",
            fp(d["lower"], 4),
            fp(d["witness"]["min_joint_error"], 3),
        )


def limits(data):
    rows = data[2]["sensitivity"]
    yield tr("All markers", fp(data[2]["common"][0], 3), fp(data[2]["common"][-1], 3))
    for key, name in [
        ("overlap", "Read twice"),
        ("jump", "Initial jump"),
        *((f"omit{i}", f"Omit panel {i}") for i in range(1, 6)),
    ]:
        yield tr(name, *(fp(a, 3) for a in rows[key]))


def path(xy, style):
    points = " ".join(f"{x:.2f},{y:.2f}" for x, y in xy)
    return f'<polyline points="{points}" class="{style}" fill="none"/>'


def traces(data, narrow):
    edge = 302 if narrow else 640
    x0 = 48 if narrow else 78
    left = x0 + 1
    end = edge - 10

    def x(t):
        return left + t / 60 * (end - left)

    size = 90 if narrow else 77
    yield dot(9, 12, "cross", 4)
    yield txt(18, 16, "Circles" if narrow else "Digitized rates", "tick")
    for lab, pos, key in [
        ("Immediate", 94 if narrow else 233, "instant"),
        ("Two pools", 201 if narrow else 435, "fit"),
    ]:
        yield line(pos, 12, pos + 17, 12, key)
        yield txt(pos + 21, 16, lab, "tick")
    for i, (row, upper) in enumerate(
        zip(data[1]["main"]["reconstruction"], [60, 12, 18, 90, 3], strict=True)
    ):
        roof = 37 + i * size
        base = roof + size - 21

        def y(a, base=base, upper=upper):
            return base - a / upper * (size - 25)

        yield txt(2, roof + size * 0.43, f"P{i + 1}", "head")
        for tick in [0, upper]:
            yield txt(x0 - 7, y(tick) + 4, str(tick), "tick", "end")
            yield line(left, y(tick), end, y(tick), "tie" if tick == 0 else "grid")
        for t in [0, 15, 30, 45, 60]:
            yield line(x(t), y(upper), x(t), base)
            if i == 4:
                yield txt(x(t), base + 18, str(t), "tick", "middle")
        for name, style in [("instant", "instant"), ("pools", "fit")]:
            yield path(
                [(x(t), y(a)) for t, a in zip(row["minute"], row[name], strict=True)],
                style,
            )
        for t, a in zip(row["minute"], row["loss"], strict=True):
            yield dot(x(t), y(a), "cross", 3.3 if narrow else 3.8)
    yield txt((left + end) / 2, base + 36, "Minutes after input", "tick", "middle")


def memory(data, narrow):
    x0 = 35
    x1 = 292 if narrow else 621

    def x(w):
        return x0 + w * (x1 - x0) / 60

    def y(value):
        return 196 - 31 * value

    for a in range(6):
        yield txt(x0 - 10, y(a) + 4, str(a), "tick", "end")
        yield line(x0, y(a), x1, y(a), "grid" if a > 0 else "tie")
    for t in (0, 15, 30, 45, 60):
        yield txt(x(t), y(0) + 18, str(t), "tick", "middle")
    for name, style, fill in [
        ("common", "fit", "teal"),
        ("separate", "instant", "rust"),
    ]:
        values = data[2][name]
        yield path([(x(j), y(point)) for j, point in enumerate(values)], style)
        for i in [0, 5, 15, 60]:
            yield dot(x(i), y(values[i]), fill, 3.6)
    yield txt(x0 - 19, 17, "Minimum MAE in mg/min", "head")
    yield txt(x1 - 4, y(data[2]["common"][-1]) - 12, "One shared rule", "accent", "end")
    yield txt(x1 - 4, y(0) - 14, "Separate rules", "warm", "end")
    yield txt((x0 + x1) / 2, 235, "Plasma history (minutes)", "tick", "middle")


def clocks(data, narrow):
    rows = data[3]["settings"]
    common = data[3]["common_offset"]
    end = 289 if narrow else 600

    def x(j):
        return 40 + (end - 40) * j / (len(rows) - 1)

    def y(v):
        return 216 - 56 * v

    for a in range(4):
        yield txt(25, y(a) + 4, str(a), "tick", "end")
        yield line(35, y(a), end + 4, y(a), "grid" if a > 0 else "tie")
    yield txt(4, 17, "Minimum MAE in mg/min", "head")
    for index, r in enumerate(rows):
        yield txt(x(index), 237, str(r["minutes"]), "tick", "middle")
        yield line(x(index), y(r["stress_lower"]), x(index), y(common[index]), "stem")
        yield diamond(x(index), y(common[index]), "rust")
        yield dot(x(index), y(r["upper"]), "teal", 5.3)
        yield dot(x(index), y(r["stress_lower"]), "cross", 4)
    yield txt((40 + end) / 2, 258, "Extra shift H (minutes)", "tick", "middle")
    left = [6, 108, 197] if narrow else [38, 235, 420]
    for j, (value, name) in enumerate(
        [
            ("Common H", "All shifted by H"),
            ("Free ≤ H", "One offset per panel"),
            ("Lower bound", "With extra uncertainty"),
        ]
    ):
        xx = left[j]
        yy = 33
        yield (
            diamond(xx, yy, "rust")
            if j == 0
            else dot(xx, yy, "teal" if j == 1 else "cross", 4.5)
        )
        yield txt(xx + 10, yy + 4, value if narrow else name, "tick")


def pairs(data, narrow):
    group = data[4]["1"]["unordered"][0]
    legend = {0: "P2 → P5", 2: "P3 → P4", 5: "P3 → P1"}
    low = 86 if narrow else 138
    high = 230 if narrow else 534
    top = 25
    pitch = 20
    yield txt(0, 13, "Minutes" if narrow else "Matched minutes", "head")
    yield txt(high + 67, 13, "Min. MAE contribution (mg/min)", "head", "end")
    for j, (a, b) in enumerate(group):
        if j in legend:
            pos = top + j * pitch + 25 * list(legend).index(j)
            yield txt(0, pos + 9, legend[j], "head")
            yield line(low, pos + 5, high + 67, pos + 5)
        y = (
            top
            + j * pitch
            + 25 * (list(legend).index(max(x for x in legend if x <= j)) + 1)
        )
        value = float(check.term(1, a, b, 0, False)[2])
        m, n = data[3]["minute"][a], data[3]["minute"][b]
        yield txt(3, y + 6, f"+{m} → +{n}", "tick")
        xx = low + (high - low) * value / 0.25
        yield line(low, y + 2, high, y + 2)
        yield line(
            low, y + 2, xx, y + 2, "pg3" if j == 3 else "pg1" if j < 2 else "pg2"
        )
        yield dot(xx, y + 2, "rust" if j == 3 else "teal", 3.7)
        yield txt(high + 67, y + 6, fp(value, 4), "head" if j == 3 else "tick", "end")


def render(source):
    report = load()
    sections = {
        "profiles": profiles(report),
        "models": models(report),
        "leverage": leverage(report),
        "history": history(report),
        "intervals": intervals(report),
        "summary": summary(report),
        "limits": limits(report),
        "refs": references(),
    }
    for small in [False, True]:
        for name, draw in (
            ("traces", traces),
            ("memory", memory),
            ("clocks", clocks),
            ("pairs", pairs),
        ):
            sections[("m_" if small else "") + name] = draw(report, small)
    for flag in ("begin", "end"):
        if sorted(re.findall(r"<!-- " + flag + r" (\w+) -->", source)) != sorted(
            sections
        ):
            raise ValueError("Check markers")
    for key, it in sections.items():
        start, stop = f"<!-- begin {key} -->", f"<!-- end {key} -->"
        pre, tail = source.split(start)
        _, post = tail.split(stop)
        source = pre + start + "\n" + "\n".join(it) + "\n" + stop + post
    return art.labels(source)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    raw = PAPER.read_text(encoding="utf-8")
    result = render(raw)
    if args.check:
        if result != raw:
            raise SystemExit("Regenerate renal article")
    else:
        PAPER.write_text(result, encoding="utf-8")
