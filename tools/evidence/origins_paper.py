"""Render a self-contained Korean and English study of conditional entry times."""

from __future__ import annotations

import argparse
from html import escape
import json
from math import sqrt, fsum

from .motor_paper import BLUE, CSS, GRID, INK, MUTED, REPO, ROOT, RUST, TEAL, figure, line, rect, svg, text
from .study_layout import head, num, table
from .meal_resolution import REPORT

PAGE = ROOT / "docs/research/origins.html"
TITLE = "채취 전의 배뇨가 바꾼 포도당 유입 시각 · How a previous void changes which glucose is collected"
PLAN = "8d7feb4cbbae413ff1f2e28ff1ea2f23c0768187"
SCORES = "4feac523c964f947f4487b2173bd1fa3e5855425"
SECOND = "90971d3f0cf29b0c3f9fff9ed79fd7721165ada4"
RESULT = "db14a4e22fd11d8f36c1c62b7f15b625df7d5b7d"
DEMO = "d8d1fa3601ee5da021ea3e00e6ee53fbfaaa262c"


def anchor(href, label):
    return f'<a href="{escape(href, quote=True)}">{escape(label)}</a>'


def dot(x, y, r, color):
    return f'<circle cx="{x:g}" cy="{y:g}" r="{r:g}" style="fill:{color};stroke:none"/>'


def load():
    return json.loads(REPORT.read_text(encoding="utf-8"))


def timeline(t, r):
    a, b = r["before"], r["after"]

    def x(u):
        return 144 + 14.6 * (u - 48)

    mu = a["entry"]
    top = t("전체 유입 평균", "All input")
    body = rect(4, 4, 630, 245, "#f2f7f7", 8)
    body += text(20, 30, t("평균 혈중 유입 시간", "Mean systemic entry"), INK, 15, "start", 660)
    body += line(x(mu), 42, x(mu), 190, BLUE, 1.9)
    body += text(x(mu), 30, top + "   " + num(mu, 1), BLUE, 15, "middle", 600)
    for v in range(50, 81, 10):
        body += line(x(v), 187, x(v), 196, MUTED, 1)
        body += text(x(v), 215, v, MUTED, 15)
    body += line(x(50), 190, x(80), 190, MUTED)
    for row, shift, y, col in [
        (t("앞선 배뇨 없음", "No prior void"), a["discrete"], 79, TEAL),
        (t("80분에 배뇨", "Void at 80 min"), b["discrete"], 149, RUST),
    ]:
        v = mu + shift
        body += text(20, y + 5, row, INK, 15, "start", 570)
        body += line(x(v), y, x(mu), y, col, 3)
        body += dot(x(mu), y, 4, BLUE) + dot(x(v), y, 7, col)
        body += text(x(v), y - 16, num(v, 1), col, 17, "middle", 670)
        body += text(x(v), y + 25, ("+" if shift > 0 else "") + num(shift, 2), col, 15)
    body += text(
        320, 238, t("식사 시작 후 경과 시간 (분)", "Minutes from the start of the meal"), MUTED, 14
    )
    return svg(
        t(
            "앞선 배뇨가 있으면 검체 속 표식의 유입 평균이 전체 평균보다 늦다.",
            "The recovered mean changes from earlier than the input mean to later.",
        ),
        640,
        252,
        body,
    )


def jet_map(t, r):
    grids = [r[k]["grid"] for k in ("before", "after")]
    peak = max(max(g["w"]) for g in grids)

    def color(u):
        f = sqrt(u / peak)
        if not u:
            return "#f1f5f6"
        cs = ((222, 243, 240), (70, 166, 154), (8, 82, 100), (15, 43, 71))
        i = min(2, int(3 * f))
        return "#" + "".join(f"{round(p + (3 * f - i) * (q - p)):02x}" for p, q in zip(cs[i], cs[i + 1]))

    body = text(319, 19, t("분출 정점 (분) ↑", "Jet peak (min) ↑"), MUTED, 15)
    for g, x0, title in zip(
        grids,
        [45, 371],
        [t("앞선 배뇨 없음", "No earlier void"), t("80분에 한 번 더", "One more void at 80 min")],
    ):
        body += text(x0 + 111, 47, title, INK, 16, "middle", 650)
        d = 224 / g["count"]
        for i, v in enumerate(g["w"]):
            yi, xi = divmod(i, g["count"])
            body += rect(x0 + xi * d, 282 - (yi + 1) * d, d + 0.12, d + 0.12, color(v))
        for v in [0, 40, 80, 120]:
            body += text(x0 - 8, 287 - v * d / g["step"], str(v), MUTED, 14, "end")
            body += text(x0 + v * d / g["step"], 303, str(v), MUTED, 14)
        if x0 > 300:
            body += line(x0, 282 - 80 * d / g["step"], x0 + 224, 282 - 80 * d / g["step"], RUST, 1.65)
    body += text(320, 329, t("혈중 유입 시간 (분) →", "Systemic entry (min) →"), INK, 15)
    for i in range(60):
        body += rect(215 + i * 3.4, 346, 3.6, 10, color(peak * (i / 59) ** 2))
    body += text(206, 357, "0", MUTED, 14, "end")
    body += text(437, 357, num(peak * 1000, 1) + " µg", MUTED, 14, "start")
    return svg(
        t(
            "같은 눈금의 5분별 기여도. 80분 배뇨 후 초기 분출은 사라진다.",
            "Matched five-minute grids. Early jets leave the later sample when an earlier void is added.",
        ),
        640,
        369,
        body,
    )


