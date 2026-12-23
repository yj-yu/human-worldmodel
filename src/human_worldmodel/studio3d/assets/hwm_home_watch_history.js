/* Independent eight-second optical experiments at already reached minute
 * boundaries. The shared physiological solver supplies rates and step timing.
 * All motion amplitudes here are assumptions, never estimated sensor noise. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    O = S.HomeOptics;
  const actions = {
    initial: ['시작', 'Start'],
    rest: ['휴식', 'Rest'],
    walk: ['걷기', 'Walking'],
    run: ['달리기', 'Running'],
    ergometer: ['자전거', 'Bike'],
    cycle: ['사이클', 'Cycling'],
    lift: ['근력 운동', 'Lifting'],
    meal: ['식사', 'Meal'],
    water: ['물', 'Water'],
    coffee: ['커피', 'Coffee'],
    asleep: ['수면', 'Sleep'],
    wash: ['씻기', 'Washing'],
    dishes: ['설거지', 'Dishes'],
    cook: ['조리', 'Cooking'],
    void: ['배뇨', 'Voiding'],
    stress: ['긴장', 'Stress'],
    desk: ['책상', 'Desk'],
  };
  const kinds = new Set(Object.keys(actions).filter((k) => !['initial', 'rest', 'desk'].includes(k)));
  // Rates describe the preceding interval (i-1,i]. Meals and other longer
  // actions use their recorded duration. The entry pulse has no motion history.
  function timeline(day) {
    const n = day.at;
    if (!Number.isInteger(n) || n < 0 || n > 1440) throw new RangeError('watch day');
    const points = Array.from({ length: n + 1 }, (_, i) => ({
      i,
      minute: day.start + i,
      hr: day.run.data.hr[i],
      breaths: day.run.data.breaths[i],
      action: i ? 'rest' : 'initial',
      source: 'none',
      rhythm: null,
      watts: null,
    }));
    function assign(event, from, to) {
      if (from >= n || !kinds.has(event?.kind)) return;
      for (let i = from + 1; i <= Math.min(n, to); i++) {
        const p = points[i];
        if (!p) continue;
        const ac = event.kind;
        // Overlapping intake/stress must not replace the physical rhythm.
        if (p.source !== 'none' && !['ergometer', 'walk', 'run'].includes(ac)) continue;
        p.action = ac;
        if (ac === 'ergometer') {
          p.source = event.rpm == null ? 'default_rpm' : 'rpm';
          p.rhythm = event.rpm ?? S.HomePedal.defaultRPM;
          p.watts = event.amount;
        } else if (ac === 'walk' || ac === 'run') {
          const spm = day.run.data.stepRate[i];
          if (spm >= O.first && spm <= O.last) {
            p.source = 'step_rate';
            p.rhythm = spm;
          }
        }
      }
    }
    // An imported world can already have elapsed time at the doorway.
    // Only the apartment log describes visits after the doorway.
    const entry = day.entry;
    for (const e of entry.events) {
      if (e.at >= n || e.at >= entry.at) continue;
      assign(e, e.at, Math.min(entry.at, e.at + (e.duration || 1)));
    }
    for (const row of day.log) {
      if (row.at >= n) break;
      if (!row.action && row.id === 'desk') {
        for (let i = row.at + 1; i <= Math.min(row.end, n); i++) points[i].action = 'desk';
      } else assign(row.action, row.at, row.end);
    }
    return points;
  }
  function settings(p, strength) {
    return {
      hr: p.hr,
      breaths: p.breaths,
      cadence: p.rhythm === null ? 114 : Math.round(p.rhythm),
      artifact: p.rhythm === null ? 0 : strength,
    };
  }
  // Store three rates only. A full day of signal arrays would pin tens of
  // megabytes of typed array buffers even when the chart is hidden.
  function compact(read) {
    return { optical: read.optical, discount: read.discount, learned: read.learned };
  }
  function create(day) {
    const points = timeline(day),
      n = points.length;
    // Retain the still estimates across adjustments. A moving point has at
    // most one additional cache entry, independent of the number of edits.
    const still = new Array(n),
      active = new Array(n);
    let strength = 120,
      head = 0;
    function change(value) {
      if (!Number.isInteger(value) || value < 0 || value > 200) throw new RangeError('watch motion');
      if (value !== strength) {
        strength = value;
        active.fill(undefined);
        head = 0;
      }
    }
    const cache = (i) => (points[i].rhythm === null || strength === 0 ? still : active);
    function sample(i) {
      const r = O.sample(settings(points[i], strength));
      cache(i)[i] = compact(r);
      return r;
    }
    function fill(maximum, budget = Infinity) {
      const start = performance.now();
      for (let amount = 0; head < n && amount < maximum; head++) {
        if (cache(head)[head]) continue;
        sample(head);
        amount++;
        if (performance.now() - start >= budget) {
          head++;
          break;
        }
      }
      return head === n;
    }
    const get = (i) => cache(i)[i];
    const ready = () => head === n;
    function rows() {
      if (!ready()) throw new RangeError('pending watch history');
      return points.map((p, i) => ({ ...p, ...get(i) }));
    }
    return {
      points,
      sample,
      fill,
      change,
      get,
      ready,
      rows,
      get progress() {
        return head / n;
      },
      get strength() {
        return strength;
      },
    };
  }

  function summary(rows, key) {
    // Report one snapshot per elapsed minute, excluding the initial baseline.
    let total = 0,
      count = 0,
      peak = 0,
      worst = 0;
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i],
        err = Math.abs(r.hr - r[key]);
      total += err;
      if (r.rhythm !== null) count++;
      if (r.hr > rows[peak].hr) peak = i;
      if (i === 1 || err > Math.abs(rows[worst].hr - rows[worst][key])) worst = i;
    }
    return { mae: rows.length === 1 ? null : total / (rows.length - 1), count, peak, worst };
  }
  function csv(session, key) {
    if (!O.types.includes(key)) throw new RangeError('watch estimator');
    const lines = [
      'elapsed_minutes,simulation_minute,body_hr_bpm,body_breaths_per_min,activity,power_W,rhythm_source,rhythm_per_min,assumed_motion_per_min,assumed_motion_percent,optical_bpm,discount_bpm,learned_bpm,displayed_method,displayed_minus_body_bpm',
    ];
    for (const r of session.rows()) {
      const config = settings(r, session.strength);
      lines.push(
        [
          r.i,
          r.minute,
          r.hr,
          r.breaths,
          r.action,
          r.watts,
          r.source,
          r.rhythm,
          r.rhythm === null ? null : config.cadence,
          config.artifact,
          r.optical,
          r.discount,
          r.learned,
          key,
          r[key] - r.hr,
        ]
          .map((v) => (typeof v === 'number' ? String(+v.toFixed(8)) : (v ?? '')))
          .join(','),
      );
    }
    return new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  S.HomeWatchHistory = Object.freeze({
    timeline,
    create,
    settings,
    summary,
    csv,
    label: (key, t) => t(...actions[key]),
  });
})(globalThis);
