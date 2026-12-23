"""Bilingual paired-meal paper, rendered only from reviewed aggregates."""

from html import escape

if __package__:
    from . import paired_paper as p
else:
    import paired_paper as p

PAPER = p.ARTICLES / "daytime.html"
REF = "62ba31441f10c16f32327b8ca6567ea96a155d4f"
DIGESTS = {
    "daytime": "dd402c378a0f8e9babce9f56ed4c0f5fab1147eb96f7abc7d2a9c539e4b5838c",
    "daytime_external": "687e7ea13208d1200e3a9306e5bb3fb3b325441aaeb9abad8f0ddf89b9db9281",
    "daytime_shape": "d4717c74db64e1d2dc46d694acb78ef6f952e86640788a5b1c8c03a932c93999",
}


def load(root=p.ROOT):
    return {k: p.read(root / (k + "_results.json"), h) for k, h in DIGESTS.items()}


def n(value, signed=False):
    return p.number(value, 2, signed)


def bars(rows):
    out = ['<div class="duo">']
    for label, val, shade in rows:
        if not 0 <= val <= 85:
            raise ValueError("Error outside axis")
        out.append(
            f'<div class="row compare"><b>{escape(label)}</b><div class="strip">'
            f'<span style="width:{100 * val / 85:.5f}%;background:var(--{shade})"></span>'
            f"</div><strong>{n(val)}</strong></div>"
        )
    return "".join(out) + "</div>"


def curves(profiles, key, t):
    glucose = key == "glucose"
    caption = (
        t("식후 모의 혈당, mg/dL", "Simulated blood glucose, mg/dL")
        if glucose
        else t("식후 모의 인슐린, µU/mL", "Simulated insulin, µU/mL")
    )
    lo, hi, step = (80, 140, 15) if glucose else (0, 60, 15)

    def x(i):
        return 50 + 4.65 * i

    def y(v):
        return 203 - 189 * (v - lo) / (hi - lo)

    out = [
        f'<div class="legend"><span class="good">08:00</span><span class="bad">20:00</span><span>{caption}</span></div>',
        f'<svg viewBox="0 0 640 245" role="img" aria-label="{caption}">',
        f'<rect x="{x(90)}" y="14" width="{x(120) - x(90)}" height="189" fill="#f9efe6"/>',
    ]
    for v in range(lo, hi + 1, step):
        out.append(
            f'<path d="M50 {y(v)}H608" stroke="#d1dcdc"/><text x="40" y="{y(v) + 5}" text-anchor="end">{v}</text>'
        )
    for m in range(0, 121, 30):
        out.append(f'<text x="{x(m)}" y="230" text-anchor="middle">{m}</text>')
    for i, profile in enumerate(profiles):
        values = profile[key]
        if len(values) != 121 or min(values) < lo or max(values) > hi:
            raise ValueError("Trace exceeds axis")
        path = "L".join(f"{x(m):.2f} {y(v):.2f}" for m, v in enumerate(values))
        kind = "ab"[i]
        out.append(f'<path class="{kind}" d="M{path}" fill="none" stroke-width="3.2"/>')
    return "".join(out) + "</svg>"


