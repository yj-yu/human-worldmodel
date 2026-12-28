"""Typeset the paired CADENCE pulse experiment from its frozen aggregates."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

if __package__:
    from .pace_pair_assets import EXPECTED, RESULT
    from .study_layout import head, num, table
else:
    from pace_pair_assets import EXPECTED, RESULT
    from study_layout import head, num, table


PAPER = Path(__file__).resolve().parents[2] / "docs/research/pace.html"
PLAN = "f1533977c6139483d66ede5e57238bd7560e9c9c"
REVISION = "ef3cf17c7ca602c0c98fdeb3b89da1b3fbe504b6"
BASE = "https://github.com/yj-yu/human-worldmodel/blob/"
PAIRS = ("primary", "secondary")
BANDS = ("middle", "older")
METHODS = ("zero", "constant", "default", "adjusted", "level", "base", "augmented")


def load():
    raw = RESULT.read_bytes()
    if hashlib.sha256(raw).hexdigest() != EXPECTED:
        raise ValueError("Review the new analysis before rebuilding the paper")
    return json.loads(raw)


def delta(v, digits=2):
    return ("+" if v > 0 else "") + num(v, digits)


def interval(r, digits=2):
    lo, hi = r["bounds"]
    return delta(r["change"], digits) + " [" + delta(lo, digits) + ", " + delta(hi, digits) + "]"


def contrast(k):
    return "2 → " + ("3" if k == "primary" else "3.5")


def methods(t):
    return dict(
        zip(
            METHODS,
            (
                t("변화 없음", "No change"),
                t("학습 평균", "Training mean"),
                t("기본 모형", "Default"),
                t("평균 오차 보정", "Mean correction"),
                t("평지 산소식", "Level cost"),
                t("기본 회귀", "Base ridge"),
                t("심박 추가 회귀", "Added pulse"),
            ),
            strict=True,
        )
    )


def chart(t, data):
    """Intervals compare the same people. Negative values favor more inputs."""
    names = methods(t)
    label = t(
        "심박 추가 회귀와 세 비교 방법 사이의 평균 절대 오차 차이",
        "MAE of the added-pulse model minus each of three controls",
    )

    def x(value):
        return 331 + 72 * value

    rows = []
    for v in range(-3, 3):
        css = "origin" if v == 0 else "grid"
        rows.append(
            f'<path d="M{x(v)} 8V169" class="{css}"/><text x="{x(v)}" y="190" text-anchor="middle">{num(v, 0)}</text>'
        )
    for i, k in enumerate(("default", "base", "constant")):
        r = data["equal_band_augmented_minus"][k]
        y = 33 + 54 * i
        a, b = map(x, r["bounds"])
        c = x(r["change"])
        css = "slow" if k == "base" else "usual"
        rows.append(
            f'<text x="0" y="{y + 5}">{names[k]}</text>'
            f'<g class="{css}"><path class="ci" d="M{a:.2f} {y}H{b:.2f}"/>'
            f'<path class="end" d="M{a:.2f} {y - 6}v12 M{b:.2f} {y - 6}v12"/>'
            f'<circle cx="{c:.2f}" cy="{y}" r="5.5"/></g>'
            f'<text class="axis" x="563" y="{y + 5}" text-anchor="end">{delta(r["change"])}</text>'
        )
    cap = t(
        "그림 1. 2 → 3 mph. 심박 추가 회귀의 평균 절대 오차에서 각 방법의 오차를 뺐다. 왼쪽일수록 추가 회귀가 낫다. 선은 참여자를 짝지어 재추출한 95% 구간이다. 단위는 bpm이다.",
        "Figure 1. At 2 → 3 mph, subtract each comparator’s mean absolute error from the added-pulse error. Left favours added pulse. Lines give paired 95% bootstrap intervals in bpm.",
    )
    return f'<figure><svg class="forest" role="img" aria-label="{label}" viewBox="0 0 566 198">{"".join(rows)}</svg><figcaption>{cap}</figcaption></figure>'


def explorer(t, lang, results):
    names = methods(t)
    panel = ""
    for k in PAIRS:
        r = results[k]
        measures = [r["transfer"][b]["metrics"] for b in BANDS]
        body = table(
            [t("예측", "Rule"), "41–60", "61–80", t("동일 가중", "Equal")],
            [
                [names[q], *[num(v[q]["mae"]) for v in measures], num(r["equal_band_mae"][q])]
                for q in METHODS
            ],
            contrast(k) + " mph · " + t("평균 절대 오차 (bpm)", "Mean absolute error (bpm)"),
        )
        contrast_rows = []
        for b, age in zip(BANDS, ("41–60", "61–80"), strict=True):
            score = r["transfer"][b]
            contrast_rows.append(
                [
                    age,
                    interval(score["augmented_minus"]["base"], 3),
                    delta(score["intact_minus_shuffled"], 3),
                ]
            )
        body += table(
            [
                t("나이", "Age"),
                t("추가 − 기본 [95%]", "Added − base [95%]"),
                t("짝 − 섞기", "Matched − shuffled"),
            ],
            contrast_rows,
            t("두 가지 오차 차이 (bpm)", "Two error comparisons (bpm)"),
        )
        panel += f'<div class="panel {k}">{body}</div>'
    title = t("속도 선택", "Speed pair")
    return f"""<div class="explore" role="group" aria-label="{title}">
