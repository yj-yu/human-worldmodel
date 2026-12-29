/* MSC motor orders. Local experiment time is in tenths of seconds. A
 * command is an instruction interval, not a measurement of actual movement. */
(function (S) {
  'use strict';
  const D = S.MotorSequenceData,
    g = D.summary,
    T = D.training,
    prior = S.MotorTime;
  const N = g.frames,
    step = 22,
    end = N * step;
  const actions = [0, 1, 2, 3, 4, 5],
    channels = [0, 1, 1, 2, 2, 3],
    swap = [0, 2, 1, 4, 3, 5];
  const codes = ['Rest', ...g.cueOrder],
    methods = ['learned', 'fixed', 'current', 'pooled', 'frozen'];
  const history = new Map(T.histories),
    mod = 6 ** T.window;
  const matrix = Array.from({ length: T.cross.length }, (_, j) =>
    T.gram.slice((j * (j + 1)) / 2, ((j + 1) * (j + 2)) / 2),
  );
  const penalties = prior.penalties;
  function train(lambda) {
    if (!penalties.includes(lambda)) throw RangeError('Unsupported penalty');
    return prior.ridge({ gram: matrix, cross: T.cross }, lambda);
  }
  // Enforce opposite left and right hand coefficients. Project the
  // pooled normal equations onto one signed input at each lag. No
  // observation or person is read during a local refit.
  function handFilter(lambda) {
    if (!penalties.includes(lambda)) throw RangeError('Unsupported penalty');
    const basis = [
      [[0, 1]],
      ...Array.from({ length: T.window }, (_, j) => [
        [1 + 5 * j, 1],
        [2 + 5 * j, -1],
      ]),
    ];
    const row = (i, j) => matrix[Math.max(i, j)][Math.min(i, j)];
    const gram = basis.map((r) =>
      basis.map((c) => r.reduce((t, [i, a]) => t + c.reduce((v, [j, b]) => v + a * b * row(i, j), 0), 0)),
    );
    const cross = basis.map((r) =>
      T.cross[0].map((_, k) => r.reduce((t, [i, a]) => t + a * T.cross[i][k], 0)),
    );
    return prior.ridge({ gram, cross }, lambda).map((r) => r[0] - r[1]);
  }
  function signed(blocks, filter) {
    const input = commands(blocks);
    return input.map((_, i) => {
      let y = filter[0];
      for (let j = 0; j < T.window && j <= i; j++) {
        const k = input[i - j];
        if (k === 1) y += filter[j + 1];
        if (k === 2) y -= filter[j + 1];
      }
      return y;
    });
  }
  function decode(bytes) {
    if (bytes.byteLength !== N * D.columns * 2) throw RangeError('Incomplete motor series');
    const a = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return Array.from({ length: N }, (_, at) => {
      const offset = at * D.columns * 2,
        n = a.getInt16(offset, true);
      const row = Array.from(
        { length: D.columns - 1 },
        (_, i) => a.getInt16(offset + 2 * (i + 1), true) / D.scale,
      );
      if (!n && !row.some(Boolean)) return null;
      if (!Number.isInteger(n) || n < D.minimum || n > g.sample.people) throw Error('Invalid motor support');
      const observed = row.slice(0, 7),
        q1 = row.slice(7, 10),
        q3 = row.slice(10, 13);
      for (let i = 0; i < 3; i++)
        if (q1[i] > observed[i + 4] || q3[i] < observed[i + 4]) throw Error('Invalid quartile');
      return { n, observed, q1, q3, learned: row.slice(13, 20), fixed: row.slice(20, 27) };
    });
  }
  const cache = new Map();
  function series(index) {
    if (!cache.has(index))
      cache.set(
        index,
        S.NeuroMRI.unpack(D.schedules[index].signals)
          .then(decode)
          .catch((e) => {
            cache.delete(index);
            throw e;
          }),
      );
    return cache.get(index);
  }
  function preset(index) {
    return D.schedules[index].blocks.map(([start, length, code]) => [start * step, length * step, code]);
  }
  function mirror(blocks) {
    return blocks.map(([a, n, k]) => [a, n, swap[k]]);
  }
  function at(blocks, t) {
    return blocks.find(([a, n]) => a <= t && t < a + n);
  }
  function commands(blocks) {
    return Array.from({ length: N }, (_, i) => at(blocks, step * i)?.[2] ?? 0);
  }
  function motion(blocks, t) {
    const block = at(blocks, t);
    const index = blocks.indexOf(block);
    if (!block || !block[2]) return { index, code: 0, count: 0, phase: 0 };
    const local = t - block[0] - step;
    if (local < 0) return { index, code: block[2], count: 0, phase: 0 };
    return { index, code: block[2], count: Math.floor(local / 11) + 1, phase: (local % 11) / 11 };
  }
  function clock(t) {
    const q = Math.max(0, Math.round(t));
    return (
      [Math.floor(q / 600), Math.floor(q / 10) % 60].map((x) => String(x).padStart(2, '0')).join(':') +
      '.' +
      (q % 10)
    );
  }
  function parse(text) {
    let s = text.normalize('NFKC').toLowerCase().trim();
    if (!s || s.length > 1000) return { error: 'syntax' };
    const blocks = [];
    let elapsed = 0;
    const pattern =
      /^(왼\s*손(?:가락)?|오른\s*손(?:가락)?|왼\s*발(?:가락)?|오른\s*발(?:가락)?|혀|쉬기|휴식|(?:left|right)[\s-]*(?:hand|foot|toes|fingers)|tongue|rest|pause)(?:을|를|으로)?\s*(?:쥐기|펴기|움직이기|for\s*)?\s*(\d+(?:\.\d+)?)\s*(초|번|회|seconds?|secs?|s|reps?|times?)(?![a-z])/u;
    while (s.length) {
      const hit = pattern.exec(s);
      if (!hit) return { error: 'syntax' };
      const [word, label, number, unit] = hit;
      const k = /^(휴식|쉬기|rest|pause)/u.test(label)
        ? 0
        : /^(혀|tongue)/u.test(label)
          ? 5
          : (/손|hand|fingers/u.test(label) ? 1 : 3) + Number(/^(오른|right)/u.test(label));
      const reps = /^(회|번|times?|reps?)$/u.test(unit);
      const value = Number(number);
      if (reps && (!k || !Number.isInteger(value) || value < 1)) return { error: 'count' };
      const n = reps ? step + 11 * value : 10 * value;
      if (!Number.isSafeInteger(n) || n < (k ? step + 1 : 1)) return { error: 'short' };
      if (elapsed + n > end) return { error: 'span' };
      blocks.push([elapsed, n, k]);
      elapsed += n;
      s = s
        .slice(word.length)
        .replace(/^[\s,，.·+→;]+/u, '')
        .replace(/^(?:후|다음|그리고|이후|then|and)\s+/u, '');
    }
    return { blocks, end: elapsed };
  }
  function describe(blocks, names, suffix) {
    const parts = [];
    let elapsed = 0;
    function write(k, n) {
      parts.push(names[k] + ' ' + n / 10 + suffix);
    }
    for (const [a, n, k] of blocks) {
      if (a > elapsed) write(0, a - elapsed);
      write(k, n);
      elapsed = a + n;
    }
    return parts.join(', ');
  }
  function contrasts(y) {
    const [l, r, a, b] = y;
    return [...y, (l + r - a - b) / 2, l - r, a - b];
  }
  function support(sequence) {
    let code = 0;
    return sequence.map((k) => {
      code = (6 * code + k) % mod;
      return history.get(code) ?? 0;
    });
  }
  // Old study intervals are 25 tenths. Query the instruction at the actual
  // lag time. A tongue instruction and its 35 s tail cannot be scored.
  function frozen(blocks) {
    const b = prior.D.weights.learned;
    return Array.from({ length: N }, (_, i) => {
      const t = step * i;
      if (blocks.some(([a, n, c]) => c === 5 && t >= a && t < a + n + 350)) return null;
      const row = b[0].slice();
      for (let j = 0; j < 10; j++) {
        const k = at(blocks, t - 25 * j)?.[2] || 0;
        if (!k || k > 4) continue;
        const w = b[3 * j + channels[k]];
        for (let m = 0; m < 4; m++) row[m] += w[m];
      }
      return contrasts(row);
    });
  }
  function run(blocks, method, beta) {
    if (!methods.includes(method)) throw Error('Unknown motor filter');
    if (method === 'frozen') return frozen(blocks);
    const input = commands(blocks),
      b = method === 'learned' && beta ? beta : T.weights[method],
      span = method === 'fixed' ? T.kernel.length : method === 'current' ? 1 : T.window;
    return input.map((_, i) => {
      const y = b[0].slice();
      for (let j = 0; j < span && j <= i; j++) {
        const k = input[i - j];
        if (!k) continue;
        const w = b[method === 'learned' ? 5 * j + k : method === 'pooled' ? 3 * j + channels[k] : k],
          gain = method === 'fixed' ? T.kernel[j] : 1;
        for (let m = 0; m < 4; m++) y[m] += gain * w[m];
      }
      return contrasts(y);
    });
  }
  S.MotorSequence = Object.freeze({
    D,
    g,
    T,
    N,
    step,
    end,
    train,
    handFilter,
    signed,
    penalties,
    methods,
    actions,
    codes,
    clock,
    decode,
    series,
    preset,
    mirror,
    at,
    commands,
    motion,
    parse,
    describe,
    contrasts,
    support,
    run,
  });
})(globalThis.HWMStudio);
