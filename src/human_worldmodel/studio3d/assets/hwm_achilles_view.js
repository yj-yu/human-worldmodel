/* Stance links a separate walking reference to one right-leg pose.
 * Only normalized time is shared between the gait and ultrasound studies.
 */
(function (S) {
  'use strict';
  const { btn, icon } = S.WorldView;
  const active = (st) => st.studyMode === 'achilles';
  const Z = S.Achilles,
    D = S.AchillesData;
  const modes = [
    ['calf', '근육', 'Muscles'],
    ['deep', '심층', 'Deep'],
    ['chain', '힘줄', 'Tendon'],
    ['bone', '뼈', 'Bones'],
  ];
  const signals = {
    emg: [
      '비복근 근전도',
      'Calf EMG',
      '%MVC',
      '장딴지근 안쪽갈래 근전도, 최대 수의 수축 기준',
      'Medial gastrocnemius EMG relative to maximal voluntary contraction',
    ],
    length: [
      '길이 변화',
      'Length Δ',
      'mm',
      '접지 순간부터의 아킬레스건 길이 변화',
      'Achilles length change from heel strike',
    ],
    force: [
      '아킬레스건 힘',
      'Tendon force',
      'N',
      '관절 모멘트로 추정한 아킬레스건 힘',
      'Achilles force estimated from joint moment',
    ],
  };
  const fmt = (k, x) =>
    (k === 'length' && x > 0 ? '+' : '') + x.toFixed(k === 'force' ? 0 : 1).replace('-', '−');
  const quantiles = (k, data) => data[k + 'Range'].map((x) => fmt(k, x)).join(' – ');
  const hint = (t, key) => t(signals[key][3], signals[key][4]);
  function markup(t) {
    const tag = (key, ko, en, html = '', cls = '', attrs = '') =>
      btn('achilles-' + key, t(ko, en), html, cls, attrs);
    const ref = t(
      '성인 14명, 양쪽 평균. 걷기 4.0 km/h 집단의 접지기만 재생합니다. 자세는 다른 보행 자료에서 왔습니다.',
      'Bilateral average in 14 adults at 4.0 km/h. Stance only. Poses are from a separate walking study.',
    );
    const adjust = t(
      '이전에 측정한 양쪽 평균 힘 곡선의 최댓값 (N)',
      'Peak of the previous bilateral force curve (N)',
    );
    return `<section id="w-achilles" aria-label="${t('오른쪽 아킬레스건과 보행', 'Right Achilles tendon during stance')}" hidden>
    <div id="wat-stage">
     <svg id="wat-leads" aria-hidden="true">
      <path id="wat-ruler"/><circle id="wat-h" r="3"/><circle id="wat-j" r="3"/>
      ${Object.keys(signals)
        .map((k) => `<g data-at="${k}"><path id="wat-${k}Line"/><circle id="wat-${k}Dot" r="3"/></g>`)
        .join('')}
     </svg>
     ${Object.entries(signals)
       .map(([k, [ko, en, unit]]) =>
         btn(
           'achilles-peak-' + k,
           hint(t, k) + t(' · 최대 시점으로', ' · Go to peak'),
           `<span>${t(ko, en)}</span><strong id="wat-${k}"></strong> <em>${unit}</em><small id="wat-${k}Note"></small>`,
           'wat-mark',
           `data-at="${k}"`,
         ),
       )
       .join('')}
     <div id="wat-caption"><span id="wat-origin" title="${ref}"></span><span id="wat-selection" hidden></span></div>
    </div>
    <div id="wat-dock">
     <div class="wat-layers">
      ${modes.map(([k, ko, en]) => tag('mode-' + k, ko, en)).join('')}
      ${tag('focus', '힘줄 확대 또는 원래 크기', 'Toggle close-up', icon('focus', 15) + `<span>${t('확대', 'Zoom')}</span>`)}
      ${tag('body', '전신 자세로 돌아가기', 'Return to the body', icon('walk', 15) + '<span></span>')}
     </div>
     <div class="wat-numbers">
      ${tag('channel', '다음 곡선 보기', 'Next signal', '<b id="wat-name"></b>' + icon('down', 12))}
      <span id="wat-summary" title="${ref}"></span><span id="wat-range"></span>
      ${tag('prior', '이전 측정값으로 12주 뒤 힘 추정 켜기 또는 끄기', 'Toggle 12-week estimate from a prior measurement', '<span></span>', '', 'aria-controls="wat-adjust" aria-expanded="false"')}
     </div>
     <div id="wat-adjust" hidden>
      <label for="wat-peak" title="${adjust}">${t('이전 최대', 'Prior peak')} <b id="wat-entry"></b></label>
      <input id="wat-peak" type="range" min="${D.prior?.min ?? 0}" max="${D.prior?.max ?? 0}" step="1" value="${Math.round(D.prior?.mean ?? 0)}" aria-label="${adjust}">
      <span title="${t('12주 뒤 동일한 보행 시점. 14명으로 시험한 연구용 추정치입니다.', 'Research estimate at this phase after 12 weeks. Tested in 14 participants.')}">${t('12주 추정', '12 wk est.')} <b id="wat-estimate"></b></span>
     </div>
     <div id="wat-plot">
      <svg viewBox="0 0 300 32" preserveAspectRatio="none" aria-hidden="true">
        <path stroke="#8298af" opacity=".6" id="wat-zero" stroke-dasharray="2 3"/>
        <path id="wat-band" fill="var(--at)" opacity=".17"/>
        <path id="wat-curve" fill="none" stroke="var(--at)" stroke-width="1.85"/>
        <path id="wat-alt" fill="none" stroke="#a9bfff" stroke-width="2" stroke-dasharray="4 3"/>
        <path id="wat-needle" stroke="#ecf7ff" d="M0 0V32"/>
      </svg>
      <i id="wat-point"></i>
      <input id="wat-phase" type="range" min="0" max="100" step=".1" value="0" aria-label="${t('접지에서 발끝 이탈까지 오른발 입각기', 'Right stance from heel strike to toe-off')}">
     </div>
     <div class="wat-time">
      ${tag('play', '입각기 ⅛배속 재생', 'Play stance at ⅛ speed', icon('play', 14))}
      ${tag('start', '뒤꿈치 접지', 'Heel strike', t('접지', 'Contact'))}
      <output id="wat-now" for="wat-phase"></output>
      ${tag('end', '발끝 이탈', 'Toe-off', t('발끝 이탈', 'Toe-off'))}
      ${tag('max', '선택한 곡선의 최댓값', 'Peak of the current trace', t('최대', 'Peak'))}
     </div>
    </div>
    </section>`;
  }

  const lerpPoint = (a, b, t) => a.map((x, i) => x + t * (b[i] - x));
  function create(host, st, actions) {
    const { t, ko } = st.l;
    const root = host.querySelector('#w-achilles');
    const ui = Object.fromEntries([...root.querySelectorAll('[id]')].map((el) => [el.id.slice(4), el]));
    const buttons = Object.fromEntries(
      [...root.querySelectorAll('button')].map((el) => [el.dataset.w.slice('achilles-'.length), el]),
    );
    buttons.prior.hidden = !D.prior;
    const press = (k, v) => buttons[k].setAttribute('aria-pressed', String(!!v));
    const colors = Z.channels;
    let phase = 0,
      mode = 'calf',
      channel = 'force',
      prior = null,
      focal = false;
    let m = null,
      frame = null,
      q = null,
      trace = null,
      sig = '',
      dock = 0,
      inset = 0,
      wasMoving = false;
    let motion = null;
    const walk = () => {
      const item = S.WorldStride.sample(st.result.current, st.minute);
      return item && !item.group.stairs && !item.group.running && !item.group.riding ? item : null;
    };
    const gait = () => (motion ? (phase * motion.group.motion.stance) / 100 : null);
    function clear() {
      st.part = null;
      st.focus = -1;
    }
    function fit() {
      st.view = { ...S.Body.initialView(), yaw: Math.PI + 0.72, pitch: -0.04 };
      st.pan = false;
      clear();
    }
    function open(gaitPhase, fromCalf = null) {
      actions.play(false);
      wasMoving = st.motion;
      st.studyMode = 'achilles';
      st.motion = false;
      st.labels = true;
      st.tall = false;
      motion = walk();
      mode = fromCalf?.mode ?? 'calf';
      channel = 'force';
      prior = null;
      focal = !!fromCalf?.focal;
      // Unmeasured swing is not synthesized. The next stance starts at zero.
      phase =
        motion && Number.isFinite(gaitPhase)
          ? gaitPhase <= motion.group.motion.stance
            ? (100 * gaitPhase) / motion.group.motion.stance
            : 0
          : (fromCalf?.phase ?? Z.peaks.force);
      fit();
      sig = '';
    }
    function close() {
      st.motion = wasMoving;
      st.part = null;
      prior = frame = motion = q = null;
      ui.peak.value = String(Math.round(D.prior?.mean ?? 0));
    }
    function seek(p) {
      actions.play(false);
      st.motion = false;
      phase = p;
    }
    function slider(el) {
      if (!active(st)) return false;
      if (el === ui.phase) seek(el.valueAsNumber);
      else if (el === ui.peak && prior !== null) {
        seek(phase);
        prior = el.valueAsNumber;
      } else return false;
      return true;
    }
    function command(k) {
      if (!active(st)) return false;
      if (k === 'motion') k = 'achilles-play';
      if (!k.startsWith('achilles-')) return false;
      k = k.slice('achilles-'.length);
      if (k === 'focus') {
        focal = !focal;
        fit();
      } else if (k === 'back') {
        if (prior !== null) prior = null;
        else if (st.part) clear();
        else if (focal || st.view.zoom !== 1) {
          focal = false;
          fit();
        } else actions.command('region-state');
      } else if (k === 'channel') {
        channel = colors[(colors.indexOf(channel) + 1) % colors.length];
        prior = null;
      } else if (k === 'prior' && D.prior) {
        channel = 'force';
        seek(phase);
        prior = prior === null ? ui.peak.valueAsNumber : null;
      } else if (k === 'start') seek(0);
      else if (k === 'end') seek(100);
      else if (k === 'max') seek(Z.peaks[channel]);
      else if (k === 'play') {
        actions.play(false);
        if (!st.motion && phase >= 100) phase = 0;
        st.motion = !st.motion;
      } else if (k.startsWith('mode-') && S.AchillesMesh.modes.includes(k.slice(5))) {
        mode = k.slice(5);
        clear();
      } else if (k.startsWith('peak-') && Z.channels.includes(k.slice(5))) {
        channel = k.slice(5);
        if (channel !== 'force') prior = null;
        seek(Z.peaks[channel]);
      } else return false;
      return true;
    }
    function advance(dt) {
      if (!frame) return false;
      const { cadence, stance } = frame.group.motion;
      const stepRate = motion?.cadence ?? cadence;
      // Real time × 1/8. Two steps per complete gait cycle, only the
      // right stance portion has a measured trace.
      phase = Math.min(100, phase + (dt * stepRate * 10000) / (8 * 120 * stance));
      if (phase >= 100) st.motion = false;
      return !st.motion;
    }
    function header() {
      const name = t(...signals[channel].slice(0, 2));
      const speed = frame.group.speed.toFixed(1);
      const prefix = motion ? t('걷기', 'Walk') : t('참고 보행', 'Replay');
      ui.origin.textContent = t(
        `${prefix} · 자세 ${speed} / 연구 4.0 km/h · 14명`,
        `${prefix} · Pose ${speed} / Study 4.0 km/h · n=14`,
      );
      ui.selection.hidden = !st.part;
      ui.selection.textContent = st.part ? (ko ? st.part.ko : st.part.name) : '';
      buttons.body.querySelector('span').textContent = motion ? t('전신 보행', 'Stride') : t('전신', 'Body');
      ui.adjust.hidden = prior === null;
      buttons.prior.setAttribute('aria-expanded', String(prior !== null));
      buttons.prior.querySelector('span').textContent =
        prior === null ? t('이전 힘 입력', 'Prior peak') : t('추정 끄기', 'Hide est.');
      for (const [k] of modes) press('mode-' + k, mode === k);
      for (const k of colors) press('peak-' + k, k === channel);
      press('focus', focal);
      press('prior', prior !== null);
      const play = st.motion ? t('일시 정지', 'Pause') : t('입각기 ⅛배속 재생', 'Play stance at ⅛ speed');
      buttons.play.title = buttons.play.ariaLabel = play;
      buttons.play.innerHTML = icon(st.motion ? 'pause' : 'play', 14) + '<span>⅛×</span>';
      ui.name.textContent = name;
      ui.name.title = hint(t, channel);
      ui.dock.dataset.at = channel;
      trace = Z.trace(channel, prior);
      ui.curve.setAttribute('d', trace.line);
      ui.band.setAttribute('d', trace.area);
      ui.alt.setAttribute('d', trace.predicted);
      ui.zero.setAttribute('d', 'M0 ' + trace.zero + 'H300');
    }

    function tick() {
      if (!active(st)) {
        if (!root.hidden) root.hidden = true;
        frame = q = null;
        return;
      }
      root.hidden = false;
      motion = walk();
      m ??= S.AchillesMesh.mesh();
      frame = m.frame(motion?.group ?? S.WalkwayMotion.speeds[0], phase, mode);
      q = Z.read(phase, prior);
      const stamp = [st.part?.id, channel, mode, focal, prior, motion?.group.speed, st.motion].join('/');
      if (stamp !== sig) {
        sig = stamp;
        header();
      }
      const value = fmt(channel, q[channel]) + ' ' + signals[channel][2];
      ui.now.textContent = t('입각기 ', 'Stance ') + phase.toFixed(1) + '%';
      ui.phase.value = String(phase);
      ui.phase.setAttribute('aria-valuetext', ui.now.textContent + ' · ' + hint(t, channel) + ' ' + value);
      ui.summary.textContent = t('평균 ', 'Mean ') + value;
      ui.range.textContent = t('중간 50% ', 'IQR ') + quantiles(channel, q);
      ui.range.title = t('각 시점의 25~75백분위 범위', 'Pointwise 25th to 75th percentile range');
      ui.point.style.left = phase + '%';
      ui.point.style.top = (trace.project(q[channel]) * 100) / 32 + '%';
      ui.needle.setAttribute('transform', 'translate(' + 3 * phase + ' 0)');
      if (prior !== null) {
        ui.entry.textContent = prior + ' N';
        ui.estimate.textContent = fmt('force', q.estimate) + ' N';
      }
      for (const k of colors) {
        ui[k].textContent = fmt(k, q[k]);
        const mark = buttons['peak-' + k];
        mark.hidden = !st.labels;
        mark.setAttribute('aria-label', mark.title + ' · ' + fmt(k, q[k]) + ' ' + signals[k][2]);
      }
      ui.emgNote.textContent = t('안쪽갈래', 'Medial head');
      ui.forceNote.textContent =
        q.force < 0 ? t('역동역학 부호', 'Signed estimate') : t('역동역학 추정', 'Inverse dynamics');
      ui.lengthNote.textContent = t('거리 ', 'Span ') + frame.span.toFixed(1) + ' mm';
      const side = getComputedStyle(ui.dock).getPropertyValue('--alongside').trim() === '1';
      dock = side ? 0 : ui.dock.offsetHeight + 6;
      inset = side ? ui.dock.offsetWidth + 6 : 0;
      ui.stage.style.bottom = dock + 'px';
      ui.stage.style.right = inset + 'px';
    }
    function annotate(projection) {
      if (!frame) return;
      const { anchors: a } = frame;
      const point = (k) => projection.project(a[k]);
      const line = (el, d) => el.setAttribute('d', d);
      function dot(el, [x, y]) {
        el.setAttribute('cx', x);
        el.setAttribute('cy', y);
      }
      const leads = ui.leads;
      leads.style.display = st.labels ? '' : 'none';
      if (!st.labels) return;
      const h = point('heel'),
        j = point('junction');
      dot(ui.h, h);
      dot(ui.j, j);
      line(ui.ruler, 'M' + h[0] + ' ' + h[1] + 'L' + j[0] + ' ' + j[1]);
      for (const k of colors) {
        const mark = buttons['peak-' + k];
        const dest =
          k === 'length' ? lerpPoint(h, j, 0.52) : k === 'force' ? point('FJ3360') : point('FJ1397');
        const [x, y] = dest;
        const shown =
          mark.offsetWidth > 0 &&
          (k !== 'emg' || mode === 'calf' || mode === 'chain') &&
          x > 0 &&
          x < ui.stage.clientWidth &&
          y > 0 &&
          y < ui.stage.clientHeight;
        const edge = ui[k + 'Line'];
        edge.parentElement.style.display = shown ? '' : 'none';
        if (!shown) continue;
        const left = mark.offsetLeft < ui.stage.clientWidth / 2;
        const px = mark.offsetLeft + (left ? mark.offsetWidth : 0);
        const py = mark.offsetTop;
        line(edge, `M${px} ${py}H${px + (left ? 1 : -1) * Math.min(28, Math.abs(px - x) * 0.38)}L${x} ${y}`);
        dot(ui[k + 'Dot'], dest);
      }
    }
    function center(p) {
      const r = m.ranges.get(p.key);
      if (!r) return frame.anchors.junction;
      const v = frame.layer.vertices;
      const xyz = [0, 0, 0];
      for (let i = 12 * r.first; i < 12 * (r.first + r.n); i += 12)
        for (let k = 0; k < 3; k++) xyz[k] += v[i + k] / r.n;
      return xyz;
    }
    function camera(w, h) {
      const a = frame.anchors;
      const mid = lerpPoint(a.heel, a.junction, 0.5);
      let target = mid;
      if (!focal) {
        target = lerpPoint(a.heel, a.FJ1397, 0.55);
        target[1] = 0.27;
        target[2] += 0.038;
      }
      return S.PulseView.camera(
        st.view,
        w,
        h,
        dock,
        target,
        w - inset,
        focal ? 0.262 : 0.52,
        focal ? 0.253 : 0.556,
      );
    }
    function info() {
      return frame
        ? {
            ...q,
            mode,
            channel,
            span: frame.span,
            gait: frame.gait,
            linked: !!motion,
            stance: frame.group.motion.stance,
            speed: frame.group.speed,
            studySpeed: D.speed,
            focal,
            playing: st.motion,
            triangles: frame.layer.triangles,
            revision: frame.revision,
            part: st.part?.key ?? null,
          }
        : null;
    }
    return {
      tick,
      fit,
      open,
      close,
      command,
      slider,
      gait,
      advance,
      camera,
      annotate,
      center,
      info,
      centerX: (w) => (w - inset) / 2,
      centerY: (h) => (h - dock + (h < 160 ? 18 : h < 320 ? 34 : 47)) / 2,
      options: () => (frame ? { layer: frame.layer, revision: frame.revision } : null),
    };
  }
  S.AchillesView = Object.freeze({ active, create, markup });
})(globalThis.HWMStudio);
