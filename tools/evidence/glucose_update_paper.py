"""Generate a bilingual retrospective accuracy report from locked forecasts."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path
from statistics import fmean

if __package__:
    from . import activity_change_paper as a
else:
    import activity_change_paper as a

p, n, table = a.p, a.n, a.table
SITE, BASE, section, linkset = a.SITE, a.BASE, a.section, a.linkset
HERE = Path(__file__).parent
PAGE = a.PAGE.with_name("glucose-update.html")
ROOT = BASE + "/blob/main/tools/evidence/"
ROUTE = "/exposure/response"
STYLE = """
main{max-width:1020px;margin:auto}.part{padding-block:30px}
.summary>div:nth-child(3){background:#f5e8de;border-color:var(--orange)}
.summary>div:nth-child(3) b{color:#913b1b}
.keyline{display:flex;flex-wrap:wrap;gap:7px 18px;align-items:center;font-size:.84em;margin:.7em 0}
.keyline b{display:inline-block;width:.72em;height:.72em;vertical-align:baseline;margin-right:.44em;border-radius:2px}
.trace figcaption{display:block}.trace .readings{margin:.3em 0}
.trace{padding:16px 22px}
.split{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:24px;align-items:center}
.clinical{margin:14px 0;padding:12px 18px;background:#f5e9df;border-left:3px solid var(--orange)}
.clinical strong{color:#873d20}.refs li{margin:.42em 0}
.recap{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:.88rem}
.checkpoints{padding:12px 16px;background:#e8efeb}.terms{display:block;margin:.38em 0;color:var(--teal);font-size:1.04em}
.list{font-size:.91em}
.sizes{font-variant-numeric:tabular-nums;display:grid;grid-template-columns:minmax(0,1.4fr) repeat(2,minmax(0,1fr));gap:6px 20px;font-size:.88em}
.sizes strong{color:var(--teal)}
.sizes>div{display:flex;justify-content:space-between;gap:4px;border-bottom:1px solid #dfe7e4;padding:3px 0 6px}
.sizes>div i{display:block;align-self:center;height:10px;background:var(--color);width:var(--size)}
.sizes>div b{min-width:3em;text-align:right}
.goals{margin:.6em 0}.bare{padding:8px 12px}
@media(max-width:740px){.split{grid-template-columns:100%;gap:8px}.trace{padding:12px}.split p{margin:.32em 0}}
@media(max-width:475px){
 .sizes{font-size:12px;gap:4px 6px}.sizes>div b{min-width:2.8em}
 .summary div{grid-template-columns:85px 1fr}.sizes>div i{height:6px}
 .trace{padding:10px}.trace .keyline{font-size:.78rem;gap:4px 10px}
 .part{padding-block:20px}.summary b{font-size:1.48rem}
}
@media(max-width:330px){td,th{font-size:9.8px}.list{font-size:.81em}}
@media print{
 :root{font-size:10pt;line-height:1.4} .part{padding-top:12px}
 h3{font-size:1.1em;margin:.9em 0 .35em}
 .refs li{margin:.36em 0}.refs{font-size:.94em}
 .trace{padding:9px 14px}.summary div{padding:8px}.trace svg{max-height:184px}
 .split{gap:18px}.recap{display:none}
 .sizes{gap:4px 18px}.sizes>div{padding-bottom:3px}.sizes>div i{height:6px}
 .checkpoints,.clinical{padding:8px 14px}.clinical{margin:9px 0}
 .part h2{font-size:1.62rem}.list{font-size:.94em}
}
"""
labels = {
    "straight": p("공복까지 직선", "Return line"),
    "offset": p("평행 이동", "Shift"),
    "hold": p("그대로 유지", "Hold"),
    "restart": p("기울기 다시 맞춤", "New slope"),
    "slope": p("직전 기울기", "Continue slope"),
    "half": p("절반 이동", "Half shift"),
    "extra": p("1.25배 이동", "1.25 × shift"),
    "ridge": p("학습 계수", "Ridge"),
    "scaled": p("상승 폭 반영", "Scaled"),
    "gamma": p("감마 유입", "Gamma"),
    "equal": p("반반 혼합", "Equal blend"),
    "damped": p("감쇠 복귀", "Damped return"),
}
studies = {
    "muscle": "TBC1D4",
    "moxi": p("목시플록사신", "Moxifloxacin"),
    "symptoms": p("증상 연구", "Symptoms"),
    "tcf": "TCF7L2",
    "kir": "Kir6.2",
}
inks = ("#00665c", "#a0471a", "#2c4459", "#655087")
unit = "mg/dL"


def read():
    def source(s):
        return HERE / f"exposure_{s}.json"

    def get(key):
        forecast = source(key + "_fit")
        scores = json.loads(source(key + "_score").read_text())
        if sha256(forecast.read_bytes()).hexdigest() != scores["sha256"]:
            raise ValueError("Forecast archive changed")
        return json.loads(forecast.read_text()), scores

    q, r = get("return")
    v, u = get("update")
    b = json.loads(source("return_bounds").read_text())
    if (
        b["sha256"] != r["sha256"]
        or set(studies) != u["wins"].keys()
        or not u["passes"]
        or r["level"]["passes"]
        or r["change"]["passes"]
    ):
        raise ValueError("Check publication groups and test decisions")
    return q, r, b, v, u


def mae(z, m):
    return z["methods"][m]["pooled"]["mae"]


def span(bounds):
    return "[" + ", ".join(n(x, 2, True) for x in bounds) + "]"


def delta(x):
    return n(x, 2, True)


def series(heading, caption, times, values, cut, low, high, step):
    """Draw data points and forecast segments on their actual time grid."""

    def x(t):
        return 39 + 364 * (t - times[0]) / (times[-1] - times[0])

    def y(g):
        return 12 + 166 * (high - g) / (high - low)

    parts = [
        f'<rect x="39" y="12" width="{x(cut) - 39:.2f}" height="166" fill="#e9f2ef"/>'
    ]
    for tick in range(low, high + 1, step):
        b = y(tick)
        parts.append(
            f'<path d="M39 {b}H403" stroke="#d7dfdc"/><text x="31" y="{b + 4}" text-anchor="end">{tick}</text>'
        )
    for t in times:
        parts.append(f'<text x="{x(t)}" y="198" text-anchor="middle">{t}</text>')
    parts.append(
        f'<path stroke="#6b8e83" stroke-dasharray="3 3" d="M{x(cut)} 12V178"/>'
    )
    legend = []
    for label, idx, row, line in values:
        if len(row) != len(times):
            raise ValueError("Missing time")
        ink = inks[idx]
        legend.append(f'<span><b style="background:{ink}"></b>{label}</span>')
        coords = [
            (x(t), y(g)) for t, g in zip(times, row, strict=True) if g is not None
        ]
        if any(v < 12 or v > 178 for _, v in coords):
            raise ValueError("Trace out of range")
        if line:
            points = " ".join(f"{xx:.2f},{b:.2f}" for xx, b in coords)
            dash = 'stroke-dasharray="5 4"' if line == "dash" else ""
            parts.append(
                f'<polyline points="{points}" fill="none" stroke="{ink}" {dash} stroke-width="2.4"/>'
            )
        for xx, b in coords:
            if line:
                parts.append(
                    f'<rect x="{xx - 2.9:.2f}" y="{b - 2.9:.2f}" width="5.8" height="5.8" fill="{ink}"/>'
                )
            else:
                parts.append(
                    f'<circle cx="{xx:.2f}" cy="{b:.2f}" r="4.3" fill="white" stroke="{ink}" stroke-width="2.4"/>'
                )
    return f"""<figure class="trace"><figcaption>{heading}</figcaption><div class="keyline">{"".join(legend)}</div>
    <svg viewBox="0 0 421 206" font-size="12.5" aria-hidden="true">{"".join(parts)}</svg>
    <small class="readings">{caption}</small></figure>"""


def lead(v, u):
    baseline, main = mae(u, "straight"), mae(u, "offset")
    carrier = u["cases"]["carrier"]
    y = carrier["early"] + carrier["target"]
    pred = v["groups"]["carrier"]["pred"]
    origin = y[1] + (y[0] - y[1]) / 4
    shift = y[2] - origin
    sample = series(
        p("TBC1D4 변이 보유군 · 혈당", "TBC1D4 carriers · glucose"),
        p(
            "섭취 후 경과 시간(분) · mg/dL. 음영은 보정에 쓴 구간이다. 원은 논문에 보고된 평균, 선은 모형 계산값을 잇는다.",
            "Minutes from the glucose load · mg/dL. Shading marks the conditioning period. Circles show published means. Lines join model estimates.",
        ),
        v["times"],
        [
            (labels["straight"], 1, [None, y[1], origin, *pred["straight"]], "dash"),
            (labels["offset"], 0, [None, None, y[2], *pred["offset"]], "line"),
            (p("관측", "Observed"), 2, y, None),
        ],
        150,
        40,
        200,
        40,
    )
    cards = [
        (
            n(baseline),
            p(
                "120분까지 관측한 직선 모형의 평균 절대오차",
                "Mean absolute error using the original line",
            ),
        ),
        (
            n(main),
            p(
                "150분 관측을 추가한 평균 절대오차",
                "Mean absolute error after one more reading",
            ),
        ),
        (
            delta(carrier["errors"]["offset"][-1]),
            p(
                "가장 낮은 240분 관측에서 남은 오차",
                "Error at the lowest 240 min reading",
            ),
        ),
    ]
    return f"""
    <header><div class="kicker">HUMAN WORLD MODEL &nbsp; / &nbsp; {p("연구 초안 70", "RESEARCH DRAFT 70")}</div>
    <h1>{p("혈당을 한 번 더 재면 어디까지 맞힐 수 있을까?", "How much does one extra glucose reading help?")}</h1>
    <p>{p("포도당 75 g을 마신 지 150분에 혈당을 한 번 더 알면 180분과 240분의 집단 평균을 더 잘 예측할 수 있을까? 다른 연구 5편, 9개 곡선에서 오차가 평균적으로 줄었다. 가장 낮은 혈당과 작은 투약·위약 차이는 여전히 놓쳤다.", "We asked whether one more reading at 150 minutes after 75 g of oral glucose improves group forecasts at 180 and 240 minutes. Mean error fell across nine curves in five further papers. The method missed the lowest reading and small differences between treatment periods.")}</p>
    <div class="summary">{"".join(f"<div><b>{x}</b><small>{s} · mg/dL</small></div>" for x, s in cards)}</div>
    <p class="byline">{p("AI 보조 후향 분석 · 미투고 · 동료 검토 전. 논문의 집단별 요약값을 분석했다. 개인의 투약, 진단 또는 저혈당 판단에 사용할 수 없다.", "AI-assisted retrospective analysis · Unsubmitted and unreviewed. Published group summaries only. No individual treatment, diagnostic or hypoglycemia decisions.")}</p>
    {linkset([(ROUTE + "/update", "직접 보정하기", "Try the update"), (ROUTE + "/change", "두 방문 비교", "Compare visits"), (ROUTE, "첫 개발 연구", "First development study")])}
    </header>
    <div class="split">{sample}
      <div><h3>{p("7명 평균에서 놓친 가파른 하강", "A missed fall in a group of seven")}</h3>
      <p>{p(f"Kristensen 연구에서 120분 혈당은 {n(y[1], 1)}이었다. 240분에 공복값으로 돌아오는 직선을 그리면 150분 값은 {n(origin, 1)}이다. 관측은 {n(y[2], 1)}로 예상보다 {n(abs(shift), 1)} 낮았다.", f"In Kristensen et al., glucose reached {n(y[1], 1)} at 120 minutes. A line back to fasting by minute 240 gives {n(origin, 1)} at minute 150. The mean was {n(y[2], 1)}, or {n(abs(shift), 1)} lower.")}</p>
      <p>{p(f"직선을 그만큼 내렸다. 그래도 180분에 {delta(carrier['errors']['offset'][0])}만큼 높게 예측했다. 240분에 예측은 {n(pred['offset'][1], 1)}, 관측은 {n(y[4], 1)}이었다. 직선은 하강 속도의 변화를 따라가지 못했다.", f"Shifting the line down left an error of {delta(carrier['errors']['offset'][0])} at 180 minutes. By 240 the estimate was {n(pred['offset'][1], 1)} and the observed mean was {n(y[4], 1)}. The fixed slope missed the changing rate of decline.")}</p></div>
    </div>
    <h3>{p("실험을 두 번 나눈 이유", "Why there were two tests")}</h3>
    <p>{p("처음 두 논문으로 만든 복귀식을 세 논문에 적용했다. 그 결과를 보고 다섯 논문 전체를 개발 자료로 삼아 관측을 하나 추가하는 방법을 골랐다. 다시 새로운 논문 다섯 편에서 확인했다. 두 단계는 자료와 예측 시간이 달라 평균 오차를 서로 직접 비교할 수 없다.", "We fitted a return model using two papers and tried it on three more. Their results motivated an update using all five as development data. We tested it in five additional papers. The two tests differ in both study mix and horizon. Their absolute scores are not directly comparable.")}</p>
    <div class="recap">{"".join(f'<a href="#{key}">{p(ko, en)}</a>' for key, ko, en in [("first", "1. 첫 실패", "1. Earlier failure"), ("second", "2. 추가 관측", "2. Extra reading"), ("limits", "3. 판독 오차", "3. Plot sensitivity"), ("sources", "4. 자료와 재현", "4. Data and code")])}</div>"""


def first(q, r, b):
    methods = ["gamma", "equal", "straight", "hold", "damped"]
    head = [
        p("방법", "Method"),
        p("혈당값", "Level"),
        p("변화", "Change"),
        p("군 간 차이", "Between arms"),
    ]
    t = table(
        p("세 연구의 평균 절대오차", "Mean absolute error in three studies")
        + " · "
        + unit,
        head,
        [
            [labels[k], *[n(mae(r[s], k)) for s in ["level", "change", "parallel"]]]
            for k in methods
        ],
    )
    err = r["level"]["methods"]["damped"]["pooled"]["by_minute"]["bias"]
    hold = [r["level"]["cases"][k]["errors"]["hold"][1] for k in ["met24", "met0"]]
    xy = r["observed"]
    pred = q["fits"]["met0"]["late"]["damped"]
    reading = series(
        p("메트포르민군 · 첫 방문", "Metformin group · baseline"),
        p(
            "포도당 섭취 후 분 · mg/dL. 120분까지만 모형에 입력했다.",
            "Minutes from load · mg/dL. Only readings through 120 minutes entered the model.",
        ),
        q["times"],
        [
            (labels["damped"], 0, [None] * 4 + [xy["met0"][4], *pred], "line"),
            (labels["hold"], 1, [None] * 4 + [xy["met0"][4]] * 4, "dash"),
            (p("관측", "Observed"), 2, xy["met0"], None),
        ],
        120,
        100,
        400,
        75,
    )
    return f"""
    {section("first", 1, p("120분에서 예측", "AT 120 MIN"), p("두 예측이 함께 빗나가도 차이는 맞을 수 있다", "Two large misses can leave a small difference"))}
    <p>{p("Liu와 Chen의 경구 당부하 연구 여섯 곡선에서 공복으로 돌아오는 속도를 맞췄다. 새 연구 세 편에서 0·30·60·90·120분 혈당을 이용할 수 있다고 두고 150·180·240분을 예측했다. 약물 이름으로 반응을 추론하지 않았다.", "We fitted return dynamics on six oral challenge curves from Liu and Chen. For three further studies, readings at 0, 30, 60, 90 and 120 min were available for forecasting at 150, 180 and 240 min. The models have no drug identity input.")}</p>
    <div class="checkpoints"><b>{p("감쇠 복귀", "Damped return")}</b>
    <span class="terms">x″ + 2ζωx′ + ω²x = 0 &nbsp; · &nbsp; ω = 1.333 h⁻¹ &nbsp; · &nbsp; ζ = 0.539</span>
    {p("x는 공복 대비 혈당이다. 120분의 속도는 마지막 두 관측으로 낸 기울기와 세 관측을 지나는 포물선의 기울기를 평균했다. 복귀식은 장 유입이나 간 생성량, 신장 손실을 따로 계산하지 않는다.", "Here x is glucose above fasting. We averaged the last secant and the tangent to the last three points’ quadratic at the cutoff. This return model does not track intestinal input, hepatic production or renal loss.")}</div>
    {t}
    <p class="hint">{p("12개 집단·방문 곡선, 전후 또는 투약과 대조의 차이 다섯 쌍, 두 연구의 군 간 변화 차이. 반반 혼합은 지연을 둔 감마 유입과 지속 유입을 평균한다. 그대로 유지는 120분 혈당을 반복한다.", "Twelve visit curves, five before–after or active–control differences and two between-arm differences of changes. The equal blend averages delayed gamma and sustained input models. Hold repeats the 120 min reading.")}</p>
    <div class="split">{reading}
    <div><h3>{p("두 기준 모두 실패했다", "Both planned tests failed")}</h3>
    <p>{p(f"감쇠 복귀는 혈당값에서 직선을, 전후 변화에서 반반 혼합을 이기지 못했다. 세 시점의 평균 부호 오차는 차례로 {delta(err[0])}, {delta(err[1])}, {delta(err[2])}였다. 180분에 특히 낮게 예측했다.", f"The damped return lost to the line on levels and to the equal blend on changes. Mean signed errors were {delta(err[0])}, {delta(err[1])} and {delta(err[2])} at the three targets, with the largest underprediction at 180 min.")}</p>
    <p>{p(f"메트포르민군 첫 방문의 240분 혈당은 {n(xy['met0'][-1], 1)}였고 감쇠 복귀는 {n(pred[-1], 1)}이었다. 24주 방문과의 변화에서는 오차가 {delta(r['change']['cases']['met']['errors']['damped'][2])}로 뒤집혔다.", f"At baseline in the metformin arm, the 240 min reading was {n(xy['met0'][-1], 1)} versus {n(pred[-1], 1)} predicted. The error on the change to week 24 went the other way at {delta(r['change']['cases']['met']['errors']['damped'][2])}.")}</p></div>
    </div>
    <div class="clinical"><strong>{p("오차 상쇄", "Cancellation")}</strong> · {n(hold[0], 1)} − {n(hold[1], 1)} ≈ {n(hold[0] - hold[1], 1)} {unit}
    <p>{p("같은 연구에서 120분 값을 유지하면 180분 혈당을 두 방문 모두에서 크게 과대평가했다. 하지만 두 오차를 빼면 작아진다. 전후 15개 차이는 관측에서 모두 음수여서 방향을 맞히기 쉬웠다. 이 결과로 치료법의 우열을 정할 수 없다.", "At 180 min the hold rule overestimated both visits substantially. Subtracting one error from the other almost erased them. Across studies all 15 observed changes were negative, making signs a weak test. The comparisons cannot rank therapies.")}</p></div>
    <p class="hint">{p(f"그림 판독값을 함께 움직이면 감쇠 복귀와 직선의 혈당값 오차 차이는 {span(b['level']['pooled'])} 안에서 바뀐다. 식단 연구에서는 감쇠 복귀의 오차가 최소 {n(b['level']['studies']['diet'][0])} 더 컸다.", f"Under joint plot perturbations, the damped minus line MAE on levels ranged over {span(b['level']['pooled'])}. The damped model remained worse in the diet study by at least {n(b['level']['studies']['diet'][0])}.")}</p></section>"""


def second(v, u):
    order = [
        "straight",
        "offset",
        "restart",
        "hold",
        "slope",
        "half",
        "extra",
        "ridge",
        "scaled",
    ]
    hd = [p("방법", "Method"), "180", "240", p("평균", "MAE"), p("편향", "Bias")]
    rows = []
    for k in order:
        pooled = u["methods"][k]["pooled"]
        rows.append(
            [
                labels[k],
                *map(n, pooled["by_minute"]["abs"]),
                n(pooled["mae"]),
                delta(pooled["bias"]),
            ]
        )
    results = table(
        p("180·240분의 절대오차와 평균 편향", "Absolute errors by minute and mean bias")
        + " · "
        + unit,
        hd,
        rows,
    )
    paired = ["straight", "offset"]
    tracks = [
        f"<strong>{h}</strong>"
        for h in [p("연구", "Study"), *[labels[k] for k in paired]]
    ]
    for j, label in studies.items():
        tracks.append(f"<span>{label}</span>")
        for k, col in zip(paired, [1, 0], strict=True):
            val = u["methods"][k]["studies"][j]["mae"]
            tracks.append(
                f'<div><i style="--color:{inks[col]};--size:{val * 1.8:.2f}%"></i><b>{n(val)}</b></div>'
            )
    dev = v["development"]["mae"]
    return f"""
    {section("second", 2, p("150분에서 갱신", "UPDATE AT 150 MIN"), p("기울기를 유지하고 높이만 바꿨다", "Keep the slope and shift the level"))}
    <p>{p(f"앞선 다섯 연구의 18개 곡선으로 여러 시각과 보정 비율을 비교했다. 150분에 한 번 옮기는 방법이 개발 자료에서 오차를 {n(dev['straight'])}에서 {n(dev['offset'])}로 줄였다. 이 단순한 식을 주 분석으로 정해 새 논문들의 후기 관측값을 읽기 전에 예측을 저장했다.", f"We explored several times and shift sizes on 18 curves from the first five papers. A single shift at 150 min reduced development MAE from {n(dev['straight'])} to {n(dev['offset'])}. We chose this simple rule as primary and archived predictions before measuring the later points in new papers.")}</p>
    <div class="checkpoints">
    <span class="terms">B(t) = G₁₂₀ + (G₀ − G₁₂₀)(t − 120)/120</span>
    <span class="terms">P(t) = B(t) + w [G₁₅₀ − B(150)]</span>
    {p("G는 관측 혈당, t는 섭취 후 분이다. 기존 직선 B는 240분에 공복값으로 돌아온다. 주 분석은 w = 1이다. 150분에 확인한 오차가 지속된다고 가정한다.", "G is measured glucose and t is minutes from the load. B returns to fasting by minute 240. The primary update sets w = 1 and assumes the discrepancy at 150 min persists.")}</div>
    <figure class="bare"><figcaption>{p("새 논문별 평균 절대오차", "Mean absolute error by new publication")}<small>mg/dL</small></figcaption>
    <div class="sizes">{"".join(tracks)}</div></figure>
    <p>{p("평균 절대오차는 시점별 절댓값을 평균하고, 같은 논문 안의 곡선과 논문에 차례로 같은 가중치를 줬다. 논문 4편에서 직선보다 개선됐고 한 편은 동률이었다. 150분 관측을 똑같이 쓰는 새 기울기와 값 유지보다도 전체 오차가 작아 사전에 정한 기준을 통과했다.", "We averaged absolute errors over times, curves within papers, then papers, giving equal weight at each step. Four papers favored the update over the line and one tied. Pooled MAE also beat fitting a new line and holding the latest reading, both using the same new observation. This passed the planned test.")}</p>
    {results}
    <p class="hint">{p("편향은 예측에서 관측을 뺀 평균이다. 기울기 다시 맞춤은 150분 값에서 공복으로 선을 긋고 직전 기울기는 120~150분 변화율을 연장한다. 그대로 유지는 150분 값을 반복한다. 상승 폭 반영은 (G₁₂₀ − G₀)/100을 0과 1 사이로 제한한 계수다.", "Bias is the mean forecast minus reading. The new slope connects G₁₅₀ to fasting at 240. Continue slope extends the 120–150 min rate. Hold repeats G₁₅₀. The scaled weight is (G₁₂₀ − G₀)/100 clipped to [0, 1].")}</p>
    <p class="side">{p(f"보조 분석에서 학습 계수는 180분에 {n(v['gain'][0], 3)}, 240분에 {n(v['gain'][1], 3)}이었다. 개발 자료로 평균제곱오차에 400(w−1)²을 더해 최소화했다. 1.25배가 더 좋아 보였으나 이를 새 주 분석으로 정하려면 독립 자료가 필요하다.", f"Secondary ridge weights were {n(v['gain'][0], 3)} at 180 and {n(v['gain'][1], 3)} at 240 min, minimizing development mean squared error plus 400(w−1)². The 1.25 multiplier scored better here. Adopting it as primary would require new data.")}</p>
    </section>"""


def limits(v, u):
    gaps = table(
        p(
            "평행 이동의 평균 절대오차 − 비교 방법의 평균 절대오차",
            "Mean absolute error of shift minus reference",
        )
        + " · "
        + unit,
        [
            p("비교 방법", "Reference"),
            p("차이", "Gap"),
            p("공동 변동 범위", "Joint range"),
        ],
        [
            [
                labels[k],
                delta(mae(u, "offset") - mae(u, k)),
                span(u["joint_bounds"][k]["pooled"]),
            ]
            for k in ["straight", "restart", "hold"]
        ],
    )
    screen = u["screen"]
    real = screen["observed"]["active_minus_placebo"]
    pred = screen["offset"]["active_minus_placebo"]
    tol = v["groups"]["active"]["margin"] + v["groups"]["placebo"]["margin"]
    low = u["historical"]["cases"]
    hits = sum(sum(row["contains"]) for row in low.values())
    alarms = sum(row["low"][1] < 70 for row in low.values())
    tcf = u["without_tcf"]
    other = u["without_villareal"]
    by_paper = [
        u["methods"]["offset"]["studies"][j]["mae"]
        - u["methods"]["straight"]["studies"][j]["mae"]
        for j in studies
    ]
    drop = [fmean(by_paper[:i] + by_paper[i + 1 :]) for i in range(len(by_paper))]
    return f"""
    {section("limits", 3, p("그림 판독과 전이", "PLOT READING AND TRANSFER"), p("어떤 결론이 판독 오차를 견디는가?", "Which findings survive plot-reading error?"))}
    <p>{p("모든 읽은 값이 동시에 달라질 수 있게 했다. 벡터 그림은 ±2 mg/dL, 픽셀 그림은 ±3픽셀을 허용했다. 한 시점의 값은 비교하는 두 방법에 똑같이 바꿨다. 예를 들어 240분 예측 오차는 다섯 관측에 (0.75, −0.75, 1, 0, −1)을 곱한 합이다.", "We allowed all readings to vary at once by ±2 mg/dL in vector panels and ±3 pixels in raster panels. Both methods share each change. For example, the 240 min update error is a weighted sum of the five readings with weights (0.75, −0.75, 1, 0, −1).")}</p>
    {gaps}
    <p class="hint">{p("오차 부호의 모든 조합에 대해 선형계획 문제를 풀고 도달 가능한 해와 쌍대 상한이 일치하는지 검사했다. 범위는 정한 판독 오차의 영향만 다룬다. 참여자 표본 오차와 연구 선택의 편향은 포함되지 않는다.", "We solved linear programs over all error sign patterns and checked attainable values against dual bounds. The ranges apply to the stated reading tolerances only. They omit participant sampling error and study selection bias.")}</p>
    <h3>{p("관측과 예측의 방향이 달랐다", "Observed and predicted differences pointed in opposite directions")}</h3>
    <p>{p("Juhl의 교차시험에서 목시플록사신 방문과 위약 방문의 평균을 뺐다. 양쪽 모두 아세트아미노펜을 함께 사용했다. 각 방문의 혈당을 조건으로 둔 계산이어서 성분의 기여도를 추정할 수 없다.", "In Juhl’s crossover trial we subtracted the placebo mean from the moxifloxacin mean. Both periods included acetaminophen. Conditioning on observed responses in both periods precludes attributing a change to a specific compound.")}</p>
    {table(p("투약 − 위약", "Active − placebo") + " · " + unit, [p("분", "min"), p("관측", "Observed"), p("판독 범위", "Reading range"), p("예측", "Shift")], [[t, delta(x), span([x - tol, x + tol]), delta(y)] for t, x, y in zip(["180", "240"], real, pred, strict=True)])}
    <p class="clinical">{p(f"관측 차이의 판독 허용폭은 ±{n(tol)} mg/dL다. 두 범위 모두 0을 포함한다. 이 자료로 차이의 방향을 정할 수 없다.", f"Reading tolerance for each observed difference is ±{n(tol)} mg/dL. Both ranges include zero. The direction remains unresolved.")}</p>
    <h3>{p("남은 세 가지 제약", "Three remaining limitations")}</h3>
    <ol class="list">
    <li>{p(f"개발 곡선 18개의 시점별 최소·최대 오차를 적용한 범위에 검증값 18개 중 {hits}개가 들었다. 하지만 240분 하한은 {alarms}개 집단 모두에서 70 아래였다. 70 미만 관측은 한 집단뿐이었고 점 예측은 그것도 놓쳤다.", f"Ranges based on extreme errors from 18 development curves included {hits} of 18 targets. At 240 min the lower end fell below 70 for all {alarms} groups. Only one group reading was below 70 and the point forecast missed it.")}</li>
    <li>{p(f"TCF7L2 그림에서 예측 저장 전 다음 기호의 일부가 보였다. 좌표는 저장 뒤 읽었다. 이 논문을 빼면 {n(mae(tcf, 'straight'))} → {n(mae(tcf, 'offset'))}, 참여자 중복 가능성이 있는 Villareal 논문 두 편을 모두 빼면 {n(mae(other, 'straight'))} → {n(mae(other, 'offset'))}이다.", f"Part of the next symbol in TCF7L2 was visible before archiving forecasts. Coordinates were read later. Omitting that paper gives {n(mae(tcf, 'straight'))} → {n(mae(tcf, 'offset'))}. Omitting both Villareal papers due to possible enrollment overlap gives {n(mae(other, 'straight'))} → {n(mae(other, 'offset'))}.")}</li>
    <li>{p(f"한 편씩 빼 본 추가 분석에서 기존 직선 대비 오차 차이는 {span([min(drop), max(drop)])}였다. 아홉 집단 모두 240분에 공복보다 낮았다. 공복 위에 머무는 곡선과 독립된 개인 자료가 다음 검증에 필요하다.", f"In an additional leave-one-paper-out summary, the gap against the line ranged over {span([min(drop), max(drop)])}. All nine groups finished below fasting at 240. Next tests should include curves that stay above fasting and independent individual-level data.")}</li></ol></section>"""


references = [
    (
        "Liu H · 2026",
        "10.1038/s41467-026-71798-x",
        "S3",
        "엠파글리플로진·도르자글리아틴, 중앙값",
        "Empagliflozin and dorzagliatin, medians",
    ),
    (
        "Chen L · 2023",
        "10.1038/s41467-023-36946-7",
        "S3a",
        "시타글립틴·도르자글리아틴, 도형별 평균",
        "Sitagliptin and dorzagliatin, means by symbol",
    ),
    (
        "Usui R · 2025",
        "10.1111/dom.16086",
        "2a",
        "이메글리민·메트포르민, 0·12·24주",
        "Imeglimin and metformin, weeks 0, 12 and 24",
    ),
    (
        "Cordiner RLM · 2021",
        "10.1210/clinem/dgab151",
        "2a",
        "글리클라지드·대조, 16명",
        "Gliclazide and control, 16 participants",
    ),
    (
        "Thomsen MN · 2022",
        "10.3389/fnut.2022.933118",
        "1a",
        "두 식단의 6주 변화, 로그 변환",
        "Two diets over six weeks, log transform",
    ),
    (
        "Kristensen JM · 2024",
        "10.1038/s42255-024-01153-1",
        "1b",
        "TBC1D4 대조 8명, 변이 보유 7명",
        "TBC1D4, 8 controls and 7 carriers",
    ),
    (
        "Juhl CR · 2023",
        "10.1111/dom.14851",
        "3a",
        "목시플록사신 교차시험, 38명 완료",
        "Moxifloxacin crossover, 38 completers",
    ),
    (
        "Mizoguchi T · 2025",
        "10.1038/s41598-025-91544-5",
        "2",
        "증상이 있는 139명 전체",
        "139 symptomatic participants combined",
    ),
    (
        "Villareal DT · 2010",
        "10.2337/db09-1169",
        "1",
        "TCF7L2, 10명과 8명",
        "TCF7L2, groups of 10 and 8",
    ),
    (
        "Villareal DT · 2009",
        "10.2337/db09-0025",
        "1a",
        "Kir6.2, 각 9명",
        "Kir6.2, 9 per group",
    ),
]


def sources(q, r, v, u):
    refs = "".join(
        f'<li><a href="https://doi.org/{key}">{name} · {panel}</a> · {p(ko, en)}</li>'
        for name, key, panel, ko, en in references
    )
    locks = []
    for label, fit, z, key in [
        ("120 min", q, r, "RETURN"),
        ("150 min", v, u, "UPDATE"),
    ]:
        plan = fit["plan"]
        lock = z["archive"]
        locks.append(f"""<li>{label} · <a href="{BASE}/commit/{plan}">{p("계획", "Plan")} {plan[:8]}</a> ·
           <a href="{BASE}/commit/{lock}">{p("예측", "Forecasts")} {lock[:8]}</a> ·
           <a href="{ROOT}EXPOSURE_{key}_TIMING.md">{p("판독 기록", "Timing")}</a> ·
           <a href="{ROOT}EXPOSURE_{key}.md">{p("설계와 재현 명령", "Methods and commands")}</a> ·
           <a href="{ROOT}exposure_{key.lower()}_score.json">{p("전체 결과", "All scores")}</a></li>""")
    return f"""
    {section("sources", 4, p("자료와 재현", "PROVENANCE"), p("그림에서 읽은 값부터 예측 기록까지", "From plot readings to archived predictions"))}
    <p>{p("75 g 경구 당부하 도표에서 필요한 시점을 구별할 수 있는 연구를 골랐다. 체계적 문헌고찰이나 사전 등록 임상시험은 아니다. 한 논문의 시점·방문이 같은 사람을 반복 측정할 수 있다. 연구마다 혈액과 혈장, 평균과 중앙값, 식단과 약물, 시간대가 다르다.", "We selected 75 g oral glucose challenge reports where the required readings could be distinguished. This is a retrospective convenience sample. Repeated times and visits can concern the same people. Blood versus plasma, mean versus median, diet, medication and study schedule vary.")}</p>
    <h3>{p("분석 순서와 원 논문의 그림 번호", "Analysis order and original panels")}</h3>
    <p class="hint">{p("1~2는 첫 개발, 3~5는 120분 검증이다. 1~5를 다시 개발 자료로 사용하고 6~10으로 150분 갱신을 검증했다. mmol/L는 18.0156을 곱해 mg/dL로 환산했다.", "Papers 1–2 informed the initial fit and 3–5 tested the 120 min forecasts. Papers 1–5 then informed the update, tested on 6–10. Multiply mmol/L by 18.0156 for mg/dL.")}</p>
    <ol class="refs">{refs}</ol>
    <h3>{p("확인하지 못한 차이", "Unresolved discrepancies")}</h3>
    <p>{p("Chen의 보충 그림은 설명과 표식이 충돌해 모양으로만 구분했다. Cordiner의 대조 방문이 먼저였다. 도표를 더 촘촘히 적분한 평균은 논문의 두 값보다 0.27, 0.15 mmol/L 높았다. 그 연구에서 계산을 시작한 뒤 저장 전까지 전체 면적 요약을 봤다. 계산은 바꾸지 않았다.", "We used symbols alone for Chen’s supplementary panel because its legend and markers conflict. Cordiner’s control visit came first. Densely integrating the plot gave means 0.27 and 0.15 mmol/L above the tabulated values. We saw those area summaries after computation started and before committing the forecasts. We made no adjustment.")}</p>
    <p class="hint">{p("TCF7L2의 생리 해석에 관한 논평은 별도로 검토했다. 여기서는 혈당의 후기 예측만 다룬다.", "We reviewed the correspondence on TCF7L2 physiology separately. This test concerns only late glucose predictions.")} <a href="https://doi.org/10.2337/db10-0236">Knop FK · 2010</a></p>
    <h3>{p("시간 순서를 확인하는 방법", "Checking the sequence")}</h3>
    <p>{p("두 예측 파일의 SHA-256을 확인한 뒤 표를 만든다. 원 논문의 그림이나 참여자 파일을 포함하지 않는다. 그림의 좌표, 변환식과 판독 기록은 다음 링크에서 확인할 수 있다.", "Tables are generated after checking the SHA-256 digest of each forecast file. No participant files or source images are included. Follow the links for panel coordinates, transformations and extraction logs.")}</p>
    <ul class="list">{"".join(locks)}</ul>
    <p class="side"><a href="{ROOT}exposure_return_bounds.py">{p("공동 오차 범위", "Joint error bounds")}</a> · <a href="{ROOT}glucose_update_paper.py">{p("초안 생성 코드", "Report generator")}</a> · <a href="{BASE}/blob/main/tests/test_exposure_audit.py">{p("브라우저 검산", "Browser calculation checks")}</a></p>
    </section>"""


def render():
    q, r, b, v, u = read()
    return f"""<!doctype html>
<html lang="ko">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>혈당을 한 번 더 재면 · One extra glucose reading · Human World Model</title>
<style>{a.e.CSS}{a.e.STYLE}{STYLE}</style></head>
<body><input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>{lead(v, u)}{first(q, r, b)}{second(v, u)}{limits(v, u)}{sources(q, r, v, u)}</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}{ROUTE}/update">Human World Model · 3D ↗</a></footer>
</body></html>
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    choices = parser.add_mutually_exclusive_group(required=True)
    choices.add_argument("--check", action="store_true")
    choices.add_argument("--write", action="store_true")
    args = parser.parse_args()
    output = render()
    if args.write:
        PAGE.write_text(output, encoding="utf-8")
    elif output != PAGE.read_text(encoding="utf-8"):
        raise SystemExit("Stale glucose report")
    print("Verified", len(output.encode()), "bytes")
