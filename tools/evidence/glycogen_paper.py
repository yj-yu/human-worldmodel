"""Render the bilingual postprandial liver glycogen report from group summaries only."""

from __future__ import annotations

import argparse
import json
from html import escape
from math import exp
from pathlib import Path

if __package__:
    from .study_layout import head, num, table
else:
    from study_layout import head, num, table


HERE = Path(__file__).resolve().parent
PAGE = HERE.parents[1] / "docs" / "research" / "glycogen.html"
BASE = "https://github.com/yj-yu/human-worldmodel/blob/"
REVISION = "d9ac88fd9d7f2a627bafc05340313e3ecfc5b9a2"
TITLE = "식후 간 글리코겐 변화 · Liver glycogen after two meals"
TEAL, RUST, INK = "#00776b", "#ad491d", "#163344"


def signed(value, digits=3):
    if abs(value) < 0.5 * 10**-digits:
        return "≈0"
    return ("+" if value > 0 else "") + num(value, digits)


def chart(title, height, content, caption):
    return (
        f'<figure><svg viewBox="0 0 510 {height}" role="img" aria-label="{escape(title)}">'
        f"<title>{escape(title)}</title>{''.join(content)}</svg><figcaption>{caption}</figcaption></figure>"
    )


def label(x, y, text, anchor="start", color=INK, bold=False):
    weight = "650" if bold else "400"
    return (
        f'<text x="{x:.2f}" y="{y}" text-anchor="{anchor}" style="fill:{color};font-weight:{weight}">'
        f"{escape(str(text))}</text>"
    )


def trajectory(t, data, key):
    """Plot only the released times. Connect model values but leave observations separate."""
    means = key == "windows"
    morning = key == "breakfast"
    record = data[key]
    times = record["time"]
    lower, upper, end = (0, 100, 600) if morning else ((0, 70, 480) if means else (-10, 80, 480))

    def x(time):
        return 40 + 450 * time / end

    def y(value):
        return 220 - (value - lower) * 157 / (upper - lower)

    items = [
        f'<circle cx="20" cy="14" r="4" fill="{INK}"/>',
        label(31, 19, t("관측 평균", "Observed")),
        f'<path d="M150 14h24" stroke="{TEAL}" stroke-width="2.7"/>',
        label(180, 19, t("흡수 후 지연", "Delayed uptake"), color=TEAL),
        f'<path d="M338 14h24" stroke="{RUST}" stroke-width="2.3" stroke-dasharray="6 3"/>',
        label(370, 19, t("누적 흡수", "Cumulative"), color=RUST),
        label(40, 49, t("간 글리코겐 변화", "Liver glycogen change") + "  ·  mmol/L", color=INK, bold=True),
    ]
    if not morning:
        for a, b in data["windows"]["limits"]:
            items.append(
                f'<rect x="{x(a):.2f}" y="63" width="{x(b) - x(a):.2f}" height="157" fill="#edf5f3"/>'
            )
    for v in range(0, upper + 1, 20):
        items.append(f'<path class="{"origin" if v == 0 else "grid"}" d="M40 {y(v):.2f}h450"/>')
        items.append(label(32, y(v) + 4, v, "end"))
    ticks = range(0, end + 1, 120)
    for minute in ticks:
        items.append(label(x(minute), 241, minute, "middle"))
    items.append(
        label(265, 265, t("첫입부터 지난 시간 (분)", "Minutes since the start of the meal"), "middle")
    )
    for model, color, dash in (("accumulation", RUST, "7 4"), ("uptake", TEAL, "none")):
        coords = [(x(m), y(v)) for m, v in zip(times, record["predictions"][model])]
        points = " ".join(f"{a:.2f},{b:.2f}" for a, b in coords)
        items.append(
            f'<polyline fill="none" stroke="{color}" stroke-width="2.3" stroke-linejoin="round" stroke-dasharray="{dash}" points="{points}"/>'
        )
        for a, b in coords:
            items.append(f'<circle cx="{a:.2f}" cy="{b:.2f}" r="2.5" fill="{color}"/>')
    for minute, value in zip(times, record["delta"]):
        a, b = x(minute), y(value)
        items.append(
            f'<circle cx="{a:.2f}" cy="{b:.2f}" r="4.7" fill="{INK}" stroke="white" stroke-width="1.4"/>'
        )
        if means:
            items.append(label(a, b + (21 if value < 30 else -12), num(value, 1), "middle", INK, True))

    if means:
        title = t(
            "저녁 네 구간에서 관측한 변화와 두 모형의 예측",
            "Measured and predicted changes across four dinner windows",
        )
        caption = t(
            "그림 1. 음영마다 네 시점의 평균을 표시했다. 숫자는 관측 변화량이고 선은 구간별 예측을 잇는다.",
            "Figure 1. Each shaded window contains four times. Labels show measured changes. Lines connect mean predictions.",
        )
    elif morning:
        title = t("아침 식후 관측값과 모형 적합", "Morning observations and fits")
        caption = t(
            "그림 2. 아침의 식전 기준과 식후 여덟 값이다. 선은 같은 시각에 계산한 값을 잇는다. 첫 120분 사이에는 관측값이 없다.",
            "Figure 2. Morning baseline and eight later means. Lines join fitted values at matching times. There are no samples between 0 and 120 minutes.",
        )
    else:
        title = t("저녁의 열여섯 시점과 모형 예측", "All sixteen dinner means and predictions")
        caption = t(
            "그림 4. 음영은 측정 구간이다. 선은 측정 시각의 예측을 이었다. 구간 사이는 측정 공백이다.",
            "Figure 4. Lines connect predictions at the available times. Measurements are confined to the shaded windows.",
        )
    return chart(title, 275, items, caption)


