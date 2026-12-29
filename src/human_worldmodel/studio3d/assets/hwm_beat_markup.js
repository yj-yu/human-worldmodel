/* Shared labels for the two live clocks, local files and the study tab. */
(function (S) {
  'use strict';
  function labels(t) {
    return {
      four: t('심장 네 방', 'Four chambers'),
      short: t('심장 짧은축', 'Short axis'),
      wall: t('좌심실 벽', 'LV wall'),
      casts: t('심장 안쪽 공간', 'Chamber casts'),
      surface: t('심장 표면', 'Heart surface'),
      valves: t('판막', 'Valves'),
      chest: t('가슴과 횡격막', 'Chest & diaphragm'),
      whole: t('전신', 'Whole body'),
    };
  }
  function markup(l) {
    const { t } = l,
      { icon } = S.WorldView;
    const b = (key, name, body = name, extra = '') =>
      `<button type="button" data-btl="${key}" aria-label="${name}" title="${name}" ${extra}>${body}</button>`;
    const span = (k) => `<span id="btl-${k}"></span>`;
    const select = (id, label, items) =>
      `<select aria-label="${label}" id="btl-${id}">${Object.entries(items)
        .map(([k, name]) => `<option value="${k}">${name}</option>`)
        .join('')}</select>`;
    const range = (key, title, min, max, step) =>
      `<input id="btl-${key}" aria-label="${title}" type="range" min="${min}" max="${max}" step="${step}">`;
    const slider = (key, title, min, max, step = 1) =>
      `<label class="btl-knob"> <span>${title} <output for="btl-${key}" id="btl-${key}-out"></output></span>${range(key, title, min, max, step)}</label>`;
    const measure = (key, name) =>
      `<div class="btl-measure"><span>${name}</span><strong id="btl-${key}"></strong></div>`;
    const header = (key, code, title) => `<div class="btl-head-${key}"><b><i>${code}</i> ${title}</b>
    <div><strong id="btl-${key}-rate"></strong> <small>bpm</small></div>
    <span class="btl-lv">${t('좌심실', 'LV')} ${span(key + '-ml')} mL</span></div>`;
    return `<section id="w-beats" data-tab="compare" aria-label="${t('호흡과 심박 간격', 'Breathing and heartbeat intervals')}">
    <nav class="btl-nav" aria-label="${t('박동 실험', 'Beat experiment')}">
      <div>${b('compare', t('3D 비교', '3D comparison'))}${b('train', t('파일로 학습', 'Fit locally'))}${b('study', t('검증 결과', 'Study results'))}</div>
      <small>${t('가상 인체 · 진단용 아님', 'Simulated body · Non-clinical')}</small>
    </nav>
    <div id="btl-compare">
     <div class="btl-canvas">
       <div class="btl-row btl-actions">
         ${select('layer', t('3D 보기', '3D view'), labels(t))}
         <div id="btl-modes" role="group" aria-label="${t('3D 보기', '3D view')}">${Object.entries(labels(t))
           .map(([k, label]) => b('layer-' + k, label))
           .join('')}</div>
         <div class="btl-row">
           ${b('labels', t('심장 방 이름', 'Chamber labels'), t('이름', 'Labels'))}
           ${b('out', t('축소', 'Zoom out'), '−')}${b('in', t('확대', 'Zoom in'), '+')}
           ${b('reset', t('시점 복원', 'Reset view'), icon('reset', 15))}
         </div>
       </div>
       <div class="btl-heads">${header('fixed', 'A', t('일정한 심박', 'Fixed rate'))}${header('vary', 'B', t('호흡에 따른 변화', 'Breath-linked'))}</div>
       <div class="btl-screen">
        <div id="btl-stage" tabindex="0" role="group" aria-label="${t('두 심장 함께 회전. 방향키로 회전, 더하기와 빼기로 확대와 축소, 0으로 초기화', 'Orbit both models with arrow keys. Use plus and minus to zoom and 0 to reset')}">
          <div data-beat-body></div><div data-beat-lv hidden></div>
        </div>
        <div id="btl-line"></div><div id="btl-annotations" aria-hidden="true"></div>
        <span id="btl-scale"></span>
        ${b('clear', t('구조 선택 해제', 'Clear selection'), span('selected') + ' ×', 'hidden')}
        <small id="btl-building" role="status">${t('심장 단면 준비 중…', 'Preparing the hearts…')}</small>
       </div>
       <div class="btl-row btl-read">
         <div>${icon('lungs', 17)} ${span('air')}</div>
         <div>${t('좌심실 차이', 'LV difference')} <b id="btl-gap"></b></div>
       </div>
       <div class="btl-player">
        <div class="btl-row">
          <div class="btl-transport">
           ${b('prev', t('이전 박동', 'Previous beat'), icon('back', 16))}
           ${b('play', t('재생', 'Play'), icon('play', 16))}
           ${b('next', t('다음 박동', 'Next beat'), icon('forward', 16))}
           ${select('speed', t('재생 속도', 'Playback speed'), { 0.1: '0.1×', 0.25: '0.25×', 0.5: '0.5×', '1.0': '1×' })}
          </div>
          <output id="btl-time" for="btl-cursor"></output>
          ${select('chart', t('아래쪽 그래프', 'Lower trace'), { volume: t('좌심실 부피', 'LV volume'), rate: t('심박수', 'Heart rate') })}
        </div>
        <canvas id="btl-plot" role="img" aria-label="${t('세 번의 호흡과 짝지은 박동. 그래프를 누르거나 아래 시간을 조절합니다.', 'Three breaths with paired beats. Select a time or move the slider below.')}"></canvas>
        ${range('cursor', t('세 번의 호흡에서 경과 시간', 'Elapsed time over three breaths'), 0, 3, 0.0001)}
       </div>
     </div>
     <aside id="btl-settings">
       <section class="btl-section btl-event">
        <div class="btl-row"><h3>${t('같은 번호의 박동', 'Matched beat')}</h3>${span('number')}</div>
        <strong id="btl-shift"></strong>
        <div class="btl-row btl-onsets"><span>A ${span('onset-a')}</span><span>B ${span('onset-b')}</span></div>
        <div class="btl-next"><span>${t('다음까지', 'Interval')}</span> <b id="btl-interval"></b></div>
        <small id="btl-tail"></small>
        <div class="btl-pair">${b('atA', t('A 시점', 'Go to A'))}${b('atB', t('B 시점', 'Go to B'))}</div>
        ${b('contrast', t('좌심실 차이가 큰 순간', 'Find high LV contrast'))}
       </section>
       <section class="btl-section btl-day">
        ${slider('minute', t('하루 중 시각', 'Time of day'), 0, 1)}
        <div class="btl-measures">
          ${measure('hr', t('평균 심박', 'Mean HR'))}${measure('rate', t('분당 호흡', 'Breaths/min'))}
          ${measure('depth', t('한 번의 들숨', 'Tidal volume'))}${measure('stroke', t('1회 박출량', 'Stroke volume'))}
        </div>
        ${b('apply', t('이 순간을 전신에서 보기', 'View this instant on body'))}
       </section>
       <section class="btl-section btl-tuning">
        <div class="btl-row"><h3>${t('B의 호흡 효과', 'Breathing effect on B')}</h3>${b('defaults', t('설정 초기화', 'Restore defaults'), icon('reset', 14))}</div>
        ${slider('gain', t('심박수 변동 폭', 'Rate amplitude'), 0, 20, 0.01)}
        <div class="btl-pair">
        ${b('flat', t('변화 없음', 'No variation'), '0%')}
        ${S.BeatClock.amplitudes.map((v, i) => b('gain' + i, ['Q1', 'Q2', 'Q3'][i] + ' · ' + (v * 100).toFixed(2) + '%', (v * 100).toFixed(2) + '%')).join('')}
        </div>
        <small>${t('Fantasia 안정 기록 37명의 하위 사분위·중앙값·상위 사분위입니다. 정상 범위를 뜻하지 않습니다.', 'Quartiles from 37 resting Fantasia traces. No clinical range is implied.')}</small>
        ${slider('peak', t('심박수가 최고인 시점', 'Peak rate within breath'), 0, 100, 0.5)}
        <small id="btl-timing"></small>
        <div id="btl-slice">${slider('cut', t('단면 이동', 'Move section'), -24, 24, 0.5)}</div>
       </section>
       <section class="btl-section btl-files">
        <h3>${t('현재 비교 저장', 'Save comparison')}</h3>
        <div class="btl-pair">${b('png', t('그림 저장', 'Save image'), 'PNG')}${b('events', t('박동 CSV', 'Beat CSV'))}${b('frames', t('시간 CSV', 'Time CSV'))}</div>
        <small id="btl-limits"></small>
        <small>${t('선택한 1분의 평균을 고정했습니다. 하루 기록에는 반영하지 않습니다.', 'Minute averages are held constant. The day history is unchanged.')}</small>
        <small>${t('표시는 모의 박동의 시작점이며 심전도 측정치가 아닙니다.', 'Markers denote synthetic onsets. No ECG was measured.')}</small>
        <small>BodyParts3D © DBCLS · Yan, Cho Kim & Hofrichter et al. · CC BY 4.0 · creativecommons.org/licenses/by/4.0/</small>
       </section>
     </aside>
    </div>
    <div id="btl-train" hidden>${S.BeatFitLab.markup(l)}</div>
    <div id="btl-study" hidden>${S.BeatReview.markup(l)}</div>
    <span id="btl-status" role="status"></span>
  </section>`;
  }
  S.BeatMarkup = Object.freeze({ labels, markup });
})(globalThis.HWMStudio);
