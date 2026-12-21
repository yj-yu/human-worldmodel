/* Convert closed sensor bins and optional action reports to a private
 * hwm.timeline/1 journal. Imported readings never enter the 3D scene.
 * All input times are in minutes relative to the user's chosen zero.
 */
(function (S) {
  'use strict';
  const T = S.Timeline,
    R = S.SensorReplay;
  const header = 'known_min,start_min,kind,duration_min,carb_g,fat_g,protein_g';
  const check = (ok, key = 'localRows') => {
    if (!ok) throw new Error(key);
  };
  const delivered = (t) => 5 * Math.ceil(t / 5);
  const minute = (s) => {
    check(/^(0|-[1-9]\d*)$/.test(s), 'localMinute');
    return Number(s);
  };
  function actions(text, first) {
    if (text == null) return [];
    check(typeof text === 'string' && text.length <= 262144);
    const lines = text.trim().split(/\r?\n/);
    check(lines.shift() === header && lines.length <= 1000, 'localHeader');
    return lines
      .map((line, i) => {
        const fields = line.split(',').map((v) => v.trim());
        check(fields.length === 7);
        const [report, onset, kind, len, ...food] = fields;
        const known = minute(report),
          start = minute(onset);
        check(start >= first && start <= known, 'localMinute');
        check(/^[1-9]\d{0,4}$/.test(len) && start + Number(len) <= 0, 'localDuration');
        const e = { start: start - first, duration: Number(len) };
        if (kind === 'meal') {
          check(
            food.every((s) => /^\d{1,3}(?:\.\d{1,6})?$/.test(s)),
            'localDose',
          );
          [e.carbs, e.fat, e.protein] = food.map(Number);
        } else {
          check(T.activities.includes(kind) && food.every((s) => !s), 'localKind');
          e.kind = kind;
        }
        return { received: delivered(known), id: 'action-' + (i + 1), event: e };
      })
      .sort((a, b) => a.received - b.received);
  }
  function eligible(stream) {
    const last = stream.readings(stream.time);
    if (stream.time < 120 || last?.[0] == null || last[1] == null) return false;
    const count = [0, 0];
    for (let t = stream.time - 115; t <= stream.time; t += 5) {
      const row = stream.readings(t);
      if (row?.[0] != null) count[0]++;
      if (row?.[1] != null) count[1]++;
    }
    return count[0] >= 18 && count[1] >= 18;
  }
  function pause() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }
  async function fromCSV(text, diary, clock, { signal, onProgress } = {}) {
    check(Number.isInteger(clock) && clock % 5 === 0 && clock >= 0 && clock < 1440, 'day');
    let parsed;
    try {
      parsed = R.parse(text);
    } catch (error) {
      const code = {
        header: 'localSensorHeader',
        rows: 'localRows',
        time: 'localMinute',
        bounds: 'localBounds',
        coverage: 'localCoverage',
        duplicate: 'duplicate',
      };
      throw new Error(code[error.message] || 'localRows');
    }
    const { start, arrivals } = parsed;
    const events = actions(diary, start);
    const flags = [events.some((a) => !a.event.kind), events.some((a) => a.event.kind)];
    const origin = (((clock + start) % 1440) + 1440) % 1440;
    const stream = new T(origin, flags);
    let i = 0,
      j = 0,
      issued = 0,
      cache = 0,
      cost = 0;
    for (let t = start; t <= 0; t += 5) {
      check(!signal?.aborted, 'cancelled');
      const now = t - start;
      stream.advance(now);
      while (i < arrivals.length && arrivals[i].received <= t) {
        const r = arrivals[i++];
        stream.observe(r.end - start, ...r.pair);
        cache = Math.min(cache, r.end - start - 5);
      }
      while (j < events.length && events[j].received <= t) {
        const r = events[j++];
        stream.post(r.id, r.event);
        cache = Math.min(cache, Math.floor(r.event.start / 5) * 5);
      }
      if ((origin + now) % 30 === 0 && eligible(stream) && now + 30 <= T.limit) {
        // Keep the resulting journal within the same replay budget as
        // Timeline.load, including rewinds from delayed readings.
        cost += ((now - cache) / 5 + 24) * (1 + j / 400);
        check(issued < T.maxIssues && cost <= T.maxWork, 'large');
        stream.issue(Math.min(T.limit - now, 120), false);
        issued++;
        cache = now;
      }
      if (now % 720 === 0) {
        onProgress?.(Math.floor((100 * now) / -start));
        await pause();
      }
    }
    check(!signal?.aborted, 'cancelled');
    check(i === arrivals.length && j === events.length);
    check(issued > 0, 'localCoverage');
    onProgress?.(100);
    return stream;
  }
  S.LocalJournal = Object.freeze({ header, fromCSV, actions });
})(globalThis.HWMStudio);
