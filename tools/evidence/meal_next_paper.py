"""Generate the two-language, offline one-step study from aggregate results."""

from __future__ import annotations

import argparse

if __package__:
    from . import meal_next_assets as assets
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    import meal_next_assets as assets
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p

PAGE = assets.m.ROOT.parents[1] / "docs/research/meal-next.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
WEB = "https://yj-yu.github.io/human-worldmodel/"
SITE = "?lang=auto#world/calibration/meals/next"
TITLE = p(
    "다음 15분, 센서와 손끝 혈당은 같은 답을 줄까?",
    "Do sensor and fingerstick readings reward the same forecast?",
)
NAMES = {
    "local": p("개인 보정", "Local fit"),
    "hold": p("값 유지", "Hold last"),
    "pooled": p("공통 학습", "Population"),
    "trend": p("추세 ½", "Half-trend"),
}
LABELS = {
    "sensor": p("다음 센서", "Next CGM"),
    "meter": p("손끝 혈당", "Fingerstick"),
    "meter_minus_sensor": p("두 차이의 차", "Contrast"),
}
OFFSETS = {"-15": "early", "0": "on", "15": "late"}
THEME = """
header{max-width:1160px}
header p{max-width:1040px}
.flow{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin:14px 0}
.flow b{font-weight:bold;font-size:1.05rem;color:#184852;display:block}
.flow div{background:#e4eee8;border-top:3px solid var(--teal);padding:10px}
.flow small{font-size:.81rem;margin-bottom:3px}
.estimate{min-height:58px}
.forests figure{--first:118px;--last:144px;padding:18px}
figcaption small{font-size:.88rem;font-weight:normal;letter-spacing:0;margin:3px 0 9px}
.plot{height:52px}
.value small{font-size:.8rem}
.axis{font-size:.79rem}
.legend{margin:13px 0}
.tables{grid-template-columns:repeat(2,minmax(0,1fr))}
table{font-size:.88rem}
th,td{padding:10px 8px}
th[scope=row]{font-weight:500}
tbody tr:first-child>*{font-weight:bold;color:var(--teal)}
.box{border-left:4px solid var(--teal);background:#e8f0eb;padding:11px 16px;margin:18px 0;font-size:.97rem}
article h2{margin:15px 0}
article .kicker{margin-top:26px}
h3{letter-spacing:-.02em;margin:.9em 0 .28em;font-size:1.17rem}
.picker{padding-top:12px}
.picker label{padding:6px 12px}
#early:checked~.picker [for=early],#on:checked~.picker [for=on],#late:checked~.picker [for=late]{color:white;background:var(--teal)}
#early:focus-visible~.picker [for=early],#on:focus-visible~.picker [for=on],#late:focus-visible~.picker [for=late]{outline:3px solid var(--orange);outline-offset:4px}
#early:checked~.clock .early,#on:checked~.clock .on,#late:checked~.clock .late{background:#d6e9e0;box-shadow:inset 4px 0 var(--teal)}
.clock .read{display:none}
#early:checked~.clock .read.early,#on:checked~.clock .read.on,#late:checked~.clock .read.late{display:block}
.read{padding:10px 13px;font-size:.94rem;font-variant-numeric:tabular-nums}
.clock .tables{margin:8px 0}
.clock th,.clock td{font-size:.84rem}
.clock tbody tr:first-child>*{color:inherit;font-weight:inherit}
.clock caption{font-size:.92rem}
.clock thead th{white-space:normal}
.source{font-size:.87rem;color:var(--dim)}
.refs{padding-left:1.2em}
.print-only{display:none}
@media(max-width:1030px){
 .tables{grid-template-columns:1fr;gap:13px}
}
@media(max-width:620px){
 .forests figure{--first:0;--last:0;padding:12px}
 .plot{height:32px}
 .legend{display:flex;flex-wrap:wrap;gap:5px 17px}
 .legend>span{width:100%;text-align:center}
 .flow{grid-template-columns:1fr 1fr}
 .flow div{padding:7px 9px}
 .value small{font-size:.72rem}
 table,.clock th,.clock td{font-size:clamp(11.5px,3.3vw,14px)}
 th,td{padding:9px 3px}
 thead th{white-space:normal}
 .picker label{padding:6px 10px}
}
@media(max-width:352px){
 .flow b{font-size:.92rem}
 .flow small{font-size:.72rem}
 th,td{padding:7px 1px}
 table,.clock th,.clock td{font-size:11px}
 .picker label{padding:6px}
}
@media print{
 :root{line-height:1.44;font-size:10.6pt}
 .text p{font-size:10.4pt}
 body{print-color-adjust:exact}
 header{padding-bottom:0}
 header p{font-size:11pt}
 h1{font-size:22pt}
 .flow{margin:10px 0;grid-template-columns:repeat(4,minmax(0,1fr))}
 .flow div{padding:6px}
 .forests,.tables{grid-template-columns:repeat(2,minmax(0,1fr));gap:13px;margin:10px 0}
 .forests figure{--first:86px;--last:100px;padding:10px}
 .estimate{min-height:45px}
 .plot{height:42px}
 .plot:before{border-color:#7a918b}
 .guide,.legend,.axis{font-size:9pt}
 .legend{margin:10px 0}
 figcaption{font-size:12pt}
 figcaption small{font-size:9pt}
 .value small{font-size:8pt}
 table,.clock th,.clock td{font-size:9pt}
 th,td{padding:6px 3px}
 .box{margin:12px 0;padding:7px 11px}
 article .kicker{margin-top:12px}
 article h2{margin:12px 0 4px;font-size:17pt}
 .print-only{display:block}
 .print-only a,.source a,.refs a{text-decoration:underline;color:#005449}
 .online,.clock .read{display:none!important}
 #early:checked~.clock .early,#on:checked~.clock .on,#late:checked~.clock .late{background:inherit;box-shadow:none}
 .text{gap:20px}
 .refs{font-size:9.2pt}
 .source{font-size:9pt}
}
"""


