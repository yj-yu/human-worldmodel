"""Build a bilingual, script-free paper from verified aggregate reports."""

from __future__ import annotations

import argparse

if __package__:
    from . import meal_sensor_assets as assets
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    import meal_sensor_assets as assets
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p

ROOT = assets.m.ROOT
PAGE = ROOT / "docs/research/meal-update.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
SITE = "../?lang=auto#world/calibration/meals"
TITLE = p(
    "식후 30분을 보면 두 시간 뒤 혈당을 더 잘 예측할까?",
    "Can the first half hour predict a two-hour glucose response?",
)
SITES = (p("바스", "Bath"), p("스탠퍼드", "Stanford"), p("듀크", "Duke"))
METHODS = {
    "decay": p("감쇠", "Decay"),
    "residual_prior": p("관측 전", "Prior"),
    "residual_both": p("전신 + 학습", "Body + fit"),
    "signals_both": p("센서 학습", "Sensor fit"),
}
VIEWS = [
    ("average", p("두 시점 평균", "Average")),
    ("hour", p("60분", "60 min")),
    ("later", p("120분", "120 min")),
]
THEME = """
main{font-variant-numeric:tabular-nums}
header{max-width:1120px}
header p,.note{max-width:970px}
.picker label{display:inline-block}
#average:checked~.picker [for=average],#hour:checked~.picker [for=hour],#later:checked~.picker [for=later]{background:var(--teal);color:white}
#average:focus-visible~.picker [for=average],#hour:focus-visible~.picker [for=hour],#later:focus-visible~.picker [for=later]{outline:3px solid var(--orange);outline-offset:3px}
.panel{display:none}
#average:checked~.average,#hour:checked~.hour,#later:checked~.later{display:block}
.panel h2{margin-top:1em}
.panel .guide{margin-top:0}
h1{font-size:clamp(2rem,4.2vw,3.2rem)}
figcaption{font-size:1.16rem}
figure{--first:92px;--last:148px}
figure .site{padding:5px 0}
.panel .legend{margin:12px 0}
.spread .plot{background:linear-gradient(to right,#f4f6ef 0 90%,#ecf3ee 90% 100%);height:32px;margin:17px 0;position:relative}
.spread .plot:before{content:"";position:absolute;left:90%;border-left:2px dashed var(--teal);height:100%;z-index:1}
.spread .plot i{border:0;height:15px;background:var(--tone)}
.spread .axis span:nth-child(2){left:90%;white-space:nowrap}
.print-times{display:none}
.spread .axis span:last-child{margin-left:auto}
.spread .axis{min-height:1.45em}
.spread .value{font-size:.96rem}
.spread .value b{font-size:1.1rem}
table{font-size:.94rem}
th,td{padding:10px 15px}
th[scope=row]{font-weight:580}
td.fit{color:var(--teal);font-weight:bold}
.take{display:flex;align-items:flex-start;gap:10px;background:#e4ede7;border-left:4px solid var(--teal);padding:12px 16px;margin-top:20px}
.take p{margin:0}
article h2{margin:.82em 0 .5em}
article .refs{padding-left:1.25em}
article .text{margin:8px 0 20px}
article section{min-width:0}
article .headline{font-size:1.1em;color:var(--teal);font-weight:bold}
@media(max-width:1180px){
 figure{--first:80px;--last:130px}
 .estimate{font-size:.9rem}
 .value small{font-size:.7rem}
 th,td{padding:9px 12px}
}
@media(max-width:620px){
 .picker label{padding:7px 8px}
 .picker{gap:3px}
 figure{--first:0;--last:0}
 figure .site{padding:0}
 .spread .plot{height:23px;margin:7px 0}
 .estimate{align-items:center}
 table{font-size:clamp(.69rem,3vw,.92rem)}
 th,td{padding:8px 3px}
 thead th{white-space:normal;overflow-wrap:normal}
 .take{padding:11px}
}
@media(max-width:360px){
 .picker label{font-size:.78rem;padding:6px}
 table{font-size:10.5px}
 th,td{padding:7px 2px}
}
@media print{
 .hour,.later{display:none!important}
 .average{display:block!important}
 .average::before{content:"60 + 120 min · MAE";font-size:9pt;font-weight:bold;color:var(--teal)}
 h1{font-size:24pt}
 h2{font-size:15pt}
 header p{font-size:11pt}
 .panel .legend{margin:7px auto}
 figcaption{font-size:11pt}
 figure{--first:52px;--last:90px}
 .estimate{font-size:8.8pt}
 .value small{font-size:7pt}
 .plot{height:46px}
 .spread .plot{height:22px;margin:12px 0}
 .spread .plot i:after{border-top:6px solid var(--tone);top:4px}
 .spread .plot:before{left:90%;border-color:var(--teal)}
 table{font-size:9.5pt}
 th,td{padding:6px}
 .text p{font-size:10pt}
 article .text{gap:16px;margin:4px 0}
 .take{margin:14px 0;padding:9px}
 .print-times{display:block}
 .print-times h2{margin:12px 0 4px;font-size:13pt}
 .print-times table{font-size:9pt}
 .print-times td,.print-times th{padding:5px}
 .note,.guide,.secondary{font-size:9pt}
 .refs{font-size:9pt}
 a{color:var(--teal)}
}
"""


