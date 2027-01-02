"""Render the two dapagliflozin forecast checks in Korean and English."""

from __future__ import annotations

import argparse
import base64

from tools.evidence import cohort_paper as old
from tools.evidence import cohort_plasma_tables as tables

p, n, table, links = old.p, old.n, old.table, old.links
part, title, sig = old.part, old.title, old.fmt
PAGE = old.PAGE.with_name("trial-plasma.html")
ROOT, SITE, BASE = old.ROOT, old.SITE, old.BASE
KOTITLE = "한 번의 채혈로 다섯 번보다 정확하게 예측한 사례"
ENTITLE = "When one blood sample predicted better than five"
UNITS = "ng/mL"
MAE = p("평균 절대오차", "Mean absolute error")
NAMES = {
    "prior": p("검사 전", "Prior"),
    "all_five": p("다섯 검사", "All five"),
    "scale": p("2시간 비례", "Scale at 2 h"),
    "carry": p("2시간 값 유지", "Carry 2 h"),
    "trough": p("직전만", "Predose"),
    "early": p("30분만", "30 min"),
    "latest": p("120분만", "120 min"),
    "pair": p("30·120분", "30 + 120 min"),
    "rise": p("처음 세 번", "First three"),
    "omit_first": p("직전 제외", "Omit predose"),
}
STUDIES = {
    "kim_single": "Kim HC",
    "yang_single": "Yang · 1",
    "jang_fifth": "Jang",
    "kim_fifth": "Kim D",
    "yang_tenth": "Yang · 10",
    "sha_fourth": "Sha",
    "imamura": "Imamura",
    "cho": "Cho",
}
METHODS = {
    "one": p("단일 구획", "One comp."),
    "lag": p("흡수 지연", "Lag"),
    "reference": p("고정 기준", "Reference"),
    "transit": p("대표 조건", "Typical"),
    "virtual": p("가상 평균", "Virtual"),
}


def refs():
    return [
        ("/trial/blood-draw", "가상 채혈", "Simulate labs"),
        ("/trial/plasma-check", "연구 평균", "Study means"),
        ("/trial/sampling-check", "6명 검증", "Six profiles"),
    ]


def download(kind, ko, en):
    payload = base64.b64encode(tables.render(kind).encode("utf-8")).decode("ascii")
    return f'<a class="download" download="hwm-plasma-{kind}.csv" href="data:text/csv;charset=utf-8;base64,{payload}">{p(ko, en)} <b>↓ CSV</b></a>'


def rate(v):
    return n(v * 100, 2) + "%"


def summary(a, b):
    def cell(v):
        return f"<div><small>{v[0]}</small><b>{v[1]}</b><small>{v[2]}</small></div>"

    return f'<div class="summary">{cell(a)}{cell(b)}</div>'


def study(d):
    u = d["disposition_score"]
    return u["profiles"], u["primary"], d["disposition_cases"]


def personal(d):
    q = d["kinetic_score"]["primary"]
    return q, q["summary"], d["kinetic_cases"]


def comma(v):
    return f"{v:,}"


STYLE = (
    old.STYLE.replace("   /   73 ", "   /   80 ")
    + """
.trace{display:block;width:100%;max-height:282px;margin:4px 0 7px;overflow:visible}
.run{margin:13px 0 0}
.run>strong{color:#274652;font-size:.93em}
main{font-variant-numeric:tabular-nums}
h1,h2{text-wrap:balance}
h1{max-width:20em;font-size:clamp(1.8rem,4.2vw,3.04rem)}
.summary{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.summary div{display:block}
.summary b{font-size:clamp(1.2rem,3.2vw,1.72rem);display:block;letter-spacing:-.032em}
.download{display:inline-flex;gap:9px;align-items:center;border-radius:9px;padding:7px 12px;font-size:.93em;border:1px solid #749892}
.download b{white-space:nowrap;flex-shrink:0}
.download span{min-width:0}
.download:hover{background:#e5f4ef}
.barrow{display:grid;grid-template-columns:11.8em minmax(0,1fr) 5em;gap:10px;align-items:center;line-height:1.35;margin:13px 0;font-size:.92em}
.barrow.wide{grid-template-columns:11.9em minmax(0,1fr) 12.4em;font-size:.82em}
.barrow b{text-align:right;font-weight:650}
.rail{background:#dae6e5;height:14px;position:relative;border-radius:4px;display:flex}
.rail i{height:100%;display:inline-block;background:#126b65}
.rail i:first-child{border-radius:4px 0 0 4px}
.rail i:last-child{border-radius:0 4px 4px 0}
.rail i:only-child{border-radius:4px}
.rail i.loss{background:#c05826}
.rail i.spread{background:#d69737}
.rail i.initial{background:#59748b}
.rail i.example{background:#8065a4}
.rail i.latest{background:#5196ab}
.legend{font-size:.87em;color:#3c5b65;display:flex;flex-wrap:wrap;gap:8px 19px}
.legend i{display:inline-block;width:11px;height:11px;margin-right:7px;border-radius:2px}
.tick{display:flex;justify-content:space-between;color:#455b62;font-size:.89em}
#sources .refs{margin:9px 0;padding-left:1.3em}
#sources li{margin-bottom:7px}
#sources a{overflow-wrap:anywhere}
#arms td:last-child,#profiles td:nth-child(2){font-weight:630;color:var(--teal)}
table{line-height:1.4}th,td{padding:8px 5px}
.capline{margin-top:12px}
.eq,#sources code{overflow-wrap:anywhere}
@media(max-width:700px){
 .barrow,.barrow.wide{grid-template-columns:1fr auto;gap:5px;margin:14px 0;font-size:.88em}
 .rail,.tick{grid-column:1/-1;grid-row:2}
 .legend{gap:6px 12px}
 .summary{grid-template-columns:1fr}
 figure{padding:11px}
 table{font-size:clamp(10.6px,2.85vw,14px);line-height:1.31}
 th,td{padding:7px 2px;word-break:normal}
 .eq{font-size:1em}
}
@media(max-width:540px){ .trace g{font-size:19px} }
@media(max-width:350px){
 th,td{padding-inline:1px}
 .barrow.wide{font-size:.76em}
}
@media print{
 :root{font-size:13.1pt;line-height:1.57}
 h1{font-size:25pt}
 .hint{font-size:.94em}
 .part{padding-top:14px}
 p{margin-block:12px}
 th,td{padding:7px 5px}
 table{font-size:10.65pt}
 #first,#limits,#sources{font-size:1.02em;line-height:1.6}
 .trace{max-height:168pt}
 #sources{font-size:1em}
 .run .barrow{margin:6px 0}
 #limits p,#sources p{margin-block:17px}
 .download{display:none}
 .barrow{margin:9px 0}
}
"""
)


