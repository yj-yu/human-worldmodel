"""Recreate the postmeal draft's plots and tables from frozen aggregates.

Standard library only. Includes eight sets of results, their signed contrasts,
and links to the exact revision of each plan. No source archives required.
"""

from __future__ import annotations

import argparse
import itertools
import json
import re
from hashlib import sha256

if __package__:
    from . import meal_paper as art
else:
    import meal_paper as art
tr, txt, line, dot, diamond = art.tr, art.txt, art.line, art.dot, art.diamond
PAPER = art.PAPER.with_name("passage.html")
RELEASE = "3eda0fc86d58fd8a435ef2e842931213d71056f3"
FILES = {
    "passage_results": "596cd4f98aac2fecfa317cd11f6575193f0a1f3c1796b8bfc156929813d8551f",
    "prefix_results": "ba7f94eb2d1b6e2f2aacd97b1adfedd9953f0c100a2f260d99d9b4f78a50c324",
    "prefix_devices": "8981ec5ee8b42d5f74caa5096c9b514d1507e95f33bb6de1173c0af97f33db6c",
    "prefix_adapt": "ea59d22bda1596aee9a9e7d50b05198af9bf8feeec4fc6a5b84a249c5f3c145e",
    "prefix_unseen": "b6ac29ab95b5087bc92963c7fd38d1f0e49ad3095b7d79227d9b7d53e911c4a1",
    "prefix_within": "943c421e3fa64780f4f8f8647abfb95264fd5767c5b25fdf78eeb13f0074ba71",
    "repeat_change": "99c1a59cb7ce9434adc54f5b7ec888823a77a41fe5eb21323d03a849857c74f0",
    "passage_gaps": "1137fae02e192274a22fe5ee4c099ea060b67d657603f8d1028b44396279177b",
}
SOURCES = (
    "10.13026/hv8f-3w60",
    "10.13026/aw6y-fc44",
    "10.13026/3z8q-x658",
    "pmid:40998842",
    "10.5281/zenodo.23526695",
    "pmid:28868899",
    "pmid:42019516",
    "pmid:37639417",
    "pmid:35098578",
    "10.1198/016214506000001437",
    "pmid:32766882",
    "pmid:35134821",
    "pmid:39755436",
    "pmid:40587474",
    "pmid:30040822",
    "10.1371/journal.pbio.2005143.s009",
    "10.1371/journal.pbio.2005143.s015",
)
SITES = ("brno", "duke")
DIRS = {
    "DD": "Dexcom → Dexcom",
    "LL": "Libre → Libre",
    "DL": "Dexcom → Libre",
    "LD": "Libre → Dexcom",
    "same": "Same sensor",
    "cross": "Other sensor",
}
CODES = (
    "PASSAGE",
    "PASSAGE_PREFIX",
    "PASSAGE_DEVICES",
    "PASSAGE_ADAPT",
    "PASSAGE_UNSEEN",
    "PASSAGE_WITHIN",
    "REPEAT_CHANGE",
    "PASSAGE_GAPS",
)


def load():
    d = {}
    for key, pin in FILES.items():
        raw = (art.HERE / (key + ".json")).read_bytes()
        if sha256(raw).hexdigest() != pin:
            raise ValueError("Review changed aggregate " + key)
        d[key] = json.loads(raw)
    return d


def number(x, p=2):
    return f"{x:.{p}f}".replace("-", "−")


def ci(row, p=1):
    l, r = row["interval95"]
    return f"{number(row['delta'] if 'delta' in row else row['mean'], p)} [{number(l, p)}, {number(r, p)}]"


def plans(d):
    names = (
        "First visits",
        "Early readings",
        "Switching sensors",
        "Recalibration",
        "Unseen composition",
        "Repeat visits",
        "Second breakfast study",
        "Missing readings",
    )
    root = "https://github.com/yj-yu/human-worldmodel/blob"
    for (key, item), code, name in zip(d.items(), CODES, names, strict=True):
        pin = item.get("protocol", item.get("plan"))
        plan = f"{root}/{pin}/tools/evidence/{code}_PROTOCOL.md"
        out = f"{root}/{RELEASE}/tools/evidence/{key}.json"
        yield f'<li><b>{name}</b> · <a href="{plan}">Plan {pin[:7]}</a> · <a href="{out}">Aggregate results</a></li>'


def origin(d):
    for k, name in (
        ("point", "Mean crossing"),
        ("independent", "Independent"),
        ("adjacent", "Adjacent"),
        ("full", "Full covariance"),
        ("history", "Full, omit nutrients"),
        ("frequency", "Training frequency"),
    ):
        values = [d["passage_results"][s]["rise20"]["models"][k] for s in SITES]
        yield tr(
            name,
            *(number(m["score"], 5) for m in values),
            *(f"{m['by_quarter'][-1]:.1%}" for m in values),
        )


