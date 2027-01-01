"""Build a bilingual paper from the frozen PIONEER 2 comparison, offline."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from html import escape

from tools.evidence import cohort_paper as old
from tools.evidence.cohort_rates_paper import table

p, n, links = old.p, old.n, old.links
part, title, sig = old.part, old.title, old.fmt
PAGE = old.PAGE.with_name("trial-pioneer.html")
ROOT, SITE, BASE = old.ROOT, old.SITE, old.BASE
DIGEST = {
    "baselines": "253235567927ce7c7a0d13c4c1fa0d75ff9501d6b5300e51c14d1257ae78e2a9",
    "diagnostics": "e3ed0d04d36fb1474980f1780981c2ee4c946c85acacbb18a5a34beec86b01b9",
    "lock": "dbe2b80d2a2a0993a82bf338cee74c9032d7744cdcc9d6ea6515f60b49459cc4",
    "outcomes": "0f87568bb9727dea3655b7411b58c4ca3b1eec31e7002f9aca6c6734be54b131",
    "score": "54d53b1b7cec923eb89e17efc5a25db4d4f6658f979cc33f181c5ee4557de4d1",
}
INITIAL = "024334c65c8b61b70b018334d68a5bf4ac1d1ff8"
SCORED = "b98e21bbc89ec9d48872f5e43c0530f55b8c851f"
KOTITLE = "평균 오차가 줄어도 도달률은 왜 빗나갔을까?"
ENTITLE = "Why did a closer mean give worse response rates?"
MODELS = ("simulated", "adjusted")
TARGETS = {"7.0": "&lt;7%", "6.5": "≤6.5%"}
GROUPS = {
    "age": p("나이", "Age"),
    "duration": p("기간", "Duration"),
    "bmi": "BMI",
    "a1c": "HbA1c",
    "race": p("인종", "Race"),
    "ethnicity": p("민족", "Ethnicity"),
}
S = p("모의", "Model")
C = p("보정", "Fit")
OBS = p("관측", "Observed")
VISIT = p("주", "Week")
CUTOFF = p("목표", "Target")
RATE = p("도달률", "Rates")
GROUP = p("분류", "Partition")


def read():
    data = {}
    for key, digest in DIGEST.items():
        raw = (old.HERE / f"cohort_pioneer_{key}.json").read_bytes()
        if sha256(raw).hexdigest() != digest:
            raise ValueError("Review the PIONEER 2 report against " + key)
        data[key] = json.loads(raw)
    if (
        data["score"]["precommit"] != INITIAL
        or data["outcomes"]["precommit"] != INITIAL
        or not data["diagnostics"]["post_hoc"]
        or data["lock"]["registry"] != "NCT02863328"
        or set(data["lock"]["groups"]) != set(GROUPS)
    ):
        raise ValueError("Mismatched forecasts and diagnostics")
    return data


def refs():
    return [
        ("/trial/pioneer", "한 사람의 52주", "Follow 52 weeks"),
        ("/trial/followup", "12주 검사", "Week 12 assay"),
        ("/trial/matched", "두 집단 비교", "Compare groups"),
    ]


def values(d, field, fmt=sig):
    return [fmt(d[k][field]) for k in MODELS]


def pair(d, digits=3):
    return [n(d[k], digits) for k in MODELS]


def pct(v, digits=2):
    return n(v, digits) + "%"


def limits(z, d=3):
    return f"[{sig(z['lo'], d)}, {sig(z['hi'], d)}]"


def row(tag, label, value, max_v, color, d=3, suffix=""):
    if not 0 <= value <= max_v:
        raise ValueError("Bar clipped")
    return f'<div class="magnitude"><span>{tag} {label}</span><i style="--w:{value * 100 / max_v:.6f}%;--ink:{color}" aria-hidden="true"></i><b>{n(value, d)}{suffix}</b></div>'


STYLE = (
    old.STYLE.replace("   /   73 ", "   /   76 ")
    + """
