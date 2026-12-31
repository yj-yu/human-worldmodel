"""A bilingual, script-free report generated from the locked respiratory scores."""

from __future__ import annotations

import argparse

if __package__:
    from . import cycle_breath_assets as assets
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    import cycle_breath_assets as assets
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p


PAGE = assets.m.ROOT.parents[1] / "docs/research/cycle-breath.html"
RESULT = "3f73907f50e6c36e66ad0a1391f1deca6d2ae09e"
INITIAL = "e8b061fbc6d6adf31b19861de060d285bd1f5e18"
FIRST = "51c4ee1bf06b09c25e7605fb6bc1b06f633c6729"
REPO = "https://github.com/yj-yu/human-worldmodel"
WEB = "https://yj-yu.github.io/human-worldmodel/"
SITE = "?lang=auto#world/cycle-breath"
TITLE = p(
    "가벼운 운동 때의 호흡으로 더 높은 부하의 호흡을 예측할 수 있을까?",
    "Can breathing at light effort predict breathing at higher power?",
)
SITES = {
    "brno": p("브르노", "Brno"),
    "bag": p("녹스빌", "Knoxville"),
    "toronto": p("토론토", "Toronto"),
}
NAMES = {
    "personal": p("학습 + 기록", "Fit + reading"),
    "shared": p("학습", "Fit"),
    "full": p("차이 전부", "Full offset"),
    "hold": p("기록 유지", "Hold"),
    "world": p("전신", "World"),
    "anchored_world": p("전신 + 기록", "World + reading"),
    "donor": p("다른 사람", "Other rider"),
}
LABELS = {
    "ventilation": p("분당 환기량", "Ventilation"),
    "frequency": p("호흡수", "Frequency"),
    "oxygen": p("산소 섭취량", "Oxygen uptake"),
    "tidal": p("일회 호흡량", "Tidal volume"),
}
UNITS = {
    "ventilation": "L/min",
    "frequency": p("회/분", "breaths/min"),
    "oxygen": "L/min",
    "tidal": "L",
}
WHY = {
    "ventilation": p(
        "주 지표는 1분에 내보낸 공기의 양입니다. 두 지역 모두 전신 모델에 기록을 더한 방식의 오차가 가장 작았습니다.",
        "Primary outcome. At both sites, adding the reading to the world model gave the lowest error for air expired per minute.",
    ),
    "frequency": p(
        "호흡수는 두 외부 연구에서 학습 모델과 직전값 유지보다 오차가 작았습니다. 기록을 반영한 전신 모델과의 차이는 불확실했습니다.",
        "The adjusted fit improved on the shared fit and holding the last rate at both sites. Its advantage over the adjusted world was uncertain.",
    ),
    "oxygen": p(
        "분당 산소 섭취량에서는 두 연구의 오차 변화 방향이 달랐습니다.",
        "For oxygen consumed per minute, the change in error went in opposite directions at the two sites.",
    ),
    "tidal": p(
        "환기량을 호흡수로 나눈 예측을 기기가 보고한 한 번의 호흡량과 비교했습니다.",
        "We divided predicted ventilation by predicted frequency and compared that ratio with the reported volume per breath.",
    ),
}
STYLE = """
.meter{display:grid;gap:9px;grid-template-columns:9em 1fr 3.5em;font-size:.93rem;align-items:center;margin-bottom:5px}
.meter div{height:10px;background:#e6ecea;border-radius:4px}
.meter i{display:block;height:100%;background:#739198;border-radius:4px}
.meter b{text-align:right}
.meter.personal i{background:var(--teal)}
.meter.anchored_world i{background:#be663d}
.score{margin-top:1em;border-top:1px solid var(--line);padding-top:.8em}
.score strong{font-size:1.72rem;letter-spacing:-.03em;color:var(--tone)}
.score small{font-size:.85rem}
.score p{font-size:.9rem;margin:0}
.guide{margin:.8em 0}
.context{padding:14px 18px;border-left:3px solid var(--teal);background:#e8f1eb}
.print{display:none}
.pairs{margin:1.3em 0 .8em}
.pairs td{white-space:normal}
.pairs table{width:100%}
@media screen and (max-width:780px){
 .pairs table{font-size:clamp(12px,2.2vw,15px);table-layout:fixed}
 .pairs th,.pairs td{padding:8px 4px}
 .pairs th:first-child{width:30%}
 .pairs td{overflow-wrap:normal;word-break:normal}
}
@media screen and (max-width:380px){
 .pairs th,.pairs td{padding:7px 2px}
 .pairs th:first-child{width:29%}
}
tbody tr.chosen{color:var(--teal);font-weight:bold}
.method table{font-size:.88rem;table-layout:fixed}
.method th,.method td{white-space:normal}
.method td{overflow-wrap:normal;word-break:normal}
.method table th:first-child{width:28%}
.method .tables{grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
.record svg{display:block;width:100%;height:auto;font:14px Arial,sans-serif}
.record figure{border:1px solid var(--line);padding:16px}
.legend-note{font-size:.85rem;text-align:center}
.legend-note b{padding:0 8px}
.legend-note b:nth-child(2){color:var(--teal)}
.legend-note b:nth-child(3){color:var(--orange)}
.stats{color:var(--teal);font-variant-numeric:tabular-nums}
table{font-variant-numeric:tabular-nums}
#protocol .refs{padding-left:1.14rem}
#protocol a{overflow-wrap:anywhere}
@media screen and (max-width:1030px){
 .method .tables{grid-template-columns:1fr}
}
@media screen and (max-width:620px){
 .method table{font-size:clamp(12px,3.12vw,14px)}
 .method td,.method th{padding:8px 2px}
 .meter{grid-template-columns:8.3em 1fr 3em;font-size:.85rem;gap:5px}
 .score{font-size:.92rem}
 .legend-note b{display:inline-block}
 .meter b{text-align:right}
}
@media screen and (max-width:360px){
 .method table{font-size:10.5px}
 .method td,.method th{padding:7px 1px}
 .picker label{padding:5px}
 .method table th:first-child{width:24%}
 .meter{font-size:.8rem}
}
@page{size:A4;margin:15mm 15mm 13mm}
@media print{
 :root{font-size:10.7pt;line-height:1.45;print-color-adjust:exact}
 body{background:white}
 header{padding:0 0 6px}
 header p{font-size:1.08rem}
 h1{font-size:23pt}
 h2{margin:.8em 0 .35em}
 h3{font-size:1.08rem}
 .score strong{font-size:1.4rem}
 figure{padding:12px}
 .forests,.method .tables{grid-template-columns:1fr 1fr;gap:14px;margin:1em 0}
 .meter{font-size:.84rem;grid-template-columns:7.6em 1fr 3.1em;gap:6px}
 .record figure{padding:10px}
 table,.method table{font-size:.84rem}
 th,td{padding:5px 3px}
 figcaption{font-size:1.03rem}
 .text p{font-size:.97rem}
 .text{margin:1em 0;gap:22px}
 #protocol p{font-size:1rem}
 #protocol .refs{font-size:.88rem}
 .print{display:block;font-size:.87rem;margin-top:1.15em}
 .pairs{margin:.95em 0 .45em}
 .pairs table{font-size:.82rem}
 .pairs td,.pairs th{padding:4px}
 .result{display:none!important}
 .r-ventilation{display:block!important}
}
""" + "".join(
    f"""
#{key}:checked~.r-{key}{{display:block}}
#{key}:checked~.picker [for={key}]{{color:white;background:var(--teal)}}
#{key}:focus-visible~.picker [for={key}]{{outline:3px solid var(--orange);outline-offset:4px}}
"""
    for key in LABELS
)


