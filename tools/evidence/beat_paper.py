"""Typeset the exploratory paired-interval study in Korean and English.

Use python -m tools.evidence.beat_paper --write after checking both
aggregate reports. The renderer never needs the original recordings.
"""

from __future__ import annotations

import argparse
from html import escape
import math

from . import beat_report as data
from .motor_paper import BLUE, CSS, INK, MUTED, REPO, ROOT, RUST, TEAL, figure, line, rect, svg, text
from .study_layout import head, num, table

TITLE = "호흡으로 다음 박동을 예측할 수 있을까 · Can breathing improve a next-beat forecast?"
PAGE = ROOT / "docs/research/beat.html"
PLAN = "5768095c41684b554bf01e7b84a38f5303869581"
DECISION = "f953c1a037a7263caee57b2f7b6d5823d571bdb6"
CHANNELS = "e5c4be51860b41b9bcca345d5a43e00d6c25e98a"
RESULTS = "171cceefc534866eb782b997153d20d8d3b4e34e"
BROWSER = "47794e299235ceae092bf944b9590db3d6914425"


def sign(x):
    return ("+" if x > 0 else "") + num(x, 3)


def paired(rows, names, t):
    def x(v):
        return 375 + 51 * v

    b = rect(0, 79, 720, 35, "#fdf0e8", 5)
    for k in range(-4, 5):
        b += line(x(k), 38, x(k), 224, *((INK, 1.4) if k == 0 else ()))
        b += text(x(k), 242, f"{k:+}" if k else "0", MUTED, 13)
    b += text(172, 21, t("호흡 추가 쪽이 유리", "Favors breathing"), TEAL, 14, "start", 650)
    b += text(579, 21, t("간격 8개 쪽이 유리", "Favors eight intervals"), RUST, 14, "end", 650)
    b += text(702, 21, t("개선 인원", "Improved"), INK, 13, "end", 550)
    for i, (name, row) in enumerate(zip(names, rows, strict=True)):
        y = 59 + 37 * i
        d = row["difference_ms"]
        c = TEAL if not i else RUST if i == 1 else BLUE
        b += text(7, y + 5, name, c, 14, "start", 620 if i < 2 else 450)
        a, z = map(x, d["ci95"])
        b += line(a, y, z, y, c, 2.7)
        for p in a, z:
            b += line(p, y - 6, p, y + 6, c, 1.5)
        u = x(d["mean"])
        b += rect(u - 5, y - 5, 10, 10, c, 5)
        b += text(702, y + 5, f"{d['win']} / {row['people']}", c, 14, "end", 580)
    b += text(
        374,
        266,
        t("참가자별 평균 절대오차 차이의 평균 (ms)", "Mean paired difference in absolute error (ms)"),
        INK,
        14,
    )
    return svg(t("참가자 쌍으로 계산한 95% 구간", "Paired 95% intervals across recordings"), 720, 276, b)


def timeline(t):
    def x(sec):
        return 39 + sec * 2.14

    a = text(
        39,
        20,
        t("처음 300초 · 각 기록의 표본 시계", "First 300 s on the recording clock"),
        INK,
        15,
        "start",
        650,
    )
    for start, stop, color in [
        (0, 20, "#b8c6ce"),
        (20, 120, TEAL),
        (120, 260, BLUE),
        (260, 300, "#b8c6ce"),
    ]:
        a += rect(x(start), 38, x(stop) - x(start) - 2, 34, color, 2)
    a += text(x(70), 60, t("개인별 보정", "Personal fit"), "white", 15, "middle", 650)
    a += text(x(190), 60, t("직전 정보만 보고 평가", "One-step evaluation"), "white", 15, "middle", 650)
    for point in (0, 20, 120, 260, 300):
        a += text(x(point), 91, str(point) + " s", INK, 13)
    a += text(
        39,
        131,
        t("한 시점 t · 호흡 특징 한 개의 예", "At a single beat t · one of four features"),
        INK,
        15,
        "start",
        650,
    )

    def u(sec):
        return 512 + 69 * sec

    a += rect(u(-6.25), 151, 6 * 69, 14, BLUE, 1)
    a += rect(u(-0.5), 177, 0.25 * 69, 14, TEAL, 1)
    a += text(312, 163, t("이전 6초 평균", "6 s mean"), "white", 13, "middle", 650)
    a += text(u(-0.5) - 10, 189, t("이전 0.25초 평균", "0.25 s mean"), TEAL, 14, "end", 600)
    a += line(u(0), 135, u(0), 218, INK, 1.4)
    a += text(u(0), 131, "t", INK, 16, "middle", 700)
    a += text(u(-6.25), 209, "−6.25 s", INK, 13)
    a += text(u(-0.25), 209, "−0.25 s", INK, 13, "end")
    a += rect(521, 148, 159, 41, "#fdf0e8", 4)
    a += text(600, 174, t("다음 간격은 미지수", "Unknown next RR"), RUST, 14, "middle", 620)
    return svg(t("학습과 평가 경계", "Calibration and test timing"), 720, 227, a)


