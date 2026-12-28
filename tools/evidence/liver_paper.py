"""Render the bilingual hepatocyte position report from group summaries only."""

from __future__ import annotations

import argparse
import json
from html import escape
from pathlib import Path

if __package__:
    from .study_layout import head, num, table
else:
    from study_layout import head, num, table


HERE = Path(__file__).resolve().parent
PAGE = HERE.parents[1] / "docs" / "research" / "liver.html"
BASE = "https://github.com/yj-yu/human-worldmodel/blob/"
REVISION = "e0e660d70064656dc86b6960376ff4f02b03a025"
AXIS = "https://github.com/BorgwardtLab/Human_scDVP_CellSelection/blob/454c0bc2a9954d9c382147863c16cf6850b9b435/vein_selection/detect_veins.py#L238-L286"
TITLE = "간세포의 위치와 참조 세포 선택 · Locating human hepatocytes"
TEAL, RUST, INK = "#00776b", "#ad491d", "#163344"


def signed(value, digits=3):
    if abs(value) < 0.5 * 10**-digits:
        return "≈0"
    return ("+" if value > 0 else "") + num(value, digits)


def chart(title, height, content, caption):
    return (
        f'<figure><svg viewBox="0 0 510 {height}" role="img" aria-label="{escape(title)}">'
        f"<title>{escape(title)}</title>{''.join(content)}</svg><figcaption>{caption}</figcaption></figure>"
    )


def label(x, y, text, anchor="start", color=INK, bold=False):
    weight = "650" if bold else "400"
    return (
        f'<text x="{x:.2f}" y="{y}" text-anchor="{anchor}" style="fill:{color};font-weight:{weight}">'
        f"{escape(str(text))}</text>"
    )


def comparison(t, results):
    """Contrast the overall comparison and selection stress tests on one scale."""
    stress = results["stress"]
    rows = [
        (t("공통 모델", "Shared"), results["scores"]["shared"]["mae"], INK),
        (t("전체 참조", "All available"), results["scores"]["local"]["mae"], TEAL),
        (t("무작위 8개", "8 random"), stress["8"]["local"], TEAL),
        (t("중심 쪽 8개", "8 central"), stress["central"]["local"], RUST),
        (t("문맥 쪽 8개", "8 portal"), stress["portal"]["local"], RUST),
    ]
    parts = []

    def x(v):
        return 119 + v * 1525

    for i in range(5):
        xp = x(i / 20)
        parts.extend(
            [
                f'<path d="M{xp} 21v159" stroke="#cfdddd"/>',
                label(xp, 15, num(i / 20, 2), "middle"),
            ]
        )
    for j, (key, value, fill) in enumerate(rows):
        y = 29 + j * 31
        parts.append(label(3, y + 13, key, color=fill, bold=j == 1))
        parts.append(
            f'<rect x="119" y="{y}" width="{x(value) - 119:.2f}" height="16" rx="3" fill="{fill}"/>'
        )
        parts.append(label(x(value) + 7, y + 13, num(value, 3), color=fill, bold=True))
    return chart(
        t("참조 구성을 달리한 평균 절대오차", "Mean absolute errors by reference sample"),
        188,
        parts,
        t(
            "그림 1. 평균 절대오차가 작을수록 영상의 위치에 더 가깝다. 아래 세 줄은 같은 모델에서 참조 세포만 교체한 결과다.",
            "Figure 1. Lower mean absolute error indicates closer agreement with images. The last three rows change only which cells supply the reference.",
        ),
    )


