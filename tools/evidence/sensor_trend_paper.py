"""Bilingual, script-free report of the frozen sensor trend comparison."""

from __future__ import annotations

import argparse

if __package__:
    from . import sensor_trend_assets as assets
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    import sensor_trend_assets as assets
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p

v = assets.verify
PAGE = v.m.ROOT.parents[1] / "docs/research/sensor-trend.html"
RESULT = "36b74e13a9b7353b407e2d2af535dd5b436c6a00"
REPO = "https://github.com/yj-yu/human-worldmodel"
WEB = "https://yj-yu.github.io/human-worldmodel/"
SITE = "?lang=auto#world/sensor-trend"
NAMES = {
    "hupa": p("마드리드", "Madrid"),
    "stanford": p("스탠퍼드", "Stanford"),
}
METHODS = {
    "hold": p("현재값 유지", "Hold latest"),
    "trend": p("직전 변화의 절반", "Half trend"),
    "previous": p("브르노 계수 갱신", "Prior Brno update"),
    "adaptive": p("개인별 선형", "Local linear"),
    "linear": p("선형 보정", "Linear residual"),
    "perturbed": p("일부 입력 고정", "Inputs held fixed"),
    "neural": p("신경망 보정", "Neural residual"),
}
MODES = {
    "all": p("전체", "All"),
    "exact": p("정확히 15분", "Exactly 15 min"),
    "unique": p("중복 제외", "No repeats"),
    "early": p("첫 14일", "First 14 days"),
}
STYLE = """
article{margin:38px 0 0}
article>h2:first-child{margin-top:0}
h3{font-size:1.11rem;line-height:1.4}
.context{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:34px}
article p{max-width:930px}
.data{font-variant-numeric:tabular-nums}
.chart{padding:21px 24px}
.site{font-size:1.25rem;font-weight:bold;letter-spacing:-.035em}
.site small{font-size:.81rem;display:block;font-weight:normal;letter-spacing:0;padding-top:3px}
.rank{display:grid;grid-template-columns:8.05em minmax(0,1fr) 3.1em;align-items:center;gap:6px;font-size:.87rem;padding:7px 0}
.rank b{text-align:right}
.rank:first-of-type{margin-top:16px}
.track{background:#e8edeb;height:10px;border-radius:2px}
.track i{display:block;border-radius:2px;height:100%;background:#88a5aa}
.rank-neural .track i{background:var(--teal)}
.rank-adaptive .track i{background:#bd652e}
.rank-neural,.res-teal{color:var(--teal);font-weight:700}
.rank-adaptive,.res-amber{color:var(--orange);font-weight:700}
.primary{display:grid;gap:6px;margin-top:12px;padding-top:12px;border-top:1px solid var(--line);font-size:1.25rem}
.primary small{font-size:.81rem}
.clock{display:flex;align-items:center;gap:0;margin:24px 0 15px;justify-content:center;text-align:center;font-size:.9rem}
.clock span{display:inline}
.clock .zero{font-weight:700;padding:.46em .85em;border:1.5px solid currentColor}
.clock>div{width:38%;padding:.55em 5px;border-block:1px solid var(--line)}
.clock>div:first-child{color:var(--teal);background:#deeee9}
.clock>div:last-child{color:var(--orange);background:#f4e8dd}
.bands{margin:10px 0 7px}
.cover{display:grid;grid-template-columns:5.75em 1fr 3.7em;align-items:center;gap:.44em;font-size:.9em;margin-top:6px}
.cover b{text-align:right}
.cover .track{height:13px;background:#edf1ef;position:relative}
.cover .track i{background:var(--site)}
.cover .track:after{content:"";position:absolute;inset:-4px 10% -4px auto;border-left:1.5px dashed #293239}
.bands h3{font-size:.88rem;margin-bottom:3px}
.bands small{display:inline;margin-left:10px;font-weight:normal}
.bands :first-child{font-weight:600}
.table-pair{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:18px 0}
.table-pair>section{min-width:0}
.methods tr>:not(:first-child),.data td{font-variant-numeric:tabular-nums}
.provenance{font-size:.82rem;line-height:1.65;border-top:1px solid var(--line);margin-top:1.1rem;padding-top:.7rem}
.provenance p{max-width:none}
.provenance a{font-weight:bold}
.series{display:none}
.print{display:none}
@media(max-width:910px){
 .table-pair,.context{grid-template-columns:1fr}
 .table-pair>section+section{margin-top:2px}
 .chart{padding:17px}
}
@media(max-width:520px){
 .rank{grid-template-columns:7.8em minmax(0,1fr) 2.7em;gap:3px;font-size:.83rem}
 .chart{padding:15px 12px}
 .clock{font-size:.75rem}
 .clock .zero{padding:.3em}
 .data table,table{font-size:.78rem}
 .data th,.data td{padding:8px 4px}
 .methods th,.methods td{font-size:.76rem;padding:7px 3px}
 .cover{font-size:.81rem;grid-template-columns:5em minmax(0,1fr) 3.55em}
 .picker>b{display:block;width:100%;margin-bottom:5px}
 .picker label{font-size:.74rem;padding:7px}
 .primary{font-size:1.11rem}
}
@media print{
 *{print-color-adjust:exact;-webkit-print-color-adjust:exact}
 header{padding-bottom:5pt}
 article{margin:0}
 article h2{margin:7pt 0 5pt}
 h3{margin:6pt 0 4pt}
 .print{display:block}
 .chart{padding:9pt}
 .rank{padding:4pt 0;font-size:8.8pt}
 .table-pair,.context{grid-template-columns:1fr 1fr;gap:12pt}
 .table-pair{margin:9pt 0}
 .primary{margin-top:8pt;padding-top:7pt;gap:3pt;font-size:12pt}
 .forests{margin:7pt 0}
 .data table,table{font-size:8.3pt}
 .data td,.data th,.methods td,.methods th{padding:4pt 2pt;font-size:8.2pt}
 .clock{margin:8pt auto}
 .clock>div{padding:4pt}
 .bands h3{margin:8pt 0 3pt}
 .cover{margin-top:5pt}
 .track,.cover .track{height:6pt}
 .screen{display:none!important}
 .provenance{font-size:8.3pt;line-height:1.4;padding-top:3pt}
 :root{font-size:10.8pt;line-height:1.44}
 .primary-checks{margin-top:14pt;font-variant-numeric:tabular-nums}
 .primary-checks :is(td,th){padding:5.6pt 3pt;font-size:9pt}
 .print .cover{font-size:9.75pt;grid-template-columns:4.1em 1fr 4em}
 .primary-checks th:first-child{width:21%}
 .rank{padding:5pt 0;font-size:9.4pt}
}
"""


