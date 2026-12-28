"""Three-release replication of single-reading respiratory exchange calibration.

The article reads reviewed aggregate results from the repository.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

if __package__:
    from .study_layout import head, num, table
else:
    from study_layout import head, num, table

PAPER = Path(__file__).resolve().parents[2] / "docs/research/gas.html"
HASHES = {
    "mouth": "a2d8efd1d2924f5b0989fb191587ab146b6cbf2ba8f946d5ddede998c6e7934f",
    "anchor": "975924b952a8388c0a936292470ce93a4b30858b37dff4a92dbe9c54f171b7dc",
}
SAMPLES = ("held_out", "walk", "treadmill")


def load():
    data = []
    for name, expected in HASHES.items():
        raw = Path(__file__).with_name(f"{name}_gas_results.json").read_bytes()
        if hashlib.sha256(raw).hexdigest() != expected:
            raise ValueError(f"Review changed {name} results before rendering the paper")
        data.append(json.loads(raw))
    return data


def figure(body, title, caption, height):
    return f'''<figure><svg viewBox="0 0 480 {height}" role="img" aria-label="{title}">
<title>{title}</title>{body}</svg><figcaption>{caption}</figcaption></figure>'''


def paired_plot(t, names, main):
    """Intervals describe the recorded code effects with fits held fixed."""

    def x(v):
        return 109 + 5.4 * (v + 20)

    glyphs = ""
    for tick in range(-20, 41, 10):
        at = x(tick)
        glyphs += f'<path class="{"origin" if tick == 0 else "grid"}" d="M{at} 3v116"/><text x="{at}" y="139" text-anchor="middle">{num(tick, 0)}</text>'
    for i, key in enumerate(SAMPLES):
        c = main[key]["all"]["discount_minus_initial"]
        left, right = c["resampled95"]
        y = 20 + i * 40
        color = "usual" if c["mean"] > 0 else "slow"
        glyphs += f"""<text class="axis" x="1" y="{y + 5}">{names[i]}</text>
        <g class="{color}"><path class="ci" d="M{x(left):.1f} {y}H{x(right):.1f}"/><path class="end" d="M{x(left):.1f} {y - 5}v10M{x(right):.1f} {y - 5}v10"/><circle cx="{x(c["mean"]):.1f}" cy="{y}" r="6"/></g>
        <text class="axis" x="478" y="{y + 5}" text-anchor="end">{sign(c["mean"])}</text>"""
    return figure(
        glyphs,
        t(
            "초기 비율 유지 대비 절대오차의 변화",
            "Change in absolute error versus retaining the starting ratio",
        ),
        t(
            "그림 1. 초기 비율을 매분 학습 평균 쪽으로 조정했을 때의 오차 변화(mL/min). 왼쪽은 개선이다. 선은 참가자 코드 단위로 재표집한 평균의 2.5~97.5백분위다.",
            "Figure 1. Change in MAE after discounting the initial ratio, in mL/min. Left favors discounting. Bars span the 2.5th to 97.5th percentiles of resampled code means.",
        ),
        147,
    )


def sign(v):
    return ("+" if v > 0 else "") + num(v)


def retention(t, decay):
    def x(h):
        return 48 + 16.8 * h

    def y(a):
        return 12 + 118 * (1 - a)

    content = ""
    for k in (0, 0.5, 1):
        content += f'<path class="grid" d="M48 {y(k)}H468"/><text x="40" text-anchor="end" y="{y(k) + 4}">{k:.0%}</text>'
    for h in range(0, 26, 5):
        content += f'<text x="{x(h)}" text-anchor="middle" y="151">{h}</text>'
    line = "".join(f"{'L' if h else 'M'}{x(h):.2f} {y(decay**h):.2f}" for h in range(26))
    content += (
        f'<path d="{line}" class="trace slow"/><path d="{line}V130H48Z" fill="#008b80" fill-opacity=".08"/>'
    )
    for h in (5, 15, 25):
        a = decay**h
        content += f'<circle class="slow" cx="{x(h)}" cy="{y(a):.2f}" r="5"/><text class="axis" x="{x(h) - 5}" y="{y(a) - 10:.2f}" text-anchor="end">{a:.0%}</text>'
    return figure(
        content,
        t("시간에 따른 시작값의 가중치", "Weight of the initial ratio by elapsed minute"),
        t(
            "그림 2. 전체 개발 자료에서 정한 λ를 적용했다. 가로축은 첫 측정 뒤 경과한 분이다. 이 곡선은 모형에 부여한 가중치다.",
            "Figure 2. Weight on the starting ratio versus minutes since calibration, using the full development fit. The curve is a property of the rule.",
        ),
        158,
    )


def edition(data, lang):
    first_study, second_study = data
    primary = second_study["main"]

    def t(ko, en):
        return ko if lang == "ko" else en

    def page(index, label, body):
        stamp = t("연구 초안 27 · 동료 심사 전", "Research draft 27 · Before peer review")
        return f"""<section>