def heat(t, primary):
    """One common, symmetric scale and a numerical label in each cell."""
    left = 102
    content = [
        label(left, 18, t("중심정맥", "Central vein"), color=RUST, bold=True),
        label(499, 18, t("문맥", "Portal vein"), "end", TEAL, True),
    ]
    content.append('<path d="M210 14H402m-7-4 7 4-7 4" stroke="#57717b" stroke-width="1.5" fill="none"/>')
    for j, zone in enumerate(primary["zones"]):
        x = left + 80 * j
        content.append(label(x + 39, 42, num(zone["start"], 1) + "–" + num(zone["end"], 1), "middle"))
        for i, stat in enumerate(zone["local"]):
            y = 51 + i * 25
            if not j:
                content.append(label(5, y + 16, primary["panel"][i], bold=True))
            if stat is None or stat["n"] < 5:
                raise ValueError("Insufficient aggregate for map")
            value = stat["mean"]
            color = RUST if value > 0 else "#23587b"
            opacity = 0.06 + 0.93 * min(1, abs(value) / 2.5) ** 0.75
            content.append(
                f'<rect x="{x}" y="{y}" rx="3" width="78" height="23" fill="{color}" opacity="{opacity:.3f}"/>'
            )
            content.append(
                label(x + 39, y + 16, signed(value, 2), "middle", "#ffffff" if opacity > 0.65 else INK)
            )
    return chart(
        t("위치 구간별 단백질 상대량", "Relative protein abundance by position"),
        255,
        content,
        t(
            "그림 2. 대조 조직에서 검출된 값의 구간별 평균(log₂). 주황색은 같은 사람의 다른 세포보다 높은 값, 파란색은 낮은 값이다. 검출된 세포만 포함해 사람별 평균에 같은 비중을 줬다.",
            "Figure 2. Mean relative log₂ levels in control tissue. Orange indicates higher and blue lower values than other cells from the same person. Within each interval the means of people with detections carry equal weight.",
        ),
    )


def trajectory(t, primary):
    """Signed residuals at the five observed strata, with explicit endpoints."""

    def x(v):
        return 110 + v * 374

    parts = []
    for j in range(6):
        p = x(0.2 * j)
        parts.extend(
            [
                f'<path d="M{p:.1f} 29v154" stroke="#c8d9df" stroke-dasharray="2 3"/>',
                label(p, 21, num(j / 5, 1), "middle"),
            ]
        )
    for i, z in enumerate(primary["zones"]):
        y = 47 + i * 30
        a, b = x(z["observed"]["mean"]), x(z["estimates"]["local"]["mean"])
        parts.extend(
            [
                label(6, y + 4, num(z["start"], 1) + "–" + num(z["end"], 1)),
                f'<path d="M{a:.2f} {y}H{b:.2f}" stroke="#8da4ae" stroke-width="2.5"/>',
                f'<rect x="{a - 5:.2f}" y="{y - 5}" width="10" height="10" fill="{INK}"/>',
                f'<circle cx="{b:.2f}" cy="{y}" r="5.4" style="fill:{RUST}"/>',
                label(
                    min(a, b) - 9,
                    y + 4,
                    num(min(z["observed"]["mean"], z["estimates"]["local"]["mean"]), 3),
                    "end",
                    INK if a <= b else RUST,
                ),
                label(
                    max(a, b) + 9,
                    y + 4,
                    num(max(z["observed"]["mean"], z["estimates"]["local"]["mean"]), 3),
                    "start",
                    RUST if a <= b else INK,
                ),
            ]
        )
    return chart(
        t("영상과 예측 평균 위치의 차이", "Image and predicted mean positions"),
        191,
        parts,
        t(
            "그림 3. 남색 네모는 영상의 위치, 주황색 점은 개인 참조 모델의 예측이다. 같은 구간 안에서 사람부터 평균했다. 두 평균 사이의 거리는 개별 오차 절댓값의 평균과 다르다.",
            "Figure 3. Navy squares show image means and orange dots show local predictions. People are averaged within the same interval. The distance between two means differs from the mean absolute error.",
        ),
    )


