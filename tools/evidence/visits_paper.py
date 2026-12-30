"""A bilingual methods note on held-visit estimates and group averages."""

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

PAGE = ROOT / "docs/research/visits.html"
TITLE = "평균 곡선이 맞으면 개인도 맞을까? · Can the average curve tell us who was predicted well?"
PLAN = "0a05c2ce950dd15a55a8c1c20fc0088990f9b0a7"
SCORE = "d674c8ffea811c47a3396a7b6e86650f98f78dbc"
LEVELS = ("mean", "learned", "transfer", "copy", "scale")
DIFFERENCES = ("mean", "learned", "zero")
TASKS = ("BE", "BR", "FE", "exercise", "breakfast")


def load():
    r = json.loads(Path(__file__).with_name("oral_history_summary.json").read_text(encoding="utf8"))
    if r["plan"] != PLAN or r["people"] != 12 or r["primary"] != "BE":
        raise ValueError("Check the locked visit plan")
    return r


def anchor(url, label):
    return f'<a href="{escape(url, quote=True)}">{escape(label)}</a>'


def name(t, k):
    return {
        "mean": t("집단 평균", "Group mean"),
        "learned": t("학습식", "Fitted"),
        "transfer": t("차이 전부", "Full transfer"),
        "copy": t("두 방문 평균", "Raw average"),
        "scale": t("배율만", "Scale only"),
        "zero": t("변화 없음", "No change"),
    }[k]


def title(t, k):
    return {
        "BE": t("식후 운동", "Fed exercise"),
        "BR": t("식후 휴식", "Fed rest"),
        "FE": t("공복 운동", "Fasted exercise"),
        "exercise": t("운동 차이", "Exercise contrast"),
        "breakfast": t("아침 식사 차이", "Breakfast contrast"),
    }[k]


def circle(x, y, c, r=4, fill="white"):
    return f'<circle cx="{x:g}" cy="{y:g}" r="{r:g}" style="stroke:{c};stroke-width:2.3;fill:{fill}"/>'


def gap(row, model):
    return (
        sum(abs(x - y) for x, y in zip(row["observed_mean"], row["mean_prediction"][model], strict=True))
        / 12
    )


def chart(t, task, model, row):
    # Points are time-specific means. Every bar on the right averages a loss.
    high = 4.6 if task in TASKS[:3] else 0.55
    ceiling = 1.2
    labels = [0, 1, 2, 3, 4] if high > 1 else [0, 0.1, 0.2, 0.3, 0.4, 0.5]
    obs = row["observed_mean"]
    pred = row["mean_prediction"][model]
    if any(v < 0 or v > high for v in obs + pred):
        raise ValueError("Resizable axis needed")

    def x(j):
        return 44 + j * 29

    def y(v):
        return 214 - v * 165 / high

    b = text(44, 24, t("관측 평균", "Observed mean"), TEAL, 14, "start", 650)
    b += text(362, 24, t("예측 평균", "Mean prediction"), RUST, 14, "end", 650)
    b += line(157, 18, 186, 18, TEAL, 3) + circle(171, 18, TEAL, 5)
    b += line(212, 18, 241, 18, RUST, 2) + circle(226, 18, RUST, 3, RUST)
    for v in labels:
        b += line(41, y(v), 368, y(v), GRID, 1)
        b += text(32, y(v) + 4, str(v), MUTED, 12, "end")
    for j in range(0, 12):
        if j == 0 or j % 2:
            b += text(x(j), 235, 10 * (j + 1), MUTED, 12)
    for series, c, rad, fill in [(obs, TEAL, 5.5, "white"), (pred, RUST, 2.4, RUST)]:
        for j in range(11):
            b += line(x(j), y(series[j]), x(j + 1), y(series[j + 1]), c, 3 if c == TEAL else 1.7)
        for j, v in enumerate(series):
            b += circle(x(j), y(v), c, rad, fill)
    b += text(205, 262, t("포도당 섭취 뒤 경과 시간 (분)", "Minutes after glucose intake"), INK, 13)
    curves = b
    b = text(13, 24, t("평균 절대오차", "Mean absolute error"), INK, 15, "start", 650)
    for j, (v, k, c) in enumerate(
        [
            (gap(row, model), t("평균한 뒤 오차", "Average, then score"), BLUE),
            (row["mae"][model], t("사람별 오차의 평균", "Score, then average"), PLUM),
        ]
    ):
        yy = 73 + 95 * j
        b += text(14, yy, k, INK, 14, "start", 580)
        b += rect(14, yy + 12, 238, 16, "#e5edf0", 2)
        if v > 1e-5:
            b += rect(14, yy + 12, 238 * v / ceiling, 16, c, 2)
        b += text(252, yy + 53, num(v, 3), c, 20, "end", 680)
    b += text(133, 261, t("MPE 퍼센트포인트", "MPE percentage points"), MUTED, 13)
    alt = (
        title(t, task)
        + " · "
        + name(t, model)
        + " · "
        + t("평균 곡선 오차 ", "Error of mean curve ")
        + num(gap(row, model), 3)
        + t(", 개인 오차 평균 ", ", mean individual error ")
        + num(row["mae"][model], 3)
    )
    return svg(title(t, task) + " · " + name(t, model), 384, 272, curves) + svg(alt, 266, 272, b)


