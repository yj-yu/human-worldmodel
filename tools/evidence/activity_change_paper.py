"""Generate a bilingual comparison of exercise and daily change detectors."""

from __future__ import annotations

import argparse
from hashlib import sha256

if __package__:
    from . import effort_paper as e
else:
    import effort_paper as e

PAGE = e.PAGE.with_name("activity-change.html")
BASE = "https://github.com/yj-yu/human-worldmodel"
SITE = "../?lang=auto#world"
p, n, table = e.p, e.n, e.table
STYLE = """
.turn{display:grid;grid-template-columns:2fr 1fr 1fr;gap:3px;font-variant-numeric:tabular-nums}
.turn div{padding:12px;background:#e4eae7;display:flex;flex-direction:column;justify-content:space-between}
.turn div:nth-child(2){background:#105c53;color:white}
.turn div:last-child{background:#f4e2d7;color:#77310e}
.turn b{font-size:1rem}
.sequence{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:2px}
.sequence i{height:.72rem;background:#839792}
.sequence i:nth-child(n+7){background:#105c53}
.sequence i:nth-child(n+10){background:#b55229}
.time{text-align:right;display:flex;justify-content:space-between;font-size:.8em}
.metricline{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}
.metricline>div{padding:12px 16px;border-left:3px solid var(--teal);background:#e8efe9}
.metricline b{font:normal 1.5rem Georgia,serif;color:#005549}
.metricline small{margin-top:.34rem}
.caution{padding:12px 16px;background:#f5e9df;border-left:3px solid #ad4521}
.calgraph{display:grid;gap:.5em;font-size:.88rem;font-variant-numeric:tabular-nums}
.calgraph .rangeitem{display:grid;grid-template-columns:6rem 1fr 4.1rem 4.1rem;gap:8px;align-items:center;text-align:right}
.calgraph .rangeitem b{text-align:left}
.calgraph .rangeitem em{font-style:normal;color:#005e56;font-weight:bold}
.calgraph .rangeitem strong{color:#963309}
.calgraph .tracks{display:grid;gap:2px;background:repeating-linear-gradient(to right,#f2f6f4,#f2f6f4 calc(25% - 1px),#c6d8d3 calc(25% - 1px),#c6d8d3 25%)}
.calgraph i{height:7px;background:#00655a;min-width:1px}
.calgraph i+i{background:#b14a22}
.calgraph figcaption{font-size:1.03rem}
.conditions{font-size:.95rem}
@media(max-width:650px){
 .turn div{padding:7px}.turn b{font-size:.9rem}
 .metricline{grid-template-columns:1fr}
 .calgraph{padding:12px}
 .calgraph .rangeitem{font-size:.81rem;grid-template-columns:4.2rem 1fr 3.2rem 3.2rem;gap:4px}
}
@media(max-width:370px){
 .turn{grid-template-columns:1fr 1fr 1fr}
 .turn b,.turn small{font-size:.73rem}
 .calgraph .rangeitem{font-size:.72rem;grid-template-columns:3.9rem 1fr 3rem 3rem}
 .calgraph{padding:8px}
 table{font-size:10.3px}
}
@media print{
 .turn div{padding:8px}
 .metricline{margin-block:10px}
 .metricline>div{padding:9px 12px}
 .calgraph{padding:11px 15px;gap:5px}
 .calgraph i{height:5px}
 .caution{padding:9px 12px}
 .refs{font-size:9.1pt}
}
.turn small{color:inherit}
.falls{padding:16px 22px;font-size:.89rem}
.falls figcaption{font-size:1.1rem}
.rates{display:grid;grid-template-columns:142px 1fr 1fr;gap:4%;padding-top:6px}
.rates>span{display:grid;grid-template-columns:1fr 3.3rem;text-align:right;align-items:center;font-variant-numeric:tabular-nums}
.rates i,.rates u{display:block;background:#e2eae8;height:8px}
.rates u{background:#00655a;min-width:1px}
.rates>span:last-child u{background:#ad4521}
@media(max-width:600px){
 .falls{padding:12px}.rates{grid-template-columns:72px 1fr 1fr;gap:8px}
 .rates>span{display:flex;flex-direction:column;align-items:end;font-size:.8rem}
 .rates small,.rates b{font-size:.72rem}
 .rates i{width:100%}
 .rates i,.rates u{height:5px}
 .rates b{font-weight:normal}
 .summary b{white-space:nowrap;font-size:1.33rem}
 .summary div{gap:5px}
}
@media print{
 .falls{padding:12px 15px;margin-block:12px}
 .rates{grid-template-columns:6rem 1fr 1fr;gap:5%;padding-top:5px}
 .rates small{font-size:8.4pt}
 .byline{font-size:9.2pt}
}
"""
modes = {
    "original": p("앞선 모델", "Earlier model"),
    "now_waist": p("허리만", "Waist only"),
    "now_emg": p("근전도", "EMG"),
    "now_motion": p("가속도", "Acceleration"),
    "now_both": p("두 신호", "Combined"),
    "now_frozen": p("운동 모델", "Frozen"),
    "now_back": p("허리 재학습", "Refit"),
    "now_pair": p("두 센서", "Both sites"),
    "now_offset": p("절편 조정", "Intercept"),
    "now_network": p("신경망", "Neural"),
    "later_both": p("두 신호 +15초", "Combined +15 s"),
    "later_network": p("신경망 +15초", "Neural +15 s"),
}


