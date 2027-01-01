"""Render the bilingual EFFISAEM report with two aggregate, offline CSVs."""

from __future__ import annotations

import argparse
import base64
import math

from tools.evidence import cohort_effisaem_tables as tables
from tools.evidence import cohort_paper as old

p, n, table, links = old.p, old.n, old.table, old.links
part, title, sig = old.part, old.title, old.fmt
PAGE = old.PAGE.with_name("trial-contrast.html")
ROOT, SITE, BASE = old.ROOT, old.SITE, old.BASE
KOTITLE = "여성과 남성, 어느 쪽의 당화혈색소가 더 줄었을까?"
ENTITLE = "Whose HbA1c fell further?"
GROUPS = {
    "age": p("연령", "Age"),
    "sex": p("성별", "Sex"),
    "bmi": "BMI",
    "a1c": p("초기 HbA1c", "Initial HbA1c"),
    "egfr": "eGFR",
}
CELLS = {
    "all": p("전체", "Overall"),
    "female": p("여성", "Female"),
    "male": p("남성", "Male"),
    "young": p("20–50세", "20–50 y"),
    "older": p("50세 초과", "&gt;50 y"),
    "low_bmi": "BMI &lt;23",
    "mid_bmi": "BMI 23–&lt;27.5",
    "high_bmi": "BMI ≥27.5",
    "low_a1c": "HbA1c &lt;8.5%",
    "mid_a1c": p("HbA1c 중간*", "HbA1c mid*"),
    "high_a1c": p("HbA1c 높음*", "HbA1c high*"),
    "low_egfr": "eGFR &lt;60",
    "mid_egfr": "eGFR 60–&lt;90",
    "high_egfr": "eGFR ≥90",
}
AXES = {
    "sex": p("여성 − 남성", "Female − male"),
    "age": p("20–50세 − 50세 초과", "20–50 y − over 50 y"),
}
HELD = {
    "free": p("없음", "Neither"),
    "fpg": p("공복혈당", "FPG"),
    "egfr": "eGFR",
    "both": p("둘 다", "Both"),
}
MODEL = p("예측", "Forecast")
OBS = p("관측", "Observed")
ERROR = p("오차", "Error")
AXIS = p("구분", "Group")
UNITS = p("%p", "pp")
PLAN = tables.INITIAL
RESULT = tables.SCORED


def refs():
    return [
        ("/trial/effisaem", "성별 비교", "Compare by sex"),
        ("/trial/age-gap", "연령 비교", "Compare by age"),
        ("/trial/matched", "조건 바꾸기", "Change assumptions"),
    ]


def download(kind, ko, en):
    data = base64.b64encode(tables.render(kind).encode("utf-8")).decode("ascii")
    return f'<a class="download" download="hwm-effisaem-{kind}.csv" href="data:text/csv;charset=utf-8;base64,{data}">{p(ko, en)} ↓ CSV</a>'


def position(y):
    # Shared axis in pp for all contrast plots.
    if not -0.4 <= y <= 0.4:
        raise ValueError("Review the contrast plot scale")
    return f"{(y + 0.4) / 0.8 * 100:.5f}%"


def scale():
    return (
        '<div class="measure-ticks" aria-hidden="true">'
        + "".join(
            f'<span style="left:{position(v)}">{sig(v, 1)}</span>'
            for v in [-0.4, -0.2, 0, 0.2, 0.4]
        )
        + "</div>"
    )


def contrast_line(name, start, end, mid=None):
    band = f'<i style="left:{position(min(start, end))};width:{100 * abs(end - start) / 0.8:.6f}%"></i>'
    if mid is None:
        marks = f'<b style="left:{position(start)}"></b><em style="left:{position(end)}"></em>'
        extra = ""
    else:
        marks = f'<em style="left:{position(mid)}"></em>'
        extra = " range-band"
    return f"""<div class="lane{extra}"><strong>{name}</strong>
    <div class="strip" aria-hidden="true">{band}{marks}</div>
    <div class="pair"><span>{sig(start)}</span><span>{sig(end)}</span></div></div>"""


def headrow(first, second, third):
    return f'<div class="lane ruler"><strong>{first}</strong>{scale()}<div class="pair"><span>{second}</span><span>{third}</span></div></div>'