def ranking(d):
    q, m, c = personal(d)
    observed = {
        "all_five": m["all_five"]["mae"],
        "omit_first": c["observations"]["by_mask"]["30"]["mae"],
        "scale": m["scale"]["mae"],
    }

    def rows(title, mae):
        bars = ""
        for k, style in [
            ("all_five", "update"),
            ("omit_first", "initial"),
            ("scale", "example"),
        ]:
            y = mae[k]
            bars += f'<div class="barrow"><span>{NAMES[k]}</span><div class="rail" aria-hidden="true"><i class="{style}" style="width:{100 * y / 20:.5f}%"></i></div><b>{n(y, 2)}</b></div>'
        return f'<div class="run"><strong>{title}</strong>{bars}</div>'

    count = comma(c["n_synthetic"])
    return f"""<figure>
      {title(1, "2.5–4시간 후속 검사의 평균 절대오차 (ng/mL)", "Mean absolute error for the next four draws at 2.5–4 h (ng/mL)")}
      {rows(p(f"공개 그래프 · {q['n']}명", f"Published profiles · {q['n']} people"), observed)}
      {rows(p(f"동일 모형으로 만든 {count}명", f"{count} people simulated from the model"), c["synthetic"]["matched"]["mae"])}
      <div class="capline">{p("막대는 0에서 20까지 같은 척도다. 직전 검사를 뺀 비교와 모의실험은 채점 후에 추가했다.", "Both panels use a 0–20 scale. We examined omission of the predose sample and simulated outcomes after scoring.")}</div></figure>"""


def lead(d):
    q, m, _ = personal(d)
    before = n(m["prior"]["mae"], 2)
    total = n(m["all_five"]["mae"], 2)
    best = n(m["scale"]["mae"], 2)
    diff = q["differences"]
    return f"""<header><div class="kicker">HUMAN WORLD MODEL &nbsp; / &nbsp; 80 &nbsp; · &nbsp; DAPAGLIFLOZIN</div>
      <h1>{p(KOTITLE, ENTITLE)}</h1>
      <div class="byline">{p("가상 환자와 약동학 · 공개 자료 후향 분석 · 동료 평가 전 초안", "Virtual patients and pharmacokinetics · Retrospective analysis · Draft before peer review")}</div></header>
      <p>{p(f"신장 질환이 있는 여섯 사람의 혈장 다파글리플로진 농도를 예측했다. 초기 검사 다섯 개로 예측을 갱신하자 평균 절대오차가 {before}에서 {total} ng/mL로 줄었다. 2시간 수치 하나에 집단 곡선의 높이를 맞추면 오차는 {best} ng/mL까지 줄었다.", f"We forecast plasma dapagliflozin in six people with kidney disease. Updating a virtual population with five early samples reduced mean absolute error from {before} to {total} ng/mL. Rescaling the population curve to one reading at two hours gave an error of {best} ng/mL. ")}</p>
      {ranking(d)}
      {summary((p("다섯 검사로 개선", "Five draws improved on the prior"), f"{diff['all_five-prior']['better']} / {q['n']}", p("검사 전과 비교", "People with less error")), (p("한 번의 비례 조정이 앞선 경우", "Scaling beat the five-draw update"), f"{diff['all_five-scale']['worse']} / {q['n']}", p("다섯 검사와 비교", "People with less error")))}
      <p>{p("같은 모형이 만든 가상 집단에서는 순위가 뒤집혔다. 복용 직전 측정값이 들어가면서 달라진 예측을 추적했다.", "The ordering reversed in data generated by the model itself. We traced how the reading just before dosing changed forecasts.")}</p>
      <p class="caution">{p("소규모 비교다. 이 결과로 채혈 시점, 약물 효과, 안전성이나 개인의 용량을 정할 수 없다.", "This small comparison cannot establish a sampling schedule, efficacy, safety or an individual dose.")}</p>
      {links(refs())}"""


def design(d):
    plan = d["disposition_lock"]
    sample = table(
        p("고정한 비교와 채점 자료", "Locked comparisons and scoring data"),
        [
            p("항목", "Feature"),
            p("집단 평균", "Group mean"),
            p("개인별 예측", "Individuals"),
        ],
        [
            [
                p("주 분석", "Primary"),
                p("건강인 4개 군", "4 healthy arms"),
                p("신장 질환 6명", "6 renal profiles"),
            ],
            [
                p("미리 사용", "Available"),
                p("연구 조건", "Study inputs"),
                p("직전–120분", "0–120 min"),
            ],
            [p("채점", "Scored"), "0–24 h", "150–240 min"],
            [
                p("단위", "Unit"),
                p("군별 곡선", "Arm curve"),
                p("개인별 오차", "Person loss"),
            ],
            [
                p("대조", "Comparator"),
                p("단일 구획", "One compartment"),
                p("채혈 전 분포", "Prior"),
            ],
        ],
    )
    reps = comma(plan["population_n_per_sex"])
    return f"""{part(1, "design", "연구 설계", "Study design", "평균 곡선과 한 사람의 다음 검사", "A mean curve and one person’s next test")}
    <p>{p("10 mg 경구 투여 연구에서 집단의 평균 곡선을 재현할 수 있는지 먼저 살폈다. 이어서 다른 연구의 개인별 경로에서 초반 두 시간까지의 정보로 나머지 두 시간을 예측했다. 두 검증의 대상과 오차 단위가 다르다.", "We first assessed whether simulations could reproduce group means after oral 10 mg dosing. In a different study we then used each person’s first two hours to forecast the next two. The targets and error scales differ.")}</p>
    {sample}
    <p>{p(f"문헌 7편의 평균 곡선 13개를 그림에서 읽은 공개 자료로 대조했다. {d['disposition_score']['input_samples']}개 점 중 미리 정한 시간 범위를 벗어난 4개를 제외하고, 첫 투여 직전 기록이 없는 두 곡선의 시작값을 0으로 두었다. 실측으로 간주하지 않고 CSV에 표시했다.", f"We checked 13 digitized mean profiles from seven papers. We excluded four of {d['disposition_score']['input_samples']} points beyond the time limits and added predose zeros for two first-dose curves. The CSV flags these assumed values.")}</p>
    <p>{p(f"주 분석에서는 한국 세 군과 중국 한 군의 나이와 체중을 보고된 대표값에 고정했다. 각 군에 포함된 성별마다 {reps}개 경로를 만들고 성비로 가중했다. 세 군은 남성뿐이었다. 이상체중 기준 절대 크레아티닌 청소율은 모두 {n(plan['crcl_ibw_ml_min'], 0)} mL/min으로 가정했다.", f"In three Korean arms and one Chinese arm, reported ages and weights were fixed. We averaged {reps} trajectories per represented sex using the study proportions. Three arms included only men. We assumed absolute creatinine clearance at ideal body weight of {n(plan['crcl_ibw_ml_min'], 0)} mL/min throughout.")}</p>
    <p>{p("개인 분석에서는 2020년 논문 그림 3에서 추출한 혈장 수치 54개를 사용했다. 신장 질환이 있고 당뇨병은 없는 성인들이다. 앞 30개로 예측을 작성하고 고정한 뒤 나머지 24개로 채점했다. 분석 단위는 사람이다.", "For the individuals we used 54 plasma readings digitized from Figure 3 of a 2020 assay study in nondiabetic kidney disease. Forecasts used 30 early values and were committed before we scored the other 24. The analysis unit was a person.")}</p>
    <p class="caution">{p("기존 공개 자료의 후향 분석이다. 예측식을 고정하기 전 일부 논문의 요약 통계와 배경 결과는 알려져 있었다. 연구별 원그림과 추출 자료는 같은 관측에서 나온다.", "This retrospective analysis used published data. Some summary and background results were known before locking forecasts. Source figures and derived datasets reflect the same observations.")}</p>
    {download("curves", "시각별 집단 평균과 예측", "Observed and simulated means by time")}</section>"""


