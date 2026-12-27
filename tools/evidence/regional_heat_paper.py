"""Render the two language editions from the checked aggregate results."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

if __package__:
    from .study_layout import head, num, table
else:
    from study_layout import head, num, table

ROOT = Path(__file__).resolve().parents[2]
PAPER = ROOT / "docs/research/thermal.html"
REPO = "https://github.com/yj-yu/human-worldmodel/blob/"
FILES = {
    "tools/evidence/regional_heat.json": "0dd7b2795b3f87636c45c479f38ce71509bd9f6e165ad967234ae1d7e63db58b",
    "src/human_worldmodel/studio3d/assets/hwm_regional_heat_data.js": "51ade5a1b2e41f48371f4312ecbbffb89fd932d4ae8b30c6f66ac605c21cb1df",
}


def load():
    data = []
    for location, expected in FILES.items():
        file = ROOT / location
        raw = file.read_bytes()
        if hashlib.sha256(raw).hexdigest() != expected:
            raise ValueError("Review changed skin temperature results in " + location)
        s = raw.decode()
        if file.suffix == ".js":
            s = s.split("RegionalHeatData=", 1)[1].removesuffix(";\n")
        data.append(json.loads(s))
    return data


def panel(source, condition, t, title, model="jos"):
    """Baselines are per person. Lines show means and the band uses individual changes."""
    fan = condition == "fan"
    j = 3 if fan else 2
    n = len(source["air"])
    low, high = (-2.3, 0.5) if fan else (-3, 2.5)
    ticks = [0, -1, -2] if fan else [-3, -2, -1, 0, 1, 2]

    def x(i):
        return 31 + 287 * i / (n - 1)

    def y(v):
        return 177 - (v - low) * 145 / (high - low)

    def points(values):
        return [f"{x(i):.2f},{y(v):.2f}" for i, v in enumerate(values)]

    label = title + " · " + t("경과 시간(분)", "Elapsed min")
    svg = [
        f'<svg role="img" aria-label="{label}" viewBox="0 0 334 207"><title>{label}</title><text class="axis" x="8" y="16">{title}</text><text x="318" text-anchor="end" y="16">n = {source["n"]}</text>'
    ]
    if fan:
        for i, row in enumerate(source["air"]):
            if row[3] > 1:
                svg.append(
                    f'<rect x="{x(i - 1):.2f}" y="31" height="146" width="{x(1) - x(0):.2f}" fill="#e7edf9"/>'
                )
    for v in ticks:
        line = "origin" if v == 0 else "grid"
        svg.append(
            f'<path class="{line}" d="M31 {y(v):.2f}H318"/><text x="25" y="{y(v) + 4:.2f}" text-anchor="end">{num(v, 0)}</text>'
        )
    for i in range(0, n, 4 if fan else 6):
        svg.append(
            f'<text x="{x(i):.2f}" y="197" text-anchor="middle">{30 + 5 * i}</text>'
        )
    lo, hi = [points([r[j] for r in source[key]]) for key in ("p25", "p75")]
    band = " ".join(lo + hi[::-1])
    svg.append(f'<polygon fill="#006960" opacity=".12" points="{band}"/>')
    for key, style in [("observed", "slow"), (model, "usual")]:
        values = source[key] if key == "collar" else [r[j] for r in source[key]]
        coords = " ".join(points(values))
        svg.append(
            f'<polyline data-session="{condition}" data-curve="{key}" class="trace {style}" points="{coords}"/>'
        )
    return "".join(svg) + "</svg>"


def sessions(room, t):
    label = t(
        "각 점은 한 회차의 오차 차이(°C)",
        "Each point shows one session difference (°C)",
    )

    def x(v):
        return 451 + 632 * v

    svg = [
        f'<svg role="img" class="forest" aria-label="{label}" viewBox="0 0 490 72"><title>{label}</title>'
    ]
    for v in [-0.6, -0.5, -0.4, -0.3, -0.2, -0.1, 0]:
        axis = "origin" if v == 0 else "grid"
        svg.append(
            f'<path class="{axis}" d="M{x(v)} 1V49"/><text x="{x(v)}" y="68" text-anchor="middle">{num(v, 1)}</text>'
        )
    for key, y, title in [
        ("Cool", 13, t("한랭기", "Cool")),
        ("Warm", 37, t("온난기", "Warm")),
    ]:
        s = room["season"][key]
        lo, hi = s["session_interval"]
        svg.append(
            f'<text class="axis" x="3" y="{y + 5}">{title}</text><path class="ci usual" d="M{x(lo):.2f} {y}H{x(hi):.2f}"/>'
        )
        values = s["session_mae"]
        delta = sorted(
            a - b for a, b in zip(values["jos"], values["hold"], strict=True)
        )
        for i, v in enumerate(delta):
            svg.append(
                f'<circle data-season="{key}" class="slow" cx="{x(v):.2f}" cy="{y - 4 + 8 * (i % 2)}" r="3.8"/>'
            )
    return "".join(svg) + "</svg>"


def edition(data, lang):
    study, series = data

    def t(ko, en):
        return ko if lang == "ko" else en

    def page(i, subtitle, content):
        stamp = t(
            "연구 초안 24 · 동료 심사 전", "Research draft 24 · Before peer review"
        )
        return f"""<section>
