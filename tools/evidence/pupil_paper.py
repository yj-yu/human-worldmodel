"""Bilingual, printable draft on light history and pupil predictions.

Keep the shell and CSS in docs/research/pupil.html. Regenerate the contents
of both articles with --write after reviewing estimates in the pinned reports.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from html import escape
from pathlib import Path

if __package__:
    from .prior_duration_paper import table
else:
    from prior_duration_paper import table

ROOT = Path(__file__).resolve().parent
PAPER = ROOT.parents[1] / "docs/research/pupil.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
DIGESTS = {
    "alignment": "7ed92cef9321c2eafedbd4c26599849b51eb39778dff18775fda0ad990f3b25e",
    "curve": "ea89668eb5861ed8df40d7453c6083f1cdccc1b50666196967adf708f411511c",
    "events": "9b9dfc056dbf1daaac8235be90656af1eec26655ea70ba48fe8dcd486e2a4d6b",
    "fit": "e88269be17e41ed15cd88307658112dc16d931ee0b429402fb2fc3a796ccddcb",
    "forecast": "d4347ee5f06ae5c9946601d174e31b9b86783ef46c4b07ed6efce4a0437aa190",
    "score": "bbb426775c4be9cd12dfae67a197079aef5e4fa70e866c563456b376de62cfd2",
    "screen": "b3321d76305ae727cb077c0b2524f667d892607b4b58d08c0a9ff6ebaf9e540d",
    "timing": "b019c11b128ac89646e98e8cdc2472e8fd65d1936c9f53b2e054107fad6b31d3",
    "transfer": "05d9b1b667d8b116f81b1e57d08bc9da961e3a9db0151a61ff1754a35f66a170",
}


def load(root: Path = ROOT) -> dict:
    data = {}
    for name, digest in DIGESTS.items():
        raw = (root / f"pupil_{name}.json").read_bytes()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError(f"Review revised {name} data before publishing")
        data[name] = json.loads(raw)
    if (
        data["score"]["fit_sha256"] != DIGESTS["fit"]
        or data["transfer"]["primary_sha256"] != DIGESTS["score"]
    ):
        raise ValueError("Prediction or analysis changed")
    for k in ["signals", "conditions"]:
        if data["forecast"][k] != data["screen"][k + "_sha256"]:
            raise ValueError("Display archives changed")
    return data


def num(x, signed=False, precision=3):
    return format(x, ("+" if signed else "") + "." + str(precision) + "f").replace(
        "-", "−"
    )


def interval(delta):
    return "[" + ", ".join(num(x) for x in delta["interval"]) + "]"


def chart(data, lang, t):
    timing = data["timing"]

    def draw(signal):
        x = lambda lag: 54 + lag * 42 + 252
        y = lambda r: 140 - 118 * r
        out = []
        for r in [1, 0.5, 0, -0.5]:
            label = num(r, precision=1)
            out.append(
                f'<path d="M54 {y(r)}H558" stroke="#92a8ad" opacity="{1 if r == 0 else 0.38}"/><text text-anchor="end" x="43" y="{y(r) + 5}">{label}</text>'
            )
        for j in range(-6, 7, 2):
            s = str(j * 10).replace("-", "−")
            out.append(f'<text x="{x(j)}" y="225" text-anchor="middle">{s}</text>')
        for j in (-4, 0):
            out.append(
                f'<path d="M{x(j)} 12V204" stroke="#95aaad" stroke-dasharray="4 4"/>'
            )
        for name, colour in (("Field", "#00695e"), ("Lab", "#a44320")):
            results = timing[name]["common"][signal]["by_light_offset"]
            values = {j: results[str(j)]["mean_r"] for j in range(-6, 7)}
            pairs = " ".join(f"{x(j)},{y(r):.3f}" for j, r in values.items())
            dash = ' stroke-dasharray="7 4"' if name == "Lab" else ""
            out.append(
                f'<polyline data-series="{name}" points="{pairs}" stroke="{colour}" fill="none" stroke-width="3"{dash}/>'
            )
            for j, r in values.items():
                rad = 5 if j in (-4, 0) else 3.4
                point = (
                    f'<circle cx="{x(j)}" cy="{y(r):.3f}" r="{rad}" fill="{colour}"/>'
                    if name == "Field"
                    else f'<rect x="{x(j) - rad}" y="{y(r) - rad:.3f}" width="{rad * 2}" height="{rad * 2}" fill="{colour}"/>'
                )
                out.append(
                    f"<g><title>{name} · {10 * j} s · r = {num(r)}</title>{point}</g>"
                )
        labels = t(
            "조도 기록 시각 − 동공 기록 시각 (초)", "Light time − pupil time (s)"
        )
        a = timing["Field"]["common"][signal]["by_light_offset"]
        desc = t(
            f"야외 활동 포함. −40초에서 r={num(a['-4']['mean_r'])}, 0초에서 r={num(a['0']['mean_r'])}.",
            f"Field r={num(a['-4']['mean_r'])} at −40 s and r={num(a['0']['mean_r'])} at 0 s.",
        )
        return f"""<svg viewBox="0 0 586 269" role="img" aria-label="{desc}">

{"".join(out)}
<text x="306" y="257" text-anchor="middle">{labels}</text>
</svg>"""

    def control(name, title, selected):
        tag = lang + "-" + name
        checked = " checked" if selected else ""
        return f'<input id="{tag}" name="{lang}-type" type="radio" class="{name}"{checked}><label for="{tag}">{title}</label>'

    return f"""<figure class="chart">
{control("recent", t("연속 표본의 차이", "First differences"), True)}
{control("early", t("원래 값", "Levels"), False)}
<div class="key"><i>r</i><b class="good">● {t("일상", "Field")}</b><b class="bad">■ {t("실험실", "Lab")}</b></div>
<div class="recent-panel">{draw("changes")}</div>
<div class="early-panel">{draw("levels")}</div>
<figcaption>{t("그림 1. 같은 사람 안에서 로그 조도와 동공 지름의 음수 간 피어슨 상관을 구한 뒤 사람별로 평균했다. 차이는 두 신호 각각에서 바로 전 표본을 뺀 값이다. 세로 점선은 −40초와 0초다.", "Figure 1. Mean within-person Pearson correlation of log illuminance with negative diameter. The differences view subtracts the preceding sample in both signals. Dotted verticals mark −40 s and zero.")}</figcaption>
</figure>"""


def article(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    parts = [f'<article lang="{lang}">']
    pages = (
        "question",
        "pairs",
        "transfer",
        "timing",
        "changes",
        "sensitivity",
        "screens",
        "forecasts",
        "controls",
        "sources",
    )

    def page(key, content):
        i = pages.index(key) + 1
        parts.append(f"""<section id="{lang}-{key}">
