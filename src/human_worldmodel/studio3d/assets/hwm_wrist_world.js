/* Map only the available history and an announced food log into the
 * wrist network. A user-adjustable wrist temperature and conductance
 * stand in for absent sensors. Never derive conductance from sweat rate. */
(function (S) {
  'use strict';
  const M = S.WristModel,
    { bins, step, axes, dose, cap } = M;
  const length = bins * step,
    header = 'end_min,glucose_mg_dl,pulse_bpm,wrist_c,eda_us';
  const rows = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const check = (ok, msg) => {
    if (!ok) throw new RangeError(msg);
  };
  const offset = (i) => (i - bins + 1) * step;
  const modes = Object.freeze(['skin', 'food', 'gap', 'glucose']);
  function request(input) {
    if (typeof input !== 'string' || input.length > S.ScenarioPrompt.MAX_LENGTH) return null;
    const line = input.normalize('NFKC').trim();
    const mealClock =
      /^(?:식사\s*시계|미래\s*식사\s*정보|meal\s+clock|future\s+meal\s+log)(?:[\s,.?!:]+|$)/iu.exec(line);
    if (mealClock)
      return {
        forecast: true,
        mode: /미래|future/iu.test(mealClock[0]) ? 'future' : 'clock',
        text: line.slice(mealClock[0].length).trim(),
      };
    const prefix =
      /^(?:손목\s*(?:예측|실험실|센서|단면|해부|실측|시계)|(?:wrist|watch)\s+(?:watch|forecast|lab|sensor|section|anatomy|evidence))(?:[\s,.?!:]+|$)/iu;
    const hit = prefix.exec(line);
    if (!hit) return null;
    const scene = /단면|section/iu.test(hit[0])
      ? 'slice'
      : /센서|sensor/iu.test(hit[0])
        ? 'sensor'
        : /해부|anatomy/iu.test(hit[0])
          ? 'bare'
          : 'watch';
    const rest = line.slice(hit[0].length).trim();
    const mm = scene === 'slice' && /^([+−-]?\d{1,3})\s*mm$/iu.exec(rest);
    const offset = mm ? Number(mm[1].replace('−', '-')) : null;
    return {
      scene,
      forecast: /예측|실측|forecast|evidence/iu.test(hit[0]),
      offset,
      evidence: /실측|evidence/iu.test(hit[0]),
      text: mm ? '' : rest,
    };
  }
  function template() {
    return [header, ...rows(bins, (i) => offset(i) + ',,,,')].join('\r\n') + '\r\n';
  }
  function parse(raw) {
    check(typeof raw === 'string' && raw.length <= 8192, 'rows');
    const lines = raw
      .replace(/^\uFEFF/u, '')
      .replace(/\r?\n$/u, '')
      .split(/\r?\n/);
    check(lines.shift() === header, 'header');
    check(lines.length === bins, 'rows');
    const records = M.checked(
      lines.map((line, i) => {
        const fields = line.split(',').map((x) => x.trim());
        check(fields.length === 5 && fields.shift() === String(offset(i)), 'offset');
        return fields.map((s) => {
          if (s === '') return null;
          check(/^\d+(?:\.\d+)?$/u.test(s), 'bounds');
          return Number(s);
        });
      }),
    );
    check(
      records.some((r) => r[1] !== null),
      'pulse',
    );
    return records;
  }
  function history(run, at) {
    check(Number.isInteger(at) && at >= 0 && at <= run.n, 'time');
    const dropped = [0, 0];
    const values = rows(bins, (i) => {
      const pair = ['glucose', 'hr'].map((name, k) => {
        const values = rows(step, (j) => {
          const index = at + offset(i) - step + j;
          return index < 0 ? run.person[name] : run.data[name][index];
        });
        const q = values.sort((a, b) => a - b)[2];
        if (M.valid(q, k)) return q;
        dropped[k]++;
        return null;
      });
      return [...pair, 32, 0.82];
    });
    return { values, held: Math.max(0, length - at), dropped };
  }
  function diary(events, at) {
    check(Array.isArray(events) && Number.isInteger(at), 'time');
    const items = rows(bins * 2, () => ({})),
      ignored = new Set(),
      meals = [],
      limits = [];
    let defaults = false,
      outside = 0;
    for (const e of events) {
      const t = e.kind === 'sleep' ? -e.amount * 60 - (e.awake ?? 0) : e.at;
      const rel = t - at;
      if (rel >= length) {
        outside++;
        continue;
      }
      if (e.kind !== 'meal') {
        if ((e.kind === 'sleep' ? -(e.awake ?? 0) : t + (e.duration || 1)) > at - length) ignored.add(e.kind);
        continue;
      }
      if (rel < -length) continue;
      check(
        Number.isInteger(t) && [e.amount, e.fat ?? 0, e.protein ?? 0].every((x) => Number.isFinite(x) && x >= 0),
        'grams',
      );
      const bin = items[Math.floor(rel / step) + bins];
      bin.meal = true;
      bin.carb = (bin.carb || 0) + e.amount;
      bin.fat = (bin.fat || 0) + (e.fat ?? 0);
      bin.protein = (bin.protein || 0) + (e.protein ?? 0);
      defaults ||= e.fat === undefined || e.protein === undefined;
    }
    items.forEach((item, j) => {
      if (!item.meal) return;
      const minute = (j - bins) * step;
      meals.push({ minute, ...item });
      axes.forEach((key, i) => {
        const max = dose[i] * cap;
        if (item[key] > max) limits.push({ key, minute, max, amount: item[key] });
      });
    });
    return { items, meals, limits, defaults, outside, ignored: Array.from(ignored) };
  }
  function editMeal(events, at, bin, grams) {
    check(Number.isInteger(bin) && bin >= 0 && bin < bins, 'time');
    check(
      grams === null ||
        (Array.isArray(grams) &&
          grams.length === 3 &&
          axes.every((k, i) => Number.isFinite(grams[i]) && grams[i] >= 0 && grams[i] <= [500, 300, 300][i]) &&
          grams.some(Boolean)),
      'grams',
    );
    const time = at + step * bin;
    const next = events.filter((e) => e.kind !== 'meal' || e.at < time || e.at >= time + step);
    if (grams) next.push({ kind: 'meal', at: time, amount: grams[0], fat: grams[1], protein: grams[2] });
    return next;
  }
  // Optional prefixes supply assumed levels for all 12 history bins.
  // An unrecognized remainder still goes through the complete action parser.
  const measures = [
    /^(?:혈당|포도당|glucose|cgm)\s*(\d+(?:\.\d+)?)\s*(?:mg\s*\/\s*d[lL])?(?=[\s,|]|$)/iu,
    /^(?:심박수?|맥박|pulse|heart rate)\s*(\d+(?:\.\d+)?)\s*(?:회|bpm)?(?=[\s,|]|$)/iu,
    /^(?:(?:손목|피부)\s*온도|(?:wrist |skin )?temp(?:erature)?)\s*(\d+(?:\.\d+)?)\s*(?:°?C|도)?(?=[\s,|]|$)/iu,
    /^(?:(?:피부\s*)?전도도|eda|conductance)\s*(\d+(?:\.\d+)?)\s*(?:[uμµ]s)?(?=[\s,|]|$)/iu,
  ];
  function assumptions(raw) {
    check(typeof raw === 'string' && raw.trim() && raw.length <= S.ScenarioPrompt.MAX_LENGTH, 'text');
    let rest = raw.normalize('NFKC').trim();
    const values = Array(4).fill(null);
    for (let count = 0; count <= 4; count++) {
      const k = measures.findIndex((p) => p.test(rest));
      if (k < 0) break;
      const hit = measures[k].exec(rest),
        value = Number(hit[1]);
      check(values[k] === null && M.valid(value, k), 'bounds');
      values[k] = value;
      rest = rest.slice(hit[0].length).replace(/^[,\s|]+/u, '');
    }
    return { values, rest };
  }
  async function proposal(raw, run, at, analyze) {
    check(Number.isInteger(at) && at >= 0 && at <= run.n, 'time');
    const { values, rest } = assumptions(raw);
    if (!rest) return { values, events: null, notes: [] };
    const result = await analyze(rest, { start: run.start, after: at, height: run.person.height });
    if (!result.ok) throw new RangeError(result.error || 'text');
    check(!result.keep && result.events?.length && result.start === run.start, 'navigation');
    check(
      result.events.some((e) => e.kind === 'meal'),
      'meal',
    );
    check(
      result.events.every((e) => e.at >= at && e.kind !== 'sleep') &&
        result.events.some((e) => e.kind === 'meal' && e.at < at + length),
      'horizon',
    );
    const events = [...run.events.filter((e) => e.at < at), ...result.events];
    return {
      values,
      events,
      notes: Array.from(new Set((result.assumptions || []).flat())),
      suggested: !!result.suggested,
    };
  }
  function compare(predict, readings, log, policy, mode = 'skin') {
    const left = M.policy(policy);
    check(modes.includes(mode), 'comparison');
    // A and B differ only by the indicated input. Force the contrasted
    // channel to be visible on the left and missing on the right.
    if (mode === 'glucose') left.glucose = true;
    if (mode === 'food') left.diary = true;
    if (mode === 'gap' && left.gap === 0) left.gap = 6;
    if (mode === 'skin' && left.skin === 'off') left.skin = 'both';
    const right = { ...left };
    if (mode === 'glucose') right.glucose = false;
    if (mode === 'food') right.diary = false;
    if (mode === 'gap') right.gap = 0;
    if (mode === 'skin') right.skin = 'off';
    const a = predict(readings, log.items, left),
      b = predict(readings, log.items, right);
    check(a.count[1] && b.count[1], 'pulse');
    return { a, b, mode, identical: a.values.every((r, i) => r.every((x, j) => x === b.values[i][j])) };
  }
  function csv({ a, b, mode }) {
    const tags = ['glucose_mg_dl', 'pulse_bpm', 'wrist_c', 'eda_us'];
    const data = [
      'end_min,comparison,branch,skin,gap_min,with_cgm,with_log,' +
        tags.join(',') +
        ',' +
        tags.map((x) => x + '_clipped').join(','),
    ];
    for (let i = 0; i < bins; i++) {
      for (const [label, r] of [
        ['A', a],
        ['B', b],
      ]) {
        const { skin, gap, glucose, diary } = r.chosen;
        data.push(
          [
            (i + 1) * step,
            mode,
            label,
            skin,
            gap * step,
            +glucose,
            +diary,
            ...r.values[i].map((v) => v.toFixed(6)),
            ...r.clipped[i].map(Number),
          ].join(','),
        );
      }
    }
    return data.join('\r\n') + '\r\n';
  }
  S.WristWorld = Object.freeze({
    modes,
    request,
    offset,
    template,
    parse,
    history,
    diary,
    editMeal,
    assumptions,
    proposal,
    compare,
    csv,
  });
})(globalThis.HWMStudio);
