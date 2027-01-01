"""Render a bilingual, script-free analysis of the paired tracer experiments."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

if __package__:
    from . import activity_change_paper as a
else:
    import activity_change_paper as a

p, n, table, section, links = a.p, a.n, a.table, a.section, a.linkset
SITE, BASE = a.SITE, a.BASE
HERE = Path(__file__).parent
PAGE = a.PAGE.with_name("tracer-pet.html")
ROOT = BASE + "/blob/main/tools/evidence/"
ROUTE = "/exposure/pet"
STYLE = """
main{max-width:1010px;margin:auto}
header{padding-top:32px}
.byline,.hint,.refs{font-size:.88rem;color:#425d62}
.summary>div:first-child{color:var(--orange);background:#f6e6db;border-color:var(--orange)}
.summary>div:first-child b{color:var(--orange)}
.summary>div:nth-child(2){background:#e2ebf2;border-color:#2a5879}
.summary>div:nth-child(2) b{color:#2a5879}
.trace{margin-block:14px;padding:18px 24px}
.trace figcaption,.trace .guide{display:block}
.stripes{display:grid;grid-template-columns:minmax(90px,1fr) minmax(0,4fr) minmax(62px,.66fr);gap:9px 16px;align-items:center;margin:14px 0 10px;font-size:.89rem}
.stripes b{text-align:right}
.stripes i{display:block;position:relative;height:15px;background:linear-gradient(to right,#f1f2ed 0 49.9%,#8c9c99 49.9% 50.1%,#f1f2ed 50.1%)}
.stripes i:before{content:"";position:absolute;top:0;height:100%;width:var(--length);left:var(--start);background:var(--fill);border-radius:2px}
.stripes .count{display:grid;grid-template-columns:repeat(10,1fr);gap:4px}
.count i{background:var(--teal)}.count i.worse{background:var(--orange)}
.count i:before{display:none}
.equation{padding:.78em 1em;background:#e8eeeb;font:normal 1.24rem/1.36 Georgia,serif;text-align:center;letter-spacing:.025em}
.recap{display:flex;flex-wrap:wrap;font-size:.92em;gap:6px 17px}
.caution{border-left:3px solid var(--orange);padding:10px 16px;background:#f6e9de}
.part{padding:28px 0}
#pool th{white-space:normal}
@media(max-width:720px){
 .stripes{font-size:.8rem;grid-template-columns:minmax(66px,1fr) 2.7fr 58px;gap:8px}
 .trace{padding:12px}.count{gap:2px}.stripes i{height:12px}
 .stripes .count{gap:2px}header{padding-top:24px}
 .summary div{grid-template-columns:113px 1fr}
 .part{padding-block:20px}
}
@media(max-width:435px){
 .stripes{font-size:.755rem;gap:8px 6px}
 .stripes .count{gap:1.6px}
 .trace{padding:10px}.byline,.hint,.refs{font-size:.85em}
 .part h2{font-size:1.37rem}.equation{font-size:1.01rem}
}
@media print{
 :root{font-size:10.25pt;line-height:1.41} .part{padding:12px 0 0}
 h3{margin-top:12px}header{padding-top:6px}header p{font-size:1.09em}
 .linkset,.recap{display:none} .trace{padding:12px 16px;margin-block:12px}
 .stripes{gap:7px 10px}.stripes i{height:11px}
 .refs{line-height:1.5}
 .byline,.hint,.refs{font-size:.92em}
 .refs li{padding:3px 0} .summary small{font-size:.88em}
 .equation{padding:.5em} h1{font-size:2.45rem}
 #pool table{font-size:8.8pt}
}
"""
REGIONS = {
    "blood": p("혈액", "Blood"),
    "liver": p("간", "Liver"),
    "kidney": p("신장", "Kidneys"),
    "spleen": p("비장", "Spleen"),
    "myocardium": p("심근", "Heart wall"),
    "pancreas": p("췌장", "Pancreas"),
    "brain": p("뇌", "Brain"),
    "muscle": p("골격근", "Muscle"),
    "tissues": p("7개 조직", "7 tissues"),
}
REFS = [
    (
        "Marie et al. (2025)",
        "10.1016/j.apsb.2025.03.030",
        "원 연구와 보충표 S1. 개인별 변화를 집계하고 예측을 평가했다.",
        "Original scans and Table S1. Adapted into paired summaries and prediction scores.",
    ),
    (
        "Comin et al. (2025)",
        "10.1007/s40262-025-01562-9",
        "같은 연구의 시간별 PET 약동학 모형.",
        "Kinetic modeling on the same study.",
    ),
    (
        "Hellman et al. (2025)",
        "10.1186/s13550-025-01348-x",
        "일부 같은 자료의 네트워크 분석.",
        "Network analysis with overlapping scans.",
    ),
    (
        "Alejandro et al. (2026)",
        "10.5281/zenodo.18480677",
        "간 용적 계수 FVli의 출처. 약물별 계수는 가져오지 않았다.",
        "Source of the liver volume coefficient FVli. No drug-specific rate was transferred.",
    ),
    (
        "Gomes et al. (2026)",
        "10.1080/25310429.2026.2640663",
        "항결핵제와 당뇨병 약물의 상호작용 연구 범위와 한계.",
        "Scoping review of antidiabetic and tuberculosis drug interactions.",
    ),
    (
        "Geist et al. (2026)",
        "10.1016/j.molmet.2026.102477",
        "신장 신호와 소변 수치를 다룬 별도 연구. 이 분석의 검증 자료에서 제외했다.",
        "Separate renal PET and urinary measurements. Excluded from validation here.",
    ),
]


def read():
    raw, work, check = [
        json.loads((HERE / (k + ".json")).read_text(encoding="utf-8"))
        for k in ("exposure_pet", "exposure_pet_pooling", "summary_bounds")
    ]
    if (
        raw["archive"] != work["sha256"]
        or raw["source"] != work["doi"]
        or raw["source"] != REFS[0][1]
    ):
        raise ValueError("Unmatched tracer cohorts")
    if check["doi"] != REFS[-1][1]:
        raise ValueError("Separate renal study expected")
    if raw["passes"] != {"label_budget": False, "replace_liver": True} or any(
        work[z]["pass"] for z in ("baseline", "given_blood")
    ):
        raise ValueError("Update the conclusions before publication")
    return raw, work, check


def pct(x, dec=1):
    return n(x, dec, True) + "%"


def stripe_chart(raw):
    bars = []
    for r, z in raw["observed"].items():
        y = z["change_pct"]
        color = "var(--orange)" if y > 0 else "#33698e"
        bars.append(
            f"""<span>{REGIONS[r]}</span><i aria-hidden="true" style="--fill:{color};--length:{abs(y):.3f}%;--start:{min(50, 50 + y):.3f}%"></i><b>{pct(y)}</b>"""
        )
    return f"""<figure class="trace"><figcaption>{p("평균 변화율 · 리팜피신 전처리 유무", "Mean change with rifampicin pretreatment")}</figcaption>
    <div class="stripes">{"".join(bars)}</div><small class="guide">{p("왼쪽은 감소, 오른쪽은 증가다. 가운데는 0%, 양 끝은 ±50%다. 촬영 시작부터 30분까지의 표준섭취계수 적분값을 비교했다. 뇌는 9쌍, 다른 부위는 각각 10쌍이다.", "Left indicates a decrease, right an increase. The axis spans −50% to +50%, centered at zero. Each area integrates standardized uptake over 0–30 min. Nine brain pairs and ten pairs per other site.")}</small></figure>"""


def introduction(d, u):
    b, l = d["observed"]["blood"], d["observed"]["liver"]
    source = u["error_sources"]
    bad = sum(v["worse"] for v in source.values())
    total = sum(v["n"] for v in source.values())
    cards = [
        (pct(b["change_pct"]), p("혈액의 평균 변화율", "Mean blood change")),
        (pct(l["change_pct"]), p("간의 평균 변화율", "Mean liver change")),
        (
            f"{bad} / {total}",
            p(
                "혈액 실측값을 썼을 때 오차가 커진 경우",
                "Tissue estimates that got worse given measured blood",
            ),
        ),
    ]
    return f"""
    <header><div class="kicker">HUMAN WORLD MODEL &nbsp; / &nbsp; {p("연구 초안 71", "RESEARCH DRAFT 71")}</div>
    <h1>{p("혈액과 간의 신호가 엇갈릴 때", "When blood rises and liver falls")}</h1>
    <p>{p("리팜피신으로 간 흡수가 억제된 조건에서 [¹¹C]글리부리드의 혈액 PET 신호는 10명 중 9명에서 늘었다. 간 신호는 10명 모두에서 줄었다. 두 번째 혈액 신호를 정확히 알려 주면 장기별 예측도 항상 좋아질까?", "With hepatic uptake inhibited by rifampicin, the blood PET signal of [¹¹C]glyburide rose in nine of ten volunteers. Liver signal fell in all ten. Does supplying the measured second blood signal always improve organ estimates?")}</p>
    <div class="summary">{"".join(f"<div><b>{m}</b><small>{v}</small></div>" for m, v in cards)}</div>
    <div class="byline">{p("AI 보조 후향 분석 · 미투고 · 동료 심사 전. 동일한 10명에서 여러 조직을 비교했다. 개인의 진단·투약·병용 판단에 적합하지 않다.", "AI-assisted retrospective analysis · Unsubmitted and unreviewed. These are repeated comparisons in ten people. Unsuitable for diagnosis, dosing or decisions about combining medicines.")}</div>
    {links([(ROUTE, "첫 검사로 예측하기", "First visit in 3D"), (ROUTE + "/blood", "두 번째 혈액 실측값 반영", "Reveal blood in 3D")])}</header>
    {stripe_chart(d)}
    <h3>{p("관측한 것과 추정할 것", "What the scans can tell us")}</h3>
    <p>{p("Marie 등의 연구는 같은 사람에게서 기준 조건과 리팜피신 전처리 조건의 추적자 신호를 측정했다. 간으로 옮기는 수송이 줄면 혈액에 더 오래 남을 수 있다. 전신의 모든 조직이 혈액과 같은 비율로 변한다고 가정하면 간의 변화 방향부터 틀린다.", "Marie and colleagues measured the tracer under baseline and pretreatment conditions in the same people. Less transport into the liver can leave more tracer in blood. Scaling every tissue in proportion to blood then gets the direction wrong in the liver.")}</p>
    <p class="hint">{p("영상의 혈액 신호는 좌심실과 대동맥에서 얻었다. 조직 신호에는 국소 혈액도 섞인다. 이 값으로 정맥 혈장의 원약물 농도나 치료 효과를 알 수 없다.", "The blood signal comes from left ventricular and aortic images. Local blood also contributes to tissue signal. These measurements cannot establish venous parent concentrations or clinical effects.")}</p>
    <div class="recap">{"".join(f'<a href="#{k}">{v} ↓</a>' for k, v in [("areas", p("원자료", "Areas")), ("models", p("추정", "Models")), ("cancellation", p("오차 상쇄", "Cancellation")), ("pool", p("학습", "Learning")), ("sources", p("재현", "Reproduction"))])}</div>"""


def areas(d):
    entries = d["observed"]
    head = [
        p("부위", "Site"),
        "n",
        p("첫 면적", "First"),
        p("두 번째", "Second"),
        p("변화", "Change"),
        "SD",
        p("증가", "Rises"),
    ]
    rows = [
        [
            REGIONS[k],
            r["n"],
            n(r["baseline"]),
            n(r["followup"]),
            pct(r["change_pct"]),
            n(r["sd_pct"], 1),
            r["increase"],
        ]
        for k, r in entries.items()
    ]
    b = entries["blood"]
    k = entries["liver"]["partition"]
    ratio = pct(100 * (b["followup"] / b["baseline"] - 1))
    tab = table(
        p("쌍을 이룬 검사만 사용한 결과", "Only complete pairs at each site"),
        head,
        rows,
    )
    return f"""
    {section("areas", 1, p("관측", "OBSERVATIONS"), p("개인별 비율을 먼저 계산했다", "The order of averaging matters"))}
    <p>{p("보충표 S1에는 건강한 참가자 16명의 영상 26건이 있다. 두 조건에서 모두 촬영한 10명만 남겼다. 기준 검사만 있는 6명은 학습에서도 제외했다. 추적자 신호는 방사성 붕괴를 보정했다.", "Table S1 contains 26 scans of 16 healthy volunteers. We kept ten with both visits and excluded six baseline-only volunteers even from training. The tracer signal was corrected for physical decay.")}</p>
    {tab}
    <p class="hint">{p("면적은 표준섭취계수의 시간 적분(SUV·min)이다. SD는 각 참가자의 변화율에 대한 표본표준편차로 단위는 %p다. 증가는 두 번째 면적이 더 큰 사람 수다.", "Area integrates standardized uptake value (SUV·min). SD is the sample standard deviation of individual percentage changes in percentage points. Rises count people with a larger second area.")}</p>
    <h3>{p("평균의 비와 비의 평균", "Ratio of means or mean of ratios?")}</h3>
    <p>{p(f"혈액 면적의 두 평균을 나누면 {n(b['followup'])} / {n(b['baseline'])}로 변화율은 {ratio}다. 사람마다 두 검사의 비를 구한 뒤 평균하면 {pct(b['change_pct'])}다. 첫 계산은 처음 수치가 큰 사람에게 더 많은 비중을 둔다.", f"Dividing mean blood areas gives {n(b['followup'])} / {n(b['baseline'])}, a change of {ratio}. Averaging each person’s proportional change gives {pct(b['change_pct'])}. The former gives more weight to people with a larger first value.")}</p>
    <h3>{p("혈액에 비해 조직에 얼마나 쌓였나", "Partition relative to blood")}</h3>
    <p class="equation">K = T / B &nbsp; &nbsp; T = B × K</p>
    <p>{p(f"한 검사의 조직 면적 T를 같은 검사의 혈액 면적 B로 나눈 값을 분배비 K로 정의했다. 간의 평균 K는 {n(k['baseline'], 3)}에서 {n(k['followup'], 3)}로 줄었다. 혈액이 늘어도 이 비율이 충분히 떨어지면 간의 신호가 줄어든다.", f"K is the ratio of tissue area T to blood area B on the same scan. Mean liver K fell from {n(k['baseline'], 3)} to {n(k['followup'], 3)}. A sufficient fall in K can lower the liver signal even as blood rises.")}</p>
    <p class="side">{p("30분 적분비는 평형 분배계수와 다를 수 있다. 간 흡수 감소와 유효 유출률 변화는 서로 다른 모형에서 같은 관측을 설명할 수 있다. 두 면적만으로 개별 수송 속도를 식별할 수 없다.", "A 30 min area ratio may differ from an equilibrium partition coefficient. Reduced hepatic uptake or a change in effective outflow can explain observations in different kinetic models. Two areas cannot identify individual transport rates.")}</p>
    </section>"""


def models(d):
    q = d["scores"]
    rows = [
        ("unchanged", p("첫 면적 유지", "Carry first")),
        ("second_mean", p("다른 사람의 기하평균", "Group mean")),
        ("paired_change", p("면적별 변화율", "Paired change")),
        ("blood_change", p("혈액 비율 일괄 적용", "Blood scaling")),
        ("label_budget", p("추적자 수지", "Label budget")),
        ("same_partition", p("첫 K 유지", "Keep first K")),
        ("replace_liver", p("간 K만 갱신", "Liver K only")),
        ("pool_partition", p("모든 K 갱신", "Pool all K")),
        ("change_partition", p("K 변화율", "Paired K")),
    ]
    head = [
        p("추정법", "Estimator"),
        REGIONS["blood"],
        REGIONS["liver"],
        REGIONS["tissues"],
        p("간 MAE", "Liver MAE"),
        p("방향", "Sign"),
    ]

    def panel(title, items):
        values = []
        for method, label in items:
            s = q[method]
            values.append(
                [
                    label,
                    *[
                        n(s[r]["factor"], 3) if r in s else p("입력", "Input")
                        for r in ("blood", "liver", "tissues")
                    ],
                    n(s["liver"]["mae"]),
                    f"{s['liver']['correct']}/10",
                ]
            )
        return table(title, head, values)

    old, update = q["same_partition"]["liver"], q["replace_liver"]["liver"]
    b = d["budgets"][0]
    return f"""
    {section("models", 2, p("검증", "VALIDATION"), p("두 번째 검사에서 무엇을 알려 줬나", "What was revealed at the second visit?"))}
    <p>{p("매번 한 사람의 두 검사 전체를 학습에서 뺐다. 나머지 사람들의 수준 또는 변화 비율을 기하평균했다. 평가 대상자의 첫 면적과 필요한 경우 두 번째 혈액 면적만 입력했다.", "Each fit held out both scans and every tissue of one person. We learned geometric means of levels or paired ratios from the others. At prediction time we supplied the first areas and, where indicated, the second blood area.")}</p>
    {panel(p("A · 두 번째 검사를 모두 가림", "A · All follow-up areas withheld"), rows[:5])}
    <p class="hint">{p("혈액·간·7개 조직 열은 오차 배수다. 개인별 |ln(추정/관측)|을 평균한 뒤 지수로 되돌린다. 7개 조직은 로그 척도에서 같은 비중이다. 1에 가까울수록 좋다. MAE는 평균 절대오차(SUV·min), 방향은 간의 증감이 맞은 수다.", "Blood, liver and tissue columns show exp(mean |ln(estimate / observation)|), best at 1. The seven tissues have equal weight on the log scale. MAE uses SUV·min. Sign counts correct directions of liver change.")}</p>
    <p>{p(f"추적자 수지는 간 용적 21 mL/kg과 1분간의 균일 유입을 가정한다. 30분간 표지 손실이 없다면 누적 총량은 29.5분이다. 간 이외의 분포 계수를 고정하고 간 K만 바꿨다. 관측된 혈액·간 면적을 대입하면 수지가 평균 절대값으로 {n(b['measured_followup_budget_mae_min'])}분 어긋났다.", f"The budget assumes 21 mL/kg liver volume and uniform input over one minute. No label loss gives 29.5 integrated minutes by 30 min. We fixed the non-liver coefficient and updated liver K. Inserting measured blood and liver areas left a mean absolute discrepancy of {n(b['measured_followup_budget_mae_min'])} min.")}</p>
    {panel(p("B · 두 번째 혈액 면적을 제공", "B · Second blood area supplied"), rows[5:])}
    <p>{p(f"첫 K를 유지하면 간 오차가 {n(old['factor'], 3)}배였다. 간에만 다른 참가자의 두 번째 K를 적용하면 {n(update['factor'], 3)}배로 낮아졌다. 7개 조직의 오차 배수도 한 명씩 더 제외한 모든 반복에서 낮아졌다.", f"Keeping first K gave a liver factor of {n(old['factor'], 3)}. Updating just liver with the others’ follow-up K reduced it to {n(update['factor'], 3)}. The seven-tissue factor also improved in every leave-one-more-out refit.")}</p>
    <p class="caution">{p("첫 검사만으로 추적자 수지를 적용한 비교는 사전에 정한 기준을 넘지 못했다. 두 번째 혈액 실측값을 쓴 간 K 갱신은 비교 기준을 통과했다. 이때 혈액은 입력이므로 혈액 예측으로 채점하지 않았다.", "The baseline-only budget missed its specified criterion. Conditional liver replacement passed its comparisons. With blood supplied, the blood signal itself receives no prediction score.")}</p>
    </section>"""


def cancellation(u):
    summary = u["error_sources"]
    bad = sum(r["worse"] for r in summary.values())
    good = sum(r["better"] for r in summary.values())
    opposite = sum(r["opposed"] for r in summary.values())
    bars = []
    rows = []
    for k, row in summary.items():
        items = "<i></i>" * row["better"] + '<i class="worse"></i>' * row["worse"]
        bars.append(
            f"""<span>{REGIONS[k]}</span><div class="count" aria-hidden="true">{items}</div><b>{row["better"]} / {row["worse"]}</b>"""
        )
        rows.append(
            [
                REGIONS[k],
                *[
                    n(row[x], 4, x == "cross")
                    for x in ("blood_sq", "partition_sq", "cross", "error_sq")
                ],
            ]
        )
    tab = table(
        p(
            "쌍별로 먼저 계산한 뒤 부위별로 평균",
            "Component means after squaring within each pair",
        ),
        [p("부위", "Site"), "b²", "k²", "2bk", "e²"],
        rows,
    )
    return f"""
    {section("cancellation", 3, p("오차 분석", "ERROR ANALYSIS"), p(f"혈액 실측값을 쓰자 {bad}건에서 오차가 커졌다", f"Measured blood made {bad} estimates worse"))}
    <p>{p("추적자 수지에서 두 번째 혈액 면적만 실제 값으로 바꾸면 간 K만 갱신한 모형이 된다. 두 계산의 조직 분배비는 완전히 같다. 이를 모든 쌍에서 확인하고 혈액 정보가 바꾼 오차를 셌다.", "Replace just the budget’s second blood area with the measured value. This gives exactly the liver-only update, with identical tissue partitions. We verified that identity in every pair and counted changes in absolute log error.")}</p>
    <figure class="trace"><figcaption>{p("혈액 실측값을 반영한 뒤 개선·악화 건수", "When the blood input helped or hurt")}</figcaption>
    <div class="stripes">{"".join(bars)}</div>
    <small>{p(f"녹색은 개선 {good}건, 주황은 악화 {bad}건이다. 오른쪽 숫자도 같은 순서다. 칸은 수를 나타내며 행마다 같은 사람을 가리키지 않는다.", f"Green counts {good} improvements and orange {bad} deteriorations. The numbers give the same split. Positions count observations and do not align people across rows.")}</small></figure>
    <p class="equation">e = b + k &nbsp; &nbsp; e² − k² = b² + 2bk</p>
    <p>{p("b는 혈액, k는 분배비, e는 조직 면적의 로그 오차다. 모두 ln(추정/관측)이다. 혈액 면적에 실측값을 쓰면 e가 k로 바뀐다. 두 오차의 부호가 반대이고 2bk가 −b²보다 작으면 원래 있던 상쇄 효과가 사라지면서 오차가 커진다.", "Let b, k and e denote ln(estimate / observation) for blood, partition and tissue area. Giving the model blood changes e to k. With opposite signs and 2bk below −b², removing the blood error also removes cancellation, increasing the remaining error.")}</p>
    {tab}
    <p>{p(f"부호가 반대인 {opposite}건 중 {bad}건에서 위 조건이 성립했다. 뇌는 한 쌍이 빠져 혈액 오차의 평균도 달라졌다. 같은 검사의 혈액 면적이 각 분배비 계산에도 들어가므로 교차항을 생물학적 작용으로 단정할 수 없다.", f"The inequality held in {bad} of {opposite} comparisons with opposite signs. One missing brain pair also changes the average blood error for that row. The same blood area enters each measured partition. The cross term cannot establish a biological interaction.")}</p>
    </section>"""


def pool(u):
    b, g = u["baseline"], u["given_blood"]
    shared = g["scores"]["shared"]["liver"]["weight"]
    rows = []
    for key, label in [
        ("mean", p("집단 평균", "Group mean")),
        ("paired", p("변화율", "Paired change")),
        ("half", p("절반", "Half")),
        ("shared", p("공통 학습", "Shared fit")),
        ("site", p("조직별 학습", "Site fits")),
    ]:
        rows.append(
            [
                label,
                *[n(q["scores"][key]["tissues"]["factor"], 5) for q in (b, g)],
                n(g["scores"][key]["tissues"]["mae"]),
                g["scores"][key]["tissues"]["correct"],
            ]
        )
    tab = table(
        p(
            "일곱 조직 오차 배수와 혈액 실측값을 반영한 조건의 MAE·방향 일치 수",
            "Seven-tissue factors with conditional MAE and directions correct",
        ),
        [
            p("가중치", "Weight"),
            p("첫 검사", "First"),
            p("혈액 공개", "Given blood"),
            "MAE",
            p("방향", "Sign"),
        ],
        rows,
    )
    z = g["vs"]["mean"]
    results = []
    for k, title in REGIONS.items():
        if k in ("blood", "tissues"):
            continue
        first = g["scores"]["mean"][k]["factor"]
        learned = g["scores"]["shared"][k]["factor"]
        results.append([title, n(first, 4), n(learned, 4), n(learned - first, 4, True)])
    details = table(
        p(
            "혈액 실측값을 반영한 조건의 조직별 오차 배수",
            "Conditional error factor by tissue",
        ),
        [
            p("부위", "Site"),
            p("집단 평균", "Group K"),
            p("공통 학습", "Shared fit"),
            p("차이", "Difference"),
        ],
        results,
    )
    return f"""
    {section("pool", 4, p("후속 실험", "SECONDARY EXPERIMENT"), p("개인의 첫 검사값을 얼마나 반영할까", "How much should the first scan count?"))}
    <p>{p("첫 분석의 결과를 본 뒤 새 비교 기준을 정했다. 대상자를 제외한 참가자들 안에서 다시 한 사람씩 빼며 가중치 w를 학습했다. 처음과 두 번째의 로그 면적을 X와 Y라 두고, 혈액 실측값을 쓴 조건에서는 로그 분배비를 썼다. 막대는 학습 자료의 평균을 뜻한다.", "After seeing the first results, we specified a second comparison. Each outer training set used another leave-one-person-out loop to learn w. X and Y represent log first and second areas, or log partitions when follow-up blood is given. Bars denote training means.")}</p>
    <p class="equation">Ŷ = Ȳ + w (X − X̄)</p>
    <p>{p("w가 0이면 다른 참가자의 기하평균, 1이면 그들의 변화 비율을 그대로 적용한다. 공통 학습은 조직에 같은 비중을 두고 로그 제곱오차를 최소화하는 0~1의 가중치를 쓴다. 첫 검사만 쓰는 경우 혈액 가중치는 따로 학습했다.", "Zero uses the others’ geometric mean. One applies their paired change. The shared fit minimizes squared log error with equal tissue weights and w bounded by 0 and 1. The baseline-only blood prediction uses a separate fit.")}</p>
    {tab}
    <p class="hint">{p(f"혈액 실측값을 썼을 때 공통 가중치는 평균 {n(shared['mean'], 3)}, 범위 {n(shared['min'], 3)}~{n(shared['max'], 3)}였다. MAE는 SUV·min, 방향은 69개 중 맞힌 수다. 조직별 학습은 탐색용이다.", f"The conditional shared weight averaged {n(shared['mean'], 3)} and ranged from {n(shared['min'], 3)} to {n(shared['max'], 3)}. MAE is in SUV·min and sign counts correct directions out of 69. Separate site fits are exploratory.")}</p>
    {details}
    <p class="caution">{p(f"두 조건 모두 통과 기준에 미달했다. 혈액 실측값을 반영하면 전체 오차가 조금 줄었지만, 한 명씩 더 제외한 뒤 다시 학습하자 집단 평균 대비 차이는 {n(z['delete_min'], 5, True)}~{n(z['delete_max'], 5, True)}였다. 10번 중 {z['wins']}번만 이겼다. 이 범위는 민감도를 나타낸다.", f"Neither task met the decision rule. The small conditional improvement over group K ranged from {n(z['delete_min'], 5, True)} to {n(z['delete_max'], 5, True)} after removing one more person. The model won {z['wins']} of ten refits. This is a sensitivity range.")}</p>
    </section>"""


def provenance(d, u, c):
    tablekey = "urine_glucose_followup"
    value, sd, lo, hi = c["values"][tablekey]
    minsd = c["checks"][tablekey]["sample"]["min_sd"]
    refs = "".join(
        f'<li><a href="https://doi.org/{doi}">{author}</a> · {p(ko, en)} <small>{doi}</small></li>'
        for author, doi, ko, en in REFS
    )
    sets = [
        (d["plan"], "15fed2ef269c66dd3bd214175e2d6a1a97c9f665", "PET", "pet"),
        (
            u["plan"],
            "7c8736e6d1a121020a39a8239b4a64fe505db744",
            "PET_POOLING",
            "pet_pooling",
        ),
    ]
    audit = []
    for tag, sha, doc, name in sets:
        if tag != sha[:8]:
            raise ValueError("Plan history")
        audit.append(
            f"""<li><a href="{BASE}/commit/{sha}">{tag}</a> · <a href="{ROOT}EXPOSURE_{doc}_PLAN.md">{p("계획", "Plan")}</a> · <a href="{ROOT}EXPOSURE_{doc}.md">{p("방법과 명령", "Methods")}</a> · <a href="{ROOT}exposure_{name}.json">{p("집계표", "Scores")}</a> · <a href="{ROOT}exposure_{name}.py">{p("분석 코드", "Code")}</a></li>"""
        )
    return f"""
    {section("sources", 5, p("한계와 재현", "LIMITS AND REPRODUCTION"), p("다른 자료에서 다시 확인할 점", "What still needs replication"))}
    <p>{p("원 연구의 주요 결과를 알고 간을 골랐다. 첫 계획에서 혈액 실측값을 쓴 간 K 갱신은 첫 K 유지와 면적별 변화율보다 간과 전체 조직 오차가 작아야 했다. 첫 검사만 쓴 수지는 집단 평균과 변화율을 혈액·간·전체 조직에서 이기고 한 명을 더 빼도 이겨야 했다.", "We selected liver knowing the original findings. Conditional replacement had to beat first K and paired area change on liver and seven tissues. The budget had to beat group means and paired change on blood, liver and seven tissues, including after each deletion.")}</p>
    <p>{p("후속 분석의 공통 가중치는 0, ½, 1 모두보다 7개 조직 오차가 작아야 하며 한 명씩 더 빼도 유지되어야 했다. 학습은 제곱, 평가는 절대 로그 오차를 사용했다. 평가 참가자가 겹치는 반복은 독립 검증이 아니다.", "The shared weight had to beat 0, ½ and 1 on the seven-tissue factor in the full set and every deletion. Fitting used squared log loss, scoring used absolute log loss. The refits share participants.")}</p>
    <p class="side">{p("다음 단계에서는 다른 기관이 촬영한 쌍과 혈액 반복 측정으로 영상 오차와 사람 간 차이를 분리할 필요가 있다. 경구 엠파글리플로진의 혈장 농도나 다른 약물의 장기 노출에 이 결과를 그대로 적용할 근거는 없다.", "A new center with paired scans and repeated blood measurements could help separate measurement error from between-person variation. These results cannot establish plasma kinetics of oral empagliflozin or tissue exposure to another drug.")}</p>
    <h3>{p("측정값을 쓰지 않은 사례", "A summary we excluded")}</h3>
    <p>{p(f"Geist 등의 별도 신장 PET 연구에서 추적자는 포도당 유사체다. 표 1의 소변 포도당 {value} ± {sd} mmol/L, 범위 {lo}~{hi}는 같은 {c['n']}명이라면 반올림을 고려해도 표본표준편차가 최소 {n(minsd)}여야 한다. 어떤 값이 맞는지 추측하지 않고 이 분산을 보정에 쓰지 않았다.", f"Geist et al. used a glucose analogue in a separate renal study. Table 1 reports urine glucose of {value} ± {sd} mmol/L with range {lo}–{hi}. If all describe the same {c['n']} people, sample SD must be at least {n(minsd)}, even with rounding. We excluded the variance without guessing a correction.")} <a href="{ROOT}SUMMARY_BOUNDS.md">{p("산술 검사", "Bound check")}</a></p>
    <h3>{p("분석 순서와 인용", "Analysis history and references")}</h3>
    <ul class="footnotes">{"".join(audit)}</ul>
    <p class="hint">{p("보충표를 글자 순서와 좌표로 따로 읽었다. 180개 분배비의 반올림 범위와 집계 결과 408개를 확인했다. 개인별 자료는 배포하지 않는다.", "The supplement was read separately by text order and coordinates. We checked rounding for 180 printed ratios and verified 408 aggregate statistics. No individual records are distributed.")} <a href="{ROOT}exposure_pet_verify.py">{p("교차 검사", "Cross-check")}</a></p>
    <ol class="refs">{refs}</ol>
    <small>Marie et al. · Table S1, Geist et al. · Table 1 · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></small></section>"""


def render():
    d, u, c = read()
    return f"""<!doctype html>
<html lang="ko">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>혈액과 간의 엇갈린 변화 · When blood rises and liver falls · Human World Model</title>
<style>{a.e.CSS}{a.e.STYLE}{STYLE}</style></head>
<body><input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>{introduction(d, u)}{areas(d)}{models(d)}{cancellation(u)}{pool(u)}{provenance(d, u, c)}</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}{ROUTE}">Human World Model · PET ↗</a></footer>
</body></html>
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_mutually_exclusive_group(required=True)
    actions.add_argument("--write", action="store_true")
    actions.add_argument("--check", action="store_true")
    args = parser.parse_args()
    text = render()
    if args.write:
        PAGE.write_text(text, encoding="utf-8")
    if PAGE.read_text(encoding="utf-8") != text:
        raise SystemExit("Tracer study page is stale")
