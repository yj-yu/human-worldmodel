/* A forehead-sized patch reads the extra sweat trace after entry.
 * Independent water accounting outside either shirt. Only cumulative
 * volumes feed the shading, never the destination or a preset texture.
 * See tools/evidence/FOREHEAD.md for units, sources and limitations. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    G = S.HomeGarment;
  const share = 0.0025,
    depthLimit = 60,
    knee = 0.05,
    boost = 3;
  const tailSlope = (1 - knee * boost) / (1 - knee);
  const regions = Object.freeze({
    site: Object.freeze({ active: (3.389 * 60 * 18070) / 1e6, rest: (0.988 * 60 * 18070) / 4e5 }),
    head: Object.freeze({ active: (2.45 * 60 * 18070) / 1e6, rest: (0.489 * 60 * 18070) / 4e5 }),
    even: Object.freeze({ active: 1, rest: 1 }),
  });
  // Garment source in a minute is q * sum(area * gain) * mid with
  // 0 <= mid <= 1. Reserve enough water even with the closer fit.
  const available =
    1 -
    Math.max(...Object.values(G.fabrics).map((fit) => fit.gain.reduce((v, g, i) => v + g * G.areas[i], 0)));
  if (!(available >= 0)) throw new RangeError('forehead allocation');
  function transfer(depth) {
    const x = depth / depthLimit;
    return x <= knee ? x * boost : knee * boost + (x - knee) * tailSlope;
  }
  // Mean film depth in µm is numerically g/m² (water at 1 g/mL).
  // Rate and limit in g/m²/min. The two line segments share a flux
  // at the knee. Integrate to each crossing in continuous time and
  // drain excess as soon as the cap is reached.
  function integrate(depth, rate, limit, minutes = 1) {
    if (
      ![depth, rate, limit, minutes].every(Number.isFinite) ||
      depth < 0 ||
      depth > depthLimit ||
      rate < 0 ||
      limit < 0 ||
      minutes < 0
    )
      throw new RangeError('forehead water');
    const total = depth + minutes * rate,
      edge = knee * depthLimit;
    let left = minutes,
      runoff = 0;
    for (let i = 0; i < 3 && left > 0; i++) {
      const flux = rate - limit * transfer(depth);
      if (!flux) break;
      if (flux > 0 && depth >= depthLimit) {
        runoff = flux * left;
        break;
      }
      const first = depth < edge || (depth === edge && flux < 0);
      const slope = (limit * (first ? boost : tailSlope)) / depthLimit;
      const next = depth + flux * (slope ? -Math.expm1(-slope * left) / slope : left);
      const target = flux > 0 ? (first ? edge : depthLimit) : edge;
      if (flux > 0 ? next <= target : first || next >= target) {
        depth = Math.max(0, next);
        break;
      }
      const dt = (target - depth) / flux;
      left -= slope ? -Math.log1p(-slope * dt) / slope : dt;
      depth = target;
    }
    return { depth, runoff, evaporated: Math.max(0, total - depth - runoff) };
  }
  const active = new Set(['ergometer', 'walk', 'run', 'cycle', 'lift']);
  function conditions(visit, model) {
    const ratio = regions[model][active.has(visit.action?.kind) ? 'active' : 'rest'];
    const limit = (D.bareVaporTransport(34, visit) * 60) / 2426;
    if (!Number.isFinite(limit)) throw new RangeError('forehead climate');
    return { ratio: Math.min(available / share, ratio), limit };
  }
  function dry(area) {
    return {
      area,
      depth: 0,
      input: 0,
      retained: 0,
      evaporated: 0,
      runoff: 0,
      added: 0,
      loss: 0,
      drained: 0,
      limit: 0,
      ratio: 0,
    };
  }
  function advance(prev, q, { ratio, limit }, minutes = 1) {
    if (!Number.isFinite(q) || q < 0) throw new RangeError('sweat');
    const { area } = prev,
      added = q * ratio * share;
    const { depth, runoff, evaporated } = integrate(prev.depth, added / area / minutes, limit, minutes);
    const loss = area * evaporated,
      drained = area * runoff;
    return {
      area,
      depth,
      added,
      loss,
      drained,
      limit,
      ratio,
      input: prev.input + added,
      retained: depth * area,
      evaporated: prev.evaporated + loss,
      runoff: prev.runoff + drained,
    };
  }
  // A seek can narrow the visible prefix of a run. Do not use the
  // room at the cursor to reconstruct any of the earlier minutes.
  const cache = new WeakMap();
  function read(day, model = 'site', at = day.at) {
    const { entry, run, log } = day;
    if (!Number.isInteger(at) || at < entry.at || at > day.at || !Object.hasOwn(regions, model)) return null;
    if (!cache.has(run)) cache.set(run, {});
    const tracks = cache.get(run);
    const track = (tracks[model] ??= {
      at: entry.at,
      row: 0,
      points: [dry(D.thermalAt(run, entry.at).area * share)],
    });
    while (track.at < at) {
      const visit = log[track.row];
      if (!visit || track.at < visit.at || track.at >= visit.end) throw new RangeError('forehead visit');
      const c = conditions(visit, model);
      const sweat = run.data.sweat;
      while (track.at < Math.min(visit.end, at)) {
        const t = track.at;
        track.points.push(advance(track.points.at(-1), Math.max(0, sweat[t + 1] - sweat[t]), c));
        track.at++;
      }
      if (track.at === visit.end) track.row++;
    }
    return track.points[at - entry.at];
  }
  function balance(day, model, fabric, at = day.at) {
    const face = read(day, model, at),
      shirt = G.read(day, fabric, at);
    if (!face || !shirt) return null;
    return { face, shirt, other: Math.max(0, shirt.outside - face.input) };
  }
  // Isolated forecast at the current minute. Both alternatives have
  // the same prefix (including the optional workload). Only air speed
  // during recovery changes. This never commits a trip to the bike.
  function pair(day, { watts, work, rest, air, temperature = day.temperature, humidity = day.humidity }) {
    const H = S.HomeDay;
    if (!Number.isInteger(work) || work < 0 || work > 60 || !Number.isInteger(rest) || rest < 1 || rest > 60)
      throw new RangeError('forehead duration');
    let common = H.climate(day, temperature, humidity);
    if (work) {
      common = H.stage(
        common,
        { legs: [], position: S.HomeMap.stations.bike[0] },
        { id: 'bike', input: { kind: 'ergometer', amount: watts, duration: work } },
      );
    }
    const split = common.at;
    const recover = (speed) =>
      H.evaluate(
        H.stage(
          H.climate(common, temperature, humidity, speed),
          { legs: [] },
          { id: 'wait', input: { duration: rest } },
        ),
      );
    const room = recover(day.air),
      fan = recover(air);
    const clipped = !!work && D.thermalAt(room.run, day.at).capped;
    return { room, fan, split, begin: day.at, clipped };
  }
  // Export interval conditions on (minute - 1, minute] and cumulative
  // volumes since entry. The first row of a forecast is its initial state.
  function csv(day, model = 'site', fabric = 'cotton', forecast = null) {
    const lines = [
      [
        'branch',
        'minute',
        'clock_minute',
        'model',
        'fabric',
        'area_cm2',
        'temperature_c',
        'humidity_pct',
        'air_m_s',
        'ratio',
        'body_extra_ml',
        'shirt_intake_ml',
        'other_ml',
        'forehead_input_ml',
        'retained_ml',
        'evaporated_ml',
        'runoff_ml',
        'mean_depth_um',
        'added_ul_min',
        'evaporated_ul_min',
        'runoff_ul_min',
        'capacity_ul_min',
      ].join(','),
    ];
    const begin = forecast ? forecast.begin : day.entry.at;
    for (const branch of forecast ? ['room', 'fan'] : ['history']) {
      const d = forecast ? forecast[branch] : day;
      let i = 0;
      for (let at = begin; at <= d.at; at++) {
        const { face, shirt, other } = balance(d, model, fabric, at);
        while (i < d.log.length && d.log[i].end < at) i++;
        const row = at > begin ? d.log[i] : null;
        const fixed = (v) => v.toFixed(8);
        lines.push(
          [
            branch,
            at,
            (d.start + at) % 1440,
            model,
            fabric,
            fixed(face.area * 10000),
            ...(row ? [row.temperature, row.humidity, row.air, fixed(face.ratio)] : ['', '', '', '']),
            ...[
              shirt.input,
              shirt.input - shirt.outside,
              other,
              face.input,
              face.retained,
              face.evaporated,
              face.runoff,
              face.depth,
            ].map(fixed),
            ...(row
              ? [face.added, face.loss, face.drained, face.limit * face.area].map((v) => fixed(v * 1000))
              : ['', '', '', '']),
          ].join(','),
        );
      }
    }
    return new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  S.HomeForehead = Object.freeze({
    share,
    depthLimit,
    regions,
    transfer,
    integrate,
    dry,
    advance,
    conditions,
    read,
    balance,
    pair,
    csv,
  });
})(globalThis);
