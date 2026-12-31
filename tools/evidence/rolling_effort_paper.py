"""Bilingual fixed-clock study, generated only from public aggregates."""

from __future__ import annotations

import argparse
from hashlib import sha256
from math import ceil, floor
from pathlib import Path

if __package__:
    from . import effort_paper as e
else:
    import effort_paper as e

HERE = Path(__file__).resolve().parent
PAGE = e.PAGE.with_name("rolling-effort.html")
BASE = "https://github.com/yj-yu/human-worldmodel"
p = e.p
n = e.n
table = e.table
METHODS = {
    "mean": p("2분 평균", "Two-minute mean"),
    "last": p("직전 30초", "Last 30 seconds"),
    "history": p("호흡과 심박 이력", "Breath and pulse history"),
    "placebo": p("이전 센서", "Earlier sensors"),
    "motion": p("가속도 추가", "Add motion"),
    "emg": p("근전도 추가", "Add EMG"),
    "fusion": p("두 센서 추가", "Add both sensors"),
    "network": p("신경망 세 개", "Three networks"),
}
STATES = {
    "recent": p("최근 15초", "Most recent 15 s"),
    "later": p("이후 전환", "Switch still ahead"),
    "history": p("이력 내 전환", "Earlier in history"),
    "steady": p("줄곧 유지", "Steady throughout"),
}
STYLE = """
.knot{background:#f2ece2;border-left:4px solid #a24118;padding:.6rem 1rem}
.knot b{color:#90330e}
.timing{display:grid;grid-template-columns:8fr 1fr 3fr 4fr;min-height:31px;width:100%;margin:12px 0}
.timing i:nth-child(1){background:#28475e}
.timing i:nth-child(2){background:#006b60}
.timing i:nth-child(3){background:repeating-linear-gradient(-45deg,#e4e8e8,#e4e8e8 4px,#f9faf9 4px,#f9faf9 8px)}
.timing i:nth-child(4){background:#a24118}
.paired{font-variant-numeric:tabular-nums}
.paired strong{color:#006b60}
.slot{padding:11px 15px;border-top:2px solid #83a19a;background:#fff}
.slot b{font-size:1.05rem}
.slot p{font-size:.92rem}
.rate{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:1rem 0}
.rate .small{color:var(--dim);font-size:.82rem}
.rate strong{color:#954120;font:normal 1.85rem Georgia,serif;display:block}
.tagline{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.rate div{padding:12px 14px;background:#f6eee3;border-top:3px solid #a24118}
.line{height:9px;background:#e5e9e6;max-width:220px;min-width:42px;position:relative}
.line strong{position:absolute;left:0;top:0;height:9px;background:#006b60}
.line i{position:absolute;top:-4px;height:17px;width:2px;background:#a24118}
@media(max-width:720px){
 .tagline{grid-template-columns:1fr}
 .rate{gap:5px}
 .rate div{padding:9px 7px}
 .rate strong{font-size:1.45rem}
 .rate .small{font-size:.72rem}
}
@media(max-width:420px){
 .details th,.details td{padding:6px 3px}
 .line{min-width:16px}
}
@media print{
 .slot{padding:7px 10px}
 .timing{min-height:22px}
 .knot{padding:.45rem .8rem}
 .rate{gap:10px}
 .rate div{padding:9px 11px}
 .part p{margin:.52em 0}
}
"""


