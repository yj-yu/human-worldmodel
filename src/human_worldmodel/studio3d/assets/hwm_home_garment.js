/* A dry shirt at entry. Two counterfactual fabrics read one sweat trace.
 * Only additional sweat enters the transfer model, once. Clothes never
 * write into the body solver. See tools/evidence/GARMENT.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    { areas, reference, cotton, polyester } = S.GarmentFit;
  const fabrics = Object.freeze({ cotton, polyester });
  const sites = Object.freeze([
    'collar',
    'shoulders',
    'sleeve_front',
    'chest_centre',
    'chest_sides',
    'abdomen_centre',
    'abdomen_sides',
    'hem_front',
    'upper_back',
    'sleeve_back',
    'mid_back_centre',
    'mid_back_sides',
    'lower_back_centre',
    'lower_back_sides',
    'hem_back',
  ]);
  const still = D.vaporTransport(35, { temperature: 20, humidity: 65, air: 0 });
  const scale = (room) => D.vaporTransport(35, room) / still;
  const drying = (fit, room) => (Math.log(20) / fit.t95) * scale(room);

  function coefficients(fit, room, minutes = 1) {
    const k = drying(fit, room) * minutes;
    return {
      fit,
      half: fit.tau ? Math.exp((-0.5 * minutes) / fit.tau) : 0,
      decay: Math.exp(-k),
      intake: k ? -Math.expm1(-k) / k : 1,
    };
  }
  function dry() {
    return {
      drive: 0,
      input: 0,
      retained: 0,
      evaporated: 0,
      overflow: 0,
      outside: 0,
      density: new Float64Array(areas.length),
    };
  }
  function step(prev, q, { fit, half, decay, intake }, rate = q) {
    if (!Number.isFinite(q) || q < 0) throw new RangeError('sweat');
    const target = fit.tau === null ? 1 : Math.min(1, rate / reference);
    const mid = target + (prev.drive - target) * half;
    const drive = target + (mid - target) * half;
    const density = new Float64Array(areas.length);
    let water = 0,
      retained = 0,
      overflow = 0;
    for (let i = 0; i < areas.length; i++) {
      const source = q * mid * fit.gain[i];
      const wet = prev.density[i] * decay + source * intake;
      density[i] = Math.min(fit.cap, wet);
      water += source * areas[i];
      retained += density[i] * areas[i];
      overflow += (wet - density[i]) * areas[i];
    }
    const lost = Math.max(0, prev.retained + water - retained - overflow);
    return {
      drive,
      input: prev.input + q,
      retained,
      evaporated: prev.evaporated + lost,
      overflow: prev.overflow + overflow,
      outside: prev.outside + Math.max(0, q - water),
      density,
    };
  }

  // Visits own [at,end). During a seek day.at may move in either
  // direction within a single solved run. Never use the current room
  // to fill in an earlier exposure. Do not simulate unseen future minutes.
  const cache = new WeakMap();
  function read(day, fabric = 'cotton', at = day.at) {
    if (!Number.isInteger(at) || at < day.entry.at || at > day.at || !Object.hasOwn(fabrics, fabric))
      return null;
    const { run, entry, log } = day;
    if (!cache.has(run)) cache.set(run, {});
    const tracks = cache.get(run);
    const track = (tracks[fabric] ??= { at: entry.at, row: 0, points: [dry()] });
    const sweat = run.data.sweat;
    while (track.at < at) {
      const row = log[track.row];
      if (!row || row.at > track.at || row.end <= track.at) throw new RangeError('garment visit');
      const c = coefficients(fabrics[fabric], row);
      while (track.at < Math.min(row.end, at)) {
        const t = track.at++;
        track.points.push(step(track.points.at(-1), Math.max(0, sweat[t + 1] - sweat[t]), c));
      }
      if (track.at === row.end) track.row++;
    }
    return track.points[at - entry.at];
  }

  // Fraction of local water capacity in the study's region order.
  // A spare component lets the GPU skip all wet shading on a dry shirt.
  const patterns = new WeakMap();
  function pattern(day, fabric = 'cotton') {
    const sample = read(day, fabric);
    if (!sample || sample.retained < 0.001) return null;
    if (!patterns.has(sample)) {
      const v = new Float32Array(16);
      for (let i = 0; i < areas.length; i++) v[i] = sample.density[i] / fabrics[fabric].cap;
      v[15] = 1;
      patterns.set(sample, v);
    }
    return patterns.get(sample);
  }

  function csv(day) {
    const lines = [
      [
        'minute',
        'clock_minute',
        'fabric',
        'extra_sweat_g',
        'retained_g',
        'evaporated_g',
        'overflow_g',
        'outside_shirt_g',
        ...sites.map((name) => name + '_g_m2'),
      ].join(','),
    ];
    for (let t = day.entry.at; t <= day.at; t++) {
      for (const fabric of Object.keys(fabrics)) {
        const row = read(day, fabric, t);
        lines.push(
          [
            t,
            (day.start + t) % 1440,
            fabric,
            ...[row.input, row.retained, row.evaporated, row.overflow, row.outside, ...row.density].map((v) =>
              v.toFixed(7),
            ),
          ].join(','),
        );
      }
    }
    return new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  S.HomeGarment = Object.freeze({
    areas,
    sites,
    fabrics,
    read,
    pattern,
    csv,
    coefficients,
    drying,
    step,
    dry,
  });
})(globalThis);
