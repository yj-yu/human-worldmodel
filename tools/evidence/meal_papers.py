"""Render two self-contained bilingual drafts from the audited Reading aggregates."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

if __package__:
    from .study_layout import head, num, table
    from .meal_pace import PAIRS
    from .meal_pace_data import FOODS
else:
    from study_layout import head, num, table
    from meal_pace import PAIRS
    from meal_pace_data import FOODS


HERE = Path(__file__).resolve().parent
PAGES = HERE.parents[1] / "docs" / "research"
BASE = "https://github.com/yj-yu/human-worldmodel/blob/"
REV = "92a18d885e1db47aa2182713937495fb96b37aba"
FILE = "meal_pace_results.json"
PLAN = "MEAL_PACE_PROTOCOL.md"
TITLE = {
    "bite": "섭취 속도와 음식의 조리법 · Eating rates across foods",
    "breakfast": "식후 30분의 혈당 · Glucose forecasts after breakfast",
}
ROUTE = "../#world/motion/compare/day/bite"


def ci(pair):
    return "[" + ", ".join(num(x, 4) for x in pair) + "]"


def intervals(rows, food, description):
    """Paired contrasts share a zero line. Keep mmol/L and log scales separate."""
    step = 0.1 if food else 0.03
    ticks = range(-3, 2)

    def x(a):
        return 177 + (a / step + 3) * 91

    paths = [f'<svg class="forest" viewBox="0 0 570 201" role="img" aria-label="{description}">']
    for tick in ticks:
        v = tick * step
        color = "var(--ink)" if tick == 0 else "var(--rule)"
        paths.append(
            f'<path d="M{x(v):g} 8V160" stroke="{color}"/><text x="{x(v):g}" y="186" text-anchor="middle">{num(v, 1 if food else 2)}</text>'
        )
    for i, (label, r) in enumerate(rows):
        y = 34 + i * 53
        a, b = r["ci95"]
        v = r["estimate"]
        assert -3 * step <= a <= v <= b <= step
        paths.append(
            f'<g class="{"slow" if i == 0 else "usual"}">'
            f'<text x="4" y="{y + 5}">{label}</text>'
            f'<path class="ci" d="M{x(a):.2f} {y}H{x(b):.2f} M{x(a):.2f} {y - 6}v12 M{x(b):.2f} {y - 6}v12"/>'
            f'<circle cx="{x(v):.2f}" cy="{y}" r="6"/></g>'
        )
    return "".join(paths) + "</svg>"


def compare_plot(labels, series, unit, description):
    """Horizontal dot pairs retain exact values in the adjacent table."""
    scale = max(max(m[1]) for m in series)
    step = 0.1 if scale < 0.6 else 0.2
    right = 443

    def x(v):
        return 101 + (right - 101) * v / (4 * step)

    bottom = 20 + len(labels) * 35
    p = [f'<svg class="paired" viewBox="0 0 480 {bottom + 36}" role="img" aria-label="{description}">']
    for k in range(5):
        xx = x(step * k)
        p.append(
            f'<path d="M{xx:g} 10V{bottom}" class="grid"/><text x="{xx:g}" y="{bottom + 21}" text-anchor="middle">{num(k * step, 1)}</text>'
        )
    for i, label in enumerate(labels):
        a, b = series[0][1][i], series[1][1][i]
        assert 0 <= min(a, b) and max(a, b) <= 4 * step
        y = 26 + i * 35
        p.append(
            f'<text x="3" y="{y + 5}">{label}</text><path d="M{x(a):.2f} {y - 3}L{x(b):.2f} {y + 3}" stroke="#b3c4c9" stroke-width="3"/>'
            f'<circle class="slow" cx="{x(a):.2f}" cy="{y - 3}" r="5.6"/><path fill="var(--rust)" stroke="white" d="M{x(b):.2f} {y - 4}l7 7 -7 7 -7 -7Z"/>'
        )
    p.append("</svg>")
    return (
        f'<div class="key"><b>● {series[0][0]}</b><b>◆ {series[1][0]}</b><span>{unit}</span></div>'
        + "".join(p)
    )


def controls(lang, options):
    links = []
    panes = []
    for i, (label, items) in enumerate(options):
        key = f"{lang}-choice-{i}"
        links.append(
            f'<input type="radio" name="{lang}-choice" id="{key}"{" checked" if i == 0 else ""}><label for="{key}">{label}</label>'
        )
        panes.append(f'<div class="detail row{i}">{items}</div>')
    return '<div class="options">' + "".join(links + panes) + "</div>"


def edition(name, raw, lang):
    food = name == "bite"
    data = raw["food" if food else "breakfast"]
    keys = (
        ("preparation_minus_ingredient", "preparation_minus_mean", "ingredient_minus_mean")
        if food
        else ("G_minus_D", "G_minus_B", "D_minus_B")
    )
    c = [data["contrasts"][k] for k in keys]
    audit = data["audit"]
    pages = []

    def t(ko, en):
        return ko if lang == "ko" else en

    def p(ko, en, style=""):
        return f'<p class="{style}">{t(ko, en)}</p>'

    def h(ko, en):
        return f"<h2>{t(ko, en)}</h2>"

    def link(url, ko, en):
        return f'<a href="{url}">{t(ko, en)}</a>'

    def file(path, ko, en, rev=REV):
        return link(BASE + rev + "/tools/evidence/" + path, ko, en)

    def page(title, *parts):
        label = "35 · EATING RATE" if food else "36 · BREAKFAST"
        pages.append(
            f'<section><div class="folio"><span>HWM / {label}</span><span>{title}</span></div>'
            + "\n".join(parts)
            + f"<footer><span>Human Worldmodel · {t('연구 초안', 'Research draft')}</span><span>{len(pages) + 1} / 5</span></footer></section>"
        )

    draft = t("미투고 연구 초안 · 동료 심사 전", "Unsubmitted research draft · Before peer review")
    peer = (
        link("breakfast.html", "식후 혈당 예측 →", "Forecasting glucose →")
        if food
        else link("bite.html", "다른 음식의 속도 예측 →", "Predicting eating rate →")
    )
    actions = (
        '<div class="actions">'
        + link(ROUTE, "3D 한입 추적 열기 ↗", "Follow a bite in 3D ↗")
        + peer
        + "</div>"
    )
    labels = (
        t(
            ["조리 − 재료", "조리 − 평균", "재료 − 평균"],
            ["Prep − ingredient", "Prep − mean", "Ingredient − mean"],
        )
        if food
        else ["G − D", "G − B", "D − B"]
    )
    unit = t("절대 로그오차", "Absolute log error") if food else "mmol/L"
    chart = "<figure>" + intervals(
        list(zip(labels, c)),
        food,
        t(
            "평균 절대오차의 짝지은 차이와 95% 구간",
            "Differences in mean absolute error with paired 95% intervals",
        ),
    )
    chart += (
        "<figcaption>"
        + unit
        + " · "
        + t(
            "음수이면 먼저 쓴 방법의 오차가 작다. 선은 95% 구간이다.",
            "Negative favors the first method. Lines show 95% intervals.",
        )
        + "</figcaption></figure>"
    )
    chart += table(
        t(["비교", "차이", "95% 구간"], ["Contrast", "Difference", "95% interval"]),
        [[label, num(row["estimate"], 4), ci(row["ci95"])] for label, row in zip(labels, c)],
        t("평균 절대오차의 차이", "Differences in mean absolute error") + " · " + unit,
    )
    primary = num(c[0]["estimate"], 4)
    band = ci(c[0]["ci95"])
    stringency = ci(c[0]["ci97_5"])

    if food:
        scores = data["OA_to_YA"]
        names = t(
            ["으깬 감자", "구운 감자", "다진 소고기", "구운 소고기"],
            ["Mashed potato", "Roast potato", "Minced beef", "Roast beef"],
        )
        kinds = ["mean", "ingredient", "preparation", "remaining"]
        model = t(
            ["훈련 평균", "같은 재료", "비슷한 조리", "남은 음식"],
            ["Training mean", "Ingredient", "Preparation", "Remaining"],
        )
        rate = [num(scores[k]["log"]["mae"], 4) for k in kinds]
        g = [num(scores[k]["g_per_min"]["mae"]) for k in kinds]
        older = audit["OA"]["eligible"]
        younger = audit["YA"]["eligible"]
        page(
            t("요약", "Summary"),
            "<h1>"
            + t(
                "다른 음식을 먹는 속도는 재료가 같을 때 더 잘 맞힐까?",
                "Do ingredients or preparation better predict eating rate across foods?",
            )
            + "</h1>",
            p(
                f"구운 감자를 먹는 속도를 모를 때 같은 사람의 으깬 감자 또는 구운 소고기 기록 중 무엇을 쓸까? 고령자 {older}명에게 배운 관계를 더 젊은 {younger}명의 음식 네 가지에 적용했다.",
                f"To predict how fast someone eats roast potato, would you measure their rate for mashed potato or roast beef? We fitted relationships in {older} older people and tested them on four foods in {younger} younger people.",
                "lead",
            ),
            p(
                f"평균 절대 로그오차는 음식별 훈련 평균 {rate[0]}, 같은 재료 {rate[1]}, 비슷한 조리 {rate[2]}였다.",
                f"Mean absolute log error was {rate[0]} with the training mean for each food, {rate[1]} with the same ingredient and {rate[2]} with a parallel preparation.",
            ),
            chart,
            h("다른 음식 한 가지를 잰 이점", "What did one measurement add?"),
            p(
                f"두 방법 모두 훈련 평균보다 오차가 작았다. 조리와 재료의 차이는 {primary}, 95% 구간은 {band}였다. 이 자료만으로 둘의 우열을 가리기 어렵다.",
                f"Both references improved on the training mean. Preparation minus ingredient was {primary}, with a 95% interval of {band}. These data leave their ranking uncertain.",
            ),
            f'<p class="note">{draft}</p>',
            actions,
        )
        a = audit["YA"]
        page(
            t("자료와 설계", "Data and design"),
            h("두 파일에서 같은 측정값을 찾았다", "The two files repeated the same measurements"),
            p(
                f"Reading 대학의 연구 2는 고령자 {older}명의 정량 자료를 설명한다. 공개된 YA 파일 {a['rows']}행 중 {a['no_id']}행에는 식별자가 없었다. 나머지를 기록된 연령과 집단으로 나눴다.",
                f"Study 2 in the Reading deposit describes quantitative data for {older} older people. Of {a['rows']} rows in the YA file, {a['no_id']} had no ID. We split the others by reported age and category.",
            ),
            table(
                t(["자료", "연령", "명", "용도"], ["File", "Age", "People", "Use"]),
                [
                    ["OA", "≥65", str(older), t("훈련", "Train")],
                    [
                        "YA · 1, 2",
                        "≥65",
                        str(a["older_tuples_excluded"]),
                        t("중복 제외", "Exclude repeats"),
                    ],
                    ["YA · 0", "<65", str(younger), t("시험", "Test")],
                ],
                t("1. 네 가지 속도가 모두 있는 기록", "1. Records with all four rates"),
            ),
            p(
                "YA의 고령자와 OA의 네 속도 조합이 중복 횟수까지 모두 같았다. 신원을 연결하지 않고 값만 대조했다. 분석 전에 파일 구조를 확인한 뒤 점수를 계산하기 전 계획을 수정했다. 남긴 두 집단은 같은 속도 조합을 하나도 공유하지 않았다.",
                "The older YA rows and OA rows had identical sets of four-rate tuples including multiplicities. We compared values without linking identities. We amended the plan after checking the files and before fitting. Zero complete tuples overlapped after exclusion.",
            ),
            h("목표마다 정한 한 가지 관측", "A single observation per target"),
            table(
                t(["맞힐 음식", "같은 재료", "비슷한 조리"], ["Target", "Ingredient", "Preparation"]),
                [
                    [v, names[PAIRS["ingredient"][i]], names[PAIRS["preparation"][i]]]
                    for i, v in enumerate(names)
                ],
                t("2. 미리 정한 짝", "2. Prespecified pairs"),
            ),
            p(
                "분쇄와 굽기를 대략적인 조리 구분으로 썼다. 경도나 점도가 서로 같다고 가정할 근거는 없다. 섭취 순서에 대한 가정도 두지 않았다.",
                "Mashing and mincing give a rough parallel, as does roasting. We have no evidence of matched hardness or viscosity. The comparison assumes no eating order.",
            ),
        )

        models = kinds + [k + "_offset" for k in kinds[1:]]
        method = model + [m + t(" · 고정", " · fixed") for m in model[1:]]
        page(
            t("모델과 오차", "Models and errors"),
            h("네 번 예측하고 한 사람의 점수로 합쳤다", "Four predictions yield one score per person"),
            p(
                f"순서가 있는 음식 쌍마다 {older}명에게 최소제곱 직선을 적합했다. 입력은 이 사람이 다른 한 음식에서 보인 자연로그 섭취 속도다. 목표 음식을 먹은 양이나 걸린 시간은 쓰지 않았다.",
                f"For each ordered pair we fitted a least-squares line to {older} people. The only input was the natural log of a person’s rate for one reference food. We excluded the mass and duration of the target food.",
            ),
            '<div class="formula"><b>ln ŷ = α + β ln x</b><p>'
            + t(
                "x와 y의 단위는 g/min이다. 고정 모형은 β를 1로 두고 훈련군의 평균 로그 차이를 더한다.",
                "Both rates use g/min. The fixed model sets β to one and adds the mean log difference in training.",
            )
            + "</p></div>",
            table(
                t(["방법", "로그 MAE", "MAE¹", "편향¹"], ["Method", "Log MAE", "MAE¹", "Bias¹"]),
                [
                    [
                        m,
                        num(scores[k]["log"]["mae"], 4),
                        num(scores[k]["g_per_min"]["mae"]),
                        num(scores[k]["g_per_min"]["bias"]),
                    ]
                    for m, k in zip(method, models)
                ],
                t("3. 더 젊은 집단에서의 예측 오차", "3. Errors in the younger test group"),
            ),
            p(
                "¹ 로그 예측값에 지수함수를 적용해 g/min으로 변환했다. MAE는 오차 절댓값, 편향은 예측−실측의 평균이다. 음식 네 개를 같은 비중으로 평균한 뒤 사람마다 같은 비중을 줬다.",
                "¹ We exponentiated predictions for the g/min columns. MAE averages absolute errors. Bias averages predictions minus observations. We weighted foods equally within each person, then people equally.",
            ),
            h("조리법을 맞춘 경우", "Using a similar preparation"),
            p(
                f"평균 절대오차는 {g[0]}에서 {g[2]} g/min으로 줄었다. 그래도 실제 속도를 평균 {num(-scores['preparation']['g_per_min']['bias'])} g/min 낮게 추정했다.",
                f"Mean absolute error fell from {g[0]} to {g[2]} g/min. Predictions still undershot the measured rates by {num(-scores['preparation']['g_per_min']['bias'])} g/min on average.",
            ),
        )

        def at(k, item, domain="log", stat="mae"):
            return scores[k][domain]["targets"][item][stat]

        series = [(model[i], [at(kinds[i], item) for item in FOODS]) for i in (2, 1)]
        choices = []
        for i, item in enumerate(FOODS):
            v, u = [num(at(k, item, "g_per_min", "bias")) for k in ("preparation", "ingredient")]
            f1 = names[PAIRS["preparation"][i]]
            f2 = names[PAIRS["ingredient"][i]]
            choices.append(
                (
                    item,
                    p(
                        f"{names[i]}의 속도를 {f1}로 예측한 편향은 {v} g/min, {f2}로 예측한 편향은 {u} g/min이다.",
                        f"For {names[i].lower()}, the mean signed error was {v} g/min using {f1.lower()} and {u} g/min using {f2.lower()}.",
                    ),
                )
            )
        page(
            t("음식별 비교", "By target"),
            h("으깬 감자에서 두 방법의 차이가 가장 컸다", "The largest gap was for mashed potato"),
            compare_plot(
                FOODS,
                series,
                t("로그 MAE", "Log MAE"),
                t("음식별 절대 로그오차 비교", "Mean absolute log error for each food"),
            ),
            table(
                [
                    t("맞힐 음식", "Target"),
                    t("평균", "Mean"),
                    t("재료", "Ingred."),
                    t("조리", "Prep"),
                    t("기타", "Other"),
                ],
                [
                    [f"{item} · {name_i}", *[num(at(k, item), 3) for k in kinds]]
                    for item, name_i in zip(FOODS, names)
                ],
                t("4. 음식별 평균 절대 로그오차", "4. Mean absolute log error by food"),
            ),
            controls(lang, choices),
            h("구운 감자는 예외였다", "Roast potato was an exception"),
            p(
                "구운 감자에서는 같은 재료와 비슷한 조리의 차이가 작았고 두 기준에 모두 속하지 않는 다진 소고기의 오차가 가장 작았다. 네 항목 중 하나에서 나온 관찰이라 새 음식의 짝을 다시 고르는 근거로 쓰지 않았다.",
                "For roast potato the two references gave similar errors. The remaining reference, minced beef, gave the lowest error. We kept the prespecified pairs because this is an exploratory observation about one of four targets.",
            ),
        )
        splits = ["OA_to_YA", "YA_to_OA", "within_OA", "within_YA"]
        groups = t(
            ["고령 → 젊은", "젊은 → 고령", "고령자 안", "젊은 군 안"],
            ["Older → younger", "Younger → older", "Within older", "Within younger"],
        )
        last = [
            h("훈련 집단을 바꾸면 순위가 바뀐다", "Rankings depend on the training group"),
            table(
                [
                    t("훈련 → 시험", "Train → test"),
                    t("평균", "Mean"),
                    t("재료", "Ingred."),
                    t("조리", "Prep"),
                ],
                [
                    [title, *[num(data[split][k]["log"]["mae"], 4) for k in kinds[:3]]]
                    for title, split in zip(groups, splits)
                ],
                t("5. 집단을 바꿨을 때의 로그 MAE", "5. Log MAE under different splits"),
            ),
            p(
                "집단 안에서 한 번에 한 명씩 제외하면 젊은 군에서는 재료의 오차가 더 작다. 이 군의 모집 과정은 자료 설명이 제한적이다. 한 기관의 네 음식으로 초코파이의 한입 크기나 집에서의 섭취 속도를 예측할 수 있는지 알 수 없다.",
                "Leaving one person out at a time within the younger group favored ingredient. Recruitment details for this small group are limited. Four foods from one deposit cannot establish transfer to confectionery portions or eating rates at home.",
            ),
        ]
        resampling = t(
            "두 집단을 따로 복원추출해 매번 다시 적합했다.",
            "We independently resampled both groups with replacement and refitted each regression.",
        )
    else:
        scores = data["scores"]
        kinds = ["B", "D", "G", "DG", "carry_fasting", "carry_30"]
        rates = [num(scores[k]["mae"], 3) for k in kinds]
        n = audit["eligible"]
        times = list(scores["B"]["targets"])

        def err(k, minute):
            return scores[k]["targets"][minute]["mae"]

        gap45 = num(err("D", "45") - err("G", "45"), 3)
        page(
            t("요약", "Summary"),
            "<h1>"
            + t(
                "아침 식사 후 30분에 혈당을 한 번 더 재면 이후 혈당을 더 잘 예측할까?",
                "What does one glucose reading 30 minutes after breakfast add?",
            )
            + "</h1>",
            p(
                f"고정 아침 식사를 한 고령자 {n}명에게서 한 명씩 제외해 45~180분 혈당을 예측했다. 기본 정보(B)에 식사 소요 시간(D) 또는 30분 혈당(G)을 추가했다.",
                f"We predicted six glucose levels from 45 to 180 minutes, each time holding out one of {n} older adults who ate the same breakfast. We added either meal duration (D) or glucose at 30 minutes (G) to shared baseline variables (B).",
                "lead",
            ),
            p(
                f"평균 절대오차는 D에서 {rates[1]}, G에서 {rates[2]}, 기본 정보만 쓴 B에서 {rates[0]} mmol/L였다.",
                f"Mean absolute error was {rates[1]} for D, {rates[2]} for G and {rates[0]} mmol/L for B alone.",
            ),
            chart,
            h("시점에 따라 달랐던 이점", "The gain depended on timing"),
            p(
                f"G와 D의 차이는 {primary} mmol/L, 95% 구간은 {band}였다. 이점은 주로 45분에 나타났다. 기본 정보만 썼을 때에 비해 G가 나은지는 불확실했다.",
                f"G minus D was {primary} mmol/L, with a 95% interval of {band}. Most of the gain came at 45 minutes. The comparison of G with B remained uncertain.",
            ),
            f'<p class="note">{draft}</p>',
            actions,
        )

        early, late = audit["min_max_duration_min"]
        page(
            t("자료와 시각", "Data and timing"),
            h("시간은 식사를 마쳤을 때부터", "Time starts at the end of the meal"),
            p(
                f"연구 1은 당뇨 진단자를 제외했다. 65~89세 {n}명이 하룻밤 공복 후 같은 아침을 먹었다. 기록된 성별은 각 {audit['sex_category_1']}명이었다. 섭취 시간은 {early}~{late}분이고 모든 사람이 주 분석에 포함됐다.",
                f"Study 1 excluded diagnosed diabetes. All {n} participants aged 65–89, {audit['sex_category_1']} in each recorded sex category, ate the same breakfast after an overnight fast. Duration ranged from {early} to {late} minutes. All contributed to the primary analysis.",
            ),
            p(
                "달걀 50 g, 버터 8 g, 흰빵 57.7 g으로 총 265 kcal였다. 원문에는 117 g이라는 표기도 있지만 표의 합계와 파일의 섭취 속도에 입안 노출 시간을 곱한 중앙값은 115.7 g이다. 음식량은 입력에 포함하지 않았다.",
                "The 265 kcal meal had 50 g egg, 8 g butter and 57.7 g white bread. The report also mentions 117 g. The table sums to 115.7 g, matching the median rate times oral exposure. Meal mass did not enter the models.",
            ),
            table(
                t(["시각", "알 수 있는 정보", "사용"], ["Time", "Information", "Use"]),
                [
                    [
                        t("식사 전", "Before"),
                        t("나이, 성별, BMI, 공복 혈당", "Age, sex, BMI, fasting glucose"),
                        "B",
                    ],
                    [t("종료", "Finish"), t("총 섭취 시간 (분)", "Meal duration (min)"), "D"],
                    ["+30 min", t("손끝 모세혈 혈당", "Capillary glucose"), "G"],
                    ["+45–180 min", t("나중의 여섯 혈당값", "Six later readings"), t("평가", "Targets")],
                ],
                t(
                    "1. 30분에 예측할 때 각 변수를 쓸 수 있는 시점",
                    "1. Information available for a forecast at 30 minutes",
                ),
            ),
            h("총시간과 입안 노출 시간", "Duration and oral exposure"),
            p(
                "총시간에는 입안이 빈 시간도 포함된다. 노출 시간과 빈 시간의 합은 기록과 0.01분 이내에서 일치했다. 노출 시간 기준인 g/min으로 총시간을 역산하지 않았다.",
                "Total duration includes pauses with an empty mouth. Exposure plus pauses matched the total within 0.01 min. The file’s g/min uses oral exposure, so we read total duration directly.",
            ),
            p(
                f"공복 대비 변화량과 원시 수치를 {audit['change_checks']}회 대조해 모두 일치했다. 변화량이나 이후 시점의 정보는 입력에서 뺐다.",
                f"All {audit['change_checks']} comparisons of level minus fasting with reported change agreed. We excluded changes and future-derived summaries from predictors.",
            ),
        )
        method = ["B", "D", "G", "DG", t("공복 유지", "Carry fasting"), t("30분 유지", "Carry 30 min")]
        inputs = t(
            ["기본 정보", "B + ln(총시간)", "B + 30분 혈당", "B + 두 정보", "공복 혈당", "30분 혈당"],
            [
                "Baseline",
                "B + ln(duration)",
                "B + glucose at 30 min",
                "B + both",
                "Fasting glucose",
                "Glucose at 30 min",
            ],
        )
        page(
            t("모델과 오차", "Models and errors"),
            h("한 사람의 여섯 결과를 함께 제외했다", "We withheld all six results for each person"),
            p(
                f"각 회차에 다른 {n - 1}명만 써서 여섯 시점의 혈당을 각각 직접 예측했다. 훈련군의 평균과 모집단 표준편차로 표준화하고 상수 입력은 0으로 뒀다. 성별은 이진 지시 변수로 썼다.",
                f"Each fold used only the other {n - 1} people to predict all six horizons directly. We standardized inputs by the training mean and population SD, set constant inputs to zero and encoded sex as an indicator.",
            ),
            p(
                f"시점별 평균 제곱오차에 표준화된 계수 제곱합의 {raw['penalty']}배를 더해 최소화했다. 절편은 벌점에서 제외했다. 이 릿지 회귀의 벌점은 미리 정했다.",
                f"At each horizon we minimized mean squared error plus {raw['penalty']} times the sum of squared standardized-input coefficients. The intercept was unpenalized. We fixed this ridge penalty before scoring.",
            ),
            table(
                t(["방법", "입력", "MAE", "편향"], ["Model", "Inputs", "MAE", "Bias"]),
                [[method[i], inputs[i], rates[i], num(scores[k]["bias"], 3)] for i, k in enumerate(kinds)],
                t("2. 한 명씩 제외한 혈당 예측 오차 (mmol/L)", "2. Leave-one-person-out errors (mmol/L)"),
            ),
            p(
                "MAE는 절대오차, 편향은 예측−실측을 여섯 시점에서 평균한 뒤 다시 사람별로 평균했다. 두 유지 방법은 한 번 잰 값을 이후 모든 시점의 예측으로 썼다.",
                "MAE averages absolute errors and bias averages predictions minus observations, first across six visits and then across people. Both carry methods reused the same measured value at every later visit.",
            ),
            h("두 정보를 같이 쓰면", "What if both inputs are available?"),
            p(
                f"두 정보를 모두 쓴 DG의 오차는 {rates[3]} mmol/L였다. 이 검증에서는 G에 식사 시간을 더해도 평균 오차가 줄지 않았다.",
                f"DG had an error of {rates[3]} mmol/L. Adding duration to G did not improve average error in this evaluation.",
            ),
        )

        series = [(k, [err(k, m) for m in times]) for k in ("G", "D")]
        choices = []
        for minute in times:
            d1 = num(err("G", minute) - err("D", minute), 4)
            d2 = num(err("G", minute) - err("B", minute), 4)
            choices.append(
                (
                    minute,
                    p(
                        f"{minute}분의 평균 절대오차 차이 (mmol/L) · G − D {d1} · G − B {d2}",
                        f"At {minute} min, differences in MAE (mmol/L) · G − D {d1} · G − B {d2}",
                    ),
                )
            )
        page(
            t("시점별 비교", "By horizon"),
            h("30분에 재고 15분 뒤를 예측할 때", "Fifteen minutes after the reading"),
            compare_plot(
                [m + t("분", " min") for m in times],
                series,
                "MAE · mmol/L",
                t("시점별 혈당 오차", "Glucose errors by horizon"),
            ),
            table(
                [t("식후 (분)", "Min"), *kinds[:4]],
                [[m, *[num(err(k, m), 3) for k in kinds[:4]]] for m in times],
                t("3. 식사 종료 후 시점별 MAE (mmol/L)", "3. MAE by time since the meal ended (mmol/L)"),
            ),
            controls(lang, choices),
            p(
                f"45분의 G 오차는 D보다 {gap45} mmol/L 작았다. 90분 이후에는 차이가 매번 0.01 mmol/L 이내였다. 이 탐색적 비교로 개인에게 적합한 채혈 시각을 정할 수 없다.",
                f"G reduced error by {gap45} mmol/L relative to D at 45 minutes. From 90 minutes onward each difference was under 0.01 mmol/L. This exploratory comparison cannot select an individual sampling schedule.",
            ),
        )
        last = [
            h("한입 수와 씹기 횟수를 더해도", "Adding bite and chew counts"),
            table(
                t(["기록", "명", "DG", "DG + 횟수"], ["Records", "People", "DG", "DG + counts"]),
                [
                    [
                        title,
                        data[key]["n"],
                        num(data[key]["DG"]["mae"], 4),
                        num(data[key]["DG_counts"]["mae"], 4),
                    ]
                    for key, title in [
                        ("with_counts", t("모두", "All")),
                        ("without_999", t("999 제외", "Excluding 999")),
                    ]
                ],
                t(
                    "4. 같은 집단에서 다시 적합한 MAE (mmol/L)",
                    "4. MAE refitted within each subset (mmol/L)",
                ),
            ),
            p(
                "두 횟수의 로그를 더해도 오차가 줄지 않았다. 최대 씹기 횟수 999가 결측 코드인지는 불분명하다. 해당 행을 제외해도 방향은 같았다.",
                "Adding both log counts did not reduce error. The maximum chew count, 999, might code a missing value. Excluding it left the direction unchanged.",
            ),
            p(
                "이 비교는 식사 속도의 인과 효과를 추정하지 않는다. 한 가지 식사로 당뇨가 있는 사람, 초코파이 섭취 후의 혈당, 요당 또는 3D 모형의 정확성을 검증할 수 없다.",
                "These comparisons cannot identify causal effects of eating speed. One fixed breakfast cannot validate predictions for people with diabetes, confectionery, urinary glucose or the 3D simulation.",
            ),
        ]
        resampling = t(
            "사람을 복원추출해 매번 재적합할 때 시험 대상자의 복제본을 모두 제외했다.",
            "We resampled people with replacement and withheld all copies of each test person at every refit.",
        )

    cites = [
        link(
            "https://doi.org/" + raw["dataset"],
            "D. Zannidi (2026), Reading 대학 원자료",
            "D. Zannidi (2026), Reading data",
        )
        + " · "
        + link("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0", "CC BY 4.0")
        + " · "
        + t("정량 자료 재분석", "Quantitative reanalysis"),
        file(PLAN, "처음 계획", "Initial plan", raw["initial_plan"])
        + " · "
        + file(PLAN, "채점 전 수정", "Pre-scoring amendment", raw["plan"])
        + " · "
        + file("meal_pace.py", "코드", "Code")
        + " · "
        + file(FILE, "집계 결과", "Aggregates"),
        link(
            BASE + REV + "/docs/107-meal-transfer.md",
            "원자료 준비와 재현 절차",
            "Reproduction and source notes",
        )
        + " · "
        + peer,
    ]
    if not food:
        cites.insert(
            1,
            t("원 연구 방법 · ", "Original methods · ")
            + link(
                "https://doi.org/10.1016/j.exger.2025.112893",
                "Experimental Gerontology",
                "Experimental Gerontology",
            )
            + " · "
            + link("https://doi.org/10.1016/j.appet.2025.107917", "Appetite", "Appetite"),
        )
    reps = f"{raw['bootstrap']:,}"
    page(
        t("추가 분석과 한계", "Sensitivity and limits"),
        *last,
        h("불확실성", "Uncertainty"),
        f"<p>{resampling}</p>",
        p(
            f"짝지은 부트스트랩 {reps}회 중 실패 {data['failed']}회다. 첫 그림은 2.5~97.5 백분위수 구간이다. 두 질문을 함께 고려한 주 비교의 97.5% 구간은 {stringency}이다. 계획은 저장소에 날짜와 함께 기록했고 외부 등록은 하지 않았다.",
            f"Of {reps} paired bootstrap replicates, {data['failed']} failed. The first figure uses the 2.5th and 97.5th percentiles. The wider 97.5% interval for the primary contrast across two questions is {stringency}. The dated repository plan had no external registration.",
        ),
        h("자료와 재현", "Sources and reproduction"),
        '<div class="sources">' + "".join(f"<p>{v}</p>" for v in cites) + "</div>",
        f'<p class="sources">{draft}</p>',
    )
    assert len(pages) == 5
    return f'<article lang="{lang}">' + "\n".join(pages) + "</article>"


CSS = """
.forest{margin-top:.8rem}
.forest text,.paired text{font:16px Arial,'Noto Sans CJK KR',sans-serif;fill:var(--ink)}
.forest .slow text{fill:var(--green);font-weight:700}
figure{margin:.8rem auto 0}
figcaption{text-align:center}
.paired{max-width:495px;margin:0 auto}
.key{display:flex;align-items:center;justify-content:center;gap:.75em;margin:.78em auto .2em;font-size:.86em}
.key b{color:var(--green)}
.key b+b{color:var(--rust)}
.key span{color:var(--muted)}
.options{position:relative;margin:.95em auto;text-align:center}
.options input{position:absolute;opacity:0;width:1px;height:1px}
.options label{display:inline-block;font-variant-numeric:tabular-nums;cursor:pointer;color:var(--green);border:1px solid var(--rule);border-radius:12px;padding:.24em .76em;margin:0 .2em .35em;font-size:.9em}
.options input:checked+label{background:var(--green);color:white}
.options input:focus-visible+label{outline:3px solid var(--rust);outline-offset:2px}
.detail{display:none;line-height:1.4;background:var(--wash);padding:.6em .75em;border-radius:6px;font-size:.91em}
.detail p{margin:0}
.sources{line-height:1.44;margin:.4rem 0 .65rem}
section:nth-child(2) tbody tr:nth-child(2) *{font-weight:400;color:inherit}
section:nth-child(3) tbody tr:nth-child(3) *{font-weight:600;color:var(--green)}
@media(max-width:520px){
  .options label{font-size:.81em;padding:.43em .72em;margin:0 .12em .38em}
  .paired text,.forest text{font-size:18px}
  .key{font-size:12px}
  .folio{font-size:11px;letter-spacing:0}
}
@media print {
 .options input,.options label{display:none}
 .paired{max-width:455px}
 .forest{max-width:525px}
 .sources{font-size:10.75pt}
 .options{margin:.65rem 0}
 h2{margin-top:.9rem}
}
"""
CSS += (
    ",\n".join(f".options input:nth-of-type({i + 1}):checked~.row{i}" for i in range(6))
    + "{display:block}\n"
)


CSS += (
    ",\n".join(
        f"section:has(.options input:nth-of-type({i + 1}):checked) tbody tr:nth-child({i + 1})"
        for i in range(6)
    )
    + "{background:var(--wash)}\n"
)
CSS += """section:first-child table{font-size:.84em;margin:.5rem auto;width:min(100%,540px)}
section:first-child caption{font-size:.98em}
@media(max-width:520px){section:first-child table{font-size:clamp(10px,3.14vw,13px)}}
"""


def render(name):
    data = json.loads((HERE / FILE).read_text(encoding="utf-8"))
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
