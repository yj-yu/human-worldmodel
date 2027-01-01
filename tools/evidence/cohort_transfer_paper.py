"""Render a two-language study of transferred variability and plasma timing."""

from __future__ import annotations

import argparse
import base64

from tools.evidence import cohort_paper as old
from tools.evidence import cohort_transfer_tables as tables

p, n, table, links = old.p, old.n, old.table, old.links
part, title, sig = old.part, old.title, old.fmt
PAGE = old.PAGE.with_name("trial-transfer.html")
ROOT, SITE, BASE = old.ROOT, old.SITE, old.BASE
KOTITLE = "하루 약물 노출량이 맞아도 두 번째 정점은 틀릴 수 있다"
ENTITLE = "A small error in daily exposure can hide a large error in the second peak"
CN = p("중국", "China")
IT = p("이탈리아", "Italy")
JP = p("일본", "Japan")
UNITS = p("%p", "pp")
OBS = p("관측", "Observed")
REPORT = p("보고값", "Reported")
MODEL = p("모형", "Model")
DRUG = p("엠파글리플로진", "Empagliflozin")
M, C, W = "simulated", "adjusted", "wide"
WAVES = {
    "periodic": p("같은 흡수", "Identical inputs"),
    "delay": p("두 번째 지연", "Delay"),
    "delay_extent": p("지연과 유입량 감소", "Delay + less input"),
    "twice": p("2구획 기준식", "Two compartments"),
}
NAMES = {
    "age": {
        "younger": p("60세 미만", "Under 60"),
        "older": p("60세 이상", "60 or older"),
    },
    "baseline": {"lower": "HbA1c &lt;8.5%", "higher": "HbA1c ≥8.5%"},
    "bmi": {
        "normal": "BMI &lt;24",
        "overweight": "24 ≤ BMI &lt;28",
        "obesity": "BMI ≥28",
    },
}


def refs():
    return [
        ("/trial/peaks", "채혈 곡선", "Two peaks"),
        ("/trial/transfer", "연구 대조", "Study comparison"),
        ("/trial/replay", "가상 인물 편집", "Edit a profile"),
        ("/trial/population", "모집군 바꾸기", "Recruit a cohort"),
    ]


def download(kind, ko, en):
    payload = base64.b64encode(tables.render(kind).encode("utf-8")).decode("ascii")
    return f'<a class="download" download="hwm-transfer-{kind}.csv" href="data:text/csv;charset=utf-8;base64,{payload}">{p(ko, en)} ↓ CSV</a>'


def rate(v):
    return n(v, 2) + "%"


def frame(d):
    q = d["split_score"]
    return q, q["scores"], q["comparison"]


STYLE = (
    old.STYLE.replace("   /   73 ", "   /   78 ")
    + """
main{font-variant-numeric:tabular-nums}
h1,h2{text-wrap:balance}
h1{max-width:18em;font-size:clamp(1.7rem,4.2vw,2.95rem)}
.summary{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.summary div{display:block}
.summary b{font-size:clamp(1.2rem,3.2vw,1.77rem);display:block;letter-spacing:-.032em}
.download{display:inline-flex;gap:9px;align-items:center;border-radius:9px;padding:7px 12px;font-size:.93em;border:1px solid #749892}
.download:hover{background:#e5f4ef}
.measure{display:block;width:100%;height:auto;max-width:850px;margin:14px auto 0}
.measure text{font:500 16px system-ui,sans-serif;fill:#475967}
.leg{display:flex;gap:5px 20px;flex-wrap:wrap;align-items:center;margin:8px 0;font-size:.88em}
.leg b{display:inline-flex;align-items:center;gap:6px;font-weight:520}
.leg i{display:inline-block;width:20px;height:3px;border-radius:2px;background:#0d756d}
.leg b:first-child i{background:#ad4817;width:9px;height:9px;border-radius:100%}
.leg b:last-child i{height:0;background:none;border-top:2px dashed #49679a}
.graph-ticks,.gaprow{display:grid;grid-template-columns:7em minmax(0,1fr) 7em;align-items:center;gap:14px;font-size:.91em;margin-top:7px}
.track{position:relative;height:24px;background:linear-gradient(transparent 47%,#bfcaca 47% 54%,transparent 54%)}
.track i,.track em,.track span{display:block;position:absolute;top:50%;transform:translate(-50%,-50%)}
.track i{height:7px;background:#74b7ad;border-radius:5px}
.track em{background:#0b655e;width:12px;height:12px;transform:translate(-50%,-50%) rotate(45deg)}
.track span{background:#b04c19;border-radius:50%;width:13px;height:13px}
.graph-ticks>div,.gaprow>div:last-child{display:flex;justify-content:space-between;text-align:right;gap:6px}
.graph-ticks{line-height:1.2;font-size:.91em;color:#526463}
.graph-ticks span{flex:1;text-align:center}
.graph-ticks span:first-child{text-align:left}
.graph-ticks span:last-child{text-align:right}
.pair-axis .track:before{content:"";position:absolute;left:50%;width:1px;height:100%;background:#31586b}
.gaprow strong{font-weight:580}
#sources .refs{margin:10px 0;padding-left:1.3em}
#sources li{margin-bottom:6px}
#sources a{overflow-wrap:anywhere}
#rates td:last-child,#timing td:nth-child(3){font-weight:600;color:var(--teal)}
table{line-height:1.4}th,td{padding:8px 5px}
@media(max-width:680px){
 figure{padding:10px}
 .measure text{font-size:23px}
 .leg{gap:4px 10px;font-size:.82em}
 .graph-ticks,.gaprow{grid-template-columns:minmax(0,1fr) 7em;gap:3px;margin:9px 0;font-size:.9em}
 .graph-ticks>div:first-of-type,.track{grid-column:1/-1;grid-row:2}
 .graph-ticks>div:first-of-type{margin-top:7px}
 .gaprow{border-top:1px solid #d4dede;padding-top:6px}
 table{font-size:clamp(10.8px,2.93vw,14px);line-height:1.3}
 th,td{padding:7px 2px;word-break:normal}
 .summary{grid-template-columns:1fr}
 .eq{font-size:1em;overflow-wrap:anywhere}
}
@media(max-width:364px){
 .leg{gap:5px}
 th,td{padding-inline:1px}
}
@media print{
 :root{font-size:11.7pt;line-height:1.54}
 h1{font-size:25pt}
 .hint{font-size:.94em}
 .part{padding-top:14px}
 p{margin-block:12px}
 th,td{padding:6px 5px}
 table{font-size:10pt}
 .download{display:none}
 .gaprow,.graph-ticks{margin-top:7px}
 .measure{max-height:217px;margin:6px auto}
 #sources li{margin-bottom:7px}
}
"""
)


