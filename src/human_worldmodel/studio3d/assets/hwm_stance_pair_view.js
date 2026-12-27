/* Shared lens for paired treadmill measurements from a second cohort.
 * Each column renders the right leg at one speed. Phase and elapsed time
 * differ. Do not display a post-toe-off value for the shorter interval.
 */
(function (S) {
  'use strict';
  const P = S.StancePair,
    D = S.AchillesSpeeds;
  const active = (st) => st.studyMode === 'paces';
  const { btn, icon, research } = S.WorldView;
  const fields = [
    ['force', '힘', 'Force', 'N', '힘줄의 연장량에서 추정한 힘', 'Force from calibrated elongation'],
    ['length', '길이 변화', 'Length Δ', 'mm', '접지 직후부터의 거리 변화', 'Change in distance from contact'],
    [
      'strain',
      '변형률',
      'Strain',
      '%',
      '발바닥 굽힘 20°의 기준 길이 대비 변형률',
      'Strain relative to rest at 20° plantarflexion',
    ],
    [
      'energy',
      '탄성 에너지',
      'Energy',
      'J',
      '힘줄에 저장된 탄성 에너지 추정',
      'Estimated elastic energy stored in the tendon',
    ],
  ];
  const modes = [
    ['calf', '근육', 'Calf'],
    ['deep', '심층', 'Deep'],
    ['chain', '힘줄', 'Tendon'],
    ['bone', '뼈', 'Bone'],
  ];
  function markup(t) {
    const tag = (k, ko, en, html = '', attrs = '') => btn('pace-' + k, t(ko, en), html, '', attrs);
    const title = t('아킬레스건 · 보행 속도별 14명 비교', 'Achilles · 14 walkers at two speeds');
    const intro = t(
      '힘, 변형률, 길이 변화, 탄성 에너지는 같은 14명의 평균입니다. 자세는 별도 자료의 입각기를 맞췄습니다.',
      'Paired group means for force, strain, length change and energy. Poses come from separate walking cohorts aligned by stance phase.',
    );
    return `<section id="w-paces" aria-label="${title}" hidden>
  <div id="wsp-head">
    ${tag('single', '아킬레스건 한 걸음 보기', 'Single stance view', icon('left', 13) + t('한 걸음', 'Single'))}
    <strong title="${intro}">${t('아킬레스건 · 14명', 'Achilles · n=14')}${tag('wide', '화면 확장', 'Expand view', icon('arrow', 14))}</strong>
    ${research(t, 'achilles')}
  </div>
  <div id="wsp-stage">
    ${D.groups
      .map(
        (g, i) => `<div class="wsp-half" data-side="${i}" id="wsp-side${i}">
     <svg aria-hidden="true"><path id="wsp-tendon${i}"/><circle id="wsp-heel${i}" r="2.8"/><circle id="wsp-top${i}" r="2.8"/></svg>
     ${tag(
       'peak-' + i,
       g.speed + ' km/h · 최대 시점',
       g.speed + ' km/h · peak',
       `<span><i></i>${g.speed.toFixed(1)} km/h</span><b id="wsp-value${i}"></b><small id="wsp-unit${i}"></small>
      <span id="wsp-tick${i}"></span>
      <small id="wsp-iqr${i}"></small>`,
     )}
     <span class="wsp-caption">${t('자세 ', 'Pose ')}${P.poseGroups()[i].speed.toFixed(1)} km/h · ${Math.round(g.duration)} ms</span>
     </div>`,
      )
      .join('')}
     <span id="wsp-selection" hidden></span>
  </div>
  <div id="wsp-dock">
   <div id="wsp-modes">
    ${modes.map(([k, ko, en]) => tag('mode-' + k, ko, en)).join('')}
    ${tag('zoom', '두 발목 동시 확대', 'Toggle close-up of both heels', icon('focus', 14) + `<span>${t('확대', 'Zoom')}</span>`)}
   </div>
   <div id="wsp-metrics">
    ${fields.map(([key, ko, en, unit, desc, hint]) => tag('value-' + key, desc, hint, t(ko, en))).join('')}
    ${tag('prior', '느린 보행의 최대 힘으로 보통 걸음의 힘 추정', 'Estimate ordinary walking force from the slow peak', '<span></span>', 'aria-expanded="false" aria-controls="wsp-transfer"')}
   </div>
   <div id="wsp-transfer" hidden>
    <label for="wsp-peak">${t('2.5 최대', '2.5 peak')} <b id="wsp-before"></b></label>
    <input id="wsp-peak" type="range" step="1" min="${D.prior?.min ?? 0}" max="${D.prior?.max ?? 0}" value="${Math.round(D.prior?.mean ?? 0)}" aria-label="${t('시속 2.5킬로미터 보행 시 아킬레스건 최대 힘, N', 'Peak Achilles force in N at 2.5 km/h')}">
    <span title="${t('5 km/h에서의 보행 시점별 힘 추정값 · 14명 내부 평가', 'Conditional estimate at 5 km/h · 14 participants')}">${t('5.0 추정', '5.0 est.')} <b id="wsp-after"></b></span>
   </div>
   <div id="wsp-plot">
    <svg viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true">
     <path id="wsp-zero" stroke="#6f8fa6" stroke-dasharray="2 4"/>
     ${D.groups
       .map(
         (g, i) => `<g data-side="${i}">
       <path id="wsp-band${i}" fill="var(--side)" opacity=".105"/>
       <path id="wsp-trace${i}" stroke="var(--side)" stroke-width="1.9"/>
     </g>`,
       )
       .join('')}
     <path id="wsp-estimate" stroke="#beb7ff" stroke-width="2" stroke-dasharray="4 2"/>
     <path id="wsp-guide" d="M0 0V40" stroke="var(--right)" stroke-dasharray="2 2"/>
     <path id="wsp-now" d="M0 0V40" stroke="#ecf7ff"/>
    </svg>
    <i id="wsp-dot0" data-side="0"></i><i id="wsp-dot1" data-side="1"></i>
    <input id="wsp-phase" type="range" min="0" max="100" step=".01" aria-label="${t('보행 진행 시점', 'Position in stance')}">
   </div>
   <div id="wsp-controls">
     ${tag('play', '입각기 ⅛배속 재생', 'Play at ⅛ speed', icon('play', 14))}
     ${tag('start', '뒤꿈치 접지', 'Heel strike', t('접지', 'Start'))}
     ${tag('normalized', '입각기 비율 맞추기', 'Match stance percentages', t('입각기', 'Stance'))}
     ${tag('time', '같은 경과 시간으로 맞추기', 'Match elapsed times', t('경과 시간', 'Elapsed'))}
     <output id="wsp-position" for="wsp-phase"></output>
     ${tag('end', '발끝이 떨어지는 시점', 'Toe-off moment', t('발끝 이탈', 'Toe-off'))}
   </div>
  </div>
 </section>`;
  }

  function create(host, st, actions) {
    const { t, ko } = st.l,
      root = host.querySelector('#w-paces');
    const ui = Object.fromEntries([...root.querySelectorAll('[id]')].map((el) => [el.id.slice(4), el]));
    const buttons = Object.fromEntries(
      [...root.querySelectorAll('button')].map((el) => [el.dataset.w.slice(5), el]),
    );
    const press = (k, v) => buttons[k].setAttribute('aria-pressed', String(!!v));
    const path = (el, d) => el.setAttribute('d', d);
    buttons.prior.hidden = !D.prior;
    let mode = 'calf',
      key = 'force',
      prior = null,
      elapsed = false,
      focal = false,
      pos = 0;
    let frames = null,
      state = null,
      graph = null,
      signature = '',
      wasMoving = false;
    let foot = 0,
      head = 0,
      cam = null;
    function clear() {
      st.focus = -1;
      st.part = null;
    }
    function fit() {
      st.view = { ...S.Body.initialView(), yaw: Math.PI + 0.66, pitch: -0.045 };
      st.pan = false;
      clear();
    }
    function open(origin) {
      actions.play(false);
      wasMoving = st.motion;
      st.studyMode = 'paces';
      st.motion = false;
      st.labels = true;
      st.tall = false;
      prior = null;
      mode = origin?.mode ?? 'calf';
      key = 'force';
      elapsed = false;
      pos = origin?.phase ?? P.peak(1, key, false);
      focal = !!origin?.focal;
      fit();
      signature = '';
    }
    function close() {
      st.motion = wasMoving;
      st.part = null;
      state = frames = prior = null;
      ui.peak.value = String(Math.round(D.prior?.mean ?? 0));
    }
    function seek(p) {
      actions.play(false);
      st.motion = false;
      pos = p;
    }
    function slider(input) {
      if (!active(st)) return false;
      if (input === ui.phase) seek(input.valueAsNumber);
      else if (input === ui.peak && prior != null) {
        seek(pos);
        prior = input.valueAsNumber;
      } else return false;
      return true;
    }
    function command(k) {
      if (!active(st)) return false;
      if (k === 'motion') k = 'pace-play';
      if (!k.startsWith('pace-')) return false;
      k = k.slice(5);
      if (k === 'back') {
        if (prior != null) prior = null;
        else if (st.part) clear();
        else if (focal || st.view.zoom !== 1) {
          focal = false;
          fit();
        } else actions.command('achilles-open');
      } else if (k === 'zoom') {
        focal = !focal;
        fit();
      } else if (k === 'play') {
        actions.play(false);
        if (!st.motion && pos >= 100) pos = 0;
        st.motion = !st.motion;
      } else if (k === 'time' || k === 'normalized') {
        seek(pos);
        elapsed = k === 'time';
      } else if (k.startsWith('mode-') && S.AchillesMesh.modes.includes(k.slice(5))) {
        mode = k.slice(5);
        clear();
      } else if (k.startsWith('value-') && P.channels.includes(k.slice(6))) {
        key = k.slice(6);
        if (key !== 'force') prior = null;
      } else if (k === 'peak-0' || k === 'peak-1') {
        seek(P.peak(Number(k.at(-1)), key, elapsed));
      } else if (k === 'prior' && D.prior) {
        seek(pos);
        key = 'force';
        prior = prior == null ? ui.peak.valueAsNumber : null;
      } else if (k === 'start') seek(0);
      else if (k === 'end') {
        const last = P.till(1, elapsed);
        seek(elapsed && pos < last ? last : 100);
      } else return false;
      return true;
    }
    function advance(dt) {
      pos = Math.min(100, pos + (dt * 100000) / (8 * P.duration));
      if (pos === 100) st.motion = false;
      return !st.motion;
    }
    function header() {
      graph = P.graph(key, elapsed, prior);
      for (let i = 0; i < 2; i++) {
        path(ui['band' + i], graph.paths[i].area);
        path(ui['trace' + i], graph.paths[i].line);
      }
      path(ui.estimate, graph.paths[1].estimate);
      path(ui.zero, 'M0 ' + graph.zero + 'H300');
      ui.guide.setAttribute('transform', 'translate(' + graph.paths[1].dx + ' 0)');
      ui.guide.style.display = elapsed ? '' : 'none';
      ui.transfer.hidden = prior == null;
      buttons.prior.querySelector('span').textContent =
        prior == null ? t('최대 힘 입력', 'Slow peak') : t('추정 끄기', 'Hide est.');
      buttons.prior.setAttribute('aria-expanded', String(prior != null));
      const action = st.motion ? t('일시 정지', 'Pause') : t('입각기 ⅛배속 재생', 'Play at ⅛ speed');
      buttons.play.title = buttons.play.ariaLabel = action;
      buttons.play.innerHTML = icon(st.motion ? 'pause' : 'play', 14) + '<span>⅛×</span>';
      for (const [k] of modes) press('mode-' + k, k === mode);
      for (const k of P.channels) press('value-' + k, k === key);
      press('zoom', focal);
      press('wide', st.expanded);
      buttons.wide.title = buttons.wide.ariaLabel = st.expanded
        ? t('패널 표시', 'Show panels')
        : t('화면 확장', 'Expand view');
      press('normalized', !elapsed);
      press('time', elapsed);
      press('prior', prior != null);
    }
    function tick() {
      if (!active(st)) {
        if (!root.hidden) root.hidden = true;
        state = frames = null;
        return;
      }
      root.hidden = false;
      state = P.read(pos, elapsed, prior);
      frames = S.AchillesMesh.mesh().pair(state, mode);
      const stamp = [key, prior, elapsed, mode, focal, st.motion, st.expanded].join('/');
      if (stamp !== signature) {
        signature = stamp;
        header();
      }
      const [, label, name, unit] = fields.find((a) => a[0] === key);
      const number = (v) => v.toFixed(key === 'force' ? 0 : key === 'strain' ? 2 : 1).replace('-', '−');
      const now = elapsed ? Math.round((pos * P.duration) / 100) + ' ms' : pos.toFixed(1) + '%';
      ui.position.textContent = now;
      ui.phase.value = String(pos);
      const read = [now, t(label, name)];
      for (const [i, row] of state.records.entries()) {
        const mark = buttons['peak-' + i];
        const side = ui['side' + i];
        const value = ui['value' + i];
        const hint = ui['tick' + i];
        const spot = ui['dot' + i];
        side.dataset.ended = String(row.ended);
        mark.hidden = !st.labels;
        value.textContent = row.ended ? '—' : number(row[key]);
        ui['unit' + i].textContent = row.ended ? '' : unit;
        hint.textContent = row.ended
          ? t('이탈 후 정지', 'Toe-off held')
          : elapsed
            ? row.phase.toFixed(1) + '%'
            : Math.round(row.ms) + ' ms';
        const range = ui['iqr' + i];
        range.textContent = row.ended
          ? ''
          : t('중간 50% ', 'IQR ') + row[key + 'Range'].map(number).join('–');
        const text =
          row.speed + ' km/h · ' + value.textContent + ui['unit' + i].textContent + ' · ' + hint.textContent;
        read.push(text);
        mark.setAttribute('aria-label', text + t(' · 최대 시점 보기', ' · jump to peak'));
        spot.hidden = row.ended;
        spot.style.left = pos + '%';
        spot.style.top = (100 * graph.y(row[key])) / 40 + '%';
      }
      path(ui.now, 'M' + pos * 3 + ' 0v40');
      ui.phase.setAttribute('aria-valuetext', read.join(' · '));
      if (prior != null) {
        ui.before.textContent = prior + ' N';
        ui.after.textContent = state.records[1].ended ? '—' : Math.round(state.records[1].estimate) + ' N';
      }
      ui.selection.hidden = !st.part;
      ui.selection.textContent = st.part ? (ko ? st.part.ko : st.part.name) : '';
      foot = ui.dock.offsetHeight + 4;
      head = ui.head.offsetHeight + 4;
      ui.stage.style.top = head + 'px';
      ui.stage.style.bottom = foot + 'px';
    }

    const offset = (w) => (st.labels ? (w < 217 ? 0.19 : 0.12) * w : 0);
    const centerY = (h) => (head + h - foot - (h <= 262 ? 0 : 17)) / 2;
    function camera(w, h) {
      const available = Math.max(15, h - head - foot - (h <= 262 ? 3 : 19));
      const scale = st.view.zoom * Math.min(w / (focal ? 0.27 : 0.52), available / (focal ? 0.252 : 0.55));
      cam = frames.map((frame, i) => {
        const a = frame.anchors;
        const end = focal ? a.junction : a.FJ1397;
        const target = a.heel.map((x, k) => x + (end[k] - x) * (focal ? 0.5 : 0.54));
        if (!focal) {
          target[1] = 0.265;
          target[2] += 0.029;
        }
        const view = { ...st.view, x: 0, y: 0, zoom: scale / Math.min(w / 0.795, h / 1.825) };
        const [x, y] = S.Body.frame(view, w, h).project(target);
        view.x = st.view.x + (w / 2 + (i ? -1 : 1) * offset(w) - x) / scale;
        view.y = st.view.y + (y - centerY(h)) / scale;
        return view;
      });
      return cam[1];
    }
    function annotate({ width, height }) {
      for (const [i, f] of frames.entries()) {
        const eyes = S.Body.frame(cam[i], width, height);
        const mark = ui['tendon' + i];
        mark.parentElement.style.display = st.labels ? '' : 'none';
        if (!st.labels) continue;
        function dot(k, name) {
          const [x, y] = eyes.project(f.anchors[k]);
          const node = ui[name + i];
          node.setAttribute('cx', x);
          node.setAttribute('cy', y - head);
          return x + ' ' + (y - head);
        }
        const a = dot('heel', 'heel'),
          b = dot('junction', 'top');
        path(mark, 'M' + a + 'L' + b);
      }
    }
    const options = (i = 1) => (frames ? { layer: frames[i].layer, revision: frames[i].revision } : null);
    function info() {
      if (!frames) return null;
      return {
        ...state,
        mode,
        channel: key,
        focal,
        playing: st.motion,
        phase: state.records[0].phase,
        part: st.part?.key ?? null,
        poses: frames.map((f) => ({
          span: f.span,
          gait: f.gait,
          speed: f.group.speed,
          revision: f.revision,
          triangles: f.layer.triangles,
        })),
      };
    }
    function center(p) {
      const r = S.AchillesMesh.mesh().ranges.get(p.key);
      if (!r) return frames[1].anchors.junction;
      const v = frames[1].layer.vertices;
      const point = [0, 0, 0];
      for (let i = r.first * 12; i < (r.first + r.n) * 12; i += 12)
        for (let k = 0; k < 3; k++) point[k] += v[i + k] / r.n;
      return point;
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
      options,
      reference: () => ({ camera: cam[0], achilles: options(0) }),
      centerY,
      centerX: (w, x) => w / 2 + (x == null ? 0 : (x < w ? 1 : -1) * offset(w)),
    };
  }
  S.StancePairView = Object.freeze({ active, markup, create });
})(globalThis.HWMStudio);