def article(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    d, e, s = data.values()
    shape = s["shape"]
    early = d["scores"]
    later = e["results"]

    def report(which, label):
        return p.link(f"{p.REPO}/blob/{REF}/tools/evidence/{which}", label)

    def doi(code, label):
        return p.link("https://doi.org/" + code, label)

    def link(slug, label):
        return p.link(f"#{lang}-{slug}", label)

    who = {
        "null": t("차이 없음", "No difference"),
        "shipped": t("기본", "Default"),
        "constant": t("지표별 상수", "Constant"),
        "action": t("작용만 학습", "Fit action"),
        "release": t("분비만 학습", "Fit release"),
        "both": t("둘 다 학습", "Fit both"),
    }
    outcomes = {
        "glucose": t("혈당", "Glucose"),
        "insulin": t("인슐린", "Insulin"),
        "joint": t("종합", "Joint"),
    }
    items = []

    def add(slug, caption, title, body):
        items.append((slug, caption, title, body))

    def shifts(metric):
        panel = []
        for sample, head in [
            (early, t("초기 9묶음", "Earlier 9")),
            (
                later["all" if metric == "joint" else metric]["scores"],
                t("이후 4편", "Later 4"),
            ),
        ]:
            if metric == "insulin":
                head = (
                    t("초기 8묶음", "Earlier 8")
                    if sample is early
                    else t("이후 2편", "Later 2")
                )
            entries = []
            for key, color in [("null", "gray"), ("shipped", "teal"), ("both", "rust")]:
                row = sample[key]
                if sample is early:
                    row = row[metric]
                entries.append((who[key], row["mae"], color))
            panel.append(f"<h3>{head}</h3>" + bars(entries))
        return "".join(panel)

    summary = p.switch(
        lang + "-error",
        [(outcomes[k], shifts(k)) for k in ("joint", "glucose", "insulin")],
        t(
            "그림 1　식사 시각에 따른 면적 차이의 평균 절대오차, %p. 막대가 짧을수록 오차가 작다. 모든 축은 0~85다.",
            "Figure 1　Mean absolute error in the timing contrast, in percentage points. Shorter is better. All axes run from 0 to 85.",
        ),
    )
    add(
        "start",
        t("식사 시각과 두 지표", "Timing and two outcomes"),
        t(
            "혈당을 더 잘 맞추면 인슐린도 맞을까?",
            "If glucose fits better, does insulin?",
        ),
        f"""
<p class="eyebrow">{t("연구 초안 · AI 보조 · 미투고 · 동료 심사 전", "Research draft · AI assisted · No peer review or submission")}</p>
<p class="lead">{t("같은 식사를 낮과 밤에 먹으면 두 반응은 어떻게 달라질까? 기존 연구 9개 묶음에서 인슐린 작용과 분비의 하루 주기를 학습하자 혈당 오차는 줄고 인슐린 오차는 커졌다. 이후 연구 4편에서는 종합 오차도 커졌다.", "We asked how the same meal changes glucose and insulin responses across the day. Fitting two daily rhythms reduced glucose error and increased insulin error across nine study families. Joint error rose on four later studies.")}</p>
<div class="jump">{link("design", t("자료", "Design"))}{link("later", t("이후 연구", "Later studies"))}{link("shape", t("모형의 제약", "Model constraint"))}{link("sample", t("가상 검체", "Simulation"))}{link("notes", t("출처", "Sources"))}</div>
{summary}
<div class="cards"><div>{t("기존 자료에서 오차 변화", "Change on earlier studies")}<strong>{n(d["comparisons"]["both-shipped"]["joint"]["mean"], True)} {t("%p", "pp")}</strong><small>{t("9개 묶음 중 7개에서 감소", "Decreases in 7 of 9 families")}</small></div>
<div>{t("이후 자료에서 오차 변화", "Change on later studies")}<strong>{n(later["all"]["sensitivity"]["both"]["versus_shipped"], True)} {t("%p", "pp")}</strong><small>{t("평가 전에 계수와 예측을 고정", "Coefficients and predictions held fixed")}</small></div></div>
<p>{t("기본 모형과 두 계수를 모두 학습한 모형의 종합 오차를 비교했다. 같은 혈당 반응이라도 인슐린이 언제 얼마나 분비되는지에 따라 결과는 달라질 수 있다.", "These changes compare joint error for the two fitted coefficients against the default. Even for the same glucose response, the amount and timing of insulin release can matter.")}</p>
<p class="small">{t("연구별 평균을 이용한 후향적 비교다. 개인의 혈당이나 소변 검사 결과를 예측할 수 없다. 새 계수는 공개 모형에 적용하지 않았다.", "A retrospective comparison of study summaries. The new coefficients remain outside the public simulation. These results cannot predict an individual glucose reading or urine test.")}</p>
""",
    )

    add(
        "design",
        t("자료와 설계", "Data and design"),
        t(
            "같은 연구 안에서 낮과 밤을 비교했다",
            "We compared day and night within each study",
        ),
        f"""
<p>{t("Leung 등의 부록 3과 4에서 혈당 13쌍과 인슐린 11쌍을 모두 옮겼다. 같은 논문의 식사 조건은 한 묶음으로 두고 Holmback의 두 논문은 한 묶음으로 취급했다. 이 기준으로 9개 묶음 중 8개에서 두 지표가 모두 있었다.", "We transcribed all 13 glucose pairs and 11 insulin pairs in Leung et al., Appendices 3 and 4. Meal arms from the same reference stayed together. The two Holmback reports formed one family. Eight of nine families contributed both outcomes.")}</p>
<h3>{t("두 면적의 차이 C", "The contrast C between two areas")}</h3>
<div class="formula">C = 200 × (N − D) / (|N| + |D|)</div>
<p>{t("D와 N은 낮과 밤의 농도 곡선 아래 면적이다. 둘 다 0이면 C도 0이다. 총면적에는 기저값이 들어간다. 증분 면적은 기준값을 빼고 부호를 유지했다. Gibbs의 낮은 혈당지수 식사에서 혈당 면적은 142에서 309로 변해 C가 +74.06%다. 인슐린 면적은 1,356에서 1,077로 변해 −22.93%다.", "D and N are daytime and nighttime areas under the concentration curve. We set C to zero when both vanish. Total areas include baseline. Simulated incremental areas subtract baseline and retain the sign. For the Gibbs low-GI meal, glucose areas of 142 and 309 yield +74.06%. Insulin areas of 1,356 and 1,077 yield −22.93%.")}</p>
<h3>{t("모형의 두 계수", "Two daily rhythms")}</h3>
<div class="formula">c(t) = cos(2π(t − 570)/1440)<br>{t("인슐린 작용", "Action")} × (1 + a c(t))　·　{t("분비", "Release")} × (1 + b c(t))</div>
<p>{t("t는 자정부터 센 현지 시각(분)이다. 둘 다 09시 30분에 코사인이 최대다. 기본값은 a = 0.22, b = 0이다. a는 0~0.33, b는 −0.22~0.22에서 0.055 간격으로 총 63개 조합을 비교했다. 위상과 제거율은 고정했다.", "Local minute t runs from midnight. The cosine peaks at 09:30. Defaults are a = 0.22 and b = 0. We examined 63 pairs in steps of 0.055, with a from 0 to 0.33 and b from −0.22 to 0.22. Phase and clearance stayed fixed.")}</p>
<h3>{t("원래의 식사를 얼마나 재현했나?", "How closely did we recreate the meals?")}</h3>
<p>{t("35세, 72 kg, 기준 혈당 90 mg/dL인 가상 인물을 매번 같은 공복 상태에서 시작했다. 혼합식의 기본값은 탄수화물 75 g, 지방과 단백질 각각 15 g, 식사 시간 15분이다. 음식 정보에 따라 여섯 대표 식단 중 하나를 골랐다. 시간 범위가 빠진 표에는 180분을 가정하고 매분 사다리꼴로 적분했다.", "Each run starts with the same fasting state for a synthetic 35-year-old, 72 kg person at 90 mg/dL glucose. The mixed proxy has 75 g carbohydrate, 15 g each of protein and fat, consumed over 15 minutes. We chose among six meal proxies from the meal descriptions. When the tables omitted duration we used 180 minutes. Integration used one-minute trapezoids.")}</p>
<p class="small">{report("DAYTIME_PLAN.md", t("첫 설계", "Initial design"))}　·　{report("daytime_areas.tsv", t("24쌍의 수치와 원 단위", "All 24 pairs and original units"))}　·　{t("단위 배율은 상쇄되어도 기저선과 적분 구간의 차이는 남는다.", "Common scale factors cancel. Baseline and window choices still matter.")}</p>
""",
    )
    scores = p.table(
        t("표 1　절대오차, %p", "Table 1　Absolute error, percentage points"),
        [t("모형", "Model"), *outcomes.values()],
        [
            (who[key], *(n(early[key][metric]["mae"]) for metric in outcomes))
            for key in who
        ],
    )
    delta = d["comparisons"]["both-shipped"]
    diffs = p.table(
        t(
            "표 2　두 계수 학습 후 기본 대비 오차 변화",
            "Table 2　Change in error after fitting both coefficients",
        ),
        [
            t("평가", "Measure"),
            t("차이", "Change"),
            t("95% 구간", "95% interval"),
            t("개선", "Improved"),
        ],
        [
            (
                label,
                n(delta[k]["mean"], True),
                p.ci(delta[k]["interval"], 2),
                f"{delta[k]['improved']}/{delta[k]['families']}",
            )
            for k, label in outcomes.items()
        ],
    )
    add(
        "fit",
        t("묶음별 교차 검증", "Leave-one-family-out"),
        t("두 지표의 오차가 갈라졌다", "The two errors moved apart"),
        f"""
<p>{t("각 묶음을 차례로 숨기고 나머지 여덟 묶음으로 계수를 골랐다. 훈련 묶음의 종합 절대오차가 최소인 조합을 썼다. 한 묶음 안에서는 같은 지표의 조건별 오차를 평균한 뒤 지표끼리 평균했다. 그다음 묶음별 결과를 똑같은 비중으로 합쳤다.", "We held out each family in turn and selected coefficients by minimum joint absolute error on the other eight. Within a family we averaged conditions per outcome and then available outcomes. Each family received equal weight in the final score.")}</p>
{scores}
<p>{t("혈당 평균 13쌍은 모두 밤에 컸다. 인슐린은 11쌍 중 3쌍이 반대였다. 기본 모형의 두 지표는 한 번도 반대 방향을 보이지 않았다. 지표마다 하나의 고정값을 학습해도 종합 오차는 기본 모형과 비슷했다.", "All 13 glucose means rose at night. Insulin moved in the opposite direction in three of 11 pairs. The default model never gave opposite directions here. A learned constant per outcome came close to its joint score.")}</p>
{diffs}
<p class="small">{t("50,000회 묶음 재표집의 백분위 구간이다. 각 묶음에 대해 이미 계산한 오차를 재사용했다. 훈련 자료가 겹치며, 원 연구의 표본 오차나 재학습 변동은 포함하지 않는다.", "Percentile intervals use 50,000 resamples of the family errors, without refitting. Training sets overlap. These intervals omit uncertainty in the source means and changes that refitting could introduce.")}</p>
<div class="summary"><p>{t("9번 모두 작용 계수가 탐색 상한 0.33에 닿았다. 더 큰 계수가 옳다는 증거는 부족하다. 이후의 네 연구를 보기 전에 전체 자료로 a = 0.33, b = 0.165를 정하고 수치 예측을 저장했다.", "The action coefficient reached the grid limit of 0.33 in all nine fits. The data cannot establish a higher value. We fitted a = 0.33 and b = 0.165 to all earlier families and saved numerical forecasts before reading the designated pairs in four later studies.")}</p></div>
""",
    )

    labels = [
        t("간식 · 센서", "Snack · sensor"),
        t("아침형 · 센서", "Early · sensor"),
        t("저녁형 · 센서", "Late · sensor"),
        t("경구 · 혈당", "Oral · glucose"),
        t("경구 · 인슐린", "Oral · insulin"),
        t("주간 · 혈당", "Shift · glucose"),
        t("주간 · 인슐린", "Shift · insulin"),
    ]
    primary = p.table(
        t("표 3　발표된 반응과 예측값 C, %", "Table 3　Reported and predicted C, %"),
        [t("조건", "Challenge"), t("관측", "Observed"), who["shipped"], who["both"]],
        [
            (
                label,
                n(r["observed"], True),
                n(r["predicted"]["shipped"], True),
                n(r["predicted"]["both"], True),
            )
            for label, r in zip(labels, e["primary"], strict=True)
        ],
    )
    by_source = p.table(
        t(
            "표 4　측정 방식별 종합 오차, %p",
            "Table 4　Joint error by study type, percentage points",
        ),
        [t("연구", "Studies"), who["null"], who["shipped"], who["both"]],
        [
            (
                label,
                *(
                    n(later[key]["scores"][m]["mae"])
                    for m in ("null", "shipped", "both")
                ),
            )
            for key, label in [
                ("sensor", t("센서 2편", "Sensor, 2")),
                ("plasma", t("혈장 2편", "Plasma, 2")),
                ("all", t("전체 4편", "All 4")),
            ]
        ],
    )
    add(
        "later",
        t("외부 연구 4편", "Four later studies"),
        t(
            "발표 시기가 다른 연구에서 순위가 바뀌었다",
            "The ranking changed in later studies",
        ),
        f"""
<p>{t("발표된 연구 4편을 목적에 맞춰 골랐다. 각 논문에는 같은 가중치를 주고 두 결과가 있는 경우 절반씩 나눴다. 센서 연구는 간식과 혈당지수가 높은 식사, 혈장 연구는 경구 포도당과 모의 주간 근무일의 식사였다.", "We deliberately selected four published studies. Each study received one vote, split equally when there were two outcomes. Sensor studies tested a snack and a high-GI meal. Plasma studies used oral glucose and meals on a simulated day shift.")}</p>
{primary}
<p class="small">{t("간질액 센서의 세 행은 120분 증분 면적, 경구는 120분 총면적, 주간 근무는 식후 30~210분 증분 면적이다. 기기와 시험 식사가 함께 달라서 결과의 차이를 센서 탓으로 돌리기 어렵다.", "The first three rows use 120-minute incremental interstitial glucose area. The oral test uses 120-minute total area. The shift comparison uses incremental area over minutes 30–210. Device and challenge differ together.")}</p>
{by_source}
<p>{t("분비와 작용을 함께 학습하자 혈장 두 연구의 오차는 10.45%p 줄고 센서 두 연구에서는 20.90%p 늘었다. 주간 근무 실험의 막대를 위아래 2픽셀씩 독립적으로 움직여도 전체 오차의 증가는 5.22%p였다. 표본 오차와 모형의 불확실성은 포함하지 않았다.", "Fitting both terms lowered error by 10.45 points in the plasma studies and raised it by 20.90 in the sensor studies. Shifting the day-shift bars independently by up to two pixels left the overall increase at 5.22 points. This check covers neither sampling uncertainty nor uncertainty in the model.")}</p>
<p class="small">{report("DAYTIME_EXTERNAL_PLAN.md", t("고정한 예측과 설계", "Frozen forecasts and design"))}　·　{report("DAYTIME_EXTERNAL.md", t("앞서 먹은 식사와 그래프 판독", "Meal history and figure readings"))}</p>
""",
    )
    traces = p.switch(
        lang + "-trace",
        [
            (outcomes["glucose"], curves(shape["shipped"], "glucose", t)),
            (outcomes["insulin"], curves(shape["shipped"], "hormone", t)),
        ],
        t(
            "그림 2　기본 모형의 식후 120분. 마지막 30분을 옅게 칠했다. 곡선은 모두 계산값이다. 원 논문의 개인 자료는 없다.",
            "Figure 2　Simulations over 120 minutes. Shading marks the last 30 minutes. No participant traces were available.",
        ),
    )
    checks = s["replays"]
    retest = p.table(
        t(
            "표 5　한 연구의 조건을 바꾼 후 전체 오차, %p",
            "Table 5　Errors in points after changing one family",
        ),
        [
            t("시간과 GI", "Window and GI"),
            t("기본 종합", "Default joint"),
            t("학습 종합", "Fitted joint"),
            t("학습 인슐린", "Fit insulin"),
        ],
        [
            (
                key,
                p.number(r["shipped"]["all"]["joint"], 3),
                p.number(r["both"]["all"]["joint"], 3),
                p.number(r["both"]["all"]["insulin"], 3),
            )
            for key, r in zip(
                [
                    "180 min · 45/85",
                    "120 min · 45/85",
                    "180 min · 37/73",
                    "120 min · 37/73",
                ],
                checks.values(),
                strict=True,
            )
        ],
    )
    add(
        "case",
        t("한 연구의 재점검", "Revisiting one study"),
        t("식후 2시간까지만 비교하면?", "What changes at two hours?"),
        f"""
<p>{t("결과를 본 뒤 Gibbs의 낮은 혈당지수 식사를 골랐다. 원 논문 초록에 따르면 10명이 08시와 20시에 혈당지수 37과 73인 식사를 했고 120분간 채혈했다. 부록의 면적 표에 없던 두 정보를 반영해 학습을 반복했다.", "After seeing the results we selected the low-GI Gibbs meal. The original abstract reports ten participants, GI 37 and 73 meals at 08:00 and 20:00 and two hours of sampling. We repeated all fits using these details.")}</p>
{traces}
{retest}
<p>{t("GI 37, 120분 조건에서 이 연구를 빼고 학습한 모형은 혈당 +38.32%, 인슐린 +17.06%를 예측했다. 보고된 두 평균의 방향은 달랐다. 원 연구에서는 인슐린 차이가 확인되지 않았고 편차도 컸다.", "At GI 37 over 120 minutes the model fitted without this study predicted +38.32% for glucose and +17.06% for insulin. The reported means moved in opposite directions. Insulin dispersion was large and the original study detected no difference in insulin response.")}</p>
""",
    )

    tails = p.table(
        t(
            "표 6　저녁에 늦게 나타나는 유효 입력의 비율",
            "Table 6　Share of effective evening input late in the window",
        ),
        [
            t("마지막 구간", "Final period"),
            t("최대 F", "Max F"),
            t("필요한 F", "F needed"),
            t("Q 하한", "Q bound"),
        ],
        [
            (
                f"{x['minutes']} min",
                n(100 * x["max_input_tail"]) + "%",
                n(100 * x["need_input_tail"]) + "%",
                p.number(x["grid_lower_bound"], 4),
            )
            for x in shape["late"]
        ],
    )
    add(
        "shape",
        t("작용과 분비의 제약", "A constraint on the model"),
        t("시간을 늦춰도 맞추기 어려운 두 면적", "Why a delay alone falls short"),
        f"""
<p>{t("각 지표의 밤 면적을 낮 면적으로 나누고, 인슐린의 비를 혈당의 비로 나눠 Q를 구했다. 이 식사의 평균에서 Q는 0.3650이다. 인슐린이 같다고 가정하면 0.4595다. 같은 조건의 모형 63개는 0.6426~1.5568이었다.", "Divide evening by morning area for each outcome. Divide the insulin ratio by the glucose ratio to get Q. The published means give Q = 0.3650. Equal insulin areas would give 0.4595. Across 63 simulations Q ranged from 0.6426 to 1.5568.")}</p>
<div class="formula">Q = (1077 / 1356) / (309 / 142) ≈ 0.3650</div>
<h3>{t("마지막 몇 분의 영향", "The effect of the final minutes")}</h3>
<p>{t("고정된 제거율 때문에 마지막에 분비된 인슐린은 관찰 구간 안에서 면적에 덜 기여한다. 공복 대비 인슐린을 x, 다음 분까지 남는 비율을 R, 1분간의 분비 중 제거 후 남는 유효 입력을 u라고 하자. 모형은 120분에서 관찰을 멈춘다.", "At a fixed clearance rate a later release contributes less area before the end of observation. Let x denote insulin above fasting, R the fraction retained per minute and u the effective input from that minute after clearance. We stop at 120 minutes.")}</p>
<div class="formula">x[m+1] = R x[m] + u[m]　·　R ≈ 0.886921<br>W(j) = (1 − R<sup>j</sup>) / (1 − R) + ½ R<sup>j</sup></div>
<p>{t("한 입력은 이후 j분 동안 가중치 W(j)만큼 면적에 기여한다. 혈당 증분 면적당 유효 입력 총량의 밤낮 비 H는 최저 0.64273이었다. 저녁 입력 중 마지막 L분의 비중이 F라면, 마지막 구간을 빼고 그 앞의 입력에 가장 작은 가중치를 적용해도 다음 하한이 남는다.", "An input with j steps remaining has area weight W(j). The evening-to-morning ratio H of total effective input per unit incremental glucose area was at least 0.64273 on the grid. F is the final L-minute share of evening input. Dropping that block and using the smallest earlier weight gives a lower bound.")}</p>
<div class="formula">Q ≥ H (1 − F) W(L) / W(119)</div>
{tails}
<p>{t("마지막 30분만 보면 저녁 유효 입력의 41.71% 이상이 이 구간에 필요했다. 모형에서 그 비율은 최대 23.65%였다. 식사량, 위 배출, 인슐린 제거율을 바꾸면 이 숫자도 달라질 수 있다.", "At least 41.71% of effective evening input would have to arrive in the last 30 minutes. The simulated maximum was 23.65%. Dose, gastric emptying and clearance assumptions can change these results.")}</p>
<p class="small">{t("Q = 0.3650에 필요한 최소 F는 세 구간 모두 모의 최댓값보다 컸다. 이는 선택한 가상 식사와 탐색 격자에 대한 계산 제약이다. 표본 오차를 고려한 신뢰한계나 생리학적 한계로 해석할 수 없다.", "The minimum F needed for Q = 0.3650 exceeded the simulated maxima. The numerical bound applies to this meal proxy and grid. It cannot establish a confidence limit or a biological limit.")}　{report("DAYTIME_SHAPE.md", t("두 방식의 유도와 검산", "Derivation and checks"))}</p>
""",
    )

    def demo(metric, digits, unit):
        rows = []
        for row in d["illustrations"]:
            a, b = row["runs"]
            rows.append(
                (
                    f"{row['a']:.2f} / {row['b']:.3f}",
                    p.number(a[metric], digits),
                    p.number(b[metric], digits),
                    p.number(b[metric] - a[metric], digits, True),
                )
            )
        return p.table(unit, ["a / b", "08:00", "22:10", t("차이", "Difference")], rows)

    example = p.switch(
        lang + "-sample",
        [
            (label, demo(key, 2, unit))
            for label, key, unit in [
                (
                    t("요당", "Urine"),
                    "mgDl",
                    t("검체 농도, mg/dL", "Sample concentration, mg/dL"),
                ),
                (
                    t("포도당 양", "Mass"),
                    "mg",
                    t("검체의 포도당, mg", "Glucose in the sample, mg"),
                ),
                (
                    t("혈당 최고점", "Peak"),
                    "peak",
                    t("최고 혈당, mg/dL", "Peak blood glucose, mg/dL"),
                ),
            ]
        ],
        t(
            "표 7　계수별 가상 검체. 첫 두 행이 시각 보정이 없는 경우와 기본값이다. 아래 세 행은 연구용으로만 계산했다.",
            "Table 7　Synthetic samples. The first rows show no time modulation and the default clock. The last three rows use research settings only.",
        ),
    )
    add(
        "sample",
        t("검증 범위 밖의 예시", "Outside the tested range"),
        t(
            "시각 가정이 모의 요당을 바꿨다",
            "A clock assumption changes simulated urine glucose",
        ),
        f"""
<p>{t("가상 인물이 20분간 초코파이 468 g을 먹고 60분 쉰 뒤 방광을 비운다. 탄수화물은 300 g, 이 중 당류는 168 g이다. 검체는 항상 164 mL다. 분비 계수와 작용 계수만 바꾸면 어떤 차이가 날까?", "A virtual person eats 468 g of chocolate pies over 20 minutes, rests for an hour and empties the bladder. The meal contains 300 g of carbohydrate, including 168 g of sugars. Each sample is 164 mL. How much can the two coefficients change the result?")}</p>
{example}
<p>{t("모형은 신장에서 포도당을 다시 흡수하는 양에 한계를 두고 소변으로 이동하는 시간을 반영한다. 최고 혈당 변화가 비교적 작아도 검체 농도는 크게 달라질 수 있다. 음식의 당류가 그대로 배출된다는 뜻은 아니다.", "The renal model limits glucose recovery and delays delivery to the bladder. A moderate change in peak glucose can translate into a large difference in sample concentration. This calculation cannot identify which sugars in a meal reached the urine.")}</p>
<div class="summary"><p><b>{p.link("../#world/meal-time", t("집에서 시각 보정을 켜고 끄기", "Try both clocks in the apartment"))}</b></p>
<p>{t("표의 기준 혈당은 90 mg/dL다. 공개 데모 인물은 88.9 mg/dL에서 시작하므로 값이 다르다. A는 시각에 따라 작용이 변하고 B는 그 배율이 1이다. 두 경로 모두 인슐린 농도는 계속 변한다.", "This table starts at 90 mg/dL. The public demo starts at 88.9 mg/dL and gives different results. A varies insulin action with time and B fixes the multiplier at 1. Insulin concentration still changes in both.")}</p></div>
<p class="small">{t("이 섭취량은 검증 범위를 벗어난다. 앞의 연구는 요당에 대한 검증 자료를 제공하지 않는다. 식사나 건강에 관한 의사결정에 사용할 수 없다.", "This portion lies outside validation. The preceding studies provide no check of urine glucose. These calculations cannot guide personal diet or care.")}</p>
""",
    )

    sources = [
        (
            "10.1080/07420528.2019.1683856",
            "Leung et al. · Chronobiol Int",
            t("낮과 밤의 식후 반응 문헌 검토", "Systematic review of meal timing"),
        ),
        (
            "10.1016/j.clnu.2013.09.018",
            "Gibbs et al. · Clin Nutr",
            t("혈당지수와 채혈 시간", "GI and two-hour sampling"),
        ),
        (
            "10.1080/07420528.2022.2105230",
            "Timmer et al. · Chronobiol Int",
            t("간식, 표 3", "Snack, Table 3"),
        ),
        (
            "10.1007/s00394-024-03372-4",
            "Stutz et al. · Eur J Nutr",
            t("일주기 유형, 표 2", "Chronotypes, Table 2"),
        ),
        (
            "10.1111/jdi.13810",
            "Fujimoto et al. · J Diabetes Investig",
            t("경구 검사, 그림 1", "Oral glucose, Figure 1"),
        ),
        (
            "10.1111/nbu.70060",
            "Khan Sullivan et al. · Nutr Bull",
            t("교대 근무, 그림 4", "Shifts, Figure 4"),
        ),
    ]
    citation = "".join(
        f"<li>{doi(code, name)} · {label}</li>" for code, name, label in sources
    )
    add(
        "notes",
        t("해석과 재현", "Interpretation and replication"),
        t("다음 실험에서 측정할 것", "What the next study should measure"),
        f"""
<p class="lead">{t("두 지표를 같은 시각에 측정하고 식사 전과 두 시간 이후의 변화까지 남겨야 한다. 한쪽 지표를 개선한 모형이 다른 쪽도 개선하는지 새 참가자에서 따로 평가하는 것이 다음 과제다.", "Measure both outcomes on the same schedule, including repeated baseline samples and observations beyond two hours. Evaluate gains for each outcome separately in new participants.")}</p>
<p>{t("앞서 먹은 음식도 중요하다. 간식 전에 보고된 평균 식사를 넣으면 모의 혈당 차이는 +14.96%에서 −8.81%로 관측 방향에 가까워진다. 주간 근무일에서는 반대로 +17.78%가 −50.86%가 되어 관측 방향에서 멀어진다. C-펩타이드를 함께 측정하면 분비와 제거를 구분하는 데 도움이 된다.", "History matters. Adding the reported mean preceding meals shifted the simulated snack glucose contrast from +14.96% to −8.81%, toward the observed direction. For day shifts the same idea moved it away, from +17.78% to −50.86%. Concurrent C-peptide could help distinguish secretion from clearance.")}</p>
<p>{t("연구 수가 적고 모집단, 공복 조건과 활동 기록이 다르다. 분석 전 공개 등록은 하지 않았다. 이후 연구 네 편에서 얻은 오차를 새 개인이나 모집단에 적용할 근거는 부족하다.", "Few studies were available. Populations, fasting conditions and activity records differ. This retrospective work was not preregistered. Four later studies cannot establish expected error for a new person or population.")}</p>
<h3>{t("공개 자료와 문헌", "Public sources")}</h3>
<ol class="cites">{citation}</ol>
<p class="small">{doi("10.6084/m9.figshare.11298530", "Leung et al., Taylor & Francis, 2019")} · {p.link("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")} · {t("부록 3과 4의 집단 평균을 옮기고 변수명과 단위를 정리해 상대 차이를 계산했다. Gibbs의 부록 연도는 2015, 인쇄 연도는 2014다.", "We transcribed group means from Appendices 3 and 4, shortened labels, recorded units and calculated contrasts. The tables list Gibbs as 2015. Print publication was in 2014.")}</p>
<h3>{t("재현 자료", "Reproduction")}</h3>
<p class="small">{report("DAYTIME.md", t("초기 평가와 원자료", "Development"))}　·　{report("DAYTIME_EXTERNAL.md", t("외부 재검사", "Transfer"))}　·　{report("DAYTIME_SHAPE.md", t("유도와 시간창", "Bounds"))}　·　{report("daytime_shape.py", t("계산 코드", "Code"))}　·　{report("RENAL_GLUCOSE.md", t("별도 신장 검토", "Renal evaluation"))}</p>
""",
    )
    return p.pages(lang, 20, t("식사 시각과 두 지표", "Timing and two outcomes"), items)


def render():
    """Generate study 20 from three checked-in reports."""
    return p.render(
        "같은 식사, 다른 시각 · The same meal at different times", article, load()
    )


if __name__ == "__main__":
    p.run(PAPER, render)
