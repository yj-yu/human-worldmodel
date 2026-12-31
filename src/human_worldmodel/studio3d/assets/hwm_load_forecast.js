/* A pre-drink survey network, a conditional four-draw model and the shared
 * renal mass balance. No measured endpoint enters forecast(). The later
 * comparison is deliberately separate from input assimilation.
 * tools/evidence/LOAD_FORECAST.md and LOAD_UPDATE.md */
(function (S) {
  'use strict';
  const D = S.LoadForecastData,
    P = D.prior,
    M = S.SparseCollection,
    C = S.Collection;
  const clock = D.clock;
  const range = Object.freeze({
    fasting: [50, 175],
    age: [20, 79],
    bmi: [14, 55],
    a1c: [4, 8.5],
    glucose: [40, 400],
  });
  const valid = (key, v) =>
    Object.hasOwn(range, key) && Number.isFinite(v) && v >= range[key][0] && v <= range[key][1];
  function fields(p, allowed) {
    if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).some((k) => !allowed.includes(k)))
      throw new RangeError('unexpected field');
  }
  function body(person) {
    if (!person || !Number.isFinite(person.height) || person.height <= 0 || !Number.isFinite(person.mass))
      throw new RangeError('body profile');
    return {
      fasting: person.glucose,
      age: person.age,
      bmi: Number((person.mass / (person.height / 100) ** 2).toFixed(2)),
    };
  }

  function survey(features, name) {
    if (!Object.hasOwn(P.models, name)) throw new RangeError('survey model');
    const model = P.models[name],
      x = [1];
    for (let i = 0; i < model.n; i++) {
      if (!Number.isFinite(features[i])) throw new RangeError('survey input');
      x.push(Math.max(-P.clip, Math.min(P.clip, (features[i] - P.center[i]) / P.scale[i])));
    }
    const q = [0, 0, 0],
      w = P.width;
    for (const weights of model.members) {
      let pos = 0;
      const transform = (values, n) => {
        const out = Array(n).fill(0);
        for (const v of values) for (let j = 0; j < n; j++) out[j] += v * weights[pos++];
        return out;
      };
      const raw = transform(x, 3);
      if (pos < weights.length) {
        const output = transform(transform(x, w).map(Math.tanh), 3);
        raw.forEach((_, i) => {
          raw[i] += output[i];
        });
      }
      if (pos !== weights.length) throw new RangeError('survey weights');
      raw.forEach((v, i) => {
        q[i] += v / model.members.length;
      });
    }
    const [bottom, mid, top] = q.map((v) => Math.max(0, P.target[0] + P.target[1] * v)).sort((a, b) => a - b);
    return {
      mid,
      bottom,
      top,
      lo: Math.max(0, mid - Math.max(5, mid - bottom) * model.factor),
      hi: mid + Math.max(5, top - mid) * model.factor,
    };
  }

  // Rank-one updates are equivalent to conditioning on the complete
  // observed block. Keep the unrestricted prior until all updates finish.
  function posterior(model, features, readings) {
    const { joint: m, factors } = model;
    const z = m.mean.map((mu, i) => (features[i] - mu) / m.sd[i]);
    const point = m.base.map((v, i) => v + z.reduce((s, x, k) => s + x * m.beta[k][i], 0));
    const original = point.map((v) => Math.max(0, v));
    const cov = m.covariance.map((row) => row.slice()),
      distant = [],
      seen = [],
      hidden = [];
    for (let i = 0; i < 4; i++) {
      const t = clock[i];
      if (!Object.hasOwn(readings, t)) {
        hidden.push(t);
        continue;
      }
      const innovation = readings[t] - point[i],
        sigma = Math.sqrt(cov[i][i]);
      if (Math.abs(innovation) > 2 * sigma) distant.push(t);
      const col = cov[i].slice();
      for (let j = 0; j < 4; j++) {
        const gain = col[j] / col[i];
        point[j] += gain * innovation;
        for (let k = 0; k < 4; k++) cov[j][k] -= gain * col[k];
      }
      for (let j = 0; j < 4; j++) cov[j][i] = cov[i][j] = 0;
      point[i] = readings[t];
      seen.push(t);
    }
    const mask = seen.join('+') || 'base',
      lo = [],
      hi = [];
    let k = 0;
    point.forEach((p, i) => {
      const v = (point[i] = Math.max(0, p));
      const r = seen.includes(clock[i]) ? 0 : Math.sqrt(cov[i][i]) * factors[mask][k++];
      lo.push(Math.max(0, v - r));
      hi.push(v + r);
    });
    return {
      point,
      lo,
      hi,
      cov,
      original,
      mask,
      hidden,
      seen,
      distant,
      outside: z.some((v) => Math.abs(v) > 2),
    };
  }

  function forecast(input, readings = {}, method = 'GP') {
    fields(input, ['fasting', 'age', 'bmi', 'a1c']);
    fields(readings, ['30', '60', '90']);
    if (!['G', 'GP'].includes(method)) throw new RangeError('method');
    for (const key of ['fasting', 'age', 'bmi']) if (!valid(key, input[key])) throw new RangeError(key);
    if (input.a1c !== undefined && !valid('a1c', input.a1c)) throw new RangeError('a1c');
    if (!Object.values(readings).every((v) => valid('glucose', v))) throw new RangeError('early glucose');
    const { fasting, age, bmi, a1c } = input,
      raw = [fasting, age, bmi, a1c];
    const nets = {};
    for (const [name, m] of Object.entries(P.models))
      if (m.n < 4 || a1c !== undefined) nets[name] = survey(raw, name);
    const prior = nets.body_net.mid;
    const q = posterior(D.joint[method], [fasting, prior], readings);
    const last = q.seen.at(-1);
    return {
      ...q,
      method,
      nets,
      input: { ...input },
      readings: { ...readings },
      prior,
      midpoint: last ? (fasting + readings[last]) / 2 : null,
    };
  }

  function compare(f, endpoint) {
    if (!valid('glucose', endpoint)) throw new RangeError('end assay');
    const err = (n) => (n === null ? null : n - endpoint);
    return {
      endpoint,
      error: err(f.point[3]),
      before: err(f.original[3]),
      prior: err(f.prior),
      midpoint: err(f.midpoint),
      within: endpoint >= f.lo[3] && endpoint <= f.hi[3],
    };
  }

  // Hold the forecast's endpoint and every observed value fixed. Vary
  // an unmeasured intermediate knot using the remaining covariance.
  // This is a sensitivity path, never a urine quantile.
  function alternate(f, pivot, amount) {
    if (!Number.isFinite(amount) || Math.abs(amount) > 2) throw new RangeError('deviation');
    const a = f.point.slice(),
      c = f.cov;
    if (pivot === null && amount === 0) return a;
    if (!f.hidden.includes(pivot) || pivot === 120) throw new RangeError('hidden interior time');
    const i = clock.indexOf(pivot);
    const projected = (j) => c[j][i] - (c[j][3] * c[3][i]) / c[3][3];
    const sd = Math.sqrt(projected(i));
    for (let j = 0; j < 3; j++)
      if (f.hidden.includes(clock[j])) a[j] = Math.max(0, a[j] + (amount * projected(j)) / sd);
    return a;
  }

  function simulate(f, { pivot = null, amount = 0, renal = {} } = {}) {
    fields(renal, Object.keys(M.profile));
    const values = alternate(f, pivot, amount),
      fg = f.input.fasting;
    const collect = (v) =>
      C.collect([[0, fg], ...clock.map((t, j) => [t, v[j]])], { ...M.profile, ...renal, initial: 0 });
    const center = collect(f.point);
    const active = amount === 0 ? center : collect(values);
    return {
      f,
      values,
      pivot,
      amount,
      center,
      extreme: values.some((x) => !valid('glucose', x)),
      ...M.timeline(active),
    };
  }

  function csv(run, endpoint = null) {
    if (endpoint !== null) compare(run.f, endpoint);
    const { f, active, center, settings: s, amount, pivot } = run;
    const rows = [
      [
        'case',
        'method',
        'observed_min',
        'minute',
        'used_mg_dl',
        'scored_only_mg_dl',
        'observed_or_fitted_mg_dl',
        'pointwise_lo_mg_dl',
        'pointwise_hi_mg_dl',
        'pivot_min',
        'offset_sd',
        'simulated_mg_dl',
        'filtration_ml_min',
        'threshold_mg_dl',
        'trace_pct',
        'delay_min',
        'urine_ml_min',
        'filtered_mg_min',
        'returned_mg_min',
        'excreted_mg_min',
        'in_transit_mg',
        'bladder_ml',
        'bladder_mg',
        'bladder_mg_dl',
        'bladder_pct_wv',
        'center_bladder_mg',
        'survey_median_mg_dl',
        'before_mg_dl',
        'updated_mg_dl',
        'midpoint_mg_dl',
        'age_yr',
        'bmi_kg_m2',
        'hba1c_pct_comparison_only',
      ],
    ];
    for (let t = 0; t <= 120; t++) {
      const p = M.at(run, t),
        i = clock.indexOf(t),
        hidden = f.hidden.includes(t),
        sample = p.solute[0];
      rows.push([
        '75g_forecast',
        f.method,
        f.mask,
        t,
        t === 0 ? f.input.fasting : (f.readings[t] ?? ''),
        t === 120 ? (endpoint ?? '') : '',
        center.g[t],
        hidden ? f.lo[i] : '',
        hidden ? f.hi[i] : '',
        pivot ?? '',
        amount,
        p.g,
        s.filtration,
        s.threshold,
        s.trace,
        s.delay,
        s.background,
        p.filtered,
        p.returned,
        p.rate,
        p.moving.mg,
        p.stock.ml,
        p.stock.mg,
        sample ?? '',
        sample === null ? '' : sample / 1000,
        center.mass[t],
        f.prior,
        f.original[3],
        f.point[3],
        f.midpoint ?? '',
        f.input.age,
        f.input.bmi,
        f.input.a1c ?? '',
      ]);
    }
    return rows.map((v) => v.join(',')).join('\r\n') + '\r\n';
  }

  function request(text) {
    const line = String(text)
      .normalize('NFKC')
      .toLowerCase()
      .trim()
      .replace(/[?!。]+$/, '');
    const hit = line.match(
      /^(?:(?:75\s*g\s*)?(?:혈당\s*)?부하\s*예측|ogtt\s*(?:forecast|예측)|75\s*g\s*forecast)(?:\s+(.+))?$/,
    );
    if (!hit) return null;
    const arg = hit[1]?.trim();
    if (!arg || /^(?:실험|보기|보여\s*줘|open)$/.test(arg)) return { tab: 4 };
    if (/^(?:검증|연구|study|evidence)$/.test(arg)) return { tab: 4, page: 'accuracy' };
    const parts = arg
      .replace(/(\d)\s*(분|min|m)\s*[:=]?\s*/g, '$1m ')
      .trim()
      .split(/(?:\s*,\s*|\s+)/);
    const isNumber = (v) => /^\d{1,3}(?:\.\d{1,3})?$/.test(v);
    const fail = { invalid: true };
    if (parts.length < 3 || !parts.slice(0, 3).every(isNumber)) return fail;
    const [fasting, age, bmi] = parts.splice(0, 3).map(Number);
    const input = { fasting, age, bmi },
      readings = {};
    if (parts.length && isNumber(parts[0])) input.a1c = Number(parts.shift());
    let endpoint = null;
    while (parts.length) {
      const time = parts.shift(),
        v = parts.shift();
      if (!/^(30|60|90|120)m$/.test(time) || !isNumber(v)) return fail;
      const t = Number(time.slice(0, -1));
      if (t === 120) {
        if (endpoint !== null || !valid('glucose', Number(v))) return fail;
        endpoint = Number(v);
      } else {
        if (Object.hasOwn(readings, t)) return fail;
        readings[t] = Number(v);
      }
    }
    try {
      forecast(input, readings);
    } catch {
      return fail;
    }
    return { tab: 4, test: { input, readings, endpoint } };
  }

  S.LoadForecast = Object.freeze({
    valid,
    range,
    body,
    survey,
    forecast,
    compare,
    alternate,
    simulate,
    csv,
    request,
  });
})(globalThis.HWMStudio);
