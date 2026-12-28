/* Compare an edited day to that same day with walking breaks.
 * The clock, original events and renal assumptions are shared. The reference
 * crossover experiment and its blood draws never enter this calculation. */
(function (S) {
  'use strict';
  const D = S.Dynamics;
  const M = S.MealBreaks;
  const defaults = Object.freeze({ interval: 30, duration: 2, speed: 4, grade: 0 });
  const fields = { interval: [30, 120, 1], duration: [1, 15, 1], speed: [2, 6.5, 0.1], grade: [0, 15, 0.5] };
  function request(input) {
    if (typeof input !== 'string' || input.length > 480) return null;
    const line = input
      .trim()
      .replace(/[.!?。！？]+$/u, '')
      .trimEnd();
    if (!/(?:걷|걸|walk)/i.test(line)) return null;
    const ko = /[가-힣]/u.test(line);
    if (!/(비교|compare|comparison)/i.test(line)) return null;
    const plain =
      /^(?:(?:내|이|현재)\s*(?:일정|하루)(?:에|에서)?\s*걷기(?:\s*추가(?:해서|하고)?)?\s*비교(?:해(?:줘|주세요)?)?|compare (?:my day|my schedule|this day) with (?:added )?walk(?:s|ing breaks))$/i;
    if (plain.test(line)) return { text: '', options: {}, signal: 'glucose' };
    // Parse the final clause only. Everything before it goes to the usual
    // event compiler. It must succeed in full before any comparison opens.
    const clause = ko
      ? /(?:^|[,，]\s*|\s+)(?:(?:내|현재|이)\s*(?:일정|하루)(?:에|에서)?\s*|여기에\s*)?(?=\d+\s*분\s*마다)/gu
      : /(?:^|[,，]\s*|\s+)(?=compare\s+(?:(?:my day|my schedule|this day)\s+)?(?:with\s+)?(?:walking|walks?|\d+))/giu;
    for (const m of line.matchAll(clause)) {
      const text = line
        .slice(0, m.index)
        .trim()
        .replace(/[,，]$/u, '')
        .trimEnd();
      let tail = line.slice(m.index + m[0].length).trim();
      if (!text && !/(?:일정|하루|여기에|my day|my schedule|this day)/i.test(line)) continue;
      if (
        text &&
        /^(?:식후|식사\s*후|아침|post[ -]?meal|after (?:a |the )?(?:meals?|breakfast))$/iu.test(text)
      )
        continue;
      if (ko) {
        if (!/비교/.test(tail)) continue;
        tail = tail.replace(
          /(?:걷기|걷는\s*경우)(?:를|와|랑)?\s*(?:추가(?:해서|하고|하면)?)?\s*(?=비교)/u,
          '걷기 ',
        );
      } else {
        tail = tail
          .replace(/^compare\s+(?:(?:my day|my schedule|this day)\s+)?(?:with\s+)?/i, '')
          .replace(
            /^(\d+)[ -](?:minutes?|mins?)(?: of)? (?:walks?|walking)\b/i,
            'walking breaks for $1 minutes',
          )
          .replace(/^walk(?:ing|s)?\b(?! breaks)/i, 'walking breaks');
        tail = 'compare ' + tail;
      }
      const parsed = M.request(tail);
      if (!parsed?.options.interval || Object.keys(parsed.options).some((k) => !Object.hasOwn(fields, k)))
        continue;
      return { text, options: parsed.options, signal: /인슐린|insulin/i.test(tail) ? 'insulin' : 'glucose' };
    }
    return null;
  }
  function schedule(run, changes = {}) {
    const meals = run.events.filter((e) => e.kind === 'meal').sort((p, q) => p.at - q.at);
    const first = meals.reduce((m, e) => Math.min(e.at, m), run.n);
    const options = { ...defaults, anchor: first === run.n ? 0 : first, ...changes };
    const { interval, duration, speed, grade, anchor } = options;
    if (
      !Number.isInteger(anchor) ||
      anchor < 0 ||
      anchor >= run.n ||
      Object.keys(changes).some((k) => k !== 'anchor' && !Object.hasOwn(fields, k))
    )
      throw RangeError('anchor');
    for (const [k, [min, max, step]] of Object.entries(fields)) {
      const n = options[k];
      if (!Number.isFinite(n) || n < min || n > max || Math.abs(n / step - Math.round(n / step)) > 1e-8)
        throw RangeError(k);
    }
    const walks = [],
      skipped = [];
    for (let at = anchor + interval; at + duration <= run.n; at += interval) {
      const clash = run.events.find(
        (e) =>
          (D.events[e.kind].exercise || ['asleep', 'void', 'meal', 'water', 'coffee'].includes(e.kind)) &&
          at < e.at + (e.duration || 1) &&
          e.at < at + duration,
      );
      if (clash || run.events.length + walks.length >= D.maxEvents) {
        skipped.push({ at, kind: clash?.kind ?? 'limit' });
        continue;
      }
      walks.push(D.makeEvent('walk', at, { duration, amount: speed, grade }));
    }
    return { day: true, options, meals, walks, skipped };
  }
  function trial(a, changes) {
    const spec = schedule(a, changes);
    const b = D.plan(
      a.person,
      [...a.events, ...spec.walks].sort((p, q) => p.at - q.at),
      a.n,
      a.start,
    );
    const grid = Array.from({ length: a.n + 1 }, (_, i) => i);
    const samples = a.samples.map((s, i) => {
      const peer = b.samples[i];
      if (s.at !== peer.at || s.percent !== peer.percent) throw RangeError('unpaired sample');
      return { at: s.at, a: s, b: peer };
    });
    return { ...spec, a, b, grid, samples };
  }
  // The chart reads the pre-void volume and mass on the shared minute grid.
  // At a scheduled void, the card reads the withdrawn fraction instead.
  // No hypothetical withdrawal can change a future observation.
  const memo = new WeakMap();
  function cached(day) {
    if (!memo.has(day)) memo.set(day, { audit: D.metabolism(day), labels: new Map() });
    return memo.get(day);
  }
  function storage(day, t) {
    if (!Number.isInteger(t) || t < 0 || t > day.n) throw RangeError('minute');
    const r = cached(day).audit.renal;
    return S.Specimen.portion(r.volume[t], r.mass[t]);
  }
  function reservoir(day, t) {
    const r = cached(day).audit.renal;
    const p = S.Specimen.portion(r.beforeVolume[t], r.beforeMass[t]);
    return {
      at: t,
      ml: p.ml,
      mg: p.mg,
      mgDl: p.mgDl,
      weightVolumePct: p.pct,
      remaining: r.volume[t],
      residual: r.mass[t],
    };
  }
  function read(pair, t) {
    if (!Number.isInteger(t) || t < 0 || t > pair.a.n) throw RangeError('minute');
    const sample = pair.samples.find((s) => s.at === t);
    return sample
      ? { ...sample, scheduled: true }
      : { at: t, scheduled: false, a: reservoir(pair.a, t), b: reservoir(pair.b, t) };
  }
  function markAt(day, t, index) {
    const { labels, audit } = cached(day);
    if (!labels.has(index)) {
      const ordered = day.events
        .filter((e) => e.kind === 'meal')
        .map((e, i) => ({ at: e.at, i }))
        .sort((a, b) => a.at - b.at);
      const src = S.OralLabel.source(day, ordered[index].i, { audit });
      labels.set(index, { solution: S.OralLabel.solve(src), frames: new Map() });
    }
    const label = labels.get(index);
    if (!label.frames.has(t)) {
      const f = S.OralLabel.frame(label.solution, t);
      label.frames.set(t, { mg: f.tagged.mg, fraction: f.fraction, low: f.low, high: f.high });
    }
    return label.frames.get(t);
  }
  function trace(pair, t, index = 0) {
    if (!Number.isInteger(t) || t < 0 || t > pair.a.n) throw RangeError('minute');
    if (!Number.isInteger(index) || !pair.meals[index] || !pair.a.person.renal) return null;
    return { a: markAt(pair.a, t, index), b: markAt(pair.b, t, index) };
  }
  function marked(pair, index = 0, meal = 0) {
    return Number.isInteger(index) && pair.samples[index] ? trace(pair, pair.samples[index].at, meal) : null;
  }
  // Break the curve at each void. Between removals the graph reads the
  // current mixture. Empty minute bins are gaps, never zero glucose.
  function concentrations(pair) {
    const rows = ['a', 'b'].map((key) => {
      const r = cached(pair[key]).audit.renal;
      return Array.from(r.beforeVolume, (ml, i) => (ml > 0 ? (100 * r.beforeMass[i]) / ml : null));
    });
    const finite = rows.flat().filter(Number.isFinite);
    return {
      a: rows[0],
      b: rows[1],
      min: Math.min(...finite, Infinity),
      max: Math.max(...finite, -Infinity),
    };
  }
  function csv(pair) {
    const cols = [
      'source',
      'void_min',
      'condition',
      'void_percent',
      'volume_ml',
      'glucose_mg',
      'glucose_mg_dl',
      'glucose_pct_wv',
      'first_meal_label_mg',
      'label_fraction',
      'label_min_mg',
      'label_max_mg',
      'added_walks_before_void',
    ];
    const lines = [cols.join(',')];
    for (const [i, s] of pair.samples.entries()) {
      const label = marked(pair, i);
      for (const k of ['a', 'b']) {
        const { at, percent, ml, mg, mgDl, weightVolumePct } = s[k],
          value = label?.[k];
        lines.push(
          [
            'simulation',
            at,
            k === 'a' ? 'original' : 'added_walks',
            percent,
            ml,
            mg,
            mgDl,
            weightVolumePct,
            value?.mg,
            value?.fraction,
            value?.low,
            value?.high,
            k === 'a' ? 0 : pair.walks.filter((e) => e.at < at).length,
          ].join(','),
        );
      }
    }
    return lines.join('\n') + '\n';
  }
  S.WalkDay = Object.freeze({
    defaults,
    fields,
    request,
    schedule,
    trial,
    read,
    trace,
    marked,
    storage,
    concentrations,
    csv,
  });
})(globalThis.HWMStudio);
