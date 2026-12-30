"""Script-free Korean and English report of the locked four-checkpoint study."""

from __future__ import annotations

import argparse

if __package__:
    from . import meal_path_assets as assets
    from .sensor_paper_theme import CSS
    from .sensor_paper_theme import pair as p
else:
    import meal_path_assets as assets
    from sensor_paper_theme import CSS
    from sensor_paper_theme import pair as p

PAGE = assets.m.ROOT.parents[1] / "docs/research/meal-path.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
SITE = "../?lang=auto#world/calibration/meals/path"
CHECKS = tuple(assets.m.HORIZONS)
NAMES = {
    "hold": p("마지막 값 유지", "Hold last"),
    "linear": p("시점별 회귀", "Linear fits"),
    "gru": p("전신 + GRU", "Body + GRU"),
    "sensor": p("센서 GRU", "Sensor GRU"),
    "decay": p("감쇠 보정", "Decay"),
    "body": p("모의 조직액", "Tissue sim"),
}
INK = {"hold": "#a64b17", "linear": "#00655a", "gru": "#5e49a6"}
DASH = {"hold": "8 4", "linear": "none", "gru": "2 4"}
THEME = """
header{max-width:1080px}
header p{max-width:1000px}
.picker{margin-bottom:4px}
.picker label{padding:7px 13px}
.charts,.tables{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}
figure{padding:20px 22px 15px}
.print-link{display:none}
figcaption{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:6px}
figcaption small{font-weight:normal;letter-spacing:0;font-size:.81rem}
figure svg{width:100%;display:block;height:auto;font-family:Arial,sans-serif;font-variant-numeric:tabular-nums}
.legend{flex-wrap:wrap;margin:10px 0 14px;gap:8px 24px}
.legend strong{display:flex;align-items:center;gap:6px;font-size:.92rem;white-space:nowrap}
.legend svg{width:38px;height:15px}
.results{display:none;font-variant-numeric:tabular-nums}
.tables{margin:0 0 10px}
.tables table{border-top:1px solid var(--line)}
.tables th,.tables td{padding:10px 9px}
.tables caption{padding:12px 0 8px;margin-bottom:0;font-size:.88rem;color:var(--dim)}
.focus{display:none}
.win{font-weight:bold;color:var(--teal);box-shadow:inset 0 -2px var(--teal)}
.take{border-left:4px solid var(--teal);background:#e8f0eb;padding:12px 16px;margin-top:18px}
.take p{font-size:.97rem}
.delays{--first:118px;--last:144px;margin-top:1em}
.delays figcaption{margin-bottom:.45em}
.delays .plot{height:56px}
.delays .site b{font-size:.92rem}
.delays .value small{font-size:.8rem}
.refs{padding-left:18px}
.refline{font-size:.85rem;color:var(--dim);margin-top:1.1rem}
@media(max-width:1050px){.charts,.tables{grid-template-columns:1fr}.tables{gap:5px}}
@media(max-width:620px){
 .legend{display:flex;gap:6px 15px}
 .legend strong{font-size:.82rem}
 .legend svg{width:23px}
 .picker label{font-size:.83rem;padding:8px 9px}
 .tables th,.tables td{padding:10px 4px}
 figcaption{font-size:1.1rem}
 figure{padding:16px 10px 12px}
 .delays{--first:0;--last:0;padding-inline:13px}
 .delays .plot{height:36px}
 .delays .value small{font-size:.7rem}
 .take{padding:8px 12px}
}
@media(max-width:370px){
 .picker label{font-size:.78rem;padding-inline:7px}
 .tables th,.tables td{padding-inline:2px}
 .legend{gap:6px 10px}
 .legend svg{width:18px}
 .delays .site b{font-size:.82rem}
}
@media print{
 h1{font-size:22pt}
 h2{margin-top:1em;font-size:16pt}
 .kicker,.note,.guide{font-size:9.6pt}
 .charts,.tables{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
 .tables table{font-size:8.6pt}
 .tables th,.tables td{padding:6px 3px}
 .tables caption{padding:8px 0 5px}
 .legend{margin:6px 0 10px;gap:24px}
 figure{padding:11px 8px 5px}
 figcaption{font-size:11.5pt}
 figcaption small{font-size:8.7pt}
 .take{padding:8px 11px;margin-top:10px}
 .take p,.text p{font-size:10.2pt}
 .online{display:none}
 .print-link{display:block;margin-top:1rem;font-size:10pt;color:var(--teal)}
 article{margin-top:0;break-before:page}
 .text{margin:6px 0;gap:18px}
 .text h3{margin:6px 0}
 .delays{--first:112px;--last:132px;padding:12px 16px}
 .delays .plot{height:42px}
 .delays .site b,.delays .value{font-size:9.6pt}
 .delays .site small,.delays .value small,.axis{font-size:8.5pt}
 .refs,.refline{font-size:9.1pt}
 main .focus,main .results{display:none!important}
 main .summary{display:block!important}
}
"""


