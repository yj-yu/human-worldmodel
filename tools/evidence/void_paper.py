"""A bilingual note on two time outcomes and the role of pairing.

Build only from the exact, reviewed summaries. No individual record or PDF
is downloaded, embedded or needed at render time.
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

PAPER = Path(__file__).resolve().parents[2] / "docs/research/void.html"
HASHES = {
    "curve": "0de3957a919817de4e61f9a9faf29a2a5eceabbf509942a15b1e523a715fd434",
    "repeat": "539e28a2e8644f6f5ea6ae565fc7f0a56e501811f93b67258cc4983e7214240f",
    "pairing": "8ffdf55f7671152f6a47478baf83890acb6d7f31c1849bcb38ed6151f72630d5",
}


def load():
    data = []
    for name, expected in HASHES.items():
        raw = Path(__file__).with_name(f"void_{name}_results.json").read_bytes()
        if hashlib.sha256(raw).hexdigest() != expected:
            raise ValueError(f"Review changed {name} results before rendering the paper")
        data.append(json.loads(raw))
    return data


def figure(body, title, caption, height):
    return f'''<figure><svg viewBox="0 0 480 {height}" role="img" aria-label="{title}">
<title>{title}</title>{body}</svg><figcaption>{caption}</figcaption></figure>'''


def errors(t, hold):
    scores = hold["timing_mae_s"]
    data = [
        ("cosine", t("현재 모형", "Current")),
        ("linear", t("부피에 비례", "Linear in volume")),
        ("root", t("제곱근", "Square root")),
        ("constant", t("중앙값", "Median")),
    ]
    body = ""
    for j in range(5):
        x = 135 + 64 * j
        body += f'<path class="grid" d="M{x} 4v122"/><text x="{x}" y="148" text-anchor="middle">{j}</text>'
    for j, (k, label) in enumerate(data):
        v = scores[k]
        color = ("#a24922", "#8093a2", "#338a88", "#086456")[j]
        y = 18 + 31 * j
        body += f'<text x="2" y="{y + 5}">{label}</text><rect x="135" y="{y - 8}" width="{64 * v:.2f}" height="16" rx="2" fill="{color}"/><text class="axis" x="477" text-anchor="end" y="{y + 5}">{num(v)} s</text>'
    return figure(
        body,
        t("네 모형의 시간 오차", "Duration errors for four models"),
        t(
            "그림 1. 한 번씩 제외했을 때 5~95% 구간의 평균 절대 오차(초). 한 사람의 아홉 번에 같은 가중치를 주었다.",
            "Figure 1. Mean absolute error in seconds for the middle 90%. Each of nine sessions in one person had equal weight.",
        ),
        154,
    )


def matched(t, pair):
    body = ""
    for j in range(4):
        x = 104 + 102 * j
        body += (
            f'<path class="grid" d="M{x} 4v72"/><text x="{x}" y="96" text-anchor="middle">{j / 5:g}</text>'
        )
    for j, (panel, name) in enumerate(
        (("female", t("주 분석", "Primary")), ("male", t("보조 분석", "Secondary")))
    ):
        rows = pair[panel]["rules"]
        limits = rows["root"]["pairing"]
        a, b, mid, obs, ref = (
            round(104 + v * 510, 2)
            for v in (
                limits["low"],
                limits["high"],
                limits["mean"],
                rows["root"]["log_mae"],
                rows["rate"]["log_mae"],
            )
        )
        y = 20 + j * 38
        body += f'''<text x="0" y="{y + 5}">{name}</text>
        <path stroke="#a3b9be" stroke-width="4" d="M{a} {y}H{b}"/>
        <path stroke="#203850" stroke-width="3" d="M{mid} {y - 9}v18"/>
        <path stroke="#ad4925" stroke-width="2" fill="#fff" d="M{ref} {y - 16}l5 6h-10Z"/>
        <circle class="slow" cx="{obs}" cy="{y}" r="6"/>'''
    return figure(
        body,
        t("모든 짝짓기 범위와 실제 오차", "Range across assignments and observed error"),
        t(
            "그림 2. 제곱근식의 평균 절대 로그 오차. 선은 모든 짝짓기의 최솟값과 최댓값, 검은 눈금은 평균, 녹색 원은 실제 짝이다. 삼각형은 첫 유량을 유지한 오차다.",
            "Figure 2. Mean absolute log error of the root rule. Lines span the full assignment range. Dark ticks mark the mean, green dots the actual pairs and triangles the error from keeping the first rate.",
        ),
        101,
    )


def edition(data, lang):
    curve, repeat, pair = data

    def t(ko, en):
        return ko if lang == "ko" else en

    def page(index, label, body):
        stamp = t("연구 초안 26 · 동료 심사 전", "Research draft 26 · Before peer review")
        return f"""<section>
