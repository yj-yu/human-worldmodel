"""Bilingual, script-free results for two locked sensor comparisons.

Only the four public aggregate files are needed. No participant record is read.
"""

from __future__ import annotations

import argparse
import json

if __package__:
    from . import calibration_assets as assets
    from .sensor_paper_theme import CSS, pair
else:
    import calibration_assets as assets
    from sensor_paper_theme import CSS, pair

PAGE = assets.HERE.parents[1] / "docs/research/calibration.html"
REPO = "https://github.com/yj-yu/human-worldmodel"
LOCK = "f1e8ad2d48abe1da7d5dc6c3a2a1dac1cc116639"
SITES = ("duke", "brno", "glucdict")
LEADS = ("30", "60", "120")
NAMES = {
    "duke": "Duke",
    "brno": "Brno",
    "glucdict": "Glucdict",
    "utc": "Glucdict · UTC",
}


def sign(score):
    return f"{score:+.5f}".replace("-", "−")


def load():
    second = assets.reports()
    first = {}
    for region in ("develop", "external"):
        row = json.loads((assets.HERE / f"calibration_{region}.json").read_text())
        if (
            row["model_sha256"] != assets.f.c.PUBLIC_SHA256
            or row["plan"] != assets.f.data.PLAN
        ):
            raise ValueError("Wrong model or study plan")
        first.update((k, row[k]["blind"]) for k in row if k in assets.SITES)
    for site in assets.SITES:
        for phase in ("first_day", "later"):
            for h in LEADS:
                base = first[site][phase][h]
                local = second[site]["immediate"][phase][h]
                if any(base[k] != local[k] for k in ("pairs", "units", "issues")):
                    raise ValueError("The issues do not match")
                for arm in ("gru", "personal"):
                    if (
                        abs(base["scaled"]["mae"][arm] - local["mae"][arm + "_frozen"])
                        > 0.00001
                    ):
                        raise ValueError("The frozen forecasts do not match")
    return first, second


def size(site, n):
    return (
        pair(f"{n}개 폴더", f"{n} folders")
        if site in ("glucdict", "utc")
        else pair(f"{n}명", f"{n} people")
    )


def contrast(site, n, change, limit):
    """Position the estimate and ends on a symmetric scale with an explicit zero."""
    delta = change["delta"]
    left, right = change["interval"]
    if not -limit <= min(left, delta) <= max(right, delta) <= limit or left > right:
        raise ValueError("Truncated interval")

    def pos(x):
        return f"{50 + 50 * x / limit:.3f}%"

    cls = "gain" if delta < 0 else "loss"
    return f"""
<div class="estimate {cls}">
<div class="site"><b>{NAMES[site]}</b><small>{size(site, n)}</small></div>
<div class="plot" aria-hidden="true"><i style="left:{pos(left)};right:{pos(-right)}"></i><b style="left:{pos(delta)}"></b></div>
<div class="value"><b>{sign(delta)}</b><small>[{sign(left)}, {sign(right)}]</small></div>
</div>"""


def forest(first, second, h, number):
    if number == 1:
        title = pair("하루 기록으로 바꾸면?", "What if we use a day of history?")
        subtitle = pair(
            "하루 모델 − 기존 모델 · 평균 절대 오차",
            "Day − original · mean absolute error",
        )
        limit = 0.06
    else:
        title = pair("이전 오차로 보정하면?", "What if we learn from earlier errors?")
        subtitle = pair(
            "보정한 하루 모델 − 하루 모델 · 구간 점수",
            "Adapted day − day · weighted interval score",
        )
        limit = 0.04
    rows = []
    for site in SITES:
        base = first[site]["later"][h]
        local = second[site]["immediate"]["later"][h]
        change = (
            base["scaled"]["vs"]["gru"]
            if number == 1
            else local["wis_vs"]["personal_frozen"]
        )
        rows.append(contrast(site, base["units"], change, limit))
    return f"""<figure>
<figcaption><span class="tag">0{number}</span>{title}</figcaption>
<p class="secondary">{subtitle}</p>
{"".join(rows)}
<div class="axis" aria-hidden="true"><span>−{limit:.2f}</span><span>0</span><span>+{limit:.2f}</span></div>
</figure>"""