<header><b>Human Worldmodel</b><span>{t("연구 초안", "Research draft")} · {i:02d} / {len(pages):02d}</span></header>
{content.strip()}
<footer><a href="#{lang}-question">{t("빛과 동공의 기록 시각", "Light and pupil timing")}</a><a href="#{lang}-{pages[i % len(pages)]}">{t("다음 쪽", "Next") if i < len(pages) else t("처음으로", "Top")} ↗</a></footer>
</section>""")

    def table4(caption, head, rows):
        return table(caption, head.split(" / "), rows)

    menu = "".join(
        f'<a href="#{lang}-{k}">{name}</a>'
        for k, name in zip(
            pages[1:],
            t(
                [
                    "분석 계획",
                    "환경 간 전이",
                    "기록 시각",
                    "밝기 전환",
                    "측정 시점 변경",
                    "화면 실험",
                    "반응 예측",
                    "해석",
                    "출처",
                ],
                [
                    "Protocol",
                    "Transfer",
                    "Timing",
                    "Light steps",
                    "Sensitivity",
                    "Displays",
                    "Forecasts",
                    "Interpretation",
                    "Sources",
                ],
            ),
            strict=True,
        )
    )
    fit, score, transfer, timing, events, screen, forecast = [
        data[k]
        for k in ("fit", "score", "transfer", "timing", "events", "screen", "forecast")
    ]
    field, lab = [score[k]["all"] for k in ("Field", "Lab")]
    primary, other = [row["delta_mse"]["history"] for row in (field, lab)]
    paired = timing["paired"]["Field"]
    fc = forecast["all"]
    one, four = [fc[k + "_to_" + k]["all"] for k in ("one", "four")]

    page(
        "question",
        f"""
<p class="eyebrow">{t("시계열 예측 · 두 공개 자료의 재분석", "Time series prediction · Two public datasets")}</p>
<h1>{t("동공 크기를 예측할 때 직전의 빛은 얼마나 도움이 될까?", "How much does recent light tell us about pupil size?")}</h1>
<p class="lead">{t("한 사람은 햇볕이 드는 길에서, 다른 사람은 그늘에서 같은 건물로 들어왔다. 지금의 동공 크기를 추정할 때 직전의 밝기를 알면 더 정확해질까?", "Two people walk into the same building from different light conditions. Does knowing the preceding exposure help estimate their pupil diameters now?")}</p>
<p>{t("자연스러운 활동 중 눈과 빛을 기록한 83명의 자료에서 55명으로 모델을 학습했다. 나머지 참가자에게서 현재 조도와 나이에 더해 한 표본 전의 빛을 쓰면 일상 과제의 오차는 줄고 실험실 과제의 오차는 커졌다.", "We fitted models to 55 of 83 people who wore a light sensor and eye camera. In the remaining participants, adding the previous light measurement to current light and age reduced error in field tasks and increased it in laboratory tasks.")}</p>
<div class="callouts">
<div>{t("일상 과제", "Field tasks")} · n = {field["people"]}<strong class="good">{num(primary["mean"], True)} mm²</strong><small>95% {interval(primary)}<br>{primary["improved"]}/{primary["n"]} {t("오차 감소", "improved")}</small></div>
<div>{t("실험실 전이", "Lab transfer")} · n = {lab["people"]}<strong class="bad">{num(other["mean"], True)} mm²</strong><small>95% {interval(other)}<br>{other["improved"]}/{other["n"]} {t("오차 감소", "improved")}</small></div>
</div>
<p class="small">{t("평균 제곱 오차의 변화량. 음수이면 직전의 조도를 추가했을 때 더 정확하다. 구간은 평가 대상자를 재표집해 얻었다. mm²는 지름 오차를 제곱한 단위다.", "Change in mean squared error. A negative value favours adding prior light. Intervals resample test participants. The unit mm² refers to squared diameter errors.")}</p>
<h3>{t("중요한 단서", "A clue in the timing")}</h3>
<p>{t("추가 분석에서는 빛을 네 표본 앞당겨 짝지으면 일상 과제에서 직전 표본의 추가 이득이 작아졌다. 이 관찰만으로 눈의 반응과 측정 시점의 차이를 구별하기 어렵다.", "An exploratory pairing with light recorded four samples earlier reduced the extra benefit of the preceding measurement in the field. These observations cannot separate eye dynamics from possible differences in recording times.")}</p>
<p>{t("별도의 화면 실험에서 참가자 6명의 동공 궤적을 예측했다. 직전 화면의 정보를 더하면 한 도형 실험에서 여섯 명 모두 오차가 커졌다. 같은 시행의 초기 반응을 이용한 예측은 평가 지표와 화면 배치에 따라 달랐다.", "A separate display study followed six people. Adding the previous stimulus increased squared error for all six in the single-shape task. Forecasts based on the start of the current response depended on the metric and display layout.")}</p>
<p class="meta">{t("연구 초안 · 동료 심사 전 · 미투고 · 개인별 예측 검증 전", "Research draft · No peer review or submission · Individual use unvalidated")}</p>
<div class="jump">{menu}</div>""",
    )

    def flow(label, a):
        return (
            label,
            f"{a['records']:,}",
            f"{a['missing_or_low_quality_pupil']:,}",
            str(a["missing_exposure"] + a["no_valid_previous_light"]),
            f"{a['rows']:,}",
        )

    inclusion = table4(
        t(
            "표 1. 원자료에서 순서대로 제외한 표본",
            "Table 1. Sequential exclusions from each recording set",
        ),
        t(
            "자료 / 전체 / 동공 탈락 / 빛 탈락 / 채택",
            "Set / Input / Pupil lost / Light lost / Kept",
        ),
        [
            flow(t("일상 학습", "Field train"), fit["development"]),
            flow(t("일상 평가", "Field test"), score["Field"]["assessment"]),
            flow(t("실험실 평가", "Lab test"), score["Lab"]["assessment"]),
        ],
    )
    page(
        "pairs",
        f"""