.summary{grid-template-columns:repeat(2,minmax(0,1fr))}
.summary div{display:block}
.summary b{font-size:clamp(1.25rem,3.5vw,2rem);letter-spacing:-.03em}
@media(max-width:580px){.summary{grid-template-columns:1fr}.summary div{display:block}}
h1,h2{text-wrap:balance}
h1{max-width:18em}
main{font-variant-numeric:tabular-nums}
.magnitude{display:grid;grid-template-columns:10em 1fr 5.1em;align-items:center;gap:12px;margin:10px 0}
.magnitude i{position:relative;display:block;height:16px;border-radius:2px;background:#dee6e3}
.magnitude i:before{content:"";display:block;width:var(--w);height:100%;background:var(--ink);border-radius:2px}
.magnitude b{text-align:right}
.guidepost{display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;padding-top:9px;border-top:1px solid #b5cbc7;color:#335562;font-size:.89em}
.guidepost strong{color:#203c4b}
.chain{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:18px 0}
.chain>div{padding:13px 15px;background:#e8f2ed;border-top:3px solid #0b6866}
.chain b{font-size:1.52em;display:block;letter-spacing:-.027em;color:#155d59;line-height:1.35}
.chain>div:last-child{background:#fbebde;border-top-color:#9a4422}
.chain>div:last-child b{color:#984120}
.chain small{font-size:.87em;color:#284955}
.key{display:flex;flex-wrap:wrap;gap:1em;font-size:.9em}
.key div:before{margin-right:.5em}
.key div:before{display:inline-block}
.key .ball:before{content:"●";color:#22505d}
.key .square:before{content:"■";color:#11817a}
.key .xmark:before{content:"◆";color:#ad451f}
.track{display:grid;grid-template-columns:5.5em minmax(0,1fr) 12em;gap:15px;align-items:center;padding:8px 0}
.track>strong{font-weight:500;font-size:.93em}
.slope{height:22px;position:relative;background:linear-gradient(to bottom,transparent 47%,#a1b9b4 47%,#a1b9b4 53%,transparent 53%)}
.slope i{position:absolute;width:12px;height:12px;background:#22505d;top:50%;transform:translate(-50%,-50%);border-radius:50%}
.slope i:nth-child(2){border-radius:0;background:#11817a;top:25%}
.slope i:nth-child(3){border-radius:0;top:76%;background:#ad451f;transform:translate(-50%,-50%) rotate(45deg)}
.track>div:last-child{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));text-align:right;font-size:.88em}
.track>div:last-child>span:nth-child(2){color:#02665f}
.track>div:last-child>span:nth-child(3){color:#973e1c}
#cells th:first-child{text-align:left}
#cells .short{margin-right:.6em;color:#527073;font-weight:400}
#cells table{line-height:1.27}
#cells th,#cells td{padding-block:6px}
#cells td{white-space:nowrap}
#cells tbody tr:nth-child(4),#cells tbody tr:nth-child(7),#cells tbody tr:nth-child(11),#cells tbody tr:nth-child(14),#cells tbody tr:nth-child(17){border-top:2px solid #7b9c99}
#sources .refs{list-style-position:outside;padding-left:1.3em}
#sources .refs li{padding-left:.15em;margin-bottom:5px}
@media(max-width:650px){
 .track{grid-template-columns:5em minmax(0,1fr);gap:6px}
 .track .slope{grid-column:1/-1;grid-row:2}
 .track>div:last-child{font-size:.84em}
 .magnitude{grid-template-columns:6.5em minmax(0,1fr) 4.7em;gap:6px;font-size:.86em}
 .chain{gap:7px}
 .chain>div{padding:7px}
 .chain b{font-size:1.1em}
 .chain small{font-size:.8em}
 figure{padding:10px}
 table{font-size:clamp(11px,2.9vw,14px);line-height:1.36}
 th,td{padding:6px 2px;word-break:normal;overflow-wrap:normal}
 #cells .short{display:block}
 #cells th{overflow-wrap:anywhere}
 #cells th:first-child{width:34%}
 .key{gap:.7em;font-size:.83em}
}
@media(max-width:355px){
 .chain{grid-template-columns:1fr}
 .chain>div{display:flex;align-items:center;gap:10px}
 .chain b{min-width:88px}
 td,th{padding-inline:1.6px}
 .track>div:last-child{font-size:.745em}
 .track{grid-template-columns:4em minmax(0,1fr)}
}
@media print{
 :root{font-size:11.3pt;line-height:1.55}
 .hint,.tight{font-size:.93em}
 .part{padding-top:14px}
 p{margin-block:13px}
 th,td{padding:6px 4px}
 table{font-size:9.55pt}
 .magnitude{margin:7px 0}
 .track{padding-block:5px}
 #cells table{font-size:9.42pt}
 #cells th,#cells td{padding-block:5px}
 .chain>div{padding:10px 11px}
 #sources .refs li{margin-bottom:6px}
}
"""
)


def lead(x):
    s = x["score"]["main"]
    primary = s["a1c"]["26"]
    rate = s["targets"]["26"]["7.0"]
    z = x["lock"]["main"]["visits"]["26"]["target"]["7.0"]
    lo, hi = pair(s["mean_target_error"], 2)
    base, fit = pair(primary["absolute"])
    return f"""
<header>
<div class="kicker">HUMAN WORLD MODEL &nbsp; / &nbsp; 76 &nbsp; · &nbsp; PIONEER 2</div>
<h1>{p(KOTITLE, ENTITLE)}</h1>
<div class="byline">{p("엠파글리플로진 · 다른 임상시험으로 옮긴 예측 모형 · 동료 평가 전 연구 초안", "Empagliflozin · Transferring a model between trials · Research draft before peer review")}</div>
</header>
<p>{p("어느 시험에서 약물 반응을 배운 모형은 다른 시험에서 목표 혈당에 도달한 사람 수까지 맞힐 수 있을까? 파키스탄 SAFE-PAK 시험에서 얻은 보정식을 다국가 PIONEER 2의 엠파글리플로진군에 적용했다. 두 예측을 공개된 집단 통계에 대조했다.", "Can a model trained in one trial predict how many participants reach a glucose target in another? We transferred a correction from SAFE-PAK in Pakistan to the empagliflozin arm of multinational PIONEER 2. We compared two forecasts with published group summaries.")}</p>
<figure>
{title(1, "26주에 당화혈색소(HbA1c)가 7% 미만인 비율", "Share with glycated hemoglobin (HbA1c) below 7% at week 26")}
<div class="guidepost"><strong>{p("검사한 사람 중 도달", "Met target among measured")}</strong><span>{rate["yes"]} / {rate["n"]}</span></div>
{row("●", OBS, rate["observed"], 50, "#22505d", 1, "%")}
{row("■", S, 100 * z["simulated"], 50, "#11817a", 2, "%")}
{row("◆", p("모의 + 보정", "Model + fit"), 100 * z["adjusted"], 50, "#ad451f", 2, "%")}
<div class="guidepost"><span>0%</span><span>50%</span></div>
</figure>
<div class="summary">
<div><small>{p("26주 평균 변화의 절대오차", "Absolute error in mean change at week 26")}</small><b>{base} → {fit}</b><small>{p("단위는 HbA1c의 %p", "Percentage points (pp) of HbA1c")}</small></div>
<div><small>{p("도달률 네 건의 평균절대오차", "Mean absolute error across four rates")}</small><b>{lo} → {hi}</b><small>{p("단위는 도달자 비율의 %p", "Percentage points of participants")}</small></div>
</div>
<p>{p("보정 후 평균 변화가 관측값에 조금 더 가까워졌다. 동시에 모의 인물들의 최종 예측값이 평균 근처로 모이면서 목표보다 HbA1c가 낮을 것으로 예측된 사람 수가 줄었다. 초기 집단의 특성을 다르게 맞추면 평균에서 얻은 작은 이득마저 사라졌다.", "The correction moved mean change a little closer to the observation. It also compressed final predictions near the mean, leaving fewer people below the target. Changing how we matched the starting population erased even the small improvement in the mean.")}</p>
<p>{p("52주에는 연령, 질병 기간, 체격, 초기 HbA1c, 인종과 민족에 따라 나눈 18개 집단의 변화도 확인했다. 나이가 가장 어린 집단과 나이가 가장 많은 집단의 순서가 두 모형 모두에서 관측과 반대였다.", "We also checked week 52 changes in 18 groups defined by age, disease duration, body size, starting HbA1c, race and ethnicity. Both models reversed the observed ordering of the youngest and oldest groups.")}</p>
<p class="caution">{p("우리는 가상 집단의 오차를 평가했다. 이 결과로 개인의 치료 효과를 판단하거나 약을 고를 수 없다.", "This study evaluates group prediction errors. It cannot establish benefit for an individual or guide treatment choices.")}</p>
{links(refs())}"""


def population(x):
    a = x["baselines"]["active"]
    pool = x["lock"]
    arm = pool["main"]
    balance = arm["balance"]
    m = balance["means"]
    archive = old.trial(pool["registry"])
    return f"""
{
        part(
            2,
            "population",
            "설계",
            "Study design",
            "두 시험을 어떻게 연결했나?",
            "How did we connect the trials?",
        )
    }
<p>{
        p(
            "제2형 당뇨병 성인이 참여한 PIONEER 2에서는 메트포르민에 경구 세마글루타이드 또는 엠파글리플로진을 추가했다. 한 군의 변화를 평가하며 두 약의 효과를 비교하지 않았다.",
            "PIONEER 2 randomized adults with type 2 diabetes on metformin to oral semaglutide or empagliflozin. We studied change within one arm. We made no comparison of the drugs’ efficacy.",
        )
    }</p>
<div class="chain">
<div><b>149</b><small>{
        p(
            "SAFE-PAK에서 두 차례 검사한 학습 표본",
            "SAFE-PAK training records with two visits",
        )
    }</small></div>
<div><b>{balance["eligible"]:,}</b><small>{
        p(
            f"합성 인물 {pool['candidates']:,}명 중 모의 범위 안",
            "Synthetic profiles in range out of "
            + format(pool["candidates"], ",")
            + " draws",
        )
    }</small></div>
<div><b>{a["n"]}</b><small>{
        p("PIONEER 2의 엠파글리플로진군", "Empagliflozin arm in PIONEER 2")
    }</small></div>
</div>
{
        table(
            p("가상 집단에 반영한 기초 통계", "Starting values used for matching"),
            [p("변수", "Measure"), p("목표", "Target"), p("자료", "Source")],
            [
                (
                    p("나이 · 세", "Age · y"),
                    [f"{n(a['age']['mean'], 0)} ± {n(a['age']['sd'], 0)}", archive],
                ),
                (
                    "HbA1c",
                    [
                        f"{n(a['a1c']['mean'], 1)} ± {n(a['a1c']['sd'], 1)}%",
                        p("등록", "Registry"),
                    ],
                ),
                (
                    p("여성", "Female"),
                    [f"{a['female']} / {a['n']}", p("등록", "Registry")],
                ),
                (
                    p("진단 후 기간 · 년", "Duration · y"),
                    [n(m["duration"], 2), p("두 군 통합", "Both arms")],
                ),
                (
                    p("체중 · kg", "Weight · kg"),
                    [n(m["weight"], 2), p("두 군 통합", "Both arms")],
                ),
            ],
        )
    }
<p>{
        p(
            f"미국 NHANES 기반 합성 표본에서 위 평균과 표준편차, 성별 구성에 맞춰 상대 엔트로피가 최소가 되도록 가중치를 조정했다. 진단 후 기간과 체중은 두 군 전체의 근삿값이다. 가중 유효 크기 {balance['effective']:,.0f}은 계산에 기여한 모의 표본의 크기다.",
            f"We reweighted synthetic US NHANES profiles by minimum relative entropy to match these means, SDs and sex composition. Pooled duration and weight approximate the active arm. The effective size of {balance['effective']:,.0f} describes simulation weights only.",
        )
    }</p>
<h3>{p("두 가지 예측", "Two forecasts")}</h3>
<p>{
        p(
            "모의는 약물 노출과 혈당 반응을 연결한 Baron 등의 식을 썼다. 10 mg에서 8주 후 25 mg으로 전원이 전환한다고 두었다. 실제 전환은 내약성과 신장 기능에 따라 달랐다. 각 기간의 반복 노출량으로 공복혈당과 HbA1c를 계산하고 앞 기간의 마지막 상태를 넘겼다.",
            "The model used the exposure and glucose equations of Baron et al. We assumed everyone switched from 10 to 25 mg at eight weeks. Actual switching depended on tolerance and kidney function. We used daily exposure in each phase and carried fasting glucose and HbA1c states across the switch.",
        )
    }</p>
<p>{
        p(
            "보정은 SAFE-PAK의 초기 검사와 배정 정보를 쓴 릿지 회귀로 24주 모의 잔차를 추정해 더했다. 26주와 52주에도 이 차이가 유지된다고 가정했다. PIONEER 2의 결과로 계수를 다시 맞추지 않았다.",
            "The fit adds a ridge estimate of the week 24 simulation residual using SAFE-PAK baseline and assignment data. We assumed this discrepancy persisted to weeks 26 and 52. No coefficients were fitted to PIONEER 2 outcomes.",
        )
    }</p>
</section>"""


def scores(x):
    a = x["score"]["main"]
    y = a["a1c"]["26"]
    m = x["lock"]["main"]["visits"]

    def hb(k, q):
        z = a["a1c"][k]
        return q, [z["n"], sig(z["observed"], 1), *[sig(m[k[:2]][j]) for j in MODELS]]

    def target(w, k):
        v = a["targets"][w][k]
        d = m[w]["target"][k]
        return f"{w} · {TARGETS[k]}", [
            f"{v['yes']}/{v['n']}",
            pct(v["observed"]),
            *[pct(100 * d[j]) for j in MODELS],
        ]

    z = a["fpg"]["26"]
    q = a["targets"]["26"]["7.0"]
    return f"""
{
        part(
            3,
            "endpoints",
            "사전 고정한 대조",
            "Frozen comparison",
            "누구를 분모에 넣었나?",
            "Who counts in each denominator?",
        )
    }
<p>{
        p(
            "주요 평가는 등록자료에 실린 26주 평균 HbA1c 변화다. 중단이나 구제약 사용 이후에도 관측값이 있으면 포함한다. 예측과 관측 사이의 절대 거리로 모형을 비교했다. 표의 모의와 보정은 같은 가상 인물에 대한 예측이다.",
            "The primary endpoint was registry mean change in HbA1c at week 26. It includes measurements after discontinuation or rescue when available. We compared absolute distances from the observation. Both forecasts use the same synthetic people.",
        )
    }</p>
{
        table(
            p("평균 변화 · HbA1c %p", "Mean change · HbA1c pp"),
            [VISIT, "n", OBS, S, C],
            [hb("26", "26"), hb("26_without_rescue", "26*"), hb("52", "52")],
        )
    }
<p class="hint">* {
        p(
            "치료를 유지하고 구제약을 쓰지 않은 기간. 모의에서는 별도의 중단이나 구제약을 반영하지 않았다.",
            "On treatment without rescue. The simulations do not model rescue or discontinuation.",
        )
    }</p>
<p>{
        p(
            f"관측된 평균 {sig(y['observed'], 1)}%p보다 두 예측 모두 덜 감소했다. 보정으로 절대오차가 {n(-y['adjusted_minus_simulated'], 3)}%p 줄었다. 인쇄값의 반올림 범위 {n(y['round_lo'], 2)}에서 {n(y['round_hi'], 2)}%p까지 어디에서도 이 차이는 같다. 두 예측이 모두 관측 범위의 같은 쪽에 있기 때문이다.",
            f"Both methods predicted a smaller fall than the observed {sig(y['observed'], 1)} pp. The fit reduced absolute error by {n(-y['adjusted_minus_simulated'], 3)} pp. This difference holds throughout the rounding range from {n(y['round_lo'], 2)} to {n(y['round_hi'], 2)} pp because both forecasts lie on the same side of it.",
        )
    }</p>
{
        table(
            p(
                "두 시점의 도달률 · 관측자 기준",
                "Target attainment at two visits · measured participants",
            ),
            [p("주 · 목표", "Week · goal"), p("도달 / 측정", "Met / n"), OBS, S, C],
            [target(w, k) for w in ("26", "52") for k in TARGETS],
        )
    }
<p>{
        p(
            f"26주 7% 미만 비율은 빠진 {410 - q['n']}명을 모두 미달 또는 도달로 처리하면 {pct(q['all_missing_fail'])}에서 {pct(q['all_missing_pass'])}다. 두 예측 모두 이 범위보다 낮다. 네 비율은 같은 시험에서 얻었고 서로 겹친다.",
            f"If every missing week 26 assessment failed or met the 7% target, the proportion below 7% among all 410 would range from {pct(q['all_missing_fail'])} to {pct(q['all_missing_pass'])}. Both predictions fall below this range. The four rates overlap within one trial.",
        )
    }</p>
<p class="caution">{
        p(
            f"26주 공복혈당 변화는 {z['n']}명에서 {sig(z['observed'], 2)} mg/dL였다. 모의는 {sig(z['simulated'], 2)} mg/dL로 감소폭을 작게 예측했다. HbA1c 보정은 공복혈당을 바꾸지 않는다.",
            f"Fasting glucose changed by {sig(z['observed'], 2)} mg/dL in {z['n']} people at week 26. The model predicted a smaller fall of {sig(z['simulated'], 2)} mg/dL. The HbA1c fit leaves fasting glucose unchanged.",
        )
    }</p>
</section>"""


def shape(x):
    a = x["diagnostics"]["arm"]["26"]
    m = a["moments"]
    t = a["rates"]
    v = t["7.0"]

    def term(label, field, d=3):
        return label, values(m, field, lambda z: n(z, d))

    def strip(l, z, c):
        return row("", l, z, 45, c, 2, "%")

    return f"""
{
        part(
            4,
            "shape",
            "사후 분석",
            "Post hoc analysis",
            "예측이 평균 근처로 모인 이유",
            "Why the forecasts bunched near the mean",
        )
    }
<p>{
        p(
            "예측한 최종 HbA1c는 초기값 B와 예측 변화량 T의 합이다. 초기값이 높을수록 보정식이 더 큰 감소를 예측하면서 두 값의 공분산이 더 큰 음수가 됐다. 변화량이 더 흩어져도 합은 좁아질 수 있다.",
            "Predicted final HbA1c equals baseline B plus modeled change T. The fit predicts larger falls at higher baselines, making the covariance more negative. Changes can spread out while their sums become more alike.",
        )
    }</p>
<div class="eq">Var(B + T) = Var(B) + Var(T) + 2 Cov(B, T)</div>
{
        table(
            p(
                "26주 가상 집단의 분포 · 표준편차(SD)는 %p, 공분산은 %p²",
                "Virtual arm at week 26 · SDs in pp, covariance in pp²",
            ),
            [p("항목", "Statistic"), S, C],
            [
                term("SD(B)", "baseline_sd"),
                term("SD(T)", "delta_sd"),
                term("Cov(B, T)", "covariance"),
                term("SD(B + T)", "fitted_sd"),
                term(p("잔차를 더한 SD", "SD with residual"), "with_residual_sd"),
            ],
        )
    }
<p>{
        p(
            "도달률 계산에서는 모든 방법에 표준편차 0.60%p의 독립 정규 잔차를 더했다. 관측된 변화량의 표준편차를 최종 HbA1c의 표준편차로 쓸 수는 없다. 두 도달률만으로 실제 분포를 복원할 수도 없다.",
            "All methods add an independent normal residual with SD 0.60 pp for rates. The observed SD of changes is insufficient to infer the SD of final HbA1c. Two measured rates cannot identify the full distribution either.",
        )
    }</p>
<figure>
{
        title(
            2,
            "26주 7% 미만 비율을 바꾼 두 성분",
            "Two components of the week 26 rate below 7%",
        )
    }
{strip(S, v["scheduled"], "#11817a")}
{strip(p("평균만 교체", "Swap mean"), v["only_mean"], "#54798d")}
{strip(p("모양만 교체", "Swap shape"), v["only_shape"], "#b17b49")}
{strip(C, v["adjusted"], "#ad451f")}
<div class="guidepost"><span>0%</span><span>45%</span></div>
</figure>
<p>{
        p(
            "같은 가상 인물과 가중치, 잔차를 유지했다. 두 방법의 평균과 평균을 뺀 분포를 서로 바꾸고 두 교체 순서에 따른 기여를 평균했다. 아래 값은 예측의 차이를 분해한 결과다.",
            "We held profiles, weights and residual law fixed, exchanged the mean and the centered distribution, and averaged over both swap orders. The decomposition below describes the predictions.",
        )
    }</p>
{
        table(
            p(
                "도달률 변화에 대한 기여 · %p",
                "Contributions to the modeled rate shift · pp",
            ),
            [CUTOFF, p("평균", "Mean"), p("모양", "Shape"), p("합", "Net")],
            [
                (
                    label,
                    [
                        sig(t[k][f], 2)
                        for f in ("location_contribution", "shape_contribution", "net")
                    ],
                )
                for k, label in TARGETS.items()
            ],
        )
    }
</section>"""


def age(x):
    s = x["score"]["groups"]["raw"]
    a = s["cells"]["age"]
    observed = x["outcomes"]["week52_on_treatment"]["age"]["rows"]
    post = x["diagnostics"]["first_minus_last"]["age"]
    c = post["components"]

    def lane(i, label):
        z = x["lock"]["groups"]["age"][i]["predicted"]
        obs = observed[i]["change"]
        vals = [obs, *[z[k] for k in MODELS]]
        if min(vals) < -1.5 or max(vals) > 0:
            raise ValueError("Redraw the age range")
        pts = "".join(
            f'<i style="left:{100 * (v + 1.5) / 1.5:.6f}%"></i>' for v in vals
        )
        seq = "".join(
            f"<span>{sig(v, 1 if j == 0 else 3)}</span>" for j, v in enumerate(vals)
        )
        return f'<div class="track"><strong>{label}</strong><div class="slope" aria-hidden="true">{pts}</div><div>{seq}</div></div>'

    z = s["average"]
    r = x["diagnostics"]["rounding"]["overall"]["adjusted_minus_simulated"]
    return f"""
{part(5, "gradient", "연령별 사례", "Age contrasts", "젊은 집단과 고령 집단의 순서가 바뀌었다", "The age contrast changed sign")}
<p>{p("논문이 제시한 52주 추정치는 구제약 없이 치료를 유지한 기간을 대상으로 한다. 등록자료의 전체 평균과 분석 조건이 다르다. 45세 미만의 감소폭이 65세 이상보다 작았지만 두 예측은 모두 더 큰 감소를 예상했다.", "The paper estimated week 52 changes on treatment without rescue, a different analysis from the overall registry mean. The published fall was smaller under age 45 than at 65 or older. Both forecasts put the larger fall in the younger group.")}</p>
<figure>
{title(3, "연령별 HbA1c 변화 · %p", "HbA1c change by age · pp")}
<div class="key"><div class="ball"><span>{OBS}</span></div><div class="square"><span>{S}</span></div><div class="xmark"><span>{C}</span></div></div>
{lane(0, "&lt;45")}{lane(1, "45–&lt;65")}{lane(2, "≥65")}
<div class="guidepost"><span>−1.5</span><span>{p("왼쪽일수록 감소폭이 큼", "Larger fall to the left")}</span><span>0</span></div>
</figure>
<p>{p(f"최연소 집단에서 최고령 집단을 뺀 차이는 관측 {sig(a['simulated']['observed_first_minus_last'], 1)}%p, 모의 {sig(a['simulated']['model_first_minus_last'])}%p, 보정 {sig(post['adjusted_difference'])}%p였다. 보정식에서 초기 HbA1c의 기여는 {sig(c['a1c'])}, 진단 후 기간은 {sig(c['duration'])}, 연령 자체는 {sig(c['age'])}%p였다.", f"Youngest minus oldest was {sig(a['simulated']['observed_first_minus_last'], 1)} pp in the paper, {sig(a['simulated']['model_first_minus_last'])} pp in the simulation and {sig(post['adjusted_difference'])} pp after correction. In the fit, baseline HbA1c contributed {sig(c['a1c'])}, duration {sig(c['duration'])} and age itself {sig(c['age'])} pp.")}</p>
<h3>{p("집단 사이 차이만 비교하면", "Isolating differences across groups")}</h3>
<p>{p("각 분류에서 관측치와 두 예측의 집단별 값에서 각각의 단순평균을 뺐다. 모두 같은 변화를 예측하면 이 값은 모든 집단에서 0이다. 분류마다 절대오차를 평균하고 여섯 분류에 같은 비중을 줬다.", "We centered each set of subgroup values on its unweighted mean within a partition, separately for the paper and each prediction. A constant change then gives zero in every group. We averaged absolute errors within partitions and gave the six partitions equal weight.")}</p>
{table(p("52주 평균절대오차 · %p", "Mean absolute error at week 52 · pp"), [p("비교", "Comparison"), S, C, p("공통 변화", "Common shift")], [(p("원래 값", "Raw"), [n(z[k]["mae"], 3) for k in (*MODELS, "common")]), (p("평균 제거", "Centered"), [n(z[k]["centered_mae"], 3) for k in (*MODELS, "common")])])}
<p class="caution">{p(f"각 관측값에 반올림 오차 ±0.05%p를 허용해도 보정 후 평균절대오차의 증가는 {limits(r['mae'])}%p였다. 반올림만 고려한 범위이며 표본오차는 포함하지 않는다.", f"Allowing ±0.05 pp for each printed value, the increase in raw MAE lay within {limits(r['mae'])} pp. These rounding bounds omit sampling error.")}</p>
</section>"""


def cells(x):
    def rows():
        for k, heading in GROUPS.items():
            names = x["baselines"]["pooled"][k]
            obs = x["outcomes"]["week52_on_treatment"][k]["rows"]
            fc = x["lock"]["groups"][k]
            for i, (group, data, out) in enumerate(zip(names, obs, fc, strict=True)):
                short = escape(
                    group["label"].replace(" years", "").replace(" kg/m 2", "")
                ).replace("/", "/<wbr>")
                category = f'<span class="short">{heading}</span>' if i == 0 else ""
                yield (
                    category + short,
                    [
                        data["baseline_n"],
                        sig(data["change"], 1),
                        *[sig(out["predicted"][m]) for m in MODELS],
                    ],
                )

    s = x["lock"]["model_only_sex"]

    def variant(key):
        a = s[key]["visits"]["52"]
        return " / ".join(sig(a[k]) for k in MODELS)

    return f"""
{part(6, "cells", "집단별 결과", "Subgroup results", "한 시험을 여섯 번 나누어 본 결과", "Six views of the same arm")}
<p>{p("분류마다 두 치료군을 합친 평균 나이, 진단 후 기간, 초기 HbA1c와 체중을 맞췄다. 나이와 기간은 연 단위이며 BMI는 kg/m²다. 초기 HbA1c 경계는 그림과 표의 표기가 달라 표 1을 따랐다.", "Each subgroup matched pooled age, duration, starting HbA1c and weight from the two arms. Age and duration are in years and BMI in kg/m². Where the plot and Table 1 differed on initial HbA1c cutoffs, we used Table 1.")}</p>
{table(p("52주 HbA1c 변화 · %p, n은 초기 인원", "Week 52 change · HbA1c pp, n at baseline"), [GROUP, "n", OBS, S, C], list(rows()))}
<p class="hint">{p("18개 행에 같은 사람이 반복해 포함된다. n은 52주 검사 인원을 뜻하지 않는다. 논문에서 인종별 수치를 확인한 집단은 407명이다. 원문의 인종·민족 분류는 결과를 나눠 보는 데 썼다. 개인 예측식에는 이 명칭을 넣지 않았다.", "Participants recur across the 18 rows. Week 52 measured counts are unknown by group. Reported race categories cover 407 participants. The source race and ethnicity labels organize the checks and never enter the individual response equations.")}</p>
<p>{p(f"성별은 대조할 관측값을 찾지 못했다. 모의 / 보정은 여성 {variant('female')}%p, 남성 {variant('male')}%p였다. 모집 구성의 영향을 받는 가상 집단 수치다.", f"We found no comparable sex breakdown here. Model / fit changes were {variant('female')} pp for women and {variant('male')} pp for men. These are projections under the synthetic population mix.")}</p>
</section>"""


def sensitivity(x):
    s = x["score"]
    a = x["lock"]
    q = s["main"]["a1c"]["26"]
    v = a["sensitivity"]["registry"]
    d = x["diagnostics"]["registry_only_minus_primary"]

    def block(k):
        return s["main"] if k == "main" else s["sensitivity"][k]

    def lane(k, label):
        r = block(k)["a1c"]["26"]
        return label, [*pair(r["absolute"]), sig(r["adjusted_minus_simulated"])]

    def outcome(key, label):
        return label, [
            n(q["absolute"][key], 3),
            n(s["main"]["mean_target_error"][key], 2),
            n(s["groups"]["raw"]["average"][key]["mae"], 3),
        ]

    return f"""
{
        part(
            7,
            "sensitivity",
            "민감도 분석",
            "Sensitivity",
            "초기 정보 두 가지가 빠진다면",
            "Removing two baseline constraints",
        )
    }
<p>{
        p(
            f"연령과 HbA1c, 성별 구성에만 맞추면 가상 집단의 평균 진단 후 기간이 {n(a['main']['balance']['means']['duration'])}년에서 {n(v['balance']['means']['duration'])}년으로 길어졌다. 관측 결과를 고정해도 평균 변화 예측에서 모형의 순위가 바뀌었다.",
            f"Matching only age, HbA1c and sex increased mean simulated duration from {n(a['main']['balance']['means']['duration'])} to {n(v['balance']['means']['duration'])} years. The two methods changed order on mean change even with the same observed outcome.",
        )
    }</p>
{
        table(
            p(
                "26주 평균 변화의 절대오차 · %p, 차이는 보정에서 모의를 뺀 값",
                "Absolute errors for week 26 mean change · pp, difference is fit minus model",
            ),
            [p("설정", "Setting"), S, C, p("차이", "Gap")],
            [
                lane(k, l)
                for k, l in [
                    ("main", p("주 분석", "Primary")),
                    ("registry", p("등록만", "Registry only")),
                    ("means", p("평균만", "Means only")),
                    ("measured", p("공복혈당 직접 사용", "Direct fasting value")),
                    ("variable", p("개인차 추가", "Random effects")),
                    ("replicate", p("다시 추출", "New seed")),
                    ("pooled", p("통합 생성", "Pooled draw")),
                ]
            ],
        )
    }
<p>{
        p(
            f"등록자료만 썼을 때 보정 예측은 {sig(d['adjusted_difference'])}%p 달라졌다. 사후 분해에서 진단 후 기간의 선형 항이 {sig(d['components']['duration'])}%p를 차지했다. 다른 항 일부가 반대로 작용했다. 이 계산은 실제 환자에서 질병 기간을 바꾸는 효과를 추정하지 않는다.",
            f"Using only the registry moved the corrected forecast by {sig(d['adjusted_difference'])} pp. In a post hoc decomposition, the linear duration term contributed {sig(d['components']['duration'])} pp. Other terms partly offset it. This arithmetic does not measure the effect of changing disease duration in patients.",
        )
    }</p>
{
        table(
            p("다른 고정 예측의 오차 · %p", "Errors of other fixed forecasts · pp"),
            [p("방법", "Method"), p("평균", "Mean"), RATE, p("집단", "Groups")],
            [
                outcome(k, l)
                for k, l in [
                    ("simple", p("HbA1c와 배정", "HbA1c + arm")),
                    ("ridge", p("전체 회귀", "Full ridge")),
                    ("common", p("공통 변화", "Common shift")),
                    ("retained", p("10 mg 유지", "10 mg throughout")),
                    ("adjusted_116", p("보정 116명", "Fit on 116")),
                    ("ridge_116", p("회귀 116명", "Ridge on 116")),
                ]
            ],
        )
    }
<p class="hint">{
        p(
            "평균은 26주 절대오차, 도달률은 네 건의 평균절대오차, 집단은 52주 여섯 분류의 평균절대오차다. 마지막 두 행은 SAFE-PAK에서 두 방문의 검사 18개가 전부 같았던 33명을 제외한 학습 결과다.",
            "Mean refers to absolute error at week 26. Rates and groups give MAE over four rates and six week 52 partitions respectively. The final two fits exclude 33 SAFE-PAK records with identical entries on 18 laboratory tests across visits.",
        )
    }</p>
</section>"""


def sources(x):
    s = x["lock"]
    b = s["main"]["visits"]["26"]
    return f"""
{part(8, "sources", "해석과 재현", "Interpretation and replay", "검증이 더 필요한 부분", "What remains uncertain")}
<p>{p("이 분석은 이미 발표된 시험 하나를 골라 다시 살펴본 결과다. 등록자료의 평가 항목과 논문의 방법을 확인하고 예측을 고정한 뒤 선택한 결과 수치를 추출했다. 전향 등록이나 독립적인 눈가림은 없었다.", "We selected one previously published trial. We reviewed endpoint definitions and methods, then fixed the forecasts before extracting the chosen outcome values. This retrospective exercise had neither prospective registration nor independent blinding.")}</p>
<p>{p(f"가상 집단은 21–75세, 초기 HbA1c 7–10%, eGFR 60 이상 등 모형 범위로 제한했다. 실제 시험은 18세부터 참여할 수 있었다. 가상 가중치의 {pct(100 * b['unusual'], 1)}는 학습 표본에서 예측에 미치는 영향력의 95백분위를 넘었다. 알려진 평균과 표준편차만으로 다른 변수의 결합분포를 정할 수 없다.", f"The simulation restricted age to 21–75, starting HbA1c to 7–10% and eGFR to at least 60, among other limits. Trial eligibility began at age 18. Profiles above the training 95th percentile of regression leverage carried {pct(100 * b['unusual'], 1)} of simulated weight. Known means and SDs leave the joint distribution of other variables uncertain.")}</p>
<p>{p("개인별 처방 이력, 중단과 구제약 사용, 방문 누락, 지역별 차이와 배경 혈당 변화가 남는다. 관측 대상이 달라지면 오차도 달라질 수 있다. 개인 예측의 정확도, 인종이나 성별에 따른 인과 효과, 안전성은 평가할 수 없다.", "Individual treatment histories, discontinuation, rescue, missing visits, geography and background glucose trends remain unresolved. Different observed populations can change the scores. The comparison cannot evaluate personal accuracy, causal effects by race or sex, or safety.")}</p>
<p class="caution">{p("보정식은 별도의 가설로 남긴다. 다음 시험에서는 학습 자료만으로 잔차 분포를 정하고, 평균과 도달률, 집단 간 차이를 함께 검증해야 한다.", "Keep the correction experimental. A subsequent test should estimate residual distributions using training data alone and assess means, rates and subgroup contrasts together.")}</p>
<h3>{p("수치 검증", "Numerical checks")}</h3>
<p>{p("투여 시점마다 약물 이동을 행렬 지수로 다시 계산하고 혈당과 HbA1c의 미분방정식을 독립적으로 적분했다. 이 대조는 시간과 단위, 상태 전달을 확인한다. 실측 혈장 농도로 검증할 수는 없었다.", "We recomputed drug disposition with matrix exponentials at dose boundaries and solved independent glucose and HbA1c differential equations. This checks timing, units and state transfer. Measured plasma concentrations were unavailable for validation.")}</p>
<h3>{p("근거와 계산 기록", "Evidence and computation")}</h3>
<ol class="refs">
<li><a href="https://doi.org/10.2337/dc19-0883">Rodbard et al., 2019</a> · {old.trial(s["registry"])} · <a href="https://cdn.clinicaltrials.gov/large-docs/28/NCT02863328/Prot_000.pdf">{p("계획서 표 5–1", "Protocol, Table 5–1")}</a></li>
<li><a href="https://doi.org/10.1111/dom.14710">Aroda et al., 2022</a> · {p("표 1과 논문 및 부록의 집단 요약치를 재배열했다.", "Regrouped summaries from Table 1 and main and supplementary figures.")} <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a></li>
<li><a href="https://doi.org/10.1186/s12902-022-01213-1">Aamir et al., 2022</a> · <a href="https://doi.org/10.17632/9g3bvkyjzw.1">SAFE-PAK</a> · <a href="./trial-followup.html">{p("학습과 내부 검증", "Training and internal checks")}</a></li>
<li><a href="https://pubmed.ncbi.nlm.nih.gov/27312794/">Baron et al.</a> · <a href="./virtual-trials.html">{p("가상 환자 생성", "Virtual population")}</a> · <a href="./trial-response.html">{p("이전 도달률 평가", "Previous rate checks")}</a></li>
<li>{old.doc("PIONEER_PLAN", p("예측 계획", "Forecast plan"))} · <a href="{BASE}/commit/{INITIAL}">{INITIAL[:8]}</a> · {old.doc("PIONEER", p("결과와 재현", "Results and replay"))} · <a href="{BASE}/commit/{SCORED}">{SCORED[:8]}</a></li>
<li><a href="{ROOT}cohort_pioneer_lock.json">{p("예측값", "Forecasts")}</a> · <a href="{ROOT}cohort_pioneer_score.json">{p("오차", "Scores")}</a> · <a href="{ROOT}cohort_pioneer_diagnostics.py">{p("사후 분석", "Diagnostics")}</a> · <a href="{ROOT}cohort_pioneer_paper.py">{p("생성 코드", "Report code")}</a> · <a href="{ROOT}cohort_pioneer_verify.py">{p("독립 계산", "Numerical check")}</a></li>
</ol>
</section>"""


def render():
    x = read()
    contents = "".join(
        f(x)
        for f in (lead, population, scores, shape, age, cells, sensitivity, sources)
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
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/trial/pioneer">Human World Model · 3D ↗</a></footer>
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
        raise ValueError("Stale PIONEER 2 report")
    print(PAGE.name, len(page.encode()))
