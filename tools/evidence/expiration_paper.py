"""Generate the bilingual, standalone assessment of same-exam expirations.

Run python -m tools.evidence.expiration_paper --write after checking all
three public survey waves. Rendering itself uses only aggregate results.
"""

from __future__ import annotations

import argparse
from html import escape
import json

from .motor_paper import BLUE, CSS, INK, MUTED, PLUM, REPO, ROOT, RUST, TEAL, figure, line, rect, svg, text
from .study_layout import head, num, table
from . import expiration as study
from . import expiration_audit as audit

TITLE = "첫 1초와 직전 날숨 · Predicting the rest of a forced expiration"
PAGE = ROOT / "docs/research/expiration.html"
LOCK = "65d0ea6c38dc39b818f0abec3ad1fded48c7180d"
AUDITED = "d8ef222a77fb0f4cd69537a53df41f032f0742f4"
RELEASE = "2adbcb0f5376963caa4ebcc449c1ae1831b10a94"
COLORS = dict(history=BLUE, memory=RUST, replay=PLUM, blend=MUTED, joint=TEAL)
MEASURES = ("history", "memory", "replay", "joint")


def load():
    result = json.loads(study.RESULTS.read_text(encoding="utf8"))
    after = json.loads(audit.OUTPUT.read_text(encoding="utf8"))
    if result["plan"] != after["source"] or result["sources"] != after["survey"]:
        raise ValueError("Survey releases differ")
    return result, after


def sign(v):
    return ("+" if v > 0 else "") + num(v)


def limits(row):
    return f"{sign(row['gain'])} [{sign(row['low'])}, {sign(row['high'])}]"


def poly(xs, ys, color, width=2.4, dash=""):
    pairs = " ".join(f"{x:.2f},{y:.2f}" for x, y in zip(xs, ys, strict=True))
    pattern = f' stroke-dasharray="{dash}"' if dash else ""
    return f'<polyline points="{pairs}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linejoin="round"{pattern}/>'


def curves(values, title, t):
    """Directly label the last mean errors in addition to the color key."""

    def x(a):
        return 49 + 117.4 * a

    def y(a):
        return 224 - a * 1.14

    b = text(
        49,
        14,
        t(
            "누적 추가량 절대 오차의 가중평균 (mL)",
            "Weighted mean absolute error in additional volume (mL)",
        ),
        MUTED,
        13,
        "start",
        550,
    )
    for value in range(0, 161, 40):
        b += line(x(0), y(value), x(5), y(value))
        b += text(38, y(value) + 4, value, MUTED, 13, "end")
    for i in range(6):
        b += text(x(i), 244, i, MUTED, 13)
    b += text(343, 266, t("첫 1초 이후 예측 시간 (초)", "Seconds since the one-second cutoff"), INK, 13)
    for k, dash in zip(MEASURES, ["", "8 4", "2 3", ""], strict=True):
        a = values[k]
        if len(a) != 50:
            raise ValueError("Expected 50 horizons")
        c = COLORS[k]
        b += poly(
            [x(i / 10) for i in range(1, 51)], list(map(y, a)), c, 2.8 if k == "joint" else 2.35, dash
        )
        dest = y(a[-1]) + {"joint": 8, "replay": -7}.get(k, 0)
        b += line(x(5), y(a[-1]), 649, dest, c, 1.2)
        b += text(655, dest + 4, num(a[-1]), c, 13, "start", 600)
    return svg(title, 724, 274, b)


def layout(title, t):
    """Information cutoff. The ordinal columns reflect the 100 ms bins."""
    origin, unit = 99, 9.95
    b = ""
    for j, label in enumerate([t("직전", "Earlier"), t("이번", "Current")]):
        y = 47 + j * 58
        b += text(80, y + 21, label, INK, 15, "end", 600)
        for i in range(60):
            c = BLUE if i < 10 else TEAL if j == 0 else "#e9f0f4"
            b += rect(origin + i * unit, y, unit - 1, 31, c, 1.4)
    for x1, s in [
        (149, t("열 칸", "10 bins")),
        (449, t("직전의 추가량 50개를 이미 관측", "50 earlier additional volumes already observed")),
    ]:
        b += text(x1, 29, s, INK, 13, "middle", 550)
    b += rect(266, 108, 357, 24, "#e9f0f4", 2)
    b += text(
        445,
        125,
        t("여기부터 예측해 실제 추가량과 비교", "Forecast here, then compare with the measured tail"),
        INK,
        13,
        "middle",
        550,
    )
    edge = origin + 10 * unit
    b += line(edge, 39, edge, 146, RUST, 2.4)
    for i in range(7):
        b += text(origin + 10 * i * unit, 159, f"{i} s", RUST if i == 1 else MUTED, 13)
    return svg(title, 724, 172, b)