STYLE = (
    old.STYLE.replace("   /   73 ", "   /   77 ")
    + """
main{font-variant-numeric:tabular-nums}
.summary{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.summary div{display:block}
.summary b{font-size:clamp(1.35rem,3.2vw,1.95rem);letter-spacing:-.03em;display:block}
h1,h2{text-wrap:balance}h1{max-width:17em}
#cells table{line-height:1.32}#cells td{white-space:nowrap}
#cells tbody tr:is(:nth-child(2),:nth-child(4),:nth-child(6),:nth-child(9),:nth-child(12)){border-top:2px solid #95afaf}
#cells td:last-child{color:#934321}
.lane{display:grid;grid-template-columns:12em minmax(0,1fr) 10em;gap:18px;align-items:center;font-size:.94em;margin:12px 0}
.lane strong{font-weight:550;line-height:1.38}
.strip{position:relative;height:23px;background:linear-gradient(transparent 45%,#b6c5c6 45%,#b6c5c6 52%,transparent 52%)}
.strip:before{content:"";position:absolute;left:50%;height:100%;border-left:1px dashed #304e54}
.strip i{position:absolute;height:5px;top:calc(50% - 3px);background:#8faaa9}
.strip b,.strip em{position:absolute;width:11px;height:11px;top:50%;transform:translate(-50%,-50%);border-radius:50%;background:#a94522}
.strip em{border-radius:0;transform:translate(-50%,-50%) rotate(45deg);background:#096861}
.range-band i{border:1px solid #388e83;background:#a8d2cc;height:10px;top:calc(50% - 5px)}
.range-band i:before,.range-band i:after{content:"";position:absolute;left:0;top:-3px;height:14px;border-left:2px solid #167467}
.range-band i:after{left:auto;right:0}
.lane .pair{display:grid;grid-template-columns:1fr 1fr;text-align:right;gap:8px}
.ruler{font-size:.94em;border-bottom:1px solid #a1b8b6;padding-bottom:7px;color:#325665}
.ruler .measure-ticks{height:1.3em;display:block;position:relative;font-size:.86em}
.measure-ticks span{position:absolute;white-space:nowrap;transform:translateX(-50%)}
.measure-ticks span:first-child{transform:none}
.measure-ticks span:last-child{transform:translateX(-100%)}
.reported .pair>span:first-child{color:#9a411f}
.reported .pair>span:last-child{color:#09645f}
.capline{padding-top:9px;border-top:1px solid #b3c9c6;font-size:.87em;color:#365761}
.tint{display:flex;gap:7px 14px;flex-wrap:wrap;font-size:.95em;color:#1b4d4e}
.tint b{font-weight:630}
.trace{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.trace>div{background:#e6f2ee;padding:12px;border-top:3px solid #117264;line-height:1.4}
.trace b{display:block;font-size:1.43em;color:#075d52;margin-bottom:3px}
.trace>div:last-child{background:#faeade;border-color:#974525}
.trace>div:last-child b{color:#95411c}
.trace span{font-size:.93em}
.download{display:inline-flex;border-radius:9px;border:1px solid #7c9f9a;padding:7px 12px;gap:.6em;font-size:.89em;font-weight:600;align-items:center}
.download:hover{background:#e6f3ee}
#ranges .lane{grid-template-columns:7.2em minmax(0,1fr) 10em;margin:6px 0}
#ranges .range-title{font-size:.95em;color:#234d55;margin-top:14px;background:#e3ede9;padding:7px}
#ranges .range-title b{margin-right:1em}
#sources .refs{list-style-position:outside;padding-left:1.3em}
#sources li{padding-left:.15em;margin-bottom:5px}
@media(max-width:680px){
 figure{padding:12px}
 .lane,#ranges .lane{grid-template-columns:minmax(0,1fr) 8.6em;gap:5px;font-size:.87em;margin-block:9px}
 .lane .strip,.lane .measure-ticks{grid-column:1/-1;grid-row:2}
 .lane .measure-ticks{margin-top:6px}
 .trace{gap:6px}
 .trace>div{padding:7px}
 .trace b{font-size:1.14em}
 .trace span{font-size:.89em}
 table{font-size:clamp(11px,2.9vw,14px);line-height:1.32}
 th,td{padding:7px 2px;word-break:normal}
 tbody td{overflow-wrap:normal}
 #cells th:first-child{width:29%}
 .summary{grid-template-columns:1fr}
 .eq{font-size:1em}
}
@media(max-width:364px){
 .trace{grid-template-columns:1fr}
 .trace>div{display:flex;align-items:center;gap:.7em}
 .trace b{min-width:83px}
 th,td{padding-inline:1.2px}
 .lane,#ranges .lane{font-size:.82em}
 .ruler .measure-ticks{font-size:.80em}
 figure{padding:9px}
}
@media print{
 :root{font-size:11.8pt;line-height:1.57}
 .hint,.tight{font-size:.93em}
 .part{padding-top:13px}
 p{margin-block:13px}
 th,td{padding:6px 4px}
 table{font-size:9.95pt}
 #cells th,#cells td{padding-block:5px}
 .download{display:none}
 #sources .refs li{margin-bottom:6px}
 .lane{margin:9px 0}
 .trace>div{padding:9px}
 #ranges{font-size:.95em;line-height:1.47}
 #ranges .hint{font-size:.94em}
 #ranges .lane{font-size:.85em}
 #ranges .range-title{margin-top:8px}
 #exposure .hint,#cells .hint{font-size:.89em}
}
"""
)