def picker():
    inputs, labels, rules = [], [], []
    for at in (0, *CHECKS):
        ident = f"at{at}"
        label = p("네 시점", "All four") if at == 0 else f"+{at}"
        inputs.append(
            f'<input type="radio" name="time" id="{ident}"{" checked" if not at else ""}>'
        )
        labels.append(f'<label for="{ident}">{label}</label>')
        rules.extend(
            [
                f"#{ident}:checked~.picker [for={ident}]"
                + "{color:white;background:var(--teal)}",
                f"#{ident}:focus-visible~.picker [for={ident}]"
                + "{outline:3px solid var(--orange);outline-offset:3px}",
                f"#{ident}:checked~.panel{at}" + "{display:block}",
                f"#{ident}:checked~.charts .col{at}" + "{display:block}",
            ]
        )
    html = (
        "".join(inputs)
        + '<div class="picker"><b>'
        + p("식후 경과 시간(분)", "Minutes after eating")
        + "</b>"
        + "".join(labels)
        + "</div>"
    )
    return html, "\n".join(rules)


def sign(x):
    return f"{x:+.2f}".replace("-", "−")


def interval(a):
    lo, hi = a["interval"]
    return f"{sign(a['difference'])} [{sign(lo)}, {sign(hi)}]"


def symbol(kind, x, y):
    if kind == "linear":
        return f'<circle cx="{x}" cy="{y}" r="5.3"/>'
    if kind == "hold":
        return f'<rect x="{x - 4.5}" y="{y - 4.5}" width="9" height="9"/>'
    return f'<path d="M{x} {y - 6.5}l6.5 6.5-6.5 6.5-6.5-6.5Z"/>'


def legend():
    items = []
    for key, ink in INK.items():
        items.append(f"""<strong style="color:{ink}"><svg aria-hidden="true" viewBox="0 0 40 16" fill="{ink}">
        <path d="M0 8H40" stroke="{ink}" stroke-width="2.5" stroke-dasharray="{DASH[key]}"/>{symbol(key, 20, 8)}</svg>{NAMES[key]}</strong>""")
    return '<div class="legend">' + "".join(items) + "</div>"


def chart(name, obj):
    n = obj["people"]
    m = obj["meals"]
    size = p(f"{n}명 · {m}끼", f"{n} people · {m} meals")
    x = [62, 193, 324, 455]

    def y(value):
        if value < 8 or value > 26:
            raise ValueError("Revisit the MAE axis")
        return round(180 - (value - 8) * 9, 3)

    lines, shades, marks = [], [], []
    for at, a in zip(CHECKS, x, strict=True):
        lines.append(
            f'<path d="M{a} 16V181" stroke="#d6e0df"/><text x="{a}" y="205" text-anchor="middle">+{at}</text>'
        )
        shades.append(
            f'<rect class="focus col{at}" x="{a - 22}" y="12" width="44" height="175" rx="6" fill="#e3eeea"/>'
        )
    for v in (8, 12, 16, 20, 24):
        lines.append(
            f'<path d="M44 {y(v)}H482" stroke="#d6e0df"/><text x="30" y="{y(v) + 5}" text-anchor="end">{v}</text>'
        )
    for key in ("hold", "gru", "linear"):
        pts = list(zip(x, map(y, obj["methods"][key]["point_mae"]), strict=True))
        coords = " ".join(f"{a},{b}" for a, b in pts)
        tone = INK[key]
        marks.append(
            f'<polyline points="{coords}" fill="none" stroke="{tone}" stroke-width="2.8" stroke-dasharray="{DASH[key]}"/>'
        )
        marks.append(
            f'<g fill="{tone}" stroke="white" stroke-width="1.3">'
            + "".join(symbol(key, a, b) for a, b in pts)
            + "</g>"
        )
    return f"""<figure><figcaption>{name}<small>{size}</small></figcaption>
    <svg role="img" aria-label="MAE (mg/dL) · 75, 90, 105, 120 min" viewBox="0 0 502 216" font-size="17" fill="#40565c">
    {"".join(shades)}{"".join(lines)}{"".join(marks)}
    </svg></figure>"""


