"""Regenerate both editions of the next-hour PM2.5 study from two frozen reports."""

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
PAPER = ROOT.parents[1] / "docs/research/outdoor.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
DIGESTS = {
    "interval": "a6f7c71f0646a1c0faf160ef9857b5a2d0849f9e8ca5f078f5391eeb7633a281",
    "calendar": "c560b45071bec690db263ba21920ebe2e1a81e2154255dfe575350c2a6f50e90",
}


def load(root: Path = ROOT) -> dict:
    data = {}
    for name, digest in DIGESTS.items():
        raw = (root / f"outdoor_{name}_results.json").read_bytes()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError(f"Review revised {name} data before publishing")
        data[name] = json.loads(raw)
    if data["calendar"]["frozen_sha256"] != DIGESTS["interval"]:
        raise ValueError("Published coefficients changed")
    return data


def n(x, digits=3, sign=False):
    return format(x, ("+" if sign else "") + f",.{digits}f").replace("-", "−")


def pc(x, digits=2):
    return n(100 * x, digits) + "%"


def interval(item, key="weekly", digits=3):
    low, high = item[key]["interval"]
    return f"[{n(low, digits)}, {n(high, digits, True)}]"


def pair(label, a, b, metric):
    # Keep comparable linear scales across months, and across cities on page 1.
    if metric == "width":
        first, last = 0, 6
        value = f"{n(a, 2)} / {n(b, 2)}"
    else:
        first, last = (0.6, 1) if metric == "coverage" else (0, 1)
        value = f"{pc(a, 1)} / {pc(b, 1)}"
    if not (first <= a <= last and first <= b <= last):
        raise ValueError("Chart scale exceeded")
    u = 100 / (last - first)
    x, y = (a - first) * u, (b - first) * u
    style = (
        f"--a:{x:.4f}%;--b:{y:.4f}%;--lo:{min(x, y):.4f}%;"
        f"--span:{abs(x - y):.4f}%;--goal:{(0.8 - first) * u:.3f}%"
    )
    return (
        f'<div class="rank"><span>{label}</span>'
        f'<span aria-hidden="true" class="track paired {metric}" style="{style}">'
        '<i class="goal"></i><i class="line"></i><i class="dot"></i><i class="dot next"></i></span>'
        f"<strong>{value}</strong></div>"
    )


def chart(cal, lang, t):
    def radio(field, label):
        key = f"{lang}-{field}"
        checked = " checked" if field == "score" else ""
        return f'<input class="{field}" type="radio" id="{key}" name="{lang}-metric"{checked}><label for="{key}">{label}</label>'

    panels = []
    buttons = []
    for field, label in (
        ("score", t("점수 차이", "Score change")),
        ("coverage", t("포함률", "Coverage")),
        ("width", t("구간 폭", "Width")),
    ):
        buttons.append(radio(field, label))
        if field == "score":
            intro = t(
                "← 보정 후 개선　 /　 보정 후 악화 →",
                "← Better after update　 /　 Worse →",
            )
        elif field == "coverage":
            intro = t(
                "60%에서 100%까지 · 점선은 목표 80%", "60% to 100% · Dashed line at 80%"
            )
        else:
            intro = t("구간 폭 0 ~ 6 µg/m³", "Width from 0 to 6 µg/m³")
        rows = [f'<div class="plot {field}-panel"><small>{intro}</small>']
        if field != "score":
            rows.append(
                f'<div class="key"><b>○ {t("기존", "Original")}</b><b>■ {t("1월 보정", "January")}</b></div><div class="cal">'
            )
        for i, month in enumerate(cal["monthly"].values(), 2):
            name = t(
                str(i) + "월",
                ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][i - 1],
            )
            a, b = [month[ver]["spread"][field] for ver in ("original", "january")]
            if field == "score":
                change = b - a
                color = "good" if change < 0 else "bad"
                size = 50 * abs(change) / 0.75
                if size > 50:
                    raise ValueError("Score off axis")
                left = 50 - size if change < 0 else 50
                rows.append(
                    f'<div class="rank"><span>{name} <small>n = {month["n"]}</small></span>'
                    f'<span class="track" aria-hidden="true"><b class="{color}" style="--left:{left:.3f}%;--w:{size:.3f}%"></b></span>'
                    f'<strong class="{color}">{n(change, 3, True)}</strong></div>'
                )
            else:
                rows.append(pair(name, a, b, field))
        if field != "score":
            rows.append("</div>")
        rows.append("</div>")
        panels.append("\n".join(rows))
    return (
        '<figure class="chart">'
        + "\n".join(buttons + panels)
        + f"<figcaption>{t('그림 2. 서울 2024년. 구별 편차를 쓰는 모형의 1월 보정 전후를 예측 대상 월로 묶었다. 점수 막대 한쪽 끝은 0.75 µg/m³다.', 'Figure 2. Seoul in 2024. The spread model before and after January calibration, grouped by target month. Each half of the score axis spans 0.75 µg/m³.')}</figcaption></figure>"
    )


