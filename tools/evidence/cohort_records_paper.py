"""Render the clinical forecast and linkage audit in Korean and English."""

from __future__ import annotations

import argparse
import base64

from tools.evidence import cohort_paper as old
from tools.evidence import cohort_records_tables as tables

p, n, table, links = old.p, old.n, old.table, old.links
part, title, sig = old.part, old.title, old.fmt
PAGE = old.PAGE.with_name("trial-records.html")
ROOT, SITE, BASE = old.ROOT, old.SITE, old.BASE
KOTITLE = "같은 검사값도 누구의 기록인지가 중요하다"
ENTITLE = "The value of linking an HbA1c measurement to the right person"
UNITS = p("%p", "pp")
OBS = p("관측", "Observed")
MAE = p("평균 절대오차", "Mean absolute error")
NAMES = {
    "start": p("시작값 유지", "Carry start"),
    "arm_change": p("진료별 평균 변화", "Mean change by care"),
    "start_fit": p("시작 검사와 진료", "Start + care"),
    "entry": p("시작 정보", "Entry"),
    "example": p("검사값 생성", "Simulated lab"),
    "latest": p("최근값 유지", "Carry latest"),
    "two_labs": p("두 검사와 진료", "Two labs + care"),
    "update": p("실측 추가", "Measured update"),
    "context": p("생활 기록 추가", "Add habits"),
}
RULES = {
    "care": p("진료 방식", "Care"),
    "demographic": p("진료와 인구 특성", "Care + demographics"),
    "start": p("진료와 시작 검사", "Care + starting lab"),
    "combined": p("세 조건 모두", "All three"),
}


def refs():
    return [
        ("/trial/visits", "검사 기록", "Edit a profile"),
        ("/trial/equity", "집단별 오차", "Group errors"),
        ("/trial/linkage", "검사값 교환", "Shuffle labs"),
    ]


def download(kind, ko, en):
    payload = base64.b64encode(tables.render(kind).encode("utf-8")).decode("ascii")
    return f'<a class="download" download="hwm-records-{kind}.csv" href="data:text/csv;charset=utf-8;base64,{payload}">{p(ko, en)} <b>↓ CSV</b></a>'


def rate(v):
    return n(v * 100, 1) + "%"


def span(m, dec=3):
    return f"[{sig(m['low'], dec)}, {sig(m['high'], dec)}]"


def compare(m):
    return sig(m["difference"]) + " " + span(m)


def year(d, j=2):
    q = d["score"][f"year{j}"]["complete"]
    return q, q["models"], d["synthetic"][f"year{j}"]


def summary(a, b):
    def cell(v):
        return f"<div><small>{v[0]}</small><b>{v[1]}</b><small>{v[2]}</small></div>"

    return f'<div class="summary">{cell(a)}{cell(b)}</div>'


STYLE = (
    old.STYLE.replace("   /   73 ", "   /   79 ")
    + """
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
.rail.signed{background:linear-gradient(transparent 49%,#bacccc 49% 57%,transparent 57%);height:21px}
.rail.signed:before{content:"";position:absolute;height:100%;width:1px;left:50%;background:#586d77}
.rail.signed em{position:absolute;top:50%;border-radius:4px;height:6px;transform:translateY(-50%);background:#63aca4}
.rail.signed i{display:block;position:absolute;width:11px;height:11px;transform:translate(-50%,-50%) rotate(45deg);border-radius:0;background:#0d635e;top:50%}
.legend{font-size:.87em;color:#3c5b65;display:flex;flex-wrap:wrap;gap:8px 19px}
.legend i{display:inline-block;width:11px;height:11px;margin-right:7px;border-radius:2px}
.tick{display:flex;justify-content:space-between;color:#455b62;font-size:.89em}
#sources .refs{margin:9px 0;padding-left:1.3em}
#sources li{margin-bottom:7px}
#sources a{overflow-wrap:anywhere}
#groups td:last-child,#models td:nth-child(3){font-weight:630;color:var(--teal)}
table{line-height:1.4}th,td{padding:8px 5px}
.capline{margin-top:12px}
.eq{overflow-wrap:anywhere}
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
@media(max-width:350px){
 th,td{padding-inline:1px}
 .barrow.wide{font-size:.76em}
}
@media print{
 :root{font-size:12.6pt;line-height:1.565}
 h1{font-size:25pt}
 .hint{font-size:.94em}
 .part{padding-top:14px}
 p{margin-block:12px}
 th,td{padding:7px 5px}
 table{font-size:10.65pt}
 #limits,#sources{font-size:1.075em;line-height:1.63}
 #limits p,#sources p{margin-block:17px}
 .download{display:none}
 .barrow{margin:9px 0}
}
"""
)


