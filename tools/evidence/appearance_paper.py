"""Build a printable bilingual comparison of locked oral appearance forecasts."""

from __future__ import annotations

import argparse
from html import escape
from pathlib import Path

if __package__:
    from . import appearance_transfer as trial
    from .study_layout import head, num, table
else:
    import appearance_transfer as trial
    from study_layout import head, num, table

HERE = Path(__file__).resolve().parent
PAGE = HERE.parents[1] / "docs" / "research" / "appearance.html"
BASE = "https://github.com/yj-yu/human-worldmodel/blob/"
PLAN = "8191060e3f1dd61b7a7bd653a5076505fa2fce2f"
POINTS = "1e75b006eaf84efa855551891dc2beb02a5ccf83"
REVISION = "00332a9aee20712cfd586779525abee134f3da2f"
TITLE = "식후 혈당과 포도당 유입 · Plasma glucose and the timing of oral appearance"
INK, GREEN, RED, LINE = "#173649", "#006f62", "#aa431c", "#c7d9dc"
GROUPS = {
    "normal": ("정상 체중", "Normal weight"),
    "obesity": ("비만", "Obesity"),
    "low": ("유제품 적게", "Low dairy"),
    "high": ("유제품 많이", "High dairy"),
}
NAMES = {
    "joint": ("동시 학습", "Joint"),
    "glucose": ("혈당만", "Plasma only"),
    "pooled_joint": ("이력 제외 · 동시", "Pooled joint"),
    "pooled_glucose": ("이력 제외 · 혈당", "Pooled plasma"),
    "fixed": ("전신 계산식", "Fixed solver"),
    "empirical": ("학습군 평균", "Bath mean"),
    "flat": ("일정", "Flat"),
    "erlang": ("얼랑 지연", "Erlang"),
}
STUDIES = ("nichol", "eelderink", "overall")


def signed(x, digits):
    return ("+" if x > 0 else "") + num(x, digits)


def axes(title, w, h, parts):
    title = escape(title)
    return (
        f'<svg role="img" viewBox="0 0 {w} {h}" aria-label="{title}">'
        f"<title>{title}</title>" + "".join(parts) + "</svg>"
    )


def label(x, y, s, anchor="start", color=INK, bold=False, size=13):
    weight = 700 if bold else 400
    return (
        f'<text x="{x:.2f}" y="{y:.2f}" text-anchor="{anchor}" '
        f'style="fill:{color};font-weight:{weight};font-size:{size}px">{escape(str(s))}</text>'
    )


def line(x, y, u, v, color=LINE, stroke=1):
    return f'<path d="M{x:.2f} {y:.2f}L{u:.2f} {v:.2f}" stroke="{color}" stroke-width="{stroke}"/>'


def curve(times, points, color, dashed=False):
    data = " ".join(f"{x:.2f},{y:.2f}" for x, y in zip(times, points, strict=True))
    dash = ' stroke-dasharray="5 4"' if dashed else ""
    return (
        f'<polyline points="{data}" fill="none" stroke="{color}" stroke-width="2.2"'
        f' stroke-linejoin="round"{dash}/>'
    )


def dot(x, y, color, r=3.5):
    return f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{r}" style="fill:{color};stroke:white;stroke-width:1.1"/>'


