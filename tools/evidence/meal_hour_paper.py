"""Generate a bilingual, script-free note from the locked Brno comparisons."""

from __future__ import annotations

import argparse
from math import ceil

if __package__:
    from . import meal_hour_assets as assets
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    import meal_hour_assets as assets
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p

PAGE = assets.transfer.data.sim.ROOT / "docs/research/meal-hour.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
SITE = "../?lang=auto#world/calibration/meals/hour"
TITLE = p(
    "식후 한 시간까지 기다리면 두 시간째 예측이 나아질까?",
    "Does waiting an hour improve a two-hour glucose forecast?",
)
NAMES = [
    p("브르노", "Brno"),
    p("듀크", "Duke"),
    p("스탠퍼드", "Stanford"),
    p("바스", "Bath"),
]
QUESTIONS = {
    "wait": (
        p("관측 시간", "Time"),
        "residual_60",
        "residual_30",
        p("60분까지", "To 60 min"),
        p("30분까지", "To 30 min"),
        p(
            "같은 120분을 예측합니다. 60분까지 기다리면 관측값 하나가 더 생기고 예측할 시간은 90분에서 60분으로 줄어듭니다.",
            "Both forecasts target minute 120. Waiting gives us another reading and reduces the lead time from 90 to 60 minutes.",
        ),
    ),
    "learn": (
        p("학습 효과", "Learning"),
        "residual_60",
        "decay_60",
        p("전신 + 학습", "Body + fit"),
        p("감쇠 보정", "Decay"),
        p(
            "두 방법 모두 60분까지 관측합니다. 감쇠 보정은 마지막 오차를 시간에 따라 줄입니다. 학습 모형은 여기서 남는 오차를 추정합니다.",
            "Both methods observe the first hour. Decay lets the last observed error fade. The fitted model estimates the error left after that correction.",
        ),
    ),
    "body": (
        p("전신 모의", "Simulation"),
        "residual_60",
        "signals_60",
        p("전신 + 학습", "Body + fit"),
        p("센서 학습", "Sensor fit"),
        p(
            "두 모형 모두 같은 60분 기록으로 학습했습니다. 센서 모형에서는 식사와 가상 인체로 만든 조직액 변화를 0으로 놓았습니다.",
            "Both fits use the same first-hour readings. The sensor fit sets every term from the simulated meal response to zero.",
        ),
    ),
    "source": (
        p("이전 모형", "Prior model"),
        "residual_30",
        "bath_30",
        p("브르노", "Brno"),
        p("바스", "Bath"),
        p(
            "30분까지 관측한 두 모형입니다. 학습 자료와 학습 방법이 함께 바뀌었습니다. 이전 모형의 학습 자료인 바스는 비교에서 뺐습니다.",
            "Both forecasts use 30 minutes of readings. The training data and the model changed together. We omit Bath, where the older method was trained.",
        ),
    ),
}

