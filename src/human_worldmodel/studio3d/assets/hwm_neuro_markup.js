/* Brain viewer controls and language. All numeric readings come from
 * the active atlas cursor, experiment or day, never from prompt text. */
(function (S) {
  'use strict';
  const hint = (text) => ` title="${text}" aria-label="${text}"`;
  const button = (key, content, description = '', extra = '') =>
    `<button type="button" data-nr="${key}"${description ? hint(description) : ''} ${extra}>${content}</button>`;
  const range = (name, title, min, max, step = 1) =>
    `<input id="nr-${name}" type="range" min="${min}" max="${max}" step="${step}" aria-label="${title}">`;
  const options = (items) =>
    Object.entries(items)
      .map(([k, text]) => `<option value="${k}">${text}</option>`)
      .join('');
  function labels(t) {
    return {
      axes: [t('시상면', 'Sagittal'), t('관상면', 'Coronal'), t('축상면', 'Axial'), '3D'],
      layers: {
        t1: t('전체', 'Whole'),
        gm: t('회백질', 'Gray matter'),
        wm: t('백질', 'White matter'),
        csf: t('뇌척수액', 'CSF'),
      },
      groups: {
        lean: t('2017 · 정상 체중 9명 · 학습', '2017 · Lean, 9 · Training'),
        obesity: t('2017 · 비만 10명', '2017 · Obesity, 10'),
        t2d: t('2017 · 2형 당뇨병 6명', '2017 · Type 2 diabetes, 6'),
        t1d: t('2019 · 1형 당뇨병 14명', '2019 · Type 1 diabetes, 14'),
        week0: t('2022 · 2형 8명 · 0주', '2022 · Type 2, 8 · Week 0'),
        week12: t('2022 · 같은 8명 · 12주', '2022 · Same 8 · Week 12'),
      },
      variants: {
        instant: t('즉시', 'Instant'),
        lag: t('점진 반응', 'Gradual'),
        shift: t('고정 지연', 'Fixed delay'),
        zero: t('변화 없음', 'No change'),
        timing: t('점진 · 즉시 계수', 'Gradual · instant gain'),
        amplitude: t('즉시 · 점진 계수', 'Instant · gradual gain'),
      },
    };
  }
  function stage(t, lab) {
    const { axes, layers } = lab;
    const help = t(
      '3D는 드래그로 회전, 두 손가락이나 휠로 확대합니다. 단면은 드래그로 위치를 고르고 휠로 넘깁니다.',
      'Drag to rotate in 3D. Pinch or scroll to zoom. Drag a slice to select a point or scroll to step through.',
    );
    function viewport(axis) {
      const volume = axis === 3;
      const describe = volume
        ? t('화살표로 회전, 더하기와 빼기로 크기 조절', 'Arrows rotate. Plus and minus zoom.')
        : t(
            '화살표로 위치 이동, Page Up과 Page Down으로 단면 이동',
            'Arrows move the cursor. Page Up or Down steps through slices.',
          );
      return `<div class="nr-panel" data-nr-view="${axis}">
     <canvas data-nr-screen="${axis}" tabindex="0" role="img" aria-label="${axes[axis]}. ${describe} ${t('Enter로 크게 보기', 'Enter to expand.')}"></canvas>
     ${button('large-' + axis, '<span>' + axes[axis] + '</span><b aria-hidden="true">↗</b>', axes[axis] + ' · ' + t('크게 보기', 'Expand'))}
     ${
       volume
         ? `<span id="nr-render"></span><div id="nr-progress" role="status">${t('뇌 표면 복원 중', 'Reconstructing brain')}</div><div class="nr-orbit">
       ${button('in', '+', t('3D 확대', 'Zoom in'))}${button('out', '−', t('3D 축소', 'Zoom out'))}${button('home', '↺', t('시점 초기화', 'Reset camera'))}</div>`
         : `<span id="nr-pos-${axis}" class="nr-pos"></span>`
     }
     </div>`;
    }
    return `<section class="nr-visual" aria-label="${t('표준 뇌 해부 구조', 'Brain anatomy')}">
     <div class="nr-layers">
       ${Object.entries(layers)
         .map(([k, label]) => button('layer-' + k, '<i class="nr-dot nr-' + k + '"></i>' + label))
         .join('')}
       ${button('expand', '⛶', t('화면 확장', 'Expand viewport'))}
     </div>
     <div class="nr-mosaic">${[3, 0, 1, 2].map(viewport).join('')}</div>
     <div class="nr-location">
        <span id="nr-locator"></span><span id="nr-signal"></span>
        ${button('centre', '<i></i>' + t('후두엽 18 mL', 'Occipital 18 mL'), t('예시 상자 중심으로 이동', 'Select the illustrative box centre'))}
     </div>
     <div class="nr-cut">
      <div class="nr-modes">
       ${axes
         .slice(0, 3)
         .map((label, i) => button('axis-' + i, label))
         .join('')}
      </div>
      <div class="nr-plane">${range('coord', t('단면 위치, mm', 'Section position in mm'), -73, 73)}<output for="nr-coord" id="nr-level"></output></div>
      <div class="nr-modes">
       ${button('cut', t('3D 절단', 'Cut 3D'))}${button('flip', '⇄', t('절단 방향 뒤집기', 'Reverse cut'))}
      </div>
     </div>
     <div class="nr-tools">
       ${button('guide', t('예시 상자', 'Guide'))}${button('cross', t('십자선', 'Cursor'))}
       <span class="nr-brand" title="${help}">MNI152 · 2009c · 1 mm</span>
       ${button('png', 'PNG', t('해부 화면 저장', 'Save anatomical plate'), 'disabled')}
     </div>
    </section>`;
  }
  function metrics(items) {
    return `<div class="nr-metrics">${items.map(([key, label, unit, color]) => `<div class="nr-${color}"><span>${label}</span><strong id="nr-${key}"></strong><small>${unit}</small></div>`).join('')}</div>`;
  }
  function chart(t, review) {
    const id = review ? 'study' : 'day';
    return `<div class="nr-plot">
    <div class="nr-key"><span class="nr-teal">━ ${t('혈장', 'Plasma')} ${review ? 'mmol/L' : 'mg/dL'}</span>
    ${review ? '<span class="nr-gold">● ' + t('관측 평균', 'Mean') + '</span>' : ''}
    <span class="nr-coral" id="nr-${id}-model"></span><span class="nr-blue" id="nr-${id}-other"></span></div>
    <canvas id="nr-${id}-chart" role="img"></canvas>
    </div>`;
  }
  function day(t) {
    const unit = 'mmol/L';
    return `<section id="nr-day">
    <div class="nr-clock">
     ${button('play', '▶', t('시간 재생', 'Play timeline'))}<b id="nr-time"></b>
     ${button('high-p', t('혈당 최고', 'Peak blood'))}${button('high-b', t('뇌 최고', 'Peak brain'))}
    </div>
    <div class="nr-scrub">
     ${button('prev', '−', t('1분 전', 'Back one minute'))}${range('minute', t('가상 하루 시각', 'Simulation time'), 0, 120)}${button('next', '+', t('1분 뒤', 'Ahead one minute'))}
    </div>
    ${metrics([
      ['mg', t('모의 혈당', 'Blood'), 'mg/dL', 'teal'],
      ['change', t('뇌 변화 추정', 'Brain Δ'), unit, 'coral'],
      ['compare', t('즉시 반응', 'Instant Δ'), unit, 'blue'],
    ])}
    <p class="nr-warning">${t('뇌 수치는 정맥 주입 연구를 일상에 적용한 가정입니다. 하루 시작 대비 변화이며, 선택 지점의 측정값은 아닙니다.', 'Brain Δ is a what-if change from day start, extrapolated from IV studies. It is independent of the MRI cursor.')}</p>
    ${chart(t, false)}
    <div class="nr-line"><span id="nr-elapsed"></span>${button('base', t('기준 하루 비교', 'Compare reference'))}</div>
    <div class="nr-summary" id="nr-latency"></div>
    <details id="nr-fit"><summary>${t('반응 속도와 크기 조절', 'Tune response speed and gain')}</summary>
      <label><span>τ ${t('시간상수', 'Time constant')}</span>${range('tau', t('시간상수, 분', 'Time constant, minutes'), 1, 90, 0.25)}<output id="nr-tau-value" for="nr-tau"></output></label>
      <label><span>g ${t('반응 계수', 'Gain')}</span>${range('gain', t('반응 계수', 'Response gain'), 0, 0.5, 0.0001)}<output id="nr-gain-value" for="nr-gain"></output></label>
      <div class="nr-line"><span id="nr-fitted"></span>${button('restore', t('학습값 복원', 'Restore fit'))}</div>
      <p>τ dB/dt = g ΔP − B. ${t('혈장 변화 ΔP를 따라 뇌 변화 B가 점진적으로 바뀝니다. 시간상수가 커지면 더 천천히 반응합니다. 비교용 즉시 반응은 따로 맞춘 계수를 유지합니다.', 'Brain change B follows plasma change ΔP. Larger τ gives a slower response. The instant comparison keeps its own fitted gain.')}</p>
    </details>
    <p class="nr-note">${t('이 계산은 혈당이나 소변량에 영향을 주지 않습니다. 아래 버튼으로 전신 시각만 옮길 수 있습니다.', 'This estimate leaves blood and urine unchanged. Apply only the selected time to the body.')}</p>
    <div class="nr-actions">${button('plasma', t('혈장 분자', 'Plasma'))}${button('glut3', 'GLUT3')}${button('day-csv', 'CSV', t('가상 하루 저장', 'Save simulated day'))}
    ${button('apply', t('이 시각에 전신 보기', 'View body now'))}</div>
   </section>`;
  }
  function study(t, lab) {
    const select = (id, label, items) =>
      `<label><span>${label}</span><select id="nr-${id}">${options(items)}</select></label>`;
    return `<section id="nr-study">
     <div class="nr-form">
      ${select('group', t('연구 집단', 'Group'), lab.groups)}
      ${select('clock', t('계산 기준', 'Readout'), { windows: t('10분 구간 평균', '10 min averages'), endpoints: t('구간 끝의 값', 'Window endpoints') })}
      <div id="nr-visit" hidden>
       <p class="nr-warning">${t('같은 8명을 두 번 측정했습니다. 그림의 혈장 축 상한은 1.5이고 본문 목표는 12.2 mmol/L입니다. 10배 해석은 확인되지 않았습니다.', 'Eight people, two visits. Plasma axis maximum 1.5 vs protocol target 12.2 mmol/L. Multiplying by ten is unverified.')}</p>
       ${select('scale', t('혈장 눈금', 'Plasma axis'), { printed: t('인쇄된 눈금', 'As printed'), times10: t('×10 가정', '×10 assumption') })}
       ${select('match', t('시각 대응', 'Pairing'), { ticks: t('10~120분 일치', 'Match 10–120 min'), ordinal: t('앞 12점 순서대로', 'First 12 in order'), first: t('첫 구간만 5분', '5 min for first'), split: t('첫 구간 5·10분 평균', 'Mean of 5 and 10') })}
       <p class="nr-note" id="nr-mismatch"></p>
      </div>
     </div>
     <p class="nr-info" id="nr-cohort"></p>
     ${chart(t, true)}
     <div class="nr-scrub">${button('earlier', '‹', t('앞 구간', 'Earlier window'))}${range('sample', t('비교 구간', 'Comparison window'), 0, 11)}${button('later', '›', t('다음 구간', 'Later window'))}</div>
     <div class="nr-line" id="nr-window"></div>
     ${metrics([
       ['observation', t('관측 평균', 'Observed'), 'mmol/L', 'gold'],
       ['prediction', t('모형 추정', 'Estimate'), 'mmol/L', 'coral'],
       ['residual', t('추정 − 관측', 'Error'), 'mmol/L', 'blue'],
     ])}
     <div class="nr-subhead"><strong>${t('평균 절대 오차', 'Mean absolute error')}</strong><span>mmol/L</span></div>
     <table><thead><tr><th>${t('모형 선택', 'Pick model')}</th><th>${t('전체', 'All')}</th><th>0–60′</th><th>60–120′</th></tr></thead><tbody>
     ${Object.entries(lab.variants)
       .map(
         ([key, label]) =>
           `<tr id="nr-row-${key}"><th scope="row">${button('variant-' + key, label)}</th><td></td><td></td><td></td></tr>`,
       )
       .join('')}
     </tbody></table>
     <div class="nr-line"><span id="nr-params"></span>${button('study-csv', 'CSV', t('관측과 추정 저장', 'Save readings and estimates'))}</div>
     <p class="nr-note">${t('아래 두 행은 반응 속도와 크기를 분리해 본 추가 분석입니다. 2017년 정상 체중 집단의 평균에만 맞췄고, 관측은 논문 도표를 읽은 근삿값입니다.', 'Last two rows exchange fitted gains to isolate timing. Training used the 2017 lean mean alone. Observations are approximate readings from published figures.')}</p>
     <p class="nr-note" id="nr-study-id"></p>
     ${S.WorldView.research(t, 'brain')}
     <p class="nr-note">${t('임상적으로 검증된 개인 예측은 아닙니다.', 'No validation for individual predictions.')}</p>
   </section>`;
  }
  function atlas(t) {
    return `<section id="nr-anatomy">
  <div class="nr-subhead"><strong>MNI152</strong><span>2009c Asym · RAS+</span></div>
  <div id="nr-coordinates">${Array.from('XYZ', (k, i) => `<label>${k}<input type="number" id="nr-x${i}" aria-label="${k} mm" min="${S.NeuroMRI.origin[i]}" max="${S.NeuroMRI.last[i]}" step="1"></label>`).join('')}<span>mm</span></div>
  <div class="nr-info" id="nr-values"></div>
  <div id="nr-support"></div>
  <p>${t('확률 지도는 각각 16단계로 압축해 합이 1과 다를 수 있습니다. 표면은 0.5가 되는 경계입니다. T1 밝기는 표시용이고, 전체 표면의 경계는 150.5입니다.', 'The three maps use 16 levels each and need not sum to one. Their surface threshold is 0.5. T1 brightness is a display code with an illustrative 150.5 contour.')}</p>
  <div class="nr-subhead"><strong>${t('후두엽 예시', 'Occipital guide')}</strong><span>30 × 20 × 30 mm</span></div>
  <p>${t('금색 상자는 자기공명분광법으로 포도당 변화를 측정한 영역의 크기를 보여 줍니다. 중심은 예시로 정한 (0, −82, 13) mm입니다. 원 연구에서 이 좌표를 제공하지 않았습니다.', 'The gold box shows the size of the spectroscopy volume. Its centre (0, −82, 13) mm is illustrative. Registration to this template was unavailable.')}</p>
  <p class="nr-warning">${t('이 영상은 여러 사람의 뇌를 정렬한 표준 구조입니다. 포도당이나 개인의 건강 상태를 읽을 수 없습니다.', 'This reference averages aligned brains. It gives no glucose measurements or personal health readings.')}</p>
  <details><summary>${t('이동과 방향', 'Navigation and orientation')}</summary>
  <p>${t('3D에서 끌어 돌리고, 두 손가락 또는 휠로 확대하세요. 두 손가락 또는 Shift와 끌기로 이동합니다. 표면을 누르면 세 단면이 함께 움직입니다.', 'Drag in 3D to orbit. Pinch or scroll to zoom. Pan with two fingers or Shift and drag. Pick the surface to move all three planes.')}</p>
  <p>${t('단면은 끌어서 위치를 바꾸고 휠로 한 장씩 넘깁니다. 방향키로 위치를 바꾸고 Page Up과 Page Down으로 이동합니다. Enter로 크게 봅니다.', 'Drag in a section or use arrow keys to select a point. Wheel or Page Up and Page Down step through slices. Press Enter to enlarge.')}</p>
  <p>${t('X는 오른쪽(R), Y는 앞(A), Z는 위(S)로 증가합니다. 반대는 왼쪽(L), 뒤(P), 아래(I)입니다.', 'X increases rightward (R), Y anteriorly (A) and Z superiorly (S). Opposites are left (L), posterior (P) and inferior (I).')}</p></details>
  <p class="nr-note" id="nr-engine"></p>
  <p class="nr-note">MNI152NLin2009cAsym · TemplateFlow<br>Copyright (C) 1993-2004 Louis Collins, McConnell Brain Imaging Centre, Montreal Neurological Institute, McGill University.</p>
  </section>`;
  }
  function markup({ t }) {
    const lab = labels(t);
    return `<article id="w-brain">
   ${stage(t, lab)}
   <div class="nr-inspect">
    <div class="nr-tabs">${button('day', t('내 하루', 'My day'))}${button('study', t('연구 비교', 'Studies'))}${button('anatomy', t('조직 정보', 'Anatomy'))}${button('motor', t('운동 ↗', 'Motor ↗'), t('움직임과 fMRI 지도', 'Movement and fMRI maps'))}</div>
    <div class="nr-scroll">
     ${day(t)}${study(t, lab)}${atlas(t)}
    </div>
   </div>
  </article>`;
  }
  S.NeuroMarkup = Object.freeze({ labels, markup });
})(globalThis.HWMStudio);
