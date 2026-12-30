"""Two-language, script-free research note on the locked sensor experiment."""

from __future__ import annotations

import argparse

if __package__:
    from . import meal_day_assets as assets
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    import meal_day_assets as assets
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p

PAGE = assets.transfer.hour.data.sim.ROOT / "docs/research/meal-day.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
SITE = "../?lang=auto#world/calibration/meals/day"
TITLE = p(
    "어제의 센서 기록으로 식후 두 시간을 더 잘 예측할까?",
    "Does the previous day improve a two-hour meal forecast?",
)
NAMES = {
    "residual_60": p("기존 모형", "Original"),
    "matched": p("동일 표본", "Same sample"),
    "fixed": p("100 기준", "Fixed at 100"),
    "decay_60": p("감쇠 보정", "Decay"),
    "history": p("하루 반영", "With history"),
    "scaled": p("변동 폭 반영", "By prior IQR"),
    "zero": p("변화 없음", "No change"),
    "return": p("중앙값 복귀", "Return to prior"),
}
THEME = """
header{max-width:1080px}
header p{max-width:984px}
figure{--first:114px;--last:131px}
.estimate{font-size:.88rem}
.site b{font-size:.86rem}
.value small{font-size:.73rem}
.tables{grid-template-columns:repeat(2,minmax(0,1fr))}
#ontime:checked~.picker [for=ontime],#late:checked~.picker [for=late]{background:var(--teal);color:white}
#ontime:focus-visible~.picker [for=ontime],#late:focus-visible~.picker [for=late]{outline:2px solid var(--orange)}
#ontime:checked~.delayed,#late:checked~.ontime{display:none}
.title2{border:0;margin-top:1em}
.high{color:var(--teal);font-weight:bold}
.take{padding:10px 20px;margin:1.3em 0 .7em;background:#e9f0ea;border-left:4px solid var(--teal)}
.take p{font-size:.96rem}
.refs{padding-left:20px}
.demo{margin:1.35em 0;border-top:2px solid var(--teal);padding:14px 18px;background:white;break-inside:avoid}
.demo p{font-size:.94em}
.demo ul{list-style:none;display:grid;grid-template-columns:repeat(3,1fr);gap:6px;padding:0;margin:12px 0}
.demo li{padding:9px 7px;text-align:center;border-radius:4px;background:#e9f0ea;color:var(--teal)}
.demo li b{font-size:1.25em}
.demo li small{font-size:.88em;margin-bottom:6px}
.demo p:last-child{margin-bottom:0;color:var(--dim);font-size:.9em}
@media(max-width:420px){.demo{padding:10px}.demo li{padding:7px 4px}.demo li small{font-size:.79em}}
.refline{margin-top:1.3em;font-size:.83rem;color:var(--dim)}
@media(max-width:1050px){.forests,.tables{grid-template-columns:1fr}}
@media(max-width:620px){figure{--first:0;--last:0}.site b{font-size:.9rem}.take{padding:7px 12px}th,td{padding-inline:3px}.estimate{padding-top:10px}}
@media print{
 .forests,.tables{grid-template-columns:repeat(2,minmax(0,1fr))}
 .kicker{font-size:9pt}
 .guide,.secondary,.note,.legend{font-size:9.4pt}
 .plot{height:46px}
 .value small{font-size:7pt}
 .site b{font-size:8.8pt}
 figure{--first:78px;--last:94px}
 .axis{font-size:7pt}
 .take{padding:7px 12px}
 .take p{font-size:10pt}
 .refline,.refs{font-size:9pt}
 .title2{margin-top:1.25em}
 h1{font-size:23pt}
 h2{margin-top:1.1em}
 article{margin-top:0;break-before:page}
 .tables{margin:8px 0 16px;gap:12px}
 .tables table{font-size:8.4pt}
 .tables th,.tables td{padding:6px 3px}
 #late:checked~.ontime{display:block}
 main .delayed{display:none!important}
 .text{margin:6px 0}
 .text p{font-size:10pt}
}
"""


def sign(x):
    return f"{x:+.2f}".replace("-", "−")