def signed(value):
    return f"{value:+.2f}".replace("-", "−")


def site_label(name, stats):
    n, count = stats["people"], stats["visits"]
    size = p(f"{n}명 · {count}끼", f"{n} · {count} meals")
    return f'<div class="site"><b>{name}</b><small>{size}</small></div>'


def table(heads, rows, index=-1):
    names = "".join(f'<th scope="col">{s}</th>' for s in heads)
    data = []
    for row in rows:
        values = "".join(
            f'<td class="fit">{v}</td>' if j == index else f"<td>{v}</td>"
            for j, v in enumerate(row[1:])
        )
        data.append(f'<tr><th scope="row">{row[0]}</th>{values}</tr>')
    return (
        f"<table><thead><tr>{names}</tr></thead><tbody>{''.join(data)}</tbody></table>"
    )


def panel(groups, idx, key):
    points, counts, rows = [], [], []
    limit = 13
    for name, group in zip(SITES, groups, strict=True):
        entry = (
            group["contrasts"]["residual_both_vs_decay"]
            if idx == 0
            else group["primary_by_time"][idx - 1]
        )
        delta = entry["delta"]
        lo, hi = entry["interval"]
        tone = "gain" if delta < 0 else "loss"
        if not -limit < lo <= delta <= hi < limit:
            raise ValueError("Update plot scale")
        label = site_label(name, group)
        scale = 50 / limit
        points.append(f"""
<div class="estimate {tone}">{label}
<div class="plot" aria-hidden="true"><i style="left:{50 + lo * scale:.4f}%;width:{(hi - lo) * scale:.4f}%"></i><b style="left:{50 + delta * scale:.4f}%"></b></div>
<div class="value"><b>{signed(delta)}</b><small>[{signed(lo)}, {signed(hi)}]</small></div></div>""")
        main = group["methods"]["residual_both"]
        cov = 100 * (main["coverage"] if not idx else main["coverage_by_time"][idx - 1])
        width = sum(main["width"]) / 2 if not idx else main["width"][idx - 1]
        tone = "loss" if cov < 90 else "gain"
        counts.append(f"""
<div class="estimate {tone}">{label}
<div class="plot" aria-hidden="true"><i style="left:0;width:{cov:.4f}%"></i></div>
<div class="value"><b>{cov:.1f}%</b><small>{p("평균 폭", "Mean width")} {width:.1f}</small></div></div>""")
        row = [name]
        for method in METHODS:
            measure = group["methods"][method]
            value = measure["mae"] if idx == 0 else measure["times"][idx - 1]
            row.append(f"{value:.2f}")
        rows.append(row)
    return f"""<section class="panel {key}">
<div class="forests">
<figure>
<figcaption><span class="tag">01</span>{p("학습으로 오차가 줄었나?", "Did the fit reduce error?")}</figcaption>
<p class="secondary">{p("전신 + 학습에서 감쇠 보정의 오차를 뺀 값과 95% 신뢰구간입니다.", "Mean error difference and 95% interval, body + fit minus decay.")}</p>
{"".join(points)}
<div class="axis"><span>−{limit}</span><span>0</span><span>+{limit}</span></div>
<div class="legend"><b>← {p("학습 우세", "Fit better")}</b><strong>{p("감쇠 우세", "Decay better")} →</strong></div>
</figure>
<figure class="spread">
<figcaption><span class="tag">02</span>{p("90% 구간에 얼마나 들어왔나?", "Did the 90% band cover 90%?")}</figcaption>
<p class="secondary">{p("전신 + 학습의 예측 구간에 실제 센서값의 변화가 들어온 비율입니다.", "Share of measured changes inside the body + fit prediction band.")}</p>
{"".join(counts)}
<div class="axis"><span>0%</span><span>90%</span><span></span></div>
<div class="legend"><b>{p("점선은 목표 비율 90%", "Dashed line at the 90% target")}</b></div>
</figure>
</div>
<h2>{p("첫 30분을 반영한 뒤의 평균 절대오차", "Mean absolute error after the first 30 minutes")}</h2>
<p class="guide">{p("단위는 mg/dL이며 낮을수록 좋습니다. 관측 전은 전신 + 학습에서 식후 센서값을 하나도 쓰지 않은 결과입니다.", "Lower is better. All errors and widths are in mg/dL. Prior is the same body-aware model before any post-meal reading.")}</p>
{table([p("자료", "Data"), *METHODS.values()], rows, 2)}
</section>"""


