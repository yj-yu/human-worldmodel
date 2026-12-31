"""Generate a script-free, bilingual account of timed recovery forecasts."""

from __future__ import annotations

import argparse
import math

if __package__:
    from . import cooldown_assets as assets
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    import cooldown_assets as assets
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p

PAGE = assets.m.ROOT / "docs/research/cooldown.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
SITE = "../?lang=auto#world/cooldown"
SOURCE = "bef0ba3cf80c5505cccfd0a57fdcc1a79013bd80"
RESULT = "87ba1ead0118029b8c9a3b91f1a18c4f6abb5cd1"
COVER = "e6ef11b84f74b6ec41bde97974fe39d4dd99b2b0"
BASE = f"{REPO}/blob/{SOURCE}/tools/evidence"
RULES = {
    "update": p("맥박 세 번", "Three pulses"),
    "netUpdate": p("맥박 신경망", "Pulse networks"),
    "context": p("맥박과 단계 이력", "Pulse + stage history"),
    "pressureUpdate": p("혈압 두 번", "Two pressures"),
    "pressurePulse": p("말기 혈압과 맥박", "End BP + pulse"),
    "pressureBoth": p("두 신호 모두", "All readings"),
}
STYLE = """
body{max-width:1250px;font-variant-numeric:tabular-nums}
header{padding-top:32px;max-width:1020px}
header p{max-width:940px}
h1{font-size:clamp(1.88rem,4.1vw,3.25rem)}
h3{font-size:1.08rem;line-height:1.35;margin:1em 0 .55em}
.kicker{letter-spacing:.09em}
.picker{padding:12px 0;gap:6px}
.picker b{font-size:.83rem;width:100px}
.picker label{font-size:.84rem;padding:6px 11px;border:1px solid #c2d6cc}
.panel{display:none;grid-template-columns:minmax(0,1.16fr) minmax(0,1fr);align-items:center;gap:20px 30px;background:white;border-bottom:1px solid var(--line)}
figcaption{font-size:1.31rem}
.panel small{margin:8px 0}
.panel svg{width:100%;display:block}
.panel .row{display:flex;gap:6px 16px;flex-wrap:wrap;align-items:baseline;justify-content:space-between}
.row strong{font-size:1.65rem;font-weight:600;color:var(--teal)}
.row span{line-height:1.34}
.row strong.up{color:var(--orange)}
.panel .key{display:flex;gap:8px 13px;font-size:.79rem;flex-wrap:wrap;justify-content:center}
.key i{width:10px;height:10px;display:inline-block;margin-right:5px}
.key .a{border:2px solid #a43d15}
.key .b{background:#007766;border-radius:50%}
.key .o{background:#153d57;transform:rotate(45deg)}
.key b{white-space:nowrap;font-weight:500}
.panel th:first-child{width:45%}
.caption, .guide{font-size:.87rem;color:var(--dim);line-height:1.52}
.box{border-left:4px solid var(--orange);background:#f5eae0;color:#5f311b;padding:.85em 1.1em;margin:1em 0;font-size:.94rem}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:25px;align-items:start;margin:16px 0}
.grid table{font-size:.87rem}
td,th{padding:9px 6px}
tr th:first-child{min-width:60px}
.large th:nth-child(2){text-align:right}
.bar{background:linear-gradient(to right,#b6ddd3 var(--size),#e9f3ee var(--size));border-radius:2px;font-weight:600;padding:4px 7px;display:block;text-align:right;min-width:88px}
.sub{font-size:.8rem;color:var(--dim)}
#stronger td:nth-child(3){font-weight:700;color:#883717}
#stronger tr>:nth-child(2),#stronger tr>:nth-child(3){width:29%}
#stronger th{white-space:normal}
#stronger td small{font-size:.72rem;font-weight:400}
.part{border-top:1px solid var(--teal);margin-top:40px}
.part h2{margin-top:25px}
.tags{display:flex;flex-wrap:wrap;gap:6px 18px;line-height:1.58;font-size:.85rem;margin:16px 0}
.refs{padding-left:1.4em}
.refs li{padding:.17em .4em}
.url{font-size:.8rem;word-break:break-all;margin-top:16px}
@media(max-width:1120px){
 .picker b{width:100%}
 .panel{gap:16px}
 .panel th:first-child{width:40%}
}
@media(max-width:870px){
 .grid,.panel{grid-template-columns:minmax(0,1fr)}
 .grid{gap:18px}
 .panel svg{max-width:550px;margin:auto}
 .picker label{font-size:.8rem;padding:7px 9px}
}
@media(max-width:595px){
 .picker{gap:5px}
 .picker label{padding:6px}
 .picker.loads{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));text-align:center}
 .picker.loads b{grid-column:1/-1;text-align:left}
 .picker.models{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));text-align:center}
 .picker.models b{grid-column:1/-1;text-align:left}
 .panel{padding:15px 10px}
 .panel .key{gap:5px 12px;font-size:.74rem}
 .panel figcaption{font-size:1.07rem}
 .panel .row strong{font-size:1.34rem}
 .grid table,.large{font-size:clamp(.7rem,3.3vw,.87rem)}
 th,td{padding:8px 4px}
 .large .bar{min-width:54px;padding-inline:3px}
 .large th{white-space:normal}
 #stronger td small{font-size:.64rem}
 .part{margin-top:25px}
 .box{font-size:.88rem}
}
@media(max-width:360px){
 .grid table,.large,.panel table{font-size:.69rem}
 th,td{padding-inline:2px}
 .panel{padding:13px 8px}
 .panel .key{gap:5px 9px;font-size:.68rem}
 .picker label{font-size:.75rem}
 .panel th:first-child{width:37%}
}
@media print{
 :root{font-size:10.4pt;line-height:1.44;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 body{padding:0}
 header{padding:0 0 14px}
 header p{font-size:11.1pt}
 h1{font-size:23pt}
 h2{font-size:16pt}
 h3{font-size:11.5pt}
 .part{margin:0;border-top:2px solid var(--teal);break-before:page}
 .part h2:first-child{margin-top:14px}
 .picker,.links,footer{display:none!important}
 table,.grid table,.large{font-size:8.6pt}
 .grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:17px;margin:10px 0}
 .panel{padding:12px 5px;grid-template-columns:minmax(0,1.12fr) minmax(0,1fr);gap:12px}
 figcaption{font-size:12pt}
 .panel table{font-size:8.5pt}
 .panel .key{font-size:8pt;gap:7px}
 .panel .row strong{font-size:14pt}
 .panel small,.sub{font-size:8.5pt}
 th,td{padding:6px 3px}
 th:first-child{line-height:1.32}
 caption{font-size:10pt}
 .caption,.guide,.tags,.refs{font-size:9.4pt}
 .box{font-size:10pt;padding:8px 12px}
 tr,figure,table,.grid,.box,h2,h3{break-inside:avoid}
 .url{font-size:9pt}
 .text p{font-size:10pt}
}
"""