def explorer(t, lang, r):
    def selector(group, items, namer):
        ids = [f"{lang}-{group}-{item}" for item in items]
        buttons = []
        for i, (key, code) in enumerate(zip(items, ids, strict=True)):
            default = " checked" if i == 0 else ""
            buttons.append(
                f'<input class="switch" id="{code}" name="{lang}-{group}" value="{key}" type="radio"{default}><label for="{code}">{namer(t, key)}</label>'
            )
        return "".join(buttons)

    out = [
        '<fieldset class="cases"><legend>' + t("복원할 대상", "Target") + "</legend>",
        selector("task", TASKS, title),
    ]
    for task in TASKS:
        values = (r["histories"] | r["contrasts"])[task]
        models = LEVELS if task in TASKS[:3] else DIFFERENCES
        available = " + ".join(values["calibration"]) if task in TASKS[:3] else values["calibration"]
        label = task if task in TASKS[:3] else " − ".join(values["held"])
        out.append(
            f'<div class="case" data-task="{task}"><fieldset><legend>'
            + t("예측 방법", "Method")
            + "</legend>"
            + selector(task, models, name)
        )
        for model in models:
            fig = chart(t, task, model, values)
            caption = (
                label
                + " · "
                + name(t, model)
                + " · "
                + t("입력 조건 ", "Calibration ")
                + (t("없음", "none") if model in ("mean", "zero") else available)
            )
            out.append(
                f'<figure data-model="{model}"><figcaption>{caption}</figcaption><div class="plots">{fig}</div></figure>'
            )
        out.append("</fieldset></div>")
    return "".join(out) + "</fieldset>"


def compare(t, r):
    row = r["histories"]["BE"]
    b = text(12, 21, t("기준 방법", "Comparator"), INK, 14, "start", 650)
    b += text(
        354, 21, t("학습식 오차 − 기준 오차", "Fitted MAE minus comparator MAE"), INK, 14, "middle", 650
    )
    b += text(665, 21, t("개선 인원", "Improved"), INK, 14, "end", 650)

    def x(v):
        return 175 + 344 * (v + 0.8) / 1.2

    for tick in [-0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4]:
        b += line(x(tick), 38, x(tick), 204, INK if tick == 0 else GRID, 1.5 if tick == 0 else 1)
        b += text(x(tick), 224, num(tick, 1), MUTED, 13)
    for j, k in enumerate(("mean", "transfer", "copy", "scale")):
        v = row["comparison"][k]
        a, z = v["resampled"]
        c = TEAL if v["delta"] < 0 else RUST
        y = 55 + j * 44
        b += text(12, y + 5, name(t, k), INK, 15, "start", 520)
        b += line(x(a), y, x(z), y, c, 3) + circle(x(v["delta"]), y, c, 4.2, c)
        b += text(665, y + 5, str(v["improved"]) + " / 12", c, 15, "end", 650)
    return svg(
        t("학습식에서 기준 방법을 뺀 평균 절대오차", "Paired errors relative to four comparators"),
        680,
        235,
        b,
    )


def family(t, r):
    b = ""
    for j, k in enumerate(TASKS):
        row = (r["histories"] | r["contrasts"])[k]
        labels = LEVELS if j < 3 else DIFFERENCES
        y = 62 + 38 * j + (15 if j >= 3 else 0)
        if j == 3:
            b += line(7, y - 26, 671, y - 26, GRID)
        if j == 0:
            for i, label in enumerate(
                [
                    t("비교 대상", "Target"),
                    t("집단 평균", "Group mean"),
                    t("학습식", "Fitted"),
                    t("차이 전부", "Full transfer"),
                    t("두 방문 평균", "Raw average"),
                    t("배율만", "Scale only"),
                ]
            ):
                b += text(
                    19 if not i else 164 + (i - 1) * 109,
                    25,
                    label,
                    INK,
                    14,
                    "start" if not i else "middle",
                    600,
                )
        b += text(18, y + 4, k if j < 3 else " − ".join(row["held"]), INK, 14, "start", 600)
        for i, model in enumerate(labels):
            v = row["mae"][model]
            best = v == min(row["mae"].values())
            color = TEAL if best else INK
            x = 164 + i * 109
            b += rect(x - 47, y - 16, 94, 30, "#d9f1ea" if best else "#f2f5f7", 4)
            b += text(x, y + 4, num(v, 3), color, 15, "middle", 680 if best else 500)
        if j >= 3:
            b += text(445, y + 4, t("← 변화 없음", "← No change"), TEAL, 13, "start", 550)
    # The third column has a different interpretation for the contrasts.
    return svg(
        t("세 가지 수준과 두 가지 조건 차이의 오차", "Error across three levels and two contrasts"),
        680,
        253,
        b,
    )


