"""Typeset a bilingual, offline report of two locked rate comparisons."""

from __future__ import annotations

import argparse
import json
import math
from hashlib import sha256

from tools.evidence import cohort_browser as browser
from tools.evidence import cohort_paper as old

p, n, links = old.p, old.n, old.links
part, title = old.part, old.title
PAGE = old.PAGE.with_name("trial-response.html")
ROOT, SITE, BASE = old.ROOT, old.SITE, old.BASE
LEE, LIM = "NCT05566028", "NCT07076056"
NAMES = {LEE: "Lee", LIM: "Lim"}
METHOD = ("linked", "mean", "independent")
DIGEST = {
    "threshold": "9067899a7bc58bf3d474437cfa6162823ef079b98e97b1c834a3b9a93ebd719f",
    "threshold_score": "0099532d6aa3d8290c42bdebab27a64b34f2fd3e8b547bafcd96249432309864",
    "korea": "1b9cafd3f0e029f5640cfe15fbb1f18707161cd60411cdc1affecd295f9a7150",
    "korea_score": "288af5a2c3761ba70261f1ef1099845dce811905fff0f462f1fd12705c00bb00",
    "korea_diagnostics": "302ac15e7b271054d5ac9d5e23a3b01a06d228eee49785c202173e0e9f0a0eb9",
}
KOTITLE = "평균은 비슷한데 왜 목표 도달률은 다를까?"
ENTITLE = "Why can similar averages hide different response rates?"
ARM = p("군", "Arm")
OBS = p("관측", "Observed")
SIM = p("예측", "Model")
ERR = p("오차", "Error")
ORIG = p("기존", "Original")
FIT = p("학습", "Fitted")
GAP = p("군 간 차이", "Gap")
DOSES = ("control", "10", "25")


def table(caption, columns, rows):
    if not rows or any(len(values) + 1 != len(columns) for _, values in rows):
        raise ValueError("Inconsistent cells in the rate comparison")
    return old.table(caption, columns, [(label, *values) for label, values in rows])


def read():
    out = {}
    for k, digest in DIGEST.items():
        raw = (old.HERE / f"cohort_{k}.json").read_bytes()
        if sha256(raw).hexdigest() != digest:
            raise ValueError(f"Review the rate report against {k}")
        out[k] = json.loads(raw)
    out["rates"] = browser.responders()
    return out


def sig(v, q=2):
    return n(v, q, True)


def pct(v):
    return n(v) + "%"


def arm(d):
    return p("대조", "Control") if d == "control" else d + " mg"


def rate(r, d, level="7.0", method=0, branch="original"):
    a = r[branch][level]
    return a["observed"][d], a["predicted"][d][method]


def cut(r, d, branch="original"):
    y, x = rate(r, d, "6.5", branch=branch)
    b, a = rate(r, d, branch=branch)
    return (y, b - y, 100 - b), (x, a - x, 100 - a)


def pct_stack(r, d):
    rows = []
    for label, values in zip((OBS, SIM), cut(r, d), strict=True):
        bars = "".join(f'<i style="width:{v:.8f}%"></i>' for v in values)
        labels = "".join(f"<b>{pct(v)}</b>" for v in values)
        rows.append(
            f'<div class="bars"><strong>{label}</strong><div aria-hidden="true">{bars}</div><aside>{labels}</aside></div>'
        )
    return "".join(rows)


def refs():
    return [
        ("/trial/korea", "시험 6건 대조", "Compare studies"),
        ("/trial/response", "목표 도달률", "Simulate rates"),
        ("/trial/response/individual", "개인 조건", "Change inputs"),
    ]