def sign(v):
    return f"{v:+.2f}".replace("-", "−")


def interval(v):
    lo, hi = v["interval"]
    return f"{sign(v['difference'])} [{sign(lo)}, {sign(hi)}]"


def row(label, stats, limit):
    a, b = stats["interval"]
    value = stats["difference"]
    if not -limit <= a <= value <= b <= limit:
        raise ValueError("A comparison exceeds the plotting limits")
    left = 50 + 50 * a / limit
    width = 50 * (b - a) / limit
    center = 50 + 50 * value / limit
    return f"""<div class="estimate {"gain" if value < 0 else "loss"}">
    <div class="site"><b>{label}</b></div>
    <div class="plot" aria-hidden="true"><i style="left:{left:.3f}%;width:{width:.3f}%"></i><b style="left:{center:.3f}%"></b></div>
    <div class="value"><b>{sign(value)}</b><small>[{sign(a)}, {sign(b)}]</small></div></div>"""


def forest(title, subtitle, rows):
    return f"""<figure><figcaption>{title}<small>{subtitle}</small></figcaption>{rows}
    <div class="axis" aria-hidden="true"><span>−5</span><span>0</span><span>+5</span></div></figure>"""


def group_label(site, res):
    n, k = res["people"], res["series"]
    return f"{site} · " + p(f"{n}명 {k}끼", f"{n} people, {k} meals")


def meals(site, res):
    rows = "".join(
        row(NAMES[k], res["paired"]["local_vs_" + k]["mae"], 5)
        for k in ("hold", "pooled", "trend")
    )
    return forest(
        group_label(site, res),
        p(
            "개인 보정 오차에서 아래 방법의 오차를 뺀 값",
            "Local MAE minus MAE of each method below",
        ),
        rows,
    )


