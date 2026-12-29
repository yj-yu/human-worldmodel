"""Aggregate-only bilingual report on motor timing and hand laterality.

Rebuild with python -m tools.evidence.motor_sequence_paper --write.
"""

from __future__ import annotations

import argparse
import base64
import json
from html import escape
import zlib

import numpy as np

from .motor_paper import (
    ASSETS,
    ATLAS,
    ROOT,
    REPO,
    INK,
    BLUE,
    MUTED,
    GRID,
    RUST,
    TEAL,
    PLUM,
    LABELS,
    CSS,
    line,
    text,
    rect,
    svg,
    figure,
)
from .study_layout import head, num, table

TITLE = "좌우 동작과 뇌 신호 · Hand laterality under new cue schedules"
PAGE = ROOT / "docs/research/sequence.html"
RELEASE = "34891759577816d0755159691f0c4bc64ccf1793"
COLORS = (TEAL, BLUE, RUST, "#a52b49", PLUM)


def load():
    raw = (ASSETS / "hwm_motor_sequence_data.js").read_text(encoding="utf8")
    data = json.loads(raw.split("Object.freeze(", 1)[1].removesuffix(");\n"))
    for key, name in (("shape", "motor_shape"), ("summary", "motor_sequence")):
        if data[key] != json.loads((ATLAS / (name + "_results.json")).read_text(encoding="utf8")):
            raise ValueError("Report differs from browser data")
    return data


def unpack(data, i):
    raw = zlib.decompress(base64.b64decode(data["schedules"][i]["signals"], validate=True))
    values = np.frombuffer(raw, dtype="<i2").reshape(104, data["columns"])
    mask = values[:, 0] >= data["minimum"]
    out = values[:, 1:].astype(float) / data["scale"]
    out[~mask] = np.nan
    return out


def blocks(y, order, h=12):
    out = rect(43, y, 624, h, "#edf2f4")
    for a, b, k in order["blocks"]:
        out += rect(43 + a * 6, y, 6 * b - 1, h, COLORS[k - 1], 1)
    return out


def axis(y):
    body = ""
    for n in range(0, 104, 13):
        body += text(43 + 6 * n, y, num(n * 2.2, 1) + " s", MUTED, 11, "start")
    return body


def series(data, title):
    # The first order was selected on coverage and cue timing alone.
    a = unpack(data, 0)
    if not np.isfinite(a).all():
        raise ValueError("Missing sample in the first schedule")
    low, high = a[:, 8], a[:, 11]
    scale = max(2, np.ceil(2 * max(abs(low.min()), abs(high.max()))) / 2)

    def y(v):
        return 120 - 78 * v / scale

    def coords(v, reverse=False):
        order = range(103, -1, -1) if reverse else range(104)
        return " ".join(f"{43 + 6 * j},{y(v[j]):.2f}" for j in order)

    out = blocks(9, data["schedules"][0]) + axis(221)
    for tick in [-scale, -scale / 2, 0, scale / 2, scale]:
        out += line(43, y(tick), 667, y(tick), GRID if tick else "#829eac", 0.9)
        out += text(34, y(tick) + 4, num(tick, 2), MUTED, 11, "end")
    out += text(25, 17, "pp", MUTED)
    out += f'<polygon fill="#d5eeea" opacity="0.7" points="{coords(low)} {coords(high, True)}"/>'
    for column, color, dash in ((5, TEAL, "none"), (18, RUST, "6 3")):
        out += f'<polyline fill="none" stroke="{color}" stroke-width="2.25" stroke-dasharray="{dash}" points="{coords(a[:, column])}"/>'
    xpos = 43 + 8 * 6
    out += line(xpos, 22, xpos, 201, MUTED, 0.8)
    out += text(xpos + 5, 36, "17.6 s", INK, 11, "start")
    for col, color in [(5, TEAL), (18, RUST)]:
        out += f'<circle cx="{xpos}" cy="{y(a[8, col]):.2f}" r="3.2" fill="{color}" stroke="white"/>'
    return svg(title, 682, 231, out)


def orders(data, title):
    out = ""
    for i, order in enumerate(data["schedules"]):
        y = 7 + 12 * i
        out += text(32, y + 8, f"{i + 1:02d}", MUTED, 10, "end") + blocks(y, order, 9)
        out += text(678, y + 8, order["people"], INK, 10, "start")
    return svg(title, 699, 272, out + axis(262))


def sign(v, d=4):
    return ("+" if v > 0 else "") + num(v, d)