def table(header, rows, caption="", attr=""):
    head = "".join(f'<th scope="col">{h}</th>' for h in header)
    data = "".join(
        f'<tr><th scope="row">{name}</th>'
        + "".join(f"<td>{v}</td>" for v in cells)
        + "</tr>"
        for name, *cells in rows
    )
    c = f"<caption>{caption}</caption>" if caption else ""
    return (
        f"<table {attr}>{c}<thead><tr>{head}</tr></thead><tbody>{data}</tbody></table>"
    )


def num(v, n=2, sign=False):
    return (format(v, ("+." if sign else ".") + str(n) + "f")).replace("-", "−")


def signed(v, n=2):
    return num(v, n, True)


def code(g):
    return f"test{g}"


def tag(g):
    return p("검사 " + str(g), "Test " + str(g))


def label(key):
    return (
        p("수축기압", "Systolic") if key.startswith("pressure") else p("맥박", "Pulse")
    )


def chart(g, unit, obs, early, a, b, *, use_observed):
    # Isolated markers remain distinguishable even when their means agree.
    values = [*obs, early, a, b]
    lo = 5 * math.floor((min(values) - 2) / 5)
    hi = 5 * math.ceil((max(values) + 2) / 5)

    def y(v):
        return round(213 - 170 * (v - lo) / (hi - lo), 2)

    colors = ["#153d57", "#a43d15", "#007766"]
    marks = []
    for i in range(5):
        value = lo + (hi - lo) * i / 4
        v = y(value)
        marks.append(
            f'<path d="M59 {v}H443" stroke="#dce5e0"/><text x="48" y="{v + 5}" text-anchor="end">{value:g}</text>'
        )
    for x, k in [(72, "E"), (234, "+50 s"), (428, "+110 s")]:
        marks.append(
            f'<path d="M{x} 38V220" stroke="#aebeb8" stroke-dasharray="3 5"/><text x="{x}" y="244" text-anchor="middle">{k}</text>'
        )

    def path(points, j):
        d = "L".join(f"{x} {y(v)}" for x, v in points)
        dash = ["", "7 6", "3 4"][j]
        marks.append(
            f'<path d="M{d}" fill="none" stroke="{colors[j]}" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="{dash}"/>'
        )

    path([(72, obs[0]), (234, obs[1]), (428, obs[2])], 0)
    path([(72, obs[0]), (224, early), (418, a)], 1)
    anchor = (234, obs[1]) if use_observed else (224, early)
    path([anchor, (438, b)], 2)
    for x, u in zip([72, 234, 428], obs, strict=True):
        marks.append(
            f'<path d="M{x} {y(u) - 7}l7 7-7 7-7-7Z" stroke="white" fill="{colors[0]}"/>'
        )
    for x, u in [(224, early), (418, a)]:
        marks.append(
            f'<rect x="{x - 5}" y="{y(u) - 5}" width="10" height="10" stroke="{colors[1]}" stroke-width="2.5" fill="white"/>'
        )
    marks.append(
        f'<circle cx="438" cy="{y(b)}" r="6.5" fill="{colors[2]}" stroke="white"/>'
    )
    return f"""<svg viewBox="0 0 482 260" role="img" aria-label="NHANES · {g} · {unit}">
    <g font-size="16" fill="#405c62"><text x="59" y="20">{unit}</text>{"".join(marks)}</g></svg>"""


