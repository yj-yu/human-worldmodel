"""Render the aggregate-only second collection report in Korean and English."""

from __future__ import annotations

import argparse
from html import escape
import json
from pathlib import Path

from .motor_paper import BLUE, CSS, INK, MUTED, REPO, ROOT, RUST, TEAL, figure, line, rect, svg, text
from .study_layout import head, num, table

HERE = Path(__file__).parent
TITLE = "두 번째 소변 검체의 양을 얼마나 잘 맞힐까 · Estimating a second urine collection"
PAGE = ROOT / "docs/research/collection.html"
PLAN = "9e06deb306ef18b97095ffe9f60c2b6f1ace9bf7"
SCORES = "baa445fb5566ad025381045ee59447c2912ac165"
JETS = "14452ed68b281fdedd6ab8a8f302e0949030bbf4"
FITS = "5ad6246af10fc29da8bb09d1d61712789113aa7b"
NCHS = "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/"
MANUAL = (
    "https://wwwn.cdc.gov/nchs/data/nhanes/public/2015/manuals/2016_MEC_Laboratory_Procedures_Manual.pdf"
)
YEARS = ["2009–10", "2011–12", "2013–14", "2015–16", "2017–20"]
ORDER = ["wait", "volume", "history", "baseline", "median", "carry", "bounded"]


def link(url, label):
    return f'<a href="{escape(url, quote=True)}">{escape(label)}</a>'


def report(name):
    return json.loads((HERE / ("second_collection_" + name + ".json")).read_text())


def comparison(t, r):
    def x(d):
        return 48 + 206 * (d + 2.3)

    body = ""
    for delta in [-2, -1, 0]:
        body += line(
            x(delta), 125 if delta == -1 else 32, x(delta), 132, RUST if delta == -2 else MUTED, 1.5
        )
        body += text(x(delta), 155, num(delta, 0), RUST if delta == -2 else MUTED, 15)
    body += text(x(-2), 20, t("목표", "Target"), RUST, 15, "middle", 640)
    body += text(x(0), 20, t("같은 오차", "Equal error"), MUTED, 15)
    low, high = r["stability"]
    d = r["delta"]
    for v in (low, high):
        body += line(x(v), 77, x(v), 97, TEAL, 3)
        body += text(x(v), 122, num(v, 3), TEAL, 14)
    body += line(x(low), 87, x(high), 87, TEAL, 4)
    body += f'<circle cx="{x(d)}" cy="87" r="8" fill="{INK}"/>'
    body += text(x(d), 65, num(d, 3), INK, 19, "middle", 670)
    body += text(602, 155, "mL", MUTED, 14)
    body += text(129, 59, t("오차 감소", "Lower error"), TEAL, 14, "start")
    body += line(28, 70, 223, 70, TEAL)
    body += line(28, 70, 36, 65, TEAL) + line(28, 70, 36, 75, TEAL)
    body += text(
        326,
        188,
        t("첫 간격을 더한 뒤 평균 절대오차의 변화", "Change in MAE after adding the first interval"),
        MUTED,
        16,
    )
    return svg(t("목표와 실제 오차 변화", "Target and paired error change"), 644, 200, body)


def timing(t):
    body = ""
    for i, (x, label) in enumerate(
        zip(
            [65, 315, 553],
            [t("직전 배뇨", "Prior void"), t("첫 검체 V", "First cup V"), t("둘째 검체 Y", "Next cup Y")],
        )
    ):
        if i < 2:
            body += line(x, 61, [315, 553][i], 61, BLUE if i == 0 else TEAL, 3)
        body += f'<circle cx="{x}" cy="61" r="6" fill="{INK}"/>'
        body += text(x, 32, label, INK, 15, "middle", 640)
        if i < 2:
            title = [t("기억에 의존한 T", "Recalled T"), t("센터에서 측정한 W", "Observed W")][i]
            body += text([185, 435][i], 93, title, BLUE if i == 0 else TEAL, 15)
    return svg(t("두 번의 시간 간격", "The two intervals"), 620, 108, body)


def scatter(t, d, q, names):
    body = ""

    def x(mae):
        return 76 + 22 * (mae - 60)

    def y(rmse):
        return 222 - 6.2 * (rmse - 80)

    for v in (60, 65, 70, 75, 80):
        body += line(x(v), 29, x(v), 222)
        body += text(x(v), 242, v, MUTED, 13)
    for v in (80, 90, 100, 110):
        body += line(76, y(v), 549, y(v))
        body += text(61, y(v) + 4, v, MUTED, 13, "end")
    body += text(74, 16, "RMSE (mL)", MUTED, 14, "start")
    body += text(310, 272, "MAE (mL)", MUTED, 14)
    for k, source, dx, dy, ink in [
        ("history", d, 8, -10, TEAL),
        ("baseline", d, 8, -9, BLUE),
        ("carry", d, -10, 6, RUST),
        ("history", q, 7, 22, INK),
    ]:
        r = source[k]
        a, b = x(r["mae"]), y(r["rmse"])
        body += f'<circle cx="{a}" cy="{b}" r="5.6" stroke="white" fill="{ink}"/>'
        name = names[k] if source is d else t("탐색적 중앙값", "Exploratory median")
        body += text(a + dx, b + dy, name, ink, 14, "start" if dx > 0 else "end", 610)
    return svg(t("두 오차의 비교", "Comparing losses"), 604, 280, body)


