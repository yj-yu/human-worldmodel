"""Build the paired-device research note from the two locked aggregates."""

from __future__ import annotations

import argparse

if __package__:
    from . import sensor_gap_assets as assets
    from .sensor_paper_theme import CSS, pair
else:
    import sensor_gap_assets as assets
    from sensor_paper_theme import CSS, pair

REPO = "https://github.com/yj-yu/human-worldmodel"
PAGE = assets.study.HERE.parents[1] / "docs/research/sensor-gap.html"
PLAN = assets.study.m.PLAN
TITLE = pair(
    "두 혈당계의 차이를 미리 알 수 있을까?",
    "Can earlier checks explain the gap between two glucose readings?",
)
METHODS = {
    "raw": pair("차이 0으로 가정", "Assume no gap"),
    "fixed": pair("고정 모델", "Fixed model"),
    "simple": pair("이전 차이만", "Past gaps alone"),
    "updated": pair("모델 + 이전 오차", "Model + past errors"),
}
GROUPS = {
    "all": pair("전체", "All"),
    "first": pair("이전값 없음", "No prior"),
    "later": pair("이전값 있음", "With prior"),
    "rising": pair("상승", "Rising"),
    "stable": pair("완만", "Gradual"),
    "falling": pair("하강", "Falling"),
}
CS = """
.scores{font-variant-numeric:tabular-nums}
.figures{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin:22px 0 12px}
figcaption{display:flex;align-items:baseline;flex-wrap:wrap;gap:8px}
figcaption small{font-size:.74rem;letter-spacing:0;font-weight:400}
.error-line{display:grid;align-items:center;grid-template-columns:minmax(126px,31%) 1fr 54px;gap:11px;font-size:.88rem;margin-top:13px}
.error-line b{text-align:right;font-size:1.04em}
.strip{width:100%;background-color:#eef3f0;border-right:1px solid #a6b6b1}
.strip i{display:block;border-top:11px solid #67828a}
.best{color:var(--teal);font-weight:bold}
.best i{border-color:var(--teal)}
.win{color:var(--teal)}
.reverse{color:var(--orange)}
.figure-note{border-top:1px solid var(--line);padding-top:.7em;margin:1.2em 0 0;font-size:.87rem}
.comparisons{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin:20px 0}
tbody tr:last-child th,tbody tr:last-child td{border-bottom:1px solid #bacdc7}
.mae strong{font-weight:bold}
.decision{padding:14px 19px;border-left:3px solid var(--orange);background:#fff2e7;font-size:.99rem}
.axis-legend{font-size:.86rem;color:var(--dim)}
.text>div{min-width:0}
.text h3{font-size:1.11em;color:var(--teal)}
.sensitivity{margin-top:1.3rem}
.sensitivity p{font-size:.9rem}
.refs{padding-left:1.5em}
@media(max-width:1030px){.figures,.comparisons{grid-template-columns:1fr}.comparisons{gap:24px}}
@media(max-width:480px){
 .error-line{grid-template-columns:105px minmax(30px,1fr) 44px;font-size:.81rem;gap:6px}
 .decision{font-size:.94rem}
 .sensitivity th small{white-space:normal}
}
@media(max-width:340px){
 .error-line{grid-template-columns:96px 1fr 38px;font-size:.78rem}
 table{font-size:.68rem}
 th,td{padding:8px 1px}
 .mae th{max-width:52px}
}
@media print{
 .figures,.comparisons{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:12px 0}
 .error-line{grid-template-columns:101px 1fr 33px;font-size:9pt;gap:8px;margin-top:10px}
 figcaption{font-size:12pt}
 .strip i{border-top-width:8px}
 .decision{padding:10px 14px}
 .text h3{font-size:11.8pt}
 .text p,.sensitivity p{font-size:9.8pt}
 .refs{font-size:9pt}
 .refs li{margin:.42em 0}
 table{font-size:8.9pt}
 th,td{padding:6px 3px}
 .sensitivity th,.sensitivity td{padding:6px 5px}
 h2{margin-top:1em}
 .comparisons,.figures,li{break-inside:avoid}
}
"""