def readings(d):
    for k, name in (
        ("survival", "Below only"),
        ("endpoint", "+15"),
        ("early", "+5 and +15"),
        ("recent", "+10 and +15"),
        ("full", "All three"),
        ("hazard_endpoint", "Direct · +15"),
        ("hazard_recent", "Direct · +10 and +15"),
        ("hazard_full", "Direct · all three"),
    ):
        m = [d["prefix_results"][s]["models"][k] for s in SITES]
        yield tr(
            name,
            *(number(r["score"], 5) for r in m),
            *(f"{r['by_quarter'][0]:.1%}" for r in m),
        )


def devices(d):
    for key, name in DIRS.items():
        record = d["prefix_devices"]["overall"][key]
        yield tr(
            name,
            *(
                number(record["loss"][k]["rmse"])
                for k in ("zero", "endpoint", "recent")
            ),
            ci(record["increment"]),
        )


def adapt(d):
    for k, name in (
        ("zero", "No change"),
        ("recent", "Frozen, +10 and +15"),
        ("average", "Other people’s mean"),
        ("shift", "Shift toward that mean"),
        ("recipe", "Drink mean"),
        ("center_recent", "Match drink means"),
        ("direct_level", "Refit with level and rise"),
        ("direct_trend", "Refit and add trend"),
    ):
        v = d["prefix_adapt"]["held_out"]
        yield tr(
            name,
            *(
                number(v[group]["models"][k][metric])
                for metric in ("rmse", "mae")
                for group in ("same", "cross")
            ),
        )


def unseen(d):
    v = d["prefix_unseen"]
    for k, name in (
        ("average", "Intercept alone"),
        ("meal", "Nutrients"),
        ("state", "Sensor state"),
        ("level_meal", "Nutrients, level, rise"),
        ("joint", "Nutrients and state"),
    ):
        yield tr(
            name,
            *(
                number(v[group]["cross"]["models"][k][metric])
                for group in ("starts", "pairs")
                for metric in ("rmse", "mae")
            ),
        )


def repeat(d):
    v = d["prefix_within"]["performance"]["cross"]["decomposition"]
    for k, name in (
        ("mean", "Pair mean"),
        ("quarter_difference", "¼ × difference"),
        ("individual", "Per visit"),
    ):
        r = v[k]
        yield tr(name, number(r["meal"], 1), number(r["joint"], 1), ci(r["change"]))


def within(d):
    v = d["prefix_within"]["performance"]["cross"]
    for k, name in (
        ("zero", "No change in response"),
        ("original", "Two joint forecasts"),
        ("matched", "Joint, paired set only"),
        ("direct", "Fit differences"),
        ("changes", "Changes only"),
        ("level", "Latest level only"),
    ):
        r = v["loss"][k]
        delta = ci(v["comparisons"][k + "_minus_zero"]) if k != "zero" else "Reference"
        yield tr(name, number(r["rmse"]), number(r["mae"]), delta)


def ci_plot(rows, small, limits, ticks):
    # The narrow graphic puts each row label above the interval.
    left, right = (14, 284) if small else (213, 565)
    step = 51 if small else 35
    x = lambda v: left + (right - left) * (v - limits[0]) / (limits[1] - limits[0])
    top = 21
    end = top + step * len(rows)
    for t in ticks:
        yield txt(x(t), 14, str(t).replace("-", "−"), "tick", "middle")
        yield line(x(t), top, x(t), end, "mark" if t == 0 else "grid")
    for idx, (name, value) in enumerate(rows):
        center = value["delta"]
        y = top + idx * step + (34 if small else 18)
        lo, hi = value["interval95"]
        label = y - (17 if small else -4)
        style = "warm" if center > 0 else "accent"
        yield txt(5, label, name, "head")
        yield txt(294 if small else 635, label, number(center, 1), style, "end")
        color = "slope" if center > 0 else "bar"
        yield line(x(lo), y, x(hi), y, color)
        for t in (lo, hi):
            yield line(x(t), y - 4, x(t), y + 4, color)
        yield diamond(x(center), y, "rust") if center > 0 else dot(x(center), y, "teal")


def overview(d, small):
    pair = d["prefix_within"]["performance"]["cross"]
    rows = [
        ("Single visit, paired set", pair["decomposition"]["individual"]["change"]),
        ("Between-visit difference", pair["comparisons"]["original_minus_zero"]),
        ("Fit the difference directly", pair["comparisons"]["direct_minus_zero"]),
    ]
    yield from ci_plot(rows, small, (-600, 500), (-600, -300, 0, 300))