def edition(lang, r):
    def t(a, b):
        return a if lang == "ko" else b

    pages = []

    def page(key, mark, caption, *parts):
        i = len(pages) + 1
        id_ = t(key, "en-" + key)
        pages.append(
            f'<section id="{id_}"><div class="folio"><span>HWM / 48 · '
            + t("재분석", "Reanalysis")
            + "</span><span>"
            + t(*mark)
            + "</span></div><h1>"
            + t(*caption)
            + "</h1>"
            + "\n".join(parts)
            + "<footer><span>"
            + t("연구 초안 · 동료평가 전", "Research draft · Before peer review")
            + f"</span><span>{i:02} / 09</span></footer></section>"
        )

    def p(a, b, cl=""):
        return f'<p class="{cl}">' + t(a, b) + "</p>"

    def h(a, b):
        return "<h2>" + t(a, b) + "</h2>"

    def formula(value):
        return '<div class="formula">' + value + "</div>"

    def actions(*links):
        return '<div class="actions">' + "".join(links) + "</div>"

    def repo(commit, path, a, b):
        return anchor(REPO + commit + "/" + path, t(a, b))

    plan = repo(PLAN, "tools/evidence/ORAL_HISTORY_PLAN.md", "채점 전 계획", "Plan before scoring")
    results = repo(SCORE, "tools/evidence/ORAL_HISTORY.md", "전체 결과", "Full results")
    BE = r["histories"]["BE"]
    page(
        "question",
        ("연구 질문", "Question"),
        ("평균 곡선이 맞으면 개인도 맞을까?", "Can the average curve tell us who was predicted well?"),
        p(
            "아침 식사 후 운동한 날의 혈장 추적자 곡선을 숨겼다. 같은 사람의 다른 두 방문을 알면 곡선의 높이를 더 잘 맞혔다. 운동이나 아침 식사에 따른 변화량 예측에는 이점이 없었다.",
            "We withheld a plasma tracer curve after breakfast and exercise. Records from two other visits helped reconstruct its level. Our separate models for exercise and breakfast contrasts failed to improve on a group baseline.",
            "lead",
        ),
        h("12명, 세 번의 방문, 두 종류의 질문", "Twelve men, three visits, two questions"),
        p(
            "한 번은 아침을 먹고 쉬었다(BR). 또 한 번은 공복으로 운동했고(FE), 한 번은 아침을 먹고 운동했다(BE). 각 조건 뒤 포도당을 섭취하고 10분 간격으로 120분까지 측정했다.",
            "Each man completed breakfast and rest (BR), fasted exercise (FE) and breakfast with exercise (BE). After each condition he took glucose. We used 12 measurements at 10-minute intervals up to 120 minutes.",
        ),
        figure(
            t(
                "그림 1. 사람별 평균 절대오차를 다시 평균한 값이다. 단위는 혈장 추적자 농축도(MPE)의 퍼센트포인트다. 초록은 각 행의 최솟값이다. 아래 두 행의 세 번째 수치는 변화를 0으로 둔 결과다.",
                "Figure 1. Mean individual absolute error in plasma mole percent excess (MPE), in percentage points. Green marks the minimum within each row. The third score in the last two rows uses a zero contrast.",
            ),
            [family(t, r)],
        ),
        p(
            "개인별 오차와 달리 두 방법의 집단 평균 예측은 관측값의 평균과 모든 시각에서 겹쳤다. 다음 쪽에서 평균을 내는 순서만 바꿔 보자.",
            "Two methods reproduced the observed group average exactly at every time despite very different individual errors. The next page lets you change the order of averaging and scoring.",
        ),
        actions(anchor("#" + t("curves", "en-curves"), t("곡선 비교", "Compare curves")), plan, results),
    )
    page(
        "curves",
        ("대화형 그림", "Interactive figure"),
        ("평균을 내는 순서가 바꾼 결과", "Averaging in the wrong order"),
        p(
            "먼저 사람들의 신호를 평균한 뒤 오차를 구하면, 한 사람의 과대 추정과 다른 사람의 과소 추정이 상쇄된다. 개인 예측을 평가하려면 각 사람의 절대오차부터 구해야 한다.",
            "A prediction that is too high for one person can cancel one that is too low for another. To assess individual predictions, take the absolute error for each person first.",
        ),
        explorer(t, lang, r),
        p(
            "그림 2. 곡선은 시각별 관측 평균과 교차 검증 예측 평균이다. 막대는 같은 예측으로 계산한 두 오차다. 모든 오차 막대의 범위는 0~1.2다. 실측값은 원, 예측은 안쪽의 점으로 표시했다.",
            "Figure 2. Lines show the observed mean and mean of held-out predictions at each time. Bars score the same predictions in two ways. The bars use a common 0 to 1.2 scale. Rings show observations and dots show predictions.",
            "caption",
        ),
        h("첫 과제에서 보이는 역전", "A reversal for the primary visit"),
        p(
            "식후 운동(BE)에서 집단 평균으로 예측하면 평균 곡선 오차는 0이지만 개인 오차는 1.115다. 두 방문을 단순 평균하면 평균 곡선 오차가 0.332로 늘어도 개인 오차는 0.531로 줄어든다.",
            "For BE the group baseline has zero error on the average curve but 1.115 on individuals. Averaging the two calibration visits raises the mean-curve error to 0.332 while reducing individual error to 0.531.",
        ),
        p(
            "세 가지 방문을 복원할 때는 다른 두 방문을 쓴다. 운동 차이(BE − BR)에는 FE만, 아침 식사 차이(BE − FE)에는 BR만 쓴다. 입력 개수가 다르다.",
            "Visit reconstruction uses two other visits. For exercise (BE − BR) we use only FE. For breakfast (BE − FE) we use only BR. The information budgets differ.",
            "note",
        ),
    )
    page(
        "method",
        ("방법", "Methods"),
        ("누구의 어떤 값을 볼 수 있나", "Whose measurements enter the fit?"),
        p(
            "12명 중 1명의 세 방문을 모두 제외해 매번 11명으로 학습했다. 제외한 사람의 다른 두 방문만 입력하고 정답 BE는 채점 때만 열었다. 12번 되풀이해 12명 모두를 평가했다.",
            "Each fold trained on 11 people after excluding all visits of one man. We supplied his other two curves and opened his BE outcome for scoring only. Twelve folds covered every man.",
        ),
        figure(
            t(
                "한 번의 분할. 세로 한 줄이 한 사람이다. 11명의 자료로만 계수를 구한다.",
                "One fold. Each column is a person. Only the first 11 columns contribute to fitting.",
            ),
            [fold_plot(t)],
        ),
        h("중심을 맞춘 뒤 얼마나 옮길까", "How much of a deviation carries over?"),
        p(
            "사람 i의 두 입력 평균을 Xᵢ, 정답을 Yᵢ로 쓴다. 시각별로 학습 집단 평균을 빼서 xᵢ와 yᵢ를 얻는다. 모든 학습 사람과 시각을 합쳐 공통 계수 w 하나를 제곱오차로 적합한다. 분모가 0이면 w도 0이다.",
            "Let Xᵢ be the average of the two input curves and Yᵢ the target. Center both at each time on training means to get xᵢ and yᵢ. Fit one weight by squared loss across training men and times. Use zero for a zero denominator.",
        ),
        formula("w = min(1, max(0, Σ xᵢ yᵢ / Σ xᵢ²))<br>Ŷᵢ = mean₋ᵢ(Y) + w [Xᵢ − mean₋ᵢ(X)]"),
        p(
            "BE의 w는 0.708~1.000, 중앙값 0.793이었다. w가 0이면 집단 평균이고 1이면 두 방문의 차이를 전부 옮긴다. 단순 평균은 Xᵢ를 그대로 쓴다. 배율만 쓰는 방법은 두 입력을 이은 벡터를 학습 평균 벡터에 투영해 얻은 계수를 정답의 학습 평균에 곱한다.",
            "For BE, w ranged from 0.708 to 1.000 with median 0.793. Zero gives the group mean and one transfers the full residual. Raw averaging returns Xᵢ. Scale only projects the two concatenated inputs on their training means and multiplies the target mean by that scalar.",
        ),
        h("판정 기준은 채점 전에 고정했다", "Decision rules preceded scoring"),
        p(
            "주 과제에서 집단 평균보다 개인 오차가 평균적으로 작고 7명 이상 개선되면 개인 기록이 도움이 된다고 판정했다. 계수를 배운 효과까지 인정하려면 단순 평균과 차이 전부를 옮긴 방법도 이겨야 했다.",
            "The calibration gate required lower mean individual error than the group baseline and improvement in at least 7 men. Learning the weight also had to beat both full transfer and raw averaging.",
        ),
        p(
            "방문 순서를 따지지 않는 복원 과제다. 다른 두 기록이 실제로 더 이른 시점에 있었다고 가정할 수 없다.",
            "This reconstruction task ignores visit order. We cannot assume the two calibration visits were available earlier.",
            "note",
        ),
    )
    page(
        "primary",
        ("주 결과", "Primary result"),
        ("다른 날의 기록은 도움이 됐다", "Other visits helped"),
        p(
            "집단 평균과 비교하면 학습식의 평균 절대오차는 0.445퍼센트포인트 작았다. 10명에서 오차가 줄었다. 개인 기록을 쓰는 기준은 통과했지만 계수를 배운 효과를 입증하는 기준은 통과하지 못했다.",
            "The fitted model reduced MAE by 0.445 percentage points versus the group baseline and improved 10 of 12 men. Calibration passed its gate. Learning the coefficient failed its extra gate.",
            "lead",
        ),
        table(
            [
                t("방법", "Method"),
                t("수준 오차", "Level MAE"),
                t("학습식 − 기준", "Fitted − method"),
                t("중심 오차 (분)", "Center MAE (min)"),
            ],
            [
                [
                    name(t, k),
                    num(BE["mae"][k], 3),
                    signed(BE["mae"]["learned"] - BE["mae"][k]),
                    num(BE["center"][k]["mae_min"], 3),
                ]
                for k in LEVELS
            ],
            t(
                "표 1. 아침 식사 후 운동한 날의 농축도와 시간 중심",
                "Table 1. BE enrichment level and temporal center",
            ),
        ),
        figure(
            t(
                "그림 3. 같은 사람의 두 오차를 뺐다. 왼쪽이 학습식에 유리하다. 선은 참가자 12명의 고정 점수를 1만 번 재표집한 2.5~97.5백분위다. 학습을 반복하지 않았다.",
                "Figure 3. Paired differences favor the fit to the left. Lines span the 2.5th and 97.5th percentiles of 10,000 participant resamples of fixed scores. Models were held fixed.",
            ),
            [compare(t, r)],
        ),
        p(
            "시간 중심은 Σ t z(t) / Σ z(t)다. 양의 배율을 곱해도 그대로다. 수준 오차가 가장 작은 방법은 단순 평균, 시간 중심 오차가 가장 작은 방법은 차이를 전부 옮긴 방법이었다.",
            "The temporal center Σ t z(t) / Σ z(t) is unchanged by positive scaling. Raw averaging minimized level error. Full transfer minimized timing error.",
        ),
        p(
            "단순 평균과 비교해 학습식은 7명에서 이겼지만 평균 오차는 0.139 더 컸다. 나머지 5명의 손실이 더 컸기 때문이다.",
            "The fit beat raw averaging for 7 men but had 0.139 higher MAE overall. Losses on the other 5 men outweighed the gains.",
        ),
    )

    page(
        "identity",
        ("채점 후 유도", "Post hoc identity"),
        ("평균 곡선이 겹치는 이유", "Why two curves coincide"),
        p(
            "이 결과를 본 뒤 원인을 식으로 확인했다. 균형이 잡힌 자료에서 각 사람을 한 번씩 제외한다. 어떤 시각에 사람 i의 값이 Yᵢ이고 전원의 평균이 Ȳ라 하자. 다른 n − 1명의 평균은 다음과 같다.",
            "After seeing the scores we checked an identity. Each person is left out once from a complete panel. At one time, let Yᵢ be the observed target and Ȳ the full-sample mean. The training mean is",
        ),
        formula("mean₋ᵢ(Y) = (n Ȳ − Yᵢ) / (n − 1)"),
        p(
            "이 식을 i에 대해 평균하면 Ȳ다. 개인 기록을 전혀 쓰지 않아도 예측 평균이 모든 시점에서 관측 평균과 같다. X에도 같은 식을 적용하면 Xᵢ − mean₋ᵢ(X)의 평균은 0이다.",
            "Averaging this expression over i recovers Ȳ. The group baseline must reproduce the full mean at every time without seeing any personal record. Averaging the input residual Xᵢ − mean₋ᵢ(X) also gives zero.",
        ),
        h("공통 계수라면 값에 상관없이 성립한다", "Every fixed weight shares this property"),
        p(
            "모든 사람에게 같은 w를 쓰면 평균 예측은 항상 Ȳ다. 각 학습 집단마다 w를 다시 적합하면 이 등식에서 벗어날 수 있다. 실제 학습식의 BE 평균 곡선 오차도 0.0064에 그쳤다.",
            "The average prediction remains Ȳ for any one weight shared by all folds. Re-estimating w in each fold breaks the guarantee. In BE even the fitted model had just 0.0064 pp error on the average curve.",
        ),
        formula("Dᵢ = Yᵢ − Xᵢ &nbsp; · &nbsp; w = 1<br>Yᵢ − Ŷᵢ = n (Dᵢ − D̄) / (n − 1)"),
        p(
            "차이를 전부 옮기면 개인 오차는 두 방문 평균과 정답의 차이 Dᵢ가 집단에서 얼마나 다른지에 따라 정해진다. BE의 평균 절대편차 0.5463에 12/11을 곱하면 개인 오차 0.5959가 나온다.",
            "For full transfer the individual error depends on how each discrepancy Dᵢ differs from its mean. Multiplying the BE mean absolute deviation 0.5463 by 12/11 gives 0.5959 pp.",
        ),
        table(
            [
                t("방문", "Target"),
                t("D의 평균 절대편차", "Mean absolute deviation of D"),
                t("단순 평균 오차", "Raw average MAE"),
                t("차이 전부 오차", "Full transfer MAE"),
            ],
            [
                [
                    k,
                    num(r["histories"][k]["mae"]["transfer"] * 11 / 12, 4),
                    num(r["histories"][k]["mae"]["copy"], 4),
                    num(r["histories"][k]["mae"]["transfer"], 4),
                ]
                for k in TASKS[:3]
            ],
            t(
                "집계 오차에서 역산한 절대편차 (퍼센트포인트)",
                "Mean absolute deviation inferred from the aggregate error (pp)",
            ),
        ),
        p(
            "관측 평균에 맞는 모형이 개인에게도 맞는다는 결론은 내릴 수 없다. 누락된 방문이나 가중치가 다른 경우에는 위 등식도 자동으로 성립하지 않는다.",
            "A group fit cannot establish individual accuracy. Missing visits or unequal weights can also invalidate this equality.",
            "note",
        ),
    )
    m = BE["matching"]
    page(
        "matching",
        ("짝 바꾸기", "Matching"),
        ("누구의 기록인지도 중요했다", "The pairing matters"),
        p(
            "한 사람을 제외한 뒤 그 사람의 정답에 나머지 11명의 다른 두 기록을 각각 대입했다. 맞는 짝의 오차는 0.670, 틀린 132개 짝의 평균은 1.212였다. 자기 기록이 1위인 사람은 5명이었다. 12개 후보 중 맞는 짝의 평균 순위는 3.58위, 중앙값은 3위였다.",
            "For each held-out target we substituted each of the other 11 calibration pairs. MAE was 0.670 with correct matching and 1.212 over 132 mismatches. Five correct pairs ranked first. Their mean rank across all 12 cases was 3.58, with median 3.",
        ),
        h("두 사람을 모두 제외해 다시 비교했다", "Refit with both people excluded"),
        p(
            "위 비교에서는 틀린 짝이 학습에 쓰였으므로 공정한 비교가 어려웠다. 이번에는 두 사람을 제외하고 10명으로 다시 적합했다. 제외한 두 사람의 정답을 고정하고 두 입력 쌍을 서로 바꿨다.",
            "The mismatched inputs above also appeared in training. To make the comparison symmetric we removed two people, refitted on ten and swapped the two input pairs while keeping both omitted outcomes fixed.",
        ),
        figure(
            t(
                "그림 4. 66개 비교 중 52개에서 정확한 짝의 오차가 작았다. 같은 사람이 여러 쌍에 참여했다.",
                "Figure 4. The correct pairing had lower MAE in 52 of 66 comparisons. Pairs share participants.",
            ),
            [pairs_plot(t, m)],
        ),
        h("개인에게 반복되는 것이 무엇일까", "What could repeat within a person?"),
        p(
            "신호가 지속적으로 높거나 낮은 사람의 다른 방문은 그의 누락된 수준을 추정하는 데 유용할 수 있다. 반복되는 생리적 특성과 측정 배율 차이를 이 자료만으로 나눌 수는 없다.",
            "Other visits can help if a person repeatedly has higher or lower enrichment. This experiment cannot separate stable physiology from systematic differences in measurement scale.",
        ),
        p(
            "개인 기록이 조건별 차이를 설명한다는 보장은 없다. 그 질문에는 차이의 양쪽 값을 모두 가려야 한다.",
            "To test prediction of a difference we must hide the two visits defining that difference.",
            "note",
        ),
    )
    cs = r["contrasts"]
    pairrows = []
    for k in cs:
        row = cs[k]
        for method in ("learned", "mean", "zero"):
            pairrows.append(
                [
                    " − ".join(row["held"]) + " · " + name(t, method),
                    num(row["mae"][method], 3),
                    num(row["average_contrast_mae"][method], 3),
                    str(row["sign_matches"][method]) + " / 12",
                ]
            )
    page(
        "contrast",
        ("조건 차이", "Contrasts"),
        ("방향을 맞히는 문제는 달랐다", "A harder question about change"),
        p(
            "운동 차이(BE − BR)를 물을 때는 FE 한 번만 보인다. 아침 식사 차이(BE − FE)에는 BR만 보인다. 이번에는 훈련 자료로 입력과 차이를 각각 중심화하고 계수를 −1에서 1 사이로 제한했다.",
            "Only FE is visible for the exercise contrast (BE − BR). Only BR is visible for the breakfast contrast (BE − FE). We centered both the input and the contrast on training means and bounded the weight between −1 and 1.",
        ),
        table(
            [
                t("예측 대상과 방법", "Target and method"),
                t("시점별 오차", "Point MAE"),
                t("시간평균 오차", "Time-mean MAE"),
                t("방향 일치", "Sign matches"),
            ],
            pairrows,
            t("표 2. 조건 간 차이의 크기와 방향", "Table 2. Magnitude and direction of the contrast"),
        ),
        p(
            "두 질문 모두 학습식이 집단 평균보다 나은 사람은 4명뿐이었다. 평균 절대오차는 각각 0.086, 0.115 증가했다. 점수를 재표집한 범위는 각각 +0.023~+0.157, +0.003~+0.222였다.",
            "Only 4 men improved over the training mean in either task. Mean errors rose by 0.086 and 0.115 pp. The fixed-score resampling intervals were +0.023 to +0.157 and +0.003 to +0.222 pp.",
        ),
        h("변화를 0으로 두는 방법의 한계", "The limits of predicting zero"),
        p(
            "모든 시각에 변화를 0으로 두면 두 과제 모두 절대오차가 가장 작다. 그러나 12개 시점의 부호 있는 차이를 평균한 뒤 증가, 감소, 0 중 하나를 맞혀야 하면 한 사람도 맞히지 못한다.",
            "A zero change at every time gives the smallest absolute errors in both tasks. Yet when we average signed changes over 12 times and count positive, negative and zero as separate directions, it misses everyone.",
        ),
        p(
            "조건별 관측 차이에는 방문 간 변동도 섞여 있다. 개인의 인과 효과나 공복 휴식 조건까지 필요한 상호작용을 추정할 수 없다.",
            "Between-visit variation contributes to the observed contrasts. Individual causal effects and a factorial interaction requiring fasted rest cannot be identified.",
            "note",
        ),
    )
    rows = []
    for a in ("BR", "FE", "BE"):
        row = r["histories"][a]
        for key, label in [("mae", t("수준", "Level")), ("center", t("중심", "Center"))]:
            rows.append(
                [a + " · " + label]
                + [num(row[key][m] if key == "mae" else row[key][m]["mae_min"], 3) for m in LEVELS]
            )
    page(
        "checks",
        ("다른 방문과 한계", "Checks and limits"),
        ("방문을 바꾸어도 남는 경향", "Rotating the omitted visit"),
        table(
            [t("대상", "Target")] + [name(t, k) for k in LEVELS],
            rows,
            t(
                "표 3. 수준 오차는 MPE 퍼센트포인트, 시간 중심 오차는 분",
                "Table 3. Level MAE in MPE percentage points and center MAE in minutes",
            ),
        ),
        p(
            "식후 휴식과 공복 운동에서도 두 입력을 단순 평균하면 수준 오차가 가장 작았다. 두 경우 모두 집단 평균 대비 학습식이 11명에서 나았고 평균 오차는 0.559, 0.673 줄었다.",
            "Raw averaging also gave the lowest level errors for fed rest and fasted exercise. Relative to group means, fitting improved 11 men in each task and reduced MAE by 0.559 and 0.673 pp.",
        ),
        h("이 표본이 말해 주지 않는 것", "What the sample cannot establish"),
        p(
            "작은 남성 표본 하나에서 여러 비교가 학습 참가자를 공유한다. 같은 재표집 인덱스(시드 13147)를 사용했다. 이 범위로 모집단의 신뢰수준이나 다중 검정의 유의성을 주장할 수 없다.",
            "Multiple comparisons share training participants in one small male cohort. We used the same resampling indices with seed 13147. These conditional ranges carry no population coverage or multiplicity claim.",
        ),
        p(
            "다른 두 방문의 수준 복원과 한 방문으로 조건 차이를 예측하는 일은 입력 수가 다르다. 난이도 차이를 개인 생리의 변동성만으로 설명할 수 없다.",
            "Two-visit calibration and one-visit contrast prediction have different input budgets. Individual variability alone cannot explain the difference in difficulty.",
        ),
        p(
            "앞으로는 실제 시간 순서가 있는 다른 집단에서 사전 측정만으로 예측하고 집단 평균, 단순 평균, 변화 없음과 각각 비교해야 한다.",
            "A prospective test needs another cohort, chronological inputs known at prediction time and predeclared comparisons with group means, raw averages and no change.",
            "note",
        ),
    )

    links = [
        anchor(
            "https://doi.org/10.1152/ajpendo.00163.2018",
            "Edinburgh et al. (2018) · 10.1152/ajpendo.00163.2018",
        ),
        anchor(
            "https://doi.org/10.15125/bath-00608", "University of Bath · 10.15125/bath-00608 · CC BY 4.0"
        ),
        plan
        + " · "
        + results
        + " · "
        + repo(SCORE, "tools/evidence/oral_history_summary.json", "집계값", "Group estimates"),
        repo(SCORE, "tools/evidence/oral_history.py", "추정 코드", "Estimation")
        + " · "
        + repo(SCORE, "tools/evidence/oral_history_audit.py", "독립 검산", "Independent audit")
        + " · "
        + repo(SCORE, "tests/test_oral_history.py", "검사", "Tests"),
        repo(
            SCORE,
            "tools/evidence/ORAL_LABEL.md",
            "모의 식사 표식과 실제 추적자의 차이",
            "Limits of the simulated label",
        )
        + " · "
        + repo(SCORE, "tools/evidence/ORAL_REACH.md", "시간 분포 검증", "Timing checks"),
    ]
    page(
        "sources",
        ("재현과 자료", "Reproduction"),
        ("원자료부터 다시 계산하기", "Rebuilding the comparison"),
        p(
            "이미 연구에 쓴 영국 바스대 공개 자료로 36번의 방문, 혈장 추적자 농축도 432개를 재분석했다. 기존의 평균, 분산과 모형의 부적합은 알고 있었다. 점수를 계산하기 전에 계획을 저장했다. 외부 사전등록은 하지 않았다.",
            "This reanalysis used 36 visits and 432 post-dose plasma enrichment measurements in the public Bath archive. Group means, variability and earlier model failures were already known. The plan was saved before scoring, with no external registration.",
        ),
        h("두 번 읽고 두 방식으로 적합했다", "Two reads and two estimators"),
        p(
            "첫 구현은 엑셀과 설명 파일의 무결성, 시각, 단위, 짝과 기저값을 확인한다. 다른 구현은 엑셀 HI~HT 열을 조건별로 읽어 최소제곱으로 적합한다. 세 방문, 두 차이, 짝 교환과 재표집 결과가 집계 파일과 일치했다.",
            "The first implementation verifies the workbook and guide, time labels, units, pairing and baseline. A second reads columns HI through HT by condition and uses a least-squares solver. All targets, contrasts, swaps and resampled ranges matched the aggregate report.",
        ),
        p(
            "검사에는 생성한 자료도 썼다. 제외한 사람의 정답을 바꿔도 예측은 그대로였다. 참가자 순서, 알려진 기울기, 동률, 정의되지 않는 시간 중심도 확인했다. 개인별 행과 예측은 공개하지 않는다.",
            "Tests on generated data verified that changing held-out outcomes left predictions fixed. We also checked reordered people, known slopes, ties and undefined centers. The release contains no participant rows or fold predictions.",
        ),
        p(
            "혈장 농축도는 혈당이나 소변의 포도당 농도가 아니다. 이 결과를 개인별 수치 보정에 쓰지 않았다. 아래 3D 화면은 별도의 가상 인체다.",
            "Plasma enrichment measures a different quantity from glucose concentration in blood or urine. These scores do not calibrate the separate synthetic 3D body.",
            "note",
        ),
        '<ol class="sources">' + "".join("<li>" + x + "</li>" for x in links) + "</ol>",
        actions(
            anchor("../#world/label", t("3D 식사 표식", "3D meal tracer")),
            anchor("../#world/jets/body", t("몸속 여행", "Body explorer")),
            anchor("./residence.html", t("모의 체류 시간", "Simulated residence")),
        ),
    )
    return f'<article lang="{lang}">' + "\n".join(pages) + "</article>"


