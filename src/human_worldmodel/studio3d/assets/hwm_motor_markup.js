(function (S) {
  'use strict';
  const M = S.MotorMaps;
  const names = (t) =>
    t(
      ['왼손', '오른손', '왼발', '오른발', '혀'],
      ['Left hand', 'Right hand', 'Left foot', 'Right foot', 'Tongue'],
    );
  const titles = (t) => t(['시상면', '관상면', '수평면', '3D'], ['Sagittal', 'Coronal', 'Axial', '3D']);
  const btn = (id, content, title = '', attr = '') =>
    `<button type="button" data-mx="${id}" ${title ? 'title="' + title + '" aria-label="' + title + '"' : ''} ${attr}>${content}</button>`;
  const swatch = (i) => `<i class="mx-dot" style="--c:${M.colors[i]}"></i>`;
  function validation(t) {
    const a = S.MotorData.test,
      b = S.MotorRepeat;
    const methods = ['peak', 'region', 'full'];
    const words = t(['최고점 한 곳', '영역 평균', '전체 상관'], ['One peak', 'Region mean', 'Correlation']);
    const hit = (k, set) => a.confusion[set][k].reduce((sum, row, i) => sum + row[i], 0);
    return `<article class="mx-data" id="mx-validation" hidden>
 <div class="mx-heading"><strong>${t('사람을 바꿔도 구별될까?', 'Do the patterns transfer?')}</strong></div>
 <p>${t('미리 계산된 운동 과제의 통계 지도로 동작 이름을 구별합니다. 순간 동작이나 의도는 추정할 수 없습니다.', 'Identify the task from a processed contrast map. These scores cannot predict movement or intention in real time.')}</p>
 <table><caption>IBC · ${t('한 명씩 제외한 12명', '12 held-out people')}</caption>
 <thead><tr><th>${t('방법', 'Method')}</th><th>${t('원본', 'Original')}</th><th>${t('좌우 반전', 'Reflected')}</th></tr></thead>
 <tbody>${methods.map((k, i) => `<tr><th>${words[i]}</th><td>${hit(k, 'original')} / 60</td><td>${hit(k, 'reflected')} / 60</td></tr>`).join('')}</tbody></table>
 <p>${t('각 회차에 11명으로 학습하고 남은 한 명의 손·발·혀 지도 5개를 분류했습니다. 영역 평균은 영상을 좌우로 뒤집으면 손발의 좌우 48건이 모두 바뀌었습니다.', 'Train on 11 people and identify five maps from the twelfth. Mirroring the query switched sides on all 48 hand and foot maps with regional averaging.')}</p>
 <table><caption>ds000114 · ${t('다른 10명, 두 번 방문', '10 other people, two visits')}</caption>
 <thead><tr><th>${t('방법', 'Method')}</th><th>${t('전체 정답', 'Correct')}</th><th>${t('4회 정답', 'All four')}</th></tr></thead>
 <tbody>${methods.map((k, i) => `<tr><th>${words[i]}</th><td>${b.scores[k].correct} / 40</td><td>${b.scores[k].allFour} / 10</td></tr>`).join('')}</tbody></table>
 <p>${t('손가락과 발만 비교했습니다. 두 과제에서 모두 틀린 사례가 한 사람의 첫 방문에 몰려 있어 방법 간 우열을 단정하기 어렵습니다.', 'Finger versus foot only. Both peak errors came from a single first visit. The sample provides little evidence for ranking the methods.')}</p>
 <details><summary>${t('계산 조건과 한계', 'Analysis and limitations')}</summary>
 <p>${t('검증에 쓴 영역은 학습 집단의 중앙값 Z가 2 이상인 위치입니다. 왼쪽 표시 기준을 바꿔도 검증 결과는 그대로입니다. 전체 지도를 먼저 살펴본 뒤 설계한 탐색적 검증입니다.', 'Regions include cells with training median Z ≥ 2. Changing the display threshold does not retrain the models. The exploratory design follows a look at the pooled maps.')}</p>
 <p>${t('두 번째 연구는 좌우 점수를 평균했습니다. 격자와 기준 영상이 달라 같은 좌표가 같은 조직을 뜻하지 않습니다. 방문과 과제는 서로 독립적이지 않습니다.', 'The second study averages left and right scores. Matching millimetres across grids cannot guarantee tissue alignment. Visits and tasks are dependent.')}</p>
 </details>
 <div class="mx-actions">${btn('results', 'JSON', t('두 연구의 집단 검증 결과 저장', 'Download both aggregate evaluations'))}</div>
 ${S.WorldView.research(t, 'motor')}
 </article>`;
  }
  function markup({ t }) {
    const tasks = names(t),
      panels = titles(t);
    const icon = (key, size = 14) => S.WorldView.icon(key, size);
    return `<section id="w-motor" data-ready="false">
  <header class="mx-top">
   ${btn('mri', icon('left') + ' MRI', t('뇌 MRI와 포도당 반응 열기', 'Open brain MRI and glucose'))}
   <div class="mx-choices" role="group" aria-label="${t('고를 움직임', 'Movement task')}">${tasks.map((n, i) => btn('t' + i, swatch(i) + '<span>' + n + '</span>', n)).join('')}</div>
   ${btn('pair', icon('pair', 15) + '<span>' + t('양쪽 비교', 'Both sides') + '</span>', t('좌우 지도를 함께 보기', 'Show the two sides together'))}
  </header>
  <div class="mx-visual">
   <div class="mx-body">
    <strong>${t('동작 부위', 'Body site')}</strong>
    <div class="mx-person"><div id="mx-atlas" aria-hidden="true"></div>
    ${tasks.map((n, i) => btn('b' + i, '<i></i>', n, 'class="mx-site" hidden style="--c:' + M.colors[i] + '"')).join('')}
    </div>
    <small>${t('정면 · 신체 기준', 'Front · anatomical')}</small>
   </div>
   <div class="mx-map">
   <div class="mx-mosaic"><small id="mx-legend"></small>${panels
     .map(
       (n, i) => `<div class="mx-tile${i === 3 ? ' mx-main' : ''}" data-index="${i}">
   <canvas tabindex="0" aria-label="${n + ' · ' + (i === 3 ? t('드래그 또는 방향키로 회전, 누르면 위치 선택', 'Drag or use arrows to rotate. Click to probe.') : t('누르거나 끌어 위치 선택, 방향키로 단면 탐색', 'Drag to probe, use arrows to browse slices'))}"></canvas>
   ${btn('v' + i, n + icon('arrow', 11), t('화면 전환', 'Switch panel') + ' · ' + n, 'class="mx-tag"')}
   ${i === 3 ? `<div class="mx-zoom">${btn('plus', '+', t('확대', 'Zoom in'))}${btn('minus', '−', t('축소', 'Zoom out'))}${btn('home', icon('focus'), t('시점 초기화', 'Reset camera'))}</div><div class="mx-loader" id="mx-loader" role="status">${t('운동 지도 여는 중', 'Opening motor maps')}</div>` : ''}
   </div>`,
     )
     .join('')}</div>
   <div class="mx-caption"><span id="mx-orientation"></span><div class="mx-orbit">${btn('back', t('뒤', 'Back'))}${btn('top', t('위', 'Top'))}${btn('left', t('왼쪽', 'Left'))}${btn('right', t('오른쪽', 'Right'))}${btn('reference', t('표준 MRI', 'T1'), t('다른 집단의 표준 MRI로 위치 참고', 'Orientation with a different group’s T1 template'))}${btn('shell', t('공통 범위', 'Coverage'), t('12명 모두에게 자료가 있는 범위', 'Shared support across all 12 participants'))}</div></div>
   <div class="mx-location">
    <select aria-label="${t('단면 방향', 'Slice axis')}" id="mx-axis">${panels
      .slice(0, 3)
      .map((n, i) => `<option value="${i}">${n}</option>`)
      .join('')}</select>
    ${btn('prev', '−', t('이전 단면', 'Previous slice'))}
    <input id="mx-slice" type="range" min="0" max="90" step="1" aria-label="${t('단면 위치', 'Slice position')}">
    ${btn('next', '+', t('다음 단면', 'Next slice'))}<output for="mx-slice" id="mx-offset"></output>
   </div>
   </div>
  </div>
  <aside class="mx-side">
   <nav>${btn('map', t('반응 지도', 'Map'))}${btn('study', t('연구 검증', 'Validation'))}${btn('time', '▶ '+t('시간 재생', 'Replay'),t('손가락·발·입술 지시와 뇌 신호', 'Finger, foot and lip cues over time'))}</nav>
   <div class="mx-scroll">
   <article class="mx-data" id="mx-map">
    <div class="mx-heading"><strong id="mx-title"></strong>${btn('peak', icon('targets') + t('최고점', 'Peak'), t('선택한 동작의 최고점으로 이동', 'Go to the selected task peak'))}</div>
    <div id="mx-coords" aria-live="polite"></div>
    <div class="mx-scores"><div><span>${t('중앙값 Z', 'Median Z')}</span><b id="mx-z"></b></div><div><span>Z &gt; 0</span><b id="mx-votes"></b></div><div><span>Z ≥ 2</span><b id="mx-support"></b></div></div>
    <div id="mx-cover" aria-live="polite"></div>
    <section class="mx-bars"><h3>${t('이 위치의 다섯 동작', 'Five tasks at this position')}</h3>${tasks.map((n, i) => btn('r' + i, '<span>' + n + '</span><i><i></i></i><b></b>', n, 'style="--c:' + M.colors[i] + '"')).join('')}</section>
    <section class="mx-filter"><label for="mx-level">${t('표시 기준 · 중앙값 Z', 'Show median Z at least')}<output for="mx-level" id="mx-cutoff">2.00</output></label>
    <input type="range" min="100" max="350" step="25" value="200" id="mx-level">
    <div class="mx-ticks"><span>1.00</span><span>2.00</span><span>3.50</span></div>
    <div id="mx-count"></div></section>
    <p>${t('12명의 동작별 Z 중앙값입니다. 각 과제는 다섯 동작의 평균과 비교했습니다. 지금 몸의 뇌 활동을 측정하거나 예측하지 않습니다.', 'Median of 12 individual Z maps. Each task is compared with the five-task average. These data cannot measure or predict current brain activity.')}</p>
    <p id="mx-caution">${t('표준 MRI는 다른 집단의 MNI 2009c 영상입니다. 위치를 가늠하는 데만 사용하세요. 두 발의 최고점은 이 영상의 뇌 경계 밖에 있습니다.', 'The MNI 2009c T1 is from a different group. Use it for orientation only. Both foot peaks lie outside its mask.')}</p>
    <details><summary>${t('색상과 공통 범위 읽기', 'Colours and coverage')}</summary>
    <p>${t('배경 버튼을 다시 누르면 색점만 남습니다. 같은 색에서 밝을수록 중앙값 Z가 큽니다. 3D에서는 겹친 지점 중 높은 값을 표시합니다. 위치별 수치는 1.00부터 저장했으며 소수 둘째 자리 아래는 버렸습니다.', 'Toggle a background off to see just the points. Within each colour, lighter indicates a higher median Z. The 3D projection shows the largest overlapping value. Values from 1.00 are stored, rounded down to hundredths.')}</p>
    <p>${t('파란 윤곽은 12명 모두에게 값이 있는 범위입니다. 단면의 어두운 파랑은 일부만 포함합니다. MRI 해부 경계와 다릅니다. 표시 기준은 통계적 유의성을 뜻하지 않습니다.', 'Blue outlines shared data coverage. Dim blue in slices shows partial coverage. The boundary differs from MRI anatomy. The threshold is for display only.')}</p></details>
    <div class="mx-actions">${btn('save', icon('down') + ' CSV', t('표시된 격자의 좌표와 값 저장', 'Export visible voxel values and coordinates'))}${btn('png', 'PNG', t('네 방향 지도 저장', 'Save the four views'))}</div>
   </article>
   ${validation(t)}
   <div class="mx-source">IBC · NeuroVault 2138 · CC0<br>1.5 mm · MNI152 · RAS+<br>BodyParts3D · DBCLS · CC BY 4.0</div>
   </div>
  </aside>
 </section>`;
  }
  S.MotorMarkup = Object.freeze({ markup, names, titles });
})(globalThis.HWMStudio);