def error_track(items):
    rows = []
    for label, value in items:
        if abs(value) > 40:
            raise ValueError("Check area plot limits")
        width = 100 * abs(value) / 80
        color = "#0b655e" if value < 0 else "#b04c19"
        rows.append(
            f'<div class="gaprow pair-axis"><strong>{label}</strong><div aria-hidden="true" class="track"><i style="background:{color};left:{50 + value / 1.6:.4f}%;width:{width:.4f}%"></i></div><b>{sig(value, 2)}</b></div>'
        )
    return "".join(rows)


def summary(a, b):
    def cell(v):
        return f"<div><small>{v[0]}</small><b>{v[1]}</b><small>{v[2]}</small></div>"

    return f'<div class="summary">{cell(a)}{cell(b)}</div>'


def plasma_plot(d):
    data = list(tables.samples(d))
    x = lambda t: 44 + 698 * t / 24
    y = lambda z: 203 - 2 * z

    def curve(k, color, dash):
        points = " ".join(f"{x(r['hours']):.2f},{y(r[k + '_ng_ml']):.2f}" for r in data)
        return f'<polyline points="{points}" stroke="{color}" stroke-width="3.5" fill="none" stroke-linejoin="round" stroke-dasharray="{dash}"/>'

    dots = "".join(
        f'<circle r="5.2" stroke="white" stroke-width="1.6" fill="#ad4817" cx="{x(r["hours"]):.2f}" cy="{y(r["mean_ng_ml"]):.2f}"/>'
        for r in data
    )
    ruled = "".join(
        f'<path d="M44 {y(v)}H742" stroke="#c1d1d2"/><text text-anchor="end" x="34" y="{y(v) + 5}">{v}</text>'
        for v in [0, 30, 60, 90]
    )
    clock = "".join(
        f'<text text-anchor="middle" x="{x(h)}" y="232">{h}h</text>'
        for h in [0, 4, 8, 12, 16, 20, 24]
    )
    return f"""<figure>
      {title(1, "5일째 혈장 농도와 같은 시각의 예측값 (ng/mL)", "Day 5 plasma concentrations at the sampling times (ng/mL)")}
      <div class="leg"><b><i></i>{OBS}</b><b><i></i>{WAVES["delay"]}</b><b><i></i>{WAVES["periodic"]}</b></div>
      <svg aria-hidden="true" class="measure" viewBox="0 0 780 242" xmlns="http://www.w3.org/2000/svg">
      <rect x="393" y="22" width="349" height="181" fill="#e7efea"/>
      {ruled}{clock}<path d="M393 18V203" stroke="#7f817b" stroke-width="1.5" stroke-dasharray="4 5"/>
      {curve("periodic", "#49679a", "8 6")}{curve("delay", "#0d756d", "none")}{dots}
      </svg><div class="capline">{p("건강한 성인 16명에게서 얻은 시점별 평균 22개. 0시간과 12시간에 5 mg씩 투여했다. 음영은 두 번째 투여 이후다.", "22 means in 16 healthy adults. Each received 5 mg at hours 0 and 12. Shading marks the second interval.")}</div></figure>"""


def lead(d):
    s, z, r = frame(d)
    o = s["observed"]
    area_error = 100 * (z["periodic"]["profile"]["area"] / o["area"] - 1)
    late = [n(z[k]["evening"]["mae"]) for k in ("periodic", "delay")]
    return f"""
<header><div class="kicker">HUMAN WORLD MODEL &nbsp; / &nbsp; 78 &nbsp; · &nbsp; {DRUG}</div>
<h1>{p(KOTITLE, ENTITLE)}</h1>
<div class="byline">{p("가상 환자 연구 · 혈장 농도와 혈당 조절 · 동료 평가 전 초안", "Virtual patients · Plasma timing and glucose control · Research draft before peer review")}</div></header>
<p>{p(f"엠파글리플로진을 하루에 두 번 복용한 교차시험에서 가장 높은 혈장 평균은 첫 구간 {n(o['first']['peak'])}, 두 번째 구간 {n(o['second']['peak'])} ng/mL였다. 두 번 다 같은 흡수를 가정하자 두 정점의 높이가 같아졌다. 그래도 하루 동안의 곡선 아래 면적(AUC)은 {n(abs(area_error))}%만큼만 빗나갔다.", f"In a twice-daily empagliflozin crossover, the highest mean plasma concentrations were {n(o['first']['peak'])} and {n(o['second']['peak'])} ng/mL in the first and second intervals. Assuming identical absorption gave equal peaks. Yet it missed the 24-hour area under the curve (AUC) by only {n(abs(area_error))}%.")}</p>
{plasma_plot(d)}
{summary((p("12시간 이후 평균 절대 오차", "Mean absolute error after 12 h"), f"{late[0]} → {late[1]}", p("ng/mL · 두 번째 입력만 늦춘 결과", "ng/mL · Delaying the second input")), (p("채혈 시점 10개 중 개선", "Late samples with smaller errors"), str(r["better"]) + " / 10", p("16시간에는 오차가 더 커졌다.", "The error grew at hour 16.")))}
<p>{p("같은 문제가 혈당에서도 생길까? 다른 연구 두 건에서 가상 환자 간 변동을 더 넓게 잡았다. 두 연구 모두 목표에 도달한 비율이 올라갔다. 오차가 줄어든 곳은 한 곳뿐이었다.", "We asked a related question about glucose. Allowing more unexplained variation in two other cohorts raised both target-rate predictions. It reduced the error in just one.")}</p>
<p class="caution">{p("서로 다른 연구의 집단 평균과 비율을 대조했다. 혈장 정점의 차이로 장기 혈당을 설명하거나 개인의 복용 방법을 정할 수 없다.", "These checks concern group summaries from separate studies. They cannot link peak timing to long-term glucose control or guide an individual’s treatment.")}</p>
{links(refs())}"""