def curve(group, j):
    """Place each point at the midpoint of the first future bin."""
    frames = group["frames"]
    at = [v["issued"] + 60 for v in frames]
    series = {
        k: [v["forecasts"][k]["mean"][0][j] for v in frames]
        for k in ("history", "fusion")
    }
    series["seen"] = [v["target"][0][j] for v in frames]
    all_values = [v for values in series.values() for v in values]
    step = [200, 200, 5, 2, 5][j]
    low = step * floor((min(all_values) - 0.1 * step) / step)
    high = step * ceil((max(all_values) + 0.1 * step) / step)

    def x(t):
        return round(39 + 275 * (t + 45) / 225, 2)

    def y(v):
        return round(116 - 103 * (v - low) / (high - low), 2)

    line = ""
    for key, color in [("history", e.INK), ("fusion", e.GREEN), ("seen", e.RUST)]:
        points = [(x(t), y(a)) for t, a in zip(at, series[key], strict=True)]
        path = " ".join(f"{a},{b}" for a, b in points)
        dash = ' stroke-dasharray="4 3"' if key == "history" else ""
        line += (
            f'<polyline points="{path}" stroke="{color}" stroke-width="2.15"{dash}/>'
        )
        line += "".join(
            f'<circle cx="{a}" cy="{b}" r="2.5" fill="{color}" stroke="white" stroke-width=".7"/>'
            for a, b in points
        )
    times = "".join(
        f'<text x="{x(t)}" y="134" text-anchor="middle">{n(t, 0)}{" s" if t == 180 else ""}</text>'
        for t in (-45, 0, 60, 120, 180)
    )
    ticks = "".join(
        f'<text x="34" y="{y(z) + 4}" text-anchor="end">{z:g}</text><path d="M39 {y(z)}H314" stroke="#d9e5e2"/>'
        for z in (low, (low + high) / 2, high)
    )
    desc = ["O₂", "CO₂", "Ventilation", "Respiratory rate", "Pulse"][j]
    return f"""<figure class="curve"><figcaption>{e.SIGNALS[j]}<small>{e.UNITS[j]}</small></figcaption>
    <svg viewBox="0 0 334 141" role="img" font-size="11.5" aria-label="{desc} · {e.UNITS[j]}" fill="none">
    <rect x="{x(0)}" y="7" width="{x(15) - x(0)}" height="111" fill="#e6e3d9"/>
    {times}{ticks}{line}</svg></figure>"""


def opening(d, group):
    m = d["forecast"]["methods"]
    title = p(
        "운동이 바뀌는 순간을 몰라도 몸의 반응을 예측할 수 있을까?",
        "Can we forecast effort without knowing when it changes?",
    )
    subtitle = p(
        "운동 중인 열 명의 기록을 15초마다 읽었습니다. 근전도와 가속도를 더하자 산소 섭취량 예측이 나아졌습니다. 같은 신호로 운동이 막 바뀌었는지 판단하는 일은 훨씬 어려웠습니다.",
        "Every 15 seconds we forecast oxygen uptake from ten people's exercise recordings. Muscle and movement measurements improved the forecasts. The same inputs gave unreliable alerts about recent activity changes.",
    )
    stats = e.highlight(
        [
            (
                f"{d['forecast']['n']:,}",
                p("겹치는 운동 구간", "Overlapping exercise windows"),
            ),
            (
                n(m["history"]["mae"][0]),
                p("호흡·맥박만 쓴 오차 · mL/min", "O₂ error with history · mL/min"),
            ),
            (
                n(m["fusion"]["mae"][0]),
                p("센서 추가 후 오차 · mL/min", "O₂ error with sensors · mL/min"),
            ),
        ]
    )
    legend = e.keys(
        [
            (e.INK, p("호흡·맥박 이력", "Breath & pulse history")),
            (e.GREEN, p("두 센서 추가", "With both sensors")),
            (e.RUST, p("관측 평균", "Observed mean")),
        ]
    )
    heading = p("걷기에서 달리기로", "From walking to running")
    body = p(
        f"초속 1.2 m로 걷다가 2.2 m로 달린 {group['n']}명의 평균입니다. 음영으로 표시한 0~15초 사이에 운동이 바뀌었습니다. 가로축은 시간입니다. 점 하나는 30초 평균이며 가운데 시각에 놓았습니다.",
        f"These {group['n']} people switched from walking at 1.2 m/s to running at 2.2 m/s during the shaded 0–15 s interval. Time runs left to right. Each point marks the midpoint of a 30 s average.",
    )
    visits = e.links(
        [
            ("/clock", p("3D 연속 예측", "Rolling forecasts in 3D")),
            ("/clock/edit", p("센서 수정", "Edit a sensor")),
            ("/clock/network", p("심폐와 신경망", "Heart, lungs and networks")),
        ]
    )
    example = group["frames"][8]
    if example["issued"] != 15:
        raise ValueError("Wrong issue clock")
    forecast = example["forecasts"]["fusion"]
    y = n(example["target"][0][0])
    yhat = n(forecast["mean"][0][0])
    mae = n(forecast["mae"][0][0])
    note = p(
        f"예를 들어 +15초에 예측한 +60~90초의 평균 산소 섭취량은 {yhat}, 실제 관측 평균은 {y} mL/min이었습니다. 사람별 절대오차 평균은 {mae} mL/min이었습니다.",
        f"For example, the +15 s forecast for +60 to +90 s averaged {yhat} mL/min of oxygen uptake. The observed mean was {y}. Averaging absolute errors within people gave {mae} mL/min.",
    )
    return f"""
    <header><div class="kicker">HUMAN WORLD MODEL &nbsp; / &nbsp; 66 · {p("연속 예측", "Rolling forecasts")}</div><h1>{title}</h1><p>{subtitle}</p></header>
    {stats}{visits}<h2>{heading}</h2><p>{body}</p>{legend}
    <div class="duo">{curve(group, 0)}{curve(group, 1)}</div>
    <div class="trio">{curve(group, 2)}{curve(group, 3)}{curve(group, 4)}</div>
    <p class="hint">{p("그림은 각 시점에서 예측한 두 구간 중 첫 구간만 보여줍니다. 연결선은 읽기를 돕기 위한 것입니다. 오차 표는 두 구간을 모두 포함합니다.", "Only the first of the two predicted averages from each issue appears here. Lines guide the eye. Tables include both intervals.")}</p>
    <p class="side">{note}</p>
    """.rstrip()