def forest(title, main, names, t):
    """Positive paired differences favor the update. Print even the stopped row."""

    def x(v):
        return 165 + 6.1 * (v + 24)

    b = rect(165, 18, x(0) - 165, 132, "#fff4ef") + rect(x(0), 18, x(42) - x(0), 132, "#eef7f4")
    b += line(x(0), 15, x(0), 151, MUTED, 1.5)
    for i, k in enumerate(("history", "replay", "blend")):
        y = 41 + i * 44
        v = main["comparisons"][k]
        c = TEAL if v["passed"] else RUST if v["tested"] else MUTED
        b += text(149, y + 4, names[k], INK, 13, "end", 550)
        b += line(x(v["low"]), y, x(v["high"]), y, c, 2.5)
        for end in [v["low"], v["high"]]:
            b += line(x(end), y - 5, x(end), y + 5, c, 1.6)
        b += rect(x(v["gain"]) - 4, y - 4, 8, 8, c, 2)
        b += text(587, y + 5, sign(v["gain"]) + " mL", c, 13, "start", 600)
    for v in (-20, -10, 0, 10, 20, 30, 40):
        b += text(x(v), 169, v, MUTED, 12)
    b += text(x(-12), 191, t("기준이 유리", "Favors reference"), RUST, 12)
    b += text(x(21), 191, t("보정이 유리", "Favors update"), TEAL, 12)
    return svg(title, 724, 201, b)


def ladder(title, changes, t):
    """Plot trajectories for competing updates on an expanded horizontal scale."""
    rows = (
        ("replay", t("직전 재사용", "Replay")),
        ("blend", t("혼합", "Blend")),
        ("volume", t("합계 변화", "Total change")),
        ("last", t("마지막 칸 변화", "Last bin")),
        ("two", t("두 변화", "Two changes")),
        ("profile", t("열 칸의 변화", "All ten changes")),
        ("prior", t("직전 여섯 점", "Earlier landmarks")),
        ("joint", t("함께 학습", "Joint model")),
    )

    def x(v):
        return 159 + 72 * (v - 50)

    def y(i):
        return 46 + i * 24

    b = text(151, 17, t("평균 절대 오차 (mL)", "Mean absolute error (mL)"), MUTED, 13, "start")
    for k in range(50, 57):
        b += line(x(k), 29, x(k), 226)
        b += text(x(k), 244, k, MUTED)
    values = list(changes["maeML"].values())
    if not values:
        raise ValueError("No models")
    for j, (k, name) in enumerate(rows):
        z = changes["maeML"][k]
        if not 50 < z < 56:
            raise ValueError("Check plot range")
        c = COLORS.get(k, BLUE)
        b += text(144, y(j) + 4, name, INK, 13, "end", 600 if k == "joint" else 430)
        b += line(159, y(j), x(z), y(j), c, 1.4)
        b += rect(x(z) - 4, y(j) - 4, 8, 8, c, 3)
        b += text(673, y(j) + 5, num(z), c, 14, "end", 600)
    return svg(title, 724, 252, b)


def timing(title, bands, t):
    """Two horizontal plots of paired differences with simultaneous bounds."""
    b = ""
    for col, (v, caption) in enumerate(
        zip(
            (bands[1], bands[4]),
            [
                t("재사용 − 직전 오차 보정", "Replay − residual update"),
                t("혼합 − 함께 학습", "Blend − joint model"),
            ],
            strict=True,
        )
    ):
        lo, hi, step = (-40, 10, 10) if not col else (-5, 15, 5)
        if min(v["adjustedLow"]) < lo or max(v["adjustedHigh"]) > hi:
            raise ValueError("Check horizon scale")
        x0 = col * 365 + 45

        def y(val, lo=lo, hi=hi):
            return 209 - (val - lo) / (hi - lo) * 164

        b += text(x0 + 141, 22, caption + " (mL)", INK, 14, "middle", 550)
        for value in range(lo, hi + 1, step):
            b += line(x0, y(value), x0 + 285, y(value))
            b += text(x0 - 9, y(value) + 4, str(value).replace("-", "−"), MUTED, 12, "end")
        points = [x0 + 5.7 * (j + 1) for j in range(50)]

        def area(low, high, c, points=points, y=y):
            coords = (
                list(zip(points, map(y, low), strict=True))
                + list(zip(points, map(y, high), strict=True))[::-1]
            )
            ps = " ".join(f"{u:.2f},{w:.2f}" for u, w in coords)
            return f'<polygon points="{ps}" fill="{c}"/>'

        b += area(v["adjustedLow"], v["adjustedHigh"], "#dce9ef")
        b += area(v["low"], v["high"], "#9ccdc8")
        b += line(x0, y(0), x0 + 285, y(0), INK, 1.2)
        b += poly(points, [y(a) for a in v["estimate"]], TEAL, 2.4)
        for i in range(6):
            b += text(x0 + 57 * i, 230, f"{i} s", MUTED, 12)
    return svg(title, 724, 237, b)


def retention(title, after, t):
    m = after["following"]
    series_rows = [
        (t("완료된 직전 A", "Prior grade A"), m["first"]),
        (t("다음 시도 존재", "Next attempt"), m["candidates"]),
        (t("첫 1초 입력 가능", "Input available"), m["inputs"]),
        (t("끝까지 채점 가능", "Full outcome"), m["complete"]["n"]),
        (t("원 연구와 같은 쌍", "Same pair as original"), m["same"]),
    ]
    b = ""
    for i, (key, value) in enumerate(series_rows):
        y = 20 + i * 31
        b += text(168, y + 4, key, INK, 13, "end")
        b += rect(181, y - 8, 439, 16, "#eef3f6", 2)
        b += rect(181, y - 8, 439 * value / m["first"], 16, (BLUE, BLUE, TEAL, TEAL, MUTED)[i], 2)
        b += text(684, y + 5, num(value, 0), INK, 14, "end", 550)
    return svg(title, 724, 162, b)


