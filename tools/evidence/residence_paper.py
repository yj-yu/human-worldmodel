"""Bilingual simulation paper on what a pair of crossings identifies."""

from __future__ import annotations

import argparse
from html import escape
import json
from pathlib import Path

from .motor_paper import (
    BLUE,
    CSS,
    GRID,
    INK,
    MUTED,
    PLUM,
    REPO,
    ROOT,
    RUST,
    TEAL,
    figure,
    line,
    rect,
    svg,
    text,
)
from .study_layout import head, num, table

PAGE = ROOT / "docs/research/residence.html"
TITLE = "회수된 포도당은 얼마나 머물렀나 · How long did the recovered glucose circulate?"
PLAN = "fb75f2c9815c2e2a7e57cd5e5f2ff4bfabfb20b1"
ORDER = "c9b2d1d0d1fbc363325b2ff989fd8318d8f17049"
RECONSTRUCTION = "925f030696b66a6535813084430bbdd56696d07d"
MIXING = "6918b1ef04b83713d579e0219763efe577aa42a3"
WINDOWS = "e5ba147bc5d446664ab56d939200bc972b5e3a9d"
ELAPSED = "4211b28eb85a1948dc7a0505dc5f6bc35a29eecb"
CONTINUOUS = "a1eb4d307d5d5acd002696fbbd1e8434e5f795c0"


def anchor(url, label):
    return f'<a href="{escape(url, quote=True)}">{escape(label)}</a>'


def dot(x, y, r, color):
    return f'<circle cx="{x:g}" cy="{y:g}" r="{r:g}" style="fill:{color};stroke:none"/>'


def load():
    records = {}
    for key in ("dwell", "dwell_reconstruction", "mixing", "windows", "elapsed", "continuous", "figures"):
        name = f"meal_{key}_results" if key != "figures" else "residence_figures"
        records[key] = json.loads(Path(__file__).with_name(name + ".json").read_text(encoding="utf8"))
    return records


def pct(value, dp=2):
    return num(100 * value, dp) + "%"


def summary_plot(t, r):
    win = r["windows"]["15"]["all"]
    clock = r["elapsed"]["15"]["all"]["capped"]
    methods = (
        (t("시간 순서", "Ordering"), win["order"]["counts"]),
        (t("이전 유입분 혼합", "Mix older stock"), win["older"]["counts"]),
        (t("첫 칸 배출도 제한", "Cap new loss too"), win["capped"]["counts"]),
        (t("같은 제약 · 15분", "Same rules · 15 min"), clock),
    )
    keys = ("at_least_half", "below_half", "ambiguous")
    cols = (TEAL, BLUE, "#f2d8be")
    parts = []
    for x, label, color in zip(
        [166, 341, 492],
        (t("절반 이상", "At least half"), t("절반 미만", "Below half"), t("미결정", "Unresolved")),
        cols,
        strict=True,
    ):
        parts.extend([rect(x, 7, 13, 13, color, 2), text(x + 20, 19, label, INK, 14, "start")])
    for i, (label, row) in enumerate(methods):
        y = 42 + i * 43 + 9 * (i == 3)
        if i == 3:
            parts.append(line(2, y - 13, 618, y - 13))
        x = 166
        parts.append(text(150, y + 19, label, INK, 14, "end", 550))
        for k, color in zip(keys, cols, strict=True):
            if not row[k]:
                continue
            w = row[k] * 4.6
            parts.append(rect(x, y, w, 29, color))
            parts.append(
                text(x + w / 2, y + 20, row[k], INK if k == "ambiguous" else "#fff", 15, "middle", 650)
            )
            x += w
        if abs(x - 166 - 96 * 4.6) > 1e-6:
            raise ValueError("Decision counts")
    return svg(
        t("96건에서 절반 이상인지 판단한 결과", "Half-share decisions for 96 settings"),
        620,
        223,
        "".join(parts),
    )


def marginal_plot(t, r):
    a = r["figures"]
    g = [rect(28, 9, 564, 200, "#f5f9fa", 5)]
    for top, k, label, color in [
        (22, "entry", t("혈중 유입", "Entry"), TEAL),
        (120, "renal", t("콩팥 배출", "Renal loss"), BLUE),
    ]:
        v = a[k]
        c = 0
        for i, m in enumerate(v):
            c += m
            if c >= 0.5:
                break
        x = 30 + 4 * (i + 1)
        h = top + 81
        g.extend(
            [
                line(30, h, 590, h),
                text(25, h + 3, "0", MUTED, 11, "end"),
                text(25, h - 43, "1%", MUTED, 11, "end"),
                line(30, h - 47, 590, h - 47),
            ]
        )
        for j, m in enumerate(v):
            y = m * 4700
            g.append(rect(30 + 4 * j, h - y, 3.75, y, color))
        g.append(line(x, top + 4, x, h + 1, RUST, 1.8))
        mark = 8 * 60 + i + 1
        g.append(text(x + 7, top + 13, f"{mark // 60:02d}:{mark % 60:02d}", RUST, 14, "start", 620))
        g.append(text(38, top + 13, label, color, 15, "start", 650))
    for i in [0, 30, 60, 90, 120, 140]:
        y = 480 + i
        g.append(text(30 + i * 4, 228, f"{y // 60:02d}:{y % 60:02d}", MUTED, 13))
    return svg(t("3.283 mg의 두 경계 통과 시각", "Two timed crossings for 3.283 mg"), 620, 237, "".join(g))


def patterns(t, r):
    """Consecutive 5 by 5 minute blocks. All three panels share a scale."""
    f = r["figures"]
    p = []
    for pos, (k, label) in enumerate(
        zip(
            ("low", "model", "high"),
            (t("최소", "Minimum"), t("원래 모형", "Model"), t("최대", "Maximum")),
            strict=True,
        )
    ):
        x0 = 18 + pos * 208
        y0 = 35
        p.append(text(x0 + 84, 19, label, INK, 15, "middle", 620))
        p.append(rect(x0, y0, 168, 168, "#f0f4f5"))
        idx = 0
        for i in range(28):
            for j in range(i, 28):
                mass = f["panels"][k][idx]
                idx += 1
                if mass == 0:
                    continue
                weight = min(1.0, (mass / 0.05) ** 0.38)
                tone = [round(239 + (c - 239) * weight) for c in [1, 91, 99]]
                fill = "#" + "".join(f"{v:02x}" for v in tone)
                p.append(rect(x0 + 6 * i, y0 + 6 * j, 6, 6, fill))
        p.append(line(x0, y0 + 18, x0 + 150, y0 + 168, RUST, 1.4))
        p.append(text(x0 + 84, y0 + 193, pct(f["tails"][k][15]), INK, 18, "middle", 650))
    return svg(t("세 가지 유입·배출 연결표", "Three possible entry to loss tables"), 620, 236, "".join(p))