def table(name, obj, at):
    pos = CHECKS.index(at) if at else None
    title = p("네 시점 평균", "Mean over four") if pos is None else f"+{at} min"
    coverage = (
        p("네 점 포함", "All four") if pos is None else p("한 점 포함", "Covered")
    )

    def value(kind, stat):
        row = obj["methods"][kind]
        if pos is None:
            return row["joint" if stat == "coverage" else stat]
        return row["point_" + stat][pos]

    low = min(value(k, "mae") for k in NAMES)
    rows = []
    for key, label in NAMES.items():
        mae = value(key, "mae")
        css = ' class="win"' if mae == low else ""
        rows.append(f"""<tr><th scope="row">{label}</th><td{css}>{mae:.2f}</td>
         <td>{sign(value(key, "bias"))}</td><td>{value(key, "width"):.1f}</td><td>{value(key, "coverage"):.1%}</td></tr>""")
    return f"""<table><caption>{name} &nbsp; / &nbsp; {title}</caption>
    <thead><tr><th scope="col">{p("모형", "Method")}</th><th scope="col">MAE</th>
    <th scope="col">{p("편향", "Bias")}</th><th scope="col">{p("폭", "Width")}</th><th scope="col">{coverage}</th></tr></thead>
    <tbody>{"".join(rows)}</tbody></table>"""


def panel(groups, at):
    hint = (
        p(
            "마지막 열은 한 끼에 네 점이 모두 예측 구간에 든 비율입니다. 목표는 90%였습니다.",
            "The last column shows the fraction of meals with all four readings inside the band. The target was 90%.",
        )
        if not at
        else p(
            f"마지막 열은 +{at}분의 값만 구간에 든 비율입니다. 네 점이 모두 든 비율은 ‘네 시점’에서 확인하세요.",
            f"Coverage here is for +{at} min alone. Select All four for the joint result.",
        )
    )
    return f"""<section class="results panel{at}{" summary" if not at else ""}">
    <div class="tables">{"".join(table(name, obj, at) for name, obj in groups)}</div>
    <p class="guide">{p("평균 절대오차(MAE), 편향(예측−관측), 구간 폭은 mg/dL 단위입니다. 가장 낮은 MAE에 밑줄을 그었습니다.", "MAE, bias (prediction minus observation) and mean width are in mg/dL. Underlining marks the lowest MAE.")} {hint}</p></section>"""


def delay_chart(dev, ext):
    rows = []
    for title, result in ((p("듀크", "Duke"), ext), (p("브르노", "Brno"), dev)):
        for key in ("linear", "gru"):
            a = result["mae"][key]
            lo, hi = a["interval"]
            delta = a["difference"]
            if not -2.5 < lo < delta < hi < 2.5:
                raise ValueError("Inspect the delay axis")
            rows.append(f"""<div class="estimate {"loss" if delta > 0 else "gain"}">
            <div class="site"><b>{title} · {p("회귀", "Linear") if key == "linear" else "GRU"}</b><small>{a["ontime"]:.2f} → {a["delayed"]:.2f}</small></div>
            <div class="plot" aria-hidden="true"><i style="left:{50 + lo * 20:.4f}%;width:{(hi - lo) * 20:.4f}%"></i><b style="left:{50 + delta * 20:.4f}%"></b></div>
            <div class="value"><b>{sign(delta)}</b><small>[{sign(lo)}, {sign(hi)}]</small></div></div>""")
    return f"""<figure class="delays">
    <figcaption>{p("5분 전의 측정값을 쓰면 오차는 얼마나 늘어날까?", "How much does five-minute staleness cost?")}</figcaption>
    <p class="guide">{p("평소보다 5분 앞선 세 구간에서 식후 측정값을 읽었습니다. 점은 평균 절대오차의 증가량(mg/dL), 선은 사람 단위 95% 구간입니다.", "We moved all three sensor windows five minutes earlier. Dots show increases in MAE (mg/dL), lines show 95% intervals from participant resampling.")}</p>
    {"".join(rows)}
    <div class="axis"><span>−2.5</span><span>0</span><span>+2.5</span></div></figure>"""


