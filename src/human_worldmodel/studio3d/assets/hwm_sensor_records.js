/* Local meal-relative sensor records. No strings from the file enter HTML.
 * The baseline, observations and later evaluation points are separate. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    A = S.MealSensor;
  const limit = 65536;
  const header = 'minute,glucose';
  const cell = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;
  function requireValue(ok, msg) {
    if (!ok) throw RangeError(msg);
  }
  function read(text) {
    requireValue(typeof text === 'string' && text.length <= limit, 'size');
    const lines = text.trim().split(/\r\n?|\n/);
    const title = lines
      .shift()
      .trim()
      .toLowerCase()
      .split(',')
      .map((x) => x.trim())
      .join(',');
    requireValue(title === header, 'header');
    requireValue(lines.length && lines.length <= 301, 'length');
    const byTime = new Map();
    for (const line of lines) {
      const row = line.split(',').map((s) => s.trim());
      requireValue(row.length === 2 && row.every((s) => cell.test(s)), 'number');
      const [minute, y] = row.map(Number);
      requireValue(minute >= -15 && minute <= 122.5, 'time');
      requireValue(A.validGlucose(y), 'level');
      if (!byTime.has(minute)) byTime.set(minute, []);
      byTime.get(minute).push(y);
    }
    const values = Array.from(byTime, ([minute, g]) => ({ minute, glucose: A.median(g) })).sort(
      (a, b) => a.minute - b.minute,
    );
    const start = A.baselineOf(values);
    requireValue(start, 'baseline');
    const points = values.filter((p) => p.minute > 0);
    requireValue(
      points.some((p) => p.minute <= 30),
      'prefix',
    );
    const kind = text.trim().replace(/\r/g, '') === template().trim() ? 'demo' : 'file';
    return { kind, ...start, points };
  }
  function manual(baseline) {
    requireValue(A.validGlucose(baseline), 'baseline');
    return { kind: 'manual', source: 'assumed', baseline, points: [] };
  }
  function reference(run, event) {
    const { at } = event;
    const read = (t) => Number(run.data.glucose[at + t].toFixed(1));
    const points = [5, 10, 15, 20, 25, 30, 60, 120]
      .filter((t) => at + t <= run.n)
      .map((minute) => ({ minute, glucose: read(minute) }));
    requireValue([read(0), ...points.map((p) => p.glucose)].every(A.validGlucose), 'level');
    return { kind: 'simulated', source: 'zero', baseline: read(0), points };
  }
  function existing(run, event, readings) {
    const values = readings
      .filter(
        (p) =>
          A.validGlucose(p.glucose) &&
          p.minute >= event.at - 15 &&
          p.minute <= event.at + 122.5 &&
          p.minute <= run.n,
      )
      .map(({ minute, glucose }) => ({ minute: minute - event.at, glucose }));
    const start = A.baselineOf(values);
    const points = values.filter((p) => p.minute > 0);
    if (!start && !points.length) return null;
    return {
      kind: 'readings',
      ...(start || { baseline: Number(run.data.glucose[event.at].toFixed(1)), source: 'assumed' }),
      points,
    };
  }
  function edit(state, t, glucose) {
    requireValue(Number.isFinite(t) && t >= 0 && t <= 30, 'time');
    requireValue((t > 0 && glucose === null) || A.validGlucose(glucose), 'level');
    const next = { ...state };
    if (['simulated', 'demo', 'edited'].includes(state.kind)) next.kind = 'edited';
    else if (state.kind !== 'manual') next.kind = 'modified';
    if (t === 0) {
      next.baseline = glucose;
      next.source = 'manual';
    } else {
      next.points = state.points.filter((p) => p.minute !== t);
      if (glucose !== null) next.points.push({ minute: t, glucose });
      next.points.sort((a, b) => a.minute - b.minute);
    }
    return next;
  }
  function later(record, t) {
    return (
      record.points
        .filter((p) => Math.abs(t - p.minute) <= 2.5)
        .sort((a, b) => Math.abs(a.minute - t) - Math.abs(b.minute - t) || a.minute - b.minute)[0] || null
    );
  }
  function template() {
    return header + '\n-15,94\n-10,96\n-5,95\n5,95\n10,97\n15,102\n20,108\n25,116\n30,123\n60,132\n120,104\n';
  }
  function csv(projection, record, reveal) {
    const columns = [
      'source',
      'baseline_source',
      'baseline_mg_dl',
      'cutoff_min',
      'n_prefix',
      'target_min',
      'method',
      'predicted_change_mg_dl',
      'lower_mg_dl',
      'upper_mg_dl',
      'outside_training_range',
      'observed_min',
      'observed_change_mg_dl',
      'absolute_error_mg_dl',
    ];
    const rows = [columns];
    for (const v of projection.targets()) {
      const observed = reveal ? later(record, v.minute) : null;
      const actual = observed ? observed.glucose - record.baseline : null;
      for (const k of A.methods) {
        const y = v[k],
          band = v.band[k];
        rows.push([
          record.kind,
          record.source,
          record.baseline,
          projection.cutoff,
          projection.count,
          v.minute,
          k,
          y.toFixed(6),
          band == null ? '' : (y - band).toFixed(6),
          band == null ? '' : (y + band).toFixed(6),
          +v.outside,
          observed?.minute ?? '',
          observed ? actual.toFixed(6) : '',
          observed ? Math.abs(actual - y).toFixed(6) : '',
        ]);
      }
    }
    return rows.map((row) => row.join(',')).join('\n') + '\n';
  }
  S.SensorRecords = Object.freeze({ read, reference, existing, manual, edit, later, template, limit, csv });
})(globalThis);