def timing(d):
    f = d["forecast"]["methods"]
    summary = table(
        p(
            "방법별 평균 절대오차 · 낮을수록 정확",
            "Mean absolute error by method · lower is better",
        ),
        [
            p("입력과 모형", "Inputs and model"),
            *[
                f"{s}<small>{u}</small>"
                for s, u in zip(e.SIGNALS, e.UNITS, strict=True)
            ],
        ],
        [[title, *[n(q) for q in f[k]["mae"]]] for k, title in METHODS.items()],
    )
    h = f["history"]["mae"][0]
    a = f["fusion"]["paired"]
    intro = p(
        "먼저 최근 2분의 호흡 기록과 맥박을 읽습니다. 이어지는 15초 동안 여덟 근육의 좌우 근전도와 네 위치의 가속도 변화를 측정합니다. 이때 두 개의 30초 평균을 예측합니다.",
        "Start with two minutes of breathing and pulse. For 15 seconds measure changes in eight bilateral EMG channels and four accelerometer sites. Issue two forecasts of 30 s means.",
    )
    detail = p(
        "근전도는 평활한 진폭, 가속도는 각 축의 평균을 뺀 크기를 씁니다. 직전 1분과의 비율을 로그로 바꿉니다. ‘이전 센서’ 조건은 호흡 이력의 마지막 15초를 그 앞 45초와 비교합니다.",
        "EMG uses smoothed amplitude. Acceleration uses RMS magnitude after removing each axis mean. Log ratios compare with the preceding minute. The earlier control compares the last 15 s of history with the preceding 45 s.",
    )
    legend = e.keys(
        [
            (e.INK, p("직전 120초", "120 s history")),
            (e.GREEN, p("센서 15초", "15 s sensors")),
            ("#c5cecb", p("예측 후 45초", "45 s lead")),
            (e.RUST, p("30초씩 두 구간", "Two 30 s targets")),
        ]
    )
    explain = p(
        f"주요 비교에서 같은 릿지 회귀에 센서 두 종류를 추가하자 열 명 모두 산소 섭취량 오차가 감소했습니다. 두 센서를 합친 결과와 근전도만 더한 결과의 차이는 {n(f['emg']['mae'][0] - f['fusion']['mae'][0])} mL/min입니다.",
        f"Adding both sensors to the same ridge estimator reduced oxygen error in all ten participants. The difference between adding both and adding EMG alone was {n(f['emg']['mae'][0] - f['fusion']['mae'][0])} mL/min.",
    )
    return f"""
    <section class="part" id="forecasts"><div class="kicker">01 &nbsp; / &nbsp; {
        p("모형 비교", "Model comparison")
    }</div>
    <h2>{p("15초 뒤에 무엇을 알 수 있을까?", "What do 15 seconds of signals add?")}</h2>
    <p>{intro}</p>
    <div class="timing" aria-hidden="true"><i></i><i></i><i></i><i></i></div>{legend}
    <p>{
        p(
            "센서 구간의 시작을 t로 놓으면 t+15초에 예측합니다. 목표는 t+60~90초와 t+90~120초입니다. 비교할 두 모형은 같은 시점까지 같은 호흡 기록을 봅니다.",
            "With t at the start of sensor collection, issue at t+15 s. Targets span t+60 to 90 and t+90 to 120 s. Both models see exactly the same breath history.",
        )
    }</p>
    <p>{detail}</p>{summary}
    <div class="fit"><b>{
        p(
            "두 센서 추가 후 산소 오차 변화와 95% 구간",
            "Oxygen error change and 95% interval",
        )
    } · {e.pair(a)} mL/min</b><p>{explain}</p></div>
    <h3>{p("신경망과 간단한 기준", "Networks and simpler references")}</h3>
    <p>{
        p(
            f"호흡·맥박 이력의 평균 오차 {n(h)}는 마지막 30초 값을 반복한 {n(f['last']['mae'][0])}보다 컸습니다. 신경망 3개의 평균은 {n(f['network']['mae'][0])}로 가장 낮았습니다. 신경망 비교는 보조 분석입니다.",
            f"History ridge at {n(h)} underperformed simply repeating the last 30 s at {n(f['last']['mae'][0])}. The mean of three networks had the lowest numerical oxygen error at {n(f['network']['mae'][0])}. The network comparison was secondary.",
        )
    }</p>
    <p class="hint">{
        p(
            "오차는 구간별 절댓값을 먼저 계산하고 참여자별 평균에 같은 가중치를 줬습니다. 예측기의 입력에는 다음 운동 명령이나 개인 식별자, 실험 시각이 없습니다.",
            "Absolute errors were averaged within each participant, then equally across people. No model input contains an upcoming command, identity or session time.",
        )
    }</p></section>
    """.rstrip()