def lead(d):
    q = d["score"]["contrasts"]
    f, a = q["sex"], q["age"]
    raw = d["outcomes"]["a1c"]
    obs = n(raw["female"]["change"], 1), n(raw["male"]["change"], 1)
    lanes = "".join(
        contrast_line(AXES[k], row["observed"], row["prediction"])
        for k, row in q.items()
    )
    return f"""
<header><div class="kicker">HUMAN WORLD MODEL &nbsp; / &nbsp; 77 &nbsp; · &nbsp; EFFISAEM</div>
<h1>{p(KOTITLE, ENTITLE)}</h1>
<div class="byline">{p("엠파글리플로진 · 방글라데시 21개 기관 · 동료 평가 전 연구 초안", "Empagliflozin · 21 sites in Bangladesh · Research draft before peer review")}</div></header>
<p>{p(f"한 관찰 연구에서 여성의 당화혈색소(HbA1c)는 12주 동안 평균 {obs[0]}%p, 남성은 {obs[1]}%p 변했다. 여성 쪽이 더 많이 내렸다. 같은 연구의 시작 조건에 맞춰 만든 가상 집단에서는 순서가 뒤집혔다.", f"Among participants in one observational study, mean glycated hemoglobin (HbA1c) fell further in women. The mean changes over 12 weeks were {obs[0]} percentage points (pp) in women and {obs[1]} in men. A virtual population matched to the study’s starting conditions gave the opposite ranking.")}</p>
<figure class="reported">
{title(1, "12주 HbA1c 변화량의 집단 간 차이 (%p)", "Between-group difference in 12-week HbA1c change (pp)")}
{headrow(p("앞 집단 − 뒤 집단", "First minus second"), "● " + OBS, "◆ " + MODEL)}
{lanes}
<div class="capline">{p("앞 집단에서 더 많이 감소하면 0 왼쪽에 표시된다. 선은 같은 비교의 관측값과 예측값을 잇는다.", "Left of zero means a larger fall in the first group. Each line joins one observation and its forecast.")}</div>
</figure>
<div class="summary">
<div><small>{p("성별 차이의 절대오차", "Absolute error in the sex contrast")}</small><b>{n(f["absolute"], 3)} {UNITS}</b><small>{p("차이를 0으로 봤을 때", "Predicting a zero gap")} &nbsp; {n(f["equal_error"], 3)} {UNITS}</small></div>
<div><small>{p("연령 차이의 절대오차", "Absolute error in the age contrast")}</small><b>{n(a["absolute"], 3)} {UNITS}</b><small>{p("차이를 0으로 봤을 때", "Predicting a zero gap")} &nbsp; {n(a["equal_error"], 3)} {UNITS}</small></div>
</div>
<p>{p("예측값은 논문의 변화량을 채점하기 전에 고정했다. 성별 차이는 두 집단에 같은 변화를 예측했을 때보다 부정확했다. 연령별로는 방향이 맞았지만, 단순한 기준을 앞선 정도가 작아 반올림만으로도 우열이 바뀔 수 있다.", "We froze forecasts before scoring the published changes. Predicting identical changes would have beaten the sex forecast. The model got the age ranking right, but rounding alone could reverse its small advantage over this simple reference.")}</p>
<p class="caution">{p("단일군에서 약물과 생활 습관이 함께 달라졌다. 이 결과로 성별에 따른 약효 차이나 한 사람의 치료 효과를 판단할 수 없다.", "Medication and lifestyle could change together in this single cohort. The results cannot establish a sex difference in drug effects or predict an individual’s benefit.")}</p>
{links(refs())}
"""


def population(d):
    b = d["baseline"]
    flow = d["outcomes"]["flow"]
    m = d["lock"]["main"]["balance"]
    oldn = d["lock"]["sensitivity"]["survey"]["balance"]["effective"]
    h = d["lock"]["support"]
    return (
        part(
            2,
            "profile",
            "자료와 방법",
            "Data and methods",
            "집단 통계로 어떤 사람을 만들 수 있을까?",
            "What can aggregate data tell us about people?",
        )
        + f"""
<p>{p(f"EFFISAEM은 제2형 당뇨병 성인을 추적했다. 본문은 등록 {flow['enrolled_body']:,}명, 초록은 투약 시작 {flow['initiated_abstract']:,}명을 보고한다. 두 분모의 차이는 해명되지 않았다. 표 1의 완료자 {b['n']:,}명 기준으로 초기 조건을 정했다. 혈당 검사를 마친 사람만 남은 데 따른 편향은 모형에 반영하지 못했다.", f"EFFISAEM followed adults with type 2 diabetes. The body reports {flow['enrolled_body']:,} enrolled. The abstract reports {flow['initiated_abstract']:,} starting therapy. The difference is unresolved. We used the {b['n']:,} completers described in Table 1. The model cannot account for selection during follow-up.")}</p>
<div class="trace">
<div><b>{m["candidates"]:,}</b>{p("합성 후보", "Synthetic profiles")}</div>
<div><b>{m["constraints"]}</b>{p("초기 조건", "Baseline constraints")}</div>
<div><b>{round(m["effective"]):,}</b>{p("가중치 기준 유효 표본", "Effective simulated size")}</div>
</div>
<h3>{p("자료가 없는 관계는 가정으로 남긴다", "Unmeasured associations remain assumptions")}</h3>
<p>{p("미국 국민건강영양조사(NHANES)에서 학습한 연령·성별 조건부 순위를 썼다. 키·체질량지수(BMI)·신장 기능·공복혈당 등은 연구 요약치에 맞춘 분포로 바꿨다. 키와 BMI에서 체중을 계산했다. 당뇨병 기간과 검사값 간의 관계가 이전될지는 알 수 없다. 미국의 인종·민족 범주를 방글라데시 환자에게 대입하지 않았다.", "We used ranks conditional on age and sex learned from the US National Health and Nutrition Examination Survey (NHANES). Height, body mass index (BMI), kidney function and fasting glucose received new distributions based on the study summaries. We derived weight from height and BMI. Associations with diabetes duration may differ. We assigned no US race or ethnicity categories to participants in Bangladesh.")}</p>
<p>{p(f"가중치를 조정해 여섯 변수의 평균과 분산, 여덟 개의 독립적인 집단 비율, 초기 중증도 차이 여섯 개를 맞췄다. 초기 HbA1c 구간별 평균 7.9%, 9.3%, 11.2%가 중증도 점수다. 유효 표본은 가중치 제곱합의 역수다. 미국 모의 집단의 가중치만 변경하면 {round(oldn)}명에 불과했다.", f"Entropy balancing matched six pairs of means and variances, eight independent shares and six contrasts of initial severity. Band means of 7.9%, 9.3% and 11.2% served as severity scores. Effective size is the inverse sum of squared normalized weights. Reweighting the original US simulations alone gave just {round(oldn)}.")}</p>
<h3>{p("처음부터 재현할 수 없는 수치", "A baseline spread we could not reproduce")}</h3>
<div class="eq">SD² ≤ n (U − μ)(μ − L) / (n − 1)</div>
<p>{p(f"연구 기준과 모형 범위를 겹치면 HbA1c는 {h['min']}~{h['max']}%다. 평균 {h['mean']}%와 반올림을 허용해도 표본 표준편차는 상한은 약 {n(h['sd_upper_rounding'], 3)}%p다. 보고치 {h['sd']}%p의 반올림 하한 {h['sd_lower_reported']}%p보다 작다.", f"The overlap of study eligibility and model support is {h['min']}–{h['max']}% HbA1c. With a reported mean of {h['mean']}%, even allowing rounding, the sample SD is bounded at about {n(h['sd_upper_rounding'], 3)} pp. The lower rounding limit of the published {h['sd']} pp is {h['sd_lower_reported']} pp.")}</p>
<p class="hint">{p("이에 따라 초기 HbA1c는 세 구간의 비율과 보조 점수로만 썼다. 나머지 입력을 고정하면 초기 HbA1c 자체는 변화량 계산에 쓰이지 않는다. 최종 수치와 목표 도달률은 평가에서 제외했다.", "We used only three baseline HbA1c bands and auxiliary severity scores. With other inputs held fixed, initial HbA1c drops out of the change equations. We excluded final levels and target rates.")}</p>
</section>"""
    )


