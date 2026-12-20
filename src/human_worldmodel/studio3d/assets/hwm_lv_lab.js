/* A beat at the selected minute, or separately a published CMR trace.
 * The sandbox settings here never change the user's physiology profile. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    L = S.Ventricle,
    R = S.LVRenderer;
  const { icon, btn } = S.WorldView;
  const clip = (x, a, b) => Math.max(a, Math.min(b, x));
  const fmt = (x, n = 1) => Number(x.toFixed(n)).toLocaleString('en-US', { maximumFractionDigits: n });
  const num = (x) => x.toFixed(1);
  const button = (id, t, html = '') =>
    `<button type="button" data-lv="${id}" aria-label="${t}" title="${t}">${html || t}</button>`;
  const range = (id, name, min, max, step = 1) =>
    `<input type="range" min="${min}" max="${max}" step="${step}" aria-label="${name}" id="lv-${id}">`;
  function markup(l) {
    const { t } = l;
    const knob = (id, label, min, max, unit) =>
      `<label class="lv-slider">${label} ${range(id, label, min, max)}<output id="lv-${id}-value"></output><small>${unit}</small></label>`;
    const ref = (doi, author) => `<span class="lv-doi">${author} · DOI ${doi}</span>`;
    return `<section id="w-lv">
      <header class="lv-switch">
        <div class="lv-group">
          ${button('now', t('현재 조건', 'Scenario'))}
          ${button('manual', t('직접 설정', 'Custom'))}
          ${button('cmr', t('공개 MRI', 'MRI trace'))}
          ${button('exercise', t('운동 MRI', 'Exercise'))}
        </div>
        ${button('pair', t('기준과 비교', 'Compare with baseline'), icon('pair', 15) + t('비교', 'Compare'))}
      </header>
      <div class="lv-visual">
        <div class="lv-top">
          <div class="lv-group">
            ${button('wall', t('심근 단면', 'Cutaway'))}
            ${button('pool', t('혈액 공간', 'Blood pool'))}
            ${button('shell', t('외벽', 'Outer wall'))}
          </div>
          <div class="lv-group">
            ${button('out', t('축소', 'Zoom out'), '−')}
            ${button('in', t('확대', 'Zoom in'), '+')}
            ${button('home', t('시점 초기화', 'Reset view'), icon('reset', 16))}
          </div>
        </div>
        <div class="lv-stage">
          <div id="lv-canvas" tabindex="0" role="img" aria-label="${t('좌심실 3D. 드래그하거나 화살표로 회전합니다.', 'Left ventricle. Drag or use arrow keys to orbit.')}"></div>
          <div class="lv-scale"><i></i>20 mm</div>
          <div class="lv-tags"></div>
        </div>
        <div class="lv-live"></div>
      </div>
      <div class="lv-scroll">
      <div class="lv-timing">
        <div class="lv-transport">
          ${button('play', t('재생', 'Play'), icon('play', 16))}
          ${button('speed', t('재생 속도 변경', 'Playback speed'), '¼×')}
          <div id="lv-clock"></div>
          ${button('max', t('최대 부피', 'Fullest'))}
          ${button('min', t('최소 부피', 'Emptiest'))}
        </div>
        <div class="lv-plot">
          <div class="lv-curves"></div>
          <div class="lv-cursor"><i></i></div>
          ${range('phase', t('한 박동 내 시각', 'Time in beat'), 0, 1000)}
          <div class="lv-ticks"></div>
        </div>
        <div class="lv-caption"></div>
      </div>
      <div class="lv-panel">
        ${S.LVTrials.markup(l, button)}
        <div id="lv-mode"></div>
        <div class="lv-values"></div>
        <div class="lv-change">
          <div id="lv-plan">
            <div class="lv-row"><label for="lv-minute">${t('전신 시각', 'Scenario time')}</label><strong id="lv-at"></strong>${button('peak', t('최대 심박출량', 'Peak output'))}</div>
            ${range('minute', t('전신 시각', 'Scenario time'), 0, 360)}
          </div>
          <div id="lv-direct">
            ${knob('hr', t('심박수', 'Heart rate'), 40, 200, 'bpm')}
            ${knob('stroke', t('1회 박출량', 'Stroke vol.'), 35, 145, 'mL')}
          </div>
          ${knob('ef', t('가정한 박출률', 'Assumed EF'), 45, 80, '%')}
          <div class="lv-row">
            ${button('restore', t('값 초기화', 'Reset values'))}
            ${btn('lv-time', t('이 시각을 전신에 표시', 'Show time on body'), t('전신에서 보기', 'View on body') + icon('right', 14))}
          </div>
        </div>
        <p class="lv-note"></p>
        <div class="lv-section">
          <svg class="lv-section-map" viewBox="-54 -54 108 108" aria-hidden="true">
            <defs><pattern id="lv-s-grid" width="10" height="10" patternUnits="userSpaceOnUse">
            <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#95bcdd" stroke-opacity=".18" stroke-width=".56"/></pattern></defs>
            <rect x="-54" y="-54" width="108" height="108" fill="url(#lv-s-grid)"/>
            <g id="lv-contours"></g>
          </svg>
          <div><h3>${t('좌심실 가로 단면', 'Short-axis section')}</h3>
            <div id="lv-area"></div>
            ${range('slice', t('기저부에서 심첨까지 위치', 'Position from base to apex'), 12, 90)}
            <div class="lv-row"><span>${t('기저부', 'Base')}</span><strong id="lv-depth"></strong><span>${t('심첨', 'Apex')}</span></div>
          </div>
        </div>
        <div class="lv-row lv-mesh-title"><h3>${t('평균 형상', 'Mean shape')}</h3>
          <div class="lv-group">${button('uk', 'UKBB') + button('young', 'YHC')}</div>
        </div>
        <div id="lv-mesh"></div>
        <details class="lv-more">
          <summary>${t('계산 근거와 한계', 'Evidence & limits')}</summary>
          <p>${t('1회 박출량은 심박출량을 심박수로 나누고 mL로 환산합니다. 최대 부피는 1회 박출량을 가정한 박출률로 나눈 값입니다. 이 설정은 현재 창에만 적용됩니다.', 'Stroke volume equals output divided by heart rate, converted to mL. Maximum volume equals stroke volume divided by the assumed ejection fraction. Edits stay in this window.')}</p>
          <p>${t('다른 연구의 평균 형상에 예시 곡선을 적용했습니다. 수축과 충만 시간은 같은 비율로 늘거나 줄어듭니다. 운동 중 실제 심장 운동을 측정한 값은 아닙니다.', 'A separate example curve drives the mean mesh. Contraction and filling times scale together. The animation does not measure heart motion during exercise.')}</p>
          <p>${t('심근의 전체 부피를 일정하게 유지하며 안팎의 폭을 계산합니다. 조직 무늬는 시각 효과입니다. 심방, 우심실, 판막, 압력, 혈류 속도는 이 모형에 없습니다.', 'The inner and outer radii preserve wall volume. Tissue patterns are illustrative. Atria, right ventricle, valves, pressure and flow velocity are outside this view.')}</p>
          <p>${ref('10.6084/m9.figshare.14933463.v3', 'Cho Kim et al. 2021')} · ${t('MRI 메쉬를 정렬하고 평균을 냈습니다. 기저부 일부가 잘려 있어 부피가 실제와 다를 수 있습니다. 집단 차이를 연령 효과로 해석할 수 없습니다.', 'Registered means of MRI reconstructions. The truncated base limits volume accuracy. Differences between cohorts cannot be ascribed to age.')} ${ref('10.1016/j.ultrasmedbio.2022.07.013', t('검사 방법', 'Methods'))}</p>
          <p>${ref('10.1186/s12933-021-01262-1', 'Yan et al. 2021')} · ${t('그림 3의 정상 예시 39점을 읽었습니다. 표 2 대조군 52명의 박출률은 70.8 ± 4.9%, 세로 변형률은 −15.13 ± 2.64%입니다.', '39 points from the normal example in Fig. 3. The 52 controls in Table 2 had EF 70.8 ± 4.9% and longitudinal strain −15.13 ± 2.64%.')}</p>
          <p>${ref('10.1007/s10554-021-02213-3', 'Hofrichter et al. 2021')} · ${t('표 2 대조군 20명의 평균 회전각 크기. 기저부 6.32°, 심첨 5.93°를 서로 반대 방향으로 적용했습니다.', 'Table 2, 20 controls. Mean rotation magnitudes of 6.32° at the base and 5.93° near the apex are applied in opposite directions.')}</p>
          <span class="lv-doi">CC BY 4.0 · creativecommons.org/licenses/by/4.0/</span>
        </details>
      </div>
    </div>
    </section>`;
  }

  function plot(variants, cmr) {
    const ymax = Math.ceil((Math.max(...variants.map((b) => b.full)) * 1.06) / 10) * 10;
    const ymin = Math.max(0, Math.floor((Math.min(...variants.map((b) => b.empty)) * 0.8) / 10) * 10);
    const y = (v) => (ymax - v) / (ymax - ymin);
    const x = (t) => t * 800;
    const pts = (v) =>
      Array.from({ length: 201 }, (_, i) => x(i / 200) + ',' + (y(L.ml(v, i / 200)) * 100).toFixed(2)).join(' ');
    const body = variants
      .map((v, i) => {
        const p = pts(v);
        return `${i === variants.length - 1 ? `<polygon points="0,100 ${p} 800,100" fill="url(#lvgradient)"/>` : ''}
        <polyline points="${p}" fill="none" stroke="${i === variants.length - 1 ? '#ff8d83' : '#82bfe2'}" stroke-width="2" vector-effect="non-scaling-stroke" ${i === variants.length - 1 ? '' : 'stroke-dasharray="5 3"'} />`;
      })
      .join('');
    const dots = cmr
      ? L.trace
          .slice(1, -1)
          .map((v, i) => `<i style="top:${100 * y(v)}%;left:${(i + 1) * 2.5}%"></i>`)
          .join('')
      : '';
    return {
      y,
      html: `<svg viewBox="0 0 800 100" preserveAspectRatio="none" aria-hidden="true">
       <defs><linearGradient id="lvgradient" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#f86b60" stop-opacity=".24"/><stop offset="100%" stop-color="#f86b60" stop-opacity=".02"/></linearGradient></defs>
       <path d="M0 0h800 M0 50h800 M0 100h800" fill="none" stroke="#8dafcc" opacity=".3" stroke-dasharray="3 4"/>
       ${body}</svg>${dots}
       ${[0, 0.5, 1].map((v) => `<small style="top:${v * 100}%">${fmt(ymax - (ymax - ymin) * v)}</small>`).join('')}`,
    };
  }
  function path(c) {
    // The cut of the complete shell has one closed loop on each wall.
    // Gather its directed endpoints in angular order around the long axis.
    const a = [];
    for (let i = 0; i < c.segments.length; i += 4) a.push([c.segments[i], c.segments[i + 1]]);
    a.sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
    return 'M' + a.map(([x, y]) => x.toFixed(2) + ' ' + y.toFixed(2)).join('L') + 'Z';
  }
  function slices(pairs) {
    return pairs
      .map(({ inner, outer }, j) => {
        const primary = j === pairs.length - 1;
        const wall = path(outer),
          lumen = path(inner);
        if (!primary)
          return `<path d="${wall}${lumen}" fill="none" stroke-width=".9" stroke="#82bfe2" stroke-dasharray="2 1.8"/>`;
        return `<path d="${wall}${lumen}" fill-rule="evenodd" fill="#dc6553" fill-opacity=".55" stroke="#ff9d86" stroke-width=".8"/>
        <path d="${lumen}" fill="#83e9d5" fill-opacity=".08" stroke="#83e9d5" stroke-width="1.2"/>`;
      })
      .reverse()
      .join('');
  }
  function create(dialog, l, st) {
    const { t } = l;
    const el = dialog.querySelector('#w-lv');
    const $ = (id) => el.querySelector('#lv-' + id);
    const q = (cls) => el.querySelector('.lv-' + cls);
    const b = (id) => el.querySelector('[data-lv="' + id + '"]');
    const { current, base, effects } = st.result;
    const clock = $('clock');
    const phaseInput = $('phase');
    const defaultView = () => ({ yaw: -0.24, pitch: 0.32, roll: 0.29, zoom: 1 });
    const initial = {
      hr: clip(Math.round(current.data.hr[st.minute]), 40, 200),
      stroke: clip(Math.round(current.data.stroke[st.minute]), 35, 145),
      ef: 66,
    };
    let data = { ...initial };
    let cohort = 0,
      step = 2,
      policy = 0;
    let minute = st.minute,
      phase = 0,
      source = 'now',
      kind = 'wall',
      pair = !!st.pair,
      plane = 0.5;
    let group = 0,
      models = [L.model(0), L.model(0)],
      states = [],
      view = defaultView(),
      chart,
      extent;
    let speed = 0.25,
      playing = false,
      scheduled = 0,
      last = 0,
      disposed = false,
      drag = null,
      gesture = null;
    const stage = $('canvas');
    const engine = R.create(stage, draw);
    const listeners = new AbortController();
    const on = (node, k, fn, opts = {}) => node.addEventListener(k, fn, { ...opts, signal: listeners.signal });
    const shadow = () => source === 'exercise' || (pair && source !== 'cmr');
    const ref = () =>
      st.referencePerson ? t('설정 A', 'Profile A') : st.pinned ? t('고정 기준', 'Pinned') : t('휴식', 'Rest');
    const name = () =>
      source === 'cmr'
        ? t('MRI 예시', 'MRI example')
        : source === 'manual'
          ? t('직접 설정', 'Custom')
          : t('현재 조건', 'Scenario');
    const read = (run, ef) => L.beat(run.data.hr[minute], run.data.stroke[minute], ef);
    const primary = () => states[states.length - 1];
    const press = (key, flag) => b(key).setAttribute('aria-pressed', String(flag));
    $('minute').max = current.n;
    $('slice').value = plane * 100;
    function sync() {
      const cmr = source === 'cmr',
        manual = source === 'manual';
      const study = source === 'exercise' ? S.LVTrials.fit(cohort, step, policy) : null;
      const here = study
        ? study.states[1]
        : cmr
          ? L.sample
          : manual
            ? L.beat(data.hr, data.stroke, data.ef)
            : read(current, data.ef);
      states = study ? study.states : shadow() ? [read(base, 66), here] : [here];
      const maximum = Math.max(...states.map((x) => x.full));
      extent = Math.max(109, 108 * Math.sqrt(maximum / 150));
      el.dataset.source = source;
      for (const k of ['now', 'manual', 'cmr', 'exercise', 'pool', 'wall', 'shell', 'uk', 'young', 'pair']) {
        press(k, [source, kind, group ? 'young' : 'uk', shadow() ? 'pair' : ''].includes(k));
      }
      b('pair').disabled = cmr || !!study;
      q('research').hidden = !study;
      $('mode').hidden = !!study;
      q('values').hidden = !!study;
      q('note').hidden = !!study;
      if (study) S.LVTrials.display(el, l, cohort, step, policy, study);
      $('plan').hidden = source !== 'now';
      $('direct').hidden = !manual;
      q('change').hidden = cmr || !!study;
      el.querySelector('[data-w="lv-time"]').hidden = source !== 'now';
      $('mode').innerHTML =
        `<h3>${name()}</h3><span>${cmr ? t('그림 3 · 근삿값', 'Fig. 3 · Approx.') : t('가상 박동', 'Simulated beat')}</span>`;
      $('minute').value = minute;
      $('at').textContent = l.at(current.start, minute);
      $('minute').setAttribute('aria-valuetext', $('at').textContent);
      for (const field of Object.keys(data)) {
        $(field).value = data[field];
        $(field + '-value').textContent = data[field];
      }
      el.dataset.two = String(shadow());
      const labels = study ? S.LVTrials.labels(t, policy) : shadow() ? [ref(), name()] : [name()];
      const moments = ['full', 'empty', 'stroke', 'output'];
      const heads = [
        t('최대 부피', 'Maximum'),
        t('최소 부피', 'Minimum'),
        t('1회 박출량', 'Stroke volume'),
        t('심박출량', 'Cardiac output'),
      ];
      const cells = (fn) => states.map((v, i) => `<b>${fn(v, i)}</b>`).join('');
      q('values').innerHTML = `${shadow() ? '<div><span></span>' + cells((v, i) => labels[i]) + '</div>' : ''}
        <div><span>${t('심박수', 'Heart rate')} <small>bpm</small></span>${cells((v) => fmt(v.hr, 0))}</div>
        ${moments.map((field, i) => `<div><span>${heads[i]} <small>${i === 3 ? 'L/min' : 'mL'}</small></span>${cells((v) => v[field].toFixed(i === 3 ? 2 : 1))}</div>`).join('')}
        <div><span>${cmr ? t('예시 박출률', 'Example EF') : t('가정한 박출률', 'Assumed EF')} <small>%</small></span>${cells((v) => fmt(v.ef))}</div>`;
      q('note').textContent = cmr
        ? t(
            'Yan 등(2021)의 정상 예시 곡선입니다. 집단 평균과 다릅니다. 양끝을 잇는 800 ms 주기와 그에 따른 심박수·심박출량은 가정값입니다.',
            'Normal example from Yan et al. (2021), separate from group averages. The 800 ms loop, heart rate and output are illustrative.',
          )
        : t(
            '박출률은 측정하지 않았습니다. MRI 예시에서 반올림한 66%로 시작합니다. 변경은 이 창에만 적용됩니다.',
            'EF is unknown. The starting 66% is rounded from the MRI example. Changes only apply here.',
          );
      if (!cmr && states.some((s) => s.full < 45 || s.full > 320)) {
        q('note').textContent +=
          ' ' +
          t(
            '현재 부피가 형상 확인 구간(45–320 mL)을 벗어납니다.',
            'Volume outside the tested geometry range (45–320 mL).',
          );
      }
      const template = L.groups[group];
      $('mesh').innerHTML =
        `<div class="lv-row"><span>${template.group} · n = ${template.n.toLocaleString('en-US')}</span><b>${template.volume.toFixed(2)} mL</b></div>
       <p>${t('크기 조정 전의 평균 형상입니다. 개별 형상 부피 평균은', 'Mean geometry before resizing. Mean volume across individuals')} ${template.mean.toFixed(2)} ± ${template.sd.toFixed(2)} mL. P10–90 · ${num(template.quantiles[0])}–${num(template.quantiles[4])} mL.</p>`;
      q('tags').innerHTML = shadow() ? labels.map((v) => `<b>${v}</b>`).join('') : '';
      q('live').innerHTML = states
        .map((v) => `<div><span>${fmt(v.hr, 0)} bpm</span><strong></strong><span>mL</span></div>`)
        .join('');
      chart = plot(states, cmr);
      q('curves').innerHTML = chart.html;
      q('ticks').innerHTML = [0, 0.25, 0.5, 0.75, 1]
        .map((x) => `<span>${shadow() ? x * 100 + '%' : Math.round(here.period * x)}</span>`)
        .join('');
      q('caption').textContent = study
        ? t(
            '부피 양 끝만 운동 연구값 · 중간은 별도 MRI 예시로 보간',
            'Study endpoints only · interpolated with a separate MRI example',
          )
        : cmr
          ? t(
              '점 39개 · MRI 그림에서 읽은 좌심실 부피 (mL / ms)',
              '39 dots · LV volume read from MRI figure (mL / ms)',
            )
          : shadow()
            ? t('같은 박동 비율에서 비교합니다. 기준 주기 ', 'Matched beat phase. Baseline period ') +
              Math.round(states[0].period) +
              ' ms'
            : t(
                '좌심실 부피 (mL) · MRI 예시를 현재 주기로 조정',
                'LV volume (mL) · MRI example scaled to this beat',
              );
      draw();
    }

    function draw() {
      if (disposed || !states.length) return;
      const planes = [];
      const readouts = q('live').querySelectorAll('strong');
      const list = states.map((state, i) => {
        const model = models[i];
        L.pose(model, phase, state);
        const slice = L.section(model, plane);
        planes.push(slice);
        readouts[i].textContent = num(model.volume);
        return { model, opening: kind === 'wall' ? 20 : 0, blood: kind === 'pool', cut: slice.y };
      });
      const scale = engine.draw(list, view, extent);
      if (scale) q('scale').firstElementChild.style.width = scale * 20 + 'px';
      $('contours').innerHTML = slices(planes);
      $('area').innerHTML = planes.map((s) => `<b>${num(s.inner.area / 100)}</b>`).join(' / ') + ' cm²';
      $('depth').textContent = Math.round(plane * 100) + '%';
      const c = primary(),
        time = Math.round(phase * c.period);
      clock.innerHTML = `<b>${time}</b> <span>/ ${Math.round(c.period)} ms</span>`;
      phaseInput.value = Math.round(phase * 1000);
      phaseInput.setAttribute('aria-valuetext', time + ' ms · ' + num(L.ml(c, phase)) + ' mL');
      const marker = q('cursor');
      marker.style.left = phase * 100 + '%';
      marker.firstElementChild.style.top = chart.y(L.ml(c, phase)) * 100 + '%';
    }
    function animate(now) {
      scheduled = 0;
      if (!playing || disposed) return;
      if (document.hidden || !dialog.open) {
        play(false);
        return;
      }
      const dt = now - last;
      if (dt >= (engine.software ? 45 : 16)) {
        phase = (phase + (Math.min(dt, 250) * speed) / primary().period) % 1;
        last = now;
        draw();
      }
      scheduled = requestAnimationFrame(animate);
    }
    function play(value) {
      if (scheduled) cancelAnimationFrame(scheduled);
      scheduled = 0;
      playing = value;
      const label = playing ? t('일시정지', 'Pause') : t('재생', 'Play');
      const node = b('play');
      node.setAttribute('aria-label', label);
      node.title = label;
      node.innerHTML = icon(playing ? 'pause' : 'play', 16);
      press('play', playing);
      if (playing) {
        last = performance.now();
        scheduled = requestAnimationFrame(animate);
      }
    }
    function orbit(x, y) {
      view.yaw += x;
      view.pitch = clip(view.pitch + y, -1.55, 1.55);
      draw();
    }
    function zoom(v) {
      view.zoom = clip(v, 0.6, 2.5);
      draw();
    }
    function action(k) {
      if (k === 'play') return play(!playing);
      if (k === 'speed') {
        speed = speed === 1 ? 0.25 : speed * 2;
        b(k).textContent = speed + '×';
        return;
      }
      if (k === 'home') {
        view = defaultView();
        return draw();
      }
      if (k === 'in' || k === 'out') return zoom(view.zoom * (k === 'in' ? 1.2 : 1 / 1.2));
      if (k === 'min' || k === 'max') {
        play(false);
        phase = k === 'min' ? L.peak : 0;
        return draw();
      }
      if (k.startsWith('policy')) policy = Number(k.slice(-1));
      else if (k.startsWith('step')) step = Number(k.slice(-1));
      else if (k === 'pair') pair = !pair;
      else if (k === 'restore') {
        data = { ...initial };
        minute = st.minute;
      } else if (k === 'peak') minute = effects.flow.max;
      else if (k === 'uk' || k === 'young') {
        group = k === 'uk' ? 0 : 1;
        models = [L.model(group), L.model(group)];
      } else if (['now', 'manual', 'cmr', 'exercise'].includes(k)) {
        if (k === 'manual' && source === 'now') {
          const v = primary();
          data.hr = clip(Math.round(v.hr), 40, 200);
          data.stroke = clip(Math.round(v.stroke), 35, 145);
        }
        source = k;
        q('scroll').scrollTop = 0;
        q('panel').scrollTop = 0;
      } else if (['wall', 'shell', 'pool'].includes(k)) kind = k;
      sync();
    }
    on(el, 'click', (e) => {
      const node = e.target.closest('[data-lv]');
      if (node && !node.disabled) action(node.dataset.lv);
    });
    on(el, 'input', (e) => {
      const field = e.target.id.slice(3),
        v = Number(e.target.value);
      if (field === 'cohort') {
        cohort = v;
        sync();
        return;
      }
      if (field === 'phase') {
        play(false);
        phase = v / 1000;
        return draw();
      }
      if (field === 'slice') {
        plane = v / 100;
        return draw();
      }
      if (field === 'minute') minute = v;
      if (Object.hasOwn(data, field)) data[field] = v;
      sync();
    });
    on(stage, 'keydown', (e) => {
      const offsets = { ArrowLeft: [-0.16, 0], ArrowRight: [0.16, 0], ArrowUp: [0, 0.16], ArrowDown: [0, -0.16] };
      if (Object.hasOwn(offsets, e.key)) {
        orbit(...offsets[e.key]);
        e.preventDefault();
      }
      if (e.key === 'Home') {
        action('home');
        e.preventDefault();
      }
    });
    on(
      stage,
      'wheel',
      (e) => {
        e.preventDefault();
        zoom(view.zoom * Math.exp(clip(-e.deltaY * 0.0015, -0.2, 0.2)));
      },
      { passive: false },
    );
    const fingers = new Map();
    const distance = () => {
      const [a, b] = [...fingers.values()];
      return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));
    };
    on(stage, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      stage.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      drag = [e.clientX, e.clientY];
      if (fingers.size === 2) gesture = { size: distance(), zoom: view.zoom };
    });
    on(stage, 'pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return;
      const point = [e.clientX, e.clientY];
      fingers.set(e.pointerId, point);
      if (fingers.size === 2 && gesture) zoom((gesture.zoom * distance()) / gesture.size);
      else if (fingers.size === 1 && drag) orbit((drag[0] - point[0]) * 0.009, (point[1] - drag[1]) * 0.009);
      drag = point;
    });
    const release = (e) => {
      if (!fingers.delete(e.pointerId)) return;
      gesture = null;
      drag = fingers.values().next().value ?? null;
    };
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) on(stage, event, release);
    on(stage, 'dblclick', () => action('home'));
    on(document, 'visibilitychange', () => {
      if (document.hidden) play(false);
    });
    const resize = new ResizeObserver(draw);
    resize.observe(stage);
    sync();
    play(!matchMedia('(prefers-reduced-motion: reduce)').matches);
    return {
      minute: () => minute,
      dispose() {
        disposed = true;
        listeners.abort();
        resize.disconnect();
        if (scheduled) cancelAnimationFrame(scheduled);
        engine.dispose();
      },
    };
  }
  S.LVLab = Object.freeze({ create, markup });
})(globalThis);