def window(t, r):
    a, b = r["before"], r["after"]

    def x(f):
        return 74 + 520 * f

    def y(v):
        return 206 - 11.6 * (v + 12.6)

    left, right = r["crossing"]["limits"]
    center = r["crossing"]["discrete"]
    body = rect(x(left), 16, x(right) - x(left), 193, "#f9e6d8")
    body += text(13, 19, "Δ", INK, 16, "start", 650)
    for delta in [-12, -8, -4, 0, 4]:
        body += line(66, y(delta), 604, y(delta), INK if delta == 0 else GRID, 1.3)
        body += text(58, y(delta) + 4, num(delta, 0), MUTED, 14, "end")
    for p in [0, 25, 50, 75, 100]:
        body += text(x(p / 100), 229, str(p) + "%", MUTED, 14)
    body += text(331, 252, t("80분에 먼저 비운 비율", "Fraction withdrawn at minute 80"), INK, 15)
    points = []
    for i in range(201):
        f = i / 200
        u = a["marked"] * (1 - f)
        v = b["marked"] * f
        delta = (a["discrete"] * u + b["discrete"] * v) / (u + v)
        points.append(f"{x(f):.1f},{y(delta):.1f}")
    body += f'<polyline points="{" ".join(points)}" stroke="{TEAL}" stroke-width="3" fill="none"/>'
    body += dot(x(center), y(0), 5, RUST)
    body += line(x(center) + 1, y(0) + 8, x(center) + 1, 118, RUST, 1)
    body += text(x(center), 139, num(100 * center, 2) + "%", RUST, 17, "middle", 650)
    body += text(80, 28, t("더 늦은 유입 (분)", "Later entry (min)"), TEAL, 15, "start")
    body += text(232, 191, t("더 이른 유입 (분)", "Earlier entry (min)"), TEAL, 15, "start")
    return svg(
        t(
            "먼저 비운 비율에 따른 유입 평균의 차이와 1분 집계의 한계.",
            "Change in the contrast and sign ambiguity with one-minute grouped data.",
        ),
        640,
        260,
        body,
    )


def grouping(t, r):
    presentation = t("방향이 확정되는 조합", "Cases with a definite sign")
    body = text(19, 21, t("기록 간격", "Bin width"), MUTED, 14, "start")
    body += text(114, 21, t("앞선 유입 / 96", "Earlier / 96"), TEAL, 15, "start", 640)
    body += text(368, 21, t("방향 전환 / 256", "Reversal / 256"), RUST, 15, "start", 640)
    for i, d in enumerate(r["grouped"]):
        y = 49 + i * 33
        body += text(19, y + 4, str(d["width"]) + t("분", " min"), INK, 15, "start", 560)
        for x, n, v, col in [(114, 96, d["negative"], TEAL), (368, 256, d["reversals"], RUST)]:
            body += rect(x, y - 7, 177, 14, "#ecf1f3", 2)
            if v:
                body += rect(x, y - 7, 177 * v / n, 14, col, 2)
            body += text(x + 190, y + 4, v, INK, 15, "start", 610)
    return svg(presentation, 617, 200, body)


def shares(t, r):
    body = ""
    for i, key in enumerate(["before", "after"]):
        item = r[key]
        x = 152
        y = 45 + 66 * i
        body += text(
            14,
            y + 6,
            (t("먼저 비움", "With prior void") if i else t("한 번만", "Single void")),
            INK,
            15,
            "start",
            600,
        )
        body += rect(x, y - 13, 351 * item["mg"] / 10, 26, "#cddce3", 3)
        body += rect(x, y - 13, 351 * item["marked"] / 10, 26, TEAL, 3)
        body += text(x + 351 * item["mg"] / 10 + 8, y + 5, num(item["mg"]) + " mg", INK, 15, "start", 620)
        body += text(
            x, y + 31, t("표식 ", "Mark ") + num(item["marked"], 3) + " mg", TEAL, 15, "start", 600
        )
        body += text(611, y + 6, num(100 * item["marked"] / item["mg"], 1) + "%", RUST, 17, "end", 650)
    body += text(608, 14, t("표식 비율", "Share"), RUST, 14, "end", 610)
    return svg(t("두 검체의 총량과 식사 표식량", "Total and marked glucose by collection"), 630, 155, body)