def forest(name, q):
    numbers = q["methods"]
    n = q["people"]
    count = q["meals"]
    heading = f"""<figure><figcaption>{name}</figcaption>
    <p class="secondary">{p(f"{n}명 · {count}끼", f"{n} people · {count} meals")} &nbsp; / &nbsp; {NAMES["history"]} <b>{numbers["history"]["mae"]:.2f}</b> mg/dL</p>"""
    rows = []
    for k in ("residual_60", "matched", "fixed", "decay_60"):
        v = q["paired"]["history_vs_" + k]["mae"]
        d = v["difference"]
        lo, hi = v["interval"]
        if not -4 < lo < d < hi < 4:
            raise ValueError("Increase the difference axis")
        rows.append(f"""<div class="estimate {"gain" if d < 0 else "loss"}">
        <div class="site"><b>{NAMES[k]}</b><small>{numbers[k]["mae"]:.2f} mg/dL</small></div>
        <div class="plot" aria-hidden="true"><i style="left:{50 + lo * 12.5:.4f}%;width:{(hi - lo) * 12.5:.4f}%"></i><b style="left:{50 + d * 12.5:.4f}%"></b></div>
        <div class="value"><b>{sign(d)}</b><small>[{sign(lo)}, {sign(hi)}]</small></div></div>""")
    return (
        heading
        + "".join(rows)
        + '<div class="axis"><span>−4</span><span>0</span><span>+4</span></div></figure>'
    )


def table(name, q):
    head = f"""<table><caption>{name}<small>{p(str(q["meals"]) + "끼", str(q["meals"]) + " meals")}</small></caption>
    <thead><tr><th scope="col">{p("모형", "Model")}</th><th scope="col">MAE</th><th scope="col">{p("편향", "Bias")}</th>
    <th scope="col">{p("폭", "Width")}</th><th scope="col">{p("포함률", "Covered")}</th></tr></thead><tbody>"""
    rows = []
    for k in (
        "residual_60",
        "history",
        "scaled",
        "fixed",
        "matched",
        "decay_60",
        "return",
        "zero",
    ):
        v = q["methods"][k]
        rows.append(f"""<tr class="{"high" if k == "history" else ""}"><th scope="row">{NAMES[k]}</th><td>{v["mae"]:.2f}</td>
        <td>{sign(v["bias"])}</td><td>{v["width"]:.1f}</td><td>{100 * v["coverage"]:.1f}%</td></tr>""")
    return head + "".join(rows) + "</tbody></table>"


def panels(groups, delayed=False):
    label = "delayed" if delayed else "ontime"
    key = "delayed" if delayed else "all"
    plots = "".join(forest(name, q[key]) for name, q in groups)
    tables = "".join(table(name, q[key]) for name, q in groups)
    return f"""<section class="{label}"><div class="forests">{plots}</div>
    <div class="legend"><b>← {p("하루 반영이 유리", "Favors history")}</b><span>{p("평균 절대오차 차이와 95% 구간", "MAE difference and 95% interval")} · mg/dL</span><strong>{p("비교 방법이 유리", "Favors comparator")} →</strong></div>
    <div class="tables">{tables}</div></section>"""


def example(fit):
    weight = fit["weights"]["history"][-1]
    parts = []
    for med in (90, 100, 110):
        value = weight * (med - 100)
        shown = sign(value) if value else "0.00"
        parts.append(
            f"<li><small>{p('중앙값', 'Median')} {med}</small><b>{shown}</b></li>"
        )
    return f"""<section class="demo">
    <b>{p("식전값이 100 mg/dL라면", "Suppose the baseline is 100 mg/dL")}</b>
    <p>{p(f"식사와 이후 센서값이 같은 경우를 가정합니다. 직전 하루 중앙값에서 100을 빼고 ±60 안으로 제한한 뒤 학습 계수 {weight:.4f}를 곱합니다.", f"Keep the meal and later readings fixed. Subtract 100 from the prior median, clip the difference to ±60, then multiply by the fitted coefficient {weight:.4f}.")}</p>
    <ul>{"".join(parts)}</ul>
    <p>{p("숫자는 하루 중앙값이 예측에 더하는 양입니다. 실제 센서 변화량과 전체 예측값은 달라질 수 있습니다. 단위는 mg/dL입니다.", "Each number is the contribution of the earlier median in mg/dL. The full forecast also depends on the meal and the readings after eating.")}</p>
    </section>"""


