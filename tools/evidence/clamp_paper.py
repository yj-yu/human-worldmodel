"""Bilingual draft on one prior clamp collection, from frozen aggregate results."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

if __package__:
    from .study_layout import head, num, table
else:
    from study_layout import head, num, table

PAPER = Path(__file__).resolve().parents[2] / "docs/research/clamp.html"
RESULTS = Path(__file__).with_name("clamp_results.json")
DIGEST = "d2b9f323b15bf40d9a57e2a667492b86ae4b09ec3af09f1889766ef3060cf1cb"
ROOT = "https://github.com/yj-yu/human-worldmodel/blob/"
GROUPS = ("healthy", "diabetes", "transfer")
METHODS = ("fixed", "carry", "update", "slope")


def load():
    raw = RESULTS.read_bytes()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Review the interpretation before publishing changed results")
    return json.loads(raw)


def signed(x):
    return ("+" if x > 0 else "") + num(x)


def figure(body, title, caption, h):
    return f"""<figure><svg viewBox="0 0 480 {h}" role="img" aria-label="{title}">
<title>{title}</title>{body}</svg><figcaption>{caption}</figcaption></figure>"""


def errors(curves, names, t):
    """Use a shared scale and label each value for color-independent reading."""
    bars = ""
    for i, name in enumerate(names):
        y = 17 + 53 * i
        bars += f'<text class="axis" x="1" y="{y + 13}">{name}</text>'
        for j, k in enumerate(("fixed", "update")):
            value = curves[GROUPS[i]]["mae"][k]
            w, top = value * 6.15, y + 19 * j
            color = "#8196a6" if not j else "#00776b"
            bars += (
                f'<rect x="117" y="{top - 10}" width="{w:.2f}" height="11" rx="2" fill="{color}"/>'
                f'<text x="{124 + w:.2f}" y="{top + 1}">{num(value)}</text>'
            )
    for j in (0, 20, 40):
        x = 117 + j * 6.15
        bars = f'<line class="grid" x1="{x}" x2="{x}" y1="2" y2="155"/>' + bars
        bars += f'<text x="{x}" y="172" text-anchor="middle">{j}</text>'
    return figure(
        bars + '<text x="469" y="172" text-anchor="end">mg/min</text>',
        t("집단별 평균 절대 오차", "Mean absolute error by group"),
        t(
            "그림 1. 회색 위쪽 막대는 기본식, 초록색 아래쪽 막대는 한 번 보정한 결과다. 짧은 막대일수록 오차가 작다. 별도 연구에서는 단 한 단계만 평가할 수 있었다.",
            "Figure 1. Within each group, the upper gray bar shows the fixed model and the lower green bar the one-time correction. Shorter is better. Only one later step was available in the other study.",
        ),
        179,
    )


def steps(curves, names, t):
    """Each mark is a paired change, preserving the order of targets."""
    out = ""
    for j, label in enumerate(names[:2]):
        out += f'<text x="{161 + j * 210}" y="18" text-anchor="middle" class="axis">{label}</text>'
        out += f'<path class="origin" d="M{161 + j * 210} 31v141"/>'
    for i, row in enumerate(curves["healthy"]["scored"]):
        y = 45 + i * 29
        out += f'<text x="6" y="{y + 5}">{row["target_mg_dl"]}</text>'
        for j, k in enumerate(GROUPS[:2]):
            e = curves[k]["scored"][i]["error"]
            change = abs(e["update"]) - abs(e["fixed"])
            x, w = 161 + j * 210, change * 3.1
            color = "slow" if change < 0 else "usual"
            side, pad = ("end", -7) if change < 0 else ("start", 7)
            out += (
                f'<path class="ci {color}" d="M{x} {y} h{w:.2f}"/>'
                f'<circle class="{color}" cx="{x + w:.2f}" cy="{y}" r="4"/>'
                f'<text x="{x + w + pad:.2f}" y="{y + 5}" text-anchor="{side}">{signed(change)}</text>'
            )
    return figure(
        out,
        t("보정으로 달라진 단계별 절대 오차", "Change in absolute error by clamp step"),
        t(
            "그림 2. 왼쪽 눈금은 목표 혈당(mg/dL)이다. 세로선보다 왼쪽에 있는 점은 보정으로 절대 오차가 줄어든 단계, 오른쪽은 늘어난 단계다. 수치는 보정 후 오차에서 기본식의 오차를 뺀 값(mg/min)이다.",
            "Figure 2. Rows give the glucose targets in mg/dL. Points left of the vertical lines mean lower absolute error after correction. Points to the right mean higher error. Labels show the change in mg/min.",
        ),
        180,
    )


def edition(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    def page(i, label, text):
        version = t("연구 초안 28 · 동료 심사 전", "Research draft 28 · Before peer review")
        return f"""<section>
