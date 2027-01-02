/* Browser implementation of trials/dapa_disposition.py. Fixed study input
 * only. van der Walt et al., 2013, Table 1 and supplement. Normal liver
 * function and zero random effects. Amounts are mg of parent equivalents.
 * Research simulations only. No dose selection or treatment advice. */
(function (S) {
  'use strict';
  const { exp, expm1, log1p, abs, min, max, sqrt } = Math;
  const dose = 10,
    available = dose * 0.858,
    rate = 6.45 / 0.475,
    shape = 7.45;
  const valid = (x, lo, hi) => Number.isFinite(x) && x >= lo && x <= hi;
  function accepts(q) {
    return valid(q.age, 18, 85) && valid(q.weight, 40, 160) && typeof q.female === 'boolean';
  }
  function parameters(q, crcl) {
    if (!accepts(q) || !valid(crcl, 15, 140)) throw RangeError('Disposition inputs');
    const v = q.weight / 70,
      s = v ** 0.75,
      sex = q.female ? 1 - 0.167 : 1;
    const formation = 7.54 * s * (1 + 0.00502 * (crcl - 80.14)) * sex;
    const other = 5.35 * s * (1 - 0.0204 * (q.age - 53.5)) * sex;
    const renal = 0.0031 * crcl * sex;
    const clearance = formation + other + renal,
      centralL = 39 * v,
      tissueL = 71.5 * v;
    const flow = 7.07 * s,
      metaboliteL = 2.26 * v,
      metaboliteCL = 0.0799 * crcl * (q.female ? 1 - 0.196 : 1);
    const a = (clearance + flow) / centralL,
      b = flow / tissueL;
    const fast = (a + b + sqrt((a - b) ** 2 + (4 * b * flow) / centralL)) / 2;
    const slow = ((clearance / centralL) * b) / fast;
    return {
      formation,
      other,
      renal,
      clearance,
      centralL,
      tissueL,
      flow,
      metaboliteL,
      metaboliteCL,
      fast,
      slow,
      elim: metaboliteCL / metaboliteL,
      split: (fast - b) / (fast - slow),
    };
  }

  // Gamma arrival followed by first-order loss. For large x the omitted
  // upper tail is below 2e-18. lgamma(shape+1) and lgamma(shape+2) below.
  function single(t, loss, s = shape) {
    const x = (rate - loss) * t;
    if (x >= 65) return exp(-loss * t - s * log1p(-loss / rate));
    let term = 1,
      sum = 1;
    for (let j = 1; j < 190; j++) {
      term *= x / (s + j);
      sum += term;
      if (j > s && term <= 1e-17 * sum) break;
    }
    const u = t * rate,
      lg = s === shape ? 9.44541908934453 : 11.579585530713612;
    return u ** s * exp(-u - lg) * sum;
  }

  // Prior daily events are already in the exponential tail across the
  // supported parameter space. Their residuals sum as a geometric series.
  function kernel(loss, day) {
    const residual =
      day === 1
        ? 0
        : (exp(-24 * loss - shape * log1p(-loss / rate)) * expm1(-24 * loss * (day - 1))) / expm1(-24 * loss);
    return (t) => single(t, loss) + residual * exp(-loss * t);
  }
  function residence(t, day, loss, elim, parent, m) {
    if (abs(elim - loss) > 2e-6 * min(elim, loss)) return (parent - m) / (elim - loss);
    // The divided difference limits to a first moment at coincident rates.
    let total = 0;
    const mid = (elim + loss) / 2;
    for (let j = 0; j < day; j++) {
      const h = t + 24 * j;
      total += h * single(h, mid) - (shape / rate) * single(h, mid, shape + 1);
    }
    return total;
  }

  function cycle(q, crcl, day) {
    if (!Number.isInteger(day) || day < 1 || day > 84) throw RangeError('Day');
    const p = parameters(q, crcl);
    const { formation, other, renal, clearance, flow, centralL, metaboliteL, fast, slow, split, elim } = p;
    const f = kernel(fast, day),
      g = kernel(slow, day),
      m = kernel(elim, day);
    const start = inventory(0);
    const initial = dose + start.central + start.tissue + start.d3og;
    function inventory(t) {
      if (!valid(t, 0, 24)) throw RangeError('Elapsed hours');
      const arrived = single(t, 0),
        a = f(t),
        b = g(t),
        c = m(t);
      const central = available * (split * a + (1 - split) * b);
      const tissue = (((available * flow) / centralL) * (b - a)) / (fast - slow);
      const area = (available * (day - 1 + arrived) - central - tissue) / clearance;
      const d3og =
        ((available * formation) / centralL) *
        (split * residence(t, day, fast, elim, a, c) + (1 - split) * residence(t, day, slow, elim, b, c));
      const values = [
        dose * (1 - arrived),
        (dose - available) * (day - 1 + arrived),
        central,
        tissue,
        area * renal,
        area * other,
        d3og,
        area * formation - d3og,
        area,
      ];
      if (!values.every((x) => Number.isFinite(x) && x >= -1e-10)) throw RangeError('Mass');
      const [gut, unavailable, parent, peripheral, urine, loss, met, urineMet, auc] = values.map((x) =>
        max(0, x),
      );
      return {
        t,
        gut,
        unavailable,
        central: parent,
        tissue: peripheral,
        urine,
        other: loss,
        d3og: met,
        urineMet,
        plasma: (parent * 1000) / centralL,
        metabolite: (met * 1000 * (585 / 409)) / metaboliteL,
        auc: auc * 1000,
      };
    }
    // At the day boundary only past losses reset. Retain central,
    // peripheral and metabolite carryover from all previous study events.
    function read(t) {
      const out = inventory(t);
      for (const k of ['unavailable', 'urine', 'urineMet', 'other', 'auc'])
        out[k] = max(0, out[k] - start[k]);
      return out;
    }
    return { p, day, crcl, initial, inventory, read };
  }

  // Keep minute resolution around both peaks. Widen the output grid in
  // the terminal phase. Peak buttons refer to the closest sampled minute.
  function series(model) {
    const points = [];
    let parent, metabolite;
    for (let i = 0; i <= 1440; i++) {
      const value = model.read(i / 60);
      if (!parent || value.plasma > parent.plasma) parent = value;
      if (!metabolite || value.metabolite > metabolite.metabolite) metabolite = value;
      if (i % (i < 120 ? 2 : i < 480 ? 4 : 10) === 0) points.push(value);
    }
    for (const z of [parent, metabolite]) if (!points.includes(z)) points.push(z);
    points.sort((a, b) => a.t - b.t);
    return { points, peak: parent, metPeak: metabolite, end: points.at(-1) };
  }

  // CrCl is a scenario input in absolute mL/min using ideal body weight.
  // Never copy an indexed eGFR into this field. Reject unrelated lab edits.
  function parse(raw) {
    if (typeof raw !== 'string' || raw.length > 256) throw RangeError('input');
    let crcl;
    const clean = raw
      .normalize('NFKC')
      .trim()
      .toLowerCase()
      .replace(
        /(?:^|[\s,;·])(?:crcl(?:[- ]ibw)?|크레아티닌\s*청소율)\s*[=:]?\s*(\d+(?:\.\d+)?)\s*(?:ml\/min)?(?=$|[\s,;·])/g,
        (_, x) => {
          if (crcl !== undefined || !valid(+x, 15, 140)) throw RangeError('CrCl');
          crcl = +x;
          return ' ';
        },
      )
      .replace(/^[\s,;·]+|[\s,;·]+$/g, '');
    const profile = clean ? S.TrialTransfer.parse(clean) : {};
    if (!clean && crcl === undefined) throw RangeError('input');
    if (
      Object.keys(profile).some((k) => !['age', 'female', 'weight', 'height', 'bmi', 'duration'].includes(k))
    )
      throw RangeError('field');
    return { profile, values: {}, crcl };
  }
  // Shapley decomposition of a difference in model outputs. Each factor
  // is switched in every possible order. No term is assigned to survey
  // labels or an inferred disease. These are not causal effects.
  function decompose(from, to, day) {
    const factors = ['age', 'weight', 'female', 'crcl'];
    const subsets = Array.from({ length: 16 }, (_, mask) => {
      const q = {};
      for (let i = 0; i < 4; i++) {
        const key = factors[i];
        q[key] = ((mask >> i) & 1 ? to : from)[key];
      }
      return cycle(q, q.crcl, day);
    });
    const w = [1 / 4, 1 / 12, 1 / 12, 1 / 4];
    function split(values) {
      const terms = {};
      for (let i = 0; i < 4; i++) {
        let sum = 0;
        for (let j = 0; j < 16; j++) {
          if (j & (1 << i)) continue;
          const size = (j & 1) + ((j >> 1) & 1) + ((j >> 2) & 1) + (j >> 3);
          sum += w[size] * (values[j | (1 << i)] - values[j]);
        }
        terms[factors[i]] = sum;
      }
      return { before: values[0], after: values[15], terms };
    }
    const auc = split(subsets.map((model) => model.read(24).auc));
    return {
      auc,
      at(h, k) {
        if (!['plasma', 'metabolite'].includes(k)) throw RangeError('Molecule');
        return split(subsets.map((model) => model.read(h)[k]));
      },
    };
  }
  S.TrialDisposition = Object.freeze({ accepts, parameters, cycle, series, parse, decompose });
})(globalThis.HWMStudio);