def signed(v):
    return f"{v:+.3f}".replace("-", "−")


def interval(d):
    return f"{signed(d['difference'])} [{', '.join(map(signed, d['interval']))}]"


def table(caption, titles, rows):
    head = "".join(f'<th scope="col">{t}</th>' for t in titles)
    body = ""
    for label, values in rows:
        cells = "".join(f"<td>{value}</td>" for value in values)
        cls = ' class="chosen"' if label == NAMES["personal"] else ""
        body += f'<tr{cls}><th scope="row">{label}</th>{cells}</tr>'
    return f"<table><caption>{caption}</caption><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>"


def card(sites, site, key):
    stats = sites[site]["all"]
    m = stats["metrics"][key]
    a = m["paired"]["shared"]
    score = m["methods"]
    n, levels = stats["people"], stats["stages"]
    limit = {"ventilation": 10, "frequency": 7, "oxygen": 0.2, "tidal": 0.4}[key]

    def bar(name):
        v = score[name]["mae"]
        if v > limit:
            raise ValueError("Axis too short")
        return f'<div class="meter {name}"><span>{NAMES[name]}</span><div aria-hidden="true"><i style="width:{100 * v / limit:.3f}%"></i></div><b>{v:.3f}</b></div>'

    bars = "".join(map(bar, ("shared", "personal", "anchored_world")))
    sign = "gain" if a["difference"] < 0 else "loss"
    lo, hi = a["interval"]
    return f"""<figure>
<figcaption>{SITES[site]} · {LABELS[key]}</figcaption>
<div class="secondary">{p(f"{n}명, {levels}단계", f"{n} people, {levels} stages")} · 0–{limit} {UNITS[key]}</div>
{bars}
<div class="score {sign}"><strong>{signed(a["difference"])}</strong> {UNITS[key]}
<small>{p("95% 구간", "95% interval")} [{signed(lo)}, {signed(hi)}]</small>
<p><b>{a["improved"]} / {n}</b> {p("명에서 학습 보정 후 오차 감소", "people improved with the reading")}</p></div></figure>"""