STYLE = (
    old.STYLE.replace("   /   73 ", "   /   74 ")
    + """
h1{max-width:19em;text-wrap:balance}
h2{text-wrap:balance}
.bars{display:grid;grid-template-columns:6em 1fr;align-items:center;font-size:.93em;column-gap:14px;margin:17px 0 7px}
.bars div{display:flex;background:#edf3f3}
.bars i{height:28px;display:block;background:#214562}
.bars i+i{background:#108279}
.bars i+i+i{background:repeating-linear-gradient(130deg,#d6dfdf 0px 5px,#b9cacb 5px 7px)}
.bars aside{grid-column:2;display:grid;grid-template-columns:repeat(3,1fr);margin-top:6px}
.bars aside b,.key b{display:flex;align-items:center;gap:8px}
.bars aside b:before,.key b:before{content:'';width:.78em;height:.78em;background:#214562}
.bars aside b+b:before,.key b+b:before{background:#108279}
.bars aside b+b+b:before,.key b+b+b:before{background:#bfcecf}
.key{margin:10px 0 0 calc(6em + 14px);display:grid;grid-template-columns:repeat(3,minmax(0,1fr));font-size:.93em;color:#415c68}
.model{display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px}
.model p{margin-bottom:0;font-size:.93em}
.model strong{display:block;color:var(--teal)}
.code{font-size:.92em;letter-spacing:0;font-variant-numeric:tabular-nums}
.muted{color:#526365}
.sheet{margin:23px 0}
.sheet table{border:none;margin:10px 0}
.sheet h3{font-size:1.04em}
.sheet figcaption{margin:0 0 12px}
.fs{display:grid;grid-template-columns:7em minmax(0,1fr) 9em;align-items:center;gap:16px;margin-bottom:10px}
.fs .line{height:5px;border-radius:2px;background:#e4eceb;position:relative;display:block}
.fs .line:before{content:'';position:absolute;top:-8px;bottom:-8px;left:50%;border-left:1px solid #73989b}
.fs .line i,.fs .line b{position:absolute;top:50%;transform:translate(-50%,-50%)}
.fs .line i{height:3px;background:#77a9a6;transform:none;top:1px}
.fs .line b{height:13px;width:13px;background:#176d6b;border:1px solid white;border-radius:50%}
.fs .line b+b{background:#993d0a;border-radius:1px}
.fs .results{text-align:right;font-size:.9em}
.fs .results{display:grid;grid-template-columns:repeat(2,1fr);gap:.4em}
.results>:first-child{color:#0a635f}
.results>:nth-child(2){color:#993d0a}
.fs.titles{font-size:.94em;margin-bottom:8px}
.fs.titles .ticks{display:flex;justify-content:space-between;font-size:.86em}
.fs.titles .results{font-size:.97em;font-weight:700}
.fs .results b{display:inline-block}
.ci{font-size:.84em;display:block;color:#395864;font-weight:400;margin-top:3px}
@media screen and (min-width:800px),print{
 .ci{display:inline;margin-left:.5em}
}
#sources li{margin-bottom:6px}
p a{overflow-wrap:anywhere}
@media screen and (max-width:745px){
 .model{grid-template-columns:1fr;gap:12px}
 .model p{margin-top:0}
 .fs{grid-template-columns:5.1em minmax(0,1fr) 8.3em;gap:7px;font-size:.87rem}
 .fs.titles{font-size:.87rem}
 .bars{grid-template-columns:1fr;gap:6px}
 .bars aside{grid-column:1}
 .key{margin-left:0}
}
@media screen and (max-width:540px){
 .key,.bars{font-size:.81rem}
 .bars aside b,.key b{gap:4px}
 .fs,.fs.titles{grid-template-columns:1fr auto;gap:2px;font-size:.9rem;margin-bottom:14px}
 .fs .line,.fs .ticks{grid-row:2;grid-column:1/-1;margin:5px 5px}
 .sheet{padding:11px}
 .fs.titles .results{font-size:.9rem}
 .fs .results{min-width:9em}
 table, #registry table{font-size:clamp(11px,2.82vw,15px);line-height:1.46}
 th,td{padding:6px 2px;overflow-wrap:normal;word-break:normal}
 th[scope=row]{max-width:7em}
 th[scope=col] span[lang=en]{hyphens:auto}
 th[scope=col] span[lang=ko]{word-break:keep-all}
 #subgroups table:last-of-type td:last-child{max-width:6.2em}
 .ci{font-size:.92em}
 .hint,.tight{font-size:.87rem}
 #registry th a{white-space:normal;overflow-wrap:anywhere}
 .caption{font-size:.85em}
}
@media print{
 :root{font-size:11.7pt;line-height:1.55}
 .sheet{margin:14px 0}
 .bars i{height:23px}
 .sheet table{margin:8px 0}
 .model{gap:20px}
 .fs{font-size:.94em}
 th,td{padding:6px 4px}
 table,#population table,#cases table,#subgroups table{font-size:10pt}
 .tight{font-size:.91em}
 .model p{font-size:.93em}
}
"""
)


def lead(x):
    d = x["rates"]
    r = d["designs"][LIM]
    a, b = (d["later"]["7.0"][k] for k in ("original", "trained"))
    y, m = cut(r, "25")
    return f"""
<header>
<div class="kicker">HUMAN WORLD MODEL &nbsp; / &nbsp; 74 &nbsp; · &nbsp; EMPAGLIFLOZIN</div>
<h1>{p(KOTITLE, ENTITLE)}</h1>
<div class="byline">{p("가상 환자와 엠파글리플로진 · 공개 임상시험 6건의 후향 분석 · 동료 평가 전 연구 초안", "Synthetic patients and empagliflozin · Retrospective analysis of six public trials · Research draft before peer review")}</div>
</header>
<p>{p("가상 환자의 당화혈색소(HbA1c)가 얼마나 내려갈지 예측하면 목표를 통과할 사람의 비율도 알 수 있을까? 기존 네 시험의 대조군에서 배경 변화를 학습하고, 두 한국 시험의 24주 결과에 적용했다.", "Can predicted changes in glycated hemoglobin (HbA1c) tell us how many people will cross a threshold? We estimated background variation from four control arms and tested it against week 24 of two trials in Korea.")}</p>
<figure class="sheet">
{title(1, "같은 25 mg 군에서 두 기준을 함께 보면", "Two cutoffs in the same 25 mg arm")}
<div class="key"><b>&lt;6.5%</b><b>6.5–&lt;7%</b><b>{p("그 외", "Other")}</b></div>
{pct_stack(r, "25")}
<p class="hint">{p(f"Lim 등, 74명. 가운데 구간은 두 누적 비율의 차이다. 그 외에는 결측도 포함된다. 관측 {pct(y[1])}에 비해 기존 모형이 예측한 비율은 {pct(m[1])}였다.", f"Lim et al., 74 participants. Subtracting two reported cumulative rates puts {pct(y[1])} in the middle band. The original model predicted {pct(m[1])}. Other includes missing values.")}</p>
</figure>
<h3>{p("대조군으로 학습해도 다른 시험에서 오차가 줄지 않았다", "Fitting control arms did not improve transfer")}</h3>
<p>{p(f"한국 시험 두 건에서 7% 미만에 도달한 비율의 군별 평균 절대오차(MAE)는 {n(a[0], 3)}%p에서 {n(b[0], 3)}%p로 커졌다. 약물군과 대조군 차이의 MAE도 {n(a[1], 3)}%p에서 {n(b[1], 3)}%p로 증가했다. 두 시험의 개선 방향은 달랐다.", f"Across the two Korean trials, mean absolute error (MAE) of arm rates below 7% rose from {n(a[0], 3)} to {n(b[0], 3)} percentage points (pp). MAE of differences from control rose from {n(a[1], 3)} to {n(b[1], 3)} pp. The direction of the arm result varied by study.")}</p>
<p class="caution">{p("공개된 집단 통계만으로는 개인별 치료 효과를 검증할 수 없다. 연구용 수치이며 처방, 안전성 판단, 개별 위험 예측에 사용할 수 없다.", "Aggregate outcomes cannot establish individual effects. The simulation is for research and cannot support prescribing, safety judgments or individual risk estimates.")}</p>
{links(refs())}"""