def ranking(d):
    q, m, u = year(d)
    rows = ""
    for k, style in (
        ("entry", "initial"),
        ("example", "example"),
        ("update", "update"),
        ("latest", "latest"),
    ):
        value = u["error"][k]["mae"] if k == "example" else m[k]["mae"]
        rows += f'<div class="barrow"><span>{NAMES[k]}</span><div class="rail" aria-hidden="true"><i class="{style}" style="width:{100 * value / 1.3:.4f}%"></i></div><b>{n(value, 3)}</b></div>'
    return f"""<figure>
      {title(1, "24개월 HbA1c 예측의 평균 절대오차 (%p)", "Mean absolute error of month 24 HbA1c forecasts (pp)")}
      {rows}
      <div class="capline">{p(f"같은 {q['n']}명, 같은 마지막 검사. 시작 시점의 예측에 6개월 뒤의 검사를 추가하거나 그 수치를 그대로 유지했다. 막대는 0부터 시작한다.", f"Same {q['n']} people and final lab. We compared an entry forecast with adding an interim test six months later or keeping that test unchanged. Bars start at zero.")}</div></figure>"""


def lead(d):
    q, m, _ = year(d)
    diff = q["mae_differences"]["update-entry"]
    pct = rate(-diff["difference"] / m["entry"]["mae"])
    result = d["cases"]["missing_bounds"]
    return f"""
<header><div class="kicker">HUMAN WORLD MODEL &nbsp; / &nbsp; 79 &nbsp; · &nbsp; CHICAGO</div>
<h1>{p(KOTITLE, ENTITLE)}</h1>
<div class="byline">{p("가상 환자 연구 · 제2형 당뇨병 · 후향적 재분석 · 동료 평가 전 초안", "Virtual patients · Type 2 diabetes · Retrospective reanalysis · Draft before peer review")}</div></header>
<p>{p(f"시카고의 무작위시험에서 개인별 당화혈색소를 예측했다. 12개월에 알던 정보에 18개월 검사값을 더하면 24개월 예측의 평균 절대오차가 {pct} 줄었다. 시작 정보로 중간 검사값을 생성했을 때는 개선 폭이 작고 불확실했다.", f"We predicted individual glycated hemoglobin in a Chicago randomized trial. Adding the month 18 test to information available at month 12 cut mean absolute error at month 24 by {pct}. Simulating that interim test from entry information brought little clear gain.")}</p>
{ranking(d)}
{summary((p("실측 추가로 개선된 인원", "Better with a measured update"), f"{result['entry']['better']} / {q['n']}", p("시작 시점 예측과 비교", "Compared with entry forecasts")), (p("최근값 유지보다 개선된 인원", "Better than the latest test alone"), f"{result['latest']['better']} / {q['n']}", p("나머지 절반은 오차가 커졌다.", "Error grew in the other half.")))}
<p>{p("같은 진료와 인구 특성, 시작 검사 구간 안에서 중간 검사표의 주인만 바꿔 보았다. 모든 검사값을 보존해도 오차가 커졌다. 이번 연구에서 확인할 수 있었던 이점은 새 측정값을 해당 인물의 기록에 더한 데 있었다.", "We then shuffled interim tests within blocks defined by care, demographics and starting HbA1c. Preserving every test value still increased error. The strongest evidence was for a new measurement linked to the person being forecast.")}</p>
<p class="caution">{p("한 시험에서 모형과 정보의 가치를 비교했다. 개인별 치료 효과, 약물 선택 또는 안전성을 판단할 수 없다.", "This single-trial comparison cannot establish individual treatment effects, drug selection or safety.")}</p>
{links(refs())}"""


def design(d):
    u = d["score"]
    f = u["year1"]
    t = u["year2"]
    sizes = [
        f["valid_start"],
        f["valid_midpoint"],
        f["valid_end"],
        t["valid_midpoint"],
        t["valid_end"],
    ]
    names = [
        p("등록", "Enrollment"),
        p("첫 중간 검사", "First midpoint"),
        p("지원 방식 전환", "Switch of care"),
        p("두 번째 중간 검사", "Second midpoint"),
        p("종료", "Final visit"),
    ]
    roles = [
        p("학습 입력", "Training input"),
        p("학습 입력", "Training input"),
        p("학습 목표 및 2년차 시작", "Training target and next entry"),
        p("예측 갱신", "Forecast update"),
        p("최종 평가", "Held-out assessment"),
    ]
    grid = table(
        p("예약 시점마다 관측된 검사 수", "Observed labs at each scheduled visit"),
        [
            p("월", "Month"),
            p("단계", "Visit"),
            "n",
            p("분석에서의 역할", "Analytic role"),
        ],
        [[6 * i, names[i], v, roles[i]] for i, v in enumerate(sizes)],
    )
    return f"""{part(1, "design", "연구 설계", "Design", "지원 방식이 바뀐 뒤의 1년", "The year after care switched")}
<p>{p("시카고에서 제2형 당뇨병이 있는 성인 221명이 약사·건강 코치 지원과 통상 진료를 각 1년씩 받았다. 처음부터 지원을 받도록 배정된 인원은 109명, 나중에 받도록 배정된 인원은 112명이었다. 무작위 배정은 진료 순서에 적용됐다. 추적 검사의 유무는 무작위가 아니다.", "The study enrolled 221 Chicago adults with type 2 diabetes. It randomized 109 to begin with pharmacist and health coach support and 112 to begin with usual care. The groups switched after one year. The order of care was randomized. Availability of follow-up tests was not.")}</p>
{grid}
<h3>{p("시험 참가자 한 명을 예측할 때", "Predicting one participant")}</h3>
<p>{p("처음 1년을 모두 관찰한 174명으로 학습했다. 12개월과 18개월에 모두 검사한 172명에 대해 24개월 예측을 고정했다. 마지막 값도 있는 156명 중 150명이 첫해에도 세 번 모두 검사했다. 각자 예측할 때 자신의 첫해 자료를 학습에서 삭제했다.", "We trained on 174 complete first years and froze forecasts for 172 people with both month 12 and month 18 labs. Of 156 with a final measurement, 150 also had a complete first year. Every forecast excluded that person's entire first year from fitting.")}</p>
<p>{p("모든 모형에서 2년차 시작값, 현재 배정, 등록 특성만 사용하거나 18개월 값 하나를 더했다. 12개월에 알 수 없었던 정보를 추가할 때 예측 시점도 목표로부터 12개월 전에서 6개월 전으로 바뀐다. 다른 지역의 독립 검증은 남아 있다.", "The main models use the starting lab, current assignment and enrollment features, with or without the month 18 result. Adding that measurement shortens the forecast horizon from twelve to six months. This leaves independent geographic validation open.")}</p>
<p class="hint">{p("등록 전 6개월 내 HbA1c가 8% 이상이어야 했지만 등록 검사에서는 44명이 8% 미만이었다. 모두 포함했다. 팬데믹 중에는 일부 자가 검사도 사용했다. 검사 방식과 진료 환경의 변화가 결과에 영향을 줄 수 있다.", "Eligibility used HbA1c of at least 8% in the preceding six months. We retained all 44 whose enrollment test was lower. Some home tests were used during the pandemic. Assay and care conditions may have shifted.")}</p>
</section>"""


