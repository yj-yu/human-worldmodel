/* Two-hour, retrospective plasma to urine replay. Measured source tables
 * are rendered separately. The only persistent output is an explicit CSV. */
(function (S) {
  'use strict';
  const M = S.SparseCollection,
    D = S.SparseData,
    { icon } = S.WorldView;
  const methodName = (t) => [
    t('직선 연결', 'Straight lines'),
    t('평균 곡선', 'Mean shape'),
    t('회귀 모델', 'Ridge fit'),
  ];
  const extras = (t) => [t('처음과 끝', 'Ends'), '+30', '+60', '+90', t('5회', 'All 5')];
  const num = (x, n = 2) => (x == null ? '—' : x > 0 && x < 10 ** -n ? x.toPrecision(2) : x.toFixed(n));
  const signed = (x, n = 2) => (x > 0 ? '+' : '') + x.toFixed(n);
  const dataLine = (name, v) => `<div class="u4h-row"><span>${name}</span><b>${v}</b></div>`;
  const methods = M.methods,
    masks = Object.keys(M.masks);
  function chart(node, t, run) {
    const w = Math.max(210, Math.floor(node.clientWidth)),
      left = 33,
      right = w - 14,
      top = 11,
      bottom = 137,
      chartEnd = 172;
    const x = (k) => left + ((right - left) * k) / 120;
    const { active: p, settings, curves, method } = run,
      level = settings.threshold;
    const max = 50 * Math.ceil((Math.max(level, ...curves[method]) + 12) / 50);
    const y = (g) => bottom - ((bottom - top) * g) / max;
    const d = (v) => v.map((g, j) => (j ? 'L' : 'M') + x(j * 30) + ',' + y(g)).join(' ');
    const a = curves[method],
      h = y(level);
    const blood = M.times
      .map((s, j) => {
        const drawn = curves.points.some(([k]) => k === s);
        return `<circle cx="${x(s)}" cy="${y(a[j])}" r="4.4" fill="${drawn ? '#7de9d4' : '#102536'}" stroke="${drawn ? '#dcfff5' : '#71dbcb'}" stroke-width="1.8"/>
       <text x="${x(s)}" y="${chartEnd + 16}" text-anchor="middle">${s}</text>`;
      })
      .join('');
    const base = `M${x(0)},${y(a[0])} L${x(120)},${y(a[4])}`;
    const peak = Math.max(...p.formed);
    const bars = Array.from({ length: 120 }, (_, i) => {
      const v = peak > 0 ? (27 * p.formed[i + 1]) / peak : 0;
      return `<rect x="${x(i)}" y="${chartEnd - v}" width="${Math.max(0.6, x(i + 1) - x(i) - 0.4)}" height="${v}" fill="#ffb57a" opacity=".86"/>`;
    }).join('');
    let labels = '';
    for (let v = 0; v <= max; v += max > 300 ? 100 : 50) {
      labels += `<path d="M${left} ${y(v)} H${right}" stroke="#325065" opacity=".6"/>`;
      if (Math.abs(y(v) - h) >= 15)
        labels += `<text text-anchor="end" x="${left - 6}" y="${y(v) + 4}">${v}</text>`;
    }
    const description =
      t('분 단위 혈당과 아래쪽의 분당 요당 배설량. 최대 ', 'Plasma glucose and minute excretion. Peak ') +
      num(peak, 3) +
      ' mg/min';
    node.innerHTML = `<svg role="img" aria-label="${description}" width="100%" height="194" viewBox="0 0 ${w} 194">
     <defs><linearGradient id="us-load-fill" x1="0" x2="0" y1="0" y2="1">
       <stop offset="0%" stop-color="#66e3c7" stop-opacity=".26"/><stop offset="100%" stop-color="#39bdab" stop-opacity=".015"/>
     </linearGradient></defs>
     <rect x="${left}" y="${top}" width="${right - left}" height="${h - top}" fill="#fa885a" opacity=".09"/>
     ${labels}<path d="M${left} ${h} H${right}" stroke="#f3b184" stroke-width="1.1" stroke-dasharray="3 3"/>
     <text text-anchor="end" x="${left - 6}" y="${h + 4}" class="us-h">${level}</text>
     <path d="${d(a)} L${right},${bottom} L${left},${bottom} Z" fill="url(#us-load-fill)"/>
     <path d="${base}" stroke="#a5bcd9" fill="none" stroke-dasharray="5 5" stroke-width="1.4"/>
     <path d="${d(a)}" fill="none" stroke="#61dfc3" stroke-width="2.6" stroke-linejoin="round"/>
     ${bars}${blood}
     <g id="us-tracker"><path d="M0 ${top} V${chartEnd}" stroke="#fffce9" opacity=".72" stroke-width="1.3"/>
       <circle id="us-dot" r="5.5" fill="#fff6d6" stroke="#112432" stroke-width="1.4"/></g>
   </svg>`;
    const tracker = node.querySelector('#us-tracker'),
      dot = node.querySelector('#us-dot');
    return {
      index: (u) => Math.max(0, Math.min(120, Math.round((120 * (u - left)) / (right - left)))),
      move(i) {
        tracker.setAttribute('transform', 'translate(' + x(i) + ' 0)');
        dot.setAttribute('cy', y(p.g[i]));
      },
    };
  }
  const controls = (t) => [
    ['threshold', t('넘침 시작 혈당', 'Spill threshold'), 135, 230, 1, 'mg/dL'],
    ['trace', t('미량 배설 비율', 'Trace fraction'), 0, 0.12, 0.01, '%'],
    ['filtration', t('양쪽 신장 여과량', 'Bilateral filtration'), 55, 180, 1, 'mL/min'],
    ['delay', t('이동 시간', 'Transit time'), 0, 15, 1, t('분', 'min')],
    ['background', t('소변 생성 속도', 'Urine production'), 0.2, 3, 0.05, 'mL/min'],
    ['speed', t('혈당 변화 속도 한계', 'Plasma speed limit'), 0.5, 8, 0.25, 'mg/dL/min'],
  ];
  function markup(t) {
    const tab = (keys, tag) =>
      keys.map((name, j) => `<button type="button" data-us-${tag}="${j}">${name}</button>`).join('');
    const fields = M.times
      .map(
        (v, j) => `<label><span>${v}${t('분', ' min')}</span>
   <input autocomplete="off" id="us-g${j}" aria-label="${v}${t('분 혈당', ' min plasma glucose')} · mg/dL" type="number" min="40" max="400" step="any" inputmode="decimal">
   <small id="us-type${j}"></small></label>`,
      )
      .join('');
    const knobs = controls(t)
      .map(
        ([name, label, min, max, step, unit]) => `<label>
    <span>${label}</span><output for="us-${name}" id="us-${name}-read"></output>
    <input type="range" min="${min}" max="${max}" step="${step}" id="us-${name}" aria-label="${label} · ${unit}">
  </label>`,
      )
      .join('');
    return `<section id="u4h-load" hidden>
   <div id="us-replay" class="u4h-pair">
    <p class="u4h-panel" id="us-pending" hidden>${t('채혈값을 모두 입력하면 3D 모의실험을 시작합니다.', 'The 3D simulation will load when the selected draws are complete.')}</p>
    <section class="u4h-panel" tabindex="-1" id="us-left">
     <div class="u4h-row"><h3>${t('신장에서 방광까지', 'Kidneys to bladder')}</h3>
       <b class="u4h-orange" id="us-at"></b></div>
     <div id="us-stage"></div>
     <div id="us-dye"><span>${t('소변 포도당', 'Urine glucose')} · mg/dL</span>
      <div><i></i><div><span>0</span><span>9</span><span>99</span><span>999+</span></div></div>
     </div>
     <div id="us-time"><button type="button" id="us-play"></button>
      <input type="range" min="0" max="120" step="1" id="us-seek" aria-label="${t('포도당 부하 후 경과 시간', 'Minutes after glucose load')}">
      <output for="us-seek" id="us-minute"></output></div>
     <div id="us-tick">
      ${[t('여과', 'Filtered'), t('재흡수', 'Reabsorbed'), t('소변으로', 'Excreted'), t('방광 안', 'In bladder')].map((name, i) => `<div><span>${name}</span><b id="us-r${i}"></b><small>${i === 3 ? 'mg' : 'mg/min'}</small></div>`).join('')}
     </div>
     <button type="button" class="us-jump" id="us-to-plot">↑ ${t('혈당 그래프로', 'Plasma curve')}</button>
    </section>
    <section class="u4h-panel" tabindex="-1" id="us-right">
     <div class="u4h-row"><h3>${t('75 g 부하 후 혈당 복원', '75 g glucose reconstruction')}</h3>
        <button id="us-evidence" type="button">${icon('chart', 14)}${t('연구 결과', 'Studies')}${icon('more', 12)}</button></div>
     <div id="us-masks" class="u4h-group" aria-label="${t('복원에 쓸 채혈 시점', 'Available blood draws')}">${tab(extras(t), 'mask')}</div>
     <div class="u4h-row us-title"><b>${t('혈당', 'Plasma')} · mg/dL</b>
       <span id="us-which"></span></div>
     <div id="us-fields">${fields}</div>
     <p id="us-alert" role="status"></p>
     <div id="us-output">
       <button type="button" class="us-jump" id="us-to-3d">${t('3D로 신장과 방광 보기', 'See kidneys and bladder in 3D')} ↓</button>
       <div id="us-plot"></div>
       <div class="us-caption"><span>${t('시작과 끝', 'Endpoints')}</span>
         <span id="us-th"></span><span id="us-peak"></span></div>
       <div class="u4h-row us-title"><b>${t('120분 모의 채뇨', 'Simulated 120 min sample')}</b><span id="us-base"></span></div>
       <div id="us-methods" class="u4h-group">${tab(methodName(t), 'model')}</div>
       <div id="us-sample"></div>
       <p id="us-cause"></p>
       <details id="us-controls"><summary>${t('신장 설정과 놓친 혈당 범위', 'Kidney settings and unseen peaks')}</summary>
        <div id="us-knobs">${knobs}</div>
        <p id="us-bounds"></p><p class="u4h-dim">${t('입력한 채혈값을 이 속도 안에서 연결했을 때의 범위입니다. 개인별 신뢰구간으로 해석할 수 없습니다. 속도 한계를 바꿔도 복원 곡선은 유지됩니다. 소변 생성 속도는 일정합니다.', 'Bounds cover paths joining the draws at this speed limit. Personal coverage is unknown. The limit does not constrain the fit. Urine production is constant.')}</p>
       </details>
     </div>
     <div class="u4h-row"><button id="us-default" type="button">${icon('reset', 14)}${t('예시 복원', 'Reset example')}</button>
      <button id="us-csv" type="button">${t('분 단위 CSV', 'Minute CSV')}</button></div>
    </section>
   </div>
   <section id="us-study" hidden></section>
   <p class="u4h-bottom">${t('가상 75 g 실험입니다. 120분 혈당까지 사용하며 방광은 비운 상태로 시작합니다. 내 일정과 진료에는 적용되지 않습니다.', 'Simulated 75 g challenge using glucose through minute 120. Empty starting bladder. This does not change your day or predict a clinical result.')}</p>
  </section>`;
  }
  function evidence(t) {
    const input = (id, k, arr, title) =>
      `<select id="us-${id}" aria-label="${title}">${arr.map((s, i) => `<option value="${k[i]}">${s}</option>`).join('')}</select>`;
    const groups = ['sugar', 'humet', 'restV', 'restA', 'exerciseV', 'exerciseA', 'below60', 'from60'];
    const groupNames = [
      t('미국 SUGAR', 'US · SUGAR'),
      'HuMet',
      t('Bath 휴식 V', 'Bath rest V'),
      t('Bath 휴식 A', 'Bath rest A'),
      t('Bath 운동 V', 'Bath exercise V'),
      t('Bath 운동 A', 'Bath exercise A'),
      'SUGAR < 60',
      'SUGAR ≥ 60',
    ];
    const site = (name, row) => {
      const v = row.five,
        d = row.dense;
      return `<tr><th scope="row">${name} · ${v.n}</th><td>+${num(v.mean, 3)}</td><td>+${num(d.mean, 3)}</td><td>${d.positive} / ${d.n}</td></tr>`;
    };
    const ratio = D.ratio;
    const names = {
      constant: t('중앙값', 'Median'),
      renal: t('기본 식', 'Default'),
      over190: t('190 초과분', 'Above 190'),
      r012: t('미량 0.12%', 'Trace 0.12%'),
      neighbors: t('인접 5개', 'Nearest five'),
    };
    const table = (heads, rows) =>
      `<table><thead><tr>${heads.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
    const samples = [
      ['−15–0', 15, '6.7', '4.0–7.9'],
      ['0–30', 3, '2.1', '1.9–4.6'],
      ['30–60', 7, '1.4', '1.1–37.1'],
      ['60–90', 19, '4.2', '1.9–8.5'],
      ['90–120', 17, '6.2', '2.6–12.0'],
      ['120+', 9, '2.1', '0.9–9.1'],
    ];
    return `<div class="u4h-row us-ehead"><button id="us-back" type="button">${icon('reset', 14)}${t('3D 실험으로', 'Back to 3D')}</button>
     <h3>${t('채혈 한 번이 바꾼 결과', 'What one extra draw changed')}</h3></div>
    <div class="u4h-pair">
     <section class="u4h-panel">
      <div class="us-main-stat"><strong>${D.primary.better} / ${D.primary.n}</strong><p>${t('미국 SUGAR에서 60분 혈당을 추가했을 때 5회 채혈로 계산한 배설량에 더 가까워진 사람', 'SUGAR participants closer to the five-draw mass after adding a 60 min measurement')}</p></div>
      <p>${t('혈당은 직접 측정했습니다. 요당량은 모든 입력에 같은 신장 식을 적용해 계산했습니다. 검증 시 신장 설정은 기본값으로 고정했습니다.', 'Glucose was measured in plasma. Urine mass was computed with the same default kidney equation for each input set.')}</p>
      <div class="u4h-row">
       ${input('cohort', groups, groupNames, t('검증 연구', 'Study group'))}
       ${input('draw', masks.slice(0, 4), extras(t).slice(0, 4), t('추가 채혈', 'Extra draw'))}
      </div>
      <div id="us-results"></div>
      <div class="u4h-divider"></div>
      <h3>${t('같은 시각, 다른 채혈 부위', 'Same time, different sampling sites')}</h3>
      <p>${t('영국 Bath에서 팔꿈치 정맥(V)과 손을 데운 뒤 손등 정맥(A)에서 동시에 채혈했습니다. 각 경로로 계산한 요당량의 평균 차이입니다.', 'Bath paired arm venous (V) and arterialised hand venous (A) draws. Mean difference in calculated urinary glucose mass, A minus V.')}</p>
      ${table([t('방문 · 명', 'Visit · n'), t('5회 · mg', '5 draws · mg'), t('9회 · mg', '9 draws · mg'), t('9회 A > V', 'A > V at 9')], site(t('휴식', 'Rest'), D.site.rest) + site(t('운동', 'Exercise'), D.site.exercise))}
      <p class="u4h-dim">${t('같은 남성 10명의 교차 연구입니다. 운동 방문 중 1회는 마지막 검사값이 대체돼 제외했습니다. 훈련과 검증 집단은 서로 다릅니다.', 'Crossover with ten men. One exercise visit had imputed final draws and was excluded. All groups here are separate from training.')}</p>
     </section>
     <section class="u4h-panel">
      <h3>${t('실측한 소변 검사와 비교', 'Comparison with actual urine assays')}</h3>
      <p>${t('일본 에히메대의 75 g 실험입니다. 46명 중 그림에서 식별한 점 42개를 하나씩 가리고, 나머지 점으로 크레아티닌당 포도당 비율의 배율을 맞췄습니다.', 'In the Ehime 75 g study of 46 people we resolved 42 plotted markers. We withheld each in turn and fit one scale factor using the other markers.')}</p>
      <div class="u4h-row"><b>${t('평균 절대오차', 'Mean absolute error')}</b><span>mg/g ${t('크레아티닌', 'creatinine')}</span></div>
      ${table(
        [t('모형', 'Method'), t('42개', 'All 42'), t('독립 27개', 'Isolated 27'), '±20'],
        Object.entries(ratio.scores)
          .map(
            ([k, row]) =>
              `<tr${k === 'renal' ? ' class="u4h-selected"' : ''}><th scope="row">${names[k]}</th>${row.map((x) => `<td>${num(x, 1)}</td>`).join('')}</tr>`,
          )
          .join(''),
      )}
      <p class="u4h-key">${t('비슷한 혈당(±20 mg/dL)의 기록을 모두 빼면 기본 식이 중앙값보다 부정확해졌습니다. 미량 배설을 높인 결과도 단일 그림만으로 개인에게 적용할 수 없습니다.', 'Removing all readings within ±20 mg/dL made the default worse than the median. The higher trace result from a single figure cannot set a personal value.')}</p>
      <details id="us-spots"><summary>${t('일본 세쓰난대가 측정한 소변 농도 · mg/dL', 'Setsunan spot concentrations · mg/dL')}</summary>
       <p>${t('첫 방문 39명, 임의 시각 70검체입니다. 사람별 시계열과 소변량이 없어 총량을 계산할 수 없습니다.', 'Visit one, 70 opportunistic specimens from 39 people. The bins cannot give individual trajectories or total mass without volumes.')}</p>
       ${table([t('시간 · 분', 'Minutes'), 'n', t('중앙값', 'Median'), t('중간 50%', 'Middle 50%')], samples.map(([when, n, m, q]) => `<tr><th scope="row">${when}</th><td>${n}</td><td>${m}</td><td>${q}</td></tr>`).join(''))}
      </details>
      <details><summary>${t('연구와 한계', 'Studies and limitations')}</summary>
       <p>${t('노르웨이 57명으로 학습한 모형을 다른 집단에 그대로 적용했습니다. SUGAR 60 기준은 gfr_comb 수치의 구분이며 여과량 입력으로 쓰지 않습니다. 에히메대 그림은 21개 점이 0선에 닿아 작은 차이를 신뢰하기 어렵습니다.', 'Trained on 57 Norwegian participants. The SUGAR split at 60 is a numerical gfr_comb stratum only. It does not supply absolute filtration. In Ehime, 21 markers touch the zero line, limiting resolution.')}</p>
       <p>Isaksen · 10.18710/KRYLXN<br>Ahmadi · 10.6084/m9.figshare.24978102.v1<br>HuMet · 10.1016/j.celrep.2024.114416<br>Bath · 10.15125/BATH-00352<br>Takakado et al. · Fig 1B · CC BY-NC 4.0 · 10.1136/bmjdrc-2019-000984<br>Yamaura et al. · Table 2 · 10.1186/s40780-026-00562-6<br>tools/evidence/SPARSE_COLLECTION.md · GLUCOSE_RATIO.md</p>
      </details>
     </section>
    </div>`;
  }
  function results(t, key, mask) {
    const group = D.groups[key],
      rows = group.masks[mask],
      n = group.n;
    const highest = Math.max(0.001, ...methods.map((m) => rows[m][0]));
    const bars = methods
      .map(
        (m, j) => `<div class="us-bar"><span>${methodName(t)[j]}</span>
     <i><i style="width:${(100 * rows[m][0]) / highest}%"></i></i><b>${num(rows[m][0])}</b></div>`,
      )
      .join('');
    const [lo, hi] = group.range;
    return `<div class="u4h-row"><b>${t('가린 혈당의 평균 절대오차', 'Hidden draw MAE')}</b><span>${n}${t('명', ' people')} · mg/dL</span></div>
    ${bars}
    <p class="u4h-dim">${t('0분과 120분은 항상 포함합니다. 선택한 시점에 따라 가리는 혈당이 달라집니다.', 'The start and 120 min are always given. The hidden targets change with the selected draw.')}</p>
    <div class="u4h-row"><b>${t('5회 계산 대비 배설량 오차', 'Mass MAE vs five draws')}</b><span>mg</span></div>
    <div class="us-three">${methods.map((k, j) => `<div><small>${methodName(t)[j]}</small><b>${num(rows[k][1])}</b></div>`).join('')}</div>
    ${group.dense === null ? '' : dataLine(t('5회와 더 잦은 채혈의 차이', 'Five draws vs denser grid'), num(group.dense, 3) + ' mg')}
    <details><summary>${t('측정 사이의 숨은 변화', 'Between-draw peaks')}</summary>
     <p>${t('처음 100 미만, 120분 140 미만인 ' + group.restricted + '명에서 5회로 계산한 중앙값은 ' + num(group.median) + ' mg입니다. 가능한 중앙값은 ' + num(lo) + '–' + num(hi) + ' mg입니다. 분당 3 mg/dL 또는 실제 5회 값과 양립하는 최소 속도 중 더 큰 값을 가정했습니다.', 'Among ' + group.restricted + ' with values below 100 at the start and 140 at 120 min, the five-draw median is ' + num(group.median) + ' mg. Possible medians span ' + num(lo) + '–' + num(hi) + ' mg with a 3 mg/dL/min cap raised when necessary to connect all five readings.')}</p>
    </details>`;
  }
  function create(root, { t }, config, save, stage) {
    const q = (id) => root.querySelector('#us-' + id);
    const active = () => !root.querySelector('#u4h-load').hidden;
    const abort = new AbortController(),
      on = (node, e, fn) => node.addEventListener(e, fn, { signal: abort.signal });
    const listen = (name, kind, fn) => on(q(name), kind, fn);
    const buttons = (tag) => [...root.querySelectorAll('[data-us-' + tag + ']')];
    const press = (tag, idx) =>
      buttons(tag).forEach((el, j) => el.setAttribute('aria-pressed', String(idx === j)));
    const fields = M.times.map((_, i) => q('g' + i));
    let custom = !!config.visible,
      mask = config.mask || 't60',
      method = 'ridge',
      reading = Array(5).fill(''),
      run = null,
      plot = null,
      frame = 0;
    const minutes = () => q('seek').valueAsNumber;
    const sample = ['90', '157', '210', '154', '100'];
    if (config.visible)
      M.masks[mask].forEach((k, i) => {
        reading[k] = String(config.visible[i]);
      });
    else reading = sample.slice();
    function pause() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      q('play').setAttribute('aria-pressed', 'false');
      q('play').textContent = t('과정 재생', 'Replay');
    }
    function tick(quick = false) {
      if (!run || !active() || q('replay').hidden) return;
      const minute = minutes(),
        point = M.at(run, minute);
      stage.update(point, null, quick);
      q('minute').value = minute + t('분', ' min');
      q('at').textContent = '+' + minute + t('분 · 혈당 ', ' min · Plasma ') + num(point.g, 1) + ' mg/dL';
      [point.filtered, point.returned, point.rate, point.stock.mg].forEach((v, i) => {
        q('r' + i).textContent = num(v, i === 2 ? 3 : 2);
      });
      plot?.move(minute);
    }
    function play() {
      if (frame) {
        pause();
        tick();
        return;
      }
      if (!run) return;
      const from = minutes() === 120 ? 0 : minutes(),
        start = performance.now();
      q('play').textContent = t('정지', 'Pause');
      q('play').setAttribute('aria-pressed', 'true');
      q('seek').value = from;
      tick(true);
      function advance(now) {
        if (!active() || document.hidden || q('replay').hidden) {
          pause();
          return;
        }
        const next = from + Math.floor(Math.max(0, now - start) / 110);
        if (next >= 120) {
          q('seek').value = 120;
          pause();
          tick();
          return;
        }
        if (next !== minutes()) {
          q('seek').value = next;
          tick(true);
        }
        frame = requestAnimationFrame(advance);
      }
      frame = requestAnimationFrame(advance);
    }
    const draw = () => {
      if (!run || !active() || q('replay').hidden || !q('plot').clientWidth) return;
      plot = chart(q('plot'), t, run);
      plot.move(minutes());
    };
    function setupFields() {
      const index = M.masks[mask];
      press('mask', masks.indexOf(mask));
      fields.forEach((el, k) => {
        const shown = index.includes(k);
        el.disabled = !shown;
        el.value = shown ? reading[k] : '';
        el.placeholder = '—';
        q('type' + k).textContent = shown ? t('입력', 'Given') : t('추정', 'Fit');
      });
    }
    const rows = controls(t);
    function resetControls() {
      for (const [k] of rows) q(k).value = k === 'speed' ? 3 : M.profile[k];
    }
    function render(quick = false) {
      pause();
      const settings = {};
      for (const [k, , , , step, unit] of rows) {
        const v = q(k).valueAsNumber;
        if (k !== 'speed') settings[k] = v;
        q(k + '-read').value = v.toFixed(step < 1 ? 2 : 0) + ' ' + unit;
      }
      const idx = M.masks[mask];
      const visible = idx.map((k) => fields[k].valueAsNumber);
      const bad = fields.map((el) => !el.disabled && (!el.value || !el.validity.valid));
      fields.forEach((el, i) => el.setAttribute('aria-invalid', String(bad[i])));
      const invalid = bad.includes(true);
      q('which').textContent = custom
        ? t('직접 입력 · 모의실험', 'Custom · simulation')
        : t('가상 예시 · 편집 가능', 'Editable example');
      q('csv').disabled = invalid;
      q('left').hidden = q('output').hidden = invalid;
      q('pending').hidden = !invalid;
      if (invalid) {
        run = plot = null;
        for (const el of fields) if (el.disabled) el.placeholder = '—';
        q('alert').textContent = t(
          '선택한 시점의 혈당을 40~400 mg/dL 범위로 채워 주세요.',
          'Enter each selected glucose value from 40 to 400 mg/dL.',
        );
        return;
      }
      run = M.solve(mask, visible, method, settings, q('speed').valueAsNumber);
      const { curves, active: p, chord, paths, bounds } = run;
      q('alert').textContent =
        method === 'ridge' && curves.outside.length
          ? t(
              '학습 평균에서 표준편차의 두 배를 벗어난 입력이 있습니다.',
              'Some inputs exceed two training standard deviations from their mean.',
            )
          : '';
      for (const [j, el] of fields.entries()) if (el.disabled) el.placeholder = num(curves[run.method][j], 1);
      q('th').textContent = t('넘침 ', 'Spill ') + settings.threshold;
      q('peak').textContent = t('배설 최대 ', 'Peak loss ') + num(Math.max(...p.formed), 3) + ' mg/min';
      q('base').textContent = t('시작·끝 직선 ', 'Endpoint line ') + num(chord.collected) + ' mg';
      q('methods').hidden = mask === 'five';
      buttons('model').forEach((el, i) => {
        el.innerHTML = `<small>${methodName(t)[i]}</small><b>${num(paths[methods[i]]?.collected)} mg</b>`;
      });
      press('model', methods.indexOf(run.method));
      q('sample').innerHTML =
        `<div><small>+120${t('분 · ', ' min · ')}${mask === 'five' ? t('5회', '5 draws') : t('두 점 직선 대비 ', 'vs chord ') + signed(p.collected - chord.collected) + ' mg'}</small>
        <strong>${num(p.collected)} <small>mg</small></strong></div>
        <div><small>${num(p.waterTotal, 1)} mL · ${num(p.mgDl / 1000, 5)}% w/v</small>
          <b>${num(p.mgDl)} <small>mg/dL</small></b></div>`;
      q('cause').textContent =
        t('미량 배설 ', 'Trace ') +
        num(run.trace) +
        ' mg + ' +
        t('넘침 ', 'spill ') +
        num(run.spill) +
        ' mg · ' +
        (mask === 'five'
          ? t('5회 입력을 이은 값입니다.', 'Five draws joined directly.')
          : t('노르웨이 57명으로 복원식을 학습했습니다.', 'Fits trained on 57 people in Norway.'));
      q('bounds').textContent = bounds.compatible
        ? t('이 조건에서 가능한 포도당량 ', 'Possible mass under this assumption ') +
          num(bounds.lower.mg) +
          ' – ' +
          num(bounds.upper.mg) +
          ' mg'
        : t('입력값을 잇는 데 필요한 최소 속도는 ', 'Minimum speed needed to link these values ') +
          String(Math.ceil(bounds.need * 100) / 100) +
          ' mg/dL/min';
      if (
        bounds.compatible &&
        curves[run.method].some((v, j, a) => j && Math.abs(v - a[j - 1]) > 30 * run.speed + 1e-8)
      )
        q('bounds').textContent += t(
          ' · 선택한 곡선은 설정한 속도 한계를 넘습니다.',
          ' · The selected curve exceeds the speed limit.',
        );
      draw();
      tick(quick);
    }
    function showStudy(show, scroll = true) {
      pause();
      q('study').hidden = !show;
      q('replay').hidden = show;
      if (show && !q('study').childElementCount) {
        q('study').innerHTML = evidence(t);
        q('draw').value = mask === 'five' ? 't60' : mask;
        const report = () => {
          q('results').innerHTML = results(t, q('cohort').value, q('draw').value);
        };
        report();
        for (const key of ['cohort', 'draw']) listen(key, 'change', report);
        listen('back', 'click', () => showStudy(false));
      }
      if (!show) {
        draw();
        tick();
      }
      if (scroll) {
        root.scrollIntoView({ block: 'start' });
        q(show ? 'back' : 'evidence').focus({ preventScroll: true });
      }
    }
    for (const [i, el] of buttons('mask').entries())
      on(el, 'click', () => {
        mask = masks[i];
        setupFields();
        render();
      });
    fields.forEach((el, i) =>
      on(el, 'input', () => {
        // A later change to the draw schedule must not reveal unseen
        // example values in a custom record.
        if (!custom) reading = fields.map((field) => (field.disabled ? '' : field.value));
        reading[i] = el.value;
        custom = true;
        render(true);
      }),
    );
    for (const [i, el] of buttons('model').entries())
      on(el, 'click', () => {
        method = methods[i];
        render();
      });
    for (const [name] of rows) listen(name, 'input', () => render(true));
    listen('play', 'click', play);
    listen('seek', 'input', () => {
      pause();
      tick(true);
    });
    listen('seek', 'change', () => tick());
    listen('plot', 'pointerdown', (e) => {
      if (!plot || e.button !== 0) return;
      pause();
      q('seek').value = plot.index(e.clientX - q('plot').getBoundingClientRect().left);
      tick();
    });
    listen('default', 'click', () => {
      mask = 't60';
      method = 'ridge';
      reading = sample.slice();
      custom = false;
      q('seek').value = 60;
      resetControls();
      setupFields();
      render();
    });
    listen('csv', 'click', () => {
      if (run) save(new Blob([M.csv(run)], { type: 'text/csv;charset=utf-8' }), 'hwm-75g-reconstruction.csv');
    });
    for (const [from, to] of [
      ['to-3d', 'left'],
      ['to-plot', 'right'],
    ]) {
      listen(from, 'click', () => {
        q(to).focus({ preventScroll: true });
        q(to).scrollIntoView({ block: 'start' });
      });
    }
    listen('evidence', 'click', () => showStudy(true));
    on(document, 'visibilitychange', () => {
      if (document.hidden) pause();
    });
    const observer = new ResizeObserver(draw);
    observer.observe(q('plot'));
    q('seek').value = 60;
    resetControls();
    setupFields();
    if (config.page === 'study') showStudy(true, false);
    render();
    return {
      pause,
      refresh() {
        draw();
        tick();
      },
      dispose() {
        pause();
        abort.abort();
        observer.disconnect();
        run = plot = null;
        for (const el of fields) el.value = '';
        reading.fill('');
      },
    };
  }
  S.SparseLab = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
