/* Closed-loop parent tracer. Row probabilities. Hours, mg and litres.
 * Positive uniformization, then doubling, with the same state labels as
 * biology/regional.py. Circulation inputs adapted from Zake et al. 2021
 * S2 Table, CC BY 4.0. See tools/evidence/EXPOSURE_REGIONAL.md. */
(function (S) {
  'use strict';
  const D = S.ExposureData,
    names = D.order,
    n = names.length,
    id = Object.fromEntries(names.map((k, i) => [k, i])),
    volume = D.volume,
    organs = Object.keys(volume),
    blood = ['vein', 'artery', 'portal'],
    sinks = ['excluded', 'first_loss', 'urine', 'other_loss'];
  const limits = {
    transit: [0.05, 200],
    ka: [0.01, 60],
    absorbed: [0.001, 1],
    renal: [0, 300],
    hepatic: [0, 300],
    scale: [0.03, 10],
    slow: [0.05, 500],
    ps: [0.01, 200],
    cells: [0, 5],
    hct: [0.1, 0.8],
    unbound: [0, 1],
    work: [0.1, 8],
    cardiac: [0.25, 3],
    liver_k: [0.05, 20],
    kidney_k: [0.05, 20],
  };
  function valid(x, lo, hi) {
    if (!Number.isFinite(x) || x < lo || x > hi) throw new RangeError('Outside circulation range');
    return x;
  }
  function product(a, b, n) {
    const c = new Float64Array(n * n);
    for (let i = 0; i < c.length; i += n)
      for (let j = 0, s = 0; j < n; j++, s += n) {
        const p = a[i + j];
        if (p) for (let k = 0; k < n; k++) c[i + k] += p * b[s + k];
      }
    return c;
  }
  function normalize(a, n) {
    for (let i = 0; i < a.length; i += n) {
      let s = 0;
      for (let j = 0; j < n; j++) s += a[i + j];
      for (let j = 0; j < n; j++) a[i + j] /= s;
    }
    return a;
  }
  function identity(n) {
    const a = new Float64Array(n * n);
    for (let i = 0; i < n; i++) a[(n + 1) * i] = 1;
    return a;
  }
  function transition(flow, hours) {
    valid(hours, 0, 1e5);
    let mu = flow.rate * hours,
      steps = 0;
    while (mu > 1) {
      mu *= 0.5;
      steps++;
    }
    const n = Math.sqrt(flow.jump.length);
    if (!Number.isInteger(n) || n < 1) throw new RangeError('Invalid transfer matrix');
    let power = identity(n),
      out = power.slice(),
      w = 1;
    for (let j = 1; j <= 20; j++) {
      w *= mu / j;
      if (w < 1e-19) break;
      power = product(power, flow.jump, n);
      for (let k = 0; k < out.length; k++) out[k] += w * power[k];
    }
    normalize(out, n);
    while (steps-- > 0) out = normalize(product(out, out, n), n);
    return out;
  }
  function advance(row, matrix) {
    const dst = new Float64Array(n);
    for (let i = 0, s = 0; i < n; i++, s += n) {
      const x = row[i];
      if (x) for (let j = 0; j < n; j++) dst[j] += x * matrix[s + j];
    }
    return dst;
  }
  function days(flow, count, dose) {
    if (![1, 5].includes(count)) throw new RangeError('Unknown study interval');
    let row = new Float64Array(n);
    row[0] = valid(dose, 0, 1000);
    if (count > 1) {
      const day = transition(flow, 24);
      for (let i = 1; i < count; i++) {
        row = advance(row, day);
        row[0] += dose;
      }
    }
    return row;
  }
  function circuit(p) {
    for (const [k, b] of Object.entries(limits)) valid(p[k], ...b);
    if (p.renal + p.hepatic < 0.01 || !['fat', 'muscle'].includes(p.site))
      throw new RangeError('Missing clearance or site');
    const B = 1 - p.hct + p.hct * p.cells,
      q = {};
    let total = 0;
    for (const [k, x] of Object.entries(D.branch)) {
      q[k] = D.output * p.cardiac * x * (['muscle', 'segment'].includes(k) ? p.work : 1);
      total += q[k];
    }
    const portal = q.portal + q.gut + q.stomach,
      liver = q.liver + portal;
    const cap = {};
    for (const k of organs) cap[k] = volume[k] * (blood.includes(k) ? B : p.scale);
    cap.muscle *= D.branch.muscle / (D.branch.muscle + D.branch.segment);
    cap.segment = cap.fat = 0.5 * (p.scale * volume.muscle - cap.muscle + cap.fat);
    cap.kidney *= p.kidney_k;
    cap.liver *= p.liver_k;
    cap.new_portal = cap.portal;
    cap.new_liver = cap.liver;
    cap.store = p.slow;
    const renal = B * q.kidney,
      hepatic = B * liver;
    const er = p.renal / (renal + p.renal),
      eh = p.hepatic / (hepatic + p.hepatic),
      cr = renal * er,
      ch = hepatic * eh,
      F = p.absorbed * (1 - eh);
    return {
      p,
      B,
      q,
      portal,
      liver,
      total,
      cap,
      renal,
      hepatic,
      er,
      eh,
      cr,
      ch,
      F,
      area: (1000 * F) / (cr + ch),
      parent: (F * cr) / (cr + ch),
    };
  }
  // Change effective net paths and solve the local extraction rates.
  function convert(p, cr, ch, F) {
    const u = circuit(p);
    valid(cr, 0, u.renal);
    valid(ch, 0, u.hepatic);
    const r = 1 - cr / u.renal,
      h = 1 - ch / u.hepatic;
    if (!(r > 0 && h > 0 && F > 0 && F <= h + 1e-12)) throw new RangeError('Impossible entry or extraction');
    const v = { ...p, renal: cr / r, hepatic: ch / h, absorbed: Math.min(1, F / h) };
    circuit(v);
    return v;
  }
  function renalShift(p, egfr, mode) {
    const x = valid(egfr, 15, 120) / 100;
    if (mode === 'unchanged') return p;
    if (mode !== 'power' && mode !== 'renal') throw new RangeError('Unknown renal assumption');
    const u = circuit(p),
      cr = x * u.cr;
    return convert(p, cr, mode === 'renal' ? u.ch : (u.cr + u.ch) * Math.cbrt(x) - cr, u.F);
  }
  function system(p) {
    const u = circuit(p);
    const { B, q, portal, liver, total, cap } = u;
    const edges = [],
      jump = new Float64Array(n * n),
      exit = new Float64Array(n);
    function edge(a, b, k) {
      const src = id[a],
        dst = id[b];
      jump[src * n + dst] += k;
      exit[src] += k;
      edges.push([src, dst, k]);
    }
    edge('start', 'transit', p.transit);
    edge('transit', 'depot', p.transit);
    edge('depot', 'excluded', p.ka * (1 - p.absorbed));
    edge('depot', 'new_portal', p.ka * p.absorbed);
    const link = (a, b, rate) => edge(a, b, (B * rate) / cap[a]);
    link('vein', 'lungs', total);
    link('lungs', 'artery', total);
    for (const [k, v] of Object.entries(q)) {
      link('artery', k, v);
      if (k === 'gut' || k === 'stomach') link(k, 'portal', v);
      else if (k === 'portal') link(k, 'liver', portal);
      else link(k, 'vein', k === 'liver' ? liver : v);
    }
    link('new_portal', 'new_liver', portal);
    link('new_liver', 'vein', liver);
    edge('new_liver', 'first_loss', p.hepatic / cap.liver);
    edge('liver', 'other_loss', p.hepatic / cap.liver);
    edge('kidney', 'urine', p.renal / cap.kidney);
    const site = p.site === 'muscle' ? 'segment' : 'fat';
    edge(site, 'store', p.ps / cap[site]);
    edge('store', site, p.ps / cap.store);
    const rate = Math.max(...exit);
    for (let i = 0; i < jump.length; i++) jump[i] /= rate;
    for (let i = 0; i < n; i++) jump[(n + 1) * i] = 1 - exit[i] / rate;
    return { ...u, edges, jump, rate };
  }
  function mass(row, site, swap = false) {
    const result = {};
    for (const k of organs) result[k] = row[id[k]];
    for (const k of sinks) result[k] = row[id[k]];
    result.oral = row[0] + row[1] + row[2];
    result.portal += row[id.new_portal];
    result.liver += row[id.new_liver];
    result.muscle += row[swap ? id.fat : id.segment];
    if (swap) result.fat = row[id.segment];
    result[site] += row[id.store];
    return result;
  }
  // Integrate the mixed venous concentration exactly from the accumulated
  // outflows of a clearing path. First-pass tracers are excluded here.
  function area(flow, row) {
    const { B, total, p, renal, hepatic } = flow;
    const eliminated = row[id.other_loss],
      urine = row[id.urine];
    const arterial =
      p.renal >= p.hepatic
        ? (row[id.kidney] + urine) / renal + urine / p.renal
        : (row[id.stomach] + row[id.gut] + row[id.portal] + row[id.liver] + eliminated) / hepatic +
          eliminated / p.hepatic;
    return 1000 * (arterial + (row[id.lungs] + row[id.artery]) / (B * total));
  }
  function sample(amount, B, p, where = 'vein') {
    if (!blood.includes(where)) throw new RangeError('Unknown blood pool');
    const whole = (1000 * amount[where]) / volume[where],
      plasma = whole / B;
    return {
      whole,
      plasma,
      free: plasma * p.unbound,
      bound: plasma * (1 - p.unbound),
      cells: plasma * p.cells,
      plasmaShare: (1 - p.hct) / B,
      cellShare: (p.hct * p.cells) / B,
    };
  }
  function at(flow, row, where = 'vein') {
    const { p, B } = flow;
    const m = mass(row, p.site);
    return {
      mass: m,
      sample: sample(m, B, p, where),
      auc: area(flow, row),
      removed: sinks.reduce((s, k) => s + m[k], 0),
      first: row[id.new_portal] + row[id.new_liver],
      urineRate: (p.renal * row[id.kidney]) / flow.cap.kidney,
      influx: p.ka * p.absorbed * row[id.depot],
      liverRate: (p.hepatic * m.liver) / flow.cap.liver,
    };
  }
  S.ExposureFlow = Object.freeze({
    id,
    n,
    names,
    organs,
    blood,
    sinks,
    limits,
    valid,
    circuit,
    convert,
    renalShift,
    system,
    transition,
    advance,
    days,
    area,
    sample,
    at,
    mass,
  });
})(globalThis.HWMStudio);
