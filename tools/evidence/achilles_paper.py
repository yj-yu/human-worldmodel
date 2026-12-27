"""Build the bilingual Achilles research draft from three aggregate artifacts.

Run 'python tools/evidence/achilles_paper.py --write' to regenerate both
languages together, then use --check to verify the checked-in manuscript.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
PAPER = HERE.parents[1] / "docs/research/achilles.html"
REPO = "https://github.com/yj-yu/human-worldmodel/blob/"
SNAPSHOTS = {
    "achilles_reference.json": "3465a252df7077be9d6fb29d1792ff90078ff48ee039d25ace93dfaca8b0efdd",
    "achilles_speed.json": "e23bfcb378ab42cca69e7eb74de7378934557f33b463adcade6c5b6ef9aa5c52",
    "hwm_achilles_speeds.js": "52291647801389f6159b313278c3a36a45ec17bf2784af97ffd88b7205911e41",
}


def load():
    data = []
    for filename, expected in SNAPSHOTS.items():
        folder = (
            HERE
            if filename.endswith(".json")
            else HERE.parents[1] / "src/human_worldmodel/studio3d/assets"
        )
        content = (folder / filename).read_bytes()
        if hashlib.sha256(content).hexdigest() != expected:
            raise ValueError("Review results before replacing " + filename)
        payload = content.decode("utf-8")
        if filename.endswith(".js"):
            payload = payload.split("AchillesSpeeds = ")[1].removesuffix(";\n")
        data.append(json.loads(payload))
    return data


def num(value, dp=2):
    return f"{value:,.{dp}f}".replace("-", "−")


def table(labels, rows, caption):
    heads = "".join(f'<th scope="col">{v}</th>' for v in labels)
    body = ""
    for name, *cells in rows:
        values = "".join(f"<td>{v}</td>" for v in cells)
        body += f'<tr><th scope="row">{name}</th>{values}</tr>\n'
    return f"<table><caption>{caption}</caption><thead><tr>{heads}</tr></thead><tbody>{body}</tbody></table>"


def curve_chart(groups, elapsed, t):
    desc = (
        t("접지 후 경과 시간", "Elapsed from contact")
        if elapsed
        else t("입각기 비율", "Stance phase")
    )
    title = t(
        "두 속도에서 추정한 아킬레스건 힘의 평균", "Mean estimated force at two speeds"
    )
    xmax = 900 if elapsed else 100
    axis = range(0, 901, 300) if elapsed else range(0, 101, 25)

    def px(x):
        return 42 + 248 * x / xmax

    def py(y):
        return 131 - 0.051 * y

    dots = ""
    grid = ""
    for y in (0, 1000, 2000):
        grid += f'<path class="grid" d="M42 {py(y)}h248"/><text x="36" y="{py(y) + 4}" text-anchor="end">{num(y, 0)}</text>'
    for x in axis:
        grid += f'<text x="{px(x)}" y="154" text-anchor="middle">{x}</text>'
    traces = ""
    for row, name in zip(groups, ("slow", "usual"), strict=True):
        v = row["force"]["mean"]
        xend = row["duration"] if elapsed else 100
        ps = [(px(i * xend / 100), py(y)) for i, y in enumerate(v)]
        q = "L".join(f"{x:.2f} {y:.2f}" for x, y in ps)
        traces += f'<path class="{name} trace" d="M{q}"/>'
        a, b = ps[v.index(max(v))]
        dots += f'<circle class="{name}" cx="{a:.2f}" cy="{b:.2f}" r="3.7"/>'
        if elapsed:
            cx, cy = ps[-1]
            grid += f'<path class="{name} end" d="M{cx:.2f} {cy - 12:.2f}V137"/>'
    return f"""<svg role="img" aria-label="{title} · {desc}" viewBox="0 0 308 187">
