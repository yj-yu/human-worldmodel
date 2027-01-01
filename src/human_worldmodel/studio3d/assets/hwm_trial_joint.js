/* EFFISAEM sensitivity experiment. Rebuild synthetic candidates in
 * bounded batches. Study data contain margins and coefficients only. */
(function (S) {
  'use strict';
  const T = S.Trial,
    D = S.TrialJointData,
    N = D.n;
  const keys = ['height', 'bmi', 'egfr', 'a1c', 'duration', 'fpg'];
  const columns = ['age', 'bmi', 'height', 'weight', 'egfr', 'fpg'];
  const groups = { sex: ['female', 'male'], age: ['young', 'older'] };
  const summaries = ['age', 'bmi', 'egfr', 'fpg', 'duration', 'auc', 'deltaFpg', 'deltaA1c'];
  const bins = 36,
    span = 1.8;
  const array = (length = N) => new Float64Array(length);
  const assert = (value) => {
    if (!value) throw RangeError('Invalid trial distribution');
  };
  const effects = Object.freeze(Array(6).fill(0));
  const direction = (axis, q, i) => (axis === 'sex' ? q.female[i] === 1 : q.age[i] <= 50);
  const id = (i) => 'J' + String(i + 1).padStart(5, '0');
  function features(q, i, vector) {
    let j = 0;
    vector[j++] = 1;
    for (let col = 0; col < columns.length; col++) {
      const key = columns[col],
        [mean, sd] = D.moments[col];
      const x = (q[key][i] / (key === 'fpg' ? 18.0156 : 1) - mean) / sd;
      vector[j++] = x;
      vector[j++] = x * x;
    }
    const b = q.bmi[i],
      e = q.egfr[i],
      h = q.a1c[i];
    const level = h < 8.5 ? -2.1 : h < 10 ? -0.7 : 1.2;
    vector[j++] = +(q.age[i] <= 50);
    vector[j++] = q.female[i];
    vector[j++] = +(b < 23);
    vector[j++] = +(b >= 23 && b < 27.5);
    vector[j++] = +(h < 8.5);
    vector[j++] = +(h >= 8.5 && h < 10);
    vector[j++] = +(e >= 90);
    vector[j++] = +(e >= 60 && e < 90);
    for (let k = 13; k < 21; k++) if (k !== 17 && k !== 18) vector[j++] = level * vector[k];
    return j;
  }
  function profile(q, i) {
    return {
      id: i + 1,
      age: q.age[i],
      female: !!q.female[i],
      height: q.height[i],
      weight: q.weight[i],
      bmi: q.bmi[i],
      duration: q.duration[i],
      fpg: q.fpg[i],
      egfr: q.egfr[i],
      a1c: q.a1c[i],
      effects,
    };
  }
  function simulate(q, i) {
    const x = profile(q, i),
      backgrounds = ['none', 'metformin', 'metformin+su'];
    for (let j = 0; j < 3; j++) {
      const p = T.studyParameters(x, backgrounds[j]),
        y = T.response(p, 10, 12),
        w = D.background[j] / D.study.all.n;
      q.deltaFpg[i] += w * y.deltaFpg;
      q.deltaA1c[i] += w * y.deltaA1c;
      if (!j) q.auc[i] = T.area(p, 10);
    }
  }
  const total = (a) => a.reduce((x, y) => x + y, 0);
  function* generate() {
    const q = Object.fromEntries(
      [...columns, 'duration', 'female', 'a1c', 'auc', 'deltaFpg', 'deltaA1c'].map((k) => [k, array()]),
    );
    for (let i = 0; i < N; i++) {
      const { u, z } = T.draws(D.seed, i),
        age = 20 + D.ages.findIndex((x) => x > u[2]),
        female = u[1] >= 1 - D.study.female.n / D.study.all.n,
        traits = T.pooledRanks(age, female, z);
      q.age[i] = age;
      q.female[i] = +female;
      for (let k = 0; k < keys.length; k++) q[keys[k]][i] = traits[k];
      if ((i + 1) % 4096 === 0) yield (25 * (i + 1)) / N;
    }
    let order;
    for (const [j, k] of keys.entries()) {
      if (k === 'duration') continue;
      const v = q[k],
        indices = Uint32Array.from({ length: N }, (_, i) => i).sort((a, b) => v[a] - v[b] || a - b);
      if (k === 'a1c') {
        // Only band membership is supported. No endpoint or target rate.
        for (let n = 0; n < N; n++) v[indices[n]] = n < D.bands[0] ? 8 : n < D.bands[1] ? 9.25 : 10.25;
      } else {
        const [lo, units, counts] = D.grids[k];
        let pos = 0;
        for (let n = 0; n < counts.length; n++) {
          // Break ties on the reported glucose grid by synthetic ID.
          // Latent ranks only assign a grid point, never choose a person.
          if (k === 'fpg' && counts[n] > 1) indices.subarray(pos, pos + counts[n]).sort();
          for (let m = 0; m < counts[n]; m++) v[indices[pos++]] = lo + n / units;
        }
        assert(pos === N);
      }
      if (k === 'fpg') order = indices;
      yield 25 + 4 * (j + 1);
    }
    for (let i = 0; i < N; i++) {
      q.weight[i] = q.bmi[i] * (q.height[i] / 100) ** 2;
      simulate(q, i);
      if ((i + 1) % 2048 === 0) yield 49 + (44 * (i + 1)) / N;
    }
    const base = probabilities(q);
    yield 96;
    return experiment(q, base, order);
  }

  function probabilities(q, axis, setting) {
    const theta = axis ? D.weights[axis][setting] : D.weights.reference;
    const v = array(30),
      out = array();
    const fraction = axis ? D.study[groups[axis][0]].n / D.study.all.n : 0;
    for (let i = 0; i < N; i++) {
      let m = features(q, i, v);
      if (axis) {
        const a = direction(axis, q, i) ? 1 / fraction : -1 / (1 - fraction);
        v[m++] = q.deltaA1c[i] * a;
        v[m++] = (a * q.fpg[i]) / 100;
        v[m++] = (a * q.egfr[i]) / 100;
      }
      assert(m === theta.length);
      let log = 0;
      for (let j = 0; j < m; j++) log += v[j] * theta[j];
      out[i] = Math.exp(log);
    }
    const sum = total(out);
    assert(Math.abs(sum - 1) < 1e-6);
    for (let i = 0; i < N; i++) out[i] /= sum;
    return out;
  }
  function bucket() {
    return {
      n: 0,
      share: 0,
      squares: 0,
      bars: array(bins),
      ...Object.fromEntries(summaries.map((k) => [k, 0])),
    };
  }
  function add(s, q, i, w) {
    s.n++;
    s.share += w;
    s.squares += w * w;
    s.bars[Math.floor((1 + q.deltaA1c[i] / span) * bins)] += w;
    // The filter and slider can scan all candidates every frame.
    s.age += w * q.age[i];
    s.bmi += w * q.bmi[i];
    s.egfr += w * q.egfr[i];
    s.fpg += w * q.fpg[i];
    s.duration += w * q.duration[i];
    s.auc += w * q.auc[i];
    s.deltaFpg += w * q.deltaFpg[i];
    s.deltaA1c += w * q.deltaA1c[i];
  }
  function finalize(s) {
    if (!s.n) return null;
    s.ess = (s.share * s.share) / s.squares;
    for (const k of summaries) s[k] /= s.share;
    for (let i = 0; i < bins; i++) s.bars[i] /= s.share;
    assert(Math.abs(total(s.bars) - 1) < 1e-8);
    return s;
  }
  function experiment(q, base, order) {
    let key, edge;
    function evaluate({
      axis = 'sex',
      hold = 'free',
      shift = 0,
      after = false,
      minimum = 75,
      renal = 'all',
    } = {}) {
      assert(Object.hasOwn(groups, axis) && ['free', 'egfr', 'fpg', 'both'].includes(hold));
      assert(typeof after === 'boolean' && Number.isFinite(shift) && Math.abs(shift) <= 100);
      assert(
        ['all', 'low', 'mid', 'high'].includes(renal) &&
          Number.isFinite(minimum) &&
          minimum >= 75 &&
          minimum <= 260,
      );
      const name = after ? 'retrospective' : hold + (shift < 0 ? '_lower' : '_upper'),
        token = axis + name;
      const mix = after ? 1 : Math.abs(shift) / 100;
      if (mix && token !== key) {
        edge = probabilities(q, axis, name);
        key = token;
      }
      const ab = [bucket(), bucket()],
        cum = [array(), array()],
        pick = [new Uint32Array(N), new Uint32Array(N)];
      let divergence = 0;
      for (let n = 0; n < N; n++) {
        const i = order[n],
          w = mix ? (1 - mix) * base[i] + mix * edge[i] : base[i];
        if (mix) divergence += w * Math.log(w / base[i]);
        if (q.fpg[i] < minimum) continue;
        const e = q.egfr[i];
        if (renal !== 'all' && (e < 60 ? 'low' : e < 90 ? 'mid' : 'high') !== renal) continue;
        const j = direction(axis, q, i) ? 0 : 1,
          s = ab[j];
        pick[j][s.n] = i;
        add(s, q, i, w);
        cum[j][s.n - 1] = s.share;
      }
      const [a, b] = ab.map(finalize),
        usable = !!(a && b),
        mass = (a?.share || 0) + (b?.share || 0);
      const mean = usable ? (a.deltaA1c * a.share + b.deltaA1c * b.share) / mass : null;
      const gap = usable ? a.deltaA1c - b.deltaA1c : null;
      const filtered = minimum > 75 || renal !== 'all';
      const target = after
        ? D.contrasts[axis].observed
        : shift
          ? D.diagnostics[axis][hold][+(shift > 0)]
          : D.contrasts[axis].prediction;
      if (!filtered) {
        const expected = (1 - mix) * D.contrasts[axis].prediction + mix * target;
        assert(usable && Math.abs(gap - expected) < 1e-6 && Math.abs(mass - 1) < 1e-7);
      }
      function row(j, centile) {
        assert(usable && (j === 0 || j === 1) && Number.isInteger(centile) && centile >= 1 && centile <= 99);
        let left = 0,
          right = ab[j].n - 1;
        const u = (ab[j].share * centile) / 100;
        while (left < right) {
          const i = (left + right) >>> 1;
          if (cum[j][i] < u) left = i + 1;
          else right = i;
        }
        const i = pick[j][left],
          x = profile(q, i);
        // Protocol background does not enter the PK coefficients.
        return {
          id: id(i),
          q: x,
          p: T.studyParameters(x, 'none'),
          y: { deltaA1c: q.deltaA1c[i], deltaFpg: q.deltaFpg[i], auc: q.auc[i] },
        };
      }
      return { a, b, usable, mass, gap, mean, divergence, filtered, after, axis, labels: groups[axis], row };
    }
    return { evaluate };
  }
  S.TrialJoint = Object.freeze({ generate, span, bins });
})(globalThis.HWMStudio);
