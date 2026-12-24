/* One or two edited quantities on the same frozen apartment day.
 * Always reparse and route the sentence. Only numeric minute series
 * survive a run, so exploring a grid doesn't keep 25 scene graphs alive. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    C = S.HomeComposer;
  const steps = {
    pieces: [1, 2, 3, 5],
    minutes: [1, 5, 10, 15, 30],
    watts: [5, 10, 20, 25],
    percent: [1, 5, 10, 20, 25],
    ml: [10, 25, 50, 100, 125, 250],
    grams: [1, 5, 10, 25, 50, 100],
    rpm: [1, 5, 10, 15],
    degrees: [1, 2, 3, 4],
  };
  function spacing({ kind, value }) {
    return {
      pieces: value >= 8 ? 2 : 1,
      minutes: value >= 40 ? 15 : value < 10 ? 1 : 5,
      watts: 25,
      percent: 25,
      ml: value >= 200 ? 125 : 50,
      grams: value >= 100 ? 25 : 5,
      rpm: 10,
      degrees: 2,
    }[kind];
  }
  function levels(slot, step = spacing(slot)) {
    const { kind, value } = slot;
    if (!steps[kind]?.includes(step)) throw new RangeError('foodUnit');
    const [lo, limit] = C.ranges[kind];
    // For recognized packaged snacks explore up to the pack size.
    const hi = Math.max(value, slot.box ?? limit);
    // Include the original even if it has finer precision than the slider.
    const below = Math.max(0, Math.floor((value - lo) / step + 1e-9));
    const above = Math.max(0, Math.floor((hi - value) / step + 1e-9));
    const start = Math.min(below, Math.max(2, 4 - above));
    const stop = Math.min(above, 4 - start);
    const values = [];
    for (let n = -start; n <= stop; n++) values.push(n === 0 ? value : +(value + n * step).toFixed(6));
    return values;
  }
  function layout(text, x = 0, y = 1, dx, dy) {
    const slots = C.slots(text);
    if (slots.length === 1 && y === 1) y = -1;
    if (!slots[x] || x === y || (y !== -1 && !slots[y])) throw new RangeError('foodUnit');
    const X = levels(slots[x], dx),
      Y = y < 0 ? [null] : levels(slots[y], dy);
    const cells = [];
    let origin;
    for (const v of Y)
      for (const u of X) {
        const edits = [
          [x, u],
          [y, v],
        ]
          .filter(([i, n]) => i >= 0 && slots[i].value !== n)
          .sort(([i], [j]) => j - i);
        const sentence = edits.reduce((s, [i, n]) => C.change(s, slots[i], n), text);
        const cell = { id: cells.length, text: sentence, u, v };
        if (!edits.length) origin = cell;
        cells.push(cell);
      }
    return { slots, x, y, X, Y, cells, origin };
  }
  // A chart at a particular clock offset never pads a shorter run. The
  // side-by-side player can add labelled rest later, if explicitly opened.
  function summarize(plan, largeMeal) {
    if (!plan?.track) throw new RangeError('taskEmpty');
    const { length, start, samples } = plan;
    const traces = {};
    const one = C.align(plan);
    for (const [key] of C.metrics) {
      const [row] = C.values(one, key);
      if (row.mix) row.mix = row.mix.map((q) => ({ voided: q.voided }));
      row.peakAt = row.peak === null ? null : row.series.indexOf(row.peak);
      traces[key] = row;
    }
    const last = samples.at(-1);
    return {
      traces,
      length,
      start: start.at,
      clock: start.start + start.at,
      distance: plan.track.metres,
      large: largeMeal?.(start, plan.result.jobs) ?? false,
      visits: samples.length,
      sample: last ? { at: last.at - start.at, ml: last.ml, mg: last.mg, mgDl: last.mgDl } : null,
    };
  }
  function read(cell, key, mode, minute = 0) {
    const run = cell.run;
    if (!run) return { value: null, at: null, reason: 'invalid' };
    const trace = run.traces[key];
    let at;
    if (mode === 'sample') {
      if (!run.sample?.ml) return { value: null, at: null, reason: 'noSample' };
      at = run.sample.at;
    } else if (mode === 'peak') at = trace.peakAt;
    else if (mode === 'end') at = run.length;
    else if (mode === 'clock') {
      if (!Number.isInteger(minute) || minute < 0) throw new RangeError('time');
      if (minute > run.length) return { value: null, at: null, reason: 'ended' };
      at = minute;
    } else throw new RangeError('mode');
    const value = trace.series[at] ?? null;
    return { at, value, reason: value === null ? 'empty' : null };
  }
  async function compute(
    grid,
    project,
    {
      original,
      largeMeal,
      cancelled = () => false,
      progress = () => {},
      pause = () => new Promise((ok) => setTimeout(ok, 0)),
    } = {},
  ) {
    let n = 0;
    const order = [grid.origin, ...grid.cells.filter((q) => q !== grid.origin)];
    for (const cell of order) {
      if (cancelled()) return false;
      cell.run = null;
      cell.error = null;
      try {
        const plan =
          cell === grid.origin && original?.text === cell.text ? original : await project(cell.text);
        if (cancelled()) return false;
        cell.run = summarize(plan, largeMeal);
      } catch (e) {
        if (cancelled()) return false;
        if (!(e instanceof RangeError)) throw e;
        cell.error = e.message;
      }
      progress(++n, grid.cells.length);
      if (n < order.length) await pause();
    }
    return true;
  }
  // All strings in the table are internal enum keys. Never include
  // a sentence, file name derived from the user, or a parser error.
  function csv(grid, key, mode, minute, pick) {
    const labels = {
      glucose: 'glucose_mg_dL',
      hr: 'hr_bpm',
      ventilation: 'ventilation_L_min',
      bladder: 'bladder_after_mL',
      urineMass: 'bladder_glucose_before_mg',
      urinePct: 'bladder_glucose_before_mg_dL',
    };
    const fields = [
      'original',
      'selected',
      'x_slot',
      'x_unit',
      'x',
      'y_slot',
      'y_unit',
      'y',
      'time_basis',
      'measure',
      'evaluated_min',
      'value',
      'missing',
      'duration_min',
      'start_local_min',
      'distance_m',
      'large_meal',
      'peak_glucose_mg_dL',
      'peak_hr_bpm',
      'peak_ventilation_L_min',
      'last_void_min',
      'void_mL',
      'void_glucose_mg',
      'void_glucose_mg_dL',
      'void_glucose_pct_w_v',
    ];
    const rows = [fields.join(',')];
    const { slots, x, y } = grid;
    const unit = (i) => C.ranges[slots[i].kind][4];
    for (const cell of grid.cells) {
      const { run: r } = cell;
      const { at, value, reason } = read(cell, key, mode, minute);
      const s = r?.sample;
      rows.push(
        [
          +(cell === grid.origin),
          +(cell === pick),
          x + 1,
          unit(x),
          cell.u,
          y < 0 ? null : y + 1,
          y < 0 ? null : unit(y),
          cell.v,
          mode,
          labels[key],
          mode === 'clock' ? minute : at,
          key === 'urinePct' && value !== null ? value * 1000 : value,
          reason,
          r?.length,
          r ? r.clock % 1440 : null,
          r?.distance,
          r ? +r.large : null,
          r?.traces.glucose.peak,
          r?.traces.hr.peak,
          r?.traces.ventilation.peak,
          s?.at,
          s?.ml,
          s?.mg,
          s?.mgDl,
          s?.mgDl == null ? null : s.mgDl / 1000,
        ].join(','),
      );
    }
    return rows.join('\r\n') + '\r\n';
  }
  S.HomeSweep = Object.freeze({ steps, spacing, levels, layout, compute, summarize, read, csv });
})(globalThis);