<text x="14" y="15">N</text>{grid}{traces}{dots}
<text class="axis" x="164" y="179" text-anchor="middle">{desc} ({"ms" if elapsed else "%"})</text>
</svg>"""


def intervals(first, second, reverse, t):
    title = t(
        "한 값 보정과 집단 평균의 오차 차이",
        "Curve error difference, half adjustment minus template",
    )

    def px(v):
        return 163 + 1.46 * (v + 175)

    src = f'<svg viewBox="0 0 590 146" role="img" aria-label="{title}">'
    for tick in (-150, -100, -50, 0):
        x = px(tick)
        src += f'<path class="{"origin" if tick == 0 else "grid"}" d="M{x} 8v100"/><text x="{x}" y="131" text-anchor="middle">{num(tick, 0)}</text>'
    src += '<text x="453" y="131">N</text>'
    for i, (name, stats, suf) in enumerate(
        (
            (t("A · 12주 뒤", "A · 12 weeks"), first, "_N"),
            ("B · 2.5 → 5.0", second, ""),
            ("B · 5.0 → 2.5", reverse, ""),
        )
    ):
        y = 23 + 34 * i
        lo, mid, hi = (stats[k + suf] for k in ("lower", "delta", "upper"))
        cls = "slow" if hi < 0 else "usual"
        src += f'<text x="8" y="{y + 5}">{name}</text><path class="{cls} ci" d="M{px(lo):.1f} {y}H{px(hi):.1f}"/>'
        src += f'<circle class="{cls}" cx="{px(mid):.1f}" cy="{y}" r="5"/><text x="583" y="{y + 5}" text-anchor="end">{num(mid)} N</text>'
    return src + "</svg>"


def edition(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    study1, B, D = data
    A = study1["primary"]
    F, R = B["slow_to_normal"], B["normal_to_slow"]
    slow, fast = B["paired"]
    m = A["methods"]
    u = F["methods"]
    k = B["interpolation"]["methods"]
    s = B["strain_pct"]["methods"]

    def page(n, content):
        title = t("보행과 아킬레스건", "Walking and the Achilles tendon")
        return f"""<section>
<div class="folio"><span>HWM &nbsp; / &nbsp; 21 &nbsp; · &nbsp; {title}</span><span>{n} / 3</span></div>
{content}
<footer><span>{t("AI 보조 재분석 · 투고 및 동료 심사 전", "AI-assisted reanalysis · Unsubmitted, no peer review")}</span><span>{lang.upper()} · v1</span></footer>
</section>"""

    def p(ko, en):
        return f"<p>{t(ko, en)}</p>"

    def h(ko, en):
        return f"<h2>{t(ko, en)}</h2>"

    def heading(ko, en):
        return f"<h1>{t(ko, en)}</h1>"

    def win(stats):
        return num(100 * stats["reduction"], 1) + "%"

    def bounds(stats, suf=""):
        return " … ".join(num(stats[x + suf]) for x in ["lower", "upper"])

    title = heading(
        "걷는 속도가 두 배가 되면 아킬레스건의 힘은 어떻게 달라질까?",
        "What can one slow walk tell us about tendon force at a faster pace?",
    )
    lead = p(
        f"성인 14명의 느린 보행에서 최대 힘 하나를 알면, 같은 사람이 두 배 속도로 걸을 때 아킬레스건 힘 곡선의 평균 절대오차가 {win(F)} 줄었다. 느린 보행의 곡선 전체를 그대로 쓰면 오차가 더 작았다.",
        f"A single peak from a slow walk reduced mean absolute error in the force profile at twice the speed by {win(F)} in 14 adults. Keeping the entire slow profile gave a lower error still.",
    )
    main = title + f'<div class="lead">{lead}</div>'
    main += h("두 걸음의 시간을 어떻게 맞출까?", "Two ways to align a step")
    main += f"""<figure><div class="legend"><span>2.5 km/h</span><span>5.0 km/h</span></div>
<div class="plots">{curve_chart(D["groups"], False, t)}{
        curve_chart(D["groups"], True, t)
    }</div>