def panel(g, test, plan, key):
    pressure = key.startswith("pressure")
    means, scores = test["means"], test["predictions"]
    unit = "mmHg" if pressure else "bpm"
    early = scores["pressureEarly" if pressure else "early"]
    initial = scores[
        "pressureInitial"
        if pressure
        else "netInitial"
        if key == "netUpdate"
        else "initial"
    ]
    latest = scores[key]
    delta = latest["mae"] - initial["mae"]
    obs = [means[j] for j in ("PQZ" if pressure else "EFY")]
    a, b = initial["mean"], latest["mean"]
    first = p("첫 예측", "Initial")
    updated = p("50초 보정", "Updated")
    seen = p("실측", "Observed")
    caption = f"{tag(g)} · {RULES[key]}"
    note = {
        "update": p(
            "앉은 상태와 운동 말기의 맥박에 50초 맥박을 더합니다.",
            "Add 50 s pulse to seated and late exercise pulse.",
        ),
        "netUpdate": p(
            "앉은 상태와 운동 말기의 맥박에 50초 맥박을 더합니다. 두 시점에 각각 신경망 세 개를 씁니다.",
            "Add 50 s pulse to seated and late pulse. Three networks predict at each issue time.",
        ),
        "context": p(
            "맥박 세 번 외에 나이, 체력, 부하와 앞 단계의 맥박까지 더합니다.",
            "Use three pulses plus age, fitness, workloads and earlier stage pulses.",
        ),
        "pressureUpdate": p(
            "운동 말기의 수축기압에 50초 수축기압을 더합니다.",
            "Add 50 s systolic pressure to the late exercise reading.",
        ),
        "pressurePulse": p(
            "말기 혈압과 맥박 세 번으로 예측합니다. 50초 혈압은 쓰지 않아 초록 선도 예측값에서 출발합니다.",
            "Use late pressure and three pulses. The green line starts at predicted pressure as 50 s pressure is withheld.",
        ),
        "pressureBoth": p(
            "말기와 50초 수축기압, 앉은 상태와 말기, 50초의 맥박을 모두 씁니다.",
            "Use late and 50 s pressures plus seated, late and 50 s pulses.",
        ),
    }[key]
    level = p("마지막 경사", "Final grade")
    tempo = f"{plan[1] * 1.609344:.2f} km/h"
    names = [p("평균", "Mean"), "+50 s", "+110 s"]
    rows = [
        (seen, num(obs[1], 1), num(obs[2], 1)),
        (first, num(early["mean"], 1), num(a, 1)),
        (updated, "—", num(b, 1)),
        (p("첫 MAE", "Initial MAE"), num(early["mae"]), num(initial["mae"])),
        (p("보정 MAE", "Updated MAE"), "—", num(latest["mae"])),
    ]
    return f"""<figure class="panel {code(g)} {key}">
    <div><figcaption>{caption}</figcaption>
    <small>n = {test["n"]} &nbsp; / &nbsp; {level} {plan[4]:g}% · {tempo}</small>
    {chart(g, unit, obs, early["mean"], a, b, use_observed=key != "pressurePulse")}
    <div class="key"><b><i class="o"></i>{seen}</b><b><i class="a"></i>{first}</b><b><i class="b"></i>{updated}</b></div></div>
    <div><div class="row"><b>{p("110초 MAE 변화", "Change in 110 s MAE")}</b>
    <strong class="{"up" if delta > 0 else "down"}">{signed(delta)} {unit}</strong></div>
    <small>{p("말기 실측 평균", "Late exercise mean")} {num(obs[0], 1)} {unit} · {label(key)}</small>
    {table(names, rows)}<small class="guide">{note}</small></div></figure>"""