def pct(x):
    return n(100 * x, 1) + "%"


def linkset(items):
    anchors = "".join(
        f'<a href="{SITE}{href}">{p(ko, en)} ↗</a>' for href, ko, en in items
    )
    return f'<div class="linkset">{anchors}</div>'


def interval(d, dec=5):
    return f"{n(d['delta'], dec, True)} [{n(d['low'], dec, True)}, {n(d['high'], dec, True)}]"


def alerts(rows):
    labels = p(
        "일상에서의 감지율과 오경보율",
        "Detection and false alert rates in daily activity",
    )
    head = p("715개 양성 구간에서 감지한 비율", "Share of 715 positives detected")
    err = p("1,610개 음성 구간에서 오경보 비율", "Share of 1,610 negatives flagged")
    items = []
    for k in ["now_frozen", "now_back", "now_pair", "now_network"]:
        c = rows[k]["call"]
        x, y = [c[z] / (c[z] + c[u]) for z, u in (("tp", "fn"), ("fp", "tn"))]
        items.append(f"""<div class="rates"><b>{modes[k]}</b>
          <span><i><u style="width:{x * 100:.4f}%"></u></i>{pct(x)}</span>
          <span><i><u style="width:{y * 100:.4f}%"></u></i>{pct(y)}</span></div>""")
    return f"""<figure class="falls">
       <figcaption>{labels}</figcaption>
       <div class="rates"><span></span><small>{head}</small><small>{err}</small></div>
       {"".join(items)}</figure>"""


