/* One local sensor stream. Units and update order match learning/observer.py.
 * Incoming measurements affect only the next state, never the issued prior.
 * No DOM, simulator or participant history in this module. */
(function (S) {
  'use strict';
  const CENTER = [100, 75],
    SCALE = [20, 15],
    UNIT = [50, 20, 25],
    H = 24;
  const rate = [5 / 15, 5 / 45, 5 / 105],
    keep = rate.map((k) => Math.exp(-k)),
    blend = 1 - Math.exp(-0.25);
  const zero = (n) => new Float64Array(n);
  function blank() {
    return {
      pool: zero(9),
      response: zero(9),
      activity: zero(6),
      last: [0, 0],
      slow: [0, 0],
      age: [24, 24],
      hidden: [zero(H), zero(H)],
    };
  }
  // Convert the decimal release to float32 parameters once. All sums
  // use double precision. The two members have separate hidden states.
  function projection(w, field, suffix = '') {
    const rows = w[field + '.weight' + suffix].map((row) => Float32Array.from(row));
    const bias = Float32Array.from(w[field + '.bias' + suffix]);
    return (x) => {
      const out = zero(rows.length);
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        let dot = 0;
        for (let j = 0; j < row.length; j++) dot += x[j] * row[j];
        out[i] = dot + bias[i];
      }
      return out;
    };
  }
  function cell(w, name) {
    const feature = projection(w, name, '_ih'),
      memory = projection(w, name, '_hh');
    return (x, h) => {
      const a = feature(x),
        b = memory(h),
        n = zero(H);
      for (let i = 0; i < H; i++) {
        const r = 1 / (1 + Math.exp(-a[i] - b[i]));
        const z = 1 / (1 + Math.exp(-a[i + H] - b[i + H]));
        const u = Math.tanh(a[i + 2 * H] + r * b[i + 2 * H]);
        n[i] = u + z * (h[i] - u);
      }
      return n;
    };
  }
  function compile(weights) {
    const members = weights.map((w) => ({
      drive: cell(w, 'drive'),
      update: cell(w, 'update'),
      read: projection(w, 'read'),
    }));
    return (...args) => transition(members, ...args);
  }
  let population;
  function advance(...args) {
    population ??= compile(JSON.parse(S.ArrivalData.weights).net);
    return population(...args);
  }
  const limit = 1024 * 1024,
    trusted = new WeakSet();
  function validate(ok) {
    if (!ok) throw new RangeError('dynamics_model');
  }
  function fields(obj, names) {
    validate(
      obj &&
        typeof obj === 'object' &&
        !Array.isArray(obj) &&
        Object.keys(obj).length === names.length &&
        names.every((k) => Object.hasOwn(obj, k)),
    );
  }
  function tensor(row, n, cols = 0) {
    validate(Array.isArray(row) && row.length === n);
    if (cols) for (const v of row) tensor(v, cols);
    else validate(row.every((v) => Number.isFinite(v) && Math.abs(v) <= 100));
  }
  function checkNet(net) {
    const dims = { 'read.weight': [4, H], 'read.bias': [4] };
    for (const [name, width] of [
      ['drive', 34],
      ['update', 6],
    ]) {
      for (const [suffix, n] of [
        ['ih', width],
        ['hh', H],
      ]) {
        dims[name + '.weight_' + suffix] = [3 * H, n];
        dims[name + '.bias_' + suffix] = [3 * H];
      }
    }
    fields(net, Object.keys(dims));
    for (const [key, shape] of Object.entries(dims)) tensor(net[key], ...shape);
  }
  async function load(text) {
    validate(typeof text === 'string' && text.length <= limit);
    const bytes = new TextEncoder().encode(text);
    validate(bytes.length <= limit);
    const value = JSON.parse(text);
    fields(value, ['format', 'source', 'net']);
    // All valid strings are fixed labels without colons. Reject duplicate
    // object keys, which JSON.parse alone would silently collapse.
    validate(text.split(':').length === 1 + 3 + 2 * 10);
    validate(value.format === 'hwm.dynamics/1' && ['synthetic', 'local'].includes(value.source));
    validate(Array.isArray(value.net) && value.net.length === 2);
    for (const net of value.net) checkNet(net);
    if (!globalThis.crypto?.subtle) throw new RangeError('dynamics_context');
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    const pin = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
    const model = Object.freeze({ advance: compile(value.net), pin, source: value.source });
    trusted.add(model);
    return model;
  }
  function transition(members, state, minute, grams, activity, known, observation) {
    const angle = (2 * Math.PI * (((minute % 1440) + 1440) % 1440)) / 1440,
      pool = zero(9),
      response = zero(9);
    const amounts = UNIT.map((u, i) => grams[i] / u);
    const x = [Math.sin(angle), Math.cos(angle), ...amounts];
    for (let k = 0; k < 3; k++) {
      for (let j = 0; j < 3; j++) {
        const i = 3 * k + j,
          steady = amounts[j] / rate[k],
          delta = state.pool[i] - steady;
        pool[i] = steady + keep[k] * delta;
        response[i] = steady + keep[k] * (state.response[i] - steady + rate[k] * delta);
        x.push(Math.E * response[i]);
      }
    }
    const recent = state.activity.map((v, i) => v + blend * (activity[i] - v));
    x.push(
      ...activity,
      ...recent,
      +known[0],
      +known[1],
      ...state.last,
      ...state.slow,
      state.age[0] / 24,
      state.age[1] / 24,
    );
    const last = state.last.slice(),
      slow = state.slow.slice(),
      age = state.age.map((v) => Math.min(24, v + 1));
    const seen = CENTER.map((c, i) => {
      if (observation?.[i] == null) return 0;
      const y = (observation[i] - c) / SCALE[i];
      last[i] = y;
      slow[i] = 0.98 * slow[i] + 0.02 * Math.max(-3, Math.min(3, y));
      age[i] = 0;
      return 1;
    });
    const mu = CENTER.slice(),
      radius = [0, 0];
    const hidden = members.map((net, index) => {
      const prior = net.drive(x, state.hidden[index]),
        output = net.read(prior);
      const errors = mu.map((_, j) => {
        const y = state.last[j] + output[j];
        mu[j] += 0.5 * y * SCALE[j];
        const logScale = output[j + 2];
        const b = 0.05 + Math.max(0, logScale) + Math.log1p(Math.exp(-Math.abs(logScale)));
        radius[j] += 0.5 * b * SCALE[j] * Math.LN10;
        return seen[j] ? last[j] - y : 0;
      });
      return seen[0] || seen[1] ? net.update([...errors, ...errors.map(Math.abs), ...seen], prior) : prior;
    });
    return {
      state: { pool, response, activity: recent, last, slow, age, hidden },
      glucose: mu[0],
      pulse: mu[1],
      glucose_radius: radius[0],
      pulse_radius: radius[1],
    };
  }
  S.SensorStep = Object.freeze({ blank, advance, load, limit, isLocal: (model) => trusted.has(model) });
})(globalThis.HWMStudio);