def contrasts(t, data, key):
    rate = key == "rate"
    name = (
        t("유입 시점 오차 ΔD", "Timing error · ΔD")
        if rate
        else t("혈당 변화 ΔMAE · mg/dL", "Plasma ΔMAE · mg/dL")
    )
    parts = [label(2, 18, name, bold=True, size=15)]
    lo, hi, ticks, digits = (
        (-0.092, 0.048, [-0.08, -0.04, 0, 0.04], 4) if rate else (-6.4, 2.8, [-6, -4, -2, 0, 2], 2)
    )

    def X(x):
        return 12 + 252 * (x - lo) / (hi - lo)

    for n in ticks:
        for i in range(3):
            y = 62 + i * 58
            parts.append(line(X(n), y - 8, X(n), y + 13, INK if n == 0 else LINE, 1.5 if n == 0 else 1))
        parts.append(label(X(n), 208, signed(n, 2 if rate and n else 0), "middle", size=12))
    for i, study in enumerate(STUDIES):
        c = data[key][study]
        delta = c["delta"]
        a, b = c["bounds"]
        pos = 62 + i * 58
        color = GREEN if b < 0 else RED
        name_i = study.capitalize() if i < 2 else t("두 연구 평균", "Study mean")
        parts.append(label(2, pos - 14, name_i, bold=True))
        parts.append(
            label(
                274,
                pos - 14,
                f"{signed(delta, digits)}  [{signed(a, digits)}, {signed(b, digits)}]",
                "end",
                color,
                True,
                12,
            )
        )
        parts.extend([line(X(a), pos, X(b), pos, color, 2.2), dot(X(delta), pos, color, 5)])
        for x in (a, b):
            parts.append(line(X(x), pos - 4, X(x), pos + 4, color, 1.8))
    return axes(name, 278, 213, parts)


def strip(t, data, g, key):
    raw = key == "raw"
    rate = key != "glucose"
    study = "Nichol" if g in ("normal", "obesity") else "Eelderink"
    src = data["rate" if rate else "glucose"][g]
    group = t(*GROUPS[g])
    title = f"{study} · {group}"
    unit = src["unit"] if raw else "%" if rate else "mg/dL"
    labels = [label(1, 16, title, bold=True, size=14), label(273, 16, unit, "end", size=13)]
    points = src["raw"] if raw else src["values"]
    factor = 100 if rate and not raw else 1
    top = (3200 if study == "Nichol" else 6) if raw else 24 if rate else 100
    left = 42 if top > 100 else 30

    def X(x):
        return left + (265 - left) * x / 120

    def Y(y):
        return 140 - 110 * y * factor / top

    for v in (0, top / 2, top):
        y = Y(v / factor)
        labels.extend([line(left, y, 265, y), label(left - 5, y + 4, int(v), "end", size=12)])
    for k in (0, 30, 60, 90, 120):
        labels.append(label(X(k), 157, k, "middle", size=12))
    xs = [X(i) for i in src["times"]]
    if raw:
        labels.append(curve(xs, [Y(pt) for pt in points], INK))
        for x, a, b in zip(xs, src["low"], src["high"], strict=True):
            labels.extend([line(x, Y(a), x, Y(b), RED, 2.2)])
            for v in [Y(a), Y(b)]:
                labels.append(line(x - 3, v, x + 3, v, RED, 1.3))
    else:
        for model, color in (("glucose", RED), ("joint", GREEN)):
            ys = [Y(n) for n in src["predictions"][model]]
            labels.append(curve(xs, ys, color, model == "glucose"))
    for x, pt in zip(xs, points, strict=True):
        labels.append(dot(x, Y(pt), INK, 3.1 if raw else 3.8))
    return axes(f"{title} · {unit}", 278, 163, labels)


def plots(t, data, key, text):
    if key == "effects":
        items = "".join(contrasts(t, data, v) for v in ("rate", "glucose"))
    else:
        items = "".join(strip(t, data, v, key) for v in GROUPS)
    return '<figure><div class="plots">' + items + "</div><figcaption>" + text + "</figcaption></figure>"


def model_table(t, data, key):
    rate = key == "rate"
    src = data[key]
    caption = (
        t("후보별 유입 시점 오차 D", "Timing error D by model")
        if rate
        else t("혈당 변화의 MAE · mg/dL", "MAE of plasma change · mg/dL")
    )
    rows = []
    for model in src["overall"]["errors"]:
        row = [t(*NAMES[model])]
        for study in STUDIES:
            losses = src[study]["errors"]
            n = num(losses[model], 4 if rate else 2)
            row.append(f"<strong>{n}</strong>" if losses[model] == min(losses.values()) else n)
        rows.append(row)
    columns = [t("모형", "Model"), "Nichol", "Eelderink", t("평균", "Mean")]
    return table(columns, rows, caption)