def paired(items, title, L=-0.025, H=0.080):
    def pos(v):
        return 186 + (v - L) / (H - L) * 335

    size = 34 * len(items) + 36
    out = ""
    for i in range(-2, 9, 2):
        x = pos(i / 100)
        out += line(x, 0, x, size - 25, GRID if i else INK, 1.05)
        out += text(x, size - 7, sign(i / 100, 2), MUTED, 11)
    for i, (label, record) in enumerate(items):
        y = 16 + 34 * i
        a, b, c = record["quartiles"]
        if a < L or c > H:
            raise ValueError("Interval outside axis")
        color = TEAL if b > 0 else RUST
        out += text(4, y + 4, label, INK, 13, "start", 550) + line(pos(a), y, pos(c), y, color, 3)
        for v in [a, c]:
            out += line(pos(v), y - 5, pos(v), y + 5, color, 1.3)
        out += f'<circle cx="{pos(b):.2f}" cy="{y}" r="5.2" stroke="white" fill="{color}"/>'
        out += text(606, y + 5, sign(b, 4), color, 14, "end", 650)
        out += text(676, y + 5, str(record["improved"]) + " / " + str(record["people"]), MUTED, 13, "end")
    return svg(title, 684, size, out)


def impulses(data, title):
    training = data["training"]
    weights = np.array(training["weights"]["learned"])[1:].reshape(12, 5, 4)
    # Contrast two outputs while keeping the left and right input
    # channels separate. Subtracting a rest trial cancels the intercept.
    curves = weights[:, :, 0] - weights[:, :, 1]
    out = ""

    def x(i):
        return 48 + 53 * i

    span = max(0.05, max(abs(curves[:, 0]).max(), abs(curves[:, 1]).max()))
    top = np.ceil(20 * span) / 20

    def yy(v):
        return 92 - 65 * v / top

    for tick in [-top, 0, top]:
        out += line(x(0), yy(tick), x(11), yy(tick), GRID if tick else MUTED)
        out += text(41, yy(tick) + 4, num(tick, 2), MUTED, 11, "end")
    for i in range(12):
        out += text(x(i), 181, num(2.2 * i, 1) + "s", MUTED, 11)
    for k, color in enumerate((TEAL, BLUE)):
        coords = " ".join(f"{x(j)},{yy(v):.2f}" for j, v in enumerate(curves[:, k]))
        out += f'<polyline fill="none" points="{coords}" stroke="{color}" stroke-width="2.3"/>'
        for j, v in enumerate(curves[:, k]):
            out += f'<circle cx="{x(j)}" cy="{yy(v):.2f}" r="3.3" fill="{color}"/>'
    return svg(title, 666, 192, text(21, 11, "pp", MUTED, 11) + out)


