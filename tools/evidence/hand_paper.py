"""Rebuild the English and Korean hand measurement report with --write."""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import struct
from pathlib import Path

if __package__:
    from .study_layout import head, num, table
else:
    from study_layout import head, num, table

ROOT = Path(__file__).resolve().parents[2]
PAPER = ROOT / "docs/research/hand.html"
REPO = "https://github.com/yj-yu/human-worldmodel/blob/"
FILES = {
    "tools/evidence/wrist_channel.json": "21dcc815111abbb0eb88affcf7a8287ae30fa7523ff99438af47ca1a852d2155",
    "tools/evidence/finger_goal.json": "f4fc8bd89059047aaa2b93877fb7b1fb2c3678309389d7eca22693c462e8f824",
    "src/human_worldmodel/studio3d/assets/hwm_hand_data.js": "52107618f511145084b96e6919db68967ec0150cecd9c4bbf06ebf19b3bf54be",
}


def load():
    data = []
    for location, expected in FILES.items():
        file = ROOT / location
        raw = file.read_bytes()
        if hashlib.sha256(raw).hexdigest() != expected:
            raise ValueError("Review changed hand results in " + location)
        s = raw.decode()
        if file.suffix == ".js":
            s = s.split("HandData = ", 1)[1].removesuffix(";\n")
        data.append(json.loads(s))
    return data


def chart(clip, key, t):
    """Use the very same rounded means as the interactive replay."""
    row = clip["gestures"][key]
    raw = base64.b64decode(row["curve"], validate=True)
    values = list(struct.iter_unpack("<" + str(3 * row["channels"]) + "h", raw))
    title = (
        key
        + " · "
        + (
            t("손목 굽히기", "Wrist flexion")
            if key == "B13"
            else t("손목 펴기", "Wrist extension")
        )
    )
    svg = [
        f'<svg role="img" aria-label="{title}" viewBox="0 0 335 188"><title>{title}</title><text x="38" y="17" class="axis">{title}</text>'
    ]
    for v in [-60, -30, 0, 30]:
        y = 66 - v * 1.19
        svg.append(
            f'<path class="grid" d="M38 {y}H320"/><text x="33" y="{y + 4}" text-anchor="end">{num(v, 0)}°</text>'
        )
    for i in range(6):
        x = 38 + i * 56
        svg.append(f'<text x="{x}" y="172" text-anchor="middle">{i} s</text>')
    for c, style in [(22, "slow"), (20, "usual")]:
        points = []
        for i, q in enumerate(values):
            t0 = min(3 * i, row["frames"] - 1) / clip["hz"]
            points.append(f"{38 + 56 * t0:.2f},{66 - 1.19 * q[c] / 100:.2f}")
        svg.append(
            f'<polyline data-code="{key}" data-channel="{c + 1}" class="trace {style}" points="{" ".join(points)}"/>'
        )
    return "".join(svg) + "</svg>"


def forest(study, t):
    title = t(
        "동작명을 제공했을 때의 평균 절대 오차 차이",
        "Change in mean absolute error when the cue was provided",
    )
    parts = [
        f'<figure><svg viewBox="0 0 620 132" role="img" class="forest" aria-label="{title}"><title>{title}</title>'
    ]

    def x(v):
        return 528 + v * 294

    for tick in (-1.2, -0.9, -0.6, -0.3, 0):
        xp = x(tick)
        parts.append(
            f'<path class="grid" d="M{xp} 10V103"/><text x="{xp}" y="121" text-anchor="middle">{num(tick, 1)}°</text>'
        )
    for j, code in enumerate(("10", "20", "40")):
        h = study["horizons"][code]
        ms = num(int(code) * 1000 / 39.6, 0)
        cy = 22 + j * 32
        point = x(h["delta"])
        left = x(h["lower"])
        right = x(h["upper"])
        tone = "usual" if code == "20" else "slow"
        parts.append(
            f'<text x="4" y="{cy + 4}">{ms} ms</text><g class="{tone}"><path class="ci" d="M{left:.2f} {cy}H{right:.2f}"/><path class="end" d="M{left:.2f} {cy - 6}v12M{right:.2f} {cy - 6}v12"/><circle cx="{point:.2f}" cy="{cy}" r="5"/></g><text x="614" y="{cy + 4}" text-anchor="end">{num(h["delta"], 3)}°</text>'
        )
    caption = t(
        "그림 2 · 같은 이력과 시각을 쓰는 회귀 모형끼리 비교했다. 왼쪽일수록 동작명이 더 도움이 됐다. 가운데 행이 주 평가다.",
        "Figure 2 · Regressions use the same history and clock. Further left means more benefit from the cue. The middle row is primary.",
    )
    return "".join(parts) + f"</svg><figcaption>{caption}</figcaption></figure>"