def comparison(t, data, key):
    rate = key == "rate"
    rows = []
    for arm in GROUPS:
        row = data[key][arm]
        peaks = row["peaks"]
        score = row["errors"]
        cells = [t(*GROUPS[arm]), peaks["observed"]]
        for model in ["joint", "glucose"]:
            cells.append(num(score[model], 4 if rate else 2) + f" <small>({peaks[model]})</small>")
        cells.append(signed(row["delta"], 4 if rate else 2))
        rows.append(cells)
    return table(
        [t("조건", "Arm"), t("정점", "Peak"), t("동시", "Joint"), t("혈당만", "Plasma"), "Δ"],
        rows,
        t("유입 D와 각 모형의 정점 시각(분)", "D and sampled peak minute in parentheses")
        if rate
        else t(
            "혈당 변화 MAE(mg/dL)와 각 모형의 정점 시각(분)",
            "MAE in mg/dL and sampled peak minute in parentheses",
        ),
    )


def readings(t, data, key):
    raw = key == "raw"
    rate = key != "glucose"
    out = ""
    for arm in GROUPS:
        src = data["rate" if rate else "glucose"][arm]
        rows = []
        for i, time in enumerate(src["times"]):
            if raw:
                vals = [src[k][i] for k in ("raw", "low", "high")]
            else:
                vals = [src["values"][i]] + [src["predictions"][v][i] for v in ("joint", "glucose")]
            factor = 100 if rate and not raw else 1
            rows.append([time, *[num(x * factor, 2) for x in vals]])
        unit = src["unit"] if raw else "%" if rate else "mg/dL"
        cols = (
            [t("분", "min"), t("판독", "Reading"), t("하한", "Low"), t("상한", "High")]
            if raw
            else [t("분", "min"), t("관측", "Observed"), t("동시", "Joint"), t("혈당만", "Plasma")]
        )
        out += table(cols, rows, t(*GROUPS[arm]) + " · " + unit)
    return f"<details><summary>{t('그림의 수치 보기', 'Show plotted values')}</summary>{out}</details>"