def timing(d):
    s, z, r = frame(d)
    fit = d["split_lock"]["fit"]
    o = s["observed"]

    def record(k):
        a = z[k]
        return [
            WAVES[k],
            n(a["first"]["mae"]),
            n(a["evening"]["mae"]),
            n(a["all"]["mae"]),
            n(a["profile"]["area"]),
        ]

    h = title(
        2,
        "구간별 면적의 오차가 서로 상쇄된다 (ng·h/mL)",
        "Opposing area errors cancel (ng·h/mL)",
    )
    records = [record(k) for k in WAVES]
    rows = table(
        p(
            "평균 절대 오차(ng/mL)와 곡선 아래 면적(ng·h/mL)",
            "Mean absolute error in ng/mL and area in ng·h/mL",
        ),
        [MODEL, "0–12 h", "&gt;12 h", p("전체", "All"), "AUC"],
        records,
    )
    a = z["periodic"]["profile"]
    return f"""{part(1, "timing", "혈중 이동", "Plasma timing", "하루 합계가 놓친 두 오차", "Two errors hidden by a daily total")}
<p>{p("Macha 등의 교차시험에서 같은 사람들이 하루 한 번 10 mg을 복용한 날의 평균 곡선을 반으로 줄였다. 12시간을 옮긴 복사본을 더하면 같은 입력이 반복되는 기준선이 된다. 하루 주기로 반복한다고 가정했다.", "We halved the mean curve from the once-daily 10 mg period in the Macha crossover. Adding a copy shifted by 12 hours gave the equal-input reference. The template repeats every 24 hours and comes from the same people.")}</p>
<figure>{h}
{error_track([(p("전반", "Early"), a["early_area"] - o["early_area"]), (p("후반", "Late"), a["late_area"] - o["late_area"]), (p("합계", "Total"), a["area"] - o["area"])])}
<div class="capline">{p(f"같은 흡수 가정에서 예측 − 관측. 22개 시점에 맞춰 사다리꼴로 적분한 관측 면적은 {n(o['area'])}였다.", f"Predicted minus observed under identical inputs. Trapezoids across the 22 observations give a reference area of {n(o['area'])}.")}</div></figure>
<p>{p(f"다른 식이 연구에서 추정한 시간당 흡수 속도 {n(fit['fast'], 3)}와 {n(fit['slow'], 3)}을 이용해 두 번째 유입만 늦췄다. 또 다른 가정은 그 유입량까지 {n(100 * fit['extent'], 1)}%로 낮췄다. 2구획 기준식에는 중앙 연령 38세, BMI 23.3과 남성 7명·여성 9명의 구성비를 썼다.", f"Absorption rates of {n(fit['fast'], 3)} and {n(fit['slow'], 3)} per hour from another food study supplied a delay for the second input. A second scenario also reduced that input to {n(100 * fit['extent'], 1)}%. A separate two-compartment reference used median age 38, BMI 23.3 and the study ratio of 7 men to 9 women.")}</p>
<div class="eq">Q₂(t) = [Q(t) + Q((t + 12) mod 24)] / 2</div>
<p class="hint">{p("Q는 1일 1회 평균이다. 지연 가정에서는 뒤의 Q만 바꾼다. 비율 b/a는 원래 곡선으로, 나머지는 속도 b인 지수분포로 시간을 더 늦춘 뒤 합친다. a와 b는 각각 위의 빠른 속도와 느린 속도다.", "Q is the once-daily mean. For delay, only the shifted term changes. Its fraction b/a passes through unchanged and the rest receives an extra exponential delay at rate b. Here a and b are the fast and slow rates above.")}</p>
{rows}
<p>{p(f"지연만 가정하면 12시간 이후 오차가 {n(r['reduction_pct'], 1)}% 줄었다. 지연과 유입량 감소를 모두 적용하면 후기 오차가 더 작아지지만 하루 면적이 {n(100 * (1 - z['delay_extent']['profile']['area'] / o['area']))}% 부족했다. 실제로 식사 때문에 지연이 생겼는지는 알 수 없다.", f"Delay alone cut late error by {n(r['reduction_pct'], 1)}%. Adding reduced input further improved the late score but underestimated daily area by {n(100 * (1 - z['delay_extent']['profile']['area'] / o['area']))}%. The crossover data do not establish a food effect.")}</p>
<p class="hint">{p("두 번째 시간대의 농도와 첫 번째 시간대의 농도는 같은 사람들의 평균이다. 채혈 간격에 따른 가중치는 면적에만 적용했다. 12시간의 관측은 두 면적을 나누며 절대 오차에 한 번만 들어간다.", "Both intervals summarize the same volunteers. Only AUC uses time weights. Hour 12 separates the integrals and enters the error score once.")}</p>
{download("samples", "공통 시계의 22개 평균과 모의 곡선", "22 means and replayed curves")}
</section>"""


