"""Create the bilingual recognition and 15-second forecasting report."""

from __future__ import annotations

import argparse

if __package__:
    from . import activity_change_paper as a
else:
    import activity_change_paper as a

e = a.e
p, n, table, pct = e.p, e.n, e.table, a.pct
SITE, BASE, linkset, section = a.SITE, a.BASE, a.linkset, a.section
PAGE = e.PAGE.with_name("motion-forecast.html")
STYLE = """
.outcomes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));background:#e5ece8;gap:2px}
.outcomes div{padding:14px 16px;background:#ebf2ee}
.outcomes div+div{background:#d1e5dd}
.outcomes div:last-child{background:#f5e8dc}
.outcomes span{display:inline}
.outcomes b{display:block;color:#005b52;font:normal 1.5rem Georgia,serif;font-variant-numeric:tabular-nums}
.outcomes div:last-child b{color:#943a17}
.arc{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.arc+div{margin-top:9px}
.arc strong{display:block;font-size:.94em}
.arc .stack{display:flex;gap:1px;height:14px;margin-top:5px}
.arc .stack i{display:block;background:#096b60}
.arc .stack i+i{background:#b95427}
.arc .stack i:last-child{background:#c3d1cd}
.arc small{margin-top:5px}
.meters{display:grid;gap:6px;font-size:.91em}
.met{display:grid;grid-template-columns:1fr 1.4fr 1.4fr;gap:9px;align-items:center}
.met>div{display:grid;grid-template-columns:1fr 3.3rem;align-items:center;font-variant-numeric:tabular-nums;text-align:right}
.met i,.met u{display:block;background:#e1e8e5;height:8px}
.met u{background:#005e55}
.met div+div u{background:#a5411e}
.met small{text-align:right}
.note-forecast{font-size:.91rem}
@media(max-width:600px){
 .outcomes div{padding:8px}.outcomes b{font-size:1.15rem}
 .outcomes small{font-size:.75rem}
 .met{font-size:.89em;gap:4px;grid-template-columns:1fr 1.1fr 1.1fr}
 .met>div{display:flex;flex-direction:column-reverse;align-items:end}
 .met>div i{width:100%}
 .met u,.met i{height:5px}
 .meters{padding:10px}
 .arc{gap:10px}
 table{font-size:11px}
 td,th{padding-inline:3px}
}
@media(max-width:370px){
 .outcomes div{padding:6px}
 .outcomes b{font-size:1.05rem}
 table{font-size:10.4px}
 td,th{padding-inline:2px}
}
@media print{
 .arc{gap:16px}.arc small{font-size:9pt}
 .arc .stack{height:10px}
 .outcomes div{padding:8px 10px}
 .meters{gap:4px;padding:10px 14px}
 .met{font-size:9pt}
 .note-forecast{font-size:10pt}
 .refs{font-size:9pt}
}
"""
names = {
    "carry": p("현재 유지", "Carry"),
    "transition": p("전이표", "Table"),
    "future": p("직접 예측", "Direct"),
    "uniform": p("같은 비율", "Equal"),
    "fixed": p("고정 비율", "Fixed"),
    "current": p("현재 3초", "Present"),
    "context": p("최근 30초", "History"),
    "online": p("과거 오차로 보정", "Feedback"),
}
actions = [
    p("걷기", "Walk"),
    p("달리기", "Run"),
    p("짧은 보폭", "Shuffle"),
    p("계단 오르기", "Upstairs"),
    p("계단 내려가기", "Downstairs"),
    p("서기", "Stand"),
    p("앉기", "Sit"),
    p("눕기", "Lie"),
    p("자전거", "Cycle"),
]