def notes(dev, ext, fit):
    a = ext["all"]["paired"]["history_vs_fixed"]["mae"]
    d = ext["delay_effect"]["history"]["mae"]
    delayed = dev["delayed"]["meals"]
    return f"""<article>
    <h2>{p("하루 기록이 어디까지 도움이 됐을까?", "What did the earlier day add?")}</h2>
    <div class="text">
    <section><h3>{p("비교할 기준", "Choosing a reference")}</h3>
    <p>{p("기존 모형은 가상 인체가 계산한 조직액 곡선과 식후 센서 변화량으로 120분을 예측합니다. 마지막 오차가 시정수 45분으로 줄어든다고 두고 남은 차이를 회귀로 학습했습니다.", "The original model uses a simulated tissue curve and observed sensor changes. It lets the last discrepancy decay with a 45-minute time constant and learns a regression correction for the remaining error at 120 min.")}</p>
    <p>{p("비교 표본을 맞추려고 하루 기록이 충분한 597끼로 같은 모형을 다시 학습했습니다. 이 동일 표본 모형과 비교한 듀크 오차 차이는 −1.15 mg/dL였습니다.", "The same-sample control refitted the original design on 597 meals with adequate history. The history model beat this control by 1.15 mg/dL in Duke.")}</p>
    <p>{p(f"다른 모형은 모든 사람에게 기준 100 mg/dL를 썼습니다. 하루 모형과의 오차 차이는 {sign(a['difference'])} [{sign(a['interval'][0])}, {sign(a['interval'][1])}]였습니다. 식전값은 예측 목표에서도 빼므로 식전 측정 잡음이나 평균으로의 회귀가 개선에 기여할 수 있습니다.", f"A separate fit used 100 mg/dL for everyone. History minus that fit was {sign(a['difference'])} [{sign(a['interval'][0])}, {sign(a['interval'][1])}]. Baseline noise and regression to the mean could help either predictor because the outcome subtracts the same baseline.")}</p></section>
    <section><h3>{p("불확실성과 시간 지연", "Uncertainty and delay")}</h3>
    <p>{p("직전 하루의 사분위 범위에 따라 구간을 바꾸면 듀크에서 평균 폭이 48.4에서 57.4 mg/dL로 늘고 포함률은 72.5%에서 80.5%로 올랐습니다. 두 방법 모두 목표 90%에 미치지 못했습니다.", "Scaling by the prior interquartile range increased mean width from 48.4 to 57.4 mg/dL and coverage from 72.5% to 80.5% in Duke. Both missed the 90% target.")}</p>
    <p>{p("폭과 이탈 거리에 함께 벌점을 주는 점수 차이는 브르노에서 +1.91, 듀크에서 −4.47 mg/dL였습니다. 두 불확실성 구간 모두 0을 포함했습니다.", "The score penalizing width and misses changed by +1.91 mg/dL in Brno and −4.47 in Duke. Both uncertainty intervals included zero.")}</p>
    <p>{p(f"센서값이 5분 늦어지는 조건과 짝지을 수 있는 식사는 브르노 {delayed}끼와 듀크 131끼입니다. 하루 모형의 오차가 각각 0.24, {d['difference']:.2f} mg/dL 늘었습니다. 듀크의 지연 조건 오차는 22.46 mg/dL였습니다.", f"The five-minute delay check paired {delayed} Brno meals and 131 Duke meals. History MAE rose by 0.24 and {d['difference']:.2f} mg/dL, respectively. Delayed Duke MAE was 22.46 mg/dL.")}</p></section></div>
    {example(fit)}
    <h2>{p("자료의 경계와 재현", "Data boundaries and reproducibility")}</h2>
    <p>{p("식사 시작 전 24시간부터 15분 전까지를 15분씩 나눠 적어도 76구간의 중앙값을 구했습니다. 마지막 15분은 따로 식전값을 계산했습니다. 하루 중앙값에서 식전값을 뺀 차이를 ±60 mg/dL로 제한해 학습에 추가했습니다.", "We calculated medians in at least 76 of 95 quarter hours from −24 h to −15 min. The final 15 min supplied a separate baseline. We added one feature, the earlier median minus baseline clipped to ±60 mg/dL.")}</p>
    <p>{p("식사 후 15분, 30분, 60분까지 각각 마지막 5분간 온 값 중 가장 늦은 값을 사용했습니다. 브르노 642끼 중 45끼, 듀크 150끼 중 19끼에 하루 기록이 부족했습니다. 주변 식사와 결과값 유무를 확인한 후향 표본입니다.", "At 15, 30 and 60 min we took the last reading within the preceding five minutes. History was insufficient for 45 of 642 Brno meals and 19 of 150 Duke meals. Selection retrospectively checked nearby meals and outcome availability.")}</p>
    <p>{p("브르노에서는 한 명씩 떼어 예측하고 나머지 사람 안에서 같은 절차로 구간 폭을 보정했습니다. 모든 계수를 고정한 뒤 듀크 자료를 평가했습니다. 한 사람씩 같은 가중치를 주고 사람 단위로 10,000번 복원 추출했습니다. 구간은 주어진 학습 결과에 대한 것입니다.", "Brno predictions held out one person, with another held out inside each fold for calibration. Duke used frozen fits. We weighted people equally and resampled participants 10,000 times. Intervals condition on the fitted models.")}</p>
    <ol class="refs">
    <li>Saclova et al. <a href="https://doi.org/10.13026/hv8f-3w60">BUT CGM v1.0.0</a>, PhysioNet · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. {p("시간 구간과 학습 계수를 계산했습니다.", "Derived window summaries and fitted coefficients.")}</li>
    <li>Contains information from Cho, Kim, Bent &amp; Dunn. <a href="https://doi.org/10.13026/aw6y-fc44">BIG IDEAs Lab v1.1.3</a>, PhysioNet · <a href="https://opendatacommons.org/licenses/by/1-0/">ODC Attribution 1.0</a>.</li></ol>
    <p class="refline"><a href="{REPO}/blob/{assets.m.PLAN}/tools/evidence/MEAL_DAY_PLAN.md">{p("분석 계획", "Analysis plan")}</a> &nbsp; / &nbsp;
    <a href="{REPO}/tree/{assets.transfer.LOCK}/tools/evidence">{p("고정한 모형", "Frozen fit")}</a> &nbsp; / &nbsp;
    <a href="{REPO}/blob/main/tools/evidence/MEAL_DAY.md">{p("자료 처리와 전체 결과", "Full results and code")}</a></p>
    </article>"""


