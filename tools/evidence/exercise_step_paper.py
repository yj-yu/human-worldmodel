"""Render the bilingual exercise study from the locked evaluation summaries."""

from __future__ import annotations

import argparse
import json

if __package__:
    from . import exercise_step_assets as assets
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    import exercise_step_assets as assets
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p

PAGE = assets.HOME.parents[1] / "docs/research/exercise-step.html"
RESULT = "f31096c0b712ad5c2daaef0cb4b2d2b861dc1dbd"
FOLLOWUP = "536d3155f5f2a6efd4d09fc59f9acf4a7c276856"
PLAN = "4c73ee5734fc5fccfd0ee3c49efe20fe3b6d6d38"
LOCK = "37b537205b19337bfabf264e7c777e51cd36d594"
REPO = "https://github.com/yj-yu/human-worldmodel"
SITE = "?lang=auto#world/exercise-step"
WEB = "https://yj-yu.github.io/human-worldmodel/"
CHANNELS = {
    "oxygen": ("O₂", p("산소 섭취량", "Oxygen uptake"), "mL/min", 1000),
    "carbon": ("CO₂", p("이산화탄소 배출량", "Carbon dioxide output"), "mL/min", 1000),
    "ventilation": ("VE", p("분당 환기량", "Minute ventilation"), "L/min", 1),
    "breaths": ("BF", p("호흡수", "Breathing rate"), p("회/분", "breaths/min"), 1),
    "pulse": ("HR", p("심박수", "Heart rate"), "bpm", 1),
}
MODELS = {
    "action": p("다섯 신호와 부하", "Five signals + power"),
    "stage": p("같은 단계 평균 변화", "Mean stage change"),
    "single": p("산소와 부하", "O₂ + power"),
    "neural": p("신경망 두 개", "Two neural nets"),
    "blind": p("부하 전체 숨김", "All power hidden"),
    "mechanical": p("역학 기반", "Mechanical"),
    "hold": p("마지막 값 유지", "Hold last"),
    "mean": p("직전 2분 평균", "Prior two minutes"),
}
OUTSIDE = {
    "lateral": p("옆걸음", "Lateral walking"),
    "walk": p("걷기와 탱고", "Walking and tango"),
    "treadmill": p("트레드밀", "Treadmill"),
}
STYLE = """
body{max-width:1230px;font-variant-numeric:tabular-nums}
p{max-width:960px}
article{margin-top:2em}
article h2:first-child{margin-top:1em}
h3{font-size:1.11rem;line-height:1.35}
h2+small{font-size:.87rem;margin-bottom:16px}
header{max-width:1050px;padding-bottom:12px}
header p{max-width:980px}
header .note{font-size:.88rem}
.picker{padding:12px 0 4px;border:0}
.picker b{min-width:5em;font-size:.87rem}
.picker label{background:#e4ebe7;padding:7px 12px}
.picker label:hover{box-shadow:0 0 0 1px var(--teal)}
.panel{display:none;margin-top:14px}
.responses{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(255px,1fr);gap:23px;align-items:center}
.responses svg{display:block;width:100%;height:auto}
.responses figcaption{font-size:1.05rem;font-weight:600;line-height:1.4}
.responses .tag{letter-spacing:.02em}
.responses small{font-size:.82rem}
.responses table{border-top:1px solid var(--line)}
.responses caption{font-size:.94rem}
.responses td,.responses th{padding:9px 4px}
.caption{margin-top:11px;color:var(--dim);font-size:.85rem}
.key{display:flex;flex-wrap:wrap;gap:5px 18px;margin:9px 0 0;color:var(--dim);font-size:.81rem}
.key b{display:inline-flex;align-items:center;gap:6px}
.key i{display:block;border-top:3px solid var(--teal);width:18px}
.key b:first-child i{border-top:3px solid #263f53}
.key b:nth-child(2) i{border-top:2px dashed #ba592e}
.ranks{display:grid;grid-template-columns:minmax(0,.96fr) minmax(0,1.04fr);gap:22px;margin:18px 0}
.rank{display:grid;grid-template-columns:10.6em 1fr 3.1em;align-items:center;font-size:.87rem;gap:6px;border-top:1px solid #e2ece9;padding:8px 0}
.rank:first-of-type{margin-top:15px}
.rank b{text-align:right}
.rank i{display:block;background:#90a5ae;height:11px;width:var(--width);border-radius:2px}
.rank.action i,.rank.mechanical i{background:var(--teal)}
.rank.stage i,.rank.neural i{background:#b96d40}
.rank.action{color:var(--teal);font-weight:bold}
.how{background:#e6eeea;border-left:3px solid var(--teal);padding:16px 19px;font-size:.96rem;max-width:none;margin:17px 0}
.gainval{color:#00655a;font-weight:bold}
.questions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 32px}
.questions h3{margin:1.1em 0 .4em}
.questions p{font-size:.93rem;margin:.45em 0}
.calls{display:flex;column-gap:22px;row-gap:8px;flex-wrap:wrap;margin-top:15px;font-size:.87rem}
.refs{padding-left:1.5em;line-height:1.42}
.refs a{overflow-wrap:anywhere}
.mode{color:var(--dim);font-size:.83rem;margin:12px 0}
.lines{display:grid;gap:9px;margin:1em 0}
.lines div{display:grid;grid-template-columns:2.5em minmax(0,1fr);align-items:baseline;gap:10px}
.lines p{font-size:.9rem;margin:0}
.lines b{font-size:.92rem;line-height:2;border-top:2px solid;color:var(--teal)}
.right,.left{color:var(--teal);font-weight:bold}
.left{color:var(--orange)}
.endpoint{font-size:.89rem;margin-top:14px}
.endpoint td,.endpoint th{padding-block:13px}
.endpoint td:nth-child(4) small{font-size:.76rem}
.endpoint td:nth-child(2){color:var(--teal);font-weight:bold}
.inline{display:inline-block;color:var(--dim);font-size:.81em;font-weight:normal}
@media(max-width:1080px){
 .responses,.ranks{grid-template-columns:minmax(0,1fr)}
 .responses{gap:16px}
 .rank{font-size:.94rem}
}
@media(max-width:740px){
 .questions{grid-template-columns:minmax(0,1fr)}
 .endpoint{font-size:clamp(12px,3.6vw,15px)}
 .picker label{padding:7px 9px}
 .picker b{width:100%}
 .rank{font-size:.81rem;grid-template-columns:9em 1fr 3.1em}
 .rank i{height:9px}
 .endpoint th,.endpoint td{padding:9px 3px}
 .endpoint td:nth-child(4) small{font-size:clamp(10px,2.95vw,13px)}
 .how{font-size:.94rem;padding:12px 13px}
 .responses{padding:16px 12px}
 .key{font-size:.81rem;gap:4px 11px}
 .responses svg{margin:7px 0 0;width:100%}
}
@media(max-width:390px){
 .picker label{padding:7px 4px;font-size:.79rem}
 .endpoint th,.endpoint td{padding:9px 2px}
 .responses{padding:13px 9px}
 .responses figcaption{font-size:.94rem}
 .rank{font-size:.77rem}
 .lines div{gap:3px;grid-template-columns:1.9em 1fr}
}
@media print{
 *{print-color-adjust:exact;-webkit-print-color-adjust:exact}
 :root{font-size:10.3pt;line-height:1.41}
 body{padding:0;max-width:none}
 header{padding:0}
 h1{font-size:24pt}
 header p{font-size:11.5pt}
 h2{font-size:16.5pt;margin:1.05em 0 .4em}
 h3{font-size:11.5pt}
 article{margin:0;padding-top:12px}
 article h2:first-child{margin-top:0}
 figure{padding:12px}
 .calls,.picker{display:none}
 .responses{grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:16px}
 .responses figcaption{font-size:1rem}
 .responses svg{margin:6px 0 0}
 .responses td,.responses th{padding:7px 3px}
 .responses small,.key{font-size:.84rem}
 .ranks,.questions{grid-template-columns:repeat(2,minmax(0,1fr));gap:0 18px}
 .ranks{margin:13px 0}
 .ranks figcaption{font-size:12pt}
 .rank{font-size:.92rem;grid-template-columns:10.4em 1fr 3em;padding:6px 0}
 .rank i{height:8px}
 .rank:first-of-type{margin-top:7px}
 .questions p{font-size:9.9pt}
 table,.endpoint{font-size:9.5pt}
 .endpoint td,.endpoint th{padding:7px 5px}
 .endpoint tbody th small,.endpoint td:nth-child(4) small{display:inline;margin-inline-start:6px}
 .endpoint td:nth-child(4){width:37%}
 .lines{margin:9px 0}
 .lines b{line-height:1.5}
 .how,.mode,article h3{margin-top:10px}
 .questions h3{margin:.86em 0 .3em}
 .endpoint small,.endpoint td:nth-child(4) small,th small{font-size:8pt}
 .refs,.mode,.caption,header .note{font-size:9pt}
 .lines{gap:7px}
 .lines p{font-size:9.7pt}
 .how{padding:10px 13px;font-size:10.3pt}
}
"""


