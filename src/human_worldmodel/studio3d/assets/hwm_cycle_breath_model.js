/* Fixed exercise-stage fits. A lower stage is the only measurement.
 * The rider and world are separate evaluations of steady stage endpoints.
 * No edited value is written to the world or to the held-out comparisons.
 * Methods, units and attribution in tools/evidence/CYCLE_BREATH.md. */
(function (S) {
  'use strict';
  const data = S.CycleBreathData,
    fit = data.model,
    D = S.Dynamics;
  const arms = Object.freeze(['personal', 'anchored_world', 'shared', 'world', 'full', 'hold']);
  const keys = Object.freeze([...fit.outputs, 'tidal']);
  const sites = Object.freeze(['bag', 'toronto', 'brno', 'breath', 'mixing']);
  const limits = Object.freeze({
    age: [18, 80],
    mass: [40, 160],
    ventilation: [5, 150],
    frequency: [5, 80],
    oxygen: [0.1, 6],
    watts: [100, 200],
    rpm: [50, 110],
  });
  function valid(k, v) {
    return (
      Object.hasOwn(limits, k) &&
      Number.isFinite(v) &&
      v >= limits[k][0] &&
      v <= limits[k][1] &&
      (!['watts', 'rpm'].includes(k) || Number.isInteger(v))
    );
  }
  function request(text) {
    if (typeof text !== 'string' || text.length > 480) return null;
    const lead =
      /^(?:(?:운동|페달|(?:실내\s*)?자전거)\s*호흡\s*(?:보정|예측|비교)|(?:cycle|cycling|exercise)\s+breath(?:ing)?(?:\s+(?:lab|calibration|forecast))?)(?=$|\s|[:：])/i;
    const value = text.trim().normalize('NFKC');
    if (!lead.test(value)) return null;
    const args = value.replace(lead, '').trim().replace(/^:\s*/, '');
    if (!args) return {};
    const result = /^(\d{2,3})\s*(?:W(?:atts?)?|와트)(?:\s*[,·]?\s*(\d{2,3})\s*(?:rpm|회전))?$/i.exec(args);
    if (!result || !valid('watts', +result[1]) || (result[2] && !valid('rpm', +result[2])))
      return { invalid: true };
    return result[2] ? { watts: +result[1], rpm: +result[2] } : { watts: +result[1] };
  }
  function example(site = 'bag') {
    if (!sites.includes(site)) throw RangeError('site');
    const { anchor: a, loads } = data.sites[site];
    return {
      site,
      age: a.age,
      mass: a.mass,
      ventilation: a.means.ventilation,
      frequency: a.means.frequency,
      oxygen: a.means.oxygen,
      watts: loads[150] ? 150 : 100,
      rpm: 80,
    };
  }
  function shared(age, mass, watts) {
    const x = (watts - 100) / 100,
      z = (mass - 70) / 20,
      a = (age - 35) / 20;
    const inputs = [1, x, x * x, z, a, x * z, x * a];
    return fit.outputs.map((_, j) => inputs.reduce((r, v, i) => r + v * fit.beta[i][j], 0));
  }
  // Identical initial state and readout convention to cycle_breath_score.simulate.
  // Cadence sets the animation and crank torque only.
  function world(age, mass, amount, time) {
    const run = D.plan({ age, mass }, [D.makeEvent('ergometer', 0, { amount, duration: time })], time).data;
    return {
      values: [run.ventilation[time], run.breaths[time], (run.oxygen[time] * mass) / 1000],
      hr: run.hr[time],
      flow: run.flow[time],
    };
  }
  function stage([ventilation, frequency, oxygen]) {
    const tidal = ventilation > 0 && frequency > 0 ? ventilation / frequency : null;
    const playable = Boolean(tidal && oxygen > 0 && Number.isFinite(tidal));
    return { ventilation, frequency, oxygen, tidal, playable };
  }
  function predict(p) {
    if (!p || !sites.includes(p.site)) throw RangeError('site');
    for (const k of Object.keys(limits)) if (!valid(k, p[k])) throw RangeError(k);
    const { site, age, mass, watts } = p,
      { minutes, anchor, loads } = data.sites[site];
    const low = fit.outputs.map((k) => p[k]),
      earlier = anchor.watts;
    const base = shared(age, mass, earlier),
      target = shared(age, mass, watts);
    const left = world(age, mass, earlier, minutes),
      right = world(age, mass, watts, minutes);
    const gap = low.map((v, j) => v - base[j]);
    const personal = target.map((v, j) => v + fit.alpha[j] * gap[j]);
    const full = target.map((v, j) => v + gap[j]);
    const adjusted = right.values.map((v, j) => v + (low[j] - left.values[j]));
    return {
      earlier,
      minutes,
      hr: right.hr,
      lowHr: left.hr,
      flow: right.flow,
      lowFlow: left.flow,
      low: stage(low),
      gap,
      measuredLoad: Object.hasOwn(loads, watts),
      extrapolated: earlier < 75 || watts > 190,
      stages: {
        personal: stage(personal),
        shared: stage(target),
        full: stage(full),
        hold: stage(low),
        world: stage(right.values),
        anchored_world: stage(adjusted),
      },
    };
  }
  function sample(row, hr, rpm, seconds) {
    if (
      !row?.playable ||
      !valid('rpm', rpm) ||
      !Number.isFinite(hr) ||
      hr <= 0 ||
      !Number.isFinite(seconds) ||
      seconds < 0
    )
      throw RangeError('exercise time');
    const b = S.Lung.breath(row.frequency, 1000 * row.tidal);
    const cycle = seconds / b.seconds,
      turn = (seconds * rpm) / 60;
    const air = S.Lung.sample(b, cycle);
    return {
      ...air,
      cycle,
      phase: cycle - Math.floor(cycle),
      beat: (seconds * hr) / 60,
      crank: 100 * (turn - Math.floor(turn)),
      seconds,
      depth: b.depth,
      period: b.seconds,
    };
  }
  function bundle() {
    return {
      model: fit,
      source_sha256: data.sha256,
      lock: data.lock,
      units: ['L/min', 'breaths/min', 'L/min'],
      design: 'x=(W-100)/100, mass=(kg-70)/20, age=(years-35)/20',
      apply: 'shared=inputs @ beta. personal=shared(high)+alpha*(observed(low)-shared(low))',
      source: 'Saclova et al. BUT CGM 1.0.0, DOI 10.13026/hv8f-3w60, CC BY 4.0. Fitted stage summaries.',
      methods: 'yj-yu/human-worldmodel, tools/evidence/CYCLE_BREATH.md',
    };
  }
  S.CycleBreathModel = Object.freeze({
    arms,
    keys,
    sites,
    limits,
    valid,
    request,
    example,
    predict,
    sample,
    bundle,
  });
})(globalThis.HWMStudio);