def table(site, res):
    body = ""
    for k, label in NAMES.items():
        s = res["methods"][k]
        body += f'<tr><th scope="row">{label}</th><td>{s["mae"]:.2f}</td><td>{sign(s["bias"])}</td><td>{s["coverage"]:.1%}</td><td>{s["width"]:.1f}</td></tr>'
    return f"""<table><caption>{site} · {p("시점별 90% 예측 구간", "90% intervals per step")}</caption>
    <thead><tr><th>{p("방법", "Method")}</th><th>MAE</th><th>{p("편향", "Bias")}</th><th>{p("포함률", "Cover")}</th><th>{p("폭", "Width")}</th></tr></thead><tbody>{body}</tbody></table>"""


def device_title(group):
    return "Shanghai · " + p(group[1] + "형 당뇨", "Type " + group[1] + " diabetes")


def devices(group, obs):
    n, k = obs["people"], obs["checks"]
    rows = "".join(row(label, obs[key], 5) for key, label in LABELS.items())
    return forest(
        device_title(group),
        p(f"{n}명 · 동일 행 {k:,}건", f"{n} people · {k:,} paired rows"),
        rows,
    )


def clock_table(group, values):
    n = values["0"]["checks"]
    body = ""
    for offset, mode in OFFSETS.items():
        v = values[offset]
        title = {"-15": "−15", "0": "0", "15": "+15"}[offset]
        body += (
            f'<tr class="{mode}"><th scope="row">{title} {p("분", "min")}</th>'
            + "".join(f"<td>{sign(v[k]['difference'])}</td>" for k in LABELS)
            + "</tr>"
        )
    return f"""<table><caption>{device_title(group)} · {p(f"{n:,}건", f"{n:,} checks")}</caption>
    <thead><tr><th>{p("시차", "Offset")}</th>{"".join("<th>" + v + "</th>" for v in LABELS.values())}</tr></thead>
    <tbody>{body}</tbody></table>"""


def sensitivity(z):
    choices = [
        ("early", p("15분 전", "−15 min")),
        ("on", p("같은 시각", "Same row")),
        ("late", p("15분 후", "+15 min")),
    ]
    radios = "".join(
        f'<input type="radio" name="time" id="{k}"'
        + (" checked" if k == "on" else "")
        + ">"
        for k, _ in choices
    )
    labels = "".join(f'<label for="{k}">{label}</label>' for k, label in choices)
    options = ""
    for key, mode in OFFSETS.items():
        first, second = (
            interval(z[g]["alignment"][key]["meter"]) for g in ("T1DM", "T2DM")
        )
        options += f'<p class="read {mode}">{p("손끝 혈당에 대한 오차 차이와 95% 구간", "MAE differences against fingerstick readings with 95% intervals")} · {p("1형", "Type 1")} {first} &nbsp; / &nbsp; {p("2형", "Type 2")} {second} mg/dL</p>'
    return f"""{radios}
    <div class="picker"><b>{p("센서 예측의 목표 시각", "CGM target time")}</b>{labels}</div>
    <div class="clock"><div class="tables">{"".join(clock_table(g, z[g]["alignment"]) for g in ("T1DM", "T2DM"))}</div>{options}</div>"""