def pulse(t, fits):
    gain = fits["uptake"]["gain"]
    tau = fits["uptake"]["tau"]
    constant = fits["accumulation"]["gain"]

    def x(minute):
        return 42 + 440 * minute / 480

    def y(delta):
        return 132 - 118 * delta

    coords = " ".join(f"{x(m):.2f},{y(gain * m / tau * exp(1 - m / tau)):.2f}" for m in range(481))
    mid = x(tau)
    peak = y(gain)
    items = [
        label(
            42, 17, t("흡수 1 g당 변화", "Change per gram absorbed") + "  ·  mmol/L", color=INK, bold=True
        ),
        f'<path class="origin" d="M42 132h440"/>',
        f'<path stroke="{TEAL}" stroke-width="1.2" stroke-dasharray="2 3" d="M{mid:.2f} 132 V{peak:.2f}"/>',
        f'<path stroke="{RUST}" stroke-width="2" stroke-dasharray="7 4" d="M42 {y(constant):.2f}h440"/>',
        f'<polyline fill="none" stroke="{TEAL}" stroke-width="2.6" points="{coords}"/>',
        f'<circle cx="{mid:.2f}" cy="{peak:.2f}" r="4.1" fill="{TEAL}"/>',
        label(mid, peak - 10, t(f"{tau}분", f"{tau} min"), "middle", TEAL, True),
        label(476, y(constant) - 7, t("누적", "Cumulative"), "end", RUST, True),
        label(382, 120, t("흡수 후 지연", "Delayed uptake"), "middle", TEAL, True),
    ]
    for minute in range(0, 481, 120):
        items.append(label(x(minute), 150, minute, "middle"))
    for value in (0, 0.4, 0.8):
        items.append(label(33, y(value) + 4, value, "end"))
    items.append(label(262, 170, t("흡수 후 시간 (분)", "Minutes since absorption"), "middle"))
    return chart(
        t("흡수된 1 g에 대한 두 반응", "Two predicted responses to one gram absorbed"),
        177,
        items,
        t(
            "그림 3. 한 번에 1 g이 흡수된 경우의 계산이다. 한 끼의 정점은 흡수가 이어지는 동안 더 늦어질 수 있다.",
            "Figure 3. Model responses to one gram at once. A meal can peak later as absorption continues.",
        ),
    )


