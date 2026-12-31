"""Bilingual, script-free comparison of external post-meal exercise contrasts."""

from __future__ import annotations

import argparse
import json

if __package__:
    from . import meal_ride_assets as assets
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    import meal_ride_assets as assets
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p

m = assets.m
PAGE = m.HERE.parents[1] / "docs/research/meal-ride.html"
RESULT = "ce38da4e63b861516f1c0c7d5b018565fead5ed7"
STRUCTURE = "b202bffb30c06522bbe2218b97b4e0586bca5d29"
REPO = "https://github.com/yj-yu/human-worldmodel"
WEB = "https://yj-yu.github.io/human-worldmodel/"
SITE = "?lang=auto#world/meal-ride"
TITLE = p(
    "식후 자전거 운동이 혈당을 얼마나 바꾸는지 예측할 수 있을까?",
    "Can a model predict how cycling after a meal changes glucose?",
)
NAMES = {
    "sensor": p("센서 학습", "Sensor fit"),
    "capillary": p("손끝혈 학습", "Fingerstick fit"),
    "filtered_capillary": p("손끝혈 + 필터", "Fingerstick + filter"),
    "filtered_studio": p("전신 + 필터", "Body + filter"),
    "zero": p("차이 0", "Zero effect"),
}
SCHEDULE = {
    "immediate": p("즉시", "Immediate"),
    "delayed": p("20분 후", "After 20 min"),
    "breaks": p("3회 분할", "Three bouts"),
    "early": p("15분 후", "After 15 min"),
    "late": p("45분 후", "After 45 min"),
}
STUDIES = {
    "sensor": ("immediate", "delayed", "breaks"),
    "capillary": ("early", "late"),
}
MODEL = {
    "sensor": ("sensor", "filtered_capillary", "filtered_studio", "zero"),
    "capillary": ("capillary", "zero"),
}
STYLE = """
:root{--ink:#17363d;--blue:#405ca4;--rust:#b04514;--soft:#779188}
header{max-width:1100px}
header p{max-width:950px}
.lede{line-height:1.57}
.note{border-left:3px solid var(--teal);padding-left:16px}
.print{display:none}
nav a{white-space:normal}
h3{font-size:1.12rem;margin:1.4em 0 .5em}
.picker{column-gap:5px;row-gap:8px;margin-top:8px}
.picker div{display:flex;gap:3px;align-items:center;flex-wrap:wrap}
.picker b{margin-right:6px;font-size:.87rem}
.picker div+div{margin-left:16px}
.picker label{border:1px solid var(--line);font-size:.82rem;padding:7px 12px}
#timing .result{padding:15px 0 0}
.trial{display:grid;grid-template-columns:1.25fr 1fr;gap:32px;align-items:center;background:white;border:1px solid var(--line);border-radius:12px;padding:24px}
.trial h2{margin:0 0 16px;font-size:1.46rem}
.trial table{font-size:.87rem}
.trial .desc{font-size:.92rem}
.trial td:nth-child(2){color:var(--teal);font-weight:bold}
.trial td:nth-child(3){color:var(--rust)}
.trial svg{display:block;width:100%;max-width:580px;height:auto}
.trial .key{font-size:.82rem;display:flex;gap:12px;flex-wrap:wrap;margin:4px 0 0;align-items:center}
.key span{white-space:normal}
.key b::before{content:"";display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--teal);margin-right:6px}
.key b:nth-child(2)::before{background:var(--rust);border-radius:1px}
.key b:nth-child(3)::before{background:var(--blue);transform:rotate(45deg);border-radius:0}
.trial small{margin-top:14px;font-size:.82rem}
.guide{margin:15px 0}
.context{padding:18px 0;display:grid;grid-template-columns:1fr 1fr;gap:34px}
.context section{border-top:2px solid var(--teal);padding:10px 2px}
.context h3{margin:0}
.context p{font-size:.97rem}
article h2{margin-top:1em}
.panel{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:42px}
.panel h3{margin-top:.6em}
.panel :is(td,th){white-space:normal;overflow-wrap:normal}
.panel .guide{margin-top:10px}
.panel table{margin-top:15px}
.compact{margin-top:1.8em}
.compact table{font-size:.88rem;table-layout:fixed}
.compact table th:first-child{width:23%}
.compact :is(td,th){white-space:normal;overflow-wrap:normal}
.truth{font-weight:bold;color:var(--teal)}
.refs{padding-left:18px}
.sources a{display:inline-block;margin-right:1.2em}
@media(max-width:1030px){
 .trial,.panel,.context{grid-template-columns:1fr;gap:16px}
 .trial svg{margin:auto}
 .picker div+div{margin-left:0}
 .trial{padding:16px}
 .panel table{font-size:.85rem}
}
@media(max-width:590px){
 .trial h2{font-size:1.27rem}
 .picker div{gap:5px}
 .picker b{width:100%}
 .picker label{padding:7px 10px}
 .trial{padding:14px}
 .trial .key{font-size:.75rem;gap:10px}
 .trial table,.panel table,.compact table{font-size:clamp(11px,3.37vw,14px)}
 .trial .desc{font-size:.9rem}
 .compact :is(th,td),.panel :is(th,td){padding:8px 3px}
 .compact table{table-layout:auto}
 .compact table th:first-child{width:auto}
 .compact th{hyphens:auto;overflow-wrap:anywhere}
 .panel table:first-of-type th:first-child{width:31%}
}
@media(max-width:357px){
 .trial{padding:10px}
 .picker label{font-size:.76rem;padding:6px 8px}
 .trial table,.panel table,.compact table{font-size:10.6px}
 .compact :is(th,td),.panel :is(th,td){padding:7px 2px}
}
@media print{
 .print{display:block}
 .print .trial{margin:8px 0}
 #timing{display:none}
 .context{gap:14px;padding:10px 0}
 .context,.panel{grid-template-columns:1fr 1fr;gap:14px}
 .trial{grid-template-columns:minmax(0,1fr) minmax(0,.96fr);padding:9px 12px;gap:15px}
 .trial h2{font-size:12pt;margin:0 0 8px}
 .trial .desc,.trial small,.trial .key{font-size:8pt}
 .trial table,.panel table,.compact table{font-size:8.5pt}
 .trial .key{gap:6px}
 .trial svg{height:135px}
 .trial small{margin-top:5px}
 .trial th,.trial td{padding:4px 3px}
 .guide,.refs{font-size:8.7pt;margin-block:8px}
 .compact{margin-top:1em}
 article{break-before:page;border-top:2px solid #00655a}
 article h2{font-size:15pt;margin-top:10px}
 article h3{margin-top:12px}
 .panel p,.context p{font-size:9.4pt}
 .method p{font-size:9.6pt}
}
"""


