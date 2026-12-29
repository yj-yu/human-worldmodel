(function (S) {
  'use strict';
  function labels(t) {
    return {
      regions: {
        whole: t('전신', 'Body'),
        head: t('머리', 'Head'),
        chest: t('흉부', 'Chest'),
        abdomen: t('복부', 'Abdomen'),
        pelvis: t('골반', 'Pelvis'),
        hand: t('오른손', 'Right hand'),
        knees: t('무릎', 'Knees'),
        feet: t('발', 'Feet'),
      },
      modes: {
        film: t('투과', 'Film'),
        organ: t('기관', 'Organs'),
        bone: t('뼈', 'Bone'),
        delta: t('변화', 'Change'),
      },
      names: [
        t('연조직', 'Soft tissue'),
        t('폐엽', 'Lung lobes'),
        t('심장벽', 'Heart wall'),
        t('콩팥', 'Kidneys'),
        t('방광액', 'Bladder fluid'),
        t('기도', 'Airway'),
        t('뼈·치아', 'Bone & teeth'),
      ],
      playing: t('동작 멈춤', 'Pause motion'),
      play: t('호흡과 심박 재생', 'Play breath and heartbeat'),
      before: t('배뇨 전', 'Pre-void'),
      after: t('배뇨 후', 'Post-void'),
      pause: t('멈춤', 'Pause'),
      loading: t('전신 구조 계산 중', 'Computing anatomy'),
    };
  }
  function markup({ t }) {
    const l = labels(t),
      icon = S.WorldView.icon;
    const b = (k, title, text = title, extra = '') =>
      `<button type="button" data-pj="${k}" aria-label="${title}" title="${title}" ${extra}>${text}</button>`;
    const tool = (k, title, glyph) => b(k, title, icon(glyph, 16));
    const list = (items, prefix) =>
      Object.entries(items)
        .map(([id, label]) =>
          b(prefix + id, label, id === 'hand' ? t('오른손', 'Hand') : label, 'aria-pressed="false"'),
        )
        .join('');
    const input = (id, label, max = 100, min = 0, step = 1) =>
      `<input type="range" id="pj-${id}" min="${min}" max="${max}" step="${step}" aria-label="${label}">`;
    const opt = (key, label, max = 100, min = 0) =>
      `<label>${label}<output id="pj-${key}-v"></output>${input(key, label, max, min)}</label>`;
    const lane = (id, label, ic) =>
      `<div class="pj-lane"><label for="pj-${id}">${icon(ic, 15)} ${label}<b id="pj-${id}-v"></b></label>${input(id, label, 1000)}</div>`;
    const pair = t('두 화면', 'Pair');
    return `<article id="w-projection" data-pending="true">
  <div class="pj-head">
   <nav aria-label="${t('관찰 부위', 'Region')}">${list(l.regions, 'at-')}</nav>
   <div class="pj-files">${b('options', t('재료 가정과 계산 근거', 'Materials and methods'), icon('sliders', 16) + '<span>' + t('조건', 'Setup') + '</span>', 'aria-expanded="false" aria-controls="pj-options"')}
   ${b('png', t('현재 화면 이미지 저장', 'Save view as PNG'), 'PNG')}
   ${b('csv', t('선택 행의 두께와 투과율 저장', 'Save horizontal profile'), 'CSV')}</div>
  </div>
  <div class="pj-stage">
   <section class="pj-plate">
    <div class="pj-controls">
     <div class="pj-modes">${list(l.modes, 'mode-')}</div>
     ${b('pair', pair, icon('pair', 15) + '<span>' + pair + '</span>', 'aria-pressed="true"')}
     ${b(
       'match',
       t('현재와 기준을 같은 방향에서 비교', 'Compare current and reference from the same angle'),
       '<svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M10 1v18M6 6l-4 4 4 4m8-8 4 4-4 4"/></svg><span>' +
         t('기준 비교', 'Compare') +
         '</span>',
       'aria-pressed="false"',
     )}
     <span id="pj-indicator" role="status">${l.loading}</span>
     <span class="pj-badge">${t('계산 모형', 'Simulation')}</span>
    </div>
     <div class="pj-tags" id="pj-tags" hidden><span id="pj-live"></span><small>${t('경계선을 끌어 비교', 'Drag to compare')}</small><span id="pj-reference"></span></div>
    <div class="pj-glass" id="pj-glass" tabindex="0" role="application" aria-label="${t('회전은 방향키, 측정점은 WASD, 확대는 더하기, 초기화는 0', 'Arrow keys rotate, WASD moves probe, plus zooms, 0 resets view')}">
     ${[0, 1].map((i) => `<div id="pj-panel${i}" class="pj-panel"><canvas id="pj-film${i}"></canvas><canvas id="pj-hud${i}" aria-hidden="true"></canvas></div>`).join('')}
     <div id="pj-handle" role="slider" tabindex="0" aria-label="${t('왼쪽 현재 화면 비율', 'Current view on the left, percent')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" hidden><i aria-hidden="true"></i></div>
     <div id="pj-progress"><i></i>${l.loading}</div>
    </div>
    <div class="pj-tools">
     ${tool('front', t('정면', 'Front'), 'human')}${b('side', t('측면', 'Side'), '90°')}
     ${tool('drag', t('드래그로 이동', 'Pan by dragging'), 'hand')}
     ${tool('reset', t('시점 초기화', 'Reset view'), 'reset')}
     <span id="pj-angle"></span>
     <small>${t('끌어 회전 · 눌러 측정', 'Drag to orbit · Tap to probe')}</small>
     ${b('minus', t('축소', 'Zoom out'), '−')}${b('plus', t('확대', 'Zoom in'), '+')}
    </div>
   </section>
   <aside class="pj-aside">
    <div class="pj-read">
     <div class="pj-cuthead"><h3 id="pj-cut-title">${t('같은 높이의 단면', 'Linked section')}</h3><span id="pj-height"></span></div>
     <canvas id="pj-cut" aria-label="${t('위가 관찰자 쪽입니다. 눌러 측정점을 바꿉니다.', 'Observer above. Tap to move the probe.')}"></canvas>
     <div class="pj-stats" aria-live="polite">
       <div>${t('통과 두께', 'Path length')}<strong id="pj-total">—</strong><small>mm</small></div>
       <div>${t('1차 투과율', 'Transmission')}<strong id="pj-primary">—</strong><small>%</small></div>
       <div>${t('물 등가 두께', 'Water equiv.')}<strong id="pj-water">—</strong><small>mm</small></div>
     </div>
     <div id="pj-secondary" hidden></div>
     <div class="pj-pathhead"><span>${t('관찰자 쪽', 'Near')}</span><span id="pj-energy-v"></span><span>${t('먼 쪽', 'Far')}</span></div>
     <canvas id="pj-path" aria-label="${t('앞에서 뒤까지 조직 순서', 'Material sequence along ray')}"></canvas>
     <div id="pj-components"></div>
     <div class="pj-ref"><div><small>${t('비교 기준', 'Reference')}</small><b id="pj-compare"></b></div>${b('pin', t('현재 상태를 변화 비교 기준으로 고정', 'Pin current state as reference'), icon('pin', 15) + t('기준 고정', 'Pin'))}</div>
     <div id="pj-diff" hidden></div>
     <div class="pj-quick">${b('cycle', t('같은 심박 위상에서 날숨 끝과 들숨 끝 비교', 'Compare end expiration to end inspiration at the same heart phase'), icon('lungs', 15) + t('들숨 · 날숨 비교', 'Compare breaths'))}
     ${b('auto', t('자동 비교 기준 복원', 'Restore automatic reference'), t('자동 기준', 'Auto ref'), 'hidden')}</div>
    </div>
    <div id="pj-physiology">
      <div class="pj-blood"><span>${t('혈당', 'Blood glucose')} <b id="pj-glucose"></b></span><span>${t('방광', 'Bladder')} <b id="pj-fluid"></b></span></div>
      <div id="pj-urine"></div>
      <div class="pj-void">
        ${b('sample', t('배뇨 시각의 골반으로 이동', 'Go to void event and pelvis'), icon('water', 15) + t('배뇨 시각', 'Void event'))}
        ${b('before', l.before)}${b('after', l.after)}
      </div>
      <small id="pj-limit"></small>
    </div>
    <div class="pj-note">${t('가상 인체의 단색 광선 계산입니다. 의료 영상이나 진단에 쓸 수 없습니다.', 'Synthetic monoenergetic model. No clinical imaging or diagnosis.')} <span id="pj-excluded"></span></div>
   </aside>
   <aside id="pj-options" hidden>
     <div class="pj-cuthead"><h3>${t('투과 조건', 'Projection setup')}</h3>${tool('done', t('설정 닫기', 'Close setup'), 'close')}</div>
     <label>${t('단일 에너지', 'Photon energy')}<select id="pj-energy">${S.ProjectionPhysics.energies.map((e) => `<option value="${e}">${e} keV</option>`).join('')}</select></label>
     ${opt('cortical', t('뼈 경로의 피질골 비율', 'Cortical fraction of bone paths'))}
     ${opt('gas', t('날숨 끝의 폐엽 공기 비율', 'Lobe air at end expiration'), 95)}
     ${opt('gain', t('표시 강조', 'Display gain'), 165, 45)}
     ${b('defaults', t('조건 초기화', 'Reset settings'))} ${b('json', t('측정점 저장', 'Export probe') + ' · JSON')}
     <p id="pj-effective"></p>
     <div class="pj-coeff"><h3>${t('선감쇠계수', 'Linear attenuation')} · cm⁻¹</h3><div id="pj-mu"></div></div>
     <h3>${t('계산과 한계', 'Method and limits')}</h3>
     <p>${t('각 점에서 피부 외곽 안쪽의 구간을 나눕니다. 겹치면 뼈·치아, 기도, 방광액, 콩팥, 심장벽, 폐엽, 기타 연조직 순으로 한 번만 셉니다. 두 눈꺼풀의 작은 개구부는 닫았습니다.', 'Rays are clipped to the exterior, capped at the two eyelids. Overlaps count once in descending order of bone and teeth, airway, fluid, kidney, heart wall, lobe and other soft tissue.')}</p>
     <p>${t('뼈의 나머지와 심장벽·콩팥은 연조직, 방광액은 물, 기도는 공기로 근사합니다. 폐엽은 팽창 전 조직 부피를 유지하고 공기가 늘어나는 모형입니다. 요당 수치는 시각에 따른 대사 모의값이며 영상에서 추정하지 않습니다.', 'Bone remainder, heart wall and kidneys use soft tissue. Bladder fluid uses water and airway uses air. Expanding lobes keep the initial tissue volume and add air. Urine glucose comes from the metabolic simulation, independent of image intensity.')}</p>
     <p>${t('1차 투과율은 exp(−Σ μℓ)입니다. 단색 평행 광선에서 산란 유입, 장비 응답과 잡음을 제외했습니다. 대비와 색상은 표시에만 쓰며 변화 화면은 두 상태의 광학 두께 차이입니다.', 'Primary transmission equals exp(−Σ μℓ). The parallel-beam calculation omits in-scatter, detector response and noise. Display contrast and colours are illustrative. Change maps show differences in optical depth.')}</p>
     <p>BodyParts3D © The Database Center for Life Science · CC BY 4.0<br>${t('형상 분리·변형 및 가상 단면', 'Adapted meshes and synthetic sections')}</p>
     <p class="pj-cite">NIST SRD 126 · Tables 2 &amp; 4<br>DOI 10.18434/t4d01f</p>
     <p class="pj-cite">${t('재현 방법과 검증', 'Reproduction and verification')}<br>tools/atlas/PROJECTION.md</p>
   </aside>
  </div>
  <div class="pj-footer">
   <div class="pj-time"><div><label for="pj-minute">${t('모의 시각', 'Sim. time')}</label><b id="pj-minute-v"></b>${b('apply', t('이 시각을 전신에 적용', 'Apply this time to body'), t('전신 적용', 'Apply') + icon('arrow', 13))}</div>
   ${input('minute', t('모의 시각', 'Simulation time'), 360)}</div>
   <div class="pj-phase">${lane('breath', t('흡기량', 'Inhaled'), 'lungs')}
   ${lane('beat', t('좌심실', 'Left ventricle'), 'pulse')}
   ${tool('play', l.play, 'play')}</div>
  </div>
 </article>`;
  }
  S.ProjectionMarkup = Object.freeze({ labels, markup });
})(globalThis.HWMStudio);
