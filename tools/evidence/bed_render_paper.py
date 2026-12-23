"""Render the aligned and offset-sensitive HAPT study from frozen aggregates."""

if __package__:
    from . import paired_paper as p
else:
    import paired_paper as p

PAPER = p.ARTICLES / "turn.html"
REF = "c3e3bd0d2ace27034d98894f70fdb493f0ad3a97"
DIGESTS = {
    "bed": "002afdd31cc6d4415a09352e9f49960fccceaf8d5d87e7bc63f7604d61c8e6bd",
    "bed_render": "6282fc349e2885c3b2068a91e15027862e3d1d662712579a64a96120daedc015",
    "bed_alignment": "010862ed4a875246a76ce40bfd26f658ffe9658203920893803688203d485978",
}
n = p.number


def load(root=p.ROOT):
    data = {k: p.read(root / (k + "_results.json"), h) for k, h in DIGESTS.items()}
    data["check"] = p.read(
        root / "bed_alignment_check.json",
        "d69021cb9db9bcffab9672558bed6df4a19077113654c1f63a8c2f932b72df6f",
    )
    return data


def breakdown(t, typical):
    out = ['<figure class="duo">']
    for k, label in (
        ("direct", t("수정 전", "Original")),
        ("revised", t("수정 후", "Revised")),
    ):
        total = typical["input_minus_others"][k]["both"] * 1000
        mean = typical["centroid_s"][k]["both"] * 1000
        rest = total - mean
        out.append(
            f'<div class="row"><b>{label}</b><div class="strip">'
            f'<span style="width:{mean / 4.4:.5f}%">{n(mean, 2)}</span>'
            f'<span style="width:{rest / 4.4:.5f}%">{n(rest, 2) if rest > 50 else " "}</span>'
            f"</div><strong>{n(total, 2)}</strong></div>"
        )
    out.append(
        "<figcaption>"
        + t(
            "그림 1 · 시간 오차 W₁을 두 부분으로 나눴다. 청록색은 무게중심의 시차, 갈색은 앞서다 뒤처지거나 뒤처지다 앞서면서 평균에서 지워진 오차다. 갈색 부분은 137.38에서 27.19 ms로 줄었다.",
            "Figure 1 · Total timing error W₁ in ms. Teal shows the centroid gap. Rust shows the timing error lost when early and late differences cancel. This part fell from 137.38 to 27.19 ms.",
        )
        + "</figcaption></figure>"
    )
    return "\n".join(out)


def rotation(plot):
    out = ['<svg aria-hidden="true" viewBox="0 0 600 212" fill="none">']
    for i in (0, 25, 50, 75, 100):
        x = 54 + 5.2 * i
        y = 176 - 1.58 * i
        out.append(
            f'<path stroke="#cad8d8" d="M{x} 18V176M54 {y}H574"/>'
            f'<text x="{x}" y="204" text-anchor="middle">{i}%</text>'
            f'<text x="44" y="{y + 5}" text-anchor="end">{i}%</text>'
        )
    for key, cls in (("direct", "b"), ("revised", "a")):
        vals = plot[key]["phase_101"]
        if len(vals) != 101 or any(not 0 <= v <= 1 for v in vals):
            raise ValueError("Bad rotation knots")
        path = "L".join(
            f"{54 + i * 5.2:.1f},{176 - v * 158:.3f}" for i, v in enumerate(vals)
        )
        out.append(f'<path class="{cls}" stroke-width="3.5" d="M{path}"/>')
    return "".join(out) + "</svg>"


def sensitivity(t, pair):
    bar = ['<div class="duo">']
    for name, (a, b) in zip(
        [t("같은 오차", "One shift"), t("동작별 오차", "By bout")], pair, strict=True
    ):
        a *= 1000
        b *= 1000
        if a < -175 or b > 75:
            raise ValueError("Offset plot outside limits")
        bar.append(
            f'<div class="row compare"><b>{name}</b><div class="strip bounds">'
            f'<i style="left:{(a + 175) * 0.4:.5f}%;width:{(b - a) * 0.4:.5f}%"></i>'
            f'<i class="zero" style="left:70%"></i></div><strong>{n(a)} … {n(b)}</strong></div>'
        )
    return "".join(bar) + "</div>"