def paired(z):
    sh = z["shanghai"]
    bath = z["bath"]
    return f"""<article id="devices">
    <div class="kicker">02 &nbsp; / &nbsp; {p("다른 기기로 채점한 결과", "CHANGING THE MEASUREMENT")}</div>
    <h2>{p("예측값은 그대로 두고 채점 기준을 바꿨습니다", "One forecast, two ways to score it")}</h2>
    <p>{p("상하이의 하루 전체에서 15분 간격이 정확한 기록을 찾았습니다. 이 중 다음 연속혈당측정기(CGM) 값과 손끝 혈당이 같은 행에 있는 3,497건을 두 번 채점했습니다. 매번 개인 보정의 평균 절대오차에서 마지막 센서값 유지의 오차를 뺐습니다.", "We looked throughout the day for exact 15-minute steps in Shanghai. On 3,497 rows with both a continuous glucose monitor (CGM) value and a fingerstick value, we scored the same forecast twice. Each comparison is local MAE minus MAE from holding the latest CGM value.")}</p>
    <p class="guide">{p("첫 줄은 다음 센서, 둘째 줄은 손끝 혈당이 기준입니다. 셋째 줄은 둘째에서 첫째를 뺀 값입니다. 양수이면 손끝에서 보정 효과가 더 작습니다. 단위는 mg/dL이며 가로선은 95% 구간입니다.", "The first two rows use different targets. The contrast subtracts the first row from the second. A positive contrast means less benefit against fingerstick readings. Bars show 95% intervals in mg/dL.")}</p>
    <div class="forests">{"".join(devices(g, sh[g]["same_row"]) for g in ("T1DM", "T2DM"))}</div>
    <div class="box">{p("1형 당뇨군 10명은 모두 센서 오차가 줄고 손끝 혈당 오차가 늘었습니다. 2형에서는 손끝 혈당 오차 차이가 거의 없었습니다. 손끝 측정이 있는 시점은 특정 상황에 몰릴 수 있습니다.", "All ten people with type 1 diabetes had lower CGM error and higher fingerstick error. For type 2 diabetes the average change in fingerstick error was close to zero. Times with fingerstick checks may be selective.")}</div>
    <h3>{p("손끝 측정 시각이 15분 어긋났다면?", "What if the clocks differ by 15 minutes?")}</h3>
    <p>{p("자료의 시각은 센서 기준입니다. 손끝 측정 시각은 따로 알 수 없습니다. 추가 분석에서 앞뒤 예측이 모두 있는 행만 남기고 손끝 값은 고정한 채 센서 목표 시각을 옮겼습니다.", "Recorded times refer to CGM. The exact fingerstick times are unknown. In a follow-up analysis we kept rows with forecasts on both sides and moved the CGM target time while keeping each fingerstick value fixed.")}</p>
    {sensitivity(sh)}
    <p class="guide">{p("+15분 예측은 손끝 값이 적힌 행의 센서값을 이미 사용합니다. 이 분석으로 정확한 시차나 혈당 예측력을 알아낼 수 없습니다.", "The +15 forecast already uses the CGM value on the meter row. This check cannot identify the true offset or establish blood glucose forecasting accuracy.")}</p>
    <h3>{p("별도 교차시험에서 확인한 기기 차이", "An additional crossover study")}</h3>
    <p>{p(f"배스 15명의 105회 방문에는 이전 하루 기록이 없어 직전 추세의 절반을 더하는 규칙만 값 유지와 비교했습니다. 525개 시점에서 센서 오차 차이는 {sign(bath['sensor']['difference'])}, 손끝 오차 차이는 {sign(bath['meter']['difference'])}, 두 차이의 차는 {interval(bath['meter_minus_sensor'])} mg/dL였습니다. 이 비교는 개인 보정 모형을 평가하지 않습니다.", f"The Bath crossover lacked the earlier day. We compared half-trend with holding CGM on 525 checks from 15 people and 105 visits. MAE differences were {sign(bath['sensor']['difference'])} for CGM and {sign(bath['meter']['difference'])} for fingersticks, with contrast {interval(bath['meter_minus_sensor'])} mg/dL. This comparison does not evaluate the local fit.")}</p>
    </article>"""


def horizon_table(d):
    lines = ""
    for k, label in {
        "local": NAMES["local"],
        "recursive": p("측정 갱신 없음", "Without new readings"),
        "hold": NAMES["hold"],
        "pooled": NAMES["pooled"],
        "trend": NAMES["trend"],
    }.items():
        values = "".join(f"<td>{v:.2f}</td>" for v in d["methods"][k]["point_mae"])
        lines += f'<tr><th scope="row">{label}</th>{values}</tr>'
    return f"""<table class="points"><caption>Duke · {p("식후 시각별 평균 절대오차", "MAE by time after the meal")} (mg/dL)</caption>
    <thead><tr><th>{p("방법", "Method")}</th><th>+75</th><th>+90</th><th>+105</th><th>+120</th></tr></thead><tbody>{lines}</tbody></table>"""


