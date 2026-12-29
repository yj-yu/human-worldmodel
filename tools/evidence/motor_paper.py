"""Bilingual report on spatial transfer and the limits of one cue schedule.

Run with python -m tools.evidence.motor_paper --check or --write.
"""

from __future__ import annotations

import argparse
import base64
from collections import Counter
from html import escape
import json
from pathlib import Path
import zlib

import numpy as np

from .study_layout import head, num, table

ROOT = Path(__file__).resolve().parents[2]
ATLAS = ROOT / "tools/atlas"
ASSETS = ROOT / "src/human_worldmodel/studio3d/assets"
PAGE = ROOT / "docs/research/motor.html"
REPO = "https://github.com/yj-yu/human-worldmodel/blob/"
DECISIONS = (
    ("cff18ca7775eb816c9872951ef3635c0f4e3eb96", "MOTOR_PLAN"),
    ("b510b5fab83815df37dcec42a91274a33aeee3a8", "MOTOR_TRANSFER_PLAN"),
    ("c317212177b418e2f3c83c769ae7e032152372b1", "MOTOR_TIME_PLAN"),
)
RELEASE = "8111b8f95e4efe2e627de7e2e46b1060ddc02bcb"
TITLE = "운동 지도에서 시계열 예측까지 · From movement maps to BOLD prediction"
INK = "#17384e"
MUTED = "#577184"
TEAL = "#04796e"
RUST = "#bd5227"
PLUM = "#7b478c"
BLUE = "#385d9d"
GRID = "#cbdde3"
COLORS = (TEAL, RUST, PLUM)
ROIS = ("left_hand", "right_hand", "left_foot", "right_foot", "tongue")
LABELS = (("왼손", "오른손", "왼발", "오른발", "혀"), ("L hand", "R hand", "L foot", "R foot", "Tongue"))
SPATIAL = ("peak", "region", "full")
TIME = ("zero", "current", "fixed", "learned")


def load():
    def read(k):
        return json.loads((ATLAS / (k + ".json")).read_text(encoding="utf8"))

    dev = read("motor_results")
    test = read("motor_transfer")
    result = read("motor_time_results")
    pred = read("motor_time_check")
    js = (ASSETS / "hwm_motor_time_data.js").read_text(encoding="utf8")
    model = json.loads(js.split("Object.freeze(", 1)[1].removesuffix(");\n"))
    if result != model["summary"] or tuple(dev["test"]["labels"]) != ROIS:
        raise ValueError("Figures and release disagree")
    return dev, test, model, pred


def svg(label, w, h, body):
    return f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="{escape(label, quote=True)}">{body}</svg>'


def text(x, y, s, color=INK, size=12, anchor="middle", bold=400):
    return f'<text x="{x:g}" y="{y:g}" style="fill:{color};font-size:{size}px;text-anchor:{anchor};font-weight:{bold}">{escape(str(s))}</text>'


def rect(x, y, w, h, fill, r=0):
    return f'<rect x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" rx="{r}" fill="{fill}"/>'


def line(x1, y1, x2, y2, color=GRID, width=1):
    return f'<path d="M{x1:g} {y1:g}L{x2:g} {y2:g}" stroke="{color}" stroke-width="{width}"/>'


def badge(entries):
    return (
        '<div class="key">'
        + "".join(f'<span style="color:{color}">{escape(label)}</span>' for color, label in entries)
        + "</div>"
    )


def figure(caption, panels, legend=()):
    return (
        '<figure><div class="plots">'
        + "".join(panels)
        + "</div>"
        + (badge(legend) if legend else "")
        + f"<figcaption>{caption}</figcaption></figure>"
    )


