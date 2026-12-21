/* Paired visit model. Scalar Gaussian updates let either channel arrive
 * first without treating a forecast as a new observation. */
(function (S) {
  'use strict';
  const source = S.PriorData.fit;
  const ivTimes = source.iv_min.slice(),
    oralTimes = source.oral_min.slice();
  const history = {
    oral: [],
    fasting: [2, 3],
    prior: [2, 3, 4, 5, 6, 7],
    iv_insulin: [2, 3, 5, 7],
    iv_glucose: [2, 3, 4, 6],
    early: [2, 3, 4, 5],
    late: [2, 3, 6, 7],
    average: [2, 3, 4, 5],
  };
  const limits = [
      [20, 650],
      [0, 5000],
    ],
    z80 = 1.2815515655446004;
  const copy = (rows) => rows.map((r) => r.slice());
  const defaults = () => ({ iv: copy(source.marginal_medians.iv), oral: copy(source.marginal_medians.oral) });
  const valid = (x, j) => Number.isFinite(x) && x >= limits[j][0] && x <= limits[j][1];
  const check = (row, masked = false) => {
    if (!Array.isArray(row) || row.length !== 2 || !row.every((x, j) => (masked && x === null) || valid(x, j)))
      throw new RangeError('Assay');
    return [row[0], row[1] === null ? null : Math.log1p(row[1])];
  };
  function ivState(iv) {
    if (!Array.isArray(iv) || iv.length !== ivTimes.length) throw new RangeError('IV clock');
    const rows = iv.map((row) => check(row));
    const base = [0, 1].map((j) => (rows[0][j] + rows[1][j] + rows[2][j]) / 3);
    function mean(first, last) {
      return [0, 1].map((j) => {
        let area = 0;
        for (let i = first + 1; i <= last; i++)
          area += (ivTimes[i] - ivTimes[i - 1]) * ((rows[i][j] + rows[i - 1][j]) / 2 - base[j]);
        return area / (ivTimes[last] - ivTimes[first]);
      });
    }
    const middle = ivTimes.indexOf(10);
    return [...base, ...mean(3, middle), ...mean(middle, ivTimes.length - 1)];
  }
  // Copy only assays disclosed at this issue. Null is a hidden measurement.
  function prefix(rows, cut, mask) {
    if (!Number.isInteger(cut) || cut < 0 || cut > 3 || rows.length <= cut) throw new RangeError('Oral clock');
    return Array.from({ length: cut + 1 }, (_, k) => {
      const row = [0, 1].map((j) => (k === 0 || !mask || mask[k]?.[j] ? rows[k][j] : null));
      check(row, k > 0);
      return row;
    });
  }
  function setup(method, fit) {
    const keys = history[method];
    if (!Object.hasOwn(history, method) || fit.mean.length !== 16 || fit.cov.length !== 16)
      throw new RangeError('Prior fit');
    const mu = fit.mean.slice(),
      c = copy(fit.cov);
    if (method === 'average') {
      // Mean over 2–30. Transform before inflating the diagonal.
      const combine = (r) => (2 * r[0] + 5 * r[1]) / 7;
      for (const a of [4, 5]) {
        mu[a] = combine([mu[a], mu[a + 2]]);
        c[a] = c[a].map((v, j) => combine([v, c[a + 2][j]]));
        for (const r of c) r[a] = combine([r[a], r[a + 2]]);
      }
    }
    for (let i = 0; i < mu.length; i++) c[i][i] *= 1 + fit.ridge;
    return { mu, c, keys };
  }
  // Condition once on one previously undisclosed coordinate. The rank-one
  // update preserves the full posterior on the remaining coordinates.
  function absorb(state, i, value) {
    const { mu, c } = state;
    if (!(c[i][i] > 0) || !Number.isFinite(value)) throw new RangeError('Observation');
    const row = c[i].slice(),
      residual = value - mu[i],
      sd = Math.sqrt(row[i]);
    const change = (residual * row[14]) / row[i];
    for (let a = 0; a < c.length; a++) {
      const weight = row[a] / row[i];
      mu[a] += weight * residual;
      for (let b = 0; b < c.length; b++) c[a][b] -= weight * row[b];
    }
    return { index: i, residual, standardized: residual / sd, change };
  }
  function rollout(iv, oral, method = 'prior', fit = source) {
    if (!Array.isArray(oral) || oral.length < 1 || oral.length > 4) throw new RangeError('Oral prefix');
    const state = setup(method, fit);
    const base = check(oral[0]);
    const remembered = method === 'oral' ? [] : method === 'fasting' ? ivStateBaseline(iv) : ivState(iv);
    if (method === 'average')
      for (const j of [2, 3]) remembered[j] = (2 * remembered[j] + 5 * remembered[j + 2]) / 7;
    const trace = [];
    absorb(state, 0, base[0]);
    absorb(state, 1, base[1]);
    const fasting = base[0] + state.mu[14];
    for (const i of state.keys) trace.push(absorb(state, i, remembered[i - 2]));
    const before = base[0] + state.mu[14];
    for (let k = 1; k < oral.length; k++) {
      const row = check(oral[k], true);
      for (const j of [0, 1]) if (row[j] !== null) trace.push(absorb(state, 6 + 2 * k + j, row[j] - base[j]));
    }
    const path = [oral[0].slice()],
      band = [null];
    for (let k = 1; k < 5; k++) {
      const values = [],
        ranges = [];
      for (const j of [0, 1]) {
        const measured = oral[k]?.[j],
          i = 6 + 2 * k + j;
        if (measured != null) {
          values.push(measured);
          ranges.push(null);
          continue;
        }
        const m = base[j] + state.mu[i],
          r = z80 * Math.sqrt(state.c[i][i]);
        const undo = (x) => (j ? Math.expm1(x) : x);
        if (!Number.isFinite(undo(m + r))) throw new RangeError('Prediction');
        values.push(undo(m));
        ranges.push([undo(m - r), undo(m + r)]);
      }
      path.push(values);
      band.push(ranges);
    }
    return { method, cut: oral.length - 1, path, band, trace, fasting, before };
  }
  function ivStateBaseline(iv) {
    const first = iv.slice(0, 3).map((row) => check(row));
    if (first.length !== 3) throw new RangeError('IV baseline');
    return [0, 1].map((j) => (first[0][j] + first[1][j] + first[2][j]) / 3);
  }
  function issue(rows, cut, mask, method = 'prior', reference = 'fasting') {
    const oral = prefix(rows.oral, cut, mask);
    const a = rollout(rows.iv, oral, method),
      b = rollout(rows.iv, oral, reference);
    return { oral, cut, a, b, delta: a.path[4][0] - b.path[4][0] };
  }
  S.Prior = Object.freeze({
    ivTimes,
    oralTimes,
    methods: Object.keys(history),
    limits,
    defaults,
    valid,
    ivState,
    prefix,
    rollout,
    issue,
  });
})(globalThis.HWMStudio);