def comparisons(sites):
    controls = "".join(
        f'<input name="outcome" type="radio" id="{k}" {"checked" if k == "ventilation" else ""}>'
        for k in LABELS
    )
    labels = "".join(f'<label for="{k}">{v}</label>' for k, v in LABELS.items())
    cards = "".join(
        f"""<div class="result r-{k}">
<p>{WHY[k]}</p><div class="forests">{card(sites, "bag", k)}{card(sites, "toronto", k)}</div></div>"""
        for k in LABELS
    )
    return f"""<section id="compare">{controls}<div class="picker"><b>{p("비교 지표", "Outcome")}</b>{labels}</div>
{cards}
<p class="guide">{p("막대는 참여자별 평균 절대오차입니다. 굵은 숫자는 기록을 반영한 학습 모델의 오차에서 기존 학습 모델의 오차를 뺀 값입니다. 음수는 오차 감소를 뜻합니다.", "Bars show participant-balanced mean absolute error. The large number subtracts the unadjusted fit’s error from the adjusted fit’s error. Negative values favor adjustment.")}</p>
</section>"""


def differences(sites):
    rows = []
    for key in ("ventilation", "frequency"):
        for ref in ("shared", "hold", "anchored_world", "donor"):
            rows.append(
                (
                    LABELS[key] + " · " + NAMES[ref],
                    [
                        interval(sites[k]["all"]["metrics"][key]["paired"][ref])
                        for k in ("bag", "toronto")
                    ],
                )
            )
    return table(
        p(
            "보정한 학습 모델과 각 방법의 오차 차이 [95% 구간]",
            "Adjusted fit minus comparator, change in error [95% interval]",
        ),
        [
            p("지표와 비교 대상", "Outcome and comparator"),
            SITES["bag"],
            SITES["toronto"],
        ],
        rows,
    )


