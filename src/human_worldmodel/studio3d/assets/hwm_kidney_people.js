/* Group observations and precomputed forecasts from kidney_stress_results.json.
   Protein arm from Margain et al., Table 3 and the tofu control paragraph.
   A group comparison cannot set an individual's renal response. */
(function (S) {
  'use strict';
  const A = {
    slope: 0.19453113,
    pressures: [85, 83, 86, 85],
    flows: [1152, 1039, 950, 1012],
    training: [
      [0, 0, 0, 0],
      [-9.80902778, -5.71428571, -14.45315484, -9.31382923],
      [-17.53472222, 2.85714286, -15.32588592, -17.76018431],
      [-12.15277778, 0, 0, 0],
    ],
    doppler: [
      {
        values: [
          [-5.11845569, -7.05026293, -15.66530704, -9.31382923],
          [-10.89929976, -13.5563165, -28.83778302, -17.76018431],
          [-8.88119954, 1.71062797, -7.7164191, -9.31382923],
          [-20.30875699, -9.95475113, -25.87290039, -17.76018431],
        ],
        mae: [6.38366434, 8.80356461, 3.50936511],
        age: [11.94825532, -7.10845476],
      },
      {
        values: [
          [-6.65663139, -8.34590246, -16.84086026, -9.31382923],
          [-16.49961241, -14.15284062, -29.32885394, -17.76018431],
          [-8.45050851, -3.46540117, -12.41270811, -9.31382923],
          [-17.17459463, -0.80013244, -18.33663012, -17.76018431],
        ],
        mae: [6.3489031, 7.03442637, 1.34167003],
        age: [9.48871377, -8.11766722],
      },
    ],
    protein: [
      [30, 60, 11, 5, 17, 3, 13],
      [60, 90, 11, 10, 15, 0.2, 11],
      [90, 120, 11, 9, 16, -1, 10],
    ],
  };
  const { fmt, sign, info } = S.KidneyBoard;
  const $ = (
    head,
    rows,
  ) => `<table><thead><tr>${head.map((name) => '<th scope="col">' + name + '</th>').join('')}</tr></thead>
    <tbody>${rows
      .map(
        (line) =>
          `<tr><th scope="row">${line[0]}</th>${line
            .slice(1)
            .map((v) => '<td>' + v + '</td>')
            .join('')}</tr>`,
      )
      .join('')}</tbody></table>`;
  function comparison(tr, rows, names, method) {
    const series = [
      tr('관측', 'Observed'),
      tr('압력', 'Pressure'),
      tr('학습', 'Fitted'),
      tr('압력 완충', 'Buffered'),
    ];
    const x = (v) => 109 + (v + 30) * 6.2;
    const mark = (x, y, color, shape) =>
      shape
        ? `<rect fill="${color}" x="${x - 3}" y="${y - 3}" width="6" height="6"/>`
        : `<circle cx="${x}" cy="${y}" r="3.5" fill="${color}"/>`;
    const color = ['#74e0ce', '#9daecc', '#ffbf78'];
    return `<div class="kb-chart"><svg viewBox="0 0 380 170" aria-hidden="true">
       ${[-30, -20, -10, 0, 10]
         .map(
           (v) => `<path d="M${x(v)} 22V166" stroke="${v ? '#263949' : '#607889'}"/>
        <text x="${x(v)}" y="14" text-anchor="middle">${v}%</text>`,
         )
         .join('')}
       ${rows
         .map((row, i) => {
           const y = 40 + 36 * i;
           return `<text x="3" y="${y + 4}">${names[i]}</text>${[0, 1, method].map((k, j) => `<path d="M${x(0)} ${y + (j - 1) * 8}H${x(row[k])}" stroke="${color[j]}" stroke-width="2" opacity=".68"/>${mark(x(row[k]), y + (j - 1) * 8, color[j], j)}`).join('')}`;
         })
         .join('')}
      </svg>
      <div class="kb-keys">${[0, 1, method].map((k, j) => `<span><i style="--ink:${color[j]}"></i>${series[k]}</span>`).join('')}</div>
     </div>${$(
       ['mmHg', series[0], series[1], series[method]],
       rows.map((r, i) => [names[i], ...[0, 1, method].map((k) => sign(r[k], 2) + '%')]),
     )}`;
  }
  function training(tr, method) {
    const names = [tr('기준', 'Baseline'), '−15', '−30', tr('회복', 'Recovery')];
    return `<h3>${tr('혈압이 돌아와도 혈류는 달랐다', 'Flow lagged behind pressure')}</h3>
     <p>${tr('건강한 성인 8명의 하체 음압 실험입니다. 두 단계의 MRI 평균 유량으로 저항 반응을 학습했습니다. 가로축은 각 조건의 기준 대비 변화입니다.', 'Eight healthy adults underwent lower body negative pressure. We fitted a resistance response to mean MRI flow at two suction levels. All changes use the study baseline.')}</p>
     ${comparison(tr, A.training, names, method)}
     <div class="kb-data">
      ${info(tr('평균 동맥압 · mmHg', 'Mean pressure · mmHg'), A.pressures.join(' → '))}
      ${info(tr('혈류 · mL/min', 'Flow · mL/min'), A.flows.join(' → '))}
      <p>${tr('−30 mmHg에서 압력만 쓰면 증가를 예측했지만 MRI는 17.5% 감소했습니다. 학습식은 감소 방향을 맞췄습니다. 회복기에 남은 12.2% 감소는 두 식 모두 놓쳤습니다.', 'At −30 mmHg pressure alone predicted an increase. MRI showed a 17.5% fall. The fitted rule got the direction right. Both missed the 12.2% deficit in recovery.')}</p>
      <p>${tr('한쪽 신동맥에서 측정한 뒤 양쪽이 같다고 가정한 수치입니다. 위의 단일 신장 3D에서 계산한 절대 유량과 직접 비교할 수 없습니다.', 'The study assumed symmetry from a single renal artery. Absolute flows cannot be compared to the single-kidney rendering.')}</p>
      <p>van der Bel et al. · 10.1007/s10286-018-0570-7</p></div>`;
  }
  function external(tr, ui, method) {
    const d = A.doppler[+ui.repeat];
    const names = [tr('청년', 'Younger'), tr('고령', 'Older')].flatMap((k) =>
      ['−15', '−30'].map((v) => k + ' ' + v),
    );
    return `<h3>${tr('다른 20명에게도 맞았을까?', 'Did the fit transfer to 20 others?')}</h3>
      <p>${tr('새 연구에서 두 연령대 각 10명의 도플러 속도 변화를 비교했습니다. 속도와 유량은 측정 단위가 달라 변화율만 대조했습니다.', 'A separate study measured Doppler speed in two age groups of ten. We compared percentage changes. Speed and volume flow are distinct measures.')}</p>
      <div class="kb-set">${S.KidneyView.bar('visit', { first: tr('첫 방문', 'First visit'), repeat: tr('같은 사람 재방문', 'Same people again') })}</div>
      ${comparison(tr, d.values, names, method)}
      <div class="kb-offset">${info(tr('압력 오차', 'Pressure MAE'), fmt(d.mae[0], 2) + ' pp')}${info(tr('학습 오차', 'Fitted MAE'), fmt(d.mae[1], 2) + ' pp')}${info(tr('완충 오차', 'Buffered MAE'), fmt(d.mae[2], 2) + ' pp')}</div>
      <p>${tr('학습 후 평균 절대 오차는 청년에서 ', 'Fitting changed mean absolute error by ')}${sign(d.age[0], 2)} pp${tr(', 고령에서 ', ' for younger and ')}${sign(d.age[1], 2)} pp${tr(' 변했습니다. 연령과 자극 단계별 평균 4개를 같은 비중으로 계산했습니다.', ' for older adults. All four age-by-stage means count equally.')}</p>
      <p>${tr('주 분석인 첫 방문에서 학습 후 오차가 증가했습니다. 혈압 변동을 완전히 상쇄한 대안은 탐색 결과입니다. 이 보정은 전신 예측에 쓰지 않습니다.', 'Error increased on the primary first visit. Full buffering of pressure variation is exploratory. This calibration stays out of whole-body predictions.')}</p>
      <p>Clark, Monahan &amp; Drew · 10.14814/phy2.13674</p>`;
  }
  function protein(tr, st, index) {
    const meals = (st.events || []).filter((e) => e.kind === 'meal').sort((a, b) => a.at - b.at);
    const chosen = meals[index];
    const mass = Number(st.person?.mass);
    const load = Number.isFinite(mass) && mass > 0 ? mass * 0.7 : 0;
    const y = (x) => 107 - 3.5 * x;
    const shade = ['#87ddec', '#fec488'];
    const arms = [tr('참치', 'Tuna'), tr('두부', 'Tofu')];
    const records = meals.length
      ? `<select id="kb-food" aria-label="${tr('일정의 식사', 'Meal in schedule')}">${meals.map((e, i) => `<option value="${i}" ${i === index ? 'selected' : ''}>${st.l.at(st.start, e.at)} · ${tr('식사', 'Meal')} ${i + 1}</option>`).join('')}</select>`
      : '';
    return `<h3>${tr('단백질의 양이 같아도', 'Equal protein, different meals')}</h3>
   <p>${tr('참치 통조림으로 체중 1 kg당 단백질 0.7 g을 섭취한 뒤 양쪽 신장의 혈류를 MRI로 측정했습니다. 17명 중 5명은 두부로도 같은 양의 단백질을 먹었습니다.', 'MRI measured combined renal flow after 0.7 g protein per kg of body mass from canned tuna. Five of the 17 participants returned for the same protein dose from firm tofu.')}</p>
   <div class="kb-chart">
     <div class="kb-keys">${arms.map((label, k) => `<span><i style="--ink:${shade[k]}"></i>${label}</span>`).join('')}<span>${tr('평균 ± 표준편차', 'Mean ± SD')}</span></div>
     <svg viewBox="0 0 360 184" aria-hidden="true">
      ${[-10, 0, 10, 20].map((v) => `<path d="M39 ${y(v)}h312" stroke="${v ? '#25394c' : '#7b95a7'}"/><text x="33" y="${y(v) + 3}" text-anchor="end">${v}%</text>`).join('')}
      ${A.protein
        .map((a, i) => {
          const cx = 88 + 106 * i;
          return `<text x="${cx}" y="175" text-anchor="middle">${a[0]}–${a[1]} min</text>${arms
            .map((_, j) => {
              const mid = cx + (j ? 13 : -13),
                p = j ? 5 : 2,
                m = a[p],
                s = a[p + 1];
              return `<path d="M${mid} ${y(m + s)}V${y(m - s)}m-5 0h10M${mid - 5} ${y(m + s)}h10" stroke="${shade[j]}" stroke-width="1.8"/><circle cx="${mid}" cy="${y(m)}" r="5" fill="${shade[j]}"/>`;
            })
            .join('')}`;
        })
        .join('')}
     </svg>
   </div>
   ${$(
     ['min', arms[0], 'n', arms[1], 'n'],
     A.protein.map(([a, b, m, s, n, x, d]) => [
       a + '–' + b,
       (m > 0 ? '+' : '') + m + '±' + s + '%',
       n,
       (x > 0 ? '+' : '') + x + '±' + d + '%',
       5,
     ]),
   )}
   <p>${tr('식사 시작 뒤 각 구간에서의 기준 대비 변화입니다. 참치군의 공복 혈류는 체표면적 1.73 m²당 1,116±224 mL/min입니다. 두부 섭취 후 변화는 어느 구간에서도 유의하지 않았습니다.', 'Changes from baseline are grouped by time from meal start. Fasting flow in the tuna study was 1,116±224 mL/min per 1.73 m². No tofu interval differed significantly from its baseline.')}</p>
   <div class="kb-data"><div class="kb-heading"><strong>${tr('내 일정과 양 비교', 'Compare amounts')}</strong>${records}</div>
    ${load ? info(tr('현재 체중으로 환산한 연구 단백질량', 'Study dose at model mass'), fmt(load) + ' g') : ''}
    ${info(tr('일정에 입력한 단백질', 'Entered protein'), Number.isFinite(chosen?.protein) ? fmt(chosen.protein) + ' g' : tr('입력 없음', 'Unspecified'))}
    <p>${tr('연구에서는 식전 물 400 mL, 식사 중 물 200–500 mL를 허용하고 식사를 20분 안에 마쳤습니다. 개인의 식후 혈류를 이 집단 평균으로 환산하지 않습니다.', 'Participants received 400 mL of water before imaging and could drink 200–500 mL during the 20-minute meal. The group means do not predict flow after an individual meal.')}</p>
   </div>
   <p>Margain et al. · Kidney360 · 10.34067/KID.0000001395 · CC BY 4.0</p>`;
  }
  function show(tr, st, ui) {
    if (ui.study === 'meal') return protein(tr, st, ui.food);
    const method = ui.buffered ? 3 : 2;
    return `<div class="kb-set">${S.KidneyView.bar('method', { fit: tr('학습한 저항 반응', 'Fitted resistance'), buffered: tr('완충 가정', 'Buffer pressure') })}</div>
       ${ui.study === 'velocity' ? external(tr, ui, method) : training(tr, method)}
       <details><summary>${tr('학습식과 측정 조건', 'Estimation and measurements')}</summary>
       <p>${tr('하체에 음압을 가한 크기를 30 mmHg로 나눈 값이 x입니다. 학습식은 출구 압력 50 mmHg를 뺀 압력비에 exp(−0.194531 x)를 곱합니다. 완충 가정은 압력비를 1로 두고 다시 맞춘 exp(−0.195531 x)를 씁니다.', 'Here x is the suction magnitude divided by 30 mmHg. The fitted model multiplies the pressure ratio above 50 mmHg by exp(−0.194531 x). The buffered model fixes that ratio to one and refits exp(−0.195531 x).')}</p>
       <p>${tr('MRI 단계는 15분, 도플러 단계는 10분입니다. 논문의 도플러 막대 높이를 읽은 값이라 반올림과 판독 오차가 있습니다. 재방문은 어유 보충 12주 뒤 같은 사람들입니다.', 'MRI stages lasted 15 minutes, Doppler stages 10. Doppler values carry reading and rounding error from published bars. The repeat visit followed 12 weeks of fish oil in the same participants.')}</p></details>`;
  }
  S.KidneyPeople = Object.freeze({ show, observations: A });
})(globalThis.HWMStudio);
