"""Regenerate the two wrist PPG editions from the released aggregate files."""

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
PAPER = ROOT.parents[1] / "docs/research/wrist.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
DIGESTS = {
    "limits": "a5255c396e2c26ae9a564b78d6fca4804508a7897fe13312aaf85bdb2c0ebf17",
    "exercise": "bffb33ffa275ae509197a8c242738b0a92293cb2d885c4ac11d71400ccb14548",
    "fit": "4e21f5b83fc09bfcc11e302eb64b0919db8d3109a5901d6d0cf1ac2c002c0ea7",
    "daily": "785b275f3c6a61a94df224c6e5e483a17bac5f51177e3e5243b93866f86afeb3",
}


def load(root: Path = ROOT) -> dict:
    data = {}
    for name, digest in DIGESTS.items():
        raw = (root / f"optical_{name}.json").read_bytes()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError(f"Review revised {name} data before publishing")
        data[name] = json.loads(raw)
    if data["daily"]["fit_sha256"] != DIGESTS["fit"]:
        raise ValueError("Different selection model in external evaluation")
    return data


def n(value, signed=False, digits=2):
    return format(value, ("+" if signed else "") + f",.{digits}f").replace("-", "−")


def pct(value):
    return n(value * 100) + "%"


def interval(x):
    return "[" + ", ".join(n(z, True) for z in x["interval"]) + "]"


def rank(label, diff, scale, bounds=None):
    """Signed difference on a fixed symmetric axis, with optional whiskers."""
    low, high = bounds or (min(0, diff), max(0, diff))
    if not -scale <= low <= diff <= high <= scale:
        raise ValueError("Check chart scale or bounds")
    width = 50 / scale
    color = "bad" if diff > 0 else "good"
    style = f"--left:{50 + width * low:.5f}%;--width:{width * (high - low):.5f}%;--at:{50 + width * diff:.5f}%"
    point = "<em></em>" if bounds else ""
    return (
        f'<div class="rank"><span>{escape(label)}</span>'
        f'<span aria-hidden="true" class="track {color}" style="{style}"><i></i>{point}</span>'
        f'<strong class="{color}">{n(diff, True, 3 if abs(diff) < 0.005 else 2)}</strong></div>'
    )


def axis(scale):
    return f'<div class="axis" aria-hidden="true"><b>−{scale}</b><b>0</b><b>+{scale}</b></div>'


