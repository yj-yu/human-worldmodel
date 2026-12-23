/* Project an arbitrary household route onto the conservative room grid.
 * Each minute uses the same metabolic time series for both window choices.
 * Neither transport writes to the route, its body, or the saved day. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    R = S.HomeRoomFlow,
    A = S.HomeAir,
    P = S.HomeParticles;
  const sites = {
    window: [-0.965, -2.876],
    table: [-2.52, -1.15],
    bed: [3.47, -2.45],
    bike: [0.34, 2.67],
    bath: [3.45, 2.38],
  };
  // Use the actor's support point at the middle of the minute. The
  // heights approximate breathing zones at this grid spacing.
  function position(clip, at) {
    if (clip.kind === 'walk') {
      const { p } = S.HomeFootsteps.sample(clip.guide, clip.cross);
      return [p[0], 1.55, p[1]];
    }
    const { cfg, clock, p, heading } = clip;
    const frac = (at - clip.at + 0.5) / cfg.kept;
    const phase = clock.timeline?.seek(frac) ?? frac;
    const action = { ...cfg, phase };
    const {
      center: [x, z],
      angle,
      chair,
    } = S.HomeActor.floorPose({ p, heading, action });
    if (cfg.kind === 'asleep' && (!chair || chair.recline > 0.5)) return [x, 0.88, z - 0.51];
    const seated = ['table', 'desk', 'sofa', 'toilet', 'bed'].includes(cfg.id);
    const offset = cfg.id === 'bike' ? 0.28 : 0.12;
    return [x + offset * Math.sin(angle), seated ? 1.17 : 1.55, z - offset * Math.cos(angle)];
  }
  function schedule(track) {
    const { start, day, clips } = track;
    const { oxygen } = day.run.data;
    const t = R.mesh(),
      series = [];
    const timed = clips.filter((c) => c.kind === 'action' || (c.kind === 'walk' && Number.isFinite(c.cross)));
    let j = 0;
    for (const row of day.log) {
      if (row.end <= start.at) continue;
      for (let at = row.at; at < row.end; at++) {
        while (j < timed.length && timed[j].day.at <= at) j++;
        const c = timed[j];
        if (!c || c.at > at || at !== start.at + series.length) throw new RangeError('route clock');
        const point = position(c, at);
        const rate = (i) => A.source(oxygen[i], day.person.mass, row.temperature);
        const { outdoor } = P.boundary(row.ambient, day.start + at);
        series.push({
          at,
          id: row.id,
          point,
          source: t.cell(...point),
          room: row,
          outdoor,
          first: rate(at),
          last: rate(at + 1),
        });
      }
    }
    if (series.length !== day.at - start.at || !series.length) throw new RangeError('empty room route');
    return series;
  }
  const arm = (day) => R.state(A.read(day).ppm, P.read(day).indoor);
  function snapshot(state, budget = null) {
    const { co2, pm } = state;
    return {
      co2: new Float32Array(co2),
      pm: new Float32Array(pm),
      mean: { co2: R.mean(co2), pm: R.mean(pm) },
      budget,
    };
  }
  // Chunk the two trajectories. A long sleep should never block the
  // pointer until morning. Only the cursor, charts and CSV use snapshots.
  function create(track, diffusion = 0.012, reverse = false) {
    const { start, day } = track,
      rows = schedule(track);
    // A latch at the final instant changes the visible aperture, even
    // though the last saved transfer still belongs to the previous minute.
    const terminal = {
      at: day.at,
      room: day,
      first: A.source(day.run.data.oxygen[day.at], day.person.mass, day.temperature),
      outdoor: P.boundary(day.ambient, day.start + day.at).outdoor,
    };
    const solver = new Map();
    const primary = arm(start),
      alternate = arm(start);
    const actual = [snapshot(primary)],
      other = [snapshot(alternate)];
    let override = rows.some((r) => r.room.opening > 0) ? 0 : 100;
    function use(row, compare) {
      const { room } = row;
      const opening = compare ? override : room.opening;
      const key = opening + '-' + room.maxAch + '-' + room.cadr;
      if (!solver.has(key)) {
        if (solver.size >= 8) solver.delete(solver.keys().next().value);
        solver.set(key, R.transport({ ...room, opening }, diffusion, reverse));
      }
      return solver.get(key);
    }
    function step(compare) {
      const state = compare ? alternate : primary,
        history = compare ? other : actual;
      const row = rows[history.length - 1];
      const budget = use(row, compare).advance(state, row.source, row.outdoor, row.first, row.last);
      history.push(snapshot(state, budget));
    }
    function change(opening) {
      if (!Number.isInteger(opening) || opening < 0 || opening > 100) throw new RangeError('window');
      if (override === opening) return;
      override = opening;
      other.splice(1);
      alternate.co2.fill(other[0].mean.co2);
      alternate.pm.fill(other[0].mean.pm);
    }
    function advance(until = day.at, budget = Infinity) {
      const end = Math.min(rows.length, until - start.at);
      const deadline = budget === Infinity ? Infinity : performance.now() + budget;
      while (actual.length <= end || other.length <= end) {
        if (actual.length <= other.length) step(false);
        else step(true);
        if (deadline !== Infinity && performance.now() >= deadline) break;
      }
      return current();
    }
    function current() {
      return start.at + Math.min(actual.length, other.length) - 1;
    }
    function frame(at, compare = false) {
      if (!Number.isInteger(at) || at < start.at || at > current()) return null;
      const i = at - start.at;
      const row = rows[i] ?? terminal;
      return {
        at,
        row,
        actual: actual[i],
        other: other[i],
        shown: compare ? other[i] : actual[i],
        field: use(row, compare).field,
        opening: compare ? override : row.room.opening,
        compare,
      };
    }
    return {
      rows,
      actual,
      other,
      advance,
      current,
      frame,
      change,
      diffusion,
      reverse,
      start: start.at,
      end: day.at,
      get override() {
        return override;
      },
    };
  }
  function sensor(x, y, z) {
    const t = R.mesh(),
      index = t.cell(x, y, z);
    return { index, x: t.x[index], y: t.y[index], z: t.z[index] };
  }
  function csv(run, place, start) {
    if (run.current() !== run.end) throw new RangeError('incomplete room forecast');
    const header =
      'absolute_minute,elapsed_min,sensor_x_m,sensor_y_m,sensor_z_m,case,co2_ppm,pm25_ug_m3,volume_mean_co2_ppm,volume_mean_pm25_ug_m3,' +
      'diffusivity_m2_s,preceding_activity,opening_pct,ach,cadr_m3_h,outdoor_pm25_ug_m3,source_x_m,source_y_m,source_z_m,co2_emitted_L,co2_in_L,co2_out_L,pm25_in_ug,pm25_out_ug,pm25_deposited_ug,pm25_filtered_ug,inlet';
    const rows = [header];
    const label = (v) => (typeof v === 'number' ? Number(v.toFixed(8)) : v);
    for (let i = 0; i < run.actual.length; i++)
      for (const compare of [false, true]) {
        const item = (compare ? run.other : run.actual)[i],
          q = run.rows[i - 1];
        const opening = compare ? run.override : q?.room.opening;
        const b = item.budget;
        const after = q
          ? [
              q.id,
              opening,
              A.exchange({ ...q.room, opening }),
              q.room.cadr,
              q.outdoor,
              ...q.point,
              b.emitted / 1000,
              b.gasIn / 1000,
              b.gasOut / 1000,
              b.dustIn,
              b.dustOut,
              b.deposited,
              b.filtered,
            ]
          : Array(15).fill('');
        rows.push(
          [
            start + run.start + i,
            i,
            place.x,
            place.y,
            place.z,
            compare ? 'alternate' : 'plan',
            item.co2[place.index],
            item.pm[place.index],
            item.mean.co2,
            item.mean.pm,
            run.diffusion,
            ...after,
            run.reverse ? 'upper' : 'lower',
          ]
            .map(label)
            .join(','),
        );
      }
    return rows.join('\n') + '\n';
  }
  S.HomeAirReplay = Object.freeze({ sites, sensor, position, schedule, create, csv });
})(globalThis);