def explore(data):
    entries = data["groups"]
    css = []
    radios = []
    parts = []
    for name, heading, values, chosen in (
        (
            "loads",
            p("보행 조건", "Protocol"),
            {code(g): tag(g) for g in entries},
            "test4",
        ),
        ("models", p("보정 방식", "Update"), RULES, "update"),
    ):
        labels = []
        for k, text in values.items():
            radios.append(
                f'<input type="radio" id="{k}" name="{name}" {"checked" if k == chosen else ""}>'
            )
            labels.append(f'<label for="{k}">{text}</label>')
            css.extend(
                [
                    f'#{k}:checked~.picker [for="{k}"]'
                    + "{background:var(--teal);color:white;border-color:var(--teal)}",
                    f'#{k}:focus-visible~.picker [for="{k}"]'
                    + "{outline:3px solid var(--orange);outline-offset:3px}",
                ]
            )
        parts.append(
            f'<div class="picker {name}"><b>{heading}</b>{"".join(labels)}</div>'
        )
    for g, group in entries.items():
        for key in RULES:
            css.append(
                f"#{code(g)}:checked~#{key}:checked~.{code(g)}.{key}" + "{display:grid}"
            )
            parts.append(panel(g, group, data["protocols"][int(g) - 1], key))
    return "\n".join(css), "\n".join(radios + parts)