def ceiling(d):
    s, _, r = frame(d)
    e = s["post_hoc_constraint"]
    rows = []
    samples = list(tables.samples(d))
    for a in (1, 2, 3, 4):
        start, end = [
            next(row for row in samples if row["hours"] == h) for h in (a, a + 12)
        ]
        rows.append(
            [
                f"{a} h / {a + 12} h",
                n(start["mean_ng_ml"]),
                n(end["mean_ng_ml"]),
                sig(start["mean_ng_ml"] - end["mean_ng_ml"], 2),
                n(end["delay_ng_ml"]),
            ]
        )
    display = table(
        p(
            "같은 경과 시간의 평균 농도 (ng/mL)",
            "Means at matched times since input (ng/mL)",
        ),
        [
            p("시각", "Hours"),
            p("첫째", "Early"),
            p("둘째", "Late"),
            p("첫째 − 둘째", "Early − late"),
            p("지연 예측*", "Delay*"),
        ],
        rows,
    )
    return f"""{part(2, "bound", "채점 후 분석", "Post hoc analysis", "가상 인물의 구성만 바꿔도 해결될까?", "Could a different mix of people rescue the model?")}
<p>{p("처음 체내 약물이 없고, 같은 양을 12시간 간격으로 투여하며, 한 번의 투여가 만드는 혈장 곡선 h가 매번 같고 음수가 될 수 없다고 하자. 개인마다 h는 달라도 된다. 5일째 아침에는 첫날부터 아홉 번, 저녁에는 열 번의 기여를 더한다.", "Assume a drug-free start, equal inputs every 12 hours, linear addition and a nonnegative unit response h that stays fixed within each person. The shape can differ between people. By day five there are nine contributions in the morning and ten in the evening.")}</p>
<div class="eq">C(12 + u) − C(u) = 5 h(u + 108) ≥ 0<span>0 ≤ u &lt; 12 h</span></div>
<p>{p(f"경과 시간이 같으면 저녁이 아침보다 낮을 수 없다. 같은 사람에게 같은 가중치를 주면 평균에서도 성립한다. 관측된 짝 {len(e['pairs'])}개 중 {e['violations']}개가 이를 어겼다.", f"At a fixed time after input, evening cannot fall below morning. The same ordering holds for any fixed weights on the same people. The measured means violated it in {e['violations']} of {len(e['pairs'])} pairs.")}</p>
{display}
<p class="hint">* {p("두 번째 투여 후의 모의 농도다. 16시간에는 지연을 가정하지 않은 값 44.19가 더 가까웠다.", "Predictions for the late samples. At hour 16 the unmodified reference of 44.19 was closer.")}</p>
<p>{p(f"1시간과 13시간의 차이가 {n(e['largest_gap'])}이면 두 점 중 한 곳의 절대 오차는 적어도 {n(e['min_max_error'])}다. 짝마다 양수인 차이만 합해 전체 시점 수 22로 나누면 전 구간 평균 절대 오차의 하한은 {n(e['finite_floor'])} ng/mL다. 정확히 같은 두 구간이 반복된다면 하한은 {n(e['periodic_floor'])}가 된다.", f"A gap of {n(e['largest_gap'])} between hours 1 and 13 forces at least one absolute error of {n(e['min_max_error'])}. Summing the positive gaps over disjoint pairs and dividing by 22 gives an all-day MAE floor of {n(e['finite_floor'])} ng/mL. Exact periodic equality raises it to {n(e['periodic_floor'])}.")}</p>
<p class="hint">{p("위 부등식에서는 5 mg을 한 단위 입력에 곱한다. 5일째 저녁에 추가로 남는 항은 108시간 전 첫 투여분이다. 주기 상태에서는 0·12·24시간 세 값이 같아야 하므로 세 관측의 범위를 한 번만 더해 같은 시점의 중복을 피했다.", "The factor 5 is the amount in mg. The extra contribution in the evening sum has aged 108 hours at that input. Under periodic equality, hours 0, 12 and 24 share one prediction. Their range counts once, avoiding double counting.")}</p>
<p class="caution">{p(f"시각과 참여자가 고정되고 공개 곡선이 정확하다는 조건이 붙는다. 후기 관측 하나를 차례로 빼도 지연 모형의 오차 감소 폭은 {n(-r['omit_one_max'])}~{n(-r['omit_one_min'])} ng/mL였다. 반복 측정을 독립 시험으로 세지 않았다.", f"The bound assumes aligned clocks, common membership and exact digitized means. Omitting each late sample in turn leaves a {n(-r['omit_one_max'])}–{n(-r['omit_one_min'])} ng/mL advantage for delay. Repeated samples are dependent.")}</p>
</section>"""


def profiles(d):
    q = d["transfer_lock"]
    keys = {
        "fdc": CN + " · " + p("복합제", "Combination"),
        "italy": IT,
        "early": "EARLY",
        "jp10": JP + " · 10 mg",
        "jp25": JP + " · 25 mg",
    }
    rows = []
    for key, name in keys.items():
        v = q["arms"][key]
        b = v["balance"]
        rows.append(
            [
                name,
                f"{v['n']:,}",
                v["week"],
                rate(b["means"]["a1c"]),
                rate(100 * b["in_range"]),
            ]
        )
    grid = table(
        p("연구별 가상군의 초기 조건", "Starting conditions in reconstructed arms"),
        [
            p("연구", "Study"),
            p("원 연구 n", "Arm n"),
            p("주", "Week"),
            "HbA1c",
            p("범위 안", "In range"),
        ],
        rows,
    )
    return f"""{part(3, "profiles", "혈당 모형", "Glycemic model", "같은 공식에 서로 다른 사람을 넣었다", "One equation, different starting profiles")}
<p>{p(f"장기 혈당 모형은 하루 노출량을 쓴다. 따라서 하루 총량이 같으면 정점의 시각을 바꿔도 혈당 예측은 같다. 이 부분에서는 별도 환자군에서 당화혈색소(HbA1c)가 기준 아래인 비율을 시험했다. 각 군에 대해 {q['n']:,}명의 가상 후보를 만들었다.", f"The long-term glucose model uses daily exposure. Moving a peak at the same daily amount leaves this forecast unchanged. In separate patient cohorts we tested the fraction below a glycated hemoglobin (HbA1c) cutoff. We generated {q['n']:,} candidates per study arm.")}</p>
{grid}
<p class="hint">{p("n은 원 연구의 군 크기다. 가상군의 가중 평균 HbA1c와 학습 자료의 변수별 허용 범위 안에 든 가중 비율을 제시했다. 중국과 이탈리아의 6개월과 9개월은 각각 26주와 39주로 근사했다.", "n is the original arm size. Other columns give the weighted synthetic mean HbA1c and share inside the variable limits used for calibration. Six and nine months map to 26 and 39 weeks.")}</p>
<p>{p("미국 NHANES의 연령과 기록된 성별에 따른 체격·검사값 순위를 이용했다. 연구별 평균, 산포, 구간 비율, 사분위수 등 알려진 초기값에 맞게 값을 바꾸고 가중치를 조정했다. 국가를 미국 인종 범주에 대응시키지 않았다. 국가와 인종 표시는 약물식에 들어가지 않는다.", "We drew correlated body measurements and laboratory ranks conditional on age and recorded sex in pooled US NHANES data. We transformed ranks and balanced weights to match available baseline moments, bands and quartiles. Country was never mapped to a US survey group. Neither label enters drug equations.")}</p>
<div class="eq">P(Y &lt; c) = Σᵢ Σⱼ wᵢ pⱼ Φ((c − μᵢⱼ) / σᵢⱼ)</div>
<p>{p("인물 i의 가중치와 투약 이력 j의 가정 비율을 곱했다. 각자 예측한 평균 μ와 표준편차 σ로 정규 누적분포 Φ를 먼저 계산한 뒤 합쳤다. 기존 SGLT2 억제제 사용자는 신규 계열 효과를 0으로 두되 약물 노출은 유지했다.", "Weights combine each profile i with assumed history j. We evaluated the normal CDF Φ at each predicted mean μ and SD σ before averaging. Previous SGLT2 inhibitor users retain exposure but have zero new class increment.")}</p>
<p class="hint">{p("공복혈당과 신장 여과율이 같은 두 사람도 연령, 기록된 성별과 체격에 따라 노출량이 달라진다. 공개된 주변 통계를 맞췄어도 이 특성들의 결합 관계는 하나로 정해지지 않는다.", "With the same fasting glucose and filtration, exposure can still differ by age, recorded sex and body size. Published marginal summaries leave multiple possible joint distributions.")}</p>
<p class="caution">{p("복합제에서 메트포르민을 처음 쓰는 경우에만 별도 시험의 24주 차이 −0.63%p를 더했다. 복용 일정까지 달랐던 두 군의 차이다. 병용 효과나 개별 복약 이력을 식별할 수 없다.", "New metformin users on the combination get a −0.63 pp contribution at week 24 from another trial. Its arms also differed in schedule. Individual adherence and the interaction remain unknown.")}</p>
{links([refs()[2], refs()[3]])}
</section>"""


