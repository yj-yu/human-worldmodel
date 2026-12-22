/* One linked walker and lung view. All strings in the templates are
 * authored UI labels or numeric aggregates. Prompts are assigned as values. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView,
    M = S.RhythmData.model;
  const title = (t) => t('걸음과 호흡', 'Walking & breathing');
  const intro = (t) =>
    t(
      '네 걸음에 한 번 숨 쉬다가 8초 뒤 여섯 걸음',
      'Breathe every four steps, then after 8 seconds switch to six steps',
    );
  const units = (t) => ({
    b: t('회/분', '/min'),
    q: 'L/min',
    v: 'L',
    h: 'bpm',
    o: 'mL/kg/min',
    cadence: t('걸음/분', 'steps/min'),
  });
  const names = (t) => ({
    b: t('호흡수', 'Breath rate'),
    q: t('분당 환기량', 'Ventilation'),
    v: t('한 호흡당', 'Per breath'),
    h: t('심박수', 'Heart rate'),
    o: t('산소 섭취량', 'O₂ uptake'),
    cadence: t('분당 걸음 수', 'Cadence'),
  });
  const lobes = (t) => [
    t('오른쪽 상엽', 'Right upper'),
    t('오른쪽 중엽', 'Right middle'),
    t('오른쪽 하엽', 'Right lower'),
    t('왼쪽 상엽', 'Left upper'),
    t('왼쪽 하엽', 'Left lower'),
  ];
  const digits = (k) => (k === 'v' ? 2 : 1);
  const b = (k, label, glyph = '', extra = '', cl = '') =>
    `<button type="button" data-rh="${k}" class="${cl}" ${extra}>${glyph ? icon(glyph, 15) : ''}${label ? `<span>${label}</span>` : ''}</button>`;
  const tool = (k, glyph, label) => b(k, '', glyph, `aria-label="${label}" title="${label}"`);
  const select = (id, label, options) =>
    `<label class="rh-choose"><select id="rh-${id}" aria-label="${label}">${Object.entries(options)
      .map(([key, value]) => `<option value="${key}">${value}</option>`)
      .join('')}</select>${icon('down', 13)}</label>`;
  function stage(t) {
    const mesh = t(
      '보행 동작. 끌거나 화살표로 돌리고 눌러 구조를 선택하세요.',
      'Walker. Drag or use arrows to rotate. Tap to select anatomy.',
    );
    const lung = t(
      '호흡 중인 폐. 끌거나 화살표로 돌리고 눌러 폐엽을 선택하세요.',
      'Lung expansion. Drag or use arrows to rotate. Tap a lobe to select it.',
    );
    return `<section id="rh-stage" aria-label="${t('전신 보행과 폐의 팽창', 'Gait with lung expansion')}">
    <div id="rh-scene">
     <div id="rh-figure">
        <canvas id="rh-ground" aria-hidden="true"></canvas>
        <div id="rh-body" class="rh-mesh" role="img" tabindex="0" aria-label="${mesh}"></div>
     </div>
     <div id="rh-thorax">
        <div class="rh-orbits" aria-hidden="true"><i></i></div>
        <div id="rh-lung" class="rh-mesh" role="img" tabindex="0" aria-label="${lung}"></div>
     </div>
     <svg class="rh-bridge" aria-hidden="true"><path fill="none"/><circle r="3"/><circle r="2"/></svg>
     <div class="rh-toolbar">
        <div>${select('layer', t('전신 레이어', 'Body layer'), { state: t('전신', 'Full body'), deep: t('장기', 'Organs'), muscle: t('근육', 'Muscle'), skeleton: t('골격', 'Skeleton'), circulation: t('순환', 'Circulation'), surface: t('표면', 'Skin') })}</div>
        <div>${select('surface', t('폐 레이어', 'Lung layer'), { tissue: t('폐 조직', 'Tissue'), lobe: t('폐엽', 'Lobes'), strain: t('팽창률', 'Expansion'), tree: t('기관지', 'Airways'), blood: t('폐혈관', 'Vessels') })}
        ${b('split', t('분리', 'Separate'), '', 'aria-pressed="false"')}
        ${tool('out', 'remove', t('폐 축소', 'Zoom lungs out'))}${tool('in', 'add', t('폐 확대', 'Zoom lungs in'))}${tool('home', 'reset', t('시점 초기화', 'Reset views'))}</div>
     </div>
     <div id="rh-map" hidden><i></i><span></span></div>
     <div id="rh-picked" hidden></div>
     <div class="rh-ruler"><i></i>50 mm</div>
     <div id="rh-meters">
       <div><small id="rh-step-title">${t('지나온 걸음', 'Steps elapsed')}</small><span><strong id="rh-count"></strong> <small id="rh-step"></small></span></div>
       <div><small id="rh-direction"></small><span><strong id="rh-ml"></strong> mL</span></div>
       <div><small>${t('모의 유량', 'Model flow')}</small><span><strong id="rh-flow"></strong> L/s</span></div>
     </div>
    </div>
    <div id="rh-wave">
     <div class="rh-key"><span>${t('날숨 끝에서 늘어난 양', 'Expansion above end expiration')} · mL</span>${b('hold', t('첫 리듬 유지', 'Keep first rhythm'), '', 'aria-pressed="true"')}</div>
     <div id="rh-rail"><canvas id="rh-plot" role="img" aria-label="${t('시간별 팽창량과 걸음 시점. 아래 슬라이더로 시간을 바꿀 수 있습니다.', 'Expansion over time with steps. Use the slider below to scrub.')}"></canvas><i id="rh-head"></i><i id="rh-marker"></i></div>
     <div id="rh-transport">
      ${tool('restart', 'back', t('맨 처음으로', 'Back to start'))}
      ${tool('play', 'play', t('동작 재생', 'Play motion'))}
      <time id="rh-time">0.00 s</time>
      <input id="rh-position" type="range" value="0" min="0" max="24" step=".01" aria-label="${t('모의 경과 시간, 초', 'Elapsed time in seconds')}">
      <small id="rh-length"></small>
      ${select('rate', t('재생 속도', 'Playback speed'), { normal: '1×', half: '0.5×', quarter: '0.25×', twice: '2×' })}
     </div>
    </div></section>`;
  }
  function control(t) {
    const labels = names(t),
      u = units(t);
    return `<aside id="rh-settings">
     <div class="rh-command">
      <div class="rh-line"><label for="rh-steps">${t('한 호흡당 걸음 수', 'Steps per breath')}</label><output id="rh-n" for="rh-steps"></output></div>
      <input type="range" id="rh-steps" min="3" max="8" step=".1" value="5">
      <div class="rh-notches">${M.steps.map((k) => b('step-' + k, String(k), '', `aria-label="${k} ${t('걸음', 'steps')}"`)).join('')}</div>
      <div class="rh-line"><label for="rh-speed">${t('보행 속도', 'Walking speed')}</label><output for="rh-speed" id="rh-km"></output></div>
      <input type="range" id="rh-speed" min="2.8" max="4.4" value="4" step=".1">
      <div class="rh-line"><small id="rh-free"></small>${b('edit', t('기준값', 'Baseline'), 'sliders')}</div>
     </div>
     <div id="rh-program">
      <div class="rh-line"><h3>${t('리듬 바꾸기', 'Change rhythm')}</h3>${tool('undo', 'undo', t('이전 설정 복원', 'Undo last change'))}</div>
      <div id="rh-tags"></div>
      <div class="rh-line"><label>${t('현재 시점부터', 'Starting now')}<input id="rh-next" aria-label="${t('새 걸음 수', 'New steps per breath')}" type="number" min="3" step=".1" max="8" value="7"></label>${b('change', t('적용', 'Apply'), 'fork', '', 'rh-new')}</div>
      <small id="rh-switch"></small>
     </div>
     <div id="rh-targets">
      <div class="rh-line"><h3>${t('리듬을 유지하면', 'At this rhythm')}</h3><small>120–240 s</small></div>
      <div id="rh-cue"></div>
      <div class="rh-list">${['b', 'q', 'v', 'o', 'h'].map((k) => `<div><span>${labels[k]}</span><b id="rh-m-${k}"></b> <small>${u[k]}</small></div>`).join('')}</div>
      <small id="rh-range"></small>
     </div>
    </aside>`;
  }
  function base(t) {
    const f = (k, group = '') => {
      const [min, max] = S.Rhythm.limits[k];
      return `<label>${names(t)[k]} <small>${units(t)[k]}</small><input type="number" step="any" min="${min}" max="${max}" required id="rh-${group}-${k}"></label>`;
    };
    return `<div class="rh-text">
    <h3>${t('보행 기준값', 'Free walking baseline')}</h3>
    <p id="rh-base-note"></p>
    <form id="rh-inputs">
     <div class="rh-input-grid">${['cadence', ...M.channels].map((k) => f(k, 'base')).join('')}</div>
     <div class="rh-line">${b('restore', t('전신 모의값 복원', 'Use simulated baseline'), 'reset')}<button type="submit" class="rh-primary">${t('기준값 적용', 'Use these values')}</button></div>
    </form>
    <h3>${t('지시를 주기 전과 후', 'Before and after a command')}</h3>
    <div id="rh-estimates"></div>
    <h3>${t('앞서 측정한 값이 있다면', 'With a previous measurement')}</h3>
    <p>${t('같은 조건의 60–120초 평균 또는 별도의 4걸음 실험에서 잰 120–240초 평균을 입력하세요. 비교 계산에만 사용합니다.', 'Enter means over 60–120 s of this same condition, or over 120–240 s of a separate earlier four-step bout. Used only in the comparison below.')}</p>
    <form id="rh-feedback">
     ${select('extra', t('어느 시점의 값인가요?', 'Which time window?'), { update: t('같은 조건의 60–120초', 'Same rhythm at 60–120 s'), transfer: t('앞선 4걸음 실험', 'Earlier four-step trial') })}
     <div class="rh-input-grid">${M.channels.map((k) => f(k, 'early')).join('')}</div>
     <div class="rh-line">${b('clear', t('지우기', 'Clear'), 'remove')}<button type="submit" class="rh-primary">${t('추정값 비교', 'Compare estimates')}</button></div>
     <div id="rh-contrast" role="status"></div>
    </form>
    <p>${t('직접 입력한 값은 이 창에서만 씁니다. 다른 장기의 상태나 일정은 바뀌지 않습니다.', 'Manual inputs stay in this view. They do not change the body schedule or other organ states.')}</p>
    </div>`;
  }
  function markup({ t }) {
    return `<div id="rh-root">
    <nav aria-label="${title(t)}">
     ${b('scene', t('보행과 폐', 'Motion'), 'walk')}
     ${b('baseline', t('기준값과 추정', 'Estimates'), 'sliders')}
     ${b('record', t('신호 동기화', 'Sync'), 'pulse')}
     ${b('evidence', t('공개 자료 검증', 'Evidence'), 'chart')}
    </nav>
    <div id="rh-live">
      <form id="rh-prompt">
       <input id="rh-text" type="text" autocomplete="off" maxlength="480" placeholder="${intro(t)}" aria-label="${t('속도와 호흡 리듬을 문장으로 입력', 'Describe walking speed and breathing rhythm')}">
       <button type="submit" class="rh-primary">${icon('send', 16)} <span>${t('실행', 'Run')}</span></button>
      </form>
      <div id="rh-link" hidden><span id="rh-linked"></span>${b('unlink', t('연결 해제', 'Detach'), 'remove')}</div>
      <div id="rh-error" role="alert" hidden></div>
      <div class="rh-layout">${stage(t)}${control(t)}</div>
      <footer>${icon('info', 14)}<span id="rh-scope"></span></footer>
    </div>
    <div id="rh-baseline" hidden>${base(t)}</div>
    <div id="rh-record" hidden></div>
    <div id="rh-evidence" hidden></div>
   </div>`;
  }
  S.RhythmView = Object.freeze({ markup, title, intro, names, units, lobes, b, digits });
})(globalThis.HWMStudio);