def comparisons(scores):
    pulse = scores["pulse"]
    cuff = scores["cuff"]
    order = [
        ("initial", p("앉은 맥박과 말기", "Seated and late")),
        ("netInitial", p("같은 입력 · 신경망", "Same inputs · neural")),
        ("offsetF", p("50초 맥박 − 18", "50 s pulse − 18")),
        ("update", p("세 맥박 · 회귀", "Three pulses · ridge")),
        ("netUpdate", p("세 맥박 · 신경망", "Three pulses · neural")),
        ("context", p("단계 이력 추가", "Add stage history")),
    ]
    bp = [
        ("holdP", p("말기값 유지", "Keep late pressure")),
        ("pressureInitial", p("말기 혈압", "Late pressure")),
        ("offsetQ", p("50초 혈압 − 6", "50 s BP − 6")),
        ("pressurePulse", p("말기 혈압과 맥박", "Late BP + pulses")),
        ("pressureUpdate", p("두 혈압 · 회귀", "Two pressures")),
        ("pressureBoth", p("혈압과 맥박 모두", "All readings")),
    ]

    def measurements(values, labels, heading, unit):
        rows = []
        for k, name in labels:
            r = values[k]
            rows.append([name, num(r["mae"]), signed(r["bias"]), num(r["p90"], 1)])
        return table([unit, "MAE", p("편향", "Bias"), "P90"], rows, heading)

    head1 = p("맥박 · 1,177명", "Pulse · 1,177 people")
    head2 = p("수축기 혈압 · 1,120명", "Systolic · 1,120 people")
    pairs = [
        ("update-initial", p("세 맥박 − 처음 두 번", "Three pulses − first two")),
        ("update-offsetF", p("세 맥박 − 단순 차감", "Three pulses − constant shift")),
        (
            "netUpdate-update",
            p("세 맥박 신경망 − 회귀", "Three pulses, neural − ridge"),
        ),
        ("context-update", p("이력 회귀 − 세 맥박", "History − three pulses")),
        (
            "pressureUpdate-pressureInitial",
            p("두 혈압 − 말기 혈압", "Two pressures − late pressure"),
        ),
        (
            "pressureBoth-pressureUpdate",
            p("모든 값 − 두 혈압", "All readings − two pressures"),
        ),
    ]
    rows = []
    for key, name in pairs:
        s = scores["pairs"][key]
        lo, hi = s["interval"]
        rows.append(
            [name, signed(s["difference"]), f"{signed(lo)} … {signed(hi)}", s["win"]]
        )
    head = [
        p("비교", "Comparison"),
        "Δ MAE",
        p("95% 구간", "95% interval"),
        p("개선", "Improved"),
    ]
    return f"""<article class="part">
    <div class="kicker">02 &nbsp; / &nbsp; +110 s</div>
    <h2>{p("50초 값을 더하면 누구에게 도움이 될까?", "Who benefits from an extra reading?")}</h2>
    <p>{p("먼저 앉았을 때와 운동 말기의 맥박으로 110초 값을 예측했습니다. 50초 맥박을 추가하자 오차가 줄어든 사람은 754명, 커진 사람은 423명이었습니다. 수축기압은 말기와 50초 혈압을 모두 쓸 때 677명에서 오차가 줄었습니다.", "We first predicted pulse at 110 seconds from seated and late exercise pulse. Adding the first recovery pulse reduced error for 754 people and increased it for 423. Adding the first recovery cuff reading to late systolic pressure helped 677 people.")}</p>
    <div class="grid">{measurements(pulse, order, head1, "bpm")}{measurements(cuff, bp, head2, "mmHg")}</div>
    <p class="guide">{p("MAE는 개인별 절대오차의 평균, 편향은 예측에서 실측을 뺀 값의 평균, P90은 절대오차의 90백분위입니다. 정수 차감값은 학습 자료의 변화량 중앙값입니다.", "MAE averages absolute errors, bias averages forecast minus observation and P90 is the 90th percentile of absolute error. The fixed shifts use median changes in training.")}</p>
    <h3>{p("같은 사람의 예측을 비교했습니다.", "We compared predictions for the same people.")}</h3>
    {table(head, rows, attr='class="large"')}
    <p class="guide">{p("앞 네 줄은 맥박(bpm), 뒤 두 줄은 혈압(mmHg)입니다. 음수이면 앞 방법의 오차가 작습니다. 개선은 절대오차가 줄어든 사람 수입니다. 고정된 모델에 대해 사람 단위로 10,000회 쌍을 재표본한 백분위 구간입니다.", "The first four rows show pulse in bpm, the last two show pressure in mmHg. Negative favors the first method. Improved counts people with smaller absolute errors. Intervals use percentiles of 10,000 paired resamples of people with models fixed.")}</p>
    <p class="box">{p("같은 1,120명에서 맥박을 더하면 수축기압 오차가 0.42 mmHg 더 줄었습니다. 반대 방향으로 혈압을 더해 맥박을 예측한 차이는 −0.003 bpm이었으며 구간은 −0.024에서 +0.018까지였습니다.", "In the same 1,120 people, adding pulse reduced systolic error by another 0.42 mmHg. In the reverse direction, adding pressure to pulse prediction changed MAE by −0.003 bpm, with an interval from −0.024 to +0.018.")}</p>
    </article>"""