def lead(d, m):
    issue = e.get("daily_motion_replay")["stop"]
    forecasts = e.get("daily_context_replay")["stop"][9]["context"]["p"]
    target = issue["frames"][14]["observed"]
    now = d["now"]["methods"]["pair"]
    at = m["next"]["methods"]["transition"]
    changed = m["changed"]["methods"]["transition"]
    head = p("15초 뒤에도 걷고 있을까?", "Will they still be walking in 15 seconds?")
    values = e.highlight(
        [
            (pct(now["accuracy"]), p("현재 동작 · 두 센서", "Recognizing the present")),
            (pct(at["accuracy"]), p("15초 뒤 · 전이표", "15 seconds ahead · Table")),
            (
                pct(changed["accuracy"]),
                p("동작이 바뀐 경우 · 전이표", "When activity changed · Table"),
            ),
        ]
    )

    def bar(text, q):
        return f"""<div><strong>{text}</strong><div class="stack" aria-hidden="true">
        <i style="width:{pct(q[0])}"></i><i style="width:{pct(q[5])}"></i><i style="flex:1"></i></div>
        <small>{actions[0]} {pct(q[0])} · {actions[5]} {pct(q[5])}</small></div>"""

    filtered = at["select"]["0.8"]
    error = m["postHocChangedAt80"]["transition"]
    return f"""
    <header><div class="kicker">68 &nbsp; / &nbsp; {
        p("일상 동작 · 연구 초안", "Daily movement · Research draft")
    }</div>
    <h1>{head}</h1><p>{
        p(
            "허리와 허벅지에 단 센서로 지금 무엇을 하는지 알아보고, 15초 뒤의 동작을 예측했습니다. 평균 정확도는 대부분의 사람이 같은 동작을 이어가는 시간에 크게 좌우됐습니다.",
            "We used two accelerometers to recognize what someone was doing and forecast the activity 15 seconds later. The average accuracy depended heavily on how often an activity continued.",
        )
    }</p>
    <div class="byline">Human World Model · {
        p(
            "공개 자료 분석 · 심사 전",
            "Reanalysis of public recordings · Before peer review",
        )
    }</div></header>
    {values}
    <p class="hint">{
        p(
            "70~95세 18명에게 각자 같은 비중을 줬습니다. 현재 판정은 14,932구간, 15초 뒤 예측은 13,776구간, 그중 분류가 달라진 경우는 2,409구간입니다.",
            "We weighted 18 people aged 70–95 equally. There were 14,932 present decisions, 13,776 eligible forecasts and 2,409 forecasts with a different activity at the target.",
        )
    }</p>
    <h3>{
        p(
            "걷다가 멈춘 159개 구간을 다시 보면",
            "Looking back at 159 walks that ended in standing",
        )
    }</h3>
    <div class="outcomes">
      <div><b>0–27 s</b><small>{p("동작 이력 9개", "Nine past intervals")}</small></div>
      <div><b>27–30 s</b><small>{
        p("현재 신호와 예측", "Observe and predict")
    }</small></div>
      <div><b>42–45 s</b><small>{
        p("목표 구간의 영상 판정", "Target video label")
    }</small></div>
    </div>
    <figure><figcaption>{
        p(
            "그때의 예측과 나중에 확인한 동작",
            "What the model predicted and what followed",
        )
    }</figcaption>
     <div class="arc">{bar(p("30초 이력 모델", "History forecast"), forecasts)}{
        bar(p("실제 비율", "Video shares"), target)
    }</div>
     <small>{
        p(
            "초록은 걷기, 주황은 서기, 회색은 나머지 일곱 동작입니다. 30초와 45초의 영상 판정을 보고 고른 집단입니다. 구간별로 예측하고 참여자별 평균을 다시 평균했습니다.",
            "Green shows walking, orange standing and gray all seven other activities. We selected these clips by their video labels at 30 and 45 s. We averaged the forecasts within each person and then across people.",
        )
    }</small></figure>
    <p>{
        p(
            "이 예시의 45초 영상 판정은 선택 조건상 전부 서기입니다. 사람마다 멈춘 시점은 달랐을 수 있습니다. 성능은 아래에서 모든 평가 구간으로 계산합니다.",
            "By selection, every clip has a standing label at 45 s. People could have stopped at different times. We measure performance below using all eligible intervals.",
        )
    }</p>
    <p class="caution">{
        p(
            f"전이표가 80% 이상 확신한 예측의 전체 적중률은 {pct(filtered['accuracy'])}였습니다. 하지만 그중 실제 동작이 달라진 {error['n']}개에서는 하나도 맞히지 못했습니다.",
            f"Table was {pct(filtered['accuracy'])} accurate among forecasts with at least 80% top probability. It missed every one of the {error['n']} retained windows in which the activity changed.",
        )
    }</p>
    {
        linkset(
            [
                ("/daily/context", "3D에서 비교", "Compare in 3D"),
                ("/daily/forecast", "15초 뒤 예측", "15-second forecasts"),
            ]
        )
    }"""