def edition(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    def h(ko, en):
        return "<h2>" + t(ko, en) + "</h2>"

    def p(ko, en, style=""):
        return f'<p class="{style}">{t(ko, en)}</p>'

    def link(path, ko, en):
        return f'<a href="{path}">{t(ko, en)}</a>'

    def source(file, name, revision=REVISION):
        return link(f"{BASE}{revision}/tools/evidence/{file}", *name)

    pages = []

    def page(mark, *parts):
        pages.append(
            f'<section><div class="folio"><span>HWM / 39 · GLUCOSE</span><span>{mark}</span></div>'
            + "\n".join(parts)
            + f"<footer><span>Human Worldmodel · {t('연구 초안', 'Research draft')}</span><span>{len(pages) + 1} / 6</span></footer></section>"
        )

    overall = data["glucose"]["overall"]["errors"]
    page(
        t("연구 질문", "Question"),
        "<h1>"
        + t(
            "혈당을 더 잘 맞히면 포도당이 혈액에 들어오는 시점도 더 잘 맞힐까?",
            "Do better plasma glucose forecasts also improve the timing of oral appearance?",
        )
        + "</h1>",
        p(
            "공복에 포도당 75 g을 마신 뒤 두 시간 동안, 서로 다른 두 연구실이 보고한 집단 평균을 비교했다. 혈당과 추적자 자료를 함께 학습했을 때 혈당 변화는 두 연구 모두 더 잘 맞았다. 유입 시점은 한 연구에서만 개선됐다.",
            "We compared two hours of group means after a fasting 75 g glucose challenge in two independent studies. Learning from both tracer and plasma data improved forecasts of plasma glucose change in both studies. The timing of oral appearance improved in one.",
            "lead",
        ),
        h("두 연구실에서 같은 기준으로 비교했다", "The same decision rule for both studies"),
        p(
            "두 모형 모두 혈당을 학습했고, 한 모형은 추적자로 추정한 유입 속도도 학습했다. 두 연구 각각에서 이 동시 학습으로 두 오차가 모두 줄어야 성공으로 정했다.",
            "We subtracted the error of a model trained on plasma alone from that of a model trained jointly on plasma and tracer-derived appearance. We required lower error on both outcomes in each study.",
        ),
        plots(
            t,
            data,
            "effects",
            t(
                "그림 1. 오차 차이는 동시 학습 오차에서 혈당만 학습한 오차를 뺀 값이다. 음수이면 동시 학습이 더 잘 맞는다. 선은 원 그림의 점을 읽을 때 생길 수 있는 오차의 범위다. 표본 변동이나 개인차는 포함하지 않는다.",
                "Figure 1. Negative values favour joint training. Lines bound sensitivity to reading the original plots. They exclude sampling and individual variation.",
            ),
        ),
        h("연구별 결과가 갈렸다", "The studies disagreed on timing"),
        p(
            f"혈당 변화의 평균절대오차(MAE)는 평균 {num(overall['glucose'])}에서 {num(overall['joint'])} mg/dL로 줄었다. 유입 시점 오차 D는 Eelderink에서 줄었고 Nichol에서는 명목상 커졌다. Nichol의 판독 범위는 0을 포함한다. 두 연구 평균만으로는 사전에 정한 기준을 만족할 수 없다.",
            f"Mean absolute error (MAE) of plasma change fell from {num(overall['glucose'])} to {num(overall['joint'])} mg/dL on average. Timing error D fell in Eelderink and nominally rose in Nichol. The reading bounds for Nichol span zero. An improvement on average falls short of the prespecified rule.",
        ),
    )

    page(
        t("자료와 방법", "Methods"),
        "<h1>"
        + t("학습에 없던 공복과 안정의 조합", "A fasting, resting condition absent in training")
        + "</h1>",
        p(
            "영국 바스의 활동적인 젊은 남성 12명이 세 번씩 방문했다. 아침 식사 후 휴식, 공복 운동, 식후 운동을 거쳐 포도당을 마셨다. 이 세 조건으로 학습한 계수를 고정했다. 외부 네 조건의 입력은 모두 공복 안정 상태에서 5분 동안 75 g이었다. 집단별로 다시 맞춘 계수는 없다.",
            "Twelve active young men in Bath drank glucose at three visits, after breakfast and rest, fasted cycling or fed cycling. We froze the fits trained on these visits. For every external group we forecast the same 75 g over five minutes at rest after fasting. We refit no parameter by group.",
        ),
        p(
            "혈당 모형은 혈중 유입 분율을 0.8로 고정한다. 동시 학습은 그 분율도 추정하며 유입 속도와 혈당의 오차를 각각 0.20 g/min과 25 mg/dL로 나눴다. 따라서 두 학습 절차의 비교에는 분율 제약의 차이도 포함된다.",
            "Plasma-only training fixed the appearing fraction at 0.8. Joint training estimated it and scaled the two losses by 0.20 g/min and 25 mg/dL. Our comparison of training procedures therefore includes a change in that constraint.",
        ),
        h("마신 포도당의 혈중 유입 속도", "Drink-derived systemic appearance"),
        plots(
            t,
            data,
            "raw",
            t(
                "그림 2. 가로축은 마신 뒤 경과한 분이다. 원 단위의 평균을 연결했다. 세로선은 판독 범위다. 위와 아래는 속도 단위가 다르다.",
                "Figure 2. Published group means by minute from dose onset. Lines join samples, whiskers show reading bounds. The two rows use different rate units.",
            ),
        ),
        readings(t, data, "raw"),
        p(
            "Nichol 연구에서 물을 먼저 마신 정상 체중 10명과 비만 11명을 읽었다. 본문 그림 3은 세 조건을 합쳐서, 계획서의 그림 번호를 부록 A5로 정정했다. 혈당은 그림 2다. 표지 포도당 1.5 g이 추가됐지만 계획대로 75 g을 입력했다.",
            "In Nichol we used water controls (10 normal weight, 11 with obesity). We corrected the planned citation to Appendix A5 because Figure 3 pooled exposures. Plasma came from Figure 2. We kept the planned 75 g convention despite 1.5 g of added labelled glucose.",
        ),
        p(
            "Eelderink 연구에서는 같은 참여자의 유제품 섭취가 적은 6주 후와 많은 6주 후를 비교했다. 그림 4B의 유입 속도는 43명, 그림 3A의 혈당은 45명이다.",
            "Eelderink compared the same participants after six weeks each of low and high dairy intake. Appearance in Figure 4B covers 43 people, plasma in Figure 3A covers 45.",
        ),
    )
    key = (
        '<div class="keys"><span>'
        + t("집단 평균", "Observed mean")
        + "</span><span>"
        + t("동시 학습", "Joint")
        + "</span><span>"
        + t("혈당만 학습", "Plasma only")
        + "</span></div>"
    )
    page(
        t("유입 시점", "Timing"),
        "<h1>" + t("두 시간 동안 언제 들어왔나", "When did ingested glucose reach the blood?") + "</h1>",
        p(
            "관측 시점 i에 인접한 두 시간 간격의 절반씩을 더해 가중치 wᵢ를 정했다. 양 끝에서는 한쪽 간격의 절반을 쓴다. 속도 rᵢ와 곱한 뒤 곡선 안에서 합이 1이 되도록 나눴다. 예측 비중 qᵢ도 같은 방법으로 계산했다.",
            "Each weight wᵢ is half the sum of adjacent sampling intervals, with one interval at either endpoint. We multiplied each rate rᵢ by its weight and normalised within each curve. We computed forecast shares qᵢ in the same way.",
        ),
        '<div class="formula"><b>pᵢ = wᵢ rᵢ / Σ wⱼ rⱼ</b><b>D = ½ Σ |pᵢ − qᵢ|</b></div>',
        key,
        plots(
            t,
            data,
            "rate",
            t(
                "그림 3. 관측 시각(분)별 유입 비중. 간격이 넓으면 같은 속도도 더 큰 비중을 갖는다. 0분의 음료 유래 유입은 0으로 두었다.",
                "Figure 3. Share of appearance by sampled minute. The same rate earns more weight over a wider interval. The oral source starts at zero.",
            ),
        ),
        readings(t, data, "rate"),
        comparison(t, data, "rate"),
        p(
            "정점은 비중을 구하기 전 속도가 처음으로 가장 컸던 관측 시각이다. Δ는 동시 학습에서 혈당만 학습한 오차를 뺀 값이다. Nichol의 두 집단은 변화 방향이 달랐다. D는 0부터 1까지이며 유입 총량과 시점이 몇 분 어긋났는지는 알 수 없다.",
            "Peak is the first sampled maximum of the rate before weighting. Δ is joint minus plasma-only error. The two Nichol groups moved in opposite directions. D spans 0 to 1 and discards both total amount and how far a share moved.",
        ),
    )
    page(
        t("혈당 변화", "Plasma"),
        "<h1>" + t("시작할 때와 비교해 얼마나 올랐나", "How far did plasma glucose rise?") + "</h1>",
        p(
            "각 집단에서 시작 평균을 빼고 단위를 환산했다. 예측 변화량과의 절대 차이에 표본 간격을 반영해 두 시간의 평균을 구했다. 단위 환산 계수는 판독 전에 정했다.",
            "We subtracted the plotted baseline within each group and converted units using the factor fixed before reading the figures. The absolute error of each forecast change was averaged over two hours with the sampling weights.",
        ),
        '<div class="formula"><b>ΔGᵢ = 18.0182 (Gᵢ − G₀)</b><b>MAE = Σ wᵢ |ΔGᵢ − fᵢ| / 120</b></div>',
        key,
        plots(
            t,
            data,
            "glucose",
            t(
                "그림 4. 각 시각(분)의 혈당 변화. 점은 농도 평균의 변화이고 선은 같은 시각의 모형 예측을 이은 것이다. Gᵢ는 mmol/L, ΔGᵢ와 예측 fᵢ는 mg/dL다.",
                "Figure 4. Change by minute. Points show change in mean concentration. Lines join predictions at the same times. Gᵢ is in mmol/L, ΔGᵢ and forecast fᵢ in mg/dL.",
            ),
        ),
        readings(t, data, "glucose"),
        comparison(t, data, "glucose"),
        p(
            "동시 학습의 혈당 오차는 네 조건 모두 작았다. 관측 평균 정점은 45–60분, 동시 학습의 정점은 40–45분이었다. 표본 사이의 진짜 정점은 알 수 없다. 혈당에는 몸이 만든 포도당과 조직이 사용한 양도 반영된다.",
            "Joint training reduced plasma error in all four conditions. Observed means peaked at 45–60 minutes and joint forecasts at 40–45. Peaks between samples remain unknown. Plasma also reflects endogenous production and tissue uptake.",
        ),
    )

    page(
        t("대조 모형", "Controls"),
        "<h1>"
        + t("가장 작은 두 오차는 서로 다른 모형에서 나왔다", "Different models led on the two outcomes")
        + "</h1>",
        p(
            "각 연구의 두 조건을 같은 비중으로 평균했다. 두 연구의 평균에도 같은 비중을 썼다. 굵은 숫자는 각 열의 최솟값이다. 반복 방문과 시점 수가 연구의 비중을 늘리지 않는다.",
            "We averaged conditions equally within each study and gave each study half the final weight. Bold type marks column minima. Repeated visits and sampling frequency confer no extra weight.",
        ),
        model_table(t, data, "rate"),
        model_table(t, data, "glucose"),
        h("단순한 예측이 앞선 이유를 해석할 때", "Interpreting the simpler forecasts"),
        p(
            "일정 모형은 시작 이후 매분 0.5 g을 배정하고 혈당 변화는 0으로 두었다. 분포가 넓으면 이처럼 평평한 속도도 낮은 D를 얻는다. 이 결과로 흡수 속도가 일정하다고 결론지을 수 없다.",
            "The flat control assigned 0.5 g/min after time zero and zero plasma change. A broad appearance profile can give a flat rate a low D. This result does not establish a constant absorption rate.",
        ),
        p(
            "이력 제외 모형은 직전 식사와 운동 입력을 뺐다. 혈당 오차가 가장 작았지만 두 연구를 본 뒤 고른 후보이므로 새 자료로 평가해야 한다.",
            "Pooled fits omitted breakfast and cycling history. Selecting the pooled joint model for its low plasma MAE would require another test set.",
        ),
        p(
            "유입만 계산하는 세 후보는 전신 계산식, 학습 세 조건의 평균을 선형 보간한 곡선, 같은 세 조건에 맞춘 얼랑 지연 모형이다. 마지막 모형은 형태 3, 평균 83분, 유입 분율 0.8을 사용했다.",
            "Three comparators predicted only appearance. They used the fixed solver, a linearly interpolated mean across training conditions, or an Erlang delay fitted to those conditions (shape 3, mean 83 min, fraction 0.8).",
        ),
    )

    at = data["glucose"]["normal"]
    i = at["times"].index(40)
    obs = at["raw"][i]
    fit = at["raw"][0] + at["predictions"]["joint"][i] / trial.FACTOR
    factor = 0.000602214076 * 50**3
    note = t(
        f"Nichol 정상 체중군의 40분 평균은 {num(obs, 3)} mmol/L다. 이 농도가 균일하면 한 변 50 nm 상자에 평균 {num(obs * factor, 1)}개가 있다. 시작 농도에 동시 학습의 예측 변화를 더하면 {num(fit, 3)} mmol/L, 같은 상자에 평균 {num(fit * factor, 1)}개다.",
        f"At 40 min the Nichol normal-weight mean was {num(obs, 3)} mmol/L. A uniform cube 50 nm on a side would contain {num(obs * factor, 1)} glucose molecules on average. Adding the joint forecast change to the observed baseline gives {num(fit, 3)} mmol/L and {num(fit * factor, 1)} molecules in the same volume.",
    )
    refs = [
        ("Edinburgh et al. · Bath 608", "10.15125/bath-00608"),
        ("Nichol et al. · Nutrients 12, 29 · 2 / A5", "10.3390/nu12010029"),
        ("Eelderink et al. · AJCN 109, 1555 · 3A / 4B", "10.1093/ajcn/nqz017"),
    ]
    page(
        t("해석과 재현", "Interpretation"),
        "<h1>" + t("몸속 변화에 대해 무엇까지 말할 수 있나", "What can we infer about the body?") + "</h1>",
        h("농도로부터 계산한 분자 수", "From concentration to molecule counts"),
        f'<p class="note">{note}</p>',
        p(
            "아보가드로 상수와 상자의 부피로 각 농도를 환산했다. 그림의 분자 위치는 예시다. 혈액에 있는 포도당 중 어느 분자가 음료에서 왔는지, 간에 얼마나 남았는지, 소변으로 얼마나 나갔는지 알 수 없다.",
            "The count uses Avogadro’s constant and the cube volume. Positions are illustrative. We cannot identify which molecules came from the drink, how much the liver retained or how much entered urine.",
        ),
        h("판독의 한계", "Limits of the readings"),
        p(
            "원 그림의 농도는 시작점을 포함해 ±0.1 mmol/L, 유입 속도는 곡선 최고값의 ±2%와 판독 폭 중 넓은 쪽을 썼다. Nichol 비만군의 10분 표식이 겹쳐 가능한 중심 범위의 중점을 사용했다. 시작값과 정규화의 영향을 포함해 보수적으로 차이의 범위를 계산했다.",
            "We varied concentrations by ±0.1 mmol/L including baseline and rates by ±2% of the curve maximum or the wider visible ambiguity. At minute 10 in the Nichol obesity group, overlapping marks required a midpoint. We bounded contrasts conservatively after centring and normalisation.",
        ),
        p(
            "추적자에서 유입을 추정할 때의 오차와 혈당 오차가 연관될 수 있다. 다음 검증에는 같은 개인의 공복 안정 기록과 투여 시간을 확보하고, 유입 질량과 시각 오차도 따로 평가해야 한다. 혼합 간식이나 개인 요당 예측을 검증한 범위는 아니다.",
            "Errors in tracer-based rates and glucose may correlate. A new fasting-rest test should pair individual data with dosing times and assess mass error and displacement in minutes. Mixed meals and personal urinary glucose remain untested.",
        ),
        p(
            "이 차이는 공개된 집단 평균의 이차 분석에서 얻었다. 예측을 먼저 고정하고, 두 연구의 그림에서 읽은 값을 별도로 확정한 뒤 오차를 계산했다. 독립된 표본은 시점의 개수보다 훨씬 적다.",
            "This secondary analysis uses published means. We fixed forecasts before reading the plots, then froze all readings before scoring. Repeated samples cannot be treated as independent observations.",
        ),
        h("출처와 재현", "Sources and reproduction"),
        '<div class="sources">'
        + "".join(f'<p>{author} · <a href="https://doi.org/{doi}">{doi}</a></p>' for author, doi in refs)
        + p(
            "집단 평균의 선별, 판독, 환산과 정규화. 바스 자료만 학습에 사용했다.",
            "Selected, digitised, converted and normalised group means. Fitted on Bath only.",
        )
        + link("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0", "CC BY 4.0")
        + "</div>",
        '<div class="links">'
        + source("APPEARANCE_PLAN.md", ("사전 계획과 예측", "Plan and forecast lock"), PLAN)
        + source("APPEARANCE_POINTS.md", ("자료 확정과 정정", "Readings and correction"), POINTS)
        + source("APPEARANCE.md", ("점수와 재현 명령", "Scores and commands"))
        + source("appearance_transfer.py", ("계산 코드", "Evaluation code"))
        + link("./", "연구 목록", "Research index")
        + link("../#world/appearance", "혈장과 곡선 열기 ↗", "Explore plasma in 3D ↗")
        + "</div>",
    )
    return f'<article lang="{lang}">' + "\n".join(pages) + "</article>"


CSS = """
figure{margin:.72rem 0}
.links{display:grid;grid-template-columns:1fr 1fr;gap:.28rem 1rem;font-size:.91rem;margin:.62rem 0}
.plots{gap:1rem 1.2rem}
.formula,.keys {display:flex;flex-wrap:wrap;justify-content:space-evenly;gap:.3rem 1rem}
.keys{font-size:.87rem;font-weight:600;margin:.48rem 0 .2rem;align-items:center}
.keys span:before{content:"";display:inline-block;vertical-align:middle;width:1.5em;border-top:3px solid;margin-right:.38em}
.keys span:first-child:before{width:.67em;height:.67em;background:var(--ink);border-radius:50%;border:0}
.keys span:nth-child(2){color:var(--green)}
.keys span:nth-child(3){color:var(--rust)}
.keys span:nth-child(3):before{border-top-style:dashed}
details{padding:.5rem .65rem;background:#f3f8f8;border-radius:6px;margin:.52rem 0}
summary{font-size:.9rem;color:var(--green);cursor:pointer}
section:nth-child(2) tbody tr:nth-child(2) *{font-weight:400;color:var(--ink)}
small{color:var(--muted);font-size:.87em}
strong{color:var(--green);font-weight:bold}
article[lang=ko]{word-break:keep-all;overflow-wrap:anywhere}
article[lang=en] h1{letter-spacing:-.032em}
@media screen and (max-width:625px) {
 .links{grid-template-columns:1fr}
 .folio{font-size:.72rem;letter-spacing:0}
 th,td{font-size:clamp(11px,3.12vw,14px);padding-inline:.18em}
 .keys{gap:.65rem;font-size:.81rem}
 .keys span:before{width:1.1em}
 table small{display:block}
}
@media print{
 :root{font-size:11.9pt;line-height:1.45}
 section{min-height:262mm}
 section:first-child,section:last-child{font-size:12.4pt}
 section:nth-child(n+2):nth-child(-n+5){font-size:11.1pt;line-height:1.4}
 section:nth-child(n+2):nth-child(-n+5) h1{font-size:20.5pt;margin-block:.65rem .4rem}
 section:nth-child(n+2):nth-child(-n+5) h2{margin-top:.76rem;font-size:13.5pt}
 section:nth-child(n+2):nth-child(-n+5) th,section:nth-child(n+2):nth-child(-n+5) td{padding-block:.26rem}
 .formula{margin-block:.48rem;padding-block:.46rem}
 .keys{margin-top:.2rem}
 section:nth-child(3) .plots,section:nth-child(4) .plots{width:94%;margin:auto}
 table{margin-top:.64rem}
 caption{margin-bottom:.34rem}
 section:first-child h2,section:last-child h2{margin-top:1.35rem}
 section:last-child .sources{font-size:11pt}
 section:first-child .lead{font-size:13pt}
 section:first-child figure{margin-block:1.2rem}
 .plots{gap:10px 14px}
 .sources{margin-bottom:0}
 .links{margin:.6rem 0}
 figure{margin-block:.44rem}
 details{display:none}
}
"""


def render():
    points, paths = trial.inputs()
    scored = trial.evaluate(points, paths)
    for path, expected in trial.artifacts(points, paths, scored):
        if path.read_text(encoding="utf-8") != expected:
            raise ValueError(f"Verify {path.name} before typesetting.")
    return (
        head(TITLE).replace("</style>", CSS + "</style>")
        + "\n".join(edition(scored, lang) for lang in ("ko", "en"))
        + "\n</body></html>\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check", action="store_true")
    group.add_argument("--write", action="store_true")
    args = parser.parse_args()
    value = render()
    if args.write:
        PAGE.write_text(value, encoding="utf-8")
    elif PAGE.read_text(encoding="utf-8") != value:
        raise SystemExit(f"Update {PAGE.name}")
