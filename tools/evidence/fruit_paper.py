"""Render the bilingual paper from the checked public Bath summary alone."""

from __future__ import annotations

import argparse

if __package__:
    from . import fruit_assets as assets
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    import fruit_assets as assets
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p

ROOT = assets.study.source.ROOT
PAGE = ROOT / "docs/research/fruit.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
SITE = "../?lang=auto#world/calibration"
TITLE = p(
    "같은 스무디를 천천히 마시면 혈당은 어떻게 달라질까?",
    "What changes when you drink the same smoothie slowly?",
)
METER = p("손끝 채혈", "Capillary")
CGM = p("연속혈당계", "CGM")
NAMES = {
    "SLOW-PRODUCT": p("30분 − 2분", "30 min − 2 min"),
    "DOSE-PRODUCT": p("소량 − 기본", "Small − Standard"),
    "FIBRE-PRODUCT": p("이눌린 추가 − 기본", "Inulin − Standard"),
    "CONTROL-PRODUCT": p("포도당 − 기본", "Glucose − Standard"),
    "WHOLE-PRODUCT": p("통과일 − 기본", "Whole − Standard"),
    "BLEND-WHOLE": p("갈아 마신 과일 − 통과일", "Blended − Whole"),
}
THEME = """
main,article{font-variant-numeric:tabular-nums}
header{max-width:1100px;padding-bottom:22px}
header p{max-width:940px}
header .note{max-width:950px}
#meter:checked~.switch label[for=meter],#cgm:checked~.switch label[for=cgm]{color:white;background:var(--teal)}
#meter:focus-visible~.switch label[for=meter],#cgm:focus-visible~.switch label[for=cgm]{outline:3px solid var(--orange);outline-offset:3px}
#meter:checked~.cgm,#cgm:checked~.meter{display:none}
.switch,.key{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.switch{border-top:1px solid var(--line);padding:16px 0 8px}
.switch b{margin-right:10px}
.key{font-weight:bold;color:var(--dim);gap:6px 18px;font-size:.86rem;margin:8px 0}
.key i{display:inline-block;width:19px;border-top:3px solid;margin-right:5px;vertical-align:middle}
.key .actual{color:var(--orange)}
.key .model{color:#415780}
.key .model i{border-top-style:dashed}
.key .fit{color:var(--teal)}
.key .actual i{border:0;width:9px;height:9px;background:currentColor;border-radius:50%}
.key .band{background:#f9e0c8;padding:0 4px;font-weight:400}
figure{padding:20px 22px 12px}
figcaption{font-size:1.16rem}
figure svg{display:block;width:100%;height:auto;overflow:visible}
svg text{font-family:Arial,sans-serif;fill:var(--dim);font-size:14px}
.guide{font-size:.88rem;margin-top:5px}
.guide strong,.em{color:var(--teal)}
.ribbon{padding:13px 18px;background:#e5efe9;border-left:4px solid var(--teal);font-size:.94rem;margin:15px 0 0}
.ribbon b{color:var(--teal)}
h2{margin-top:1.2em}
.scores{font-size:1rem}
.scores td{width:14%}
.scores small,.halves small{font-size:.75rem}
.scores tr th:first-child{width:30%}
.scores tr td.best{font-weight:bold;color:var(--teal);text-decoration:underline;text-underline-offset:3px}
.scores th,.scores td{padding-inline:14px}
.halves{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:18px}
.halves td{width:18%}
.halves th:first-child{width:46%}
.halves thead small{display:none}
.text{margin-top:18px}
.text h3{font-size:1.11rem;color:var(--teal)}
.refs{line-height:1.62}
.refs a{white-space:normal}
@media(max-width:1090px){
 .halves{grid-template-columns:1fr}
 .scores th,.scores td{padding-inline:8px}
}
@media(max-width:650px){
 .switch b{width:100%}
 .scores,.halves table{font-size:clamp(12px,3.25vw,15px)}
 .scores th,.scores td{padding:9px 3px}
 .scores td{width:15%}
 .scores tr th:first-child{width:25%}
 .key{font-size:13px;gap:6px 12px}
 .scores small,.halves small{font-size:11px}
 figure{padding:14px 12px 9px}
 .ribbon{font-size:.91rem;padding:12px 14px}
 svg text{font-size:16px}
}
@media(max-width:374px){
 .scores,.halves table{font-size:clamp(10px,3.48vw,12px)}
 .scores th,.scores td{padding:8px 1px}
 .scores small,.halves small{font-size:10px}
 .scores thead th,.halves thead th{white-space:normal}
 figcaption{font-size:1.05rem}
 figure{padding-inline:8px}
}
@media print{
 :root{font-size:10.5pt;line-height:1.44}
 .switch{display:none}
 .key{font-size:9pt}
 .forests,.halves{grid-template-columns:1fr 1fr;gap:12px}
 .forests{margin:9px 0}
 figure{padding:12px 10px 6px}
 figcaption{font-size:10.5pt}
 .scores{font-size:10pt}
 .scores th,.scores td{padding:7px 9px}
 .halves table{font-size:8.6pt}
 .halves th,.halves td{padding:7px 3px}
 .halves caption{font-size:10.5pt}
 .text{gap:20px;margin:8px 0}
 .text h3{font-size:11.6pt}
 .text p{font-size:10.2pt}
 .refs{font-size:9.1pt}
 .ribbon{padding:10px 13px}
 .guide{font-size:9.6pt}
 h2{font-size:16.5pt}
 article h2{margin-top:0}
 header{padding:0 0 8px}
 header p{font-size:11.5pt}
 h1{font-size:22pt}
}
"""