def cells(d):
    total = d["score"]["cells"]["all"]
    rows = [
        (
            CELLS[k],
            f"{base['n']:,}",
            n(out["change"], 1),
            sig(model["a1c"]),
            sig(z["error"]),
        )
        for _, k, base, out, model, z in tables.cells(d)
    ]
    sd = d["cases"]["spread"]["end"]["sex"]
    return (
        part(
            3,
            "cells",
            "예측과 관측",
            "Predictions and observations",
            "13개 하위집단 모두에서 감소 폭이 작았다",
            "The model underestimated the fall in all 13 groups",
        )
        + f"""
<p>{p(f"연구 전체에서 관측된 평균 변화는 {sig(total['observed'], 1)}%p, 예측은 {sig(total['predicted'])}%p였다. 오차는 관측값을 예측값에서 뺀 값이다. 각 행의 시작과 종료 평균을 직접 빼서 원문 변화량의 부호와 반올림을 확인했다.", f"Overall mean change was {sig(total['observed'], 1)} pp in the study and {sig(total['predicted'])} pp in the model. Error is forecast minus observation. We checked sign and rounding by subtracting the two printed means in each row.")}</p>
{table(p("표 1. HbA1c 변화 (%p) · 인원은 원문 표 1 기준", "Table 1. HbA1c change (pp) · counts from source Table 1"), [AXIS, "n", OBS, MODEL, ERROR], rows)}
<p class="hint">{p("* 원문 표 1은 초기 HbA1c 10%를 높은 구간에, 표 2는 중간 구간에 넣는다. 이 두 행의 분모가 일치하는지 알 수 없다. eGFR은 추정 사구체여과율(mL/min/1.73 m²)이다. 같은 사람이 다섯 분류에 반복해서 등장한다.", "* At baseline HbA1c of exactly 10%, Table 1 assigns the high band and Table 2 the middle band. Denominators for these rows may differ. eGFR is estimated glomerular filtration rate in mL/min/1.73 m². Each participant contributes to five partitions.")}</p>
<h3>{p("성별 표준편차를 합치면 전체 수치보다 크다", "The sex-specific spreads conflict with the overall spread")}</h3>
<p>{p(f"같은 완료자라면 12주 표준편차를 반올림 하한으로 낮추고 집단 간 분산을 빼도 전체 표준편차는 최소 {n(sd['pooled_lo'], 3)}%p다. 전체 보고치의 반올림 상한 {n(sd['total_hi'], 2)}%p를 넘는다. 원인을 확인할 수 없어 평균만 비교했다.", f"With identical completers, rounding both week-12 SDs down and dropping between-group variance still gives a pooled SD of at least {n(sd['pooled_lo'], 3)} pp. The reported overall SD can round up to only {n(sd['total_hi'], 2)} pp. The cause is unclear. We retained comparisons of means.")}</p>
{download("12-week", "관측과 예측 14행", "14 rows of measurements and forecasts")}
</section>"""
    )