def paired(groups, pairs):
    rows = []
    for name, g in zip(
        [*SITES, p("바스 짝비교", "Bath pairs")], [*groups, pairs], strict=True
    ):
        c = g["contrasts"]["residual_both_vs_decay"]
        lo, hi = c["interval"]
        item = g["methods"]["residual_both"]
        rows.append(
            [
                name,
                f"{c['improved']} / {g['people']}",
                signed(item["bias"]),
                signed(c["delta"]),
                f"{signed(lo)} … {signed(hi)}",
            ]
        )
    head = [
        p("자료", "Data"),
        p("개선 인원", "Improved"),
        p("편향", "Bias"),
        p("오차 차이", "MAE gap"),
        "95%",
    ]
    return table(head, rows)


def horizons(groups):
    rows = []
    for name, g in zip(SITES, groups, strict=True):
        a = g["methods"]["residual_both"]
        decay = g["methods"]["decay"]

        def display(numbers):
            return " / ".join(f"{n:.2f}" for n in numbers)

        rows.append(
            [
                name,
                display(decay["times"]),
                display(a["times"]),
                " / ".join(f"{x * 100:.1f}%" for x in a["coverage_by_time"]),
            ]
        )
    lab = [
        p("자료", "Data"),
        p("감쇠 오차", "Decay MAE"),
        p("전신 + 학습 오차", "Body + fit MAE"),
        p("전신 + 학습 구간 포함률", "Body + fit coverage"),
    ]
    title = p("식후 60분 / 120분을 나눠 보면", "Breakdown at 60 / 120 minutes")
    return f'<section class="print-times"><h2>{title}</h2>{table(lab, rows)}</section>'