def lead(o, m):
    obs = o["base"]
    a = obs["methods"]["now_both"]["calls"][0]
    b = m["external"]["base"]
    net = b["methods"]["now_network"]["call"]
    stats = e.highlight(
        [
            (
                f"{a['tp']} / {obs['events']}",
                p("운동 전환 감지 · 두 신호", "Exercise changes detected · combined"),
            ),
            (
                f"{net['tp']} / {b['events']}",
                p("일상 전환 구간 감지 · 신경망", "Daily windows detected · neural"),
            ),
            (
                n(net["fpPerHour"]),
                p("일상에서 시간당 오경보", "Daily false alerts per eligible hour"),
            ),
        ]
    )
    head = p(
        "몸의 움직임이 바뀐 순간을 알아챌 수 있을까?",
        "Can wearables detect a change in activity?",
    )
    desc = p(
        "직전 15초를 한 덩어리로 보면 최근의 움직임과 그 전에 바뀐 움직임이 비슷해 보일 수 있습니다. 우리는 신호를 5초씩 나눠 운동 전환을 검사하고, 허리 모델을 일상으로 옮겼습니다.",
        "A change a few seconds ago can look much like an earlier change when the last 15 seconds are averaged together. We segmented the signal into five-second bins to detect exercise changes, then took a waist model into daily life.",
    )
    return f"""
    <header><div class="kicker">67 &nbsp; / &nbsp; {p("웨어러블 센서 · 연구 초안", "Wearable sensors · Research draft")}</div>
    <h1>{head}</h1><p>{desc}</p>
    <div class="byline">Human World Model · {p("공개 기록 재분석 · 동료 평가 전", "Secondary analysis of public recordings · Before peer review")}</div></header>
    {stats}
    <p class="hint">{p("판정 기준은 모두 50%입니다. 앞의 두 수치는 서로 다른 대상과 참조 기준으로 얻었으므로 같은 시험의 순위로 해석할 수 없습니다.", "All three numbers use a 50% cutoff. The first two come from different populations and reference standards. They cannot rank the detectors head to head.")}</p>
    <h3>{p("지금까지 읽은 신호에만 근거한 두 번의 판정", "Two decisions, one interval")}</h3>
    <div class="turn">
    <div><b>0–30 s</b><small>{p("최근의 기준 활동", "Recent context")}</small></div>
    <div><b>30–45 s</b><small>{p("전환 검사", "Target")}</small></div>
    <div><b>45–60 s</b><small>{p("추가 관찰", "Extra input")}</small></div></div>
    <div class="sequence" aria-hidden="true">{"<i></i>" * 12}</div>
    <div class="time"><span>0 s</span><span>15 s</span><span>30 s</span><b>45 s</b><b>60 s</b></div>
    <p>{p("45초에 처음 판정합니다. 30초부터 45초 직전까지 한 번이라도 변화가 있었는지를 묻습니다. 60초에는 같은 질문을 다시 하므로 지연 시간에 15초가 더해집니다. 변화가 일어날 때까지 남은 시간을 예측하지는 않습니다.", "At 45 s we ask whether any change occurred from 30 s up to, but excluding, 45 s. At 60 s we ask the same question with a further 15 s of evidence. That additional time counts toward the delay. Neither decision forecasts time to a future change.")}</p>
    <p class="caution">{p("허리 신호를 일상 자료로 다시 학습하자 확률 오차가 18명 모두에서 줄었습니다. 하지만 50% 기준에서 맞힌 전환 구간은 오히려 99개에서 38개로 줄었습니다. 확률의 오차와 실제 경보는 따로 검증해야 합니다.", "Refitting the waist model on daily data reduced probability error in all 18 older participants. At a 50% cutoff it also reduced true detections from 99 to 38. We therefore evaluate the quality of probabilities and the consequences of an alert separately.")}</p>
    {alerts(b["methods"])}
    <p class="hint">{p("같은 50% 기준을 적용한 구간 수 기준 비율입니다. 두 센서와 신경망은 허리와 허벅지를 모두 사용합니다.", "Rates pool windows at the same 50% threshold. Both sites and Neural use both back and thigh signals.")}</p>
    {linkset([("/effort/clock/onset", "운동 전환 실험", "Exercise experiment"), ("/daily/change", "일상 전환 실험", "Daily experiment")])}"""


def section(section_id, k, heading, title):
    return f'<section class="part" id="{section_id}"><div class="kicker">{k:02d} &nbsp; / &nbsp; {heading}</div><h2>{title}</h2>'


