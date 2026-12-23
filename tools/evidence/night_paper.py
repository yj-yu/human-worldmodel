"""Render both editions of the sleep study from the four scored snapshots."""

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
PAPER = ROOT.parents[1] / "docs/research/night.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
REF = "581a6046416ba5a9e448457b552c8fd3dfb0e96c"
DIGESTS = {
    "night": "8a4d78d2a5d3ee21464d1e4b74cd6ee4d39d351768f15ca5c1f2921699580b59",
    "night_age": "f6d062db62bafba0d7eb34edc6656730c83d0875cbf9415708a7dfd9fdecdc2c",
    "night_gaps": "45ffc6292d170ca9648b509f5e413d86f8c8ba65580af386ac531d7061dff804",
    "night_mix": "5ed7aa8d55cf9f8322aace919b2fd77b2202e5b0bcca7e3531bb99f47aeb0918",
}


def load(root=ROOT):
    data = {}
    for name, expected in DIGESTS.items():
        raw = (root / (name + "_results.json")).read_bytes()
        if hashlib.sha256(raw).hexdigest() != expected:
            raise ValueError(f"Review revised {name} inputs")
        data[name] = json.loads(raw)
    return data


def n(x, digits=2, signed=False):
    return format(x, ("+" if signed else "") + f".{digits}f").replace("-", "−")


def ci(x, digits=3):
    return "[" + ", ".join(n(value, digits) for value in x) + "]"


def bar(label, x, maximum, kind="good", digits=2):
    if not 0 <= x <= maximum:
        raise ValueError("Bad bar scale")
    style = f"--x:0%;--w:{100 * x / maximum:.4f}%"
    return f'<div class="range-line {kind}"><b>{escape(label)}</b><span class="track" aria-hidden="true"><i class="bar" style="{style}"></i></span><strong>{n(x, digits)}</strong></div>'


def axis(start, step):
    labels = "".join(f"<span>{start + i * step:g}</span>" for i in range(5))
    return f'<div class="axis" aria-hidden="true">{labels}</div>'


# Run starts in the fixed seed-one browser demo from 145 through 185 min.
# A test regenerates both 80-epoch excerpts from the shipped weights.
DEMO = (
    (
        (290, 2),
        (315, 0),
        (316, 1),
        (317, 2),
        (321, 1),
        (325, 2),
        (339, 4),
        (351, 1),
        (354, 2),
    ),
    ((290, 2), (310, 0), (325, 1), (336, 2), (339, 4), (351, 0), (354, 1), (357, 2)),
)


def example():
    grid = [
        '<svg aria-hidden="true" viewBox="0 0 592 130" fill="none">',
        '<rect x="170" y="5" width="68" height="97" fill="#fce0c0"/>',
    ]
    for i, stage in enumerate(("W", "R", "1", "2")):
        y = 15 + 26 * i
        grid.append(
            f'<text x="0" y="{y + 4}">{stage}</text><path d="M34 {y}H578" stroke="#cedada"/>'
        )
    for j in range(5):
        x = 34 + 136 * j
        grid.append(
            f'<text x="{x - 13}" y="123">{145 + 10 * j}</text><path d="M{x} 5V102" stroke="#adbabc" stroke-width=".8"/>'
        )
    for i, row in enumerate(DEMO):
        path = ""
        for start, value in row:
            x = 34 + 6.8 * (start - 290)
            y = 13 + 26 * [0, 4, 1, 2].index(value) + i * 4
            path += f"H{x:.1f}V{y}" if path else f"M34 {y}"
        grid.append(
            f'<path class="{("a", "b")[i]}" stroke-width="2.5" d="{path}H578"/>'
        )
    return "".join(grid) + "</svg>"