def method(dev, ext, z):
    duke = ext["duke"]
    d = duke["all"]
    a = interval(d["paired"]["local_vs_others"]["mae"])
    b = interval(duke["shift"]["local"])
    lo, hi = z["duke"]["local_vs_hold"]
    return f"""<article id="method">
    <div class="kicker">03 &nbsp; / &nbsp; {p("방법과 한계", "METHODS AND LIMITATIONS")}</div>
    <h2>{p("개인 기록에서 무엇을 배웠나?", "What did the earlier day add?")}</h2>
    <div class="text"><section><h3>{p("15분씩 한 칸 앞으로", "One step at a time")}</h3>
    <p>{p("첫 예측은 식후 30·45·60분 센서값을 사용합니다. 각 시각까지 5분 안에 들어온 마지막 값입니다. 최근 두 번의 변화와 직전 하루 중앙값에서 벗어난 정도에 가중치를 줍니다. 브르노 식사에서 세 계수를 학습한 뒤 각 사람의 이전 기록으로 조정합니다.", "The first forecast uses the last CGM reading in each five-minute window ending at 30, 45 and 60 minutes. Three fitted coefficients weight the last two changes and the gap from the earlier median. We fit them on Brno meals and adapt them with each person’s prior readings.")}</p>
    <p>{p("식전 하루에서 마지막 15분을 제외한 95개 구간 중 76개 이상이 필요합니다. 네 구간이 연속된 묶음이 32개 이상인 경우에만 공통 계수 쪽으로 제약을 둔 회귀를 한 번 풉니다. 현재 식사 결과는 이 학습에 쓰지 않습니다.", "We omit the final premeal quarter hour and require 76 of 95 prior bins. With at least 32 complete overlapping sets of four, we fit once by ridge regression toward the population coefficients. No outcomes from the current meal enter this adaptation.")}</p>
    <h3>{p("새로 들어온 값의 역할", "How much do updates matter?")}</h3>
    <p>{p(f"듀크에서 60분 이후 측정값 대신 직전 예측을 넣으면 오차가 {d['methods']['recursive']['mae']:.2f} mg/dL였습니다. 이 경우 최대 60분 앞을 내다봐야 합니다. 같은 15분 예측에서 입력 세 개를 5분씩 앞당기면 오차가 {b} mg/dL 변했습니다.", f"In Duke, feeding back predictions after minute 60 produced MAE of {d['methods']['recursive']['mae']:.2f} mg/dL. This requires forecasting up to an hour ahead. On the 15-minute task, using inputs five minutes older changed local MAE by {b} mg/dL.")}</p>
    </section><section>
    <h3>{p("사람을 분리한 검증", "Holding out people")}</h3>
    <p>{p(f"브르노에서 직전 하루가 있는 597끼 중 {dev['flow']['incomplete_grid']}끼는 일부 시점이 비어 제외했습니다. 참여자를 여섯 묶음으로 나누어 네 묶음에서 학습하고 한 묶음에서 구간을 보정한 뒤 남은 묶음에서 평가했습니다. 전체 자료로 다시 학습한 뒤 듀크에 적용했습니다.", f"Of 597 Brno meals with a prior day, {dev['flow']['incomplete_grid']} lacked complete checkpoints. We rotated through six participant groups, training on four, calibrating intervals on one and evaluating on one. We refit on all Brno participants before transfer to Duke.")}</p>
    <p>{p(f"사람마다 식사 오차를 평균한 뒤 같은 비중을 주고, 예측값을 고정해 사람 단위로 10,000회 복원 추출했습니다. 듀크에서 한 명씩 제외했을 때 주 비교 결과는 {sign(lo)}에서 {sign(hi)} mg/dL 사이였습니다.", f"We averaged meals within person and weighted participants equally. Percentile intervals use 10,000 paired participant resamples conditional on the fits. Omitting one Duke participant at a time gave primary differences from {sign(lo)} to {sign(hi)} mg/dL.")}</p>
    <h3>{p("개인 특성이라고 단정하기 어려운 이유", "Is the gain specific to one person?")}</h3>
    <p>{p(f"다른 듀크 참여자의 계수 평균을 대신 넣은 결과와 비교하면 본인 계수의 오차 차이는 {a} mg/dL였습니다. 다른 사람의 기록 시점이 더 늦을 수 있어 해석용으로만 씁니다. 대상 선정은 주변 식사와 이후 기록 유무에 영향을 받습니다.", f"Using one’s own coefficients versus the mean from other Duke participants gave a difference of {a} mg/dL. Other records may occur later, so this is a retrospective check only. Surrounding meals and follow-up availability affect selection.")}</p>
    </section></div>
    {horizon_table(d)}
    <p class="box">{p("이전에 살펴본 공개 자료입니다. 새 분석 계획과 학습 결과를 차례로 고정했습니다. 기기 시차와 배스 분석은 첫 결과를 본 뒤 추가했습니다. 임상적으로 검증된 예측이나 치료 효과를 의미하지 않습니다.", "These public datasets were previously examined. We recorded the new plan and froze the development fit before transfer. The timing and Bath analyses followed the first results. These findings cannot establish clinical accuracy or treatment effects.")}</p>
    <ol class="refs">
    <li>Saclova et al. <a href="https://doi.org/10.13026/hv8f-3w60">BUT CGM v1.0.0</a>, PhysioNet · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. {p("단위 변환, 식사 정렬, 학습과 구간 보정.", "Unit conversion, meal alignment, fitting and calibration.")}</li>
    <li>Contains information from Cho, Kim, Bent &amp; Dunn. <a href="https://doi.org/10.13026/aw6y-fc44">BIG IDEAs Lab v1.1.3</a>, PhysioNet · <a href="https://opendatacommons.org/licenses/by/1-0/">ODC Attribution 1.0</a>.</li>
    <li>Jinhao Zhu. <a href="https://doi.org/10.6084/m9.figshare.20444397.v3">ShanghaiT1DM &amp; ShanghaiT2DM v3</a>, Figshare · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. <a href="https://doi.org/10.1038/s41597-023-01940-7">Scientific Data</a>. {p("시각 정렬 및 기기별 오차 집계.", "Aligned times and aggregated errors by device.")}</li>
    <li>Javier Gonzalez. <a href="https://doi.org/10.17632/3m82byt9s3.1">Bath v1</a>, Mendeley Data · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. <a href="https://doi.org/10.1016/j.ajcnut.2025.02.024">Hutchins et al.</a> {p("단위 변환 및 짝지은 시점 분석.", "Unit conversion and paired comparisons.")}</li>
    </ol>
    <p class="source"><a href="{REPO}/blob/{assets.m.PLAN}/tools/evidence/MEAL_NEXT_PLAN.md">{p("분석 계획", "Analysis plan")}</a> &nbsp; / &nbsp; <a href="{REPO}/tree/{assets.clock.transfer.LOCK}/tools/evidence">{p("학습 시점 코드", "Frozen fit")}</a> &nbsp; / &nbsp; <a href="{REPO}/blob/{assets.clock.PLAN}/tools/evidence/MEAL_NEXT_CLOCK_PLAN.md">{p("추가 분석", "Follow-up plan")}</a> &nbsp; / &nbsp; <a href="{REPO}/blob/main/tools/evidence/MEAL_NEXT.md">{p("재현 방법", "Reproduce")}</a></p>
    </article>"""