def exercise(o):
    b = o["base"]
    v = b["methods"]
    x = v["now_both"]
    half, low = x["calls"]
    shift = o["shifted"]["methods"]["now_both"]
    event = shift["calls"][0]

    def row(key):
        item = v[key]
        call = item["calls"][0]
        delay = call["latency"]["quartiles"]
        return [
            modes[key],
            n(item["brier"], 6),
            call["tp"],
            call["fp"],
            call["fn"],
            n(delay[1]) if delay else "—",
        ]

    result = table(
        p("운동 기록 · 판정 기준 50%", "Exercise recordings · 50% cutoff"),
        [
            p("입력", "Input"),
            "Brier",
            p("감지", "Hit"),
            p("오경보", "FP"),
            p("누락", "Miss"),
            p("지연 s", "Lag s"),
        ],
        [
            row(k)
            for k in (
                "original",
                "now_waist",
                "now_emg",
                "now_motion",
                "now_both",
                "now_network",
                "later_both",
                "later_network",
            )
        ],
    )
    return f"""
    {section("exercise", 1, p("운동 실험", "Structured exercise"), p("15초를 세 조각으로 나누면 보이는 것", "What becomes visible in three five-second bins?"))}
    <p>{p("Ingraham 등의 운동 기록 61건을 사용했습니다. 10명 중 9명으로 학습하고 남은 1명의 모든 기록으로 평가하는 과정을 10회 반복했습니다. 입력은 양쪽 다리 8개 근육군의 근전도와 네 부위의 가속도입니다. 정답은 운동 프로토콜에서 활동이 바뀌었는지입니다.", "We used 61 exercise recordings from Ingraham and colleagues. Each of ten fits held out all sessions of one participant. Inputs were surface electromyography (EMG) from eight bilateral muscle groups and accelerometers at four sites. The label indicated a change in the exercise protocol.")}</p>
    <p>{p("앞선 모델은 최근 15초와 그 전 1분을 비교했습니다. 새 모델은 5초 구간별 신호를 시간 순서로 유지합니다. 후보 경계에서 바로 전후 구간을 비교하고, 그 변화가 앞선 15초의 변화보다 큰지도 계산합니다. 순서 외에 기준 기간과 특징도 바꿨습니다.", "The earlier model compared the latest 15 seconds with the preceding minute. The new model preserves the order of five-second summaries. It compares adjacent bins at candidate boundaries and checks whether the contrast exceeds earlier contrasts. Reference duration and features also changed, so the comparison does not isolate ordering.")}</p>
    {result}
    <p class="hint">{p("오경보와 누락은 구간 수입니다. 지연은 맞힌 전환에 한해 실제 전환부터 판정까지 걸린 시간의 중앙값입니다. +15초는 같은 구간을 더 늦게 판정한 결과입니다.", "FP counts false alerts. Lag is the median time from change to decision among detections only. Rows marked +15 s reconsider the same windows with more input.")}</p>
    <h3>{p("계획한 주 비교", "Prespecified primary comparison")}</h3>
    <p>{p("두 신호를 합친 로지스틱 회귀와 앞선 모델의 Brier 점수 차이", "Brier difference, combined logistic regression minus the earlier model")} <b>{interval(x["vs_original"], 6)}</b>. {p("참여자 10명 모두에서 감소했습니다. 같은 기록에서 시작 시각을 7.5초 미루고 가중치를 유지한 민감도 분석 결과", "All ten participants improved. With the same weights and recordings, shifting the grid by 7.5 seconds gave")} {interval(shift["vs_original"], 6)}. {p("이때 감지와 오경보", "Hits and false alerts after the shift")} · {event["tp"]} / {event["fp"]}.</p>
    <div class="metricline">
    <div><b>{half["tp"]} + {half["fp"]}</b><small>{p("기준 50% · 감지 + 오경보", "At 50% · hits + false alerts")}</small></div>
    <div><b>{low["tp"]} + {low["fp"]}</b><small>{p("기준 10% · 감지 + 오경보", "At 10% · hits + false alerts")}</small></div></div>
    <p class="caution">{p("호흡 자료를 분석하던 앞선 연구의 구간을 유지했습니다. 이후에도 운동이 계속됐고 호흡 기록이 남은 구간에 한정했습니다. 실제 착용 중 발생하는 모든 변화를 대표할 수 없습니다.", "We kept the previous respiratory study’s eligibility rules, which required continued activity and future respiratory coverage. This selection limits extrapolation to all events during ordinary wear.")}</p>
    {linkset([("/effort/clock/onset", "신호의 순서 보기", "Inspect ordered signals"), ("/effort/clock/onset/later", "늦은 판정", "Delayed reading")])}</section>"""


