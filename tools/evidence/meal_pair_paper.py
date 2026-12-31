"""Render the two target comparison from locked aggregate results alone."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256

if __package__:
    from . import meal_pair_transfer as transfer
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    import meal_pair_transfer as transfer
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p

m = transfer.m
PAGE = m.ROOT.parents[1] / "docs/research/meal-pair.html"
HASH = "4541cfc3791bb47a9eabbfa91604e6b6c4b0cb66b7700c89b9a0ebb5c07a0632"
LOCK = "db438ab441d9fe249c2a109c629cd246c89e291e"
REPO = "https://github.com/yj-yu/human-worldmodel"
WEB = "https://yj-yu.github.io/human-worldmodel/"
SITE = "?lang=auto#world/calibration/meals/pair"
TITLE = p(
    "무엇을 학습해야 식후 혈당을 더 잘 맞힐까?",
    "Which reading should a post-meal model learn to predict?",
)
BLOOD = p("손끝 혈당", "Fingerstick")
VENOUS = p("정맥혈", "Plasma")
SOURCE = p("학습한 값", "Trained on")
OUTCOME = p("채점 기준", "Score against")
CHOICES = {
    "primary": p("식사 시작 추정", "Est. start"),
    "available": p("일부 시점 포함", "Partial visits"),
    "completion": p("식사 종료", "Finish"),
    "common_completion": p("같은 17명 · 종료", "Same 17 · finish"),
}
METHODS = {
    "paired": p("전신 + 센서 이력", "Body + CGM"),
    "history": p("센서 이력만", "CGM history"),
    "body": p("전신 모의만", "Body only"),
    "mean": p("시각별 평균", "Time mean"),
    "hold": p("마지막 센서", "Last CGM"),
    "trend": p("추세 ½", "Half-trend"),
}

STYLE = (
    """
