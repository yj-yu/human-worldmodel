"""Render a bilingual, script-free report from public group summaries."""

from __future__ import annotations

import argparse
import json
from math import ceil, floor
from pathlib import Path

if __package__:
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p

HERE = Path(__file__).resolve().parent
PAGE = HERE.parents[1] / "docs/research/effort.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
SITE = "../?lang=auto#world/effort"
TASKS = {
    "Walking": p("평지 걷기", "Walking"),
    "Incline": p("경사 보행", "Incline"),
    "Backwards": p("뒤로 걷기", "Backward"),
    "Running": p("걷기와 달리기", "Walk and run"),
    "Cycling": p("자전거", "Cycling"),
    "Stairs": p("계단 기구", "Stairmill"),
}
RULES = {
    "lag": p("45초 반응식", "45 s curve"),
    "ridge": p("릿지 회귀", "Ridge"),
    "network": p("신경망", "Networks"),
    "scalar": p("신호별 계수", "Fitted gains"),
    "instant": p("즉시 변화", "Instant"),
    "mean": p("직전 2분 평균", "Past mean"),
    "target": p("새 운동 기준값", "New reference"),
    "last": p("직전 30초", "Last bin"),
    "masked": p("변화 0으로 입력", "Told no change"),
    "keep": p("기존 릿지", "Prior ridge"),
    "shift": p("평균 오차 이동", "Mean shift"),
    "repeat": p("첫 1분 반복", "Repeat mean"),
    "joint": p("다섯 신호", "Five signals"),
    "pulse": p("맥박", "Pulse"),
    "motion": p("가속도", "Acceleration"),
    "emg": p("근전도", "EMG"),
    "fusion": p("두 센서 조합", "Both sensors"),
    "shared": p("근전도 통합", "Pooled EMG"),
    "blindEmg": p("명령 숨김 + 근전도", "Hidden + EMG"),
    "blindRidge": p("명령 숨김", "Hidden"),
    "blindMotion": p("명령 숨김 + 가속도", "Hidden + motion"),
    "blindFusion": p("명령 숨김 + 둘 다", "Hidden + both"),
}
SIGNALS = [
    p("산소 섭취량", "Oxygen uptake"),
    p("이산화탄소 배출량", "CO₂ output"),
    p("분당 환기량", "Ventilation"),
    p("호흡수", "Breathing rate"),
    p("심박수", "Heart rate"),
]
UNITS = ["mL/min", "mL/min", "L/min", "/min", "bpm"]
MUSCLES = [
    p(a, b)
    for a, b in [
        ("큰볼기근", "Gluteus maximus"),
        ("넙다리곧은근", "Rectus femoris"),
        ("가쪽넓은근", "Vastus lateralis"),
        ("반힘줄근", "Semitendinosus"),
        ("넙다리두갈래근", "Biceps femoris"),
        ("장딴지근 안쪽갈래", "Medial gastrocnemius"),
        ("가자미근", "Soleus"),
        ("앞정강근", "Tibialis anterior"),
    ]
]
INK = "#28475e"
GREEN = "#006b60"
RUST = "#a24118"
PURPLE = "#6750a4"
STYLE = """
body{max-width:1210px;font-variant-numeric:tabular-nums}
header{max-width:1020px;padding:34px 0 12px}
header p{max-width:955px}
.part{padding:35px 0;border-top:2px solid var(--teal)}
.part h2{margin:.35em 0 .62em}
h3{font-size:1.13rem;margin:1.22em 0 .38em;line-height:1.3;letter-spacing:-.02em}
table,figure,.summary{margin:14px 0 18px}
th,td{padding:9px 7px}
thead small{color:#43636c}
.summary,.duo,.trio{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 20px}
.summary,.trio{grid-template-columns:repeat(3,minmax(0,1fr))}
.summary div{padding:12px 14px;background:#e2ede7;border-top:3px solid var(--teal)}
.summary b{display:block;font:normal 2.2rem Georgia,serif;color:var(--teal)}
.summary small{font-size:.82rem;color:#264c46}
.duo figure,.trio figure{padding:14px 15px;margin:0}
figcaption{font-size:1rem;display:flex;align-items:baseline;justify-content:space-between;gap:5px}
figcaption small{font-size:.76rem;letter-spacing:0;font-weight:normal}
svg{display:block;width:100%;height:auto}
figcaption+svg{margin-top:6px}
svg text{font-family:Arial,sans-serif;fill:#36505d}
.trio{gap:12px;margin-top:12px}
.k{font-weight:bold;display:flex;gap:7px;align-items:center}
.keys{display:flex;flex-wrap:wrap;gap:5px 18px;font-size:.82rem;margin:.75rem 0}
.k i{width:11px;height:11px;border-radius:3px;background:var(--ink)}
p.hint{font-size:.86rem;color:#475e65;line-height:1.5;margin:.62em 0 .8em}
.side{border-left:3px solid var(--teal);padding-left:15px;font-size:.9rem}
.linkset{margin:14px 0;display:flex;gap:10px 24px;flex-wrap:wrap;font-size:.94rem}
.heat{background:white;padding:16px}
.heat>div{display:grid;grid-template-columns:189px 1fr 67px;gap:10px;align-items:center;font-size:.89rem}
.heat .bands{display:grid;grid-template-columns:repeat(15,1fr);gap:2px}
.bands i{height:1.42rem;border-radius:1.5px}
.heat b{text-align:right}
.heat small{display:flex;justify-content:space-between}
.heat .row{padding-block:3px}
.heat figcaption{margin-bottom:8px}
.fit{background:#e9f0ed;padding:12px 16px;font-size:.96rem}
.fit b{font-weight:600;color:var(--teal)}
.footnotes{font-size:.89rem;line-height:1.6}
.refs{padding-left:1.4em}
.refs li{padding:3px 0}
@media(max-width:830px){
 .trio{grid-template-columns:1fr 1fr}.summary{gap:5px}
 .summary b{font-size:1.76rem}.summary div{padding:9px 8px}
}
@media(max-width:690px){
 .duo,.trio{grid-template-columns:100%}
 .summary{grid-template-columns:100%}
 .summary div{display:grid;grid-template-columns:103px 1fr;align-items:center;padding:6px 10px}
 .summary b{font-size:1.65rem}
 .part{padding:23px 0}
 .heat{padding:10px 7px}.heat>div{grid-template-columns:97px 1fr 45px;gap:5px;font-size:.78rem}
 .heat .bands{gap:1px}
 td,th{padding:7px 3px}
 th{white-space:normal}
 .linkset{gap:7px 16px}
 th small{font-size:10.5px}
}
@media(max-width:420px){
 table{font-size:clamp(10.4px,3.12vw,12px)}
 td,th{padding:7px 1.5px}
 .heat>div{grid-template-columns:86px 1fr 39px;gap:4px;font-size:.73rem}
 th small{font-size:9px}
 .bands i{height:1.3rem}
}
@media print{
 :root{font-size:10pt;line-height:1.42}
 *{print-color-adjust:exact;-webkit-print-color-adjust:exact}
 body{max-width:none;padding:0}
 header{padding:3px 0 5px}
 nav,input,footer,.linkset{display:none}
 .part{break-before:page;padding:10px 0 0}
 figure,table,.fit,.summary{break-inside:avoid}
 td,th{padding:5px 4px}
 table{font-size:8.9pt}
 .duo,.trio{gap:10px}
 .duo figure,.trio figure{padding:9px}
 .heat>div{grid-template-columns:155px 1fr 50px}
 .summary b{font-size:1.95rem}
 .summary div{padding:9px}
 .summary,table{margin:9px 0 11px}
 .part{padding-top:9px}
 .part h2{margin:.25em 0 .48em}
 header p{font-size:1.05rem}
 h1{font-size:22pt}
 .side{line-height:1.35}
 .fit{padding:9px 12px}
 #updates td,#updates th{padding:3.2px 4px}
 #updates p{line-height:1.36}
 #updates table{font-size:8.6pt;margin:8px 0}
 #updates caption{margin-bottom:5px}
 .footnotes{font-size:9.4pt}
 h2{margin:.9em 0 .42em}
}
"""