def sign(x):
    return f"{x:+.3f}".replace("-", "−")


def table(title, head, rows):
    top = "".join(f'<th scope="col">{x}</th>' for x in head)
    body = ""
    for key, *values in rows:
        body += (
            f'<tr><th scope="row">{key}</th>'
            + "".join(f"<td>{value}</td>" for value in values)
            + "</tr>"
        )
    return f"<table><caption>{title}</caption><thead><tr>{top}</tr></thead><tbody>{body}</tbody></table>"


def chart(site, summary):
    total = summary["targets"]
    count = summary["people"]
    gap = summary["point"]["adaptive"]
    rows = ""
    for key in ("hold", "trend", "adaptive", "neural"):
        value = summary["metrics"][key]["mae"]
        rows += f"""<div class="rank rank-{key}"><span>{METHODS[key]}</span>
        <div class="track" aria-hidden="true"><i style="width:{value * 10:.4f}%"></i></div>
        <b>{value:.2f}</b></div>"""
    a, b = gap["interval"]
    tone = "res-teal" if b < 0 else "res-amber"
    return f"""<figure class="chart"><figcaption class="site">{NAMES[site]}
      <small>{p(f"{count}명 · {total:,}회", f"{count} people · {total:,} forecasts")}</small></figcaption>
      {rows}
      <div class="primary"><b class="{tone}">Δ {sign(gap["delta"])} mg/dL</b>
      <small>95% [{sign(a)}, {sign(b)}] · {p("오차 감소", "Lower error")} {gap["lower"]}/{count}</small></div>
      </figure>"""