def silhouettes(grid):
    """Run-length paths on the real IBC lattice. Largest median wins along a ray."""
    src = (ASSETS / "hwm_motor_data.js").read_text(encoding="utf8").splitlines()
    data = json.loads(src[4].removeprefix("  fields:").removesuffix(","))

    def block(i):
        return zlib.decompress(base64.b64decode(data[i], validate=True))

    shape = grid["shape"][::-1]
    xy = np.frombuffer(block(0), dtype=np.uint8)
    count = np.column_stack((xy & 15, xy >> 4)).reshape(shape)
    support = count == grid["participants"]
    score = np.zeros(support.size, dtype=np.int32)
    if int(support.sum()) != grid["support"]:
        raise ValueError("Incorrect common coverage")
    for j, spec in enumerate(grid["tasks"]):
        n = spec["count"]
        raw = block(j + 1)
        ids = np.frombuffer(raw, dtype="<u4", count=n)
        z = np.frombuffer(raw, dtype="<u2", offset=4 * n, count=n).astype(np.int32)
        use = z >= 200
        # Encoded strength first, then region class. Ties have a stable colour.
        np.maximum.at(score, ids[use], z[use] * 4 + j // 2 + 1)
    if np.count_nonzero(score) != grid["union"]:
        raise ValueError("Incorrect union of IBC regions")
    for axis in (0, 1):
        length = support.sum(axis=axis)
        level = np.ceil(5 * length / length.max()).astype(int)
        best = score.reshape(shape).max(axis=axis) % 4
        level[best > 0] = 5 + best[best > 0]
        paths = []
        palette = ("#edf2f4", "#dce6eb", "#c7d9e2", "#acc4d0", "#93b2c2", *COLORS)
        for n, colour in enumerate(palette, 1):
            pattern = level[::-1] == n
            commands = []
            for row, bits in enumerate(pattern):
                edges = np.flatnonzero(np.diff(np.r_[False, bits, False])).reshape(-1, 2)
                commands.extend(f"M{a} {row}H{b}v1H{a}Z" for a, b in edges)
            paths.append(f'<path fill="{colour}" d="{"".join(commands)}"/>')
        yield (level.shape, "".join(paths))


def projection(title, field, top):
    (ny, nx), p = field
    k = 188 / 126
    body = text(155, 17, title, INK, 14, bold=600)
    body += f'<g transform="translate({(310 - nx * k) / 2:.3f} {129 - ny * k / 2:.3f}) scale({k:.6f})" shape-rendering="crispEdges">{p}</g>'
    for x, y, n in [
        (155, 32, "A" if top else "S"),
        (155, 237, "P" if top else "I"),
        (62, 133, "L"),
        (248, 133, "R"),
    ]:
        body += text(x, y, n, MUTED, 11, bold=600)
    body += line(236, 206, 236 + 20 * k / 1.5, 206, INK, 2.4) + text(246, 222, "20 mm", MUTED, 11)
    return svg(title, 310, 242, body)


def matrix(title, labels, values):
    body = text(153, 18, title, INK, 14, bold=600)
    for i, name in enumerate(labels):
        body += text(63, 69 + 35 * i, name, MUTED, 12, "end")
        body += text(90 + i * 46, 43, name, MUTED, 11)
    for i, row in enumerate(values):
        for j, n in enumerate(row[:5]):
            x = 69 + j * 46
            y = 47 + i * 35
            if n:
                ink = TEAL if i == j else RUST
                body += f'<g opacity="{0.15 + 0.85 * n / 12:.3f}">' + rect(x, y, 43, 32, ink, 3) + "</g>"
                body += text(x + 21.5, y + 21, n, "white" if n >= 7 else INK, 14, bold=600)
            else:
                body += rect(x, y, 43, 32, "#eff3f5", 3)
        if row[-1]:
            raise ValueError("Report ties explicitly")
    return svg(title, 306, 225, body)


def edited(model):
    """The same diagnostic edit as the viewer. This was chosen after scoring."""
    codes = [1] * 6 + [0] * 4 + [2] * 6 + [3] * 2 + [0] * 166
    original = [int(np.dot(x, [1, 2, 3])) for x in model["indicators"]]

    def window(sequence, i):
        return tuple(([0] * 10 + sequence[: i + 1])[-10:])

    bins = Counter()
    for i, n in enumerate(model["visits"][0]["people"]):
        bins[window(original, i)] += n
    support = [bins[window(codes, i)] for i in range(len(codes))]
    weights = np.array(model["weights"]["learned"])
    h = weights @ np.array([0.5, 0.5, -0.5, -0.5])
    y = [
        h[0] + sum(h[3 * j + c] for j, c in enumerate(reversed(window(codes, i))) if c)
        for i in range(len(codes))
    ]
    return codes, support, y, h[0], len(bins)


def curve(title, model, pred, *, start=0, end=90, custom=False):
    # Keep line segments disjoint when the plotted visit has missing frames.
    def x(sec):
        return 39 + (sec - start) * 259 / (end - start)

    def y(v):
        return 96 - 51 * v

    data = model["visits"][1]
    tick = 15 if end - start < 120 else 30
    indices = range(round(start / 2.5), round(end / 2.5) + 1)
    original = [int(np.dot(row, [1, 2, 3])) for row in model["indicators"]]
    if custom:
        codes, counts, simulated, rest, _ = edited(model)
    else:
        codes = original
    body = text(170, 18, title, INK, 14, bold=600)
    for i in indices:
        if codes[i] and i != indices[-1]:
            body += rect(x(i * 2.5), 167, x(2.5) - x(0) + 0.1, 9, COLORS[codes[i] - 1])
        if custom and counts[i] == 0:
            body += rect(x(i * 2.5), 30, x(2.5) - x(0) + 0.1, 131, "#fbe8cd")
    for v in (-1, 0, 1):
        body += line(39, y(v), 298, y(v), GRID if v else MUTED) + text(
            32, y(v) + 4, num(v, 0), MUTED, 12, "end"
        )
    body += text(8, 34, "pp", MUTED, 11, "start") + text(30, 191, "s", MUTED)
    for sec in range(start, end + 1, tick):
        body += text(x(sec), 191, sec, MUTED, 11)

    def path(values, color, dash=False):
        segments = []
        active = False
        for i in indices:
            if values[i] is None:
                active = False
                continue
            segments.append(("L" if active else "M") + f"{x(2.5 * i):.2f} {y(values[i]):.2f}")
            active = True
        style = 'stroke-dasharray="4 3"' if dash else ""
        return f'<path d="{"".join(segments)}" stroke-width="2" fill="none" stroke="{color}" stroke-linejoin="round" {style}/>'

    if custom:
        body += path([rest] * 184, TEAL, True) + path(simulated, RUST)
    else:
        for i in indices[:-1]:
            if data["q1"][i] is None or data["q1"][i + 1] is None:
                continue
            xy = [
                (x(j * 2.5), y(data[k][j])) for k, j in [("q1", i), ("q1", i + 1), ("q3", i + 1), ("q3", i)]
            ]
            body += (
                '<polygon points="'
                + " ".join(f"{a:.2f},{b:.2f}" for a, b in xy)
                + '" fill="#cde8e3" stroke="#cde8e3" stroke-width=".7"/>'
            )
        body += path([v[6] for v in data["median"]], TEAL) + path(pred["learned"], RUST, True)
    return svg(title, 310, 199, body)


def paired(t, model):
    title = t("학습 필터의 개인별 오차 개선량", "Paired RMSE gain of learned filter")
    body = text(157, 16, title, INK, 14, bold=600)

    def x(v):
        return 47 + 1950 * (v + 0.06)

    for v in (-0.06, -0.03, 0, 0.03, 0.06):
        body += line(x(v), 27, x(v), 120, GRID if v else INK, 1)
        body += text(x(v), 135, num(v, 2) if v else 0, MUTED, 11)
    for i, visit in enumerate(model["summary"]["adjusted"]):
        y = 51 + i * 43
        a, m, b = visit["paired"]["fixed"]["difference"]
        body += text(15, y + 4, 1 + i, INK, 14, bold=600)
        shade = TEAL if m >= 0 else RUST
        body += line(x(a), y, x(b), y, shade, 4)
        body += rect(x(m) - 4, y - 4, 8, 8, INK, 2)
        body += text(x(m), y - 10, num(m, 4), INK, 12, bold=600)
    body += text(302, 135, "pp", MUTED, 11)
    return svg(title, 310, 143, body)


def rms(t, model):
    title = t("두 번째 방문 · 개인별 RMSE", "Visit 2 · RMSE by person")
    values = model["summary"]["adjusted"][1]["rmse"]
    names = t(("영점", "현재", "고정", "학습"), ("Zero", "Current", "Fixed", "Learned"))

    def x(v):
        return 62 + 250 * (v - 0.3)

    body = text(156, 16, title, INK, 14, bold=600)
    for tick in [0.3, 0.5, 0.7, 0.9, 1.1]:
        body += text(x(tick), 135, num(tick, 1), MUTED, 11)
        body += line(x(tick), 25, x(tick), 119, GRID)
    for i, key in enumerate(TIME):
        yy = 36 + i * 24
        a, m, b = values[key]
        body += text(57, yy + 4, names[i], INK, 12, "end")
        body += line(x(a), yy, x(b), yy, TEAL if key == "learned" else MUTED, 3)
        body += rect(x(m) - 4, yy - 4, 8, 8, INK, 2)
    body += text(292, 135, "pp", MUTED, 11)
    return svg(title, 310, 143, body)


def contrasts(dev):
    return {
        condition: [sum(rows[i][i] for i in range(5)) for rows in (tests[k] for k in SPATIAL)]
        for condition, tests in dev["test"]["confusion"].items()
    }


def edition(data, lang):
    dev, transfer, model, pred = data
    labels = LABELS[int(lang == "en")]
    grid = dev["grid"]
    within = dev["test"]
    temporal = model["summary"]
    rates = contrasts(dev)
    v2 = temporal["adjusted"][1]

    def t(ko, en):
        return ko if lang == "ko" else en

    def h(ko, en, level=2):
        return f"<h{level}>" + t(ko, en) + f"</h{level}>"

    def p(ko, en, style=""):
        return f'<p class="{style}">' + t(ko, en) + "</p>"

    def link(url, ko, en):
        return f'<a href="{url}">' + t(ko, en) + "</a>"

    def note(ko, en):
        return '<div class="note">' + p(ko, en) + "</div>"

    def actions(*links):
        return '<div class="actions">' + "".join(links) + "</div>"

    def source(k):
        return REPO + RELEASE + "/tools/atlas/" + k

    def plan(i, ko, en):
        rev, name = DECISIONS[i]
        return link(REPO + rev + "/tools/atlas/" + name + ".md", ko, en)

    pages = []

    def page(mark, *contents):
        pages.append(
            '<section><div class="folio"><span>HWM / 41 · fMRI</span><span>'
            + mark
            + "</span></div>"
            + "\n".join(contents)
            + f"<footer><span>Human World Model · {t('연구 초안', 'Research draft')}</span><span>{len(pages) + 1} / 7</span></footer></section>"
        )

    static = t(("최고점", "영역 평균", "전체 상관"), ("Peak", "Region mean", "Full correlation"))
    models = t(
        ("영점", "현재 지시", "고정 반응", "학습 필터"),
        ("Zero", "Current cue", "Fixed response", "Learned filter"),
    )
    q = t("손가락", "Finger"), t("발", "Foot"), t("입술", "Lips")
    first, second = silhouettes(grid)
    demos = "../#world/brain/motor"
    page(
        t("개요", "Overview"),
        h(
            "손과 발을 구별한 지도로 뇌 신호의 시간 변화도 예측할 수 있을까?",
            "Can maps that distinguish hand and foot tasks predict BOLD over time?",
            1,
        ),
        p(
            "평균 반응이 큰 영역을 이용해 다른 연구의 손가락과 발 지도를 40개 모두 구분했다. 같은 위치에서 시간에 따른 신호를 예측한 학습 필터는 고정 반응 함수보다 10명 중 5명에서만 오차가 작았다.",
            "Regions with a strong median response distinguished all 40 finger and foot maps in a second study. At those locations a learned temporal filter reduced error relative to a fixed response in five of ten people on their second visit.",
            "lead",
        ),
        figure(
            t(
                "그림 1. 12명 모두 측정된 격자를 위와 뒤에서 본 모습. 청회색이 진할수록 시선 방향으로 겹친 측정 위치가 많다. 색은 중앙값 Z가 2 이상인 동작 중 가장 큰 값으로 정했다. L은 대상자의 왼쪽이다.",
                "Figure 1. Common coverage in 12 people from above and behind. Darker grey-blue means more covered positions along the ray. Colour shows the largest task median Z along it, with a floor of 2. L marks the participant’s left.",
            ),
            [
                projection(t("위에서", "From above"), first, True),
                projection(t("뒤에서", "From behind"), second, False),
            ],
            zip(COLORS, t(("손", "발", "혀"), ("Hand", "Foot", "Tongue"))),
        ),
        h("두 자료, 세 가지 질문", "Two datasets and three questions"),
        p(
            "IBC의 12명에게서 특정 동작을 나머지 조건과 비교한 지도를 이용했다. 한 사람을 빼고 그 사람의 지도를 구분한 뒤, 별도의 연구에 참여한 10명의 두 방문에 같은 위치를 적용했다. 마지막에는 지도를 만든 시간별 신호로 돌아가 다른 사람의 두 번째 방문을 예측했다.",
            "We held out one person at a time in the 12-person Individual Brain Charting sample (IBC). We then applied anatomical locations to two visits from ten other participants. Finally we returned to the underlying time series to predict an omitted participant’s second visit.",
        ),
        note(
            "그림의 색은 과제 간 차이에 대한 통계량이다. 혈중 산소화 변화에 민감한 기능 MRI 신호(BOLD)는 지연되며 움직임과 처리 방법의 영향도 받는다. 개인의 동작 능력이나 건강을 추정할 근거는 없다.",
            "Map colours encode statistical evidence for task contrasts. The blood oxygen level dependent (BOLD) signal is delayed and sensitive to motion and preprocessing. This study cannot assess an individual’s motor ability or health.",
        ),
        actions(
            link(demos, "3D 운동 지도", "Open 3D maps"),
            link(demos + "/time", "신호 재생", "Replay signals"),
            link(demos + "/time/edit", "순서 바꾸기", "Edit cue order"),
        ),
        p(
            "공개 자료를 재분석한 탐색 연구 초안 · 동료 심사 전",
            "Exploratory secondary analysis of public data · Unreviewed draft",
            "sources",
        ),
    )

    page(
        t("01 · 내부 검증", "01 · Internal validation"),
        h("어느 위치를 선택하는가", "Which locations carry the distinction?"),
        p(
            "IBC에서 한 명씩 제외하고, 남은 11명의 동작별 Z 중앙값을 구했다. 각 동작의 Z는 그 동작과 다섯 동작 평균의 차이에 대한 통계량이다. 검사할 한 명의 지도 다섯 장은 서로 독립적으로 분류했다.",
            "For each held-out IBC participant we computed a median Z map for each movement from the other eleven. Each Z tests that task against the mean of the five tasks. We classified each of the five held-out maps separately.",
        ),
        p(
            "검사 지도의 값을 학습 지도 최고점에서 읽거나, 중앙값 Z가 2 이상인 영역에서 평균했다. 세 번째 방법은 학습자 모두가 측정된 위치에서 두 지도의 피어슨 상관을 구했다. 점수가 가장 큰 동작을 골랐다. 동점은 오답으로 정했다.",
            "We sampled each test map at a training peak, averaged over a training region with median Z ≥ 2 or computed Pearson correlation over common training coverage. The highest score selected the label. We counted ties as misses.",
        ),
        figure(
            t(
                "그림 2. 행이 실제 동작, 열이 선택된 동작이다. 한 칸의 숫자는 사람 수다. 왼쪽은 최고점, 오른쪽은 영역 평균을 쓰되 검사 지도를 좌우로 뒤집은 대조 실험이다. 빈칸은 0명이다.",
                "Figure 2. Rows give true tasks and columns the selected tasks. Each nonempty cell counts people. Left panel shows peak scores. Right panel shows regional scores after a left–right reversal of test maps. Blank means zero.",
            ),
            [
                matrix(
                    t("최고점 · 원본", "Peak · original"), labels, within["confusion"]["original"]["peak"]
                ),
                matrix(
                    t("영역 평균 · 좌우 반전", "Region · reflected"),
                    labels,
                    within["confusion"]["reflected"]["region"],
                ),
            ],
            zip((TEAL, RUST), t(("정답", "오답"), ("Correct", "Incorrect"))),
        ),
        table(
            t(
                ("점수", "원본", "반전", "왼손", "오른손", "왼발", "오른발", "혀"),
                ("Score", "True", "Flip", "L hand", "R hand", "L foot", "R foot", "Tongue"),
            ),
            [
                [name, rates["original"][i], rates["reflected"][i]]
                + [within["confusion"]["original"][key][j][j] for j in range(5)]
                for i, (name, key) in enumerate(zip(static, SPATIAL))
            ],
            t(
                "표 1. 전체 60장과 동작별 원본 12장 중 정답 수",
                "Table 1. Totals out of 60 and correct original maps out of 12 per task",
            ),
        ),
        note(
            "영역 평균은 최고점보다 8명에서 더 많이 맞혔고 4명에서 같았다. 좌우를 뒤집자 영역 평균과 전체 상관 모두 팔다리 48장의 좌우가 모두 바뀌었다. 이 실험은 방향에 대한 의존성을 확인한다. 우연 수준은 따로 추정하지 않았다.",
            "Regional scoring improved on peak in eight people and tied in four. On reflection, both regional and full scores exchanged sides for all 48 limb maps. This probes dependence on orientation. Chance performance was not estimated.",
        ),
        actions(
            plan(0, "분석 계획", "Analysis plan"),
            link(source("motor_results.json"), "전체 표", "All matrices"),
        ),
    )

    def score_row(name, k):
        s = transfer["scores"][k]
        a, b = s["byVisitAndMovement"]
        return (name, *a, *b, f"{s['correct']} / 40", f"{s['allFour']} / 10")

    page(
        t("02 · 외부 검증", "02 · External validation"),
        h(
            "다른 연구에서도 손가락과 발을 구별하는가",
            "Do the regions distinguish fingers and feet in a second study?",
        ),
        p(
            "다른 10명이 이틀 또는 사흘 간격으로 두 번 촬영했다. 손가락 과제의 t 지도는 손가락 조건과 발·입술 평균의 차이를 나타낸다. 발 지도도 같은 방식으로 만들었다. 입술은 대비에만 사용했다. 이 자료에는 좌우를 구분하는 지시가 없다.",
            "Ten other people returned after two or three days. Each finger t map contrasts fingers with the average of feet and lips. Each foot map uses the other two conditions in the same way. Lips contribute only to the contrasts. These cues do not distinguish sides.",
        ),
        p(
            "IBC 12명으로 정한 네 위치 집합에서 좌우 점수를 각각 구해 평균하고 손과 발 중 큰 쪽을 골랐다. 짝이 되는 다른 지도나 정답을 사용하지 않았다. 공개 FitLins 지도의 대비 부호를 바꾸고 삼선형 보간으로 IBC 격자에서 읽었다.",
            "Using four templates fixed on all 12 IBC participants, we averaged left and right scores within each movement and selected the larger mean. We used no paired label or assignment constraint. We reversed the released FitLins contrast signs and sampled on the IBC lattice by trilinear interpolation.",
        ),
        table(
            t(
                ("점수", "손 1", "발 1", "손 2", "발 2", "정답", "모두 정답"),
                ("Score", "Fgr 1", "Foot 1", "Fgr 2", "Foot 2", "Total", "All four"),
            ),
            [score_row(name, k) for name, k in zip(static, SPATIAL)],
            t(
                "표 2. 두 방문에서 동작별 정답 수와 네 장을 모두 맞힌 사람 수",
                "Table 2. Correct maps by visit and people with all four correct",
            ),
        ),
        p(
            "최고점을 썼을 때 틀린 두 장은 한 사람의 첫 방문이었다. 그 사람의 두 번째 방문에서는 두 장 모두 맞혔다. 반복 측정이고 한 쌍의 대비가 같은 촬영에서 나왔다. 따라서 독립적인 표본은 10명이다.",
            "Both peak errors occurred on one person’s first visit. Both maps from that person’s second visit were correct. Visits repeat within person and two contrasts share a scan. Only ten people are independent units.",
        ),
        h("좌표에 따른 불확실성", "Uncertainty in spatial correspondence"),
        table(
            [t("IBC 위치", "IBC site"), *labels[:4]],
            [
                [t("최고점", "Peak")] + [f"{a}/{b}" for a, b in transfer["coverage"]["peak"]],
                [t("영역", "Region")]
                + [num(100 * a / b, 1) + "%" for a, b in transfer["coverage"]["region"]],
            ],
            t(
                "표 3. 검사 지도에서 가장 가까운 점의 값이 유한하고 0이 아닌 비율",
                "Table 3. Nonzero, finite nearest neighbours on test maps",
            ),
        ),
        note(
            "IBC의 MNI152와 검사 자료의 2009c 표준 뇌 좌표는 대략 대응한다. 개인별 정합은 하지 않았다. 두 발의 최고점은 각각 z = +82 mm로, 별도 구조 참조의 해당 열 경계보다 2~3 mm 위다. 위치를 옮기지 않았다.",
            "IBC MNI152 and the test 2009c template correspond approximately. No individual registration was fitted. Both foot peaks at z = +82 mm sit 2–3 mm above the separate anatomical reference in those columns. We kept the coordinates unchanged.",
        ),
        actions(
            plan(1, "외부 비교 계획", "Transfer plan"),
            link(source("motor_transfer.json"), "결과와 범위", "Results and coverage"),
        ),
    )

    m20 = num(model["visits"][1]["median"][8][6], 3)
    p20 = num(pred["learned"][8], 3)
    page(
        t("03 · 시간 신호", "03 · Time series"),
        h("동작을 멈춘 뒤에도 신호가 남는다", "Signals persist after a cue ends"),
        p(
            "같은 10명의 각 촬영에서 2.5초마다 184개 시점을 읽었다. 10초부터 15초 지시와 15초 고정을 반복한다. 손가락, 발, 입술 순으로 5회 되풀이한다. 네 영역에서 유효한 위치의 신호를 평균한 뒤, 각 영역을 그 촬영의 유효 시점 평균에 대한 변화율로 변환했다.",
            "We sampled the same ten people at 184 volume starts per run, spaced 2.5 s apart. Starting at 10 s they alternated 15 s of cues and 15 s of fixation. Fingers, foot and lips repeated five times in that order. For each region we averaged valid sites and expressed change as a percentage of its retained run mean.",
        ),
        note(
            "개인별 결과값 = (왼손 + 오른손) / 2 − (왼발 + 오른발) / 2. 단위는 퍼센트포인트(pp)다. 위치별 기여 조건과 보정이 끝난 뒤 사람별 차이를 구하고, 마지막에 그 분포를 요약했다.",
            "Outcome per person = (L hand + R hand) / 2 − (L foot + R foot) / 2 in percentage points (pp). We checked coverage, adjusted signals and took contrasts within each person before summarising across people.",
        ),
        figure(
            t(
                "그림 3. 두 번째 방문의 중앙값과 가운데 50%를 실선과 띠로 표시했다. 점선은 첫 방문 10명으로 맞춘 필터다. 막대는 동작 지시다. 같은 순서가 반복돼도 측정값은 달라진다.",
                "Figure 3. Solid line and band give the median and middle 50% on visit 2. The dashed line uses all ten first visits. Bars show the cues. Repeated orders have different measured responses.",
            ),
            [curve("0–90 s", model, pred), curve("180–270 s", model, pred, start=180, end=270)],
            zip(COLORS, q),
        ),
        p(
            f"20초에 관측 중앙값은 +{m20} pp, 학습 필터는 +{p20} pp였다. 그림은 같은 사람들이 다시 왔을 때를 보여준다. 다음 쪽에서는 검사할 사람의 첫 방문까지 학습에서 뺐다.",
            f"At 20 s the observed median was +{m20} pp and the fitted filter predicted +{p20} pp. This figure follows returning participants. On the next page we also exclude the test person’s first visit from training.",
        ),
        h("움직임과 누락 시점", "Motion and missing data"),
        p(
            "양의 가중치를 갖는 이웃점이 모두 촬영 마스크 안에 있어야 했다. 정상 상태 도달 전의 시점과 변위가 0.5 mm를 넘는 시점을 뺐다. 첫 방문 1,771개와 두 번째 1,799개가 남았다. 제외한 시점의 지시는 이력에 남겼다.",
            "All neighbours with positive interpolation weights had to lie in the scan mask. We removed non-steady frames and displacements above 0.5 mm, retaining 1,771 and 1,799 frames by visit. Their exclusion left cue timing intact.",
        ),
        p(
            "촬영별로 절편, 코사인 항과 여섯 움직임 변수를 최소제곱으로 제거했다. 보정에는 이후 시점도 사용했다. 실시간 측정에 대한 평가는 남아 있다.",
            "Within each scan we regressed out an intercept, cosine terms and six motion terms by least squares. This retrospective adjustment uses later samples. Prospective streaming remains untested.",
        ),
        actions(
            plan(2, "시간 예측 계획", "Time-series plan"),
            link(source("MOTOR_TIME.md"), "신호 처리 방법", "Signal processing"),
        ),
    )

    def gain_row(k, name):
        comp = v2["paired"].get(k)
        return [
            name,
            num(v2["rmse"][k][1], 4),
            num(v2["r"][k][1], 3) if v2["r"][k] else "—",
            num(comp["difference"][1], 6) if comp else "—",
            f"{comp['improved']} / 10" if comp else "—",
        ]

    sens = temporal["withoutMotionRegressors"][1]["paired"]["fixed"]
    page(
        t("04 · 예측 오차", "04 · Prediction error"),
        h("예측 오차가 줄어든 사람은 절반이었다", "Half the participants gained over a fixed response"),
        p(
            "검사할 한 명을 두 방문 모두 빼고 9명의 첫 방문으로만 네 영역을 맞췄다. 두 번째 방문에서 각 개인의 균제곱근오차(RMSE)를 계산했다. 모델 간 비교는 같은 사람 안에서 먼저 뺀 다음 10명의 중앙값을 구했다.",
            "We omitted one person from both visits and fitted the four regions on nine first visits. We computed root mean squared error (RMSE) per person at visit 2. To compare models, we subtracted errors within person and took the median of ten differences.",
        ),
        table(
            t(("입력", "RMSE", "상관 r", "학습 이득", "개선"), ("Inputs", "RMSE", "r", "Gain", "Improved")),
            [gain_row(k, name) for k, name in zip(TIME, models)],
            t(
                "표 4. 두 번째 방문의 중앙값. 이득 = 비교 모델 오차 − 학습 필터 오차(pp)",
                "Table 4. Visit 2 medians. Gain = comparator RMSE − learned RMSE (pp)",
            ),
        ),
        figure(
            t(
                "그림 4. 선은 사분위 범위, 사각형은 중앙값이다. 오른쪽은 고정 반응 대비 개선량이다. 첫 방문에서 양수였던 중앙값이 두 번째 방문에서는 음수다.",
                "Figure 4. Lines give interquartile ranges and squares the medians. Right panel shows gains over the fixed response for visits 1 and 2. The median changed sign.",
            ),
            [rms(t, model), paired(t, model)],
        ),
        p(
            "영점은 모든 시점에서 0을 예측한다. 현재 지시와 고정 반응은 세 동작을 각각 그대로 또는 이중 감마 함수와 합성곱한 뒤 최소제곱으로 맞췄다. 고정 함수는 단위 척도에서 모양 6의 감마 밀도에서 모양 16의 1/6을 뺀 뒤 0~32.5초 표본 합을 1로 맞췄다.",
            "Zero predicts zero throughout. We used least squares for current cues and for three indicators convolved with a fixed response. We sampled unit-scale gamma densities of shape 6 minus one sixth of shape 16 from 0 to 32.5 s, normalising to unit sum.",
        ),
        p(
            "학습 필터는 현재부터 22.5초 전까지 세 동작의 계수 30개를 학습한다. 잔차 제곱합에 계수 제곱합의 10배를 더해 최소화했다. 절편은 규제하지 않았다. 학습 시점별 가중치는 동일했다.",
            "The learned filter has 30 coefficients for three cues from now to 22.5 s ago. We minimised the sum of squared errors plus ten times the sum of squared coefficients, leaving the intercept unpenalised. Each training frame had equal weight.",
        ),
        note(
            f"오차 중앙값의 차이와 개인별 차이의 중앙값은 다를 수 있다. 여섯 움직임 변수를 빼고 다시 분석하면 고정 반응 대비 이득은 {num(sens['difference'][1], 6)} pp, 개선된 사람은 {sens['improved']}명이다. 일관된 우위는 확인하지 못했다.",
            f"The difference of medians can disagree with the median difference. Without six motion regressors the gain over fixed was {num(sens['difference'][1], 6)} pp with {sens['improved']} improvements. We found no consistent advantage.",
        ),
        actions(
            link(source("motor_time_results.json"), "방문별 수치", "Per-visit results"),
            link(demos + "/time/study", "화면에서 비교", "Compare on screen"),
        ),
    )

    _, support, sim, base, distinct = edited(model)
    seq = t(
        "손가락 15초 → 휴식 10초 → 발 15초 → 입술 5초", "Fingers 15 s → rest 10 s → foot 15 s → lips 5 s"
    )
    page(
        t("05 · 모의 편집", "05 · Simulated edits"),
        h("새 지시는 어디서부터 낯선가", "When does the model encounter a new cue history?"),
        p(
            "필터는 직전 지시에 따라 같은 휴식에도 서로 다른 값을 예측한다. 이를 살펴보기 위해 분석 후 예시를 정했다. 첫 지시는 0초에 시작한다. 45초 뒤부터 계속 쉬는 것으로 입력했다.",
            "A filter can predict different values during rest depending on earlier cues. We chose an example after the analysis to illustrate this. The first cue starts at 0 s. All inputs from 45 s onwards indicate rest.",
        ),
        '<div class="formula"><b>' + seq + "</b></div>",
        figure(
            t(
                "그림 5. 같은 학습 필터로 계산한 편집 결과(주황 선)와 계속 쉬는 조건(녹색 점선). 엷은 주황색 배경은 현재와 과거 9단계의 지시가 학습에 한 번도 없던 구간이다.",
                "Figure 5. The same learned filter evaluated on the edit (orange) and on continuous rest (dashed green). Shading marks unseen sequences of current and nine preceding cues.",
            ),
            [
                curve(t("지시 중", "During cues"), model, pred, end=45, custom=True),
                curve(t("마지막 지시 이후", "After last cue"), model, pred, start=45, end=90, custom=True),
            ],
            zip(COLORS, q),
        ),
        table(
            t(
                ("시각", "일치 수", "예측", "계속 휴식", "차이"),
                ("Time", "Matches", "Edit", "All rest", "Difference"),
            ),
            [
                [f"{num(i * 2.5, 1)} s", support[i], num(sim[i], 3), num(base, 3), num(sim[i] - base, 3)]
                for i in [8, 10, 15, 18, 27]
            ],
            t(
                "표 5. 첫 방문의 일치 시점 수와 모의 신호 차이(pp)",
                "Table 5. Matching first-visit frames and model contrasts (pp)",
            ),
        ),
        p(
            f"1,771개의 학습 시점에 서로 다른 입력은 {distinct}개였다. 시점 0보다 앞은 휴식으로 처리했다. 같은 사람의 반복도 센다. 계속 휴식인 이력은 처음 고정 중 {support[-1]}회 나타났다. 이 조건의 값은 절편과 같아 0이 아닐 수 있다.",
            f"The 1,771 training frames contained {distinct} distinct inputs. Pre-scan inputs are rest. Repeats within person count. Rest-only histories occurred {support[-1]} times during initial fixation. Their predicted value equals the fitted intercept, which can be nonzero.",
        ),
        note(
            "처음 보는 이력은 25~37.5초와 40~67.5초에 걸친다. 각 구간 끝은 제외한다. 지시가 끝난 뒤에도 남는다. 일치 수는 신뢰도나 실제 참여자 수를 주지 않는다. 이 순서로 측정한 관측값은 없다.",
            "Unseen histories span [25, 37.5) and [40, 67.5) s, extending beyond the final movement. Counts measure input repetition only. They cannot establish reliability or count unique participants. No measurements exist for this edit.",
        ),
        actions(link(demos + "/time/edit", "지시 편집과 계수 저장", "Edit cues and save weights")),
    )
    page(
        t("06 · 해석과 재현", "06 · Interpretation and reproduction"),
        h("동작의 종류와 시간을 분리해야 한다", "Movement and timing need to be separated"),
        p(
            "동작마다 다른 위치의 평균 반응은 사람과 실험이 달라도 구분에 도움이 되었다. 여기서 분류한 것은 이미 여러 차례의 동작을 합친 통계 지도다. 단일 시점에서 의도를 읽거나 실제 움직임을 재구성할 수 있다는 결론으로 확장할 수 없다.",
            "Spatial averages helped distinguish tasks across people and experiments. Each classified map already pools repeated actions. The results cannot establish single-frame intent decoding or reconstruction of actual movements.",
        ),
        p(
            "두 번째 연구에서는 모든 사람이 같은 순서로 지시를 받았다. 동작과 실험 시각이 함께 바뀌며, 머리 움직임과 반응 지연도 분리하기 어렵다. 표본이 작고, 같은 10명의 자료가 공간 검증과 시간 분석에 모두 들어간다. 결과는 기술 통계로 제시했다.",
            "In the second dataset all people followed the same order. Movement and time in the sequence vary together. Head motion and response delay may contribute. The sample is small and the two analyses reuse the same ten people. Results are descriptive.",
        ),
        note(
            "다음 검증에서는 동작 순서가 달라지는 별도 자료로 고정한 필터를 먼저 시험한다. 재학습하는 경우 검사 대상과 같은 사람이나 같은 순서의 촬영은 모두 뺀다. 실제 움직임의 시작과 강도에 대한 별도 측정도 필요하다.",
            "A next test can carry the frozen filters into a dataset with varied orders. For refitting, exclude scans sharing either the test person or the test order. Actual onset and effort would require separate movement measurements.",
        ),
        h("자료와 분석 기록", "Data and analysis record"),
        p(
            "IBC 전체 지도를 살펴본 후 내부 검증 계획을 정했다. 외부 비교와 시간 예측은 앞 단계 결과를 본 뒤 각 분석 전에 정했다. 세 계획은 공개 저장소의 기록이다. 독립적인 사전 등록은 하지 않았다.",
            "Internal decisions followed inspection of the full IBC map. Each subsequent plan followed the earlier results and preceded its own analysis. These are dated repository decisions without independent preregistration.",
        ),
        '<p class="sources">'
        + link("https://doi.org/10.1038/sdata.2018.105", "Pinho 등 (2018)", "Pinho et al. (2018)")
        + " · "
        + link("https://neurovault.org/collections/2138/", "IBC 공개 지도 60장", "60 public IBC maps")
        + " · NeuroVault 2138 (CC0)</p>",
        '<p class="sources">'
        + link(
            "https://doi.org/10.1186/2047-217X-2-6", "Gorgolewski 등 (2013)", "Gorgolewski et al. (2013)"
        )
        + " · OpenNeuro ds000114 · "
        + link(
            "https://doi.org/10.18112/openneuro.ds000114.v1.0.1", "시계열 원본 1.0.1", "Series source 1.0.1"
        )
        + " · "
        + link(
            "https://doi.org/10.18112/openneuro.ds000114.v1.0.2", "공간 지도 원본 1.0.2", "Map source 1.0.2"
        )
        + t(". 두 판의 지시 파일은 바이트까지 같다.", ". Event files are byte-identical.")
        + "</p>",
        '<p class="sources">'
        + link("https://doi.org/10.1038/s41592-018-0235-4", "Esteban 등", "Esteban et al.")
        + " · fMRIPrep 21.0.2 · "
        + link(source("FMRIPREP.md"), "전처리 방법 부록", "Preprocessing supplement")
        + " · "
        + link(source("MOTOR.md"), "FitLins 처리와 좌표", "FitLins and coordinates")
        + "</p>",
        h("다시 계산하기", "Recalculation"),
        p(
            "원본의 해시와 격자를 확인하고 필터를 다시 계산할 수 있다. 별도 NiBabel·SciPy 구현에서도 두 방문과 두 보정 조건의 오차 및 짝 차이 사분위수가 공개 수치와 0.00000051 pp 이내로 일치했다.",
            "Use the file manifests to verify hashes and grids and recompute the filters. A separate NiBabel and SciPy implementation matched released error and paired quartiles for both visits and both adjustments within 0.00000051 pp.",
        ),
        actions(
            link(source("motor_time.py"), "기본 분석", "Main analysis"),
            link(source("motor_time_replication.py"), "독립 구현", "Second implementation"),
            link(source("motor_time.tsv"), "파일과 해시", "Files and hashes"),
            link("./", "연구 목록", "Research index"),
        ),
    )
    return f'<article lang="{lang}">' + "\n".join(pages) + "</article>"


CSS = """
.plots{align-items:start}
.key{display:flex;gap:.4rem 1.2rem;justify-content:center;flex-wrap:wrap;margin:.4rem 0;font-size:.94rem;font-weight:600}
.key span:before{content:"";display:inline-block;background:currentColor;width:.6rem;height:.6rem;margin-right:.35rem;border-radius:2px}
figure{margin:1rem 0}
section .actions{margin:.85rem 0;flex-wrap:wrap}
td,th{padding:.42rem .36rem}
th{overflow-wrap:anywhere}
section:last-child .sources{margin:.48rem 0}
@media screen and (max-width:720px){
 section{padding:22px 14px}
 .plots{grid-template-columns:auto;max-width:460px;margin-inline:auto;gap:.8rem}
 table{font-size:clamp(.72rem,2.75vw,.89rem)}
 tbody :is(td,th),thead th{padding:.36rem .17rem}
 section:is(:nth-child(2),:nth-child(3)) table{display:block;overflow-x:auto;max-width:100%;font-size:.83rem}
 .key{gap:5px 10px;font-size:.82rem}
 .actions{overflow-wrap:anywhere}
}
@media print{
 .plots{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
 section h2:first-of-type{margin-top:1.05rem}
 figure{margin:.72rem 0}
 .key{font-size:.86rem}
 td,th{padding:.29rem .35rem}
 table{margin-top:.72rem}
 section .actions{gap:3px 9px;margin:.68rem 0}
 section:last-child .sources{font-size:10pt;margin-bottom:.5rem}
}
"""


def render():
    data = load()
    return (
        head(TITLE).replace("</style>", CSS + "</style>")
        + "\n".join(edition(data, k) for k in ("ko", "en"))
        + "\n</body></html>\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    value = render()
    if parser.parse_args().write:
        PAGE.write_text(value, encoding="utf8")
    elif PAGE.read_text(encoding="utf8") != value:
        raise SystemExit(f"Update {PAGE.name}")
