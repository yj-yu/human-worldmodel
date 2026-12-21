/* Early observations condition kinematics. Only the chosen activity
 * enters the whole-body schedule. No joint angle predicts blood chemistry. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics;
  const prefix = S.RunModel.prefix;
  const header = 'phase_pct,hip_deg,knee_deg,ankle_deg';
  function read(text) {
    if (typeof text !== 'string' || text.length > 16384) throw new RangeError('size');
    const rows = text
      .replace(/^\uFEFF/, '')
      .trim()
      .split(/\r?\n/);
    if (rows.shift() !== header || rows.length !== prefix.length) throw new RangeError('columns');
    const values = [[], [], []];
    rows.forEach((row, i) => {
      const cells = row.split(',').map((s) => s.trim());
      if (
        cells.length !== 4 ||
        cells.some((c) => !/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(c)) ||
        Number(cells[0]) !== prefix[i]
      )
        throw new RangeError('phases');
      for (let j = 0; j < 3; j++) {
        const v = Number(cells[j + 1]);
        if (!Number.isFinite(v) || Math.abs(v) > 180) throw new RangeError('angles');
        values[j].push(v);
      }
    });
    return values;
  }
  const num = (v) => (Number.isFinite(v) ? String(Number(v.toFixed(6))) : '');
  function template(head) {
    return (
      [header, ...prefix.map((p, k) => [p, ...head.map((row) => num(row[k]))].join(','))].join('\r\n') + '\r\n'
    );
  }
  function csv(group, head) {
    const { model: m } = group;
    const cols = [
      'phase_pct',
      'input_kmh',
      'source_kmh',
      'wind_ms',
      'cadence_spm',
      'contact_side',
      'vertical_bw',
      'forward_bw',
      'com_height_from_strike_mm',
      'com_advance_from_strike_mm',
    ];
    for (const type of ['observed', 'speed', 'estimate'])
      for (const joint of ['hip', 'knee', 'ankle']) cols.push(type + '_' + joint + '_deg');
    const rows = [cols];
    for (let i = 0; i < 100; i++) {
      const f = m.force(i),
        index = prefix.indexOf(i);
      const measured = head && index >= 0 ? head.map((row) => num(row[index])) : ['', '', ''];
      rows.push([
        i,
        m.speed,
        m.source,
        m.wind,
        num(m.cadence),
        f.side || 'flight',
        num(f.vertical),
        num(f.forward),
        num(1000 * f.height),
        num(1000 * f.advance),
        ...measured,
        ...m.prior.map((row) => num(row[i])),
        ...m.conditional.map((row) => num(row[i])),
      ]);
    }
    return rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
  }

  function windowFor(run, at, kind = 'run') {
    const movement = run.events.filter((e) => D.events[e.kind].exercise);
    const active = movement.find((e) => e.at <= at && at < e.at + e.duration);
    const next = Math.min(1440, ...movement.filter((e) => e.at > at).map((e) => e.at));
    const max = Math.min(next - at, D.maxDuration(kind));
    const duration = Math.min(active ? active.at + active.duration - at : 15, max);
    return { active, max, duration };
  }
  function branch(st, speed, duration) {
    return changeExercise(st, D.makeEvent('run', st.minute, { amount: speed, duration }), 'stepRate');
  }
  // Both labs replace just this part of the ongoing exercise. Preserve
  // earlier activity, the unfinished tail and all unrelated events.
  function changeExercise(st, target, key) {
    const run = st.result.current,
      at = st.minute;
    const { duration } = target;
    const { active, max } = windowFor(run, at, target.kind);
    if (!Number.isInteger(duration) || duration < 1 || duration > max) throw new RangeError('window');
    const end = at + duration;
    if (at !== target.at || !D.events[target.kind].exercise) throw new RangeError('window');
    const events = [target];
    const history = run.events.map((_, i) => st.assumed?.[i] || []);
    const assumptions = [[]];
    const remaining = active ? active.at + active.duration - end : 0;
    if (
      active?.kind === target.kind &&
      !active.grade &&
      active.amount === target.amount &&
      active.rpm === target.rpm &&
      remaining >= 0
    )
      throw new RangeError('unchanged');
    if (remaining > 0) {
      events.push({ ...active, at: end, duration: remaining });
      assumptions.push(history[run.events.indexOf(active)].filter((k) => k !== 'duration'));
    }
    const preview = S.WorldSession.intervene(run, at, {
      mode: active ? 'stop' : 'add',
      stop: active ? ['exercise'] : [],
      events,
      history,
      assumptions,
    });
    return { preview, tick: end, key };
  }
  S.RunTrial = Object.freeze({ read, template, csv, windowFor, branch, changeExercise });
})(globalThis);