def models(d):
    q, m, u = year(d)
    _, prev, g = year(d, 1)

    def at(y, z, k):
        return n((z["error"][k] if k == "example" else y[k])["mae"], 3)

    items = [
        [
            NAMES[k],
            at(prev, g, k),
            at(m, u, k),
            u["error"][k]["within"]
            if k == "example"
            else round(q["n"] * m[k]["within_05"]),
        ]
        for k in NAMES
    ]
    grid = table(
        p(
            "각 연도의 평균 절대오차와 2년차 허용 오차 이내 인원",
            "MAE in each year and second-year count within tolerance",
        ),
        [
            p("예측 방법", "Method"),
            p("1년차 · 174명", "Year 1 · 174"),
            p("2년차 · 156명", "Year 2 · 156"),
            "≤0.5 " + UNITS,
        ],
        items,
    )
    delta = q["mae_differences"]
    return f"""{part(2, "models", "회귀식과 비교 기준", "Models and comparators", "여섯 달 뒤의 정보가 더하는 것", "The information gained in six months")}
<p>{p("시작 모형에 진료 방식, 기간 시작 HbA1c, 나이, 기록된 성별, 체질량지수와 유병기간을 넣었다. 2년차에는 나이와 기간을 1년 늘렸다. 누락된 BMI 8개는 33.8로 채우고 누락 여부도 넣었다. 갱신 모형은 중간 검사를 추가해 별도로 학습했다.", "Entry uses current care, starting HbA1c, age, recorded sex, BMI and duration of diabetes. We advanced age and duration by one year at the switch. A flag marked eight missing BMI values filled with 33.8. We refit a separate update model including the interim lab.")}</p>
{grid}
<p>{p("연속 입력을 정해 둔 단위로 바꾸고 릿지 회귀의 제곱합 벌점을 12로 고정했다. 절편과 진료 계수는 벌점에서 제외했다. 주 비교는 2년차 실측 추가에서 시작 정보의 오차를 뺀 값이다.", "We scaled continuous inputs in fixed units. Ridge fits used a penalty of 12 on the sum-of-squares scale, exempting the intercept and care. The primary contrast subtracts entry error from measured-update error in year two.")}</p>
<div class="eq">Δ MAE = {compare(delta["update-entry"])} {UNITS}</div>
<p class="hint">{p("대괄호는 같은 참가자의 오차를 짝지어 계산한 95% 구간이다. 진료 순서 안에서 5,000회 복원 추출하고, 매번 다시 학습할 때 검증할 인물의 사본을 모두 제외했다. 다른 비교들은 탐색적이다.", "Brackets show a paired 95% percentile interval. We resampled participants 5,000 times within care sequence, refitting and removing every copy of each test person each time. Other comparisons are exploratory.")}</p>
{download("visits", "두 연도별 오차", "Errors by year")}
</section>"""