<figcaption>{
        t(
            "그림 1. 같은 14명의 평균. 점은 평균 곡선의 최댓값이다. 왼쪽은 각자의 접지 구간을 0–100%로 맞췄다. 오른쪽은 그 평균을 각 속도의 평균 접지 시간으로 환산했다. 발이 떨어진 뒤에는 선을 잇지 않았다.",
            "Figure 1. Means for the same 14 people. Dots mark maxima. Left, each stance spans 0–100%. Right, group means on a time scale using each speed’s mean stance duration. Lines stop at toe-off.",
        )
    }</figcaption></figure>"""
    pairs = [
        (t("한 발이 지면에 닿은 시간", "Contact time"), "duration", "ms"),
        (t("힘", "Force"), "force", "N"),
        (t("접지 후 길이 변화", "Length change from contact"), "length", "mm"),
        (t("안정 시 길이 대비 변형률", "Strain relative to rest"), "strain", "%"),
        (t("저장된 탄성 에너지", "Stored energy"), "energy", "J"),
    ]

    def point(g, key, unit):
        if key == "duration":
            return num(g[key], 0) + " ms"
        r = g["peaks"][key]
        return (
            num(r["peak_of_mean"], 0 if key == "force" else 2)
            + " "
            + unit
            + " · "
            + str(r["phase_of_mean"])
            + "%"
        )

    main += table(
        (t("지표", "Signal"), "2.5 km/h", "5.0 km/h"),
        [
            (label, point(slow, key, unit), point(fast, key, unit))
            for label, key, unit in pairs
        ],
        t(
            "표 1. 평균 접지 시간과 평균 곡선의 최대치 · 입각기 내 위치",
            "Table 1. Contact time and maxima of mean profiles · phase at maximum",
        ),
    )
    main += p(
        f"사람마다 힘의 최댓값을 구한 뒤 평균하면 {num(slow['peaks']['force']['mean_of_peaks'], 0)} N에서 {num(fast['peaks']['force']['mean_of_peaks'], 0)} N으로 늘었다. {F['increases']}명은 증가했고 {F['decreases']}명은 감소했다. 각자의 최대 시점이 달라 표 1의 집단 곡선보다 높다.",
        f"Averaging individual maxima instead gives {num(slow['peaks']['force']['mean_of_peaks'], 0)} and {num(fast['peaks']['force']['mean_of_peaks'], 0)} N. Peaks rose for {F['increases']} people and fell for {F['decreases']}. The group curve peaks lower because people reach their maxima at different times.",
    )

    def at_peak(g):
        return num(g["duration"] * g["peaks"]["force"]["phase_of_mean"] / 100, 0)

    main += p(
        f"평균 힘이 최대인 때는 발이 지면에 닿은 직후부터 각각 약 {at_peak(slow)} ms와 {at_peak(fast)} ms다. 느린 걸음에서 힘이 가장 클 때 보통 걸음의 발은 이미 지면을 떠났다. 두 그래프는 같은 자료에서 얻었다.",
        f"The two plots use the same measurements. The mean force peaks about {at_peak(slow)} and {at_peak(fast)} ms after contact. By the slow walk’s peak, the foot at the ordinary speed has already left the ground on this time scale.",
    )
    main += p(
        "힘과 탄성 에너지는 모형으로 추정했다. 그림 1과 표 1은 아래의 연구 B에서 얻었으며, 3D 자세는 별도 보행 자료에서 가져왔다.",
        "Force and energy are model estimates. Figure 1 and Table 1 use study B below. The 3D poses come from separate gait datasets.",
    )
    main += f"""<div class="actions"><a href="../#world/achilles/speeds">{t("두 속도 3D 비교", "Compare speeds in 3D")} ↗</a>
