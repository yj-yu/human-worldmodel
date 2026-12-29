"""Typeset a bilingual, printable account of the occipital transfer checks.

Run as python -m tools.evidence.occipital_paper --write or --check.
"""

from __future__ import annotations

import argparse
from html import escape
import json

from . import occipital as m
from . import occipital_browser as browser
from . import occipital_components as cross
from . import occipital_extra as supplement
from . import occipital_scale as scale
from . import occipital_score as score
from .study_layout import head, num, table

PAGE = m.HERE.parents[1] / "docs/research/brain.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
PLAN = "b979337b79ae2ab2f13dfff4ade23e6b8cc72b18"
AXES = "1c17a87986e0a819c9ab901381a9cb6912b8088f"
LOCK = "d322db11f1ea12563ddfca097631bbc9831bee98"
DECISION = "6425c42dd5b4c92c6c118e1effb75edbdf8662ce"
STRESS = "b8bb90bab632bb479ec3d306cda09cec7cf14666"
TITLE = "후두엽 포도당 반응의 시간과 크기 · Timing and gain in occipital glucose response"
MODELS = ("zero", "instant", "lag", "shift")
NAMES = {
    "zero": ("변화 없음", "Zero"),
    "instant": ("즉시", "Instant"),
    "lag": ("점진", "Gradual"),
    "shift": ("고정 지연", "Shift"),
    "ordinal": ("순서", "Order"),
    "ticks": ("눈금", "Ticks"),
    "first": ("첫 점", "First"),
    "split": ("혼합", "Mix"),
    "lean": ("정상 체중 · 학습", "Lean · fit"),
    "obesity": ("비만", "Obesity"),
    "t2d": ("2형 당뇨병", "Type 2"),
    "t1d": ("1형 당뇨병", "Type 1"),
    "week0": ("0주", "Week 0"),
    "week12": ("12주", "Week 12"),
}
INK = "#173649"
TEAL = "#00776a"
CLAY = "#b95328"
BLUE = "#3b63a0"
MUTED = "#50677a"
GRID = "#d2dfe2"


def signed(x, d=4):
    return ("+" if x > 0 else "") + num(x, d)


def load():
    values = {}
    for k, file, fn in [
        ("scores", score.RESULTS, lambda: score.rounded(score.calculate())),
        ("extra", supplement.OUT, supplement.calculate),
        ("cross", cross.OUTPUT, cross.calculate),
        ("scale", scale.OUT, scale.calculate),
    ]:
        values[k] = json.loads(file.read_text(encoding="utf8"))
        if values[k] != fn():
            raise ValueError(f"Update {file.name} before rendering")
    values["source"] = browser.data()["groups"]
    values["lock"] = json.loads(m.LOCK.read_text(encoding="utf8"))["clocks"]
    return values


def draw_plot(title, series, xticks, yticks, *, observed=None, scale_axis=False):
    """Connect only modeled traces. Each circle is a digitized group mean."""
    left, right, top, bottom = 44, 321, 38, 174

    def X(t):
        return left + (right - left) * (t - xticks[0]) / (xticks[-1] - xticks[0])

    def Y(v):
        return bottom - (bottom - top) * (v - yticks[0]) / (yticks[-1] - yticks[0])

    def label(x, y, text, anchor="middle", ink=MUTED, size=12):
        return f'<text x="{x:.2f}" y="{y:.2f}" text-anchor="{anchor}" style="fill:{ink};font-size:{size}px">{escape(text)}</text>'

    bits = [
        f'<svg viewBox="0 0 338 202" role="img" aria-label="{escape(title)}">',
        label(left, 18, title, "start", INK, 14),
    ]
    for y in yticks:
        baseline = scale_axis and y == 0
        bits.append(f'<path d="M{left} {Y(y):.3f}H{right}" stroke="{INK if baseline else GRID}"/>')
        bits.append(label(left - 7, Y(y) + 4, num(y, 2 if scale_axis else 1)))
    for x in xticks:
        bits.append(label(X(x), 194, str(x) + ("×" if scale_axis else "′")))
    for xs, ys, color, dash in series:
        points = " ".join(f"{X(x):.3f},{Y(y):.3f}" for x, y in zip(xs, ys, strict=True))
        bits.append(
            f'<polyline points="{points}" stroke="{color}" stroke-width="2.4" stroke-linejoin="round" fill="none" stroke-dasharray="{dash}"/>'
        )
    if observed is not None:
        for x, y in zip(*observed, strict=True):
            bits.append(f'<circle cx="{X(x):.3f}" cy="{Y(y):.3f}" r="3.45" color="{INK}"/>')
    return "".join(bits) + "</svg>"