def chart(sites, key):
    stages = sites["bag"]["by_load"]
    marks = sorted(stages, key=int)
    lo, hi, tick = (30, 90, 15) if key == "ventilation" else (20, 40, 5)

    def xy(x, y):
        if not lo <= y <= hi:
            raise ValueError("Unexpected workload mean")
        return 49 + (float(x) - 100) * 3.1, 153 - 131 * (y - lo) / (hi - lo)

    def line(ref, color, dash=""):
        points = []
        for x in marks:
            metric = stages[x]["metrics"][key]
            y = metric["methods"][ref]["mean"] if ref else metric["mean"]
            points.append(xy(x, y))
        path = " ".join(f"{x:.2f},{y:.2f}" for x, y in points)
        line = f'<polyline fill="none" points="{path}" stroke="{color}" stroke-width="2.4" stroke-dasharray="{dash or "none"}"/>'
        for x, y in points:
            if ref == "personal":
                line += f'<rect x="{x - 4:.2f}" y="{y - 4:.2f}" width="8" height="8" fill="{color}"/>'
            elif ref:
                line += f'<path d="M{x:.2f},{y - 5:.2f} l5,10 h-10Z" fill="{color}"/>'
            else:
                line += f'<circle cx="{x:.2f}" cy="{y:.2f}" r="4.4" fill="white" stroke="{color}" stroke-width="2.2"/>'
        return line

    grid = ""
    for value in range(lo, hi + 1, tick):
        y = xy(100, value)[1]
        grid += f'<path d="M38 {y:.2f}H378" stroke="#cfdbd6"/><text x="28" y="{y + 4:.2f}" text-anchor="end">{value}</text>'
    for x in marks:
        grid += (
            f'<text x="{xy(x, lo)[0]:.2f}" y="178" text-anchor="middle">{x} W</text>'
        )
    return f"""<figure><figcaption>{LABELS[key]} · {UNITS[key]}</figcaption>
<svg viewBox="0 0 400 186" aria-hidden="true"><g fill="#37555a">{grid}</g>
{line("anchored_world", "#b24e20", "6 3")}{line("personal", "#00877b")}{line(None, "#182d3d", "2 3")}</svg>
</figure>"""


def workloads(sites):
    rows = []
    for w, d in sites["bag"]["by_load"].items():
        for key in ("ventilation", "frequency"):
            item = d["metrics"][key]
            rows.append(
                (
                    f"{w} W · {LABELS[key]}",
                    [
                        d["people"],
                        f"{item['mean']:.2f}",
                        *(
                            f"{item['methods'][k]['mean']:.2f}"
                            for k in ("personal", "anchored_world")
                        ),
                    ],
                )
            )
    return table(
        p(
            "평균 환기량(L/min)과 호흡수(회/분)",
            "Mean ventilation (L/min) and rate (breaths/min)",
        ),
        [
            p("부하", "Load"),
            "n",
            p("실측", "Observed"),
            NAMES["personal"],
            NAMES["anchored_world"],
        ],
        rows,
    )


def errors(sites, k):
    stats = sites[k]["all"]
    names = [
        p("계산법", "Method"),
        p("환기량", "V̇E"),
        p("호흡수", "Rate"),
        "V̇O₂",
        p("한 호흡", "VT"),
    ]
    rows = []
    for name, label in NAMES.items():
        values = [
            f"{stats['metrics'][key]['methods'][name]['mae']:.3f}" for key in LABELS
        ]
        rows.append((label, values))
    return table(SITES[k] + f" · n = {stats['people']}", names, rows)