def transfer(m):
    u = m["external"]["base"]
    v = u["methods"]
    d = v["now_back"]["vs"]["now_frozen"]
    g = m["external"]["shifted"]["methods"]["now_back"]["vs"]["now_frozen"]

    def row(k):
        a = v[k]
        c = a["call"]
        return [
            modes[k],
            pct(a["predicted"]),
            n(a["brier"], 5),
            c["tp"],
            c["fp"],
            n(c["fpPerHour"]),
        ]

    result = table(
        p(
            "일상 기록 · 같은 2,325구간, 판정 기준 50%",
            "Daily recordings · The same 2,325 windows at 50%",
        ),
        [
            p("입력", "Model"),
            p("평균", "Mean"),
            "Brier",
            p("감지", "Hit"),
            p("오경보", "FP"),
            p("시간당", "FP/h"),
        ],
        [
            row(k)
            for k in (
                "now_frozen",
                "now_offset",
                "now_back",
                "now_pair",
                "now_network",
                "later_network",
            )
        ],
    )
    a = v["now_network"]
    now = a["call"]
    later = v["later_network"]["call"]
    return f"""
    {section("daily", 2, p("별도 집단에서의 검증", "External evaluation"), p("허리 센서 모델을 일상으로 옮기면", "Taking a waist detector into daily life"))}
    <p>{p("HARTH 22명의 6,874개 구간으로 모델을 학습했습니다. 가중치를 고정한 뒤 HAR70+의 70~95세 18명에게 적용했습니다. 보행 보조기를 쓰는 다섯 명이 포함됐습니다. 15초 안에 영상 활동 분류가 한 번이라도 바뀐 715개 구간이 양성이었고, 이 중 533개에서는 두 번 이상 바뀌었습니다.", "We trained on 6,874 HARTH windows from 22 people and froze the weights before testing on 18 HAR70+ participants aged 70–95, including five using walking aids. A change in the video activity label made 715 windows positive. Of these, 533 contained multiple changes.")}</p>
    <h3>{p("같은 허리 특징을 유지한 주 비교", "Primary comparison with fixed back features")}</h3>
    <p>{p("운동 중 허리 가속도만 쓴 모델을 허리 뒤 센서에 그대로 적용한 뒤, 같은 입력으로 일상 학습 집단에서 다시 학습했습니다. 두 모델의 Brier 점수 차이(재학습 − 운동 모델)", "We applied the frozen waist-only exercise model to lower-back data. We then refitted the same inputs in the daily development cohort. The Brier difference (refit minus frozen) was")} <b>{interval(d)}</b>. {p("참여자 18명 모두에서 오차가 감소했습니다. 시작 시각을 5초 늦춘 민감도 분석 결과", "All 18 participants improved. A five-second grid shift gave")} {interval(g)}.</p>
    {result}
    <p class="hint">{p("평균은 예측 확률의 참여자 균등 평균입니다. 오경보율의 분모는 평가한 구간 길이의 합입니다. 절편은 HARTH에서 조정했습니다. 두 센서 모델은 오른쪽 허벅지와 방향 변화 정보를 함께 추가했습니다.", "Mean is the person-balanced predicted probability. FP/h uses total scored interval time. The intercept was adjusted on HARTH. Both-site models add the right thigh and orientation changes together.")}</p>
    <h3>{p("15초를 더 기다린 비용", "The cost of waiting")}</h3>
    <div class="metricline">
    <div><b>{n(now["latency"]["quartiles"][1])} s</b><small>{p("즉시 판정 · 맞힌 구간의 지연 중앙값", "Immediate · median delay among hits")}</small></div>
    <div><b>{n(later["latency"]["quartiles"][1])} s</b><small>{p("지연 판정 · 맞힌 구간의 지연 중앙값", "Delayed · median delay among hits")}</small></div></div>
    <p>{p("첫 변화부터 시간을 쟀습니다. 감지된 구간의 구성도 달라지므로 두 중앙값의 차이는 같은 사례를 기다린 시간과 다를 수 있습니다. 신경망의 즉시 판정은 변화가 여러 번 일어난 533개 중 313개를 감지했습니다.", "Delay starts at the first change. The detected sets can differ, so subtracting the medians does not measure the cost on identical cases. The immediate neural detector identified 313 of 533 multiple-change windows.")}</p>
    {linkset([("/daily/change", "두 센서와 지연 비교", "Compare both decisions"), ("/daily/return", "다시 걷는 구간", "Return to walking")])}</section>"""