def mechanisms(d):
    m = d["lock"]["main"]
    sensitivity = d["score"]["sensitivity"]
    alt = sensitivity["measured"]
    cases = [r["sex"]["prediction"] for r in sensitivity.values()]
    c = m["paired"]

    def components(k, label):
        r = c[k]
        return [
            label,
            *(
                sig(r[t], 3 if k == "a1c" else 1)
                for t in ("fixed_profiles", "composition", "total")
            ),
        ]

    a = d["score"]["cells"]["all"]
    return (
        part(
            4,
            "exposure",
            "약물 노출과 반응",
            "Exposure and response",
            "혈장 노출이 더 커도 혈당은 덜 내려갔다",
            "Higher modeled exposure with a smaller glucose fall",
        )
        + f"""
<p>{p("Baron 등의 모형으로 엠파글리플로진을 하루 10 mg씩 12주 모의했다. 개인별 무작위 효과를 끄고 모두 비흡연으로 두었다. 각 인물에 대해 병용약 없음, 메트포르민, 메트포르민과 설포닐우레아의 세 경우를 372대 934대 34로 평균했다. 두 약의 중복 여부는 가정이다.", "We simulated 10 mg empagliflozin daily for 12 weeks using the model of Baron et al. We set random effects to zero and assumed no smoking. For each profile we averaged three backgrounds with weights of 372, 934 and 34. These represent no modeled co-therapy, metformin and metformin with sulfonylurea. The overlap is assumed.")}</p>
<figure>
{title(2, "모의 결과에서 여성 평균 − 남성 평균", "Simulated female minus male means")}
<div class="trace">
<div><b>{sig(c["auc"]["total"], 1)}</b>{p("혈장 AUC (ng·h/mL)", "Plasma AUC (ng·h/mL)")}</div>
<div><b>{sig(c["fpg"]["total"], 1)}</b>{p("공복혈당 변화 (mg/dL)", "FPG change (mg/dL)")}</div>
<div><b>{sig(c["a1c"]["total"])}</b>{p("HbA1c 변화 (%p)", "HbA1c change (pp)")}</div>
</div>
<p class="hint">{p("AUC는 반복 투여 한 주기의 농도 곡선 아래 면적이다. 공복혈당(FPG)과 HbA1c의 양의 차이는 여성에서 더 적게 내렸다는 뜻이다. 이 연구에는 혈장 농도 자료가 없다.", "AUC integrates plasma concentration over one steady-state interval. Positive differences in fasting plasma glucose (FPG) and HbA1c change mean a smaller fall in women. Plasma measurements were unavailable.")}</p>
</figure>
<p>{p("같은 조건에서 여성으로 입력하면 겉보기 청소율에 0.886이 곱해져 AUC가 커진다. 동시에 최대 자극에는 0.890, HbA1c 변화 속도에는 0.858이 곱해진다. 노출량만으로 반응 순서를 정할 수 없다.", "With other inputs unchanged, the female setting multiplies apparent clearance by 0.886, increasing AUC. The same setting multiplies maximum stimulation by 0.890 and the HbA1c turnover rate by 0.858. Exposure alone cannot rank responses.")}</p>
{table(p("표 2. 성별 입력만 바꾼 차이와 나머지 구성 차이", "Table 2. Paired input contrast and the remainder due to composition"), [p("결과", "Outcome"), p("동일 인물", "Paired"), p("구성", "Mix"), p("합계", "Total")], [components("auc", "AUC"), components("fpg", "Δ FPG"), components("a1c", "Δ HbA1c")])}
<p class="hint">{p("각 인물에서 성별 입력만 바꾼 뒤 두 집단의 평균 차이에 같은 가중치를 줬다. 모형 안에서의 계산이다. 반올림으로 합이 다를 수 있다.", "We changed only the sex input in each profile and averaged the two group-specific contrasts equally. This is an equation check. Rounding affects sums.")}</p>
<p>{p(f"사전에 정한 아홉 대안 모두 성별 차이는 양수였다({sig(min(cases))}~{sig(max(cases))}%p). 예를 들어 초기 공복혈당을 직접 넣으면 전체 예측은 {sig(a['observed'] + alt['a1c_error'])}%p로 가까워졌지만 성별 차이는 {sig(alt['sex']['prediction'])}%p로 더 멀어졌다.", f"All nine planned alternatives gave positive sex contrasts ({sig(min(cases))} to {sig(max(cases))} pp). Direct use of baseline FPG brought overall change closer at {sig(a['observed'] + alt['a1c_error'])} pp, while the sex contrast moved further away at {sig(alt['sex']['prediction'])} pp.")}</p>
</section>"""
    )