def methods(x):
    s = x["korea"]["studies"]
    rows = []
    for key, study in s.items():
        b = study["primary"]["balance"]
        rows.append(
            (
                NAMES[key],
                [
                    str(sum(x["rates"]["designs"][key]["n"].values())),
                    f"{b['eligible']:,}",
                    f"{b['effective']:,.0f}",
                    n(100 * b["max_weight"], 3) + "%",
                ],
            )
        )
    return f"""
{part(1, "population", "방법", "Methods", "가상 환자부터 군별 예측까지", "From simulated adults to an arm rate")}
<p>{p("미국 NHANES 2011년~2020년 3월 자료에서 당뇨병 기준을 만족한 20~79세 성인 1,547명의 분포를 학습했다. 연령과 조사에 기록된 성별, 인종·히스패닉계 분류로 모집 구성을 정하고 서로 연관된 체격과 검사값을 생성했다. 인종 분류를 약물 반응 계수로 쓰거나 시험 국가로 정하지 않았다.", "We modeled 1,547 adults aged 20–79 meeting a diabetes definition in US NHANES (2011 to March 2020). Age, recorded sex and survey race and Hispanic origin categories inform recruitment and jointly modeled body size and assays. Race does not enter the drug equations. We never assign a category from trial location.")}</p>
{table(p("한국 시험의 분석 인원과 모의 모집", "Korean analysis sets and synthetic recruitment"), [p("시험", "Study"), p("분석 인원", "Clinical n"), p("모의 적격", "Eligible"), p("유효 크기", "Effective n"), p("최대 가중치", "Max weight")], rows)}
<p class="hint">{p("시드 124501로 생성한 10만 명을 시험별로 선별하고 13개 기저 특성에 맞춰 가중치를 조절했다. 유효 크기는 1/Σwᵢ²다. 같은 모집단을 모든 군에 썼다. 시험별 요약 통계에 맞아도 개인 간 상관관계는 달라질 수 있다.", "We screened 100,000 simulations (seed 124501) and balanced 13 baseline targets per study. Effective size is 1/Σwᵢ². Every arm used the same study population. Matching summaries leaves correlations uncertain.")}</p>
<h3>{p("배경 변화와 모의 약효 분리", "Separating background change and treatment")}</h3>
<div class="eq">R(c) = Σᵢ wᵢ Φ((c − Bᵢ − Dᵢ − μ) / σ)</div>
<p>{p("B는 초기 HbA1c(%), D는 Baron 등의 모형을 바탕으로 계산한 대조군 대비 변화량(%p)이며 대조군에서는 0이다. Φ는 표준정규 누적분포다. 배경 변화는 B, D와 독립이며 평균 μ와 표준편차 σ를 갖는다. 반올림 전에 기준 c보다 작은 비율을 계산한다.", "B is starting HbA1c (%). D is the simulated change relative to control (pp) based on Baron et al., zero under control. Φ is the standard normal CDF. Background change has mean μ and SD σ, independent of B and D. We compute the fraction strictly below c before rounding.")}</p>
<figure class="sheet">
{title(2, "평균 약효를 보존하는 세 가지 방법", "Three ways to preserve mean treatment change")}
<div class="model">
<p><strong>{p("개인별", "Linked")}</strong>{p("각 가상 인물의 초기값 Bᵢ에 자신의 변화량 Dᵢ를 붙인다.", "Keep each baseline Bᵢ with its own Dᵢ.")}</p>
<p><strong>{p("공통 평균", "Common mean")}</strong>{p("모두에게 가중 평균 변화량 ΣwᵢDᵢ를 붙인다.", "Give everyone the weighted mean ΣwᵢDᵢ.")}</p>
<p><strong>{p("독립 조합", "Independent")}</strong>{p("Bᵢ와 Dⱼ의 모든 조합을 wᵢwⱼ로 평균한다.", "Average over every Bᵢ, Dⱼ pair with weights wᵢwⱼ.")}</p>
</div>
</figure>
<p class="hint">{p("차이는 약물군에서 대조군을 뺐다. 오차는 예측에서 관측을 뺐다. MAE는 시험 안에서 군 또는 차이에 같은 가중치를 주고 각 시험을 같은 비중으로 평균했다. 대조군을 군별 MAE에서 한 번만 센다.", "A gap is active minus control. Error is predicted minus observed. Each study has equal weight, split evenly over arms or gaps. Arm MAE counts each control once.")}</p>
</section>"""