def simulated(d):
    u = d["synthetic"]["year2"]
    pairs = u["contrasts"]
    a = pairs["example-entry"]
    b = pairs["update-example"]
    rows = [
        [NAMES[k], n(v["median"], 3), n(v["p90"], 3), v["within"]]
        for k, v in u["error"].items()
    ]
    grid = table(
        p(
            "개인의 절대오차 분포 (%p)와 허용 오차 이내 인원",
            "Distribution of absolute errors (pp) and count within tolerance",
        ),
        [
            p("입력", "Inputs"),
            p("중앙값", "Median"),
            p("90백분위", "90th percentile"),
            "≤0.5 " + UNITS,
        ],
        rows,
    )
    return f"""{part(3, "synthetic", "사후 분석 1", "Post-hoc check 1", "예측한 검사값이 실측을 대신할 수 있을까?", "Can a simulated reading replace a test?")}
<p>{p("가상 인물 편집기는 첫 6개월 검사 쌍 195개로 중간 HbA1c를 예측한다. 이 값을 갱신식에 넣는 방법을 시작 모형과 비교했다. 두 단계 모두 검증할 인물을 제외하고 생성 조건에서는 12개월 이후 실측값을 채점할 때만 사용했다. 같은 사람에 대해 진짜 18개월 값을 넣은 결과도 대조했다.", "The editor predicts an interim HbA1c from 195 first-year pairs through month 6. We fed that estimate to the update model. Both fits omitted the person under test. The simulated path used no second-year lab beyond entry. We scored the same people again with their actual month 18 lab.")}</p>
{summary((p("생성 − 시작", "Simulated − entry"), sig(a["difference"]) + " " + UNITS, "95% " + span(a)), (p("실측 − 생성", "Measured − simulated"), sig(b["difference"]) + " " + UNITS, "95% " + span(b)))}
{grid}
<h3>{p("왜 차이가 작았을까?", "Why so little gain from simulation?")}</h3>
<div class="eq">m̂ = Xα &nbsp; · &nbsp; ŷ = Xβ + γ(m̂ − 9) = X(β + γα) − 9γ</div>
<p>{p("중간 검사값을 만드는 식과 갱신식 모두 선형이다. 시작 정보 X가 같으면 두 식을 합쳐도 새 관찰이 생기지 않는다. 두 단계에 쓰인 학습 표본이 다르고, 각 식에 같은 강도의 벌점을 따로 적용하므로 수치는 조금 달라질 수 있다.", "The midpoint and update are both affine in entry features X. Substitution adds no new observation. Predictions may still differ because each stage has its own training sample and we apply the same penalty strength separately at each fit.")}</p>
<p class="hint">{p(f"생성값을 실측값으로 교체하면 {b['better']}명은 개선되고 {b['worse']}명은 나빠졌다. 생성값은 가상 조건을 바꾸는 실험에 유용해도 관찰 근거가 추가되는 것은 아니다.", f"Replacing the simulation with a real reading improved {b['better']} forecasts and worsened {b['worse']}. Simulated inputs can support scenario exploration without supplying new evidence on a person.")}</p>
</section>"""


def shuffled(d):
    data = d["linkage"]["complete"]
    v = data["update"]
    full = v["combined"]

    def bar(key, y):
        x = y["linked_mae"]
        first = y["centroid_minus_linked"]
        second = y["jensen"]
        return f"""<div class="barrow"><span>{RULES[key]} · {y["blocks"]}</span>
            <div class="rail" aria-hidden="true"><i style="width:{100 * x / 1.5:.3f}%"></i><i class="loss" style="width:{100 * first / 1.5:.3f}%"></i><i class="spread" style="width:{100 * second / 1.5:.3f}%"></i></div><b>{n(y["shuffled_mae"], 3)}</b></div>"""

    fig = f"""<figure>{title(2, "보존하는 조건과 묶음 수에 따른 예상 오차 (%p)", "Expected MAE by matching rule and number of blocks (pp)")}
       <div class="legend"><span><i style="background:#126b65"></i>{p("본인", "Own lab")}</span><span><i style="background:#c05826"></i>{p("묶음 평균까지", "To block mean")}</span><span><i style="background:#d69737"></i>{p("섞을 때 더해진 오차", "Further loss from shuffling")}</span></div>
       {"".join(bar(k, v[k]) for k in RULES)}
       <div class="capline">{p("인구 특성은 60세 기준 등록 연령대, 기록된 성별, 자기보고 집단이다. 12개월 HbA1c 구간은 8%, 9%, 10%를 경계로 나눴다.", "Demographics combine enrollment age band (cut at 60), recorded sex and self-identification. Month 12 HbA1c bands use cut points at 8%, 9% and 10%.")}</div></figure>"""
    row = [
        [
            label,
            rate(v[k]["different_reading_fraction"]),
            n(v[k]["centroid_mae"], 3),
            sig(v[k]["shuffled_minus_linked"]),
            n(v[k]["shuffle_sd"], 3),
        ]
        for k, label in RULES.items()
    ]
    table1 = table(
        p(
            "교환 범위를 좁히면 수치가 그대로인 사람도 늘어난다",
            "Tighter matching leaves more values in place",
        ),
        [
            p("조건", "Rule"),
            p("값 변경", "Changed"),
            p("평균 사용¹", "Mean¹"),
            p("추가 오차", "Excess"),
            "SD",
        ],
        row,
    )
    return f"""{part(4, "shuffle", "사후 분석 2", "Post-hoc check 2", "검사값 분포를 고정하고 연결만 바꿨다", "Same lab distribution, different links")}
<p>{p("2년차를 완료한 156명을 조건별로 묶었다. 18개월 검사표를 각 묶음 안에서 독립적으로 균등 재배정했다. 실제 수치와 그 빈도는 그대로다. 개인의 회귀식과 다른 입력은 고정했다.", "We grouped 156 complete second years and uniformly shuffled the month 18 labs within each block, independently across blocks. Every value and frequency stayed in place. Each recipient kept the same coefficients and other inputs.")}</p>
{fig}
{table1}
<p class="hint">{p("¹ 본인을 포함한 묶음 평균으로 예측했을 때의 MAE다. 추가 오차는 섞었을 때의 평균에서 본인 검사를 쓸 때의 오차를 뺀 값이다. 표준편차(SD)는 고정된 표본에서 가능한 재배정 간 변동이다. 규칙별 교환 기회가 달라 조건의 중요도를 비교할 수 없다.", "¹ MAE using the block mean, including the individual. Excess subtracts the linked MAE from expected shuffled MAE. SD describes variation across assignments with this fixed sample. Different opportunities to move records preclude ranking predictors by these penalties.")}</p>
<p>{p(f"세 조건을 모두 보존했을 때 평균 사용으로 {n(full['centroid_minus_linked'], 3)}%p, 무작위 배정으로 {n(full['jensen'], 3)}%p가 더해졌다.", f"With all three conditions fixed, using a block mean added {n(full['centroid_minus_linked'], 3)} pp and random assignment added another {n(full['jensen'], 3)} pp.")}</p>
{download("linkage", "재배정 실험", "Shuffle experiment")}
</section>"""


