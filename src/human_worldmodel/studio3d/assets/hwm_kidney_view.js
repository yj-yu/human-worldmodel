/* Layout and labels for the renal perfusion workbench. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView;
  const btn = (id, label, content = label, extra = '') =>
    `<button type="button" id="kb-${id}" aria-label="${label}" title="${label}" ${extra}>${content}</button>`;
  const tool = (id, label, key) => btn(id, label, icon(key, 17));
  const range = (id, label, a, b, step = 1) =>
    `<input type="range" id="kb-${id}" min="${a}" max="${b}" step="${step}" aria-label="${label}">`;
  const number = (id, label, a, b, step = 1) =>
    `<input type="number" inputmode="decimal" autocomplete="off" id="kb-${id}" min="${a}" max="${b}" step="${step}" aria-label="${label}">`;
  const bar = (key, entries) =>
    Object.entries(entries)
      .map(([v, label]) => `<button type="button" data-kb-${key}="${v}">${label}</button>`)
      .join('');
  const drop = (id, label, entries) =>
    `<select id="kb-${id}" aria-label="${label}" title="${label}">${Object.entries(entries)
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join('')}</select>`;
  function labels(t) {
    return {
      modes: {
        artery: t('형태', 'Anatomy'),
        flow: t('유량', 'Flow'),
        pressure: t('압력', 'Pressure'),
        change: t('변화', 'Change'),
      },
      layers: { all: t('전체', 'All layers'), arteries: t('혈관만', 'Vessels'), ends: t('말단', 'Outlets') },
      tabs: {
        flow: t('혈류', 'Flow'),
        body: t('전신', 'Body'),
        time: t('도착 시간', 'Transit'),
        supply: t('여과 한계', 'Filtration'),
        people: t('사람 실험', 'Studies'),
      },
      study: {
        stress: t('혈류 MRI', 'MRI flow'),
        velocity: t('도플러', 'Doppler'),
        meal: t('단백질 식사', 'Protein meal'),
      },
      help: t(
        '혈관을 누르면 선택됩니다. 드래그 또는 방향키로 회전, Shift를 누르면 이동, 휠이나 + − 키로 확대와 축소, F로 선택한 혈관에 초점, 0으로 복원',
        'Click a vessel to select. Drag or use arrows to orbit, hold Shift to pan. Wheel or + − to zoom, F to focus, 0 to reset',
      ),
      diameter: t('남은 지름', 'Diameter left'),
      inlet: t('입구 압력', 'Inlet pressure'),
      hct: t('헤마토크릿', 'Hematocrit'),
      source: t('원본 혈관 번호', 'Source vessel ID'),
      section: t('단면', 'Slice'),
      model: t('한쪽 신장 모형', 'One kidney model'),
      path: t('입구부터 경로 표시', 'Trace the path from the inlet'),
      isolated: t('연결된 가지만 남기기', 'Isolate the supply tree'),
      reference: t('기준 보기', 'Reference'),
      edited: t('변경 보기', 'Edited'),
      branch: t('선택 혈관', 'Selected vessel'),
    };
  }
  function stage(t, c) {
    return `<section class="kb-scene">
      <div class="kb-head">
       <nav class="kb-set" id="kb-map" aria-label="${t('색으로 표시할 값', 'Map by')}">${bar('mode', c.modes)}</nav>
       <strong id="kb-map-label" hidden></strong>
       ${drop('layer', t('혈관과 말단 표시', 'Vessels and outlets'), c.layers)}
      </div>
      <div id="kb-stage">
       <div id="kb-viewport" role="group" tabindex="0" aria-label="${c.help}" aria-describedby="kb-hint">
        <div id="kb-art" aria-hidden="true"></div>
        <svg id="kb-guide" fill="none" aria-hidden="true"></svg>
        <span id="kb-tag" hidden></span><span id="kb-hover" hidden></span>
       </div>
       <div id="kb-read" aria-hidden="true"><span id="kb-caption"></span><b id="kb-output"></b><span id="kb-difference"></span></div>
       <div id="kb-tools">
        ${tool('in', t('확대', 'Zoom in'), 'add')}${tool('out', t('축소', 'Zoom out'), 'remove')}
        ${tool('focus', t('선택 혈관 확대', 'Frame selected vessel'), 'focus')}
        ${tool('pan', t('드래그로 이동', 'Drag to pan'), 'hand')}
        ${tool('turn', t('반대쪽', 'Opposite side'), 'rotate')}
        ${tool('pin', t('번호 표시', 'Vessel label'), 'pin')}
        ${tool('reset', t('시점 복원', 'Home view'), 'reset')}
       </div>
       <div class="kb-scale"><span id="kb-ruler"></span><span id="kb-zoom"></span></div>
       <span id="kb-state"></span>
       ${S.KidneySystem.blank(t)}
      </div>
      <div id="kb-legend"></div>
      <div id="kb-player" hidden>
       <div class="kb-bar">
        ${tool('start', t('처음', 'Rewind'), 'back')}${tool('play', t('재생', 'Play'), 'play')}
        ${range('time', t('입구에서 지난 시간', 'Time from inlet'), 0, 1000)}
        <output id="kb-sec" for="kb-time"></output>
        ${drop('speed', t('재생 속도', 'Playback speed'), { 0.02: '0.02×', 0.05: '0.05×', 0.1: '0.1×', '1.0': '1×' })}
       </div>
       <div id="kb-window" class="kb-set">${[0.5, 1, 5, 60].map((x) => bar('window', { [x]: x + ' s' })).join('')}</div>
      </div>
      <div class="kb-section">
       <label for="kb-cut">${c.section}</label>
       ${range('cut', t('시선 방향으로 자르기', 'Clip along the viewing axis'), 0, 88)}<output for="kb-cut" id="kb-plane"></output>
       ${btn('coat', t('말단 분포로 만든 외곽', 'Outline estimated from outlets'), t('외곽', 'Shell'))}
       ${btn('trace', c.path, t('경로', 'Path'))}${btn('isolate', c.isolated, t('분리', 'Isolate'))}
      </div>
      <p id="kb-hint">${t('혈관 선택 · 드래그로 회전 · 두 손가락이나 휠로 확대', 'Select a vessel · Drag to orbit · Pinch or scroll to zoom')}</p>
     </section>`;
  }
  function adjust(id, label, lo, hi, unit, step = 1) {
    return `<div class="kb-adjust" id="kb-${id}-row"><label for="kb-${id}">${label}</label>${range(id, label, lo, hi, step)}<div>${number(id + '-num', label + ' ' + unit, lo, hi, step)}<span>${unit}</span></div></div>`;
  }
  function knobs(t, c) {
    return `<section id="kb-knobs">
    <div id="kb-probe" hidden></div><div class="kb-id">
      <div><label for="kb-id">${c.branch}</label><div><i>#</i><input type="text" inputmode="numeric" autocomplete="off" id="kb-id" maxlength="7" aria-label="${c.source}">${tool('find', t('번호로 이동', 'Go to this ID'), 'right')}</div></div>
      <div id="kb-nav"></div>
      ${btn('half', t('선택 혈관의 지름을 50%로', 'Set selected diameter to 50%'), t('절반으로', 'Halve'))}
    </div>
    <p id="kb-message" role="status" hidden></p>
    <div class="kb-controls">
      <div id="kb-lumen"></div>
      <div>${adjust('size', c.diameter, 30, 130, '%', 0.1)}${adjust('inlet', c.inlet, 85, 135, 'mmHg', 0.1)}
       <div id="kb-match-row" class="kb-line" hidden><span>${t('입구 압력', 'Inlet')}</span><b id="kb-matched"></b></div></div>
    </div>
   </section>`;
  }
  function body(t, c) {
    return `<aside class="kb-panel" tabindex="0" aria-label="${t('조건과 계산 결과', 'Settings and results')}">
     ${S.KidneySystem.markup(t)}
     ${knobs(t, c)}
     ${S.KidneySystem.result(t)}
     <div id="kb-field"></div>
     <section id="kb-flow">
       <div id="kb-share"></div>
       <div id="kb-children"></div>
       <details id="kb-confound"><summary>${t('지름을 바꾸면 속도와 압력은 어떻게 될까?', 'What happens to speed and pressure?')}</summary><div id="kb-speedtest"></div></details>
     </section>
     <section id="kb-timeboard" hidden>
       <div id="kb-clockboard"></div>
       <div id="kb-curve"></div>
       <div id="kb-quantiles"></div>
       <p>${t('금색은 이동 선두 주변 ±22 ms입니다. 흐름이 일정하다고 가정하고 마지막 동맥 구간까지만 계산합니다. 사구체 통과나 소변 생성까지 걸리는 시간은 포함하지 않습니다.', 'Gold shows the advancing front within ±22 ms. Steady transport ends at the last artery. The clock excludes glomerular transit and urine formation.')}</p>
     </section>
     <section id="kb-supply" hidden>
       <div id="kb-fluid" class="kb-set">${bar('limit', { plasma: t('혈장 공급', 'Plasma supply'), blood: t('전혈 공급', 'Whole blood') })}</div>
       ${adjust('hct', c.hct, 35, 50, '%', 0.1)}
       <div id="kb-audit"></div>
     </section>
     <section id="kb-people" hidden>
       <div class="kb-set">${bar('study', c.study)}</div>
       <div id="kb-human"></div>
     </section>
     <div class="kb-end">
       <div class="kb-foot">
       ${btn('data', t('전체 계산표 저장', 'Save all junctions as CSV'), icon('data', 15) + ' CSV')}
       ${btn('snapshot', t('실험 조건 저장', 'Save experiment settings'), icon('copy', 15) + ' JSON')}
       <button type="button" data-w="renal-mri">${t('신동맥 MRI', 'Renal MRI')} ${icon('arrow', 13)}</button>
       <button type="button" data-w="jets-lab">${t('요관과 방광', 'Ureter jets')} ${icon('arrow', 13)}</button>
       </div>
       <details id="kb-notes"><summary>${t('근거와 한계', 'Model and limits')}</summary><div id="kb-method"></div></details>
       <p class="kb-credit">${t('한쪽 신장 재구성 · 가상 실험 전용', 'Single reconstructed kidney · Simulation only')}<br>Y. Javanmardi · KidneyFlowModel v1.0.0 · CC BY 4.0<br>${t('도형과 계수 가공', 'Adapted geometry and coefficients')} · 10.5281/zenodo.23279552</p>
     </div>
    </aside>`;
  }
  function markup({ t }) {
    const c = labels(t);
    return `<div id="kb-shell">
    <div id="kb-loading" role="status"><i></i><p id="kb-progress">${t('한쪽 신장의 혈관망을 준비하고 있습니다', 'Preparing the arterial network')}</p>${btn('retry', t('다시 시도', 'Retry'), t('다시 시도', 'Retry'), 'hidden')}</div>
    <div id="kb-lab" hidden>
     <nav class="kb-strip" aria-label="${t('실험 선택', 'Experiment')}">
       <div id="kb-tabs" class="kb-set">${bar('tab', c.tabs)}</div>
       <div id="kb-actions">
       ${btn('base', t('115 mmHg, 원래 지름과 비교', 'Compare with 115 mmHg at original diameter'), icon('pair', 14) + '<span>' + c.reference + '</span>')}
       ${btn('restore', t('지름과 입구 압력 복원', 'Restore diameter and inlet'), icon('undo', 15) + '<span>' + t('조건 복원', 'Restore') + '</span>')}
       </div>
     </nav>
     <div id="kb-warning" role="status" hidden></div>
     <div class="kb-layout">${stage(t, c)}${body(t, c)}</div>
    </div></div>`;
  }
  S.KidneyView = Object.freeze({ markup, labels, bar, btn });
})(globalThis.HWMStudio);