def history(x):
    d = x["rates"]
    z = x["threshold_score"]["scenarios"]["primary"]["summary"]
    rows = []
    for study, r in d["designs"].items():
        if study in NAMES:
            continue
        y0, x0 = rate(r, "control")
        for dose in DOSES[1:]:
            if dose in r["n"]:
                yt, xt = rate(r, dose)
                rows.append(
                    (
                        old.trial(study),
                        [
                            str(r["week"]),
                            dose,
                            n(yt - y0),
                            n(xt - x0),
                            sig(xt - x0 - yt + y0),
                        ],
                    )
                )
    drop = [(p("모두 포함", "All"), [n(z[k]["contrast"]["mae"], 3) for k in METHOD])]
    for study in z["linked"]["drop_mae"]:
        drop.append((study, [n(z[k]["drop_mae"][study], 3) for k in METHOD]))
    return f"""
{part(2, "registry", "시험 등록 결과", "Registry outcomes", "네 시험 중 하나를 빼자 순위가 바뀌었다", "One trial changed the ranking")}
<p>{p("기존 10건의 고정용량 비교 중 등록 결과에 7% 미만 도달률이 있는 4건, 11개 군의 분석 인원 합계 1,770명을 사용했다. 기준은 μ = 0, σ = 0.60%p다. σ는 한 시험의 위약군 변화량에서 가져왔다. 같은 초기값에서의 잔차는 알 수 없다.", "Among ten prior fixed-dose studies, four registries reported rates below 7%. The 11 arm denominators sum to 1,770. Our original μ = 0 and σ = 0.60 pp use a spread informed by placebo change in one study. Residual SD at fixed baseline is unknown.")}</p>
{table(p("7% 미만 도달률의 약물군과 대조군 차이 · %p", "Difference from control below 7% · pp"), [p("시험", "Study"), p("주", "Wk"), "mg", OBS, SIM, ERR], rows)}
<p class="hint">{p("분석군과 결측 처리 규칙은 시험마다 다르다. NCT01370005는 분자가 두 약물군 모두 79명이나 분모가 256명과 264명으로 다르다. 보고된 비율에서 인원수를 역산하지 않았다.", "Analysis sets and missingness rules vary. NCT01370005 counted 79 responders in each active arm with denominators 256 and 264. We never inferred counts from rounded rates.")}</p>
{table(p("시험을 하나씩 제외한 뒤의 군 간 차이 MAE · %p", "Gap MAE after omitting each study · pp"), [p("제외한 시험", "Omission"), p("개인별", "Linked"), p("공통 평균", "Mean"), p("독립 조합", "Independent")], drop)}
<p>{p("개인별 모형은 네 시험을 함께 보면 오차가 가장 작다. 26주 시험을 제외하면 두 비교 방법보다 오차가 커진다. 모든 제외 분석에서 두 방법을 이겨야 한다는 기준을 충족하지 못했다.", "The linked simulation had the smallest error overall. Both comparators had smaller errors after removing the 26-week study. We required the linked method to outperform both in every omission.")}</p>
<p class="hint">{p("순위가 뒤집힌 차이는 0.031%p와 0.011%p다. 모의 시드를 바꿀 때 개별 예측 차이가 최대 0.135%p였으므로 작은 순위 차이에는 무게를 두기 어렵다.", "The reversed margins of 0.031 and 0.011 pp are small. Individual gap predictions moved by up to 0.135 pp between simulation seeds.")}</p>
</section>"""


def strip(rows, lo, hi, cols):
    def pos(v):
        x = 100 * (v - lo) / (hi - lo)
        if not 0 <= x <= 100:
            raise ValueError("Plot limit")
        return f"{x:.5f}%"

    chart = []
    for key, a, b in rows:
        bar = f'<i style="left:{pos(min(a, b))};width:{100 * abs(a - b) / (hi - lo):.4f}%"></i>'
        dots = f'<b style="left:{pos(a)}"></b><b style="left:{pos(b)}"></b>'
        chart.append(
            f'<div class="fs"><strong>{key}</strong><div class="line" aria-hidden="true">{bar}{dots}</div><div class="results"><span>{sig(a)}</span><span>{sig(b)}</span></div></div>'
        )
    return f"""<div class="fs titles"><span></span><div class="ticks"><span>{n(lo, 0)}</span><span>0</span><span>{sig(hi, 0)}</span></div>
    <div class="results"><b>{cols[0]}</b><b>{cols[1]}</b></div></div>{"".join(chart)}"""


