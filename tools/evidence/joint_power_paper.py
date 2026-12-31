"""Report level-walking calibration and its transfer to a second laboratory."""

from __future__ import annotations

import argparse
import json
from statistics import fmean

if __package__:
    from . import activity_change_paper as a
else:
    import activity_change_paper as a

e = a.e
p, n, table = e.p, e.n, e.table
SITE, BASE, section, linkset, interval, pct = (
    a.SITE,
    a.BASE,
    a.section,
    a.linkset,
    a.interval,
    a.pct,
)
PAGE = e.PAGE.with_name("joint-power.html")
GRID = (
    e.HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_joint_power_data.js"
)
STYLE = """
.pow .keys{margin-top:4px}
.pow svg{max-width:780px;margin:0 auto}
.pow .traces{display:grid;grid-template-columns:minmax(0,2.35fr) minmax(0,1fr);gap:24px;align-items:center}
.readout{display:grid;gap:4px;font-variant-numeric:tabular-nums}
.readout > div{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px;padding:7px 10px;background:#f0f2ef}
.readout strong{font-size:1.13em}
.multipliers{display:grid;grid-template-columns:6rem 1fr 1fr;gap:5px 16px;font-size:.89rem}
.multipliers .row{display:grid;grid-template-columns:minmax(0,1fr) 3.6rem;align-items:center;text-align:right;font-variant-numeric:tabular-nums}
.multipliers i,.multipliers u{display:block;height:10px;background:#dce4e2}
.multipliers u{background:#00655a}
.multipliers .row.up u{background:#aa4521}
.peak-warn{border-left:3px solid #a33b13;background:#f4e7df;padding:13px 15px}
.peak-warn b{color:#90300c}
.pow figcaption{margin:0 0 6px}
@media(max-width:760px){
 .pow .traces{grid-template-columns:1fr;gap:7px}
 .pow .readout{grid-template-columns:repeat(3,minmax(0,1fr));font-size:.9rem}
 .pow .readout>div{padding:6px}
 table{font-size:.84rem}
 th{white-space:normal}
}
@media(max-width:575px){
 .pow{padding:12px}
 .pow svg text{font-size:19px}
 .pow .readout>div{display:grid;font-size:.9em}
 .multipliers{gap:4px 10px;grid-template-columns:4rem 1fr 1fr;font-size:.79rem}
 .multipliers .row{display:flex;flex-direction:column-reverse;align-items:end}
 .multipliers i{width:100%}
 table{font-size:11.7px}
 td,th{padding:7px 2px}
}
@media(max-width:370px){
 .summary div{grid-template-columns:91px 1fr}
 table{font-size:10.4px}
 td,th{padding-inline:1px}
 .pow .readout strong{font-size:1em}
}
@media print{
 :root{font-size:10.65pt;line-height:1.46}
 table{font-size:9.3pt}
 p.hint{font-size:9.7pt}
 .pow .traces{grid-template-columns:minmax(0,2.6fr) minmax(0,1fr);gap:14px}
 .pow .readout{grid-template-columns:1fr}
 .pow{padding:14px 15px}
 .pow .keys{font-size:9pt}
 .pow svg{max-height:207px}
 .multipliers{gap:3px 19px;font-size:9.3pt}
 .refs{font-size:9.35pt}
 .refs li{padding:1px 0}
 .peak-warn{padding:9px 14px}
}
"""
JOINTS = [p("고관절", "Hip"), p("무릎", "Knee"), p("발목", "Ankle")]
DOWN, UP = p("내리막", "Downhill"), p("오르막", "Uphill")
GEN, ABS = p("생성", "Generation"), p("흡수", "Absorption")
MODEL, ALL = p("방법", "Method"), p("전체", "Overall")
GROUP = p("집단 기준", "Group")
FULL = p("전체 차이", "Full")
FROZEN = p("학습 비율", "Weighted")
TEAL = "#00665c"
COPPER = "#a24119"
VIOLET = "#535484"