def render():
    fit, dev, ext = assets.load()
    groups = [
        (p("듀크 · 외부 검증", "Duke · External"), ext),
        (p("브르노 · 내부 검증", "Brno · Internal"), dev),
    ]
    row = ext["all"]
    prior = row["methods"]["residual_60"]["mae"]
    new = row["methods"]["history"]["mae"]
    comp = row["paired"]["history_vs_residual_60"]["mae"]
    ci = ", ".join(sign(v) for v in comp["interval"])
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>식전 하루의 정보 · Prior-day glucose · Human World Model</title><style>{CSS}{THEME}</style>
</head>
<body>
<input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>
<header>
<div class="kicker">54 &nbsp; / &nbsp; {p("연구 초안 · 72명, 식사 728회", "RESEARCH DRAFT · 72 PEOPLE · 728 MEALS")}</div>
<h1>{TITLE}</h1>
<p>{p(f"식후 60분까지의 기록으로 두 시간째 센서값이 식전보다 얼마나 달라질지 예측했습니다. 직전 하루 중앙값을 추가하자 듀크 131끼에서 평균 절대오차가 {prior:.2f}에서 {new:.2f} mg/dL로 줄었습니다.", f"Using the first hour after eating, we predicted how far sensor glucose would move from baseline by two hours. Adding the prior median reduced mean absolute error from {prior:.2f} to {new:.2f} mg/dL across 131 Duke meals.")}</p>
<div class="note">{p("이전에 살펴본 두 공개 자료의 후향 분석입니다. 개인의 신체 상태를 진단하거나 투약과 식단을 정하는 데 사용할 수 없습니다.", "Retrospective analysis of two previously examined datasets. It cannot support diagnosis, dosing or dietary decisions.")}</div>
<div class="links"><a href="{SITE}">{p("3D에서 직접 비교하기", "Compare in 3D")} ↗</a><a href="./meal-hour.html">{p("기존 모형과의 비교 배경", "The original model")} →</a></div>
</header>
<input id="ontime" type="radio" name="sensor" checked><input id="late" type="radio" name="sensor">
<div class="picker"><b>{p("기록이 도착한 시점", "Sensor availability")}</b><label for="ontime">{p("제때 도착", "On time")}</label><label for="late">{p("5분 지연", "5 min late")}</label></div>
<p class="guide">{p("점은 하루 모형의 오차에서 각 비교 모형의 오차를 뺀 값입니다. 가로선은 사람별 재표집으로 구한 95% 구간입니다.", "Points show history MAE minus each comparator's MAE. Lines show 95% intervals from participant resampling.")}</p>
{panels(groups)}
{panels(groups, True)}
<p class="guide">{p("평균 절대오차(MAE), 편향(예측−관측), 평균 구간 폭은 mg/dL 단위입니다. 포함률은 목표 90% 구간에 관측값이 들어온 비율입니다.", "MAE, bias (prediction minus observation) and mean width are in mg/dL. Coverage is the fraction of outcomes in the nominal 90% bands.")}</p>
<div class="take"><p>{p(f"주 비교는 지연이 없는 듀크 자료에서 기존 모형과의 차이입니다. 오차 차이는 {sign(comp['difference'])} [{ci}] mg/dL였고 14명 중 {comp['improved']}명에서 줄었습니다. 하나의 고정 기준보다 개인별 기준이 좋은지는 불확실합니다.", f"The primary comparison was against the original model in Duke with no delay. MAE differed by {sign(comp['difference'])} [{ci}] mg/dL and fell in {comp['improved']} of 14 people. An advantage over a common fixed reference remains uncertain.")}</p></div>
{notes(dev, ext, fit)}
</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}">Human World Model · 3D ↗</a></footer>
</body></html>
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    text = render()
    if parser.parse_args().write:
        PAGE.write_text(text, encoding="utf-8")
    elif PAGE.read_text(encoding="utf-8") != text:
        raise SystemExit("Regenerate meal-day.html")
