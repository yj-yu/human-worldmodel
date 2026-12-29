(function (S) {
  'use strict';
  function labels(t) {
    return {
      enter: t('기도 안쪽', 'Inside airways'),
      exit: t('바깥 보기', 'Outside'),
      modes: [t('표면색', 'Tissue'), t('연결부', 'Junction'), t('거리 띠', 'Depth')],
      short: [
        t('우상엽', 'RUL'),
        t('우중엽', 'RML'),
        t('우하엽', 'RLL'),
        t('좌상엽', 'LUL'),
        t('좌하엽', 'LLL'),
      ],
      note: t(
        '해부 모형 내부 · 표면과 조명은 합성입니다. 실제 내시경 영상이나 신체 측정값으로 사용할 수 없습니다.',
        'Atlas interior with a synthetic surface and lighting. Unsuitable for endoscopy or personal measurements.',
      ),
      move: t('경로 이동', 'Glide'),
      pause: t('이동 정지', 'Stop moving'),
      keys: t(
        '위아래 키로 이동, 좌우 키로 둘러보기, M으로 벽면 재기, Enter로 중앙점 선택',
        'Up and down to move, left and right to look, M for span, Enter to pin the center',
      ),
    };
  }
  function markup(t, b, icon) {
    const l = labels(t);
    function glyph(d) {
      return `<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
    }
    const lens = glyph('M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 5l2.5 7.5L6 17M15 5l-2 5 4 7M8 16l8-1');
    const caliper = glyph('M6 20l-3-3L17 3l4 4L7 21zM7 13l2 2m1-5 2 2m1-5 2 2');
    const trace = glyph('M2 8h10a3 3 0 1 0-3-3M2 12h17a3 3 0 1 1-3 3M2 16h7a2 2 0 1 1-2 2');
    const pin = glyph('M12 4a7 7 0 1 0 .001 0M12 1v6m0 9v6M2 11h6m8 0h6');
    const attr = (title, cls = '') => `class="${cls}" title="${title}" aria-label="${title}"`;
    const view = `<div id="xp-lumen" aria-hidden="true"></div>`;
    const screen = `
   ${b('layer-inside', lens + l.enter, attr(l.enter, 'aw-enter'))}
   <div class="aw-hud">
    <div class="aw-home">
     ${b('aw-return', icon('lungs', 16) + l.exit, attr(l.exit))}
     ${b('aw-clearview', icon('focus', 16), attr(t('안내 숨기기', 'Hide guides')) + ' aria-pressed="false"')}
    </div>
    ${[0, 1].map((i) => b('aw-choice-' + i, `<b>${i + 1}</b><span></span>`, 'hidden class="aw-choice"')).join('')}
    <div class="aw-info">
     <span id="xp-aw-source"></span>
     <strong id="xp-aw-read"></strong>
     <div id="xp-aw-strip" hidden><i></i><span>0</span><span>10</span><span>20</span><span>48 mm</span></div>
    </div>
    <div class="aw-look">
     ${b('aw-back', icon('rotate', 17), attr(t('뒤돌아보기', 'Look back')))}
     ${b('aw-reset', icon('reset', 17), attr(t('경로 정면으로', 'Face forward')))}
    </div>
   </div>`;
    const distance = t('입구부터의 경로 길이', 'Distance from inlet');
    const travel = `<div class="aw-travel">
    ${b('aw-play', icon('play', 17), attr(l.move) + ' aria-pressed="false"')}
    ${b('aw-prev', glyph('M5 5v14M19 18l-8-6 8-6'), attr(t('이전 갈림길', 'Previous fork')))}
    <div class="aw-way"><div id="xp-aw-stops"></div>
     <input type="range" min="0" max="300" step="any" id="xp-distance" aria-label="${distance}">
    </div>
    ${b('aw-next', glyph('M19 5v14M5 18l8-6-8-6'), attr(t('다음 갈림길', 'Next fork')))}
    <label class="aw-mm"><input id="xp-mm" type="number" min="0" step="any" inputmode="decimal" aria-label="${distance} (mm)"> mm</label>
   </div>`;
    const tools = `
   <select class="aw-tool" id="xp-aw-tip" title="${t('폐엽 안의 목적지', 'Destination in lobe')}" aria-label="${t('폐엽 안의 목적지', 'Destination in lobe')}"></select>
   <select class="aw-tool" id="xp-aw-mode" aria-label="${t('내부 표현', 'Interior style')}">${l.modes.map((a, i) => `<option value="${i}">${a}</option>`).join('')}</select>
   ${b('aw-tracers', trace + `<span>${t('입자', 'Tracers')}</span>`, attr(t('공기 입자', 'Airflow tracers'), 'aw-tool') + ' aria-pressed="true"')}
   ${b('aw-measure', caliper + `<span>${t('두 점', 'Span')}</span>`, attr(t('벽면의 두 점 사이를 재기', 'Measure between two wall points'), 'aw-tool') + ' aria-pressed="false"')}`;
    const details = `<div class="aw-guide">
   <div class="aw-caption"><b id="xp-aw-route"></b><span id="xp-aw-count"></span></div>
   <div id="xp-aw-choices">${[0, 1].map((i) => b('aw-alt-' + i, '')).join('')}</div>
   <p id="xp-aw-how"></p>
   <div class="xp-row aw-measured">
    ${b('aw-center', pin + t('중앙점 찍기', 'Pin center'))}
    ${b('aw-clear', t('점 지우기', 'Clear pins'))}
   </div>
   <p>${t(
     '휠이나 거리 막대로 이동하고 끌어서 둘러보세요. 작은 지도를 눌러 가지를 바꿀 수 있습니다.',
     'Use the wheel or distance slider to move. Drag to look around or tap a branch on the map.',
   )}</p>
   <p>${t(
     '입구부터의 길이는 정지 모형을 따릅니다. 벽까지의 거리와 두 점 사이 직선거리는 날숨에 따라 변합니다.',
     'Route length uses the resting model. Ray distance and straight spans change with expiration.',
   )}</p>
   <p>${t(
     '겉면에서 재구성한 내부입니다. 갈림길 일부를 연결했고 91개 참조 경로의 끝은 모형에서 막혀 있습니다.',
     'Reconstructed from exterior surfaces. Part of the main junction is added. The 91 reference paths end at atlas caps.',
   )}</p>
  </div>`;
    return { view, screen, travel, tools, details };
  }
  S.AirwayMarkup = Object.freeze({ labels, markup });
})(globalThis.HWMStudio);