def delay_plot(points):
    # Time in seconds horizontally. The axis has 140 ms of vertical span.
    out = ['<svg aria-hidden="true" viewBox="0 0 600 186" fill="none">']
    for i in (-120, -60, 0):
        y = 35 - i * 0.98
        color = "#193942" if i == 0 else "#cad8d8"
        out.append(
            f'<path stroke="{color}" d="M68 {y}H578"/><text x="57" y="{y + 5}" text-anchor="end">{n(i, 0)}</text>'
        )
    for i in (-2, -1, 0, 1, 2):
        x = 323 + i * 127.5
        out.append(
            f'<path stroke="#cad8d8" d="M{x} 12V153"/><text x="{x}" y="181" text-anchor="middle">{n(i, 0)} s</text>'
        )
    if len(points) != 81:
        raise ValueError("Offset samples")
    path = "L".join(f"{323 + x * 127.5:.3f},{35 - y * 980:.3f}" for x, y in points)
    out.append(f'<path class="a" stroke-width="3.5" d="M{path}"/>')
    for pos in (30, 40, 50):
        x, y = points[pos]
        out.append(
            f'<circle cx="{323 + x * 127.5:.3f}" cy="{35 - y * 980:.3f}" r="5" fill="#a44320"/>'
        )
    return "".join(out) + "</svg>"