def tails_plot(t, r):
    f = r["figures"]
    g = [rect(48, 5, 552, 158, "#f7fafa")]
    for y, k in [(5, "100%"), (84, "50%"), (163, "0%")]:
        g += [text(43, y + 5, k, MUTED, 12, "end"), line(48, y, 600, y)]
    for i in [0, 15, 30, 45, 60, 80]:
        g.append(text(48 + 6.9 * i, 183, i, RUST if i == 15 else MUTED, 13))
    g.append(line(151.5, 5, 151.5, 163, RUST, 1))
    for k, c in [("low", RUST), ("model", TEAL), ("high", BLUE)]:
        v = f["tails"][k]
        pts = " ".join(f"{48 + i * 6.9:.1f},{163 - 158 * x:.2f}" for i, x in enumerate(v))
        g.append(f'<polyline stroke="{c}" fill="none" stroke-width="2.4" points="{pts}"/>')
        g.append(dot(151.5, 163 - v[15] * 158, 4, c))
    for x, s, c in zip(
        (322, 420, 535),
        (t("최소", "Minimum"), t("모형", "Model"), t("최대", "Maximum")),
        (RUST, TEAL, BLUE),
        strict=True,
    ):
        g.extend([line(x - 23, 27, x - 6, 27, c, 3), text(x, 32, s, c, 13, "start", 600)])
    return svg(
        t(
            "15칸에서 고른 세 연결표의 지연 꼬리",
            "Tail curves for the three fixed tables selected at 15 steps",
        ),
        620,
        195,
        "".join(g),
    )


def exchange(t):
    g = []
    for side, coords, values, label in [
        (0, [(0, 1), (1, 2)], ("x", "y"), t("옮기기 전", "Before")),
        (1, [(1, 1), (0, 2)], ("0", "x+y"), t("옮긴 후", "After")),
    ]:
        left = 98 + 327 * side
        g.append(text(left + 60, 17, label, INK, 15, "middle", 600))
        for i, entry in enumerate(("i", "j")):
            g.append(text(left + 30 + 60 * i, 44, entry, MUTED, 16))
        for j, exit_bin in enumerate(("j", "k")):
            g.append(text(left - 18, 83 + 54 * j, exit_bin, MUTED, 16))
            for i in range(2):
                used = (i, j + 1) in coords
                color = (TEAL if side else RUST) if used else "#eef4f6"
                g.append(rect(left + 60 * i, 52 + 54 * j, 58, 52, color, 4))
                if used:
                    amount = values[coords.index((i, j + 1))]
                    g.append(text(left + 29 + 60 * i, 84 + 54 * j, amount, "#fff", 17, "middle", 620))
    g.append(text(317, 112, "→", INK, 35))
    return svg(
        t("두 개의 양의 지연을 0과 합으로 교환", "Exchanging two positive delays for zero and their sum"),
        620,
        168,
        "".join(g),
    )


def windows_plot(t):
    g = []
    for i in range(8):
        g.append(text(165 + i * 56, 16, "i" if not i else f"i+{i}", MUTED, 13))
    for row in range(4):
        y = 31 + 35 * row
        g.append(text(127, y + 19, ("w(i, 4)" if not row else f"w(i+{row}, 4)"), INK, 13, "end"))
        for j in range(4):
            x = 139 + 56 * (row + j)
            g.append(rect(x, y, 52, 28, TEAL if not j else BLUE, 3))
            g.append(text(x + 26, y + 19, "a−s" if not j else "u", "#fff", 14))
        g.append(line(137 + 56 * (row + 4), y - 2, 137 + 56 * (row + 4), y + 30, RUST, 2))
    return svg(
        t("네 칸 기준에서 겹치는 세 개의 선택", "Three shared choices for windows of four"),
        620,
        179,
        "".join(g),
    )


def ranges(t, r):
    g = []
    labels = [t("순서", "Ordering"), t("이전 몫", "Older"), t("첫 칸 제한", "Capped")]
    for pos, row in enumerate(r["windows"]["15"]["examples"]):
        off = pos * 309
        x0 = off + 93
        g.append(text(off + 161, 16, f"{row['grams']} g  ·  {row['wait']} min", INK, 16, "middle", 620))
        for k in [0, 50, 100]:
            x = x0 + k * 1.86
            g.extend([text(x, 43, f"{k}%", MUTED, 12), line(x, 48, x, 182, GRID, 1.5 if k == 50 else 1)])
        for i, (key, color) in enumerate([("order", BLUE), ("older", PLUM), ("capped", TEAL)]):
            lo, hi = row[key + "_low"], row[key + "_high"]
            y = 64 + i * 48
            g.extend(
                [
                    text(x0 - 10, y + 5, labels[i], color, 14, "end", 550),
                    rect(x0 + lo * 186, y - 5, max(1, 186 * (hi - lo)), 10, color, 1),
                    text(x0 + 93, y + 22, f"{pct(lo)} – {pct(hi)}", INK, 13),
                ]
            )
    return svg(
        t("두 사례의 혼합 가정별 범위", "Sharp limits for two meals and three restrictions"),
        620,
        192,
        "".join(g),
    )


def ties_plot(t, r):
    # Rows follow the protocol order for doses, with one row per
    # transport clock. Share is on the 0-1 scale in the saved cases.
    data = r["continuous"]["uncertain15"]

    def x(v):
        return 170 + 371 * (v - 0.49) / 0.04

    g = [text(0, 16, t("탄수화물 / 대기 / 교환", "Dose / Wait / Exchange"), MUTED, 12, "start")]
    for j in range(5):
        px = x(0.49 + j / 100)
        g.append(line(px, 25, px, 209, INK if j == 1 else GRID, 1.6 if j == 1 else 1))
        g.append(text(px, 16, str(49 + j) + "%", INK if j == 1 else MUTED, 13))
    for i, a in enumerate(data):
        y = 42 + i * 28 + i // 2 * 7
        lab = f"{a['grams']} / {a['wait']} / {a['exchange']}"
        clock = t("시간", "Time") if a["mode"] == "time" else t("용량", "Fill")
        g.append(text(1, y + 5, lab, INK, 14, "start", 550))
        g.append(text(144, y + 5, clock, MUTED, 13, "end"))
        lo = x(a["min_15"])
        hi = x(a["steps_15"])
        v = x(a["elapsed_15"])
        g.extend(
            [
                line(lo, y, hi, y, "#89adc9", 6),
                line(lo, y - 6, lo, y + 6, BLUE, 2),
                line(hi, y - 6, hi, y + 6, BLUE, 2),
                dot(v, y, 6.4, TEAL),
                text(617, y + 5, pct(a["elapsed_15"]), TEAL, 15, "end", 650),
            ]
        )
    return svg(
        t("여섯 조건의 15분 이상 비율과 가능한 범위", "Six elapsed shares and their possible ranges"),
        620,
        220,
        "".join(g),
    )


def external(t):
    series = [
        (t("전체", "All"), 1.799, 1.052),
        (t("식사 · 휴식", "Fed · rest"), 1.710, 0.980),
        (t("공복 · 운동", "Fasted · exercise"), 1.626, 1.060),
        (t("식사 · 운동", "Fed · exercise"), 2.061, 1.115),
    ]
    g = []
    for cm, px, label in [
        (RUST, 148, t("혼합 모형", "Pool model")),
        (TEAL, 317, t("같은 조건 훈련 평균", "Same-history training mean")),
    ]:
        g.extend((rect(px, 2, 12, 12, cm, 1), text(px + 20, 14, label, INK, 14, "start")))
    for j in range(5):
        px = 150 + 92 * j
        g.extend([line(px, 27, px, 183), text(px, 201, f"{j / 2:g}", MUTED, 13)])
    g.append(text(613, 201, t("오차 (%p)", "MAE (pp)"), MUTED, 13, "end"))
    for i, (label, fit, mean) in enumerate(series):
        y = 29 + i * 40
        g.append(text(134, y + 19, label, INK, 14, "end", 600 if i == 0 else 450))
        for top, val, c in ((y, fit, RUST), (y + 16, mean, TEAL)):
            g.append(rect(150, top, 184 * val, 12, c, 1.2))
            g.append(text(156 + 184 * val, top + 11, num(val, 3), c, 13, "start", 570))
    return svg(
        t("혈장 추적자 예측의 평균 절대 오차", "Mean absolute error in plasma tracer prediction"),
        620,
        207,
        "".join(g),
    )


