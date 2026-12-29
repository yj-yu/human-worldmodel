// Deterministic examples for the origin analysis. All quantities concern a
// fictional day. The optional stream contains enough information to solve
// the allocation problems again without using the browser algorithm.
'use strict';
for (const k of 'food_data foods dynamics specimen oral_label jet_clock jet_allocation jet_trace jet_sources jet_journey jet_dwell'.split(
  ' ',
))
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const { Dynamics: D, Foods: F, Jets: J, JetTrace: T } = globalThis.HWMStudio;
const e = D.makeEvent;
const person = {
  mass: 71.92,
  height: 175,
  hr: 57.31,
  glucose: 88.9,
  fitness: 44,
  flow: 3.7,
  renal: D.kidney(),
};
const resolution = process.argv.includes('--resolution');
const continuous = process.argv.includes('--continuous');
if (continuous) require('../../src/human_worldmodel/studio3d/assets/hwm_jet_elapsed.js');
const dwell = continuous || process.argv.includes('--dwell');
const detailed = process.argv.includes('--constraints') || resolution || dwell;
const clocks = [{}, { mode: 'fill', left: 37, right: 63, width: 3.8, phaseL: 20, phaseR: 80, share: 42 }];
function emit(settings, trace, at) {
  const q = trace.at(at),
    hist = trace.history(q),
    bounds = trace.bounds(q, hist);
  const { source: s, extra } = trace.v;
  const z = hist.strongest;
  const top = z ? { time: z.pulse.peak, side: z.side, mg: z.marked } : null;
  const row = {
    ...settings,
    ...q.target,
    consumedMg: q.consumed,
    recovered: q.recovered,
    initialMg: hist.opening,
    low: bounds.low.mg,
    high: bounds.high.mg,
    top,
  };
  if (resolution || process.argv.includes('--appearance')) {
    const c = globalThis.HWMStudio.JetSources.clock(trace, q, hist);
    row.cohorts = {
      input: Array.from(c.input),
      specimen: Array.from(c.minutes),
      jets: Array.from(c.jets),
      direct: hist.rows.map((r) => r.marked),
    };
    if (
      resolution &&
      settings.grams === 75 &&
      settings.minute === 140 &&
      settings.exchange === 0 &&
      [0, 60].includes(settings.gap)
    ) {
      const { grid } = globalThis.HWMStudio.JetSources.sheet(trace, q, hist, 30);
      const { first, step, count, w } = grid;
      row.map = { first, step, count, w: Array.from(w) };
    }
  }
  if (dwell) {
    const { JetDwell: A, JetSources, JetJourney } = globalThis.HWMStudio;
    const model = JetSources.clock(trace, q, hist);
    const tab = JetJourney.create(trace, q, hist);
    if (tab) {
      const n = tab.n,
        triangle = new Float64Array((n * (n + 1)) / 2);
      const mix = A.mix(model, (i, j, v) => {
        triangle[(j * (j + 1)) / 2 + i] = v;
      });
      const stats = A.analyze(mix);
      const tails = [5, 15, 30].map((d) => stats.tail(d));
      const witnesses = [false, true].map((max) => {
        const edges = [];
        A.couple(mix.entry, mix.renal, 15, max, (i, j, v) => edges.push([i, j, v]));
        return edges;
      });
      if (continuous) {
        const curve = globalThis.HWMStudio.JetElapsed.create(model);
        const median = curve.median(stats.median);
        const cuts = [5, 15, 30];
        // Responses to raw fluxes. The checker receives no within-step
        // solution, integrated dilution or reconstructed retention weights.
        row.continuous = {
          mg: curve.mg,
          median,
          before: curve.tail(Math.max(0, median - 0.01)),
          after: curve.tail(median + 0.01),
          shares: Array.from({ length: n + 1 }, (_, i) => curve.tail(i * 60)),
          renal: cuts.map((d) => Array.from(curve.profile(d * 60).renal)),
        };
      }
      // Entry minutes within each renal-loss minute. Include zeros to avoid filtering
      // early or late bins differently in the independent integration.
      row.dwell = {
        ...stats,
        tails,
        witnesses,
        entry: Array.from(tab.mass.entry),
        renal: Array.from(tab.mass.renal),
        cells: Array.from(triangle),
      };
    }
  }
  if (detailed) {
    const p = trace.plan;
    row.proof = {
      at,
      opening: p.alternative.initial.mg,
      start: s.pool[0],
      minutes: Array.from({ length: at / 60 }, (_, j) => {
        const i = j + 1;
        return [s.pool[i], s.input[i] + extra, s.label[i], s.output[i] + extra, s.renal.excreted[i]];
      }),
      voids: p.alternative.events.filter((x) => x.at <= at).map((x) => [x.at, x.percent / 100]),
      // Return just the formation intervals and admission times. Deliberately
      // withhold reconstructed weights and intermediate allocation states.
      legs: ['left', 'right'].map((k) => ({
        share: p[k].share,
        times: p[k].pulses.filter((x) => x.from < at).map((x) => [x.from, x.to, x.at, x.finish, x.mg]),
      })),
    };
  }
  console.log(JSON.stringify(row));
}
for (const grams of [30, 75, 120, 300]) {
  const meal = e(
    'meal',
    0,
    grams === 300 ? F.meal([F.entry('pie', 1, 'box')]) : { amount: grams, duration: 20, gi: 0.65 },
  );
  if (resolution) {
    // Match the exploratory turn grid. Reuse a no-void reference only
    // across gaps with identical meals, clocks, targets and exchanges.
    for (const minute of [50, 80, 140, 200, 260]) {
      for (const gap of [0, 90, 60, 45, 30, 15, 5, 1]) {
        if (gap >= minute) continue;
        const list = [meal];
        if (gap) list.push(e('void', minute - gap));
        list.push(e('void', minute));
        const day = D.plan(person, list, minute + 1);
        const audit = D.metabolism(day);
        const plan = J.create(audit.renal);
        for (const exchange of [0, 5]) {
          emit({ grams, minute, gap, exchange }, T.create(day, plan, { exchange, audit }), minute * 60);
        }
      }
    }
    continue;
  }
  for (const wait of [30, 60, 120]) {
    for (const prior of [false, true]) {
      const list = [meal];
      if (prior) list.push(e('water', 24, { amount: 500 }), e('void', 42, { amount: 60 }));
      const minute = meal.duration + wait;
      list.push(e('void', minute));
      const run = D.plan(person, list, 180);
      const audit = D.metabolism(run);
      for (const changes of clocks) {
        const plan = J.create(audit.renal, changes);
        for (const exchange of [0, 5]) {
          const spec = { grams, wait, prior, mode: plan.cfg.mode, exchange, part: 'all' };
          emit(spec, T.create(run, plan, { exchange, audit }), minute * 60);
          if (grams === 300 && !prior && wait === 60 && exchange === 0 && spec.mode === 'time') {
            for (const i of [0, 11])
              emit(
                { ...spec, part: i === 0 ? 'first' : 'last' },
                T.create(run, plan, { audit, from: i / 12, to: (i + 1) / 12 }),
                minute * 60,
              );
          }
        }
      }
    }
  }
}