def sensitivity(sites):
    css = ""
    inputs = ""
    picks = ""
    views = ""
    for name, label in MODES.items():
        check = " checked" if name == "all" else ""
        inputs += f'<input type="radio" name="subset" id="s-{name}"{check}>'
        picks += f'<label for="s-{name}">{label}</label>'
        css += f"""
#s-{name}:checked~.picker label[for=s-{name}]{{background:var(--teal);color:white}}
#s-{name}:focus-visible~.picker label[for=s-{name}]{{outline:3px solid var(--orange);outline-offset:2px}}
@media screen{{#s-{name}:checked~.v-{name}{{display:grid}}}}
"""
        panels = "".join(chart(key, row[name]) for key, row in sites.items())
        views += f'<div class="forests series v-{name}">{panels}</div>'
    css += "@media print{.data .series.v-all{display:grid}.data .series:not(.v-all){display:none}}"
    return (
        css,
        f"""{inputs}<div class="picker"><b>{p("비교할 기록", "Use readings")}</b>{picks}</div>{views}""",
    )


def coverage(site, d, when):
    keys = [
        ("all", p("전체", "All")),
        ("quiet", "≤5"),
        ("middle", "5 &lt; |Δ| &lt; 15"),
        ("rapid", "≥15"),
    ]
    rows = ""
    for k, name in keys:
        item = d["all"] if k == "all" else d[when][k]
        n = item["targets"]
        rows += f'<div class="bands"><h3>{name}<small>{n:,}</small></h3>'
        for x, label, color in [
            ("neural", p("전날 폭", "Earlier day"), "#749199"),
            (
                "conditional",
                p("가변 폭", "Variable"),
                "#08776b" if when == "recent" else "#b25222",
            ),
        ]:
            value = 100 * item["metrics"][x]["coverage"]
            rows += f"""<div class="cover"><span>{label}</span><div class="track" aria-hidden="true"><i style="width:{value:.3f}%;--site:{color}"></i></div><b>{value:.1f}%</b></div>"""
        rows += "</div>"
    return f'<figure class="chart"><figcaption class="site">{NAMES[site]}</figcaption>{rows}</figure>'


def bands(sites):
    rows = []
    for site, d in sites.items():
        a = d["all"]["metrics"]
        for key, label in [
            ("neural", p("전날", "Earlier")),
            ("conditional", p("가변", "Variable")),
        ]:
            x = a[key]
            rows.append(
                [
                    NAMES[site] + " · " + label,
                    f"{100 * x['coverage']:.2f}%",
                    f"{x['width']:.2f}",
                    f"{x['score']:.2f}",
                ]
            )
    return table(
        p(
            "같은 신경망 예측값, 두 가지 오차 범위",
            "Two intervals around the same neural forecast",
        ),
        [
            p("지역 · 폭", "Site · radius"),
            p("포함률", "Coverage"),
            p("평균 폭", "Width"),
            p("구간 점수", "Score"),
        ],
        rows,
    )


def paired(sites):
    """A common mg/dL axis within each pair of site estimates."""
    rows = []
    for key in ("adaptive", "hold", "trend", "linear"):
        cells = [METHODS[key]]
        for site in sites.values():
            q = site["all"]["point"][key]
            a, b = q["interval"]
            cells.append(f"{sign(q['delta'])} [{sign(a)}, {sign(b)}]")
        rows.append(cells)
    return table(
        p(
            "신경망과 각 비교 방법의 평균 절대오차 차이 · mg/dL",
            "Neural minus comparator MAE · mg/dL",
        ),
        [p("비교 기준", "Reference"), *NAMES.values()],
        rows,
    )


def rapid(sites):
    panels = ""
    for name, row in sites.items():
        bars = ""
        for when, group in [
            ("recent", p("직전", "Before")),
            ("future", p("이후", "After")),
        ]:
            target = row[when]["rapid"]
            pct = target["metrics"]["conditional"]["coverage"] * 100
            tint = "#08776b" if when == "recent" else "#b25222"
            bars += f'<div class="cover"><span>{group}</span><div class="track" aria-hidden="true"><i style="width:{pct:.4f}%;--site:{tint}"></i></div><b>{pct:.2f}%</b></div>'
        panels += f'<figure class="chart"><figcaption class="site">{NAMES[name]}</figcaption>{bars}</figure>'
    return f'<h3>{p("15 mg/dL 이상 급변한 구간의 가변 폭 포함률 · 점선은 90%", "Variable coverage during changes of at least 15 mg/dL · dashed line at 90%")}</h3><div class="forests">{panels}</div>'