def wins(t, r):
    a = r["wins"]
    b = r["n"] - a - r["ties"]
    center = 20 + 580 * a / r["n"]
    body = rect(20, 13, center - 22, 21, TEAL, 3) + rect(center + 2, 13, 598 - center, 21, BLUE, 3)
    body += text(20, 57, t("오차 감소", "Improved") + " · " + num(a, 0), TEAL, 16, "start", 620)
    body += text(600, 57, t("오차 증가", "Larger error") + " · " + num(b, 0), BLUE, 16, "end", 620)
    return svg(
        t("절대오차가 줄어든 사람과 늘어난 사람", "Count of smaller and larger errors"), 620, 68, body
    )


def pulses(t):
    body = ""
    for i, (k, ink) in enumerate([(t("좌", "Left"), TEAL), (t("우", "Right"), BLUE)]):
        y = 55 + 60 * i
        body += line(85, y, 581, y) + text(72, y - 3, k, ink, 16, "end", 625)
        for s in [0, 50] if not i else [25]:
            center = 105 + 9 * s
            left = center - 11.25
            body += f'<path d="M{left} {y} Q{center} {y - 72} {center + 11.25} {y}Z" fill="{ink}" />'
            body += text(center, y - 41, str(s) + " s", ink, 14)
    return svg(t("각각 50초마다 반복되는 두 분출", "Two 50-second cycles"), 620, 128, body)


