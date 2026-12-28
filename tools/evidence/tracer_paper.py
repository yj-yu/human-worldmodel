"""Offline Korean/English manuscript on temporal limits of a virtual oral label."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

if __package__:
    from .study_layout import head, num, table
else:
    from study_layout import head, num, table

HERE = Path(__file__).resolve().parent
PAPER = HERE.parents[1] / "docs/research/tracer.html"
ROOT = "https://github.com/yj-yu/human-worldmodel/blob/"
REVISION = "4740c3d9f944d4f677b3af274a07ec02dc22edc9"
DIGEST = {
    "label_summary": "c11d6f236789df87f365650a192a09ab6cc2db5e42d14efbdfe772caeab71852",
    "label_scale": "3d93087863ead2f220ebd7fe9ba2a6aefd571c01db8577795b13c333e564f328",
    "reach_summary": "bb3ea7cbfc215b7e59f7ae59a301d59d40fa7c8d51f969ec813b0a2a9af40029",
    "frontier_summary": "fc4da1f5d30d005359aa74e314618b7335be99e1a39dd43b99d41c32a87d2adc",
}
ARMS = ("BR", "FE", "BE")
MODES = ("nominal", "exact_first", "halfway", "balanced")


def load():
    data = {}
    for key, sha in DIGEST.items():
        raw = (HERE / f"oral_{key}.json").read_bytes()
        if hashlib.sha256(raw).hexdigest() != sha:
            raise ValueError("Review the manuscript against the changed " + key)
        data[key] = json.loads(raw)
    return data


def points(v, x, y):
    return " ".join(f"{x(i):.2f},{y(q):.2f}" for i, q in enumerate(v))


def plot(t, y, fit, name):
    """Keep the same axes for every arm and every fit."""

    def left(i):
        return 37 + i * 37.2

    def top(v):
        return 243 - v * 20.7

    def line(v, color, extra=""):
        return f'<polyline fill="none" stroke="{color}" stroke-width="3" points="{points(v, left, top)}" {extra}/>'

    title = t("혈장 표식의 시간 변화", "Plasma enrichment over time") + " · " + name
    center = t("부하 후 경과 시간 (분)", "Minutes after drink")
    parts = [
        f'<svg viewBox="0 0 468 300" role="img" aria-label="{title}"><title>{title}</title>',
        '<text x="9" y="18" class="axis">MPE (%)</text>',
    ]
    for value in range(0, 11, 2):
        y0 = top(value)
        parts.append(
            f'<path d="M37 {y0:.2f}H449" class="grid"/><text x="27" y="{y0 + 5:.2f}" text-anchor="end">{value}</text>'
        )
    for i in (0, 2, 4, 6, 8, 11):
        x = left(i)
        parts.append(f'<text x="{x:.2f}" y="265" text-anchor="middle">{10 * (i + 1)}</text>')
    parts.append(f'<text x="241" y="291" class="axis" text-anchor="middle">{center}</text>')
    parts.append(line(y, "var(--green)"))
    parts.append(line(fit, "var(--rust)", 'stroke-dasharray="7 4"'))
    for i, (a, b) in enumerate(zip(y, fit, strict=True)):
        x = left(i)
        title = f"{10 * (i + 1)} min · {num(a, 3)} / {num(b, 3)}"
        parts.append(
            f'<circle cx="{x:.2f}" cy="{top(a):.2f}" r="4.1" fill="var(--green)"><title>{title}</title></circle>'
        )
        parts.append(
            f'<rect x="{x - 3.3:.2f}" y="{top(b) - 3.3:.2f}" width="6.6" height="6.6" fill="var(--rust)"><title>{title}</title></rect>'
        )
    return "".join(parts) + "</svg>"


def radio(lang, key, items, active):
    name = lang + "-" + key
    inputs, labels = [], []
    for code, label in items.items():
        control = name + "-" + code
        checked = " checked" if code == active else ""
        inputs.append(f'<input id="{control}" type="radio" name="{name}" value="{code}"{checked}>')
        labels.append(f'<label for="{control}">{label}</label>')
    return "".join(inputs), '<div class="choices">' + "".join(labels) + "</div>"


def explorer(data, lang, t, names):
    signal = data["label_summary"]["experiments"]["nominal"]
    curves = signal["curves"]
    scenarios = {
        "nominal": t("명목 환산", "Nominal"),
        "exact_first": t("10분 일치", "Exact at 10"),
        "halfway": t("중간", "Halfway"),
        "balanced": t("균형", "Balanced"),
    }
    arms, pick = radio(lang, "arm", names, "BR")
    modes, relax = radio(lang, "fit", scenarios, "balanced")
    alt = t("세 조건의 혈장 표식 집단 평균 비교", "Plasma group means under three histories")
    headers = (
        t("10분 오차", "10 min error"),
        t("이후 최대 오차", "Later maximum"),
        t("그 시각", "At minute"),
    )
    legend = t("실측 평균", "Observed mean"), t("모형", "Model")
    parts = [
        f'<figure class="explorer" aria-label="{alt}">',
        arms,
        modes,
        pick,
        relax,
        f'<div class="legend"><span>{legend[0]}</span><span>{legend[1]}</span></div>',
    ]
    for arm in ARMS:
        y = curves["observed"][arm]
        row = data["frontier_summary"]["means"][arm]
        for code in MODES:
            fit = curves["cold"]["r0"][arm] if code == "nominal" else row[code]["fit"]
            err = [abs(a - b) for a, b in zip(y, fit, strict=True)]
            maximum = max(err[1:])
            at = (err[1:].index(maximum) + 2) * 10
            values = [num(err[0], 3), num(maximum, 3), str(at) + t("분", " min")]
            report = "".join(
                f"<div><dt>{k}</dt><dd>{v}</dd></div>" for k, v in zip(headers, values, strict=True)
            )
            text = names[arm] + " · " + scenarios[code]
            parts.append(
                f'<div class="choice {arm} {code}">' + plot(t, y, fit, text) + f"<dl>{report}</dl></div>"
            )
    caption = t(
        "그림 1. 12명 평균, 오차는 절대 차이(%p). 10분 일치는 첫 값을 고정한다. 균형은 전 구간의 최대 오차를 최소화한다. 중간은 균형에서 허용한 첫 오차의 절반이다.",
        "Figure 1. Means of 12 men. Absolute errors in percentage points. Exact fixes the first mean. Balanced minimizes the largest error across all times. Halfway permits half the balanced error at 10 minutes.",
    )
    return "".join(parts) + f"<figcaption>{caption}</figcaption></figure>"


def ranges(data, t, names):
    rows = data["reach_summary"]["histories"]
    alt = t(
        "방문별 최소 최대 오차의 중앙값과 범위", "Median and range of minimum peak errors across visits"
    )
    parts = [f'<svg viewBox="0 0 520 208" role="img" aria-label="{alt}"><title>{alt}</title>']

    def left(p):
        return 144 + 13.3 * p

    for p in range(0, 26, 5):
        x = left(p)
        parts.append(
            f'<path class="grid" d="M{x} 17V165"/><text x="{x}" y="190" text-anchor="middle">{p}%</text>'
        )
    all_rows = [(names[key], rows[key]["variable"]) for key in ARMS] + [
        (t("전체", "All visits"), data["reach_summary"]["overall"]["variable"])
    ]
    for i, (name, row) in enumerate(all_rows):
        low, mid, high = (left(row[k]) for k in ("min", "median", "max"))
        y = 25 + i * 43
        color = "var(--green)" if i < 3 else "var(--rust)"
        parts.append(f'<text x="130" y="{y + 5}" text-anchor="end">{name}</text>')
        parts.append(
            f'<path d="M{low:.1f} {y - 5}v10m0 -5H{high:.1f}m0 -5v10" stroke="{color}" fill="none" stroke-width="2"/>'
        )
        parts.append(f'<circle cx="{mid:.1f}" cy="{y}" r="6.5" fill="{color}"/>')
        parts.append(
            f'<text x="{mid:.1f}" y="{y - 10}" class="axis" text-anchor="middle">{num(row["median"])}%</text>'
        )
    cap = t(
        "그림 2. 점은 중앙값, 선은 최솟값부터 최댓값까지다. 각 방문의 최고 관측값을 분모로 썼다.",
        "Figure 2. Median and full range. Each visit uses its own highest measurement as denominator.",
    )
    return '<figure class="ranges">' + "".join(parts) + f"</svg><figcaption>{cap}</figcaption></figure>"


def edition(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    names = {
        "BR": t("식후 휴식", "Fed rest"),
        "FE": t("공복 운동", "Fast + exercise"),
        "BE": t("식후 운동", "Fed + exercise"),
    }

    def page(i, title, *items):
        folio = t("연구 초안 29 · 동료 심사 전", "Research draft 29 · Before peer review")
        return f"""<section>
