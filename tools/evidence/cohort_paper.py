"""Produce a script-free, bilingual draft on synthetic trial transport."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import response as r

if __package__:
    from . import activity_change_paper as a
    from . import cohort_verify as verify
else:
    import activity_change_paper as a

    from tools.evidence import cohort_verify as verify

p, n, table, section, links = a.p, a.n, a.table, a.section, a.linkset
BASE, SITE = a.BASE, a.SITE
HERE = Path(__file__).parent
PAGE = a.PAGE.with_name("virtual-trials.html")
ROOT = BASE + "/blob/main/tools/evidence/"
STUDY = "https://clinicaltrials.gov/study/"
T = "/trial"
PAPERS = {
    "Baron": 27312794,
    "Inker": 34554658,
    "Sone": 31692244,
    "Japan": 29766636,
    "China": 36864540,
}
CONTEXT = {"Gadgil": 42527765, "Balmus": 42802582, "Ishaq Geer": 43245747}
DIGEST = {
    "validation": "17b897bef72198cea1469c5eddadcc057b331a265a57cb9ff4b84d13d2c1baf9",
    "forecast": "a26a0989de8baa780a7bc2f829cb3ce2010cfe14736133f1d198c07a35fc86f9",
    "score": "8347607f39d7e651b0fae49fbc3c93e40eda527f01d97cfbac62c23ce53a6168",
    "glucose": "ed95855f71e73ec863cac8d13a81f9c3c2ac6576dc7793c557cd4ab18bb6c27a",
    "cases": "958ab750f1393ca40c7f62edaed716176e05b0155fb7265ca6394c309f75a416",
    "subgroups": "32eb4b2753f64b736bdf264f223a076744d3d54f20182418ef9608cb4b4501dd",
    "subgroup_score": "7f9c4eee0cf5b84a6ad5709259688903e25fbb0eb206f5061806bcc08b837e9d",
    "dispersion": "3ace0417ae80a99ca0299dfcb511f6f5cca0609d4a345e0ddca6eb5876e9622b",
}
TEAL = "#09685f"
RUST = "#a84018"
NAVY = "#244460"


def read():
    x = {}
    for k, digest in DIGEST.items():
        raw = (HERE / f"cohort_{k}.json").read_bytes()
        if sha256(raw).hexdigest() != digest:
            raise ValueError(f"Review changed report inputs in {k}")
        x[k] = json.loads(raw)
    if (
        sha256(g.FILE.read_bytes()).hexdigest() != x["forecast"]["model"]
        or x["validation"]["sha256"] != x["forecast"]["model"]
        or x["score"]["digest"] != DIGEST["forecast"]
        or x["dispersion"]["score"] != DIGEST["score"]
        or x["subgroups"]["fixed_arm_sha256"] != DIGEST["forecast"]
        or x["subgroup_score"]["source_sha"]
        != sha256((HERE / "cohort_subgroups_s2.csv").read_bytes()).hexdigest()
    ):
        raise ValueError("Study artifacts do not match")
    return x


def trial(k):
    return f'<a href="{STUDY}{k}?tab=results">{k}</a>'


def doc(key, label):
    name = "EXPOSURE_COHORT" + ("_" + key if key else "") + ".md"
    return f'<a href="{ROOT}{name}">{label}</a>'


def fmt(y, sz=3):
    return n(y, sz, True)


def part(page, key, ko, en, k_title, e_title):
    return section(key, page, p(ko, en), p(k_title, e_title))


def title(num, ko, en):
    return f'<figcaption><span class="tag">FIG. {num}</span>{p(ko, en)}</figcaption>'


STYLE = """
main{max-width:990px;margin:auto}
header{padding-top:31px}
.byline,.hint,.refs{color:#405c64;font-size:.92rem}
h1{font-size:clamp(1.9rem,4.3vw,3.25rem);letter-spacing:-.045em}
h1 [lang=en]{letter-spacing:-.032em}
h2{letter-spacing:-.037em}
.kicker{display:flex;align-items:center;gap:12px}
header .kicker:before{content:'';display:inline-block;width:24px;height:9px;background:var(--teal)}
.summary>div:first-child{background:#183944;color:#fff;border-color:#183944}
.summary>div:first-child b,.summary>div:first-child small{color:#fff}
.summary>div:last-child{background:#fae9dc;border-color:var(--orange)}
.summary>div:last-child b,.rust{color:var(--orange)}
.deep{color:var(--teal)}
.ink{color:#244460}
.part{padding:26px 0}
.byline{margin:0 0 17px}
.side{margin-top:16px}
.eq{padding:.72em .8em;background:#e7efeb;font:normal 1.15em/1.48 Georgia,serif;text-align:center;letter-spacing:.01em}
.eq span{display:block}
.caution{border-left:3px solid var(--orange);padding:11px 16px;background:#faeddf}
figure{padding:16px 21px}
figcaption{display:block;font-size:1.04rem}
figure svg{font-size:13px}
figcaption small{margin-top:4px}
.hero{display:grid;grid-template-columns:1.02fr 1fr;gap:14px 28px}
.hero figcaption{grid-column:1/-1}
.hero .explain{align-self:center}
.explain p{font-size:1rem;margin:0 0 1em}
.explain b{display:block;margin-bottom:.35em}
.explain p:last-child{margin-bottom:0}
.paths{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px 27px;margin:9px 0}
.paths p{font-size:.88rem;margin:0 0 7px}
.paths strong{display:block;font-size:.9rem}
.tone{color:var(--teal);font-weight:700}
.refs{line-height:1.55}
.refs li{padding:4px 0}
#sources a{overflow-wrap:anywhere}
#sources ul{margin-top:7px;padding-left:1.25em}
#sources li{padding:2px 0}
.duo{gap:13px}
.duo figcaption small{color:var(--dim)}
.legend{gap:8px 17px;justify-content:flex-start;flex-wrap:wrap}
.legend b:before{content:'';width:19px;height:0;display:inline-block;border-top:3px solid;margin-right:6px;vertical-align:middle}
.legend b.rust:before{border-top-style:dashed}
.bar{display:grid;grid-template-columns:12.7em minmax(32px,1fr) 4em;align-items:center;gap:7px;font-size:.9rem;margin:9px 0}
.bar i{background:#e4edec;display:block;height:12px}
.bar i:before{display:block;height:100%;width:var(--w);background:var(--ink);content:""}
.bar b{text-align:right}
.diagram{margin:12px 0 3px;display:grid;gap:6px}
.range-row{display:grid;grid-template-columns:114px 1fr 153px;gap:9px;align-items:center;font-size:.83rem;padding-block:5px;border-top:1px solid #e1eae7}
.range-row strong{text-align:right}
.rail{position:relative;height:24px;background:repeating-linear-gradient(to right,#dfe5df 0 1px,transparent 1px 25%);border-right:1px solid #dfe5df}
.rail:before{content:'';position:absolute;top:0;bottom:0;left:50%;border-left:1px solid #426f74}
.rail i,.rail b,.rail em{position:absolute;display:block;top:50%;transform:translate(-50%,-50%)}
.rail i{height:7px;background:#a5d9cb;border-radius:2px;transform:translateY(-50%)}
.rail b{height:11px;width:11px;border-radius:1px;transform:translate(-50%,-50%) rotate(45deg);background:var(--teal)}
.rail em{height:12px;width:12px;border-radius:50%;background:var(--orange);border:1px solid white}
.bounds{display:flex;justify-content:space-between;font-size:.78rem;color:#425e60}
.keyrow{border:0;color:#36545b;padding:0}
.cardhead{display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px}
nav a{display:inline-flex;align-items:center}
.guide{font-size:.88em;line-height:1.45}
#registry tbody th a{white-space:nowrap}
#registry td{white-space:nowrap}
.tight{font-size:.9em}
@media(max-width:735px){
 .hero,.paths{grid-template-columns:1fr;gap:12px}
 .hero svg{max-width:445px;margin:auto}
 .summary div{grid-template-columns:110px 1fr}
 .part{padding-block:20px}
 .range-row{grid-template-columns:91px 1fr 133px;font-size:.76rem}
 .eq{font-size:1.01em}
 figure{padding:13px}
}
@media(max-width:530px){
 .range-row{grid-template-columns:1fr auto;gap:4px;font-size:.83rem}
 .rail,.bounds{grid-column:1/-1;grid-row:2}
 .part h2{font-size:1.38rem}
 .byline,.refs{font-size:.85em}
 th,td{white-space:normal;overflow-wrap:anywhere}
 .caution{padding:10px 12px}
 .hero{padding:11px}
 .bar{grid-template-columns:8.9em 1fr 4em;font-size:.77rem}
 #registry td span.sep{display:block;font-size:0}
 #registry table{font-size:clamp(11px,2.75vw,14px)}
 #registry td{padding:6px 1.5px}
 .eq{font-size:.94rem}
}
@media print{
 :root{font-size:10.9pt;line-height:1.49}
 h1{font-size:2.48rem}
 .part{padding:12px 0 0}
 h3{margin-top:14px}
 header{padding-top:6px}
 header p{font-size:1.08em}
 .byline,.hint,.refs{font-size:.92em}
 .linkset{display:none}
 figure{padding:12px 16px;margin-block:14px}
 .hero{gap:7px 19px}
 .explain p{font-size:.97rem}
 .paths{gap:11px 20px}
 .paths p{font-size:.9rem}
 .eq{padding:.48em}
 th,td{padding:6px 4px}
 table{font-size:9.8pt}
 .summary small{font-size:.91em}
 .tight{font-size:.96em}
 .diagram{gap:2px}
 .range-row{grid-template-columns:106px 1fr 136px;gap:8px;padding-block:4px;font-size:.85rem}
 .guide{font-size:.88em}
 #population table,#cases table,#subgroups table{margin-block:16px}
 #population td,#cases td,#subgroups td{padding-block:7px}
 #cases .bar{margin-block:13px}
 .summary div{padding-block:12px}
 header .byline{margin-bottom:19px}
 @page{margin:15.5mm 15mm 18mm;
  @bottom-left{content:"HUMAN WORLD MODEL   /   73    ·    RESEARCH DRAFT";font:8.3pt Arial;color:#335d62}
  @bottom-right{content:counter(page) "  /  " counter(pages);font:8.4pt Arial;color:#335d62}}
}
"""


def paired_plot(x):
    """Shared errors line up along the study diagonal."""
    rows = x["score"]["primary"]

    def xx(u):
        return 48 + 490 * (u + 0.3)

    def yy(u):
        return 18 + 490 * (0.3 - u)

    cells = []
    for tick in (-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3):
        color = "#718b8f" if not tick else "#ceded9"
        cells.append(
            f'<path stroke="{color}" d="M48 {yy(tick):g}h294M{xx(tick):g} 18v294"/><text x="{xx(tick):g}" y="331" text-anchor="middle">{n(tick, 1)}</text><text x="39" y="{yy(tick) + 4:g}" text-anchor="end">{n(tick, 1)}</text>'
        )
    offsets = {
        "3218": (0, -12),
        "6214": (26, 4),
        "0005": (27, 3),
        "9297": (0, -12),
        "4785": (0, 21),
        "9639": (0, 21),
        "3801": (0, -12),
    }
    for key, arms in rows.items():
        if len(arms) != 2:
            continue
        left = xx(arms["10"]["errors"]["matched"])
        top = yy(arms["25"]["errors"]["matched"])
        label = key[-4:]
        dx, dy = offsets[label]
        color = RUST if label == "4785" else TEAL
        cells.append(
            f'<g><title>{key}</title><circle cx="{left:.2f}" cy="{top:.2f}" r="6.5" fill="{color}" stroke="white" stroke-width="1.5"/><text x="{left + dx:.2f}" y="{top + dy:.2f}" text-anchor="middle" style="fill:{color};font-weight:bold">{label}</text></g>'
        )
    return f"""<svg viewBox="0 0 374 362" role="img" aria-label="10 mg × 25 mg · Δ HbA1c · pp">
    <rect x="48" y="18" width="294" height="294" fill="#f5f8f5"/>
    <path d="M48 312L342 18" fill="none" stroke="#55988c" stroke-width="1.8" stroke-dasharray="4 4"/>
    {"".join(cells)}
    <text x="195" y="354" text-anchor="middle">10 mg · pp</text>
    <text transform="translate(10 165) rotate(-90)" text-anchor="middle">25 mg · pp</text>
    </svg>"""


def lead(x):
    s = x["score"]
    m = s["summary"]
    lower, upper = s["bootstrap"]["figure"]["p025_p975"]
    pairs = x["dispersion"]["summaries"]["0.6"]["pairs"]
    average = pairs["common"]
    within = pairs["between"]
    return f"""
<header>
 <div class="kicker">HUMAN WORLD MODEL &nbsp; / &nbsp; 73 &nbsp; · &nbsp; EMPAGLIFLOZIN</div>
 <h1>{p("가상 환자로 임상시험의 차이까지 맞힐 수 있을까?", "Can synthetic patients recover differences in trial outcomes?")}</h1>
 <div class="byline">{p("엠파글리플로진과 당화혈색소 · 공개 자료 후향 분석 · 연구 초안", "Empagliflozin and HbA1c · Retrospective analysis of public data · Research draft")}</div>
 <p>{p("미국 건강조사로 가상 성인을 만들고, 10개 임상시험이 모집한 사람들의 기초 특성에 맞췄다. 시험 평균의 오차는 조금 줄었다. 그러나 한 시험에서 여성과 남성의 차이는 방향까지 빗나갔다.", "We generated synthetic adults from US survey data and matched baseline characteristics in ten trials. Errors in trial means were slightly smaller. In one study, the model reversed the observed direction of the difference between women and men.")}</p>
</header>
<div class="summary">
 <div><b>{n(m["matched"]["mae"], 3)} pp</b><small>{p("17개 위약 대비 효과의 시험별 평균 절대오차", "Trial-weighted mean absolute error across 17 placebo contrasts")}</small></div>
 <div><b>{n(m["figure"]["mae"], 3)} pp</b><small>{p("모든 시험에 −0.71%p를 쓴 경우", "Error from predicting −0.71 pp in every study")}</small></div>
 <div><b>{fmt(lower)} / {fmt(upper)}</b><small>{p("두 오차 차이의 재표집 95% 범위", "95% resampling range for the difference in errors, pp")}</small></div>
</div>
<figure class="hero">{title(1, "두 용량에서 함께 빗나간 시험", "When both amounts miss together")}
 {paired_plot(x)}
 <div class="explain">
 <p><b>{p("한 점이 한 시험이다.", "One point represents one trial.")}</b>
 {p("가로축은 10 mg, 세로축은 25 mg의 예측에서 관측을 뺀 오차다. 양수는 모형이 실제 감소폭을 작게 잡았다는 뜻이다. 숫자는 시험 등록번호 끝 네 자리다.", "Axes show predicted minus observed effects at 10 and 25 mg. Positive values mean too little lowering was predicted. Labels show the last four registry digits.")}</p>
 <p><b>{p("점선에서는 두 오차가 같다.", "The dashed line marks equal errors.")}</b>
 {p(f"7건의 두 오차를 시험별로 평균해 구한 평균제곱근은 {n(average['observed'], 3)}%p다. 두 용량의 차이만 보면 {n(within['observed'], 3)}%p다. 주황색 시험에서는 실제 용량 순서가 뒤집혔다.", f"Across seven trials the root mean square of the average error was {n(average['observed'], 3)} pp. For the difference of errors it was {n(within['observed'], 3)} pp. The orange study reversed the expected ordering.")}</p>
 </div>
</figure>
<p>{p("주 평가 지표는 두 군의 당화혈색소 변화량 차이다. 위약 대비 차이를 예측하는 일과 같은 시험에서 어느 집단의 반응이 더 큰지 예측하는 일을 나눠 검토했다. 모집 인원과 분석 결과가 공개된 시험만 골라 비교했다.", "Our primary target was the between-arm difference in HbA1c change. We separately assessed whether the model could recover differences between subgroups in the same study. We selected trials with public enrollment and outcome summaries.")}</p>
<p class="caution">{p("오차 차이의 범위에 0이 들어간다. 이 결과로 개인이나 인종·민족별 치료 효과, 안전성, 적절한 용량을 판단할 수 없다. 단위 pp는 퍼센트포인트다.", "The range for the error difference includes zero. This analysis cannot establish individual or race-specific effects, safety or suitable dosing. The unit pp means percentage points.")}</p>
{links([(T, "가상 임상시험", "Virtual trial"), (T + "/individual", "한 사람 바꾸기", "Edit a profile"), (T + "/resampling", "시험 다시 모집", "Repeat the trials")])}
"""


def sample(x):
    val = x["validation"]
    corr = val["blocks"]["fast"]["correlations"]["a1c/fpg"]
    methods = val["scores"]
    f = x["forecast"]
    pop = [f["studies"][k]["balance"] for k in f["fixed"]]
    size = [round(b["effective"]) for b in pop]
    contrasts = [
        (key, p(ko, en))
        for key, ko, en in [
            ("correlation", "상관계수 21쌍", "21 correlations"),
            ("all", "집단 평균 전체", "All subgroup means"),
            ("age", "연령대별", "Age bands"),
            ("sex", "기록된 성별", "Recorded sex"),
            ("group", "조사 인종·민족별", "Survey race and origin"),
        ]
    ]
    rows = [
        [label, *(n(methods[k][key], 3) for k in ("independent", "pooled", "joint"))]
        for key, label in contrasts
    ]
    return f"""
  {
        part(
            1,
            "population",
            "모집 모형",
            "RECRUITMENT",
            "누가 시험에 들어오는가",
            "Who enters the trial?",
        )
    }
  <p>{
        p(
            "미국 국민건강영양조사(NHANES)에서 20세 이후 당뇨병 진단을 받았다고 응답한 20–79세 성인을 골랐다. 모든 사람의 당뇨병 유형을 확인할 수는 없다. 임신이 확인된 경우와 필수값이 없는 경우를 제외했다.",
            "From the US National Health and Nutrition Examination Survey (NHANES) we selected adults aged 20–79 who reported a diabetes diagnosis at age 20 or later. Diabetes type was not confirmed for everyone. We excluded known pregnancy and missing required fields.",
        )
    }</p>
  <p class="hint">{
        p(
            "포함 범위는 키 130–208 cm, BMI 18–48 kg/m², eGFR 30–135 mL/min/1.73 m², HbA1c 6.5–10.5%다. 공복검사에는 혈당 75–260 mg/dL 기준을 추가했다.",
            "Supported ranges were height 130–208 cm, BMI 18–48 kg/m², eGFR 30–135 mL/min/1.73 m² and HbA1c 6.5–10.5%. The fasting subset also required glucose of 75–260 mg/dL.",
        )
    }</p>
  <div class="paths">
    <div><strong class="tone">{
        p("학습  ·  2011년부터 2020년 3월", "Training  ·  2011 to March 2020")
    }</strong><p>{
        p(
            "성인 1,547명 중 공복검사 707명. 시기와 검사별 표본 가중치를 반영했다. 가중치만 고려한 유효표본은 약 654명과 298명이다.",
            "1,547 adults, including 707 fasting observations. We used weights specific to each period and examination. Weight-only effective sizes were about 654 and 298.",
        )
    }</p></div>
    <div><strong class="tone">{
        p(
            "이후 조사  ·  2021년 8월부터 2023년 8월",
            "Transfer  ·  August 2021 to August 2023",
        )
    }</strong><p>{
        p(
            f"성인 {val['n']}명 중 공복검사 {val['fasting']}명. 관측된 연령·성별·조사 범주를 유지하고 각 조합에 대해 {val['replicates']}회 생성했다.",
            f"{val['n']} adults, including {val['fasting']} fasting observations. We held age, recorded sex and survey category fixed and drew {val['replicates']} samples per profile.",
        )
    }</p></div>
  </div>
  <p>{
        p(
            "키·체질량지수(BMI)·여과율·당화혈색소·진단 후 기간의 결합분포를 가중 정규 코퓰라와 릿지 회귀로 학습했다. 별도 공복 표본에서는 앞의 변수와 공복혈당의 관계를 학습했다. 시기별 검사법 차이를 보정하고 인종 변수가 없는 CKD-EPI 2021 식으로 사구체여과율(eGFR)을 추정했다.",
            "We fitted a weighted Gaussian copula and ridge regressions for height, BMI, filtration, HbA1c and disease duration. Fasting glucose was fitted conditionally in the fasting subset. We bridged assay changes and used the race-free CKD-EPI 2021 filtration estimate (eGFR).",
        )
    }</p>
  {
        table(
            p(
                "표 1  ·  이후 조사 자료와의 평균 절대 차이",
                "Table 1  ·  Mean absolute discrepancy in the later survey",
            ),
            [
                p("비교", "Target"),
                p("독립", "Independent"),
                p("나이·성별", "Age and sex"),
                p("조사 집단 포함", "With survey group"),
            ],
            rows,
        )
    }
  <p class="hint">{
        p(
            "‘독립’은 측정값 사이의 상관을 제거한 대조 모형이다. 상관계수 행을 제외한 차이는 학습 표준편차 단위다. 집단별 실측 표본이 30명 미만이면 해당 비교에서 뺐다. 공복검사에서는 인종·민족 다섯 범주 중 두 범주만 기준을 넘었다.",
            "Independent draws remove cross-measurement correlations. Mean errors use training SD units. Cells with fewer than 30 records were omitted. Only two of five survey groups qualified for fasting comparisons.",
        )
    }</p>
  <p class="side">{
        p(
            f"HbA1c와 공복혈당의 상관계수는 실측 {n(corr['observed'], 3)}, 생성 {n(corr['joint'], 3)}이었다. 평균적인 상관 오차가 줄어도 이 두 값의 관계는 여전히 약하게 잡혔다.",
            f"The correlation between HbA1c and fasting glucose was {n(corr['observed'], 3)} in the data and {n(corr['joint'], 3)} under joint sampling. The generator still underestimated this association.",
        )
    }</p>
  <h3>{p("모집 분포에서 시험별 분포로", "Matching the study population")}</h3>
  <p>{
        p(
            f"합성 후보 10만 명에 시험별 등록 조건을 적용하고, 기초 연령 평균과 여성 비율에 지수 가중치를 맞췄다. 보고된 경우에는 초기 HbA1c, eGFR, 진단 후 기간도 맞췄다. 고정 용량 시험의 합성 유효표본은 {min(size):,}–{max(size):,}명이다.",
            f"We screened 100,000 candidates using available eligibility criteria and exponentially tilted weights to mean age and female share, adding baseline HbA1c, eGFR and duration when reported. Effective synthetic sizes ranged from {min(size):,} to {max(size):,} across fixed regimens.",
        )
    }</p>
  <p>{
        p(
            "미국의 자기보고 인종·민족은 모집과 검사값 분포에만 쓴다. 같은 임상 입력에서 분류만 바꿔도 약동학과 반응은 같다. 국적이나 유전적 배경을 추론할 수 없고 한국 모집단을 대표하지도 않는다.",
            "Self-reported US race and Hispanic origin inform recruitment and measurement distributions only. Relabeling an otherwise identical profile leaves kinetics and response unchanged. These categories cannot identify ancestry or stand in for a Korean population.",
        )
    }</p>
  {links([(T + "/design", "모집 조건 바꾸기", "Change recruitment")])}</section>"""


def example():
    q = g.generate(1, seed=1245)
    time = np.linspace(0, 24, 241)
    weeks = np.linspace(0, 24, 97)
    data = []
    for rf in (q["egfr"][0], 35.0):
        model = r.parameters({**q, "egfr": np.array([rf])})
        state = r.response(model, 10, 24)
        plasma = r.plasma(model, 10, time)["plasma"][0]
        effect = [r.response(model, 10, t)["delta_a1c"][0] for t in weeks]
        data.append(
            {
                "egfr": rf,
                "cl": model["cl"][0],
                "auc": state["auc"][0],
                "fpg": state["delta_fpg"][0],
                "h": state["delta_a1c"][0],
                "level": plasma,
                "delta": effect,
            }
        )
    return q, data


def paths(data, key):
    hours = key == "level"
    floor, ceiling = (0, 200) if hours else (-1, 0)

    def yy(v):
        return 16 + (ceiling - v) * 160 / (ceiling - floor)

    def xx(t):
        return 50 + 300 * t

    body = []
    for u in np.linspace(floor, ceiling, 5):
        y = yy(u)
        body.append(
            f'<path stroke="#ccdcd8" d="M50 {y}H350"/><text x="42" y="{y + 4}" text-anchor="end">{n(u, 0 if hours else 2)}</text>'
        )
    for t in range(0, 25, 4):
        body.append(f'<text x="{xx(t / 24)}" y="196" text-anchor="middle">{t}</text>')
    for j, line in enumerate(data):
        values = line[key]
        assert floor <= min(values) <= max(values) <= ceiling
        points = " ".join(
            f"{xx(i / (len(values) - 1)):.2f},{yy(v):.2f}" for i, v in enumerate(values)
        )
        color = (TEAL, RUST)[j]
        dash = 'stroke-dasharray="7 4"' if j else ""
        body.append(
            f'<polyline points="{points}" fill="none" stroke="{color}" {dash} stroke-linejoin="round" stroke-width="3"/><circle cx="350" cy="{yy(values[-1]):.2f}" r="4" fill="{color}"/>'
        )
    return f'<svg viewBox="0 0 369 206" role="img" aria-label="{"ng/mL × h" if hours else "pp × weeks"} · eGFR 99.9 / 35">{"".join(body)}</svg>'


def profile():
    q, data = example()
    a0, a1 = data
    diff = 100 * (a1["auc"] / a0["auc"] - 1)
    ratios, check = verify.references()
    reference = " / ".join(n(v["reported"]) for v in check.values())
    ours = " / ".join(n(v["latent"], 3) for v in check.values())
    rows = [
        [n(v["egfr"], 1), n(v["cl"]), n(v["auc"], 1), n(v["fpg"], 1), n(v["h"], 3)]
        for v in data
    ]
    return f"""
  {
        part(
            2,
            "profile",
            "한 사람의 모의실험",
            "ONE VIRTUAL PROFILE",
            "혈장 노출량이 늘어도 혈당은 덜 내려갈 수 있다",
            "More exposure can coexist with less glucose lowering",
        )
    }
  <p>{
        p(
            f"가상 인물 S0001은 {int(q['age'][0])}세 남성이다. BMI {n(q['bmi'][0], 1)}, 공복혈당 {n(q['fpg'][0], 0)} mg/dL, HbA1c {n(q['a1c'][0])}%다. 시드 1245의 첫 번째 표본에서 미관측 개인차까지 고정하고 eGFR만 바꿨다. 과거 10 mg 시험 조건을 사용한 계산 예다.",
            f"S0001 is a synthetic man aged {int(q['age'][0])} with BMI {n(q['bmi'][0], 1)}, fasting glucose {n(q['fpg'][0], 0)} mg/dL and HbA1c {n(q['a1c'][0])}%. We varied only eGFR in the first profile from seed 1245, holding latent effects fixed. This example uses the historical 10 mg arm.",
        )
    }</p>
  <div class="legend"><b class="deep">eGFR {
        n(a0["egfr"], 1)
    }</b><b class="rust">eGFR 35</b>mL/min/1.73 m²</div>
  <div class="duo">
   <figure>{title("2A", "반복 투여 주기의 혈장 농도", "Periodic plasma concentration")}{
        paths(data, "level")
    }<small>ng/mL · {p("투여 후 시간", "Hours since event")}</small></figure>
   <figure>{title("2B", "위약 대비 당화혈색소 변화", "HbA1c change vs placebo")}{
        paths(data, "delta")
    }<small>pp · {p("추적 주차", "Weeks of follow-up")}</small></figure>
  </div>
  {
        table(
            p(
                "표 2  ·  혈장 지표와 24주 모의 차이",
                "Table 2  ·  Exposure and simulated differences at week 24",
            ),
            [
                "eGFR",
                "CL/F<small>L/h</small>",
                "AUC<small>ng·h/mL</small>",
                "Δ FPG<small>mg/dL</small>",
                "Δ HbA1c<small>pp</small>",
            ],
            rows,
        )
    }
  <p>{
        p(
            f"여과율이 낮아지면 겉보기 청소율(CL/F)이 줄어 주기 노출량(AUC)이 {n(diff, 1)}% 커졌다. 한편 혈당 반응의 최대 크기도 여과율에 따라 달라져 공복혈당(FPG)과 당화혈색소 감소폭은 작아졌다.",
            f"Lower filtration reduced apparent clearance (CL/F), increasing interval exposure (AUC) by {n(diff, 1)}%. The glucose response ceiling also depends on filtration. The reductions in fasting plasma glucose (FPG) and HbA1c became smaller.",
        )
    }</p>
  <h3>{p("두 시계를 잇는 가정", "Linking two time scales")}</h3>
  <p>{
        p(
            "흡수 지연 30분과 이전 투여분을 포함한 경구 2구획 해를 썼다. 반응식은 주기 AUC를 nM·h로 환산한 A로 구동한다. F는 공복혈당 차이(mM), H는 HbA1c 차이(%p)이며 0에서 시작한다. B는 추정 기초 혈당이다.",
            "An oral two-compartment solution includes a 30-minute lag and prior events. The driver A is periodic AUC in nM·h. F and H are fasting glucose (mM) and HbA1c (pp) differences starting at zero. B is estimated baseline glucose.",
        )
    }</p>
  <div class="eq"><span>S = G<sub>max</sub> A / (703 + A)</span><span>dF/dt = −0.0407 [(1 + S) F + S B]</span><span>dH/dt = k<sub>H</sub> (0.466 F − H)</span></div>
  <p class="hint">{
        p(
            f"시간 단위는 h다. Baron 등의 그림 3에 실린 25 mg의 24주 변화 세 값은 {reference}%p, 고정효과 재계산은 {ours}%p였다. eGFR 60 대 100의 AUC 증가는 {n(ratios[60])}%였다. 모형 개발 자료의 재현 점검이다.",
            f"Time is in hours. Three published 24-week 25 mg examples in Baron et al., Fig. 3 gave {reference} pp. Our fixed-effects replay gave {ours} pp. The AUC increase for eGFR 60 vs 100 was {n(ratios[60])}%. These are checks against development data.",
        )
    }</p>
  {links([(T + "/individual", "직접 바꿔 보기", "Vary one input")])}</section>"""


def registry(x):
    s = x["score"]
    errors = s["primary"]
    m = s["summary"]
    scores = s["calibration"]
    pred = x["forecast"]["studies"]
    lines = []
    for k, arms in errors.items():

        def pairs(field, dec, sign=False, arms=arms):
            def value(mg):
                if mg not in arms:
                    return "—"
                y = arms[mg]
                a = y["truth"]
                b = y["errors"]["matched"]
                return n([a, a + b, b][field], dec, sign)

            return '<span class="sep"> / </span>'.join(value(mg) for mg in ("10", "25"))

        lines.append(
            [
                trial(k),
                pred[k]["protocol"]["weeks"],
                pairs(0, 2),
                pairs(1, 3),
                pairs(2, 3, True),
            ]
        )
    baseline_names = [
        ("matched", "모집 조건과 평균", "Screen and balance"),
        ("figure", "상수 −0.71", "Constant −0.71"),
        ("reference", "고정된 기준 인물", "Reference profile"),
        ("survey", "선별 없는 모집", "Unselected survey"),
        ("screen", "모집 조건만", "Screen only"),
        ("pooled", "조사 범주항 제외", "Omit survey group terms"),
        ("measured", "공복혈당 직접 입력", "Direct fasting glucose"),
    ]
    summary = [
        [p(ko, en), n(m[key]["mae"], 3), fmt(m[key]["bias"]), n(m[key]["rmse"], 3)]
        for key, ko, en in baseline_names
    ]
    gap = m["pooled"]["mae"] - m["matched"]["mae"]
    return f"""
  {part(3, "registry", "시험 단위 평가", "TRIAL MEANS", "등록된 시험 결과를 얼마나 맞혔나", "Agreement with registered results")}
  <p>{p("위약에 비해 HbA1c가 얼마나 더 변했는지 비교했다. 같은 배경 치료를 받는 두 군의 변화량을 뺀다. 시험별로 먼저 평균한 뒤 10건에 같은 비중을 줬다. 분석 방법은 시험마다 달랐다.", "We subtracted the control change in HbA1c from the active-arm change on the same background. We averaged losses within each trial, then weighted the ten trials equally. Registered analyses differed across studies.")}</p>
  {table(p("표 3  ·  시험별 10 mg / 25 mg, 단위 %p", "Table 3  ·  Each trial at 10 mg / 25 mg, in pp"), [p("등록번호", "Study"), p("주", "Wk"), p("실측", "Observed"), p("예측", "Model"), p("예측 − 실측", "Error")], lines)}
  <p class="hint">{p("각 칸은 10 mg, 25 mg 순이다. 대시는 해당 비교가 없다는 뜻이다. 같은 시험에서는 두 군이 위약군을 공유한다. 16개 직접 보고 대비값과 군 평균의 차이는 최대 0.01%p였다.", "The first and second entries are 10 and 25 mg. Dashes mark unavailable comparisons. Both doses share a placebo arm. The 16 available direct contrasts differed from arm subtraction by at most 0.01 pp.")}</p>
  {table(p("표 4  ·  시험별 동일 가중 오차, 단위 %p", "Table 4  ·  Equally weighted trial errors, in pp"), [p("계산 조건", "Specification"), "MAE", p("편향", "Bias"), "RMSE"], summary)}
  <p class="hint">{p(f"MAE는 평균 절대오차, RMSE는 평균제곱근오차다. 시험을 하나씩 제외해도 주 분석의 MAE는 세 대조 방법보다 작았다. 사후 시험 단위 재표집 2만 회에서는 세 차이 모두 95% 범위에 0이 있었다. 조사 집단 반영 여부의 차이는 {n(gap, 5)}%p였다.", f"MAE is mean absolute error and RMSE is root mean squared error. The matched model retained a lower MAE than the three planned controls after every single study omission. All three post hoc 95% ranges from 20,000 whole-trial resamples included zero. Omitting survey group terms changed MAE by {n(gap, 5)} pp.")}</p>
  <p class="side">{p(f"등록번호순 앞 5건의 편향을 보정하려고 {fmt(scores['adjustment'])}%p를 더하면 뒤 5건의 MAE가 {n(scores['before']['matched']['mae'], 3)}에서 {n(scores['after']['mae'], 3)}%p로 커졌다. 이 보정은 적용하지 않았다.", f"Adding {fmt(scores['adjustment'])} pp to offset bias in the first five by registry ID raised MAE on the last five from {n(scores['before']['matched']['mae'], 3)} to {n(scores['after']['mae'], 3)} pp. We rejected the correction.")}</p>
  {links([(T + "/validation", "군별 인원과 원자료", "Arm sizes and sources")])}</section>"""


def cases(x):
    c = x["cases"]
    g = x["glucose"]["summary"]
    mat = c["replay"]
    orig = mat["original"]
    m = c["extracted"]["paper"]
    sugar = c["contrasts"]
    k1, k2 = "NCT02453555", "NCT04233801"
    labels = [
        ("original", "기존 입력", "Original"),
        ("bmi", "BMI 추가", "Add BMI"),
        ("fpg", "공복혈당 추가", "Add fasting glucose"),
        ("expanded", "다섯 값 추가", "Add all five"),
    ]
    rows = [
        [p(ko, en), n(mat[k]["fpg"]), n(mat[k]["hba1c"], 3), fmt(mat[k]["error"])]
        for k, ko, en in labels
    ]
    meal = []
    for mg, v in sugar.items():
        label = mg + " mg"
        for key, ko, en in [
            ("fpg", "공복", "Fasting"),
            ("ppg", "식후 2시간", "2 h after meal"),
        ]:
            amount = v[key]
            color = TEAL if key == "fpg" else NAVY
            meal.append(
                f'<div class="bar"><span>{label} · {p(ko, en)}</span><i style="--w:{100 * abs(amount) / 65:.3f}%;--ink:{color}"></i><b>{n(amount)}</b></div>'
            )
    return f"""
  {part(4, "cases", "오차 추적", "ERROR ANALYSIS", "검사값을 더 넣으면 빗나간 이유를 알 수 있을까?", "Can more measurements explain a miss?")}
  <p>{p(f"같은 시점의 공복혈당을 보고한 6건, 11개 비교에서 공복혈당 예측의 평균 절대오차는 {n(g['model']['mae'])} mg/dL였다. 모든 비교에 −25 mg/dL를 쓴 값은 {n(g['constant']['mae'])} mg/dL였다. 결과를 확인한 뒤 아래 두 사례를 골랐다.", f"Across 11 same-visit comparisons from six trials, mean absolute error in fasting glucose was {n(g['model']['mae'])} mg/dL, compared with {n(g['constant']['mae'])} mg/dL from always predicting −25 mg/dL. We selected these two examples after seeing the outcomes.")}</p>
  <h3>{trial(k1)} &nbsp; {p("가장 큰 HbA1c 오차", "The largest HbA1c miss")}</h3>
  <p>{p("일본 리나글립틴 병용 시험의 24주 차이는 −1.14%p였다. 논문에 실린 투여 전 평균 BMI, HbA1c, 공복혈당, eGFR, 당뇨병 기간을 추가로 맞추고 같은 식으로 다시 계산했다.", "The 24-week contrast on linagliptin in Japan was −1.14 pp. We reapplied the same equations after matching published baseline means for BMI, HbA1c, fasting glucose, eGFR and diabetes duration.")}</p>
  {table(p("표 5  ·  추가로 맞춘 기초값에 따른 변화", "Table 5  ·  Matching additional baseline means"), [p("조건", "Inputs"), "Δ FPG<small>mg/dL</small>", "Δ HbA1c<small>pp</small>", p("오차", "Error") + "<small>pp</small>"], rows)}
  <p class="hint">{p(f"논문이 보고한 24주 공복혈당 차이 {n(m['contrast'])} mg/dL를 기존 모형의 환산식에 대입하면 오차는 {fmt(orig['remaining'])}%p다. 이 계산에는 미래값이 필요하다. 전체 6건에서도 같은 대입으로 HbA1c MAE는 {n(g['hba1c']['mae'], 3)}에서 {n(g['remaining']['mae'], 3)}%p로 줄었지만 RMSE는 {n(g['hba1c']['rmse'], 3)}에서 {n(g['remaining']['rmse'], 3)}%p로 커졌다.", f"Inserting the published week-24 fasting contrast of {n(m['contrast'])} mg/dL into the original conversion leaves an error of {fmt(orig['remaining'])} pp. This calculation uses a future value. Across the six studies that substitution reduced HbA1c MAE from {n(g['hba1c']['mae'], 3)} to {n(g['remaining']['mae'], 3)} pp while raising RMSE from {n(g['hba1c']['rmse'], 3)} to {n(g['remaining']['rmse'], 3)} pp.")}</p>
  <h3>{trial(k2)} &nbsp; {p("같은 날에도 공복과 식후가 달랐다", "Different fasting and post-meal responses")}</h3>
  <figure>{title(3, "24주 공복과 식후 두 시간의 위약 대비 변화량", "Week 24 glucose contrasts against placebo")}
    <p class="hint">{p("중국 인슐린 병용 시험 · 막대 길이는 감소폭", "Insulin background in China · Bar length indicates size of reduction")} · mg/dL</p>
    {"".join(meal)}
  </figure>
  <p>{p("두 용량에서 모두 식후 차이가 더 컸다. 특정 시점의 공복과 식후 두 값만으로 하루 전체 혈당이나 HbA1c 변화를 복원할 수는 없다. 다음 검증에는 식사 시간과 연속혈당 기록, 적혈구 관련 측정값이 함께 필요하다.", "Both amounts showed larger post-meal contrasts. Two readings cannot recover the daily glucose profile or establish its contribution to HbA1c. A follow-up test needs meal times, continuous glucose data and measures of red cell physiology.")}</p>
  <p class="side">{p("모집된 사람들의 차이, 병용 치료와 측정법이 각각 얼마나 영향을 줬는지는 분리할 수 없다. 두 시험에 특화한 보정은 넣지 않았다.", "These data cannot separate selection, concomitant treatment and measurement effects. Neither case supplied a study-specific correction.")}</p>
  </section>"""


def gradients(x):
    q = x["subgroup_score"]
    overall = q["all"]
    k = "NCT02589639"
    methods = ["registry", "expanded", "constant"]
    names = [
        ("age", "연령", "Age"),
        ("a1c", "초기 HbA1c", "Initial HbA1c"),
        ("bmi", "BMI", "BMI"),
        ("female", "기록된 성별", "Recorded sex"),
        ("egfr", "eGFR", "eGFR"),
    ]
    rows = [
        [p(ko, en), *(n(overall[m]["by_split"][split]["gradient"], 3) for m in methods)]
        for split, ko, en in names
    ]
    rows.append(
        [p("다섯 분류", "All five"), *(n(overall[m]["gradient"], 4) for m in methods)]
    )
    rows.append(
        [
            p("양 군 ≥20명", "Both n ≥20"),
            *(n(q["at_least_20"][m]["gradient"], 3) for m in methods),
        ]
    )
    cases = [row for row in q["rows"] if row["split"] == "female"]
    sides = [
        [
            p("여성", "Women") if a["level"] == "female" else p("남성", "Men"),
            a["mg"],
            f"{a['active']} / {a['control']}",
            n(a["observed"]) + f"<small>[{n(a['ci'][0])}, {n(a['ci'][1])}]</small>",
            n(a["registry"], 3),
        ]
        for a in cases
    ]

    def diff(m):
        return " / ".join(
            fmt(e[m] - b[m], 2 if m == "observed" else 3)
            for b, e in zip(cases[:2], cases[2:], strict=True)
        )

    new, old = overall["expanded"], overall["registry"]
    return f"""
  {
        part(
            5,
            "subgroups",
            "시험 안의 차이",
            "WITHIN A TRIAL",
            "시험 평균이 맞아도 하위집단은 다를 수 있다",
            "A trial mean can hide subgroup errors",
        )
    }
  <p>{trial(k)} · {
        p(
            "일본 인슐린 병용 시험의 16주 결과를 Sone 등의 보충 그림 S2와 대조했다. 두 집단에서 각각 위약 대비 차이를 구한 뒤 다시 뺐다. 26개 추정치로 22개 차이를 계산해 분류 내 모든 쌍, 두 용량, 다섯 분류에 차례로 같은 비중을 줬다.",
            "We compared 16-week forecasts with Figure S2 of Sone et al. in a Japanese trial on background insulin. We subtracted one subgroup’s effect against placebo from another’s. From 26 estimates we formed 22 differences, averaging equally over pairs within a split, then amounts, then splits.",
        )
    }</p>
  {
        table(
            p(
                "표 6  ·  집단 간 차이의 평균 절대오차, 단위 %p",
                "Table 6  ·  Mean absolute error of subgroup differences, pp",
            ),
            [
                p("분류", "Split"),
                p("기존", "Original"),
                p("기초값 추가", "Extra means"),
                p("차이 0", "Zero difference"),
            ],
            rows,
        )
    }
  <p class="hint">{
        p(
            f"연령, 초기 HbA1c와 eGFR에서는 기존 모형의 오차가 작았다. 성별과 BMI에서는 모든 집단에 같은 효과를 준 경우가 더 가까웠다. 기초값 네 가지를 추가해도 차이의 MAE는 {n(old['gradient'] - new['gradient'], 6)}%p만 줄었고, 각 집단 효과의 MAE는 {n(old['cell'], 3)}에서 {n(new['cell'], 3)}%p로 커졌다.",
            f"The model was closer for age, baseline HbA1c and eGFR. Predicting no difference was closer for sex and BMI. Four extra baseline means cut gradient MAE by only {n(old['gradient'] - new['gradient'], 6)} pp and raised the MAE of subgroup effects from {n(old['cell'], 3)} to {n(new['cell'], 3)} pp.",
        )
    }</p>
  {
        table(
            p(
                "표 7  ·  성별로 본 위약 대비 효과, 단위 %p",
                "Table 7  ·  Placebo contrasts by recorded sex, pp",
            ),
            [
                p("성별", "Sex"),
                "mg",
                p("시험 / 대조", "Active / control"),
                p("실측 [95% CI]", "Observed [95% CI]"),
                p("모형", "Model"),
            ],
            sides,
        )
    }
  <p>{
        p(
            f"여성에서 남성을 뺀 차이는 10 / 25 mg에서 실측 {diff('observed')}%p, 예측 {diff('registry')}%p였다. 상호작용 P는 {n(cases[0]['p'], 4)}다. 관측된 방향도 성별에 따른 약효 차이를 확정할 근거로는 부족하다.",
            f"For women minus men at 10 / 25 mg the observed differences were {diff('observed')} pp and forecasts were {diff('registry')} pp. The interaction P value was {n(cases[0]['p'], 4)}. The observed direction alone cannot establish effect modification by sex.",
        )
    }</p>
  <p class="caution">{
        p(
            "전체 결과와 정성적 논의를 읽은 뒤 하위집단 예측을 고정했다. 한 시험의 같은 사람들이 여러 분류에 들어간다. 그림의 보정 추정치와 합성 가중평균의 정의도 다르다. 이 시험에는 인종·민족을 비교할 자료가 없다.",
            "We froze subgroup estimates after seeing the overall result and qualitative discussion. The same participants enter several splits. Adjusted estimates differ in definition from simulated weighted means. This study supplies no race or ethnicity contrast.",
        )
    }</p>
  {
        links(
            [
                (
                    T + "/subgroups",
                    "26개 추정치와 구간",
                    "View all 26 estimates and intervals",
                )
            ]
        )
    }</section>"""


def repeat_graph(studies):
    def pos(x):
        assert -0.4 <= x <= 0.4
        return f"{(x + 0.4) * 125:.4f}%"

    rows = []
    for key, study in studies.items():
        if "25-10" not in study["contrasts"]:
            continue
        v = study["contrasts"]["25-10"]
        lo, _, hi = v["scenarios"]["0.6"]["q"]
        rows.append(f"""<div class="range-row">{trial(key)}
          <div class="rail" aria-hidden="true">
            <i style="left:{pos(lo)};width:{(hi - lo) * 125:.4f}%"></i>
            <b style="left:{pos(v["paired"])}"></b><em style="left:{pos(v["observed"])}"></em>
          </div>
          <strong>{fmt(v["observed"], 2)} <small>[{n(lo, 3)}, {fmt(hi, 3)}]</small></strong></div>""")
    return f"""<figure>{title(4, "25 mg군과 10 mg군의 HbA1c 변화량 차이", "HbA1c change at 25 minus 10 mg")}
      <div class="diagram">
      <div class="range-row keyrow"><b>{p("등록번호", "Trial")}</b><div class="bounds"><span>−0.4</span><span>−0.2</span><span>0</span><span>+0.2</span><span>+0.4</span></div><strong>{p("실측 [모의 95%]", "Study [simulated 95%]")}</strong></div>
      {"".join(rows)}
      </div>
      <p class="hint"><b class="deep">◆ {p("짝비교", "Paired")}</b> &nbsp; <b class="rust">● {p("실측", "Registered")}</b> &nbsp; {p("막대는 재모집 분포의 중앙 95%", "Bars show the middle 95% of repeats")} · pp · σ = 0.60 pp</p>
     </figure>"""


def dispersion(x):
    d = x["dispersion"]
    root = d["summaries"]
    examples = d["studies"]["NCT01734785"]["contrasts"]["25-10"]["scenarios"]
    rows = []
    for key, v in root.items():
        common = v["pairs"]["common"]
        between = v["pairs"]["between"]
        rows.append(
            [
                n(float(key)),
                f"{v['control']['outside']} / 17",
                f"{v['active']['outside']} / 7",
                n(common["root_mean_variance"], 3),
                n(between["root_mean_variance"], 3),
            ]
        )
    pair = root["0.6"]["pairs"]
    trial = examples["0.6"]
    return f"""
  {
        part(
            6,
            "resampling",
            "사후 실험",
            "POST HOC REPEATS",
            "모집과 배정만 바꿔도 생기는 차이",
            "Variation from recruitment and allocation",
        )
    }
  <p>{
        p(
            "시험별로 가중한 후보 분포에서 군별 보고 인원만큼 매번 새로 뽑아 2만 회 반복했다. 각 개인에게 독립적인 평균 0의 정규 배경 변화 한 개를 더했다. 기본 표준편차 σ는 NCT01370005 위약군 271명의 12주 변화량에서 가져왔다.",
            "For each study we sampled fresh recruits from its weighted distribution at the reported arm sizes in 20,000 repeats. Each person received an independent mean-zero Gaussian background change. The default SD σ came from week-12 changes among 271 placebo participants in NCT01370005.",
        )
    }</p>
  {repeat_graph(d["studies"])}
  <p>{
        p(
            f"NCT01734785에서 관측한 순서 역전은 기본 가정에서 {trial['above_zero']:,}회 나타났다. 실측 +0.09%p 이상은 {trial['at_least_observed']:,}회였다. 같은 기준에서 σ가 0이면 {examples['0.0']['at_least_observed']:,}회, 1이면 {examples['1.0']['at_least_observed']:,}회다.",
            f"Under the default assumptions {trial['above_zero']:,} repeats reversed the order in NCT01734785. Only {trial['at_least_observed']:,} reached the observed +0.09 pp or higher. At σ of zero and one, the corresponding counts were {examples['0.0']['at_least_observed']:,} and {examples['1.0']['at_least_observed']:,}.",
        )
    }</p>
  {
        table(
            p(
                "표 8  ·  중앙 95% 밖의 비교 수와 모의 오차 규모",
                "Table 8  ·  Counts outside the middle 95% and model RMS scales",
            ),
            [
                "σ · pp",
                p("위약 대비", "vs control"),
                p("25 − 10", "25 − 10"),
                p("평균 · pp", "Average · pp"),
                p("차이 · pp", "Difference · pp"),
            ],
            rows,
        )
    }
  <p class="hint">{
        p(
            f"마지막 두 열은 두 오차의 평균과 차이에 대해 각각 구한 이론적 평균분산의 제곱근이다. 그림 1의 실측값은 {n(pair['common']['observed'], 3)}, {n(pair['between']['observed'], 3)}%p다. 군별 평균의 분산을 V로 쓰면 전자는 V₀ + (V₁₀ + V₂₅)/4, 후자는 V₁₀ + V₂₅를 시험별로 계산한다.",
            f"The last columns take the square root of the mean variance for the average and difference of errors. Observed RMS values in Figure 1 were {n(pair['common']['observed'], 3)} and {n(pair['between']['observed'], 3)} pp. With arm mean variance V, the study variances are V₀ + (V₁₀ + V₂₅)/4 and V₁₀ + V₂₅, respectively.",
        )
    }</p>
  <p class="side">{
        p(
            "두 용량이 함께 빗나간 정도는 기본 가정에서 예상한 값보다 컸다. σ를 1로 늘리면 분포는 넓어지지만 평균 예측은 그대로다. 이 범위로 임상 성공 확률을 계산할 수 없다.",
            "Shared misses were larger than expected at the default scale. Raising σ to one widens ranges without moving forecasts. These ranges cannot establish clinical success probabilities.",
        )
    }</p>
  {
        links(
            [
                (T + "/randomized", "같은 사람 재배정", "Reallocate a cohort"),
                (T + "/resampling", "새로 모집해 비교", "Resample the trials"),
            ]
        )
    }</section>"""


def sources(x):
    forecast, score = x["forecast"], x["score"]
    order = [
        (forecast["plan"], "설계", "Plan"),
        (forecast["fit"], "모집기", "Generator"),
        (score["lock"], "평균", "Means"),
        (x["glucose"]["plan"], "혈당", "Glucose"),
        (x["subgroup_score"]["lock"], "집단 차이", "Subgroups"),
    ]
    locks = " · ".join(
        f'{p(ko, en)} <a href="{BASE}/commit/{v}">{v[:8]}</a>' for v, ko, en in order
    )
    reports = " · ".join(
        doc(k, p(ko, en))
        for k, ko, en in [
            ("PLAN", "분석 계획", "Plan"),
            ("FIT", "생성", "Fit"),
            ("LOCK", "약동학", "Kinetics"),
            ("", "시험 평균", "Trial means"),
            ("GLUCOSE", "사례", "Cases"),
            ("SUBGROUPS", "하위집단", "Subgroups"),
            ("PARALLEL", "배정", "Allocation"),
            ("DISPERSION", "재모집", "Repeats"),
        ]
    )

    def cite(k):
        return " · ".join(
            f'<a href="https://pubmed.ncbi.nlm.nih.gov/{num}/">{key} ({num})</a>'
            for key, num in k.items()
        )

    extra = score["step"]
    return f"""
    {part(7, "sources", "한계와 재현", "SCOPE AND REPRODUCTION", "다음 시험에서 무엇을 검증해야 할까?", "What should the next study test?")}
    <h3>{p("자료를 읽은 순서", "Order of information")}</h3>
    <p>{p("선택한 등록시험은 이미 공개돼 있었다. 기존 논문과 시험 정보를 알고 있었고 이 저장소의 다른 분석에서 이후 연도의 조사 자료를 사용한 적이 있다. 아래 기록은 내부 분석 순서다. 전향 등록이나 눈가림을 뜻하지 않는다.", "The selected trials were already public. We knew related literature and protocols, and later survey files had been used elsewhere in this project. The commits document an internal sequence. This was not a prospective or blinded experiment.")}</p>
    <p class="fit">{locks}</p>
    <p>{p("모집기를 먼저 고정한 뒤 이후 조사의 해당 표본을 확인했다. 모형 개발 논문이 사용한 10개 시험을 제외하고 공개 시험의 기초 자료로 예측을 저장한 뒤 HbA1c 결과를 추출했다. 사례 선택과 재모집 분석은 결과 확인 뒤에 했다.", "We fixed the generator before evaluating the later survey subset. We excluded ten development trials, saved predictions using baseline information and then extracted HbA1c outcomes. Case selection and repeat analyses followed outcome inspection.")}</p>
    <p class="hint">{trial(forecast["stepped"])} · {p(f"4주 후 10에서 25 mg으로 바뀐 24주 시험은 별도다. 실측 {n(extra['truth'], 2)}%p, 예측 {n(extra['truth'] + extra['errors']['matched'], 3)}%p였다. 이 시험은 집단 간 효과를 비교하지 못한다.", f"The 24-week study switching from 10 to 25 mg after four weeks was separate. Observed {n(extra['truth'], 2)} pp, predicted {n(extra['truth'] + extra['errors']['matched'], 3)} pp. It cannot identify a between-group effect.")}</p>
    <p>{p("모형에는 논문이 보고한 청소율과 말초 분포용적의 공분산을 반영했다. 병용이 필수인 시험에는 메트포르민 항을 적용했다. 인슐린 조절과 복약 누락을 모의하지 않았다. 농도는 전신 혈장 값이며 개인별 장기 농도는 알 수 없다.", "The simulator retains the reported covariance of clearance and peripheral volume. It applies the metformin term when required by design. Insulin titration and missed doses were omitted. Plasma concentrations do not resolve individual organs.")}</p>
    <h3>{p("후속 연구 설계", "Next evaluation")}</h3>
    <ul>
      <li>{p("다른 기관과 등록 시기의 시험을 미리 분리한다. 기초 공복혈당, 식사와 연속혈당, 신장 기능, 배경 치료별 자료 범위를 기록한다.", "Hold out studies from other sites and periods in advance. Document support in baseline fasting and continuous glucose, meals, renal function and concomitant therapies.")}</li>
      <li>{p("치료 변경·결측 처리와 비교 대상을 정하고 시험별 평균, 집단 차이와 구간 보정도를 따로 평가한다. 대조 방법과 실패 기준도 결과 전에 공개한다.", "Align estimands, treatment changes and missing data rules. Score trial means, subgroup contrasts and interval calibration separately. Publish controls and failure criteria before accessing outcomes.")}</li>
      <li>{p("개인 예측에는 동의와 적절한 접근 통제를 갖춘 반복 측정 자료가 필요하다. 한 치료에서 관측한 값으로 다른 치료의 개인별 결과는 확인할 수 없다.", "Personal forecasts require appropriately governed longitudinal data. An outcome under one treatment does not reveal the same individual’s outcome under another.")}</li>
    </ul>
    <h3>{p("자료·방법·코드", "Sources, methods and code")}</h3>
    <ol class="refs">
      <li>CDC/NCHS · <a href="https://wwwn.cdc.gov/nchs/nhanes/">NHANES</a> · <a href="https://wwwn.cdc.gov/nchs/nhanes/tutorials/weighting.aspx">{p("가중치", "Weights")}</a> · <a href="{ROOT}cohort_sources.json">{p("원자료 체크섬", "Source checksums")}</a></li>
      <li>{p("모형과 임상 논문", "Kinetics and trials")} · {cite(PAPERS)} · <a href="{x["subgroups"]["supplement"]}">Fig. S2</a></li>
      <li>{p("2026년 가상 집단·임상시험 방법론", "Virtual populations and trial methods, 2026")} · {cite(CONTEXT)}</li>
      <li>{reports} · <a href="{ROOT}cohort_paper.py">{p("그림·표 생성", "Report code")}</a> · <a href="{BASE}/tree/main/src/human_worldmodel/trials">{p("모형", "Model")}</a></li>
    </ol>
    <p class="caution">{p("동료 심사 전 연구 초안이다. 반응식은 엠파글리플로진과 혈당 지표에 한정되며, 장기별 농도·부작용·신약의 임상 효과를 검증하지 않았다.", "Research draft without peer review. The response model covers empagliflozin and glycemic measures only. Organ concentrations, adverse events and novel drug effects remain unvalidated.")}</p>
    </section>"""


def render():
    x = read()
    return f"""<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>가상 환자로 임상시험의 차이까지 맞힐 수 있을까? · Synthetic trial populations · Human World Model</title>
<style>{a.e.CSS}{a.e.STYLE}{STYLE}</style></head>
<body><input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>{lead(x)}{sample(x)}{profile()}{registry(x)}{cases(x)}{gradients(x)}{dispersion(x)}{sources(x)}</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}{T}">Human World Model · 3D ↗</a></footer>
</body></html>
"""


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    flag = cli.add_mutually_exclusive_group(required=True)
    flag.add_argument("--write", action="store_true")
    flag.add_argument("--check", action="store_true")
    page = render()
    if cli.parse_args().write:
        PAGE.write_text(page, encoding="utf-8")
    if PAGE.read_text(encoding="utf-8") != page:
        raise ValueError("Stale synthetic trial report")
    print(PAGE.name, len(page.encode()))