def accuracy(sites):
    counts = [d["people"] for d in sites["bag"]["by_load"].values()]
    a, b, c = counts
    d = sites["bag"]["by_load"]["100"]["metrics"]
    before, after = (
        d["ventilation"]["methods"]["personal"]["mae"],
        d["ventilation"]["methods"]["anchored_world"]["mae"],
    )
    return f"""<article class="method" id="accuracy">
<h2>{p("어떤 계산이 실제 기록에 가까웠나?", "Which estimates were closest to the measurements?")}</h2>
<p>{p("참여자마다 높은 부하에서의 절대오차를 평균한 뒤 사람에게 같은 가중치를 주었습니다. 값이 작을수록 관측에 가깝습니다.", "We averaged absolute errors over higher stages within each person and then gave people equal weight. Smaller is closer.")}</p>
<div class="tables">{errors(sites, "bag")}{errors(sites, "toronto")}</div>
<p class="guide">{p("왼쪽부터 분당 환기량(L/min), 호흡수(회/분), 산소 섭취량(L/min), 일회 호흡량(L)입니다. 앞의 세 값을 학습했습니다. 환기량을 호흡수로 나눠 일회 호흡량을 구하고 기기 기록과 비교했습니다.", "V̇E and oxygen uptake (V̇O₂) are in L/min. Rate is breaths/min. We derived tidal volume (VT, L) by dividing predicted ventilation by predicted rate, then compared it with the instrument’s reported VT.")}</p>
<h2>{p("부하에 따라 달라진 녹스빌 평균", "Knoxville group means across workloads")}</h2>
<div class="forests record">{chart(sites, "ventilation")}{chart(sites, "frequency")}</div>
<div class="legend-note"><b>○ {p("실측", "Observed")}</b> <b>■ {NAMES["personal"]}</b> <b>▲ {NAMES["anchored_world"]}</b></div>
<p class="guide">{p(f"100, 150, 200 W에서 각각 {a}, {b}, {c}명의 평균을 이었습니다. 평균값이 같아도 개인 오차가 클 수 있습니다.", f"Lines join means of {a}, {b} and {c} participants at 100, 150 and 200 W. Close means can mask large errors within people.")}</p>
<details><summary>{p("그림의 수치 보기", "View chart values")}</summary>{workloads(sites)}</details>
<p>{p(f"토론토는 100 W만 관측했습니다. 녹스빌에서도 100 W로 제한하면 환기량 오차는 학습 보정이 {before:.3f}, 전신 보정이 {after:.3f} L/min이었습니다.", f"Toronto tested only 100 W. Restricting Knoxville to 100 W gave ventilation errors of {before:.3f} L/min for the adjusted fit and {after:.3f} L/min for the adjusted world.")}</p>
</article>"""


