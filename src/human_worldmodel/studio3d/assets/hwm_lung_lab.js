/* One breath at the selected minute. The research presets and manual
 * adjustments are local to this dialog and never update the profile. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    L = S.Lung,
    R = S.LungRender,
    { icon, btn, clock } = S.WorldView;
  const bound = (x, a, b) => Math.max(a, Math.min(b, x));
  const round = (x) => String(Math.round(x)),
    decimal = (x) => x.toFixed(1);
  const button = (id, title, html = '') =>
    `<button type="button" data-lung="${id}" title="${title}" aria-label="${title}">${html || title}</button>`;
  const slider = (id, label, min, max, step = 1) =>
    `<input id="lung-${id}" type="range" aria-label="${label}" min="${min}" max="${max}" step="${step}">`;
  const swatch = (color) => `<i style="--dot:rgb(${color.join(',')})"></i>`;
  function markup({ t }) {
    const sliderRow = (id, label, min, max, n = 1) =>
      `<label class="lung-row">${label}${slider(id, label, min, max, n)}<output id="lung-${id}-value"></output></label>`;
    return `<section id="w-lung">
 <header class="lung-switch">
  <div class="lung-group">${button('now', t('현재 조건', 'Scenario'))}${button('manual', t('직접 설정', 'Custom'))}${button('mri', t('호흡 MRI', 'Lung MRI'))}${button('run', t('운동 기록', 'Treadmill'))}</div>
  ${button('pair', t('같은 호흡 단계에서 비교', 'Compare at equal phase'), icon('pair', 15) + '<span>' + t('비교', 'Compare') + '</span>')}
 </header>
 <div class="lung-visual">
  <div class="lung-tools">
   <div class="lung-group">${button('tissue', t('조직', 'Tissue'))}${button('lobes', t('폐엽', 'Lobes'))}${button('stretch', t('팽창', 'Expansion'))}</div>
   ${button('hd', t('정밀 표면 받기 · 약 1.3 MB', 'Download full detail · about 1.3 MB'), 'HD')}
   <div class="lung-group">${button('out', t('축소', 'Zoom out'), '−')}${button('in', t('확대', 'Zoom in'), '+')}${button('home', t('정면으로', 'Reset view'), icon('reset', 15))}</div>
  </div>
  <div class="lung-stage">
   <div id="lung-canvas" role="img" tabindex="0" aria-label="${t('움직이는 폐. 드래그 또는 화살표로 회전, 폐엽을 클릭해 선택합니다.', 'Lungs in motion. Drag or use arrow keys to orbit. Click to select a lobe.')}"></div>
   <div id="lung-tags"></div>
   <span id="lung-status" role="status" hidden></span>
   <div class="lung-ruler"><i></i>50 mm</div>
   <div id="lung-key" hidden><small>${t('모의 팽창', 'Modeled ΔV')}</small><i></i><span>0</span><span id="lung-mid"></span><span id="lung-ceiling"></span></div>
  </div>
  <div id="lung-values"></div>
  <div class="lung-layers">
   ${button('airway', t('기관지와 기관', 'Bronchi and trachea'), swatch(R.natural[6]) + t('기도', 'Airway'))}
   ${button('vessels', t('폐동맥과 폐정맥', 'Pulmonary arteries and veins'), swatch(R.natural[7]) + t('혈관', 'Vessels'))}
   ${button('split', t('폐엽 분리', 'Separate lobes'), t('분리', 'Spread'))}
   <label>${t('조직', 'Tissue')}${slider('opacity', t('폐 조직의 불투명도', 'Lobe opacity'), 0, 100)}<output id="lung-opacity-value"></output></label>
  </div>
 </div>
 <div class="lung-scroll">
  <div class="lung-timing">
   <div class="lung-transport">
    ${button('play', t('재생', 'Play'), icon('play', 16))}${button('speed', t('재생 속도', 'Speed'), '1×')}
    <span id="lung-time"></span>
    ${button('start', t('날숨 끝', 'End exhale'))}${button('peak', t('들숨 끝', 'End inhale'))}
   </div>
   <div class="lung-chart">
    <div id="lung-curves"></div><div id="lung-head"></div>
    ${slider('phase', t('호흡 단계', 'Breath phase'), 0, 1000)}
   </div>
   <div class="lung-foot"><span></span><span></span></div>
  </div>
  <aside class="lung-panel">
   <div id="lung-now">
    <h3>${t('일정에서 선택', 'Scenario minute')}<output id="lung-minute-value"></output></h3>
    ${slider('minute', t('일정 시점', 'Minute'), 0, 1440)}
    <div class="lung-jump">${button('initial', t('시작', 'Start'))}${button('max', t('가장 깊을 때', 'Deepest'))}${button('fast', t('가장 빠를 때', 'Fastest'))}</div>
   </div>
   <div id="lung-manual">
    ${sliderRow('rate', t('호흡수', 'Rate'), 8, 55)}
    ${sliderRow('depth', t('호흡량', 'Volume'), 200, 3000, 10)}
    ${sliderRow('duty', t('들숨 비율', 'Inhale'), 25, 60)}
    <p>${t('이 화면에서만 적용됩니다. 선택한 시간의 호흡을 왼쪽에 고정해 비교할 수 있습니다.', 'These controls affect this view only. Compare with the original breath at this minute on the left.')}</p>
   </div>
   <div id="lung-mri">
    <h3>${t('자유 호흡 · 건강한 성인 25명', 'Free breathing · 25 healthy adults')}</h3>
    <div class="lung-group">${button('back', t('바로 누움', 'Supine'))}${button('front', t('엎드림', 'Prone'))}</div>
    <div id="lung-mri-values"></div>
   </div>
   <div id="lung-run">
    <h3>${t('서울 · 여성 10명 · 입과 코로 호흡', 'Seoul · 10 women · oronasal')} <small>km/h</small></h3>
    <div class="lung-group">${S.BreathData.seoul.map(({ speed }, i) => button('speed-' + i, speed + ' km/h', String(speed))).join('')}</div>
    <div id="lung-run-values"></div>
   </div>
   <div id="lung-measures"></div>
   <div id="lung-warning" hidden></div>
   <div id="lung-return">
    ${btn('tidal-lab', t('한 호흡의 공기 이동과 환기량', 'Air movement and ventilation in one breath'), icon('lungs', 16) + t('일상 호흡과 공기 추적', 'Trace a breath') + icon('right', 15), '')}
    ${btn('expiration-lab', t('날숨 예측과 기관지 경로', 'Trace airflow and forecast an expiration'), icon('lungs', 16) + t('날숨과 기관지', 'Airway flow') + icon('right', 15), '')}${btn('lung-time', t('이 시점 전신에서 보기', 'View this minute on body'), icon('cube', 16) + t('전신에서 보기', 'View on body') + icon('right', 15), '')}</div>
   <section class="lung-parts">
    <h3>${t('다섯 폐엽', 'Five lung lobes')}${button('all', t('선택 해제', 'Clear selection'), t('전체', 'All'))}</h3>
    <div id="lung-parts"></div>
    <div id="lung-part"></div>
   </section>
   <div id="lung-study-note"></div>
   <details class="lung-about"><summary>${t('부피와 색은 어떻게 정했나요?', 'How are volumes and colors set?')}</summary>
    <p>${t('두 폐의 표면으로 둘러싼 부피가 한 호흡 동안 늘어난 만큼을 공기량으로 나타냅니다. 공기와 조직이 섞인 폐의 전체 부피는 기능적 잔기량과 다릅니다. 들숨과 날숨 사이는 코사인 곡선으로 이었습니다.', 'The model matches the change in enclosed lobe volumes to air per breath. Total surface volume includes tissue and differs from functional residual capacity. A cosine curve interpolates each phase.')}</p>
    <p>${t('팽창 색상은 날숨 끝 대비 각 위치의 계산된 부피 변화율입니다. 영상에서 위치별로 측정한 값이 아닙니다. 기관지·혈관도 같은 변형을 따릅니다. 분리하면 폐엽을 옮긴 모습만 보여줍니다.', 'Expansion maps calculated local volume change since end exhalation. Local motion is illustrative. Airways and vessels follow this same deformation. Spread translates the lobes and hides interior branches.')}</p>
    <p>${t('폐동맥은 파란색, 폐정맥은 빨간색입니다. 이 모형은 혈중 산소나 폐 질환을 추정하지 않습니다. 표면 무늬는 질감 표현입니다.', 'Pulmonary arteries appear blue, veins red. This model cannot estimate blood oxygen or lung disease. Surface grain is illustrative.')}</p>
    <small>BodyParts3D 3.0 · © The Database Center for Life Science · CC BY 4.0 · FMA7333, 7383, 7337, 7370, 7371, 7394, 7409, 66326, 66643</small>
   </details>
  </aside>
 </div>
 </section>`;
  }

  const table = (head, rows) =>
    `<table><thead><tr>${head.map((k) => `<th>${k}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

  function create(dialog, l, st) {
    const { t } = l,
      { current, base, effects } = st.result;
    const root = dialog.querySelector('#w-lung');
    const $ = (id) => root.querySelector('#lung-' + id);
    const b = (id) => root.querySelector('[data-lung="' + id + '"]');
    const set = (key, v) => b(key).setAttribute('aria-pressed', String(v));
    const stop = new AbortController();
    const on = (node, key, fn, extra = {}) => node.addEventListener(key, fn, { ...extra, signal: stop.signal });
    const read = (run) => L.breath(run.data.breaths[minute], run.data.tidal[minute]);
    const defaultCamera = () => ({ yaw: 0.14, pitch: 0.055, zoom: 1 });
    let minute = st.minute,
      mode = 'now',
      phase = 0.36,
      playing = false,
      raf = 0,
      last = 0,
      disposed = false;
    let rate = bound(Math.round(current.data.breaths[minute]), 8, 55);
    let depth = bound(Math.round(current.data.tidal[minute] / 10) * 10, 200, L.LIMIT),
      duty = 41,
      stage = 2,
      prone = false;
    let selected = -1,
      split = false,
      opacity = 0.96,
      airway = true,
      vessels = true,
      map = 0,
      speed = 1;
    let view = defaultCamera(),
      list = [],
      drag = null,
      gesture = null;
    const pair = { now: !!st.pair, manual: true, mri: true, run: true };
    const rateUnit = t('회/분', '/min');
    const mri = L.study;
    const metricTitles = [
      t('호흡수 · 회/분', 'Rate · /min'),
      t('1회 호흡량 · mL', 'Tidal · mL'),
      t('분당 환기 · L/min', 'Vent. · L/min'),
    ];
    let maxDepth,
      mapLimit,
      refine = 0,
      updating = 0,
      anatomyKey = '';
    const labels = [
      t('오른쪽 상엽', 'Right upper'),
      t('오른쪽 중엽', 'Right middle'),
      t('오른쪽 하엽', 'Right lower'),
      t('왼쪽 상엽', 'Left upper'),
      t('왼쪽 하엽', 'Left lower'),
    ];
    const stageEl = $('canvas'),
      engine = R.create(stageEl, draw);
    const primary = () => list.at(-1).cycle;
    const curve = $('phase');
    $('minute').max = current.n;
    function records() {
      const now = t('현재 조건', 'Scenario');
      if (mode === 'mri') {
        const at = (p) => ({
          label: p ? t('엎드림', 'Prone') : t('바로 누움', 'Supine'),
          mode: p ? 'prone' : 'supine',
          cycle: L.breath(14, mri.tidal[Number(p)][0]),
        });
        return [at(!prone), at(prone)];
      }
      if (mode === 'run') {
        const { breaths, tidal } = S.BreathData.seoul[stage];
        return [
          { label: t('모의값', 'Model'), cycle: L.breath(breaths[2], tidal[2]) },
          { label: t('실측 평균', 'Study means'), cycle: L.breath(breaths[0], tidal[0]) },
        ];
      }
      if (mode === 'manual')
        return [
          { label: now, cycle: read(current) },
          { label: t('직접 설정', 'Custom'), cycle: L.breath(rate, depth, duty / 100) },
        ];
      return [
        {
          label: st.referencePerson
            ? t('설정 A', 'Profile A')
            : st.pinned
              ? t('고정 기준', 'Pinned')
              : t('휴식', 'Rest'),
          cycle: read(base),
        },
        { label: st.referencePerson ? t('설정 B', 'Profile B') : now, cycle: read(current) },
      ];
    }
    function research() {
      let source = '';
      if (mode === 'mri') {
        const i = Number(prone);
        const supine = t('바로 누움', 'Supine'),
          front = t('엎드림', 'Prone');
        const data = [mri.frc, mri.tidal, mri.peak];
        const labs = [
          t('기능적 잔기량 · L', 'FRC · L'),
          t('호흡량 · mL', 'Tidal · mL'),
          t('호기 최대 · mL/s', 'Peak exp. · mL/s'),
        ];
        const order = [1 - i, i];
        const heads = [t('평균 ± SD', 'Mean ± SD'), ...order.map((j) => (j ? front : supine))];
        const ratio = engine.calibration(prone ? 'prone' : 'supine').posteriorRatio;
        const variation = decimal(100 * ((prone ? 1 / ratio : ratio) - 1));
        $('mri-values').innerHTML =
          table(
            heads,
            data.map((v, j) => [labs[j], ...order.map((k) => v[k].join(' ± '))]),
          ) +
          `<div class="lung-gravity"><strong>${prone ? t('엎드림 · 앞쪽이 뒤쪽보다', 'Prone · anterior over posterior') : t('바로 누움 · 뒤쪽이 앞쪽보다', 'Supine · posterior over anterior')}</strong>
          <span>${t('MRI 중앙값', 'MRI median')} <b>+${mri.gravity[i][0]}%</b> · IQR ${mri.gravity[i][1]}%</span>
          <span>${prone ? t('3D 맞춤값', '3D fitted') : t('3D 계산값', '3D calculated')} <b>+${variation}%</b></span>
          </div>`;
        source = `<p>${t('전체 호흡량은 MRI 평균, 속도는 가정한 분당 14회입니다. 바로 누운 모형은 다섯 폐엽 평균의 합 394 mL를 397 mL로 비례 조정한 뒤, 앞뒤를 같은 부피로 나눠 팽창 차이를 계산했습니다. 엎드린 모형은 논문의 앞뒤 차이 15%에 직접 맞췄습니다.', 'The MRI mean sets the total volume. Timing assumes 14/min. Supine lobe means sum to 394 mL, scaled to 397 mL, then we compare expansion in equal-volume halves. In prone, we fit the published 15% gradient directly.')}</p><small>Barrau et al. · 2025 · T2, T3, T5 · CC BY 4.0<br>10.1007/s00330-025-11838-0</small>`;
      } else if (mode === 'run') {
        const group = S.BreathData.seoul[stage];
        $('run-values').innerHTML = table(
          [t('지표', 'Measure'), t('모의', 'Model'), t('평균 ± SD', 'Mean ± SD')],
          ['breaths', 'tidal', 'ventilation'].map((key, i) => {
            const [y, sd, p] = group[key];
            return [metricTitles[i], key === 'tidal' ? round(p) : decimal(p), y + ' ± ' + sd];
          }),
        );
        source = `<p>${t('평지에서 시속 5 km로 걷고 시속 7 km부터 달리기로 가정해 2분씩 이어 계산했습니다. 3D에는 논문의 호흡수와 1회 호흡량 평균을 사용했습니다. 평균을 곱한 값은 논문의 분당 환기량과 다를 수 있습니다.', 'Two minutes at each speed. We assumed level walking at 5 km/h and running from 7 km/h. The 3D replay uses reported mean frequency and mean tidal volume. Their product can differ from published minute ventilation.')}</p><small>Lee et al. · 2025 · T3 · CC BY 4.0<br>10.3390/ijerph22050718</small>`;
      } else {
        source = `<p>${t('시뮬레이션은 산소 섭취량으로 분당 환기량을 추정한 뒤 호흡수로 나누어 깊이를 계산합니다. 호흡수가 낮게 추정되면 깊이가 커질 수 있습니다.', 'The simulation estimates ventilation from oxygen uptake, then divides by breathing rate for depth. An underestimated rate can lead to excess depth.')}</p>`;
      }
      $('study-note').innerHTML = source;
    }
    function anatomy() {
      const show = mode === 'mri' && (!prone || pair.mri);
      const key = show + '-' + map + '-' + list.map((r) => [r.mode, r.cycle.depth].join('/')).join(':');
      if (key === anatomyKey) {
        select();
        return;
      }
      anatomyKey = key;
      const rows = labels.map((label, i) => {
        const values = mri.lobes[[2, 3, 4, 0, 1][i]];
        const volume = show
          ? values.join(' ± ')
          : list
              .map((rec) =>
                round(Math.min(L.LIMIT, rec.cycle.depth) * engine.calibration(rec.mode || 'free').shares[i]),
              )
              .join(' / ');
        const color = (map === 1 ? R.labeled : R.natural)[i];
        return button('lobe-' + i, label, swatch(color) + `<span>${label}</span><small>${volume}</small>`);
      });
      $('parts').innerHTML =
        `<small>${show ? t('바로 누움 · MRI 평균 ± SD · mL', 'Supine · MRI mean ± SD · mL') : t('들숨 끝 · 모의 증가량 · mL', 'End inhale · modeled gain · mL')}</small>${rows.join('')}`;
      select();
    }
    function select() {
      for (let i = 0; i < 5; i++) set('lobe-' + i, selected === i);
      b('all').disabled = selected < 0;
      $('part').textContent =
        selected < 0 ? '' : labels[selected] + ' · FMA' + [7333, 7383, 7337, 7370, 7371][selected];
    }

    function chart() {
      const h = Math.max(...list.map((x) => x.cycle.depth));
      const traces = list.map(({ cycle }, i) => {
        const ref = i < list.length - 1;
        const pts = Array.from(
          { length: 141 },
          (_, j) =>
            ((500 * j) / 140).toFixed(2) + ',' + (88 - (80 * L.sample(cycle, j / 140).volume) / h).toFixed(2),
        ).join(' ');
        return `<polyline points="${pts}" fill="none" stroke="${ref ? '#82cbff' : '#64f6d8'}" stroke-width="2.2" vector-effect="non-scaling-stroke" ${ref ? 'stroke-dasharray="5 3"' : ''}/>`;
      });
      const f = primary().inspiratory * 500;
      $('curves').innerHTML = `<svg viewBox="0 0 500 94" preserveAspectRatio="none" aria-hidden="true">
    <rect width="${f}" height="90" fill="#74e4cf0b"/>
    <path d="M0 8H500M0 48H500M0 88H500" stroke="#89c0d54a" stroke-dasharray="2 4"/>
    <path d="M${f} 0V92" stroke="#89c0d54a"/>${traces.join('')}</svg>
    <span style="left:${primary().inspiratory * 50}%">${t('들숨', 'Inhale')}</span>
    <span style="left:${50 + primary().inspiratory * 50}%">${t('날숨', 'Exhale')}</span>`;
      const foot = root.querySelector('.lung-foot');
      foot.firstElementChild.textContent = t('날숨 끝보다 늘어난 부피', 'Volume above end exhale') + ' · mL';
      foot.lastElementChild.textContent =
        list.length > 1
          ? t('주기 비율 일치 · 오른쪽 시간', 'Cycle % · right clock')
          : t('단계별 모의 곡선', 'Modeled cycle');
    }
    function sync() {
      for (const key of ['now', 'mri', 'manual', 'run']) {
        $(key).hidden = mode !== key;
        set(key, mode === key);
      }
      for (const [i, k] of ['tissue', 'lobes', 'stretch'].entries()) set(k, map === i);
      for (let j = 0; j < S.BreathData.seoul.length; j++) set('speed-' + j, stage === j);
      for (const [k, value] of Object.entries({
        front: prone,
        back: !prone,
        pair: pair[mode],
        split,
        airway: airway && !split,
        vessels: vessels && !split,
      }))
        set(k, value);
      b('airway').disabled = b('vessels').disabled = split;
      $('key').hidden = map !== 2;
      $('return').hidden = mode !== 'now';
      list = records().slice(pair[mode] ? 0 : 1);
      root.dataset.two = String(list.length > 1);
      maxDepth = Math.min(L.LIMIT, Math.max(...list.map((x) => x.cycle.depth)));
      // A single scale for both lungs and every frame in a cycle.
      mapLimit = mode === 'mri' ? 0.2 : Math.max(2, Math.ceil(maxDepth / 320)) / 10;
      $('mid').textContent = round(mapLimit * 50);
      $('ceiling').textContent = round(mapLimit * 100) + '%+';
      $('tags').innerHTML = list.map((x) => `<b>${x.label}</b>`).join('');
      $('values').innerHTML = list
        .map(
          ({ cycle }) =>
            `<div><small>${mode === 'mri' ? '' : decimal(cycle.rate) + ' ' + rateUnit}</small><b></b> mL</div>`,
        )
        .join('');
      const labels = list.map((x) => x.label);
      const metrics = list.map((x) => x.cycle);
      $('measures').innerHTML =
        mode === 'run' || mode === 'mri'
          ? ''
          : table(
              ['', ...labels],
              [
                [metricTitles[0], ...metrics.map((x) => decimal(x.rate))],
                [metricTitles[1], ...metrics.map((x) => round(x.depth))],
                [metricTitles[2], ...metrics.map((x) => decimal(x.ventilation))],
              ],
            );
      $('minute').value = minute;
      $('minute-value').textContent = clock(current.start + minute) + ' · +' + minute + t('분', ' min');
      for (const [id, v, u] of [
        ['rate', rate, rateUnit],
        ['depth', depth, ' mL'],
        ['duty', duty, '%'],
        ['opacity', Math.round(opacity * 100), '%'],
      ]) {
        $(id).value = v;
        $(id + '-value').textContent = v + u;
      }
      const warn = metrics.some((x) => x.depth > L.LIMIT);
      $('warning').hidden = !warn;
      $('warning').textContent = t(
        '3D 팽창은 3 L까지 표현합니다. 수치와 곡선에는 전체 모의값을 남겼습니다.',
        '3D expansion stops at 3 L. Numbers and curves retain the full estimates.',
      );
      research();
      anatomy();
      chart();
      draw();
    }
    function draw() {
      if (disposed) return;
      const state = list.map(({ mode, cycle }) => ({
        volume: L.sample(cycle, phase).volume,
        maxDepth,
        mapLimit,
        mode: mode || 'free',
        map,
        split,
        opacity,
        selected,
        airway: airway && !split,
        vessels: vessels && !split,
      }));
      const extent = 348 + maxDepth * 0.041 + (split ? 78 : 0);
      const result = engine.draw(state, view, extent, playing || drag != null || !!refine);
      if (!result) return;
      root.querySelector('.lung-ruler i').style.width = result.ppm * 50 + 'px';
      $('values')
        .querySelectorAll('b')
        .forEach((e, i) => (e.textContent = round(state[i].volume)));
      const cycle = primary();
      $('time').textContent = (phase * cycle.seconds).toFixed(2) + ' / ' + cycle.seconds.toFixed(2) + ' s';
      curve.value = Math.round(1000 * phase);
      curve.setAttribute('aria-valuetext', $('time').textContent);
      $('head').style.left = 100 * phase + '%';
    }
    function advance(now) {
      raf = 0;
      if (!playing || disposed) return;
      if (last) phase = (phase + (Math.min(0.28, (now - last) / 1000) * speed) / primary().seconds) % 1;
      last = now;
      draw();
      raf = requestAnimationFrame(advance);
    }
    function play(flag) {
      playing = flag;
      last = 0;
      b('play').innerHTML = icon(flag ? 'pause' : 'play', 16);
      const label = flag ? t('일시 정지', 'Pause') : t('재생', 'Play');
      b('play').setAttribute('aria-label', label);
      b('play').title = label;
      set('play', flag);
      if (raf) cancelAnimationFrame(raf);
      raf = flag ? requestAnimationFrame(advance) : 0;
    }
    function refresh() {
      clearTimeout(refine);
      refine = setTimeout(() => {
        refine = 0;
        if (!playing) draw();
      }, 125);
    }
    function orbit(dx, dy) {
      view.yaw += dx;
      view.pitch = bound(view.pitch + dy, -1.52, 1.52);
      draw();
    }
    function zoom(z) {
      refresh();
      view.zoom = bound(z, 0.64, 3.8);
      draw();
    }
    let notice = 0;
    async function requestSurface() {
      if (!engine.canRefine() || b('hd').disabled) return;
      const status = $('status');
      clearTimeout(notice);
      status.hidden = false;
      status.textContent = t('정밀 표면 불러오는 중…', 'Loading surface detail…');
      b('hd').disabled = true;
      let ok;
      try {
        ok = await engine.refine();
      } catch {
        ok = false;
      }
      if (disposed) return;
      b('hd').disabled = false;
      b('hd').hidden = !engine.canRefine();
      status.textContent = ok
        ? t('정지하면 정밀 표면으로 전환됩니다', 'Pause to see full detail')
        : t('기본 표면 사용 중 · HD로 다시 시도', 'Base surface · tap HD to retry');
      notice = setTimeout(() => {
        status.hidden = true;
      }, 2200);
    }
    function action(k) {
      if (k === 'hd') {
        play(false);
        draw();
        requestSurface();
        return;
      }
      if (['now', 'mri', 'run', 'manual'].includes(k)) {
        mode = k;
        const scroll = root.querySelector('.lung-scroll');
        scroll.scrollTop = root.querySelector('.lung-panel').scrollTop = 0;
        if (mode === 'mri') {
          view = { ...defaultCamera(), yaw: -1.07 };
          map = 2;
          selected = -1;
          split = false;
          opacity = 1;
          phase = 0.41;
        } else {
          view = defaultCamera();
          if (map === 2) map = 0;
        }
      } else if (k === 'pair') pair[mode] = !pair[mode];
      else if (k === 'speed') {
        speed = speed === 1 ? 0.5 : speed === 0.5 ? 0.25 : 1;
        b(k).textContent = speed === 1 ? '1×' : speed === 0.5 ? '½×' : '¼×';
        return;
      } else if (k === 'play') {
        play(!playing);
        draw();
        return;
      } else if (k === 'initial') minute = 0;
      else if (k === 'max') minute = effects.tidal.max;
      else if (k === 'fast') minute = effects.breaths.max;
      else if (k === 'start' || k === 'peak') {
        play(false);
        phase = k === 'start' ? 0 : primary().inspiratory;
        draw();
        return;
      } else if (k === 'home') {
        view = defaultCamera();
        draw();
        return;
      } else if (k === 'in' || k === 'out') {
        zoom(view.zoom * (k === 'in' ? 1.24 : 1 / 1.24));
        return;
      } else if (k === 'back' || k === 'front') prone = k === 'front';
      else if (k.startsWith('speed-')) stage = Number(k.slice(6));
      else if (k === 'all') selected = -1;
      else if (k.startsWith('lobe-')) {
        const j = Number(k.slice(5));
        selected = j === selected ? -1 : j;
        if (opacity < 0.5) {
          opacity = 0.86;
          $('opacity').value = '86';
          $('opacity-value').textContent = '86%';
        }
        select();
        draw();
        return;
      } else if (k === 'split') {
        split = !split;
        if (split) opacity = 1;
      } else if (k === 'airway') airway = !airway;
      else if (k === 'vessels') vessels = !vessels;
      else if (['tissue', 'lobes', 'stretch'].includes(k)) {
        map = ['tissue', 'lobes', 'stretch'].indexOf(k);
        opacity = 1;
      } else return;
      if (!airway && !vessels) opacity = Math.max(0.3, opacity);
      sync();
    }
    on(root, 'click', (e) => {
      const item = e.target.closest('[data-lung]');
      if (item) action(item.dataset.lung);
    });
    on(root, 'input', (e) => {
      const x = e.target.valueAsNumber;
      if (!Number.isFinite(x)) return;
      refresh();
      switch (e.target.id) {
        case 'lung-minute':
          minute = x;
          break;
        case 'lung-rate':
          rate = x;
          break;
        case 'lung-depth':
          depth = x;
          break;
        case 'lung-duty':
          duty = x;
          break;
        case 'lung-opacity':
          opacity = x / 100;
          if (opacity < 0.3) {
            selected = -1;
            if ((!airway && !vessels) || split) {
              airway = true;
              split = false;
            }
          }
          break;
        case 'lung-phase':
          play(false);
          phase = x / 1000;
          draw();
          return;
        default:
          return;
      }
      if (!updating)
        updating = requestAnimationFrame(() => {
          updating = 0;
          sync();
        });
    });

    const fingers = new Map();
    const span = () => {
      const [a, b] = fingers.values();
      return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));
    };
    on(stageEl, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      stageEl.setPointerCapture(e.pointerId);
      const p = [e.clientX, e.clientY];
      fingers.set(e.pointerId, p);
      drag = { from: p, last: p, moved: fingers.size > 1 };
      if (fingers.size === 2) gesture = [span(), view.zoom];
    });
    on(stageEl, 'pointermove', (e) => {
      if (!fingers.has(e.pointerId) || !drag) return;
      const p = [e.clientX, e.clientY];
      fingers.set(e.pointerId, p);
      if (Math.hypot(p[0] - drag.from[0], p[1] - drag.from[1]) > 4) drag.moved = true;
      if (fingers.size === 2 && gesture) zoom((gesture[1] * span()) / gesture[0]);
      else if (fingers.size === 1 && drag.moved) orbit((drag.last[0] - p[0]) * 0.01, (p[1] - drag.last[1]) * 0.01);
      drag.last = p;
    });
    function release(e) {
      if (!fingers.delete(e.pointerId)) return;
      const tap = drag && !drag.moved && e.type === 'pointerup';
      const live = fingers.values().next().value;
      drag = live ? { last: live, from: live, moved: true } : null;
      gesture = null;
      if (tap) {
        const id = engine.pick(e);
        selected = id === selected ? -1 : id;
        select();
      }
      draw();
    }
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) on(stageEl, k, release);
    on(
      stageEl,
      'wheel',
      (e) => {
        e.preventDefault();
        zoom(view.zoom * Math.exp(bound(-e.deltaY * 0.0015, -0.22, 0.22)));
      },
      { passive: false },
    );
    on(stageEl, 'keydown', (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        orbit(
          e.key === 'ArrowLeft' ? 0.16 : e.key === 'ArrowRight' ? -0.16 : 0,
          e.key === 'ArrowUp' ? -0.14 : e.key === 'ArrowDown' ? 0.14 : 0,
        );
      } else if (e.key === 'Home' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) action(e.key === 'Home' ? 'home' : 'play');
      }
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) play(false);
    });
    const observer = new ResizeObserver(draw);
    observer.observe(stageEl);
    play(!matchMedia('(prefers-reduced-motion: reduce)').matches);
    b('hd').hidden = !engine.canRefine();
    sync();
    if (engine.canRefine() && navigator.onLine && !navigator.connection?.saveData) requestSurface();
    return {
      minute: () => minute,
      dispose() {
        disposed = true;
        stop.abort();
        observer.disconnect();
        if (raf) cancelAnimationFrame(raf);
        if (updating) cancelAnimationFrame(updating);
        clearTimeout(refine);
        clearTimeout(notice);
        engine.dispose();
      },
    };
  }
  S.LungLab = Object.freeze({ create, markup });
})(globalThis);