THEME = """
header{max-width:1050px}
header p{max-width:953px}
.picker{padding-bottom:0;gap:6px 9px}
#wait:checked~.picker [for=wait],#learn:checked~.picker [for=learn],#body:checked~.picker [for=body],#source:checked~.picker [for=source]{background:var(--teal);color:white}
#wait:focus-visible~.picker [for=wait],#learn:focus-visible~.picker [for=learn],#body:focus-visible~.picker [for=body],#source:focus-visible~.picker [for=source]{outline:3px solid var(--orange);outline-offset:4px}
#wait:checked~.wait,#learn:checked~.learn,#body:checked~.body,#source:checked~.source{display:block}
.panel-note{color:var(--dim);font-size:.96rem;margin:.83em 0 1.15em}
.forests{grid-template-columns:minmax(0,1.28fr) minmax(0,1fr)}
.forests figure{padding:20px;--first:106px;--last:155px}
.site small{font-size:.72rem}
.value small{font-size:.8rem}
.mae,.uncertainty{font-size:.97rem}
.mae th,.mae td{padding:12px 5px}
.mae td:nth-child(2){color:var(--teal);font-weight:bold}
thead th{white-space:normal}
.uncertainty th,.uncertainty td{padding:10px}
.take{background:#e4eee6;padding:12px 23px;margin-top:20px;border-left:4px solid var(--teal)}
article{margin:2.1em 0 0}
article h2{margin-top:1.1em}
.refs{line-height:1.55;padding-left:1.5em}
.refs li{margin:.27em 0}
.static{display:none}
.legend b,.legend strong{white-space:normal}
.legend strong{text-align:right}
.legend b{text-align:left}
.legend>span{text-align:center}
@media(max-width:1030px){.forests{grid-template-columns:1fr}.mae th,.mae td{padding:10px}.uncertainty th,.uncertainty td{padding:9px 6px}}
@media(max-width:620px){
 .forests figure{--first:0;--last:0;padding:14px}
 .picker label{font-size:14px;padding:6px 8px}
 .picker{gap:4px}
 .value small{font-size:11.5px}
 .mae{font-size:clamp(12px,3.6vw,15px)}
 .uncertainty{font-size:clamp(11px,3.3vw,15px)}
 .mae th,.mae td,.uncertainty th,.uncertainty td{padding:8px 2px}
 .take{padding:8px 15px}
 .site small{font-size:11px}
}
@media(max-width:359px){
 .mae,.uncertainty{font-size:10.8px}
 .forests figure{padding:12px 8px}
 .estimate{font-size:13px}
 .value small{font-size:10px}
 .picker label{font-size:12.5px}
}
@media print{
 .result.result{display:none!important}
 .result.wait,.static{display:block!important}
 .static h2{margin-top:1.05em}
 .static table{font-size:9pt}
 .static :is(td,th){padding:7px 4px}
 header{padding-bottom:5px}
 h1{font-size:22pt}
 header p{font-size:11pt}
 .forests{grid-template-columns:1.25fr 1fr;gap:9px;margin:8px 0}
 .forests figure{--first:62px;--last:97px;padding:10px}
 .estimate{font-size:9.6pt}
 .value small,.site small{font-size:7pt}
 .plot{height:9.6mm}
 .panel-note,.secondary,.note,.guide{font-size:9pt}
 .mae,.uncertainty{font-size:9.25pt}
 .mae th,.mae td{padding:8px 3px}
 .uncertainty th,.uncertainty td{padding:7px}
 .take{padding:6px 10px;margin-top:12px}
 .take p{margin:4px 0}
 article h2{margin-top:.9em}
 article{margin-top:0}
 article .refs{font-size:8.6pt}
 .text{gap:0 15px}
 .text h3{margin:4px 0}
 .text p{margin:4px 0;font-size:10pt}
}
"""


def signed(x):
    return f"{x:+.2f}".replace("-", "−")


def table(head, rows, style="mae"):
    top = "".join(f'<th scope="col">{h}</th>' for h in head)
    body = "".join(
        f'<tr><th scope="row">{row[0]}</th>'
        + "".join(f"<td>{v}</td>" for v in row[1:])
        + "</tr>"
        for row in rows
    )
    return f'<table class="{style}"><thead><tr>{top}</tr></thead><tbody>{body}</tbody></table>'


def panel(key, groups):
    _, left, right, a, b, note = QUESTIONS[key]
    name = left + "_vs_" + right
    summaries = [
        (k, g, g["paired"][name]["mae"]) for k, g in groups if name in g["paired"]
    ]
    extent = ceil(max(abs(e) for _, _, r in summaries for e in r["interval"]))

    def pct(x):
        return f"{50 + 50 * x / extent:.4f}%"

    rows = []
    estimates = []
    for site, g, r in summaries:
        n, m = g["people"], g["meals"]
        count = p(f"{n}명 · {m}끼", f"{n} · {m} meals")
        diff = r["difference"]
        lo, hi = r["interval"]
        tone = "gain" if diff < 0 else "loss"
        estimates.append(f"""
<div class="estimate {tone}">
 <div class="site"><b>{site}</b><small>{count}</small></div>
 <div aria-hidden="true" class="plot"><i style="left:{pct(lo)};right:{pct(-hi)}"></i><b style="left:{pct(diff)}"></b></div>
 <div class="value"><b>{signed(diff)}</b><small>[{signed(lo)}, {signed(hi)}]</small></div>
</div>""")
        rows.append(
            [
                site,
                *[f"{g['methods'][k]['mae']:.2f}" for k in (left, right)],
                f"{r['improved']} / {n}",
            ]
        )
    head = [p("자료", "Study"), a, b, p("감소한 사람", "Improved")]
    return f"""
<section class="result {key}">
<p class="panel-note">{note}</p>
<div class="forests">
<figure>
<figcaption><span class="tag">A</span>{a} − {b}</figcaption>
<p class="secondary">{p("평균 절대오차의 차이와 95% 구간", "Difference in mean absolute error and 95% interval")} · mg/dL</p>
{"".join(estimates)}
<div class="axis" aria-hidden="true"><span>−{extent}</span><span>0</span><span>+{extent}</span></div>
</figure>
<figure>
<figcaption><span class="tag">B</span>{p("어느 쪽 오차가 작을까?", "Which error was smaller?")}</figcaption>
<p class="secondary">{p("식후 120분의 평균 절대오차", "Mean absolute error at two hours")} · mg/dL</p>
{table(head, rows)}
<p class="secondary">{p("마지막 열은 왼쪽 방법으로 오차가 줄어든 사람의 수입니다.", "The final column counts people with lower error under the first method.")}</p>
</figure>
</div>
</section>"""