<a href="../#world/achilles">{t("근전도와 한 걸음", "Single stance and EMG")} ↗</a></div>"""

    rule = heading("한 값과 한 곡선의 차이", "One number or a whole curve?")
    rule += p(
        "서로 다른 두 연구에서 매번 한 사람의 모든 다리와 조건을 빼고 13명으로 기준을 만들었다. 제외한 사람에게서는 출발 조건의 값만 받았다. A는 같은 속도로 걸은 12주 뒤, B는 같은 실험의 다른 보행 속도를 예측했다. 두 집단의 자료와 점수는 따로 계산했다.",
        "We excluded all limbs and conditions of one person at a time, trained on 13 others and supplied only that person’s source measurement. A predicts a return at the same speed 12 weeks later. B predicts a different speed within the same session. We analysed the studies separately.",
    )
    rule += f"""<div class="formula"><b>f(t) = b(t) × (1 + x/m) / 2</b>
{
        p(
            "x는 제외한 사람의 최대 힘, m은 나머지 13명의 개인별 최대 힘 평균이다. 기준 b(t)는 A에서 훈련 전 평균, B에서 목표 속도의 평균이다. 사전에 정한 보정은 진폭만 바꾼다.",
            "x is the held-out peak at source and m is the mean source peak in training. Template b(t) is the training group’s baseline in A and its target-speed mean in B. This locked rule changes amplitude alone.",
        )
    }</div>"""
    rows = []
    for desc, key_a, key_b in (
        (t("집단 평균", "Template"), "baseline", "target_template"),
        (t("절반 보정", "Half adjustment"), "half", "half"),
        (t("비율 그대로", "Full scaling"), "full", "full"),
        (t("이전 곡선", "Source curve"), "previous", "carry"),
        (t("릿지 회귀", "Ridge"), "ridge", "ridge"),
    ):
        a, b = m[key_a], u[key_b]
        rows.append(
            (
                desc,
                num(a["curve_N"]),
                num(b["curve"]),
                num(b["peak"]),
                num(b["time_pp"]),
            )
        )
    rule += table(
        (
            t("방법", "Method"),
            t("A 곡선", "A curve"),
            t("B 곡선", "B curve"),
            t("B 최대", "B peak"),
            t("B 시점", "B time"),
        ),
        rows,
        t(
            "표 2. 평균 절대오차. 힘은 N, 시점은 입각기 비율의 %p",
            "Table 2. Mean absolute errors in N, peak time in stance percentage points",
        ),
    )
    rule += p(
        f"각 곡선의 오차를 입각기 전체에 걸쳐 평균한 뒤 사람별로 같은 비중을 줬다. 절반 보정은 A에서 {m['half']['improved']}명, B에서 {u['half']['improved']}명의 곡선 오차를 줄였다. B에서 개인 곡선을 쓰면 최대 시점 오차는 {num(u['carry']['time_pp'])}%p로 커졌다.",
        f"We averaged absolute errors over stance, then equally over people. The half adjustment improved curve error for {m['half']['improved']} people in A and {u['half']['improved']} in B. In B, carrying the individual curve increased peak timing error to {num(u['carry']['time_pp'])} percentage points.",
    )
    rule += h("평균 오차는 얼마나 달라졌나?", "How far did mean errors shift?")
    rule += f"""<figure><div class="forest">{intervals(A, F, R, t)}</div>