def methods(params, sites):
    base = sites["brno"]["all"]
    count = base["people"]
    stages = base["stages"]
    fit = base["metrics"]["ventilation"]["methods"]
    low, high = [fit[k]["mae"] for k in ("personal", "shared")]
    ve, rate, oxygen = params["alpha"]
    k5 = [
        signed(
            sites[k]["all"]["metrics"]["ventilation"]["paired"]["shared"]["difference"]
        )
        for k in ("breath", "mixing")
    ]
    links = [
        (p("사전 계획", "Plan"), "blob", assets.m.PLAN, "CYCLE_BREATH_PLAN.md"),
        (p("첫 모델", "First fit"), "tree", INITIAL, ""),
        (p("최초 결과", "First results"), "blob", FIRST, "cycle_breath_transfer.json"),
        (p("시각 수정", "Clock fix"), "tree", assets.LOCK, ""),
        (
            p("결과와 재현 코드", "Report and replication"),
            "blob",
            RESULT,
            "CYCLE_BREATH.md",
        ),
    ]
    refs = " · ".join(
        f'<a href="{REPO}/{mode}/{rev}/tools/evidence/{path}">{title}</a>'
        for title, mode, rev, path in links
    )
    return f"""<article id="protocol">
<h2>{p("학습 시점과 검증 범위", "How we fitted and tested the models")}</h2>
<div class="text"><div>
<h3>{p("브르노에서만 학습", "Training in Brno alone")}</h3>
<p>{p(f"운동 검사 54명 중 같은 출력 순서를 따른 {count}명, 높은 부하 {stages}단계를 썼습니다. 75 W와 이후 100~190 W에서 끝 45초를 요약했습니다. 파일만으로 자전거와 트레드밀을 구분할 수 없습니다.", f"Of 54 people with exercise tests, {count} followed the selected progression and contributed {stages} higher stages. We used the last 45 seconds at 75 W and later 100–190 W stages. The files do not identify treadmill versus cycle.")}</p>
<p>{p(f"나이·체중·출력의 7개 항으로 릿지 회귀를 학습했습니다. 앞선 기록에서 모델 예측을 빼고, 이 차이의 일부를 다음 단계 예측에 더했습니다. 환기량 {ve:.3f}, 호흡수 {rate:.3f}, 산소 섭취량 {oxygen:.3f}의 비율을 각 사람을 뺀 예측으로 정했습니다.", f"A ridge fit used seven terms based on age, mass and power. We added a fraction of the light-stage residual to each later forecast. Out-of-person fits gave weights of {ve:.3f} for ventilation, {rate:.3f} for rate and {oxygen:.3f} for oxygen uptake.")}</p>
<p>{p(f"평가할 사람을 모든 학습에서 빼면 환기량 오차가 {high:.3f}에서 {low:.3f} L/min으로 줄었습니다. 차이 전부를 더한 방법과 다른 사람의 차이를 빌린 방법도 확인했습니다.", f"Excluding each test participant from both fitting steps reduced ventilation error from {high:.3f} to {low:.3f} L/min. Controls used the full residual or each other person’s residual, averaging errors over donors.")}</p>
</div><div>
<h3>{p("두 외부 연구", "Two external studies")}</h3>
<p>{p("녹스빌은 15명 중 앞선 50 W와 이후 기록이 있는 13명을 썼습니다. 더글러스백으로 잰 환기량·산소 섭취량과 K5로 잰 호흡수·일회 호흡량을 맞췄습니다. 기기별 기록 시점이 다릅니다.", "In Knoxville, 13 of 15 riders had a 50 W reading and at least one higher stage. We paired Douglas bag ventilation and uptake with K5 rate and tidal volume from separate collections.")}</p>
<p>{p(f"K5만 썼을 때 환기량 오차 차이는 호흡별 {k5[0]}, 혼합실 {k5[1]} L/min이었습니다. 같은 13명을 쓴 추가 분석입니다. 토론토에서는 20명이 앉아 있을 때의 기준값에 변화량을 더해 50 W와 100 W 값을 복원했습니다.", f"K5 alone gave ventilation error changes of {k5[0]} L/min in breath mode and {k5[1]} in mixing mode for the same riders. In Toronto we added changes to seated levels to recover 50 and 100 W values in 20 adults.")}</p>
<p>{p("전신 모델은 각 출력에서 독립적으로 6분, 토론토는 5분을 계산했습니다. 보정 시 50 W의 차이 전부를 더했습니다. 50 W와 200 W는 학습 범위 밖입니다.", "The world simulated six minutes at each power independently, five in Toronto. Adjustment used the full 50 W residual. Both 50 and 200 W fall outside the training range.")}</p></div></div>
<h3>{p("어떤 관측을 제외했나", "Which observations were excluded?")}</h3>
<p>{p("브르노에서는 준비 운동 출력이 달랐던 8명과 단계 진행이 중단된 2명을 제외했습니다. 173개 후보 단계 중 7개가 너무 일찍 끝났습니다. 녹스빌에서는 한 명의 50 W 기록이 없었고 다른 한 명은 이후 기록이 없었습니다. 토론토의 심박수는 표와의 불일치로 쓰지 않았습니다.", "In Brno we excluded eight different warm-ups and two interrupted progressions. Seven of 173 candidate stages ended too early. Knoxville lacked one anchor and all targets for another rider. We excluded Toronto heart rate due to inconsistent baseline labels.")}</p>
<h3>{p("불확실성과 기록 정정", "Uncertainty and correction history")}</h3>
<p>{p("사람 단위로 1만 번 복원 추출한 백분위 구간입니다. 다중 비교와 학습 표본 변경은 반영하지 않았습니다. 공개된 두 외부 자료를 과거에도 사용했습니다. 새 분석 계획을 코드로 먼저 남겼으며 별도 등록은 하지 않았습니다.", "Intervals are percentiles from 10,000 participant resamples. They omit multiplicity and fitting uncertainty. The external cohorts had appeared in earlier work. We committed the plan before fitting without external registration.")}</p>
<p>{p("독립 검산에서 경계의 한 호흡이 잘못 포함된 것을 발견했습니다. 처음 결과를 보존하고 0.01초 단위 정수 시계로 다시 계산했습니다. 결과의 방향은 그대로였습니다. 이 연구는 개인의 운동 안전성, 초 단위 변화나 식사의 영향을 검증하지 않습니다.", "An independent check found one extra boundary breath. We retained the original results and repeated the analysis using integer centiseconds. Conclusions held. No individual safety, second-by-second response or meal effect was tested.")}</p>
<div class="refs">{refs}</div>
<h3>{p("자료와 이용 조건", "Data and reuse")}</h3>
<ol class="refs">
<li>Šaclová et al. BUT CGM 1.0.0, PhysioNet. <a href="https://doi.org/10.13026/hv8f-3w60">10.13026/hv8f-3w60</a></li>
<li>Crouter et al. Cosmed K5, PLOS ONE (2019), S1. <a href="https://doi.org/10.1371/journal.pone.0226290">10.1371/journal.pone.0226290</a></li>
<li>Bentley et al. Upright cycling, Experimental Physiology (2025), supplement. <a href="https://doi.org/10.1113/EP092256">10.1113/EP092256</a></li>
</ol>
<p class="refs"><a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · {p("원자료에서 운동 단계를 골라 회귀식을 학습하고 오차를 집계했습니다.", "We selected exercise stages, fitted regressions and summarized errors.")}</p>
</article>"""


