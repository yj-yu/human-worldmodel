"""Rebuild the offline Korean and English foot pressure path manuscript."""

from __future__ import annotations

import argparse
import hashlib
import json
from statistics import fmean
from pathlib import Path

if __package__:
    from .study_layout import head, num, table
else:
    from study_layout import head, num, table

HERE = Path(__file__).resolve().parent
PAPER = HERE.parents[1] / "docs/research/pressure.html"

REVISION = "899358df254dfcc2b472cd1585f0199bef9d2dfd"
ROOT = "https://github.com/yj-yu/human-worldmodel/blob/"
SIZES = ("1", "2", "3", "5", "8")
SIDES = ("R", "L")
METHODS = ("mean", "copy", "half", "full", "fixed", "adaptive")
DIGESTS = {
    "path_results": "05456cadc12f5bca14371d497808e621e01b420d0488d8645878b2677ec45820",
    "path_model": "e9df16fbe336941fe039268873631ebedc8bfe2f71512b3e53317ccbab1ad5c8",
    "transfer_results": "0497638e16091075c214e0f9b779c4fbf98c092b6cd23baf12d35de37bb6d6e8",
    "audit_results": "2790b82d6eb4bb503038082b2b0db02fc281237cf29d8b3e62b240ce6de27674",
    "repeat_model": "744be9c599025e3e05d57bcfaca2864ca8ac60e44557529158a5601001773712",
    "repeat_results": "e9fc01fd56a893306eb4c2f3a66472fc7affc0a324139cabbced5a3f8d5a9d0a",
}


def load():
    out = {}
    for name, digest in DIGESTS.items():
        raw = (HERE / f"sole_{name}.json").read_bytes()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError(f"Review text, tables and figures for {name}.")
        out[name] = json.loads(raw)
    return out


def interval(row):
    return num(row["delta"]) + " [" + ", ".join(map(num, row["interval"])) + "]"


def overall(group, method):
    return fmean(group["budgets"][k]["models"][method]["expected"] for k in SIZES)