def read():
    dev = e.get("joint_power_results")
    ramp = e.get("ramp_transfer_results")
    fit = e.get("ramp_transfer_fit")
    grid = json.loads(
        GRID.read_text(encoding="utf-8")
        .split("JointPowerData = ", 1)[1]
        .removesuffix(";\n")
    )
    if (
        fit != ramp["source"]
        or grid["b"] != fit["b"]
        or fit["source"] != dev["archive"]
        or grid["plans"] != [dev["plan"], ramp["plan"]]
        or dev["primary"]["people"] != grid["people"]
        or grid["people"] != 10
        or ramp["primary"]["quality"]["complete"] != grid["overground"]["people"]
        or grid["overground"]["people"] != 19
        or grid["overground"]["shift"] != ramp["directLag"]
        or ramp["primary"]["lag"] != [grid["overground"]["localShift"]] * 2
        or grid["source"][1] != ramp["target"]
        or grid["speeds"] != [0.8, 1.0, 1.2]
        or grid["degrees"] != [-10, -5, 0, 5, 10]
        or grid["joints"] != ["Hip", "Knee", "Ankle"]
        or ramp["replicates"] != dev["replicates"]
    ):
        raise ValueError("Inconsistent treadmill and ramp summaries")
    curves = grid["validation"]["phaseMAE"]["local"]
    for idx, k in enumerate(("group", "frozen")):
        for side, rows in enumerate(curves[idx]):
            for j, x in enumerate(rows):
                match = ramp["primary"]["local"]["metrics"][k]["byCondition"][side][j]
                if abs(fmean(x) - match) > 0.000051:
                    raise ValueError("Local curve and score disagree")
    return dev, ramp, grid


def plot(heading, caption, lines, ticks, selected=None):
    """Label the curves in HTML too. Retain the two sampled endpoints."""
    colors = [TEAL, COPPER, VIOLET]
    w, h = 440, 166
    x0, y0 = 44, 17
    paths = []
    parts = []
    legend = []
    side = []

    def y(v):
        return y0 + h * (ticks[-1] - v) / (ticks[-1] - ticks[0])

    def x(i):
        return x0 + w * i / (length - 1)

    length = len(lines[0][1])
    for tick in ticks:
        z = y(tick)
        color = "#829993" if tick == 0 else "#dfe7e3"
        label = str(tick).replace("-", "−")
        parts.append(
            f'<text x="38" y="{z + 5:.1f}" text-anchor="end">{label}</text><path d="M{x0} {z:.1f} h{w}" stroke="{color}"/>'
        )
    for i in range(5):
        t = x0 + w * i / 4
        parts.append(f'<text x="{t}" y="207" text-anchor="middle">{25 * i}%</text>')
    if selected is not None:
        parts.append(
            f'<path d="M{x(selected):.2f} {y0} v{h}" stroke="#294946" stroke-dasharray="3 3"/>'
        )
    for j, (label, row) in enumerate(lines):
        if len(row) != length or min(row) < ticks[0] or max(row) > ticks[-1]:
            raise ValueError("Plot range")
        col = colors[j]
        coords = " ".join(f"{x(i):.2f},{y(v):.2f}" for i, v in enumerate(row))
        legend.append(f'<span class="k"><i style="background:{col}"></i>{label}</span>')
        dash = 'stroke-dasharray="6 4"' if j == 2 else ""
        paths.append(
            f'<polyline points="{coords}" fill="none" stroke="{col}" stroke-linejoin="round" stroke-width="2.7" {dash}/>'
        )
        if selected is not None:
            v = row[selected]
            paths.append(
                f'<circle cx="{x(selected):.2f}" cy="{y(v):.2f}" r="4.5" fill="{col}" stroke="white" stroke-width="1.6"/>'
            )
            side.append(
                f'<div><span>{label}</span><strong style="color:{col}">{n(v, 2, True)}</strong></div>'
            )
    svg = f'<svg aria-hidden="true" viewBox="0 0 520 219" font-size="15">{"".join(parts + paths)}</svg>'
    if side:
        svg = (
            f'<div class="traces">{svg}<div class="readout">{"".join(side)}</div></div>'
        )
    return f"""<figure class="pow"><figcaption>{heading}</figcaption>
    <div class="keys">{"".join(legend)}</div>{svg}
    <p class="hint">{caption}</p></figure>"""


