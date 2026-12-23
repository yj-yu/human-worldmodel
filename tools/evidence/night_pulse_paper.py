"""Bedside pulse, wake baseline sensitivity and forecast comparison."""

if __package__:
    from . import paired_paper as p
else:
    import paired_paper as p

PAPER = p.ARTICLES / "nocturnal.html"
REF = "883193ceb25d033833eec6ca50ce2fcc8a5c6f2e"
DIGESTS = {
    "bias": "7876c27417de2c1e55867b83c761b88d19cd2164ed89c0bc299b302d21e920fb",
    "fit": "fd13875c4a753761806834be3b26f0d9bf74f8f7266de1faf7676145684edcc3",
    "results": "928d962f5de73a3174739bfea4b25068d05a0598760bb01a991fdbab2097fbba",
    "external": "b49f13f5e7d46b037bfa8893acb0e1737d15d4c1f5414ac23d96cb679185086b",
}


def load(root=p.ROOT):
    return {
        k: p.read(root / ("night_pulse_" + k + ".json"), h) for k, h in DIGESTS.items()
    }


def n(x, signed=False):
    return p.number(x, 3, signed)


def interval(row):
    return n(row["mean"], True) + " " + p.ci(row["interval"], 3)


def comparison(rows, labels):
    text = ['<div class="duo">']
    for name, data in zip(labels, rows, strict=True):
        for i, (caption, val) in enumerate(data):
            if not 0 <= val <= 6:
                raise ValueError("Comparison outside axis")
            color = "--teal" if i else "--rust"
            head = name if not i else ""
            text.append(
                f'<div class="row compare"><b>{head} {caption}</b>'
                f'<div class="strip"><span style="width:{val / 6 * 100:.4f}%;background:var({color});height:1.4em"></span></div>'
                f"<strong>{n(val)} bpm</strong></div>"
            )
    return "".join(text) + "</div>"


def sensitivity(values, labels):
    lines = ['<div class="duo">']
    for label, v in zip(labels, values, strict=True):
        if not -3.5 < v < 3.5:
            raise ValueError("Bias outside axis")
        left = 50 + min(0, v) * 100 / 7
        span = abs(v) * 100 / 7
        color = "--teal" if v < 0 else "--rust"
        lines.append(
            f'<div class="row compare"><b>{label}</b><div class="strip bounds">'
            f'<i style="left:{left:.4f}%;width:{span:.4f}%;background:var({color})"></i>'
            f'<i class="zero" style="left:50%"></i></div><strong>{n(v, True)} bpm</strong></div>'
        )
    return "".join(lines) + "</div>"


