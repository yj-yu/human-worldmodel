/* A local journal. Preserve issue order even when several records arrive
 * during one bin. The interchange format is learning.timeline.Timeline.dump().
 * Journal keys and observations are private and never inserted as markup. */
(function (S) {
  'use strict';
  const A = S.SensorStep,
    STEP = 5,
    END = 31 * 1440,
    PIN = S.ArrivalData.pin;
  const nutrients = ['carbs', 'fat', 'protein'],
    limits = [150, 60, 75];
  const signals = ['glucose', 'pulse'],
    bounds = [
      [40, 400],
      [35, 220],
    ];
  const activities = Object.freeze(['walk', 'run', 'cycle', 'strength', 'other', 'sleep']);
  const finite = Number.isFinite,
    freeze = Object.freeze;
  function check(ok, code = 'journal') {
    if (!ok) throw new Error(code);
  }
  function fields(value, names) {
    check(
      value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        Object.keys(value).length === names.length &&
        names.every((k) => Object.hasOwn(value, k)),
    );
  }
  function boundary(t) {
    check(Number.isInteger(t) && t >= 0 && t <= END && t % STEP === 0, 'boundary');
  }
  function action(type, event) {
    const meal = type === 'meal';
    check(meal || type === 'activity', 'event');
    fields(event, ['start', 'duration', ...(meal ? nutrients : ['kind'])]);
    const { start, duration } = event,
      end = start + duration;
    check(finite(start) && finite(duration) && start >= 0 && end > start && end <= END, 'interval');
    if (meal)
      check(
        nutrients.every((k, j) => finite(event[k]) && event[k] >= 0 && event[k] <= limits[j]),
        'dose',
      );
    else check(activities.includes(event.kind), 'motion');
    return freeze({ ...event });
  }
  function validateDose(events) {
    const sums = new Map();
    for (const event of events.values()) {
      if (event.kind) continue;
      const k = Math.floor(event.start / STEP),
        g = sums.get(k) || [0, 0, 0];
      for (let j = 0; j < 3; j++) {
        g[j] += event[nutrients[j]];
        check(g[j] <= limits[j] + 1e-8, 'dose');
      }
      sums.set(k, g);
    }
  }
  function inputs(events, t, keep) {
    const grams = [0, 0, 0],
      motion = [0, 0, 0, 0, 0, 0];
    for (const event of events) {
      const dt = Math.min(t + STEP, event.start + event.duration) - Math.max(t, event.start);
      if (dt <= 0) continue;
      if (!event.kind) {
        for (let j = 0; j < 3; j++) grams[j] += event[nutrients[j]] * (dt / event.duration);
      } else if (keep) {
        const k = activities.indexOf(event.kind);
        motion[k] = Math.min(1, motion[k] + dt / STEP);
      }
    }
    return { grams, motion };
  }
  const within = (i, v) => finite(v) && bounds[i][0] <= v && v <= bounds[i][1];
  function notes(now, pairs, events) {
    const warnings = [];
    const recent = Array.from({ length: 24 }, (_, i) => pairs.get(now - STEP * i));
    if (
      now < 120 ||
      [0, 1].some((i) => recent[0]?.[i] == null || recent.filter((row) => row?.[i] != null).length < 18)
    )
      warnings.push('insufficient_sensor_history');
    if (events.some((e) => !e.kind && e.duration !== 15)) warnings.push('custom_intake_duration');
    if (events.some((e) => !e.kind && e.start % STEP)) warnings.push('sub_bin_intake');
    return warnings;
  }

  class Timeline {
    #engine = A;
    #start;
    #simulated = 0;
    #diary;
    #time = 0;
    #entries = [];
    #events = new Map();
    #pairs = new Map();
    #states = [A.blank()];
    #archive = [];
    #scores = [];
    constructor(start, diary = [true, true]) {
      boundary(start);
      check(start < 1440, 'day');
      check(
        Array.isArray(diary) && diary.length === 2 && [0, 1].every((k) => typeof diary[k] === 'boolean'),
        'diary',
      );
      this.#start = start;
      this.#diary = freeze([...diary]);
    }
    get time() {
      return this.#time;
    }
    get start() {
      return this.#start;
    }
    get simulatedThrough() {
      return this.#simulated;
    }
    markSimulated() {
      this.#simulated = this.#time;
    }
    get diary() {
      return this.#diary;
    }
    get actions() {
      return new Map(this.#events);
    }
    get forecasts() {
      return this.#archive.slice();
    }
    get scores() {
      return this.#scores.slice();
    }
    get entries() {
      return this.#entries.slice();
    }
    readings(end) {
      return this.#pairs.get(end);
    }
    fork() {
      const a = new Timeline(this.#start, this.#diary);
      a.#time = this.#time;
      a.#simulated = this.#simulated;
      a.#events = this.actions;
      a.#pairs = new Map(this.#pairs);
      a.#states = this.#states.slice();
      a.#entries = this.entries;
      a.#archive = this.forecasts;
      a.#scores = this.scores;
      return a;
    }
    advance(t) {
      boundary(t);
      check(t >= this.#time, 'backdate');
      this.#time = t;
    }
    #record(type, key, payload) {
      this.#entries.push(freeze([this.#time, type, key, freeze(payload)]));
    }
    #rewind(start) {
      this.#states.length = Math.min(this.#states.length, 1 + Math.floor(start / STEP));
    }
    post(key, row) {
      check(typeof key === 'string' && key.trim() && [...key].length <= 120, 'key');
      const before = this.#events.get(key),
        next = this.actions;
      let event = null,
        type = 'remove';
      if (row === null) {
        check(before, 'missing');
        next.delete(key);
      } else {
        type = row && Object.hasOwn(row, 'kind') ? 'activity' : 'meal';
        event = action(type, row);
        check(this.#diary[+(type === 'activity')], 'diary');
        next.set(key, event);
        validateDose(next);
      }
      this.#rewind(Math.min(before?.start ?? END, event?.start ?? END));
      this.#events = next;
      this.#record(type, key, event || {});
    }
    observe(end, glucose = null, pulse = null) {
      boundary(end);
      check(end >= STEP && end <= this.#time && (glucose !== null || pulse !== null), 'reading');
      const pair = this.#pairs.get(end)?.slice() || [null, null],
        added = [];
      [glucose, pulse].forEach((v, i) => {
        if (v === null) return;
        check(within(i, v), 'range');
        check(pair[i] === null, 'duplicate');
        pair[i] = v;
        const signal = signals[i];
        for (const { at, serial, points } of this.#archive) {
          const point = points[(end - at) / STEP - 1];
          if (!point) continue;
          const estimate = point[signal];
          added.push(
            freeze({ serial, at, end, received: this.#time, signal, estimate, measured: v, error: estimate - v }),
          );
        }
      });
      this.#pairs.set(end, freeze(pair));
      this.#scores.push(...added);
      this.#rewind(end - STEP);
      this.#record('observe', null, { end, glucose, pulse });
      return added;
    }
    #step(state, t, events, known, pair, policy = 'plan', stop = 0) {
      let { grams, motion } = inputs(events, t, known);
      let flags = known ? this.#diary : [false, false];
      if (policy === 'reverse') motion = inputs(events, this.#time + stop - t - STEP, true).motion;
      else if (policy === 'delay10')
        motion = t >= this.#time + 10 ? inputs(events, t - 10, true).motion : motion.fill(0);
      else if (policy === 'withheld') {
        motion.fill(0);
        flags = [flags[0], false];
      }
      return this.#engine.advance(state, this.#start + t, grams, motion, flags, pair);
    }
    project(minutes = 60, { model = null, withPlan = true, motion = 'plan' } = {}) {
      check(
        ['plan', 'delay10', 'reverse', 'withheld'].includes(motion) && (motion === 'plan' || withPlan),
        'motion',
      );
      if (model === null) return this.#predict(minutes, withPlan, motion);
      check(A.isLocal(model), 'model');
      // A projection has its own memory. Never reuse a hidden state from
      // another set of weights or append a projection to the public journal.
      const copy = this.fork();
      copy.#engine = model;
      copy.#states = [A.blank()];
      return copy.#predict(minutes, withPlan, motion);
    }
    #predict(minutes, withPlan, policy) {
      boundary(minutes);
      check(
        minutes >= 5 && minutes <= 120 && typeof withPlan === 'boolean' && this.#time + minutes <= END,
        'horizon',
      );
      const at = this.#time,
        all = [...this.#events.values()];
      for (let t = (this.#states.length - 1) * STEP; t < at; t += STEP) {
        this.#states.push(this.#step(this.#states.at(-1), t, all, true, this.#pairs.get(t + STEP)).state);
      }
      const events = all.filter((e) => e.start < at + (withPlan ? minutes : 0));
      const warnings = notes(at, this.#pairs, events),
        points = [];
      let state = this.#states.at(-1);
      for (let t = at; t < at + minutes; t += STEP) {
        const { state: future, ...values } = this.#step(state, t, events, withPlan, null, policy, at + minutes);
        state = future;
        check(Object.values(values).every(finite), 'forecast');
        if (!signals.every((k, i) => within(i, values[k])) && !warnings.includes('outside_sensor_range'))
          warnings.push('outside_sensor_range');
        points.push(freeze({ end: t + STEP, ...values }));
      }
      if (policy !== 'plan') warnings.push('motion_' + policy);
      if (this.#engine !== A) warnings.push('local_model', this.#engine.source + '_training');
      return freeze({
        serial: 0,
        at,
        with_plan: withPlan,
        points: freeze(points),
        notes: freeze(warnings),
        model: this.#engine === A ? PIN : this.#engine.pin,
      });
    }
    issue(minutes = 120, withPlan = false) {
      const receipt = freeze({ ...this.#predict(minutes, withPlan, 'plan'), serial: this.#archive.length + 1 });
      this.#archive.push(receipt);
      this.#record('issue', null, { minutes, with_plan: withPlan });
      return receipt;
    }
    dump() {
      return JSON.stringify({
        format: 'hwm.timeline/1',
        model: PIN,
        start: this.#start,
        diary: this.#diary,
        through: this.#time,
        entries: this.#entries,
        ...(this.#simulated ? { synthetic_through: this.#simulated } : {}),
      });
    }
    static load(text, through) {
      check(typeof text === 'string' && text.length <= 8000000, 'large');
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error('journal');
      }
      const synthetic = data && Object.hasOwn(data, 'synthetic_through') ? data.synthetic_through : 0;
      boundary(synthetic);
      fields(data, [
        'format',
        'model',
        'start',
        'diary',
        'through',
        'entries',
        ...(synthetic ? ['synthetic_through'] : []),
      ]);
      check(data.format === 'hwm.timeline/1' && data.model === PIN, 'version');
      boundary(data.through);
      const cut = through === undefined ? data.through : through;
      boundary(cut);
      check(cut <= data.through, 'cutoff');
      check(Array.isArray(data.entries) && data.entries.length <= 30000, 'large');
      check(Array.isArray(data.diary));
      const stream = new Timeline(data.start, data.diary);
      check(synthetic <= data.through);
      stream.#simulated = Math.min(cut, synthetic);
      let last = 0,
        cost = 0,
        edits = 0;
      for (const entry of data.entries) {
        check(Array.isArray(entry) && entry.length === 4);
        const [at, type, key, payload] = entry;
        boundary(at);
        check(last <= at && at <= data.through, 'backdate');
        last = at;
        if (at > cut) continue;
        stream.advance(at);
        if (type === 'issue') {
          fields(payload, ['minutes', 'with_plan']);
          check(key === null);
          // Bound independent forecasts, repeated long history rewinds and
          // action scans on the UI thread. Apply before numerical work.
          const count = at / STEP + 1 - stream.#states.length + 24;
          cost += count * (1 + stream.#events.size / 400);
          check(stream.#archive.length < Timeline.maxIssues && cost <= Timeline.maxWork, 'large');
          stream.issue(payload.minutes, payload.with_plan);
        } else if (type === 'observe') {
          fields(payload, ['end', 'glucose', 'pulse']);
          check(key === null);
          stream.observe(payload.end, payload.glucose, payload.pulse);
        } else {
          check(++edits <= 2000 && stream.#events.size <= 1000, 'large');
          if (type === 'remove') fields(payload, []);
          else action(type, payload);
          stream.post(key, type === 'remove' ? null : payload);
        }
      }
      stream.advance(cut);
      return stream;
    }
  }
  Timeline.mealLimits = freeze(Object.fromEntries(nutrients.map((name, i) => [name, limits[i]])));
  Timeline.activities = activities;
  Timeline.limit = END;
  Timeline.maxIssues = 1500;
  Timeline.maxWork = 80000;
  S.Timeline = freeze(Timeline);
})(globalThis.HWMStudio);
