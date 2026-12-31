"""Render bilingual comparisons directly from the locked five-minute study."""

from __future__ import annotations

import argparse

if __package__:
    from . import cgm_resolution_assets as assets
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    import cgm_resolution_assets as assets
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p


PAGE = assets.m.ROOT.parents[1] / "docs/research/cgm-resolution.html"
RESULT = "4873ffd7b63a7a72aa165a414e50b72f8662d308"
REPO = "https://github.com/yj-yu/human-worldmodel"
WEB = "https://yj-yu.github.io/human-worldmodel/"
SITE = "?lang=auto#world/calibration/meals/five"
TITLE = p(
    "5분 간격 기록으로 15분 뒤 센서값을 더 잘 예측할까?",
    "Can five-minute readings improve a 15-minute sensor forecast?",
)
SITES = {
    "brno": p("브르노", "Brno"),
    "stanford": p("스탠퍼드", "Stanford"),
    "duke": p("듀크", "Duke"),
}
LABELS = {
    "previous": p("기존 15분 보정", "Prior 15-min fit"),
    "hold": p("직전값 유지", "Hold last"),
    "aligned": p("같은 구간에 보정", "Matched refit"),
    "shared": p("공통 모델", "Shared fit"),
    "trend": p("추세 연장", "Half trend"),
}
LOCAL = p("5분 보정", "5-min fit")
WHY = {
    "previous": p(
        "이전 모델은 직전 하루의 15분 단위 중앙값으로 계수 3개를 보정했습니다.",
        "The earlier model adapts three coefficients using quarter-hour medians from the prior day.",
    ),
    "hold": p(
        "가장 최근 센서값이 15분 뒤에도 유지된다고 가정했습니다.",
        "The last sensor value becomes the forecast for 15 minutes later.",
    ),
    "aligned": p(
        "이전 모델의 계수 3개를 새 모델과 같은 5분 기록 구간으로 보정했습니다.",
        "We adapted the prior model’s three coefficients on the same windows of five-minute data as the new model.",
    ),
    "shared": p(
        "브르노에서 학습한 계수 7개를 그대로 쓰고, 직전 하루의 중앙값만 바꿨습니다.",
        "The seven Brno coefficients stay fixed. Only the median comes from the preceding day.",
    ),
    "trend": p(
        "최근 15분 변화량의 절반을 직전값에 더했습니다. 더하는 값은 ±60 mg/dL로 제한했습니다.",
        "We added half the last 15-minute change to the latest reading, limiting the increment to ±60 mg/dL.",
    ),
}
TIMES = range(60, 106, 5)
STYLE = """
.score {border-top:1px solid var(--line);padding-top:.8rem;margin-top:.8rem}
.score strong{font-size:1.7rem;letter-spacing:-.04em;color:var(--teal);margin-right:.5rem}
.score b{color:var(--teal)}
.gauge{display:grid;grid-template-columns:9em 1fr 3em;align-items:center;margin:.45rem 0;gap:.5rem;font-size:.9rem}
.gauge b{text-align:right}
.gauge i{display:block;border-top:.93rem solid var(--orange)}
.gauge div{background:#f2f1ec}
.gauge.fit i{border-color:var(--teal)}
.gauge.fit{color:var(--teal);font-weight:700}
.context{border-left:3px solid var(--teal);padding:.65em 1em;margin:1em 0;background:#e3f0e8}
.print{display:none}
.grids{display:grid;grid-template-columns:1fr 1fr;gap:22px;margin:1.3em 0}
.chart{padding-bottom:12px}
.chart svg{display:block;width:100%;margin:.6em 0}
.mark{color:var(--teal)}
.ref{color:var(--orange)}
th,td{font-variant-numeric:tabular-nums}
tr.chosen{color:var(--teal);font-weight:bold}
h3{line-height:1.3}
.refs{padding-left:1.25em}
.picker label{padding-inline:10px}
label:active{background:#e3f0e8}
@media screen and (max-width:1000px){
 .grids{grid-template-columns:1fr}
}
@media screen and (max-width:400px){
 .gauge{grid-template-columns:7.2em 1fr 2.6em;font-size:.82rem;gap:.35rem}
 .score strong{font-size:1.4rem}
 .picker label{padding:6px}
 .score{font-size:.94rem}
}
@page{size:A4;margin:15mm 15mm 13mm}
@media print {
 :root{font-size:10.8pt;line-height:1.48;print-color-adjust:exact}
 body{background:white}
 header{padding-bottom:5px}
 header p{font-size:1.08rem}
 h1{font-size:24pt}
 h2{margin:.8em 0 .35em}
 h3{font-size:1.08rem}
 figure{padding:12px 10px}
 .forests,.grids{grid-template-columns:1fr 1fr;gap:14px;margin:1em 0}
 .gauge{grid-template-columns:7.8em 1fr 2.8em;font-size:.83rem}
 .score strong{font-size:1.45rem}
 table{font-size:.85rem}
 th,td{padding:6px 5px}
 figcaption{font-size:1.09rem}
 .text p{font-size:.94rem}
 .text{margin:.6em 0;gap:24px}
 .refs{font-size:.84rem}
 .print{display:block;font-size:.86rem;margin-top:1.3em}
 .print table{font-size:.82rem}
 .print th,.print td{padding:4px 5px}
 #timing{font-size:1.05rem}
 #timing .text p{font-size:1rem}
 #timing .refs{font-size:.86rem}
 .result{display:none!important}
 .r-previous{display:block!important}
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
    lo, hi = d["interval"]
    return f"[{signed(lo)}, {signed(hi)}]"


def card(sites, site, key):
    scores = sites[site]["all"]
    n, total = scores["people"], scores["issues"]
    if site == "stanford":
        tag = p(
            f"하루 전체 · {n}명 · {total:,}회",
            f"All day · {n} people · {total:,} forecasts",
        )
    else:
        t = scores["meals"]
        tag = p(
            f"식후 · {n}명 · {t}끼 · {total:,}회",
            f"After meals · {n} people · {t} meals · {total:,} forecasts",
        )
    d = scores["local_minus"][key]["mae"]

    def gauge(name, label):
        v = scores["methods"][name]["mae"]
        if not 0 <= v <= 12:
            raise ValueError("Check error range")
        return f'<div class="gauge {"fit" if name == "local" else ""}"><span>{label}</span><div aria-hidden="true"><i style="width:{100 * v / 12:.3f}%"></i></div><b>{v:.2f}</b></div>'

    return f"""<figure>