def metrics(site, cell):
    labels = [
        pair("기존", "Original"),
        pair("기존 + 보정", "Original + local"),
        pair("하루", "Day"),
        pair("하루 + 보정", "Day + local"),
    ]
    keys = [
        ("cgm", "mae", "CGM", "mg/dL"),
        ("pulse", "mae", pair("맥박", "Pulse"), "bpm"),
        (None, "mae", pair("두 신호", "Joint"), "MAE"),
        (None, "wis", pair("두 신호", "Joint"), "WIS"),
    ]
    body = []
    for arm, label in zip(assets.ARMS, labels, strict=True):
        values = []
        for channel, stat, _, _ in keys:
            score = cell[channel][arm][stat] if channel else cell[stat][arm]
            values.append(
                f"<td>{score:.2f}</td>" if channel else f"<td>{score:.4f}</td>"
            )
        body.append(f'<tr><th scope="row">{label}</th>{"".join(values)}</tr>')
    head = "".join(
        f'<th scope="col">{title}<small>{unit}</small></th>'
        for _, _, title, unit in keys
    )
    title = f"{NAMES[site]} <small>{size(site, cell['units'])} · {cell['pairs']:,} / {cell['issues']:,}</small>"
    return f"""<table><caption>{title}</caption>
<thead><tr><th scope="col">{pair("모델", "Model")}</th>{head}</tr></thead>
<tbody>{"".join(body)}</tbody></table>"""


def intervals(site, cell):
    rows = []
    for key, title in [
        ("personal_frozen", pair("하루", "Day")),
        ("personal_center", pair("중심만", "Center only")),
        ("personal_width", pair("폭만", "Width only")),
        ("personal_adapt", pair("둘 다", "Both")),
    ]:
        c = cell["cgm"][key]
        p = cell["pulse"][key]
        rows.append(f"""<tr><th scope="row">{title}</th><td>{100 * c["coverage"]:.1f}%</td><td>{c["width"]:.1f}</td>
<td>{100 * p["coverage"]:.1f}%</td><td>{p["width"]:.1f}</td><td>{cell["wis"][key]:.5f}</td></tr>""")
    width = pair("폭", "Width")
    return f"""<table><caption>{NAMES[site]}</caption>
<thead><tr><th scope="col">{pair("보정", "Update")}</th><th scope="col">CGM<small>%</small></th>
<th scope="col">{width}<small>mg/dL</small></th><th scope="col">{pair("맥박", "Pulse")}<small>%</small></th>
<th scope="col">{width}<small>bpm</small></th><th scope="col">WIS</th></tr></thead><tbody>{"".join(rows)}</tbody></table>"""


def panel(first, second, h):
    cells = {k: v["immediate"]["later"][h] for k, v in second.items()}
    notes = (
        pair("사전에 정한 주 평가 시점", "Prespecified primary horizon")
        if h == "60"
        else pair("보조 분석", "Secondary horizon")
    )
    return f"""<section class="result t{h}">
<div class="kicker">{pair(h + "분 후", h + " min ahead")} · {notes}</div>
<div class="forests">{forest(first, second, h, 1)}{forest(first, second, h, 2)}</div>
<p class="legend"><b>{pair("← 오차 감소", "← Lower score")}</b><span>{pair("점은 차이, 선은 95% 구간입니다. 두 그래프의 눈금이 다릅니다.", "Dots show paired changes and bars show 95% intervals. The axes differ.")}</span><strong>{pair("오차 증가 →", "Higher score →")}</strong></p>
<h2>{pair("기존 모델도 똑같이 보정하면?", "How does the original model do with the same update?")}</h2>
<p class="guide">{pair("각 표에 두 값이 모두 관찰된 건수와 전체 예측 건수를 표시했습니다. CGM과 맥박 열은 평균 절대 오차입니다. 모든 열에서 낮을수록 좋습니다.", "Counts show complete pairs over forecasts issued. CGM and pulse columns give mean absolute errors in their original units. Lower is better in every column.")}</p>
<div class="tables">{"".join(metrics(k, cells[k]) for k in SITES)}</div>
<p class="guide">{pair("기존 모델에는 두 시간의 측정값을, 하루 모델에는 최대 하루의 정보를 줬습니다. 보정은 이미 도착한 기록을 사용해 각 모델의 예측 중심과 구간 폭을 조절했습니다. 하루 모델에 보정을 더했을 때 두 점수가 Brno와 Duke에서 모두 좋아져야 보정을 개선으로 인정하기로 했습니다.", "The original uses two hours of readings. The day model uses up to 24 hours of information. Local updates use previously delivered readings to adjust the center and range. To count as an improvement over the day model, local learning had to reduce both scores in Brno and Duke.")}</p>
<details><summary>{pair("예측 중심과 폭을 따로 보정해 보기", "Separate the center and width updates")}</summary>
<p class="guide">{pair("하루 모델에서 실제 값이 90% 예측 구간에 들어간 비율과 구간의 평균 폭입니다. 구간을 넓히면 적중률만 높아질 수 있어 폭과 빗나간 거리를 함께 평가했습니다.", "For the day model, compare the share of readings inside each nominal 90% range and its mean width. Wider intervals can raise coverage alone, so WIS also scores width and misses.")}</p>
<div class="tables">{"".join(intervals(k, cells[k]) for k in SITES)}</div></details>
<details><summary>{pair("첫날·전송 지연·시차의 영향", "Check cold starts, late readings and clock choice")}</summary>
<p class="guide">{pair("Duke에서 첫 24시간, 그리고 첫날 이후 매 다섯 번째 구간이 30분 늦게 도착할 때를 비교했습니다. 마지막 표는 같은 Glucdict 기록을 UTC로 다시 정렬한 결과입니다.", "Duke during the first 24 hours and Duke after day one with a simulated 30-minute delay on every fifth bin. The last table realigns the same Glucdict files using UTC.")}</p>
<div class="tables checks"><div><b>{pair("첫날", "First day")}</b>{metrics("duke", second["duke"]["immediate"]["first_day"][h])}</div>
<div><b>{pair("지연", "Delayed delivery")}</b>{metrics("duke", second["duke"]["delayed"]["later"][h])}</div>
<div><b>{pair("시차", "Clock choice")}</b>{metrics("utc", cells["utc"])}</div></div></details></section>"""


