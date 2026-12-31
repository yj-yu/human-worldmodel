/* Local five-second summaries. No dates, names, persistence or uploads. */
(function (S) {
  'use strict';
  const { check, deep, exact } = S.EffortMath;
  const model = S.EffortOnset;
  const muscles = ['gm', 'rf', 'vl', 'st', 'bf', 'mg', 'sol', 'ta'];
  const emg = ['left', 'right'].flatMap((side) => muscles.map((m) => side + '_' + m));
  const acc = ['waist', 'chest', 'left_ankle', 'right_ankle'];
  const fields = { waist: ['waist'], motion: acc, emg, both: emg.concat(acc) };
  const indices = {
    waist: [8],
    motion: [8, 9, 10, 11],
    emg: muscles.map((v, j) => j),
    both: Array.from({ length: 12 }, (_, i) => i),
  };
  const limit = 1024 * 1024;
  const header = (kind) => ['end_s', ...fields[kind]].join(',');
  const valid = (k) => Object.hasOwn(fields, k);
  const rowsOf = (x) => x > 0 && Number.isFinite(x);
  function template(kind) {
    check(valid(kind), 'onset-format');
    const rows = [header(kind)];
    for (let j = 1; j <= 24; j++) {
      const row = fields[kind].map((_, k) => {
        const muscle = (kind === 'emg' || kind === 'both') && k < 16;
        const base = muscle ? 0.00012 * (1 + (k % 4) * 0.15) : 2 + (k % 4);
        const scale = j <= 7 || j > 17 ? 1 : 1.5 + (k % 3) * 0.25;
        return +(base * scale * (1 + 0.035 * Math.sin(j + k))).toPrecision(6);
      });
      rows.push([j * 5, ...row].join(','));
    }
    return rows.join('\n') + '\n';
  }
  function parse(text) {
    check(typeof text === 'string' && text.length <= limit, 'onset-size');
    const lines = text
      .replace(/^\uFEFF/, '')
      .replace(/\r\n/g, '\n')
      .replace(/\n$/, '')
      .split('\n');
    const kind = Object.keys(fields).find((k) => header(k) === lines[0]);
    check(kind, 'onset-header');
    const list = lines.slice(1);
    check(list.length >= 9 && list.length <= 720, 'onset-range');
    const raw = list.map((line, i) => {
      const [time, ...items] = line.split(',');
      check(time === String((i + 1) * 5) && items.length === fields[kind].length, 'onset-spacing');
      return items.map((v) => {
        check(
          /^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]{1,3})?$/.test(v) && rowsOf(+v),
          'onset-value',
        );
        return +v;
      });
    });
    return deep({ kind, raw });
  }
  // A local file is stricter than a research recording. All measurements
  // are required so a missing sensor cannot silently become a neutral one.
  function normalize(raw, kind) {
    check(
      valid(kind) &&
        raw.length >= 6 &&
        raw.length <= 12 &&
        exact(raw, raw.length) &&
        raw.every((r) => exact(r, fields[kind].length) && r.every(rowsOf)),
      'onset-input',
    );
    const logs = raw.map((row) => row.map(Math.log2));
    const ref = S.EffortMath.avg(logs.slice(0, 6));
    return logs.map((r) => {
      const z = r.map((v, j) => Math.max(-3, Math.min(3, v - ref[j])));
      if (kind === 'motion' || kind === 'waist') return z;
      return z
        .slice(0, 8)
        .map((x, j) => (x + z[j + 8]) / 2)
        .concat(z.slice(16));
    });
  }
  function local({ kind, raw }) {
    const frames = [];
    for (let i = 0; i + 9 <= raw.length; i += 3) {
      const series = normalize(raw.slice(i, i + 12), kind);
      const now = model.issue(series.slice(0, 9), 'now', kind);
      const later = series.length === 12 ? model.issue(series, 'later', kind) : null;
      frames.push({ issued: 15 + 5 * i, series, now, later, original: null });
    }
    check(frames.length, 'onset-range');
    return deep({ kind, source: 'local', n: null, offset: 30, end: raw.length * 5 - 30, frames });
  }
  const groups = new Map();
  function group(key) {
    check(Object.hasOwn(S.OnsetData.replay, key), 'onset-key');
    if (!groups.has(key)) {
      const frames = model.observed(key, 225);
      groups.set(
        key,
        deep({
          kind: 'both',
          source: 'held',
          n: S.OnsetData.replay[key].n,
          offset: 0,
          end: frames.at(-1).issued + 15,
          frames,
        }),
      );
    }
    return groups.get(key);
  }
  function visible(frame, t) {
    const { issued } = frame;
    const count = Math.floor((t - issued + 15) / 5) + 6;
    const known = count >= 9;
    return {
      issued,
      series: count >= 6 ? frame.series.slice(0, count) : [],
      now: known ? frame.now : null,
      later: count >= 12 ? frame.later : null,
      original: known ? frame.original : null,
    };
  }
  function snapshot(track, elapsed, selection) {
    check(
      Number.isFinite(elapsed) &&
        Number.isInteger(selection) &&
        selection >= 0 &&
        selection < track.frames.length,
      'onset-clock',
    );
    const focus = track.frames[selection];
    // A local candidate is anchored to [0,15) in the illustrative 3D motion.
    // Convert to recording-relative seconds for output and decisions.
    const time = elapsed + (track.source === 'local' ? focus.issued - 15 : 0);
    const list = [];
    for (const f of track.frames) {
      if (f.issued > time) break;
      list.push(visible(f, time));
    }
    return {
      time,
      elapsed,
      selection,
      source: track.source,
      n: track.n,
      kind: track.kind,
      offset: track.offset,
      focus: visible(focus, time),
      list,
      end: track.end,
      anchor: focus.issued - 15,
      delay: focus.series.length === 12,
    };
  }
  function signals(v) {
    const step = v.focus.series.length - 1;
    const live = step >= 5 && v.time < v.anchor + (step - 4) * 5;
    const out = { heat: null, emg: null, motion: null, trace: [], period: 5, at: null };
    if (!live) return out;
    const current = v.focus.series[step];
    if (v.kind === 'emg' || v.kind === 'both') out.emg = out.heat = current.slice(0, 8);
    if (v.kind === 'motion' || v.kind === 'both') out.motion = current.slice(-4);
    if (v.kind === 'waist') out.motion = [current[0], null, null, null];
    out.at = v.anchor + (step - 5) * 5 + v.offset;
    return out;
  }
  function csv(view) {
    const labels = muscles.concat(acc);
    const rows = [
      [
        'source',
        'contributors',
        'as_of_s',
        'start_s',
        'end_s',
        'available_s',
        'kind',
        'sensor_or_model',
        'unit',
        'value',
      ],
    ];
    function append(a, b, stamp, kind, name, unit, value) {
      if (value == null) return;
      rows.push([
        view.source,
        view.n ?? '',
        +(view.time + view.offset).toFixed(5),
        a + view.offset,
        b + view.offset,
        stamp + view.offset,
        kind,
        name,
        unit,
        +value.toFixed(9),
      ]);
    }
    const frames = view.list.slice();
    if (!view.focus.now && view.focus.series.length) frames.push(view.focus);
    for (const f of frames) {
      const start = f.issued - 15;
      f.series.forEach((row, i) => {
        const end = start + 5 * (i - 5);
        row.forEach((x, j) =>
          append(
            end - 5,
            end,
            Math.max(start, end),
            'five_second_input',
            labels[indices[view.kind][j]],
            'fold_vs_reference_ending_at_' + (start + view.offset) + 's',
            2 ** x,
          ),
        );
      });
      if (!f.now) continue;
      append(start, f.issued, f.issued, 'immediate', 'previous', 'probability', f.original);
      for (const key of model.views) {
        append(start, f.issued, f.issued, 'immediate', key, 'probability', f.now[key]);
        if (f.later) append(start, f.issued, f.issued + 15, 'delayed', key, 'probability', f.later[key]);
      }
    }
    return rows.map((row) => row.join(',')).join('\n') + '\n';
  }
  S.OnsetTrack = deep({
    fields,
    indices,
    limit,
    template,
    parse,
    normalize,
    local,
    group,
    snapshot,
    signals,
    csv,
  });
})(globalThis.HWMStudio);