def ranges(d):
    def width(axis, held):
        lo, hi = tables.endpoints(d, axis, held)
        return hi - lo

    def block(axis):
        target = d["score"]["contrasts"][axis]
        rows = "".join(
            contrast_line(label, *tables.endpoints(d, axis, hold), target["observed"])
            for hold, label in HELD.items()
        )
        return (
            f'<div class="range-title"><b>{AXES[axis]}</b>◆ {OBS} {sig(target["observed"])}</div>'
            + rows
        )

    first, second = [
        n(100 * (1 - width(k, "both") / width(k, "free")), 1) for k in AXES
    ]
    return (
        part(
            5,
            "ranges",
            "사전 민감도 분석",
            "Planned sensitivity analysis",
            "두 검사값을 더 알았다면?",
            "What if we knew two more laboratory contrasts?",
        )
        + f"""
<p>{p("같은 초기 조건을 만족해도 누가 높은 공복혈당과 낮은 신장 기능을 함께 갖는지는 달라질 수 있다. 모의 인물과 각자의 반응은 유지하고 가중치만 바꿔 각 차이의 최솟값과 최댓값을 구했다.", "The same baseline summaries can conceal different pairings of high fasting glucose and low kidney function. We varied only the profile weights, retaining the same people and modeled responses, and found the lowest and highest contrasts.")}</p>
<figure>
{title(3, "초기 조건 26개가 같은 집단에서의 변화량 차이 (%p)", "Contrast in HbA1c change with 26 common baseline constraints (pp)")}
{headrow(p("추가 고정", "Also fixed"), p("최소", "Low"), p("최대", "High"))}
{block("sex")}{block("age")}
<div class="capline">{p("막대는 계산 가능한 범위, ◆는 별도로 관측된 변화량 차이다. 두 검사값을 고정할 때는 모형의 집단 간 평균 차이를 사용했다.", "Each band shows the range allowed by our assumptions. The diamond marks the observed gap. We held lab contrasts at their simulated values.")}</div>
</figure>
<p>{p(f"공복혈당과 eGFR의 집단 간 차이를 함께 고정하자 성별 범위의 폭은 {first}%, 연령 범위의 폭은 {second}% 줄었다. 공복혈당만으로도 성별 차이의 방향이 고정됐다. 연령과 달리 성별 관측값은 가장 넓은 범위에도 들지 않았다.", f"Holding both FPG and eGFR differences fixed narrowed the sex range by {first}% and the age range by {second}%. FPG alone fixed the sign of the modeled sex contrast. The widest band included the observed age gap but missed the sex gap.")}</p>
<h3>{p("어디까지 가중치를 바꿨나", "How far did the weights move?")}</h3>
<div class="eq">D(q ‖ w) = Σ qᵢ log(qᵢ / wᵢ) ≤ 0.05</div>
<p class="hint">{p("초기 가중치 w에서 새 가중치 q까지의 상대 엔트로피를 1인당 0.05로 제한했다. 집단 소속 G, 고정 비율 p, 변화량 d에 대해 (G−p)d/[p(1−p)]의 가중평균이 집단 간 차이다. 이 범위는 정해진 후보와 가정에만 적용되며 신뢰구간으로 쓸 수 없다.", "We capped relative entropy from reference weights w at 0.05 nats per person. For membership G, fixed share p and change d, the q-weighted mean of (G−p)d/[p(1−p)] gives the contrast. This range is conditional on the synthetic support and assumptions. It carries no confidence level.")}</p>
{download("contrasts", "집단 간 차이와 범위", "Contrasts and ranges")}
</section>"""
    )


def retrospective(d):
    c = d["cases"]
    x = c["nearest"]["sex"]
    r = d["lock"]["main"]
    fit = c["nearest"]["age"]
    switch = c["selection"]["a1c"]["sex"]
    target = d["score"]["contrasts"]["sex"]
    count = d["outcomes"]["flow"]["switched_by_end"]

    def row(name, before, after, dg=1):
        return [name, sig(before, dg), sig(after, dg)]

    def labs(key, label):
        return row(label, r["contrast"]["sex"][key], x["contrast"][key])

    rows = [
        row(
            p("성별 차이 (%p)", "Sex contrast (pp)"),
            target["prediction"],
            x["contrast"]["delta_a1c"],
            3,
        ),
        labs("fpg", p("공복혈당 (mg/dL)", "Fasting glucose (mg/dL)")),
        labs("egfr", "eGFR"),
        labs("age", p("나이 (세)", "Age (years)")),
        labs("bmi", "BMI"),
        row(
            p("전체 변화 (%p)", "Overall change (pp)"),
            r["groups"]["all"]["a1c"],
            x["overall"],
            3,
        ),
    ]
    return (
        part(
            6,
            "fit",
            "결과를 본 뒤",
            "After seeing outcomes",
            "성별 차이 하나를 맞추는 데 든 대가",
            "The cost of matching a single observed contrast",
        )
        + f"""
<p>{p("이번에는 여성과 남성의 변화량 차이를 관측값에 정확히 맞춘다는 조건을 추가했다. 기존 26개 제약을 모두 지키면서 기준 집단에서 상대 엔트로피가 가장 적게 변하는 해를 찾았다. 이 계산에는 이미 결과가 들어 있다.", "We added a constraint that forced the female minus male contrast to match its reported value. Among populations satisfying all 26 original conditions, we found the one with the smallest relative entropy from the reference. This calculation uses the outcome.")}</p>
{table(p("표 3. 여성 − 남성 · 마지막 행은 연구 전체", "Table 3. Female minus male, with the overall change in the last row"), [p("변수", "Variable"), p("사전", "Frozen"), p("사후", "Fitted")], rows)}
<p>{p(f"가상 여성의 평균 공복혈당이 남성보다 {n(x['contrast']['fpg'], 1)} mg/dL 높고 나이는 {n(-x['contrast']['age'], 1)}세 적어졌다. 실제 집단의 특성을 복원했다고 볼 근거는 없다. 상대 엔트로피는 {n(x['kl'], 3)}으로 원래 허용한 0.05보다 컸다. 전체 평균은 관측 −1.6%p에서 여전히 멀다.", f"The fitted virtual women averaged {n(x['contrast']['fpg'], 1)} mg/dL higher fasting glucose and were {n(-x['contrast']['age'], 1)} years younger. The study did not establish these differences. A divergence of {n(x['kl'], 3)} exceeded our original budget of 0.05. Overall change remained far from the observed −1.6 pp.")}</p>
<p class="hint">{p(f"별도로 연령 차이만 맞추면 상대 엔트로피는 {n(fit['kl'], 4)}, 전체 변화는 {sig(fit['overall'])}%p였다. 두 차이를 동시에 맞춘 결과가 아니다.", f"A separate fit to the age contrast alone used {n(fit['kl'], 4)} nats and gave {sig(fit['overall'])} pp overall. The two fits are independent exercises.")}</p>
<h3>{p("6주 뒤 용량 변경이 방향을 바꿀 수 있을까?", "Could a dose change at week six reverse the ranking?")}</h3>
<p>{p(f"완료자 {count}명이 최종 25 mg을 투여받았다. 기준 가중치를 그대로 두고 모의 용량을 6주에 올렸을 때 성별 차이에 기여하는 정도로 인물을 정렬했다. 위와 아래에서 각각 같은 비율을 선택해도 성별 차이는 {sig(switch['lo'])}~{sig(switch['hi'])}%p로 양수였다.", f"{count} completers finished on 25 mg. We retained the original weights and ranked profiles by their contribution to the sex contrast under a simulated week-six increase. Assigning the same switching fraction at either extreme kept the contrast positive at {sig(switch['lo'])} to {sig(switch['hi'])} pp.")}</p>
<p class="caution">{p("치료 중 혈당이 용량 결정에 영향을 미쳤다. 이 계산은 최종 용량별로 환자를 나눠 약효를 비교하는 근거가 되지 않는다.", "On-treatment glucose influenced dosing. Comparing patients by final dose would confound response with the decision to switch.")}</p>
</section>"""
    )


