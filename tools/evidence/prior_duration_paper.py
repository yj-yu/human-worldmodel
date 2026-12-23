"""Render a bilingual five-page research draft from the frozen study artefacts."""

from __future__ import annotations

import argparse
import hashlib
import json
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PAPER = ROOT.parents[1] / "docs/research/duration.html"
REPORT = ROOT / "prior_duration_results.json"
FIT = ROOT / "prior_duration_fit.json"
SHA = "b10725ffeaac78a351c82ecfb698ec134291154fce1ddabf55dc34676dea4311"
REPO = "https://github.com/yj-yu/human-worldmodel/blob"
BLS = "https://www.bls.gov/tus"
MODELS = ("history", "calibration", "duration")


def load() -> tuple[dict, dict]:
    if hashlib.sha256(REPORT.read_bytes()).hexdigest() != SHA:
        raise ValueError("Unreviewed duration results")
    d = json.loads(REPORT.read_text())
    if hashlib.sha256(FIT.read_bytes()).hexdigest() != d["fit_sha256"]:
        raise ValueError("Unexpected fit")
    m = d["transfer"]
    delta = difference(m["primary"])
    if abs(m["duration_minus_calibration"] - delta) > 1e-12:
        raise ValueError("Primary comparison")
    for section in ("previous", "length"):
        if sum(r["changes"] for r in m[section].values()) != m["primary"]["changes"]:
            raise ValueError("Incomplete subgroup table")
    return d, json.loads(FIT.read_text())


def difference(row: dict) -> float:
    return row["duration"]["binary"] - row["calibration"]["binary"]


def number(v: float, sign: bool = True) -> str:
    return (f"{v:+.6f}" if sign else f"{v:.6f}").replace("-", "−")


def table(
    caption: str, headings: list[str], rows: list[tuple], scale: float = 0
) -> str:
    """Keep exact numeric differences alongside signed bars at one scale per table."""
    tag = ' class="effect"' if scale else ""
    out = [f"<table{tag}><caption>{escape(caption)}</caption><thead><tr>"]
    out.extend(f'<th scope="col">{escape(h)}</th>' for h in headings)
    out.append("</tr></thead><tbody>")
    for label, *values in rows:
        out.append(f'<tr><th scope="row">{escape(label)}</th>')
        for key, value in zip(headings[1:], values, strict=True):
            attrs = ""
            if scale and key == headings[-1]:
                if abs(value) > scale:
                    raise ValueError("Difference exceeds axis")
                size = 50 * abs(value) / scale
                left = 50 - size if value < 0 else 50
                color = "good" if value < 0 else "bad"
                attrs = (
                    f' class="{color}" style="--size:{size:.3f}%;--left:{left:.3f}%"'
                )
                value = number(value)
            out.append(f'<td data-key="{escape(key)}"{attrs}>{escape(value)}</td>')
        out.append("</tr>")
    out.append("</tbody></table>")
    return "\n".join(out)