def edition(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    def p(ko, en, style=""):
        return f'<p class="{style}">{t(ko, en)}</p>'

    def h(ko, en):
        return f"<h2>{t(ko, en)}</h2>"

    def link(path, ko, en):
        return f'<a href="{path}">{t(ko, en)}</a>'

    def source(name, ko, en, revision=REVISION):
        return link(BASE + revision + "/tools/evidence/" + name, ko, en)

    pages = []

    def page(title, *parts):
        pages.append(
            f'<section><div class="folio"><span>HWM / 38 · GLYCOGEN</span><span>{title}</span></div>'
            + "\n".join(parts)
            + f"<footer><span>Human Worldmodel · {t('연구 초안', 'Research draft')}</span><span>{len(pages) + 1} / 6</span></footer></section>"
        )

    windows, dinner, am = (data[k] for k in ("windows", "dinner", "breakfast"))
    fits = data["fits"]
    scores = windows["scores"]
    slow = num(scores["uptake"]["mae"])
    step = num(scores["accumulation"]["mae"])
    diff = signed(data["primary_difference"], 2)
    late = signed(windows["predictions"]["uptake"][-1] - windows["delta"][-1], 2)
    portion = num(data["specs"]["breakfast"]["amount"], 1)
    baseline = num(dinner["baseline"])
    error16 = num(dinner["scores"]["uptake"]["mae"])
    first = num(dinner["time"][0], 0)
    bump = signed(dinner["delta"][0], 2)
    page(
        t("핵심 결과", "Findings"),
        "<h1>"
        + t(
            "아침에 배운 간 글리코겐 변화로 저녁을 예측할 수 있을까?",
            "Can a morning model predict liver glycogen after dinner?",
        )
        + "</h1>",
        p(
            "식후 간에 쌓이는 글리코겐은 시간이 흐르면 다시 줄어든다. 서로 다른 두 연구의 액상식을 비교하니, 흡수한 양에 비례해 계속 쌓인다고 가정했을 때보다 증가분이 줄어들 수 있게 했을 때 저녁 예측이 더 가까웠다.",
            "Liver glycogen rises after a meal and can fall again. Across two liquid meal studies, a model allowing the increase to fade tracked the dinner response more closely than a model of cumulative storage.",
            "lead",
        ),
        trajectory(t, data, "windows"),
        h("저녁에 계수를 다시 맞추지 않았다", "One test with the morning coefficients fixed"),
        p(
            f"공복 뒤 아침을 먹은 8명의 평균으로 모형을 맞췄다. 다른 연구의 7명이 저녁을 먹은 뒤 네 구간에서 평균절대오차는 지연 모형 {slow}, 누적 모형 {step} mmol/L였다. 차이는 {diff} mmol/L다.",
            f"We fit the mean of eight adults after breakfast following an overnight fast. In seven adults from a separate dinner study, mean absolute error across four windows was {slow} for delayed uptake and {step} mmol/L for accumulation. The difference was {diff} mmol/L.",
        ),
        p(
            f"마지막 구간의 오차는 {late} mmol/L였다. 측정값이 떨어지는 속도를 따라가지 못했다. 이 결과는 집단 평균에 대한 한 번의 비교다.",
            f"The model missed the late decline by {late} mmol/L. This is one comparison of group means. Individual accuracy is unknown.",
            "note",
        ),
        p(
            "공개 자료 재분석 · 미투고 · 동료 심사 전",
            "Reanalysis of public data · Unsubmitted · Before peer review",
        ),
    )

    page(
        t("두 식사", "Two meals"),
        "<h1>" + t("무엇을 측정했나", "What was measured?") + "</h1>",
        p(
            "두 연구 모두 탄소-13 자기공명 분광법으로 간 글리코겐을 측정했다. 단위는 간 1 L당 글루코실 잔기의 mmol이다. 각 연구에서 식전 농도를 뺀 변화량을 비교했다.",
            "Both studies used carbon-13 magnetic resonance spectroscopy. We compared changes from each study’s own premeal concentration in millimoles of glucosyl units per litre of liver.",
            "lead",
        ),
        trajectory(t, data, "breakfast"),
        h("아침 · Taylor 등 (1996)", "Breakfast · Taylor et al. (1996)"),
        p(
            f"연구 A의 그림 3에서 식전 207과 이후 여덟 평균을 읽었다. 824 kcal의 67.3%를 4 kcal/g으로 환산해 탄수화물 {portion} g으로 정했다. 같은 시각의 집단 평균은 최고 296 mmol/L였다. 사람마다 다른 시각에 나타난 최고치를 평균한 값은 316 mmol/L였다.",
            f"We read a baseline of 207 and eight later means from study A, figure 3. At 4 kcal/g, 67.3% of 824 kcal gives {portion} g of carbohydrate. The highest group mean was 296 mmol/L. Averaging individual maxima, which occur at different times, gave 316 mmol/L.",
        ),
        h("저녁 · Krssak 등 (2004)", "Dinner · Krssak et al. (2004)"),
        p(
            f"프로토콜 A에서 내당능이 정상인 7명은 아침과 점심을 먹고 17시에 탄수화물 83.6 g을 섭취했다. 공개 자료의 식전 두 평균으로 기준 {baseline} mmol/L를 정했다. 원문은 275를 보고했다. 식후 관측값은 학습에 쓰지 않았다.",
            f"Seven glucose-tolerant adults in protocol A had 83.6 g of carbohydrate at 17:00 after breakfast and lunch. Two premeal means gave a baseline of {baseline} mmol/L. The paper reported 275. All postmeal readings were reserved for evaluation.",
        ),
    )
    tau = fits["uptake"]["tau"]
    gain = num(fits["uptake"]["gain"], 5)
    step_gain = num(fits["accumulation"]["gain"], 5)
    intake_gain = num(fits["intake"]["gain"], 5)
    page(
        t("방법", "Methods"),
        "<h1>" + t("흡수된 한 그램의 시간표", "A clock for each gram absorbed") + "</h1>",
        p(
            "전신 모형이 탄수화물을 먹고 위에서 소장으로 보내는 과정을 분마다 계산한다. 한 번에 흡수한 양마다 증가했다가 사라지는 반응을 하나씩 더했다. 흡수가 계속되면 여러 반응이 겹친다.",
            "The simulator follows intake, gastric emptying and intestinal uptake each minute. Every minute of absorption contributes a response that rises and fades. We sum the overlapping responses.",
            "lead",
        ),
        '<div class="formula"><b>ΔC(s) = c · u · (s / τ) · exp(1 − s / τ)</b>'
        + p(
            f"u는 한 분 동안 흡수한 양(g), s는 그 분의 중간부터 지난 시간(분)이다. 단일 반응은 τ = {tau}분에 정점에 이른다. c는 1 g당 {gain} mmol/L다.",
            f"For u grams absorbed in one minute, s is the time since the midpoint of that minute. A single response peaks at τ = {tau} min. Its scale c is {gain} mmol/L per gram.",
        )
        + "</div>",
        pulse(t, fits),
        h("아침 자료로 정한 계수", "Fitting on the morning data"),
        p(
            "절편은 0으로 고정했다. 15분부터 480분까지 τ를 1분씩 바꾸고, 각 τ에서 음수가 아닌 c를 최소제곱법으로 구했다. 아침의 여덟 시점에 같은 가중치를 주고 제곱오차 합이 가장 작은 조합을 골랐다. 동률이면 더 작은 τ를 택했다.",
            "We fixed the intercept at zero. For each integer delay from 15 to 480 min we fit a nonnegative c by least squares. We chose the lowest sum of squared errors across eight equally weighted morning times. Ties favour the shorter delay.",
        ),
        h("양과 시각의 영향 구분하기", "Separating dose from timing"),
        p(
            f"누적 모형은 지금까지 흡수한 g에 {step_gain}을 곱한다. 섭취 지연 모형은 실제로 삼킨 시각부터 위 식을 적용한다. 이때 τ는 {fits['intake']['tau']}분, c는 {intake_gain}이다. 식전 수준을 유지하거나 아침 예측을 그대로 복사하는 경우도 비교했다.",
            f"The cumulative model multiplies absorbed grams by {step_gain}. The delayed intake model starts the same response at ingestion, with τ of {fits['intake']['tau']} min and c of {intake_gain}. Other controls hold the baseline or replay the fitted morning curve.",
        ),
        h("저녁으로 옮길 때", "Applying the fit to dinner"),
        p(
            "두 끼 모두 섭취 시간 10분, 혈당지수는 아침 1.00, 저녁 0.65로 가정했다. 두 실행은 각각 빈 소화관에서 시작했다. 식전 기준만 바꾸므로 점심의 잔여 흡수량은 반영하지 못한다. 식후 혈당, 인슐린, 간 측정치는 입력하지 않았다.",
            "We assumed ten minutes per meal and glycaemic indices of 1.00 and 0.65 for breakfast and dinner. Each run started with an empty gut. The premeal level cannot capture residual uptake from lunch. No postmeal glucose, insulin or liver measurements entered the prediction.",
        ),
    )

    rows = []
    for i, (lo, hi) in enumerate(windows["limits"]):
        measured = windows["delta"][i]
        prediction = windows["predictions"]["uptake"][i]
        rows.append(
            (
                f"{lo}–{hi}",
                num(measured),
                num(windows["predictions"]["accumulation"][i]),
                num(prediction),
                signed(prediction - measured, 2),
            )
        )
    page(
        t("예측의 한계", "Missed changes"),
        "<h1>" + t("저녁의 첫 하락과 늦은 감소", "An early dip and a late decline") + "</h1>",
        trajectory(t, data, "dinner"),
        p(
            f"첫 측정은 약 {first}분에 식전보다 {abs(dinner['delta'][0]):.2f} mmol/L 낮았다. 양수 반응만 더하는 이 모형은 식전보다 낮은 농도를 예측할 수 없다. 식후 60분의 관측값은 없다.",
            f"At about {first} min the group change was {bump} mmol/L. A sum of positive responses cannot fall below baseline. No sample was available at 60 min.",
        ),
        table(
            t(
                ("시간 (분)", "관측", "누적", "지연", "지연 오차"),
                ("Min", "Observed", "Cumulative", "Delayed", "Error"),
            ),
            rows,
            t(
                "표 1. 저녁의 구간별 변화와 예측에서 관측을 뺀 값 (mmol/L)",
                "Table 1. Dinner changes and delayed prediction minus observation (mmol/L)",
            ),
        ),
        p(
            "분 단위 예측을 선형 보간해 관측 시각에 맞췄다. 각 구간에서 네 값의 평균을 구한 뒤 예측과 관측의 차이를 계산했다. 그 절댓값 네 개를 평균한 값이 주 지표다.",
            "We linearly interpolated minute predictions to the recorded times. We averaged four values per window, then subtracted the observed mean. Our primary score averages the absolute values of those four differences.",
        ),
        p(
            f"네 구간의 부호 있는 오차를 평균하면 {signed(scores['uptake']['bias'], 2)} mmol/L다. 중간 두 구간의 과소 추정과 마지막 과대 추정이 상쇄됐다. 16시점에서 직접 계산한 평균절대오차는 {error16} mmol/L다.",
            f"Underestimates in the middle offset the late overestimate. Mean signed error was {signed(scores['uptake']['bias'], 2)} mmol/L. Scoring all 16 times separately gave a mean absolute error of {error16} mmol/L.",
            "note",
        ),
    )
    models = {
        "flat": t("식전 유지", "Baseline"),
        "accumulation": t("누적 흡수", "Cumulative"),
        "uptake": t("흡수 후 지연", "Delayed uptake"),
        "intake": t("섭취 후 지연", "Delayed intake"),
        "same_curve": t("아침 복사", "Morning replay"),
    }
    comparison = [
        (
            name,
            num(am["scores"][key]["mae"]),
            num(s["mae"]),
            num(s["rmse"]),
            num(dinner["scores"][key]["mae"]),
        )
        for key, name in models.items()
        for s in [scores[key]]
    ]
    changes = {
        "breakfast150": t("아침 150 g", "Breakfast 150 g"),
        "dinner5": t("저녁 5분", "Dinner 5 min"),
        "dinner20": t("저녁 20분", "Dinner 20 min"),
        "dinner_fast": t("저녁 GI 1", "Dinner GI 1"),
        "breakfast_mixed": t("아침 GI 0.65", "Breakfast GI 0.65"),
        "supplement": t("아침 5점 교체", "Swap 5 means"),
        "lower_start": t("저녁 기준 −5", "Baseline −5"),
        "higher_start": t("저녁 기준 +5", "Baseline +5"),
    }
    cases = [
        (
            name,
            *(
                num(data["sensitivity"][key]["scores"][m]["mae"])
                for m in ("accumulation", "uptake", "intake")
            ),
        )
        for key, name in changes.items()
    ]
    page(
        t("추가 비교", "Other comparisons"),
        "<h1>" + t("가정을 하나씩 바꿔도 같은가?", "What if an assumption changes?") + "</h1>",
        table(
            t(("모형", "아침", "저녁", "RMSE", "16시점"), ("Model", "AM", "PM", "RMSE", "16 times")),
            comparison,
            t("표 2. 다섯 모형의 오차 (mmol/L)", "Table 2. Errors for five models (mmol/L)"),
        ),
        p(
            "아침은 적합 오차, 저녁은 네 구간의 예측 오차다. RMSE는 저녁 네 구간의 평균제곱오차의 제곱근다. 나머지 열은 평균절대오차다. 아침을 복사한 모형은 저녁에 먹은 양과 성분을 무시한다.",
            "AM is the morning fit. PM scores the four dinner windows. RMSE is root mean squared error for those windows. Other columns give mean absolute error. Replaying the morning curve ignores the dinner dose and composition.",
        ),
        table(
            t(
                ("바꾼 가정", "누적 흡수", "흡수 후 지연", "섭취 후 지연"),
                ("Change", "Cumulative", "Uptake lag", "Intake lag"),
            ),
            cases,
            t(
                "표 3. 가정을 하나씩 바꾼 저녁 네 구간의 평균절대오차 (mmol/L)",
                "Table 3. Dinner mean absolute error after one change (mmol/L)",
            ),
        ),
        p(
            f"GI는 혈당지수다. 아침의 처음 다섯 값을 공개 보충자료 S1로 교체했다. 원그림에서 읽은 값과의 최대 차이는 {num(data['overlap_discrepancy'], 3)} mmol/L였다. 마지막 두 행은 저녁의 기준 농도를 5 mmol/L씩 옮겼다.",
            f"GI denotes glycaemic index. We replaced the first five morning values with readings from supplement S1. The largest discrepancy was {num(data['overlap_discrepancy'], 3)} mmol/L. The last two rows shift the dinner baseline by 5 mmol/L.",
        ),
        p(
            "여덟 경우 모두 흡수 후 지연의 오차가 가장 작았다. 같은 자료에 가정을 달리한 결과이므로 이 범위에서 모집단 신뢰구간을 구할 수 없다.",
            "Delayed uptake had the smallest error in all eight cases. These alternative assumptions on the same data give no population confidence interval.",
            "note",
        ),
    )
    sources = [
        link(
            "https://doi.org/" + data["source"][2],
            "König · Bulik · Holzhütter (2012) · Dataset S1 · CC BY",
            "König · Bulik · Holzhütter (2012) · Dataset S1 · CC BY",
        ),
        link(
            "https://doi.org/" + data["source"][0],
            "Taylor 등 (1996) · 표 I, 그림 3",
            "Taylor et al. (1996) · Table I, Fig. 3",
        ),
        link(
            "https://doi.org/" + data["source"][1],
            "Krssak 등 (2004) · 그림 3A",
            "Krssak et al. (2004) · Fig. 3A",
        ),
        source("GLYCOGEN_PLAN.md", "사전 분석 계획", "Analysis plan", data["plan"]),
        source("GLYCOGEN.md", "재현 절차와 원문 링크", "Methods and provenance"),
        source("glycogen_transfer.py", "학습과 검증 코드", "Fit and evaluation code"),
        source("glycogen_transfer_results.json", "측정값과 모형 출력", "Means and predictions"),
    ]
    page(
        t("해석과 출처", "Interpretation and sources"),
        "<h1>" + t("이 비교로 알 수 있는 범위", "What this comparison can tell us") + "</h1>",
        p(
            "식사 정보를 반영한 완만한 상승과 감소가 다른 액상식의 평균 경로를 따라갔다. 같은 일곱 명의 반복 측정이어서 개인별 예측 성능이나 인과관계까지 판단할 수 없다.",
            "A gradual rise and fall informed by the meal tracked a second group trajectory. Repeated measures on the same seven adults cannot establish individual accuracy or causation.",
            "lead",
        ),
        h("남은 불확실성", "Sources of uncertainty"),
        p(
            "식사량, 시간대, 이전 식사와 식전 저장량이 함께 달라졌다. 저녁 원문은 16시부터 16시 30분까지 식전 측정을 기술한다. S1의 두 값은 식사 약 27분, 12분 전이다. 시각을 보정하지 않았다.",
            "Dose, time of day, earlier meals and baseline stores changed together. The dinner paper describes baseline sampling from 16:00 to 16:30. S1 places the means 27 and 12 minutes before dinner. We retained the recorded times.",
        ),
        p(
            "이 모형은 여러 끼를 선형으로 더하며 포화, 운동 중 소모, 공복 중 감소를 다루지 않는다. 저장 변화는 혈당과 소변 계산으로 되돌아가지 않는다. 고형 간식이나 과량 섭취 후의 수치는 검증되지 않았다.",
            "Meals add linearly. Saturation, exercise use and fasting depletion are absent. Storage estimates do not feed back into blood or urine. Solid snacks and large doses remain untested.",
        ),
        h("다음 실험", "Next experiment"),
        p(
            "한 사람이 서로 다른 양과 시간에 먹는 날을 반복 측정해 첫 한 시간과 늦은 감소를 확인할 필요가 있다. 별도 연구를 남겨 두고 포화 모형의 예측 개선을 평가할 수 있다.",
            "Repeated doses and meal times within participants could resolve the first hour and the late decline. A further study held out in full could test whether a saturating model helps.",
        ),
        h("원자료와 코드", "Sources and code"),
        p(
            "S1의 두 계열에서 평균을 선택해 식전 값을 빼고 구간별로 평균했다. 소수점은 도표 판독값을 보존한다.",
            "We selected group means from two S1 series, subtracted baselines and averaged windows. Extra digits reflect digitization.",
        ),
        '<div class="links">' + "".join("<div>" + s + "</div>" for s in sources) + "</div>",
        p(
            "AI 보조 탐색 분석이다. 원 논문의 결론을 알고 있었고 저녁 농도 추출 전에 계획을 기록했다. 등록기관 사전등록은 하지 않았다. 의학적 판단에는 쓸 수 없다.",
            "AI-assisted exploratory work. We knew the published findings and logged the plan before extracting dinner concentrations. No registry preregistration or clinical use.",
            "note",
        ),
        '<div class="actions">'
        + link("./", "연구 목록으로", "Research index")
        + link("../#world/liver/glycogen", "글리코겐 과립 열기 ↗", "Open the granule ↗")
        + "</div>",
    )
    return f'<article lang="{lang}">' + "\n".join(pages) + "</article>"


CSS = """
figure{margin:.9rem auto;width:min(100%,588px)}
svg text{font-size:13px}
.links{display:grid;grid-template-columns:1fr 1fr;gap:.32rem 1rem;font-size:.89rem;padding:.45rem 0}
.links div:first-child{grid-column:1 / -1}
section:nth-child(4) tbody tr:last-child *{background:#fff3e9;color:#843c16}
section:nth-child(5) table:first-of-type tbody tr:nth-child(3) *{background:var(--wash);color:var(--green);font-weight:650}
figure svg text{font-size:14px}
@media screen and (max-width:540px){figure svg text{font-size:16px}}
article[lang=en] h1{letter-spacing:-.034em}
@media(max-width:540px){
 .links{grid-template-columns:1fr}
 figure{width:calc(100% + 20px);margin-inline:-10px}
 .folio{font-size:.7rem;letter-spacing:0}
 th,td{font-size:clamp(11px,3.25vw,14px)}
}
@media print{
 :root{font-size:12.3pt;line-height:1.5}
 section{min-height:262mm}
 section:first-child .lead{font-size:13.6pt}
 figure{width:158mm;margin-block:1.1rem}
 figure svg{overflow:visible}
 p,figcaption{orphans:2;widows:2}
}
"""


def render():
    data = json.loads((HERE / "glycogen_transfer_results.json").read_text(encoding="utf-8"))
    return (
        head(TITLE).replace("</style>", CSS + "</style>")
        + "\n".join(edition(data, lang) for lang in ("ko", "en"))
        + "\n</body></html>\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    flags = parser.add_mutually_exclusive_group(required=True)
    flags.add_argument("--check", action="store_true")
    flags.add_argument("--write", action="store_true")
    args = parser.parse_args()
    value = render()
    if args.write:
        PAGE.write_text(value, encoding="utf-8")
    elif PAGE.read_text(encoding="utf-8") != value:
        raise SystemExit(f"Update {PAGE.name}")