def edition(lang, main, post):
    r = main["test"]
    check = main["calibration"]
    q = post["test"]
    scores = r["scores"]

    def t(a, b):
        return a if lang == "ko" else b

    def p(a, b, style=""):
        return f'<p class="{style}">' + t(a, b) + "</p>"

    def h(a, b):
        return "<h2>" + t(a, b) + "</h2>"

    def title(a, b):
        return "<h1>" + t(a, b) + "</h1>"

    def actions(*links):
        return '<div class="actions">' + "".join(links) + "</div>"

    def code(commit, name, a, b):
        return link(REPO + commit + "/tools/evidence/" + name, t(a, b))

    def panel(a, b, img):
        return figure(t(a, b), [img])

    pages = []

    def page(mark, ko, en, *body):
        n = len(pages) + 1
        anchor = t(mark, "en-" + mark)
        pages.append(
            f'<section id="{anchor}"><div class="folio"><span>HWM / 45 · NHANES</span><span>'
            + t(ko, en)
            + "</span></div>"
            + "\n".join(body)
            + "<footer><span>"
            + t("연구 초안 · 동료평가 전", "Draft · Before peer review")
            + f"</span><span>{n:02} / 08</span></footer></section>"
        )

    names = dict(
        zip(
            ORDER,
            [
                t("둘째 간격", "Wait"),
                t("간격과 첫 양", "Wait + volume"),
                t("두 간격과 첫 양", "Full history"),
                "0.8 mL/min",
                t("중앙 유량", "Median rate"),
                t("첫 유량 유지", "First rate"),
                t("첫 유량 제한", "Bounded first"),
            ],
        )
    )
    page(
        "finding",
        "핵심 결과",
        "Main result",
        title(
            "첫 검체 기록이 두 번째 소변량 예측에 얼마나 도움이 될까?",
            "How much does the first interval help estimate a second urine collection?",
        ),
        p(
            "두 번째 채취까지 걸린 시간과 첫 검체량을 아는 상황에서, 첫 채취 전 배뇨 시각을 물어보면 오차가 줄어들까? 미국 NHANES 참가자 중 두 번 채취한 성인의 기록으로 비교했다.",
            "Given the time between collections and the first volume, does knowing when the previous void occurred improve an estimate of the second volume? We studied adults with two timed collections at US NHANES examinations.",
            "lead",
        ),
        p(
            f"이후 조사에서 확보한 {r['n']:,}쌍에서 평균 절대오차는 {num(scores['volume']['mae'], 3)} mL에서 {num(scores['history']['mae'], 3)} mL로 줄었다. 감소 폭은 미리 정한 2 mL에 미치지 못했다.",
            f"In {r['n']:,} pairs from a later release, mean absolute error fell from {num(scores['volume']['mae'], 3)} to {num(scores['history']['mae'], 3)} mL. The reduction fell short of the prespecified 2 mL target.",
        ),
        panel(
            "그림 1. 검은 점은 두 방법의 차이, 가로선은 조사구를 다시 뽑아 얻은 가운데 95% 범위다. 첫 간격을 더한 모델의 오차에서 기준 모델의 오차를 뺐다.",
            "Figure 1. The dot marks the paired change. The bar spans the middle 95% of cluster resamples. Differences subtract the reference error from the error with the extra feature.",
            comparison(t, r),
        ),
        h("첫 유량을 그대로 쓰면 오차가 커졌다", "The first rate transferred poorly"),
        p(
            f"첫 검체량을 첫 간격으로 나눠 다음 구간에 그대로 적용하면 오차는 {num(scores['carry']['mae'])} mL였다. 같은 간격에 0.8 mL/분을 쓰면 {num(scores['baseline']['mae'])} mL였다. 첫 검체가 부족했을 때 다시 채취하는 절차가 이 차이에 영향을 줄 수 있다.",
            f"Multiplying the first rate by the second interval gave {num(scores['carry']['mae'])} mL MAE. Using 0.8 mL/min instead gave {num(scores['baseline']['mae'])} mL. Retesting after a small first specimen could contribute to this difference.",
        ),
        p(
            "목표는 두 번째 컵에 모인 양이다. 개인의 콩팥 기능, 다음 배뇨 시각, 요당 농도를 예측할 수 있는 자료는 아니다.",
            "The target is the amount in the second cup. These records do not establish kidney function, time to the next void or glucose concentration for an individual.",
            "note",
        ),
        actions(
            link("../#world/jets/study", t("검체 연구 열기", "Open the study")),
            link("../#world/jets", t("요관과 방광", "Open the anatomy")),
        ),
    )
    periods = []
    for i, k in enumerate("FGHIP"):
        c = main["cohorts"][k]
        role = t("훈련", "Fit") if i < 3 else t("보정", "Calibrate") if i == 3 else t("평가", "Test")
        periods.append(
            [
                YEARS[i],
                role,
                num(c["adults"], 0),
                num(c["pairs"], 0),
                num(c["pairs"] * 100 / c["adults"], 1) + "%",
            ]
        )
    page(
        "sample",
        "자료 선별",
        "Selection",
        title("검체를 두 번 낸 사람은 누구인가?", "Who gave a second specimen?"),
        p(
            "처음 채취한 양이 부족하면 검사센터에서 추가 채취를 요청할 수 있다. 여러 번 채취한 사람은 전체 검진 참여자 중 일부다. 이 선택 과정은 어떤 예측 방법이 유리한지에 영향을 준다.",
            "When a first specimen is insufficient, the examination centre may ask for another. Participants with repeat collections represent a selected subset. The selection can favour particular prediction rules.",
            "lead",
        ),
        panel(
            "그림 2. 첫 간격 T는 검진 전 마지막으로 소변을 본 시각을 기억해 답한 값에 의존한다. 둘째 간격 W는 두 번째 시도 때 알 수 있다.",
            "Figure 2. The first interval T depends on recalled void time. The second interval W is available at the second attempt.",
            timing(t),
        ),
        table(
            [
                t("조사", "Cycle"),
                t("역할", "Use"),
                t("성인", "Adults"),
                t("포함", "Pairs"),
                t("비율", "Share"),
            ],
            periods,
            t("표 1. 다섯 조사 기간에 포함된 쌍", "Table 1. Eligibility across five NHANES periods"),
        ),
        p(
            "성인은 만 18세 이상이며 검진 가중치가 양수인 사람이다. 마지막 조사는 2017년부터 2020년 3월까지다. 중복되는 2017–18년 자료를 다시 넣지 않았다.",
            "Adults were at least 18 with a positive exam weight. The last release spans 2017 through March 2020. It includes 2017–18, so that cycle did not enter separately.",
            "caption",
        ),
        h("한 사람당 첫 두 번만 사용했다", "One pair per person"),
        p(
            "조사별로 참여자 번호의 중복을 확인한 뒤 DEMO와 UCFLOW를 연결했다. 첫 검체량과 두 간격이 모두 양수여야 한다. 두 번째 양은 0도 포함하되 결측과 구분했다. 마지막 조사에서 8,965명 중 1,321명은 첫 시도 자료로 제외됐고 6,510명은 다음 조건에서 빠졌다.",
            "We checked identifiers for uniqueness and linked DEMO and UCFLOW within cycle. We required a positive first volume and two positive intervals. A recorded second zero counted as zero. Missing amounts did not count. Of 8,965 in the last release, 1,321 failed the first screen and 6,510 the next.",
        ),
        p(
            "합쳐진 검체의 분석 농도, 반올림한 유량, 세 번째 시도는 쓰지 않았다. 첫 양이 0인 별도 집단은 매 기간 20명 미만이라 결과를 싣지 않았다.",
            "We omitted pooled analyte concentrations, rounded flow rates and third attempts. Each separate zero-first group was too small to report under our 20-person rule.",
            "caption",
        ),
    )
    page(
        "protocol",
        "분석 계획",
        "Protocol",
        title("첫 채취 전 간격만 더해 비교했다", "Isolating the first interval"),
        p(
            "처음 모은 양 V와 두 번째 검체량 Y의 단위는 mL다. T와 W는 분 단위다. 모든 예측식은 W를 알고 있어야 쓸 수 있다. 두 번째 채취까지 얼마나 기다릴지는 이 연구의 예측 대상이 아니다.",
            "Let V and Y be the first and second volumes in mL. T and W are the two durations in minutes. Every rule requires W. We do not forecast how long a participant will wait.",
            "lead",
        ),
        table(
            [t("방식", "Model"), t("상수항 외에 추가하는 변수", "Columns added after the intercept")],
            [
                [names["wait"], "W / 60, ln(W / 60)"],
                [names["volume"], "+ ln(1 + V), V / 100"],
                [names["history"], "+ ln(T / 60)"],
            ],
            t("표 2. 위에서 아래로 변수를 추가한다", "Table 2. Each row extends the preceding model"),
        ),
        p(
            "앞 세 기간을 합친 3,125쌍으로 각 열을 평균 0, 표준편차 1로 바꿨다. 절편을 제외한 계수 제곱합에 0.01을 곱해 평균제곱오차에 더한 뒤 최소화했다. 음수 예측은 0으로 바꿨다.",
            "We standardized each column on 3,125 pooled training pairs, using population standard deviations. Ridge regression minimized mean squared error plus 0.01 times the squared slopes, leaving the intercept unpenalized. We floored predictions at zero.",
        ),
        h("참고 기준 네 가지", "Four benchmarks"),
        p(
            f"둘째 간격 W에 다음 네 유량을 각각 곱했다. 모형의 기본값 0.8, 훈련 자료에서 Y/W의 중앙값 {num(main['models']['median_rate'], 4)}, 첫 유량 V/T, 첫 유량을 0.2~3 mL/분으로 제한한 값이다.",
            f"We multiplied W by 0.8 mL/min, the training median of Y/W ({num(main['models']['median_rate'], 4)} mL/min), the first rate V/T and that rate bounded to 0.2–3 mL/min.",
        ),
        h("어떤 차이를 의미 있게 볼까?", "What counted as a useful gain?"),
        p(
            "주 비교량 Δ는 두 간격을 쓴 모델의 절대오차에서 첫 양과 둘째 간격만 쓴 모델의 절대오차를 뺀 뒤 모든 쌍에 같은 가중치를 주어 평균한 값이다.",
            "For each pair we subtracted the volume model’s absolute error from the full model’s absolute error. The primary Δ is the equally weighted mean of those differences.",
        ),
        p(
            "보정 기간에도 감소하고, 최종 기간에는 2 mL 이상 감소하며, 조사구 재표집 범위의 상한이 0보다 작아야 했다. 2 mL는 개발 목표다. 임상적 중요성을 뜻하지 않는다.",
            "The plan required a decrease in calibration, at least 2 mL improvement at test and a resampling upper endpoint below zero. The 2 mL engineering target has no established clinical meaning.",
            "note",
        ),
        p(
            "쌍별 자료를 추출하기 전 저장소에 계획을 기록했다. 그 전에 마지막 조사 자료의 전체 유량 요약치는 확인했다. 외부 사전등록은 하지 않았다.",
            "We committed an internal plan before extracting pairs. An earlier analysis had examined a marginal flow summary from the final release. There was no external registration.",
            "caption",
        ),
        actions(
            code(PLAN, "SECOND_COLLECTION_PROTOCOL.md", "고정한 계획", "Plan in git"),
            code(SCORES, "second_collection.py", "분석 코드", "Scoring code"),
        ),
    )
    page(
        "scores",
        "오차와 구간",
        "Errors and intervals",
        title("오차 기준에 따라 순위가 달랐다", "The ranking depended on the loss"),
        p(
            f"최종 평가에서 둘째 검체량의 중앙값은 {num(r['target_median'], 0)} mL, 평균은 {num(r['target_mean'])} mL였다. 두 간격을 쓴 회귀식은 제곱오차에서 유리했다. 절대오차로 보면 고정 유량 두 가지가 더 낮았다.",
            f"The second volume had a median of {num(r['target_median'], 0)} mL and a mean of {num(r['target_mean'])} mL at test. The full model had the lowest squared loss. Both fixed-rate rules had smaller absolute errors.",
            "lead",
        ),
        table(
            [t("방식", "Method"), "MAE", "RMSE", t("편향", "Bias"), t("중앙값", "MedAE")],
            [[names[k], *[num(scores[k][u]) for u in ("mae", "rmse", "bias", "median_ae")]] for k in ORDER],
            t("표 3. 최종 1,134쌍에서 비교한 오차 (mL)", "Table 3. Errors on 1,134 test pairs in mL"),
        ),
        p(
            "MAE와 중앙값은 각각 절대오차의 평균과 중앙값이다. RMSE는 제곱오차 평균의 제곱근이다. 편향은 예측값에서 관찰값을 뺀 평균이다.",
            "MAE and MedAE are mean and median absolute errors. RMSE is the square root of mean squared error. Bias averages predicted minus observed volume.",
            "caption",
        ),
        h("80% 구간은 넓었다", "The 80% intervals were wide"),
        p(
            "2015–16년 890개의 절대오차를 방법별로 정렬했다. 713번째 값을 반폭으로 사용해 예측값 양쪽에 더하고 빼고, 구간 하한을 최소 0으로 제한했다.",
            "We ranked the 890 absolute calibration errors for each rule. We added and subtracted the 713th error from the estimate, truncating the lower endpoint at zero.",
        ),
        table(
            [t("방식", "Method"), t("반폭", "Radius"), t("평균 폭", "Mean width"), t("포함률", "Coverage")],
            [
                [
                    names[k],
                    num(main["radii"][k]),
                    num(scores[k]["width"], 1),
                    num(scores[k]["coverage"] * 100, 1) + "%",
                ]
                for k in ORDER
            ],
            t("표 4. 보정 반폭과 평가 구간 (mL)", "Table 4. Calibration radius and test performance in mL"),
        ),
        p(
            "시기별 분포가 같다는 보장은 없다. 전체 포함률은 특정 사람이나 특정 간격에서의 확률을 뜻하지 않는다.",
            "Distributions may shift over time. Aggregate coverage gives no individual or duration-specific guarantee.",
            "caption",
        ),
    )
    checks = r["checks"]
    low, high = r["stability"]
    page(
        "stability",
        "민감도",
        "Stability",
        title("얼마나 자주, 얼마나 많이 나아졌나?", "How often and by how much?"),
        p(
            f"절대오차가 줄어든 사람은 {num(r['wins'], 0)}명({num(r['fraction_improved'] * 100, 1)}%)이었다. 동률은 없었다. 둘째 간격이 60분 미만인 소집단에서는 두 방식의 평균 차이가 0에 가까웠다.",
            f"Absolute error fell for {num(r['wins'], 0)} people ({num(r['fraction_improved'] * 100, 1)}%). There were no ties. In the smaller group waiting less than an hour the average difference was close to zero.",
            "lead",
        ),
        table(
            [t("비교 집단", "Comparison"), "n", "Δ MAE (mL)"],
            [
                [t("2015–16 보정", "2015–16 calibration"), num(check["n"], 0), num(check["delta"], 3)],
                [t("2017–20 평가", "2017–20 test"), num(r["n"], 0), num(r["delta"], 3)],
            ]
            + [
                [name, num(checks[k]["n"], 0), num(checks[k]["delta"], 3)]
                for k, name in [
                    ("both_15", t("두 간격 모두 15분 이상", "Both ≥ 15 min")),
                    ("below_60", "W < 60 min"),
                    ("60_to_119", "60 ≤ W < 120 min"),
                    ("120_plus", "W ≥ 120 min"),
                ]
            ],
            t("표 5. 첫 간격을 추가했을 때의 차이", "Table 5. Adding the first interval"),
        ),
        p(
            f"평가 자료의 둘째 검체량은 모두 양수였다. 검진 가중치를 적용한 차이는 {num(r['weighted_delta'], 3)} mL였다. 간격별 비교는 기술 통계로, 재검을 받은 사람 밖으로 해석을 넓힐 수 없다.",
            f"All second volumes in the test set were positive. The exam-weighted difference was {num(r['weighted_delta'], 3)} mL. These descriptive splits cannot establish effects outside the repeat-collection process.",
        ),
        panel(
            "그림 3. 같은 사람의 두 절대오차를 비교했다. 오른쪽은 첫 간격을 넣었을 때 더 큰 오차를 보인 참가자 수다.",
            "Figure 3. Within-person comparison. The right bar counts people whose error grew when the first interval entered the equation.",
            wins(t, r),
        ),
        h("조사구를 다시 뽑은 5,000회 비교", "Resampling the survey clusters"),
        p(
            f"모델을 고정하고 공개 조사자료의 가려진 조사구 {r['units']}개를 {r['strata']}개 층 안에서 다시 뽑았다. 성인 검진 참여자는 있지만 분석에 쓸 쌍이 없는 조사구도 추출 대상에 넣었다.",
            f"We held the equations fixed and resampled {r['units']} masked primary sampling units within {r['strata']} strata. The sampling frame included units containing eligible adults but no qualifying pair.",
        ),
        p(
            "조사구가 m개인 층마다 m−1개를 복원추출하고 각 합계와 인원수에 m/(m−1)을 곱했다. 한 개뿐이면 그대로 두었다. 전체 차이 합계를 전체 인원수로 나눴다.",
            "From a stratum with m units we sampled m−1 with replacement and scaled sums and counts by m/(m−1). A singleton stayed fixed. We divided total paired loss differences by the resampled count.",
        ),
        p(
            f"가운데 95% 범위는 {num(low, 3)}~{num(high, 3)} mL였다. 조사구 구성에 따른 변화만 반영한다. 학습의 불확실성과 검체를 반복 채취하게 된 이유는 포함하지 않는다.",
            f"The middle 95% ranged from {num(low, 3)} to {num(high, 3)} mL. It describes changes in cluster composition. It omits training uncertainty and the mechanisms selecting repeat attempts.",
            "note",
        ),
    )
    page(
        "exploration",
        "사후 탐색",
        "Exploratory",
        title("절대오차로 학습하면 무엇이 달라질까?", "What changed under absolute loss?"),
        p(
            "주 평가 결과를 확인한 뒤, 같은 입력 열과 훈련 대상을 두고 절대오차를 최소화하는 중앙값 회귀를 추가했다. 동시에 규제도 없앴으므로 손실 함수 하나의 효과를 분리할 수 없다.",
            "After inspecting the primary results, we minimized absolute error on the same training rows and predictors. We also removed regularization, so the contrast cannot isolate the choice of loss.",
            "lead",
        ),
        panel(
            "그림 4. 왼쪽일수록 평균 절대오차, 아래일수록 평균제곱근오차가 작다. 검은 점은 결과를 본 뒤 추가한 모델이다.",
            "Figure 4. Left means smaller MAE, down means smaller RMSE. Black marks the model added after inspecting results.",
            scatter(t, scores, q, names),
        ),
        table(
            [t("중앙값 회귀", "Median fit"), "MAE", "RMSE", t("편향", "Bias")],
            [[names[k], *[num(q[k][v]) for v in ("mae", "rmse", "bias")]] for k in ORDER[:3]],
            t(
                "표 6. 같은 평가 자료에서 탐색한 값 (mL)",
                "Table 6. Exploratory scores on the same test set in mL",
            ),
        ),
        p(
            f"두 간격과 첫 양을 쓴 중앙값 회귀의 평균 절대오차는 {num(q['history']['mae'])} mL였다. 그러나 평균적으로 {num(-q['history']['bias'])} mL 적게 추정했다. 전형적인 오차를 줄이면서 총량을 과소평가할 수 있다.",
            f"The full median fit attained {num(q['history']['mae'])} mL MAE but underestimated volume by {num(-q['history']['bias'])} mL on average. A smaller typical error can coexist with low aggregate totals.",
        ),
        p(
            "다음 연구에서는 목표가 개인별 절대오차인지 총량인지 먼저 정하고, 손실과 규제를 따로 바꿔 새 자료에서 검증해야 한다. 이번 결과로 기본 모형을 바꾸지 않았다.",
            "A future study should specify whether individual absolute error or aggregate volume matters, vary loss and regularization separately, and use fresh data. The simulator defaults remain unchanged.",
            "note",
        ),
    )
    page(
        "anatomy",
        "인체 모형",
        "Anatomy",
        title("컵 하나로는 두 요관을 구분할 수 없다", "One cup cannot resolve two ureters"),
        p(
            "검체량은 여러 과정의 합이다. 같은 양이 방광에 쌓였더라도 왼쪽과 오른쪽에서 언제 얼마나 들어왔는지는 다를 수 있다. 아래 장면은 이러한 한계를 보여주는 별도 모의실험이다.",
            "A specimen combines many processes. Two kidneys can yield the same stored volume despite different delivery times and contributions. The separate simulation illustrates this limitation.",
            "lead",
        ),
        h("한 시점에 남은 양", "Accounting at each instant"),
        p(
            "하루 모형에서 분마다 생성된 소변(mL)과 포도당(mg)을 같은 비율로 양쪽에 나눈다. 기다리는 양, 이동 중인 양, 방광에 섞인 양, 배출한 양을 따로 기록한다. 배뇨와 유입이 같은 순간이면 먼저 섞는다.",
            "The daily model splits the same fraction of urine volume and glucose mass to each side. It accounts separately for held, moving, mixed and withdrawn stocks. At a void instant, arrivals mix first.",
        ),
        p(
            "시작량 + 생성량 = 대기량 + 이동량 + 방광 잔량 + 누적 배출량",
            "Initial + formed = waiting + moving + bladder + withdrawn",
            "formula",
        ),
        panel(
            "그림 5. 기본 시계에서 왼쪽 정점은 0초와 50초, 오른쪽 정점은 25초다. 각 분출은 2.5초간 이어진다.",
            "Figure 5. The default clock places left peaks at 0 and 50 seconds and a right peak at 25 seconds. Each pulse lasts 2.5 seconds.",
            pulses(t),
        ),
        h("분출 관찰값을 어떻게 썼나?", "From Doppler observations to a display"),
        p(
            "Matsuda 등의 초록은 일상 조건에서 성인 남성의 왼쪽 분출 빈도를 분당 1.2회, 지속 시간을 2.5초로 보고했다. 양쪽을 50초마다 분출시키고 시작을 25초 어긋나게 한 것은 설계 선택이다. 실제 간격은 가변적이다.",
            "Matsuda and colleagues reported a left jet frequency of 1.2 per minute lasting 2.5 s in adult men under ordinary conditions. A 50 s interval on both sides and a 25 s offset are display choices. Observed intervals vary.",
        ),
        p(
            "BodyParts3D 표면에서 뽑은 요관 줄기와 별도로 방광 바닥의 두 구멍을 만들었다. 구멍과 방광목을 나타내는 점 사이는 25 mm다. 끝 연결부와 물줄기는 추정 형상이다. 20 cm/s는 출구 부근을 그릴 때만 쓴다.",
            "We extracted the trunks from BodyParts3D surfaces and constructed two openings, each 25 mm from a bladder-neck proxy. Terminal links and streams are illustrative. The local 20 cm/s speed affects only the drawn outlet jet.",
        ),
        p(
            "예시의 탄수화물 300 g은 비교 범위인 160 g을 넘는다. 위상 64쌍을 바꾸면 80분 시점의 농도 범위는 5.971~5.979 mg/dL다. 이는 알고리즘의 민감도이며 사람의 예측 구간이 아니다.",
            "The 300 g carbohydrate example exceeds the 160 g comparison range. Across 64 phase pairs, simulated concentrations at minute 80 span 5.971–5.979 mg/dL. This is algorithm sensitivity, with no personal prediction interval.",
            "note",
        ),
        actions(
            link("../#world/jets/grid", t("위상 비교", "Compare phases")),
            code(JETS, "JETS.md", "형상과 유량 가정", "Geometry and assumptions"),
            link("https://creativecommons.org/licenses/by/4.0/", "BodyParts3D 4.0 © DBCLS · CC BY 4.0"),
        ),
    )

    def files(k, i):
        year = 2009 + 2 * i
        folder = NCHS + str(year) + "/DataFiles/"

        def file(name):
            s = "P_" + name if k == "P" else name + "_" + k
            return link(folder + s + ".htm", s)

        return f"<li>{YEARS[i]} &nbsp; {file('DEMO')} &nbsp; · &nbsp; {file('UCFLOW')}</li>"

    def pub(ref, name):
        return link(f"https://pubmed.ncbi.nlm.nih.gov/{ref}/", name)

    page(
        "sources",
        "출처와 재현",
        "Reproduction",
        title("공개 파일에서 다시 계산하기", "Reproducing the estimates"),
        p(
            "NCHS의 공개 NHANES 자료만 사용했다. 요량과 간격은 UCFLOW의 URXVOL1, URXVOL2, URDTIME1, URDTIME2다. 같은 시기 DEMO에서 연령, 가중치와 조사 설계 변수를 가져왔다.",
            "We used public NHANES records from NCHS. Volumes and times are URXVOL1, URXVOL2, URDTIME1 and URDTIME2 in UCFLOW. Age, exam weight and survey design variables come from DEMO in the same period.",
        ),
        '<ol class="sources">' + "".join(files(k, i) for i, k in enumerate("FGHIP")) + "</ol>",
        actions(
            link(MANUAL, t("2016 검사실 절차서 4장", "2016 laboratory manual, chapter 4")),
            code(SCORES, "second_collection_data.py", "자료 구성과 파일 해시", "Assembly and file hashes"),
        ),
        h("확인한 문헌", "Anatomy references"),
        p(
            "모형의 시간과 형상에 참고한 논문 초록이다. 검체량 예측의 근거 자료는 위의 NHANES다.",
            "We reviewed these abstracts for timing and geometry. The specimen estimates use NHANES.",
            "caption",
        ),
        '<ol class="sources">'
        + "".join(
            f"<li>{pub(key, name)} · {t(ko, en)}</li>"
            for key, name, ko, en in [
                (8564739, "Matsuda et al. (1995)", "빈도와 지속 시간", "Jet frequency and duration"),
                (1566665, "Cox et al. (1992)", "수분 섭취 후 간격", "Intervals after hydration"),
                (23657614, "Hwang et al. (2013)", "방광목과 요관구의 거리", "Bladder neck and orifices"),
                (6484981, "Morita et al. (1984)", "벽 안의 기능적 길이", "Functional intramural length"),
                (9717544, "Catalano (1998)", "분출 방향", "Stream direction"),
            ]
        )
        + "</ol>",
        h("같은 계산의 세 가지 확인", "Three reproducibility checks"),
        p(
            "열 개 파일의 해시를 확인하고, 다섯 조사 기간에서 분석 결과를 재생성한다. 별도로 브라우저 계수로 계산한 예측 11,340개를 대조한다. 마지막으로 훈련 연도와 규제를 바꾼 36개 적합을 독립 계산과 비교한다.",
            "Check the hashes of ten files and recompute the five-period analysis. Compare 11,340 browser predictions with the reference calculations. Then check 36 fits across training years, model sizes and penalties.",
        ),
        p(
            "기기에서 재학습할 때는 훈련 시기별 7 × 7 행렬만 합친다. 2015–16년 행렬은 원출력의 제곱오차 계산에만 쓴다. 최종 평가 자료는 계수 변경에 사용할 수 없다.",
            "Local refitting adds 7 × 7 training matrices. The 2015–16 matrix supplies raw squared error only. The test release contributes no matrix to refitting.",
            "caption",
        ),
        actions(
            code(FITS, "SECOND_COLLECTION.md", "재현 명령", "Reproduction"),
            code(SCORES, "second_collection_results.json", "주 결과", "Results"),
            code(SCORES, "second_collection_median.json", "사후 탐색", "Exploratory fits"),
            code(FITS, "collection_browser.py", "브라우저 대조", "Browser check"),
            link("./", t("연구 목록", "Index")),
        ),
    )
    return f'<article lang="{lang}">' + "\n".join(pages) + "</article>"


