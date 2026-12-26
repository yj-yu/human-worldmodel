/* A fixed-load experiment with separate blood and microscopy records. */
(function (S) {
  'use strict';
  const { methods } = S.BloodResponse,
    V = S.WorldView;
  const names = (t) => [
    t('혈당', 'Glucose'),
    t('인슐린', 'Insulin'),
    t('C-펩타이드', 'C-peptide'),
    t('글루카곤', 'Glucagon'),
  ];
  const colors = ['#7aead4', '#ffbe80', '#a2bdff', '#ffa5c3'];
  const num = (n) => (!Number.isFinite(n) ? '—' : n >= 100 || n < 0.01 ? n.toPrecision(3) : n.toFixed(2));
  const fold = (v) => num(Math.exp(v)) + '×';
  const compact = (n, d) => (n >= 100 ? n.toPrecision(3) : n.toFixed(d));
  const sign = (n, d = 1) =>
    (Math.abs(n) < 0.5 * Math.pow(0.1, d) ? '' : n > 0 ? '+' : '−') + compact(Math.abs(n), d);
  const btn = (key, body, label = '') =>
    `<button type="button" data-br="${key}"${label ? ' aria-label="' + label + '"' : ''}>${body}</button>`;
  function toolbar(t) {
    return `<div id="br-tools">
    <div class="ch-pills" role="group" aria-label="${t('혈액 검사 실험', 'Blood test studies')}">
     ${[t('반응 비교', 'Response'), t('검증', 'Validation'), t('학습', 'Train'), t('집단 보정', 'Transfer'), t('곡선', 'Curves')].map((s, i) => btn('mode' + i, s)).join('')}
    </div>
    ${btn('csv', V.icon('data', 14) + ' CSV', t('120분 예측 CSV', '120 min forecast CSV'))}
   </div>`;
  }
  function combinations(t, labels) {
    const dots = (m) =>
      colors.map((color, i) => `<i style="--dot:${color}" data-active="${!!(m & (1 << i))}"></i>`).join('');
    return `<details id="br-combinations">
      <summary><span>${t('입력 조합별 오차', 'Error by input set')}</span><strong id="br-score"></strong></summary>
      <div class="br-compare-head">
        <select id="br-score-set" aria-label="${t('오차 비교 자료', 'Cohort for input comparison')}"></select>
        ${btn('combinations', V.icon('data', 14) + ' CSV', t('모든 입력 조합 오차 CSV', 'Export all input errors'))}
      </div>
      <p>${t('평균 절대 로그오차 · 작을수록 좋습니다. 조합을 누르면 선택한 지표만 예측에 사용합니다.', 'Mean absolute log error. Lower is better. Choose a set to use only those readings.')}</p>
      <div class="br-keys">${labels.map((name, i) => `<span style="--dot:${colors[i]}">${name}</span>`).join('')}</div>
      <div class="br-subsets" role="group" aria-label="${t('지표별 오차와 30분 입력 조합', 'Marker error and 30 min input sets')}">
      ${Array.from(
        { length: 16 },
        (_, m) => `<button type="button" data-br="mask${m}">
      <span aria-hidden="true">${dots(m)}</span><b></b></button>`,
      ).join('')}
      </div>
      <p id="br-picked" role="status"></p>
      <p>${t('같은 사람들의 검사 일부를 가리고 비교한 값입니다. 실제 검사 누락이나 개인의 예측 오차는 다를 수 있습니다.', 'The same complete records are scored with selected inputs hidden. Actual missingness and individual errors can differ.')}</p>
    </details>`;
  }
  function markup(t) {
    const labels = names(t);
    return `<section id="br-input" aria-labelledby="br-in-label">
    <div class="ch-line"><h3 id="br-in-label">${t('30분 관측', '30 min readings')} <b id="br-count"></b></h3>
      <div class="br-switches">${btn('switch', '')}
     ${btn('reset', V.icon('reset', 13) + t('예시 복원', 'Reset'))}</div>
    </div>
    <p id="br-guide"></p>
    <div class="br-slider-list">${labels
      .map(
        (name, j) => `<div class="br-row" style="--br-color:${colors[j]}">
      <label for="br-use${j}"><input id="br-use${j}" type="checkbox" checked aria-label="${name + ' ' + t('30분 관측 사용', 'include 30 min reading')}">${name}</label>
      <span class="br-omitted" hidden>${t('미관측', 'Missing')}</span>
      <input type="range" min="0" max="1000" id="br-x${j}" data-br-index="${j}" step="1" aria-label="${name + ' ' + t('30분 공복 대비 배수', 'at 30 min relative to fasting')}">
      <button class="br-exact" type="button" id="br-read${j}"></button>
      <input type="text" id="br-edit${j}" hidden inputmode="decimal" autocomplete="off" spellcheck="false" maxlength="24" aria-describedby="br-notice" aria-label="${name + ' ' + t('30분 배수 직접 입력', 'enter exact 30 min multiple')}">
    </div>`,
      )
      .join('')}</div>
    <div class="ch-line br-fine"><span id="br-range">${t('조절 범위 · 학습 자료의 5~95백분위', 'Sliders span training percentiles 5–95')}</span>${btn('center', t('평균으로', 'At mean'))}</div>
    <p id="br-notice" role="status"></p>
   </section>
   <div id="br-caption">
    <span>${t('혈액 검사와 다른 표본', 'Separate tissue specimen')}</span>
    <div>${btn('depth', t('단면별 보기', 'Depth'))}${btn('islet', t('이자섬 탐색', 'Explore tissue') + V.icon('more', 13))}</div>
   </div>
   ${S.IsletProfile.markup(t)}
   ${S.BloodTransferView.markup(t)}
   ${S.BloodCurveView.markup(t)}
   <section id="br-main">
    <div class="br-source"><b id="br-source"></b><span>75 g OGTT · ${t('연구용 가상 입력', 'Hypothetical input · research only')}</span></div>
    <section id="br-results">
      <div class="ch-line br-line"><h3>${t('공복 대비 120분 예측', '120 min relative to fasting')}</h3><span>${t('지표를 눌러 자세히 보기', 'Select a marker')}</span></div>
      <div class="br-cards" role="group" aria-label="${t('예측을 볼 지표', 'Forecast marker')}">${labels
        .map(
          (v, j) => `<button data-br="pick${j}" type="button" style="--br-color:${colors[j]}">
       <span>${v}</span><strong id="br-value${j}"></strong><small id="br-change${j}"></small>
      </button>`,
        )
        .join('')}</div>
      <div class="br-plotbox">
       <div class="br-legend"><b id="br-name"></b><span id="br-origin">${t('입력', 'Input')}</span><span>${t('집단 평균', 'Common')}</span><span>${t('보정 예측', 'Adjusted')}</span></div>
       <svg id="br-plot" role="img" preserveAspectRatio="none"></svg>
       <p id="br-band"></p>
      </div>
      ${combinations(t, labels)}
      <div class="br-decomposition">
        <div class="ch-line"><h4>${t('입력별 보정 효과', 'Contribution of each reading')}</h4>
        <b id="br-formula"></b></div>
        <div id="br-terms"></div>
        <p>${t('집단 평균에 선택한 입력의 배수를 곱합니다. 계수는 통계적 연관성을 나타냅니다. 호르몬을 조절한 효과는 알 수 없습니다.', 'Multiply the group mean by the selected factors. These fitted associations cannot show the effect of changing a hormone.')}</p>
      </div>
    </section>
    <section id="br-validation" hidden>
      <div class="ch-line br-line"><h3>${t('예측 오차 비교', 'Compare errors')}</h3>
      <select id="br-pop" aria-label="${t('검증 자료', 'Validation set')}"></select></div>
      <div class="br-check">
       <div>
        ${btn('test-file', t('별도 CSV로 평가', 'Score another CSV'))}
        ${btn('test-demo', t('합성 36명 평가', 'Score 36 examples'))}
        ${btn('test-report', t('평가 CSV', 'Report CSV'))}
        ${btn('test-clear', t('평가 지우기', 'Clear test'))}
        <input id="br-eval-file" type="file" accept=".csv,text/csv" hidden>
       </div>
       <p>${t('학습과 같은 형식의 익명 CSV를 사용합니다. 서로 다른 사람이 담긴 파일을 고르세요. 학습 참여자와의 중복은 확인할 수 없습니다.', 'Use an anonymous CSV in training format. Choose different people. Overlap with the training cohort cannot be checked.')}</p>
       <p id="br-test-status" role="status"></p>
      </div>
      <p id="br-coverage"></p>
      <div id="br-table"></div>
      <p class="br-bound">${t('정해진 양의 포도당을 마신 검사만 비교합니다. 혼합식, 운동, 요당이나 진단에 적용할 수 없습니다.', 'Comparisons apply only to the fixed oral load. They do not support mixed meals, exercise, urine estimates or diagnosis.')}</p>
    </section>
    <section id="br-train" hidden>
      <h3>${t('같은 검사로 다시 학습', 'Refit from the same test')}</h3>
      <p>${t('한 사람당 한 줄, 공복과 30분, 120분에 네 가지 검사값이 필요합니다. 같은 지표는 세 시점에 같은 단위를 씁니다.', 'Use one row per person, with four measurements at fasting, 30 and 120 minutes. Keep units consistent across times for each marker.')}</p>
      <div class="br-actions">
       ${btn('public', t('공개 통계로 복원', 'Restore public fit'))}
       ${btn('sample', t('합성 48명 학습', 'Fit 48 examples'))}
       ${btn('template', t('예제 CSV', 'Example CSV'))}
       ${btn('upload', t('내 CSV로 학습', 'Fit my CSV'))}
       <input type="file" accept=".csv,text/csv" id="br-file" hidden>
      </div>
      <p id="br-fit-status" role="status"></p>
      <p>${t('3~3,000명 · 1 MiB 이하 · 식별 정보는 제외합니다. 원본을 전송하거나 저장하지 않습니다. 작은 표본의 계수에도 개인 정보가 남을 수 있습니다.', '3–3,000 people · 1 MiB max. Use anonymous codes. No raw file is sent or stored. Small-sample coefficients can still reveal private information.')}</p>
      <div class="br-weights">
       <div class="ch-line br-model"><h4>${t('전체 입력 계수', 'Full model')}</h4>
        ${btn('restore', t('JSON 열기', 'Open JSON'))}
        ${btn('json', V.icon('data', 14) + t('모델 JSON', 'Save JSON'))}
        <input type="file" id="br-model-file" accept=".json,application/json" hidden>
       </div>
       <div id="br-matrix"></div>
       <p>${t('행은 30분 입력, 열은 120분 출력입니다. 공복 대비 로그 배수를 표준화해 사용합니다. 일부만 선택하면 그 조합으로 다시 학습한 계수가 적용됩니다.', 'Rows are 30 min inputs, columns are 120 min outputs. Inputs are standardized log ratios. Each subset uses its own fitted weights.')}</p>
      </div>
      <p class="br-bound">${t('CellGemma 논문에서 공통 반응과 차이를 나눠 학습하는 생각을 빌렸습니다. 이 모델은 네 혈액 지표로 학습한 릿지 회귀입니다. 세포의 발현이나 분비량을 추론하지 않습니다.', 'Inspired by CellGemma’s separation of common response from variation, this ridge regression uses four blood markers. It cannot infer gene expression or secretion.')}</p>
    </section>
   </section>`;
  }
  // Only three time points are available. The dashed line connects the
  // two after-load endpoints. Only the right endpoint has an error band.
  function plot(svg, t, j, p, q) {
    const x0 = 40,
      w = Math.max(230, svg.clientWidth),
      h = Math.max(155, svg.clientHeight),
      right = w - 48,
      base = h - 26;
    const xs = [x0, x0 + (right - x0) * 0.25, right];
    const avg = Math.exp(q.common[j]),
      observed = q.carry[j] !== null,
      now = observed ? Math.exp(q.carry[j]) : 0,
      end = Math.exp(q.context[j]);
    const limits = S.BloodResponse.errorBand(p, q, j);
    const [lo, hi] = limits ? limits.map((a) => Math.exp(q.context[j] + a)) : [end, end];
    const max = Math.max(1, avg, now, end, lo, hi);
    const top = 14;
    const y = (v) => base - (v / max) * (base - top);
    const line = (x1, y1, x2, y2, color, width = 1, more = '') =>
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${width}" ${more}/>`;
    const label = (x, y, text, c = '#a5bccb', anchor = 'middle') =>
      `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${c}" font-size="11.5" font-weight="550">${text}</text>`;
    const dot = (x, v, color) =>
      `<circle cx="${x}" cy="${y(v)}" r="4.4" fill="${color}" stroke="#0a1926" stroke-width="1.8"/>`;
    const start = y(1),
      last = y(end),
      m = y(avg),
      color = colors[j],
      ink = '#e4efff';
    const middle = max / 2;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const yHead = y(now);
    // Keep the missing mark above the baseline, apart from the grid and
    // the 1× reference. The ratio is undefined at this draw.
    const gapY = start < top + 40 ? base - 19 : top + 21;
    const title =
      names(t)[j] +
      ' · ' +
      t('공복 1배, 30분 ', 'Fasting 1×, 30 min ') +
      (observed ? fold(q.carry[j]) : t('미관측', 'missing')) +
      t(', 120분 평균 ', ', 120 min mean ') +
      fold(q.common[j]) +
      t(', 보정 ', ', adjusted ') +
      fold(q.context[j]);
    svg.setAttribute('aria-label', title);
    const ticks = [0, middle, max].filter((v) => Math.abs(y(v) - start) > 14);
    svg.innerHTML = `<defs><linearGradient id="br-glow" x1="0" x2="0" y1="0" y2="1">
    <stop stop-color="${color}" stop-opacity=".19"/><stop offset="1" stop-color="${color}" stop-opacity=".02"/>
    </linearGradient></defs>
    ${observed ? `<path d="M${x0} ${base} V${start} L${xs[1]} ${yHead} L${right} ${last} V${base}Z" fill="url(#br-glow)"/>` : ''}
    ${ticks.map((v) => line(x0, y(v), right, y(v), '#203649') + label(x0 - 8, y(v) + 4, Number(v.toPrecision(2)) + '×', '#91a8b9', 'end')).join('')}
    ${line(x0, start, right, start, '#465e72', 1, 'stroke-dasharray="3 4"')}
    ${label(x0 - 8, start + 4, '1×', '#d6e5ed', 'end')}
    ${xs.map((x, i) => line(x, top, x, base, '#21364a') + label(x, base + 18, [t('공복', 'Fasting'), t('30분', '30 min'), t('120분', '120 min')][i])).join('')}
    ${
      observed
        ? line(x0, start, xs[1], yHead, ink, 2) +
          line(xs[1], yHead, right, m, '#8298ac', 1.4, 'stroke-dasharray="2 4"') +
          line(xs[1], yHead, right, last, color, 2.4, 'stroke-dasharray="6 4"') +
          dot(xs[1], now, ink)
        : ''
    }
    ${dot(x0, 1, ink)}
    ${
      limits
        ? line(right, y(hi), right, y(lo), color, 12, 'stroke-opacity=".25"') +
          [lo, hi].map((u) => line(right - 7, y(u), right + 7, y(u), color, 1.6)).join('')
        : ''
    }
    <path d="M${right - 10} ${m}l5 -5 5 5 -5 5Z" stroke="#0b1a28" stroke-width="1" fill="#b4c8dc"/>
    <circle cx="${right}" cy="${last}" r="10" fill="${color}" opacity=".15"/>
    ${dot(right, end, color)}
    ${observed ? label(xs[1], yHead > top + 18 ? yHead - 10 : yHead + 21, fold(q.carry[j]), ink) : `<rect x="${xs[1] - 28}" y="${gapY - 13}" rx="5" width="56" height="20" fill="#112b3c"/>` + label(xs[1], gapY + 1, t('미관측', 'Missing'), '#ccdfec')}
    ${label(right + 11, last + 4, fold(q.context[j]), color, 'start')}
   `;
  }
  function terms(t, q, j) {
    const scale = Math.max(0.1, ...q.terms.map((r) => Math.abs(r[j])));
    return names(t)
      .map((name, i) => {
        if (q.carry[i] === null)
          return `<div class="br-term br-excluded"><span>${name}</span><span>${t('제외', 'Excluded')}</span></div>`;
        const v = q.terms[i][j];
        const value = 100 * Math.expm1(v);
        const size = (Math.abs(v) * 48) / scale;
        return `<div class="br-term">
      <span>${name}</span>
      <span class="br-track"><i style="width:${size}%;left:${v >= 0 ? 50 : 50 - size}%;background:${v >= 0 ? '#66dbc8' : '#f6b27c'}"></i></span>
      <b>${compact(Math.exp(v), 3)}×</b><span>${sign(value)}%</span></div>`;
      })
      .join('');
  }
  function table(head, rows) {
    return `<table><thead><tr>${head.map((k) => `<th scope="col">${k}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([k, ...a]) => `<tr><th scope="row">${k}</th>${a.map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  const populations = (t) => ({
    primary: t('SUGAR · 한 명씩 제외', 'SUGAR · leave one out'),
    transfer: t('미국 → 노르웨이', 'USA → Norway'),
    low_to_high: t('여과율 60 미만 → 이상', 'Filtration <60 → ≥60'),
    high_to_low: t('여과율 60 이상 → 미만', 'Filtration ≥60 → <60'),
  });
  function evidence(t, pack, key, test) {
    const separate = key === 'test';
    const d = separate ? test : pack.scores[key];
    if (!d)
      return `<p>${t('이 계수 파일에는 검증 기록이 없습니다. 별도 자료로 현재 계수를 평가할 수 있습니다.', 'The file contains no validation scores. You can evaluate these coefficients on a separate dataset.')}</p>`;
    const m = [t('평균', 'Mean'), t('30분 유지', 'Carry'), t('자체', 'Own'), t('보정', 'Adjusted')];
    const measures = [t('종합', 'Overall'), ...names(t)];
    const foreign = key === 'transfer',
      published = !separate && pack.kind === 'public';
    const headings = [t('검사', 'Marker'), ...m];
    const rows = d.mae.map((row, i) => {
      const best = Math.min(...methods.map((k) => row[k]));
      return [
        measures[i],
        ...methods.map((k) =>
          row[k] === best ? '<strong>' + compact(best, 3) + '</strong>' : compact(row[k], 3),
        ),
      ];
    });
    const notes = separate
      ? (test.example
          ? t('새로 생성한 합성 예제입니다. ', 'Fresh synthetic examples. ')
          : t('내 CSV를 현재 계수로 평가했습니다. ', 'Scored your CSV with fixed coefficients. ')) +
        t(
          '평가 자료로 다시 학습하지 않았습니다. 30분의 로그 배수 중 하나라도 학습 평균에서 표준편차 3배를 넘은 사람은 ' +
            test.outside +
            '명입니다.',
          'No refitting. ' +
            test.outside +
            ' people had at least one 30 min log ratio more than three training SDs from the mean.',
        )
      : foreign
        ? t(
            '노르웨이 자료에는 비교할 두 지표만 있습니다. 미국 자료에서 두 입력으로 다시 학습했습니다. 이때는 30분 값을 유지한 쪽이 평균 오차가 더 작았습니다.',
            'Two markers are comparable in Norway. With the model refitted on these two US inputs, holding the 30 min observation gave lower average error in Norway.',
          )
        : !published
          ? t(
              '한 사람의 세 시점을 모두 제외해 다시 학습한 뒤 그 사람의 공복과 30분 관측만 사용했습니다.',
              'Each forecast uses two early observations. All three draws for that person were excluded when fitting.',
            )
          : key === 'primary'
            ? t(
                '99명 중 네 지표가 모두 있는 93명을 한 명씩 제외해 검증했습니다. 네 지표를 함께 써도 각 지표만 썼을 때와 종합 오차는 비슷했습니다. 인슐린은 집단 평균보다 나빠졌습니다.',
                '93 of 99 people had a complete panel. Leave-one-out error was similar with four inputs and each marker alone. Insulin error increased versus the common response.',
              )
            : t(
                '여과율 수치는 학습과 평가 집단을 나누는 데만 썼습니다. 각 개인의 입력에는 포함되지 않습니다.',
                'Filtration estimates only split the training and test groups. They are absent from the predictors.',
              );
    return `<div class="br-numbers">
     <div><span>${t('평가 인원', 'People scored')}</span><b>${d.n}</b></div>
     <div><span>${t('평균보다 오차 감소', 'Beat the mean')}</span><b>${d.vs.common.better} / ${d.n}</b></div>
     <div><span>${t('30분 유지보다 감소', 'Beat carry')}</span><b>${d.vs.carry.better} / ${d.n}</b></div>
    </div>
    <p>${notes}</p>
    <h4>${t('평균 절대 로그오차 · 작을수록 좋음', 'Mean absolute log error · lower is better')}</h4>
    ${table(headings, rows)}
    <p>${t('평균은 집단의 기하평균, 자체는 지표별 변화만 반영합니다. 보정은 사용 가능한 지표를 함께 봅니다.', 'Mean is the group geometric mean. Own uses only that marker. Adjusted uses every available marker.')}</p>
    ${
      published
        ? `<div class="br-diff">${t('보정 − 평균', 'Adjusted − mean')} <b>${sign(d.vs.common.change, 4)}</b> · 95% [${d.vs.common.interval.map((x) => sign(x, 4)).join(', ')}]</div>
      <p>${t('같은 사람의 오차 차이를 10,000회 재표집했습니다. 모델을 다시 학습할 때의 불확실성은 포함하지 않습니다.', '10,000 paired resamples of scored people. The interval excludes uncertainty from refitting.')}</p>`
        : ''
    }`;
  }
  function coefficients(t, pack) {
    const labels = names(t);
    return table(
      [t('입력 ↓', 'Input ↓'), ...labels],
      pack.model.weights.map((r, i) => [labels[i], ...r.map((v) => sign(v, 3))]),
    );
  }
  S.BloodView = Object.freeze({
    markup,
    toolbar,
    names,
    colors,
    num,
    fold,
    sign,
    plot,
    terms,
    evidence,
    coefficients,
    populations,
  });
})(globalThis.HWMStudio);