def article(d: dict, fit: dict, lang: str) -> str:
    def t(ko: str, en: str) -> str:
        return ko if lang == "ko" else en

    m = d["transfer"]
    x = m["primary"]
    n = m["diaries"]
    trained = sum(r["diaries"] for r in fit["train"])
    training_rows = sum(r["eligible_changes"] for r in fit["train"])
    delta = difference(x)
    ci = "[" + ", ".join(number(v, False) for v in m["interval"]) + "]"
    perm = d["permuted"]
    pages = []
    label = t("연구 초안", "Research draft")

    def page(name: str, content: str) -> None:
        i = len(pages) + 1
        pages.append(f"""<section id="{lang}-{name}">
<header><b>Human Worldmodel</b><span>{label}  ·  {i:02d} / 05</span></header>
{content}
<footer><a href="#{lang}-question">{t("직전 활동의 길이와 복귀 예측", "Prior duration and return forecasts")}</a><span>2026.12.23</span></footer>
</section>""")

    page(
        "question",
        f"""
<div class="eyebrow">{t("생활시간조사  ·  후속 분석 03", "Time use  ·  Study 03")}</div>
<h1>{t("오래 하던 일일수록 다시 돌아올까?", "Does time spent on the previous activity help predict a return?")}</h1>
<p class="lead">{t("일하다 물을 마시러 일어난 사람이 15분 뒤 다시 일하고 있을까? 이미 하던 일이 무엇인지 알 때, 그 일을 몇 분이나 했는지도 도움이 되는지 미국 성인 일지에서 살펴봤다.", "Someone leaves their desk for a drink. Will they be working again in 15 minutes? We tested whether time spent on an activity predicts a return when the previous category is already known.")}</p>
<figure>
<div class="timeline">
<span>{t("일·공부", "Work")}<small>{t("직전 45분", "Previous · 45 min")}</small></span>
<span>{t("물 마시기", "Drink")}<small>{t("현재 1분째", "Now · 1 min")}</small></span>
<span>{t("다시 일할까?", "Back at work?")}<small>{t("15분 뒤", "15 min later")}</small></span>
</div>
<figcaption>{t("예시로 만든 시간 순서다. 15분 뒤 활동이 현재와 다른 경우만 골라 직전 분류로 돌아올 확률을 예측했다. 같은 일을 재개했는지는 일지로 알 수 없다.", "An illustrative sequence. We forecast a category match conditional on a different activity at the horizon. A match does not identify resumption of the same task.")}</figcaption>
</figure>
<h3>{t("검증한 질문", "Test")}</h3>
<p>{t(f"2022~24년 일지 {trained:,}건에서 모형을 학습했다. 2016~17년 일지 {n:,}건은 두 모형과 평가 코드를 확정할 때까지 보류했다. 직전 활동의 시작과 끝을 모두 확인할 수 있었고 15분 뒤 활동이 바뀐 {x['changes']:,}개 시점이 주 분석에 들어갔다.", f"We trained on {trained:,} adult diaries from 2022–24. We held out {n:,} diaries from 2016–17 until both fits and the evaluation were frozen. The main analysis used {x['changes']:,} changes with both boundaries of the previous spell observed.")}</p>
<div class="summary">
<p>{t("직전 활동 길이 추가에 따른 평균 로그손실 차이", "Change in mean log loss from adding previous duration")}</p>
<strong>{number(delta)}</strong>
<p>{t("95% 구간", "95% interval")} {ci}</p>
</div>
<p>{t("평균 손실이 조금 줄었다. 직전 활동이 1~4분이었을 때는 손실이 커졌다. 활동을 그대로 유지하는 경우까지 합친 전체 정답률은 거의 같았다.", "Mean loss decreased slightly. Performance deteriorated for spells of one to four minutes. Overall accuracy including unchanged activities was almost identical.")}</p>
<p class="meta">{t("AI 보조 연구 초안 · 미투고 · 동료 심사 전 · 개인 행동이나 건강 상태를 검증한 결과가 아니다.", "AI assisted · No peer review or submission · Individual behaviour and health outcomes have not been validated.")}</p>""",
    )

    page(
        "methods",
        f"""
<div class="eyebrow">{t("자료와 방법", "Data and methods")}</div>
<h2>{t("현재 시점까지 관찰한 두 번의 변화", "Two boundaries visible at forecast time")}</h2>
<p>{t("미국 노동통계국 생활시간조사에서 18세 이상 응답자의 하루를 분 단위로 복원했다. 오전 4시부터 다음 날 오전 3시 30분까지 15분 간격으로 95개 시점을 잡았다. 연도별 최종 가중치의 평균을 1로 맞춘 후 시점을 골랐다.", "We reconstructed minute-level primary activities of adults aged 18 or older from the US Bureau of Labor Statistics American Time Use Survey. We sampled 95 origins per diary from 04:00 to 03:30 at 15-minute intervals. Final weights were scaled to mean one per year before filtering.")}</p>
<p>{t("수면은 장소 제약 없이 포함했다. 식사·음료, 집안일, 일·공부, 여가, 운동은 집이나 마당에서 한 경우만 분류했다. 나머지는 기타로 묶었다. 연속된 같은 분류는 합쳤다. 첫 활동은 시작을 추정하지 않았다.", "We grouped sleep at any location, eating or drinking, household tasks, work or study, leisure and exercise at home or in the yard, and Other. Adjacent minutes with the same label form one spell. We did not impute the start of the first spell.")}</p>
<p>{t(f"전체 {m['origins']:,}개 시점 중 {m['eligible']:,}곳에서 직전 길이를 알았다. 활동이 바뀐 {m['changes']:,}개 중 {x['changes']:,}곳이었다. 가중 비율은 각각 {m['eligible_share']:.2%}와 {m['eligible_change_share']:.2%}다.", f"The previous length was known for {m['eligible']:,} of {m['origins']:,} origins and {x['changes']:,} of {m['changes']:,} changes. Weighted shares were {m['eligible_share']:.2%} and {m['eligible_change_share']:.2%}.")}</p>
<h3>{t("동일한 전환 확률에 적용한 세 가지 방법", "Three forecasts with a common switch probability")}</h3>
<ol>
<li><b>{t("직전 포함", "History")}</b> · {t("현재 분류, 시각, 요일 구분, 경과 시간과 직전 분류로 예측한다. 활동이 바뀔 확률을 q, 바뀐 경우 복귀할 확률을 r로 둔다.", "Use current and previous category, clock time, day type and elapsed time. Let q be switch risk and r be return risk given a switch.")}</li>
<li><b>{t("길이 없이 보정", "Calibration")}</b> · {t("logit(r)에 기울기 보정과 두 절편 표를 더했다. 첫 표는 현재·직전 분류와 경과 구간, 둘째 표는 직전 분류, 주중·주말과 4시간대의 조합이다.", "Adjust the slope of logit(r) and add intercepts for current × previous × elapsed band and previous × day type × four-hour block.")}</li>
<li><b>{t("길이 포함", "Duration")}</b> · {t("직전 길이 여섯 구간을 직전 분류, 현재 분류, 경과 구간 각각과 조합한 세 표를 더하고 모든 보정 계수를 다시 학습했다.", "Add three tables pairing the six prior length bands with previous category, current category and elapsed band. Refit every adjustment.")}</li>
</ol>
<div class="summary">
<p><b>{t("15분 뒤에 일어날 세 가지 경우", "Three mutually exclusive outcomes at 15 minutes")}</b></p>
<p>{t("현재 활동 유지", "Current category")} &nbsp; 1 − q</p>
<p>{t("직전 활동으로 복귀", "Previous category")} &nbsp; q × r</p>
<p>{t("제3의 활동으로 이동", "Any third category")} &nbsp; q × (1 − r)</p>
</div>
<p class="small">{t(f"경과 구간의 경계는 15·30·60·120분이다. 직전 길이에는 5분 경계가 하나 더 있다. 두 보정은 학습 중 관찰한 전환 {training_rows:,}개의 가중 이진 로그손실 합에 계수 제곱합의 12.5배를 더해 최소화했다. 직전 길이가 없으면 모두 기존 예측을 사용했다.", f"Elapsed thresholds were 15, 30, 60 and 120 minutes. Previous length also used 5 minutes. Both adjustments minimised summed weighted binary log loss on {training_rows:,} training changes plus 12.5 times the sum of squared adjustments including the slope. Missing lengths used History.")}</p>""",
    )

    metrics = [
        (t("평균 복귀 확률", "Mean return forecast"), x, "p", ".2%"),
        (t("이진 로그손실", "Binary log loss"), x, "binary", ".6f"),
        (t("브라이어 점수", "Brier score"), x, "brier", ".6f"),
        (t("여섯 분류 손실", "Six-way loss"), x, "six", ".6f"),
        (t("여섯 분류 정답률", "Six-way accuracy"), x, "accuracy", ".2%"),
        (t("일곱 분류 손실", "Seven-way loss"), m["seven"], "loss", ".6f"),
        (t("일곱 분류 정답률", "Seven-way accuracy"), m["seven"], "accuracy", ".5%"),
    ]
    scores = table(
        t("표 1 · 2016~17년 일지의 가중 평균", "Table 1 · Weighted means in 2016–17"),
        [
            t("평가 항목", "Measure"),
            t("직전 포함", "History"),
            t("보정", "Calibration"),
            t("길이 포함", "Duration"),
        ],
        [
            (key, *(format(group[name][field], spec) for name in MODELS))
            for key, group, field, spec in metrics
        ],
    )
    tests = [
        ("2016", d["by_year"]["2016"]["primary"]),
        ("2017", d["by_year"]["2017"]["primary"]),
        (t("7분 이동", "Seven minutes later"), d["plus_7"]["primary"]),
        (t("현재·직전 기타 제외", "Neither label is Other"), m["non_other"]),
        ("2025", d["forward"]["primary"]),
        (t("복귀한 경우", "Return"), m["return"]),
        (t("제3의 분류", "Third category"), m["third"]),
    ]
    checks = table(
        t(
            "표 2 · 전환이 관찰된 경우의 이진 로그손실",
            "Table 2 · Binary log loss among observed changes",
        ),
        [
            t("비교", "Check"),
            t("전환 수", "Changes"),
            t("보정", "Calibration"),
            t("길이 포함", "Duration"),
            t("차이", "Difference"),
        ],
        [
            (
                name,
                f"{r['changes']:,}",
                number(r["calibration"]["binary"], False),
                number(r["duration"]["binary"], False),
                difference(r),
            )
            for name, r in tests
        ],
        0.002,
    )
    page(
        "results",
        f"""
<div class="eyebrow">{t("주 결과", "Results")}</div>
<h2>{t("복귀 예측의 작은 개선", "A small gain in return prediction")}</h2>
<p>{t(f"실제 복귀율은 {x['observed']:.2%}로, 세 모형 모두 평균적으로 낮게 예측했다. 보정 모형보다 길이 모형의 이진 로그손실이 {abs(delta) / x['calibration']['binary']:.2%} 줄었다. 일곱 분류에서는 전체 시점을 썼고 나머지는 직전 길이가 알려진 전환만 썼다.", f"The observed return rate was {x['observed']:.2%}. All three models underpredicted it. Binary loss fell by {abs(delta) / x['calibration']['binary']:.2%} relative to Calibration. Seven-way scores include all origins. Other rows use changes with a known previous length.")}</p>
{scores}
<p class="small">{t("손실과 브라이어 점수는 작을수록 좋다. 복귀 확률을 조정할 때 나머지 다섯 대안의 상대 비율과 q를 그대로 유지했다. 따라서 이진·여섯 분류·일곱 분류 손실 차이의 합이 같다. 일곱 분류에서만 분모가 커진다.", "Lower losses and Brier scores are better. Adjusting r keeps q and the odds among the other five destinations fixed. Loss differences have equal sums in all three factorizations. Only the seven-way denominator is larger.")}</p>
{checks}
<p class="small">{t("차이는 길이 포함에서 보정을 뺀 값이다. 왼쪽으로 긴 막대일수록 개선이 크다. 2016년은 개선량이 거의 0이다. 2025년은 앞서 분석했고 조사 공백이 있다. 마지막 두 행은 결과를 알고 나서만 나눌 수 있다.", "Differences are Duration minus Calibration. Bars extend left for lower loss. The 2016 gain was close to zero. We had studied 2025 previously and its fieldwork has a gap. The last two groups require outcome information.")}</p>""",
    )

    group_head = [
        t("직전 활동", "Previous spell"),
        t("전환 수", "Changes"),
        t("실제 복귀", "Observed"),
        t("길이 포함", "Forecast"),
        t("손실 차이", "Loss change"),
    ]
    categories = {
        "sleep": t("수면", "Sleep"),
        "eat": t("식사·음료", "Food or drink"),
        "household": t("집안일", "Household"),
        "work": t("일·공부", "Work or study"),
        "leisure": t("여가", "Leisure"),
        "exercise": t("운동", "Exercise"),
        "other": t("기타", "Other"),
    }

    def bands(key, title):
        return table(
            title,
            group_head,
            [
                (
                    categories.get(name, name),
                    f"{r['changes']:,}",
                    f"{r['observed']:.2%}",
                    f"{r['duration']['p']:.2%}",
                    difference(r),
                )
                for name, r in m[key].items()
            ],
            0.008,
        )

    page(
        "groups",
        f"""
<div class="eyebrow">{t("집단별 결과", "Heterogeneity")}</div>
<h2>{t("1~4분 활동 뒤에는 오차가 커졌다", "Errors grew after very short spells")}</h2>
<p>{t("두 표 모두 보정 모형 대비 길이 모형의 손실 차이를 나타낸다. 오른쪽 주황색은 악화, 왼쪽 녹색은 개선이다. 표 3과 4의 막대는 같은 눈금을 쓴다.", "Both tables compare Duration with Calibration. Orange bars to the right show higher loss and green bars to the left show lower loss. Tables 3 and 4 share a scale.")}</p>
{bands("length", t("표 3 · 직전 활동 길이(분)", "Table 3 · Previous duration in minutes"))}
{bands("previous", t("표 4 · 직전 활동 분류", "Table 4 · Previous activity category"))}
<p>{t("직전 활동이 기타일 때도 손실이 커졌다. 일·공부와 운동은 보정 모형보다 개선됐지만 직전 포함 모형에는 미치지 못했다. 운동은 표본도 작다.", "Loss also rose after Other. After work or exercise, Duration improved over Calibration but fell short of History. The exercise sample was small.")}</p>
<p class="small">{t("여러 집단을 동시에 비교한 데 대한 통계적 보정은 하지 않았다. 이 표로 집단별 최적 모형을 고를 근거는 부족하다.", "These estimates have no adjustment for multiple comparisons. They do not justify choosing a separate model per subgroup.")}</p>""",
    )

    years = " · ".join(
        f'<a href="{BLS}/data/datafiles_{y}.htm">{y}</a>'
        for y in [2016, 2017, 2022, 2023, 2024, 2025]
    )
    page(
        "record",
        f"""
<div class="eyebrow">{t("해석과 재현", "Interpretation and record")}</div>
<h2>{t("시간 길이로 의도를 알 수는 없다", "Length alone cannot identify intent")}</h2>
<p>{t(f"두 검증 연도 안에서 일지 전체를 짝지어 {d['replicates']:,}회 재추출하고 차이의 2.5·97.5 백분위수를 구했다. 학습 계수와 원래 가중치는 고정했다. 구간은 0에 가깝고, 재학습과 조사 설계의 불확실성을 모두 반영하지 못한다.", f"We resampled whole diaries in pairs within each year {d['replicates']:,} times and took the 2.5th and 97.5th percentiles. Fitted parameters and original weights stayed fixed. The interval approaches zero and omits refitting and full survey-design uncertainty.")}</p>
<p>{t(f"연도, 주중·주말, 4시간대, 현재와 직전 분류, 경과 구간이 같은 전환 안에서 직전 길이를 {perm['permutations']}회 섞었다. 배정의 {perm['changed_fraction']:.2%}가 달라졌고 평균 손실은 {perm['mean_loss']:.6f}였다. 이런 가상 이력 중에는 실제로 불가능한 것도 있다.", f"We shuffled lengths {perm['permutations']} times within year, day type, four-hour block, current and previous class, and elapsed band. Assignments changed for {perm['changed_fraction']:.2%} of rows and loss averaged {perm['mean_loss']:.6f}. Some constructed histories may be impossible.")}</p>
<p>{t("하루를 회상한 일지에는 짧은 활동이 빠지거나 시간이 반올림될 수 있다. 관찰 시점 사이에 여러 번 바뀌어도 구분하지 못한다. 시간을 더 쓰면 복귀율이 높아진다고 해석할 수 없다. 독립적인 다음 단계는 다른 국가의 조사에서 장소와 활동 부호를 대조한 뒤 모형을 고정해 검증하는 것이다.", "Retrospective diaries may omit short tasks or round their durations. Multiple intervening changes can go undetected. Working longer need not cause a return. A useful next step is frozen-model replication in a different survey after aligning activity and location codes.")}</p>
<h3>{t("게임에 적용한 범위", "How the game uses this result")}</h3>
<p>{t("한 플레이어의 일과를 따라 하는 데 쓸 수 있는 자료는 없다. 게임에서는 사용자가 생활 리듬, 직전 기억과 길이 반영을 직접 켜야 한다. 길이는 두 경계를 관찰한 뒤에만 쓰고, 가정만 바꿔 보는 그래프는 기록과 실제 선택에 영향을 주지 않는다.", "We lack evidence for forecasting an individual player's day. A player must enable time use, history and length. The game uses previous duration only after observing both boundaries. Trying a different duration in the chart leaves the record and action alone.")}</p>
<h3>{t("경과와 자료", "Audit trail and sources")}</h3>
<ol class="small">
<li><a href="destination.html">{t("이전 연구", "Previous study")}</a> · {t("2018~19년 결과를 살펴본 뒤 복귀를 따로 검증하기로 했다. 외부 사전 등록은 하지 않았다.", "An exploratory result on 2018–19 motivated this analysis. There was no external registration.")}</li>
<li><a href="{REPO}/562e6f6/tools/evidence/PRIOR_DURATION_PROTOCOL.md">{t("실험 계획", "Protocol")} · 562e6f6</a> · <a href="{REPO}/d4617d6/tools/evidence/prior_duration_study.py">{t("평가", "Scoring")} · d4617d6</a> · <a href="{REPO}/aa631f6/tools/evidence/prior_duration_results.json">{t("집계", "Results")} · aa631f6</a> · <a href="{REPO}/095ce01/tools/evidence/PRIOR_DURATION.md">{t("재현 명령", "Reproduction")}</a></li>
<li>US Bureau of Labor Statistics. <a href="{BLS}/atususersguide.pdf">American Time Use Survey</a> · {years}. <a href="{BLS}/notices/2026/october2025shutdown.htm">{t("2025년 조사 공백", "2025 fieldwork interruption")}</a>.</li>
<li>Lund AM, Gouripeddi R, Facelli JC. <a href="https://doi.org/10.5210/ojphi.v12i1.10588">Generation and classification of activity sequences for spatiotemporal modeling of human populations.</a> 2020.</li>
<li>Gneiting T, Raftery AE. <a href="https://doi.org/10.1198/016214506000001437">Strictly proper scoring rules, prediction, and estimation.</a> 2007.</li>
</ol>
<p class="meta"><a href="../#world/home">{t("집에서 비교하기", "Try the apartment")}</a> · {t("일지 옵션은 꺼진 채로 시작한다. 모의 행동이 현실적이라는 검증에는 별도 자료가 필요하다.", "The diary starts disabled. Simulated choices would require a separate validation study.")}</p>""",
    )
    return '<article lang="' + lang + '">\n' + "\n".join(pages) + "\n</article>"


def render(src: str) -> str:
    left, right = "<!-- begin study -->", "<!-- end study -->"
    if (
        src.count(left) != 1
        or src.count(right) != 1
        or src.index(left) > src.index(right)
    ):
        raise ValueError("Missing manuscript markers")
    d, fit = load()
    articles = [article(d, fit, lang) for lang in ("ko", "en")]
    return (
        src.split(left)[0]
        + left
        + "\n"
        + "\n".join(articles)
        + "\n"
        + right
        + src.split(right)[1]
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    src = PAPER.read_text()
    updated = render(src)
    if args.write:
        PAPER.write_text(updated)
    elif src != updated:
        raise SystemExit("Regenerate the draft with --write")