<p class="eyebrow">{t("연구 1 · 사전에 정한 비교", "Study 1 · Planned comparison")}</p>
<h2>{t("같은 눈과 같은 순간을 두 모델로 평가했다", "Two models for the same eye at the same moment")}</h2>
<p>{t("Lazar 등은 실내외 활동과 실험실 조명 과제 중 약 10초 간격으로 동공과 빛을 기록했다 [1–3]. 참가자 식별자를 정렬하고 난수 시드 191613으로 섞어 28명을 평가용으로 분리했다. 나머지 55명의 일상 기록으로만 학습했다.", "Lazar and colleagues recorded light and pupil size about every 10 seconds during indoor and outdoor activities and a separate laboratory task [1–3]. We shuffled sorted participant keys with seed 191613 and reserved 28 people for evaluation. Training used only field data from the other 55.")}</p>
{inclusion}
<p class="small">{t("현재 지름 1~9 mm, 검출 신뢰도 0.6 이상을 요구했다. 현재와 직전의 명소시 조도와 멜라놉신 등가 주광 조도(mEDI)는 모두 유한한 양수여야 했다. 실험실 평가에서 한 사람의 8쌍은 과제별 최소 10쌍 조건으로 추가 제외했다.", "Current diameter had to be 1–9 mm at detection confidence ≥0.6. Both current and previous photopic illuminance and melanopic equivalent daylight illuminance (mEDI) had to be positive and finite. Eight more lab pairs were excluded because one person had fewer than ten pairs in that phase.")}</p>
<h3>{t("회귀식과 비교 기준", "Regression and contrast")}</h3>
<p>{t("같은 사람과 과제에서 표본 번호가 연속인 경우만 연결했다. 암순응과 과제 미상 기록은 제외했다. 과거 동공 크기는 사용하지 않았다. x와 m은 각각 조도와 mEDI의 상용로그다. z = (나이 − 50)/25, c = m − x로 뒀다.", "Pairs required adjacent sample numbers within a person and phase. Dark adaptation and unlabelled phases were excluded. No previous pupil data entered the models. Let x and m denote log₁₀ photopic illuminance and log₁₀ mEDI, z = (age − 50)/25 and c = m − x.")}</p>
<p class="formula">{t("현재 모델", "Current")} · 1, z, x, c, zx, zc, (x − k)₊, (m − k)₊<br>
{t("직전 모델의 추가 항", "Additional terms")} · (±(xₜ₋₁ − xₜ))₊, (±(mₜ₋₁ − mₜ))₊</p>
<p>{t("양수 부분 (u)₊ = max(0, u)로 정의한다. 절점 k는 0.5부터 4.5까지 0.5 간격이다. 사람별 가중치 합은 1이며 절편을 제외한 계수에 릿지 벌점 0.05를 적용했다. 추정치는 1~9 mm로 제한했다.", "Here (u)₊ = max(0, u). Knots k run from 0.5 to 4.5 by 0.5. We used ridge regression with unit total weight per person, penalty 0.05 except on the intercept, and clipped predictions to 1–9 mm.")}</p>
<p>{t("일상 과제에서 사람별 평균 제곱 오차(MSE)의 차이를 평균한 값이 주 지표다. 모델을 고정하고 사람 단위로 쌍을 유지해 50,000회 재표집한 2.5·97.5백분위수를 표시했다. 분할이나 학습을 반복한 불확실성은 포함하지 않는다.", "The primary measure is the participant mean of paired changes in field MSE. The 2.5th and 97.5th percentiles come from 50,000 paired resamples of test people with both fits fixed. They omit uncertainty in training and splitting.")}</p>
""",
    )

    tr = score["triplets"]["all"]

    def performance(name, a):
        d = a["delta_mse"]["history"]
        return (
            name,
            num(a["static"]["mae"]),
            num(a["history"]["mae"]),
            num(d["mean"], True),
            f"{d['improved']}/{d['n']}",
        )

    results = table4(
        t(
            "표 2. 평균 절대 오차(MAE, mm)와 MSE 변화(mm²)",
            "Table 2. Mean absolute errors (MAE, mm) and MSE change (mm²)",
        ),
        t(
            "조건 / 현재 MAE / 직전 포함 / ΔMSE / 개선",
            "Task / Current MAE / Add past / ΔMSE / Better",
        ),
        [
            performance(t("일상 전체", "Field"), field),
            performance(t("밝아짐", "Brighter"), score["Field"]["brighter"]),
            performance(t("어두워짐", "Darker"), score["Field"]["darker"]),
            performance(t("실험실", "Lab"), lab),
        ],
    )
    loo = transfer["leave_one_out"]["with_medi"]
    page(
        "transfer",
        f"""
