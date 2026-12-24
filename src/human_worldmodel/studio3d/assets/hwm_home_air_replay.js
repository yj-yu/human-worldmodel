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
  function poseAt(clip, at) {
    let f = clip.cross;
    if (clip.kind === 'action') {
      const mid = (at - clip.at + 0.5) / clip.cfg.kept;
      f = (clip.clock.timeline?.seek(mid) ?? mid) / clip.clock.end;
    }
    const { scene } = S.HomeJourney.sampleClip(clip, f);
    const point = S.HomeActor.airway(scene);
    return { point, cell: R.mesh().cell(...point), weights: R.stencil(...point) };
  }
  function schedule(track) {
    const { start, day, clips } = track;
    const { oxygen, ventilation } = day.run.data;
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
        const rate = (i) =>
          row.id === 'balcony' ? 0 : A.source(oxygen[i], day.person.mass, row.temperature);
        const { outdoor } = P.boundary(row.ambient, day.start + at);
        series.push({
          at,
          id: row.id,
          point,
          locate: () => poseAt(c, at),
          source: t.cell(...point),
          room: row,
          outdoor,
          litres0: ventilation[at],
          litres1: ventilation[at + 1],
          first: rate(at),
          last: rate(at + 1),
        });
      }
    }
    if (series.length !== day.at - start.at || !series.length) throw new RangeError('empty room route');
    return series;
  }
  const arm = (day) => R.state(A.read(day).ppm, P.read(day).indoor);
  function snapshot(state, budget = null, breath = null) {
    const { co2, pm, inspired } = state;
    return {
      co2: new Float32Array(co2),
      pm: new Float32Array(pm),
      inspired: new Float32Array(inspired),
      mean: { co2: R.mean(co2), pm: R.mean(pm), inspired: R.mean(inspired) },
      breath: breath ?? {
        path: 0,
        litres: 0,
        box: 0,
        indoor: pm[0],
        minute: 0,
        cell: 0,
        blend: 0,
        cellStep: 0,
        blendStep: 0,
      },
      budget,
    };
  }
  // Keep the entire fixed grid alive while a walker steps outside.
  // Integrate mobile probes only against the current supply. Each
  // substep closes its mass budgets before we change source again.
  function crossing(solver, state, row) {
    const {
      litres0,
      litres1,
      source,
      outdoor,
      first,
      last,
      face: { cell, weights },
    } = row;
    const parts = S.HomeDay.airSlices(row.room);
    const fixed = state.inspired;
    const mobile = { cell: 0, blend: 0, path: 0 };
    const total = {};
    let index = 0,
      resume = null,
      leftCell,
      leftBlend;
    return (deadline) => {
      while (index < parts.length) {
        const { from, to, outside } = parts[index];
        const span = to - from;
        const a = litres0 + (litres1 - litres0) * from,
          b = litres0 + (litres1 - litres0) * to;
        if (!resume) {
          leftCell = fixed[cell];
          leftBlend = R.sample(fixed, weights);
          const q = (t) => (outside ? 0 : first + (last - first) * t);
          resume = solver.begin(state, source, outdoor, q(from), q(to), a, b, span);
        }
        const one = resume(deadline);
        if (!one) return null;
        const air = outside ? P.openAir(outdoor, a, b) * span : null;
        mobile.path += air ?? one.passed;
        mobile.cell += air ?? fixed[cell] - leftCell;
        mobile.blend += air ?? R.sample(fixed, weights) - leftBlend;
        // 'near' is a time mean. Other fields are extensive.
        for (const key in one) {
          const increment = key === 'near' ? span * (outside ? outdoor : one.near) : one[key];
          total[key] = (total[key] ?? 0) + increment;
        }
        resume = null;
        if (++index < parts.length && deadline !== Infinity && performance.now() >= deadline) return null;
      }
      return { ...total, mobile };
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
    const primary = arm(start);
    let alternate = arm(start);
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
    // At most one partly integrated minute per trajectory. History and
    // export stay on snapshots until both arms finish the same minute.
    const pending = [null, null];
    function begin(compare) {
      const state = compare ? alternate : primary,
        history = compare ? other : actual;
      const row = rows[history.length - 1];
      const { litres0, litres1, outdoor, room } = row;
      // Resolve each position once, within the same time budget as
      // transport. Reuse it for both arms. CO₂ stays at row.source.
      const { cell, weights } = (row.face ??= row.locate());
      const fixed = state.inspired;
      const leftCell = fixed[cell],
        leftBlend = R.sample(fixed, weights);
      const solver = use(row, compare);
      const resume = room.outdoorWalk
        ? crossing(solver, state, row)
        : solver.begin(state, row.source, outdoor, row.first, row.last, litres0, litres1);
      return (deadline) => {
        const budget = resume(deadline);
        if (!budget) return false;
        // One increment at the occupied cell per completed minute. Never
        // difference cumulative readings at two different positions. Keep
        // the well-mixed diary as an independent same-window comparison.
        const prior = history.at(-1).breath;
        // Keep the stationary grid probes. Once the breathing point is
        // outside the box the mobile probes all see the same boundary.
        const air = row.id === 'balcony' ? P.openAir(outdoor, litres0, litres1) : null;
        const pathStep = budget.mobile?.path ?? air ?? budget.passed;
        const cellStep = budget.mobile?.cell ?? air ?? fixed[cell] - leftCell;
        const blendStep = budget.mobile?.blend ?? air ?? R.sample(fixed, weights) - leftBlend;
        const rates = P.rates(compare ? { ...room, opening: override } : room);
        const box = P.step(rates, prior.indoor, outdoor, litres0, litres1);
        const walk = room.outdoorWalk
          ? P.walkDose(room, rates, prior.indoor, outdoor, litres0, litres1)
          : null;
        history.push(
          snapshot(state, budget, {
            path: prior.path + pathStep,
            minute: pathStep,
            cellStep,
            blendStep,
            cell: prior.cell + cellStep,
            blend: prior.blend + blendStep,
            litres: prior.litres + 0.5 * (litres0 + litres1),
            box: prior.box + (walk?.inspired ?? air ?? box.inspired),
            indoor: box.indoor,
          }),
        );
        return true;
      };
    }
    function change(opening) {
      if (!Number.isInteger(opening) || opening < 0 || opening > 100) throw new RangeError('window');
      if (override === opening) return;
      override = opening;
      pending[1] = null;
      other.splice(1);
      // Restart from the original doubles, avoiding round-off from
      // back-projecting the displayed spatial mean into the grid.
      alternate = arm(start);
    }
    function advance(until = day.at, budget = Infinity) {
      const end = Math.min(rows.length, until - start.at);
      const deadline = budget === Infinity ? Infinity : performance.now() + budget;
      while (actual.length <= end || other.length <= end) {
        const branch = actual.length > other.length ? 1 : 0;
        pending[branch] ??= begin(branch === 1);
        if (!pending[branch](deadline)) break;
        pending[branch] = null;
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
  function csv(run, place, start, breathing = false, method = 'path') {
    if (!['path', 'cell', 'blend'].includes(method)) throw new RangeError('sampling method');
    const extra = breathing && method !== 'path';
    if (run.current() !== run.end) throw new RangeError('incomplete room forecast');
    const header =
      'absolute_minute,elapsed_min,sensor_x_m,sensor_y_m,sensor_z_m,case,co2_ppm,pm25_ug_m3,volume_mean_co2_ppm,volume_mean_pm25_ug_m3,' +
      'diffusivity_m2_s,preceding_activity,opening_pct,ach,cadr_m3_h,outdoor_pm25_ug_m3,source_x_m,source_y_m,source_z_m,co2_emitted_L,co2_in_L,co2_out_L,pm25_in_ug,pm25_out_ug,pm25_deposited_ug,pm25_filtered_ug,inlet';
    const columns = breathing
      ? ',ventilation_start_L_min,ventilation_end_L_min,air_L_cumulative,occupied_cell_mean_pm25_ug_m3,path_pm25_ug_step,path_pm25_ug,fixed_probe_pm25_ug,mean_fixed_pm25_ug,one_room_pm25_ug,one_room_pm25_ug_m3'
      : '';
    const face = extra
      ? ',sampler,face_x_m,face_y_m,face_z_m,face_cell_pm25_ug_step,face_cell_pm25_ug,face_blended_pm25_ug_step,face_blended_pm25_ug'
      : '';
    const rows = [header + columns + face];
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
            ...(breathing
              ? [
                  q?.litres0 ?? '',
                  q?.litres1 ?? '',
                  item.breath.litres,
                  q?.id === 'balcony' ? q.outdoor : (b?.near ?? ''),
                  i ? item.breath.minute : '',
                  item.breath.path,
                  item.inspired[place.index],
                  item.mean.inspired,
                  item.breath.box,
                  item.breath.indoor,
                ]
              : []),
            ...(extra
              ? [
                  method,
                  ...(q ? q.face.point : ['', '', '']),
                  i ? item.breath.cellStep : '',
                  item.breath.cell,
                  i ? item.breath.blendStep : '',
                  item.breath.blend,
                ]
              : []),
          ]
            .map(label)
            .join(','),
        );
      }
    return rows.join('\n') + '\n';
  }
  S.HomeAirReplay = Object.freeze({ sites, sensor, position, poseAt, schedule, create, csv });
})(globalThis);