def number(x, k, places=None):
    _, _, _, scale = CHANNELS[k]
    if places is None:
        places = 0 if scale == 1000 else 1
    return f"{x * scale:.{places}f}"


def signed(x, k, places=2):
    return ("−" if x < 0 else "+") + number(abs(x), k, places)


def band(pair, k="oxygen", places=2):
    return "[" + ", ".join(signed(x, k, places) for x in pair["interval"]) + "]"


def error(row, k, model, places=2):
    return number(row["signals"][k][model]["mae"], k, places)


def table(head, rows, caption="", css=""):
    title = f"<caption>{caption}</caption>" if caption else ""
    labels = "".join(f'<th scope="col">{x}</th>' for x in head)
    body = "".join(
        f'<tr><th scope="row">{name}</th>'
        + "".join(f"<td>{v}</td>" for v in values)
        + "</tr>"
        for name, *values in rows
    )
    return f'<table class="{css}">{title}<thead><tr>{labels}</tr></thead><tbody>{body}</tbody></table>'


def plot(k, group):
    idx = list(CHANNELS).index(k)

    def column(key):
        return [row[idx] for row in group[key]]

    measured = column("history") + column("observed")
    first, revised = column("action"), column("updated")
    points = measured + first + revised
    padding = max((max(points) - min(points)) * 0.12, (0.018, 0.018, 0.5, 0.4, 1)[idx])
    low, high = min(points) - padding, max(points) + padding

    def y(v):
        return round(200 - 163 * (v - low) / (high - low), 2)

    def x(i):
        return 58 + 56 * i

    def text(tx, ty, label, anchor="middle", color="#385060"):
        return f'<text x="{tx}" y="{ty}" text-anchor="{anchor}" fill="{color}">{label}</text>'

    out = [
        '<svg viewBox="0 0 532 242" role="img" font-size="16" xmlns="http://www.w3.org/2000/svg">',
        "<title>−120 … 0 … +60 … +120 s · " + CHANNELS[k][0] + "</title>",
        '<rect x="58" y="32" width="224" height="173" fill="#f2f4f4"/>',
        '<rect x="394" y="32" width="112" height="173" fill="#ddf2ec"/>',
        text(170, 20, f"{group['from']} W"),
        text(338, 20, f"{group['to']} W"),
        text(450, 20, "+60 s ↻", color="#00655a"),
    ]
    for i in range(5):
        v = low + i * (high - low) / 4
        out.append(f'<path d="M58 {y(v)}H506" stroke="#d3dddd"/>')
        if i % 2 == 0:
            out.append(text(50, y(v) + 5, number(v, k), "end"))
    for i in range(0, 9, 2):
        label = ["−120", "−60", "0", "+60", "+120"][i // 2]
        out.append(text(x(i), 229, label))
        if i in (4, 6):
            out.append(
                f'<path d="M{x(i)} 32V205" stroke="#63837e" stroke-dasharray="3,5"/>'
            )

    def trace(values, offset, color, kind):
        dashed = ' stroke-dasharray="6 4"' if kind == 1 else ""
        for j, val in enumerate(values):
            left, cy = x(j + offset), y(val)
            mid = left + 28
            out.append(
                f'<path d="M{left + 1} {cy}h54" stroke="{color}" stroke-width="3.3"{dashed}/>'
            )
            if kind == 0:
                mark = f'<circle cx="{mid}" cy="{cy}" r="4.7"'
            elif kind == 1:
                mark = f'<path d="M{mid - 14} {cy - 5}l5 5 -5 5 -5 -5Z"'
            else:
                mark = f'<rect x="{mid + 10}" y="{cy - 4.6}" width="9.2" height="9.2"'
            out.append(mark + f' fill="{color}" stroke="#fff" stroke-width="1.2"/>')

    trace(measured, 0, "#263f53", 0)
    trace(first, 4, "#ba592e", 1)
    trace(revised, 6, "#007562", 2)
    out.append("</svg>")
    return "".join(out)


def figure(k, group):
    idx = list(CHANNELS).index(k)
    _, name, unit, _ = CHANNELS[k]
    load = group["to"]
    n = group["n"]
    first = p("처음 예측", "Initial")
    again = p("갱신", "Update")
    actual = p("실측", "Observed")
    labels = "".join(f"<b><i></i>{s}</b>" for s in (actual, first, again))
    rows = [
        [
            f"{i * 30}–{(i + 1) * 30}",
            number(obs[idx], k),
            number(fc[idx], k),
            number(group["updated"][i - 2][idx], k) if i >= 2 else "—",
        ]
        for i, (obs, fc) in enumerate(
            zip(group["observed"], group["action"], strict=True)
        )
    ]
    tab = table(
        [p("초", "s"), actual, first, again],
        rows,
        p("부하 선택 이후", "Following the decision") + " · " + unit,
    )
    row = group["scores"][k]
    mae = [number(row[m]["mae"], k, 2) for m in ("action", "updated")]
    return f"""<figure class="panel w{load} {k}">
<div class="responses"><div><figcaption><span class="tag">{n} {p("명", "riders")}</span>{name} · {unit}</figcaption>
<div class="key">{labels}</div>{plot(k, group)}</div>
<div>{tab}
<p><small>{p("60–120초 개인별 절대오차 평균", "Mean absolute error per rider, 60–120 s")}</small>
<b>{mae[0]} → <span class="gainval">{mae[1]}</span></b> {unit}</p>
<small>{p("전후 모두 같은 사람을 비교합니다.", "Both forecasts cover the same people.")}</small></div>
</div></figure>"""


def explore(data):
    groups = dict(sorted(data["context"]["stages"].items(), key=lambda x: int(x[0])))
    rules, inputs, pickers = [], [], []
    loads = {
        f"w{w}": ("75 W" if w == "75" else f"{g['from']}→{g['to']}")
        for w, g in groups.items()
    }
    signals = {
        k: f"{tag} · {name}" if k in ("breaths", "pulse") else tag
        for k, (tag, name, _, _) in CHANNELS.items()
    }
    for name, title, options, selected in (
        ("power", p("부하 (W)", "Power (W)"), loads, "w130"),
        ("signal", p("측정 신호", "Signal"), signals, "oxygen"),
    ):
        labels = []
        for key, label in options.items():
            checked = " checked" if key == selected else ""
            inputs.append(f'<input type="radio" name="{name}" id="{key}"{checked}>')
            labels.append(f'<label for="{key}">{label}</label>')
            rules.append(
                f"#{key}:checked~.picker [for={key}]{{background:#00655a;color:white}}"
            )
            rules.append(
                f"#{key}:focus-visible~.picker [for={key}]{{outline:3px solid #a43d15}}"
            )
        pickers.append(f'<div class="picker"><b>{title}</b>{"".join(labels)}</div>')
    figures = []
    for w, g in groups.items():
        for k in CHANNELS:
            rules.append(f"#w{w}:checked~#{k}:checked~.w{w}.{k}{{display:block}}")
            figures.append(figure(k, g))
    return "\n".join(rules), "\n".join(inputs + pickers + figures)


def relative(r, reference, method):
    oxygen = r["signals"]["oxygen"]
    return f"{100 * (1 - oxygen[method]['mae'] / oxygen[reference]['mae']):.1f}%"


def ranking(data):
    main = data["cycling"]["minute"]
    first = data["context"]["first"]
    oxygen = {**main["signals"]["oxygen"], **first["signals"]["oxygen"]}
    scale = max(oxygen[k]["mae"] for k in MODELS)
    ranks = "".join(
        f'<div class="rank {k}"><span>{title}</span><i style="--width:{100 * oxygen[k]["mae"] / scale:.3f}%"></i><b>{number(oxygen[k]["mae"], "oxygen", 1)}</b></div>'
        for k, title in MODELS.items()
    )
    pair = main["pairs"]["action-mechanical"]
    stage = first["pairs"]["action-stage"]
    neural = main["pairs"]["neural-action"]

    def contrast(label, pair):
        return f"<p><b>{label}</b><br>{signed(pair['delta'], 'oxygen')} {band(pair)} · {pair['lower']}/{main['n']} {p('개선', 'improved')}</p>"

    return f"""<h2>{p("부하를 올린 직후 첫 1분", "The first minute of harder cycling")}</h2>
<div class="ranks"><figure><figcaption>{p("산소 섭취량의 평균절대오차", "Oxygen uptake MAE")}</figcaption>
<small>mL/min · {main["count"]} {p("회 부하 증가", "increases")} · {p("작을수록 정확", "lower is better")}</small>
{ranks}</figure>
<div><b>{p("같은 사람 안에서의 오차 차이", "Paired differences in error")}</b>
<small>{p("앞 방법에서 뒤 방법을 뺀 값 [95% 구간], mL/min", "First method minus second [95% interval], mL/min")}</small>
{contrast(p("공동 선형 − 역학 기반", "Joint linear − mechanical"), pair)}
{contrast(p("공동 선형 − 단계별 평균 변화", "Joint linear − mean stage change"), stage)}
{contrast(p("신경망 − 공동 선형", "Neural − joint linear"), neural)}
<p class="caption">{p("단계별 평균은 훈련 참가자들이 같은 단계에서 보인 변화량의 평균을 각자의 직전 2분 평균에 더합니다. 이 비교에서는 공동 선형 모형의 우위가 뚜렷하지 않았습니다.", "The stage control adds the training riders’ mean change at this step to each rider’s own two-minute baseline. We found no clear advantage for the joint model over this rule.")}</p></div></div>"""


def interval_cell(pair, k):
    return f"{signed(pair['delta'], k)}<small>{band(pair, k)}</small>"


def updates(data, raw):
    r = data["context"]["second"]
    pairs = raw["nominal"]["long_second"]["metrics"]
    later = raw["sensitivity"]["long_second"]["metrics"]["oxygen"]["paired"][
        "updated-action"
    ]
    rows = []
    for k, (abbr, name, unit, _) in CHANNELS.items():
        paired = pairs[k]["paired"]["updated-action"]
        rows.append(
            [
                f"{abbr}<small>{unit}</small>",
                error(r, k, "updated"),
                error(r, k, "action"),
                interval_cell(paired, k),
                f"{paired['lower']}/{r['n']}",
            ]
        )
    results = table(
        [
            p("신호", "Signal"),
            p("갱신", "Update"),
            p("처음", "Initial"),
            p("차이 [95% 구간]", "Δ [95% interval]"),
            p("개선", "Better"),
        ],
        rows,
        css="endpoint",
    )
    rows2 = []
    for k, (abbr, name, unit, _) in CHANNELS.items():
        paired = pairs[k]["paired"]["updated-updated_stage"]
        rows2.append(
            [
                f"{abbr}<small>{unit}</small>",
                error(r, k, "updated"),
                error(r, k, "updated_stage"),
                interval_cell(paired, k),
                f"{paired['lower']}/{r['n']}",
            ]
        )
    stage = table(
        [
            p("신호", "Signal"),
            p("선형", "Linear"),
            p("단계", "Stage"),
            p("차이 [95% 구간]", "Δ [95% interval]"),
            p("개선", "Better"),
        ],
        rows2,
        css="endpoint",
    )
    return f"""<article><h2>{p("검사 도중 첫 1분을 측정하면", "What a minute of measurements adds")}</h2>
<p>{p("두 번째 1분의 오차만 비교합니다. 두 예측 모두 끝까지 관측된 172회의 부하 증가를 대상으로 합니다.", "We compare error in the second minute alone. Both methods cover the same 172 increases with complete two-minute follow-up.")}</p>
<div class="lines"><div><b>0 s</b><p>{p("직전 2분의 호흡과 심박, 부하 계획을 이용해 다음 30초를 예측합니다. 방금 예측한 값을 다음 입력으로 삼아 네 구간을 연이어 계산했습니다.", "Predict the next 30 s from the previous two minutes of respiration and pulse plus the workload plan. Feed each forecast back into the next step for four bins.")}</p></div>
<div><b>60 s</b><p>{p("끝난 두 구간의 예측을 실측으로 바꿔 입력합니다. 모델의 가중치는 그대로 두고 남은 두 구간을 다시 계산했습니다.", "Replace the first two predicted inputs with their readings. Keep the fitted weights fixed and issue the two remaining forecasts again.")}</p></div>
<div><b>120 s</b><p>{p("나중에 공개한 60~120초의 기록을 처음 예측과 갱신 예측에 각각 대조했습니다. 이 기록은 두 예측 모두 볼 수 없었습니다.", "Score the initial and updated forecasts against the newly revealed observations for seconds 60–120. Neither forecast had seen those values.")}</p></div></div>
<h3>{p("갱신하면 원래 예측보다 얼마나 정확해지나?", "How much did the original forecast improve?")}</h3>
{results}
<p class="mode">{p("VE는 분당 환기량, BF는 호흡수, HR은 심박수입니다. 차이는 갱신 후 평균절대오차에서 처음 오차를 뺀 값이며, 마지막 열은 오차가 줄어든 인원입니다.", "VE is minute ventilation, BF is breathing frequency and HR is heart rate. Δ is updated minus initial MAE. The last column counts riders whose errors fell.")}</p>
<h3>{p("같은 시점에 단계별 평균도 갱신하면?", "What if we also update the stage average?")}</h3>
{stage}
<p class="mode">{p("두 방법 모두 최근 2분을 봤습니다. 차이는 갱신한 공동 선형 모형에서 갱신한 단계 평균의 오차를 뺀 값입니다.", "Both methods use the latest two minutes. Δ is the updated joint linear MAE minus the updated stage MAE.")}</p>
<p class="how">{p("산소 오차가 줄어든 데에는 더 최근의 기록을 쓴 효과가 포함됩니다. 단계 평균도 갱신했을 때 산소 오차의 차이는 불확실합니다. 나머지 네 신호에서는 공동 모형의 오차가 더 작았습니다. 여러 신호를 비교한 데 대한 보정은 하지 않았습니다.", "Fresher observations contribute to the reduction in oxygen error. When both methods received them, their oxygen errors were difficult to distinguish. The joint fit had smaller errors for the other four signals. These exploratory contrasts have no adjustment for multiple testing.")}</p>
<p class="mode">{p("모든 경계를 5초 늦춰 다시 학습한 경우의 산소 오차 변화", "Oxygen error after shifting all bins 5 s later and refitting, updated minus initial")} · {signed(later["delta"], "oxygen")} {band(later)} mL/min</p>
</article>"""


def methods(data):
    r = data["cycling"]["steady"]
    drift = data["later"]["pairs"]["action-mechanical"]
    rows = []
    for k, label in OUTSIDE.items():
        study = data["outside"][k]
        rows.append(
            [
                label,
                study["n"],
                f"{study['count']:,}",
                error(study, "oxygen", "hold", 1),
                error(study, "oxygen", "joint", 1),
            ]
        )
    transfer = table(
        [
            p("동작", "Motion"),
            p("코드", "Codes"),
            p("구간", "Bins"),
            p("유지", "Hold"),
            p("공동", "Joint"),
        ],
        rows,
        p("다음 30초의 산소 오차", "Next 30 s oxygen MAE") + " · mL/min",
    )

    def link(commit, label):
        return f'<a href="{REPO}/commit/{commit}">{label} ↗</a>'

    return f"""<article>
<h2>{p("어디까지 맞았나", "Where the forecasts failed")}</h2>
<div class="questions">
<div><h3>{p("부하를 유지한 46명", "46 riders at steady power")}</h3>
<p>{p("75 W 준비 운동 3분째부터 5분째까지 직전 2분 평균이 공동 모형보다 정확했습니다. 산소 오차가 줄어든 사람은 18명이었습니다.", "From minute three to minute five of the 75 W warm-up, the preceding two-minute average outperformed the joint model. The joint model improved oxygen error for 18 riders.")}</p>
<p><b>{p("평균", "Mean")} {error(r, "oxygen", "mean", 1)} · {p("공동", "Joint")} {error(r, "oxygen", "action", 1)}</b> mL/min</p>
<p>{p("따라서 일정한 부하, 부하를 내릴 때, 휴식에서 운동을 시작할 때를 구분해야 합니다. 뒤의 두 상황은 검증하지 않았습니다.", "Constant power, a drop in power and exercise onset from rest are distinct settings. The last two remain untested.")}</p></div>
<div><h3>{p("자전거에서 보행으로", "From cycling to walking")}</h3>
{transfer}
<p>{p("심박과 부하를 제외해 훈련한 호흡 모형은 세 자료 모두에서 마지막 값 유지보다 산소 오차가 컸습니다. 참여자 코드가 자료 사이에 겹칠 수 있습니다.", "A separate cycling model trained without pulse or power lost to holding the latest value in all three releases. Participant codes may overlap across releases.")}</p></div></div>
<h2>{p("재현을 위한 조건", "How we ran the comparisons")}</h2>
<div class="questions">
<div><h3>{p("어떤 자료를 썼나", "Records and timing")}</h3>
<p>{p("브르노 BUT CGM 첫 운동부하검사 54건의 33,840행을 점검했습니다. 첫 단계가 맞지 않는 8건을 제외해 46명이 남았습니다. 75 W를 5분간 유지한 뒤 2분마다 100, 130, 160, 190 W로 올리는 구간을 썼습니다.", "We screened 33,840 rows from 54 initial BUT CGM exercise tests in Brno. Eight missed the opening protocol, leaving 46 riders. Five minutes at 75 W preceded two-minute steps at 100, 130, 160 and 190 W.")}</p>
<p>{p("30초마다 5회 이상, 첫 호흡과 마지막 호흡 사이 18초 이상, 공백 10초 이하를 요구했습니다. 계획한 216회 중 이력이 부족한 35회와 결과가 짧은 3회를 빼면 첫 1분은 178회, 2분까지 남은 것은 172회입니다.", "Each bin needed at least five breaths spanning 18 s or longer, with gaps at most 10 s. Of 216 planned rises, 35 lacked histories and three more lacked a full minute. We scored 178 rises at one minute and 172 at two.")}</p></div>
<div><h3>{p("무엇을 학습했나", "Learning the next change")}</h3>
<p>{p("각각의 현재값과 세 번의 변화량, 이전 부하와 예정 부하에서 얻은 특징 25개로 다음 변화량 다섯 개를 맞혔습니다. 사람별 가중치가 같은 릿지 회귀와 두 신경망의 평균을 비교했습니다.", "Twenty-five features encode five current levels, three changes per signal and power history plus the planned step. We predicted five increments with equally weighted riders, comparing ridge regression to the average of two neural networks.")}</p>
<p>{p("릿지 벌점은 0.03입니다. 신경망은 25→24→12→5, tanh, AdamW 240회로 고정했습니다. 역학 기준은 1 W당 산소 10.8 mL/분, 시정수 45초를 쓰고 직전 2분의 평균 잔차를 더했습니다.", "The ridge penalty was 0.03. Each 25→24→12→5 tanh network ran for 240 AdamW steps. The mechanical reference used 10.8 mL/min per W and a 45 s time constant plus the mean residual over the prior two minutes.")}</p></div>
<div><h3>{p("오차는 어떻게 계산했나", "Validation unit")}</h3>
<p>{p("5분할 평가에서 검사 대상자의 전체 기록을 학습에서 뺐습니다. 구간별 절대오차를 개인 안에서 평균한 뒤 46명에 같은 비중을 줬습니다. 95% 구간은 사람을 짝지어 10,000회 재표집한 값으로 모델 재학습의 변동을 포함하지 않습니다.", "Five-fold evaluation excluded each test rider’s entire record. We averaged absolute errors within rider, then equally across riders. The 95% intervals use 10,000 paired rider resamples with predictions fixed. They omit refitting uncertainty.")}</p>
<p class="mode">{p("경계를 5초 늦춘 첫 1분의 산소 오차 차이, 공동 선형 − 역학", "First-minute oxygen error with a 5 s delay, joint minus mechanical")} · {signed(drift["delta"], "oxygen", 1)} {band(drift, places=1)} mL/min</p></div>
<div><h3>{p("무엇이 남았나", "Open questions")}</h3>
<p>{p("첫 분석을 본 뒤 단계별 비교와 60초 갱신을 따로 계획했습니다. 정해진 부하 순서와 시간을 분리하기 어렵습니다. 같은 상태에서 부하를 달리한 개인 효과를 검증하려면 순서를 바꿔 반복하는 별도 검사가 필요합니다.", "Stage controls and 60 s updates were planned after inspecting the first analysis. Time and workload follow the same schedule. Testing an individual effect calls for repeated, counterbalanced loads at comparable starting states.")}</p>
<p>{p("이 결과는 한 자전거 검사에서 모은 기기 평균에 한정됩니다. 식사 효과와 3D 동작의 세부 시점, 실제 개인의 운동 능력은 여기서 검증하지 않았습니다.", "These comparisons concern instrument means in one cycling protocol. Meal effects, fine motion timing and individual exercise capacity remain untested here.")}</p></div></div>
<div class="calls">
{link(PLAN, p("최초 계획", "Plan"))}
{link(LOCK, p("분석 고정", "Locked analysis"))}
{link(FOLLOWUP, p("후속 계획", "Follow-up plan"))}
<a href="{REPO}/blob/{RESULT}/tools/evidence/EXERCISE_STEP.md">{p("재현 절차와 결과", "Reproduce the results")} ↗</a>
<a href="{REPO}/blob/{RESULT}/tools/evidence/exercise_step_fit.json">{p("학습 모델", "Fitted model")} ↗</a>
</div>
<p class="mode">{p("집단 평균과 모형을 위해 재분석한 원자료", "Sources reanalysed for group summaries and models")} · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></p>
<ol class="refs">
<li>Šaclová L, Nemcova A, Goldschmidt T et al. BUT CGM 1.0.0. PhysioNet. <a href="https://doi.org/10.13026/hv8f-3w60">10.13026/hv8f-3w60</a></li>
<li>Biancardi C M, Bona R, Parada et al. REDATA 2307. <a href="https://doi.org/10.60895/redata/gxgohs">10.60895/redata/gxgohs</a></li>
<li>Torres, Biancardi, Fábrica et al. REDATA 2273. <a href="https://doi.org/10.60895/redata/mzjkha">10.60895/redata/mzjkha</a></li>
<li>Biancardi C M et al. Mendeley Data v1. <a href="https://doi.org/10.17632/vmwrtj29kr.1">10.17632/vmwrtj29kr.1</a></li>
</ol>
<p class="mode"><a href="{REPO}/tree/{RESULT}/tools/evidence">github.com/yj-yu/human-worldmodel · {RESULT[:8]}</a> · <a href="{WEB}research/exercise-step.html">yj-yu.github.io/human-worldmodel/research/exercise-step.html</a></p>
</article>"""


def render():
    data = assets.values()
    raw = json.loads(assets.read("controls", assets.CONTROLS))
    css, panels = explore(data)
    first = data["cycling"]["minute"]
    second = data["context"]["second"]
    reduction = relative(first, "mechanical", "action")
    gain = relative(second, "action", "updated")
    return f"""<!doctype html>
<html lang="ko">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>운동 중 1분의 가치 · A minute of measurements during cycling · Human World Model</title>
<style>{CSS}{STYLE}{css}</style></head>
<body>
<input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main><header>
<div class="kicker">62 &nbsp; / &nbsp; {p("연구 초안 · 동료 심사 전", "RESEARCH DRAFT · NOT PEER REVIEWED")} &nbsp; / &nbsp; BRNO · 46</div>
<h1>{p("운동 중 1분을 더 측정하면 다음 1분을 더 잘 맞힐까?", "Does a minute of readings improve forecasts during cycling?")}</h1>
<p>{p(f"자전거 부하를 높인 뒤 60초를 관측해 예측을 갱신하자 다음 1분의 산소 섭취량 오차가 {gain} 줄었습니다. 46명 중 33명의 오차가 감소했습니다.", f"After the workload rose, we measured 60 seconds and updated the forecast. Oxygen uptake error in the next minute fell {gain}, with lower error in 33 of 46 riders.")}</p>
<p class="note">{p(f"첫 1분에는 다섯 신호를 함께 쓴 선형 모형의 오차가 역학 기준보다 {reduction} 작았습니다. 같은 단계의 평균 변화와 비교하면 차이는 뚜렷하지 않았습니다. 갱신과 단계 비교는 후속 탐색 분석입니다.", f"In the first minute, a joint linear model reduced error by {reduction} against a mechanical forecast. Its advantage over the average change at the same stage was uncertain. The update and stage comparisons are exploratory follow-ups.")}</p>
<div class="links"><a href="../{SITE}/update">{p("3D에서 60초 갱신 보기", "Inspect the 60 s update in 3D")} ↗</a>
<a href="../{SITE}">{p("부하 직접 바꾸기", "Try a load change")}</a>
<a href="./cycle-breath.html">{p("관련 연구 · 호흡 보정", "Related · breathing calibration")}</a></div>
</header>
<section>{panels}
<p class="caption">{p("각 선은 같은 부하에서 2분을 마친 사람들의 30초 구간 평균입니다. 그래프에서 선이 겹쳐도 개인별 오차는 클 수 있습니다. 아래의 오차는 각 사람의 예측과 실측부터 비교했습니다.", "Each line averages 30 s bins across riders who completed two minutes at that load. Close group curves can conceal large individual errors. We scored each rider’s forecasts against their own readings before averaging.")}</p></section>
{ranking(data)}
{updates(data, raw)}
{methods(data)}
</main><footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="../{SITE}/study">Human World Model · 3D ↗</a></footer>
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