def interpretation(dev, ext):
    d = ext["duke"]["all"]
    b = dev["all"]
    both = ext["paired"]["both"]
    transfer = both["paired"]["gru_vs_linear"]["mae"]
    late = d["delay"]
    late_dev = dev["delay"]
    worse = (
        late["people"]
        - late["mae"]["linear"]["improved"]
        - late["mae"]["linear"]["ties"]
    )
    device = d["paired"]["gru_vs_sensor"]["mae"]
    return f"""<article>
    <h2>{p("센서 기록의 시각과 모형의 한계", "Sensor timing and limits of the models")}</h2>
    {delay_chart(late_dev, late)}
    <p class="note">{p(f"브르노 {late_dev['meals']}끼와 듀크 {late['meals']}끼에서 입력 시각만 바꿔 비교했습니다. 듀크에서는 {worse}명 모두 회귀 오차가 커졌습니다. 실제 기기의 전송 지연은 이 실험으로 알 수 없습니다.", f"We paired {late_dev['meals']} Brno meals and {late['meals']} Duke meals with unchanged fits. Regression error rose in {worse} of {late['people']} Duke participants. This sensitivity check cannot measure actual transmission delays.")}</p>
    <div class="text">
    <section><h3>{p("입력과 학습", "Information at forecast time")}</h3>
    <p>{p("직전 하루를 15분씩 나눠 마지막 구간은 식전 기준값으로 두었습니다. 앞선 95구간 중 76개 이상에서 중앙값을 구해 평소 수준과 변동 폭을 계산했습니다. 식후 15·30·60분에는 각각 직전 5분 안의 마지막 값을 사용했습니다.", "The final 15 min of the previous day supplied the baseline. Medians of at least 76 prior quarter hours out of 95 gave a typical level and spread. At 15, 30 and 60 min we took the latest reading within the preceding five minutes.")}</p>
    <p>{p("영양소로 모의한 조직액 곡선에 60분 오차를 시정수 45분으로 감쇠시켜 더했습니다. 시점별 회귀와 순환 신경망(GRU)은 남은 차이를 학습했습니다. GRU는 은닉 상태가 8차원인 세 모형의 평균입니다.", "The discrepancy at 60 min decays with a 45-minute time constant on top of a simulated tissue response to nutrients. Separate regressions and a gated recurrent unit (GRU) learn residual corrections. We average three GRUs with eight hidden units each.")}</p>
    <p>{p(f"가상 전신 정보를 포함한 GRU와 이를 제외한 GRU의 듀크 오차 차이는 {interval(device)} mg/dL였습니다. 모의 정보가 유용한지는 불확실합니다.", f"In Duke, GRU MAE with versus without the simulation differed by {interval(device)} mg/dL. Its added value is uncertain.")}</p>
    <p>{p("네 시점의 오차를 예측 시간의 제곱근으로 나눈 뒤 한 끼에서 가장 큰 절대값의 90백분위를 구했습니다. 브르노에서 계수와 구간을 고정한 뒤 듀크에서 평가했습니다.", "We scaled errors by the square root of time since prediction and took the 90th percentile of the largest absolute scaled error per meal. We froze models and bands in Brno before testing in Duke.")}</p>
    </section>
    <section><h3>{p("검증과 해석", "Evaluation and transfer")}</h3>
    <p>{p(f"하루 기록이 있는 브르노 597끼 중 추가 시점의 센서값이 없는 11끼를 제외했습니다. 참여자를 여섯 묶음으로 나눠 네 묶음에서 학습하고 한 묶음에서 구간을 보정하고 남은 묶음에서 평가했습니다. 회귀의 네 점 포함률은 브르노 {b['methods']['linear']['joint']:.1%}, 듀크 {d['methods']['linear']['joint']:.1%}였습니다.", f"We excluded 11 of 597 Brno meals with missing checkpoints. Of six participant groups we used four for training, one for calibration and one for testing in rotation. Joint coverage for linear fits fell from {b['methods']['linear']['joint']:.1%} in Brno to {d['methods']['linear']['joint']:.1%} in Duke.")}</p>
    <p>{p("참여자별로 식사 오차를 평균한 뒤 사람마다 같은 비중을 두었습니다. 고정된 예측에서 사람 단위로 10,000번 복원 추출했습니다. 주변 식사와 이후 측정 유무로 평가 대상을 정했습니다.", "We averaged meals within person and gave each person equal weight. Intervals condition on the fits and resample people 10,000 times. Eligibility depends on surrounding meals and follow-up readings.")}</p>
    <p>{p(f"별도 CGMacros 자료의 두 기기에서 같은 {both['people']}명의 셰이크 {both['meals']}끼를 대조했습니다. 분 단위 보간 때문에 75분까지 기다린 것으로 가정하고 90·105·120분만 채점했습니다. 두 기기 평균 GRU−회귀 차이는 {interval(transfer)} mg/dL였습니다. 실시간 도착은 확인할 수 없습니다.", f"Separately, {both['people']} people wore paired CGMacros sensors for {both['meals']} shakes. Because values were interpolated, we assumed availability at 75 min and scored 90, 105 and 120 only. GRU minus regression averaged {interval(transfer)} mg/dL across devices. Real-time availability is unknown.")}</p>
    </section></div>
    <ol class="refs">
    <li>Saclova et al. <a href="https://doi.org/10.13026/hv8f-3w60">BUT CGM v1.0.0</a>, PhysioNet · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. {p("단위 변환, 식사 정렬, 모형 학습과 구간 보정.", "Unit conversion, aligned meals, training and band calibration.")}</li>
    <li>Contains information from Cho, Kim, Bent &amp; Dunn. <a href="https://doi.org/10.13026/aw6y-fc44">BIG IDEAs Lab v1.1.3</a>, PhysioNet · <a href="https://opendatacommons.org/licenses/by/1-0/">ODC Attribution 1.0</a>.</li>
    <li>Gutierrez-Osuna, Kerr, Mortazavi &amp; Das. <a href="https://doi.org/10.13026/3z8q-x658">CGMacros v1.0.0</a>, PhysioNet · <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a>. {p("비영리 연구용으로 선별한 식사와 오차를 집계했습니다. 파생 자료에도 같은 조건이 적용됩니다.", "Selected shakes and aggregated errors for noncommercial research. The same terms cover adapted material.")}</li></ol>
    <p class="refline"><a href="{REPO}/blob/{assets.m.PLAN}/tools/evidence/MEAL_PATH_PLAN.md">{p("분석 계획", "Analysis plan")}</a> &nbsp; / &nbsp;
    <a href="{REPO}/tree/{assets.transfer.LOCK}/tools/evidence">{p("검증 전 고정한 모형", "Frozen model")}</a> &nbsp; / &nbsp;
    <a href="{REPO}/blob/main/tools/evidence/MEAL_PATH.md">{p("전체 결과와 재현 방법", "Full results and reproduction")}</a></p>
    </article>"""