<figcaption>{SITES[site]}</figcaption>
<p class="secondary">{tag}</p>
{gauge(key, LABELS[key])}
{gauge("local", LOCAL)}
<div class="score"><strong>{signed(d["difference"])}</strong> {interval(d)}
<p><b>{d["improved"]} / {n}</b> {p("명에서 오차 감소", "people had lower error")}</p></div>
</figure>"""


def comparisons(sites):
    controls = "".join(
        f'<input name="ref" type="radio" id="{k}" {"checked" if k == "previous" else ""}>'
        for k in LABELS
    )
    labels = "".join(f'<label for="{k}">{v}</label>' for k, v in LABELS.items())
    cards = "".join(
        f"""<div class="result r-{k}">
<p>{WHY[k]}</p><div class="forests">{card(sites, "stanford", k)}{card(sites, "duke", k)}</div></div>"""
        for k in LABELS
    )
    return f"""<section id="compare">{controls}<div class="picker"><b>{p("비교 기준", "Compare with")}</b>{labels}</div>
{cards}
<p class="guide">{p("막대는 0~12 mg/dL 눈금에서 본 평균 절대오차(MAE)입니다. 굵은 수치는 5분 보정 오차에서 비교 기준의 오차를 뺀 값입니다. 음수일수록 5분 보정의 오차가 작습니다. 대괄호는 사람 단위 95% 부트스트랩 구간입니다.", "Bars show mean absolute error (MAE) on a 0–12 mg/dL scale. Bold differences subtract the reference MAE from the five-minute fit’s MAE before rounding. Negative values favor the five-minute fit. Brackets give 95% participant bootstrap intervals.")}</p>
</section>"""


def table(caption, titles, rows):
    head = "".join(f'<th scope="col">{t}</th>' for t in titles)
    body = ""
    for label, values in rows:
        cells = "".join(f"<td>{value}</td>" for value in values)
        cls = ' class="chosen"' if label == LOCAL else ""
        body += f'<tr{cls}><th scope="row">{label}</th>{cells}</tr>'
    return f"<table><caption>{caption}</caption><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>"


def curve(sites, k):
    points = sites[k]["by_time"]

    def xy(at, value):
        return f"{34 + 6 * (at - 60)},{143 - 10 * value:.3f}"

    def line(name, color, marker):
        values = [points[str(at)]["methods"][name]["mae"] for at in TIMES]
        if not all(0 < v <= 12 for v in values):
            raise ValueError("Check plot domain")
        pts = [xy(at, v) for at, v in zip(TIMES, values, strict=True)]
        marks = "".join(f'<g transform="translate({pos})">{marker}</g>' for pos in pts)
        return f"""<g fill="{color}"><polyline fill="none" stroke="{color}" stroke-width="2.3" points="{" ".join(pts)}"/>{marks}</g>"""

    grid = "".join(
        f'<path d="M34 {143 - 10 * v}h270" stroke="#ccd8d4"/><text x="22" y="{147 - 10 * v}">{v}</text>'
        for v in range(0, 13, 3)
    )
    ticks = "".join(
        f'<text x="{34 + 6 * (at - 60)}" y="162">{at}</text>' for at in TIMES
    )
    return f"""<figure class="chart"><figcaption>{SITES[k]} <span class="secondary"> · mg/dL</span></figcaption>