def get(name):
    return json.loads((HERE / f"{name}.json").read_text(encoding="utf-8"))


def n(x, dec=2, sign=False):
    return (("+" if sign and x > 0 else "") + f"{x:.{dec}f}").replace("-", "−")


def table(title, head, rows):
    th = "".join(f'<th scope="col">{a}</th>' for a in head)
    body = "".join(
        f'<tr><th scope="row">{label}</th>'
        + "".join(f"<td>{v}</td>" for v in vals)
        + "</tr>"
        for label, *vals in rows
    )
    return f"<table><caption>{title}</caption><thead><tr>{th}</tr></thead><tbody>{body}</tbody></table>"


def score(title, box, keys):
    cols = [
        p("방법", "Method"),
        *[
            f"{k}<small>{v}</small>"
            for k, v in zip(
                ["V̇O₂", "V̇CO₂", "V̇E", p("호흡", "Breaths"), p("맥박", "Pulse")],
                UNITS,
                strict=True,
            )
        ],
    ]
    return table(
        title,
        cols,
        [[RULES[k], *[n(x) for x in box["methods"][k]["mae"]]] for k in keys],
    )


def pair(q, j=0):
    return f"{n(q['delta'][j], sign=True)} [{n(q['low'][j], sign=True)}, {n(q['high'][j], sign=True)}]"