def coverage(scores):
    joint = scores["joint"]
    names = {
        "marginal": p("각각 90%", "90% each"),
        "bonferroni": p("각각 95%", "95% each"),
        "constant": p("공동 · 고정 척도", "Joint · fixed"),
        "scaled": p("공동 · 가변 척도", "Joint · scaled"),
    }
    rows = []
    for k, caption in names.items():
        s = joint[k]
        pct = 100 * s["coverage"]
        bar = f'<div class="bar" style="--size:{pct:.2f}%">{pct:.1f}%</div>'
        rows.append([caption, s["covered"], bar, num(s["area"], 0)])
    headers = [
        p("규칙", "Rule"),
        p("명", "Count"),
        p("동시 포함", "Both inside"),
        p("평균 면적", "Mean area"),
    ]
    support = scores["support"]

    def cell(r, unit):
        return (
            f"{num(r['mae'])} {unit}<small>n = {r['n']:,} · {r['coverage']:.1%}</small>"
        )

    caution = []
    for key, title in [
        ("initial", p("처음 두 맥박", "First two pulses")),
        ("update", p("세 맥박 회귀", "Three-pulse ridge")),
        ("netUpdate", p("세 맥박 신경망", "Three-pulse neural")),
        ("context", p("이력 포함", "With history")),
        ("pressureBoth", p("수축기압 · 모두", "Systolic · all readings")),
    ]:
        r = support[key]
        unit = "mmHg" if key == "pressureBoth" else "bpm"
        caution.append([title, cell(r["usual"], unit), cell(r["tail"], unit)])
    compare = [
        p("평균절대오차", "MAE"),
        p("기준 이내", "Within cutoff"),
        p("드문 조합", "Above cutoff"),
    ]
    return f"""<article class="part">
    <div class="kicker">03 &nbsp; / &nbsp; 1,120</div>
    <h2>{p("맥박과 혈압이 모두 범위 안에 든 사람", "Who landed inside both ranges?")}</h2>
    <p>{p("각 신호의 예측 범위가 90%를 목표로 해도 두 결과가 모두 들어온 비율은 80.1%였습니다. 맥박만 벗어난 사람은 99명, 혈압만 벗어난 사람은 106명, 둘 다 벗어난 사람은 18명이었습니다.", "With a 90% target per signal, just 80.1% of participants had both outcomes inside their ranges. Pulse alone missed for 99 people, pressure alone for 106, and both missed for 18.")}</p>
    {table(headers, rows, attr='class="large"')}
    <p class="guide">{p("맥박 회귀에는 맥박 세 번을, 혈압 회귀에는 여기에 혈압 두 번을 추가했습니다. 면적은 두 범위 폭의 곱이며 단위는 bpm × mmHg입니다. 공동 규칙은 척도로 나눈 두 절대오차 중 큰 값에 하나의 경계를 둡니다.", "These results pair three-pulse ridge with systolic regression using both pressures and three pulses. Area multiplies the spans in bpm and mmHg. Joint rules set one cutoff on the larger of the two scaled absolute errors.")}</p>
    <p class="box">{p("각각의 목표를 95%로 높이면 102명이 더 포함됐지만, 평균 면적이 53% 커졌습니다. 어떤 규칙도 두 값의 동시 포함률 90%에 도달하지 못했습니다.", "Two nominal 95% ranges included 102 more people and increased mean area by 53%. No rule reached 90% joint coverage.")}</p>
    <h2>{p("입력값의 조합이 드물면", "When the combination of inputs is unusual")}</h2>
    <p>{p("학습 때 본 조합들과의 차이는 모델별로 따로 계산했습니다. 입력 간 상관을 고려한 거리의 제곱이 학습 표본의 95백분위보다 큰 경우를 따로 모았습니다.", "For each model we flagged combinations whose squared distance from the training center exceeded the 95th percentile in training. The distance accounts for correlations between inputs.")}</p>
    {table(compare, caution, attr='id="stronger"')}
    <p class="guide">{p("작은 숫자는 해당 인원과 고정 폭 범위에 든 비율입니다. 맥박 세 번을 쓰는 회귀와 신경망은 같은 77명을 표시합니다. 입력이 달라지면 표시되는 사람도 바뀝니다. 이력 모델의 드문 조합에서는 50명 중 29명만 포함됐습니다.", "Small type shows the count and coverage of the fixed range. The two three-pulse models flag the same 77 people. Changing inputs changes the subset. The history range covered just 29 of its 50 flagged participants.")}</p>
    <p>{p("분석 전에 이 자료의 전반적인 오차를 이미 확인했습니다. 입력이 흔하더라도 개인의 정확도는 보장할 수 없으며, 드문 조합에 의학적 의미를 부여할 수도 없습니다.", "We had already seen overall errors on these data. A familiar input cannot guarantee individual accuracy. A rare combination has no medical interpretation here.")}</p>
    </article>"""