def sign(x, n=2):
    return f"{x:+.{n}f}".replace("-", "−")


def interval(row):
    return (
        f"{sign(row['delta'])} [{sign(row['interval'][0])}, {sign(row['interval'][1])}]"
    )


def figure(score, clock, slug, code, title):
    """A fixed common scale keeps both comparisons and both instruments aligned."""
    data = score["conditions"][code]
    y = data["observed"]
    series = [data["predicted"]["solver"], data["predicted"]["corrected"], y["mean"]]
    content = []

    def x(t):
        return 39 + t * 3.3

    def ordinate(v):
        if not -36 <= v <= 45:
            raise ValueError("Review plot limits")
        return 121 - 2.35 * v

    def points(a):
        return [
            f"{x(t):.2f},{ordinate(v):.2f}" for t, v in zip(clock, [0, *a], strict=True)
        ]

    for tick in [-30, -15, 0, 15, 30, 45]:
        h = ordinate(tick)
        color = "#8a9f99" if tick == 0 else "#d6e1dc"
        content.append(
            f'<path d="M39 {h}H435" stroke="{color}"/><text x="30" y="{h + 5}" text-anchor="end">{str(tick).replace("-", "−")}</text>'
        )
    for t in clock:
        content.append(f'<text x="{x(t)}" y="226" text-anchor="middle">{t}</text>')
    lo, hi = y["interval"]
    region = points(lo) + list(reversed(points(hi)))
    content.append(
        f'<polygon points="{" ".join(region)}" fill="#e69139" opacity=".22"/>'
    )
    for j, (values, c) in enumerate(
        zip(series, ["#415780", "#00655a", "#a43d15"], strict=True)
    ):
        stroke = ' stroke-dasharray="7 5"' if j == 0 else ""
        content.append(
            f'<polyline points="{" ".join(points(values))}" fill="none" stroke="{c}" stroke-width="2.7" stroke-linejoin="round"{stroke}/>'
        )
    for t, v in zip(clock, [0, *y["mean"]], strict=True):
        content.append(
            f'<circle cx="{x(t)}" cy="{ordinate(v):.2f}" r="4.35" fill="#a43d15" stroke="white" stroke-width="1.45"/>'
        )
    aid = slug + "-" + code
    return f"""<figure>
<figcaption id="{aid}">{title}</figcaption>
<div class="guide">{p("변화량의 차이", "Difference of changes")} · mg/dL</div>
<svg role="img" aria-labelledby="{aid}" viewBox="0 0 452 236" xmlns="http://www.w3.org/2000/svg">{"".join(content)}</svg>
<small>{p("첫 모금부터 지난 시간(분)", "Minutes from the first sip")}</small>
</figure>"""


