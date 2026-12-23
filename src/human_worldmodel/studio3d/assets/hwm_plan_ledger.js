/* A ledger of proposals. Each revision has its own release minute. No
 * exercise record, scheduled meal or withdrawal is an observed sensor label.
 * The data is local to the replay and uses the same relative minute zero. */
(function (S) {
  'use strict';
  const { step, horizon } = S.Rollout;
  const MAX_BYTES = 256 * 1024,
    MAX_ROWS = 2048;
  const CSV = 'known_min,plan_id,revision,start_min,kind,duration_min,carb_g,fat_g,protein_g';
  const motion = ['walk', 'run', 'cycle', 'strength', 'other', 'sleep'];
  const macros = ['carb', 'fat', 'protein'];
  const check = (ok, msg = 'format') => {
    if (!ok) throw new RangeError(msg);
  };
  const range = (v, a, b) => Number.isSafeInteger(v) && a <= v && v <= b;
  const end = (e) => e.start + (e.duration ?? 1);
  const compare = (a, b) => a.known - b.known || a.id - b.id;
  const lastById = (rows) => new Map(rows.map((r) => [r.id, r]));

  function validate(e) {
    check(range(e.known, -S.SensorReplay.MAX_DAYS * 1440, 0), 'time');
    check(range(e.id, 1, 65535) && range(e.version, 1, MAX_ROWS), 'revision');
    const grams = macros.map((k) => e[k]);
    const none = grams.every((v) => v === null);
    if (e.kind === 'cancel') {
      check(e.start === null && e.duration === null && none);
    } else {
      check(range(e.start, e.known, e.known + 1440), 'time');
      if (e.kind === 'meal') {
        check(
          e.duration === null &&
            (none || grams.every((v) => Number.isFinite(v) && v >= 0 && v <= 1000 && Number(v.toFixed(6)) === v)),
          'dose',
        );
      } else {
        check(motion.includes(e.kind), 'kind');
        check(range(e.duration, 1, 1440) && none);
      }
    }
    return Object.freeze(
      Object.fromEntries(['known', 'id', 'version', 'start', 'kind', 'duration', ...macros].map((k) => [k, e[k]])),
    );
  }

  function ledger(items) {
    check(Array.isArray(items) && items.length <= MAX_ROWS);
    const rows = items.map(validate).sort(compare);
    const last = new Map();
    let i = 0;
    while (i < rows.length) {
      const known = rows[i].known;
      // Apply simultaneous updates together, then validate the resulting plan.
      // An earlier mistake may not be concealed by a later revision.
      const batch = [];
      do {
        const e = rows[i++],
          prev = last.get(e.id);
        if (prev) {
          check(
            prev.known < known && prev.version + 1 === e.version && prev.kind !== 'cancel' && end(prev) > known,
            'revision',
          );
        } else check(e.version === 1 && e.kind !== 'cancel', 'revision');
        last.set(e.id, e);
        if (motion.includes(e.kind)) batch.push(e);
      } while (i < rows.length && rows[i].known === known);
      for (const e of batch)
        for (const other of last.values()) {
          if (e.id === other.id || !motion.includes(other.kind)) continue;
          check(e.start >= end(other) || other.start >= end(e), 'overlap');
        }
    }
    return Object.freeze(rows);
  }

  function parse(text) {
    check(typeof text === 'string' && text.length <= MAX_BYTES);
    const lines = text.trim().split(/\r?\n/);
    check(lines.shift() === CSV && lines.length > 0 && lines.length <= MAX_ROWS);
    const integer = (s) => {
      if (!s) return null;
      check(/^(?:0|-?[1-9]\d*)$/.test(s));
      return Number(s);
    };
    const grams = (s) => {
      if (!s) return null;
      check(/^\d{1,4}(?:\.\d{1,6})?$/.test(s), 'dose');
      return Number(s);
    };
    return ledger(
      lines.map((line) => {
        const fields = line.split(',').map((s) => s.trim());
        check(fields.length === 9);
        const [time, id, v, start, kind, d, c, f, p] = fields;
        return {
          known: integer(time),
          id: integer(id),
          version: integer(v),
          start: integer(start),
          kind,
          duration: integer(d),
          carb: grams(c),
          fat: grams(f),
          protein: grams(p),
        };
      }),
    );
  }
  function csv(rows, through = 0) {
    return [
      CSV,
      ...ledger(rows)
        .filter((e) => e.known <= through)
        .map((e) => [e.known, e.id, e.version, e.start, e.kind, e.duration, ...macros.map((k) => e[k])].join(',')),
      '',
    ].join('\r\n');
  }
  function visible(rows, at) {
    const released = rows.filter((e) => e.known <= at);
    const current = [...lastById(released).values()]
      .filter((e) => e.kind !== 'cancel' && end(e) > at)
      .sort((a, b) => a.start - b.start || a.id - b.id);
    return { released, current };
  }
  function changes(rows, at, events, id = null) {
    check(Array.isArray(events) && events.length && events.length <= MAX_ROWS);
    const next = rows.slice(),
      used = new Set(rows.map((e) => e.id));
    let free = 1;
    const prev = id === null ? null : rows.findLast((e) => e.id === id);
    if (id !== null) check(prev && prev.known < at && events.length === 1, 'revision');
    for (const e of events) {
      let key = id;
      if (key === null) {
        while (used.has(free)) free++;
        key = free++;
      }
      next.push({
        known: at,
        id: key,
        version: prev ? prev.version + 1 : 1,
        kind: e.kind,
        start: e.start ?? null,
        duration: e.duration ?? null,
        carb: e.carb ?? null,
        fat: e.fat ?? null,
        protein: e.protein ?? null,
      });
    }
    return ledger(next);
  }
  function fromWorld(events, at) {
    check(events.length > 0, 'kind');
    const grams = (v) => Number((v ?? 0).toFixed(6));
    return events.map((e) => {
      const start = e.at + at;
      if (e.kind === 'meal')
        return { kind: 'meal', start, carb: grams(e.amount), fat: grams(e.fat), protein: grams(e.protein) };
      const kind =
        e.kind === 'ergometer'
          ? 'cycle'
          : e.kind === 'lift'
            ? 'strength'
            : ['wash', 'dishes', 'cook'].includes(e.kind)
              ? 'other'
              : e.kind;
      check(motion.includes(kind) && kind !== 'sleep', 'kind');
      return { kind, start, duration: e.duration };
    });
  }
  function schedule(rows, at) {
    const bins = Array.from({ length: horizon }, S.Proposals.blank);
    const { current } = visible(rows, at);
    for (const e of current) {
      if (e.start >= at + step * horizon) break;
      const first = Math.max(0, Math.floor((e.start - at) / step));
      if (e.kind === 'meal') {
        // Meal is an onset. A single unspecified dose masks all macros in a bin.
        const b = bins[first];
        b.dose_known = (!b.meal || b.dose_known) && e.carb !== null;
        b.meals_known = b.meal = true;
        for (const k of macros) b[k] = b.dose_known ? (b[k] || 0) + e[k] : 0;
        continue;
      }
      for (let i = first; i < horizon; i++) {
        const b = bins[i],
          left = at + i * step;
        if (left >= end(e)) break;
        b[e.kind === 'sleep' ? 'sleep_known' : 'activity_known'] = true;
        const minutes = Math.min(end(e), left + step) - Math.max(left, e.start);
        b[e.kind] = Math.min(1, (b[e.kind] || 0) + minutes / step);
      }
    }
    return bins;
  }
  function capped(bins) {
    const { dose_ceiling: cap, dose_scale_g: grams } = S.RolloutData.model;
    return bins.some((b) => b.dose_known && macros.some((k, j) => b[k] > cap * grams[j]));
  }
  S.PlanLedger = Object.freeze({
    ledger,
    parse,
    csv,
    visible,
    changes,
    fromWorld,
    schedule,
    capped,
    MAX_BYTES,
    MAX_ROWS,
    CSV,
  });
})(globalThis.HWMStudio);