def lineplot(label, domain, ylabels, series, xlabel):
    def xy(x, y):
        px = 39 + (x - domain[0]) * 289 / (domain[-1] - domain[0])
        py = 155 - (y - ylabels[0]) * 123 / (ylabels[-1] - ylabels[0])
        return f"{px:.2f}", f"{py:.2f}"

    parts = [
        f'<svg role="img" aria-label="{label}" viewBox="0 0 348 201"><text class="axis" x="2" y="14">{label}</text>'
    ]
    for v in ylabels:
        _, y = xy(domain[0], v)
        cls = "origin" if v == 0 else "grid"
        parts.append(
            f'<path class="{cls}" fill="none" d="M39 {y}H328"/><text x="31" y="{y}" dy="4" text-anchor="end">{num(v, 0)}</text>'
        )
    for v in domain:
        x, _ = xy(v, 0)
        parts.append(f'<text x="{x}" y="173" text-anchor="middle">{v}</text>')
    for i, points in enumerate(series):
        coords = [xy(*pair) for pair in points]
        path = "M" + "L".join(f"{x} {y}" for x, y in coords)
        cls = ("slow", "usual")[i]
        parts.append(f'<path class="trace {cls}" d="{path}"/>')
        for x, y in coords if len(coords) <= 5 else [coords[len(coords) // 2]]:
            parts.append(f'<circle class="{cls}" cx="{x}" cy="{y}" r="3.3"/>')
    parts.append(f'<text x="184" y="194" text-anchor="middle">{xlabel}</text></svg>')
    return "".join(parts)


def plots(keys, content, caption):
    return f'<figure><div class="legend"><span>{keys[0]}</span><span>{keys[1]}</span></div><div class="plots">{"".join(content)}</div><figcaption>{caption}</figcaption></figure>'


def forest(t, rows):
    def x(v):
        return 147 + (v + 4) * 60

    parts = [
        f'<svg class="forest" role="img" aria-label="{t("학습식과 평균의 오차 차이와 95% 구간", "Fitted minus mean error with 95% intervals")}" viewBox="0 0 576 155">'
    ]
    for v in range(-4, 1):
        cls = "origin" if v == 0 else "grid"
        parts.append(
            f'<path class="{cls}" fill="none" d="M{x(v)} 3V125"/><text x="{x(v)}" y="145" text-anchor="middle">{num(v, 0)}</text>'
        )
    for j, (name, row) in enumerate(rows):
        y = 18 + j * 30
        lo, hi = map(x, row["interval"])
        cls = "slow" if j < 2 else "usual"
        parts.append(
            f'<text x="0" y="{y + 5}">{name}</text><g class="{cls}"><path class="ci" d="M{lo} {y}H{hi}"/><path class="end" d="M{lo} {y - 5}v10M{hi} {y - 5}v10"/><circle cx="{x(row["delta"])}" cy="{y}" r="5"/></g><text x="406" y="{y + 5}">{interval(row)}</text>'
        )
    return "".join(parts) + "</svg>"


def explorer(test, lang, t):
    names = t(
        ("집단 평균", "그대로", "절반", "전부", "고정식", "횟수별"),
        ("Mean", "Copy", "Half", "Full", "Fixed", "By count"),
    )

    def radios(key, options):
        inputs = []
        controls = []
        for i, (val, caption) in enumerate(options):
            uid = f"{lang}-{key}-{val}"
            inputs.append(
                f'<input type="radio" name="{lang}-{key}" id="{uid}" {"checked" if i == 0 else ""}>'
            )
            controls.append(f'<label for="{uid}">{caption}</label>')
        return "".join(inputs), '<div class="choices">' + "".join(controls) + "</div>"

    sides = (("R", t("오른발", "Right")), ("L", t("왼발", "Left")))
    inp1, controls1 = radios("side", sides)
    inp2, controls2 = radios("count", [(k, k + t("회", " pass" if k == "1" else " passes")) for k in SIZES])
    parts = []
    for side, caption in sides:
        group = test[side]
        for k in SIZES:
            sample = group["budgets"][k]
            panel = table(
                [
                    t("규칙", "Rule"),
                    "D",
                    t("표집항", "Sample"),
                    t("기대 오차²", "E[loss]"),
                    t("개인별 √", "Mean √"),
                ],
                [
                    [
                        name,
                        *[
                            num(sample["models"][method][key])
                            for key in ("allMean", "sampling", "expected", "meanRoot")
                        ],
                    ]
                    for name, method in zip(names, METHODS, strict=True)
                ],
                f"{caption} · k = {k} · n = {group['people']}",
            )
            note = t("횟수별 − 고정식", "By count − fixed") + " · " + interval(sample["adaptiveMinusFixed"])
            parts.append(f'<div class="panel {side} c{k}">{panel}<p class="caption">{note}</p></div>')
    return f'<div class="explorer">{inp1}{inp2}{controls1}{controls2}{"".join(parts)}</div>'


def edition(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    def h(ko, en):
        return "<h2>" + t(ko, en) + "</h2>"

    def p(ko, en, css=""):
        return f'<p class="{css}">{t(ko, en)}</p>'

    def link(href, ko, en):
        return f'<a href="{href}">{t(ko, en)}</a>'

    def resource(path, ko, en, rev=REVISION):
        return link(ROOT + rev + "/tools/evidence/" + path, ko, en)

    def page(i, label, *items):
        return f"""<section>
<div class="folio"><span>{t("연구 초안 31 · 동료 심사 전", "Research draft 31 · Before peer review")}</span><span>{label}</span></div>
{chr(10).join(items)}
<footer><span>Human Worldmodel · Pressure paths</span><span>{i} / 8</span></footer></section>"""

    source, held, external, audit = (
        data["path_model"]["sides"],
        data["path_results"],
        data["transfer_results"],
        data["audit_results"],
    )
    train, test = (
        data["repeat_model"]["parameters"]["screened"],
        data["repeat_results"]["scores"]["screened"],
    )
    curves = held["curves"]

    def fast(res, side):
        return res["scores"][side]["main"]

    def loss(res, side, method):
        return fast(res, side)["errors"][method]["loss"]

    def reduction(res):
        return num(100 * (1 - loss(res, "R", "fit") / loss(res, "R", "mean")), 1)

    def scores(res):
        return " → ".join(num(loss(res, "R", m)) for m in ("mean", "fit"))

    def n(a, b):
        return t(f"{a}명", f"n = {a}") + " · " + " / ".join(str(x) for x in b)

    def right_curves(name):
        return [list(enumerate(curves["RC" + k][name][0], 10)) for k in ("4", "5")]

    phase = t("발을 디딘 시간 (%)", "Stance (%)")
    domains = range(10, 91, 20)
    mid = " → ".join(num(curves["RC" + k]["forward"][0][40]) + "%" for k in ("4", "5"))
    first = page(
        1,
        t("핵심 결과", "Findings"),
        "<h1>"
        + t(
            "평소 걸음으로 다른 속도의 압력중심 경로를 예측할 수 있을까?",
            "Can a comfortable walk predict the pressure path at a different pace?",
        )
        + "</h1>",
        p(
            "같은 날 걸은 두 속도의 기록을 짝지었다. 룩셈부르크에서 구한 식에 브라질 참여자의 평소 걸음을 넣자 빠른 걸음의 오차가 줄었다. 한편 평소 궤적을 그대로 써도 오른발 평균 오차는 더 작았다.",
            "We paired two walks from the same visit. Adding each Brazilian participant’s comfortable walk to a model trained in Luxembourg reduced error at a fast pace. On the right, copying the comfortable path gave a still lower mean error.",
            "lead",
        ),
        h("속도가 빨라지면 어디가 달라지나", "What changes with pace?"),
        plots(
            (t("평소", "Comfortable"), t("빠르게", "Fast")),
            [
                lineplot(
                    t("전방 · 기준 길이의 %", "Forward · % span"),
                    domains,
                    range(0, 121, 30),
                    right_curves("forward"),
                    phase,
                ),
                lineplot(
                    t("안쪽 · 기준 길이의 %", "Medial · % span"),
                    domains,
                    range(-6, 5, 2),
                    right_curves("medial"),
                    phase,
                ),
            ],
            t(
                f"그림 1. 룩셈부르크 오른발 집단 평균. 평소 {curves['RC4']['people']}명, 빠르게 {curves['RC5']['people']}명으로 두 집단은 일부 겹친다. 접지 중간의 전방 위치는 {mid}였다. 음의 안쪽 값은 바깥쪽이다.",
                f"Figure 1. Right-foot means in Luxembourg. The groups overlap ({curves['RC4']['people']} comfortable, {curves['RC5']['people']} fast). At midstance the forward position was {mid}. Negative medial values point outward.",
            ),
        ),
        h("오른발을 기준으로 한 세 가지 검증", "Three tests on the primary right side"),
        p(
            f"① 룩셈부르크에서 매번 한 명을 빼고 학습했다. 빠른 걸음 평균에 그 사람의 평소 편차를 일부 더하자 오차가 {scores(held)}로 {reduction(held)}% 줄었다.",
            f"1. Leaving each person out of training in Luxembourg, adding a fraction of their comfortable deviation cut fast-path error by {reduction(held)}% ({scores(held)}).",
        ),
        p(
            f"② 식을 고정해 브라질 42명에 적용했다. 오차는 {scores(external)}로 {reduction(external)}% 줄었다. 평소 궤적을 그대로 쓰면 {num(loss(external, 'R', 'copy'))}였다.",
            f"2. With no recalibration in 42 Brazilian walkers, error fell by {reduction(external)}% ({scores(external)}). Copying the comfortable walk scored {num(loss(external, 'R', 'copy'))}.",
        ),
        p(
            "③ 더 느린 걸음을 별도로 평가했다. 평소 보행의 기록 횟수에 따라 가중치를 바꾸면 학습한 고정식보다 평균 제곱오차가 작았다. 편차의 절반만 더하는 규칙이 더 낮았다.",
            "3. For slower walks, adapting the weight to the number of passes beat the fitted constant on expected squared error. A fixed half weight did better still.",
        ),
        '<div class="actions">'
        + link("../#world/motion/foot/right", "3D에서 접지 보기 ↗", "Explore stance in 3D ↗")
        + link("../#world/motion/foot/left", "왼발 보기 ↗", "Left foot ↗")
        + "</div>",
    )
    cohorts = []
    for code, group, target in [
        ("LU", held, t("빠름", "Fast")),
        ("BR", external, t("빠름", "Fast")),
        ("LU", train, t("느림", "Slow")),
        ("BR", test, t("느림", "Slow")),
    ]:

        def cell(side, group=group):
            a = fast(group, side) if "scores" in group else group[side]
            return n(a["people"], a["passes"])

        cohorts.append([code + " · " + target, cell("R"), cell("L")])
    second = page(
        2,
        t("자료와 방법", "Design"),
        h("맨발로 걸은 두 연구의 기록", "Two barefoot overground studies"),
        p(
            "룩셈부르크(LU)의 공개 연구는 무증상 성인 50명을, 브라질(BR)은 젊은 성인 24명과 나이 든 성인 18명을 포함한다 [1, 2]. 두 곳 모두 같은 방문 안에서 속도를 바꿨다. 양발과 과제 사이에 같은 사람이 반복해서 등장한다.",
            "The Luxembourg release (LU) enrolled 50 asymptomatic adults. Brazil (BR) included 24 younger and 18 older adults [1, 2]. Each site recorded several speeds within a visit. Feet and tasks share people.",
        ),
        table(
            [t("자료와 목표", "Site and target"), t("오른발", "Right"), t("왼발", "Left")],
            cohorts,
            t(
                "표 1. 짝을 이룬 사람 수와 통과 횟수(평소 / 목표)",
                "Table 1. Paired people and passes (comfortable / target)",
            ),
        ),
        p(
            "평소 속도는 스스로 정했다. LU의 빠른 조건은 C5, 느린 조건은 메트로놈에 맞춘 C3(0.8–1.2 m/s)다. BR의 목표는 평소보다 30% 빠르게 또는 느리게였다. 한 번 통과할 때 한 발이 여러 번 닿을 수 있다. 같은 발의 유효 접지를 통과별로 평균하고, 사람별로 통과에 같은 무게를 줬다.",
            "Comfortable pace was self-selected. LU used fast C5 and metronome-paced C3 (0.8–1.2 m/s). BR targeted 30% above or below usual. Multiple contacts can occur per pass. We averaged eligible contacts within foot and pass, then weighted passes equally within person.",
        ),
        p(
            f"판정 범위와 탈락 사유는 부록 자료에 공개했다. BR 오른발의 실제 평균 속도는 빠른 과제에서 {' → '.join(map(num, fast(external, 'R')['speed']))} km/h, 느린 과제에서 {' → '.join(map(num, test['R']['speed']))} km/h였다.",
            f"The linked analysis files give screening thresholds and counts. Observed BR right-foot mean speeds were {' → '.join(map(num, fast(external, 'R')['speed']))} km/h for the fast task and {' → '.join(map(num, test['R']['speed']))} km/h for the slow task.",
            "caption",
        ),
        h("한 발의 기준 좌표", "A fixed frame under each foot"),
        p(
            "LU는 힘판의 수직력과 모멘트로 국소 좌표 (−Mᵧ/Fz, Mₓ/Fz)를 구해 실험실 좌표로 옮겼다. BR은 제공된 힘판 위치를 썼다. 뒤꿈치에서 첫째와 다섯째 발허리뼈 머리의 중점까지를 100으로 둔다. 발가락은 그보다 앞이라 100을 넘을 수 있다.",
            "We transformed local plate coordinates (−Mᵧ/Fz, Mₓ/Fz) into the lab frame for LU and used the supplied plate positions for BR. The heel to the midpoint of the first and fifth metatarsal heads spans 100 units. Values can exceed 100 toward the toes.",
        ),
        p(
            "접지 20–40%에 평균한 표지점으로 전방과 안쪽 축을 고정했다. 접지 10–90% 사이 81개 시점에서 수직력이 모두 50 N 이상이어야 한다. 양쪽 접지 경계를 알고 계산하므로 남은 접지 시간을 예측하지 않는다.",
            "Marker averages over 20–40% of stance fix forward and medial axes. All 81 samples from 10 to 90% of stance required at least 50 N vertically. Both contact boundaries are known. Time to toe-off is outside the prediction task.",
        ),
        h("예측에 들어가는 정보", "Model inputs"),
        '<div class="formula"><b>ŷ(t) = ȳ(t) + a [x(t) − x̄(t)]</b></div>',
        p(
            "x는 한 사람의 평소 궤적이다. 위에 선이 있는 값은 학습 집단의 평소(x̄)와 목표(ȳ) 궤적이다. 두 축과 모든 시점의 제곱거리를 합해 최소화하는 계수 a 하나를 발마다 0과 1 사이에서 구했다. a가 1이어도 두 집단 평균의 차이가 남아 그대로 복사한 결과와 다르다.",
            "Here x is one person’s comfortable path. The bars give training means at comfortable (x̄) and target (ȳ) paces. We minimized summed squared distance across axes and phases with one weight a per foot in [0, 1]. Even at a = 1 the difference in training means shifts the input.",
        ),
    )
    models = ("mean", "fit", "half", "full", "copy", "shift", "shape", "both")
    names = t(
        ("목표 평균", "학습식", "절반", "전부", "그대로", "평균 위치만", "변화만", "분리 학습"),
        ("Target mean", "Fitted", "Half", "Full", "Copy", "Offset only", "Shape only", "Separate"),
    )
    rows = [
        [name, *[num(loss(group, side, m)) for group in (held, external) for side in SIDES]]
        for m, name in zip(models, names, strict=True)
    ]
    labs = [(t("룩셈부르크", "Luxembourg"), held), (t("브라질", "Brazil"), external)]
    contrasts = [
        (f"{site} · {side}", fast(group, side)["errors"]["fit"]) for site, group in labs for side in SIDES
    ]
    deltas = [(key, row.get("vsMean", row)) for key, row in contrasts]
    e = fast(held, "R")["errors"]
    offset = 100 * (e["mean"]["offsetMse"] - e["fit"]["offsetMse"]) / (e["mean"]["mse"] - e["fit"]["mse"])
    third = page(
        3,
        t("빠른 걸음", "Fast walks"),
        h("다른 사람과 다른 실험실에서의 오차", "Holding out people and a laboratory"),
        p(
            f"LU에서는 평가받는 사람을 매번 제외하고 평균과 계수를 다시 구했다. BR 평가에는 LU 전체 짝으로 얻은 오른발 {num(source['R']['alpha'], 3)}, 왼발 {num(source['L']['alpha'], 3)}과 평균을 고정했다. BR의 속도나 위상에 맞춰 보정하지 않았다.",
            f"In LU each walker was held out when estimating means and weights. For BR we froze the means and weights from all LU pairs ({num(source['R']['alpha'], 3)} right, {num(source['L']['alpha'], 3)} left). There was no BR calibration for pace or phase.",
        ),
        table(
            [t("규칙", "Rule"), "LU · R", "LU · L", "BR · R", "BR · L"],
            rows,
            t(
                "표 2. 사람별 거리 오차(RMS)의 평균 · 기준 길이의 %p",
                "Table 2. Mean individual root mean square distance · span points",
            ),
        ),
        p(
            "시점마다 두 축의 오차를 각각 제곱한 뒤 더했다. 이 값의 시간 평균에 제곱근을 취한 다음 참여자끼리 평균했다. ‘그대로’는 속도 차이를 무시하고 평소 궤적을 그대로 예측값으로 쓴다.",
            "At each phase we summed squared errors over the two axes. We averaged over phase, took the square root, then averaged across people. Copy uses the comfortable path with no change for speed.",
            "caption",
        ),
        "<figure>"
        + forest(t, deltas)
        + "<figcaption>"
        + t(
            "그림 2. 학습식 − 목표 평균. 음수일수록 학습식에 유리하다. 사람 단위의 짝 부트스트랩 95% 구간이다. LU에서는 2,000회 재학습했고 BR에서는 식을 고정해 10,000회 재표집했다.",
            "Figure 2. Fitted minus target mean. Negative favours fitting. Paired participant bootstrap 95% intervals use 2,000 refits in LU and 10,000 draws conditional on the model in BR.",
        )
        + "</figcaption></figure>",
        h("평균 위치를 빼고 나면", "Removing the mean position"),
        p(
            f"평소 편차를 시간 평균과 나머지 변화로 나눴다. LU 오른발 학습식에서 제곱오차 감소량의 {num(offset, 1)}%가 시간 평균에 해당했다. 변화 성분만 넣어 다시 학습해도 오차가 {num(e['mean']['loss'])}에서 {num(e['shape']['loss'])}로 줄었다.",
            f"Splitting comfortable deviations into a constant offset and a varying shape, {num(offset, 1)}% of the drop in LU right squared error came from the offset component of the fitted errors. Refitting with shape alone reduced root error from {num(e['mean']['loss'])} to {num(e['shape']['loss'])}.",
        ),
        p(
            "표지점 방향과 기준 길이도 궤적 모양에 영향을 준다. 같은 날의 짝을 잘 맞혔다는 사실만으로 시간이 지나도 유지되는 운동 특성이라고 결론낼 수 없다.",
            "Marker rotation and span affect even the centred shape. A useful same-day pairing need not reflect a persistent motor characteristic.",
        ),
    )

    def by_size(s):
        a = audit["scores"][s]["all"]["repeat"]
        return lineplot(
            t("오른발" if s == "R" else "왼발", "Right" if s == "R" else "Left") + f" · n = {a['people']}",
            [int(k) for k in SIZES],
            range(5, 10),
            [[(int(k), a["bySize"][k][method][0]) for k in SIZES] for method in ("fit", "copy")],
            t("평소 통과 횟수", "Comfortable passes"),
        )

    checks = [
        ("all", t("원안", "Original")),
        ("screen", t("표시한 접지 제외", "Omit flagged")),
        ("median", t("중앙값", "Median")),
    ]
    diffs = [interval(audit["scores"][s]["all"]["fitMinusCopy"]) for s in SIDES]
    total = sum(sum(v.values()) for v in audit["screens"].values())
    flagged = sum(v.get("otherInside", 0) for v in audit["screens"].values())
    fourth = page(
        4,
        t("사후 점검", "Post hoc audit"),
        h("유난히 큰 오차는 어디서 왔나", "Investigating large errors"),
        p(
            f"브라질의 왼발 학습식 오차는 {num(loss(external, 'L', 'fit'))}였지만, 모든 사람을 평균한 뒤 제곱근을 취하면 {num(fast(external, 'L')['errors']['fit']['mse'] ** 0.5)}였다. 접지 20–40%에서 전방 중앙값이 −50~200 밖이거나 안쪽 중앙값의 절댓값이 60을 넘는 접지를 점검했다.",
            f"Left fitted error in BR was {num(loss(external, 'L', 'fit'))}. Taking the root after pooling people gave {num(fast(external, 'L')['errors']['fit']['mse'] ** 0.5)}. We flagged contacts with a median forward coordinate outside −50 to 200 or absolute median medial coordinate above 60 over 20–40% stance.",
        ),
        p(
            f"{total:,}건 중 {flagged}건이 벗어났다. 같은 시각에 반대편 발을 기준으로 잡으면 모두 범위 안이었다. 발 배정과 시각, 표지점 중 어느 것이 원인인지 알 수 없어 좌우를 바꾸지 않았다.",
            f"{flagged} of {total:,} fell outside. At the same times all passed using the opposite foot’s markers. Assignment, timing and markers remain possible explanations. We retained the assigned sides.",
        ),
        table(
            [
                t("처리", "Analysis"),
                t("우 학습", "R fit"),
                t("우 그대로", "R copy"),
                t("좌 학습", "L fit"),
                t("좌 그대로", "L copy"),
            ],
            [
                [
                    name,
                    *[
                        num(audit["scores"][s][test_name]["loss"][m])
                        for s in SIDES
                        for m in ("fit", "copy")
                    ],
                ]
                for test_name, name in checks
            ],
            t(
                "표 3. 빠른 걸음의 평균 거리 오차 · 브라질 42명",
                "Table 3. Fast-path error in 42 Brazilian walkers",
            ),
        ),
        p(
            f"학습식 − 그대로의 95% 구간은 원안에서 오른발 {diffs[0]}, 왼발 {diffs[1]}였다. 각 시점에 여러 통과의 중앙값을 쓰면 입력과 평가 대상이 함께 바뀐다.",
            f"Post hoc fitted minus copy differences with 95% intervals were {diffs[0]} right and {diffs[1]} left on the original sample. Medians across passes change both input and target.",
            "caption",
        ),
        h("평소 기록을 더 모으면", "Adding comfortable passes"),
        plots(
            (t("학습식", "Fitted"), t("그대로", "Copy")),
            [by_size(s) for s in SIDES],
            t(
                "그림 3. 세로축은 평균 거리 오차다. 평소 8회 이상인 사람만 남기고 각자 무작위로 순서를 1,000번 섞어 앞에서 k회씩 뽑았다. 빠른 목표는 매번 그 사람의 모든 유효 기록으로 고정했다.",
                "Figure 3. Mean root error among walkers with at least eight comfortable passes. We used nested prefixes of 1,000 permutations per person and kept the fast target at each person’s all-pass average.",
            ),
        ),
        p(
            "평소 기록이 많아지면 그대로 쓰는 쪽이 따라잡았다. 이 교차점은 일부 참여자의 기존 기록에 국한된다. 한 번만 걸은 입력과 한 번만 걸은 목표를 비교하는 경우와도 다르다.",
            "Copy caught up as the input grew. This crossing depends on a subset of recorded walks. It differs from testing a single comfortable input against a single fast target.",
        ),
    )
    fifth = page(
        5,
        t("느린 걸음의 설계", "Slower target"),
        h("평소 기록 횟수에 따라 얼마나 반영할까?", "How much should a longer series count?"),
        p(
            "빠른 걸음 분석 뒤 새로 정한 계획이다. 브라질의 평소 걸음과 참여자 정보는 이미 봤다. 느린 궤적과 오차를 계산하기 전에 LU의 두 식을 고정했다. 이번에는 양쪽 자료에 앞의 위치 점검을 적용해 범위를 벗어난 접지를 제외했다.",
            "We planned this follow-up after the fast-walk analysis. We had seen BR comfortable walks and metadata. Both LU models were frozen before we calculated BR slow paths or losses. The preceding geometry screen now applied at both sites.",
        ),
        table(
            [t("발", "Foot"), "B", "W", "C", "V", t("평소 → 느림", "Pace · km/h")],
            [
                [
                    side,
                    *[num(train[side][k]) for k in ("B", "W", "C", "V")],
                    " → ".join(map(num, train[side]["speed"])),
                ]
                for side in SIDES
            ],
            t(
                "표 4. 룩셈부르크의 분산과 공분산 · 속도는 km/h",
                "Table 4. Variance and covariance in Luxembourg",
            ),
        ),
        p(
            "B는 평소 개인 평균 간의 분산, W는 개인별 자유도로 가중한 평소 기록 내 분산, C는 평소와 느린 개인 평균 간의 공분산이다. 두 좌표의 곱을 합하고 81개 시점에 대해 평균한 내적을 썼다. m은 학습 참여자의 평소 통과 횟수다.",
            "B is the between-person variance of comfortable means, W the pooled within-person variance weighted by degrees of freedom, C the between-pace covariance of means. The inner product sums over both axes and averages over 81 instants. Each training person contributes m comfortable passes.",
        ),
        '<div class="formula"><b>V = max(0, B − W · mean(1/m))</b><br><b>a = C/B　 ·　 a(k) = C/(V + W/k)</b></div>',
        p(
            "가중치는 [0, 1]로 자른다. V는 평소 개인 평균에 들어간 표집 변동을 뺀 추정치다. 횟수별 식은 서로 독립적이고 분산이 공통인 가산 오차와 기록 횟수에 따른 선택 효과가 없다는 가정에 의존한다.",
            "Weights are clipped to [0, 1]. V subtracts estimated sampling noise from B. The count rule assumes independent additive errors with common variance and noninformative repeat counts.",
        ),
        table(
            [t("발", "Foot"), t("고정", "Fixed"), *SIZES],
            [
                [s, num(train[s]["fixed"], 3), *[num(train[s]["adaptive"][k], 3) for k in SIZES]]
                for s in SIDES
            ],
            t(
                "표 5. 고정 가중치와 k회 평균에 적용하는 가중치",
                "Table 5. Fixed and count-specific weights for k passes",
            ),
        ),
        h("같은 기록에서 k회를 고를 때", "Drawing k passes from the same records"),
        '<div class="formula"><b>R(k) = D + a² (1/k − 1/M) s²</b></div>',
        p(
            "한 사람의 평소 M회 전체 평균에 해당 계수를 적용한 제곱오차가 D, 통과별 표본분산이 s²이다. 중복 없이 균등하게 고른 k회의 평균은 전체 평균에 대해 불편이므로 교차항이 사라진다. 횟수별 식은 D와 a가 모두 k에 따라 달라진다.",
            "For each person D is squared loss at the full comfortable mean using the chosen weight, and s² is sample variance across M passes. A uniform k-subset without replacement gives an unbiased estimate of the recorded mean, so the cross term vanishes. Both D and a can vary with k.",
        ),
        p(
            "기록 사이에 상관이 있어도 이 유한 집합에서의 기댓값은 정확하다. 이후에 연속으로 k회 걸었을 때의 오차를 보장하지 않는다.",
            "The expectation is exact on this finite set even with correlated passes. Future consecutive walks need separate validation.",
            "caption",
        ),
    )
    r, left = test["R"], test["L"]
    sixth = page(
        6,
        t("느린 걸음의 결과", "Slow-walk results"),
        h("횟수와 발을 바꿔 오차 비교하기", "Comparing errors by foot and count"),
        p(
            "BR에서 평소 기록이 8회 이상인 사람을 발별로 고정하고, 각 사람의 느린 통과 전체를 평균해 목표로 썼다. 주 비교는 오른발의 다섯 가지 k에 같은 비중을 둔 횟수별 식과 고정식의 차이다.",
            "In BR we fixed the sample per foot at eight or more comfortable passes and targeted each person’s average over all slower passes. The primary contrast gives equal weight to five counts on the right.",
        ),
        explorer(test, lang, t),
        p(
            "표 6. D와 표집항의 합이 기대 제곱오차(%p²)다. 마지막 열은 각자 제곱근을 먼저 취한 평균(%p)으로 1,000회 순서를 섞어 추정했다. 차이는 제곱오차와 사람 단위 95% 구간이다.",
            "Table 6. D plus the sampling term gives expected squared error (span points²). The last column averages individual root errors (points) over 1,000 permutations. Differences and 95% participant intervals use squared error.",
            "caption",
        ),
        table(
            [
                "k",
                t("우 고정", "R fixed"),
                t("우 횟수별", "R count"),
                t("우 절반", "R half"),
                t("좌 고정", "L fixed"),
                t("좌 횟수별", "L count"),
                t("좌 절반", "L half"),
            ],
            [
                [
                    k if k else t("평균", "Avg"),
                    *[
                        num(test[s]["budgets"][k]["models"][m]["expected"] if k else overall(test[s], m))
                        for s in SIDES
                        for m in ("fixed", "adaptive", "half")
                    ],
                ]
                for k in (*SIZES, None)
            ],
            t(
                "표 7. 모든 횟수의 기대 제곱오차 · 작을수록 유리",
                "Table 7. Expected squared errors at all counts · lower is better",
            ),
        ),
        p(
            f"오른발은 {r['people']}명 중 {r['overall']['improved']}명에서 횟수별 식이 고정식보다 나았다. 평균 차이는 {interval(r['overall'])}로 {num(-100 * r['overall']['delta'] / overall(r, 'fixed'))}% 줄었다. 왼발은 {left['overall']['improved']}/{left['people']}명, {interval(left['overall'])}였다.",
            f"The count rule improved on the fixed fit in {r['overall']['improved']}/{r['people']} right feet. The mean difference was {interval(r['overall'])}, a {num(-100 * r['overall']['delta'] / overall(r, 'fixed'))}% reduction. On the left it was {interval(left['overall'])} with {left['overall']['improved']}/{left['people']} improved.",
        ),
        p(
            "오른발의 이득은 1회와 2회에 집중됐다. 8회에서는 고정식이 앞섰고, 다섯 횟수의 평균은 절반 규칙이 가장 낮았다. 왼발에서는 절반 규칙의 평균이 더 높았다.",
            "Right-foot gains came from one and two passes. The fixed fit led at eight. Half had the lowest average on the right and a higher average than either fit on the left.",
            "note",
        ),
    )
    one = r["budgets"]["1"]["models"]
    original = data["repeat_results"]["scores"]["all"]
    seventh = page(
        7,
        t("해석과 한계", "Interpretation"),
        h("무엇을 최소화하려는가?", "Which error should matter?"),
        p(
            f"평소 걸음 한 번으로 느린 오른발 궤적을 예측할 때, 집단 평균과 횟수별 식의 제곱오차는 각각 {num(one['mean']['expected'])}, {num(one['adaptive']['expected'])}였다. 개인별로 먼저 제곱근을 취하면 {num(one['mean']['meanRoot'])}, {num(one['adaptive']['meanRoot'])}로 순서가 바뀐다.",
            f"With one comfortable pass, the slower right-foot squared error was {num(one['mean']['expected'])} for the population mean and {num(one['adaptive']['expected'])} for the count rule. Averaging individual roots instead gives {num(one['mean']['meanRoot'])} and {num(one['adaptive']['meanRoot'])}, reversing the ranking.",
            "lead",
        ),
        p(
            "제곱오차에는 유난히 큰 편차가 더 강하게 반영된다. 느린 걸음의 횟수별 규칙은 1회에서 8회로 갈수록 개인 편차를 더 많이 옮긴다. 오른발의 경우 기록이 적을 때 편차를 덜 옮기는 이득이 커서 다섯 횟수의 평균이 내려갔다.",
            "Squaring gives large deviations greater weight. The slower count rule transfers more of the personal deviation with eight passes than with one. On the right, downweighting noisy short series accounted for the average advantage over the fixed fit.",
        ),
        h("접지 선정과 불확실성", "Selection and uncertainty"),
        p(
            f"위치 점검을 빼면 느린 오른발의 평균 규칙 제곱오차가 {num(one['mean']['expected'])}에서 {num(overall(original['R'], 'mean'))}로 변했다. 횟수별 식과 고정식의 차이는 오른발 {interval(original['R']['overall'])}, 왼발 {interval(original['L']['overall'])}였다.",
            f"Without the position screen, slow right mean-rule squared error rose from {num(one['mean']['expected'])} to {num(overall(original['R'], 'mean'))}. Count minus fixed differences became {interval(original['R']['overall'])} right and {interval(original['L']['overall'])} left.",
        ),
        p(
            "느린 걸음은 참여자 10,000회 재표집에서 같은 사람의 규칙과 횟수를 묶어 두고 학습식은 고정했다. 양발과 여러 횟수의 부차 구간에는 다중 비교 보정을 하지 않았다. 두 실험실의 보행 지시, 장비와 표지점 배치도 달랐다.",
            "For slow walks we resampled participants 10,000 times with methods and counts paired and training fixed. Secondary intervals across feet and counts are unadjusted for multiplicity. Speed instructions, equipment and marker protocols differ between labs.",
        ),
        h("짝을 무작위로 바꾸면", "Permuting the pairings"),
        p(
            "빠른 걸음에서 평소 걸음의 주인을 무작위로 바꿔 비교했다. 어느 발에서도 평균 대비 학습식의 개선 폭이 원래 짝과 같거나 더 컸던 경우가 LU 2,000회와 BR 10,000회 중 한 번도 없었다. 체격, 속도, 표지점 위치도 사람을 구별하는 단서일 수 있다.",
            "After shuffling comfortable paths between people, none of 2,000 LU or 10,000 BR permutations on either foot matched the original gain over the fast mean. Exchangeability is uncertain. Body size, pace and shared marker placement could also identify a pairing.",
        ),
        h("측정 기술과 다음 실험", "Measurement and the next experiment"),
        p(
            "기존 연구는 보행 속도와 압력중심의 관계 [3], 보행로와 힘판의 일치도 [4], 센서 깔창으로 같은 순간의 궤적을 추정하는 방법 [5]을 다뤘다. 반복 수와 날짜에 따른 발바닥 압력 분포 연구 [6, 7]의 표본 기준을 한 발의 합력 위치에 그대로 적용하기는 어렵다.",
            "Prior work addresses pace and pressure progression [3], walkway agreement with plates [4] and concurrent estimation from insoles [5]. Sample sizes for plantar pressure distributions across steps or days [6, 7] need not transfer to the location of one resultant force.",
        ),
        p(
            "다음에는 방문일과 표지점 부착을 분리하고 기록 횟수와 손실 함수를 미리 정해야 한다. 그대로 복사하기와 절반 규칙을 모두 남겨 두고, 새로운 실험실에서 속도를 지시하는 방식까지 맞춘 검증이 필요하다.",
            "A next test should separate visits, replace markers, align speed instructions across sites and specify the sampling budget and loss in advance. Both copying and half transfer should remain controls.",
            "note",
        ),
    )
    refs = [
        (
            "Schreiber &amp; Moissenet (2019)",
            "10.1038/s41597-019-0124-4",
            t("속도별 지면 보행", "Overground walking at different speeds"),
        ),
        (
            "Fukuchi, Fukuchi &amp; Duarte (2018)",
            "10.7717/peerj.4640",
            t("젊은 성인과 고령자의 보행", "Walking in younger and older adults"),
        ),
        (
            "Chiu, Wu &amp; Chang",
            "10.1016/j.gaitpost.2012.05.030",
            t("압력중심의 진행", "Pressure progression and gait speed"),
        ),
        (
            "Lynall et al.",
            "10.1016/j.gaitpost.2016.12.023",
            t("보행 중 압력중심의 측정 일치도", "Agreement of walking pressure measures"),
        ),
        (
            "Duong et al.",
            "10.1109/tnsre.2023.3338519",
            t("다중 센서 깔창", "Concurrent trajectory estimates from insoles"),
        ),
        ("McClymont et al.", "10.7717/peerj.11660", t("개인 내 표본 수", "Within-person sample size")),
        (
            "Gurney et al.",
            "10.1016/j.gaitpost.2007.07.002",
            t("날짜가 다른 측정의 신뢰도", "Between-day plantar pressure reliability"),
        ),
    ]
    files = [
        ("SOLE_PATH_PROTOCOL.md", held["plan"], "LU"),
        ("SOLE_TRANSFER_PROTOCOL.md", external["plan"], "BR"),
        ("SOLE_TRANSFER.md", audit["plan"], t("사후 점검", "Audit")),
        ("SOLE_REPEAT_PROTOCOL.md", data["repeat_results"]["plan"], t("느린 걸음", "Slower")),
        ("sole_repeat_model.json", data["repeat_results"]["frozen"], t("고정한 식", "Frozen weights")),
    ]
    plans = " · ".join(
        resource(f, label + " " + rev[:8], label + " " + rev[:8], rev) for f, rev, label in files
    )
    eighth = page(
        8,
        t("재현과 출처", "Provenance"),
        h("재현 순서", "Reproduction"),
        p(
            "아래 링크에 분석 계획, 사후 점검의 근거, 학습 결과를 기록한 버전을 남겼다. 외부 등록이나 출판을 거친 연구는 아니다. 빠른 걸음 결과를 확인한 뒤 느린 걸음의 계획을 정했다.",
            "The links identify dated repository versions of the plans, audit rationale and fitted model. This is an unsubmitted exploratory draft with no external registration. The slower plan followed the fast results.",
        ),
        f'<p class="sources">{plans}</p>',
        p(
            "느린 걸음의 미배정 힘판 기호가 두 종류여서 평가 전에 둘 다 결측으로 처리했다. 먼저 얻은 결과가 바이트 단위로 일치하는지 확인했다. 원자료와 학습 결과는 해시로 확인한다.",
            "Before slow scoring we handled both spellings of an unassigned plate as missing and reproduced earlier outputs byte for byte. Digests check both the source files and frozen models.",
        ),
        '<div class="actions">'
        + " · ".join(
            [
                resource("SOLE_PATH.md", "원자료와 학습", "Training"),
                resource("SOLE_TRANSFER.md", "외부 검증과 점검", "Transfer and audit"),
                resource("SOLE_REPEAT.md", "횟수별 검증", "Repeat analysis"),
                link(ROOT + REVISION + "/tests/test_sole_repeat.py", "부분집합 전수 검사", "Subset tests"),
            ]
        )
        + "</div>",
        p(
            "Python 3.12 · NumPy 2.5.5 · SciPy 1.18.1 · ezc3d 1.7.3.",
            "Python 3.12 · NumPy 2.5.5 · SciPy 1.18.1 · ezc3d 1.7.3.",
            "caption",
        ),
        h("원 연구의 동의와 자료 이용", "Consent and reuse"),
        p(
            "두 원 논문은 참여 동의와 윤리 심의를 보고한다. 룩셈부르크는 Rehazenter, 브라질은 UFABC(CAAE 53063315.7.0000.5594)에서 심의했다. 이 분석은 공개 기록에서 기준 좌표와 시간축을 변환해 집계했다. 새로 참여자를 모집하지 않았다.",
            "Both publications report consent and ethics review, at Rehazenter and UFABC (CAAE 53063315.7.0000.5594), respectively. We transformed coordinates and time bases and aggregated public records. There was no new recruitment.",
        ),
        '<p class="sources">'
        + link("https://doi.org/10.6084/m9.figshare.7734767.v8", "[1] Figshare v8", "[1] Figshare v8")
        + " · "
        + link("https://doi.org/10.6084/m9.figshare.5722711.v6", "[2] Figshare v6", "[2] Figshare v6")
        + " · "
        + link("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0", "CC BY 4.0")
        + "</p>",
        h("연구와 관련 문헌", "Sources and related work"),
        '<div class="sources">'
        + "".join(
            f'<p>[{j}] {author} · <a href="https://doi.org/{doi}">{topic}</a> · {doi}</p>'
            for j, (author, doi, topic) in enumerate(refs, 1)
        )
        + "</div>",
        p(
            "압력중심 한 점에서 발바닥 조직별 압력이나 부상 위험을 복원할 수 없다. 3D 화면의 기본 경로는 집단 참조값이다.",
            "One centre of pressure cannot recover tissue pressures or injury risk. The default 3D path is a group reference.",
            "note",
        ),
    )
    return (
        f'<article lang="{lang}">'
        + chr(10).join((first, second, third, fourth, fifth, sixth, seventh, eighth))
        + "</article>"
    )


def style():
    css = """
    .explorer{margin:.85rem 0 .4rem;position:relative}
    .explorer input{position:absolute;top:0;width:1px;height:1px;opacity:0}
    .choices{display:flex;gap:.35rem;flex-wrap:wrap;margin:.35rem 0;font-size:.86rem}
    .choices label{padding:.36rem .66rem;border-radius:5px;cursor:pointer;border:1px solid var(--rule)}
    .choices label:hover{border-color:var(--green)}
    .panel{display:none}
    section:nth-child(2) tbody tr:nth-child(2) *{font-weight:400;color:var(--ink)}
    .panel tbody tr:last-child *,section:nth-child(6)>table tbody tr:last-child *,section:nth-child(3) tbody tr:nth-child(2) *{font-weight:600;color:var(--green)}
    .sources,.formula{overflow-wrap:anywhere}
    .sources p{margin:.35rem 0}
    .caption{font-size:.86rem;line-height:1.47;color:var(--muted)}
    .actions{gap:.64rem}
    @media(max-width:625px){
      .forest text{font-size:16.4px}
      .formula{padding:.5rem}
      .formula b{font-size:1rem}
      .choices label{padding:.43rem .42rem}
      .choices+.choices{font-size:.76rem}
      section:nth-child(6)>table{font-size:clamp(10px,2.88vw,14px)}
      section:nth-child(6)>table th,section:nth-child(6)>table td{padding-inline:.08rem}
      .legend{gap:1rem}
    }
    @media print{
      .choices,.explorer input{display:none}
      figure{break-inside:avoid}
      .panel{display:none!important}
      .panel.R.c1{display:block!important}
      section{display:block;position:relative;padding:0 0 11mm}
      footer{position:absolute;bottom:0;left:0;right:0}
      table{font-size:.9rem;margin:.66rem 0 .33rem}
      .explorer{margin-top:.28rem}
      .actions{margin:.9rem 0 0}
      .sources{margin-bottom:.4rem}
      .sources p{margin:.32rem 0}
      .formula b{font-size:1.03rem}
      .note{margin:.56rem 0 0}
    }
"""
    for lang in ("ko", "en"):
        for key, labels in (("side", SIDES), ("count", SIZES)):
            for val in labels:
                i = f"{lang}-{key}-{val}"
                label = f'~.choices label[for="{i}"]'
                css += f"#{i}:checked{label}{{background:var(--green);color:white}}\n"
                css += f"#{i}:focus-visible{label}{{outline:3px solid var(--rust);outline-offset:2px}}\n"
        for side in SIDES:
            for k in SIZES:
                css += f"#{lang}-side-{side}:checked~#{lang}-count-{k}:checked~.panel.{side}.c{k}{{display:block}}\n"
    return css


def render():
    data = load()
    start = head("속도와 발의 압력중심 궤적 · Pressure paths across walking speeds")
    start = start.replace("10.8pt", "12pt").replace("11.4pt", "12.8pt")
    return (
        start.replace("</style>", style() + "</style>")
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