def methods():
    plans = [
        (assets.m.PLAN, "Plan"),
        (assets.scores.LOCK_COMMIT, "Fits"),
        (RESULT, "Point results"),
        (COVER, "Ranges"),
        (assets.support.PLAN, "Input plan"),
        (SOURCE, "Distances"),
    ]
    links = "".join(
        f'<a href="{REPO}/commit/{sha}">{title} · {sha[:8]}</a>' for sha, title in plans
    )
    docs = "".join(
        f'<a href="{BASE}/{path}">{title}</a>'
        for path, title in [
            ("COOLDOWN_PLAN.md", "Eligibility"),
            ("COOLDOWN_LOCK.md", "Training"),
            ("COOLDOWN.md", "Forecasts"),
            ("COOLDOWN_RANGES.md", "Coverage"),
            ("COOLDOWN_SUPPORT.md", "Unusual inputs"),
            ("cooldown_verify.py", "Verification"),
            ("cooldown_browser.py", "JS replay"),
        ]
    )
    return f"""<article class="part">
    <div class="kicker">04 &nbsp; / &nbsp; CDC · NCHS · NHANES</div>
    <h2>{p("어떻게 검증했나", "Study design and limitations")}</h2>
    <div class="text"><div>
      <h3>{p("검사와 사람", "Tests and participants")}</h3>
      <p>{p("미국 NHANES에서 선별 기준을 통과하고 트레드밀 검사를 마친 18–49세의 기록을 썼습니다. 2분 준비, 3분씩 두 단계, 평지에서 2 mph로 2분 더 걷는 검사입니다. 앞 단계 반응에 따라 다음 부하가 바뀔 수 있습니다.", "We used treadmill tests completed by screened NHANES participants aged 18–49. Two minutes of warm-up and two three-minute stages preceded two minutes walking at 2 mph on the level. Earlier responses could change later loads.")}</p>
      <p>{p("1999–2000년 1,031명으로 학습하고 2001–02년 1,193명으로 범위를 보정했습니다. 2003–04년 1,177명에게 평가했습니다. 혈압 세 값이 모두 있는 사람은 각 시기 975명, 1,130명, 1,120명이었습니다.", "We trained on 1,031 people in 1999–2000, calibrated ranges on 1,193 in 2001–02 and scored 1,177 in 2003–04. The respective subsets with three systolic readings numbered 975, 1,130 and 1,120.")}</p>
      <h3>{p("읽을 때의 주의점", "Scope")}</h3>
      <p>{p("이 프로젝트는 같은 조사 자료를 이전에도 사용했습니다. 새로운 외부 검증이 아닙니다. 표본 가중치와 조사 설계를 반영하지 않아 전체 인구로 일반화할 수 없습니다. 범위와 입력 거리 비교는 같은 평가 결과를 본 뒤 계획했습니다.", "The project had used these survey cycles before. The time split reuses known data. Unweighted analyses omit the survey design and cannot represent the population. We planned the range and input analyses after viewing earlier errors.")}</p>
    </div><div>
      <h3>{p("예측과 보정", "Models and calibration")}</h3>
      <p>{p("회귀는 표준화한 입력에 릿지 회귀를 적용했습니다. 신경망은 말기 대비 변화를 예측하며, 처음과 50초 시점에 각각 세 개의 망을 평균했습니다. 50초 값 자체는 회귀로 예측합니다. 이력 모델에는 나이, 검사 전 체력, 부하, 준비 및 1단계 맥박이 더 들어갑니다.", "Ridge used standardized inputs. Neural ensembles predicted change from late exercise and averaged three separate fits at each issue time. The 50 s forecast itself uses ridge. History adds age, pretest fitness, loads, warm-up and stage 1 pulse.")}</p>
      <p>{p("고정 범위는 보정 표본의 절대오차 순위로 정했습니다. 입력 거리는 표준화한 공분산을 단위행렬 쪽으로 5% 줄여 계산했습니다. 거리는 예측이나 범위를 바꾸지 않습니다.", "Fixed ranges use ranks of calibration absolute errors. The input distance uses a standardized covariance shrunk 5% toward the identity. It leaves forecasts and ranges unchanged.")}</p>
      <h3>{p("걸음을 멈추면", "What if walking stops?")}</h3>
      <p>{p("화면에서는 두 일정을 비교할 수 있지만 실제 측정은 회복 보행 중에 이뤄졌습니다. 정지 후 반응, 연속 박동 시점, 조직과 커프 변형은 이 자료로 검증할 수 없습니다. 진단이나 운동 처방에 쓰지 마세요.", "The demo compares two schedules. Measurements were taken during continued walking. These records cannot validate stopping, beat timing, tissue deformation or cuff motion. Do not use for diagnosis or exercise prescriptions.")}</p>
    </div></div>
    <h3>{p("공개 자료와 재현", "Public data and reproduction")}</h3>
    <ol class="refs">
      <li>CDC/NCHS. National Health and Nutrition Examination Survey. CVX, BPX, DEMO · 1999–2004. <a href="https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2003/DataFiles/CVX_C.htm">Cardiovascular Fitness, 2003–04</a>.</li>
      <li>NCHS. <a href="https://wwwn.cdc.gov/nchs/data/nhanes/public/2003/manuals/cv_99-04.pdf">Cardiovascular Fitness Procedures Manual</a>. §§ 3.8–3.9, Appendices H, J.</li>
    </ol>
    <div class="tags">{links}</div><div class="tags">{docs}</div>
    <p class="url"><a href="https://yj-yu.github.io/human-worldmodel/research/cooldown.html">yj-yu.github.io/human-worldmodel/research/cooldown.html</a></p>
    </article>"""