def article(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    base, age, gaps, mix = (data[k] for k in DIGESTS)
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
            f'<section id="{lang}-{key}"><header><b>Human Worldmodel　/　17</b><span>{t(*caption)}</span></header><{tag}>{t(*title)}</{tag}>'
        )

    def end(i):
        add(
            f'<footer><a href="#{lang}-start">{t("잠든 뒤 여섯 시간", "Six hours of sleep")}</a><span>0{i}　/　07</span></footer></section>'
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

    home, hospital = t("가정", "Home"), t("병원", "Hospital")
    settings = [("home", home), ("hospital", hospital)]

    def effect(g, key="energy_minutes", scope="all"):
        return base[g][scope]["contrasts"]["memory_minus_duration"][key]

    def share(g, metric):
        b = base[g]["all"]["methods"]["duration"]
        return -100 * effect(g, metric)["difference"] / b[metric]

    def a_score(g, scope="all"):
        return age[g][scope]["scores"]["energy_minutes"]

    def mixture(g, scope="all", measure="energy_minutes"):
        return mix[g][scope]["scores"][measure]

    def reduction(g):
        return round(
            -100 * mixture(g)["random_minus_mixture"] / a_score(g)["assignment"]
        )

    setting = t("장소", "Setting")
    who = t("개선 인원", "Improved")
    match = t("나이 일치", "Matched")
    ignored = t("나이 제외", "No age")
    blind = t("분포만", "Mixture")
    random = t("무작위", "Random")
    measured = t("관측", "Observed")

    section(
        "start",
        ("연구 초안", "Research draft"),
        (
            "다음 30초를 잘 맞히면 여섯 시간도 닮을까?",
            "Does a better 30-second forecast make a better night?",
        ),
        True,
    )
    text(
        "수면 단계 생성 · Sleep-EDF Expanded · 2026년 12월 23일",
        "Sleep stage generation · Sleep-EDF Expanded · 23 December 2026",
        cls="eyebrow",
    )
    text(
        "단계가 이어진 시간을 쓰는 모형에 최근 이력을 더하자, 다음 단계의 예측 오차가 줄었다. 하지만 모형이 스스로 여섯 시간을 만들어 내게 하자, 병원에서 기록한 서파 수면의 절반 정도만 재현했다.",
        "Adding recent history to a duration model improved forecasts of the next stage. Left to generate six hours on its own, the same model produced only about half the slow-wave sleep recorded in hospital.",
        cls="lead",
    )
    add('<div class="cards">')
    for metric, ko, en in [
        ("log_loss", "다음 30초", "Next 30 seconds"),
        ("energy_minutes", "여섯 시간", "Six hours"),
    ]:
        x = share("hospital", metric)
        label = (
            t("로그 손실 감소", "Lower log loss")
            if metric == "log_loss"
            else t("에너지 점수 감소", "Lower energy score")
        )
        add(
            f"<div>{t(ko, en)}<strong>{n(x, 2)}%</strong><small>{label} · {hospital}</small></div>"
        )
    add("</div>")
    text(
        "감소율은 유지 시간 모형을 기준으로 계산했다. 두 점수는 서로 다른 과제를 평가한다.",
        "Reductions are relative to the Duration model. The scores evaluate different tasks.",
        cls="small",
    )
    heading("서파 수면을 몇 분으로 예측했을까?", "How many minutes of slow-wave sleep?")
    switch("setting", [("first", hospital), ("other", home)])
    for key, (g, label) in zip(("first", "other"), settings[::-1], strict=True):
        panels(key)
        z = age[g]["all"]["minutes"]["3+4"]
        for name, field in [
            (measured, "observed"),
            (ignored, "age_free"),
            (match, "matched"),
        ]:
            add(bar(name, z[field], 80, "bad" if field == "observed" else "good"))
        add(axis(0, 20))
        add("</div>")
    text(
        "그림 1 · 처음 6시간 중 서파 수면(3·4단계)의 평균 시간(분). 사람별로 밤을 평균했다. 예측도 기록이 있는 구간만 셌다. 나이는 결과를 본 뒤 추가로 시험했다.",
        "Figure 1 · Mean minutes in stages 3 and 4 over six hours. Each person counts once. Predictions use the same scored positions. We explored age after seeing the first results.",
        "figcaption",
    )
    add("</figure>")
    text(
        "병원에서 나이를 추가한 뒤에도 평균 약 25분을 놓쳤다. 모형에 개인의 나이를 알려 주는 이점도 비교 대상이 집단의 나이 분포까지 알고 있을 때 작아졌다.",
        "Adding age left a mean shortfall of about 25 min in hospital. The apparent value of knowing a person's age also shrank when the comparator knew the age distribution of the group.",
        cls="summary",
    )
    add(
        '<div class="jump">'
        + "".join(
            f'<a href="#{lang}-{k}">{t(ko, en)} ↘</a>'
            for k, ko, en in [
                ("sample", "설계", "Design"),
                ("generators", "결과", "Results"),
                ("gaps", "빈 구간", "Gaps"),
                ("cues", "나이", "Age"),
                ("mixture", "분포", "Mixtures"),
                ("sources", "재현", "Reproduce"),
            ]
        )
        + "</div>"
    )
    text(
        "AI 보조 분석 · 탐색적 연구 · 미투고 · 동료 심사 전 · 개인의 수면을 판독할 수 없음",
        "AI assisted · Exploratory study · No peer review or submission · Cannot measure personal sleep",
        cls="meta",
    )
    end(1)
    section(
        "sample",
        ("자료와 방법", "Data and methods"),
        (
            "실제 이력을 줄 때와 스스로 이어 갈 때",
            "Two ways to generate the next stage",
        ),
    )
    text(
        "공개된 수면 단계 판독과 소등 시각을 썼다. 가정 자료는 참가자 번호가 짝수인 사람에게서 학습하고 홀수인 사람으로 평가했다. 같은 모형으로 입면에 가벼운 어려움을 호소한 병원 참가자들의 위약 복용일도 평가했다.",
        "We used scored stages and lights-out times. Even-numbered home participants supplied training nights. Odd-numbered participants formed the home test. We applied the frozen models to placebo nights in hospital among people reporting mild difficulty falling asleep.",
    )
    add('<div class="timeline">')
    for desc, counts, unit in [
        (t("학습 · 가정", "Fit · home"), "40 / 77", "SC"),
        (home, "38 / 75", "SC"),
        (hospital, "22 / 22", "ST"),
    ]:
        add(f"<span>{desc}<small>{unit} · {counts}</small></span>")
    add("</div>")
    text(
        "사람 수 / 밤 수. SC는 Sleep Cassette, ST는 Sleep Telemetry다. 소등 후 처음 720구간 중 648개 이상에 판독이 있어야 포함했다. 학습 후보 78박 중 1박을 제외했다.",
        "People / nights. SC is Sleep Cassette and ST Sleep Telemetry. We required labels for at least 648 of 720 half minutes. One of 78 candidate training nights was excluded.",
        cls="small",
    )
    heading("① 실제 단계를 계속 알려 주기", "1. Supply the observed history")
    text(
        "소등 직전 W로 시작한다. 30초마다 실제 다음 단계에 준 확률의 음의 자연로그를 구한다. W, 1, 2, 3+4, REM은 옛 R&amp;K 판독 범주다. 빈 구간을 만나면 이력을 지우고 다음 관측으로 다시 시작한다. 그 첫 관측은 채점하지 않는다.",
        "Start awake (W) just before lights out. Score the negative natural log probability of the observed label every 30 s. Classes are W, 1, 2, 3+4 and REM from the original R&amp;K system. Gaps reset the history. The next observation restarts the model without being scored.",
    )
    heading("② 가상의 밤을 끝까지 생성하기", "2. Feed each model its own draws")
    text(
        "모형별로 같은 난수로 32,768박을 생성했다. 30분씩 12묶음에서 5단계별로 보낸 시간을 분으로 세면 한 밤이 숫자 60개가 된다. 실제 기록에서 비어 있는 위치는 모형에서도 뺐다.",
        "We generated 32,768 paths per method using common random numbers. Minutes in five stages within each of twelve half hours give 60 numbers per night. We omitted the same missing positions from the forecasts and the observations.",
    )
    text(
        "에너지 점수 = E‖X − y‖₂ − ½ E‖X − X′‖₂",
        "Energy score = E‖X − y‖₂ − ½ E‖X − X′‖₂",
        cls="formula",
    )
    text(
        "관측 y와 모의 X의 평균 거리에서, 독립적인 모의 두 개 사이 평균 거리의 절반을 뺀다. 두 번째 항은 겹치지 않는 쌍으로 추정했다. 낮을수록 좋다. 단위는 분이지만 틀린 구간을 합한 시간은 아니다. 밤별 점수를 사람별로 평균하고 장소별로 다시 평균했다.",
        "Subtract half the average distance between independent draws from the average distance to the observation y. Disjoint pairs estimate the second term. Lower is better. The unit is minutes, with no direct conversion to time mislabeled. We averaged nights within people, then people within settings.",
    )
    heading("학습과 비교", "Training and benchmarks")
    text(
        "학습에는 소등 후 최대 8시간, 유효한 전환 73,841개를 썼다. 경과 시간 모형은 15분마다 독립적인 단계 분포를 쓴다. 직전 단계 모형의 전이 확률에 유지 시간과 기억의 항을 더할 때는 벌점이 있는 로그 손실로 적합했다. GRU는 은닉 단위 12개로 72회 학습했다. 평가 전 모든 가중치를 고정했다.",
        "Training used up to eight hours per night and 73,841 targets. Clock draws independently in 15-minute bins. We fitted Duration and Memory as offsets to Chain using penalized log loss. The gated recurrent unit (GRU) had 12 hidden units and 72 updates. We froze all weights before evaluation.",
    )
    end(2)
    section(
        "generators",
        ("처음 정한 비교", "Planned comparisons"),
        ("어떤 이력을 기억해야 할까?", "How much history helps?"),
    )
    text(
        "직전 단계만 쓴 모형에 단계가 이어진 길이, 소등 후 경과 시간, 앞선 다른 단계를 더했다. 여기에 각 단계를 최근 얼마나 거쳤는지 2·15·60분 단위로 가중한 이력을 추가하는 것이 주된 비교다.",
        "Duration extends a last-stage model with run length, time since lights out and the previous distinct stage. The primary comparison adds exponentially fading stage histories with time constants of 2, 15 and 60 minutes.",
    )
    methods = [
        ("clock", t("경과 시간", "Clock")),
        ("chain", t("직전 단계", "Chain")),
        ("duration", t("유지 시간", "Duration")),
        ("memory", t("기억", "Memory")),
        ("recurrent", "GRU"),
    ]
    switch("generators", [("inside", hospital), ("outside", home)])
    for panel, (g, label) in zip(("inside", "outside"), settings[::-1], strict=True):
        panels(panel)
        values = base[g]["all"]["methods"]
        lines = []
        for m, name in methods:
            v = values[m]
            lines.append(
                (
                    name,
                    n(v["log_loss"], 5),
                    n(v["energy_minutes"], 3),
                    n(v["switch_crps"], 2),
                    n(v["switches"], 1),
                )
            )
        actual = n(v["actual_switches"], 1)
        add(
            table(
                label + t(" · 관측 전환 평균 ", " · Observed mean switches ") + actual,
                [
                    t("모형", "Model"),
                    t("로그 손실", "Log loss"),
                    t("에너지", "Energy"),
                    "CRPS",
                    t("전환 수", "Switches"),
                ],
                lines,
            )
        )
        add("</div>")
    text(
        "표 1 · 앞 세 점수는 작을수록 좋다. CRPS는 이웃한 판독 사이 전환 수를 절대 거리로 채점한다. 마지막 열은 모의 전환 횟수다.",
        "Table 1 · Lower is better for the first three columns of scores. CRPS uses absolute distance to score counts of adjacent stage changes. The last column gives the simulated mean.",
        "figcaption",
    )
    add("</figure>")

    def entry(g, m, short):
        x = effect(g, m)
        places = 5 if m == "log_loss" else 3
        return (
            short,
            n(x["difference"], places),
            ci(x["interval"], places),
            str(x["wins"]) + "/" + str(base[g]["all"]["people"]),
        )

    add(
        table(
            t(
                "기억 − 유지 시간 · 사람별 차이",
                "Memory − Duration · paired differences",
            ),
            [setting, t("차이", "Difference"), t("95% 구간", "95% interval"), who],
            [
                entry(g, m, label + " · " + tag)
                for g, label in settings
                for m, tag in [
                    ("log_loss", t("로그", "log")),
                    ("energy_minutes", t("에너지", "energy")),
                ]
            ],
        )
    )
    text(
        "사람을 5,000번 복원추출한 백분위 구간이다. 적합과 모의 오차는 반영하지 않는다. 에너지 차이의 모의 표준오차는 가정 0.027, 병원 0.026이다. 전환 수 점수 차이의 구간은 두 곳 모두 0을 포함했다.",
        "Percentile intervals use 5,000 participant resamples, excluding fit and simulation uncertainty. Monte Carlo SEs for energy differences were 0.027 at home and 0.026 in hospital. Both switch CRPS intervals included zero.",
        cls="small",
    )
    text(
        "직전 단계를 문맥으로 보강했을 때 에너지 점수가 가장 많이 개선됐다. 이력을 더한 뒤의 추가 개선은 두 곳 모두 1% 미만이었다. 신경망(GRU)의 평균 에너지가 가장 낮았다. 두 방식의 우열을 가리는 검정은 정하지 않았다.",
        "Duration made the larger gain over Chain. Memory added less than 1% in either setting. A neural benchmark (GRU) had the lowest mean energy scores. We specified no test of superiority between GRU and Memory.",
        cls="summary",
    )
    end(3)
    section(
        "gaps",
        ("사후 분석 · 결측", "Post hoc · missing labels"),
        ("빠진 구간을 어떻게 채워도 같을까?", "Could the gaps reverse the result?"),
    )
    text(
        "병원 기록 중 빈 구간이 전혀 없는 12명으로 한정하면 기억 모형의 에너지 점수가 더 좋은 사람은 5명뿐이었다. 사람을 그대로 두고, 비어 있는 구간에 무엇을 넣는지만 바꿔 보았다.",
        "Among the 12 fully scored hospital nights, Memory beat Duration on energy for only five people. We asked what could change if we kept everyone and varied only the labels in the gaps.",
        cls="lead",
    )
    lines = []
    for g, label in settings:
        z = gaps[g]["contrasts"]["memory_minus_duration"]
        v = effect(g, scope="complete")
        lines.append(
            (
                label,
                str(gaps[g]["missing"]),
                n(v["difference"], 3),
                n(z["masked"], 3),
                ci(z["completed"], 3),
            )
        )
    add(
        table(
            t(
                "표 2 · 기억 − 유지 시간, 에너지 점수",
                "Table 2 · Energy, Memory − Duration",
            ),
            [
                setting,
                t("빈 구간", "Gaps"),
                t("완전 기록", "Complete"),
                t("위치 제외", "Masked"),
                t("전부 채우기", "Fill all gaps"),
            ],
            lines,
        )
    )
    text(
        "완전 기록은 6시간을 다 판독한 밤만, 위치 제외는 전체 표본에서 판독된 부분만 썼다. 마지막 열은 전체 표본의 빈 구간을 모두 채웠을 때 가능한 두 끝값이다. 수치를 반올림했다.",
        "Complete uses fully scored nights only. Masked retains the whole cohort at observed positions. The final column gives the two attainable endpoints for that cohort after completing every half minute. Values are rounded.",
        cls="small",
    )
    heading("한밤중에 비어 있는 30초", "An unknown half minute")
    text(
        "모든 빈 구간에 다섯 단계 중 하나를 넣었다. 같은 완성 기록을 두 모형과 대조했다. 점수에는 30분 안의 단계별 횟수만 필요하다. 빈 구간이 m개라면 가능한 횟수 조합은 (m+4)개 중 4개를 고르는 수와 같다.",
        "We allowed any of five stages in each gap and scored both generators against the same completion. Only counts within each half hour matter. A block with m gaps has (m+4 choose 4) count vectors.",
    )
    text(
        "가장 큰 탐색에서는 한 밤에 4,953,375개 조합이 가능했다. 각 후보의 점수에 수학적 한계를 씌워 기존 끝값을 넘을 수 없는 것만 제외했다. 밤마다 따로 고른 끝값을 사람별로 평균한 뒤 전체 평균을 구했다.",
        "One night admitted 4,953,375 vectors. We bounded the distances to each and discarded only candidates unable to improve an attained endpoint. We could choose endpoints separately by night, then average within and across people.",
    )
    text(
        "두 장소 모두 차이의 방향은 바뀌지 않았다. 빈 구간을 여러 단계로 나눌 수 있게 넓혀 계산해도 병원에서 차이의 상한은 −0.133 이하다. 완전 기록만 고르는 순간 비교 대상도 달라진다.",
        "Neither difference could change sign. Even allowing fractional allocations of missing time, an independent upper bound in hospital is below −0.133. Restricting to complete records also changes the group being compared.",
        cls="summary",
    )
    text(
        "수치 탐색은 고정된 모의 경로에 한정된다. 한계는 확률 구간이 아니다. 움직임이나 미기록 구간에 하나의 정답이 있다고 가정할 필요는 없다.",
        "These bounds concern a fixed simulation bank and carry no confidence level. Movement or unrecorded time need not have a unique stage.",
        cls="small",
    )
    heading("그래도 남는 서파 수면 오차", "A shortfall under every completion")
    text(
        "병원에서 모든 빈 구간을 서파 수면으로 놓으면 전체 평균은 68.34분, 하나도 배정하지 않으면 65.64분이다. 모의 경로의 6시간을 모두 세면 기억 모형은 32.68분, 나이를 반영해도 41.11분이다. 첫 쪽의 그림은 판독된 위치만 세므로 값이 조금 다르다.",
        "In hospital, assigning all or none of the gaps to stages 3+4 yields 68.34 or 65.64 minutes. Counting every simulated position gives 32.68 minutes for Memory and 41.11 with age. Figure 1 uses only scored positions and so differs slightly.",
    )
    end(4)
    section(
        "cues",
        ("사후 분석 · 나이", "Post hoc · age"),
        ("개인의 나이와 집단의 나이 분포", "Whose age goes where?"),
    )
    text(
        "병원에서 서파 수면을 적게 생성한 것을 보고 나이 분포를 살폈다. 학습 참가자는 평균 58.5세, 병원 참가자는 40.2세였다. 병원에서는 7명이 학습 자료의 최저 연령인 25세보다 어렸다.",
        "After seeing the shortfall in hospital slow-wave sleep, we examined ages. Mean age was 58.5 years in training and 40.2 in hospital. Seven hospital participants were younger than the training minimum of 25.",
    )
    text(
        "25~95세로 범위를 제한하고 5세 단위로 반올림했다. 단계별로 나이 항을 하나 더해 원래 학습 자료로 다시 적합했다. 모형에 누구의 나이를 알릴지에 따라 세 가지 예측을 비교했다.",
        "We rounded ages to five years and clipped them to 25–95. We refitted Memory to the original training data with one age feature per current stage. We compared three uses of those ages.",
    )
    add("<ol>")
    for ko, en in [
        (
            "<b>일치</b>는 그 사람의 나이를 쓴다.",
            "<b>Matched</b> uses the participant’s own age.",
        ),
        (
            "<b>무작위</b>는 같은 집단에서 나이를 재배정한 뒤 채점한다. 본인도 포함해 모든 조합을 채점하고 평균했다.",
            "<b>Random</b> reassigns ages within a setting before scoring. We averaged scores over all recipient and donor combinations, including self.",
        ),
        (
            "<b>분포만</b>은 각 연령의 예측을 집단의 비율로 섞은 뒤 채점한다. 한 밤 동안 나이는 바뀌지 않는다.",
            "<b>Mixture</b> scores one predictive distribution that mixes ages in the group’s proportions. Each generated path uses one age throughout.",
        ),
    ]:
        text(ko, en, "li")
    add("</ol>")
    add(
        table(
            t(
                "표 3 · 여섯 시간 에너지 점수와 나이 정보",
                "Table 3 · Six-hour energy by access to age",
            ),
            [setting, ignored, match, random, blind],
            [
                (
                    label,
                    n(a_score(g)["age_free"], 3),
                    n(mixture(g)["matched"], 3),
                    n(mixture(g)["random"], 3),
                    n(mixture(g)["mixture"], 3),
                )
                for g, label in settings
            ],
        )
    )
    heading("먼저 섞는 것과 먼저 채점하는 것", "Why the order matters")
    text(
        "두 사람의 관측값이 0과 4이고 각자의 나이를 주면 정확히 맞힌다고 하자. 무작위 나이로 채점한 절대 오차는 평균 2다. 두 값에 절반씩 확률을 둔 분포는 관측과의 평균 거리가 2이고, 독립적으로 뽑은 두 값 사이 평균 거리도 2다. 에너지 점수는 2 − ½ × 2 = 1이다.",
        "Suppose two outcomes are 0 and 4, each predicted perfectly with the correct age. A random age scores 2 on average. A distribution placing half its mass at each point is 2 away from the observation on average. Its two independent draws are also 2 apart on average. Its energy score is 2 − ½ × 2 = 1.",
        cls="summary",
    )
    text(
        "두 방식 모두 집단의 나이 구성은 같다. 두 번째 방식은 누구의 나이를 써야 할지 모른다는 불확실성까지 나타낸다.",
        "The two controls use the same age composition. Only the mixture expresses uncertainty about which age to use.",
        cls="small",
    )
    heading("나이를 다시 배정해 보기", "Reassigning ages")
    text(
        "일치와 무작위의 에너지 점수 차이는 가정 −0.611, 병원 −0.389였다. 장소 안에서 19,999번 나이를 섞어 확인한 단측 p값은 0.00010과 0.01420이다. 나이와 기록이 무관할 때 서로 바꿀 수 있다고 가정한 탐색적 검정이다. 기록이 빈 위치도 이 가정에 영향을 줄 수 있다.",
        "Matched minus random energy was −0.611 at home and −0.389 in hospital. One-sided p values from 19,999 age permutations were 0.00010 and 0.01420. This exploratory test assumes exchangeability within settings under the null, including with respect to missingness.",
    )
    end(5)
    section(
        "mixture",
        ("사후 분석 · 비교 기준", "Post hoc · comparator"),
        ("개인 나이로 더 얻은 정보", "What does an individual age add?"),
    )
    text(
        f"연령 분포만 아는 모형을 기준으로 삼으면 나이 일치의 이점은 무작위 배정과 비교했을 때보다 가정에서 {reduction('home')}%, 병원에서 {reduction('hospital')}% 작아졌다.",
        f"Giving the comparator the group’s age distribution as a mixture reduced the apparent gain of matching by {reduction('home')}% at home and {reduction('hospital')}% in hospital relative to random assignment.",
        cls="lead",
    )
    heading(
        "나이를 맞춰서 줄어든 에너지 점수",
        "Reduction in energy score with a matched age",
    )
    switch(
        "advantages",
        [
            ("assign", t("두 집단 비교", "Compare settings")),
            ("blinded", t("모두 판독한 밤만", "Complete nights only")),
        ],
    )
    for panel, key in [("assign", "all"), ("blinded", "complete")]:
        panels(panel)
        for g, label in settings:
            z = mixture(g, key)
            for k, v in [(random, "random"), (blind, "mixture")]:
                add(
                    bar(
                        label + " · " + k,
                        z[v] - z["matched"],
                        0.8,
                        "bad" if k == random else "good",
                        3,
                    )
                )
        add(axis(0, 0.2))
        add("</div>")
    text(
        "그림 2 · 막대가 길수록 나이를 맞춘 모형의 이점이 크다. 무작위 비교는 나이의 일치 여부를 본다. 분포만 쓰는 비교는 나이를 모르는 예측에 개인 정보를 더하는 가치를 본다.",
        "Figure 2 · Longer bars favor matching. Random reassignment tests whether the pairing matters. The mixture asks how much an individual age adds to an anonymous forecast.",
        "figcaption",
    )
    add("</figure>")
    rows2 = []
    for g, label in settings:
        for scope, group in [
            ("all", t("전체", "all")),
            ("complete", t("완전", "full")),
            ("in_range", "25–95"),
        ]:
            data_row = mixture(g, scope)
            total = mix[g][scope]["people"]
            rows2.append(
                (
                    label + " · " + group,
                    n(data_row["matched_minus_mixture"], 3),
                    ci(data_row["interval"]),
                    f"{data_row['wins']}/{total}",
                )
            )
    add(
        table(
            t(
                "표 4 · 일치 − 분포만, 음수일 때 일치가 유리",
                "Table 4 · Matched − mixture, negative favors matching",
            ),
            [
                t("표본", "Sample"),
                t("차이", "Difference"),
                t("95% 구간", "95% interval"),
                who,
            ],
            rows2,
        )
    )
    text(
        "참가자를 다시 뽑을 때마다 나이 분포도 다시 계산했다. 완전 기록과 원래 나이가 25~95세인 표본은 각각 따로 제한했다. 병원에서는 세 구간 모두 0을 포함한다.",
        "We rebuilt age frequencies in each participant resample. Complete nights and original ages 25–95 are separate restrictions. All three hospital intervals include zero.",
        cls="small",
    )
    text(
        "실제 배포 환경의 나이 구성은 다를 수 있다. 나이에 따른 개인의 변화나 원인과 결과는 이 비교로 알 수 없다.",
        "A new population may have a different age distribution. This comparison cannot identify an individual aging trajectory or a causal effect.",
        cls="summary",
    )
    end(6)
    section(
        "sources",
        ("한계와 재현", "Limits and reproduction"),
        ("침실에서 볼 수 있는 것", "What the bedroom can show"),
    )
    text(
        "가정과 병원은 참가자 구성, 환경과 판독 관행이 다를 수 있다. 공개 자료를 재사용했고 나이 분석은 결과를 본 뒤 시작했다. 모형 학습은 한 번뿐이며 여러 비교를 보정하지 않았다. 다른 집단에서 다시 평가해야 한다.",
        "Participants, setting and scoring practices may differ between home and hospital. We reused public records and explored age after the initial results. We trained each model once and made multiple comparisons without adjustment. An independent cohort is needed.",
    )
    text(
        '<a href="../#world/night">침실 실험</a>을 열고 <b>여기서 B 깨우기</b>를 누른다. B가 5분 동안 깨어 있도록 하면 이후 이력이 달라진다. 128쌍에서 경로의 짝을 바꾸면 같은 사람의 변화처럼 보이는 값도 달라진다.',
        'Open the <a href="../#world/night">bedroom</a> and press <b>Wake B here</b>. Forcing B awake for five minutes changes its later history. In the 128 pairs, reassigning partners can change the apparent response within a pair.',
        cls="summary",
    )
    add('<figure class="signal-study">' + example())
    text(
        "그림 3 · 잠자리에 든 뒤 145~185분, 모의 경로 1. <b>실선 A</b>와 <b>점선 B</b>는 2단계에서 시작한다. 155~160분에 B를 W로 고정했다. B는 162.5분에 1단계로 내려간다. R은 REM이다.",
        "Figure 3 · Simulated minutes 145–185, seed 1. <b>Solid A</b> and <b>dashed B</b> begin in stage 2. B is held awake (W) from 155 to 160 min and reaches stage 1 at 162.5. R denotes REM.",
        "figcaption",
    )
    add("</figure>")
    text(
        "이 실험으로 누군가를 실제로 깨웠을 때의 반응을 예측할 수 없다. 압력, 조명이나 카페인은 단계 예측에 들어가지 않는다. 수면 측정과 진단에 쓸 수 없다.",
        "We did not test the effect of waking anyone. Pressure, light and caffeine do not drive the stages. These simulations cannot measure sleep or support diagnosis.",
    )
    heading("자료와 선행 연구", "Data and related work")
    add('<ol class="cites">')
    for doi, title, ko, en in [
        (
            "10.13026/C2X676",
            "Kemp et al. · PhysioNet, 2018",
            "Sleep-EDF Expanded 1.0.0의 단계 판독과 소등 시각, 나이. ODC-By 1.0",
            "Sleep-EDF Expanded 1.0.0. Stage labels, lights out and ages. ODC-By 1.0",
        ),
        (
            "10.1067/mcp.2000.108669",
            "Karlsson et al., 2000",
            "밤의 시각과 전환 이후 시간",
            "Time of night and time since transition",
        ),
        (
            "10.1111/j.1365-2869.2011.00937.x",
            "Bianchi et al., 2012",
            "유지 시간과 숨은 상태",
            "Durations and hidden states",
        ),
        (
            "10.1088/1361-6579/aad900",
            "Kishi et al., 2018",
            "단계 전환의 모의와 REM 주기",
            "Simulated transitions and REM cycles",
        ),
        (
            "10.1093/sleep/27.7.1255",
            "Ohayon et al., 2004",
            "나이와 수면의 메타분석",
            "Age and sleep meta-analysis",
        ),
        (
            "10.1198/016214506000001437",
            "Gneiting &amp; Raftery, 2007",
            "확률 예측과 에너지 점수",
            "Probabilistic forecasts and energy score",
        ),
    ]:
        add(f'<li><a href="https://doi.org/{doi}">{title}</a>. {t(ko, en)}.</li>')
    add("</ol>")
    heading("검증 기록", "Audit trail")
    audit = (
        t("기본 계획 ", "Initial plan ")
        + commit("d3eacd3575eaf4dbeeabfc5ee98df5644b0344eb")
        + t(", 적합 ", ", fit ")
        + commit(base["frozen"])
        + t(", 나이 적합 ", ", age fit ")
        + commit(age["fit"])
        + t(", 추가 검증 ", ", sensitivity ")
        + commit(REF)
        + t(". 정식 사전 등록은 하지 않았다.", ". No formal preregistration.")
    )
    text(audit, audit, cls="small")
    docs = [
        ("NIGHT.md", "재현 절차", "Reproduction"),
        ("NIGHT_AGE.md", "나이 재배정", "Age reassignment"),
        ("NIGHT_GAPS.md", "결측 한계와 증명", "Bounds and proof"),
        ("NIGHT_MIX.md", "연령 혼합 계산", "Mixture analysis"),
    ]
    add(
        '<p class="small">'
        + " · ".join(ref(file, t(ko, en)) for file, ko, en in docs)
        + "</p>"
    )
    end(7)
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
        raise SystemExit("Regenerate the night draft with --write")