def discussion():
    return f"""<article id="methods">
<div class="kicker">HUMAN WORLDMODEL &nbsp; / &nbsp; 49 &nbsp; · &nbsp; 60 MIN</div>
<h2>{pair("한 시간 뒤, 두 가지 질문의 답은 달랐습니다", "At one hour, the two questions had different answers")}</h2>
<div class="text">
<div><h3>{pair("하루를 기억한 효과", "How much did history help?")}</h3>
<p>{pair("Brno에서는 56명 중 48명이 기존 모델보다 좋아졌습니다. 주 외부 평가인 Duke에서는 15명 중 8명이 좋아졌지만 평균 오차는 0.60159에서 0.60672로 소폭 올랐습니다. 차이의 95% 구간은 0을 포함합니다. 두 모델 모두 마지막 센서값을 유지한 0.68271보다 좋았습니다.", "In Brno, 48 of 56 people improved over the original model. At Duke, the primary external test, 8 of 15 improved but mean error rose from 0.60159 to 0.60672. The interval for the difference spans zero. Both beat carrying forward the last readings at 0.68271.")}</p>
<p>{pair("모델을 바꾸면 학습 방식도 바뀝니다. 새 모델에서 이력 길이만 바꾸면 Brno는 두 시간 0.60086에서 하루 0.58782로 좋아졌지만, Duke에서는 두 시간만 쓴 0.60166이 더 좋았습니다.", "The training objective also changed. To isolate history length, we restricted the new model to two hours. Adding the older readings reduced error from 0.6009 to 0.5878 in Brno. At Duke, using just two hours scored better at 0.60166.")}</p></div>
<div><h3>{pair("다음번에 고칠 수 있었을까?", "Did learning from errors help?")}</h3>
<p>{pair("하루 모델을 보정하면 Duke에서는 15명 중 12명의 구간 점수가 낮아졌지만 Brno에서는 56명 중 13명에 그쳤습니다. Duke에서 중심만 옮기면 0.32189, 폭도 바꾸면 0.32267이었습니다.", "Updating the day model reduced the interval score for 12 of 15 people at Duke and only 13 of 56 in Brno. At Duke the score was 0.32189 with the center update alone and 0.32267 with both updates.")}</p>
<p>{pair("같은 보정을 기존 모델에 적용하면 세 자료 모두에서 두 신호의 평균 오차가 줄었습니다. 하지만 Brno에서 맥박 오차는 9.58에서 9.62 bpm으로 늘었습니다. 두 실험 모두 사전에 정한 교체 조건을 충족하지 못해 기본 모델은 유지했습니다.", "The original model with the same update had lower joint error on all three releases, yet its pulse error in Brno rose from 9.58 to 9.62 bpm. Neither experiment met its criteria for a general upgrade. The original model remains the default.")}</p></div>
<div><h3>{pair("기록을 시간순으로 재생했습니다", "Replaying the record in order")}</h3>
<p>{pair("Brno 60개 기록의 22,006개 구간을 학습에 썼습니다. 내부 검증은 매번 학습 40명, 구간 보정 8명, 검사 8명으로 나눠 7회 반복했습니다. 두 외부 평가에는 Brno 전원으로 학습한 모델을 고정했습니다.", "The final fit used 22,006 windows from 60 Brno recordings. Each of seven internal splits used 40 people to train, eight to calibrate and eight to test. We froze the models fitted to all of Brno for both external releases.")}</p>
<p>{pair("각 모델은 32개 유닛의 GRU 두 개를 평균합니다. 매시 정각과 30분에 일지를 가리고 발행한 예측 중 첫날 이후를 분석했습니다. 하루 모델은 최근 두 시간과 최대 하루의 수준·변동 폭을 씁니다. 개인별 보정에는 그때까지 도착한 과거 예측의 오차만 씁니다.", "Each model averages two 32-unit GRUs. We scored forecasts made on the hour and half hour after day one with diaries hidden. The day model adds up to a day of level and variability to the last two hours. Local corrections use only outcomes delivered by issue time.")}</p></div>
<div><h3>{pair("어떤 숫자를 비교했나", "Reading the scores")}</h3>
<p>{pair("두 신호의 5분 중앙값을 예측했습니다. MAE는 절대 오차의 평균입니다. WIS는 중심 오차와 예측 구간의 폭, 구간을 벗어난 거리를 함께 평가합니다. 두 지표 모두 CGM은 20 mg/dL, 맥박은 15 bpm으로 나눠 평균했습니다.", "Targets are five-minute median readings. MAE averages absolute errors. WIS scores the center error, interval width and the distance of misses. For each score we average glucose divided by 20 mg/dL and pulse divided by 15 bpm.")}</p>
<p>{pair("먼저 사람별로 평균을 낸 뒤 사람마다 같은 가중치를 줬습니다. 95% 구간은 학습값을 고정하고 사람을 10,000회 복원추출한 결과입니다. Glucdict는 폴더 단위입니다. 학습 불확실성이나 여러 비교의 영향은 반영하지 않습니다.", "Each person contributes equally regardless of forecast count. Descriptive 95% intervals use 10,000 paired resamples of people, or folders in Glucdict, holding fits fixed. They omit training uncertainty and multiple comparisons.")}</p></div>
</div>
<p class="note">{pair("기존에 분석한 공개 자료를 재사용했습니다. Duke는 16명 중 일지 형식이 맞는 15명을 썼습니다. Glucdict 원 논문은 12명을 보고했으나 자료에는 13개 폴더가 있고 독립성은 확인할 수 없습니다. 센서값으로 식사나 운동의 인과 효과, 혈액 검사값, 요당, 장기 상태를 판단할 수 없습니다.", "The project previously studied these releases. The Duke reader accepts 15 of 16 participants due to one incompatible log. Glucdict reports 12 people across a release with 13 usable folders of unknown independence. Sensor forecasts cannot establish causal effects of diet or exercise, blood assays, urine glucose or organ function.")}</p>
<h3>{pair("분석 계획과 데이터 출처", "Plans, data and reproducibility")}</h3>
<div class="refs">
<p><a href="https://yj-yu.github.io/human-worldmodel/research/calibration.html">{pair("온라인 비교표", "Interactive figures")}</a> · <a href="https://yj-yu.github.io/human-worldmodel/?lang=auto#world/calibration">{pair("3D 센서 실험", "3D sensor replay")}</a></p>
<p><a href="{REPO}/blob/{assets.f.data.PLAN}/tools/evidence/SENSOR_CALIBRATION_PLAN.md">{pair("계획 1", "Plan 1")}</a> · <a href="{REPO}/commit/{LOCK}">{pair("학습 모델 고정", "Frozen weights")}</a> · <a href="{REPO}/blob/{assets.f.PLAN}/tools/evidence/PERSONAL_FEEDBACK_PLAN.md">{pair("계획 2", "Plan 2")}</a> · <a href="{REPO}/blob/main/tools/evidence/SENSOR_CALIBRATION.md">{pair("학습과 외부 검증", "Training and transfer")}</a> · <a href="{REPO}/blob/main/tools/evidence/PERSONAL_FEEDBACK.md">{pair("보정과 재현 절차", "Replay and reproduction")}</a> · <a href="https://doi.org/10.1371/journal.pcbi.1008618">WIS</a></p>
<ul lang="en-US">
<li>Saclova, Nemcova, Goldschmidt, Kralik, Chlibkova, Smital, Smisek &amp; Hubalek. <a href="https://doi.org/10.13026/hv8f-3w60">BUT CGM v1.0.0</a>, PhysioNet, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</li>
<li>Contains information from Cho, Kim, Bent &amp; Dunn, <a href="https://doi.org/10.13026/aw6y-fc44">BIG IDEAs Lab v1.1.3</a>, PhysioNet, made available under the <a href="https://opendatacommons.org/licenses/by/1-0/">ODC Attribution License 1.0</a>.</li>
<li>Sean Pikulin. <a href="https://doi.org/10.6084/m9.figshare.25939312.v1">Glucdict v1</a>, Figshare, 2024, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. <a href="https://doi.org/10.1371/journal.pone.0307136">Study</a>.</li>
</ul>
<p>{pair("심전도에서 맥박을 구하고 센서를 시간에 맞춰 요약한 뒤 모델을 학습하고 오차를 집계했습니다.", "We derived pulse from ECG, aligned and binned sensor readings, trained forecasters and summarized replay errors.")}</p></div>
</article>"""


