/* Replay paired sensors in arrival order, independent of the visible world.
 * Local sufficient statistics only. One ridge model per channel and horizon.
 * No persistent state, training on predictions, or calendar dates.
 * See REPLAY_PROTOCOL.md and the independent NumPy implementation.
 */
(function (S) {
  'use strict';
  const R = S.Rollout;
  const { center, scale } = S.RolloutData.model;
  const STEP = 5,
    STRIDE = 30,
    MAX_DAYS = 31,
    MAX_MINUTES = MAX_DAYS * 1440,
    MAX_BYTES = 512 * 1024;
  const CSV = 'end_min,available_min,glucose_mg_dl,pulse_bpm';
  const channels = [0, 1],
    N = 6,
    PENALTY = 32;
  const span = (n, fn) => Array.from({ length: n }, (_, j) => fn(j));
  const check = (ok, code) => {
    if (!ok) throw new RangeError(code);
  };
  const clock = (value) => ((value % 1440) + 1440) % 1440;
  const clip = (v, r = 2) => Math.min(r, Math.max(-r, v));
  const checkTime = (v) => Number.isSafeInteger(v) && v <= 0 && v > -MAX_MINUTES;
  const valid = (v, k) => v === null || (Number.isFinite(v) && v >= (k ? 35 : 40) && v <= (k ? 220 : 400));
  const int = (s) => {
    check(/^(?:0|-[1-9]\d*)$/.test(s), 'time');
    return Number(s);
  };
  const real = (s) => {
    if (s === '') return null;
    check(/^\d+(?:\.\d+)?$/.test(s), 'bounds');
    return Number(s);
  };
  function sensorRows(rows) {
    check(Array.isArray(rows) && rows.length && rows.length <= (2 * MAX_MINUTES) / STEP, 'rows');
    let start = 0;
    const claimed = new Map();
    const arrivals = [];
    for (const row of rows) {
      check(Array.isArray(row) && row.length === 4, 'rows');
      const [end, received, g, p] = row;
      check(checkTime(end) && end % STEP === 0 && checkTime(received) && received >= end, 'time');
      start = Math.min(start, end - STEP);
      check(valid(g, 0) && valid(p, 1), 'bounds');
      const mask = +(g !== null) + 2 * (p !== null);
      if (!mask) continue;
      const used = claimed.get(end) || 0;
      check(!(used & mask), 'duplicate');
      claimed.set(end, used | mask);
      arrivals.push({ end, received, pair: [g, p] });
    }
    check(start <= -120 && arrivals.length, 'coverage');
    return { start, arrivals: arrivals.sort((a, b) => a.received - b.received || a.end - b.end) };
  }
  function parse(text) {
    check(typeof text === 'string' && text.length <= MAX_BYTES, 'rows');
    const lines = text.trim().split(/\r?\n/);
    check(lines.shift() === CSV, 'header');
    check(lines.length <= (2 * MAX_MINUTES) / STEP, 'rows');
    return sensorRows(
      lines.map((line) => {
        const row = line.split(',').map((x) => x.trim());
        check(row.length === 4, 'rows');
        return [int(row[0]), int(row[1]), real(row[2]), real(row[3])];
      }),
    );
  }
  function template(days = 2) {
    check(Number.isInteger(days) && days > 0 && days <= MAX_DAYS, 'days');
    const rows = span(days * 288, (i) => {
      const end = (i + 1) * STEP - days * 1440;
      return [end, end, '', ''].join(',');
    });
    return [CSV, ...rows, ''].join('\r\n');
  }
  function table() {
    const m = new Float64Array(N * N);
    for (let i = 0; i < N; i++) m[i * N + i] = PENALTY;
    return { m, b: new Float64Array(N), n: 0 };
  }
  function learn(stat, x, z) {
    stat.n++;
    for (let i = 0; i < N; i++) {
      stat.b[i] += x[i] * z;
      for (let j = 0; j <= i; j++) stat.m[i * N + j] += x[i] * x[j];
    }
  }
  // Positive definite at cold start. Copy the lower triangle before factorization.
  function adjust(stat, x) {
    if (!stat.n) return 0;
    const a = stat.m.slice(),
      b = stat.b.slice();
    for (let i = 0; i < N; i++) {
      for (let j = 0; j <= i; j++) {
        const p = i * N + j;
        let v = a[p];
        for (let k = 0; k < j; k++) v -= a[i * N + k] * a[j * N + k];
        a[p] = i === j ? Math.sqrt(v) : v / a[j * N + j];
      }
      for (let k = 0; k < i; k++) b[i] -= b[k] * a[i * N + k];
      b[i] /= a[i * N + i];
    }
    let out = 0;
    for (let i = N - 1; i >= 0; i--) {
      for (let k = i + 1; k < N; k++) b[i] -= b[k] * a[k * N + i];
      b[i] /= a[i * N + i];
      out += b[i] * x[i];
    }
    return clip(out, 1);
  }
  const hidden = Object.freeze({
    meals_known: false,
    dose_known: false,
    activity_known: false,
    sleep_known: false,
  });
  const blank = () => span(R.horizon, () => hidden);
  function statistics() {
    return span(R.horizon, () => channels.map(table));
  }
  function original(history, stamp) {
    return R.forecast(R.prime(stamp, history, blank()), blank(), 'H').values;
  }
  function issue(history, at, stamp, stats, predictor) {
    if (history.at(-1).includes(null)) return { skip: 'last' };
    const valid = channels.map((k) => history.map((row) => row[k]).filter((v) => v !== null));
    if (valid.some((values) => values.length < 18)) return { skip: 'history' };
    const m = valid.map((values) => values.reduce((s, v) => s + v, 0) / values.length),
      last = history.at(-1);
    const phase = (stamp * 2 * Math.PI) / 1440;
    // Always regress the residual of the uncorrected as-issued path.
    const fixed = predictor ? predictor.infer(history, stamp, at) : original(history, stamp);
    const x = fixed.map((pair) =>
      channels.map((k) =>
        [
          1,
          (m[k] - center[k]) / scale[k],
          (last[k] - m[k]) / scale[k],
          (pair[k] - last[k]) / scale[k],
          Math.sin(phase),
          Math.cos(phase),
        ].map((v) => clip(v)),
      ),
    );
    const prior = stats.map((p) => p.map((stat) => stat.n));
    const offset = fixed.map((pair, i) =>
      pair.map((v, k) => {
        const stat = stats[i][k];
        return v + scale[k] * clip(stat.b[0] / stat.m[0], 1);
      }),
    );
    const linear = fixed.map((pair, i) => pair.map((v, k) => v + scale[k] * adjust(stats[i][k], x[i][k])));
    const frame = { at, clock: stamp, history, prior, fixed, linear, offset };
    return { frame, x };
  }
  // Inputs and as-issued predictions have separate lifetimes. A late sample
  // updates only the learner and may inform a later 24-bin history.
  function* replay(source, now, { phase = 0, predictor = null } = {}) {
    check(Number.isInteger(now) && now >= 0 && now < 1440, 'clock');
    check(Number.isInteger(phase) && phase >= 0 && phase < STRIDE, 'phase');
    const { start, arrivals } = source;
    const first = phase + STRIDE * Math.ceil((start + 120 - phase) / STRIDE);
    const stats = statistics(),
      received = new Map(),
      frames = [],
      timeline = [],
      pending = new Map();
    const flow = { issued: 0, history: 0, last: 0, updates: [0, 0], candidates: 0 };
    let p = 0;
    function ingest(through) {
      while (p < arrivals.length && arrivals[p].received <= through) {
        const event = arrivals[p++];
        const actual = received.get(event.end) || { pair: [null, null], times: [null, null] };
        for (const k of channels) {
          const v = event.pair[k];
          if (v === null) continue;
          actual.pair[k] = v;
          actual.times[k] = event.received;
          for (const { i, frame, x } of pending.get(event.end) || []) {
            const z = clip((v - frame.fixed[i][k]) / scale[k]);
            learn(stats[i][k], x[k], z);
            flow.updates[k]++;
          }
        }
        received.set(event.end, actual);
        predictor?.accept(event.end, actual.pair.slice());
        if (!actual.pair.includes(null)) pending.delete(event.end);
      }
    }
    const count = 1 + Math.floor(-first / STRIDE);
    for (let at = first; at <= 0; at += STRIDE) {
      ingest(at);
      flow.candidates++;
      const history = span(24, (i) => received.get(at + (i - 23) * STEP)?.pair.slice() || [null, null]);
      const { frame, x, skip } = issue(history, at, clock(now + at), stats, predictor);
      timeline.push({ at, frame, skip });
      if (skip) flow[skip]++;
      else {
        flow.issued++;
        frames.push(frame);
        for (let i = 0; i < R.horizon; i++) {
          const end = at + (i + 1) * STEP;
          if (end > 0) break;
          if (!pending.has(end)) pending.set(end, []);
          pending.get(end).push({ i, frame, x: x[i] });
        }
      }
      yield flow.candidates / count;
    }
    ingest(0);
    return { frames, timeline, received, flow, start, now };
  }
  function run(source, now, options) {
    const iter = replay(source, now, options);
    let next;
    do {
      next = iter.next();
    } while (!next.done);
    return next.value;
  }
  // Yield a short time slice to the inspector on long records.
  async function runAsync(source, now, { stop = () => false, progress = () => {}, ...options } = {}) {
    const iter = replay(source, now, options);
    let last = performance.now();
    for (;;) {
      if (stop()) return null;
      const next = iter.next();
      if (next.done) return next.value;
      if (performance.now() - last >= 18) {
        progress(next.value);
        await new Promise((resolve) => setTimeout(resolve, 0));
        last = performance.now();
      }
    }
  }
  function evaluations(log, horizon, k, through = 0) {
    const i = horizon / STEP - 1;
    check(channels.includes(k) && Number.isInteger(i) && i >= 0 && i < R.horizon, 'horizon');
    check(Number.isInteger(through) && through <= 0, 'time');
    const rows = [];
    for (const f of log.frames) {
      if (f.at > through) break;
      const end = f.at + horizon,
        actual = log.received.get(end),
        time = actual?.times[k];
      const known = Number.isInteger(time) && time <= through;
      rows.push({
        at: f.at,
        end,
        available: known ? time : null,
        observed: known ? actual.pair[k] : null,
        prior: f.prior[i][k],
        fixed: f.fixed[i][k],
        hold: f.history.at(-1)[k],
        offset: f.offset[i][k],
        linear: f.linear[i][k],
      });
    }
    return rows;
  }
  S.SensorReplay = Object.freeze({
    parse,
    sensorRows,
    template,
    run,
    runAsync,
    evaluations,
    MAX_DAYS,
    MAX_BYTES,
    CSV,
  });
})(globalThis.HWMStudio);