def transfer(x):
    data = x["rates"]
    fit = x["korea"]["control_fit"]
    s = x["korea_score"]["primary"]["7.0"]["summary"]
    g = fit["held_mae_pp"]
    u = fit["full"]
    shifts, scale = (s[k]["overall"] for k in ("shifts", "scale"))

    def result(z):
        return n(z["arms"]["mae"], 3), n(z["gaps"]["linked"]["mae"], 3)

    shift_arm, shift_gap = result(shifts)
    sd_arm, sd_gap = result(scale)
    points = []
    for k, name in NAMES.items():
        r = data["designs"][k]
        for d in DOSES:
            y, a = rate(r, d)
            _, b = rate(r, d, branch="trained")
            points.append((name + " · " + (d if d != "control" else "0"), a - y, b - y))
    rows = []
    for k, label in [(LEE, "Lee"), (LIM, "Lim"), ("overall", p("두 시험", "Both"))]:
        left = s["original"][k]
        right = s["trained"][k]
        rows.append(
            (
                label,
                [n(v["arms"]["mae"], 3) for v in (left, right)]
                + [n(v["gaps"]["linked"]["mae"], 3) for v in (left, right)],
            )
        )
    return f"""
{part(3, "transfer", "주 평가", "Primary comparison", "대조군에서 배운 변동이 한국 두 시험에 맞을까?", "Does control variation transfer to two Korean studies?")}
<p>{p(f"앞선 네 대조군의 평균 변화량({', '.join(sig(v) for v in u['drifts'])}%p)을 각각 적용하고 7% 미만 도달률의 평균제곱오차를 최소화했다. 0.10~1.50%p를 0.01 간격으로 탐색해 σ = {n(u['sd'])}%p를 얻었다. 새 시험은 네 이동량에서 각각 예측한 비율을 평균했다.", f"We used each earlier control mean change ({', '.join(sig(v) for v in u['drifts'])} pp) and minimized mean squared error of the four control rates below 7%. Searching 0.10 to 1.50 pp in 0.01 steps gave σ = {n(u['sd'])} pp. We averaged four predictions, one per shift, for each new arm.")}</p>
<p class="hint">{p(f"한 시험과 그 변화량을 빼고 나머지 세 시험으로 학습하는 내부 점검에서 대조군 MAE는 {n(g['untrained'], 3)}%p에서 {n(g['trained'], 3)}%p로 올랐다. 한국 시험 결과를 학습에 사용하지 않았다.", f"Leaving out one study and its shift at a time raised control MAE from {n(g['untrained'], 3)} to {n(g['trained'], 3)} pp. No Korean outcomes entered the fit.")}</p>
<figure class="sheet">
{title(3, "7% 미만 도달률 오차 · 24주 · %p", "Errors below 7% at week 24 · pp")}
{strip(points, -10, 10, (ORIG, FIT))}
<p class="guide">{p("원은 기존, 사각형은 학습한 배경이다. 0은 대조군, 10과 25는 용량(mg)이다. 왼쪽은 과소 예측이다.", "Circles show the original background, squares the fitted one. Arm 0 is control. Doses are in mg. Negative means underprediction.")}</p>
</figure>
{table(p("개인별 모형의 도달률 MAE · %p", "Linked response MAE · pp"), [p("시험", "Study"), ARM + " · " + ORIG, ARM + " · " + FIT, GAP + " · " + ORIG, GAP + " · " + FIT], rows)}
<p>{p("개선으로 판정하려면 두 시험 각각에서 군별 MAE가 줄고 전체 군 간 차이 MAE가 커지지 않아야 했다. Lee 연구에서 군별 오차가 커졌고 두 시험 모두에서 군 간 차이 오차가 커졌다. 기존 배경을 유지했다.", "We required lower arm MAE in each trial and no increase in overall gap MAE. Arm error rose in Lee and gap error rose in both. We retained the original background.")}</p>
<p class="hint">{p(f"평균 이동만 바꾸면 군별 MAE는 {shift_arm}%p, 군 간 차이는 {shift_gap}%p였다. 표준편차만 바꾸면 각각 {sd_arm}%p, {sd_gap}%p였다. 같은 자료에서 기본값을 다시 고르지 않았다.", f"Changing only the shifts gave arm and gap MAEs of {shift_arm} and {shift_gap} pp. Changing only the SD gave {sd_arm} and {sd_gap} pp. We did not reselect a default using these outcomes.")}</p>
</section>"""