def bounds(d):
    b = d["cases"]["missing_bounds"]
    a = d["linkage"]["available"]["update"]["combined"]

    def entry(k, label):
        m = b[k]
        return [
            label,
            str(m["scored"]) + " / " + str(m["n"]),
            sig(m["observed"]),
            span(m),
        ]

    rows = [
        entry("entry", p("실측 추가 − 시작", "Update − entry")),
        entry("latest", p("실측 추가 − 최근값", "Update − latest")),
        entry("two_labs", p("실측 추가 − 두 검사", "Update − two labs")),
        entry("fallback", p("중간 누락 시 시작¹", "Fallback¹ − entry")),
        [
            p("교환 − 본인²", "Shuffled − linked²"),
            f"{a['scored']} / {a['pool']}",
            sig(a["shuffled_minus_linked"]),
            span(a),
        ],
    ]
    grid = table(
        p(
            "빠진 결과를 모두 허용한 전체 오차 차이 (%p)",
            "Bounds on the full MAE difference with unrestricted missing outcomes (pp)",
        ),
        [
            p("비교", "Comparison"),
            p("완료 / 대상", "Scored / pool"),
            p("완료자", "Scored"),
            p("가능 범위", "Bounds"),
        ],
        rows,
    )
    return f"""{part(5, "missing", "민감도", "Sensitivity", "마지막 검사가 빠진 16명이 결론을 바꿀까?", "Could 16 missing final labs reverse the result?")}
<p>{p("12개월과 18개월 검사값이 있는 172명 중 16명은 24개월 값이 없었다. 어떤 실제 결과 y를 대입해도 두 예측 p와 q 사이의 절대오차 차이는 예측값 간 거리보다 클 수 없다.", "Of 172 participants with both inputs, 16 lacked a month 24 lab. For any outcome y, the difference between the absolute errors of two forecasts p and q cannot exceed their distance.")}</p>
<div class="eq">−|p − q| ≤ |p − y| − |q − y| ≤ |p − q|</div>
{grid}
<p class="hint">{p("¹ 12개월 값만 있어도 예측한다. 18개월 값이 없으면 시작 예측을 유지한다. ² 172명 전체로 세 조건의 묶음을 다시 만든다. 이때 검사표 후보가 달라져 완료자 오차도 앞 그림과 다르다.", "¹ Use the entry forecast when the interim test is missing. ² Rebuild the combined blocks using all 172. The available donors change, so the excess among the scored differs from the preceding figure.")}</p>
<h3>{p("재배정에서는 기대값을 먼저 계산한다", "Average over possible assignments first")}</h3>
<p>{p("본인 기록의 예측을 p, 교환 후보의 예측을 Q라 하면 기대 추가 오차의 최댓값은 y=p에서 평균 |Q−p|다. 최솟값은 평균 예측과 p의 거리의 음수다. 모든 예측보다 낮거나 높은 y 중 하나가 이 값을 달성한다.", "Write p for the linked forecast and Q for possible replacements. Expected excess is largest at y=p, giving mean |Q−p|. Its minimum is the negative distance between mean Q and p, attained below or above all predictions.")}</p>
<p class="caution">{p("각 결측값을 독립적으로 선택해 양 끝을 달성할 수 있다. 이 범위는 표본 신뢰구간과 의미가 다르다. 시작·중간 검사 중 하나라도 빠진 49명과 외부 기관에는 교환 결과를 일반화할 수 없다.", "Each missing outcome can attain its own extremum. These are finite-sample limits. Sampling uncertainty, the 49 missing at least one input and transfer to a new site remain separate questions.")}</p>
</section>"""