def keys(labels):
    return (
        '<div class="keys">'
        + "".join(
            f'<span class="k" style="--ink:{tone}"><i></i>{label}</span>'
            for tone, label in labels
        )
        + "</div>"
    )


def links(items):
    return (
        '<div class="linkset">'
        + "".join(f'<a href="{SITE}{suffix}">{title} ↗</a>' for suffix, title in items)
        + "</div>"
    )


def highlight(items):
    return (
        '<div class="summary">'
        + "".join(
            f"<div><b>{top}</b><small>{label}</small></div>" for top, label in items
        )
        + "</div>"
    )


def trace(box, j):
    # Each segment occupies the entire half-minute used in scoring.
    past = [r[j] for r in box["history"]]
    observed = [r[j] for r in box["observed"]]
    lag = [r[j] for r in box["first"]["lag"]["mean"]]
    net = [r[j] for r in box["first"]["network"]["mean"]]
    values = past + observed + lag + net
    step = [200, 200, 5, 2, 5][j]
    lo = step * floor((min(values) - 0.10 * step) / step)
    hi = step * ceil((max(values) + 0.10 * step) / step)

    def x(k):
        return 47 + k * 34

    def y(a):
        return round(107 - (a - lo) * 96 / (hi - lo), 2)

    def marks(row, at, tone):
        return "".join(
            f'<path d="M{x(i + at) + 1} {y(a)}h32" stroke="{tone}" stroke-width="2.4" stroke-linecap="round"/>'
            for i, a in enumerate(row)
        )

    ticks = "".join(
        f'<text x="41" y="{y(a) + 4}" text-anchor="end">{a:g}</text><path stroke="#dbe6e1" d="M47 {y(a)}H319"/>'
        for a in (lo, (hi + lo) / 2, hi)
    )
    times = "".join(
        f'<text x="{x(i)}" y="126" text-anchor="middle">{label}</text>'
        for i, label in ((0, "−120"), (2, "−60"), (4, "0"), (6, "60"), (8, "120 s"))
    )
    dots = "".join(
        f'<circle cx="{x(4 + i) + 17}" cy="{y(v)}" r="3.6" fill="{RUST}" stroke="white"/>'
        for i, v in enumerate(observed)
    )
    return f"""
 <figure class="curve"><figcaption>{SIGNALS[j]}<small>{UNITS[j]}</small></figcaption>
 <svg viewBox="0 0 336 132" role="img" aria-label="{["O₂", "CO₂", "Ventilation", "Breaths", "Pulse"][j]} · {UNITS[j]}" font-size="11.4" fill="none">
 <rect x="47" y="9" width="136" height="99" fill="#edf3f4"/>{ticks}{times}
 <path d="M183 4V109" stroke="#618594"/>{marks(past, 0, INK)}{marks(lag, 4, GREEN)}
 <g stroke-dasharray="4 4">{marks(net, 4, PURPLE)}</g>{dots}</svg>
 </figure>"""