def signed(x):
    return f"{x:+.2f}".replace("-", "−")


def size(r):
    n, k = r["people"], r["pairs"]
    return pair(f"{n}명 · {k:,}쌍", f"{n} people · {k:,} pairs")


def bars(first, title, report):
    r = report["all"]
    rows = []
    for key, name in METHODS.items():
        v = r["methods"][key]["mae"]
        tag = " best" if key == "updated" else ""
        rows.append(
            f'<div class="error-line{tag}">{name}<div class="strip" aria-hidden="true"><i style="width:{v / 35 * 100:.4f}%"></i></div><b>{v:.2f}</b></div>'
        )
    c = r["contrasts"]["updated_vs_fixed"]
    lo, hi = c["interval"]
    improved, total = c["improved"], r["people"]
    return f"""<figure>
<figcaption><span class="tag">{first}</span>{title}<small>{size(r)}</small></figcaption>
{"".join(rows)}
<p class="figure-note">{pair("고정 모델 대비 변화", "Change from fixed")} <strong class="win">{signed(c["delta"])}</strong> · 95% [{signed(lo)}, {signed(hi)}]<br>
{pair(f"{total}명 중 {improved}명의 평균 오차가 줄었습니다.", f"{improved} of {total} people had lower average error.")}</p>
</figure>"""


def groups(title, report):
    rows = []
    for key, name in GROUPS.items():
        r = report[key]
        simple = r["methods"]["simple"]["mae"]
        full = r["methods"]["updated"]["mae"]
        delta = full - simple
        cls = "win" if delta < 0 else "reverse"
        rows.append(f"""<tr><th scope="row">{name}</th><td>{r["people"]} / {r["pairs"]:,}</td><td>{simple:.2f}</td><td>{full:.2f}</td>
<td class="{cls}"><strong>{signed(delta)}</strong></td></tr>""")
    return f"""<table class="mae">
<caption>{title}<small>MAE · mg/dL</small></caption>
<thead><tr><th scope="col">{pair("구간", "Group")}</th><th scope="col">{pair("명 / 쌍", "N / pairs")}</th>
<th scope="col">{pair("이전 차이", "Past gaps")}</th><th scope="col">{pair("보정 모델", "Updated")}</th><th scope="col">Δ</th></tr></thead>
<tbody>{"".join(rows)}</tbody></table>"""


def sensitivities(t2, t1):
    rows = []
    for title, r in ((pair("2형", "Type 2"), t2), (pair("1형", "Type 1"), t1)):
        a = r["alignment"]
        delay = "".join(
            f"<td>{r[k]['methods']['updated']['mae']:.2f}</td>"
            for k in ("delay_15", "all", "delay_60")
        )
        alignment = "".join(
            f"<td>{a[k]['mae']:.2f}</td>" for k in ("earlier", "same", "later")
        )
        rows.append(
            f'<tr><th scope="row">{title}</th>{delay}<td>{a["pairs"]:,}</td>{alignment}</tr>'
        )
    return f"""<section class="sensitivity">
<table><caption>{pair("시각에 따른 민감도", "Timing sensitivity")}<small>MAE · mg/dL</small></caption>
<thead>
<tr><th rowspan="2" scope="col">{pair("대상", "Group")}</th>
<th colspan="3" scope="colgroup">{pair("피드백 대기 시간", "Feedback delay")}<small>{pair("보정 모델 · 분", "Updated model · min")}</small></th>
<th rowspan="2" scope="col">{pair("공통 쌍", "Pairs")}</th>
<th colspan="3" scope="colgroup">{pair("센서 시각 이동", "Sensor time")}<small>{pair("보정 전 · 분", "Raw gap · min")}</small></th></tr>
<tr>{"".join(f'<th scope="col">{k}</th>' for k in ("15", "30", "60", "−15", "0", "+15"))}</tr>
</thead><tbody>{"".join(rows)}</tbody></table>
<p>{pair("왼쪽은 모든 적격 쌍에서 이전 오차가 도착하는 시점을 바꿨습니다. 오른쪽은 앞뒤에 센서값이 모두 있는 쌍으로 한정해, 같은 채혈값과 어느 시점의 센서값이 가까운지 확인했습니다. 미래 센서값은 이 대조에만 사용했습니다.", "At left we varied when earlier errors became available on all eligible pairs. At right we held each meter check fixed and changed its sensor partner, requiring both neighbours. Only this retrospective check uses the later reading.")}</p>
</section>"""