def calibration(m):
    ext = m["external"]["base"]
    a = ext["methods"]["now_network"]
    title = p(
        "일상 신경망의 예측 구간별 비교", "Reliability of the daily neural detector"
    )
    ranges = ""
    for row in a["calibration"]:
        label = f"{row['lower'] * 100:g}–{row['upper'] * 100:g}%"
        x = row["predicted"]
        y = row["observed"]
        ranges += f"""<div class="rangeitem"><b>{label}</b><div class="tracks" aria-hidden="true"><i style="width:{x * 100:.3f}%"></i><i style="width:{y * 100:.3f}%"></i></div>
        <em>{pct(x)}</em><strong>{pct(y)}</strong></div>"""
    q = m["personal"]["methods"]

    def result(k):
        v = q[k + "_adapted"]
        diff = v["vs"][k]
        return [
            modes[k],
            n(q[k]["brier"], 5),
            n(v["brier"], 5),
            f"{diff['improved']}/18",
        ]

    def diff(k):
        return interval(q[k + "_adapted"]["vs"][k])

    personal = table(
        p("이후 1,861개 구간의 Brier 점수", "Brier score in 1,861 subsequent windows"),
        [
            p("모형", "Model"),
            p("고정", "Fixed"),
            p("보정", "Updated"),
            p("개선", "Helped"),
        ],
        [result(k) for k in ("now_back", "now_pair", "now_network")],
    )
    return f"""
    {section("calibration", 3, p("보정과 한계", "Calibration and limits"), p("확률 34%인 구간에서 실제로는 얼마나 자주 바뀌었을까?", "How often did a change occur when the model gave it 34%?"))}
    <p>{p("참여자별 전체 가중치를 같게 두면 일상 자료에서 전환이 있는 구간 비율은", "With equal total weight per participant, the proportion of positive daily windows was")} <b>{pct(ext["observed"])}</b>. {p("같은 가중치로 계산한 신경망의 평균 확률은", "The corresponding mean neural prediction was")} <b>{pct(a["predicted"])}</b>.</p>
    <figure class="calgraph"><figcaption>{title}</figcaption>
    <div class="rangeitem"><b>{p("확률대", "Bin")}</b><span>0 → 100%</span><em>{p("예측", "Model")}</em><strong>{p("관찰", "Video")}</strong></div>
    {ranges}</figure>
    <p class="hint">{p("낮은 확률부터 각 구간의 수", "Window counts from low to high")} · {", ".join(str(v["n"]) for v in a["calibration"])}.
    {p("각 구간의 왼쪽 경계를 포함하며, 참여자별 가중치를 유지했습니다. 한 사람이 여러 구간을 제공할 수 있습니다.", "Lower edges are inclusive. Within each bin we retained participant weights. A person can contribute many observations.")}</p>
    <h3>{p("개인의 첫 10분을 알면 달라질까?", "Can the first ten minutes help?")}</h3>
    <p>{p("첫 10분 안에 완전히 포함된 신호와 정답만 사용해 각 개인의 절편 한 개를 조정했습니다. 10분 경계에 걸친 구간을 버리고, 이후에 시작한 구간에서 원래 모형과 비교했습니다. 이 실험에는 실제로 얻기 어려운 영상 판정이 필요합니다.", "Using signals and labels strictly within each person’s first ten minutes, we adjusted one intercept. We discarded blocks crossing the boundary and compared both fits on later blocks. This supervised test requires video labels rarely available in routine use.")}</p>
    {personal}
    <p class="hint">{p("보정 − 고정 · 차이와 95% 구간", "Updated minus fixed · difference and 95% interval")}</p>
    <ul class="conditions">{"".join(f"<li>{modes[k]} &nbsp; {diff(k)}</li>" for k in ("now_back", "now_pair", "now_network"))}</ul>
    <p class="caution">{p("신경망의 평균 오차가 줄어도 개선된 사람은 18명 중 7명이었습니다. 세 구간이 모두 0을 포함합니다. 개인별 자동 보정을 기본값으로 채택할 근거는 부족합니다.", "The neural detector’s mean error fell, yet only 7 of 18 participants improved. All three intervals include zero. The data provide little support for automatic personal adaptation as a default.")}</p></section>"""