def switch(d, small):
    r = d["prefix_within"]["performance"]
    labels = {
        "DD": "Dexcom → Dexcom",
        "LL": "Libre → Libre",
        "DL": "Dexcom → Libre",
        "LD": "Libre → Dexcom",
        "cross": "Other sensor, pooled",
    }
    rows = [
        (name, r[k]["comparisons"]["direct_minus_zero"]) for k, name in labels.items()
    ]
    yield from ci_plot(rows, small, (-370, 190), (-300, -200, -100, 0, 100))


def clock(d, small):
    width = 300 if small else 640
    x = lambda m: 18 + (width - 36) * m / 60
    for n in (0, 15, 30, 45, 60):
        yield txt(x(n), 16, ("+" if n else "") + str(n), "tick", "middle")
        yield line(x(n), 24, x(n), 165)
    for y in (57, 126):
        yield line(x(0), y, x(60), y, "tie")
        for n in range(5, 16, 5):
            yield dot(x(n), y, "teal")
        yield diamond(x(0), y, "rust")
    for n in range(20, 61, 5):
        yield dot(x(n), 57, "cross", 3.6)
    for n in range(35, 61, 5):
        yield dot(x(n), 126, "cross", 3.6)
    yield line(x(15) + 6, 126, x(30) - 6, 126, "future")
    yield txt(5, 40, "First visit · Update at +15", "head")
    yield txt(x(2), 80, "CGM", "accent")
    yield txt(x(40), 80, "Later visits", "tick", "middle")
    yield txt(5, 109, "Paired sensors · Issue at +30", "head")
    yield txt(x(2), 151, "CGM", "accent")
    yield txt(x(22.5), 151, "Guard", "warm", "middle")
    yield txt(x(46), 151, "Change", "tick", "middle")


def series(points, style, marker):
    for (x, y), (x2, y2) in itertools.pairwise(points):
        yield line(x, y, x2, y2, style)
    for x, y in points:
        yield diamond(x, y, marker) if marker == "rust" else dot(x, y, marker, 4)


def fractions(d, small):
    for i, key in enumerate(SITES):
        r = d["passage_results"][key]["rise20"]
        top = 32 + (i * 179 if small else 0)
        left = 39 + (i * 325 if not small else 0)
        w = 240 if small else 254
        x = lambda j, left=left, w=w: left + w * j / 3
        y = lambda p, top=top: top + 116 * (1 - p)
        yield txt(left - 31, top - 15, "Duke" if i else "Brno", "head")
        for pct in (0, 50, 100):
            yield line(left, y(pct / 100), x(3), y(pct / 100))
            yield txt(left - 6, y(pct / 100) + 4, f"{pct}%", "tick", "end")
        for j in range(4):
            yield txt(x(j), top + 135, "+" + str((j + 1) * 15), "tick", "middle")
        for name, style, marker in (
            ("independent", "slope", "rust"),
            ("full", "bar", "teal"),
            ("observed", "dark", "cross"),
        ):
            val = (r if name == "observed" else r["models"][name])["by_quarter"]
            yield from series([(x(j), y(v)) for j, v in enumerate(val)], style, marker)


def history(d, small):
    width = 300 if small else 640
    x = lambda t: 27 + (width - 50) * t / 60
    y = lambda q: 88 - 4.9 * q
    for v in (-12, 0, 12):
        yield txt(21, y(v) + 4, str(v).replace("-", "−"), "tick", "end")
        yield line(x(0), y(v), x(60), y(v), "mark" if v == 0 else "grid")
    pts = [(0, 0), (5, 0), (10, -12), (15, 0)]
    for a, b in itertools.pairwise(pts):
        yield line(x(a[0]), y(a[1]), x(b[0]), y(b[1]), "dark")
    for t, q in pts:
        yield dot(x(t), y(q), "cross")
    sens = d["prefix_results"]["sensitivity"]
    yield line(x(15), y(0), x(20), y(-12 * sens["20"][1]), "bar")
    yield from series(
        [(x(t), y(-12 * sens[str(t)][1])) for t in (20, 30, 45, 60)], "bar", "teal"
    )
    for t in (0, 10, 20, 30, 45, 60):
        yield txt(x(t), 171, "+" + str(t) if t else "0", "tick", "middle")
    yield txt(x(15) - 1, 64, "Same +15", "head", "end")
    yield txt(x(30), 17, "+" + number(-12 * sens["30"][1], 1), "accent", "middle")