def article(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    x = data["daily"]
    inside = data["exercise"]["shifts"]
    dev = inside["0"]
    fit = data["fit"]
    paired = x["contrasts"]
    primary = paired["learned_minus_optical"]
    fixed = paired["discount_minus_optical"]
    parts = [f'<article lang="{lang}">']
    add = parts.append
    names = {
        "optical": t("맥파", "Optical"),
        "discount": t("보정", "Discount"),
        "learned": t("학습", "Learned"),
        "constant": t("중앙값", "Median"),
    }
    activities = [
        ("sitting", t("앉기", "Sitting")),
        ("working", t("업무", "Working")),
        ("driving", t("운전", "Driving")),
        ("lunch", t("점심시간", "Lunch break")),
        ("transition", t("활동 전환", "Transition")),
        ("walking", t("걷기", "Walking")),
        ("cycling", t("자전거", "Cycling")),
        ("table_soccer", t("테이블 축구", "Table soccer")),
        ("stairs", t("계단", "Stairs")),
    ]
    pages = [
        ("start", t("연구 초안", "Research draft")),
        ("activity", t("활동별 오차", "Activities")),
        ("methods", t("추정 방법", "Methods")),
        ("samples", t("평가 설계", "Design")),
        ("results", t("전체 결과", "Results")),
        ("audit", t("해석과 재현", "Replication")),
    ]

    def page(i, title):
        anchor, sub = pages[i - 1]
        tag = "h1" if i == 1 else "h2"
        add(
            f'<section id="{lang}-{anchor}"><header><b>Human Worldmodel　/　15</b><span>{sub}</span></header><{tag}>{title}</{tag}>'
        )

    def end(i):
        prev = pages[(i - 2) % len(pages)]
        nxt = pages[i % len(pages)]
        add(
            f'<footer><a href="#{lang}-{prev[0]}">← {prev[1]}</a><span>PPG　/　{i} · 6</span><a href="#{lang}-{nxt[0]}">{nxt[1]} →</a></footer></section>'
        )

    def p(ko, en):
        add(f"<p>{t(ko, en)}</p>")

    def h(ko, en):
        add(f"<h3>{t(ko, en)}</h3>")

    def label(pair):
        return " − ".join(names[k] for k in pair.split("_minus_"))

    def compare(key):
        r = paired[key]
        return (
            label(key),
            n(r["difference"], True),
            interval(r),
            str(r["improved"]) + "/" + str(x["people"]),
        )

    page(
        1,
        t(
            "손목이 흔들릴 때, 어떤 맥박을 믿을까?",
            "Which pulse can we trust on a moving wrist?",
        ),
    )
    add(
        '<div class="meta">'
        + t(
            "공개 자료 재분석　·　AI 보조　·　미투고, 동료 심사 전",
            "Secondary analysis　·　AI assisted　·　No peer review or submission",
        )
        + "</div>"
    )
    add(
        '<p class="lead">'
        + t(
            "손목으로 잰 맥파에는 심장 박동과 손의 움직임이 함께 나타난다. 운동 자료로 언제 흔들림을 줄여야 하는지 학습했지만, 별도의 일상생활 기록에서 평균 오차가 늘었다.",
            "A wrist pulse signal can pick up both a heartbeat and a moving hand. A rule trained on exercise data to decide when to discount motion increased average error on separate everyday recordings.",
        )
        + "</p>"
    )
    add('<div class="callouts">')
    for tag, item in [
        (t("학습 − 맥파", "Learned − optical"), primary),
        (t("보정 − 맥파", "Discount − optical"), fixed),
    ]:
        add(
            f"<div>{tag}<strong>{n(item['difference'], True)} bpm</strong><small>95% {interval(item)}</small></div>"
        )
    add("</div>")
    p(
        "참여자 15명의 일상생활 중 손목 맥파로 8초 동안의 심박수를 추정하고 같은 구간의 심전도 기준값과 비교했다. 맥파는 가장 강한 주파수를 택한다. 보정은 가속도와 겹치는 주파수의 비중을 매번 낮춘다. 학습은 두 방식 중 하나를 고른다.",
        "For 15 people we estimated heart rate from eight seconds of wrist data and compared it with an ECG reference over the same interval. Optical picks the strongest peak. Discount always penalizes frequencies shared with acceleration. Learned chooses between them.",
    )
    add('<figure class="dotline"><div class="plot">' + axis(4))
    for key, z in paired.items():
        add(rank(label(key), z["difference"], 4, z["interval"]))
    add(
        "</div><figcaption>"
        + t(
            "그림 1. 개인별 평균 절대오차의 차이와 95% 부트스트랩 구간. 0 왼쪽이면 앞 방식이 유리하다. 단위는 분당 박동 수(bpm).",
            "Figure 1. Paired differences in mean absolute error (MAE) with 95% bootstrap intervals. Left of zero favours the first method. Units are beats per minute (bpm).",
        )
        + "</figcaption></figure>"
    )
    p(
        "사전에 정한 첫 비교에서 학습으로 오차가 줄어든 사람은 4명뿐이었다. 보정을 항상 적용하면 10명이 개선됐지만 앉아 있을 때는 평균 오차가 커졌다. 이 결과를 개인의 시계 정확도로 해석할 수 없다.",
        "Only four people improved with learning in the planned first comparison. Always discounting helped ten people overall but increased mean error while seated. These results cannot establish the accuracy of a personal watch.",
    )
    add(
        '<div class="jump">'
        + "".join(f'<a href="#{lang}-{k}">{title} ↓</a>' for k, title in pages[1:])
        + "</div>"
    )
    add(
        '<div class="summary"><p>'
        + t(
            '두 후보 모두 심전도에서 10 bpm 넘게 벗어난 구간은 일상에서 얼마나 자주 나올까? <a href="#ko-audit">사후 분석에서 두 후보로 가능한 최저 오차를 계산했다.</a>',
            'How often did both estimates miss by over 10 bpm in daily life? <a href="#en-audit">A post hoc calculation bounds the best possible choice.</a>',
        )
        + "</p></div>"
    )
    end(1)

    def activity_mae(activity, key):
        return x["activities"][activity]["methods"][key]["mae"]

    def pair(activity, a, b):
        return activity_mae(activity, a) - activity_mae(activity, b)

    page(
        2,
        t(
            "걷기와 앉기에서 효과가 갈린다",
            "Walking and sitting pull in opposite directions",
        ),
    )
    p(
        f"보정을 적용하자 걷기 오차는 {n(activity_mae('walking', 'optical'))}에서 {n(activity_mae('walking', 'discount'))} bpm으로 줄고 앉기 오차는 {n(activity_mae('sitting', 'optical'))}에서 {n(activity_mae('sitting', 'discount'))} bpm으로 늘었다. 웹에서는 비교할 두 방식을 고를 수 있다.",
        f"With discounting, walking MAE fell from {n(activity_mae('walking', 'optical'))} to {n(activity_mae('walking', 'discount'))} bpm. Seated MAE rose from {n(activity_mae('sitting', 'optical'))} to {n(activity_mae('sitting', 'discount'))} bpm. The chart compares pairs of methods.",
    )
    add('<figure class="chart">')
    fields = [
        ("fixed", "discount_minus_optical"),
        ("learn", "learned_minus_optical"),
        ("choice", "learned_minus_discount"),
    ]
    for field, key in fields:
        checked = " checked" if field == "fixed" else ""
        add(
            f'<input id="{lang}-{field}" name="{lang}-pair" type="radio" class="{field}"{checked}><label for="{lang}-{field}">{label(key)}</label>'
        )
    for field, key in fields:
        a, b = key.split("_minus_")
        add(f'<div class="plot {field}-panel"><b>{label(key)}　·　bpm</b>')
        add(
            '<div class="hint"><span>← '
            + t("오차 감소", "Lower MAE")
            + "</span><span>"
            + t("오차 증가", "Higher MAE")
            + " →</span></div>"
        )
        add(axis(8))
        for activity, name in activities:
            add(rank(name, pair(activity, a, b), 8))
        add("</div>")
    add(
        "<figcaption>"
        + t(
            "그림 2. 같은 활동에서 두 방식의 평균 절대오차를 뺀 값. 반올림 전 값을 사용했다. 각 줄은 참여자에게 같은 가중치를 준다.",
            "Figure 2. Within-activity difference of MAEs, computed before rounding. Each person contributing to a row receives equal weight.",
        )
        + "</figcaption></figure>"
    )
    h("누가 어떤 활동에 참여했나?", "Who contributed to each activity?")
    add(
        '<p class="small">'
        + "　·　".join(
            f"{name} {x['activities'][a]['people']}/{x['activities'][a]['windows']:,}"
            for a, name in activities
        )
        + "</p>"
    )
    p(
        "위 수는 사람 수와 구간 수다. 각 구간의 4초 지점에 기록된 활동으로 나눴다. 활동 전환 중인 구간도 포함했다. 참가자, 신호 품질, 실제 심박수가 활동마다 달라질 수 있어 원인이나 개인별 규칙을 알 수 없다.",
        "Counts show people/windows. We used the activity at second four and kept transitions. Participants, signal quality and heart rate can vary across activities. This descriptive breakdown cannot identify a cause or a rule for an individual.",
    )
    end(2)

    page(3, t("두 주파수 사이에서 고르는 법", "Choosing between two peaks"))
    p(
        "손목에 빛을 비추면 맥박에 따라 반사광이 달라진다. 센서가 움직여도 반사광이 변할 수 있다. 가속도 신호는 움직임의 단서가 된다. 하지만 걸음과 맥박의 주기가 비슷할 때 같은 주파수를 억제하면 맥박도 약해질 수 있다.",
        "Light reflected from the wrist varies with the pulse. Sensor motion can also change the light reaching the detector. Acceleration offers a clue to motion, yet discounting a cadence close to the pulse may weaken the very peak we need.",
    )
    h("1　같은 시간과 주파수 축", "1　A common time and frequency scale")
    p(
        "채널별로 연속 표본을 묶어 평균한 뒤 32 Hz의 256개 값에서 절편과 직선 추세를 제거했다. 대칭형 Hann 창을 곱하고 푸리에 변환 길이를 1,920으로 두었다. 40~210 bpm을 1씩 살폈다. 8초 기록의 기본 주파수 간격은 7.5 bpm이므로 촘촘한 격자만으로 인접 박동을 구별할 수는 없다.",
        "We block-averaged each channel to 256 samples at 32 Hz, removed an intercept and linear trend, applied a symmetric Hann taper and took a 1,920-point Fourier transform. We searched 40–210 bpm in steps of one. Interpolation does not overcome the native 7.5 bpm spacing of eight seconds of data.",
    )
    p(
        "맥파 전력을 대역 내 최댓값으로 나눈 값을 P라 한다. 가속도는 세 축의 전력을 더한 후 같은 방식으로 나눠 A를 얻었다. 가속도 전력이 모두 0이면 A도 0이다. 동점이면 낮은 주파수를 택했다.",
        "We divided optical power by its band maximum to obtain P. We summed power over three acceleration axes before normalizing to obtain A. A is zero for a flat acceleration spectrum. Ties go to the lower frequency.",
    )
    add(
        '<div class="formula"><b>'
        + names["optical"]
        + "</b>　u = argmax P　　<b>"
        + names["discount"]
        + "</b>　v = argmax [P / (1 + 9A)]</div>"
    )
    h("2　학습으로 고르는 시점", "2　When the selector can switch")
    p(
        "두 값이 5 bpm 넘게 떨어진 운동 구간 1,872개로 선형 회귀식을 맞췄다. 목표값은 |u − 심전도| − |v − 심전도|다. 평가할 때도 5 bpm 넘게 떨어지고 예상 이득이 양수일 때만 v로 바꿨다.",
        "On 1,872 exercise windows with |u − v| above 5 bpm, we regressed the gain |u − ECG| − |v − ECG| on seven features. At evaluation we switched to v only if the same separation rule held and predicted gain was positive.",
    )
    p(
        "입력은 P(v), A(u), A(v), (v − u)/170과 그 절댓값, 각 신호에서 최고점 ±5 bpm의 전력 비율이다. 훈련 자료에서 표준화하고 가중 평균 제곱오차에 기울기 제곱합의 0.1배를 더해 최소화했다. 절편은 그대로 뒀다.",
        "Inputs were P(v), A(u), A(v), (v − u)/170, its magnitude and each spectrum’s power fraction within 5 bpm of its maximum. We standardized on training data and minimized weighted mean squared error plus 0.1 times the sum of squared slopes. The intercept was unpenalized.",
    )
    h(
        "3　두 후보로 충분한가?　·　사후 분석",
        "3　Are two candidates enough?　·　Post hoc",
    )
    p(
        "심전도 정답 y를 본 뒤 각 구간에서 두 값 중 더 가까운 쪽을 골랐다. 어떤 방식으로 결정해도 두 후보만 허용하면 이보다 작은 오차를 낼 수 없다. 이는 같은 자료에서 계산한 한계이며 실제 예측에는 쓸 수 없다.",
        "After seeing the ECG reference y we chose the nearer candidate in each window. Any choice confined to these two values must have at least this much error. This is an in-sample lower bound that requires the answers.",
    )
    add('<div class="formula">q ∈ {u, v}　⇒　|q − y| ≥ min( |u − y|, |v − y| )</div>')
    end(3)

    page(
        4, t("사람과 자료를 나눠 평가했다", "Separate people, then a separate dataset")
    )
    add('<div class="timeline">')
    for title, note in [
        (
            t("운동 자료 [1, 2]", "Exercise [1, 2]"),
            t("8명 · 기록 19건", "8 people · 19 records"),
        ),
        (t("계수 확정", "Freeze"), "9c79c95"),
        (
            t("일상 자료 [3, 4]", "Daily [3, 4]"),
            t("15명 · 64,697구간", "15 people · 64,697 windows"),
        ),
    ]:
        add(f"<span>{title}<small>{note}</small></span>")
    add("</div>")
    h("심전도와 맥파를 어떻게 맞췄나?", "How did we align ECG and pulse?")
    p(
        "두 자료 모두 0초부터 2초 간격으로 8초씩 나눴다. 운동 자료는 맥파와 가속도 모두 256 Hz다. 심전도 R파가 적어도 세 번 있는 구간에서 첫 R파와 마지막 R파 사이에 완성된 박동 간격 수를 걸린 분으로 나눴다. 한 개의 메모를 제외해 11,388개 R파를 확인했다. 총 3,332구간 중 센서 결측 12개를 뺐다.",
        "In both sources eight-second windows began at zero and advanced by two seconds. Exercise optical and acceleration data were sampled at 256 Hz. With at least three ECG R peaks we divided the count of complete intervals by minutes from first to last peak. Excluding one note left 11,388 peaks. Twelve of 3,332 windows lacked sensor samples.",
    )
    c = x["clock_check"]
    p(
        f"일상 자료는 맥파 64 Hz, 가속도 32 Hz다. 공개된 6번 참여자 자료도 모두 썼다. 참여자마다 구간 수가 심전도 기반 정답 수와 같았다. {x['windows']:,}개를 모두 평가했다. 별도로 700 Hz 시각 {c['peaks']:,}개 중 중복 4개를 한 번씩만 세고 위 방식으로 구한 값은 공개 정답과 절대차 중앙값 {n(c['median_absolute_difference'], digits=3)} bpm을 보였다. 10 bpm을 넘은 75개도 그대로 뒀다.",
        f"Daily optical and acceleration rates were 64 and 32 Hz. Window counts matched ECG-derived labels per person, including the available portion of S6. We retained all {x['windows']:,} labels. As a check we counted four repeated timestamps once each among {c['peaks']:,} R peaks at 700 Hz. Complete-interval rates differed from published labels by a median absolute {n(c['median_absolute_difference'], digits=3)} bpm. We kept the 75 discrepancies over 10 bpm.",
    )
    h(
        "한 사람이 길게 움직여도 가중치는 같다",
        "Longer recordings do not give a person extra weight",
    )
    p(
        "운동 자료의 내부 평가에서는 한 사람의 모든 기록을 빼고 나머지로 학습한 뒤 그 사람을 평가했다. 일상 평가에는 운동 자료 전체로 한 번 학습한 계수를 그대로 썼다. 구간에서 기록, 기록에서 사람, 사람에서 집단 순으로 단순 평균했다. 학습 시에도 조건을 만족하는 구간에 같은 원칙을 썼다.",
        "For internal checks we held out one person with all their exercise recordings, fitting on the rest. For daily evaluation we used one fit on all exercise records. We averaged windows per record, then records per person, then people equally. Training used the same hierarchy among eligible windows.",
    )
    p(
        "일상에서 학습과 맥파의 오차 차이를 주 분석으로 정했다. 같은 사람끼리 짝을 맞춰 사람 단위로 1만 번 복원 추출했다. 차이의 2.5·97.5백분위가 모두 음수여야 개선으로 보기로 했다. 여러 비교에 따른 보정과 재학습의 변동은 반영하지 않았다.",
        "The primary contrast was learned minus optical MAE in daily life. We resampled people with replacement 10,000 times in pairs across methods. Improvement required both percentile bounds (2.5, 97.5) below zero. Intervals omit refitting uncertainty and multiplicity adjustment.",
    )
    end(4)

    page(5, t("하나의 기준으로 본 네 방법", "Four methods against the same reference"))

    def rows(cohort):
        return [
            (names[k], n(v["mae"]), n(v["bias"], True), pct(v["above_10"]))
            for k, v in cohort["methods"].items()
        ]

    keys = [
        t("방식", "Method"),
        t("절대오차", "MAE"),
        t("편향", "Bias"),
        t("10 초과", "Over 10"),
    ]
    add(
        table(
            t(
                "표 1. 일상 자료, 15명. 오차와 편향은 bpm.",
                "Table 1. Daily transfer, 15 people. MAE and bias in bpm.",
            ),
            keys,
            rows(x),
        )
    )
    add(
        table(
            t(
                "표 2. 일상 자료의 개인별 쌍 비교. 감소한 사람 수를 함께 표시했다.",
                "Table 2. Daily paired differences in MAE (bpm) and people improved.",
            ),
            [t("비교", "Contrast"), t("차이", "Change"), "95%", t("감소", "Lower")],
            [compare(k) for k in paired],
        )
    )
    add(
        table(
            t(
                "표 3. 운동 자료, 8명. 각자 자신의 기록을 학습에서 제외했다.",
                "Table 3. Exercise, 8 people. Each person held out in turn.",
            ),
            keys,
            rows(dev),
        )
    )
    p(
        f"편향은 추정값에서 심전도 기준값을 뺀 평균이다. 마지막 열은 절대오차가 10 bpm을 넘은 비율이다. 비교 기준은 학습군의 가중 중앙값으로, 일상 평가에서는 {n(fit['selector']['median'])} bpm이다. 학습이 맥파와 다른 값을 낸 비율은 운동에서 {pct(dev['methods']['learned']['changed'])}, 일상에서 {pct(x['methods']['learned']['changed'])}였다.",
        f"Bias is mean estimate minus reference. Over 10 counts absolute errors above 10 bpm. The constant uses the training weighted median, {n(fit['selector']['median'])} bpm in daily testing. Learning changed the optical choice in {pct(dev['methods']['learned']['changed'])} of exercise and {pct(x['methods']['learned']['changed'])} of daily windows after weighting.",
    )
    internal = dev["contrasts"]["learned_minus_optical"]
    earlier, later = (
        inside[k]["contrasts"]["learned_minus_optical"]["difference"]
        for k in ("-1", "1")
    )
    p(
        f"운동에서 학습과 맥파의 차이는 {n(internal['difference'], True)} {interval(internal)} bpm이었다. 최대 1.21초의 시계 어긋남이 보고돼 [2] 심전도를 1초 앞당긴 구간과 늦춘 구간도 봤다. 각각 {n(earlier, True)}와 {n(later, True)} bpm으로 불확실성이 남았다.",
        f"Exercise learned minus optical was {n(internal['difference'], True)} {interval(internal)} bpm. Given reported drift up to 1.21 s [2], we shifted ECG windows by −1 and +1 s. Differences of {n(earlier, True)} and {n(later, True)} bpm remained uncertain.",
    )
    end(5)

    page(6, t("두 값이 모두 틀릴 때", "When both peaks miss"))
    h(
        "사후 분석　·　같은 구간, 같은 가중치",
        "Post hoc check　·　Same windows and weights",
    )
    limits = data["limits"]
    sample = [
        (t("운동", "Exercise"), "exercise", dev),
        (t("일상", "Daily"), "daily", x),
    ]
    add(
        table(
            t(
                "오차의 하한과 중앙값 방식의 평균 절대오차(bpm). 마지막 열은 두 값 모두 10 bpm 넘게 틀린 비율.",
                "Lowest two-peak MAE and training median MAE (bpm). Misses are windows where both errors exceed 10 bpm.",
            ),
            [
                t("자료", "Source"),
                t("하한", "Minimum"),
                t("중앙값", "Median"),
                t("동시 실패", "Misses"),
            ],
            [
                (
                    title,
                    n(limits[tag]["overall"]["minimum_mae"]),
                    n(cohort["methods"]["constant"]["mae"]),
                    pct(limits[tag]["overall"]["both_miss_rate"]),
                )
                for title, tag, cohort in sample
            ],
        )
    )
    p(
        "운동에서는 정답을 보고 골라도 전체 오차가 중앙값보다 컸다. 개인별로도 8명 중 6명에서 그랬다. 일상에서는 더 낮은 오차가 가능했지만 두 후보 모두 10 bpm 넘게 틀린 구간이 19,272개였다.",
        "Even the better candidate in every window lost to the median in exercise overall and for six of eight people. In daily life lower error was possible, but both candidates missed by over 10 bpm in 19,272 windows.",
    )
    p(
        "장치, 표본 주파수, 신호 처리, 참여자, 활동과 정답 정의가 함께 달라져 어떤 차이가 일반화를 가로막았는지 알 수 없다.",
        "Device, sampling, processing, people, activity mix and reference definitions changed together, preventing attribution to any one factor.",
    )
    p(
        "64,697개 구간은 6초씩 겹치며, 독립적으로 볼 수 있는 기록은 많아야 15명분이다. 내부 평가 자료도 서로 학습군을 공유한다. 다음에는 이전 구간까지 쓸 수 있는 추정법을 강한 기준과 비교하고, 독립된 사람과 장치에서 다시 시험할 필요가 있다.",
        "The 64,697 windows overlap by six seconds, with at most 15 independent series. Internal folds also share training observations. A next test could compare a method using past windows against a strong temporal baseline, then evaluate on new people and devices.",
    )
    h("자료와 논문", "Data and references")
    add('<ol class="cites">')
    for name, link, item in [
        (
            "Jarchi & Casson · PhysioNet",
            fit["development"],
            "Wrist PPG During Exercise, v1.0.0.",
        ),
        (
            "Jarchi & Casson · Data 2, 1 (2017)",
            "10.3390/data2010001",
            t("운동 자료의 수집과 시간 정렬.", "Exercise recording and timing."),
        ),
        (
            "Reiss, Indlekofer & Schmidt · UCI (2019)",
            x["evaluation"],
            'PPG-DaLiA. <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. '
            + t(
                "오차와 집계는 새로 계산했다.", "Errors and summaries are our analysis."
            ),
        ),
        (
            "Reiss, Indlekofer, Schmidt & Van Laerhoven · Sensors 19, 3079 (2019)",
            "10.3390/s19143079",
            "Deep PPG.",
        ),
    ]:
        add(f'<li><a href="https://doi.org/{link}">{escape(name)}</a>. {item}</li>')
    add("</ol>")
    h("공개 기록과 재현", "Public record and reproduction")
    add(
        '<p class="small">'
        + "　".join(
            f'<a href="{REPO}/blob/{rev}/tools/evidence/{path}">{text} {rev}</a>'
            for rev, path, text in [
                ("1d1b055", "OPTICAL_PROTOCOL.md", t("계획", "Plan")),
                (x["fit_commit"][:7], "optical_fit.json", t("계수", "Model")),
                ("20543b3", "OPTICAL.md", t("재현 절차", "Reproduce")),
                ("02239e8", "OPTICAL.md", t("사후 분석", "Bounds")),
            ]
        )
        + "</p>"
    )
    p(
        "결과를 계산하기 전 계획과 외부 평가 전 계수를 저장소에 남긴 탐색 연구다. 별도 기관에 등록하지 않았다. 원자료는 위 자료 제공처에서 받을 수 있다.",
        "This exploratory study posted its plan before analysis and its fit before daily scoring. It has no external registration. Recordings remain with the providers linked above.",
    )
    add(
        '<p class="small">'
        + t(
            '<a href="../#world/home">가상 집</a>에서 H를 누르면 합성 신호에 동작을 더해 볼 수 있다. 의료 기기 검증이나 개인의 실제 심박수 예측에는 쓸 수 없다.',
            'In the <a href="../#world/home">apartment</a>, press H to add motion to a synthetic pulse. This cannot validate a device or predict an individual’s actual rate.',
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
        raise SystemExit("Regenerate the wrist draft with --write")