def response_panel(data, key, title, times10=False):
    src = data["source"][key]

    def predicted(k):
        if key == "t1d":
            return data["extra"]["clocks"]["windows"][k]["prediction"]
        return data["lock"]["windows"][k][key + ("Times10" if times10 else "")]

    series = [
        (m.ENDS, predicted(k), color, dash)
        for k, color, dash in [("instant", CLAY, "6 3"), ("lag", TEAL, "none")]
    ]
    return draw_plot(
        title,
        series,
        [0, 30, 60, 90, 120],
        [0, 0.5, 1, 1.5, 2],
        observed=(src["observedAt"], src["observed"]),
    )


def scale_panel(data, clock, title):
    rows = data["scale"]["clock"][clock]["paired"]
    lines = []
    for k, c, d in [("ordinal", CLAY, "6 3"), ("first", BLUE, "2 3"), ("ticks", TEAL, "none")]:
        x, y = zip(*rows[k]["vertices"])
        lines.append((x, y, c, d))
    return draw_plot(title, lines, [1, 2, 4, 6, 8, 10], [-0.10, -0.05, 0, 0.05, 0.10], scale_axis=True)


def legend(items):
    return (
        '<div class="plot-key">'
        + "".join(f'<span style="color:{c}">{s}</span>' for c, s in items)
        + "</div>"
    )


def pair(caption, key, panels):
    return (
        "<figure>"
        + legend(key)
        + '<div class="plots">'
        + "".join(panels)
        + "</div><figcaption>"
        + caption
        + "</figcaption></figure>"
    )


def model_errors(t, rows, caption):
    return table(
        [t("모형", "Model"), "MAE", t("편향", "Bias"), "0–60′", "60–120′"],
        [
            (
                t(*NAMES[k]),
                num(rows[k]["mae"], 4),
                signed(rows[k]["bias"]),
                num(rows[k]["early"], 4),
                num(rows[k]["late"], 4),
            )
            for k in MODELS
        ],
        caption,
    )