def panel(report, channel, label):
    score = report["contrasts"][channel]
    slug = "meter" if channel == "capillary" else "cgm"
    cases = score["conditions"]
    slow = cases["SLOW-PRODUCT"]
    measured = slow["observed"]["mean"]
    base = slow["predicted"]["solver"][3]
    fit = slow["predicted"]["corrected"][3]
    titles = [
        ("SLOW-PRODUCT", p("같은 스무디, 30분 − 2분", "Same smoothie, 30 min − 2 min")),
        (
            "CONTROL-PRODUCT",
            p("포도당 음료 − 기본 스무디", "Glucose drink − standard smoothie"),
        ),
    ]
    figures = "".join(figure(score, report["clock_min"], slug, k, t) for k, t in titles)
    return f"""<section class="{slug}">
<div class="forests">{figures}</div>
<div class="ribbon"><b>{label} · </b>{p(f"천천히 마신 날과 빠르게 마신 날의 변화량 차이는 15분에 {sign(measured[0], 1)}, 60분에 {sign(measured[3], 1)} mg/dL였습니다. 60분 예측은 전신 모형이 {sign(base, 1)}, 보정 모형이 {sign(fit, 1)} mg/dL였습니다.", f"Slow minus standard intake gave {sign(measured[0], 1)} at 15 minutes and {sign(measured[3], 1)} mg/dL at 60 minutes. At 60 minutes the body model predicted {sign(base, 1)} and the corrected model predicted {sign(fit, 1)} mg/dL.")}</div>
</section>"""


def errors(report):
    rows = []
    for key, tag in (
        ("meals", p("한 끼", "Meal")),
        ("contrasts", p("두 조건", "Pair")),
    ):
        for channel, label in (("capillary", METER), ("sensor", CGM)):
            entry = assets.mae(report[key][channel])
            best = min(entry.values())
            cells = []
            for k in ("zero", "mean", "solver", "direct", "corrected"):
                cls = ' class="best"' if entry[k] == best else ""
                cells.append(f"<td{cls}>{entry[k]:.2f}</td>")
            rows.append(
                f'<tr><th scope="row">{tag}<small>{label}</small></th>{"".join(cells)}</tr>'
            )
    return f"""<table class="scores">
<thead><tr><th scope="col">{p("목표", "Target")}</th>
<th scope="col">{p("변화 0", "Zero")}</th><th scope="col">{p("평균", "Mean")}</th>
<th scope="col">{p("전신", "Body")}</th><th scope="col">{p("회귀", "Ridge")}</th><th scope="col">{p("보정", "Fit")}</th></tr></thead>
<tbody>{"".join(rows)}</tbody></table>"""


def averages(report, channel, title):
    rows = []
    for code, label in NAMES.items():
        case = report["contrasts"][channel]["conditions"][code]["duration_mean"]
        values = [
            case["observed"]["mean"],
            *[case["predicted"][k] for k in ("solver", "corrected")],
        ]
        cols = "".join(f"<td>{sign(v)}</td>" for v in values)
        rows.append(f'<tr><th scope="row">{label}</th>{cols}</tr>')
    return f"""<table><caption>{title} <small>mg/dL</small></caption>
<thead><tr><th scope="col">A − B</th><th scope="col">{p("실측", "Data")}</th>
<th scope="col">{p("전신", "Body")}</th><th scope="col">{p("보정", "Fit")}</th></tr></thead>
<tbody>{"".join(rows)}</tbody></table>"""