def detail(x):
    d = x["rates"]
    rows = []
    for key, name in NAMES.items():
        r = d["designs"][key]
        for dose in DOSES:
            y, a = rate(r, dose)
            z, b = rate(r, dose, "6.5")
            rows.append(
                (
                    name + " · " + arm(dose),
                    [str(r["n"][dose]), pct(y), pct(a), pct(z), pct(b)],
                )
            )
    gaps = []
    for level in ("7.0", "6.5"):
        for b, label in [("original", ORIG), ("trained", FIT)]:
            stats = d["later"][level][b]
            gaps.append((level + "% · " + label, [n(v, 3) for v in stats[1:]]))
    both = x["korea_score"]["primary"]["7.0"]["summary"]
    orig, trained = (both[k]["overall"] for k in ("original", "trained"))
    return f"""
{part(4, "gaps", "오차 분석", "Errors", "두 군의 오차가 서로 가려지는 경우", "When errors in two arms cancel")}
{table(p("24주 기준 미만 도달률 · 개인별 모형과 기존 배경", "Rates at week 24 · linked changes and original background"), [ARM, "n", "7% " + OBS, "7% " + SIM, "6.5% " + OBS, "6.5% " + SIM], rows)}
<p>{p("Lim 연구에서 25 mg의 7% 미만 비율을 5.10%p, 대조군을 3.88%p 낮게 예측했다. 두 군의 차이만 보면 오차는 −1.22%p에 불과하다. 6.5% 미만에서는 대조군 오차가 +0.07%p여서 약물군의 큰 오차가 그대로 남는다.", "In Lim, the model underpredicted the 25 mg arm by 5.10 pp and control by 3.88 pp below 7%. Subtraction leaves only −1.22 pp of gap error. Below 6.5% the control error of +0.07 pp cancels little of the large active-arm miss.")}</p>
{table(p("두 시험의 군 간 차이 MAE · %p", "Gap MAE across the two studies · pp"), [p("기준과 배경", "Cutoff and background"), p("개인별", "Linked"), p("공통 평균", "Mean"), p("독립 조합", "Independent")], gaps)}
<p>{p("기존 배경에서 7% 기준은 공통 평균, 6.5% 기준은 개인별 방법의 오차가 가장 작았다. 학습한 배경에선 두 기준 모두 개인별 방법이 앞섰지만, 이때도 7% 기준의 오차는 기존 배경의 세 방법보다 컸다.", "With the original background, common mean had the lowest gap error at 7% and linked at 6.5%. Under the fitted background the linked approach led at both thresholds. Its 7% error still exceeded that of every original method.")}</p>
<p class="caution">{p(f"7% 기준에서 학습 후 약물군 MAE는 {n(orig['active']['mae'], 3)}%p에서 {n(trained['active']['mae'], 3)}%p로 줄었으나 대조군 MAE는 {n(orig['control']['mae'], 3)}%p에서 {n(trained['control']['mae'], 3)}%p로 커졌다. 대조군을 잘 예측해야 약물군과의 차이도 신뢰할 수 있다.", f"At 7%, fitting lowered active-arm MAE from {n(orig['active']['mae'], 3)} to {n(trained['active']['mae'], 3)} pp but raised control MAE from {n(orig['control']['mae'], 3)} to {n(trained['control']['mae'], 3)} pp. Report the control forecast alongside treatment contrasts.")}</p>
</section>"""


def bound(x):
    r = x["rates"]["designs"][LIM]
    bridge = x["rates"]["center"]["25"]
    vals = []
    for lv in ("7.0", "6.5"):
        y, a = rate(r, "25", lv)
        b = bridge[lv]
        vals.append(("&lt;" + lv + "%", [pct(y), pct(a), pct(b), sig(b - y)]))
    a = x["rates"]["max"]
    # Illustration only. No reverse-engineering of trial counts.
    risk = 100 * sum(
        math.comb(100, k) * (a / 100) ** k * (1 - a / 100) ** (100 - k)
        for k in range(40, 101)
    )
    rows = []
    for sd in (0.30, 0.39, 0.60, 0.80, 1.00):
        prob = 100 * math.erf(0.50 / (2 * sd * math.sqrt(2)))
        rows.append(
            f'<div class="bar"><strong>σ = {n(sd)} pp</strong><i style="--w:{prob:.5f}%"></i><b>{pct(prob)}</b></div>'
        )
    return f"""
{part(5, "limit", "사후 분석", "Post hoc analysis", "평균을 옮겨도 남는 한계", "What a mean shift cannot fix")}
<p>{p("Lim 25 mg 군에서 기준을 7%에서 6.5%로 낮추면 모형 오차가 −5.10%p에서 +15.34%p로 바뀐다. 모든 수치를 같은 양만큼 낮추면 두 비율이 함께 올라가므로 두 오차를 동시에 줄일 수 없다.", "For Lim 25 mg the error changes from −5.10 pp below 7% to +15.34 pp below 6.5%. Shifting all HbA1c values down increases both rates, precluding simultaneous improvement.")}</p>
<div class="eq">P(6.5 ≤ HbA1c &lt; 7) ≤ 2Φ(0.5 / (2σ)) − 1</div>
<p>{p(f"조건부 정규분포에 폭 0.5%p인 구간을 놓으면 중심이 평균과 일치할 때 그 안의 확률이 가장 크다. 모든 사람에 같은 σ를 쓰면 각각의 평균과 가중치를 바꾸어도 이 상한이 유지된다. σ = 0.60%p일 때는 {pct(a)}다.", f"A normal density puts the most probability in a 0.5 pp interval when centered at its midpoint. With a common σ, the bound survives any set of means and nonnegative weights summing to one. At σ = 0.60 pp it is {pct(a)}.")}</p>
<figure class="sheet">
{title(4, "개인별 잔차 표준편차와 구간 확률의 상한", "Conditional residual SD and the probability ceiling")}
{"".join(rows)}
<p class="guide">{p(f"막대 전체는 100%다. 상한은 기댓값에 적용된다. 예를 들어 100명이 독립적으로 각각 {pct(a)}의 확률을 가진다면 40명 이상이 구간에 들 확률은 약 {pct(risk)}다. 설명용 계산이다.", f"Each track spans 100%. This is a bound on expectation. In an illustration with 100 independent draws each at {pct(a)}, the chance that 40 or more fall inside is about {pct(risk)}.")}</p>
</figure>
{table(p("알려진 평균을 대입한 사후 점검 · Lim 25 mg", "Recentered at the published change · Lim 25 mg"), ["HbA1c", OBS, ORIG, p("대입 후", "Recentered"), p("대입 후 오차", "New error")], vals)}
<p class="hint">{p("실제 결과를 본 뒤 Lim 표 2의 보정 평균 변화 −0.83%p에 맞췄다. 두 군의 차이가 아닌 해당 군 전체의 변화량이다. 보정 평균과 도달률은 결측 및 구제요법의 영향이 다를 수 있다. 구간을 좁게 모이게 한 원인을 두 비율만으로 구별할 수 없다.", "After seeing outcomes, we centered at the adjusted within-arm change of −0.83 pp from Lim Table 2. The change and rate analyses can differ in handling missingness or rescue. Two rates do not identify the cause of the concentration in this band.")}</p>
</section>"""