def first(d, a, row):
    s = d["switch"]
    primary = s["methods"]["ridge"]["paired"]
    count = row["n"]
    headline = p(
        "걷다가 뛰면 첫 2분 동안 몸은 어떻게 달라질까?",
        "What happens in the first two minutes after a switch to running?",
    )
    lead = p(
        "열 명의 호흡 기록으로 운동 강도가 바뀐 뒤를 예측했습니다. 산소 섭취량은 간단한 반응식이 신경망보다 평균적으로 잘 맞았습니다. 다음 동작을 모르는 조건에선 다리 근전도가 오차를 크게 줄였습니다.",
        "We forecast changes in effort using breath records from ten adults. A simple curve had smaller average oxygen errors than a neural ensemble. Leg EMG helped most when the next action was unknown.",
    )
    stats = highlight(
        [
            (
                str(s["n"]),
                p("검증한 전환 횟수 · 6개 과제", "Switches across six tasks"),
            ),
            (
                n(s["methods"]["lag"]["mae"][0]),
                p(
                    "45초 반응식의 산소 오차 · mL/min",
                    "O₂ error for the 45 s curve · mL/min",
                ),
            ),
            (
                n(primary["delta"][0], sign=True),
                p(
                    "릿지 보정 후 오차 변화 · mL/min",
                    "Error change after ridge · mL/min",
                ),
            ),
        ]
    )
    legend = keys(
        [
            (INK, p("직전 기록", "History")),
            (GREEN, RULES["lag"]),
            (PURPLE, RULES["network"]),
            (RUST, p("관측 평균", "Observed mean")),
        ]
    )
    p1 = p(
        f"초속 1.2 m로 걷다가 2.2 m로 달린 {count}명",
        f"{count} people changed from a 1.2 m/s walk to a 2.2 m/s run",
    )
    levels = row["observed"]
    uptake = [round(v[0]) for v in levels]
    hr = [round(v[4]) for v in levels]
    early = n(a["switch"]["methods"]["emg"]["mae"][0])
    return f"""
<header><div class="kicker">HUMAN WORLD MODEL &nbsp; / &nbsp; 65 &nbsp; · &nbsp; {p("운동 전환", "Activity switches")}</div>
<h1>{headline}</h1>
<p>{lead}</p></header>
{stats}
{links([("", p("3D에서 운동 바꾸기", "Change activity in 3D")), ("/emg", p("첫 15초의 근전도", "Explore 15 s of EMG")), ("/study", p("신호별 오차", "Inspect signal errors"))])}
<h2>{p1}</h2>
<p>{p(f"0초에 운동이 바뀌었습니다. 첫 30초와 마지막 30초를 비교하면 평균 산소 섭취량은 {uptake[0]:,}에서 {uptake[-1]:,} mL/min으로, 평균 심박수는 {hr[0]}에서 {hr[-1]} bpm으로 늘었습니다.", f"Effort changed at zero. From the first to the last 30 s, mean oxygen uptake rose from {uptake[0]:,} to {uptake[-1]:,} mL/min and mean heart rate from {hr[0]} to {hr[-1]} bpm.")}</p>
{legend}
<div class="duo">{trace(row, 0)}{trace(row, 1)}</div>
<div class="trio">{trace(row, 2)}{trace(row, 3)}{trace(row, 4)}</div>
<p class="hint">{p("가로선 하나와 점 하나는 각각 30초 평균입니다. 각 참여자를 학습에서 제외한 뒤 그 사람을 예측했습니다. 그래프는 집단 평균이고 오차는 사람별로 먼저 계산합니다.", "Each segment or dot represents a 30 s average. Participants were excluded when fitting their own forecasts. Charts show group means. We calculate errors before averaging across people.")}</p>
<p class="side">{p(f"위의 {n(s['methods']['lag']['mae'][0])}은 122회 전환의 0–120초 평균 절대오차입니다. 15초 근전도 보정의 {early}는 60–120초만 평가합니다. 두 값은 평가 시간이 다릅니다.", "The headline error covers 0–120 s across all switches. The 15 s EMG comparison scores only 60–120 s. Compare methods over the same forecast window.")}</p>"""


