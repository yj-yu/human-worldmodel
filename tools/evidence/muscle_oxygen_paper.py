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
PAPER = ROOT / "docs/research/oxygen.html"
REPO = "https://github.com/yj-yu/human-worldmodel/blob/"
FILES = {
    "tools/evidence/muscle_oxygen.json": "0c1272c89770c994512fe0d80cdb8f71b5bbc3d64bfe7b84c13dabe8d6dc5535",
    "src/human_worldmodel/studio3d/assets/hwm_muscle_oxygen_data.js": "847e9b9336cc9855a3bc2610ba4185b7d8b61c8e193f07a5d0bedd5161cb0f7e",
}


def load():
    data = []
    for location, expected in FILES.items():
        file = ROOT / location
        raw = file.read_bytes()
        if hashlib.sha256(raw).hexdigest() != expected:
            raise ValueError("Review changed training or muscle data in " + location)
        s = raw.decode()
        if file.suffix == ".js":
            s = s.split("MuscleOxygenData=", 1)[1].removesuffix(";\n")
        data.append(json.loads(s))
    return data


def panel(cohort, sites, t, first, second):
    """Median of individual changes, one marker at each observed stage."""
    title = (
        t("허벅지 바깥과 종아리 안쪽", "Outer thigh and inner calf")
        if first == 0
        else t("정강이 앞과 허벅지 뒤", "Shin and back of thigh")
    )
    svg = [
        f'<svg role="img" aria-label="{title}" viewBox="0 0 334 209"><title>{title}</title><text class="axis" x="33" y="15">{title}</text>'
    ]
    for v in [10, 0, -10, -20, -30, -40]:
        y = 65 - v * 2.76
        line = "origin" if v == 0 else "grid"
        svg.append(
            f'<path class="{line}" d="M34 {y}H317"/><text x="28" y="{y + 4}" text-anchor="end">{num(v, 0)}</text>'
        )
    for i, row in enumerate(cohort):
        svg.append(
            f'<text x="{38 + 46 * i}" y="198" text-anchor="middle">{num(row["power"], 1)}</text>'
        )
    for j, style, x in [(first, "slow", 227), (second, "usual", 277)]:
        coords = [
            (38 + 46 * i, 65 - 2.76 * row["sites"][j]["delta"][1])
            for i, row in enumerate(cohort)
        ]
        points = " ".join(f"{a},{b:.2f}" for a, b in coords)
        svg.append(
            f'<path class="trace {style}" d="M{x} 11h14"/><text x="{x + 19}" y="15">{sites[j]}</text>'
        )
        svg.append(
            f'<polyline data-site="{sites[j]}" class="trace {style}" points="{points}"/>'
        )
        svg.extend(
            f'<circle class="{style}" cx="{a}" cy="{b:.2f}" r="3.3"/>'
            for a, b in coords
        )
    return "".join(svg) + "</svg>"


def interval(primary, t):
    a, b = primary["four-mean_bootstrap"]["percentiles95"]
    mid = primary["pairs"]["four-mean"]["delta_mae"]
    title = t("네 부위 사용 시 오차 변화", "Error change with four sites")
    svg = [
        f'<svg class="forest" role="img" aria-label="{title}" viewBox="0 0 570 79"><title>{title}</title>'
    ]

    def x(v):
        return f"{285 + 610 * v:.2f}"

    for v in [-0.4, -0.2, 0, 0.2, 0.4]:
        line = "origin" if v == 0 else "grid"
        svg.append(
            f'<path class="{line}" d="M{x(v)} 23v31"/><text x="{x(v)}" y="72" text-anchor="middle">{num(v, 1)}</text>'
        )
    svg.append(
        f'<text x="30" y="16">{t("오차 감소", "Lower error")}</text><text x="540" text-anchor="end" y="16">{t("오차 증가", "Higher error")}</text>'
    )
    svg.append(
        f'<path class="ci slow" d="M{x(a)} 39H{x(b)}M{x(a)} 31v16M{x(b)} 31v16"/><circle class="slow" cx="{x(mid)}" cy="39" r="6"/>'
    )
    return "".join(svg) + "</svg>"