<div class="folio"><span>{folio}</span><span>{title}</span></div>
{chr(10).join(items)}
<footer><span>Human Worldmodel · Oral glucose</span><span>{i} / 5</span></footer>
</section>"""

    def p(ko, en, css=""):
        return f'<p class="{css}">{t(ko, en)}</p>'

    def h(ko, en):
        return "<h2>" + t(ko, en) + "</h2>"

    def link(href, ko, en):
        return f'<a href="{href}">{t(ko, en)}</a>'

    def doc(path, ko, en, rev=REVISION):
        return link(ROOT + rev + "/tools/evidence/" + path, ko, en)

    trial = data["label_summary"]
    result = trial["experiments"]["nominal"]
    scale = data["label_scale"]["scale_checks"]["nominal"]
    first = page(
        1,
        t("질문", "Question"),
        "<h1>"
        + t(
            "10분 뒤 혈장 표식을 맞추면 이후도 맞을까?",
            "Can a tracer model fit both early and late plasma readings?",
        )
        + "</h1>",
        p(
            "포도당 음료를 마신 뒤 섭취한 당이 혈액에 나타나는 과정을 추적했다. 첫 평균을 맞춘 모형은 110분에 세 조건 모두에서 관측값을 크게 웃돌았다.",
            "We tracked a marked glucose drink into plasma. Matching the first group mean forced large overshoots at 110 minutes in all three conditions.",
            "lead",
        ),
        p(
            "아침 식사와 운동 조건을 고르고 선을 바꿔 보자. 초록색은 공개 실험의 평균이다. 주황색은 같은 가상 인체에 서로 다른 환산과 교체 가정을 적용한 결과다.",
            "Choose a prior history and a curve. Green shows the experiment. Orange uses one simulated body with different assumptions about scale and glucose replacement.",
        ),
        explorer(data, lang, t, names),
        p(
            "명목 환산만 사전에 정했다. 나머지 세 곡선은 관측 후 계산했다. 이 연구에서는 혈장 표식을 측정했다. 시간별 소변 표식 자료는 없었다.",
            "Only the nominal mapping was specified before scoring. The three other curves use the observed means retrospectively. The study measured the label in plasma. It had no timed urine labels.",
            "note",
        ),
    )

    def errors(key, pairs, title):
        scores = result[key]["scores"]
        tags = ["all", *ARMS]
        rows = [[label, *(num(scores[k]["mae"][method], 3) for k in tags)] for method, label in pairs]
        return table([t("방법", "Method"), t("전체", "All"), *ARMS], rows, title)

    def paired(key, ref):
        item = result[key]["scores"]["all"]["versus"][ref]
        lo, hi = item["limits"]
        return f"+{num(item['mean'], 3)} [{num(lo, 3)}, {num(hi, 3)}]"

    cold = paired("cold", "history_mean")
    later = paired("updated", "carry")
    second = page(
        2,
        t("예측", "Prediction"),
        h("처음 보는 사람에게 적용했을 때", "Holding out a whole person"),
        p(
            "젊고 활동적인 남성 12명이 세 조건으로 참여했다. 아침을 먹고 쉬거나(BR), 공복에 운동하거나(FE), 아침을 먹고 운동했다(BE). 이어 표식이 든 포도당 음료를 마셨다. 한 사람의 세 방문을 함께 빼고 나머지 11명으로 맞추는 검사를 12번 반복했다.",
            "Twelve active young men each had breakfast and rest (BR), fasted exercise (FE) and breakfast with exercise (BE) before a labelled drink. We held out all three visits of one person at a time and trained on the other eleven.",
        ),
        p(
            "아래 값은 혈장 표식의 평균 절대 오차(%p)다. 교체량은 총혈당을 유지하며 표식 없는 당이 새로 들어오고 같은 양이 섞여 빠지는 속도다. 훈련 자료에서 분당 0~5 mg/kg을 0.05씩 탐색했다.",
            "Both tables give plasma mean absolute error in percentage points. Exchange adds unmarked glucose and removes the same mass after mixing. Total glucose stays fixed. Training searched 0 to 5 mg/kg/min in steps of 0.05.",
        ),
        errors(
            "cold",
            [
                ("pooled", t("교체량 학습", "Fit exchange")),
                ("r2", t("교체량 2", "Fixed at 2")),
                ("history_mean", t("조건별 평균", "History mean")),
            ],
            t(
                "표 1. 개인 측정 없이 10~120분, 432개 값",
                "Table 1. No personal readings, 10–120 min, 432 values",
            ),
        ),
        p(
            f"매번 교체량 0을 골랐다. 조건별 평균 대비 오차 차이는 {cold}였다. 12명 중 5명에서만 오차가 줄었다.",
            f"Every fold chose zero. The paired difference versus the history mean was {cold}. Five of twelve men improved.",
        ),
        errors(
            "updated",
            [
                ("transport", t("잔차 전달", "Transport error")),
                ("offset", t("잔차 유지", "Keep offset")),
                ("regression", t("회귀", "Regression")),
                ("history_mean", t("조건별 평균", "History mean")),
                ("carry", t("30분 값 유지", "Carry reading")),
            ],
            t(
                "표 2. 30분에 한 번 측정한 뒤 40~120분, 324개 값",
                "Table 2. One reading at 30 min, 40–120 min, 324 targets",
            ),
        ),
        p(
            f"30분 오차가 혼합되며 줄어든다고 가정하면 30분 측정값을 그대로 둔 것보다 오차가 {later}만큼 컸다. 보정 예측에만 둔 상한은 큰 측정값에서 불리했다.",
            f"Letting the 30-minute error decay with mixing increased error by {later} versus carrying that reading forward. Only the corrected forecasts were capped, a disadvantage at high measurements.",
        ),
        p(
            "대괄호는 사람 단위 1만 번 재표집의 2.5·97.5백분위수다. 예측을 고정했고 훈련 집단이 겹친다. 네 가지 환산 모두 사전에 정한 두 기준을 통과하지 못했다.",
            "Brackets are percentiles 2.5 and 97.5 from 10,000 person-level resamples. Predictions were fixed and training sets overlap. Both advance criteria failed at all four prespecified conversions.",
            "note",
        ),
    )

    reach = data["reach_summary"]
    row = reach["overall"]["variable"]
    early = sum(v["center"]["visits_earlier"] for v in reach["histories"].values())
    floor = num(scale["error_floor"], 4)
    count = scale["readings"]
    med = num(row["median"])
    centers = []
    for code in ARMS:
        hist = reach["histories"][code]
        span = hist["center"]
        centers.append(
            [
                names[code],
                num(hist["mean_curve"]["center"]),
                num(span["earliest"]),
                num(span["latest"]),
                str(span["visits_earlier"]) + " / 12",
            ]
        )
    third = page(
        3,
        t("사후 분석", "Retrospective"),
        h("환산만 바꾸면 해결될까?", "How much can rescaling fix?"),
        p(
            "음료는 일반 포도당 73 g과 탄소 표식 포도당 2 g을 포함했다. 명목 몰 비율 2.584%에 모형의 경구 유래 비율을 곱했다. 이 방식은 혈장 몰 백분율 초과분(MPE)이 2.584%를 넘을 수 없다고 가정한다.",
            "The drink contained 73 g of ordinary glucose and 2 g of carbon-labelled glucose. Multiplying the model’s oral fraction by the nominal molar percentage gives a maximum plasma mole percent excess (MPE) of 2.584%.",
        ),
        p(
            f"관측값 432개 중 {count}개가 이를 넘었다. 상한을 넘긴 부분만 합쳐 432로 나눠도 평균 절대 오차는 최소 {floor}%p다. 원 논문의 그림 2F에도 약 4%가 나타난다. 음료의 측정 환산값이 없어 불일치 이유는 알 수 없다.",
            f"{count} of 432 readings exceeded that ceiling. The sum of the excesses divided by 432 already forces a mean absolute error of {floor} points. Published figure 2F also reaches about 4%. We lack a matched drink calibration to explain the gap.",
        ),
        h("방문마다 가장 유리한 조건을 허용했다", "Giving each visit its best case"),
        p(
            "한 방문 전체를 본 뒤 양의 환산 상수 C를 자유롭게 골랐다. 매분 교체량도 0~5 mg/kg/min에서 독립적으로 바꿨다. 모형의 음식 흡수와 총혈당은 고정했다. 가장 큰 절대 오차를 최소화하고 그 방문의 최고 관측값으로 나눴다.",
            "After seeing all readings we allowed any positive constant scale C per visit and any exchange from 0 to 5 mg/kg/min each minute. Absorption and total glucose stayed fixed. We minimized the largest absolute error and divided by the observed visit peak.",
        ),
        ranges(data, t, names),
        p(
            f"방문 36회의 중앙값은 {med}%였다. 교체량 하나를 고정해 고르면 14.68%였다. 변화 시점의 지표로 각 시각에 표식량을 곱해 합산한 뒤 표식량의 합으로 나눴다. {early}회에서 이 중심이 모형의 가장 이른 값보다도 빨랐다.",
            f"The median over 36 visits was {med}%, versus 14.68% for the best constant grid rate. To isolate timing we weighted each sampling time by its share of the total signal. In {early} visits this center came before its earliest possible model value.",
        ),
        table(
            [
                t("조건", "History"),
                t("실측 평균", "Mean curve"),
                t("최소", "Min"),
                t("최대", "Max"),
                t("더 빠름", "Earlier"),
            ],
            centers,
            t(
                "표 3. 시간 중심(분)과 모형보다 이른 방문 수",
                "Table 3. Time center (min) and visits before the feasible minimum",
            ),
        ),
    )

    front = data["frontier_summary"]["means"]
    headings = [
        t("조건", "Prior history"),
        t("10분 일치", "Exact"),
        t("중간", "Halfway"),
        t("균형", "Balanced"),
    ]
    rows = [[names[k], *(num(front[k][v]["max_later"], 3) for v in MODES[1:])] for k in ARMS]
    fourth = page(
        4,
        t("10분 제약", "First reading"),
        h("첫 평균에 더 가깝게 맞출 때의 비용", "The cost of a closer first match"),
        p(
            "이번에는 같은 조건의 12회 방문을 평균했다. 10분에는 s만큼 차이를 허용하고 나머지 11개 시각의 최대 절대 오차를 최소화했다. 이 계산은 첫 관측값을 보고 미래를 예측하는 실험과 구분해야 한다.",
            "Now average the 12 visits in a history. Allow an error of at most s at ten minutes. Minimize maximum absolute error at the eleven later times. This uses the whole curve retrospectively.",
        ),
        table(
            headings,
            rows,
            t(
                "표 4. 이후 11개 시각의 최소 최대 오차(%p)",
                "Table 4. Smallest possible later maximum error in points",
            ),
        ),
        p(
            "10분을 정확히 맞췄을 때 세 조건 모두 110분에 가장 큰 차이가 생겼다. 첫 시각과 이후의 최대 오차가 같아지는 균형점에서는 공복 운동의 최대 차이가 90분으로 옮겨 갔다.",
            "With an exact first match, all three maxima occur at 110 minutes. Where the first and worst later errors balance, the fasted exercise maximum moves to 90 minutes.",
        ),
        h("첫 시각이 이후 값을 제한하는 이유", "Why the first value constrains the rest"),
        p(
            "표식이 없는 상태에서 출발한다. 10분에 가능한 모형의 최대 경구 유래 비율을 b라 하자. 10분 평균 y₁에 오차 s 이내로 도달하려면 C ≥ (y₁ − s) / b가 필요하다.",
            "The label starts at zero. Let b be the largest possible oral fraction by minute ten. To come within s of the first observed mean y₁, the scale must satisfy C ≥ (y₁ − s) / b.",
        ),
        p(
            "그 뒤 교체량을 최대로 높여도 모형 표식 xⱼ는 cⱼ x₁ + dⱼ C 이상이다. 첫 항은 남은 표식, 둘째 항은 새로 들어온 표식이다. 두 계수는 양수다.",
            "Even at maximum exchange the later signal xⱼ is at least cⱼ x₁ + dⱼ C. The first term carries the earlier label and the second adds new input. Both coefficients are positive.",
        ),
        '<div class="formula"><b>xⱼ ≥ (cⱼ + dⱼ / b) (y₁ − s)</b></div>',
        p(
            "10분까지 추가 교체량을 0으로 두고 그 뒤 최대로 올리면 모든 시각에서 위 하한에 동시에 닿는다. 세 평균에서 균형점까지는 가장 큰 과소 추정이 가장 큰 과대 추정을 넘지 않았다. 따라서 이 경로가 표 4의 한계를 실제로 달성한다.",
            "Zero exchange through minute ten and maximum exchange thereafter attain the lower path at the smallest admissible C. For these means, up to balance, the worst undershoot never exceeds the worst overshoot. The path attains each bound in Table 4.",
        ),
        p(
            "개인별 환산과 교체가 달라도 전달 계수가 모두 같으면 평균에도 부등식이 성립한다. 사람마다 흡수 과정이 다르면 이 보장이 사라진다.",
            "Averaging preserves this inequality for different scales and exchange paths with common transfer maps. Individual absorption differences can break that guarantee.",
            "note",
        ),
    )
    sources = [
        link("https://doi.org/10.1152/ajpendo.00163.2018", "Edinburgh 외, 2018", "Edinburgh et al., 2018")
        + " · "
        + link("https://pmc.ncbi.nlm.nih.gov/articles/PMC6293167/#F0002", "그림 2F", "Figure 2F"),
        link(
            "https://doi.org/10.15125/bath-00608",
            "Edinburgh 외, University of Bath, 2019",
            "Edinburgh et al., University of Bath, 2019",
        )
        + " · "
        + link("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0", "CC BY 4.0"),
        " · ".join(
            [
                doc("ORAL_LABEL_PROTOCOL.md", "사전 계획", "Plan", trial["protocol"]),
                doc("ORAL_LABEL.md", "예측 결과", "Holdout"),
                doc("ORAL_REACH_PLAN.md", "후속 계획", "Follow-up plan", reach["plan"]),
                doc("ORAL_REACH.md", "오차 한계", "Derivation"),
                doc("ORAL_FRONTIER.md", "첫 시각 제약", "First tolerance"),
            ]
        ),
        " · ".join(
            [
                doc("oral_label_summary.json", "예측 요약", "Forecasts"),
                doc("oral_label_scale.json", "상한", "Ceilings"),
                doc("oral_reach_summary.json", "최적화", "Fits"),
                doc("oral_frontier_summary.json", "가능 경로", "Paths"),
            ]
        ),
    ]
    fifth = page(
        5,
        t("해석과 재현", "Interpretation"),
        h("무엇을 바꿔야 할까?", "What should change?"),
        p(
            "이 실험에서는 혈당이 같을 때 체내 교체량을 더 자유롭게 바꾸는 것만으로는 초기 상승과 이후의 평탄한 구간을 함께 재현하기 어려웠다. 측정 환산, 음료를 마신 시점, 위 배출, 장 흡수, 분포 공간, 개인차와 잡음은 여전히 가능한 설명이다.",
            "More freedom in turnover at fixed glucose did little to reconcile the early rise with the later plateau. Assay conversion, drink timing, gastric emptying, absorption, distribution, person-to-person variation and noise remain possible explanations.",
        ),
        p(
            "음료의 실제 표식 농도와 이른 시점의 혈장 측정이 함께 있는 다른 연구가 필요하다. 그 자료를 보기 전에 흡수식을 고정하고, 모형이 도달할 수 있는 범위와 단순 평균의 예측력을 함께 비교하는 것이 다음 검증이다.",
            "A useful next test would pair a measured drink calibration with early plasma samples in a separate study. Freeze the absorption rule before scoring. Compare both reachable shapes and predictive error against simple history averages.",
        ),
        h("시뮬레이터에서의 의미", "Reading the simulator"),
        p(
            "어떤 식사에 표식을 붙여 방광까지 따라간 양과, 식사를 통째로 빼고 다시 계산한 요당 차이는 서로 다른 질문에 답한다. 혈장 자료만으로 소변 속 특정 식품의 몫을 검증할 수 없다. 이번 결과로 기본값을 바꾸지 않았다.",
            "Tracing a mark into the bladder asks where glucose came from. Removing a meal and simulating the day again asks how total urinary glucose changed. Plasma alone cannot validate a food’s share of a urine sample. Defaults remain unchanged.",
            "note",
        ),
        h("자료와 재현", "Data and reproduction"),
        p(
            "기존 출현율 연구와 같은 자료를 썼다. 원본 표의 HH~HT 열에서 혈장 표식을 읽고 사람별 방문을 맞춰 집계했다. 공개한 요약에는 개인별 곡선이 없다. 45개 최적화와 첫 오차를 제한한 63개 계산을 별도의 분 단위 선형계획으로 대조했다.",
            "This reuses the prior appearance-rate study. We aligned visits and aggregated enrichment from columns HH–HT. Released summaries omit individual curves. Minute-level linear programs checked 45 optima and 63 additional first-tolerance constraints.",
        ),
        p(
            "세 조건 모두 같은 체중 76.3 kg의 가상 성인을 사용했다. 조건별 음식과 운동의 시점은 미리 고정했다. 표 1·2는 사전 기준으로 판정했다. 표 3의 후속 분석을 마친 뒤 표 4에서 첫 오차의 제약을 더 엄격하게 바꿨다. 계산에 필요한 요약 수치와 원자료의 사용 조건은 아래에 연결했다.",
            "All histories used one 76.3 kg simulated adult. Meal and exercise times were fixed before scoring. The links separate the initial decision rules from the later shape analysis. The tighter first-point tradeoff in Table 4 was explored after both.",
        ),
        '<div class="sources">' + "".join("<p>" + item + "</p>" for item in sources) + "</div>",
        '<div class="actions">'
        + link("../#world/label", "식사 표식 열기", "Trace a meal")
        + link("../#world/tubule", "세뇨관 보기", "Explore the tubule")
        + link("./", "연구 목록", "All drafts")
        + "</div>",
    )
    return f'<article lang="{lang}">' + first + second + third + fourth + fifth + "</article>"


def style():
    css = """