def methods(o, m):
    refs = [
        (
            "https://doi.org/10.6084/m9.figshare.7473191.v4",
            p(
                "Ingraham, Ferris & Remy · 운동 기록 4판 · CC0",
                "Ingraham, Ferris & Remy · Exercise data v4 · CC0",
            ),
        ),
        (
            "https://doi.org/10.24432/C5NC90",
            "Logacjov, Kongsvold, Bach, Bårdstu &amp; Mork · HARTH · UCI · CC BY 4.0",
        ),
        (
            "https://doi.org/10.24432/C5CW3D",
            "Logacjov &amp; Ustad · HAR70+ · UCI · CC BY 4.0",
        ),
        (
            "https://doi.org/10.3390/s23052368",
            p(
                "Ustad 등 · 고령층의 활동 인식 연구",
                "Ustad et al. · Activity recognition in older adults",
            ),
        ),
        (
            "./rolling-effort.html",
            p(
                "앞선 검출기의 시간 기준과 오경보",
                "Previous detector, eligibility and false alerts",
            ),
        ),
        (BASE + "/commit/" + o["plan"], p("운동 분석 계획", "Exercise analysis plan")),
        (BASE + "/commit/" + m["plan"], p("일상 분석 계획", "Daily analysis plan")),
        (
            BASE + "/commit/0ed5746c",
            p(
                "외부 평가 전 고정한 두 일상 모형",
                "Daily models frozen before external evaluation",
            ),
        ),
        (
            BASE + "/blob/main/tools/evidence/EFFORT_ONSET.md",
            p(
                "운동 모델 재현 절차와 추가 결과",
                "Exercise reproduction and additional scores",
            ),
        ),
        (
            BASE + "/blob/main/tools/evidence/EVERYDAY.md",
            p(
                "일상 전환의 하위 집단과 보정 결과",
                "Daily subgroup and calibration results",
            ),
        ),
        (
            BASE + "/blob/main/tools/evidence/DAILY_MOTION_REPRODUCE.md",
            p(
                "두 공개 자료 재현 절차와 수치 검증",
                "Wearable reproducibility and numerical checks",
            ),
        ),
    ]
    items = "".join(f'<li><a href="{url}">{text}</a></li>' for url, text in refs)
    return f"""
    {section("methods", 4, p("방법과 자료", "Methods and data"), p("무엇을 고정하고 무엇을 다시 학습했나", "Which parts of the models were refitted?"))}
    <h3>{p("입력에서 판정까지", "From measurements to decisions")}</h3>
    <p>{p("운동 기록에서는 5초마다 근전도 포락선의 평균과 축별 평균을 뺀 가속도 크기의 RMS를 구했습니다. 일상에서는 허리 뒤와 허벅지 가속도를 사용했습니다. 앞선 6구간을 기준으로 한 크기의 로그 비율, 인접 구간과 3구간 평균의 차이, 변화가 가장 큰 시점의 상대 크기를 이용했습니다. 일상에서 두 센서를 쓸 때 축별 평균의 변화도 넣었습니다.", "In each five-second exercise bin we summarized EMG envelopes by their means and acceleration by the RMS length after axis centering. Daily recordings supplied lower-back and thigh accelerations. Features used log ratios to the first six bins, adjacent and three-bin contrasts, and relative peak magnitudes. The two-site daily model added changes in axis means.")}</p>
    <p>{p("학습자별 전체 가중치를 같게 두고 학습 자료에서만 표준화했습니다. 훈련 표본의 사건 비율을 유지했습니다. 로지스틱 회귀는 기울기 제곱합의 8배를 손실 합에 더합니다. 별도 신경망은 은닉 유닛 12개, tanh 활성화, Adam 120회로 학습한 세 모형의 확률을 평균합니다. 즉시와 지연은 각각 학습했습니다.", "Training standardized features on training participants only, gave each person equal total weight and retained natural prevalence. Logistic regression added eight times the sum of squared slopes to summed loss. A separate neural ensemble averaged three models with 12 tanh units and 120 full-batch Adam steps. Each deadline had its own fits.")}</p>
    <h3>{p("오차와 불확실성", "Error and uncertainty")}</h3>
    <p>{p("Brier 점수는 예측 확률과 0 또는 1로 표시한 사건의 제곱오차 평균입니다. 개인별 평균을 다시 평균했습니다. 차이의 95% 구간은 가중치를 고정하고 참여자를 짝지어 10,000회 복원 추출한 백분위 구간입니다. 같은 사람 안에서 겹치는 기록을 독립 표본으로 세지 않았습니다. 구간에는 재학습의 불확실성이 빠져 있습니다.", "Brier score averages squared differences between probabilities and binary outcomes, first within each person, then across people. The 95% percentile intervals resample paired participants 10,000 times with models held fixed. Overlapping histories within people do not count as independent participants. The intervals omit refitting uncertainty.")}</p>
    <p class="side">{p("HAR70+에서 신호가 연속된 273개 구간 중 140개는 60초보다 짧아 제외됐습니다. 다른 센서와 연령에서 재검증하고, 드문 활동의 누락과 시간당 오경보를 함께 보고해야 합니다. 이 연구는 낙상이나 질병을 판정하지 않습니다.", "Of 273 uninterrupted runs in HAR70+, 140 were shorter than the required minute. Further tests should vary device and age and report both rare-activity misses and hourly false alarms. The target here is an activity label, with no validation for falls or disease.")}</p>
    <h3>{p("출처와 재현", "Sources and reproduction")}</h3>
    <ol class="refs">{items}</ol>
    <p class="hint">{p("모든 특징, 모델과 비교 결과는 이 프로젝트의 재분석입니다.", "Features, fits and comparisons are derived for this project.")}</p></section>"""


def verified(file):
    d = e.get(file + "_results")
    if sha256((e.HERE / (file + "_fit.json")).read_bytes()).hexdigest() != d["digest"]:
        raise ValueError("Model/results mismatch")
    return d


def render():
    o, m = verified("effort_onset"), verified("everyday")
    if o["base"]["people"] != 10 or m["external"]["base"]["people"] != 18:
        raise ValueError("Wrong participant set")
    return f"""<!doctype html>
<html lang="ko">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>운동과 일상 활동의 변화 감지 · Detecting activity changes · Human World Model</title>
<style>{e.CSS}{e.STYLE}{STYLE}</style></head>
<body><input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>{lead(o, m)}{exercise(o)}{transfer(m)}{calibration(m)}{methods(o, m)}</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/daily/change">Human World Model · 3D ↗</a></footer>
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
        raise SystemExit("Stale activity change report")
    print("Verified", len(output.encode()), "bytes")