def render():
    _, dev, ext = assets.load()
    groups = [
        (p("듀크 · 외부 검증", "Duke · External"), ext["duke"]["all"]),
        (p("브르노 · 내부 검증", "Brno · Internal"), dev["all"]),
    ]
    pick, rules = picker()
    obj = ext["duke"]["all"]
    results = obj["methods"]
    linear = results["linear"]["mae"]
    gru = results["gru"]["mae"]
    hold = results["hold"]["mae"]
    primary = obj["paired"]["gru_vs_linear"]["mae"]
    n = primary["improved"]
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>식후 두 번째 시간 · The second hour · Human World Model</title><style>{CSS}{THEME}{rules}</style>
</head>
<body>
<input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>
<header>
<div class="kicker">55 &nbsp; / &nbsp; {p("연구 초안 · 브르노와 듀크 717끼 · 별도 기기 비교 258끼", "RESEARCH DRAFT · 717 MEALS · SEPARATE DEVICE CHECK ON 258 SHAKES")}</div>
<h1>{p("식후 한 시간 뒤, 센서값은 어떻게 달라질까?", "Can we forecast the second hour after eating?")}</h1>
<p>{p(f"식후 60분에 75·90·105·120분의 센서 변화를 한 번에 예측했습니다. 듀크 131끼에서 평균 절대오차는 순환 신경망(GRU) {gru:.2f}, 시점별 회귀 {linear:.2f}, 마지막 값 유지 {hold:.2f} mg/dL였습니다.", f"At 60 minutes we forecast changes from premeal sensor glucose at 75, 90, 105 and 120 minutes. Across 131 Duke meals, mean absolute error was {gru:.2f} mg/dL for the recurrent network (GRU), {linear:.2f} for separate regressions and {hold:.2f} for holding the last reading.")}</p>
<div class="note">{p("이전에 검토한 공개 자료의 후향 분석입니다. 개인의 혈당이나 장기 상태를 확정하거나 투약·식단을 결정하는 데 사용할 수 없습니다.", "Retrospective analysis of previously examined datasets. The results cannot establish an individual's blood glucose or organ state, or guide medication or diet.")}</div>
<div class="links"><a href="{SITE}">{p("3D에서 비교하기", "Compare in 3D")} ↗</a><a href="./meal-day.html">{p("한 시점만 예측한 이전 연구", "Previous single-target study")} →</a></div>
</header>
{pick}
<p class="guide">{p("아래 그래프는 각 시점의 평균 절대오차(mg/dL)를 보여줍니다. 낮을수록 관측값에 가깝습니다.", "The charts show mean absolute error (mg/dL) at each time. Lower is closer to the recorded value.")} <span class="online">{p("시간을 고르면 두 표의 값이 함께 바뀝니다.", "Selecting a time updates both tables.")}</span></p>
{legend()}
<div class="charts">{"".join(chart(*group) for group in groups)}</div>
{"".join(panel(groups, at) for at in (0, *CHECKS))}
<div class="take"><p>{p(f"주 비교인 듀크의 GRU 오차에서 회귀 오차를 빼면 {interval(primary)} mg/dL였습니다. GRU가 더 정확했던 사람은 14명 중 {n}명이었고 95% 구간은 0을 포함했습니다.", f"The primary Duke result, GRU minus regression MAE, was {interval(primary)} mg/dL. The GRU improved errors in {n} of 14 people and the 95% interval included zero.")}</p>
<p>{p("듀크에서는 마지막 값을 유지하면 75분 오차가 가장 작았지만 120분에는 회귀가 앞섰습니다. 마지막 값을 유지하는 방법으로는 상승이나 하락을 표현할 수 없습니다.", "Holding the last value gave the lowest error at 75 minutes in Duke. Regression led at 120 minutes. A constant forecast misses any rise or fall.")}</p></div>
<div class="print-link"><a href="https://yj-yu.github.io/human-worldmodel/research/meal-path.html">{p("웹에서 시점별 표 보기", "Explore the tables by time online")}</a> &nbsp; / &nbsp; <a href="https://yj-yu.github.io/human-worldmodel/?lang=auto#world/calibration/meals/path">{p("3D 실험 열기", "Open the 3D experiment")}</a></div>
{interpretation(dev, ext)}
</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}">Human World Model · 3D ↗</a></footer>
</body></html>
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    text = render()
    if parser.parse_args().write:
        PAGE.write_text(text, encoding="utf-8")
    elif PAGE.read_text(encoding="utf-8") != text:
        raise SystemExit("Regenerate meal-path.html")
