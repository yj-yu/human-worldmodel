"""Rebuild the Korean and English editions from verified paired summaries."""

from __future__ import annotations

import argparse
import hashlib
import json
from decimal import ROUND_CEILING, ROUND_FLOOR, Decimal
from html import escape
from pathlib import Path

if __package__:
    from . import flow_moments, flow_time
    from .prior_duration_paper import table
else:
    import flow_moments
    import flow_time
    from prior_duration_paper import table

ROOT = Path(__file__).resolve().parent
PAPER = ROOT.parents[1] / "docs/research/flow.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
REF = "dea5ffdc1bbbb0afbcca7749508960ec0baf939d"
DIGESTS = {
    "flow": "0432a606b9bd779447cb8e58ed9f50350ae4ebe17f2dfae1e248f53f4d271fe5",
    "flow_time": "a237257e81bd82c0afb543d1013485cf5bb0e528479b8b9b0a9d82c57546b030",
}


def load(root=ROOT):
    data = {}
    for name, expected in DIGESTS.items():
        raw = (root / (name + "_results.json")).read_bytes()
        if hashlib.sha256(raw).hexdigest() != expected:
            raise ValueError(f"Review revised {name} inputs")
        data[name] = json.loads(raw)
    if (
        flow_time.report() != data["flow_time"]
        or flow_moments.snapshot(flow_moments.report()) != data["flow"]
    ):
        raise ValueError("Recalculate summaries")
    return data


def n(x, digits=2, signed=False):
    return format(x, ("+" if signed else "") + f".{digits}f").replace("-", "−")


def outward(x, digits=2):
    unit = Decimal(1).scaleb(-digits)
    low = Decimal(str(x[0])).quantize(unit, rounding=ROUND_FLOOR)
    high = Decimal(str(x[1])).quantize(unit, rounding=ROUND_CEILING)
    return f"{low}–{high}"


def bound(label, x, domain, kind="good", digits=2):
    is_point = not isinstance(x, list)
    l, h = [x, x] if is_point else x
    a, b = domain
    if not a <= l <= h <= b:
        raise ValueError("Wrong axis scale")
    pos = 100 * (l - a) / (b - a)
    span = 100 * (h - l) / (b - a)
    style = f"--x:{pos:.4f}%;--w:{span:.4f}%"
    marker = ' class="point"' if is_point else ""
    value = n(x, digits) if is_point else outward(x, digits)
    return f'<div class="range-line {kind}"><b>{escape(label)}</b><span class="track" aria-hidden="true"><i{marker} style="{style}"></i></span><strong>{value}</strong></div>'


def axis(start, step):
    labels = "".join(f"<span>{start + i * step}</span>" for i in range(5))
    return f'<div class="axis" aria-hidden="true">{labels}</div>'