def rates(d):
    data = d["transfer_score"]
    left, right = (data["primary"][k] for k in ("fdc", "italy"))
    rows = []
    for k, tag in list(tables.IDS.items())[:5]:
        rows.append(
            [
                tag,
                rate(left["forecast"][k]),
                rate(right["forecast"][k]),
                n(data["mean_absolute_pp"][k]),
            ]
        )
    comp = table(
        p(
            "보고값과 다섯 예측. 두 연구에 같은 비중을 주었다.",
            "Published estimates and five forecasts. Equal weight per study.",
        ),
        [MODEL, CN + " &lt;7%", IT + " &lt;6.5%", "MAE · " + UNITS],
        [[REPORT, rate(left["reported"]), rate(right["reported"]), "—"], *rows],
    )
    dc, di = [v["pairs"]["wide__adjusted"]["difference"] for v in (left, right)]
    return f"""{part(4, "rates", "외부 비교", "External comparison", "개인차를 크게 잡으면 예측이 좋아질까?", "Does wider variation improve the forecast?")}
<p>{p("중국의 메트포르민 복합제 사용군과 이탈리아의 엠파글리플로진 매칭군을 주요 비교로 정했다. 두 연구 모두 논문의 도달률을 채점하기 전에 다섯 가지 예측을 고정했다. 서로 다른 연구에서의 후향적 대조다.", "Our primary comparisons used the metformin combination cohort in China and the matched empagliflozin group in Italy. We froze five forecasts before scoring their published target rates. These are retrospective comparisons in different studies.")}</p>
{comp}
<p>{p("M은 생리 모형에 잔차 표준편차 0.60%p를 가정했다. C는 SAFE-PAK 149명에서 학습한 평균 보정량을 24주까지 비례 적용한 뒤 유지했다. W는 C와 같은 평균에 표준편차 1.047%p를 썼다. R은 M의 표준편차만 1.314%p로 바꿨다. E는 W와 M을 97.77 대 2.23으로 섞었다.", "M uses a physiological model with residual SD 0.60 percentage points (pp). C adds a correction learned in 149 SAFE-PAK participants, scaling it up to week 24 and holding it fixed thereafter. W uses the C mean and SD 1.047 pp. R uses M with SD 1.314 pp. E mixes W and M in proportions 97.77 to 2.23.")}</p>
{summary((CN + " · W − C", f"{sig(dc, 2)} {UNITS}", p("절대 오차 감소", "Smaller absolute error")), (IT + " · W − C", f"{sig(di, 2)} {UNITS}", p("절대 오차 증가", "Larger absolute error")))}
<p>{p(f"평균만 보정한 C의 두 연구 평균 절대 오차가 가장 작았다. 이탈리아에서는 초기값에 표준편차 0.60%p의 오차만 더해도 {rate(right['benchmarks']['forecast']['noise_only'])}였다. 변화가 없다는 이 단순한 가정도 W보다 정확했다.", f"C had the smallest mean absolute error (MAE) across the two rates. In Italy, applying only 0.60 pp of noise to baseline gave {rate(right['benchmarks']['forecast']['noise_only'])}. Even this no-change benchmark beat W.")}</p>
<p>{p("평균이 기준 위에 있으면 산포를 넓힐수록 기준 아래 면적이 증가하고 평균이 기준 아래라면 반대로 움직인다.", "With the mean above the cutoff, greater spread puts more area below it. For a mean below the cutoff, the direction reverses. The cohort result combines these opposing changes.")}</p>
<p class="hint">{p("두 연구는 추적 기간과 목표 기준이 다르다. 이 평균으로 새 연구의 오차를 추정할 수 없다. 학습한 산포에는 개인차, 검사 오차와 모형의 누락이 섞여 있다.", "Visit times and cutoffs differ. This average cannot estimate error in a new trial. The learned spread mixes individual variation, assay noise and model omissions.")}</p>
{download("targets", "연구별 보고값과 예측 오차", "Reported endpoints and model errors")}
</section>"""