def methods(dev, test):
    return f"""<article>
<h2>{pair("비교한 값과 해석의 범위", "What we measured and what remains uncertain")}</h2>
<div class="text">
<div><h3>{pair("사람별로 분리했습니다", "Holding out whole people")}</h3>
<p>{pair("상하이 2형 당뇨병 자료 100명 중 86명의 92개 기록이 남았습니다. 한 사람의 모든 기록을 빼고 나머지로 학습해 그 사람을 평가했습니다. 86명으로 다시 맞춘 모델을 고정한 뒤 같은 자료원의 1형 12명 중 10명, 14개 기록으로 시험했습니다.", "In Shanghai’s type 2 group, 92 recordings from 86 of 100 people qualified. Each person’s test excluded all their visits from fitting. We refit on all 86, froze the model, then tested on 14 recordings from 10 of 12 people with type 1 diabetes in the same release.")}</p>
<p>{pair("단위가 명확하고 두 값이 20~600 mg/dL인 행에 직전 15분 센서값이 있어야 했습니다. 원래 2형 3,265쌍 중 133쌍, 1형 750쌍 중 한 쌍을 제외했습니다.", "We required labelled units, both readings within 20–600 mg/dL and a valid sensor reading 15 minutes earlier. This excluded 133 of 3,265 type 2 pairs and one of 750 type 1 pairs.")}</p></div>
<div><h3>{pair("알 수 있었던 오차만 썼습니다", "Learning from available errors")}</h3>
<p>{pair("목표는 채혈계 값에서 센서값을 뺀 차이입니다. 고정 모델은 현재 센서값과 직전 15분의 변화율을 이용한 후버 회귀입니다. 같은 기록 안에서 앞선 오차를 ±60으로 제한한 뒤 합계를 건수에 4를 더한 값으로 나눠 다음 예측에 더했습니다.", "The target is meter minus sensor. A fixed Huber regression uses sensor level and the preceding 15-minute rate. Within a recording we clip earlier residuals to ±60 and divide their sum by the count plus four, adding this offset to the next estimate.")}</p>
<p>{pair("이전 차이만 쓰는 방법도 같은 방식으로 0에서 시작합니다. 주 분석은 30분 뒤에야 이전 쌍을 반영하고 기록이 바뀔 때마다 초기화합니다. 실제 수신 시각은 알 수 없습니다.", "The simpler method uses the same update starting at zero. We assume a 30-minute delay and reset between recordings. Actual delivery times were unavailable.")}</p></div>
<div><h3>{pair("표본 수는 사람 수입니다", "The sampling unit is a person")}</h3>
<p>{pair("각 사람의 절대오차 평균을 같은 비중으로 평균했습니다. 구간은 모델을 고정하고 사람 단위로 1만 번 재표집한 차이의 2.5~97.5 백분위입니다. 여러 부그룹의 결과는 탐색용입니다.", "We averaged each person’s mean absolute error with equal weight. Intervals are the 2.5th and 97.5th percentiles of paired changes across 10,000 resamples of people, holding the fits fixed. Subgroup results are exploratory.")}</p></div>
<div><h3>{pair("생리적 지연은 따로 봅니다", "Tissue kinetics are a separate question")}</h3>
<p>{pair("센서값이 차이와 변화율에 반대 부호로 들어갑니다. 시각 오차와 센서 잡음도 기울기에 영향을 줍니다. 3D의 조직액 모의는 별도 문헌의 평형 시간 τ를 사용합니다. 이 비교로 τ나 개인 혈당, 요당을 알아낼 수 없습니다.", "The sensor enters the gap and rate with opposite signs. Timing uncertainty and shared noise can affect the slope. Our 3D tissue model takes its equilibration time τ from tracer literature. This comparison cannot identify τ, blood glucose or urinary glucose for an individual.")}</p></div>
</div>
<div class="guide"><strong>{pair("고정 모델", "Fixed model")}</strong> &nbsp; 13.280 − 4.169 × x − 6.083 × v &nbsp; (mg/dL)<br>
{pair("x는 센서값에서 140을 빼고 80으로 나눈 값(±3 이내), v는 분당 변화율(±4 이내)입니다. 비교용으로 단순히 분당 변화율에 9.7을 곱하자 오차가 2형 23.74, 1형 34.40 mg/dL로 두 군 모두 무보정보다 커졌습니다.", "x is the sensor level minus 140, divided by 80 and clipped to ±3. v is the rate per minute clipped to ±4. Multiplying the unbounded rate by 9.7 yielded errors of 23.74 in type 2 and 34.40 mg/dL in type 1, worse than assuming zero gap in both.")}</div>
{sensitivities(dev, test)}
<section class="refs">
<h3>{pair("출처와 재현 자료", "Sources and reproduction")}</h3>
<ol>
<li>Jinhao Zhu (2022). <a href="https://doi.org/10.6084/m9.figshare.20444397.v3">ShanghaiT1DM &amp; ShanghaiT2DM v3</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · <a href="https://doi.org/10.1038/s41597-023-01940-7">Zhao et al. (2023)</a>. {pair("측정 쌍을 선별해 모델을 학습하고 집계했습니다.", "We selected pairs, fitted models and summarised errors.")}</li>
<li><a href="https://doi.org/10.1089/dia.2015.0119">Schiavon et al. (2015)</a> · <a href="https://doi.org/10.1089/dia.2016.0112">Cobelli et al. (2016)</a> · <a href="https://doi.org/10.2337/db13-1132">Basu et al. (2013)</a>. {pair("평형 시간과 추적자가 처음 보인 시간은 다릅니다.", "Equilibration and first tracer appearance are different endpoints.")}</li>
<li><a href="{REPO}/blob/{PLAN}/tools/evidence/SENSOR_GAP_PLAN.md">{pair("분석 전 계획", "Internal plan")} · {PLAN[:8]}</a> · <a href="{REPO}/tree/{assets.LOCK}/tools/evidence">{pair("시험 전 모델", "Frozen model")} · {assets.LOCK[:8]}</a> · <a href="{REPO}/blob/main/tools/evidence/SENSOR_GAP.md">{pair("코드와 전체 결과", "Code and all results")}</a></li>
</ol></section></article>"""