def edition(lang, r):
    def t(a, b):
        return a if lang == "ko" else b

    def p(a, b, style=""):
        return f'<p class="{style}">' + t(a, b) + "</p>"

    def h(a, b):
        return "<h2>" + t(a, b) + "</h2>"

    def title(a, b):
        return "<h1>" + t(a, b) + "</h1>"

    def actions(*links):
        return '<div class="actions">' + "".join(links) + "</div>"

    def code(commit, name, a, b):
        return anchor(REPO + commit + "/tools/evidence/" + name, t(a, b))

    def panel(a, b, img):
        return figure(t(a, b), [img])

    def eq(formula):
        return '<div class="formula"><b>' + formula + "</b></div>"

    pages = []

    def page(mark, ko, en, *body):
        n = len(pages) + 1
        xid = t(mark, "en-" + mark)
        pages.append(
            f'<section id="{xid}"><div class="folio"><span>HWM / 47 · '
            + t("계산 연구", "Simulation")
            + "</span><span>"
            + t(ko, en)
            + "</span></div>"
            + "\n".join(body)
            + "<footer><span>"
            + t("연구 초안 · 동료평가 전", "Draft · Before peer review")
            + f"</span><span>{n:02} / 12</span></footer></section>"
        )

    prior = r["dwell"]
    main = prior["all"]
    reduced = prior["within_range"]
    timed = r["elapsed"]["15"]["all"]
    demo = anchor("../#world/jets/dwell", t("표를 직접 바꿔 보기", "Explore the tables"))
    body = anchor("../#world/jets/body", t("3D로 한입 따라가기", "Follow one bite in 3D"))
    source = anchor("./origins.html", t("앞선 유입 시각 연구", "Earlier entry study"))

    page(
        "question",
        "질문과 결과",
        "Question and results",
        title("회수된 포도당은 얼마나 머물렀나", "How long did the recovered glucose circulate?"),
        p(
            "소변에 남은 가상 식사 표식을 거꾸로 따라갔다. 혈중에 들어온 시각과 콩팥으로 빠진 시각을 각각 알면 평균 체류 시간은 계산할 수 있다. 같은 기록으로 절반이 오래 머물렀는지도 알 수 있을까?",
            "We traced a simulated meal label back from a fixed urine sample. Separate entry and renal loss curves determine the mean delay. Can they tell us whether at least half the recovered mass stayed long enough?",
            "lead",
        ),
        h("한 가상 인체, 96가지 조건", "One simulated adult in 96 settings"),
        p(
            "한 칸을 1분으로 잡아 15칸 이상 머문 질량을 셌다. 유입 뒤 배출된다는 조건만으로는 92건에서 절반 이상과 미만이 모두 가능했다. 이전에 들어온 몫이 같은 비율로 빠지고 새 몫은 첫 칸에서 그 비율을 넘지 못하게 하면 모든 판정이 정해졌다.",
            "We counted a delay of at least 15 steps on a one-minute grid. Ordering alone left 92 answers open. All 96 became determinate when older entries lost a common fraction and new entries could lose at most that fraction in their first bin.",
        ),
        panel(
            "그림 1. 위 세 행은 15칸, 마지막 행은 실제 경과 15분을 묻는다. 숫자는 모의 조건 수다.",
            "Figure 1. The first three rows ask about 15 index steps. The last asks about 15 elapsed minutes. Counts refer to settings.",
            summary_plot(t, r),
        ),
        p(
            "각 분 안의 시각까지 묻자 6건은 다시 두 답이 가능했다. 모형의 원래 연결표를 모두 보관해도 같은 6건이 남았다. 실제 검체 한 개에는 이 계산에 쓴 두 곡선조차 들어 있지 않다.",
            "Six answers reopened when we asked about elapsed minutes. Even the complete minute-by-minute pair table left the same six unresolved. A real specimen alone provides neither timing curve.",
            "note",
        ),
        p(
            "유량까지 적용하면 6개 모두 절반을 근소하게 넘었다. 사람의 경구 추적자 자료를 이용한 별도 비교에서는 단순 평균이 이 모형보다 잘 맞았다.",
            "All six passed half by a small margin under the simulated flows. A simple mean predicted human oral tracer data more accurately in a separate check.",
            "caption",
        ),
        actions(demo, body),
    )
    page(
        "cohort",
        "대상과 시간",
        "Target and clock",
        title("회수된 몫을 먼저 고른다", "Start with the mass that reaches the cup"),
        p(
            "08:00부터 20분간 탄수화물 75 g을 먹고 식사를 마친 두 시간 뒤인 10:20에 채취하는 예다. 채취 전 배뇨와 추가 교환이 없는 기본 시간 모드에서 이 식사의 표식 3.2830 mg이 검체에 남았다.",
            "At 08:00 a simulated adult starts eating 75 g of carbohydrate over 20 minutes. Collection is at 10:20, two hours after the meal ends. With the timed transport clock, no earlier void and no extra exchange, 3.2830 mg of the meal label reaches this specimen.",
        ),
        panel(
            "그림 2. 막대는 회수된 식사 표식 중 그 분에 해당 경계를 지난 비율이다. 두 세로축은 같은 눈금이다. 주황 선은 누적 절반을 처음 넘거나 채운 구간의 끝이다.",
            "Figure 2. Minute shares of the recovered label on a common vertical scale. Orange lines mark the ends of the first bins to reach half at each boundary.",
            marginal_plot(t, r),
        ),
        h("같은 질량, 두 개의 시각", "Two times attached to the same mass"),
        p(
            "I는 식사 유래 포도당이 모형의 전신 구획에 들어온 칸, J는 콩팥으로 빠져나간 칸이다. D = J − I에는 위에서 기다린 시간과 요관·방광에 머문 시간이 빠진다. 이 구획은 여러 대사 과정을 한데 묶은 계산 단위다.",
            "I indexes entry into an effective systemic pool and J indexes renal loss. D = J − I excludes digestion, ureter transport and bladder storage. This pool combines metabolic processes and has no unique anatomical equivalent.",
        ),
        p(
            "유입 중앙값은 08:55, 배출 중앙값은 09:26의 경계로 표시된다. 두 시각은 31칸 떨어져 있지만 같은 몫끼리 짝지어 구한 체류 중앙값은 20칸이다.",
            "The two marginal medians end at 08:55 and 09:26. Their separation is 31 bins. The median of the paired delays is 20 bins.",
            "note",
        ),
        p(
            "가상 체중은 71.92 kg, 시작 혈당은 88.9 mg/dL다. 표식은 음식에서 유래한다고 계산한 포도당 환산량이다. 전체 혈당이나 검체의 모든 포도당을 세지 않는다.",
            "The simulated adult weighs 71.92 kg and starts at 88.9 mg/dL. The label counts glucose equivalent attributed to this meal. Other glucose in the pool or the specimen is outside the target.",
            "caption",
        ),
        actions(source, anchor("../#world/jets/map", t("유입 지도", "Open the entry map"))),
    )
    page(
        "tables",
        "세 가지 연결",
        "Three pairings",
        title("두 곡선은 같은데 연결은 다르다", "Identical curves can hide different pairings"),
        p(
            "유입량과 배출량을 매분 똑같이 남기면서 15칸 이상인 비율을 줄이거나 늘렸다. 주황 선 아래가 기준보다 지연이 긴 쪽이다. 모든 연결의 평균은 25.895칸이다.",
            "Holding every minute of both curves fixed, we minimized and maximized the share with a delay of at least 15 steps. Longer delays fall below the orange guide. All three means equal 25.895 steps.",
        ),
        panel(
            "그림 3. 가로는 유입 시각, 세로는 아래로 갈수록 늦은 배출 시각이다. 모서리는 08:00과 10:20이다. 그림만 5분씩 묶고 같은 농도 눈금을 썼다. 숫자는 원래 1분 표에서 계산한 15칸 이상 비율이다.",
            "Figure 3. Entry runs right, renal loss runs down, from 08:00 to 10:20. Only the plot uses five-minute blocks, with one common color scale. Percentages use the original one-minute pairs.",
            patterns(t, r),
        ),
        panel(
            "그림 4. 가로축이 기준 칸 수, 세로축이 그 이상인 비율이다. 세로선은 15칸을 가리킨다. 다른 기준에서도 연결을 그대로 두어 곡선이 교차한다.",
            "Figure 4. Share at or above each delay threshold in steps. The vertical line marks 15. We hold those three tables fixed at other thresholds, so the curves can cross.",
            tails_plot(t, r),
        ),
        p(
            "독립을 가정해 두 분포를 단순히 곱하면 이 예시에서 27.24%가 들어오기 전에 빠져나간다. 세 표는 모두 이 역전을 금지한다.",
            "An independent product would assign 27.24% to loss before entry in this example. All three tables forbid that reversal.",
            "caption",
        ),
    )

    def ordered_rows():
        for section in (main, reduced):
            for d in (5, 15, 30):
                z = section[str(d)]
                yield (
                    str(section["n"]),
                    str(d),
                    str(z["at_least_half"]),
                    str(z["below_half"]),
                    str(z["ambiguous"]),
                    num(z["width_pp"][1]),
                    pct(z["modeled_share"][1]),
                )

    page(
        "order",
        "주 분석",
        "Primary analysis",
        title("시간 순서가 보장하는 범위", "What chronology guarantees"),
        p(
            "유입과 배출이 같은 분에 일어날 수 있다. 음이 아닌 표 P의 행 합 a, 열 합 b, 총량 M을 고정하고 i ≤ j만 허용한다. 선형성으로 평균은 정해지지만, 기준 d 이상인 비율 T(d)는 달라진다.",
            "Allow ties. Fix the row sums a, column sums b and mass M of a nonnegative table P with i ≤ j. Linearity determines the mean. The share T(d) with delay at least d can vary.",
        ),
        eq("E[D] = (Σ j bⱼ − Σ i aᵢ) / M　 ·　 T(d) = Σ<sub>j−i ≥ d</sub> Pᵢⱼ / M"),
        h("두 대기열로 끝값 구하기", "Two queues give sharp bounds"),
        p(
            "배출 칸을 차례로 처리한다. 큰 지연을 늘리려면 이미 기준을 넘은 몫을 먼저 쓴다. 그런 몫이 없으면 가장 새 몫을 써서 오래된 몫이 나중에 기준을 넘도록 남긴다. 줄이려면 아직 짧은 몫 중 가장 오래된 것부터 쓴다.",
            "Process losses in order. To maximize T, spend any already-long mass first. If none is available, use the newest mass to save older entries for later. To minimize T, first spend the oldest entry that is still short.",
        ),
        p(
            "다르게 배정한 양과 동량을 뒤의 배출 칸에서 맞바꿔도 시간 순서를 지킨다. 긴 몫은 계속 길고, 새 몫은 더 오래 짧게 남을 수 있다. 매번 목표가 나빠지지 않아 두 끝값을 얻는다. 두 표를 섞으면 그 사이도 가능하다.",
            "Swap equal masses with a later exit. A long assignment stays long if postponed. A younger entry can remain short at least as long as an older one. These exchanges preserve feasibility without worsening the objective. Convex combinations attain the intermediate shares.",
        ),
        table(
            t(
                ["건", "칸", "절반 이상", "미만", "미결정", "폭 (%p)", "모형"],
                ["N", "Steps", "≥ half", "Below", "Either", "Width (pp)", "Model"],
            ),
            ordered_rows(),
            t(
                "표 1. 정해진 답의 수와 폭·모형 비율의 중앙값",
                "Table 1. Decision counts, median width and median model share",
            ),
        ),
        p(
            "20분간 30·75·120·300 g 섭취, 이후 30·60·120분 대기, 두 운반 방식·추가 교환량·배뇨 이력을 교차했다. 72건은 300 g 외삽을 뺀 결과다. 주 기준은 15칸, 나머지는 보조 기준이다. 절반과의 차이가 10⁻⁹ 이하면 같은 값으로 처리했다.",
            "We crossed four carbohydrate amounts over 20 min (30, 75, 120 and 300 g), three waits (30, 60 and 120 min), two transport clocks, two exchange rates and two histories. The 72-setting subset excludes 300 g extrapolations. The primary threshold was 15 steps. Ties within 10⁻⁹ count as half.",
            "caption",
        ),
        p(
            "시간 간격으로 분출하는 모형과 일정량을 모아 분출하는 모형을 썼다. 유입과 배출 양쪽에 0 또는 5 mg/kg/min을 보탰다. 두 번째 이력에서만 08:24에 물 500 mL를 마시고 08:42에 방광의 60%를 비웠다.",
            "The clocks use timed pulses or filling targets. We added 0 or 5 mg/kg/min to both input and output. Only the second history included 500 mL of water at 08:24 and 60% emptying at 08:42.",
            "caption",
        ),
    )
    recon = r["dwell_reconstruction"]

    def recovery_rows():
        for w in ("1", "5", "15", "30"):
            x = recon["all"][w]
            yield (
                w,
                pct(x["margins"]["joint_tv"][1]),
                pct(x["margins"]["delay_tv"][1]),
                f"{recon['checks'][w]['max_same_l1_mg'] * 1e15:.2f}",
            )

    page(
        "rebuild",
        "복원",
        "Reconstruction",
        title("한 열을 더 저장하면 무엇을 알까?", "What can one more column recover?"),
        p(
            "이제 이전 칸에서 유입되어 남은 각 몫이 같은 비율로 빠져나간다고 가정한다. j번째 칸의 시작 잔량 Rⱼ는 두 분포가 결정한다. 새로 들어와 같은 칸에서 나가는 양 sⱼ를 따로 보관한다.",
            "Suppose all older cohorts lose a common fraction of what remains. The two histograms determine Rⱼ, the opening stock in bin j. Save one more record sⱼ, the mass that both enters and leaves in this bin.",
        ),
        eq("R₀ = 0　 ·　 Rⱼ₊₁ = Rⱼ + aⱼ − bⱼ<br>max(0, bⱼ − Rⱼ) = ℓⱼ ≤ sⱼ ≤ hⱼ = min(aⱼ, bⱼ)"),
        p(
            "먼저 sⱼ를 남겨 두고 bⱼ − sⱼ를 나머지 각 몫의 잔량에 비례해 배분한다. 그 뒤 aⱼ − sⱼ를 넣는다. 이 순서로 모든 짝이 유일하게 정해진다. 이전 몫끼리도 다른 비율로 나가면 이 복원은 성립하지 않는다.",
            "Reserve sⱼ, allocate bⱼ − sⱼ in proportion to older balances, then add aⱼ − sⱼ. This uniquely reconstructs every cell under the assumption. Loss depending on the age of older entries breaks the reconstruction.",
        ),
        h("최대 엔트로피 기준 Q", "A maximum-entropy reference Q"),
        p(
            "같은 칸에 들어온 양도 즉시 배출 대상에 넣으면 sⱼ = mⱼ = aⱼ bⱼ / (Rⱼ + aⱼ)다. 비어 있으면 0이다. 유입 시각과 무관하게 가능한 모든 몫이 같은 배출 확률을 갖는다. 이항 엔트로피의 오목성 때문에 각 칸의 조건부 엔트로피가 최대가 된다.",
            "Including new entries immediately gives sⱼ = mⱼ = aⱼ bⱼ / (Rⱼ + aⱼ), zero for an empty stock. Every eligible entry now has the same exit probability. Concavity of binary entropy maximizes each conditional entropy in the exit-time chain rule.",
        ),
        table(
            t(
                ["칸 크기(분)", "Q의 짝 TV", "Q의 지연 TV", "세 기록 오차¹"],
                ["Bin (min)", "Q joint TV", "Q delay TV", "Three records¹"],
            ),
            recovery_rows(),
            t(
                "표 2. 두 기록만 쓴 Q와 세 기록을 쓴 복원",
                "Table 2. Two-record Q versus three-record reconstruction",
            ),
        ),
        p(
            "TV는 절대차 합의 절반을 총량으로 나눈 값이고 96건의 중앙값을 표시했다. ¹ 세 기록 열은 부분 식사 2건까지 포함한 98건 중 가장 큰 절대차 합이다. 단위는 10⁻¹⁵ mg이다. 큰 칸은 원래 연결표의 행과 열을 함께 묶었다.",
            "TV is half the sum of absolute differences divided by total mass, shown as the median over 96 settings. ¹ Maximum summed absolute error in 10⁻¹⁵ mg over 98 tables, including two partial meals. Larger bins aggregate both axes of the original table.",
            "caption",
        ),
        p(
            "75 g 예시의 140분 표는 삼각형 안에 칸이 9,870개다. 매분 세 숫자를 저장하면 420개다. 이 기록으로 모든 짝을 복원하려면 이전 몫을 같은 비율로 배출해야 한다.",
            "A 140-minute table in the 75 g example has 9,870 triangular cells. Three numbers per minute require 420 values. Reconstructing every pair from this compact record relies on the older-stock rule.",
            "note",
        ),
    )
    page(
        "bound",
        "혼합의 영향",
        "Effect of mixing",
        title("첫 칸의 손실이 남기는 오차", "A bound from first-bin loss"),
        p(
            "새로 들어온 양은 이전 잔량보다 긴 시간 동안 손실에 노출될 수 없다. 이 모형에서는 늦게 들어올수록 그 칸에서 배출될 조건부 확률이 커지지 않는다. 이를 sⱼ ≤ mⱼ로 제한한다. P에서 Q로 갈 때 대각선에 더해야 하는 비율을 E라 하자.",
            "In this pool, later arrivals have less exposure to removal in their first bin. Their conditional probability of leaving in that bin cannot increase with arrival time. Impose sⱼ ≤ mⱼ. Let E be the extra diagonal share needed to move from P to Q.",
        ),
        eq(
            "E = Σ (mⱼ − sⱼ) / M ≤ B = Σ (mⱼ − ℓⱼ) / M<br>max<sub>d</sub> |T<sub>P</sub>(d) − T<sub>Q</sub>(d)| = E"
        ),
        panel(
            "그림 5. 가로는 유입, 세로는 배출이다. i &lt; j &lt; k일 때 같은 양을 두 칸씩 옮긴다. x = j − i, y = k − j다.",
            "Figure 5. Entry runs right, loss down. Move equal masses for i &lt; j &lt; k, with x = j − i and y = k − j.",
            exchange(t),
        ),
        p(
            "한 대각선 양을 e만큼 늘리면 이전 몫은 e만큼 덜 빠지고, 그 양이 새 몫 대신 나중에 빠진다. 시작 잔량의 구성비와 이후 배출 비율을 곱해 이 교환들을 나눌 수 있다. 뒤에 남은 이전 몫은 모두 같은 배출 비율을 따른다.",
            "Increasing one diagonal by e saves e of older mass, which leaves later in place of the new mass. Split the exchange by the product of the opening cohort shares and the common later exit distribution. Later opening totals and older loss fractions stay fixed.",
        ),
        p(
            "교환 한 번에 기준 이상인 두 지연의 개수는 최대 하나 달라진다. d = 1에서는 늘 하나 줄어 등호가 성립한다. 두 질량이 옮겨 가므로 지연 분포의 TV는 E 이상, 결합분포의 TV 이하이고 둘 다 2E 이하다. 볼록함수 f에 대해 f(x)+f(y) ≤ f(0)+f(x+y)여서 Q가 볼록 순서에서 더 크다.",
            "Each exchange changes the number of qualifying delays by at most one. At d = 1 it always falls by one, attaining equality. Two masses move, so E ≤ TV of delays ≤ joint TV ≤ 2E. For convex f, f(x)+f(y) ≤ f(0)+f(x+y), giving convex order with Q more dispersed.",
        ),
        p(
            "따라서 T<sub>Q</sub>(d) ± B를 시간 순서 구간으로 자르면 안전한 범위다. 15칸에서는 12건이 미결정으로 남았다.",
            "Intersecting T<sub>Q</sub>(d) ± B with the chronological limits gives a conservative interval. At 15 steps it left 12 cases unresolved.",
            "note",
        ),
    )

    page(
        "windows",
        "끝값 계산",
        "Sharp limits",
        title("한 기준에 맞춰 양 끝을 찾는다", "Optimize one threshold at a time"),
        p(
            "uⱼ를 칸 j가 끝날 때 남아 있는 이전 몫의 비율로 놓는다. 1 이상인 d에 대해 i칸에 들어와 i+d칸의 시작까지 남은 양을 w(i,d)로 센다. 중간에 이전 잔량이 0이면 uⱼ = 0으로 둔다.",
            "Let uⱼ be the fraction of older mass surviving bin j. For integer d ≥ 1, w(i,d) counts the mass from i still present at the opening of i+d. Set uⱼ to zero if there is no opening stock.",
        ),
        eq(
            "uⱼ = 1 − (bⱼ − sⱼ) / Rⱼ<br>w(i,d) = (aᵢ − sᵢ) ∏<sub>i &lt; j &lt; i+d</sub> uⱼ　 ·　 T(d) = Σ<sub>i+d &lt; n</sub> w(i,d) / M"
        ),
        panel(
            "그림 6. 한 항은 시작 칸의 잔량과 이어지는 세 칸의 생존 비율을 곱한다. 주황 선은 기준에 닿는 경계다.",
            "Figure 6. At four steps each term multiplies fresh residual mass by three survival fractions. The orange tick marks the threshold.",
            windows_plot(t),
        ),
        p(
            "다른 선택을 고정하면 각 sⱼ에 대해 목적함수가 일차식이다. 따라서 각 칸에서 허용 구간의 두 끝만 비교하면 된다. sⱼ를 한 개 바꿔도 이후 R값은 바뀌지 않으므로 이 선택은 서로 제약하지 않는다.",
            "Holding the other choices fixed, the sum is affine in each sⱼ. Move one coordinate at a time to an equally good or better endpoint. This preserves feasibility because later opening stocks do not depend on the diagonal choices.",
        ),
        p(
            "d−1개의 연속된 선택이 같으면 그보다 앞선 선택은 이후 항에 영향을 주지 않는다. 두 후보 중 더 나은 누적값과 경로를 저장한다. d = 15에서 16,384개 상태를 쓴다. 역추적으로 얻은 대각선을 복원해 양 끝을 확인한다.",
            "Prefixes agreeing on the last d−1 choices have identical future costs. Retain the better of two predecessors and its path. At d = 15 this takes 16,384 states. Backtracking yields a diagonal for each endpoint, checked by reconstruction.",
        ),
        p(
            "한 표에서 모든 끝을 동시에 만들 수는 없다. a = (1,1,0), b = (0,1,1)이고 가운데 대각선이 s이면 T(1) = 1 − s/2, T(2) = s/2다. 두 최댓값은 서로 반대 선택에서 나온다.",
            "One table need not attain all bounds. For a = (1,1,0), b = (0,1,1) and middle diagonal s, T(1) = 1 − s/2 while T(2) = s/2. Their maxima require opposite choices.",
            "note",
        ),
    )

    def methods():
        for d in ("15", "5"):
            block = r["windows"][d]["all"]
            for key, label in zip(
                ("order", "older", "envelope", "capped"),
                t(
                    ("순서", "이전 몫", "보수적 범위", "첫 칸 제한"),
                    ("Ordering", "Older", "Envelope", "Capped"),
                ),
                strict=True,
            ):
                entry = block[key]
                c = entry["counts"]
                yield (
                    d,
                    label,
                    " / ".join(num(v) for v in entry["width_pp"]),
                    c["at_least_half"],
                    c["below_half"],
                    c["ambiguous"],
                )

    page(
        "settings",
        "가정에 따른 차이",
        "Sensitivity",
        title("어느 가정에서 답이 정해졌나", "Which assumption decides the answer?"),
        p(
            "기존 잔량의 배출 비율을 같게 하자 15칸 기준에서 70건이 새로 절반 미만으로 정해졌다. 새 몫의 첫 칸 손실도 제한하면 남은 22건 중 20건은 절반 이상, 2건은 미만으로 정해졌다.",
            "Equal loss fractions for older mass settled 70 additional cases below half at 15 steps. Capping first-bin loss resolved the remaining 22, with 20 at or above half and two below.",
        ),
        table(
            t(
                ["칸", "가정", "폭 (%p)", "이상", "미만", "미결정"],
                ["Steps", "Rule", "Width (pp)", "≥ ½", "&lt; ½", "Either"],
            ),
            methods(),
            t(
                "표 3. 96건의 폭 최솟값 / 중앙값 / 최댓값과 판정 수",
                "Table 3. Width min / median / max and decisions in 96 settings",
            ),
        ),
        panel(
            "그림 7. 표본 두 개의 15칸 이상 비율이다. 대기 시간은 식사를 끝낸 뒤부터 잰다. 둘 다 시간 기준 운반, 추가 교환 0, 이전 배뇨 없음으로 두었다.",
            "Figure 7. Fifteen-step shares for two samples. Waits begin at meal end. Both use timed transport, no extra exchange and no earlier void.",
            ranges(t, r),
        ),
        p(
            "보수적 범위와 첫 칸 제한은 같은 가정을 쓴다. 정밀하게 양 끝을 찾자 이전에 남은 12건이 절반 이상 6건과 미만 6건으로 나뉘었다. 300 g을 제외한 72건에서도 15칸 기준 미결정은 72건에서 22건, 다시 0건으로 줄었다.",
            "The envelope and capped optimization impose identical assumptions. Finding the actual extrema settled the 12 open cases evenly in both directions. Excluding all 300 g cases, the unresolved count at 15 steps fell from 72 to 22 to zero.",
            "caption",
        ),
    )

    def clock_rows():
        names = t(
            ("시간 순서", "이전 몫", "첫 칸 제한", "모형의 짝 고정"),
            ("Ordering", "Older", "Capped", "Fixed pairs"),
        )
        for k, name in zip(("order", "older", "capped", "model"), names, strict=True):
            x = timed[k]
            yield (
                name,
                num(x["width_pp"][1]),
                x["at_least_half"],
                x["below_half"],
                x["ambiguous"],
                x["changed"],
            )

    page(
        "elapsed",
        "경과 시간",
        "Elapsed minutes",
        title("15칸이 15분을 뜻하지 않는 이유", "When 15 bins span less than 15 minutes"),
        p(
            "08:00:50에 들어와 08:15:10에 나가면 14분 20초가 지났다. 반대로 08:00:10에서 08:15:50까지는 15분 40초다. 두 기록의 칸 차이는 15로 같다.",
            "Entry at 08:00:50 and loss at 08:15:10 span 14 min 20 s. Entry at 08:00:10 and loss at 08:15:50 span 15 min 40 s. Both records are 15 steps apart.",
            "lead",
        ),
        h("각 칸 안에서 시각을 모른다면", "Leaving the within-bin times unknown"),
        p(
            "각 분을 왼쪽 끝을 포함하고 오른쪽 끝을 제외하는 구간으로 둔다. 16칸 이상이면 반드시 15분을 넘고, 14칸 이하면 15분이 되기 전에 끝난다. 따라서 최소는 16칸 기준에서, 최대는 15칸 기준에서 얻는다.",
            "Take minute bins closed on the left and open on the right. A gap of at least 16 steps always exceeds 15 minutes. A gap of at most 14 falls short. Minimize the tail at 16 steps and maximize it at 15.",
        ),
        p(
            "최소를 만드는 표에서는 각 유입을 해당 분의 45초, 각 배출을 15초에 놓는다. 같은 칸에 들어오고 나가면 둘 다 15초에 둔다. 최대를 만드는 표에서는 모든 유입을 15초에, 배출을 45초에 놓는다. 두 배치 모두 분 단위 질량을 지킨다.",
            "For a minimizing table, place entries at 45 s and losses at 15 s in their own minutes. Put both at 15 s for same-bin pairs. For a maximizing table use 15 s for entry and 45 s for loss. Both constructions preserve the minute records.",
        ),
        eq("min T(16) ≤ Pr(t<sub>loss</sub> − t<sub>entry</sub> ≥ 15 min) ≤ max T(15)"),
        table(
            t(
                ["조건", "폭 (%p)", "이상", "미만", "미결정", "바뀐 수"],
                ["Rule", "Width (pp)", "≥ ½", "&lt; ½", "Either", "Changed"],
            ),
            clock_rows(),
            t(
                "표 4. 15분 기준의 폭 중앙값과 판정, 96건",
                "Table 4. Median width and decisions at 15 minutes, N = 96",
            ),
        ),
        p(
            "모형의 원래 짝을 고정해도 6건이 새로 미결정이 됐다. 이전 배뇨가 없고 30 g·60분·교환 0, 30 g·120분·교환 5 또는 120 g·120분·교환 0인 세 조건에서 두 운반 방식 모두 그랬다. 보조 기준 5분에서는 달라진 판정이 없었다.",
            "Even holding every model pair fixed, six answers reopened. Both transport clocks showed this for each of three cases with no earlier void. The carbohydrate, wait and exchange settings were (30,60,0), (30,120,5) and (120,120,0). No decision changed at five minutes.",
        ),
        p(
            "폭은 %p다. 바뀐 수는 각 행의 가정을 유지하고 기준만 15칸에서 15분으로 바꿨을 때 판정이 달라진 횟수다. 유량까지 고정하면 허용되는 배치는 줄어든다.",
            "Changed counts a change in classification when moving from 15 steps to 15 minutes under each rule. Specifying the within-minute flows constrains the possible timings further.",
            "caption",
        ),
    )

    page(
        "flow",
        "유량 적분",
        "Integrating flow",
        title(
            "시간을 복원하면 여섯 점 모두 절반을 넘는다", "Six shares just over half under modeled flows"
        ),
        p(
            "분마다 일정하다고 둔 유량으로 각 분 안을 다시 계산했다. 시각 t에 배출된 표식 중 τ분 이상인 몫은 t−τ에 이미 존재한 표식이 그동안 희석되고 남은 양으로 구한다.",
            "Use the modeled fluxes within each interval. Of the label lost at time t, the part at least τ minutes old must have been present at t−τ. Follow that stock through subsequent dilution.",
        ),
        eq(
            "G f′ = L − A f &nbsp; · &nbsp; H′ = A / G<br>Y(τ) = ∫<sub>τ</sub><sup>T</sup> W(t) U(t) f(t−τ) e<sup>H(t−τ)−H(t)</sup> dt"
        ),
        p(
            "G는 유효 공간의 포도당 질량, A와 L은 전체 및 표식 유입률, f는 표식 비율이다. U는 콩팥 배출률, W는 그중 검체 T에 남는 비율이다. 기준을 채운 몫은 Y(τ) / Y(0)이다.",
            "G is glucose mass, A and L are total and marked input rates, f is the labeled fraction, U is urinary glucose loss rate and W is the fraction retained at collection T. The share of interest is Y(τ) / Y(0).",
            "caption",
        ),
        panel(
            "그림 8. 막대는 원래 짝을 고정한 15분 범위, 점은 유량을 쓴 몫이다. 단위는 왼쪽부터 g, 분, mg/kg/min이며 각 조합에서 두 운반 방식을 보였다.",
            "Figure 8. Bars fix all minute pairs. Dots use flows. Row values use g, min and mg/kg/min, with both transport clocks for each setting.",
            ties_plot(t, r),
        ),
        p(
            "96개에서 15칸 이상 비율이 15분 이상 비율보다 0.86~1.63%p 컸다. 차이의 중앙값은 1.34%p였다. 두 기준으로 절반을 넘긴 조건은 동일한 20개였다. 5와 30에서도 절반을 기준으로 한 판정은 바뀌지 않았다.",
            "Across 96 settings the 15-step share exceeded the 15-minute share by 0.86 to 1.63 pp, with a median excess of 1.34 pp. The same 20 settings met the half-share criterion. Decisions at 5 and 30 were also unchanged.",
        ),
        p(
            "75 g 예시는 59.61%와 중앙값 19분 48초, 300 g 예시는 31.87%와 9분 21초다. 초 단위의 숫자는 모형을 적분한 결과다.",
            "The 75 g example gives 59.61% and a median of 19 min 48 s. The 300 g example gives 31.87% and 9 min 21 s. Seconds reflect the integration of the model.",
            "note",
        ),
    )
    page(
        "checks",
        "검산과 한계",
        "Checks and scope",
        title("어디까지 검증했는가", "What the checks establish"),
        h("두 계산이 같은 답을 내는가", "Agreement between two solvers"),
        p(
            "브라우저에서는 유입률로 희석을 적분했다. 파이썬에서는 도착과 배뇨 이력에서 W를 다시 구하고 배출률로 각 시점에 남는 질량을 적분했다. 구간을 잘라 쓰는 위치와 적분법도 다르게 했다.",
            "The browser integrates dilution using the input rate. Python rebuilds W from arrival and withdrawal histories, then integrates surviving mass from the output rate. The methods use different grids and quadrature rules.",
        ),
        p(
            "96개 조건과 2개 부분 식사에서 3개 기준을 비교한 294개 비율의 최대 절대 차이는 1.39 × 10⁻¹² 이하였다. 모든 중앙값은 칸 기준 중앙값에서 1분 이내였다. 수치 일치는 계산 구현을 점검한다.",
            "For three thresholds in 96 settings plus two partial meals, the maximum absolute discrepancy in 294 shares was below 1.39 × 10⁻¹². Every median lay within one minute of its index median. Agreement checks the implementation.",
        ),
        h("공개 혈장 자료에서 확인한 한계", "A limitation in public plasma data"),
        panel(
            "그림 9. Edinburgh 등(2018)의 남성 12명, 36회 방문, 투여 후 432점. 한 명의 세 방문을 함께 제외한 혈장 경구 추적자의 몰 백분율 초과분(MPE) 예측 오차다. 10~120분의 오차가 작을수록 좋다.",
            "Figure 9. Edinburgh et al. (2018), 12 men, 36 visits and 432 post-dose points. Error in plasma oral tracer mole percent excess (MPE) from 10 to 120 min, holding out all visits for one man at a time. Lower is better.",
            external(t),
        ),
        p(
            "개인 측정값을 주지 않았을 때 단순한 조건별 훈련 평균의 오차가 더 작았다. 이 연구에는 검체까지 짝지은 시각이나 요당 출처가 없다. 실제 사람의 체류 시간, 요당 수치나 질환을 판단할 근거가 부족하다.",
            "With no personal readings, the simple training mean had lower error. This cohort lacks paired recovery times and urinary glucose origins. It cannot establish personal residence times, glucose in urine or disease status.",
            "note",
        ),
        actions(
            code(CONTINUOUS, "ORAL_LABEL.md", "혈장 검증 상세", "Plasma comparison"),
            code(CONTINUOUS, "MEAL_CONTINUOUS.md", "두 계산의 검산", "Integral checks"),
        ),
    )

    def refs():
        works = [
            (
                "Strassen (1965)",
                "10.1214/aoms/1177700153",
                "The existence of probability measures with given marginals",
            ),
            (
                "Kim (2014), §3.2.1",
                "",
                "Identifying the distribution of treatment effects under support restrictions",
            ),
            ("Nutz & Wang (2022)", "10.1214/21-AAP1712", "The directional optimal transport"),
            (
                "Butucea et al. (2018)",
                "10.3150/16-BEJ868",
                "Maximum entropy distribution of order statistics with given marginals",
            ),
            (
                "Edinburgh et al. (2018)",
                "10.1152/ajpendo.00163.2018",
                t("식사 및 운동 후 포도당 대사", "Glucose metabolism after breakfast and exercise"),
            ),
            (
                "Edinburgh et al. (2019)",
                "10.15125/bath-00608",
                "University of Bath · release 608 · CC BY 4.0",
            ),
        ]

        def ref(a, ident, b):
            url = "https://doi.org/" + ident if ident else "https://arxiv.org/abs/1410.5885"
            return "<li>" + escape(a) + " · " + anchor(url, b) + "</li>"

        return '<ol class="sources">' + "".join(ref(*entry) for entry in works) + "</ol>"

    page(
        "reproduction",
        "자료와 선행 연구",
        "Sources and reproduction",
        title("어떤 기록을 더 남길까", "Which record should we keep?"),
        p(
            "완전 혼합 구획에서 분 단위 체류 분포가 목표라면 유입량과 배출량 외에 같은 분에 들어왔다 나간 양을 남기면 된다. 실제로 15분을 지났는지 알아야 한다면 구간 안의 유량이나 더 세밀한 기록도 필요하다.",
            "For minute-index delays under proportional loss from older stock, retain the same-minute mass alongside the two marginal curves. Elapsed minutes can require additional records of within-bin flows or finer timing.",
            "lead",
        ),
        p(
            "이 계산의 입력은 최종 검체에 도달한 몫이다. 예측기에 이 정보를 미리 주면 미래 결과가 새어 들어간다. 사람에게 적용하기 전에 참가자를 분리하고, 예측 시작 전 얻은 값만으로 새로운 검체에 대한 성능을 대조해야 한다.",
            "All records here condition on final recovery. Supplying them to a forecaster would leak future outcomes. Human applications need participant-level separation and evaluation on new samples using only information available at prediction time.",
        ),
        h("선행 연구와 공개 자료", "Related work and open data"),
        p(
            "시간 순서 제약과 분포의 상하한, 최대 엔트로피 해는 기존 문헌과 연결된다. 여기서는 회수량으로 조건을 건 유한 표에서 첫 칸 제약과 시간 단위가 바꾸는 판단을 비교했다.",
            "Order restrictions, distribution bounds and entropy couplings have a substantial literature. We examine first-bin rules and time resolution in finite tables conditioned on recovery.",
            "caption",
        ),
        refs(),
        h("분석 순서와 재현", "Analysis history and reproduction"),
        p(
            "첫 연구와 후속 다섯 분석의 계획을 각 계산 전에 저장했다. 후속 분석은 앞선 결과를 본 뒤 설계했다. 모두 같은 모의 조건을 썼으며 외부 사전등록은 하지 않았다.",
            "Plans were saved before each calculation. The five follow-ups used earlier results to choose questions. All shared the simulated design, without external preregistration.",
            "caption",
        ),
        actions(
            code(PLAN, "MEAL_DWELL_PROTOCOL.md", "처음 계획", "Initial plan"),
            code(ORDER, "MEAL_DWELL_RECONSTRUCTION.md", "복원", "Reconstruction"),
            code(RECONSTRUCTION, "MEAL_MIXING_PLAN.md", "혼합", "Mixing"),
            code(MIXING, "MEAL_WINDOWS_PLAN.md", "끝값", "Limits"),
            code(WINDOWS, "MEAL_ELAPSED_PLAN.md", "시간 단위", "Time unit"),
            code(ELAPSED, "MEAL_CONTINUOUS_PLAN.md", "적분", "Integration"),
        ),
        actions(
            code(CONTINUOUS, "MEAL_DWELL.md", "계산과 증명", "Computation and proof"),
            code(CONTINUOUS, "meal_continuous_results.json", "검산 수치", "Checks in JSON"),
            anchor(REPO + CONTINUOUS + "/docs/132-residence.md", t("CSV 재현", "CSV guide")),
            demo,
        ),
    )
    return f'<article lang="{lang}">' + "\n".join(pages) + "</article>"