def oscillator(gain, t):
    # Synthetic, continuous integral. The same equation is evaluated in JS.
    b = ""

    def x(p):
        return 51 + p * 626

    for a in range(3):
        b += line(51, 43 + 28 * a, 677, 43 + 28 * a)
    for a in range(5):
        b += line(x(a / 4), 33, x(a / 4), 177)
        b += text(x(a / 4), 194, f"{25 * a}%", MUTED, 13)
    for j in [-1, 0, 1]:
        b += text(43, 76 - j * 28, num(75 * (1 + j * gain), 1), INK, 13, "end")
    b += text(
        51,
        18,
        t("시각화 예시 · 심박수 (회/분)", "Illustration · heart rate (beats/min)"),
        INK,
        14,
        "start",
        650,
    )
    b += line(51, 71, 677, 71, BLUE, 2.2)
    points = " ".join(
        f"{x(v / 400):.2f},{71 - 28 * math.cos(math.tau * (v / 400 - 0.205)):.2f}" for v in range(401)
    )
    b += f'<polyline points="{points}" fill="none" stroke="{RUST}" stroke-width="2.8"/>'
    for y, color, m in [(131, BLUE, 0), (166, RUST, gain)]:
        b += line(x(0), y, x(1), y)
        b += text(36, y + 5, "A" if not m else "B", color, 14, "end", 650)
        for i in range(5):
            lo, hi = 0.0, 1.0
            for _ in range(64):
                p = (lo + hi) / 2
                cycles = 0.6 + 5 * (
                    p + m * (math.sin(math.tau * (p - 0.205)) + math.sin(math.tau * 0.205)) / math.tau
                )
                if cycles < i + 1:
                    lo = p
                else:
                    hi = p
            b += line(x(hi), y - 11, x(hi), y + 10, color, 3.2)
    b += text(
        364, 215, t("한 호흡 내 위치 · 한 주기는 4초", "Position within a four-second breath"), INK, 13
    )
    return svg(t("한 호흡의 박동 시점 예시", "Two illustrative clocks over one breath"), 720, 222, b)