def edition(data, lang):
    audit, study, clip = data

    def t(ko, en):
        return ko if lang == "ko" else en

    def page(i, subtitle, content):
        stamp = t(
            "연구 초안 22 · 동료 심사 전", "Research draft 22 · Before peer review"
        )
        return f"""<section>
<div class="folio"><span>{stamp}</span><span>{subtitle}</span></div>
{content}
<footer><span>Human Worldmodel · CeTI-Age</span><span>{i} / 4</span></footer>
</section>"""

    def h(ko, en):
        return f"<h2>{t(ko, en)}</h2>"

    def p(ko, en, style=""):
        return f'<p class="{style}">{t(ko, en)}</p>'

    def link(path, ko, en):
        return f'<a href="{path}">{t(ko, en)}</a>'

    def resource(revision, path, ko, en):
        return link(REPO + revision + "/tools/evidence/" + path, ko, en)

    counts = audit["counts"]
    pitch, yaw = audit["channels"][-2:]
    n = num(counts["test_frames"], 0)
    negative = num(pitch["negative_offset"], 0)
    before = study["post_hoc_wrist_direction"]
    first = before["center"]
    estimate = study["horizons"]["20"]
    action = estimate["mae"]
    pt = first["pitch_opposite"]
    wrist_names = [t("영점 보정", "Offset only"), t("재보정", "Recalibrated")]
    charts = "".join(chart(clip, k, t) for k in ["B13", "B14"])
    legend = (
        '<div class="legend">'
        + "".join(f"<span>{name}</span>" for name in wrist_names)
        + "</div>"
    )
    notes = t(
        "그림 1 · 우세손에 낀 장갑의 손목 굽힘 신호. 각 시점에 개인별 반복을 먼저 평균한 뒤 63명의 평균을 냈다. 시각은 녹화 시작 기준이다. 실선과 점선은 같은 기록에서 나온 두 보정본이다.",
        "Figure 1 · Wrist pitch from the glove on the dominant hand. At each time from recording onset we averaged repetitions per person, then averaged the 63 people. Both traces come from the same recordings.",
    )
    fig = f'<figure>{legend}<div class="plots">{charts}</div><figcaption>{notes}</figcaption></figure>'

    def changes(k):
        values = first["changes"][k]["mean"]
        return [num(values[i]) + "°" for i in (0, 2)]

    main = page(
        1,
        t("손목 운동", "Wrist movement"),
        "<h1>"
        + t(
            "손목을 펴도 같은 방향으로 보이는 이유",
            "Why flexion and extension can point the same way",
        )
        + "</h1>"
        + p(
            f"성인 63명이 손목을 굽혔다가 펴는 두 과제를 각각 수행했다. 영점만 보정한 장갑 기록에서 두 동작의 신호 변화가 서로 반대인 사람은 {pt[0]}명이었다. 재보정 기록에서는 {pt[1]}명이었다.",
            f"Sixty-three adults performed two separate tasks, wrist flexion and extension. Changes in the two pitch signals had opposite signs for {pt[0]} people with offset calibration and for {pt[1]} after recalibration.",
            "lead",
        )
        + fig
        + p(
            "장갑은 손목과 손가락 움직임을 22개 채널로 기록한다. 공개 자료에는 같은 측정에 대해 영점만 맞춘 파일과 추가 보정을 거친 파일이 있다. 손목 굽힘에 해당하는 21번째 열을 비교했다.",
            "The glove records hand movement on 22 channels. The archive contains an offset-only file and a further calibrated file for the same acquisition. We compared column 21, labelled wrist pitch.",
        )
        + h("곡선의 어느 구간을 비교했나", "Comparing changes within each person")
        + p(
            "첫 20개 표본에서 구한 평균을 가운데 60개 표본의 평균에서 뺐다. 개인별로 두 과제의 변화량을 곱해 음수가 되는 사람을 셌다. 변화가 0인 경우는 반대 방향으로 세지 않았다.",
            "For each task we subtracted the mean of the first 20 samples from the mean of the central 60. A participant counted when the product of the two changes was strictly negative. Zero never qualified.",
        )
        + table(
            [t("굽힘 축", "Pitch"), *wrist_names],
            [
                [t("굽히기 평균", "Mean flexion change"), *changes("B13")],
                [t("펴기 평균", "Mean extension change"), *changes("B14")],
                [t("반대 방향", "Opposite signs"), f"{pt[0]} / 63", f"{pt[1]} / 63"],
            ],
            t(
                "표 1 · 두 과제의 신호 변화",
                "Table 1 · Signed changes across the two tasks",
            ),
        )
        + p(
            "가운데 구간을 20개 또는 100개 표본으로 바꾸면 각각 58명과 54명에서 3명으로 줄었다. 시작 대신 마지막 20개 표본을 기준으로 삼으면 60명에서 11명으로 줄었다.",
            "Replacing the central window with 20 or 100 samples gave 58 versus 3 and 54 versus 3, respectively. Taking the final 20 samples as baseline gave 60 versus 11.",
        )
        + p(
            "보정본의 관계를 다른 동작에서 확인했다. 손가락 예측을 평가하다가 발견한 후속 분석이다.",
            "We checked the link between the two releases on other movements. This follow-up arose during a finger forecasting project.",
            "note",
        ),
    )
    mapping = page(
        2,
        t("동작을 바꾼 검증", "Cross-action check"),
        "<h1>"
        + t(
            "다른 36개 동작에서도 부호는 사라졌다",
            "The sign disappeared in 36 other movements",
        )
        + "</h1>"
        + p(
            "CeTI-Age의 손목 네 과제에서 21번 채널 값을 짝지었다. 영점 보정값 x로부터 재보정값 y를 나타내기 위해 사람별로 세 가지 식을 적합했다. 각 식에 쓰인 계수는 하나다.",
            "We paired channel 21 of the CeTI-Age releases for four wrist exercises. For each person we fitted three single-coefficient models from offset-only x to recalibrated y.",
        )
        + '<div class="formula"><b>y = ax　 ·　 y = b|x|　 ·　 y = cx²</b>'
        + p(
            "절편은 0으로 고정했다. 같은 사람의 다른 동작에는 계수를 다시 맞추지 않았다.",
            "All intercepts were zero. We froze each fit before testing it on that person's other actions.",
        )
        + "</div>"
        + p(
            f"네 과제의 1,472회 기록에서 계수를 구했다. 나머지 13,409회에서 제곱식으로 얻은 값은 모든 {n}개 표본에서 재보정값과 0.000001° 이내로 일치했다.",
            f"Calibration used 1,472 trials of the four exercises. Across 13,409 other trials the square law reproduced all {n} recalibrated values to within 0.000001°.",
            "lead",
        )
        + table(
            [
                t("함수", "Function"),
                t("평균 절대 오차", "Mean |error|"),
                t("최대 절대 오차", "Max |error|"),
                t("전 표본 일치", "All pass"),
            ],
            [
                [
                    label,
                    num(pitch[k]["mean_error"], 3) + "°"
                    if k != "square"
                    else "&lt; 10⁻¹²°",
                    num(pitch[k]["max_error"], 3) + "°"
                    if k != "square"
                    else "&lt; 10⁻¹¹°",
                    str(pitch[k]["within_tolerance_people"]) + " / 63",
                ]
                for label, k in [("x", "linear"), ("|x|", "absolute"), ("x²", "square")]
            ],
            t(
                "표 2 · 다른 동작에 그대로 적용한 결과",
                "Table 2 · Within-person results on other tasks",
            ),
        )
        + p(
            f"입력에서는 {negative}개가 음수였다. 63명 모두 양수와 음수 입력이 있었고 출력은 전부 0 이상이었다. 소수점 여덟 자리에서 두 종류의 제곱 계수가 관찰됐다.",
            f"{negative} inputs were negative. All 63 people had inputs of both signs and only nonnegative outputs. There were two distinct quadratic scales to eight decimal places.",
        )
        + table(
            [
                t("과제", "Test set"),
                t("시점", "Frames"),
                t("음수 입력", "Negative x"),
                t("음수 출력", "Negative y"),
            ],
            [
                [
                    label,
                    num(q["frames"], 0),
                    num(q["pitch_negative_before"], 0),
                    num(q["pitch_negative_after"], 0),
                ]
                for key, label in [
                    ("A", t("손가락", "Fingers")),
                    ("B", t("손 자세", "Postures")),
                    ("C", t("쥐기", "Grasps")),
                ]
                for q in [audit["test_families"][key]]
            ],
            t(
                "표 3 · 적합에 쓰지 않은 동작의 손목 굽힘 채널",
                "Table 3 · Wrist pitch on movements excluded from fitting",
            ),
        )
        + h("모든 채널의 현상일까?", "Did other channels behave this way?")
        + p(
            f"같은 방법으로 22개 채널을 점검했다. 모든 참가자가 제곱식 기준을 통과한 채널은 굽힘 축 하나였다. 옆으로 꺾는 축에서는 제곱식의 최대 오차가 {num(yaw['square']['max_error'], 1)}°였다. 손가락 예측에 쓴 12개 채널은 모두 부호를 유지하는 선형식에 맞았다.",
            f"We repeated the check on all 22 channels. Only wrist pitch met the square-law criterion in everyone. For side-to-side wrist motion, maximum error reached {num(yaw['square']['max_error'], 1)}°. The twelve finger channels used for prediction each followed a sign-preserving linear relation.",
        )
        + p(
            "두 파일의 관계를 검사했다. 표본 수는 기록 길이를 나타내며, 독립적인 사람은 63명이다.",
            "This is a check of file representations. Frame counts describe recording length. The sample contains 63 distinct people.",
            "note",
        ),
    )

    def scores(key, ko, en):
        return [t(ko, en)] + [
            num(study["horizons"][q]["mae"][key], 3) + "°" for q in ("10", "20", "40")
        ]

    methods = [
        scores("hold", "현재 각도 유지", "Hold posture"),
        scores("velocity", "속도 유지", "Keep velocity"),
        scores("one_more", "직전 변화 한 번", "One more change"),
        scores("clock", "동작별 평균 각도", "Cue mean"),
        scores("mean_change", "동작별 평균 변화", "Add cue change"),
        scores("blind", "동작명 제외", "Cue withheld"),
        scores("goal", "동작명 포함", "Cue provided"),
    ]
    comparison = page(
        3,
        t("손가락 예측", "Finger forecasts"),
        "<h1>"
        + t(
            "동작명을 알면 반 초 뒤의 손가락 각도를 더 잘 맞힐까?",
            "Can an action cue help predict finger angles half a second ahead?",
        )
        + "</h1>"
        + p(
            f"주 평가 시점은 505 ms였다. 동일한 회귀 모형에 동작명을 추가하자 평균 절대 오차가 {num(action['blind'])}°에서 {num(action['goal'])}°로 줄었다. 직전 4프레임의 변화를 한 번만 더하는 방법의 오차는 {num(action['one_more'])}°였다.",
            f"At the primary horizon of 505 ms, revealing the action label reduced mean absolute error from {num(action['blind'])}° to {num(action['goal'])}° for matched regressions. Adding the last four-frame displacement once gave {num(action['one_more'])}°.",
            "lead",
        )
        + p(
            "40개 동작의 반복 기록에서 한 사람을 통째로 빼고 나머지 사람으로 학습했다. 두 모형에 현재 손가락 각도, 4프레임과 12프레임 동안의 변화, 기록 시작 후 경과 시간과 과제 길이를 제공했다. 손목 두 채널은 사용하지 않았다.",
            "For each held-out person we trained on all other people. Both models received current angles, changes over four and twelve frames, elapsed time and planned recording duration. We excluded both wrist channels.",
        )
        + table(
            [t("방법", "Rule"), "253 ms", "505 ms", "1,010 ms"],
            methods,
            t(
                "표 4 · 검지부터 새끼까지 12개 관절의 평균 절대 오차",
                "Table 4 · Mean absolute error over 12 joints from index to little finger",
            ),
        )
        + forest(study, t)
        + p(
            f"505 ms에서 동작명을 넣었을 때 {estimate['improved']}명이 개선됐다. 평균 차이는 {num(estimate['delta'], 3)}°였다. 사람을 단위로 10,000번 다시 뽑은 차이의 중앙 95%는 {num(estimate['lower'], 3)}°에서 {num(estimate['upper'], 3)}°였다. 재학습과 측정 오차는 반영되지 않는다.",
            f"With the cue, {estimate['improved']} people improved at 505 ms. The paired difference was {num(estimate['delta'], 3)}°. The middle 95% of 10,000 person-level bootstrap estimates ranged from {num(estimate['lower'], 3)}° to {num(estimate['upper'], 3)}°, holding fits fixed and excluding measurement uncertainty.",
        )
        + p(
            "앞선 12프레임의 평균 절대 변화가 5° 이상인 구간에서는 동작명을 넣은 모형이 5.44°, 직전 변화를 한 번 더하는 방법이 5.69°였다. 움직임 구간과 1초 뒤의 차이는 후속 연구에서 다시 검증할 가치가 있다.",
            "When the past 12 frames showed at least 5° of mean absolute movement, the cued model reached 5.44° versus 5.69° for one more change. Movement periods and the one-second horizon merit separate replication.",
        )
        + p(
            "주 평가에서 단순한 두 기준을 모두 이겨야 한다는 조건을 충족하지 못했다. 앱은 집단 곡선을 재생한다.",
            "The primary model missed the requirement to beat both simple baselines. The application replays group curves.",
            "note",
        ),
    )
    details = page(
        4,
        t("방법과 한계", "Methods and limits"),
        "<h1>"
        + t("어디까지 해석할 수 있나", "What the data can establish")
        + "</h1>"
        + p(
            "제곱하면 x와 −x가 같은 값이 된다. 재보정된 굽힘 채널 하나로 방향을 복원할 수 없다. 다른 센서나 과제 지시에는 방향 단서가 남아 있을 수 있다.",
            "Squaring sends x and −x to the same value. Recalibrated pitch alone cannot recover the original sign. Other sensors or instructions may still carry directional cues.",
            "lead",
        )
        + h("자료와 품질 관리", "Record selection")
        + p(
            "성인 63명은 앉아서 영상 속 동작을 따라 했다. 39.6 Hz의 보정 기록 14,885개 중 110개에서 과제 길이를 넘은 뒷부분을 잘랐다. 완전히 같은 두 쌍의 파일 네 개를 모두 빼고 남은 14,881개는 두 보정본이 짝지어졌다. 개인별 과제당 반복은 2~9회였다.",
            "Seated adults followed movement videos. Of 14,885 recalibrated trials at 39.6 Hz, 110 had extra trailing frames which we trimmed. After excluding all four copies in two duplicate pairs, 14,881 trials matched across releases. People had 2–9 repetitions per cue.",
        )
        + h("검증의 경계", "Boundaries of the checks")
        + p(
            "손목 검증은 굽힘 축의 이상을 먼저 본 뒤 정한 후속 분석이다. 같은 장비와 같은 사람의 다른 동작을 썼다. 원래 보정 코드의 동작과 실제 관절각의 정확도는 이 비교로 확정할 수 없다. 양방향 동작을 관절각도계와 함께 기록해 검증해야 한다.",
            "We planned the calibration check after seeing the pitch pattern. It uses different tasks from the same people and equipment. It cannot establish the original algorithm or answer which file is closer to anatomy. Record signed movements alongside an independent goniometer to test that question.",
        )
        + p(
            "손가락 모형은 과제별 또는 같은 길이의 평균 궤적에서 벗어난 부분을 릿지 회귀로 학습했다. 오차는 시점, 반복, 과제, 사람 순으로 평균했다. 한 시점의 예측으로 연속 제어나 접촉력을 평가할 수 없다.",
            "The finger regression used a ridge fit to deviations from task-specific or duration-specific trajectories. Errors were averaged over times, repeats, actions and then people. Single-step predictions cannot validate continuous control or contact forces.",
        )
        + h("독립 계산과 화면에서의 사용", "Independent calculation and display")
        + p(
            "두 번째 검증은 별도의 CSV 판독기로 굽힘 동작에서 사람별 한 표본만 사용해 계수를 정했다. 모든 검증 시점에서 제곱 관계가 다시 확인됐다. 3D 손목은 영점 보정 신호의 첫 표본 대비 변화를 기본으로 쓰며 두 보정본을 바꿔 볼 수 있다.",
            "A second CSV reader set the scale from just one flexion sample per person. The quadratic relation again held for every test frame. The default 3D wrist uses offset-only changes from the first sample. Both calibrations are available.",
        )
        + p(
            "모형은 서로 다른 사람들의 우세손 평균을 오른손 해부 구조에 옮긴다. 겹침과 힘, 물체 위치를 측정하지 않았다. 개인의 관절 가동범위나 재활 상태를 판단할 수 없다.",
            "The display maps the mean dominant-hand trace to a right-hand atlas. Contact, forces and object location were unobserved. It cannot assess an individual's range of motion or rehabilitation progress.",
        )
        + h("자료와 재현", "Sources and reproducibility")
        + '<div class="sources"><p>Muschter et al. (2023). Coming in handy · CeTI-Age. '
        + link("https://doi.org/10.1038/s41597-023-02738-3", "논문", "Paper")
        + " · "
        + link(
            "https://doi.org/10.6084/m9.figshare.23502060.v1",
            "자료 v1 · CC0",
            "Data v1 · CC0",
        )
        + "</p><p>"
        + resource(
            "0ed42dc", "FINGER_GOAL_PROTOCOL.md", "손가락 예측 계획", "Finger protocol"
        )
        + " · "
        + resource(
            "91816ae",
            "WRIST_CHANNEL_PROTOCOL.md",
            "동작 간 검증 계획",
            "Cross-action protocol",
        )
        + " · "
        + resource("main", "FINGER_GOAL.md", "예측 재현", "Forecast replication")
        + " · "
        + resource("main", "WRIST_CHANNEL.md", "센서 검증 재현", "Channel audit")
        + "</p></div>"
        + '<div class="actions">'
        + link("../#world/hand/b14", "손목 두 보정 비교 ↗", "Compare wrist views ↗")
        + link("../#world/hand", "손가락 각도 조절 ↗", "Explore finger angles ↗")
        + "</div>",
    )
    return (
        f'<article lang="{lang}">'
        + main
        + mapping
        + comparison
        + details
        + "</article>"
    )


def render():
    data = load()
    start = head(
        "손목 신호의 방향과 손가락 예측 · Glove calibration and finger forecasts"
    )
    start = start.replace(
        "section:nth-child(2) tbody tr:nth-child(2)",
        "section:nth-child(2) tbody tr:last-child",
    )
    start = start.replace("10.8pt", "11.35pt")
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