def means(d):
    z, r, e = study(d)
    keys = ["one", "lag", "transit", "virtual"]
    rows = [
        [
            STUDIES[k],
            z[k]["n"],
            *[n(z[k]["scores"][v]["normalized"] * 100, 2) for v in keys],
        ]
        for k in r["arms"]
    ]
    rows.append(
        [p("평균", "Mean"), "—", *[n(r["mean_normalized"][v] * 100, 2) for v in keys]]
    )
    grid = table(
        p(
            "건강인 4개 군의 정규화 절대 면적 오차 (%)",
            "Normalized integrated absolute error in four healthy arms (%)",
        ),
        [p("연구", "Study"), "n", *[METHODS[k] for k in keys]],
        rows,
    )
    leave = list(r["without_arm"].values())
    v = e["diagnostics"]

    def lower(k):
        return rate(v[k]["mean_abs_net_area"])

    def matched(k):
        return rate(v[k]["matched_area_shape"])

    return f"""{part(2, "arms", "평균 농도 예측", "Mean plasma concentration", "집단을 생성하면 얼마나 나아질까?", "How much did simulating a population help?")}
    <p>{p("같은 시점의 예측과 관측을 각각 직선으로 이었다. 두 선 사이 면적을 관측 곡선 아래 면적(AUC)으로 나눴다. 선이 교차해도 오차가 상쇄되지 않으며 100%를 넘을 수 있다. 0–24시간을 평가하고 네 군에 같은 가중치를 줬다.", "We joined observed and predicted concentrations with straight segments. The area between them divided by observed area under the curve (AUC) counts deviations on both sides and can exceed 100%. We scored hours 0–24 and weighted arms equally.")}</p>
    {grid}
    <p>{p("단일 구획 식은 일본 당뇨병 연구에서 얻은 5 mg 최저 농도 자료를 10 mg에 외삽했다. 흡수 지연 모형도 비교했다. 대표 조건은 2013년의 두 구획 식에 연구 조건을 넣고 개인 변이를 0으로 둔다. 가상 평균은 같은 식에서 개인차를 생성한다.", "We extrapolated a one-compartment model from Japanese 5 mg trough data in diabetes to 10 mg and included a lag comparator. Typical uses the 2013 two-compartment equations with study inputs and no random variation. Virtual averages the same equations over individual variation.")}</p>
    {summary((p("단일 구획 → 가상 평균", "One compartment → virtual"), sig(r["delta"] * 100, 2) + " " + p("%p", "pp"), p(f"군 하나씩 제외하면 {sig(100 * min(leave), 2)} ~ {sig(100 * max(leave), 2)}", f"Omitting one arm at a time {sig(100 * min(leave), 2)} to {sig(100 * max(leave), 2)}")), (p("대표 조건 → 가상 평균", "Typical → virtual"), sig(r["virtual_minus_transit"] * 100, 2) + " " + p("%p", "pp"), p("동일 식에 변이만 추가", "Adding variation to the same equations")))}
    <p>{p(f"전체 차이의 상당 부분은 노출량에서 왔다. 두 AUC 차이의 절댓값을 관측 AUC로 나누면 오차의 하한이 된다. 이 하한의 평균은 단일 구획 {lower('one')}, 가상 평균 {lower('virtual')}이었다.", f"Much of the difference was in overall exposure. The absolute difference in AUC divided by observed AUC gives a lower bound on error. Its mean was {lower('one')} for one compartment and {lower('virtual')} for the virtual mean.")}</p>
    <p>{p(f"사후에 예측 AUC를 관측값에 맞춰 크기 차이를 지우자 남은 오차는 각각 {matched('one')}와 {matched('virtual')}였다. 고정 기준 인물의 식은 같은 조건에서 {matched('reference')}였다. 이 검사는 정답을 사용한다.", f"After scaling each curve to the observed AUC, shape errors were {matched('one')} and {matched('virtual')}, respectively. A fixed reference profile gave {matched('reference')} in the same diagnostic. This post hoc check requires the outcome.")}</p>
    {download("scores", "13개 곡선의 모형별 점수", "All model scores for 13 profiles")}
    </section>"""