def signed(v):
    return ("+" if v > 0 else "") + num(v, 3)


def fold_plot(t):
    a = ""
    for j in range(12):
        for k in range(3):
            if not j:
                a += text(14, 60 + k * 28, ("BR", "FE", "BE")[k], INK, 15, "start", 640)
            c = RUST if j == 11 and k == 2 else BLUE if j == 11 else TEAL
            a += rect(65 + 42 * j + (62 if j == 11 else 0), 43 + k * 28, 36, 21, c, 4)
    a += text(284, 24, t("학습 11명", "11 training participants"), TEAL, 15, "middle", 630)
    a += text(592, 24, t("제외 1명", "1 held out"), INK, 15, "middle", 630)
    a += text(635, 73, t("입력", "Use"), BLUE, 14, "start", 630)
    a += text(635, 116, t("숨김", "Hide"), RUST, 14, "start", 630)
    return svg(t("식후 운동을 숨긴 순서", "Training visits and held-out BE"), 680, 128, a)


def pairs_plot(t, m):
    b = ""
    for j, (k, label, c) in enumerate(
        [
            ("pair_matched_mae", t("본인 입력", "Matched"), TEAL),
            ("pair_swapped_mae", t("짝을 바꾼 입력", "Swapped"), RUST),
        ]
    ):
        y = 27 + j * 43
        b += text(10, y + 4, label, INK, 15, "start", 580)
        b += rect(150, y - 12, 400 * m[k] / 1.3, 22, c, 3) + text(
            615, y + 5, num(m[k], 3), c, 17, "middle", 620
        )
    wins = m["pair_wins"]
    ties = m["pair_ties"]
    for i in range(66):
        x = 12 + (i % 33) * 20
        b += rect(
            x, 108 + 24 * (i // 33), 16, 18, TEAL if i < wins else GRID if i < wins + ties else RUST, 2
        )
    b += text(10, 181, t("본인 입력 우세  52", "Matched better  52"), TEAL, 15, "start", 650)
    b += text(480, 181, t("동률  6", "Ties  6"), MUTED, 15, "middle", 650)
    b += text(669, 181, t("바꾼 입력 우세  8", "Swapped better  8"), RUST, 15, "end", 650)
    return svg(t("두 명씩 제외한 뒤 오차 비교", "Paired errors after excluding both people"), 680, 193, b)


LOCAL = """
article{min-width:0}
section{scroll-margin-top:74px}
section .actions{gap:.55rem 1.2rem;margin:.8rem 0}
.actions a{overflow-wrap:anywhere}
.plots{grid-template-columns:minmax(0,1fr);max-width:none}
.plots svg{margin:auto}
.caption{font-size:.86rem;line-height:1.5;color:var(--muted)}
.tabwrap{overflow-x:auto;max-width:100%;min-width:0}
.tabwrap table{display:table}
tbody tr:nth-child(2) :is(td,th){font-weight:400;color:inherit}
td,th{padding:.35rem .3rem}
ol.sources{padding-left:1.32rem;overflow-wrap:anywhere}
.sources li{margin:.26rem 0}
.formula{overflow-wrap:anywhere;line-height:1.68}
.cases,.cases fieldset{border:none;padding:0;margin:.9rem 0 0;min-width:0}
.cases{border:1px solid var(--rule);border-radius:12px;background:#f8fbfb;padding:.85rem .65rem}
.cases legend{padding:0 .3rem;color:var(--muted);font-size:.83rem;font-weight:600}
.cases .switch{position:absolute;width:1px;height:1px;opacity:0}
.switch+label{display:inline-block;padding:.41rem .65rem;margin:.18rem .1rem .04rem;cursor:pointer;border:1px solid #c1d5d6;border-radius:7px;color:var(--ink);line-height:1.35;font-weight:530;font-size:.86rem;background:white}
.switch:checked+label{background:var(--green);border-color:var(--green);color:white}
.switch:focus-visible+label{outline:3px solid #cc6a26;outline-offset:1px}
.cases figure,.case{display:none}
.cases figure{margin:.83rem 0 .18rem}
.cases .plots{grid-template-columns:minmax(0,384fr) minmax(0,266fr);gap:1.3rem}
.cases .plots svg{min-width:0}
.cases .plots svg+svg{border-left:1px solid var(--rule);padding-left:.4rem}
.cases figcaption{margin:.5rem .3rem;color:var(--ink);font-weight:600}
@media screen and (max-width:720px){
 section{padding:23px 14px}
 .folio,footer{letter-spacing:0;font-size:.74rem}
 .plots{overflow-x:auto;max-width:100%;margin-inline:0;scrollbar-width:thin}
 .plots svg{min-width:535px}
 .tabwrap table{min-width:490px;font-size:.83rem}
 .cases{padding-inline:.4rem}
 .cases .plots{grid-template-columns:minmax(0,1fr);gap:1rem}
 .cases .plots svg{max-width:435px}
 .cases .plots svg+svg{border:0;border-top:1px solid var(--rule);max-width:300px;padding:.6rem 0 0}
 .switch+label{font-size:.79rem;padding:.47rem .45rem}
}
@media print{
 :root{font-size:13.1pt;line-height:1.58}
 section:nth-child(4){font-size:12.4pt;line-height:1.53}
 section:is(:nth-child(3),:nth-child(5)){font-size:11.65pt;line-height:1.49}
 section:nth-child(3) .plots svg{max-height:30mm}
 section:nth-child(5) table{font-size:10.2pt}
 h1{font-size:23.2pt;margin:1rem 0 .78rem}
 h2{font-size:15.4pt;margin:1rem 0 .48rem}
 .lead{font-size:12.5pt;line-height:1.52}
 .cases,.cases fieldset{margin:0;padding:0;border:none;background:white}
 .cases legend,.switch+label,.switch{display:none}
 .plots svg{max-height:72mm}
 .tabwrap{flex-shrink:0;overflow:visible}
 table{font-size:10.8pt}
 .sources{font-size:11.7pt;line-height:1.52}
 .formula,.note{margin:.8rem 0}
 .cases figcaption{font-size:11.2pt}
}
"""


def render():
    report = load()
    if (
        report["histories"]["BE"]["matching"]["pair_wins"] != 52
        or any(row["learned_gain"] or not row["calibration_gain"] for row in report["histories"].values())
        or any(row["contrast_gain"] for row in report["contrasts"].values())
    ):
        raise ValueError("Update the interpretation")
    extra = "\n".join(
        f'.switch[value="{k}"]:checked~[data-{attr}="{k}"]' + "{display:block}"
        for attr, keys in [("task", TASKS), ("model", (*LEVELS, "zero"))]
        for k in keys
    )
    articles = "\n".join(edition(lang, report) for lang in ("ko", "en"))
    articles = articles.replace("<table>", '<div class="tabwrap" tabindex="0"><table>').replace(
        "</table>", "</table></div>"
    )
    articles = articles.replace('<div class="plots">', '<div class="plots" tabindex="0">')
    return (
        head(TITLE).replace("</style>", CSS + LOCAL + extra + "</style>") + articles + "\n</body></html>\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    if parser.parse_args().write:
        PAGE.write_text(render(), encoding="utf-8")
    elif PAGE.read_text(encoding="utf-8") != render():
        raise SystemExit("Rebuild visits.html with --write")