<p class="eyebrow">{t("연구 1 · 학습한 환경 밖에서", "Study 1 · Outside the training setting")}</p>
<h2>{t("실험실에서는 오차가 커졌다", "Errors rose in the laboratory")}</h2>
<p>{t("일상 과제의 평균 제곱 오차는 직전 조도를 더했을 때 감소했다. 같은 계수로 실험실을 추정하자 반대 방향의 차이가 나타났다. 밝아짐과 어두워짐은 조도가 두 배 이상 변한 쌍이 방향별로 세 개 이상인 사람만 포함했다.", "Adding prior light lowered mean squared error for field tasks. Applying the same coefficients to the lab gave the opposite direction. For each direction of change we required at least three pairs with a doubling or halving of photopic illuminance.")}</p>
{results}
<p class="small">{t("MSE (mm²) · 일상", "MSE (mm²) · Field")} {num(field["static"]["mse"])} → {num(field["history"]["mse"])} · {t("실험실", "Lab")} {num(lab["static"]["mse"])} → {num(lab["history"]["mse"])}.</p>
<p class="small">{t("밝아짐과 어두워짐은 전체의 부분집합이다. 개선 인원은 각 사람의 MSE로 센다. 분할은 사람 단위로 유지했다.", "Directional subsets overlap in participants. Improvement counts refer to MSE per person. No participant crossed the training boundary.")}</p>
<h3>{t("이후의 빛을 쓰는 대조군", "Control using future light")}</h3>
<p>{t("직전과 직후 조도가 모두 있는 구간만 골라 세 모델을 다시 적합했다. 일상 평가에서 다음 표본을 넣어도 오차가 조금 줄었으나 직전 표본보다 이득이 작았다.", "We refitted three models on triplets with both neighbouring exposures. Even the next sample gave a small gain in field testing, although the previous sample helped more.")}</p>
<div class="summary"><p>{tr["rows"]:,} {t("개 평가 시점 · 현재 / 직전 추가 / 직후 추가", "test points · current / add previous / add next")}</p>
<strong>{num(tr["static"]["mse"])} / {num(tr["history"]["mse"])} / {num(tr["future"]["mse"])} mm²</strong>
<p>{t("직전 추가 − 직후 추가", "Previous minus next")} {num(tr["history_minus_future"]["mean"], True)} {interval(tr["history_minus_future"])}</p></div>
<h3>{t("분할을 바꾼 추가 점검", "Exploratory changes to the split")}</h3>
<p>{t("한 명씩 제외해 학습하자 일상에서", "Leaving out one person at a time,")} {loo["Field"]["history"]["improved"]}/{loo["Field"]["people"]}{t("명, 실험실에서", " improved in field tasks and")} {loo["Lab"]["history"]["improved"]}/{loo["Lab"]["people"]}{t("명의 MSE가 줄었다. 55명과 28명으로 다시 나눈 100회 중 평균 MSE가 줄어든 횟수는 일상", " in the lab. Over 100 new splits of 55 and 28, mean MSE fell in")} {transfer["resplit"]["Field"]["negative"]}{t("회, 실험실", " field splits and")} {transfer["resplit"]["Lab"]["negative"]}{t("회였다. 같은 표본을 반복 사용했다.", " lab splits. These analyses reuse participants.")}</p>
<p class="small">{t("학습 시 로그 조도비 c의 1~99백분위수를 벗어난 평가 쌍의 비율", "Test pairs outside the training 1st to 99th percentiles of the log exposure ratio c")} · {t("일상", "Field")} {transfer["Field"]["outside_log_ratio"] * 100:.1f}% · {t("실험실", "Lab")} {transfer["Lab"]["outside_log_ratio"] * 100:.1f}%. {t("스펙트럼이나 과제 순서 등 여러 요인이 함께 달라졌다.", "Both spectra and task order can change.")}</p>""",
    )

    def corr(label, phase, signal):
        v = timing[phase]["common"][signal]["by_light_offset"]
        return (
            label,
            f"{v['0']['people']} / {v['0']['rows']:,}",
            num(v["-4"]["mean_r"]),
            num(v["0"]["mean_r"]),
            num(v["2"]["mean_r"]),
        )

    field_name, lab_name = t(("일상", "실험실"), ("Field", "Lab"))
    corr_rows = [
        corr(name + t(" 차이", " difference"), k, "changes")
        for name, k in ((field_name, "Field"), (lab_name, "Lab"))
    ]
    corr_rows.extend(
        corr(name + t(" 값", " level"), k, "levels")
        for name, k in ((field_name, "Field"), (lab_name, "Lab"))
    )
    correlations = table4(
        t(
            "표 3. 같은 동공 표본에 13개 시차를 모두 적용한 경우",
            "Table 3. Pupil observations with all 13 offsets available",
        ),
        t(
            "신호 / 인원·시점 / −40초 / 0초 / +20초",
            "Signal / People · rows / −40 s / 0 s / +20 s",
        ),
        corr_rows,
    )
    page(
        "timing",
        f"""
<p class="eyebrow">{t("연구 1 · 결과 확인 후 탐색", "Study 1 · Exploratory timing audit")}</p>
<h2>{t("어느 시점의 빛과 가장 잘 맞을까?", "Which light sample aligns best?")}</h2>
<p>{t("한 표본 전보다 더 이른 빛을 쓰면 오차가 더 줄었다. 이를 본 뒤 범위를 넓혔다. 음의 시차는 동공보다 먼저 기록한 빛을 뜻한다. 0초는 배포된 표에서 같은 행이다.", "Earlier light continued to lower field error beyond one step, so we widened the search. Negative offsets use light recorded before the pupil sample. Zero pairs measurements on the same published row.")}</p>
{chart(data, lang, t)}
{correlations}
<p>{t("연속 구간에서 −14~+14표본까지 시차별로 가능한 쌍을 쓰면 일상 과제의 개인별 상관 최대점이 75명은 −4, 8명은 −5였다. 모든 시차의 자료를 요구한 −6~+6표본 비교에서는 71명이 −4에서 최대였다. 연속 차이로도 70명이 그 지점에서 최대였다.", "Across ±14 samples using available pairs within uninterrupted runs, individual field correlations peaked at −4 for 75 people and −5 for eight. Requiring all offsets within ±6 gave 71 peaks at −4. First differences gave 70 there.")}</p>
<p class="small">{t("실험실에서는 조도가 약 6표본 간격으로 바뀌었다. 연속 차이에서 −4와 +2에 봉우리가 함께 있어 한 시차만 정하기 어렵다. 상관마다 최소 7쌍을 요구했고 시차별로 대상자가 달라지지 않게 했다.", "Lab light stepped about every six samples. Differences show peaks at both −4 and +2, so the schedule can obscure unique timing. Each correlation required seven pairs and the common-window analyses held participants fixed across offsets.")}</p>
""",
    )

    def step(label, k, direction):
        e = events[k]["changes"][direction]["all"]
        return (
            label,
            f"{e['people']} / {e['events']}",
            num(e["same"], True),
            num(e["after_four"], True),
            num(e["difference"], True),
        )

    changes = table4(
        t(
            "표 4. 밝기 변화 방향에 맞춰 부호를 정한 지름 변화(mm)",
            "Table 4. Direction-adjusted diameter increments (mm)",
        ),
        t(
            "상황 / 인원·사건 / 직후 / 네 표본 뒤 / 차이",
            "Step / People · events / At step / Four later / Difference",
        ),
        [
            step(t("일상 밝아짐", "Field rise"), "Field", "rise"),
            step(t("일상 어두워짐", "Field fall"), "Field", "fall"),
            step(t("실험실 밝아짐", "Lab rise"), "Lab", "rise"),
        ],
    )
    rot = events["Field"]["rotated"]

    def vote(label, v):
        _, _, median, _, maximum = v["random_min_p025_median_p975_max"]
        return (
            label,
            f"{v['observed']}/{v['people']}",
            str(int(median)),
            str(int(maximum)),
        )

    rotate = table4(
        t(
            "표 5. −4 또는 −5에서 상관이 최대인 일상 과제 참가자 수",
            "Table 5. People with a field correlation peak at −4 or −5",
        ),
        t(
            "신호 / 실제 자료 / 회전 중앙값 / 회전 최댓값",
            "Signal / Observed / Null median / Null max",
        ),
        [
            vote(t("값", "Levels"), rot["levels"]),
            vote(t("차이", "Differences"), rot["changes"]),
        ],
    )
    page(
        "changes",
        f"""