<figcaption>{
        t(
            "그림 2. 절반 보정에서 집단 평균의 곡선 오차를 뺀 차이. 음수이면 오차가 줄었다. 사람 단위로 10,000회 재표집한 평균의 2.5–97.5 백분위다.",
            "Figure 2. Mean curve MAE for the half adjustment minus template MAE. Negative favours adjustment. Lines span the 2.5th to 97.5th percentiles of 10,000 paired resamples of people.",
        )
    }</figcaption></figure>"""
    rule += p(
        f"A의 변화율은 −{win(A)} ({bounds(A, '_N')} N), B의 2.5 → 5.0은 −{win(F)} ({bounds(F)} N)였다. 반대 방향의 구간은 {bounds(R)} N으로 0을 포함했다. 각 사람의 예측을 고정한 구간이라 훈련 집합 간 중첩과 재학습의 불확실성은 담지 못한다.",
        f"Error declined by {win(A)} in A ({bounds(A, '_N')} N) and {win(F)} for B at 2.5 → 5.0 ({bounds(F)} N). The reverse interval crossed zero ({bounds(R)} N). Fixed predictions leave uncertainty from overlapping training sets and refitting unaccounted for.",
    )

    caveat = heading(
        "무엇이 예측을 가능하게 했을까?", "What makes the signal predictable?"
    )
    caveat += h("A · 같은 사람의 12주 뒤", "A · A second visit after 12 weeks")
    caveat += p(
        "Waugh와 Scott의 성인 14명은 양쪽 다리에 다른 훈련을 했다. 여덟 번의 입각기를 평균한 S1에서 양측을 먼저 합쳐 평균했다. 보행 속도는 평균 1.1 m/s였다. 관절 모멘트와 모멘트팔로 힘을 추정한 100점 곡선이다. 대조군이 없어 훈련의 효과를 분리할 수 없다.",
        "Waugh and Scott studied 14 adults with different training for each leg. We averaged limbs in S1, which reports 100 samples across eight averaged stances at a mean speed of 1.1 m/s. Force came from joint moment and moment arm. No untreated group isolates a training effect.",
    )
    exc = study1["exact_repeats"]["scores"]
    caveat += p(
        f"자료에 정확히 겹치는 힘 곡선 두 쌍이 있었다. 두 사람을 빼고 다시 분석한 오차 감소율은 {win(exc)}였다. 추적 시점의 다리별 최대 힘 평균은 S1의 2,131.1 N과 논문 표의 2,012.7 N 사이에 설명되지 않은 차이가 남는다.",
        f"Two pairs of identical force curves occurred within participants. Excluding both people and refitting gave a {win(exc)} reduction. The discrepancy in mean limb maxima at follow-up remains unresolved (S1, 2,131.1 N versus the published 2,012.7 N).",
    )
    caveat += h("B · 같은 실험에서 속도를 바꾸면", "B · Two speeds share a calibration")
    caveat += p(
        "Kharazi 등은 15명을 조사했다. 느린 걸음 자료가 있는 14명의 9회 평균 입각기를 101점으로 맞췄다. 변형률의 기준은 발바닥 쪽으로 20° 굽혀 이완한 길이다. 속도마다 같은 개인별 이차식으로 늘어난 길이에서 힘을 계산했기에 공통 보정 자체가 예측에 기여했을 수 있다.",
        "Kharazi et al. studied 15 adults. We aligned the nine-stance averages of the 14 with slow walks to 101 samples. Strain uses relaxed length at 20° plantarflexion. Both speeds use each participant’s same quadratic force–elongation calibration, a possible source of predictability.",
    )
    caveat += p(
        f"개인 간 짝을 9,999회 섞은 검정은 p = {num(B['permutation']['p'], 4)}였다. 보정과 생물학의 기여를 가릴 수 없다. 변형률만 사용한 오차도 {num(s['target_template']['curve'], 3)}에서 {num(s['half']['curve'], 3)}%p로 줄었다. 한 명씩 완전히 뺀 사후 재분석 14회 중 {B['post_hoc_delete_one']['forward']['meet_thresholds']}회에서 공개 기준을 통과했다.",
        f"Shuffling pairings 9,999 times gave p = {num(B['permutation']['p'], 4)} under exchangeability. This cannot separate calibration from biology. For strain alone, MAE fell from {num(s['target_template']['curve'], 3)} to {num(s['half']['curve'], 3)} percentage points. In a post hoc analysis, dropping one person and refitting met release criteria in {B['post_hoc_delete_one']['forward']['meet_thresholds']} of 14 runs.",
    )
    caveat += p(
        "공개 기준은 곡선 오차가 10% 이상 줄고, 차이의 상한이 0 미만이고, 최대 힘 오차가 커지지 않는 세 조건이다. 계획은 각 점수 계산 전에 저장했다. 외부 등록은 하지 않았다.",
        "The release rule required a curve MAE reduction of at least 10%, an upper percentile below zero and no increase in peak MAE. We committed each plan before scoring. Neither was registered externally.",
    )
    caveat += p(
        "저장 에너지는 자료의 부호를 뒤집었다. 변한 길이에 대해 힘을 적분한 값과 에너지 변화의 제곱평균제곱근오차는 0.08 J와 0.11 J였다. 두 값은 같은 힘 추정에 의존하므로 이 검사는 단위와 부호를 확인하는 데만 썼다.",
        "We reversed the energy sign for storage. Root mean square errors against integrated force over changes in length were 0.08 and 0.11 J. Both quantities use the same underlying force estimate, so this checks units and sign only.",
    )
    caveat += h("왜 연속 속도를 제공하지 않을까?", "Why offer only two speeds?")
    caveat += p(
        f"2.5와 7.2 km/h의 평균 곡선을 섞어 5 km/h를 예측하면 오차가 {num(k['mixture']['curve'], 1)} N으로, 2.5만 썼을 때의 {num(k['slow']['curve'], 1)} N보다 컸다. 세 번째 속도의 파일과 설명도 서로 달랐다. 속도를 연속으로 바꾸는 기능과 역방향 보정은 보류했다.",
        f"Mixing means at 2.5 and 7.2 km/h to predict 5 km/h gave {num(k['mixture']['curve'], 1)} N MAE, worse than using 2.5 alone ({num(k['slow']['curve'], 1)} N). The third file and its description also disagree on speed. We withheld continuous speed control and reverse adjustment.",
    )
    caveat += f"""<div class="note">{
        p(
            "개인의 부상 위험이나 훈련 강도를 결정할 수 없다. 다음 검증에는 별도 기관의 재측정 자료와 개인별 곡선 전체를 쓰는 비교법이 필요하다.",
            "These results cannot guide injury-risk or exercise decisions. An independent lab should repeat measurements and compare against the entire prior profile.",
        )
    }</div>"""
    caveat += f"""<div class="sources">
