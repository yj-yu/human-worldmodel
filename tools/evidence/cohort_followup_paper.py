"""Publish aggregate SAFE-PAK forecast errors in Korean and English, offline."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256

from tools.evidence import cohort_paper as old
from tools.evidence import cohort_safepak_rates as rates
from tools.evidence.cohort_rates_paper import table

p, n, links = old.p, old.n, old.links
part, title, sig = old.part, old.title, old.fmt
PAGE = old.PAGE.with_name("trial-followup.html")
ROOT, SITE, BASE = old.ROOT, old.SITE, old.BASE
ARMS = ("active", "usual")
GAPS = {
    "larger_model_effect": p("예측 감소량 상위 절반", "Larger predicted fall"),
    "female": p("여성", "Female"),
    "age_ge55": p("나이 ≥55세", "Age ≥55"),
    "a1c_ge8": "HbA1c ≥8%",
    "fpg_ge140": "FPG ≥140",
    "bmi_ge30": "BMI ≥30",
    "egfr_lt90": "eGFR &lt;90",
}
PANELS = {
    "all_18": p("18개 일치", "All 18 equal"),
    "both_plus_13": p("혈당 2개와 그 외 ≥13개", "Both plus ≥13 others"),
    "both": p("혈당 2개 일치", "Both glycemic values"),
}
DIGEST = {
    "lock": "03ac7f18c5a876c003137ad6206fd898a994cbfbf1669de15f656f956edbb5ed",
    "score": "7abd9b3fbb0a3a56b4f6791213d229d0baa243ac718c118e49191c9f87514e4d",
}
INITIAL = "1df63ef3b82104851fccff998afce0a102556023"
SCORED = "398c4ff790e8b1ce5a72d31f4076acca8a7c1bc5"
KOTITLE = "환자마다 다른 약물 반응을 예측할 수 있을까?"
ENTITLE = "Does modeling each patient improve the forecast?"
PERSON = p("개인별 변화", "Individual shift")
COMMON = p("공통 변화", "Common shift")
LAST = p("12주 값 유지", "Carry week 12 forward")
UPDATE = p("12주 이후 모의", "Remaining change")
NOCHANGE = p("초기값 유지", "No change")
OBS = p("관측", "Observed")
SIM = p("모의", "Model")
LEVEL = p("조건", "Group")
DIFF = p("차이", "Difference")
CI = p("95% 구간", "95% interval")
UNITS = p("%p", "pp")


def read():
    out = {}
    for k, digest in DIGEST.items():
        raw = (old.HERE / f"cohort_safepak_{k}.json").read_bytes()
        if sha256(raw).hexdigest() != digest:
            raise ValueError(f"Review the SAFE-PAK report against {k}")
        out[k] = json.loads(raw)
    b, s = out["lock"], out["score"]
    if (
        s["precommit"] != INITIAL
        or b["sha256"] != s["sha256"]
        or b["doi"] != s["source"]
        or any(
            s["internal"]["cells"][k]["n"] != s["both_visits"]["cells"][k]["n"]
            for k in ARMS
        )
        or set(s["gradients"]) != set(GAPS)
        or set(s["post_hoc"]["sensitivity"]) != set(PANELS)
    ):
        raise ValueError("Mismatched sources or endpoints")
    return b, s


def refs():
    return [
        ("/trial/followup", "12주 검사 넣기", "Add a week 12 assay"),
        ("/trial/matched", "두 집단 비교", "Compare groups"),
        ("/trial/response/individual", "개인 조건 바꾸기", "Change inputs"),
    ]


def interval(d, q=3):
    return f"[{sig(d['lo'], q)}, {sig(d['hi'], q)}]"


def pct(y, q=1):
    return n(y * 100, q) + "%"


def both(d, key):
    return [d[k][key] for k in ARMS]


def visit(s, t=24, measure="a1c"):
    return s["visits"][str(t)][measure]


def profile_sets(s):
    original = {
        "contrast": visit(s),
        "excluded": 0,
        "active_gap": s["primary"]["bootstrap"],
        "followup": s["paired"],
        "learned": s["both_visits"],
    }
    return {"all": original, **s["post_hoc"]["sensitivity"]}


def error_sets(sample):
    return sample["followup"]["a1c"], sample["learned"]["cells"]


STYLE = (
    old.STYLE.replace("   /   73 ", "   /   75 ")
    + """