def second(d):
    s = d["switch"]
    rows = []
    for k, name in TASKS.items():
        r = s["byTask"][k]
        rows.append(
            [
                name,
                r["n"],
                *[n(r["methods"][m]["mae"][0]) for m in ("lag", "ridge", "network")],
            ]
        )
    tasks = table(
        p("운동별 산소 섭취량 오차 · mL/min", "Oxygen error by task · mL/min"),
        [p("과제", "Task"), "n", *[RULES[k] for k in ["lag", "ridge", "network"]]],
        rows,
    )
    r = s["methods"]["ridge"]["paired"]
    nn = s["methods"]["network"]["paired"]
    pooled = [
        (p("전환", "Switch"), "switch"),
        (p("유지", "Sustained"), "steady"),
        (p("과제 제외", "Task held out"), "transfer"),
    ]
    rows = []
    for label, k in pooled:
        b = d[k]
        rows.append(
            [
                label,
                b["n"],
                *[n(b["methods"][z]["mae"][0]) for z in ("lag", "ridge", "network")],
                str(b["methods"]["network"]["paired"]["improved"][0]) + "/10",
            ]
        )
    test = table(
        p(
            "비교 조건을 바꾸면 · 산소 섭취량 오차",
            "Changing conditions · oxygen error",
        ),
        [
            p("조건", "Condition"),
            "n",
            "45 s",
            RULES["ridge"],
            RULES["network"],
            p("개선 인원", "Improved"),
        ],
        rows,
    )
    return f"""
<section class="part" id="issue">
<div class="kicker">01 &nbsp; / &nbsp; 0–120 s</div>
<h2>{p("처음부터 다음 운동을 아는 경우", "When the next action is known")}</h2>
<p>{p("직전 2분의 평균에서 출발합니다. 다른 참가자에게서 구한 운동 전후 기준값의 차이를 45초 시정수로 따라갑니다. 약 45초에 변화량의 63%에 도달하는 곡선입니다.", "Start at the two-minute history mean. Estimate the difference between activity levels from other participants. With a 45 s time constant, the curve reaches about 63% of that change in 45 s.")}</p>
{score(p("122회 전환 · 평균 절대오차", "122 switches · mean absolute error"), s, ["lag", "ridge", "network", "scalar", "instant", "last", "mean", "target", "masked"])}
<p class="hint">{p("낮을수록 오차가 작습니다. V̇O₂는 산소 섭취량, V̇CO₂는 이산화탄소 배출량, V̇E는 분당 환기량입니다. 마지막 행은 이미 학습한 릿지 모델에 변화가 없다고 입력한 비교입니다.", "Lower is better. V̇O₂ measures oxygen uptake, V̇CO₂ measures carbon dioxide output and V̇E is minute ventilation. The final row tells a fitted ridge model that effort will stay constant.")}</p>
<p class="fit"><b>{p("계획한 비교", "Planned comparison")}</b> · {p("릿지 회귀에서 반응식의 산소 오차를 뺀 값", "Oxygen error for ridge minus the curve")} {pair(r)} mL/min · {r["improved"][0]}/10 {p("개선", "improved")}. {p("신경망에서 반응식을 뺀 값", "Networks minus the curve")} {pair(nn)} mL/min.</p>
{tasks}
{test}
<p class="hint">{p("개선 인원은 반응식에 비해 신경망의 산소 오차가 줄어든 사람 수입니다. 유지 구간은 같은 운동을 150초간 계속한 시점에서 예측했습니다. 과제 제외는 해당 과제의 전환을 학습에서 빼고 다른 참가자의 운동 기준값은 쓰는 실험입니다.", "Improved counts people whose networks beat the curve on oxygen. Sustained forecasts start 150 s into an unchanged workload. Task holdout excludes switches of the tested task from training and retains its reference levels from other people.")}</p>
</section>"""


def tint(z):
    # Cool through warm with a visible midpoint at the previous level.
    palette = ["305982", "348595", "a1d4cd", "eebb77", "af491d"]
    a = min(3.999999, max(0, z + 2))
    u, v = palette[int(a) : int(a) + 2]
    rgb = []
    for i in (0, 2, 4):
        old, new = (int(k[i : i + 2], 16) for k in (u, v))
        rgb.append(round(old + (new - old) * (a - int(a))))
    return "#" + "".join(f"{v:02x}" for v in rgb)


def heat(row):
    data = ""
    for i, name in enumerate(MUSCLES):
        bars = "".join(
            f'<i style="background:{tint(xs[i])}" title="{k}–{k + 1} s · {2 ** xs[i]:.2f}×"></i>'
            for k, xs in enumerate(row["trace"])
        )
        data += f'<div class="row"><span>{name}</span><span class="bands">{bars}</span><b>{2 ** row["emg"][i]:.2f}×</b></div>'
    return f"""
 <figure class="heat">
 <figcaption>{p("걷기에서 달리기로 · 근전도", "From walking to running · EMG")}<small>n = {row["n"]}</small></figcaption>
 <div><span></span><small><span>0 s</span><span>5</span><span>10</span><span>15 s</span></small><b>0–15 s</b></div>
 {data}
 {keys([(tint(z), f"{2**z:g}×") for z in (-2, -1, 0, 1, 2)])}
 </figure>"""