<svg viewBox="0 0 321 168" aria-hidden="true">
<g font-size="11" text-anchor="middle" fill="#435b60">{grid}{ticks}</g>
{line("previous", "#a43d15", '<path d="M0 -4l4 4 -4 4 -4 -4Z"/>')}
{line("local", "#00655a", '<circle r="3.2"/>')}
</svg><small>{p("가로축은 예측을 낸 식후 시각(분)입니다.", "Horizontal axis shows minutes from meal to forecast issue.")}</small>
</figure>"""


def print_estimates(sites):
    def value(k, key):
        d = sites[k]["all"]["local_minus"][key]["mae"]
        return f"{signed(d['difference'])} &nbsp; {interval(d)}"

    return table(
        p(
            "5분 보정과 다른 네 방법의 오차 차이 · mg/dL",
            "Five-minute fit versus the other four references · Δ MAE in mg/dL",
        ),
        [p("비교 기준", "Reference"), SITES["stanford"], SITES["duke"]],
        [
            (lab, [value("stanford", key), value("duke", key)])
            for key, lab in LABELS.items()
            if key != "previous"
        ],
    )


def accuracy(sites):
    names = (p("기준", "Method"), *SITES.values())
    scores = [s["all"]["methods"] for s in sites.values()]
    arms = [
        (label, [f"{site[key]['mae']:.2f}" for site in scores])
        for key, label in {**LABELS, "local": LOCAL}.items()
    ]
    metrics = {
        "bias": p("편향", "Bias"),
        "coverage": p("포함률", "Coverage"),
        "width": p("구간 폭", "Full width"),
        "interval_score": p("구간 점수", "Interval score"),
    }

    def show(site, key):
        v = site["local"][key]
        return f"{v:.1%}" if key == "coverage" else f"{v:.2f}".replace("-", "−")

    stats = [
        (label, [show(site, key) for site in scores]) for key, label in metrics.items()
    ]
    count = [f"{sites[k]['all']['issues']:,}" for k in SITES]
    raw = [
        [
            f"{sites[k]['by_time'][str(at)]['methods'][name]['mae']:.2f}"
            for k in ("brno", "duke")
            for name in ("previous", "local")
        ]
        for at in TIMES
    ]
    short = [
        p("분", "Min"),
        *(
            f"{SITES[site]}<small>{lab}</small>"
            for site in ("brno", "duke")
            for lab in (p("기존", "Prior"), LOCAL)
        ),
    ]
    return f"""<article id="accuracy">