<div class="folio"><span>{stamp}</span><span>{label}</span></div>
{body}
<footer><span>Human Worldmodel · Gas exchange</span><span>{index} / 4</span></footer>
</section>"""

    def p(ko, en, style=""):
        return f'<p class="{style}">{t(ko, en)}</p>'

    def h(ko, en):
        return f"<h2>{t(ko, en)}</h2>"

    def title(ko, en):
        return f"<h1>{t(ko, en)}</h1>"

    def resource(rev, name, ko, en):
        return f'<a href="https://github.com/yj-yu/human-worldmodel/blob/{rev}/tools/evidence/{name}">{t(ko, en)}</a>'

    names = t(["측면 걷기", "걷기·탱고", "트레드밀"], ["Lateral", "Walk/tango", "Treadmill"])
    cond = primary["parameters"]

    def comparison(key, base="initial", trial="main"):
        return second_study[trial][key]["all"]["discount_minus_" + base]

    def count(key):
        return str(comparison(key)["improved"]) + "/" + str(primary[key]["all"]["codes"])

    def row(label, fn):
        return [label] + [fn(key) for key in SAMPLES]

    one = page(
        1,
        t("결과 요약", "Findings"),
        title(
            "첫 1분의 호흡교환율은 얼마나 오래 유용할까?",
            "How long does the first minute’s exchange ratio help?",
        )
        + p(
            "한 번 측정한 호흡교환율로 이후의 이산화탄소 배출량을 추정할 때, 첫 측정값을 조금씩 덜 믿는 방법이 도움이 될까? 공개 자료 세 개에서 현재의 산소 섭취량을 알고 있다는 조건으로 비교했다.",
            "If current oxygen uptake is available, can we estimate carbon dioxide output from one earlier measurement? We compared retaining the initial exchange ratio with gradually reducing its weight in three public datasets.",
            "lead",
        )
        + p(
            "측면 걷기 자료를 학습에 썼다. 걷기·탱고와 트레드밀 자료에는 다시 학습하지 않고 적용했다. 연속 기록 178개에서 보정에 쓴 분을 제외한 2,308분을 평가했다. 각 방법은 1분당 배출량을 얼마나 틀렸는지 절댓값으로 비교했다.",
            "Lateral walking was used for development. We transferred the fit unchanged to walking and tango, then to treadmill locomotion. We evaluated 2,308 minutes following 178 calibrations. Each error is the absolute difference between estimated and observed output.",
        )
        + h("세 번째 자료에서 순위가 바뀌었다", "The ranking reversed in the third dataset")
        + paired_plot(t, names, primary)
        + p(
            f"평균 절대오차(MAE)가 줄어든 참가자 코드 수는 측면 걷기 {count('held_out')}, 걷기·탱고 {count('walk')}, 트레드밀 {count('treadmill')}이었다. 트레드밀에서는 한 코드씩 제외해도 평균 오차가 7.70~20.45 mL/min 늘었다.",
            f"Discounting reduced mean absolute error (MAE) for {count('held_out')} codes in lateral walking, {count('walk')} in walking and tango, and {count('treadmill')} on a treadmill. The average treadmill error increased by 7.70–20.45 mL/min after deleting any one code effect.",
        )
        + p(
            "시작값을 조정하는 방법은 세 자료 모두에서 학습 비율 하나만 쓰는 방법보다 평균 오차가 작았다. 그러나 더 단순한 비교 대상인 시작값 유지까지 일관되게 이겨야 한다는 사전 기준은 충족하지 못했다.",
            "Discounting beat a training-only ratio on mean error in each release. It failed the prespecified requirement to also beat the simpler rule of retaining the initial ratio consistently.",
            "note",
        )
        + p(
            "이 비교는 현재 산소 섭취량을 관측한 뒤의 추정이다. 다음 분을 미리 예측하는 과제는 4쪽에서 별도로 다룬다.",
            "This comparison conditions on measured oxygen uptake in the target minute. Page 4 addresses prediction before that minute begins.",
        ),
    )
    design = [
        row(t("참가자 코드", "Codes"), lambda k: primary[k]["all"]["codes"]),
        row(t("파일", "Files"), lambda k: primary[k]["all"]["files"]),
        row(t("보정 횟수", "Calibrations"), lambda k: primary[k]["sequences"]),
        row(t("평가한 분", "Minutes scored"), lambda k: num(primary[k]["all"]["pairs"], 0)),
    ]
    two = page(
        2,
        t("방법", "Design"),
        title("측정과 예측의 경계를 먼저 정했다", "Which measurements are available?")
        + table(
            [t("단위", "Unit"), *names],
            design,
            t(
                "표 1. 처음 1분은 보정에만 사용했다.",
                "Table 1. Each first minute served only for calibration.",
            ),
        )
        + p(
            "한 구간은 호흡 간격 8개 이상과 45초 이상을 확보한 1분 단위 기록이 연속된 부분이다. 파일이 바뀌거나 시간이 되돌아가거나 적격한 분이 끊기면 새로 보정했다. 구간마다 첫 1분의 배출량 C를 섭취량 U로 나눈 값 A를 얻었다. 두 기체의 단위는 mL/min이다.",
            "Each run contains consecutive minutes covering at least 45 seconds with eight or more eligible breath intervals per minute. A new file, a clock restart or a missing minute resets calibration. A is the first minute’s CO₂ output C divided by O₂ uptake U, both in mL/min.",
        )
        + '<div class="formula"><b>Ĉ = U × [r + (A − r) × λ<sup>h</sup>]</b>'
        + p(
            f"h는 보정 뒤 지난 분이다. λ가 0이면 학습 비율 r만 쓰고 1이면 A를 유지한다. 전체 측면 걷기 자료에서 r = {num(cond['ratio'], 5)}, λ = {num(cond['lambda'])}였다.",
            f"h counts minutes since calibration. λ = 0 uses the fitted ratio r and λ = 1 retains A. The full lateral fit gave r = {num(cond['ratio'], 5)} and λ = {num(cond['lambda'])}.",
        )
        + "</div>"
        + retention(t, cond["lambda"])
        + p(
            "측면 걷기는 코드 하나와 그 파일 전부를 뺀 뒤 매번 다시 학습했다. 절편 없는 가중 최소제곱으로 r을 얻고 0부터 1까지 0.01씩 늘려 학습 MAE가 가장 낮은 첫 λ를 택했다. 다른 두 자료에는 측면 걷기 전체로 학습한 식을 그대로 적용했다.",
            "We refit after excluding a complete lateral code and all its files. Weighted least squares through zero gave r. The smallest λ minimizing training MAE was selected on the 0 to 1 grid in steps of 0.01. Both transfers used the full lateral fit without retuning.",
        ),
    )

    def metric(key, rule):
        return num(primary[key]["all"]["errors"][rule]["mae"])

    def errors(rule, ko, en):
        return row(t(ko, en), lambda k: metric(k, rule))

    def offset(trial):
        return row(
            t("경계 +30초", "Start +30 s") if trial == "offset30" else t("호흡별 등가중", "Equal breaths"),
            lambda k: sign(comparison(k, trial=trial)["mean"]),
        )

    conditional = [
        errors("fixed", "기본 0.85", "Fixed 0.85"),
        errors("ratio", "학습 비율", "Fitted ratio"),
        errors("lag", "직전 산소 포함", "O₂ history"),
        errors("initial", "첫 비율 유지", "Retain A"),
        errors("discount", "가중치 감소", "Discount A"),
        errors("recent", "매분 새로 측정", "New reading¹"),
    ]
    contrasts = [
        row(t("학습 비율 대비", "vs. fitted ratio"), lambda k: sign(comparison(k, "ratio")["mean"])),
        row(t("첫 비율 대비", "vs. retained A"), lambda k: sign(comparison(k)["mean"])),
        offset("offset30"),
        offset("equal"),
    ]
    three = page(
        3,
        t("현재 분의 추정", "Current minute"),
        title("어떤 비교 기준을 택하는가", "The choice of comparator matters")
        + table(
            [t("입력 규칙", "Rule"), *names],
            conditional,
            t(
                "표 2. 현재 산소 섭취량을 사용한 CO₂ 배출량 추정 MAE (mL/min)",
                "Table 2. MAE of CO₂ estimates given current O₂ uptake (mL/min)",
            ),
        )
        + p(
            "¹ 마지막 행만 매분 직전 분의 CO₂ 측정값을 새로 받는다. 첫 측정만 쓸 때와 정보량이 다르다. 반면 직전 산소량을 더한 기존 식은 기록 중 CO₂를 전혀 보지 않는다.",
            "¹ Only the last rule gets a fresh CO₂ observation from the preceding minute at every step. The earlier O₂ history rule uses no measured CO₂ during evaluation.",
        )
        + h("분을 나누는 시점이 결과에 미친 영향", "Moving the minute boundaries")
        + table(
            [t("오차 변화", "Δ MAE"), *names],
            contrasts,
            t(
                "표 3. 가중치 감소 − 비교 기준 (mL/min). 아래 두 행은 첫 비율 유지와 비교했다.",
                "Table 3. Discount minus comparator (mL/min). Both sensitivity rows use retained A.",
            ),
        )
        + p(
            "첫 두 행은 같은 표본에서 비교 기준만 다르다. 분의 경계를 30초 미루면 어떤 분이 보정값이 되는지도 달라진다. 두 번째 자료에서는 첫 비율 유지 대비 작은 이득이 사라졌다. 각 호흡에 같은 가중치를 준 경우에는 원래 세 분석 모두의 방향이 유지됐다.",
            "The first two rows change only the comparator. Shifting boundaries by 30 s also changes which minute supplies the baseline. The small advantage in walking and tango reversed. Weighting breaths equally preserved all three primary directions.",
        )
        + p(
            "코드마다 같은 가중치를 주고 그 안에서 파일별, 다시 평가 구간별로 나눴다. 두 비교 모두 평균 오차를 줄이고 각 자료에서 과반의 코드를 개선해야 한다는 기준을 미리 정했다.",
            "Each code received equal weight, split equally among files, then among targets within a file. Both comparisons had to reduce MAE and help a strict majority of codes in every release.",
            "note",
        ),
    )

    forecast_rows = [
        errors("carry", "직전 값", "Carry CO₂"),
        errors("forecast", "학습식", "Forecast"),
        row(
            t("개선한 코드", "Codes helped"),
            lambda k: str(primary[k]["all"]["forecast_minus_carry"]["improved"])
            + "/"
            + str(primary[k]["all"]["codes"]),
        ),
    ]
    refs = [
        ("10.60895/redata/gxgohs", "Biancardi, Bona &amp; Parada · REDATA · 2025"),
        ("10.60895/redata/mzjkha", "Torres, Biancardi &amp; Fábrica · REDATA · 2025"),
        ("10.17632/vmwrtj29kr.1", "Biancardi et al. · Mendeley Data v1 · 2020"),
    ]
    links = [
        (first_study["plan"], "GAS_EXCHANGE_PROTOCOL.md", "첫 계획", "First plan"),
        (second_study["plan"], "ANCHOR_GAS_PROTOCOL.md", "추가 계획", "Extension"),
        ("a15ab00d", "GAS_EXCHANGE.md", "첫 결과", "First study"),
        ("d0780752", "ANCHOR_GAS.md", "상세 표·방법", "Full tables"),
        ("d0780752", "anchor_gas.py", "코드", "Code"),
    ]
    b, c = primary["parameters"]["forecast"]
    four = page(
        4,
        t("예측과 한계", "Prediction and limits"),
        title("측정하기 전에 다음 분을 알 수 있을까?", "What can be known a minute ahead?")
        + p(
            f"별도 예측식은 직전 분의 U와 C만 입력받는다. 측면 걷기 전체에서 학습한 식은 {num(b, 3)} U + {num(c, 3)} C였다. 다음 분의 U를 사용한 표 2와는 다른 질문이다.",
            f"The separate forecast uses only preceding U and C. The full lateral fit gave {num(b, 3)} U + {num(c, 3)} C. Table 2 answers a different question because it observes U in the target minute.",
        )
        + table(
            [t("예측 규칙", "Rule"), *names],
            forecast_rows,
            t(
                "표 4. 1분 후 CO₂ 배출량의 MAE (mL/min)와 개선한 코드 수",
                "Table 4. One-minute CO₂ forecast MAE (mL/min) and codes helped",
            ),
        )
        + p(
            "트레드밀에서 평균 오차가 줄었지만 개선된 코드는 여섯 개 중 두 개뿐이었다. 두 걷기 자료에서도 평균 효과의 방향이 달랐다. 가상 인체의 기본 CO₂ 추정은 기존처럼 0.85 U로 뒀다.",
            "Mean error fell on the treadmill, but only two of six codes benefited. Even the two walking datasets disagree on the direction of the average effect. The simulator retains 0.85 U for current CO₂.",
        )
        + p(
            "반면 산소 섭취량이 직전 분보다 20% 이상 오른 구간에서는 직전 산소량을 추가한 식의 오차가 학습 비율만 쓸 때보다 세 자료 모두 줄었다. 상승을 분류하려면 현재 산소량을 알아야 하므로 이 부차적 결과로 미래의 상승을 예측할 수는 없다.",
            "In the secondary analysis of oxygen uptake rises of at least 20%, adding preceding uptake improved on the fitted ratio in all three datasets. Identifying a rise requires target-minute oxygen uptake. This result cannot forecast a rise.",
            "note",
        )
        + h("해석 범위", "Scope")
        + p(
            "처음 두 자료의 기존 성능은 이미 알고 있었다. 새 식의 평가 기준은 세 번째 자료의 결과를 계산하기 전에 저장했다. 연구진과 측정 장비가 일부 겹치며, 참가자 중복 여부는 알 수 없다. 자료 사이에 사람을 연결하지 않았다.",
            "Earlier scores were known for the first two releases. We recorded the new test rule before scoring the third. Investigators and equipment overlap. Participants might overlap too. No records were linked across releases.",
        )
        + p(
            "그림 1은 모형을 다시 학습하지 않고 코드별 오차 차이를 1만 번 재표집한 기술 통계다. 이 오차는 가상 인체 전체나 특정 개인의 호흡, 혈중 기체, 적혈구 이동의 정확도를 나타내지 않는다.",
            "Figure 1 summarizes 10,000 resamples of code effects without refitting. These errors do not measure end-to-end accuracy of the virtual body, individual breathing, blood gases or red cell motion.",
        )
        + '<div class="sources"><p>'
        + t("분 단위로 재분석한 공개 자료", "Open data reanalyzed by minute")
        + ' · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></p>'
        + "<p>"
        + " · ".join(f'<a href="https://doi.org/{doi}">{name}</a>' for doi, name in refs)
        + "</p><p>"
        + " · ".join(resource(*entry) for entry in links)
        + "</p></div>"
        + '<div class="actions"><a href="../#world/gas">'
        + t("한 호흡을 3D로", "One breath in 3D")
        + '</a><a href="../#world/gas/transit">'
        + t("폐 모세혈관 통과", "Pulmonary transit")
        + "</a></div>",
    )
    return f'<article lang="{lang}">' + one + two + three + four + "</article>"


def render():
    data = load()
    start = head("호흡교환율의 기억 · Retaining one exchange ratio")
    start = start.replace("10.8pt", "12.3pt").replace("11.4pt", "13.3pt")
    start = start.replace(
        "</style>",
        """
section:nth-child(2) tbody tr:nth-child(2) *{font-weight:400;color:var(--ink)}
section:nth-child(3) table:first-of-type tbody tr:nth-child(5) *{font-weight:600;color:var(--green)}
section:nth-child(3) table:nth-of-type(2) tbody tr:nth-child(2) *{font-weight:600;color:var(--green)}
section:first-child figure{max-width:632px}
.sources{margin-top:.82rem}
figure{max-width:595px;margin:1rem auto .3rem}
figure text{font-size:14.5px}
@media print{figure{max-width:540px;margin:.88rem auto .45rem}section h2{margin-top:1.24rem}.sources p{margin:.3rem 0}}
@media screen and (max-width:500px){figure text{font-size:16px}.folio{font-size:.7rem}}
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
    print(PAPER.name, len(html.encode("utf-8")))


if __name__ == "__main__":
    main()