def edition(data, lang):
    summary = data["summary"]
    frozen = summary["frozen"]
    before = frozen["main"]
    refit = summary["refit"]
    hand = refit["leftRightHand"]
    shape = data["shape"]
    a = unpack(data, 0)

    def t(ko, en):
        return ko if lang == "ko" else en

    def p(ko, en, style=""):
        return f'<p class="{style}">' + t(ko, en) + "</p>"

    def h(ko, en, n=2):
        return f"<h{n}>" + t(ko, en) + f"</h{n}>"

    def link(url, ko, en):
        return '<a href="' + escape(url, quote=True) + '">' + t(ko, en) + "</a>"

    def source(file):
        return REPO + RELEASE + "/tools/atlas/" + file

    def action(*items):
        return '<div class="actions">' + "".join(items) + "</div>"

    def note(ko, en):
        return '<div class="note">' + p(ko, en) + "</div>"

    pages = []

    def page(mark, *items):
        pages.append(
            '<section><div class="folio"><span>HWM / 42 · MSC</span><span>'
            + mark
            + "</span></div>"
            + "\n".join(items)
            + f"<footer><span>Human World Model · {t('연구 초안', 'Research draft')}</span><span>{len(pages) + 1} / 7</span></footer></section>"
        )

    def gain(record, key="fixed"):
        return record["paired"][key]

    legend = list(zip(COLORS, LABELS[int(lang == "en")], strict=True))
    hi = sign(gain(hand)["quartiles"][1], 3)
    one, two = sign(a[8, 5], 3), sign(a[8, 18], 3)
    page(
        t("질문과 결과", "Question and findings"),
        h(
            "어느 손을 움직이라는 지시가 뇌 신호 예측에 얼마나 중요할까?",
            "How much does hand side matter for predicting motor BOLD?",
            1,
        ),
        p(
            "지시 순서와 사람이 모두 바뀌어도, 어느 손을 쓰라는 지시였는지 알면 두 손의 운동 영역 사이에서 나타나는 신호 차이를 더 잘 예측할 수 있었다. 다른 연구에서 그대로 가져온 필터가 손과 발의 차이까지 더 잘 예측한다는 근거는 약했다.",
            "Knowing which hand was cued helped predict the signal difference between two hand regions in new people performing new schedules. A filter transferred from a different study showed little advantage for the contrast between hands and feet.",
            "lead",
        ),
        figure(
            t(
                "그림 1. 첫 시간표에서 왼손 과제 영역과 오른손 과제 영역의 신호 차이. 위쪽 띠는 지시 순서다. 음영은 사람 간 관측의 중간 50%다. 각 선은 같은 시점에 기여한 사람들의 중앙값이다.",
                "Figure 1. Left minus right hand-region signal on schedule 01. The top strip shows cues. Shading spans the middle 50% of individual observations. Lines are medians across people who contributed at each time.",
            ),
            [
                series(
                    data,
                    t(
                        "시간표 01의 관측과 학습 예측",
                        "Observed and held-out learned traces for schedule 01",
                    ),
                )
            ],
            [(TEAL, t("관측", "Observed")), (RUST, t("검사 예측", "Held-out")), *legend],
        ),
        p(
            f"17.6초에서 관측은 {one}%p, 예측은 {two}%p였다. 여기서 BOLD는 혈액 산소화에 민감한 기능 MRI 신호다. 한 시점에서 두 선의 간격만으로 전체 성능을 평가할 수 없다.",
            f"At 17.6 s the observed contrast was {one} percentage points (pp) and the prediction was {two} pp. BOLD is an MRI signal sensitive to blood oxygenation. A single gap between these two curves cannot estimate performance.",
        ),
        note(
            f"10명의 199개 촬영에서 검사할 사람과 시간표를 학습에서 제외했다. 좌우 손 차이의 오차 감소는 고정 반응 대비 중앙값 {hi}%p였다. 10명 모두에서 오차가 줄었다. 이 결과는 사전에 명시한 부차적 비교다.",
            f"We withheld the test person and schedule across 199 scans of ten people. For the hand difference the median gain over a fixed response was {hi} pp. All ten improved. This was a prespecified secondary comparison.",
        ),
        h("두 가지 다른 질문", "Two separate questions"),
        p(
            "기존 계수를 옮길 수 있는지는 다른 연구에서 동결한 예측기로 평가했다. 새로운 지시 순서를 배울 수 있는지는 이번 연구의 다른 사람과 시간표로 새로 학습해 평가했다. 이 두 질문을 구분하면 적용할 수 있는 범위가 보인다.",
            "For transfer we asked whether fixed coefficients from an earlier study would work here. For sequence learning we asked whether new fits using other people and schedules in this study could handle novel combinations. These tests support different uses.",
        ),
        action(
            link("../#world/brain/motor/sequence", "동작과 뇌를 함께 보기", "Explore motion and BOLD"),
            link("../#world/brain/motor/sequence/study", "검증 결과", "Validation"),
            link("./motor.html", "선행 연구", "Earlier study"),
        ),
    )
    page(
        t("자료와 측정", "Data and measurement"),
        h("열 명의 반복 촬영에서 무엇을 측정했나", "What was measured in repeated scans of ten people?", 1),
        p(
            "Midnight Scan Club의 운동 과제는 2.2초마다 104번 촬영한다. 각 15.4초 구간은 지시 2.2초와 1.1초 간격의 예정 동작 12번으로 구성된다. 한 촬영에는 구간이 10개 있다. 지시를 실제 동작의 기록으로 해석할 수 없다.",
            "Each Midnight Scan Club motor run has 104 acquisitions at 2.2 s intervals. Ten 15.4 s blocks each include a 2.2 s cue and twelve scheduled movements paced every 1.1 s. The timing records instructions. It cannot establish how each movement was performed.",
        ),
        figure(
            t(
                "그림 2. 실험에서 볼 수 있는 시간표 20개. 왼쪽은 번호, 오른쪽은 사람 수다. 옅은 회색은 휴식이다. 참여자 수와 지시만으로 정렬했다.",
                "Figure 2. The 20 schedules available in the explorer. Numbers at left index schedules and numbers at right count people. Light grey denotes rest. Sorting uses coverage and instructions alone.",
            ),
            [orders(data, t("참여자가 다섯 명 이상인 시간표", "Schedules with at least five people"))],
            legend,
        ),
        h("공통 위치에서 신호를 비교했다", "Signals were sampled at common locations"),
        p(
            "독립 자료 IBC에서 과제별로 정한 왼손 310개, 오른손 308개, 왼발 414개, 오른발 214개 위치를 사용했다. 각 명칭은 과제 쪽을 가리킨다. 표준 공간에서 삼선형 보간에 필요한 모든 점이 촬영 영역 안에 있는 위치만 평균했다.",
            "Independent IBC maps defined 310 left-hand, 308 right-hand, 414 left-foot and 214 right-foot sites. Side names refer to tasks. We averaged only sites for which all positive trilinear interpolation weights fell within the run mask in standard space.",
        ),
        p(
            "200개 촬영 중 1개는 세 영역에서 유효한 점이 없었다. 남은 촬영에는 31개 시간표가 있었다. 20,696개 시점 중 초기 불안정 시점과 프레임 간 변위가 0.5 mm를 넘은 시점을 제외해 20,275개를 사용했다. 누락 구간의 시간축을 유지했다.",
            "One of 200 runs had no valid sites in three regions. The other runs used 31 schedules. After excluding non-steady-state frames and finite framewise displacement above 0.5 mm, we kept 20,275 of 20,696 frames. Gaps retained their original clock positions.",
        ),
        h("한 사람이 반복한 측정의 처리", "How repeats enter the analysis"),
        p(
            "그림 1에서는 한 사람의 같은 시간표에서 같은 시점에 남은 측정을 먼저 평균했다. 각 사람의 좌우 차이를 구한 뒤 사람 간 중앙값을 냈다. 5명 기준을 적용해 시간표 20개의 2,080개 시점 중 3개는 비웠다. 모형 평가에는 화면 공개 기준과 무관하게 유효한 모든 촬영을 썼다.",
            "For Figure 1 we averaged available repeats within each person at each time and took the median of person-specific contrasts. Three of the 2,080 display points across 20 schedules were blank under the five-person rule. Scoring used eligible scans regardless of display thresholds.",
        ),
    )

    def summaries(record, labels):
        rows = []
        for key, label in labels:
            v = record["rmse"][key]
            r = record["r"][key]["quartiles"]
            rows.append(
                (label, num(v[1], 4), num(v[0], 3) + " – " + num(v[2], 3), num(r[1], 3) if r else "—")
            )
        return table(
            [t("모델", "Model"), "RMSE", t("중간 50%", "Middle 50%"), "r"],
            rows,
            t(
                "사람별 오차의 중앙값과 사분위 범위 (pp), 상관계수 중앙값",
                "Median and quartiles of person-level error (pp) and median correlation",
            ),
        )

    base = [("current", t("현재 지시", "Current cue")), ("clock", t("시계만", "Clock only"))]
    fits = [("fixed", t("고정 반응", "Fixed response")), ("learned", t("학습 필터", "Learned filter"))]
    page(
        t("주 분석 · 다른 연구에 적용", "Primary · transfer"),
        h("이전 실험의 필터를 그대로 옮겼다", "The earlier filters faced a new task without refitting", 1),
        p(
            "먼저 ds000114의 첫 방문에서 맞춘 계수를 동결했다. 목표는 두 손 영역의 평균 신호에서 두 발 영역의 평균 신호를 뺀 값이다. 좌우를 합쳐 손과 발을 표시하고 기존 2.5초 간격 필터의 각 지연 시각에서 실제 지시를 찾았다.",
            "We froze coefficients from the first visit of ds000114. The target was the average hand-region signal minus the average foot-region signal. After pooling sides, we queried the actual instruction at each lag of the original 2.5 s filters.",
        ),
        p(
            "이전 실험의 입술과 새 실험의 혀는 다른 과제다. 혀 지시부터 구간 종료 후 35초까지를 제외했다. 열 명의 11,876개 시점이 남았다. 시간만 쓰는 대조군은 이전 반복 순서를 그대로 재생했다. 또 다른 대조군에서는 손과 발 지시만 바꿨다.",
            "The earlier task cued lips and the new one cued the tongue. We excluded each tongue cue through 35 s after the block, leaving 11,876 frames across ten people. The clock control replayed the earlier periodic schedule. A separate control exchanged hand and foot labels while preserving timing.",
        ),
        summaries(
            before,
            [("zero", t("영점", "Zero")), *base, ("swapped", t("손·발 교환", "Labels exchanged")), *fits],
        ),
        h("사람 안에서 먼저 비교해야 한다", "The order of subtraction matters"),
        p(
            "고정 반응의 중앙 오차는 0.7017, 학습 필터는 0.6999 pp였다. 개인마다 고정 반응 오차에서 학습 필터 오차를 뺀 다음 중앙값을 구하면 −0.0038 pp였다. 4명에서 줄고 6명에서 늘었다.",
            "The fixed and learned models had median errors of 0.7017 and 0.6999 pp. Taking fixed minus learned within each person before finding the median gave −0.0038 pp. Four people improved and six worsened.",
        ),
        note(
            "사람마다 두 모델에서 오차 순위가 달라진다. 두 중앙값의 차이보다 짝지은 차이의 중앙값이 사전에 정한 질문에 맞는다. 영점 예측은 분산이 없어 상관계수를 정의할 수 없다.",
            "Error rankings can change across models. The prespecified question concerns the median paired change. The difference of column medians answers a different question. Correlation is undefined for a constant zero prediction.",
        ),
        h("실제 지시가 도움이 됐나", "Did the real instructions help?"),
        p(
            "열 명 모두에서 학습 필터는 현재 지시만 쓰거나 예전 시간표를 반복하는 경우보다 오차가 작았다. 손과 발만 바꾸면 오차가 중앙값 0.2781 pp 늘었다. 이는 지시 종류와 과거 입력을 반영하는 것이 유용하다는 근거다. 지연 반응을 어떻게 모형화하는 것이 좋은지는 별개의 문제다.",
            "The learned filter beat current cues alone and the replayed clock in all ten people. Swapping hand and foot labels raised error by a median of 0.2781 pp. This supports using instruction identity and history. Which response shape best captures the delay remains a separate question.",
        ),
        p(
            "고정 반응은 감마 밀도 G(6, 1) − G(16, 1)/6을 14개 지점에서 계산했다. 학습 필터는 지시 3종마다 지연 10개를 썼다. 두 모델은 모두 이전 연구의 첫 방문으로 학습한 가중치를 그대로 사용했다.",
            "The fixed response sampled gamma densities G(6, 1) − G(16, 1)/6 at 14 lags. The learned model used ten lags for each of three cue channels. Both kept the weights learned from first visits in the earlier study.",
        ),
    )
    tests = [
        (t("주 분석", "Primary"), before),
        (t("기존 지시 이력", "Known histories"), frozen["support"]["inside"]),
        (t("처음 보는 이력", "New histories"), frozen["support"]["outside"]),
        (t("예정 동작 시작", "Movement onset"), frozen["motionOnset"]),
        (t("균형 촬영만", "Balanced runs"), frozen["balanced"]),
        (t("움직임 보정 제외", "No motion terms"), frozen["withoutMotionRegressors"]),
    ]
    caption = t("사람별 고정 반응 대비 학습 필터의 오차 감소", "Person-level gain over a fixed response")

    def gain_plot(records, desc):
        return figure(desc, [paired(records, caption)])

    page(
        t("이력과 시간 기준", "History and timing"),
        h("지시를 기준으로 할까, 예정된 첫 동작을 기준으로 할까?", "When does a movement block begin?", 1),
        p(
            "주 분석은 지시가 나온 시각을 사용했다. 감도 분석은 같은 평가 시점에서 각 구간의 시작만 2.2초 늦춰 예정 동작과 맞췄다. 구간 종료 시각은 그대로 두었다.",
            "The primary analysis starts at cue onset. A sensitivity check delayed the input by 2.2 s until the first scheduled movement, keeping the same block offsets and evaluation frames.",
        ),
        gain_plot(
            [(label, gain(record)) for label, record in tests],
            t(
                "그림 3. 고정 반응 오차에서 학습 필터 오차를 뺀 값 (pp). 점은 짝지은 차이의 중앙값이고 선은 사분위 범위다. 오른쪽은 중앙값과 오차가 줄어든 사람 수다.",
                "Figure 3. Fixed minus learned error (pp). Dots show median paired gain, bars show quartiles. At right are median gain and the number of people with lower learned error.",
            ),
        ),
        h("절반이 넘는 시점에서 이전 이력과 달랐다", "More than half the histories were new"),
        p(
            "이전 학습 자료에는 현재부터 22.5초 전까지의 지시 10개를 순서대로 나열한 이력이 40종 있었다. 새 자료에서는 6,548개 시점(55.1%)이 한 번도 관측되지 않은 조합이었다. 이 구간에서 학습 필터의 오차가 줄어든 사람은 4명이었다.",
            "The earlier training set contained 40 distinct ten-step histories from the current cue back to 22.5 s. In the new data 6,548 frames (55.1%) had unseen histories. Four people showed lower learned error on those frames.",
        ),
        note(
            "입력 시각이나 움직임 보정을 바꾸면 오차 차이의 방향이 바뀐다. 다른 실험으로 가져온 학습 필터의 우위를 뒷받침할 일관된 결과는 얻지 못했다.",
            "Changing timing or motion adjustment reversed the direction of the paired difference. The data give little consistent support for a transferable advantage of the learned filter.",
        ),
        h("같은 길이의 이력과 같은 실험은 다르다", "What an exact history can establish"),
        p(
            "이전 이력과 일치한 5,328개 시점과 새 조합의 6,548개 시점에서 학습 필터의 오차 중앙값은 각각 0.6995, 0.6989 pp였다. 이력이 같은 경우에도 기기와 자극, 휴식 길이, 신호 보정 조건이 다를 수 있다. 이 두 집합에는 무작위 배정이 없었다.",
            "Median learned errors were 0.6995 pp in 5,328 matching frames and 0.6989 pp in 6,548 unseen ones. An exact cue match allows changes in scanner, stimulus, rest duration and signal adjustment. Assignment to these subsets was observational.",
        ),
        p(
            "균형 촬영은 각 지시가 두 번 나온 경우다. 두 예외 촬영을 빼도 짝지은 중앙 차이는 −0.0038 pp로 유지됐다. 머리 움직임은 과제와 함께 달라질 수 있다. 움직임 성분 제거가 유용한 신호도 줄일 수 있어 이 분석만으로 보정의 생리적 타당성을 고를 수 없다.",
            "A balanced run contains each cue twice. Removing the two exceptions left the median gain at −0.0038 pp. Head motion may follow the task. Motion adjustment could also remove relevant variation, so these scores cannot decide the physiological validity of either adjustment.",
        ),
    )

    labels = t(["손 − 발", "왼손 − 오른손", "왼발 − 오른발"], ["Hands − feet", "Hand side", "Foot side"])
    ends = [refit[key] for key in ["handFoot", "leftRightHand", "leftRightFoot"]]
    rows = [
        (
            label,
            num(s["rmse"]["fixed"][1], 4),
            num(s["rmse"]["learned"][1], 4),
            sign(gain(s)["quartiles"][1]),
            str(gain(s)["improved"]) + " / 10",
        )
        for label, s in zip(labels, ends, strict=True)
    ]
    page(
        t("이차 분석 · 새 학습", "Secondary · refitting"),
        h(
            "사람과 시간표를 함께 제외하면 좌우 손 차이가 두드러진다",
            "Hand side stands out on held-out people and schedules",
            1,
        ),
        p(
            "새 연구의 189개 사람·시간표 조합을 하나씩 검사했다. 같은 사람의 다른 촬영, 다른 사람의 같은 시간표를 모두 빼고 남은 169~179개 촬영으로 각 모델을 학습했다. 이번에는 혀를 별도 입력으로 포함했다. 관측 범위가 달라서 앞의 이전 모델 평가와 오차를 직접 비교할 수 없다.",
            "We held out 189 person–schedule combinations in turn. For each, removing all scans sharing either the person or the schedule left 169–179 runs for training. Tongue cues now had a separate input. This changes the evaluation set, precluding a direct ranking against the transfer results.",
        ),
        table(
            t(["목표", "고정", "학습", "감소", "개선"], ["Target", "Fixed", "Learned", "Gain", "Better"]),
            rows,
            t(
                "사람별 RMSE 중앙값, 짝지은 오차 감소 (pp), 개선 인원",
                "Median RMSE per model, median paired gain (pp) and people improved",
            ),
        ),
        p(
            "고정 모델은 두 감마 밀도의 차이를 2.2초 간격으로 16번 표본화해 합을 1로 맞췄다. 학습 모델은 다섯 지시마다 현재와 과거 11개 시점의 계수를 두고 릿지 회귀(λ = 10)를 썼다. 두 모델 모두 상수항을 따로 맞췄다.",
            "The fixed model uses 16 samples of a double gamma response, 2.2 s apart and normalised to unit sum. The learned filter uses the present and eleven preceding samples of five cue channels with ridge penalty 10. Each model has a free intercept.",
        ),
        figure(
            t(
                "그림 4. 왼손 또는 오른손 지시가 한 시점만 주어졌을 때 좌우 손 신호 차이에 더해지는 값 (pp). 전체 자료로 맞춘 편집용 필터의 계수다. 검증에는 각 분할에서 따로 맞춘 계수를 썼다.",
                "Figure 4. Contribution of an isolated single-frame cue to the hand contrast (pp). These coefficients belong to the all-data editing model. Validation used separate weights for each split.",
            ),
            [impulses(data, t("좌우 손의 지연별 계수", "Hand impulse coefficients by lag"))],
            legend[:2],
        ),
        p(
            "왼손과 오른손을 같은 입력으로 합치면 오차 중앙값은 0.7869 pp였다. 양쪽을 구분한 학습 필터는 0.4846 pp였고 사람별 상관계수 중앙값은 0.793이었다. 지시 순서가 같으면 시작 시각이 달라도 학습에서 뺀 추가 분석에서도 고정 반응 대비 10명 모두 개선됐다.",
            "Pooling the two hand inputs gave a median error of 0.7869 pp. Keeping sides separate gave 0.4846 pp and median correlation 0.793. All ten still gained over the fixed response after also excluding schedules with matching cue order but different timing.",
        ),
        p(
            "동일 시간대의 학습 자료를 평균해 만든 시계 예측의 오차는 0.7865 pp였다. 현재 지시만 쓰면 0.7476 pp였다. 각 분할에서 학습 시점마다 같은 가중치를 줬다. 검사할 때는 사람마다 남은 시점을 합쳐 평균제곱근오차를 구했다.",
            "A clock predicting the training average at each frame had an error of 0.7865 pp. Current cue alone gave 0.7476 pp. Training weighted retained frames equally. Evaluation pooled eligible squared errors per person before taking the square root.",
        ),
    )
    checks = [
        (t("고정 반응", "Fixed response"), gain(hand)),
        (t("지연·폭 조정", "Delay and width"), gain(shape["main"], "flexible")),
        (t("예정 시각·조정", "Delayed input, flexible"), gain(shape["main"], "motionFlexible")),
        (t("측정 범위 ≥50%", "Coverage ≥50%"), gain(shape["atLeastHalf"], "flexible")),
        (t("측정 범위 ≥75%", "Coverage ≥75%"), gain(shape["atLeastThreeQuarters"], "flexible")),
        (t("움직임 보정 제외", "No motion terms"), gain(shape["withoutMotionRegressors"], "flexible")),
        (t("부호 하나", "Signed hand input"), gain(shape["main"], "symmetric")),
    ]
    page(
        t("후속 탐색", "Exploratory follow-up"),
        h("더 작은 모델로도 설명할 수 있을까?", "Can a smaller model explain the hand signal?", 1),
        p(
            "앞의 결과를 확인한 뒤 좌우 손 차이에 집중했다. 고정 반응과 함께 시각을 ±0.1초, 폭을 ±10% 달리한 반응의 차이를 입력했다. 지시마다 세 계수를 최소제곱으로 맞췄다. 다른 조건에서는 네 영역 모두에 측정 범위 하한을 적용한 뒤 학습부터 다시 했다.",
            "After seeing the hand result, we fitted a more flexible response. For each cue we added two differences of normalised kernels, one with shifts of ±0.1 s and another with width changes of ±10%. Least squares fitted three slopes per cue. We also repeated training after imposing coverage thresholds in all four regions.",
        ),
        gain_plot(
            checks,
            t(
                "그림 5. 각 비교 모델의 오차에서 원래 학습 필터 오차를 뺐다 (pp). 양수면 원래 필터가 앞선다. 가운데 다섯 줄은 지연과 폭을 조정한 비교 모델을 썼다. 점과 선은 중앙값과 사분위 범위다.",
                "Figure 5. Comparator minus full learned error (pp). Positive values favour the full filter. The middle five rows use flexible comparators. Dots and bars show the median and quartiles.",
            ),
        ),
        p(
            "조정 가능한 반응보다 10명 모두에서 오차가 줄었다. 50% 기준을 적용하면 191개 촬영, 75%에서는 119개가 남았다. 75% 기준에서 중앙 감소량은 +0.0423 pp였다. 모든 촬영 위치가 같았다고 가정할 수는 없다.",
            "All ten improved over the flexible response. Requiring 50% coverage retained 191 scans and requiring 75% retained 119. The latter gain was +0.0423 pp. The actual tissue contributing to a region can still differ between scans.",
        ),
        note(
            "왼손 +1, 오른손 −1, 나머지 0으로 만든 채널 하나의 지연 계수 12개로도 원래 60개 계수보다 9명에서 오차가 작았다. 중앙 차이는 0.00152 pp에 불과하다. 이 계산만으로 양쪽 뇌의 생리적 대칭성을 판정할 수 없다.",
            "A single channel coded +1 for left, −1 for right and zero otherwise. Its twelve slopes edged out the sixty-slope filter in nine people by a median of just 0.00152 pp. This result cannot establish physiological symmetry between hemispheres.",
        ),
        h("좌우 반전에 대한 예측", "Prediction under a mirror swap"),
        p(
            "단순 모델의 입력을 u, 절편을 b라 두면 예측은 b와 과거 입력의 가중합이다. 좌우를 바꿀 때 모든 u의 부호가 바뀌므로 두 예측의 합은 매 시점 2b다. 이 제약은 자료에서 발견한 자연법칙이 아니라 모델 정의로 생긴다.",
            "Write the signed prediction as b plus a weighted sum of past and present cue values. Mirroring the cues negates every input. The two predictions must therefore sum to 2b at every time. This is a constraint imposed by the model.",
        ),
        p(
            "모든 손 지시를 없애면 단순 모델은 절편만 남긴다. 같은 지시에서도 힘, 숙련도, 우세 손, 누적 피로에 따라 반응이 달라지는지는 새로 측정해야 한다.",
            "With no hand cues this model returns its intercept. Testing differences in force, skill, handedness or fatigue during identical cues requires additional measurements.",
        ),
    )

    refs = [
        (
            "10.1016/j.neuron.2017.07.011",
            "Gordon et al. (2017). Precision Functional Mapping of Individual Human Brains. Neuron.",
        ),
        (summary["doi"], "Gordon et al. (2020). Midnight Scan Club. OpenNeuro ds000224, 1.0.3. CC0."),
        ("10.1038/sdata.2018.105", "Pinho et al. (2018). Individual Brain Charting. Scientific Data."),
        ("10.1186/2047-217X-2-6", "Gorgolewski et al. (2013). A test-retest fMRI dataset. GigaScience."),
        ("10.18112/openneuro.ds000114.v1.0.1", "Gorgolewski et al. OpenNeuro ds000114, 1.0.1."),
        ("10.1038/s41592-018-0235-4", "Esteban et al. (2019). fMRIPrep. Nature Methods."),
    ]
    page(
        t("한계와 재현", "Limits and reproduction"),
        h("다른 연구에서 확인할 가설", "A hypothesis for an independent cohort", 1),
        p(
            "좌우를 번갈아 지시한 다른 실험을 찾고 시간표와 분석 영역을 먼저 고정한다. 참가자 수를 늘리고 지시, 실제 움직임, 혈액 산소화 반응을 각각 기록한다. 개인별 부호 모델과 전체 모델의 짝지은 오차 차이를 주 결과로 정하고 두 손을 함께 쓰는 구간은 별도로 검사한다.",
            "A replication should fix schedules and regions in another dataset with alternating hands, recruit more people and measure cues, actual motion and BOLD separately. Make the paired error difference between the signed and full filters the primary endpoint. Test bimanual blocks separately.",
        ),
        h("해석의 범위", "Scope of inference"),
        p(
            "반복 촬영을 늘려도 독립적으로 참여한 사람은 열 명이다. 분할 간 학습 자료가 겹친다. 후속 비교는 같은 자료를 다시 썼다. 사분위 범위는 사람 간 분포를 요약하며 신뢰구간으로 쓸 수 없다.",
            "Independent participation remains limited to ten people despite repeated scans. Training sets overlap. Follow-up comparisons reused these data. Quartiles describe variation across people and cannot serve as confidence intervals.",
        ),
        p(
            "각 촬영의 유효 시점 평균을 분모로 하고 상수, 코사인 항과 여섯 움직임 변수를 제거했다. 전체 촬영이 필요한 사후 보정이다. 모형에 입력하는 지시는 과거와 현재로 한정된다. 이 결과로 개인의 실시간 상태, 의도나 운동 능력을 판단할 수 없다.",
            "Adjustment uses the retained run mean as denominator and removes an intercept, cosine terms and six rigid motion terms. This requires the complete run. Model inputs use only past and present cues. Individual real-time state, intention and motor ability are outside the scope of the analysis.",
        ),
        h("검증과 편집을 분리했다", "Separating evaluation from editing"),
        p(
            "편집기는 유효한 199개 촬영으로 학습한 집단 모델에 기준과 편집 지시를 각각 넣는다. 사용자가 만든 시간표에는 실측치가 없다. 별도 장갑 측정으로 만든 3D 손 자세와 도식적인 발·혀 동작은 지시를 이해하는 데 쓰는 그림이다.",
            "The editor runs both reference and edited cues through a population model trained on all 199 covered scans. No measured response is available for a new edit. Hand poses from separate glove data and schematic foot and tongue movements illustrate the cues.",
        ),
        h("공개 자료와 계산", "Public sources and computation"),
        p(
            "두 번째 구현으로 189개 학습 분할의 결과를 대조하고 사람마다 첫 촬영을 원본 파생 영상에서 다시 읽었다. 두 보정 조건에서 값의 최대 차이는 3.37 × 10⁻¹³ pp였다.",
            "A second implementation checked all 189 refits and re-extracted the first scan per person from derivative images. The largest discrepancy across two adjustments was 3.37 × 10⁻¹³ pp.",
        ),
        '<ol class="sources">'
        + "".join("<li>" + link("https://doi.org/" + doi, name, name) + "</li>" for doi, name in refs)
        + "</ol>",
        action(
            link(
                REPO + summary["plan"] + "/tools/atlas/MOTOR_SEQUENCE_PLAN.md", "사전 계획", "Initial plan"
            ),
            link(REPO + shape["plan"] + "/tools/atlas/MOTOR_SHAPE_PLAN.md", "후속 계획", "Follow-up plan"),
            link(source("MOTOR_SEQUENCE.md"), "재현 방법", "Reproduction"),
            link(source("motor_sequence_results.json"), "집계값", "Results"),
            link(source("motor_sequence_replication.py"), "독립 계산", "Second implementation"),
            link("./", "연구 목록", "Research index"),
        ),
    )
    return f'<article lang="{lang}">' + "\n".join(pages) + "</article>"


LOCAL = """
.plots{grid-template-columns:minmax(0,1fr)}
.plots svg{max-width:760px;margin:auto}
ol.sources{margin-left:0;padding-left:1.2rem}
.sources li{margin:.16rem 0;line-height:1.36}
.sources a{font-weight:450}
@media screen and (max-width:590px){
 .plots{display:block;overflow:auto;max-width:100%;scrollbar-width:thin}
 .plots svg{min-width:525px}
}
@media print{
 .plots{grid-template-columns:minmax(0,1fr)}
 .plots svg{max-height:63mm}
 section:nth-child(2) .plots svg{max-height:68mm}
 section .key{font-size:.82rem}
}
"""


def render():
    data = load()
    return (
        head(TITLE).replace("</style>", CSS + LOCAL + "</style>")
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
        raise SystemExit("Update " + PAGE.name)
