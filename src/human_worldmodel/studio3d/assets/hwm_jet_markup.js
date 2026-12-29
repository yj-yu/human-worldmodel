/* The two cameras share a single read-only simulation clock. */
(function (S) {
  'use strict';
  const btn = (id, label, props = '') =>
    `<button type="button" data-jt="${id}" id="jt-${id}" ${props}>${label}</button>`;
  const opt = (k, label) => `<option value="${k}">${label}</option>`;
  function stage(i, t, label) {
    const help = t(
      '드래그로 회전 · Shift로 이동 · 휠로 확대 · 두 번 눌러 초기화',
      'Drag to orbit · Shift to pan · Scroll to zoom · Double-click to reset',
    );
    return `<div id="jt-view-${i}" class="jt-view" tabindex="0" role="group" aria-label="${label || (i ? t('확대 단면', 'Detailed view') : t('전체 경로', 'Both paths'))}" aria-description="${help}">
  <div id="jt-canvas-${i}" class="jt-canvas"></div>
  <canvas id="jt-hud-${i}" class="jt-hud" aria-hidden="true"></canvas>
  <div class="jt-caption"><b id="jt-name-${i}"></b><span id="jt-scene-${i}"></span></div>
  <div class="jt-zoom">
  ${btn('minus-' + i, '−', 'aria-label="' + t('축소', 'Zoom out') + '"')}
  ${btn('plus-' + i, '+', 'aria-label="' + t('확대', 'Zoom in') + '"')}
  ${btn('reset-' + i, '↺', 'aria-label="' + t('시점 초기화', 'Reset view') + '"')}
  </div></div>`;
  }
  function controls(t) {
    return `<div class="jt-instruments">
 <div class="jt-line jt-playbar">
  <strong id="jt-time"></strong>
  ${btn('play', t('재생', 'Play'))}
  <select aria-label="${t('재생 속도', 'Playback speed')}" id="jt-rate">${[0.25, 1, 4, 15, 60].map((x) => opt(x, x + '×')).join('')}</select>
  ${btn('less', '−1 s')}${btn('more', '+1 s')}
  <span class="jt-advance"></span>
  <small id="jt-limit"></small>
  ${btn('prev', t('‹ 이전 분출', '‹ Prev jet'))}${btn('next', t('다음 분출 ›', 'Next jet ›'))}
  <select id="jt-event" aria-label="${t('배뇨 시점으로', 'Jump to a void')}"></select>
 </div>
 <div id="jt-timing" tabindex="0" role="slider" aria-label="${t('양쪽 분출 시점 · 좌우 방향키로 0.1초 이동', 'Bilateral flow · arrow keys step 0.1 second')}" aria-valuemin="0">
  <canvas id="jt-trace"></canvas>
 </div>
 <label class="jt-line jt-extent"><span id="jt-start"></span><input type="range" min="0" step=".1" id="jt-slider" aria-label="${t('하루 전체', 'Day clock')}"><span id="jt-end"></span></label>
 </div>`;
  }
  function markup(l) {
    const { t } = l;
    const help = t(
      '드래그해 회전하고 Shift로 이동하세요. 휠이나 두 손가락으로 확대할 수 있습니다. 좌우는 몸 기준입니다.',
      'Drag to rotate, Shift to pan, wheel or pinch to zoom. Left and right are the body’s own.',
    );
    const side = (k, a, b) =>
      `<button id="jt-${k}" data-jt="${k}" type="button"><i></i>${t(a, b)}<strong id="jt-rate-${k}"></strong></button>`;
    return `<section id="w-jets" aria-label="${t('요관과 방광', 'Ureter jets')}">
  <div class="jt-line jt-nav">
   ${btn('watch', t('3D<span> 탐색</span>', '3D<span> view</span>'))}
   ${btn('meal', t('한 끼<span> 추적</span>', 'Meal<span> tracer</span>'))}
   ${btn('grid', t('<span>조건 </span>비교', 'Timing'))}
   ${btn('study', t('<span>검체 </span>연구', 'Study'))}
   <span class="jt-advance"></span>
   <small id="jt-source">${t('오늘의 입력 · 가상 모델', 'Current day · Simulation')}</small>
   ${btn('apply', t('<span>이 시각으로 </span>복귀', 'Use<span> this minute</span>'))}
  </div>
  <div id="jt-live">
   <div id="jt-area">
    <div id="jt-watch-page">
     <div class="jt-left">
      <div class="jt-line jt-tools">
       ${btn('whole', t('전체', 'Tract'))}${btn('outlet', t('방광 안', 'Bladder'))}${btn('tube', t('요관 단면', 'Ureter'))}${btn('kidney', t('콩팥', 'Kidneys'))}
       <span class="jt-advance"></span>
       ${btn('marks', t('표식', 'Labels'))}
       ${btn('vessels', t('혈관', 'Vessels'))}
       ${btn('dye', t('포도당', 'Glucose'))}
      </div>
      <div id="jt-pocket"><span id="jt-pocket-when"></span><b id="jt-pocket-volume"></b><b id="jt-pocket-sugar"></b></div>
      <div id="jt-pair">${stage(0, t)}${stage(1, t)}</div>
      <div class="jt-line jt-track">
       ${side('left', '왼쪽', 'Left')}${side('right', '오른쪽', 'Right')}
       <span class="jt-advance"></span>
       ${btn('follow', t('액체 따라가기', 'Follow a bolus'))}
      </div>
      <div class="jt-line" id="jt-position" hidden>${btn('lock', t('자동 추적', 'Track'))}
       <input type="range" id="jt-u" min="0" max="1000" aria-label="${t('경로 위치', 'Path position')}">
       <output id="jt-location" for="jt-u"></output>
      </div>
     </div>
     <div class="jt-info">
      <div class="jt-summary">
       <div class="jt-line"><b>${t('방광 안', 'In the bladder')}</b><span class="jt-advance"></span><small id="jt-side-label"></small></div>
       <div class="jt-line jt-hero"><strong id="jt-volume"></strong><span>mL</span><span class="jt-advance"></span>${btn('after', t('배뇨 후', 'After void'))}</div>
       <div id="jt-void"></div>
       <small id="jt-clamp"></small>
       <div class="jt-sugar">
        <div><small>${t('포도당 농도', 'Glucose concentration')}</small><strong id="jt-sugar"></strong><small id="jt-percent"></small></div>
        <div><small>${t('포도당 질량', 'Glucose mass')}</small><strong id="jt-mass"></strong></div>
       </div>
       <div class="jt-reference"><span>${t('기본 모델', 'World clock')}</span> <b id="jt-reference"></b></div>
      </div>
      <div class="jt-block">
       <div class="jt-line"><b id="jt-channel"></b><span class="jt-advance"></span><small id="jt-packet"></small></div>
       <div id="jt-journey"></div>
       <div id="jt-parcel"></div>
       <small id="jt-p-origin"></small>
       <p id="jt-how"></p>
      </div>
      <div class="jt-block">
       <b>${t('양쪽에 남은 양', 'Both pathways')}</b>
       <div id="jt-balance"></div>
       <small id="jt-ledger"></small>
      </div>
      <div class="jt-block jt-foot">
       <p id="jt-note" class="jt-caution"></p>
       <div class="jt-line">${btn('image', t('그림 PNG', 'Save PNG'))}${btn('csv', t('분출 CSV', 'Jets CSV'))}</div>
       <small>${help}</small>
       <details><summary>${t('모형의 범위와 출처', 'Assumptions and sources')}</summary>
       <p>${t('오늘의 소변과 포도당 생성량을 두 요관으로 나눠 이동시킵니다. 기본 모델은 정해진 시간만큼 지연합니다. 방광에 도착한 양은 바로 섞입니다.', 'Urine and glucose production from this day split into two ureters. The world clock uses a fixed delay. Each arrival mixes immediately.')}</p>
       <p>${t('요관 속 농도나 길이가 이동 시간을 정하지 않습니다. 고동색 말단 연결부, 안쪽 벽, 25 mm 거리의 두 구멍과 색 흐름은 모형입니다.', 'The geometry and concentration do not set travel time. Rust-coloured links, lining, two openings 25 mm from the neck and coloured streams are modelled.')}</p>
       <p>${t('형태와 농도는 개인의 검사 결과를 예측하지 않습니다.', 'These shapes and concentrations cannot predict a personal test result.')}</p>
       <p><a href="./research/collection.html#anatomy" target="_blank" rel="noopener noreferrer">${t('계산과 근거 문헌', 'Methods and papers')} ↗</a></p>
       <small>BodyParts3D 4.0 © DBCLS · ${t('재구성', 'Adapted')} · CC BY 4.0 · creativecommons.org/licenses/by/4.0/</small></details>
      </div>
     </div>
    </div>
    <div id="jt-meal-page" hidden></div>
    <div id="jt-grid-page" hidden>${S.JetGrid.markup(l)}</div>
   </div>
   ${controls(t)}
  </div>
  <div id="jt-study-page" hidden>${S.SecondCup.markup(l)}</div>
  <span id="jt-status" role="status" aria-live="polite"></span>
 </section>`;
  }
  S.JetMarkup = Object.freeze({ btn, opt, stage, markup });
})(globalThis.HWMStudio);