def render():
    params, sites = assets.study()

    def metric(site, arm):
        return sites[site]["all"]["metrics"]["frequency"]["methods"][arm]["mae"]

    before_a, after_a, before_b, after_b = [
        metric(s, k) for s in ("bag", "toronto") for k in ("shared", "personal")
    ]
    return f"""<!doctype html>
<html lang="ko"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>운동 호흡 보정 · Breathing under load · Human World Model</title>
<style>{CSS}{STYLE}</style></head>
<body>
<input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main><header>
<div class="kicker">59 &nbsp; / &nbsp; {p("후향적 연구 초안 · 녹스빌 13명과 토론토 20명", "RETROSPECTIVE DRAFT · KNOXVILLE 13 AND TORONTO 20")}</div>
<h1>{TITLE}</h1>
<p>{p("50 W에서 잰 기록을 학습 모델에 반영했습니다. 주 지표인 분당 환기량에서 예측이 개선됐다는 근거는 두 외부 연구 모두 불확실했습니다.", "We adjusted a learned model using one reading at 50 W. Both external studies were inconclusive for the primary outcome, minute ventilation.")}</p>
<div class="note">{p(f"호흡수의 평균 절대오차는 녹스빌에서 {before_a:.3f}에서 {after_a:.3f}회/분, 토론토에서 {before_b:.3f}에서 {after_b:.3f}회/분으로 줄었습니다. 이차 지표의 결과입니다.", f"Mean absolute error in breathing frequency fell from {before_a:.3f} to {after_a:.3f} breaths/min in Knoxville and from {before_b:.3f} to {after_b:.3f} in Toronto. This was a secondary outcome.")}</div>
<div class="links"><a href="../{SITE}">{p("자전거에서 폐포까지 3D로 보기", "Explore the rider and lungs in 3D")} ↗</a>
<a href="#accuracy">{p("모든 오차와 단계별 평균", "All errors and stage means")} ↓</a>
<a href="#protocol">{p("검증과 한계", "Methods and limits")} ↓</a>
<a href="./gas.html">{p("호흡교환율", "Gas exchange")} →</a></div>
</header>
{comparisons(sites)}
<div class="context">{p("두 곳에서 기존 학습 모델과 직전값 유지 각각에 대한 오차 차이의 95% 구간 전체가 0 아래인 경우만 개선으로 정했습니다. 호흡수만 이 기준을 충족했습니다.", "We required the entire 95% interval for the change in error to lie below zero against both the unadjusted fit and holding the last reading at both sites. Only frequency met this rule.")}</div>
<div class="pairs">{differences(sites)}</div>
<p class="guide">{p("환기량은 L/min, 호흡수는 회/분입니다. 각 사람의 오차 차이를 반올림하기 전에 평균했습니다. 전신 모델도 앞선 기록을 알 때에는 호흡수에서 두 방식의 차이가 확실하지 않았습니다.", "Ventilation is in L/min and frequency in breaths/min. Differences use paired errors before rounding. The adjusted fit had no clear rate advantage over the adjusted world.")}</p>
<div class="print"><a href="{WEB}research/cycle-breath.html">{p("웹에서 지표 바꾸기", "Change outcome online")}</a> · <a href="{WEB}{SITE}">Human World Model 3D</a></div>
{accuracy(sites)}
{methods(params, sites)}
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
    elif PAGE.read_text(encoding="utf-8") != output:
        raise SystemExit("Regenerate cycle-breath.html")
