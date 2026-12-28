"""Rebuild the offline Korean and English post-walk recovery manuscript."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path

if __package__:
    from .study_layout import head, num, table
else:
    from study_layout import head, num, table

HERE = Path(__file__).resolve().parent
PAPER = HERE.parents[1] / "docs/research/recovery.html"
RESULTS = HERE / "walk_return_results.json"
DIGEST = "46be9d3ad41b038c4a140d5624b788c594bab4fc579ee710eabea0173dbc081c"
REVISION = "e8ddae07bb2df07c90ad90bca69684eabd7fb58d"
ROOT = "https://github.com/yj-yu/human-worldmodel/blob/"
METHODS = ("persist", "reset", "half", "fixed", "shared", "separate")
PERIODS = ("60", "90", "120")


def load():
    b = RESULTS.read_bytes()
    if hashlib.sha256(b).hexdigest() != DIGEST:
        raise ValueError("The estimates changed. Review the text and plots before updating.")
    return json.loads(b)


def units(j):
    return ("bpm", "mL/kg/min")[j]


def number(v, j):
    return num(v, 2 + j)


def pair(row):
    return " / ".join(number(x, i) for i, x in enumerate(row))


def forest(data, t, j):
    """Transfer error contrasts in separate physical units."""
    name = ("HR", "VO₂")[j]
    limit = (3, 1.1)[j]

    def x(v):
        return 190 + v * 115 / limit

    def y(i):
        return 53 + i * 44

    rows = []
    for i, k in enumerate(PERIODS):
        r = data["transfer"][k]
        mae = r["mae"]
        delta = mae["separate"][j] - mae["fixed"][j]
        left, right = [p[j] for p in data["bootstrap"]["separate_minus"][k]["fixed"]]
        assert -limit <= left <= delta <= right <= limit
        rows.append(f"""<g class="{"slow" if i == 0 else "later"}">
        <text y="{y(i) + 4}" x="4">{k} s</text>
        <path class="ci" d="M{x(left):.2f} {y(i)}H{x(right):.2f}"/>
        <path class="end" d="M{x(left):.2f} {y(i) - 4}v8M{x(right):.2f} {y(i) - 4}v8"/>
        <circle r="5" cx="{x(delta):.2f}" cy="{y(i)}"/>
        <text class="barvalue" y="{y(i) - 10}" x="{x(delta):.2f}" text-anchor="middle">{number(delta, j)}</text>
        </g>""")
    return f"""<svg role="img" aria-label="{name} · {t("오차 차이와 95% 구간", "Error differences and 95% intervals")}" viewBox="0 0 321 194">
    <text x="4" y="14" class="axis">{name} · {units(j)}</text>
    <path fill="none" class="grid" d="M75 26V159H305V26"/>
    <path fill="none" class="origin" d="M190 26V160"/>
    {"".join(rows)}
    <g text-anchor="middle"><text x="75" y="178">−{limit}</text>
    <text x="190" y="178">0</text><text x="305" y="178">+{limit}</text></g>
    </svg>"""


def window_track(t):
    start = t("운동 전", "Before")
    stop = t("운동 종료", "Stop")
    return f"""<svg role="img" aria-label="{t("두 입력과 세 회복 구간", "Two inputs and three recovery windows")}" viewBox="0 0 380 103">
    <path fill="none" class="origin" d="M6 46H92l4 -6 4 12 4 -12 4 6H372"/>
    <path stroke="#006960" stroke-width="12" d="M6 46H76M117 46H163"/>
    <path stroke="#af4819" stroke-width="12" d="M231 46H277"/>
    <path stroke="#597a8e" stroke-width="12" d="M278 46H323M324 46H370"/>
    <path fill="none" class="origin" d="M163 21V78"/>
    <g text-anchor="middle">
    <text x="41" y="17">{start}</text>
    <text x="163" y="15">{stop}</text>
    <text x="41" y="32">B</text><text x="140" y="32">E</text>
    <text x="40" y="71">60 s</text><text x="137" y="71">30 s</text>
    <text x="254" y="30">60 s</text><text x="301" y="30">90 s</text><text x="348" y="30">120 s</text>
    <text x="163" y="94">0</text>
    {"".join(f'<text x="{i}" y="71">{s}</text>' for i, s in [(231, 45), (277, 75), (323, 105), (368, 135)])}
    <text x="286" y="94">{t("종료 후 경과 시간 (초)", "Seconds after stop")}</text>
    </g></svg>"""


def curves(data, t, j):
    times = (data["decay_seconds"][j], data["fit_seconds"]["shared"][j], data["fit_seconds"]["separate"][j])
    title = t("심박수", "Heart rate") if j == 0 else t("산소 섭취량", "Oxygen uptake")

    def x(s):
        return 34 + 1.5 * s

    def y(r):
        return 151 - 118 * r

    lines = []
    for k, time in zip(("fixed", "shared", "separate"), times, strict=True):
        points = " ".join(f"{x(s):.1f},{y(math.exp(-s / time)):.2f}" for s in range(181))
        lines.append(f'<polyline class="decay {k}" points="{points}"/>')
    return f"""<svg viewBox="0 0 326 182" role="img" aria-label="{title} · {t("운동 종료 후 남은 비율", "Retained fraction after stopping")}">
    <text x="14" y="15" class="axis">{title}</text>
    <rect x="{x(45)}" y="32" width="45" height="119" fill="#f7e9dc"/>
    <path fill="none" class="grid" d="M34 33H304M34 92H304M34 151H304"/>
    <path fill="none" class="origin" d="M34 32V151"/>
    <g text-anchor="end"><text x="28" y="37">1</text><text x="28" y="96">0.5</text><text x="28" y="154">0</text></g>
    <g text-anchor="middle">{"".join(f'<text x="{x(s)}" y="170">{s} s</text>' for s in (0, 60, 120, 180))}</g>
    {"".join(lines)}</svg>"""


def hull(t):
    """Synthetic four-summary example. Both axes are in bpm."""
    points = []
    for k in range(1, 400):
        z = k / 400
        r = z**1.5 * (z - 1) / math.log(z)
        points.append(f"{62 + 230 * r:.2f} {240 - 210 * r * z:.2f}")
    line = "M62 240L" + " ".join(points) + " 292 30"
    label = t("허용 범위와 예시 관측값", "Feasible region and synthetic reading")
    return f"""<svg viewBox="0 0 334 287" role="img" aria-label="{label}">
    <text x="12" y="14" class="axis">{t("90초 평균", "90 s mean")} · bpm</text>
    <path fill="none" class="grid" d="M62 30H292V240M62 135H292M177 30V240"/>
    <path fill="none" class="origin" d="M62 30V240H292"/>
    <path fill="#9ddbd1" stroke="#518d85" d="{line}Z"/>
    <path fill="none" stroke="#006960" stroke-width="2.4" d="{line}"/>
    <path d="M131 156L142.5 166.5" stroke="#af4819" stroke-width="2"/>
    <circle class="usual" r="5" cx="131" cy="156"/>
    <circle class="slow" r="4" cx="142.5" cy="166.5"/>
    <path d="M130 149L115 120H86M149 170L182 196H218" fill="none" stroke="#163344"/>
    <text x="75" y="113">75, 80</text><text x="191" y="214">77.5, 77.5</text>
    <g text-anchor="middle">
      <text x="62" y="256">60</text><text x="177" y="256">85</text><text x="292" y="256">110</text>
      <text x="177" y="280">{t("60초 평균", "60 s mean")} · bpm</text>
    </g><g text-anchor="end">
      <text x="55" y="244">60</text><text x="55" y="139">85</text><text x="55" y="34">110</text>
    </g></svg>"""


def explorer(data, lang, t):
    labels = t(
        ("종료값 유지", "즉시 복귀", "두 값의 평균", "기본식", "공통 학습", "지표별 학습"),
        ("Hold end", "Reset", "Midpoint", "Day rule", "Shared", "Separate"),
    )

    def radios(key, options):
        inputs = []
        controls = []
        for i, (val, caption) in enumerate(options):
            uid = f"{lang}-{key}-{val}"
            inputs.append(
                f'<input type="radio" name="{lang}-{key}" id="{uid}" {"checked" if i == 0 else ""}>'
            )
            controls.append(f'<label for="{uid}">{caption}</label>')
        return "".join(inputs), '<div class="choices">' + "".join(controls) + "</div>"

    panels = (("transfer", t("다른 자료", "Transfer")), ("held_out", t("개발 자료", "Held out")))
    inp1, controls1 = radios("set", panels)
    inp2, controls2 = radios("secs", [(k, k + " s") for k in PERIODS])
    parts = []
    for source, caption in panels:
        for period in PERIODS:
            row = data[source][period]
            n = t(
                f"{row['codes']}코드 · {row['bouts']}구간", f"{row['codes']} codes · {row['bouts']} bouts"
            )
            content = table(
                [t("모형", "Rule"), "HR", "VO₂", t("HR 편향", "HR bias"), t("VO₂ 편향", "VO₂ bias")],
                [
                    [
                        label,
                        *[number(x, j) for key in ("mae", "bias") for j, x in enumerate(row[key][method])],
                    ]
                    for label, method in zip(labels, METHODS, strict=True)
                ],
                f"{caption} · {period} s · {n}",
            )
            parts.append(f'<div class="panel {source} s{period}">{content}</div>')
    return f'<div class="explorer">{inp1}{inp2}{controls1}{controls2}{"".join(parts)}</div>'


def edition(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    def h(ko, en):
        return "<h2>" + t(ko, en) + "</h2>"

    def p(ko, en, css=""):
        return f'<p class="{css}">{t(ko, en)}</p>'

    def link(href, ko, en):
        return f'<a href="{href}">{t(ko, en)}</a>'

    def resource(path, ko, en, rev=REVISION):
        return link(ROOT + rev + "/tools/evidence/" + path, ko, en)

    def page(i, label, *items):
        return f"""<section>