def second(sites):
    css = ""
    inputs = ""
    labels = ""
    output = ""
    for when, title in [
        ("recent", p("예측 직전 15분", "Previous 15 min")),
        ("future", p("예측 이후 15분", "Following 15 min")),
    ]:
        check = " checked" if when == "recent" else ""
        inputs += f'<input type="radio" name="clock" id="{when}"{check}>'
        labels += f'<label for="{when}">{title}</label>'
        items = "".join(coverage(k, d, when) for k, d in sites.items())
        output += f'<div class="forests series c-{when}">{items}</div>'
        css += f"""
#{when}:checked~.picker label[for={when}]{{color:white;background:var(--teal)}}
#{when}:focus-visible~.picker label[for={when}]{{outline:3px solid var(--orange);outline-offset:2px}}
@media screen{{#{when}:checked~.c-{when}{{display:grid}}}}
"""
    rows = []
    for clock, tag in [("recent", p("직전", "Prior")), ("future", p("이후", "Next"))]:
        for level, name in [
            ("quiet", "≤5"),
            ("middle", "5 &lt; |Δ| &lt; 15"),
            ("rapid", "≥15"),
        ]:
            x = [site[clock][level]["metrics"] for site in sites.values()]
            rows.append(
                [
                    tag + " · " + name,
                    *[
                        f"{row['neural']['coverage'] * 100:.1f}% → {row['conditional']['coverage'] * 100:.1f}%"
                        for row in x
                    ],
                ]
            )
    printed = table(
        p("포함률 · 전날 폭 → 가변 폭", "Coverage · earlier day → variable"),
        [p("변화량", "Change"), *NAMES.values()],
        rows,
    )
    return (
        css,
        f"""<article class="data" id="coverage">
<h2>{
            p(
                "급변하기 전과 후, 어떤 정보가 있었나?",
                "What was known when the reading changed quickly?",
            )
        }</h2>
<p>{
            p(
                "두 구간의 중심은 같은 신경망 예측값입니다. 기준 폭은 전날 기록의 변동에 비례합니다. 가변 폭은 직전 변화에도 반응합니다. 보정 자료에서 목표 포함률은 90%였습니다.",
                "The two intervals share the same neural forecast. The reference width scales with variability on the earlier day. The variable width also responds to the recent trajectory. The calibration target was 90%.",
            )
        }</p>
<div class="clock"><div>{
            p("이미 관측한 변화", "Change already observed")
        }</div><b class="zero">{p("예측", "Forecast")}</b><div>{
            p("나중에 확인한 변화", "Change learned later")
        }</div></div>
<div class="screen">{inputs}<div class="picker"><b>{
            p("변화량 기준 시점", "Group by change")
        }</b>{labels}</div>{output}
<p class="guide">{
            p(
                "각 행은 15분 동안 변한 절댓값(mg/dL)과 비교 횟수입니다. 점선은 90%입니다. 하위 집단별로 한 사람당 10회 이상, 최소 5명을 요구했습니다. 각 구간에 23명과 57명이 모두 포함됐습니다.",
                "Rows show absolute change over 15 min (mg/dL) and the number of comparisons. Dashed lines mark 90%. Each subgroup required at least 10 observations per person and 5 people. All 23 and 57 people contributed to every subgroup.",
            )
        }</p></div>
<div class="print">{printed}{rapid(sites)}</div>
<div class="context">
<section><h3>{p("이미 급격히 변한 경우", "When the last change was large")}</h3>
<p>{
            p(
                "스탠퍼드에서 직전 변화가 15 mg/dL 이상인 6,650회 동안 평균 폭은 23.10에서 39.21 mg/dL로 넓어졌습니다. 포함률은 70.77%에서 90.02%로 올랐습니다. 당시 관측한 변화로 그룹을 나눌 수 있습니다.",
                "At Stanford in 6,650 forecasts after a change of at least 15 mg/dL, mean width rose from 23.10 to 39.21 mg/dL and coverage from 70.77% to 90.02%. The preceding change is known at issue.",
            )
        }</p></section>
<section><h3>{p("그 뒤 급격히 변한 경우", "When the next change was large")}</h3>
<p>{
            p(
                "이후 15분에 같은 기준만큼 변한 6,652회에서는 25.57%와 43.97%였습니다. 이 그룹은 결과를 보고 나서만 알 수 있습니다. 두 집합은 일부 겹칠 수 있습니다.",
                "For 6,652 forecasts followed by a change of that size, the two rates were 25.57% and 43.97%. This group requires the outcome. The two sets of forecasts may overlap.",
            )
        }</p></section>
</div>
{bands(sites)}
<p class="guide">{
            p(
                "구간 점수는 전체 폭에 구간을 벗어난 거리의 20배를 더합니다. 폭과 점수는 mg/dL입니다. 가변 폭의 평균 점수가 마드리드에서 3.86, 스탠퍼드에서 2.89 낮았습니다. 마드리드에서는 23명 모두 포함률이 낮아졌습니다.",
                "Interval score equals full width plus 20 times distance outside the interval. Width and score are in mg/dL. The variable radius lowered mean score by 3.86 in Madrid and 2.89 at Stanford. Coverage fell for all 23 people in Madrid.",
            )
        }</p>
<p><b>{
            p(
                "점수는 좋아져도 포함률을 놓칠 수 있습니다.",
                "A better score can coexist with insufficient coverage.",
            )
        }</b>
{
            p(
                "마드리드의 가변 폭은 86.13%만 포함해 적용 기준 88%를 넘지 못했습니다. 개별 사람이나 전체 궤적에 대한 보장은 없습니다.",
                "The variable interval covered only 86.13% in Madrid, below the 88% adoption threshold. There is no guarantee for a person or a complete path.",
            )
        }</p>
</article>""",
    )