def missing(d):
    data = d["transfer_cases"]
    u = d["transfer_outcomes"]["fdc"]
    y = u["observed"]
    c = data["fdc"]["counts"]
    total = u["fas"]
    switch = c["ranking_tipping"]["wide__adjusted"]["first_integer_above"]

    def row(k, name):
        count = y["yes"] + k
        if not 0 <= k <= c["missing"]:
            raise ValueError("Check missing count")
        return [
            name,
            str(k),
            f"{count:,} / {total:,}",
            rate(100 * count / total),
            "C" if k < switch else "W",
        ]

    grid = table(
        p(
            "6개월 검사 누락에 대한 가정",
            "Possible outcomes among missing six-month visits",
        ),
        [
            p("가정", "Scenario"),
            p("추가", "Extra"),
            p("전체 중 도달", "Total meeting target"),
            p("비율", "Rate"),
            p("근접", "Closer"),
        ],
        [
            row(0, p("모두 미달", "None")),
            row(switch - 1, p("전환 직전", "Before switch")),
            row(switch, p("전환", "Switch")),
            row(c["carried_forward_inferred"], p("이월 추정", "Carry-forward*")),
            row(c["missing"], p("모두 도달", "All")),
        ],
    )
    v, z = [data[k]["translation"]["wide"] for k in ["fdc", "italy"]]
    return f"""{part(5, "missing", "추적 관측", "Follow-up", "어떤 분모로 관찰했는가?", "Which visits count?")}
<p>{p(f"중국 연구의 전체 분석군은 {total:,}명이다. 6개월 검사값이 있는 {y['n']:,}명 중 {y['yes']}명({rate(c['observed_only'])})이 HbA1c 7% 미만이었다. 직전 관측값을 이월한 분석에서는 {u['six']}%였다. 추적 검사가 빠진 {c['missing']}명의 실제 결과는 알 수 없다.", f"Of {total:,} people in the Chinese analysis population, {y['n']:,} had a six-month measurement. Of those, {y['yes']} ({rate(c['observed_only'])}) were below 7% HbA1c. The reported rate after carrying forward prior observations was {u['six']}%. The true outcomes for {c['missing']} missing visits remain unknown.")}</p>
{grid}
<p class="hint">* {p(f"분모가 같다고 가정하고 초기와 6개월 비율, 새로 도달한 {u['gain']}명과 이탈한 {u['loss']}명으로 총 {c['month6_inferred']:,}명을 역산했다. 이월로 더해진 {c['carried_forward_inferred']}명은 추론한 수다.", f"Assuming a shared denominator, the rounded rates and {u['gain']} gains and {u['loss']} losses imply {c['month6_inferred']:,} successes. The {c['carried_forward_inferred']} imputed successes are inferred.")}</p>
<p>{p("6개월에는 연구 계획을 따랐다고 분류된 810명 중 494명도 목표에 도달했다. 이 비율 60.99%는 추적 관측이 있는 집단의 비율과 비슷하지만 두 분석에서 포함한 대상이 다르다.", "The per-protocol analysis at six months counted 494 successes in 810 people. Its 60.99% is close to the measured-case rate, although membership differs.")}</p>
<h3>{p("도달률을 맞추면 변화량은 어떻게 될까?", "What if we force the target rate to match?")}</h3>
<p>{p(f"결과를 본 뒤 W의 분포 전체를 {sig(v['fit_rate_shift'])}%p 옮겨 보았다. 중국의 도달률은 맞지만 변화량 중앙값은 보고된 −1.10%p에서 멀어져 {sig(v['change_after'])}%p가 된다. 중앙값부터 맞추면 도달률은 {rate(v['rate_after'])}다.", f"After scoring, shifting every W value by {sig(v['fit_rate_shift'])} pp matched the Chinese rate but moved the median change to {sig(v['change_after'])} pp, further from the reported −1.10. Matching the median first yielded a rate of {rate(v['rate_after'])}.")}</p>
<p>{p(f"이탈리아에서 도달률을 맞추는 이동량은 {sig(z['fit_rate_shift'])}%p였다. 평균 변화량이 {sig(z['change_after'])}%p로 바뀌어 보고값 −0.4%p에서 멀어졌다. 논문 그림은 <6.5%를, 본문은 ≤6.5%를 사용한다.", f"In Italy, the corresponding shift was {sig(z['fit_rate_shift'])} pp. It left a mean change of {sig(z['change_after'])} pp against the reported −0.4. The figure uses <6.5% and the text uses ≤6.5%.")}</p>
<p class="caution">{p("이탈리아의 16.5%는 치료 방침에 따른 추정치다. 매칭한 207명이나 다른 패널에 표시된 71명을 분모로 보고 인원수를 계산할 수 없다.", "The Italian treatment-policy estimate of 16.5% has no confirmed raw denominator. Neither the 207 matched people nor the 71 in another panel establish a count.")}</p>
</section>"""


def gap_plot(gaps):
    def line(name, values):
        a = values["methods"]["reported"]
        b = values["methods"]["forecast"][W]
        if max(abs(a), abs(b)) >= 50:
            raise ValueError("Check gap limits")
        return f"""<div class="gaprow pair-axis"><strong>{name}</strong>
        <div class="track" aria-hidden="true">
        <i style="left:{50 + (a + b) / 2:.4f}%;width:{abs(a - b):.4f}%"></i>
        <span style="left:{50 + a:.4f}%"></span><em style="left:{50 + b:.4f}%"></em></div>
        <div><b class="rust">{sig(a, 2)}</b><b class="deep">{sig(b, 2)}</b></div></div>"""

    lanes = "".join(
        line(name, gaps[k])
        for name, k in [
            (p("연령", "Age"), "age"),
            ("BMI", "bmi"),
            ("HbA1c", "baseline"),
        ]
    )
    return f"""<figure>{title(3, "집단 간 도달률 차이 (%p)", "Between-group target-rate gaps (pp)")}
    <div class="graph-ticks"><b>{p("변수", "Variable")}</b><div aria-hidden="true"><span>−50</span><span>0</span><span>+50</span></div><div><b>● {REPORT}</b><b>◆ W</b></div></div>
    {lanes}
    <div class="capline">{p("각 변수에서 아래 표의 첫 집단에서 마지막 집단을 뺐다. 양수이면 첫 집단의 도달률이 더 높다.", "The first group minus the last within each variable below. A positive difference favors the first group.")}</div></figure>"""