def plot(times, ticks, top, lines, description):
    colors = ["#17375a", "#0f7f70", "#965281"]

    def x(t):
        return 52 + 462 * (t - ticks[0]) / (ticks[-1] - ticks[0])

    def y(v):
        return 188 - 151 * v / top

    content = ""
    for i in range(5):
        value = top * i / 4
        h = y(value)
        content += f'<path d="M52 {h}H514" stroke="#c1d4d4"/><text x="43" y="{h + 5}" text-anchor="end">{value:g}</text>'
    for time in ticks:
        content += (
            f'<text x="{x(time):.2f}" y="213" text-anchor="middle">{time:g}h</text>'
        )
    keys = ""
    for j, (name, vs) in reversed(list(enumerate(lines))):
        col = colors[j]
        pts = [
            (x(t), y(v))
            for t, v in zip(times, vs, strict=True)
            if ticks[0] <= t <= ticks[-1]
        ]
        assert all(35 <= b <= 188 for a, b in pts)
        coords = " ".join(f"{a:.2f},{b:.2f}" for a, b in pts)
        style = 'stroke-dasharray="6 5"' if j == 2 else ""
        content += f'<polyline points="{coords}" fill="none" stroke-width="2.5" stroke="{col}" stroke-linejoin="round" {style}/>'
        if j == 0:
            content += "".join(
                f'<circle cx="{a:.2f}" cy="{b:.2f}" r="3.7" fill="{col}" stroke="#fff"/>'
                for a, b in pts
            )
        keys = f'<span><i style="background:{col}"></i>{name}</span>' + keys
    return f"""<svg class="trace" viewBox="0 0 548 225" role="img" aria-label="{description}">
        <g font-size="15" fill="#294954"><text x="15" y="19">{UNITS}</text>{content}</g></svg>
        <div class="legend">{keys}</div>"""


def peaks(d):
    z, _, e = study(d)
    r = z["kim_single"]
    cases = e["peak"]
    line = plot(
        r["hours"],
        [0, 1, 2, 3, 4, 5, 6, 7, 8],
        180,
        [
            (p("논문 평균", "Published mean"), r["ng_ml"]),
            (METHODS["virtual"], r["prediction"]["virtual"]),
            (METHODS["transit"], r["prediction"]["transit"]),
        ],
        "Kim HC, 0–8 h · ng/mL",
    )

    def case(k, v):
        return [
            STUDIES[k],
            *[
                n(v[key], 2)
                for key in (
                    "reported_mean",
                    "observed_peak_of_mean",
                    "observed_gap",
                    "virtual_mean",
                    "virtual_gap",
                )
            ],
        ]

    grid = table(
        p(
            "개인 최고치의 평균 A, 평균 곡선 최고치 B, 차이 A − B (ng/mL)",
            "Mean personal maximum A, peak of mean B and gap A − B (ng/mL)",
        ),
        [
            p("연구", "Study"),
            "A",
            "B",
            "A − B",
            p("가상 A", "Sim. A"),
            p("가상 차이", "Sim. gap"),
        ],
        [case(k, v) for k, v in cases.items()],
    )
    a = cases["kim_single"]
    err = n(cases["cho"]["reported_mean"] - cases["cho"]["virtual_mean"], 2)
    return f"""{part(3, "peaks", "사후 점검", "Post hoc check", "평균 곡선의 꼭대기가 더 낮은 이유", "Why the peak of a mean curve can be lower")}
    <p>{p("사람마다 최고치에 이르는 시각이 다르다. 같은 채혈 시점들을 비교하면 시각별 평균의 최댓값은 각 사람의 최댓값을 평균한 값 이하다.", "People reach their maxima at different times. On a shared sampling grid, the highest group mean cannot exceed the average of individual maxima.")}</p>
    <figure>{title(2, "Kim HC · 첫 8시간의 평균 곡선", "Kim HC · Mean curves in the first eight hours")}{line}
    <div class="capline">{p(f"28명의 개인 최고치 평균은 {n(a['reported_mean'], 2)} ng/mL였다. 그림에서 읽은 집단 평균의 최고치는 {n(a['observed_peak_of_mean'], 2)} ng/mL였다.", f"The 28 individual peaks averaged {n(a['reported_mean'], 2)} ng/mL. The digitized mean profile reached {n(a['observed_peak_of_mean'], 2)} ng/mL.")}</div></figure>
    {grid}
    <p>{p(f"표에 산술평균이 있는 세 연구에서 가상 집단의 A는 모두 낮았다. Cho에서 차이는 비슷해도 A는 {err} ng/mL 낮았다. 표의 반올림, 그림 판독과 채혈 간격도 차이에 영향을 준다.", f"Simulated A was low in all three studies reporting arithmetic means. Cho had a similar gap despite underestimating A by {err} ng/mL. Rounding, graph extraction and sampling intervals may also contribute to the gaps.")}</p>
    </section>"""