def changes(x):
    d = x["rates"]
    rows = []
    for k, name in NAMES.items():
        for dose in DOSES[1:]:
            c = d["designs"][k]["continuous"][dose]
            vals = []
            for k0, dec in (("a1c", 3), ("fpg", 2)):
                model, obs, lower, upper = c[k0]
                ci = f'<small class="ci">[{n(lower)}, {n(upper)}]</small>'
                vals += [n(obs) + ci, n(model, dec)]
            rows.append((name + " · " + dose, vals))
    summary = x["korea_score"]["summary"]["primary"]["continuous"]
    s = summary["a1c"]
    groups = [
        ("age", p("65세 이상 − 미만", "Age ≥65 − <65")),
        ("sex", p("여성 − 남성", "Female − male")),
        ("bmi", p("BMI 25 미만 − 이상", "BMI <25 − ≥25")),
        ("a1c10", "HbA1c · 10 mg"),
        ("a1c25", "HbA1c · 25 mg"),
    ]
    effects = []
    for key, label in groups:
        a = d["groups"][key]
        first, last = a["rows"]
        m, y = (last[j] - first[j] for j in (0, 1))
        ran = " / ".join(sig(v, 3) for v in a["range"]) if "range" in a else "—"
        effects.append((label, [sig(y), sig(m, 3), sig(m - y, 3), ran]))
    return f"""
{part(6, "subgroups", "집단 차이", "Subgroup differences", "평균 변화와 하위집단의 차이", "Mean changes and subgroup contrasts")}
{table(p("24주 대조군 대비 변화량 · HbA1c %p · 공복혈당 mg/dL", "Change vs control at week 24 · HbA1c pp · fasting plasma glucose (FPG) mg/dL"), [p("시험 · mg", "Study · mg"), "HbA1c " + OBS, "HbA1c " + SIM, "FPG " + OBS, "FPG " + SIM], rows)}
<p class="hint">{p("괄호는 논문이 보고한 대조군 대비 차이의 95% 신뢰구간이다. 모형의 예측구간은 별도로 추정하지 않았다.", "Brackets show reported 95% confidence intervals for study contrasts. Prediction intervals for these estimates remain unknown.")}</p>
<p>{p(f"HbA1c 변화의 MAE는 {n(s['linked']['mae'], 4)}%p로 고정값 −0.71%p의 {n(s['constant']['mae'], 4)}%p와 비슷했다. 공복혈당은 네 비교 모두 감소폭을 작게 예측했다. MAE는 {n(summary['fpg']['linked']['mae'], 3)} mg/dL였다.", f"HbA1c MAE was {n(s['linked']['mae'], 4)} pp, close to {n(s['constant']['mae'], 4)} pp for a fixed −0.71 pp change. The model underestimated FPG reductions in all four comparisons, with MAE {n(summary['fpg']['linked']['mae'], 3)} mg/dL.")}</p>
{table(p("Lim 연구 · 하위집단 간 대조군 대비 HbA1c 변화량 차이 · %p", "Lim study · differences in placebo-adjusted HbA1c change · pp"), [p("비교", "Contrast"), OBS, SIM, ERR, p("배분 최소 / 최대", "Allocation min / max")], effects)}
<p class="hint">{p("마지막 두 행은 초기 HbA1c 8% 이상에서 미만을 뺀 값이다. Lim 그림 1C, D의 분류와 표기된 차이를 썼다. 앞 세 행은 결과를 본 뒤 부록 표 S3에서 비교했다. 모의 용량을 76 대 74로 섞었다. 마지막 열은 가능한 배분을 바꾼 범위로, 표본 오차가 포함되지 않는다.", "The last two rows subtract the lower baseline group from HbA1c ≥8% using labeled contrasts and the caption of Lim Fig. 1C, D. We explored the first three after outcome review using Table S3, mixing doses 76 to 74. The range varies possible allocations and excludes sampling error.")}</p>
<p class="caution">{p("연령 차이는 방향과 크기가 비슷했지만 성별 차이는 실제보다 크게, 초기 HbA1c 차이는 작게 예측했다. 여러 비교에 같은 사람이 들어가고 다른 특성이 함께 달라질 수 있다. 한 사람의 연령이나 성별을 바꾼 인과 효과로 볼 수 없다.", "The age contrast was similar in direction and magnitude. The model overstated the sex contrast and attenuated differences by starting HbA1c. The same people contribute repeatedly and other traits may vary across groups. These comparisons cannot establish the causal effect of changing one trait.")}</p>
</section>"""