<p class="eyebrow">{t("연구 1 · 전환과 대조 실험", "Study 1 · Transitions and negative controls")}</p>
<h2>{t("조도가 급변한 순간을 기준으로 보면", "Around a sudden change in light")}</h2>
<p>{t("조도만으로 사건을 골랐다. 여섯 표본이 연속이고 첫 두 표본 사이의 조도가 두 배 이상으로 늘거나 절반 이하로 줄어야 한다. 같은 사건에서 첫 두 표본과 마지막 두 표본 각각의 지름 차이를 계산했다. 밝아질 때는 수축, 어두워질 때는 확대를 양수로 표시했다.", "We selected events from illuminance alone. Six consecutive exposures had to include a doubling or halving from the first to the second sample. Within each event we compared diameter increments across the first pair and across the last pair. Constriction on brightening and dilation on dimming are positive.")}</p>
{changes}
<p class="small">{t("두 쌍 모두 유효해야 한다. 첫 순간의 지름에서 40초 뒤까지 누적한 변화량과 구분한다. 개인 내 평균을 먼저 구했다. 실험실에서 어두워진 사건은 요건을 만족한 사례가 없었다.", "Both increments had to be observed. These are separate one-step increments rather than cumulative change over 40 seconds. We averaged within person first. No lab dimming event had both measurements.")}</p>
<h3>{t("빛의 시간 순서를 유지하며 시작점만 옮기기", "Moving the start of each light record")}</h3>
<p>{t("각 사람의 가장 긴 연속 일상 구간에서 조도와 그 결측 표시를 함께 원형 이동했다. 변화량은 차분한 뒤 이동했다. 양방향으로 최소 15표본 떨어진 시작점을 독립적으로 2,000번 뽑고 매번 ±14표본 내의 고유한 최대점만 셌다.", "In each person’s longest continuous field run we circularly shifted light and its missingness together. For increments we differenced before shifting. Across 2,000 independent sets of rotations, we required at least 15 samples displacement either way and counted unique peaks within ±14 samples.")}</p>
{rotate}
<p>{t("회전한 모의 자료 중 관측치만큼 한곳에 몰린 경우는 없었다. 최대점 범위는 자료를 보고 정했다. 회전하면 공동 과제와 시간대의 구조도 깨지므로 이 수치를 유의확률이나 장치 오류의 증거로 쓰지 않는다.", "No rotation produced as many peaks in this window as we observed. We chose the target window after seeing the data. Rotation disrupts shared tasks and trends too, so these counts provide neither a calibrated significance test nor proof of device error.")}</p>
""",
    )

    def sens(label, r):
        return (
            label,
            str(r["people"]),
            num(r["0"]["mae"]),
            num(r["-4"]["mae"]),
            num(r["difference"]["mean"], True),
        )

    ef, el = events["Field"]["models"], events["Lab"]["models"]
    local = events["Lab"]["local"]
    sensitivity = table4(
        t(
            "표 6. 0과 −4에서의 MAE(mm), 제곱 오차 변화(mm²)",
            "Table 6. MAE (mm) at 0 and −4 with change in MSE (mm²)",
        ),
        t("학습 → 평가 / 인원 / 0 / −4 / ΔMSE", "Train → test / n / 0 / −4 / ΔMSE"),
        [
            sens(t("일상 → 일상", "Field → field"), ef["static"]),
            sens(t("일상 → 실험실", "Field → lab"), el["static"]),
            sens(t("실험실 → 실험실", "Lab → lab"), local["static"]),
            sens(t("조도만 · 일상 → 실험실", "Lux only · field → lab"), el["photopic"]),
            sens(t("광학식 · 일상", "Formula · field"), ef["watson"]),
            sens(t("광학식 · 실험실", "Formula · lab"), el["watson"]),
        ],
    )
    page(
        "sensitivity",
        f"""