def article(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    flow, duration = data["flow"], data["flow_time"]
    rows = [f'<article lang="{lang}">']
    add = rows.append

    def text(ko, en, tag="p", cls=""):
        attr = f' class="{cls}"' if cls else ""
        add(f"<{tag}{attr}>{t(ko, en)}</{tag}>")

    def heading(a, b):
        text(a, b, "h3")

    def section(key, caption, title, first=False):
        tag = "h1" if first else "h2"
        add(
            f'<section id="{lang}-{key}"><header><b>Human Worldmodel　/　16</b><span>{t(*caption)}</span></header><{tag}>{t(*title)}</{tag}>'
        )

    def end(i):
        add(
            f'<footer><a href="#{lang}-start">{t("요속과 시간", "Flow and time")}</a><span>0{i}　/　06</span></footer></section>'
        )

    def switch(group, keys):
        add('<figure class="chart">')
        for i, (name, label) in enumerate(keys):
            selected = " checked" if i == 0 else ""
            add(
                f'<input class="{name}" id="{lang}-{name}" type="radio" name="{lang}-{group}"{selected}><label for="{lang}-{name}">{label}</label>'
            )

    def panels(name):
        add(f'<div class="{name}-panel">')

    def commit(rev):
        return f'<a href="{REPO}/commit/{rev}">{rev[:7]}</a>'

    def ref(file, caption):
        return f'<a href="{REPO}/blob/{REF}/tools/evidence/{file}">{caption}</a>'

    main = duration["printed"]["sample_sd"]
    wide = duration["rounding"]["sample_sd"]
    examples = duration["examples"]
    short = examples["lower"]["equal_weight_mean"][0]
    long = examples["upper"]["equal_weight_mean"][0]
    limits = outward(main["attained_extrema"])
    change = n(long - short)
    ratio = n(main["ratio_of_means"][0])
    avg = t("평균 요속", "Average flow")
    peak = t("최대 요속", "Peak flow")
    names = {
        "constant": t("집단 평균", "Group mean"),
        "print": t("본문 식", "Text equation"),
        "volume": t("V 재적합", "Refit V"),
        "both": t("A, V 재적합", "Refit A, V"),
    }

    section(
        "start",
        ("연구 초안", "Research draft"),
        (
            "같은 요속 표에서 나온 두 가지 평균 흐름 시간",
            "One flow table, two different mean durations",
        ),
        True,
    )
    text(
        "비뇨기계 · 공개 요약 통계 · 2026년 12월 23일",
        "Uroflowmetry · Published summaries · 23 December 2026",
        cls="eyebrow",
    )
    text(
        f"1,000명의 평균 배출량을 평균 요속으로 나누면 {ratio}초다. 실제로 흐른 시간을 기록별로 먼저 구해 평균하면 어떻게 될까? 두 개의 가상 표에서 그 답이 {change}초 달랐다. 두 표는 논문에 나온 부피와 요속의 평균, 표준편차, 범위, 상관계수가 모두 같다.",
        f"Divide the mean volume of 1,000 recordings by the mean flow rate and the answer is {ratio} seconds. Average each recording’s active flow time instead and the result can differ by {change} seconds between two constructed samples with the same reported means, SDs, ranges and correlation.",
        cls="lead",
    )
    sec = t("초", " s")
    add('<div class="cards">')
    for idx, z in zip("AB", (short, long)):
        add(
            f"<div>{t('구성 예시', 'Example')} {idx}<strong>{n(z)}{sec}</strong><small>{t('1,000개 기록의 평균', 'Mean of 1,000 records')}</small></div>"
        )
    add("</div>")
    heading(
        "부피를 요속으로 나눈 값의 평균은 어디에 있을까?",
        "Where can the mean of the individual ratios lie?",
    )
    switch(
        "timing",
        [
            ("primary", t("표 그대로", "As printed")),
            ("wide", t("반올림 허용", "Allow rounding")),
        ],
    )
    for label, z in (("primary", main), ("wide", wide)):
        panels(label)
        add(
            bound(
                t("평균끼리 나눈 값", "Ratio of means"),
                z["ratio_of_means"][0] if label == "primary" else z["ratio_of_means"],
                (44, 56),
                "bad",
            )
        )
        add(
            bound(
                t("평균 시간의 한계", "Mean time bounds"),
                z["attained_extrema"] or z["quadratic"],
                (44, 56),
            )
        )
        add(axis(44, 3))
        add("</div>")
    text(
        "그림 1 · 단위는 초다. 선은 요약 통계가 허용하는 바깥 한계다. 반올림을 고려해도 두 계산은 최소 0.84초 차이가 난다. 개인의 정상 범위나 신뢰구간을 뜻하지 않는다.",
        "Figure 1 · Seconds. Lines show outer bounds from summary data. Even allowing for rounding, the two calculations differ by at least 0.84 s. These bounds describe arithmetic uncertainty. They have no confidence level or individual reference interpretation.",
        "figcaption",
    )
    add("</figure>")
    text(
        f"표본 표준편차를 가정하고 표의 수치를 그대로 쓰면 평균은 <b>{limits}초</b> 안에 있다. 별도로 남성 500명의 자료에서 나온 네 가지 요속 예측법을 이 집단에 적용했다. 평균·최대 요속 모두 첫 집단의 평균을 쓰는 방법이 가장 작은 오차를 냈다.",
        f"With sample SDs and literal summaries, the mean must lie within <b>{limits} s</b>. We also transferred four rate predictors from a separate study of 500 men. Its group mean had the smallest error for both average and peak flow.",
        "p",
        "summary",
    )
    add(
        '<div class="jump">'
        + "".join(
            f'<a href="#{lang}-{k}">{t(ko, en)} ↘</a>'
            for k, ko, en in [
                ("why", "두 평균의 차이", "Weighting"),
                ("proof", "두 가지 예시", "Examples"),
                ("transfer", "예측 오차", "Transfer"),
                ("equations", "식 검토", "Equations"),
                ("sources", "한계와 자료", "Sources"),
            ]
        )
        + "</div>"
    )
    text(
        "AI 보조 · 탐색적 분석 · 미투고 · 동료 심사 전 · 개인의 검사 수치 예측에 사용할 수 없음",
        "AI assisted · Exploratory · No peer review or submission · Cannot predict an individual’s test result",
        cls="meta",
    )
    end(1)

    section(
        "why",
        ("시간 계산", "Estimand"),
        (
            "빠르게 흐른 기록에 더 큰 가중치가 붙는다",
            "A ratio of means gives faster flows more weight",
        ),
    )
    text(
        "국제요실금학회(ICS)는 배출된 부피 V를 실제 흐름이 측정된 시간 T로 나눈 값을 평균 요속 Q로 정의한다. 흐름이 멈춘 시간은 전체 배뇨 시간에만 들어간다. 같은 기록에서 Q = V/T이고 Q가 양수이면 T = V/Q다.",
        "The International Continence Society defines average flow Q as voided volume V divided by the time T with measurable flow. Interruptions count toward total voiding time. For positive Q measured on the same recording, T = V/Q.",
    )
    add(
        table(
            t(
                "표 1 · 계산 방법을 보여 주는 두 가상 기록",
                "Table 1 · Two fictional recordings to show the weighting",
            ),
            [t("기록", "Record"), "V · mL", "Q · mL/s", "T · s"],
            [
                ("1", "200", "5", "40"),
                ("2", "200", "20", "10"),
                (t("평균", "Mean"), "200", "12.5", "25"),
            ],
        )
    )
    text(
        "두 시간의 평균은 25초다. 평균 부피를 평균 요속으로 나누면 16초가 된다. 두 번째 기록의 속도가 네 배여서 두 번째의 짧은 시간에 네 배의 가중치가 붙는다.",
        "The ordinary mean is 25 s. Dividing 200 by 12.5 gives 16 s. The shorter recording carries four times the weight of the longer one because its rate is four times higher.",
    )
    heading("Thakur 등의 표에서 사용한 값", "Inputs from Thakur et al.")
    text(
        "15~40세 남성 1,000명을 대상으로 한 연구의 표 1과 본문 294쪽을 썼다. 부피는 420.93 ± 97.89 mL(150~1,182), 평균 요속은 9.45 ± 2.55 mL/s(3~18)다. 두 변수의 피어슨 상관계수는 0.18이다. ± 뒤 숫자는 표준편차다.",
        "Table 1 and the Results on p. 294 report 1,000 males aged 15–40. Volume was 420.93 ± 97.89 mL (150–1,182) and average rate was 9.45 ± 2.55 mL/s (3–18). The Pearson correlation was 0.18. Values after ± are SDs.",
    )
    heading("차이의 부호를 손으로 확인하기", "A check by hand")
    text(
        "E는 1,000개 값의 산술평균이다. m = E[Q]로 놓고 1/Q를 전개하면 다음 등식이 성립한다.",
        "Let E denote an arithmetic average over all recordings and m = E[Q]. An exact expansion about m gives",
    )
    add(
        '<p class="formula">E[V/Q] − E[V]/m = { E[(V/Q)(Q − m)²] − Cov(V,Q) } / m².</p>'
    )
    text(
        "우변의 V/Q 대신 가능한 최솟값 150/18을 쓰면 하한을 얻는다. 표본 표준편차를 썼다면 분산과 공분산에 999/1,000을 곱해 전체 기록 기준으로 바꾼다. 이렇게만 해도 차이가 0.103초보다 크다.",
        "Replacing V/Q on the right by its lower bound 150/18 gives a lower bound on the difference. Convert sample variance and covariance to averages by multiplying by 999/1,000. This alone puts the gap above 0.103 s.",
    )
    text(
        f"사후 분석에서는 원자료의 짝이 모두 같다고 가정했다. 표의 각 숫자에 마지막 자리의 절반까지 오차를 허용하면 더 강한 방법으로 구한 평균의 한계는 {outward(wide['quadratic'])}초다. 기기 측정 오차는 알 수 없다.",
        f"Post hoc analysis assumes the same paired records throughout. Allow half a last printed unit on every summary, including integer endpoints. The stronger method on the next page then gives an outer range of {outward(wide['quadratic'])} s. Device errors remain unknown.",
        cls="small",
    )
    end(2)

    section(
        "proof",
        ("가능한 평균 시간", "Bounds"),
        ("다른 두 기록표가 같은 통계를 만족한다", "Two samples fit the same summaries"),
    )
    text(
        "아래 각 열은 다섯 종류의 값 쌍을 왼쪽에 적힌 횟수만큼 반복한 가상 자료다. 각 쌍은 배출량(mL)과 평균 요속(mL/s)이다. 두 열 모두 네 극값을 포함한다. 나이와 최대 요속에는 조건을 걸지 않았다. 사람의 관측값을 복원한 자료가 아니다.",
        "Each example repeats five volume–rate pairs with the counts shown. Pairs are in mL and mL/s. Each example includes all four endpoints. Neither age nor peak flow is constrained. These constructed values do not reconstruct any participant.",
    )

    def cell(g):
        count, v, q = g
        return f"{count} × {n(float(v))} / {n(float(q), 3)}"

    groups = [flow_time.GROUPS[sign][1] for sign in (1, -1)]
    pairs = [
        (str(j + 1), cell(a), cell(b))
        for j, (a, b) in enumerate(zip(*groups, strict=True))
    ]
    pairs.append((t("평균", "Mean"), f"{n(short, 4)} s", f"{n(long, 4)} s"))
    add(
        table(
            t(
                "표 2 · 횟수 × 부피 / 평균 요속. 좌표는 짧게 반올림했다.",
                "Table 2 · Count × volume / rate. Coordinates rounded for display.",
            ),
            [t("유형", "Pair"), t("예시 A", "Example A"), t("예시 B", "Example B")],
            pairs,
        )
    )
    heading("범위 안의 모든 조합을 검사했다", "Checking the continuum")
    text(
        "V와 Q를 논문의 평균과 표준편차로 표준화한 값을 X와 Y라 하자. 두 식 P를 골라 한쪽은 모든 V/Q 아래에, 다른 쪽은 위에 오도록 했다. 여섯 항의 평균은 전부 공개 통계에서 구할 수 있다.",
        "Standardize V and Q using the printed means and SDs to obtain X and Y. Choose two functions P, one below every possible V/Q and one above. The published moments determine the average of each term.",
    )
    add('<p class="formula">P = a + bX + cY + dX² + eXY + fY²</p>')
    text(
        "양수 Q를 곱한 뒤 차이의 부호를 고르면 X에 대해 볼록한 이차식이 된다. 꼭짓점 또는 양 끝의 조건을 Q의 다항식으로 바꾸고, 구간을 나눠 베른슈타인 계수의 부호를 유리수 연산으로 검증했다. 최솟값과 최댓값이 적어도 한 번씩 나오는 조건도 반영했다.",
        "Multiply by positive Q and orient the difference to give a convex quadratic in X. Vertex and endpoint checks reduce to polynomials in Q. We certified Bernstein coefficient signs on subintervals with rational arithmetic and charged the minimum discrepancy at required extrema.",
    )
    text(
        "표 2의 정밀한 좌표 근처에 정확한 해가 존재하는지도 확인했다. 집단별 횟수와 극값을 고정한 뒤 표준화한 좌표 다섯 개를 10⁻⁹ 이내로 움직이면 된다. 아래와 위 한계까지 남는 간격은 각각 0.0062초와 0.0013초보다 작다.",
        "A contraction test proves that correcting five standardized coordinates by at most 10⁻⁹ from the high-precision seeds matches the moments exactly, keeping counts and extrema. The gaps to the lower and upper bounds are under 0.0062 s and 0.0013 s, respectively.",
    )
    add(
        '<p class="small">'
        + ref(
            "FLOW_TIME.md", t("계산 증명과 정밀 좌표", "Proof and high-precision seeds")
        )
        + " · "
        + ref("flow_time.py", t("유리수 검증기", "Exact verifier"))
        + "</p>"
    )
    end(3)

    section(
        "transfer",
        ("집단 간 예측", "Transfer"),
        ("다른 집단에서 오차가 가장 작았던 방법", "Which rule travelled best?"),
    )
    text(
        "Javid 등은 남성 500명(관측 연령 19~72세)을 조사했다. 이 연구에서 얻은 네 식을 고정하고 Thakur 등의 요약 통계에서 오차를 계산했다. 각 집단의 부피 분포와 검사 조건이 달랐다. 평균 부피는 226.88 mL에서 420.93 mL로 커졌지만 평균 요속은 11.47에서 9.45 mL/s로 낮아졌다.",
        "Javid et al. studied 500 men aged 19–72. We fixed four rules from that study and scored them on summaries from Thakur et al. Filling instructions and volume distributions differed. Mean volume rose from 226.88 to 420.93 mL while mean flow fell from 11.47 to 9.45 mL/s.",
    )
    transfer = []
    for k, caption in (("avg", avg), ("max", peak)):
        for name, label in names.items():
            r = flow["scores"][k][name]
            value = r["transfer"]["rmse"]
            transfer.append(
                (
                    caption + " · " + label,
                    n(r["development"]["rmse"]),
                    n(r["transfer"]["bias"], signed=True),
                    outward(value) if isinstance(value, list) else n(value),
                )
            )
    add(
        table(
            t(
                "표 3 · 집단별 평균 제곱 오차의 제곱근(RMSE)와 예측 편향 · mL/s",
                "Table 3 · Root mean squared error (RMSE) and prediction bias · mL/s",
            ),
            [
                t("목표와 식", "Target and rule"),
                "J · RMSE",
                t("T · 편향", "T · Bias"),
                "T · RMSE",
            ],
            transfer,
        )
    )
    text(
        "J는 Javid, T는 Thakur다. 편향은 예측값에서 관측값을 뺀 평균이다. A는 나이, V는 부피다. 재적합은 J의 표에서 최소제곱계수를 복원했다.",
        "J denotes Javid and T denotes Thakur. Bias is mean prediction minus observation. Refits reconstruct least squares from J’s tables. A is age, V is volume.",
        cls="small",
    )
    switch("metric", [("average", avg), ("peak", peak)])
    for k, name in (("avg", "average"), ("max", "peak")):
        panels(name)
        for rule, label in names.items():
            add(
                bound(
                    label,
                    flow["scores"][k][rule]["transfer_rounding"]["rmse"],
                    (2, 10),
                    "good" if rule == "constant" else "bad",
                )
            )
        add(axis(2, 2))
        add("</div>")
    text(
        "그림 2 · 반올림까지 허용한 T의 RMSE 범위(mL/s). 두 요속 모두 집단 평균의 상한이 나머지 세 식의 하한보다 작다. 인쇄본에는 평균 요속만 그렸다.",
        "Figure 2 · T RMSE allowing for rounding (mL/s). The constant’s upper bound is below the three other lower bounds for each outcome. Print shows average flow.",
        "figcaption",
    )
    add("</figure>")
    end(4)

    section(
        "equations",
        ("식과 요약값", "Equations"),
        ("원문 식은 표의 평균을 지날까?", "Do the equations pass through the means?"),
    )
    text(
        "같은 표본과 원래 단위에서 절편을 넣은 비가중 선형 최소제곱식은 입력 평균에서 결과 평균을 지나야 한다. 두 논문 본문 식에 각 연구의 평균을 대입해 결과 평균을 뺐다. 모든 계수와 평균에 마지막 자리의 절반을 허용했다.",
        "Unweighted linear least squares with an intercept, in raw units on the same cases, must pass through the means. For each study we substituted its means into its text equations and subtracted its outcome means. We allowed half a last printed unit on each coefficient and mean.",
    )
    eq = []
    for study, key, label in (
        ("javid", "max", "18.895 + .032 V"),
        ("javid", "avg", "9.821 + .012 V"),
        ("thakur", "max", "22.5 + .103 V − .0928 A"),
        ("thakur", "avg", "10.2 + .00536 V − .0053 A"),
    ):
        obs = flow[study][key]
        eq.append(
            (
                study.title() + " · " + (avg if key == "avg" else peak),
                label,
                n(obs["bias_print"], signed=True),
                outward(obs["bias_rounding"]),
            )
        )
    add(
        table(
            t(
                "표 4 · 입력 평균에서의 차이 · mL/s",
                "Table 4 · Mean discrepancy in mL/s",
            ),
            [
                t("연구와 목표", "Study and target"),
                t("본문 식", "Equation"),
                t("차이", "Gap"),
                t("반올림 허용", "With rounding"),
            ],
            eq,
        )
    )
    heading("나이를 포함하면 달라지는 부분", "What changes when age enters?")
    text(
        "네 구간 모두 0을 벗어난다. 그러나 Javid의 표 2와 3에서 평균·표준편차·상관을 반올림 범위 안에서 함께 움직이면 나이와 부피를 넣은 두 식의 절편과 부피 계수가 모두 본문 숫자에 맞는 예가 있다. 표준적인 양측 검정에서는 부피의 p값이 최대 요속은 0.000297~0.000334, 평균 요속은 0.000257~0.000289로 본문의 p &lt; 0.0001과 맞지 않았다.",
        "All four intervals exclude zero. However, a joint completion within rounding of Javid Tables 2 and 3 matches both reported intercepts and both volume coefficients when age is included. Conventional two-sided volume tests give p of .000297–.000334 for peak flow and .000257–.000289 for average flow, inconsistent with the stated p &lt; .0001.",
    )
    text(
        "초록과 표 2의 평균 및 표준편차가 다르다. 토의의 최대 요속도 다르다. 사후에 표 3 상관을 유지하고 초록 수치로 바꾸자 두 부피 계수 모두 일치하지 않았다. 이 글 표 3에서 오차가 가장 작았던 방법은 그대로 1위였다. 분석 대상이나 검정이 달랐는지는 확인할 수 없다.",
        "The abstract and Table 2 differ on means and SDs. The Discussion also differs on peak flow. Substituting abstract moments while keeping Table 3 correlations fixed, post hoc, lost both volume coefficient matches. The best transfer rule remained the same. Other subsets or tests are possible.",
    )
    heading(
        "개인별 자료 없이 오차를 구한 방법", "Computing squared error from summaries"
    )
    add(
        '<p class="formula">RMSE² = D² + (N − 1)/N × (S<sub>yy</sub> + bᵀS<sub>xx</sub>b − 2bᵀS<sub>xy</sub>)</p>'
    )
    text(
        "D는 편향, b는 고정한 기울기, S는 표본 공분산이다. Thakur 연구에서 A와 V의 상관은 찾지 못했다. 각 결과와 A, V의 상관행렬이 허용하는 구간의 교집합 양 끝에서 오차를 계산했다. 이 항은 제곱 오차에 선형으로 들어간다.",
        "D is bias, b the fixed slopes and S sample covariance. We could not locate Thakur’s A,V correlation. Squared error is affine in that correlation. We used both ends of the intersection allowed by each three-variable correlation matrix.",
        cls="small",
    )
    end(5)

    section(
        "sources",
        ("해석과 재현", "Interpretation"),
        ("집의 시계에 적용할 수 있는 것", "Setting the simulation clock"),
    )
    text(
        "모의 검체가 164 mL라면 11.47 mL/s를 가정할 때 실제로 흐르는 시간은 약 14.30초다. 3초 멈추면 경과 시간은 17.30초가 된다. 이 가정에서 속도를 바꿔도 이미 계산한 검체의 양과 포도당 질량은 달라지지 않는다.",
        "For a simulated 164 mL sample, an assumed 11.47 mL/s gives about 14.30 s of active flow. A three-second interruption makes 17.30 s elapsed. Changing this assumed rate preserves the simulated sample volume and glucose mass.",
        cls="lead",
    )
    text(
        '기본 속도는 Javid의 표 2에서 가져온 설명용 값이다. <a href="../#world/home">가상 집</a>에서 화장실을 다녀온 뒤 <b>최근 배뇨 과정</b>을 입력하면 평균 요속과 멈춘 시간을 조절할 수 있다. 집은 한 번에 1분을 기록한다. 별도 재생 화면에서는 1분보다 긴 곡선도 볼 수 있다.',
        'The initial rate is illustrative, from Javid Table 2. After a toilet visit in the <a href="../#world/home">apartment</a>, type <b>urine flow</b> to adjust rate and pause. Each visit books one minute. The separate replay can exceed a minute.',
        cls="summary",
    )
    text(
        "평균 요속을 8.2 mL/s로 낮춰 보자. 흐르는 시간은 20초가 된다. 3초를 멈춰도 방광에서 빠져나간 양은 여전히 164 mL다. 하나의 검체 안에서 농도는 균일하다고 가정한다.",
        "Lower the rate to 8.2 mL/s. The flow now lasts 20 s. Adding the same 3 s pause still transfers 164 mL from the bladder. The simulation assumes uniform concentration in one sample.",
    )
    heading("이 분석의 한계", "Limits")
    text(
        "연구 두 편의 요약값을 미리 본 뒤 계산했다. 표본 추출 오차, 한 사람의 반복 측정, 개인의 생리적 차이와 요당을 평가할 수 없다. 본문의 식을 옮겼을 때 생기는 문제를 살펴봤다. 백분위 그림이나 임상적 유용성, 저자의 의도는 판단할 수 없다. 같은 조건으로 모은 독립적인 원시 곡선과 원저자의 설명이 필요하다.",
        "We saw both sets of aggregate results before analysis. They cannot resolve sampling error, repeated measurements, personal physiology or glucose. We examined transport of text equations. We cannot assess plotted centiles, clinical utility or author intent. Replication needs independent traces under matched conditions and clarification from the original investigators.",
    )
    heading("자료와 방법", "Data and methods")
    add('<ol class="cites">')
    for link, title, detail in [
        (
            "https://doi.org/10.4103/0970-1591.191253",
            "Thakur et al. · Indian Journal of Urology, 2016",
            t("294쪽 표 1, 결과와 상자 1", "p. 294, Table 1, Results and Box 1"),
        ),
        (
            "https://doi.org/10.7759/cureus.48283",
            "Javid et al. · Cureus, 2023",
            t(
                "초록, 표 2~3, 회귀식과 토의",
                "Abstract, Tables 2–3, equations and Discussion",
            ),
        ),
        (
            "https://www.ics.org/glossary/investigation/averageurineflowrateaufrmlsqave",
            "International Continence Society · Glossary",
            t(
                "평균 요속, 흐름 시간, 배뇨 시간. 항목 1428, 1500, 1715",
                "Average flow, flow time and voiding time. Terms 1428, 1500, 1715",
            ),
        ),
        (
            "https://doi.org/10.1137/S1052623401399903",
            "Bertsimas &amp; Popescu · SIAM Journal on Optimization, 2005",
            t("모멘트 조건을 이용한 부등식", "Moment inequalities and optimization"),
        ),
    ]:
        add(f'<li><a href="{link}">{title}</a>. {detail}.</li>')
    add("</ol>")
    text(
        f"요속 분석 계획 {commit('8014206f54ba03def3df022ac757fcbf5a22fd55')}과 결과 {commit('d92e08992bd7c860c32a1d574cb9e322d04582d9')}, 사후 시간 분석 계획 {commit('09317f32edddb1446100e3a55786941a0e8115c3')}과 검증 {commit(REF)}. "
        + ref("FLOW.md", "두 연구 대조")
        + " · "
        + ref("FLOW_TIME.md", "시간 한계와 재현 절차")
        + ". 등록 연구가 아니다.",
        f"Rate plan {commit('8014206f54ba03def3df022ac757fcbf5a22fd55')} and scoring {commit('d92e08992bd7c860c32a1d574cb9e322d04582d9')}. Post hoc timing plan {commit('09317f32edddb1446100e3a55786941a0e8115c3')} and verification {commit(REF)}. "
        + ref("FLOW.md", "Rate audit")
        + " · "
        + ref("FLOW_TIME.md", "Time bounds and reproduction")
        + ". No preregistration.",
        cls="small",
    )
    end(6)
    rows.append("</article>")
    return "\n".join(rows)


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
        raise SystemExit("Regenerate the flow draft with --write")