def strata(d, s):
    def show(sets, names, title):
        rows = []
        for k, label in names.items():
            g = sets[k]
            r = g["methods"]
            value = r["fusion"]["paired"]["delta"][0]
            rows.append(
                [
                    label,
                    g["n"],
                    g["people"],
                    n(r["history"]["mae"][0]),
                    n(r["fusion"]["mae"][0]),
                    n(value, sign=True),
                ]
            )
        return table(
            title,
            [
                p("구분", "Group"),
                "n",
                p("명", "People"),
                p("이력", "History"),
                p("센서", "Sensors"),
                "Δ",
            ],
            rows,
        )

    first = show(
        d["state"],
        STATES,
        p(
            "전환 시점별 평균 절대오차 · mL/min",
            "Mean absolute error by switch timing · mL/min",
        ),
    )
    tasks = show(
        d["activity"],
        e.TASKS,
        p("운동 과제별 평균 절대오차 · mL/min", "Mean absolute error by task · mL/min"),
    )
    delta0 = d["state"]["recent"]["methods"]["fusion"]["paired"]["delta"][0]
    delta1 = d["state"]["later"]["methods"]["fusion"]["paired"]["delta"][0]
    shifted = s["forecast"]["methods"]
    a, b = d["forecast"]["methods"]["fusion"]["time"]
    return f"""
    <section class="part" id="timing"><div class="kicker">02 &nbsp; / &nbsp; {
        p("산소 섭취량", "Oxygen uptake")
    }</div>
    <h2>{p("어떤 순간에 센서가 도움이 될까?", "When do sensors help?")}</h2>
    <p>{
        p(
            "모든 예측을 마치고 운동이 바뀐 시점에 따라 구간을 나눴습니다. 최근 15초 내 전환, 이후 전환, 과거 이력 내 전환, 줄곧 유지 순으로 한 번씩 분류했습니다. 음수는 오차 감소입니다.",
            "After issuing forecasts we classified each window once. A switch in the last 15 seconds took priority, followed by a later switch, a switch in the history and steady activity. Negative changes indicate lower errors.",
        )
    }</p>
    {first}
    <p class="knot">{
        p(
            f"방금 운동이 바뀐 구간에서 두 센서로 오차가 {n(-delta0)} mL/min 줄었습니다. 앞으로 운동이 바뀌는 구간에서는 오차가 {n(delta1)} mL/min 커졌습니다. 측정값만으로 예정된 지시를 아는 데는 한계가 있습니다.",
            f"For a recent switch, the sensors reduced error by {n(-delta0)} mL/min. For a switch still to come, error rose by {n(delta1)} mL/min. The measurements give limited evidence about an upcoming instruction.",
        )
    }</p>
    {tasks}
    <p>{
        p(
            f"두 센서를 함께 쓴 모형에서 가까운 30초 구간의 오차는 {n(a[0])}, 더 먼 구간에서는 {n(b[0])} mL/min이었습니다. 계단 기구에는 아홉 명이 참여했습니다. 각 소집단은 그 안에서 사람마다 같은 가중치를 줬습니다.",
            f"With both sensors, oxygen error was {n(a[0])} mL/min for the nearer 30 s interval and {n(b[0])} for the farther one. Nine people used the stairmill. Each subset equally weights the people present.",
        )
    }</p>
    <h3>{p("시계를 7.5초 옮기면", "Shift the clock by 7.5 seconds")}</h3>
    <p>{
        p(
            f"학습한 계수를 그대로 두고 구간 경계를 7.5초 옮겼습니다. 산소 섭취량 오차는 {n(shifted['history']['mae'][0])}에서 {n(shifted['fusion']['mae'][0])} mL/min으로 줄었습니다.",
            f"Keeping the original coefficients fixed, we moved window boundaries by 7.5 s. Oxygen error fell from {n(shifted['history']['mae'][0])} to {n(shifted['fusion']['mae'][0])} mL/min.",
        )
    }</p>
    <p class="side">{p("오차 변화와 95% 구간", "Change and 95% interval")} · {
        e.pair(shifted["fusion"]["paired"])
    } mL/min.
    {
        p(
            "자료가 겹치므로 같은 기록에서 경계에 따라 결과가 달라지는지 살펴보는 검사입니다.",
            "The two grids overlap. This checks timing sensitivity within the same recordings.",
        )
    }</p>
    {
        e.links(
            [
                (
                    "/clock/results",
                    p(
                        "시간축과 신호별 차이 보기",
                        "Compare sampling clocks and signals",
                    ),
                )
            ]
        )
    }</section>
    """.rstrip()


