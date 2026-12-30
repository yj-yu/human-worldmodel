/* Controller for a fixed retrospective target and a freely moving
 * prospective clock. Never re-integrate the day when scrubbing. */
(function (S) {
  'use strict';
  const { clip } = S.JetDraw;
  const fmt = (v, n = 2) => (v == null ? '—' : v.toFixed(n));
  const pct = (v, n = 1) => (v == null ? '—' : fmt(100 * v, n) + '%');
  const mass = (v) => (v > 999 ? fmt(v / 1000, 3) + ' g' : fmt(v, 4) + ' mg');
  function create(ui, l, opts) {
    const { t } = l,
      { el, on, set, pressed } = ui;
    const page = el('meal-page');
    page.innerHTML = S.JetMealView.markup(l);
    const { run, clockState, refresh, replay, jump, play, time, audit, warning, save, status } = opts;
    const E = (k) => el('m-' + k),
      write = (k, s) => set('m-' + k, s);
    const items = run.events.filter((e) => e.kind === 'meal');
    const coupled = run.person.renal && audit.renal.coupled;
    const enabled = !!(coupled && items.length);
    const layer = S.JetMealScene.create(ui, l, opts);
    const map = enabled ? S.JetMap.create(ui, l, { ...opts, parcel, follow }) : null;
    const journey = enabled ? S.JetJourneyView.create(ui, l, opts, layer) : null;
    el('j-open').hidden = !enabled;
    E('map').hidden = !enabled;
    if (enabled && opts.tab === 'map') layer.command('m-map');
    const plot = S.JetMealPlot.create(ui, l, { time, select, replay: follow });
    const channel = (side) => (side === 'left' ? t('좌', 'Left') : t('우', 'Right'));
    const kind = (q) =>
      q.cup ? t('검체', 'Specimen') : q.after ? t('배뇨 직후', 'Residual') : t('방광', 'Bladder');
    const stamp = (z) => time(z).replace(/:00\.0$|\.0$/, '');
    const option = (k, value, text) => E(k).appendChild(new Option(text, String(value)));
    let index = 0,
      from = 0,
      to = 1,
      exchange = 0,
      split = 0,
      disposed = false;
    let branch,
      trace,
      pin,
      history,
      bounds,
      chosen = -1,
      selected = false;
    const current = () => history?.rows[chosen];
    function cuts() {
      const meal = items[index];
      const piece = meal.items?.length === 1 ? meal.items[0] : null;
      const pieces = piece ? piece.grams / S.Foods.record(piece.id).grams : 0;
      const timed = !!meal.duration && !meal.drinkRate;
      E('piece').hidden = !timed;
      if (!timed) return;
      const n = Number.isInteger(pieces) && pieces >= 2 && pieces <= 12 ? pieces : Math.min(6, meal.duration);
      if (split !== n) {
        split = n;
        E('cuts').style.setProperty('--split', Math.min(6, n));
        E('cuts').innerHTML =
          S.JetMarkup.btn('m-all', t('전체', 'All')) +
          Array.from({ length: n }, (_, j) =>
            S.JetMarkup.btn(
              'm-cut-' + j,
              String(j + 1),
              'aria-label="' + t('섭취 구간 ', 'Intake interval ') + (j + 1) + ' / ' + n + '"',
            ),
          ).join('');
      }
      pressed('m-all', from === 0 && to === 1);
      for (let j = 0; j < split; j++) pressed('m-cut-' + j, from === j / n && to === (j + 1) / n);
      E('from').max = Math.ceil(to * 100 - 1e-8) - 1;
      E('to').min = Math.floor(from * 100 + 1e-8) + 1;
      E('from').value = Math.floor(from * 100 + 1e-8);
      E('to').value = Math.ceil(to * 100 - 1e-8);
      write('from-v', pct(from));
      write('to-v', pct(to));
      write(
        'size',
        fmt(meal.duration * from, 2) +
          '–' +
          fmt(meal.duration * to, 2) +
          t('분 · ', ' min · ') +
          fmt(trace.v.source.part.available, 2) +
          ' g',
      );
    }
    function describe() {
      const q = pin,
        s = q.target;
      const { low, high } = bounds;
      const label = stamp(q.t) + ' · ' + kind(q);
      write('tick', label);
      write('ml', fmt(s.ml) + ' mL');
      write('mass', fmt(s.marked, 4) + ' / ' + fmt(s.mg, 4) + ' mg');
      write('sugar', s.mgDl == null ? '—' : fmt(s.mgDl, 4) + ' mg/dL · ' + fmt(s.mgDl / 1000, 6) + '% w/v');
      write('share', pct(s.share, 2));
      write('results', pct(s.share, 1) + ' ↓');
      write('intake', fmt(q.consumed / 1000, 2) + ' g');
      write('recovery', pct(q.recovered, 6));
      const ratio = (v) => (s.mg > 0 ? clip(v / s.mg, 0, 1) : 0);
      E('band').style.left = pct(ratio(low.mg), 4);
      E('band').style.width = pct(ratio(high.mg) - ratio(low.mg), 4);
      E('marker').hidden = s.share === null;
      E('marker').style.left = pct(s.share ?? 0, 4);
      write(
        'interval',
        t('질량 보존 범위 ', 'Mass balance range ') + fmt(low.mg, 4) + '–' + fmt(high.mg, 4) + ' mg',
      );
      write('warning', warning);
      E('warning').hidden = !warning;
      write('r-v', fmt(exchange, 1) + ' mg/kg/min');
      write(
        'sub',
        t('막대당 표식 최대 ', 'Largest mark per jet ') + fmt(history.strongest?.marked || 0, 5) + ' mg',
      );
      page.dataset.sample = String(q.t);
      page.dataset.kind = q.cup ? 'cup' : q.after ? 'after' : 'bladder';
      page.dataset.mark = String(s.marked);
      page.dataset.total = String(s.mg);
      page.dataset.share = String(s.share);
      page.dataset.recovered = String(q.recovered);
      page.dataset.high = String(high.mg);
      page.dataset.low = String(low.mg);
      page.dataset.boluses = String(history.rows.length);
    }
    function contribution() {
      const r = current(),
        p = r?.pulse;
      E('contribution').hidden = !r;
      E('best').disabled = !history.strongest;
      E('replay').disabled = !r || p.peak > trace.plan.end || p.peak <= 0;
      E('prev').disabled = chosen < 1;
      E('next').disabled = chosen < 0 || chosen >= history.rows.length - 1;
      page.dataset.chosen = String(chosen);
      if (!r) {
        write('sel', '—');
        return;
      }
      write('sel', channel(r.side) + ' · ' + fmt(r.marked, 5) + ' mg');
      E('sel').title = time(p.peak) + ' · #' + (p.index + 1);
      write('formed', (p.from < 0 ? t('시작 전', 'Before start') : time(p.from)) + ' – ' + time(p.to));
      write('jet', channel(r.side) + ' #' + (p.index + 1) + ' · ' + time(p.peak));
      write('kept', pct(r.weight, 2));
      write('weight', fmt(r.mg, 5) + ' mg');
      write('part', fmt(r.marked, 5) + ' mg');
    }
    function pinAt(at, after = false, retain = false) {
      const p = retain && selected ? current()?.pulse : null;
      pin = trace.at(at, after);
      history = trace.history(pin);
      bounds = trace.bounds(pin, history);
      const match = p ? history.rows.findIndex((r) => r.pulse === p) : -1;
      selected = match !== -1;
      chosen = selected
        ? match
        : history.strongest
          ? history.rows.indexOf(history.strongest)
          : history.rows.length - 1;
      const pick = E('pick');
      E('pick').replaceChildren();
      const label = (z) => stamp(z) + ' · ';
      for (const x of trace.plan.alternative.events) {
        option('pick', x.at, label(x.at) + t('검체', 'Specimen') + ' ' + x.percent + '%');
        option('pick', 'r' + x.at, label(x.at) + t('잔류', 'Residual'));
      }
      if (!pin.frame.bladder.event) option('pick', at, label(at) + kind(pin));
      pick.value = String(after ? 'r' + at : at);
      describe();
      contribution();
    }
    function build(o, reset = false) {
      trace = S.JetTrace.create(run, o.plan, { index, from, to, exchange, audit });
      cuts();
      if (!reset && pin) pinAt(pin.t, pin.after, true);
      else {
        const start = items[index].at * 60;
        const event =
          o.plan.alternative.events.find((x) => x.at === o.at && o.at > start) ||
          o.plan.alternative.events.find((x) => x.at > start);
        const at = event?.at ?? (o.at > start ? o.at : o.plan.end);
        pinAt(at, at === o.at && o.after);
      }
    }
    function parcel(i, explicit) {
      selected = explicit && i >= 0;
      chosen = i;
      contribution();
    }
    function select(i, fast = false) {
      if (!history?.rows[i]) return;
      selected = true;
      chosen = i;
      const { pulse, side } = current();
      contribution();
      replay(pulse, side, false, fast);
    }
    function follow() {
      if (E('replay').disabled) return;
      const { pulse, side } = current();
      layer.follow();
      replay(pulse, side, true);
      el('area').scrollTop = 0;
    }
    function snapshot(o) {
      const q = enabled ? trace.at(o.at, o.after) : null;
      return { ...o, q, trace, history, bounds, pin, chosen, selected };
    }
    function draw(o) {
      if (enabled && trace?.plan !== o.plan) build(o);
      if (branch?.active()) return branch.draw(o.moving);
      const frame = snapshot(o);
      if (frame.q) {
        const { q } = frame;
        const replaying = o.target && current()?.pulse === o.target && o.playing;
        pressed('m-replay', !!replaying);
        write('replay', replaying ? t('정지', 'Pause') : t('따라가기', 'Follow'));
        const same = pin.t === o.at && pin.after === o.after;
        E('back').disabled = E('pin').disabled = same;
        write('at', time(o.at));
        for (const k of [
          'consumed',
          'stomach',
          'intestine',
          'first',
          'blood',
          'other',
          'held',
          'waiting',
          'pipe',
          'stored',
          'removed',
          'balance',
        ])
          write('live-' + k, mass(Math.abs(q[k]) < 1e-7 ? 0 : q[k]));
        journey.draw(frame);
        map.draw(frame);
        frame.chosen = chosen;
        plot.render(frame, o.at);
      }
      layer.draw(frame);
      journey?.afterBody();
    }
    function change(reset = false) {
      play(false);
      build(clockState(), reset);
      refresh();
    }
    function picture(frame) {
      page.dataset.capture = 'true';
      const bars = document.createElement('canvas');
      try {
        plot.render(frame, frame.at, bars);
        const frames = layer.draw({ ...frame, capture: true });
        return S.JetMealFiles.image(frame, frames, bars, l, time, warning);
      } finally {
        delete page.dataset.capture;
        refresh();
      }
    }
    async function download(k) {
      play(false);
      const frame = snapshot(clockState());
      const key = E(k);
      key.disabled = true;
      try {
        const file = k === 'png' ? await picture(frame) : S.JetMealFiles.csv(k, frame);
        if (!disposed) save(...file);
      } catch (e) {
        if (!disposed) status(t('저장할 수 없습니다.', 'Export failed.'));
      } finally {
        key.disabled = false;
        refresh();
      }
    }
    function command(k) {
      if (branch?.command(k)) return true;
      if (enabled && (k === 'b-open' || k === 'f-compare')) {
        if (!trace || trace.plan !== clockState().plan) build(clockState());
        branch ??= S.JetBranchView.create(ui, l, opts, layer, journey);
        branch.open(snapshot(clockState()), k);
        return true;
      }
      if (journey?.command(k) || map?.command(k) || layer.command(k)) return true;
      if (!k.startsWith('m-')) return false;
      k = k.slice(2);
      const o = clockState();
      if (k === 'compose') opts.compose();
      else if (k === 'run' && E('draft').value.trim()) opts.compose(E('draft').value.trim());
      else if (!enabled) return true;
      else if (k === 'results') {
        const card = map.shown() ? el('o-pick') : E('card');
        page.querySelector('.jm-info').scrollTop = 0;
        el('area').scrollTop += card.getBoundingClientRect().top - el('area').getBoundingClientRect().top - 6;
        (map.shown() ? el('o-up') : E('up')).focus({ preventScroll: true });
      } else if (k === 'up') {
        el('area').scrollTop = 0;
        E('results').focus({ preventScroll: true });
      } else if (k === 'best') select(history.rows.indexOf(history.strongest));
      else if (k === 'prev' || k === 'next') select(chosen + (k === 'next' ? 1 : -1));
      else if (k === 'replay') {
        if (o.playing && current()?.pulse === o.target) {
          play(false);
          refresh();
        } else follow();
      } else if (k === 'back') jump(pin.t, false, pin.after);
      else if (k === 'start') {
        jump(60 * items[index].at);
        layer.command('m-main');
        el('area').scrollTop = 0;
      } else if (k === 'pin') {
        play(false);
        pinAt(o.at, o.after);
        refresh();
      } else if (k === 'all' || k.startsWith('cut-')) {
        const j = Number(k.slice(4));
        from = k === 'all' ? 0 : j / split;
        to = k === 'all' ? 1 : (j + 1) / split;
        change();
      } else if (['pulses', 'bounds', 'png'].includes(k)) download(k);
      return true;
    }
    E('empty').hidden = enabled;
    E('cook').hidden = enabled || !coupled || !opts.draft;
    for (const k of ['card', 'mark', 'stats', 'contribution', 'download', 'bars-box', 'results'])
      E(k).hidden = !enabled;
    if (enabled) {
      // An intake starting at collection cannot contribute to that specimen.
      const { at, plan } = clockState();
      const collecting = plan.alternative.events.some((x) => x.at === at);
      let latest = -1;
      items.forEach((e, i) => {
        option('meal', i, opts.clock(e.at) + ' · ' + l.eventLine(e));
        if ((collecting ? e.at * 60 < at : e.at * 60 <= at) && e.at >= latest) {
          index = i;
          latest = e.at;
        }
      });
      E('meal').value = String(index);
      on(E('meal'), 'change', () => {
        index = +E('meal').value;
        from = 0;
        to = 1;
        change(true);
      });
      on(E('pick'), 'change', (e) => {
        const v = e.target.value,
          after = v.startsWith('r');
        play(false);
        pinAt(+(after ? v.slice(1) : v), after);
        if (page.dataset.path && !S.JetJourney.eligible(pin)) jump(pin.t, false, pin.after);
        refresh();
      });
      for (const k of ['r', 'from', 'to']) {
        on(E(k), 'input', (e) => {
          const value = +e.target.value;
          if (k === 'r') exchange = value;
          else if (k === 'from') from = value / 100;
          else to = value / 100;
          change();
        });
      }
    } else {
      write(
        'hint',
        coupled
          ? t(
              '오늘 일정에 식사를 추가하면 섭취량과 배출된 양을 함께 볼 수 있습니다.',
              'Add a meal to link intake to glucose in urine.',
            )
          : t('연동된 콩팥 모형이 필요합니다.', 'A coupled renal model is required.'),
      );
      E('draft').value = t(
        '초코파이 한 상자 먹고 한 시간 뒤에 소변',
        'Eat a box of Choco Pies and pee one hour later',
      );
      on(E('draft'), 'input', (e) => (E('run').disabled = !e.target.value.trim()));
      on(E('draft'), 'keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          command('m-run');
        }
      });
    }
    if (enabled && opts.tab === 'compare') command('b-open');
    if (enabled && ['journey', 'dwell', 'body', 'tour'].includes(opts.tab)) {
      build(clockState());
      journey.init(snapshot(clockState()));
    }
    return {
      draw,
      before: (ms) => (branch?.active() ? branch.advance(ms) : journey?.before(ms)),
      stopAt: () => journey?.stop(),
      command,
      info: () => map?.info() ?? layer.info(),
      dispose() {
        disposed = true;
        branch?.dispose();
        journey?.dispose();
        map?.dispose();
        layer.dispose();
      },
    };
  }
  S.JetMeal = Object.freeze({ create });
})(globalThis.HWMStudio);
