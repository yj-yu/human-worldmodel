/* Dry gas volumes at the mouth, per minute and per breath.
 * These conversions do not estimate arterial saturation or substrate use.
 * Conditional C(t) and forecasts after t have different information sets.
 * See tools/evidence/GAS_EXCHANGE.md. */
(function (S) {
  'use strict';
  const P = S.GasData.parameters;
  const DRY = ((760 - 47) / 760) * (273.15 / 310.15);
  const air = { o2: 0.2093, co2: 0.0004 };
  const defaults = Object.freeze({
    method: S.GasData.useLag ? 'lag' : 'fixed',
    ratio: 0.85,
    uptake: 100,
    ventilation: 100,
    frequency: 100,
    perfusion: 100,
    pool: 100,
  });
  const limits = Object.freeze({
    ratio: [0.6, 1.4],
    uptake: [50, 160],
    ventilation: [40, 180],
    frequency: [50, 160],
    perfusion: [50, 160],
    pool: [70, 130],
  });
  const methods = ['fixed', 'ratio', 'lag', 'manual'];

  // Scale the whole input trajectory in the local preview, including the
  // preceding minute. Neither the run nor its personal settings are changed.
  function settings(options) {
    const v = { ...defaults, ...options };
    if (!methods.includes(v.method)) throw RangeError('gas model');
    for (const [k, [lo, hi]] of Object.entries(limits))
      if (!Number.isFinite(v[k]) || v[k] < lo || v[k] > hi) throw RangeError('gas ' + k);
    return v;
  }
  function estimate(u, u0, method, ratio) {
    if (method === 'fixed') return 0.85 * u;
    if (method === 'manual') return ratio * u;
    if (method === 'ratio') return P.ratio * u;
    return P.lag[0] * u + P.lag[1] * u0;
  }
  function forecast(u, c) {
    return { carry: c, prior: P.prior_c * c, learned: P.forecast[0] * u + P.forecast[1] * c };
  }
  function pair(run, t, o) {
    if (!Number.isInteger(t) || t < 0 || t > run.n) throw RangeError('gas minute');
    const factor = run.person.mass * (o.uptake / 100);
    const u = run.data.oxygen[t] * factor;
    const u0 = t ? run.data.oxygen[t - 1] * factor : u;
    const c = estimate(u, u0, o.method, o.ratio);
    return { t, u, u0, c };
  }
  function budget(ve, rr, u, c) {
    if (![ve, rr, u, c].every((v) => Number.isFinite(v) && v > 0)) throw RangeError('positive gas flows');
    const e = 1000 * DRY * ve;
    const i = e + u - c;
    const ox = i * air.o2;
    const carb = i * air.co2;
    const inert = i - ox - carb;
    const o2 = ox - u,
      co2 = carb + c;
    if (i <= 0 || o2 <= 0 || co2 <= 0 || o2 + co2 >= e) return null;
    return {
      inspired: i,
      expired: e,
      feO2: (100 * o2) / e,
      feCO2: (100 * co2) / e,
      inO: ox / rr,
      inC: carb / rr,
      outO: o2 / rr,
      outC: co2 / rr,
      inert: inert / rr,
      uptake: u / rr,
      output: c / rr,
    };
  }

  // A warning about the source data, not a diagnostic threshold. Each
  // column is compared separately with weighted percentiles 1 and 99.
  function outsideBands(u, c, ve, flow, u0) {
    const values = { u, c, ve, o2: flow?.feO2, co2: flow?.feCO2, u0 };
    return Object.keys(values).filter((k) => {
      const [lo, hi] = S.GasData.bands[k === 'u0' ? 'u' : k];
      return Number.isFinite(values[k]) && (values[k] < lo || values[k] > hi);
    });
  }
  function frame(run, t, options) {
    const o = settings(options),
      d = run.data;
    const { u, u0, c } = pair(run, t, o);
    const rr = d.breaths[t] * (o.frequency / 100),
      ve = d.ventilation[t] * (o.ventilation / 100);
    const tidal = (1000 * ve) / rr;
    const flow = budget(ve, rr, u, c);
    const extended = tidal > 3000 || ve > 150;
    return {
      t,
      u,
      u0,
      c,
      rr,
      ve,
      tidal,
      flow,
      extended,
      outside: outsideBands(u, c, ve, flow, o.method === 'lag' && t > 0 ? u0 : null),
      method: o.method,
      exchange: c / u,
      pulse: d.hr[t],
      minuteFlow: d.flow[t],
      bed: S.GasTransit.frame(d.flow[t] * (o.perfusion / 100), o.pool, d.hr[t], flow ? { u, c } : null),
      breath: S.Lung.breath(rr, tidal),
      // One forecast computed from simulated values known at the cursor.
      // An invalid mixture can still be inspected as numerical inputs, but
      // it must not animate an impossible gas stream or issue a forecast.
      next: flow ? forecast(u, c) : null,
      warm: t === 0 && o.method === 'lag',
    };
  }

  // Use the same inspiratory fraction as the five-lobe volume study.
  // Measured tidal volume is treated as expired BTPS. Integrated dry
  // inspired and expired amounts can differ, even in a periodic steady state.
  function at(row, phase) {
    if (!Number.isFinite(phase) || phase < 0 || phase > 1) throw RangeError('breath phase');
    const b = row.breath,
      gas = row.flow;
    const wave = S.Lung.sample(b, phase);
    const rising = phase < b.inspiratory;
    const inhale = rising ? wave.fraction : 1;
    const exhale = rising ? 0 : 1 - wave.fraction;
    const value = {
      phase,
      seconds: phase * b.seconds,
      rising,
      volume: wave.volume,
      fraction: wave.fraction,
      inhale,
      exhale,
      rate: phase === 1 ? 0 : wave.flow,
    };
    if (!gas) return { ...value, balance: null };
    const inO = gas.inO * inhale,
      inC = gas.inC * inhale;
    const outO = gas.outO * exhale,
      outC = gas.outC * exhale;
    // The illustrative stream into blood is uniform over the breath. It
    // does not switch direction every time the mouth flow reverses.
    const uptake = phase * gas.uptake,
      output = phase * gas.output;
    const balance = {
      inO,
      inC,
      outO,
      outC,
      uptake,
      output,
      storedO: inO - outO - uptake,
      storedC: inC - outC + output,
      storedInert: gas.inert * (inhale - exhale),
      rate: value.rate * DRY * (rising ? gas.inspired / gas.expired : 1),
    };
    return { ...value, balance };
  }

  function series(run, options) {
    const o = settings(options);
    return Array.from({ length: run.n + 1 }, (_, t) => {
      const { u, u0, c } = pair(run, t, o);
      return { t, u, c, lag: estimate(u, u0, 'lag'), ratio: P.ratio * u, fixed: 0.85 * u };
    });
  }
  // No names, prompts, absolute clock dates or profile fields in the CSV.
  function csv(run, t, options, cycle = false) {
    const o = settings(options);
    const lines = [];
    const inputs =
      'uptake_pct,ventilation_pct,frequency_pct,manual_ratio,outside_training_p01_p99,' +
      'flow_pct,pool_pct,whole_body_l_min,flow_l_min,capillary_ml,turnover_s,required_av_o2_ml_dl,required_va_co2_ml_dl,reference_edge';
    const extra = (r) => [
      o.uptake,
      o.ventilation,
      o.frequency,
      o.method === 'manual' ? o.ratio : null,
      r.outside.join('|'),
      o.perfusion,
      o.pool,
      r.minuteFlow,
      r.bed.q,
      r.bed.vc,
      r.bed.seconds,
      r.bed.o2,
      r.bed.co2,
      r.bed.edge,
    ];
    if (cycle) {
      const row = frame(run, t, o);
      lines.push(
        'source,minute,model,phase,seconds,airway_dry_ml_s,in_o2_ml,in_co2_ml,out_o2_ml,out_co2_ml,uptake_ml,output_ml,delta_o2_ml,delta_co2_ml,delta_inert_ml,' +
          inputs,
      );
      for (let n = 0; n <= 100; n++) {
        const q = at(row, n / 100),
          a = q.balance;
        lines.push(
          [
            'simulation',
            t,
            o.method,
            q.phase,
            q.seconds,
            a?.rate,
            a?.inO,
            a?.inC,
            a?.outO,
            a?.outC,
            a?.uptake,
            a?.output,
            a?.storedO,
            a?.storedC,
            a?.storedInert,
            ...extra(row),
          ].join(','),
        );
      }
    } else {
      lines.push(
        'source,minute,model,vo2_ml_min,previous_vo2_ml_min,selected_vco2_ml_min,rer,ve_btps_l_min,breaths_min,expired_tidal_btps_ml,fe_o2_pct,fe_co2_pct,inspired_dry_ml_min,expired_dry_ml_min,uptake_ml_breath,output_ml_breath,lag_vco2_ml_min,ratio_vco2_ml_min,fixed_vco2_ml_min,carry_next_ml_min,learned_next_ml_min,warm_start,extended,valid_mix,' +
          inputs,
      );
      for (const p of series(run, o)) {
        const r = frame(run, p.t, o),
          a = r.flow;
        lines.push(
          [
            'simulation',
            p.t,
            o.method,
            p.u,
            r.u0,
            p.c,
            r.exchange,
            r.ve,
            r.rr,
            r.tidal,
            a?.feO2,
            a?.feCO2,
            a?.inspired,
            a?.expired,
            a?.uptake,
            a?.output,
            p.lag,
            p.ratio,
            p.fixed,
            r.next?.carry,
            r.next?.learned,
            +r.warm,
            +r.extended,
            +!!a,
            ...extra(r),
          ].join(','),
        );
      }
    }
    return lines.join('\r\n') + '\r\n';
  }
  S.Gas = Object.freeze({
    DRY,
    air,
    defaults,
    limits,
    methods,
    settings,
    frame,
    at,
    budget,
    series,
    csv,
    forecast,
  });
})(globalThis.HWMStudio);