def article(data, lang):
    def t(ko, en):
        return ko if lang == "ko" else en

    def ref(file, label):
        return p.link(f"{p.REPO}/blob/{REF}/tools/evidence/{file}", label)

    demo = p.link("../#world/bed", t("침대 동작 열기", "Open the bed"))
    study = data["bed"]
    draw = data["bed_render"]
    aligned = data["bed_alignment"]
    typical = draw["typical"]
    fixed = aligned["typical"]
    check = data["check"]
    labels = {
        "direct": t("몸통 · 수정 전", "Original trunk"),
        "revised": t("몸통 · 수정 후", "Revised trunk"),
        "separate": t("방향별", "Separate"),
        "pooled": t("통합", "Pooled"),
        "reverse": t("역재생", "Reverse"),
        "linear": t("일정 속도", "Linear"),
        "jerk": t("최소 저크", "Min. jerk"),
    }
    names = [t("눕기", "Lie down"), t("일어나 앉기", "Sit up")]
    items = []

    def add(key, label, title, body):
        items.append((key, label, title, body))

    jump = "".join(
        p.link("#" + lang + "-" + k, label)
        for k, label in [
            ("phone", t("허리 센서", "Waist sensor")),
            ("pose", t("몸통 회전", "Trunk")),
            ("area", t("오차", "Error")),
            ("offset", t("시작 오차", "Onsets")),
            ("bounds", t("경계 계산", "Bounds")),
            ("audit", t("자료", "Data")),
        ]
    )
    compare = typical["revised_minus_direct"]["both_minus_baseline"]

    add(
        "start",
        t("연구 초안", "Research draft"),
        t("평균이 놓친 110밀리초", "A mean missed 110 milliseconds"),
        f"""
<p class="eyebrow">{t("침대 동작의 시간 분포 · UCI HAPT · 2026년 12월 23일", "Timing a bed transfer · UCI HAPT · 23 December 2026")}</p>
<p class="lead">{t("같은 캐릭터가 같은 자세를 같은 순서로 거쳐 침대에 눕는다. 도중에 몸통을 돌리는 속도만 바꾸면 실제 사람의 회전 시점에 더 가까워질까?", "The same character lies down through the same sequence of poses. If only the timing changes, can the rotation of its trunk better match the timing of human movement?")}</p>
<div class="cards"><div>{t("회전 시점 오차", "Timing error")}<strong>426 → 316 ms</strong><small>{t("전체 분포로 비교", "Comparing distributions")}</small></div>
<div>{t("평균 시각의 차이", "Centroid gap")}<strong>−0.21 ms</strong><small>{t("288.69에서 288.48로", "From 288.69 to 288.48")}</small></div></div>
<p>{t("휴대전화의 허리 회전 기록으로 눕기와 일어나 앉기의 시간 곡선을 구했다. 3D 인물의 몸통이 이 곡선을 따라가도록 재생 속도를 고쳤다. 학습에서 뺀 9명의 동작 36회를 비교하니 8명에서 평균 오차가 줄었다.", "We estimated separate timing curves from waist-mounted phones for lying down and sitting up. We changed playback so the virtual trunk followed those curves. Across 36 transfers by nine people excluded from training, eight had lower mean error.")}</p>
{breakdown(t, typical)}
<p class="summary">{t("두 버전의 시작을 함께 옮겼다. 각 동작을 최대 250 ms 앞당기거나 늦춰도 수정 후의 평균 오차가 더 작았다. 동작별 오차를 381 ms까지 허용하면 평균 오차의 순서를 바꿀 수 있었다.", "Mean error stayed lower after revision even if each movement started up to 250 ms early or late, with the same shift for both versions. Allowing 381 ms per movement could reverse the result.")}</p>
<p>{t("평균은 시간축의 무게중심으로 정의했다. 각각의 작은 회전각을 그 회전이 일어난 시각에 놓고, 각도를 가중치로 평균한 시각이다.", "The mean here is a time centroid. Each small increment of rotation contributes its time, weighted by the angle swept.")}</p>
<p class="small">{t("사후 분석 · 동료 심사 전 · 미투고. 회전이 일어나는 시점만 평가했다. 겉모습의 자연스러움이나 관절의 정확도는 측정하지 않았다.", "Post hoc analysis. No peer review or submission. We assess rotation timing only. Perceived realism and joint accuracy were not measured.")}</p>
<div class="jump">{jump}{demo}</div>""",
    )

    table = p.table(
        t(
            "표 1 · 누적 회전 비율의 평균 절대 오차 (%p)",
            "Table 1 · Mean absolute error in rotation progress (percentage points)",
        ),
        [t("시간 곡선", "Profile"), *names, t("전체", "Both")],
        [
            (labels[k], *(n(row[m], 3) for m in ("lie", "sit", "both")))
            for k, row in study["phase_pp"].items()
        ],
    )
    add(
        "phone",
        t("자료와 첫 비교", "Data and first comparison"),
        t("눕는 동작을 거꾸로 틀면 될까?", "Can we just run the movement backwards?"),
        f"""
<p>{t("UCI HAPT의 19~48세 참여자 30명은 허리에 휴대전화를 찼다. 영상으로 붙인 동작 구간 중 앉았다 눕기와 누웠다 앉기(9, 10)를 골랐다. 시작과 끝, 방향을 안다고 두었다. 동작 검출은 평가하지 않았다.", "Thirty people aged 19–48 wore a phone at the waist in UCI HAPT. We used the video-labelled sit-to-lie and lie-to-sit intervals (9 and 10). We assumed the label, start and end were known for this first comparison. We did not evaluate detection.")}</p>
<p>{t("50 Hz의 각속도 크기에 0.02초를 곱해 누적한 뒤 마지막 값으로 나눴다. 되돌아오는 회전도 더한다. 시간도 0에서 1로 바꿔 101개 지점 사이를 직선으로 이었다. 반복은 사람별로 먼저 평균했다.", "We summed 0.02 seconds times the norm of each 50 Hz angular velocity and divided by the final sum. Reversals still add rotation. We normalized time to [0,1] and sampled 101 equally spaced points by linear interpolation. We averaged repetitions within each person first.")}</p>
<p>{t("공식 학습 명단에서 눕기 21명 42회, 앉기 20명 42회를 썼다. 나머지 9명은 방향마다 2회씩이었다. 방향별 평균 곡선은 시간의 절반에서 각각 55.9%, 48.6%만큼 회전했다.", "The official training split yielded 42 bouts per direction, with 21 people lying down and 20 sitting up. The other nine contributed two bouts each way. Mean training progress halfway through was 55.9% down and 48.6% up.")}</p>
{table}
<p class="small">{t("곡선 내부 99개 지점에서 오차의 절댓값을 구했다. 역재생은 반대 방향 곡선 F에 1 − F(1 − u)를 적용한다. 통합은 역재생과 방향별 곡선의 평균이다. 최소 저크 기준은 10u³ − 15u⁴ + 6u⁵다.", "We scored 99 interior points. Reverse uses 1 − F(1 − u) from the other direction. Pooled averages that with the separate profile. Minimum jerk uses 10u³ − 15u⁴ + 6u⁵.")}</p>
<p>{t("방향별 곡선과 통합 곡선의 차이는 −0.389%p였다. 가운데 90%만 잘라 다시 정규화하면 차이는 −0.426%p, 95% 구간은 [−0.832, +0.038]이었다. 적은 표본이라 어떤 곡선이 더 좋은지 단정하기 어렵다.", "Separate minus pooled was −0.389 points. Renormalizing the central 90% gave −0.426 [−0.832, +0.038]. The small sample leaves uncertainty about the gain over pooling.")}</p>
<p class="small">{t("학습용 계수를 고정한 뒤 시험 신호를 열었다. 연속한 주석 642쌍의 끝과 다음 시작의 차이는 모두 한 표본이었다. 양 끝을 포함해 0부터 세고, 시작과 끝을 각각 한 표본씩 옮겨 9가지로 다시 학습하고 평가했다. 방향별 곡선과 통합 곡선의 차이는 −0.518~−0.281%p였다.", "The fit was frozen before opening test signals. All 642 adjacent annotation pairs placed the next start one sample after the preceding end. We used zero-based inclusive bounds. Refitting and scoring all nine independent endpoint shifts by zero or one sample either way gave differences from −0.518 to −0.281 points.")}</p>""",
    )

    trunk = draw["trunk"]
    options = [
        (name, rotation(trunk[k]))
        for k, name in zip(("lie", "sit"), names, strict=True)
    ]
    graph = p.switch(
        lang + "-rotation",
        options,
        t(
            "그림 2 · 가로축은 동작 시간, 세로축은 누적 몸통 회전의 백분율이다. 각 선은 101개 지점을 이었다. 인쇄본은 눕는 동작이다.",
            "Figure 2 · Percentage of elapsed time horizontally and cumulative trunk rotation vertically. Each line joins 101 samples. Print shows lying down.",
        ),
    )
    stats = p.table(
        t(
            "표 2 · 입력 곡선과 몸통 사이의 평균 절대 오차 및 수정 후 최댓값 (%p)",
            "Table 2 · Absolute error against the input profile, percentage points",
        ),
        [
            t("방향", "Direction"),
            t("수정 전 평균", "Old mean"),
            t("수정 후 평균", "New mean"),
            t("수정 후 최대", "New max"),
        ],
        [
            (
                label,
                n(trunk[k]["direct"]["mean_pp"], 3),
                n(trunk[k]["revised"]["mean_pp"], 3),
                n(trunk[k]["revised"]["max_pp"], 3),
            )
            for k, label in zip(("lie", "sit"), names, strict=True)
        ],
    )
    add(
        "pose",
        t("구현 확인", "Implementation check"),
        t(
            "몸통은 입력 곡선을 그대로 따르지 않았다",
            "The trunk followed a different curve",
        ),
        f"""
<p>{t("처음에는 누운 자세까지의 경로 매개변수 q에 학습한 누적 비율 F(u)를 바로 넣었다. 일어나 앉을 때는 1 − F(u)를 썼다. 하지만 몸통이 기울면서 방향을 바꾸는 구간에서 같은 q의 변화가 더 큰 회전을 만들었다.", "We originally mapped elapsed fraction u to position q along an authored pose path using trained progress F(u), or 1 − F(u) on return. The same increment in q caused more trunk rotation during the combined lean and turn.")}</p>
<div class="legend"><span class="bad">{labels["direct"]}</span><span class="good">{labels["revised"]}</span></div>
{graph}
<p>{t("회전 경로를 512구간으로 나눠 이웃한 자세의 상대 회전각을 누적하고 정규화한 함수를 A라 했다. 이제 q = A⁻¹(F(u))로 둔다. 복귀할 때는 역함수 안에서 방향을 바꾼다. 회전이 거의 없는 양 끝 1% 부근은 3차식으로 이어 손발이 튀지 않게 했다.", "We accumulated relative angles on 512 pose intervals and normalized to get A(q). We now use q = A⁻¹(F(u)), reversing inside the inverse on return. Cubics near the first and last 1% of rotation keep limbs moving continuously where A is nearly flat.")}</p>
{stats}
<p class="small">{t("회전 행렬 U, V 사이의 각 θ는 ‖U − V‖² = 8 sin²(θ/2)로도 구할 수 있다. 수정 전 경로는 입력과 최대 14.60%p 차이가 났다. 두 버전 모두 총 경로 길이는 약 2.477 rad였다.", "For rotation matrices U and V, squared Frobenius distance equals 8 sin²(θ/2) for relative angle θ. Original progress missed its target by up to 14.60 points. Total path length was about 2.477 rad in both versions.")}</p>
<p class="small">{t("몸통에 연결된 단면의 회전 행렬을 방향마다 401번 읽었다. 399개 내부 지점을 평균했다. 하나 걸러 다시 구해도 공통 지점에서 차이는 최대 0.0021%p 이내였다. 이는 입력 곡선을 구현한 정확도다.", "We sampled the registered trunk frame 401 times per direction and averaged the 399 interior errors. Dropping alternate frames changed progress at shared points by at most 0.0021 points. This check measures fidelity to the input.")}</p>""",
    )

    rows = []
    for key, caption in labels.items():
        w = typical["input_minus_others"][key]
        oracle = draw["known"]["input_minus_others"][key]
        rows.append(
            (
                caption,
                n(1000 * w["both"]),
                n(1000 * oracle["both"]),
                n(1000 * typical["centroid_s"][key]["both"]),
            )
        )
    wtable = p.table(
        t(
            "표 3 · 회전 오차 (ms). 무게중심 시차에는 대표 길이를 썼다.",
            "Table 3 · Timing errors (ms). Centroid gaps use typical durations.",
        ),
        [
            t("곡선", "Profile"),
            t("대표 길이", "Typical W₁"),
            t("실제 길이", "Known W₁"),
            t("중심 시차", "Centroid gap"),
        ],
        rows,
    )
    add(
        "area",
        t("관측 기록과 비교", "Comparison with recordings"),
        t("빠른 부분과 느린 부분이 상쇄된다", "Early and late errors cancel"),
        f"""
<p>{t("동작 시작을 맞췄다. 대표 길이는 훈련 때 사람별 평균 시간의 중앙값으로 눕기 4.14초, 앉기 3.70초다. 시험 때 실제 길이와의 평균 절대 차이는 0.60초다. 통합 곡선은 양쪽 다 3.83초를 쓴다.", "We aligned starts. Typical durations were medians of personal training means, 4.14 s down and 3.70 s up. Mean absolute duration error on test was 0.60 s. The pooled profile uses 3.83 s in both directions.")}</p>
<p>{t("실제 초 단위로 누적 회전 비율 두 곡선을 겹쳤다. 관측 쪽은 50 Hz의 원래 지점을 썼다. 선형 보간하고 끝 뒤에는 1로 고정했다. 교차점에서 잘라 곡선 사이의 면적을 더하면 1차 바서슈타인 거리 W₁이다.", "We overlaid the two cumulative curves in seconds, retaining the original 50 Hz knots for observations. We interpolated linearly, extended each at one after its end and split at crossings. The area between curves equals the first Wasserstein distance W₁.")}</p>
<div class="formula">W₁ = P + N = |P − N| + 2 min(P, N)</div>
<p>{t("P와 N은 한 곡선이 다른 곡선 위와 아래에 있는 면적의 크기다. 두 평균 회전 시각의 차이는 절댓값으로 |P − N|이다. 예를 들어 0~4초와 1~3초에 일정한 속도로 돌면 중심은 둘 다 2초지만 W₁은 0.5초다.", "P and N are the unsigned areas above and below. The absolute difference in mean times is |P − N| by integration of the survival curves. Uniform rotation over 0–4 s and 1–3 s has the same 2 s centroid but W₁ of 0.5 s.")}</p>
{wtable}
<p>{t("대표 길이에서 몸통 수정 후와 전의 차이", "Revised minus original trunk at typical durations")} <b>{n(compare["delta"] * 1000)} ms</b> {p.ci(compare["interval"], scale=1000)}. {t("실제 길이는 끝을 미리 아는 조건이다. 대표 길이에서 방향별 입력과 통합 입력의 차이는 −17.1 ms [−45.1, +10.3]였다.", "Known duration uses hindsight. At typical durations the separate input versus pooled difference was −17.1 ms [−45.1, +10.3].")}</p>
<p class="small">{t("동작별 점수를 사람과 방향 안에서 평균한 다음 방향을 똑같이, 마지막으로 사람을 똑같이 가중했다. 95% 구간은 시험 참여자를 5,000회 짝지어 복원 추출한 백분위다. 학습과 분석 선택의 불확실성은 빠졌다.", "Average bouts within direction and person, then equally across directions and people. The 95% percentile intervals use 5,000 paired participant resamples and exclude training and analysis choices.")}</p>""",
    )

    options = []
    for row, alt in zip(
        fixed["one_shift"]["bounds"], fixed["by_bout"]["bounds"], strict=True
    ):
        r = row[0]
        if r in (0.02, 0.1, 0.25, 0.5, 1.0, 2.0):
            options.append(
                (str(round(r * 1000)) + " ms", sensitivity(t, (row[1:], alt[1:])))
            )
    panel = p.switch(
        lang + "-uncertainty",
        options,
        t(
            "그림 4 · 허용 오차에 따른 평균 차이의 범위(ms). 세로선은 차이가 없는 지점이다. 인쇄본은 250 ms를 보여 준다.",
            "Figure 4 · Range of the mean difference in ms for the allowed offset. The vertical mark is zero. Print shows 250 ms.",
        ),
        default=2,
    )
    add(
        "offset",
        t("사후 민감도 분석", "Post hoc sensitivity analysis"),
        t("두 영상을 함께 늦추거나 당기면", "When both animations start early or late"),
        f"""
<p>{t("기록은 그대로 두고 두 버전의 시작만 같은 δ만큼 옮겼다. 앞당기면 음수다. 관측 구간의 경계에서 표본을 빼거나 더하는 것과 다르다. 여기서는 대표 길이만 쓴다.", "We translated the full time distributions of both animations by the same δ, negative for early starts. No observed samples entered or left the window. This page uses typical durations.")}</p>
<figure class="plate">{delay_plot(fixed["delay_curve"])}
<figcaption>{t("그림 3 · 36회 모두에 같은 오차(가로축)를 줄 때 수정 후 W₁에서 수정 전 W₁을 뺀 값(ms). 50 ms마다 그렸다. 점은 −0.5초, 0초, +0.5초다.", "Figure 3 · Revised minus original W₁ (ms) at a single shared shift across all 36 bouts. Samples every 50 ms. Dots at −0.5, 0 and +0.5 seconds.")}</figcaption>
</figure>
<p>{t("모두 0.5초 일찍 시작하면 개선 폭이 1.3 ms로 줄었다. 모두 0.5초 늦으면 67.4 ms였다. 0.55초 앞당기면 수정 후가 1.4 ms 더 나빴다.", "Starting half a second early left a gain of only 1.3 ms. Starting half a second late left 67.4 ms. Starting 0.55 s early made the revision 1.4 ms worse.")}</p>
<h3>{t("동작마다 다른 오차도 허용하면", "Allowing a separate shift for each bout")}</h3>
{panel}
<p class="summary">{t("0.5초까지 허용하면 모든 동작에 같은 오차를 줘서는 결과가 뒤집히지 않는다. 동작마다 달리 정하면 수정 후가 평균 18.0 ms까지 더 나쁠 수 있다. 이 범위는 가능한 최솟값과 최댓값이다. 확률을 뜻하지 않는다.", "Within half a second, no single shift reverses the result. Choosing shifts separately can make the revision worse by up to 18.0 ms on average. The bars give attainable extrema. They do not assign probabilities.")}</p>""",
    )

    rows = []
    for key, label in (
        ("typical", t("대표 길이", "Typical")),
        ("known", t("실제 길이", "Known")),
    ):

        def interval(k, section=key):
            v = check[section][k]
            return f"{v['below_ms']}–{v['above_ms']}"

        rows.append(
            (
                label,
                n(aligned[key]["triangle_radius_s"] * 1000),
                interval("by_bout"),
                interval("one_shift"),
            )
        )
    btable = p.table(
        t(
            "표 4 · 평균 차이가 처음 0 이상이 될 수 있는 반경(ms)",
            "Table 4 · Smallest radius allowing a nonnegative mean difference (ms)",
        ),
        [
            t("길이", "Duration"),
            t("하한", "Lower bound"),
            t("동작별", "By bout"),
            t("공통", "One shift"),
        ],
        rows,
    )
    add(
        "bounds",
        t("경계와 독립 계산", "Extrema and cross-check"),
        t(
            "관측 순위를 따라가면 경계를 구할 수 있다",
            "Rotation ranks give sharp bounds",
        ),
        f"""
<p>{t("전체 회전 중 비율 p에 이른 관측 시각에서 같은 비율의 모의 시각을 뺀 값을 R(p)라 하자. 1차원 W₁은 같은 순위의 시각 차이를 적분한 값이다.", "At fraction p of rotation, let R(p) be observed time minus simulated time. One-dimensional W₁ integrates the absolute difference in times at equal rank.")}</p>
<div class="formula">W₁(δ) = ∫₀¹ |R(p) − δ| dp</div>
<p>{t("두 누적 곡선의 확률 눈금을 합친다. 연속한 눈금 사이에서 두 역함수와 그 차이는 일차식이다. 평평한 부분 양쪽의 시각을 건너뛰어 잇지 않는다. p를 균등하게 뽑으면 R의 분포는 균등분포와 한 점에 몰린 질량의 혼합이다.", "Merge the probability knots of both profiles. Each inverse and their difference are affine between neighboring ranks. Use distinct one-sided limits across plateaus. A uniform p yields a mixture of uniform intervals and point masses for R.")}</p>
<p>{t("따라서 시차에 따른 두 오차의 차이는 구간마다 최대 2차식이다. 구간 끝, 내부 정지점과 허용 범위의 경계를 검사한다. 공통 오차는 먼저 함수를 평균한 뒤 최댓값을 구한다. 동작별이면 각 최댓값을 평균한다.", "Each loss difference is at most quadratic between residual endpoints. Check those endpoints, interior stationary points and the radius boundaries. For one shared shift maximize the average function. For separate shifts average the maxima.")}</p>
<div class="formula">{t("a &lt; b인 균등 구간 [a,b]의 내부 기여도 · 단위 질량", "Within an interval [a,b] of uniform residuals with a &lt; b, per unit mass")}<br>((δ − a)² + (b − δ)²) / (2 (b − a))</div>
<p class="small">{t("구간 밖에서는 중점까지의 거리다. 한 점에 놓인 질량은 그 점까지의 거리를 쓴다. 두 손실은 바깥쪽에서 기울기가 같아 그 차이는 일정하다.", "Outside, use distance to the midpoint. For a point mass, use distance to the point. Both losses have the same slope in each outer tail, so the contrast is constant there.")}</p>
{btable}
<p>{t("각 W₁은 시차의 크기보다 더 변할 수 없어 처음 우위의 절반이 하한이다. 별도 계산에서는 실제 시간축으로 1 ms마다 곡선 사이 면적을 구했다. 각 손실은 시차의 볼록함수다.", "Each W₁ changes by at most the shift magnitude, so half the initial margin is a lower bound. An independent check integrated areas in time on a 1 ms shift grid. Each loss is convex in the shift.")}</p>
<p class="small">{t("간격 h인 세 구간에서 수정 전 손실의 현 기울기를 a ≤ b ≤ c라 하자. 가운데 구간 안의 최대 차이는 양 끝 중 큰 값에 h(c − a)/4를 더한 값 이하다. 수정 후 손실은 현 아래, 수정 전 손실은 이웃한 두 현의 연장선 위에 있기 때문이다. 두 계산에서 같은 경계를 얻었다. 센서의 표본 간격은 20 ms로, 수치적 경계와 구별해야 한다.", "For successive original-loss chord slopes a ≤ b ≤ c on cells of width h, add h(c − a)/4 to the larger endpoint contrast to bound the middle cell. The revised loss lies below its chord. The original lies above both extended neighboring secants. Both calculations gave the same brackets. Their numerical precision exceeds the 20 ms sampling resolution.")}</p>""",
    )

    optimal = fixed["optimal"]
    status = t(
        "사후 분석 · 동료 심사 전 · 미투고", "Post hoc · No peer review or submission"
    )
    cites = [
        (
            "10.24432/C54G7M",
            "Reyes-Ortiz, Anguita, Oneto & Parra (2015)",
            "UCI HAPT 341 · CC BY 4.0",
        ),
        (
            "10.3390/s26196073",
            "Park, Bold & Cha (2026)",
            t("같은 자료의 전환 분류 연구", "Transition classification on HAPT"),
        ),
        (
            "10.1007/s10851-009-0161-2",
            "Huynh (2009)",
            t("3차원 회전의 거리", "Metrics for 3D rotations"),
        ),
        (
            "10.1137/1118101",
            "Vallender (1974)",
            t("직선 위 바서슈타인 거리", "Wasserstein distance on the line"),
        ),
        (
            "10.1523/JNEUROSCI.05-07-01688.1985",
            "Flash & Hogan (1985)",
            t("팔 동작과 최소 저크 모형", "Minimum jerk in arm movement"),
        ),
    ]
    bib = "\n".join(
        f"<li>{p.link('https://doi.org/' + doi, key)} · {label}</li>"
        for doi, key, label in cites
    )
    trail = " · ".join(
        ref(file, txt)
        for file, txt in [
            ("BED_PROTOCOL.md", t("첫 계획", "First plan")),
            ("BED_RENDER_PLAN.md", t("몸통 계획", "Trunk plan")),
            ("BED_ALIGNMENT_PLAN.md", t("시차 계획", "Offset plan")),
            ("BED.md", t("학습", "Fit")),
            ("BED_RENDER.md", t("검증", "Evaluation")),
            ("BED_ALIGNMENT.md", t("경계 재현", "Reproduce bounds")),
        ]
    )
    add(
        "audit",
        t("해석과 재현", "Interpretation and reproduction"),
        t("시작점을 보고 고르면", "Choosing the start in hindsight"),
        f"""
<p>{t("동작 기록 전체를 본 뒤 버전마다 시작점을 따로 고르면 R의 중앙값에서 오차가 최소다. 대표 길이에서 수정 전과 후는 각각", "Given the whole movement, each proposal can choose a separate optimal shift at the median of R. With typical durations the original and revised errors were")}
<b>{n(1000 * optimal["direct"]["both"])} → {n(1000 * optimal["revised"]["both"])} ms</b>.
{t("차이는", "The change was")} {n(1000 * optimal["direct"]["both_minus_baseline"]["delta"])} {p.ci(optimal["direct"]["both_minus_baseline"]["interval"], scale=1000)} ms.
{t("회전 중심을 맞춰도 304.0에서 169.4 ms로 내려갔다. 두 방법 다 실제 동작이 끝나야 쓸 수 있다.", "Matching centroids instead gave 304.0 and 169.4 ms. Both alignments require the completed movement.")}</p>
<p>{t("실제 길이와 최적의 시작점을 모두 주면 두 오차는 285.1과 90.4 ms였다. 시간 이동만으로는 수정 전의 오차를 없앨 수 없었다. 같은 집단에서 본 추가 비교이므로 다른 집단과 센서 위치에서 확인할 필요가 있다.", "Supplying both the actual duration and an optimal start gave errors of 285.1 and 90.4 ms. A simple translation could not remove the original error. The analyses reuse the same sample and need evaluation in another cohort and at other sensor locations.")}</p>
<p class="summary">{t("허리 센서와 가상 몸통의 위치는 다르다. 정규화하면 회전량, 축과 방향이 사라진다. 표본이 작고 실제 침대와 손발 좌표는 없다. 이 결과로 균형, 안전이나 운동 기능을 판단할 수 없다.", "Sensor and trunk locations differ. Normalization discards rotation amount, axis and sign. This small sample supplies no bed or limb geometry. These results cannot assess balance, safety or motor ability.")}</p>
<p>{demo} · {t("눕기와 일어나 앉기를 골라 동작 막대를 움직인다. 1배속의 회전 구간만 분석했다. 침대 접근, 이불과 수면 시간은 제외했다.", "Choose Lie down or Sit up and scrub the motion. Only the 1× rotation intervals enter the analysis. Approach, covers and sleep are excluded.")}</p>
<h3>{t("자료와 선행 연구", "Data and related work")}</h3>
<ol class="cites">{bib}</ol>
<p class="small">{t("원자료를 누적·정규화하고 평균과 시간 비교로 바꿨다. 원 신호는 배포하지 않는다.", "Adaptations include accumulation, normalization, averaging and timing comparisons. No raw signals are distributed.")} {p.link("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")}</p>
<p class="small">{t("학습 결과를 먼저 고정했다. 몸통과 시차 분석은 첫 비교 뒤 같은 시험군을 다시 썼다. 계획은 저장소 작업 기록이다.", "The fit was frozen before testing. Trunk and onset analyses reused the test sample after the first comparison. Plans are repository records.")} {status}.</p>
<p class="small">{trail}</p>""",
    )
    return p.pages(lang, 18, t("회전의 타이밍", "Timing a turn"), items)


def render():
    """Generate the bed motion article in two languages."""
    return p.render(
        "평균이 놓친 110밀리초 · A mean missed 110 milliseconds", article, load()
    )


if __name__ == "__main__":
    p.run(PAPER, render)
