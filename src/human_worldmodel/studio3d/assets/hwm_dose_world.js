/* Change the quantity of exactly one scheduled meal. Keep the same
 * subject, clock, eating time and other actions. Public aggregates are
 * used to annotate the experiment, never to manufacture observations. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    R = S.Rollout,
    L = S.WorldRollout,
    F = S.IssuedForecast,
    Foods = S.Foods;
  const publicData = S.DoseData;
  const leads = [60, 120],
    quick = [25, 50, 75, 100, 125, 150, 175, 200, 250, 300, 350];
  const keys = ['first', 'clock', 'new', 'hold_new', 'body'];
  const levels = ['carb', 'fat', 'protein'];
  const { dose_ceiling, dose_scale_g, source_fit_sha256 } = S.RolloutData.model;
  const caps = dose_scale_g.map((v) => v * dose_ceiling);
  const check = (v, k) => {
    if (!v) throw new RangeError(k);
  };
  check(source_fit_sha256 === publicData.fit_sha256, 'model');
  function request(input) {
    if (typeof input !== 'string' || input.length > S.ScenarioPrompt.MAX_LENGTH) return null;
    const p =
      /^(?:식사량\s*(?:분석|실험|비교)|(?:meal size|portion) (?:analysis|experiment|sweep)|compare (?:meal sizes|portions))(?:[\s,:.?!]+|$)/iu;
    const text = input.normalize('NFKC').trim();
    return p.test(text) ? { dose: true, text: text.replace(p, '').trim(), source: input } : null;
  }
  function band(g) {
    check(Number.isFinite(g) && g >= 0, 'amount');
    return g < 125 ? Math.floor(g / 25) : g <= 150 ? 5 : g < 300 ? 6 : 7;
  }
  function describe(bin) {
    const raw = levels.map((k) => +(bin[k] || 0).toFixed(7));
    const used = raw.map((v, i) => Math.min(v, caps[i]));
    const changed = raw.some((v, i) => v > caps[i]);
    const category = band(raw[0]);
    const group = raw[0] < 50 ? 'below_50' : raw[0] < 100 ? '50_to_100' : '100_or_more';
    const both = raw[0] >= 300 && raw[1] >= 84;
    return { raw, used, category, group, changed, both, training: publicData.training.bands[category] };
  }
  function resize(e, target) {
    check(e?.kind === 'meal' && Number.isFinite(target) && target >= 0.1 && target <= 360, 'amount');
    if (e.amount === target) return e;
    const share = target / e.amount;
    let next;
    if (e.items) {
      const items = e.items.map((v) => Foods.entry(v.id, v.grams * share, 'grams'));
      next = D.makeEvent('meal', e.at, Foods.meal(items, e.duration ?? 0, e.gi));
    } else {
      next = { ...e, amount: target };
      delete next.offer;
      for (const k of Foods.fields) if (k !== 'amount' && e[k] != null) next[k] = e[k] * share;
    }
    return D.check([next])[0];
  }
  function options(run) {
    return run.events
      .flatMap((e, index) => (e.kind === 'meal' && e.at + 60 <= 1440 ? [index] : []))
      .sort((a, b) => run.events[a].at - run.events[b].at);
  }
  function prepare(run, index) {
    check(options(run).includes(index), 'meal');
    const event = run.events[index],
      at = event.at;
    const max = at + 120 <= 1440 ? 120 : 60;
    const n = Math.max(run.n, Math.min(1440, Math.ceil((at + 120) / 60) * 60));
    const { person, start, events } = run;
    const all = new Map([[event.amount, event]]);
    // Keep the original recipe exactly. Food records use edible grams
    // (0.01 g precision), then labels are rounded to 0.1 g of nutrients.
    const portions = [];
    if (event.items?.length === 1) {
      const id = event.items[0].id;
      const product = Foods.record(id);
      for (const count of new Set([1, 2, ...(product.box ? [product.box] : [])])) {
        try {
          const item = Foods.entry(id, count);
          const e = D.check([D.makeEvent('meal', at, Foods.meal([item], event.duration ?? 0, event.gi))])[0];
          if (!all.has(e.amount)) all.set(e.amount, e);
          if (all.get(e.amount).items[0].grams === item.grams)
            portions.push({ count, amount: e.amount, unit: product.unit, box: count === product.box });
        } catch (error) {
          if (!(error instanceof RangeError)) throw error;
        }
      }
    }
    for (let g = 1; g <= D.events.meal.max; g++) {
      try {
        const next = resize(event, g);
        if (!all.has(next.amount)) all.set(next.amount, next);
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
      }
    }
    const choices = Array.from(all.keys()).sort((a, b) => a - b);
    const nearest = (g) =>
      choices.reduce((best, x) => (Math.abs(x - g) < Math.abs(best - g) ? x : best), choices[0]);
    const knots = new Set([choices[0], event.amount, choices.at(-1), ...portions.map((p) => p.amount)]);
    const steps = Math.min(20, choices.length - 1);
    for (let k = 1; k < steps; k++) knots.add(choices[Math.round((k * (choices.length - 1)) / steps)]);
    for (const g of quick) if (all.has(g)) knots.add(g);
    const points = [...knots].sort((a, b) => a - b);
    const selected = (g) => {
      check(all.has(g), 'quantity');
      return all.get(g);
    };
    const plan = (g) => {
      const inputs =
        g === 0 ? events.filter((_, i) => i !== index) : events.map((e, i) => (i === index ? selected(g) : e));
      return D.plan(person, inputs, n, start);
    };
    return { at, event, max, points, choices, portions, selected, plan, nearest, start };
  }
  // The clock-only fork gets the same action log and the same sensor
  // prefix as the update except for the six new five-minute pairs.
  function masked(u) {
    const history = u.history.map((v, i) => (i < R.past - 6 ? v : [null, null]));
    const state = R.prime(u.clock, history, u.log.past);
    return R.forecast(state, u.log.future.slice(0, 18)).values;
  }
  function score(run, at) {
    const first = L.fromRun(run, at);
    const update = L.fromRun(run, at + 30);
    const clock = masked(update);
    const targets = {};
    for (const lead of leads) {
      if (at + lead > run.n) continue;
      const i = lead / R.step - 1;
      targets[lead] = {
        first: first.values[i],
        clock: clock[i - 6],
        new: update.values[i - 6],
        hold_new: update.history.at(-1),
        body: F.body(run, at + lead),
      };
    }
    const bin = first.log.future[0];
    return {
      bin: describe(bin),
      targets,
      held: first.held,
      outside: first.outside || update.outside || L.outsideChannels(first.values, clock, update.values).length > 0,
      sample: run.samples.filter((v) => v.at > at && v.at <= at + 120).sort((a, b) => a.at - b.at)[0] ?? null,
    };
  }
  function row(ctx, g) {
    const run = ctx.plan(g);
    const item = g > 0 ? ctx.selected(g) : null;
    const count = run.events.filter((e) => e.kind === 'meal' && e.at >= ctx.at && e.at < ctx.at + 5).length;
    const portions = item?.items?.length === 1 ? item.items[0].grams / Foods.record(item.items[0].id).grams : null;
    return { g, item, count, portions, ...score(run, ctx.at) };
  }

  function pair(ctx, g, ref, target, key, assumed = []) {
    check([0, ctx.event.amount].includes(ref) && ref !== g && g > 0, 'reference');
    const before = ctx.plan(ref),
      after = ctx.plan(g),
      at = ctx.at;
    check(
      (leads.includes(target) && target <= ctx.max) ||
        after.samples.some((s) => s.at === target + at && target > 0 && target <= 120),
      'target',
    );
    const issued = F.transfer(L.compare(before, at, { changed: after }));
    const reissued = F.revise(issued, after, before, at + 30);
    const assumptions = after.events.map((e, i) => assumed[i] ?? []);
    const preview = { at, before, after, assumptions, ...S.WorldSession.compare(before, after, at) };
    return { preview, issued, reissued, tick: at + target, key, sequence: true };
  }
  function csv(rows, start, at) {
    const head = [
      'issue_clock_min',
      'target_clock_min',
      'lead_min',
      'meal_carb_g',
      'bin_carb_g',
      'bin_fat_g',
      'bin_protein_g',
      'gru_carb_g',
      'gru_fat_g',
      'gru_protein_g',
      'clipped',
      'outside',
      'baseline_held_min',
      'training_bin_count',
      'training_people_count',
      ...keys.flatMap((k) => ['glucose_mg_dl', 'pulse_bpm'].map((q) => k + '_' + q)),
      'next_void_lead_min',
      'void_ml',
      'void_glucose_mg',
      'void_glucose_mg_dl',
      'void_glucose_percent_w_v',
      'fit_sha256',
    ];
    const result = [head.join(',')];
    const fmt = (v) => (v == null ? '' : v.toFixed(8));
    for (const value of rows)
      for (const h of leads) {
        const data = value.targets[h];
        if (!data) continue;
        const { sample: s, bin } = value;
        result.push(
          [
            (start + at) % 1440,
            (start + at + h) % 1440,
            h,
            value.g,
            ...bin.raw,
            ...bin.used,
            +bin.changed,
            +value.outside,
            value.held,
            value.g > 0 ? bin.training.bins : '',
            value.g > 0 ? bin.training.people : '',
            ...keys.flatMap((k) => data[k].map(fmt)),
            s ? s.at - at : '',
            fmt(s?.ml),
            fmt(s?.mg),
            fmt(s?.mgDl),
            fmt(s?.weightVolumePct),
            source_fit_sha256,
          ].join(','),
        );
      }
    return result.join('\r\n') + '\r\n';
  }
  S.DoseWorld = Object.freeze({
    request,
    options,
    prepare,
    row,
    score,
    pair,
    band,
    describe,
    csv,
    keys: Object.freeze(keys),
  });
})(globalThis.HWMStudio);
