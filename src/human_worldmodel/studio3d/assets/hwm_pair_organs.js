/* Matched close-ups inside the whole-body comparison. Both cameras look
 * at the same reference anatomy. Only state from the two runs at (or
 * before) the playhead is eligible for the readouts and their traces. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    V = S.WorldView,
    B = S.Body,
    M = S.PathwayMesh,
    A = S.PathwayStage,
    H = S.PathwayPanels;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const routes = [
    ['targets', '자동', 'Auto'],
    ['stomach', '소화', 'Digestion'],
    ['pulse', '순환', 'Circulation'],
    ['void', '요로', 'Urinary'],
  ];
  const landmark = ['', 'FJ2564', 'FJ2428', 'FJ3149'];
  // Name, unit, digits, view, associated study surface, color saturation.
  // The stomach and small intestine are not distended from carbohydrate mass.
  const fields = {
    stomach: ['위 탄수화물', 'Stomach carbs', 'g', 1, 1, 'stomach', 60],
    intestine: ['소장 탄수화물', 'Intestinal carbs', 'g', 1, 1, 'intestine', 15],
    systemic: ['혈중 유입', 'Appearance', 'g/min', 3, 1, 'systemic', 1],
    glucose: ['혈당', 'Glucose', 'mg/dL', 1, 2, 'glucose', 45],
    insulin: ['인슐린', 'Insulin', 'µU/mL', 1, 2, 'insulin', 20],
    hr: ['심박수', 'Heart rate', 'bpm', 1, 2, 'glucose', 45],
    output: ['심박출량', 'Cardiac output', 'L/min', 2, 2, 'glucose', 8],
    volume: ['방광 소변량', 'Bladder volume', 'mL', 1, 3, 'bladder', 200],
    mass: ['방광 포도당', 'Glucose mass', 'mg', 2, 3, 'bladder', 10],
    bladder: ['요당 농도', 'Urine glucose', 'mg/dL', 2, 3, 'bladder', 20],
    percent: ['요당 비율', 'Glucose %', '% w/v', 5, 3, 'bladder', 0.02],
    transit: ['요관 포도당', 'In transit', 'mg', 3, 3, 'transit', 1],
    kidney: ['신장 배설', 'Excretion', 'mg/min', 3, 3, 'kidney', 1],
  };
  const defaults = ['', 'stomach', 'glucose', 'volume'];
  // Fixed, metric-specific boxes in reference coordinates. Never fit
  // each bladder separately: the relative size must survive emptying.
  const boxes = {
    stomach: [0.062, 1.17, 0.05, 0.223, 0.193],
    intestine: [0.011, 1, 0.05, 0.287, 0.267],
    systemic: [-0.035, 1.16, 0.032, 0.245, 0.31],
    glucose: [0.017, 1.314, 0.043, 0.212, 0.164],
    insulin: [0.024, 1.118, 0.039, 0.203, 0.187],
    kidney: [0, 1.104, -0.012, 0.187, 0.269],
    transit: [0, 0.989, -0.009, 0.298, 0.19],
    bladder: [-0.001, 0.914, 0.004, 0.157, 0.15],
  };
  const pins = {
    insulin: 'FJ2629',
    intestine: 'FJ2573',
    kidney: 'FJ3147',
    systemic: 'FJ3647',
    transit: 'FJ3146',
  };
  function scaleBar(ctx, projection, right) {
    const { width: w, height: h, scale } = projection;
    if (h < 145 || w < 115) return;
    const mm = [100, 50, 20, 10, 5, 2, 1].find((u) => (u * scale) / 1000 <= w * 0.34);
    if (!mm) return;
    const span = (mm * scale) / 1000,
      y = h - 12;
    ctx.save();
    const width = Math.max(span, 40);
    ctx.translate(right ? w - width - 20 : 0, 0);
    ctx.fillStyle = '#071724c6';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(4, y - 22, width + 12, 27, 5);
    else ctx.rect(4, y - 22, width + 12, 27);
    ctx.fill();
    ctx.font = '11px system-ui';
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#bfe7f9';
    ctx.fillStyle = '#d0edfc';
    ctx.shadowColor = '#061524';
    ctx.shadowBlur = 3;
    ctx.fillText(mm + ' mm', 9, y - 8);
    ctx.beginPath();
    ctx.moveTo(10, y - 4);
    ctx.lineTo(10, y);
    ctx.lineTo(10 + span, y);
    ctx.lineTo(10 + span, y - 4);
    ctx.stroke();
    ctx.restore();
  }
  // Outline the central coronal section of the actual triangle mesh.
  // Each side has its own cut through the centre of the warped wall.
  // Outside the shell range there is no volume-matched lumen to draw.
  function ring(ctx, projection, state) {
    const { m, project } = projection;
    if (m[8] < 0.025) return;
    const edge = S.Urinary.contour(M.build().bladder, 2);
    const point = ([x, y], s) =>
      project([
        (state.center[0] + state.scale[0] * s * x) / 1000,
        (state.center[1] + state.scale[1] * s * y) / 1000,
        state.center[2] / 1000,
      ]);
    const outer = edge.map((line) => line.map((p) => point(p, 1)));
    const inner =
      state.shown === state.volume ? edge.map((line) => line.map((p) => point(p, state.inner))) : null;
    if (inner) {
      ctx.beginPath();
      for (let j = 0; j < outer.length; j++) {
        const [a, b] = outer[j],
          [c, d] = inner[j];
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.lineTo(d[0], d[1]);
        ctx.lineTo(c[0], c[1]);
        ctx.closePath();
      }
      ctx.fillStyle = '#ffc99b40';
      ctx.fill();
    }
    const trace = (lines, c) => {
      ctx.strokeStyle = c;
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      for (const [a, b] of lines) {
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();
    };
    trace(outer, '#ffdeb4');
    if (inner) trace(inner, '#8cf5e6');
  }
  function toggle(t) {
    return V.btn(
      'pair-organs',
      t('같은 시각의 장기 비교', 'Compare organs at this minute'),
      V.icon('stomach', 16) + '<span>' + t('장기 비교', 'Organs') + '</span>',
      'w-preset',
      'hidden aria-pressed="false"',
    );
  }
  function markup(t) {
    const buttons = routes
      .map(([icon, ko, en], i) =>
        V.btn('duo-route-' + i, t(ko, en), V.icon(icon, 15) + '<span>' + t(ko, en) + '</span>'),
      )
      .join('');
    const menu = routes
      .slice(1)
      .map(
        ([, ko, en], j) =>
          `<optgroup label="${t(ko, en)}">${Object.entries(fields)
            .filter(([, row]) => row[4] === j + 1)
            .map(([key, [k, e, u]]) => `<option value="${key}">${t(k, e)} · ${u}</option>`)
            .join('')}</optgroup>`,
      )
      .join('');
    const card = (id) => `<div class="wd-reading" id="wd-${id}">
    <div><small></small><b></b><em></em></div>
    <svg viewBox="0 0 118 40" aria-hidden="true"><path/><circle r="2.7"/></svg>
  </div>`;
    return `<section id="wd-panel" hidden aria-label="${t('같은 배율로 장기 비교', 'Matched organ views')}">
    <div id="wd-tools">
      <div role="group" aria-label="${t('확대할 기관계', 'Organ system')}">${buttons}</div>
      <label><span></span>${V.icon('down', 12)}
        <select id="wd-key" aria-label="${t('장기 비교 지표', 'Organ measurement')}">${menu}</select>
      </label>
      <button type="button" data-w="duo-sample" hidden><span></span>${V.icon('swap', 13)}</button>
    </div>
    <div id="wd-mesh" aria-hidden="true"></div><canvas id="wd-flow" aria-hidden="true"></canvas>
    <span id="wd-part" hidden></span>
    <div id="wd-data">
      ${card('ref')}
      <div id="wd-delta"><small></small><b></b><span></span></div>
      ${card('now')}
    </div>
  </section>`;
  }
  // A timed sample is the mixed fluid just before emptying. Stored
  // concentration[t] refers to that fluid, even when nothing remains.
  // Derive the displayed concentration from the **selected** inventory.
  // A single void removes an assigned fraction of well-mixed fluid at
  // this minute. The control represents progress through that amount,
  // not a continuous prediction of flow or time spent voiding.
  function during({ renal }, m, fraction) {
    if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) throw RangeError('void fraction');
    const blend = (a, b) =>
      a === b || fraction === 0 ? a : fraction === 1 ? b : (1 - fraction) * a + fraction * b;
    const volume = blend(renal.beforeVolume[m], renal.volume[m]);
    const mass = blend(renal.beforeMass[m], renal.mass[m]);
    const bladder = volume > 0 ? (100 * mass) / volume : null;
    return {
      volume,
      mass,
      bladder,
      percent: bladder === null ? null : bladder / 1000,
      shell: clamp(volume, 40, 550),
    };
  }
  function inventory(ledger, m, before) {
    return during(ledger, m, before ? 0 : 1);
  }
  function read(ledger, m, key, fraction) {
    if (fields[key][5] === 'bladder') return during(ledger, m, fraction)[key];
    if (key === 'hr' || key === 'output') return ledger.data[key === 'output' ? 'flow' : 'hr'][m];
    return ledger.series[key][m];
  }
  // Both traces have the same value scale and span. A missing value
  // breaks the polyline instead of drawing a false dip to zero.
  function compare(ledgers, m, key, before, fraction = before ? 0 : 1) {
    const first = Math.max(0, m - 60);
    const values = ledgers.map((l) =>
      Array.from({ length: m - first + 1 }, (_, j) =>
        read(l, first + j, key, first + j === m ? fraction : 1),
      ),
    );
    const full = values.flat().filter(Number.isFinite);
    const lo = full.length ? Math.min(...full) : 0,
      hi = full.length ? Math.max(...full) : 0;
    const span = Math.max(fields[key][6] * 0.14, hi - lo);
    const y = (x) => +(20 - ((x - (lo + hi) / 2) / span) * 31).toFixed(2);
    const sides = values.map((row) => {
      let d = '',
        draw = false;
      row.forEach((v, i) => {
        if (v !== null) d += (draw ? 'L' : 'M') + (114 - 1.8 * (m - first - i)).toFixed(1) + ' ' + y(v);
        draw = v !== null;
      });
      const value = row.at(-1);
      return { value, d, y: value === null ? null : y(value) };
    });
    const delta = sides.some((s) => s.value === null) ? null : sides[1].value - sides[0].value;
    return { first, sides, delta };
  }
  // An active sample in either lane takes priority. In the absence of an
  // ActionTrack (ordinary comparison), only consult the current prefix.
  function follow(st, sample) {
    if (sample) return 3;
    if (st.sequence)
      return S.ActionInset.follow(st.sequence.frame.current.row, st.result.current.events, st.minute);
    const { events } = st.result.current,
      m = st.minute;
    const exercise = events.some(
      (e) => S.Dynamics.events[e.kind].exercise && m >= e.at && m < e.at + e.duration,
    );
    return S.ActionInset.follow({ exercise }, events, m);
  }
  function miniatures(w, h, sides, poses) {
    if (w < 551 || h < 270) return null;
    const space = Math.round(Math.min(204, w * 0.185, h * 0.44));
    const models = sides ? S.WorldSequence.camera(sides, space - 4, h * 0.69, 0) : null;
    const pieces = poses.some((p) => p?.props),
      dynamic = poses.some(Boolean);
    const width = w / 2;
    const scale = models
      ? B.frame(models, space - 4, h * 0.69).scale
      : Math.min((space - 4) / (dynamic ? 1.47 : 0.79), (h * 0.68) / 1.88);
    const zoom = scale / B.frame(B.initialView(), width, h).scale;
    const cameras = [-1, 1].map((sign) => ({
      yaw: models?.yaw ?? (pieces ? -1 : dynamic ? -0.72 : -0.19),
      pitch: models?.pitch ?? 0,
      zoom,
      x: (models?.x || 0) + (sign * (width - space)) / 2 / scale,
      y: (models?.y || 0) + 0.042,
    }));
    return { space, cameras };
  }

  function create(host, st, body) {
    const { t, at, ko } = st.l;
    const q = (id) => host.querySelector('#wd-' + id),
      panel = q('panel'),
      mesh = q('mesh'),
      canvas = q('flow');
    const button = (k) => host.querySelector('[data-w="' + k + '"]');
    const invoke = button('pair-organs'),
      stage = host.querySelector('#w-surface');
    const selector = q('key'),
      flip = button('duo-sample'),
      identify = q('part');
    const ctx = canvas.getContext('2d'),
      lanes = [q('ref'), q('now')],
      meta = q('delta');
    const memo = new WeakMap();
    let ledgers = [],
      runs = [],
      renderer,
      projection,
      view,
      arcs = [],
      mini = null;
    let explicit = 0,
      mode = 0,
      key = '',
      before = false,
      fraction = 1,
      sample = false,
      choice = null,
      selected = null;
    const focusKey = button('duo-focus'),
      cutKey = button('duo-cut');
    let focused = false,
      cut = false,
      shells = [];
    let endState = null,
      values = null,
      geometry = '',
      stamp = '',
      bodyState = null;
    const text = (n, v) => {
      if (n.textContent !== v) n.textContent = v;
    };
    const title = (n, label) => {
      n.title = label;
      n.setAttribute('aria-label', label);
    };
    function home() {
      focused = cut = false;
      view = A.origin(mode);
      selected = null;
      geometry = '';
    }
    function update() {
      if (!st.pair || st.section || st.lens) st.organs = false;
      invoke.hidden = !st.pair || !!st.section;
      host.dataset.organs = String(st.organs);
      invoke.setAttribute('aria-pressed', String(st.organs));
      panel.hidden = !st.organs;
      q('scale').hidden = !st.organs || !st.delta;
      text(invoke.querySelector('span'), st.organs ? t('전신 보기', 'Bodies') : t('장기 비교', 'Organs'));
      title(
        invoke,
        st.organs
          ? t('전신 비교로 돌아가기 (Esc)', 'Return to both bodies (Esc)')
          : t('같은 시각의 장기 비교', 'Compare organs at this minute'),
      );
      const fit = button('home');
      title(
        fit,
        st.organs
          ? t('장기 카메라 초기화 (0)', 'Reset organ camera (0)')
          : t('전신으로 돌아가기 (0)', 'Fit body (0)'),
      );
      focusKey.hidden = !st.organs;
      if (!st.organs) {
        host.dataset.emptying = 'false';
        cutKey.hidden = true;
        focused = cut = false;
        bodyState = null;
        explicit = mode = 0;
        key = stamp = geometry = '';
        choice = selected = null;
        runs = ledgers = arcs = [];
        return;
      }
      title(
        stage,
        t(
          '기준과 현재 장기를 함께 회전하거나 눌러서 선택합니다. 0으로 정렬, Esc로 전신 보기',
          'Orbit the organs together or tap a structure. Press 0 to align, Esc for full bodies.',
        ),
      );
    }
    function choose(k, lock = true) {
      const next = fields[k][4];
      if (next !== mode) {
        mode = next;
        home();
      }
      if (lock) explicit = mode;
      if (fields[k][5] !== 'bladder') cut = false;
      key = k;
      selected = null;
    }
    function command(k) {
      if (k === 'pair-organs') {
        if (st.pair && !st.section) {
          st.organs = !st.organs;
          stage.focus({ preventScroll: true });
        }
      } else if (!st.organs) return false;
      else if (k === 'home') home();
      else if (k === 'duo-focus') {
        const next = !focused;
        home();
        focused = next;
        if (focused) explicit = mode;
      } else if (k === 'duo-cut' && fields[key][5] === 'bladder') {
        cut = !cut;
        focused = true;
        explicit = mode;
        selected = null;
        view = { ...A.origin(mode), yaw: 0, pitch: 0 };
      } else if (k === 'duo-concentration') {
        choose('percent');
        choice = { m: st.minute, fraction: 0 };
        cut = false;
        return command('duo-cut');
      } else if (k === 'duo-sample' && sample) choice = { m: st.minute, fraction: fraction < 1 ? 1 : 0 };
      else if (/^duo-route-[0-3]$/.test(k)) {
        explicit = Number(k.at(-1));
        choose(defaults[explicit || follow(st, sample)], false);
        home();
      } else return false;
      return true;
    }
    function prepare(poses) {
      const timeline = host.querySelector('#w-sequence');
      if (st.sequence && timeline.offsetParent) {
        const floor = timeline.offsetParent.clientHeight - timeline.offsetTop + 5 + 'px';
        const style = panel.parentElement.style;
        if (style.getPropertyValue('--wd-floor') !== floor) style.setProperty('--wd-floor', floor);
      }
      const { current, base } = st.result;
      if (runs[0] !== base || runs[1] !== current) {
        runs = [base, current];
        ledgers = runs.map((r, i) => {
          const track = st.sequence?.track,
            lane = i ? track?.current : track?.reference;
          if (!memo.has(r)) memo.set(r, (lane?.run === r && lane.ledger) || S.Pathway.ledger(r));
          const l = memo.get(r);
          if (lane?.run === r) lane.ledger = l;
          return l;
        });
        choice = null;
        geometry = stamp = '';
      }
      const m = st.minute,
        frame = st.sequence?.frame;
      sample = runs.some((r) => r.samples.some((s) => s.at === m));
      if (choice?.m !== m || !sample) choice = null;
      // A minute seek lands halfway through the display frame. Preserve
      // that pre-void boundary before animating the scheduled release.
      const step = frame ? Math.round(100 * clamp((frame.fraction - 0.55) / 0.36, 0, 1)) / 100 : 0;
      fraction = sample ? (choice?.fraction ?? step) : 1;
      before = sample && fraction === 0;
      const route = explicit || follow(st, sample);
      if (route !== mode) choose(defaults[route], false);
      const signature = [
        m,
        key,
        explicit,
        fraction,
        selected?.id,
        cut,
        focused,
        !!st.referencePerson,
        !!st.pinned?.length,
        st.delta,
      ].join('/');
      if (signature !== stamp) {
        values = compare(ledgers, m, key, before, fraction);
        endState = ledgers.map((l) => during(l, m, fraction));
        renderText(m);
        stamp = signature;
      }
      const drain = host.querySelector('#w-emptying');
      host.dataset.emptying = String(!!(sample && cut && drain));
      if (sample && cut && drain && drain.dataset.active !== m + '/' + fraction) {
        drain.dataset.active = m + '/' + fraction;
        const field = drain.querySelector('input');
        field.value = String(Math.round(fraction * 100));
        field.setAttribute('aria-valuetext', field.value + '%');
        text(drain.querySelector('output'), field.value + '%');
        for (const [i, s] of endState.entries()) {
          const ml = s.volume.toFixed(1) + ' mL';
          const mg = s.mass.toFixed(3) + ' mg';
          const value = drain.querySelectorAll('b')[i];
          text(value, ml + ' · ' + mg);
        }
        drain.querySelector('small').hidden = endState.every((s) => s.volume === s.shell);
      }
      const sides = frame ? [frame.reference, frame.current] : null;
      mini = miniatures(stage.clientWidth, stage.clientHeight, sides, poses);
      const pad = (mini?.space || 0) + 'px';
      if (mesh.style.left !== pad) mesh.style.left = mesh.style.right = pad;
      if (panel.dataset.small !== String(!mini)) {
        panel.dataset.small = String(!mini);
        host.dataset.mini = String(!!mini);
      }
      return mini;
    }
    function renderText(m) {
      const [koName, enName, units, digits] = fields[key];
      const name = t(koName, enName);
      const names = st.referencePerson
        ? t(['설정 A', '설정 B'], ['Profile A', 'Profile B'])
        : [st.pinned?.length ? t('고정 기준', 'Pinned') : t('휴식 기준', 'Rest'), t('현재 조건', 'Scenario')];
      const number = (x, sign = false) => H.num(x, digits, sign);
      const times = at(runs[0].start, values.first) + ' – ' + at(runs[0].start, m);
      focusKey.setAttribute('aria-pressed', String(focused));
      cutKey.hidden = fields[key][5] !== 'bladder';
      cutKey.setAttribute('aria-pressed', String(cut));
      selector.value = key;
      text(selector.parentElement.querySelector('span'), name);
      const inUrinary = mode === 3;
      const cap = t('방광 외형 표시 범위 40–550 mL', 'Bladder shell range 40–550 mL');
      routes.forEach((_, i) => {
        const b = button('duo-route-' + i);
        b.setAttribute('aria-pressed', String(explicit === i));
        b.dataset.current = String(mode === i);
      });
      const examining = sample && inUrinary;
      flip.hidden = !examining;
      if (examining) {
        const now = before
          ? t('배뇨 직전', 'Pre-void')
          : fraction < 1
            ? t('배출 ', 'Void ') + Math.round(fraction * 100) + '%'
            : t('배뇨 직후', 'Post-void');
        text(flip.querySelector('span'), now);
        title(
          flip,
          now + ' · ' + (fraction < 1 ? t('직후 보기', 'Show after') : t('직전 보기', 'Show before')),
        );
      }
      identify.hidden = !selected && !cut;
      if (cut) text(identify, t('방광 관상 단면', 'Bladder section'));
      else if (selected)
        text(identify, (ko && selected.ko ? selected.ko : selected.name) + ' · ' + selected.key);
      lanes.forEach((node, i) => {
        const s = values.sides[i],
          inv = endState[i];
        const { volume, shell } = inv;
        const empty = s.value === null,
          clipped = inUrinary && volume !== shell;
        const extra = clipped ? t('외형 ', 'Shell ') + shell + ' mL' : '';
        const tag = empty ? t('빈 방광', 'Empty') : number(s.value) + ' ' + units;
        const info = [names[i], name, tag, times, t('두 선의 축이 같습니다', 'Shared scale')];
        if (clipped) info.push(extra, cap);
        title(node, info.join(' · '));
        text(node.querySelector('small'), names[i]);
        text(node.querySelector('b'), number(s.value));
        text(
          node.querySelector('em'),
          empty ? t('빈 방광', 'Empty') + (clipped ? ' · ' : '') + extra : extra,
        );
        node.querySelector('path').setAttribute('d', s.d);
        const dot = node.querySelector('circle');
        dot.style.display = empty ? 'none' : '';
        if (!empty) {
          dot.setAttribute('cx', '114');
          dot.setAttribute('cy', String(s.y));
        }
      });
      text(meta.querySelector('small'), 'Δ  ·  ' + units);
      text(meta.querySelector('b'), number(values.delta, true));
      const signed = Number(number(values.delta, true).replace('−', '-'));
      meta.dataset.direction = signed > 0 ? 'up' : signed < 0 ? 'down' : 'flat';
      text(meta.querySelector('span'), times);
      title(
        meta,
        names[1] + ' − ' + names[0] + ' · ' + name + ' · ' + number(values.delta, true) + ' ' + units,
      );
    }

    // The smaller bodies flank the study surfaces. During an organ-only
    // gesture the body camera, poses and signals can all remain unchanged.
    function needsBodies(poses, quick) {
      if (!mini) {
        bodyState = null;
        return false;
      }
      const { cameras } = mini;
      const id = [
        stage.clientWidth,
        stage.clientHeight,
        st.minute,
        fraction,
        st.delta,
        ...st.levels,
        st.cut,
        st.reveal,
        st.metric,
        st.focus,
        st.part?.id,
        st.beat,
        st.referenceBeat,
        ...Object.values(cameras[0]),
        ...Object.values(cameras[1]),
        quick,
      ].join('/');
      if (
        bodyState &&
        bodyState.id === id &&
        poses.every((p, i) => bodyState.poses[i] === p) &&
        bodyState.runs === runs
      )
        return false;
      bodyState = { id, poses, runs };
      return true;
    }
    function scene(i, m) {
      const surface = fields[key][5];
      const snap = A.snapshot(ledgers[i], ledgers[0], m, {
        mode,
        key: surface,
        before,
        delta: st.delta,
        selected: selected?.id,
      });
      if (mode === 1) snap.levels[5] = snap.levels[6] = 0;
      if (mode === 2) {
        snap.levels[6] = 0;
        snap.beat = i ? st.beat : st.referenceBeat;
      }
      if (mode === 3) {
        if (sample && fraction > 0 && fraction < 1) snap.pose = M.pose(endState[i].volume, true);
        // Use the same sampling convention for the shell, heat and text.
        snap.levels.fill(0, 1, 5);
        const [a, b] = endState;
        snap.effects[6] =
          i && a.bladder !== null && b.bladder !== null ? clamp((b.bladder - a.bladder) / 20, -1, 1) : 0;
      }
      snap.effects[snap.focus] = i && values.delta !== null ? clamp(values.delta / fields[key][6], -1, 1) : 0;
      if (focused) {
        for (let j = 0; j < 8; j++)
          snap.levels[j] *= j === snap.focus ? 1 : surface === 'systemic' && j === 7 ? 0.87 : 0.16;
        snap.levels[snap.focus] = 1;
        if (surface === 'glucose') snap.pose.renalOnly = true;
        if (surface === 'bladder') snap.levels[7] = 0;
      }
      if (!st.delta) snap.effects.fill(0);
      if (cut) {
        snap.pose.section = true;
        snap.levels.fill(0);
        snap.levels[6] = 1;
        // A small tolerance keeps the coplanar cut face on both paths.
        snap.plane = [0, 0, -1, snap.pose.center[2] / 1000 + 1e-6];
      }
      return snap;
    }
    function render(poses, quick) {
      const w = mesh.clientWidth / 2,
        h = mesh.clientHeight;
      if (w < 1 || h < 1) return;
      const m = st.minute;
      renderer ??= B.create(mesh, {
        studyLayers: M.comparisonLayers(),
        rig: M.rig,
        pixels: 615000,
        motionPixels: 153000,
        software: body.info().backend === 'Canvas 2D',
      });
      const phase = (v) => (mode === 2 ? Math.round(v * (body.info().software ? 10 : 32)) : 0);
      const id = [stamp, w, h, phase(st.beat), phase(st.referenceBeat), quick, ...Object.values(view)].join(
        '/',
      );
      if (geometry !== id) {
        const camera = A.camera(view, w, h, mode, false, focused ? boxes[fields[key][5]] : null);
        const scenes = [scene(0, m), scene(1, m)];
        projection = renderer.draw(camera, { ...scenes[1], reference: scenes[0] }, quick);
        shells = scenes.map((s) => s.pose);
        arcs = shells.map((pose, i) =>
          focused ? [] : A.pathways(projection, pose, { ledger: ledgers[i], t: m, mode }),
        );
        geometry = id;
      }
      const ratio = clamp(root.devicePixelRatio || 1, 1.4, 2),
        width = panel.clientWidth,
        height = panel.clientHeight;
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineJoin = ctx.lineCap = 'round';
      const seconds = st.sequence?.frame.elapsed ?? m * 0.26;
      arcs.forEach((paths, i) => {
        const x = mesh.offsetLeft + i * w,
          y = mesh.offsetTop;
        ctx.save();
        ctx.translate(x, y);
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.clip();
        for (const [path, color, power] of paths) A.flow(ctx, path, color, (seconds * 0.225) % 1, power);
        if (cut) ring(ctx, projection, shells[i]);
        if (focused) scaleBar(ctx, projection, i);
        ctx.restore();
        if (mini) wire(i, poses[i], x + (i ? w : 0), y + h * 0.5, width, height);
      });
    }
    function wire(i, pose, x, y, width, height) {
      const f = B.frame(mini.cameras[i], width / 2, height);
      const anchor = selected || body.find(pins[fields[key][5]]) || body.find(landmark[mode]);
      const [u, v] = f.project(S.ReachRig.anchor(anchor, pose));
      const px = u + (i * width) / 2;
      const c = i ? '#79f1db' : '#8bc9ff';
      const dx = i ? 1 : -1;
      if (dx * (px - x) < 10 || v < 0 || v > height) return;
      const cy = y + (v - y) * 0.25;
      ctx.lineWidth = 1;
      ctx.strokeStyle = c + 'b5';
      ctx.beginPath();
      ctx.moveTo(px, v);
      ctx.lineTo(px + (x - px) * 0.46, v);
      ctx.lineTo(x + dx * 9, cy);
      ctx.lineTo(x, cy);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, v, 6.6, 0, Math.PI * 2);
      ctx.fillStyle = c + '32';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, v, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
    }
    function local(x, y) {
      if (!projection) return null;
      x -= mesh.offsetLeft;
      y -= mesh.offsetTop;
      if (x < 0 || y < 0 || x >= mesh.clientWidth || y >= mesh.clientHeight) return null;
      return [x, y];
    }
    function pick(x, y) {
      const pos = local(x, y);
      const p = pos ? renderer.pick(...pos) : null;
      const k = p && M.signal(p);
      if (k && fields[k]) {
        if (fields[k][4] === mode) choose(k);
        selected = p;
      } else selected = null;
      return selected;
    }
    function turn(dx, dy) {
      view.yaw = (view.yaw + dx) % (2 * Math.PI);
      view.pitch = clamp(view.pitch + dy, -1.32, 1.32);
    }
    function offset(x, y) {
      view.dx = clamp(view.dx + x, -0.24, 0.24);
      view.dy = clamp(view.dy + y, -0.27, 0.27);
    }
    function pan(x, y) {
      if (projection) offset(x / projection.scale, -y / projection.scale);
    }
    function zoom(factor, x, y) {
      const pos = Number.isFinite(x) ? local(x, y) : null;
      const change = clamp(view.zoom * factor, 0.62, 5.6) / view.zoom;
      if (pos) {
        const { width, height, scale } = projection;
        const k = (1 / change - 1) / scale;
        offset(((pos[0] % width) - width * 0.5) * k, -(pos[1] - height * 0.5) * k);
      }
      view.zoom *= change;
    }
    function info() {
      if (!st.organs || !values || !renderer) return null;
      const meta = renderer.info();
      return {
        minute: st.minute,
        mode,
        key,
        explicit,
        sample,
        before,
        fraction: sample ? fraction : null,
        focused,
        cut,
        lumen: cut ? endState.map((s) => s.volume === s.shell) : null,
        scale: projection?.scale,
        selected: selected?.key || null,
        views: !!mini,
        values: values.sides.map((s) => s.value),
        delta: values.delta,
        inventory: endState.map((s) => ({ ...s })),
        angles: { ...view },
        backend: meta.backend,
        frames: meta.frames,
        columns: meta.columns,
        triangles: meta.triangleCount,
        shaderErrors: meta.shaderErrors,
      };
    }
    return {
      update,
      command,
      prepare,
      needsBodies,
      volume: (left) => endState?.[left ? 0 : 1]?.volume,
      render,
      pan,
      turn,
      zoom,
      home,
      pick,
      info,
      empty(pct) {
        if (sample && cut && Number.isInteger(pct) && pct >= 0 && pct <= 100)
          choice = { m: st.minute, fraction: pct / 100 };
      },
      change(k) {
        if (Object.hasOwn(fields, k)) choose(k);
      },
      detail(x, y) {
        if (view.zoom > 1.7) home();
        else zoom(2.4, x, y);
      },
      dispose() {
        renderer?.dispose();
        renderer = null;
      },
    };
  }
  S.PairOrgans = Object.freeze({ toggle, markup, inventory, during, compare, follow, miniatures, create });
})(globalThis);