def render():
    first, second = load()
    radios = "".join(
        f'<input type="radio" id="h{h}" name="lead"{" checked" if h == "60" else ""}>'
        for h in LEADS
    )
    picker = "".join(
        f'<label for="h{h}">{pair(h + "분", h + " min")}</label>' for h in LEADS
    )
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>하루를 기억하면 다음 한 시간을 더 잘 맞힐까? · Glucose and pulse forecasts · Human Worldmodel</title>
<style>{CSS}</style>
</head>
<body>
<input type="radio" id="ko" name="language" checked>
<input type="radio" id="en" name="language">
<nav><a href="./index.html">← HWM Research</a><label for="ko">한국어</label><label for="en" lang="en">English</label></nav>
<main>
<header>
<div class="kicker">49 &nbsp; / &nbsp; {pair("연속혈당계와 맥박", "GLUCOSE & PULSE")}</div>
<h1>{pair("하루를 기억하면 다음 한 시간을 더 잘 맞힐까?", "Does a day of sensor history improve the next hour’s forecast?")}</h1>
<p>{pair("최근 두 시간의 기록으로 연속혈당계(CGM) 수치와 맥박을 예측했습니다. 하루치 정보를 더하니 학습에 쓴 지역에서는 오차가 줄었지만 다른 두 지역에서는 그 효과가 이어지지 않았습니다. 예측이 빗나간 정도를 사람마다 따로 학습하면 결과가 달라졌습니다.", "We forecast continuous glucose monitor (CGM) readings and pulse from the last two hours. Adding a day of context reduced error at the development site. That gain did not carry over to either external dataset. Learning from each person’s earlier errors changed the result.")}</p>
<p class="note">{pair("AI 보조 연구 초안 · 후향적 분석 · 동료 심사 전 · 의료용으로 사용할 수 없습니다.", "AI-assisted draft · Retrospective analysis · No peer review · For research use only")}</p>
<div class="links"><a href="../?lang=auto#world/calibration">{pair("3D에서 직접 비교하기", "Try the 3D replay")} ↗</a><a href="#methods">{pair("결과 해석과 한계", "Interpretation and limits")} ↓</a></div>
</header>
{radios}
<div class="picker"><b>{pair("언제의 값을 예측할까요?", "Forecast horizon")}</b>{picker}</div>
{"".join(panel(first, second, h) for h in LEADS)}
{discussion()}
</main>
<footer><a href="./index.html">← {pair("연구 노트", "Research index")}</a><a href="../?lang=auto#world/calibration">Human Worldmodel · 3D ↗</a></footer>
</body>
</html>
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    command = parser.add_mutually_exclusive_group(required=True)
    command.add_argument("--write", action="store_true")
    command.add_argument("--check", action="store_true")
    result = render().encode("utf-8")
    if parser.parse_args().write:
        PAGE.write_bytes(result)
    elif PAGE.read_bytes() != result:
        raise SystemExit("Refresh calibration.html with --write")


if __name__ == "__main__":
    main()