def groupplot(d):
    delta = d["score"]["year2"]["incremental_error_gaps"]
    names = [
        (
            "latino_hispanic-african_american",
            p("라틴계 − 아프리카계", "Latino − African American"),
        ),
        ("female-male", p("여성 − 남성", "Female − male")),
        ("age_ge60-age_lt60", p("60세 이상 − 미만", "60+ − under 60")),
        (
            "program_first-usual_first",
            p("지원 먼저 − 통상 먼저", "Program first − usual first"),
        ),
    ]
    lines = ""
    for k, label in names:
        m = delta[k]
        lo, hi, x = (m[a] for a in ("low", "high", "difference"))
        if max(abs(lo), abs(hi)) > 0.5:
            raise ValueError("Review the axis")
        lines += f'<div class="barrow wide"><span>{label}</span><div class="rail signed" aria-hidden="true"><em style="left:{50 + lo * 100:.4f}%;width:{100 * (hi - lo):.4f}%"></em><i style="left:{50 + x * 100:.4f}%"></i></div><b>{compare(m)}</b></div>'
    return f"""<figure>{title(3, "두 집단의 오차 변화 차이와 95% 구간 (%p)", "Between-group contrasts in error changes with 95% intervals (pp)")}
       {lines}
       <div class="barrow wide"><span></span><div class="tick"><span>−0.5</span><span>0</span><span>+0.5</span></div><span></span></div>
       </figure>"""


def groups(d):
    t = d["score"]["year2"]
    names = {
        "african_american": p("아프리카계 미국인", "African American"),
        "latino_hispanic": p("라틴계·히스패닉계", "Latino / Hispanic"),
        "female": p("여성", "Female"),
        "male": p("남성", "Male"),
        "age_ge60": p("60세 이상", "60 or older"),
        "age_lt60": p("60세 미만", "Under 60"),
        "program_first": p("지원 먼저", "Program first"),
        "usual_first": p("통상 진료 먼저", "Usual care first"),
    }
    rows = []
    for k, label in names.items():
        v = t["strata"][k]
        rows.append(
            [
                label,
                f"{v['complete']} / {v['baseline_n']}",
                n(v["entry_mae"], 3),
                n(v["update_mae"], 3),
                sig(v["update_minus_entry"]["difference"]),
            ]
        )
    grid = table(
        p(
            "2년차에 검사를 추가한 뒤의 평균 절대오차 변화 (%p)",
            "Year 2 change in MAE after adding the lab (pp)",
        ),
        [
            p("집단", "Group"),
            p("완료 / 등록", "Scored / enrolled"),
            p("시작", "Entry"),
            p("갱신", "Update"),
            p("변화", "Change"),
        ],
        rows,
    )
    return f"""{part(6, "groups", "하위집단", "Subgroups", "어느 집단이 더 나아졌다고 말할 수 있을까?", "Can we tell who gained more?")}
<p>{p("같은 사람의 두 오차를 먼저 뺐다. 음수면 중간 실측값이 도움이 됐다. 그다음 두 집단 간 차이를 직접 비교했다. 표의 행은 서로 겹치므로 인원을 합하지 않는다.", "We first subtracted errors within each person. Negative values favor the additional lab. We then compared these changes directly between groups. Rows overlap and cannot be summed.")}</p>
{grid}
{groupplot(d)}
<p class="hint">{p("네 구간 모두 0을 포함했다. 한 집단에서만 0을 제외하더라도 두 집단의 효과가 다르다는 뜻은 아니다. 연구의 자기보고 분류는 오차 분석에만 사용했다. 다중 비교, 누락, 작은 표본 때문에 공정성이나 생물학적 차이를 판단할 수 없다.", "All four contrasts included zero. An interval excluding zero in only one subgroup cannot establish a difference. We excluded self-identification from the predictors. Multiplicity, attrition and small samples limit any conclusion about fairness or biology.")}</p>
{download("groups", "완전 사례 15명 이상인 교차 집단", "Overlapping groups with at least 15 complete cases")}
</section>"""