def lead(d, r, g):
    # Rounded grid summaries provide an illustration. All test errors use the
    # held-out calculations in the original study reports.
    primary = d["primary"]
    near = r["primary"]["local"]
    far = r["primary"]["direct"][1]
    down = g["grid"][1][0]["power"]
    index = down[1].index(min(down[1]))
    at = pct(index / (len(down[1]) - 1))
    mark = plot(
        p("한 보행 주기에서 세 관절의 파워", "Power at three joints over a stride")
        + " · W/kg",
        p(
            f"−10° 트레드밀, 1.0 m/s. 10명의 평균입니다. 발이 닿고 한 주기의 {at}가 지났을 때 무릎은 기계적 에너지를 흡수하고 발목은 에너지를 냅니다. 그림은 화면과 같은 집단 평균이며 예측 오차는 아래에서 따로 평가했습니다.",
            f"−10° treadmill, 1.0 m/s. At {at} of a stride from foot strike, the knee absorbs mechanical energy as the ankle generates it. The curves show the same ten-person means as the viewer. We evaluated predictions separately.",
        ),
        list(zip(JOINTS, down, strict=True)),
        [-3, -2, -1, 0, 1, 2, 3],
        index,
    )

    def change(comp, base, key):
        return pct(1 - comp[key]["mae"] / comp[base]["mae"])

    values = e.highlight(
        [
            (
                change(primary["metrics"], "midpoint", "learned"),
                p("트레드밀 · 10명", "Treadmill · 10 people"),
            ),
            (
                change(near["metrics"], "group", "frozen"),
                p("경사로 · 현지 기준 · 19명", "Ramp · Local reference · 19 people"),
            ),
            (
                change(far["metrics"], "group", "frozen"),
                p("같은 19명 · 현지 경사 자료 없이", "Same 19 · No local ramp records"),
            ),
        ]
    )

    def knee(key):
        return fmean(s[0][1] for s in primary["metrics"][key]["profile"])

    rows = [
        [
            p("트레드밀", "Treadmill") + " −5°",
            *(n(knee(k), 5) for k in ("midpoint", "transfer", "learned")),
        ]
    ]
    for ref, heading in [
        (near, p("현지", "Local")),
        (far, p("이전 연구", "Transferred")),
    ]:
        rows.append(
            [
                heading + " −10°",
                *(
                    n(ref["metrics"][k]["byCondition"][0][1], 5)
                    for k in ("group", "full", "frozen")
                ),
            ]
        )
    specific = table(
        p(
            "내리막 무릎만 따로 본 평균 절대오차",
            "Descriptive result for the downhill knee alone",
        )
        + " · W/kg",
        [p("기준 자료", "Reference"), GROUP, FULL, FROZEN],
        rows,
    )
    return f"""
    <header><div class="kicker">69 &nbsp; / &nbsp; {
        p("보행 역학 · 연구 초안", "Walking mechanics · Research draft")
    }</div>
    <h1>{
        p(
            "평지 걸음으로 내리막의 무릎을 예측할 수 있을까?",
            "Can a level walk predict knee power downhill?",
        )
    }</h1>
    <p>{
        p(
            "평지를 걸을 때 세 관절에서 측정한 파워가 경사 보행의 예측을 얼마나 바꾸는지 시험했습니다. 두 번째 실험실에서 평균 오차는 줄었지만 가장 큰 오차는 여전히 내리막의 무릎에 남았습니다.",
            "We tested whether a level walking trial could improve estimates of hip, knee and ankle power on slopes. Average error fell in a second laboratory. The largest remaining error was at the knee on the way down.",
        )
    }</p>
    <div class="byline">Human World Model · {
        p(
            "공개 자료 재분석 · 심사 전",
            "Reanalysis of public data · Before peer review",
        )
    }</div></header>
    {mark}
    <h3>{
        p(
            "개인의 평지 파형을 더했을 때 평균 절대오차의 감소율",
            "Reduction in mean absolute error after personal calibration",
        )
    }</h3>
    {values}
    <p class="hint">{
        p(
            "세 관절과 양방향을 모두 평균했습니다. 각 비교에서 집단 기준과 개인 보정을 같은 사람에게 적용했습니다. 두 경사로 수치는 같은 참가자를 두 방식으로 예측한 결과입니다.",
            "Each comparison covers three joints and both directions. We evaluated a group reference and a personal correction on the same people. The two ramp analyses reuse one cohort.",
        )
    }</p>
    {specific}
    <p class="side">{
        p(
            "새 실험실에서 가장 중요한 차이 중 하나는 한 걸음을 어디서부터 세는가였습니다. 오르막의 시작을 맞추지 않으면 보정한 쪽의 오차가 더 컸습니다.",
            "One of the most consequential choices was where a stride began. Leaving the uphill trials misaligned made the corrected estimate worse than the group reference.",
        )
    }</p>
    {
        linkset(
            [
                ("/power", "내리막 무릎", "Downhill knee"),
                ("/power/up", "오르막 발목", "Uphill ankle"),
                ("/power/work", "한 주기의 일", "Work over one stride"),
            ]
        )
    }"""


def weights(b):
    tiles = ["<span></span>", f"<b>{DOWN} −10°</b>", f"<b>{UP} +10°</b>"]
    for j, name in enumerate(JOINTS):
        tiles.append(f"<b>{name}</b>")
        for k in (0, 1):
            col = "up" if k else "down"
            v = b[k][j]
            tiles.append(
                f'<div class="row {col}"><i aria-hidden="true"><u style="width:{pct(v)}"></u></i>{pct(v)}</div>'
            )
    return f"""<figure><figcaption>{p("두 번째 연구로 옮긴 여섯 계수 b", "Six coefficients b taken to the second study")}</figcaption>
    <div class="multipliers">{"".join(tiles)}</div>
    <p class="hint">{p("처음 10명 전원으로 다시 학습해 고정했습니다. 오르막에서 무릎은 평지 차이의 약 절반을, 발목은 그 차이 전체를 반영했습니다.", "Refitting on all ten treadmill participants fixed these weights. Uphill, the model retained about half of the level difference for the knee and the full difference for the ankle.")}</p></figure>"""