def render():
    _, dev, ext, z = assets.load()
    b, d = dev["all"], ext["duke"]["all"]
    local = d["methods"]["local"]["mae"]
    hold = d["methods"]["hold"]["mae"]
    pooled = d["methods"]["pooled"]["mae"]
    primary = d["paired"]["local_vs_hold"]["mae"]
    key = d["paired"]["local_vs_pooled"]["mae"]
    run = "".join(
        f"<div><small>{p('입력 시점 → 예측', 'Read → Predict')}</small><b>+{at} → +{at + 15} {p('분', 'min')}</b></div>"
        for at in assets.m.ISSUES
    )
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>15분 후 센서 예측 · Next CGM reading · Human World Model</title>
<style>{CSS}{THEME}</style>
</head>
<body>
<input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>
<header>
<div class="kicker">56 &nbsp; / &nbsp; {p("연구 초안 · 식사 709끼와 별도 기기 비교 3,497건", "RESEARCH DRAFT · 709 MEALS AND A SEPARATE STUDY OF 3,497 PAIRED READINGS")}</div>
<h1>{TITLE}</h1>
<p>{p(f"식후에 새 센서값이 들어올 때마다 15분 뒤 값을 예측했습니다. 듀크 14명의 131끼에서 평균 절대오차(MAE)는 직전 하루로 보정하면 {local:.2f}, 마지막 값을 유지하면 {hold:.2f}, 공통 계수만 쓰면 {pooled:.2f} mg/dL였습니다.", f"After a meal, each new sensor reading informed a 15-minute forecast. On 131 Duke meals in 14 people, mean absolute error (MAE) was {local:.2f} mg/dL after fitting to the prior day, {hold:.2f} for holding the latest reading and {pooled:.2f} with population coefficients.")}</p>
<div class="note">{p("별도 상하이 자료에서 같은 예측을 손끝 혈당으로 채점하자 센서에서 보인 이득이 사라졌습니다. 건강 판단에는 사용할 수 없습니다.", "In a separate Shanghai study, the sensor advantage disappeared when we scored the same forecasts against fingerstick readings. Unsuitable for health decisions.")}</div>
<div class="links"><a href="../{SITE}">{p("3D에서 재생", "Replay in 3D")} ↗</a><a href="#devices">{p("기기 비교와 측정 시차", "Device and timing checks")} ↓</a><a href="./meal-path.html">{p("60분에 고정한 이전 예측", "Earlier fixed forecast")} →</a></div>
</header>
<div class="flow">{run}</div>
<p class="guide">{p("각 예측을 다음 측정값으로 채점한 뒤 새 예측을 만듭니다. 4개 시점의 오차를 한 끼 단위로 평균했습니다. 가로선은 참여자별 차이로 구한 95% 구간입니다.", "We scored each prediction before issuing another. We averaged four errors per meal. Lines show 95% intervals from paired differences across people.")}</p>
<div class="legend"><b>← {p("개인 보정 오차가 작음", "Lower local error")}</b><span>Δ MAE · mg/dL</span><strong>{p("개인 보정 오차가 큼", "Higher local error")} →</strong></div>
<div class="forests">{meals("Duke", d)}{meals("Brno", b)}</div>
<div class="box">{p(f"주 비교에서 개인 보정은 듀크 14명 중 {primary['improved']}명의 오차를 줄였습니다. 값 유지 대비 차이 {interval(primary)} mg/dL의 구간에 0이 들어가므로 화면은 값 유지로 시작합니다. 공통 학습 대비 차이는 {interval(key)} mg/dL였습니다.", f"Local fitting reduced error in {primary['improved']} of 14 Duke participants versus holding the latest value. The primary difference of {interval(primary)} mg/dL has an interval spanning zero, so the demo starts with hold. The difference versus population fitting was {interval(key)} mg/dL.")}</div>
<div class="tables">{table("Duke", d)}{table("Brno", b)}</div>
<p class="guide">{p("편향은 예측에서 측정값을 뺀 평균입니다. 오차·편향·평균 폭의 단위는 mg/dL입니다. 포함률은 한 시점씩 계산합니다. 추세 ½은 직전 변화의 절반을 마지막 값에 더합니다.", "Bias is the mean forecast minus measurement. Errors, bias and mean width use mg/dL. Coverage is per step. Half-trend adds half the previous change to the last reading.")}</p>
<div class="print-only source"><a href="{WEB}research/meal-next.html">{p("웹에서 측정 시차 비교", "Explore timing online")}</a> &nbsp; / &nbsp; <a href="{WEB}{SITE}">{p("3D 실험 열기", "Open the 3D experiment")}</a></div>
{paired(z)}
{method(dev, ext, z)}
</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="../{SITE}">Human World Model · 3D ↗</a></footer>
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
        raise SystemExit("Regenerate meal-next.html")
