/* Local preview only. Both elapsed seconds and expansion are recalculated
 * at the same respiratory phase whenever a day cursor moves. */
(function (S) {
  'use strict';
  function create({ c, el, on, pause, seek, toggle, refresh, ui, notice, scene }) {
    const state = c.daily;
    const net = S.AirwayTag.central(scene.template(true));
    const initial = state.initial;
    let saved = state.options.fixed || 100;
    const amount = el('td-amount');
    amount.value = saved;
    function validate(valid) {
      el('td-invalid').hidden = valid;
      amount.setAttribute('aria-invalid', String(!valid));
    }
    on(amount, 'input', () => {
      const n = amount.valueAsNumber;
      const valid = Number.isInteger(n) && n >= 1 && n <= 5000;
      validate(valid);
      if (valid && state.options.fixed) {
        saved = n;
        sensitivity({ fixed: n }, true);
      }
    });
    const phase = () => (c.run ? c.time / c.run.seconds : state.phase);
    function measure(moving = false) {
      pause();
      const q = Math.min(1, Math.max(0, phase()));
      c.run = S.TidalCycle.create(state.run, state.minute, state.reference, state.options, net);
      c.time = q * c.run.seconds;
      notice();
      ui.displays();
      refresh(moving);
    }
    function setPlot(key) {
      state.key = key;
      ui.chart();
      refresh();
    }
    function move(n, moving = false) {
      if (!Number.isFinite(n)) return;
      state.minute = Math.round(Math.min(state.run.n, Math.max(0, n)));
      measure(moving);
    }
    function sensitivity(o, moving = false) {
      state.options = S.AirwayTag.options({ ...state.options, ...o });
      measure(moving);
    }
    function action(k) {
      if (k === 'return') move(initial);
      else if (k === 'peak') move(state.max);
      else if (k === 'pin') {
        state.reference = state.minute;
        measure();
      } else if (k === 'switch') {
        [state.minute, state.reference] = [state.reference, state.minute];
        measure();
      } else if (k === 'apply') {
        pause();
        state.apply(state.minute, phase());
      } else if (k === 'jump' || k === 'turn') seek(c.run.inspiratory * c.run.seconds);
      else if (k === 'end') seek(c.run.seconds);
      else if (k === 'replay') {
        seek(0);
        toggle();
      } else if (k === 'defaults') sensitivity({ capacity: 100, pool: 2000 });
      else if (k === 'share' || k === 'fixed') {
        amount.value = saved;
        validate(true);
        sensitivity({ fixed: k === 'fixed' ? saved : 0 });
      } else if (k === 'head' || k === 'tail') sensitivity({ tail: k === 'tail' });
      else if (k === 'all') sensitivity({ start: 0, end: 100 });
      else if (k === 'last') sensitivity({ start: 80, end: 100 });
      else if (k === 'first') sensitivity({ start: 0, end: 20 });
      else if (k === 'trace') setPlot('out');
    }
    const day = el('td-day');
    let dragging = null;
    function pick(e) {
      const bounds = day.getBoundingClientRect();
      if (bounds.width > 12) move(((e.clientX - bounds.left - 6) / (bounds.width - 12)) * state.run.n, true);
    }
    on(day, 'pointerdown', (e) => {
      if (e.button !== 0 || dragging !== null) return;
      dragging = e.pointerId;
      day.setPointerCapture(dragging);
      pick(e);
    });
    on(day, 'pointermove', (e) => {
      if (dragging === e.pointerId) pick(e);
    });
    for (const key of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(day, key, (e) => {
        if (dragging !== e.pointerId) return;
        dragging = null;
        refresh();
      });
    on(el('td-minute'), 'input', (e) => move(e.target.valueAsNumber, true));
    for (const k of ['start', 'end', 'capacity', 'pool']) {
      on(el('td-' + k), 'input', (e) => sensitivity({ [k]: e.target.valueAsNumber }, true));
    }
    return { measure, action, setPlot, secondsAt: (x, w) => S.TidalPlot.axis(w).at(x) * c.run.seconds };
  }
  S.TidalControls = Object.freeze({ create });
})(globalThis.HWMStudio);
