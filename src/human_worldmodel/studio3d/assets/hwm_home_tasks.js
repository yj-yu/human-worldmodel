/* Goal-directed planning in the apartment. Enumerate independent visits
 * on private copies of the home, with explicit physical preconditions.
 * Only the first action is dispatched. All later decisions use the real log. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    K = S.HomeHob,
    L = S.HomeLiving;
  const fields = Object.freeze({
    minutes: [55, 5, 180],
    temperature: [65, 35, 90],
    watts: [1400, ...K.bounds.watts],
    drink: [0, 0, 500],
    bike: [0, 0, 20],
    ride: [75, S.Dynamics.events.ergometer.min, S.Dynamics.events.ergometer.max],
    bladder: [0, 0, 500],
  });
  const assert = (ok, code = 'taskRange') => {
    if (!ok) throw new RangeError(code);
  };
  const elapsed = (log, kind) =>
    log.filter((r) => r.action?.kind === kind).reduce((n, r) => n + r.end - r.at, 0);
  const volume = (log) =>
    log.filter((r) => r.action?.kind === 'water').reduce((n, r) => n + r.action.amount, 0);
  const bowlOnTable = (day) =>
    H.leftovers(day).find((p) => day.log.some((r) => r.at === p.at && r.action?.fromPot));
  function kitchen(day, meal = true) {
    if (!meal) return { plate: null, source: 'none', replaces: false };
    const plate = bowlOnTable(day);
    const pot = K.state(day);
    return {
      plate: plate?.at ?? null,
      source: plate ? 'table' : pot?.ready ? 'pot' : 'fresh',
      replaces: !!(!plate && pot && !pot.ready),
    };
  }
  function start(day, options = {}) {
    const goal = {};
    for (const [k, [base, lo, hi]] of Object.entries(fields)) {
      const n = options[k] === undefined ? base : options[k];
      assert(Number.isInteger(n) && n >= lo && n <= hi);
      goal[k] = n;
    }
    assert((!goal.bladder || goal.bladder >= 50) && (!goal.drink || goal.drink >= 10));
    for (const k of ['meal', 'tidy']) {
      const v = options[k] === undefined ? true : options[k];
      assert(typeof v === 'boolean');
      goal[k] = v;
    }
    const { priority = 'time', lid = 'auto' } = options;
    assert(['time', 'electric', 'distance'].includes(priority) && ['auto', 'off', 'on'].includes(lid));
    assert(goal.meal || goal.tidy || goal.bike || goal.drink || goal.bladder, 'taskEmpty');
    assert(day.at + goal.minutes <= 1440, 'time');
    return {
      kind: 'tasks',
      index: day.log.length,
      start: day.at,
      end: day.at + goal.minutes,
      metres: day.metres,
      goal,
      priority,
      lid,
      ...kitchen(day, goal.meal),
    };
  }
  function remaining(day, plan) {
    const log = day.log.slice(plan.index);
    const { goal, plate } = plan;
    const meal =
      goal.meal &&
      (plate === null ? !log.some((r) => r.action?.fromPot) : H.leftovers(day).some((p) => p.at === plate));
    const hands = log.findLast((r) => r.id !== 'walk')?.action?.kind === 'void';
    const drink = Math.max(0, goal.drink - volume(log));
    const bike = Math.max(0, goal.bike - elapsed(log, 'ergometer'));
    return { meal, hands, drink, bike };
  }
  const job = (id, kind, amount, duration) => ({
    id,
    input: { kind, ...(amount !== null ? { amount } : {}), ...(duration ? { duration } : {}) },
  });
  // The wait is the earliest whole minute that works for this order.
  // A tray route may itself cross a walking minute before the meal starts.
  function travel(day, path) {
    return Math.floor((day.pending + path.legs.reduce((n, m) => n + m, 0)) / H.strideMinute);
  }
  function branch(day, p, plan) {
    const cache = new Map(),
      tally = { nodes: 0, orders: 0, solves: 0, discarded: 0 },
      seen = new Set();
    const list = [];
    function route(from, job) {
      const id = [...from, job.pickup, job.id].join('/');
      if (!cache.has(id)) cache.set(id, L.route(from, job));
      return cache.get(id);
    }
    function add(state, job, reason) {
      const { ledger, position, steps } = state;
      const path = route(position, job);
      const next = H.stage(ledger, path, job);
      const end = next.at;
      const at = end - (job.input.duration || 1);
      const step = { job, at, end, reason, metres: next.metres - ledger.metres };
      const heating = job.input.kind === 'cook';
      const source = job.input.fromPot ? K.state(next, at) : null;
      if (source) {
        assert(source.ready && source.temp <= plan.goal.temperature + 1e-8, 'taskTemperature');
        step.temp = source.temp;
      }
      if (heating) step.wh = K.state(next).wh;
      return {
        ledger: next,
        position: path.position,
        steps: steps.concat(step),
        wh: state.wh + (step.wh ?? 0),
        hot: state.hot || heating,
        cover: heating ? job.input.pot.cover : state.cover,
        cooling: state.cooling + (job.id === 'wait' ? end - at : 0),
        reused:
          state.reused + (state.hot && !source && job.id !== 'wait' && state.meal ? end - ledger.at : 0),
        meal: state.meal && !source && job.input.resumeAt === undefined,
      };
    }
    function attempt(fn) {
      try {
        return fn();
      } catch (e) {
        if (
          !(
            e instanceof RangeError &&
            ['time', 'distance', 'count', 'overlap', 'sleepOverlap', 'duration'].includes(e.message)
          )
        )
          throw e;
        seen.add(e.message);
        tally.discarded++;
        return null;
      }
    }
    function search(state, todo) {
      tally.nodes++;
      const d = state.ledger,
        { meal, hands, drink, bike } = todo;
      const wash = plan.goal.tidy ? H.sinkLoad(d).minutes : 0;
      if (hands) {
        return attempt(() =>
          search(add(state, job('basin', 'wash', 2, 1), 'hands'), { ...todo, hands: false }),
        );
      }
      if (!meal && !wash && !drink && !bike) {
        list.push(state);
        tally.orders++;
        return;
      }
      if (meal) {
        const plate = plan.plate;
        if (plate !== null) {
          const take = { id: 'table', input: H.resume(d, plate) };
          attempt(() => search(add(state, take, 'resume'), { ...todo, meal: false }));
        } else if (K.state(d)?.ready) {
          const take = K.serve(d);
          const cool = K.coolFor(d, plan.goal.temperature);
          if (!Number.isFinite(cool)) seen.add('cold');
          else
            attempt(() => {
              const minutes = Math.max(0, cool - travel(d, route(state.position, take)));
              if (minutes > 240) {
                seen.add('cold');
                return;
              }
              const ready = minutes ? add(state, job('wait', 'rest', null, minutes), 'cool') : state;
              search(add(ready, take, 'serve'), { ...todo, meal: false });
            });
        } else {
          for (const cover of plan.lid === 'auto' ? [false, true] : [plan.lid === 'on']) {
            const input = K.cook(d, { dish: 'ramyeon', watts: plan.goal.watts, cover });
            attempt(() => search(add(state, { id: 'hob', input }, 'cook'), todo));
          }
        }
      }
      // A sink visit clears all currently completed plates. Split very
      // large queues into legal visits before considering another stop.
      if (wash)
        attempt(() => {
          let after = state;
          const cap = S.Dynamics.maxDuration('dishes');
          for (let n = wash; n > 0; n -= cap)
            after = add(after, job('sink', 'dishes', 2, Math.min(cap, n)), 'tidy');
          search(after, todo);
        });
      if (bike)
        attempt(() =>
          search(add(state, job('bike', 'ergometer', plan.goal.ride, bike), 'bike'), { ...todo, bike: 0 }),
        );
      if (drink)
        attempt(() =>
          search(add(state, job('sink', 'water', drink, Math.ceil(drink / 125)), 'drink'), {
            ...todo,
            drink: 0,
          }),
        );
    }
    const todo = remaining(day, plan);
    const pot = todo.meal && plan.plate === null ? K.state(day) : null;
    const start = {
      ledger: day,
      position: p,
      steps: [],
      wh: 0,
      cooling: 0,
      hot: !!pot?.ready,
      cover: pot?.ready ? pot.pot.cover : null,
      reused: 0,
      meal: todo.meal,
    };
    search(start, todo);
    return { list, add, tally, attempt, seen };
  }
  function readouts(d, from) {
    const now = (k) => H.value(d, k);
    const energy = now('energy') - H.value(d, 'energy', from);
    return {
      glucose: now('glucose'),
      energy,
      bladder: now('bladder'),
      roomCO2: now('roomCO2'),
      retained: now('retained'),
    };
  }
  function compare(key) {
    return (a, b) => {
      const time = a.ledger.at - b.ledger.at,
        energy = a.wh - b.wh;
      const distance = a.ledger.metres - b.ledger.metres;
      const path = Math.abs(distance) < 1e-7 ? 0 : distance;
      return (
        (key === 'electric' ? energy : key === 'distance' ? path : time) ||
        time ||
        energy ||
        path ||
        a.steps.length - b.steps.length
      );
    };
  }
  function search(day, position, plan) {
    const { list, add, tally, attempt, seen } = branch(day, position, plan);
    const cache = new Map();
    function predict(state) {
      const d = state.ledger;
      const key = d.at + '|' + JSON.stringify(d.events);
      if (!cache.has(key)) {
        const solved = d.run ? d : H.evaluate(d);
        if (!d.run) tally.solves++;
        cache.set(key, readouts(solved, plan.start));
      }
      return cache.get(key);
    }
    function finish(state) {
      const stats = predict(state);
      if (!plan.goal.bladder || stats.bladder <= plan.goal.bladder) return { ...state, stats };
      // An optional terminal check, applied at most once. It makes no
      // assertion about the maximum reached earlier in the plan.
      if (day.log.slice(plan.index).some((r) => r.action?.kind === 'void')) return null;
      const first = add(state, job('toilet', 'void', 100), 'bladder');
      const last = add(first, job('basin', 'wash', 2, 1), 'hands');
      const after = predict(last);
      if (after.bladder > plan.goal.bladder) return null;
      return { ...last, stats: after, beforeVoid: stats.bladder };
    }
    // The optional visit can only add time and distance. Use this lower
    // bound to avoid simulating routes that cannot win the comparison.
    const solved = new Map();
    function pick(key, options = list, limit = plan.end) {
      const order = compare(key);
      let best = null;
      for (const option of [...options].sort(order)) {
        if (best && order(option, best) >= 0) break;
        if (option.ledger.at > limit) continue;
        if (!solved.has(option))
          solved.set(
            option,
            attempt(() => finish(option)),
          );
        const s = solved.get(option);
        if (s && s.ledger.at <= limit && (!best || order(s, best) < 0)) best = s;
      }
      return best;
    }
    const best = pick(plan.priority);
    const quick = pick('time', list, 1440);
    function info(s) {
      if (!s) return null;
      const { steps, stats, cooling, cover, wh, reused, beforeVoid } = s;
      const end = s.ledger.at,
        metres = s.ledger.metres - day.metres;
      const ordered = steps.find((step) => step.temp !== undefined);
      return { steps, end, metres, wh, cover, stats, cooling, reused, beforeVoid, temp: ordered?.temp };
    }
    const alternative = best
      ? pick(
          'time',
          list.filter((s) => s.cover !== best.cover),
          1440,
        )
      : null;
    const serial = best?.reused
      ? pick(
          'time',
          list.filter((s) => s.cover === best.cover && !s.reused),
          1440,
        )
      : null;
    const selected = info(best || quick);
    return {
      ok: !!best,
      selected,
      other: info(alternative),
      serial: info(serial),
      fastest: info(quick),
      tally,
      at: day.at,
      reason: best ? null : quick ? 'late' : seen.has('cold') ? 'cold' : seen.has('count') ? 'count' : 'time',
    };
  }
  function decide(day, position, plan, forecast = null) {
    const answer = forecast || search(day, position, plan);
    if (!answer.ok) throw new RangeError('taskMiss');
    const { steps, end, stats } = answer.selected;
    if (!steps.length) return null;
    return {
      at: day.at,
      reason: steps[0].reason,
      best: steps[0],
      projected: end,
      stats,
      count: answer.tally.orders,
    };
  }
  // A request states objectives in any order. Keep ordinary sentence
  // interpretation for explicit routes without a deadline or goal marker.
  function request(raw) {
    let s = S.ScenarioPrompt.normalize(raw)
      .trim()
      .replace(/[.!? ]+$/u, '');
    const header =
      /^(?:집안\s*목표|(?:집안일\s*)?계획(?=\s|:|$)|목표\s*(?:설정|계획)?|자동\s*계획|(?:home )?goals?\b|plan(?: my day)?\b)\s*[:：,]?\s*/u;
    const marked = header.test(s);
    const actions =
      /(?:라면|설거지|방광|자전거|물\s*\d|\b(?:ramen|ramyeon|ramyun|bladder|cycle|bike|water|dishes)\b)/u;
    if (
      !marked &&
      /(?:알아서\s*(?:생활|지내|살아)|넘(?:으)?면|도달하면|때까지|이상(?:이)?면|미만이면|이하(?:가)?(?:되)?면|\b(?:until|when|if)\b)/u.test(
        s,
      )
    )
      return null;
    if (
      !marked &&
      (!actions.test(s) || !/(?:알아서|(?:분|시간)\s*(?:이?내(?:에|로)?|안에)|\bwithin\b)/u.test(s))
    )
      return null;
    s = s.replace(header, '').replace(/\bwithin\s+(\d+)\s*분/u, 'within $1 minutes');
    if (!s) return {};
    const options = {};
    const unique = (key, value) => {
      assert(!Object.hasOwn(options, key), 'taskSyntax');
      options[key] = value;
    };
    const deadline =
      /(?:(\d+)\s*(시간)(?:\s*(\d+)\s*분)?|(\d+)\s*분)\s*(?:이?내(?:에|로)?|안에)|(?:within|in)\s+(\d+)\s*(hours?|h|minutes?|mins?)\b(?:\s*(\d+)\s*(?:minutes?|mins?)\b)?/u;
    s = s.replace(deadline, (_, h, unit, m, n, k, u, r) => {
      assert(!r || /^h/u.test(u), 'taskSyntax');
      const minutes = h
        ? Number(h) * 60 + Number(m || 0)
        : n
          ? Number(n)
          : Number(k) * (/^h/u.test(u) ? 60 : 1) + Number(r || 0);
      unique('minutes', minutes);
      return ' ';
    });
    const clauses = [
      [
        /^(?:라면(?:을)?\s*(?:1\s*(?:그릇|봉지|개|인분)(?:을|를)?)?\s*(?:끓여(?:서)?\s*)?(?:먹고|먹기|먹어(?:줘)?|먹자|먹는\s*것)?|(?:(?:eat|finish)\s+)?(?:1\s+bowl\s+of\s+)?(?:ramen|ramyeon|ramyun)\b)/u,
        () => unique('meal', true),
      ],
      [
        /^(?:설거지(?:를)?(?:까지|도)?\s*(?:하기|하고)?|(?:wash(?:ing)?(?: the)? )?dishes\b)/u,
        () => unique('tidy', true),
      ],
      [
        /^(?:drink\s+)?water\s+(\d+)\s*(ml|cups?)\b/u,
        ([, n, b]) => unique('drink', Number(n) * (b === 'ml' ? 1 : 250)),
      ],
      [
        /^(?:물(?:을)?\s*(\d+)\s*(ml|밀리리터|잔|컵)(?:을|를)?\s*(?:마시기|마시고|마셔)?|(?:drink\s+)?(\d+)\s*(ml|cups?)\s*(?:of\s+)?water\b)/u,
        ([, a, b, c, d]) => unique('drink', Number(a || c) * (/^(잔|컵|cup)/u.test(b || d) ? 250 : 1)),
      ],
      [
        /^(?:(?:실내\s*)?자전거(?:를)?\s*(?:(\d+)\s*(?:w|와트)(?:로|으로)?\s*)?(\d+)\s*분(?:간)?\s*(?:타기|타고|타)?|(?:cycle|bike)(?:\s+at\s+(\d+)\s*w)?(?:\s+for)?\s+(\d+)\s*(?:min(?:ute)?s?)\b)/u,
        ([, w, m, y, n]) => {
          if (w || y) unique('ride', Number(w || y));
          unique('bike', Number(m || n));
        },
      ],
      [
        /^(?:(?:마지막|완료\s*시)?\s*방광(?:은|을|에)?\s*(\d+)\s*ml\s*(?:이하(?:로)?|이내(?:로)?)|(?:final )?bladder (?:at most |<=\s*)(\d+)\s*ml\b)/u,
        ([, a, b]) => unique('bladder', Number(a || b)),
      ],
      [/^(?:인덕션|가열|hob)\s*(\d+)\s*(?:w|와트)(?:로|으로)?/u, ([, n]) => unique('watts', Number(n))],
      [/^(?:뚜껑(?:을)?\s*(?:덮고|닫고|덮기)|lid on\b)/u, () => unique('lid', 'on')],
      [/^(?:뚜껑(?:을)?\s*(?:열고|없이|열기)|lid off\b)/u, () => unique('lid', 'off')],
      [
        /^(?:첫술\s*|(?:first bite|serve)\s+(?:at most |at |<=\s*)?)?(\d+)\s*(?:°\s*c?|도)(?:\s*(?:까지|이하로|이하에서))?\s*(?:식혀(?:서)?\s*)?(?:먹고|먹기|먹어)?/u,
        ([, n]) => unique('temperature', Number(n)),
      ],
      [/^(?:전기(?:를)?\s*(?:적게|아껴서|아끼기)|절전|save power\b)/u, () => unique('priority', 'electric')],
      [/^(?:빠르게|가장\s*빨리|최단\s*시간|fastest\b)/u, () => unique('priority', 'time')],
      [/^(?:최단\s*거리|가깝게|적게\s*걷기|shortest walk\b)/u, () => unique('priority', 'distance')],
    ];
    const end = /^(?:알아서\s*)?(?:계획해|끝내|마쳐|해|하기|해봐)?\s*(?:줘|주세요)?$/u;
    for (let i = 0; i < 20; i++) {
      s = s
        .replace(/^[\s,:;·+]+/u, '')
        .replace(/^(?:그리고|하고|랑|와|과|and\b|알아서)\s*/u, '')
        .trim();
      if (end.test(s)) break;
      let found = false;
      for (const [re, accept] of clauses) {
        const match = re.exec(s);
        if (!match) continue;
        accept(match);
        s = s.slice(match[0].length);
        found = true;
        break;
      }
      assert(found, 'taskSyntax');
    }
    assert(end.test(s), 'taskSyntax');
    if (!options.meal)
      assert(!['temperature', 'watts', 'lid'].some((k) => Object.hasOwn(options, k)), 'taskSyntax');
    if (!options.meal && !options.tidy && !options.bike && !options.drink && !options.bladder) {
      assert(marked && Object.keys(options).every((k) => k === 'minutes' || k === 'priority'), 'taskSyntax');
      return options;
    }
    return { meal: false, tidy: false, ...options };
  }
  S.HomeTasks = Object.freeze({ fields, request, kitchen, start, remaining, readouts, search, decide });
})(globalThis);