def effects(d):
    q, m, _ = year(d)
    tail = d["cases"]["error_shape"]["all"]["absolute"]
    row = []
    for k in ("update", "latest", "two_labs"):
        v = tail[k]
        row.append(
            [
                NAMES[k],
                n(m[k]["mae"], 3),
                n(v["median"], 3),
                n(m[k]["rmse"], 3),
                rate(v["within"]["0.5"]),
                rate(v["within"]["1.0"]),
            ]
        )
    grid = table(
        p(
            "2년차 156명의 오차 (%p)와 기준 이내 비율",
            "Errors in pp and proportions within tolerance for 156 second years",
        ),
        [p("방법", "Method"), "MAE", p("중앙값", "Median"), "RMSE", "≤0.5", "≤1.0"],
        row,
    )
    grid2 = table(
        p(
            "기존 논문 표 2의 보정된 평균 HbA1c 재현",
            "Reproduction of adjusted mean HbA1c in the original Table 2",
        ),
        [
            p("기간", "Period"),
            "n",
            p("검사 수", "Tests"),
            p("지원", "Program"),
            p("통상", "Usual"),
            p("차이", "Gap"),
        ],
        [
            [
                label,
                r["n"],
                r["measurements"],
                n(r["means_se"][0][0]),
                n(r["means_se"][1][0]),
                sig(r["program_minus_usual"], 2),
            ]
            for label, r in zip(
                [p("1년차", "Year 1"), p("2년차", "Year 2"), p("통합", "Pooled")],
                d["cases"]["publication"].values(),
                strict=True,
            )
        ],
    )
    delta = q["mae_differences"]["update-latest"]
    return f"""{part(7, "metric", "판단 기준", "Choice of endpoint", "작은 오차와 큰 오차 중 무엇을 줄일까?", "Which errors should shrink?")}
<p>{p(f"중간 실측값을 그대로 유지하는 것에 비해 갱신 모형의 평균 절대오차 차이는 {compare(delta)}%p였다. 제곱오차에 큰 비중을 두면 갱신이 유리해 보이지만 0.5%p 이내로 맞힌 비율은 최근값 유지가 더 높았다.", f"Measured update minus carrying the latest reading forward gave an MAE difference of {compare(delta)} pp. Squared error favored updating, while carrying forward put more people within 0.5 pp.")}</p>
{grid}
<p class="hint">{p("RMSE는 평균제곱오차의 제곱근이다. 시작과 중간 수준이 1%p 이상 달라진 62명에게서 갱신 시 MAE가 1.404에서 1.002로 줄었다. 나머지 94명에서는 0.977에서 0.918로 줄었다. 결과 확인 후 나눈 구간이다.", "RMSE is the square root of mean squared error. When tests differed by at least 1 pp, updating reduced MAE from 1.404 to 1.002 in 62 people. Among the other 94 it went from 0.977 to 0.918. This split was chosen after scoring.")}</p>
<h3>{p("진료 프로그램의 평균 효과는 다른 질문이다", "Average program effects ask a different question")}</h3>
{grid2}
<p>{p("논문은 반복 추적한 수준을 혼합모형으로 비교했다. 공개 연구의 설계에 따라 시점, 기관, 성별, 자기보고 집단, 보험과 나이를 보정해 세 차이를 재현했다. 이 계산에는 추적 결과가 들어간다. 보정 계수는 개인 예측에 사용하지 않았다.", "The article compared repeated follow-up levels with a mixed model. We reproduced all three contrasts with covariates for visit, site, sex, self-identification, insurance and age, adding year for pooled analysis. This fit used outcomes and supplied no coefficients to the forecasts.")}</p>
</section>"""


def related(d):
    q, _, _ = year(d)
    c = q["mae_differences"]
    return f"""{part(8, "limits", "선행연구와 한계", "Context and limitations", "어떤 개인 정보가 더 필요할까?", "Which personal information is worth collecting?")}
<p>{p("Chandra 등은 핀란드의 약물 시작 후 첫 추적 HbA1c를 더해 혈당 변화를 예측했다. 추적 모형은 80~365일 사이 검사가 두 번 이상 있는 사람으로 제한했다. 여기서는 같은 156명의 동일한 목표값을 두고 예측 방법만 바꿨다.", "Chandra and colleagues in Finland added the first HbA1c after starting medication to predict change. Their follow-up models required at least two tests during days 80–365. Here we held the 156 people and their targets fixed across methods.")}</p>
<p>{p("Garg 등은 설포닐우레아 치료를 시작한 7,557명에서 여러 기계학습법이 선형 회귀보다 일관되게 낫다는 근거를 얻지 못했다. MacLellan 등의 가상 임상시험은 치료군 간 차이를 재현했다. 두 연구는 개별 검사 예측과 치료군 비교가 서로 다른 검증을 요구한다는 배경을 제공한다.", "Garg and colleagues found no consistent advantage over linear regression across several algorithms in 7,557 people starting sulfonylureas. MacLellan and colleagues emulated treatment-group contrasts with virtual patients. Forecasting a laboratory value and reproducing an arm contrast call for distinct tests.")}</p>
<h3>{p("이 자료에서 변수를 추가한 결과", "Adding features in the Chicago data")}</h3>
<p>{p(f"시작 검사와 진료 방식에 연령, 성별, BMI, 유병기간을 더한 MAE 변화는 {compare(c['entry-start_fit'])}%p였다. 갱신 모형에 등록 당시 자기보고 복약과 식사 및 운동을 추가한 변화는 {compare(c['context-update'])}%p였다.", f"Adding age, sex, BMI and disease duration to the starting test and care changed MAE by {compare(c['entry-start_fit'])} pp. Adding reported adherence, diet and exercise at enrollment to the update changed it by {compare(c['context-update'])} pp.")}</p>
<p>{p("첫해의 검증 잔차로 구한 90% 목표 범위는 두 번째 해에 139/156명을 포함했다. 반폭은 평균 2.06%p였다. 이전 프로그램의 영향이 남아 있을 수 있고, 기간 간 오차 분포가 같다는 보장도 없다.", "A nominal 90% envelope from nested first-year deletions covered 139 of 156 second-year outcomes. Its mean half-width was 2.06 pp. Earlier care may have carryover effects and residual distributions may shift across periods.")}</p>
<p class="caution">{p("다음 검증에서는 독립 기관의 반복 검사를 사용하고 최신값 유지와 비교할 평가지표를 미리 정해야 한다. 개인별 약효와 임상시험의 성공 여부는 이 분석으로 판단할 수 없다.", "An independent site with repeated tests and a prespecified metric against carrying forward is needed next. This analysis cannot determine personal drug effects or clinical trial success.")}</p></section>"""