def bias(d, small):
    vals = d["prefix_adapt"]["decomposition"]["cross"]["recent"]
    w = 249 if small else 572
    x = lambda i: 29 + w * i / 5
    y = lambda q: 170 - 2.85 * (q + 5)
    for v in (0, 20, 40):
        yield line(29, y(v), x(5), y(v))
        yield txt(22, y(v) + 4, str(v), "tick", "end")
    for j in range(6):
        yield txt(x(j), 192, "+" + str(35 + j * 5), "tick", "middle")
    for key, style, shape, tag in (
        ("observed", "dark", "cross", "Observed"),
        ("predicted", "slope", "rust", "Predicted"),
    ):
        v = vals[key]
        yield from series([(x(j), y(q)) for j, q in enumerate(v)], style, shape)
        yield txt(28, y(v[0]) - 14, tag, "warm" if key == "predicted" else "head")
        yield txt(
            x(5),
            y(v[5]) - 15,
            number(v[5], 1),
            "warm" if key == "predicted" else "head",
            "end",
        )


def drinks(d, small):
    v = d["prefix_unseen"]
    rows = [
        (label, v["by_composition"][k]["cross"]["comparisons"]["joint_minus_meal"])
        for k, label in {
            "A": "A · Reference",
            "B": "B · More protein",
            "C": "C · More fat",
            "D": "D · Less carbohydrate",
        }.items()
    ]
    yield from ci_plot(rows, small, (-1200, 200), (-1000, -500, 0))


def sites(d):
    v = d["repeat_change"]
    for ref in ("from_15", "from_35"):
        for source, group, name in (
            ("hall", "single_sensor", "Hall"),
            ("cgmacros", "cross", "CGMacros"),
        ):
            label = name + " · +" + ref[-2:]
            yield label, v[source][ref][group]["pairs"]


def contrast(d):
    for title, values in sites(d):
        yield tr(
            title,
            *(
                number(values["models"][m]["rmse"])
                for m in ("zero", "subtracted", "direct")
            ),
            ci(values["differences"]["direct_minus_zero"]),
        )


def replication(d, small):
    rows = [
        (title, values["differences"]["direct_minus_subtracted"])
        for title, values in sites(d)
    ]
    yield from ci_plot(rows, small, (-600, 220), (-500, -250, 0, 200))


def gaps(d):
    data = d["passage_gaps"]
    for mask, label in (("middle", "+10"), ("early", "+5, +10"), ("last", "+15")):
        for site in SITES:
            models = data[site]["masks"][mask]["models"]
            yield tr(
                site.title() + " · " + label,
                *(number(models[k]["hidden_rmse"]) for k in ("fill", "integrate")),
                *(
                    number(models[k]["score"], 5)
                    for k in ("fill", "integrate", "recover")
                ),
            )


def packet(d, small):
    # Display thousandths on a single scale so the selection and recovery
    # intervals remain comparable across both sites.
    rows = []
    for name, label in (
        ("integrate_minus_fill", "Integrate − fill"),
        ("recover_minus_integrate", "Recover − integrate"),
    ):
        for site in SITES:
            raw = d["passage_gaps"][site]["masks"]["middle"][name]
            rows.append(
                (
                    site.title() + " · " + label,
                    {
                        "delta": 1000 * raw["delta"],
                        "interval95": [1000 * v for v in raw["interval95"]],
                    },
                )
            )
    yield from ci_plot(rows, small, (-11, 6), (-10, -5, 0, 5))


def render(source):
    d = load()
    parts = {
        k.__name__: k(d)
        for k in (
            origin,
            readings,
            devices,
            adapt,
            unseen,
            repeat,
            within,
            contrast,
            gaps,
            plans,
        )
    }
    parts["refs"] = art.references(SOURCES)
    for small in (False, True):
        for fig in (
            overview,
            switch,
            clock,
            fractions,
            history,
            bias,
            drinks,
            replication,
            packet,
        ):
            parts[("m_" if small else "") + fig.__name__] = fig(d, small)
    for tag in ("begin", "end"):
        if sorted(re.findall(r"<!-- " + tag + r" (\w+) -->", source)) != sorted(parts):
            raise ValueError("Review document markers")
    for k, v in parts.items():
        first, last = f"<!-- begin {k} -->", f"<!-- end {k} -->"
        head, body = source.split(first)
        _, tail = body.split(last)
        source = head + first + "\n" + "\n".join(v) + "\n" + last + tail
    return art.labels(source)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    before = PAPER.read_text(encoding="utf-8")
    after = render(before)
    if parser.parse_args().check:
        if before != after:
            raise SystemExit("Rebuild the glucose forecast paper")
    else:
        PAPER.write_text(after, encoding="utf-8")