def strata(d):
    z = d["transfer_score"]["secondary"]["fdc"]
    rows = []
    for key, v in NAMES.items():
        for group, label in v.items():
            cell = z["groups"][key][group]["methods"]
            rows.append(
                [label, rate(cell["reported"])]
                + [rate(cell["forecast"][k]) for k in [M, C, W]]
            )
    grid = table(
        p(
            "중국 연구의 6개월 HbA1c 7% 미만 비율",
            "China at six months, fraction with HbA1c below 7%",
        ),
        [p("집단", "Group"), REPORT, "M", "C", "W"],
        rows,
    )
    gap = z["gaps"]["age"]["methods"]
    return f"""{part(6, "strata", "하위집단", "Subgroups", "전체 오차는 줄고 연령차의 방향은 뒤집혔다", "Overall error fell while the age gap reversed")}
<p>{p(f"60세 미만과 60세 이상의 차이는 논문에서 {sig(gap['reported'], 2)}%p였다. C에서 {sig(gap['forecast'][C], 2)}%p였던 차이가 W에서는 {sig(gap['forecast'][W], 2)}%p가 됐다. 같은 연구에서 성별 도달률은 확인하지 못했다.", f"The paper gives a gap of {sig(gap['reported'], 2)} pp for people under 60 versus those aged 60 and older. It went from {sig(gap['forecast'][C], 2)} pp under C to {sig(gap['forecast'][W], 2)} pp under W. We found no comparable sex-specific rates in this report.")}</p>
{gap_plot(z["gaps"])}
{grid}
<p class="hint">{p("방법과 본문은 7% 미만, 그림 일부 축은 7% 초과로 적혀 있다. 본문을 따랐다. 7% 초과의 여집합에는 7%도 포함된다. BMI와 HbA1c는 초기값이다.", "We followed the methods and text specifying below 7%. Some figure axes state above 7%, whose complement includes exact ties. BMI and HbA1c are baseline values.")}</p>
<p class="caution">{p("두 초기 HbA1c 집단이 전체와 같은 분모를 쓴다고 가정하면 8.5% 미만인 사람이 최소 77.0%여야 한다. 하지만 초기의 제3사분위수 9.90%와 양립하기 어렵다. 분석 인원과 기준이 확인되기 전에는 이 차이로 모형을 학습시키지 않는다.", "If the baseline HbA1c groups span the same population as the overall result, at least 77.0% must start below 8.5%. This conflicts with a reported upper quartile of 9.90%. The denominator and cutoff need clarification before using that gap for training.")}</p>
</section>"""


def secondary(d):
    u = d["transfer_score"]
    it = u["primary"]["italy"]
    j = u["secondary"]["japan"]
    early = u["secondary"]["early"]["rates"]

    def contrast(k, x):
        return j[k][x]["forecast"]["fpg" if k == "fpg" else C]

    rows = [
        [
            REPORT,
            sig(j["a1c"]["standardized"]["reported"]),
            sig(j["fpg"]["standardized"]["reported"], 2),
        ]
    ]
    for k, name in [
        ("arm_specific", p("군별 초기값", "Arm profiles")),
        ("standardized", p("같은 인물끼리", "Identical profiles")),
    ]:
        rows.append([name, sig(contrast("a1c", k)), sig(contrast("fpg", k), 2)])
    grid = table(
        p(
            "일본 52주 변화량 차이. 25 mg 군에서 10 mg 군을 뺐다.",
            "Japan at week 52. Difference in change, 25 minus 10 mg.",
        ),
        [p("비교", "Contrast"), "HbA1c · " + UNITS, "FPG · mg/dL"],
        rows,
    )
    return f"""{part(7, "checks", "추가 대조", "Additional checks", "기준을 바꿔도 남는 실패", "Which errors survived a change of assumptions?")}
<h3>{p("이탈리아에서 오차를 줄이기 어려운 이유", "Why adjusting only familiar profiles cannot fix Italy")}</h3>
<p>{p(f"학습 범위 밖의 {rate(it['outside_pct'])}에는 모든 방법이 M을 쓴다. 이들만으로 전체 도달률에 {n(it['outside_pp'])}%p를 더해 보고값 {it['reported']}%를 넘어섰다. 범위 안에서 W가 쓰는 평균은 모두 기준 6.5%보다 높다. 산포를 확대하자 해당 인물 모두에서 경계 아래의 면적이 커졌다.", f"All models revert to M for the {rate(it['outside_pct'])} outside the training limits. These alone contributed {n(it['outside_pp'])} pp, above the reported {it['reported']}%. Inside the limits, every modeled W mean exceeded 6.5%. More spread raised every corresponding fraction below that cutoff.")}</p>
<p class="hint">{p("연구별 초기 통계를 유지하며 같은 가중치로 두 모형을 다시 비교했다. 가중치의 상대 엔트로피가 0.05 이내이면 두 연구 모두 W와 C의 우열은 유지됐다. 통계적 신뢰수준을 부여할 수 없는 분석 가정이다.", "We varied common weights while preserving each study’s baseline margins. The W versus C ranking held in both studies within a relative entropy radius of 0.05. This is an assumed neighborhood with no confidence level.")}</p>
<h3>{p("같은 가상 인물을 두 번 계산하면", "Replaying both conditions for the same people")}</h3>
{grid}
<p>{p("일본 연구에서 군별로 초기값을 맞추면 HbA1c 차이가 반대 방향으로 나온다. 같은 가상 인물끼리 비교하면 공통 보정량이 사라져 방향은 맞지만 차이는 작다. 공복혈당(FPG)에는 기본식을 썼다. 두 군은 32명과 33명이며 리라글루타이드 병용 효과는 모형에 없다.", "The arm-specific HbA1c contrast reversed direction. With identical profiles, a shared correction cancels. The sign recovers but the gap remains small. Fasting plasma glucose (FPG) uses the base equation. The arms had 32 and 33 people. The model omits liraglutide co-therapy.")}</p>
<h3>{p("진단 초기의 다른 시험", "Another trial in early diabetes")}</h3>
<p>{p(f"EARLY의 16주에 136명 중 96명이 HbA1c 7% 미만, 75명이 6.5% 미만이었다. W는 각각 {rate(early['7.0']['forecast'][W])}, {rate(early['6.5']['forecast'][W])}였다. 논문의 평균 변화량을 연구 선정 중에 본 적이 있어 참고 비교로만 제시한다.", f"At week 16 in EARLY, 96 of 136 were below 7% and 75 below 6.5%. W gave {rate(early['7.0']['forecast'][W])} and {rate(early['6.5']['forecast'][W])}. We saw a headline mean change during study selection, so this comparison is descriptive.")}</p>
<p class="caution">{p("다음 검증에는 복약·식사 시각, 채혈과 방문 누락을 함께 기록한 독립 연구가 필요하다. 현재 결과는 안전성이나 개인별 치료 이득을 예측하지 못한다.", "An independent study with medication times, meals, assays and missing visits is needed. These comparisons cannot establish safety or individual benefit.")}</p>
</section>"""