def uncertainty(groups):
    rows = []
    for site, g in groups:
        values = g["methods"]["residual_60"]
        rows.append(
            [
                site,
                signed(values["bias"]),
                f"{values['coverage']:.1%}",
                f"{values['width']:.2f}",
                f"{values['interval_score']:.2f}",
            ]
        )
    labels = [
        p("자료", "Study"),
        p("편향", "Bias"),
        p("포함률", "Covered"),
        p("폭", "Width"),
        p("구간 점수", "Score"),
    ]
    return table(labels, rows, "uncertainty")


def comparators(groups):
    keys = ["body", "decay_60", "signals_60", "residual_60", "zero"]
    head = [
        p("자료", "Study"),
        p("전신", "Body"),
        p("감쇠", "Decay"),
        p("센서 학습", "Sensor fit"),
        p("전신 + 학습", "Body + fit"),
        p("변화 없음", "Zero"),
    ]
    rows = [[s, *[f"{g['methods'][k]['mae']:.2f}" for k in keys]] for s, g in groups]
    return table(head, rows, "uncertainty")


def print_comparisons(groups):
    """Keep all user-selectable contrasts available in the offline print edition."""
    labels = [
        p("자료", "Study"),
        p("학습 − 감쇠", "Fit − decay"),
        p("전신 포함 − 센서만", "Body fit − sensor fit"),
        p("브르노 − 바스", "Brno − Bath"),
    ]
    rows = []
    for name, stats in groups:
        row = [name]
        for key in ("learn", "body", "source"):
            _, a, b, *_ = QUESTIONS[key]
            result = stats["paired"].get(a + "_vs_" + b)
            if result is None:
                row.append("—")
                continue
            mae = result["mae"]
            low, high = mae["interval"]
            row.append(f"{signed(mae['difference'])} [{signed(low)}, {signed(high)}]")
        rows.append(row)
    return f"""
<section class="static">
<h2>{p("같은 시점에서 방법을 바꾸면", "What if the cutoff stays fixed?")}</h2>
<p class="guide">{p("평균 절대오차의 차이와 95% 구간입니다. 첫 두 비교는 60분에, 학습 자료와 방법이 달라진 마지막 비교는 30분에 예측했습니다. 음수이면 왼쪽에 적힌 방법이 더 정확했습니다.", "Differences in MAE with 95% intervals. The first two comparisons use one hour. The last uses 30 minutes and changes both the training data and method. Negative values favor the first method named.")} · mg/dL</p>
{table(labels, rows, "uncertainty")}
<p class="guide">{p("듀크에서 브르노 모형은 14명 모두 이전 바스 모형보다 오차가 작았지만 30분 감쇠 보정의 평균 오차 25.18에는 못 미쳤습니다. 바스는 이전 모형의 학습 자료여서 마지막 비교에서 제외했습니다.", "In Duke the Brno fit reduced MAE versus the prior Bath fit in all 14 people. Decay at 30 minutes still gave a lower mean error of 25.18. The last column excludes Bath, the source of the older fit.")}</p>
</section>"""


