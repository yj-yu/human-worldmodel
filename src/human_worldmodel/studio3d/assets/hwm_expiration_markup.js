/* Layout for both the standalone and Pages viewer. */
(function (S) {
  'use strict';
  const D = S.ExpirationData,
    M = S.ExpirationModel,
    V = S.WorldView;
  function labels(t) {
    return {
      layers: {
        stream: t('공기 흐름', 'Airflow'),
        tree: t('기관지', 'Airways'),
        vessels: t('혈관', 'Vessels'),
        surface: t('폐 표면', 'Surface'),
        lobes: t('폐엽', 'Lobes'),
        separate: t('분리', 'Separate'),
      },
      lobes: [
        t('오른쪽 상엽', 'Right upper'),
        t('오른쪽 중엽', 'Right middle'),
        t('오른쪽 하엽', 'Right lower'),
        t('왼쪽 상엽', 'Left upper'),
        t('왼쪽 하엽', 'Left lower'),
      ],
      methods: {
        joint: t('두 시도 함께 학습', 'Joint change model'),
        two: t('부피와 마지막 구간의 변화', 'Two changes'),
        profile: t('10개 구간의 변화', 'Ten changes'),
        volume: t('부피 변화만', 'Volume change'),
        last: t('마지막 0.1초의 변화', 'Last 100 ms change'),
        prior: t('직전 곡선 여섯 점', 'Six previous values'),
        memory: t('직전 오차 반영', 'Residual update'),
        replay: t('직전 곡선 재사용', 'Replay previous'),
        blend: t('직전과 현재 혼합', 'Tuned blend'),
        summary: t('이번 요약값 네 개', 'Four current summaries'),
        history: t('이번 1초 기록만', 'Current history only'),
      },
      source: {
        group: t('집단 평균', 'Group mean'),
        mixed: t('평균 곡선 조정', 'Adjusted mean'),
        forecast: t('앞선 예측', 'Prior simulation'),
      },
      errors: {
        target: t('왼쪽 폐는 상엽이나 하엽을 선택하세요.', 'Choose the upper or lower lobe on the left.'),
        distance: t('입구부터의 경로 길이를 0 mm 이상으로 입력하세요.', 'Use a nonnegative route length in mm.'),
        volume: t('첫 1초의 부피는 0.5~6.3 L로 입력하세요.', 'Use 0.5–6.3 L for the first second.'),
        units: t('부피에 L 또는 mL를 붙이세요.', 'Specify a volume in L or mL.'),
        labels: t('두 수치 앞에 직전, 이번을 붙이세요.', 'Label volumes previous and current.'),
        bin: t(
          '각 칸은 0~2,200 mL로 입력하고 합계를 확인하세요.',
          'Use 0–2,200 mL per bin and check the total.',
        ),
        limits: t(
          '이 예시는 학습 자료의 일반적인 범위를 벗어납니다.',
          'This example is outside the common training range.',
        ),
      },
      tabs: {
        edit: t('입력', 'Inputs'),
        route: t('기도', 'Paths'),
        train: t('학습', 'Training'),
        study: t('검증', 'Study'),
      },
      play: t('재생', 'Play'),
      pause: t('정지', 'Pause'),
      early: t('입력', 'Input'),
      late: t('예측', 'Forecast'),
      before: t('직전', 'Previous'),
      title: t('두 번째 날숨은 어떻게 달라질까?', 'What changes in the next expiration?'),
      marker: t('기관지 한 곳을 눌러 경로 보기', 'Select a branch to trace its path'),
      range: t('스크롤로 확대 · 끌어서 회전', 'Scroll to zoom · Drag to rotate'),
      note: t(
        '합성 예시와 모형 예측 · 개인 폐기능 측정에 사용할 수 없습니다.',
        'Synthetic examples and population forecasts. Unsuitable for individual lung testing.',
      ),
    };
  }
  function markup({ t }, daily = false) {
    const ui = daily ? S.TidalUI.labels(t, labels(t)) : labels(t),
      { icon } = V;
    const b = (key, text, attr = '') => `<button type="button" data-xp="${key}" ${attr}>${text}</button>`;
    const tool = (key, symbol, title) => b(key, icon(symbol, 17), `aria-label="${title}" title="${title}"`);
    const inside = S.AirwayMarkup.markup(t, b, icon);
    const opts = (items, sel) =>
      Object.entries(items)
        .map(
          ([v, name]) =>
            `<option value="${v}"${String(v) === String(sel) ? ' selected' : ''}>${name}</option>`,
        )
        .join('');
    const group = (prefix, items) =>
      Object.entries(items)
        .map(([v, name]) => b(prefix + v, name, 'aria-pressed="false"'))
        .join('');
    const input = (id, label) =>
      `<label>${label}<span><input id="xp-${id}" inputmode="decimal" type="number" min=".5" max="6.3" step="0.001"> L</span></label>`;
    const metric = (id, name) => `<div><span>${name}</span><b id="xp-${id}"></b><small> L</small></div>`;
    const profiles = D.profiles.map((p) => M.sum(p.priorX).toFixed(2) + ' L · ' + p.n + t('명', ' people'));
    const methods = M.methods.map((k) => [k, ui.methods[k]]);
    const counts = S.AirwayDistalData.sizes.reduce((a, b) => a + b, 0).toLocaleString('en-US');
    const bins = Array.from({ length: 10 }, (_, i) => {
      const name = (i / 10).toFixed(1) + '–' + ((i + 1) / 10).toFixed(1) + ' s';
      return `<label class="xp-bar" title="${name}">
 <i></i><input aria-label="${name} · mL" data-bin="${i}" type="range" min="0" max="1600" step="1">
 <output id="xp-bar${i}"></output></label>`;
    }).join('');
    const nums = Array.from(
      { length: 10 },
      (_, i) =>
        `<label>${((i + 1) / 10).toFixed(1)} s<input type="number" min="0" max="2200" step="1" inputmode="numeric" data-ml="${i}" aria-label="${((i + 1) / 10).toFixed(1)} s · mL"></label>`,
    ).join('');
    const day = daily ? S.TidalUI.markup(t, b) : null;
    const read = day?.read ?? `<div class="xp-attempt"><b id="xp-step"></b><span id="xp-source"></span></div>
    <div class="xp-figures">
     ${metric('early', t('첫 1초 입력', 'First 1 s'))}<span>+</span>${metric('late', t('다음 5초 예측', 'Next 5 s'))}<span>=</span>${metric('total', t('6초 합계', 'Total at 6 s'))}
    </div>
    <div class="xp-plot-head">
      <div class="xp-buttons">${b('volume', t('누적량', 'Volume'))}${b('flow', t('유량', 'Flow'))}</div>
      <span class="xp-key"><i></i>${ui.before}<i></i>${ui.early}<i></i>${ui.late}</span>
    </div>
    <canvas id="xp-chart" role="img"></canvas>
    <div class="xp-method">
      <label for="xp-method">${t('예측', 'Model')}</label><select id="xp-method">${opts(Object.fromEntries(methods), 'joint')}</select>
      <span id="xp-change"></span>
    </div>
    <p id="xp-warning" hidden>${ui.errors.limits}</p>`;
    const setup = day?.setup ?? `<div data-pane="edit">
     <form id="xp-text"><input id="xp-prompt" spellcheck="false" type="text" autocomplete="off" maxlength="150" placeholder="${t('직전 3.1 L, 이번 3.45 L', 'Previous 3.1 L, now 3.45 L')}" aria-label="${t('문장으로 수치 변경', 'Describe input changes')}"><button type="submit">${t('적용', 'Apply')}</button></form>
     <div class="xp-inputs">${input('previous', t('직전 1초', 'Previous 1 s'))}${input('current', t('이번 1초', 'Current 1 s'))}${tool('reset', 'reset', t('예시 복원', 'Restore example'))}</div>
     <p class="xp-copy">${t('막대를 움직여 0.1초씩 조절하세요. 가로선은 직전 값입니다.', 'Drag each 100 ms bin. The ticks show the previous effort.')}</p>
     <div class="xp-bars">${bins}</div>
     <div class="xp-ends"><span>0.0 s</span><span>mL / 0.1 s</span><span>1.0 s</span></div>
     <div class="xp-row xp-tilt"><span>${t('초반 강조', 'Earlier')}</span><input id="xp-shape" type="range" min="-100" max="100" value="0" aria-label="${t('첫 1초 총량을 유지하며 유량 분포 조절', 'Shift flow in time at the same total volume')}"><span>${t('후반 강조', 'Later')}</span></div>
     <div class="xp-row">${b('numbers', t('수치로 입력', 'Enter values'), 'aria-controls="xp-numbers" aria-expanded="false"')}${b('next', icon('arrow', 15) + t('다음 시도', 'Next effort'), 'class="xp-primary"')}</div>
     <div id="xp-numbers" hidden>${nums}</div>
     <label class="xp-profile">${t('평균 예시', 'Profiles')}<select id="xp-profile">${opts(profiles, 3)}</select></label>
     <p>${t('학습 집단의 평균을 바꿔 봅니다. 다음 시도를 누르면 현재 예측이 직전 곡선으로 쓰입니다.', 'Edit a training-group mean. Next effort uses this simulation as its previous curve.')}</p>
   </div>`;
    const details = day?.details ?? `<p>${t('원본에서 찾은 91개 경로와 별도로, 가는 선 ' + counts + '개는 폐엽 안에 생성한 모형입니다. 점의 이동은 1/50로 늦췄습니다.', counts + ' colored fine segments extend 91 paths from the atlas. This added network is synthetic. Tracer progression is slowed 50-fold.')}</p>
    <p>${t('두 곡선 중 큰 6초 총량에 맞춰 표면 운동을 정규화합니다. 절대 폐 용적을 나타내지 않습니다.', 'Motion is relative to the larger of the two six-second totals. Absolute lung volume is unknown.')}</p>`;
    const basis = day?.basis ?? `<div data-pane="train" hidden>
    <h3 id="xp-train-name"></h3>
    <p id="xp-explanation"></p>
    <div class="xp-mini" id="xp-coefficients"></div>
    <label class="xp-row" id="xp-reg"><span>${t('정규화 강도', 'Penalty')} λ</span><select id="xp-lambda">${opts(Object.fromEntries(D.penalties.map((v) => [String(v), String(v)])))}</select></label>
    <label id="xp-mix-label" class="xp-row"><span>${t('직전 반영', 'Weight')}</span><input id="xp-mix" type="range" min="0" max="100" step="1"><b id="xp-mix-amount"></b></label>
    <div class="xp-row">${b('defaults', t('기준 복원', 'Restore fit'))}
    ${b('fit', t('로컬 재학습', 'Refit locally'), 'class="xp-primary"')}</div>
    <p role="status" id="xp-trained"></p>
    <h4>${t('인터넷 없이 실행', 'Offline use')}</h4>
    <div class="xp-row">${b('json', t('모델과 입력 JSON', 'Model + input JSON'))}${b('python', t('실행 파일 .py', 'Python file'))}</div>
    <code>python expiration_predict.py hwm-expiration-model.json</code>
    <p>${t('2007~08년 집계 행렬에서 계수를 다시 계산합니다. 입력은 기기에 남습니다. 반복 예측은 오차가 쌓일 수 있습니다.', 'Refit from 2007–08 aggregate matrices. Inputs stay on the device. Errors may accumulate across simulated trials.')}</p>
   </div>
   ${S.ExpirationReview.markup(t, ui, b)}`;
    return `<div id="w-expiration" data-tidal-view="${daily}">
 <div class="xp-head">
   <div class="xp-buttons" aria-label="${t('3D 레이어', '3D layers')}">${group('layer-', ui.layers)}</div>
   <div class="xp-downloads">${b('png', icon('film', 15) + ' PNG')}${b('csv', icon('data', 15) + ' CSV')}${daily ? b('td-jump', icon('lungs', 15) + t('들숨 끝', 'End inhale')) : b('model', icon('folder', 15) + t('모델 저장', 'Save model'))}</div>
 </div>
 <div class="xp-body">
  <section class="xp-main" aria-label="${daily ? t('일상 호흡과 공기 이동','Tidal breath and air movement') : t('날숨과 공기 흐름', 'Exhalation and airflow')}">
   <div class="xp-screen" id="xp-screen" tabindex="0" role="group" aria-label="${t('화살표로 회전, 더하기와 빼기로 확대 축소', 'Arrow keys to orbit, plus and minus to zoom')}">
    <div id="xp-mesh"></div>${inside.view}<canvas id="xp-overlay" aria-hidden="true"></canvas>
    ${inside.screen}<div class="xp-live" aria-hidden="true"><span id="xp-phase"></span>
       <div><b id="xp-flow"></b> L/s</div><div><strong id="xp-volume"></strong> L</div>
    </div>
    <div class="xp-orbit">${tool('in', 'add', t('확대', 'Zoom in'))}${tool('out', 'remove', t('축소', 'Zoom out'))}${tool('turn', 'rotate', t('90° 회전', 'Rotate 90°'))}${tool('camera', 'reset', t('정면으로', 'Front view'))}</div>
    <div class="xp-origin" id="xp-origin"></div>
    <div id="xp-inspector" hidden><div><b id="xp-route-label"></b><span id="xp-path"></span></div>${tool('focus', 'focus', t('경로 확대', 'Zoom to path'))}${tool('clear', 'close', t('선택 해제', 'Clear selection'))}</div>
    <span class="xp-tips" id="xp-tip"></span>
   </div>
   ${inside.travel}
   <div class="xp-tools">
    <select id="xp-lobe" aria-label="${t('폐엽 선택', 'Select lobe')}"><option value="-1">${t('전체 폐', 'Both lungs')}</option>${opts(ui.lobes)}</select>
    <label id="xp-opacity-label">${t('표면', 'Shell')}<input id="xp-opacity" type="range" min="0" max="100" value="32"></label>
    ${b('fine', t('추정 가지', 'Fine model'), 'aria-pressed="true"')}
    ${inside.tools}
    ${b('clean', t('크게 보기', 'Enlarge'), 'aria-pressed="false"')}
   </div>
   <div class="xp-play">
    ${tool('rewind', 'back', t('처음', 'Restart'))}
    ${tool('play', 'play', ui.play)}
    <div class="xp-scrub"><input id="xp-time" type="range" value="170" min="0" max="${daily ? 1000 : 6000}" step="1" aria-label="${daily ? t('호흡 주기','Breath phase') : t('날숨 시점', 'Expiration time')}"><span></span></div>
    <b id="xp-time-label">0.17 s</b>
    <select id="xp-speed" aria-label="${t('재생 속도', 'Play speed')}">${opts({ 0.1: '0.1×', 0.25: '0.25×', 0.5: '0.5×', 1: '1×' }, '0.25')}</select>
   </div>
  </section>
  <section class="xp-side" aria-label="${daily ? t('일상 시점과 공기 표식','Time of day and passive tag') : t('기록과 예측', 'Inputs and forecast')}">
   <div class="xp-read">
   ${read}
   </div>
   <div class="xp-tabs">${group('tab-', ui.tabs)}</div>
   <div class="xp-controls" id="xp-controls">
   ${setup}
   <div data-pane="route" hidden>
    <h3 id="xp-node-title">${ui.marker}</h3>
    <div class="xp-mini" id="xp-node" hidden></div>
    ${day?.path || ''}
    ${inside.details}
    <div class="xp-row xp-outer">${b('route', t('한 경로 따라가기', 'Trace a path'))}${b('other', t('다른 경로', 'Another branch'))}</div>
    <h4>${t('폐엽별 모의 유량', 'Simulated lobar flow')}</h4>
    <div id="xp-shares">${ui.lobes.map((label, i) => b('lobe-' + i, `<i style="background:${S.ExpirationTracers.ink[i]}"></i><span>${label}</span><b id="xp-share-${i}"></b>`)).join('')}</div>
    <p>${t('폐엽별 부피 변화 비율로 나눈 예시입니다. 실제 부위별 유량은 주어진 자료로 알 수 없습니다.', 'Shares follow the template’s geometric expansion. No regional flow measurement is available.')}</p>
   ${details}
   </div>
   ${basis}
   </div>
   <div id="xp-notice" role="status" hidden></div>
  </section>
 </div>
 <div class="xp-foot"><span id="xp-caution">${ui.note}</span><span>${daily ? '' : 'NHANES · '}BodyParts3D 3.0 / DBCLS · CC BY 4.0</span></div>
</div>`;
  }
  S.ExpirationUI = Object.freeze({ markup, labels });
})(globalThis.HWMStudio);
