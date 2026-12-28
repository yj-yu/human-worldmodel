/* A local recovery clock. Both projections share a camera and respiratory
 * phase. The duration of each heartbeat follows the integrated HR curve.
 * No edits are written to the day, subject, URL or stored history. */
(function (S) {
  'use strict';
  const M = S.WalkReturn,
    P = S.WalkReturnPlot,
    A = S.WalkReturnData,
    B = S.Body;
  const { btn, icon } = S.WorldView;
  const active = (st) => st.studyMode === 'recovery';
  const button = (key, label, html = '', cls = '') => btn('rt-' + key, label, html, cls);
  const sym = (k) => icon(k, 16);
  const stamp = (sec) =>
    String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
  const sign = (x, digits = 1) =>
    ((x >= 0.5 * 10 ** -digits ? '+' : '') + x.toFixed(digits))
      .replace(/^-0(\.0+)?$/, '0$1')
      .replace('-', '−');
  const method = (t, k) =>
    ({
      fixed: t('기본식', 'Day rule'),
      separate: t('지표별 학습', 'Separate fits'),
      shared: t('공통 학습', 'Shared fit'),
      custom: t('직접 설정', 'Custom'),
    })[k];
  function trigger(t) {
    return button(
      'open',
      t('운동을 멈춘 뒤 두 심장의 회복 비교', 'Compare two recovery paths after exercise'),
      sym('pulse') +
        '<span>' +
        t('운동 후 회복', 'Recovery') +
        '</span><b>' +
        t('심박 · 산소', 'Pulse · O₂') +
        '</b>' +
        sym('more'),
      'w-lv-open wrt-launch',
    );
  }
  function markup(t) {
    const tile = (i) => `<div class="wrt-cell wrt-p${i}">
      <div class="wrt-code"><i></i><span id="wrt-model${i}"></span></div>
      <div class="wrt-measures">
       <span>${sym('pulse')}<b id="wrt-hr${i}"></b> bpm</span>
       <span>O₂ <b id="wrt-oxygen${i}"></b> <small>mL/kg/min</small></span>
      </div>
     </div>`;
    const meter = (i) => `<div class="wrt-cell wrt-p${i}">
    <svg id="wrt-strip${i}" viewBox="0 0 300 27" preserveAspectRatio="none" aria-hidden="true"><path/><line x1="297" x2="297" y1="0" y2="27"/></svg>
    <span class="wrt-count">${t('누적', 'Total')} <b id="wrt-beats${i}"></b> ${t('회', 'beats')} · O₂ <b id="wrt-litres${i}"></b> L</span>
    </div>`;
    return `<div id="w-return" hidden>
     <div class="wrt-top">
      <strong>${sym('pulse')}<span>${t('운동 후 회복', 'Recovery')}</span></strong>
      <select id="wrt-event" aria-label="${t('비교할 운동 구간', 'Activity for comparison')}"></select>
      ${button('view', t('심폐, 심장, 전신 순서로 보기', 'Cycle chest, heart and whole body'), sym('human'))}
      ${button('widen', t('확장 또는 복귀', 'Toggle expanded view'), sym('focus'))}
      ${button('back', t('하루 시각을 유지하고 닫기', 'Close and keep the day clock'), sym('close'))}
     </div>
     <div class="wrt-both wrt-head">${tile(0)}${tile(1)}</div>
     <div id="wrt-field">
      <i id="wrt-ring0" class="wrt-p0"></i><i id="wrt-ring1" class="wrt-p1"></i>
     </div>
     <div id="wrt-controls">
      <div class="wrt-both wrt-base">${meter(0)}${meter(1)}</div>
      <div class="wrt-row">
        ${button('play', t('운동 후 3분 재생 또는 멈춤', 'Play or pause three minutes of recovery'), sym('play'))}
        <div class="wrt-now"><b id="wrt-time"></b><small id="wrt-stop"></small></div><input id="wrt-clock" type="range" min="0" max="180" step="0.1" aria-label="${t('회복 시간, 초', 'Recovery clock, seconds')}">
        ${button('speed', t('재생 속도', 'Playback rate'), '1×')}
      </div>
      <div id="wrt-markers" class="wrt-row"><span>${t('운동 후', 'After stop')}</span>
      ${[0, 60, 90, 120, 180].map((s) => button('at-' + s, s ? s + t('초', 's') : t('종료 시점', 'Stop'))).join('')}</div>
     </div></div>`;
  }
  function boardHTML(t) {
    const inputs = (name, caption) => `<div class="wrt-input-line"><span>${caption}</span>
    ${M.limits.map(([min, max], j) => `<input id="wrt-${name}${j}" type="number" step="any" min="${min}" max="${max}" required autocomplete="off" aria-label="${caption} · ${P.label(t, j)} · ${P.unit(j)}">`).join('')}</div>`;
    return `<div class="wrt-switch">${button('curves', t('곡선', 'Curves'))}${button('match', t('관측값', 'Readings'))}${button('study', t('검증', 'Evidence'))}</div>
   <div id="wrt-curves">
    <h3>${t('회복 속도 비교', 'Recovery rates')}</h3>
    <div class="wrt-row wrt-models"><b class="wrt-p0">${method(t, 'fixed')}</b>
     <select id="wrt-method" aria-label="${t('비교할 회복식', 'Second recovery rule')}">
     ${M.methods.map((k) => `<option value="${k}">${method(t, k)}</option>`).join('')}</select></div>
    <p id="wrt-rate"></p>
    <div id="wrt-custom">${[0, 1]
      .map(
        (j) => `<label>${P.label(t, j)} <b id="wrt-tauLabel${j}"></b>
      <input id="wrt-tau${j}" min="8" max="240" step="1" type="range"></label>`,
      )
      .join('')}</div>
    ${P.chart(t, 0)}${P.chart(t, 1)}
    <p id="wrt-integral"></p>
    <p id="wrt-note" class="wrt-note"></p>
    <h3>${t('두 곡선의 시작값', 'Inputs for both curves')}</h3>
    <div class="wrt-input-line"><span></span><span>bpm</span><span>mL/kg/min</span></div>
    ${inputs('before', t('운동 전', 'Before'))}${inputs('end', t('종료 시', 'At stop'))}
    <div class="wrt-row wrt-edit">${button('reset', t('하루 값', 'From day'))}${button('apply', t('두 곡선에 적용', 'Apply to both'))}</div>
    <p id="wrt-state"></p>
    ${button('jump', t('하루에서 운동 종료 시각 보기', 'Go to the stop in the day'), '', 'wrt-jump')}
    <details><summary>${t('심장과 폐의 움직임', 'Heart and lung motion')}</summary>
    <p>${t('심박수를 누적해 박동 시점을 정합니다. 세로 눈금은 최근 6초의 모의 박동입니다. 두 폐는 운동 종료 때의 호흡수와 일회호흡량으로 맞췄습니다.', 'Integrating heart rate gives the beat times. Each tick is a simulated beat in the last 6 s. Both lungs use the breathing rate and tidal volume at the stop.')}</p>
    <p>${t('산소 섭취량은 전신 값입니다. 폐 부피나 산소포화도를 재지 않습니다. 두 곡선 모두 이후 사건과 다른 생리 구동 변화는 고정합니다.', 'Oxygen uptake is a whole-body rate. It does not measure lung volume or saturation. Both forecasts hold other drives fixed and omit later events.')}</p></details>
   </div>
   <div id="wrt-match" hidden>
     <h3>${t('두 구간을 함께 설명할까', 'Can one curve fit both windows?')}</h3>
     <select id="wrt-signal" aria-label="${t('관측 지표', 'Observation channel')}"><option value="0">${P.label(t, 0)} · bpm</option><option value="1">${P.label(t, 1)} · mL/kg/min</option></select>
     <p id="wrt-starts"></p>
     <p>${t('운동을 멈춘 뒤 각 30초 구간의 평균을 입력합니다. 이 값은 예측에 쓰이지 않습니다.', 'Enter means for the two 30 s windows after stopping. Forecasts never use these observations.')}</p>
     <div class="wrt-row wrt-observed">
      ${[60, 90].map((s) => `<label>${s - 15}–${s + 15}${t('초', ' s')}<input id="wrt-test${s}" type="number" step="any" required autocomplete="off"></label>`).join('')}
     </div>
     <div class="wrt-row wrt-edit">${button('copy', t('오른쪽 평균', 'Right means'))}${button('check', t('두 값 비교', 'Compare'))}</div>
     <p id="wrt-provenance"></p><div id="wrt-limits" aria-live="polite"></div>
     <p class="wrt-note">${t('곡선의 적합성을 보는 계산입니다. 측정기 오차나 질환을 판정하지 않습니다. 닫으면 입력값이 지워집니다.', 'This checks compatibility, not sensor accuracy or disease. Closing clears these entries.')}</p>
   </div>
   <div id="wrt-study" hidden>${S.WorldView.research(t, 'recovery')}${P.evidence(t)}</div>`;
  }
  function create(host, st, actions) {
    const { t, at, eventName } = st.l;
    const root = host.querySelector('#w-return'),
      board = host.querySelector('#w-returnBoard');
    const ui = (k) => host.querySelector('#wrt-' + k);
    const buttonOf = (k) => host.querySelector('[data-w="rt-' + k + '"]');
    const press = (k, on) => {
      const el = buttonOf(k),
        value = String(!!on);
      if (el.getAttribute('aria-pressed') !== value) el.setAttribute('aria-pressed', value);
    };
    let original,
      head = 0,
      foot = 0,
      run = null,
      bouts = [],
      pick,
      state,
      models,
      beats,
      rows,
      update;
    let elapsed = 60,
      speed = 1,
      selected,
      custom,
      view,
      tab,
      manual,
      observation,
      pending;
    let lastStamp = '',
      lastMotion = false,
      player = null;
    const display = {};
    const tag = (k, text) => {
      const node = (display[k] ??= ui(k));
      if (node.textContent !== text) node.textContent = text;
    };
    function flip(next) {
      tab = next;
      for (const k of ['curves', 'match', 'study']) {
        press(k, k === next);
        ui(k).hidden = k !== next;
      }
      if (board.parentElement) board.parentElement.scrollTop = 0;
    }
    function clearCheck() {
      observation = null;
      ui('test60').value = ui('test90').value = '';
      ui('limits').replaceChildren();
      tag('provenance', '');
    }
    function initializeInputs() {
      const j = Number(ui('signal').value);
      const [min, max] = M.limits[j];
      for (const name of ['test60', 'test90']) {
        ui(name).min = min;
        ui(name).max = max;
      }
      tag(
        'starts',
        t('운동 전 → 종료 시', 'Before → stop') +
          ' · ' +
          P.fmt(j, state.before[j]) +
          ' → ' +
          P.fmt(j, state.end[j]) +
          ' ' +
          P.unit(j),
      );
    }
    function match(fromModel) {
      const j = Number(ui('signal').value),
        b = state.before[j],
        e = state.end[j];
      const fields = [ui('test60'), ui('test90')];
      if (fromModel)
        fields.forEach((input, k) => {
          input.value = String(+models[1].mean(j, 60 + 30 * k).toFixed(6));
        });
      if (!fields.every((field) => field.reportValidity())) return;
      const [u, v] = fields.map((field) => field.valueAsNumber);
      const result = M.compatibility(b, e, u, v);
      fromModel ||= !!observation?.fromModel && u === observation.u && v === observation.v;
      observation = { fromModel, j, u, v, ...result };
      tag(
        'provenance',
        fromModel
          ? t('오른쪽 모의 곡선의 30초 평균', '30 s means from the right curve')
          : t('입력한 두 구간의 평균', 'Entered window means'),
      );
      const line = (key, title) =>
        `<div class="wrt-check"><span>${title}</span><b>${result[key].toFixed(2)} ${P.unit(j)}</b></div>`;
      ui('limits').innerHTML =
        P.hull(t, j, b, e, u, v, result) +
        `<p>${t('가로는 60초, 세로는 90초를 중심으로 한 평균입니다. 주황색 원은 입력값, 푸른 점은 가능한 가장 가까운 쌍입니다.', 'Axes show means centred at 60 s and 90 s. Orange marks the input. Blue marks a nearest feasible pair.')}</p>
     <p>${t('초록 곡선은 한 속도로 돌아올 때, 그 안쪽은 여러 속도를 섞을 때 가능한 범위입니다.', 'The green curve uses one decay time. The filled region allows mixtures of decay times.')}</p>
     <h3>${t('맞추는 데 필요한 최소 보정', 'Smallest correction needed')}</h3>
     ${line('single', t('한 속도', 'Single rate'))}
     ${line('mixture', t('여러 속도', 'Mixture'))}
     ${line('movable', t('시작값도 조정', 'Adjust anchors too'))}
     <p>${t('두 평균에 같은 허용 폭을 줬을 때 가능한 가장 작은 폭입니다. 마지막 줄은 운동 전과 종료 시 값도 그만큼 바꿀 수 있습니다.', 'The smallest common tolerance for both means. The last row also lets the pre-bout and end values move by that tolerance.')}</p>`;
    }
    function updateModels(resetCheck = true) {
      st.motion = false;
      models = [M.scenario(state), M.scenario(state, selected, custom)];
      beats = models.map((m) => m.ticks());
      update = [0, 1].map((i) => P.draw(ui('plot' + i), i, models, t));
      const unit = t('초', ' s');
      for (let j = 0; j < 2; j++) {
        tag('model' + j, method(t, models[j].method));
        ui('tau' + j).value = custom[j];
        tag('tauLabel' + j, custom[j] + unit);
      }
      ui('custom').hidden = selected !== 'custom';
      ui('method').value = selected;
      const rate = (i) => models[i].tau.map((v) => +v.toFixed(1)).join(' / ') + unit;
      tag('rate', t('시정수 · 심박 / 산소', 'Time constants · HR / O₂') + '\n' + rate(0) + ' → ' + rate(1));
      let note = manual
        ? t('직접 입력 · 이 비교에만 적용', 'Your inputs · local comparison')
        : pick
          ? t('하루 모의값 · 종료 후에는 다른 조건을 고정합니다.', 'Day anchors · later inputs held fixed.')
          : t(
              '운동 구간이 없습니다. 두 시작값을 입력해 비교하세요.',
              'No activity. Enter two sets of anchors to compare.',
            );
      if (pick?.outside)
        note += t(' · 3~7분 보행 자료의 범위를 벗어납니다.', ' · Outside the 3–7 min walking bouts.');
      if (state.end.some((x, i) => x < state.before[i]))
        note += t(
          ' 종료 시 낮은 지표는 두 쪽 모두 기본 상승식을 씁니다.',
          ' Values below their reference use the same day rise rate on both sides.',
        );
      tag('note', note);
      if (resetCheck) clearCheck();
      if (observation?.fromModel) match(true);
      initializeInputs();
      lastStamp = '';
    }
    function fill() {
      for (const name of ['before', 'end'])
        state[name].forEach((x, j) => {
          ui(name + j).value = String(+x.toFixed(4));
        });
    }
    function select(bout) {
      pick = bout;
      manual = false;
      ui('event').value = String(bout?.index ?? -1);
      buttonOf('jump').hidden = !bout;
      buttonOf('reset').textContent = bout ? t('하루 값', 'Day inputs') : t('현재 시각 값', 'Current time');
      state = M.anchors(run, bout, st.minute);
      fill();
      updateModels();
    }
    function start(index = null) {
      run = st.result.current;
      bouts = M.bouts(run);
      ui('event').disabled = !bouts.length;
      ui('event').innerHTML = bouts.length
        ? bouts
            .map(
              (b) =>
                `<option value="${b.index}">${eventName(b.kind)} · ${at(run.start, b.start)}–${at(run.start, b.end)}</option>`,
            )
            .join('')
        : `<option value="-1">${t('직접 입력', 'Manual anchors')}</option>`;
      select(bouts.find((row) => row.index === index) ?? M.nearest(bouts, st.minute));
    }
    function apply() {
      const next = { ...state };
      for (const name of ['before', 'end']) {
        const values = [ui(name + '0'), ui(name + '1')];
        if (!values.every((el) => el.reportValidity())) return;
        next[name] = values.map((el, j) =>
          Number(el.value) === +state[name][j].toFixed(4)
            ? state[name][j]
            : M.clampAnchor(j, el.valueAsNumber),
        );
      }
      state = next;
      manual = true;
      updateModels();
    }
    function open(index) {
      actions.play(false);
      original = st.motion;
      st.motion = false;
      st.studyMode = 'recovery';
      st.labels = true;
      st.tall = false;
      board.innerHTML = boardHTML(t);
      for (const key of Object.keys(display)) delete display[key];
      speed = 1;
      buttonOf('speed').textContent = '1×';
      elapsed = 60;
      selected = 'separate';
      custom = A.fit_seconds.separate.map(Math.round);
      view = 'chest';
      lastMotion = null;
      flip('curves');
      fit();
      start(index);
    }
    // A change of language rebuilds the UI and the simulation run. Carry
    // volatile controls across that render only, never to a saved scenario.
    function snapshot() {
      if (!active(st) || !state) return null;
      return {
        original,
        elapsed,
        speed,
        selected,
        custom,
        view,
        tab,
        manual,
        state,
        observation,
        signal: ui('signal').value,
        index: pick?.index,
        values: Array.from(board.querySelectorAll('input[type=number]'), (el) => [el.id.slice(4), el.value]),
      };
    }
    function restore(saved) {
      pending = saved;
      ({ original, elapsed, speed, selected, custom, view } = saved);
      st.motion = false;
      root.dataset.view = view;
      board.innerHTML = boardHTML(t);
      buttonOf('speed').textContent = speed + '×';
      ui('signal').value = saved.signal;
      lastMotion = null;
      flip(saved.tab);
    }
    function restoreInputs(saved) {
      pending = null;
      start(saved.index);
      state = saved.state;
      manual = saved.manual;
      updateModels();
      for (const [id, value] of saved.values) ui(id).value = value;
      if (saved.observation) match(saved.observation.fromModel);
    }
    function close() {
      player?.dispose();
      player = null;
      pending = null;
      if (active(st)) st.motion = original;
      root.hidden = board.hidden = true;
      board.replaceChildren();
      root.querySelector('#wrt-event').replaceChildren();
      for (const key of Object.keys(display)) delete display[key];
      run = pick = state = models = beats = rows = observation = update = null;
      bouts = [];
      lastStamp = '';
    }
    function ruler(i) {
      const times = beats[i];
      const x = (sec) => 297 + (sec - elapsed) * 49;
      let path = '';
      for (let k = 1; k < times.length; k++) {
        const beat = times[k];
        if (beat > elapsed) break;
        if (beat <= elapsed - 6) continue;
        path += 'M' + x(beat).toFixed(2) + ' ' + (k % 5 === 0 ? '1v25' : '6v15');
      }
      ui('strip' + i)
        .querySelector('path')
        .setAttribute('d', path);
    }
    function tick() {
      root.hidden = board.hidden = !active(st);
      if (!active(st)) return;
      if (pending) restoreInputs(pending);
      else if (run !== st.result.current) start(pick?.index);
      tag(
        'state',
        t('하루 시각 ', 'Day clock ') +
          at(run.start, st.minute) +
          t(' · 회복 시계와 별개입니다.', ' · independent of recovery.'),
      );

      head = ui('field').offsetTop;
      foot = Math.max(0, root.clientHeight - ui('field').offsetHeight - head);
      if (lastMotion !== st.motion) {
        lastMotion = st.motion;
        player?.dispose();
        player =
          st.motion && S.BodyPlayback ? S.BodyPlayback.create(elapsed, speed, M.endTime, sample) : null;
        buttonOf('play').innerHTML = sym(st.motion ? 'pause' : 'play');
        press('play', st.motion);
      }
      if (lastStamp === elapsed) return;
      lastStamp = elapsed;
      rows = models.map((m) => m.frame(elapsed));
      for (let i = 0; i < 2; i++) {
        const r = rows[i];
        for (let j = 0; j < 2; j++) tag(M.signals[j] + i, P.fmt(j, r[M.signals[j]]));
        tag('beats' + i, r.beats.toFixed(1));
        tag('litres' + i, r.litres.toFixed(3));
        ruler(i);
      }
      update.forEach((move, j) => {
        const signal = M.signals[j];
        tag('delta' + j, 'Δ ' + sign(rows[1][signal] - rows[0][signal], j ? 2 : 1));
        move(elapsed, rows);
        ui('seek' + j).value = String(Math.round(elapsed));
      });
      const time = stamp(elapsed);
      tag('time', '+' + time);
      tag('stop', pick ? at(run.start, state.stop) + t(' 종료', ' stop') : t('직접 입력', 'Manual'));
      ui('clock').value = String(elapsed);
      ui('clock').setAttribute('aria-valuetext', time);
      for (const s of [0, 60, 90, 120, 180]) press('at-' + s, Math.abs(elapsed - s) < 0.05);
      tag(
        'integral',
        t('같은 시간 누적 차이 · ', 'Cumulative Δ · ') +
          sign(rows[1].beats - rows[0].beats) +
          t('회', ' beats') +
          ' · O₂ ' +
          sign(rows[1].litres - rows[0].litres, 3) +
          ' L',
      );
    }
    function sample(seconds) {
      const breath = ((seconds * state.breaths) / 60) % 1;
      return {
        chest: S.Thorax.frame(breath, state.tidal),
        air: B.expiration(breath, state.tidal),
        sides: models.map((model) => {
          const beat = model.frame(seconds).phase;
          return { beat, pump: B.wave(beat) };
        }),
      };
    }
    function advance(dt) {
      elapsed = player ? player.advance(dt, speed) : Math.min(M.endTime, elapsed + dt * speed);
      if (elapsed >= M.endTime) {
        st.motion = false;
        return true;
      }
      return !!player?.ready();
    }
    function options(i = 1) {
      if (!active(st) || !rows) return {};
      const all = view === 'body',
        detail = view === 'heart';
      return {
        levels: all
          ? B.presets.state
          : detail
            ? [0.04, 0, 0.04, 0.01, 0.01, 0.22, 1, 0.57]
            : [0.092, 0.91, 0.16, 0.025, 0.025, 0.81, 1, 0.17],
        reveal: all,
        diaphragmOnly: !all,
        playback: i === 1 ? player : null,
        beat: rows[i].phase,
        breath: ((elapsed * state.breaths) / 60) % 1,
        tidal: state.tidal,
        focus: -1,
        part: 0,
        delta: false,
        effects: [0, 0, 0, 0, 0, 0, 0, 0],
      };
    }
    function centerY(h) {
      return (h + head - foot) / 2;
    }
    function camera(w, h) {
      const v = st.view,
        all = view === 'body',
        detail = view === 'heart';
      const target = all ? [0, 0.86, 0] : detail ? [0.016, 1.29, 0.039] : [0, 1.231, 0];
      const available = Math.max(28, h - head - foot),
        width = Math.max(28, w - 5);
      const scale =
        v.zoom *
        Math.min(
          width / (all ? 0.68 : detail ? 0.19 : 0.375),
          available / (all ? 1.8 : detail ? 0.194 : 0.442),
        );
      const [x, y] = B.frame({ ...v, x: 0, y: 0, zoom: 1 }, 0.795, 1.825).project(target);
      return {
        ...v,
        x: v.x + 0.795 / 2 - x,
        y: v.y + y - 1.825 / 2 + (foot - head) / (2 * scale),
        zoom: scale / Math.min(w / 0.795, h / 1.825),
      };
    }
    function fit() {
      st.view = { ...B.initialView(), yaw: -0.12, pitch: 0 };
      st.focus = -1;
      st.part = null;
      st.pan = false;
      root.dataset.view = view;
    }
    function annotate(f) {
      if (!active(st) || !rows) return;
      const [x, y] = f.project([0.023, 1.291, 0.052]);
      const width = f.width;
      for (let i = 0; i < 2; i++) {
        const el = ui('ring' + i),
          phase = rows[i].phase;
        el.hidden = x < 5 || x > width - 5 || y < head || y > f.height - foot;
        el.style.left = x + i * width + 'px';
        el.style.top = y - head + 'px';
        el.style.opacity = String(0.08 + 0.75 * (1 - phase) ** 3);
        const d = Math.min(116, Math.max(20, f.scale * 0.108));
        el.style.width = el.style.height = d + 'px';
        el.style.transform = 'translate(-50%,-50%) scale(' + (0.45 + 0.86 * phase) + ')';
      }
    }
    function seek(s) {
      st.motion = false;
      elapsed = Math.min(180, Math.max(0, s));
    }
    function command(key) {
      if (!active(st)) return false;
      if (key === 'home') key = 'rt-fit';
      if (key === 'motion') key = 'rt-play';
      if (!key.startsWith('rt-')) return false;
      const k = key.slice(3);
      if (k === 'play') {
        actions.play(false);
        if (elapsed >= 180) elapsed = 0;
        st.motion = !st.motion;
      } else if (k === 'speed') {
        speed = speed === 1 ? 0.25 : speed === 0.25 ? 4 : 1;
        buttonOf('speed').textContent = speed + '×';
      } else if (/^at-(0|60|90|120|180)$/.test(k)) seek(Number(k.slice(3)));
      else if (k === 'view') {
        view = view === 'chest' ? 'heart' : view === 'heart' ? 'body' : 'chest';
        fit();
      } else if (k === 'fit') fit();
      else if (k === 'apply') apply();
      else if (k === 'reset') select(pick);
      else if (k === 'jump') {
        const at = state.stop;
        actions.command('preset-state');
        actions.setTime(at);
      } else if (k === 'widen') actions.command('expand');
      else if (k === 'back') actions.command('preset-state');
      else if (k === 'copy' || k === 'check') match(k === 'copy');
      else if (['curves', 'study', 'match'].includes(k)) flip(k);
      else return false;
      return true;
    }
    function slider(el) {
      if (!active(st) || !el.id.startsWith('wrt-')) return false;
      const k = el.id.slice(4);
      if (k === 'event') {
        const bout = bouts.find((row) => row.index === Number(el.value));
        if (!bout) return false;
        select(bout);
      } else if (k === 'method') {
        selected = el.value;
        updateModels(false);
      } else if (k === 'clock' || k === 'seek0' || k === 'seek1') {
        seek(el.valueAsNumber);
      } else if (k === 'tau0' || k === 'tau1') {
        custom[Number(k.slice(-1))] = el.valueAsNumber;
        updateModels(false);
      } else if (k === 'signal') {
        clearCheck();
        initializeInputs();
      } else if (k === 'test60' || k === 'test90') {
        observation = null;
        ui('limits').replaceChildren();
        tag('provenance', '');
        return false;
      } else return false;
      return true;
    }
    function info() {
      if (!active(st) || !rows) return null;
      return {
        elapsed,
        minute: st.minute,
        manual,
        selected,
        custom: custom.slice(),
        tab,
        view,
        speed,
        motion: st.motion,
        playback: player?.info() ?? null,
        event: pick?.index ?? null,
        source: { ...state, before: state.before.slice(), end: state.end.slice() },
        rows: rows.map((r, i) => ({ ...r, tau: models[i].tau.slice() })),
        compatible: observation ? { ...observation, nearest: observation.nearest.slice() } : null,
        bounds: [root.clientWidth, root.clientHeight, head, foot],
      };
    }
    return {
      open,
      close,
      tick,
      fit,
      advance,
      waiting: () => player?.waiting(),
      camera,
      centerY,
      centerX: (w) => w / 2,
      options,
      reference: () => options(0),
      dual: () => active(st),
      bodyAt: () => false,
      center: (p) => p?.bounds?.center,
      pick(p) {
        if (p?.layer === 6 || p?.layer === 5) {
          view = p.layer === 6 ? 'heart' : 'chest';
          fit();
        }
      },
      annotate,
      slider,
      command,
      info,
      snapshot,
      restore,
      dispose: close,
    };
  }
  S.WalkReturnView = Object.freeze({ active, markup, trigger, create });
})(globalThis.HWMStudio);