def methods(groups):
    plan = assets.m.PLAN
    lock = assets.transfer.LOCK
    return f"""
<article>
<div class="kicker">02 &nbsp; / &nbsp; {p("두 시간째의 불확실성", "UNCERTAINTY AT TWO HOURS")}</div>
<h2>{p("90% 구간에 실제 값은 얼마나 들어왔을까?", "How often did a 90% interval cover the reading?")}</h2>
<p class="guide">{p("60분까지 관측한 전신 학습 모형의 결과입니다. 편향은 예측에서 관측을 뺀 값입니다. 구간 점수는 구간 폭에 실제 값이 벗어난 거리의 20배를 더합니다. 작을수록 좋습니다. 포함률 외의 단위는 mg/dL입니다.", "These results use the one-hour body fit. Bias is forecast minus observation. The interval score adds 20 times the distance outside the interval to its width. Lower scores are better. Units are mg/dL except for coverage.")}</p>
{uncertainty(groups)}
<div class="text">
<section><h3>{p("학습과 검증을 나눈 방법", "Separating training from evaluation")}</h3>
<p>{p("브르노의 일상 식사 642끼로 두 모형을 학습했습니다. 식전 대비 15분과 30분의 연속혈당계 변화를 첫 모형에 넣고, 두 번째에는 60분까지 넣었습니다. 가상 인체의 조직액 변화와 센서 기록의 차이를 이용해 감쇠 보정에 남는 오차를 후버 회귀로 학습했습니다.", "We trained on 642 meals logged in Brno. One fit uses changes from baseline at 15 and 30 minutes. The other also uses minute 60. Huber regression learns the errors left by decay from the gaps between CGM and simulated tissue fluid.")}</p>
<p>{p("브르노에서는 한 사람의 모든 식사를 뺀 채 예측했습니다. 남은 57명을 다시 한 명씩 제외해 얻은 절대오차의 90번째 백분위수를 구간의 반폭으로 썼습니다. 외부 평가 전 계수와 구간 폭을 고정했습니다.", "We held out each person in Brno and then held out each of the remaining 57 in turn. The 90th percentile of inner absolute errors gave the radius. We froze coefficients and widths before transfer.")}</p>
</section>
<section><h3>{p("다른 집단에서의 한계", "Limits on transfer")}</h3>
<p>{p("듀크의 30분 예측에서 이전 바스 모형의 포함률은 41.2%였습니다. 브르노로 학습하면서 폭이 37.16에서 57.20으로 넓어졌고 68.8%가 들어왔습니다. 60분까지 기다려도 70.5%에 그쳤습니다. 바스의 두 시간째에는 변화가 없다고 예측했을 때 오차가 가장 작았습니다.", "In Duke the prior Bath fit covered 41.2% at the 30-minute cutoff. The Brno fit widened the band from 37.16 to 57.20 and covered 68.8%. At one hour it covered 70.5%. In Bath the lowest two-hour MAE came from predicting no change.")}</p>
<p>{p("듀크에서 5분 더 오래된 값을 넣으면 같은 150끼의 오차가 23.85에서 24.73으로 커졌습니다. 이 분석으로 실제 통신 지연이나 특정 식사의 인과 효과를 알 수는 없습니다.", "Using readings five minutes older increased MAE from 23.85 to 24.73 on the same 150 Duke meals. These records cannot establish reporting delay or the causal effect of a meal.")}</p>
</section>
</div>
<h2>{p("같은 한 시간의 정보를 썼을 때", "Comparing methods at the one-hour cutoff")}</h2>
<p class="guide">{p("식후 120분의 평균 절대오차입니다. 전신 단독과 변화 없음은 센서를 쓰지 않은 대조군입니다.", "Two-hour MAE. Body alone and zero change are references without sensor observations.")} · mg/dL</p>
{comparators(groups)}
<h3>{p("출처와 재현", "Sources and reproducibility")}</h3>
<ol class="refs">
<li>Saclova et al. · PhysioNet · <a href="https://doi.org/10.13026/hv8f-3w60">BUT CGM v1.0.0</a> · CC BY 4.0</li>
<li>Cho, Kim, Bent &amp; Dunn · PhysioNet · <a href="https://doi.org/10.13026/aw6y-fc44">BIG IDEAs Lab v1.1.3</a> · ODC Attribution 1.0</li>
<li>Hall et al. · PLOS Biology · <a href="https://doi.org/10.1371/journal.pbio.2005143.s015">S6 Data</a> · <a href="https://doi.org/10.1371/journal.pbio.2005143.s009">S5 Table</a> · CC BY 4.0</li>
<li>Gonzalez · <a href="https://doi.org/10.17632/3m82byt9s3.1">Mendeley Data v1</a> · CC BY 4.0 · <a href="https://doi.org/10.1016/j.ajcnut.2025.02.024">Hutchins et al. (2025)</a></li>
<li>{p("단위 변환, 식사 선별, 학습 및 집계 분석", "Unit conversion, meal selection, model fitting and aggregate analysis")} · <a href="{REPO}/blob/{plan}/tools/evidence/MEAL_HOUR_PLAN.md">{p("계획", "Plan")} {plan[:8]}</a> · <a href="{REPO}/tree/{lock}/tools/evidence">{p("학습 고정", "Freeze")} {lock[:8]}</a> · <a href="{REPO}/blob/main/tools/evidence/MEAL_HOUR.md">{p("방법과 전체 결과", "All methods and results")}</a></li>
</ol>
</article>"""