<div class="folio"><span>{t("연구 초안 30 · 동료 심사 전", "Research draft 30 · Before peer review")}</span><span>{label}</span></div>
{chr(10).join(items)}
<footer><span>Human Worldmodel · Recovery</span><span>{i} / 7</span></footer></section>"""

    dev, test = data["held_out"], data["transfer"]
    transfer = test["60"]["mae"]
    ci = data["bootstrap"]["separate_minus"]["60"]["fixed"]

    def interval(j):
        return "[" + ", ".join(number(a[j], j) for a in ci) + "]"

    first = page(
        1,
        t("질문과 결과", "Findings"),
        "<h1>"
        + t(
            "보행 후 회복 속도를 배우면 다른 걸음에도 맞을까?",
            "Do recovery rates learned from one walking task transfer to another?",
        )
        + "</h1>",
        p(
            "걷기를 멈춘 뒤 심박수와 산소 섭취량이 돌아오는 속도를 따로 학습했다. 다른 보행 자료에서 1분 후 평균 오차는 작아졌지만, 심박수는 운동 전과 종료 시 두 값의 단순 평균이 더 정확했다.",
            "We fitted separate post-walk return rates for heart rate and oxygen uptake. At one minute both errors fell in a second release, yet a simple midpoint of the two inputs gave a smaller heart-rate error.",
            "lead",
        ),
        h("두 시작값을 이미 알고 있다면", "Conditional on two measured inputs"),
        p(
            "우루과이 공개 자료 두 건을 사용했다. 운동 직전과 종료 직전의 측정 평균을 제공하고 45~75초 구간을 예측했다. 옆걸음 등이 포함된 125구간에서 배운 규칙을 고정한 뒤 별도 자료 12구간에 적용했다.",
            "Using two public releases from Uruguay, we supplied the measured means just before the start and end of each bout. We trained on 125 bouts including lateral walking and froze the rules before predicting the 45–75 s mean in 12 bouts from the second release.",
        ),
        table(
            [
                t("평균 절대오차", "Mean absolute error"),
                t("기본식", "Day rule"),
                t("지표별 학습", "Separate"),
                t("단순 평균", "Midpoint"),
            ],
            [
                [
                    ("HR", "VO₂")[j] + " · " + units(j),
                    *[number(transfer[key][j], j) for key in ("fixed", "separate", "half")],
                ]
                for j in range(2)
            ],
            t(
                "표 1. 종료 후 60초를 중심으로 한 30초 평균",
                "Table 1. Forecasts of the 30 s mean centred at 60 s",
            ),
        ),
        '<figure><div class="plots">'
        + forest(data, t, 0)
        + forest(data, t, 1)
        + "</div><figcaption>"
        + t(
            "그림 1. 지표별 학습 오차에서 기본식 오차를 뺀 값과 95% 백분위 구간. 왼쪽일수록 학습에 유리하다. 구간 수는 각각 12, 12, 9개다.",
            "Figure 1. Separate minus day-rule error with 95% percentile intervals. Left favours the fit. The three windows contain 12, 12 and 9 bouts.",
        )
        + "</figcaption></figure>",
        p(
            f"60초 오차 차이의 구간은 HR {interval(0)} bpm, VO₂ {interval(1)} mL/kg/min으로 모두 0을 포함했다. 사전에 정한 교체 기준을 충족하지 못해 시뮬레이터 기본식을 유지한다.",
            f"At 60 s, intervals of {interval(0)} bpm for HR and {interval(1)} mL/kg/min for VO₂ both included zero. The fit failed the planned screen. We retained the simulator defaults.",
            "note",
        ),
    )
    a, b = data["flow"]["lateral"], data["flow"]["walk"]
    counts = [
        (t("시작과 끝이 짝을 이룸", "Matched start and stop"), "paired"),
        (t("3~7분 지속", "Duration 3–7 min"), "duration_ok"),
        (t("운동 전 값 확보", "Pre-bout input available"), "reference_eligible"),
        (t("종료 값 확보", "End input available"), "end_eligible"),
    ]
    second = page(
        2,
        t("자료와 시간", "Sampling"),
        h("표식과 호흡 시각으로 구간을 정했다", "Reconstructing bouts from labels and breath times"),
        p(
            "개발 자료는 파일 51개에 참여자 코드 24개, 비교 자료는 파일 17개에 코드 17개였다. 심박수(HR)는 분당 박동 수, 산소 섭취량(VO₂)은 체중 1 kg당 분당 mL로 기록했다. 코드는 자료별로만 묶었다.",
            "The development release contained 51 files and 24 participant codes. The transfer release had 17 files and 17 codes. We used heart rate (HR) in beats per minute and oxygen uptake (VO₂) in mL/kg/min. Codes were grouped only within releases.",
        ),
        '<figure class="track">'
        + window_track(t)
        + "<figcaption>"
        + t(
            "그림 2. 운동 시작 직전 60초의 평균 B, 종료 직전 30초의 평균 E와 세 목표 구간. 운동 중간은 생략했다.",
            "Figure 2. B covers 60 s before the start. E covers the final 30 s of exercise. The three targets follow the stop. The middle of the bout is omitted.",
        )
        + "</figcaption></figure>",
        table(
            [t("누적 조건", "Sequential criteria"), t("개발", "Development"), t("전이", "Transfer")],
            [[name, a[k], b[k]] for name, k in counts]
            + [
                [
                    k + " s " + t("평균", "mean"),
                    *[f"{x[k]['bouts']} / {x[k]['codes']}" for x in (dev, test)],
                ]
                for k in PERIODS
            ],
            t(
                "표 2. 남은 운동 구간 수. 마지막 세 행은 구간 수 / 코드 수",
                "Table 2. Remaining bouts. Last three rows show bouts / codes",
            ),
        ),
        p(
            "기록 시각이 뒤로 가면 나눴다. 과제·방향·속도 또는 자유 보행 번호가 같은 연속된 시작·종료 표식을 짝지었다. 해석할 수 없는 구체적 표식은 경계로 삼았다. 후속 구간은 앞선 구간이 모두 있고 새 표식 없이 끝까지 기록돼야 했다.",
            "We split at clock reversals and paired adjacent explicit start and end labels matching task, direction and speed or free-trial number. Unparsed specific markers interrupted pairing or follow-up. Each later target required all earlier windows and an uninterrupted record through its end.",
        ),
        p(
            "각 호흡은 직전 측정 이후의 시간을 대표한다. 구간 안에서 끝난 간격만 사용하고 왼쪽 경계에서 잘랐다. 첫 행, 같은 시각의 행, 15초 초과 간격은 제외했다. HR 20~250, 0 &lt; VO₂ ≤ 150인 시간이 구간의 ⅔ 이상이고 명목 10초마다 평균 한 번 이상 측정돼야 했다.",
            "Each breath represented the preceding interval. We used endpoints inside the window, clipped the interval at its left edge and discarded initial rows, ties and gaps over 15 s. Coverage with 20 ≤ HR ≤ 250 and 0 &lt; VO₂ ≤ 150 had to reach two thirds with at least one breath per 10 nominal seconds on average.",
        ),
        p(
            "개발 자료에는 옆걸음 115구간과 자유 보행 10구간이 남았다. 두 시작값이 있는 전이 자료 31구간 중 17구간은 후속 시간이 짧고 2구간은 측정 범위가 부족했다. 남은 표식은 comun 7개와 vas 5개였다. 탱고 표식은 없었다.",
            "Development retained 115 side and 10 free bouts. Of 31 transfer bouts with both inputs, 17 lacked follow-up time and two lacked coverage. Seven eligible labels were comun and five vas. None was a tango label.",
            "note",
        ),
    )

    times = data["fit_seconds"]
    third = page(
        3,
        t("학습 방법", "Estimation"),
        h("한 구간의 평균에서 회복 속도를 구했다", "Estimating a rate from one interval mean"),
        p(
            "운동을 멈춘 뒤 다른 구동 요인을 고정했다. t는 종료 후 초, τ는 최초 차이의 약 37%가 남을 때까지 걸리는 시간이다. 두 지표 각각에 대해 다음 식을 사용했다.",
            "We held other inputs fixed after stopping. Time t is in seconds. The time constant τ is the time for about 37% of the initial excess to remain. For each signal we used",
        ),
        '<div class="formula"><b>Y(t) = B + (E − B) exp(−t/τ)</b><br><b>z = exp(−30/τ)</b><br><b>A(z) = z<sup>1.5</sup> (z − 1) / ln z</b></div>',
        p(
            "A는 45~75초 동안 남은 비율의 평균이다. 뒤 두 구간에는 zA와 z²A가 남는다. z가 0과 1에 가까워지면 A는 각각 즉시 복귀와 종료값 유지에 해당한다. E가 B보다 작을 때는 기본식과 두 학습식 모두 기존 상승 시간 39초와 45초를 썼다.",
            "A is the mean fraction retained over seconds 45–75. The next two fractions are zA and z²A. At the limits z = 0 and 1 the response resets immediately or persists. When E fell below B, all three dynamic rules used the original rise times of 39 s for HR and 45 s for VO₂.",
        ),
        '<figure><div class="plots">'
        + curves(data, t, 0)
        + curves(data, t, 1)
        + '</div><div class="key">'
        + f"<span>{t('기본식', 'Day rule')}</span><span>{t('공통 학습', 'Shared')}</span><span>{t('지표별 학습', 'Separate')}</span></div><figcaption>"
        + t(
            "그림 3. 양의 차이가 남은 비율. 색 띠는 학습에 쓴 유일한 목표 구간이다.",
            "Figure 3. Fraction of positive excess. The band marks the sole training target.",
        )
        + "</figcaption></figure>",
        table(
            [t("규칙", "Rule"), "A · HR", "A · VO₂", "τ · HR", "τ · VO₂"],
            [
                [name, *[num(v, 3) for v in data["retention"][key]], *[num(v) for v in pair_]]
                for key, name, pair_ in (
                    ("fixed", t("기본", "Day"), data["decay_seconds"]),
                    ("shared", t("공통", "Shared"), times["shared"]),
                    ("separate", t("지표별", "Separate"), times["separate"]),
                )
            ],
            t(
                "표 3. 개발 자료 전체로 정한 값. τ의 단위는 초",
                "Table 3. Full development fits. Time constants in seconds",
            ),
        ),
        h("절대오차가 가장 작아지는 비율", "Minimizing absolute error"),
        p(
            "양의 차이 D = E − B에 대해 오차는 D · |A − (관측 평균 − B)/D|다. 각 코드에 같은 가중치를 주고 구간 수로 나눠 D를 곱했다. 공통 학습에만 HR 가중치를 10, VO₂ 가중치를 2로 나눴다. 가중 하위 중앙값을 [0, 1]로 제한한 뒤 A를 역산했다. 나중 관측값은 학습에 쓰지 않았다.",
            "For positive D = E − B the loss is D · |A − (observed mean − B)/D|. We split each code’s equal weight across its bouts and multiplied by D. Only the shared fit divided HR weights by 10 and VO₂ weights by 2. We clipped the lower weighted median to [0, 1] and inverted A. Later readings never entered the fit.",
        ),
    )
    fourth = page(
        4,
        t("예측 비교", "Forecasts"),
        h("보행 과제가 바뀌자 이득이 작아졌다", "Gains shrank across walking tasks"),
        p(
            "개발 자료는 한 코드의 모든 기록을 한꺼번에 빼고 학습해 평가했다. 전이 자료에는 개발 자료 전체로 학습한 값을 그대로 적용했다. 각 시점에 남은 코드마다 같은 비중을 줬다. 표의 첫 두 수치는 평균 절대오차, 편향은 예측에서 관측을 뺀 평균이다.",
            "We held out all recordings of each development code together. Transfer used fits from the full development set without tuning. Each eligible code had equal weight at each horizon. The first two numeric columns give mean absolute errors. Bias is mean prediction minus observation.",
        ),
        explorer(data, lang, t),
        p(
            "표 4. HR 단위는 bpm, VO₂는 mL/kg/min이다. 종료값 유지, 즉시 복귀, 두 값의 평균은 시간에 따라 달라지지 않는다.",
            "Table 4. HR in bpm and VO₂ in mL/kg/min. Hold, reset and midpoint predictions stay constant over time.",
            "caption",
        ),
        table(
            [t("자료 · 초", "Set · s"), t("기본식", "Day rule"), t("지표별 학습", "Separate")],
            [
                [f"{name} · {s}", pair(row["mae"]["fixed"]), pair(row["mae"]["separate"])]
                for series, name in ((dev, t("개발", "Held out")), (test, t("전이", "Transfer")))
                for s, row in series.items()
            ],
            t(
                "표 5. 평균 절대오차. 각 칸은 HR / VO₂",
                "Table 5. Mean absolute error. Each cell shows HR / VO₂",
            ),
        ),
        p(
            "전이 자료의 60초에서 지표별 학습은 공통 학습에 비해 심박수 오차가 0.30 bpm 낮았으나 산소 섭취량 오차는 0.011 mL/kg/min 높았다. 120초까지 남은 9구간에서는 기본식이 두 지표 모두 더 정확했다. 시점별 표본이 달라 오차 추이를 개인의 경과로 해석할 수 없다.",
            "Against the shared fit at 60 s on transfer, separate fits lowered HR error by 0.30 bpm and raised VO₂ error by 0.011 mL/kg/min. The day rule did better on both signals in the nine bouts reaching 120 s. Changing samples preclude reading the error trend as a within-person trajectory.",
        ),
        p(
            "운동 전과 종료 시 평균 심박수의 차이는 개발 자료 22.3 bpm에서 전이 자료 7.9 bpm으로 작아졌다. VO₂ 차이도 8.60에서 3.51로 줄었다. 출발점이 가까우면 다른 회복식도 비슷한 수치를 낼 수 있다.",
            "Mean HR excursion fell from 22.3 bpm in development to 7.9 bpm on transfer. The mean VO₂ excursion fell from 8.60 to 3.51. With closer inputs, even distinct return rules can give similar predictions.",
            "note",
        ),
    )
    fifth = page(
        5,
        t("수학적 범위", "Geometry"),
        h("속도를 여럿 섞으면 두 관측값을 모두 맞출 수 있을까?", "Can a mixture fit both readings?"),
        p(
            "이제 두 관측 평균 U와 V를 모두 안다고 하자. B와 E를 고정하고 60초와 90초 평균을 함께 설명할 수 있는지 사후에 확인한다. E ≠ B이면 r = (U − B)/(E − B), q = (V − B)/(E − B)로 둔다.",
            "Suppose both observed means U and V are now known. With B and E fixed, we retrospectively check whether a model can represent the 60 and 90 s means together. For E ≠ B set r = (U − B)/(E − B) and q = (V − B)/(E − B).",
        ),
        '<div class="pair-layout"><figure>'
        + hull(t)
        + "<figcaption>"
        + t(
            "그림 4. 가상 심박수 B = 60, E = 110 bpm. 아래 곡선은 한 속도, 음영은 여러 속도를 허용한다.",
            "Figure 4. Synthetic HR with B = 60, E = 110 bpm. The lower curve uses a single rate. Shading allows mixtures.",
        )
        + "</figcaption></figure><div>"
        + h("관측값이 다시 오르면", "If readings rise again")
        + p(
            "예시의 두 평균은 75와 80이다. 양의 비중으로 속도를 섞어도 두 번째 평균은 첫 번째보다 클 수 없다. 두 값에 같은 허용 폭을 주면 77.5에서 만난다. 필요한 최소 폭은 2.5 bpm이다.",
            "Here the two means are 75 and 80. With nonnegative weights the second mean cannot exceed the first. A common tolerance lets them meet at 77.5. The least such tolerance is 2.5 bpm.",
        )
        + "</div></div>",
        h("허용 영역의 경계", "A sharp boundary"),
        p(
            "한 속도의 점은 (A, zA)다. A는 0에서 1로 엄격하게 증가하므로 g(A(z)) = zA(z)로 쓴다. 즉시 복귀와 종료값 유지의 극한까지 허용하면, 합이 1인 비음수 혼합의 필요충분조건은 다음과 같다.",
            "A single rate gives (A, zA). Since A increases strictly from 0 to 1, write g(A(z)) = zA(z). Allowing the limiting rates, a mixture with nonnegative weights summing to one exists exactly when",
        ),
        '<div class="formula"><b>0 ≤ r ≤ 1, &nbsp; g(r) ≤ q ≤ r</b><br><b>g″(A(z)) = (2A′² − AA″) / A′³</b></div>',
        p(
            "A는 u가 1.5에서 2.5까지일 때 z<sup>u</sup>의 평균이다. 이 구간에서 z<sup>u</sup>에 비례하는 밀도로 기댓값을 취하면 AA″/A′² = ⟨u(u−1)⟩/⟨u⟩² ≤ 1.5/⟨u⟩ ≤ 1이다. 따라서 g는 볼록하다. 혼합은 곡선과 양 끝을 잇는 직선 사이에 있어야 한다. 같은 r에서 곡선 위 점과 양 끝의 혼합점을 다시 섞으면 사이의 모든 점을 얻는다.",
            "A is the mean of z<sup>u</sup> over 1.5 ≤ u ≤ 2.5. Under density proportional to z<sup>u</sup> there, AA″/A′² = ⟨u(u−1)⟩/⟨u⟩² ≤ 1.5/⟨u⟩ ≤ 1. Thus g is convex. Mixtures lie between its graph and the endpoint chord. Mixing the graph point and a mixture of the endpoints at the same r attains every point between them.",
        ),
    )

    model_names = [
        ("single", t("한 속도", "One rate")),
        ("mixture", t("혼합", "Mixture")),
        ("movable", t("시작값도 이동", "Move inputs")),
    ]
    limits = data["limits"]

    def show_limit(group, key):
        values = limits[group][key]
        frac = " / ".join(num(100 * x, 1) + "%" for x in values["over_share"])
        return [pair(values["median"]), pair(values["p90"]), frac]

    sixth = page(
        6,
        t("적합성 검산", "Compatibility"),
        h("어떤 값까지 움직일 수 있는가", "Which measurements may move?"),
        p(
            "두 평균을 각각 바꿀 수 있는 최대 폭을 ε로 두고 가장 작은 ε를 찾는다. E < B이면 부호를 뒤집는다. E = B이면 예측값은 B 하나다. 두 평균을 중점 m과 차이의 절반 d로 바꾸면 최대 절대오차가 두 절대오차의 합으로 바뀐다.",
            "Minimize the common tolerance ε for the two means. Reverse signs if E < B. For E = B the only prediction is B. Changing coordinates to midpoint m and half-gap d turns maximum absolute error into a sum of absolute errors.",
        ),
        '<div class="formula"><b>m = (U + V)/2, &nbsp; d = (U − V)/2</b><br><b>max(|ΔU|, |ΔV|) = |Δm| + |Δd|</b></div>',
        p(
            "한 속도의 두 평균은 z에 따라 함께 증가하므로 d 변화의 크기는 m 변화보다 클 수 없다. 혼합에서는 d가 0에서 해당 곡선까지 가능하다. 따라서 m을 [B, E]로 제한하고 그 위치에서 가장 가까운 d를 택하면 된다. 다른 m으로 옮겨도 추가 비용 이상으로 d 오차를 줄일 수 없다.",
            "Both single-rate means increase with z, so the half-gap changes no faster than the midpoint. For a mixture the half-gap ranges from zero to that curve. Clip m to [B, E] and take the closest allowed d there. Moving m farther cannot save more in half-gap error than it costs.",
        ),
        h("네 값에 같은 허용 폭을 주면", "Extending the same tolerance to all four values"),
        p(
            "두 시작값도 ε까지 움직일 수 있다면 각 방향의 가장 먼 두 끝값을 시험하면 충분하다. 안쪽 구간에서 가능한 혼합은 그 진폭을 줄이고 즉시 복귀와 종료값 유지의 성분을 더해 바깥 구간에서도 재현할 수 있다. 양 방향을 검사하며 ε를 이분 탐색했다.",
            "For movable inputs it suffices to test the widest permitted endpoints in each orientation. Any narrower mixture can be reproduced by scaling its amplitude and adding immediate and persistent components. We tested both orientations and bisected ε.",
        ),
        table(
            [
                t("모형", "Model"),
                t("중앙값", "Median"),
                t("90백분위", "90th pct."),
                t("기준 초과", "Above scales"),
            ],
            [
                [title + " · " + name, *show_limit(source, key)]
                for source, title in (("lateral", t("개발", "Dev")), ("walk", t("전이", "Test")))
                for key, name in model_names
            ],
            t("표 6. 최소 보정 폭. 각 칸은 HR / VO₂", "Table 6. Minimum tolerances for HR / VO₂"),
        ),
        p(
            "두 구간을 모두 관측한 개발 90구간과 전이 12구간의 코드별 가중 요약이다. 비교 눈금은 5 bpm과 1.5 mL/kg/min이다. 전이 자료에서 5 bpm을 넘어야 하는 경우는 혼합에서 12개 중 5개, 시작값도 조정하면 1개였다. 이 차이로 어느 측정이 틀렸는지 정할 수 없다.",
            "Code-balanced summaries cover 90 development and 12 transfer pairs. Descriptive scales were 5 bpm and 1.5 mL/kg/min. Five of 12 transfer pairs exceeded 5 bpm for mixtures, falling to one with movable inputs. The difference cannot locate a faulty measurement.",
            "note",
        ),
    )
    checks = data["sensitivity"]
    seventh = page(
        7,
        t("검증과 한계", "Checks and scope"),
        h("불확실성과 민감도", "Uncertainty and sensitivity"),
        p(
            "두 자료에서 각각 참여자 코드 단위로 독립 복원 추출하고 매번 재학습했다. 2,000회 반복의 중앙 95%를 표시했다. 주 비교는 전이 자료 60초의 두 지표다. 두 구간 상한이 모두 음수이고 두 지표 모두 세 단순 규칙보다 평균 절대오차가 작아야 한다는 기준을 미리 정했다.",
            "We resampled whole codes independently in both releases, refitting for 2,000 replicates. Intervals use the central 95%. The two primary contrasts were at 60 s on transfer. The planned screen required both upper limits below zero and smaller errors on both signals than all three elementary rules.",
        ),
        table(
            [t("확인", "Check"), "n", t("기본식", "Day rule"), t("지표별 학습", "Separate")],
            [
                [title, row["bouts"], pair(row["mae"]["fixed"]), pair(row["mae"]["separate"])]
                for title, row in (
                    (t("호흡별 같은 가중치", "Equal per breath"), checks["equal"]),
                    (t("걸음수 조건", "Cadence filter"), checks["cadence"]),
                )
            ],
            t("표 7. 전이 60초 평균 절대오차. HR / VO₂", "Table 7. Transfer error at 60 s. HR / VO₂"),
        ),
        p(
            "호흡에 같은 가중치를 주거나 운동 전후 걸음수로 구간을 골라도 오차 차이의 부호는 같았다. 독립 계산에서 513가지 속도와 32점 수치 적분, 선형계획법을 사용했다. 102개 관측 쌍의 두 지표에서 혼합 모형 보정 폭과 해석적 계산의 차이는 각 단위로 0.0001 미만이었다.",
            "Equal breath weighting and a cadence filter preserved the sign of both differences. An independent check used 513 rates, 32-point quadrature and linear programming. Mixture tolerances differed from the analytic calculation by less than 0.0001 in each unit across 102 pairs.",
        ),
        h("다음 검증은 시작값부터", "Replicate the inputs first"),
        p(
            "전이 표본이 작고 두 자료의 사람 중복은 알 수 없다. 종료 표식과 실제 정지 시각의 차이, 자세와 잔여 운동, 드문 측정도 결과를 바꿀 수 있다. 독립 자료에서 운동 전 값을 두 번 측정하고 정지 시각과 자세를 확인해 같은 절차로 평가할 필요가 있다.",
            "The transfer sample was small and overlap of people is unknown. Marker lag, posture, residual activity and sparse sampling can alter the result. A new independent study should repeat the pre-bout measurement, verify the stop time and posture, then apply the same evaluation.",
        ),
        p(
            "이 검증은 두 실측 평균을 제공한 조건에 한정된다. 하루 모형의 시작값 추정, 개인의 운동 능력이나 임상 예측을 검증하지 않았다.",
            "This study conditions on two observed means. It does not validate the day model’s inputs, assess personal fitness or support clinical prediction.",
            "note",
        ),
        h("공개 자료와 재현", "Data and reproducibility"),
        '<div class="sources"><p>REDATA · Uruguay · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · '
        + t("구간 분할, 가중 평균, 모형 적합 및 오차 집계", "Segmented, weighted, fitted and aggregated")
        + "</p>"
        + '<p>Biancardi, Bona &amp; Parada (2025). Lateral walking. <a href="https://doi.org/10.60895/redata/gxgohs">10.60895/redata/gxgohs</a></p>'
        + '<p>Torres, Biancardi &amp; Fábrica (2025). Walking and tango walk. <a href="https://doi.org/10.60895/redata/mzjkha">10.60895/redata/mzjkha</a></p>'
        + "<p>"
        + t(
            "두 자료는 앞서 호흡가스 비율 연구에도 사용했다. 표식과 측정 범위를 확인한 뒤 채점 전에 저장소에 고정한 탐색 계획이다. 외부 사전 등록은 하지 않았다.",
            "We used both releases previously for gas ratios. This exploratory plan was frozen in the repository after inspecting labels and coverage and before scoring. It had no external registration.",
        )
        + "</p></div>",
        '<div class="actions">'
        + " · ".join(
            [
                resource("WALK_RETURN_PROTOCOL.md", "계획", "Plan", data["plan"]),
                resource("WALK_RETURN.md", "방법", "Methods"),
                resource("walk_return.py", "추정", "Fit"),
                resource("walk_return_results.json", "전체 결과", "Results"),
                resource("verify_walk_return.py", "검산", "Check"),
                link("https://yj-yu.github.io/human-worldmodel/#world/recovery", "3D에서 보기", "3D view"),
            ]
        )
        + "</div>",
    )
    return (
        f'<article lang="{lang}">'
        + first
        + second
        + third
        + fourth
        + fifth
        + sixth
        + seventh
        + "</article>"
    )


def style():
    css = """
    .track{width:min(100%,560px);margin:1rem auto}
    .pair-layout{display:grid;grid-template-columns:1.22fr 1fr;gap:1.3em;align-items:center}
    .pair-layout h2{margin-top:0}
    .pair-layout figure{margin:.7rem 0 0}
    .caption{font-size:.87rem;color:var(--muted)}
    .barvalue{font-weight:600;fill:currentColor}
    .later{color:#5c7887}
    .decay{fill:none;stroke-width:2.4}
    .fixed{stroke:var(--rust);stroke-dasharray:5 2}
    .shared{stroke:#55748f;stroke-width:2.7;stroke-dasharray:2 3}
    .separate{stroke:var(--green)}
    .key,.choices{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:1rem;margin:.35rem 0}
    .key span:before{content:"";display:inline-block;width:18px;vertical-align:middle;margin-right:5px;border-top:3px solid var(--green)}
    .key span:first-child:before{border-top:3px dashed var(--rust)}
    .key span:nth-child(2):before{border-top:3px dotted #55748f}
    .key{font-size:.85rem;font-weight:600}
    .panel{display:none}
    .explorer{position:relative;margin-top:1rem}
    .explorer input{position:absolute;width:1px;height:1px;opacity:0;top:0}
    .choices{justify-content:flex-start;gap:.45rem;font-size:.9rem}
    .choices label{border:1px solid var(--rule);padding:.3rem .72rem;border-radius:5px;cursor:pointer}
    .choices label:hover{border-color:var(--green)}
    .panel tbody tr:last-child *{font-weight:600;color:var(--green)}
    section:nth-child(2) tbody tr:nth-child(2) *{font-weight:400;color:var(--ink)}
    section:nth-child(2) tbody tr:nth-child(5) *{font-weight:600;color:var(--green)}
    .sources{overflow-wrap:anywhere}
    article[lang=en] .formula b{font-size:1rem}
    .formula{overflow-wrap:anywhere}
    .actions{gap:.48rem}
    @media(max-width:625px){
      .pair-layout{display:block}.pair-layout h2{margin-top:.8rem}
      .pair-layout figure{max-width:365px;margin:1em auto 0}
      table{font-size:clamp(10px,2.75vw,14px)}
      section:nth-child(6) td:last-child{white-space:normal}
      .key{gap:.65rem}
      .formula{padding:.58rem}
    }
    @media print{
      .choices,.explorer input{display:none}
      figure{break-inside:avoid}
      .track{max-width:480px}
      .panel{display:none!important}
      .panel.transfer.s60{display:block!important}
      section{display:block;position:relative;padding:0 0 10mm}
      footer{position:absolute;bottom:0;left:0;right:0}
      table{font-size:.88rem}
      .actions{margin:.9rem 0 0}
      .formula b{font-size:1rem}
      .sources{margin-bottom:0}
    }
"""
    for lang in ("ko", "en"):
        for key, labels in (("set", ("transfer", "held_out")), ("secs", PERIODS)):
            for val in labels:
                i = f"{lang}-{key}-{val}"
                label = f'~.choices label[for="{i}"]'
                css += f"#{i}:checked{label}{{background:var(--green);color:white}}\n"
                css += f"#{i}:focus-visible{label}{{outline:3px solid var(--rust);outline-offset:2px}}\n"
        for source in ("transfer", "held_out"):
            for k in PERIODS:
                css += f"#{lang}-set-{source}:checked~#{lang}-secs-{k}:checked~.panel.{source}.s{k}{{display:block}}\n"
    return css


def render():
    data = load()
    start = head("보행 후 회복을 예측할 수 있을까 · Post-walk recovery")
    start = start.replace("10.8pt", "12pt").replace("11.4pt", "12.9pt")
    return (
        start.replace("</style>", style() + "</style>")
        + edition(data, "ko")
        + "\n"
        + edition(data, "en")
        + "\n</body></html>\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    choices = cli.add_mutually_exclusive_group(required=True)
    choices.add_argument("--write", action="store_true")
    choices.add_argument("--check", action="store_true")
    args = cli.parse_args()
    html = render()
    if args.write:
        PAPER.write_text(html, encoding="utf-8")
    elif html != PAPER.read_text(encoding="utf-8"):
        raise SystemExit("Update " + PAPER.name)