def signed(v):
    return f"{v:+.2f}".replace("-", "−") if round(v, 2) else "0.00"


def table(caption, labels, rows):
    head = "".join(f'<th scope="col">{v}</th>' for v in labels)
    body = "".join(
        '<tr><th scope="row">'
        + r[0]
        + "</th>"
        + "".join(f"<td>{x}</td>" for x in r[1:])
        + "</tr>"
        for r in rows
    )
    return f"<table><caption>{caption}</caption><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>"


def clock(signal, trial):
    if signal == "sensor":
        return [f"{v - 30}–{v}" for v in trial["blocks"]]
    return [str(v) for v in trial["minutes"]]


def graph(signal, trial):
    labels = clock(signal, trial)
    cgm = signal == "sensor"
    rows = [
        (trial["observed"], "#00655a"),
        (trial["methods"][signal]["prediction"], "#b04514"),
    ]
    if cgm:
        rows.append((trial["methods"]["filtered_capillary"]["prediction"], "#405ca4"))
    ticks = [-24, -16, -8, 0, 8, 16] if cgm else [-10, -5, 0, 5, 10]

    def y(x):
        return 170 - 146 * (x - ticks[0]) / (ticks[-1] - ticks[0])

    grid = []
    for v in ticks:
        color = "#8da5a2" if v else "#0b252e"
        opacity = 0.31 if v else 0.9
        grid.append(
            f'<path d="M43 {y(v):.2f}H476" stroke="{color}" opacity="{opacity}"/><text text-anchor="end" x="33" y="{y(v) + 4:.2f}">{v:+d}</text>'
        )
    spacing = 430 / len(labels)
    bars = []
    for i, label in enumerate(labels):
        x = 44 + spacing * (i + 0.5)
        bars.append(f'<text x="{x:.2f}" y="194" text-anchor="middle">{label}</text>')
        for j, (values, color) in enumerate(rows):
            u = x + (j - (len(rows) - 1) * 0.5) * 19
            v = y(values[i])
            bars.append(
                f'<path d="M{u:.2f} {y(0):.2f}V{v:.2f}" stroke="{color}" stroke-width="2.4"/>'
            )
            if j == 0:
                bars.append(
                    f'<circle cx="{u:.2f}" cy="{v:.2f}" r="5.4" fill="{color}"/>'
                )
            else:
                bars.append(
                    f'<rect x="{u - 4.6:.2f}" y="{v - 4.6:.2f}" width="9.2" height="9.2" fill="{color}" transform="rotate({45 if j == 2 else 0} {u:.2f} {v:.2f})"/>'
                )
    legend = p("실측", "Observed")
    controls = f"<b>{legend}</b><b>{NAMES[signal]}</b>"
    if cgm:
        controls += f"<b>{NAMES['filtered_capillary']}</b>"
    return f"""<div><svg aria-hidden="true" viewBox="0 0 486 207" font-size="14.5" font-family="Arial,sans-serif" fill="#213e43">
<text x="43" y="12" font-size="12.5">mg/dL</text>
{"".join(grid + bars)}</svg><div class="key">{controls}</div></div>"""


