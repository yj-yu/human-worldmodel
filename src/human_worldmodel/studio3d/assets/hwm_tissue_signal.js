/* Idealized blood-to-interstitium response. A single exponential under
 * linear interpolation gives an exact causal update between minute samples.
 * Device agreement is a separate, empirical problem in hwm_tissue_gap.js. */
(function (S) {
  'use strict';
  const reference = 9.7,
    limits = [7.1, 20.5];
  const ok = (x) => Number.isFinite(x) && x >= 0;
  function advance(initial, a, b, dt, tau) {
    if (![initial, a, b, dt, tau].every(ok) || dt <= 0 || tau <= 0) throw new RangeError('step');
    const x = dt / tau,
      weight = -Math.expm1(-x);
    // Keep the slope term stable even at short steps.
    const ramp = x < 1e-4 ? x * (0.5 + x * (-1 / 6 + x / 24)) : 1 - weight / x;
    return initial + (a - initial) * weight + (b - a) * ramp;
  }
  function signal(values, tau = reference) {
    if (!Number.isFinite(tau) || tau < limits[0] || tau > limits[1]) throw new RangeError('tau');
    if (!values?.length || !ok(values[0])) throw new RangeError('signal');
    const blood = Float64Array.from(values),
      n = blood.length;
    const fluid = new Float64Array(n),
      shift = new Float64Array(n),
      rate = new Float64Array(n);
    let gain = 0,
      loss = 0,
      top = 0,
      peak = 0;
    for (let i = 0; i < n; i++) {
      const value = blood[i];
      fluid[i] = i ? advance(fluid[i - 1], blood[i - 1], value, 1, tau) : value;
      const lag = Math.max(0, i - tau),
        k = Math.floor(lag);
      shift[i] = blood[k] + (blood[Math.min(i, k + 1)] - blood[k]) * (lag - k);
      rate[i] = (value - fluid[i]) / tau;
      if (rate[i] > rate[gain]) gain = i;
      if (rate[i] < rate[loss]) loss = i;
      if (value > blood[top]) top = i;
      if (fluid[i] > fluid[peak]) peak = i;
    }
    return { blood, fluid, shift, rate, tau, gain, loss, top, peak };
  }
  function sample(path, i) {
    if (!Number.isInteger(i) || i < 0 || i >= path.fluid.length) throw new RangeError('time');
    const { fluid, blood, shift, rate, tau } = path;
    return {
      minute: i,
      blood: blood[i],
      fluid: fluid[i],
      lag: shift[i],
      rate: rate[i],
      gap: blood[i] - fluid[i],
      tau,
    };
  }
  function trace(run, tau) {
    const path = signal(run.data.glucose, tau);
    // An immutable alternative input for the same CGM and pulse forecast.
    // No simulated compartment is overwritten, including urine and plasma.
    const proxy = { ...run, data: { ...run.data, glucose: path.fluid } };
    return { path, proxy };
  }
  function scenario(text, current) {
    if (typeof text !== 'string' || text.length > 480 || !text.trim()) throw new RangeError('sentence');
    const parsed = S.ScenarioPrompt.parse(text.trim(), {
      start: current.start,
      after: 0,
      height: current.person.height,
    });
    if (!parsed.ok || parsed.keep || !parsed.events?.length) throw new RangeError('sentence');
    const D = S.Dynamics;
    return D.plan(current.person, parsed.events, Math.max(current.n, D.span(parsed.events)), parsed.start);
  }
  function request(text) {
    if (typeof text !== 'string' || text.length > 480) return null;
    const match =
      /^(?:피부\s*센서|조직액\s*(?:포도당|센서)?|혈당\s*지연|sensor\s+lag|interstitial\s+glucose)(?=$|[\s:·])(?:[\s:·]+([\s\S]*))?$/iu.exec(
        text.trim(),
      );
    return match ? { tissue: true, text: match[1] || '' } : null;
  }
  function csv(path) {
    const out = [
      'minute,simulated_blood_mg_dl,ideal_fluid_mg_dl,shift_only_mg_dl,fluid_rate_mg_dl_min,tau_min',
    ];
    for (let i = 0; i < path.fluid.length; i++) {
      const v = sample(path, i);
      out.push([i, ...[v.blood, v.fluid, v.lag, v.rate, v.tau].map((x) => x.toFixed(5))].join(','));
    }
    return out.join('\r\n') + '\r\n';
  }
  S.TissueSignal = Object.freeze({
    reference,
    limits: Object.freeze(limits),
    advance,
    signal,
    sample,
    trace,
    scenario,
    request,
    csv,
  });
})(globalThis.HWMStudio);