def recognition(d):
    metrics = d["now"]["methods"]
    single, pair = metrics["back"], metrics["pair"]
    comp = a.interval(pair["vs"]["back"])
    detail = []
    for j, row in enumerate(pair["classes"]):
        if row is None:
            continue
        other = single["classes"][j]
        detail.append(
            (actions[j], f"{row['n']:,}", pct(other["recall"]), pct(row["recall"]))
        )
    grid = table(
        p("영상 판정별로 맞힌 비율", "Recall by video activity"),
        [
            p("동작", "Activity"),
            p("구간", "Windows"),
            p("허리", "Back"),
            p("두 센서", "Both"),
        ],
        detail,
    )
    descent = pair["classes"][4]

    def stat(row):
        return f"{pct(row['accuracy'])} · {n(row['brier'], 4)}"

    return f"""
    {
        section(
            "recognition",
            1,
            p("현재 동작 인식", "Recognition"),
            p("허벅지 센서를 더하면 무엇이 달라질까?", "What did a second sensor add?"),
        )
    }
    <p>{
        p(
            "HARTH 참여자 22명의 3초 단위 가속도를 사용해 신경망을 학습했습니다. 허리 뒤와 오른쪽 허벅지 앞의 두 센서에서 축별 평균, 움직임의 크기, 주파수별 진폭과 반복성을 구했습니다. 고령층 자료인 HAR70+에서 학습을 마친 모델을 비교했습니다.",
            "We trained neural networks on three-second windows from 22 HARTH participants. We summarized axis means, movement amplitude, frequency bands and autocorrelation at the lower back and front of the right thigh. We then compared the frozen models in HAR70+.",
        )
    }</p>
    <div class="metricline">
       <div><b>{stat(single)}</b><small>{
        p("허리만 · 정확도와 Brier 점수", "Back only · accuracy and Brier")
    }</small></div>
       <div><b>{stat(pair)}</b><small>{
        p("두 센서 · 정확도와 Brier 점수", "Both sensors · accuracy and Brier")
    }</small></div>
    </div>
    <p>{
        p(
            "두 센서를 썼을 때 18명 모두에서 확률 오차가 줄었습니다. 각 동작의 예측 확률과 정답의 제곱 차이를 합친 Brier 점수의 평균 차이와 95% 구간은 다음과 같습니다.",
            "With both sensors, probability error decreased in all 18 participants. We sum squared probability errors across activities to get the Brier score. The mean difference and 95% interval for both sensors minus back alone were",
        )
    } <b>{comp}</b>.</p>
    <p>{
        p(
            f"온도 보정은 가장 높은 확률의 동작을 그대로 두고 확률의 크기를 조절합니다. 두 센서의 점수는 {n(metrics['pair_raw']['brier'], 4)}에서 {n(pair['brier'], 4)}로 낮아졌지만 허리만 쓴 모델은 {n(metrics['back_raw']['brier'], 4)}에서 {n(single['brier'], 4)}로 높아졌습니다.",
            f"Temperature scaling adjusts probabilities while preserving the leading label. Brier fell from {n(metrics['pair_raw']['brier'], 4)} to {n(pair['brier'], 4)} with both sensors and rose from {n(metrics['back_raw']['brier'], 4)} to {n(single['brier'], 4)} with the back alone.",
        )
    }</p>
    {grid}
    <p class="hint">{
        p(
            "이 표의 분모는 참여자별 가중치를 적용하기 전의 구간 수입니다. 영상에 달리기와 자전거는 없었지만 아홉 범주를 모두 유지했습니다. 두 센서는 자전거를 21번 잘못 골랐습니다.",
            "The table pools window counts before participant weighting. We kept all nine classes even though the evaluation set contained no running or cycling. Both sensors together incorrectly predicted cycling 21 times.",
        )
    }</p>
    <p class="caution">{
        p(
            f"계단 하강 {descent['n']}개 중 {descent['predictions'][0]}개를 걷기, {descent['predictions'][2]}개를 짧은 보폭, {descent['predictions'][3]}개를 계단 오르기로 잘못 읽었습니다. 맞힌 것은 {descent['predictions'][4]}개였습니다. 계단 하강 표본이 적어 다른 환경의 오차율을 정밀하게 추정하기 어렵습니다.",
            f"Of {descent['n']} descents, the model called {descent['predictions'][0]} walking, {descent['predictions'][2]} shuffling and {descent['predictions'][3]} upstairs. It correctly identified {descent['predictions'][4]}. Too few descent windows were observed to estimate performance precisely in other settings.",
        )
    }</p>
    {
        linkset(
            [
                ("/daily/down", "하강 오인식", "Inspect a descent"),
                ("/daily/split", "근육과 골격", "Muscle and bone"),
            ]
        )
    }</section>"""