header{max-width:1150px}
header p{max-width:1070px}
main{font-variant-numeric:tabular-nums}
.guide{max-width:1180px}
.row,.double,.chart-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;margin:15px 0}
.row{grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}
.row div{padding:12px 10px;border-top:2px solid var(--teal);background:#e5eeea}
.row b{display:block;margin-top:2px}
.cross{border-top:4px solid var(--teal);padding:17px 20px;background:white}
.cross h3{margin:0;font-size:1.2rem;line-height:1.4}
.cross .sub{display:block;font-size:.82rem;color:var(--dim);margin:.4em 0 .8em}
.cross table{border-spacing:4px;border-collapse:separate;table-layout:fixed;border:none}
.cross th,.cross td{width:32%;border:none;white-space:normal;text-align:center;padding:8px 2px}
.cross th:first-child{width:36%;text-align:left;font-weight:bold}
.cross thead th{font-weight:bold}
.cross tbody td{font-size:1.4rem;color:#304449;background:#f3f0e9}
.cross tbody td.best{font-weight:bold;color:var(--teal);background:#d8eee7}
.cross tbody tr,.cross thead tr{background:white}
.cross tfoot strong{color:var(--teal);font-size:1.05rem}
.cross tfoot td:last-child strong{color:var(--orange)}
.cross tfoot small{font-size:.78rem;letter-spacing:-.03em;white-space:nowrap}
.cross .delta{border-top:1px solid var(--line);padding:11px 0 0;display:flex;justify-content:space-between;gap:9px;align-items:center;flex-wrap:wrap;font-size:.9rem}
.cross .delta b{color:#164e51}
.pick{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:18px 0 7px}
.pick label{border:1px solid #bfcdc8}
.pick b{font-size:.88rem;padding-right:10px}
.swap{display:none}
.context{background:#e5eeea;padding:14px 18px;border-left:3px solid var(--teal);margin:12px 0}
.warning{background:#f7ecdf;border-left-color:var(--orange)}
.print{display:none}
article>h2{margin-top:1em}
caption{line-height:1.4}
td,th{padding:8px 8px}
.data .current th,.data .current td{color:var(--teal);background:#dceee7;font-weight:bold}
.data th:nth-child(2), .data th:nth-child(4){color:#833820}
.data td:nth-child(odd){border-right:1px solid var(--line)}
.data td:last-child{border:none}
.chart-pair figure{padding:15px 12px}
.chart-pair svg{width:100%;display:block;margin:8px 0 5px;font:14px Arial,sans-serif}
.chart-pair figcaption{font-size:1.12rem}
.chart-pair figcaption small{display:block;margin-top:4px;font-weight:normal;letter-spacing:0}
.chart-pair figure>small{text-align:center}
.key{display:flex;flex-wrap:wrap;font-size:.9rem;font-weight:bold;gap:9px 27px}
.key span:first-child{color:#893919}
.key span+span{color:var(--teal)}
.key b{color:var(--orange)}
.key b+b{color:var(--teal)}
.clock th,.clock td{white-space:normal}
.clock td:nth-child(3){font-weight:bold;color:var(--teal)}
.clock td small{font-weight:normal}
.cites{display:grid;gap:8px;line-height:1.55;font-size:.84rem;color:#344f56}
.cites p{margin:0}
.print a,.cites a{font-weight:bold}
.text h3{font-size:1.13rem}
@media screen and (max-width:1030px){
 .double,.chart-pair{grid-template-columns:1fr}
 .cross{padding:18px 14px}
 .cross tfoot small{font-size:clamp(11px,2.7vw,15px)}
 .row{grid-template-columns:repeat(5,minmax(0,1fr))}
 .row small{font-size:.73rem}
 .row b{font-size:clamp(12px,2.2vw,16px)}
 .row div{padding:9px 6px}
}
@media screen and (max-width:595px){
 .pick b{width:100%}
 .pick label{font-size:.83rem;padding:6px 9px}
 .row{grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
 .row small{font-size:.68rem}
 .cross{padding:14px 9px}
 .cross tbody td{font-size:1.15rem}
 .cross th:first-child{width:30%}
 .cross td,.cross th{width:35%}
 .cross tfoot small{white-space:normal}
 .clock th,.clock td{padding:7px 3px}
 .data th{white-space:normal}
 .chart-pair figure{padding-inline:6px}
 .chart-pair figcaption{padding-inline:4px}
 .context{padding:12px}
}
@media print{
 :root{font-size:11pt;line-height:1.46}
 header p{font-size:1.13rem}
 header{padding:0}
 h1{font-size:25pt}
 h2{font-size:16pt}
 .row,.double,.chart-pair{gap:10px;margin:12px 0}
 .row div{padding:8px}
 .row b{font-size:10pt}
 .double,.chart-pair{grid-template-columns:repeat(2,minmax(0,1fr))}
 .cross{border:1px solid #c1d7ce;border-top:3px solid var(--teal);padding:12px 9px}
 .cross table{font-size:10pt}
 .cross .sub{font-size:8pt}
 .cross tfoot small{font-size:8.2pt;white-space:normal}
 .cross .delta{font-size:8.7pt;padding-top:8px}
 .cross tbody td{font-size:14pt}
 .cross td,.cross th{padding:8px 1px}
 .pick,.screen{display:none}
 .print{display:block;margin:1.1em 0;font-size:9.2pt}
 .context{padding:11px 13px;font-size:10.4pt}
 .guide,.note{font-size:10.25pt}
 .double .data{font-size:9.2pt}
 td,th{padding:5px 4px}
 caption{font-size:10pt}
 .chart-pair figure{padding:10px 4px}
 .chart-pair figcaption{font-size:11pt}
 .chart-pair svg{margin:3px 0}
 .chart-pair small,small{font-size:8.1pt}
 .clock{font-size:9.5pt}
 .clock th,.clock td{padding:5px 7px}
 .cites{font-size:8.6pt;line-height:1.46}
 .text h3{font-size:11pt}
 .text p{font-size:10.3pt}
 .text{gap:16px}
 .cites{font-size:9.5pt}
 #transfer:before, #clock:before{display:block;margin-top:10px;color:var(--teal);letter-spacing:.09em;font-size:8.6pt;font-weight:bold}
 #transfer:before{content:"HUMAN WORLD MODEL    /    57.2"}
 #clock:before{content:"HUMAN WORLD MODEL    /    57.3"}
 article>h2{margin-top:.72em}
 .key{font-size:9pt}
}
"""
    + "".join(
        f"""@media screen{{
#{key}:checked~.pick [for={key}]{{color:white;background:var(--teal)}}
#{key}:focus-visible~.pick [for={key}]{{outline:3px solid var(--orange);outline-offset:4px}}
#{key}:checked~.double .s-{key}{{display:block}}
}}"""
        for key in CHOICES
    )
    + "@media print{ .swap.s-primary{display:block} }"
)


def interval(v):
    return f"[{v[0]:+.2f}, {v[1]:+.2f}]".replace("-", "−")


def sign(x):
    return "0.00" if abs(x) < 0.005 else f"{x:+.2f}".replace("-", "−")


def estimate(v):
    return sign(v["difference"]) + " " + interval(v["interval"])


def read():
    _, dev = transfer.frozen()
    raw = m.EXT.read_bytes()
    if sha256(raw).hexdigest() != HASH:
        raise ValueError("Use the fixed external analysis")
    x = json.loads(raw)
    if x["fit"] != transfer.FIT or x["lock"] != transfer.LOCK:
        raise ValueError("Unexpected fit")
    return dev["results"], x


def matrix(result, choice=None):
    a = result["cross"]
    measure = VENOUS if choice else BLOOD
    name = "Loughborough" if choice else "Bath"
    sample = p(
        f"{a['people']}명 · {a['checks']}개 시점",
        f"{a['people']} people · {a['checks']} pairs",
    )
    detail = (
        CHOICES[choice]
        if choice
        else p("사람·음식 동시 제외", "Person and food held out")
    )
    classes = f" swap s-{choice}" if choice else ""
    entries = []
    for i, method in enumerate((BLOOD, "CGM")):
        cell = "".join(
            f'<td class="{"best" if j == i else "other"}">{a["mae"][i][j]:.2f}</td>'
            for j in (0, 1)
        )
        entries.append(f'<tr><th scope="row">{method}</th>{cell}</tr>')
    stats = "".join(
        f"<td><strong>{sign(a[k]['difference'])}</strong><small>{interval(a[k]['interval'])}</small></td>"
        for k in m.CHANNELS
    )
    return f"""<div class="cross{classes}">
<h3>{name}</h3><span class="sub">{detail} · {sample}</span>
<table><thead><tr><th scope="col">{SOURCE} ↓</th><th scope="col">{measure}<small>{OUTCOME}</small></th><th scope="col">CGM<small>{OUTCOME}</small></th></tr></thead>
<tbody>{"".join(entries)}</tbody>
<tfoot><tr><th scope="row">Δ MAE<small>{p("95% 구간", "95% interval")}</small></th>{stats}</tr></tfoot></table>
<div class="delta"><span>{p("두 열의 차이", "Blood Δ − CGM Δ")}</span><b>{estimate(a["interaction"])}</b></div></div>"""


def switcher(internal, x):
    inputs = "".join(
        f'<input type="radio" name="clock" id="{k}"{" checked" if k == "primary" else ""}>'
        for k in CHOICES
    )
    labels = "".join(f'<label for="{k}">{v}</label>' for k, v in CHOICES.items())
    return f"""{inputs}
<div class="pick"><b>{p("외부 연구 시각과 대상", "External clock and sample")}</b>{labels}</div>
<div class="double">{matrix(internal)}{"".join(matrix(x[k], k) for k in CHOICES)}</div>"""


def table(name, data, instrument):
    body = []
    for key, method in METHODS.items():
        line = data["methods"][key]
        cells = "".join(
            f"<td>{line['mae'][i]:.2f}</td><td>{sign(line['bias'][i])}</td>"
            for i in range(2)
        )
        body.append(
            f'<tr class="{"current" if key == "paired" else ""}"><th scope="row">{method}</th>{cells}</tr>'
        )
    bias = p("편향", "Bias")
    return f"""<table class="data"><caption>{name} · mg/dL</caption>
<thead><tr><th rowspan="2" scope="col">{p("방법", "Method")}</th><th colspan="2" scope="colgroup">{instrument}</th><th colspan="2" scope="colgroup">CGM</th></tr>
<tr><th scope="col">MAE</th><th scope="col">{bias}</th><th scope="col">MAE</th><th scope="col">{bias}</th></tr></thead>
<tbody>{"".join(body)}</tbody></table>"""


def figure(data, j):
    actual = [r[j] for r in data["observed"]]
    pred = [r[j] for r in data["methods"]["paired"]["point_mean"]]
    assert -10 <= min(actual + pred) <= max(actual + pred) <= 80
    xs = [38 + (t - 30) * 4.25 for t in m.TARGETS]

    def y(value):
        return 15 + (80 - value) * 2

    svg = []
    for v in (0, 20, 40, 60, 80):
        svg.append(
            f'<path d="M38 {y(v)}H421" stroke="#d2deda"/><text x="29" y="{y(v) + 5}" text-anchor="end">{v}</text>'
        )
    for xx, t in zip(xs, m.TARGETS, strict=True):
        svg.append(f'<text x="{xx}" y="213" text-anchor="middle">+{t}</text>')
    for i, vals in enumerate([pred, actual]):
        ink = "#00655a" if i else "#98360d"
        points = " ".join(f"{xx},{y(v):.2f}" for xx, v in zip(xs, vals, strict=True))
        stroke = "none" if i else "6 4"
        svg.append(
            f'<polyline points="{points}" stroke="{ink}" fill="none" stroke-width="2.5" stroke-dasharray="{stroke}"/>'
        )
        for xx, v in zip(xs, vals, strict=True):
            if i:
                svg.append(
                    f'<path d="M{xx} {y(v) - 6:.2f}l6 6-6 6-6-6Z" fill="{ink}"/>'
                )
            else:
                svg.append(
                    f'<circle cx="{xx}" cy="{y(v):.2f}" r="5" stroke="{ink}" stroke-width="2.7" fill="white"/>'
                )
    title = (
        p("정맥혈장 변화", "Venous plasma change")
        if j == 0
        else p("센서 변화", "CGM change")
    )
    desc = p("분 단위 · 17명 평균", "Minutes · mean of 17")
    numbers = " · ".join(
        f"+{t} min {f:.1f} / {v:.1f}"
        for t, f, v in zip(m.TARGETS, pred, actual, strict=True)
    )
    return f"""<figure><figcaption>{title}<small>{desc} · mg/dL</small></figcaption>
<svg viewBox="0 0 450 224" role="img" fill="#34575a" aria-label="{numbers}">{"".join(svg)}</svg>
<small>+60 {p("분", "min")} &nbsp; ○ {pred[2]:.1f} &nbsp; ◆ {actual[2]:.1f} mg/dL</small></figure>"""


def timing(x):
    rows = []
    for k, label in CHOICES.items():
        a = x[k]["cross"]
        cells = "".join(
            f"<td>{sign(a[ch]['difference'])}<small>{interval(a[ch]['interval'])}</small></td>"
            for ch in m.CHANNELS
        )
        rows.append(
            f"<tr><th scope='row'>{label}</th><td>{a['people']} / {a['checks']}</td>{cells}</tr>"
        )
    return f"""<table class="clock">
<thead><tr><th scope="col">{p("외부 연구", "External analysis")}</th><th scope="col">{p("명 / 시점", "People / pairs")}</th><th scope="col">Δ {VENOUS}</th><th scope="col">Δ CGM</th></tr></thead><tbody>{"".join(rows)}</tbody></table>"""


def results(bath, x):
    r = x["primary"]
    d = r["matched_minus"]
    better = d["history"]["blood"]
    sensor = d["history"]["sensor"]
    return f"""<article id="transfer">
<h2>{p("다른 식사에서는 어떤 예측이 빗나갔나?", "Where did the models miss on a different meal?")}</h2>
<p>{p("러프버러 아침 식사의 가용 탄수화물 추정치는 약 96 g으로 바스 학습량을 넘었습니다. 특히 60분에 전신 정보와 센서를 함께 쓴 모형이 정맥혈 변화를 크게 과대평가했습니다.", "The Loughborough breakfast contained an estimated 96 g of carbohydrate, more than the Bath training meals. The model with body and CGM inputs substantially overestimated the venous change at 60 minutes.")}</p>
<div class="key"><b>○ ┄ {p("예측 평균", "Mean forecast")}</b><b>◆ ━ {p("측정 평균", "Mean observation")}</b></div>
<div class="chart-pair">{figure(r, 0)}{figure(r, 1)}</div>
<p class="guide">{p("그래프는 주 분석 17명의 식전 대비 평균입니다. 각 점은 15분 전까지의 센서값을 쓴 새 예측입니다. 선은 관측한 다섯 시점을 연결합니다. 아래 표는 개인별 오차를 먼저 구해 평균했습니다.", "Curves show changes from fasting levels in the primary 17. Each forecast used CGM through 15 minutes earlier. Lines connect only the five checkpoints. The tables average individual errors.")}</p>
<div class="double">{table("Loughborough", r, VENOUS)}{table("Bath", bath, BLOOD)}</div>
<p class="guide">{p("각 열의 목표에 맞춰 학습한 모형을 채점했습니다. 정맥혈은 손끝 혈당으로 학습한 모형으로 예측했습니다. 편향은 예측에서 관측을 뺀 평균입니다. 바스의 시각별 평균과 직전 센서 변화량, 마지막 15분 증감의 절반을 더한 단순 추세도 비교했습니다.", "Each column uses its corresponding model, with the fingerstick fit used for plasma. Bias is the mean forecast minus measurement. Baselines include the Bath mean by time, the last CGM change, and that change plus half the last 15-minute increment.")}</p>
<div class="context warning">{p(f"외부에서 전신 정보를 추가했을 때 센서 이력만 쓴 모델보다 평균 절대오차가 정맥혈에서 {estimate(better)}, 센서에서 {estimate(sensor)} mg/dL 커졌습니다. 정맥혈은 17명 모두에서 오차가 늘었습니다.", f"Adding simulated body features to CGM history increased external MAE by {estimate(better)} for plasma and {estimate(sensor)} mg/dL for CGM. Plasma errors rose in all 17 participants.")}</div>
<p>{p(f"전신 모의만 쓴 경우와의 차이는 정맥혈 {estimate(d['body']['blood'])}, 센서 {estimate(d['body']['sensor'])} mg/dL였습니다. 두 구간에 모두 0이 들어갑니다. 장기 모의에는 이 보정을 적용하지 않았습니다.", f"Compared with the raw body model, the differences were {estimate(d['body']['blood'])} for plasma and {estimate(d['body']['sensor'])} mg/dL for CGM. Both intervals span zero. The organ simulation stays unchanged.")}</p>
</article>"""


def methodology(bath, x):
    r = x["primary"]
    panel = x["absolute"]
    return f"""<article id="clock">
<h2>{p("측정 시각과 표본을 바꾸면", "Changing the clock and sample")}</h2>
<p>{p("식사 종료 시각은 기록돼 있지만 개인별 시작 시각은 알 수 없습니다. 주 분석은 종료 15분 전을 시작으로 가정했습니다. 아래는 손끝 혈당으로 학습한 모형에서 센서로 학습한 모형의 MAE를 뺀 값입니다.", "Completion was recorded. Individual onset was unknown. The primary clock starts 15 minutes before completion. Each difference is the MAE of the fingerstick-trained model minus that of the CGM-trained model.")}</p>
{timing(x)}
<p class="guide">{p("30명 중 2명은 기준값이 부족했고 11명은 필요한 시점을 모두 갖추지 못했습니다. 일부 시점 분석은 가능한 짝을 모두 썼습니다. 마지막 줄은 주 분석의 17명을 유지하고 기준 시각만 옮겼습니다. 이 비교로 실제 식사 시작이나 기기 지연은 알 수 없습니다.", "Two of 30 lacked sufficient baseline data and 11 had incomplete grids. Partial visits retain every eligible pair. The last row holds the 17 people fixed while shifting the time origin. This cannot identify onset or device lag.")}</p>
<div class="context">{p(f"별도 점검에서 식전 대비 변화 대신 기기의 절대 수치를 예측했습니다. 추세 ½에서 마지막 센서값 유지를 빼면 정맥혈 {estimate(panel['blood'])}, 센서 {estimate(panel['sensor'])} mg/dL였습니다.", f"A separate check predicted absolute readings. Half-trend minus last CGM gave {estimate(panel['blood'])} for venous plasma and {estimate(panel['sensor'])} mg/dL for CGM.")}</div>
<div class="text">
<div><h3>{p("학습과 외부 평가", "Training and transfer")}</h3>
<p>{p("바스의 15명이 일곱 식사를 모두 경험했습니다. 평가 대상자와 평가 음식을 전부 제외하고 나머지 14명과 여섯 조건의 84회 방문으로 매번 학습했습니다. 외부 평가 전 105회로 다시 학습해 고정했습니다.", "All 15 Bath participants completed seven conditions. Each prediction withheld one person and one food, leaving 84 visits across 14 people and six conditions. We refitted on all 105 visits and froze the fit before external scoring.")}</p>
<p>{p("각 시각에 두 릿지 회귀식의 입력은 식전 대비 최근 센서 변화, 직전 15분 증감, 식사로 모의한 목표 시각의 혈액·조직액 변화입니다. 혈액 측정은 채점과 학습 목표에만 사용했습니다.", "Two ridge fits per time used the latest CGM change, the last 15-minute increment and simulated blood and tissue changes at the target. Measured blood supplied labels and scores only.")}</p></div>
<div><h3>{p("두 값을 함께 덮는 구간", "Covering both readings")}</h3>
<p>{p(f"시각별로 두 절대오차 중 큰 값의 90백분위수를 반폭으로 정했습니다. 같은 바스 자료에서는 {bath['both_covered']:.1%}, 외부에서는 {r['both_covered']:.1%}의 시점에 두 값이 함께 들었습니다. 90분의 외부 포함률은 {r['point_coverage'][3]:.1%}였습니다.", f"For each time we used the 90th percentile of the larger of the two absolute errors as the half-width. Both readings fell inside at {bath['both_covered']:.1%} of checkpoints in the same Bath data and {r['both_covered']:.1%} externally. At 90 minutes external coverage was {r['point_coverage'][3]:.1%}.")}</p>
<p>{p("오차는 사람마다 같은 가중치를 줬습니다. 사람 단위 복원추출 1만 회의 95% 구간은 학습 계수와 음식이 고정됐을 때의 값입니다. 두 공개 자료를 이전 연구에서도 검토한 후향적 분석입니다.", "We weighted people equally. The 95% intervals use 10,000 paired participant resamples with fits and foods fixed. This retrospective study revisits two public datasets used in prior analyses.")}</p></div>
</div>
<div class="cites">
<p>01 · Javier Gonzalez, <a href="https://doi.org/10.17632/3m82byt9s3.1">Mendeley Data v1</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · <a href="https://doi.org/10.1016/j.ajcnut.2025.02.024">Hutchins et al., 2025</a></p>
<p>02 · Zhuoxiu Jin, Alice Thackray, James King, Kevin Deighton, David Stensel &amp; Melanie Davies, <a href="https://doi.org/10.17028/rd.lboro.23814873.v1">Loughborough v1</a> · <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a> · <a href="https://doi.org/10.1038/s41430-026-01727-0">Jin et al., 2026</a></p>
<p>{p("단위·시각 정렬, 식전값 차감과 집계. 학습과 3D 재생에는 바스 자료만 사용했습니다. 러프버러 자료는 비상업적 연구 평가에만 썼습니다.", "Aligned clocks and units, subtracted baselines and aggregated. Bath alone supplied training and 3D replay. Loughborough was used only for noncommercial research evaluation.")}</p>
<p><a href="{REPO}/blob/{m.PLAN}/tools/evidence/MEAL_PAIR_PLAN.md">{p("분석 계획", "Plan")}</a> · <a href="{REPO}/tree/{transfer.LOCK}/tools/evidence">{p("고정한 계수", "Frozen fit")}</a> · <a href="{REPO}/tree/{LOCK}/tools/evidence">{p("외부 평가", "Scoring")}</a> · <a href="{REPO}/blob/main/tools/evidence/MEAL_PAIR.md">{p("재현 방법", "Reproduction")}</a></p>
</div>
</article>"""


def render():
    b, x = read()
    a = x["primary"]["cross"]
    v = a["blood"]
    d = a["sensor"]
    c = a["interaction"]
    grid = "".join(
        f"<div><small>{p('관측 → 목표', 'Input → target')}</small><b>+{i} → +{i + 15} {p('분', 'min')}</b></div>"
        for i in m.ISSUES
    )
    return f"""<!doctype html>
<html lang="ko"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>손끝 혈당과 센서 · Blood and sensor forecasts · Human World Model</title>
<style>{CSS}{STYLE}</style></head>
<body>
<input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>
<header>
<div class="kicker">57 &nbsp; / &nbsp; {p("후향적 연구 초안 · 바스 15명과 러프버러 주 분석 17명", "RETROSPECTIVE DRAFT · BATH 15 AND LOUGHBOROUGH 17 IN THE PRIMARY ANALYSIS")}</div>
<h1>{TITLE}</h1>
<p>{p(f"같은 식사와 센서 기록을 두 모형에 넣고 학습 목표만 바꿨습니다. 손끝 혈당을 학습한 모형은 연속혈당측정기(CGM)를 학습한 모형보다 외부 정맥혈장 변화의 평균 절대오차를 {-v['difference']:.2f} mg/dL 줄였습니다. 센서 변화로 채점하면 오차가 {d['difference']:.2f} mg/dL 늘었습니다.", f"We changed the training target while keeping the meal and sensor inputs identical. Training on fingerstick readings decreased mean absolute error (MAE) for external venous plasma changes by {-v['difference']:.2f} mg/dL versus training on continuous glucose monitor (CGM) readings. Scoring against CGM changes instead raised the error by {d['difference']:.2f} mg/dL.")}</p>
<div class="note">{p("외부 자료에서는 전신 입력을 뺀 모델이 두 값 모두 더 잘 맞혔습니다. 이 결과로 장기의 정확성을 입증하거나 개인의 치료를 결정할 수 없습니다.", "The simpler CGM-history model had lower external errors for both targets. The study cannot validate organ states or guide care.")}</div>
<div class="links"><a href="../{SITE}">{p("전신과 조직에서 보기", "Explore in 3D")} ↗</a><a href="#transfer">{p("예측과 실제 곡선", "Predictions and measurements")} ↓</a><a href="#clock">{p("시각과 한계", "Timing and limits")} ↓</a><a href="./meal-next.html">{p("앞선 15분 실험", "Previous 15-minute study")} →</a></div>
</header>
<div class="row">{grid}</div>
<p class="guide">{p("기기별 식전값에서 얼마나 달라질지 15분씩 앞서 예측했습니다. 바스에서는 손끝 혈당과 센서, 러프버러에서는 정맥혈장과 센서로 채점했습니다. 한 열에서 작은 값이 더 정확합니다. Δ는 위 행의 오차에서 아래 행의 오차를 뺀 값입니다. 단위는 mg/dL입니다.", "Each 15-minute forecast predicts the change from that instrument’s fasting level. Columns define the measurement used to score MAE in mg/dL. Lower is better. Δ subtracts the bottom row’s error from the top row’s.")}</p>
{switcher(b, x)}
<div class="context">{p(f"러프버러 주 분석에서 손끝 혈당을 학습하자 17명 중 {v['improved']}명의 정맥혈 오차가 줄었습니다. 두 측정 기준에 따른 차이는 {estimate(c)} mg/dL였습니다. 손끝 모세혈과 정맥혈장은 채혈 위치와 측정 방법이 다릅니다.", f"In the primary Loughborough analysis, training on fingerstick values reduced plasma error in {v['improved']} of 17 participants. The difference between the two Δ values was {estimate(c)} mg/dL. Fingerstick and venous plasma differ in both collection site and assay.")}</div>
<p class="guide">{p(f"주 분석에서 한 명씩 빼고 다시 평균했을 때 정맥혈 Δ 범위는 {interval(v['delete_one'])}, 두 열의 차이 범위는 {interval(c['delete_one'])} mg/dL였습니다. 소수점 반올림 전 값으로 계산했습니다.", f"Dropping one participant at a time gave {interval(v['delete_one'])} for the primary plasma Δ and {interval(c['delete_one'])} mg/dL for the contrast. We computed differences before rounding.")}</p>
<div class="print"><a href="{WEB}research/meal-pair.html">{p("웹에서 시각 바꾸기", "Change clock online")}</a> · <a href="{WEB}{SITE}">{p("3D 실험 열기", "Open 3D study")}</a> · <a href="{WEB}research/meal-next.html">{p("앞선 연구", "Previous study")}</a></div>
{results(b, x)}
{methodology(b, x)}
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
        raise SystemExit("Regenerate meal-pair.html")
