/* Korean / English 15 min CGM experiment. All interpolated values in
 * this module come from the locked aggregate data or the language table. */
(function (S) {
  'use strict';
  const D = S.SensorTrendData;
  const V = S.WorldView,
    { icon } = V;
  const num = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d).replace('-', '−') : '—');
  const pct = (v) => num(v * 100) + '%';
  const sign = (v, d = 1) => (v > 0 ? '+' : '') + num(v, d);
  function words(t) {
    return {
      now: t('현재', 'Now'),
      adaptive: t('개인별 선형', 'Local linear'),
      neural: t('신경망', 'Neural'),
      conditional: t('신경망 · 가변 폭', 'Neural · variable'),
      hold: t('마지막 값 유지', 'Hold latest'),
      trend: t('직전 변화의 절반', 'Half trend'),
      linear: t('선형 오차 보정', 'Linear correction'),
      previous: t('기존 브르노', 'Prior Brno'),
      perturbed: t('일부 입력 고정', 'Fixed inputs'),
      hupa: t('마드리드', 'Madrid'),
      stanford: t('스탠퍼드', 'Stanford'),
      quiet: '≤5',
      middle: '>5 & <15',
      rapid: '≥15',
      width: t('전체 폭', 'Full width'),
      coverage: t('포함률', 'Coverage'),
      metric: t('방법', 'Method'),
      unit: 'mg/dL',
    };
  }
  const button = (id, name, cls = '') =>
    `<button type="button" id="qt-${id}" class="${cls}">${name}</button>`;
  const group = (key, items, name) =>
    `<div class="tg-tabs qt-${key}" role="group" aria-label="${name}">${Object.entries(items)
      .map(
        ([id, label], i) =>
          `<button type="button" data-qt-${key}="${id}" aria-pressed="${!i}">${label}</button>`,
      )
      .join('')}</div>`;
  function table(header, rows, active = -1) {
    return `<table class="qt-table"><thead><tr>${header.map((v) => `<th scope="col">${v}</th>`).join('')}</tr></thead><tbody>${rows
      .map(
        (row, i) =>
          `<tr class="${active === i ? 'qt-chosen' : ''}"><th scope="row">${row[0]}</th>${row
            .slice(1)
            .map((v) => `<td>${v}</td>`)
            .join('')}</tr>`,
      )
      .join('')}</tbody></table>`;
  }
  function evidence(t, c) {
    const top = (key) => {
      const site = D.sites[key],
        d = site.point.adaptive;
      return `<section class="qt-site"><div><b>${c[key]}</b><small>${site.all.n + t('명', ' people')} · ${site.all.count.toLocaleString('en-US') + t('회', ' pairs')}</small></div><strong>${num(site.all.error.adaptive, 2)} → ${num(site.all.error.neural, 2)}</strong><span>Δ ${sign(d.delta, 3)}<br> [${sign(d.interval[0], 3)}, ${sign(d.interval[1], 3)}]</span></section>`;
    };
    return `<section id="qt-results" class="qt-panel" hidden>
      <div class="qt-title"><strong>${t('지역이 달라져도 나아질까?', 'Does it improve at both sites?')}</strong>${V.research(t, 'sensor-trend')}</div>
      <p>${t(
        '브르노와 상하이에서 124명으로 학습하고 다른 32명으로 오차 범위를 보정했습니다. 아래 두 집단은 모델 학습과 범위 보정에서 제외했습니다.',
        'Training used 124 people in Brno and Shanghai. A different 32 served for interval calibration. Both sites below were held out of fitting and calibration.',
      )}</p>
      <div class="qt-kicker">${t('평균 절대오차 · 개인별 선형 → 신경망', 'Mean absolute error · local linear → neural')} · mg/dL</div>
      <div class="qt-sites">${top('hupa')}${top('stanford')}</div>
      <p>${t(
        '각 사람의 평균 오차에 같은 가중치를 부여했습니다. 괄호는 사람 단위로 1만 번 다시 뽑아 계산한 차이의 95% 구간입니다. 스탠퍼드에서는 개선을 확인하지 못했습니다.',
        'Each person counts equally. Brackets give the 95% interval for the difference from 10,000 participant resamples. An improvement was uncertain at Stanford.',
      )}</p>
      ${table(
        [c.metric, c.hupa, c.stanford],
        ['hold', 'trend', 'previous', 'adaptive', 'linear', 'perturbed', 'neural'].map((k) => [
          c[k],
          ...['hupa', 'stanford'].map((s) => num(D.sites[s].all.error[k], 2)),
        ]),
      )}
      <strong>${t('범위에 들어온 센서값의 비율', 'Which observations fell inside the interval?')}</strong>
      <p>${t(
        '두 범위는 같은 예측값을 중심으로 합니다. 전날 기록의 변동에 비례하는 폭과 최근 변화도 반영한 가변 폭을 비교했습니다.',
        'Both intervals use the same neural estimate. One scales with earlier variability. The other also uses recent changes.',
      )}</p>
      ${group('group', { recent: t('직전 15분 기준', 'By last 15 min'), future: t('이후 15분 기준', 'By next 15 min') }, t('구분 시점', 'Grouping clock'))}
      <div id="qt-strata"></div><p id="qt-warning" class="qt-callout"></p>
      <p>${t(
        '범위 점수는 두 지역에서 모두 개선됐지만, 마드리드의 가변 폭 포함률은 86.1%로 사전 기준 88%를 충족하지 못했습니다. 특정 개인이나 전체 시간에 대한 보장은 없습니다.',
        'Interval scores improved in both studies. Madrid’s variable coverage of 86.1% missed the prespecified 88% floor. Neither interval guarantees coverage for an individual or a whole series.',
      )}</p>
      <div class="qt-row">${button('weights', icon('data', 15) + t('학습 모델 저장', 'Save model JSON'))}<span>${t('점 예측·범위 신경망, 선형 비교 모델', 'Point, width and linear fits')}</span></div>
      <details><summary>${t('모델 출처와 버전', 'Model provenance')}</summary><p>${t(
        '입력 12개, 은닉층 24개·12개 유닛, 두 번의 학습 결과를 평균합니다. 저장하는 파일에는 사용자가 입력한 값이 없습니다.',
        'Twelve inputs, two hidden layers of 24 and 12 units and two fits per ensemble. The download excludes user entries.',
      )}</p>
      <p>Šaclová et al. · Zhu · Hidalgo et al. · Hall et al. · CC BY 4.0</p><code>${D.revision.slice(0, 8)} · SHA-256 ${D.digest}</code></details>
    </section>`;
  }
  function strata(t, c, when, active) {
    const rows = ['all', 'quiet', 'middle', 'rapid'].map((k) => {
      const cells = Object.values({ hupa: D.sites.hupa, stanford: D.sites.stanford }).map((site) => {
        const val = k === 'all' ? site.all : site[when][k];
        return pct(val.intervals.neural.coverage) + ' → ' + pct(val.intervals.conditional.coverage);
      });
      return [k === 'all' ? t('전체', 'All') : c[k], ...cells];
    });
    return (
      `<div class="qt-kicker">${t('절대 변화량 · 전날 폭 → 가변 폭', 'Absolute change · earlier day → variable')}</div>` +
      table(
        ['mg/dL', c.hupa, c.stanford],
        rows,
        when === 'recent' ? ['all', 'quiet', 'middle', 'rapid'].indexOf(active) : -1,
      )
    );
  }
  function readout(t, c) {
    const reading = (k, label) =>
      `<div class="qt-${k}"><span>${label}</span><strong id="qt-${k}"></strong><small id="qt-${k}-sub"></small></div>`;
    return `<section id="qt-forecast" class="qt-panel">
      <div class="qt-title"><strong id="qt-now-title"></strong><span id="qt-origin"></span></div>
      <div class="qt-numbers">
       ${reading('now', c.now)}
       ${reading('adaptive', '● ' + c.adaptive)}
       ${reading('neural', '◆ ' + c.neural)}
      </div>
      <div class="qt-chart"><svg id="qt-plot" aria-hidden="true"></svg></div>
      <div class="qt-slider">
       <button type="button" id="qt-prev" aria-label="${t('이전 예측', 'Previous forecast')}">−15</button>
       <input type="range" min="0" max="1" step="1" id="qt-clock" aria-label="${t('예측 시점', 'Forecast time')}">
       <button type="button" id="qt-next" aria-label="${t('다음 예측', 'Next forecast')}">+15</button>
      </div>
      <div id="qt-question">
        ${button('reveal', t('다음 값 확인', 'Reveal next reading'), 'tg-primary')}
        <div id="qt-answer" role="status"></div>
      </div>
      <div class="qt-row qt-bands"><b>${t('신경망 범위', 'Neural interval')}</b>${group('range', { none: t('끄기', 'Off'), neural: t('전날 폭', 'Earlier day'), conditional: t('가변 폭', 'Variable') }, t('오차 범위', 'Error interval'))}</div>
      <p id="qt-range-note"></p>
      <div class="qt-callout">${t(
        '신경망은 두 지역 중 한 곳에서만 개인별 선형 예측을 개선했습니다. 결과는 연구용입니다.',
        'The network improved on the local linear forecast at one of two sites. Research use only.',
      )}</div>
      <details id="qt-inputs"><summary>${t('최근 6개 값 바꾸기', 'Edit the last six readings')}</summary>
       <p>${t('15분 간격 · mg/dL. 임의로 바꾼 입력으로는 다음 값과의 오차를 채점하지 않습니다.', '15 min apart · mg/dL. Edits are hypothetical and disable scoring against the next reading.')}</p>
       <div id="qt-edit">${Array.from({ length: 6 }, (_, i) => `<label>${i === 5 ? c.now : '−' + (5 - i) * 15}<input type="number" id="qt-g${i}" min="20" max="600" step="any" inputmode="decimal" autocomplete="off"></label>`).join('')}</div>
       <div class="qt-row">${button('apply', t('다시 계산', 'Recalculate'), 'tg-primary')}${button('undo', t('원래 값', 'Restore'))}</div>
      </details>
      <details><summary>${t('예측과 보정 과정', 'Forecast breakdown')}</summary><div id="qt-detail"></div></details>
      <details><summary>${t('시계열 전체 오차', 'Replay the whole series')}</summary>
        <p>${t(
          '다음 값을 포함해 사용 가능한 모든 시점을 차례로 채점합니다. 각 예측은 그때까지의 측정값만 봅니다.',
          'Score all available pairs, including later observations. Each forecast sees readings only up to its own issue time.',
        )}</p>
        ${button('audit', t('전체 비교 열기', 'Score full series'))}<div id="qt-audit-results"></div>
      </details>
    </section>`;
  }
  function inputs(t) {
    return `<section id="qt-setup" class="qt-panel" hidden>
      <div class="qt-title"><strong>${t('가상 센서', 'Virtual sensor')}</strong>${button('day', t('현재 전신에서', 'Use Studio day'))}</div>
      <label for="qt-prompt">${t('식사·운동·일상 문장', 'Describe a day')}</label>
      <textarea id="qt-prompt" autocomplete="off" maxlength="480" rows="3" spellcheck="false"></textarea>
      <div class="qt-row">${button('simulate', t('시뮬레이션', 'Simulate'), 'tg-primary')}${button('example', t('식후 자전거 예시', 'Try a meal and ride'))}</div>
      <p id="qt-context"></p>
      <div class="qt-tune"><label>${t('조직액 시정수 (분)', 'Fluid time constant (min)')}<input id="qt-tau" type="number" min="7.1" max="20.5" value="9.7" step=".1"></label>
      <label>${t('전날 탄수화물 (g)', 'Earlier carbohydrate (g)')}<input id="qt-carbs" type="number" min="0" max="360" value="195" step="1"></label></div>
      ${button('recalc', t('가상 센서 다시 계산', 'Recompute virtual series'))}
      <p>${t(
        '모의 혈당에서 조직액 농도를 계산해 15분마다 읽습니다. 센서 잡음은 생략합니다. 이전 24시간은 같은 체형을 따로 모의해 채웁니다. 전날 시작 후 0·5·12시간에 총 탄수화물을 28·39·33%로 나눕니다. 첫 4칸은 비워 두며 전날의 신체 상태는 오늘로 넘기지 않습니다.',
        'Samples modelled tissue fluid every 15 min without device noise. A separate 24 h run of the same profile supplies history. Earlier carbohydrate is split 28%, 39%, 33% at hours 0, 5 and 12. The first four bins stay empty. The body starts fresh today.',
      )}</p>
      <hr><div class="qt-title"><strong>${t('내 기기에서 CSV 읽기', 'Read a local CSV')}</strong>${button('template', t('예시 CSV', 'Example CSV'))}</div>
      <p>${t(
        '열은 minute,glucose 두 개만 사용합니다. 0분부터 정확히 15분 간격으로 101~1,441행을 넣으세요. 센서값은 20~600 mg/dL, 소수점 이하 최대 네 자리입니다. 빠진 값은 빈칸으로 남깁니다. 이름·날짜·식별자는 제외하세요.',
        'Two columns only, minute,glucose. Start at minute 0, every 15 minutes, 101 to 1,441 rows. Use 20–600 mg/dL with up to four decimals. Keep gaps as empty cells. Exclude names, dates and identifiers.',
      )}</p>
      <p>${t(
        '직전 6칸은 모두 필요합니다. 그 이전 95칸에는 76개 이상과 연속된 네 값으로 된 구간 32개 이상이 필요합니다. 계산은 이 창에서만 하며 원본이나 결과를 전송·저장하지 않습니다.',
        'Require all six recent readings. Of the earlier 95, at least 76 must be present with 32 complete four-point windows. Data and results stay in this dialog, without uploads or persistent storage.',
      )}</p>
      <div class="qt-row">${button('choose', t('파일 선택', 'Choose CSV'), 'tg-primary')}${button('clear', t('기록 지우기', 'Clear series'))}
        <input id="qt-file" type="file" accept=".csv,text/csv" hidden></div>
      <p>${t(
        '연구용 재생 기능입니다. 진단, 치료, 투약, 저혈당 판단에 사용하지 마세요.',
        'Research replay only. Unsuitable for diagnosis, treatment, dosing or hypoglycaemia decisions.',
      )}</p>
    </section>`;
  }
  function markup(l) {
    const { t } = l,
      c = words(t);
    return `<div id="tg-shell" class="qt-shell">
       ${S.SensorTrendScene.markup(t)}
       <section id="qt-private" class="tg-visual" hidden>
        <strong id="qt-private-title"></strong>
        <p id="qt-private-note"></p>
        <svg id="qt-history" role="img" aria-label="${t('예측에 사용한 최근 25시간', 'Last 25 hours used for prediction')}"></svg>
        <div id="qt-hist-detail"></div>
        ${button('reset-local', t('기록 지우고 전신으로', 'Clear and return to body'))}
       </section>
       <div class="tg-board qt-board">
         <div class="qt-row qt-navigation">
         ${group('tab', { forecast: t('15분 예측', 'Forecast'), setup: t('입력·설정', 'Inputs'), results: t('외부 검증', 'Transfer') }, t('센서 실험', 'Sensor experiment'))}
         <span id="qt-source"></span></div>
         <div role="alert" id="qt-error" hidden></div>
         ${readout(t, c)}${inputs(t)}${evidence(t, c)}
       </div>
      </div>`;
  }
  S.SensorTrendView = Object.freeze({ markup, table, words, num, pct, sign, strata });
})(globalThis.HWMStudio);