def paired(d):
    z, _, e = study(d)

    def loss(k, method="virtual"):
        return rate(z[k]["scores"][method]["normalized"])

    tasks = [
        ("yang_single_d3og", "Yang · 1 · D3OG"),
        ("yang_tenth", "Yang · 10"),
        ("yang_tenth_d3og", "Yang · 10 · D3OG"),
        ("imamura", "Imamura"),
        ("sha_fourth", "Sha"),
        ("cho", "Cho"),
    ]
    extra = table(
        p("추가 곡선의 정규화 절대 면적 오차", "Additional normalized area errors"),
        [
            p("곡선", "Profile"),
            "n",
            METHODS["lag"],
            METHODS["transit"],
            METHODS["virtual"],
        ],
        [
            [
                label,
                z[k]["n"],
                loss(k, "lag") if "lag" in z[k]["scores"] else "—",
                loss(k, "transit"),
                loss(k),
            ]
            for k, label in tasks
        ],
    )
    paired = d["disposition_score"]["interactions"]

    def row(k, name):
        s = paired[k]["union"]
        return [name, n(s["auc_ratio"], 3), n(s["peak_ratio"], 3)]

    ratios = table(
        p(
            "다파글리플로진 집단 평균 곡선의 병용 / 단독 비",
            "Combination divided by monotherapy on mean dapagliflozin curves",
        ),
        [p("병용 약물", "Added agent"), "AUC 0–24 h", p("최고치", "Peak")],
        [
            row("jang_fifth", p("로베글리타존", "Lobeglitazone")),
            row("kim_fifth", p("에보글립틴", "Evogliptin")),
            row("imamura", p("보글리보스", "Voglibose")),
        ],
    )
    a = e["reported_geometric_ratios"]["kim_fifth"]

    def limits(k):
        v, lo, hi = a[k]
        return f"{n(v, 2)} [{n(lo, 2)}, {n(hi, 2)}]"

    return f"""{part(4, "pairs", "대사체와 병용", "Metabolite and coadministration", "다른 조건에서의 실패", "Where the pattern changed")}
    <p>{p("일본 제2형 당뇨병 환자 22명에서는 흡수 지연식의 오차가 가상 평균보다 작았다. Yang 연구에서는 모약물과 대사체 D3OG의 오차가 1일차와 10일차에 서로 반대 방향으로 움직였다.", "The lag model had a smaller error than the virtual mean in 22 Japanese adults with type 2 diabetes. For Yang, errors changed in opposite directions from day 1 to day 10 for parent drug and metabolite D3OG.")}</p>
    {extra}
    <p class="hint">{p("Sha의 마지막 적격 시각은 12.333시간이었다. Cho는 설계 중 AUC가 알려져 기술적 비교에만 썼다. 두 연구 모두 주 분석에서 제외했다.", "The last eligible time in Sha was 12.333 h. Cho was descriptive because its AUC was known during design. Neither entered the primary comparison.")}</p>
    {ratios}
    <p>{p(f"병용 변화가 없다는 기준 예측은 두 비가 모두 1이다. 두 군의 채혈 시점을 합쳐 평균 곡선을 직선 보간했다. 에보글립틴 병용 시 AUC 비는 1에 가까웠지만 평균 곡선 최고치의 비는 {n(paired['kim_fifth']['union']['peak_ratio'], 3)}였다.", f"The fixed prediction of no interaction sets both ratios to one. We interpolated on the union of sampling times. With evogliptin the AUC ratio was near one while the ratio of peaks of the mean curves was {n(paired['kim_fifth']['union']['peak_ratio'], 3)}.")}</p>
    <p>{p(f"Kim D의 표 3은 개인별 자료로 구한 기하평균비와 90% 구간을 AUC {limits('auc_tau')}, 최고치 {limits('peak')}로 보고했다. 집단 평균 곡선으로 개인별 기하평균비, 생물학적 동등성이나 안전성을 판단할 수 없다.", f"Kim D, Table 3 reports individual-level geometric mean ratios with 90% intervals of {limits('auc_tau')} for AUC and {limits('peak')} for peak. Group curves cannot establish individual geometric ratios, bioequivalence or safety.")}</p>
    </section>"""


def subjects(d):
    _, m, _ = personal(d)
    f = d["kinetic_plan"]
    count = comma(f["population"]["n"])
    post = d["kinetic_lock"]["aggregate_predictions"]["all_five"]
    grid = table(
        p(
            "개인별 평균 절대오차를 여섯 사람에게 평균한 값과 보조 지표",
            "Average of six personal MAEs and secondary metrics",
        ),
        [
            p("방법", "Method"),
            "MAE",
            "RMSE",
            p("평균 오차", "Bias"),
            p("구간 내", "Inside"),
        ],
        [
            [
                NAMES[k],
                n(v["mae"], 2),
                n(v["rmse"], 2),
                sig(v["bias"], 2),
                f"{v['inside']}/24" if "inside" in v else "—",
            ]
            for k, v in m.items()
        ],
    )
    return f"""{part(5, "profiles", "개인별 예측", "Individual forecasts", "두 시간 뒤에 가능한 경로를 좁히기", "Which trajectories still fit at hour two?")}
    <p>{p(f"개인 특성이 없어 {count}개 경로를 생성했다. 나이와 체중은 따로 추출했다. 정규분포 50.8 ± 13.8세와 81.0 ± 20.2 kg에서 18–85세, 40–160 kg을 벗어나면 다시 뽑았다. 여성 확률을 15/48, 절대 CrCl을 30·60·90 mL/min에 1대 2대 1의 비율로 가정했다. 복용 간격은 24시간, 기간은 42일로 두었다.", f"With individual attributes unavailable, we simulated {count} trajectories. Independent normals of 50.8 ± 13.8 years and 81.0 ± 20.2 kg were truncated to 18–85 years and 40–160 kg. We assumed female probability 15/48, absolute CrCl of 30, 60 or 90 mL/min in a ratio of 1 to 2 to 1 and 42 days at 24-hour intervals.")}</p>
    <p>{p("농도 C의 관측 오차를 표준편차 √(0.465² + (0.207 C)²)인 독립 정규분포로 두었다. 초기 검사별 확률밀도를 곱해 가중치를 정규화하고, 각 후속 시점의 가중 중앙값을 예측했다. 시점마다 같은 가상 인물의 경로를 유지했다.", "For concentration C, we assumed independent normal errors with SD √(0.465² + (0.207 C)²). The normalized product of early likelihoods weighted each trajectory. We predicted pointwise weighted medians, keeping each synthetic person intact across time.")}</p>
    {grid}
    <p class="hint">{p("오차 단위는 ng/mL다. RMSE는 평균제곱오차의 제곱근, 평균 오차는 예측에서 관측을 뺀 값의 평균이다. 마지막 열은 측정 오차를 더하기 전 10–90백분위 안의 관측 수다. 분포가 없는 두 기준에는 표시하지 않았다.", "Errors in ng/mL. RMSE is root mean square error. Bias averages forecast minus observed. The last column counts readings inside latent 10th–90th percentiles. Two point rules have no interval.")}</p>
    <p>{p(f"다섯 검사로 갱신한 유효 표본 크기의 중앙값은 {n(post['median_effective'], 1)}, 최솟값은 {n(post['min_effective'], 1)}였다. 이는 가중치 제곱합의 역수로, 모의 경로의 집중도를 나타낸다.", f"With five samples the median effective sample size was {n(post['median_effective'], 1)} and the minimum {n(post['min_effective'], 1)}. The inverse sum of squared weights describes how concentrated the simulation was.")}</p>
    {download("held", "고정한 9가지 예측", "Nine fixed forecast rules")}
    </section>"""