def sources(d):
    def commit(sha):
        return f'<a href="{BASE}/commit/{sha}">{sha[:8]}</a>'

    def doi(key, label):
        return f'<a href="https://doi.org/{key}">{label}</a>'

    def doc(key, label):
        return f'<a href="{ROOT}EXPOSURE_COHORT_CHICAGO{key}.md">{label}</a>'

    return f"""{part(9, "sources", "재현 기록", "Reproduction", "어떤 분석을 언제 고정했나", "What was fixed before scoring?")}
<p>{p("이미 발표된 공개 시험이다. 연구 방법과 기초 특성을 확인한 뒤 자체 예측 분석 계획을 고정했다. 이후 18개월까지 읽고 예측 요약을 기록한 다음 24개월 값을 채점했다. 생성값, 기록 교환, 결측 범위, 오차 분포와 원 논문 재현은 사후 분석이다.", "The underlying trial was already public. We read the study methods and baseline information, froze our analysis, read through month 18 and locked aggregate forecasts before scoring month 24. Simulated readings, permutations, missingness bounds, error profiles and publication checks came later.")}</p>
<h3>{p("자료와 관련 문헌", "Data and related work")}</h3>
<ol class="refs">
<li>{doi(d["plan"]["article"], "Gerber et al. (2023)")} · JAMA Network Open · {old.trial("NCT02990299")}</li>
<li>{doi(d["plan"]["data"], "Lisa Sharp et al. (2023)")} · UIC INDIGO v1 · {p("원자료 저작권은 원저자에게 있다. 배포본 설명서의 이용 조건에 따라 집계했다.", "Records remain in copyright. Aggregate analysis uses the release README terms.")}</li>
<li>{doi("10.2147/clep.s505966", "Chandra et al. (2025)")} · Clin Epidemiol · {p("첫 추적 검사", "First follow-up lab")}</li>
<li>{doi("10.2196/82635", "Garg et al. (2026)")} · JMIR Diabetes · {p("모형 비교", "Model comparison")}</li>
<li>{doi("10.1371/journal.pdig.0000927", "MacLellan et al. (2025)")} · PLOS Digital Health · {p("가상 시험", "Trial emulation")}</li>
<li>{doi("10.1136/bmj-2023-078378", "Collins et al. (2024)")} · TRIPOD+AI · {doi("10.1136/bmj.q902", p("소속 정정", "Affiliation correction"))}</li>
</ol>
<h3>{p("예측과 검증 순서", "Analysis sequence")}</h3>
<p class="refs">{doc("_PLAN", p("계획", "Plan"))} {commit(tables.PLAN)} → {doc("_LOCK", p("예측", "Forecast"))} {commit(tables.FORECAST)} → {doc("", p("채점", "Score"))} {commit(tables.RESULT)}<br>
{p("생성값", "Simulated lab")} {commit(tables.EXAMPLE)} · {p("교환 실험", "Shuffle")} {commit(tables.SWAP)} · <a href="{ROOT}cohort_chicago_linkage_verify.py">{p("수치 재검산", "Numerical check")}</a><br>
<a href="{ROOT}cohort_records_tables.py">{p("집계표 생성", "Build CSVs")}</a> · <a href="{ROOT}cohort_records_paper.py">{p("문서 생성", "Render report")}</a> · <a href="{BASE}/tree/main/src/human_worldmodel/trials">{p("모형 코드", "Model code")}</a></p>
<p class="hint">{p("교환 실험은 묶음별 오차 행렬의 행 평균으로 기대 오차를 구했다. 별도 최소제곱 계산과 무작위 배정 40,960회로 대조했다. 세 조건을 보존한 결과는 수식 1.19928, 반복 실험 1.19957%p였다. 온라인 문서에서 원자료 없이 집계 CSV 세 개를 저장할 수 있다.", "For each block we averaged rows of its loss matrix. A separate least squares solver and 40,960 shuffles gave 1.19957 pp with all three conditions fixed, versus 1.19928 analytically. The online version offers three CSVs of aggregates without individual records.")}</p>
{links(refs())}
</section>"""


def render():
    x = tables.read()
    contents = "".join(
        f(x)
        for f in (
            lead,
            design,
            models,
            simulated,
            shuffled,
            bounds,
            groups,
            effects,
            related,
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
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/trial/visits">Human World Model · 3D ↗</a></footer>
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
        raise ValueError("Stale linkage report")
    print(PAGE.name, len(page.encode()))