def edition(data, lang):
    study, series = data

    def t(ko, en):
        return ko if lang == "ko" else en

    def page(i, subtitle, content):
        stamp = t(
            "연구 초안 23 · 동료 심사 전", "Research draft 23 · Before peer review"
        )
        return f"""<section>
<div class="folio"><span>{stamp}</span><span>{subtitle}</span></div>
{content}
<footer><span>Human Worldmodel · SmO₂</span><span>{i} / 4</span></footer>
</section>"""

    def h(ko, en):
        return f"<h2>{t(ko, en)}</h2>"

    def p(ko, en, style=""):
        return f'<p class="{style}">{t(ko, en)}</p>'

    def link(path, ko, en):
        return f'<a href="{path}">{t(ko, en)}</a>'

    def resource(revision, path, ko, en):
        return link(REPO + revision + "/tools/evidence/" + path, ko, en)

    cohort, fixed = series["cohorts"]
    row = cohort[3]
    vl, bf, gm, ta = [s["delta"] for s in row["sites"]]
    graphs = "".join(
        panel(cohort, series["sites"], t, i, j) for i, j in [(0, 2), (3, 1)]
    )
    primary = study["primary"]
    errors = primary["mae"]
    pair = primary["pairs"]["four-mean"]
    lo, hi = primary["four-mean_bootstrap"]["percentiles95"]
    contrast = study["exploratory_2.5_w_kg"]
    q1, med, q3, n = contrast["calf_minus_thigh"]
    opposite = contrast["thigh_negative_calf_positive"]
    change = num(pair["delta_mae"], 3)
    ci = num(lo, 3) + t(" ~ +", " to +") + num(hi, 3)
    first = page(
        1,
        t("관찰과 예측", "Observation"),
        "<h1>"
        + t(
            "다리 근육의 산소 신호로 다음 단계의 혈중 젖산을 예측할 수 있을까?",
            "Can local muscle oxygen anticipate the next blood lactate sample?",
        )
        + "</h1>"
        + p(
            f"자전거 부하가 1에서 2.5 W/kg으로 높아지자 {n}명 중 {opposite}명은 같은 다리의 허벅지 바깥에서 근육 산소포화도(SmO₂)가 내려가고 종아리 안쪽에서는 올라갔다.",
            f"As cycling power rose from 1 to 2.5 W/kg, muscle oxygen saturation (SmO₂) fell over the outer thigh and rose over the inner calf of the same leg in {opposite} of {n} riders.",
            "lead",
        )
        + h("같은 사람, 다른 부위", "One rider, different sites")
        + p(
            f"사이클·철인 3종 선수 {n}명의 공개 자료에서 각자 준비운동 때의 값을 뺐다. 2.5 W/kg에서 가쪽넓은근(VL)의 변화 중앙값은 {num(vl[1])}%p, 장딴지근 안쪽갈래(GM)는 +{num(gm[1])}%p였다. 앞정강근(TA)은 {num(ta[1])}%p, 넙다리두갈래근 긴갈래(BF)는 +{num(bf[1])}%p였다.",
            f"We subtracted each trained adult’s own warm-up value. At 2.5 W/kg the median changes were {num(vl[1])} percentage points over vastus lateralis (VL) and +{num(gm[1])} over medial gastrocnemius (GM). Tibialis anterior (TA) fell by {num(-ta[1])} points and the long head of biceps femoris (BF) rose by {num(bf[1])}.",
        )
        + '<figure><div class="plots">'
        + graphs
        + "</div><figcaption>"
        + t(
            "그림 1. 가로축은 부하(W/kg), 세로축은 준비운동 대비 변화(%p)다. 점은 각 단계의 중앙값이다. 부하가 커지면 관측 인원이 줄어든다.",
            "Figure 1. Median within-person change (percentage points) by load (W/kg). Fewer people contribute at higher loads. Lines connect measured stages.",
        )
        + "</figcaption></figure>"
        + h("다른 사람의 다음 혈중 젖산 예측", "A new rider’s next blood sample")
        + p(
            f"네 부위의 신호를 이용해 다음 단계의 귓불 혈중 젖산을 예측했다. 한 사람씩 제외하며 학습한 {study['eligible']}개 전환에서, 부하별 평균을 썼을 때보다 평균 절대오차가 {num(-pair['delta_mae'], 3)} mmol/L 작았다. {pair['improved']}명은 나아졌고 {pair['worse']}명은 악화됐다.",
            f"We tested four sensors on {study['eligible']} transitions, holding out each person in turn. Compared with training means at each power, the model reduced mean absolute error by {num(-pair['delta_mae'], 3)} mmol/L. Error fell for {pair['improved']} people and rose for {pair['worse']}.",
        )
        + '<div class="note">'
        + p(
            f"오차 차이의 95% 부트스트랩 구간은 {ci} mmol/L였다. 이 결과만으로 개인의 혈중 젖산을 추정하기는 어렵다.",
            f"The 95% bootstrap interval for the error difference was {ci} mmol/L. Support for predicting an individual’s lactate from these signals remains limited.",
        )
        + "</div>"
        + '<div class="actions">'
        + link(
            "../#world/oxygen",
            "인체에서 네 부위 비교하기 ↗",
            "Compare the sites in 3D ↗",
        )
        + "</div>",
    )
    rows = [
        [
            num(r["power"], 1),
            str(r["lactate"][3]),
            num(r["lactate"][1]),
            num(c["lactate"][1]),
            num(c["sites"][0]["delta"][1], 1),
            num(c["sites"][2]["delta"][1], 1),
        ]
        for r, c in zip(cohort, fixed, strict=True)
    ]
    second = page(
        2,
        t("관측 집단", "Cohorts"),
        "<h1>"
        + t("누가 마지막 단계에 남았나", "Who reached the last stage?")
        + "</h1>"
        + p(
            f"선수 {n}명(남성 15명, 여성 11명)의 목표 회전수는 분당 90±10회였다. 1 W/kg부터 3분마다 0.5 W/kg씩 부하를 높였다. 우세측 다리 네 곳은 근적외선 분광법으로 2초마다, 귓불 혈중 젖산은 단계 끝 30초 안에 측정했다.",
            f"The {n} cyclists and triathletes (15 men, 11 women) aimed for 90 ± 10 rpm. Power started at 1 W/kg and increased by 0.5 W/kg every three minutes. Near-infrared spectroscopy sampled four sites on the dominant leg every two seconds. Earlobe blood was sampled in the closing 30 seconds of each stage.",
        )
        + p(
            "각 단계에서 혈액 표본이 있는 사람 전체와, 일곱 단계의 혈액 표본과 근육 신호 28개 구간을 모두 갖춘 15명을 따로 요약했다.",
            "We compared all riders with blood data at each stage to the same 15 with blood at all seven stages and usable signals in all 28 late muscle windows.",
        )
        + table(
            [
                "W/kg",
                "n",
                t("젖산 전체", "Lac all"),
                t("젖산 15", "Lac 15"),
                "VL 15",
                "GM 15",
            ],
            rows,
            t(
                "표 1. 단계별 중앙값과 같은 15명의 중앙값",
                "Table 1. Stage medians and the same 15 riders",
            ),
        )
        + p(
            "n은 해당 단계의 채혈 인원이다. 젖산은 mmol/L, VL과 GM은 준비운동 대비 변화(%p)다. 4 W/kg에서 BF 신호는 15명에게만 있다.",
            "n counts blood samples at each stage. Lac is blood lactate in mmol/L. VL and GM are changes in percentage points. At 4 W/kg, 15 riders have a usable BF signal.",
            "sources",
        )
        + h("같은 강도에서도 달라지는 중앙값", "Different medians at the same power")
        + p(
            f"3.5 W/kg의 혈중 젖산 중앙값은 {rows[5][1]}명에서 {rows[5][2]} mmol/L였지만 같은 15명으로 좁히면 {rows[5][3]} mmol/L였다. 끝까지 남은 사람만 고르면 낮은 부하의 분포도 달라진다. 고정 집단은 그림 비교에만 사용했다.",
            f"At 3.5 W/kg the blood median was {rows[5][2]} mmol/L in {rows[5][1]} riders and {rows[5][3]} in the fixed group. Restricting to completers also changes earlier distributions. The fixed group is for display only.",
        )
        + h("개인별 차이를 먼저 구했다", "Pairing before pooling")
        + p(
            f"2.5 W/kg에서 각 사람의 GM 변화에서 VL 변화를 뺐다. 이 차이의 중앙값은 +{num(med, 1)}%p, 중간 절반은 +{num(q1, 3)}에서 +{num(q3, 3)}%p였다. 이 비교는 부위별 곡선을 본 뒤 선택한 탐색 결과다.",
            f"At 2.5 W/kg we subtracted each rider’s VL change from their GM change. The median paired contrast was +{num(med, 1)} points (middle half +{num(q1, 3)} to +{num(q3, 3)}). We selected this descriptive comparison after inspecting the curves.",
        )
        + '<div class="note">'
        + p(
            "3D 화면의 30초 보기에서는 구간마다 최소 12개 관측값을 요구한다. 같은 15명을 선택해도 신호가 부족한 구간에서는 표시되는 인원이 더 적을 수 있다. 혈액값은 단계마다 한 번만 제시한다.",
            "The 3D view also offers 30-second windows. Each requires at least 12 readings. Even among the same 15 riders, a short window can have fewer observations. Blood values remain at stage resolution.",
        )
        + "</div>",
    )
    methods = [
        ("mean", "부하별 훈련 평균", "Training mean by load"),
        ("four", "부하와 네 부위", "Load and four separate sites"),
        ("median", "부하별 훈련 중앙값", "Training median by load"),
        ("vl", "부하와 VL", "Load and VL"),
        ("pooled", "부하와 네 부위 평균", "Load and four-site average"),
        ("hold", "직전 혈액값 유지", "Carry forward last blood sample"),
        (
            "increment",
            "직전 값에 평균 증가량 더하기",
            "Last sample plus mean increment at this load",
        ),
        (
            "recent",
            "부하와 직전 혈액값 및 변화량",
            "Load with recent blood level and change",
        ),
        (
            "both",
            "위 혈액 모형에 네 부위 추가",
            "Add four sites to the preceding blood model",
        ),
    ]
    third = page(
        3,
        t("사람 단위 검증", "Validation"),
        "<h1>"
        + t("채혈 전에 알 수 있는 것", "What the previous stage tells us")
        + "</h1>"
        + p(
            "1.5~3.5 W/kg의 각 단계가 끝났을 때 다음 단계에 채취한 혈액의 젖산을 예측했다. 다음 표본이 있는 전환만 평가했다. 한 사람의 전 구간을 빼고 다른 사람들로 학습한 뒤, 제외한 사람의 절대오차를 먼저 평균했다. 마지막에 26명에게 같은 가중치를 줬다.",
            "At the end of each stage from 1.5 to 3.5 W/kg we predicted lactate at the next stage, conditional on a recorded sample. Each test fold excluded one person across all stages. We averaged absolute errors within person, then gave the 26 people equal weight.",
        )
        + table(
            [t("입력과 방법", "Inputs and method"), "MAE"],
            [[t(k, e), num(errors[name], 3)] for name, k, e in methods],
            t(
                "표 2. 사람별 평균 절대오차의 평균 (mmol/L)",
                "Table 2. Participant-mean absolute error (mmol/L)",
            ),
        )
        + "<figure>"
        + interval(primary, t)
        + "<figcaption>"
        + t(
            f"그림 2. 네 부위 모형에서 부하별 평균 모형을 뺀 오차 차이는 {change} mmol/L였다. 사람 단위로 10,000회 복원 추출한 뒤 매번 다시 학습했다. 같은 사람의 복제본은 모두 함께 제외했다. 95% 백분위 구간은 {ci}이다.",
            f"Figure 2. Four sites minus the power mean gave {change} mmol/L. We refit on 10,000 bootstrap samples of people, holding out all copies of a test rider together. The 95% percentile interval was {ci}.",
        )
        + "</figcaption></figure>"
        + h("최근 혈액값을 알고 있다면", "When blood values are available")
        + p(
            f"직전 혈액값과 그 변화량을 넣으면 오차는 {num(errors['recent'], 3)} mmol/L였다. 여기에 네 부위를 모두 더했을 때 오차가 {num(errors['both'], 3)}으로 커졌다. {primary['pairs']['both-recent']['improved']}명에서만 오차가 줄었다.",
            f"Recent blood level and change gave an error of {num(errors['recent'], 3)} mmol/L. Adding all four optical sites raised error to {num(errors['both'], 3)}. Only {primary['pairs']['both-recent']['improved']} riders improved.",
        )
        + p(
            f"측정 구간을 단계 시작 후 48초 이상 108초 미만으로 앞당긴 민감도 분석에서는 네 부위와 부하별 평균의 오차 차이가 {num(study['earlier']['pairs']['four-mean']['delta_mae'], 3)} mmol/L였다. 두 구간과 비교 모형은 점수 계산 전에 정했다.",
            f"Moving the optical windows to [48, 108) seconds yielded {num(study['earlier']['pairs']['four-mean']['delta_mae'], 3)} mmol/L versus the power mean. We specified both windows and the comparisons before scoring.",
        ),
    )
    stage_table = table(
        [
            "W/kg",
            "n",
            t("부하", "Power"),
            t("네 부위", "Four"),
            t("최근 혈액", "Blood"),
        ],
        [
            [
                num(d["power"], 1),
                d["participants"],
                *[num(d["mae"][k], 3) for k in ("mean", "four", "recent")],
            ]
            for d in primary["by_target_w_kg"]
        ],
        t(
            "표 3. 다음 단계 부하별 절대오차 평균 (mmol/L)",
            "Table 3. Mean absolute error by next load (mmol/L)",
        ),
    )
    fourth = page(
        4,
        t("재현과 한계", "Replication"),
        "<h1>"
        + t("낮은 강도에서 커진 오차", "Larger errors at lower loads")
        + "</h1>"
        + p(
            "네 부위를 넣자 3과 3.5 W/kg에서 오차가 줄었고 2와 2.5 W/kg에서는 커졌다. 운동을 중단할 사람이나 다른 순서의 부하에서도 이 결과가 유지될지는 알 수 없다.",
            "Four sites helped at 3 and 3.5 W/kg and hurt at 2 and 2.5 W/kg. This design cannot predict who stops or how the signals would change under a different order of loads.",
        )
        + stage_table
        + h("신호 처리와 학습", "Signals and estimation")
        + p(
            f"원신호 {study['nirs_rows']:,}건과 운동 중 채혈 {study['blood_stages']}건을 확인했다. 센서마다 2단계 첫 시각을 맞추고 단계 번호와 시각을 함께 검사했다. 각 단계에서 108초 이상 168초 미만에 24건 이상이면 0을 포함해 평균했다. 부위마다 준비운동 및 직전 단계 대비 변화량을 구했다.",
            f"We checked {study['nirs_rows']:,} raw optical readings and {study['blood_stages']} exercise blood samples. We aligned each sensor to its first stage-two reading and checked labels against time. We averaged at least 24 samples in [108, 168) seconds, keeping zeros. Each site supplied changes from warm-up and the preceding stage.",
        )
        + p(
            "훈련 자료로 다음 부하별 평균을 뺀 뒤 각 입력을 RMS(제곱 평균의 제곱근)로 나눴다. 잔차 제곱합에 회귀계수 제곱합의 20배를 더해 최소화하고, 해당 부하의 훈련 평균을 더했다.",
            "We centered outcomes and features by target power in training. We scaled features by training root mean square and minimized residual sum of squares plus 20 times the sum of squared slopes. We then restored each target’s training mean.",
        )
        + h("3D에서 읽을 수 있는 범위", "Reading the body view")
        + p(
            "광학 신호에는 산소 공급과 소비, 피하 조직, 센서 위치가 함께 작용한다. 90 rpm에서 2초는 페달 세 바퀴다. 회전 각도별 신호나 젖산의 발생 부위는 알 수 없다. 다른 양측 자료에서 25명의 신호가 겹쳐 독립 검증에서 제외했다. 부하와 경과 시간도 함께 늘었다. 다음에는 다른 집단에서 두 요인을 분리해 검증해야 한다.",
            "Oxygen delivery, use, tissue depth and sensor placement all affect the signal. Two seconds span three turns at 90 rpm. Crank-specific responses and sites of lactate production remain unresolved. We found overlapping traces for 25 riders in a bilateral release. An independent cohort should separate power from elapsed time, which increased together here.",
        )
        + '<div class="sources"><p>Sendra-Perez, Priego-Quesada &amp; Encarnación-Martínez (2023). '
        + link("https://doi.org/" + study["data"], "자료 v1", "Data v1")
        + " · "
        + link("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0", "CC BY 4.0")
        + " · "
        + link("https://doi.org/10.1088/1361-6579/ad1457", "측정 연구", "Study")
        + " · "
        + link("https://doi.org/10.1007/s00421-024-05593-1", "측정 방법", "Methods")
        + " · "
        + link("https://doi.org/10.17632/xp5s77y7zj.2", "중복 확인", "Overlap")
        + "</p><p>"
        + resource("2499427", "MUSCLE_OXYGEN_PROTOCOL.md", "분석 계획", "Analysis plan")
        + " · "
        + resource("main", "MUSCLE_OXYGEN.md", "재현 절차", "Replication")
        + " · "
        + resource("26e6200", "muscle_oxygen.json", "모든 결과", "Results")
        + " · "
        + link("../#world/oxygen", "3D 보기 ↗", "3D view ↗")
        + "</p></div>",
    )
    return f'<article lang="{lang}">' + first + second + third + fourth + "</article>"


def render():
    data = load()
    start = head("네 근육의 산소 신호와 혈중 젖산 · Muscle oxygen and blood lactate")
    start = start.replace(
        "section:nth-child(2) tbody tr:nth-child(2)",
        "section:nth-child(3) tbody tr:nth-child(2)",
    )
    start = (
        start.replace("10.8pt", "11.65pt")
        .replace("11.4pt", "12.45pt")
        .replace(".sources{margin-bottom:1rem}", ".sources{margin:1rem 0}")
        .replace(".plots{display:grid;", ".plots{margin-top:.75rem;display:grid;")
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