def edition(source, lang):
    dev, ext = source
    rows = [b["all"] for b in data.blocks(dev, ext)]
    d, r = rows[:2]
    stat = r["difference_ms"]

    def t(a, b):
        return a if lang == "ko" else b

    def heading(a, b):
        return "<h1>" + t(a, b) + "</h1>"

    def h(a, b):
        return "<h2>" + t(a, b) + "</h2>"

    def p(a, b, style=""):
        attr = f' class="{style}"' if style else ""
        return f"<p{attr}>" + t(a, b) + "</p>"

    def link(url, a, b):
        return f'<a href="{escape(url, quote=True)}">' + t(a, b) + "</a>"

    def buttons(*content):
        return '<div class="actions">' + "".join(content) + "</div>"

    def src(name, commit=RESULTS):
        return REPO + commit + "/tools/evidence/" + name

    def graph(a, b, plot):
        return figure(t(a, b), [plot])

    names = [
        t("Fantasia · 개발", "Fantasia · tuning"),
        t("CEBS I · 안정", "CEBS I · base"),
        t("CEBS I · 후속", "CEBS I · later"),
        t("CEBS II · 안정", "CEBS II · base"),
        t("CEBS II · 후속", "CEBS II · later"),
    ]
    pages = []

    def page(a, b, *parts):
        n = len(pages) + 1
        pages.append(
            '<section><div class="folio"><span>HWM / 44 · '
            + t("심박과 호흡", "Beat timing")
            + "</span><span>"
            + t(a, b)
            + "</span></div>"
            + "\n".join(parts)
            + "<footer><span>"
            + t("연구 초안 · 동료평가 전", "Research draft · Before peer review")
            + f"</span><span>{n:02} / 08</span></footer></section>"
        )

    page(
        "핵심 결과",
        "Findings",
        heading(
            "호흡으로 다음 박동을 더 정확히 예측할 수 있을까?",
            "Can breathing improve a next-beat forecast?",
        ),
        p(
            "안정 시 심전도에서 최근 박동 간격만 쓰는 모델과 호흡을 함께 쓰는 모델을 비교했다. 호흡을 쓴 모델은 개발 자료에서 오차가 줄었지만, 다른 환경에서 기록한 참가자 20명에게서는 이득이 재현되지 않았다.",
            "We tested whether breathing adds predictive information to recent beat times at rest. The respiratory model improved on the development recordings. The gain did not repeat in 20 new participants recorded in a different setting.",
            "lead",
        ),
        graph(
            "그림 1. 호흡을 포함한 모델에서 직전 간격 8개를 쓴 모델의 오차를 뺐다. 선은 쌍을 유지해 참가자를 재추출한 95% 구간이다. 강조한 줄이 유일한 일차 검증이다. 아래 세 줄은 같은 사람을 다른 시점이나 유도로 평가했다.",
            "Fig. 1. Error with respiration minus error with eight past intervals. Lines are 95% paired participant bootstrap intervals. The shaded row is the sole primary test. The last three rows reuse the same participants.",
            paired(rows, names, t),
        ),
        h("예측 시점보다 사람을 단위로 비교했다", "Each person carried equal weight"),
        p(
            f"외부 검증에서는 {r['rows']:,}개 시점의 오차를 먼저 개인별로 평균했다. 간격만 쓴 모델은 {num(r['mae_ms']['history'], 3)} ms, 호흡을 쓴 모델은 {num(r['mae_ms']['fresh'], 3)} ms였다. 평균 차이는 {sign(stat['mean'])} ms였고 95% 구간은 {sign(stat['ci95'][0])}~{sign(stat['ci95'][1])} ms였다. {stat['win']}명에서 오차가 줄었다.",
            f"We first averaged absolute errors within each participant across {r['rows']:,} forecasts in total. Errors averaged {num(r['mae_ms']['history'], 3)} ms for history and {num(r['mae_ms']['fresh'], 3)} ms with respiration. The paired change was {sign(stat['mean'])} ms (95% interval {sign(stat['ci95'][0])} to {sign(stat['ci95'][1])}). Only {stat['win']} people improved.",
        ),
        p(
            "사전에 정한 성공 기준을 충족하지 못했다. 이 결과는 선택한 예측 방법과 측정 환경에 한정된다. 호흡과 심박이 연결돼 있어도 다음 박동을 더 잘 맞힌다는 보장은 없다.",
            "The procedure missed the prespecified criteria. This finding concerns the chosen prediction methods and measurements. Physiological coupling can exist without improving a particular one-step forecast.",
            "note",
        ),
        buttons(
            link("../#world/beats/study", "검증표 열기", "Open study"),
            link("../#world/beats", "3D 비교", "3D comparison"),
            link(src("BEAT_TIMING_PLAN.md", PLAN), "최초 계획", "Initial plan"),
        ),
    )

    def counts(k, stage, block):
        item = block["coverage"][stage]
        return [k, f"{item['triggers']:,}", f"{item['available']:,}", f"{item['complete']:,}"]

    page(
        "자료",
        "Recordings",
        heading("두 자료의 시간을 맞추는 법", "Two archives, two recording clocks"),
        p(
            "개발용 Fantasia는 누워서 안정 중인 두 연령군에서 20명씩 총 40명의 첫 5분을 사용했다. 호흡 채널과 교정된 ECG 주석을 원본 표본 시계에 맞췄다. 지정 인용 논문 [1]의 20명과 공개판 40개 기록을 구분했다.",
            "We used the first five minutes of each of 40 supine Fantasia recordings, 20 per age group. We aligned the respiratory channel and corrected ECG annotations on their native clock. The cited study [1] describes 20 people. The public archive contains 40 records.",
        ),
        p(
            "외부 검증은 CEBS의 새 참가자 20명에서 안정 시 흉부 밴드 호흡과 심전도 주석을 사용했다. 부정맥성 박동이 보고된 기록도 같은 규칙으로 포함했다. 같은 사람의 후속 기록에는 안정 시 보정값을 그대로 적용했다. 두 측정 사이의 기록은 사용하지 않았다.",
            "For external testing, we used basal CEBS respiratory band signals and ECG annotations from 20 new people. The record with reported ectopy followed the same eligibility rules. Later recordings reused each person's basal fit. Intervening recordings played no role.",
        ),
        table(
            [
                t("기록과 구간", "Block"),
                t("시작점", "Triggers"),
                t("목표 있음", "Labeled"),
                t("완전한 행", "Complete"),
            ],
            [
                counts(t("Fantasia · 보정", "Fantasia · fit"), "calibration", dev["development"]),
                counts(t("Fantasia · 평가", "Fantasia · test"), "test", dev["development"]),
                counts(t("CEBS I · 보정", "CEBS I · fit"), "calibration", ext["basal"]),
                counts(t("CEBS I · 평가", "CEBS I · test"), "test", ext["basal"]),
                counts(t("CEBS I · 후속", "CEBS I · later"), "test", ext["later"]),
            ],
            t(
                "표 1. 한 박동을 시작점으로 삼은 표본 수",
                "Table 1. Forecast opportunities and retained rows",
            ),
        ),
        p(
            "모든 참가자가 보정 40건, 평가 50건 이상을 충족했다. 완전한 행에는 직전 12개 간격, 다음 간격, 대조군을 포함한 모든 호흡 창이 필요했다. 배제한 참가자는 없었다.",
            "Every participant met the minima of 40 calibration rows and 50 test rows. All comparisons required 12 prior intervals, the next interval and complete respiratory windows including controls. No participants were excluded.",
        ),
        h("계산을 멈추고 기록한 두 가지 수정", "Two import decisions made before scoring"),
        p(
            "첫 개발 자료 확인에서 헤더 하나가 333 Hz를 가리켰다. 나머지 39개는 250 Hz였다. 모든 파일의 헤더를 따랐다. 외부 자료는 5,000 Hz였다.",
            "One Fantasia header specified 333 Hz, the other 39 specified 250 Hz. We followed each file header before computing development scores. CEBS used 5,000 Hz.",
        ),
        p(
            "CEBS의 첫 적재는 같은 시각의 주석 7쌍을 만나 멈췄다. 두 유도를 합치면 박동을 두 번 센다. 유도당 13,921개의 표식을 확인한 뒤, 외부 오차를 계산하기 전에 파일 순서상 첫 유도 I를 일차 분석, II를 민감도 분석으로 고정했다.",
            "The initial CEBS import stopped at seven simultaneous annotation pairs. Pooling leads counts beats twice. After counting 13,921 tags per lead, we fixed the first lead in file order (I) as primary and II for sensitivity before computing any transfer scores.",
        ),
        buttons(
            link(src("BEAT_TIMING_PLAN.md", dev["plan"]), "표본 시계 보완", "Clock addendum"),
            link(src("BEAT_TIMING_PLAN.md", CHANNELS), "유도 분리 기록", "Lead rule"),
        ),
    )

    page(
        "시간 경계",
        "Information boundary",
        heading("다음 박동에 관한 정보를 빼고 계산했다", "What could be known at a beat?"),
        p(
            "시점 t에서 끝난 최근 간격을 r, 그다음 박동까지 걸리는 시간을 y로 두었다. 두 값의 단위는 ms다. 현재 박동이 확인된 순간에 호흡 신호가 얼마나 유용한지 물었다. 박동 검출기의 실제 처리 지연과 오검출은 평가하지 않았다.",
            "At each annotated beat t, let r be the interval just completed and y the time until the next beat, both in ms. We ask how much respiration adds if the current beat is known immediately. Real detector latency and detection errors were outside this test.",
        ),
        graph(
            "그림 2. 왼쪽 회색 구간은 이력을 확보하고 오른쪽은 마지막 목표를 확인한다. 아래 막대는 t보다 0.25초 앞서 끝나는 두 호흡 창이다. 다른 시차에도 같은 계산을 적용했다.",
            "Fig. 2. The gray margins allow history and final labels. The lower bars illustrate two respiratory windows ending 0.25 s before t. The other lags use the same contrast.",
            timeline(t),
        ),
        h("호흡 신호를 요약한 네 값", "Four respiratory contrasts"),
        p(
            "각 시차 0.25, 0.75, 1.25, 1.75초에 대해 직전 0.25초의 호흡 신호 평균에서 같은 시점에 끝나는 직전 6초 평균을 뺐다. 초를 표본 수로 바꿀 때 가장 가까운 정수로 반올림하고 정확히 절반이면 올렸다. 각 창의 마지막 경계 표본은 제외했다.",
            "At lags of 0.25, 0.75, 1.25 and 1.75 s, we subtracted the preceding 6 s mean from the preceding 0.25 s mean at the same lag. Durations were rounded to the nearest native sample with halves up. Windows excluded the sample at their right boundary.",
        ),
        p(
            "대조군에는 시차를 각각 10초 늘린 신호를 사용했다. 호흡 신호가 반복될 수 있으므로 지연한 신호에도 정보가 남을 수 있다. 어떤 예측에도 전체 기록으로 계산한 평균이나 필터를 쓰지 않았다.",
            "A delayed control added 10 s to every lag. Periodic breathing can leave useful information even in this control. No forecast used a recording-wide mean or filter.",
        ),
        h("120초 시점의 분리", "Separating calibration from test"),
        p(
            "보정 시작점은 20초 이상 120초 미만이고 다음 박동도 120초 전에 있어야 했다. 평가 시작점은 120초 이상 260초 미만이었다. 목표는 300초와 기록 종료 중 더 이른 시점까지만 찾았다. 매 단계에서 실제 이전 박동을 다시 읽었다.",
            "Calibration required 20 ≤ t &lt; 120 s with the next beat strictly before 120 s. Test triggers had 120 ≤ t &lt; 260 s, with labels available by the earlier of 300 s or recording end. Each step read the actual prior beats, including earlier test observations.",
        ),
    )

    page(
        "모형",
        "Estimation",
        heading("개인별로 보정하고 같은 규칙으로 비교했다", "What passed from one cohort to the other?"),
        p(
            "앞선 연구에서는 박동 간격과 호흡의 관계를 점과정과 시변 정보량으로 다뤘다 [2–4]. 여기서는 브라우저에서 다시 학습할 수 있는 작은 선형 예측기로 다음 간격의 절대오차를 시험했다.",
            "Earlier studies examined respiration and heartbeat timing with point processes and time-varying information measures [2–4]. Here we tested absolute next-interval error with small linear predictors that could be refitted in a browser.",
        ),
        h("직전 간격에서 얼마나 달라질까", "Predicting a change from the last interval"),
        p(
            "기준선은 직전 간격 r을 반복한다. 릿지 회귀는 변화량 d = y − r을 학습한다. 개인별 보정 행에서 각 입력을 평균 0, 모집단 표준편차 1로 바꿨다. 상수인 열은 0으로 두었다. 절편 a에는 벌점을 주지 않았다.",
            "Persistence repeats r. Ridge regression targets the change d = y − r. We standardized each predictor within personal calibration using its population standard deviation. Constant columns became zero. The intercept a was unpenalized.",
        ),
        '<div class="formula"><b>min &nbsp; mean[(d − a − z·β)²] + λ ‖β‖²</b><br><b>ŷ = r + a + z·β</b></div>',
        p(
            "두 후보 모두 실제 과거 간격 k개를 최근 순서로 쓴다. 호흡을 쓰는 후보에만 네 특징을 추가한다. 예측값은 그대로 평가했다.",
            "Both families use k observed past intervals in reverse chronological order. The augmented family adds the four respiratory contrasts. Scores use the original, unclipped predictions.",
        ),
        h("개발 자료에서만 선택한 설정", "Settings selected only in Fantasia"),
        p(
            "각 후보에서 k는 2, 4, 8, 12, λ는 0.001, 0.01, 0.1, 1, 10을 시험했다. 사람별 평균 절대오차(MAE)의 평균으로 20가지 중 하나를 고르고, 동률이면 짧은 이력과 큰 벌점을 우선했다. 간격만 쓰는 최선의 모델과 직전 간격 반복 중 더 나은 쪽을 일차 비교 대상으로 정했다.",
            "Each family tried k of 2, 4, 8 or 12 and λ of 0.001, 0.01, 0.1, 1 or 10. We chose among 20 settings by the mean of participant mean absolute errors (MAE), breaking ties toward shorter histories then larger penalties. The better of selected history and persistence served as the comparator.",
        ),
        table(
            [t("선택", "Choice"), t("간격 수", "Past RR"), t("호흡 특징", "Resp. terms"), "λ", "MAE (ms)"],
            [
                [t("간격", "History"), 8, 0, "0.1", num(d["mae_ms"]["history"], 3)],
                [t("호흡 포함", "Augmented"), 4, 4, "0.1", num(d["mae_ms"]["fresh"], 3)],
            ],
            t("표 2. 개발 자료로 선택한 두 방법", "Table 2. Selected development procedures"),
        ),
        p(
            "CEBS에서는 이 설정을 바꾸지 않고 각 사람의 보정 구간으로 중심값과 회귀계수를 새로 추정했다. 새 참가자에게도 보정이 필요하다. 두 모델 모두 보정 후에는 계수를 고정했다.",
            "We carried these settings into CEBS. Every new person still needed calibration to estimate scaling and coefficients. The coefficients were then frozen for evaluation.",
            "note",
        ),
        buttons(
            link(src("BEAT_DEVELOPMENT.md", DECISION), "검증 전 설정", "Frozen choices"),
            link(src("beat_model.py"), "수치 계산", "Numerical method"),
        ),
    )

    scores = []
    for key, title in zip(
        data.METHODS,
        [
            t("직전 간격", "Repeat"),
            t("간격 8개", "8 RR"),
            t("간격 4개", "4 RR"),
            t("4 + 호흡", "4 + resp."),
            t("4 + 지연", "4 + lag"),
        ],
        strict=True,
    ):
        scores.append([title] + [num(row["mae_ms"][key], 3) for row in rows])
    diff = []
    for label, row in zip(names, rows, strict=True):
        z = row["difference_ms"]
        diff.append(
            [
                label,
                sign(z["mean"]),
                sign(z["median"]),
                " · ".join(map(sign, z["ci95"])),
                f"{z['win']}/{z['tie']}/{z['loss']}",
            ]
        )
    page(
        "예측 오차",
        "Forecast errors",
        heading("개발 단계의 이득이 재현되지 않았다", "The development gain did not carry over"),
        p(
            "외부 검증에서는 사람마다 같은 평가 시점에서 두 방법의 MAE를 계산하고 그 차이를 평균했다. 기록 순서대로 참가자 쌍을 10,000회 복원 추출했다. NumPy 난수 초기값은 82031이며, 2.5와 97.5 백분위수를 선형 보간했다.",
            "In the external cohort we measured each person's MAE on identical opportunities and averaged the paired differences. We drew 10,000 bootstrap samples of paired participants in file order with NumPy seed 82031. We used linearly interpolated 2.5th and 97.5th percentiles.",
        ),
        table(
            [t("모델", "Model"), "F", "I · b", "I · p", "II · b", "II · p"],
            scores,
            t("표 3. 사람별 MAE의 평균 (ms)", "Table 3. Equally weighted mean of individual MAEs (ms)"),
        ),
        p(
            "F는 Fantasia, I과 II는 CEBS 심전도 유도, b는 안정, p는 후속 기록이다. 각 유도의 안정 시 평가 시점은 3,305개, 후속은 3,230개다. 지연 대조군은 호흡 신호를 10초 더 과거에서 읽었다.",
            "F denotes Fantasia. CEBS leads I and II each had 3,305 basal (b) and 3,230 later (p) test rows. The lag control used respiration 10 s further in the past.",
            "caption",
        ),
        table(
            [
                t("자료", "Sample"),
                t("평균", "Mean"),
                t("중앙값", "Median"),
                "95%",
                t("개선/동률/악화", "W/T/L"),
            ],
            diff,
            t(
                "표 4. 4개 간격과 호흡을 사용한 오차에서 8개 간격의 오차를 뺀 값 (ms)",
                "Table 4. Four intervals plus respiration minus eight intervals (ms)",
            ),
        ),
        p(
            "개발 구간은 모형 선택에 사용했다. 해당 구간의 불확실성 계산은 이미 선택된 모형을 고정하므로 선택에 따른 편향은 반영하지 않는다.",
            "Fantasia informed model selection. Its interval treats the selected settings as fixed and omits selection uncertainty.",
            "caption",
        ),
        h("사전에 정한 여섯 기준 중 세 가지 충족", "Three of six criteria met"),
        p(
            "참가자가 18명 이상이었고 호흡을 쓴 모델의 오차는 직전 간격 반복 및 지연 대조군보다 작았다. 그러나 평균 오차 1 ms 이상 감소, 95% 구간 상한 0 미만, 최소 12명 개선 조건은 모두 충족하지 못했다. 주된 비교의 구간은 0을 포함한다.",
            "At least 18 people qualified. The respiratory model beat persistence and the delayed control. It missed the other criteria of a reduction of at least 1 ms, a 95% upper bound below zero and improvement in at least 12 people. The primary interval includes zero.",
        ),
        p(
            "모든 조건을 함께 충족해야 했다. 기본 심박 시계를 바꿀 근거가 부족했다.",
            "All conditions had to hold together. Evidence was insufficient to change the default beat clock.",
            "note",
        ),
    )

    slices = []
    for tag, k in zip([t("젊은 군", "Younger"), t("고령군", "Older")], ["younger", "older"], strict=True):
        group = dev["age_groups"][k]["all"]
        slices.append(
            [
                tag,
                group["people"],
                f"{group['rows']:,}",
                num(group["mae_ms"]["history"], 3),
                num(group["mae_ms"]["fresh"], 3),
                sign(group["difference_ms"]["mean"]),
            ]
        )
    same = r["mae_ms"]["fresh"] - r["mae_ms"]["matched"]
    shift = r["mae_ms"]["fresh"] - r["mae_ms"]["delayed"]
    reg = dev["development"]["restricted"]
    page(
        "해석",
        "Interpretation",
        heading("어떤 차이를 확인할 수 있었나", "What can the comparisons distinguish?"),
        h("같은 과거 간격 수로 비교하기", "Holding the interval history fixed"),
        p(
            f"주 비교에서는 두 모델 모두 입력이 8개지만 호흡을 넣을 때 과거 간격 4개가 빠진다. 간격 4개만 쓰는 대조군에 호흡을 추가해도 CEBS 안정 시 오차 차이는 {sign(same)} ms였다. 10초 지연 신호와의 차이는 {sign(shift)} ms였다. 이 둘은 보조 비교다.",
            f"Both primary models use eight inputs. Adding respiration also drops four older intervals. Against the four-interval control, the respiratory model changed mean CEBS baseline error by {sign(same)} ms. Against delayed respiration the difference was {sign(shift)} ms. Both comparisons are secondary.",
        ),
        h("같은 참가자를 다시 측정하기", "Repeated observations"),
        p(
            "후속 기록에 첫 보정값을 그대로 적용했을 때도 호흡을 포함한 모델의 평균 오차가 더 컸다. 유도 II로 바꿔 각 단계를 독립적으로 반복해도 방향은 같았다. 새 표본에서 독립적으로 두 번 더 검증했다고 볼 수 없다. 심전도와 흉벽 진동은 박동 시점 판정 방식이 다르다 [5].",
            "With basal fits carried to later recordings, the augmented model again had larger mean error. Repeating the calculation independently within lead II gave the same direction. Both are repeated measurements of the same people. ECG timing and chest-wall motion detections have distinct measurement properties [5].",
        ),
        table(
            [t("개발 자료", "Tuning"), "n", t("시점", "Rows"), "8 RR", t("4 + 호흡", "4 + resp."), "Δ"],
            slices,
            t(
                "표 5. 개발 집단의 연령군별 오차 (ms)",
                "Table 5. Descriptive development errors by age group (ms)",
            ),
        ),
        p(
            "연령군별 차이는 탐색 결과다. 호흡 패턴, 측정 방식, 기저 변동성의 차이를 분리할 수 없어 개인이나 특정 연령의 효과로 해석할 수 없다.",
            "These age strata are descriptive. Breathing patterns, recording methods and baseline variability cannot be disentangled here. We draw no personal or age-specific inference.",
        ),
        h("극단값과 신호 품질", "Range sensitivity and measurement quality"),
        p(
            f"직전 12개와 목표 간격이 모두 300~2,000 ms인 시점만 사후 채점하면 CEBS에서는 모든 행이 남았다. Fantasia에는 {reg['rows']:,}개 행이 남았고 차이는 {sign(reg['difference_ms']['mean'])} ms였다. 미래 간격을 알아야 하는 조건이므로 학습과 예측에는 적용하지 않았다.",
            f"Requiring all 12 prior intervals and the target to lie within 300–2,000 ms at scoring retained all CEBS rows. Fantasia retained {reg['rows']:,} rows with a change of {sign(reg['difference_ms']['mean'])} ms. The restriction needs the future interval and never entered training or prediction.",
        ),
        p(
            "두 자료에서 센서의 타이밍, 심장 움직임의 혼입, 호흡량과 자세를 통제하지 못했다. 다음 연구에서는 센서 동기화와 시간 지연을 기록하고, 별도 집단으로 평가해야 한다.",
            "Sensor timing, cardiac motion in the respiratory trace, breath depth and posture were uncontrolled across archives. Future evaluation should measure sensor synchronization and delays in a separate cohort.",
            "note",
        ),
    )

    desc = dev["descriptive"]
    amps = desc["fraction_q25_q50_q75"]
    levels = ", ".join(num(100 * v, 3) + "%" for v in amps)
    page(
        "인체 모형",
        "3D human model",
        heading("예측과 구분한 3D 심장 실험", "A separate experiment with a virtual heart"),
        p(
            f"Fantasia의 120초 보정 구간에서 호흡에 맞물린 심박 변동 폭을 별도로 계산했다. 사용 가능한 {desc['people']}명에서 하위 사분위수, 중앙값, 상위 사분위수는 평균 심박수의 {levels}였다. {desc['omitted']}명에서는 이 계산에 필요한 호흡 신호가 불완전하거나 일정했다.",
            f"We separately estimated respiratory modulation in the 120 s Fantasia calibration segments. The lower quartile, median and upper quartile across {desc['people']} usable recordings were {levels} of the mean beat rate. Breathing traces for {desc['omitted']} people were incomplete or constant for this analysis.",
        ),
        graph(
            "그림 3. A는 고정 심박, B는 상위 사분위수의 예시다. 두 시계 모두 평균 75회/분이며 4초 동안 5회 전진한다. 세로선은 한 주기 안에 들어오는 박동 시점을 뜻한다.",
            "Fig. 3. A uses a constant rate. B uses the upper quartile for illustration. Both advance by five beats in four seconds at a mean rate of 75/min. Ticks mark beat events.",
            oscillator(amps[2], t),
        ),
        h("진폭을 얻은 방법", "Extracting an amplitude"),
        p(
            "호흡을 40 ms씩 평균하고 3차 버터워스 대역통과 필터(0.10~0.45 Hz)를 양방향 적용했다. 힐베르트 위상의 사인과 코사인 및 상수항에 60,000/r을 회귀했다. 두 기울기의 벡터 길이를 평균 심박수로 나눴다. 양방향 처리는 이 요약에만 사용했다.",
            "We averaged respiration in 40 ms bins, applied a third-order Butterworth filter at 0.10–0.45 Hz forward and backward, then regressed 60,000/r on a constant and sine and cosine of Hilbert phase. The coefficient vector length divided by mean beat rate gives the amplitude. Two-sided processing was confined to this summary.",
        ),
        h("한 호흡에서 평균을 유지하기", "Keeping the mean across one breath"),
        '<div class="formula"><b>H(p) = H̄ [1 + g cos(2π(p − φ))]</b></div>',
        p(
            "호흡 위치 p에 따른 심박수 H를 시간에 대해 적분해 박동을 배치한다. 진폭 g와 최고점 φ를 바꿔도 한 호흡 전체의 박동 진행량은 같다. 모양과 최고점은 가정이다. 이 설정은 하루의 대사량이나 심박출량을 바꾸지 않는다.",
            "Integrating H over time places beats at respiratory phase p. Changing amplitude g or peak φ preserves total phase advance over a complete breath. The waveform and peak are illustrative. The setting leaves day-level metabolism and cardiac output unchanged.",
        ),
        p(
            "호흡수, 호흡량, 자세에 따라 변동이 달라진다 [6–9]. 이 값은 임상 기준으로 쓸 수 없고, 미주신경 활동이나 특정 개인의 실제 수축을 알려 주지 않는다.",
            "Rate, depth of breathing and posture can change the pattern [6–9]. These values cannot serve as clinical limits or infer vagal activity or a person's actual contractions.",
            "caption",
        ),
        buttons(
            link("../#world/beats", "두 심장 비교", "Compare two clocks"),
            link("../#world/beats/train", "파일 학습", "Try local fitting"),
        ),
    )

    def ref(doi, body):
        return "<li>" + link("https://doi.org/" + doi, body, body) + "</li>"

    refs = [
        (
            "10.1152/ajpregu.1996.271.4.r1078",
            "Iyengar et al. Interbeat interval dynamics and age. Am J Physiol, 1996.",
        ),
        (
            "10.1109/tbme.2009.2016349",
            "Chen et al. Point processes and respiratory modulation. IEEE TBME, 2009.",
        ),
        (
            "10.1109/iembs.2010.5626648",
            "Kodituwakku et al. Analysis under altered respiration. IEEE EMBC, 2010.",
        ),
        ("10.1109/tbme.2017.2740259", "Valenza et al. Instantaneous transfer entropy. IEEE TBME, 2018."),
        (
            "10.1186/s12938-019-0687-5",
            "Siecinski et al. ECG and SCG variability in CEBS. Biomed Eng Online, 2019.",
        ),
        (
            "10.1152/ajpheart.1981.241.4.h620",
            "Hirsch &amp; Bishop. Breathing pattern and heart rate. Am J Physiol, 1981.",
        ),
        (
            "10.1152/ajpheart.00366.2004",
            "Gilad et al. Phase-averaged respiratory modulation. Am J Physiol, 2005.",
        ),
        (
            "10.1016/j.biopsycho.2005.11.014",
            "Grossman &amp; Taylor. Vagal interpretation. Biol Psychol, 2007.",
        ),
        (
            "10.1038/s41569-025-01160-z",
            "Menuet et al. Respiratory heart rate variability. Nat Rev Cardiol, 2025.",
        ),
    ]
    f = link("https://doi.org/10.13026/C2RG61", "Fantasia 1.0.0", "Fantasia 1.0.0")
    c = link("https://doi.org/10.13026/C2KW23", "CEBS 1.0.0", "CEBS 1.0.0")
    platform = link(
        "https://doi.org/10.1038/s44360-026-00096-z",
        "Pollard et al., Nature Health, 2026",
        "Pollard et al., Nature Health, 2026",
    )
    license = link("https://opendatacommons.org/licenses/by/1-0/", "ODC-By 1.0", "ODC-By 1.0")
    page(
        "자료와 코드",
        "Reproduction",
        heading("재현에 필요한 기록", "An audit trail for reproduction"),
        p(
            "저장소에 분석 계획과 판정 기준을 먼저 고정했다. 별도 기관에 사전등록하지 않았다. 원본 목록과 해시를 대조한 뒤 개발 기록을 먼저 계산하고, 설정을 고정한 뒤 외부 기록을 계산한다. 공개한 결과에는 집계값만 담았다.",
            "We committed the plan and criteria before analysis. No external registration was made. Verify the pinned file manifests and hashes, reproduce development, then run transfer with the saved settings. Public results contain aggregates only.",
        ),
        buttons(
            link(src("BEAT_TIMING_PLAN.md", CHANNELS), "계획과 수정", "Plan and changes"),
            link(src("BEAT_DEVELOPMENT.md", DECISION), "환경과 개발", "Environment and tuning"),
            link(src("BEAT_TIMING.md"), "검증 실행", "Transfer commands"),
            link(src("beat_development.json"), "개발 집계", "Tuning JSON"),
            link(src("beat_transfer.json"), "검증 집계", "Transfer JSON"),
        ),
        h("구현 대조", "Comparing implementations"),
        p(
            "같은 자료로 Python과 브라우저용 JavaScript를 대조했다. 예측 시점 18,841건에서 다섯 방법의 예측값과 평균 오차의 최대 차이는 6 × 10⁻¹³ ms 미만이었다. 유도와 시점을 반복한 수치 비교이며 새로운 참가자에 대한 검증은 아니다.",
            "We compared Python and the browser's JavaScript on 18,841 opportunities across the same data. The maximum discrepancy across predictions and MAEs for five methods was below 6 × 10⁻¹³ ms. This numerical check reuses leads and recordings and adds no participants.",
        ),
        buttons(
            link(src("beat_browser.py", BROWSER), "대조 코드", "Parity check"),
            link("../#world/beats/train", "가상 자료로 학습", "Fit a simulated record"),
        ),
        h("자료와 문헌", "Data and reading"),
        p(
            f"PhysioNet ({platform}) · {license} · Iyengar et al., {f} · García-González &amp; Argelagós-Palau, {c}.",
            f"PhysioNet ({platform}) · {license} · Iyengar et al., {f} · García-González &amp; Argelagós-Palau, {c}.",
            "caption",
        ),
        '<p class="caption">García-González, Argelagós-Palau, Fernández-Chimeno &amp; Ramos-Castro. A comparison of heartbeat detectors for the seismocardiogram. Computing in Cardiology, 2013.</p>',
        p(
            "아래는 초록을 확인한 문헌이다. 각 링크에서 원 논문과 정확한 제목을 확인할 수 있다.",
            "The following short descriptions reflect abstract review. Links lead to the original articles.",
            "caption",
        ),
        '<ol class="sources">' + "".join(ref(*r) for r in refs) + "</ol>",
        buttons(
            link("./", "연구 목록", "Research index"), link("../#world/beats", "인체 모형", "Virtual heart")
        ),
    )
    return f'<article lang="{lang}">' + "\n".join(pages) + "</article>"