def held(d):
    q, _, _ = personal(d)
    hours = d["kinetic_score"]["target_hours"]
    est = d["kinetic_lock"]["aggregate_predictions"]
    line = plot(
        hours,
        hours,
        80,
        [
            (p("관측", "Observed"), q["mean_observed"]),
            (NAMES["all_five"], est["all_five"]["mean_ng_ml"]),
            (NAMES["scale"], est["scale"]["mean_ng_ml"]),
        ],
        "2.5–4 h · ng/mL",
    )
    pair = q["differences"]["all_five-prior"]
    both = q["differences"]["all_five-scale"]
    lo, hi = pair["drop_one"]
    link = q["linkage"]
    grid = table(
        p(
            "검사 주인을 바꿔 본 평균 절대오차 (ng/mL)",
            "Mean absolute error under reassignment (ng/mL)",
        ),
        [
            p("방법", "Rule"),
            p("원래 연결", "Original"),
            p("재배정 평균", "Reassigned"),
            p("원래 이하", "As low"),
        ],
        [
            [
                NAMES[k],
                n(r["actual"], 2),
                n(r["mean"], 2),
                f"{r['no_higher']}/{r['permutations']}",
            ]
            for k, r in link.items()
        ],
    )
    return f"""{part(6, "later", "후속 검사와 연결", "Follow-up and linkage", "마지막 수치 하나가 알려 준 것", "What a single measurement added")}
    <p>{p("각 개인의 2시간 수치를 집단의 2시간 중앙값으로 나누고 이후 각 시점의 집단 중앙값에 이 비율을 곱했다. 이 방법은 집단의 감소 모양은 유지하면서 곡선의 높이만 바꾼다.", "We divided a person’s measurement at two hours by the prior median at that time and multiplied every later median by that factor. This retains the population decline while adjusting the level.")}</p>
    <figure>{title(3, "여섯 사람의 평균을 잇는 선", "Lines connecting the six-person means")}{line}
    <div class="capline">{p("그림은 시각별 평균이다. 채점은 평균을 내기 전에 각 개인의 네 시점에서 수행했다.", "The plot shows means at each time. We scored four readings per person before averaging.")}</div></figure>
    <p>{p(f"다섯 검사로 갱신한 평균 절대오차는 검사 전보다 {sig(pair['mean'], 2)} ng/mL 달라졌다. 한 명씩 제외한 여섯 결과는 {sig(lo, 2)}에서 {sig(hi, 2)}였다. 비례 조정과 비교하면 평균 {sig(both['mean'], 2)} ng/mL였다.", f"Five readings changed MAE by {sig(pair['mean'], 2)} ng/mL versus the prior. Leaving out each person in turn gave {sig(lo, 2)} to {sig(hi, 2)}. Against scaling, the mean difference was {sig(both['mean'], 2)} ng/mL.")}</p>
    {grid}
    <p>{p("이후 예측 네 개를 묶어 여섯 사람에게 배정하는 모든 경우를 조사했다. 원래보다 작거나 같은 오차를 낸 배정에는 원래 연결도 포함된다. 개인과 예측 사이의 연결을 점검하는 값으로, 유의확률로 해석하지 않는다.", "We reassigned sets of four forecasts across all six people in every possible way. The count at or below the original error includes the original assignment. This pairing diagnostic has no assumed reference distribution for inference.")}</p>
    </section>"""


def shift(d):
    _, m, c = personal(d)
    masks = c["observations"]["by_mask"]
    pairs = [masks[str(j + 1)]["mae"] - masks[str(j)]["mae"] for j in range(0, 32, 2)]
    gap = c["observations"]["predose_ratio"]
    a = c["synthetic"]["matched"]
    b = c["synthetic"]["short_gap"]
    dist = table(
        p(
            "직전 검사 포함과 제외에 따른 오차 (ng/mL)",
            "Mean errors with and without the first draw (ng/mL)",
        ),
        [
            p("자료", "Data"),
            NAMES["all_five"],
            NAMES["omit_first"],
            NAMES["scale"],
            p("농도비", "Ratio"),
        ],
        [
            [
                p("공개 자료", "Published"),
                n(m["all_five"]["mae"], 2),
                n(masks["30"]["mae"], 2),
                n(m["scale"]["mae"], 2),
                rate(gap["observed_median"]),
            ]
        ]
        + [
            [
                name,
                *[n(s["mae"][k], 2) for k in ["all_five", "omit_first", "scale"]],
                rate(s["median_ratio"]),
            ]
            for name, s in [
                (p("동일 가정", "Matched"), a),
                (p("시간 변경", "Shifted"), b),
            ]
        ],
    )
    return f"""{part(7, "first", "사후 오차 분석", "Post hoc error analysis", "복용 직전 값을 추가한 열여섯 쌍", "Sixteen comparisons that differ by the predose reading")}
    <p>{p(f"검사 다섯 개의 모든 조합 32개에서 직전 검사만 다른 16쌍을 만들었다. 이 값을 넣으면 {sum(x > 0 for x in pairs)}쌍 모두 평균 절대오차가 커졌다. 차이는 {n(min(pairs), 2)}–{n(max(pairs), 2)} ng/mL였다. 같은 여섯 사람을 반복해서 사용했다.", f"We paired all 32 early subsets into 16 comparisons differing only in the predose value. Adding it increased MAE in {sum(x > 0 for x in pairs)} of 16 comparisons, by {n(min(pairs), 2)}–{n(max(pairs), 2)} ng/mL. Every comparison reused the same six people.")}</p>
    {dist}
    <p>{p(f"농도비는 직전 수치를 2시간 수치로 나눈 개인별 비의 중앙값이다. 관측된 비는 여섯 명 모두 가상 잠재 농도비의 중앙값 {rate(gap['latent_prior'][1])}보다 컸고 {gap['above_p90']}명은 90백분위 {rate(gap['latent_prior'][2])}도 넘었다.", f"Ratio denotes the median of individual predose to two-hour ratios. All six exceeded the simulated latent median of {rate(gap['latent_prior'][1])}. {gap['above_p90']} exceeded its 90th percentile of {rate(gap['latent_prior'][2])}.")}</p>
    <p>{p("모형에서는 직전 농도가 높을수록 몸에서 약물이 느리게 빠져나가는 경로의 가중치가 커질 수 있다. 직전 값을 추가하면 이 자료의 후속 중앙값 24개가 모두 올라갔다. 무엇이 실제 높은 직전 수치를 만들었는지는 알 수 없다.", "A high predose value can favor simulated trajectories with slow clearance. Adding it raised all 24 subsequent medians in these data. The cause of the high observed predose ratios remains unknown.")}</p>
    <p>{p(f"별도 난수로 {comma(c['n_synthetic'])}명을 만들어 모든 시점에 오차를 더했다. 동일 가정에서 직전 검사는 {comma(a['predose_helped'])}명에게 도움이 됐다. 직전 복용 간격만 24시간에서 16시간으로 바꾸고 예측에는 24시간을 유지해도 현실의 순위는 재현되지 않았다.", f"We generated {comma(c['n_synthetic'])} people with a new seed and added noise at every time. Predose helped {comma(a['predose_helped'])} under matched assumptions. Changing only the preceding interval to 16 h in the generator while keeping the forecast at 24 h failed to reproduce the observed ordering.")}</p>
    <p>{p(f"직전 값을 포함하자 중앙값이 평균 {n(c['observations']['include_predose']['mean_shift'], 2)} ng/mL 올라갔다. 24개 중 {c['observations']['include_predose']['higher_than_observed_n']}개는 관측보다 높았다. 16쌍의 비교는 검사 하나의 기여도가 다른 시점의 선택에 따라 얼마나 바뀌는지도 보여 준다.", f"Adding predose raised medians by {n(c['observations']['include_predose']['mean_shift'], 2)} ng/mL on average. Of 24 forecasts, {c['observations']['include_predose']['higher_than_observed_n']} exceeded the observed reading. The 16 pairs also reveal how the contribution of a single draw varies with which other times are selected.")}</p>
    <p class="caution">{p("가정이 틀렸을 때를 살피기 위한 모의실험이다. 실제 복용 시각은 알려져 있지 않다.", "This simulated perturbation tests a misspecified schedule. Actual intake times were unknown.")}</p>
    {download("subsets", "32개 조합과 오차", "All 32 subsets and losses")}</section>"""