def render():
    data = assets.packed()
    styles, content = explore(data)
    scores = data["scores"]
    return f"""<!doctype html>
<html lang="ko">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>속도를 낮춘 뒤의 맥박과 혈압 · Pulse and pressure during active recovery · Human World Model</title>
<style>{CSS}{STYLE}{styles}</style></head>
<body><input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main><header>
<div class="kicker">63 &nbsp; / &nbsp; {p("연구 초안", "Research draft")} &nbsp; · &nbsp; NHANES &nbsp; 1999–2004</div>
<h1>{p("속도를 낮춘 뒤 50초, 다음 1분을 더 잘 맞힐까?", "Can a reading 50 seconds into recovery improve the next forecast?")}</h1>
<p>{p("경사를 낮추고 계속 걷는 1,177명에게서 50초 맥박을 추가하면 110초 맥박의 평균절대오차가 6.74에서 5.72 bpm으로 줄었습니다. 혈압 기록이 모두 있는 1,120명에게서 50초 수축기압을 추가하자 혈압 오차는 11.09에서 9.17 mmHg로 줄었습니다.", "In 1,177 adults walking after a graded test, adding pulse at 50 seconds reduced mean absolute error at 110 seconds from 6.74 to 5.72 bpm. A second cuff reading cut systolic error from 11.09 to 9.17 mmHg in the 1,120 people with complete pressure data.")}</p>
<div class="links"><a href="{SITE}/update">{p("3D에서 50초 열기", "Open the 50 s update in 3D")} ↗</a>
<a href="{SITE}">{p("직접 수치 바꾸기", "Change the readings")}</a>
<a href="{SITE}/section">{p("위팔 단면", "Arm cross-section")}</a>
<a href="./exercise-step.html">{p("관련 연구 · 자전거", "Related · cycling")}</a></div>
</header>
<section>{content}
<p class="caption">{p("계획된 부하와 기록이 일치하고 혈압이 모두 있는 사람 중 50명 이상인 여섯 집단입니다. 총 818명으로, 전체 검증 표본의 일부입니다. 개인별로 예측한 뒤 집단 평균과 평균절대오차(MAE)를 따로 계산했습니다.", "These six groups include 818 tests with matching loads and complete pressure data, at least 50 per group. The full evaluation includes additional participants. We predicted each person first and report group means and mean absolute error (MAE) separately.")}</p>
<p class="caption">{p("E는 운동 말기입니다. 표시를 구분하려고 같은 시점의 점을 약간 옆으로 옮겼습니다. 선은 세 시점을 잇습니다. 혈압과 맥박은 연속으로 기록되지 않았습니다.", "E marks late exercise. Symbols at the same time are offset slightly for clarity. Lines connect three time points. The available readings are discrete.")}</p>
<h3>{p("언제 속도가 바뀌었을까?", "When did the speed change?")}</h3>
<p>{p("평균 맥박은 처음에 11.62 bpm, 그다음 1분 동안 18.65 bpm 떨어졌습니다. E를 속도 전환 순간으로 놓으면 789명에서 뒤 구간의 평균 감소 속도가 더 빨랐습니다.", "Pulse fell 11.62 bpm on average, then another 18.65 bpm in the next minute. Taking E as the instant of slowing, the later average rate of decline was faster for 789 people.")}</p>
<p class="box">{p("운동 말기 측정은 속도를 바꾸기 약 10–20초 전입니다. 그 사이 맥박이 5 bpm 더 올랐다고 가정하면 이 수는 522명으로 줄어듭니다. 두 측정만으로 회복 지연을 단정하기 어렵습니다.", "The late reading was scheduled about 10–20 seconds before the speed change. Assuming pulse rose another 5 bpm before the switch reduces that count to 522. These readings alone cannot establish a physiological delay.")}</p>
</section>
{comparisons(scores)}
{coverage(scores)}
{methods()}
</main><footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/study">Human World Model · 3D ↗</a></footer>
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
        raise SystemExit("Stale active recovery report")
    print("Verified", len(output.encode()), "bytes")