<p><b>{t("자료와 재현", "Data and reproducibility")}</b> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · {t("평균·보간·재분석", "Averaged, resampled and reanalysed")}</p>
<p>A · <a href="https://doi.org/10.1371/journal.pone.0255221">Waugh &amp; Scott, PLOS ONE (2021) · S1</a>
 · <a href="{REPO}52eb64ae57bd27dc369c494423adedd77bf9694a/tools/evidence/ACHILLES_PROTOCOL.md">{t("계획", "Plan")}</a>
 · <a href="{REPO}main/tools/evidence/ACHILLES.md">{t("분석", "Analysis")}</a></p>
<p>B · <a href="https://doi.org/10.3390/biology12060872">Kharazi et al., Biology (2023)</a>
 · <a href="https://doi.org/10.6084/m9.figshare.21075907.v4">Figshare v4</a>
 · <a href="{REPO}4abcb093b86bc145885796e8a76048470b5f8bbe/tools/evidence/ACHILLES_SPEED_PROTOCOL.md">{t("계획", "Plan")}</a>
 · <a href="{REPO}main/tools/evidence/ACHILLES_SPEED.md">{t("분석", "Analysis")}</a></p>
</div>"""
    return (
        f'<article lang="{lang}">'
        + page(1, main)
        + page(2, rule)
        + page(3, caveat)
        + "</article>"
    )


HEAD = """<!doctype html>
<html lang="ko"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>걸음 속도와 아킬레스건의 힘 · Walking speed and Achilles force</title>
<style>
:root{font:17px/1.57 Arial,'Noto Sans CJK KR',sans-serif;--ink:#163344;--muted:#4a6572;--rule:#c9dadc;--green:#006960;--rust:#af4819;--wash:#ebf5f3;background:#e6eeef;color:var(--ink)}
*{box-sizing:border-box}
body{margin:0}
a{color:var(--green);text-decoration-thickness:.07em;text-underline-offset:.17em}
a:hover{color:var(--rust)}
body>input{position:absolute;left:0;width:1px;height:1px;opacity:0}
#kr:checked~article[lang=en],#en:checked~article[lang=ko]{display:none}
nav,article{max-width:850px;margin:auto}
nav,.folio,footer,.legend,.actions{display:flex;align-items:center;justify-content:space-between;gap:10px}
nav{padding:20px 4px}
nav label{border-radius:6px;cursor:pointer;font-weight:600;padding:5px 12px}
nav a{margin-right:auto;font-weight:600}
#kr:checked~nav [for=kr],#en:checked~nav [for=en]{background:var(--green);color:#fff}
#kr:focus-visible~nav [for=kr],#en:focus-visible~nav [for=en],a:focus-visible{outline:3px solid var(--rust);outline-offset:2px}
article[lang=ko]{word-break:keep-all;overflow-wrap:anywhere}
section{background:#fff;border-radius:4px;margin:0 auto 28px;padding:38px clamp(22px,5vw,65px) 32px;box-shadow:0 6px 22px #193e4a0b}
.folio,footer{font-size:.78rem;font-weight:600;color:var(--green)}
.folio{padding-bottom:10px;border-bottom:2px solid var(--green);letter-spacing:.04em}
footer{padding-top:10px;border-top:1px solid var(--rule);margin-top:1.5rem;color:var(--muted)}
.folio span:last-child,footer span:last-child{white-space:nowrap}
h1,h2,p,figure{margin:0}
h1{font-size:clamp(1.65rem,4.35vw,2.28rem);letter-spacing:-.04em;line-height:1.22;margin:1.1rem 0 .78rem;text-wrap:balance}
h2{margin:1.45rem 0 .34rem;letter-spacing:-.02em;line-height:1.3;font-size:1.35rem}
p{margin-top:.52rem}
.lead{font-size:1.11rem;line-height:1.56;color:#274b5a}
.formula,.note{margin:.85rem 0;background:var(--wash);padding:.62rem 1rem;border-left:3px solid var(--green)}
.formula b{font:600 1.09rem/1.5 Georgia,serif;color:var(--green)}
.formula p,.note p{margin:0}
.legend{justify-content:center;font-weight:600;color:var(--green);font-size:.87rem;margin:.8rem auto 0;gap:2rem}
.legend span:before{content:"";display:inline-block;width:23px;margin-right:6px;vertical-align:middle;border-top:3px solid}
.legend span+span{color:var(--rust)}
.legend span+span:before{border-top-style:dashed}
.plots{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.45rem}
svg{display:block;width:100%;height:auto}
svg text{font:12px Arial,'Noto Sans CJK KR',sans-serif;fill:var(--muted);font-variant-numeric:tabular-nums}
svg .axis{font-weight:600}
.grid{stroke:var(--rule);stroke-width:1}
.origin{stroke:var(--ink);stroke-width:1.2}
.slow{color:var(--green)}
.usual{color:var(--rust)}
circle{fill:currentColor;stroke:white;stroke-width:1}
.ci,.trace,.end{fill:none;stroke:currentColor;stroke-width:2.3;stroke-linecap:round}
.end{stroke-width:1.25}
.trace.usual{stroke-dasharray:6 3}
.forest{width:min(100%,620px);margin:.55rem auto 0}
.forest text{font-size:15px}
figcaption,.sources{font-size:.85rem;color:var(--muted);line-height:1.46}
figcaption{margin-top:.34rem}
table{margin:1rem 0 .5rem;width:100%;border-collapse:collapse;font-size:.92rem;line-height:1.4;font-variant-numeric:tabular-nums}
caption{font-weight:600;text-align:left;margin-bottom:.5rem}
td,th{text-align:right;padding:.36rem .4rem;border-bottom:1px solid var(--rule)}
th:first-child{text-align:left}
tbody th{font-weight:400}
thead{color:var(--green);background:var(--wash)}
td{white-space:nowrap}
section:nth-child(2) tbody tr:nth-child(2) *{font-weight:600;color:var(--green)}
.actions{justify-content:flex-start;flex-wrap:wrap;gap:1rem;font-size:.91rem;font-weight:600;margin-top:1.15rem}
.sources p{margin:.22em 0}
@media screen and (max-width:870px){nav{padding-inline:17px}section{box-shadow:none}}
@media screen and (max-width:625px){
 :root{font-size:16px}
 section{padding:22px 16px}
 .plots{grid-template-columns:1fr;margin:auto;max-width:368px}
 h1{font-size:1.64rem}
 .forest text{font-size:18px}
 nav{font-size:.85rem;gap:4px}
 nav label{padding-inline:6px}
 table{font-size:clamp(11px,3.1vw,14px)}
 th,td{padding:.38rem .16rem}
 caption{font-size:.88rem}
 .actions{gap:.6rem}
 .folio,footer{font-size:.74rem}
}
@page{size:A4;margin:15mm 17mm}
@media print {
 :root{font-size:10.8pt;line-height:1.43;background:#fff;print-color-adjust:exact}
 nav,body>input{display:none}
 section{min-height:262mm;border-radius:0;padding:0;margin:0;box-shadow:none;display:flex;flex-direction:column;break-after:page}
 section:last-child{break-after:auto}
 h1{font-size:22pt;margin:.85rem 0 .55rem}
 h2{font-size:14pt;margin-top:1rem}
 section:first-child p{line-height:1.53}
 .lead{font-size:11.4pt;line-height:1.43}
 .formula,.note{margin:.6rem 0}
 .forest{max-width:550px}
 .sources{margin-bottom:1rem}
 .legend{margin:.4rem 0 0}
 footer{margin-top:auto}
 .actions{margin-bottom:1rem}
}
</style></head>
<body>
<input type="radio" id="kr" name="edition" checked>
<input type="radio" id="en" name="edition">
<nav><a href="./">← HWM Research</a><label for="kr">한국어</label><label for="en" lang="en">English</label></nav>
"""


def render():
    data = load()
    return (
        HEAD + edition(data, "ko") + "\n" + edition(data, "en") + "\n</body></html>\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    src = render()
    if args.write:
        PAPER.write_text(src, encoding="utf-8")
    elif PAPER.read_text(encoding="utf-8") != src:
        raise SystemExit("Update " + PAPER.name)
    print(PAPER.name, len(src.encode("utf-8")))


if __name__ == "__main__":
    main()