def edition(primary, follow, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    def p(ko, en, style=""):
        return f'<p class="{style}">{t(ko, en)}</p>'

    def h(ko, en):
        return f"<h2>{t(ko, en)}</h2>"

    def link(path, ko, en):
        return f'<a href="{path}">{t(ko, en)}</a>'

    def source(name, ko, en, revision=REVISION):
        return link(BASE + revision + "/tools/evidence/" + name, ko, en)

    pages = []

    def page(title, *parts):
        pages.append(
            f'<section><div class="folio"><span>HWM / 37 · LIVER</span><span>{title}</span></div>'
            + "\n".join(parts)
            + f"<footer><span>Human Worldmodel · {t('연구 초안', 'Research draft')}</span><span>{len(pages) + 1} / 6</span></footer></section>"
        )

    ctl = primary["control"]
    stress = follow["control"]
    shared, local = [ctl["results"][k] for k in ("shared", "local")]
    main = ctl["contrast"]
    move = stress["local_vs_shift"]
    a, b = (num(x["mae"], 3) for x in (shared, local))
    gain = num(100 * (1 - local["mae"] / shared["mae"]), 1)
    draft = t(
        "공개 자료의 재분석 · 미투고 · 동료 심사 전",
        "Reanalysis of public data · Unsubmitted · Before peer review",
    )

    page(
        t("핵심 결과", "Findings"),
        "<h1>"
        + t(
            "같은 사람의 다른 세포가 간세포의 위치를 알려줄까?",
            "Can other cells from the same person help locate a hepatocyte?",
        )
        + "</h1>",
        p(
            f"14명의 대조 조직에서 분리한 간세포 509개로 한 사람씩 빼고 학습한 뒤, 뺀 사람의 세포 위치를 예측했다. 그 사람의 다른 세포를 참고하자 평균 절대오차가 {a}에서 {b}으로 {gain}% 줄었다. 참조 세포가 혈관 한쪽에 몰리면 이 이점이 사라졌다.",
            f"We held out one person at a time across 509 hepatocytes from 14 people with control tissue. Using their other cells as a reference reduced mean absolute error from {a} to {b}, a {gain}% reduction. Sampling near just one vessel erased that gain.",
            "lead",
        ),
        p(
            "위치를 나타내는 S는 중심정맥에서 0, 문맥에서 1에 가까워진다. 예측에는 단백질 8종을 쓰고 정답으로는 조직 영상에서 계산한 S를 썼다.",
            "Position S runs from 0 near the central vein to 1 near a portal vein. The predictor uses eight proteins. Its reference outcome comes from a tissue image.",
        ),
        comparison(t, stress),
        h(
            "위치를 모르는 참조 세포를 어떻게 고를까?",
            "Which unlabelled cells should supply the reference?",
        ),
        p(
            "세포 수가 같아도 참조 세포를 고르는 방식에 따라 오차가 크게 달랐다. 다음 실험에서는 조직의 어느 영역을 포함했는지 기록하고, 다른 기관의 표본으로 이 차이가 재현되는지 확인해야 한다.",
            "Even at the same sample size, the error depended on where reference cells came from. An independent study should record tissue coverage and compare sampling designs across sites.",
        ),
        p(draft, draft, "note"),
        '<div class="actions">'
        + link("../#world/liver/glul", "간소엽에서 분포 보기 ↗", "Inspect the lobule ↗")
        + link("../#world/liver/position", "예측값 바꿔 보기 ↗", "Explore a prediction ↗")
        + "</div>",
    )
    page(
        t("자료와 좌표", "Data and position"),
        "<h1>" + t("단백질마다 분포가 달랐다", "The proteins followed different gradients") + "</h1>",
        p(
            "Weiss 등의 공개 자료에서 위치 후보 792개 중 단백질 측정과 영상 점수가 연결되는 649개를 분석했다. 14명의 대조 조직에서 얻은 509개로 모델을 개발했다. 구조 변화가 있는 4명의 조직에서 얻은 140개는 평가에만 사용했다.",
            "Of 792 candidate sites in the public release by Weiss and colleagues, 649 cell shapes had both a filtered assay and an image score. Development used 509 shapes from 14 controls. Another 140 from four people with disrupted tissue architecture were reserved for evaluation.",
        ),
        heat(t, primary),
        h("좌표의 방향을 확인한 방법", "How we checked the direction"),
        p(
            "원 논문 방법 절의 인쇄 수식에는 문맥까지의 거리가 분자에 있다. 같은 절의 양 끝 설명과 그림, 공개 코드에서는 중심정맥 쪽이 0이다. 코드는 중심정맥 마스크까지의 거리를 두 혈관 마스크까지 거리의 합으로 나눈다. 분석에는 공개 S를 그대로 썼다.",
            "The printed Methods equation places portal distance in the numerator. The text, figure and released code put the central vein at zero. The code divides distance to the central mask by the sum of both mask distances. We used the released scores unchanged.",
        ),
        p(
            "모형은 혈관 축까지의 거리로 이를 근사한다. 조직마다 두 혈관 사이 거리가 달라 S의 오차를 고정된 길이로 바꿀 수 없다.",
            "The 3D scene approximates the masks with vessel axes. Distances between vessels vary, so a fixed S error has no single length equivalent.",
            "note",
        ),
    )

    def row(key, ko, en):
        m = stress["scores"]["shift"] if key == "shift" else ctl["results"][key]
        return [
            t(ko, en),
            num(m["mae"], 3),
            num(m["rmse"], 3),
            num(m["spearman"], 3) if m["ranked"] else "—",
        ]

    def interval(detail):
        return "[" + ", ".join(num(x, 5) for x in detail["interval"]) + "]"

    page(
        t("검증 방법", "Validation"),
        "<h1>" + t("한 사람의 모든 위치를 가렸다", "Holding out every position for one person") + "</h1>",
        p(
            "양의 강도에 log₂를 취하고 각 세포에서 분석 가능한 전체 단백질의 중앙값을 뺐다. 공통 모델은 이 값을 쓴다. 개인 참조 모델은 같은 사람의 다른 세포에서 측정한 해당 단백질의 평균을 한 번 더 뺀다. 비교 세포는 단백질별로 최소 두 개가 필요하다.",
            "We log₂-transformed positive intensities and subtracted each cell’s median across the full assay. The shared model uses this value. The local model also subtracts the same protein’s mean over other cells from that person, requiring at least two detections.",
        ),
        p(
            "표준화와 결측값 대치에 필요한 평균과 분산은 훈련 데이터에서만 구했다. 사람별 총 가중치를 같게 둔 릿지 회귀를 적합하고 예측을 0과 1 사이로 제한했다. 기본 벌점은 0.1이다. 넓은 패널은 훈련 검출률 70% 이상인 단백질을 쓰고 벌점에 단백질 수/8을 곱했다.",
            "Only training data supplied the means and variances for scaling and imputation. Ridge regression gave each person equal total weight. Predictions were clipped to [0, 1]. The penalty was 0.1. Broad fits retained proteins detected in at least 70% of training cells and scaled the penalty by the protein count divided by eight.",
        ),
        table(
            [t("입력 또는 기준", "Input or baseline"), "MAE", "RMSE", "ρ"],
            [
                row("mean", "훈련 집단 평균", "Training mean"),
                row("detection", "8종 검출 여부", "Detection only"),
                row("pair_local", "GLUL · CPS1 개인 참조", "Local GLUL · CPS1"),
                row("shared", "8종 공통", "Shared eight"),
                row("shift", "공통 예측 재중심화", "Shifted score"),
                row("local", "8종 개인 참조", "Local eight"),
                row("wide_local", "넓은 패널 개인 참조", "Local broad"),
                row("permuted", "위치 섞기", "Permuted labels"),
            ],
            t("표 1. 대조 조직 14명의 교차검증", "Table 1. Cross-validation across 14 controls"),
        ),
        p(
            "MAE는 사람별 평균 절대오차의 평균이다. RMSE는 사람별 평균제곱오차를 평균한 뒤 제곱근을 취했다. ρ는 사람 안에서 구한 스피어만 순위 상관의 평균이다. 위치 섞기는 훈련 대상자 안에서 한 차례 수행했다.",
            "MAE averages person-level mean absolute errors. RMSE takes the square root after averaging person-level mean squared errors. ρ averages within-person Spearman correlations. The negative control permuted training positions once within each person.",
            "sources",
        ),
        p(
            f"개인 참조로 {main['better']}/14명의 오차가 줄었다. MAE 차이는 {num(main['delta'], 5)}였다. 사람별 차이를 10,000회 재추출한 중앙 95% 범위는 {interval(main)}였다. 적합을 고정했으므로 훈련 집단의 겹침이나 재학습의 불확실성은 반영하지 못한다.",
            f"Local estimates improved for {main['better']}/14 people. The MAE difference was {num(main['delta'], 5)}. The central 95% range over 10,000 paired person resamples was {interval(main)}. Fixed fits omit uncertainty from overlapping training sets and refitting.",
            "note",
        ),
    )

    rows = []
    for key, ko, en in [
        ("2", "무작위 2개", "2 random"),
        ("4", "무작위 4개", "4 random"),
        ("8", "무작위 8개", "8 random"),
        ("16", "무작위 16개", "16 random"),
        ("32", "최대 32개", "Up to 32"),
        ("central", "중심 쪽 8개", "8 central"),
        ("portal", "문맥 쪽 8개", "8 portal"),
    ]:
        q = stress["stress"][key]
        rows.append([t(ko, en), num(q["local"], 4), num(q["shift"], 4), signed(q["local_bias"], 4)])

    page(
        t("참조 세포 선택", "Reference selection"),
        "<h1>"
        + t("8개를 어디서 고르느냐가 중요했다", "Where the eight cells came from mattered")
        + "</h1>",
        p(
            "주 분석을 본 뒤 두 가지를 추가로 물었다. 예측값의 중심만 옮겨도 같은 이득을 얻을까? 새 사람에게서 참조할 수 있는 세포 수와 위치가 제한되면 어떻게 달라질까?",
            "After the primary analysis, we asked whether shifting only the model output could explain the gain and whether limiting reference number or location changed it.",
        ),
        h("예측값의 중심만 옮긴 경우", "Shifting just the output"),
        p(
            f"공통 모델의 원점수에서 다른 세포의 원점수 평균을 빼고 훈련 집단의 평균 S를 더한 뒤 범위를 제한했다. MAE는 {num(stress['scores']['shift']['mae'], 5)}였다. 단백질별로 개인 참조를 적용하면 이 방법보다 {move['better']}/14명에서 오차가 작았다. 평균 차이는 {num(move['delta'], 5)}였다.",
            f"We subtracted the mean raw score of other cells from the shared score and added the training mean S before clipping. MAE reached {num(stress['scores']['shift']['mae'], 5)}. Protein-specific local centering yielded lower error for {move['better']}/14 people, a mean difference of {num(move['delta'], 5)}.",
        ),
        table(
            [
                t("참조 표본", "Reference"),
                t("개인 MAE", "Local MAE"),
                t("이동 MAE", "Shift MAE"),
                t("개인 편향", "Local bias"),
            ],
            rows,
            t(
                "표 2. 예측 시점에서 참조 세포만 바꾼 결과",
                "Table 2. Varying the reference cells at inference",
            ),
        ),
        p(
            f"각 세포에 대해 같은 사람의 다른 세포를 비복원 표집하고 {follow['draws']}번 평균했다. 최대 32개 조건에서는 21~32개를 썼다. 양 끝 조건은 영상 S로 한쪽에 가장 가까운 세포들을 골랐다. 예측 입력에서 S는 제외했다.",
            f"For each target we sampled peers without replacement and averaged {follow['draws']} draws. The 32-cell budget yielded 21–32 peers. To construct biased samples we used image S to select the eight cells nearest one end. The predictor never received those labels.",
            "sources",
        ),
        p(
            "편향은 예측에서 영상을 뺀 평균이다. 중심 쪽만 고르면 예측은 문맥 쪽으로, 문맥 쪽만 고르면 중심 쪽으로 옮겨갔다. 표본 위치가 다르면 같은 단백질 값의 기준도 달라진다.",
            "Bias averages prediction minus image S. Central references shifted estimates toward the portal end and portal references shifted them toward the centre. Changing the sample changed the reference level for each protein.",
            "note",
        ),
    )
    disruption = primary["disrupted"]["results"]
    panel, adjusted = stress["scores"]["panel"], stress["scores"]["panel_local"]
    page(
        t("오차의 위치", "Where predictions fail"),
        "<h1>" + t("양 끝의 세포는 중앙 쪽으로 예측했다", "Estimates at both ends moved inward") + "</h1>",
        trajectory(t, primary),
        p(
            f"중심 쪽 구간에는 14명의 54개, 문맥 쪽에는 13명의 49개가 있었다. 개인 참조 모델의 구간별 MAE는 각각 {num(primary['zones'][0]['mae']['local'], 3)}, {num(primary['zones'][-1]['mae']['local'], 3)}이었다. 평균 오차가 줄어도 양 끝을 구분하기 어렵다.",
            f"The central interval contained 54 cells from 14 people and the portal interval 49 from 13. Local MAEs there were {num(primary['zones'][0]['mae']['local'], 3)} and {num(primary['zones'][-1]['mae']['local'], 3)}. A lower overall error still leaves substantial uncertainty at the ends.",
        ),
        h("구조가 달라진 조직에서는", "Transfer to altered tissue"),
        p(
            f"대조군 전체로 학습한 뒤 구조가 달라진 4명의 조직에 적용했다. 8종 공통, 8종 개인 참조, 넓은 패널 개인 참조의 MAE는 각각 {num(disruption['shared']['mae'], 3)}, {num(disruption['local']['mae'], 3)}, {num(disruption['wide_local']['mae'], 3)}이었다. 개인 참조 8종의 순위 상관은 {num(disruption['local']['spearman'], 3)}이었다. 같은 연구에서 온 작은 집단이므로 독립적인 외부 검증이 필요하다.",
            f"Models fitted on all controls were evaluated on four people with disrupted tissue. MAEs were {num(disruption['shared']['mae'], 3)} for shared eight, {num(disruption['local']['mae'], 3)} for local eight and {num(disruption['wide_local']['mae'], 3)} for local broad. The local eight-marker rank correlation was {num(disruption['local']['spearman'], 3)}. This small group came from the same study. External validation remains open.",
        ),
        h("정규화와 결측의 영향", "Normalization and missingness"),
        p(
            f"같은 분석 자료에서 8종만으로 중앙값을 정하면 공통과 개인 참조 MAE는 {num(panel['mae'], 3)}과 {num(adjusted['mae'], 3)}이었다. GLUL은 509개 중 246개에서만 검출됐다. 검출 여부만으로도 위치를 일부 예측해 측정 과정의 영향이 남는다.",
            f"Using the eight markers alone to calculate the median in the same assay gave MAEs of {num(panel['mae'], 3)} and {num(adjusted['mae'], 3)}. GLUL was detected in only 246 of 509 cells. Detection alone predicted some position information, leaving a possible measurement effect.",
        ),
    )
    upstream = (
        "https://github.com/BorgwardtLab/Human_scDVP_Analysis/tree/" + primary["revision"] + "/data/human"
    )
    sources = [
        link(
            "https://doi.org/" + primary["source"],
            "Weiss 등 · Nature Metabolism (2026)",
            "Weiss et al. · Nature Metabolism (2026)",
        ),
        link(upstream, "공개 분석 자료", "Public assay release"),
        link(AXIS, "위치 계산 코드", "Position code"),
        source("LIVER_SOURCES.md", "저작자와 이용 조건", "Attribution and terms"),
        source("LIVER_POSITION_PLAN.md", "주 분석 계획", "Primary plan", primary["plan"]),
        source("LIVER_CONTEXT_PLAN.md", "후속 분석 계획", "Follow-up plan", follow["plan"]),
        source("liver_position.py", "위치 예측", "Position code and fits"),
        source("liver_context.py", "표본 선택 검사", "Reference stress tests"),
        source("liver_position_results.json", "주 분석 집계", "Primary aggregates"),
        source("liver_context_results.json", "후속 집계", "Follow-up aggregates"),
        source("LIVER_POSITION.md", "재실행 방법", "Reproduction steps"),
    ]
    page(
        t("한계와 재현", "Limits and reproduction"),
        "<h1>" + t("다음 검증은 다른 표본에서", "A test for another collection") + "</h1>",
        p(
            "같은 사람의 다른 세포에 대한 측정을 쓸 수 있는 조건에서 얻은 결과다. 한 세포만 들어왔을 때는 개인 참조를 구할 수 없다. 참조 세포의 위치가 편중될 수 있고 단백질 양에는 사람과 실험 배치의 영향이 섞인다.",
            "The local method requires measurements from other cells of the new person. It cannot run on an isolated target. Tissue coverage may be uneven, and differences between people can be confounded with batch effects.",
        ),
        h("다음 실험에서 고정할 항목", "What to fix before the next experiment"),
        p(
            "별도 기관에서 확보한 공개 조직으로 모델과 전처리를 고정해 비교한다. 참조 위치를 넓게 포괄한 경우와 연속 절편의 좁은 영역에서 뽑은 경우를 나누고, 대상자별 MAE와 양 끝 구간의 오차를 함께 보고한다.",
            "Freeze the models and preprocessing before evaluating a public cohort from another site. Compare broad reference coverage with a narrow contiguous section. Report per-person MAE and the errors near each vessel.",
        ),
        p(
            "주 분석 전에 원 논문의 결론과 자료 구조를 확인하고 분석 계획을 기록했다. 참조 수와 위치 실험은 주 결과를 본 뒤 계획했다. 식별자 표기가 다른 1명을 제외하고 13명으로 재학습해도 개인 참조의 MAE가 공통보다 낮았다.",
            "We knew the original findings and file structure when recording the primary plan. The reference experiments were planned after seeing the main result. Excluding the one control with a different identifier spelling and refitting on 13 preserved the direction of the difference.",
        ),
        h("원자료와 코드", "Sources and code"),
        '<div class="links">' + "".join("<div>" + x + "</div>" for x in sources) + "</div>",
        p(
            "AI 보조 탐색 분석이다. 국제 사전등록을 거치지 않았다. 세포의 위치는 개인의 혈당이나 간 기능을 추정하는 지표로 검증되지 않았다. 독립적 재분석과 연구자 검토가 필요하다.",
            "This AI-assisted exploratory analysis had no registry preregistration. Cell position has no established use here for estimating personal glucose levels or liver function. Independent reproduction and researcher review are needed.",
            "note",
        ),
        '<div class="actions">'
        + link("./", "연구 목록으로", "Research index")
        + link("../#world/liver", "간소엽 열기 ↗", "Open the lobule ↗")
        + "</div>",
    )
    return f'<article lang="{lang}">' + "\n".join(pages) + "</article>"


CSS = """
figure{margin:.9rem auto;width:min(100%,588px)}
svg text{font-size:13px}
.links{display:grid;grid-template-columns:1fr 1fr;gap:.32rem 1rem;font-size:.89rem;padding:.45rem 0}
.links div:first-child{grid-column:1 / -1}
section:nth-child(3) tbody tr:nth-child(6) *{background:var(--wash);color:var(--green);font-weight:650}
section:nth-child(4) tbody tr:nth-child(n+6) *{background:#fff3e9;color:#843c16}
article[lang=en] h1{letter-spacing:-.034em}
@media(max-width:540px){
 .links{grid-template-columns:1fr}
 figure{width:calc(100% + 20px);margin-inline:-10px}
 .folio{font-size:.7rem;letter-spacing:0}
 th,td{font-size:clamp(11px,3.25vw,14px)}
}
@media print{
 :root{font-size:12.3pt;line-height:1.5}
 section{min-height:262mm}
 section:first-child .lead{font-size:13.6pt}
 figure{width:158mm;margin-block:1.1rem}
 figure svg{overflow:visible}
 p,figcaption{orphans:2;widows:2}
}
"""


def render():
    primary, follow = (
        json.loads((HERE / f"liver_{kind}_results.json").read_text(encoding="utf-8"))
        for kind in ("position", "context")
    )
    for key in ("local", "shared"):
        if primary["control"]["results"][key] != follow["control"]["scores"][key]:
            raise ValueError("Mismatched reference cohort")
    return (
        head(TITLE).replace("</style>", CSS + "</style>")
        + "\n".join(edition(primary, follow, lang) for lang in ("ko", "en"))
        + "\n</body></html>\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    flags = parser.add_mutually_exclusive_group(required=True)
    flags.add_argument("--check", action="store_true")
    flags.add_argument("--write", action="store_true")
    args = parser.parse_args()
    value = render()
    if args.write:
        PAGE.write_text(value, encoding="utf-8")
    elif PAGE.read_text(encoding="utf-8") != value:
        raise SystemExit(f"Update {PAGE.name}")
