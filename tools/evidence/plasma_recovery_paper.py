"""Build the linked, bilingual plasma and urinary validation report."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

if __package__:
    from . import activity_change_paper as a
else:
    import activity_change_paper as a

p, n, table, section, links = a.p, a.n, a.table, a.section, a.linkset
SITE, BASE = a.SITE, a.BASE
HERE = Path(__file__).parent
PAGE = a.PAGE.with_name("plasma-recovery.html")
ROOT = BASE + "/blob/main/tools/evidence/"
REF = "/exposure/reference"
SAM = "/exposure/sampling"
REG = "/exposure/recovery"
AA = "primary_primary"
STUDIES = {"NCT00558571": "1245.4", "NCT00885118": "1245.15", "NCT01924767": "1245.2"}
PAPERS = {
    "Chen": 32498113,
    "Jiang": 37521035,
    "Seman": 27121669,
    "Zhao": 26101175,
    "Macha I": 23859534,
    "Macha II": 23859488,
    "Sarashina": 25199997,
    "Heise · 4 wk": 23356556,
    "Kanada": 24843716,
    "Heise · MAD": 23838841,
    "Kim YK": 33953542,
    "Kim H": 37034122,
    "Kim D": 37282359,
}
DIGEST = {
    "reference_fit": "f6941d7097fc67316779eef9fac8df0594a47b0eb9fa83400842f21d48da8579",
    "reference_score": "24030a50d5b51c333b768b4f5ac3abc0a9091039dcde0b4865ed7051f3bb9c04",
    "reference_late_fit": "183be5af9577a629c3405e27aff5ee99658053755ed555d5f2636e4b856f0c13",
    "reference_late_score": "6fd545805d49e962d79f51b41d58b124c9527e3ee4e9533cf80df728eaad3308",
    "anchor_score": "015d3e1ce707a3ea44722cbd039e4489a59a8d271477258af8cc7ef4f689616f",
    "exchange": "c45a30ffa2eb5adac358055d4f70c7d0c4b78f157ad01123c66644d6c1761e50",
    "urinary_trial_score": "797c772075107a48188c66ce3f302a01aeddfe3aff2d748b0a1d3559c7d5ccba",
    "horizon_score": "c4eee641737bbbfc283c64855f856968f08fc05891678b41dcec4f39a7f0220b",
}


def read():
    items = {}
    for key, digest in DIGEST.items():
        raw = (HERE / f"exposure_{key}.json").read_bytes()
        if sha256(raw).hexdigest() != digest:
            raise ValueError(f"Review the report against changed inputs in {key}")
        items[key] = json.loads(raw)
    for tag in ("reference", "reference_late"):
        if items[tag + "_score"]["sha256"] != DIGEST[tag + "_fit"]:
            raise ValueError("Inconsistent forecast and scoring versions")
    return items


STYLE = """
main{max-width:980px;margin:auto}
header{padding-top:33px}
.byline,.hint,.refs{color:#415f66;font-size:.91rem}
.summary>div:first-child{background:#163843;color:#fff;border-color:#163843}
.summary>div:first-child b,.summary>div:first-child small{color:#effbf8}
.summary>div:last-child{background:#f7eade;border-color:var(--orange)}
.summary>div:last-child b{color:var(--orange)}
.part{padding:26px 0}
.eq{padding:.78em 1em;background:#e6eeea;font:normal 1.27rem/1.35 Georgia,serif;text-align:center;letter-spacing:.035em}
.caution{border-left:3px solid var(--orange);padding:11px 16px;background:#f7ebdf}
.note{font-size:.9rem;color:var(--dim)}
.pl,.chart{padding:16px 22px;margin-block:16px}
.pl figcaption,.chart figcaption,.guide{display:block}
.pl small,.guide{color:var(--dim)}
.dat{display:grid;grid-template-columns:7.8em minmax(50px,1fr) 4.8em;gap:4px 14px;align-items:center;margin:12px 0}
.dat b{text-align:right;font-size:.93em}
.dat i{display:block;position:relative;height:10px;background:#dfe8e7;border-radius:1px}
.dat i:before{content:"";position:absolute;inset:0 auto 0 0;width:var(--n);background:var(--c);border-radius:2px}
.dat strong{padding-top:6px;font-size:.92em}
.dat .pair{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between}
.dat .pair b{font-weight:600;color:#153641;font-size:.92em}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 22px}
.chart svg{display:block;width:100%;height:auto}
.chart text{font-family:Arial,sans-serif;font-size:15px;font-variant-numeric:tabular-nums;fill:#37525b}
.chart .paneltitle{font-weight:700;font-size:17px;fill:#1c3840}
figcaption span{font-weight:600}
.k{display:flex;flex-wrap:wrap;gap:3px 20px;align-items:center;font-size:.92em;padding:6px 0}
.k strong{display:inline-block}
.deep{color:var(--teal)}.alt{color:var(--orange)}
.refs{line-height:1.55}
.refs li{padding:4px 0}
th:first-child{white-space:normal}
#sources a{overflow-wrap:anywhere}
@media(max-width:735px){
 .grid{grid-template-columns:minmax(0,1fr);gap:12px}
 .pl,.chart{padding:13px}
 .dat{gap:5px 8px}
 .summary div{grid-template-columns:108px 1fr}
 .part{padding-block:20px}
}
@media(max-width:450px){
 .pl,.chart{padding:10px}
 .dat{font-size:.88em;grid-template-columns:6.8em minmax(50px,1fr) 4.2em}
 .part h2{font-size:1.32rem}
 .byline,.hint,.refs{font-size:.84em}
 .eq{font-size:1.03rem}
 .k{font-size:.8rem;gap:5px 10px}
 td,th{overflow-wrap:anywhere}
}
@media print{
 :root{font-size:10.83pt;line-height:1.48}
 h1{font-size:2.57rem}
 .part{padding:12px 0 0}
 h3{margin-top:13px}
 header{padding-top:6px}
 header p{font-size:1.08em}
 .byline,.hint,.refs{font-size:.92em}
 .linkset{display:none}
 .pl,.chart{padding:11px 16px;margin-block:14px}
 .grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 14px}
 .dat{gap:3px 8px}
 .refs li{padding:3px 0}
 .eq{padding:.52em}
 th,td{padding:6px 4px}
 table{font-size:9.8pt}
 @page{margin:15.5mm 15mm 18mm;
  @bottom-left{content:"HUMAN WORLD MODEL   /   72    ·    RESEARCH DRAFT";font:8.3pt Arial;color:#335d62}
  @bottom-right{content:counter(page) "  /  " counter(pages);font:8.4pt Arial;color:#335d62}}
 .summary small{font-size:.91em}
}
"""


def masses(fit):
    out = {}
    for key, study in fit["cases"].items():
        assert study["hours"][-1] == 24
        runs = study["models"]["test"]["starts"]

        def take(field, runs=runs):
            return [runs[s][field][-1] for s in ("primary", "alternative")]

        slow, loss = take("deep_mg"), take("parent_urine_mg")
        out[key] = {
            "slow": slow,
            "loss": loss,
            "plasma": take("plasma"),
            "ratio": max(slow) / min(slow),
            "gap": 100 * (max(loss) / min(loss) - 1),
        }
    return out


def pool_figure(values):
    columns = []
    for k, d in values.items():
        bits = []
        for field, title in [
            ("slow", p("느린 조직", "Slow pool")),
            ("loss", p("소변 원약", "Urinary parent")),
        ]:
            vals = d[field]
            bits.append(
                f'<div class="pair"><strong>{title}</strong><b>{n(d["ratio"], 2) + "×" if field == "slow" else n(d["gap"], 2) + "%"}</b></div>'
            )
            for label, v, color in zip(
                "AB", vals, ("var(--teal)", "var(--orange)"), strict=True
            ):
                bits.append(
                    f'<span>{k.title()} · {label}</span><i aria-hidden="true" style="--n:{100 * v / max(vals):.4f}%;--c:{color}"></i><b>{n(v, 3)}</b>'
                )
        columns.append('<div class="dat">' + "".join(bits) + "</div>")
    return f"""<figure class="pl"><figcaption>{p("그림 1 · 24시간의 추정 질량 (mg)", "Figure 1 · Estimated mass at 24 h (mg)")}</figcaption>
    <div class="grid">{"".join(columns)}</div>
    <small class="guide">{p("한 쌍에서 긴 막대가 100%다. 오른쪽은 두 저장량의 배수와 소변 원약의 상대 차이다. 둘 다 큰 값을 작은 값으로 나눈 뒤, 상대 차이에는 1을 빼고 100을 곱했다.", "Each pair is scaled to its larger value. The annotations compare the larger to the smaller as a ratio for stored mass and a relative difference for urinary parent.")}</small></figure>"""


def introduction(x):
    f = x["reference_fit"]
    v = masses(f)
    u = x["urinary_trial_score"]["overall"]["scores"]
    cards = [
        (
            n(v["chen"]["ratio"]) + "×",
            p(
                "Chen의 두 모형이 추정한 느린 조직 저장량의 비",
                "Ratio of predicted slow masses in Chen",
            ),
        ),
        (
            n(v["jiang"]["ratio"]) + "×",
            p(
                "Jiang에서 같은 방식으로 얻은 저장량의 비",
                "Corresponding ratio in Jiang",
            ),
        ),
        (
            n(u["auc_calibrated"]["mae"], 3),
            p(
                "보정 후 등록시험 회수율 평균절대오차 (%p)",
                "Mean absolute recovery error after adjustment (pp)",
            ),
        ),
    ]
    return f"""
  <header><div class="kicker">HUMAN WORLD MODEL &nbsp; / &nbsp; {
        p("연구 초안 72", "RESEARCH DRAFT 72")
    }</div>
  <h1>{
        p(
            "혈장 농도로 몸에 남은 양을 알 수 있을까?",
            "Can plasma tell us where a drug remains?",
        )
    }</h1>
  <p>{
        p(
            "엠파글리플로진을 복용한 뒤 1시간과 2시간의 평균 혈장 농도로 두 개의 분포 경로를 구했다. 24시간 소변으로 빠져나간 원약량의 추정치는 두 경로가 0.5% 이내로 비슷했다. 그런데 천천히 교환되는 조직에 남은 양은 9배 이상 달랐다.",
            "We used mean plasma concentrations at 1 and 2 hours after oral empagliflozin to construct two distribution paths. At 24 hours their estimates of unchanged drug in urine differed by less than 0.5%. Their estimates of drug in a slow tissue pool differed more than ninefold.",
        )
    }</p>
  <div class="summary">{
        "".join(f"<div><b>{a}</b><small>{b}</small></div>" for a, b in cards)
    }</div>
  <div class="byline">{
        p(
            "집단 평균의 후향적 분석 · AI 보조 연구 초안 · 미투고, 동료 심사 전. 개인의 복약·임상 판단에 쓸 수 없다.",
            "Retrospective group-level analysis · AI-assisted draft · Unsubmitted and unreviewed. Unsuitable for individual treatment decisions.",
        )
    }</div>
  {
        links(
            [
                (REF, "두 경로를 3D로 비교", "Inspect the two paths"),
                (SAM, "채혈 시점 비교", "Compare sampling times"),
                (REG, "소변 회수율 재현", "Replay recovery"),
            ]
        )
    }</header>
  {pool_figure(v)}
  <h3>{p("검증할 수 있는 양", "What can we test?")}</h3>
  <p>{
        p(
            "건강한 성인을 대상으로 한 공복 교차시험 두 건에서 제형별 평균 농도를 읽었다. Chen의 10 mg 자료와 Jiang의 25 mg 자료에 각각 31개 상태의 질량 보존 모형을 적용했다. A와 B는 같은 초기 자료와 목적함수에 서로 다른 시작점을 준 결과다. 느린 저장 구획은 여러 조직을 묶은 모형상의 공간이다.",
            "We reconstructed mean formulation profiles in two fasting crossover trials of healthy adults, Chen at 10 mg and Jiang at 25 mg. A and B use the same early samples and objective in a 31-state mass balance, with different numerical starts. The slow pool is a lumped compartment.",
        )
    }</p>
  <p class="caution">{
        p(
            "두 시험에는 조직과 소변의 실제 양이 없다. 두 경로의 차이는 불확실성을 보여 주는 사례다. 오차 범위를 추정하려면 별도 관측이 필요하다. 다른 등록시험 세 건에서 소변 회수율을 직접 검증하자 학습한 보정은 오히려 오차를 키웠다.",
            "Both trials lack tissue and urine measurements. The gap illustrates sensitivity. True amounts may lie outside both estimates. A separate check against urinary measurements in three registered studies found greater error after a learned adjustment.",
        )
    }</p>
"""


def correction(x):
    r = x["reference_score"]
    d = r["starts"][AA]
    k = d["pooled"]["all"]
    names = {
        "fixed": p("A 그대로", "Path A"),
        "learned": p("학습", "Learned"),
        "half": p("절반", "Half"),
        "full": p("전부", "Full"),
        "copy": p("대조약 복사", "Copy R"),
        "scaled": p("초기 비율", "Scale R"),
        "empirical": p("경험 모형", "Empirical"),
    }
    head = [
        p("추정법", "Estimator"),
        "MAE",
        p("편향", "Bias"),
        p("정규화 %", "Norm. %"),
        p("배수", "Factor"),
    ]
    body = [
        [
            label,
            n(k[z]["mae"], 3),
            n(k[z]["bias"], 3, True),
            n(100 * k[z]["normalized"], 3),
            n(k[z]["factor"], 4),
        ]
        for z, label in names.items()
    ]
    trials = [
        [
            key.title(),
            str(case["n"]),
            *[
                n(case["all"][m]["mae"], 3)
                for m in ("fixed", "learned", "half", "scaled")
            ],
        ]
        for key, case in d["cases"].items()
    ]
    tests = r["reading"]
    return f"""
  {
        section(
            "formulation",
            1,
            p("제형 비교", "FORMULATIONS"),
            p(
                "같은 시각의 대조약 농도를 알 때",
                "Using a matched reference measurement",
            ),
        )
    }
  <p>{
        p(
            "다른 세 병용 연구에서 5일째 혈장 농도의 로그 오차를 구했다. 단독군 오차로 병용군 오차를 설명하는 회귀계수 w를 연구별 동일 가중치로 학습했다. 제형 비교에서는 시험약과 대조약의 물리 모형 f, g에 같은 시각 대조약 관측값 R을 더했다.",
            "We estimated w by regressing day-five combination log residuals on single-drug log residuals in three other studies with equal study weights. We then applied it to test and reference fits f and g with the matched measured reference R.",
        )
    }</p>
  <div class="eq">Ĉ(t) = f(t) [R(t) / g(t)]<sup>w</sup> &nbsp; · &nbsp; w = {
        n(r["weight"], 4)
    }</div>
  <p class="note">{
        p(
            "R이 있어야 해당 시점의 시험약 농도를 추정할 수 있다. 보정은 혈장 추정점에만 적용한다. 절반과 전부 보정의 w는 각각 0.5와 1이다. 물리 모형은 두 제형에서 모두 A로 고정했다. 초기 비율법은 1·2시간 시험약 대 대조약 농도비의 기하평균을 R에 곱한다.",
            "This estimate needs R at the same time and changes only a plasma point. Both physical fits use A. Half and full set w to 0.5 and 1. Scaling multiplies R by the geometric mean of the test-to-reference ratios at 1 and 2 h.",
        )
    }</p>
  {
        table(
            p(
                "표 1 · 2시간 초과부터 24시간까지 시험약 평균 17개",
                "Table 1 · Seventeen test means after 2 h through 24 h",
            ),
            head,
            body,
        )
    }
  <p class="hint">{
        p(
            "시점별로 평균한 뒤 두 연구를 같은 비중으로 합쳤다. 평균절대오차(MAE)와 편향(예측 − 관측)의 단위는 ng/mL다. 정규화는 각 연구의 24시간 이내 최고 평균 농도로 나눈다. 배수는 절대 로그비 평균의 지수이며 최선은 1이다.",
            "Average over times, then equally over studies. MAE and bias (predicted minus observed) are in ng/mL. Normalization uses each study’s peak mean through 24 h. The factor is exp(mean absolute log ratio), best at one.",
        )
    }</p>
  {
        table(
            p(
                "표 2 · 연구별 평균절대오차 (ng/mL)",
                "Table 2 · Mean absolute error by study (ng/mL)",
            ),
            [
                p("연구", "Study"),
                p("시점 수", "Times"),
                "A",
                names["learned"],
                names["half"],
                names["scaled"],
            ],
            trials,
        )
    }
  <h3>{p("평균이 감추는 차이", "The pooled result hides a reversal")}</h3>
  <p>{
        p(
            "학습 보정은 A와 복사보다 정규화 오차와 로그 오차가 작았다. 하지만 절반 보정이 두 지표 모두 더 좋았다. 학습 보정은 Chen에서 A보다 9개 시점 모두 개선됐고 Jiang에서는 8개 중 3개만 개선됐다. Jiang의 6시간 오차는 +3.02에서 +8.88 ng/mL로 커졌다.",
            "The learned rule beat A and direct copying on normalized and log errors. A fixed half correction did better on both. Relative to A, learning improved all nine Chen readings and only three of eight Jiang readings. Jiang’s error at 6 h rose from +3.02 to +8.88 ng/mL.",
        )
    }</p>
  <p class="hint">{
        p(
            f"두 시험의 제형별 후기 판독값 전체를 각각 −3%, 0%, +3% 옮긴 81가지 경우에 두 기준 모형을 두 지표로 모두 이긴 횟수는 학습 {tests['learned']['pass']}회, 절반 {tests['half']['pass']}회였다. 이 수는 판독 가정에 대한 민감도를 보여 준다.",
            f"Shifting each study arm’s later readings together by −3%, 0% or +3% gave 81 settings. All four comparisons passed in {tests['learned']['pass']} for the learned rule and {tests['half']['pass']} for half. These counts measure sensitivity to reading assumptions.",
        )
    }</p>
  </section>"""


def late_chart(x, key):
    f = x["reference_fit"]["cases"][key]
    g = x["reference_late_fit"]["cases"][key]
    mean = [
        x["reference_score"]["observed"][key][-1][1],
        *x["reference_late_score"]["cases"][key]["observed"],
    ]
    clock = [24, *g["hours"]]

    def path(variant):
        def plasma(obj):
            return obj["models"]["test"]["starts"][variant]["plasma"]

        return [plasma(f)[-1], *plasma(g)]

    top = 12 if key == "chen" else 36

    def scale(h, c):
        return 36 + 280 * (h - 24) / (clock[-1] - 24), 190 - 144 * c / top

    out = [
        f'<svg viewBox="0 0 345 226" aria-hidden="true"><text x="36" y="22" class="paneltitle">{key.title()} · {f["mg"]} mg</text>'
    ]
    for i in range(4):
        val = top * i / 3
        _, y = scale(24, val)
        out.append(
            f'<path d="M36 {y}h281" stroke="#c1d2d2"/><text x="25" y="{y + 5}" text-anchor="end">{int(val)}</text>'
        )
    for time in clock:
        at, _ = scale(time, 0)
        out.append(
            f'<text x="{at:.1f}" y="215" text-anchor="middle">{int(time)}h</text>'
        )
    for name, color in [
        ("alternative", "var(--orange)"),
        ("primary", "var(--teal)"),
        ("data", "#132b38"),
    ]:
        series = mean if name == "data" else path(name)
        pts = []
        for h, c in zip(clock, series, strict=True):
            at, y = scale(h, c)
            assert 45 <= y <= 190
            pts.append(f"{at:.2f},{y:.2f}")
        if name != "data":
            dash = ' stroke-dasharray="7 4"' if name == "alternative" else ""
            out.append(
                f'<polyline points="{" ".join(pts)}"{dash} stroke="{color}" fill="none" stroke-width="2.8" stroke-linejoin="round"/>'
            )
        for pt in pts:
            at, y = pt.split(",")
            if name == "data":
                out.append(
                    f'<circle cx="{at}" cy="{y}" r="4.3" stroke="#fff" stroke-width="1.5" fill="{color}"/>'
                )
            else:
                out.append(
                    f'<circle cx="{at}" cy="{y}" r="2.9" stroke="{color}" stroke-width="1.3" fill="white"/>'
                )
    return "".join(out) + "</svg>"


def late(x):
    u = x["reference_late_score"]
    pred = x["reference_late_fit"]["cases"]
    summary = u["pooled"][AA]
    rows = []
    for key, case in u["cases"].items():
        base = pred[key]["models"]["test"]["starts"]
        for j, h in enumerate(case["hours"]):
            obs = case["observed"][j]
            rows.append(
                [
                    key.title() + " · " + str(int(h)),
                    n(obs, 2),
                    n(base["primary"]["plasma"][j]),
                    n(base["alternative"]["plasma"][j]),
                    n(obs + case["residual"]["learned"][j]),
                    n(obs + case["residual"]["ratio24"][j]),
                ]
            )
    data = table(
        p(
            "표 3 · 24시간 이후 시험약 평균 농도 (ng/mL)",
            "Table 3 · Test formulation means after 24 h (ng/mL)",
        ),
        [
            p("연구 · h", "Study · h"),
            p("관측", "Observed"),
            "A",
            "B",
            p("학습", "Learned"),
            p("24 h 비율", "24 h ratio"),
        ],
        rows,
    )
    return f"""
  {
        section(
            "late",
            2,
            p("추가 검증", "LATER SAMPLES"),
            p(
                "24시간에 가까웠던 해가 이후에 빗나갔다",
                "The closer path at 24 h overshot later",
            ),
        )
    }
  <p>{
        p(
            "두 시험 모두 24시간 관측값에는 B가 더 가까웠다. 이후 채혈 5개를 별도로 열어 보자 B는 모두 높고 A는 모두 낮았다. 두 번째 예측은 첫날의 관측값과 원 논문의 그림을 이미 본 상태에서 고정했다. 두 연구 안에서 기간을 늘린 분석이다.",
            "B was closer at 24 h in both studies. At all five later draws B was high and A was low. We fixed these forecasts after seeing the first day and original figures. This extends the horizon within the same studies.",
        )
    }</p>
  <figure class="chart"><figcaption>{
        p(
            "그림 2 · 두 물리 경로와 시험약 관측 평균 (ng/mL)",
            "Figure 2 · Both physical paths and measured test means (ng/mL)",
        )
    }</figcaption>
  <div class="k"><strong>● {
        p("관측", "Measured")
    }</strong><strong class="deep">━━ A</strong><strong class="alt">┄┄ B</strong></div>
  <div class="grid">{late_chart(x, "chen")}{late_chart(x, "jiang")}</div>
  <small class="guide">{
        p(
            "세로축 범위는 연구마다 다르다. 선은 모형에서 같은 채혈 시각의 값만 골라 연결했다. 24시간은 두 구간의 경계다.",
            "Scales differ by study. Segments connect model values at sampling times only. The new scoring window starts after 24 h.",
        )
    }</small></figure>
  {data}
  <p>{
        p(
            f"학습 보정의 MAE는 {n(summary['learned']['mae'], 3)} ng/mL로 대조약 복사의 {n(summary['copy']['mae'], 3)}보다 조금 작았다. 그러나 배수 오차는 학습 보정이 더 컸다. 대조약 관측값을 쓰지 않는 경험 모형은 MAE {n(summary['empirical']['mae'], 3)}로 두 방법보다 작았다.",
            f"The learned adjustment had MAE {n(summary['learned']['mae'], 3)} ng/mL against {n(summary['copy']['mae'], 3)} for copying the reference, with a worse error factor. An empirical predictor using no reference gave lower MAE at {n(summary['empirical']['mae'], 3)}.",
        )
    }</p>
  <p class="caution">{
        p(
            f"대조약에 24시간 시험약 대 대조약 농도비를 곱하면 MAE는 {n(summary['ratio24']['mae'], 3)} ng/mL였다. 이 방법에는 시험약을 24시간에 한 번 더 측정한 정보가 들어간다.",
            f"Multiplying the reference by the 24 h test-to-reference ratio reached MAE {n(summary['ratio24']['mae'], 3)} ng/mL. This comparison uses an additional test measurement at 24 h.",
        )
    }</p>
  <p class="hint">{
        p(
            "Chen의 72시간 평균은 두 제형 모두 0.99 ng/mL다. 이 점 하나를 빼면 학습 보정이 복사를 두 지표에서 이긴다. Chen의 정량 하한은 확인하지 못했으므로 원 분석에는 해당 값을 유지했다.",
            "At 72 h the two Chen means both read 0.99 ng/mL. Removing this one point gives learning an advantage over copying on both metrics. We could not confirm Chen’s quantification limit and retained the point.",
        )
    }</p>
  {
        links([(REF + "/jiang", "Jiang의 채혈 시점 이동", "Inspect Jiang in 3D")])
    }</section>"""


def sampling(x):
    a0 = x["anchor_score"]
    e = x["exchange"]
    v = e["groups"]["control"]["scores"]
    s = a0["control"]["summary"]
    item = a0["cases"]["seman25"]
    j = item["times"].index(6)
    zr = e["paths"]["zhao25"]["F"]["urine"]
    za = a0["cases"]["zhao25"]["observed"]
    lab = {
        "two": "1, 2 h",
        "four": "1, 2, 4 h",
        "D": "D · 1, 2, 6 h",
        "scale": p("6 h 비례", "6 h scale"),
        "empirical": p("경험 모형", "Empirical"),
        "E": p("E · 4계수", "E · 4 factors"),
        "F": p("F · 5계수", "F · 5 factors"),
    }
    out = []
    for k, label in lab.items():
        g = v if k in v["day"] else s
        y, z = g["day"][k], g["late"][k]
        out.append(
            [
                label,
                n(y["mae"], 3),
                n(100 * y["normalized"], 3),
                n(z["mae"], 3),
                n(z["factor"], 3),
            ]
        )
    data = table(
        p(
            "표 4 · 첫날 38개 평균과 이후 22개 평균의 오차",
            "Table 4 · Errors on 38 first-day and 22 later means",
        ),
        [
            p("입력·모형", "Inputs or fit"),
            p("첫날 MAE", "Day MAE"),
            p("첫날 %", "Day %"),
            p("후기 MAE", "Late MAE"),
            p("후기 배수", "Late factor"),
        ],
        out,
    )
    day_gap = 100 * (v["day"]["F"]["normalized"] - v["day"]["D"]["normalized"])
    entry = item["plasma"]["C"][j]
    measured = item["measured_plasma"][j]

    return f"""
  {
        section(
            "sampling",
            3,
            p("사후 분석", "RETROSPECTIVE ANALYSIS"),
            p("세 번째 관측이 줄이는 오차", "What a third draw resolves"),
        )
    }
  <p>{
        p(
            f"이미 결과를 아는 다섯 연구에서 여덟 집단을 다시 분석했다. Seman의 25 mg 집단에서 1·2시간을 이용한 기존 장기 모형 C의 6시간 예측은 {n(entry)} ng/mL, 관측은 {n(measured)}였다. 6시간을 새로 쓰는 방법과 공정하게 비교하기 위해 이 시점은 모든 방법의 평가에서 뺐다.",
            f"We revisited eight groups from five known studies. For the Seman 25 mg group the earlier long-horizon model C, using 1 and 2 h, predicted {n(entry)} ng/mL at 6 h against {n(measured)} measured. We excluded hour 6 from every score so that it could serve as an input.",
        )
    }</p>
  {data}
  <p class="hint">{
        p(
            "첫날은 6시간 초과부터 24시간까지, 후기는 24시간 초과부터 72시간까지다. 각 집단의 시점을 먼저 평균하고 논문 안의 집단을 평균한 뒤 다섯 연구를 동일 가중했다. MAE 단위는 ng/mL, 첫날 %는 해당 집단의 첫날 최고 평균 농도에 대한 MAE다.",
            "Day spans (6, 24] h and late spans (24, 72] h. Average over draws within groups, groups within publications, then equally over five studies. MAE is in ng/mL. Day % divides MAE by each group’s first-day peak mean.",
        )
    }</p>
  <h3>{p("분포 경로에 넣을 수 있는 정보", "Fitting a distribution path")}</h3>
  <p>{
        p(
            "첫 세 줄은 관측 평균에 직접 맞췄다. D는 첫날 오차를 줄였지만 6시간 값 하나로 전체 크기를 조절해도 비슷했다. 경험 모형은 1·2·6시간 자료에 따라 81개 후보의 가중 평균을 낸다. E는 이 예측 궤적에서 흡수 속도, 문맥 진입률, 조직 이동, 저장 용량을 맞춘다. F는 느린 조직과의 양방향 교환 속도도 조절한다.",
            "The first three rows fit the observed means directly. D reduced day error but came close to simply scaling at 6 h. An empirical predictor weights 81 candidates given 1, 2 and 6 h. E fits absorption speed, portal entry, tissue transfer and storage capacity to that forecast. F also varies reversible exchange.",
        )
    }</p>
  <div class="eq">k<sub>in</sub> = g a &nbsp; &nbsp; k<sub>out</sub> = g b / c &nbsp; &nbsp; k<sub>in</sub> / k<sub>out</sub> = a c / b</div>
  <p class="note">{
        p(
            "a와 b는 기본 이동률, c는 용량 배수다. g를 바꿔도 두 구획 사이의 평형 분배비는 같다. 각각의 유출을 원래 구획에서 같은 양만큼 빼 원약과 대사체, 배설물의 합을 보존했다.",
            "Here a and b are base rates and c scales capacity. Changing g preserves the equilibrium ratio. Each transfer removes the same amount from the donor, conserving parent equivalents across the body and excreta.",
        )
    }</p>
  <p class="caution">{
        p(
            f"F는 D보다 후기 MAE를 줄였다. 첫날 정규화 오차의 증가는 {n(day_gap, 5)}%p로 정해 둔 허용 폭 0.10%p를 넘었다. Zhao 25 mg의 소변 원약도 {n(zr)}%로 실제 {n(za)}%보다 많이 예측했다. 기존 기본값을 유지했다.",
            f"F reduced late MAE relative to D. Its normalized day error rose {n(day_gap, 5)} percentage points, exceeding the 0.10 allowance. F also overpredicted urinary parent in Zhao 25 mg at {n(zr)}% against {n(za)}%. We retained the original default.",
        )
    }</p>
  {
        links(
            [
                (SAM, "Seman의 하강 구간", "Replay Seman"),
                (SAM + "/zhao", "Zhao의 배출량", "Check Zhao"),
            ]
        )
    }</section>"""


def recovery(x):
    u = x["urinary_trial_score"]
    src = x["horizon_score"]["overall"]["urine"]
    keys = {
        "constant": p("상수", "Constant"),
        "nominal": p("원 모형", "Original"),
        "calibrated": p("보정", "Adjusted"),
        "auc_nominal": p("AUC + 원 모형", "AUC + original"),
        "auc_calibrated": p("AUC + 보정", "AUC + adjusted"),
    }
    rows = []
    for key, label in keys.items():
        row = [label] + [
            n(u[k]["scores"][key]["mae"], 3) for k in ("first", "steady", "overall")
        ]
        row.append(n(u["overall"]["scores"][key]["bias"], 3, True))
        rows.append(row)
    reg = table(
        p(
            "표 5 · 소변 회수율 오차 (%p)",
            "Table 5 · Recovery error in percentage points",
        ),
        [
            p("모형", "Model"),
            p("첫날 MAE", "First MAE"),
            p("반복 MAE", "Repeat MAE"),
            p("전체 MAE", "All MAE"),
            p("편향", "Bias"),
        ],
        rows,
    )
    rows = []
    for i, (nct, label) in enumerate(STUDIES.items()):
        for j, mg in enumerate(("10", "25")):
            measured = u["observed"][nct][mg]
            pair = [measured[k] for k in ("first", "steady")]
            values = [" / ".join(n(v) for v in pair)]
            for method in ("auc_nominal", "auc_calibrated"):
                estimates = [
                    v + r
                    for v, r in zip(pair, u["residual"][method][i][j], strict=True)
                ]
                values.append(" / ".join(n(v) for v in estimates))
            rows.append([label + " · " + mg, *values])
    detail = table(
        p(
            "표 6 · 한 번 투여한 양 대비 소변 원약 (%) · 첫날 / 반복",
            "Table 6 · Urinary parent as % of one event · first / repeated",
        ),
        [
            p("연구 · mg", "Study · mg"),
            p("등록값", "Registry"),
            p("AUC + 원 모형", "AUC + original"),
            p("AUC + 보정", "AUC + adjusted"),
        ],
        rows,
    )
    alt = u["posthoc"]["amount_check"]["NCT01924767"]["converted"][-1]
    v = u["overall"]["scores"]["auc_nominal"]
    test = u["posthoc"]["replace_available_amounts"]["scores"]

    return f"""
  {
        section(
            "recovery",
            4,
            p("등록시험", "TRIAL REGISTRIES"),
            p(
                "다른 시험에서 보정이 실패했다",
                "The renal adjustment failed to transfer",
            ),
        )
    }
  <p>{
        p(
            f"신장에서 원약이 사라지는 속도를 고정해도 소변 배출과 대사로 나뉘는 비율은 바꿀 수 있다. 어느 쪽도 원약으로 되돌아오지 않는 이 모형에서 혈장 농도만으로는 비율을 정할 수 없다. 다섯 연구에서 매번 평가할 논문을 빼고 보정했을 때 소변 회수율 MAE가 {n(src['C']['mae'], 3)}에서 {n(src['calibrated']['mae'], 3)}%p로 줄었다.",
            f"A fixed rate of renal parent loss allows different shares of direct excretion and conversion. Neither branch regenerates parent in this model, so parent plasma cannot distinguish them. Holding out each publication in five studies reduced recovery MAE from {n(src['C']['mae'], 3)} to {n(src['calibrated']['mae'], 3)} points after adjustment.",
        )
    }</p>
  <p>{
        p(
            "이후 등록시험 세 건에 원 모형 비율 73.68%와 보정 비율 56.23%를 적용했다. 각 시험의 두 용량과 첫날·반복 구간에서 24시간 소변 원약의 기하평균 백분율을 비교했다. AUC를 쓴 방법은 등록된 혈장 농도 시간 적분값에 따라 진입률을 조절했다.",
            "We transferred the original 73.68% and adjusted 56.23% renal shares to three registered trials. We used geometric mean 24 h recovery percentages at two amounts in first and repeated intervals. AUC-based methods rescale entry using the reported plasma exposure.",
        )
    }</p>
  {reg}
  {detail}
  <p class="note">{
        p(
            f"한 시험 안에서 네 번 비교했다. 첫날에서 반복 구간으로의 평균 증가는 관측 {n(v['observed_change'], 3)}%p, 원 모형과 AUC 사용 시 {n(v['predicted_change'], 3)}%p였다. 반복 구간은 24시간 주기 정상상태로 근사했다.",
            f"Each trial contributes four related comparisons. Mean recovery increased by {n(v['observed_change'], 3)} points versus {n(v['predicted_change'], 3)} predicted with original rates and AUC. We approximated repeat sampling by a periodic 24 h steady state.",
        )
    }</p>
  <p class="caution">{
        p(
            f"1245.2의 25 mg 조건에서 소변 원약량을 환산하면 {n(alt[0])}%와 {n(alt[1])}%다. 등록 백분율과 달라 그대로 기록했다. 환산 가능한 여덟 건을 모두 대체해도 AUC를 사용한 MAE는 원 모형 {n(test['auc_nominal']['mae'], 3)}, 보정 {n(test['auc_calibrated']['mae'], 3)}%p로 결론이 같았다.",
            f"In 1245.2 at 25 mg, registered amounts imply {n(alt[0])}% and {n(alt[1])}%. We retained the conflicting registry percentages. Replacing all eight available values by amount conversions gave the same decision, with AUC-based MAE {n(test['auc_nominal']['mae'], 3)} versus {n(test['auc_calibrated']['mae'], 3)} points.",
        )
    }</p>
  {links([(REG + "/1245.2", "불일치 확인", "Examine the discrepancy")])}</section>"""


def provenance(x):
    def cite(id_):
        return f'<a href="{BASE}/commit/{id_}">{id_[:8]}</a>'

    commits = [
        cite(x[k + "_score"]["lock"])
        for k in ("reference", "reference_late", "urinary_trial")
    ]
    programs = [
        ("REFERENCE", "제형", "Formulations"),
        ("REFERENCE_LATE", "후기", "Later draws"),
        ("HORIZON", "기간", "Horizon"),
        ("ANCHOR", "채혈", "Sampling"),
        ("EXCHANGE", "교환", "Exchange"),
        ("URINARY_TRIAL", "회수", "Recovery"),
        ("VALIDATION", "재현", "Replay"),
    ]

    def pmids(keys):
        return " · ".join(
            f'<a href="https://pubmed.ncbi.nlm.nih.gov/{num}/">{key} ({num})</a>'
            for key, num in keys.items()
        )

    reports = " · ".join(
        f'<a href="{ROOT}EXPOSURE_{k}.md">{p(ko, en)}</a>' for k, ko, en in programs
    )
    registry = " · ".join(
        f'<a href="https://clinicaltrials.gov/study/{key}">{key}</a>' for key in STUDIES
    )
    methods = {
        "Yates": 16568353,
        "Aoki": 37853850,
        "Troisi": 43095325,
        "Sayadi": 42363831,
    }
    return f"""
  {
        section(
            "sources",
            5,
            p("범위와 출처", "SCOPE AND SOURCES"),
            p("이 분석에서 알 수 있는 범위", "Limits and reproducibility"),
        )
    }
  <h3>{p("결과를 보기 전에 고정한 것", "What was frozen")}</h3>
  <p>{
        p(
            "두 제형의 1·2시간 값과 24시간까지의 대조약 자료로 24시간까지의 시험약 예측을 먼저 저장했다. 두 번째로 24시간 이후 값을 예측했고 별도로 등록시험의 AUC를 읽은 뒤 소변 회수율을 예측했다. 각 단계의 수치 결과를 열기 전 커밋은 순서대로 다음과 같다.",
            "We used both arms’ 1 and 2 h values and the complete reference through the study window to predict the test means through 24 h. We next extended the forecast beyond 24 h. Separately, we predicted recovery given registry AUC. The commits preceding each numerical outcome read are listed in this order.",
        )
    }
    {" · ".join(commits)}</p>
  <p>{
        p(
            "초기값에 따라 해가 달라져 원래 시작점을 주 분석으로 유지하고 대안을 따로 저장했다. 두 제형에 서로 다른 시작점을 배정하면 보정의 첫날 우위가 사라졌다. 논문 그림, 요약값과 일부 자료를 이전에 접해 눈가림에 한계가 있다. 세 번째 채혈과 교환 계수 분석은 결과를 아는 자료에서 수행했다.",
            "When numerical starts disagreed, we kept the original start as primary and stored alternatives separately. Using different starts across arms removed the day-one advantage under the joint criterion. Prior access to figures, summaries and related data limits blinding. Third-draw and exchange analyses revisited known observations.",
        )
    }</p>
  <h3>{p("다음 검증 조건", "Conditions for a stronger test")}</h3>
  <p>{
        p(
            "첫날과 이후 채혈값, 소변량, 혈장 AUC를 같은 사람과 같은 시간 구간에서 확인해야 한다. 집단 수준의 산술평균과 기하평균은 다르다. 출처가 다른 요약값만으로 조직 농도, 특정 효소의 작용, 신약의 효과나 부작용을 판단할 수 없다.",
            "A stronger design would align early and late sampling, urinary amounts and plasma AUC for the same participants and intervals. Arithmetic and geometric means differ. Aggregate values from different sources cannot establish tissue levels, specific enzyme activity, new-drug efficacy or adverse effects.",
        )
    }</p>
  <p class="note">{
        p(
            "자료에는 건강한 성인과 제2형 당뇨병 집단이 섞여 있다. 제형 자료의 제시 인원은 Chen 시험약 29명과 대조약 30명, Jiang 두 군 각 27명이다. Chen의 완료 인원은 29명으로 보고됐다. 교차시험의 인원을 합산하지 않았다. 50 mg 자료는 기존 모형 지원 범위 밖으로 선형 연장했으며 25 mg 이하만 남긴 결과도 함께 공개했다.",
            "The series mixes healthy adults and groups with type 2 diabetes. Formulation counts were Chen 29 test and 30 reference (29 completers reported), Jiang 27 per arm. We did not sum crossover arms. The 50 mg analysis extrapolates linearly beyond the supported scale. The analysis restricted to ≤25 mg is linked below.",
        )
    }</p>
  <h3>{p("자료, 문헌, 실행 기록", "Data, references and code")}</h3>
  <ol class="refs">
   <li>Alejandro, Elias, Babaeva &amp; König (2026). <a href="https://doi.org/10.5281/zenodo.18480677">Zenodo 18480677 · v0.6.0</a>. {
        p(
            "집단 평균과 약동학 모형을 31개 상태 및 파생 자료로 변환했다.",
            "Group means and kinetics adapted into 31 states and derived data.",
        )
    } <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</li>
   <li>{pmids(PAPERS)}</li><li>{registry}</li>
   <li>{p("식별 가능성과 외부 평가 방법", "Identifiability and evaluation methods")} · {
        pmids(methods)
    }</li>
   <li>{reports} · <a href="{ROOT}plasma_recovery_paper.py">{
        p("표와 그림 코드", "Report generator")
    }</a></li>
  </ol>
  <p class="caution">{
        p(
            "상세 분석에서 전환 기준을 통과하지 못한 모형과 판독 오차에 민감한 결과도 확인할 수 있다. 이 연구 초안의 범위는 공개된 집단 평균 자료의 후향 검증까지다.",
            "The linked records include failed criteria, sensitivity to figure readings and the analysis code. This draft offers no clinical validation.",
        )
    }</p>
  </section>"""


def render():
    x = read()
    return f"""<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>혈장과 소변, 두 경로 · Plasma and recovery · Human World Model</title>
<style>{a.e.CSS}{a.e.STYLE}{STYLE}</style></head>
<body><input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>{introduction(x)}{correction(x)}{late(x)}{sampling(x)}{recovery(x)}{provenance(x)}</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}{REF}">Human World Model · 3D ↗</a></footer>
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
        raise SystemExit("Plasma study page is stale")
