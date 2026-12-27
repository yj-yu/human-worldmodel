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
PAPER = ROOT / "docs/research/scapula.html"
REPO = "https://github.com/yj-yu/human-worldmodel/blob/"
HASH = "f17a247b94c47c872a75a444c79dd53ca6f41ceb202ee3c2b40916fbabec8353"


def load():
    raw = Path(__file__).with_name("scapula.json").read_bytes()
    if hashlib.sha256(raw).hexdigest() != HASH:
        raise ValueError("Review changed sweat results before rebuilding the draft")
    return json.loads(raw)


def comparison(study, t):
    """Two trial means and four separately computed back predictions."""
    a, b = study["group"]["patch"]["visits"]
    demand = study["replay"]["pause"]["local"]["male"]["demand"]
    e = [demand["rest"], *demand["estimated"]]
    title = t("왼쪽 패치와 등 모형", "Left scapular patch and back model")
    svg = f'<svg viewBox="0 0 440 171" role="img" aria-label="{title}"><title>{title}</title>'

    def Y(v):
        return 141 - v * 47

    for i in range(3):
        svg += f'<path d="M31 {Y(i)}H430" class="grid"/><text x="23" y="{Y(i) + 4}" text-anchor="end">{i}</text>'
    for j, s in enumerate([t("휴식", "Rest"), "200", "250", "300"]):
        x = 80 + 100 * j
        for k, (val, c) in enumerate(
            zip([a[j], b[j], e[j]], ["#006960", "#af4819", "#66788d"], strict=True)
        ):
            px = x - 23 + 23 * k
            svg += f'<rect x="{px - 9}" y="{Y(val)}" width="18" height="{47 * val}" rx="1.5" fill="{c}"/>'
        svg += f'<text class="axis" x="{x}" y="161" text-anchor="middle">{s}</text>'
    svg += "</svg>"
    labels = [t("1차", "Trial 1"), t("2차", "Trial 2"), t("등 모형", "Modeled back")]
    key = (
        '<div class="trials">' + "".join(f"<span>{a}</span>" for a in labels) + "</div>"
    )
    caption = t(
        "그림 1. 열 생산 목표(W/m²)에 따른 왼쪽 패치 발한량과 등 전체의 모형 추정치(mg/cm²/min). 패치는 시험별 9명, 모형은 18회 평균이다. 휴식 패치의 정확한 채취 시점은 불분명하다.",
        "Figure 1. Left patch and modeled back (mg/cm²/min) by heat target (W/m²). Each trial averages nine people. The model averages 18 runs. Rest patch timing is uncertain.",
    )
    return f'<figure>{key}<div class="study-bars">{svg}</div><figcaption>{caption}</figcaption></figure>'


def intervals(study, t):
    label = t(
        "보정으로 인한 절대오차 변화", "Change in absolute error after calibration"
    )
    svg = f'<svg viewBox="0 0 470 117" role="img" aria-label="{label}"><title>{label}</title>'

    def X(v):
        return 415 + 365 * v

    for x in [-0.8, -0.6, -0.4, -0.2, 0]:
        style = "grid" if x else "origin"
        svg += f'<path class="{style}" d="M{X(x)} 6V85"/><text x="{X(x)}" y="104" text-anchor="middle">{num(x, 1)}</text>'
    for i, key in enumerate(["paired", "all_patches"]):
        sample = study[key]
        a, b = map(X, sample["interval"])
        x = X(sample["models"]["personal"]["difference"])
        y = 27 + 40 * i
        label = t("출력 범위 내", "In range") if not i else t("전체 쌍", "All pairs")
        style = "slow" if not i else "usual"
        svg += f'<g class="{style}"><text x="0" y="{y + 5}">{label} · {sample["n"]}</text><path class="ci" d="M{a} {y}H{b}"/><path class="end" d="M{a} {y - 6}v12M{b} {y - 6}v12"/><circle r="5" cx="{x}" cy="{y}"/></g>'
    cap = t(
        "그림 2. 개인 보정 후 오차에서 보정 전 오차를 뺀 값(mg/cm²/min). 선은 사람 단위 재표집의 95% 구간이다. 두 집단은 중복된다.",
        "Figure 2. Personal minus peer MAE (mg/cm²/min), with descriptive 95% participant bootstrap intervals. The cohorts overlap.",
    )
    return f'<figure><div class="forest">{svg}</div><figcaption>{cap}</figcaption></figure>'