def trial_panel(x, signal, arm):
    trial = x["trials"][signal]["schedules"][arm]
    sensor = signal == "sensor"
    if sensor:
        title = "Frankfurt · " + SCHEDULE[arm]
        explain = p(
            "20명 · 식사 종료 후 각 30분간의 센서 평균",
            "20 participants · Half-hour sensor means after meal completion",
        )
        gap = p(
            "운동한 시간은 모두 15분입니다. 3회 분할은 30분, 60분, 90분에 각각 5분씩으로 두었습니다.",
            "Each schedule has 15 minutes of cycling. We placed the three five-minute bouts at 30, 60 and 90 minutes.",
        )
    else:
        title = "Dunedin · " + SCHEDULE[arm]
        n = 38 if arm == "early" else 40
        explain = p(
            f"{n}명 · 첫 입 기준, 운동 시작 뒤 손끝혈 채혈",
            f"{n} participants · Fingersticks after cycling starts, timed from first bite",
        )
        gap = p(
            "무부하로 10분간 40 rpm을 유지했습니다. 실제로 잰 시점만 표시합니다.",
            "Ten minutes at 40 rpm without external resistance. Only measured times are shown.",
        )
    cols = [p("분", "Min"), p("실측", "Observed"), NAMES[signal]]
    methods = [signal]
    if sensor:
        methods.append("filtered_capillary")
        cols.append(NAMES["filtered_capillary"])
    rows = [
        [
            t,
            signed(trial["observed"][i]),
            *[signed(trial["methods"][k]["prediction"][i]) for k in methods],
        ]
        for i, t in enumerate(clock(signal, trial))
    ]
    vals = table("", cols, rows)
    return f"""<div class="trial">{graph(signal, trial)}
<section><h2>{title}</h2><div class="desc">{explain}</div>{vals}<small>{gap}</small></section></div>"""


def compare(x):
    inputs = []
    items = []
    groups = []
    style = []
    for signal, arms in STUDIES.items():
        site = (
            "Frankfurt · CGM"
            if signal == "sensor"
            else "Dunedin · " + p("손끝혈", "Fingerstick")
        )
        labels = []
        for k in arms:
            checked = " checked" if k == "immediate" else ""
            inputs.append(f'<input id="show-{k}" type="radio" name="arm"{checked}>')
            labels.append(f'<label for="show-{k}">{SCHEDULE[k]}</label>')
            style.append(
                f"#show-{k}:checked~.picker [for=show-{k}]{{background:var(--teal);color:white}}"
            )
            style.append(
                f"#show-{k}:focus-visible~.picker [for=show-{k}]{{outline:3px solid var(--orange);outline-offset:4px}}"
            )
            style.append(f"#show-{k}:checked~.view-{k}{{display:block}}")
            items.append(
                f'<div class="result view-{k}">{trial_panel(x, signal, k)}</div>'
            )
        groups.append(f"<div><b>{site}</b>{''.join(labels)}</div>")
    return (
        "\n".join(style),
        f'<section id="timing">{"".join(inputs)}<div class="picker">{"".join(groups)}</div>{"".join(items)}</section>',
    )