def render():
    _, dev, ext = assets.load()
    groups = list(
        zip(
            NAMES,
            (dev["all"], ext["duke"]["all"], ext["hall"]["all"], ext["bath"]["all"]),
            strict=True,
        )
    )
    options = "".join(
        f'<input id="{k}" type="radio" name="comparison" {"checked" if k == "wait" else ""}>'
        for k in QUESTIONS
    )
    labels = "".join(
        f'<label for="{k}">{spec[0]}</label>' for k, spec in QUESTIONS.items()
    )
    panels = "".join(panel(k, groups) for k in QUESTIONS)
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>식후 한 시간의 정보 · A second CGM forecast · Human Worldmodel</title>
<style>{CSS}{THEME}</style>
</head>
<body>
<input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human Worldmodel</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>
<header>
<div class="kicker">53 &nbsp; / &nbsp; {p("연구 초안 · 네 연구의 116명, 식사 1,017회", "RESEARCH DRAFT · 116 PEOPLE · 1,017 MEALS · FOUR STUDIES")}</div>
<h1>{TITLE}</h1>
<p>{p("식후 30분과 60분에 두 시간째의 연속혈당계 변화를 예측했습니다. 듀크의 150끼에서 평균 절대오차가 26.78에서 23.85 mg/dL로 줄었습니다. 같은 한 시간의 기록으로 단순하게 보정한 오차는 23.79 mg/dL였습니다.", "We forecast two-hour changes in continuous glucose monitor readings after 30 and 60 minutes. Across 150 Duke meals, mean absolute error fell from 26.78 to 23.85 mg/dL. A simple correction at the same one-hour cutoff gave 23.79 mg/dL.")}</p>
<div class="note">{p("이전에 살펴본 공개 자료의 후향 분석입니다. 사람마다 같은 비중을 주었습니다. 개인의 장기 상태나 진단, 투약, 식단 결정에는 쓸 수 없습니다.", "Retrospective analysis of previously examined public records with equal weight per person. These forecasts cannot establish organ states or guide diagnosis, medication or diet.")}</div>
<div class="links"><a href="{SITE}">{p("3D에서 직접 비교하기", "Compare in 3D")} ↗</a><a href="./meal-update.html">{p("첫 30분 연구", "The first half hour")} →</a></div>
</header>
{options}
<div class="picker"><b>{p("무엇이 달라졌나요?", "What changed?")}</b>{labels}</div>
{panels}
<div class="legend"><b>← {p("첫 방법이 유리", "Favors first")}</b><span>{p("세로선은 차이가 없는 지점입니다.", "The vertical line marks no difference.")}</span><strong>{p("두 번째가 유리", "Favors second")} →</strong></div>
<p class="guide">{p("듀크에서 두 시점을 비교하는 것이 주 분석입니다. 나머지는 탐색적 비교입니다. 예측을 고정한 채 사람 단위로 10,000번 복원 추출했습니다. 선은 평균 차이의 95% 구간입니다.", "The primary comparison was the change between issue times in Duke. Other contrasts are exploratory. Lines are 95% intervals for mean differences from 10,000 paired resamples of people with predictions fixed.")}</p>
<div class="take">
<p>{p("듀크에서는 14명 중 11명의 오차가 줄었습니다. 하지만 같은 60분에 감쇠 보정과 비교하면 학습 모형의 오차는 듀크에서 0.06 mg/dL 더 컸고 스탠퍼드에서 1.12 mg/dL 더 작았습니다. 기존 30분 실험의 기본 설정은 감쇠 보정으로 유지합니다.", "Eleven of 14 people in Duke had lower errors after waiting. Compared with decay at the same one-hour cutoff, the fit added 0.06 mg/dL of error in Duke and removed 1.12 in Stanford. Decay remains the default in the original 30-minute experiment.")}</p>
</div>
{print_comparisons(groups)}
{methods(groups)}
</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}">Human Worldmodel · 3D ↗</a></footer>
</body>
</html>
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    opt = parser.parse_args()
    result = render()
    if opt.write:
        PAGE.write_text(result, encoding="utf-8")
    elif not PAGE.exists() or PAGE.read_text(encoding="utf-8") != result:
        raise SystemExit("Regenerate meal-hour.html with --write")


if __name__ == "__main__":
    main()
