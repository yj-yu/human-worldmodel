/* A time budget and a sensor, no timetable of trips. Re-evaluate after
 * each committed action, including walking minutes charged en route.
 * The threshold is a game rule. It does not estimate an urge to void. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    G = S.HomeLiving;
  const clock = (day, at = day.at) => (day.start + at) % 1440;
  const assert = (ok, message = 'nightTarget') => {
    if (!ok) throw new RangeError(message);
  };
  const int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
  // Explicit activities run once in their original order before the
  // sensor takes over. The same meal and ergometer validators used on
  // the floor apply here. Nothing in this list specifies a wake time.
  function preparation(jobs) {
    assert(Array.isArray(jobs) && jobs.length <= 8, 'nightBefore');
    return jobs.map(({ id, input, pickup }) => {
      const kind = input?.kind;
      assert(
        ['meal', 'ergometer', 'rest', 'wash', 'water', 'void'].includes(kind) &&
          input.resumeAt === undefined &&
          input.fromPot === undefined &&
          (id === 'wait' ? kind === 'rest' : S.HomeMap.stations[id]?.[3].includes(kind)) &&
          (pickup === undefined || (id === 'table' && pickup === 'fridge' && kind === 'meal')),
        'nightBefore',
      );
      return {
        id,
        input: { ...input, ...(input.items ? { items: S.Foods.check(input, input.items) } : {}) },
        ...(pickup ? { pickup } : {}),
      };
    });
  }
  function recipe(before) {
    // A plate with several foods keeps the exact requested composition.
    // Edit just one unambiguous, labelled, single-item serving.
    if (!before) return null;
    const meals = before.filter((j) => j.input.kind === 'meal');
    if (meals.length !== 1 || meals[0].input.items?.length !== 1) return null;
    const {
      items: [{ id, grams }],
      duration,
      gi,
    } = meals[0].input;
    return { id, grams, duration, gi };
  }
  function resize(before, id, grams) {
    const plate = recipe(before);
    assert(plate, 'nightBefore');
    const item = S.Foods.entry(id, grams, 'grams');
    assert(item.grams === grams, 'foodUnit');
    const input = { kind: 'meal', ...S.Foods.meal([item], plate.duration, plate.gi) };
    return before.map((j) => (j.input.kind === 'meal' ? { ...j, input } : j));
  }
  function dinner() {
    const items = [S.Foods.entry('pie', 1, 'box')];
    return {
      before: [{ id: 'table', input: { kind: 'meal', ...S.Foods.meal(items) } }],
      water: 400,
      limit: 350,
    };
  }
  function timing() {
    const { before, limit } = dinner();
    return {
      before: [
        ...before,
        { id: 'sofa', input: { kind: 'rest', duration: 60 } },
        { id: 'toilet', input: { kind: 'void', amount: 100 } },
        { id: 'basin', input: { kind: 'wash', duration: 1 } },
      ],
      water: 0,
      limit,
      compareClock: true,
    };
  }
  function start(day, options = {}) {
    const { minutes, alarm, water = 0, limit = 350 } = options;
    assert(int(water, 0, 1000) && (!water || water >= 10) && int(limit, 100, 500), 'nightAmounts');
    assert(minutes === undefined || alarm === undefined);
    assert(alarm === undefined || int(alarm, 0, 1439));
    const span = alarm === undefined ? (minutes ?? 480) : (alarm - clock(day) + 1440) % 1440;
    assert(int(span, 5, 720));
    const end = day.at + span;
    assert(end <= 1440, 'time');
    assert(options.prior === undefined, 'nightBefore');
    const before = preparation(options.before ?? []);
    return {
      kind: 'overnight',
      start: day.at,
      end,
      alarm: clock(day, end),
      limit,
      water,
      ...(before.length ? { before } : {}),
    };
  }
  const toilet = { id: 'toilet', input: { kind: 'void', amount: 100 } };
  const basin = { id: 'basin', input: { kind: 'wash', duration: 1 } };
  const bed = { id: 'bed' };
  // Count metres, not just consecutive jobs. Partial strides can
  // contribute to a minute on the return leg, not only on the way out.
  function travel(position, jobs) {
    let metres = 0;
    for (const j of jobs) {
      const path = G.route(position, j);
      position = path.position;
      for (const m of path.legs) metres += m;
    }
    return metres;
  }
  function fits(day, position, end, remaining) {
    const metres = travel(position, [...remaining, bed]);
    const walking = Math.floor((day.pending + metres) / H.strideMinute);
    return day.at + walking + remaining.length < end;
  }
  function arrival(day, position, job) {
    const path = G.route(position, job);
    return {
      day: path.legs.reduce((d, m, i) => H.walk(d, m, path.outdoor?.[i]), day),
      position: path.position,
    };
  }
  function pick(day, position, job, reason, extra = {}) {
    const at = arrival(day, position, job).day.at;
    const end = at + (job.input.duration || 1);
    return { reason, best: { job, at, end, ...extra } };
  }
  const meets = (d, limit, at = d.at) => H.value(d, 'bladder', at) >= limit - 1e-9;
  function decide(day, position, plan, previous) {
    const { end, water, limit } = plan;
    if (day.at === end) return null;
    assert(day.at < end);
    const before = plan.before ?? [];
    if (!previous)
      assert(
        day.at + before.reduce((acc, j) => acc + (j.input.duration ?? 1), 0) + (water ? 1 : 0) < end,
        'nightShort',
      );
    const i = previous ? previous.prepared : 0;
    if (i < before.length) {
      const job = before[i];
      const step = pick(day, position, job, job.input.kind, {
        prepared: i + 1,
        ...(job.input.kind === 'void' ? { awake: true, requested: true } : {}),
      });
      assert(step.best.end < end, 'nightShort');
      return step;
    }
    if (i === before.length && water) {
      const step = pick(day, position, { id: 'sink', input: { kind: 'water', amount: water } }, 'drink');
      assert(step.best.end < end, 'nightShort');
      return step;
    }
    const last = previous?.job.input.kind;
    if (last === 'void' && !previous.requested) {
      assert(fits(day, position, end, [basin]));
      return pick(day, position, basin, 'wash');
    }
    // A full bladder before bed is a trip, but never an awakening.
    if (meets(day, limit) && fits(day, position, end, [toilet, basin]))
      return pick(day, position, toilet, 'toilet', { hit: day.at, awake: last !== 'asleep' });
    const here = arrival(day, position, bed);
    const at = here.day.at;
    assert(at < end);
    if (meets(here.day, limit) && fits({ ...here.day, at: at + 1 }, here.position, end, [toilet, basin])) {
      // The threshold was first reached during the approach to the bed.
      // Walk via the same point in the live and preview routes.
      return pick(day, position, { id: 'bed', input: { kind: 'rest', duration: 1 } }, 'arrive', { hit: at });
    }
    const sleep = (duration) => ({ id: 'bed', input: { kind: 'asleep', duration } });
    const full = sleep(end - at);
    // This future is read only up to the first hit. It never enters
    // history. No future void is visible to the sensor at that instant.
    const future = H.evaluate(H.stage(here.day, { legs: [], position: here.position }, full));
    let hit = null;
    for (let i = at; i < end; i++) {
      if (meets(future, limit, i)) {
        hit = i;
        break;
      }
    }
    const defer =
      hit !== null && (hit === at || !fits({ ...here.day, at: hit }, here.position, end, [toilet, basin]));
    const stop = hit === null || defer ? end : hit;
    const job = stop === end ? full : sleep(stop - at);
    return { reason: stop === end ? 'alarm' : 'sleep', best: { job, at, end: stop, hit, defer } };
  }
  function forecast(day, position, plan) {
    const origin = day,
      steps = [];
    for (;;) {
      const choice = decide(day, position, plan, steps.at(-1)?.best);
      if (!choice) break;
      const { best, reason } = choice;
      const next = G.visit(day, position, best.job);
      const metres = next.day.metres - day.metres;
      assert(next.day.at === best.end && next.day.at > day.at && next.day.at <= plan.end);
      steps.push({ best, job: best.job, at: best.at, end: best.end, reason, metres });
      ({ day, position } = next);
    }
    return { plan, steps, day, origin };
  }

  // Keep the timing checks when the route is replayed. The film names
  // each performed action rather than the controller's reason for it.
  function visits(run) {
    return run.steps.map(({ job, at, end, metres }) => ({ job, at, end, metres }));
  }
  function summarize({ day, steps, plan }) {
    const { start, end } = plan;
    const samples = [],
      spans = [];
    let deferred = null,
      asleep = 0,
      longest = 0;
    for (const { best } of steps) {
      const kind = best.job.input.kind;
      if (kind === 'asleep') {
        const duration = best.end - best.at;
        spans.push([best.at, best.end]);
        longest = Math.max(duration, longest);
        asleep += duration;
        if (best.defer) deferred = best.hit;
      } else if (kind === 'void') {
        const value = day.run.samples.find((s) => s.at === best.at);
        assert(value, 'taskMiss');
        samples.push({
          ...value,
          hit: best.hit,
          awake: best.awake,
          ...(best.requested ? { requested: true } : {}),
        });
      }
    }
    const wakes = samples.filter((s) => !s.awake);
    const volume = samples.reduce((a, b) => a + b.ml, 0);
    const mass = samples.reduce((a, b) => a + b.mg, 0);
    const first = spans[0]?.[0] ?? end;
    const peak = Math.max(
      ...day.run.data.bladder.slice(start, end + 1),
      ...samples.map((s) => s.ml + s.remaining),
    );
    return {
      start,
      end,
      first,
      asleep,
      longest,
      spans,
      samples,
      wakes,
      volume,
      mass,
      peak,
      deferred,
      pressure: H.value(day, 'pressure'),
      bladder: H.value(day, 'bladder'),
      glucose: H.value(day, 'glucose'),
      pulse: H.value(day, 'hr'),
      awake: end - first - asleep,
    };
  }

  function alternatives(day, position, options) {
    const a = start(day, options);
    const other = options.otherGrams;
    function run(plan, base = day) {
      try {
        const result = forecast(base, position, plan);
        return { ...result, stats: summarize(result) };
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        return { plan, error };
      }
    }
    if (options.compareClock) {
      assert(other == null && recipe(a.before), 'nightBefore');
      return [run(a, H.insulinClock(day, false)), run(a, H.insulinClock(day, true))];
    }
    const b = start(
      day,
      other == null
        ? { ...a, water: a.water ? 0 : 250 }
        : { ...a, before: resize(a.before, recipe(a.before)?.id, other) },
    );
    return [run(a), run(b)];
  }
  // Keep the meaning of "until" and "from" as part of an overnight
  // goal. Leave other leading times for the normal room settings parser.
  function interval(raw) {
    if (!/(?:부터|까지)/u.test(raw)) return null;
    const P = S.ScenarioPrompt;
    const text = P.normalize(raw);
    let start;
    try {
      start = P.leadingTime(text);
    } catch {
      return null;
    }
    if (!start) return null;
    const tail = text.slice(start.length).trimStart();
    if (tail.startsWith('부터')) {
      const goal = request(tail.slice(2).trim());
      if (goal) return { goal, edit: { clock: start.at } };
    }
    if (tail.startsWith('까지')) {
      const goal = request(text);
      if (goal) return { goal };
    }
    return null;
  }
  // Split at the start of the goal, never at the first number. Keep
  // durations and quantities (e.g. an hour of rest) with their verb.
  function separate(text) {
    const marker =
      /(?:방광(?:이|에|은|을)?\s*\d+\s*(?:ml|밀리리터)|(?:아침|오전|밤|오후|새벽|저녁)?\s*\d{1,2}(?::\d{2}|\s*시(?:\s*\d+\s*분)?)\s*까지|(?:\d+\s*시간\s*)?(?:\d+\s*분\s*)?(?:동안\s*)?(?:알아서\s*|푹\s*)?(?:자되|자다가|자는\s*동안|잠들|잠자기|자기(?:\s|$))|\b(?:sleep\b|wake\s+(?:up\s+)?(?:when|at|if)\b|(?:my\s+)?bladder\b))/u.exec(
        text,
      );
    if (!marker || !marker.index) return null;
    const prior = text
      .slice(0, marker.index)
      .replace(/[\s,;·]+$/u, '')
      .replace(/(?:그리고|(?:\band\s+)?\bthen\b|\band\b)$/u, '')
      .trim();
    // A leading clock or a second sleep/condition must never be
    // reinterpreted as a meal by a more permissive action parser.
    if (
      !prior ||
      /까지|방광|자다가|자되|깨서|깨워|수면|알람|\b(?:alarm|sleep|until|wake|bladder)\b/u.test(prior)
    )
      return null;
    if (
      !/(?:먹|섭취|마시|마신|쉬고|타고|자전거|식사|운동|(?:초코|쵸코)\s*파이|라면|\b(?:eat|drink|have|ride|cycle|rest|wait)\b)/u.test(
        prior,
      )
    )
      return null;
    // Let the simple water-only grammar keep its strict amount errors.
    if (
      /^(?:물(?:을)?\s*|(?:drink|have)\s+)\d+\s*(?:ml|밀리리터|잔|컵|glass(?:es)?|cups?)(?:\s*of)?(?:\s*water\b)?(?:을|를)?\s*(?:마시고|마신\s*(?:뒤|후)|먹고)?$/u.test(
        prior,
      )
    )
      return null;
    return { prior, goal: text.slice(marker.index) };
  }
  async function resolve(goal, day, analyze) {
    if (!goal.prior) return goal;
    const { prior, ...fields } = goal;
    const result = await S.HomeIntent.read(prior, day, analyze);
    assert(result.jobs?.length && !result.suggested && !result.jobs.some((j) => j.visit), 'nightBefore');
    const jobs = result.jobs.slice();
    if (jobs.at(-1).id === 'sink' && jobs.at(-1).input.kind === 'water') {
      assert(fields.water === undefined, 'nightSyntax');
      fields.water = jobs.pop().input.amount;
    }
    if (jobs.length) fields.before = preparation(jobs);
    return fields;
  }
  // Recognize the overnight goal before the generic one-shot condition.
  // A clock ending in 까지 belongs to the wake target in this grammar.
  function request(raw) {
    const P = S.ScenarioPrompt;
    let text = P.normalize(raw)
      .replace(/아침\s*까지(?=\s*(?:다시\s*|푹\s*|알아서\s*)?(?:자|잠))/u, '아침 7시까지')
      .replace(/\b(until|till)\s+morning\b/u, '$1 7am')
      .replace(/[.!?]+$/u, '')
      .trim();
    const tag =
      /(?:^|[,;·]\s*)(?:(?:소변|요당)\s*(?:1\s*분\s*치\s*)?추적|trace (?:urine glucose|1 minute of urine))$/u.exec(
        text,
      );
    if (!tag) return parseNight(text);
    // A suffix changes the initial display only. Keep the same strict
    // parsing for every job, date and alarm in the actual request.
    const goal = !tag.index ? timing() : parseNight(text.slice(0, tag.index).trim());
    return goal && { ...goal, urineTrace: true };
  }
  function parseNight(raw) {
    let text = raw;
    const P = S.ScenarioPrompt;
    if (/^(?:식사\s*시각\s*(?:실험|비교)|meal timing (?:experiment|comparison))$/u.test(text))
      return timing();
    if (
      /^(?:밤새\s*생활|밤중\s*화장실|야간\s*알람|기상\s*알람|overnight|wake alarm|sleep alarm)$/u.test(text)
    )
      return {};
    if (
      !/(?:자다|자되|자고|자기|잠들|잠자|다시\s*자|까지\s*(?:푹\s*|알아서\s*)?자|자는\s*동안|\bsleep\b)/u.test(
        text,
      ) ||
      !/(?:까지\s*(?:푹\s*|다시\s*)?(?:자|잠)|\bsleep\s+(?:until|till)\b|자다가|자는\s*동안|알아서|깨서|깨고|깨어|깨워|\bwake(?:\s+up)?\s+(?:at|when|if)\b|\bbladder\b|방광.*(?:다시|화장실|소변|자되)|자되.*방광)/u.test(
        text,
      )
    )
      return null;
    const split = separate(text);
    if (split) text = split.goal;
    const fields = split ? { prior: split.prior } : {},
      state = new Set();
    function set(key, val) {
      if (state.has(key)) throw new RangeError('nightSyntax');
      fields[key] = val;
      state.add(key);
    }
    const take = (m) => {
      text = text
        .slice(m[0].length)
        .replace(/^[\s,;·]+/u, '')
        .replace(/^(?:그리고|(?:and\s+)?then\b|and\b)\s*/u, '');
    };
    const start =
      /^(?:물(?:을)?\s*|(?:drink|have)\s+)(\d+)\s*(ml|밀리리터|잔|컵|glass(?:es)?|cups?)(?:\s*of)?(?:\s*water\b)?(?:을|를)?\s*(?:마시고|마신\s*(?:뒤|후)|먹고)?/u.exec(
        text,
      );
    if (start) {
      const ml = /^(?:ml|밀리리터)$/u.test(start[2]);
      const n = Number(start[1]);
      assert(n > 0, 'nightAmounts');
      set('water', ml ? n : n * 250);
      take(start);
    }
    let sleep = false,
      trip = false;
    while (text) {
      let m;
      // Require a time unit and consume every remaining word. Unknown
      // amounts or extra activities must not silently become a default.
      const prefix = /^(?:(?:until|till)\s+)?/u.exec(text)[0];
      const stamp = P.leadingTime(text.slice(prefix.length));
      if (stamp) {
        const part = prefix.length + stamp.length;
        const tail = /^\s*까지/u.exec(text.slice(part));
        assert(prefix || tail, 'nightSyntax');
        set('alarm', stamp.at);
        take([text.slice(0, part + (tail?.[0].length || 0))]);
      } else if (
        (m =
          /^(?:for\s+)?(?:(\d+)\s*(?:시간|hours?\b|hr\b)(?:\s*(\d+)\s*(?:분|min(?:utes?)?\b))?|(\d+)\s*(?:분|min(?:utes?)?\b))(?:\s*동안)?/u.exec(
            text,
          ))
      ) {
        set('minutes', m[1] ? Number(m[1]) * 60 + Number(m[2] || 0) : Number(m[3]));
        take(m);
      } else if (
        (m =
          /^(?:(?:잠자는\s*동안|자는\s*동안|자다가|자되|자면서|잠들었다가|(?:다시\s*)?(?:알아서\s*|푹\s*)?(?:잠자기|잠들어|자기|자고|자)(?:\s*줘)?)|(?:go\s+back\s+to\s+)?sleep\b)/u.exec(
            text,
          ))
      ) {
        sleep = true;
        take(m);
      } else if (
        (m =
          /^(?:방광(?:이|에|은|을)?\s*(\d+)\s*(?:ml|밀리리터)(?:가|이|에)?\s*(?:이상(?:이)?\s*되면|차면|쌓이면|되면|도달하면)|(?:wake(?:\s+up)?\s+at|(?:(?:wake(?:\s+up)?\s+)?(?:when|if)\s+)?(?:(?:my|the)\s+)?bladder(?:\s+(?:reaches|hits|at|is))?)\s*(\d+)\s*ml\b)/u.exec(
            text,
          ))
      ) {
        set('limit', Number(m[1] || m[2]));
        trip = true;
        take(m);
      } else if (
        (m =
          /^(?:(?:깨서|깨어서|일어나(?:서)?|깨면)\s*)?(?:화장실(?:에|을|로)?\s*(?:다녀오고|다녀왔다가|다녀와서|다녀와|갔다가|가고|가기|가서|가)|(?:소변(?:을)?|쉬)\s*(?:보고|본\s*뒤|본\s*후|하기|하고)|(?:use|visit|go\s+to)\s+(?:the\s+)?(?:toilet|bathroom)\b)/u.exec(
            text,
          ))
      ) {
        trip = true;
        take(m);
      } else if ((m = /^(?:깨서|깨고|깨기|깨워(?:\s*줘)?|일어나(?:서)?|wake(?:\s+up)?\b)/u.exec(text))) {
        trip = true;
        take(m);
      } else throw new RangeError('nightSyntax');
    }
    assert(sleep && (trip || /알아서/u.test(raw) || fields.alarm !== undefined), 'nightSyntax');
    assert(fields.minutes === undefined || fields.alarm === undefined, 'nightTarget');
    if (fields.minutes !== undefined) assert(int(fields.minutes, 5, 720));
    return fields;
  }
  // The metabolic audit follows the same run as the selected route.
  // Keep the pre-void concentration distinct from the post-void volume.
  const audits = new WeakMap();
  function audit(day) {
    if (!audits.has(day.run)) audits.set(day.run, S.Dynamics.metabolism(day.run));
    return audits.get(day.run);
  }
  function series(day, key) {
    if (key === 'urine') return audit(day).renal.concentration;
    if (key === 'stomach' || key === 'intestine') return audit(day).mass[key];
    return day.run.data[key];
  }
  function peakAt(r, key) {
    const y = series(r.day, key);
    let high = null;
    for (let i = r.plan.start; i <= r.plan.end; i++)
      if (y[i] !== null && (high === null || y[i] > y[high])) high = i;
    return high;
  }
  // At a void the minute ledger is already post-void. Keep the sample,
  // the threshold time and the post-void reading in different fields.
  function reading(result, at) {
    const { day, plan, stats, steps } = result;
    assert(int(at, plan.start, plan.end));
    const sample = stats.samples.find((s) => s.at === at);
    const hit = stats.samples.find((s) => s.hit === at);
    const step = steps.find((s) => s.best.at <= at && at < s.best.end);
    const action = step?.best.job.input.kind ?? (at === plan.end ? 'alarm' : 'walk');
    const { bladder, pressure, glucose, hr, retained } = day.run.data;
    const volume = bladder[at];
    const { mass, renal } = audit(day);
    return {
      at,
      action,
      hit,
      sample,
      volume,
      before: volume + (sample?.ml || 0),
      pressure: pressure[at],
      glucose: glucose[at],
      gain: S.Dynamics.insulinGain(day.person, day.start + at),
      pulse: hr[at],
      retained: retained[at],
      urine: renal.concentration[at],
      urinaryMass: renal.beforeMass[at],
      urinaryLeft: renal.mass[at],
      excreted: renal.excreted[at],
      delivered: renal.delivered[at],
      consumed: mass.consumed[at],
      stomach: mass.stomach[at],
      intestine: mass.intestine[at],
      absorbed: mass.absorbed[at],
    };
  }
  function csv(runs) {
    const lines = [
      'path,extra_water_ml,threshold_ml,local_minute,day_offset,elapsed_min,action,threshold_event,bladder_before_ml,bladder_after_ml,void_ml,glucose_mg,glucose_mg_dl,glucose_pct_wv,sleep_pressure_pct,pulse_bpm,blood_glucose_mg_dl,fluid_retained_ml,available_carb_eaten_g,stomach_carb_g,intestine_carb_g,absorbed_carb_g,excreted_mg_interval,delivered_mg_interval,bladder_glucose_before_mg,bladder_glucose_after_mg,bladder_glucose_before_mg_dl,bladder_glucose_before_pct_wv,meal_at_start_g,meal_carb_g,meal_sugars_g,drink_at_start_ml,fixed_insulin_clock,insulin_time_multiplier_at_minute',
    ];
    const value = (v) => (v == null ? '' : Number(v.toFixed(8)));
    for (const [i, r] of runs.entries()) {
      if (!r?.stats) continue;
      const { plan, day, stats } = r;
      for (let at = plan.start; at <= plan.end; at++) {
        const point = reading(r, at);
        const { action, hit, sample, before, volume, pressure, pulse, glucose, retained } = point;
        const entry = r.steps.find((s) => s.best.at === at)?.best.job.input;
        const meal = entry?.kind === 'meal' ? entry : null;
        const event = hit ? (hit.awake ? 'before_sleep' : 'wake') : at === stats.deferred ? 'deferred' : '';
        lines.push(
          [
            runs.length === 1 ? 'actual' : i === 0 ? 'A' : 'B',
            plan.water,
            plan.limit,
            clock(day, at),
            Math.floor((day.start + at) / 1440),
            at - plan.start,
            action,
            event,
            ...[
              before,
              volume,
              sample?.ml,
              sample?.mg,
              sample?.mgDl,
              sample?.weightVolumePct,
              pressure,
              pulse,
              glucose,
              retained,
              point.consumed,
              point.stomach,
              point.intestine,
              point.absorbed,
              point.excreted,
              point.delivered,
              point.urinaryMass,
              point.urinaryLeft,
              point.urine,
              point.urine === null ? null : point.urine / 1000,
              meal?.items?.reduce((sum, v) => sum + v.grams, 0),
              meal?.amount,
              meal?.sugars,
              entry?.kind === 'water' ? entry.amount : null,
              Number(!!day.person.fixedInsulinClock),
              point.gain,
            ].map(value),
          ].join(','),
        );
      }
    }
    return lines.join('\n') + '\n';
  }
  S.HomeOvernight = Object.freeze({
    csv,
    series,
    peakAt,
    resolve,
    recipe,
    resize,
    dinner,
    timing,
    reading,
    interval,
    request,
    clock,
    start,
    decide,
    forecast,
    visits,
    summarize,
    alternatives,
  });
})(globalThis);