def ceiling(d):
    t = d["cases"]["transfer"]
    b = d["bounds"]
    s = d["score"]["glucose_mg_dl"]

    def row(dose, key, mode):
        vals = b["bounds"][key + "_" + str(dose)]
        return [
            str(dose) + " mg",
            mode,
            n(math.ceil(100 * vals["mg_dl"]) / 100, 2),
            n(math.ceil(1000 * vals["a1c"]) / 1000, 3),
        ]

    rows = [
        row(dose, k, lab)
        for dose in (10, 25)
        for k, lab in (("fixed", p("기준", "Fixed")), ("any", p("자유", "Free")))
    ]
    return (
        part(
            7,
            "ceiling",
            "모형의 한계 · 사후 분석",
            "Model limits · Post hoc",
            "사람을 다르게 뽑아도 남는 오차",
            "The error that changing the population cannot fix",
        )
        + f"""
<p>{p(f"공복혈당은 평균 {sig(s['observed'], 2)} mg/dL 변했지만 모형은 {sig(s['predicted'], 2)} mg/dL를 예측했다. 여기에 관측값을 대신 넣고 두 지표의 평균 변화 비율을 그대로 적용해도 HbA1c 오차는 {n(t['remaining'], 3)}%p 남았다. 이후 관측값을 사용한 산술 점검이다.", f"Mean fasting glucose changed by {sig(s['observed'], 2)} mg/dL. The model predicted {sig(s['predicted'], 2)} mg/dL. Substituting the observation while retaining the model’s ratio of mean changes left an HbA1c error of {n(t['remaining'], 3)} pp. This arithmetic check uses future information.")}</p>
<div class="eq">dH/dt = kₕ (0.466 F − H) &nbsp; ⇒ &nbsp; H(t) ≤ 0.466 F(t)</div>
<p>{p(f"F와 H는 공복혈당(mmol/L)과 HbA1c(%p)의 감소 폭이다. 둘 다 0에서 출발하고 F가 작아지지 않으면 H는 위 한계를 넘지 못한다. 관측된 F가 3.0이면 H는 최대 {n(t['turnover_cap'], 3)}이다. 보고값의 반올림을 허용해도 두 감소 폭 사이에는 최소 {n(t['rounding_excess'], 4)}%p가 남는다.", f"F and H are the sizes of the falls in fasting glucose (mmol/L) and HbA1c (pp). Both start at zero. While F is nondecreasing, H stays below this ceiling. An observed F of 3.0 permits at most {n(t['turnover_cap'], 3)} pp. Even allowing for rounding, the shortfall is at least {n(t['rounding_excess'], 4)} pp.")}</p>
<h3>{p("합성 후보 밖에서도 성립하는 수치 점검", "A numerical check beyond the sampled profiles")}</h3>
<p>{p(f"나이, BMI, eGFR, 초기 공복혈당의 네 평균만 반올림 범위 안에서 유지했다. 20~70세 각 나이와 세 검사값의 연속 구간 {b['boxes']:,}개에서 감소 폭을 덮는 일차식을 구했다. 네 평균은 각각 50.3세, 29.7 kg/m², 72.6 mL/min/1.73 m², 11.2 mmol/L였다. 이 식의 기댓값을 취하면 변수 간 관계를 몰라도 평균의 상한을 얻는다.", f"We held just four means within rounding limits. These were age, BMI, eGFR and starting FPG, with reported means of 50.3 years, 29.7 kg/m², 72.6 mL/min/1.73 m² and 11.2 mmol/L. Over {b['boxes']:,} boxes covering integer ages 20–70 and continuous clinical inputs, we bounded the fall with affine functions. Taking expectations bounds the mean without specifying dependence.")}</p>
{table(p("표 4. 평균 감소 폭의 상한 · 마지막 자릿수 올림", "Table 4. Upper limits on mean falls, rounded upward"), [p("용량 상한", "Dose cap"), p("병용 구성", "Background"), "FPG (mg/dL)", "HbA1c (" + UNITS + ")"], rows)}
<p class="hint">{p("병용 구성을 자유롭게 해도 관측 하한 1.55%p에 미치지 못한다. 이 상한은 기본 초기혈당 식, 고정 효과, 추가 변화가 없는 모형에만 해당한다. 인체의 한계가 아니다. 표본오차, 중간 반등, 병용 치료 변화는 별도 문제다.", "Even free background selection falls short of the 1.55 pp rounding limit. The bound requires the default baseline equation, fixed effects and no extra drift. It places no limit on human biology. Sampling error, rebound and changes in care require separate analysis.")}</p>
</section>"""
    )