def article(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    def ref(file, label):
        return p.link(f"{p.REPO}/blob/{REF}/tools/evidence/{file}", label)

    home = p.link("../#world/bed", t("침대", "Bed"))
    lab = p.link("../#world/night", t("수면 실험", "Sleep lab"))
    fit = data["fit"]
    bias = data["bias"]
    wrist = data["results"]
    ecg = data["external"]["first"]
    pairs = (wrist, ecg)
    tags = ("wrist", "ecg")
    names = (t("손목", "Wrist"), t("심전도", "ECG"))
    items = []

    def add(key, cap, headline, body):
        items.append((key, cap, headline, body))

    jumps = "".join(
        p.link("#" + lang + "-" + k, title)
        for k, title in [
            ("data", t("자료", "Data")),
            ("contrast", t("평균 차이", "Mean change")),
            ("bias", t("기준 맥박", "Reference")),
            ("forecast", t("30초 예측", "Forecast")),
            ("body", t("데모 해석", "Demo")),
            ("record", t("재현", "Audit")),
        ]
    )
    options = []
    for observed, label in [
        (True, t("같은 밤의 각성 평균", "Measured wake mean")),
        (False, t("처음 5분", "First five minutes")),
    ]:
        rows = []
        for tag, test in zip(tags, pairs, strict=True):
            refdata = (
                test["contrast"]["sleep"] if observed else bias[tag]["initial_level"]
            )
            a = refdata["zero_mae" if observed else "unchanged_mae"]
            b = refdata["offset_mae" if observed else "fixed_mae"]
            rows.append([(t("유지", "hold"), a), (t("−3.48", "−3.48"), b)])
        options.append((label, comparison(rows, names)))
    graph = p.switch(
        lang + "-source",
        options,
        t(
            "그림 1 · 기준값을 유지하거나 3.48 bpm 낮춰 수면 평균을 추정한 절대 오차. 낮을수록 좋다. 인쇄본은 같은 밤의 각성 평균을 기준으로 한다.",
            "Figure 1 · Absolute errors in the mean sleeping rate, holding the reference or subtracting 3.48 bpm. Lower is better. Print uses the measured wake mean.",
        ),
    )
    add(
        "start",
        t("연구 초안", "Research draft"),
        t("기준 맥박이 1 bpm 다르면", "What changes with a 1 bpm error?"),
        f"""
<p class="eyebrow">{t("수면 중 맥박 · 손목 센서와 심전도 · 2026년 12월 23일", "Sleeping pulse · Wrist sensor and ECG · 23 December 2026")}</p>
<p class="lead">{t("잠든 동안 맥박이 평균적으로 느려진다면, 깨어 있을 때의 맥박에서 일정한 값을 빼도 될까? 손목 센서를 찬 21명에서 얻은 분당 3.48회(bpm) 감소를 다른 두 집단에 적용했다.", "Pulse tended to fall during sleep. Would subtracting a fixed amount from the waking rate improve an estimate? We estimated a fall of 3.48 beats per minute (bpm) in 21 wrist recordings and tested it in two other samples.")}</p>
{graph}
<h3>{t("깨어 있을 때의 맥박을 어떻게 알 수 있을까?", "What counts as the waking rate?")}</h3>
<p>{t("첫 번째 기준은 밤이 지난 뒤 평가 시간 중 깨어 있다고 판독한 모든 구간의 평균이다. 잠들기 전에는 이 값을 모른다. 두 번째 기준은 기록을 시작한 뒤 5분 동안의 맥박이다. 위에서 기준을 바꿔 두 경우를 비교할 수 있다.", "One reference needs the whole recording. It averages the intervals scored awake during the evaluation period. The alternative uses only the first five minutes. Switch the reference above to see how much the choice matters.")}</p>
<p>{t("같은 밤에 깨어 있을 때의 평균을 정확히 넣으면 두 집단 모두 평균 오차가 작아졌다. 하지만 손목 자료에서는 기준을 1 bpm 낮게 잡기만 해도 순서가 바뀌었다. 심전도 자료에서는 1 bpm을 넘어도 우위가 남았다.", "Using the offset with each night’s true waking mean reduced average error in both groups. A 1 bpm underestimate reversed the ranking for the wrist group. The ECG group retained a gain at that error.")}</p>
<p class="summary">{t("언제 빨라지거나 느려지는지 맞히기는 별개의 문제다. 처음 5분의 맥박과 경과 시간을 사용한 모형에 가상 수면 단계 2,048개 경로를 더해도 이후 30초별 오차는 두 집단 모두 줄지 않았다.", "Predicting when pulse rises or falls is a separate task. Adding 2,048 simulated stage paths to a model using elapsed time and the first five minutes did not lower mean 30-second forecast error in either sample.")}</p>
<p class="small">{t("동료 심사 전 · 미투고. 비교 순서가 뒤집히는 기준을 찾은 분석은 사후 분석이다. 개인의 수면 상태나 깨우기의 효과는 알 수 없다.", "No peer review or submission. The search for a reversal point was post hoc. These results do not identify a person’s sleep state or the effect of waking them.")}</p>
<div class="jump">{jumps}{home}{lab}</div>""",
    )

    coverage = [fit["coverage"], *(v["coverage"] for v in pairs)]
    ctable = p.table(
        t(
            "표 1 · 처음 5분 뒤 맥박과 단계가 모두 있는 30초 구간",
            "Table 1 · Paired 30-second bins after the first five minutes",
        ),
        [
            t("표본", "Sample"),
            t("사람", "People"),
            t("구간", "Bins"),
            t("개인별", "Per person"),
        ],
        [
            (
                label,
                str(a["people"]),
                f"{a['paired_bins']:,}",
                "–".join(map(str, a["paired_range"])),
            )
            for label, a in zip(
                [
                    t("손목 학습", "Wrist fit"),
                    t("손목 시험", "Wrist test"),
                    t("심전도 외부 평가", "ECG external"),
                ],
                coverage,
                strict=True,
            )
        ],
    )
    add(
        "data",
        t("자료와 측정", "Data and measurement"),
        t(
            "사람을 나누고 다른 센서에서 재검사했다",
            "Separate people, then a different sensor",
        ),
        f"""
<h3>{t("미시간 · 손목 센서와 수면다원검사", "Michigan · Wrist pulse and polysomnography")}</h3>
<p>{t("Walch 등의 한밤 기록 31명 중 여성은 21명, 평균 나이는 29.4세였다. 기록 파일 이름으로 정한 순서에 따라 21명을 학습, 10명을 시험에 배정했다. 신호와 단계 파일을 받기 전에 분할 규칙을 남겼다.", "Walch and colleagues recorded one night in 31 people, including 21 women, mean age 29.4 years. Before retrieving signals and labels, we fixed an ordering based on file identifiers and assigned 21 to training and ten to testing.")}</p>
<p>{t("같은 시각과 맥박이 반복된 24,512쌍은 학습 자료 세 명에서 나왔다. 중복을 제거한 뒤 30초마다 중앙값을 구했다. 원 저자의 변환 코드에 따라 4단계 356구간을 학습 자료의 3단계와 합쳤다.", "Three training recordings contained 24,512 repeated time–pulse pairs. We removed duplicates before taking each 30 s median. Following the creators’ conversion code, we included 356 stage 4 training bins with stage 3.")}</p>
<h3>{t("보스턴 · 심전도와 수면 단계", "Boston · ECG and sleep labels")}</h3>
<p>{t("MIT-BIH 수면다원검사 자료의 18개 기록은 수면무호흡 평가를 받은 남성 16명(32~56세)에게서 나왔다. 각자 첫 기록을 썼다. 기록 길이는 77~390분이며 양압 치료가 포함될 수 있다. 분석 구간의 340,603개 박동에서 이웃한 두 박동 간 초로 60을 나눠 뒤쪽 박동의 시각에 놓았다.", "The 18 MIT-BIH polysomnography records came from 16 men aged 32–56 evaluated for sleep apnea. We used the first record per person. Records span 77–390 min and may include positive airway pressure. From 340,603 beats in the analysis windows, we assigned 60 divided by seconds between adjacent beats to the second beat.")}</p>
{ctable}
<h3>{t("시계를 맞추는 법", "Aligning the clocks")}</h3>
<p>{t("손목 자료에서는 수면검사 시점 0, 심전도에서는 기록 시작을 기준으로 삼았다. 30초 경계의 박동은 다음 구간으로 보냈다. 손목의 −1과 6, 심전도의 움직임만 적힌 M과 MT는 미판독으로 남겼다. 두 자료 모두 같은 사람 안에서 모든 모형에 같은 평가 구간을 썼다.", "Time zero was the study origin for wrist data and the start of recording for ECG. A beat exactly on a 30 s boundary starts the new bin. Wrist codes −1 and 6 and ECG movement-only codes M and MT were unscored. Within each participant all models used the same evaluation bins.")}</p>
<p class="small">{t("시작부터 최대 6시간을 썼다. 처음 5분의 중앙값 10개 중 5개 이상과 이후 짝지어진 구간이 하나 이상 있어야 했다. 맥박 결측을 채우지 않았다. 시험과 외부 평가에서 재학습하지 않았다.", "We used up to six hours from each origin. We required at least five of ten bin medians in the first five minutes and one paired bin later. We left missing pulse unfilled and did not refit on either test sample.")}</p>""",
    )

    stages = ["sleep", "N1", "N2", "N3_4", "REM"]
    stage_table = p.table(
        t(
            "표 2 · 같은 밤의 각성 구간 평균을 뺀 값 (bpm)",
            "Table 2 · Difference from waking mean on the same night (bpm)",
        ),
        [t("상태", "State"), t("학습", "Fit"), *names],
        [
            (
                s,
                n(fit["contrasts"]["bpm"][i]),
                *(n(q["contrast"][k]["bpm"]["mean"]) for q in pairs),
            )
            for i, (s, k) in enumerate(
                zip(
                    [t("수면 전체", "All sleep"), "N1", "N2", "N3+4", "REM"],
                    stages,
                    strict=True,
                )
            )
        ],
    )

    def delta(tag):
        return tag["contrast"]["sleep"]["offset_minus_zero"]

    add(
        "contrast",
        t("같은 사람 안에서", "Within each person"),
        t(
            "수면 평균이 낮았던 사람은 몇 명일까?",
            "How many had a lower sleeping pulse?",
        ),
        f"""
<div class="cards"><div>{names[0]}<strong>7 / 10</strong><small>{t("시험 집단 · 미시간", "Test · Michigan")}</small></div>
<div>{names[1]}<strong>14 / 16</strong><small>{t("외부 평가 · 보스턴", "External · Boston")}</small></div></div>
<p>{t("각 사람에서 잠든 구간의 평균 맥박과 깨어 있는 구간의 평균 맥박을 구했다. 수면 평균에서 각성 평균을 빼고, 그 차이가 있는 사람을 똑같이 가중했다. 두 상태가 모두 있어야 한다. 학습 집단에서 21명 중 19명이 자는 동안 더 낮았다.", "We subtracted the waking mean from the sleeping mean within each person, then averaged differences with equal person weights. Both states had to be represented. In training, 19 of 21 had lower average rates during sleep.")}</p>
{stage_table}
<p class="small">{t("수면 단계별 차이도 같은 방법으로 계산했다. 학습 집단의 REM은 20명, 손목 시험의 N3+4는 9명, 심전도의 N3+4는 14명, REM은 13명이다. 나머지 비교는 각 열의 전원이다.", "We repeated the calculation by stage. REM had 20 people in training. N3+4 had nine wrist and 14 ECG test participants. ECG REM had 13. All other comparisons use the whole group in that column.")}</p>
<h3>{t("수면 중 차이를 0으로 두는 경우와 비교", "Compared with assuming no difference")}</h3>
<p>{t("개인별 평균 차이를 학습값 −3.475 bpm으로 추정하면 손목 6명, 심전도 11명에서 절대 오차가 줄었다. 평균 오차의 변화와 95% 구간은 다음과 같다.", "Using the training estimate of −3.475 bpm lowered absolute error for six wrist and eleven ECG participants. Mean error changes and 95% intervals follow.")}</p>
<div class="formula">{names[0]}　{interval(delta(wrist))} bpm<br>{names[1]}　{interval(delta(ecg))} bpm</div>
<p>{t("각 상태에 10구간 이상 있어야 한다고 정하면 보스턴에 15명이 남았다. 이때 구간은 0을 포함했다.", "Requiring at least ten bins per state retained 15 people in Boston. The interval then included zero.")} {interval(ecg["ten_bins"]["sleep"]["offset_minus_zero"])} bpm.</p>""",
    )

    choices = []
    for b in (-3, -2, -1, 0, 1, 2, 3):
        choices.append(
            (
                p.number(b, 0, b > 0),
                sensitivity([bias[k]["sensitivity"][str(b)] for k in tags], names),
            )
        )
    controls = p.switch(
        lang + "-error",
        choices,
        t(
            "그림 2 · 기준 맥박 오차 b(bpm)를 고른다. 세로선 왼쪽은 보정으로 오차가 감소, 오른쪽은 증가한 경우다. 인쇄본은 −1 bpm이다.",
            "Figure 2 · Select a reference error b in bpm. Left of the line means subtracting the offset magnitude helps. Right means it hurts. Print shows −1 bpm.",
        ),
        2,
    )
    limits = p.table(
        t(
            "표 3 · 평균 오차가 같아지는 b (bpm)",
            "Table 3 · Reference error b at equal mean loss (bpm)",
        ),
        [
            t("표본", "Sample"),
            t("전체", "All"),
            t("한 명 제외 최솟값", "Omit one, min"),
            t("최댓값", "Max"),
        ],
        [
            (
                name,
                n(bias[k]["threshold"][0]),
                *(n(v) for v in bias[k]["omit_one_range"]),
            )
            for name, k in zip(names, tags, strict=True)
        ],
    )
    add(
        "bias",
        t("사후 분석", "Post hoc analysis"),
        t("기준 맥박이 낮게 잡혔다면", "When the reference is too low"),
        f"""
<p>{t("그날 밤 실제 각성 평균에 오차 b가 더해진 값을 쓴다고 하자. 수면과 각성의 실제 차이가 d이고 학습한 변화가 c = −3.475 bpm이면, 보정한 절대 오차에서 보정 전 오차를 뺀 값은 다음과 같다.", "Suppose our estimate of the waking mean is off by b, positive if too high. Write d for the true sleep minus wake difference and c = −3.475 bpm for the fitted offset. The change in absolute error is")}</p>
<div class="formula">Δ(b) = |b + c − d| − |b − d|</div>
{controls}
<p>{t("b가 d부터 d − c까지 커지는 동안 Δ는 직선으로 내려가고 나머지 구간에서는 일정하다. 사람별 두 꺾임점을 모두 모으면 그 사이에서는 평균도 직선이다. 부호가 바뀌는 구간에서 보간했다.", "Δ decreases linearly from b = d to d − c and is constant elsewhere. We combined all individual breakpoints. The mean is linear between consecutive knots, so interpolation at a sign change gives its zero.")}</p>
{limits}
<p>{t("예를 들어 기준을 1 bpm 낮게 잡으면 손목에서는 오차가 0.083 bpm 늘고, 심전도에서는 0.608 bpm 줄었다. 마지막 두 열은 한 명씩 돌아가며 뺀 뒤 다시 계산한 경계의 범위다. 손목에서는 누가 빠지느냐에 따라 −1에서 순위가 바뀐다.", "At b = −1, absolute error rises by 0.083 bpm for wrist and falls by 0.608 bpm for ECG. The last two columns give the range of thresholds after dropping one person at a time. For wrist, the ranking at −1 depends on who is left out.")}</p>
<p class="summary">{t("사람마다 b가 달라도 |b| ≤ a라면 평균 변화가 가장 나빠지는 경우는 전원이 −a일 때다. 각 항이 증가하지 않기 때문이다. 표의 경계는 현재 표본의 절대 오차에만 해당한다. 개인에게 허용되는 측정 오차를 뜻하지 않는다.", "Even if reference errors differ, with |b| ≤ a the largest mean change occurs when every b is −a. Each term is nonincreasing. These thresholds describe sample losses. They cannot specify how accurately to measure any individual.")}</p>""",
    )

    methods = [
        ("anchor", t("처음 5분 유지", "Hold first 5 min")),
        ("clock", t("처음 5분과 시간", "Clock")),
        ("continuous", t("계속 잔다고 가정", "Continuous sleep")),
        ("sleep", t("실제 수면 여부", "Observed sleep")),
        ("stage", t("실제 단계", "Observed stages")),
        ("ensemble", t("가상 경로 예측의 평균", "Mean prediction over paths")),
        ("draw", t("가상 경로 오차의 평균", "Mean error over paths")),
    ]

    def losses(stat):
        return p.table(
            t(
                "표 4 · 처음 5분 이후의 30초별 평균 절대 오차 (bpm)",
                "Table 4 · Mean absolute error after minute five (bpm)",
            ),
            [t("입력", "Input"), *names],
            [
                (label, *(n(a["forecast"][stat]["bpm"][key]) for a in pairs))
                for key, label in methods
            ],
        )

    tab = p.switch(
        lang + "-errors",
        [
            (t("원래 오차", "Original errors"), losses("mae")),
            (t("개인별 편향 제거", "Remove nightly bias"), losses("centered")),
        ],
        t(
            "편향 제거는 평가 구간의 평균 잔차를 먼저 뺀 사후 비교다. 인쇄본은 원래 오차다.",
            "Removing each night’s mean residual needs hindsight. Print uses original errors.",
        ),
    )

    def gaps(key):
        return " · ".join(
            interval(a["forecast"]["mae"]["differences"][key + "_minus_clock"])
            for a in pairs
        )

    def sensitivity_gap(key):
        return " / ".join(
            n(a[key]["mae"]["differences"]["stage_minus_clock"]["mean"], True)
            for a in pairs
        )

    add(
        "forecast",
        t("30초별 예측", "Half-minute estimates"),
        t(
            "가상 단계를 넣어도 개선되지 않았다",
            "Simulated stages did not improve the forecast",
        ),
        f"""
<p>{t("처음 5분의 30초별 중앙값에서 다시 중앙값을 구했다. 이를 유지하거나, 시간으로 이후 변화를 예측했다. 실제 단계나 수면 여부를 추가한 경우에는 평가할 구간의 판독값까지 제공했다. 이 정보는 미래를 예측할 때는 없다.", "We took the median of bin medians in the first five minutes. We held it constant or used elapsed time to predict changes. Observed stage and sleep inputs include the label of the interval being estimated. That label is unavailable in advance.")}</p>
<p>{t("별도 Sleep-EDF 자료에서 학습한 모형으로 2,048개 경로를 만들고 모두에게 같은 경로를 썼다. 오차는 개인 안에서 먼저 평균했다. 선형 모형이므로 단계 지표를 평균한 후 예측해도 경로별 예측 평균과 같다.", "A generator trained separately on Sleep-EDF produced 2,048 paths shared by all participants. We averaged errors within people first. Linearity makes predicting from mean stage indicators equivalent to averaging path predictions.")}</p>
{tab}
<p class="compact">{t("시간 모형과 비교한 평균 오차 변화와 95% 구간 · 손목, 심전도 순서", "Mean error changes versus clock and 95% intervals, wrist then ECG")}</p>
<div class="formula">{t("실제 단계", "Observed")}　{gaps("stage")}<br>{t("가상 평균", "Simulated")}　{gaps("ensemble")}</div>
<p class="compact">{t("처음 1분만으로 맥박을 잡아도 같은 5분 이후를 평가했다. 이때 실제 단계와 시간 모형의 오차 차이는", "Using only the first minute to set pulse and still scoring after minute five, the observed-stage changes were")} {sensitivity_gap("one_minute")} bpm. {t("단계 판독 시각을 30초 당기거나 늦추면 각각", "Moving labels 30 s earlier and later gave")} {sensitivity_gap("earlier")}, {sensitivity_gap("later")} bpm. {t("세 점검 모두 가상 평균의 오차는 시간 모형보다 컸다.", "The simulated mean still lost to the clock in all three checks.")}</p>
<p class="small">{t("절댓값의 볼록성 때문에 개별 경로의 오차 평균은 예측을 먼저 평균한 경우보다 작을 수 없다. 실제 차이는 각각 0.209와 0.210 bpm이었다. 이 비교로 가상 경로의 변동성이 실제와 같은지 알 수는 없다.", "Convexity makes mean absolute loss across paths at least as large as the loss of their mean prediction. The gaps were 0.209 and 0.210 bpm. This comparison cannot assess the realism of fluctuations across paths.")}</p>""",
    )
    game = p.table(
        t(
            "표 5 · 실제 각성 평균과 실제 단계가 주어졌을 때의 평균 절대 오차 (bpm)",
            "Table 5 · Mean absolute errors with measured wake mean and true labels (bpm)",
        ),
        [t("반응", "Response"), *names],
        [
            (label, *(n(d["display"]["mae"]["bpm"][key]) for d in pairs))
            for key, label in [
                ("zero", t("기준값 고정", "Reference only")),
                ("binary", t("수면 여부", "Asleep or awake")),
                ("stage", t("단계별", "By stage")),
            ]
        ],
    )

    def display_gap(test):
        return interval(test["display"]["mae"]["differences"]["stage_minus_binary"])

    add(
        "body",
        t("모의 인체", "The simulated body"),
        t("침실 시계가 표시하는 값", "Reading the bedside clock"),
        f"""
<p>{t("집은 예측에 쓴 처음 5분의 맥박을 알지 못한다. 대신 인물의 안정 시 맥박에서 시작해 자는 동안의 목표를 바꾼다. 오를 때 0.65분, 내려갈 때 2.1분의 시간 상수로 목표에 접근한다.", "The home has no measured five-minute pulse. It starts with a resting value and changes the target during sleep. The rate approaches the new target with time constants of 0.65 min when rising and 2.1 min when falling.")}</p>
<div class="formula">h(t + Δt) = H + (h(t) − H) exp(−Δt / τ)</div>
<p>{home} · {t("안정 시 57.3 bpm이면 가상 수면의 목표 H는 53.82 bpm이다. 10분 뒤 모의 맥박은 약 53.9 bpm이다. 기본 일정에서 이 변화는 꺼져 있다.", "A waking rate of 57.3 bpm gives a sleep target H of 53.82 bpm. Ten minutes later the illustrative rate is about 53.9 bpm. The full-day effect is off by default.")}</p>
<p>{lab} · {t("‘여기서 B 깨우기 → 맥박 → 10분’을 고른다. 30초마다 뽑은 단계에 따라 계산한다. ‘단계별’은 표 2의 학습값 중 해당 단계의 차이를 쓴다. 두 경우 모두 수면 단계는 맥박을 보지 않고 생성된다.", "Select Wake B here, Pulse and 10 min. Labels are sampled every half minute. By stage uses the corresponding training offset in Table 2. Pulse never determines which label is drawn.")}</p>
{game}
<p class="small">{t("표 5는 그날 밤의 실제 각성 평균과 판독값을 나중에 넣은 점검이다. 실제로 알 수 없는 정보를 썼다. 단계별 반응은 단순 수면 반응과 비교해 일관된 우위가 없었다.", "Table 5 is a check with hindsight. It supplies the true labels and waking mean. The richer response had no consistent advantage over using a single sleep target.")}</p>
<div class="formula">{t("단계별 반응 − 수면 여부 반응 · 95% 구간", "Stage minus binary response · 95% intervals")}<br>{names[0]}　{display_gap(wrist)} bpm<br>{names[1]}　{display_gap(ecg)} bpm</div>
<p class="summary">{t("처음 5분을 각성 평균 대신 쓰면 수면 평균의 오차 변화도 달라졌다. 이 시간에 이미 잠들었을 수 있다.", "Replacing the true waking mean by the first five minutes changed the mean-sleep comparison. Sleep could already have begun.")}<br>{names[0]}　{interval(bias["wrist"]["initial_level"]["difference"])} bpm<br>{names[1]}　{interval(bias["ecg"]["initial_level"]["difference"])} bpm</p>""",
    )

    trail = " · ".join(
        ref(file, title)
        for file, title in [
            ("NIGHT_PULSE_PLAN.md", t("분할", "Split")),
            ("NIGHT_PULSE_LOCK.md", t("모형 고정", "Frozen models")),
            ("NIGHT_PULSE_EXTERNAL_PLAN.md", t("외부 평가 계획", "ECG plan")),
            ("NIGHT_PULSE.md", t("재현 절차와 표", "Reproduction")),
            ("night_pulse_bias.json", t("기준 오차", "Bias results")),
        ]
    )
    works = [
        (
            "10.13026/hmhs-py35",
            "Walch · PhysioNet (2019)",
            "Motion and heart rate from a wrist-worn wearable and labeled sleep from polysomnography",
        ),
        (
            "10.1093/sleep/zsz180",
            "Walch et al. (2019)",
            t("손목 센서와 수면 단계", "Wrist signals and staging"),
        ),
        (
            "10.13026/C23K5S",
            "Moody · PhysioNet (1999)",
            "MIT-BIH Polysomnographic Database",
        ),
        (
            "10.13026/C2X676",
            "Kemp et al. · PhysioNet (2018)",
            "Sleep-EDF Database Expanded",
        ),
        ("10.1161/01.CIR.101.23.e215", "Goldberger et al. (2000)", "PhysioNet"),
        (
            "10.3389/fphys.2021.623401",
            "Shirota et al. (2021)",
            t("수면검사 첫날과 적응", "Adaptation to the first laboratory night"),
        ),
    ]
    cites = "\n".join(
        f"<li>{p.link('https://doi.org/' + doi, who)} · {what}</li>"
        for doi, who, what in works
    )
    add(
        "record",
        t("방법과 재현", "Methods and reproduction"),
        t("다른 밤에 적용하기 전에", "Before applying this to another night"),
        f"""
<p>{t("처음 5분의 맥박을 L, 각 구간이 끝나는 시각을 t분, f(t) = 1 − exp(−t/3)이라 했다. 시간 모형의 입력은 f(t), 1 − exp(−t/40), t/360과 f(t)(L − 65)/10이다. 다른 모형은 수면 여부 하나 또는 단계 지표 네 개와 각 지표의 2·10분 지수 평활값을 더했다.", "Write L for the initial five-minute rate, t for minutes to each interval end and f(t) = 1 − exp(−t/3). The clock uses f(t), 1 − exp(−t/40), t/360 and f(t)(L − 65)/10. Other models add a sleep bit or four stage indicators, each also smoothed over 2 and 10 minutes.")}</p>
<p>{t("결측 단계는 이력 계산에만 직전 단계를 썼고 처음에는 각성으로 뒀다. L에서 변한 양을 릿지 회귀로 추정했다. 개인별 평균 제곱오차에 같은 가중치를 두고 계수 제곱합에 0.01을 곱해 더했다. 95% 구간은 사람 단위로 짝을 유지해 10,000회 복원 추출한 백분위다. 학습 불확실성과 다중비교 보정은 포함하지 않았다.", "We carried missing labels forward for history only, starting awake. Ridge regression estimated changes from L, averaging squared error equally across people with a 0.01 squared-norm penalty. Descriptive 95% percentile intervals use 10,000 paired participant resamples. They exclude training uncertainty and multiplicity adjustment.")}</p>
<p class="summary">{t("손목 시험을 본 뒤 심전도 평가 방법을 고정했다. 두 집단은 나이, 평가 이유, 센서와 시작 시각이 다르다. 한밤 자료만으로 다음 날, 낮잠, 6시간 이후의 변화 또는 진료 판단을 검증할 수 없다.", "We fixed the ECG evaluation after seeing wrist results. Age, referral, sensors and time origins differ. One recording cannot establish performance on another night, in naps, beyond six hours or in clinical decisions.")}</p>
<h3>{t("원자료와 문헌", "Sources")}</h3>
<ol class="cites">{cites}</ol>
<p class="small">{t("PhysioNet의 위 세 자료(1.0.0)를 사용해 시각을 맞추고 모형과 집단별 오차를 구했다.", "Contains information from the three PhysioNet datasets above, each v1.0.0, adapted for alignment, model training and aggregate checks.")} {p.link("https://opendatacommons.org/licenses/by/1-0/", "ODC-By 1.0")}</p>
<p class="small">{trail}</p>""",
    )
    return p.pages(lang, 19, t("수면과 맥박", "Sleep and pulse"), items)


def render():
    """Generate the sleep pulse article in two languages."""
    return p.render(
        "기준 맥박이 1 bpm 다르면 · A 1 bpm reference error", article, load()
    )


if __name__ == "__main__":
    p.run(PAPER, render)
