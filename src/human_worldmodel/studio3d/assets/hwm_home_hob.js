/* A single electric hob. Seconds for heat and water, whole minutes for
 * body events. Only completed visits can supply a bowl at the table. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const cp = 4.184,
    latent = 2257,
    potCapacity = 410,
    efficiency = 0.84,
    boil = 100;
  const standard = Object.freeze({ dish: 'ramyeon', watts: 1400, cover: false });
  const bounds = Object.freeze({ watts: [600, 2000], fill: [250, 1500], simmer: [0, 8] });
  const check = (ok, reason = 'hob') => {
    if (!ok) throw new RangeError(reason);
  };
  const valid = (key, n) => Number.isInteger(n) && n >= bounds[key][0] && n <= bounds[key][1];
  function settings(input = standard) {
    check(
      input &&
        ['water', 'ramyeon'].includes(input.dish) &&
        typeof input.cover === 'boolean' &&
        valid('watts', input.watts),
    );
    const { dish, watts, cover } = input;
    if (dish === 'ramyeon') {
      check(input.fill === undefined && input.simmer === undefined);
      return { dish, watts, cover };
    }
    const { fill, simmer } = input;
    check(valid('fill', fill) && valid('simmer', simmer));
    return { dish, watts, cover, fill, simmer };
  }
  // Air speed is the room setting at the person. Using it at the pan is
  // an explicit approximation. The hood and local hot plume are unresolved.
  const conductance = (cover, air) => (cover ? 0.7 + 0.16 * air : 1.45 + 0.48 * air);
  function schedule(room, input = standard) {
    const pot = settings(input);
    const { temperature: ambient, air } = room;
    const loss = conductance(pot.cover, air);
    const peak = efficiency * pot.watts;
    const hold = pot.cover ? 178 : 418; // delivered W at the automatic simmer setting
    const delta = boil - ambient;
    const rate = (hold - loss * delta) / latent;
    check(Number.isFinite(rate) && rate > 0 && peak > hold && delta > 0);
    const soup = pot.dish === 'ramyeon';
    const simmer = (soup ? 4 : pot.simmer) * 60;
    const recipe = soup ? S.Foods.record(pot.dish) : null;
    // The published mass is for a cooked bowl containing the broth.
    // Back-calculate the charge from target water and expected boil-off.
    // Do not treat the filling water as a second drink.
    const target = soup ? (recipe.grams * recipe.per100.moisture) / 100 : 0;
    const solid = soup ? recipe.grams - target : 0;
    const fill = soup ? target + rate * simmer : pot.fill;
    const base = potCapacity + 1.8 * solid;
    const capacity = base + cp * fill;
    const first = (-capacity / loss) * Math.log1p((-loss * delta) / peak);
    const stop = first + simmer;
    const duration = Math.ceil(stop / 60);
    check(fill > rate * simmer && duration <= S.Dynamics.maxDuration('cook'));
    return {
      pot,
      ambient,
      loss,
      peak,
      hold,
      delta,
      rate,
      simmer,
      solid,
      fill,
      base,
      capacity,
      first,
      stop,
      duration,
    };
  }
  function sample(plan, seconds) {
    check(Number.isFinite(seconds) && seconds >= 0);
    const { pot, ambient, capacity, loss, first, stop, rate, peak, hold } = plan;
    const heated = Math.min(first, seconds),
      simmered = Math.max(0, Math.min(seconds, stop) - first);
    const vapour = simmered * rate,
      water = plan.fill - vapour;
    const temp =
      seconds < first
        ? ambient - (peak / loss) * Math.expm1((-heated * loss) / capacity)
        : ambient + plan.delta * Math.exp((-loss * Math.max(0, seconds - stop)) / (plan.base + cp * water));
    const joules = peak * heated + hold * simmered;
    const power = seconds < first ? pot.watts : seconds < stop ? hold / efficiency : 0;
    return {
      pot,
      seconds,
      water,
      solid: plan.solid,
      temp,
      power,
      vapour,
      wh: joules / (3600 * efficiency),
      phase: seconds < first ? 'heating' : seconds < stop ? 'simmer' : 'off',
      progress: Math.min(1, seconds / stop),
      capacity: plan.base + cp * water,
      ready: seconds >= stop && pot.dish === 'ramyeon',
    };
  }
  function cook(room, pot = standard) {
    const plan = schedule(room, pot);
    return { kind: 'cook', amount: 2, duration: plan.duration, pot: plan.pot };
  }
  // The day log holds the extra appliance inputs. The whole-body solver
  // receives just the duration and activity intensity of food preparation.
  function state(day, at = day.at) {
    check(Number.isFinite(at) && at >= day.entry.at && at <= day.at, 'time');
    const start = day.log.findLastIndex((r) => r.at < at && r.action?.kind === 'cook');
    if (start < 0) return null;
    const row = day.log[start];
    const plan = schedule(row, row.action.pot);
    const out = sample(plan, 60 * (Math.min(at, row.end) - row.at));
    out.at = row.at;
    out.finished = row.end <= at;
    if (!out.finished) out.ready = false;
    else {
      out.power = 0;
      out.phase = out.progress < 1 ? 'stopped' : 'off';
    }
    for (let i = start + 1; i < day.log.length; i++) {
      const v = day.log[i];
      if (v.at >= at) break;
      if (v.action?.fromPot) return null;
      const seconds = 60 * (Math.min(at, v.end) - v.at);
      const k = conductance(out.pot.cover, v.air);
      out.temp = v.temperature + (out.temp - v.temperature) * Math.exp((-seconds * k) / out.capacity);
    }
    return out;
  }
  // First whole minute at or below the requested serving temperature
  // if the room stays as it is. A lukewarm pan never has to be reheated.
  function coolFor(day, target) {
    const p = state(day);
    check(p?.ready && Number.isFinite(target), 'hobEmpty');
    if (p.temp <= target) return 0;
    if (target <= day.temperature) return Infinity;
    const k = conductance(p.pot.cover, day.air);
    const ratio = (p.temp - day.temperature) / (target - day.temperature);
    return Math.ceil((p.capacity * Math.log(ratio)) / (60 * k));
  }
  function plate(day) {
    check(state(day)?.ready, 'hobEmpty');
    return { kind: 'meal', ...S.Foods.meal([S.Foods.entry('ramyeon')]), fromPot: true };
  }
  function visit(day, input, action) {
    if (input.kind === 'cook') {
      const plan = schedule(day, input.pot);
      check(
        !input.fromPot &&
          action.duration <= plan.duration &&
          Number.isInteger(action.duration) &&
          action.duration > 0,
      );
      return { ...action, pot: plan.pot };
    }
    check(input.fromPot === true && action?.kind === 'meal' && input.resumeAt === undefined, 'hobEmpty');
    const source = S.Dynamics.offered(action);
    const meal = plate(day);
    check(
      source.gi === meal.gi &&
        source.items?.length === 1 &&
        source.items[0].id === meal.items[0].id &&
        source.items[0].grams === meal.items[0].grams,
      'hobEmpty',
    );
    return { ...action, fromPot: true };
  }
  // Relative to cooking, assume a preheated serving vessel with the same
  // thermal mass and open-vessel conductance. Estimate the temperature of
  // one well-mixed portion, without changing the body or evaporation ledger.
  // dT/dt = -K(T-Ta)/C(t). C declines linearly over each eating interval.
  // The removed mass carries its instantaneous enthalpy out of the system.
  function advanceBowl(b, room, minutes, eating) {
    if (!minutes || !b.remaining) return b;
    const dt = minutes * 60;
    const eaten = Math.min(b.duration, b.eaten + (eating ? minutes : 0));
    const fraction = Math.max(0, 1 - eaten / b.duration);
    const remaining = b.grams * fraction;
    const capacity = potCapacity + fraction * b.foodCapacity;
    const loss = conductance(false, room.air);
    const drop = b.capacity - capacity;
    const theta = b.temp - room.temperature;
    const integral = drop > 1e-9 ? (-dt * Math.log1p(-drop / b.capacity)) / drop : dt / b.capacity;
    const temp = room.temperature + theta * Math.exp(-loss * integral);
    // Split the sensible energy removed above ambient between the room
    // and food taken. A negative sign permits warming in a hotter room.
    const excess = b.capacity * theta - capacity * (temp - room.temperature);
    const toRoom = (excess * loss) / (loss + drop / dt);
    const removed = b.removed + drop * room.temperature + excess - toRoom;
    const mean = eaten > 0 ? removed / ((b.foodCapacity * eaten) / b.duration) : null;
    return { ...b, remaining, capacity, temp, removed, mean, eaten, exchanged: b.exchanged + toRoom };
  }
  // Reconstruct the exact source visit. A second pan or a different
  // interrupted bowl must never reheat or replenish a saved serving.
  function bowl(day, origin, at = day.at) {
    const i = day.log.findIndex((v) => v.at === origin);
    if (i < 0 || at < origin || !day.log[i].action?.fromPot) return null;
    const p = state(day, origin);
    if (!p?.ready) return null;
    const duration = S.Dynamics.offered(day.log[i].action).duration;
    const grams = p.water + p.solid;
    let b = {
      origin,
      duration,
      grams,
      remaining: grams,
      temp: p.temp,
      initial: p.temp,
      capacity: p.capacity,
      foodCapacity: p.capacity - potCapacity,
      eaten: 0,
      exchanged: 0,
      removed: 0,
      mean: null,
    };
    for (let j = i; j < day.log.length; j++) {
      const row = day.log[j];
      if (row.at >= at || !b.remaining) break;
      const eating = j === i || row.resumeAt === origin;
      b = advanceBowl(b, row, Math.min(at, row.end) - row.at, eating);
    }
    return b;
  }
  function onTable(day, t) {
    const row = day.log.findLast((r) => r.at <= t && r.id === 'table');
    if (!row) return null;
    const b = bowl(day, row.resumeAt ?? row.at, t);
    return b && (b.remaining || row.end === t) ? b : null;
  }
  function bowlHistory(day) {
    const cooked = new Set(day.log.filter((r) => r.action?.fromPot).map((r) => r.at));
    if (!cooked.size) return [];
    const source = (r) => r.resumeAt ?? r.at;
    const origin = source(day.log.findLast((r) => cooked.has(source(r))));
    let b = bowl(day, origin, origin);
    if (!b) return [];
    const points = [b];
    for (const row of day.log) {
      if (row.at < origin) continue;
      if (!b.remaining) break;
      for (let t = row.at; t < Math.min(day.at, row.end); t++) {
        b = advanceBowl(b, row, 1, source(row) === origin);
        points.push(b);
      }
    }
    return points;
  }
  // Incremental vapour mass from this hob. Integrate each overlap with
  // the constant boiling source exactly under the room exchange rate.
  function advance(grams, ach, seconds, rate = 0) {
    const k = ach / 3600,
      removed = -Math.expm1(-k * seconds);
    return grams * (1 - removed) + rate * (k ? removed / k : seconds);
  }
  function vapour(day, at = day.at) {
    check(Number.isFinite(at) && at >= day.entry.at && at <= day.at, 'time');
    let grams = 0,
      emitted = 0;
    for (const row of day.log) {
      if (row.at >= at) break;
      const elapsed = 60 * (Math.min(row.end, at) - row.at);
      const ach = S.HomeAir.exchange(row);
      if (row.action?.kind !== 'cook') grams = advance(grams, ach, elapsed);
      else {
        const { first, stop, rate } = schedule(row, row.action.pot);
        const start = Math.min(elapsed, first),
          finish = Math.min(elapsed, stop);
        grams = advance(grams, ach, start);
        grams = advance(grams, ach, finish - start, rate);
        grams = advance(grams, ach, elapsed - finish);
        emitted += (finish - start) * rate;
      }
    }
    return { grams, emitted, density: grams / S.HomeAir.volume };
  }
  function serve(day) {
    return { id: 'table', input: plate(day), pickup: 'hob' };
  }
  // Parse only explicit cooking language. "Eat ramyeon" and "drink water"
  // still mean ready-made food or a tap visit, with no surprise preparation.
  function command(raw, cooked = false) {
    if (
      !cooked &&
      !/(?:끓|(?:인덕션|냄비).*(?:가열|데우)|\b(?:boil|simmer|cook|cooked|prepared)\b)/iu.test(raw)
    )
      return null;
    let s = (S.ScenarioPrompt?.normalize(raw) ?? raw.normalize('NFKC').trim().toLowerCase())
      .replace(/[.!? ]+$/u, '')
      .replace(/^please\s+/u, '');
    const later =
      /^(\d+)\s*(분|시간)\s*(?:(?:뒤|후)에?|있다가)\s*/u.exec(s) ||
      /^(?:after |in )(\d+)\s*(minutes?|mins?|hours?|h)\s+/u.exec(s) ||
      /^(\d+)\s*(minutes?|mins?|hours?|h) later\s+/u.exec(s);
    let delay = 0;
    if (later) {
      delay = Number(later[1]) * (/^(시간|h)/u.test(later[2]) ? 60 : 1);
      s = s.slice(later[0].length);
    }
    const plate =
      /^(?:끓여\s*(?:둔|놓은)\s*라면(?:을)?\s*(?:먹기|먹어|먹고|먹자)|(?:eat|serve) (?:the )?(?:prepared|cooked) (?:ramen|ramyeon|ramyun))$/u.test(
        s,
      );
    const it =
      cooked &&
      /^(?:(?:(?:그\s*)?라면(?:을)?\s*)?(?:먹기|먹어|먹고|먹자)|eat (?:it|the (?:ramen|ramyeon|ramyun)))$/u.test(
        s,
      );
    if (!it && !plate && !/(?:끓|(?:인덕션|냄비).*(?:가열|데우)|\b(?:boil|simmer|cook)\b)/u.test(s))
      return null;
    check(!later || (delay >= 1 && delay <= 240), 'duration');
    if (plate || it) return { take: true, delay };
    const soup = /(?:라면|\b(?:ramen|ramyeon|ramyun)\b)/u.test(s);
    let watts = standard.watts,
      cover = false,
      simmer = 0,
      fill = 500;
    const take = !!(soup && /(?:먹|eat\b)/u.test(s));
    const quantity = (n, unit) => {
      const v = Number(n) * (unit ? 1000 : 1);
      return Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : v;
    };
    const amount = /(?:\b(?:at|on)\s+)?(\d+(?:\.\d+)?)\s*(k|킬로)?(?:w(?:atts?)?|와트)(?:으로|로|에서)?/u;
    s = s.replace(amount, (_, n, k) => {
      watts = quantity(n, k);
      return ' ';
    });
    s = s.replace(
      /(?:뚜껑(?:을)?\s*(?:덮고|닫고|덮어(?:서)?|닫아(?:서)?)|(?:(?<!out )with (?:a |the )?lid(?: on)?|\bcovered)\b)/u,
      () => {
        cover = true;
        return ' ';
      },
    );
    s = s.replace(/(?:뚜껑(?:을)?\s*(?:없이|열고)|uncovered\b|without (?:a |the )?lid\b)/u, () => {
      check(!cover, 'hobSyntax');
      return ' ';
    });
    s = s
      .replace(/(?:인덕션|냄비|주방|부엌)(?:에서|에)?\s*/gu, ' ')
      .replace(/\bon (?:the )?(?:stove|hob)\b/u, ' ');
    if (!soup) {
      s = s.replace(/\b(?:a|one) (lit(?:er|re))\b/u, '1 $1');
      s = s.replace(
        /(\d+(?:\.\d+)?)\s*(millilit(?:er|re)s?|lit(?:er|re)s?|ml|l|밀리리터|리터)(?:를|을)?/u,
        (_, n, unit) => {
          fill = quantity(n, /^(?:l|리터)/u.test(unit));
          return ' ';
        },
      );
      s = s.replace(/(?:for\s+)?(\d+)\s*(?:분(?:간|동안)?|min(?:ute)?s?\b)/u, (_, n) => {
        simmer = Number(n);
        return ' ';
      });
    }
    s = s.replace(/\s+/gu, ' ').trim();
    const water =
      /^(?:물(?:을)?\s*(?:(?:넣고|붓고)\s*)?(?:끓(?:이기|이고|여|여줘|여라|이자|여\s*줘)|가열(?:하기)?|데우기)|(?:boil|simmer)\s+(?:of )?(?:the )?water)$/u;
    const meal =
      /^(?:라면(?:을)?\s*(?:(?:한|1)\s*(?:개|그릇|봉지|인분)(?:을|를)?\s*)?끓(?:이기|이고|이자|여(?:서)?(?:\s*(?:줘|먹기|먹어|먹고|먹자|먹어줘))?)|cook(?:\s+&\s+eat)?\s+(?:(?:a|one|1)\s+(?:bowl|pack|packet)\s+of\s+)?(?:ramen|ramyeon|ramyun))$/u;
    check((soup ? meal : water).test(s), 'hobSyntax');
    return {
      pot: settings(soup ? { dish: 'ramyeon', watts, cover } : { dish: 'water', watts, cover, simmer, fill }),
      take,
      delay,
    };
  }
  function jobs(day, request) {
    if (!request.pot) return [serve(day)];
    const item = { id: 'hob', input: cook(day, request.pot) };
    if (!request.take) return [item];
    const result = S.HomeDay.use(day, S.HomeMap.stations.hob[0], 'hob', item.input);
    return [item, serve(result)];
  }
  // While comparing one change, keep later meal nutrition identical
  // when resting instead of cooking, as if the meal were ready-made.
  function compareInput(queue, index, skip) {
    const input = queue[index].input;
    if (!input.fromPot || skip < 0 || index <= skip || queue[skip].id !== 'hob') return input;
    if (queue.slice(skip + 1, index).some((job) => job.id === 'hob')) return input;
    return { ...input, fromPot: undefined };
  }
  const columns = [
    'hob_contents',
    'hob_lid',
    'hob_phase',
    'hob_temperature_c',
    'hob_water_g',
    'hob_power_w',
    'hob_visit_wh',
    'hob_visit_evaporated_g',
    'hob_day_evaporated_g',
    'hob_vapour_still_indoors_g',
    'hob_added_vapour_g_per_m3',
    'plated_from_hob',
    'bowl_origin_minute',
    'bowl_start_c',
    'bowl_remaining_g',
    'bowl_temperature_c',
    'bowl_mean_eaten_c',
    'bowl_heat_to_room_kj',
  ];
  function fields(day, t, row) {
    if (t < day.entry.at) return columns.map(() => '');
    const start = t === row?.at ? row.action : null;
    // A sample at a transition describes the pot before the next
    // handling step. The event columns state what starts at that time.
    const p = state(day, t);
    const air = vapour(day, t);
    const b = onTable(day, t);
    return [
      p?.pot.dish,
      p ? (p.pot.cover ? 'on' : 'off') : null,
      p?.phase,
      p?.temp.toFixed(4),
      p?.water.toFixed(4),
      p?.power.toFixed(4),
      p?.wh.toFixed(4),
      p?.vapour.toFixed(4),
      air.emitted.toFixed(4),
      air.grams.toFixed(4),
      air.density.toFixed(6),
      start?.fromPot ? 1 : '',
      b?.origin,
      b?.initial.toFixed(4),
      b?.remaining.toFixed(4),
      b?.remaining ? b.temp.toFixed(4) : '',
      b?.mean?.toFixed(4),
      b ? (b.exchanged / 1000).toFixed(6) : '',
    ];
  }
  S.HomeHob = Object.freeze({
    columns,
    fields,
    command,
    jobs,
    serve,
    compareInput,
    standard,
    bounds,
    cp,
    latent,
    efficiency,
    schedule,
    sample,
    settings,
    cook,
    coolFor,
    advanceBowl,
    bowl,
    onTable,
    bowlHistory,
    state,
    plate,
    visit,
    advance,
    vapour,
  });
})(globalThis);