<p class="eyebrow">{t("연구 1 · 같은 자료에 다른 시점 적용", "Study 1 · Matched time windows")}</p>
<h2>{t("높은 상관이 더 정확한 전이를 보장하지 않았다", "Better alignment did not ensure transfer")}</h2>
<p>{t("−5부터 0까지 조도가 유효한 구간만 남겼다. 같은 시점의 동공에 0 또는 −4의 빛으로 모델을 다시 맞췄다. 평가 표본은 일상 3,310개, 실험실 811개다. 직전 정보를 추가할 때는 각각 −1 또는 −5를 사용했다.", "We required all six exposures from −5 to 0. We refitted at 0 and −4 for the same target pupils, scoring 3,310 field and 811 lab observations. The corresponding previous exposures were −1 and −5.")}</p>
{sensitivity}
<p class="small">{t("표의 회귀식은 각 시점의 빛과 나이를 쓴다. 조도만 쓴 행은 mEDI 항을 뺐다. Watson과 Yellott의 광학식 [4]에 양안 60° 균일 원형 광원을 가정해 20~80세만 계산했다. 실제 광원의 모양은 기록에 없다.", "Regression rows use current light at the indicated offset and age. The lux-only fit omits mEDI terms. We evaluated Watson and Yellott [4] at ages 20–80 assuming a uniform 60° binocular disc. Actual source geometry was unavailable.")}</p>
<h3>{t("직전의 빛이 주는 추가 이득", "Incremental gain from one more exposure")}</h3>
<div class="summary">
<p>{t("일상 MSE 감소량", "Field MSE reduction")} · 0 → −4</p>
<strong>{num(-paired["history_gain_0"]["mean"], precision=4)} → {num(-paired["history_gain_-4"]["mean"], precision=4)} mm²</strong>
<p>{t("기준 시각을 바꾸면 추가 이득의 크기도 달라진다.", "The size of the gain depended on the time assigned to light.")}</p>
</div>
<p>{t("−4에서 일상 모델을 실험실에 적용했을 때 26명 모두 MSE가 늘었다. 반면 학습군 중 실험실 자료가 충분한 53명으로 다시 학습하면 26명 중 25명에서 줄었다. 조도만 사용한 모델과 고정 광학식도 서로 다른 결과를 냈다.", "At −4 the field fit increased lab MSE for all 26 test participants. Refitting with 53 training participants who had sufficient lab data reduced MSE in 25 of 26. The lux-only model and the fixed optical formula also behaved differently.")}</p>
<p class="small">{t("시차는 평가 자료까지 본 뒤 선택했다. 독립 자료에서의 검증은 남아 있다. 표 2와 표 6은 포함 기준이 다르다.", "The selected offset used information from the test data. Independent evaluation is still needed. Eligibility differs between Tables 2 and 6.")}</p>
""",
    )

    layouts = [
        ("one_to_one", "1 → 1"),
        ("four_to_four", "4 → 4"),
        ("one_to_four", "1 → 4"),
        ("four_to_one", "4 → 1"),
    ]
    stim = []
    first_part = screen["trials"]["one_to_one"]
    for key, label in layouts:
        target = screen["trials"][key]["all"]
        change = target["history_minus_current"]
        stim.append(
            (
                label,
                num(target["current"]["mse"]),
                num(target["history"]["mse"]),
                num(change["mse"], True),
                str(change["lower_mse"]) + "/6",
            )
        )
    stim_table = table4(
        t(
            "표 7. 화면에 표시된 조건으로 예측한 MSE(%p²)",
            "Table 7. MSE from display conditions (pp²)",
        ),
        t(
            "학습 → 평가 / 현재 / 직전 포함 / ΔMSE / 개선",
            "Train → test / Current / Add past / ΔMSE / Better",
        ),
        stim,
    )
    control = screen["controls"]["one_to_one"]["all"]
    page(
        "screens",
        f"""
<p class="eyebrow">{t("연구 2 · 별도 자료로 정한 비교", "Study 2 · Planned comparison on a different dataset")}</p>
<h2>{t("직전 화면을 기억하면 도움이 될까?", "Does the prior display help?")}</h2>
<p>{t("Eisma 등 [5, 6]은 여섯 명에게 정지 화면을 2초 보여 준 뒤 4초 동안 도형을 점멸시켰다. 한 도형 실험과 사각형 네 개 실험에 같은 사람들이 참여했다. 이 연구의 시간 단위, 빛의 종류와 측정값은 앞의 기록과 다르다.", "Eisma and colleagues [5, 6] presented a static display for two seconds before four seconds of flicker. The same six people completed a single-shape and a four-square experiment. The timing, exposure and outcome differ from Study 1.")}</p>
<p>{t("공개된 양안 평균 지름의 기준 대비 변화율을 썼다. 원자료의 2,000 Hz 시계에서 0.05초마다 하나씩 뽑아 0.05~3.95초의 79시점을 평가했다. 연습과 매 블록의 첫 시행, 결과가 결측인 시행을 빼고 1,898회와 2,546회가 남았다.", "The published response is percent change from baseline in mean binocular diameter. Sampling the reported 2,000 Hz clock at 0.05 s steps gave 79 scored points from 0.05 to 3.95 s. After removing practice, block starts and missing responses, 1,898 and 2,546 trials remained.")}</p>
<p>{t("한 명을 양쪽 실험에서 모두 제외하고 나머지 다섯 명의 한 배치로만 학습했다. 면적 지표, 색, 명목 목표 주파수를 범주로 두고 직전 시행의 같은 정보를 추가했다. 시점별 최소 노름 선형 회귀로, 사람마다 같은 총가중치를 줬다.", "We withheld one person across both experiments and trained on a single layout in the other five. Categorical predictors were pixel area, colour and nominal target frequency, with or without the preceding trial’s labels. Each time point used minimum-norm least squares with equal participant weights.")}</p>
{stim_table}
<p class="small">{t("1과 4는 화면의 도형 수다. 1%p는 변화율 1퍼센트포인트다. 도형 모양, 목표 위치와 실제로 빠진 프레임 수는 포함하지 않았다. 배치를 바꾼 평가도 같은 참가자 집단을 쓴다.", "The numerals count shapes and pp denotes percentage points of change. Shape type, target location and dropped frames were omitted. Cross-layout results reuse the same group of people.")}</p>
<h3>{t("주 비교 · 도형 하나", "Primary contrast · single shape")}</h3>
<p>{t("직전 화면을 더하면 여섯 명 모두 MSE가 커졌다. 평가 시점을 초기(0.05~0.5초), 중기(0.55~1.5초), 후기(1.55~3.95초)으로 나눈 평균 차이는", "Adding the previous display increased MSE in all six people. Differences at 0.05–0.5, 0.55–1.5 and 1.55–3.95 s averaged")} {", ".join(num(first_part[k]["history_minus_current"]["mse"], True) for k in ("early", "middle", "late"))} {t("%p²였다. 직전과 다음 화면을 모두 쓸 수 있는 구간에서는 직전 정보를 쓴 모델의 MSE가 다음 정보를 쓴 대조군보다", "pp². With both neighbouring displays available, MSE with previous labels exceeded that with next labels by")} {num(control["history_minus_future"]["mse"])} {t("%p² 컸다.", "pp².")}</p>""",
    )

    methods = [
        ("current", t("조건 평균", "Stimulus only")),
        ("hold", t("0.5초 값 유지", "Hold 0.5 s value")),
        ("offset", t("평균과의 차이 유지", "Fixed residual")),
        ("alone", t("마지막 값만 학습", "Last value alone")),
        ("last", t("조건 + 마지막 값", "Conditions + last")),
        ("four", t("조건 + 네 시점", "Conditions + four")),
    ]
    forecasts = table4(
        t(
            "표 8. 같은 배치에서 사람을 제외해 평가한 오차",
            "Table 8. Held-out error within layout",
        ),
        t(
            "방법 / 1개 MAE / 4개 MAE / 1개 MSE / 4개 MSE",
            "Method / 1 MAE / 4 MAE / 1 MSE / 4 MSE",
        ),
        [
            (
                name,
                *(num(a[k][metric]) for metric in ("mae", "mse") for a in (one, four)),
            )
            for k, name in methods
        ],
    )
    page(
        "forecasts",
        f"""
