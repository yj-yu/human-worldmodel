/* Timed recovery. Each inference reads only its declared measurements.
 * 1999–2000 points, 2001–02 ranges, 2003–04 descriptive transfer scores.
 * No exercise recommendations. See tools/evidence/COOLDOWN.md. */
(function (S) {
  'use strict';
  const A = S.CooldownData;
  const modes = ['update', 'netUpdate', 'context'];
  const bounds = ['fixed', 'group', 'scaled'];
  const mph = 1.609344;
  const limits = Object.freeze({
    R: [40, 105],
    E: [20, 260],
    F: [20, 260],
    Y: [20, 260],
    P: [40, 300],
    Q: [40, 300],
    Z: [40, 300],
    CVDWHR: [20, 260],
    CVDS1HR: [20, 260],
    RIDAGEYR: [18, 80],
    CVDVOMAX: [18, 85],
  });
  const earlyKeys = ['R', 'E', 'P', 'CVDWHR', 'CVDS1HR', 'RIDAGEYR', 'CVDVOMAX'];
  const allowed = (k, v) =>
    Object.hasOwn(limits, k) && Number.isFinite(v) && v >= limits[k][0] && v <= limits[k][1];
  const demand = (ok, key) => {
    if (!ok) throw new RangeError(key);
  };
  function protocol(id) {
    demand(Number.isInteger(id) && id >= 1 && id <= A.protocols.length, 'protocol');
    const [u, v, a, b, c] = A.protocols[id - 1];
    return { id, speeds: [u * mph, v * mph, v * mph, 2 * mph], grades: [a, b, c, 0] };
  }
  function settings({ speeds, grades }) {
    return {
      CVAWS1: speeds[0],
      CVDS1S: speeds[1],
      CVDS2S: speeds[2],
      CVAWG1: grades[0],
      CVDS1G: grades[1],
      CVDS2G: grades[2],
    };
  }
  function dot(w, x, b) {
    return w.reduce((y, v, i) => y + v * x[i], b);
  }
  function standardize(key, row) {
    demand(Object.hasOwn(A.models, key), 'predictor');
    const f = A.models[key];
    return f.inputs.map((k, i) => {
      const v = row[k];
      demand(Number.isFinite(v), k);
      return (v - f.mean[i]) / f.scale[i];
    });
  }
  function support(key, row) {
    const z = standardize(key, row);
    const s = A.support;
    const ref = s.models[s.reuse[key] ?? key];
    const distance = dot(
      z,
      ref.precision.map((w) => dot(w, z, 0)),
      0,
    );
    demand(Number.isFinite(distance) && distance >= 0, 'distance');
    return Object.freeze({ distance, cut: ref.cut, unusual: distance > ref.cut });
  }
  function predict(key, row) {
    const z = standardize(key, row),
      f = A.models[key];
    if (f.slope) return dot(f.slope, z, f.intercept);
    let mean = 0;
    for (const net of f.net) {
      let h = z;
      for (const [i, layer] of net.entries()) {
        const out = layer.w.map((w, j) => dot(w, h, layer.b[j]));
        h = i === net.length - 1 ? out : out.map(Math.tanh);
      }
      mean += h[0];
    }
    return row.E + f.intercept + (f.spread * mean) / f.net.length;
  }
  function scale({ R, E, F }) {
    demand([R, E, F].every(Number.isFinite), 'scale');
    const f = A.params.scale;
    const z = [R, E, F, Math.abs(E - F - 12), Math.max(0, F - E), Math.abs(E - R - 70)].map(
      (v, i) => (v - f.mean[i]) / f.sd[i],
    );
    return Math.min(20, Math.max(2, Math.exp(dot(f.slope, z, f.offset))));
  }
  function stratum(row) {
    const d = row.E - row.F;
    demand(Number.isFinite(d), 'fall');
    return d < 0 ? 'rise' : d < 15 ? 'small' : 'large';
  }
  function radius(key, row, rule = 'fixed') {
    demand(Object.hasOwn(A.models, key) && bounds.includes(rule), 'radius');
    if (rule === 'fixed' || !modes.includes(key)) return A.models[key].radius;
    const p = A.params.methods[key];
    return rule === 'group' ? p.group[stratum(row)].radius : p.scaled * scale(row);
  }
  function joint(row, rule) {
    const q = A.params.joint;
    demand(Object.hasOwn(q, rule), 'joint');
    for (const k of ['R', 'E', 'P', 'F', 'Q']) demand(allowed(k, row[k]), k);
    if (rule === 'marginal' || rule === 'bonferroni') return q[rule].slice();
    return [q[rule] * (rule === 'constant' ? 7 : scale(row)), q[rule] * 12];
  }
  function select(keys, source, required = []) {
    const out = {};
    for (const k of keys) {
      const v = source[k];
      if (v == null && !required.includes(k)) continue;
      demand(allowed(k, v), k);
      out[k] = v;
    }
    return out;
  }
  function point(key, x, group) {
    if (!key) return null;
    const score = group?.predictions[key];
    const value = score ? score.mean : predict(key, x);
    demand(Number.isFinite(value) && value > 0, 'extrapolation');
    return Object.freeze({ key, value, mae: score?.mae ?? null });
  }
  function pair(x, group, hr, sbp) {
    return Object.freeze({ hr: point(hr, x, group), sbp: point(sbp, x, group) });
  }
  // Seal the first forecasts. An update returns a new object retaining the
  // same earlier objects. A follow-up is never a substitute for a missing P.
  function issue(id, source, mode = 'update') {
    return initial(id, source, mode, null);
  }
  function initial(id, source, mode, group) {
    demand(modes.includes(mode), 'model');
    const row = Object.freeze({ ...select(earlyKeys, source, ['R', 'E']), ...settings(protocol(id)) });
    const early = pair(row, group, 'early', row.P != null ? 'pressureEarly' : null);
    const before = pair(
      row,
      group,
      mode === 'netUpdate' ? 'netInitial' : 'initial',
      row.P != null ? 'pressureInitial' : null,
    );
    return Object.freeze({ id, mode, group: group?.n ?? 0, row, early, before, after: null, answer: null });
  }
  function restart(state) {
    demand(!state.group, 'public replay');
    if (!state.after && !state.answer) return state;
    const row = { ...state.row };
    delete row.F;
    delete row.Q;
    return Object.freeze({ ...state, row: Object.freeze(row), after: null, answer: null });
  }
  function advance(state, follow) {
    demand(!state.after && !state.answer, 'already updated');
    demand(!state.group, 'public replay');
    return revise(state, follow, null);
  }
  function revise(state, follow, group) {
    const { F, Q } = select(['F', 'Q'], follow);
    demand(F != null || Q != null, 'observation');
    demand(Q == null || state.row.P != null, 'P');
    const row = Object.freeze({ ...state.row, ...(F != null ? { F } : {}), ...(Q != null ? { Q } : {}) });
    const useP = row.P != null;
    const hr = F == null ? null : point(state.mode, row, group);
    const sbp = useP
      ? point(Q == null ? 'pressurePulse' : F == null ? 'pressureUpdate' : 'pressureBoth', row, group)
      : null;
    return Object.freeze({ ...state, row, after: Object.freeze({ hr: hr ?? state.before.hr, sbp }) });
  }
  function reveal(state, outcome) {
    demand(!state.answer && !state.group, 'outcome');
    return opened(state, outcome);
  }
  function opened(state, outcome) {
    const answer = select(['Y', 'Z'], outcome);
    demand(answer.Y != null || answer.Z != null, 'answer');
    demand(answer.Z == null || state.row.P != null, 'P');
    return Object.freeze({ ...state, answer: Object.freeze(answer) });
  }
  function replay(id, mode = 'update', step = 0) {
    demand(Number.isInteger(step) && step >= 0 && step <= 2, 'step');
    const g = A.groups[protocol(id).id];
    demand(g, 'group');
    const a = initial(id, g.means, mode, g);
    if (step === 0) return a;
    const b = revise(a, g.means, g);
    return step === 1 ? b : opened(b, g.means);
  }
  function interval(p, r) {
    if (!p || r == null) return null;
    return [p.value - r, p.value + r];
  }
  function ranges(state, rule = 'fixed', together = null) {
    if (state.group) return null;
    const row = state.row;
    const a = state.after;
    const marginal = (p) => (p ? radius(p.key, row, rule) : null);
    const appropriate = a?.hr?.key === 'update' && a?.sbp?.key === 'pressureBoth';
    if (together) demand(appropriate, 'joint');
    const sizes = !a ? null : together ? joint(row, together) : [marginal(a.hr), marginal(a.sbp)];
    const range = (p, r) => ({ hr: interval(p.hr, r[0]), sbp: interval(p.sbp, r[1]) });
    const single = (p) => range(p, [marginal(p.hr), marginal(p.sbp)]);
    return {
      early: single(state.early),
      before: single(state.before),
      after: a ? range(a, sizes) : null,
      joint: appropriate ? (A.scores.joint[together || (rule === 'fixed' ? 'marginal' : '')] ?? null) : null,
    };
  }

  // Parse locally before any optional language model sees these values.
  function request(text) {
    if (typeof text !== 'string') return null;
    let q = text.trim().normalize('NFKC').toLowerCase();
    const intro =
      /^(?:회복\s*(?:보행|걷기|맥박\s*보정)|운동\s*후\s*회복\s*보행|쿨다운|cool[- ]?down(?:\s+walk)?|active\s+recovery)(?=$|[\s:])/u;
    if (!intro.test(q)) return null;
    if (q.length > 520) return { invalid: true };
    q = q
      .replace(intro, '')
      .replace(/^[\s:]+/u, '')
      .replace(/[，,]/gu, ' ')
      .replace(/\s+/gu, ' ')
      .trim();
    const invalid = { invalid: true };
    const result = {};
    if (!q) return result;
    q = q.replace(/^(ai|신경망|neural|ridge|회귀|context|단계\s*이력)(?:\s+|$)/u, (_, key) => {
      result.mode = ['ai', '신경망', 'neural'].includes(key)
        ? 'netUpdate'
        : /^(context|단계)/u.test(key)
          ? 'context'
          : 'update';
      return '';
    });
    q = q.replace(/^(?:검사|프로토콜|protocol)\s*([1-8])(?:번)?(?:\s+|$)/u, (_, id) => {
      result.id = Number(id);
      return '';
    });
    if (!q) return result;
    const replayMatch = /^(?:실측|공개\s*자료|replay)(?:\s+([2-7]))?$/u.exec(q);
    if (replayMatch) {
      if (result.id && replayMatch[1]) return invalid;
      const id = Number(replayMatch[1] || result.id || 4);
      return A.groups[id] ? { ...result, id, step: 1 } : invalid;
    }
    q = q.replace(/(\d)\s*(bpm|mmhg|회\s*\/\s*분)(?=\s|$)/gu, '$1');
    const compact =
      /^(?:심박수?|맥박|pulse|hr)\s*[:=]?\s*(\d{2,3}(?:\.\d+)?)\s+(\d{2,3}(?:\.\d+)?)(?:\s+(\d{2,3}(?:\.\d+)?))?(?:\s+(?:수축기\s*혈압|수축기|혈압|sbp)\s*[:=]?\s*(\d{2,3}(?:\.\d+)?)(?:\s+(\d{2,3}(?:\.\d+)?))?)?$/u.exec(
        q,
      );
    const transit =
      /^(?:심박수?|맥박|pulse|hr)\s*(\d{2,3}(?:\.\d+)?)\s*(?:→|->|에서|to)\s*(\d{2,3}(?:\.\d+)?)(?:\s+(?:수축기\s*혈압|수축기|혈압|sbp)\s*(\d{2,3}(?:\.\d+)?)\s*(?:→|->|에서|to)\s*(\d{2,3}(?:\.\d+)?))?$/u.exec(
        q,
      );
    const values = {};
    if (transit) {
      for (const [i, k] of Array.from('EFPQ').entries())
        if (transit[i + 1]) values[k] = Number(transit[i + 1]);
    } else if (compact) {
      Array.from('REFPQ').forEach((k, i) => {
        if (compact[i + 1] != null) values[k] = Number(compact[i + 1]);
      });
    } else {
      const tokens = [
        ['R', /^(?:안정시?|평소|rest(?:ing)?)/u],
        ['E', /^(?:운동\s*끝|종료|end|final)/u],
        ['F', /^(?:\+?50\s*(?:초|s(?:ec(?:onds?)?)?))(?:\s*(?:뒤|후|에))?/u],
      ];
      for (const [k, re] of tokens) {
        if (!re.test(q)) continue;
        q = q.replace(re, '');
        const match =
          /^\s*(?:심박수?|맥박|hr|pulse)?\s*[:=]?\s*(\d{2,3}(?:\.\d+)?)(?:\s*(?:수축기\s*혈압|수축기|혈압|sbp)\s*[:=]?\s*(\d{2,3}(?:\.\d+)?))?(?:\s+|$)/u.exec(
            q,
          );
        if (!match || (k === 'R' && match[2])) return invalid;
        values[k] = Number(match[1]);
        if (match[2]) values[k === 'E' ? 'P' : 'Q'] = Number(match[2]);
        q = q.slice(match[0].length);
      }
      if (q) return invalid;
    }
    if (
      values.E == null ||
      (values.Q != null && values.P == null) ||
      Object.keys(values).some((k) => !allowed(k, values[k]))
    )
      return invalid;
    return { ...result, values };
  }
  // Plain data for independent use. The worked example is synthetic and
  // constant across sessions, including a panel with a private override.
  function exportModel() {
    const { models, params, lock, protocols } = A;
    const test = { R: 68, E: 151, F: 132, P: 162, Q: 158 };
    return {
      schema: 'hwm.cooldown.v1',
      study: 'CDC/NCHS NHANES 1999–2004',
      description: 'tools/evidence/COOLDOWN.md',
      reference: 'src/human_worldmodel/studio3d/assets/hwm_cooldown_model.js',
      units: {
        pulse: 'bpm',
        systolic: 'mmHg',
        age: 'years',
        fitness: 'mL/kg/min',
        speed: 'km/h',
        grade: '%',
      },
      setting: '2, 3, 3 minutes of graded walking, then 2 minutes at 2 mph and 0% grade',
      protocolColumns: ['warmup_mph', 'stages_mph', 'warmup_grade', 'stage1_grade', 'stage2_grade'],
      pulse: { R: 'seated', E: 'late exercise', F: '+50 s', Y: '+110 s' },
      systolic: { P: 'late exercise', Q: '+50 s', Z: '+110 s' },
      transform: 'z = (inputs - mean) / scale, in order listed for each model',
      regression: 'intercept + dot(slope, z)',
      network: 'E + intercept + spread * mean(networks(z)). Hidden layers use tanh(Wx+b), output linear.',
      interval: 'point +/- radius for a marginal range. See reference for conditional and paired rules.',
      scope: 'Research on complete tests aged 18-49. No diagnosis, individual guarantee or exercise advice.',
      example: {
        inputs: test,
        output: Object.fromEntries(
          ['early', 'initial', 'update', 'netInitial', 'netUpdate', 'pressureBoth'].map((k) => [
            k,
            predict(k, test),
          ]),
        ),
      },
      models,
      params,
      lock,
      protocols,
      support: A.support,
    };
  }
  S.CooldownModel = Object.freeze({
    exportModel,
    support,
    mph,
    modes,
    bounds,
    limits,
    earlyKeys,
    protocol,
    settings,
    allowed,
    predict,
    scale,
    stratum,
    radius,
    joint,
    issue,
    restart,
    advance,
    reveal,
    replay,
    ranges,
    request,
  });
})(globalThis.HWMStudio);
