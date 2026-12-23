/* Mark one closing minute of the renal solver. The mark follows water
 * and glucose together through the default shift and well-mixed reservoir.
 * It never assigns a molecule of urine glucose to a particular food. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    U = S.Specimen;
  const cache = new WeakMap();
  function ledger(r) {
    const { run } = r.day;
    if (!cache.has(run)) cache.set(run, S.Pathway.ledger(run));
    return cache.get(run);
  }
  function automatic(r) {
    const {
      plan: { start, end },
    } = r;
    const { renal } = ledger(r);
    const first = renal.samples.find((s) => s.at > start + renal.settings.delay && s.at <= end);
    // Restrict the search to sources that could reach the first collection.
    // In short previews there may not be a collection or even a full transit.
    const stop = Math.max(start + 1, (first?.at ?? end) - renal.settings.delay);
    let peak = start + 1;
    for (let m = start + 2; m <= stop; m++) if (renal.excreted[m] > renal.excreted[peak]) peak = m;
    return peak;
  }
  // Same scale for every minute and for both alternatives. Preserve a
  // distinct code for an empty bladder. The chart ends at 1000 mg/dL.
  const tone = (x) => (x === null ? -1 : Math.min(1, Math.log1p(x) / Math.log1p(1000)));
  function reading(r, origin, t, drain = null) {
    const l = ledger(r);
    const q = U.tagged(l, origin, t, drain);
    const packets = U.inFlight(l, t);
    const delay = l.renal.settings.delay;
    const sample = l.renal.samples.find((s) => s.at >= q.arrival && s.at <= r.plan.end);
    const signal = [
      tone(q.mixture.mgDl),
      q.age ?? -1,
      q.retained.ml > 0 ? 1 : 0,
      delay,
      ...packets.map((x) => tone(x.mgDl)),
    ];
    const stage = !q.source
      ? 'before'
      : q.age !== null
        ? 'moving'
        : q.retained.ml === 0
          ? 'out'
          : q.released.ml > 0
            ? 'partial'
            : 'mixed';
    const sampleMg = drain?.glucose ?? l.renal.released[t];
    const share = sampleMg > 0 ? (100 * q.collected.mg) / sampleMg : null;
    return { q, packets, sample: sample?.at, delay, stage, signal, share };
  }
  // A route can start in a partially played day. Keep absolute solver
  // minutes here and only subtract the start when exporting elapsed time.
  function journey(track) {
    const { day } = track;
    const plan = { start: track.start.at, end: day.at };
    if (plan.end <= plan.start) return null;
    const visits = track.stops.map((s) => s.action).filter((a) => a.cfg?.bath);
    const stats = { minutes: plan.end - plan.start, visits: visits.length };
    const result = { day, plan, stats };
    const bath = (at) => visits.find((a) => a.at === at);
    function drain(frame) {
      if (frame.scene.shown.drain) return frame.scene.shown.drain;
      const { at, seconds } = frame;
      const action = bath(at);
      // A turn, an approach or a look can share the minute that the
      // ledger will later book at the start of the bathroom action.
      if (action && seconds < action.start) return { at, ...S.HomeUroflow.frame(action.cfg.bath, 0) };
      return null;
    }
    function position(at, fraction = null) {
      const a = bath(at);
      if (a && fraction != null) {
        const { rest, up, length } = a.clock.seated.times;
        // Invert HomeBath.reading. Interior points use physical flow
        // time. Pick the adjacent plateaux at 0 and 1 to avoid roundoff.
        const f = fraction <= 0 ? 0.05 : fraction >= 1 ? 0.95 : 0.1 + 0.8 * fraction;
        return a.start + (a.clock.seconds * (rest + (up - rest) * f)) / length;
      }
      return S.HomeJourney.seek(track, at);
    }
    return { result, visits, bath, drain, position };
  }
  function csv(runs, origin) {
    const lines = [
      'path,day_offset,local_minute,elapsed_min,origin_elapsed_min,arrival_elapsed_min,tag_stage,formed_tag_ml,formed_tag_glucose_mg,ureter_tag_ml,ureter_tag_glucose_mg,bladder_tag_ml,bladder_tag_glucose_mg,void_tag_ml,void_tag_glucose_mg,cumulative_void_tag_ml,cumulative_void_tag_glucose_mg,pre_void_ml,pre_void_mg,pre_void_mg_dl,bladder_ml,bladder_mg,bladder_mg_dl,void_ml,void_mg,tag_pct_of_void_glucose',
    ];
    const fmt = (x) => (x == null ? '' : Number(x.toFixed(10)));
    for (const [i, r] of runs.entries()) {
      if (!r.stats) continue;
      const {
        plan: { start, end },
        day,
      } = r;
      const { renal } = ledger(r);
      for (let t = start; t <= end; t++) {
        const { q, stage } = reading(r, origin, t);
        const { source, moving, retained, collected, released, pre, mixture } = q;
        const absolute = day.start + t;
        const sample = renal.released[t];
        lines.push(
          [
            i ? 'B' : 'A',
            Math.floor(absolute / 1440),
            absolute % 1440,
            t - start,
            origin - start,
            q.arrival - start,
            stage,
            ...[source, moving, retained, collected, released].flatMap((p) => [fmt(p?.ml), fmt(p?.mg)]),
            ...[pre, mixture].flatMap((p) => [fmt(p.ml), fmt(p.mg), fmt(p.mgDl)]),
            fmt(renal.voided[t]),
            fmt(sample),
            fmt(sample > 0 ? (100 * collected.mg) / sample : null),
          ].join(','),
        );
      }
    }
    return lines.join('\n') + '\n';
  }
  const names = {
    before: ['생성 전', 'Not formed'],
    moving: ['요관 이동 중', 'In transit'],
    mixed: ['방광에서 혼합', 'In bladder'],
    partial: ['일부 배출', 'Partly voided'],
    out: ['배출 완료', 'Voided'],
  };
  function markup(t, button, prefix = 'on') {
    const v = S.WorldView;
    const b = (key, ko, en, body = '', attr = '') => button('trace-' + key, t(ko, en), body, attr);
    return `<section id="hm-${prefix}-tracer" hidden aria-label="${t('소변 1분치 추적', 'Trace one minute of urine')}">
      <header><strong>${t('소변 1분치 추적', 'One minute of urine')}</strong><span id="hm-${prefix}-tag-stage"></span>
      ${prefix === 'on' ? b('save', '두 경로 추적 CSV', 'Export traced paths', 'CSV') : b('save', '계획 추적 CSV', 'Export traced route', 'CSV')}
      ${b('close', '추적 닫기', 'Close trace', v.icon('close', 15))}</header>
      <div id="hm-${prefix}-tag-source"></div>
      <div class="ut-line">
        ${b('origin', '생성된 시각', 'Formation minute', '<span></span><b></b>')}
        ${b('arrival', '방광에 들어간 시각', 'Bladder arrival', '<span></span><b></b>')}
        ${b('sample', '도착 후 첫 배뇨', 'First void after arrival', '<span></span><b></b>')}
      </div>
      <div class="ut-legend"><span>${t('콩팥', 'Kidneys')}</span><span id="hm-${prefix}-tag-delay"></span><span>${t('방광', 'Bladder')}</span></div>
      <div id="hm-${prefix}-packets"></div>
      <div class="ut-scale"><span>${t('농도', 'Glucose')} · mg/dL</span><i></i><span>${t('로그', 'log')} · 0–1,000</span></div>
      <div id="hm-${prefix}-tag-flow">
         ${b('prev', '1분 전', 'One minute earlier', v.icon('left', 15))}
         <div><span id="hm-${prefix}-tag-level"></span><span id="hm-${prefix}-tag-shape"></span></div>
         ${b('next', '1분 뒤', 'One minute later', v.icon('right', 15))}
      </div>
      <div id="hm-${prefix}-tag-amount" role="group" aria-label="${t('표시한 1분치의 분포', 'Distribution of the marked minute')}"></div>
      <small id="hm-${prefix}-tag-share" hidden></small>
      <div class="ut-tools">
        ${b('mark', '현재 분 표시', 'Mark this minute')}
        ${b('peak', '배설 최고점', 'Peak excretion')}
        ${b('lens', '방광 확대', 'Bladder zoom', '', 'aria-pressed="false"')}
      </div>
    </section>`;
  }
  // The same log scale is used by the shader and the time cells.
  const ramp = [
    [40, 148, 229],
    [35, 215, 187],
    [251, 183, 77],
    [249, 98, 74],
    [233, 113, 223],
  ];
  function colour(v) {
    const u = 4 * v;
    const i = Math.min(Math.floor(u), 3);
    return 'rgb(' + ramp[i].map((x, j) => Math.round(x + (ramp[i + 1][j] - x) * (u - i))).join(',') + ')';
  }
  function create({ el, btn, form, t, stamp, flat, initial, prefix = 'on' }) {
    let open = initial,
      lens = false,
      origin = null,
      state = null,
      shown = null,
      peak = null;
    const panel = el('tracer');
    const b = (k) => btn('trace-' + k);
    const status = (k, on) => b(k).setAttribute('aria-pressed', String(on));
    const text = (id, x) => {
      const e = el('tag-' + id);
      if (e.textContent !== x) e.textContent = x;
    };
    const step = (key, label, r, time) => {
      const node = b(key);
      const valid = time != null && time >= r.plan.start && time <= r.plan.end;
      const stampText = valid ? stamp(r, time) : '—';
      if (node.lastElementChild.textContent !== stampText) {
        node.firstElementChild.textContent = label;
        node.lastElementChild.textContent = stampText;
        node.disabled = !valid;
        node.setAttribute('aria-label', node.title + ' · ' + stampText);
      }
      status(key, valid && time === state.q.t);
    };
    function toggle(on) {
      open = !!on;
      form.dataset.tracing = String(open);
      panel.hidden = !open;
      if (prefix === 'on') {
        b('open').hidden = open;
        b('badge').hidden = open;
      } else b('open').setAttribute('aria-expanded', String(open));
      lens = false;
      status('lens', false);
      b('lens').hidden = flat;
      if (!open) state = null;
    }
    function set(r, restart = false) {
      shown = r;
      peak = automatic(r);
      if (restart || !origin || origin <= r.plan.start || origin > r.plan.end) origin = peak;
      const delay = ledger(r).renal.settings.delay;
      text(
        'delay',
        delay
          ? t('1칸 1분 · 총 ' + delay + '분', '1 min per cell · ' + delay + ' min')
          : t('즉시 혼합', 'Immediate mixing'),
      );
      const boxes = el('packets');
      if (boxes.childElementCount !== delay) {
        boxes.innerHTML = Array.from({ length: delay }, (_, i) =>
          S.HomeView.btn(prefix + '-trace-cell-' + i, String(i + 1), '<i></i>'),
        ).join('');
      }
      boxes.hidden = !delay;
      return Math.min(origin + Math.floor(delay / 2), r.plan.end);
    }
    function draw(r, at, drain) {
      if (!open) return;
      if (shown !== r) set(r);
      state = reading(r, origin, at, drain);
      const { q, stage, sample, packets, share } = state;
      const { source, moving, retained, released, mixture } = q;
      const unit = t('포도당', 'Glucose');
      Object.assign(panel.dataset, {
        origin,
        arrival: q.arrival,
        stage,
        age: q.age ?? '',
        volume: mixture.ml,
        mgDl: mixture.mgDl ?? '',
        left: retained.mg,
        voided: released.mg,
        lens,
      });
      text('stage', t(...names[stage]));
      text(
        'source',
        stamp(r, origin) +
          t('까지 1분', ' · 1 min') +
          ' · ' +
          (source
            ? source.ml.toFixed(2) +
              ' mL · ' +
              unit +
              ' ' +
              source.mg.toFixed(3) +
              ' mg' +
              (source.mgDl == null ? '' : ' · ' + source.mgDl.toFixed(2) + ' mg/dL')
            : '—'),
      );
      step('origin', t('생성', 'Formed'), r, origin);
      step('arrival', t('도착', 'Arrival'), r, q.arrival);
      step('sample', t('배뇨', 'Void'), r, sample);
      const boxes = el('packets').children;
      for (const [i, p] of packets.entries()) {
        const cell = boxes[i];
        const blocked = p.origin <= r.plan.start;
        const caption =
          (blocked ? t('시작 전', 'Before start') : stamp(r, p.origin)) +
          ' · ' +
          p.ml.toFixed(2) +
          ' mL · ' +
          (p.mgDl == null ? '—' : p.mgDl.toFixed(2)) +
          ' mg/dL';
        cell.disabled = blocked;
        cell.title = caption;
        cell.setAttribute('aria-label', caption);
        cell.style.setProperty('--ink', p.mgDl == null ? '#526371' : colour(tone(p.mgDl)));
        cell.setAttribute('aria-pressed', String(q.age === i));
        cell.dataset.origin = p.origin;
      }
      const val = (p) => (p?.mgDl == null ? '—' : p.mgDl.toFixed(2));
      const fluid =
        packets[0] ?? (at > 0 ? U.portion(ledger(r).renal.formed[at], ledger(r).renal.excreted[at]) : null);
      const held = mixture.ml < 40 || mixture.ml > 550;
      text('shape', held && !flat ? t('형상 40–550 mL', 'Shape 40–550 mL') : '');
      text(
        'level',
        stamp(r, at) +
          ' · ' +
          t('생성 ', 'Formed ') +
          val(fluid) +
          ' → ' +
          t('방광 ', 'Bladder ') +
          val(mixture) +
          ' mg/dL',
      );
      const total = source?.mg || 0;
      const metrics = [
        [t('요관', 'Ureters'), moving],
        [t('방광', 'Bladder'), retained],
        [t('누적 배출', 'Voided'), released],
      ];
      el('tag-amount').innerHTML = metrics
        .map(
          ([label, p]) => `<div style="--part:${total ? (100 * p.mg) / total : 0}%">
       <span>${label}</span><b>${source ? p.mg.toFixed(3) : '—'} <small>mg</small></b><small>${source ? p.ml.toFixed(3) : '—'} mL</small></div>`,
        )
        .join('');
      const result = el('tag-share');
      result.hidden = share == null;
      if (share != null)
        result.textContent =
          t('이번 배출 포도당의 ', 'Share of glucose in this void · ') + share.toFixed(2) + '%';
      b('prev').disabled = at <= r.plan.start;
      b('next').disabled = at >= r.plan.end;
      b('mark').disabled = at <= r.plan.start;
      status('mark', at === origin);
      status('peak', origin === peak);
    }
    function command(k, at, seek, save, runs) {
      if (k === 'prev' || k === 'next')
        return seek(Math.max(shown.plan.start, Math.min(shown.plan.end, at + (k === 'prev' ? -1 : 1))));
      if (k === 'save') return save(csv(runs, origin), 'home-urine-trace.csv');
      if (k === 'lens') {
        lens = !lens;
        status(k, lens);
      } else if (k === 'peak') {
        origin = peak;
        return seek(set(shown));
      } else if (k === 'mark') {
        if (at <= shown.plan.start) return;
        origin = at;
      } else if (k.startsWith('cell-')) {
        const packet = state.packets[Number(k.slice(5))];
        if (!packet || packet.origin <= shown.plan.start) return;
        origin = packet.origin;
      } else {
        const time = { origin, arrival: state.q.arrival, sample: state.sample }[k];
        if (time != null && time <= shown.plan.end) return seek(time);
        return;
      }
      seek(at);
    }
    function resetLens() {
      lens = false;
      status('lens', false);
    }
    function apply(section) {
      if (!open || !state || section.mode !== 4) return;
      section.trace = state.signal;
      if (!lens) return;
      section.solo = true;
      section.selected = S.Body.anatomy().ranges.get('FJ3149').id;
      section.zoom *= 2.54;
    }
    toggle(open);
    return {
      set,
      draw,
      toggle,
      command,
      apply,
      resetLens,
      get open() {
        return open;
      },
      get state() {
        return state;
      },
    };
  }
  S.HomeTrace = Object.freeze({ reading, automatic, tone, csv, journey, markup, create });
})(globalThis);