def internal(d, r):
    body = d["primary"]
    vs = body["vsMidpoint"]
    m = body["metrics"]
    names = [
        ("level", p("평지 평균", "Level mean")),
        ("midpoint", p("중간 경사 기준", "Midpoint")),
        ("mechanics", p("역학량 보간", "Interpolate inputs")),
        ("own", p("본인 평지", "Own level")),
        ("transfer", FULL),
        ("learned", FROZEN),
    ]
    scores = table(
        p("제외한 사람의 ±5° 파워 예측 오차", "Power error at ±5° in held-out people")
        + " · W/kg",
        [MODEL, ALL, *JOINTS],
        [
            [name, n(m[k]["mae"], 5), *(n(x, 4) for x in m[k]["joint"])]
            for k, name in names
        ],
    )
    swap = body["identity"]["two"]
    slow, _, fast = m["learned"]["speed"]
    first = interval(vs["learned"])
    full = interval(vs["learnedVsTransfer"])
    return f"""{
        section(
            "learn",
            1,
            p("트레드밀", "Treadmill"),
            p(
                "평지에서 보인 개인차가 얼마나 남을까?",
                "How much of a level-walking difference persists?",
            ),
        )
    }
    <p>{
        p(
            "한 사람씩 평가 대상으로 남겨 두고 나머지 9명의 평지와 ±10°만 사용했습니다. 경사마다 속도는 0.8, 1.0, 1.2 m/s였습니다. 기준 파형은 평지와 같은 방향 10° 집단 평균의 산술평균입니다. 각속도와 모멘트의 곱을 구하기 전에 각도, 모멘트, 주기 길이부터 보간하는 방법도 비교했습니다.",
            "We held out one person at a time and trained on the other nine at 0° and ±10°, at 0.8, 1.0 and 1.2 m/s. The midpoint reference averaged level and same-direction 10° group waveforms. We also interpolated angles, moments and durations before computing power.",
        )
    }</p>
    <div class="fit"><b>{
        p(
            "예측 = 기준 파형 + 반영 비율 × (본인 평지 − 집단 평지)",
            "Forecast = reference + weight × (own level − group level)",
        )
    }</b>
    <p>{
        p(
            "관절과 방향마다 평지의 개인차로 ±10°의 개인차를 설명하는 최소제곱 기울기 b를 0~1로 제한했습니다. 속도와 시점에 걸쳐 하나씩 학습했습니다. ±5°에서는 평지 비율 1과 b를 평균합니다.",
            "For each joint and direction we regressed deviations at ±10° on the corresponding level deviations, pooling speeds and phases. We constrained the least-squares slope b to [0, 1]. At ±5° the weight is (1 + b) / 2.",
        )
    }</p></div>
    {scores}
    <p>{
        p(
            f"평가한 60조건에서 집단 기준과의 오차 차이는 {first} W/kg이었습니다. 10명 모두에서 줄었습니다. 전체 차이를 더하는 방법과 비교하면 {full}로, 계수 학습의 추가 이득은 불확실했습니다.",
            f"Over 60 test conditions, the difference in error versus midpoint was {first} W/kg. Error fell in all ten people. The difference versus adding the full deviation was {full}, leaving the extra benefit of learning uncertain.",
        )
    }</p>
    {weights(r["source"]["b"])}
    <p>{
        p(
            f"속도가 0.8에서 1.2 m/s로 높아지면서 오차는 {n(slow, 4)}에서 {n(fast, 4)} W/kg으로 커졌습니다. 두 명을 함께 제외한 뒤 본인의 평지 기록을 쓰면 {n(swap['own'], 5)}, 상대의 기록으로 바꾸면 {n(swap['other'], 5)} W/kg이었습니다.",
            f"Error rose from {n(slow, 4)} to {n(fast, 4)} W/kg as speed increased from 0.8 to 1.2 m/s. When we held out two people together, the correct level record gave {n(swap['own'], 5)} W/kg and exchanging the records gave {n(swap['other'], 5)} W/kg.",
        )
    }</p>
    {
        linkset([("/power/file", "평지 기록으로 보정", "Use a level record")])
    }</section>"""