def summary(x, signal):
    site = x["trials"][signal]
    arms = STUDIES[signal]
    cgm = signal == "sensor"
    caption = (
        "Frankfurt · " + p("센서 구간 평균", "CGM block means")
        if cgm
        else "Dunedin · " + p("손끝혈 채혈", "Fingersticks")
    )
    titles = [p("모형", "Model"), *[SCHEDULE[k] for k in arms], p("평균", "Mean")]
    rows = []
    for method in MODEL[signal]:
        cells = [site["schedules"][k]["methods"][method]["mae"] for k in arms]
        end = site["summary"][method]["mae"]
        rows.append(
            [
                NAMES[method],
                *[f"{v:.2f}" for v in cells],
                f'<span class="truth">{end:.2f}</span>',
            ]
        )
    return table(caption, titles, rows)


def comparison_tables(x):
    blocks = x["trials"]["sensor"]["schedules"]
    arm_keys = STUDIES["sensor"]
    contrast = table(
        p(
            "별도 보고된 두 시간 평균 · mg/dL",
            "Separately reported two-hour means · mg/dL",
        ),
        [
            p("일정", "Schedule"),
            p("실측", "Observed"),
            NAMES["sensor"],
            NAMES["filtered_capillary"],
            NAMES["filtered_studio"],
        ],
        [
            [
                SCHEDULE[k],
                signed(blocks[k]["two_hour_printed"]),
                *[
                    signed(blocks[k]["methods"][name]["two_hour_estimate"])
                    for name in MODEL["sensor"][:-1]
                ],
            ]
            for k in arm_keys
        ],
    )
    bounds = x["bounds"]
    gap = table(
        p(
            "논문 반올림만 허용한 오차 차이 · mg/dL",
            "Error gaps allowed by rounding alone · mg/dL",
        ),
        [
            p("손끝혈 학습 − 차이 0", "Fingerstick fit minus zero"),
            p("하한", "Lower"),
            p("상한", "Upper"),
        ],
        [
            [title, signed(lo), signed(hi)]
            for title, (lo, hi) in [
                *[(SCHEDULE[k], bounds["each"][k]) for k in STUDIES["capillary"]],
                (p("두 일정 평균", "Mean across schedules"), bounds["overall"]),
            ]
        ],
    )
    return f"""<article id="errors">
<h2>{p("측정 방식과 시계가 바뀌면", "A different measure and a different clock")}</h2>
<p>{p("모든 표의 차이는 같은 연구에서 자전거를 탄 날의 혈당에서 계속 앉아 있던 날의 혈당을 뺀 값입니다. 일정별 평균 절대 오차를 먼저 계산한 뒤 일정마다 같은 가중치를 줬습니다. 단위는 mg/dL이고 오차는 작을수록 좋습니다.", "The target is the difference between cycling and continued sitting within a study. We computed mean absolute error for each schedule and then averaged the schedules equally. Errors are in mg/dL. Smaller is better.")}</p>
<div class="panel"><section>
{summary(x, "sensor")}
<p class="guide">{p("일정마다 센서 구간 평균 네 개를 사용했습니다. 필터는 10분 시정수의 1차 지연입니다. 기기의 실제 반응 시간은 이 비교로 알 수 없습니다.", "Four block means per arm. The filter is a first-order lag with a 10-minute time constant. The data do not identify a physical device delay.")}</p>
</section><section>
{summary(x, "capillary")}
<p class="guide">{p("15분군은 다섯 번, 45분군은 세 번 채혈했습니다. 같은 시간에 여러 명이 잰 값의 평균이며 각 참가자의 오차는 알 수 없습니다.", "Five post-start draws in the early group and three in the late group. Group means cannot recover individual errors.")}</p>
</section></div>
<div class="compact">{contrast}</div>
<p class="guide">{p("즉시 운동의 네 구간 차이를 평균하면 −9입니다. 두 시간 평균으로 직접 보고된 수치에서는 −8입니다. 두 시간 평가는 후자를 사용했습니다. 원 연구의 이 비교에서 95% 구간은 −14.03~−3.43 mg/dL이었고 다른 두 일정의 구간은 0을 포함했습니다.", "For immediate cycling, averaging the four block contrasts gives −9. The separately reported two-hour means give −8, which we used here. The study reports a 95% interval from −14.03 to −3.43 mg/dL for this comparison. Intervals for the other two schedules include zero.")}</p>
<div class="compact">{gap}</div>
<p class="guide">{p("사후 점검에서 더니든 평균을 각 ±0.05 mmol/L만큼 바꾸되 같은 대조값은 공유했습니다. 음수면 학습의 오차가 작습니다. 15분군에서 허용 범위가 0을 가로지릅니다. 식전 차이까지 빼면 이 군은 1.26 대 0.72로 순위가 뒤집힙니다.", "In a post hoc check, Dunedin means could each move by ±0.05 mmol/L, sharing the same control where applicable. Negative favours the fit. The early range crosses zero. Subtracting pre-meal differences reverses this comparison to 1.26 versus 0.72.")}</p>
<p class="guide">{p("프랑크푸르트에서 ±0.5 mg/dL의 반올림을 허용하면 센서 학습 오차에서 손끝혈 학습 후 필터를 적용한 오차를 뺀 값은 +1.10~+2.07입니다. 이 범위는 반올림의 영향만 나타냅니다. 참가자 간 변이에 대한 신뢰구간은 계산할 수 없습니다.", "Allowing ±0.5 mg/dL rounding in Frankfurt puts the sensor fit’s excess error over the filtered fingerstick fit between +1.10 and +2.07. These are rounding bounds only. They cannot quantify uncertainty across participants.")}</p>
</article>"""


