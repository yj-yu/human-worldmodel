/* Same clock for the movement illustration, observations and predictions. */
(function (S) {
  'use strict';
  const M = S.MotorSequence;
  const palette = ['#7894ab', '#6de1c4', '#90b8ff', '#ffb36a', '#e98f9e', '#d7abf4'];
  const names = (t) =>
    t(
      ['휴식', '왼손', '오른손', '왼발', '오른발', '혀'],
      ['Rest', 'Left hand', 'Right hand', 'Left foot', 'Right foot', 'Tongue'],
    );
  const targets = (t) =>
    t(
      ['손 − 발', '왼손 − 오른손', '왼발 − 오른발'],
      ['Hands − feet', 'Left − right hand', 'Left − right foot'],
    );
  const btn = (k, caption, title = '', extra = '') =>
    `<button type="button" data-sq="${k}" ${title ? 'title="' + title + '" aria-label="' + title + '"' : ''} ${extra}>${caption}</button>`;
  const opts = (values, labels) =>
    values.map((v, i) => `<option value="${v}">${labels[i]}</option>`).join('');
  const fmt = (v, n = 3) =>
    v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(n).replace(/^-0\.0+$/, '0.' + '0'.repeat(n));
  const badge = (color, label) => `<span class="sq-key" style="--sq-key:${color}">${label}</span>`;
  function evidence(t) {
    const a = M.g,
      shape = M.D.shape;
    const results = [a.frozen.main, a.refit.handFoot, a.refit.leftRightHand, a.refit.leftRightFoot];
    const labels = [t('이전 손 − 발', 'Prior H − F'), ...targets(t)];
    const row = (name, d) =>
      `<tr><th scope="row">${name}</th><td>${fmt(d.quartiles[1], 4)}</td><td>${d.improved} / ${d.people}</td></tr>`;
    const table = (title, rows) =>
      `<table><caption>${title}</caption><thead><tr><th>${t('비교', 'Comparison')}</th><th>${t('오차 감소', 'Gain')} · pp</th><th>${t('개선', 'Better')}</th></tr></thead><tbody>${rows}</tbody></table>`;
    return `<section id="msq-study" hidden>
   <h3>${t('새 사람과 새 시간표에서', 'On new people and schedules')}</h3>
   <p>${t('200개 촬영 중 세 영역의 측정 범위가 비어 있는 한 건을 제외했습니다. 10명의 199개 촬영에서 31개 시간표를 시험했습니다.', 'One of 200 scans lacked coverage in three regions. We tested 31 schedules in 199 scans from ten people.')}</p>
   ${table(t('고정 반응과 학습 필터', 'Fixed response vs learned filter'), results.map((r, i) => row(labels[i], r.paired.fixed)).join(''))}
   <p>${t('양수면 학습 필터의 오차가 더 작습니다. 같은 사람 안에서 RMSE를 뺀 뒤 열 명의 중앙값을 구했습니다.', 'Positive values favour the learned filter. We subtracted RMSE within each person, then took the median across ten people.')}</p>
   <p>${t(
     '첫 행은 기존 계수를 그대로 썼습니다. 입술과 혀를 구별해 혀 동작부터 끝난 뒤 35초까지 제외했습니다. 나머지 세 행은 검사할 사람과 시간표를 모두 뺀 뒤 새 자료로 학습했습니다. 두 실험의 오차를 직접 비교할 수 없습니다.',
     'Row one transfers an earlier model, excluding tongue cues and 35 s after each because the earlier study used lips. The other rows refit after excluding both the person and the schedule. The frame sets differ.',
   )}</p>
   ${table(
     t('좌우 손 차이 · 후속 탐색', 'Hand laterality · follow-up'),
     row(t('지연·폭 조정', 'Delay and width'), shape.main.paired.flexible) +
       row(t('측정 범위 ≥75%', 'Coverage ≥75%'), shape.atLeastThreeQuarters.paired.flexible) +
       row(t('좌우 대칭 모델', 'Signed input'), shape.main.paired.symmetric),
   )}
   <p>${t(
     '지연과 폭을 조정한 후에도 학습 필터는 열 명 모두에서 개선됐습니다. 좌우를 반대 부호로 입력한 작은 모델은 9명에서 소폭 앞섰습니다. 같은 자료로 탐색한 보조 결과입니다.',
     'All ten gained over a flexible response. A smaller model using opposite signs for the hands led by a small margin in nine. This secondary analysis reuses the same data.',
   )}</p>
   ${btn('audit', t('전체 검증 결과 저장', 'Save all results'))}
   ${S.WorldView.research(t, 'sequence')}
 </section>`;
  }
  function markup({ t }) {
    const cues = names(t),
      icon = (k) => S.WorldView.icon(k, 14);
    const blocks = M.D.schedules;
    return `<section id="w-motor-sequence">
 <div class="sq-bar">
  ${btn('time', icon('left') + t('이전 실험', 'Earlier task'))}
  <div class="sq-switch">
   ${btn('replay', t('실험 재생', 'Replay'))}${btn('edit', t('동작 편집', 'Edit cues'))}${btn('study', t('검증', 'Study'))}
  </div>
  <div class="sq-save">${btn('csv', 'CSV', t('시계열 저장', 'Save time series'))}${btn('model', t('모델', 'Model'), t('학습 계수와 집계 저장', 'Save weights and pooled matrices'))}</div>
 </div>
 <div class="sq-views">
  <div class="sq-map">
   <span>${t('동작 부위', 'Body')}</span>
   <div id="msq-whole"></div>
   ${cues
     .slice(1)
     .map((name, i) =>
       btn('body' + (i + 1), '', name, 'class="sq-pin" style="--pin:' + palette[i + 1] + '" hidden'),
     )
     .join('')}
   ${btn('auto', t('따라가기', 'Follow'))}
  </div>
  <div class="sq-view sq-limb">
   <div id="msq-pose" class="sq-viewport" tabindex="0" role="img" aria-label="${t('동작 예시 · 드래그로 회전', 'Motion illustration · drag to rotate')}"><div id="msq-part"></div></div>
   <div class="sq-tag"><b id="msq-cue"></b><span id="msq-repeat"></span></div>
   ${btn('home', icon('targets'), t('동작 시점 초기화', 'Reset limb camera'), 'class="sq-reset"')}
   <div class="sq-layers">
    ${['skin', 'deep', 'bone', 'blood'].map((key, i) => btn(key, t(['피부', '근육', '골격', '혈관'], ['Skin', 'Muscle', 'Bone', 'Vessels'])[i])).join('')}
   </div>
   <div class="sq-hint" id="msq-pick"></div>
  </div>
  <div class="sq-view sq-brain">
   <canvas id="msq-brain" class="sq-viewport" tabindex="0" role="img" aria-label="${t('네 영역의 평균 신호 · 드래그로 회전', 'Four regional signals · drag to rotate')}"></canvas>
   <div class="sq-tag"><b id="msq-mapTitle"></b><span id="msq-mapDetail"></span></div>
   ${btn('reset', icon('targets'), t('뇌 시점 초기화', 'Reset brain camera'), 'class="sq-reset"')}
   <div class="sq-scale"><span>−1%</span><i></i><span>+1%</span></div>
   <div class="sq-switch sq-source">${btn('actual', t('관측', 'Observed'))}${btn('predict', t('예측', 'Predicted'))}</div>
   <div id="msq-gap" hidden></div>
  </div>
  <div id="msq-loading" role="status">${t('동작과 뇌 표면을 준비하고 있습니다', 'Preparing motion and brain surfaces')}</div>
 </div>
 <div class="sq-trace">
   <div class="sq-topline">
    <select id="msq-target" aria-label="${t('비교할 신호', 'Signal contrast')}">${opts([4, 5, 6], targets(t))}</select>
    <div class="sq-legend"><span id="msq-real-key"></span><span id="msq-est-key"></span></div>
    <strong id="msq-read"></strong>
   </div>
   <canvas id="msq-plot" role="img" aria-label="${t('동작 지시와 뇌 신호의 차이', 'Cue schedule and signal contrast')}"></canvas>
   <div class="sq-blocks">${cues
     .slice(1)
     .map((c, i) => badge(palette[i + 1], c))
     .join('')}</div>
   <div class="sq-clock">
    ${btn('play', '▶', t('재생', 'Play'))}${btn('prev', '‹', t('이전 지시', 'Previous cue'))}${btn('next', '›', t('다음 지시', 'Next cue'))}
    <output id="msq-clock"></output>
    <input id="msq-cursor" type="range" min="0" max="2287" step="1" value="181" aria-label="${t('실험 시각', 'Experiment clock')}">
    <select id="msq-rate" aria-label="${t('재생 속도', 'Speed')}">${opts([0.25, 0.5, 1, 2, 5, 10], ['0.25×', '0.5×', '1×', '2×', '5×', '10×'])}</select>
   </div>
 </div>
 <aside class="sq-side" aria-label="${t('운동 실험 설정', 'Motion controls')}">
  <label class="sq-field">${t('기준 시간표', 'Reference')}
  <select id="msq-order">${opts(
    blocks.map((_, i) => i),
    blocks.map(
      (d, i) =>
        String(i + 1).padStart(2, '0') +
        '  ·  ' +
        d.people +
        t('명', ' people') +
        '  ·  ' +
        d.runs +
        t('회', ' runs'),
    ),
  )}</select></label>
  <section id="msq-edit" hidden>
   <label for="msq-text">${t('움직임을 적어 보세요', 'Write a movement sequence')}</label>
   <textarea id="msq-text" rows="3" maxlength="1000" spellcheck="false" dir="auto"></textarea>
   <div class="sq-row">
    ${btn('apply', t('적용', 'Apply'), '', 'class="sq-main"')}${btn('mirror', t('좌우 반전', 'Mirror'))}${btn('copy', t('기준 복사', 'Copy cues'))}${btn('example', t('예시', 'Example'))}
   </div>
   <output id="msq-note" role="status"></output>
   <p>${t(
     '횟수 또는 초 단위로 입력합니다. 각 동작은 준비 2.2초를 포함하며 한 번에 1.1초씩 움직입니다. 나머지 시간은 휴식입니다.',
     'Use repetitions or seconds. Each movement block starts with 2.2 s of preparation. Each repetition takes 1.1 s. Remaining time is rest.',
   )}</p>
   <label class="sq-field">${t('모의 모델', 'Simulator')}
    <select id="msq-method">${opts(M.methods, t(['동작 이력 학습', '고정 반응', '현재 지시만', '좌우 통합', '이전 실험 계수'], ['Learned history', 'Fixed response', 'Current cue', 'Sides pooled', 'Prior study']))}</select>
   </label>
   <div class="sq-row" id="msq-train">
    <label>λ <select id="msq-alpha">${opts(M.penalties, M.penalties)}</select></label>
    ${btn('fit', t('이 기기에서 재학습', 'Refit locally'))}
   </div>
   <output id="msq-fit" role="status"></output>
  </section>
  <div id="msq-replay">
   <label class="sq-field">${t('검사 모델', 'Holdout')}
    <select id="msq-filter">${opts(['learned', 'fixed'], t(['동작 이력 학습', '고정 반응'], ['Learned history', 'Fixed response']))}</select>
   </label>
  </div>
  ${evidence(t)}
  <section id="msq-detail">
   <h3 id="msq-title"></h3>
   <div class="sq-stats">
    <div><label id="msq-first"></label><strong id="msq-a"></strong></div>
    <div><label id="msq-second"></label><strong id="msq-b"></strong></div>
   </div>
   <p id="msq-support"></p>
   <div class="sq-head"><b>${t('운동 영역', 'Motor regions')}</b><span id="msq-fieldLabel"></span></div>
   <div id="msq-areas">
    ${cues
      .slice(1, 5)
      .map((name, i) => btn('area' + i, '<span>' + name + '</span><b id="msq-value' + i + '"></b>'))
      .join('')}
   </div>
   <p id="msq-explain"></p>
   <div class="sq-head"><b>${t('최근 지시', 'Recent cues')}</b><span>${t('과거 → 현재', 'Past → now')}</span></div>
   <div id="msq-history">${Array.from({ length: M.T.window }, (_, i) => btn('lag' + i, '')).join('')}</div>
   <p id="msq-count"></p>
   <p id="msq-signed" hidden></p>
  </section>
  <details><summary>${t('자료와 표시 방법', 'Data and display')}</summary>
   <p>${t(
     'Midnight Scan Club 1.0.3의 뇌 기능 MRI를 2.2초 간격으로 표시합니다. 같은 사람이 반복한 촬영은 먼저 개인 안에서 합쳤습니다. 밝은 띠는 관측의 중간 50%입니다. 5명 미만인 시점은 비워 둡니다.',
     'Functional MRI from Midnight Scan Club 1.0.3, every 2.2 s. Repeat scans are combined within person first. The band is the middle 50% of observations. Points with fewer than five people are blank.',
   )}</p>
   <p>${t(
     '뇌 위 색은 독립 자료 IBC에서 정한 네 영역 각각의 평균 신호 변화율입니다. 왼손은 왼손 과제를 뜻합니다. 뇌의 좌우를 지칭하지 않습니다. 혀 영역의 측정값은 없습니다.',
     'Colour shows mean signal change in each of four IBC regions. Left hand names the task, regardless of brain hemisphere. There is no tongue readout.',
   )}</p>
   <p>${t(
     '3D 동작은 지시에 맞춘 예시입니다. 손은 별도의 CeTI-Age B6 장갑 자료를 한 주기에 맞춰 재생하며 왼손은 반사합니다. 발가락과 혀는 모형입니다. 동작을 촬영한 영상이나 개인의 건강 평가로 해석할 수 없습니다.',
     'The poses illustrate the cues. A separate CeTI-Age B6 glove trajectory is scaled to the cycle and mirrored for the left hand. Toe and tongue motion is schematic. These illustrations cannot establish what the participants did or assess health.',
   )}</p>
   ${btn('atlas', t('기준 운동 지도 열기', 'Open motor atlas'))}
  </details>
 </aside>
 </section>`;
  }
  S.MotorSequenceMarkup = Object.freeze({ markup, names, targets, fmt, palette, badge });
})(globalThis.HWMStudio);
