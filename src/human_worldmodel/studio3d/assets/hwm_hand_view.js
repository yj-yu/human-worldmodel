/* One atlas hand, two clocks. These are group measurements on their own
 * seconds scale. Manual posing never mutates the running scenario. */
(function (S) {
  'use strict';
  const G = S.HandSignals,
    H = S.HandMesh,
    A = S.HandBody,
    D = S.HandData;
  const { btn, icon, research } = S.WorldView;
  const active = (st) => st.studyMode === 'hand';
  const gestures = Object.keys(G.gestures);
  const modes = [
    ['skin', '피부', 'Skin'],
    ['cut', '피부 열기', 'Peel'],
    ['deep', '근육', 'Muscle'],
    ['blood', '혈관', 'Vessels'],
    ['bone', '뼈', 'Bone'],
  ];
  const armFields = [
    ['lift', '어깨', 'Lift', '어깨 벌림', 'Shoulder abduction'],
    ['bend', '팔꿈치', 'Elbow', '팔꿈치 굽힘', 'Elbow flexion'],
    ['roll', '회전', 'Roll', '아래팔 안쪽 회전', 'Forearm pronation'],
  ];
  function markup(t) {
    const tag = (k, kr, en, html = '', attrs = '') => btn('hand-' + k, t(kr, en), html, '', attrs);
    const title = t('손 동작 40가지 · 성인 63명', '40 hand movements · 63 adults');
    const selector = [
      ['A', '손가락', 'Fingers'],
      ['B', '손과 손목', 'Hand and wrist'],
      ['C', '쥐기와 집기', 'Grasps'],
    ]
      .map(
        ([key, kr, en]) =>
          `<optgroup label="${t(kr, en)}">${gestures
            .filter((k) => k[0] === key)
            .map((k) => `<option value="${k}">${k}　${t(...G.gestures[k])}</option>`)
            .join('')}</optgroup>`,
      )
      .join('');
    return `<section id="w-hand" aria-label="${title}" hidden>
 <div id="wfg-top">
 <div id="wfg-group">${tag('body', '전신 자세와 손 함께 보기', 'Show the body alongside the hand', icon('human', 15) + t('전신과 함께', 'With body'))}<small>${t('오른손', 'Right hand')}</small></div>
 <div id="wfg-act">
 ${tag('prev', '이전 동작', 'Previous gesture', icon('left', 13))}
 <select id="wfg-action" aria-label="${title}">${selector}</select>
 ${tag('next', '다음 동작', 'Next gesture', icon('right', 13))}
 </div>
 <div>${research(t, 'hand')}${tag('wide', '화면 확장', 'Expand view', icon('arrow', 13))}</div>
 </div>
 <div id="wfg-stage">
 <svg id="wfg-overlay" aria-hidden="true"><circle id="wfg-pin" r="7"/><path id="wfg-chain"/><path id="wfg-leader"/><circle id="wfg-dot" r="4"/></svg>
 <div id="wfg-signal">
 <span id="wfg-site"></span><b id="wfg-mean"></b>
 <small id="wfg-source"></small>
 <span id="wfg-iqr"></span>
 <small id="wfg-range"></small>
 </div>
 <div id="wfg-quick">
 ${['B5', 'B6', 'B2', 'C1', 'C9', 'B14'].map((k) => tag('act-' + k, ...G.gestures[k], t(...G.gestures[k]))).join('')}
 </div>
 <div id="wfg-part" hidden></div>
 <div id="wfg-label"></div>
 </div>
 <div id="wfg-dock">
 <div id="wfg-arm" hidden>
 ${tag('upper', '상체 확대', 'Upper body', t('상체', 'Upper'))}
 ${armFields.map(([k, ko, en, kr, us]) => `<label title="${t(kr, us)}"><span>${t(ko, en)}</span><input id="wfg-${k}" type="range" min="${A.limits[k][0]}" max="${A.limits[k][1]}" value="${A.initial[k]}" aria-label="${t(kr, us)}"><output id="wfg-${k}value" for="wfg-${k}"></output></label>`).join('')}
 ${tag('arm-reset', '팔 자세 초기화', 'Reset arm pose', icon('reset', 14))}
 </div>
 <div id="wfg-layers">
 ${modes.map(([key, kr, en]) => tag('mode-' + key, kr, en)).join('')}
 <label id="wfg-peel">${icon('group', 13)}<input id="wfg-skin" type="range" aria-label="${t('피부 경계', 'Peel boundary')}" min="0" max="100" value="44"></label>
 ${tag('turn', '손바닥과 손등 전환', 'Flip palm and back', icon('rotate', 15))}
 ${tag('zoom', '선택한 관절 확대', 'Focus on the selected joint', icon('focus', 14))}
 </div>
 <div id="wfg-detail">
 <select id="wfg-finger" aria-label="${t('손가락 선택', 'Finger')}">${G.fingers.map((pair, i) => `<option value="${i}">${t(...pair)}</option>`).join('')}</select>
 <div id="wfg-joints">${[0, 1, 2].map((j) => tag('joint-' + j, '관절 ' + (j + 1), 'Joint ' + (j + 1))).join('')}</div>
 <label id="wfg-adjust"><span>3D</span><input id="wfg-angle" type="range" step="0.1" aria-label="${t('자세 각도 조절', 'Pose angle')}"></label>
 <label id="wfg-degree"><input id="wfg-number" type="number" step="0.1" inputmode="decimal" aria-label="${t('자세 각도 입력', 'Enter pose angle')}">°</label>
 ${tag('reset', '모든 각도를 원래대로', 'Restore all angles', icon('reset', 14))}
 </div>
 <div id="wfg-compare" hidden>${tag('offset', '영점 보정', 'Offset only')}${tag('recal', '재보정', 'Recalibrated')}<span>${t('자세는 시작 대비 변화', 'Pose uses change from start')}</span></div>
 <div id="wfg-time">
 ${tag('play', '동작 재생', 'Play movement')}
 <div id="wfg-plot">
 <svg viewBox="0 0 500 67" preserveAspectRatio="none" aria-hidden="true">
 <path id="wfg-base"/><path id="wfg-band"/><path id="wfg-curve"/><path id="wfg-alt"/><path id="wfg-cursor"/>
 </svg>
 <i id="wfg-tick"></i>
 <input id="wfg-position" type="range" min="0" max="500" step="any" aria-label="${t('동작 시각', 'Time in recording')}">
 </div>
 <output id="wfg-clock"></output>
 ${tag('peak', '가장 많이 움직인 시각', 'Largest change from start', t('최대', 'Peak'))}
 </div>
 <div id="wfg-note"></div>
 </div></section>`;
  }

  function create(host, st, actions) {
    const { t, ko } = st.l,
      root = host.querySelector('#w-hand');
    const ui = Object.fromEntries([...root.querySelectorAll('[id]')].map((el) => [el.id.slice(4), el]));
    const buttons = Object.fromEntries(
      [...root.querySelectorAll('button[data-w]')].map((el) => [el.dataset.w.slice(5), el]),
    );
    const press = (key, v) => buttons[key].setAttribute('aria-pressed', String(v));
    const path = (el, d) => el.setAttribute('d', d);
    const set = (el, s) => {
      if (el.textContent !== s) el.textContent = s;
    };
    const number = (x) => x.toFixed(1).replace('-', '−');
    let model = null,
      digit = 3,
      joint = 1,
      pos = 0,
      mode = 'cut',
      focal = false,
      back = false,
      edits = {},
      calibrated = false;
    let arm = { ...A.initial },
      orbit = S.Body.initialView(),
      upper = false,
      context = null,
      whole = null;
    const together = () => active(st) && !!st.handBody;
    const dual = () => together() && !reserved;
    const bodyAt = (x) => together() && (reserved > 0 || x < root.clientWidth / 2);
    function changeBody(on) {
      st.handBody = on;
      clear();
      actions.layersChanged();
    }
    function resetArm() {
      arm = { ...A.initial };
      for (const [k] of armFields) ui[k].value = arm[k];
    }
    let state = null,
      wasMoving = false,
      row = null,
      angles = null,
      signature = '',
      head = 0,
      foot = 0,
      yPlot;
    const ch = () => G.digitChannels[digit][joint];
    const wrist = () => model.axis === ch();
    const trace = () => ch() + (wrist() && !calibrated ? 2 : 0);
    const anchor = () => state.joints[digit][digit === 5 ? 0 : joint];
    const jointNames = () =>
      digit === 0
        ? ['CMC', 'MCP', 'IP']
        : digit === 5
          ? [t('굽힘', 'Pitch'), t('편위', 'Yaw')]
          : ['MCP', 'PIP', 'DIP'];
    function clear() {
      st.part = null;
      st.focus = -1;
    }
    function fit() {
      const yaw = model?.axis === 20 ? -0.92 : 0.25;
      st.view = { ...S.Body.initialView(), yaw: yaw + (back ? Math.PI : 0), pitch: -0.1 };
      st.pan = false;
      clear();
    }
    function seek(time) {
      actions.play(false);
      st.motion = false;
      pos = Math.max(0, Math.min(model.end, time));
    }
    function select(key) {
      const old = !!model;
      model = G.load(key);
      st.handAction = key;
      [digit, joint] = G.focus(key);
      focal = false;
      edits = {};
      calibrated = false;
      seek(model.peak);
      fit();
      if (old) actions.layersChanged();
    }
    function open() {
      actions.play(false);
      wasMoving = st.motion;
      st.studyMode = 'hand';
      st.motion = false;
      st.labels = true;
      st.tall = false;
      back = false;
      st.handBody = false;
      upper = false;
      orbit = S.Body.initialView();
      resetArm();
      mode = 'cut';
      signature = '';
      ui.skin.value = '44';
      select('B5');
    }
    function close() {
      st.motion = wasMoving;
      clear();
      model = state = row = angles = null;
      st.handAction = null;
      st.handBody = false;
      context = whole = null;
    }
    function slider(input) {
      if (!active(st) || !model) return false;
      for (const [k] of armFields)
        if (input === ui[k]) {
          arm[k] = input.valueAsNumber;
          return true;
        }
      if (input === ui.action) select(input.value);
      else if (input === ui.finger) {
        digit = Number(input.value);
        joint = digit === 5 ? (model.axis === 21 ? 1 : 0) : Math.min(joint, 2);
        clear();
      } else if (input === ui.position) seek((input.valueAsNumber * model.end) / 500);
      else if (input === ui.angle || input === ui.number) {
        if (Number.isFinite(input.valueAsNumber)) {
          seek(pos);
          const [min, max] = G.limits[ch()];
          edits[ch()] = Math.min(max, Math.max(min, input.valueAsNumber));
        }
      } else if (input === ui.skin) {
        mode = 'cut';
        clear();
      } else return false;
      return true;
    }
    ui.number.addEventListener('blur', () => {
      if (angles) ui.number.value = angles[ch()].toFixed(1);
    });
    function command(k) {
      if (!active(st) || !model) return false;
      if (k === 'motion') k = 'hand-play';
      if (!k.startsWith('hand-')) return false;
      k = k.slice(5);
      if (k === 'back') {
        if (st.part) clear();
        else if (focal || st.view.zoom !== 1) {
          focal = false;
          fit();
        } else if (Object.keys(edits).length) edits = {};
        else if (together()) changeBody(false);
        else actions.command('preset-state');
      } else if (k === 'body') changeBody(!together());
      else if (k === 'upper') {
        upper = !upper;
        orbit = S.Body.initialView();
      } else if (k === 'arm-reset') {
        resetArm();
        orbit = S.Body.initialView();
      } else if (k === 'play') {
        actions.play(false);
        if (!st.motion && pos >= model.end) pos = 0;
        st.motion = !st.motion;
      } else if (k === 'zoom') {
        if (together() && reserved) changeBody(false);
        focal = !focal;
        st.view.x = st.view.y = 0;
        st.view.zoom = 1;
        clear();
      } else if (k === 'turn') {
        if (together() && reserved) changeBody(false);
        back = Math.cos(st.view.yaw) > 0;
        fit();
      } else if (k.startsWith('mode-') && H.modes.includes(k.slice(5))) {
        mode = k.slice(5);
        clear();
      } else if (k.startsWith('act-') && gestures.includes(k.slice(4))) select(k.slice(4));
      else if (k === 'next' || k === 'prev')
        select(
          gestures[
            (gestures.indexOf(model.key) + gestures.length + (k === 'next' ? 1 : -1)) % gestures.length
          ],
        );
      else if (k === 'peak') seek(model.peak);
      else if (k === 'reset') edits = {};
      else if (/^joint-[0-2]$/.test(k) && Number(k.at(-1)) < G.digitChannels[digit].length) {
        joint = Number(k.at(-1));
        clear();
      } else if ((k === 'offset' || k === 'recal') && model.axis) {
        calibrated = k === 'recal';
        delete edits[model.axis];
        digit = 5;
        joint = model.axis - 20;
        clear();
      } else return false;
      return true;
    }
    function advance(dt) {
      pos = Math.min(model.end, pos + dt);
      if (pos >= model.end) st.motion = false;
      return !st.motion;
    }
    function plot() {
      const channel = trace();
      const other = channel === ch() ? channel + 2 : ch();
      const rows = model.knots;
      const values = rows.flatMap((r) => [
        r.q1[channel],
        r.mean[channel],
        r.q3[channel],
        wrist() ? r.mean[other] : 0,
      ]);
      const min = Math.min(...values, 0),
        max = Math.max(...values, min + 8, 0);
      yPlot = (y) => 61 - (55 * (y - min)) / (max - min);
      const line = (field, c = channel, reverse = false) =>
        (reverse ? rows.slice().reverse() : rows)
          .map((r) => ((500 * r.t) / model.end).toFixed(2) + ' ' + yPlot(r[field][c]).toFixed(2))
          .join('L');
      path(ui.base, 'M0 ' + yPlot(0) + 'H500');
      path(ui.curve, 'M' + line('mean'));
      path(ui.alt, wrist() ? 'M' + line('mean', other) : '');
      path(ui.band, 'M' + line('q1') + 'L' + line('q3', channel, true) + 'Z');
    }

    function header() {
      const labels = jointNames(),
        label = t(...G.fingers[digit]) + ' · ' + labels[joint];
      ui.site.textContent = label;
      ui.action.value = model.key;
      ui.finger.value = String(digit);
      for (let j = 0; j < 3; j++) {
        const key = 'joint-' + j,
          button = buttons[key];
        button.hidden = !labels[j];
        if (button.hidden) continue;
        const name = t(...G.fingers[digit]) + ' ' + labels[j];
        button.textContent = labels[j];
        button.setAttribute('aria-label', name);
        button.title = name;
        press(key, j === joint);
      }
      for (const key of Object.keys(buttons))
        if (key.startsWith('act-')) press(key, key.slice(4) === model.key);
      for (const [key] of modes) press('mode-' + key, mode === key);
      press('zoom', focal);
      press('body', together());
      press('upper', upper);
      ui.arm.hidden = !together();
      ui.quick.hidden = together();
      root.dataset.together = String(together());
      press('turn', back);
      const [lo, hi] = G.limits[ch()];
      for (const input of [ui.angle, ui.number]) {
        input.min = lo;
        input.max = hi;
      }
      buttons.reset.disabled = !Object.keys(edits).length;
      buttons.play.innerHTML = icon(st.motion ? 'pause' : 'play', 14);
      const name = st.motion ? t('손 동작 멈춤', 'Pause movement') : t('손 동작 재생', 'Play movement');
      buttons.play.setAttribute('aria-label', name);
      buttons.play.title = name;
      buttons.wide.title = st.expanded ? t('패널 표시', 'Show panels') : t('화면 확장', 'Expand view');
      buttons.wide.setAttribute('aria-label', buttons.wide.title);
      ui.compare.hidden = !model.axis;
      ui.peel.hidden = mode !== 'cut';
      press('offset', !calibrated);
      press('recal', calibrated);
      set(
        ui.source,
        wrist()
          ? t(calibrated ? '재보정 평균' : '영점 보정 평균', calibrated ? 'Recal. mean' : 'Offset mean')
          : t('장갑 신호 평균', 'Glove mean'),
      );
      set(ui.iqr, t('중간 50%', 'Middle 50%'));
      const hint = model.axis
        ? t('두 보정의 방향이 다를 수 있습니다.', 'Calibration can reverse direction.')
        : t('자세는 근사치입니다.', 'Approximate pose.');
      ui.note.textContent = t(
        '63명 · ' + model.count + '회　' + hint,
        '63 adults · ' + model.count + ' trials　' + hint,
      );
      if (together())
        ui.note.textContent = t(
          '장갑 평균 63명 · 팔 자세는 예시입니다.',
          '63 adults · Illustrative arm pose.',
        );
      ui.note.title = t(
        '평균과 중간 50%는 반복을 먼저 평균한 사람별 값입니다. 3D 자세에만 각도 제한이 있습니다. 접촉과 힘은 계산하지 않습니다.',
        'Means and quartiles across people after averaging repeats. Only the pose is constrained. No contact or force model.',
      );
      plot();
    }
    function tick() {
      if (!active(st)) {
        root.hidden = true;
        state = context = whole = null;
        return;
      }
      if (!model) open();
      root.hidden = false;
      row = model.sample(pos);
      angles = model.target(row, edits, calibrated);
      state = H.mesh().frame(angles, mode, ui.skin.valueAsNumber);
      const m = trace(),
        j = ch(),
        manual = Object.keys(edits).length,
        angle = angles[j];
      const stamp = [
        model.key,
        digit,
        joint,
        mode,
        st.motion,
        st.expanded,
        calibrated,
        focal,
        back,
        manual,
        together(),
        upper,
      ].join('/');
      if (signature !== stamp) {
        signature = stamp;
        header();
      }
      if (together()) {
        for (const [k] of armFields) set(ui[k + 'value'], arm[k] + '°');
        whole = A.frame(angles, arm);
      } else whole = context = null;
      ui.angle.value = angle.toFixed(1);
      if (document.activeElement !== ui.number) ui.number.value = angle.toFixed(1);
      ui.degree.classList.toggle('wfg-edited', edits[j] != null);
      set(ui.mean, number(row.mean[m]) + '°');
      set(ui.range, number(row.q1[m]) + ' ~ ' + number(row.q3[m]) + '°');
      const sec = pos.toFixed(2) + ' s';
      set(ui.clock, sec);
      ui.position.value = (500 * pos) / model.end;
      ui.position.setAttribute(
        'aria-valuetext',
        sec + ' / ' + model.end.toFixed(2) + ' s · ' + number(row.mean[m]) + '°',
      );
      const x = (500 * pos) / model.end;
      path(ui.cursor, 'M' + x + ' 0V67');
      ui.tick.style.left = x / 5 + '%';
      ui.tick.style.top = (yPlot(row.mean[m]) * 100) / 67 + '%';
      const selected = st.part;
      ui.part.hidden = !selected;
      if (selected) set(ui.part, ko ? selected.ko || selected.name : selected.name);
      const status = manual
        ? t('직접 조절 ' + manual + '곳', 'Manual · ' + manual)
        : wrist()
          ? t('시작 대비', 'From start')
          : t('3D 자세', '3D pose');
      const note = wrist()
        ? t('다른 보정 ', 'Other ') + number(row.mean[m === j ? m + 2 : j]) + '°'
        : t('엄지–검지 뼈끝 ', 'Thumb–index bones ') + state.gap.toFixed(0) + ' mm';
      ui.label.dataset.edited = String(!!manual);
      set(ui.label, status + '　·　' + note);
      head = ui.top.offsetTop + ui.top.offsetHeight + 3;
      const split = root.clientHeight <= 356 && root.clientWidth >= 490;
      reserved = split ? ui.dock.offsetWidth + 6 : 0;
      foot = split ? 0 : ui.dock.offsetHeight + 7;
      ui.stage.style.right = reserved + 'px';
      root.dataset.dual = String(dual());
    }
    let reserved = 0;
    const centerX = (w) => (w - reserved) / 2;
    const centerY = (h) => (h + head - foot) / 2;
    function camera(w, h) {
      if (together()) {
        context = A.scene(whole, mode, ui.skin.valueAsNumber, orbit, upper, w, h, head, foot, reserved);
        if (!dual()) return context.view.camera;
      }
      const v = st.view,
        room = Math.max(36, h - head - foot);
      // Frame the projected skeleton and leave room for the finger pads.
      // Signed wrist extension can swing the entire hand into the margin.
      const basis = S.Body.frame({ ...v, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
      const points = (focal ? [anchor()] : state.joints.flat()).map(basis.project);
      const x = points.map((p) => p[0] - 0.795 / 2),
        y = points.map((p) => 1.825 / 2 - p[1]);
      const a = Math.min(...x),
        b = Math.max(...x),
        c = Math.min(...y),
        d = Math.max(...y);
      const span = !dual() && w >= 565 && h > 415 ? w * 0.55 : (w - reserved) * 0.87;
      const scale =
        v.zoom *
        Math.min(
          span / (focal ? 0.093 : b - a + 0.049),
          room / (focal ? 0.078 : Math.max(0.168, d - c + 0.046)),
        );
      return {
        ...v,
        x: v.x - (a + b) / 2 + (centerX(w) - w / 2) / scale,
        y: v.y - (c + d) / 2 + (h / 2 - centerY(h)) / scale,
        zoom: scale / Math.min(w / 0.795, h / 1.825),
      };
    }
    function annotate({ project, height, width }) {
      ui.stage.style.top = head + 'px';
      ui.stage.style.bottom = foot + 'px';
      const pt = (point) => {
        const [x, y] = project(point);
        return [x + (dual() ? width : 0), y - head];
      };
      const [x, y] = pt(context && !dual() ? whole.joints[digit][digit === 5 ? 0 : joint] : anchor());
      const labels =
        st.labels && (dual() ? 2 * width : width) >= (together() ? 155 : 302) && height - head - foot >= 91;
      ui.signal.hidden = !labels;
      ui.overlay.style.display = labels ? '' : 'none';
      if (!labels) return;
      ui.pin.style.display = dual() ? '' : 'none';
      if (dual()) {
        const [a, b] = context.projection.project(whole.joints[digit][digit === 5 ? 0 : joint]);
        ui.pin.setAttribute('cx', a);
        ui.pin.setAttribute('cy', b - head);
      }
      const edge = ui.signal.offsetLeft + ui.signal.offsetWidth * (dual() ? 0.5 : 1),
        cy = ui.signal.offsetTop + ui.signal.offsetHeight / 2;
      path(ui.leader, 'M' + edge + ' ' + cy + 'h10L' + x + ' ' + y);
      path(
        ui.chain,
        digit === 5
          ? ''
          : 'M' + (context && !dual() ? whole : state).joints[digit].map((q) => pt(q).join(' ')).join('L'),
      );
      ui.dot.setAttribute('cx', x);
      ui.dot.setAttribute('cy', y);
    }
    function center(p) {
      const r = H.mesh().ranges.get(p.key);
      if (!r) return anchor();
      const v = state.layer.vertices,
        out = [0, 0, 0];
      let n = 0;
      for (let i = r.first * 12; i < (r.first + r.n) * 12; i += 12) {
        if (v[i + 1] < 0.74) continue;
        for (let j = 0; j < 3; j++) out[j] += v[i + j];
        n++;
      }
      return n ? out.map((q) => q / n) : anchor();
    }
    function info() {
      return state && model
        ? {
            key: model.key,
            digit,
            joint,
            mode,
            focal,
            playing: st.motion,
            edits: { ...edits },
            time: pos,
            end: model.end,
            axis: model.axis,
            channel: ch(),
            trace: trace(),
            calibrated,
            source: row.mean[trace()],
            target: angles[ch()],
            count: model.count,
            part: st.part?.key ?? null,
            gap: state.gap,
            revision: state.revision,
            triangles: state.layer.triangles,
            arm: context
              ? { ...whole.arm, upper, dual: dual(), gap: whole.gap, zoom: orbit.zoom, yaw: orbit.yaw }
              : null,
            accepted: D.accepted,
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
      advance,
      camera,
      annotate,
      center,
      info,
      dual,
      bodyAt,
      orbit: () => orbit,
      projection: () => context?.projection,
      resetOrbit: () => {
        orbit = S.Body.initialView();
      },
      options: () => (together() && !dual() ? context.view : { hand: state }),
      reference: () => (dual() ? context.view : null),
      centerX,
      centerY,
    };
  }
  S.HandView = Object.freeze({ active, markup, create });
})(globalThis.HWMStudio);