def edition(lang, r):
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
        return anchor(REPO + commit + "/tools/evidence/" + name, t(a, b))

    def panel(a, b, img):
        return figure(t(a, b), [img])

    def eq(formula):
        return '<div class="formula"><b>' + formula + "</b></div>"

    pages = []

    def page(mark, ko, en, *body):
        n = len(pages) + 1
        xid = t(mark, "en-" + mark)
        pages.append(
            f'<section id="{xid}"><div class="folio"><span>HWM / 46 · '
            + t("계산 연구", "Simulation")
            + "</span><span>"
            + t(ko, en)
            + "</span></div>"
            + "\n".join(body)
            + "<footer><span>"
            + t("연구 초안 · 동료평가 전", "Draft · Before peer review")
            + f"</span><span>{n:02} / 09</span></footer></section>"
        )

    a, b = r["before"], r["after"]
    comparison = r["comparison"]
    original = r["minute_audit"]
    cross = r["crossing"]
    main = r["design"]
    world = anchor("../#world/jets/map", t("유입 지도 열기", "Open the entry map"))
    trip = anchor("../#world/jets/meal", t("식사에서 검체까지", "From meal to cup"))
    days = anchor("../#world", t("전신에 입력해 보기", "Try a day in 3D"))
    page(
        "question",
        "질문과 결과",
        "Question and result",
        title(
            "먼저 소변을 보면 다음 검체에 어떤 포도당이 남을까?",
            "Which glucose remains in a later sample after an earlier void?",
        ),
        p(
            "같은 식사를 하고 같은 시각에 소변을 받아도, 그 사이 한 번 더 소변을 보면 검체 속 포도당의 이력이 달라질 수 있다. 식사 유래 포도당에 가상의 표식을 붙여 어떤 시각에 혈액에 들어온 성분이 남는지 계산했다.",
            "Two people could eat at the same time and provide urine at the same time. What changes if one voids in between? We followed a virtual mark through a single simulated body and compared the entry times of the glucose recovered in each sample.",
            "lead",
        ),
        panel(
            "그림 1. 탄수화물 75 g을 20분간 섭취하고 140분에 채취했다. 파란 선은 채취 전까지 혈중에 유입된 모든 표식의 평균 유입 시각이다. 점은 검체에 남은 표식만의 평균이다.",
            "Figure 1. A 20-minute, 75 g carbohydrate meal and collection at minute 140. The vertical line shows mean entry time for all marked glucose entering circulation by collection. Dots restrict that mean to the recovered subset.",
            timeline(t, r),
        ),
        h("한 가지 시뮬레이션에서 나온 두 방향", "The direction changed within one model"),
        p(
            f"중간에 소변을 보지 않으면 검체에 남은 표식은 평균 {num(-a['discrete'])}분 먼저 혈중에 들어왔다. 80분에 방광을 비우면 평균 {num(b['discrete'])}분 늦게 들어왔다. 입에서 혈액으로 옮겨가는 과정은 두 경우에 동일했다.",
            f"With no earlier void, the recovered mark entered circulation {num(-a['discrete'])} minutes earlier on average. Emptying the bladder at minute 80 made that mean {num(b['discrete'])} minutes later. The input to circulation was identical.",
        ),
        p(
            "추가로 만든 256쌍 중 149쌍에서 두 조건의 평균 차이가 각각 −1분 아래, +1분 위에 놓였다. 유입량과 회수량을 15분 단위로만 남기면 방향 전환을 확정할 수 있는 경우는 11쌍으로 줄었다.",
            "In 149 of 256 additional pairs the contrast shifted from below −1 to above +1 minute. When only 15-minute input and recovery totals were retained, direction reversal was certain in just 11 pairs.",
        ),
        p(
            "이 예시는 처음 정한 96개 조합을 분석한 뒤 찾아낸 경우다. 모든 결과는 가상 성인 한 명에 대한 모형 계산이다. 실제 검체의 기원을 판별하거나 배뇨 시점을 권할 근거가 없다.",
            "We found this example after analysing 96 planned combinations. All results concern one virtual adult. They cannot establish the origin of glucose in a human sample or guide voiding schedules.",
            "note",
        ),
        actions(world, trip),
    )

    page(
        "map",
        "두 시계",
        "Two clocks",
        title("혈액에 들어온 때와 방광에 도착한 때", "From systemic entry to a ureter jet"),
        p(
            "포도당이 전신 순환에 유입된 뒤에도 일부만 소변으로 나간다. 두 요관에서 도착하는 액체를 분출 단위로 나누고 각 분출 중 최종 검체에 담기는 양만 세었다.",
            "Only some glucose entering the model’s systemic pool leaves in urine. We divided transport along the two ureters into pulses and counted the fraction of each pulse that reached the final cup.",
        ),
        panel(
            "그림 2. 가로는 혈중 유입, 세로는 분출의 정점 시각이다. 각 칸은 5분 × 5분에 걸쳐 합한 표식량이다. 진할수록 양이 많다. 좌우에 공통 제곱근 눈금을 썼다. 주황 선은 이전 배뇨다.",
            "Figure 2. Each 5 × 5 minute cell sums marked mass reaching the cup by systemic entry and jet peak. Darker means more, on a shared square-root scale. The orange rule marks the extra void.",
            jet_map(t, r),
        ),
        h("한 칸에 무엇이 들어 있나", "Reading a cell"),
        p(
            "Kᵢⱼ는 i번째 분에 혈중으로 들어와 j번째 분출을 거쳐 최종 검체에 담긴 표식의 질량이다. 한 열을 더하면 그때 유입된 양 중 회수한 부분이 된다. 한 행을 더하면 그 분출 구간에서 회수한 표식량이 된다. 분출이 채취 시각을 걸치면 실제로 도착한 부분만 남긴다.",
            "Kᵢⱼ is marked mass from entry minute i recovered via jet j. A column sum gives recovered mass by entry time. A row sum gives recovered mass by jet time. For a pulse straddling collection, we keep only its admitted fraction.",
        ),
        p(
            "앞서 방광을 비우면 초기에 도착한 부분은 빠진다. 다만 먼저 혈중에 들어와 나중에 배설된 표식은 오른쪽 그림에도 남는다. 두 시각은 서로 바꿔 쓸 수 없다.",
            "An earlier void removes early arrivals. Glucose that entered the blood early but was excreted later can still appear in the right panel. An entry time and a jet time answer different questions.",
        ),
        actions(world, anchor("../#world/jets", t("두 요관의 3D 흐름", "Explore both ureters"))),
    )

    page(
        "selection",
        "방법",
        "Methods",
        title("어떤 시각의 표식이 더 잘 남을까?", "Which entry times are favoured by collection?"),
        p(
            "한 끼에서 흡수된 탄수화물 증가분의 80%를 포도당 당량으로 환산해 전신 모형의 유효 공간에 넣는다. 1분 내 유입은 균일하다고 본다. 표식은 기존 포도당을 구별할 뿐 혈당을 바꾸지 않는다.",
            "The model routes 80% of the increment in absorbed carbohydrate into an effective systemic pool as glucose equivalents, uniformly within each minute. The virtual mark identifies glucose without changing the total.",
        ),
        p(
            "전신의 유효 공간, 요관에서 이동하는 한 묶음의 소변, 방광 안에서는 각각 완전히 섞인다고 가정했다. 식사 전부터 있던 포도당에는 표식이 없다. 소변을 보면 그 시각의 물과 포도당을 같은 비율로 덜어낸다.",
            "We assumed complete mixing within the effective pool, each travelling parcel of urine and the bladder. Pre-existing glucose carries no mark. A void removes the same fraction of water and glucose present at that instant.",
        ),
        h("평균의 차이 Δ", "The mean difference Δ"),
        p(
            "채취 전까지 혈액에 들어온 표식에서 임의의 한 단위를 고른다. T는 유입 시각, κ(T)는 그 단위가 최종 검체에 포함될 조건부 확률이다. 표식 회수량이 양수이면 검체의 평균에서 전체 유입 평균을 뺀 값은 다음과 같다.",
            "Draw one unit from the marked input through collection. Let T be its entry time and κ(T) its probability of recovery in the target. With positive recovery, subtract the full input mean from the recovered mean.",
        ),
        eq("Δ = E[T κ] / E[κ] − E[T] = Cov(T, κ) / E[κ]"),
        p(
            "같은 분포에서 독립적으로 뽑은 두 시각 T, T′에 대해 공분산의 두 배는 (T−T′)(κ(T)−κ(T′))의 평균이다. 회수 확률이 시간이 지날수록 감소하면 이 곱은 0 이하이다. 반대로 초기에 도착한 성분을 먼저 비우면 이 순서가 달라질 수 있다.",
            "For independent draws T and T′, twice the covariance equals the mean of (T−T′)(κ(T)−κ(T′)). If recovery declines with entry time, this product is nonpositive. An earlier withdrawal can change the ordering by removing early arrivals.",
        ),
        h("분모를 따라가면", "Following the denominator"),
        p(
            f"75 g 예시에서 140분까지 혈액에 들어온 표식은 {num(a['input_mg'] / 1000, 3)} g이다. 이 가운데 {num(a['marked'], 3)} mg이 검체에 남는다. 회수 확률의 평균은 약 {num(100 * a['marked'] / a['input_mg'], 5)}%다. 75 g 전체를 이 확률의 분모에 쓰면 다른 질문이 된다.",
            f"In our 75 g example, {num(a['input_mg'] / 1000, 3)} g of mark had entered by minute 140. The cup held {num(a['marked'], 3)} mg from that input. The mean probability of recovery was about {num(100 * a['marked'] / a['input_mg'], 5)}%. Dividing by the full 75 g would instead measure recovery from intake.",
        ),
        p(
            "표식이 모두 사라진 검체에는 평균이 정의되지 않는다. 실제 혈액량이나 방사성 동위원소의 농도를 이 식에 대입하지 않았다.",
            "An empty marked sample has no conditional mean. The effective pool is a model quantity. These calculations contain no measured tracer concentrations.",
            "note",
        ),
        actions(
            code(SCORES, "MEAL_TIME.md", "두 방향 계산", "Forward and reverse calculations"),
            code(SCORES, "JET_ORIGINS.md", "질량 할당 조건", "Mass allocation constraints"),
        ),
    )

    initial = []
    for key, name in zip(
        ["primary", "within_range", "history", "exchange"],
        [
            t("전체 Δ", "All Δ"),
            t("30–120 g의 Δ", "Δ, 30–120 g"),
            t("물과 배뇨 추가", "Add water and void"),
            t("교환량 증가", "Raise exchange"),
        ],
    ):
        v = original[key]
        initial.append([name, v["defined"], num(v["min"], 3), num(v["median"], 3), num(v["max"], 3)])
    page(
        "planned",
        "먼저 정한 비교",
        "Planned contrasts",
        title("처음 96개 조합에서는 모두 빨랐다", "Earlier entry in every planned combination"),
        p(
            "기본 성인 모형의 체중은 71.92 kg, 신장은 175 cm, 시작 혈당은 88.9 mg/dL다. 식사는 20분이다. 30, 75, 120 g에는 혈당지수 65를 적용했다. 300 g은 음식 표의 한 상자 구성으로, 모형의 비교 범위 160 g을 넘는다.",
            "The simulated adult weighed 71.92 kg, stood 175 cm tall and started at 88.9 mg/dL. Meals lasted 20 minutes. The 30, 75 and 120 g doses used glycaemic index 65. A 300 g boxed-food entry exceeded the 160 g comparison range.",
        ),
        p(
            "네 식사에 식후 대기 30·60·120분, 두 배뇨 이력, 두 요관 전달 방식과 두 교환량을 조합했다. 유입 시각은 각 1분의 중앙이다. 일부 예시와 총량 분석을 본 뒤, 전체 유입 시각 차이를 계산하기 전에 비교 계획을 저장했다.",
            "We crossed four meals with waits of 30, 60 or 120 minutes after eating, two histories, two delivery settings and two exchange rates. Entry times use one-minute midpoints. We recorded the plan after inspecting examples and total masses, before scoring all timing contrasts.",
        ),
        table(
            [t("비교", "Contrast"), "n", t("최소", "Min"), t("중앙값", "Median"), t("최대", "Max")],
            initial,
            t("표 1. 유입 평균의 차이 (분)", "Table 1. Mean entry-time contrasts in minutes"),
        ),
        h("무엇이 달라졌나", "What the last two rows compare"),
        p(
            "처음 두 행은 검체와 전체 유입의 차이다. 뒤의 두 행은 조건을 바꿨을 때 검체 속 표식의 평균 유입 시각이 얼마나 늦어졌는지 나타낸다. 24분에 물 500 mL와 42분에 60% 배뇨를 함께 추가해 각 효과를 분리할 수 없다.",
            "The first two rows compare recovered and total input. The last two measure how much later the recovered mean became between paired conditions. The history intervention adds 500 mL of water at minute 24 and a 60% void at minute 42 together.",
        ),
        p(
            "교환 실험에서는 표식 없는 유입과 혼합 유출에 각각 5 mg/kg/min을 추가했다. 혈당과 총 요당량은 그대로인데 회수된 표식의 비율은 48쌍 모두 낮아졌다. 전달 방식은 일정 시간 간격 또는 일정량이 찼을 때 분출하는 두 설정이다.",
            "Exchange adds 5 mg/kg/min of unmarked input and matching mixed loss. The marked share fell in all 48 pairs at fixed glucose and urinary totals. Delivery used either a timed or a fill-triggered release.",
        ),
        p(
            "전신에 들어온 시점별로 나누어 보아도 교환량을 늘리면 회수한 질량은 늘지 않았다. 그런데 각 시점의 회수량을 합계로 나누어 계산한 평균은 48쌍 모두 늦어졌다. 그중 42쌍에서 이동 폭은 1분을 넘었다.",
            "With more exchange, recovered mass did not increase in any entry cohort. Yet the mean after normalisation shifted later in all 48 pairs. The shift exceeded a minute in 42 of them.",
            "note",
        ),
        actions(
            code(PLAN, "MEAL_TIME_PROTOCOL.md", "첫 분석 계획", "Original plan"),
            code(SCORES, "jet_origins.cjs", "조건 생성 코드", "Design generator"),
        ),
    )

    page(
        "turn",
        "추가 탐색",
        "Exploratory extension",
        title("이전 배뇨는 방향을 바꿀 수 있다", "An earlier void can reverse the contrast"),
        p(
            "기본 분출 방식에서 식사 시작 후 50·80·140·200·260분에 소변을 받았다. 각각 90·60·45·30·15·5·1분 전에 방광을 완전히 비우는 경우를 추가했다. 그 시각이 0분 이하인 경우는 제외했다.",
            "With the default delivery clock, collection occurred 50, 80, 140, 200 or 260 minutes from meal onset. We added a complete void 90, 60, 45, 30, 15, 5 or 1 minute before collection when the added time was strictly positive.",
        ),
        p(
            f"기준 조건 40개를 재사용한 {comparison['n']}쌍 중 {comparison['minute_zero']}쌍에서 Δ가 음수에서 양수로 바뀌었다. 그중 {comparison['minute_strict']}쌍은 −1분 미만에서 +1분 초과로 바뀌었다. 짧은 간격도 넣어 모형을 시험했다.",
            f"We reused 40 references across {comparison['n']} pairs. Δ changed from negative to positive in {comparison['minute_zero']} pairs, including {comparison['minute_strict']} shifts from below −1 to above +1 minute. Short gaps stress the model.",
        ),
        panel(
            "그림 3. 그림 1의 조건에서 먼저 비운 양만 바꿨다. 주황 띠는 1분별 유입량과 회수량만으로 방향을 확정할 수 없는 범위다. 수평선은 두 평균이 같은 지점이다.",
            "Figure 3. Only the earlier fraction varies in Figure 1. In the shaded region, one-minute grouped masses alone cannot resolve the sign. The horizontal rule indicates equal means.",
            window(t, r),
        ),
        p(
            f"먼저 비운 양이 {num(cross['discrete'] * 100, 4)}%일 때 두 평균이 만난다. 연속 적분 결과는 {num(cross['continuous'] * 100, 4)}%다. 두 수치는 계산 방식을 비교하기 위해 자릿수를 늘려 적었다.",
            f"The two means coincide at {num(cross['discrete'] * 100, 4)}% by minute midpoints and {num(cross['continuous'] * 100, 4)}% by continuous integration. Extra digits distinguish the calculations.",
        ),
        h("같은 조건에서 교차점은 최대 한 곳", "At most one isolated crossing"),
        p(
            "앞선 배뇨가 없을 때 회수량이 C, 시간에 질량을 곱한 합이 M이다. 완전히 비울 때 줄어드는 양을 각각 R과 N이라 하자. 전체 유입 평균 μ는 일정하다. f만큼 비우면 회수량이 양수인 동안 차이의 부호는 분자의 일차식으로 결정된다.",
            "Let C be the recovered mass and M its first time moment without an earlier void. Let R and N be their reductions with a complete void. The input mean μ stays fixed. While recovery is positive, a linear numerator determines the sign.",
        ),
        eq("Δ(f) = [M − μC − f(N − μR)] / (C − fR)"),
        p(
            "두 계수가 모두 0이면 모든 유효한 f에서 두 평균이 같다. 생산이나 후속 배뇨가 앞선 배뇨에 반응하면 이 계산의 전제가 달라진다.",
            "If both coefficients vanish the means coincide throughout. This derivation assumes fixed production and subsequent fractional withdrawals.",
            "caption",
        ),
    )

    page(
        "resolution",
        "시간 해상도",
        "Temporal resolution",
        title("기록 간격이 길면 무엇을 잃을까?", "What information survives a coarser clock?"),
        p(
            "두 조건에서 유입량과 그중 회수한 양을 시간 구간별로 합산했다. 구간 안에서 언제 들어왔는지는 지운 뒤, 어느 쪽이 빨랐는지 여전히 확정할 수 있는 경우를 셌다. 마지막 구간은 채취 순간에 끝난다.",
            "We grouped input and recovered masses into bins starting at zero. After discarding all timing within bins, we counted cases where the sign remained certain. The last bin ends at collection.",
        ),
        panel(
            f"그림 4. 왼쪽은 첫 96개 조합에서 Δ가 음수로 확정된 수다. 오른쪽은 256쌍에서 음수에서 양수로 바뀜이 확실한 수다. 이들은 모두 기존 {comparison['minute_strict']}쌍에 포함됐다.",
            f"Figure 4. Left, a strictly negative contrast in the original 96 cases. Right, a definite negative-to-positive change among 256 pairs. All such pairs belonged to the original {comparison['minute_strict']} stronger reversals.",
            grouping(t, r),
        ),
        h("표식 한 단위는 양쪽 평균에 들어간다", "Count each recovered unit in both means"),
        p(
            "표식의 전체 유입량 A와 회수량 C가 양수라 하자. 회수된 한 단위가 Δ에 기여하는 시간 계수는 1/C − 1/A다. 나머지는 −1/A이다. 따라서 구간별로 회수분을 시작에, 나머지를 끝에 놓으면 가능한 하한에 접근한다. 반대로 놓으면 상한에 접근한다.",
            "With positive input A and recovery C, each recovered unit contributes its entry time times 1/C − 1/A to Δ. All other units have weight −1/A. Place recovered units first in each bin and the rest last for the lower limit. Swap the assignments for the upper limit.",
        ),
        eq(
            t(
                "동일 간격 h &nbsp; |Δ − 구간 중앙 추정값| ≤ h(1 − C/A)",
                "Equal width h &nbsp; |Δ − midpoint estimate| ≤ h(1 − C/A)",
            )
        ),
        p(
            f"그림 3에서 1분 집계로는 {num(100 * cross['limits'][0])}%에서 {num(100 * cross['limits'][1])}% 사이에 0이 포함된다. 이 범위는 구간 안의 이동 규칙을 버렸을 때의 한계다. 표본 오차나 임상 신뢰구간을 뜻하지 않는다.",
            f"At one-minute resolution the bounds in Figure 3 include zero from {num(100 * cross['limits'][0])}% to {num(100 * cross['limits'][1])}%. These limits deliberately relax the model within bins. They quantify information loss without assigning a sampling probability.",
            "note",
        ),
        actions(
            code(SECOND, "MEAL_RESOLUTION_PROTOCOL.md", "해상도 분석 계획", "Resolution plan"),
            code(RESULT, "MEAL_RESOLUTION.md", "경계 계산", "Bounds and proof"),
        ),
    )

    rows = []
    for k, item in zip(
        [t("한 상자", "Whole box"), t("처음 1/12", "First twelfth"), t("마지막 1/12", "Last twelfth")],
        r["portion_examples"],
    ):
        rows.append(
            [
                k,
                num(item["marked"], 4),
                num(100 * item["share"]),
                num(100 * item["marked"] / item["consumedMg"], 6),
                num(item["low"], 0) + "–" + num(item["high"], 3),
            ]
        )
    page(
        "mass",
        "양과 비율",
        "Amounts and fractions",
        title("검체 속 양은 줄고 비율은 커졌다", "Less marked mass, a larger share"),
        panel(
            "그림 5. 75 g 예시의 검체 속 포도당이다. 막대 전체가 총량이고 녹색은 그 안의 표식량이다. 80분에 방광을 비우면 최종 검체량은 212 mL에서 48 mL로 줄어든다.",
            "Figure 5. In the 75 g example, the bar spans total glucose. Green shows the mark. An earlier void at minute 80 reduces final volume from 212 to 48 mL.",
            shares(t, r),
        ),
        p(
            "분모인 전체 포도당이 더 빠르게 감소했다. 먼저 빠진 부분의 표식 비율이 원래 검체의 표식 비율보다 낮으면 남은 양의 비율이 커진다. 비율 하나만으로 회수한 양을 알 수 없다.",
            "Total glucose fell proportionally more than the marked component. The share rises whenever the removed portion has a smaller marked fraction than the original sample. A percentage alone cannot tell us the recovered mass.",
        ),
        h("초코파이 한 상자를 가정한 별도 예시", "A separate example with a box of Choco Pies"),
        p(
            "식품 표의 한 상자는 12개, 468 g이며 탄수화물은 300 g이다. 20분 동안 먹고 한 시간 뒤에 받은 164 mL에 포도당 9.7995 mg이 들어 있는 것으로 계산됐다. 농도는 5.975 mg/dL, 질량·부피 백분율로 약 0.00598%다.",
            "The food entry represents 12 pieces weighing 468 g with 300 g carbohydrate. After 20 minutes of eating and a further hour, the model gave 9.7995 mg of glucose in 164 mL, or 5.975 mg/dL and about 0.00598% weight per volume.",
        ),
        table(
            [
                t("표식", "Mark"),
                "mg",
                t("검체 당 %", "Cup %"),
                t("섭취 %", "Intake %"),
                t("가능 범위 mg", "Bounds, mg"),
            ],
            rows,
            t(
                "표 2. 어느 부분을 추적했는지에 따라 분모가 달라진다.",
                "Table 2. Each intake denominator covers the selected portion.",
            ),
        ),
        p(
            "검체 당 비율은 검체 속 전체 포도당, 섭취 비율은 선택한 탄수화물 섭취량을 분모로 한다. 마지막 열은 완전 혼합을 풀고 분별 질량 수지와 전달 조건을 유지한 할당 범위다. 0도 가능하다. 이 큰 식사는 외삽이다.",
            "Cup share divides by all glucose in the cup. Intake recovery divides by the selected carbohydrate dose. The bounds relax mixing while keeping minute mass balances and delivery fixed. Zero is feasible. This large meal is an extrapolation.",
            "note",
        ),
        actions(trip, code(SCORES, "JET_ORIGINS.md", "할당 범위 증명", "Derive the allocation bounds")),
    )

    page(
        "checks",
        "수치 검증",
        "Numerical checks",
        title("분 단위 계산을 어떻게 확인했나", "Checking the minute-based calculation"),
        p(
            "전신 포도당 양을 B, 표식 유입률을 L, 전체 유출률을 O, 요당 배설률을 U라 한다. w는 지금 만들어진 소변 성분이 채취될 비율이다. 양쪽 요관의 생성과 도착, 이전 배뇨 시각으로 w를 다시 계산했다.",
            "Let B be the effective glucose pool, L the marked input rate, O total outflow, U urinary excretion and w the fraction collected from current production. We reconstructed w from the formation and admission times on both sides and all earlier voids.",
        ),
        h("같은 시간 모멘트를 두 방향에서 계산하기", "Evaluating the same time moment in two directions"),
        p(
            "전신에 남아 있는 표식의 유입 시각에 질량을 곱한 합 z를 0부터 앞으로 계산한다. 반대로 회수 가능성 p는 채취 순간 0에서 뒤로 계산한다. 두 식을 곱의 미분법으로 연결하면 모멘트 M이 일치한다.",
            "Integrate the entry-time moment z in the systemic pool forward from zero. Integrate the recovery weight p backward from zero at collection. The derivative of pz equates the two expressions for the recovered moment M.",
        ),
        eq("z′ = tL − Oz/B &nbsp; &nbsp; M = ∫ wUz/B dt<br>p′ = (Op − wU)/B &nbsp; &nbsp; M = ∫ tLp dt"),
        p(
            "생성 경계와 1분 경계마다 구간을 끊어 최대 2.5초 간격의 4차 룽게쿠타법으로 적분했다. 첫 구현의 마지막 단계에서 잘못 쓴 시각을 중간 시각으로 고쳤다. 일정한 양의 전신 공간에서는 해석해와도 비교했다.",
            "We split at each formation and minute boundary and used fourth-order Runge–Kutta integration with steps up to 2.5 seconds. A failed check exposed a stage-time error in the initial forward code. We corrected it and added an analytic constant-pool test.",
        ),
        table(
            [t("검사", "Check"), t("범위", "Scope"), t("최대 절댓값", "Maximum absolute gap")],
            [
                [
                    t("분별 표식량", "Mass by entry bin"),
                    num(original["entry_count"], 0),
                    "&lt; 1.1 × 10⁻¹³ mg",
                ],
                [
                    t("분출별 표식량", "Mass by pulse"),
                    num(original["pulse_count"], 0),
                    "&lt; 1.0 × 10⁻¹⁵ mg",
                ],
                [t("양방향 평균 시각", "Forward vs reverse"), 98, "&lt; 4.7 × 10⁻¹² min"],
                [t("1.25초로 세분", "Step halved"), 98, "&lt; 2.8 × 10⁻¹² min"],
            ],
            t("표 3. 전체 식사 96회와 부분 표식 2회", "Table 3. The 96 meals plus two portion checks"),
        ),
        p(
            f"96개 조건에서 1분 중앙값 방식과 연속 계산의 절대 차이는 중앙값 {num(main['median_abs_min'] * 60, 3)}초, 최대 {num(main['max_abs_min'] * 60, 3)}초였다. 두 방식에서 ±1분 기준을 넘은 149쌍이 일치했다. 임상 오차는 이 값으로 추정할 수 없다.",
            f"Across 96 cases, the median absolute gap between midpoint and continuous estimates was {num(main['median_abs_min'] * 60, 3)} seconds and the maximum {num(main['max_abs_min'] * 60, 3)} seconds. The same 149 pairs passed the ±1 minute criterion. Arithmetic agreement cannot quantify clinical error.",
            "note",
        ),
    )

    refs = [
        code(PLAN, "MEAL_TIME_PROTOCOL.md", "유입 시각 비교 계획", "Entry-time plan")
        + " · "
        + code(SCORES, "MEAL_TIME.md", "첫 비교와 추가 탐색", "Initial and exploratory results"),
        code(SECOND, "MEAL_RESOLUTION_PROTOCOL.md", "시간 간격 분석 계획", "Resolution plan")
        + " · "
        + code(RESULT, "MEAL_RESOLUTION.md", "식과 점검 기록", "Derivation and audit"),
        code(RESULT, "meal_resolution.py", "재현 코드", "Reproduction code")
        + " · "
        + code(RESULT, "meal_resolution_results.json", "결과 JSON", "Aggregate JSON")
        + " · "
        + anchor(
            REPO + DEMO + "/src/human_worldmodel/studio3d/assets/hwm_jet_sources.js",
            t("분출과 유입 계산", "Browser operator"),
        ),
        anchor("https://doi.org/10.1152/ajpendo.00163.2018", "Edinburgh et al., 2018")
        + " · "
        + anchor("https://doi.org/10.15125/bath-00608", "Bath 608")
        + " · "
        + anchor("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")
        + " · "
        + code(RESULT, "ORAL_LABEL.md", "혈장 비교", "Plasma check"),
    ]
    page(
        "limits",
        "해석과 재현",
        "Interpretation",
        title("한 번의 채취로는 풀 수 없는 질문", "What a single collection cannot tell us"),
        p(
            "최종 요당 농도와 양이 같아도 같은 식사에서 온 비율과 시간 분포가 다를 수 있다. 위 결과는 분별 표식량을 안다고 가정한 사고 실험이다. 현실의 일반 요당 측정은 표식의 출처를 알려주지 않는다.",
            "The same urinary concentration and volume can coexist with different meal shares and entry histories. Our grouping experiment assumes the marked masses are known. Ordinary urine glucose measurements do not reveal them.",
            "lead",
        ),
        h("실제 자료와 어긋나는 부분", "A mismatch with observed plasma enrichment"),
        p(
            "앞선 검증은 공개된 운동 연구의 청년 남성 12명, 방문 36회의 혈장 자료를 이용했다. 34회에서 관측한 농축률 곡선의 가중 평균 시각은 검사한 101개 교환 설정의 모형 결과보다 모두 빨랐다. 이 비교만으로 원인을 알 수 없고, 소변 속 식사 기원은 검증되지 않았다.",
            "An earlier plasma comparison used 36 visits by 12 young men in an exercise study. In 34 visits the observed enrichment curve had an earlier time centroid than every corresponding prediction on a 101-point exchange grid. This does not locate the source of error. Urinary meal attribution remains untested.",
        ),
        p(
            "선행 연구의 참여자별 교차검증에서 표식 모형의 평균 절대오차는 1.799%p였다. 같은 운동 조건의 나머지 참여자 평균을 썼을 때의 1.052%p보다 컸다. 이번 수치 검산으로 그 차이가 해소되지는 않는다.",
            "In that participant-held-out comparison the model’s mean absolute error was 1.799 percentage points, larger than 1.052 for the other participants’ mean under the same history. This numerical audit leaves that discrepancy unresolved.",
        ),
        p(
            "실제 검증에는 섭취 표식의 보정, 시간별 혈장 농축률, 채취 전 배뇨 이력, 구간별 소변량과 표식 농축률을 함께 기록한 독립 자료가 필요하다. 여기서 비교한 조합은 한 가상 인체에 대한 계산이어서 인구 통계로 읽을 수 없다.",
            "Human validation would need independent data with a calibrated intake mark, serial plasma enrichment, prior void times and matched urine volumes and enrichments. The simulated grid represents one profile and cannot estimate population frequencies.",
        ),
        h("같은 예시 열기", "Reproduce the example"),
        p(
            "전신에서 ‘탄수화물 75g을 20분 동안 먹고 2시간 뒤에 소변, 유입 지도 보여줘’를 입력한다. 추가 배뇨를 식사 시작 80분 뒤로 맞추고 0%와 100%를 비교한다.",
            "In the whole-body view enter “Eat 75g carbs over 20 min then 2 hours later pee, show entry map”. Set the hypothetical void to minute 80 after meal onset and compare 0% with 100%.",
            "note",
        ),
        actions(days, world),
        p(
            "저장소에서 다음 명령으로 조건별 표를 다시 만든다.",
            "Rebuild the case table from the repository.",
            "caption",
        ),
        "<code>python -m tools.evidence.meal_resolution --csv cases.csv</code>",
        '<ol class="sources">' + "".join("<li>" + s + "</li>" for s in refs) + "</ol>",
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
section:nth-child(4) tbody tr:first-child *{color:var(--green);font-weight:600}
section:nth-child(2) .plots svg{max-height:395px}
.formula,code{overflow-wrap:anywhere}
code{font-size:.88rem;margin-top:.26rem;display:block;color:var(--green)}
section:is(:nth-child(3),:nth-child(4)) h2{margin-top:1.52rem}
section:nth-child(8) table td{white-space:normal}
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
 .plots svg{max-height:66mm}
 section:nth-child(2) .plots svg{max-height:91mm}
 section:nth-child(7) .plots svg{max-height:45mm}
 .caption{font-size:.9rem}
 .sources li{margin:.19rem 0;line-height:1.39}
 section:last-child .sources{font-size:10.9pt}
 .tabwrap{flex-shrink:0;overflow:visible}
 section .actions{margin:.9rem 0}
 .formula,.note{margin:.96rem 0}
}
"""


def render():
    r = load()
    a = r["minute_audit"]
    if (
        a["primary"]["earlier"] != 96
        or r["comparison"]["different_strict"]
        or r["comparison"]["minute_strict"] != 149
    ):
        raise ValueError("Reassess the conclusions after any change of direction")
    for q in (r["before"], r["after"]):
        if abs(fsum(q["grid"]["w"]) - q["marked"]) > 1e-10:
            raise ValueError("Mismatched recovery image")
    articles = "\n".join(edition(lang, r) for lang in ("ko", "en"))
    articles = articles.replace("<table>", '<div class="tabwrap" tabindex="0"><table>').replace(
        "</table>", "</table></div>"
    )
    return head(TITLE).replace("</style>", CSS + LOCAL + "</style>") + articles + "\n</body></html>\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    if parser.parse_args().write:
        PAGE.write_text(render(), encoding="utf-8")
    elif PAGE.read_text(encoding="utf-8") != render():
        raise SystemExit("Refresh origins.html with --write")