def render():
    _, base, transfer = assets.public()
    dev = base["loo"]
    test = transfer["transfer"]
    d2 = pair("2형 · 내부 검증", "Type 2 · Cross-validation")
    d1 = pair("1형 · 고정 후 시험", "Type 1 · Held-out test")
    c = test["all"]["contrasts"]["updated_vs_simple"]
    a, b = c["interval"]
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>두 혈당계의 차이를 미리 알 수 있을까? · Glucose device agreement · Human Worldmodel</title>
<style>{CSS}{CS}</style>
</head>
<body>
<input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">← HWM Research</a><label for="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>
<header>
<div class="kicker">50 &nbsp; / &nbsp; {pair("연구 초안 · 채혈과 센서", "RESEARCH DRAFT · METER AND SENSOR")}</div>
<h1>{TITLE}</h1>
<p>{pair("손끝 채혈계와 연속혈당 센서는 같은 시각의 기록에서도 값이 다릅니다. 새 채혈 결과를 보기 전에 그 차이를 예측했습니다. 시험군 10명 중 8명은 앞선 오차를 반영하자 고정 모델보다 오차가 줄었습니다.", "A fingerstick meter and a glucose sensor can disagree even in the same time slot. We predicted the gap before seeing each new meter result. Learning from earlier errors helped 8 of 10 people in the test group compared with a fixed model.")}</p>
<div class="note">{pair("상하이 단일 자료원의 후향 분석입니다. 정확한 채혈 시각과 실제 혈당을 확인할 수 없어 치료 결정에 사용할 수 없습니다.", "A retrospective study of one Shanghai release. Exact sampling times and true blood glucose are unknown. Do not use for treatment decisions.")}</div>
<div class="links"><a href="../?lang=auto#world/calibration/devices">{pair("측정 구간별로 비교", "Explore the comparisons")} ↗</a>
<a href="../?lang=auto#world/calibration/tissue">{pair("3D에서 혈액과 조직액 보기", "See blood and tissue in 3D")} ↗</a></div>
</header>
<section class="scores">
<div class="axis-legend">{pair("차이 예측의 평균 절대오차(MAE) · 같은 눈금 0~35 mg/dL · 짧을수록 정확합니다.", "Mean absolute error (MAE) in the predicted gap · Common scale from 0 to 35 mg/dL · Shorter is better.")}</div>
<div class="figures">{bars("01", d2, dev)}{bars("02", d1, test)}</div>
<p class="guide">{pair("시험 전에 정한 주 비교는 1형에서 고정 모델에 이전 오차를 더한 효과입니다. 평균 오차가 29% 줄었습니다. 이는 채혈 기록이 있는 시점의 차이를 맞힌 결과로, 임의 시각의 혈당 예측으로 확대할 수 없습니다.", "The prespecified primary test added past errors to the fixed model in type 1. Mean error fell by 29%. The result concerns the gap when a check was recorded. It does not establish glucose accuracy at arbitrary times.")}</p>
<h2>{pair("이전 차이만 더해도 비슷할까?", "How far can past gaps alone take us?")}</h2>
<p>{pair("단순한 방법도 효과가 컸습니다. 1형에서는 보정 모델이 이 기준보다 10명 모두에서 개선됐습니다.", "The simple update already helped considerably. For type 1, the updated model improved on it for all ten people.")} <strong class="win">Δ {signed(c["delta"])} mg/dL</strong> · 95% [{signed(a)}, {signed(b)}]</p>
<div class="comparisons">{groups(d2, dev)}{groups(d1, test)}</div>
<p class="guide">{pair("Δ는 보정 모델 오차에서 이전 차이만 쓴 오차를 뺀 값입니다. 음수면 개선입니다. 이전값은 30분 이상 지난 측정 쌍입니다. 15분 동안 분당 1 mg/dL 이상 오르거나 내리면 상승·하강으로 분류했습니다.", "Δ subtracts the past-gaps error from the updated model’s error. Negative means better. A prior check must be at least 30 minutes old. Rising and falling require a change of at least 1 mg/dL per minute over 15 minutes.")}</p>
<p class="decision">{pair("예외는 1형의 빠른 상승 구간입니다. 9명의 28쌍에서 보정 모델 오차는 22.03, 단순 방법은 20.68 mg/dL였습니다. 이 작은 표본으로 개인의 반응을 단정할 수 없습니다.", "There was a reversal during rapid rises in type 1. Across 28 pairs from nine people, the updated model scored 22.03 versus 20.68 mg/dL for the simpler method. This small sample cannot establish an individual response.")}</p>
</section>
{methods(dev, test)}
</main>
<footer><a href="./index.html">← {pair("연구 노트", "Research index")}</a><a href="../?lang=auto#world/calibration">Human Worldmodel · 3D ↗</a></footer>
</body>
</html>
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    out = render()
    if parser.parse_args().write:
        PAGE.write_text(out, encoding="utf-8")
    elif not PAGE.is_file() or out != PAGE.read_text(encoding="utf-8"):
        raise SystemExit("Regenerate sensor-gap.html with --write")


if __name__ == "__main__":
    main()