def ramp_rows(scores, local):
    m = scores["metrics"]
    items = [("group", GROUP), ("full", FULL), ("frozen", FROZEN)]
    if local:
        items.insert(0, ("own", p("평지 재사용", "Own level")))
        items.insert(3, ("unshifted", p("시차 무시", "No shift")))
    head = (
        p("현지 기준으로 예측한 ±10°의 오차", "Errors at ±10° using local references")
        if local
        else p(
            "트레드밀 기준으로 예측한 ±10°의 오차",
            "Errors at ±10° using treadmill references",
        )
    )
    return table(
        head + " · W/kg",
        [MODEL, ALL, DOWN, UP],
        [
            [label, n(m[k]["mae"], 5), *(n(v, 5) for v in m[k]["direction"])]
            for k, label in items
        ],
    )


def external(r, g):
    body = r["primary"]
    near = body["local"]
    before = near["frozenVs"]["group"]
    full = near["frozenVs"]["full"]
    own = body["identity"]
    filtered = r["filtered"]["local"]["frozenVs"]["group"]
    lag = g["overground"]["localShift"]
    # The ramp study stores uphill starting at toe-off. For this downhill
    # figure, the time index already runs from initial contact.
    error = g["validation"]["phaseMAE"]["local"]
    base, model = [a[0][1] for a in error]
    peak = model.index(max(model))
    pos = pct(peak / (len(model) - 1))
    fig = plot(
        p(
            "내리막 무릎에서 오차가 커지는 순간",
            "When errors increase at the downhill knee",
        )
        + " · W/kg",
        p(
            f"발이 닿은 뒤 시점별로 19명의 절대오차를 평균했습니다. 학습한 비율을 써도 {pos}에서 오차가 {n(model[peak], 3)} W/kg까지 커졌습니다.",
            f"Mean absolute error across 19 people by phase after initial contact. The weighted model still reached {n(model[peak], 3)} W/kg at {pos} of the stride.",
        ),
        [(GROUP, base), (FROZEN, model)],
        [0, 0.5, 1, 1.5],
    )
    return f"""{
        section(
            "local",
            2,
            p("외부 평가 · 현지 기준", "External test · Local reference"),
            p(
                "먼저 한 주기의 시작을 맞췄습니다",
                "Aligning the beginning of each stride",
            ),
        )
    }
    <p>{
        p(
            "두 번째 실험실은 평지와 내리막을 발이 닿을 때부터, 오르막을 발끝이 떨어질 때부터 기록했습니다. 각 사람은 평가할 때 자신의 평지 기록만 제공했습니다. 새 실험실의 다른 18명이 평지와 경사로의 집단 기준을 제공했습니다. 계수 b는 고정했습니다.",
            "The second laboratory began level and downhill trials at foot strike and uphill trials at toe-off. Each person supplied only their own level data for calibration. The other 18 provided local level and ramp references. We kept the six coefficients fixed.",
        )
    }</p>
    <p>{
        p(
            f"다른 18명의 평지와 오르막 수직 지면반력 곡선이 가장 잘 맞도록 시작점을 찾았습니다. 19번 모두 100점 중 {lag}점만큼 옮겨야 했습니다. 평가 대상자의 오르막 파형은 채점할 때만 썼습니다.",
            f"We matched the other 18 participants’ vertical ground reaction force curves on level and uphill trials. The offset was {lag} of 100 samples in every fold. The held-out uphill trial entered only the score.",
        )
    }</p>
    {ramp_rows(near, True)}
    <p>{
        p(
            f"집단 기준과 비교한 차이는 {interval(before)} W/kg으로 {before['people']}명 중 {before['improved']}명의 오차가 줄었습니다. 전체 차이를 더하는 방법과 비교하면 {interval(full)}였습니다. 시작을 맞추지 않으면 오르막에서만 오차가 커져 전체 이득이 사라졌습니다.",
            f"The difference versus the group reference was {interval(before)} W/kg. Error fell in {before['improved']} of {before['people']} people. The difference versus full transfer was {interval(full)}. Skipping alignment affected only ascent and erased the overall gain.",
        )
    }</p>
    {fig}
    <p class="hint">{
        p(
            f"본인과 비교 대상자를 둘 다 제외하고 다시 계산한 오차는 본인의 평지 기록으로 {n(own['own'], 5)}, 바꿔 넣은 기록으로 {n(own['donor'], 5)} W/kg이었습니다. 18명의 필터 처리된 파형에서도 집단 기준 대비 차이는 {interval(filtered)} W/kg이었습니다.",
            f"With both recipient and donor held out, error was {n(own['own'], 5)} W/kg with the recipient’s level record and {n(own['donor'], 5)} with the donor’s. Using filtered signals in 18 people gave a difference of {interval(filtered)} W/kg versus the local mean.",
        )
    }</p>
    {linkset([("/power/test", "평가 조건별 오차", "Inspect test errors")])}</section>"""


