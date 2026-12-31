/* Same clock for whole-body, skin and capillary views. Instrument changes are
 * estimates or matched observations. Never present them as organ state. */
(function (S) {
  'use strict';
  const M = S.MealPairModel,
    A = S.MealPairData;
  const { icon } = S.WorldView,
    { number } = S.FruitView;
  const targets = M.times,
    grid = [0, 15, 30, 45, 60, 75, 90, 105, 120];
  const button = (id, txt, ic = '', cls = '') =>
    `<button type="button" class="${cls}" id="mx-${id}">${ic ? icon(ic, 14) : ''}${txt}</button>`;
  function name(t, key) {
    return {
      sensor: t('센서', 'CGM'),
      blood: t('손끝 혈당', 'Fingerstick'),
      paired: t('전신 + 센서 이력', 'Body + CGM history'),
      history: t('센서 이력만', 'CGM history only'),
      body: t('전신 모의만', 'Body only'),
      hold: t('직전 센서값 유지', 'Hold latest CGM change'),
      group: t('연구 평균', 'Study mean'),
      sim: t('모의', 'Simulation'),
      manual: t('직접 입력', 'My readings'),
    }[key];
  }
  const channel = (t, i) => name(t, i ? 'sensor' : 'blood');
  function glance(t, key) {
    return `<section id="mx-${key}" class="mx-glance" hidden>
    <div><span class="mx-now"></span><span><span class="mx-source"></span> · ${t('변화 예측', 'Forecast Δ')} · mg/dL</span></div>
    <div class="mx-sites">${['capillary', 'skin'].map((mode, j) => `<button type="button" data-mx-view="${mode}" aria-label="${j ? t('센서 예측과 피부 단면 보기', 'Inspect CGM and skin cross-section') : t('손끝 혈당 예측과 모세혈관 보기', 'Inspect the fingerstick target and capillary')}"><span><i></i>${channel(t, j)}</span><b>—</b>${icon('more', 13)}</button>`).join('')}</div>
    ${key === 'micro' ? `<div class="mx-scrub"><span id="mx-when"></span><input type="range" id="mx-minute" step="1" min="0" max="120" aria-label="${t('조직 단면의 식후 시각', 'Minutes after meal in tissue view')}">${button('advance', t('15분 진행', 'Step 15 min'), 'play')}</div>` : ''}
   </section>`;
  }
  function input(t, which, at) {
    const part = which ? 'cgm' : 'meter';
    const label = at ? '+' + at + t('분', ' min') : t('식전', 'Start');
    return `<label><span>${label}</span><input type="number" autocomplete="off" inputmode="decimal" step="any" min="20" max="600" placeholder="—" disabled id="mx-${part}${at}" aria-label="${channel(t, which)} ${label}, mg/dL"></label>`;
  }
  function markup(t) {
    return `<section id="mx-panel" hidden>
    <div class="mx-heading"><b>${t('혈액과 센서 비교', 'Fingerstick and CGM')}</b>
       ${button('play', t('시간 재생', 'Play'), 'play', 'tg-primary')}</div>
    <div class="tg-tabs mx-switch" role="group" aria-label="${t('관측 출처', 'Observation source')}">
     ${['group', 'sim', 'manual'].map((v) => `<button type="button" data-mx-source="${v}" aria-pressed="false">${name(t, v)}</button>`).join('')}
    </div>
    <p id="mx-origin"></p>
    <details id="mx-inputs" hidden><summary>${t('기기 수치 입력', 'Enter readings')} · mg/dL ${icon('down', 14)}</summary>
      <p>${t('현재 시각까지 기기에 나온 원래 수치를 입력하세요. 센서값으로만 보정합니다. 손끝 혈당은 원할 때 대조용으로 넣으세요.', 'Enter original readings through the current time. Only CGM enters the fit. Fingerstick values are optional checks.')}</p>
      <b>${name(t, 'sensor')}</b><div class="mx-fields">${grid.map((at) => input(t, 1, at)).join('')}</div>
      <b>${name(t, 'blood')} · ${t('확인용', 'Checks')}</b><div class="mx-fields">${[0, ...targets].map((at) => input(t, 0, at)).join('')}</div>
      <div class="mx-heading"><span>${t('현재 창에서만 사용', 'Only in this panel')}</span>${button('clear', t('지우기', 'Clear'))}</div>
    </details>
    <section id="mx-card">
       <div class="mx-options"><select id="mx-method" aria-label="${t('예측 방법', 'Forecasting method')}">
       ${M.methods.map((k) => `<option value="${k}">${name(t, k)}</option>`).join('')}</select>
       <label id="mx-show"><input type="checkbox" id="mx-band">${t('구간 목표 90%', '90% target band')}</label>
       </div>
       <p class="mx-legend"><span><i></i>${name(t, 'blood')}</span><span><i></i>${name(t, 'sensor')}</span>
       <span>${t('식전 대비 변화', 'Change')} · mg/dL</span></p>
       <div class="mx-chart"><svg viewBox="0 0 456 165" id="mx-plot" aria-hidden="true"></svg></div>
       <div class="mx-range"><span id="mx-age"></span><input id="mx-time" step="1" min="0" max="120" type="range" aria-label="${t('식후 경과 시간', 'Minutes after meal')}"></div>
       <div class="mx-ticks" role="group" aria-label="${t('측정 시각으로 이동', 'Go to a check')}">
       ${targets.map((at) => `<button type="button" data-mx-at="${at}"><span>+${at}${t('분', ' min')}</span><b>—</b><b>—</b></button>`).join('')}</div>
       <p id="mx-markers"></p>
       <div id="mx-row" aria-live="polite"></div>
       <p id="mx-help"></p>
       <div class="mx-actions">
        ${button('earlier', t('이전', 'Back'), 'back')}
        ${button('step', t('15분 진행', 'Step 15 min'), 'play', 'tg-primary')}
        ${button('jump', t('3D에서 보기', 'View in 3D'), 'human')}
       </div>
       <details id="mx-terms"><summary>${t('두 예측에 쓴 값', 'What went into each forecast')} ${icon('down', 14)}</summary><div id="mx-breakdown"></div></details>
    </section>
    <section id="mx-benchmark">
      <div class="mx-heading"><b>${t('15분 뒤 평균 절대오차', '15-minute mean absolute error')}</b><span>mg/dL</span></div>
      <p>${t('바스 연구 · 15명, 105회 방문, 525개 시점. 평가할 사람과 음식은 모두 학습에서 뺐습니다.', 'Bath study · 15 people, 105 visits, 525 checks. Each test person and food were excluded together during fitting.')}</p>
      <div class="mx-grid"><span></span><b>${channel(t, 0)}</b><b>${channel(t, 1)}</b>${M.methods.map((k) => `<span>${name(t, k)}</span>${A.mae[k].map((x) => `<strong>${x.toFixed(2)}</strong>`).join('')}`).join('')}</div>
      <p class="mx-limit">${t('다른 연구의 정맥혈과 비교하면 센서 이력만 쓴 모형의 오차가 더 작았습니다. 두 값을 함께 덮는 구간의 포함률도 목표보다 낮았습니다. 개인의 검사 결과나 치료 결정에 쓰지 마세요.', 'In a separate study of venous plasma, the model using CGM history alone did better. Paired intervals also fell short of their target. Do not use this to infer personal test results or guide treatment.')}</p>
    </section>
    <div class="mu-row mu-export">${S.WorldView.research(t, 'mealPair')}${button('csv', t('예측 CSV', 'Forecast CSV'), 'cloud')}</div>
    <details id="mx-info"><summary>${t('학습 자료와 단위', 'Training and units')} ${icon('down', 14)}</summary>
     <p>${t('예측에 쓰는 네 값은 최근 센서 변화, 직전 15분 증감, 입력한 식사로 모의한 목표 시각의 혈액과 조직액 변화입니다. 식후 다섯 시각에 손끝 채혈과 센서의 변화를 따로 학습했습니다.', 'The four inputs are the latest CGM change from baseline, its last 15-minute increment, and blood and tissue changes simulated from the meal at the target time. We fitted two targets separately at each of five times.')}</p>
     <p>${t('손끝 혈당, 정맥혈, 조직액과 센서값에는 차이가 있습니다. 예측과 직접 입력은 원래 인체나 소변 수치를 바꾸지 않습니다. 구간은 한 시점의 두 값을 함께 덮도록 정했습니다. 전체 곡선에 대한 보장은 없습니다.', 'Fingerstick glucose, venous plasma, tissue fluid and CGM differ. Forecasts and typed values leave simulated organs and urine unchanged. The paired interval applies at one time, with no full-curve guarantee.')}</p>
     <p>${t('다운로드한 CSV에서 관측값의 변화를 추정할 수 있습니다. 개인 자료처럼 보관하세요.', 'Forecast CSVs may reveal observed changes. Keep them private.')}</p>
     <p>Javier Gonzalez · Mendeley Data v1 · doi:10.17632/3m82byt9s3.1 · CC BY 4.0. ${t('단위 변환, 방문별 변화량과 오차 집계, 모형 학습.', 'Unit conversion, aggregation of visit changes and errors, model fitting.')}</p>
     ${button('weights', t('공통 계수 받기', 'Download model'), 'cloud')}
    </details>
   </section>`;
  }

  const value = (v) => (Number.isFinite(v) ? number(v) : '—');
  function chart(rows, age, band) {
    const shown = rows.filter(Boolean);
    const values = [0];
    for (const row of shown) {
      if (row.result)
        for (const v of row.result.values) {
          const h = band ? row.result.half || 0 : 0;
          values.push(v + h, v - h);
        }
      values.push(...row.observed.filter(Number.isFinite));
    }
    const bound = Math.max(...values) - Math.min(...values);
    const unit = bound > 180 ? 50 : bound > 90 ? 20 : bound > 45 ? 10 : 5;
    const lo = unit * Math.floor((Math.min(...values) - 1) / unit),
      hi = unit * Math.ceil((Math.max(...values) + 1) / unit);
    const x = (t) => 49 + (388 * t) / 120,
      y = (v) => 11 + (128 * (hi - v)) / (hi - lo);
    const color = ['#ff9997', '#75dfd1'];
    const label = (a, b, s, k, where = 'middle') =>
      `<text x="${a}" y="${b}" text-anchor="${where}" fill="${k}">${s}</text>`;
    let text = '';
    for (const v of [lo, hi, 0]) {
      const pos = y(v);
      text += `<path d="M49 ${pos}H437" stroke="${v === 0 ? '#557081' : '#304353'}" stroke-dasharray="${v === 0 ? '3 3' : 'none'}"/>`;
      if (v !== 0 || Math.min(Math.abs(pos - y(lo)), Math.abs(pos - y(hi))) > 15)
        text += label(42, pos + 4, v, '#a9bbcc', 'end');
    }
    for (const t of [0, 15, ...targets]) {
      text +=
        `<path d="M${x(t)} 11V139" stroke="#2a4353"/>` +
        label(x(t), 158, t, age >= t ? '#c7d7ea' : '#829aad');
    }
    text += `<path d="M${x(age)} 7V143" stroke="#d1dee8" opacity=".78" stroke-width="1.6"/>`;
    for (const j of [0, 1]) {
      let last = null;
      for (const row of shown) {
        const actual = row.observed[j],
          pred = row.result?.values[j],
          xx = x(row.at) + (j ? 6 : -6);
        const k = color[j];
        if (Number.isFinite(pred)) {
          if (band && row.result.half !== null) {
            const top = y(pred + row.result.half),
              bottom = y(pred - row.result.half);
            text += `<rect class="mx-band" x="${xx - 4.5}" y="${top}" width="9" height="${bottom - top}" rx="4" fill="${k}" fill-opacity=".17" stroke="${k}" stroke-opacity=".52"/>`;
          }
          if (last)
            text += `<path d="M${last[0]} ${last[1]}L${xx} ${y(pred)}" stroke="${k}" opacity=".8" stroke-width="1.7" stroke-dasharray="4 3"/>`;
          last = [xx, y(pred)];
          text += `<circle class="mx-dot" cx="${xx}" cy="${y(pred)}" r="4.9" stroke="${k}" stroke-width="2.4" fill="#0b1a2a"/>`;
        } else last = null;
        if (Number.isFinite(actual)) {
          const yy = y(actual);
          if (Number.isFinite(pred))
            text += `<path d="M${xx} ${y(pred)}V${yy}" stroke="${k}" stroke-width="1.6" opacity=".8"/>`;
          text += `<path class="mx-real" d="M${xx} ${yy - 4.5}l4.5 4.5-4.5 4.5-4.5-4.5Z" fill="${k}" stroke="#0d1c2b" stroke-width=".8"/>`;
        }
      }
    }
    return text;
  }
  function row(t, at, source) {
    if (!at) return '';
    const min = t('분', ' min');
    const cells = (points) => points.map((v) => `<strong>${value(v)}</strong>`).join('');
    const err = at.errors.map((v) => `<strong>${v === null ? '—' : v.toFixed(1)}</strong>`).join('');
    const group = source === 'group';
    const obs = group
      ? t('측정 평균', 'Study mean')
      : source === 'sim'
        ? t('모의값', 'Simulation')
        : t('직접 입력', 'Readings');
    return `<div class="mx-grid"><b>+${at.from} → +${at.at}${min}</b><b>${channel(t, 0)}</b><b>${channel(t, 1)}</b>
    <span>${group ? t('예측 평균', 'Mean forecast') : t('예측', 'Forecast')}</span>${cells(at.result?.values || [null, null])}
    <span>${obs}</span>${cells(at.observed)}
    <span>${group ? t('평균 절대오차', 'Individual MAE') : t('절대 차이', 'Absolute gap')}</span>${err}</div>`;
  }
  function parts(t, r) {
    const names = [
      t('절편', 'Intercept'),
      t('센서 변화', 'CGM change'),
      t('직전 증감', 'Last increment'),
      t('모의 혈액', 'Sim. blood'),
      t('모의 조직액', 'Sim. tissue'),
    ];
    return `<div class="mx-grid"><b>mg/dL</b><b>${channel(t, 0)}</b><b>${channel(t, 1)}</b>${r.result.terms.map((v, i) => `<span>${names[i]}</span>${v.map((x) => `<strong>${number(x, 2)}</strong>`).join('')}`).join('')}</div>
   <p>${t('한 열의 값을 반올림 전에 더하면 해당 변화량 예측입니다. 각 값은 회귀식에 기여한 양으로, 생리적인 원인으로 해석할 수 없습니다.', 'Add a column before rounding to obtain its forecast. These are terms in the regression. They do not measure physiological causes.')}</p>`;
  }
  S.MealPairView = Object.freeze({ markup, glance, chart, row, parts, value, name, grid });
})(globalThis.HWMStudio);