def edition(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    def name(k):
        return t(*NAMES[k])

    def h(ko, en):
        return "<h2>" + t(ko, en) + "</h2>"

    def para(ko, en, style=""):
        return f'<p class="{style}">' + t(ko, en) + "</p>"

    def link(url, ko, en):
        return f'<a href="{url}">' + t(ko, en) + "</a>"

    def footnote(caption, body):
        return (
            "<details><summary>" + caption + '</summary><div class="overflow">' + body + "</div></details>"
        )

    pages = []

    def page(mark, *parts):
        pages.append(
            '<section><div class="folio"><span>HWM / 40 · MRS</span><span>'
            + mark
            + "</span></div>"
            + "\n".join(parts)
            + f"<footer><span>Human World Model · {t('연구 초안', 'Research draft')}</span><span>{len(pages) + 1} / 7</span></footer></section>"
        )

    scores = data["scores"]["clock"]
    w = scores["windows"]
    ext = w["paired"]
    fit = data["lock"]["windows"]
    first = ext["ordinal"]["printed"]
    ticks = ext["ticks"]["times10"]
    obskey = [
        (INK, t("● 관측 평균", "● Group mean")),
        (TEAL, t("━ 점진 반응", "━ Gradual")),
        (CLAY, t("┅ 즉시 반응", "┅ Instant")),
    ]
    nominal = signed(first["contrast"], 5)
    page(
        t("핵심 결과", "Findings"),
        "<h1>"
        + t(
            "혈당이 오를 때 뇌 포도당의 반응 속도를 다른 집단에도 적용할 수 있을까?",
            "Does the timing of brain glucose changes transfer across groups?",
        )
        + "</h1>",
        para(
            "세 연구의 집단 평균을 사용해 혈장 포도당 곡선에서 후두엽 포도당 변화를 추정했다. 한 집단에서 학습한 시간상수를 다른 집단에 적용하면 오차가 일관되게 작아지지 않았다.",
            "We used published group means from three studies to estimate occipital glucose change from plasma glucose. A time constant learned in one group failed to reduce error consistently in the others.",
            "lead",
        ),
        h("무엇을 비교했나", "What the comparison asks"),
        para(
            "정맥 주입으로 혈당을 높여 유지한 실험에서 혈장 포도당 변화를 즉시 따르는 모형과 서서히 따르는 모형을 비교했다. 2017년 정상 체중 9명의 평균에만 맞췄다. 기준선 대비 뇌 변화량은 양성자 자기공명분광법으로 측정했다.",
            "During an intravenous hyperglycaemic clamp we compared an immediate response to plasma change with a gradual one. We fitted only the 2017 mean of nine lean participants. Proton magnetic resonance spectroscopy (MRS) supplied the change from baseline.",
        ),
        pair(
            t(
                "그림 1. 2022년 첫 방문. 세로축은 후두엽 포도당 변화량(mmol/L), 가로축은 주입 시작 후 시간이다. 점은 원래 시각의 13개 평균이다. 선은 각 10분 구간에 대한 12개 평균 추정값을 구간 끝에 놓고 연결했다. 10배 가정은 출판 자료의 불일치를 살피기 위한 것이다.",
                "Figure 1. Week 0 in 2022. Occipital glucose change (mmol/L) against minutes from infusion. Dots show all 13 readings at printed times. Lines join the 12 predicted interval means at their end times. The ×10 input is an unconfirmed sensitivity.",
            ),
            obskey,
            [
                response_panel(data, "week0", t("혈장 눈금 그대로", "Plasma as printed")),
                response_panel(data, "week0", t("혈장 눈금 10배 가정", "Plasma ×10 sensitivity"), True),
            ],
        ),
        h("다른 연구에 적용한 결과", "Transfer to a second publication"),
        para(
            f"같은 8명의 두 방문을 같은 비중으로 평균했다. 계획의 순서 규칙과 출판된 혈장 눈금을 따르면 점진 모형의 평균 절대 오차가 즉시 모형보다 {nominal} mmol/L 컸다. 이 규칙은 일부 관측 뒤의 혈장을 사용한다. 시각과 눈금 모두 불확실하다.",
            f"We weighted two visits by the same eight people equally. With the planned order rule and printed plasma scale, the gradual minus instant difference in mean absolute error (MAE) was {nominal} mmol/L. That pairing uses some later plasma information. Both timing and scale are uncertain.",
        ),
        para(
            "자료의 눈금과 시각을 바꾸면 오차가 달라진다. 개인의 식후 뇌 포도당이나 수송체의 속도를 추론할 수 없다.",
            "Conclusions depend on the measurement clock and axis interpretation. The data do not establish individual meal responses or transporter kinetics.",
            "note",
        ),
    )

    def model_fit():
        rows = []
        for k in MODELS:

            def cell(clock):
                row = data["lock"][clock][k]
                return [num(row["gain"], 4), num(row["minutes"], 2) if row["minutes"] else "—"]

            rows.append((name(k), *cell("windows"), *cell("endpoints")))
        return table(
            [
                t("모형", "Model"),
                t("평균 g", "Mean g"),
                t("평균 분", "Mean min"),
                t("끝값 g", "End g"),
                t("끝값 분", "End min"),
            ],
            rows,
            t(
                "표 1. 두 시간 해석에서 각각 학습한 계수와 시간",
                "Table 1. Gains and times fitted separately for each clock",
            ),
        )

    def same_results():
        rows = []
        for k, group in w["sameStudy"].items():
            rows.append(
                [
                    name(k) + " (" + str(data["source"][k]["n"]) + ")",
                    *(num(group[j]["mae"], 4) for j in MODELS),
                ]
            )
        return table(
            [t("집단 (명)", "Group (n)"), *[name(k) for k in MODELS]],
            rows,
            t("표 2. 2017년 구간 평균 오차 · MAE, mmol/L", "Table 2. 2017 interval means · MAE in mmol/L"),
        )

    page(
        t("모형과 학습", "Models and training"),
        h("하나의 혈장 곡선에서 네 가지 예측을 만들었다", "Four estimates from the same plasma trajectory"),
        para(
            "출판된 도표에서 표시점의 중심을 읽어 축 단위로 환산했다. 혈장 변화 x는 시점 0의 혈장을 뺀 값이고, B는 기준선 대비 후두엽 포도당 변화다. 두 축 모두 도표에 적힌 mmol/L를 유지했다. 측정 영역은 30 × 20 × 30 mm, 18 mL다. 주입 전 변화는 0으로 둔다.",
            "We read marker centres and converted pixel positions using the plotted axes. Plasma change x is relative to minute zero. B is occipital glucose change from baseline in an 18 mL volume (30 × 20 × 30 mm). Both axes retain the printed mmol/L units. Pre-infusion change is zero.",
        ),
        '<p class="formula"><b>B = 0 &nbsp; · &nbsp; B = g x &nbsp; · &nbsp; τ dB/dt = g x − B &nbsp; · &nbsp; B(t) = g x(t − d)</b></p>',
        para(
            "시간 t는 분이다. 관측 혈장을 직선으로 잇고 각 선분에서 식과 적분을 해석적으로 계산했다. 주 분석은 10분 평균이다. 구간 끝값을 쓰는 별도 분석에서는 학습부터 다시 했다. 모든 모형에서 같은 관측 구간만 평가했다.",
            "Time t is in minutes. We interpolated plasma linearly and integrated each ramp analytically. We used 10-minute averages for the main comparison, then refitted for endpoint samples. Competitors shared the same observation windows.",
        ),
        para(
            "최소제곱법으로 절편 없이 음이 아닌 g를 구했다. τ는 1–90분, 고정 지연 d는 0–60분에서 0.25분 간격으로 탐색했다. 훈련 구간의 가중치는 같고 동률이면 짧은 시간을 선택했다.",
            "Least squares through the origin gave a nonnegative gain g. We searched τ over 1–90 min and fixed delay d over 0–60 min in 0.25-minute steps, weighting windows equally and breaking ties toward shorter times.",
        ),
        para(
            "주 분석의 τ는 15.75분이다. 입력이 갑자기 바뀌어 일정하면 그 시간 동안 최종 변화의 약 63%까지 접근한다. 일정 시간 반응이 없다가 시작한다는 의미는 아니다.",
            "The main fit gives τ = 15.75 min. For a sustained step, the model reaches about 63% of the final change by then. The response starts immediately.",
        ),
        model_fit(),
        h("학습 집단에서만 보인 이득", "The gain on training data"),
        same_results(),
        para(
            "정상 체중 집단의 오차는 학습 오차다. 같은 연구의 다른 두 집단에서는 점진 모형의 오차가 더 컸다. 2형 집단에서 혈장 60분과 70분이 가려져 50분과 80분 사이를 보간했다. 이 부분은 그 시점 이후의 정보를 포함한다.",
            "The lean row is training error. The other groups in this study had higher error with the gradual model. Two obscured plasma points at 60 and 70 min in the type 2 series required interpolation between 50 and 80 min. This includes later information.",
        ),
    )

    def contrasts():
        rows = []
        for k in score.ALIGNMENTS:
            for scale_id, tag in [("printed", "×1"), ("times10", "×10")]:
                row = ext[k][scale_id]
                rows.append(
                    [
                        name(k) + " " + tag,
                        *(num(row["mean"][j]["mae"], 4) for j in MODELS),
                        signed(row["contrast"]),
                    ]
                )
        return table(
            [t("대응", "Pairing"), *[name(k) for k in MODELS], "Δ"],
            rows,
            t(
                "표 3. 두 방문의 구간 평균 결과 · MAE, mmol/L",
                "Table 3. Interval averages across visits · MAE in mmol/L",
            ),
        )

    def visits(clock, scheme, scale_id):
        row = scores[clock]["paired"][scheme][scale_id]
        return "".join(
            model_errors(
                t,
                row["visits"][v],
                name(v) + " · " + name(scheme) + " · " + ("×10" if scale_id == "times10" else "×1"),
            )
            for v in score.VISITS
        )

    def disclosure(clock, scheme, scale_id):
        timing = t("구간 평균", "Averages") if clock == "windows" else t("끝값", "Endpoints")
        return footnote(
            " · ".join([timing, name(scheme), "×10" if scale_id == "times10" else "×1"]),
            visits(clock, scheme, scale_id),
        )

    page(
        t("두 방문", "Paired visits"),
        h("시각과 눈금에 남은 두 가지 불확실성", "Two ambiguities in a second publication"),
        para(
            "2022년 2형 당뇨병 참가자 8명의 첫 방문과 12주 방문을 각각 평가했다. 2017년 모형과 2022년 혈장 입력으로 추정값을 고정한 후 뇌 변화량의 좌표를 읽었다. 방문별로 12개 오차의 절댓값을 평균하고 두 방문의 평균을 냈다.",
            "We evaluated weeks 0 and 12 separately for the same eight participants with type 2 diabetes in 2022. We froze predictions from the 2017 fit and the 2022 plasma inputs before reading the brain curve. We averaged 12 absolute errors per visit, then averaged visits equally.",
        ),
        para(
            "<b>눈금.</b> 그림 3b의 혈장은 1.5 mmol/L가 축 상한이고 본문의 목표는 12.2 mmol/L다. 출판된 숫자와 그 10배를 모두 계산했다. 불일치를 확인하기 전에는 어느 쪽도 실제 농도로 확정할 수 없다.",
            "<b>Scale.</b> The plasma axis in Figure 3b ends at 1.5 mmol/L. The protocol target is 12.2 mmol/L. We retained the published numbers and tested a tenfold multiplier. The intended calibration remains unresolved.",
        ),
        para(
            "<b>시각.</b> 10분 구간 12개에 대해 도표에는 5분, 10분, 이후 120분까지 10분마다 총 13점이 찍혀 있다. 계획의 순서 규칙은 앞 12점을 써서 120분을 빼고 관측 뒤의 혈장까지 쓴다. 눈금 규칙은 5분만 제외한다. 나머지 두 방식은 첫 구간에 5분만 쓰거나 5분과 10분의 평균을 쓴다.",
            "<b>Time.</b> There are 12 ten-minute windows but 13 markers at 5 min and every 10 min through 120. The planned order rule pairs the first 12, omits 120 min and uses future plasma. Ticks match 10 to 120 and omit 5. First and Mix replace the first target with minute 5 or the mean of 5 and 10.",
        ),
        table(
            [t("구간 끝", "End"), "10′", "20′", "30′", "…", "120′"],
            [
                (name("ordinal"), "5′", "10′", "20′", "…", "110′"),
                (name("ticks"), "10′", "20′", "30′", "…", "120′"),
                (name("first"), "5′", "20′", "30′", "…", "120′"),
                (name("split"), t("5·10′ 평균", "5′, 10′ mean"), "20′", "30′", "…", "120′"),
            ],
            t("어느 시각의 관측값과 비교하는가", "Which observations are paired to each window?"),
        ),
        contrasts(),
        para(
            "Δ는 점진 모형의 MAE에서 즉시 모형의 MAE를 뺀 값이다. 음수면 점진 모형의 오차가 작다. 위 여덟 가지 조합 모두 양수다. 순서 대응은 실시간 예측의 근거로 부적합하다.",
            "Δ is gradual minus instant MAE. Negative values favour gradual response. The eight contrasts above are positive. The order pairing is unsuitable for real-time forecasting.",
            "note",
        ),
        para(
            "시각이 맞는 결과를 기본 화면에 두고, 원래 계획대로 순서를 따른 결과도 함께 보존했다.",
            "The viewer opens on matching times and also retains the original order rule.",
        ),
    )
    jitter = data["scores"]["digitization"]["results"]["windows"]
    gap = jitter["contrasts"]["ordinal"]["printed"]

    def pct(k):
        return num(k, 5)

    page(
        t("방문별 오차", "Visit errors"),
        h("평균이 가리는 시간별 오차", "How errors vary over time"),
        para(
            "각 방문에서 네 모형의 구간 평균을 비교했다. 편향은 추정에서 관측을 뺀 값의 평균이다. 마지막 두 열은 시간순 여섯 구간씩의 MAE다. 모든 결과의 단위는 mmol/L다.",
            "Each table compares the four interval-average models. Bias is the mean signed error, estimate minus observation. The last two columns give MAE for the first and last six windows. All values are in mmol/L.",
        ),
        visits("windows", "ordinal", "printed"),
        h(
            "눈금에 맞추고 혈장 입력을 10배로 가정한 경우",
            "Matching the ticks and multiplying plasma by ten",
        ),
        para(
            "두 방문의 평균 MAE는 즉시 모형에서 "
            + num(ticks["mean"]["instant"]["mae"], 4)
            + ", 점진 모형에서 "
            + num(ticks["mean"]["lag"]["mae"], 4)
            + "였다. 시간 해석을 바꾸어도 원래 입력의 불확실성은 남는다.",
            "Across visits the instant MAE was "
            + num(ticks["mean"]["instant"]["mae"], 4)
            + " and the gradual MAE was "
            + num(ticks["mean"]["lag"]["mae"], 4)
            + ". This pairing preserves the printed times. The input scale remains uncertain.",
        ),
        visits("windows", "ticks", "times10"),
    )
    interval = data["scale"]["clock"]["windows"]["paired"]
    endpoints = data["scale"]["clock"]["endpoints"]["paired"]

    def zeros(r):
        return "–".join(num(x, 3) for x in r["zeros"])

    sens = data["scale"]["sensitivity"]["minimumContrast"]["windows"]["independent_visit_minima"]
    page(
        t("사후 분석 1", "Post hoc 1"),
        h("혈장 눈금만 바꾸면 결과가 뒤집힐까?", "Can the plasma scale alone reverse the result?"),
        para(
            "두 모형은 혈장의 변화량에 선형으로 반응한다. 2022년 혈장 입력에 s를 곱하면 두 추정에도 s가 곱해진다. 1배와 10배 사이 전 구간을 살폈다. 이 범위는 가정을 비교할 때 쓴 것으로 생리적으로 가능한 보정 범위를 뜻하지 않는다.",
            "Both models are linear in plasma change. Multiplying the 2022 plasma input by s scales both outputs by s. We stress-tested every factor from 1 to 10. Intermediate values do not represent proposed physiological corrections.",
        ),
        pair(
            t(
                "그림 2. 가로축은 혈장 배수, 세로축은 Δ(mmol/L)다. 선이 0 아래로 내려간 구간에서만 점진 모형이 유리하다. 시각 대응과 구간 해석에 따라 부호가 달라질 수 있다.",
                "Figure 2. Input multiplier versus Δ in mmol/L. Gradual response helps only below zero. Changing the pairing or observation clock can change the sign.",
            ),
            [(TEAL, "━ " + name("ticks")), (BLUE, "┈ " + name("first")), (CLAY, "┅ " + name("ordinal"))],
            [
                scale_panel(data, "windows", t("10분 평균", "10-minute means")),
                scale_panel(data, "endpoints", t("구간 끝값", "Endpoint fit")),
            ],
        ),
        para(
            "점진 추정 r, 즉시 추정 i, 관측 y에 대해 |sr − y| − |si − y|의 기울기는 y/r, y/i에서만 변할 수 있다. 분모가 0인 항은 제외했다. 보관된 소수값을 유리수로 읽고 모든 꺾임과 교점을 계산했다.",
            "For gradual r, instant i and observed y, the slope of |sr − y| − |si − y| can change only at y/r and y/i. We skipped zero denominators and computed all vertices and crossings using rational arithmetic on stored decimals.",
        ),
        para(
            f"시간 눈금에 맞춘 구간 평균은 두 방문 각각에서 전 범위에 걸쳐 Δ가 양수였다. 순서대로 대응하면 {zeros(interval['ordinal'])}배에서, 끝값 모형을 눈금에 맞추면 {zeros(endpoints['ticks'])}배에서 음수가 됐다.",
            f"With matched times and interval means, Δ was positive at each visit throughout. It was negative inside {zeros(interval['ordinal'])}× with order pairing, and inside {zeros(endpoints['ticks'])}× with matched endpoint fits.",
        ),
        table(
            [t("모형 해석", "Readout"), t("대응", "Pairing"), t("최소 Δ", "Min Δ"), t("최대 Δ", "Max Δ")],
            [
                [row_label, name(key), signed(r[key]["minimum"][1], 5), signed(r[key]["maximum"][1], 5)]
                for r, row_label in [(interval, t("평균", "Mean")), (endpoints, t("끝값", "End"))]
                for key in ("ticks", "ordinal")
            ],
            t("배수 1–10 전체에서의 차이 · mmol/L", "Range over the full 1–10 scale interval · mmol/L"),
        ),
        para(
            "첫 관측을 5분과 10분 값 사이에서 바꿔도 구간 평균의 결론은 유지됐다. 두 절대거리의 차이가 첫 관측값에 대해 단조이므로 양 끝만 확인하면 된다. 나머지 11개 시각은 고정했다.",
            "For matched windows this holds even if the first reading varies between the 5- and 10-minute values. The difference of absolute distances is monotone in that reading, so the two extremes suffice. Eleven later times stay fixed.",
            "note",
        ),
    )

    extra = data["extra"]["clocks"]["windows"]
    crossed = data["cross"]["clock"]["windows"]

    def crossover():
        rows = []
        for k in ("lean", "obesity", "t2d", "t1d", "week0Times10", "week12Times10"):
            d = crossed[k]
            key = name(k.replace("Times10", "")) + (" ×10" if k.endswith("Times10") else "")
            fmt_keys = ("instant_instant", "instant_lag", "lag_instant", "lag_lag")
            rows.append([key, *(num(d[j]["mae"], 3) for j in fmt_keys)])
        return table(
            [t("집단", "Series"), "I · a", "I · b", "R · a", "R · b"],
            rows,
            t(
                "표 4. 반응 형태와 계수의 교차 비교 · MAE, mmol/L",
                "Table 4. Crossing response shape and gain · MAE in mmol/L",
            ),
        )

    page(
        t("사후 분석 2", "Post hoc 2"),
        h("시간상수와 반응의 크기를 분리했다", "Separating timing from response size"),
        para(
            "처음 결과를 본 후, 2019년 1형 당뇨병 참가자 14명의 시계열을 추가로 확인했다. 추가 자료의 수치를 읽기 전에 분석 범위를 기록했다. 2017년과 대조군이 겹쳐 이들은 제외했다. 같은 연구진의 자료로, 앞선 결과와 합산하지 않았다.",
            "After the initial analysis we identified an additional series of 14 people with type 1 diabetes in 2019. We documented this check before reading the panel. We excluded controls shared with 2017. Results from this related study remain separate.",
        ),
        pair(
            t(
                "그림 3. 후두엽 포도당 변화(mmol/L)와 시간(분). 점진 반응은 첫 시간에 오차를 줄였지만 두 번째 시간에는 실제 평균을 크게 웃돌았다.",
                "Figure 3. Occipital change (mmol/L) against minutes. The gradual response reduced early error but overshot the mean later.",
            ),
            obskey,
            [
                response_panel(data, "t2d", t("2017년 2형 · 6명", "2017 type 2 · n = 6")),
                response_panel(data, "t1d", t("2019년 1형 · 14명", "2019 type 1 · n = 14")),
            ],
        ),
        model_errors(
            t, extra, t("2019년 첫 한 시간과 다음 한 시간 · mmol/L", "2019 first and second hours · mmol/L")
        ),
        para(
            "이 차이를 본 뒤 두 계수를 서로 바꿔 보았다. I는 즉시, R은 점진 모형이다. 작은 계수 a는 "
            + num(fit["instant"]["gain"], 4)
            + ", 큰 계수 b는 "
            + num(fit["lag"]["gain"], 4)
            + "다. 추가 학습은 하지 않았다.",
            "We then exchanged the two fitted gains. I is instantaneous and R gradual. The smaller gain a is "
            + num(fit["instant"]["gain"], 4)
            + " and the larger gain b is "
            + num(fit["lag"]["gain"], 4)
            + ". No new fit was made.",
        ),
        crossover(),
        para(
            "작은 계수에서 점진 반응은 2017·2019년 비교 집단 세 곳의 첫 한 시간에 유리했다. 2022년 두 방문의 눈금 대응 분석에서는 오히려 오차가 커졌다. 10배 가정에서도 같았다.",
            "At fixed smaller gain the gradual model helped early in the three unfitted 2017 and 2019 series. It hurt early at both 2022 visits with times matched, including the ×10 sensitivity.",
        ),
    )

    def source(path, revision, text):
        return link(f"{REPO}/blob/{revision}/tools/evidence/{path}", text, text)

    def publication(key, article, label):
        return link("https://doi.org/" + data["source"][key]["doi"], article, article) + " · " + label

    refs = [
        publication("lean", "Hwang et al. · JCI Insight (2017)", "Fig. 1A,C"),
        publication("t1d", "Hwang et al. · Diabetes (2019)", "Fig. 1A,C"),
        publication("week0", "Sanchez-Rangel et al. · Diabetologia (2022)", "Fig. 3a,b")
        + " · "
        + link("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0", "CC BY 4.0"),
    ]
    history = [
        source("OCCIPITAL_PLAN.md", PLAN, t("분석 계획", "Plan")),
        source("OCCIPITAL_PLAN.md", AXES, t("축 확인", "Axis check")),
        source("occipital_lock.json", LOCK, t("예측 고정", "Predictions")),
        source("OCCIPITAL.md", DECISION, t("추가 비교 결정", "2019 decision")),
        source("OCCIPITAL.md", STRESS, t("계산 재현", "Reproduction")),
        source("occipital_scale.json", STRESS, t("모든 꺾임", "Vertices")),
    ]
    page(
        t("한계와 재현", "Limits and provenance"),
        h("어디까지 신뢰할 수 있을까?", "What can these data establish?"),
        para(
            f"그림의 평균 위치를 수직으로 ±2픽셀 범위에서 독립적으로 바꿔 같은 모형을 1,000회 다시 맞췄다. 출판 눈금과 순서 기준에서 Δ의 중앙 95% 범위는 {pct(gap['p025'])}–{pct(gap['p975'])} mmol/L였다. 음수는 없었다.",
            f"We refitted 1,000 times with independent uniform vertical perturbations of ±2 pixels to the readings, paired across models. Under the original order rule and printed scale the central 95% range of Δ was {pct(gap['p025'])}–{pct(gap['p975'])} mmol/L. None was negative.",
        ),
        para(
            f"추가로 매 반복에서 방문마다 배수와 첫 값의 가중치를 자유롭게 허용했다. 나머지 시각을 맞춘 구간 평균 분석에서 가장 작은 Δ는 {signed(sens['min'], 5)} mmol/L였다. 도표 판독의 영향만 살핀 결과다. 참가자 차이나 측정 보정의 불확실성을 반영하지 않는다.",
            f"We also varied the multiplier and first-reading weight separately by visit in each draw. With later times matched, the smallest interval-average Δ was {signed(sens['min'], 5)} mmol/L. This only tests digitization. It excludes sampling variation and calibration error.",
        ),
        para(
            "연구 장소와 연구진이 겹친다. 논문 간 참가자 중복도 더 있을 수 있다. 반복 측정이나 집단 평균을 독립된 사람으로 간주하지 않았다. 개인차·통계적 유의성·수송 기전은 판단할 수 없다. 연구 계획은 저장소에 기록했으며 등록 연구나 눈가림 실험은 아니다.",
            "The investigators and setting overlap. Other participant overlap cannot be ruled out. Repeated times and group means are not independent people. These results cannot establish individual effects, statistical significance or transport mechanisms. The repository decisions were neither registered nor blinded.",
        ),
        h("다음 검증에서 바꿀 점", "A more decisive test"),
        para(
            "다른 기관에서 참가자 중복 여부, 혈장 단위, 분광 측정 시작·끝 시각을 먼저 확인한다. 후기 계수와 초기 반응 형태의 검증을 분리하고, 감소 구간과 경구 섭취에서도 같은 계수가 유지되는지 평가한다.",
            "Use a disjoint site and verify participant separation, plasma units and MRS start and stop times before analysis. Evaluate late gain and early shape separately. Include falling inputs and an oral challenge to test transfer.",
        ),
        h("자료와 계산 이력", "Data and calculation history"),
        '<div class="sources"><p>' + "</p><p>".join(refs) + "</p></div>",
        para(
            "표시된 집단 평균을 수치화해 새로 계산하고 그렸다. 단위는 두 논문의 도표를 대조한 후 계획의 mmol/kg에서 mmol/L로 변경했다.",
            "We digitized published means and made new calculations and figures. Inspection of plotted units changed the planned mmol/kg to mmol/L.",
            "sources",
        ),
        '<div class="actions">' + " · ".join(history) + "</div>",
        '<div class="actions">'
        + link("../#world/brain/study", "모형 비교 열기 ↗", "Explore the comparison ↗")
        + link("../#world/brain", "MRI와 가상 하루 ↗", "MRI and the simulated day ↗")
        + "</div>",
        '<aside class="supplement">'
        + h("두 방문의 모든 비교", "Both visits under every convention")
        + "".join(disclosure(c, a, k) for c in m.CLOCKS for a in score.ALIGNMENTS for k in m.SCALE)
        + "</aside>",
    )
    return f'<article lang="{lang}">' + "\n".join(pages) + "</article>"


CSS = """
section:nth-child(2) tbody tr:nth-child(2) *{color:inherit;font-weight:400}
.plot-key{display:flex;flex-wrap:wrap;gap:4px 18px;font-weight:600;font-size:.88rem;margin-bottom:.32rem}
figure{margin:.95rem auto .66rem}
svg text{font-variant-numeric:tabular-nums}
.actions{gap:.5rem}
.supplement details{border-top:1px solid var(--rule);padding:.45rem 0}
summary{cursor:pointer;color:var(--green);font-weight:600}
.overflow{max-width:100%;overflow-x:auto}
@media(max-width:640px){
  section{padding:22px 14px}
  table{font-size:clamp(.72rem,2.75vw,.89rem)}
  tbody :is(td,th),thead th{padding:.36rem .18rem}
  section:nth-child(3) table,section:nth-child(6) table:last-of-type{
    display:block;overflow-x:auto;max-width:100%;font-size:.82rem
  }
  .plot-key{gap:5px 10px;font-size:.82rem}
  .actions{overflow-wrap:anywhere}
}
@media print{
  .supplement{display:none}
  section:nth-child(4) :is(th,td),section:nth-child(6) :is(th,td){padding:.25rem .36rem}
  section:nth-child(4) table {margin-top:.58rem}
  section:nth-child(4) caption{margin-bottom:.28rem}
  section:nth-child(6) figure{max-width:95%;margin-inline:auto}
  section h2:first-of-type{margin-top:1.05rem}
  section:first-child h2{margin-top:1.5rem}
  figure{margin:.62rem auto}
  .plots{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
  table{margin-top:.7rem}
  td,th{padding:.33rem .36rem}
  .actions{gap:3px 8px;margin:.68rem 0}
  section:last-child .sources{font-size:10pt;margin-bottom:.5rem}
  .note{margin:.65rem 0}
}
"""


def render():
    data = load()
    return (
        head(TITLE).replace("</style>", CSS + "</style>")
        + "\n".join(edition(data, k) for k in ("ko", "en"))
        + "\n</body></html>\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    value = render()
    if parser.parse_args().write:
        PAGE.write_text(value, encoding="utf8")
    elif PAGE.read_text(encoding="utf8") != value:
        raise SystemExit(f"Update {PAGE.name}")
