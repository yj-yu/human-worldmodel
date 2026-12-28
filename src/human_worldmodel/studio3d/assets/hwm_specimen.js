/* Origin of one simulated urine sample by formation minute. The model
 * tracks total filtered glucose. It cannot assign molecules to a meal.
 * Tests and derivation are in tools/evidence/SPECIMEN.md. */
(function (S) {
  'use strict';
  const near = (v) => (v < 0 && v > -1e-8 ? 0 : v);
  const check = (v) => {
    if (!Number.isFinite(v) || v < -1e-8) throw RangeError('Specimen balance');
    return near(v);
  };
  const portion = (ml, mg) => {
    ml = check(ml);
    mg = check(mg);
    return { ml, mg, mgDl: ml === 0 ? null : (100 * mg) / ml, pct: ml === 0 ? null : mg / (10 * ml) };
  };
  function transport(kind, delay) {
    if (!['shift', 'mixed'].includes(kind) || !Number.isInteger(delay) || delay < 0 || delay > 15)
      throw RangeError('Transport');
    if (kind === 'shift' || !delay) return { kind, delay, shift: true };
    // Exact one-minute update of two equal well-mixed pools. Input is the
    // average rate over the closing minute. State and output are amounts.
    const tau = delay / 2,
      x = 1 / tau,
      a = Math.exp(-x),
      h = x * a;
    const c = 1 - a - h,
      d = 1 - a,
      b = tau * d,
      e = tau * c;
    return { kind, delay, shift: false, tau, x, a, h, c, d, b, e, f: 1 - b - e };
  }
  function tick(t, last) {
    if (!Number.isInteger(t) || t < 0 || t > last) throw RangeError('Specimen time');
  }
  // Read the actual run's fixed-delay line in travel order. Each row
  // covers one complete minute, both kidneys combined. An origin <= 0
  // belongs to the opening fasting inventory.
  function inFlight({ renal, n }, t) {
    tick(t, n);
    const {
      settings: { background, delay },
      baseline,
      formed,
      excreted,
    } = renal;
    return Array.from({ length: delay }, (_, age) => {
      const origin = t - age;
      const amount = origin > 0 ? portion(formed[origin], excreted[origin]) : portion(background, baseline);
      return { origin, arrival: origin + delay, ...amount };
    });
  }
  // Follow the fluid formed in (origin-1,origin]. A mark has no effect
  // on the solver. At the arrival boundary the mark joins the mixture
  // before any withdrawal. Each removal takes the same fraction of all
  // earlier arrivals. A live drain is part of that very event.
  function tagged({ renal: r, n }, origin, t, drain = null) {
    tick(t, n);
    tick(origin, n);
    if (!origin || (drain && drain.at !== t)) throw RangeError('Trace minute');
    const arrival = origin + r.settings.delay;
    const source = t < origin ? null : portion(r.formed[origin], r.excreted[origin]);
    const travelling = !!source && t < arrival;
    const arrived = t >= arrival;
    let held = +arrived,
      taken = 0;
    for (const s of r.samples) {
      if (s.at < arrival || s.at > t) continue;
      const live = drain && s.at === t;
      const fraction = live && s.ml > 0 ? Math.min(1, Math.max(0, drain.out / s.ml)) : 1;
      const removed = held * (s.percent / 100) * fraction;
      held -= removed;
      if (s.at === t) taken = removed;
    }
    const part = (f) => portion(f * (source?.ml || 0), f * (source?.mg || 0));
    const mixture = drain ? portion(drain.left, drain.mass) : portion(r.volume[t], r.mass[t]);
    return {
      t,
      origin,
      arrival,
      source,
      age: travelling ? t - origin : null,
      moving: part(+travelling),
      retained: part(held),
      released: part(+arrived - held),
      collected: part(taken),
      mixture,
      pre: portion(r.beforeVolume[t], r.beforeMass[t]),
    };
  }
  function forward(input, rest, initial, k, voids) {
    const length = voids.length;
    const series = () => new Float64Array(length);
    const before = series(),
      out = series(),
      flight = series(),
      stock = series(),
      inflow = series();
    let u = (rest * k.delay) / 2,
      v = u,
      active = initial,
      loss = 0,
      inventory = initial + u + v,
      drift = 0;
    for (let t = 0; t < length; t++) {
      if (t) {
        const rate = input[t];
        inventory += rate;
        if (k.shift) {
          inflow[t] = t > k.delay ? input[t - k.delay] : rest;
          flight[t] = check(flight[t - 1] + (rate - inflow[t]));
        } else {
          inflow[t] = k.c * u + k.d * v + k.f * rate;
          v = k.h * u + k.a * v + k.e * rate;
          u = k.a * u + k.b * rate;
          flight[t] = u + v;
        }
        active += inflow[t];
      } else flight[t] = u + v;
      before[t] = active;
      out[t] = voids[t] * active;
      loss += out[t];
      active -= out[t];
      stock[t] = active;
      drift = Math.max(drift, Math.abs(loss + active + flight[t] - inventory));
    }
    if (!(drift < 1e-6)) throw RangeError('Conservation');
    return { before, out, flight, stock, inflow, drift };
  }
  // Reverse the linear transport updates once, to get one coefficient per
  // input minute in O(n) time. W[t] includes the selected void fraction
  // and all intervening residual fractions, including a void at arrival.
  function weights(k, voids, take) {
    const end = voids.length - 1;
    let q = take;
    const W = new Float64Array(end + 1);
    for (let j = end; j >= 0; j--) {
      if (j < end) q *= 1 - voids[j];
      W[j] = q;
    }
    let prior = 0;
    const contribution = new Float64Array(end + 1);
    if (k.shift) {
      for (let j = 1; j + k.delay <= end; j++) contribution[j] = W[j + k.delay];
      for (let j = 1; j <= Math.min(end, k.delay); j++) prior += W[j];
    } else {
      let x = 0,
        y = 0;
      for (let j = end; j > 0; j--) {
        contribution[j] = k.b * x + k.e * y + k.f * W[j];
        x = k.a * x + k.h * y + k.c * W[j];
        y = k.a * y + k.d * W[j];
      }
      prior = k.tau * (x + y);
    }
    return { opening: W[0], prior, W, contribution };
  }
  function build(ledger, end, kind = 'shift', delay = ledger.renal.settings.delay) {
    tick(end, ledger.n);
    const k = transport(kind, delay);
    const renal = ledger.renal;
    const { background, initial } = renal.settings;
    const events = new Float64Array(end + 1);
    for (const s of renal.samples) if (s.at <= end) events[s.at] = s.percent / 100;
    // Without a scheduled void, examine the contents before any removal.
    // No event is created, and no mass is actually removed from the world.
    const scheduled = events[end] > 0;
    const take = events[end] || 1;
    const water = forward(renal.formed, background, initial, k, events);
    const sugar = forward(renal.excreted, renal.baseline, renal.initialMass, k, events);
    const sample = portion(take * water.before[end], take * sugar.before[end]);
    const post = portion(water.stock[end], sugar.stock[end]);
    const { opening, prior, W, contribution } = weights(k, events, take);
    const bladder = portion(opening * initial, opening * renal.initialMass);
    const transit = portion(prior * background, prior * renal.baseline);
    const volume = new Float64Array(end + 1),
      mass = new Float64Array(end + 1);
    for (let j = 1; j <= end; j++) {
      volume[j] = volume[j - 1] + contribution[j] * renal.formed[j];
      mass[j] = mass[j - 1] + contribution[j] * renal.excreted[j];
    }
    const drift = [
      Math.abs(bladder.ml + transit.ml + volume[end] - sample.ml),
      Math.abs(bladder.mg + transit.mg + mass[end] - sample.mg),
    ];
    if (!drift.every((v) => v < 1e-7)) throw RangeError('Attribution');
    const original = portion(take * renal.beforeVolume[end], take * renal.beforeMass[end]);
    return {
      ledger,
      end,
      k,
      scheduled,
      take,
      water,
      sugar,
      events,
      original,
      post,
      sample,
      bladder,
      transit,
      W,
      contribution,
      volume,
      mass,
      drift,
    };
  }
  function location(run, t) {
    const { ledger, end, water, sugar, W, sample, bladder, transit, volume, mass, events } = run;
    tick(t, end);
    const final = t === end;
    const key = final ? 'before' : 'stock';
    const stock = portion(water[key][t], sugar[key][t]);
    const moving = portion(water.flight[t], sugar.flight[t]);
    const keep = final ? run.take : W[t + 1];
    const inBladder = final ? sample : portion(keep * stock.ml, keep * stock.mg);
    const formed = portion(volume[t], mass[t]);
    const later = portion(volume[end] - volume[t], mass[end] - mass[t]);
    const enRoute = final
      ? portion(0, 0)
      : portion(
          bladder.ml + transit.ml + formed.ml - inBladder.ml,
          bladder.mg + transit.mg + formed.mg - inBladder.mg,
        );
    const source = portion(ledger.renal.formed[t], ledger.renal.excreted[t]);
    const delta = portion(run.contribution[t] * source.ml, run.contribution[t] * source.mg);
    const arrived = portion(water.inflow[t], sugar.inflow[t]);
    return {
      t,
      final,
      stock,
      moving,
      percent: events[t] * 100,
      formed,
      later,
      inBladder,
      enRoute,
      source,
      delta,
      arrived,
    };
  }
  // Each source is counted once. Use the two opening rows separately
  // from the closing minute bins. All values refer to this one specimen.
  function csv(trace) {
    const { ledger, end, k, scheduled, sample, bladder, transit, contribution } = trace;
    const r = ledger.renal;
    const rows = [
      [
        'target_min',
        'selection',
        'model',
        'mean_min',
        'target_ml',
        'target_glucose_mg',
        'target_glucose_mg_dl',
        'target_glucose_pct_wv',
        'source',
        'formation_end_min',
        'input_ml',
        'input_glucose_mg',
        'fraction_in_target',
        'share_ml',
        'share_glucose_mg',
        'target_ml_in_bladder',
        'target_glucose_mg_in_bladder',
        'target_ml_in_transit',
        'target_glucose_mg_in_transit',
        'target_ml_not_formed',
        'target_glucose_mg_not_formed',
        'void_pct',
        'glucose_mg_dl',
        'filtered_glucose_mg',
        'reabsorbed_glucose_mg',
      ],
    ];
    function push(category, t, ml, mg, fraction, entry, when) {
      const v = location(trace, when);
      rows.push([
        end,
        scheduled ? 'simulated_void' : 'bladder_contents',
        k.kind,
        k.delay,
        sample.ml,
        sample.mg,
        sample.mgDl,
        sample.pct,
        category,
        t,
        ml,
        mg,
        fraction,
        entry.ml,
        entry.mg,
        v.inBladder.ml,
        v.inBladder.mg,
        v.enRoute.ml,
        v.enRoute.mg,
        v.later.ml,
        v.later.mg,
        v.percent,
        ledger.data.glucose[when],
        t === null ? null : r.filtered[t],
        t === null ? null : r.reabsorbed[t],
      ]);
    }
    push('opening_bladder', null, r.settings.initial, r.initialMass, trace.W[0], bladder, 0);
    const volume = r.settings.background * k.delay;
    push('opening_transit', null, volume, r.baseline * k.delay, volume ? transit.ml / volume : null, transit, 0);
    for (let t = 1; t <= end; t++)
      push('minute', t, r.formed[t], r.excreted[t], contribution[t], location(trace, t).delta, t);
    return (
      rows
        .map((row) => row.map((v) => (typeof v === 'number' ? Number(v.toPrecision(13)) : v)).join(','))
        .join('\r\n') + '\r\n'
    );
  }
  // Material upstream at minute zero can arrive after the clock starts.
  // Compute what is still travelling from two cumulative values, without
  // replaying the whole scenario each time the user crosses a void.
  function balance(run,at) {
    const sample=run.samples.find(s=>s.at===at);
    if(!sample)throw RangeError('Expected a void at the selected minute');
    const {initial,delay,background,concentration}=S.Dynamics.kidney(run.person.renal);
    const rest=S.Dynamics.filtrationAt(run.person.glucose,run.person.renal).excreted;
    const initialDensity=concentration==null?rest/background:concentration/100;
    const start=Math.max(0,at-delay);
    const {diuresis,glucoseLoss}=run.data;
    const before=run.samples.filter(s=>s.at<at);
    const opening=portion(initial,initialDensity*initial);
    const inflight=portion(delay*background,delay*rest);
    const formed=portion(at*background+diuresis[at],glucoseLoss[at]);
    const transit=portion(delay*background+(diuresis[at]-diuresis[start]),
      Math.max(0,delay-at)*rest+(glucoseLoss[at]-glucoseLoss[start]));
    const earlier=portion(before.reduce((n,s)=>n+s.ml,0),before.reduce((n,s)=>n+s.mg,0));
    const residual=portion(sample.remaining,sample.residual);
    const released=portion(sample.ml,sample.mg);
    const total=k=>opening[k]+inflight[k]+formed[k]-transit[k]-earlier[k]-residual[k];
    return {at,opening,inflight,formed,transit,earlier,residual,released,
      error:{mg:total('mg')-released.mg,ml:total('ml')-released.ml}};
  }
  S.Specimen = Object.freeze({ balance, build, location, inFlight, tagged, transport, portion, csv });
})(globalThis.HWMStudio);