def methods(groups, pairs):
    return f"""<article>
<h2>{p("두 시간 뒤에 드러난 한계", "Where the forecast broke down")}</h2>
<div class="text">
<section><h3>{p("내부 검증의 함정", "A misleading internal gain")}</h3>
<p>{p("바스에서 학습한 모형은 감쇠 보정보다 오차가 작았습니다. 하지만 식후 관측값을 하나도 주지 않았을 때보다 오차가 0.22 mg/dL 컸습니다. 두 번의 관측 덕분이라고 결론 내릴 수 없습니다.", "In Bath the fitted model beat decay, yet its error was 0.22 mg/dL higher than before adding either post-meal reading. The apparent gain cannot be attributed to the two readings.")}</p>
<p>{p("짝비교 90건은 한 사람과 비교할 두 식사 조건을 모두 학습에서 제외했습니다. 양쪽의 첫 30분을 각각 관측한 뒤 결과를 뺐습니다. 먹지 않은 음식의 효과를 추정할 수는 없습니다.", "For 90 contrasts we excluded the person and both meal conditions. We subtracted forecasts after observing the first 30 minutes in both arms. This cannot identify the effect of an uneaten meal.")}</p></section>
<section><h3>{p("외부로 옮긴 뒤", "Across studies")}</h3>
<p>{p("스탠퍼드에서는 17명의 오차가 줄었지만 나머지 사람들의 오차가 더 크게 늘었습니다. 듀크에서는 14명 모두 오차가 커졌습니다. 두 집단에서 120분의 예측 구간 폭은 약 37 mg/dL로 같았지만 실제 변화가 구간에 든 비율은 70.5%와 41.2%였습니다.", "At Stanford 17 people improved, but the increases elsewhere were larger. At Duke all 14 worsened. At 120 minutes the same 37 mg/dL band covered 70.5% of changes at Stanford and 41.2% at Duke.")}</p>
<p>{p("기기, 식사, 대상자, 기록 방식이 함께 달라졌습니다. 어느 하나를 원인으로 지목할 수 없습니다. 두 외부 집단에서 모두 우세해야 기본 설정을 바꾸기로 했습니다.", "Devices, meals, people and recording practices changed together. The data cannot isolate a cause. Changing the default required better performance in both external cohorts.")}</p></section>
</div>
<h2>{p("60분과 120분을 함께 비교하면", "Paired comparison across both times")}</h2>
<p class="guide">{p("개선 인원은 감쇠 보정보다 평균 절대오차가 작은 사람 수입니다. 편향은 전신 + 학습의 예측에서 관측을 뺀 평균입니다. 단위는 mg/dL입니다.", "Improved counts people with lower mean absolute error than decay. Bias averages the body-aware forecast minus the observation. Units are mg/dL.")}</p>
{paired(groups, pairs)}
<div class="text">
<section><h3>{p("입력과 학습", "Inputs and estimation")}</h3>
<p>{p("식전 대비 연속혈당계 변화량의 15분 간격 평균과 공분산을 학습했습니다. 전신 + 학습은 모의 조직액 변화와의 차이를, 센서 학습은 센서 변화만 사용했습니다. 두 방법 모두 공분산의 대각에 25 (mg/dL)²을 더하고 처음 두 값으로 나머지를 예측했습니다.", "We learned the mean and covariance of CGM changes on a 15-minute grid. Body + fit used residuals from simulated tissue fluid. Sensor fit used changes alone. Both added 25 (mg/dL)² to the diagonal and conditioned on the first two changes.")}</p>
<p>{p("표준 인체의 조직액 평형 시간은 9.7분입니다. 감쇠 보정은 마지막 오차를 45분의 시간 상수로 줄여 반영합니다. 어느 방법도 센서값으로 전신 상태를 바꾸지 않습니다.", "The simulated tissue time constant was 9.7 minutes. Decay applied the last error with a 45-minute time constant. No reading changed the body simulation.")}</p></section>
<section><h3>{p("평가와 불확실성", "Evaluation and uncertainty")}</h3>
<p>{p("바스는 사람 한 명과 식사 조건 하나를 함께 제외하고 검증했습니다. 이후 105끼 전체로 다시 학습해 계수를 고정했습니다. 스탠퍼드에서는 176끼 중 120끼, 듀크에서는 692회 중 150회를 분석했습니다. 이후 기록이 있는 식사를 골랐으므로 실시간 사용과는 차이가 있습니다.", "In Bath we held out a person and a food together. We refitted on 105 meals and froze the model. We retained 120 of 176 Stanford breakfasts and 150 of 692 Duke onsets. Selection required later records and limits online interpretation.")}</p>
<p>{p("두 시점과 한 사람의 여러 식사를 먼저 평균한 뒤 사람별로 같은 가중치를 줬습니다. 95% 구간은 예측을 고정하고 사람 단위로 1만 번 재표집했습니다. 90% 구간은 시점별 정규분포를 가정한 모형의 출력입니다.", "We averaged over times and meals within each person, then equally over people. The 95% intervals resampled people 10,000 times with fixed predictions. The 90% prediction bands use pointwise normal assumptions.")}</p></section>
</div>
<ol class="refs">
<li><a href="https://doi.org/10.1016/j.ajcnut.2025.02.024">Hutchins et al. (2025)</a> · <a href="https://doi.org/10.17632/3m82byt9s3.1">Javier Gonzalez, Mendeley Data v1</a> · CC BY 4.0.</li>
<li><a href="https://doi.org/10.1371/journal.pbio.2005143">Hall et al. (2018)</a> · <a href="https://doi.org/10.1371/journal.pbio.2005143.s015">S6 Data</a> · <a href="https://doi.org/10.1371/journal.pbio.2005143.s009">S5 Table</a> · CC BY 4.0.</li>
<li>Contains information from Cho, Kim, Bent &amp; Dunn, <a href="https://doi.org/10.13026/aw6y-fc44">PhysioNet BIG IDEAs v1.1.3</a> · ODC Attribution 1.0.</li>
<li>{p("측정값을 변화량으로 환산하고 모형을 학습·평가했습니다.", "We derived changes, fitted models and summarized errors.")} <a href="{REPO}/blob/{assets.m.PLAN}/tools/evidence/MEAL_SENSOR_UPDATE_PLAN.md">{p("분석 계획", "Plan")}</a> · <a href="{REPO}/blob/{assets.transfer.LOCK}/tools/evidence/meal_sensor_fit.json">{p("고정 계수", "Frozen fit")}</a> · <a href="{REPO}/blob/main/tools/evidence/MEAL_SENSOR_UPDATE.md">{p("전체 결과와 재현 방법", "Results and reproduction")}</a></li>
</ol>
</article>"""


