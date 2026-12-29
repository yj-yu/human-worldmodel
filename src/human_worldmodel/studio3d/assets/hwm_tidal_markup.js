/* The ordinary breath and the forced study share the registered viewer,
 * while the controls, clocks, labels and outputs stay distinct. */
(function (S) {
  'use strict';
  function labels(t, base) {
    return {
      ...base,
      tabs: {
        day: t('하루', 'Day'),
        tag: t('공기 표식', 'Tag air'),
        route: t('기도', 'Paths'),
        basis: t('가정', 'Model'),
      },
      note: t(
        '가상 표식 · 회수량과 산소 섭취량은 별도로 계산합니다. 폐기능 검사에 쓸 수 없습니다.',
        'Virtual tag. Return and O₂ uptake are separate calculations. Simulation only.',
      ),
    };
  }
  function markup(t, b) {
    const action = (name, label, attrs = '') => b('td-' + name, label, attrs);
    const line = (id, label, unit) =>
      `<div><span>${label}</span><b id="xp-td-${id}"></b><small> ${unit}</small></div>`;
    const field = (id, title, unit, min, max, step = 1) => `<label class="td-field"><span>${title}</span>
      <input id="xp-td-${id}" type="range" min="${min}" max="${max}" step="${step}" aria-label="${title}">
      <b><output id="xp-td-${id}-value" for="xp-td-${id}"></output> ${unit}</b></label>`;
    const pair = (id, title) => `<div><span>${title}</span><b id="xp-td-${id}"></b></div>`;
    const read = `<div class="xp-attempt"><b id="xp-td-title"></b><span id="xp-td-length"></span></div>
    <div class="xp-figures">
     ${line('rr', t('호흡수', 'Rate'), '/min')}<span>×</span>${line('vt', t('한 번의 양', 'Tidal volume'), 'L')}<span>=</span>${line('ve', t('분당 환기량', 'Ventilation'), 'L/min')}
    </div>
    <div class="xp-plot-head">
      <div class="xp-buttons">${b('volume', t('부피', 'Volume'))}${b('flow', t('유량', 'Flow'))}${action('trace', t('표식', 'Tag'))}</div>
      <span class="xp-key"><i></i><span id="xp-td-a"></span><i></i><span id="xp-td-b"></span></span>
    </div>
    <canvas id="xp-chart" role="img"></canvas>
    <div class="td-ledger">
     <div class="td-total"><span>${t('표시한 공기', 'Tagged air')} <b id="xp-td-in"></b></span><span id="xp-td-offset"></span></div>
     <div class="td-band" aria-hidden="true"><i id="xp-td-track-central"></i><i id="xp-td-track-distal"></i><i id="xp-td-track-out"></i></div>
     <div class="td-values">${pair('central', t('기도 안', 'Central'))}${pair('distal', t('끝 너머', 'Beyond ends'))}${pair('out', t('다시 나옴', 'Returned'))}</div>
    </div>`;
    const setup = `<div data-pane="day">
     <div class="td-when"><b id="xp-td-now"></b><span id="xp-td-delta"></span></div>
     <canvas id="xp-td-day" role="img" aria-label="${t('하루 동안의 분당 환기량', 'Ventilation across the day')}"></canvas>
     <input id="xp-td-minute" type="range" min="0" step="1" aria-label="${t('비교할 하루 시각', 'Minute of day')}">
     <div class="td-actions">
       ${action('return', t('전신 시점', 'Original'))}${action('peak', t('환기 최대', 'Peak'))}${action('pin', t('기준 고정', 'Set baseline'))}
     </div>
     <div class="td-actions">
       ${action('switch', t('두 시각 맞바꾸기', 'Swap times'))}${action('apply', t('시각 적용', 'Apply time'), 'class="xp-primary"')}
     </div>
     <div class="xp-mini">${pair('prior', t('기준 환기량', 'Baseline ventilation'))}${pair('intake', t('산소 섭취량', 'O₂ uptake'))}${pair('export', t('이산화탄소 배출량', 'CO₂ output'))}</div>
     <p id="xp-td-flag" hidden></p>
     <p>${t('하루의 두 시각을 한 호흡의 같은 단계에서 비교합니다. 시각 적용을 눌러야 전신 시계가 바뀝니다.', 'The curves align two minutes by breath phase. Only Apply time moves the day clock.')}</p>
   </div>
   <div data-pane="tag" hidden>
     <h3>${t('들숨의 어느 부분을 따라갈까요?', 'Which part of the intake should we follow?')}</h3>
     <div class="td-actions">${action('share', t('들이쉰 양의 %', 'Share of intake'))}${action('fixed', t('같은 양 · mL', 'Fixed mL'))}</div>
     <div id="xp-td-relative" class="td-mode">
     <div class="td-actions">${action('all', t('전체', 'All'))}${action('first', t('첫 20%', 'First 20%'))}${action('last', t('끝 20%', 'Last 20%'))}</div>
     ${field('start', t('표식 시작', 'Start'), '%', 0, 99)}
     ${field('end', t('표식 끝', 'End'), '%', 1, 100)}
     </div>
     <div id="xp-td-absolute" class="td-mode" hidden>
       <div class="td-actions">${action('head', t('들숨 앞부분', 'First'))}${action('tail', t('들숨 뒷부분', 'Last'))}</div>
       <label class="td-bolus"><span>${t('두 시각에 표시할 양', 'Volume at both times')}</span>
       <input id="xp-td-amount" type="number" inputmode="numeric" min="1" max="5000" step="1" value="100" required aria-describedby="xp-td-invalid"> mL</label>
       <p id="xp-td-invalid" role="alert" hidden>${t('1~5000 사이의 정수를 입력하세요. 이전 값이 유지됩니다.', 'Enter 1 to 5000 whole mL. Keeping the last valid value.')}</p>
       <p id="xp-td-limit" role="status" hidden></p>
     </div>
     <p>${t('금색 점은 표시한 공기, 청록색 점은 나머지입니다. 아래 수치는 점의 개수와 무관합니다.', 'Gold dots sample the tagged air. Cyan dots sample the rest. Amounts are computed independently of dot count.')}</p>
     <div class="td-actions">${action('turn', t('들숨 끝', 'End inhale'))}${action('end', t('날숨 끝', 'End exhale'))}${action('replay', t('다시 재생', 'Replay'))}</div>
     <div class="xp-mini">${pair('dose', t('표식량 · 현재', 'Tag · current'))}${pair('prior-dose', t('표식량 · 기준', 'Tag · baseline'))}${pair('recovered', t('이번 날숨 회수율', 'Return by end'))}${pair('previous', t('기준 시점 회수율', 'Baseline return'))}${pair('balance', t('수지 오차', 'Balance error'))}</div>
     <p>${t('방금 표시한 공기 중 입구를 통해 다시 나온 비율입니다. 산소가 혈액으로 들어간 비율과는 다릅니다.', 'Return is the fraction of the tag that leaves at the inlet in one cycle. O₂ uptake uses a separate calculation.')}</p>
   </div>`;
    const basis = `<div data-pane="basis" hidden>
     <h3>${t('기도와 끝 너머의 저장 공간', 'Airway and distal storage')}</h3>
     ${field('capacity', t('기도 용적 배율', 'Airway size'), '%', 50, 150, 5)}
     ${field('pool', t('끝 너머 초기량', 'Distal pool'), 'mL', 0, 5000, 100)}
     <div class="xp-mini">${pair('space', t('기도 저장량', 'Airway capacity'))}${pair('peakdistal', t('들숨 끝에 도달한 표식', 'Tag beyond ends at peak'))}</div>
     <div class="td-actions">${action('defaults', t('가정 초기화', 'Reset assumptions'))}${action('end', t('결과 보기', 'End of cycle'))}</div>
     <p>${t('입구는 기관에서 시작합니다. 폐엽별 분배는 참조 형상을 따르며 같은 폐엽의 경로끼리는 균등합니다. 기도 안에서는 섞이지 않고 91개 끝을 지난 공기는 각 저장 공간에서 고르게 섞인다고 가정합니다.', 'The inlet is in the trachea. Flows follow template lobe shares, divided equally among each lobe’s paths. Air moves as plugs and mixes uniformly in each of 91 distal stores.')}</p>
     <p>${t('배율은 공기 이동의 지연만 바꿉니다. 수치는 임의 가정이고 실제 사강이나 폐 용량을 측정하지 않습니다. 이 표식은 첫 호흡만 추적합니다.', 'Capacity changes transit delay only. Storage values are illustrative. They do not measure dead space or lung capacity. Each experiment follows one breath.')}</p>
     <p>${t('한 호흡 중 들숨을 41%로 두고 부피를 반코사인으로 보간합니다. 유량은 들숨이 양수입니다. 기도 표면은 3 L까지 변형합니다.', 'A half-cosine sets volume over a 41% inspiratory share. Flow is positive inward. Display excursion is capped at 3 L.')}</p>
     <p>${t('별도 기체 교환 모델은 산소 섭취량에 0.85를 곱해 이산화탄소 배출량을 구합니다. 화면 수치는 임상 검사가 아닙니다.', 'A separate gas budget estimates CO₂ output at 0.85 times O₂ uptake. Simulations only.')}</p>
     <p>${t('참고', 'Context')} · Verbanck &amp; Paiva 2011 · Robinson et al. 2013</p>
   </div>`;
    const path = `<div class="xp-mini" id="xp-td-probe" hidden>${pair('local', t('이곳 유량', 'Local flow'))}${pair('fraction', t('표식 비율', 'Tag fraction'))}</div>`;
    const details = `<p>${t('91개 경로를 따라 계산합니다. 유량은 들숨이 양수입니다. 가지 색은 각 구간 중간의 표식 비율을 네 단계로 나타냅니다.', 'The model uses 91 paths with positive flow inward. Gold brightness groups the tag fraction at each segment midpoint into four levels.')}</p>`;
    return { read, setup, basis, path, details };
  }
  S.TidalUI = Object.freeze({ markup, labels });
})(globalThis.HWMStudio);
