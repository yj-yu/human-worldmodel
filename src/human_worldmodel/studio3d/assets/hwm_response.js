/* One-shot, ordered responses to observations of the simulated body.
 * The monitor sees one scalar per tick. No reference trajectory, future
 * extrema, generated sensor values or clock labels enter its decision. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    W = S.WorldSession;
  const check = (ok, why = 'rule') => {
    if (!ok) throw RangeError(why);
  };
  const whole = (x, max = 1439) => Number.isInteger(x) && x >= 0 && x <= max;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // These are completed states at the left edge of a minute. An
  // instantaneous rate driven by the next action would be ambiguous.
  const channels = Object.freeze({
    bladder: 200,
    hr: 90,
    glucose: 100,
    steps: 1000,
    sweat: 100,
    energy: 100,
    breaths: 20,
    water: 200,
    gut: 30,
    diuresis: 100,
    glucoseLoss: 5,
    pressure: 20,
    caffeine: 1,
  });
  const ops = Object.freeze({
    ge: (a, b) => a >= b,
    gt: (a, b) => a > b,
    le: (a, b) => a <= b,
    lt: (a, b) => a < b,
  });
  function checkGate({ metric, op, level, hold = 0 }, available = channels) {
    check(
      Object.hasOwn(available, metric) &&
        Object.hasOwn(ops, op) &&
        typeof metric === 'string' &&
        typeof op === 'string',
    );
    check(Number.isFinite(level) && Math.abs(level) <= 1e6 && (level >= 0 || metric === 'water'), 'ruleValue');
    check(whole(hold, 120), 'ruleTime');
    return { metric, op, level, hold };
  }
  function watch(gate, from = 0, available = channels) {
    const spec = checkGate(gate, available),
      { op, level, hold } = spec;
    check(whole(from), 'ruleTime');
    let tick = from - 1,
      since = null,
      previous = null,
      count = 0,
      priorTarget,
      min = null,
      max = null,
      hit = null;
    // A new bout or intake starts a fresh clock. Time above threshold
    // on the first walk must not count toward stopping the second.
    function step(minute, value, target = true) {
      check(!hit && whole(minute) && minute === tick + 1, 'ruleTime');
      check(Number.isFinite(value), 'ruleValue');
      const active = target !== null;
      if (!active || target !== priorTarget) {
        since = null;
        previous = null;
      }
      if (active) {
        count++;
        if (!min || value < min.value) min = { minute, value };
        if (!max || value > max.value) max = { minute, value };
        // Summing 0.8 mL 125 times can produce 200.000000000001.
        // Treat machine round-off as equality before strict comparisons.
        const d = Math.abs(value - level) <= 1e-12 * Math.max(1, Math.abs(level)) ? level : value;
        if (ops[op](d, level)) {
          since ??= minute;
          // hold=0 fires at the first valid point. A complete h-minute
          // run includes both endpoints and all h-1 interior readings.
          if (minute - since >= hold) hit = { minute, value, since, previous };
        } else since = null;
      }
      tick = minute;
      previous = active ? { minute, value } : null;
      priorTarget = target;
      return hit && structuredClone(hit);
    }
    function report() {
      return structuredClone({
        gate: spec,
        from,
        to: tick,
        count,
        min,
        max,
        hit,
        status: hit ? 'fired' : count ? 'waiting' : 'inactive',
      });
    }
    return Object.freeze({ step, report });
  }
  function validate(rule) {
    check(rule && typeof rule === 'object' && !Array.isArray(rule));
    const keys = ['metric', 'op', 'level', 'hold', 'stop', 'kind', 'events', 'assumptions'];
    check(Object.keys(rule).every((k) => keys.includes(k)));
    check(rule.events === undefined || Array.isArray(rule.events), 'ruleAction');
    const gate = checkGate(rule);
    const { stop = null, kind = null, events = [], assumptions = events.map(() => []) } = rule;
    check(!stop || ['exercise', 'heat', 'wind', 'stress', 'meal', 'coffee', 'water'].includes(stop));
    check(stop === null || (typeof stop === 'string' && stop.length > 0));
    check(
      kind === null ||
        (typeof kind === 'string' &&
          Object.hasOwn(D.events, kind) &&
          (stop === 'exercise' ? D.events[kind].exercise : kind === stop)),
    );
    check((stop || events.length) && Array.isArray(events), 'ruleAction');
    check(
      events.every((e) => e && e.kind !== 'sleep'),
      'past',
    );
    const schedule = W.reset({ events, assumptions }).schedule();
    return { ...gate, events: schedule.events, assumptions: schedule.assumptions, stop, kind };
  }
  function seek(run, rule, from, until) {
    const monitor = watch(rule, from);
    for (let m = from; m <= until; m++) {
      const target = rule.stop
        ? (run.events.find(
            (e) => W.interruptible(e) === rule.stop && (!rule.kind || rule.kind === e.kind) && W.ongoing(e, m),
          ) ?? null)
        : true;
      if (monitor.step(m, run.data[rule.metric][m], target)) break;
    }
    return monitor.report();
  }
  function run(
    source,
    rules,
    { from = 0, until = Math.min(1439, source.n), history = source.events.map(() => []) } = {},
  ) {
    check(Array.isArray(rules) && rules.length && rules.length <= 4, 'ruleCount');
    check(whole(from) && whole(until) && from <= until, 'ruleTime');
    const program = rules.map(validate);
    let current = source.n < until ? D.plan(source.person, source.events, until, source.start) : source;
    let begin = from,
      guesses = history,
      blocked = false;
    const records = [],
      stages = [];
    for (const rule of program) {
      if (blocked || begin > until) {
        records.push({ gate: checkGate(rule), hit: null, status: blocked ? 'blocked' : 'window' });
        continue;
      }
      const record = seek(current, rule, begin, until);
      records.push(record);
      if (!record.hit) {
        blocked = true;
        continue;
      }
      const at = record.hit.minute;
      const events = rule.events.map((e) => ({ ...e, at: at + e.at }));
      const next = W.intervene(current, at, {
        mode: rule.stop ? 'stop' : 'add',
        stop: rule.stop ? [rule.stop] : [],
        events,
        assumptions: rule.assumptions,
        history: guesses,
      });
      // The next condition sees the recomputed branch. At most one
      // reaction is allowed per minute. Already issued events stay put.
      stages.push(next);
      record.actions = next.changes;
      record.stopped = next.removed;
      record.assumptions = rule.assumptions;
      begin = at + 1;
      current = next.after;
      guesses = next.assumptions;
    }
    const result = { from, until, records, trial: null, basis: stages.length ? stages[0].before : current };
    if (!stages.length) return result;
    const first = stages[0],
      at = first.at;
    const before = current.n === source.n ? source : D.plan(source.person, source.events, current.n, source.start);
    // Retain a first-stage meal truncation for the existing rate-based
    // sensor comparison. Later responses may change the meal again.
    result.basis = before;
    result.trial = {
      at,
      before,
      after: current,
      assumptions: guesses,
      changes: stages.flatMap((r) => r.changes),
      removed: before.events.filter((e) => !current.events.some((v) => same(v, e))),
      retained: current.events.filter((e) => before.events.some((v) => v.kind === e.kind && e.at === v.at)),
      ...W.compare(before, current, at),
    };
    return result;
  }
  // A scene can add its own observations without putting environmental
  // variables into the body model or accepting them in its saved plans.
  function monitor(extra) {
    const available = extra ? Object.freeze({ ...channels, ...extra }) : channels;
    return Object.freeze({
      channels: available,
      checkGate: (gate) => checkGate(gate, available),
      watch: (gate, from) => watch(gate, from, available),
    });
  }
  S.WorldResponse = Object.freeze({ ...monitor(), monitor, validate, run });
})(globalThis.HWMStudio);