def render():
    _, dev, ext = assets.load()
    groups = (dev["meals"], ext["hall"]["all"], ext["duke"]["all"])
    options = "".join(
        f'<input id="{key}" type="radio" name="time" {"checked" if i == 0 else ""}>'
        for i, (key, _) in enumerate(VIEWS)
    )
    labels = "".join(f'<label for="{k}">{label}</label>' for k, label in VIEWS)
    panels = "".join(panel(groups, i, k) for i, (k, _) in enumerate(VIEWS))
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>식후 30분과 두 시간 뒤의 혈당 · Early CGM updates · Human Worldmodel</title>
<style>{CSS}{THEME}</style>
</head>
<body>
<input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">← HWM Research</a><label for="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>
<header>
<div class="kicker">52 &nbsp; / &nbsp; {p("연구 초안 · 세 연구의 식사 375회", "RESEARCH DRAFT · 375 MEALS IN THREE STUDIES")}</div>
<h1>{TITLE}</h1>
<p>{p("15분과 30분의 센서값을 이용해 식후 60분과 120분의 변화를 예측했습니다. 영국 바스에서 학습한 모형은 바스에서 감쇠 보정보다 오차가 작았습니다. 미국의 두 집단에서는 평균 오차가 더 컸습니다.", "We used sensor readings at 15 and 30 minutes to forecast changes at 60 and 120 minutes after a meal. A model fitted in Bath beat a simple decay rule in internal testing. Its average error was higher in both US cohorts.")}</p>
<div class="note">{p("공개 기록의 후향 분석입니다. 연속혈당계의 변화를 평가했습니다. 개인의 혈당 진단이나 투약, 식단 결정에 쓸 수 없습니다.", "Retrospective analysis of public CGM records. These estimates cannot guide diagnosis, dosing or dietary decisions.")}</div>
<div class="links"><a href="{SITE}/update">{p("3D에서 관측 시점 바꾸기", "Change the cutoff in 3D")} ↗</a><a href="./fruit.html">{p("식사 조건 비교", "Meal comparisons")} →</a></div>
</header>
{options}
<div class="picker"><b>{p("식후 언제의 예측인가요?", "Time after meal onset")}</b>{labels}</div>
{panels}
<div class="take"><p>{p("주요 비교인 스탠퍼드의 두 시점 평균에서 학습 모형의 오차가 0.82 mg/dL 더 컸습니다. 95% 신뢰구간은 −1.65에서 +3.64로, 어느 쪽이 더 나은지 확정하기 어렵습니다. 듀크에서는 4.27 mg/dL 더 컸습니다. 기본 설정은 감쇠 보정으로 유지합니다.", "In the primary Stanford comparison across both times, the fit added 0.82 mg/dL of error. The 95% interval from −1.65 to +3.64 leaves the direction uncertain. In Duke it added 4.27 mg/dL. Decay remains the default.")}</p></div>
{horizons(groups)}
{methods(groups, dev["pairs"])}
</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/update">Human Worldmodel · 3D ↗</a></footer>
</body>
</html>
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    text = render()
    if parser.parse_args().write:
        PAGE.write_text(text, encoding="utf-8")
    elif not PAGE.exists() or text != PAGE.read_text(encoding="utf-8"):
        raise SystemExit("Regenerate meal-update.html with --write")


if __name__ == "__main__":
    main()