def methods(r):
    gap = assets.mae(r["devices"]["all"])
    rec = assets.mae(r["reconstruction"])
    ca = interval(r["contrasts"]["capillary"]["contrasts"]["corrected_vs_solver"])
    cg = interval(r["contrasts"]["sensor"]["contrasts"]["corrected_vs_solver"])
    return f"""<article>
<h2>{p("두 시간 동안의 평균 차이", "Mean differences across two hours")}</h2>
<p>{p("각 식사에서 식전 대비 변화를 구하고 같은 사람의 두 식사를 비교했습니다. 일곱 점을 직선으로 이어 적분한 뒤 120분으로 나눴습니다. 음수도 포함하므로 혈당지수와 정의가 다릅니다.", "For each person we subtracted two changes from their respective baselines. We integrated the difference by trapezoids over seven samples and divided by 120 minutes. This signed quantity includes negative values and differs from the glycemic index.")}</p>
<div class="halves">{averages(r, "capillary", METER)}{averages(r, "sensor", CGM)}</div>
<div class="guide">{p("기본은 가용 탄수화물 50 g과 식이섬유 5 g이 들어 있는 스무디입니다. 소량은 탄수화물 30 g, 이눌린을 더한 조건은 총 식이섬유 10 g입니다. 기본과 느린 조건의 실제 섭취 시간은 각각 2±1분, 30±4분이었습니다. 모형에는 두 집단 평균을 사용했습니다.", "Standard refers to a smoothie with 50 g available carbohydrate and 5 g fibre. The smaller serving has 30 g available carbohydrate. Adding inulin brings total fibre to 10 g. Standard and slow intake took 2±1 and 30±4 minutes, respectively. The simulator uses the group means.")}</div>
<div class="text">
<section>
<h3>{p("어떤 정보를 숨겼나", "What did the model get to see?")}</h3>
<p>{p("영국 바스의 건강한 성인 15명이 공복으로 일곱 조건에 한 번씩 참여한 무작위 교차 시험을 재분석했습니다. 0·15·30·45·60·90·120분의 채혈과 센서 측정값을 각 기기의 0분 값과 비교했습니다.", "In a randomized crossover in Bath, UK, 15 healthy adults completed seven fasted visits each. We reanalyzed capillary and sensor readings at minutes 0, 15, 30, 45, 60, 90 and 120 relative to each instrument’s baseline.")}</p>
<p>{p("한 끼를 예측할 때는 한 사람과 한 식품 조건을 모두 빼고 14명 × 6조건으로 학습했습니다. 두 끼를 비교할 때는 양쪽 조건을 모두 빼고 14명 × 5조건으로 다시 학습해 같은 모형으로 A와 B를 예측했습니다.", "Each single-meal fit excluded the test person and the entire condition, leaving 14 people × 6 conditions. Each comparison excluded both conditions as well as the person, training one model on 14 × 5 visits to predict both A and B.")}</p>
<p>{p("전신 모형은 표준 체형과 정해진 섭취 시간을 사용했습니다. 릿지 회귀는 섭취량·섭취 시간·과당 비율·섬유량을 20·45·90분을 기준으로 조합했습니다. 직접 회귀는 변화량을, 보정은 전신 모형의 잔차를 학습했습니다.", "The simulator used a reference body and nominal durations. Ridge regression combined dose, duration, fructose fraction and fibre using 20, 45 and 90 minute time scales. Direct ridge learned each change. The correction learned the residual of the body model.")}</p>
</section>
<section>
<h3>{p("어디서 빗나갔나", "Where did the predictions fail?")}</h3>
<p>{p(f"두 조건의 차이를 예측한 오차는 보정 후 손끝 채혈에서 {ca}, 센서에서 {cg} mg/dL만큼 변했습니다. 대괄호는 예측을 고정하고 사람 15명을 1만 번 재표집한 95% 구간입니다.", f"For paired comparisons, correction changed absolute error by {ca} in capillary readings and {cg} mg/dL in CGM. Brackets show 95% intervals from 10,000 resamples of 15 people with predictions held fixed.")}</p>
<p>{p(f"상하이 자료로 학습한 기기 차이 모형도 시험했습니다. 바스의 식후 630쌍에서 과거 차이만 이용한 오차는 {gap['simple']:.2f}, 모형에 과거 오차를 반영하면 {gap['updated']:.2f} mg/dL였습니다. 15명 모두에서 모형 쪽 오차가 더 컸습니다.", f"We also tested a device model trained in Shanghai. Across 630 post-meal pairs in Bath the past offset gave {gap['simple']:.2f} mg/dL error. The model with feedback gave {gap['updated']:.2f} and lost for all 15 people.")}</p>
<p>{p(f"이미 아는 채혈 곡선에서 센서를 재구성하면 9.7분 단순 지연의 오차가 {rec['shift']:.2f}, 조직액 모형은 {rec['tau_9_7']:.2f} mg/dL였습니다. 이 계산에는 뒤에 측정한 채혈값도 필요합니다.", f"Reconstructing CGM from the known capillary curve gave errors of {rec['shift']:.2f} with a 9.7-minute shift and {rec['tau_9_7']:.2f} mg/dL with the tissue model. Reconstruction uses later capillary readings too.")}</p>
</section></div>
<div class="ribbon">{p("식사마다 한 번씩만 측정해 개인 반응의 반복성을 알 수 없습니다. 재학습과 식품 선택의 불확실성, 다중 비교는 구간에 반영하지 않았습니다. 식단·진단·투약이나 소변 당 농도 판단에 사용하지 마세요.", "One visit per condition leaves repeatability unknown. These descriptive intervals omit refitting and food selection uncertainty and have no multiplicity adjustment. This analysis cannot guide diet, diagnosis, medication or urinary glucose estimates.")}</div>
<div class="refs">
<p>{p("원 연구와 공개 자료", "Original trial and public data")} &nbsp; <a href="https://doi.org/10.1016/j.ajcnut.2025.02.024">Hutchins et al. · AJCN · 2025</a> · <a href="https://clinicaltrials.gov/study/NCT06333184">NCT06333184</a> · <a href="https://doi.org/10.17632/3m82byt9s3.1">Javier Gonzalez · Mendeley Data v1</a> · <a href="https://doi.org/10.6084/m9.figshare.20444397.v3">Jinhao Zhu · Figshare v3</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. {p("측정값의 단위를 변환하고 변화량과 집단 통계를 계산해 모형을 학습했습니다.", "We converted units, calculated changes and group statistics, and fitted models.")}</p>
<p><a href="{REPO}/blob/{r["plan"]}/tools/evidence/FRUIT_TRANSFER_PLAN.md">{p("분석 전 계획", "Plan before scoring")}</a> · <a href="{REPO}/tree/{r["solver_commit"]}/src/human_worldmodel/studio3d/assets">{p("고정한 전신 모형", "Frozen simulator")}</a> · <a href="{REPO}/blob/main/tools/evidence/FRUIT_TRANSFER.md">{p("분석과 재현 절차", "Methods and reproduction")}</a> · <a href="{REPO}/blob/main/tools/evidence/fruit_transfer.json">{p("집계 결과", "Aggregates")}</a> · <a href="./sensor-gap.html">{p("상하이 기기 검증", "Shanghai study")}</a></p>
</div></article>"""


