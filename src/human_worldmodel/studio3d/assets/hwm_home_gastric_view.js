/* A bounded, separate MRI reference clock inside the intake forecast. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    U = S.HomeGastric;
  const ink = ['#ffc478', '#77f6da', '#c8afff'];
  const f = (x) => Number(x.toFixed(2));
  function markup(t, b, icon, flat) {
    const k = (name, ...args) => b('gas-' + name, ...args);
    return `<section id="hg-study" hidden aria-label="${t('위 운동 연구 재생', 'Gastric motion study')}">
      <div class="hg-head">
        ${k('exit', t('섭취량으로 돌아가기', 'Return to intake'), icon('left', 16))}
        <b>${t('위 수축', 'Stomach wave')}</b>
        ${flat ? '' : k('cut', t('위 절개면 전환', 'Toggle stomach cutaway'), t('절개', 'Cut'), 'aria-pressed="true"')}
        ${k('save', t('세 단면의 한 주기 내보내기', 'Export one cycle for all sections'), 'CSV')}
      </div>
      <div class="hg-options">
        <div role="group" aria-label="${t('연구 식사', 'Study meal')}">
          ${k('solid', t('달걀흰자 샌드위치', 'Egg white sandwich'), t('고형식', 'Solid'))}
          ${k('liquid', t('액상 식사', 'Liquid meal'), t('유동식', 'Liquid'))}
        </div>
        <select id="hg-window" aria-label="${t('연구에서 캡슐을 삼킨 뒤 촬영한 구간', 'Scan after capsule ingestion')}">
          ${S.GastricCycles.slice(0, 5)
            .map(
              (m, i) =>
                `<option value="${i}">${t('캡슐 후 ', 'Capsule +')}${m.start}–${m.minute}${t('분', ' min')}</option>`,
            )
            .join('')}
        </select>
      </div>
      <div class="hg-ref"><span>${t('MRI 연구 · 12명 평균', 'MRI study · 12 adults')}</span><span>${t('집 시계 정지', 'Home paused')}</span></div>
      <div id="hg-data"></div>
      <div id="hg-cells" role="group" aria-label="${t('위 전정부 세 단면', 'Three antral sections')}">
       ${U.positions
         .map((x, i) =>
           k(
             's' + i,
             t('단면 ', 'Section ') + (i + 1) + ' · x = ' + x + ' mm',
             `<span>${t('단면 ', 'Slice ')}${i + 1}</span><canvas id="hg-img-${i}" width="210" height="154" aria-hidden="true"></canvas>
          <strong id="hg-red-${i}"></strong><small id="hg-area-${i}"></small>`,
             `style="--hg-ink:${ink[i]}"`,
           ),
         )
         .join('')}
      </div>
      <div class="hg-cap"><b>${t('단면적 감소율', 'Area reduction')}</b><span>${t('모형 간격 10 mm', 'Model spacing 10 mm')}</span></div>
      <div id="hg-plot">
        <svg viewBox="0 0 300 86" preserveAspectRatio="none" aria-hidden="true">
          <path class="hg-grid" d="M0 4H300M0 43H300M0 82H300"/>
          <g id="hg-lines">${ink.map((c, i) => `<path id="hg-line-${i}" stroke="${c}"/>`).join('')}</g>
          <path id="hg-needle"/>
          <circle id="hg-dot" r="3.5"/>
        </svg>
        <input id="hg-t" type="range" min="0" max="1" step="0.001" aria-label="${t('수축 주기 이동', 'Seek contraction cycle')}">
      </div>
      <div class="hg-cap"><span>0 s</span><strong id="hg-elapsed"></strong><span id="hg-period"></span></div>
      <div class="hg-buttons">
        ${k('play', t('수축 재생', 'Play contraction'), icon('play', 16))}
        ${k('relax', t('주기 시작', 'Start of cycle'), t('처음', 'Start'))}
        ${k('peak', t('선택한 단면이 가장 좁을 때', 'Minimum area here'), t('최대 수축', 'Peak'))}
        ${k('speed', t('주기 재생 속도', 'Cycle playback speed'), '1×')}
      </div>
      <div id="hg-result"></div>
      <small>${t('별도 실험 · −30분에 식사를 시작하고 0분에 물 240 mL와 캡슐을 삼켰습니다. ≈는 그림에서 읽은 근삿값입니다.', 'Separate study. Meals began at −30 min. Capsule and 240 mL water at 0 min. ≈ indicates a figure estimate.')}</small>
      <details id="hg-cite"><summary>${t('MRI 조건과 계산 방법', 'MRI conditions and calculation')}</summary>
       <p id="hg-spread"></p>
       <p>${t('누워서 촬영한 집단 평균을 사용했습니다. 겉보기 속도는 빈도와 거리로 계산한 값입니다. 모형은 부피를 고정하고 단면 3에서 출구 쪽 1로 파동을 보냅니다. 점선은 이완 윤곽입니다. 각 단면에서 한 주기 면적 중 상위 10%의 중앙값 대비 감소율을 표시합니다.', 'Supine group averages. Apparent speed comes from frequency and distance. The constant-volume model sends the wave from 3 to 1 toward the pylorus. Dashes show the resting outline. Reductions use the median of each section’s largest 10% of areas per cycle.')}</p>
       <cite>Neubauer et al. · Int J Pharm X 2026<br><span id="hg-paper"></span><br>Figs. 5–7 · CC BY 4.0 · PMCID PMC13195351<br>DOI ${U.doi}</cite>
      </details>
    </section>`;
  }
  // Cut segments follow triangle order. Recover their loop once, using
  // the common endpoints, instead of sorting by angle around a centroid.
  function outline(lines) {
    const point = (x, y) => Math.round(x * 1e6) + ',' + Math.round(y * 1e6);
    const starts = new Map(lines.map(([x, y], i) => [point(x, y), i]));
    const ordered = [];
    let j = 0;
    for (let i = 0; i < lines.length; i++) {
      ordered.push(j);
      const row = lines[j];
      j = starts.get(point(row[2], row[3]));
    }
    return ordered;
  }
  function painter(canvas, sample, colour) {
    const ctx = canvas.getContext('2d');
    const order = outline(sample.lines);
    const center = [0, 1].map((k) => {
      const v = sample.lines.map((p) => p[k]);
      return 0.5 * (Math.min(...v) + Math.max(...v));
    });
    function trace(lines) {
      ctx.beginPath();
      for (const [i, j] of order.entries()) {
        const [h, z] = lines[j];
        const x = 105 + 3.27 * (z - center[1]),
          y = 77 - 3.27 * (h - center[0]);
        if (!i) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
    return (lines) => {
      ctx.clearRect(0, 0, 210, 154);
      trace(sample.lines);
      ctx.fillStyle = colour + '16';
      ctx.fill();
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = colour + '9e';
      ctx.stroke();
      ctx.setLineDash([]);
      trace(lines);
      const fade = ctx.createRadialGradient(113, 68, 4, 105, 77, 63);
      fade.addColorStop(0, colour + '67');
      fade.addColorStop(1, colour + '15');
      ctx.fillStyle = fade;
      ctx.fill();
      ctx.strokeStyle = colour;
      ctx.lineWidth = 3.5;
      ctx.stroke();
    };
  }
  function create({ pane, b, t, flat, pause, redraw, save, icon }) {
    const $ = (key) => pane.querySelector('#hg-' + key);
    const study = $('study'),
      slider = $('t'),
      action = (k) => b('gas-' + k);
    $('paper').textContent = S.SourcesData.items.find((item) => item.doi === U.doi)?.title ?? '';
    let index = 4,
      phase = 0.5,
      mark = 1,
      wall = true,
      speed = 1;
    let playing = false,
      last = 0,
      info,
      lastSignal,
      paints;
    let original = 0;
    const label = (k, v) => {
      $(k).textContent = v;
    };
    const pressed = (k, v) => action(k).setAttribute('aria-pressed', String(v));
    const percentage = (v) => (100 * v).toFixed(1) + '%';
    const seconds = (v) => v.toFixed(2) + ' s';
    const y = (r) => f(82 - 78 * r);
    function chart() {
      info = U.profile(index);
      const { motion: m, columns, period } = info;
      if (!paints) paints = columns.map((c, i) => painter($('img-' + i), c.rest, ink[i]));
      for (const [i, c] of columns.entries()) {
        const points = c.areas.map((v, j) => f((j * 300) / U.steps) + ',' + y(c.reduction(v)));
        $('line-' + i).setAttribute('d', 'M' + points.join('L'));
      }
      label('period', seconds(period));
      const pair = (a) => a[0].toFixed(2) + ' ± ' + a[1].toFixed(2);
      const meal = m.arm ? t('유동식', 'Liquid meal') : t('달걀흰자 샌드위치', 'Egg white sandwich');
      const summary =
        m.cpm.length === 2
          ? t('평균 ± 표준편차', 'Mean ± SD') +
            ' · ' +
            pair(m.cpm) +
            t('회/분', ' cycles/min') +
            ' · ' +
            pair(m.speed) +
            ' mm/s · ' +
            t('단면 1 ', 'Slice 1 ') +
            pair(m.occlusion) +
            '%'
          : t('그림 5~7에서 읽은 평균', 'Means read from Figs. 5–7');
      label('spread', meal + ' · ' + summary);
      pressed('solid', m.arm === 0);
      pressed('liquid', m.arm === 1);
      $('window').value = index % 5;
      markSlice(mark);
    }
    function markSlice(i) {
      mark = i;
      for (let k = 0; k < 3; k++) pressed('s' + k, i === k);
      $('lines').append($('line-' + i));
      $('dot').setAttribute('fill', ink[i]);
      const column = info.columns[i],
        m = info.motion;
      const est = m.cpm.length === 2 ? '' : '≈';
      label(
        'data',
        est +
          m.cpm[0].toFixed(2) +
          t('회/분', ' cpm') +
          ' · ' +
          t('겉보기 ', 'Apparent ') +
          est +
          m.speed[0].toFixed(2) +
          ' mm/s · ' +
          t('평균 ', 'Mean ') +
          (i ? '≈' : est) +
          m.slices[i].toFixed(1) +
          '%',
      );
      label(
        'result',
        t('단면 ', 'Slice ') +
          (i + 1) +
          t(' · 최대 수축 ', ' · Peak ') +
          seconds(column.peak * info.period) +
          t(' · 모형 평균 ', ' · Model mean ') +
          percentage(column.mean),
      );
    }
    function draw() {
      if (study.hidden) return;
      if (playing) {
        const now = performance.now();
        phase = Math.min(1, phase + (Math.max(0, now - last) * speed) / (1000 * info.period));
        last = now;
        if (phase >= 1) play(false);
      }
      if (
        lastSignal &&
        lastSignal.phase === phase &&
        lastSignal.mark === mark &&
        lastSignal.index === index &&
        lastSignal.wall === wall
      )
        return;
      const sample = U.signal(index, phase, mark, wall);
      lastSignal = sample;
      let active;
      for (const [i, c] of info.columns.entries()) {
        const q = c.read(phase);
        label('red-' + i, percentage(q.reduction));
        label('area-' + i, q.cm2.toFixed(2) + ' cm²');
        paints[i](q.lines);
        if (i === mark) active = q;
      }
      Object.assign(study.dataset, {
        index,
        mark: mark + 1,
        phase,
        seconds: sample.at,
        area: active.cm2,
        reduction: active.reduction,
        wall,
        speed,
      });
      const x = f(300 * phase);
      $('needle').setAttribute('d', 'M' + x + ' 2V84');
      $('dot').setAttribute('cx', x);
      $('dot').setAttribute('cy', y(active.reduction));
      label('elapsed', seconds(sample.at));
      slider.value = phase;
      slider.setAttribute('aria-valuetext', seconds(sample.at) + ' · ' + percentage(active.reduction));
    }
    function play(on) {
      playing = on;
      last = performance.now();
      if (on && phase >= 1) phase = 0;
      const k = action('play');
      k.innerHTML = icon(on ? 'pause' : 'play', 15);
      k.title = on ? t('정지', 'Pause') : t('수축 재생', 'Play contraction');
      k.setAttribute('aria-label', k.title);
      study.dataset.playing = on;
    }
    function close(focus = false) {
      if (study.hidden) return;
      play(false);
      study.hidden = true;
      delete pane.dataset.gastric;
      pane.scrollTop = original;
      if (focus) b('gas-open').focus({ preventScroll: true });
      redraw();
    }
    function open() {
      pause();
      original = pane.scrollTop;
      pane.dataset.gastric = 'true';
      study.hidden = false;
      pane.scrollTop = 0;
      chart();
      play(false);
      action('play').focus({ preventScroll: true });
      draw();
      redraw();
    }
    function click(key) {
      if (key === 'open') return open();
      if (study.hidden) return;
      if (key === 'exit') return close(true);
      if (key === 'play') play(!playing);
      else if (key === 'speed') {
        speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1;
        action(key).textContent = speed + '×';
        last = performance.now();
      } else if (key === 'cut') {
        wall = !wall;
        pressed('cut', wall);
      } else if (key === 'save') {
        save(U.csv(index), 'home-gastric-cycle.csv');
      } else if (/^s[0-2]$/.test(key)) markSlice(+key[1]);
      else {
        play(false);
        if (key === 'peak') phase = info.columns[mark].peak;
        else if (key === 'relax') phase = 0;
        else {
          if (key === 'solid') index %= 5;
          if (key === 'liquid') index = 5 + (index % 5);
          chart();
        }
      }
      redraw();
    }
    $('window').addEventListener('change', () => {
      play(false);
      index = info.motion.arm * 5 + Number($('window').value);
      chart();
      redraw();
    });
    slider.addEventListener('input', () => {
      play(false);
      phase = slider.valueAsNumber;
      redraw();
    });
    return {
      draw,
      click,
      close,
      open,
      get active() {
        return !study.hidden;
      },
      get moving() {
        return playing;
      },
      apply(section) {
        if (!lastSignal || study.hidden || flat) return;
        section.gastric = lastSignal;
        section.transit = [0, 0];
        section.ribs = false;
      },
    };
  }
  S.HomeGastricView = Object.freeze({ markup, create });
})(globalThis);