def direct(r):
    body = r["primary"]
    slow, far, fast = body["direct"]
    m = far["metrics"]
    near = body["local"]["metrics"]
    delta = far["frozenVs"]
    high = delta["group"]
    plain = delta["full"]
    rows = []
    for k, label in [("group", GROUP), ("full", FULL), ("frozen", FROZEN)]:
        rows.append(
            [
                label,
                *[
                    n(ref[k][x], 4)
                    for ref in (near, m)
                    for x in ("generation", "absorption")
                ],
            ]
        )
    other = table(
        p(
            "각 파형의 최대 생성·흡수 파워의 오차",
            "Errors in peak generation and absorption",
        )
        + " · W/kg",
        [
            MODEL,
            *(
                f"{place}<small>{kind}</small>"
                for place in (p("현지", "Local"), p("트레드밀", "Treadmill"))
                for kind in (GEN, ABS)
            ),
        ],
        rows,
    )
    local = near["frozen"]["byCondition"][0][1]
    remote = m["frozen"]["byCondition"][0][1]
    lo = slow["metrics"]["frozen"]["mae"]
    hi = fast["metrics"]["frozen"]["mae"]
    return f"""{
        section(
            "direct",
            3,
            p(
                "추가 분석 · 기준까지 옮기기",
                "Secondary analysis · Transferring the reference",
            ),
            p(
                "새 실험실에서 경사로 기록을 쓸 수 없다면",
                "What if the new lab has no ramp records?",
            ),
        )
    }
    <p>{
        p(
            f"현지 기준을 트레드밀의 집단 평균으로 바꿨습니다. 각 사람의 평지 파형만 추가했습니다. 평지와 경사 기준을 모두 150점에서 100점으로 선형 보간하고 오르막에서는 미리 정한 {r['directLag']}점만큼 예측을 옮겼습니다. 이 분석에서 새 경사로의 기록은 점수 계산에만 사용했습니다.",
            f"We took both reference curves from the treadmill and added each new person’s level profile. We linearly resampled the source curves from 150 to 100 points and used a fixed {r['directLag']}-point shift for uphill predictions. Local ramp recordings entered only the score.",
        )
    }</p>
    <p class="hint">{
        p(
            "속도는 알 수 없어서 1.0 m/s로 가정했습니다. 비교할 때 각 방법에 같은 속도를 적용했습니다.",
            "With speed unknown, we assumed 1.0 m/s throughout this comparison.",
        )
    }</p>
    {ramp_rows(far, False)}
    <p>{
        p(
            f"집단 기준과 비교한 차이는 {interval(high)} W/kg으로 {high['improved']}/{high['people']}명에서 오차가 줄었습니다. 평지 차이를 모두 더하는 방법과 비교한 차이는 {interval(plain)} W/kg이었습니다.",
            f"The difference versus the treadmill group reference was {interval(high)} W/kg. Error fell in {high['improved']} of {high['people']} people. The difference versus full transfer was {interval(plain)} W/kg.",
        )
    }</p>
    <p>{
        p(
            f"속도를 0.8 또는 1.2 m/s로 가정하면 학습 보정의 오차는 각각 {n(lo, 5)}, {n(hi, 5)} W/kg이었습니다. 두 기준에서 모두 내리막 무릎이 가장 어려웠습니다. 현지 기준을 쓰면 {n(local, 5)}, 트레드밀 기준을 쓰면 {n(remote, 5)} W/kg이었습니다.",
            f"Assuming 0.8 or 1.2 m/s yielded weighted errors of {n(lo, 5)} and {n(hi, 5)} W/kg. Downhill knee power remained the hardest of six direction–joint pairs, at {n(local, 5)} with local references and {n(remote, 5)} W/kg with treadmill references.",
        )
    }</p>
    {other}
    <p class="hint">{
        p(
            "각 사람의 각 관절에서 최대 양의 파워와 가장 큰 음의 파워의 크기를 따로 구했습니다. 해당 부호의 값이 없으면 0입니다. 두 최대값이 나오는 시점은 달라도 됩니다.",
            "We scored the largest positive value and the magnitude of the most negative value of each person’s joint waveform. Missing peaks count as zero. Peaks need not occur at the same time.",
        )
    }</p>
    <p class="peak-warn"><b>{p("파형과 최대값의 차이", "Waveforms and peaks")}</b> · {
        p(
            "트레드밀 기준으로는 평지 차이를 모두 더하는 방법이 두 최대값을 더 잘 맞췄습니다. 시점별 오차를 줄인 모델을 순간 최대값 추정에도 쓸 수 있는지는 별도로 확인해야 합니다.",
            "With treadmill references, full transfer estimated both peaks more accurately. A model selected on average waveform error needs separate testing for peak values.",
        )
    }</p>
    <p>{
        p(
            "다음 실험에서는 같은 사람의 평지 기록을 다른 날, 다른 속도에서 다시 얻어 보정 효과가 남는지 볼 수 있습니다. 내리막의 초기 지지기와 두 최대값을 미리 평가 항목으로 정하면 평균 오차가 가린 차이도 확인할 수 있습니다.",
            "A useful next step would repeat the level measurement on another day and at another speed. Specifying early stance on descent and both peaks as separate outcomes would test what the mean error hides.",
        )
    }</p>
    {
        linkset(
            [
                ("/power/direct", "현지 기록 없이", "No local ramp data"),
                ("/power/overlay", "집단 평균 파형 비교", "Compare mean waveforms"),
            ]
        )
    }</section>"""


