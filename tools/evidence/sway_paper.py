"""Bilingual, printable draft on forecasting head motion from standing markers.

Keep the shell and CSS in docs/research/standing.html. Regenerate the contents
of both articles with --write after reviewing estimates in the pinned reports.
"""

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
PAPER = ROOT.parents[1] / "docs/research/standing.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
DIGESTS = {
    "fit": "969e83f48e08317e8697b43783dd745914600293042171dff9914229174b1089",
    "results": "0e91fe4eb3c96be40004e146c2529d0b099c03a76a48342bc3158ffcfeb1df2f",
    "transfer": "db34d64e31d8aff19c2951346200a7dfa242f3e7c6beede68ccc1e9db19d6db9",
    "external": "97cc3ee399061b7b8fc3dc1b9c3417d19b596fd6e2f27cc191f1e975b493648e",
    "prefix": "1b2d26d96fd5bd884fba0bbf95bcec38bcf61441f04ab7724b005b4bfa28cf2b",
}
ANGLES = {
    "-2": "−1.15°",
    "0": "0.00°",
    "2": "1.15°",
    "4": "2.29°",
    "6": "3.44°",
    "10": "5.73°",
}


def load(root: Path = ROOT) -> dict:
    data = {}
    for name, digest in DIGESTS.items():
        raw = (root / f"sway_{name}.json").read_bytes()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError(f"Review revised {name} data before publishing")
        data[name] = json.loads(raw)
    for name in ("results", "external"):
        if data[name]["fit_sha256"] != DIGESTS["fit"]:
            raise ValueError("Fit changed between studies")
    return data


def num(x, signed=False):
    return format(x, "+.3f" if signed else ".3f").replace("-", "−")


def effect(row):
    return num(row["mean_mm"], True)


def bounds(row):
    return "[" + ", ".join(num(x, True) for x in row["interval_mm"]) + "]"


def forest(a, lang, t):
    """Switch the last available sample without changing the target or axis."""
    out = ['<figure class="chart">']
    for mode, label in (
        ("recent", t("현재까지 관측", "Current input")),
        ("early", t("100 ms 지연", "100 ms delay")),
    ):
        i = f"{lang}-{mode}"
        check = " checked" if mode == "recent" else ""
        out.append(
            f'<input type="radio" id="{i}" name="{lang}-timing" class="{mode}"{check}><label for="{i}">{label}</label>'
        )
    for mode, delay in (("recent", "delay_0_ms"), ("early", "delay_100_ms")):
        p, e = a["transfer"][delay], a["external"][delay]
        out.append(f'<div class="{mode}-panel">')
        out.append(
            f'<div class="stripe ticks"><span>{t("실험과 조건", "Study and task")}</span><i><span>−1</span><span>0</span><span>+1</span></i><b>{t("차이와 95% 구간 (mm)", "Difference and 95% CI (mm)")}</b></div>'
        )
        for page, label, row in [
            ("pds", t("PDS · 눈 뜸, 단단한 바닥", "PDS · Open, rigid"), p["OR"]),
            (
                "pds",
                t("PDS · 추가 세 조건", "PDS · Three further tasks"),
                p["transfer"],
            ),
            ("delft", t("델프트 · 눈 뜸", "Delft · Open"), e["V"]),
            ("delft", t("델프트 · 눈 감음", "Delft · Closed"), e["NV"]),
        ]:
            stat = row["joint_minus_dense_head"]
            lo, hi = stat["interval_mm"]
            mid = stat["mean_mm"]
            if not -1 <= lo <= mid <= hi <= 1:
                raise ValueError("Revise figure axis")
            style = f"--lo:{50 + 50 * lo:.4f}%;--width:{50 * (hi - lo):.4f}%;--dot:{50 + 50 * mid:.4f}%"
            color = "good" if mid < 0 else "bad"
            out.append(
                f'<div class="stripe {color}"><a href="#{lang}-{page}">{escape(label)}</a><i class="rule" aria-hidden="true" style="{style}"></i><b><strong>{effect(stat)}</strong> <span>{bounds(stat)}</span></b></div>'
            )
        out.append("</div>")
    out.append(
        "<figcaption>"
        + t(
            "그림 1. 세 부위 모델에서 머리 두 축의 32개 시차를 쓰는 모델의 오차를 뺐다. 왼쪽일수록 세 부위 모델이 유리하다. 점은 참가자별 차이의 평균이고 선은 참가자를 다시 뽑아 구한 95% 구간이다.",
            "Figure 1. Three points minus a two-axis head model with 32 lags. Left favours three points. Dots show the mean paired difference. Lines show 95% intervals from resampling participants.",
        )
        + "</figcaption></figure>"
    )
    return "\n".join(out)


