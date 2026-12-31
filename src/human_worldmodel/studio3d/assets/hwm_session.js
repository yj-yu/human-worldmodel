/* Intraday, event-sourced state. Interventions begin at a minute boundary.
 * Changes in integrated signals appear at the next boundary. Evaporation
 * demand and voids may change at the intervention minute itself. Replay
 * reconstructs unfinished meals, residual activity and urine in transit.
 * No network, DOM, wall time, random content or shared mutable state. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics;
  const copy = (v) => structuredClone(v);
  const check = (condition, error) => {
    if (!condition) throw new RangeError(error);
  };
  const minute = (n) => Number.isInteger(n) && n >= 0 && n <= 1440;
  const lane = (e) =>
    D.events[e.kind].exercise ? 'exercise' : ['heat', 'stress', 'wind', 'asleep'].includes(e.kind) ? e.kind : null;
  // Replanning keeps an intake under way. Only an explicit stop gates
  // future delivery, and only when a uniform duration was specified.
  const doses = ['meal', 'water', 'coffee'];
  const interruptible = (e) => lane(e) || (e.duration && doses.includes(e.kind) ? e.kind : null);
  const ongoing = (e, t) => e.at <= t && t < e.at + (e.duration || 1);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function validate(action, event = D.check([action])[0]) {
    check(action && typeof action === 'object' && !Array.isArray(action), 'kind');
    check(
      Object.keys(action).every(
        (k) =>
          Object.hasOwn(event, k) ||
          (k === 'duration' && action.duration === 0) ||
          (k === 'levelCost' && action.levelCost === false),
      ),
      'event',
    );
    return event;
  }
  function validateList(events) {
    const canonical = D.check(events);
    return canonical.map((e, i) => validate(events[i], e));
  }
  // A sensor offset is observational state. This is the prespecified decay
  // kernel on the current schedule, a use outside the isolated-meal study.
  // A future sample must have no influence on an earlier forecast.
  function sensor(glucose, samples, t, knownAt = t) {
    check(minute(t) && minute(knownAt) && t < glucose.length, 'time');
    const obs = samples.findLast((s) => s.minute <= Math.min(knownAt, t));
    const offset = obs ? (obs.value - glucose[obs.minute]) * Math.exp(-(t - obs.minute) / 45) : 0;
    return { value: glucose[t] + offset, offset, observedAt: obs?.minute ?? null };
  }
  function movements(events, t) {
    const now = events.filter((e) => ongoing(e, t) && e.kind !== 'sleep');
    if (now.some((e) => e.kind === 'asleep'))
      return { movement: null, intake: null, voiding: false, asleep: true };
    const motion = now.find((e) => D.events[e.kind].exercise);
    // Prefer the most recent intake when hands would be doing two
    // things. Near-zero tails of a default feed need no eating gesture.
    const intakes = events.filter(
      (e) => ['meal', 'water', 'coffee'].includes(e.kind) && D.intakeRate(e, t, 1) >= 1e-4,
    );
    const hand = intakes.sort((l, r) => r.at - l.at)[0];
    function activity(e) {
      if (!e) return null;
      const result = { ...copy(D.offered(e)), elapsed: t - e.at };
      // A later stop changes the schedule but cannot be known to the
      // earlier motion controller. Ingestion duration sets the feed rate.
      if (D.events[e.kind].exercise) delete result.duration;
      else result.rate = D.intakeRate(e, t);
      return result;
    }
    return { movement: activity(motion), intake: activity(hand), voiding: now.some((e) => e.kind === 'void') };
  }
  function read(model, t, knownAt) {
    const { run, audit, observations } = model;
    check(minute(t) && t <= run.n, 'time');
    const values = Object.fromEntries(Object.keys(D.metrics).map((k) => [k, run.data[k][t]]));
    const { mass, renal } = audit;
    const climate = D.thermalAt(run, t);
    const active = movements(run.events, t);
    return {
      minute: t,
      clock: (run.start + t) % 1440,
      values,
      environment: {
        temperature: climate.temperature,
        humidity: climate.humidity,
        air: climate.air,
        ...(climate.wind ? { wind: climate.wind } : {}),
      },
      tract: {
        stomach: mass.stomach[t],
        intestine: mass.intestine[t],
        absorbed: mass.absorbed[t],
        systemic: mass.systemic[t],
      },
      urinary: {
        inTransit: renal.transitVolume[t],
        transitGlucose: renal.transitMass[t],
        bladderGlucose: renal.mass[t],
        sample: copy(renal.samples.find((s) => s.at === t) ?? null),
      },
      sensor: sensor(run.data.glucose, observations, t, knownAt),
      ...active,
    };
  }
  const blank = () => [];
  function reset({ person = {}, events = [], start = 480, n, at = 0, assumptions = events.map(blank) } = {}) {
    const profile = D.personOf(person);
    const planned = validateList(events);
    check(
      Array.isArray(assumptions) && assumptions.length === planned.length && assumptions.every(Array.isArray),
      'assumptions',
    );
    const end = n ?? D.span(planned);
    check(minute(at) && at <= end, 'time');
    check(
      minute(end) &&
        end > 0 &&
        planned.every((e) => e.at + (e.duration || 1) <= end) &&
        minute(start) &&
        start < 1440,
      'time',
    );
    const items = planned.map((event, i) => ({ id: 'base-' + i, event, guesses: copy(assumptions[i]) }));
    return open(profile, start, end, at, items, [], []);
  }
  function open(person, start, until, head, log, observations, receipts) {
    let cache = null;
    function simulation() {
      if (cache) return cache;
      const run = D.plan(
        person,
        log.map((r) => r.event),
        until,
        start,
      );
      cache = { run, audit: D.metabolism(run), observations };
      return cache;
    }
    function inspect(t = head) {
      check(t <= head, 'future');
      return read(simulation(), t, head);
    }
    function advance(t) {
      check(minute(t) && t >= head && t <= until, 'time');
      head = t;
      return inspect();
    }
    function observe(sample) {
      check(
        sample?.method === 'CGM' &&
          sample.unit === 'mg/dL' &&
          Number.isFinite(sample.value) &&
          sample.value >= 20 &&
          sample.value <= 600,
        'sensor',
      );
      check(sample.minute === head, 'time');
      const entry = { minute: head, method: sample.method, unit: sample.unit, value: sample.value };
      const seen = observations.at(-1);
      if (seen?.minute === head) {
        check(same(entry, seen), 'duplicate');
        return false;
      }
      observations.push(entry);
      return true;
    }
    // Stable idempotency keys let a controller retry a message safely.
    // Identical actions with *different* keys remain distinct interventions.
    function apply(id, action, guesses = []) {
      check(typeof id === 'string' && /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(id) && !id.startsWith('base-'), 'id');
      const known = receipts.find((r) => r.id === id);
      const payload = { ...action };
      if (payload.at === undefined) payload.at = known?.event.at ?? head;
      const event = validate(payload);
      if (known) {
        check(same(known.event, event), 'duplicate');
        return false;
      }
      check(event.at >= head && event.kind !== 'sleep', 'past');
      check(Array.isArray(guesses), 'assumptions');
      const item = { id, event, guesses: copy(guesses) };
      // Validate the whole log before publishing the change.
      D.check([...log.map((x) => x.event), event]);
      until = Math.max(until, D.span([event]));
      log.push(item);
      receipts.push(item);
      cache = null;
      return true;
    }
    function branch(at = head, { replace = false, stop = [] } = {}) {
      check(minute(at) && at <= head, 'time');
      check(
        typeof replace === 'boolean' &&
          Array.isArray(stop) &&
          stop.every((k) => ['exercise', 'heat', 'stress', 'wind', 'asleep', ...doses].includes(k)),
        'branch',
      );
      check(
        stop.every((k) => log.some(({ event: e }) => interruptible(e) === k && ongoing(e, at))),
        'inactive',
      );
      const items = [];
      for (const item of log) {
        const e = item.event;
        if (replace && e.at >= at && e.kind !== 'sleep') continue;
        const channel = interruptible(e);
        if (channel && ((replace && lane(e)) || stop.includes(channel)) && ongoing(e, at)) {
          if (e.at < at)
            items.push({
              ...item,
              event: doses.includes(e.kind) ? D.serve(e, at - e.at) : { ...e, duration: at - e.at },
              guesses: item.guesses.filter((k) => k !== 'duration'),
            });
          continue;
        }
        items.push(item);
      }
      validateList(items.map((r) => r.event));
      // Inputs and receipts are immutable. Arrays, sensor history, clock
      // and solution cache are private to each fork.
      return open(
        person,
        start,
        until,
        at,
        items,
        observations.filter((s) => s.minute <= at),
        receipts.filter((r) => items.some((row) => row.id === r.id)),
      );
    }
    function schedule() {
      return {
        person: copy(person),
        start,
        n: until,
        at: head,
        events: copy(log.map((x) => x.event)),
        assumptions: copy(log.map((x) => x.guesses)),
      };
    }
    return Object.freeze({
      advance,
      observe,
      apply,
      branch,
      view: inspect,
      forecast: (t) => read(simulation(), t, head),
      // Optional study clock for this event. No additional values can
      // enter the world or a sibling branch through this read-only view.
      forecastMeal: (index, baseline) => {
        check(Number.isInteger(index) && index >= 0 && index < log.length, 'meal');
        return S.MealSensor.fromSession(log[index].event, observations, head, baseline);
      },
      // This independent joint forecast needs a time-aligned pair history.
      // Single-CGM observations belong to the decay filter above.
      forecastSensors: (readings, mode) => S.WorldRollout.fromRun(simulation().run, head, readings, mode),
      schedule,
    });
  }

  // The intervention is at the LEFT edge of minute t. Test every metric
  // before that boundary. At t itself only a void, environment or workload
  // can change instantaneous outputs. A past night is part of the profile.
  function compare(before, after, t) {
    check(
      minute(t) &&
        before.n === after.n &&
        t <= before.n &&
        before.start === after.start &&
        same(before.person, after.person),
      'branch',
    );
    const differences = {};
    let first = null;
    for (const k of Object.keys(D.metrics)) {
      const a = before.data[k],
        b = after.data[k];
      let max = 0,
        when = t,
        begin = null,
        low = Infinity,
        high = -Infinity;
      for (let i = 0; i < a.length; i++) {
        const delta = b[i] - a[i];
        check(Number.isFinite(delta), 'number');
        if (i < t) {
          check(delta === 0, 'history');
          continue;
        }
        if (begin === null && Math.abs(delta) > 1e-10) {
          begin = i;
          first = first === null ? i : Math.min(i, first);
        }
        if (Math.abs(delta) > Math.abs(max)) {
          max = delta;
          when = i;
        }
        low = Math.min(low, delta);
        high = Math.max(high, delta);
      }
      differences[k] = { max, when, begin, low, high };
    }
    return { first, differences };
  }
  // Override only [at, end). Keep both sides of an interrupted
  // exposure, including later changes. An explicit zero is still air,
  // while an omitted wind leaves all directional events intact.
  function expose(run, at, { duration, wind, temperature, humidity, history = run.events.map(blank) } = {}) {
    const end = at + duration;
    check(
      minute(at) && at <= run.n && minute(end) && Number.isInteger(duration) && duration >= 1 && duration <= 480,
      'time',
    );
    check(
      Array.isArray(history) && history.length === run.events.length && history.every(Array.isArray),
      'assumptions',
    );
    check(wind !== undefined || temperature !== undefined || humidity !== undefined, 'environment');
    const cut = new Set(),
      changes = [];
    if (wind !== undefined) {
      const field = D.makeEvent('wind', at, { duration, amount: wind });
      D.check([field]);
      const covered = run.events
        .filter((e) => e.kind === 'wind' && e.amount === wind)
        .reduce((span, e) => span + Math.max(0, Math.min(e.at + e.duration, end) - Math.max(e.at, at)), 0);
      if (covered < duration) {
        cut.add('wind');
        changes.push(field);
      }
    }
    if (temperature !== undefined || humidity !== undefined) {
      // Preserve independent schedules for temperature, humidity and
      // air speed (the fallback when there is no directional input).
      const env = run.events.filter((e) => e.kind === 'heat');
      const stages = [];
      let changed = false;
      for (let i = at; i < end; i++) {
        const prior = env.find((e) => ongoing(e, i));
        const amount = prior?.amount ?? 22,
          rh = prior?.humidity ?? D.climate.humidity.value;
        const item = D.makeEvent('heat', i, {
          duration: 1,
          amount: temperature === undefined ? amount : temperature,
          humidity: humidity === undefined ? rh : humidity,
          air: prior?.air,
        });
        if (item.amount !== amount || item.humidity !== rh) changed = true;
        const prev = stages.at(-1);
        if (prev && item.amount === prev.amount && item.humidity === prev.humidity && item.air === prev.air)
          prev.duration++;
        else stages.push(item);
      }
      if (changed) {
        changes.push(...stages);
        cut.add('heat');
      }
    }
    check(changes.length, 'unchanged');
    const retained = [],
      removed = [],
      assumptions = [];
    run.events.forEach((event, i) => {
      const last = event.at + event.duration;
      const keep = (e) => {
        retained.push(e);
        assumptions.push(copy(history[i]));
      };
      if (!cut.has(event.kind) || last <= at || event.at >= end) return keep(event);
      removed.push(event);
      if (event.at < at) keep({ ...event, duration: at - event.at });
      if (last > end) keep({ ...event, at: end, duration: last - end });
    });
    const events = validateList(retained.concat(changes));
    assumptions.push(...changes.map(blank));
    const n = Math.max(run.n, D.span(events, run.events));
    const before = n === run.n ? run : D.plan(run.person, run.events, n, run.start);
    const after = D.plan(run.person, events, n, run.start);
    return { at, end, before, after, assumptions, retained, removed, changes, ...compare(before, after, at) };
  }

  function intervene(
    run,
    at,
    {
      events = [],
      assumptions = events.map(blank),
      mode = 'add',
      stop = [],
      history = run.events.map(blank),
    } = {},
  ) {
    check(['add', 'replace', 'stop'].includes(mode) && minute(at) && at <= run.n && at < 1440, 'branch');
    check(assumptions.length === events.length, 'assumptions');
    check(
      events.every((e) => e.at >= at && e.kind !== 'sleep'),
      'past',
    );
    const original = reset({ ...run, at, assumptions: history });
    const branch = original.branch(at, { replace: mode === 'replace', stop: mode === 'stop' ? stop : [] });
    const retained = branch.schedule();
    if (mode === 'stop') check(!same(retained.events, run.events), 'inactive');
    const changes = validateList(events);
    changes.forEach((event, i) => branch.apply('input-' + i, event, assumptions[i]));
    const schedule = branch.schedule();
    check(!same(schedule.events, run.events), 'unchanged');
    const n = Math.max(run.n, schedule.n, D.span(schedule.events, run.events));
    const before = n === run.n ? run : D.plan(run.person, run.events, n, run.start);
    const after = D.plan(run.person, schedule.events, n, run.start);
    const { differences, first } = compare(before, after, at);
    const removed = run.events.filter((e) => !retained.events.some((o) => same(o, e)));
    return {
      at,
      before,
      after,
      first,
      differences,
      assumptions: schedule.assumptions,
      removed,
      changes,
      retained: retained.events,
    };
  }
  // Compact prompts can address a live clock without rewriting the action
  // parser. The same function handles optional E5-generated candidates.
  // Navigation, history changes and absolute times before the fork are
  // rejected by the editor. It never reinterprets a failed input as rest.
  function relative(text) {
    const s = text.trim();
    const lead =
      /^(?:지금(?:부터|에서|은|이후)|이제부터|여기(?:서|부터)|이\s*시점(?:에서|부터)|현재\s*시점(?:에서|부터)|from (?:here|now|this point)(?![a-z])|starting now(?![a-z])|at this point(?![a-z]))[,， ]*/i;
    return { explicit: lead.test(s), text: s.replace(lead, '').trim() };
  }
  // Recognize an explicit stop before interpreting the rest as new
  // actions. A stop for a named sport must match that exact sport.
  function directive(input) {
    const s = relative(input)
      .text.replace(/[?!.]+$/, '')
      .replace(/^(?:(?:이제|여기서|지금)\s*)?그만\s*먹(?:겠어|을래|고|자|어|기|는다)(?=$|[\s,+，.])/, '식사 중단')
      .replace(/^(물|커피)(?:을|를|는|은)?\s*그만\s*마(?:시고|시자|실래|셔|시기|신다)(?=$|[\s,+，.])/, '$1 중단')
      .trim();
    const targets = [
      ['exercise', null, '(?:운동|활동)', '(?:exercise|activity|workout)'],
      ['exercise', 'walk', '(?:걷기|보행|산책|걷는\\s*(?:것|걸))', '(?:walk(?:ing)?|stroll)'],
      ['exercise', 'run', '(?:러닝|조깅|달리기|뛰는\\s*(?:것|걸))', '(?:run(?:ning)?|jog(?:ging)?)'],
      ['exercise', 'cycle', '(?:사이클|자전거(?:\\s*타기)?)', '(?:cycling|biking)'],
      ['exercise', 'ergometer', '(?:에르고미터|실내\\s*자전거)', '(?:ergometer|indoor cycling)'],
      ['exercise', 'stairs', '계단', '(?:stairs|stair climbing)'],
      ['exercise', 'lift', '(?:근력\\s*운동|웨이트)', '(?:strength training|lifting)'],
      ['heat', 'heat', '(?:더위|열\\s*노출|기온|환경)', '(?:heat exposure|heat|climate)'],
      ['wind', 'wind', '(?:바람|풍속|맞바람|뒷바람|역풍|순풍)', '(?:airflow|headwind|tailwind|wind)'],
      ['stress', 'stress', '스트레스', 'stress'],
      ['meal', 'meal', '(?:식사|먹기|먹는\\s*(?:것|걸)|음식\\s*섭취|간식)', '(?:meal|eating|snacking)'],
      ['water', 'water', '(?:물(?:\\s*마시기)?|음수|수분\\s*섭취)', '(?:drinking water|water)'],
      ['coffee', 'coffee', '(?:커피(?:\\s*마시기)?|카페인(?:\\s*섭취)?)', '(?:drinking coffee|coffee|caffeine)'],
    ];
    const verb = '(?:중단|종료|멈추(?:기|고)?|멈춰|그만|끝)(?:\\s*(?:해\\s*줘|해|하자|하고|할래|둬|줘|두고))?';
    for (const [channel, kind, ko, en] of targets) {
      const pattern = new RegExp(
        '^(?:(?:(?:모든|진행 중인)\\s*)?' +
          ko +
          '(?:을|를|만|는|은)?\\s*' +
          verb +
          '|(?:stop|end) (?:the |my )?' +
          en +
          '\\b)(?=$|[\\s,+，.])',
        'i',
      );
      const m = pattern.exec(s);
      if (!m) continue;
      const tail = s
        .slice(m[0].length)
        .replace(/^[\s,+，.]+/, '')
        .replace(/^(?:그리고|(?:and(?: then)?|then)\b)\s*/i, '')
        .trim();
      return { channel, kind, text: tail };
    }
    return { channel: null, kind: null, text: s };
  }
  function stopRequest(input) {
    return directive(input).channel;
  }
  function response(input) {
    const result = directive(input);
    // Never reinterpret an unsupported interruption as a new bout.
    check(!/(?:중단|종료|멈추|멈춰|그만|\b(?:stop|end)(?:ping|ing)?\b)/i.test(result.text), 'interruption');
    return result;
  }
  function instructions(input, events, at) {
    const result = response(input);
    if (result.channel)
      check(
        events.some(
          (e) => ongoing(e, at) && interruptible(e) === result.channel && (!result.kind || result.kind === e.kind),
        ),
        'inactive',
      );
    return result;
  }
  S.WorldSession = Object.freeze({
    reset,
    intervene,
    expose,
    compare,
    movements,
    relative,
    stopRequest,
    response,
    instructions,
    lane,
    interruptible,
    ongoing,
  });
})(globalThis);