h1,h2{text-wrap:balance}
h1{max-width:19em}
main{font-variant-numeric:tabular-nums}
.rail i{background:#9dc7be}
.rail b{width:9px;height:9px;background:#0c5558}
.forest .range-row{grid-template-columns:11.8em minmax(0,1fr) 11em;gap:18px;font-size:.92em;padding-block:9px}
.forest .pair{text-align:right}
.forest .pair>span{display:inline-block;text-align:right;min-width:4.8em}
.forest .pair>span:first-child{color:#08625f}
.forest .pair>span+span{color:#a03904}
.forest .keyrow{font-size:.89em;padding-block:2px}
.forest .keyrow .pair{display:flex;justify-content:flex-end;gap:.63em}
.forest .keyrow .pair>span{white-space:nowrap;min-width:0}
.forest .bounds{font-size:.9em}
.precision .range-row{grid-template-columns:9em minmax(0,1fr) 12em}
.precision .range-row>span{text-align:right}
.steps .bar{font-size:1em;margin:12px 0;grid-template-columns:13em minmax(0,1fr) 3.4em}
.steps .bar i{height:18px;border-radius:2px;overflow:hidden}
.steps .time{font-size:.92em;color:#395b63;padding:7px 0;margin-top:13px;border-bottom:1px solid #c1d4d2}
.steps .time strong{margin-right:1.2em;color:#0b6764}
h3 small{font-weight:400}
figure.hold{padding:18px 22px}
.hold h3{font-size:1em;margin:4px 0}
.hold .band{display:flex;height:25px;border-radius:2px;background:#e2ebec;overflow:hidden;position:relative}
.hold .band span{background:#234761}
.hold .band span:nth-child(2){background:repeating-linear-gradient(120deg,#87b7ae 0px 5px,#aecac4 5px 7px)}
.hold .lane{display:grid;grid-template-columns:2.4em minmax(0,1fr) 6.8em;align-items:center;gap:14px;margin:15px 0}
.hold .lane b{text-align:right}
.ink{color:#234761}
.rule{font-size:.92em;color:#3d5b5e}
.steps .hint,.hold .hint,figure .hint{margin-bottom:0}
.cut{display:grid;grid-template-columns:1fr 1fr;gap:22px}
.cut h3{color:var(--teal);font-size:1em;margin-top:7px}
.cut p{margin-top:4px}
.cut table{margin:5px 0}
#sources li{margin-bottom:5px}
.refs{padding-inline-start:1.25em}
.code{font-size:.89em}
p a{overflow-wrap:anywhere}
@media screen and (max-width:780px){
 .cut{grid-template-columns:1fr;gap:4px}
 .forest .range-row{font-size:.86rem;gap:9px}
 table{font-size:clamp(11px,2.66vw,15px)}
}
@media screen and (max-width:635px){
 .forest .range-row,.precision .range-row{grid-template-columns:1fr auto;gap:3px}
 .forest .keyrow{font-size:clamp(.72rem,3.6vw,.87rem)}
 .precision .range-row strong{text-align:left}
 .precision .rail,.precision .bounds{grid-column:1/-1;grid-row:2}
 .forest .rail,.forest .bounds{grid-column:1/-1;grid-row:2}
 .steps .bar{grid-template-columns:9em 1fr 3.35em;gap:6px;font-size:.85rem}
 .steps .time,.hint,.rule{font-size:.88rem}
 .hold .lane{grid-template-columns:1.1em minmax(0,1fr) 5.5em;gap:8px;font-size:.9rem}
 .hold .band{height:19px}
 figure.hold,figure{padding:11px}
 th,td{padding:6px 2px}
 table{font-size:clamp(11px,2.95vw,15px);line-height:1.43}
 th[scope=row]{max-width:8em}
}
@media print{
 :root{font-size:11.42pt;line-height:1.56}
 .part{padding-top:17px}
 .forest .rail{height:20px}
 #sources p{font-size:1.015em}
 #sources li{margin-bottom:8px}
 p{margin-top:13px;margin-bottom:13px}
 .steps .bar{padding:3px 0}
 table,#population table{font-size:9.6pt}
 .steps .bar{margin:9px 0}
 .steps .time{padding:4px 0;margin-top:6px}
 .steps .bar i{height:15px}
 .hint,.rule,.tight{font-size:.92em}
 .forest .range-row{padding-block:5px;font-size:.93em}
 .forest .keyrow{padding-block:2px}
 figure.hold{padding:12px 16px}
 .hold .lane{margin:11px 0}
 th,td{padding:6px 4px}
 #population td{padding-block:5px}
 .refs{font-size:.92em}
}
"""
)


def lead(b, s):
    a = s["primary"]
    rows = s["paired"]["a1c"]["active"]["models"]
    post = s["post_hoc"]["sensitivity"]["all_18"]
    gap = a["bootstrap"]

    def bar(label, v, c):
        return f'<div class="bar"><span>{label}</span><i aria-hidden="true" style="--w:{v * 100 / 1.4:.7f}%;--ink:{c}"></i><b>{n(v, 3)}</b></div>'

    return f"""
<header>
<div class="kicker">HUMAN WORLD MODEL &nbsp; / &nbsp; 75 &nbsp; · &nbsp; SAFE-PAK</div>
<h1>{p(KOTITLE, ENTITLE)}</h1>
<div class="byline">{p("엠파글리플로진 · 무작위 임상시험의 개인별 기록을 이용한 후향 분석 · 동료 평가 전 초안", "Empagliflozin · Retrospective analysis of individual records from one randomized trial · Research draft before peer review")}</div>
</header>
<p>{p(f"환자별로 당화혈색소(HbA1c)의 초기값은 그대로 두고, 약을 추가한 뒤의 변화량을 모두 같게 또는 다르게 예측했다. 파키스탄의 SAFE-PAK 연구에서 약물 추가군 {a['n']}명의 같은 24주 검사값으로 두 방법을 평가했다.", f"We used each participant’s starting glycated hemoglobin (HbA1c) and predicted either the same change for everyone or a different change for each person. We tested both against the same {a['n']} week 24 measurements in the add-on arm of SAFE-PAK in Pakistan.")}</p>
<figure class="steps">
{title(1, "초기 조건을 세분화할 때와 검사를 한 번 더 할 때", "Adding baseline detail versus measuring again")}
<div class="time"><strong>{p("0주", "Week 0")}</strong>{p("24주 평균절대오차(MAE) · %p, 작을수록 정확", "Mean absolute error (MAE) at week 24 · percentage points (pp), lower is better")}</div>
{bar(NOCHANGE, visit(s)["cells"]["active"]["models"]["baseline"]["mae"], "#63777f")}
{bar(COMMON, a["common"]["mae"], "#234761")}
{bar(PERSON, a["individual"]["mae"], "#0a786d")}
<div class="time"><strong>{p("12주", "Week 12")}</strong>{p("같은 사람의 중간 검사 추가", "After a second measurement for the same participants")}</div>
{bar(LAST, rows["last"]["mae"], "#a34014")}
{bar(UPDATE, rows["update"]["mae"], "#a34014")}
<p class="hint">{p(f"개인별 변화 모형과 공통 변화 모형의 MAE 차이는 {sig(gap['delta'], 4)}%p였다. 95% 부트스트랩 구간 {interval(gap, 4)}은 0을 포함했다.", f"The individual minus common MAE was {sig(gap['delta'], 4)} pp. Its 95% bootstrap interval {interval(gap, 4)} includes zero.")}</p>
</figure>
<h3>{p("두 번의 검사가 독립적이었을까?", "Were the two visits independent measurements?")}</h3>
<p>{p(f"두 군에서 24주 평가에 포함한 {sum(both(visit(s)['cells'], 'n'))}명 중 {post['excluded']}명은 두 시점의 검사 18개가 모두 같았다. 이들을 제외하면 약물 추가군의 12주 값 유지 오차가 {n(post['followup']['a1c']['active']['models']['last']['mae'], 3)}%p로 커졌다. 이유는 자료만으로 알 수 없다.", f"Across both arms, {post['excluded']} of {sum(both(visit(s)['cells'], 'n'))} evaluated participants had identical entries for 18 laboratory measurements across visits. Excluding these records raised carry-forward MAE to {n(post['followup']['a1c']['active']['models']['last']['mae'], 3)} pp in the add-on arm. The file cannot explain the matches.")}</p>
<p class="caution">{p("개인별 약효 차이를 확인하지 못했다. 이 분석으로 치료를 선택하거나 개인의 안전성과 위험을 판단할 수 없다.", "We could not establish individual variation in benefit. These results cannot guide treatment choices or assess individual safety or risk.")}</p>
{links(refs())}"""


def population(b, s):
    pre = s["audit"]["before_screen"]["a1c"]["cells"]
    obs = visit(s)["cells"]
    avail = visit(s, 12)["cells"]

    def lane(k, label):
        start = b["baseline"][k]["n"]
        final = obs[k]["n"]
        missing = obs[k]["eligible"] - final
        return f'<div class="lane"><strong>{label}</strong><div class="band" aria-hidden="true"><span style="width:{100 * final / start:.8f}%"></span><span style="width:{100 * missing / start:.8f}%"></span></div><b>{final} / {start}</b></div>'

    flow = [
        (p("배정", "Assigned"), both(b["baseline"], "n")),
        (p("선별 전 24주 측정", "Measured before screen"), both(pre, "n")),
        (p("초기 입력 범위 내", "In range"), both(obs, "eligible")),
        (p("범위 내 12주 측정", "Week 12 assay¹"), both(avail, "n")),
        (p("범위 내 24주 측정", "Week 24 assay¹"), both(obs, "n")),
    ]
    features = [
        (label, [n(b["analysis"][k]["means"][key]) for k in ARMS])
        for key, label in [
            ("age", p("나이 · 세", "Age · years")),
            ("bmi", "BMI"),
            ("a1c", "HbA1c %"),
            ("fpg", "FPG"),
            ("egfr", "eGFR"),
        ]
    ]
    return f"""
{part(1, "population", "자료와 대상", "Cohort", "배정된 사람 중 누구를 평가했나", "Who contributed to the comparison?")}
<p>{p(f"SAFE-PAK은 제2형 당뇨병 성인 {b['n']}명을 일반 치료에 엠파글리플로진을 추가한 A군과 일반 치료만 받은 B군에 배정했다. 두 군 모두 다른 약물을 조정할 수 있었다. 공개 시험의 주된 관심은 안전성이었다. 여기서는 이차 지표인 혈당만 다룬다.", f"SAFE-PAK randomized {b['n']} adults with type 2 diabetes to empagliflozin plus usual care (A) or usual care (B). Both arms could adjust other drugs. We study glycemia, a secondary endpoint in this open-label safety trial.")}</p>
<figure class="hold">
{title(2, "배정 인원 중 24주 평가에 포함한 비율", "Fraction evaluated at week 24 among all randomized")}
{lane("active", "A")}{lane("usual", "B")}
<p class="hint">{p("남색은 평가한 인원, 빗금은 24주 검사가 없는 인원, 회색은 초기 입력 범위를 벗어난 인원이다. 각 막대의 전체 길이는 해당 군의 100%다.", "Navy denotes evaluated participants, hatching indicates missing week 24 measurements and gray denotes unsupported baselines. Each bar covers its whole arm.")}</p>
</figure>
<div class="cut">
{table(p("인원 · ¹ 초기 기준 통과 후", "Counts · ¹ screened at baseline"), [p("단계", "Step"), "A", "B"], flow)}
{table(p(f"초기 범위 내 {b['supported']}명의 평균", f"Baseline means of {b['supported']} in range"), [p("측정", "Measure"), "A", "B"], features)}
</div>
<p class="hint">{p("BMI는 체질량지수(kg/m²), FPG는 공복혈당(mg/dL), eGFR은 추정 사구체여과율(mL/min/1.73 m²)이다. 24주 평가를 받은 사람은 모두 12주 측정값도 있었다.", "BMI denotes body mass index (kg/m²), FPG fasting glucose (mg/dL) and eGFR estimated glomerular filtration rate (mL/min/1.73 m²). All evaluated at 24 weeks also had a week 12 assay.")}</p>
<h3>{p("제외한 이유", "Reasons for exclusion")}</h3>
<p>{p(f"기존 계산 범위를 벗어난 eGFR(>135) {b['excluded']['egfr']}명과 FPG(75 미만 또는 260 초과) {b['excluded']['fpg']}명, 진단 나이가 20세 미만인 1명을 제외했다. 경계값으로 바꾸거나 결측 결과를 채우지 않았다.", f"We excluded {b['excluded']['egfr']} people with eGFR above 135, {b['excluded']['fpg']} with FPG outside 75–260 and one with diagnosis before age 20. We kept the existing model limits without clipping inputs or filling in missing outcomes.")}</p>
<p class="tight">{p(f"선별 전 논문 표 3과 두 군의 인원이 일치했다. 본문의 HbA1c 평균 변화도 A {sig(pre['active']['change'])}%p, B {sig(pre['usual']['change'])}%p로 보고값을 재현했다. 초기 자료에서 A군 비구아니드계 사용은 표 1의 111명과 달리 파일의 110명을 썼다.", f"Before screening we reproduced Table 3 counts and the reported mean changes of {sig(pre['active']['change'])} pp in A and {sig(pre['usual']['change'])} pp in B to published precision. We retained 110 baseline biguanide flags for A in the file. Table 1 reports 111.")}</p>
</section>"""


def primary(b, s):
    a = s["primary"]
    d = a["bootstrap"]
    obs = visit(s)["cells"]["active"]
    ref = b["predictions"]["equal"]["24"]

    def row(k, label):
        m = obs["models"][k]
        return label, [sig(m["bias"]), n(m["mae"], 4), n(m["rmse"], 3)]

    def track(label, lo, hi, dot):
        if not -0.07 <= lo <= hi <= 0.07:
            raise ValueError("Primary interval would be clipped")
        mark = (
            "" if dot is None else f'<b style="left:{50 + dot / 0.14 * 100:.7f}%"></b>'
        )
        return f'<div class="range-row"><strong>{label}</strong><div class="rail" aria-hidden="true"><i style="left:{50 + lo / 0.14 * 100:.7f}%;width:{(hi - lo) / 0.14 * 100:.7f}%"></i>{mark}</div><span>[{sig(lo, 4)}, {sig(hi, 4)}]</span></div>'

    return f"""
{part(2, "primary", "주 분석", "Primary comparison", "초기값을 같게 두고 변화량만 바꿨다", "Isolating the predicted change")}
<p>{p(f"개인의 초기 HbA1c에 {b['supported']}명 전체의 평균 모의 변화량({sig(ref['a1c'], 4)}%p)을 더하거나 자신의 모의 변화량을 더했다. 실제 투여량을 개인별로 확인할 수 없어 하루 10 mg과 25 mg 조건의 변화량을 절반씩 반영했다. B군의 변화는 0으로 두었다.", f"We added either the mean simulated change across all {b['supported']} eligible profiles ({sig(ref['a1c'], 4)} pp) or each person’s own simulated change to their baseline HbA1c. Individual amounts were unknown. We averaged changes under 10 and 25 mg daily with equal weights and assumed no change in B.")}</p>
{table(p(f"A군 {a['n']}명의 24주 예측 오차 · %p", f"Week 24 forecast errors for {a['n']} participants in A · pp"), [p("방법", "Method"), p("평균 편향", "Bias"), "MAE", "RMSE"], [row("baseline", NOCHANGE), row("common", COMMON), row("equal", PERSON)])}
<p class="hint">{p("편향은 예측값에서 관측값을 뺀 평균이다. RMSE는 오차 제곱의 평균에 제곱근을 취한다. 같은 사람의 두 절대오차를 빼고 그 차이를 평균했다.", "Bias averages forecasts minus observations. RMSE is the root mean squared error. We subtracted the two absolute errors for each participant and averaged those differences.")}</p>
<figure class="precision">
{title(3, "개인별 모형에서 공통 모형을 뺀 오차 차이 · %p", "Individual minus common absolute error · pp")}
<div class="range-row keyrow"><strong></strong><div class="bounds"><span>−0.07</span><span>0</span><span>+0.07</span></div><span>{p("범위", "Range")}</span></div>
{track(p(f"관측 {a['n']}명", f"{a['n']} observed"), d["lo"], d["hi"], d["delta"])}
{track(p(f"전체 {a['eligible']}명", f"All {a['eligible']}"), a["lower"], a["upper"], None)}
<p class="hint">{p(f"음수는 개인별 예측에 유리하다. 마름모는 {sig(d['delta'], 4)}%p다. 위는 관측된 사람을 1만 번 복원 추출한 95% 백분위 구간이다. 미리 정한 성공 조건인 상한 <0을 만족하지 않았다.", f"Negative favors individual shifts. The diamond marks {sig(d['delta'], 4)} pp. The upper row is the 95% percentile interval from 10,000 paired participant bootstrap samples. Its upper limit did not meet the prespecified criterion of <0.")}</p>
</figure>
<h3>{p("빠진 검사 결과가 모두 불리하다면", "What if all missing values worked against the result?")}</h3>
<p>{p(f"아래 막대는 결측 {a['eligible'] - a['n']}명의 실제 결과가 어떤 값이든 가능한 전체 평균의 범위다. 한 사람의 절대오차 차이는 두 예측값 사이 거리의 양수와 음수 사이에 놓인다. 관측된 차이의 합에 이 거리의 합을 더하고 빼서 {a['eligible']}명으로 나눴다.", f"The lower row bounds the average for any possible outcomes of the {a['eligible'] - a['n']} missing participants. Each missing difference lies between plus and minus the distance separating that person’s two forecasts. We added and subtracted the sum of these distances from the observed sum and divided by {a['eligible']}.")}</p>
<p class="tight">{p("두 범위는 각각 관측 표본의 변동과 결측의 영향을 다룬다. 부트스트랩은 예측값과 기초 표본을 고정했다. 시험기관별 상관과 약물 조정의 영향은 포함하지 않았다.", "The ranges address sampling and missingness separately. We fixed predictions and the baseline pool during resampling. We did not model site clustering or treatment changes.")}</p>
</section>"""


def changes(b, s):
    pred = b["predictions"]["equal"]

    def shift(week, kind, d):
        item = visit(s, week, kind)
        label = "HbA1c" if kind == "a1c" else "FPG"
        return f"{week} · {label}", [
            *(sig(v, d) for v in both(item["cells"], "change")),
            sig(item["contrast"], d),
            sig(pred[str(week)][kind], d),
        ]

    obs = visit(s)
    marks = obs["cells"]["active"]["threshold"]
    usual = obs["cells"]["usual"]["threshold"]

    def err(key, label):
        return label, [
            n(visit(s, 24, f)["cells"]["active"]["models"][key]["mae"], d)
            for f, d in [("a1c", 3), ("fpg", 2)]
        ]

    rows = [
        err(k, label)
        for k, label in [
            ("equal", PERSON),
            ("ten", p("10 mg만", "10 mg only")),
            ("twenty_five", p("25 mg만", "25 mg only")),
            ("measured", p("FPG 직접 사용", "FPG directly")),
            ("no_background", p("배경약 생략", "Omit background")),
        ]
    ]

    def rates(key, label):
        return label, [pct(marks[key]["rate"], 2), n(marks[key]["brier"], 4)]

    return f"""
{part(3, "changes", "이차 분석 · 군별 변화", "Secondary analysis · Change by arm", "대조군에서도 혈당이 내려갔다", "Glucose fell in the usual-care arm too")}
<p>{p(f"24주 관측치에서 두 군의 HbA1c 평균 변화 차이는 {sig(obs['contrast'])}%p였고, 근사 95% 구간은 {interval(obs)}이었다. 모의한 군 간 차이({sig(pred['24']['a1c'])}%p)보다 작았다. 반면 A군 자체의 감소 폭은 예상보다 컸다. B군도 크게 변하면 두 결과가 동시에 나올 수 있다.", f"At week 24 the two arms differed in mean HbA1c change by {sig(obs['contrast'])} pp, with an approximate 95% interval of {interval(obs)}. The gap was much smaller than the simulated {sig(pred['24']['a1c'])} pp. Yet A alone improved more than predicted. Both can occur when usual care also changes substantially.")}</p>
{table(p("초기 대비 변화와 A−B · HbA1c %p, FPG mg/dL", "Change from baseline and A−B · HbA1c in pp, FPG in mg/dL"), [p("주 · 검사", "Week · test"), "A", "B", OBS + " A−B", SIM + " A−B"], [shift(w, k, d) for k, d in [("a1c", 3), ("fpg", 2)] for w in (12, 24)])}
<p class="hint">{p("관측값은 해당 시점에 기록이 있는 사람을, 모의 차이는 초기 조건을 통과한 모든 사람을 대상으로 했다. 군별 탈락률 차이, 일반 치료 조정, 높은 초기 혈당을 기준으로 한 모집 모두 차이에 영향을 줄 수 있다.", "Observed changes use those measured at each visit. The model targets all eligible baselines. Unequal attrition, changes in usual care and selection at high HbA1c may all affect this comparison.")}</p>
<div class="cut">
{table(p("A군의 24주 MAE", "Week 24 MAE in A"), [p("가정", "Scenario"), "HbA1c", "FPG"], rows)}
<div>
{table(p("A군의 HbA1c <7%", "HbA1c <7% in A"), [p("방법", "Method"), p("비율", "Rate"), "Brier"], [rates("baseline", NOCHANGE), rates("common", COMMON), rates("equal", PERSON), (OBS, [pct(marks["observed"], 2), "—"])])}
<p class="hint">{p(f"B군에서는 {pct(usual['baseline']['rate'], 2)}를 예측했고 {pct(usual['observed'], 2)}가 기준에 도달했다.", f"In B we predicted {pct(usual['baseline']['rate'], 2)} and observed {pct(usual['observed'], 2)} below 7%.")}</p></div>
</div>
<p>{p("기존 모형은 FPG를 공변량으로 사용한다. FPG 직접 사용은 공복혈당의 초기 추정치를 검사값으로 대체했다. 비구아니드계를 메트포르민으로 간주하고 설포닐우레아 병용만 추가로 반영했다. 약물 조정, 복약 상태, 실제 공복 시간은 알 수 없다.", "The default uses FPG as a covariate. Direct use replaces the estimated starting FPG with the recorded value. We mapped biguanides to metformin with or without sulfonylurea. Drug adjustments, adherence and fasting duration were unavailable to the model.")}</p>
<p class="tight">{p("도달률은 잔차 표준편차를 0.60%p로 고정한 정규분포에서 계산했다. 브라이어 점수는 예측 확률과 실제 도달 여부의 차이를 제곱해 평균한다. 점수가 작을수록 좋다. 사후에 모형을 바꾸지 않았다.", "We assumed a normal residual with fixed SD 0.60 pp. Brier scores average squared differences between probabilities and binary outcomes. Lower is better. No variant replaced the original after scoring.")}</p>
</section>"""


def interactions(b, s):
    gs = s["gradients"]
    contrast = gs["larger_model_effect"]["cells"]

    def point(v):
        if not -2 <= v <= 2:
            raise ValueError("Interaction out of plotting range")
        return f"{50 + v * 25:.6f}%"

    def forest(k, label):
        g = gs[k]
        line = f'<i style="left:{point(g["lo"])};width:{(g["hi"] - g["lo"]) * 25:.8f}%"></i>'
        symbols = f'<b style="left:{point(g["model"])}"></b><em style="left:{point(g["observed"])}"></em>'
        return f'<div class="range-row"><span>{label}</span><div class="rail" aria-hidden="true">{line}{symbols}</div><div class="pair"><span>{sig(g["model"])}</span><span>{sig(g["observed"])}</span></div></div>'

    def counts(k, label):
        g = gs[k]
        cells = g["cells"]
        return label, [
            *(f"{c['n_active']} / {c['n_usual']}" for c in (cells["yes"], cells["no"])),
            interval(g),
        ]

    return f"""
{part(4, "gradients", "이차 분석 · 효과의 차이", "Secondary analysis · Heterogeneity", "효과가 더 클 집단을 가려낼 수 있었나", "Can the model rank groups by benefit?")}
<p>{p("각 집단에서 24주 HbA1c 변화의 A−B를 구했다. 표시한 집단의 차이에서 나머지 집단의 차이를 뺐다. 음수면 첫 집단에서 약물 추가군의 상대적 감소가 더 크다는 뜻이다.", "Within each group we computed A minus B in 24-week HbA1c changes. We subtracted the contrast in the complement from that in the named group. Negative favors a larger relative fall in the named group.")}</p>
<figure class="forest">
{title(4, "일곱 가지 분류에서 본 상호작용 · %p", "Interactions for seven overlapping splits · pp")}
<div class="range-row keyrow"><span>{LEVEL}</span><div class="bounds"><span>−2</span><span>−1</span><span>0</span><span>+1</span><span>+2</span></div><div class="pair"><span>◆ {SIM}</span><span>● {OBS}</span></div></div>
{"".join(forest(k, label) for k, label in GAPS.items())}
<p class="hint">{p(f"예측 감소량 상위 절반의 관측 A−B는 {sig(contrast['yes']['contrast'])}%p, 나머지는 {sig(contrast['no']['contrast'])}%p였다. 상위 집단의 효과가 더 클 것으로 예상했으나 관측된 상호작용은 양수였다.", f"The half predicted to improve more had observed A−B of {sig(contrast['yes']['contrast'])} pp. The other half had {sig(contrast['no']['contrast'])} pp. The resulting positive interaction ran opposite to the forecast.")}</p>
</figure>
{table(p("관측 인원(A / B)과 상호작용의 근사 구간 · %p", "Observed counts (A / B) and approximate interaction intervals · pp"), [LEVEL, p("해당", "In"), p("나머지", "Out"), CI], [counts(k, label) for k, label in GAPS.items()])}
<p class="tight">{p(f"모의값은 {b['supported']}명, 관측값은 두 군의 실측자에서 구했다. 네 셀의 변화량 평균에 대한 분산을 더하고 표준오차의 1.96배를 적용했다. 다중 비교 보정은 하지 않았다. 모든 구간이 0을 포함해 어느 집단의 효과가 더 큰지 판단하기 어렵다.", f"We used {b['supported']} eligible profiles for simulations and available measurements for observations. Intervals use 1.96 standard errors from the summed variances of four cell means, without multiplicity adjustment. All include zero. The ordering remains uncertain.")}</p>
</section>"""


def learning(b, s):
    effects = s["internal"]["residual_loss"]
    obs, learned = error_sets(profile_sets(s)["all"])
    size = sum(both(obs, "n"))

    def row(label, items, name):
        return label, [n(items[k]["models"][name]["mae"], 3) for k in ARMS]

    update = obs["active"]["update_vs_last"]
    baseline = [
        row(label, learned, k)
        for k, label in [
            ("other_mean", p("군 내 다른 사람의 평균", "Mean of others in arm")),
            ("simple", p("초기 HbA1c와 배정군", "Initial HbA1c and arm")),
            ("full", p("11개 특성과 배정군", "11 features and arm")),
            ("offset", p("11개 특성, 군과 모의 변화", "With simulated offset")),
        ]
    ]
    later = [
        row(LAST, obs, "last"),
        row(UPDATE, obs, "update"),
        row(p("추적 회귀", "Visit regression"), learned, "visit"),
    ]
    return f"""
{part(5, "learning", "이차 분석 · 학습", "Secondary analysis · Learning", "정보가 들어온 시점을 나눠 비교했다", "Comparing forecasts made at different visits")}
<p>{p(f"두 시점의 검사값이 있는 {size}명에게 같은 방법들을 적용했다. 두 군을 합쳐 한 사람씩 빼고 나머지로 회귀 모형을 학습했다. 뺀 사람의 24주 검사값과 예측을 비교했다. 같은 시험 안에서 검증한 결과다.", f"We used the same {size} participants with both visits. We fitted each regression across arms after leaving one participant out and compared that person’s prediction with their week 24 value. This assesses performance within a single study.")}</p>
<div class="cut">
{table(p("초기 정보 · 24주 MAE(%p)", "Baseline · week 24 MAE (pp)"), [p("방법", "Method"), "A", "B"], baseline)}
<div>{table(p("12주 정보 추가 · MAE(%p)", "With week 12 · MAE (pp)"), [p("방법", "Method"), "A", "B"], later)}
<p class="hint">{p("추적 회귀에는 11개 특성과 배정군, 12주 HbA1c가 들어간다.", "Visit regression uses the 11 baseline features, arm and week 12 HbA1c.")}</p></div>
</div>
<h3>{p("12주 뒤에 모의값을 더하면", "Does adding the remaining change help?")}</h3>
<p>{p(f"12주 검사값에 12주부터 24주까지의 모의 변화량을 더했다. A군에서 12주 값만 유지할 때와의 MAE 차이는 {sig(update['delta'], 4)}%p였다. 95% 부트스트랩 구간 {interval(update, 4)}이 0을 포함했다. B군의 모의 변화는 0이라 두 값은 같다.", f"We added the simulated change from week 12 to week 24 to the week 12 observation. The MAE difference from carry-forward in A was {sig(update['delta'], 4)} pp. The 95% bootstrap interval {interval(update, 4)} includes zero. Both rules coincide in B because we assumed zero change.")}</p>
<h3>{p("회귀를 어떻게 학습했나", "How the regression was fitted")}</h3>
<p class="tight">{p("나이, BMI, eGFR, FPG와 진단 후 기간을 각각 10, 5, 25, 40, 5로 나눴다. 초기 HbA1c, 기록상 성별, 비구아니드계, 설포닐우레아계, DPP-4 억제제와 인슐린 사용을 더했다. 흡연은 모의에만 썼다. 릿지 회귀는 잔차제곱합에 기울기 제곱합의 12배를 더해 최소화했다. 절편은 벌점에서 뺐다. 모의 변화를 더한 모형은 그 값을 고정하고 남은 오차를 학습했다.", "We divided age, BMI, eGFR, FPG and diabetes duration by 10, 5, 25, 40 and 5 respectively. We added initial HbA1c, recorded sex and biguanide, sulfonylurea, DPP-4 inhibitor and insulin use. Only the simulation used smoking. Ridge minimized squared error summed over people plus 12 times the sum of squared slopes. We exempted the intercept. The offset model held the simulated change fixed and learned the residual.")}</p>
<h3>{p("배정 효과의 모양을 비교하는 별도 점수", "A separate loss for the pattern of arm effects")}</h3>
<div class="eq">L = mean [Y − m(X) − (A − ½) τ(X)]²</div>
<p class="tight">{p(f"Y는 24주 HbA1c, m은 배정군을 뺀 교차검증 회귀, A는 추가군 지표다. 변화량 τ를 0, 공통, 개인별로 둘 때 각각 {n(effects['zero'], 3)}, {n(effects['common'], 3)}, {n(effects['individual'], 3)}%p²였다. 계획 배정 확률 ½을 사용했다. 군별 탈락률이 달라 0의 낮은 점수로 약효가 없다고 결론 내릴 수 없다.", f"Y is week 24 HbA1c, m the cross-validated fit without assignment, and A the add-on indicator. Losses were {n(effects['zero'], 3)}, {n(effects['common'], 3)} and {n(effects['individual'], 3)} pp² for zero, common and individual shifts τ. We used the planned allocation probability of ½. Differential attrition precludes inferring no benefit from the smaller loss at zero.")}</p>
</section>"""


def audit(b, s):
    sets = profile_sets(s)

    def exclusions(key, label):
        sample = sets[key]
        obs = sample["followup"]["a1c"]
        return label, [
            f"{obs['active']['n']} / {obs['usual']['n']}",
            *(n(obs[k]["models"]["last"]["mae"], 3) for k in ARMS),
            sig(sample["contrast"]["contrast"]),
        ]

    rows = [exclusions("all", p("제외 없음", "None"))] + [
        exclusions(k, label) for k, label in PANELS.items()
    ]
    a = sets["all_18"]
    case = a["followup"]["a1c"]["active"]

    def targets(week, k, label):
        def pair(out):
            hit, total = out[week][k]
            return f"{hit} / {total} ({pct(hit / total)})"

        return f"{week} · {label}", [pair(rates.BEFORE), pair(rates.AFTER)]

    return f"""
{part(6, "audit", "사후 점검", "Post hoc audit", "검사 기록이 반복되면 오차가 작아 보인다", "Repeated entries can make forecasts look better")}
<p>{p(f"선별 전 24주 검사가 있는 {s['audit']['completed']}명 중 {s['post_hoc']['same_18_all']}명, 선별 후 {sum(both(visit(s)['cells'], 'n'))}명 중 {a['excluded']}명에서 12주와 24주의 검사 18개가 모두 일치했다. 혈구 수와 지질 검사도 들어 있다. 두 시점에 실제로 독립 채혈을 했는지 공개 자료로 판단할 수 없다.", f"Of {s['audit']['completed']} participants measured at 24 weeks before screening, {s['post_hoc']['same_18_all']} had identical entries for 18 lab values at weeks 12 and 24, including blood count and lipid measures. After screening, {a['excluded']} of {sum(both(visit(s)['cells'], 'n'))} did. The public workbook cannot establish whether the samples were collected independently.")}</p>
{table(p("12주 값 유지 MAE와 두 군의 24주 변화 차이 · %p", "Carry-forward MAE and contrast in observed changes at 24 weeks · pp"), [p("제외 조건", "Excluded if equal"), "A / B", "A MAE", "B MAE", "A−B"], rows)}
<p class="hint">{p(f"두 혈당 지표는 HbA1c와 FPG다. 18개 일치를 제외해도 A군의 12주 값 유지 오차는 초기 모의 오차 {n(case['models']['original']['mae'], 3)}%p보다 작았다. 개인별 변화와 공통 변화의 MAE 차이는 {sig(a['active_gap']['delta'], 4)}%p {interval(a['active_gap'], 4)}였다.", f"The two glycemic measures are HbA1c and FPG. Removing all-18 matches left MAE for carry-forward in A below the baseline simulation’s {n(case['models']['original']['mae'], 3)} pp. The individual minus common MAE was {sig(a['active_gap']['delta'], 4)} pp {interval(a['active_gap'], 4)}.")}</p>
<p class="caution">{p("반복을 제외하면 군 간 차이의 방향이 바뀐다. 결과를 보고 기록을 제외하는 과정 자체가 편향을 만들 수 있다. 이 점검으로 주 분석을 대체하지 않았다.", "The arm contrast changes sign after these exclusions. Selecting people according to observed outcomes can itself introduce bias. We retained the original primary comparison.")}</p>
<h3>{p("다른 분모로 같은 질문을 하면", "Why the target rate depends on the denominator")}</h3>
{table(p("HbA1c <7% 인원 / 해당 측정 인원", "HbA1c <7% among participants measured at each visit"), [p("주 · 군", "Week · arm"), p("선별 전", "Before screen"), p("범위 내", "In range")], [targets(week, k, label) for week in (12, 24) for k, label in zip(ARMS, ("A", "B"), strict=True)])}
<p class="tight">{p("선별 전 네 비율은 논문에 제시된 네 수치를 반올림 오차 내에서 재현했다. 원문의 나열 순서는 모호해 공개 파일의 시점과 군을 기준으로 읽었다. 선별과 추적 탈락으로 분모가 달라진다.", "Before screening, the four rates reproduce the four published numbers after rounding. Their order in the prose is ambiguous. We used the visit and arm fields in the workbook. Both screening and follow-up affect denominators.")}</p>
</section>"""


def sources(b, s):
    def commit(key):
        return f'<a class="code" href="{BASE}/commit/{key}">{key[:8]}</a>'

    return f"""
{part(7, "sources", "해석과 출처", "Interpretation and sources", "다른 사람에게 적용하기 전에", "Before applying the results to a new population")}
<p>{p("한 사람에게서 약물을 추가했을 때와 추가하지 않았을 때의 결과를 동시에 볼 수는 없다. 예측된 수치가 다르다고 해서 실제로 어떤 개인이 약물로 더 이득을 보는지 알게 되는 것은 아니다. 성별과 나이로 나눈 결과도 불확실했다. 출신이나 인종에 따른 약물 효과는 추정하지 않았다.", "We cannot observe the same person both with and without the add-on. Different predicted levels cannot establish who benefits more from treatment. The age and sex comparisons were also uncertain. We estimated no effects of origin, race or ethnicity.")}</p>
<p>{p("이 시험은 라마단과 코로나19 유행 중에 진행됐다. 관찰된 변화에는 약물 조정과 선별, 추적 탈락, 검사 기록 방식이 영향을 줄 수 있다. 다음 검증은 다른 기관과 시기의 환자에게 같은 계수를 적용해, 독립 채혈 날짜와 병용약, 실제 투여량과 중단 기록을 확인해야 한다.", "The trial spanned Ramadan and the COVID-19 disruption. Treatment changes, selection, attrition and record keeping can all influence observed differences. A future test should use the same coefficients in a different setting and period, with verified collection dates, separate samples, concurrent drugs, actual exposure and discontinuations.")}</p>
<h3>{p("무엇을 미리 정했나", "What we fixed before scoring")}</h3>
<p>{p("공개된 연구 요약을 본 뒤, 개인별 추적값과 결측을 살펴보기 전에 평가 계획과 초기 예측을 저장했다.", "We knew published summaries. We saved the plan and initial forecasts before examining individual follow-up or missingness.")} {commit(INITIAL)} → {commit(SCORED)}. {p("후향 분석이며 전향 등록과 독립 눈가림은 없었다. 반복 검사와 도달률의 분모는 결과 확인 후 점검했다.", "This retrospective comparison lacked prospective registration and independent blinding. We checked repeated lab panels and target denominators after scoring.")}</p>
<p class="tight">{p("공개 데모는 합성 인물에 전체 149명 또는 민감도 분석 116명으로 다시 학습한 모형을 적용한다. 표시한 오차는 검증 때 계산한 값이다. 시간에 따른 혈장 농도는 이 자료에서 측정하거나 검증하지 않았다.", "The demo applies models refitted on all 149 or the 116-person subset to synthetic profiles. Errors come from evaluation. The time course of plasma concentration was neither measured nor validated here.")}</p>
<p class="hint">{p("자료 점검은 파일의 SHA-256 지문, 셀 종류와 검사 단위를 확인하는 데서 시작한다. 원자료 없이도 고정된 집계표에서 본문과 그림을 다시 생성할 수 있다. 회귀 검증 시 평가 대상자의 두 시점 자료를 모두 학습에서 제외했다.", "We checked the source SHA-256 digest, cell types and assay units. Tables and figures can be regenerated from the frozen summaries without participant records. During regression evaluation both visits of a held-out participant were excluded from fitting.")}</p>
<h3>{p("근거와 재현", "Evidence and reproducibility")}</h3>
<ol class="refs">
<li><a href="https://doi.org/10.1186/s12902-022-01213-1">Aamir et al. BMC Endocr Disord. 2022</a> · <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC9703399/">SAFE-PAK</a> · Tables 1, 3 · Fig. 3</li>
<li><a href="https://doi.org/{b["doi"]}">Aziz Ul Hasan Aamir, Mendeley Data v1 (2022)</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · {p("선별 후 재분석 및 모형 학습", "Subset, reanalysis and model fitting")}</li>
<li><a href="https://pubmed.ncbi.nlm.nih.gov/27312794/">Baron et al. 2016</a> · {p("노출과 반응", "Exposure and response")} · <a href="https://doi.org/10.1093/biomet/asaa076">Nie &amp; Wager</a> · {p("잔차 손실", "Residualized loss")}</li>
<li>{old.doc("SAFEPAK_PLAN", p("평가 계획", "Plan"))} · {old.doc("SAFEPAK", p("결과와 재현", "Results and replay"))} · <a href="{ROOT}cohort_safepak_lock.json">{p("예측", "Forecasts")}</a> · <a href="{ROOT}cohort_safepak_score.json">{p("기록된 오차", "Scores")}</a> · <a href="{ROOT}cohort_followup_paper.py">{p("생성 코드", "Report code")}</a></li>
<li><a href="./virtual-trials.html">{p("시험 평균 대조", "Trial means")}</a> · <a href="./trial-response.html">{p("도달률 대조", "Response rates")}</a> · <a href="{SITE}/trial/followup">{p("합성 인물로 실험하기", "Try a synthetic participant")}</a></li>
</ol>
</section>"""


def render():
    b, s = read()
    contents = "".join(
        f(b, s)
        for f in (
            lead,
            population,
            primary,
            changes,
            interactions,
            learning,
            audit,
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
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/trial/followup">Human World Model · 3D ↗</a></footer>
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
        raise ValueError("Stale SAFE-PAK report")
    print(PAGE.name, len(page.encode()))