def forecasts(d, m):
    rows = m["next"]["methods"]
    main = d["next"]["methods"]["future"]["vs"]["carry"]
    combo = m["next"]["comparisons"]
    diff = combo["context-transition"]
    raw = d["next"]["methods"]["transition"]["vs"]["future"]
    matrix = table(
        p(
            "15초 뒤의 확률 오차와 정확도",
            "Probability error and accuracy at 15 seconds",
        ),
        [
            p("모델", "Model"),
            "Brier",
            p("전체", "All"),
            p("유지", "Same"),
            p("변경", "Changed"),
        ],
        [
            (
                name,
                n(rows[k]["brier"], 4),
                pct(rows[k]["accuracy"]),
                pct(m["same"]["methods"][k]["accuracy"]),
                pct(m["changed"]["methods"][k]["accuracy"]),
            )
            for k, name in names.items()
        ],
    )
    return f"""
    {
        section(
            "forecast",
            2,
            p("15초 뒤 동작", "15-second forecasts"),
            p(
                "최근 이력은 전이표를 넘지 못했습니다",
                "A short history did not beat the table",
            ),
        )
    }
    <p>{
        p(
            "현재 유지 모델은 두 센서로 얻은 현재 동작 확률을 그대로 냅니다. 전이표는 이 확률에 학습한 9×9 전이행렬을 곱합니다. 직접 예측은 지금의 3초 신호에서 다음 목표를 바로 추정하는 신경망입니다.",
            "Carry repeats the present two-sensor probabilities. Table multiplies them by a learned nine-by-nine transition matrix. Direct uses a separate network to predict the future from the current three seconds.",
        )
    }</p>
    {matrix}
    <p class="hint">{
        p(
            "마지막 세 열은 정답을 맞힌 비율입니다. 영상 판정이 같은 11,367개와 달라진 2,409개를 사후에 나눴습니다. 중간에 일어났다가 다시 앉아도 두 끝이 같으면 유지입니다. 각 열에서 18명에게 같은 비중을 줬습니다.",
            "The last three columns show accuracy. The endpoint labels agreed in 11,367 windows and differed in 2,409. A person can stand up and sit down again between two matching labels. Each column weights the 18 people equally.",
        )
    }</p>
    <h3>{p("두 연구의 1차 비교", "Two primary comparisons")}</h3>
    <p>{
        p(
            "첫 연구에서 직접 예측은 18명 중 15명에서 현재 유지보다 Brier 점수가 낮았습니다. 평균 차이는",
            "In the first study, Direct reduced Brier score against Carry in 15 of 18 people. The difference was",
        )
    } <b>{a.interval(main)}</b>.
    {
        p(
            "추가 비교에서는 전이표가 직접 예측보다 더 나았습니다. 차이는",
            "In a secondary comparison, Table did even better than Direct. The difference was",
        )
    } <b>{a.interval(raw)}</b>.</p>
    <p>{
        p(
            "이를 보고 세 확률을 섞는 방법 다섯 가지를 새로 시험했습니다. 비중을 같게 하거나, 학습 자료에서 고정하거나, 현재 신호 또는 최근 30초로 정했습니다. 마지막 모델은 15초 전 예측과 현재 추정의 차이로 비중을 계속 보정했습니다.",
            "Those results motivated five mixtures. We used equal weights, fitted constants or weights learned from the present window or up to 30 seconds of history. Feedback adjusted the history weights by comparing forecasts made 15 seconds earlier with present recognition.",
        )
    }</p>
    <p class="caution">{
        p(
            "두 번째 연구에서 이력 모델과 전이표의 차이는",
            "The follow-up difference between History and Table was",
        )
    } <b>{a.interval(diff)}</b>. {
        p(
            "18명 중 6명에서만 오차가 줄었습니다. 비교 대상이 된 전이표는 유지 구간에서 강했고, 동작이 바뀐 구간에서는 직접 예측의 정확도가 가장 높았습니다. 변경 여부를 미리 알아서 고를 수는 없습니다.",
            "Only six people improved. Table did well on unchanged activities. Direct had the best accuracy when the activity changed. This split is unknown at decision time.",
        )
    }</p>
    <p class="hint">{
        p(
            "이력 모델은 평균적으로 현재 유지에 26.0%, 전이표에 29.6%, 직접 예측에 44.4%의 비중을 줬습니다. 과거 오차로 보정하자 변경 구간의 Brier 점수는 0.00626 줄고, 유지 구간은 0.00192 늘었습니다. 이 차이는 추가 분석입니다.",
            "History assigned mean weights of 26.0% to Carry, 29.6% to Table and 44.4% to Direct. Feedback reduced Brier by 0.00626 when activity changed and increased it by 0.00192 otherwise. These subgroup differences are exploratory.",
        )
    }</p>
    {
        linkset(
            [
                ("/daily/manual", "직접 비율 조절", "Adjust weights"),
                ("/daily/online", "이전 예측으로 보정", "Inspect feedback"),
            ]
        )
    }</section>"""