<p class="eyebrow">{t("연구 2 · 같은 시행의 초기 반응을 추가한 탐색", "Study 2 · Exploratory forecasts from the same trial")}</p>
<h2>{t("첫 0.5초의 정보는 얼마나 남을까?", "What carries over from the first half-second?")}</h2>
<p>{t("직전 화면의 결과를 본 뒤, 이번 시행의 초반을 사용할 수 있다면 무엇이 달라질지 물었다. 참가자와 시행은 표 7과 같다. 불확실한 보간 구간을 줄이려고 첫 예측을 1초로 정했다.", "After inspecting the previous-display result we asked what would change if the start of the current trial were available. We used the same trials and folds as Table 7. A half-second gap reduces direct overlap with centred filters.")}</p>
<div class="timeline">
<span>0.20–0.50 s<small>{t("초기 반응", "Early response")}</small></span>
<span>0.50–1.00 s<small>{t("입력 종료 후 간격", "Gap")}</small></span>
<span>1.00–3.95 s<small>{t("예측 60시점", "60 forecasts")}</small></span>
</div>
<p>{t("조건 평균을 μ(t), 0.5초 변화율을 y라 하자. 차이를 유지하는 예측은 μ(t) + y − μ(0.5)다. 학습 모델은 시점별로 y의 계수를 추정하거나 0.2, 0.3, 0.4, 0.5초 값 모두에 계수를 맞춘다.", "Write μ(t) for the stimulus fit and y for the change at 0.5 s. The fixed residual predicts μ(t) + y − μ(0.5). Learned models fit coefficients on y or on observations at 0.2, 0.3, 0.4 and 0.5 s separately for each forecast time.")}</p>
{forecasts}
<p class="small">{t("MAE 단위는 %p, MSE 단위는 %p²다. 각 시행에서 시간 평균, 사람별로 시행 평균, 마지막으로 여섯 사람의 평균을 냈다.", "MAE is in pp and MSE in pp². We averaged over times in a trial, trials per person, then over six people.")}</p>
<p>{t("네 시점 모델과 0.5초 값 유지를 비교했다. 도형 하나에서는 MSE가 줄어도 MAE가 커졌다. 도형 네 개에서는 두 오차가 모두 줄었지만 단순하게 차이를 유지하는 방법이 가장 낮은 MAE를 보였다.", "Against holding the last value, four observations lowered MSE but increased MAE for single shapes. For four squares both errors fell, yet the fixed residual had the smallest MAE.")}</p>
<p class="small">{t("필터와 눈 깜박임 구간의 보간에는 미래 표본이 쓰일 수 있다. 이 비교는 처리된 자료의 사후 예측이다. 실시간 성능은 알 수 없다.", "Filtering and blink interpolation may use future samples. These are retrospective predictions of processed traces. Online performance is unknown.")}</p>
""",
    )

    def diff_row(key, label):
        r = fc[key]["all"]["four_minus_hold"]
        return (label, num(r["mse"], True), num(r["mae"], True), f"{r['lower_mse']}/6")

    flips = table4(
        t(
            "표 9. 네 시점 학습 − 0.5초 유지, 1~3.95초",
            "Table 9. Four inputs minus holding 0.5 s, scored at 1–3.95 s",
        ),
        t(
            "학습 → 평가 / ΔMSE / ΔMAE / MSE 개선",
            "Train → test / ΔMSE / ΔMAE / Lower MSE",
        ),
        [diff_row(k, l) for k, l in layouts],
    )
    page(
        "controls",
        f"""