def intervals(d):
    report = d["kinetic_assay"]["summary"]
    rows = []
    for k, item in report.items():
        for name, label in (
            ("latent", p("농도", "Plasma")),
            ("measurement", p("검사", "Lab")),
        ):
            s = item[name]
            rows.append(
                [
                    NAMES[k],
                    label,
                    s["inside"],
                    n(s["width"], 2),
                    n(s["interval_score"], 2),
                    sig(s["bias"], 2),
                ]
            )
    grid = table(
        p(
            "관측값 24개와 대조한 두 종류의 80% 구간",
            "Two 80% intervals compared with 24 readings",
        ),
        [
            p("방법", "Method"),
            p("대상", "Target"),
            p("포함", "Inside"),
            p("폭", "Width"),
            p("점수", "Score"),
            p("편향", "Bias"),
        ],
        rows,
    )
    all5 = report["all_five"]
    pair = report["pair"]
    return f"""{part(8, "bands", "측정 불확실성", "Measurement uncertainty", "다음 검사를 예측하는 구간", "An interval for the next measurement")}
    <p>{p("사후에 가중치와 경로를 고정하고 측정 단계만 바꿨다. 각 경로에서 다음 검사 오차가 독립적으로 더해진다고 가정했다. 정규 누적분포를 가중평균하고 그 분포의 10·50·90백분위를 구했다.", "After scoring, we kept trajectories and weights fixed. For a future reading we added a fresh independent residual to each trajectory, averaged the normal cumulative probabilities with the same weights and inverted at 10%, 50% and 90%.")}</p>
    {grid}
    <p class="hint">{p("포함은 구간 안의 관측 수다. 폭과 편향은 평균값이다. 구간 점수는 폭에 구간 밖 거리의 10배를 더해 평균한다. 작을수록 좋다. 세 지표의 단위는 ng/mL다.", "Inside counts readings. Mean width, mean interval score and bias of the median are in ng/mL. Score adds ten times the distance outside the interval to its width. Lower is better.")}</p>
    <p>{p(f"다섯 검사를 쓴 경우 구간 점수가 {sig(all5['paired']['difference'], 2)} ng/mL 변했다. 여전히 빗나간 두 값은 모두 하한보다 낮았다. 측정 단계를 더해도 중앙값은 평균 {sig(all5['measurement']['bias'], 2)} ng/mL 높았다.", f"With five inputs the mean score changed by {sig(all5['paired']['difference'], 2)} ng/mL. Both misses fell below the new lower bound. The median still overpredicted by {n(all5['measurement']['bias'], 2)} ng/mL on average.")}</p>
    <p>{p(f"30·120분 조합은 한 값이 더 들어왔지만 구간이 넓어져 점수가 {sig(pair['paired']['difference'], 2)} ng/mL 높아졌다. {pair['paired']['worse']}명 모두 같은 방향이었다. 시점별 구간으로 네 시점 전체를 포괄할 확률은 알 수 없다.", f"With the 30 and 120 min pair, covering one more reading cost enough width to increase the score by {n(pair['paired']['difference'], 2)} ng/mL. It increased in all {pair['paired']['worse']} people. Pointwise intervals give no joint coverage guarantee.")}</p>
    {download("intervals", "구간별 세부 점수", "Interval and point scores")}</section>"""