def selection(m):
    def at(key, group="next", cutoff="0.8"):
        return m[group]["methods"][key]["select"][cutoff]

    def meter(x):
        return f'<div><i><u style="width:{pct(x)}"></u></i>{pct(x)}</div>'

    bars = []
    selected = []
    for k in ("transition", "future", "context", "online"):
        allrows, changed = at(k), at(k, "changed")
        diag = m["postHocChangedAt80"][k]
        if diag["n"] != diag["matchesVideoNow"] or diag["correct"]:
            raise ValueError("Check persistence result")
        bars.append(
            f'<div class="met"><b>{names[k]}</b>{meter(allrows["coverage"])}{meter(changed["coverage"])}</div>'
        )
        selected.append(
            [
                names[k],
                f"{allrows['n']:,}",
                pct(allrows["accuracy"]),
                f"{diag['correct']} / {diag['n']}",
            ]
        )
    title = p("80% 기준에서 남은 예측", "Retained forecasts at the 80% cutoff")
    head = [
        p("모델", "Model"),
        p("채택 수", "Kept"),
        p("적중률", "Accuracy"),
        p("변경 시 정답 수", "Hits if changed"),
    ]
    lo = at("transition", "changed", "0.6")
    high = at("context", "changed")
    return f"""
    {
        section(
            "confidence",
            3,
            p("확률과 선택", "Confidence and selection"),
            p(
                "확신이 높아도 바뀌는 순간을 놓쳤습니다",
                "High confidence left a blind spot",
            ),
        )
    }
    <p>{
        p(
            "확률이 가장 높은 동작 하나를 골라 그 확률이 기준에 미치지 못하면 보류했습니다. 80%로 설정하면 전이표가 전체의 절반만 남깁니다. 실제로 동작이 바뀐 경우에는 열 번 중 한 번만 남깁니다.",
            "We kept each leading activity only if its probability reached the cutoff. At 80%, Table kept half its forecasts overall. Among activities that changed it kept just one in ten.",
        )
    }</p>
    <figure class="meters"><figcaption>{
        p("얼마나 많은 예측을 남겼나?", "How much of the sample remained?")
    }</figcaption>
      <div class="met"><small></small><small>{
        p("모든 구간", "All windows")
    }</small><small>{p("변경 구간", "Changed windows")}</small></div>
      {"".join(bars)}
      <small>{
        p(
            "두 막대의 눈금은 모두 0~100%입니다. 초록은 전체, 주황은 변경 구간에서의 채택률입니다.",
            "Both scales run from zero to 100%. Green gives overall coverage and orange gives coverage within changed activities.",
        )
    }</small>
    </figure>
    {table(title, head, selected)}
    <p class="hint">{
        p(
            "채택 수와 마지막 열의 분모는 원래 구간 수입니다. 채택률과 적중률은 참여자별 비중을 같게 준 뒤 계산합니다. 한 사람의 여러 구간이 겹칠 수 있습니다. 네 모델이 남긴 구간도 서로 겹칩니다.",
            "Kept and the last column use raw counts. Coverage and accuracy use equal person weights before conditioning. Intervals from a person are dependent, and the retained samples overlap across methods.",
        )
    }</p>
    <h3>{p("오류를 다시 따라가 보니", "Following the errors back")}</h3>
    <p>{
        p(
            f"사후에 확인한 결과, 네 모델이 남긴 변경 구간에서는 예측한 동작이 모두 시작 시점의 영상 판정과 같았습니다. 이력 모델의 {high['n']}개는 {high['people']}명에게서 나왔습니다. 유지될 것이라는 예측은 동작이 실제로 바뀐 경우에는 정의상 틀립니다.",
            f"In a post hoc check, every retained forecast on changed windows matched the starting video label for these four models. The {high['n']} History calls came from {high['people']} people. A forecast of persistence must be wrong once we condition on change.",
        )
    }</p>
    <p class="caution">{
        p(
            f"기준을 60%로 내리면 전이표가 변경 구간의 {pct(lo['coverage'])}를 채택했지만, 그중 맞힌 비율은 {pct(lo['accuracy'])}였습니다. 여기서는 높은 확률만으로 안전한 행동 시점을 정할 수 없습니다.",
            f"Lowering the cutoff to 60% raised Table coverage of changed activities to {pct(lo['coverage'])}. Accuracy on those calls was {pct(lo['accuracy'])}. These probabilities cannot establish a safe time to act.",
        )
    }</p>
    {
        linkset(
            [
                ("/daily/results", "기준별 비교", "Inspect cutoffs"),
                ("/daily/return", "다시 걷기", "Return to walking"),
            ]
        )
    }</section>"""