def article(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    parts = [f'<article lang="{lang}">']
    pages = ("question", "method", "pds", "delft", "calibration", "targets", "sources")

    def page(key, content):
        i = pages.index(key) + 1
        parts.append(f"""<section id="{lang}-{key}">
<header><b>Human Worldmodel</b><span>{t("연구 초안", "Research draft")} · {i:02d} / {len(pages):02d}</span></header>
{content.strip()}
<footer><a href="#{lang}-question">{t("서 있는 동안의 머리 움직임", "Head motion during quiet standing")}</a><a href="#{lang}-{pages[i % len(pages)]}">{t("다음 쪽", "Next") if i < len(pages) else t("처음으로", "Top")} ↗</a></footer>
</section>""")

    scores = data["results"]
    pds = data["transfer"]
    external = data["external"]
    prefix = data["prefix"]
    initial = scores["by_horizon_steps"]["5"]["head"]
    alt = pds["delay_0_ms"]["transfer"]["joint_minus_dense_head"]
    v, nv = [external["delay_0_ms"][key] for key in ("V", "NV")]
    dv, dn = [item["joint_minus_dense_head"] for item in (v, nv)]
    primary = prefix["primary"]
    diff = primary["prefix_minus"]["half"]
    menu = "\n".join(
        f'<a href="#{lang}-{k}">{name}</a>'
        for k, name in zip(
            pages[1:],
            t(
                [
                    "측정법",
                    "첫 실험실",
                    "다른 실험실",
                    "개인 보정",
                    "기울기별 결과",
                    "근거",
                ],
                ["Methods", "PDS", "Delft", "Calibration", "Lean targets", "Sources"],
            ),
            strict=True,
        )
    )
    page(
        "question",
        f"""
<p class="eyebrow">{t("동작 예측 · 두 실험실의 공개 자료", "Motion forecasting · Two public datasets")}</p>
<h1>{t("몸통 움직임을 보면 머리 위치를 더 잘 예측할 수 있을까?", "Does trunk motion help predict head position?")}</h1>
<p class="lead">{t("가만히 서 있을 때도 머리는 움직인다. 0.25초 뒤 머리 위치를 예측할 때 골반과 어깨의 움직임까지 관측하면 얼마나 유리할까?", "Even a stationary person sways. How much can the pelvis and shoulders tell us about where the head will be a quarter of a second later?")}</p>
<p>{t("한 실험실의 성인 39명으로 선형 예측 모델을 학습했다. 그곳의 다른 10명에서는 네 가지 조건 모두에서 세 부위를 함께 보면 평균 오차가 작아졌다. 학습한 계수를 고정하고 다른 실험실의 13명에게 적용하자 눈을 뜬 조건에서 차이의 방향이 바뀌었다.", "We fitted linear predictors on 39 adults. In ten other people from the same laboratory, three body points gave smaller mean errors in all four conditions. With coefficients frozen, the mean difference changed sign in the eyes-open task for 13 people in another laboratory.")}</p>
{forest(data, lang, t)}
<p>{t(f"추가 세 조건에서는 세 부위 모델의 오차가 평균 {num(-alt['mean_mm'])} mm 작았다. 델프트에서 눈을 뜬 조건에서는 {num(dv['mean_mm'])} mm 컸다. 13명 중 7명에게는 도움이 됐지만 나머지 사람의 오차 증가가 더 컸다.", f"Across three further tasks in the original laboratory, the three-point model reduced mean error by {num(-alt['mean_mm'])} mm. In the eyes-open Delft task, mean error rose by {num(dv['mean_mm'])} mm. Improvements for seven of 13 people were outweighed by larger losses in the others.")}</p>
<div class="summary"><p><strong>{t("개인 보정은 도움이 됐을까?", "Does a brief calibration help?")}</strong></p>
<p>{t(f"다른 여섯 과제에서 첫 20초로 두 예측을 섞는 비율을 정했다. 반반씩 섞었을 때와의 평균 오차 차이는 {effect(diff)} mm였다. 95% 구간 {bounds(diff)} mm에는 개선과 악화가 모두 들어간다.", f"In six further tasks we used the first 20 s to weight two forecasts. The mean difference versus equal weights was {effect(diff)} mm. The 95% interval {bounds(diff)} mm allows both benefit and harm.")}</p></div>
<p class="meta">{t("AI 보조 분석 · 미투고 · 동료 심사 전. 공개된 위치 기록에 대한 후향적 분석이다. 사용자의 균형이나 낙상 위험을 판단할 수 없다.", "AI-assisted analysis · No peer review or submission. This retrospective analysis of released coordinates cannot assess a person’s balance or fall risk.")}</p>
<div class="jump">{menu}</div>""",
    )

    page(
        "method",
        f"""
<h2>{t("세 부위에서 수평 좌표 여섯 개를 읽는다", "From ten markers to six coordinates")}</h2>
<p>{t("선 자세에서는 여러 관절의 움직임이 서로 연관되고, 머리와 몸통의 회전 관계는 주파수에 따라 달라진다 [1–3]. 이 관계가 머리의 최근 이력보다 더 많은 예측 정보를 주는지 검토했다. 관절을 움직이는 원인이나 신경계의 제어 방식을 추정하는 문제는 다루지 않았다.", "Standing involves coordination across joints. The coupling of head and trunk rotation varies with frequency [1–3]. We ask whether these relationships add predictive information beyond recent head motion. This analysis cannot identify a neural controller or the direction of a causal effect.")}</p>
<figure><div class="timeline"><span>{t("골반", "Pelvis")}<small>{t("좌우 앞·뒤 위엉덩뼈가시 4점", "Four iliac spines")}</small></span><span>{t("어깨", "Shoulders")}<small>{t("양쪽 어깨 2점", "Two shoulder markers")}</small></span><span>{t("머리", "Head")}<small>{t("좌우 앞·뒤 4점", "Four front and rear markers")}</small></span></div>
<figcaption>{t("그림 2. 부위별 평균점의 앞뒤·좌우 위치를 mm로 표시했다. 각 평균점은 해당 부위에 붙인 표지의 중심이다. 압력중심이나 질량중심은 별도로 측정해야 한다.", "Figure 2. For each centroid we retain anterior and rightward positions in mm. These marker averages should be distinguished from centres of pressure or mass.")}</figcaption></figure>
<h3>{t("언제 예측을 시작하는가", "When the forecast starts")}</h3>
<p>{t("초당 100개 프레임을 앞에서부터 다섯 개씩 겹치지 않게 평균했다. 20 Hz의 표본 하나가 끝나는 시각 t에서 다섯 표본 뒤 머리의 두 좌표를 예측했다. 입력 지연을 확인할 때는 마지막 두 표본을 감추고 350 ms 앞을 예측하도록 다시 학습해 정답 시각을 유지했다.", "We averaged consecutive, non-overlapping groups of five frames at 100 Hz. After the final frame of block t, we predicted the head five blocks ahead at 20 Hz. For a delay check, we withheld the last two blocks and fitted a 350 ms forecast to keep the same target time.")}</p>
<h3>{t("한 실험실에서 한 번 학습한 공분산", "One covariance estimate for both laboratories")}</h3>
<p>{t("학습 기록별로 평균을 빼고 주기적 Hann 창을 곱했다. 창 에너지로 정규화한 교차 스펙트럼에서 직류 성분을 뺀 뒤, 사람 안에서 먼저 평균하고 사람 간에 다시 평균했다. 이를 역변환해 각 시차의 공분산을 얻었다. 평가 때는 해당 시각까지의 변위만 썼다.", "We demeaned each training trial and applied a periodic Hann window. We normalised cross-spectra by window energy, dropped DC and averaged within and then across participants. The inverse transform gave lagged covariances. At evaluation the only features were observed displacements.")}</p>
<p class="eq">u<sub>k</sub> = x<sub>t</sub> − x<sub>t−k</sub> &nbsp; · &nbsp; ŷ<sub>t+5</sub> = y<sub>t</sub> + Bᵀu</p>
<p>{t("x는 입력 좌표, y는 머리 위치다. 세 부위 모델 J는 시차 k = 1, 2, 4, 8, 16, 32에서 36개 변위를 쓴다. 머리 모델 H는 머리의 두 축에 1부터 32까지 모든 시차를 써서 64개다. 입력 공분산의 대각에 각 분산의 0.001배를 더해 미래 변위에 대한 최소제곱 계수 B를 구했다.", "Here x denotes input coordinates and y head position. J uses 36 features at lags 1, 2, 4, 8, 16 and 32 from all three points. H uses 64 features from both head axes at all 32 lags. We solved for the least-squares weights B of future displacement after adding 0.001 times each input variance to the covariance diagonal.")}</p>
<h3>{t("차이와 불확실성", "Differences and uncertainty")}</h3>
<p>{t("같은 사람·조건의 반복과 시각에 걸쳐 수평 거리의 제곱을 평균하고 제곱근을 취했다. 이 RMSE에 사람마다 같은 가중치를 줬다. 95% 구간은 모델 간 짝을 유지하며 참가자를 20,000번 복원 추출한 평균 차이의 2.5·97.5백분위수다. 표본이 작고 학습 자료의 변동은 포함하지 않는다.", "We pooled squared horizontal distances across repetitions and times within person and condition, then took the square root (RMSE). Each person had equal weight. Intervals use the 2.5th and 97.5th percentiles of 20,000 paired resamples of participants. Samples are small and training uncertainty is excluded.")}</p>""",
    )

    def horizon_row(k):
        row = scores["by_horizon_steps"][k]["head"]
        return (
            str(int(k) * 50),
            *(num(row["rms_mm"][m]) for m in ("hold", "velocity", "separate", "joint")),
            effect(row["joint_minus_separate"]),
        )

    labels = t(
        [
            "눈 뜸 · 단단함",
            "눈 감음 · 단단함",
            "눈 뜸 · 폼",
            "눈 감음 · 폼",
            "추가 세 조건",
            "세 조건 · 100 ms 지연",
        ],
        [
            "Open · Rigid",
            "Closed · Rigid",
            "Open · Foam",
            "Closed · Foam",
            "Three further tasks",
            "Three · 100 ms delay",
        ],
    )
    rows = []
    for name, k in zip(
        labels, ("OR", "CR", "OF", "CF", "transfer", "transfer"), strict=True
    ):
        block = pds["delay_100_ms" if len(rows) == 5 else "delay_0_ms"][k]
        values = block["rms_mm"]
        rows.append(
            (
                name,
                *(
                    num(values[m])
                    for m in (
                        "dense_head",
                        "head_shoulders",
                        "head_pelvis",
                        "joint",
                        "dense_joint",
                    )
                ),
                effect(block["joint_minus_dense_head"]),
            )
        )
    early = initial["joint_minus_separate"]
    page(
        "pds",
        f"""
<h2>{t("첫 실험실에서는 바닥이 바뀌어도 오차가 줄었다", "The advantage persisted on foam")}</h2>
<p>{t("PDS v1 [4]의 성인 49명은 맨발로 양 뒤꿈치를 10 cm 벌리고 섰다. 39명이 단단한 바닥에서 눈을 뜨고 선 60초 기록 117개로 학습했다. 식별 번호를 5로 나눈 나머지가 4인 10명은 모든 반복을 평가용으로 남겼다. 필요한 표지가 빠져 제외된 기록은 없었다.", "In PDS v1 [4], 49 adults stood barefoot with heels 10 cm apart. We fitted on 117 eyes-open, rigid-surface trials of 60 s from 39 people. We held out all trials of ten people with identifier remainder 4 modulo 5. No record was excluded for missing markers.")}</p>
<h3>{t("첫 비교 · 같은 조건의 새로운 사람", "First test · New people in the training condition")}</h3>
<p>{t(f"처음에는 각 축의 여섯 시차를 따로 쓰는 모델과 비교했다. 30개 기록에서 기록당 {scores['forecasts_per_trial']:,}번 예측했다. 250 ms에서 평균 차이는 {effect(early)} mm, 95% 구간은 {bounds(early)} mm였다. 10명 모두 오차가 작아졌다.", f"The initial control predicted each axis separately from six lags. We made {scores['forecasts_per_trial']:,} forecasts in each of 30 trials. At 250 ms the mean difference was {effect(early)} mm, with a 95% interval of {bounds(early)} mm. All ten improved.")}</p>
{table(t("표 1. 예측 거리별 머리 RMSE (mm). 차이는 J에서 축별 모델을 뺀 값이다.", "Table 1. Head RMSE (mm) by horizon. Difference is J minus separate axes."), t(["예측 (ms)", "위치 유지", "등속", "축별", "세 부위 J", "차이"], ["Horizon (ms)", "Hold", "Velocity", "Separate", "Joint J", "Difference"]), [horizon_row(k) for k in ("5", "10", "20", "40")])}
<p class="small">{t("등속 예측은 직전 250 ms의 속도를 유지한다. 2초 뒤 머리에서는 차이가 작았고, 어깨에서는 차이의 구간이 0을 포함했다.", "Velocity extrapolates the last 250 ms. By 2 s the head difference was small. For shoulders at 2 s the interval spanned zero.")}</p>
<h3>{t("두 번째 비교 · 더 많은 머리 이력과 새 조건", "Second test · Denser history and new conditions")}</h3>
<p>{t(f"평가에 쓴 10명의 다른 조건 기록 90개를 추가했다. 두 축을 함께 쓰는 H와 비교하기 위해 기록당 {pds['forecasts_per_trial']:,}개 시점으로 맞췄다. 세 조건을 사람별로 평균한 차이는 {effect(alt)} mm, 95% 구간은 {bounds(alt)} mm였다.", f"We added 90 trials from the same ten people. All comparisons with H used {pds['forecasts_per_trial']:,} common origins per trial. Averaging the three new conditions within each person gave a mean difference of {effect(alt)} mm with a 95% interval of {bounds(alt)} mm.")}</p>
{table(t("표 2. 같은 시각의 RMSE (mm). 차이는 J − H다.", "Table 2. RMSE (mm) at matched times. Difference is J − H."), t(["조건", "머리 H", "머리+어깨", "머리+골반", "J", "J 32", "차이"], ["Condition", "H", "Head + shoulders", "Head + pelvis", "J", "J 32", "Diff."]), rows)}
<p class="small">{t("머리와 다른 한 부위를 본 모델은 여섯 시차를, J 32는 세 부위의 32개 시차를 모두 썼다. 추가 세 조건은 첫 행을 제외한다. 어깨를 더했을 때 이미 차이 대부분이 나타났다.", "Two-point models used six lags. J 32 used all 32 lags at three points. The three-task mean excludes the first row. Adding shoulders accounted for much of the gain.")}</p>""",
    )

    late = external["delay_100_ms"]
    vc, nc = [external["coverage"][key] for key in ("V", "NV")]
    models = (
        "hold",
        "velocity",
        "head",
        "dense_head",
        "head_shoulders",
        "head_pelvis",
        "joint",
        "dense_joint",
    )
    names = t(
        [
            "위치 유지",
            "등속",
            "머리 두 축 · 여섯 시차",
            "머리 두 축 · H",
            "머리와 어깨",
            "머리와 골반",
            "세 부위 · J",
            "세 부위 · 32개 시차",
        ],
        [
            "Hold",
            "Velocity",
            "Head axes · six lags",
            "Head axes · H",
            "Head and shoulders",
            "Head and pelvis",
            "Three points · J",
            "Three points · 32 lags",
        ],
    )
    rows = [
        (label, *(num(r["rms_mm"][k]) for r in (v, nv, late["V"], late["NV"])))
        for k, label in zip(models, names, strict=True)
    ]
    loo = dv["leave_one_out_mean_mm"]
    page(
        "delft",
        f"""
<h2>{t("다른 실험실에서는 왜 평균과 인원수가 엇갈렸을까?", "More people improved, yet mean error rose")}</h2>
<p>{t("델프트 공대의 별도 연구 [5]에서 13명이 대사 측정기를 착용하고 5분씩 편한 자세로 섰다. 연구진은 43개 표지를 기록했다. 이 가운데 열 개를 골라 첫 1초의 어깨선과 골반 방향으로 좌표축을 맞췄다. 이 자료로 회귀 계수를 조정하지 않았다.", "In a separate TU Delft study [5], 13 people wore a metabolic analyser and stood in a preferred posture for five minutes per trial. We selected ten of 43 markers, orienting the axes from shoulder and pelvic markers in the first second. Regression weights stayed fixed.")}</p>
<div class="summary"><p><strong>{t("주 분석 · 눈을 뜨고 서기", "Primary test · Eyes open")}</strong></p>
<p>{t(f"J는 {num(v['rms_mm']['joint'])} mm, H는 {num(v['rms_mm']['dense_head'])} mm였다. 평균 차이 {effect(dv)} mm의 95% 구간은 {bounds(dv)} mm였다. 첫 실험실의 평균 개선은 재현되지 않았다.", f"RMSE was {num(v['rms_mm']['joint'])} mm for J and {num(v['rms_mm']['dense_head'])} mm for H. The difference was {effect(dv)} mm, with a 95% interval of {bounds(dv)} mm. The mean benefit did not replicate.")}</p></div>
{table(t("표 3. 델프트의 머리 RMSE (mm). 오른쪽 두 열은 관측이 100 ms 늦은 경우다.", "Table 3. Delft head RMSE (mm). Final two columns have a 100 ms input delay."), t(["모델", "눈 뜸", "눈 감음", "뜸 · 지연", "감음 · 지연"], ["Predictor", "Open", "Closed", "Open · delay", "Closed · delay"]), rows)}
<p class="small">{t(f"눈 뜸 {vc['selected']}개와 눈 감음 {nc['selected']}개 기록에서 각 한 개씩 골반 앞쪽 표지가 둘 다 없어 제외했다. 눈 뜸에서 손상된 관측이 걸친 시점 {vc['discarded']}개를 더 제외했다. 각각 {vc['forecasts']:,}회와 {nc['forecasts']:,}회 예측했다. 두 조건에 13명이 모두 남았다.", f"One of {vc['selected']} open and one of {nc['selected']} closed recordings lacked both anterior pelvic markers. Missing data ruled out {vc['discarded']} more open windows. All 13 people contributed to {vc['forecasts']:,} open and {nc['forecasts']:,} closed forecasts.")}</p>
<h3>{t("몇 명이 좋아졌는지와 얼마나 달라졌는지", "Direction and magnitude answer different questions")}</h3>
<p>{t(f"눈을 뜨면 {dv['people_improved']}명에서 J가 더 정확했다. 차이의 중앙값은 {num(dv['median_mm'], True)} mm였다. 일부의 큰 오차 증가가 평균을 끌어올렸다. 한 명씩 빼도 평균 차이는 {num(loo[0], True)}~{num(loo[1], True)} mm로 양수였다. 양측 부호 검정은 p = 1이었다.", f"With eyes open, J helped {dv['people_improved']} people. The median change was {num(dv['median_mm'], True)} mm. Larger losses outweighed the gains. Omitting each participant in turn left a positive mean from {num(loo[0], True)} to {num(loo[1], True)} mm. The two-sided sign test gave p = 1.")}</p>
<p>{t(f"눈을 감은 보조 분석에서는 {dn['people_improved']}명이 개선됐다. 부호 검정 p = {num(dn['two_sided_sign_p'])}는 변화의 방향만 반영한다. 평균 차이 {effect(dn)} mm의 구간 {bounds(dn)} mm에는 0이 포함된다. 두 연구의 차이를 시각 정보나 장비 하나로 설명할 수 없다.", f"With eyes closed, {dn['people_improved']} improved. The sign test (p = {num(dn['two_sided_sign_p'])}) concerns direction only. The mean difference was {effect(dn)} mm and its interval {bounds(dn)} mm spans zero. We cannot isolate vision or equipment as the source of the discrepancy.")}</p>""",
    )

    weights = prefix["joint_weight"]
    q1, md, q3 = weights["quartiles"]
    coverage = prefix["coverage"]

    def total(k):
        return sum(v[k] for v in coverage.values())

    methods = ("half", "dense_head", "joint", "switch", "others", "personal")
    labels = t(
        [
            "반반 혼합 · 주 비교",
            "머리 H",
            "세 부위 J",
            "20초로 하나 선택",
            "다른 12명의 평소 자세",
            "본인의 평소 자세",
        ],
        [
            "Equal mix · primary",
            "Head H",
            "Three points J",
            "Choose one in 20 s",
            "Other 12 · preferred",
            "Same person · preferred",
        ],
    )
    comparison = []
    for k, label in zip(methods, labels, strict=True):
        z = primary["prefix_minus"][k]
        comparison.append(
            (
                label,
                num(primary["rms_mm"][k]),
                effect(z),
                bounds(z),
                str(z["people_improved"]),
            )
        )
    page(
        "calibration",
        f"""
<h2>{t("처음 20초만 보고 두 예측의 비율을 정한다", "Can the first 20 seconds set the weights?")}</h2>
<p>{t("자유롭게 선 결과가 사람마다 달라 추가 분석을 계획했다. 같은 델프트 참가자들이 화면에 표시된 압력중심을 여섯 목표에 맞추며 약 2분씩 서 있던 기록을 이때 처음 사용했다. 새로운 사람에게도 통하는지는 이 분석으로 확인할 수 없다.", "Variation in the preferred-stance results prompted a follow-up. We opened previously unused trials in which the same Delft participants matched their centre of pressure to six visual targets for about two minutes each. These trials test a new task in familiar participants.")}</p>
<figure><div class="timeline"><span>0–20 s<small>{t("보정 · t = 34…394", "Fit · t = 34…394")}</small></span><span>20–21.7 s<small>{t("새 이력 쌓기", "Fresh history")}</small></span><span>≥ 21.7 s<small>{t("채점 · t ≥ 434", "Score · t ≥ 434")}</small></span></div>
<figcaption>{t("그림 3. t는 0부터 센 예측 기준 표본이다. 보정의 마지막 정답 표본은 399다. 첫 평가 창은 400에서 시작하고 표본 439를 예측한다. 원자료의 사전 처리는 이 경계를 넘을 수 있다.", "Figure 3. Here t is the zero-based origin index. Calibration targets end at block 399. The first evaluation window starts at block 400 and predicts block 439. Upstream preprocessing could cross the boundary.")}</figcaption></figure>
<p>{t("각 기록에서 두 축에 공통으로 쓸 비율 a 하나만 정한 뒤 고정했다. y는 관측 위치, D는 두 예측의 차이 J − H다. 첫 구간의 제곱 오차 합을 최소로 만드는 a를 0과 1 사이로 제한했다.", "One scalar a per recording was shared across axes and fixed after calibration. With observed position y and D = J − H, we minimised the sum of squared errors over the first segment, constraining a to [0, 1].")}</p>
<p class="eq">H + aD &nbsp; · &nbsp; a = clip<sub>[0,1]</sub> (Σ D · (y − H) / Σ D · D)</p>
<h3>{t("어느 방법과 비교해야 할까?", "What is the right comparison?")}</h3>
<p>{t(f"단순 평균만으로 두 방법 각각의 오차보다 작아질 수 있다. 그래서 주 비교는 a = 0.5로 고정했다. 보정 모델의 평균은 {num(primary['rms_mm']['prefix'])} mm였다. 아래는 같은 12명과 같은 평가 구간을 쓴 결과다.", f"A simple average can already outperform its two components. We therefore specified a = 0.5 as the primary control. Calibration averaged {num(primary['rms_mm']['prefix'])} mm. All comparisons below use the same 12 people and scoring windows.")}</p>
{table(t("표 4. 보정 모델에서 각 비교 모델을 뺀 차이 (mm). 개선은 12명 중 인원수다.", "Table 4. Calibrated minus comparator (mm). Wins count people out of 12."), t(["비교 모델", "RMSE", "차이", "95% 구간", "개선"], ["Comparator", "RMSE", "Difference", "95% interval", "Wins"]), comparison)}
<p class="small">{t("하나를 고르는 방법은 첫 20초의 제곱 오차가 작은 쪽을 채택했다. 아래 두 방법은 평소 자세에서 눈을 뜨고 감은 기록을 합쳐 a를 구했다. 각 방법이 필요로 하는 관측 시간과 대상이 다르다.", "Selection uses the lower squared error during calibration. The last two controls pool both preferred-stance conditions to estimate a. They require different amounts and sources of data.")}</p>""",
    )

    records = []
    for key, angle in ANGLES.items():
        row = prefix["by_level"][key]
        vals = row["rms_mm"]
        records.append(
            (
                angle,
                str(row["people"]),
                str(coverage[key]["included"]),
                num(vals["prefix"]),
                num(vals["half"]),
                str(row["prefix_minus"]["half"]["people_improved"]),
                num(row["prefix_minus_half_mm"], True),
            )
        )
    page(
        "targets",
        f"""
<h2>{t("여섯 목표의 결과를 평균하면 무엇이 가려질까?", "What does the average hide?")}</h2>
<p>{t(f"목표별로 한 기록씩 골반 표지가 빠져 총 {total('selected')}개 중 {total('included')}개를 사용했다. 보정 시점 {total('prefix'):,}개, 평가 시점 {total('suffix'):,}개가 남았다. 한 명은 0° 조건이 빠져 주 분석에는 {primary['people']}명의 {weights['trials']}개 기록이 들어갔다. 사람별로 여섯 목표의 RMSE를 같은 비중으로 평균했다.", f"One recording per target lacked pelvic markers. We used {total('included')} of {total('selected')} recordings, with {total('prefix'):,} calibration and {total('suffix'):,} scoring origins. One participant lacked the 0° condition. The primary analysis covered {weights['trials']} trials of {primary['people']} people and gave the six target RMSEs equal weight within each person.")}</p>
<div class="summary"><p><strong>{t("개인 보정의 효과는 불확실했다", "Calibration benefit remains uncertain")}</strong></p><p>{t(f"{diff['people_improved']}명에서 반반 혼합보다 개선됐다. 평균 차이는 {effect(diff)} mm, 중앙값은 {num(diff['median_mm'], True)} mm였다. 95% 구간은 {bounds(diff)} mm이고 양측 부호 검정은 p = {num(diff['two_sided_sign_p'])}였다.", f"{diff['people_improved']} people improved over equal weights. The mean difference was {effect(diff)} mm and the median was {num(diff['median_mm'], True)} mm. The 95% interval was {bounds(diff)} mm. The two-sided sign test gave p = {num(diff['two_sided_sign_p'])}.")}</p></div>
{table(t("표 5. 목표마다 가능한 모든 사람의 결과 (mm). 차이는 보정에서 반반 혼합을 뺐다.", "Table 5. All available people per target (mm). Difference is calibrated minus equal."), t(["목표 기울기", "사람", "기록", "보정", "반반", "개선 인원", "차이"], ["Target lean", "People", "Trials", "Calibrated", "Equal", "Wins", "Diff."]), records)}
<p class="small">{t("각도는 실험에서 요구한 전신 기울기다. 실제 측정된 각도와는 다를 수 있다. 조건별 사람 수가 달라 마지막 열의 단순 평균은 주 분석 결과와 다르다.", "Angles describe the prescribed whole-body lean. Actual lean can differ. The sample changes across rows, so averaging the final column does not recover the primary estimate.")}</p>
<p>{t(f"주 분석에서 J에 둔 비중의 중앙값은 {num(md)}, 사분위 범위는 {num(q1)}~{num(q3)}였다. {weights['one']}개 기록에서는 J에만 비중을 뒀고 H만 선택한 경우는 없었다. 뒤로 기울이는 목표에서는 13명 중 8명의 오차가 줄었지만 평균은 0.088 mm 커졌다.", f"The median weight on J was {num(md)}, with quartiles {num(q1)} and {num(q3)}. In {weights['one']} trials J received all the weight. None used only H. At the backward target, eight of 13 people improved but mean error rose by 0.088 mm.")}</p>
<h3>{t("어떤 결론이 남는가", "What the comparisons support")}</h3>
<p>{t("같은 실험실에서는 몸통 정보가 유용했다. 다른 실험실로 옮기면 같은 계수의 이점이 일정하지 않았다. 첫 20초로 혼합 비율을 정하면 개별 모델보다 오차가 작아졌지만, 단순 평균을 넘는 이점은 불확실했다. 보조 분석에는 다중 비교 보정을 하지 않았다.", "Trunk information helped within the first laboratory. The same coefficients gave inconsistent gains elsewhere. Learning a weight in 20 s reduced error against the individual forecasts, but its advantage over averaging remains uncertain. Secondary analyses have no multiplicity adjustment.")}</p>""",
    )

    def cite(authors, title, year, journal, doi, more=""):
        return f'<li>{authors} ({year}). <a href="https://doi.org/{doi}">{title}</a> <i>{journal}</i>. {more}</li>'

    refs = [
        cite(
            "Hsu et al.",
            "Control and estimation of posture during quiet stance depends on multijoint coordination.",
            2007,
            "J Neurophysiol",
            "10.1152/jn.01142.2006",
        ),
        cite(
            "Honegger, van Spijker &amp; Allum",
            "Coordination of the head with respect to the trunk and pelvis in the roll and pitch planes during quiet stance.",
            2012,
            "Neuroscience",
            "10.1016/j.neuroscience.2012.04.017",
        ),
        cite(
            "Scholz et al.",
            "How visual information links to multijoint coordination during quiet standing.",
            2012,
            "Exp Brain Res",
            "10.1007/s00221-012-3210-9",
        ),
        cite(
            "Dos Santos, Fukuchi, Fukuchi &amp; Duarte",
            "A data set with kinematic and ground reaction forces of human balance.",
            2017,
            "PeerJ",
            "10.7717/peerj.3626",
            '<a href="https://doi.org/10.6084/m9.figshare.4525082.v1">PDS v1</a> · CC0.',
        ),
        cite(
            "Leeuwis, van Aerts, Seth &amp; Forbes",
            "The energetic cost of human standing balance and gait initiation over a range of natural postures.",
            2026,
            "PLoS Comput Biol",
            "10.1371/journal.pcbi.1013522",
            '<a href="https://doi.org/10.34894/rawehm">DataverseNL v1.1</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.',
        ),
    ]
    plan_refs = " · ".join(
        f'<a href="{REPO}/blob/{rev}/tools/evidence/SWAY{name}_PROTOCOL.md">{rev}</a>'
        for rev, name in (
            ("308a1c9", ""),
            ("95a7472", "_TRANSFER"),
            ("77e75a7", "_EXTERNAL"),
            ("9df5463", "_PREFIX"),
        )
    )
    page(
        "sources",
        f"""
<h2>{t("공개 기록에서 실제 동작까지", "From released traces to a moving body")}</h2>
<h3>{t("지연을 더해도 미래 정보가 사라지지 않는다", "Why the delay check cannot rule out leakage")}</h3>
<p>{t("PDS는 공개 전에 10 Hz 4차 버터워스 필터로 위상 지연 없이 처리했다. 시각 t의 값에 이후 프레임이 이미 섞일 수 있다. 델프트 논문은 누락 보간과 근골격 분석의 6 Hz 필터를 설명하지만, 내려받은 좌표마다 어떤 처리를 거쳤는지 확정하기 어렵다. 다음 검증에는 새 실험실의 필터 전 기록과 과거 신호만 쓰는 처리 과정이 필요하다.", "PDS used a fourth-order 10 Hz zero-lag Butterworth filter before release. Future frames may already affect the coordinates at t. The Delft report describes gap filling and 6 Hz filtering in a musculoskeletal workflow. The exact history of each exported coordinate is uncertain. A new laboratory should test unfiltered streams with causal processing and measured latency.")}</p>
<h3>{t("집 화면에서 확인할 수 있는 것", "What the apartment demonstrates")}</h3>
<p>{t("같은 학습 스펙트럼 중 3 Hz까지의 180개 주파수 성분에 새 위상을 부여했다. 눈을 뜨고 단단한 바닥에 선 모의 동작 128분에서 머리 좌우 위치의 표준편차는 3.86 mm였다. 학습 자료의 4.69 mm보다 약 18% 작았다. 합성한 움직임은 이 연구의 시험 자료에 들어가지 않았다.", "We synthesised motion with fresh phases for 180 frequencies up to 3 Hz from the same training spectrum. Across 128 simulated minutes of eyes-open standing on rigid ground, mean lateral head SD was 3.86 mm, about 18% below the 4.69 mm in training. Simulations contributed no observations to the forecast tests.")}</p>
<p class="small"><a href="../#world/home">{t("집에서 Q 누르기", "Press Q in the apartment")}</a> · {t("기본 화면의 네모 표시는 첫 비교의 축별 모델이다. 다른 실험실에서 사용한 모델 H는 두 축을 함께 본다.", "The default square marks the original independent-axis control. The external control H uses both axes together.")}</p>
<h3>{t("문헌과 공개 자료", "References and data")}</h3>
<ol class="sources">{"".join(refs)}</ol>
<p class="small">{t("두 연구의 표지를 선별·변환해 새 예측 과제에 사용했다. 원저자들은 이 예측을 평가하지 않았다. 이 초안과 함께 개인별 기록을 재배포하지 않는다.", "We selected and transformed markers from both studies for a new task. The source authors did not evaluate these predictors. No individual records accompany the draft.")}</p>
<h3>{t("분석 순서와 재현", "Audit trail")}</h3>
<p class="small">{t("각 단계의 점수를 보기 전에 해당 계획을 저장했다. 뒤의 질문은 앞의 결과를 본 뒤 정했다. 외부 사전등록은 하지 않았다.", "Each versioned plan preceded its own scores. Earlier results informed later questions. There was no external registration.")} {plan_refs}.</p>
<p class="small"><a href="{REPO}/blob/614bb51/tools/evidence/SWAY.md">{t("코드와 재현 절차 · 614bb51", "Analysis and reproduction · 614bb51")}</a> · {t("파이썬", "Python")} 3.12 · NumPy 2.5.5 · {t("난수 시드", "Seed")} 3626</p>""",
    )
    parts.append("</article>")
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
        raise SystemExit("Regenerate the standing draft with --write")