def methods(d, r, g):
    q = d["quality"]
    count = q["inputs"]["included"] + q["withheld"]["included"]
    flat = q["inputs"]["allZero"] + q["withheld"]["allZero"]
    alt = d["sensitivity"]["metrics"]
    sensitivity = f"{n(alt['midpoint']['mae'], 5)} → {n(alt['learned']['mae'], 5)}"
    mech = d["primary"]
    time = n(mech["timingErrorSeconds"], 3)
    pos, neg = (n(t, 4) for t in mech["metrics"]["learned"]["workWithPredictedTime"])
    copies = f"{d['replicates']:,}"
    base = BASE + "/blob/main/tools/evidence/"

    def link(url, text):
        return f'<a href="{url}">{text}</a>'

    def doi(n):
        return link("https://doi.org/" + n, n)

    refs = [
        "Reznick et al. · Scientific Data (2021) · "
        + doi("10.1038/s41597-021-01057-9")
        + " · "
        + p("트레드밀 자료", "Treadmill data")
        + " (CC0) "
        + doi(g["source"][0]),
        "Baetens et al. · Scientific Data (2026) · "
        + doi("10.1038/s41597-026-08739-2")
        + " · "
        + p("경사로 자료", "Ramp data")
        + " (CC0) "
        + doi(g["source"][1])
        + " · "
        + p("처리 코드", "Processing")
        + " "
        + doi("10.5281/zenodo.17122075"),
        p("트레드밀", "Treadmill")
        + " · "
        + link(
            BASE + "/commit/" + d["plan"],
            p("분석 계획", "Analysis plan") + " " + d["plan"][:8],
        )
        + " · "
        + link(base + "JOINT_POWER.md", p("계산과 검산", "Scoring and verification"))
        + " · "
        + link(base + "joint_power_results.json", p("요약값", "Results")),
        p("경사로", "Ramp")
        + " · "
        + link(
            BASE + "/commit/" + r["plan"],
            p("계획과 계수", "Plan and weights") + " " + r["plan"][:8],
        )
        + " · "
        + link(base + "RAMP_TRANSFER.md", p("계산과 검산", "Scoring and verification"))
        + " · "
        + link(base + "ramp_transfer_results.json", p("요약값", "Results")),
        link(
            base + "JOINT_POWER_VIEW.md",
            p(
                "파형 파일, 보행 시간, 3D 표시",
                "Input files, timing and 3D visualization",
            ),
        )
        + " · "
        + link(
            base + "joint_power_paper.py", p("이 초안 재생성", "Rebuild this draft")
        ),
    ]
    links = "".join(f"<li>{item}</li>" for item in refs)
    return f"""{
        section(
            "methods",
            4,
            p("방법과 자료", "Methods and data"),
            p(
                "어떻게 계산했고 어디까지 해석할 수 있을까?",
                "Measurement, inference and limits",
            ),
        )
    }
    <h3>{p("파워의 방향과 크기", "Sign and magnitude")}</h3>
    <p>{
        p(
            f"트레드밀의 7,450주기 중 입력이 불완전한 1주기를 제외했습니다. 나머지 {count:,}주기 중 {flat:,}주기에서 제공된 세 관절 파워의 첫 성분이 모두 0이었습니다. 나머지에서도 대응하는 모멘트와 각속도를 곱한 신호와 원 신호의 내적은 음수였습니다. 원인은 확인하지 못했습니다.",
            f"We excluded one incomplete input among 7,450 treadmill strides. In {flat:,} of the remaining {count:,}, the first power component was zero throughout all three joints. Otherwise the inner product with moment times angular velocity was negative at each joint. The cause is unknown.",
        )
    }</p>
    <p>{
        p(
            f"평면상의 순파워를 모두 같은 식 P = M × dθ/dt로 다시 계산했습니다. 체중당 내부 모멘트와 라디안 각도를 쓰고 150점의 양 끝에서는 한쪽 차분을 썼습니다. 조건별로 양쪽 다리의 주기를 모아 시점별 중앙값을 냈습니다. 0이 아닌 원 파워의 부호를 바꿔 비교한 7명에서도 오차가 줄었습니다({sensitivity} W/kg).",
            f"We reconstructed sagittal net power P = M × dθ/dt using internal moment per kg and angle in radians. We used centered differences with one-sided endpoints over 150 samples and took pointwise stride medians across both legs per condition. Negating nonzero recorded power also reduced error with calibration in seven complete people ({sensitivity} W/kg).",
        )
    }</p>
    <p>{
        p(
            "새 연구에서는 연구진이 굽힘과 폄에 사용한 PowerZ의 시행 평균을 썼습니다. 젊은 성인 20명 중 한 명은 오르막 25점이 빠져 보충 없이 제외했습니다. 실험실 간 정의와 측정이 일치한다고 가정할 수 없습니다.",
            "The new study used trial means of the authors’ flexion–extension PowerZ signal. One of 20 young adults lacked 25 uphill samples. We excluded that person without imputation. Measurement conventions can differ across laboratories.",
        )
    }</p>
    <p>{
        p(
            f"한 주기 동안 생성하거나 흡수한 일의 크기는 양·음의 파워를 나눠 사다리꼴로 적분했습니다. ±5°에서 주기 길이의 예측 오차는 {time}초였습니다. 예측한 시간으로 계산한 일의 오차는 생성 {pos}, 흡수 {neg} J/kg이었습니다.",
            f"We integrated positive power and the magnitude of negative power separately using trapezoids. At ±5° the stride duration error was {time} s. With predicted duration, errors in positive and absorbed work were {pos} and {neg} J/kg, respectively.",
        )
    }</p>
    <h3>{p("오차와 불확실성", "Errors and uncertainty")}</h3>
    <p>{
        p(
            f"시점, 관절, 방향과 해당 속도에 같은 가중치를 줘 개인별 평균 절대오차를 구했습니다. 대괄호는 사람을 짝지어 {copies}회 재표집한 차이의 95% 백분위 구간입니다. 각 연구의 주 비교는 중간 경사 기준과 현지 기준이었습니다. 두 구간의 상한 모두 계획대로 0보다 작았습니다. 다른 비교는 탐색적입니다.",
            f"We weighted phases, joints, directions and available speeds equally for each person’s mean absolute error. Brackets give 95% percentile intervals for paired differences from {copies} participant bootstrap draws. Both primary comparisons, against midpoint and local reference respectively, met the planned upper bound below zero. Other comparisons are exploratory.",
        )
    }</p>
    <p class="side">{
        p(
            "모델을 고정해 재표집했고 학습 집단이 서로 겹칩니다. 첫 연구의 기존 평균 그림과 일부 조건은 분석 계획 전에 살펴봤습니다. 같은 날의 속도나 센서 위치도 보정 효과를 만들 수 있습니다. 개별 근육의 힘, 대사 소비량, 통증이나 손상 위험은 평가하지 않았습니다.",
            "Resampling kept fits fixed and training sets overlap. We saw published average curves and some source conditions before planning. Same-session speed and marker placement may contribute to the benefit. We did not evaluate individual muscle forces, energy expenditure, pain or injury risk.",
        )
    }</p>
    <h3>{p("출처와 재현", "Sources and reproduction")}</h3>
    <ol class="refs">{links}</ol></section>"""


def render():
    d, r, g = read()
    return f"""<!doctype html>
<html lang="ko">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>평지 걸음과 경사 보행 · Joint power on slopes · Human World Model</title>
<style>{e.CSS}{e.STYLE}{STYLE}</style></head>
<body><input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>{lead(d, r, g)}{internal(d, r)}{external(r, g)}{direct(r)}{methods(d, r, g)}</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/power">Human World Model · 3D ↗</a></footer>
</body></html>
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    choices = parser.add_mutually_exclusive_group(required=True)
    choices.add_argument("--check", action="store_true")
    choices.add_argument("--write", action="store_true")
    args = parser.parse_args()
    output = render()
    if args.write:
        PAGE.write_text(output, encoding="utf-8")
    elif output != PAGE.read_text(encoding="utf-8"):
        raise SystemExit("Stale joint power report")
    print("Verified", len(output.encode()), "bytes")