LOCAL = """
section{scroll-margin-top:76px}
.plots{grid-template-columns:minmax(0,1fr)}
.plots svg{margin:auto}
.caption{font-size:.87rem;line-height:1.48;color:var(--muted)}
.sources li{margin:.14rem 0;line-height:1.36}
.sources a{font-weight:500}
ol.sources{padding-left:1.4rem;margin-bottom:0}
td,th{padding:.33rem .32rem}
h2{margin-top:1.12rem}
.actions{margin:.9rem 0 .3rem;gap:.36rem 1.1rem}
section:nth-child(2) tbody tr:nth-child(2) *{color:inherit;font-weight:400}
section:nth-child(4) tbody tr:nth-child(3) *{color:var(--green);font-weight:600}
.tabwrap{overflow-x:auto;max-width:100%;min-width:0}
@media screen and (max-width:720px){
 section{padding:22px 14px}
 section:is(:nth-child(2),:nth-child(3)) table{display:table;font-size:.79rem}
 .folio,footer{letter-spacing:0;font-size:.73rem}
}
@media print{
 :root{font-size:11.6pt;line-height:1.52}
 h1{font-size:23pt;margin:1rem 0 .72rem}
 h2{font-size:15.5pt;margin:1.2rem 0 .4rem}
 .lead{font-size:12.3pt;line-height:1.5}
 .plots{grid-template-columns:minmax(0,1fr)}
 .plots svg{max-height:65mm}
 .caption{font-size:.9rem}
 .sources li{margin:.19rem 0;line-height:1.39}
 section:last-child .sources{font-size:10.9pt}
 .tabwrap{flex-shrink:0;overflow:visible}
 section .actions{margin:.9rem 0}
 .formula,.note{margin:.96rem 0}
}
"""


def render():
    main = report("results")
    post = report("median")
    if main["promising"] or main["test"]["n"] != 1134:
        raise ValueError("Review the manuscript after any outcome change")
    articles = "\n".join(edition(lang, main, post) for lang in ("ko", "en"))
    articles = articles.replace("<table>", '<div class="tabwrap"><table>').replace(
        "</table>", "</table></div>"
    )
    return head(TITLE).replace("</style>", CSS + LOCAL + "</style>") + articles + "\n</body></html>\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    if parser.parse_args().write:
        PAGE.write_text(render())
    elif PAGE.read_text() != render():
        raise SystemExit("Refresh collection.html with --write")
