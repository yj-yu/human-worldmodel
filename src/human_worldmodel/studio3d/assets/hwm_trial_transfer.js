/* Historical study replays. User edits live only in the current panel.
 * Survey category has no coefficient. Effects for the two study arms
 * never enter the measured group plot or the fixed study checks. */
(function (S) {
  'use strict';
  const T = S.Trial,
    F = S.TrialFollowup,
    D = S.TrialTransferData,
    phi = S.TrialLevels.normal;
  const fit = D.scale;
  const rate = (center, cut, sd) => 100 * phi((cut - center) / sd);
  const choices = Object.freeze({
    fdc: ['met', 'new', 'both', 'sglt'],
    italy: ['met', 'none', 'su'],
    early: ['none'],
    jp10: ['none'],
    jp25: ['none'],
  });
  function context(study, prior, smoking) {
    if (
      !Object.hasOwn(choices, study) ||
      !choices[study].includes(prior) ||
      !['never', 'former', 'current'].includes(smoking)
    )
      throw RangeError('study');
    const combination = study === 'fdc',
      su = prior === 'su',
      active = prior !== 'both' && prior !== 'sglt',
      biguanide = su || prior === 'both' || prior === 'met',
      background = combination || biguanide ? (su ? 'metformin+su' : 'metformin') : 'none';
    const mg = study === 'jp25' ? 25 : 10;
    return {
      study,
      prior,
      smoking,
      su,
      active,
      biguanide,
      background,
      mg,
      combination,
      met: combination && !biguanide,
      weeks: D.weeks[study],
      cut: study === 'italy' ? 6.5 : 7,
    };
  }
  function forecast(q, cfg) {
    const { active, met, biguanide, su, smoking, mg, background, weeks } = cfg;
    const p = T.parameters(q, { background, smoking, variable: false, measured: false });
    const { predictions: z } = F.replay(q, { active, biguanide, su, smoking });
    const offset = z.learned ? z.learned.offset - z.simulated : 0;
    const sd = z.learned ? fit.adjusted_sd : D.nominal;
    function at(week, cut = cfg.cut) {
      if (
        !(Number.isFinite(week) && week > 0 && week <= weeks && Number.isFinite(cut) && cut >= 5 && cut <= 10)
      )
        throw RangeError('endpoint');
      const y = T.response(p, mg, week),
        scale = Math.min(1, week / 24);
      const drug = active ? y.deltaA1c : 0,
        co = met ? scale * D.shift.a1c : 0,
        change = drug + co,
        deltaFpg = (active ? y.deltaFpg : 0) + (met ? scale * D.shift.fpg : 0),
        correction = scale * offset,
        central = q.a1c + change,
        adjusted = central + correction;
      const simulated = rate(central, cut, D.nominal),
        corrected = rate(adjusted, cut, D.nominal),
        wide = rate(adjusted, cut, sd),
        rescaled = rate(central, cut, z.learned ? fit.simulated_sd : D.nominal);
      return {
        week,
        cut,
        a1c: central,
        adjusted,
        deltaA1c: change,
        deltaFpg,
        auc: y.auc,
        drug,
        co,
        correction,
        sd,
        rates: {
          simulated,
          adjusted: corrected,
          wide,
          rescaled,
          ensemble: fit.share * wide + (1 - fit.share) * simulated,
        },
      };
    }
    return { q, cfg, mg, p, at, outside: z.outside, unusual: z.learned?.unusual || false, y: at(weeks) };
  }

  // Start the second 5 mg sequence at noon. Before noon on day five,
  // its most recent event is at t+12 on day four. The new event enters
  // the waiting compartment at noon and reaches absorption half an hour later.
  function plasma(p, mg, day, split = false) {
    if (
      ![10, 25].includes(mg) ||
      ![0, 4, null].includes(day) ||
      typeof split !== 'boolean' ||
      (split && mg !== 10)
    )
      throw RangeError('plasma schedule');
    const window = (d) =>
      d === null ? T.interval(p, 10, true) : d < 0 ? null : T.pioneerKinetics(p, d, false);
    const am = window(day),
      pm = split ? window(day === null ? null : day - 1) : null;
    const half = split ? 0.5 : mg / 10;
    const initial = half * (am.initial + (pm?.read(12).mass || 0));
    const read = (t) => {
      if (!Number.isFinite(t) || t < 0 || t > 24) throw RangeError('hour');
      const a = am.read(t),
        b = !split ? null : t >= 12 ? am.read(t - 12) : pm?.read(t + 12);
      const amount = (key) => half * (a[key] + (b?.[key] || 0));
      const central = amount('central'),
        peripheral = amount('peripheral'),
        depot = amount('depot');
      const mass = central + peripheral + depot,
        added = split && t >= 12 ? 5 : 0;
      const eliminated = Math.max(0, initial + added - mass);
      return {
        central,
        peripheral,
        depot,
        mass,
        plasma: (1000 * central) / p.vc,
        eliminated,
        added,
        auc: (1000 * eliminated) / p.cl,
        t,
      };
    };
    return T.peakWindow({ read, initial });
  }
  function paths(row, day, split) {
    const single = plasma(row.p, row.mg, day, false);
    const pair = row.cfg.combination ? plasma(row.p, row.mg, day, true) : null;
    return { ...row, curve: split && pair ? pair : single, other: split && pair ? single : pair };
  }

  // Only pre-existing generated profiles enter cohort comparisons.
  // Keep a single covariate scenario per comparison and average per-person
  // CDFs. The editor's in-memory profile is never inserted in this array.
  function cohort(people, cfg) {
    return people.map((q, i) => {
      const row = forecast(q, cfg);
      return { i, q, y: row.y, out: !!row.outside.length };
    });
  }
  function group(rows, axis) {
    const labels = {
      sex: (q) => (q.female ? 'female' : 'male'),
      age: (q) => (q.age < 45 ? 'young' : q.age < 65 ? 'middle' : 'older'),
      origin: (q) => T.groups[q.group],
      egfr: (q) => (q.egfr < 60 ? 'low' : q.egfr < 90 ? 'medium' : 'high'),
      a1c: (q) => (q.a1c < 8.5 ? 'below' : 'above'),
    };
    if (!Object.hasOwn(labels, axis)) throw RangeError('stratum');
    const sections = new Map();
    for (const x of rows) {
      const k = labels[axis](x.q);
      if (!sections.has(k)) sections.set(k, []);
      sections.get(k).push(x);
    }
    return sections;
  }
  function summarize(rows) {
    if (!rows.length) throw RangeError('empty');
    const mean = (f) => rows.reduce((s, x) => s + f(x), 0) / rows.length;
    const rates = Object.fromEntries(Object.keys(rows[0].y.rates).map((k) => [k, mean((v) => v.y.rates[k])]));
    const sorted = [...rows].sort((a, b) => a.y.adjusted - b.y.adjusted || a.i - b.i);
    return {
      n: rows.length,
      mean: mean((r) => r.y.adjusted - r.q.a1c),
      auc: mean((r) => r.y.auc),
      supported: rows.filter((r) => !r.out).length,
      rates,
      sorted,
    };
  }

  // Read an explicitly labeled fictional profile. Every token has to match.
  // Reject ambiguous units and conflicting fields before applying any edit.
  function parse(input) {
    if (typeof input !== 'string' || !input.trim() || input.length > 256) throw RangeError('input');
    let next = input.normalize('NFKC').trim().toLowerCase();
    const updates = {};
    const fields = [
      ['age', /^(?:만\s*)?(\d{1,2})\s*(?:세|살|years?(?:\s+old)?|y)/],
      ['age', /^(?:나이|연령|age)\s*[=:]?\s*(\d{1,2})\s*(?:세|살|years?(?:\s+old)?|y)?/],
      ['female', /^(?:성별\s*[=:]?\s*|sex\s*[=:]?\s*)?(여성|여자|여|남성|남자|남|male|female|woman|man|f|m)/],
      ['height', /^(?:키|신장\s*높이|height)\s*[=:]?\s*(\d+(?:\.\d+)?)\s*(?:cm|센티미터)?/],
      ['weight', /^(?:몸무게|체중|weight)\s*[=:]?\s*(\d+(?:\.\d+)?)\s*(?:kg|킬로그램)?/],
      ['bmi', /^(?:bmi|체질량지수)\s*[=:]?\s*(\d+(?:\.\d+)?)\s*(?:kg\/m2)?/],
      ['a1c', /^(?:hb\s*a1c|a1c|당화혈색소)\s*[=:]?\s*(\d+(?:\.\d+)?)\s*%?/],
      ['fpg', /^(?:fpg|공복\s*혈당|fasting glucose)\s*[=:]?\s*(\d+(?:\.\d+)?)\s*(?:mg\/dl)?/],
      ['egfr', /^(?:egfr|여과율|사구체\s*여과율)\s*[=:]?\s*(\d+(?:\.\d+)?)\s*(?:ml\/min\/1\.73\s*m2)?/],
      [
        'duration',
        /^(?:당뇨\s*기간|당뇨|진단(?:\s*후)?|유병\s*기간|duration|diagnosed)\s*[=:]?\s*(\d+(?:\.\d+)?)\s*(?:년|years?(?:\s+ago)?|y)?/,
      ],
    ];
    while (next) {
      let used = false;
      for (const [k, re] of fields) {
        const m = re.exec(next);
        if (!m) continue;
        const token = m[0].trimEnd(),
          rest = next.slice(token.length);
        if (rest && !/^[\s,;·]/.test(rest)) continue;
        if (Object.hasOwn(updates, k)) throw RangeError('duplicate');
        updates[k] = k === 'female' ? /^(여|f|woman)/.test(m[1]) : Number(m[1]);
        if (k !== 'female') {
          const [lo, hi] = k === 'weight' ? [25, 220] : T.limits[k];
          if (updates[k] < lo || updates[k] > hi) throw RangeError(k);
        }
        next = rest.replace(/^[\s,;·]+/, '');
        used = true;
        break;
      }
      if (!used) throw RangeError('format');
    }
    if ('weight' in updates && 'bmi' in updates) throw RangeError('size');
    return updates;
  }
  S.TrialTransfer = Object.freeze({
    choices,
    context,
    forecast,
    plasma,
    paths,
    cohort,
    group,
    summarize,
    parse,
  });
})(globalThis.HWMStudio);