def edition(data, lang):
    study = data

    def t(ko, en):
        return ko if lang == "ko" else en

    def page(i, subtitle, content):
        stamp = t(
            "연구 초안 25 · 동료 심사 전", "Research draft 25 · Before peer review"
        )
        return f"""<section>
<div class="folio"><span>{stamp}</span><span>{subtitle}</span></div>
{content}
<footer><span>Human Worldmodel · Sweat · 2 × 3</span><span>{i} / 4</span></footer>
</section>"""

    def h(ko, en):
        return f"<h2>{t(ko, en)}</h2>"

    def p(ko, en, style=""):
        return f'<p class="{style}">{t(ko, en)}</p>'

    def link(path, ko, en):
        return f'<a href="{path}">{t(ko, en)}</a>'

    def resource(revision, path, ko, en):
        return link(REPO + revision + "/tools/evidence/" + path, ko, en)

    one, all_pairs, mass = [study[k] for k in ("paired", "all_patches", "mass")]
    models = one["models"]
    base, own = models["population"], models["personal"]
    n = one["n"]
    before, after = [num(m["mae"], 3) for m in (base, own)]
    body0, body1 = [
        num(mass["models"][m]["mae"], 1) for m in ("population", "personal")
    ]
    chamber = study["replay"]
    checked = chamber["pause"]["local"]["male"]

    def interval(a, d=3):
        return "[" + ", ".join(num(v, d) for v in a["interval"]) + "]"

    first = page(
        1,
        t("질문과 자료", "Question and data"),
        "<h1>"
        + t(
            "5분간 모은 땀으로 나흘 뒤 운동할 때의 발한량을 예측할 수 있을까?",
            "Can a five-minute sweat patch predict a harder ride four days later?",
        )
        + "</h1>"
        + p(
            f"성인 {n}명이 낮은 강도로 자전거를 탔을 때 등에 붙인 패치 한 장으로, 다음 시험의 더 높은 두 강도에서 패치 발한량을 예측했다. 개인차를 반영하자 평균 절대오차가 {before}에서 {after} mg/cm²/min으로 줄었다.",
            f"A low-intensity patch from the first heat trial reduced mean absolute error from {before} to {after} mg/cm²/min at two higher intensities on the second trial. The comparison included {n} adults.",
            "lead",
        )
        + h("같은 시각, 같은 순서", "Same time of day, same sequence")
        + p(
            "Peel 등의 반복 측정 연구를 다시 분석했다. 예비 검사 뒤 두 시험에서 참가자는 약 38°C의 방에서 30분간 앉아 쉬고 자전거를 30분씩 세 번 탔다. 운동 사이에는 10분씩 쉬었다. 운동 마지막 5분에 왼쪽 견갑부의 5 × 5.5 cm 패치에 흡수된 땀을 쟀다.",
            "We reanalyzed a repeatability study by Peel and colleagues. After familiarization, both trials began with 30 minutes seated near 38°C. Three 30-minute rides followed, separated by ten-minute breaks. A 5 × 5.5 cm patch collected sweat over the left scapula in the last five minutes of each ride.",
        )
        + comparison(study, t)
        + p(
            "12명 중 9명은 두 시험의 기계 출력이 모두 모형 범위인 50–200 W였다. 세 강도의 평균 출력은 60, 80, 99 W였다. 가로축은 체표면적당 열 생산 목표다. 여섯 운동 구간에서 패치 값이 모두 있는 11명도 따로 분석했다.",
            "Nine of 12 people stayed within the model's 50–200 W mechanical range in both trials. Mean power was 60, 80 and 99 W. The horizontal axis gives heat production targets per body area. We also analyzed all 11 participants with six exercise patches.",
        )
        + '<div class="note">'
        + p(
            "실제 운동 순서는 항상 같았다. 강도가 올라가면서 앞선 운동의 열과 피로도 쌓인다. 다음 강도에서의 예측력에는 이 순서의 영향도 섞여 있다.",
            "Intensity always rose in the same sequence. Heat and fatigue from earlier rides accumulated. The forecasts therefore include the effect of that order.",
        )
        + "</div>"
        + '<div class="actions">'
        + link("../#world/thermal/patch", "3D에서 실험 보기", "Explore the study in 3D")
        + link("../#world/thermal/sweat", "피부 단면", "Skin cutaway")
        + "</div>",
    )

    def row(key, ko, en):
        m = models[key]
        score = [*m["stage_mae"], m["mae"], m["bias"]]
        return [t(ko, en), *[num(x, 3) for x in score]]

    ah = all_pairs["models"]
    second = page(
        2,
        t("개인 보정", "Personal calibration"),
        h("첫 시험에서 한 번만 잰다면", "A single patch from trial one")
        + p(
            "한 명씩 제외하고 나머지 사람의 첫 시험에서 강도별 평균을 구했다. 제외한 사람이 첫 시험의 낮은 강도에서 평균보다 얼마나 더 많이 또는 적게 흘렸는지 계산했다. 그 차이를 높은 두 강도의 평균에 더하고 음수는 0으로 처리했다.",
            "Hold one person out. Calculate trial-one means for the others at each intensity. Take the held person's low-stage deviation from that mean, add it to the two higher means and clip below zero.",
        )
        + p(
            "두 번째 시험 자료는 예측식에 쓰지 않았다. 개인별로 두 강도의 절대오차를 평균한 뒤 사람 간 평균을 냈다. 편향의 부호는 예측값에서 측정값을 뺀 방향이다.",
            "Trial two supplied no training values. We averaged the two absolute errors per person and then across people. Bias is prediction minus measurement.",
        )
        + '<div class="formula"><b>ŷⱼ = max(0, μⱼ + βⱼ · (x − μ₂₀₀))</b>'
        + p(
            "x는 첫 저강도 패치, μ는 다른 참가자 평균이다. 보정 전에는 β = 0, 주 분석에서는 β = 1이다.",
            "x is the first low patch, μ the peer mean. Set β = 0 for the baseline and β = 1 for the primary model.",
        )
        + "</div>"
        + table(
            [t("예측 방법", "Estimator"), "250", "300", "MAE", t("편향", "Bias")],
            [
                row("population", "동료 평균", "Peer mean"),
                row("personal", "개인차 더하기", "Add offset"),
                row("slope", "기울기 학습", "Fit slopes"),
                row("carry", "저강도 값 유지", "Hold low"),
                row("repeat", "같은 강도 재사용", "Reuse high"),
            ],
            t(
                "표 1. 두 번째 시험의 평균 절대오차와 편향(mg/cm²/min)",
                "Table 1. Trial-two MAE and bias (mg/cm²/min)",
            ),
        )
        + p(
            f"9명 중 {own['better']}명이 개선됐다. 전체 11명에서는 오차가 {num(ah['population']['mae'], 3)}에서 {num(ah['personal']['mae'], 3)}으로 줄었다. 각각의 오차 차이 구간은 {interval(one)}, {interval(all_pairs)}이었다.",
            f"Error fell for {own['better']} of nine. Across all 11 pairs, MAE fell from {num(ah['population']['mae'], 3)} to {num(ah['personal']['mae'], 3)}. The intervals were {interval(one)} and {interval(all_pairs)}, respectively.",
        )
        + intervals(study, t)
        + p(
            "사람을 복원 추출해 1만 번 다시 적합했다. 평가할 사람이 여러 번 뽑히면 그 사람의 모든 복사본을 학습에서 제외했다. 기울기 학습은 강도별 최소제곱 기울기를 0 이상으로 제한한 보조 분석이다. 마지막 행에는 고강도 패치 두 장이 더 필요하다.",
            "We resampled people 10,000 times, refitting without any copy of each test person. A secondary comparison used nonnegative least-squares slopes per stage. The last row requires two extra high-stage patches.",
        ),
    )

    old = chamber["straight"]["loss"]
    pause = chamber["pause"]["loss"]

    def clock(key, ko, en):
        return [
            t(ko, en),
            *[
                num(x, 1)
                for x in (
                    old[key]["blocks"]["mae"],
                    pause[key]["blocks"]["mae"],
                    pause[key]["elapsed"]["mae"],
                )
            ],
        ]

    lagA = num(old["lagged"]["mae"], 1)
    lagB = num(pause["lagged"]["mae"], 1)
    massfit = mass["models"]["personal"]
    third = page(
        3,
        t("전신의 수분 손실", "Whole-body loss"),
        h("체중계로 물었을 때", "The same question on a scale")
        + p(
            f"전신 질량 감소량만으로 같은 실험을 했다. 첫 시험 저강도에서 잰 질량 감소량으로 다음 시험 고강도를 보정하자 평균 절대오차가 {body0}에서 {body1} g으로 커졌다. 9명 중 {massfit['better']}명만 개선됐다. 오차 차이의 95% 구간은 {interval(mass, 1)} g이었다.",
            f"We repeated the transfer test using whole-body mass loss throughout. Calibration with the low-stage mass measurement raised MAE from {body0} to {body1} g per high stage. Only {massfit['better']} of nine improved. The 95% interval for the difference was {interval(mass, 1)} g.",
            "lead",
        )
        + p(
            "개인별로 같은 강도의 첫 시험 질량 감소량을 다시 쓰면 오차가 47.2 g이었다. 체중계 눈금은 50 g이고 옷에 남은 땀, 호흡과 대사도 영향을 준다. 국소 패치와 전신 결과를 서로 다른 단위로 비교해 개인화 효과가 통계적으로 다르다고 결론 내릴 수 없다.",
            "Reusing each person's first-trial mass losses at the same intensities gave 47.2 g MAE. Scale resolution was 50 g. Clothing, respiration and metabolism affect mass. Comparing errors in different units cannot establish a statistical difference in calibration benefit.",
        )
        + h("10분 휴식을 두 번 복원하면", "Restoring two ten-minute breaks")
        + p(
            "이전 계산은 네 구간을 이어 붙였다. 원 논문대로 두 번의 휴식을 넣고 직전 환경을 유지했다. 두 방식에서 구간 사이에 물 200 mL씩을 반영했다. 보고된 네 구간의 합은 평균 1,447 g이었다.",
            "Our earlier replay joined the four blocks. We restored both breaks under the preceding room conditions. Both versions included 200 mL drinks between blocks. The four recorded losses summed to 1,447 g on average.",
        )
        + table(
            [
                t("모형", "Model"),
                t("연속", "Joined"),
                t("구간만", "Blocks"),
                t("휴식 포함", "Elapsed"),
            ],
            [
                clock("activity", "활동량", "Activity"),
                clock("lagged", "발한 지연", "With lag"),
                clock("male_liquid", "발한 요구량", "Sweat demand"),
                clock("male_sweat", "유효 발한", "Effective sweat"),
                clock("male_reference", "JOS-3 질량 감소", "JOS-3 loss"),
            ],
            t(
                "표 2. 18회 시험의 총량 오차(MAE, g)",
                "Table 2. Total MAE over 18 trials (g)",
            ),
        )
        + p(
            f"발한 지연 모형의 30분 구간 오차는 {lagA}에서 {lagB} g으로 줄었다. 총량에서는 휴식 중 손실까지 더하면 개선 방향이 바뀌었다. 실제 체중 측정 사이에 어느 휴식이 포함됐는지 자료만으로 특정할 수 없다.",
            f"With lag, 30-minute MAE fell from {lagA} to {lagB} g. For totals, including loss during breaks reversed the direction of the change. The workbook does not locate weigh-ins precisely enough to allocate intervening loss.",
        )
        + '<div class="note">'
        + p(
            "모형은 발한에 요구되는 열량을 물의 질량으로 환산한다. 유효 발한은 환경이 증발시킬 수 있는 양에서 제한된다. JOS-3의 질량 감소 출력에는 피부 확산과 호흡으로 빠지는 수분도 들어간다.",
            "Sweat demand expresses heat in grams of water. Effective sweating is capped at evaporative capacity. JOS-3 mass loss also includes diffusion through skin and respiratory vapor.",
        )
        + "</div>",
    )

    patch_error = num(checked["demand"]["mae"], 3)
    skin_error = num(checked["skin"]["mae"], 3)
    deep_error = num(checked["deep"]["mae"], 3)

    def sites(ko, en, key, column):
        return [t(ko, en), *[num(x, 2) for x in checked[key][column]]]

    fourth = page(
        4,
        t("오차와 후속 연구", "Errors and next test"),
        h("어느 지점에서 계산이 빗나갔나", "Where the replay missed")
        + p(
            f"휴식을 넣은 모형에서 등 전체의 발한 요구량은 왼쪽 패치보다 평균 {num(-checked['demand']['bias'], 3)} mg/cm²/min 낮았다(MAE {patch_error}). 운동 마지막 5분에 등에서의 증발 한도는 이 값을 줄이지 않았다. 오른쪽의 9 × 9 cm 요오드 종이는 5초간 닿았다. 양쪽을 합쳐 땀샘 하나의 유량으로 환산할 수 없다.",
            f"With breaks, whole-back demand averaged {num(-checked['demand']['bias'], 3)} mg/cm²/min below the left patch (MAE {patch_error}). Capacity did not limit these final five-minute back estimates. A 9 × 9 cm iodine sheet touched the right side for five seconds. The two sites cannot yield flow per gland.",
        )
        + p(
            f"네 곳의 피부 온도는 휴식보다 올랐지만 모형에서는 내려갔다. 변화량 오차는 {skin_error}°C였다. 골반 심부와 직장 온도의 변화량 오차는 8명에서 {deep_error}°C였다. 평균 구간이 불확실해 마지막 5분 대신 30분을 쓰면 각각 {num(checked['skinAll']['mae'], 3)}°C와 {num(checked['deepAll']['mae'], 3)}°C였다.",
            f"Four-site skin temperature rose from rest while the model cooled (change MAE {skin_error}°C). Pelvic deep versus rectal change gave {deep_error}°C in eight complete pairs. Averaging over 30 rather than five minutes yielded {num(checked['skinAll']['mae'], 3)}°C and {num(checked['deepAll']['mae'], 3)}°C. The measurement window is uncertain.",
        )
        + table(
            [t("온도 변화 (°C)", "Change (°C)"), "200", "250", "300"],
            [
                sites("피부 실측", "Skin observed", "skin", "observed"),
                sites("피부 모형", "Skin model", "skin", "estimated"),
                sites("직장 실측", "Rectal probe", "deep", "observed"),
                sites("골반 심부 모형", "Pelvic model", "deep", "estimated"),
            ],
            t(
                "표 3. 각 운동 단계와 휴식 시점의 온도 차이",
                "Table 3. Mean change from rest at each stage",
            ),
        )
        + p(
            "기록된 키, 체중, 출력, 기온과 습도를 사용했다. 29세, 남성 기초대사식, 체지방 15%, 의복 0.1 clo, 전신 풍속 1 m/s를 가정했다. 실제 바람은 몸통을 향했다. 출력 기반 열 생산량은 앞선 분석에서 평균 73 W 낮았다.",
            "Inputs were recorded height, mass, work rate, air temperature and humidity. Assumptions included age 29, male basal equation, 15% fat, 0.1 clo and 1 m/s everywhere. Airflow targeted the torso. Our earlier power-based heat estimate averaged 73 W low.",
        )
        + h("새 집단에서 무엇을 확인할까", "What to test next")
        + p(
            "기존 요약과 결측을 확인한 뒤 계산 전에 계획을 저장한 탐색 분석이다. 완주자 선택, 겹치는 학습 집단과 작은 표본의 영향을 받는다. 새 실험에서는 운동 순서를 바꾸고, 체중 측정 시각과 양쪽 패치를 함께 기록해 보정식을 고정한 채 검증해야 한다. 개인의 탈수나 운동 안전성 판단에는 쓸 수 없다.",
            "This exploratory plan followed inspection of summaries and missingness. Selection on completion, overlapping folds and few participants limit inference. Test a frozen rule with a new cohort, randomized workloads, timed weigh-ins and bilateral patches. These results cannot determine hydration or safe exercise.",
        )
        + '<div class="sources"><p>'
        + link(
            "https://doi.org/10.1371/journal.pone.0278652",
            "Peel 등 (2022)",
            "Peel et al. (2022)",
        )
        + " · "
        + link("https://doi.org/" + study["source"], "S1 자료", "S1 Data")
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
            "https://pypi.org/project/pythermalcomfort/4.9.1/",
            "pythermalcomfort 4.9.1",
            "pythermalcomfort 4.9.1",
        )
        + "</p><p>"
        + resource("554fab9", "SCAPULA_PROTOCOL.md", "분석 계획", "Plan before scoring")
        + " · "
        + resource("d562935", "scapula.json", "검증 결과", "Scored results")
        + " · "
        + resource("main", "SCAPULA.md", "재현 절차", "Replication")
        + " · "
        + resource("main", "scapula.py", "분석 코드", "Code")
        + "</p></div>",
    )
    return f'<article lang="{lang}">' + first + second + third + fourth + "</article>"


def render():
    data = load()
    start = head("5분 패치로 다음 운동의 발한량 예측 · Sweat across trials")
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
        "</style>",
        """
.trials{display:flex;justify-content:center;gap:1.3em;font-size:.83rem}
.trials span::before{content:"";display:inline-block;width:10px;height:10px;margin-right:5px;background:#006960}
.trials span+span:before{background:#af4819}
.trials span+span+span:before{background:#66788d}
.study-bars{max-width:530px;margin:auto}
@media screen and (max-width:450px){.study-bars text{font-size:16px}}
@media print{.study-bars{max-width:480px}figure{margin:.6rem 0}}
</style>""",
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