<div class="folio"><span>{stamp}</span><span>{label}</span></div>
{body}
<footer><span>Human Worldmodel · Voiding</span><span>{index} / 4</span></footer>
</section>"""

    def p(ko, en, style=""):
        return f'<p class="{style}">{t(ko, en)}</p>'

    def h(ko, en):
        return f"<h2>{t(ko, en)}</h2>"

    def title(ko, en):
        return f"<h1>{t(ko, en)}</h1>"

    def resource(rev, name, ko, en):
        return f'<a href="https://github.com/yj-yu/human-worldmodel/blob/{rev}/tools/evidence/{name}">{t(ko, en)}</a>'

    hold = curve["held_out"]
    shape = hold["shape_mae_pp"]
    early = curve["bridged_tails_first_reading"]
    large = curve["at_least_150_ml"]
    primary, secondary = [repeat[k]["all"] for k in ("female", "male")]
    first = page(
        1,
        t("시간", "Duration"),
        title(
            "배출량을 알면 배뇨 시간도 알 수 있을까?", "How much does voided volume tell us about duration?"
        )
        + p(
            "한 사람의 배뇨 아홉 번을 비교하자 나머지 여덟 번의 시간 중앙값이 부피를 쓰는 식들보다 정확했다. 별도의 그림에서 첫 측정으로 보정한 식의 성능은 비교 대상에 따라 바뀌었다.",
            "For nine voids from one person, the median of the other eight durations beat all rules using volume. In a second figure, the advantage of first-reading calibration depended on the benchmark.",
            "lead",
        )
        + h("시뮬레이터가 이미 아는 값", "What the simulator already knows")
        + p(
            "하루 모형은 배출 시각과 양을 정하고 3D 화면은 그 양을 몇 초에 걸쳐 보여 준다. 여기서 묻는 것은 양이 주어졌을 때의 시간이다. 다음 배뇨가 언제일지, 얼마나 나올지는 평가하지 않았다.",
            "A simulator can fix the event and volume before animating the flow. We ask how long it should take, conditional on knowing that volume. We did not estimate when the next void would occur or its volume.",
        )
        + errors(t, hold)
        + p(
            f"기본 모형의 예측은 관측보다 평균 {num(hold['bias_s']['cosine'])}초 길었다. 제곱근식을 쓰면 이 차이가 {num(hold['bias_s']['root'])}초로 줄었다. 이 값은 양과 음의 오차를 더한 뒤 평균한 결과다.",
            f"The default ran {num(hold['bias_s']['cosine'])} s longer than observed on average. The root rule reduced this signed difference to {num(hold['bias_s']['root'])} s. Positive and negative errors can cancel in these two means.",
        )
        + h("그림 한 쌍으로 시간을 평가하는 방법", "Measuring time with a pair of plots")
        + p(
            "Almas 등(2024)의 그림 5A는 유량을, 5B는 누적 부피를 보여 준다. 같은 색 하나를 양쪽에서 빼고 A의 나머지 유량 곡선을 적분했다. 보류한 B에서 마지막 부피 V만 식에 넣고, 5%에서 95%까지 걸린 시간을 맞혔다. 두 그림은 같은 측정을 나타낸다.",
            "Almas et al. (2024) plot rate in Figure 5A and cumulative volume in 5B. We withheld one color in both panels and integrated the remaining rates in A. Only the final volume V of the held-out B curve entered the prediction of time from 5% to 95%. The panels depict the same events.",
        )
        + p(
            f"기본 파형의 평균은 11.47 mL/s다. 다른 세 식은 학습 곡선의 시간, 시간/V, 시간/√V의 중앙값을 사용한다. 제곱근식은 {hold['improved']}회에서 기본값보다 정확했다. 가장 낮은 오차를 보인 시간 중앙값은 다른 사람에게 적용해 보지 않았다.",
            f"The default uses a mean rate of 11.47 mL/s. Alternatives take training medians of duration, duration/V or duration/√V. The root rule beat the default in {hold['improved']} sessions. The best rule, median duration, remains untested in new people.",
            "note",
        ),
    )

    def shape_row(name, values):
        return [name] + [num(values[k]) for k in ("cosine", "trained", "line")]

    checks = curve["cross_check"].values()
    max_gap = num(max(abs(row["difference_ml"]) for row in checks), 1)
    second = page(
        2,
        t("곡선", "Shape"),
        title(
            "파형의 우열은 꼬리를 읽는 방식에 따라 달라졌다",
            "Reading the tails reversed the ranking of shapes",
        )
        + p(
            "이번에는 보류한 세션의 5%와 95% 시각을 알려 주었다. 그 사이를 시간 기준으로 100등분하고 각 시점의 누적 배출 비율을 비교했다. 여덟 곡선을 시간에 맞춰 평균한 파형과 기본 파형을 따로 평가했다.",
            "For this test we supplied the held-out 5% and 95% times. At 1% increments of the intervening time we compared cumulative fractions. We tested an aligned mean of eight curves alongside the original shape.",
        )
        + table(
            [t("판독", "Reading"), t("기본", "Default"), t("8회 평균", "Mean of 8"), t("직선", "Line")],
            [
                shape_row(t("첫 판독", "Initial"), early["shape_mae_pp"]),
                shape_row(t("재검토", "Audited"), shape),
                [t("150 mL 이상", "≥150 mL")]
                + [num(large["shape_mae_pp"][k]) for k in ("cosine", "trained", "line")],
            ],
            t(
                "표 1. 누적 비율의 평균 절대 오차(%p). 마지막 행은 학습과 평가 모두 소량을 제외했다.",
                "Table 1. Mean absolute error in percentage points. The last row excludes small voids from both training and evaluation.",
            ),
        )
        + h("첫 점수를 확인한 뒤 바꾼 점", "What changed after seeing the scores")
        + p(
            "초록색 계열 한 곡선의 끝에서 11.2초 동안 이어지지 않은 두 흔적을 연결하자 A의 95% 시각이 B보다 5.76초 늦어졌다. 앞에 뚜렷한 봉우리가 있고 끝의 흔적이 모두 1.5 mL/s보다 낮으면 5초를 넘는 마지막 공백은 잇지 않기로 했다. 두 색이 바뀌었다.",
            "Joining two fragments 11.2 s apart near the end of the lime curve put its 95% time in A 5.76 s after B. After a larger pulse, we stopped bridging terminal gaps over 5 s if all remaining fragments were below 1.5 mL/s. This affected two colors.",
        )
        + p(
            f"재검토 뒤 A의 적분값과 B의 마지막 부피 차이는 최대 {max_gap} mL였다. 가장 작은 배출량 약 42 mL에서 5%는 1.1픽셀에 불과했다. 이 일치도에는 두 그림이 공유하는 측정 오차가 드러나지 않는다.",
            f"After this audit, the largest discrepancy between integration in A and the plateau in B was {max_gap} mL. At the smallest void, about 42 mL, 5% spans only 1.1 pixels. This check cannot detect measurement errors shared by the panels.",
        )
        + p(
            f"150 mL 이상 {large['n']}회로 학습과 평가를 한정해도 5~95% 시간 오차는 중앙값 {num(large['timing_mae_s']['constant'])}초, 제곱근 {num(large['timing_mae_s']['root'])}초, 기본 모형 {num(large['timing_mae_s']['cosine'])}초였다.",
            f"Restricting both training and testing to the {large['n']} volumes of at least 150 mL gave duration errors of {num(large['timing_mae_s']['constant'])} s for the median, {num(large['timing_mae_s']['root'])} s for the root rule and {num(large['timing_mae_s']['cosine'])} s for the default.",
        )
        + h("시간과 모양의 분리", "Duration and shape are separate decisions")
        + p(
            f"5~95% 시간 오차는 제곱근식에서 {num(early['timing_mae_s']['root'])}초에서 {num(hold['timing_mae_s']['root'])}초로 바뀌었다. 두 판독 모두 시간 중앙값이 가장 좋았다. 파형은 판독에 민감하여 기존 설정을 유지했다.",
            f"Duration MAE for the root rule moved from {num(early['timing_mae_s']['root'])} to {num(hold['timing_mae_s']['root'])} s. Median duration won under both readings. The shape comparison was sensitive to reading choices. We retained the original defaults.",
            "note",
        ),
    )
    methods = [
        ("game", t("현재 모형", "Current")),
        ("time", t("첫 시간", "First time")),
        ("rate", t("첫 유량", "First rate")),
        ("root", t("제곱근", "Root")),
        ("fit", t("지수 학습", "Fit")),
    ]

    def rate_row(k, r):
        return [num(r["mae_s"][k]), num(r["rate_mae_ml_s"][k])]

    def bounds_text(name):
        lower, upper = repeat[name]["marker_outer_bounds_s"]
        return num(lower) + " ~ " + num(upper)

    third = page(
        3,
        t("보정", "Calibration"),
        title("첫 유량과 부피는 다음 측정에 얼마나 도움이 될까?", "Does one reading help with a later void?")
        + p(
            "보조 그림 S2에서 연결된 점들의 평균 유량 Q와 부피 V를 읽었다. 첫 쌍 V₀, Q₀로 보정하고 이후 부피를 주었다. 여기서 시간은 V/Q로 환산한 값이다. 그림 5의 5~95% 시간과 다르며 기기의 정지 구간 처리도 알 수 없다.",
            "We digitized linked mean rates Q and volumes V in Supplementary Figure S2. We supplied the first pair V₀,Q₀ and each subsequent volume. Time here is the ratio V/Q. It differs from the 5–95% interval in Figure 5. The device’s handling of pauses is unknown.",
        )
        + p(
            f"주 분석은 무손실 여성 패널 {primary['lines']}개 선의 후속 {primary['targets']}점이다. 보조 분석은 남성 패널 JPEG에서 판독 가능한 선 {secondary['lines']}개를 골랐고 후속 {secondary['targets']}점이 있다. 한 선 안에서 평균한 뒤 각 선에 같은 가중치를 주었다.",
            f"Primary data comprise {primary['targets']} later points on {primary['lines']} lines in lossless female panels. The secondary set has {secondary['targets']} later points on {secondary['lines']} legible lines selected in JPEG male panels. We averaged within each line, then equally across lines.",
        )
        + table(
            [t("모형", "Model"), t("주 · 초", "Main · s"), "mL/s", t("보조 · 초", "Other · s"), "mL/s"],
            [[label] + rate_row(key, primary) + rate_row(key, secondary) for key, label in methods],
            t(
                "표 2. 환산 시간과 평균 유량의 평균 절대 오차. 각 쌍에서 왼쪽은 시간, 오른쪽은 유량이다.",
                "Table 2. MAE for implied time (left of each pair) and rate (right).",
            ),
        )
        + p(
            "현재 모형은 V/11.47을 쓴다. 그 아래 네 행은 첫 시간에 (V/V₀)의 거듭제곱을 곱했다. 지수는 차례로 0, 1, ½, 학습값이다. 학습할 때는 해당 선 전체를 빼고 나머지 선의 로그 변화에 원점을 지나는 직선을 맞췄다.",
            "The current rule uses V/11.47. The next four multiply initial time by a power of V/V₀. Exponents are 0, 1, ½ and a fitted value. The fit omits the whole test line and regresses log changes through the origin on the remaining lines.",
        )
        + p(
            f"제곱근식이 첫 시간보다 나은 선은 주 분석 {primary['lines_improved']}/{primary['lines']}, 보조 분석 {secondary['lines_improved']}/{secondary['lines']}였다. 점마다 1픽셀까지 오차를 허용하면 두 식의 시간 오차 차이는 각각 {bounds_text('female')}초, {bounds_text('male')}초 범위에 든다.",
            f"The root rule improved on first time for {primary['lines_improved']}/{primary['lines']} and {secondary['lines_improved']}/{secondary['lines']} lines respectively. Allowing up to a pixel error per marker bounded root minus first-time MAE within {bounds_text('female')} s and {bounds_text('male')} s.",
        )
        + p(
            "주 분석에서 제곱근식은 첫 유량 유지보다 시간 오차가 작았지만 유량 오차는 컸다. 시뮬레이터가 무엇을 정확히 맞추려는지 먼저 정해야 한다.",
            "In the primary data the root rule beat keeping the initial rate on time error but lost on rate error. Which quantity matters for playback must be specified in advance.",
        )
        + p(
            "개별 선의 독립성과 기록의 완전성은 확인할 수 없다. 두 패널의 차이로 성별 효과를 추론할 수 없다.",
            "Line independence and record completeness are unknown. The panel difference cannot establish a sex effect.",
            "note",
        ),
    )

    cells = [pair[k]["rules"] for k in ("female", "male")]
    root = cells[0]["root"]
    ref = cells[0]["rate"]

    def log_error(v):
        return num(v["log_mae"], 3)

    fourth = page(
        4,
        t("짝짓기", "Pairing"),
        title("부피와 유량의 짝을 바꾸면", "What if we reassign the rate changes?")
        + p(
            "V/Q에는 입력 V가 들어간다. 앞선 결과를 본 뒤 같은 선에서 처음 두 점의 유량 변화만 따로 확인했다. 부피가 주어지면 유량과 환산 시간의 절대 로그 오차는 수학적으로 같다. 한 결과를 두 번 셀 수 없다.",
            "V/Q contains the input V. After seeing the earlier results, we examined rate changes between the first two points on each line. Given V, absolute log errors for rate and implied time are identical. They count as one result.",
        )
        + p(
            "제곱근식은 유량의 로그 변화가 부피 로그 변화의 절반이라고 본다. 각 패널 안의 실제 짝을 가능한 모든 재배열과 비교했다. 모든 n²쌍의 평균은 모든 순열의 평균과 같다.",
            "The root rule predicts half the log change in volume as the log change in rate. We compared the plotted matches against all reassignments within each selection. The mean over all n² pairs equals the mean across permutations.",
        )
        + matched(t, pair)
        + p(
            f"주 분석에서 실제 짝의 오차 {log_error(root)}는 재배열 평균 {num(root['pairing']['mean'], 3)}보다 작았다. 첫 유량을 유지한 오차는 {log_error(ref)}로 더 작았다. 선을 하나씩 제외하면 후자의 우열이 바뀐다. 위 구간은 신뢰구간이 아니다.",
            f"In primary data, paired error ({log_error(root)}) was lower than the assignment mean ({num(root['pairing']['mean'], 3)}). Keeping the first rate did slightly better ({log_error(ref)}). Omitting one line could reverse the latter ranking. The ranges are not confidence intervals.",
        )
        + p(
            f"보조 분석의 첫 유량, 제곱근, 첫 시간 오차는 각각 {log_error(cells[1]['rate'])}, {log_error(cells[1]['root'])}, {log_error(cells[1]['time'])}였다. 선을 하나씩 보류해 학습한 유량 지수는 주 분석과 보조 분석에서 평균 오차 {log_error(cells[0]['fit'])}, {log_error(cells[1]['fit'])}를 냈다.",
            f"In the secondary set, keeping rate, the root rule and keeping time scored {log_error(cells[1]['rate'])}, {log_error(cells[1]['root'])} and {log_error(cells[1]['time'])}. Fitting a rate exponent on other lines gave {log_error(cells[0]['fit'])} and {log_error(cells[1]['fit'])} in the two sets respectively.",
        )
        + p(
            "다음 검증에는 독립적인 시작·종료 시각과 새로운 사람·기관이 필요하다. 이 연구는 포도당 배설량이나 개인의 신장 기능을 검증하지 않았다.",
            "A new test needs independent timestamps, people and sites. This analysis provides no validation of glucose excretion or individual renal function.",
            "note",
        )
        + '<div class="sources"><p><a href="https://doi.org/10.3390/jcm13102857">Almas F, Dasdelen MF, Seyhan Z et al. J Clin Med 2024, 13, 2857</a>. '
        + t("그림 5와 S2를 수치화하고 재분석했다.", "Figures 5 and S2 digitized and reanalyzed.")
        + ' © Authors · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></p><p>'
        + " · ".join(
            resource(rev, file, ko, en)
            for rev, file, ko, en in (
                ("48fe5c7f", "VOID_CURVE_PROTOCOL.md", "첫 계획", "Plan"),
                ("6aa863ed", "VOID_REPEAT_PROTOCOL.md", "판독 기준", "Selection"),
                ("0f440a38", "VOID_RATE_PAIRING_PROTOCOL.md", "추가 계획", "Extension"),
                ("526d44b8", "VOID_CURVE.md", "곡선", "Curves"),
                ("4da6c2fe", "VOID_REPEAT.md", "보정", "Calibration"),
                ("fda19bc5", "VOID_RATE_PAIRING.md", "짝짓기", "Pairs"),
            )
        )
        + '</p></div><div class="actions"><a href="../#world/void">'
        + t("3D 방광 단면", "3D bladder")
        + "</a>"
        + '<a href="../#world/response">'
        + t("전신 반응", "Body response")
        + "</a></div>",
    )
    return f'<article lang="{lang}">' + first + second + third + fourth + "</article>"


def render():
    data = load()
    start = head("배출량과 시간 · Voided volume and duration")
    start = start.replace("10.8pt", "12.3pt").replace("11.4pt", "13.3pt")
    start = start.replace(
        "</style>",
        """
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