def sources(d):
    pm = d["baseline"]
    return (
        part(
            8,
            "sources",
            "해석과 재현",
            "Interpretation and replay",
            "다음 검증에서 필요한 자료",
            "What to collect for the next test",
        )
        + f"""
<h3>{p("반올림이 결론을 바꾸는 경우", "When rounding changes the comparison")}</h3>
<p>{p("각 변화량에 ±0.05%p를 허용하면 성별 관측 차이는 −0.40~−0.20%p다. 이 범위에서 모형은 동일 변화 기준보다 언제나 0.101%p 더 틀린다. 연령 차이의 범위는 −0.20~0.00%p다. 이때 모형과 기준의 절대오차 차이는 −0.182~+0.182%p다. 실제 집단의 불확실성에는 기관 간 차이도 있다.", "Allowing ±0.05 pp for each printed change puts the observed sex contrast between −0.40 and −0.20 pp. Across that range the model always loses to equal changes by 0.101 pp. For age the rounding range is −0.20 to 0.00 pp and the excess absolute error spans −0.182 to +0.182 pp. Sampling and site differences add uncertainty.")}</p>
<h3>{p("모형을 고치기 전에 확인할 것", "Before tuning the model")}</h3>
<p>{p("먼저 각 집단의 초기 공복혈당과 신장 기능을 함께 측정한다. 6주차의 약물 변경, 식후 혈당과 체중도 기록한다. 이 자료로 시간에 따른 혈당 변화를 학습한 뒤, 다른 기관의 자료에서 단순한 동일 변화 기준과 비교해야 한다. 환자별 확률을 검증하려면 개인별 추적 기록과 누락 사유가 필요하다.", "Begin with paired baseline FPG and eGFR within groups. Record changes in treatment at week six, post-meal glucose and body weight. Learn glucose trajectories from those observations and test them against equal changes in other centers. Assessing personal probabilities requires individual follow-up and reasons for missing visits.")}</p>
<p class="caution">{p("이 작업은 이미 발표된 연구를 뒤늦게 재검산한 것이다. 결과 대조 전에 코드를 공개했지만 전향적 임상 검증은 수행하지 않았다. 이 수치로 진료나 처방을 결정할 수 없다.", "We reanalyzed an already published study. We released forecasts before scoring, but have no prospective clinical validation. The results cannot guide patient care or prescribing.")}</p>
<h3>{p("근거와 계산 기록", "Evidence and computation")}</h3>
<ol class="refs">
<li><a href="https://doi.org/{pm["doi"]}">Saifuddin et al., 2024</a> · <a href="https://pmc.ncbi.nlm.nih.gov/articles/{pm["pmcid"]}/">EFFISAEM</a> · {p("표 1–3의 집계값을 재배열하고 변화량의 부호를 바꿨다.", "Summaries from Tables 1–3, regrouped with signs reversed.")} <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a></li>
<li><a href="https://doi.org/10.1007/s13300-016-0174-y">Baron et al., 2016</a> · <a href="./virtual-trials.html">{p("가상 집단 생성", "Virtual population")}</a> · <a href="./trial-pioneer.html">{p("다른 시험의 예측 오차", "Errors in another trial")}</a></li>
<li><a href="https://doi.org/10.1093/pan/mpr025">Hainmueller, 2012</a> · <a href="https://doi.org/10.1080/00029890.2000.12005203">Bhatia &amp; Davis, 2000</a> · <a href="https://doi.org/10.1287/moor.2015.0776">Lam, 2016</a></li>
<li>{old.doc("EFFISAEM_PLAN", p("예측 계획", "Forecast plan"))} · <a href="{BASE}/commit/{PLAN}">{PLAN[:8]}</a> · {old.doc("EFFISAEM", p("오차와 재현", "Results and replay"))} · <a href="{BASE}/commit/{RESULT}">{RESULT[:8]}</a></li>
<li><a href="{ROOT}cohort_effisaem_lock.json">{p("고정한 예측", "Frozen forecasts")}</a> · <a href="{ROOT}cohort_effisaem_score.json">{p("채점", "Scoring")}</a> · <a href="{ROOT}cohort_effisaem_cases.py">{p("사례 분석", "Cases")}</a> · <a href="{ROOT}cohort_effisaem_bounds.py">{p("상한 검산", "Bound check")}</a></li>
<li><a href="{ROOT}cohort_effisaem_tables.py">{p("표 생성 코드", "Table code")}</a> · <a href="{ROOT}cohort_effisaem_paper.py">{p("원고 생성 코드", "Report code")}</a> · <a href="{SITE}/trial/effisaem">{p("가상 환자와 3D 비교", "Interactive 3D comparison")}</a></li>
</ol>
</section>"""
    )


def render():
    x = tables.read()
    contents = "".join(
        f(x)
        for f in (
            lead,
            population,
            cells,
            mechanisms,
            ranges,
            retrospective,
            ceiling,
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
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/trial/effisaem">Human World Model · 3D ↗</a></footer>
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
        raise ValueError("Stale EFFISAEM report")
    print(PAGE.name, len(page.encode()))