def render():
    r = assets.load()
    cm = r["meals"]["capillary"]["contrasts"]["corrected_vs_solver"]
    vs = interval(cm)
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>같은 스무디를 천천히 마시면 혈당은 어떻게 달라질까? · Meal response · Human Worldmodel</title>
<style>{CSS}{THEME}</style>
</head>
<body>
<input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">← HWM Research</a><label for="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>
<header>
<div class="kicker">51 &nbsp; / &nbsp; {p("연구 초안 · 식후 두 시간", "RESEARCH DRAFT · TWO HOURS AFTER A MEAL")}</div>
<h1>{TITLE}</h1>
<p>{p("같은 양을 평균 30분에 걸쳐 마신 날에는 평균 2분 만에 마신 날보다 15분 뒤 손끝 혈당이 덜 올랐고 한 시간 뒤에는 더 올랐습니다. 모형이 이 반전과 크기를 예측하는지 시험했습니다.", "After the same smoothie, capillary glucose rose less at 15 minutes on the slow day and more at one hour. Could a model predict the reversal and its size? Participants took an average of 30 minutes on the slow day and two minutes on the standard day.")}</p>
<div class="note">{p("바스 교차 시험 15명 · 105회 방문 · 집단 평균의 후향 분석 · 개인별 임상 예측은 검증하지 않았습니다.", "Bath crossover · 15 people · 105 visits · Retrospective group analysis. Individual clinical use is untested.")}</div>
<div class="links"><a href="{SITE}/meals">{p("3D에서 두 조건 비교하기", "Compare the meals in 3D")} ↗</a><a href="{SITE}/meals/edit">{p("섭취량과 시간 조절", "Adjust dose and duration")}</a><a href="{SITE}/devices/bath">{p("기기 검증", "Device transfer")}</a></div>
</header>
<input type="radio" id="meter" name="channel" checked>
<input type="radio" id="cgm" name="channel">
<div class="switch"><b>{p("어떻게 측정했나요?", "Which measurement?")}</b><label for="meter">{METER}</label><label for="cgm">{CGM}</label></div>
<div class="key"><b class="actual"><i></i>{p("실측 평균", "Observed mean")}</b><b class="model"><i></i>{p("전신 모형", "Body model")}</b><b class="fit"><i></i>{p("학습 보정", "Corrected")}</b><span class="band">{p("실측 평균의 95% 구간", "95% interval for the observed mean")}</span></div>
{panel(r, "capillary", METER)}
{panel(r, "sensor", CGM)}
<section>
<h2>{p("한 끼의 변화와 두 조건의 차이", "Predicting one meal and comparing two")}</h2>
<p class="guide">{p("식후 여섯 시점에서 계산한 평균 절대오차입니다. 단위는 mg/dL이며 작을수록 좋습니다. 평균 모형은 학습 자료에서 시점별 평균을 냅니다. 따라서 두 조건의 차이를 항상 0으로 예측합니다.", "Mean absolute error over six post-meal times in mg/dL. Lower is better. The mean uses the training profile at each time and always predicts a zero difference between two meals.")}</p>
{errors(r)}
<p>{p(f"한 끼를 먹은 뒤의 손끝 혈당을 예측할 때 보정 후 15명 중 {cm['improved']}명의 오차가 줄었습니다. 평균 오차 변화는 {vs} mg/dL였습니다. 연속혈당계에서는 단순 평균이 더 정확했습니다. 두 조건을 비교한 오차도 줄지 않아 전신 모형을 그대로 유지했습니다.", f"Correction improved capillary meal estimates for {cm['improved']} of 15 participants. Mean error changed by {vs} mg/dL. The training mean was better for CGM. Errors for paired comparisons also failed to improve, so the original body model remains the default.")}</p>
</section>
{methods(r)}
</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/meals">Human Worldmodel · 3D ↗</a></footer>
</body>
</html>
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    args = parser.parse_args()
    out = render()
    if args.write:
        PAGE.write_text(out, encoding="utf-8")
    elif not PAGE.is_file() or out != PAGE.read_text(encoding="utf-8"):
        raise SystemExit("Regenerate fruit.html with --write")


if __name__ == "__main__":
    main()
