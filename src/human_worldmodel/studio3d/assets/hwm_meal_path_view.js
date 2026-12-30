/* A forecast made at +60 and four later comparisons on the same body clock. */
(function (S) {
  'use strict';
  const M = S.MealPathModel,
    { icon } = S.WorldView,
    { number } = S.FruitView;
  function name(t, k) {
    return {
      linear: t('시점별 회귀', 'Linear fits'),
      gru: t('전신 + GRU', 'Body + GRU'),
      sensor: t('센서 GRU', 'Sensor GRU'),
      hold: t('마지막 값 유지', 'Hold last'),
      body: t('모의 조직액', 'Tissue sim'),
      decay: t('감쇠 보정', 'Decay'),
    }[k];
  }
  function markup(t) {
    const min = t('분', ' min');
    const picker = (k, label) =>
      `<label><span>${label}</span><select id="mp-${k}">${['linear', 'gru', 'sensor', 'hold', 'decay', 'body'].map((v) => `<option value="${v}">${name(t, v)}</option>`).join('')}</select></label>`;
    const btn = (k, label, symbol = '') =>
      `<button type="button" id="mp-${k}">${symbol ? icon(symbol, 14) : ''}${label}</button>`;
    return `<section id="mp-panel" hidden>
    <div id="mp-card" class="mu-card">
      <div class="mu-row">
        <b>${t('식후 두 번째 시간', 'The second hour')}</b>
        <button type="button" id="mp-play" aria-pressed="false" class="tg-primary"></button>
      </div>
      <div id="mp-original"><p>${t('60분까지의 센서 기록으로 네 시점을 한 번에 예측합니다.', 'One forecast for four checkpoints from CGM through 60 min.')}</p>
      <div class="md-pair mp-picks">${picker('method', t('예측', 'Forecast'))}${picker('compare', t('비교', 'Comparator'))}</div>
      </div>
      ${S.MealNextView.pickers(t)}
      <div id="mp-wait" hidden><span id="mp-why"></span>${btn('go', t('60분으로', 'Go to 60 min'))}</div>
      <div id="mp-results" hidden>
        <div class="mu-row mp-key"><span>${t('식전 대비 변화', 'Change from start')} · mg/dL</span>
        <label><input type="checkbox" id="mp-band"><span id="mp-band-label">${t('동시 90% 구간', 'Joint 90% band')}</span></label></div>
        <svg id="mp-chart" viewBox="0 0 420 172" aria-hidden="true"></svg>
        <label class="mp-scrub"><span id="mp-at"></span>
          <input id="mp-time" type="range" min="60" max="120" step="1" value="60" aria-label="${t('두 번째 시간 재생 시각, 분', 'Replay minute in the second hour')}">
        </label>
        <div id="mp-marks" role="group" aria-label="${t('모형별 예측값과 시점 선택', 'Predictions by method. Select a checkpoint.')}">
          ${M.steps
            .map(
              (at, i) => `<button type="button" data-mp-at="${at}">
            <span>+${at}${min}</span>
            <strong id="mp-first${i}"></strong>
            <b id="mp-second${i}"></b>
            <em id="mp-truth${i}" hidden></em>
          </button>`,
            )
            .join('')}
        </div>
        <div id="mp-readout" aria-live="polite"></div>
        <p id="mp-breakdown"></p>
        ${S.MealNextView.inspector(t)}
        <div class="mp-check">
          <label><input id="mp-reveal" type="checkbox"><span id="mp-reveal-label"></span></label>
          <div id="mp-manual" hidden>
            <p>${t('해당 시각이 되면 센서값을 mg/dL로 넣으세요. 시간을 되돌리면 뒤의 값이 지워지고, 대조를 끄면 네 칸이 모두 비워집니다.', 'Enter levels in mg/dL at each checkpoint. Rewinding clears later entries. Turning off comparison clears all four.')}</p>
            <div id="mp-fields">${M.steps
              .map(
                (at, i) => `<label>+${at}${min}
             <input id="mp-input${i}" type="number" inputmode="decimal" autocomplete="off" min="20" max="600" step="any" disabled>
             </label>`,
              )
              .join('')}</div>
          </div>
          <p id="mp-checked" aria-live="polite" hidden></p>
        </div>
        <p id="mp-scope"></p>
      </div>
    </div>
    ${S.MealNextView.study(t)}
    <div id="mp-study" class="mu-card">
     <div class="mu-row"><b>${t('실제 식사에서의 오차', 'Error on real meals')}</b>
       <div class="tg-tabs" role="group" aria-label="${t('검증 자료', 'Study cohort')}">
        <button type="button" data-mp-site="brno">${t('브르노', 'Brno')}</button>
        <button type="button" data-mp-site="duke">${t('듀크', 'Duke')}</button>
       </div>
     </div>
     <div id="mp-metrics" class="md-pair"></div>
     <p id="mp-verdict"></p>
     <p id="mp-best"></p>
     <p>${t('목표는 한 끼의 네 시점이 모두 구간에 드는 비율 90%입니다. 그 사이의 모든 순간에 적용되지는 않습니다.', 'The target is 90% coverage of all four readings together. It does not cover every instant in between.')}</p>
    </div>
    <div class="mu-row mu-export" id="mp-export">${S.WorldView.research(t, 'mealPath')}${btn('csv', t('예측 CSV', 'Forecast CSV'), 'cloud')}</div>
    <details id="mp-explain">
     <summary>${t('학습 방법과 한계', 'Training and limitations')}${icon('down', 14)}</summary>
     <p>${t('직전 하루, 식전과 식후 15·30·60분 기록을 사용합니다. 보라색은 선택한 모형, 파란색은 비교 모형입니다. 점 사이의 선은 시각 안내입니다.', 'Inputs include the previous day, baseline and 15, 30 and 60 min. Purple and blue show the two selected forecasts. Lines between points are visual guides.')}</p>
     <p>${t('브르노 58명의 586끼로 학습했습니다. 회귀는 시점별로 계수를 학습합니다. GRU는 15분씩 상태를 갱신하는 신경망 세 개의 평균입니다. 센서 GRU는 전신 모의 정보를 제외하고 학습했습니다.', 'We trained on 586 Brno meals in 58 people. Linear models fit each checkpoint separately. We average three GRU networks that update every 15 min. Sensor GRU omits the body simulation.')}</p>
     <p>${t('듀크에서 마지막 값을 유지한 방법의 평균 절대오차가 가장 작았습니다. 개인별 정확도를 보장하지 않습니다. 시각, 측정 간격, 기기와 집단에 따라 결과가 달라집니다.', 'Holding the last measurement had the lowest mean absolute error at Duke. Timing, devices and cohorts affect errors. There is no individual accuracy guarantee.')}</p>
     <p>${t('실제 측정은 적용한 칸에서만 읽습니다. 가상 전신과 요당은 바뀌지 않습니다. 예측 CSV는 개인 입력의 영향을 받습니다. 건강 판단이나 식사·투약 결정에 사용하지 마세요.', 'Only applied readings are used. Body and urine simulations are unchanged. Forecast CSVs reflect your inputs. Do not use for health, diet or treatment decisions.')}</p>
     ${btn('weights', t('회귀·GRU 계수 받기', 'Download fits and GRUs'), 'cloud')}
    </details>
    </section>`;
  }
  function chart(age, first, second, initial, truth, bands) {
    const levels = [
      0,
      initial,
      ...truth.filter(Number.isFinite),
      ...second.map((p) => p.center),
      ...first.flatMap((p) => (bands ? [p.low, p.high] : [p.center])),
    ];
    const lo = Math.floor((Math.min(...levels) - 2) / 5) * 5;
    const hi = Math.ceil((Math.max(...levels) + 2) / 5) * 5;
    const x = (at) => 46 + (at - 60) * 5.8;
    const y = (n) => 12 + ((hi - n) / (hi - lo)) * 127;
    const purple = '#d6b3ff',
      blue = '#77c4fb',
      gold = '#ffd589';
    const trace = (
      rows,
      tone,
      dash,
    ) => `<path stroke="${tone}" stroke-width="2.3" stroke-linejoin="round" stroke-dasharray="${dash}" fill="none"
       d="M${x(60)} ${y(initial)} ${rows.map((p) => 'L' + x(p.at) + ' ' + y(p.center)).join(' ')}"/>`;
    const label = ([v, txt]) => `<text x="36" y="${y(v)}" dy="4" text-anchor="end">${txt}</text>`;
    const tick = [60, ...M.steps];
    const scale = [
      [hi, hi],
      [lo, lo],
    ];
    if (y(0) - y(hi) > 15 && y(lo) - y(0) > 15) scale.push([0, 0]);
    return `<rect x="46" y="11" width="${x(age) - 46}" height="129" fill="#153449"/>
     <path d="M46 12H394M46 139H394 ${tick.map((at) => 'M' + x(at) + ' 12V139').join('')}" stroke="#31495e"/>
     <path d="M46 ${y(0)}H394" stroke="#72889d" stroke-dasharray="3 4"/>
     <g font-size="13" fill="#bfcee4">${scale.map(label).join('')}
       ${tick.map((at) => `<text x="${x(at)}" y="162" text-anchor="middle">+${at}</text>`).join('')}
     </g>
     <path d="M${x(age)} 6V145" stroke="#d0deec" stroke-width="1.2"/>
     ${
       bands
         ? first
             .map(
               (
                 p,
               ) => `<rect width="12" x="${x(p.at) - 6}" y="${y(p.high)}" height="${y(p.low) - y(p.high)}" fill="#c497ff3d" rx="5"/>
       <path stroke="${purple}" d="M${x(p.at) - 6} ${y(p.low)}h12 M${x(p.at) - 6} ${y(p.high)}h12"/>`,
             )
             .join('')
         : ''
     }
     ${trace(second, blue, '5 4')}${trace(first, purple, 'none')}
     ${second.map((p) => `<rect x="${x(p.at) - 4.2}" y="${y(p.center) - 4.2}" width="8.4" height="8.4" fill="${blue}" stroke="#112536"/>`).join('')}
     ${first.map((p) => `<circle cx="${x(p.at)}" cy="${y(p.center)}" r="4.6" stroke="${purple}" fill="#122433" stroke-width="2.3"/>`).join('')}
     <circle cx="46" cy="${y(initial)}" r="4.7" fill="${gold}"/>
     <g class="mp-observed" fill="${gold}" stroke="#2a1506">
       ${truth.map((v, i) => (Number.isFinite(v) ? `<path d="M${x(M.steps[i])} ${y(v) - 6}l6 6 -6 6 -6 -6Z"/>` : '')).join('')}
     </g>`;
  }
  function study(t, key, a, b) {
    const data = S.MealPathData.scores[key];
    const metric = (kind, key) => {
      const v = data.methods[kind];
      return `<div><b>${name(t, kind)}</b><strong>${v.mae.toFixed(2)} <small>mg/dL</small></strong>
        <span id="mp-error-${key}" hidden></span>
        <span>${t('평균 편향', 'Mean bias')} ${number(v.bias)}</span>
        <span>${t('네 점 포함', 'All four inside')} ${(v.joint * 100).toFixed(1)}%</span>
        <span>${t('평균 폭', 'Mean width')} ${v.width.toFixed(1)}</span></div>`;
    };
    const size = t(
      data.people + '명 · ' + data.meals + '끼',
      data.people + ' people · ' + data.meals + ' meals',
    );
    const site = key === 'duke' ? t('외부 검증', 'External test') : t('사람별 교차 검증', 'Held-out people');
    const intro = t(
      '각 사람에 같은 비중을 둔 네 시점의 평균 절대오차입니다.',
      'Mean absolute error across four times with equal weight per person.',
    );
    const lowest = M.methods.reduce((k, v) => (data.methods[k].mae <= data.methods[v].mae ? k : v));
    const best =
      t('여섯 방법 중 평균 오차가 가장 작은 방법은 ', 'Lowest MAE across six methods · ') +
      name(t, lowest) +
      ' (' +
      data.methods[lowest].mae.toFixed(2) +
      ' mg/dL)' +
      t('입니다.', '.') +
      (lowest === 'hold'
        ? t(
            ' 이 방법은 60분 이후의 등락을 표현할 수 없습니다.',
            ' A constant cannot predict rises or falls after 60 min.',
          )
        : '');
    return {
      metrics: metric(a, 'first') + metric(b, 'second'),
      message: site + ' · ' + size + ' · ' + intro,
      best,
    };
  }
  S.MealPathView = Object.freeze({ markup, chart, study, name });
})(globalThis.HWMStudio);