<h2>{p("같은 시점에서 여섯 방법을 비교했습니다", "Six methods, the same forecast times")}</h2>
<p>{p("브르노 58명의 식사 575건으로 모델을 개발했습니다. 여섯 차례에 걸쳐 학습, 구간 보정, 평가에 참여하는 사람을 분리했습니다. 스탠퍼드와 듀크에서는 브르노 학습 결과를 고정하고 이전 기록으로만 개인별 계수를 보정했습니다.", "We used 575 meals from 58 people in Brno. Six rotations kept fitting, interval calibration and testing on separate people. For external testing at Stanford and Duke, we froze the Brno fit and adapted coefficients only on earlier records.")}</p>
<div class="grids">
{table(p("평균 절대오차 · mg/dL", "Mean absolute error · mg/dL"), names, arms)}
{table(p("5분 보정의 90% 목표 구간", "5-min fit · 90% target intervals"), [p("지표", "Measure"), *SITES.values()], [(p("예측 횟수", "Forecasts"), count), *stats])}
</div>
<p class="guide">{p("추세는 직전 15분 변화의 절반을 더합니다. 같은 구간 보정은 5분 보정과 동일한 구간에 기존 모델을 맞춥니다. 편향은 예측에서 관측을 뺀 평균입니다. 포함률은 관측이 구간 안에 든 비율입니다. 구간 점수는 전체 폭에 구간 밖 거리의 20배를 더하며 낮을수록 좋습니다. 오차, 폭, 점수의 단위는 mg/dL입니다.", "Half trend adds half the last 15-minute change. Matched refit adapts the prior model on the new model’s windows. Bias averages prediction minus observation. Coverage counts how often an interval includes the observation. Interval score adds 20 times the distance outside to the full width. Lower is better. Errors, width and score are in mg/dL.")}</p>
<h2>{p("식후 어느 시점에서 차이가 났을까?", "When did the forecasts differ after meals?")}</h2>
<p><b class="mark">● {LOCAL}</b> &nbsp; <b class="ref">◆ {LABELS["previous"]}</b> &nbsp; · &nbsp; {p("15분 뒤 센서값의 평균 절대오차", "MAE for the CGM reading 15 minutes later")}</p>
<div class="forests">{curve(sites, "brno")}{curve(sites, "duke")}</div>
<p>{p("듀크에서는 열 시점 모두 5분 보정의 오차가 작았습니다. 브르노에서는 70분과 90분에 기존 방식의 오차가 더 작았습니다. 시점별 비교는 탐색적입니다. 스탠퍼드에서는 식사 시각을 추정하지 않았습니다.", "The five-minute fit had a smaller error at all ten Duke times. In Brno, the prior fit had lower errors at minutes 70 and 90. These time profiles are descriptive. We did not infer meals at Stanford.")}</p>
<details><summary>{p("그래프의 수치 확인", "Read the chart values")}</summary>{table(p("시점별 오차 · mg/dL", "MAE by issue time · mg/dL"), short, zip(TIMES, raw, strict=True))}</details>
<p class="guide">{p("브르노에서 보지 않은 사람의 오차로 구간 배수를 구했습니다. 폭은 이전 날의 연속한 15분 중앙값 간 변동에 따라 달라집니다. 90%는 한 번의 예측에 대한 목표입니다. 한 사람의 모든 시점을 함께 포함할 확률을 뜻하지 않습니다.", "We scaled held-out Brno errors by prior-day variability between adjacent quarter-hour medians. The 90% target concerns one forecast at a time. It gives no guarantee for an individual’s full sequence.")}</p></article>"""


def methods(sites):
    def timing(k, label, which):
        s = sites[k][which]
        d = s["local_minus"]["previous"]["mae"]
        return f"{SITES[k]} · {label}", (
            f"{s['issues']:,}",
            signed(d["difference"]),
            interval(d),
            f"{d['improved']}/{s['people']}",
        )

    rows = []
    for k in ("stanford", "duke"):
        rows.append(timing(k, p("단일 시각", "Strict"), "timing"))
    rows.append(timing("duke", p("네 시점", "Four times"), "original"))
    return f"""<article id="timing">