section:nth-child(2) tbody tr:nth-child(2) * {font-weight:400;color:var(--ink)}
section:nth-child(2) tbody tr:last-child * {font-weight:600;color:var(--green)}
.explorer{position:relative;margin:1.1rem auto 0}
.explorer input{position:absolute;opacity:0;width:1px;height:1px}
.choices{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:.35rem 0}
.choices+.choices{grid-template-columns:repeat(4,minmax(0,1fr))}
.choices label{text-align:center;cursor:pointer;display:grid;place-items:center;border-radius:5px;
  padding:7px 2px;font-size:.85rem;background:var(--wash);font-weight:bold}
.choices label:hover{box-shadow:0px 0px 0px 1px var(--green) inset}
.choice{display:none}
.choice svg{margin:.3rem auto 0;max-width:546px}
svg text{font-size:15px}
dl{display:grid;grid-template-columns:repeat(3,1fr);text-align:center;margin:.5rem 0 .8rem;
  background:#f5f8f9;padding:9px 0;border-block:1px solid var(--rule)}
dl div+div{border-left:1px solid var(--rule)}
dt{font-size:.85rem;color:var(--muted)}
dd{font-weight:600;margin:0;font-size:1.13rem;font-variant-numeric:tabular-nums}
.ranges{max-width:590px;margin:.95rem auto .55rem}
.sources{font-size:.9em;margin:.95rem 0}
@media screen and (max-width:525px){
  .choices label,dt{font-size:.77rem}
  .legend{gap:.85rem;font-size:.81rem}
  .folio{font-size:.71rem}
  .choices label{min-height:42px;overflow-wrap:anywhere}
  .choices+.choices{grid-template-columns:repeat(2,minmax(0,1fr))}
  .choice svg text{font-size:17px}
  .ranges svg text{font-size:16px}
  .ranges svg text.axis{font-size:15px}
}
@media print{
  .choices label{display:none;padding:.1rem}
  .choices{display:inline}
  .choices+.choices:before{content:'  /  '}
  .choices label:hover{box-shadow:none}
  .explorer .choice svg{max-width:520px}
  .legend{margin-top:.5rem}
  .ranges{max-width:523px}
  section:nth-child(3),section:nth-child(4){line-height:1.46}
  section:nth-child(5){font-size:1.08rem;line-height:1.58}
  section:nth-child(5) h2{margin-top:1.35rem}
}
"""
    for lang in ("ko", "en"):
        for key, values in (("arm", ARMS), ("fit", MODES)):
            for value in values:
                name = f"{lang}-{key}-{value}"
                label = f'~.choices label[for="{name}"]'
                css += f"#{name}:checked{label}{{background:var(--green);color:white}}\n"
                css += f"#{name}:focus-visible{label}{{outline:3px solid var(--rust);outline-offset:1px}}\n"
                css += f"@media print{{#{name}:checked{label}{{display:inline;background:white;color:var(--ink)}}}}\n"
        for arm in ARMS:
            for fit in MODES:
                css += (
                    f"#{lang}-arm-{arm}:checked~#{lang}-fit-{fit}:checked~.{arm}.{fit}{{display:block}}\n"
                )
    return css


def render():
    data = load()
    start = head("혈장 표식의 시간 변화 · Timing of oral glucose enrichment")
    start = start.replace("10.8pt", "12.55pt").replace("11.4pt", "13.55pt")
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