<div class="folio"><span>{version}</span><span>{label}</span></div>
{text}
<footer><span>Human Worldmodel · Renal glucose</span><span>{i} / 4</span></footer>
</section>"""

    def p(ko, en, style=""):
        return f'<p class="{style}">{t(ko, en)}</p>'

    def h(ko, en):
        return f"<h2>{t(ko, en)}</h2>"

    scores = data["scores"]
    main = scores["main"]
    curves = main["curves"]
    names = t(("건강군", "2형 당뇨군", "별도 연구"), ("Healthy", "T2D", "Other study"))
    rows = [curves[k] for k in GROUPS]
    means = main["equal_group_mae"]
    perf = [
        [name] + [num(curve["mae"][m]) for m in METHODS] for name, curve in zip(names, rows, strict=True)
    ] + [[t("동일 가중", "Equal wt.")] + [num(means[m]) for m in METHODS]]
    one = page(
        1,
        t("질문과 결과", "Question and result"),
        "<h1>"
        + t(
            "소변을 한 번 모아 측정하면 다음 요당 배설률을 더 잘 예측할까?",
            "Can one urine collection improve later glucose excretion estimates?",
        )
        + "</h1>"
        + p(
            "혈당을 단계별로 일정하게 유지한 두 연구의 집단 평균을 이용했다. 첫 측정 오차로 이후 추정치를 보정하자 세 집단 중 두 곳에서 오차가 줄고 2형 당뇨군에서는 늘었다. 모든 집단에서 좋아져야 한다는 사전 기준을 충족하지 못했다.",
            "We used group means from two studies that held blood glucose at successively higher targets. One earlier correction reduced error in two of three groups and increased it in the type 2 diabetes (T2D) group. The rule failed the prespecified requirement of improvement in every group.",
            "lead",
        )
        + errors(curves, names, t)
        + table(
            t(
                ["집단", "기본식", "첫 값 유지", "보정", "직선"],
                ["Group", "Fixed", "Carry", "Update", "Line"],
            ),
            perf,
            t(
                "표 1. 이후 11개 단계의 평균 절대 오차(mg/min)",
                "Table 1. Mean absolute error across 11 later steps (mg/min)",
            ),
        )
        + p(
            "집단별 평균에 같은 가중치를 주면 33.69에서 29.55 mg/min으로 줄었다. 같은 첫 측정에서 출발해 직선으로만 예측해도 28.26 mg/min이었다. 별도 연구의 관측 한 개와 앞 연구의 집단별 관측 다섯 개가 같은 비중을 갖는다.",
            "Equal weighting of groups reduced error from 33.69 to 29.55 mg/min. A line through the same starting point achieved 28.26 mg/min. One later point from the other study has as much weight as five points from either group in the first study.",
        )
        + p(
            "배설률은 1분 동안 소변으로 나오는 포도당의 질량이다. 식후 한 사람의 소변 농도를 알아내려면 소변의 양과 방광에 이미 있던 양도 필요하다.",
            "Excretion rate is mass of glucose per minute. Estimating an individual’s urine concentration after eating also requires urine volume and the contents already in the bladder.",
            "note",
        ),
    )
    earlier = []
    for name, curve in zip(names, rows, strict=True):
        z = curve["anchor"]
        earlier.append(
            [name, z["target_mg_dl"], num(z["read"]), num(z["fixed"]), signed(z["read"] - z["fixed"])]
        )
    two = page(
        2,
        t("측정과 계산", "Measurements"),
        h("각 집단의 첫 측정 하나만 허용했다", "Only one earlier reading per group")
        + p(
            "DeFronzo 등은 건강한 성인 12명과 2형 당뇨병이 있는 성인 12명을 연구했다. 투약 전 그림 3A에서 각 집단의 300 mg/dL 단계를 기준으로 삼고 350부터 550까지 50씩 올린 다섯 단계를 평가했다. 40분간 배설한 양을 40으로 나눴다. 연구에서 보고한 집단별 절대 사구체여과율은 각각 128, 127 mL/min이었다.",
            "DeFronzo et al. enrolled 12 healthy adults and 12 with type 2 diabetes. We read each pretreatment curve in Figure 3A at 300 mg/dL, then scored all five targets from 350 through 550 in steps of 50. We divided 40-minute amounts by 40. Reported mean absolute glomerular filtration rates were 128 and 127 mL/min.",
        )
        + p(
            "Polidori 등의 1부에는 메트포르민을 복용하던 14명이 참여했다. 그림 B에서 261 mg/dL 단계로 보정하고 306에서 평가했다. 60분을 기다린 뒤 90분간 모은 소변의 배설률을 읽었다. 체표면적으로 보정된 청소율을 절대 여과율로 대체할 수 없어 미리 정한 120 mL/min을 사용했다.",
            "The other study included 14 people taking metformin in part 1 of Polidori et al. We used panel B to calibrate at 261 mg/dL and score at 306. Collection lasted 90 minutes after a 60-minute wait. We used the planned 120 mL/min because clearance indexed to body surface area cannot directly replace absolute filtration.",
        )
        + table(
            t(["집단", "목표", "측정", "기본식", "보정량"], ["Group", "Target", "Read", "Fixed", "Offset"]),
            earlier,
            t(
                "표 2. 기준 단계의 목표 혈당(mg/dL)과 배설률(mg/min)",
                "Table 2. Earlier target (mg/dL) and rates (mg/min)",
            ),
        )
        + h("나중에 잰 값은 다시 넣지 않았다", "Later measurements never enter the update")
        + p(
            "혈당 G와 포화점 c의 차이 중 양수 부분을 평균해 U를 구한다. c는 190부터 294.89 mg/dL까지 균일하다고 가정한다. 여과율 F의 단위는 dL/min이다. 기본식 P는 첫 연구에서 이동 지연 5분을 반영해 직전 단계의 배설률을 ⅛, 현재를 ⅞로 섞는다. 두 번째 연구에서는 현재 값만 쓴다.",
            "U is the mean positive part of target glucose G minus saturation point c, uniform from 190 to 294.89 mg/dL. Filtration F is in dL/min. The fixed estimate P blends ⅛ of the preceding rate with ⅞ of the current rate for a five-minute delay in the first study. Only the current rate enters the other study.",
        )
        + p(
            "배설률 = F × [U + 0.0003 × (G − U)]<br>보정량 = 첫 측정 − 첫 기본값<br>보정 예측 = 이후 기본값 + 보정량",
            "Rate = F × [U + 0.0003 × (G − U)]<br>Offset = first reading − first fixed estimate<br>Update = later fixed estimate + offset",
            "formula",
        )
        + p(
            "보정 예측의 하한은 0이고 상한은 같은 구간의 포도당 여과율이다. 첫 측정값을 그대로 반복하는 방법과 목표 혈당의 증가분에 F를 곱해 더하는 직선도 평가했다.",
            "We bounded the update between zero and filtered glucose over the same interval. We also repeated the initial observation unchanged and added F times the rise in target glucose to it for a linear comparison.",
        )
        + p(
            "건강군의 예를 보면 300 mg/dL에서 읽은 51.25는 기본값 67.30보다 16.05 mg/min 낮았다. 350 mg/dL에서 기본식이 129.76을 예측하므로 16.05를 빼면 113.71이다. 다음 단계를 계산할 때도 처음의 16.05만 뺀다.",
            "In the healthy group, the reading of 51.25 at 300 mg/dL was 16.05 mg/min below the fixed estimate of 67.30. At 350 mg/dL the model gave 129.76. Subtracting 16.05 gives 113.71. Every later step uses the same original offset.",
            "note",
        ),
    )
    three = page(
        3,
        t("오차의 방향", "Direction of error"),
        h("같은 방향으로 보정해도 결과는 갈렸다", "Similar offsets, different outcomes")
        + p(
            "첫 연구에서 두 집단의 보정량은 모두 약 −16 mg/min이었다. 이후 다섯 단계 중 건강군에서는 네 단계의 절대 오차가 줄었고 2형 당뇨군에서는 두 단계에서만 줄었다. 550 mg/dL에서는 읽은 값이 두 집단 모두 예측을 크게 웃돌았다. 두 점을 모두 남겼다.",
            "Both offsets in the first study were about −16 mg/min. Absolute error fell at four of five targets in the healthy group and at two in the diabetes group. At 550 mg/dL both observed values substantially exceeded predictions. We kept both points.",
        )
        + steps(curves, names, t)
        + h("첫 오차만으로 보정이 통할 때를 알 수 없다", "The first error cannot identify when to update")
        + p(
            "기본식에서 실제로 읽은 값을 뺀 오차를 e, 보정량을 d라 하자. 위아래 제한에 걸리지 않으면 |e + d|가 |e|보다 작을 조건은 d(2e + d) &lt; 0이다. 이 두 집단에서는 기본식이 약 8 mg/min 넘게 과대 추정해야 보정이 유리하다.",
            "Let e be the fixed estimate minus the reading, and d the offset. Away from clipping, |e + d| is below |e| exactly when d(2e + d) &lt; 0. In both groups, the fixed model needed to overestimate the rate by more than about 8 mg/min for the correction to help.",
        )
        + p(
            "2형 당뇨군의 450 mg/dL 단계에서는 기본식이 이미 약 14 mg/min 낮았다. 보정한 뒤에는 약 30 mg/min 낮았다. 이 해석에는 나중에 읽은 값이 필요하므로 보정할 시점을 고르는 데 쓸 수 없다.",
            "At 450 mg/dL in the diabetes group, the fixed estimate was already about 14 mg/min too low. After correction it was about 30 too low. This explanation uses the later reading, so it cannot decide when to update in advance.",
            "note",
        )
        + h("직선과 얼마나 다른가", "How different was a line?")
        + p(
            "포화점 상한을 넘으면 식의 기울기는 F다. 첫 연구에서 지연을 없애면 보정 예측과 직선이 일치한다. 기본 지연을 넣어도 두 집단에서 차이는 각각 1.54, 1.52 mg/min에 그친다. 반면 별도 연구에서는 기준 혈당이 포화 구간 안에 있어 차이가 6.57 mg/min이었다.",
            "Above the highest saturation point the slope is F. Removing the delay makes the update identical to a line in the first study. Even with the default delay the gaps are only 1.54 and 1.52 mg/min. The other anchor falls within the saturation range, giving a 6.57 mg/min gap.",
        ),
    )
    labels = [
        ("main", t("기본", "Primary")),
        ("default_filtration", t("여과율 120", "GFR 120")),
        ("no_delay", t("지연 없음", "No lag")),
        ("delay_15", t("지연 15분", "15 min lag")),
        ("filtration_85", t("여과율 −15%", "GFR −15%")),
        ("filtration_115", t("여과율 +15%", "GFR +15%")),
    ]
    sensitivity = [
        [test] + [signed(scores[k]["curves"][g]["update_minus"]["fixed"]) for g in GROUPS]
        for k, test in labels
    ]
    links = (
        '<div class="sources">'
        '<p><a href="https://doi.org/10.2337/dc13-0387">DeFronzo et al. · Diabetes Care · Fig. 3A</a></p>'
        '<p><a href="https://doi.org/10.1210/jc.2012-4205">Polidori et al. · J Clin Endocrinol Metab · Part 1, B</a></p>'
        f'<p><a href="{ROOT}{data["protocol"]}/tools/evidence/CLAMP_PROTOCOL.md">'
        + t("그림 판독 전 평가 계획", "Plan recorded before plot extraction")
        + "</a> · "
        + f'<a href="{ROOT}main/tools/evidence/CLAMP_MEMORY.md">'
        + t("단계별 수치와 재현 방법", "All targets and reproduction")
        + "</a></p></div>"
    )
    four = page(
        4,
        t("민감도와 한계", "Sensitivity"),
        h("여과율 가정에 따라 판정이 뒤집혔다", "Filtration changed the decision")
        + p(
            "보정의 평균 절대 오차가 모든 집단에서 기본식과 첫 값 유지보다 작아야 채택하기로 했다. 여과율을 15% 올린 경우에만 통과했다. 이 결과를 보고 기본 여과율을 바꾸지 않았다.",
            "We required a lower mean absolute error than both the fixed model and carrying the first reading forward in every group. Only the 15% increase in filtration passed. We kept the original settings.",
        )
        + table(
            [t("조건", "Setting"), *names],
            sensitivity,
            t(
                "표 3. 보정 오차 − 기본식 오차(mg/min). 음수면 개선",
                "Table 3. Update minus fixed error (mg/min). Negative favors updating.",
            ),
        )
        + p(
            "그림의 각 점을 중심 또는 위아래 2픽셀에서 독립적으로 다시 읽는 모든 조합을 계산했다. 기본식 대비 가장 불리한 차이는 표의 집단 순서대로 −1.07, +3.94, −9.53 mg/min이었다. 이는 판독 민감도이며 표본 오차의 신뢰구간은 구하지 않았다.",
            "We enumerated all combinations of independently reading each point at its center or two pixels above or below. Worst differences against the fixed model were −1.07, +3.94 and −9.53 mg/min in table order. This probes reading sensitivity. It does not quantify sampling uncertainty.",
        )
        + h("개인 모형에 쓰려면", "Before an individual trial")
        + p(
            "연구 설계와 앞선 결과는 알고 있었다. 그림에서 집단 평균을 읽기 전에 평가 순서와 판단 기준을 기록했다. 실제로 도달한 혈당은 목표치와 다를 수 있다. 점마다 포함된 인원과 개인별 반복 측정값은 확인할 수 없었다. 같은 집단에서 이어진 혈당 단계들을 독립된 사람으로 셀 수 없다.",
            "Study designs and earlier findings were known. We recorded the evaluation order and decision rule before extracting the means. Achieved glucose may differ from target. Per-point counts and individual repeats were unavailable. Successive steps within a group cannot be counted as independent people.",
        )
        + p(
            "다음 검증에는 실제 혈당, 절대 여과율, 정확한 채뇨 구간과 부피가 함께 기록된 반복 측정이 필요하다. 첫 측정 이후의 결과를 가린 채 다른 날의 예측을 비교할 수 있어야 한다. 현재 가상 인체에는 보정을 적용하지 않았다.",
            "A future test would need paired measurements of achieved glucose, absolute filtration, timed collections and volumes. Later values must stay hidden during prediction on new days. The virtual body uses no such correction.",
            "note",
        )
        + links
        + '<div class="actions"><a href="../#world/tubule">'
        + t("세뇨관 탐색", "Explore the tubule")
        + "</a>"
        + '<a href="../#world/void">'
        + t("시료의 구성", "Sample composition")
        + "</a>"
        + '<a href="./renal.html">'
        + t("배설률 연구 · 영문", "Renal model study")
        + "</a></div>",
    )
    return f'<article lang="{lang}">' + one + two + three + four + "</article>"


def render():
    data = load()
    start = head("요당 배설률의 한 번 보정 · One prior urine collection")
    start = start.replace("10.8pt", "12.0pt").replace("11.4pt", "13.0pt")
    start = start.replace(
        "</style>",
        """
section:nth-child(2) tbody tr:nth-child(2) *{font-weight:400;color:var(--ink)}
section:first-child tbody tr:last-child *{font-weight:600;color:var(--green)}
figure{max-width:574px;margin:1rem auto .4rem}
figure text{font-size:14px}
@media print{figure{max-width:530px;margin:.85rem auto .5rem}section h2{margin-top:1.16rem}}
@media screen and (max-width:500px){figure text{font-size:15px}.folio{font-size:.7rem}}
</style>""",
    )
    return start + edition(data, "ko") + "\n" + edition(data, "en") + "\n</body></html>\n"


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    group = cli.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = cli.parse_args()
    html = render()
    if args.write:
        PAPER.write_text(html, encoding="utf-8")
    elif PAPER.read_text(encoding="utf-8") != html:
        raise SystemExit("Update " + PAPER.name)


if __name__ == "__main__":
    main()