<h2>{p("기록 시각을 엄격히 제한해도 차이가 남을까?", "Does the advantage survive tighter timing rules?")}</h2>
<p>{p("입력 7칸과 목표 한 칸마다 유효한 측정 시각이 하나씩이고 마지막 입력에서 목표까지 14~16분인 경우만 다시 채점했습니다. 듀크에서는 기존 연구처럼 식후 60·75·90·105분에 낸 예측도 따로 평가했습니다.", "We rescored windows with exactly one valid timestamp in each of the seven input bins and the target bin, requiring 14–16 elapsed minutes from latest input to target. At Duke we also checked the original schedule at 60, 75, 90 and 105 minutes after eating.")}</p>
{table(p("5분 보정 − 기존 15분 보정 · 평균 절대오차 차이 (mg/dL)", "5-min fit minus prior 15-min fit · difference in MAE (mg/dL)"), [p("조건", "Subset"), p("횟수", "Count"), "Δ", p("95% 구간", "95% interval"), p("개선", "Improved")], rows)}
<div class="text">
<section><h3>{p("각 예측에서 알 수 있었던 값", "What the fit could see")}</h3>
<p>{p("최근 30분간 5분마다 마지막 센서값을 골랐습니다. 새 모델은 연속한 여섯 차이와 이전 하루 중앙값으로부터의 거리를 학습합니다. 이전 하루에는 5분 칸 285개 중 228개 이상과 빠짐없이 이어진 10칸짜리 구간 96개 이상이 필요합니다. 빈칸은 채우지 않았습니다.", "We took the latest reading in each five-minute bin over the recent half hour. Ridge regression uses six increments and the gap from the prior day’s median. We required at least 228 of 285 earlier bins and 96 complete ten-bin windows, allowing overlap. We did not fill gaps.")}</p>
<p>{p("식사 전 1,440분부터 15분 전까지의 기록으로 한 번 보정해 식후 열 번 사용했습니다. 스탠퍼드에서는 15분마다 예측을 내고 각 예측 1,500분 전부터 75분 전까지의 기록으로 보정했습니다.", "The earlier history spans −1,440 to −15 minutes from eating. We froze that adaptation for ten forecasts. Stanford uses quarter-hour issues and a history from 1,500 to 75 minutes before each issue.")}</p></section>
<section><h3>{p("어디까지 믿을 수 있을까?", "How far does the result transfer?")}</h3>
<p>{p("사람마다 같은 가중치를 주고 식사별로 먼저 평균했습니다. 스탠퍼드에서는 사람 안에서 예측별로 평균했습니다. 모델을 고정한 채 사람을 10,000회 복원추출해 구간을 구했습니다. 겹치는 예측 횟수보다 참여자 수가 중요합니다.", "We averaged within meals, then within people, weighting people equally. At Stanford we averaged all forecasts per person. Intervals use 10,000 participant bootstrap samples at fixed fits. Overlapping forecasts share inputs.")}</p>
<p>{p("첫 비교는 스탠퍼드에서 기존 방식과의 차이였습니다. 전체 후보 153,455건 중 일부만 기록 요건을 충족했습니다. 식사 분석은 추적 기록이 있는 경우만 포함했습니다. 듀크와 홀 연구의 다른 자료는 앞서 사용했습니다. 기기의 지연과 신호 처리가 결과에 영향을 줄 수 있습니다.", "Stanford versus the prior fit was primary. Only a fraction of 153,455 candidate times had enough data. Meals required follow-up. We knew earlier Duke results and other Hall supplements. Device lag and processing could affect errors.")}</p></section>
</div>
<p class="guide">{p("공개 저장소에 분석 순서를 남긴 후향 연구 초안입니다. 외부 사전 등록이나 임상 검증은 거치지 않았습니다.", "Retrospective draft with a repository record of analysis order. No external registration or clinical validation.")}</p>
<p><a href="{REPO}/blob/{assets.m.PLAN}/tools/evidence/CGM_RESOLUTION_PLAN.md">{p("계획", "Plan")}</a> · <a href="{REPO}/tree/{assets.LOCK}/tools/evidence">{p("고정 모델과 코드", "Frozen model and code")}</a> · <a href="{REPO}/blob/{RESULT}/tools/evidence/CGM_RESOLUTION.md">{p("전체 방법과 결과", "Full methods and results")}</a> · <a href="{REPO}/blob/{RESULT}/tools/evidence/cgm_resolution_verify.py">{p("독립 재계산", "Independent checks")}</a></p>
<ol class="refs">
<li>Saclova et al. <a href="https://doi.org/10.13026/hv8f-3w60">BUT CGM 1.0.0</a>, PhysioNet. <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. {p("단위 변환, 식사 정렬, 모델 학습과 구간 보정.", "Unit conversion, meal alignment, fitting and interval calibration.")}</li>
<li>Hall et al. <a href="https://doi.org/10.1371/journal.pbio.2005143">Glucotypes reveal new patterns of glucose dysregulation</a>. PLOS Biology (2018). <a href="https://doi.org/10.1371/journal.pbio.2005143.s010">S1 Data</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. {p("화면 시각 기준 정렬과 평가.", "Display clock alignment and scoring.")}</li>
<li>Contains information from Cho, Kim, Bent and Dunn. <a href="https://doi.org/10.13026/aw6y-fc44">BIG IDEAs Lab Glycemic Variability and Wearable Device Data 1.1.3</a>, PhysioNet. <a href="https://opendatacommons.org/licenses/by/1-0/">ODC-By 1.0</a>. {p("식품 묶음, 센서 정렬과 평가.", "Food grouping, sensor alignment and scoring.")}</li></ol>
</article>"""


def render():
    _, sites = assets.study()
    a, b = (sites[k]["all"] for k in ("stanford", "duke"))
    sa, du = (-s["local_minus"]["previous"]["mae"]["difference"] for s in (a, b))
    ha, hb = (-s["local_minus"]["hold"]["mae"]["difference"] for s in (a, b))
    return f"""<!doctype html>