def methods(x):
    sites = x["sites"]
    header = [p("모형", "Method"), *NAMES.values()]
    errors = [
        [name, *[f"{r['all']['metrics'][m]['mae']:.3f}" for r in sites.values()]]
        for m, name in METHODS.items()
    ]
    estimates = table(
        p("평균 절대오차 · mg/dL", "Mean absolute error · mg/dL"), header, errors
    )
    rows = []
    for subset, name in MODES.items():
        rows.append(
            [
                name,
                *[
                    sign(r[subset]["point"]["adaptive"]["delta"])
                    for r in sites.values()
                ],
            ]
        )
    diffs = table(
        p("신경망 − 개인별 선형 · mg/dL", "Neural − local linear · mg/dL"),
        [p("선택", "Subset"), *NAMES.values()],
        rows,
    )

    def ref(sha, path, label):
        return f'<a href="{REPO}/blob/{sha}/tools/evidence/{path}">{label}</a>'

    sources = []
    for key, doi in [
        ("Šaclová et al. · BUT CGM", "10.13026/hv8f-3w60"),
        ("Zhu · Shanghai T2DM", "10.6084/m9.figshare.20444397.v3"),
        ("Hidalgo et al. · HUPA-UCM", "10.17632/3hbcscwz44.1"),
        ("Hall et al. · Stanford S1", "10.1371/journal.pbio.2005143.s010"),
    ]:
        sources.append(f'<a href="https://doi.org/{doi}">{key}</a>')
    return f"""<article id="method" class="methods data">
<h2>{
        p(
            "무엇을 학습했고 어떻게 시험했나?",
            "How were the forecasts trained and tested?",
        )
    }</h2>
<div class="context">
<section><h3>{p("학습과 범위 보정", "Training and calibration")}</h3>
<p>{
        p(
            "브르노 46명과 상하이 78명의 201,241개 시점으로 학습했습니다. 겹치지 않는 12명과 20명의 49,286개 시점으로 범위의 배율을 정했습니다. 두 지역에 같은 가중치를 주고 각 지역 안에서 사람별로 같은 가중치를 부여했습니다.",
            "Training used 201,241 issues from 46 people in Brno and 78 in Shanghai. Disjoint groups of 12 and 20 people supplied 49,286 calibration issues for radius multipliers. Weight sites equally, then people within site equally.",
        )
    }</p>
<p>{
        p(
            "전날의 연속된 값 네 개씩을 사용해 직전 변화의 절반을 기준으로 선형 계수 세 개를 보정합니다. 신경망은 최근 변화, 농도, 전날 계수와 변동성을 포함한 12개 입력을 받아 보정량을 더합니다. 다른 신경망은 절대오차의 90백분위수를 추정합니다.",
            "A local ridge fit uses earlier four-point sequences, with three coefficients centred on half trend. A neural residual uses 12 inputs, including changes, level, local slopes and variability. Another network estimates the 90th percentile of absolute error.",
        )
    }</p>
</section>
<section><h3>{p("누락과 시각", "Missingness and timing")}</h3>
<p>{
        p(
            "같은 시각의 반복값은 중앙값 하나로 합쳤습니다. 25시간 전부터 15분마다 7분 이내의 가장 가까운 값을 고릅니다. 앞의 95칸 중 76칸과 완전한 네 칸 묶음 32개가 있어야 합니다. 마지막 6개는 연속이며 간격이 13~17분입니다.",
            "Use timestamp medians and the nearest reading within seven minutes of each quarter hour over 25 h. Require 76 of the first 95 slots, 32 complete four-point sequences and six recent readings with 13–17 min gaps.",
        )
    }</p>
<p>{
        p(
            "15분 뒤 허용 오차 1분 안에 측정값이 없으면 채점에서 제외했습니다. 마드리드 149,130회 중 2,309회, 스탠퍼드 74,792회 중 1,353회가 해당했습니다. 미래 값은 예측 시점의 선택이나 입력에 쓰지 않았습니다.",
            "Leave issues unscored if there is no target within one minute of +15. This affected 2,309 of 149,130 issues in Madrid and 1,353 of 74,792 at Stanford. Future values cannot change eligibility or features.",
        )
    }</p>
</section></div>
<div class="table-pair"><section>{estimates}</section><section>{diffs}
<p class="guide">{
        p(
            "입력 고정은 계수와 변화 척도를 기준값으로 바꾼 경우입니다. 중복을 제외하면 마드리드 22명이 남았습니다. 어느 한 명씩 제외해도 주 분석의 차이는 마드리드 −0.654~−0.608, 스탠퍼드 +0.012~+0.029였습니다.",
            "The fixed-input check substitutes reference coefficients and scale. Excluding repeats leaves 22 people in Madrid. Omitting one person at a time gave primary differences from −0.654 to −0.608 and +0.012 to +0.029.",
        )
    }</p></section></div>
<h3>{p("해석의 범위", "Limits of interpretation")}</h3>
<p>{
        p(
            "동일인을 단위로 비교했습니다. 95% 구간은 해당 모형을 고정해 1만 번 재표집한 결과로, 학습·연구 선택의 불확실성을 포함하지 않습니다. 각 지역은 기기, 기록 간격, 참여자, 자료 처리가 함께 달라 차이의 원인을 가릴 수 없습니다.",
            "The 95% intervals use 10,000 paired resamples of participants conditional on the fitted parameters. They omit training and study-selection uncertainty. Devices, people, recording density and prior processing differ together.",
        )
    }</p>
<p>{
        p(
            "여러 자료를 이전 연구에서도 분석했습니다. 새로운 비교의 계획과 평가 코드는 외부 채점 전에 각각 고정했습니다. 정식 사전등록이나 새로운 임상시험은 아닙니다. 이 결과로 식사·운동 효과, 치료, 혈액 또는 소변의 당 농도를 판단할 수 없습니다.",
            "Earlier studies used these sources. We froze this plan and the evaluation code before external scoring. This retrospective study has no formal registration. It cannot establish action effects, guide treatment or validate blood or urine glucose.",
        )
    }</p>
<div class="provenance"><b>{p("재현 파일과 출처", "Reproduction and credits")}</b>
<p>{ref(v.m.PLAN, "SENSOR_TREND_PLAN.md", p("비교 계획", "Plan"))} · {
        ref(v.LOCK, "SENSOR_TREND_LOCK.md", p("학습 고정", "Fit freeze"))
    } · {ref(RESULT, "SENSOR_TREND.md", p("분석과 점검", "Analysis"))} · {
        ref(RESULT, "sensor_trend_transfer.json", p("전체 수치", "Full results"))
    }</p>
<p>{
        " · ".join(sources)
    } · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. {
        p(
            "공개 기록을 정렬해 모형과 집계값을 계산했습니다.",
            "We aligned source records and derived fits and aggregate summaries.",
        )
    }</p>
<a href="{WEB}research/sensor-trend.html">{
        WEB
    }research/sensor-trend.html</a></div></article>"""