def sources(d):
    def commit(sha):
        return f'<a href="{BASE}/commit/{sha}">{sha[:8]}</a>'

    def doi(key, label):
        return f'<a href="https://doi.org/{key}">{label}</a>'

    def doc(key, label):
        return f'<a href="{ROOT}EXPOSURE_COHORT_{key}.md">{label}</a>'

    source = tables.DOI
    return f"""{part(8, "sources", "자료와 재현", "Data and replication", "무엇을 먼저 알았고 무엇을 나중에 봤나", "What was known before scoring?")}
<p>{p("혈장 연구에서는 두 정점이 다르다는 초록과 하루 한 번 복용한 곡선을 알고 있었다. 하루 두 번의 22개 시점별 평균을 보기 전에 변환식을 고정했다. 같은 교차시험에 참가한 이들의 다른 시간표를 대조했다. 오차 하한은 채점 후 분석이다.", "For plasma, we knew about unequal peaks from the abstract and had used the once-daily curve. We froze the transformation before reading 22 twice-daily means. This tested a different schedule in the same crossover. The error bound was derived after scoring.")}</p>
<p>{p("혈당에서는 논문에 실린 초기 자료와 분석 방법으로 가상군을 만들었다. 중국 복합제와 이탈리아 결과를 채점한 뒤 분모와 오차 원인을 점검했다. 독립적 전향 시험을 확보하지 못했다.", "For glycemia, published baseline tables and methods informed reconstruction. We examined missingness and sources of error after scoring the Chinese combination group and the Italian group. No prospective trial was available.")}</p>
<p class="hint">{p("혈장 농도는 공개 표의 nmol/L에 0.45091을 곱해 ng/mL로 환산했다. 원래 곡선과 두 번째 일정의 표에서 각 값이 2.98 ng/mL 미만으로 움직이고 시계가 같다면 지연 가정이 더 정확하다는 결론은 유지된다. 실제 측정 정밀도는 이 분석으로 알 수 없다.", "We multiplied nmol/L by 0.45091 to obtain ng/mL. With fixed times, changes under 2.98 ng/mL to every point of both schedules preserve the late error ranking. This sensitivity bound makes no claim about actual measurement precision.")}</p>
<h3>{p("입력 자료와 근거", "Evidence and inputs")}</h3>
<ol class="refs">
<li>{doi("10.1016/j.clinthera.2015.06.003", "Macha et al. (2015)")} · {p("채혈 평균과 두 투여 일정", "Plasma profiles and schedules")} · {old.trial("NCT01451775")} · {p("별도 식이 연구", "Separate food study")}</li>
<li>{doi("10.5281/zenodo.18480677", "Alejandro, Elias, Babaeva &amp; König (2026)")} · {p("공개 평균의 단위 변환, 그림 1·2와 채혈표", "Converted group means, figures 1–2 and plasma CSV")} · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></li>
<li>{doi("10.1007/s13300-016-0174-y", "Baron et al. (2016)")} · {doi("10.2337/dc16-0522", "Hadjadj et al. (2016)")} · {doi("10.17632/9g3bvkyjzw.1", "SAFE-PAK")} · <a href="https://wwwn.cdc.gov/nchs/nhanes/">NHANES</a></li>
<li>{doi(source["fdc"], "Ke et al. (2026)")} · §3.2, Table 1, Figure 4 · {doi(source["italy"], "Fadini et al. (2025)")} · Figure 1C, 1F</li>
<li>{doi(source["early"], "Guo et al. (2024)")} · Supplement 2 · {doi(source["japan"], "Terauchi et al. (2019)")} · {old.trial("NCT02589626")}</li>
</ol>
<h3>{p("예측 → 채점 기록", "Forecast → scoring record")}</h3>
<p class="refs">{doc("SPLIT_PLAN", p("시간표", "Schedule"))} {commit(tables.SCHEDULE)} → {commit(tables.MEANS)} · {doc("SPLIT", p("오차 하한", "Bound"))}<br>
{doc("TRANSFER_PLAN", p("집단", "Cohorts"))} {commit(tables.FORECAST)} → {commit(tables.RESULT)} · {doc("TRANSFER", p("사례 분석", "Case review"))} · {doc("NOISE", p("산포 학습", "Learning spread"))}<br>
<a href="{ROOT}cohort_transfer_tables.py">{p("자료표 생성", "Table builder")}</a> · <a href="{ROOT}cohort_transfer_paper.py">{p("문서 생성", "Report builder")}</a> · <a href="{BASE}/tree/main/src/human_worldmodel/trials">{p("모형 소스", "Model source")}</a></p>
<p class="hint">{p("자료표는 공개 집계값만 담는다. 두 CSV는 온라인 문서에서 자바스크립트 없이 저장할 수 있다. 발행 전 동료 평가와 독립 재현이 필요하다.", "The two CSVs contain only aggregate observations and model outputs. Download them from the article without JavaScript. Independent replication and peer review remain necessary.")}</p>
{links(refs())}
</section>"""


def render():
    x = tables.read()
    contents = "".join(
        f(x)
        for f in (
            lead,
            timing,
            ceiling,
            profiles,
            rates,
            missing,
            strata,
            secondary,
            sources,
        )
    )
    return f"""<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>{KOTITLE} · {ENTITLE} · Human World Model</title>
<style>{old.a.e.CSS}{old.a.e.STYLE}{STYLE}</style></head>
<body><input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>{contents}</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/trial/peaks">Human World Model · 3D ↗</a></footer>
</body></html>
"""


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    flags = cli.add_mutually_exclusive_group(required=True)
    flags.add_argument("--write", action="store_true")
    flags.add_argument("--check", action="store_true")
    args = cli.parse_args()
    page = render()
    if args.write:
        PAGE.write_text(page, encoding="utf-8")
    if PAGE.read_text(encoding="utf-8") != page:
        raise ValueError("Stale transfer report")
    print(PAGE.name, len(page.encode()))