<html lang="ko"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>5분 기록과 15분 예측 · Five-minute CGM history · Human World Model</title>
<style>{CSS}{STYLE}</style></head>
<body>
<input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main><header>
<div class="kicker">58 &nbsp; / &nbsp; {p("후향적 연구 초안 · 스탠퍼드 57명과 듀크 14명", "RETROSPECTIVE DRAFT · STANFORD 57 AND DUKE 14")}</div>
<h1>{TITLE}</h1>
<p>{p(f"직전 하루의 5분 간격 기록으로 예측 모델을 보정했습니다. 기존 15분 간격 보정과 비교하면 15분 뒤 연속혈당측정기(CGM) 값의 평균 절대오차가 스탠퍼드에서 {sa:.2f} mg/dL, 듀크의 식후 기록에서 {du:.2f} mg/dL 줄었습니다.", f"We adapted a model with five-minute readings from the preceding day. Compared with the earlier quarter-hour fit, mean absolute error for continuous glucose monitor (CGM) readings 15 minutes ahead fell by {sa:.2f} mg/dL at Stanford and {du:.2f} mg/dL after Duke meals.")}</p>
<div class="note">{p("스탠퍼드의 차이는 작았습니다. 이 연구로는 개인의 실제 혈당, 소변 당분, 장기 상태나 진료상 이득을 판단할 수 없습니다.", "The Stanford difference was small. The results cannot establish a person’s blood glucose, urinary glucose, organ function or benefit in care.")}</div>
<div class="links"><a href="../{SITE}">{p("전신에서 센서 끝까지", "Explore the sensor in 3D")} ↗</a>
<a href="#accuracy">{p("오차와 시각", "Errors over time")} ↓</a>
<a href="#timing">{p("검증과 한계", "Checks and limits")} ↓</a>
<a href="./meal-pair.html">{p("혈액과 센서 비교", "Blood and CGM")} →</a></div>
</header>
{comparisons(sites)}
<div class="context">{p(f"직전값을 그대로 예측한 경우와 비교해도 오차가 스탠퍼드에서 {ha:.2f} mg/dL, 듀크에서 {hb:.2f} mg/dL 줄었습니다. 반면 공통 모델을 이전 기록으로 보정하지 않고 적용했을 때는 두 곳 모두 직전값 유지보다 오차가 컸습니다.", f"The adapted fit also reduced MAE versus holding the last value by {ha:.2f} mg/dL at Stanford and {hb:.2f} mg/dL at Duke. Without local refitting the shared model had higher error than holding the last value at both sites.")}</div>
<p class="guide">{p("두 곳 모두 기존 보정과 직전값 유지에 대한 오차 차이의 95% 구간 상한이 0보다 작았습니다. 미리 정한 재현 기준을 충족했지만, 기기 처리나 입력 간격 중 무엇이 차이를 만들었는지는 구분하기 어렵습니다.", "At both sites the upper 95% limits were below zero against both prespecified comparators. This met the replication rule. The study cannot separate effects of sampling, model design and sensor processing.")}</p>
<div class="print">{print_estimates(sites)}</div>
<div class="print"><a href="{WEB}research/cgm-resolution.html">{p("웹에서 비교 기준 바꾸기", "Change the comparator online")}</a> · <a href="{WEB}{SITE}">{p("3D 실험 열기", "Open the 3D study")}</a> · <a href="{WEB}research/meal-pair.html">{p("혈액과 센서", "Blood and sensor readings")}</a></div>
{accuracy(sites)}
{methods(sites)}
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
        raise SystemExit("Regenerate cgm-resolution.html")