def methods(x):
    trials = json.loads(m.FIT.read_text())
    cap = trials["first_to_second"]["capillary"]["error"]
    cgm = trials["first_to_second"]["sensor"]["error"]
    links = [
        (m.PLAN, "MEAL_RIDE_PLAN.md", p("사전 계획", "Plan")),
        (x["freeze"], "MEAL_RIDE_LOCK.md", p("더블린 학습", "Dublin fit")),
        (
            x["freeze"],
            "meal_ride_predictions.json",
            p("고정한 예측", "Frozen predictions"),
        ),
        (RESULT, "MEAL_RIDE.md", p("재현 및 전체 결과", "Results and reproduction")),
        (RESULT, "meal_ride_precision.py", p("반올림 검사", "Rounding audit")),
    ]
    items = " ".join(
        f'<a href="{REPO}/blob/{rev}/tools/evidence/{file}">{title}</a>'
        for rev, file, title in links
    )
    return f"""<article class="method" id="method">
<h2>{p("무엇을 학습했나", "What the model learned")}</h2>
<div class="text"><section><h3>{p("더블린의 반복 방문", "Repeated visits in Dublin")}</h3>
<p>{p("건강한 성인 12명이 운동과 좌식 조건을 두 번씩 경험했습니다. 탄수화물 62 g을 포함한 식사를 마치고 30분 뒤 자전거를 30분간 탔습니다. 공개된 두 집단 평균 곡선을 그림에서 읽었습니다. 손끝혈과 센서를 섞지 않았습니다.", "Twelve healthy adults completed cycling and seated visits twice each. A 30-minute ride began 30 minutes after a meal containing 62 g of carbohydrate. We digitized group curves and fitted fingerstick and sensor data separately.")}</p>
<p>{p(f"첫 방문으로 학습하고 두 번째 방문에서 검사했을 때 손끝혈 오차는 전신 모형 {cap['studio']['mae']:.2f}에서 {cap['capillary']['mae']:.2f}로, 센서 오차는 필터 적용 전신 모형 {cgm['filtered_studio']['mae']:.2f}에서 {cgm['sensor']['mae']:.2f} mg/dL로 줄었습니다. 같은 사람들이 재방문한 결과입니다.", f"Training on the first visits and checking the second reduced fingerstick error from {cap['studio']['mae']:.2f} for the body model to {cap['capillary']['mae']:.2f}, and sensor error from {cgm['filtered_studio']['mae']:.2f} for the filtered body model to {cgm['sensor']['mae']:.2f} mg/dL. The same people returned.")}</p>
</section><section><h3>{p("운동이 끝난 뒤에도 남는 변화", "A response that outlasts the ride")}</h3>
<p>{p("운동으로 늘어난 산소 요구량과 좌식 조건의 모의 혈당으로 매분 입력을 만듭니다. 4분 시정수의 반응 하나와 8분 시정수의 필터를 2·4·6·8번 연쇄한 네 반응을 더합니다. 각 신호의 다섯 계수는 릿지 회귀로 정하고 외부 평가 전에 고정했습니다.", "The minute input combines incremental oxygen demand with simulated seated glucose. A four-minute filter and four cascades of two, four, six or eight eight-minute filters capture persistence. We froze five ridge coefficients per signal before external scoring.")}</p>
<p>{p("운동 강도가 빠진 부분은 산소 비용을 가정했습니다. 더니든의 무부하 운동은 전신 자전거 모형의 범위 밖입니다. 회전수에 따른 대안 비용을 쓰면 손끝혈의 평균 이득이 0.09 mg/dL로 줄어듭니다.", "When workload was missing we assumed an oxygen cost. Unloaded cycling in Dunedin lies outside the body simulator’s cycling range. A cadence-based alternative reduced the average fingerstick gain to 0.09 mg/dL.")}</p>
</section></div>
<h3>{p("어디까지 해석할 수 있나", "Limits to interpretation")}</h3>
<p>{p("프랑크푸르트의 결과를 알고 설계를 정했습니다. 더니든은 연구 방법을 읽고 예측을 고정한 뒤 결과표를 옮겼습니다. 두 연구의 결과를 계수 학습에 넣지 않았습니다. 식사와 기기, 참가자와 운동 조건이 동시에 바뀌어 원인을 분리할 수 없습니다.", "Frankfurt outcomes were known during design. We used the Dunedin methods and froze predictions before extracting its outcome table. Neither site's outcomes entered the fit. Meals, devices, people and exercise all changed, preventing attribution to any one factor.")}</p>
<p>{p("더니든 45분군의 60분 차이는 표에서 −0.50 mmol/L, 본문에서 −0.44 mmol/L입니다. 연구에서는 어느 군에서도 증분 곡선하면적의 유의한 차이를 찾지 못했습니다. 한 시점의 변화로 장기 효과나 권장 운동 시각을 정할 수 없습니다.", "In the late group the 60-minute contrast was −0.50 mmol/L in the table and −0.44 in the text. Neither timing group had a detectable difference in incremental area under the curve. These short-term contrasts cannot establish long-term effects or recommend exercise timing.")}</p>
<h3>{p("자료와 재현", "Data and reproduction")}</h3>
<div class="sources refs">{items}
<a href="{REPO}/blob/{STRUCTURE}/tools/atlas/GLUT4.md">{p("근육 및 GLUT4 출처", "Muscle and GLUT4 sources")}</a></div>
<ul class="refs">
<li>Merlo, Nolan, Branigan, Holton, Fitzgibbon &amp; Horner (2026). Experimental Physiology, Figs. 2, A2 and Tables 1, A3, A5. <a href="https://doi.org/10.1113/EP093894">10.1113/EP093894</a></li>
<li>Euring, Niederer, Groneberg &amp; Engeroff (2026). Frontiers in Sports and Active Living, Tables 1–2. <a href="https://doi.org/10.3389/fspor.2026.1979309">10.3389/fspor.2026.1979309</a></li>
<li>Reynolds &amp; Venn (2018). Nutrients, Tables 1–2. <a href="https://doi.org/10.3390/nu10111743">10.3390/nu10111743</a></li>
</ul>
<p class="refs"><a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · {p("세 연구의 표와 그림에서 평균을 추출하고 단위를 바꿔 차이와 예측 오차를 계산했습니다. 원 저자들은 이 모형을 평가하지 않았습니다.", "We extracted means from these tables and figures, converted units, fitted models and calculated contrasts and errors. The original authors did not evaluate this model.")}</p>
</article>"""