def spans(v):
    def selected(a, b):
        return sum(1 for i in range(50) if v[a][i] > 0 or v[b][i] < 0)

    return (
        sum(g > 0 for g in v["estimate"]),
        selected("low", "high"),
        selected("adjustedLow", "adjustedHigh"),
    )


def edition(data, lang):
    d, audit_data = data
    main = d["main"]
    changes = d["changes"]
    models = main["models"]
    contrasts = main["comparisons"]
    primary = audit_data["original"]
    bands = primary["bands"]["comparisons"]
    after = audit_data["following"]
    later = after["complete"]
    groups = [d["development"], d["tuning"], main["counts"]]
    gains = changes["main"]["contrast"]
    joint_gain = gains[5]
    n = primary["n"]

    def t(ko, en):
        return ko if lang == "ko" else en

    def p(ko, en, style=""):
        return f'<p class="{style}">' + t(ko, en) + "</p>"

    def h(ko, en, n=2):
        return f"<h{n}>" + t(ko, en) + f"</h{n}>"

    def link(url, ko, en):
        return '<a href="' + escape(url, quote=True) + '">' + t(ko, en) + "</a>"

    def source(file, commit=RELEASE):
        return REPO + commit + "/tools/evidence/" + file

    def action(*items):
        return '<div class="actions">' + "".join(items) + "</div>"

    def note(ko, en):
        return '<div class="note">' + p(ko, en) + "</div>"

    pages = []

    def page(mark, *items):
        pages.append(
            '<section><div class="folio"><span>HWM / 43 · NHANES</span><span>'
            + mark
            + "</span></div>"
            + "\n".join(items)
            + f"<footer><span>Human World Model · {t('연구 초안', 'Research draft')}</span><span>{len(pages) + 1} / 8</span></footer></section>"
        )

    names = {
        "zero": t("추가량 0", "Zero tail"),
        "summary": t("요약값 네 개", "Four summaries"),
        "history": t("이번 입력", "Current history"),
        "memory": t("직전 오차 보정", "Residual update"),
        "replay": t("직전 재사용", "Replay"),
        "blend": t("혼합", "Blend"),
        "joint": t("함께 학습", "Joint model"),
        "rotated": t("다른 사람의 오차", "Other residual"),
        "volume": t("합계 변화", "Total change"),
        "last": t("마지막 칸 변화", "Last-bin change"),
        "two": t("두 변화", "Two changes"),
        "profile": t("열 칸 변화", "Ten changes"),
        "reverse": t("변화 부호 반전", "Reversed signs"),
        "prior": t("직전 여섯 점", "Earlier landmarks"),
    }
    page(
        t("요약", "SUMMARY"),
        h(
            "첫 1초와 직전 날숨으로 다음 5초를 얼마나 잘 예측할 수 있을까?",
            "How much does the previous expiration tell us about the next five seconds?",
            1,
        ),
        p(
            f"같은 검사에서 두 번 세게 숨을 내쉬었다. 두 번째 날숨의 처음 1초가 주어졌을 때 그 뒤로 얼마나 더 나올까? 미국 NHANES 2011~12년 성인 {n:,}명의 기록에서 직전 예측 오차를 반영하면 이번 기록만 쓰는 방법보다 정확해졌다. 직전의 추가량을 그대로 재사용하는 편이 더 정확했다.",
            f"Given the first second of a second forced expiration, how much more volume will follow? In {n:,} adults in NHANES 2011–12, correcting for the previous prediction error beat a forecast based on current history alone. Replaying the previous additional volume was more accurate still.",
            "lead",
        ),
        figure(
            t(
                "그림 1. 두 번째 적격 날숨에서 예측 시점마다 계산한 평균 절대 오차다. 끝 숫자는 마지막 시점의 오차다. 함께 학습한 모형은 탐색 분석이다.",
                "Figure 1. Mean absolute error at each horizon on the second eligible effort. Labels at right give errors at the final horizon. The joint model is exploratory.",
            ),
            [
                curves(
                    changes["main"]["horizons"],
                    t(
                        "다음 5초의 누적량 예측 오차",
                        "Cumulative forecast error over the next five seconds",
                    ),
                    t,
                )
            ],
            [(COLORS[k], names[k]) for k in MEASURES],
        ),
        h("오차를 줄인 기준선", "A strong reference"),
        p(
            f"50개 시점을 평균한 절대 오차는 {num(models['history']['maeML'])} mL에서 {num(models['memory']['maeML'])} mL로 줄었다. 직전 재사용은 {num(models['replay']['maeML'])} mL였다. 사전 순서에 따른 두 번째 비교에서 우월성을 보이지 못했다.",
            f"Mean absolute error across 50 horizons fell from {num(models['history']['maeML'])} to {num(models['memory']['maeML'])} mL. Replay reached {num(models['replay']['maeML'])} mL. The residual update failed the second comparison in the fixed testing order.",
        ),
        p(
            f"직전 기록과 이번 1초 사이의 변화로 나머지 곡선의 변화를 학습한 탐색 모형은 {num(changes['main']['maeML']['joint'])} mL였다. 혼합 기준보다 {num(joint_gain['gain'])} mL 작았다. 검사 품질을 미리 모를 때의 문제도 별도로 평가했다.",
            f"An exploratory model that learned the change in tail volume from the prior trace and the change in early flow reached {num(changes['main']['maeML']['joint'])} mL, a {num(joint_gain['gain'])} mL reduction versus a tuned blend. A separate audit considered unknown effort quality at the cutoff.",
        ),
        note(
            "한 번의 검사 안에서 나온 기록을 비교했다. 이 시간창은 임상 폐활량 검사 수치를 산출하거나 개인의 건강 상태를 판정하는 데 사용할 수 없다.",
            "All efforts were recorded within one examination. This fixed window cannot be used to report clinical spirometry or assess an individual’s health.",
        ),
        action(
            link("../#world/expiration", "3D 실험 열기", "Explore the model"),
            link(source("EXPIRATION.md"), "결과와 코드", "Methods and code"),
        ),
    )
    flow = [
        (t("전체 조작 기록", "All maneuvers"), "records"),
        (t("검사 가중치가 있는 성인", "Adults with positive weights"), "mecAdults"),
        (t("약제 전 검사 기록", "Pre-bronchodilator records"), "adultBaselineCurves"),
        (t("기립 · 허용 · 평탄", "Standing, acceptable, plateau"), "standingAcceptablePlateaus"),
        (t("노력 등급 A", "Effort grade A"), "eligibleGrade"),
        (t("너무 짧아 제외", "Too short, excluded"), "short"),
        (t("적격 기록이 1건 이상인 사람", "People with ≥1 eligible effort"), "firstPeople"),
        (t("적격 기록이 2건 이상인 사람", "People with ≥2 eligible efforts"), "pairedPeople"),
    ]
    page(
        t("자료와 시간축", "SAMPLE AND CLOCK"),
        h("0.4초를 건너뛴 고정 시계", "A fixed clock after a 0.4-second lead-in"),
        p(
            "미국 국민건강영양조사(NHANES) 세 주기의 SPXRAW와 DEMO 공개 자료를 주기마다 연결했다. 성인 20~79세로 제한하고 같은 사람이 다른 주기에 다시 나타나지 않는지 조사 식별자로 확인했다.",
            "We linked public SPXRAW and DEMO files within each U.S. National Health and Nutrition Examination Survey cycle, restricted to ages 20–79 and checked that identifiers did not overlap across cycles.",
        ),
        table(
            [t("단계", "Stage"), "2007–08", "2009–10", "2011–12"],
            [[name, *[num(row[k], 0) for row in groups]] for name, k in flow],
            t(
                "표 1. 세 주기는 차례로 학습, 설정 선택, 평가에 사용했다.",
                "Table 1. Training, tuning and assessment, in that order.",
            ),
        ),
        p(
            "약제 투여 전 서서 시행한 시도 중 SPAACC와 SPAPLAT가 Y이고 SPAQEFF가 A인 것을 골랐다. 부호를 유지한 10 ms 단위 부피 증분의 개수와 범위, 양수인 BTPS 보정계수를 확인했다. 640개 이상 표본이 있는 기록을 SPAMANU 순으로 정렬했다.",
            "We required standing pre-bronchodilator efforts with SPAACC and SPAPLAT equal to Y and SPAQEFF equal to A. We verified counts and ranges of signed 10 ms increments, a positive BTPS factor and at least 640 samples. SPAMANU ordered the records.",
        ),
        figure(
            t(
                "그림 2. 이번 날숨의 뒤쪽 회색 칸은 예측 시점에 쓰지 않는다. 직전 곡선은 이미 끝난 기록이다.",
                "Figure 2. The gray part of the current record is withheld at prediction time. The earlier record is complete.",
            ),
            [
                layout(
                    t(
                        "두 기록의 입력과 예측 구간",
                        "Available and withheld segments of two successive records",
                    ),
                    t,
                )
            ],
            [
                (BLUE, t("첫 1초 입력", "First second")),
                (TEAL, t("직전 추가량", "Previous tail")),
                (RUST, t("예측 시작", "Cutoff")),
            ],
        ),
        p(
            "기록의 처음 40개 표본을 건너뛰고 SPAFACT로 보정한 부피를 10개씩 합산했다. 열 칸은 첫 1초다. 이후 50개 칸의 누적합이 예측 대상이다. 종료 시점이나 현재 기록의 총량을 입력 변수로 쓰지 않았다.",
            "We skipped 40 samples and summed SPAFACT-adjusted increments in groups of ten. Ten bins form the early history. The cumulative sum of the next 50 is the target. Predictors exclude the current duration and final volume.",
        ),
        p(
            "첫 두 적격 기록은 실제 시도 순서에서 서로 떨어져 있을 수 있다. 끝까지 관측한 뒤 판정하는 품질 기준은 실시간 선택을 제한한다. 7쪽에서 이 문제를 다시 다룬다.",
            "The first two eligible efforts need not be consecutive. Quality criteria assessed after completion condition the sample on future information. Page 7 examines this limitation.",
        ),
    )

    page(
        t("방법", "METHODS"),
        h(
            "현재 기록과 직전 기록을 분리해서 평가했다",
            "Separating current information from previous measurements",
        ),
        p(
            "2007~08년 첫 적격 기록에서 50개 시점을 한꺼번에 예측하는 가중 릿지 회귀를 학습했다. 네 요약값은 첫 1초의 합, 가장 큰 칸, 아홉째와 열째 칸이다. 여기에 첫 일곱 칸을 더하면 여덟째도 합계에서 복원할 수 있다.",
            "We fitted weighted ridge regressions for 50 horizons using the first eligible 2007–08 effort. Four summaries used the total, maximum, ninth and tenth bins of the first second. Adding bins one through seven preserves all ten bins because the eighth can be recovered from the total.",
        ),
        p(
            "제곱을 포함한 이차항을 추가한 뒤 14개 또는 77개 열을 가중 표준화했다. 가중치 합은 1이고 절편은 규제하지 않았다. 2009~10년 두 번째 기록의 궤적 오차로 규제 강도를 각각 0.0001과 0.001로 정했다. 동률일 때 더 강한 규제를 골랐다.",
            "After including all quadratic products, we standardized 14 or 77 columns with weights summing to one and left the intercept unpenalized. Trajectory error on second efforts in 2009–10 selected penalties of 0.0001 and 0.001, favoring larger penalties in ties.",
        ),
        h("먼저 끝난 기록을 사용하는 세 가지 방법", "Three uses of the completed effort", 3),
        p(
            "C는 0에서 시작하는 누적 최댓값 연산이다. H₁과 H₂는 이 연산을 적용한 직전과 이번의 전체 입력 예측이다. Y₁은 직전의 실제 추가량이다. 보정과 혼합에 주는 비중은 별개로 선택했다.",
            "C takes a running maximum starting at zero. H₁ and H₂ are previous and current full-history predictions after applying C. Y₁ is the previous observed trajectory. Update and blend weights were tuned separately.",
        ),
        table(
            [t("모형", "Method"), t("50개 시점 예측", "Forecast at 50 horizons")],
            [
                [names["memory"], "C(H₂ + 0.75 × (Y₁ − H₁))"],
                [names["replay"], "C(Y₁)"],
                [names["blend"], "0.25 × H₂ + 0.75 × C(Y₁)"],
            ],
            t(
                "표 2. 예측은 감소하지 않도록 했다. 실제 측정치의 작은 역류는 그대로 두었다.",
                "Table 2. Predictions are nondecreasing. Measured reversals were retained.",
            ),
        ),
        h("한 사람당 하나의 궤적 오차", "One trajectory error per person", 3),
        p(
            "사람마다 50개 절대 오차를 평균했다. 사람 간 평균에는 각자의 검사 가중치 WTMEC2YR을 한 번씩 적용했다. 같은 사람 안에서 뺀 두 모형의 오차도 같은 방식으로 집계했다.",
            "We averaged 50 absolute errors per person, then used one examination weight (WTMEC2YR) per person. We compared methods by weighting paired differences within the same people.",
        ),
        p(
            f"평가 주기 전체 검사 설계의 {main['strata']}개 층, {main['psus']}개 1차 표본단위에서 한 단위씩 제외해 잭나이프 분산을 구했다. 같은 층에 남은 단위의 가중치에 m/(m−1)을 곱했다. 양측 95% 구간은 자유도 {main['df']}인 t 분포를 사용한다. 학습과 설정 선택에 따른 불확실성은 포함하지 않는다.",
            f"The delete-one-unit jackknife retained the full assessment design ({main['strata']} strata, {main['psus']} primary sampling units). We rescaled remaining units in each affected stratum of size m by m/(m−1). Two-sided 95% t intervals use {main['df']} degrees of freedom and condition on fixed training and tuning.",
        ),
    )

    def score_columns(k):
        return [
            names[k],
            *[num(models[k][stat]) for stat in ("maeML", "unweightedML", "endMAE")],
            sign(models[k]["endBias"]),
        ]

    order = ("history", "replay", "blend")
    page(
        t("사전 순서에 따른 비교", "ORDERED TESTS"),
        h(
            "직전 오차 보정은 재사용보다 오차가 컸다",
            "Replaying the previous trajectory beat residual correction",
        ),
        table(
            [
                t("방법", "Method"),
                t("가중", "Weighted"),
                t("비가중", "Unweighted"),
                t("마지막", "Final"),
                t("편향", "Bias"),
            ],
            [score_columns(k) for k in models],
            t(
                "표 3. 궤적 오차와 마지막 시점의 절대 오차 및 편향(예측 − 측정), 모두 mL.",
                "Table 3. Trajectory error, final absolute error and final bias (forecast − measured), all in mL.",
            ),
        ),
        p(
            "직전 보정값을 조사 식별자 순서에서 한 사람씩 넘기면 오차가 커졌다. 한 사람의 두 시도가 정보를 공유한다는 점과 부합하지만 어떤 생리 기전인지는 이 대조로 구분할 수 없다.",
            "Passing residuals to the next participant in survey ID order increased error. This is consistent with shared information across efforts within a person. The control cannot identify its physiological source.",
        ),
        figure(
            t(
                "그림 3. 각 기준의 궤적 오차에서 보정의 오차를 뺐다. 막대는 양측 95% 구간이다. 마지막 회색 행은 기술 통계다.",
                "Figure 3. Reference trajectory error minus residual update error. Bars give two-sided 95% intervals. The last comparison in gray is descriptive.",
            ),
            [
                forest(
                    t("보정의 이득과 95% 신뢰구간", "Residual update gains and 95% confidence intervals"),
                    main,
                    names,
                    t,
                )
            ],
        ),
        table(
            [
                t("기준", "Reference"),
                t("차이 [95% 구간], mL", "Gain [95% interval], mL"),
                t("개선 인원", "Improved"),
                t("가중 비율", "Weighted %"),
            ],
            [
                [
                    names[k],
                    limits(contrasts[k]),
                    num(contrasts[k]["improved"], 0),
                    num(contrasts[k]["share"] * 100) + "%",
                ]
                for k in order
            ],
            t(
                "표 4. 각 비교에서 보정 오차가 더 작은 인원과 비율. 각 행에 동률이 세 명씩 있었다.",
                "Table 4. People with lower error under the residual update. Three ties in each row.",
            ),
        ),
        note(
            "사전 계획은 차이의 하한이 양수여야 다음 비교를 허용했다. 첫 비교는 통과했지만 두 번째에서 멈췄다. 혼합과의 비교는 우월성 검정으로 해석하지 않는다.",
            "The fixed sequence required a positive lower bound to continue. The first test passed. The second failed, so the comparison with the blend has no confirmatory status.",
        ),
    )

    page(
        t("탐색 분석", "EXPLORATORY MODELS"),
        h("열 칸을 쓸 필요가 있었을까?", "How much of the early change matters?"),
        p(
            f"조정 주기의 결과를 본 뒤 평가 주기를 열기 전에 변화를 직접 학습하는 방법을 추가했다. 훈련 주기의 {groups[0]['pairedPeople']:,}쌍에서 두 기록의 실제 추가량 차이에 선형 릿지 회귀를 적합했다. 추정한 변화를 직전 추가량에 더한 다음 C를 적용했다.",
            f"After seeing tuning scores but before assessment, we added estimators of change. We fitted linear ridge models of measured differences in additional volume across {groups[0]['pairedPeople']:,} training pairs. We added predicted changes to the previous trajectory and applied C.",
        ),
        p(
            "합계와 마지막 칸의 변화, 열 칸의 변화 또는 직전의 여섯 지점만 사용하는 방법을 비교했다. 함께 학습한 모형은 직전 열 칸과 직전 추가량 여섯 점(0.1, 0.3, 0.5, 1, 2, 5초), 열 칸의 변화를 사용했다. 총 26개 입력이며 규제 강도는 0.01이었다.",
            "We compared changes in total and final bin, changes in all ten bins and six previous landmarks. The joint model used the ten previous bins, previous additional volumes at 0.1, 0.3, 0.5, 1, 2 and 5 seconds, and ten bin differences. This gave 26 inputs and a selected penalty of 0.01.",
        ),
        figure(
            t(
                "그림 4. 두 번째 적격 시도의 궤적 오차. 차이를 볼 수 있게 가로축을 50 mL부터 표시했다.",
                "Figure 4. Trajectory error on the second eligible effort. The horizontal axis begins at 50 mL to resolve small differences.",
            ),
            [
                ladder(
                    t("변화를 추정한 여러 모형의 오차", "Trajectory errors from change estimators"),
                    changes["main"],
                    t,
                )
            ],
        ),
        p(
            f"두 변화에서 열 칸의 변화를 뺀 오차 차이는 {limits(gains[6])} mL였다. 열 칸 변화의 부호를 반대로 넣자 오차가 {num(changes['main']['maeML']['reverse'])} mL로 증가했다. 직전 곡선 정보까지 넣으면 열 칸의 변화만 쓸 때보다 평균 {num(gains[7]['gain'])} mL 줄었다.",
            f"Two changes minus ten gave {limits(gains[6])} mL. Reversing all ten changes raised error to {num(changes['main']['maeML']['reverse'])} mL. Including more information from the previous effort reduced error by a further {num(gains[7]['gain'])} mL versus ten changes alone.",
        ),
        table(
            [
                t("시도 순서 · 등급", "Sequence · grade"),
                "n",
                t("혼합", "Blend"),
                t("함께 학습", "Joint"),
                t("차이 [95% 구간]", "Gain [95% interval]"),
            ],
            [
                [
                    label,
                    num(group["pairs"], 0),
                    num(group["maeML"]["blend"]),
                    num(group["maeML"]["joint"]),
                    limits(group["contrast"][5]),
                ]
                for label, group in [
                    ("1 → 2 · A", changes["main"]),
                    ("2 → 3 · A", changes["repeat"]),
                    ("1 → 2 · A+B", changes["sensitivity"]),
                ]
            ],
            t(
                "표 5. 혼합과 비교한 오차 감소량(mL). 세 표본이 겹친다. 탐색 구간에는 다중 비교 보정을 적용하지 않았다.",
                "Table 5. Reduction in error versus blend (mL). Samples overlap. These exploratory intervals have no multiplicity adjustment.",
            ),
        ),
    )
    page(
        t("사후 분석 · 시간", "POST HOC · HORIZONS"),
        h("처음 0.6초와 나머지는 달랐다", "A different ordering after the first 0.6 seconds"),
        p(
            "평가 결과를 확인한 뒤 원래 적격 쌍에서 시점별로 절대 오차를 다시 비교했다. 직전 오차 보정은 예측을 시작한 뒤 0.6초까지 재사용보다 평균 오차가 작았다. 0.7초부터는 재사용이 앞섰다. 혼합이 재사용보다 앞선 구간은 2.6초까지였다.",
            "After seeing assessment results, we compared absolute errors at individual horizons in the original pairs. Residual correction beat replay through 0.6 seconds beyond the cutoff. Replay led from 0.7 seconds. The blend led replay through 2.6 seconds.",
        ),
        figure(
            t(
                "그림 5. 첫 방법의 절대 오차에서 둘째 방법의 절대 오차를 뺀 가중평균. 양수이면 둘째가 유리하다. 가로축은 첫 1초 이후의 시간이다. 세로축 범위가 다르다.",
                "Figure 5. Weighted mean of paired absolute error differences. Positive estimates favor the second method. Time is relative to the cutoff. Vertical scales differ.",
            ),
            [
                timing(
                    t("시점별 오차 차이와 불확실성", "Error differences over time and uncertainty"),
                    bands,
                    t,
                )
            ],
            [
                (TEAL, t("추정값", "Estimate")),
                ("#9ccdc8", t("시점별 95%", "Pointwise 95%")),
                ("#dce9ef", t("250개 보정", "Adjusted for 250")),
            ],
        ),
        table(
            [
                t("첫 방법 − 둘째 방법", "First − second"),
                t("양수", "Positive"),
                t("개별", "Pointwise"),
                t("보정", "Adjusted"),
            ],
            [[names[v["first"]] + " − " + names[v["second"]], *spans(v)] for v in bands],
            t(
                "표 6. 시점 50개 중 추정값이 양수인 수, 개별 구간과 보정 구간에서 0이 빠지는 수. 뒤의 두 열은 음수 방향도 포함한다.",
                "Table 6. Counts among 50 horizons with positive estimates, then intervals excluding zero in either direction before and after adjustment.",
            ),
        ),
        p(
            f"같은 사람의 궤적이라 시간별 오차는 상관되어 있다. 다섯 비교와 50개 시점에 걸쳐 본페로니 보정을 적용했다(t 임계값 {num(primary['bands']['critical'], 4)}). 혼합에서 함께 학습한 모형을 뺀 차이는 모든 시점에서 양수였고 보정 구간 하나가 0을 포함했다.",
            f"Errors along one person’s trajectory are correlated. We applied Bonferroni adjustment across five contrasts and 50 horizons (critical t of {num(primary['bands']['critical'], 4)}). Blend minus joint was positive at every horizon, with one adjusted interval containing zero.",
        ),
        note(
            "시점을 여러 번 살펴본 결과다. 이미 본 자료에서 방법을 바꿀 시점을 고르면 별도 검증이 필요하다. 이 보정으로 사후 질문 선택의 영향까지 없앨 수는 없다.",
            "A switching rule chosen here would require fresh validation. Multiplicity adjustment cannot remove the effects of selecting these questions after seeing the assessment.",
        ),
    )

    win = later["gains"][3]

    def missed(key, inputs):
        count = inputs - later["support"][key]["n"]
        return f"{count:,}/{inputs:,} ({num(count / inputs * 100)}%)"

    bad = missed("flagged", after["warned"])
    good = missed("unflagged", after["inputs"] - after["warned"])
    page(
        t("사후 분석 · 다음 시도", "POST HOC · NEXT ATTEMPT"),
        h("검사가 끝나기 전에 예측한다면", "Making a forecast before the effort ends"),
        p(
            "첫 적격 기록 직후의 기립 시도를 골랐다. 순서, 자세, 표본 주기와 보정계수를 안다고 가정했다. 첫 1초가 사용 가능하면 이번 시도의 등급이나 종료 시점을 모른 채 예측했다. 더 좋은 시도를 찾아 건너뛰거나 짧은 기록을 늘리지 않았다.",
            "We took the next standing attempt after the first eligible effort. We assumed known order, posture, sampling rate and correction factor. A usable prefix triggered a forecast before examining grade or duration. We never substituted later efforts or padded short records.",
        ),
        figure(
            t(
                "그림 6. 첫 적격 기록에서 출발한 인원수. 마지막 줄은 두 분석에서 같은 측정 쌍을 사용한 사람이다.",
                "Figure 6. Counts starting with the first eligible effort. The last bar is the overlap of exact pairs between analyses.",
            ),
            [retention(t("다음 시도의 기록 보유 인원", "Availability of next efforts"), audit_data, t)],
        ),
        table(
            [t("방법", "Method"), t("평균", "Mean"), t("중앙값", "Median"), "P90"],
            [
                [names[k], *[num(row[metric]) for metric in ("maeML", "medianML", "p90ML")]]
                for k, row in later["scores"].items()
            ],
            t(
                f"표 7. {later['n']:,}명의 완전한 기록에서 1인당 궤적 오차의 가중평균, 가중 중앙값과 90백분위수(mL).",
                f"Table 7. Weighted mean, median and 90th percentile of individual trajectory errors for {later['n']:,} complete outcomes (mL).",
            ),
        ),
        p(
            f"함께 학습한 모형은 혼합보다 평균 {limits(win)} mL 개선됐다. 오차가 줄어든 사람은 {win['improved']:,}명(가중 {num(win['share'] * 100)}%)이다. 평균 개선이 모든 사람에게 나타나지는 않았다.",
            f"Joint improved on blend by {limits(win)} mL on average. Error fell for {win['improved']:,} people ({num(win['share'] * 100)}% weighted). The average gain did not extend to everyone.",
        ),
        p(
            f"훈련 범위 경고가 있을 때 함께 학습한 모형의 오차는 {num(later['support']['flagged']['scores']['joint']['maeML'])} mL, 없을 때는 {num(later['support']['unflagged']['scores']['joint']['maeML'])} mL였다. 특히 기록 누락도 각각 {bad}, {good}였다. 이 비가중 사후 집계는 난도가 높은 사례가 빠질 가능성을 보여준다.",
            f"Joint error was {num(later['support']['flagged']['scores']['joint']['maeML'])} mL with a training-range warning and {num(later['support']['unflagged']['scores']['joint']['maeML'])} mL without one. In a further post hoc check, {bad} and {good}, respectively, lacked complete outcomes. These unweighted counts suggest that difficult cases may be missed.",
        ),
    )
    refs = [
        ("10.1164/rccm.201908-1590ST", "Graham et al. · Standardization of Spirometry 2019 Update"),
        (
            "10.2147/COPD.S285086",
            "Yamamoto et al. · " + t("COPD에서의 검사 내 변동", "Within-session variability in COPD"),
        ),
        (
            "10.1136/jim-2021-002057",
            "Ioachimescu et al. · " + t("NHANES 유량·부피 곡선의 면적", "Flow–volume areas in NHANES"),
        ),
    ]
    page(
        t("해석과 재현", "INTERPRETATION"),
        h("한 검사 안에서 얻은 정보의 한계", "What one examination can tell us"),
        p(
            "이전 날숨은 강력한 기준이다. 남은 이득은 작고, 임상적으로 의미 있는 차이의 크기는 정해져 있지 않다. 자세, 피로, 지도 방법, 장비와 개인 해부학의 영향을 분리할 수 없었다. 연속한 시도라는 조건도 방문 간 차이를 평가하는 데 한계가 있다.",
            "The previous effort is a strong reference. Remaining gains are small, with no established clinically important threshold. These data cannot separate posture, fatigue, coaching, equipment and anatomy or establish transfer to another visit.",
        ),
        p(
            "고정 시간축은 ATS/ERS가 정의한 역외삽 시간 0과 다르다. 이 결과로 FEV₁이나 FVC를 추정하거나 질환을 판정할 수 없다. 기존 연구는 COPD의 반복 측정 변동과 같은 조사 자료의 유량·부피 면적을 다뤘다. 이 연구는 시간에 따른 추가 부피를 비교했다.",
            "Our fixed clock differs from ATS/ERS back-extrapolated time zero. These results do not validate estimates of FEV₁, FVC or disease. Related work studied variation in COPD and flow–volume areas in these survey years. We compared trajectories of additional volume over time.",
        ),
        h("화면에서의 해석", "Reading the interactive view", 3),
        p(
            "훈련 자료에서 입력, 직전 최종 추가량, 현재 합계와 변화의 가중 1~99백분위 범위를 하나라도 벗어나면 경고한다. 여러 변수를 확인하므로 흔하게 나타날 수 있다. 화면의 가상 편집에는 실제 정답이 없고, 기관지의 움직임과 공기 표시는 이 연구의 검증 대상에서 제외했다.",
            "A warning flags any checked input, previous final additional volume, current total or change outside its marginal weighted 1st–99th percentile range in training. Checking many variables can trigger frequent warnings. Edited examples have no measured outcome. Airway motion and flow graphics were outside the evaluation.",
        ),
        note(
            "다음 단계는 다른 기관이나 장비의 자료를 열기 전에 26개 입력 방법과 단순 기준을 고정하는 것이다. 예측 보류, 기록 중단과 예측 구간의 실제 포함률을 측정해야 한다.",
            "A next study should freeze the 26-input model and simple controls before opening another site or device. It should measure abstention, dropout and empirical prediction interval coverage.",
        ),
        h("자료와 재현", "Sources and reproduction", 3),
        p(
            "미국 NCHS의 공개용 NHANES 자료를 이차 분석했다. 이 초안은 집계 결과만 제공한다. 원 계획과 보완 계획은 공개 커밋으로 기록했다. 6~7쪽은 결과를 확인한 뒤 진행한 사후 분석이다.",
            "This secondary analysis reports aggregates from public-use NCHS NHANES files. Public commits document the original plan and addendum. Pages 6–7 were designed after assessment.",
        ),
        '<ol class="sources">'
        + "".join("<li>" + link("https://doi.org/" + doi, name, name) + "</li>" for doi, name in refs)
        + "</ol>",
        action(
            link(
                "https://www.cdc.gov/nchs/policy/data-user-agreement.html", "자료 이용 조건", "NCHS terms"
            ),
            link(source("EXPIRATION_PROTOCOL.md", study.PLAN), "사전 계획", "Original plan"),
            link(source("EXPIRATION_UPDATE.md", LOCK), "보완 계획", "Addendum"),
            link(source("expiration_results.json"), "원 결과", "Results"),
            link(source("EXPIRATION_AUDIT.md", audit.PLAN), "사후 계획", "Audit plan"),
            link(source("EXPIRATION_CUTOFF.md", AUDITED), "추가 결과", "Audit results"),
            link(source("expiration_cutoff_results.json", AUDITED), "집계 파일", "Audit JSON"),
            link("../#world/expiration/train", "직접 훈련", "Refit model"),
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
