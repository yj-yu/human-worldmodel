/* Forward pass for the two frozen wrist GRUs. A future input can only be a
 * meal entry. The hidden state advances through unobserved bins without
 * re-labelling model predictions as fresh sensor observations. */
(function (S) {
  'use strict';
  const channels = Object.freeze(['glucose', 'pulse', 'temperature', 'conductance']),
    units = Object.freeze(['mg/dL', 'bpm', '°C', 'µS']),
    skinModes = Object.freeze(['both', 'off', 'temp', 'eda', 'early', 'late']),
    axes = Object.freeze(['carb', 'fat', 'protein']),
    dose = Object.freeze([50, 20, 25]),
    cap = 3,
    center = [110, 75, 32, 0.6],
    scale = [25, 18, 3, 0.8],
    lower = Object.freeze([40, 35, 15, 0]),
    upper = Object.freeze([400, 220, 45, 100]),
    bins = 12,
    step = 5,
    total = 2 * bins,
    hidden = 24,
    width = 18;
  function check(ok, key) {
    if (!ok) throw new RangeError(key);
  }
  const rows = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const same = (a, b) => Array.isArray(a) && a.length === b.length && b.every((x, i) => a[i] === x);
  const valid = (v, i) => Number.isFinite(v) && v >= lower[i] && v <= upper[i];
  const norm = (v, i) => ((i === 3 ? Math.log1p(v) : v) - center[i]) / scale[i];
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  function policy(opts = {}) {
    check(
      opts &&
        typeof opts === 'object' &&
        !Array.isArray(opts) &&
        Object.keys(opts).every((k) => ['skin', 'gap', 'glucose', 'diary'].includes(k)),
      'policy',
    );
    const { skin = 'both', gap = 6, glucose = false, diary = false } = opts;
    const holes = typeof gap === 'boolean' ? (gap ? 6 : 0) : gap;
    check(
      skinModes.includes(skin) &&
        Number.isInteger(holes) &&
        holes >= 0 &&
        holes < bins &&
        typeof glucose === 'boolean' &&
        typeof diary === 'boolean',
      'policy',
    );
    return { skin, gap: holes, glucose, diary };
  }
  function checked(history) {
    check(Array.isArray(history) && history.length === bins, 'rows');
    return rows(bins, (t) => {
      const r = history[t];
      check(Array.isArray(r) && r.length === 4, 'columns');
      return rows(4, (j) => {
        const v = r[j];
        check(v === null || valid(v, j), 'bounds');
        return v;
      });
    });
  }
  function visible(t, j, { glucose, gap, skin }) {
    if (j === 0) return glucose;
    if (j === 1) return t < bins - gap;
    if (skin === 'early') return t < 6;
    if (skin === 'late') return t >= 6;
    return skin === 'both' || skin === (j === 2 ? 'temp' : 'eda');
  }
  function meal(bin) {
    if (bin === null) return [0, 0, 0, 0, 0, 0];
    check(
      bin &&
        typeof bin === 'object' &&
        !Array.isArray(bin) &&
        Object.keys(bin).every((k) => ['meal', 'dose_known', ...axes].includes(k)),
      'diary',
    );
    const { meal: start = false, dose_known: known = true } = bin;
    check(typeof start === 'boolean' && typeof known === 'boolean', 'flag');
    const scaled = axes.map((k, i) => {
      const v = Object.hasOwn(bin, k) ? bin[k] : 0;
      check(Number.isFinite(v) && v >= 0 && (start || !v), 'grams');
      return known ? Math.fround(Math.min(cap, Math.fround(v) / dose[i])) : 0;
    });
    return [+start, ...scaled, 1, +known];
  }
  function encode(history, logs, opts) {
    const chosen = policy(opts),
      readings = checked(history);
    check(Array.isArray(logs) && logs.length === total, 'schedule');
    const last = Array(4).fill(null),
      count = Array(4).fill(0),
      age = Array(4).fill(bins);
    const levels = Array(4).fill(0),
      entries = rows(total, (i) => meal(logs[i]));
    const observed = readings.map((r, t) => r.map((v, j) => (visible(t, j, chosen) ? v : null)));
    const features = rows(total, (t) => {
      const fresh = rows(4, (j) => {
        const v = observed[t]?.[j] ?? null;
        if (v === null) {
          age[j] = Math.min(bins, age[j] + 1);
          return 0;
        }
        last[j] = v;
        count[j]++;
        age[j] = 0;
        levels[j] = Math.fround(norm(Math.fround(v), j));
        return 1;
      });
      return [
        ...levels,
        ...fresh,
        ...age.map((n) => Math.fround(n / bins)),
        ...(chosen.diary ? entries[t] : [0, 0, 0, 0, 0, 0]),
      ];
    });
    return { features, observed, last, count, chosen };
  }
  function checkedMember(record) {
    check(record && record.weights, 'weights');
    const w = record.weights;
    function vector(name, n, m) {
      const v = w[name];
      check(Array.isArray(v) && v.length === n, 'shape');
      return rows(n, (i) => {
        if (!m) {
          check(Number.isFinite(v[i]), 'bias');
          return v[i];
        }
        const r = v[i];
        check(Array.isArray(r) && r.length === m, 'shape');
        return rows(m, (j) => {
          check(Number.isFinite(r[j]), 'matrix');
          return r[j];
        });
      });
    }
    function linear(key, n, m) {
      const suffix = key ? '_' + key + '_l0' : '',
        prefix = key ? 'cell.' : 'output.';
      const W = vector(prefix + 'weight' + suffix, n, m),
        b = vector(prefix + 'bias' + suffix, n);
      return (x) =>
        b.map((v, i) => {
          const r = W[i];
          for (let j = 0; j < m; j++) v += r[j] * x[j];
          return v;
        });
    }
    const input = linear('ih', 3 * hidden, width),
      recur = linear('hh', 3 * hidden, hidden),
      read = linear('', 4, hidden);
    const sigmoid = (x) => 1 / (1 + Math.exp(-clamp(x, -100, 100)));
    return (features) => {
      let h = Array(hidden).fill(0);
      const out = [];
      for (let t = 0; t < total; t++) {
        const x = features[t],
          a = input(x),
          b = recur(h);
        h = h.map((old, j) => {
          const r = sigmoid(a[j] + b[j]),
            z = sigmoid(a[j + hidden] + b[j + hidden]);
          const k = j + 2 * hidden;
          return z * old + (1 - z) * Math.tanh(a[k] + r * b[k]);
        });
        if (t >= bins) out.push(read(h).map((v, j) => v + x[j]));
      }
      return out;
    };
  }
  function create(m) {
    const features = ['level', 'fresh', 'age']
      .flatMap((k) => channels.map((j) => k + '_' + j))
      .concat('meal', axes, 'diary_known', 'dose_known');
    check(
      m &&
        m.history === bins &&
        m.horizon === bins &&
        m.step_min === step &&
        m.hidden === hidden &&
        m.dose_clip === cap &&
        same(m.gate_order, ['reset', 'update', 'candidate']) &&
        same(m.features, features) &&
        same(m.signals, channels) &&
        same(m.center, center) &&
        same(m.scale, scale) &&
        same(m.lower, lower) &&
        same(m.upper, upper) &&
        same(m.units, units) &&
        same(m.transform, ['linear', 'linear', 'linear', 'log1p']) &&
        same(m.nutrient_scales, dose),
      'contract',
    );
    check(
      m.fit?.control === false &&
        m.fit.fold === 5 &&
        m.protocol === m.fit.protocol &&
        Array.isArray(m.fit.members) &&
        same(
          m.fit.members.map((v) => v.seed),
          [1221, 1222],
        ),
      'fit',
    );
    const members = m.fit.members.map(checkedMember);
    return function predict(history, logs, opts) {
      const { features, observed, last, count, chosen } = encode(history, logs, opts);
      const [a, b] = members.map((run) => run(features));
      const clipped = rows(bins, () => Array(4).fill(false));
      const values = rows(bins, (t) =>
        rows(4, (j) => {
          const scaled = (a[t][j] + b[t][j]) / 2;
          check(Number.isFinite(scaled), 'forecast');
          const safe = clamp(scaled, norm(lower[j], j), norm(upper[j], j));
          clipped[t][j] = safe !== scaled;
          const v = safe * scale[j] + center[j];
          return clamp(j === 3 ? Math.expm1(v) : v, lower[j], upper[j]);
        }),
      );
      return { values, clipped, observed, last, count, chosen };
    };
  }
  S.WristModel = Object.freeze({
    create,
    encode,
    policy,
    checked,
    valid,
    visible,
    channels,
    units,
    lower,
    upper,
    step,
    bins,
    skinModes,
    axes,
    dose,
    cap,
  });
})(globalThis.HWMStudio);