def render():
    x = assets.values()
    css, choices = compare(x)
    sensor = x["trials"]["sensor"]["summary"]
    cap = x["trials"]["capillary"]["summary"]
    a, b, c, d = [
        s[k]["mae"]
        for s, k in (
            (sensor, "sensor"),
            (sensor, "filtered_capillary"),
            (cap, "capillary"),
            (cap, "zero"),
        )
    ]
    return f"""<!doctype html>
<html lang="ko"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>식후 운동과 혈당 · Post-meal exercise and glucose · Human World Model</title>
<style>{CSS}{STYLE}{css}</style></head>
<body>
<input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main><header>
<div class="kicker">60 &nbsp; / &nbsp; {p("후향적 연구 초안 · 교차시험 세 편의 집단 평균", "RETROSPECTIVE DRAFT · GROUP MEANS FROM THREE CROSSOVER TRIALS")}</div>
<h1>{TITLE}</h1>
<p class="lede">{p("식사 직후 운동한 사람들의 첫 30분 센서값은 계속 앉아 있던 날보다 평균 23 mg/dL 낮았습니다. 더블린 자료로 학습한 센서 모형은 2.90 mg/dL의 감소만 예측했습니다.", "During the first half hour, participants’ sensor glucose averaged 23 mg/dL lower with immediate cycling than with continued sitting. A sensor model trained in Dublin predicted a drop of only 2.90 mg/dL.")}</p>
<div class="note">{p("표와 그림에서 읽은 집단 평균을 비교했습니다. 개인의 식후 혈당이나 소변 속 포도당 농도를 평가한 연구는 아닙니다.", "These comparisons use group means extracted from published tables and figures. They cannot establish accuracy for an individual’s post-meal blood or urine glucose.")}</div>
<div class="links"><a href="../{SITE}">{p("같은 식사로 두 전신 비교하기", "Compare two bodies in 3D")} ↗</a>
<a href="#errors">{p("오차와 반올림", "Errors and rounding")} ↓</a>
<a href="#method">{p("학습과 검증", "Methods and sources")} ↓</a>
<a href="./cgm-resolution.html">{p("개인 기록 보정", "Sensor history")} →</a></div>
</header>
{choices}
<div class="print">{trial_panel(x, "sensor", "immediate")}{trial_panel(x, "capillary", "late")}</div>
<p class="guide">{p("단위는 mg/dL입니다. 음수는 운동한 날의 값이 더 낮았음을 뜻합니다. 실측은 논문의 집단 평균에서 계산한 차이입니다.", "All differences are in mg/dL. Negative values mean lower glucose on the cycling day. Observed differences use the reported group means.")}</p>
<div class="context">
<section><h3>{p("센서 · 프랑크푸르트", "Sensor · Frankfurt")}</h3>
<p>{p(f"센서 학습의 평균 절대 오차는 {a:.2f}, 손끝혈을 학습한 뒤 필터를 적용하면 {b:.2f} mg/dL였습니다. 세 일정 모두 후자가 앞섰습니다. 두 모형 모두 초기 감소량을 크게 과소평가했습니다.", f"Mean absolute error was {a:.2f} for the sensor fit and {b:.2f} mg/dL for a filtered fingerstick fit. The latter did better on all three schedules. Both underestimated the early decline.")}</p></section>
<section><h3>{p("손끝혈 · 더니든", "Fingerstick · Dunedin")}</h3>
<p>{p(f"손끝혈 학습 오차는 {c:.2f}, 차이가 없다고 가정하면 {d:.2f} mg/dL였습니다. 45분군의 감소와 반등 폭을 작게 예측했습니다. 15분군의 작은 이득은 반올림에 민감합니다.", f"Error was {c:.2f} for the fit and {d:.2f} mg/dL for zero effect. The fit missed the size of the fall and rebound in the late group. The smaller early gain is sensitive to rounding.")}</p></section>
</div>
<p class="print guide"><a href="{WEB}research/meal-ride.html">{p("다섯 일정의 모든 시점 보기", "Explore all five schedules")}</a> · <a href="{WEB}{SITE}">3D</a></p>
{comparison_tables(x)}
{methods(x)}
</main><footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="../{SITE}">Human World Model · 3D ↗</a></footer>
</body></html>
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    output = render()
    if parser.parse_args().write:
        PAGE.write_text(output, encoding="utf-8")
    elif output != PAGE.read_text(encoding="utf-8"):
        raise SystemExit(f"Stale report: {PAGE}")
    print(f"Verified {PAGE.name}")