def article(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    first, cal = data["interval"], data["calendar"]
    kr, cn = first["seoul"], first["beijing"]
    test = cal["evaluation"]
    a, b = [test[key]["spread"] for key in ("original", "january")]
    contrasts = cal["january_spread_minus"]
    result = contrasts["original_spread"]
    misses = a["below"] + a["above"] - b["below"] - b["above"]
    names = {
        "fixed": t("고정 폭", "Fixed"),
        "history": t("최근 변화", "History"),
        "spread": t("변화 + 편차", "History + spread"),
    }
    parts = [f'<article lang="{lang}">']
    add = parts.append
    pages = [
        ("start", t("연구 초안", "Research draft")),
        ("calendar", t("월별 결과", "Month by month")),
        ("model", t("예측과 채점", "Model and score")),
        ("update", t("1월 보정", "January update")),
        ("transfer", t("다른 자료에 적용", "Transfer")),
        ("audit", t("데이터와 재현", "Data and replication")),
    ]

    def page(i, title):
        anchor, sub = pages[i - 1]
        tag = "h1" if i == 1 else "h2"
        add(
            f'<section id="{lang}-{anchor}"><header><b>Human Worldmodel　/　14</b><span>{sub}</span></header><{tag}>{title}</{tag}>'
        )

    def end(i):
        prev = pages[(i - 2) % len(pages)]
        nxt = pages[i % len(pages)]
        add(
            f'<footer><a href="#{lang}-{prev[0]}">← {prev[1]}</a><span>PM₂.₅　/　{i} · 6</span><a href="#{lang}-{nxt[0]}">{nxt[1]} →</a></footer></section>'
        )

    def p(ko, en):
        add(f"<p>{t(ko, en)}</p>")

    def h(ko, en):
        add(f"<h3>{t(ko, en)}</h3>")

    def scores(title, groups):
        rows = []
        for label, methods in groups:
            for k, z in methods.items():
                rows.append(
                    (
                        label + " · " + names[k],
                        n(z["score"]),
                        n(z["width"]),
                        pc(z["coverage"]),
                        n(z["below"], 0),
                        n(z["above"], 0),
                    )
                )
        add(
            table(
                title,
                [
                    t("모형", "Model"),
                    t("점수", "Score"),
                    t("폭", "Width"),
                    t("포함률", "Inside"),
                    t("미만", "Below"),
                    t("초과", "Above"),
                ],
                rows,
            )
        )

    page(
        1,
        t(
            "서울의 다음 한 시간, 초미세먼지를 얼마나 넓게 예측할까?",
            "How wide should Seoul’s next-hour PM₂.₅ range be?",
        ),
    )
    add(
        '<div class="meta">'
        + t(
            "관측 자료 재분석　·　AI 보조　·　미투고, 동료 심사 전",
            "Secondary analysis　·　AI assisted　·　No peer review or submission",
        )
        + "</div>"
    )
    add(
        '<p class="lead">'
        + t(
            "다음 한 시간의 실외 농도가 예측 범위 안에 다섯 번 중 네 번 들어오길 기대했다. 서울의 1월 자료로 폭을 넓히자 봄에는 점수가 좋아졌지만 늦여름부터는 손해가 났다.",
            "We aimed for a range that would contain four out of five next-hour outdoor readings. Widening it with January data helped in spring and cost points from late summer onward.",
        )
        + "</p>"
    )
    add('<div class="callouts">')
    add(
        f"<div>{t('예측 범위에 든 비율', 'Observed coverage')}<strong>{pc(a['coverage'], 1)} → {pc(b['coverage'], 1)}</strong><small>{t(f'서울 2024년 2~12월, 범위 밖 관측 {misses}건 감소', f'{misses} fewer misses in Seoul from February to December 2024')}</small></div>"
    )
    add(
        f"<div>{t('평균 구간 폭', 'Mean width')}<strong>{n(a['width'], 2)} → {n(b['width'], 2)}</strong><small>{t('단위 µg/m³. 폭이 넓을수록 점수에서 불리하다.', 'In µg/m³. Wider intervals carry a penalty.')}</small></div></div>"
    )
    p(
        f"같은 8,000시간을 비교했다. 구간 점수는 평균 {n(-result['difference'])} 낮아졌지만 주별 재표집 범위 {interval(result)}에 0이 포함됐다. 미리 정한 기준으로는 개선을 확인하지 못했다.",
        f"We compared the same 8,000 hours. Mean interval score fell by {n(-result['difference'])}, with a weekly resampling interval of {interval(result)}. It includes zero, so the result falls short of the planned criterion for improvement.",
    )
    h(
        "같은 모형도 관측 자료에 따라 달랐다",
        "The same model across three sets of observations",
    )
    add(
        f'<figure class="short"><div class="key"><b>○ {t("최근 변화", "History")}</b><b>■ {t("변화 + 편차", "History + spread")}</b><span>┊ {t("목표 80%", "80% target")}</span></div>'
    )
    for label, methods in [
        (t("서울 2020–23", "Seoul 2020–23"), kr["methods"]),
        (t("베이징 2013–17", "Beijing 2013–17"), cn["methods"]),
        (t("서울 2024", "Seoul 2024"), cal["full_year_original"]["original"]),
    ]:
        add(
            pair(
                label,
                methods["history"]["coverage"],
                methods["spread"]["coverage"],
                "year",
            )
        )
    add(
        "<figcaption>"
        + t(
            "그림 1. 1월 보정 전 모형의 포함률. 눈금은 0~100%다. 서울의 첫 자료는 일부 날짜만 포함한다. 베이징에서는 두 모형 모두 절반 이상의 관측을 놓쳤다.",
            "Figure 1. Coverage before January calibration on a 0–100% scale. The first Seoul archive contains selected dates. Both models missed more than half of the Beijing observations.",
        )
        + "</figcaption></figure>"
    )
    add(
        '<div class="jump">'
        + "".join(f'<a href="#{lang}-{k}">{v}</a>' for k, v in pages[1:])
        + f'<a href="../#world/home">{t("집에서 실험하기", "Try it at home")} ↗</a></div>'
    )
    end(1)

    page(
        2,
        t(
            "봄에 유리한 폭이 가을에는 넓었다",
            "A useful width in spring was costly in autumn",
        ),
    )
    p(
        "서울 25개 구의 시간별 자료로 다음 한 시간의 평균을 예측했다. 1월에 폭을 한 번 조정하고 2월부터 12월까지 그대로 두었다. 두 예측은 중심이 같다. 점수가 낮을수록 유리하다.",
        "We predicted the next city mean from hourly observations across 25 districts. A single width update in January stayed fixed for February through December. Both forecasts have the same centre. Lower scores are better.",
    )
    add(chart(cal, lang, t))
    for month, kor, eng in [("03", "3월", "March"), ("10", "10월", "October")]:
        row = cal["monthly"]["2024-" + month]
        u, v = [row[key]["spread"] for key in ("original", "january")]
        h(
            f"{kor}　{pc(u['coverage'], 1)} → {pc(v['coverage'], 1)}",
            f"{eng}　{pc(u['coverage'], 1)} → {pc(v['coverage'], 1)}",
        )
        p(
            f"평균 폭이 {n(u['width'], 2)}에서 {n(v['width'], 2)} µg/m³로 늘었다. "
            + (
                "큰 오차에서 줄어든 벌점이 추가로 지불한 폭의 비용보다 컸다."
                if month == "03"
                else "보정 전에도 목표인 80%를 넘었다. 폭이 늘어난 만큼 벌점을 줄이지 못했다."
            ),
            f"Average width rose from {n(u['width'], 2)} to {n(v['width'], 2)} µg/m³. "
            + (
                "The smaller penalties for large misses outweighed the added width."
                if month == "03"
                else "Coverage already exceeded 80%. The smaller penalties could no longer pay for the extra width."
            ),
        )
    add(
        '<p class="small">'
        + t(
            "7월 뒤 방향이 바뀐 것은 결과에서 발견한 패턴이다. 이 자료로 내년의 전환 날짜를 정할 수 없다.",
            "The change of sign after July emerged after inspection. It cannot select a switching date for the following year.",
        )
        + "</p>"
    )
    end(2)

    page(3, t("예측 범위에도 비용이 든다", "The price of a prediction range"))
    p(
        "실외 농도가 지금 20 µg/m³라고 하자. 다음 한 시간에 대해 18~22라고 답하면 폭은 4다. 실제로 25가 관측되면 위쪽으로 3만큼 빗나간다. 목표 포함률이 80%인 구간 점수는 이 거리에 10배의 벌점을 매긴다 [4].",
        "Suppose the latest outdoor reading is 20 µg/m³. A range of 18 to 22 for the next hour has width 4. An observation of 25 misses the upper limit by 3. At 80% nominal coverage the interval score charges ten times that distance [4].",
    )
    add(
        '<div class="summary"><b>'
        + t(
            "구간 점수 = 폭 + 10 × 범위 밖 거리",
            "Interval score = width + 10 × distance outside",
        )
        + "</b><p>"
        + t(
            "위 예에서는 4 + 10 × 3 = 34다. 14~26이라고 답했다면 12점이다. 실제값이 20이라면 좁은 쪽이 4점으로 이긴다.",
            "That gives 4 + 10 × 3 = 34. A range from 14 to 26 would score 12. Had the reading been 20, the narrower range would win with 4.",
        )
        + "</p></div>"
    )
    h("완료된 두 시간만 사용했다", "Two completed hours as input")
    add(
        '<div class="timeline">'
        + "".join(
            f"<span>{x}<small>{y}</small></span>"
            for x, y in [
                ("t − 1", t("이전 평균", "Previous mean")),
                ("t", t("평균, 보고율, 편차", "Mean, fraction, spread")),
                ("t + 1", t("나중에 공개할 평균", "Mean revealed later")),
            ]
        )
        + "</div>"
    )
    p(
        "현재 평균 m을 다음 시간의 중심으로 두었다. 직전 평균과의 차이는 d, 현재 보고한 관측소 비율은 a, 관측소 간 모집단 표준편차는 s다. 시간별 평균과 표준편차는 소수 둘째 자리까지 반올림했다.",
        "The current mean m supplies the next point prediction. The change since the last hour is d, the current reporting fraction is a and the population standard deviation across current monitors is s. Hourly means and spreads are rounded to two decimals.",
    )
    h(
        "모형별 반경을 따로 학습하고 보정했다",
        "Learning the scale and calibrating the radius",
    )
    p(
        "2018년 서울 2,311건으로 다음 절대오차에 1을 더한 값의 로그를 최소제곱법으로 학습했다. 최근 변화 모형의 입력은 아래와 같다. 편차 모형은 log(1 + s)를 하나 더 쓴다. 고정 폭의 척도는 항상 1이다.",
        "Ordinary least squares used 2,311 Seoul examples in 2018 to regress log of one plus the next absolute error on the history features below. The spread model appends log(1 + s). The fixed model always uses scale 1.",
    )
    add('<p class="formula">x = (1, log(1 + m), log(1 + |d|), d / (1 + |d|), a)</p>')
    p(
        "학습한 척도 exp(xβ)로 절대오차를 나누고 작은 순으로 정렬했다. 별도 보정 표본 n개에서 0.8(n + 1)을 올림한 순위의 값 q를 썼다. 반경은 q에 척도를 곱하고 하한은 0 이상으로 잘랐다. 2019년에는 957건 중 767번째, 2024년 1월에는 742건 중 595번째다.",
        "We sorted absolute errors divided by the fitted scale exp(xβ) and took the value q at one-based rank ⌈0.8(n + 1)⌉ in a separate set of n observations. The radius is q times scale, with the lower limit clipped at zero. This selects 767 of 957 in 2019 and 595 of 742 in January 2024.",
    )
    add(
        '<p class="small">'
        + t(
            "이 순위 규칙이 시간 의존성이 있는 새 자료에서 80%를 보장하지는 않는다.",
            "The rank rule gives no guarantee of 80% coverage under temporal dependence or distribution shift.",
        )
        + "</p>"
    )
    end(3)

    page(4, t("1월을 본 뒤 달라진 예측", "What changed after January?"))
    p(
        "첫 분석을 마친 뒤 별도 평가 계획을 공개했다. 2018년에 학습한 계수는 그대로 두고 각 모형의 q만 다시 구했다. 1월 경계를 넘는 세 시간 묶음 두 건은 보정과 평가에서 모두 제외했다 [3].",
        "After the first study we posted a separate calendar protocol. We kept the 2018 coefficients and updated only q for each model. Both triples that cross the January boundary were ineligible for calibration or evaluation [3].",
    )
    scores(
        t(
            "표 1. 2024년 2~12월 335일. 평균 절대오차 1.378 µg/m³.",
            "Table 1. February–December 2024, 335 days. Point MAE 1.378 µg/m³.",
        ),
        [
            (t("기존", "Original"), test["original"]),
            (t("1월", "January"), test["january"]),
        ],
    )
    p(
        "미만과 초과는 관측값이 하한보다 작거나 상한보다 큰 횟수다. 점수와 폭의 단위는 µg/m³다. 편차 모형은 두 경우 모두 전체 포함률이 사전에 정한 75~85%에 들었다.",
        "Below and above count observations outside each limit. Score and width use µg/m³. Both spread models met the planned 75–85% coverage check in aggregate.",
    )
    labels = [
        t("기존 편차", "Original spread"),
        t("1월 변화", "January history"),
        t("1월 고정", "January fixed"),
    ]
    add(
        table(
            t(
                "표 2. 1월 편차 모형에서 비교 모형을 뺀 점수 차이와 재표집 범위.",
                "Table 2. January spread minus each comparator, with resampling intervals.",
            ),
            [
                t("비교 모형", "Comparator"),
                t("차이", "Change"),
                t("7일", "7 days"),
                t("28일", "28 days"),
                t("개선일", "Days ahead"),
            ],
            [
                (
                    label,
                    n(row["difference"]),
                    interval(row),
                    interval(row, "longer", 6 if i == 1 else 3),
                    str(row["wins_days"]),
                )
                for i, (label, row) in enumerate(
                    zip(labels, contrasts.values(), strict=True)
                )
            ],
        )
    )
    p(
        "주 분석인 첫 줄은 평균 점수가 낮아져도 7일 구간의 상단이 0을 넘었다. 모든 구가 참여한 3,269건에서 점수 차이는 −0.115였다. 이차 비교에서 최근 변화에 편차를 더한 효과는 28일 단위로 묶으면 불확실했다.",
        "In the primary first row the score decreased but the weekly upper bound exceeded zero. The difference was −0.115 over 3,269 triples with all districts present. The secondary benefit versus January history became uncertain with four-week blocks.",
    )
    h("시간을 따로 섞지 않은 이유", "Why resample blocks of time?")
    p(
        "같은 대기 흐름에서 연속된 오차는 닮을 수 있다. 월요일 기준 7일 블록 49개를 쌍으로 1만 번 복원 추출했다. 같은 방식으로 28일 블록 13개를 썼다. 관측 시간 수로 가중한 차이의 2.5·97.5백분위다. 학습 변동과 이차 비교의 다중성은 반영하지 않았다.",
        "Successive errors may share weather patterns. We resampled 49 occupied Monday weeks with replacement in 10,000 paired draws, then repeated with 13 four-week blocks. We show percentiles 2.5 and 97.5 of hour-weighted differences. These omit refitting variability and multiplicity adjustment.",
    )
    end(4)

    page(
        5,
        t(
            "관측망이 바뀌면 얼마나 빗나갈까?",
            "When a lower score still misses the target",
        ),
    )
    p(
        "첫 실험에서는 구별 편차를 입력에 추가하면 점수가 낮아지는지 물었다. 2019년까지의 서울 자료로 모형을 정한 뒤 서울의 이후 자료와 베이징 자료에 같은 계수와 폭 배율을 적용했다. 베이징은 다른 시기의 도시 간 비교다.",
        "The first experiment asked whether adding spread would lower scores. We used Seoul data through 2019 to set coefficients and multipliers. We then froze both for later Seoul and for Beijing, an earlier time period in a different city.",
    )
    scores(
        t(
            "표 3. 2019년 보정만 사용. 점수와 폭은 µg/m³.",
            "Table 3. Original 2019 calibration. Score and width in µg/m³.",
        ),
        [(t("서울", "Seoul"), kr["methods"]), (t("베이징", "Beijing"), cn["methods"])],
    )
    h("서울 2020~2023년　·　1,237시간 [1]", "Seoul 2020–23　·　1,237 hours [1]")
    p(
        f"최근 변화 모형에 편차를 더한 점수 차이는 {n(kr['difference'], 4)}, 주별 범위는 {interval(kr, 'weekly', 4)}였다. 63일 중 33일에 더 나았다. 첫 자료의 날짜가 드물어 계절 전반의 성능은 알 수 없다. 점 예측의 평균 절대오차는 {n(kr['mae'])}였다.",
        f"The difference for spread minus history was {n(kr['difference'], 4)}, with weekly bounds {interval(kr, 'weekly', 4)}. Scores fell on 33 of 63 dates. Sparse dates limit seasonal inference. Point MAE was {n(kr['mae'])}.",
    )
    h("베이징 2013~2017년　·　30,579시간 [2]", "Beijing 2013–17　·　30,579 hours [2]")
    p(
        f"점수 차이는 {n(cn['difference'])} {interval(cn)}였다. 편차가 도움이 됐지만 관측값이 16,546번이나 범위를 벗어났다. 점 예측의 평균 절대오차는 {n(cn['mae'])}였다. 관측망, 오염 수준, 시기와 자료 수록 방식이 동시에 달라 원인을 나눌 수 없다.",
        f"The difference was {n(cn['difference'])} {interval(cn)}. Spread helped, yet 16,546 observations still fell outside the range. Point MAE reached {n(cn['mae'])}. Networks, pollution levels, periods and archive selection differ together, so their causes cannot be separated.",
    )
    h("서울 2024년 전체　·　8,744시간 [3]", "Seoul in all of 2024　·　8,744 hours [3]")
    y = cal["full_year_original"]
    p(
        f"기존 편차 모형의 점수는 {n(y['original']['spread']['score'])}, 포함률은 {pc(y['original']['spread']['coverage'])}였다. 점 예측의 평균 절대오차는 {n(y['mae'])}였다. 이 계산에는 1월 자료와 경계를 넘는 두 묶음이 들어가므로 1월 보정의 검증에서는 제외했다.",
        f"Original spread scored {n(y['original']['spread']['score'])}, with {pc(y['original']['spread']['coverage'])} coverage and {n(y['mae'])} point MAE. The annual summary includes January and two cross-boundary triples. It cannot test the January adjustment independently.",
    )
    end(5)

    page(
        6, t("관측소에서 집까지 남은 거리", "What the monitors cannot tell a household")
    )
    p(
        "이 실험의 대상은 실외 관측소의 시간 평균이다. 한 집 창밖 농도, 실내 유입량, 실제 흡입량이나 질병 위험은 측정하지 않았다. 확정 자료를 당시 즉시 받았다고 가정할 수도 없다. 집 시뮬레이터의 자동 제어는 바꾸지 않았다.",
        "The target is an hourly mean of outdoor monitors. The records do not measure the air outside a particular window, infiltration, personal intake or disease risk. Final readings may have arrived late. The household controller is unchanged.",
    )
    h("자료와 제외 기준", "Data and exclusions")
    p(
        "PM2.5 또는 PM10이 없거나 음수, 비유한 값인 경우와 PM2.5가 PM10보다 큰 경우를 제외했다. 서울은 최소 20개 구, 베이징은 12곳 중 10곳이 필요했다. 같은 해 연속 세 시간만 쓰고 누락은 채우지 않았다.",
        "We excluded missing, negative or nonfinite PM2.5 or PM10 and pairs where PM2.5 exceeded PM10. Seoul required at least 20 of 25 districts and Beijing 10 of 12 sites. We kept consecutive triples within each year, without imputation.",
    )
    p(
        "에어코리아 2024년 서울 도시대기 219,600건 중 6,025건은 결측, 460건은 크기 역전이었다. 현지 01~24시를 해당 날짜의 00~23시 시작 구간으로 정렬했다. 다른 엑셀 판독기로 다시 계산한 8,770시간의 평균, 구 수, 표준편차가 모두 일치했다.",
        "Seoul’s 219,600 urban station-hours in 2024 included 6,025 missing pairs and 460 inversions. Local labels 01–24 became slots starting at 00–23 on the printed date. A second workbook reader matched all 8,770 hourly means, counts and standard deviations.",
    )
    h("공개 자료와 방법", "Sources and method")
    add('<ol class="cites">')
    for title, link, description in [
        (
            "Kim et al. · Seoul, Mendeley Data v2",
            "https://doi.org/10.17632/3nh4pb398r.2",
            t(
                "2018~2023년 중 256일, CC BY 4.0. PM25 열 사용.",
                "256 dates from 2018–23, CC BY 4.0. PM25 column.",
            ),
        ),
        (
            "Song Chen · Beijing Multi-Site Air Quality, UCI, 2017",
            "https://doi.org/10.24432/c5rk5g",
            t(
                "CC BY 4.0. 관측소별 420,768건을 선별했다.",
                "CC BY 4.0. We screened 420,768 station-hours.",
            ),
        ),
        (
            t(
                "국립환경과학원·한국환경공단 · 에어코리아 최종확정자료",
                "NIER and Korea Environment Corporation · AirKorea",
            ),
            cal["source"]["page"],
            t(
                "2024년 12개 파일에서 서울 도시대기를 골랐다. 도로변은 제외했다.",
                "Twelve final 2024 files, urban Seoul only. Roadside sites excluded.",
            ),
        ),
        (
            "Gneiting & Raftery · JASA 102, 2007",
            "https://doi.org/10.1198/016214506000001437",
            "Strictly Proper Scoring Rules, Prediction, and Estimation.",
        ),
    ]:
        add(f'<li><a href="{link}">{escape(title)}</a>. {description}</li>')
    add("</ol>")
    h(
        "결과를 보기 전에 공개한 두 계획",
        "Two plans posted before their respective analyses",
    )
    for key, plan, study in [
        ("interval", "a1d6e76", "db2a8d1"),
        ("calendar", "19a1bcb", "b0063f6"),
    ]:
        label = (
            t("두 도시에서의 예측", "Transfer")
            if key == "interval"
            else t("2024년 서울", "Seoul calendar")
        )
        root = REPO + "/blob/"
        add(
            f'<p class="small">{label}　<a href="{root}{plan}/tools/evidence/OUTDOOR_{key.upper()}_PROTOCOL.md">{t("계획", "Plan")} {plan}</a>　<a href="{root}{study}/tools/evidence/OUTDOOR_{key.upper()}.md">{t("코드와 결과", "Results and code")} {study}</a></p>'
        )
    add(
        '<p class="small">'
        + t(
            "공개 저장소에 순서를 기록한 탐색 연구다. 별도 기관에 사전 등록하지 않았다. 향후에는 다른 연도에 최근 한 달씩 갱신하는 방법을 평가할 수 있다.",
            "This exploratory work has a public repository history and no external registration. A future test could use a rolling month on a separate year.",
        )
        + "</p>"
    )
    end(6)
    add("</article>")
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
        raise SystemExit("Regenerate the outdoor draft with --write")