def detection(d, s):
    ref = d["detectors"]["reference"]
    r = d["detectors"]["fusion"]
    first, second = r["calls"]
    change = r["paired"]
    low = s["detectors"]["fusion"]["calls"][0]

    def pct(x, dec=2):
        return n(x * 100, dec) + "%"

    pool = table(
        p(
            "두 가지 사전 기준 · 건수는 전체 합계",
            "Two predefined thresholds · counts pooled",
        ),
        [
            p("기준", "Cutoff"),
            p("적중", "Hits"),
            p("오경보", "False alerts"),
            p("누락", "Misses"),
            p("음성 적중", "True negatives"),
            p("누락률", "Miss rate"),
        ],
        [
            [
                pct(x["cut"], 0),
                x["tp"],
                x["fp"],
                x["fn"],
                f"{x['tn']:,}",
                pct(x["miss"]),
            ]
            for x in r["calls"]
        ],
    )

    def bar(q):
        return f'<div class="line"><strong style="width:{n(q["predicted"] * 200, 3)}%"></strong><i style="left:{n(q["observed"] * 200, 3)}%"></i></div>'

    freq = table(
        p("점수 구간별 보정 · 가로축 0~50%", "Calibration by score · axis 0–50%"),
        [
            p("점수", "Band"),
            "n",
            p("전환", "Events"),
            p("예상", "Forecast"),
            p("관측", "Observed"),
            "0–50%",
        ],
        [
            [
                f"{n(a['lower'] * 100, 0)}–{pct(a['upper'], 0)}",
                f"{a['n']:,}",
                a["events"],
                pct(a["predicted"]),
                pct(a["observed"]),
                bar(a),
            ]
            for a in r["calibration"]
        ],
    )
    hero = [
        (str(first["tp"]), p("맞힌 전환", "Detected changes")),
        (str(first["fn"]), p("놓친 전환", "Missed changes")),
        (str(first["fp"]), p("오경보", "False alerts")),
    ]
    highlights = "".join(
        f'<div><strong>{v}</strong><span class="small">{tag}</span></div>'
        for v, tag in hero
    )
    band = r["calibration"][-1]
    return f"""
    <section class="part" id="alerts"><div class="kicker">03 &nbsp; / &nbsp; {
        p("전환 감지", "Change detection")
    }</div>
    <h2>{
        p(
            "확률 50%를 기준으로는 전환을 한 번도 맞히지 못했습니다",
            "At a 50% threshold every switch was missed",
        )
    }</h2>
    <p>{
        p(
            "운동 종류가 달라졌다는 기준은 실험 기록의 코드가 바뀐 시각입니다. 센서 변화량의 절댓값으로 최근 15초 안에 코드가 바뀌었을 확률을 예측했습니다.",
            "We estimated the probability that a recorded protocol code changed within the most recent 15 s. A separate logistic model used the absolute changes in sensor readings.",
        )
    }</p>
    <div class="rate">{highlights}</div>{pool}
    <p>{
        p(
            f"기준을 10%로 낮췄을 때 알림 {second['tp'] + second['fp']}번 중 {second['tp']}번이 맞았습니다. 대상 시간당 오경보는 {n(first['fpPerHour'])}회에서 {n(second['fpPerHour'])}회로 늘었습니다. 시계를 옮긴 검사에서도 50% 기준으로 전환 {low['tp']}건만 맞히고 {low['fn']}건을 놓쳤습니다.",
            f"At 10%, {second['tp']} of {second['tp'] + second['fp']} alerts were correct. False alerts rose from {n(first['fpPerHour'])} to {n(second['fpPerHour'])} per eligible hour. On the offset clock the 50% threshold detected only {low['tp']} changes and missed {low['fn']}.",
        )
    }</p>
    <h3>{
        p(
            "높은 점수에서 실제보다 잦은 전환을 예상했습니다",
            "High scores overstated change frequency",
        )
    }</h3>
    {
        e.keys(
            [
                (e.GREEN, p("평균 예측 확률", "Mean estimated probability")),
                (e.RUST, p("관측 빈도", "Observed frequency")),
            ]
        )
    }{freq}
    <p>{
        p(
            f"가장 높은 구간은 {band['n']}건뿐이었습니다. 평균 확률은 {pct(band['predicted'])}였으나 기록상 전환 빈도는 {pct(band['observed'])}였습니다. 각 비율은 사람별 가중치를 적용했습니다. 참여자가 다섯 명 미만인 구간은 이웃 구간과 합쳤습니다.",
            f"The top band contained only {band['n']} windows. Its mean probability was {pct(band['predicted'])} and its recorded frequency was {pct(band['observed'])}. Rates use participant weights. Bands with fewer than five contributors were pooled with adjacent bands.",
        )
    }</p>
    <p class="side">{
        p(
            f"참여자별 전환 빈도 평균은 {pct(r['observed'])}입니다. 확률의 제곱오차인 브라이어 점수는 학습 집단 빈도를 쓸 때 {n(ref['brier'], 6)}, 두 센서를 쓸 때 {n(r['brier'], 6)}입니다. 차이의 95% 구간에 0이 포함됐습니다.",
            f"The person-balanced event rate was {pct(r['observed'])}. Brier score, the mean squared error of probabilities, was {n(ref['brier'], 6)} for the training-frequency reference and {n(r['brier'], 6)} with both sensors. The 95% interval for their difference included zero.",
        )
    } {n(change["delta"], 6, True)} [{n(change["low"], 6, True)}, {
        n(change["high"], 6, True)
    }].</p>
    <p class="knot">{
        p(
            "센서가 크게 변해도 실험 지시가 바뀌지 않을 수 있습니다. 3D 동작을 자동으로 바꾸는 용도로 이 점수를 사용하지 않습니다.",
            "Large movements can occur without a new instruction. These scores never trigger an automatic switch in the 3D lab.",
        )
    }</p>
    {e.links([("/clock/alerts", p("기준별 오경보 비교", "Compare alert thresholds"))])}
    </section>"""


