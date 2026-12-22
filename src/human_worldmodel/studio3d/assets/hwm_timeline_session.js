/* The virtual scene and the local journal have distinct lifetimes.
 * A scene rebuild makes a new, labeled simulation. Journal edits always
 * fork the existing stream, including its issued predictions and scores. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    T = S.Timeline,
    L = S.TimelineLanguage,
    { check } = L;
  const clip = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function clock(start, wanted) {
    const zero = start % 5 ? 5 - (start % 5) : 0;
    return clip(Math.round((wanted - zero) / 5) * 5 + zero, zero, zero ? 1435 + zero : 1440);
  }
  function scene(person, rows, start, wanted, change = {}) {
    const run = D.plan(
      person,
      rows.map((row) => row.e),
      1440,
      start,
    );
    const notes = rows.map((row) => row.notes);
    const at = clock(start, wanted),
      base = 120 + (start % 5);
    const events = run.events.map((e, i) => ({ e, key: 'e' + (i + 1), action: L.project(e, base), i }));
    const past = events.filter((row) => row.action && row.action.start < base + at);
    const focal = past.filter((row) => row.e.kind === 'meal').at(-1) || past.at(-1);
    return {
      run,
      notes,
      base,
      events,
      at,
      requested: wanted,
      compare: focal?.key || 'future',
      plan: true,
      readings: [null, null],
      suggested: false,
      revision: false,
      ...change,
    };
  }
  function pairAt(run, end) {
    return ['glucose', 'hr'].map((key, i) => {
      const median = Array.from({ length: 5 }, (_, j) => {
        const t = end - 5 + j;
        return t < 0 ? run.person[key] : run.data[key][t];
      }).sort((a, b) => a - b)[2];
      return median >= [40, 35][i] && median <= [400, 220][i] ? median : null;
    });
  }
  function history(s, latest) {
    const { run, base, at } = s,
      time = base + at;
    const stream = new T((run.start - base + 1440) % 1440);
    for (let end = 5; end <= time; end += 5) {
      stream.advance(end);
      if (end === time && !latest) continue;
      const pair = pairAt(run, end - base);
      if (end === time)
        s.readings.forEach((v, i) => {
          if (v != null) pair[i] = v;
        });
      if (pair.some((v) => v != null)) stream.observe(end, ...pair);
    }
    stream.markSimulated();
    return stream;
  }
  function forecast(s) {
    const { at, base, events, plan } = s,
      when = base + at;
    const included = events.filter((row) => row.action && row.action.start < when + 120);
    const selectable = included.filter((row) => row.action.start < when || plan);
    const selected = selectable.find((row) => row.key === s.compare);
    const compare =
      selected?.key || (['latest', 'future'].includes(s.compare) ? s.compare : plan ? 'future' : 'latest');
    const stream = history(s, compare !== 'latest');
    const ignored = events.filter((row) => !row.action && row.e.at < at + 120);
    const result = { stream, selectable, compare, selected, ignored, clock: when, base, source: 'scene' };
    try {
      for (const { key, action } of included) if (key !== compare) stream.post(key, action);
      const b = stream.issue(120, compare === 'future' ? !plan : plan);
      if (selected) stream.post(selected.key, selected.action);
      if (compare === 'latest') {
        const pair = pairAt(s.run, at).map((v, i) => s.readings[i] ?? v);
        if (pair.some((v) => v != null)) stream.observe(when, ...pair);
      }
      const a = stream.issue(120, plan);
      return { ...result, a, b };
    } catch (e) {
      if (e.message !== 'dose') throw e;
      return { ...result, stream: null, warning: 'dose' };
    }
  }
  function replayView(stream, policy, baseline = null) {
    const remaining = Math.min(120, T.limit - stream.time);
    const archive = stream.forecasts;
    const a = remaining ? stream.fork().issue(remaining, policy) : null;
    const last = archive.at(-1);
    const b =
      baseline ||
      archive.findLast((item) => item.at < stream.time || item.with_plan !== policy) ||
      (last?.at === stream.time ? archive.at(-2) : last);
    return {
      a,
      b,
      stream,
      clock: stream.time,
      base: 0,
      source: 'journal',
      last,
      plan: policy,
      warning: a ? '' : 'end',
      comparison: baseline ? 'change' : 'receipt',
    };
  }
  function create(run, assumed, tick, analyze) {
    let active = true,
      token = 0,
      s,
      v,
      journal = null,
      review = null,
      savedPolicy = false,
      undo = [];
    function set(next) {
      check(active, 'closed');
      const result = forecast(next);
      s = { ...next, compare: result.compare };
      v = result;
      token++;
      return v;
    }
    function reset() {
      return set(scene(run.person, L.rowsOf(run, assumed), run.start, tick));
    }
    function configure(changes) {
      const next = { ...s, ...changes };
      if (Object.hasOwn(changes, 'at')) {
        const at = clock(s.run.start, changes.at);
        if (s.at !== at) next.readings = [null, null];
        next.at = at;
        next.requested = changes.at;
      }
      return set(next);
    }
    function edit(index, patch) {
      const rows = L.rowsOf(s.run, s.notes),
        row = rows[index];
      check(!!row, 'actions');
      check(
        Object.keys(patch).every((k) => ['at', 'duration'].includes(k)),
        'interval',
      );
      check(
        row.e.kind !== 'sleep' && (!Object.hasOwn(patch, 'duration') || row.e.duration || row.e.kind === 'meal'),
        'interval',
      );
      if ('duration' in patch && patch.duration !== row.e.duration) delete row.e.offer;
      row.e = { ...row.e, ...patch };
      if (Object.hasOwn(patch, 'duration')) row.notes = row.notes.filter((k) => k !== 'duration');
      return set(
        scene(run.person, rows, s.run.start, s.at, {
          plan: s.plan,
          compare: s.compare,
          readings: s.readings,
          suggested: s.suggested,
          revision: true,
        }),
      );
    }
    async function prompt(raw) {
      if (!active) return null;
      const id = ++token;
      const next = await L.body(raw, s.run, s.notes, s.at, analyze);
      if (id !== token || !active) return null;
      const { rows, clock: at, start, sensors, readings, revision, suggested } = next;
      const retained = readings.map((x, i) => x ?? s.readings[i]);
      if (sensors) return configure({ readings: retained });
      if (revision) {
        return set(
          scene(run.person, rows, start, at, {
            readings: retained,
            revision,
            plan: s.plan,
            compare: s.compare,
            suggested: s.suggested,
          }),
        );
      }
      return set(scene(run.person, rows, start, at, { readings, revision, suggested }));
    }
    function plan(inspect, k) {
      return {
        events: s.run.events,
        assumptions: s.notes,
        focus: k === 'pulse' ? 'hr' : 'glucose',
        start: s.run.start,
        inspect: clip(Math.round(inspect), 0, 1440),
      };
    }
    function store(next, policy, baseline = null, restart = false) {
      check(active, 'closed');
      const view = replayView(next, policy, baseline);
      if (restart) undo = [];
      else if (journal) {
        undo.push([journal, review, savedPolicy]);
        if (undo.length > 8) undo.shift();
      }
      journal = next;
      savedPolicy = policy;
      review = view;
      token++;
      return review;
    }
    function restore(text, cutoff) {
      const next = T.load(text, cutoff);
      return store(next, next.forecasts.at(-1)?.with_plan ?? false, null, true);
    }
    function copy() {
      check(v.stream, 'dose');
      return store(v.stream.fork(), s.plan, null, true);
    }
    function empty(start, diary = [true, true]) {
      return store(new T(start, diary), false, null, true);
    }
    // One transaction includes receipt time, all edits, an optional
    // delayed sensor sample and optionally one new immutable forecast.
    function commit(next, policy, issue, baseline) {
      if (issue) next.issue(Math.min(120, T.limit - next.time), policy);
      return store(next, policy, baseline);
    }
    function incoming(elapsed, policy) {
      const next = journal.fork();
      next.advance(next.time + elapsed);
      const min = Math.min(120, T.limit - next.time);
      const before = min ? next.fork().issue(min, policy) : null;
      return { next, before };
    }
    function append({
      elapsed = 0,
      age = 0,
      readings = [null, null],
      changes = [],
      policy = savedPolicy,
      issue = true,
    } = {}) {
      const { next, before } = incoming(elapsed, policy);
      for (const [key, action] of changes) next.post(key, action);
      if (readings.some((z) => z != null)) {
        check(age >= 0, 'reading');
        next.observe(next.time - age, ...readings);
      }
      return commit(next, policy, issue, before);
    }
    async function record(raw, { elapsed = 0, policy = savedPolicy, issue = true } = {}) {
      if (!active) return null;
      const id = ++token,
        { next, before } = incoming(elapsed, policy);
      // A single delayed measurement references a bin end. A delayed
      // action uses its start. Mixed reports use an explicit “now”.
      const descriptor = L.request(raw)?.text ?? raw;
      const rec =
        /^(?:(\d+)\s*분\s*전(?:에)?|(\d+)\s*min(?:ute)?s?\s*ago)\s*[, ]*\s*((?:혈당|포도당|맥박|심박|glucose|pulse|cgm|heart rate).*)$/iu.exec(
          descriptor.trim(),
        );
      const { delay, past, future, readings, explicit } = L.split(rec ? rec[3] : descriptor);
      if (rec) {
        check(!past && !future && readings.some((x) => x !== null), 'sensor');
        next.observe(next.time - Number(rec[1] || rec[2]), ...readings);
      } else {
        const fix = L.revise(past || future);
        if (fix) {
          check(!delay && !(past && future), 'correction');
          const entries = [...next.actions]
            .filter(
              ([, a]) =>
                a.kind && a.kind !== 'sleep' && (!fix.kind || fix.kind === a.kind) && a.start <= next.time,
            )
            .sort((a, b) => a[1].start - b[1].start);
          const row = entries.at(-1);
          check(row, 'correction');
          next.post(row[0], { ...row[1], duration: fix.duration });
        } else {
          check(!past || delay, 'ago');
          check(!delay || past, 'actions');
          check(!explicit || !delay || past, 'ago');
          const count = next.entries.length;
          let serial = 0;
          for (const [text, offset] of [
            [past, next.time - (delay || 0)],
            [future, next.time],
          ]) {
            if (!text) continue;
            check(offset >= 0, 'early');
            const start = (next.start + offset) % 1440;
            const decoded = await L.read(text, analyze, start, 0, run.person.height);
            if (id !== token || !active) return null;
            check(decoded.start === start && !decoded.suggested, 'actions');
            for (const { e } of decoded.rows) {
              const event = L.project(e, offset);
              check(event, 'unsupported');
              let key;
              do {
                key = 'entry-' + count + '-' + ++serial;
              } while (next.actions.has(key));
              next.post(key, event);
            }
          }
        }
        if (readings.some((x) => x != null)) next.observe(next.time, ...readings);
      }
      return commit(next, policy, issue, before);
    }
    function back() {
      check(undo.length, 'undo');
      [journal, review, savedPolicy] = undo.pop();
      token++;
      return review;
    }
    reset();
    return Object.freeze({
      state: () => s,
      view: () => v,
      review: () => review,
      stream: () => journal?.fork() || null,
      reset,
      configure,
      edit,
      prompt,
      plan,
      restore,
      empty,
      copy,
      append,
      record,
      back,
      canUndo: () => undo.length > 0,
      policy(value) {
        review = replayView(journal, value);
        savedPolicy = value;
        token++;
        return review;
      },
      cancel() {
        token++;
      },
      dispose() {
        active = false;
        token++;
        s = v = journal = review = null;
        undo = [];
      },
    });
  }
  S.TimelineSession = Object.freeze({ create, clock, forecast, scene, replayView, history });
})(globalThis.HWMStudio);