def render():
    v.transfer.load()
    result = v.read_frozen(v.m.EXT, v.RESULT)
    if result["decisions"]["point"] or result["decisions"]["band"]:
        raise ValueError("Revisit adoption criteria")
    sites = result["sites"]
    first_style, first = sensitivity(sites)
    next_style, middle = second(sites)
    return f"""<!doctype html>
<html lang="ko">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>15분 뒤 센서값 · Forecasting the next glucose reading · Human World Model</title>
<style>{CSS}{STYLE}{first_style}{next_style}</style></head>
<body>
<input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main><header>
<div class="kicker">61 &nbsp; / &nbsp; {
        p(
            "후향적 연구 초안 · 연속혈당측정기",
            "RETROSPECTIVE STUDY · CONTINUOUS GLUCOSE MONITORS",
        )
    }</div>
<h1>{
        p(
            "15분 뒤 센서값을 신경망이 더 잘 맞힐까?",
            "Does a neural network improve a 15-minute sensor forecast?",
        )
    }</h1>
<p>{
        p(
            "개인의 이전 기록으로 맞춘 선형 예측에 신경망을 더했습니다. 평균 절대오차가 마드리드에서는 23명 모두 줄었지만 스탠퍼드에서는 57명 중 24명만 줄었습니다.",
            "We added a neural correction to a linear forecast fitted to each person’s earlier readings. Mean absolute error fell for all 23 people in Madrid and for only 24 of 57 at Stanford.",
        )
    }</p>
<div class="note">{
        p(
            "두 외부 집단에서 220,260회 비교했습니다. 같은 사람의 기록이 반복됩니다. 목표는 기기에 저장된 다음 측정값입니다. 혈액이나 소변 속 농도와 다를 수 있습니다.",
            "The 220,260 comparisons include repeated readings in two external cohorts. The target is the next stored monitor reading. Blood and urine concentrations can differ.",
        )
    }</div>
<div class="links"><a href="../{SITE}">{
        p("3D에서 직접 예측하기", "Try a 3D forecast")
    } ↗</a>
<a href="#coverage">{p("급변과 오차 범위", "Rapid changes and intervals")} ↓</a>
<a href="#method">{p("방법과 출처", "Methods and sources")} ↓</a>
<a href="./cgm-resolution.html">{p("5분 기록 연구", "Five-minute inputs")} →</a></div>
</header>
<div class="data">{first}</div>
<p class="guide">{
        p(
            "막대는 사람별 평균 절대오차를 같은 비중으로 평균한 값입니다. 짧을수록 좋습니다. Δ는 신경망에서 개인별 선형의 오차를 뺀 값입니다. 괄호는 사람 단위로 재표집한 95% 구간입니다.",
            "Bars show equally weighted averages of person-level mean absolute error in mg/dL. Shorter is better. Δ is neural minus local linear error, with paired 95% participant bootstrap intervals.",
        )
    }</p>
<div class="context"><section><h3>{
        p("비교 대상이 중요한 이유", "The baseline matters")
    }</h3>
<p>{
        p(
            "전체 기록에서 최신 값을 그대로 쓰거나 직전 변화의 절반만 연장하는 방법과 비교하면 두 집단 모두 신경망의 오차가 작았습니다. 개인별 선형 방법은 전날의 변화 패턴까지 반영합니다.",
            "The network beat holding the last value and carrying forward half of the most recent change in both cohorts. The local linear comparator also learns from changes on the earlier day.",
        )
    }</p></section>
<section><h3>{p("기본 예측을 유지한 이유", "Why we retained the default")}</h3>
<p>{
        p(
            "두 집단 모두에서 오차 차이의 95% 구간 상한이 0보다 작아야 한다고 미리 정했습니다. 스탠퍼드에서는 개인별 선형 대비 차이의 구간에 0이 포함됩니다. 작은 개선이나 악화가 모두 가능합니다.",
            "Adoption required the upper 95% endpoint for the error difference to be below zero at both sites. The interval against the local linear forecast at Stanford included zero, allowing a small gain or loss.",
        )
    }</p></section></div>
<div class="print primary-checks">{paired(sites)}</div>
<p class="guide print"><a href="{WEB}{SITE}">{
        p("3D 실험", "Open the 3D experiment")
    }</a> · <a href="{WEB}research/sensor-trend.html">{
        p("비교 조건 바꿔 보기", "Explore the subsets")
    }</a></p>
{middle}
{methods(result)}
</main><footer><a href="./index.html">← {
        p("연구 노트", "Research index")
    }</a><a href="../{SITE}">Human World Model · 3D ↗</a></footer>
</body></html>
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    output = render()
    if parser.parse_args().write:
        PAGE.write_text(output, encoding="utf-8")
    elif output != PAGE.read_text(encoding="utf-8"):
        raise SystemExit(f"Stale report: {PAGE}")
    print(f"Verified {PAGE.name}")