<div class="folio"><span>{stamp}</span><span>{subtitle}</span></div>
{content}
<footer><span>Human Worldmodel · Skin Δ°C</span><span>{i} / 4</span></footer>
</section>"""

    def h(ko, en):
        return f"<h2>{t(ko, en)}</h2>"

    def p(ko, en, style=""):
        return f'<p class="{style}">{t(ko, en)}</p>'

    def link(path, ko, en):
        return f'<a href="{path}">{t(ko, en)}</a>'

    def resource(revision, path, ko, en):
        return link(REPO + revision + "/tools/evidence/" + path, ko, en)

    room, fan, post = study["room"], study["fan"], study["exploratory_neck"]
    rm = room["changes"]
    fa = fan["changes"]
    neck = fan["neck"]
    error = lambda rec: num(rec["mae"], 3)
    gain = num(rm["jos"]["vs_hold"], 3)
    n, m = room["n"], fan["n"]

    def figure(pair, caption):
        a, b = pair
        return (
            '<figure><div class="legend"><span>'
            + t("실측", "Observed")
            + "</span><span>"
            + t("계산", "Model")
            + "</span></div>"
            + '<div class="plots">'
            + a
            + b
            + "</div><figcaption>"
            + caption
            + "</figcaption></figure>"
        )

    roomplots = figure(
        [
            panel(series[k], k, t, title)
            for k, title in [
                ("1 Cool", t("한랭기 조건 1", "Cool season 1")),
                ("1 Warm", t("온난기 조건 1", "Warm season 1")),
            ]
        ],
        t(
            "그림 1. 아래팔 피부 온도 변화(°C)와 경과 시간(분). 각 계절의 첫 조건을 예시로 그렸다. 선은 집단 평균, 띠는 실측 변화의 가운데 50%다. 점수에는 네 조건을 모두 썼다.",
            "Figure 1. Forearm change (°C) against elapsed minutes for condition 1 in each season. Lines show group means. The band covers the middle 50% of measured changes. All four conditions entered scoring.",
        ),
    )

    first = page(
        1,
        t("관찰", "Observation"),
        "<h1>"
        + t(
            "실내 온도에 맞춘 모델은 목에 닿는 바람도 설명할 수 있을까?",
            "Can a model fitted to room temperature explain a fan aimed at the neck?",
        )
        + "</h1>"
        + p(
            f"프랑스 라로셸에서 방의 온도가 오르내리는 동안 가슴, 위팔, 아래팔의 피부 온도를 기록했다. 이 자료에서 가장 작은 오차를 보인 간단한 예측식이 이탈리아 페루자의 선풍기 실험에서는 {m}명 모두에게서 처음 값만 유지하는 방법보다 큰 오차를 냈다.",
            f"In a French room with cyclic temperature changes, a simple fitted response gave the lowest error across the chest, upper arm and forearm. In an Italian fan experiment it lost to holding temperatures constant for all {m} people.",
            "lead",
        )
        + h("같은 피부에서 달라진 조건", "Two kinds of exposure")
        + p(
            "실내 온도가 변하면 피부 온도는 조금 늦게 따라간다. 실내 온도가 거의 일정한데 목에만 바람이 닿는다면 어떻게 될까? 공개된 두 실험의 입력을 시간순으로 재생하고, 각 사람의 피부 온도가 처음보다 얼마나 변했는지 계산했다.",
            "Skin temperature follows a room cycle with a delay. What happens when the air stays at nearly the same temperature but speed changes near one site? We replayed two public experiments in sequence and measured changes from each participant’s own baseline.",
        )
        + roomplots
        + h("무엇을 맞혔는가", "What the physical model captured")
        + p(
            f"인체를 17개 부위로 나누는 열 조절 모델 JOS-3은 라로셸의 {n}건 중 {rm['jos']['better']}건에서 처음 값을 유지할 때보다 변화량을 더 잘 맞혔다. 평균 절대 오차는 {error(rm['hold'])}°C에서 {error(rm['jos'])}°C로 줄었다. 그러나 기준값을 빼지 않은 온도 자체의 오차는 {num(room['absolute_mae'], 3)}°C였다.",
            f"JOS-3, a physical model of 17 body segments, improved on a constant prediction in {rm['jos']['better']} of {n} exposures in La Rochelle. Mean absolute error (MAE) of changes fell from {error(rm['hold'])}°C to {error(rm['jos'])}°C. MAE of temperature itself reached {num(room['absolute_mae'], 3)}°C.",
        )
        + p(
            "이 비교는 이미 아는 환경에서의 피부 반응을 다룬다. 개별 사용자의 체온이나 위험을 판정할 근거는 없다.",
            "We replay known environments. These results cannot determine an individual’s temperature or heat risk.",
            "note",
        ),
    )
    headings = [
        t("예측 방법", "Method"),
        t("가슴", "Chest"),
        t("위팔", "Arm"),
        t("아래팔", "Forearm"),
        t("전체", "All"),
    ]
    names = [
        t("처음 값 유지", "Constant"),
        "JOS-3",
        t("JOS-3 × 계수", "JOS-3 × gain"),
        t("실온 × 계수", "Room × gain"),
    ]
    scores = table(
        headings,
        [
            (name, *[num(v, 3) for v in rm[key]["site_mae"]], error(rm[key]))
            for name, key in zip(
                names, ["hold", "jos", "scaled", "filtered"], strict=True
            )
        ],
        t(
            "표 1. 라로셸 72건에서 피부 온도 변화의 평균 절대 오차(°C)",
            "Table 1. MAE of changes in 72 La Rochelle exposures (°C)",
        ),
    )
    cool, warm = [
        t(" ~ ", " to ").join(num(v, 3) for v in room["season"][k]["session_interval"])
        for k in ("Cool", "Warm")
    ]
    second = page(
        2,
        t("주 분석", "Primary comparison"),
        h("한 번에 네 명씩 분리해 평가했다", "Holding out four concurrent records")
        + p(
            "한랭기 40건과 온난기 32건에서 첫 피부 측정 시각을 0분으로 맞췄다. 같은 시각의 중복값을 먼저 평균했다. 각 센서와 각 예측에서 따로 26~30분 평균을 빼고 35분부터 180분까지 겹치지 않는 5분 평균 30개를 비교했다. 절대 오차를 시간, 부위, 노출 순서로 평균했다.",
            "We aligned 40 cool and 32 warm season exposures at the first skin sample, averaging duplicate minutes. For each sensor and model we subtracted its own mean at minutes 26–30. We scored 30 disjoint five-minute means ending at minutes 35 to 180. We averaged absolute errors over time, sites and exposures.",
        )
        + p(
            "JOS-3에 키, 체중, 나이, 성별, 활동량과 매분의 기온·복사 온도·습도·풍속을 넣었다. 중립 상태에서 앉은 자세, 의복 단열 0.6 clo, 체지방률 15%로 시작했다. 위팔과 아래팔에서는 양쪽 부위의 모델 평균을 한 측정점과 비교했다.",
            "JOS-3 used recorded height, mass, age, sex, activity and minute values of air and mean radiant temperature, humidity and speed. We used neutral initialization, sitting, 0.6 clo throughout and 15% body fat. For each arm channel, the two modeled sides were averaged against a point measurement.",
        )
        + scores
        + p(
            "보조 분석에서는 모델 변화량 또는 실온 변화량에 부위별 계수를 곱했다. 실온은 기온과 복사 온도의 평균을 10분 시정수로 평활했다. 같은 시각에 시작한 네 명을 함께 뺀 뒤 같은 계절의 남은 기록에서 절편 없는 비음수 최소제곱으로 학습했다. 이 과정을 18회 반복했다.",
            "Secondary tests fitted one nonnegative least-squares gain per site through zero. Inputs were either JOS-3 changes or changes in the mean of air and radiant temperatures smoothed with a ten-minute time constant. Each of 18 folds withheld a whole start group of four and trained within its season.",
        )
        + h("주 비교의 불확실성", "Uncertainty in the primary contrast")
        + p(
            f"사전에 정한 JOS-3와 처음 값 유지의 오차 차이는 {gain}°C였다. 실험 회차별로 만 번 재표집한 기술적 95% 구간은 한랭기 10회에서 {cool}°C, 온난기 8회에서 {warm}°C였다. 같은 사람이 두 계절에 참여했을 수 있어 구간을 합치지 않았다. 점은 각 회차, 선은 구간을 나타낸다.",
            f"The planned JOS-3 minus constant contrast was {gain}°C. Descriptive 95% intervals from 10,000 session bootstrap samples were {cool}°C for ten cool starts and {warm}°C for eight warm starts. Participants could return across seasons. Dots show sessions, lines separate intervals.",
        )
        + sessions(room, t)
        + p(
            f"기준값을 빼기 전 JOS-3은 실제보다 평균 {num(room['absolute_bias'], 3)}°C 높았다. 위팔 온도의 평균 절대 오차는 {num(room['absolute_by_site'][1], 3)}°C였다.",
            f"Before referencing, JOS-3 ran {num(room['absolute_bias'], 3)}°C warm on average. Upper-arm MAE was {num(room['absolute_by_site'][1], 3)}°C.",
            "note",
        ),
    )

    fanrows = [
        (names[0], "hold"),
        (t("전신 풍속", "All sites"), "uniform"),
        (t("목 풍속", "Neck only"), "local"),
        (t("전신 × 계수", "All sites × gain"), "uniform_scaled"),
        (t("목 × 계수", "Neck only × gain"), "local_scaled"),
        (names[3], "filtered"),
    ]
    transport = table(
        [
            headings[0],
            t("세 부위", "Three sites"),
            t("개선 인원", "Improved"),
            t("목", "Neck"),
        ],
        [
            (
                label,
                error(fa[key]),
                str(fa[key]["better"]) + "/14" if key != "hold" else "—",
                error(neck[key]) if key in neck else "—",
            )
            for label, key in fanrows
        ],
        t(
            "표 2. 페루자에서 변화량의 평균 절대 오차(°C)와 세 부위 기준으로 처음 값 유지보다 오차가 줄어든 인원",
            "Table 2. MAE of changes (°C) and people beating the constant prediction across three sites in Perugia",
        ),
    )
    third = page(
        3,
        t("외부 실험", "External experiment"),
        h(
            "어디에 바람이 닿는지가 순위를 바꿨다",
            "Where the air moved changed the ranking",
        )
        + p(
            f"페루자 실험에서는 {m}명의 목 뒤로 간헐적으로 바람을 보냈다. 피부 측정을 시작한 시각을 0분으로 삼았다. 이때는 도착 예정 시각에서 30분이 지난 뒤다. 앞과 같은 방식으로 기준을 잡고 35~130분에 끝나는 20개 구간을 비교했다.",
            f"In Perugia, {m} participants felt intermittent air on the back of the neck. Time zero was the first skin sample, 30 minutes after scheduled arrival. We kept the same baseline rule and scored 20 windows ending at minutes 35–130.",
        )
        + p(
            "풍속계는 목에서 90cm 떨어져 있었다. 그 값을 전신에 적용하거나, 목에만 적용하고 나머지는 0.1m/s로 두었다. 두 가정 모두 피부 표면의 실제 풍속과 다를 수 있다. 세 부위는 표 1과 같으며 목의 오차는 따로 구했다.",
            "The anemometer was 90 cm from the neck. We applied its speed either everywhere or just at the neck with 0.1 m/s elsewhere. Either approximation could miss actual flow at the skin. The three sites are those in Table 1. We scored the neck separately.",
        )
        + transport
        + p(
            f"전신에 적용할 때 세 부위 오차가 {error(fa['local'])}°C에서 {error(fa['uniform'])}°C로 줄었다. 하지만 목에서는 {error(neck['local'])}°C에서 {error(neck['uniform'])}°C로 늘었다. 세 부위 평균만 보면 바람이 직접 닿은 곳의 오차를 놓칠 수 있다.",
            f"Spreading the speed across the body cut three-site MAE from {error(fa['local'])}°C to {error(fa['uniform'])}°C but raised neck MAE from {error(neck['local'])}°C to {error(neck['uniform'])}°C. A score pooled over other sites can conceal error at the target.",
            "note",
        )
        + h("계수를 그대로 옮겨 봤다", "Reusing the room fits")
        + p(
            f"라로셸 {n}건 전체를 사용해 학습한 뒤 페루자에서는 계수를 고정했다. 목은 학습 자료가 없어 표에 빈칸을 두었다. 실온만 쓰는 식은 라로셸에서 오차가 {error(rm['filtered'])}°C였지만 페루자에서는 {error(fa['filtered'])}°C였다. 처음 값 유지보다 {fa['filtered']['worse']}명 모두 오차가 컸다.",
            f"We estimated the gains again on all {n} La Rochelle records and froze them for Perugia. Dashes mark the neck, absent in training. The room-only fit had {error(rm['filtered'])}°C MAE in La Rochelle and {error(fa['filtered'])}°C in Perugia. It lost to a constant for all {fa['filtered']['worse']} participants.",
        )
        + p(
            "실온 변화 1°C당 학습한 피부 변화량은 가슴 0.37°C, 위팔 0.58°C, 아래팔 0.54°C였다. 이 식에는 풍속 입력이 없다. 두 실험 사이에는 참가자와 시간대, 측정 조건도 달라졌다. 따라서 성능 차이를 풍속 하나로 설명하기는 어렵다.",
            "Per degree of room change the fit assigned 0.37°C to the chest, 0.58°C to the upper arm and 0.54°C to the forearm. It has no air speed input. Participants, timing and measurement conditions also changed across studies. The comparison cannot isolate air speed as the cause.",
        ),
    )

    fanplots = figure(
        [
            panel(series["fan"], "fan", t, title, model)
            for title, model in [
                (t("목 단열 0.6 clo", "Neck at 0.6 clo"), "local"),
                (t("목 단열 0 clo · 사후 분석", "Neck at 0 clo · post hoc"), "collar"),
            ]
        ],
        t(
            "그림 2. 같은 14명의 목 피부 온도 변화(°C)와 경과 시간(분). 실선과 띠는 그림 1과 같은 방식이다. 푸른 세로 띠는 평균 풍속이 1m/s를 넘은 구간이다.",
            "Figure 2. Neck changes (°C) against elapsed minutes for the same 14 people. Solid lines and bands as in Figure 1. Blue vertical strips mark intervals with mean speed above 1 m/s.",
        ),
    )
    obs, covered, open_neck = (num(v, 3) for v in post["mean_change_during_pulses"])
    fourth = page(
        4,
        t("사후 분석", "After scoring"),
        h("목의 단열만 바꿔 보았다", "Changing insulation at the neck")
        + p(
            "두 사전 가정 모두 목의 냉각을 작게 예측했다. 의자를 포함한 단열값 0.6 clo가 목에도 맞을지 의문이 들었다. 결과를 본 뒤 같은 자료에 목 풍속 모델을 다시 적용하면서 목만 0 clo로 바꿨다. 전체 단열도 함께 달라진다.",
            "Both planned cases underestimated neck cooling. The 0.6 clo estimate included the chair. After seeing the results we repeated the neck-only airflow run on the same data with 0 clo at the neck. This also changes total insulation.",
        )
        + fanplots
        + p(
            f"45, 60, 95, 110분에 끝나는 네 구간의 평균 변화는 실측 {obs}°C, 원래 가정 {covered}°C, 목 노출 가정 {open_neck}°C였다. 20개 구간 전체에서 목의 오차는 {error(neck['local'])}°C에서 {error(post['open'])}°C로 줄었다. {m}명 중 {post['better_vs_local']}명에서 줄었다.",
            f"Across the four windows ending at 45, 60, 95 and 110 minutes, mean change was {obs}°C observed, {covered}°C with uniform insulation and {open_neck}°C with the neck exposed. Across all 20 windows, neck MAE fell from {error(neck['local'])}°C to {error(post['open'])}°C, improving for {post['better_vs_local']} of {m} people.",
        )
        + p(
            "센서 노출, 풍속계 위치, 의자 효과를 구분할 수 없다. 새 참가자에게서 옷깃과 풍속을 독립적으로 무작위 배정하고 각 측정점의 풍속을 직접 기록하면 이 해석을 검증할 수 있다.",
            "Sensor exposure, probe position and the chair remain confounded. A new study could independently randomize collar and airflow, recording speed at each skin site.",
            "note",
        )
        + h("재현과 한계", "Reproduction and scope")
        + p(
            "8개 원본 파일의 해시를 확인했다. 공개 화면에는 집단 요약값만 실었다. 이 분석은 AI의 도움을 받았고 투고 전이다. 분석 계획은 저장소에 기록했으며 외부 사전 등록은 하지 않았다.",
            "We verified eight source file hashes. The app contains group summaries only. This AI-assisted analysis has not been submitted. The plan was committed before scoring, without external registration.",
            "sources",
        )
        + p(
            "브라우저의 85개 열 구획과 Python 기준 구현을 비교했다. 114회 재생에서 보고한 물리 모델의 부위별 변화 오차가 반올림 범위 안에서 일치했다. 심부 온도, 발한, 운동 반응의 정확도는 따로 검증해야 한다.",
            "The browser’s 85 compartments reproduced the reference Python model’s published site errors to rounding across 114 replays. Deep temperature, sweating and exercise responses require separate validation.",
            "sources",
        )
        + '<div class="sources"><p>Vellei et al. · '
        + link("https://doi.org/" + room["doi"], "실내 자료 v3", "Room v3")
        + " · "
        + link("https://doi.org/10.1016/j.buildenv.2022.109677", "논문", "Paper")
        + " · "
        + link("https://doi.org/" + fan["doi"], "선풍기 자료 v1", "Fan v1")
        + " · "
        + link("https://doi.org/10.1038/s41598-023-29615-8", "논문", "Paper")
        + " · "
        + link("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0", "CC BY 4.0")
        + "</p><p>"
        + link(
            "https://doi.org/10.1016/j.enbuild.2020.110575",
            "Takahashi et al. · JOS-3",
            "Takahashi et al. · JOS-3",
        )
        + " · "
        + link(
            "https://doi.org/10.1016/j.softx.2020.100578",
            "Tartarini &amp; Schiavon",
            "Tartarini &amp; Schiavon",
        )
        + " · "
        + link(
            "https://pypi.org/project/pythermalcomfort/4.9.1/",
            "pythermalcomfort 4.9.1",
            "pythermalcomfort 4.9.1",
        )
        + "</p><p>"
        + resource(
            "8518956", "REGIONAL_HEAT_PROTOCOL.md", "사전 계획", "Plan before scoring"
        )
        + " · "
        + resource("be007f0", "regional_heat.json", "전체 결과", "Results")
        + " · "
        + resource("main", "REGIONAL_HEAT.md", "재현 절차", "Replication")
        + " · "
        + link("../#world/thermal/records", "3D 실측 비교 ↗", "3D records ↗")
        + "</p></div>",
    )
    return f'<article lang="{lang}">' + first + second + third + fourth + "</article>"


def render():
    data = load()
    start = head(
        "기온과 바람에 따른 부위별 피부 온도 · Skin temperature under changing air conditions"
    )
    start = start.replace(
        ".sources{margin-bottom:1rem}", "div.sources{margin:.7rem 0 1rem}"
    )
    start = (
        start.replace("10.8pt", "12.35pt")
        .replace("11.4pt", "13.35pt")
        .replace("h2{font-size:14pt", "h2{font-size:15pt")
    )
    start = start.replace(
        ".forest{max-width:550px}", ".forest{max-width:490px;margin:.32rem auto}"
    ).replace(".forest text{font-size:18px}", ".forest text{font-size:16px}")
    start = start.replace(
        ".plots{display:grid;", ".plots{margin-top:.65rem;display:grid;"
    )
    return (
        start + edition(data, "ko") + "\n" + edition(data, "en") + "\n</body></html>\n"
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    group = p.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    options = p.parse_args()
    doc = render()
    if options.write:
        PAPER.write_text(doc, encoding="utf-8")
    elif PAPER.read_text(encoding="utf-8") != doc:
        raise SystemExit("Update " + PAPER.name)
    print(PAPER.name, len(doc.encode("utf-8")))


if __name__ == "__main__":
    main()
