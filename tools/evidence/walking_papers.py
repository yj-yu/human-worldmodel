"""Render the paired meals and withheld incline studies from aggregate artifacts."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

if __package__:
    from .study_layout import head, num, table
else:
    from study_layout import head, num, table

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PAGES = ROOT / "docs/research"
BASE = "https://github.com/yj-yu/human-worldmodel/blob/"
REV = {
    "sitting": "a052049b66956a67745c6e3f92902e7e499971b5",
    "incline": "6e7f308dedbbb30d0265a09eef94c760e10797bd",
}
TITLE = {
    "sitting": "걷기 휴식과 인슐린 · Walking breaks and insulin",
    "incline": "오르막에서 무릎 각도 예측 · Knee flexion on a withheld slope",
}


def interval(values, digits=2):
    return (
        "–".join([num(v, digits) for v in values])
        if all(v >= 0 for v in values)
        else "[" + ", ".join(num(v, digits) for v in values) + "]"
    )


def chart(rows, lo, hi, ticks, unit, description):
    def x(value):
        return 158 + 418 * (value - lo) / (hi - lo)

    height = 48 * len(rows) + 54
    lines = [f'<svg class="effect" viewBox="0 0 595 {height}" role="img" aria-label="{description}">']
    for tick in ticks:
        lines.append(
            f'<path d="M{x(tick)} 6V{height - 40}" stroke="{"#47727c" if tick == 0 else "#cbdadb"}"/>'
            f'<text x="{x(tick)}" y="{height - 15}" text-anchor="middle">{num(tick, 0)}{unit}</text>'
        )
    for i, (label, (v, a, b), color) in enumerate(rows):
        y = 29 + i * 48
        lines.append(
            f'<text x="1" y="{y + 5}">{label}</text>'
            f'<path d="M{x(a):.2f} {y}H{x(b):.2f} M{x(a):.2f} {y - 6}v12 M{x(b):.2f} {y - 6}v12" stroke="{color}" stroke-width="2"/>'
            f'<circle cx="{x(v):.2f}" cy="{y}" r="6" fill="{color}"/>'
        )
    return "".join(lines) + "</svg>"


def figure(art, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    ms = art["endpoints"]
    rows = []
    for key, label in [("insulin", t("인슐린", "Insulin")), ("glucose", t("혈당", "Glucose"))]:
        vals = ms[key]["metrics"]
        for metric, source, color in [
            ("observed_percent", t("실측", "data"), "#006960"),
            ("model_percent", t("모델", "model"), "#af4819"),
        ]:
            rows.append((label + " · " + source, vals[metric], color))
    caption = t(
        "앉은 날과 비교한 걷는 날의 6시간 총면적 변화",
        "Change in six-hour total area compared with the seated day",
    )
    return (
        "<figure>"
        + chart(rows, -40, 5, [-40, -30, -20, -10, 0], "%", caption)
        + f"<figcaption>{caption}</figcaption></figure>"
    )


def cycle(lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    source = ROOT / "src/human_worldmodel/studio3d/assets/hwm_incline_data.js"
    data = json.loads(source.read_text().split("InclineData = ", 1)[1].split(";", 1)[0])
    controls = []
    panels = []
    for i, (ndx, name) in enumerate([(0, "2.88"), (1, "3.60"), (2, "4.32")]):
        rid = f"{lang}-pace-{i}"
        controls.append(
            f'<input type="radio" id="{rid}" name="{lang}-pace" {"checked" if i == 2 else ""}><label for="{rid}">{name} km/h</label>'
        )
        title = t(f"{name} km/h의 무릎 각도", f"Knee flexion at {name} km/h")
        items = [f'<svg class="effect" viewBox="0 0 594 268" role="img" aria-label="{title}">']
        for angle in [0, 20, 40, 60]:
            y = 228 - angle * 2.9
            items.append(
                f'<path d="M45 {y}H567" stroke="#bdd3d9"/><text x="33" y="{y + 6}" text-anchor="end">{angle}°</text>'
            )
        for phase in [0, 25, 50, 75, 100]:
            items.append(f'<text x="{45 + phase * 5.2}" y="258" text-anchor="middle">{phase}%</text>')
        for j, (ink, dash) in enumerate([("#607783", "3 5"), ("#006960", "none"), ("#af4819", "10 6")]):
            group = data["groups"][ndx * 3 + j]
            ys = group["series"][1]
            d = " ".join(f"{45 + idx * 5.2:.2f},{228 - v * 2.9:.2f}" for idx, v in enumerate(ys + ys[:1]))
            items.append(
                f'<polyline points="{d}" fill="none" stroke="{ink}" stroke-width="3.4" stroke-dasharray="{dash}"/>'
            )
        panels.append(
            f'<figure class="cycle p{i}">'
            + "".join(items)
            + "</svg><figcaption>"
            + title
            + " · "
            + t("발뒤꿈치 접촉에서 다음 접촉까지", "heel strike to heel strike")
            + "</figcaption></figure>"
        )
    return (
        '<div class="toggle">'
        + "".join(controls)
        + '<div class="curve-key"><span>··· 0°</span><span>━ 5°</span><span>┄ 10°</span></div>'
        + "".join(panels)
        + "</div>"
    )


def edition(name, data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    def p(ko, en, style=""):
        return f'<p class="{style}">{t(ko, en)}</p>'

    def h(ko, en):
        return f"<h2>{t(ko, en)}</h2>"

    def link(url, ko, en):
        return f'<a href="{url}">{t(ko, en)}</a>'

    def file(path, ko, en, rev=REV[name]):
        return link(BASE + rev + "/tools/evidence/" + path, ko, en)

    def page(title, *items):
        i = len(pages) + 1
        label = "33 · MEAL RESPONSE" if name == "sitting" else "34 · INCLINE"
        pages.append(
            f'<section><div class="folio"><span>HWM / {label}</span><span>{title}</span></div>'
            + "\n".join(items)
            + f"<footer><span>Human Worldmodel · {t('연구 초안', 'Research draft')}</span><span>{i} / 5</span></footer></section>"
        )

    def refs(parts):
        return '<div class="sources">' + "".join("<p>" + x + "</p>" for x in parts) + "</div>"

    pages = []
    route = "../#world/motion/compare/breaks"
    draft = t("미투고 연구 초안 · 동료 심사 전", "Unsubmitted research draft · Before peer review")
    if name == "sitting":
        keys = ("insulin", "glucose")
        labels = t(["인슐린", "혈당"], ["Insulin", "Glucose"])
        m = [data["endpoints"][k]["metrics"] for k in keys]
        page(
            t("요약", "Summary"),
            "<h1>"
            + t(
                "짧게 자주 걸으면 식후 인슐린은 얼마나 달라질까?",
                "How well do we predict the insulin response to short walking breaks?",
            )
            + "</h1>",
            p(
                "한 사람이 앉아서 보낸 날과 30분마다 걸은 날을 짝지어 비교했다. 6시간 인슐린 총면적은 실측에서 26.66%, 모델에서 6.24% 감소했다.",
                "We paired seated days and days with a walk every half hour within the same people. Six-hour total insulin area fell by 26.66% in the study and 6.24% in the model.",
                "lead",
            ),
            figure(data, lang),
            p(
                "점은 참가자별 비율의 기하평균을 변화율로 표시한 값이다. 선은 참가자를 다시 뽑아 계산한 95% 구간이다. 혈당의 실측 구간은 0을 포함한다.",
                "Points show geometric means of paired area ratios expressed as percent changes. Lines show 95% participant bootstrap intervals. The observed glucose interval includes zero.",
            ),
            h("사람마다 다른 반응도 맞혔나?", "Did the model predict individual differences?"),
            p(
                "18명을 한 명씩 제외해 예측했다. 나머지 17명에게서 배운 평균 반응에 모델이 추정한 개인차를 더해도 오차가 뚜렷하게 줄지 않았다.",
                "We held out one of 18 participants at a time. Adding the simulated differences between people to an average learned in the other 17 gave no clear reduction in error.",
            ),
            f'<p class="note">{draft}</p>',
            '<div class="actions">'
            + link(route, "두 전신으로 비교하기 →", "Compare both bodies →")
            + "</div>",
        )
        page(
            t("자료와 질문", "Design"),
            h("두 번의 식사와 11번의 걷기", "Two meals and eleven walks"),
            p(
                "Peddie 등의 무작위 교차시험에서 건강한 성인 18명이 순서를 바꾸어 세 조건을 모두 경험했다. 이 분석은 오래 앉은 날과 30분마다 경사를 걸은 날을 비교한다. 장시간 서 있는 조건은 제외했다. 원 논문의 주된 결과는 혈관 기능이다.",
                "In the randomized crossover study by Peddie and colleagues, 18 healthy adults experienced three conditions in random order. We compare prolonged sitting with sitting interrupted by uphill walks. We excluded the standing condition. The original primary outcome was vascular function.",
            ),
            table(
                t(
                    ["경과", "두 조건 공통", "걷는 날 추가"],
                    ["Elapsed", "Both conditions", "Breaks day adds"],
                ),
                [
                    ("0 min", t("아침 식사", "Breakfast"), "—"),
                    (
                        "30–330 min",
                        t("운동 외에는 앉기", "Seated between breaks"),
                        t("30분마다 2분", "2 min every 30 min"),
                    ),
                    ("240 min", t("브라우니", "Brownie"), t("동시에 걷기", "Scheduled walk")),
                    ("360 min", t("마지막 채혈", "Final draw"), "—"),
                ],
                t("표 1. 재구성한 일정", "Table 1. Reconstructed schedule"),
            ),
            p(
                "시속 5 km, 경사 10%로 걸은 시간은 종료 전 총 22분이다. 두 조건에 공통인 짧은 화장실 이동과 물 섭취는 생략했다. 섭취 총량은 탄수화물 170 g, 지방 35 g과 추정한 단백질 30 g이다.",
                "Before the endpoint there are 22 minutes of walking at 5 km/h and 10% grade. The simulation omits water and brief shared bathroom trips. Totals are 170 g carbohydrate, 35 g fat and an estimated 30 g protein.",
            ),
            h("어떤 값을 실제로 알 수 있나?", "What was actually available?"),
            p(
                "공개 자료는 개인별 총면적을 제공한다. 두 지표 모두 18쌍을 사용했다. 중간 채혈 누락은 저자가 계산한 면적에 반영돼 있다. 원자료에서 개인별 분 단위 농도는 알 수 없다.",
                "The release supplies individual areas. Both endpoints have 18 complete pairs. We retained the authors’ handling of missing intermediate draws. The release cannot establish individual minute-by-minute concentrations.",
            ),
            p(
                "아침과 간식의 영양소 비율은 각각 ⅔와 ⅓, 두 끼의 섭취 시간은 각각 15분, 혈당지수는 65로 가정했다. 글루텐이 없는 대체식을 받은 세 명은 구별할 수 없었다.",
                "We assign two thirds of each nutrient to breakfast, one third to the snack, 15 minutes per meal and GI 65. We could not identify the three participants given gluten-free alternatives.",
                "note",
            ),
        )

        page(
            t("방법", "Methods"),
            h("조건 간 변화와 예측 오차", "Paired change and prediction error"),
            p(
                "참가자의 첫 방문 나이, 키, 체중을 두 모의 일정에 공통으로 입력했다. 다른 값에는 고정된 엔진의 기본 설정을 썼다. 논문의 결과는 미리 알고 있었다. 개인별 차이를 계산하기 전에 분석 계획을 공개했다.",
                "Both simulations use age, height and mass at the first visit. Other fields use frozen engine defaults. We knew the published findings. We published the analysis plan before computing paired contrasts.",
            ),
            p(
                "각 참가자에서 걷기 총면적을 앉기 총면적으로 나눈 뒤 자연로그를 취하고 100을 곱한다. 실측값을 y, 모의값을 m으로 쓴다.",
                "For each person we take 100 times the natural log of total area with breaks divided by total area while sitting. Write y for the observed contrast and m for its simulated counterpart.",
            ),
            '<div class="formula">y = 100 ln(AUC<sub>B</sub> / AUC<sub>A</sub>)<br>Δ% = 100 × (exp(mean(y) / 100) − 1)</div>',
            p(
                "원 논문은 스플라인으로 적분하고 혼합모형을 사용했다. 여기서는 보정 전 면적을 짝지었다. 모델은 0, 30, 45, 60, 120, 180, 240, 270, 285, 300, 360분에서 값을 뽑아 사다리꼴로 적분했다.",
                "The publication uses spline integration and mixed models. We pair the supplied unadjusted areas. Simulations use trapezoids at minutes 0, 30, 45, 60, 120, 180, 240, 270, 285, 300 and 360.",
            ),
            h("개인차가 평균에 보탬이 되는지 측정", "Does personal variation add to the mean?"),
            p(
                "한 사람을 빼고 나머지의 y 평균을 구했다. 이를 제외된 사람의 m에 나머지의 평균 잔차 y − m을 더한 예측과 비교했다. 주 분석량은 인슐린 평균 절대오차의 차이다. 음수이면 개인차를 더한 예측의 오차가 작다.",
                "For each held-out person we compare the training mean of y with their own m plus the training mean residual y − m. Our primary statistic is the change in mean absolute error for insulin. Negative values favour adding individual variation.",
            ),
            p(
                "참가자 단위로 2만 회 재표집했다. 매번 평가 대상의 복사본을 모두 빼고 나머지로 평균을 새로 구했다. 구간에는 관측 오차, 모델 구조와 식사 가정의 불확실성이 모두 반영되지는 않는다.",
                "In each of 20,000 participant bootstrap samples we excluded all copies of the held-out person before relearning the means. The intervals do not capture all uncertainty in measurement, model structure or meal assumptions.",
                "note",
            ),
        )

        def metrics(rows, caption):
            return table(
                [t("항목", "Quantity"), *labels],
                [[title, *[num(x[metric][0], d) for x in m]] for title, metric, d in rows],
                caption,
            )

        page(
            t("결과", "Results"),
            h("평균 반응은 과소 추정했다", "The average reduction was underestimated"),
            metrics(
                [
                    (t("실측 변화율 %", "Observed %"), "observed_percent", 2),
                    (t("모델 변화율 %", "Model %"), "model_percent", 2),
                    (t("모델 편향", "Model bias"), "bias", 2),
                    (t("변화 없음 MAE", "No change MAE"), "zero_mae", 2),
                    (t("모델 MAE", "Model MAE"), "model_mae", 2),
                    (t("나머지 평균 MAE", "Training mean MAE"), "train_mean_mae", 4),
                    (t("보정한 모델 MAE", "Calibrated MAE"), "calibrated_mae", 4),
                    (t("보정 − 평균", "Calibrated − mean"), "calibrated_minus_mean", 4),
                ],
                t("표 2. 변화율 외에는 로그 척도", "Table 2. Log units except for percentages"),
            ),
            p(
                "실측 인슐린 변화율의 구간은 −37.75%에서 −14.52%, 혈당은 −6.49%에서 +1.02%였다. 실측 인슐린 변화의 표준편차는 35.17 로그 단위였지만 모형은 0.77이었다. 개인별 차이를 좁게 예측했다.",
                "Observed insulin changed by −37.75% to −14.52% across the interval. The glucose interval was −6.49% to +1.02%. The simulation produced little variability across people. The SD of the insulin contrast was 35.17 log units in the data and 0.77 in the model.",
            ),
            h("개인화의 이득은 불확실하다", "Uncertain gains from personalization"),
            p(
                "보정한 모델에서 나머지 사람의 평균을 사용한 예측 오차를 빼면 인슐린은 "
                + interval(m[0]["calibrated_minus_mean"][1:], 3)
                + ", 혈당은 "
                + interval(m[1]["calibrated_minus_mean"][1:], 3)
                + "의 구간을 얻었다. 둘 다 0을 포함한다.",
                "The calibrated minus training-mean MAE interval was "
                + interval(m[0]["calibrated_minus_mean"][1:], 3)
                + " for insulin and "
                + interval(m[1]["calibrated_minus_mean"][1:], 3)
                + " for glucose. Both include zero.",
            ),
            p(
                "조건마다 하루만 측정했다. 개인차와 날마다 생기는 변동을 구별할 수 없다. 걷는 날이 먼저인 사람은 8명, 앉는 날이 먼저인 사람은 10명이었다.",
                "One visit per condition cannot separate stable individual differences from day-to-day variation. Eight people did the breaks day first and ten the seated day first.",
                "note",
            ),
        )
        checks = [
            ("primary", "기본 설정", "Primary"),
            ("half", "아침 ½", "Breakfast ½"),
            ("four_fifths", "아침 ⅘", "Breakfast ⅘"),
            ("gi45", "GI 45", "GI 45"),
            ("gi85", "GI 85", "GI 85"),
            ("fast_meal", "각 끼니 5분", "5 min each"),
            ("alternative", "대체식", "Alternative meal"),
            ("level", "평지", "Level belt"),
            ("extra_break", "시작 시 추가 보행", "Extra walk at 0"),
            ("every_minute", "매분 적분", "All minutes"),
            ("natural", "자연 스플라인", "Natural spline"),
            ("not_a_knot", "낫어낫 스플라인", "Not-a-knot spline"),
        ]
        page(
            t("민감도와 재현", "Sensitivity"),
            h("한 번에 한 가정만 바꾸기", "Changing one assumption at a time"),
            table(
                [t("변경", "Change"), *labels],
                [
                    [t(ko, en), *[num(data["endpoints"][k]["checks"][key]["percent"]) + "%" for k in keys]]
                    for key, ko, en in checks
                ],
                t("표 3. 시뮬레이션의 기하평균 변화율", "Table 3. Simulated geometric mean changes"),
            ),
            p(
                "추가 검사에서도 인슐린 감소 폭은 실측보다 작았다. 다른 시험에서 별도로 학습한 뒤, 반복 관측이 가능한 새 집단에서 평균만 쓰는 방법과 비교해야 한다. 개인별 혈당이나 소변 성분을 예측하는 근거로 쓸 수 없다.",
                "The model underestimated the insulin reduction throughout. Future work should learn in other trials and evaluate against the mean in a new cohort with repeated visits. This evidence cannot establish personal glucose or urine concentrations.",
            ),
            h("원자료와 재현", "Data and reproduction"),
            refs(
                [
                    link(
                        data["paper"],
                        "Peddie 등, PLOS ONE (2021), S1 Data · CC BY 4.0",
                        "Peddie et al., PLOS ONE (2021), S1 Data · CC BY 4.0",
                    ),
                    file("MEAL_BREAKS_PLAN.md", "평가 전 고정한 계획", "Plan before scoring", data["plan"])
                    + " · "
                    + file("meal_breaks_results.json", "집계 결과", "Aggregate results")
                    + " · "
                    + file("MEAL_BREAKS.md", "재현 방법", "Reproduction"),
                    link(
                        "incline.html",
                        "자세 추정은 어디까지 맞을까? →",
                        "How well do the poses transfer? →",
                    ),
                ]
            ),
            '<p class="sources">' + draft + "</p>",
        )

    else:
        tests = data["tests"]
        joints = ("Knee", "Hip", "Ankle")
        labels = t(["무릎", "엉덩관절", "발목"], ["Knee", "Hip", "Ankle"])
        rows = tests["independent"]
        points = [
            (labels[i], [rows[k]["difference"], *rows[k]["interval"]], "#006960" if i == 0 else "#af4819")
            for i, k in enumerate(joints)
        ]
        page(
            t("요약", "Summary"),
            "<h1>"
            + t(
                "평지와 가파른 길 사이에서 무릎은 얼마나 굽혀질까?",
                "Can two slopes predict knee motion on an unseen incline?",
            )
            + "</h1>",
            p(
                "한 사람의 모든 기록과 5° 조건을 빼고 나머지 아홉 명의 평지·10° 보행을 사용했다. 5°에서 무릎 굽힘을 예측한 평균 절대오차가 7.45°에서 4.94°로 줄었다.",
                "We held out all records from one person and all 5° trials. Using level and 10° profiles from the other nine reduced mean absolute knee error at 5° from 7.45° to 4.94°.",
                "lead",
            ),
            "<figure>"
            + chart(
                points,
                -5,
                1,
                [-5, -4, -3, -2, -1, 0],
                "°",
                t("관절별 평균 절대오차 변화", "Change in absolute angle error"),
            )
            + "<figcaption>"
            + t(
                "중간값 예측 오차에서 평지 예측 오차를 뺀 값. 음수이면 더 정확하다.",
                "Midpoint prediction error minus level-only error. Negative values favour interpolation.",
            )
            + "</figcaption></figure>",
            p(
                "세 기준 속도를 같은 비중으로 평가했다. 10명 중 8명에서 무릎 오차가 줄었고 평균 차이는 −2.52°였다. 고정된 개인별 오차를 재표집한 95% 구간은 −4.25°부터 −0.70°였다.",
                "We weighted the three nominal speeds equally. Knee error fell in eight of ten participants. The mean difference was −2.52°, with a 95% interval from −4.25° to −0.70° after resampling fixed held-out errors.",
            ),
            h("이 결과가 말해주는 범위", "Scope"),
            p(
                "다른 경사로 움직임을 옮길 수 있는지 한 실험 안에서 점검했다. 속도 범위 밖, 새로운 연구 집단, 관절의 힘과 실제 몸의 생리 반응은 별도 검증이 필요하다.",
                "This is an internal check of slope interpolation. New speeds, other cohorts, joint loads and physiological responses require separate validation.",
            ),
            f'<p class="note">{draft}</p>',
            '<div class="actions">'
            + link(route + "/layers/FJ3365", "오른쪽 대퇴골 따라가기 →", "Follow the right femur →")
            + "</div>",
        )
        page(
            t("자료", "Records"),
            h("걸음 4,291개를 10명 단위로 분석", "4,291 strides from ten people"),
            p(
                "Reznick 등의 공개 자료에서 일정한 속도로 걸은 구간을 사용했다. 실험에서는 다리 길이에 맞춰 속도를 조정했다. 아래 수치는 조건 이름에 해당하는 기준 속도다.",
                "We used steady walks in the public dataset from Reznick and colleagues. Belt speed was adjusted for leg length during collection. The speeds below are nominal condition labels.",
            ),
            table(
                [t("기준 속도", "Nominal speed"), "0°", "5°", "10°"],
                [
                    [num(v, 1) + " m/s", *row]
                    for v, row in zip(data["nominal_mps"], data["strides"], strict=True)
                ],
                t("표 1. 조건별 양쪽 다리의 보행 주기 수", "Table 1. Stride counts across both legs"),
            ),
            h("경사와 무릎 굽힘", "Slope and knee flexion"),
            cycle(lang),
            p(
                "그림은 열 명 전체의 표시용 곡선이다. 보행 주기의 앞부분에서 경사에 따라 무릎 굽힘이 달라진다. 발뒤꿈치가 닿는 시점을 맞추고 한 주기를 100개 구간으로 다시 나눴다.",
                "The display uses all ten people. Knee flexion separates by slope early in the stride. The heel-strike aligned display divides each cycle into 100 intervals.",
            ),
            p(
                "검증에서는 원자료의 150개 시점을 그대로 썼다. 같은 참가자 안에서 양쪽 다리의 관절별 중앙값을 시점마다 구했다. 평가 대상자의 기록은 다른 사람으로 만든 예측에 들어가지 않는다.",
                "Scoring retained the original 150 samples. We computed phase-wise medians over both sides within each participant. No held-out participant contributed to the independent templates.",
                "note",
            ),
        )
        page(
            t("방법과 결과", "Methods"),
            h("예측에서 한 사람과 한 경사 제외", "Holding out a person and a slope"),
            p(
                "나머지 아홉 명의 0°와 10° 곡선에서 각각 시점별 중앙값을 구했다. 두 곡선의 산술평균으로 빠진 사람의 5°를 예측했다. 비교 방법은 평지 곡선만 반복한다.",
                "At each speed and phase we took the median of nine participants’ curves separately at 0° and 10°. Their arithmetic midpoint predicted the absent person’s 5° curve. The baseline repeats the level template.",
            ),
            '<div class="formula">ŷ(5°) = [median<sub>train</sub>(0°) + median<sub>train</sub>(10°)] / 2</div>',
            p(
                "관절별 첫 번째 각도 성분을 사용했다. 각 참가자에서 150개 시점과 세 속도의 절대오차를 평균하고 그 뒤 참가자를 똑같이 가중했다. 시간을 다시 맞추거나 5° 자료로 조정하지 않았다.",
                "We used the first angle component for each joint. We averaged absolute errors over 150 phases and three speeds per participant, then weighted participants equally. No extra time alignment or fitting to 5° was used.",
            ),
            table(
                t(
                    ["관절", "평지만", "두 경사", "차이의 95% 구간"],
                    ["Joint", "Level", "Both", "95% interval for Δ"],
                ),
                [
                    [
                        labels[i],
                        num(rows[k]["reference"]),
                        num(rows[k]["prediction"]),
                        interval(rows[k]["interval"]),
                    ]
                    for i, k in enumerate(joints)
                ],
                t(
                    "표 2. 참가자를 바꿔가며 평가한 평균 절대오차 (°)",
                    "Table 2. Held-out mean absolute error in degrees",
                ),
            ),
            p(
                "주 지표는 무릎이다. 기준 속도 0.8, 1.0, 1.2 m/s에서 오차 차이는 각각 −2.78°, −2.49°, −2.28°였다. 엉덩관절과 발목의 평균 오차도 감소했지만 두 구간 모두 0을 포함한다.",
                "Knee flexion was primary. At 0.8, 1.0 and 1.2 m/s the differences were −2.78°, −2.49° and −2.28°. Mean errors also fell for hip and ankle, although both intervals include zero.",
            ),
            p(
                "참가자별 오차를 고정해 10,000번 재표집했다. 여러 평가가 훈련 자료를 공유한다. 구간에는 템플릿을 다시 추정하는 불확실성이 빠져 있다.",
                "We resampled fixed participant errors 10,000 times. Training records overlap across folds. The intervals omit the uncertainty of re-estimating the templates.",
                "note",
            ),
        )
        personal = tests["personal"]
        page(
            t("개인별 기준", "Personal baseline"),
            h("그 사람의 평지 보행을 이미 안다면", "When a personal level walk is available"),
            p(
                "추가 분석에서는 제외했던 참가자의 평지 기록을 기준값으로 허용했다. 여기에 나머지 아홉 명의 10°와 0° 템플릿 차이의 절반을 더해 5°를 예측했다.",
                "The secondary comparison uses the held-out person’s own level walk. We predict 5° by adding half the difference between the other nine participants’ 10° and 0° templates.",
            ),
            table(
                t(
                    ["관절", "개인 평지", "경사 보정", "차이의 95% 구간"],
                    ["Joint", "Personal", "Adjusted", "95% interval for Δ"],
                ),
                [
                    [
                        labels[i],
                        num(personal[k]["reference"]),
                        num(personal[k]["prediction"]),
                        interval(personal[k]["interval"]),
                    ]
                    for i, k in enumerate(joints)
                ],
                t(
                    "표 3. 개인 평지 곡선을 아는 경우의 평균 절대오차 (°)",
                    "Table 3. Mean absolute errors with a known personal level trace (°)",
                ),
            ),
            h("무릎 오차는 6.54°에서 3.72°로 감소", "Knee error fell from 6.54° to 3.72°"),
            p(
                "개인별 움직임의 차이가 유지되는 구간에서는 평지 측정이 유용할 수 있다. 같은 사람, 같은 실험실, 같은 계측법이라는 조건이 붙는다. 다른 날의 자료로도 유지되는지 확인해야 한다.",
                "An individual baseline may help when movement differences persist across slopes. This comparison uses the same person, laboratory and instrumentation. Repetition on different days is essential.",
            ),
            h("다음 학습 실험", "Next training experiment"),
            p(
                "다음 연구에서는 다른 실험실의 참가자를 통째로 평가용으로 남긴다. 개인별 평지 한 주기를 입력으로 쓰는 작은 시계열 모델과 이 단순한 보정을 비교한다. 무릎 오차와 함께 발이 바닥을 뚫거나 미끄러지는 거리도 기록한다.",
                "A next study could reserve participants from another lab for evaluation. Compare a compact time-series model conditioned on one level stride with this simple correction. Measure both knee error and the distances of foot penetration and slip.",
            ),
            p(
                "공개 화면은 사용자 개인의 평지 자료를 보유하지 않는다. 열 명의 집계값을 쓴다.",
                "The public viewer has no personal level trace. It uses pooled values from ten people.",
                "note",
            ),
        )

        page(
            t("화면과 재현", "Rendering"),
            h("경사율과 각도 구분하기", "Converting grade to angle"),
            p(
                "식후 걷기 시험의 경사율 10%는 약 5.71°이다. 3D에는 5°와 10° 측정값 사이를 보간해 쓴다. 시속 5 km는 최고 기준 속도 4.32 km/h를 넘는다. 자세에는 상한을 쓰고 에너지 계산에는 요청한 속도를 유지한다.",
                "A 10% grade in the meal study is about 5.71°. The viewer interpolates between 5° and 10°. A requested 5 km/h exceeds the highest nominal 4.32 km/h. Poses use the boundary template while metabolic demand retains the requested speed.",
            ),
            p(
                "몸통과 팔, 발가락 움직임은 추정했다. 양발을 벨트 좌표에 맞추고 몸 전체를 회전시켰다. 힘이 떨어지는 시점이 불명확한 3개 조건은 지지 시간 중앙값에서만 제외했다.",
                "Trunk, arms and toe roll are illustrative. The solver constrains feet in belt coordinates before rotating the skeleton. Three participant conditions lacked the unloading crossing and only their support durations were omitted.",
            ),
            h("두 종류의 오차", "Two kinds of error"),
            p(
                "입력한 각도와 3D로 옮긴 무릎 각도의 차이를 줄이기 위해 발가락이 펴지는 시점을 조정했다. 위 조건에서 두 각도의 절대 차이는 평균 약 0.20°였다. 이 수치는 내부 구현을 점검한다. 제외한 사람의 움직임에 대한 예측 오차는 표 2의 4.94°다.",
                "Toe timing was adjusted to reduce the discrepancy between the target and rendered knees. The mean absolute discrepancy at the setting above was about 0.20°. That checks internal geometry. The prediction error for held-out people is 4.94° in Table 2.",
                "note",
            ),
            h("자료와 코드", "Data and code"),
            refs(
                [
                    link(
                        "https://doi.org/10.1038/s41597-021-01057-9",
                        "Reznick 등, Scientific Data (2021)",
                        "Reznick et al., Scientific Data (2021)",
                    ),
                    link(
                        data["source"],
                        "Gregg 등, Normalized Dataset v1 · CC0",
                        "Gregg et al., Normalized Dataset v1 · CC0",
                    ),
                    file("INCLINE_PLAN.md", "분석 계획", "Analysis plan", data["plan"])
                    + " · "
                    + file("incline_results.json", "결과", "Results")
                    + " · "
                    + file("INCLINE.md", "재현 방법", "Reproduction"),
                    link("sitting.html", "식후 걷기와 인슐린 →", "Walking breaks and insulin →"),
                ]
            ),
            '<p class="sources">' + draft + "</p>",
        )
    assert len(pages) == 5
    return f'<article lang="{lang}">' + "\n".join(pages) + "</article>"


CSS = """
.effect{display:block;width:100%;margin:1.2em auto .6em;max-width:575px}
.effect text{font:16px Arial,'Noto Sans CJK KR',sans-serif;fill:var(--ink)}
figcaption{color:var(--muted);text-align:center;font-size:.84em;margin:.4rem auto 1rem}
.curve-key{margin-top:1rem;display:flex;gap:1.3em;justify-content:center;color:var(--muted)}
.curve-key span:nth-child(2){color:var(--green);font-weight:700}
.curve-key span:last-child{color:var(--rust);font-weight:700}
.toggle{position:relative;text-align:center;margin-top:.7em}
.toggle input{position:absolute;opacity:0;height:1px;width:1px}
.toggle label{display:inline-block;cursor:pointer;color:var(--green);border:1px solid var(--rule);border-radius:20px;padding:.34em .85em;font-size:.88em;margin:0 .2em .25em}
.toggle input:checked+label{background:var(--green);color:white}
.toggle input:focus-visible+label{outline:3px solid var(--rust);outline-offset:2px}
.cycle{display:none}
.toggle input:nth-of-type(1):checked~.p0,.toggle input:nth-of-type(2):checked~.p1,.toggle input:nth-of-type(3):checked~.p2{display:block}
.sources{line-height:1.5;margin:.5rem 0 1rem}
@media(max-width:520px){
 .toggle label{font-size:12px;padding:.25em .5em}
 .effect text{font-size:18px}
 .folio{font-size:11px}
}
@media print{
 .toggle label,.toggle input{display:none}
 .effect{max-width:485px;margin-top:.5em}
 .sources{font-size:10.8pt}
 h2{margin-top:.88rem}
}
"""


def render(name):
    source = "meal_breaks_results" if name == "sitting" else "incline_results"
    data = json.loads((HERE / (source + ".json")).read_text())
    start = head(TITLE[name]).replace("10.8pt", "12pt").replace("11.4pt", "12.8pt")
    return (
        start.replace("</style>", CSS + "</style>")
        + edition(name, data, "ko")
        + "\n"
        + edition(name, data, "en")
        + "\n</body></html>\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    flags = parser.add_mutually_exclusive_group(required=True)
    flags.add_argument("--check", action="store_true")
    flags.add_argument("--write", action="store_true")
    args = parser.parse_args()
    for key in TITLE:
        page = PAGES / (key + ".html")
        value = render(key)
        if args.write:
            page.write_text(value, encoding="utf-8")
        elif value != page.read_text(encoding="utf-8"):
            raise SystemExit(f"Update {page.name}")
