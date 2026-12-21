/* A cold start with one matched meal and a learned next-step correction.
 * Only the small training sums enter the fit. Evaluation stays read-only. */
(function (S) {
  'use strict';
  const { learners, lactate, evaluation } = S.ObserverData;
  const center = [90, 10, 10],
    scale = [20, 40, 6];
  const methods = ['trajectory', 'hourly', 'restart'],
    choices = ['preserve', 'replace', 'correct', 'diagonal'];
  const doses = [0.1, 1, 10, 100];
  const limits = [
    [50, 200],
    [0, 130],
  ];
  const defaults = () => [
    [90, 11, 132, 47],
    [95, 14, 116, 64],
  ];
  const clamp = (x) => Math.max(0, x);
  const diff = (a, b) => b.map((x, i) => x - a[i]);
  function train(method, penalty = 1) {
    if (!methods.includes(method) || !doses.includes(penalty)) throw new RangeError('Observer fit');
    const { weights, xx, xy } = learners[method];
    const a = xx[0][0] + penalty,
      d = xx[1][1] + penalty,
      b = xx[0][1],
      det = a * d - b * b;
    if (!(det > 0 && b === xx[1][0])) throw new RangeError('Invalid products');
    // Closed-form solution to (XᵀX + λI)K = XᵀY. Conversion to native units is
    // deliberately done here so the surface slopes have their displayed units.
    const correct = [
      xy[0].map((x, j) => (d * x - b * xy[1][j]) / det),
      xy[1].map((x, j) => (a * x - b * xy[0][j]) / det),
    ];
    const native = (matrix) => matrix.map((row, i) => row.map((x, j) => (x * scale[j]) / scale[i]));
    return {
      method,
      penalty,
      weights,
      rules: {
        preserve: [
          [0, 0, 0],
          [0, 0, 0],
        ],
        replace: native(weights.slice(1, 3)),
        correct: native(correct),
        diagonal: native(correct.map((row, i) => row.map((x, j) => (i === j ? x : 0)))),
      },
    };
  }
  function advance({ weights }, given, h) {
    const row = [1, ...given.map((x, i) => (x - center[i]) / scale[i]), 0.2 ** h, 0.7 ** h];
    return center.map((c, j) => c + scale[j] * row.reduce((z, x, i) => z + x * weights[i][j], 0));
  }
  function prepare(model, values) {
    if (!Array.isArray(values) || values.length !== 4 || !values.every((x) => Number.isFinite(x) && x >= 0))
      throw new RangeError('Expected baseline and +60 glucose and insulin');
    const initial = [values[0], values[1], lactate];
    const firstRaw = advance(model, initial, 0),
      first = firstRaw.map(clamp),
      base = advance(model, first, 1);
    return { initial, firstRaw, first, base, measurement: values.slice(2) };
  }
  function read(model, s, key, j, g, i) {
    const r = model.rules[key];
    return s.base[j] + (g - s.first[0]) * r[0][j] + (i - s.first[1]) * r[1][j];
  }
  function issue(model, values) {
    const s = prepare(model, values),
      surprise = diff(s.first, s.measurement);
    const outputs = {};
    for (const key of choices) {
      const terms = model.rules[key].map((row, i) => row.map((x) => x * surprise[i]));
      const raw = center.map((_, j) => read(model, s, key, j, ...s.measurement));
      outputs[key] = { raw, final: raw.map(clamp), terms };
    }
    return { ...s, surprise, outputs };
  }
  function compare(model, rows) {
    if (rows.length !== 2) throw new RangeError('Expected a two-meal comparison');
    const pair = rows.map((values) => issue(model, values));
    const gap = {};
    for (const k of choices) gap[k] = diff(pair[0].outputs[k].final, pair[1].outputs[k].final);
    return { model, pair, gap };
  }
  const groups = ['High Pro', 'Standard', 'High CHO', 'High Fat'],
    periods = ['dinner_lunch', 'lunch_breakfast'];
  function archive(method, group, period) {
    if (!methods.includes(method) || !groups.includes(group) || !periods.includes(period))
      throw new RangeError('Repeated meal evaluation');
    const value = evaluation[group][period],
      fit = value.methods[method];
    return {
      group,
      period,
      method,
      n: value.n,
      errors: { zero: value.zero, start: value.start, hour: value.hour, ...fit.errors },
      change: fit.change,
      interval: fit.interval,
      wins: fit.wins,
    };
  }
  const check = (j, x) => Number.isFinite(x) && x >= limits[j % 2][0] && x <= limits[j % 2][1];
  function request(value) {
    if (typeof value !== 'string' || value.length > 800) return null;
    const text = value.normalize('NFKC').trim().toLowerCase();
    const start =
      /^(?:같은\s*식사\s*비교|검사값\s*보정|두\s*끼\s*비교|lab\s+updates?|repeat(?:ed)?\s+meals?)(?:[\s,:.?!]+|$)/u;
    if (!start.test(text)) return null;
    const input = text
      .replace(start, '')
      .replace(/[!?\.]$/u, '')
      .trim();
    if (/^(?:실측(?:\s*평가)?|결과|evidence|evaluation|results)$/u.test(input)) return { evaluation: true };
    return { input };
  }
  function parse(input, current = defaults()) {
    // Never silently accept an unparsed unit, repeated assay, or meal action.
    if (typeof input !== 'string' || !input.trim() || input.length > 800) return { error: 'missing' };
    let text = input
      .normalize('NFKC')
      .trim()
      .toLowerCase()
      .replace(/[!?.]$/u, '');
    const rows = current.map((row) => row.slice()),
      seen = new Set();
    const consume = (re) => {
      const v = text.match(re);
      if (v) text = text.slice(v[0].length).replace(/^[\s,;:·]+/u, '');
      return v;
    };
    let side = -1,
      when = 2,
      pending = false;
    while (text.length) {
      const meal = consume(/^(점심|저녁|lunch|dinner)\s*(?:때|에)?/u);
      if (meal) {
        if (pending) return { error: 'missing' };
        side = ['점심', 'lunch'].includes(meal[1]) ? 0 : 1;
        when = 2;
        pending = true;
      }
      if (side < 0) return { error: 'meal' };
      const prefix = consume(
        /^(식전|먹기\s*전|처음|before(?:\s+meal)?|baseline|식후\s*(?:1\s*시간|한\s*시간|60\s*분)|(?:1\s*시간|한\s*시간|60\s*분)\s*(?:뒤|후)|\+?60\s*min(?:ute)?s?|after\s+(?:one|1)\s+hour)/u,
      );
      if (prefix) when = /^(?:식전|먹기|처음|before|baseline)/u.test(prefix[1]) ? 0 : 2;
      const field = consume(/^(혈당|인슐린|(?:blood\s+)?glucose|insulin)\s*(?:이|은|는|=)?/u);
      if (!field) return { error: 'syntax' };
      const number = consume(/^\d{1,3}(?:\.\d{1,3})?(?![\d.])/u);
      if (!number) return { error: 'missing' };
      const j = when + Number(['인슐린', 'insulin'].includes(field[1]));
      if (j % 2) consume(/^(?:[uμ]i?u\s*\/\s*ml|mu\s*\/\s*l)/u);
      else consume(/^mg\s*\/\s*dl/u);
      if (!check(j, +number[0])) return { error: 'range' };
      const key = 4 * side + j;
      if (seen.has(key)) return { error: 'duplicate' };
      seen.add(key);
      rows[side][j] = +number[0];
      pending = false;
    }
    if (!seen.size) return { error: 'missing' };
    return { rows, side, updated: seen.size };
  }
  const rowCsv = (r) => r.map((x) => (typeof x === 'number' ? Number(x.toFixed(8)) : x)).join(',');
  function csv(result) {
    const { model, pair, gap } = result;
    const lines = [
      'source,method,penalty,policy,assay,unit,meal,baseline,forecast_60,entered_60,original_raw_120,glucose_term,insulin_term,raw_120,final_120,dinner_minus_lunch_120',
    ];
    for (const k of choices)
      for (const j of [0, 1]) {
        for (const [side, s] of pair.entries()) {
          const e = s.outputs[k];
          lines.push(
            rowCsv([
              'hypothetical',
              model.method,
              model.penalty,
              k,
              ['glucose', 'insulin'][j],
              ['mg/dL', 'uIU/mL'][j],
              ['lunch', 'dinner'][side],
              s.initial[j],
              s.first[j],
              s.measurement[j],
              s.base[j],
              e.terms[0][j],
              e.terms[1][j],
              e.raw[j],
              e.final[j],
              gap[k][j],
            ]),
          );
        }
      }
    return lines.join('\r\n') + '\r\n';
  }
  function resultsCSV(a) {
    const lines = [
      'source,diet,pair,n,method,penalty,assay,unit,policy,mae,correct_minus_replace,lower_95,upper_95,wins',
    ];
    for (const [key, score] of Object.entries(a.errors))
      for (const j of [0, 1]) {
        const deltas = key === 'correct' ? [a.change[j], ...a.interval[j], a.wins[j]] : ['', '', '', ''];
        lines.push(
          rowCsv([
            'Warwick_v1',
            a.group,
            a.period,
            a.n,
            a.method,
            1,
            ['glucose', 'insulin'][j],
            ['mg/dL', 'uIU/mL'][j],
            key,
            score[j],
            ...deltas,
          ]),
        );
      }
    return lines.join('\r\n') + '\r\n';
  }
  S.Observer = Object.freeze({
    methods,
    choices,
    doses,
    limits,
    defaults,
    train,
    prepare,
    read,
    issue,
    compare,
    groups,
    periods,
    archive,
    request,
    parse,
    check,
    csv,
    resultsCSV,
  });
})(globalThis.HWMStudio);