def third(a, row):
    s = a["switch"]
    known = s["methods"]["emg"]["paired"]
    hidden = s["extra"]["blindEmgMinusBlindRidge"]
    rows = []
    for k, label in TASKS.items():
        r = s["byTask"][k]
        rows.append(
            [
                label,
                r["n"],
                *[
                    n(r["methods"][z]["mae"][0])
                    for z in ("ridge", "emg", "blindRidge", "blindEmg")
                ],
            ]
        )
    tasks = table(
        p("산소 섭취량 오차 · 60–120초 · mL/min", "Oxygen error · 60–120 s · mL/min"),
        [
            p("과제", "Task"),
            "n",
            p("명령", "Known"),
            p("명령 + 근전도", "Known + EMG"),
            p("숨김", "Hidden"),
            p("숨김 + 근전도", "Hidden + EMG"),
        ],
        rows,
    )
    return f"""
<section class="part" id="early">
<div class="kicker">02 &nbsp; / &nbsp; +15 s</div>
<h2>{p("근육에서 먼저 읽을 수 있는 변화", "What can the muscles tell us early?")}</h2>
<p>{p("첫 15초의 근전도를 직전 60초와 비교했습니다. 걷기에서 달리기로 넘어갈 때 허벅지 바깥쪽과 엉덩이에서 신호가 커지는 모습을 볼 수 있습니다.", "We compared the first 15 seconds of muscle activity with the preceding minute. The outer thigh and gluteal signals rose as the participants began to run.")}</p>
{heat(row)}
<p class="hint">{p("각 칸은 1초 구간을 나타냅니다. 오른쪽은 15초 전체에서 다시 계산한 배율입니다. 유효한 좌우 신호와 각 사람의 배율을 로그 척도에서 평균했습니다. 색은 0.25배와 4배에서 포화됩니다. 근력이나 산소포화도는 측정하지 않았습니다.", "Each cell represents a second. The right column recomputes the ratio using all 15 seconds. We averaged log ratios over available sides and people. Colors saturate at 0.25× and 4×. EMG amplitude cannot establish force or oxygen saturation.")}</p>
{tasks}
<p class="fit"><b>{p("다음 명령을 알려 준 경우", "Known next action")}</b> · Δ MAE {pair(known)} mL/min · {known["improved"][0]}/10 {p("개선", "improved")}.<br>
<b>{p("다음 명령을 숨긴 경우", "Hidden next action")}</b> · Δ MAE {pair(hidden)} mL/min · {hidden["improved"][0]}/10 {p("개선", "improved")}.</p>
<p>{p("첫 비교에서는 근전도의 추가 효과가 불확실합니다. 두 번째 비교에서는 운동 과제와 직전 기록은 알지만 다음 설정은 모릅니다. 이 경우 열 명 모두에서 오차가 줄었습니다. 새 명령이 알려진 릿지 모델의 평균 오차는 그보다도 작았습니다.", "In the planned comparison the added value of EMG was uncertain. In a second comparison we retained the task and history and hid the new setting. Adding EMG reduced error for all ten. Ridge with the known action still had smaller average error.")}</p>
<p class="hint">{p("여기서는 전환 시점이 주어졌습니다. 전환이 발생했는지 감지하는 문제는 별도로 검증해야 합니다.", "The instant of a switch was supplied here. Detecting whether a switch occurred requires separate validation.")}</p>
{links([("/emg", p("여덟 근육 살펴보기", "Inspect eight muscles")), ("/blind", p("명령 숨기기", "Withhold the command")), ("/motion", p("가속도계 4개", "Four accelerometers"))])}
</section>"""


def fourth(d, a):
    m = d["feedback"]
    s = a["switch"]
    q = m["methods"]["joint"]["paired"]
    diff = m["extra"]["jointMinusShift"]
    pulse = m["methods"]["pulse"]["paired"]
    times = []
    for k in ["ridge", "placebo", "emg5", "emg", "emg30", "shared"]:
        r = s["methods"][k]
        label = {
            "placebo": p("전환 전 신호", "Earlier EMG"),
            "emg5": "5 s",
            "emg": "15 s",
            "emg30": "30 s",
            "shared": p("15초 통합", "15 s pooled"),
        }.get(k, RULES.get(k))
        times.append([label, *[n(v[0]) for v in r["time"]], n(r["mae"][0])])
    timing = table(
        p(
            "근전도 관측 시간에 따른 산소 오차 · mL/min",
            "Oxygen error by EMG window · mL/min",
        ),
        [p("신호", "Signal"), "60–90 s", "90–120 s", "60–120 s"],
        times,
    )
    return f"""
<section id="updates" class="part">
<div class="kicker">03 &nbsp; / &nbsp; 60–120 s</div>
<h2>{p("실제 맥박만 안다면?", "What if we only measured pulse?")}</h2>
<p>{p("한 번 낸 예측은 보존했습니다. 15초 센서 모델과 60초 보정 모델을 각각 따로 학습해 똑같은 마지막 두 구간에서 비교했습니다.", "We preserved every issued forecast. The models for 15 s and 60 s were fitted separately. Both forecast the same two remaining half-minutes.")}</p>
{score(p("첫 1분 뒤의 보정 · 평균 절대오차", "Updating after a minute · mean absolute error"), m, ["keep", "pulse", "joint", "shift", "repeat"])}
<p class="fit">{p("맥박만 더한 모델의 심박수 오차 변화", "Pulse error change with pulse alone")} {pair(pulse, 4)} bpm.<br>
{p("다섯 신호로 보정한 모델의 산소 오차 변화", "Oxygen error change using all five signals")} {pair(q)} mL/min.</p>
<p>{p("간단한 보정도 비교했습니다. 첫 1분 동안 관측한 값에서 45초 반응식이 예측한 값을 빼고, 그 차이의 평균을 다음 1분의 두 예측값에 더했습니다.", "A simpler update used the mean difference between observations and the curve during the first minute. We added that offset to both remaining predictions.")}</p>
<p class="side">{p("다섯 신호를 쓴 릿지 회귀와 단순 이동을 비교하면 산소 오차는 커지고 환기량 오차는 작아졌습니다.", "Compared with that shift, joint ridge increased oxygen error and decreased ventilation error.")} Δ V̇O₂ {pair(diff)} mL/min. Δ V̇E {pair(diff, 2)} L/min.</p>
{score(p("센서를 더한 예측 · 평균 절대오차", "Adding sensors · mean absolute error"), s, ["lag", "ridge", "emg", "motion", "fusion", "blindRidge", "blindEmg", "blindMotion", "blindFusion"])}
{timing}
<p class="hint">{p("전환 전 신호는 이전 15초와 앞선 45초를 비교한 대조 분석입니다. 통합 모델은 여덟 근육의 로그 변화량을 평균했습니다. 5초, 15초, 30초 결과 모두 기존 릿지 회귀와의 차이 구간이 0을 포함합니다.", "The earlier control compares the previous 15 s with the preceding 45 s. The pooled model averages eight log changes. Intervals for the differences from ridge include zero for the 5, 15 and 30 s windows.")}</p>
{links([("/pulse", p("심폐 반응과 맥박", "Chest and pulse")), ("/edit", p("직접 기록 입력", "Use your own readings"))])}
</section>"""


