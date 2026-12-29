/* Refit the four lagged outputs from first-visit sufficient statistics.
 * BOLD and the study clock are independent of the everyday physiology model. */
(function (S) {
  'use strict';
  const D = S.MotorTimeData,
    g = D.summary,
    N = g.frames,
    dt = g.tr;
  const cues = Object.freeze(D.indicators.map((row) => row.indexOf(1) + 1));
  const methods = ['current', 'fixed', 'learned'];
  const penalties = Object.freeze([1, 3, 10, 30, 100, 300]);
  const limit = (at) => Math.max(0, Math.min(N - 1, Math.round(at)));
  function clock(at) {
    const s = at * dt;
    return (
      String(Math.floor(s / 60)).padStart(2, '0') +
      ':' +
      String(Math.floor(s % 60)).padStart(2, '0') +
      (s % 1 ? '.5' : '.0')
    );
  }
  // Cholesky on the 31-column pooled training system. The first column
  // is the intercept. Never penalize it or use a held-out visit here.
  function train(lambda) {
    if (!penalties.includes(lambda)) throw Error('Unsupported penalty');
    return ridge(D.training, lambda);
  }
  function ridge({ gram, cross }, lambda) {
    const n = cross.length;
    if (!Number.isFinite(lambda) || lambda < 0 || gram.length !== n ||
      cross.some(row => row.length !== 4) || gram.some((row,i) => row.length <= i))
      throw Error('Invalid ridge system');
    const L = Array.from({ length: n }, () => new Float64Array(n));
    const out = cross.map((row) => row.slice());
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let v = gram[i][j] + (i === j && i ? lambda : 0);
        for (let k = 0; k < j; k++) v -= L[i][k] * L[j][k];
        if (i === j && !(v > 0)) throw Error('Invalid pooled data');
        L[i][j] = i === j ? Math.sqrt(v) : v / L[j][j];
      }
      for (let m = 0; m < 4; m++) {
        let v = out[i][m];
        for (let k = 0; k < i; k++) v -= L[i][k] * out[k][m];
        out[i][m] = v / L[i][i];
      }
    }
    for (let i = n - 1; i >= 0; i--)
      for (let m = 0; m < 4; m++) {
        let v = out[i][m];
        for (let k = i + 1; k < n; k++) v -= L[k][i] * out[k][m];
        out[i][m] = v / L[i][i];
      }
    return out;
  }
  function memory(method) {
    return method === 'current' ? 1 : method === 'fixed' ? D.kernel.length : g.lagCount;
  }
  function coefficients(method, beta) {
    return method === 'learned' ? beta || D.weights.learned : D.weights[method];
  }
  function tap(weights, method, j, c) {
    return { w: weights[method === 'learned' ? 3 * j + c : c], k: method === 'fixed' ? D.kernel[j] : 1 };
  }
  function series(sequence, method, beta) {
    if (!methods.includes(method) || sequence.length !== N) throw Error('Invalid cue series');
    const weights = coefficients(method, beta);
    const span = memory(method);
    return Array.from(sequence, (_, i) => {
      const out = weights[0].slice();
      for (let j = 0; j < span && i >= j; j++) {
        const c = sequence[i - j];
        if (!c) continue;
        const { w, k } = tap(weights, method, j, c);
        for (let m = 0; m < 4; m++) out[m] += k * w[m];
      }
      const hand = (out[0] + out[1]) / 2,
        foot = (out[2] + out[3]) / 2;
      return [...out, hand, foot, hand - foot];
    });
  }
  function rest(method, beta) {
    const base = coefficients(method, beta)[0];
    return (base[0] + base[1]) / 2 - (base[2] + base[3]) / 2;
  }
  // The timeline slider always covers the entire experiment. For short
  // edits include the haemodynamic tail, and expand to follow the cursor.
  function frames({ edit, compact, sequence, at }) {
    if (!edit || !compact) return N;
    const stop = Math.max(sequence.lastIndexOf(1), sequence.lastIndexOf(2), sequence.lastIndexOf(3)) + 1;
    return Math.min(N, Math.max(36, Math.ceil(Math.max(stop + 14, at + 1) / 12) * 12));
  }
  function change(seq, at, action, length) {
    if (!Number.isInteger(at) || at < 0 || !Number.isInteger(length) || length < 1 || at + length > N)
      return null;
    if (![0, 1, 2, 3].includes(action)) return null;
    const next = seq.slice();
    next.fill(action, at, at + length);
    return next;
  }
  // A deliberately small duration grammar. Reject the whole edit on a
  // partial match, impossible timing, unknown action, or excess length.
  function parse(text) {
    let input = text.normalize('NFKC').toLowerCase().trim();
    if (!input || input.length > 700) return { error: 'syntax' };
    const sequence = Array(N).fill(0);
    let at = 0;
    const pattern =
      /^(손가락|발가락|발|입술|휴식|쉬기|finger(?:s| tapping)?|foot|feet|lips?|rest|pause)(?:을|를|으로)?\s*(?:for\s*)?(\d+(?:\.\d+)?)\s*(초|seconds?|secs?|s)(?:간|동안)?/u;
    while (input.length) {
      const hit = input.match(pattern);
      if (!hit) return { error: 'syntax' };
      const token = hit[1],
        steps = Number(hit[2]) / dt;
      if (!Number.isInteger(steps) || steps < 1) return { error: 'step' };
      if (at + steps > N) return { error: 'span' };
      const action = /^(손가락|finger)/u.test(token)
        ? 1
        : /^(발|foot|feet)/u.test(token)
          ? 2
          : /^(입술|lip)/u.test(token)
            ? 3
            : 0;
      sequence.fill(action, at, at + steps);
      at += steps;
      input = input
        .slice(hit[0].length)
        .replace(/^[\s,，.·+→;]+/u, '')
        .replace(/^(?:그리고|다음|이후|then|and)\s+/u, '');
    }
    return { sequence, end: at };
  }
  function blocks(sequence) {
    const rows = [];
    for (let at = 0; at < sequence.length; ) {
      let end = at + 1;
      while (end < sequence.length && sequence[end] === sequence[at]) end++;
      rows.push({ cue: sequence[at], start: at, end });
      at = end;
    }
    return rows;
  }
  let ready;
  async function fields() {
    if (!ready)
      ready = Promise.all([
        S.MotorMaps.load(),
        ...S.MotorTimePixels.map(async (item) => {
          const [values, counts] = await Promise.all([item.values, item.counts].map(S.NeuroMRI.unpack));
          return { values: new Int8Array(values.buffer, values.byteOffset, values.byteLength), counts };
        }),
      ])
        .then(([d, ...visits]) => unpack(d, visits))
        .catch((e) => {
          ready = null;
          throw e;
        });
    return ready;
  }
  function unpack(d, visits) {
    const site = [],
      byId = new Map();
    for (let k = 0; k < 4; k++) {
      const q = d.tasks[k],
        before = site.length;
      for (let j = 0; j < q.ids.length; j++) {
        const id = q.ids[j];
        if (q.value[id] < 200) continue;
        if (byId.has(id)) throw Error('Overlapping movement regions');
        byId.set(id, site.length);
        site.push({ id, group: k, xyz: q.xyz.subarray(j * 3, j * 3 + 3) });
      }
      if (site.length - before !== g.sites[k]) throw Error('Mismatched IBC basis');
    }
    for (const v of visits)
      if (v.values.length !== site.length * N || v.counts.length * 2 !== v.values.length)
        throw Error('Mismatched time series');
    return { site, byId, visits };
  }
  function sample(data, visit, at, index) {
    const v = data.visits[visit],
      i = at * data.site.length + index;
    const level = v.values[i],
      n = (v.counts[i >> 1] >> ((i & 1) * 4)) & 15;
    return { value: level === -128 ? null : level / 50, n };
  }
  S.MotorTime = Object.freeze({
    D,
    g,
    N,
    dt,
    cues,
    methods,
    penalties,
    limit,
    clock,
    train,
    ridge,
    series,
    tap,
    memory,
    coefficients,
    rest,
    frames,
    change,
    parse,
    blocks,
    fields,
    unpack,
    sample,
  });
})(globalThis.HWMStudio);