<input type="radio" id="{lang}-first" name="{lang}-speed" checked>
<input type="radio" id="{lang}-second" name="{lang}-speed">
<div class="switch"><b>{title}</b><label for="{lang}-first">2 → 3 mph</label>
<label for="{lang}-second">2 → 3.5 mph</label></div>{panel}</div>"""


def edition(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    def p(ko, en, css=""):
        return f'<p class="{css}">{t(ko, en)}</p>'

    def h(ko, en):
        return "<h2>" + t(ko, en) + "</h2>"

    def page(i, ko, en, *parts):
        note = t("연구 초안 32 · 동료 심사 전", "Draft 32 · Before peer review")
        return f"""<section>
<div class="folio"><span>{note}</span><span>{t(ko, en)}</span></div>
{chr(10).join(parts)}
<footer><span>Human Worldmodel · CADENCE</span><span>{i} / 7</span></footer></section>"""

    def link(href, ko, en):
        return f'<a href="{href}">{t(ko, en)}</a>'

    def file(path, ko, en, revision=REVISION):
        return link(BASE + revision + "/tools/evidence/" + path, ko, en)

    pulse = data["pulse"]
    primary = pulse["primary"]
    test = primary["equal_band_augmented_minus"]
    main = interval(test["base"], 3)
    first = page(
        1,
        "요약",
        "Summary",
        "<h1>"
        + t(
            "느린 걸음의 심박으로 빠른 걸음의 심박 변화를 더 잘 맞힐 수 있을까?",
            "Can two easy walks help predict a pulse change at faster speeds?",
        )
        + "</h1>",
        p(
            "같은 사람이 시속 2마일과 3마일로 걸을 때의 심박수 차이를 예측했다. 시속 1마일과 1.5마일로 걸은 기록을 추가해도 오차가 줄었다는 뚜렷한 근거를 찾지 못했다.",
            "We predicted the difference in one person’s heart rate between 2 and 3 mph. Adding pulse readings from 1 and 1.5 mph did not clearly reduce error.",
            "lead",
        ),
        h("어떤 방법과 비교하는가", "The comparator changes the answer"),
        p(
            "21–40세 74명으로 학습하고 같은 연구의 41–60세 76명과 61–80세 44명에게 적용했다. 두 검증 집단에 같은 비중을 두었다. 나이와 안정 심박만 넣은 회귀의 평균 절대 오차는 4.21 bpm이었다. 두 기록을 추가하면 4.29 bpm이었다.",
            "We trained on 74 adults aged 21–40. We evaluated two other age bands in the same study, ages 41–60 (76 people) and 61–80 (44 people), with equal weights. Mean absolute error was 4.21 bpm for a regression using age and resting pulse. Adding the two readings gave 4.29 bpm.",
        ),
        chart(t, primary),
        p(
            f"주 분석의 오차 차이는 {main} bpm이다. 단순히 학습 집단의 평균 변화량을 적용한 오차는 3.05 bpm으로 일곱 방법 중 가장 작았다.",
            f"The primary difference in error was {main} bpm. Predicting the training group’s mean change gave 3.05 bpm, the lowest error of seven rules.",
            "note",
        ),
        '<div class="actions">'
        + link("../#world/motion/compare/evidence", "두 전신으로 재생 ↗", "Replay the pair in 3D ↗")
        + link("../#world/motion/compare", "내 일정에서 비교 ↗", "Compare my own schedules ↗")
        + "</div>",
    )

    pulse_rows = []
    for k in PAIRS:
        r = pulse[k]
        for band, age in zip(("young", *BANDS), ("21–40", "41–60", "61–80"), strict=True):
            z = r["transfer"].get(band)
            obs = z["observed"] if z else r["train"]
            low, mid, high = obs["p10_p50_p90"]
            prediction = num(z["metrics"]["default"]["mean"]) if z else "—"
            pulse_rows.append(
                [
                    contrast(k),
                    age,
                    obs["n"],
                    num(obs["mean"]),
                    f"{num(low, 1)} / {num(mid, 1)} / {num(high, 1)}",
                    prediction,
                ]
            )
    sample = page(
        2,
        "대상과 측정",
        "Sample",
        h("한 사람 안에서 두 단계를 뺀다", "Compare two stages in the same walker"),
        p(
            "CADENCE-Adults 공개 자료를 다시 분석했다. 평지 트레드밀에서 각 속도로 5분간 걸었다. 가슴띠로 기록한 165–285초의 평균 심박에서 같은 사람의 두 번째 목표 속도와 첫 번째 목표 속도 사이 차이를 구했다.",
            "We reanalysed the public CADENCE-Adults tables. Each level treadmill stage lasted five minutes. We used the chest-strap mean during seconds 165–285 and subtracted the slower target value from the faster one for each person.",
        ),
        p(
            "느린 두 입력과 목표 두 단계를 모두 걸어야 한다. 주 분석은 3.22 → 4.83 km/h, 추가 분석은 3.22 → 5.63 km/h다. 계산은 1 mph = 1.609344 km/h를 썼다.",
            "Each walker needed both easy input stages and both targets. The primary contrast was 3.22 → 4.83 km/h. The secondary contrast was 3.22 → 5.63 km/h. We used 1 mph = 1.609344 km/h in calculations.",
        ),
        table(
            ["mph", t("나이", "Age"), "n", t("평균", "Mean"), "P10 / P50 / P90", t("기본", "Model")],
            pulse_rows,
            t(
                "표 1. 실측 변화량과 기본 모형의 평균 변화량 (bpm)",
                "Table 1. Recorded changes and default model means (bpm)",
            ),
        ),
        p(
            "맨 끝 열은 각 평가 집단의 기본 모의값이다. 21–40세는 학습 집단이다. 백분위수는 선택된 사람들의 관찰 분포를 요약한다. 두 분석은 참여자와 시속 2마일 기록이 겹친다.",
            "The last column is for the two evaluation groups. Ages 21–40 provided training. Percentiles describe selected observations. The two comparisons share participants and the 2 mph endpoint.",
            "sources",
        ),
        h("참여자 코드 확인", "Checking participant codes"),
        p(
            "21–60세 파일에서 156개 코드 중 155개가 범위에 들었다. 61–85세 파일의 550행에는 97개 코드와 동일 속도 중복 5행이 있었다. 나이·키·체중·안정 심박이 일관되고 0.5 mph 간격의 순서가 완전한 코드는 60개였다.",
            "In the 21–60 file, 155 of 156 codes passed range checks. The 550 rows in the 61–85 file contained 97 codes and five repeated speed rows. Only 60 codes had consistent age, height, weight and resting pulse along with the required half-mph sequence.",
        ),
        p(
            "고령 집단에서는 나이와 안정 심박 범위까지 적용하면 55개가 남았다. 분석 연령은 21–80세, 안정 심박은 40–105 bpm이었다. 모호한 코드 전체를 제외하고, 목표값은 대체하지 않았다.",
            "In the older file, 55 remained within profile limits. We required ages 21–80 and resting pulse of 40–105 bpm. We excluded ambiguous codes as a whole and left missing outcomes unfilled.",
        ),
    )

    fits = []
    for k in PAIRS:
        for rule in ("base", "augmented"):
            r = pulse[k]["fits"][rule]
            values = [num(v, 3) for v in r["coefficient"]]
            fits.append(
                [
                    contrast(k),
                    methods(t)[rule],
                    num(r["intercept"], 3),
                    *values,
                    *(["—"] * (4 - len(values))),
                ]
            )
    model = page(
        3,
        "방법",
        "Methods",
        h("목표 측정을 입력에서 분리했다", "Keep both outcome measurements out of the inputs"),
        p(
            "속도 s에서 실측 심박을 h(s), 기본 모의 심박을 p(s)로 쓴다. 사람마다 같은 휴식 상태에서 각 속도를 따로 계산했다. 나이와 앉아서 잰 최소 안정 심박을 사용했다. 체력은 44 mL/kg/min, 체중은 72 kg, 키는 170 cm로 고정했다.",
            "Let h(s) be recorded pulse and p(s) the default simulation at speed s. We started each stage separately from rest with the participant’s age and minimum seated pulse. Fitness was fixed at 44 mL/kg/min, mass at 72 kg and height at 170 cm.",
        ),
        p(
            "전신 비교 화면과 같은 심박 계산으로 165–285초의 1초 간격 값을 사다리꼴 적분해 평균을 냈다. 입력용 오차 e는 두 느린 속도에서만 계산했다.",
            "We averaged seconds 165–285 from the two-body cardiac clock by one-second trapezoids. Only the two easy stages supplied measured residuals e.",
        ),
        '<div class="formula"><b>y = h(3) − h(2) &nbsp; · &nbsp; d = p(3) − p(2)<br>e(s) = h(s) − p(s)<br>M = [ e(1) + e(1.5) ] / 2 &nbsp; · &nbsp; D = e(1.5) − e(1)</b></div>',
        p(
            "목표 y와 모의 차이 d 사이의 오차를 릿지 회귀로 추정했다. 기본 입력은 나이 A와 안정 심박 R이다. 추가 모형은 평균 오차 M과 오차의 변화 D도 사용한다. 3.5 mph에는 별도로 학습했다.",
            "Ridge regression estimated the residual y − d. Both fits used age A and resting pulse R. The larger fit also used mean residual M and residual difference D. We fitted separate rules for the 3.5 mph endpoint.",
        ),
        table(
            ["mph", t("입력", "Rule"), t("절편", "Int."), "A", "R", "M", "D"],
            fits,
            t(
                "표 2. 표준화된 변수의 계수와 절편 (bpm)",
                "Table 2. Intercepts and slopes on standardised inputs (bpm)",
            ),
        ),
        p(
            "각 변수에서 학습 평균을 빼고 학습 집단 표준편차로 나눴다. 학습자 수 n명에 대해 잔차 제곱합과 (n/4) × 기울기 제곱합을 최소화했다. 절편에는 벌점을 매기지 않았다. 예측 오차를 d에 더한 값을 그대로 평가했다.",
            "We subtracted each training mean and divided by the training population standard deviation. For n training people we minimised squared error sum plus n/4 times the sum of squared slopes, leaving the intercept free. We added the estimated residual to d without clipping.",
        ),
        p(
            "추가 비교식은 변화 없음, 젊은 집단의 평균 y, 기본 d, d에 학습 평균 오차를 더한 값, 평지 산소 요구량 식을 바꾼 결과다. 평가 집단에서 계수를 조정하지 않았다.",
            "Five controls predict zero, the young group’s mean y, the default d, d plus its mean training residual, or d after substituting the level walking oxygen equation. We made no adjustments in evaluation groups.",
        ),
        p(
            "학습 결과를 고정했다. 검증 집단별로 사람을 10,000번 복원추출해 백분위 95% 구간을 구했다. 주 분석에서 상한이 0보다 낮아야 개선으로 판정하기로 했다. 각 집단에서 입력 두 열을 묶어 2,000번 섞어 본 평균과의 차이는 짝을 유지한 효과를 살핀 보조 분석이다.",
            "We fixed the trained rules and resampled people within each evaluation band 10,000 times for 95% percentile intervals. The primary gain criterion required the upper bound below zero. As a diagnostic we subtracted the average error after 2,000 joint shuffles of the two extra inputs within each band from the matched error.",
        ),
    )

    secondary = interval(pulse["secondary"]["equal_band_augmented_minus"]["base"], 3)
    tests = page(
        4,
        "예측 오차",
        "Errors",
        h("개인별 변화량에 얼마나 가까웠나", "How close was each predicted change?"),
        p(
            "절대 오차의 집단별 평균을 구하고 두 집단을 같은 비중으로 합쳤다. 작을수록 잘 맞는다. 두 번째 표는 같은 사람에서 뺀 오차 차이다.",
            "Compute each band’s mean absolute error, then weight the bands equally. Lower is better. The second table for each pair compares errors on the same people.",
        ),
        explorer(t, lang, pulse),
        p(
            f"추가 입력의 오차 차이는 주 분석에서 {main}, 추가 분석에서 {secondary} bpm이었다. 두 구간 모두 0을 포함했다.",
            f"Adding the pulse inputs changed error by {main} in the primary test and {secondary} bpm in the secondary test. Both intervals crossed zero.",
            "note",
        ),
    )

    ends = []
    for k in PAIRS:
        for b, age in zip(BANDS, ("41–60", "61–80"), strict=True):
            score = pulse[k]["transfer"][b]
            ends.append(
                [
                    contrast(k),
                    age,
                    *[num(x["mae"]) for x in score["endpoints_default"]],
                    num(score["metrics"]["default"]["mae"]),
                ]
            )

    def values(metric):
        rows = []
        for k in PAIRS:
            for b, age in zip(("young", *BANDS), ("21–40", "41–60", "61–80"), strict=True):
                row = data["gait"][k][b][metric]
                obs, default = row["observed"], row["default"]
                rows.append(
                    [
                        contrast(k),
                        age,
                        obs["n"],
                        num(obs["mean"]),
                        num(default["mean"]),
                        delta(default["bias"]),
                        num(default["mae"]),
                    ]
                )
        return rows

    aux = ["mph", t("나이", "Age"), "n", t("실측", "Data"), t("모의", "Model"), t("편향", "Bias"), "MAE"]
    other = page(
        5,
        "다른 지표",
        "Other signals",
        h("속도별 오차와 변화량 오차는 다르다", "Levels and changes answer different questions"),
        table(
            [
                "mph",
                t("나이", "Age"),
                t("느린 쪽", "Slower"),
                t("빠른 쪽", "Faster"),
                t("변화량", "Change"),
            ],
            ends,
            t("표 3. 기본 심박 모형의 평균 절대 오차 (bpm)", "Table 3. Default heart rate MAE (bpm)"),
        ),
        p(
            "심박과 별도의 보행 자료에서 두 목표 속도를 모두 마친 사람만 골랐다. 느린 입력 단계는 요구하지 않았다. 수작업으로 센 걸음과 간접열량측정으로 얻은 산소 섭취량을 비교했다. 편향은 모의 평균에서 실측 평균을 뺀 값이다.",
            "We used separate gait tables, requiring both target speeds and no easy inputs. Outcomes were manually counted steps and oxygen uptake from indirect calorimetry. Bias is the model mean minus the observed mean.",
        ),
        table(aux, values("cadence"), t("표 4. 분당 걸음 수 변화", "Table 4. Cadence change (steps/min)")),
        table(
            aux,
            values("oxygen"),
            t("표 5. 산소 섭취 변화 (mL/kg/min)", "Table 5. Oxygen uptake change (mL/kg/min)"),
        ),
        p(
            "분당 걸음은 실측 키를 사용했다. 기본 산소식의 모의 평균은 같은 창에서 계산했다. 젊은 집단은 보행식 개발에 쓰였다. 심박과 보행 표를 개인 단위로 합치지 않았다.",
            "Cadence used recorded height. Simulated oxygen used the same averaging window. The young group contributed to gait model development. We did not link individuals across heart and gait tables.",
            "sources",
        ),
    )

    limits = page(
        6,
        "해석",
        "Interpretation",
        h("한 숫자가 두 회귀식보다 정확했다", "A single number beat both regressions"),
        p(
            "주 분석에서 젊은 집단의 평균 증가량은 11.81 bpm이었다. 두 평가 집단의 평균은 각각 11.61과 12.60 bpm이었다. 이처럼 평균이 가까우면 개인별 추정치의 추가 변동이 절대 오차를 오히려 키울 수 있다.",
            "The young group’s primary mean increase was 11.81 bpm. Evaluation means were 11.61 and 12.60 bpm. With group centres this close, extra variation from individual estimates can increase absolute error.",
        ),
        p(
            f"추가 회귀의 평균 절대 오차에서 학습 평균 방식의 오차를 빼면 {interval(test['constant'])} bpm이었다. 같은 모형을 기본 시뮬레이션과 비교하면 {interval(test['default'])} bpm이었다. 비교 대상을 바꾸면 결론의 방향도 바뀐다.",
            f"Subtracting the training mean rule’s error from the added-pulse model’s error gave {interval(test['constant'])} bpm. Against the default simulation the same comparison gave {interval(test['default'])} bpm. The direction depends on the comparator.",
        ),
        h("심박까지 오차가 전달됐을까?", "Could the gap begin upstream?"),
        p(
            "시속 2마일에서 3.5마일로 올렸을 때 61–80세의 평균 심박 변화는 실측 23.02, 기본 모의 8.76 bpm이었다. 같은 나이 구간의 산소 섭취 변화는 실측 6.39, 모의 3.99 mL/kg/min이었다. 두 자료의 표본 수는 36명과 47명으로 다르다.",
            "At 2 → 3.5 mph, the 61–80 group’s mean pulse change was 23.02 bpm, against 8.76 in the model. Mean oxygen change in this age band was 6.39 mL/kg/min, against 3.99 in the model. The samples had 36 and 47 people respectively.",
        ),
        p(
            "산소 요구량의 증가를 작게 계산하면 심박 반응도 작을 수 있다. 그러나 같은 사람 안에서 오차가 이어졌는지 이 표로는 알 수 없다. 체력 고정, 회복 상태와 운동 순서도 영향을 줄 수 있다.",
            "Underestimating oxygen demand could attenuate the pulse response. The separate tables cannot show whether both errors occurred in the same person. Fixed fitness, recovery and exercise order may also matter.",
        ),
        h("다음 검증", "A test that could discriminate"),
        p(
            "다른 기관에서 운동 순서를 무작위로 배정하고, 같은 사람의 휴식 회복을 확인한 후 속도마다 산소 섭취와 심박을 함께 측정한 자료가 필요하다. 기본식과 대체 산소식, 학습 평균을 고정해 두 결과의 오차를 따로 비교할 수 있다.",
            "A useful external study would randomise speed order, verify recovery and record oxygen and pulse together in the same people. Freeze both oxygen equations and the training mean, then evaluate each outcome separately.",
        ),
        p(
            "이 결과로 개인의 심박을 바꾸지 않았다. 증가량의 평균을 개인에게 더하거나, 혈당·질환·경사 보행·달리기·야외 운동으로 결론을 넓힐 수 없다.",
            "The simulations retain the original pulse model. These comparisons do not support applying group offsets to individuals or generalising to glucose, disease, slopes, running or outdoor activity.",
            "note",
        ),
    )

    def cite(code, title):
        return f'<a href="https://doi.org/{code}">{title}</a>'

    refs = (
        '<div class="references">'
        + "".join(
            [
                "<p>McAvoy et al. · "
                + t("심박", "Heart rate")
                + " · "
                + cite("10.1186/s12966-021-01096-w", "21–60 (2021)")
                + " · "
                + cite("10.1186/s12966-022-01295-z", t("정정 (2022)", "Correction (2022)"))
                + " · "
                + cite("10.1186/s12966-023-01543-w", "61–85 (2023)")
                + "</p>",
                "<p>Tudor-Locke et al. · "
                + t("보행", "Gait")
                + " · "
                + cite("10.1186/s12966-019-0769-6", "21–40 (2019)")
                + " · "
                + cite("10.1186/s12966-020-01045-z", "41–60 (2020)")
                + " · "
                + cite("10.1186/s12966-021-01199-4", "61–85 (2021)")
                + "</p>",
            ]
        )
        + "</div>"
    )
    links = [
        file("PACE_PAIR_PROTOCOL.md", "분석 계획", "Analysis plan", PLAN),
        file("PACE_PAIR.md", "계산과 해석", "Analysis notes"),
        file("pace_pair_results.json", "집계 결과와 계수", "Results and coefficients"),
        file("pace_pair.py", "학습과 재표집", "Training and resampling"),
        file("pace_pair.cjs", "두 보행 계산", "Walking simulation"),
        file("WALKING.md", "자료 출처와 재현", "Source files and setup"),
    ]
    audit = page(
        7,
        "범위와 재현",
        "Scope",
        h("평가를 시작한 시점", "What was known before analysis"),
        p(
            "같은 연구의 공개 파일로 앞서 절대 심박과 보행식을 살폈다. 연령별 오차와 고령층 코드 문제도 알고 있었다. 이번에는 두 속도의 차이를 계산하기 전에 계획을 저장소에 남겼다. 외부 사전 등록이나 새 기관의 검증은 없었다.",
            "We previously examined absolute pulse and gait equations on these releases. We knew about age-specific errors and coding issues. The repository plan preceded scoring this paired question. It was neither externally registered nor evaluated at a new site.",
        ),
        p(
            "참여자는 속도를 올리며 걸었고 중간에 2분간 서서 쉬었다. 모의 보행은 매번 휴식에서 출발한다. 두 분석 모두 빠른 단계까지 마친 참여자에게 한정된다. 오차 구간은 다른 훈련 표본으로 다시 맞추거나 새 기관에서 평가할 때의 불확실성을 담지 않는다.",
            "People walked in ascending order with two-minute standing breaks. Each simulation began from rest. Both analyses select those who reached the faster stage. Intervals exclude uncertainty from refitting on a new training sample or changing sites.",
        ),
        h("공개 자료와 정정문", "Public releases and correction"),
        refs,
        p(
            "International Journal of Behavioral Nutrition and Physical Activity에 실린 CADENCE-Adults 보충 표를 변환해 집계했다. 2022년 정정문은 초록의 강도 분류 경계값에 관한 것이다. 여기서는 수치형 관찰값을 썼다.",
            "We transformed and summarised CADENCE-Adults supplements from the International Journal of Behavioral Nutrition and Physical Activity. The 2022 correction addressed intensity thresholds in the abstract. We used continuous observations.",
        ),
        h("같은 결과를 얻으려면", "Reproducing the analysis"),
        '<div class="actions">' + "".join(links) + "</div>",
        p(
            "자료 파일 다섯 개를 저장소 밖에 두고 파일 지문을 확인한다. 아래 명령은 학습부터 집계까지 다시 실행한다. 별도 계산에서도 네 검증 조합의 계수와 일곱 방법의 평균·편향·평균 절대 오차가 반올림 전 10⁻⁸ 이내로 일치했다.",
            "Keep the five source files outside the repository and check their digests. This command reruns fitting and scoring. A separate calculation reproduced coefficients and all seven means, biases and MAEs across four evaluations to within 10⁻⁸ before rounding.",
        ),
        '<p class="code"><code>python tools/evidence/pace_pair.py /path/to/files --check</code></p>',
        p(
            "연구 초안 · 미투고 · 동료 심사 전. 3D의 두 몸은 가상 프로필로 계산한다. 연구 참여자의 몸을 재현하지 않는다.",
            "Unsubmitted draft · Before peer review. The two bodies use a simulated profile. No participant is depicted.",
            "sources",
        ),
    )
    return (
        f'<article lang="{lang}">'
        + chr(10).join([first, sample, model, tests, other, limits, audit])
        + "</article>"
    )


CSS = """
.explore{margin-top:.9rem}
.explore input{position:absolute;opacity:0;width:1px;height:1px}
.panel{display:none}
.explore input:nth-of-type(1):checked~.primary,.explore input:nth-of-type(2):checked~.secondary{display:block}
.switch{display:flex;gap:.5rem;align-items:center;color:var(--green);font-size:.91rem}
.switch label{cursor:pointer;border:1px solid var(--green);padding:5px 12px;border-radius:6px}
.switch b{margin-right:auto}
.explore input:nth-of-type(1):checked~.switch label:first-of-type,
.explore input:nth-of-type(2):checked~.switch label:last-child{background:var(--green);color:white}
.explore input:nth-of-type(1):focus-visible~.switch label:first-of-type,
.explore input:nth-of-type(2):focus-visible~.switch label:last-child{outline:3px solid var(--rust);outline-offset:2px}
.explore table:first-child tbody tr:nth-child(2) *{color:var(--green);font-weight:700}
section:nth-child(2) tbody tr:nth-child(2) *{font-weight:400;color:var(--ink)}
section:nth-child(2) tbody tr:nth-child(3)>*,section:nth-child(5) table:not(:first-of-type) tr:nth-child(3)>*{border-bottom:2px solid var(--green)}
section:nth-child(5) table{font-size:.86rem}
.references,.code{font-size:.88rem;overflow-wrap:anywhere}
.code{background:var(--wash);padding:.6rem}
.references{display:grid;gap:.45em;margin:.65rem 0}
.references p{margin:0}
section:last-child .actions{gap:.45rem 1rem}
@media screen and (max-width:625px){
 .switch{font-size:.76rem;gap:.35rem}
 .switch label{padding:6px 5px}
 section:nth-child(5) table{font-size:clamp(11px,3vw,14px)}
 .panel table+table td{white-space:normal}
 .folio{letter-spacing:0;font-size:.68rem}
 .forest text{font-size:16px}
}
@media print {
 .switch,.explore input{display:none}
 .explore .panel{display:block}
 table,section:nth-child(5) table{font-size:.875rem;margin:.78rem 0 .4rem}
 .panel table{margin:.67rem 0 .35rem}
 td,th{padding:.23rem .38rem}
 .panel td,.panel th{padding:.1rem .36rem}
 section:nth-child(1) .forest{max-width:620px}
 section:is(:first-child,:nth-child(2),:nth-child(6),:last-child){font-size:1.0625rem;line-height:1.52}
 section:nth-child(2) td,section:nth-child(2) th{padding-block:.36rem}
 section:nth-child(6)>h2{margin-top:1.6rem}
 section:nth-child(6)>p{margin-top:.9rem}
 .panel caption{margin-bottom:.32rem}
}
"""


def render():
    data = load()
    start = head("두 보행 속도와 심박 변화 · Pulse changes across walking speeds")
    start = start.replace("10.8pt", "12pt").replace("11.4pt", "12.8pt")
    return (
        start.replace("</style>", CSS + "</style>")
        + edition(data, "ko")
        + "\n"
        + edition(data, "en")
        + "\n</body></html>\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    choices = cli.add_mutually_exclusive_group(required=True)
    choices.add_argument("--write", action="store_true")
    choices.add_argument("--check", action="store_true")
    args = cli.parse_args()
    html = render()
    if args.write:
        PAPER.write_text(html, encoding="utf-8")
    elif html != PAPER.read_text(encoding="utf-8"):
        raise SystemExit("Update " + PAPER.name)