def fifth(d, a, timing):
    def link(path, title=None):
        return f'<a href="{REPO}/blob/main/tools/evidence/{path}">{title or path}</a>'

    def plan(data, title):
        sha = data["plan"]
        return f'<a href="{REPO}/commit/{sha}">{title} · {sha[:8]}</a>'

    def doi(key, title):
        return f'<a href="https://doi.org/{key}">{title} · {key}</a>'

    cycling = timing["methods"]["lag"]["cycling"]
    checks = table(
        p(
            "발목 센서 추정치와 지시 회전수",
            "Ankle estimates against prescribed cadence",
        ),
        [
            p("회전수", "Command"),
            p("단계", "Stages"),
            "±5%",
            p("오차", "Error") + " · rpm",
        ],
        [
            [
                k + " rpm" if k != "all" else p("전체", "All"),
                cycling[k]["n"],
                cycling[k]["passed"],
                n(cycling[k]["acceptedMAE"]),
            ]
            for k in ["70", "100", "all"]
        ],
    )
    plans = " · ".join(
        plan(obj, txt)
        for obj, txt in [
            (d, p("전환", "Switch")),
            (a, "EMG"),
            (timing, p("리듬", "Timing")),
        ]
    )
    notes = " · ".join(
        link(k + ".md", k) for k in ["EFFORT", "EMG_EARLY", "EFFORT_TIMING"]
    )
    results = " · ".join(
        link(k + ".json", k)
        for k in ["effort_results", "early_results", "effort_timing"]
    )
    sources = " · ".join(
        link(k + ".py", k)
        for k in [
            "effort_model",
            "early_effort",
            "effort_verify",
            "early_verify",
            "timing_verify",
        ]
    )
    return f"""
<section class="part" id="methods">
<div class="kicker">04 &nbsp; / &nbsp; {p("자료와 검증 경계", "Methods and limitations")}</div>
<h2>{p("3D에서 무엇이 기록이고 무엇이 추정일까?", "What in the 3D scene was measured?")}</h2>
<p>{p("열 명이 참여한 61회 기록에 호흡 자료 39,574개와 활동 단계 198개가 있습니다. 같은 과제 안에서 서로 다른 운동이 이어진 126건 중 지원 인원이 적은 설정 3건과 완전한 기록이 없는 1건을 제외했습니다. 매 30초마다 다섯 신호가 동시에 양수인 호흡이 3번 이상이고 12초 이상에 걸쳐야 했습니다.", "Across 61 recordings, ten people contributed 39,574 breath records and 198 active stages. Of 126 candidate switches, three involved a rare setting and one lacked a complete window. Each bin required three or more simultaneous positive five-signal readings spanning at least 12 seconds.")}</p>
<h3>{p("개인을 통째로 제외한 학습", "Person-level exclusion")}</h3>
<p>{p("한 사람의 모든 과제를 평가용으로 남겨 뒀습니다. 운동 기준은 나머지 사람들의 210–330초 기록으로 구했습니다. 학습 사례마다 그 사람도 기준 계산에서 뺐습니다. 최근 평균, 기준값과의 차이, 마지막 구간, 추세, 다음 부하 차이로 반응식의 오차를 학습했습니다.", "We held out all activities for one person at a time. Reference levels used seconds 210–330 from the others. Each training case also excluded its own person from references. Recent levels, reference offsets, the final bin, trends and the commanded change predicted residuals from the curve.")}</p>
<p>{p("신경망은 은닉층 12개 유닛과 출력값 20개로 구성했습니다. 세 번 각각 200단계씩 학습해 예측을 평균했습니다. 근전도는 1 kHz 신호를 30–350 Hz 대역에서 걸러 절댓값을 취하고 5 Hz 저역 필터를 적용했습니다. 사용 가능한 쪽의 변화량을 ⅛–8배로 제한했습니다.", "We averaged three 12-unit tanh networks with 20 outputs trained for 200 steps each. For EMG we filtered 1 kHz data at 30–350 Hz, rectified and low-pass filtered at 5 Hz using causal filters. Each available side contributed a ratio clipped to ⅛–8×.")}</p>
<p class="side">{p("절대오차는 각 사람 안에서 구간과 전환을 평균하고 그다음 사람마다 같은 가중치로 평균했습니다. 대괄호는 사람 단위 1만 회 복원 추출로 구한 95% 구간입니다. 학습 표본이 겹치며 재학습 변동과 다중 비교를 반영하지 않습니다.", "MAE averages bins and switches within each person, then weights people equally. Brackets are descriptive 95% intervals from 10,000 participant resamples. Training sets overlap. Intervals omit refitting uncertainty and multiplicity adjustment.")}</p>
{checks}
<p class="hint">{p("40회 중 36회가 지시값 5% 이내였습니다. 페달 각도 실측은 없습니다. 보행 리듬은 집단 자료를 쓰며, 뒤로 걷기는 전진 동작을 역재생합니다. 계단 기구는 부하 표기가 일치하지 않아 설정 코드만 사용합니다.", "Estimates were within 5% in 36 of 40 stages. Crank angle was unavailable. Gait timing uses group references. Backward walking reverses a forward motion. Stairmill loads retain protocol codes because their labels conflict.")}</p>
<p>{p("3D 관절은 다른 자료에서 재구성했고 호흡과 박동은 30초 평균으로 재생합니다. 직접 입력은 전체 표본으로 재학습한 모델을 사용합니다. 환자 진단이나 개인의 운동 안전성을 판단하는 근거로 삼을 수 없습니다.", "The 3D joint paths come from separate sources. Breaths and beats replay 30 s means. New inputs use population refits. These results cannot establish a diagnosis or an individual's exercise safety.")}</p>
<h3>{p("자료와 재현", "Sources and reproduction")}</h3>
<ol class="refs footnotes">
<li>Ingraham, Ferris &amp; Remy · {doi(d["source"], "Figshare v4 · CC0")} · {doi("10.1152/japplphysiol.00714.2018", p("원 연구", "Source study"))}.</li>
<li>{p("분석 전 계획", "Plans before analysis")} · {plans}.</li>
<li>{notes}<br>{results}<br>{sources}</li>
<li>BodyParts3D 4.0 · The Database Center for Life Science · CC BY 4.0. {p("하지 표면 181개에 관절과 색상을 적용했습니다.", "We articulated and recolored 181 lower-body surfaces.")}</li>
</ol>
</section>"""


def render():
    d = get("effort_results")
    a = get("early_results")
    timing = get("effort_timing")
    r = get("effort_replay")["11-13"]
    q = get("early_replay")["11-13"]
    if (
        r["n"] != q["n"]
        or r["count"] != q["count"]
        or q["forecasts"]["ridge"] != r["revised"]["keep"]
    ):
        raise ValueError("Incompatible group summaries")
    if (
        a["switch"]["methods"]["ridge"]["mae"]
        != d["feedback"]["methods"]["keep"]["mae"]
    ):
        raise ValueError("Different second-minute comparator")
    return f"""<!doctype html>
<html lang="ko">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>운동 전환과 근전도 · Activity switches and EMG · Human World Model</title>
<style>{CSS}{STYLE}</style></head>
<body><input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>{first(d, a, r)}{second(d)}{third(a, q)}{fourth(d, a)}{fifth(d, a, timing)}</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/study">Human World Model · 3D ↗</a></footer>
</body></html>
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    output = render()
    if args.write:
        PAGE.write_text(output, encoding="utf-8")
    elif output != PAGE.read_text(encoding="utf-8"):
        raise SystemExit("Stale effort report")
    print("Verified", len(output.encode()), "bytes")