def sources(x):
    def commit(sha):
        return f'<a class="code" href="{BASE}/commit/{sha}">{sha[:8]}</a>'

    rows = [
        (
            p("기존 4건", "Earlier four"),
            [
                commit(k)
                for k in (
                    "139274d8d16d7d9eaf46fb95cb59c5ae4b5f6dad",
                    "ab63423e09072797cd15e353042b74306545e66d",
                    "2f8ee29374587f38819a8848743fd9ea6d6726ab",
                )
            ],
        ),
        (
            p("한국 2건", "Korean pair"),
            [
                commit(k)
                for k in (
                    "c51344defa43bfb74202b3ed8645940f17ed7d4b",
                    "031c2b1a0d93f39be702677d06145f6a4b7087cf",
                    "ef6b77b5dd49760a48caf4d47aa36d83a22afd0e",
                )
            ],
        ),
    ]
    return f"""
{part(7, "sources", "해석과 출처", "Interpretation and sources", "어디까지 확인했나", "What the evidence supports")}
<p>{p("두 한국 시험은 메트포르민과 시타글립틴에 엠파글리플로진을 추가했다. 모형은 시타글립틴과 제형, 구제요법을 반영하지 않는다. Lee 연구는 결측에 마지막 관측을 사용했고 Lim 연구의 도달률은 결측을 미달로 처리했다. 분포가 좁아 보이는 한 사례만으로 잔차를 줄일 근거는 부족하다.", "Both Korean studies added empagliflozin to metformin and sitagliptin. We omit sitagliptin, formulation and rescue. Lee used last observation carried forward. Lim counted missing responses as failures. A single narrow band gives insufficient grounds to lower residual SD.")}</p>
<p>{p("시험 두 건은 설계가 비슷하고 같은 대조군을 반복해서 비교한다. 집단의 차이로 개인별 예측력을 판정할 수 없다. 다음 검증에는 시점별 검사값, 탈락 여부와 병용약을 함께 가진 독립 자료가 필요하다.", "The two studies have similar designs. Their within-study contrasts reuse controls. Group differences cannot establish personal accuracy. An independent test would require serial assays linked to dropout and co-therapy.")}</p>
{table(p("공개 저장소의 분석 순서", "Analysis sequence in the public repository"), [p("시험", "Trials"), p("계획", "Plan"), p("예측 고정", "Forecast"), p("대조", "Score")], rows)}
<p class="hint">{p("해당 지표를 추출하기 전에 예측을 고정했다. 문헌과 결과는 이미 공개되었고 일부 관련 결과를 알고 있었다. 대상 시험을 선별한 후향 분석이며 눈가림이나 전향 등록을 하지 않았다.", "We saved forecasts before extracting the specified endpoints. Results were already public and we knew related outcomes. This targeted retrospective comparison lacked blinding and prospective registration.")}</p>
<p class="hint">{p("기초값 범위는 20~79세와 공복혈당 75~260 mg/dL로 제한했다. 두 한국 시험은 19~85세를 모집해 모의 모집 범위 밖의 사람도 포함할 수 있었다. 국가나 인종에 따른 차이로 해석할 근거가 없다.", "Simulations were limited to ages 20–79 and fasting glucose 75–260 mg/dL. The Korean studies allowed ages 19–85, beyond these simulation limits. Country and race effects cannot be inferred.")}</p>
<h3>{p("원자료와 재현", "Sources and reproducibility")}</h3>
<ol class="refs">
<li><a href="https://pubmed.ncbi.nlm.nih.gov/27312794/">Baron et al. 2016</a> · {p("노출과 반응", "Exposure and response")} · {old.doc("FIT", "NHANES 2011–2020")} · <a href="./virtual-trials.html">{p("이전 연구 초안", "Earlier draft")}</a></li>
<li>{old.doc("THRESHOLD", p("기존 시험 비교", "Earlier rates"))} · {", ".join(old.trial(k) for k in x["threshold"]["studies"])}</li>
<li><a href="https://doi.org/10.1111/dom.70386">Lee et al. Diabetes Obes Metab. 2026</a> · {old.trial(LEE)} · <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC12890737/">Fig. 3</a></li>
<li><a href="https://doi.org/10.1111/dom.70669">Lim et al. Diabetes Obes Metab. 2026</a> · {old.trial(LIM)} · <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC13146161/">Fig. 1, S3 · Tables 2, S2, S3</a></li>
<li>{old.doc("KOREA_PLAN", p("계획", "Plan"))} · {old.doc("KOREA_LOCK", p("학습과 예측", "Fit and forecasts"))} · {old.doc("KOREA", p("출처 대조와 민감도", "Source audit and sensitivity"))} · {old.doc("KOREA_DIAGNOSTICS", p("사후 분석", "Post hoc checks"))} · <a href="{ROOT}cohort_rates_paper.py">{p("생성 코드", "Report code")}</a></li>
</ol>
<p class="hint">{p("한국 논문 두 편의 도표에 인쇄된 값 12개를 읽어 숫자를 OCR과 대조했다. 전사에는 검토가 필요하다. 그림은 공개된 수치를 이용해 별도로 작성했다.", "We checked digits of 12 printed percentages against OCR. Transcription still warrants review. We drew original figures using published numerical summaries.")} <a href="https://creativecommons.org/licenses/by-nc-nd/4.0/">CC BY-NC-ND 4.0</a></p>
</section>"""


def render():
    x = read()
    return f"""<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>{KOTITLE} · {ENTITLE} · Human World Model</title>
<style>{old.a.e.CSS}{old.a.e.STYLE}{STYLE}</style></head>
<body><input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>{lead(x)}{methods(x)}{history(x)}{transfer(x)}{detail(x)}{bound(x)}{changes(x)}{sources(x)}</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/trial/korea">Human World Model · 3D ↗</a></footer>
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
        raise ValueError("Stale rate comparison article")
    print(PAGE.name, len(page.encode()))