def methods(d, m):
    refs = [
        (
            "https://doi.org/10.24432/C5NC90",
            "Logacjov, Kongsvold, Bach, Bårdstu &amp; Mork · HARTH · CC BY 4.0",
        ),
        (
            "https://doi.org/10.24432/C5CW3D",
            "Logacjov &amp; Ustad · HAR70+ · CC BY 4.0",
        ),
        (
            "https://doi.org/10.3390/s23052368",
            p(
                "Ustad 등 · 고령층의 활동 인식",
                "Ustad et al. · Activity recognition in older adults",
            ),
        ),
        (
            BASE + "/commit/" + d["plan"],
            p("동작 인식과 15초 예측 계획", "Initial recognition and forecasting plan"),
        ),
        (
            BASE + "/commit/0ed5746c",
            p(
                "첫 외부 평가 전 고정한 모델",
                "Models frozen before first external evaluation",
            ),
        ),
        (
            BASE + "/commit/" + m["plan"],
            p("이력 모델의 후속 평가 계획", "Exploratory history study plan"),
        ),
        (
            BASE + "/commit/" + m["freeze"],
            p(
                "후속 모델 가중치와 단위 검사",
                "Locked combination weights and unit tests",
            ),
        ),
        (
            BASE + "/blob/main/tools/evidence/DAILY_MOTION_REPRODUCE.md",
            p("원자료와 재현 절차", "Archives and reproduction"),
        ),
        (
            BASE + "/blob/main/tools/evidence/DAILY_CONTEXT.md",
            p("수식과 전체 결과", "Mixtures and complete results"),
        ),
        (
            "./activity-change.html",
            p("별도 과제 · 변화 시점 감지", "Related analysis · Detecting changes"),
        ),
    ]
    items = "".join(f'<li><a href="{url}">{text}</a></li>' for url, text in refs)
    return f"""
    {
        section(
            "methods",
            4,
            p("방법과 자료", "Methods and data"),
            p("누구의 기록으로 무엇을 학습했나?", "Who contributed to each stage?"),
        )
    }
    <h3>{p("학습과 보정", "Training and calibration")}</h3>
    <p>{
        p(
            "HARTH에서 3초 입력 41,406개를 만들었습니다. 축별 평균과 진폭, 주파수 대역, 자기상관과 축간 상관으로 한 위치당 51개 특징을 구했습니다. 100 Hz 기록은 이웃한 두 샘플씩 평균했습니다. 현재와 미래의 영상 판정은 각각 3초 안의 최빈값이며 동률이면 마지막에 나온 동작을 썼습니다.",
            "We obtained 41,406 three-second inputs from HARTH. Means, amplitudes, frequency bands, autocorrelations and axis correlations yielded 51 features per site. We averaged adjacent pairs for 100 Hz data. Each reference was the most frequent activity in the three seconds, breaking ties by the last occurrence.",
        )
    }</p>
    <p>{
        p(
            "각 신경망 모형은 은닉 유닛 32개짜리 네트워크 세 개의 확률을 평균했습니다. 학습 참여자를 다섯 묶음으로 나눠 각자 제외됐을 때의 출력으로 온도를 보정했습니다. 목표까지 기록이 이어진 38,848개에서 이력 모델을 학습했습니다. 이력은 30초 이내이고 보정 상태는 더 오래 이어질 수 있습니다. 기록이 끊기면 둘 다 초기화했습니다.",
            "We averaged probabilities from three networks with 32 hidden units each per neural model. Temperature calibration used pooled predictions from five held-person folds. We trained the mixtures on 38,848 forecasts with follow-up. History spans at most 30 s. Feedback can last longer. Both reset at gaps.",
        )
    }</p>
    <h3>{p("검증 범위", "Scope of validation")}</h3>
    <p>{
        p(
            "HAR70+에서는 14,932개 중 1,156개에 15초 뒤 판정이 없었습니다. 모형별 오차의 차이는 개인별 평균을 짝지어 10,000번 복원 추출하고 2.5, 97.5 백분위로 구간을 표시했습니다. 모델 재학습이나 여러 비교로 인한 불확실성은 반영하지 않습니다.",
            "Of 14,932 HAR70+ windows, 1,156 lacked a future target. We resampled paired participant means 10,000 times. Intervals show the 2.5th and 97.5th percentiles, conditional on the fitted models and unadjusted for multiple comparisons.",
        )
    }</p>
    <p>{
        p(
            "오차의 차이는 앞 모델에서 뒤 모델을 뺀 값이며 음수일 때 앞 모델이 더 정확합니다. 보류 분석에서는 사람별 가중치를 먼저 부여한 후 채택한 구간의 가중치를 합쳤습니다. 그중 맞힌 구간의 가중치가 차지하는 비율이 적중률입니다.",
            "A negative difference favors the first model. For confidence filtering we assigned person weights before applying the cutoff. Accuracy is the share of retained weight placed on correct forecasts.",
        )
    }</p>
    <p class="side">{
        p(
            "두 번째 연구는 첫 결과를 보고 같은 평가 집단을 재사용한 탐색 연구입니다. 미리 움직이려는 의도를 센서로 알 수 있는지는 다른 참여자에게 검증해야 합니다. 3D는 가능한 움직임의 예시입니다. 개인의 관절 각도나 낙상 위험은 추정하지 않았습니다.",
            "The follow-up reused the evaluation cohort after seeing the first results. Testing signals of movement intent will require new participants. The 3D view illustrates plausible motions. We did not estimate individual joint angles or fall risk.",
        )
    }</p>
    <h3>{p("출처와 재현", "Sources and reproduction")}</h3>
    <ol class="refs">{items}</ol>
    <p class="hint">{
        p(
            "두 자료는 UCI에서 제공됩니다. 전처리와 모델, 평가 결과는 이 프로젝트의 재분석입니다.",
            "Both datasets are available through UCI. Processing, models and comparisons are our own reanalysis.",
        )
    }</p></section>"""


