/* One balance across the digestive view and the urinary view.
 * All mass readings refer to available carbohydrate (grams), including
 * partial intake and overlapping digestion. Antrum replay is a separate MRI clock. */
(function (S) {
  'use strict';
  const { btn, icon, clock } = S.WorldView;
  const fmt = (v) => v.toFixed(1).replace(/\.0$/, '');
  const grams = (x) => (x > 1e-6 && x < 0.05 ? '<0.05' : fmt(x)) + ' g';
  const clamp = (x) => Math.max(-1, Math.min(1, x));
  function read(run, t) {
    if (!Number.isInteger(t) || t < 0 || t > run.n) throw RangeError('Digestive time');
    const { mass, data, renal } = S.TractView.metabolism(run);
    const change = (v) => (t ? v[t] - v[t - 1] : null);
    return {
      minute: t,
      consumed: mass.consumed[t],
      stomach: mass.stomach[t],
      intestine: mass.intestine[t],
      absorbed: mass.absorbed[t],
      uptake: change(mass.absorbed),
      systemic: mass.systemic[t],
      rate: mass.systemicRate[t],
      glucose: data.glucose[t],
      insulin: data.insulin[t],
      insulinChange: change(data.insulin),
      bladder: renal.volume[t],
      voided: renal.voided[t],
    };
  }
  // Allocate displayed tenths to the largest fractional remainders so
  // each visible balance adds up, with no changes to the simulation.
  function portions(q) {
    const keys = ['stomach', 'intestine', 'absorbed'];
    const raw = keys.map((k) => 10 * q[k]);
    const units = raw.map(Math.floor);
    const total = Math.round(10 * q.consumed);
    const rest = total - units.reduce((s, x) => s + x, 0);
    if (rest < 0 || rest > keys.length) throw RangeError('Unbalanced carbohydrate');
    const order = [0, 1, 2].sort((a, b) => raw[b] - units[b] - (raw[a] - units[a]));
    for (let j = 0; j < rest; j++) units[order[j]]++;
    return {
      consumed: total / 10,
      stomach: units[0] / 10,
      intestine: units[1] / 10,
      absorbed: units[2] / 10,
    };
  }
  function signals(q, b) {
    // Display scales, never thresholds or regional concentration fields.
    // Rates are schematic indices of systemic appearance, not local flux.
    return [
      clamp((q.stomach - b.stomach) / 60),
      clamp((q.intestine - b.intestine) / 15),
      clamp((q.insulin - b.insulin) / 50),
      clamp(q.rate - b.rate),
    ];
  }
  // The default points to the most recent meal. It does not limit
  // measurements to this event or discard any of the earlier intake.
  function latest(events, t) {
    let pick = -1;
    for (const [i, e] of events.entries()) {
      if (e.kind !== 'meal' || e.at > t) continue;
      if (pick < 0 || e.at >= events[pick].at) pick = i;
    }
    return pick;
  }
  function signal(st) {
    if (st.preset !== 'digest' || st.digestMode !== 'wall' || st.multi) return null;
    return S.HomeGastric.signal(st.gastricStudy ?? 4, st.gastricPhase ?? 0, st.gastricSite ?? 1);
  }
  // Independent measurement clock. The chosen x is in the reference
  // stomach's coordinates, upstream of breathing, camera and the cut.
  function opened(st) {
    return !!(
      st.gastricOpen &&
      st.preset === 'digest' &&
      st.digestMode === 'wall' &&
      !st.section &&
      !st.multi &&
      !st.sequence &&
      !st.stride &&
      !st.reach
    );
  }
  function gauge(g) {
    const column = S.HomeGastric.profile(g.index).columns[g.mark];
    const { cm2, reduction, lines } = column.read(g.phase);
    return { site: g.mark + 1, x: g.x, cm2, reduction, peak: column.peak, ref: column.ref, lines };
  }
  function outline(lines) {
    // The actual triangle intersections need not arrive in edge order.
    // Keep each segment separate, including in a section with two loops.
    return lines
      .map(
        ([a, b, c, d]) =>
          'M' + b.toFixed(2) + ' ' + (-a).toFixed(2) + 'L' + d.toFixed(2) + ' ' + (-c).toFixed(2),
      )
      .join('');
  }
  function controls(t) {
    const label = t('위 전정부의 모의 단면', 'Modelled antral section');
    return `<div class="wg-side" id="wg-slice" aria-label="${label}" role="group" hidden>
      <span class="wg-caption">${t('전정부 단면', 'Antrum')}</span>
      <div id="wg-sites">${[1, 2, 3].map((i) => btn('digest-site-' + i, t('단면 ', 'Section ') + i, String(i), 'wg-site')).join('')}</div>
      <svg viewBox="-28 0 56 56" id="wg-outline" aria-hidden="true" fill="none" stroke-linecap="round">
        <path id="wg-relaxed" stroke="#6a93a0" stroke-width="1"/>
        <path id="wg-live" stroke="#8afce0" stroke-width="1.8"/>
      </svg>
      <span><b id="wg-area"></b> cm²</span>
      <span id="wg-occlusion"></span>
      <button type="button" id="wg-peak" data-w="digest-peak">${t('최대 수축', 'Peak')}</button>
    </div>`;
  }
  function labelling(mode, t) {
    return {
      route: t('소화관', 'Gut'),
      wall: t('위 수축', 'Wave'),
      portal: t('간문맥', 'Portal vein'),
      pancreas: t('췌장', 'Pancreas'),
      duct: t('췌관', 'Duct'),
    }[mode];
  }
  function markup(t) {
    const name = t('소화와 흡수', 'Digestion and absorption');
    const item = (id, label) => `<div data-pool="${id}"><span>${label}</span><b id="wg-${id}"></b></div>`;
    return `<section id="w-digest" hidden aria-label="${name}">
      <button type="button" id="wg-blood" data-w="digest-portal" class="wg-side">
        <span>${t('혈당', 'Glucose')}</span>
        <span><b id="wg-glucose"></b> mg/dL</span>
        <span class="wg-extra">${t('혈중 유입', 'Appearance')}</span><small id="wg-rate"></small>
        <small><span class="wg-extra">${t('누적', 'Total')}</span> <span id="wg-reached"></span></small>${S.TractView.caution(t, 'wg-caution')}
        <span class="wg-go">${icon('pulse', 14)}<span id="wg-liver"></span></span>
      </button>
      <button type="button" id="wg-islet" data-w="digest-pancreas" class="wg-side">
        <span>${t('인슐린', 'Insulin')}</span>
        <span><b id="wg-insulin"></b> µU/mL</span>
        <span class="wg-extra">${t('직전 1분 변화', 'Last minute')}</span><small id="wg-trend"></small>
        <span class="wg-go">${icon('focus', 14)}<span id="wg-pancreas"></span></span>
      </button>
      ${controls(t)}
      <div id="wg-dock">
        <div id="wg-inventory">
          <div class="wg-line">
            <span title="${t('지금까지 먹은 탄수화물에서 식이섬유를 뺀 양', 'Carbohydrate eaten so far, less fibre')}">${t('가용 탄수화물', 'Available carbs')} <b id="wg-total"></b></span>
            <button type="button" data-w="digest-edit" id="wg-edit">${icon('edit', 13)}<span></span></button>
          </div>
          <div id="wg-strip" aria-hidden="true"><i data-pool="stomach"></i><i data-pool="intestine"></i><i data-pool="absorbed"></i></div>
          <div id="wg-legend">
            ${item('stomach', t('위', 'Stomach'))}${item('intestine', t('소장', 'Small bowel'))}${item('absorbed', t('누적 흡수', 'Absorbed'))}
          </div>
        </div>
        <div id="wg-wave" hidden>
          <div class="wg-line">
           <label for="wg-study">MRI<span class="wg-long">${t(' 기준', ' reference')}</span></label>
           <select id="wg-study">${S.GastricCycles.map((m, i) => `<option value="${i}">${m.arm ? t('유동식', 'Liquid') : t('고형식', 'Solid')} · ${m.start}–${m.minute}${t('분', ' min')}</option>`).join('')}</select>
           <span id="wg-shape"></span>
           <button type="button" data-w="digest-open" id="wg-open"></button>
          </div>
          <div class="wg-line" id="wg-motion">
           <button type="button" data-w="digest-play" id="wg-play"></button>
           <input id="wg-cycle" type="range" value="0" min="0" step="1" max="1000" aria-label="${t('MRI 기준 위 수축 한 주기', 'One reference cycle of gastric contractions')}">
           <span id="wg-time"></span>
          </div>
        </div>
        <div id="wg-actions">
          ${['route', 'wall', 'duct'].map((x) => btn('digest-' + x, labelling(x, t), '', 'wg-tab')).join('')}
          ${btn('digest-bladder', t('같은 시각의 방광 보기', 'Bladder at this time'), t('방광', 'Bladder') + icon('right', 12), 'wg-tab')}
        </div>
      </div>
    </section>`;
  }
  // Keep the subject between the top tools and the inventory on a
  // portrait phone. Once the viewer orbits or pans, keep their framing.
  function camera(mode, w, h, cards = true, open = false) {
    const route = mode === 'route',
      wall = mode === 'wall',
      portal = mode === 'portal';
    const [x, y, z, sx, sy, yaw, max] = open
      ? [0.037, 1.156, 0.055, 0.185, 0.184, 0.085, 7.32]
      : route
        ? [0, 1.053, 0.034, 0.231, 0.37, -0.125, 3.3]
        : wall
          ? [0.038, 1.149, 0.052, 0.187, 0.19, 0.21, 6.9]
          : portal
            ? [-0.014, 1.126, 0.034, 0.268, 0.296, -0.21, 4.6]
            : [0.011, 1.108, 0.031, 0.137, 0.105, -0.13, 9.85];
    const top = cards ? (h <= 350 ? 45 : 54) : 0;
    const dock = cards ? (h <= 350 ? 86 : w <= 550 ? 112 : 127) : 0;
    const margin = cards ? Math.min(0.245 * w, 144) : 0;
    const span = Math.min(w / 0.795, h / 1.825);
    const scale = Math.max(1, Math.min(max * span, (w - 2 * margin) / sx, (h - top - dock) / sy));
    const zoom = span > 0 ? Math.max(0.75, Math.min(15, scale / span)) : max;
    const pitch = open ? -0.68 : 0;
    return {
      yaw,
      pitch,
      zoom,
      x: -x * Math.cos(yaw) + z * Math.sin(yaw),
      y:
        (0.86 - y) * Math.cos(pitch) -
        (x * Math.sin(yaw) + z * Math.cos(yaw)) * Math.sin(pitch) +
        ((dock - top) * 0.5) / scale,
    };
  }
  function create(host, st, actions) {
    const { t } = st.l;
    const root = host.querySelector('#w-digest');
    const ui = Object.fromEntries([...root.querySelectorAll('[id]')].map((n) => [n.id.slice(3), n]));
    const strip = [...ui.strip.children];
    const edit = ui.edit.querySelector('span');
    const active = () => st.preset === 'digest' && !st.multi;
    let run, stamp, state, header, profileKey, traceKey;
    function trace(wave) {
      const id = wave.index + '/' + wave.mark,
        row = id + '/' + wave.phase;
      if (traceKey === row) return;
      traceKey = row;
      const result = gauge(wave);
      if (profileKey !== id) {
        profileKey = id;
        for (const [i, el] of [...ui.sites.children].entries())
          el.setAttribute('aria-pressed', String(i === wave.mark));
        const rest = S.HomeGastric.profile(wave.index).columns[wave.mark].rest;
        ui.relaxed.setAttribute('d', outline(rest.lines));
        // Centre the graph on this particular antral section, keeping
        // the same physical scale for all phases and all three sites.
        const points = rest.lines.map(([a, b]) => [b, -a]);
        const center = (k) => {
          const values = points.map((p) => p[k]);
          return (Math.max(...values) + Math.min(...values)) / 2;
        };
        ui.outline.setAttribute('viewBox', [center(0) - 27, center(1) - 27, 54, 54].join(' '));
        ui.slice.title = t(
          '청록색은 현재 단면, 회색은 수축 전 형상입니다. 감소율은 기준 면적 대비 값입니다.',
          'Teal shows the current section. Grey shows the resting shape. Reduction is relative to the reference area.',
        );
      }
      ui.live.setAttribute('d', outline(result.lines));
      ui.area.textContent = result.cm2.toFixed(2);
      const rate = (100 * result.reduction).toFixed(1);
      ui.occlusion.textContent = rate + t('% 감소', '% down');
    }
    function refresh() {
      const mode = st.digestMode || 'route';
      const wall = mode === 'wall';
      root.dataset.selected = String(!!st.part);
      root.dataset.mode = mode;
      const key = [mode, st.minute, st.start].join('/');
      if (run !== st.result.current || stamp !== key) {
        run = st.result.current;
        stamp = key;
        const q = (state = read(run, st.minute));
        const scaled = portions(q);
        ui.total.textContent = grams(scaled.consumed);
        ui.caution.hidden = !S.TractView.beyondMeals(run, st.minute);
        for (const bar of strip) {
          const k = bar.dataset.pool;
          ui[k].textContent = grams(scaled[k]);
          bar.style.width = (q.consumed > 0 ? (100 * q[k]) / q.consumed : 0) + '%';
        }
        ui.glucose.textContent = String(Math.round(q.glucose));
        ui.insulin.textContent = fmt(q.insulin);
        ui.rate.textContent = (q.rate > 1e-6 && q.rate < 0.005 ? '<0.005' : q.rate.toFixed(2)) + ' g/min';
        ui.reached.textContent = grams(q.systemic);
        const diff = q.insulinChange;
        ui.trend.textContent =
          diff == null
            ? '—'
            : (Math.abs(diff) < 0.05 ? '≈0' : (diff > 0 ? '+' : '−') + Math.abs(diff).toFixed(1)) + ' µU/mL';
        const i = latest(st.events, q.minute);
        edit.textContent =
          i < 0 ? t('식사 추가', 'Add meal') : clock(st.start + st.events[i].at) + t(' 분량', ' portion');
      }
      ui.wave.hidden = !wall;
      ui.inventory.hidden = wall;
      const wave = signal(st);
      const open = opened(st);
      const label = [mode, wave?.index, st.motion, open, !!st.section].join('/');
      if (label !== header) {
        header = label;
        ui.slice.hidden = !open;
        ui.islet.hidden = open;
        root.dataset.open = String(open);
        for (const b of root.querySelectorAll('[data-w^="digest-"]')) {
          const x = b.dataset.w.slice(7);
          if (['edit', 'play', 'open', 'peak', 'bladder'].includes(x) || x.startsWith('site-')) continue;
          b.setAttribute('aria-pressed', String(mode === x));
        }
        ui.liver.textContent = labelling(mode === 'portal' ? 'route' : 'portal', t);
        ui.pancreas.textContent = labelling(mode === 'pancreas' ? 'route' : 'pancreas', t);
        if (wall) {
          ui.study.value = String(wave.index);
          ui.open.hidden = !!st.section;
          ui.open.setAttribute('aria-pressed', String(open));
          ui.open.textContent = open ? t('외벽', 'Close') : t('내벽', 'Inside');
          ui.open.title = open
            ? t('위의 외벽 보기', 'Show the exterior')
            : t('위벽 열고 단면 보기', 'Open the wall and measure antral sections');
          ui.play.innerHTML = st.motion ? icon('pause', 15) : icon('play', 15);
          ui.play.setAttribute('aria-label', st.motion ? t('정지', 'Pause') : t('재생', 'Play'));
          ui.play.setAttribute('aria-pressed', String(!!st.motion));
          ui.shape.textContent = wave.motion.cpm[0].toFixed(2) + t(' 회/분', ' /min');
        }
      }
      if (wave) {
        if (open) trace(wave);
        ui.cycle.value = String(Math.round(wave.phase * 1000));
        ui.time.textContent = wave.at.toFixed(1) + ' / ' + wave.period.toFixed(1) + ' s';
        ui.cycle.setAttribute('aria-valuetext', ui.time.textContent);
      }
    }
    function tick() {
      root.hidden =
        !active() ||
        !!st.lens ||
        !st.labels ||
        st.pair ||
        st.organs ||
        !!st.reach ||
        !!st.sequence ||
        !!st.stride;
      if (!root.hidden) refresh();
    }
    function advance(seconds) {
      const g = signal(st);
      if (g) st.gastricPhase = (g.phase + seconds / g.period) % 1;
    }
    function slider(input) {
      if (input.id !== 'wg-cycle' && input.id !== 'wg-study') return false;
      actions.play(false);
      st.motion = false;
      if (input.id === 'wg-cycle') st.gastricPhase = input.valueAsNumber / 1000;
      else st.gastricStudy = Number(input.value);
      return true;
    }
    function options(left = false) {
      if (!active()) return {};
      const mode = st.digestMode || 'route';
      const a = read(st.result.current, st.minute),
        b = read(st.result.base, st.minute);
      const meal = signals(left ? b : a, b);
      if (mode === 'wall') meal[3] = 0;
      return { gutMode: mode, meal, wave: signal(st), gastricOpen: opened(st) };
    }
    function info() {
      if (root.hidden || !state) return null;
      const g = signal(st);
      let section = null;
      if (g && opened(st)) {
        const { site, x, cm2, reduction, peak, ref } = gauge(g);
        section = { site, x, cm2, reduction, peak, ref };
      }
      return {
        ...state,
        mode: st.digestMode || 'route',
        section,
        wave: g
          ? { phase: g.phase, index: g.index, seconds: g.at, period: g.period, playing: !!st.motion }
          : null,
      };
    }
    return { active, tick, advance, slider, options, info };
  }
  S.DigestionView = Object.freeze({
    opened,
    gauge,
    read,
    camera,
    portions,
    signals,
    latest,
    signal,
    create,
    markup,
  });
})(globalThis.HWMStudio);