def limits(d):
    return f"""{part(9, "limits", "해석과 다음 검증", "Interpretation and next steps", "어디까지 일반화할 수 있을까?", "How far can these results travel?")}
    <h3>{p("설명 가능한 차이와 남은 오차", "What the model can explain")}</h3>
    <p>{p("평균 곡선의 절대 면적 오차는 노출량과 모양이 모두 영향을 준다. 약물의 이동식을 바꾸고 개인차를 평균한 효과를 따로 측정했다. 같은 식에서 개인차를 추가한 효과는 전체 개선 폭 중 일부였다.", "Exposure and shape both affect integrated absolute error. We separated the change of disposition equations from the effect of averaging over individuals. Variation within a fixed model explained only part of the total improvement.")}</p>
    <p>{p("개인 사례에서는 같은 시점의 검사값이 예측에 들어가도 모형의 가정에 따라 그 가치가 달라졌다. 복용 직전 값이 큰 원인으로 이전 복용 시각, 신장 질환의 영향, 검사나 그림 판독 오차, 개인차 분포 차이를 생각할 수 있다. 여섯 곡선만으로 구별하기 어렵다.", "For individuals, the value of a reading depended on model assumptions. Possible contributors to high predose values include earlier intake times, kidney disease, measurement and digitization errors and a different population distribution. Six profiles cannot resolve them.")}</p>
    <h3>{p("현재 모형이 알지 못하는 것", "Information the model lacks")}</h3>
    <p>{p("개인별 나이, 체중, 성별과 신장 기능이 공개되지 않았다. DIAMOND 연구의 요약값을 배경으로 사용했고 여섯 명의 참여 여부는 확인되지 않았다. 국가 또는 자기보고 집단명을 약물 청소율의 원인으로 두지 않았다. 이 자료로 하위집단별 정확도를 확립할 수 없다.", "Individual age, weight, sex and renal function were unavailable. We used DIAMOND summaries for background. Participant overlap is unknown. Neither country nor survey identity enters clearance. Subgroup accuracy remains untested.")}</p>
    <h3>{p("새 시험에서 고정할 비교", "A test in another study")}</h3>
    <p>{p("개인별 투약 및 채혈 시각, 식사, 검사법과 신장 기능이 확인되는 독립 연구가 필요하다. 새 자료를 보기 전에 ① 채혈 전, ② 2시간 비례, ③ 다섯 검사 갱신을 유지한다. 투여 시각 불확실성 모형은 별도의 후보로 둔다. 사람 단위 오차와 구간 점수를 외부 연구와 하위집단별로 공개한다.", "An independent study needs linked intake and draw times, meals, assay and renal function. Before opening new outcomes, retain three benchmarks, namely the prior, scaling at two hours and the five-sample update. Evaluate timing uncertainty as a separate candidate. Report person-level losses and interval scores by external study and subgroup.")}</p>
    <p>{p("이후 연구에서는 사람마다 하나의 결과로 요약하고 연구를 통째로 분리해 검증한다. 하위집단 간 비교에서는 관측 수와 중도 탈락, 조건 분포가 겹치는 범위를 함께 밝힌다.", "Future tests should average within a person and hold out entire studies. Subgroup comparisons should report counts, missing follow-up and overlap in participant characteristics.")}</p>
    <p class="caution">{p("목표는 4시간까지의 혈장 농도다. 장기 임상 효과와 이상반응을 평가하려면 별도 결과 자료가 필요하다.", "This endpoint stops at four-hour plasma concentrations. Long-term efficacy and adverse events need independent outcome data.")}</p></section>"""


def sources(d):
    z, _, _ = study(d)

    def doi(key, label):
        return f'<a href="https://doi.org/{key}">{label}</a>'

    def rev(k):
        ref = tables.CHECKS[k]
        return f'<a href="{BASE}/commit/{ref}">{ref[:8]}</a>'

    studies = " · ".join(
        doi(z[k]["article"], label) for k, label in STUDIES.items() if k != "yang_tenth"
    )
    code = " · ".join(rev(k) for k in tables.CHECKS)
    source = d["disposition_lock"]["commit"]
    return f"""{part(10, "sources", "근거와 재현", "Sources and reproduction", "자료의 출처와 고정 순서", "Provenance and forecast locks")}
    <p>{p("이 연구에서 진료기록을 수집하거나 신규 임상시험을 실시하지 않았다. 연구별 표본 수를 합치면 중복 참여나 교차 설계를 반영하지 못한다.", "We collected no medical records and enrolled no new trial participants. Summing profile sizes would ignore repeated and crossover observations.")}</p>
    <ol class="refs">
     <li><b>{p("집단 평균을 제공한 논문", "Group profile sources")}</b><br>{studies}</li>
     <li>{doi(d["kinetic_lock"]["source"], "Van der Aart-van der Beek et al. (2020), Fig. 3")} · {doi(d["kinetic_plan"]["background_only"], "DIAMOND, Table 1")}
     <br>{p("검사 논문의 초록과 공개 추출 설명을 확인했다. 설계 당시 원문 전체를 독립적으로 대조하지 못했다. 자료 설명의 6주와 다른 파일의 10회 투여를 각각 적용해도 주 결과의 방향은 같았다.", "We checked the assay abstract and extraction notes. We could not independently verify the full text at design. The notes describe six weeks and another file indicates ten doses. The primary contrast kept its direction under either schedule.")}</li>
     <li>{doi("10.1038/psp.2013.20", "van der Walt et al. (2013)")} · {doi("10.7150/ijms.111519", "Kobuchi et al. (2025)")} · {doi("10.1002/jcph.2062", "Melin et al., S2")} · {doi("10.1002/psp4.70307", "Mikhailova et al. (2026), S4")} · {doi("10.1198/016214506000001437", "Gneiting &amp; Raftery (2007)")}
     <br>{p("CSV의 2026년 식은 질량 보존을 위해 흡수 단계를 재해석한 탐색용 근사다.", "The 2026 model in the CSV is an exploratory approximation with a mass-conserving absorption step.")}</li>
     <li>{doi("10.3390/pharmaceutics18030287", "Nemitz, Elias &amp; König (2026)")} · {doi("10.5281/zenodo.13987865", "Zenodo")} · <a href="https://github.com/matthiaskoenig/dapagliflozin-model/tree/{source}">{source[:8]}</a>
     <br>{p("그래프에서 추출한 농도의 단위와 시간축을 맞추고 예측, 오차와 구간 분석을 추가했다. 변환 자료와 그림은", "We aligned units and sample times, then added forecasts, losses and intervals. Derived data and figures use")} <a href="{d["kinetic_score"]["reuse"]}">CC BY-SA 4.0</a>.</li>
    </ol>
    <h3>{p("커밋 순서", "Commit sequence")}</h3>
    <p>{p("집단 예측과 채점, 개인 계획과 예측, 개인 채점과 구간 재분석 순이다.", "Group forecasts and scores, individual plan and forecasts, individual scoring and interval reanalysis.")}<br>{code}</p>
    <p>{p("저장소에서 이 문서를 검산하는 명령", "Check the document from the repository")}<br><code>python -m tools.evidence.cohort_plasma_paper --check</code></p>
    <p>{old.doc("DISPOSITION_PLAN", p("군별 조건", "Arm inputs"))} · {old.doc("KINETIC_PLAN", p("검사 계획", "Early samples"))} · {old.doc("KINETIC", p("개인 분석", "Subject analysis"))} · {old.doc("ASSAY", p("구간 점수", "Interval scores"))} · <a href="{ROOT}cohort_plasma_tables.py">{p("CSV 생성", "CSV generator")}</a></p>
    {links(refs())}
    </section>"""


def render():
    x = tables.read()
    contents = "".join(
        f(x)
        for f in (
            lead,
            design,
            means,
            peaks,
            paired,
            subjects,
            held,
            shift,
            intervals,
            limits,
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
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/trial/blood-draw">Human World Model · 3D ↗</a></footer>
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
        raise ValueError("Stale plasma report")
    print(PAGE.name, len(page.encode()))