def methods(d):
    a = d["base"]["audit"]
    hi = d["base"]["forecast"]["methods"]
    lo, med, high = a["delayQuartiles"]
    refs = [
        (
            "https://doi.org/10.6084/m9.figshare.7473191.v4",
            p(
                "Ingraham, Ferris & Remy · 생리와 센서 자료 4판 · CC0",
                "Ingraham, Ferris & Remy · Physiological and sensor data, v4 · CC0",
            ),
        ),
        (
            "https://doi.org/10.1152/japplphysiol.00714.2018",
            p(
                "원 연구 · 활동 중 에너지 소비 추정",
                "Original study · Estimating energy expenditure during activity",
            ),
        ),
        (
            BASE + "/commit/" + d["plan"],
            p(
                "결과 계산 전 고정한 분석 계획",
                "Analysis plan committed before computing these results",
            ),
        ),
        (
            BASE + "/blob/main/tools/evidence/ROLLING_EFFORT.md",
            p(
                "학습, 독립 계산, 브라우저 수치 검증",
                "Training, independent computation and browser agreement",
            ),
        ),
        (
            BASE + "/blob/main/tools/evidence/rolling_effort_results.json",
            p(
                "전체 결과와 구간별 오차",
                "Complete results including both forecast horizons",
            ),
        ),
        (
            BASE + "/blob/main/tools/evidence/rolling_effort_fit.json",
            p("집단 모형의 가중치", "Population model weights"),
        ),
        (
            "./effort.html",
            p(
                "앞선 연구 · 전환 시점을 알 때의 예측",
                "Earlier study · Forecasting at known switch times",
            ),
        ),
    ]
    items = "".join(f'<li><a href="{url}">{title} ↗</a></li>' for url, title in refs)
    return f"""
    <section class="part" id="methods"><div class="kicker">04 &nbsp; / &nbsp; {
        p("방법과 한계", "Methods and limits")
    }</div>
    <h2>{
        p("사람을 한 명씩 빼고 다시 예측했습니다", "One held-out person at a time")
    }</h2>
    <p>{
        p(
            "참여자 한 명의 모든 과제와 기록을 빼고 아홉 명으로 훈련했습니다. 이 과정을 열 번 반복했습니다. 배포용 모형은 검증을 끝내고 열 명으로 다시 학습했습니다.",
            "We excluded every recording and task from one person and trained on the remaining nine. Each person was held out once. The deployment model was refit on all ten after evaluation.",
        )
    }</p>
    <div class="tagline"><div class="slot"><b>{p("포함 기준", "Eligibility")}</b><p>{
        p(
            f"기록 {a['sessions']}개에서 후보 {a['candidates']:,}개를 찾았습니다. 시계 불규칙 {a['clock']}개, 운동 범위 이탈 {a['outside']:,}개, 호흡 이력 부족 {a['missingHistory']}개, 결과 부족 {a['missingOutcome']}개를 제외했습니다.",
            f"{a['sessions']} recordings supplied {a['candidates']:,} candidates. Exclusions included {a['clock']} for irregular timing, {a['outside']:,} outside supported exercise, {a['missingHistory']} with incomplete history and {a['missingOutcome']} with incomplete targets.",
        )
    }</p></div>
    <div class="slot"><b>{p("센서와 시간", "Sensor timing")}</b><p>{
        p(
            f"측정 시작 시점은 기록마다 정해진 규칙으로 달리했습니다. 전환 기록부터 판단까지 중앙값은 {n(med)}초였습니다. 사분위수는 {n(lo)}초와 {n(high)}초입니다. 근전도 {a['current']['oneSided']}건은 한쪽만 사용했습니다.",
            f"A fixed rule varied the sampling phase between recordings. Median delay between the recorded change and scoring was {n(med)} s, with quartiles {n(lo)} and {n(high)} s. For {a['current']['oneSided']} muscle ratios one side was usable.",
        )
    }</p></div></div>
    <h3>{p("모형과 불확실성", "Models and uncertainty")}</h3>
    <p>{
        p(
            "최근 수준과 두 종류의 추세를 사용해 과거 평균의 오차를 보정했습니다. 두 센서를 합친 모형은 입력 27개로 두 시점의 값 10개를 출력합니다. 릿지 회귀의 벌점은 8입니다. 신경망은 은닉 유닛 16개와 tanh 함수를 사용해 200회 학습했습니다.",
            "Levels and two trends informed a correction to the history mean. With both sensor groups the model maps 27 inputs to ten outputs across two intervals. The ridge penalty was 8. Three networks each used 16 tanh units and 200 training steps.",
        )
    }</p>
    <p>{
        p(
            f"두 센서를 쓴 릿지 회귀에서 하한 1에 걸린 값이 {sum(hi['fusion']['floored'])}개 있었습니다. 95% 구간은 예측값을 고정하고 사람 단위로 1만 번 복원 추출했습니다. 모형을 다시 학습할 때의 변동, 훈련 집단 중복과 여러 비교의 영향은 반영하지 않았습니다.",
            f"The combined ridge reached its lower bound of 1 on {sum(hi['fusion']['floored'])} outputs. Intervals use 10,000 paired draws of participants with forecasts fixed. They omit variability from refitting, shared training sets and multiple comparisons.",
        )
    }</p>
    <p class="knot">{
        p(
            "앞선 연구와 같은 열 명입니다. 운동이 목표 구간 끝까지 계속된 기록만 포함했습니다. 시간 구간이 겹칩니다. 별도 집단의 검증이 필요하며 일상생활, 질환, 운동 안전성이나 개인의 실제 상태를 판단할 수 없습니다.",
            "The same ten people contributed to the earlier study. Windows overlap, and eligibility uses future data to require ongoing exercise through the last target. External validation is needed. Everyday activity, illness, safe effort and individual physiology remain outside these results.",
        )
    }</p>
    <h3>{p("자료와 재현", "Sources and reproduction")}</h3><ol class="refs footnotes">{
        items
    }</ol>
    <p class="hint">{
        p(
            "연구 초안 · 동료 평가 전 · 실험용 3D 인체 모형",
            "Research draft · Prior to peer review · Experimental 3D human model",
        )
    }</p>
    </section>"""


def render():
    results = e.get("rolling_effort_results")
    series = e.get("rolling_effort_replay")
    if (
        results["digest"]
        != sha256((HERE / "rolling_effort_fit.json").read_bytes()).hexdigest()
    ):
        raise ValueError("Different parameter set")
    if len(series) != 10 or any(
        g["n"] < 5 or len(g["frames"]) != 16 for g in series.values()
    ):
        raise ValueError("Incomplete public groups")
    a, b = results["base"], results["shifted"]
    return f"""<!doctype html>
<html lang="ko">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>운동 중 연속 예측 · Rolling exercise forecasts · Human World Model</title>
<style>{e.CSS}{e.STYLE}{STYLE}</style></head>
<body><input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>{opening(a, series["11-13"])}{timing(a)}{strata(a, b)}{detection(a, b)}{methods(results)}</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{e.SITE}/clock">Human World Model · 3D ↗</a></footer>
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
        raise SystemExit("Stale rolling forecast report")
    print("Verified", len(output.encode()), "bytes")