<p class="eyebrow">{t("해석과 다음 검증", "Interpretation and next test")}</p>
<h2>{t("학습 이득은 어디까지 옮겨갈까?", "Which gains travel?")}</h2>
<p>{t("화면 배치를 바꾸면 네 시점 모델의 이점도 사라졌다. 여섯 번의 평가에서 학습 참가자가 서로 겹치므로 각 행은 기술 통계로만 제시한다.", "The gain from the four-input forecast disappeared when the layout changed. Overlap in the training sets of the six folds limits these comparisons to descriptive summaries.")}</p>
{flips}
<p>{t("한 도형 실험에서 1초 시점의 MAE 차이는", "In the single-shape task ΔMAE was")} {num(fc["one_to_one"]["s1"]["four_minus_hold"]["mae"], True)}{t("%p였지만 3초에는", " pp at 1 s and")} {num(fc["one_to_one"]["s3"]["four_minus_hold"]["mae"], True)}{t("%p가 됐다. 변화율이 한 번이라도 ±50%를 벗어난 시행을 제외하면 전체 구간의 차이는", " pp at 3 s. Removing entire trials with any sampled excursion outside ±50% changed the full-window contrast to")} {num(forecast["within_50"]["one_to_one"]["all"]["four_minus_hold"]["mae"], True)}{t("%p였다. 미래의 결과로 대상을 고르는 민감도 분석이다.", " pp. This sensitivity subset selects on future outcomes.")}</p>
<h3>{t("두 실험에서 공통으로 배운 점", "What the two studies suggest")}</h3>
<p>{t("측정의 시간 관계와 예측에 허용한 정보를 함께 밝혀야 한다. 일상 자료의 −4를 생리적 지연으로 구현하지 않았다. 화면 실험의 계수는 각 배치의 6명으로 다시 학습해 별도 모드에서만 사용한다. 4 mm는 그림을 그리기 위한 시작값이다.", "Forecasts need an explicit clock and an inventory of available inputs. We did not implement the −4 field association as a physiological delay. The display demonstration refits each layout to all six people and uses a nominal 4 mm starting diameter for illustration.")}</p>
<h3>{t("다음 연구가 해결할 문제", "A prospective test")}</h3>
<ol>
<li>{t("센서와 카메라의 공통 시계, 원본 트리거와 필터 지연을 확인한 뒤 다른 표본에서 시차를 고정해 평가한다.", "Verify a shared camera and sensor clock, triggers and filter delay, then evaluate a fixed offset in a new sample.")}</li>
<li>{t("과제 순서가 반복되지 않는 환경을 포함하고, 관측 시점까지의 자료로만 전처리한 뒤 같은 참가자 단위로 비교한다.", "Include irregular task schedules and preprocessing restricted to observations already available. Keep evaluation grouped by participant.")}</li>
<li>{t("이전 값 유지와 고정 차이 유지, 서로 다른 배치로의 전이를 사전에 비교 대상으로 둔다.", "Specify persistence, residual carry-forward and cross-layout transfer in advance.")}</li>
</ol>""",
    )

    citations = [
        (
            "10.1098/rsos.191613",
            "Lazar et al. (2024). Regulation of pupil size in natural vision across the human lifespan. Royal Society Open Science.",
        ),
        (
            "10.6084/m9.figshare.24230848.v3",
            "Lazar & Spitschan. Pre-processed data and laboratory log. Figshare v3. CC BY 4.0.",
        ),
        (
            "10.1038/s41597-026-07816-w",
            "Lazar & Spitschan (2026). Joint infrared pupil images and near-corneal-plane spectral light exposure data under natural conditions. Scientific Data.",
        ),
        (
            "10.1167/12.10.12",
            "Watson & Yellott (2012). A unified formula for light-adapted pupil size. Journal of Vision. Equations 10, 21.",
        ),
        (
            "10.1088/2057-1976/ad865d",
            "Eisma, van Vliet, Nederveen & de Winter (2024). Assessing the influence of visual stimulus properties on steady-state visually evoked potentials and pupil diameter. Biomedical Physics & Engineering Express.",
        ),
        (
            "10.4121/624445db-e312-495c-a9d9-c467d9f98eee.v1",
            "Eisma, Van Vliet, Nederveen & de Winter. Supplementary data. 4TU.ResearchData v1 (2024). CC BY 4.0.",
        ),
        (
            "10.64898/2026.08.05.742771",
            "Spitschan (2026). Age-corrected model for predicting pupil diameter in real-world conditions from melanopic equivalent daylight illuminance. Preprint.",
        ),
    ]
    refs = "".join(
        f'<li>{escape(name)} <a href="https://doi.org/{doi}">{doi}</a></li>'
        for doi, name in citations
    )
    plans = " · ".join(
        f'<a href="{REPO}/blob/{sha}/tools/evidence/PUPIL_{suffix}.md">{sha}</a>'
        for sha, suffix in [
            ("de92184", "PROTOCOL"),
            ("cf1b919", "TRANSFER"),
            ("123393e", "TRANSFER"),
            ("ffb647f", "SCREEN_PROTOCOL"),
            ("c1012eb", "SCREEN_PROTOCOL"),
        ]
    )
    page(
        "sources",
        f"""
<p class="eyebrow">{t("재현성과 출처", "Reproduction and sources")}</p>
<h2>{t("측정 시점에 남은 불확실성", "Uncertainty in the recorded times")}</h2>
<p class="small">{t("장치의 시계 문제로 영상과 스펙트럼의 파일명을 모두 보정했다 [3]. 두 신호 모두에 공통인 보정은 상대적인 시차를 입증하지 않는다. 29,580개의 인접한 표본 중 29,579개는 10초, 1개는 20초 간격이었다. 이 한 쌍을 제외해도 주 결과가 같았다. 별도의 공개 분석표 [7]와 대조한 29,663행의 나이, 지름, 두 조도와 신뢰도는 모두 같았다. 두 표는 같은 사람과 원자료를 공유한다.", "A clock problem led to renaming both pupil and spectral files [3]. A shared correction does not establish a relative offset. Of 29,580 adjacent pairs, 29,579 had a 10 s interval and one had 20 s. Excluding this gap left the primary result unchanged. Across 29,663 rows, age, diameter, two exposure measures and confidence agreed with a second public analysis table [7]. These tables share people and source data.")}</p>
<p class="small">{t("화면 실험 자료 [6]의 별도 원시 시선 압축 파일 12개 항목 중 10개가 영 바이트로만 채워져 있었다. 게시된 처리 결과 PTS와 PTS2를 분석했다. 원 논문 [5]의 지름 변화율 정의를 따랐으며, 원시 측정 단위와 전체 전처리 과정은 독립적으로 재현하지 못했다.", "Ten of 12 members of the separate raw tracking archive [6] contained only zero bytes. We used the published PTS and PTS2 arrays, following the diameter-change definition in [5]. We could not independently reconstruct the raw measurement units or full preprocessing.")}</p>
<ol class="cites">{refs}</ol>
<h3>{t("분석 기록", "Decision record")}</h3>
<p class="small">{t("AI 보조 분석이며 저장소에 각 계획과 탐색 순서를 남겼다. 외부 사전등록은 없다. 앞선 결과에서 다음 질문을 정했다.", "AI-assisted analysis. Repository plans record the sequence of decisions. There was no external registration. Earlier results informed later questions.")} {plans}</p>
<p class="small"><a href="{REPO}/tree/5cae8b5/tools/evidence">{t("분석 코드와 결과", "Code and results")} · 5cae8b5</a> · <a href="{REPO}/blob/main/tools/evidence/PUPIL.md">{t("재현 절차", "Reproduction")}</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · <a href="../#world/home">{t("실험 화면", "Demo")}</a></p>
""",
    )

    parts.append("</article>")
    return "\n".join(parts)


def render(src):
    left, right = "<!-- begin study -->", "<!-- end study -->"
    if (
        src.count(left) != 1
        or src.count(right) != 1
        or src.index(left) > src.index(right)
    ):
        raise ValueError("Missing manuscript markers")
    data = load()
    return "\n".join(
        [
            src.split(left)[0] + left,
            article(data, "ko"),
            article(data, "en"),
            right + src.split(right)[1],
        ]
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    src = PAPER.read_text()
    updated = render(src)
    if args.write:
        PAPER.write_text(updated)
    elif updated != src:
        raise SystemExit("Regenerate the pupil draft with --write")