def render():
    d = a.verified("daily_posture")
    m = a.verified("daily_context")
    if (
        d["digest"] != m["base"]
        or d["next"]["n"] != m["next"]["n"]
        or m["next"]["people"] != 18
    ):
        raise ValueError("Expected the same held-out subjects")
    return f"""<!doctype html>
<html lang="ko">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>15초 뒤에도 걷고 있을까? · Forecasting daily movement · Human World Model</title>
<style>{e.CSS}{e.STYLE}{a.STYLE}{STYLE}</style></head>
<body><input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">Human World Model</a><label for="ko" lang="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>{lead(d, m)}{recognition(d)}{forecasts(d, m)}{selection(m)}{methods(d, m)}</main>
<footer><a href="./index.html">← {p("연구 노트", "Research index")}</a><a href="{SITE}/daily/context">Human World Model · 3D ↗</a></footer>
</body></html>
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    choices = parser.add_mutually_exclusive_group(required=True)
    choices.add_argument("--check", action="store_true")
    choices.add_argument("--write", action="store_true")
    args = parser.parse_args()
    output = render()
    if args.write:
        PAGE.write_text(output, encoding="utf-8")
    elif output != PAGE.read_text(encoding="utf-8"):
        raise SystemExit("Stale motion forecast report")
    print("Verified", len(output.encode()), "bytes")