LOCAL = """
.plots{grid-template-columns:minmax(0,1fr)}
.plots svg{margin:auto}
.caption{font-size:.85rem;line-height:1.46;color:var(--muted)}
.sources li{margin:.14rem 0;line-height:1.34}
.sources a{font-weight:450}
ol.sources{padding-left:1.3rem;margin-bottom:0}
td,th{padding:.33rem .32rem}
h2{margin-top:1.1rem}
.actions{margin: .92rem 0 .26rem;gap:.35rem 1.1rem}
section:nth-child(2) tbody tr:nth-child(2) *{color:inherit;font-weight:400}
section:nth-child(5) tbody tr:nth-child(2) *{color:var(--green);font-weight:700}
@media screen and (max-width:609px) {
 .plots{display:block;overflow:auto;max-width:100%;scrollbar-width:thin}
 .plots svg{min-width:510px}
 .tabwrap{overflow:auto;max-width:100%;scrollbar-width:thin}
 .tabwrap table{min-width:404px}
 th,td{padding:.36rem .2rem}
}
@media print{
 :root{font-size:11.7pt;line-height:1.54}
 section{font-size:1rem}
 section:not(:nth-child(5)) p{margin-top:.72rem}
 h1{font-size:23.5pt;margin:1.05rem 0 .76rem}
 h2{font-size:15.5pt;margin:1.36rem 0 .38rem}
 .lead{font-size:12.7pt;line-height:1.53}
 .plots{grid-template-columns:minmax(0,1fr)}
 .plots svg{max-height:71mm}
 .caption{font-size:.9rem}
 .sources li{margin:.24rem 0;line-height:1.38}
 section:last-child .sources{font-size:10.7pt}
 section:nth-child(5){font-size:11.2pt;line-height:1.5}
 .tabwrap{flex-shrink:0}
 section .actions{margin:.93rem 0}
 .formula,.note{margin:1rem 0}
}
"""


def render():
    source = data.reports()
    articles = "\n".join(edition(source, lang) for lang in ("ko", "en"))
    articles = articles.replace("<table>", '<div class="tabwrap"><table>').replace(
        "</table>", "</table></div>"
    )
    return head(TITLE).replace("</style>", CSS + LOCAL + "</style>") + articles + "\n</body></html>\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    value = render()
    if parser.parse_args().write:
        PAGE.write_text(value, encoding="utf8")
    elif PAGE.read_text(encoding="utf8") != value:
        raise SystemExit("Update " + PAGE.name)
