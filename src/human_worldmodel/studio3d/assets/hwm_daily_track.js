/* The cursor is a data cutoff. Only completed intervals can be read.
 * No calls to storage, device APIs or the network. */
(function (S) {
  'use strict';
  const M = S.DailyModel,
    C = S.DailyContext,
    { check, deep, exact } = S.EffortMath;
  const header = 'time_s,back_x,back_y,back_z,thigh_x,thigh_y,thigh_z';
  const limit = 12 * 1024 * 1024,
    maxSeconds = 900;
  const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d{1,3})?$/;
  function parse(text) {
    check(typeof text === 'string' && text.length <= limit, 'daily-size');
    const lines = text
      .replace(/^\uFEFF/, '')
      .replace(/\r\n/g, '\n')
      .replace(/\n$/, '')
      .split('\n');
    check(lines[0] === header, 'daily-header');
    check(lines.length >= 151 && lines.length <= 1 + 100 * maxSeconds, 'daily-length');
    let prev = 0,
      hz = null;
    const samples = [];
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      check(line.length <= 256, 'daily-format');
      const cols = line.split(',');
      check(cols.length === 7 && cols.every((v) => v.length <= 24 && decimal.test(v)), 'daily-format');
      const [time, ...row] = cols.map(Number);
      check(Number.isFinite(time) && (i === 1 ? time === 0 : time > prev), 'daily-spacing');
      if (i === 2) hz = time < 0.015 ? 100 : 50;
      if (i > 1) check(Math.abs(time - prev - 1 / hz) <= 0.001000001, 'daily-spacing');
      check(
        row.every((v) => Number.isFinite(v) && Math.abs(v) <= 16),
        'daily-axis',
      );
      prev = time;
      samples.push(row);
    }
    check(samples.length >= 3 * hz && samples.length <= maxSeconds * hz, 'daily-length');
    return { samples, hz };
  }
  function csv(x, hz) {
    check((hz === 50 || hz === 100) && x.length >= 3 * hz && x.length <= maxSeconds * hz, 'daily-length');
    return (
      [
        header,
        ...x.map((a, i) => {
          check(exact(a, 6) && a.every((v) => Number.isFinite(v) && Math.abs(v) <= 16), 'daily-axis');
          return [(i / hz).toFixed(3), ...a.map((v) => v.toFixed(7))].join(',');
        }),
      ].join('\n') + '\n'
    );
  }
  function group(key) {
    check(Object.hasOwn(S.DailyData.replay, key), 'daily-key');
    const g = S.DailyData.replay[key];
    return {
      source: 'group',
      key,
      n: g.n,
      people: g.people,
      anchor: g.anchor,
      end: g.frames.at(-1).end,
      frames: deep(g.frames.map((row, i) => ({ ...row, blends: C.replay(key, i) }))),
      alerts: g.change ? [{ end: 45, ...g.change }] : [],
    };
  }
  function build({ samples, hz }, source = 'file') {
    check(
      (hz === 50 || hz === 100) && Array.isArray(samples) && ['file', 'sim'].includes(source),
      'daily-format',
    );
    check(samples.length >= 3 * hz && samples.length <= maxSeconds * hz, 'daily-length');
    const frames = [],
      alerts = [],
      bins = [];
    const end = 3 * Math.floor(samples.length / (hz * 3));
    const gate = C.stream();
    for (let k = 3; k <= end; k += 3) {
      const f = { end: k, ...M.read(samples, hz, hz * (k - 3)) };
      frames.push({ ...f, blends: gate(f) });
    }
    for (let k = 5; k <= end; k += 5) bins.push(M.bin(samples, hz, hz * (k - 5)));
    for (let i = 0; i + 9 <= bins.length; i += 3) {
      const now = M.detect(bins.slice(i, i + 9), 'now');
      const later = i + 12 <= bins.length ? M.detect(bins.slice(i, i + 12), 'later') : null;
      alerts.push({ end: 5 * (i + 9), now, later });
    }
    const anchor = end >= 45 ? 30 : 3;
    return { source, hz, end, anchor, dropped: samples.length - end * hz, frames, alerts };
  }
  function snapshot(track, seconds, anchor = track.anchor) {
    check(Number.isFinite(seconds) && seconds >= 0 && seconds <= track.end, 'daily-cursor');
    check(Number.isInteger(anchor) && anchor % 3 === 0 && anchor >= 3 && anchor <= track.end, 'daily-anchor');
    const n = Math.floor(seconds / 3);
    const frames = track.frames.slice(0, n);
    const alerts = [];
    for (const a of track.alerts) {
      if (a.end > seconds) break;
      alerts.push({ ...a, later: seconds >= a.end + 15 ? a.later : null });
    }
    return {
      seconds,
      anchor,
      frames,
      alerts,
      current: frames.at(-1) ?? null,
      issue: frames[anchor / 3 - 1] ?? null,
      outcome: frames[anchor / 3 + 4] ?? null,
    };
  }

  function results(track, snap) {
    const display = track.source === 'group' ? track.key : track.source;
    const out = ['source,group,people,windows,as_of_s,available_s,for_end_s,kind,activity,probability'];
    const emit = (when, end, key, label, value) => {
      check(Number.isFinite(value) && value >= 0 && value <= 1 && when <= snap.seconds, 'daily-export');
      out.push(
        [
          track.source,
          display,
          track.people ?? '',
          track.n ?? '',
          snap.seconds.toFixed(3),
          when,
          end,
          key,
          label,
          value.toFixed(8),
        ].join(','),
      );
    };
    for (const f of snap.frames) {
      for (const kind of ['back', 'pair', 'transition', 'future', 'observed']) {
        if (!f[kind]) continue;
        const end = f.end + (['future', 'transition'].includes(kind) ? 15 : 0);
        f[kind].forEach((p, i) => emit(f.end, end, kind, M.actions[i], p));
      }
      for (const kind of C.methods) {
        const { p, w } = C.read(f, kind);
        p.forEach((v, i) => emit(f.end, f.end + 15, kind, M.actions[i], v));
        w.forEach((v, i) => emit(f.end, f.end + 15, kind + '_weight', i === 0 ? 'carry' : C.experts[i], v));
      }
    }
    for (const a of snap.alerts) {
      for (const key of ['now', 'later']) {
        if (!a[key]) continue;
        for (const [method, value] of Object.entries(a[key]))
          emit(a.end + (key === 'later' ? 15 : 0), a.end, key + '_' + method, 'change', value);
      }
      if (a.observed != null) emit(a.end, a.end, 'observed', 'change', a.observed);
    }
    return out.join('\n') + '\n';
  }
  S.DailyTrack = deep({ header, limit, maxSeconds, group, parse, csv, build, snapshot, results });
})(globalThis.HWMStudio);
