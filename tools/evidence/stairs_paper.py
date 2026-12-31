"""Build the offline stair motion and post-meal research note."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

if __package__:
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p

HERE = Path(__file__).resolve().parent
PAGE = HERE.parents[1] / "docs/research/stairs.html"
SITE = "../?lang=auto#world/stairs"
REPO = "https://github.com/yj-yu/human-worldmodel"
EVIDENCE = f"{REPO}/blob/main/tools/evidence"
JOINTS = {
    "Hip": p("엉덩관절", "Hip"),
    "Knee": p("무릎", "Knee"),
    "Ankle": p("발목", "Ankle"),
}
METHODS = {
    "aligned": p("오르기 역재생과 시간 정렬", "Aligned reversal"),
    "nearest": p("가장 가까운 높이의 내리기", "Nearest descent"),
}
LABELS = {"glucose": p("혈당", "Glucose"), "insulin": p("인슐린", "Insulin")}
UNITS = {"glucose": "mg/dL", "insulin": "μIU/mL"}
INK = "#203a51"
MINT = "#00715f"
RUST = "#b14819"
STYLE = """
body{max-width:1210px;font-variant-numeric:tabular-nums}
header{max-width:1040px;padding:37px 0 27px}
header p{max-width:950px}
h1{font-size:clamp(1.91rem,4vw,3.2rem)}
h2{margin-top:1.15em}
h3{font-size:1.06rem;margin:1.02em 0 .45em}
.picker{gap:6px;padding:10px 0;align-items:center}
.picker>b{width:135px;font-size:.83rem}
.picker label{border:1px solid #bbd4cc;font-size:.84rem;line-height:1.38}
.panel,.comparison{display:none}
.panel{align-items:center;gap:28px;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr)}
figure{margin:10px 0 12px}
.chart svg{width:100%;height:auto;display:block}
.key{display:flex;justify-content:center;flex-wrap:wrap;gap:.2em .9em;font-size:.82rem;font-weight:600}
.key b::before{content:'';vertical-align:middle;width:22px;margin-right:5px;display:inline-block;border-top:3px solid currentColor}
.key .a{color:#203a51}
.key .b,.teal,.teal strong{color:var(--teal)}
.key .c,.rust,.rust strong{color:var(--orange)}
.key .c::before{border-top-style:dashed}
figcaption{line-height:1.35}
figcaption b{font-size:1.52rem;color:var(--teal)}
.value-pair{display:flex;align-items:baseline;flex-wrap:wrap;gap:.3em 1em;margin:.52em 0}
.value-pair b{font-size:1.6rem;font-weight:600;display:block;line-height:1.3}
.value-pair span{font-size:.88rem}
.hint,.caption,.chart-note{font-size:.86rem;line-height:1.55;color:var(--dim)}
.box{padding:13px 19px;background:#f3e9de;border-left:4px solid #b14819;margin:17px 0;color:#663412}
.grid,.dual{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 26px;margin:18px 0;align-items:start}
.grid p{margin-top:.25em}
.grid h3{margin-top:0}
.part{margin-top:43px;border-top:1px solid var(--teal)}
td,th{padding:10px 8px}
tr th{width:auto}
td small{margin-top:3px}
.strip{display:block;position:relative;background:#e3ece9;height:6px;margin:5px 0 0 auto;max-width:116px}
.strip i{position:absolute;top:0;left:0;height:100%;background:currentColor}
.split{display:flex;align-items:center;gap:7px 24px;justify-content:space-between;flex-wrap:wrap}
.split b{font-size:1.19rem}
.split .key{margin-top:.3em}
.comparison .dual{align-items:center}
.comparison .key .b::before{height:9px;width:9px;border:none;border-radius:100%;background:var(--teal)}
.comparison .key .c::before{height:8px;width:8px;border:2px solid var(--orange)}
.refs{padding-left:20px;font-size:.9rem}
.refs li{padding-left:.3em}
.refs a,.url{word-break:break-word}
.url{font-size:.85rem}
@media(max-width:1060px){.panel{gap:17px}.grid{gap:14px}body{max-width:970px}}
@media(max-width:850px){
 .panel,.grid,.dual{grid-template-columns:minmax(0,1fr)}
 .comparison .chart{max-width:540px;margin:auto}
 .picker>b{width:100%}
 .panel{gap:18px}
 figure{padding:16px}
 table{font-size:.9rem}
 th,td{padding:8px}
}
@media(max-width:540px){
 header{padding:25px 0 15px}
 .picker{gap:5px}
 .picker label{padding:7px 10px;font-size:.81rem}
 table{font-size:.77rem}
 th,td{padding:8px 4px}
 tr th{max-width:105px}
 thead th{white-space:normal}
 figure{padding:14px 10px}
 .comparison figure{padding-inline:8px}
 .key{font-size:.77rem;gap:.2em 1em}
 .key b::before{width:14px}
 .value-pair b{font-size:1.42rem}
 .box{padding:11px}
 .part{margin-top:24px}
}
@media(max-width:355px){
 table{font-size:.71rem}
 th,td{padding-inline:2px}
 .comparison table{font-size:.7rem}
 .picker label{padding:6px 7px}
}
@media print{
 :root{font-size:10.25pt;line-height:1.44;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 header{padding:0 0 9px}
 h1{font-size:23pt}
 h2{font-size:16pt;margin:.8em 0 .48em}
 h3{font-size:11pt}
 .part{margin:0;border-top:2px solid var(--teal);break-before:page}
 header p{font-size:11.1pt}
 body{padding:0}
 .grid,.dual{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin:13px 0}
 .picker,.links,footer{display:none!important}
 .panel{grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:18px}
 figure{padding:10px 0 5px}
 .panel figcaption,.split b{font-size:12pt}
 .value-pair b{font-size:14pt}
 .key{font-size:8pt}
 .chart-note,.caption,.hint,.refs{font-size:9.2pt}
 table,.comparison table{font-size:8.7pt}
 td,th{padding:6px 4px}
 tr th,thead th{max-width:none;white-space:normal}
 tr,table,figure,.grid,.box{break-inside:avoid}
 .strip{height:4px}
 caption{font-size:10pt}
 .box{font-size:10pt;margin:12px 0;padding:8px 12px}
 .refs li{margin:.55em 0}
 .url{font-size:9pt}
}
"""


def get(name):
    return json.loads((HERE / f"{name}.json").read_text(encoding="utf-8"))


def n(v, places=2, signed=False):
    sig = "+" if signed and v > 0 else ""
    return (sig + f"{v:.{places}f}").replace("-", "−")


def table(head, rows, title=""):
    th = "".join(f'<th scope="col">{k}</th>' for k in head)
    body = "".join(
        f'<tr><th scope="row">{key}</th>'
        + "".join(f"<td>{x}</td>" for x in values)
        + "</tr>"
        for key, *values in rows
    )
    return (
        "<table>"
        + (f"<caption>{title}</caption>" if title else "")
        + f"<thead><tr>{th}</tr></thead><tbody>{body}</tbody></table>"
    )


def switch(name, heading, items, default):
    css = ""
    inputs = ""
    labels = ""
    for key, value in items.items():
        check = " checked" if key == default else ""
        css += (
            f"#{key}:checked~.picker [for={key}]"
            + "{background:var(--teal);color:white}"
            + f"#{key}:focus-visible~.picker [for={key}]"
            + "{outline:2px solid var(--orange);outline-offset:3px}\n"
        )
        inputs += f'<input type="radio" id="{key}" name="{name}"{check}>'
        labels += f'<label for="{key}">{value}</label>'
    return css, inputs, f'<div class="picker"><b>{heading}</b>{labels}</div>'


def selector(keys, cls, display):
    return (
        "".join(f"#{key}:checked~" for key in keys)
        + "."
        + cls
        + "."
        + ".".join(keys)
        + "{display:"
        + display
        + "}\n"
    )


def plot(row, key):
    # The two plots share x but have distinct scales. All prediction
    # errors come from within-person differences before pooling.
    joint = row["joint"]
    low, high, inc, ceiling = {
        "Knee": (0, 100, 25, 20),
        "Ankle": (-30, 45, 15, 30),
        "Hip": (0, 80, 20, 40),
    }[joint]

    def x(i):
        return 48 + i * 503 / 149

    def y(v):
        return 18 + 174 * (high - v) / (high - low)

    def err(v):
        return 294 - 70 * v / ceiling

    def line(data, scale, tone, width, pattern=""):
        pts = " ".join(f"{x(i):.1f},{scale(v):.1f}" for i, v in enumerate(data))
        dash = f' stroke-dasharray="{pattern}"' if pattern else ""
        return f'<polyline points="{pts}" stroke="{tone}" stroke-width="{width}" fill="none" stroke-linejoin="round"{dash}/>'

    s = f'<svg viewBox="0 0 568 330" role="img" aria-label="{joint} · {row["rise"]} mm · {key}"><g font-size="16" fill="{INK}" text-anchor="middle">'
    for i in (0, 37, 74, 111, 149):
        s += f'<path stroke="#dae2df" d="M{x(i):.1f} 18v174m0 32v70"/><text x="{x(i):.1f}" y="318">{i + 1}</text>'
    for ticks, scale in (
        (range(low, high + 1, inc), y),
        ([0, ceiling // 2, ceiling], err),
    ):
        for v in ticks:
            color = "#839697" if v == 0 else "#d6e3df"
            s += f'<text text-anchor="end" x="42" y="{scale(v) + 5:.1f}">{n(v, 0)}°</text><path stroke="{color}" d="M48 {scale(v):.1f}h503"/>'
    s += f'<text x="49" y="216" text-anchor="start" fill="{MINT}" font-size="14" font-weight="700">MAE</text></g>'
    s += line(row["observed"], y, INK, 4.8)
    for k, tone, dash in ((key, RUST, "8 5"), ("separate", MINT, "")):
        s += line(row[k], y, tone, 2.7, dash) + line(
            row[k + "MAE"], err, tone, 2.7, dash
        )
    return s + "</svg>"


def curves(motion):
    controls = [
        switch("part", p("관절", "Joint"), JOINTS, "Knee"),
        switch(
            "size",
            p("검증한 높이", "Held-out rise"),
            {"h120": "120 mm", "h146": "146 mm"},
            "h146",
        ),
        switch("compare", p("비교 방법", "Comparator"), METHODS, "aligned"),
    ]
    style, inputs, labels = map("".join, zip(*controls))
    html = inputs + labels
    for row in get("stairs_traces"):
        mm, joint = row["rise"], row["joint"]
        data = motion["joints"][joint]["mae"]

        def mae(k, data=data, mm=mm):
            return data[k]["byRiser"][int(mm == 146)]

        for key, value in METHODS.items():
            keys = [joint, f"h{mm}", key]
            style += selector(keys, "panel", "grid")
            gap = mae("separate") - mae(key)
            html += f"""
<figure class="panel {" ".join(keys)}">
 <div class="chart">{plot(row, key)}
   <div class="key"><b class="a">{p("실측", "Observed")}</b><b class="b">{p("내리기 보간", "Interpolated descent")}</b><b class="c">{value}</b></div>
 </div>
 <div>
 <figcaption>{JOINTS[joint]} · {mm} mm</figcaption>
 <p class="caption">{p("각도를 얼마나 틀렸을까? 한 보행 주기 평균", "Mean absolute angle error over a stride")}</p>
 <div class="value-pair">
 <div class="teal"><b>{n(mae("separate"))}°</b>{p("내리기 보간", "Interpolated descent")}</div>
 <div class="rust"><b>{n(mae(key))}°</b>{value}</div></div>
 <strong>Δ {n(gap, 2, True)}°</strong>
 <p class="chart-note">{p("위는 관절각, 아래는 사람별 절대 오차의 평균입니다. 가로축은 한 주기를 150개로 맞춘 표본 번호입니다.", "The top plot shows mean angles. The bottom shows mean individual absolute errors. Both use 150 samples per stride.")}</p>
 </div>
</figure>"""
    return style, html


def first(motion):
    style, html = curves(motion)
    score = motion["joints"]["Knee"]["separateMinusAligned"]
    low, high = score["interval"]
    return (
        style,
        f"""
<header>
<div class="kicker">64 &nbsp; / &nbsp; HUMAN WORLD MODEL &nbsp; · &nbsp; STAIR MOTION</div>
<h1>{p("계단을 오르는 동작을 거꾸로 돌리면 잘 내려갈까?", "Can a climb played backward predict a descent?")}</h1>
<p>{p("새로운 사람과 처음 보는 두 높이에서 무릎의 움직임을 예측했습니다. 내려가는 동작을 따로 학습하자 역재생의 타이밍을 조절했을 때보다 평균 오차가 2.44° 작았습니다.", "We predicted knee motion for a new walker on two unseen stair heights. Learning the descent separately reduced average error by 2.44° compared with a time-aligned reversal of the climb.")}</p>
<div class="links"><a href="{SITE}/down">{p("3D로 내려가기", "Descend in 3D")} ↗</a><a href="#knee">{p("무릎뼈 검사", "Kneecap check")}</a><a href="#meal">{p("식후 계단 실험", "Post-meal experiment")}</a><a href="#methods">{p("방법과 출처", "Methods and sources")}</a></div>
</header>
<section>{html}
<p class="hint">{p("한 사람의 여러 보폭에서 구한 중앙값을 한 표로 삼고 열 명을 같은 비중으로 평균했습니다. 두 곡선이 겹쳐도 사람마다 다른 방향으로 틀리면 오차가 남습니다.", "Each walker contributed one median trace per condition. The plots average the ten traces equally. Errors with opposite signs can cancel in the upper graph while remaining visible below.")}</p>
<h2>{p("한 사람과 두 높이를 동시에 감추기", "Holding out one person and two heights together")}</h2>
<div class="grid">
<div><h3>97 + 162 mm → 120 + 146 mm</h3>
<p>{p("나머지 아홉 명이 낮은 단과 높은 단을 밟은 기록에서 두 중간 높이의 관절각을 선형 보간했습니다. 역재생은 훈련 자료에서 관절마다 가장 잘 맞는 주기 이동량을 따로 골랐습니다.", "For each held-out walker we used the other nine at 97 and 162 mm. We interpolated joint angles at the two intermediate heights. The reversal method fitted a circular time shift separately for each joint on training data.")}</p></div>
<div><h3>{score["improved"]}/10 &nbsp; · &nbsp; Δ {n(score["delta"])}° &nbsp; [{n(low)}, {n(high)}]</h3>
<p>{p("열 명 중 아홉 명의 무릎 오차가 줄었습니다. 괄호는 사람별 차이를 1만 번 재표집한 95% 구간입니다. 훈련 자료가 서로 겹치고 다시 훈련했을 때의 변동은 빠져 있습니다.", "Nine walkers improved. The descriptive 95% interval resamples paired differences across people 10,000 times. Training folds overlap and predictions stay fixed across resamples.")}</p></div>
</div></section>""",
    )


def second(motion):
    methods = [
        ("ascent", p("오르기 그대로", "Forward ascent")),
        ("reversed", p("역재생", "Reversed ascent")),
        ("aligned", METHODS["aligned"]),
        ("oracle", p("정답을 보고 시간 정렬", "Shift using the answer")),
        ("nearest", METHODS["nearest"]),
        ("separate", p("내리기 보간", "Interpolated descent")),
    ]
    summary = table(
        [p("방법", "Method"), *JOINTS.values()],
        [
            [label, *[n(motion["joints"][j]["mae"][key]["mae"]) + "°" for j in JOINTS]]
            for key, label in methods
        ],
        p("평균 절대 오차", "Mean absolute error"),
    )
    pat = get("patella")

    def pat_row(i):
        return [
            str(pat["knee"][i]) + "°",
            n(pat["change"][i]),
            *[n(pat["methods"][k]["prediction"][i]) for k in ("blend", "ct")],
        ]

    angle = table(
        [JOINTS["Knee"], p("실측 변화", "Measured Δ"), p("기존 모형", "Atlas"), "65%"],
        [pat_row(i) for i in range(5)],
        p(
            "넙다리뼈에 대한 무릎뼈 회전량 (°)",
            "Kneecap rotation relative to the femur (°)",
        ),
    )
    fit = get("stairs_paths")["fits"]

    def pooled(loop):
        rows = [x["proxyAngleErrorDeg"][1] for x in fit if x["loop"] == loop]
        return n(sum(rows) / len(rows))

    bones = get("stairs_bones")
    count = bones["right"]["poses"]
    if any(
        bones[k]["poses"] != count or any(bones[k]["intersections"])
        for k in ("right", "left")
    ):
        raise ValueError("Refresh intersection results")
    return f"""
<section class="part" id="knee">
<h2>{p("각도를 예측한 뒤, 뼈와 신발에 맞추기", "From predicting angles to fitting bones and shoes")}</h2>
<p>{p("Reznick 연구의 다섯 구간에서 완전한 보행 주기 1,902개를 찾았습니다. 사전에 정한 세 번째 계단 구간 s3에서 351개가 남았고 그중 101개가 중간 높이 내리기 검증에 쓰였습니다.", "Across five segments in the Reznick study, 1,902 complete strides were available. The prespecified s3 segment contained 351, including 101 test strides during descent at the intermediate heights.")}</p>
<div class="grid">
{summary}
<div><h3>{p("왜 역재생의 오차가 클까?", "Why does a reversal miss?")}</h3>
<p>{p("무릎은 150개 표본 중 63–65칸을, 엉덩관절은 110–115칸을 옮겨야 잘 맞았습니다. 이렇게 관절마다 다르게 조절하면 두 관절의 협응이 깨질 수 있습니다.", "The knee needed a shift of 63–65 out of 150 samples and the hip 110–115. Such independent shifts can disrupt coordination.")}</p>
<p>{p("검증 대상의 각도를 먼저 읽고 각 곡선에 가장 유리한 시점을 골라도 무릎 오차는 7.39°였습니다. 이 비교는 같은 역재생 곡선을 시간 축으로 옮길 때만 적용됩니다.", "Even choosing the best shift after seeing each test trace left a 7.39° knee error. This bound applies only to circular shifts of these particular reversed curves.")}</p></div></div>
<h2>{p("무릎뼈를 더 많이 돌렸을 때", "What if the kneecap turns farther?")}</h2>
<div class="grid">{angle}
<div><p>{p("다른 연구의 대조군 10명이 계단을 오를 때 측정한 집단 평균을 썼습니다. 무릎을 폈을 때 9.75°를 기준으로 30°, 60°, 90°에서 변화량을 비교했습니다. 120°는 별도로 남겼습니다.", "We used mean angles during ascent in a separate control group of ten. We subtracted the 9.75° value at extension and scored changes at 30°, 60° and 90°. The 120° row is supplemental.")}</p>
<p>{p("동적 CT 연구에서 얻은 65% 규칙의 오차는 20.05°, 기존 회전 혼합식은 7.94°였습니다. 세 각도 모두 기존 방식이 나아 그대로 유지했습니다.", "A 65% rule motivated by dynamic CT gave 20.05° error. The original rotation blend gave 7.94° and performed better at all three angles, so we retained it.")}</p></div></div>
<p class="box">{p("처음에는 정강뼈가 넙다리뼈를 관통했습니다. 회전 중심과 이동 경로를 고친 후 양쪽 각각 2,248개 자세에서 네 뼈 쌍의 삼각형 교차가 사라졌습니다. 무릎뼈의 실제 이동 거리와 관절 하중은 이 검사로 알 수 없습니다.", "The tibia initially passed through the femur. After adjusting pivots and translations we found zero triangle intersections in four tested pairs at 2,248 poses per side. This test cannot establish actual patellar translation or joint load.")}</p>
<h3>{p("화면의 동작과 검증용 예측은 어떻게 다른가?", "How does the displayed motion relate to prediction?")}</h3>
<p>{p(f"3D에서는 검증을 끝낸 뒤 네 높이와 열 명의 자료를 모두 썼습니다. 골반과 두 다리를 신발 접촉에 맞추면서 무릎 각도는 평균 {pooled(False)}° 달라졌습니다. 반복 보행에서는 {pooled(True)}°였습니다. 이 값은 그래픽을 맞추며 생긴 변화량입니다.", f"After evaluation we used all four heights and all ten walkers for the display. Fitting the pelvis and legs to shoe contacts changed knee angles by {pooled(False)}° on average across finite flights and {pooled(True)}° in repeated strides. These numbers measure adjustments to the animation.")}</p>
<p class="hint">{p("신발 전체를 22,416개 자세에서 검사했습니다. 지지 구간의 최대 틈은 1.93 mm였습니다. 자세 사이의 충돌 가능성은 남습니다. 계단에서 힘판 자료는 없었고 상체는 평지 보행을 응용했습니다.", "We checked the shoe surfaces at 22,416 poses. The largest gap in support was 1.93 mm. Contacts between samples remain uncertain. No force plates were available on these stairs. The upper body borrows from level walking.")}</p>
<div class="links"><a href="{SITE}/knee">{p("무릎 관찰", "Inspect the knee")} ↗</a><a href="{SITE}/feet">{p("발 디딤", "Foot contact")}</a><a href="{SITE}/vessels">{p("오금 혈관", "Popliteal vessels")}</a></div>
</section>"""


def contrasts(durations, target, sim, ticks):
    # These are four separate visits. No connecting trend between doses.
    x = lambda v: 48 + 407 * (v - ticks[0]) / (ticks[-1] - ticks[0])
    s = f'<svg viewBox="0 0 478 235" role="img" aria-label="Δ · 0, 1, 3, 10 min"><g font-size="15" fill="{INK}">'
    for tick in ticks:
        color = "#637c7a" if tick == 0 else "#d7dfda"
        s += f'<path stroke="{color}" d="M{x(tick):.1f} 23v181"/><text x="{x(tick):.1f}" y="226" text-anchor="middle">{n(tick, 0)}</text>'
    s += '<text x="4" y="15">min</text>'
    for i, (d, t, v) in enumerate(zip(durations, target, sim, strict=True)):
        y = 48 + i * 44
        a, b = x(t), x(v)
        s += f'<text x="30" y="{y + 5}" text-anchor="end">{d}</text><path d="M{a:.2f} {y - 4}L{b:.2f} {y + 4}" stroke="#8d9d99" stroke-width="2.5"/>'
        s += f'<rect x="{b - 5.5:.2f}" y="{y - 1.5}" width="11" height="11" stroke="{RUST}" stroke-width="2.5" fill="white"/><circle cx="{a:.2f}" cy="{y - 4}" r="6.5" fill="{MINT}"/>'
    return s + "</g></svg>"


def meal_view(meal):
    basis = {
        "seated": p("앉기 대비", "Relative to sitting"),
        "fast": p("공복 대비", "Relative to fasting"),
    }
    controls = [
        switch("signal", p("측정값", "Signal"), LABELS, "glucose"),
        switch("basis", p("비교 기준", "Reference"), basis, "fast"),
    ]
    style, inputs, labels = map("".join, zip(*controls))
    html = inputs + labels
    ref = meal["variants"][0]
    durations = [0, 1, 3, 10]
    for k, name in LABELS.items():
        for base, title in basis.items():
            style += selector([k, base], "comparison", "block")
            rel = base == "seated"
            d = meal["study"][k]
            t = [0, *d["printed"]] if rel else d["absolute"]
            v = [0, *ref[k]["forecast"]] if rel else ref["changes"][k]
            ticks = (
                ([-20, -15, -10, -5, 0] if k == "glucose" else [-8, -6, -4, -2, 0])
                if rel
                else [-20, -10, 0, 10, 20, 30, 40, 50]
            )
            rows = [
                [
                    str(j) + " min" if j else p("앉기", "Sitting"),
                    n(a, 1, True),
                    n(b, 2, True),
                    n(b - a, 2, True),
                ]
                for j, a, b in zip(durations, t, v, strict=True)
            ]
            label = p("논문 본문", "Reported") if rel else p("그림 판독", "Digitized")
            caption = (
                p(
                    "세 운동 조건 각각의 공복 대비 변화에서 앉은 날의 변화를 뺐습니다. 논문에 기재된 차이를 사용했습니다.",
                    "Each contrast subtracts the sitting change from the exercise change. We used the printed contrasts.",
                )
                if rel
                else p(
                    "논문 그림에서 읽은 평균 변화량입니다. 표의 오차는 반올림 전 수치로 계산했습니다.",
                    "We digitized the mean changes in the paper’s figures. Signed errors use values before rounding.",
                )
            )
            html += f"""<figure class="comparison {k} {base}">
<div class="split"><figcaption>{name} · {title} <b>{UNITS[k]}</b></figcaption><div class="key"><b class="b">{label}</b><b class="c">{p("고정한 예측", "Frozen forecast")}</b></div></div>
<div class="dual"><div class="chart">{contrasts(durations, t, v, ticks)}</div>
<div>{table([p("운동", "Bout"), label, p("모델", "Model"), p("오차", "Error")], rows)}
<p class="caption">{caption}</p></div></div></figure>"""
    return style, html


def third(meal):
    css, body = meal_view(meal)
    ref = meal["variants"][0]

    def score(k):
        return [
            LABELS[k] + " · " + UNITS[k],
            n(ref[k]["mae"]),
            n(ref[k]["zero"]),
            str(ref[k]["better"]) + "/3",
        ]

    return (
        css,
        f"""
<section class="part" id="meal">
<h2>{p("식후 10분간 계단을 탔을 때, 42 mg/dL의 오차가 가려졌다", "A 10-minute stair bout hid a 42 mg/dL error")}</h2>
<p>{p("Moore 연구에서 31명이 650 kcal 아침 식사 후 앉아 있거나 1분, 3분, 10분간 계단을 오르내렸습니다. 공복과 식사를 마치고 30분 뒤에 정맥혈을 채취했습니다. 각 운동은 두 번째 채혈 2분 전에 끝났습니다.", "In the Moore study, 31 participants ate a 650 kcal breakfast and stayed seated or took the stairs for one, three or ten minutes. Venous blood was drawn before eating and 30 minutes after finishing. Each bout ended two minutes before the second draw.")}</p>
{body}
<p class="box">{p("10분 운동 후 혈당은 공복보다 약 5.0 mg/dL 낮았고 모델은 36.9 mg/dL 상승을 예측했습니다. 앉아 있던 날에도 약 42 mg/dL를 과대 예측했습니다. 두 오차가 상쇄되자 앉기 대비 차이는 논문 −10.0과 예측 −10.17로 가까워졌습니다.", "Glucose after ten minutes of stairs was about 5.0 mg/dL below fasting. The model predicted a rise of 36.9 mg/dL and also overshot the seated change by about 42 mg/dL. Those errors canceled, leaving −10.0 reported versus −10.17 predicted relative to sitting.")}</p>
<h3>{p("앉기 대비 차이에서 효과가 없다는 가정보다 나았나?", "Did the model beat a zero exercise effect?")}</h3>
{table([p("평균 절대 오차", "Mean absolute error"), p("모델", "Model"), p("효과 0", "Zero effect"), p("개선", "Closer")], [score(k) for k in LABELS])}
<p>{p("운동 시간 세 가지를 같은 비중으로 비교했습니다. 혈당의 방향은 세 번 모두 맞았지만 효과가 가장 큰 조건인 3분을 맞히지 못했습니다. 인슐린은 10분의 효과를 과대 예측하면서 평균 오차가 커졌습니다.", "The three durations carried equal weight. The model got all glucose contrast signs right but missed the largest effect at three minutes. Overestimating the ten-minute insulin effect made average insulin error worse.")}</p>
<p class="hint">{p("혈당은 124건 중 10건, 인슐린은 7건이 빠졌습니다. 원 연구는 혼합효과모형을 사용했습니다. 세 비교는 같은 사람과 대조군을 공유합니다. 소수점 한 자리 반올림의 영향을 고려해도 위 두 판정은 같았습니다.", "Glucose was missing for ten of 124 observations and insulin for seven. The original analysis used mixed effects. All three contrasts share a group and control. Both decisions survived allowing for rounding to one decimal.")}</p>
<div class="links"><a href="{SITE}/meal">{p("3D 실험과 표 내려받기", "Open the trial and export data")} ↗</a><a href="{SITE}/response">{p("내 설정으로 계산", "Use my settings")}</a></div></section>""",
    )


def fourth(motion, meal):
    pat = get("patella")

    def lock(title, sha):
        return f'<a href="{REPO}/commit/{sha}">{title} · {sha[:8]}</a>'

    def doi(code, title):
        return f'<a href="https://doi.org/{code}">{title}</a>'

    def src(name):
        return f'<a href="{EVIDENCE}/{name}">{name}</a>'

    by = "https://creativecommons.org/licenses/by/4.0/"
    return f"""
<section class="part" id="methods">
<h2>{p("동작과 몸의 반응에 필요한 증거", "Motion and physiology need different tests")}</h2>
<p>{p("화면에서는 한 몸의 움직임, 호흡, 혈당을 함께 봅니다. 평가에는 서로 다른 세 연구를 썼습니다. 표면이 잘 맞는다고 심박이나 혈당이 정확해지는 것은 아닙니다.", "Motion, breathing and glucose share a clock on screen. Three separate studies test parts of this system. Geometry alone cannot establish accuracy for pulse or glucose.")}</p>
<div class="grid">
<div><h3>{p("모델에 준 정보", "Inputs to the forecast")}</h3>
<p>{p("식후 실험에는 평균 나이 23.7세, 체중 69.6 kg, 키 170.7 cm, 혈당 91 mg/dL를 입력했습니다. 탄수화물 53%, 지방 33%, 단백질 14%를 15분간 먹고 혈당지수 65, 분당 100걸음으로 가정했습니다.", "We used a profile aged 23.7 years, 69.6 kg, 170.7 cm and glucose 91 mg/dL. Assumptions included a 15-minute meal, 53% carbohydrate, 33% fat and 14% protein, glycemic index 65 and 100 steps/min.")}</p>
<p>{p("실험 계단은 한 단이 150 mm입니다. 3D 자세는 가장 가까운 146 mm를 쓰고, 산소 요구량은 150 mm에서 오르기와 내리기를 같은 시간으로 평균합니다. 90–110걸음 범위의 실제 박자는 개인마다 다릅니다.", "The trial riser was 150 mm. The pose uses the nearest 146 mm reference. Oxygen demand uses 150 mm with equal times up and down. People selected their own pace within 90–110 steps/min.")}</p></div>
<div><h3>{p("어디까지 믿을 수 있을까?", "What is still uncertain?")}</h3>
<p>{p("논문 제목에서 결과 방향을 알고 있었습니다. 반응 수치를 읽기 전에 예측을 저장하고, 평균 오차가 감소하며 세 조건 중 두 개 이상에서 나아져야 한다고 정했습니다. 열량 흡수와 인슐린을 결과에 맞춰 조정하지 않았습니다.", "The title gave away the direction. Before reading numerical outcomes we saved forecasts and required lower mean error and improvement at two or more durations. We left absorption and insulin parameters unchanged.")}</p>
<p>{p("초기 인슐린은 연구 평균 14와 모델 6.5 μIU/mL로 달랐습니다. 평균 체형 하나로 여러 사람을 대표했습니다. 공복 대비 변화량은 그래프의 눈금과 막대를 판독해 계산했고 판독 정밀도는 약 ±0.63 mg/dL, ±0.08 μIU/mL입니다.", "Initial insulin differed at 14 versus 6.5 μIU/mL. One average profile stood in for a group. We read the fasting changes from figure ticks and bars, allowing about ±0.63 mg/dL and ±0.08 μIU/mL in digitization.")}</p></div>
</div>
<p class="box">{p("다음 검증에는 같은 사람이 앉은 날과 운동한 날의 식사 시각, 걸음 수, 연속된 여러 시점의 혈액 검사가 필요합니다. 현재 자료로 개인의 혈당 정점, 요당 농도나 안전한 운동량은 예측할 수 없습니다.", "A next test needs timed meals, cadence and serial blood samples on seated and active visits for the same people. These data cannot establish an individual glucose peak, urine glucose concentration or safe exercise dose.")}</p>
<h3>{p("자료와 재현", "Data and reproducibility")}</h3>
<ol class="refs">
<li>{doi("10.1038/s41597-021-01057-9", "Reznick et al. (2021)")} · {doi(motion["source"], "Normalized · CC0")} · {doi("10.6084/m9.figshare.14125814.v1", "README")} · {lock(p("동작 계획", "Motion plan"), motion["plan"])}<br>{src("stairs_motion.py")} · {src("stairs_verify.py")} · {src("stairs_traces.py")} · {src("STAIRS.md")}</li>
<li>{doi("10.1186/s12891-019-2456-9", "Lin et al. (2019)")} · {doi("10.6084/m9.figshare.5302204.v1", "Daozhang Cai (2017), FE · ACLI")} · <a href="{by}">CC BY 4.0</a> · {doi("10.1016/j.knee.2022.12.011", "CT")} · {lock(p("회전 계획", "Rotation plan"), pat["plan"])}<br>{src("PATELLA.md")} · {src("stairs_bones.py")} · BodyParts3D, © The Database Center for Life Science, <a href="{by}">CC BY 4.0</a>.</li>
<li>{doi(meal["source"], "Moore et al. (2024)")} · {p("그림 1–2와 본문 3.1–3.2의 재계산", "Adapted figures 1–2 and results 3.1–3.2")}. © 2024 The Society of Chinese Scholars on Exercise Physiology and Fitness, <a href="{by}">CC BY 4.0</a>. {doi("10.1016/j.metop.2022.100200", p("같은 실험의 연구", "Related analysis of the same intervention"))}.<br>{lock(p("동결한 예측", "Frozen forecast"), meal["plan"])} · {src("MEAL_STAIRS.md")} · {src("meal_stairs_prior.cjs")} · {src("meal_stairs.py")} · {src("stairs_paper.py")}</li>
</ol>
<p class="url"><a href="https://yj-yu.github.io/human-worldmodel/research/stairs.html">yj-yu.github.io/human-worldmodel/research/stairs.html</a></p>
</section>"""


def render():
    motion = get("stairs_motion")
    meal = get("meal_stairs")
    kcss, kin = first(motion)
    mcss, glucose = third(meal)
    return f"""<!doctype html>
<html lang="ko">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>계단과 무릎, 식후 반응 · Stair motion and post-meal response · Human World Model</title>
<style>{CSS}{STYLE}{kcss}{mcss}</style></head>
<body><input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>{kin}{second(motion)}{glucose}{fourth(motion, meal)}</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/study">Human World Model · 3D ↗</a></footer>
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
        raise SystemExit("Stale stair report")
    print("Verified", len(output.encode()), "bytes")