LOCAL = """
section{scroll-margin-top:76px}
.plots{grid-template-columns:minmax(0,1fr)}
.plots svg{margin:auto}
.caption{font-size:.88rem;line-height:1.48;color:var(--muted)}
.sources li{margin:.2rem 0;line-height:1.36}
.sources a{font-weight:500}
ol.sources{padding-left:1.4rem;margin-bottom:0}
td,th{padding:.33rem .32rem}
h2{margin-top:1.12rem}
.actions{margin:.82rem 0 .3rem;gap:.38rem 1.15rem}
.formula,code{overflow-wrap:anywhere}
code{font-size:.88rem;margin-top:.26rem;display:block;color:var(--green)}
.tabwrap{overflow-x:auto;max-width:100%;min-width:0}
section:nth-child(4) tbody tr:nth-child(2) *{color:var(--green);font-weight:620}
section:is(:nth-child(5),:nth-child(8),:nth-child(9)) tbody tr:nth-child(2) *{color:inherit;font-weight:450}
@media screen and (max-width:720px){
 section{padding:22px 14px}
 section table{display:table;font-size:.79rem}
 .folio,footer{letter-spacing:0;font-size:.73rem}
 .plots{overflow-x:auto;max-width:100%;margin-inline:0;scrollbar-width:thin}
 .plots svg{min-width:525px}
}
@media print{
 :root{font-size:12.5pt;line-height:1.55}
 section:is(:nth-child(4),:nth-child(8),:nth-child(12)){font-size:11.8pt}
 h1{font-size:23.6pt;margin:1rem 0 .72rem}
 h2{font-size:15.5pt;margin:1.2rem 0 .4rem}
 .lead{font-size:12.3pt;line-height:1.5}
 .plots{grid-template-columns:minmax(0,1fr)}
 .plots svg{max-height:66mm}
 .caption{font-size:.91em}
 section:is(:nth-child(4),:nth-child(8)) table{font-size:10.65pt}
 .sources li{margin:.16rem 0;line-height:1.34}
 section:last-child .sources{font-size:10.7pt}
 .tabwrap{flex-shrink:0;overflow:visible}
 section .actions{margin:.8rem 0}
 .formula,.note{margin:.86rem 0}
}
"""


def render():
    r = load()
    checks = r["continuous"]
    totals = checks["all"]["15"]
    if (
        checks["n"],
        checks["flat"],
        totals["ambiguous"],
        totals["resolved_above"],
        totals["changed"],
        totals["reached"],
    ) != (98, 0, 6, 6, 0, 20):
        raise ValueError("Reassess conclusions when the classifications change")
    if max(checks["checks"].values()) > 1e-7:
        raise ValueError("Unexpected verification error")
    articles = "\n".join(edition(lang, r) for lang in ("ko", "en"))
    articles = articles.replace("<table>", '<div class="tabwrap" tabindex="0"><table>').replace(
        "</table>", "</table></div>"
    )
    articles = articles.replace('<div class="plots">', '<div class="plots" tabindex="0">')
    return head(TITLE).replace("</style>", CSS + LOCAL + "</style>") + articles + "\n</body></html>\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    if parser.parse_args().write:
        PAGE.write_text(render(), encoding="utf-8")
    elif PAGE.read_text(encoding="utf-8") != render():
        raise SystemExit("Refresh residence.html with --write")
