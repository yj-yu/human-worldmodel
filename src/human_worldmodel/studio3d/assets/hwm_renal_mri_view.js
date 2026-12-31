/* Bilingual renal pulse experiment. No participant files are bundled. */
(function (S) {
  'use strict';
  const M = S.RenalMRI,
    D = S.RenalMRIData;
  const btn = (id, content, attrs = '') => `<button type="button" id="rm-${id}" ${attrs}>${content}</button>`;
  const group = (k, pairs) =>
    `<div class="rm-group">${Object.entries(pairs)
      .map(([id, label]) => `<button type="button" data-rm-${k}="${id}">${label}</button>`)
      .join('')}</div>`;
  const opt = (names) =>
    Object.entries(names)
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join('');
  const field = (k, name, unit) => {
    const [a, b] = M.limits[k];
    return `<label><span>${name}</span><span class="rm-field"><input type="number" step="any" min="${a}" max="${b}" id="rm-${k}" title="${a}–${b} ${unit}" inputmode="decimal" autocomplete="off"><small>${unit}</small></span></label>`;
  };
  const stat = (id, name, cls = '') =>
    `<div class="rm-stat ${cls}"><span>${name}</span><strong id="rm-${id}"></strong><small id="rm-${id}-note"></small></div>`;
  const tabNames = (t) => ({
    compare: t('속도 비교', 'Velocity'),
    input: t('입력 보정', 'First scan'),
    physics: t('혈관망', 'Network'),
    study: t('검증', 'Evidence'),
  });
  const methods = (t) => ({
    shrink: t('반대쪽으로 보정', 'Opposite artery'),
    mean: t('평균만', 'Mean only'),
    copy: t('입력 그대로', 'Copy input'),
    split: t('높이와 모양 분리', 'Level & shape'),
  });
  const networks = (t) => ({
    target: t('평균 유량·면적 맞춤', 'Mean flow & area'),
    cmr: t('기본 혈관망', 'Original model'),
    ultrasound: t('초음파 시점만 적용', 'Ultrasound timing'),
    constrained: t('파형 학습 · 6,075개 조합', 'Waveform fit · 6,075 choices'),
    custom: t('직접 설정', 'Custom'),
  });
  function stage(t) {
    const clock = t('심전도 R파 이후 시간(ms)', 'Time after ECG R-wave in ms');
    const reset = t('시점 복원', 'Reset view');
    return `<section class="rm-panel" id="rm-visual">
   <div class="rm-row">
    <div><small id="rm-probe"></small><h3 id="rm-readout"><b id="rm-v"></b> mm/s</h3></div>
    <div class="rm-flex">${group('trace', { model: t('예측', 'Forecast'), network: t('혈관망', 'Network') })}${btn('home', S.WorldView.icon('undo', 15), `title="${reset}" aria-label="${reset}"`)}</div>
   </div>
   <div id="rm-stage" tabindex="0" role="img" aria-label="${t('신동맥 3D. 드래그나 방향키로 회전, Home으로 복원', 'Renal artery 3D. Drag or use arrows to orbit. Home resets.')}">
    <canvas id="rm-solid"></canvas><canvas id="rm-motion"></canvas>
    <div id="rm-body" hidden></div><span id="rm-pin" hidden></span>
   </div>
   ${group('layer', { section: t('절개', 'Section'), renal: t('신장', 'Kidneys'), trunk: t('심장·신장', 'Heart & kidney'), body: t('전신', 'Body') })}
   <label class="rm-slider"><span id="rm-angle-title"></span><input id="rm-angle" type="range" min="40" max="179"><b id="rm-angle-value"></b></label>
   <small id="rm-key"></small>
   <div class="rm-line"></div>
   <div class="rm-row">
     <div class="rm-flex">${btn('play', t('재생', 'Play'), 'class="rm-main"')}
     <select id="rm-playback" aria-label="${t('재생 속도', 'Playback speed')}"><option value=".025">1/40 ×</option><option value=".05" selected>1/20 ×</option><option value=".125">1/8 ×</option><option value=".25">1/4 ×</option></select></div>
     <strong id="rm-clock"></strong>
   </div>
   <input id="rm-time" type="range" min="50" max="650" step="1" aria-label="${clock}">
   <div class="rm-flex rm-skips">
     ${btn('start', '50 ms')}${btn('forecast-peak', t('예측 정점', 'Forecast peak'))}${btn('net-peak', t('혈관망 정점', 'Network peak'))}${btn('end', '650 ms')}
   </div>
  </section>`;
  }
  function compare(t) {
    return `<section class="rm-panel" id="rm-compare">
   <div class="rm-row"><div><h3>${t('단면 평균 유속', 'Cross-sectional velocity')}</h3><small id="rm-origin"></small></div>
    <select id="rm-method" aria-label="${t('예측 방법', 'Prediction method')}">${opt(methods(t))}</select></div>
   <div class="rm-3">
    ${stat('estimate', t('예측', 'Forecast'), 'rm-teal')}
    ${stat('avg', t('MRI 평균', 'MRI mean'), 'rm-pale')}
    ${stat('calc', t('혈관망', 'Network'), 'rm-gold')}
   </div>
   <div class="rm-row"><small>mm/s</small><small>${t('◆ 구간 최댓값 · 그래프를 누르면 이동', '◆ Window peak · Tap to seek')}</small></div>
   <div id="rm-graph" tabindex="0" role="slider" aria-label="${t('파형 시간(ms)', 'Waveform time (ms)')}" aria-valuemin="50" aria-valuemax="650" aria-valuenow="50"></div>
   <div class="rm-row">
     <small>${t('심전도 R파 이후 (ms)', 'After ECG R-wave (ms)')}</small>
     ${btn('overlay', t('반대쪽 입력', 'First scan'), 'class="rm-blue"')}<small class="rm-pink" id="rm-repeat" hidden></small>
   </div>
   <div class="rm-line"></div>
   <div class="rm-row"><h3 id="rm-contrast"></h3><small id="rm-net-title"></small></div>
   <p id="rm-interpret"></p>
   <p id="rm-truth" hidden></p>
   <div class="rm-row"><div class="rm-flex">${btn('change', t('입력 바꾸기', 'Edit input'))}${btn('tune', t('유량 바꾸기', 'Adjust flow'))}</div>
    ${btn('csv', t('비교 CSV', 'Compare CSV'))}</div>
  </section>`;
  }
  function input(t) {
    return `<section class="rm-panel" id="rm-input" hidden>
   <div class="rm-row"><h3 id="rm-source"></h3>${btn('clear', t('예시로 복원', 'Reset example'))}</div>
   <p id="rm-which"></p>
   <div class="rm-box" id="rm-example">
     <label class="rm-slider"><span>${t('첫 측정 평균 대비', 'Relative to mean')}</span><input id="rm-gain" type="range" min="65" max="135" step="1"><b id="rm-gain-v"></b></label>
     <label class="rm-slider"><span>${t('150 ms 부근 변화', 'Near 150 ms')}</span><input id="rm-bump" type="range" min="-90" max="90" step="1"><b id="rm-bump-v"></b></label>
     <small>${t('반대쪽 첫 측정의 집단 평균에서 만든 합성 예시입니다. 두 번째 조절값은 mm/s입니다.', 'A synthetic first scan derived from the opposite-side mean. The second control adds a bump in mm/s.')}</small>
   </div>
   <div class="rm-row"><h3>${t('파형 CSV 불러오기', 'Import waveform CSV')}</h3>${btn('template', t('예시 CSV', 'Sample CSV'))}</div>
   <code id="rm-column"></code>
   <p>${t('마지막 열은 선택입니다. 목표 동맥의 두 번째 측정을 넣으면 예측이 끝난 뒤 채점합니다. 50~650 ms 구간을 50 ms 이하 간격으로 포함하세요.', 'The last column is optional. The repeat scan on the target side is used only to score completed forecasts. Cover 50–650 ms with gaps no longer than 50 ms.')}</p>
   <div class="rm-row">${btn('load', t('파일 선택', 'Choose file'))}<input type="file" id="rm-file" accept=".csv,text/csv" hidden><small>${t('이 창에서만 사용 · 최대 256 KiB', 'In memory only · Up to 256 KiB')}</small></div>
   <div id="rm-message" role="status"></div>
   <div id="rm-results" hidden></div>
   <div class="rm-row"><small id="rm-summary"></small>${btn('compare-in', t('파형 비교', 'Compare waves'), 'class="rm-main"')}</div>
  </section>`;
  }
  function physics(t) {
    return `<section class="rm-panel" id="rm-physics" hidden>
    <div class="rm-row"><h3>${t('55개 동맥 구간', '55 arterial segments')}</h3>
     <select id="rm-net" aria-label="${t('혈관망 설정', 'Network model')}">${opt(networks(t))}</select></div>
    <div class="rm-3">
     ${stat('instant', t('순간 유량', 'Instant flow'), 'rm-gold')}
     ${stat('supply', t('한쪽 평균', 'One side'))}
     ${stat('output', t('심박출량', 'Output'))}
    </div>
    <small id="rm-description"></small>
    <div class="rm-row"><h3>${t('입력값 변경', 'Set parameters')}</h3>${btn('world', t('현재 몸의 심박·박출량', 'Use pulse & stroke from day'))}</div>
    <small id="rm-current"></small>
    <div id="rm-fields" class="rm-3">
    ${field('width', t('내경', 'Diameter'), 'mm')}${field('fraction', t('양쪽 유량비', 'Renal share'), '%')}${field('speed', t('맥파 속도', 'Wave speed'), '×')}
    ${field('rate', t('심박수', 'Heart rate'), 'bpm')}${field('volume', t('1회 박출량', 'Stroke vol.'), 'mL')}${field('power', t('파형 지수', 'Exponent'), '')}
    ${field('open', t('박출 시작', 'Opening'), 'ms')}${field('peak', t('정점', 'Peak'), 'ms')}${field('close', t('종료', 'Closure'), 'ms')}
    </div>
    <small id="rm-times"></small>
    <div id="rm-err" role="alert"></div>
    <div class="rm-row">
     <div class="rm-flex">${btn('apply', t('다시 계산', 'Recalculate'), 'class="rm-main"')}${btn('revert', t('원복', 'Restore'))}</div>
     ${btn('compare-net', t('파형 비교', 'Compare waves'))}
    </div>
  </section>`;
  }
  const scoreTable = (t, rows) =>
    `<table><thead><tr><th>${t('방법', 'Method')}</th><th>${t('유속', 'Velocity')}<br>mm/s</th><th>${t('정점 시각', 'Peak time')}<br>ms</th></tr></thead><tbody>${rows.map(([name, stats, featured]) => `<tr${featured ? ' class="rm-teal"' : ''}><td>${name}</td><td>${stats.mae.toFixed(2)}</td><td>${Number(stats.peakTimeMAE.toFixed(1))}</td></tr>`).join('')}</tbody></table>`;
  function study(t) {
    const m = methods(t),
      c = D.cross,
      n = D.network,
      f = D.fixed;
    return `<div id="rm-study" class="rm-split" hidden>
   <section class="rm-panel">
    <h3>${t('한쪽을 알면 반대쪽도 예측할 수 있을까?', 'Can one artery predict the other?')}</h3>
    <p>${t('건강한 성인 10명의 첫 촬영과 약 30분 뒤 재촬영을 비교했습니다. 오류가 있던 왼쪽 재촬영 1개를 뺐습니다. 한 사람의 양쪽을 모두 빼고 학습한 뒤, 그 사람의 반대쪽 첫 파형으로 목표 쪽 재촬영을 예측했습니다.', 'Ten healthy adults returned for a second scan about 30 min later. One repeat left acquisition was excluded for a trigger error. Both sides of one person were held out at a time. The first scan of the opposite artery was available at prediction.')}</p>
    <small>${t('19개 동맥 · 개인별 평균 절대 오차를 10명에 걸쳐 평균', '19 arteries · Mean of 10 participant absolute errors')}</small>
    ${scoreTable(t, [
      [m.mean, c.mean],
      [m.copy, c.copy],
      [m.shrink, c.shrink, true],
      [m.split, c.split],
      [t('선형 커널 릿지', 'Linear kernel ridge'), c.linear],
      [t('가우스 커널 릿지', 'Gaussian kernel ridge'), c.gaussian],
    ])}
    <p>${t('반대쪽 첫 측정과 그쪽 평균의 차이에 가중치를 곱해 목표 쪽 평균에 더합니다. 화면은 전체 자료에서 학습한 가중치', 'The forecast adds a weighted first-scan deviation from the opposite mean to the target mean. The demo uses the all-person weight')} <strong>${D.weight.toFixed(3)}</strong>${t('을 씁니다. 표는 매번 다시 학습한 결과입니다.', ' and the table uses per-fold refits.')}</p>
    <p>${t('10명 중 8명에서 평균보다 오차가 작았습니다. 도표의 색 판독 기준이나 시간 간격을 바꾸면 7명이 되기도 합니다. 외부 집단에서는 아직 검증하지 못했습니다.', 'Eight of ten improved over the mean. Changing the digitization threshold or time grid can reduce that to seven. External performance remains unknown.')}</p>
    ${btn('download', t('집단 평균과 모델 JSON', 'Aggregate curves & model JSON'))}
   </section>
   <section class="rm-panel">
    <h3>${t('평균 유량을 맞춰도 정점은 늦습니다', 'Matching mean flow still gives a late peak')}</h3>
    <p>${t('10명의 평균 유량과 유속에서 계산한 내경과 저항을 썼습니다. 같은 자료로 맞춘 아래 두 줄은 일치도 점검용입니다.', 'Reference diameter and resistance use the published group means. The two fixed comparisons below describe agreement on that cohort.')}</p>
    ${scoreTable(t, [
      [t('기본 혈관망', 'Original network'), f.cmr],
      [t('평균 맞춤 + 초음파 시점', 'Group match + ultrasound timing'), f.target],
    ])}
    <small>${t('별도 실험 · 남은 9명에서 매번 설정을 다시 선택', 'Separate experiment · Parameters selected on the other nine')}</small>
    ${scoreTable(t, [
      [t('내경·유량비 25개', '25 diameter / share choices'), n.geometry],
      [t('시점 포함 6,075개', '6,075 including timing'), n.constrained],
    ])}
    <p>${t('시점까지 학습한 뒤에도 10명 중 1명만 집단 평균보다 나았습니다. 측정 속도를 신장 여과량·요당으로 변환하지 않습니다.', 'Even after fitting timing, just one of ten improved over the mean waveform. The velocity trace cannot determine filtration or urine glucose.')}</p>
    <div class="rm-line"></div>
    <small>${t('MRI는 원영상이 아니라 논문 그림 3의 곡선을 읽어 10 ms 간격으로 보간했습니다. 50~650 ms 구간은 한 박동의 일부입니다.', 'We digitized the curves in Figure 3 and interpolated at 10 ms. The 50–650 ms window covers part of a beat. Raw MRI scans were unavailable.')}</small>
    <small>Keegan et al. (2015) · CC BY 4.0 · DOI ${D.sources[0]}<br>Sørensen et al. (2018) · CC BY 4.0 · DOI ${D.sources[1]}<br>BodyParts3D v4.0 · DBCLS · CC BY 4.0</small>
   </section>
  </div>`;
  }
  function markup({ t }) {
    return `<div id="rm-shell">
   <nav class="rm-row">${group('tab', tabNames(t))}<div id="rm-target" class="rm-flex"><small>${t('예측할 쪽', 'Target')}</small>${group('side', [t('오른쪽', 'Right'), t('왼쪽', 'Left')])}</div></nav>
   <div id="rm-work" class="rm-split">${stage(t)}${compare(t)}${input(t)}${physics(t)}</div>
   ${study(t)}
   <small id="rm-caution">${t('연구용 모의 실험입니다. 개인의 진단이나 치료에 사용할 수 없습니다.', 'Research simulation only. Unsuitable for individual diagnosis or treatment.')}</small>
  </div>`;
  }
  S.RenalMRIView = Object.freeze({ markup, methods, networks, scoreTable });
})(globalThis.HWMStudio);
