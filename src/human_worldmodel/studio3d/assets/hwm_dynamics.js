/* Intraday, paired, single-subject scenarios. No network, storage, DOM or wall clock.
 * Model assumptions and verification scope: docs/14-world-state.md.
 * This is a research simulator. These trajectories are not medical observations.
 */
(function (root) {
  'use strict';
  const studio = (root.HWMStudio ||= {});
  const clip = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const positive = (x) => Math.max(0, x);
  const approach = (value, target, tau) => target + (value - target) * Math.exp(-1 / tau);
  const within = (value, limits) => Number.isFinite(value) && value >= limits.min && value <= limits.max;
  const range = (min, max, value, unit, step = 1) => ({ min, max, value, unit, step });

  const profile = {
    age: range(18, 80, 35, 'yr'),
    mass: range(40, 160, 72, 'kg', 0.1),
    height: range(130, 220, 170, 'cm', 0.1),
    hr: range(40, 105, 60, 'bpm', 0.1),
    sbp: range(90, 155, 113.3, 'mmHg', 0.1),
    glucose: range(70, 125, 90, 'mg/dL', 0.1),
    fitness: range(18, 85, 44, 'mL/kg/min', 0.1),
    flow: range(3, 8, 4.8, 'L/min', 0.1),
    // Bentley et al. 2018, 40–160 W, observed slopes of cardiac output
    // vs oxygen uptake. A sensitivity control, not an individualized fit.
    flowGain: range(3.3, 7, 5, 'L/L O₂', 0.1),
    breaths: range(10, 22, 14, '/min'),
    tidal: range(250, 1100, 500, 'mL', 10),
    caffeineHalf: range(3, 8, 5, 'h', 0.1),
    caffeineRate: range(1.5, 10, 2.2, '/h', 0.1),
  };
  // Absolute bilateral filtration (not standardized per body surface area).
  // Coupling is enabled only by an explicit renal profile. Historical trials
  // retain the old high-glucose sink. See tools/evidence/RENAL_GLUCOSE.md.
  const renalLimits = {
    filtration: range(55, 180, 120, 'mL/min'),
    threshold: range(135, 230, 190, 'mg/dL'),
    trace: range(0, 0.12, 0.03, '%', 0.01),
    background: range(0.2, 3, 0.8, 'mL/min', 0.05),
    delay: range(0, 15, 5, 'min'),
    initial: range(0, 600, 100, 'mL', 5),
    concentration: range(0, 5000, undefined, 'mg/dL', 0.1),
  };
  function kidney(input = {}) {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      Object.keys(input).some((k) => !Object.hasOwn(renalLimits, k))
    )
      throw new RangeError('renal');
    const params = {};
    for (const [key, limits] of Object.entries(renalLimits)) {
      const value = Object.hasOwn(input, key) ? input[key] : limits.value;
      if (key === 'concentration' && value === undefined) continue;
      if (!within(value, limits) || (key === 'delay' && !Number.isInteger(value))) throw new RangeError(key);
      params[key] = value;
    }
    return params;
  }
  // Mean saturation concentration from two group means, not an estimate
  // of a particular individual's transport maximum. Assume a uniform
  // spread of saturation concentrations and integrate the overflow.
  const meanSaturation = (337 * 100) / 139;
  function escape(g, { threshold, trace }) {
    const width = 2 * (meanSaturation - threshold);
    const rise = positive(g - threshold);
    const spill = rise < width ? (rise * rise) / (2 * width) : g - meanSaturation;
    return spill + (trace / 100) * (g - spill);
  }
  function filtrationAt(g, input) {
    if (!Number.isFinite(g) || g < 0) throw new RangeError('glucose');
    const params = kidney(input),
      flow = params.filtration / 100;
    const filtered = g * flow,
      excreted = escape(g, params) * flow;
    return {
      filtered,
      excreted,
      reabsorbed: filtered - excreted,
      maximum: (1 - params.trace / 100) * flow * meanSaturation,
    };
  }
  const ingredients = {
    protein: range(0, 120, 0, 'g', 0.5),
    fat: range(0, 90, 0, 'g', 0.5),
    fiber: range(0, 50, 0, 'g', 0.5),
  };
  const mealDetails = {
    sugars: range(0, 360, 0, 'g', 0.1),
    moisture: range(0, 1500, 0, 'g', 0.1),
  };
  const composition = { ...ingredients, ...mealDetails };
  // Energy delivery limit for an explicitly specified carbohydrate solution.
  // The midpoint is a scenario setting, not an individual measurement.
  const drinkRate = range(1, 4, 2.5, 'kcal/min', 0.1);
  const grade = range(0, 15, 0, '%', 0.5);
  const rpm = range(50, 110, 75, 'rpm');
  const stairRise = range(90, 200, 146, 'mm');
  const stairDirections = ['up', 'down', 'both'];
  const climate = {
    humidity: range(0, 100, 50, '%', 1),
    air: range(0.1, 4, 1, 'm/s', 0.1),
  };
  const walkReading = {
    speed: range(2.7, 5.8, 4.5, 'km/h', 0.1),
    slope: range(0, 5, 0, '%', 0.5),
    pulse: range(40, 210, 100, 'bpm'),
  };
  const cycleReading = {
    rest: range(2, 100, 14, '/min', 0.1),
    active: range(2, 100, 20, '/min', 0.1),
  };
  const events = {
    meal: range(0.1, 360, 60, 'g', 0.1),
    walk: { ...range(1.6, 6.5, 4.8, 'km/h', 0.1), duration: 30, exercise: true },
    run: { ...range(6, 20, 9, 'km/h', 0.1), duration: 30, exercise: true },
    cycle: { ...range(8, 38, 18, 'km/h', 0.1), duration: 40, exercise: true },
    ergometer: { ...range(50, 200, 100, 'W'), duration: 20, exercise: true },
    stairs: { ...range(20, 150, 100, 'steps/min'), duration: 3, exercise: true },
    lift: { ...range(3, 8, 5, 'MET', 0.1), duration: 30, exercise: true },
    // 2024 Adult Compendium 13040, a grouped 19–59 y grooming estimate.
    // Route through the existing demand model, with no intake or new steps.
    wash: { ...range(2, 2, 2, 'MET'), duration: 1, exercise: true },
    // Adult Compendium 05041. Water at the tap is not ingested.
    dishes: { ...range(2, 2, 2, 'MET'), duration: 5, exercise: true },
    // Adult Compendium 05050. Appliance settings belong to the room.
    cook: { ...range(2, 2, 2, 'MET'), duration: 8, exercise: true },
    water: range(10, 1500, 300, 'mL'),
    coffee: range(1, 300, 100, 'mg'),
    sleep: range(0, 12, 8, 'h', 0.1),
    // A timed binary state. Only its onset and duration are editable.
    asleep: { ...range(1, 1, 1, ''), duration: 30 },
    stress: { ...range(1, 10, 6, '/10'), duration: 30 },
    heat: { ...range(20, 42, 32, '°C', 0.1), duration: 60 },
    wind: { ...range(-12.5, 12.5, 6, 'm/s', 0.1), duration: 30 },
    void: range(1, 100, 100, '%'),
  };
  const metrics = {
    hr: ['bpm', 0],
    sbp: ['mmHg', 0],
    glucose: ['mg/dL', 0],
    breaths: ['/min', 1],
    ventilation: ['L/min', 1],
    tidal: ['mL', 0],
    flow: ['L/min', 1],
    stroke: ['mL/beat', 1],
    o2Pulse: ['mL/beat', 1],
    oxygen: ['mL/kg/min', 1],
    water: ['mL', 0],
    energy: ['kcal', 0],
    insulin: ['µU/mL', 1],
    gut: ['g', 1],
    caffeine: ['mg/L', 2],
    pressure: ['%', 0],
    sweat: ['mL', 0],
    sweatRate: ['mL/h', 0],
    evap: ['W', 0],
    ceiling: ['W', 0],
    stepRate: ['steps/min', 1],
    steps: ['steps', 0],
    diuresis: ['mL', 0],
    retained: ['mL', 0],
    bladder: ['mL', 0],
    voided: ['mL', 0],
    glucoseLoss: ['mg', 1],
  };
  const metricNames = Object.keys(metrics);
  const maxEvents = 16;
  const maxDuration = (kind) =>
    kind === 'cook'
      ? 40
      : kind === 'dishes'
        ? 30
        : kind === 'wash'
          ? 5
          : kind === 'asleep'
            ? 720
            : kind === 'heat' || kind === 'stress' || kind === 'wind'
              ? 480
              : kind === 'water'
                ? 240
                : 180;
  function fromPayload(payload) {
    const p = payload?.world_state?.scales?.physiology;
    const fields = {
      mass: payload?.subject?.body_mass_kg,
      height: payload?.subject?.height_cm,
      hr: p?.resting_hr_bpm,
      glucose: p?.fasting_glucose_mg_dl,
      fitness: p?.vo2max_ml_kg_min,
      flow: p?.cardiac_output_l_min,
    };
    const person = {};
    const used = [],
      excluded = [];
    for (const [key, spec] of Object.entries(profile)) {
      const ok = within(fields[key], spec);
      person[key] = ok ? fields[key] : spec.value;
      if (ok) used.push(key);
      else if (fields[key] != null) excluded.push(key);
    }
    return { person, used, excluded };
  }
  function personOf(input = {}) {
    const person = {};
    for (const [key, spec] of Object.entries(profile)) {
      const value = Object.hasOwn(input, key) ? input[key] : spec.value;
      if (!within(value, spec)) throw new RangeError(key);
      person[key] = value;
    }
    for (const [kind, spec] of Object.entries({ walkReading, cycleReading })) {
      if (input[kind] == null) continue;
      person[kind] = {};
      for (const [key, limits] of Object.entries(spec)) {
        const value = input[kind][key];
        if (!within(value, limits)) throw new RangeError(kind);
        person[kind][key] = value;
      }
    }
    for (const key of ['thermalSweat', 'walkGlucose', 'sleepPulse', 'fixedInsulinClock']) {
      if (input[key] != null && typeof input[key] !== 'boolean') throw new RangeError(key);
      if (input[key]) person[key] = true;
    }
    if (input.renal !== undefined) person.renal = kidney(input.renal);
    return person;
  }
  function makeEvent(kind, at = 0, changes = {}) {
    if (!Object.hasOwn(events, kind)) throw new RangeError('kind');
    const spec = events[kind];
    const e = { kind, at, amount: changes.amount === undefined ? spec.value : changes.amount };
    if (spec.duration) e.duration = changes.duration === undefined ? spec.duration : changes.duration;
    // Explicit intake times spread the dose evenly. Zero in the editor
    // restores the default eating pulse or a single caffeine bolus.
    if (['coffee', 'meal', 'water'].includes(kind) && changes.duration !== undefined && changes.duration !== 0) {
      if (
        !Number.isInteger(changes.duration) ||
        changes.duration < 1 ||
        changes.duration > (kind === 'water' ? maxDuration(kind) : 120)
      )
        throw new RangeError(kind === 'meal' ? 'eating' : kind === 'water' ? 'waterTime' : 'sip');
      e.duration = changes.duration;
    }
    if (kind === 'void' && changes.duration !== undefined) throw new RangeError('duration');
    if (kind === 'walk' || kind === 'run') e.grade = changes.grade === undefined ? 0 : changes.grade;
    else if (changes.grade !== undefined) throw new RangeError('grade');
    if (kind === 'stairs') {
      e.rise = changes.rise === undefined ? stairRise.value : changes.rise;
      e.direction = changes.direction === undefined ? 'up' : changes.direction;
      stairsCost(e, profile.mass.value);
    } else {
      if (changes.rise !== undefined) throw new RangeError('rise');
      if (changes.direction !== undefined) throw new RangeError('direction');
    }
    for (const key of Object.keys(climate)) {
      if (changes[key] === undefined) continue;
      if (kind !== 'heat' || !within(changes[key], climate[key])) throw new RangeError(key);
      e[key] = changes[key];
    }
    // Minutes awake after the last recorded night, before clock zero.
    if (changes.awake !== undefined) {
      if (kind !== 'sleep' || !Number.isInteger(changes.awake) || changes.awake < 0 || changes.awake >= 1440)
        throw new RangeError('wakeTime');
      if (changes.awake) e.awake = changes.awake;
    }
    if (changes.earlier !== undefined) {
      if (
        kind !== 'sleep' ||
        !Array.isArray(changes.earlier) ||
        changes.earlier.length < 1 ||
        changes.earlier.length >= maxNights
      )
        throw new RangeError('sleepLog');
      // Materialize even sparse arrays so missing nights can't be skipped.
      e.earlier = [...changes.earlier];
      if (!e.earlier.every((h) => within(h, events.sleep))) throw new RangeError('sleepLog');
    }
    if (changes.levelCost !== undefined) {
      if (kind !== 'walk' || typeof changes.levelCost !== 'boolean' || (changes.levelCost && e.grade))
        throw new RangeError('levelCost');
      if (changes.levelCost) e.levelCost = true;
    }
    if (changes.rpm !== undefined) {
      if (kind !== 'ergometer' || !within(changes.rpm, rpm)) throw new RangeError('rpm');
      e.rpm = changes.rpm;
    }
    if (changes.drinkRate !== undefined) {
      if (
        kind !== 'meal' ||
        !within(changes.drinkRate, drinkRate) ||
        changes.duration === 0 ||
        (changes.gi !== undefined && changes.gi !== 1) ||
        Object.keys(composition).some((k) => changes[k] !== undefined)
      )
        throw new RangeError('drink');
      e.drinkRate = changes.drinkRate;
      e.duration ??= 5;
    }
    if (kind === 'meal') e.gi = changes.gi === undefined ? (e.drinkRate ? 1 : 0.65) : changes.gi;
    for (const key of Object.keys(composition)) {
      if (changes[key] === undefined) continue;
      if (kind !== 'meal') throw new RangeError('composition');
      e[key] = changes[key];
    }
    if (changes.items !== undefined) {
      if (kind !== 'meal' || !studio.Foods) throw new RangeError('food');
      e.items = studio.Foods.check(e, changes.items);
    }
    if (changes.offer !== undefined) e.offer = checkedOffer(e, changes.offer);
    return e;
  }
  // Store the consumed quantity in the usual fields. Retain the original
  // serving only as a numeric denominator for exact replay (and its checked
  // recipe). Never solve from a rounded re-entry of the partial quantities.
  const doseFields = ['amount', ...Object.keys(composition)];
  const servingFields = ['duration', ...doseFields, 'items'];
  function offered(e) {
    if (!e.offer) return e;
    const { kind, at, gi, drinkRate } = e;
    return { kind, at, ...e.offer, ...(gi === undefined ? {} : { gi }), ...(drinkRate ? { drinkRate } : {}) };
  }
  function serve(event, minutes) {
    const source = offered(event);
    if (
      !['meal', 'coffee', 'water'].includes(event.kind) ||
      !event.duration ||
      !Number.isInteger(minutes) ||
      minutes <= 0 ||
      minutes >= event.duration
    )
      throw new RangeError('portion');
    const fraction = minutes / source.duration;
    const offer = { duration: source.duration };
    const part = { ...source, duration: minutes, offer };
    for (const key of doseFields) {
      if (source[key] === undefined) continue;
      offer[key] = source[key];
      part[key] = fraction * source[key];
    }
    if (source.items) {
      offer.items = source.items.map(({ id, grams }) => ({ id, grams }));
      // A food sheet rounds nutrients to 0.1 g. Only relink a smaller
      // recipe if it reproduces the exact same delivery rate in every field.
      const items = source.items.map(({ id, grams }) => ({ id, grams: grams * fraction }));
      delete part.items;
      try {
        part.items = studio.Foods.check(part, items);
      } catch (error) {
        if (!['recipe', 'foodUnit'].includes(error.message)) throw error;
      }
    }
    return part;
  }
  function checkedOffer(e, offer) {
    if (
      !['meal', 'coffee', 'water'].includes(e.kind) ||
      !offer ||
      typeof offer !== 'object' ||
      Array.isArray(offer) ||
      !Object.hasOwn(offer, 'amount') ||
      !Object.hasOwn(offer, 'duration') ||
      Object.keys(offer).some((key) => !servingFields.includes(key))
    )
      throw new RangeError('portion');
    // The source portion must be valid on its own, including the recipe,
    // minimum supported amount, ingredient constraints and declared length.
    const [source] = check([{ kind: e.kind, at: 0, gi: e.gi, drinkRate: e.drinkRate, ...offer }]);
    const expected = serve(source, e.duration);
    if (
      doseFields.some((key) => expected[key] !== e[key]) ||
      JSON.stringify(expected.items) !== JSON.stringify(e.items)
    )
      throw new RangeError('portion');
    return expected.offer;
  }
  function check(eventsIn) {
    if (!Array.isArray(eventsIn) || eventsIn.length > maxEvents) throw new RangeError('count');
    const out = [];
    for (const raw of eventsIn) {
      const e = makeEvent(raw?.kind, raw?.at, raw);
      const { kind, at, duration, amount } = e;
      const spec = events[kind];
      if (!within(amount, spec) && !e.offer) throw new RangeError(kind);
      if ('grade' in e && !within(e.grade, grade)) throw new RangeError('grade');
      if (kind === 'walk' && e.amount < 2 && e.grade > 0) throw new RangeError('slowGrade');
      if (kind === 'meal' && !(Number.isFinite(e.gi) && e.gi >= 0.35 && e.gi <= 1)) throw new RangeError('gi');
      if (kind === 'meal') {
        for (const [key, limits] of Object.entries(composition)) {
          if (key in e && !within(e[key], limits)) throw new RangeError('composition');
        }
        if (e.fiber >= amount) throw new RangeError('fiber');
        if ((e.sugars ?? 0) + (e.fiber ?? 0) > amount + 1e-9) throw new RangeError('sugars');
      }
      if (spec.duration && !(Number.isInteger(duration) && duration >= 1 && duration <= maxDuration(kind)))
        throw new RangeError('duration');
      if (!Number.isInteger(at) || at < 0 || at + (duration || 1) > 1440) throw new RangeError('time');
      // Prior-night history and the room environment can coexist with
      // sleep. Eating, drinking, working, voiding and exercise need wake.
      if (
        out.some((other) => {
          if (kind !== 'asleep' && other.kind !== 'asleep') return false;
          const task = kind === 'asleep' ? other : e;
          if (['heat', 'wind', 'sleep'].includes(task.kind)) return false;
          return other.at < at + (duration || 1) && at < other.at + (other.duration || 1);
        })
      )
        throw new RangeError('sleepOverlap');
      if (kind === 'void' && out.some((other) => other.kind === 'void' && other.at === at))
        throw new RangeError('overlap');
      if (kind === 'sleep' && (at !== 0 || out.some((other) => other.kind === 'sleep')))
        throw new RangeError('sleepCount');
      if (
        duration &&
        out.some(
          (other) =>
            (other.kind === kind || (spec.exercise && events[other.kind].exercise)) &&
            other.at < at + duration &&
            other.at + other.duration > at,
        )
      )
        throw new RangeError('overlap');
      out.push(e);
    }
    return out;
  }
  function span(...lists) {
    const horizon = Math.max(
      0,
      ...lists.flat().map((e) => e.at + Math.max((e.duration || 0) + 180, e.kind === 'coffee' ? 720 : 0)),
    );
    return clip(Math.ceil(horizon / 60) * 60, 360, 1440);
  }

  // Bateman oral absorption in biology/pkpd.py, caffeine, reference clearance.
  function caffeine(minutes, mg, kg, halfLife = 5, ka = 2.2, duration = 0, served = duration) {
    if (minutes <= 0) return 0;
    const h = minutes / 60,
      ke = Math.LN2 / halfLife;
    const factor = (((0.99 * mg) / (0.65 * kg)) * ka) / (ka - ke);
    if (!duration) return factor * (Math.exp(-ke * h) - Math.exp(-ka * h));
    // Analytic average of the bolus response over a constant drinking
    // rate. Never include sips that have not happened yet. The denominator
    // is the scheduled duration even during an unfinished drink.
    const span = duration / 60,
      window = Math.min(h, served / 60),
      lo = h - window;
    const integral = (k) => (Math.exp(-k * lo) * -Math.expm1(-k * window)) / k;
    return (factor * (integral(ke) - integral(ka))) / span;
  }

  // CADENCE-Adults, hand-tallied steps and late-bout indirect calorimetry.
  // Fitted once on ages 21-40 and level treadmill bouts only (WALKING.md).
  // v is km/h. No prediction for running, an incline or stationary rest.
  function levelWalk(v, height) {
    if (!Number.isFinite(v) || v < 1.6 || v > 6.5 || !within(height, profile.height))
      throw new RangeError('levelWalk');
    const x = Math.log(v / 4);
    return {
      cadence: Math.exp(4.658634257 + 0.435702258 * x - 0.06027313 * x * x - 0.600792786 * Math.log(height / 170)),
      oxygen: 8.057678718 + 0.089422669 * v * v + 0.035996247 * v * v * v,
    };
  }

  // Fukuchi, Fukuchi & Duarte, 10.6084/m9.figshare.4543435.v5 (CC BY 4.0).
  // Linear group fits to 81 level runs. The optional wind term uses a
  // different experiment. Speeds outside the data keep the boundary pose
  // and timing, while metabolic work still uses the requested speed.
  function levelRun(speed, wind = 0) {
    if (!within(speed, events.run)) throw new RangeError('levelRun');
    const source = clip(speed, 9, 16.2);
    const offset = source / 3.6 - 3.5;
    const change = windEffect('run', speed, wind);
    return {
      source,
      limited: source !== speed,
      cadence: 172.074328503 + 10.888115935 * offset + 120 * change.stride,
      duty: 0.358318776 - 0.032076956 * offset + change.duty,
    };
  }

  // Infer whole minutes in still air. The clock, including subsequent
  // changes in wind, determines the count. A goal is not an observation.
  function stepMinutes(kind, steps, speed, height) {
    if (!['walk', 'run'].includes(kind) || !Number.isInteger(steps) || steps < 1) throw new RangeError('stepGoal');
    const timing = kind === 'run' ? levelRun(speed) : levelWalk(speed, height);
    const minutes = Math.round(steps / timing.cadence);
    if (!minutes || minutes > maxDuration(kind)) throw new RangeError('stepGoal');
    return minutes;
  }
  function walkMinutes(steps, speed, height) {
    return stepMinutes('walk', steps, speed, height);
  }
  // Fitted changes per (m/s)^2 for air approaching from [front, back].
  // Luciano et al. (2026), 10.6084/m9.figshare.30627491.v2, CC BY 4.0.
  // Locked fit in tools/evidence/wind_fit.json. External measurements do
  // not enter the coefficients. No belt speed is added to an imposed flow.
  const windFit = {
    run: {
      cost: [0.004843476496, -0.012211197168],
      drag: [0.003405231408, -0.003665611258],
      duty: [0.000070767238, -0.00007299912],
      stride: [0.000329917481, -0.000186367634],
    },
    walk: {
      cost: [0.004967564028, -0.00971950078],
      drag: [0.003960368837, -0.003824186456],
      duty: [0.000055965148, 0.000006244503],
      stride: [-0.000033011311, 0.000192260334],
    },
  };
  function windEffect(kind, speed, u) {
    if (!Object.hasOwn(windFit, kind) || !within(speed, events[kind]) || !within(u, events.wind))
      throw new RangeError('wind');
    const v = speed / 3.6;
    const change = (key) => (u === 0 ? 0 : windFit[kind][key][u > 0 ? 0 : 1] * u * u);
    const cost = change('cost');
    const drag = change('drag');
    return {
      cost,
      drag, // J/kg/m, signed N/kg
      oxygen: (cost * v * 60) / 20.5, // mL/kg/min
      work: drag * v, // external W/kg, negative for a following wind
      stride: change('stride'),
      duty: change('duty'), // Hz and fraction
      atFitSpeed: Math.abs(v - (kind === 'walk' ? 1.5 : 4)) < 1e-9,
    };
  }
  function windAt(run, minute) {
    if (!Number.isInteger(minute) || minute < 0 || minute > run.n) throw new RangeError('time');
    const active = (e) => e.at <= minute && minute < e.at + e.duration;
    const field = run.events.find((e) => e.kind === 'wind' && active(e));
    if (!field) return null;
    const u = field.amount;
    const bout = run.events.find((e) => Object.hasOwn(windFit, e.kind) && active(e));
    const effect = bout ? windEffect(bout.kind, bout.amount, u) : null;
    const air = clip(Math.abs(u), climate.air.min, climate.air.max);
    return {
      u,
      air,
      limited: air !== Math.abs(u),
      gait: bout?.kind ?? null,
      speed: bout?.amount ?? null,
      grade: bout?.grade ?? 0,
      effect,
    };
  }

  // Split only the internal workload at wind boundaries. Keep the user's
  // action intact in the schedule. No future exposure changes an earlier
  // target, an elapsed time, a step count or an unfinished meal.
  function flowStages(list) {
    const periods = list.filter((e) => e.kind === 'wind' && e.amount !== 0);
    const movements = list.filter((e) => events[e.kind].exercise);
    if (!periods.length) return movements;
    const cuts = periods.flatMap((e) => [e.at, e.at + e.duration]);
    return movements.flatMap((e) => {
      if (!Object.hasOwn(windFit, e.kind)) return [e];
      const end = e.at + e.duration;
      const stops = [e.at, ...new Set(cuts.filter((t) => t > e.at && t < end)), end].sort((a, b) => a - b);
      return stops.slice(1).map((to, i) => {
        const at = stops[i];
        const field = periods.find((p) => p.at <= at && at < p.at + p.duration);
        const stage = { ...e, at, duration: to - at };
        if (field) {
          stage.wind = field.amount;
          stage.aero = windEffect(e.kind, e.amount, field.amount);
        }
        return stage;
      });
    });
  }
  function exerciseDemand(e, person) {
    const base =
      e.levelCost && e.kind === 'walk' && !e.grade
        ? levelWalk(e.amount, person.height).oxygen
        : demand(e, person.mass);
    return base + (e.aero?.oxygen ?? 0);
  }

  // MEAL_STAIRS_PLAN.md. Forward travel plus a direction-specific
  // vertical cost. For a return trip the rates are time averages, not
  // simulated landings or a prediction of actual route completion.
  function stairsCost({ amount, direction = 'up', rise = stairRise.value }, mass) {
    if (!within(amount, events.stairs) || !Number.isInteger(amount)) throw new RangeError('stairs');
    if (!Number.isInteger(rise) || !within(rise, stairRise)) throw new RangeError('rise');
    if (!stairDirections.includes(direction)) throw new RangeError('direction');
    if (!within(mass, profile.mass)) throw new RangeError('mass');
    const depth = { 97: 315, 120: 305, 146: 295, 162: 285 }[rise] ?? 300;
    const up = direction === 'up' ? 1 : direction === 'down' ? 0 : 0.5;
    const down = 1 - up;
    const vertical = amount * (rise / 1000);
    const oxygen = 3.5 + amount * (0.1 * (depth / 1000) + 1.8 * (rise / 1000) * (up + 0.33 * down));
    return {
      depth,
      oxygen,
      ascent: vertical * up,
      descent: vertical * down,
      work: (mass * 9.81 * vertical * (up - down)) / 60,
    };
  }

  // ACSM metabolic equations. The grade supplied by the UI is in percent.
  // The vertical component uses the ratio of rise to horizontal distance.
  function demand({ kind, amount, grade = 0, rpm: cadence, rise, direction }, mass) {
    if (kind === 'stairs') return stairsCost({ amount, rise, direction }, mass).oxygen;
    // Formenti et al. 2015, equations 1 (ACSM) and 4 (MWPR).
    // Power in W, body mass in kg and crank cadence in revolutions/min.
    if (kind === 'ergometer') {
      if (!within(mass, profile.mass)) throw new RangeError('mass');
      if (cadence !== undefined && !within(cadence, rpm)) throw new RangeError('rpm');
      const pedaling = cadence === undefined ? 3.5 : 0.0000076 * cadence ** 3;
      return 3.5 + (10.8 * amount) / mass + pedaling;
    }
    const speed = (amount * 1000) / 60;
    if (kind === 'walk') return 3.5 + (0.1 + (1.8 * grade) / 100) * speed;
    if (kind === 'run') return 3.5 + (0.2 + (0.9 * grade) / 100) * speed;
    if (events[kind]?.unit === 'MET') return 3.5 * amount;
    if (kind === 'cycle') {
      const anchors = [
        [8, 3.5],
        [15, 4],
        [18, 6.8],
        [21, 8],
        [24, 10],
        [28, 12],
        [32, 15.8],
        [38, 16.8],
      ];
      for (let i = 1; i < anchors.length; i++) {
        const [v, met] = anchors[i],
          [v0, m0] = anchors[i - 1];
        if (amount <= v) return 3.5 * (m0 + ((met - m0) * (amount - v0)) / (v - v0));
      }
    }
    return 3.5;
  }

  // The carbohydrate entry includes any declared fibre. An optional,
  // bounded delay changes timing, never adds protein/fat mass to glucose.
  // This is an empirical modifier, not measured gastric retention.
  function mealKinetics({ amount, protein = 0, fat = 0, fiber = 0 }) {
    const factor = 1 + Math.min(2, (9 * fat + 4 * protein) / 600 + fiber / 12);
    return { available: amount - fiber, factor };
  }

  // Paced mixed meals share the memory of ingredients already delivered.
  // Use the exact response to a constant input at both RK4 half steps.
  // 0.01/min is the existing grind rate, not a fitted retention estimate.
  // Untimed default pulses and explicitly liquid solutions stay separate.
  const grindRate = 0.01;
  function mealDelay(meals, n) {
    const factor = new Float64Array(2 * n + 1).fill(1);
    const rates = new Float64Array(n);
    for (const e of meals) {
      if (e.kind !== 'meal' || e.drinkRate || !e.duration) continue;
      const { fat = 0, protein = 0, fiber = 0, duration } = e.offer || e;
      const u = (9 * (fat / duration) + 4 * (protein / duration)) / 600 + fiber / duration / 12;
      for (let t = e.at; t < Math.min(n, e.at + e.duration); t++) rates[t] += u;
    }
    const weight = (dt) => -Math.expm1(-grindRate * dt) / grindRate;
    const half = weight(0.5),
      whole = weight(1);
    let carried = 0;
    for (let t = 0; t < n; t++) {
      const change = rates[t] - grindRate * carried;
      factor[2 * t + 1] = 1 + Math.min(2, carried + half * change);
      carried += whole * change;
      factor[2 * t + 2] = 1 + Math.min(2, carried);
    }
    return factor;
  }

  // In the scenario model this fraction of intestinal uptake reaches the
  // modelled glucose pool. The rest is unassigned, not a liver observation.
  const systemicFraction = 0.8,
    uptakeRate = 0.06,
    spacePerKg = 1.88;
  // A step in the intestinal coefficient changes the right derivative at
  // its boundary. RK4 uses the coefficient of the *interval*, including
  // its rightmost stage. A probe must never change an earlier increment.
  const uptakeAt = (t, change) => {
    if (change?.intestinal != null) return change.intestinal;
    return change && t >= change.at ? uptakeRate * change.factor : uptakeRate;
  };
  // The shared glucose solver uses state [G, X, I, (solid, liquid, gut)*].
  // In reference mode the combined tract, Gaussian feed and time-dependent GI
  // reproduce simulation/physiology_ode.py. For interactive scenarios each meal
  // has its own tract, with a causal, mass-normalised eating pulse.
  const pulse = Array.from({ length: 46 }, (_, t) => Math.exp(-0.5 * ((t + 0.5 - 8) / 6) ** 2));
  const integral = pulse.reduce((a, b) => a + b);
  // Quantity entering per minute at the left edge of interval t. Solid
  // meals have a smooth default feed, water and coffee a single bolus.
  function intakeRate(e, t, amount) {
    const source = e.offer || e;
    const length = amount === undefined ? source.duration : e.duration;
    amount ??= source.amount;
    const age = t - e.at;
    if (age < 0) return 0;
    if (e.duration) return age < e.duration ? amount / length : 0;
    if (e.kind !== 'meal') return age === 0 ? amount : 0;
    return age < pulse.length ? (amount * pulse[age]) / integral : 0;
  }
  // Only the time-of-day modifier of insulin-mediated action is switched.
  // A constant gain leaves insulin release and all other clocks running.
  function insulinGain(person, minute) {
    return person.fixedInsulinClock ? 1 : 1 + 0.22 * Math.cos((2 * Math.PI * (minute - 570)) / 1440);
  }
  function glucoseTrace(
    person,
    meals,
    n,
    start,
    load,
    reactivity,
    sensitivity = 1,
    absorption = 1,
    reference = false,
    walkTarget = null,
    compartments = null,
    audit = null,
    renal = null,
    mixedEmptying = 1,
    delay = reference ? null : mealDelay(meals, n),
    change = null,
    record = null,
  ) {
    const drinks = meals.flatMap((e, i) => (e.drinkRate ? [{ j: 4 + i * 3, limit: 250 * e.drinkRate }] : []));
    if (reference && drinks.length) throw new RangeError('drink');
    const mixtures = reference ? null : meals.map((e) => mealKinetics(e.offer || e));
    const y = new Float64Array(3 + 3 * (reference ? 1 : meals.length));
    const blank = () => new Float64Array(y.length);
    const a = blank(),
      b = blank(),
      c = blank(),
      d = blank(),
      tmp = blank();
    const glucose = new Float64Array(n + 1),
      insulin = new Float64Array(n + 1),
      gut = new Float64Array(n + 1);
    const basal = person.glucose,
      vg = spacePerKg * person.mass;
    const coupled = !reference && !!person.renal;
    const handling = coupled ? person.renal : renal ? kidney() : null;
    const rate = handling ? handling.filtration / 100 : 0;
    const resting = coupled ? rate * escape(basal, handling) : 0;
    y[0] = basal;
    y[2] = 6.5;
    let interval = 0,
      stage = 0;
    function rhs(t, s, delta, weight) {
      let flux = 0;
      const kAbs = reference ? 0.048 : uptakeAt(interval, change);
      // All explicitly liquid loads enter the fast pool. Their unconstrained
      // 0.078/min outflows compete for one normalized delivery capacity.
      // Identical drinks split across adjacent intervals keep the same cap.
      const liquidK = change?.gastric ?? 0.06 * (0.7 + 0.6) * absorption;
      let demand = 0;
      for (const { j, limit } of drinks) demand += (liquidK * s[j]) / limit;
      const drinkK = liquidK / Math.max(1, demand);
      for (let j = 3; j < s.length; j += 3) {
        let feed = 0,
          factor = 1,
          gi;
        if (reference) {
          let weighted = 0;
          for (const e of meals) {
            const dt = t - e.at;
            if (dt < -25 || dt > 45) continue;
            const rate = (e.amount * 1000 * Math.exp(-0.5 * ((dt - 8) / 6) ** 2)) / (6 * Math.sqrt(2 * Math.PI));
            feed += rate;
            weighted += rate * e.gi;
          }
          gi = feed > 1e-6 ? weighted / feed : 0.65;
        } else {
          const idx = (j - 3) / 3,
            e = meals[idx],
            age = interval - e.at;
          if (age < 0) {
            delta[j] = delta[j + 1] = delta[j + 2] = 0;
            continue;
          }
          const mix = mixtures[idx];
          factor = e.duration ? delay[2 * t] : mix.factor;
          feed = e.duration
            ? age < e.duration
              ? (mix.available * 1000) / (e.offer || e).duration
              : 0
            : intakeRate(e, interval, mix.available * 1000);
          gi = e.gi;
        }
        // Two paths for mixed meals. A rapid share enters the liquid pool
        // immediately. Both routes conserve the available carbohydrate mass.
        const liquid = !reference && !!meals[(j - 3) / 3].drinkRate;
        const rapid = reference ? 0 : liquid ? 1 : (0.2 * gi) / 0.65;
        const grind = (reference ? 0.055 : grindRate) * s[j],
          delivery = liquid
            ? drinkK
            : (reference ? 0.036 : 0.06 / factor) * (0.7 + 0.6 * gi) * absorption * mixedEmptying,
          empty = delivery * s[j + 1],
          uptake = kAbs * s[j + 2];
        if (record && j === record.j) record.step(rapid, grindRate, delivery, kAbs);
        delta[j] = (1 - rapid) * feed - grind;
        delta[j + 1] = rapid * feed + grind - empty;
        delta[j + 2] = empty - uptake;
        flux += uptake;
      }
      const g = s[0],
        x = s[1],
        i = s[2];
      const circ = insulinGain(person, start + t);
      // Buffer the exercise sink below fasting in scenario mode. The source
      // model does not implement a glucagon axis during prolonged fasting.
      const buffer = reference ? 1 : clip((g - basal + 12) / 22, 0, 1);
      const guard = reference ? 0 : 0.055 * positive(basal - g - 4);
      const stress = reference ? 0 : reactivity[interval];
      // Empirical feedback in the mixed-meal approximation. Taper excess
      // insulin-mediated disposal as plasma glucose approaches baseline.
      const feedback = reference ? 1 : 1.5 * clip((g - basal) / 25, 0, 1);
      const baseline = -(reference ? 0.018 : 0.03) * (g - basal),
        mediated = feedback * x * circ,
        exercise = 0.018 * load[interval] * buffer,
        appearance = ((reference ? 0.9 : systemicFraction) * flux) / vg,
        // The fasting loss is already balanced in the basal state. Use
        // exactly one renal sink in the circulating glucose equation.
        excreted = handling ? rate * escape(g, handling) : 0,
        excess = coupled ? (excreted - resting) / vg : 0.0011 * positive(g - 180);
      delta[0] = baseline - (mediated + exercise) * g + appearance - excess + (guard + stress);
      // Optional exploratory walking response. Only the excess over the
      // existing exercise term is eligible. Taper to zero near fasting.
      let walking = 0;
      if (walkTarget && walkTarget[interval] > 0) {
        const already = exercise * g;
        walking = clip((g - basal) / 4, 0, 1) * positive(walkTarget[interval] - already);
        delta[0] -= walking;
      }
      delta[1] = -0.025 * x + 0.025 * 0.00058 * sensitivity * positive(i - 6.5);
      const release = 0.14 * positive(g - basal + (reference ? 4 : 0)),
        decay = 0.12 * (i - 6.5);
      delta[2] = release - decay;
      // Evaluate signed changes at the very same four RK stages as G and I.
      // Index m ends the interval (m-1,m]. No differentiation of rounded
      // endpoints, and no attribution to an organ-specific tracer flux.
      if (renal) {
        const w = weight / 6;
        if (renal.glucoseStages) renal.glucoseStages[stage++] = g;
        renal.filtered[interval + 1] += w * g * rate;
        renal.excreted[interval + 1] += w * excreted;
      }
      if (audit) {
        const m = interval + 1,
          w = weight / 6;
        audit.appearance[m] += w * appearance;
        audit.baseline[m] += w * baseline;
        audit.insulinAction[m] -= w * mediated * g;
        audit.exercise[m] -= w * exercise * g;
        audit.walking[m] -= w * walking;
        audit.excess[m] -= w * excess;
        audit.buffer[m] += w * guard;
        audit.stress[m] += w * stress;
        audit.release[m] += w * release;
        audit.decay[m] -= w * decay;
      }
    }
    function step(slope, factor) {
      for (let j = 0; j < y.length; j++) tmp[j] = y[j] + factor * slope[j];
    }
    for (let t = 0; t <= n; t++) {
      glucose[t] = y[0];
      insulin[t] = y[2];
      for (let j = 3; j < y.length; j++) gut[t] += y[j] / 1000;
      if (compartments) {
        for (let i = 0; i < compartments.length; i++) {
          const j = 3 + 3 * i,
            row = compartments[i],
            meal = meals[i];
          row.solid[t] = y[j] / 1000;
          row.liquid[t] = y[j + 1] / 1000;
          row.stomach[t] = row.solid[t] + row.liquid[t];
          row.intestine[t] = y[j + 2] / 1000;
          const age = t - meal.at;
          const fraction =
            age <= 0
              ? 0
              : meal.duration
                ? Math.min(meal.duration, age) / (meal.offer || meal).duration
                : age >= pulse.length
                  ? 1
                  : pulse.slice(0, age).reduce((a, b) => a + b, 0) / integral;
          row.consumed[t] = mixtures[i].available * fraction;
          row.absorbed[t] = positive(row.consumed[t] - row.stomach[t] - row.intestine[t]);
        }
      }
      if (t === n) break;
      interval = t;
      rhs(t, y, a, 1);
      step(a, 0.5);
      rhs(t + 0.5, tmp, b, 2);
      step(b, 0.5);
      rhs(t + 0.5, tmp, c, 2);
      step(c, 1);
      rhs(t + 1, tmp, d, 1);
      for (let j = 0; j < y.length; j++) y[j] += (a[j] + 2 * b[j] + 2 * c[j] + d[j]) / 6;
    }
    return { glucose, insulin, gut };
  }

  // A sensitivity analysis fitted on the Bellini group contrasts. This is
  // an empirical disappearance term, not measured oxidation. Net oxygen
  // demand × 5 kcal/L / 4 kcal/g gives an energy-equivalent ceiling in
  // mg/kg/min. Use at most 45% of it and cap demand at the study range.
  // Conversion to concentration uses the same 1.88 dL/kg as glucoseTrace.
  function walkGlucoseTarget(net, minutes) {
    if (minutes <= 0) return 0;
    const ramp = -Math.expm1(-minutes / 2) * Math.exp(-positive(minutes - 15) / 5);
    return 0.45 * clip(net, 0, 9.6) * (1.25 / 1.88) * ramp;
  }

  function muscleLoad(t, bouts) {
    let total = 0;
    for (const e of bouts) {
      const elapsed = t - e.at,
        after = elapsed - e.duration;
      if (elapsed >= 0 && after <= 120)
        total = Math.max(total, e.intensity * (after <= 0 ? 1 : 0.35 * Math.exp(-after / 45)));
    }
    return total;
  }
  // Treadmill component only, fitted to NHANES 1999–2002. Input is
  // seated systolic pressure. Workload uses the prescribed walking grade,
  // without a fitness or HR measurement from the test being scored.
  // The slower falling time constant is from active walking recovery.
  function walkingPressure(rest, list, n, cost = 1) {
    if (!within(rest, { min: 90, max: 155 })) throw new RangeError('sbp');
    if (!Number.isInteger(n) || n < 1 || n > 1440) throw new RangeError('time');
    if (!(Number.isFinite(cost) && cost > 0)) throw new RangeError('cost');
    return pressureTrace(rest, check(list), n, cost);
  }
  function pressureTrace(rest, list, n, cost) {
    const pressure = new Float64Array(n + 1);
    const drive = new Float64Array(n);
    for (const e of flowStages(list)) {
      if (e.kind !== 'walk') continue;
      if (e.at + e.duration > n) throw new RangeError('time');
      const net = clip(((demand(e) + (e.aero?.oxygen ?? 0)) / 3.5 - 1) * cost, 0, 10.24);
      const target = 5.25 + 7.75 * net - 0.12 * (rest - 115);
      drive.fill(target, e.at, e.at + e.duration);
    }
    pressure[0] = rest;
    for (let t = 0; t < n; t++) {
      const target = rest + drive[t];
      pressure[t + 1] = approach(pressure[t], target, pressure[t] <= target ? 1.25 : 3.5);
    }
    return pressure;
  }

  // Exploratory, same-test update. Never apply an adjustment to the warm-up
  // that supplied it, to other exercise types, or to a later day's baseline.
  function afterWarmup(predicted, measured) {
    if (!Number.isFinite(measured) || !Number.isFinite(predicted[2]) || predicted.length < 9)
      throw new RangeError('warmup');
    const correction = 0.4 * clip(measured - predicted[2], -30, 30);
    return [5, 8].map((minute) => predicted[minute] + correction);
  }

  // Read the same solver states on demand without allocating per-meal
  // histories on every perturbation. Tract equations have no feedback from
  // glucose, insulin, profile, clock or exercise. All masses in grams.
  function digestion(list, n = span(list)) {
    if (!Number.isInteger(n) || n < 1 || n > 1440) throw new RangeError('time');
    const meals = check(list).filter((e) => e.kind === 'meal');
    const rows = tractRows(meals, n);
    const blank = () => new Float64Array(n + 1);
    if (rows.length) glucoseTrace(personOf(), meals, n, 480, blank(), blank(), 1, 1, false, null, rows);
    return rows;
  }

  // A passive label on a fractional interval of one paced intake. For
  // ordinary food, the solid -> liquid -> intestinal equations are linear
  // conditional on the original mixed-meal delay. Retain that delay at all
  // four RK4 stages. No feedback from glucose/insulin to these pools.
  // Explicit drink loads share a capacity and cannot be isolated this way.
  function pacedPortion(list, n, index, from = 0, to = 1) {
    if (!Number.isInteger(n) || n < 1 || n > 1440) throw new RangeError('time');
    if (
      !Number.isInteger(index) ||
      !(Number.isFinite(from) && Number.isFinite(to) && 0 <= from && from < to && to <= 1)
    )
      throw new RangeError('portion');
    const meals = check(list).filter((e) => e.kind === 'meal');
    const meal = meals[index];
    if (!meal?.duration || meal.drinkRate) throw new RangeError('portion');
    const source = meal.offer || meal;
    const lo = from * meal.duration,
      hi = to * meal.duration;
    const dose = mealKinetics(source).available / source.duration;
    // At most three private inputs: first and last fractional minutes
    // and any intervening whole minutes. These are integrator inputs
    // only. Never insert them into the event list or the household log.
    const pieces = [];
    for (let m = Math.floor(lo); m < Math.ceil(hi); ) {
      const end = m < lo || m + 1 > hi ? m + 1 : Math.floor(hi);
      const duration = end - m;
      pieces.push({
        kind: 'meal',
        at: meal.at + m,
        gi: meal.gi,
        duration,
        amount: dose * (Math.min(end, hi) - Math.max(m, lo)),
      });
      m = end;
    }
    const rows = tractRows(pieces, n);
    const zero = () => new Float64Array(n + 1);
    glucoseTrace(
      personOf(),
      pieces,
      n,
      480,
      zero(),
      zero(),
      1,
      1,
      false,
      null,
      rows,
      null,
      null,
      1,
      mealDelay(meals, n),
    );
    const tag = tractRows([meal], n)[0];
    tag.available = (hi - lo) * dose;
    tag.systemic = zero();
    tag.systemicRate = zero();
    for (const field of ['consumed', 'solid', 'liquid', 'stomach', 'intestine', 'absorbed'])
      for (const row of rows) for (let m = 0; m <= n; m++) tag[field][m] += row[field][m];
    for (let m = 0; m <= n; m++) {
      tag.systemic[m] = systemicFraction * tag.absorbed[m];
      tag.systemicRate[m] = systemicFraction * uptakeAt(m) * tag.intestine[m];
    }
    return tag;
  }
  // Replay the original mixture, observing all four RK evaluations on a
  // single tract. In particular the liquid delivery rate is the rate under
  // shared demand, never the faster rate of an isolated tagged drink.
  function recordTract(run, index, step) {
    const { n, events, person, start } = run;
    const meals = events.filter((e) => e.kind === 'meal');
    if (!Number.isInteger(index) || !meals[index] || typeof step !== 'function')
      throw RangeError('Tracked meal');
    const zero = new Float64Array(n + 1);
    glucoseTrace(
      person, meals, n, start, zero, zero, 1, 1, false, null, null, null, null, 1,
      mealDelay(meals, n), null, { j: 3 + index * 3, step },
    );
  }

  function tractRows(meals, n) {
    const blank = () => new Float64Array(n + 1);
    return meals.map((e) => ({
      event: e,
      available: mealKinetics(e).available,
      consumed: blank(),
      solid: blank(),
      liquid: blank(),
      stomach: blank(),
      intestine: blank(),
      absorbed: blank(),
    }));
  }

  // Explicit reference pathway for numerical cross-checks only.
  function referenceTrace(person, meals, bouts, n) {
    const load = Float64Array.from({ length: n }, (_, t) => muscleLoad(t + 0.5, bouts));
    return glucoseTrace(personOf(person), check(meals), n, 0, load, null, 1, 1, true);
  }

  // The public treadmill cohort used a predicted fitness value to assign
  // workloads. Attenuate the dependence of *walking pulse* on that proxy.
  // This is an empirical correction and leaves oxygen/energy unchanged.
  function pulseTarget(person, bout, maximum, cost, adjustment) {
    const { hr, fitness } = person;
    const walk = bout.kind === 'walk';
    const fraction = walk
      ? Math.min(0.95, ((exerciseDemand(bout, person) - 3.5) * cost) / (0.6 * fitness + 0.4 * 48 - 3.5))
      : bout.reserve;
    const cycling = bout.kind === 'cycle' || bout.kind === 'ergometer';
    const posture = (walk ? 10 : cycling ? 6 : 12) * (1 - fraction);
    return Math.max(hr, hr + (maximum - hr) * fraction + posture + (walk ? adjustment : 0));
  }

  // Partitional calorimetry, Cramer & Jay (2019), doi:10.1152/japplphysiol.00191.2018,
  // eqs. 2, 6–9, 11–19 and 21. Sea level, no solar load, light athletic
  // clothing, fixed 34 °C mean skin temperature. All heat transfers in watts.
  const vapor = (T) => 0.6116441 * 10 ** ((7.5911386 * T) / (T + 240.7263));
  const respiratoryLatent = (temperature, pressure) =>
    0.00127 * (59.34 + 0.53 * temperature - 11.63 * pressure);
  const convective = (air) => (air <= 0.2 ? 3.1 : 8.3 * air ** 0.6);
  const clothingArea = 1 + 2 * 0.03;
  function evaporativeCapacity(area, surface, pressure, hc) {
    return positive((area * (vapor(surface) - pressure)) / (0.01 + 1 / (16.5 * hc * clothingArea)));
  }
  // Same vapour gradient and resistance as the body, per square metre.
  function vaporTransport(surface, { temperature, humidity, air }) {
    return evaporativeCapacity(1, surface, (vapor(temperature) * humidity) / 100, convective(air));
  }
  // Local potential on a patch of exposed skin in W/m². The whole-body
  // estimate above includes clothing area and water-vapour resistance.
  function bareVaporTransport(surface, { temperature, humidity, air }) {
    return 16.5 * convective(air) * positive(vapor(surface) - (vapor(temperature) * humidity) / 100);
  }
  function heatBalance({
    area,
    metabolic,
    work = 0,
    dragWork = 0,
    gravityWork = 0,
    temperature,
    humidity,
    air,
    seated = true,
  }) {
    if (
      ![area, metabolic, work, dragWork, gravityWork, temperature, humidity, air].every(Number.isFinite) ||
      area <= 0 ||
      work < 0 ||
      metabolic < work + dragWork + gravityWork ||
      temperature < 0 ||
      temperature > 50 ||
      !within(humidity, climate.humidity) ||
      !within(air, climate.air)
    )
      throw new RangeError('heat');
    const skin = 34,
      pressure = (vapor(temperature) * humidity) / 100;
    const hc = convective(air);
    const hr = 4 * 0.95 * 5.67e-8 * (seated ? 0.7 : 0.73) * (273.2 + (skin + temperature) / 2) ** 3;
    const dry = (area * (skin - temperature)) / (0.03 + 1 / ((hc + hr) * clothingArea));
    const respiratory =
      metabolic *
      (0.001516 * (28.56 + 0.641 * pressure - 0.885 * temperature) +
        respiratoryLatent(temperature, pressure));
    const generated = metabolic - (work + dragWork + gravityWork);
    const required = positive(generated - dry - respiratory);
    const capacity = evaporativeCapacity(area, skin, pressure, hc);
    // No positive vapour gradient or insufficient evaporative capacity:
    // never extrapolate the sweat-efficiency equation to wetter skin.
    const wetness = capacity > 0 ? required / capacity : null;
    const efficiency = required === 0 ? 1 : wetness === null || wetness > 1 ? null : 1 - wetness ** 2 / 2;
    const evaporation = (required * 3600) / 2426;
    return {
      temperature,
      humidity,
      air,
      area,
      metabolic,
      work: work + dragWork + gravityWork,
      generated,
      dry,
      respiratory,
      required,
      capacity,
      wetness,
      efficiency,
      evaporation,
      secretion: efficiency == null ? null : evaporation / efficiency,
    };
  }
  // Optional secretion response for a non-acclimated adult. Uses only
  // the wetness/efficiency and rate-limiting assumptions of predicted
  // heat strain (pythermalcomfort 4.9.1), never a core-temperature or
  // exposure-safety model. Cross-check against tools/evidence/cooling.py.
  const sweatLimit = (area) => (3600 / 2426) * (area * 400);
  function sweatTarget({ required, capacity, area }) {
    if (![required, capacity, area].every(Number.isFinite) || required < 0 || capacity < 0 || area <= 0)
      throw new RangeError('heat');
    if (!required) return 0;
    const w = capacity ? required / capacity : Infinity;
    const efficiency = w <= 1 ? 1 - (w * w) / 2 : w < 1.7 ? (2 - w) ** 2 / 2 : 0;
    return Math.min(sweatLimit(area), efficiency ? ((3600 / 2426) * required) / efficiency : Infinity);
  }
  // A steady workload at the cursor, independent of the cumulative fluid
  // trace. It never consumes a future measurement or infers core temperature.
  function thermalAt(run, minute, cost = 1) {
    if (!Number.isInteger(minute) || minute < 0 || minute > run.n) throw new RangeError('time');
    const { mass, height, fitness } = run.person;
    const matches = (e) => e.at <= minute && minute < e.at + e.duration;
    const env = run.events.find((e) => e.kind === 'heat' && matches(e));
    const bout = run.events.find((e) => events[e.kind].exercise && matches(e));
    const wind = windAt(run, minute);
    const oxygen = bout
      ? 3.5 + (exerciseDemand(bout, run.person) + (wind?.effect?.oxygen ?? 0) - 3.5) * cost
      : 3.5;
    const achieved = Math.min(oxygen, 3.5 + 0.95 * (fitness - 3.5));
    const metabolic = (achieved * mass * 20.5) / 60;
    // Reduce external work proportionally when activity demand is capped.
    const fraction = oxygen > 3.5 ? (achieved - 3.5) / (oxygen - 3.5) : 1;
    let work = 0;
    if (bout?.kind === 'ergometer') work = bout.amount * fraction;
    if (bout?.kind === 'walk' || bout?.kind === 'run')
      work = 9.81 * mass * (bout.amount / 3.6) * (bout.grade / 100) * fraction;
    if (bout?.kind === 'cycle') work = (0.2 * (achieved - 3.5) * mass * 20.5) / 60;
    return {
      ...heatBalance({
        area: 0.007184 * height ** 0.725 * mass ** 0.425,
        metabolic,
        work,
        gravityWork: bout?.kind === 'stairs' ? stairsCost(bout, mass).work * fraction : 0,
        dragWork: (wind?.effect?.work ?? 0) * mass * fraction,
        temperature: env?.amount ?? 22,
        humidity: env?.humidity ?? climate.humidity.value,
        air: wind?.air ?? env?.air ?? climate.air.value,
        seated: !bout || ['cycle', 'ergometer'].includes(bout.kind),
      }),
      capped: achieved < oxygen,
      ...(wind ? { wind } : {}),
    };
  }

  // Approximate ventilation, anchored in differences above rest. Based on
  // ratios of group means in Loe et al. (2014) T2, not a published equation.
  // Oxygen is net L/min. Volumes are L/min and mL per breath, respectively.
  function breathVolumes(restVolume, restRate, rate, oxygen, reserve, extraRate = 0) {
    if (
      ![restVolume, restRate, rate, oxygen, reserve, extraRate].every(Number.isFinite) ||
      restVolume <= 0 ||
      restRate <= 0 ||
      rate <= 0 ||
      oxygen < 0 ||
      reserve < 0 ||
      reserve > 1 ||
      extraRate < 0
    )
      throw new RangeError('breathing');
    const equivalent = 25 + 8 * clip((reserve - 0.65) / 0.35, 0, 1);
    const ventilation = (restVolume / 1000) * (restRate + extraRate) + oxygen * equivalent;
    return { ventilation, tidal: (1000 * ventilation) / rate };
  }

  // Process S on [0, 1]. Relative homeostatic drive only. Sleep stages,
  // circadian timing and EEG amplitudes are not inferred from this state.
  const sleepStart = 0.71,
    maxNights = 14;
  // Walch 2019, PhysioNet sleep-accel v1.0.0 (ODC-By 1.0).
  // Within-night mean bpm differences to observed wake. Game assumption
  // only. The five-minute pulse prediction model is deliberately separate.
  // See tools/evidence/NIGHT_PULSE.md and night_pulse_fit.json.
  const sleepOffsets = Object.freeze([-3.475235407, -2.98404081, -4.893629662, -2.765625869, -0.787704461]);
  // Half-minute interval ending at the displayed time. The night lab
  // shares the existing pulse rise and fall rates of the minute solver.
  function nightPulse(previous, rest, stage, detailed = false) {
    if (
      !Number.isInteger(stage) ||
      stage < 0 ||
      stage > 4 ||
      !Number.isFinite(rest) ||
      !Number.isFinite(previous)
    )
      throw new RangeError('nightPulse');
    const aim = rest + (stage === 0 ? 0 : sleepOffsets[detailed ? stage : 0]);
    return aim + (previous - aim) * Math.exp(-0.5 / (aim > previous ? 0.65 : 2.1));
  }
  function sleepStep(value, hours, asleep) {
    if (
      !Number.isFinite(value) ||
      value < 0 ||
      value > 1 ||
      !Number.isFinite(hours) ||
      hours < 0 ||
      typeof asleep !== 'boolean'
    )
      throw new RangeError('sleepStep');
    if (hours === 0) return value;
    return asleep ? value * Math.exp(-hours / 4.2) : 1 - (1 - value) * Math.exp(-hours / 18.2);
  }

  // Oldest night first. With fixed wake times, today's sleep length
  // determines the awake interval since yesterday's wake (24 - h).
  // No engine for accumulating multi-night cardiometabolic effects.
  function sleepSeries(nights) {
    if (!Array.isArray(nights) || !nights.length || nights.length > maxNights) throw new RangeError('sleepLog');
    let wake;
    return [...nights].map((hours, i) => {
      if (!within(hours, events.sleep)) throw new RangeError('sleepLog');
      const bed = i ? sleepStep(wake, 24 - hours, false) : sleepStart;
      wake = sleepStep(bed, hours, true);
      return { hours, bed, wake };
    });
  }

  // Process S over user-declared sleep intervals. Use the last change
  // of state as the exact exponential anchor, even when the clock wraps.
  // The value at a boundary precedes any time spent in the new state.
  function sleepCourse(output, initial, intervals) {
    const n = output.length - 1;
    let at = 0,
      anchor = initial;
    output[0] = 100 * initial;
    function fill(until, asleep) {
      const stop = Math.min(n, until);
      if (stop <= at) return;
      let current = anchor;
      for (let i = at + 1; i <= stop; i++) {
        current = sleepStep(anchor, (i - at) / 60, asleep);
        output[i] = 100 * current;
      }
      anchor = current;
      at = stop;
    }
    for (const e of intervals.sort((a, b) => a.at - b.at)) {
      fill(e.at, false);
      fill(e.at + e.duration, true);
    }
    fill(n, false);
  }

  // Plain water. Each entry is an impulse or a constant input over
  // an explicit interval. Integrate dA/dt = (I(t)-A)/18 exactly where
  // I(t) is cumulative intake. Values at minute t precede new impulses.
  function drinking(events, n, delay = mealDelay(events, n)) {
    const drinks = events.filter((e) => e.kind === 'water');
    const intake = new Float64Array(n + 1);
    const absorbed = new Float64Array(n + 1);
    const fromRate = 1 + 18 * Math.expm1(-1 / 18);
    for (let t = 0; t < n; t++) {
      let initial = intake[t],
        rate = 0;
      for (const e of drinks) {
        if (!e.duration && t === e.at) initial += e.amount;
        if (e.duration) rate += intakeRate(e, t);
      }
      intake[t + 1] = initial + rate;
      absorbed[t + 1] = approach(absorbed[t], initial, 18) + rate * fromRate;
    }
    // Include explicitly reported moisture once. This is an exploratory
    // estimate, with a slower time constant for mixed food. No conversion
    // from kcal, product identity or the total mass of a food to water.
    for (const e of events) {
      if (e.kind !== 'meal' || !e.moisture) continue;
      const source = e.offer || e;
      const factor = mealKinetics(source).factor;
      let consumed = 0,
        moved = 0;
      for (let t = e.at; t < n; t++) {
        const tau = 18 * (e.duration ? delay[2 * t + 1] : factor);
        const linear = 1 + tau * Math.expm1(-1 / tau);
        const rate = e.duration
          ? t < e.at + e.duration
            ? source.moisture / source.duration
            : 0
          : intakeRate(e, t, e.moisture);
        moved = approach(moved, consumed, tau) + rate * linear;
        consumed += rate;
        intake[t + 1] += consumed;
        absorbed[t + 1] += moved;
      }
    }
    return { intake, absorbed };
  }

  // Clearance of surplus water after additional sweat. This is a
  // hypothesis about changes above baseline, with no basal output
  // added to the participant and no feedback into pulse or breathing.
  // See tools/evidence/WATER.md for the one fitted parameter.
  const clearanceTime = 113,
    clearanceLimit = 14;
  function urineStep(start, end, previous, tau = clearanceTime) {
    const surplus = positive((start + end) * 0.5 - previous);
    return previous + Math.min(clearanceLimit, positive(end - previous), surplus * -Math.expm1(-1 / tau));
  }

  function caffeineAt(person, coffee, t, halfOffset = 0) {
    let concentration = 0;
    for (const e of coffee)
      concentration += caffeine(
        t - e.at,
        (e.offer || e).amount,
        person.mass,
        person.caffeineHalf + halfOffset,
        person.caffeineRate,
        (e.offer || e).duration,
        e.duration,
      );
    return concentration;
  }
  const caffeineDrive = (x) => x ** 1.4 / (x ** 1.4 + 2.5 ** 1.4);

  function simulate(
    person, list, n, start, v = {}, walkAdjustment = 0, cycleAdjustment = 0, audit = null, intervals = null,
  ) {
    // Only an explicit second-scale replay keeps the initial value, target
    // and time constant (minutes) of each drive. Nothing in the replay feeds
    // back into the next interval or changes the sensitivity envelope.
    let bin;
    const evolve = intervals
      ? (from, to, tau, key) => {
          bin[key] = { from, to, tau };
          return approach(from, to, tau);
        }
      : approach;
    const { mass, hr, fitness, age, flow, breaths } = person;
    const gain = clip(person.flowGain + (v.gainOffset ?? 0), profile.flowGain.min, profile.flowGain.max);
    const data = {};
    for (const key of metricNames)
      data[key] = key === 'sbp' ? pressureTrace(person.sbp, list, n, v.cost ?? 1) : new Float64Array(n + 1);
    const flags = new Set();
    const by = (kind) => list.filter((e) => e.kind === kind);
    const meals = by('meal'),
      drinks = by('water'),
      coffee = by('coffee'),
      hot = by('heat'),
      tension = by('stress');
    const prior = by('sleep')[0];
    const hours = prior?.amount ?? 8;
    const nights = [...(prior?.earlier ?? []), hours];
    const loss = positive(8 - hours);
    const capacity = fitness - 3.5;
    const hrMax = 208 - 0.7 * age + (v.maxHr ?? 0);
    const bouts = flowStages(list).map((e) => {
      const required = (exerciseDemand(e, person) - 3.5) * (v.cost ?? 1);
      if (required > 0.95 * capacity) flags.add('capacity');
      const reserve = Math.min(0.95, required / capacity);
      if (reserve > 0.8 && e.duration > 60) flags.add('sustained');
      const bout = { ...e, reserve, intensity: (reserve * capacity + 3.5) / fitness };
      return { ...bout, pulseTarget: pulseTarget(person, bout, hrMax, v.cost ?? 1, walkAdjustment) };
    });
    // Fluxes describe the environment and steady work imposed during
    // [minute,minute+1). They change only at exposure or workload boundaries.
    // Both feet in the preceding minute on stairs, a level walk or a run. Keep
    // unrounded expected counts across changes of gait and wind.
    for (const bout of bouts) {
      if (bout.kind === 'stairs') {
        data.stepRate.fill(bout.amount, bout.at + 1, bout.at + bout.duration + 1);
        continue;
      }
      if (bout.grade || !['walk', 'run'].includes(bout.kind)) continue;
      const running = bout.kind === 'run';
      const tempo = running ? levelRun(bout.amount, bout.wind) : levelWalk(bout.amount, person.height);
      const spm = running ? tempo.cadence : tempo.cadence + 120 * (bout.aero?.stride ?? 0);
      data.stepRate.fill(spm, bout.at + 1, bout.at + bout.duration + 1);
      if (tempo.limited) flags.add('runRange');
      if (!running && !bout.levelCost && (bout.amount < 3 || bout.amount > 6)) flags.add('walkRange');
    }
    for (let t = 1; t <= n; t++) data.steps[t] = data.steps[t - 1] + data.stepRate[t];
    const boundaries = new Set([0, n + 1]);
    for (const e of [...hot, ...by('wind'), ...bouts]) {
      boundaries.add(e.at);
      boundaries.add(e.at + e.duration);
    }
    const sweatTargets = person.thermalSweat ? new Float64Array(n + 1) : null;
    const changes = Array.from(boundaries).sort((a, b) => a - b);
    for (let i = 0; i < changes.length - 1; i++) {
      const t = changes[i];
      const heat = thermalAt({ person, events: list, n }, t, v.cost);
      if (heat.wind) {
        const w = heat.wind;
        if (w.limited) flags.add('windLimit');
        if (w.effect && w.u !== 0 && (!w.effect.atFitSpeed || w.grade)) flags.add('windTransfer');
        if (w.effect && w.u !== 0 && (Math.abs(w.u) < 4 || Math.abs(w.u) > 6)) flags.add('windRange');
      }
      data.evap.fill(heat.required, t, changes[i + 1]);
      data.ceiling.fill(heat.capacity, t, changes[i + 1]);
      if (sweatTargets) {
        const goal = sweatTarget(heat);
        sweatTargets.fill(goal, t, changes[i + 1]);
        if (t < n && goal >= sweatLimit(heat.area)) flags.add('sweatCap');
      }
      if (heat.required > heat.capacity) flags.add('evaporation');
    }
    if (nights.some((h) => h < 3 || h > 10)) flags.add('sleep');
    if (list.some((e) => e.at + (e.duration || 0) + 120 > n)) flags.add('tail');
    if (person.fixedInsulinClock && meals.length) flags.add('fixedInsulinClock');
    if (meals.some((e) => e.amount > 160)) flags.add('mealRange');
    if (coffee.reduce((m, e) => m + e.amount, 0) > 400 || drinks.reduce((m, e) => m + e.amount, 0) > 4000)
      flags.add('intake');
    const load = new Float64Array(n),
      reactivity = new Float64Array(n),
      walkTarget = person.walkGlucose && meals.length ? new Float64Array(n) : null;
    let walkingMinutes = 0;
    const active = (seq, t) => seq.find((e) => t >= e.at && t < e.at + e.duration);
    // Track the locomotor contributions to oxygen reserve separately
    // for regional flow. They share the whole-body rise/recovery clock.
    // Additional demand from housework or lifting stays outside these two.
    const locomotion = { gait: new Float64Array(n + 1), pedal: new Float64Array(n + 1), gain };
    let uptake = 0,
      walkingBreaths = 0,
      cycleBreaths = 0,
      stimulus = 0,
      warmth = 0,
      sweating = 0,
      secretion = 0;
    const delay = mealDelay(meals, n);
    const waterInput = drinking(list, n, delay);
    if (meals.some((e) => e.moisture)) flags.add('foodWater');
    let pulse = hr + loss * 0.7,
      extra = 0;
    const wake = sleepSeries(nights).at(-1).wake;
    const sleeping = by('asleep');
    sleepCourse(data.pressure, sleepStep(wake, (prior?.awake ?? 0) / 60, false), sleeping);
    if (sleeping.length) flags.add(person.sleepPulse ? 'sleepPulse' : 'timedSleep');
    for (let t = 0; t <= n; t++) {
      const concentration = caffeineAt(person, coffee, t, v.halfOffset ?? 0);
      const activation = caffeineDrive(concentration);
      const absorbed = waterInput.absorbed[t];
      const shortfall = positive(sweating - absorbed) / (mass * 10);
      const o2 = uptake * capacity;
      data.hr[t] = pulse;
      data.breaths[t] =
        breaths +
        walkingBreaths +
        Math.max(0, cycleBreaths + uptake * (17 + 13 * uptake)) +
        stimulus * 4 +
        1.8 * warmth;
      data.oxygen[t] = 3.5 + o2;
      const volume = breathVolumes(
        person.tidal,
        breaths,
        data.breaths[t],
        (o2 * mass) / 1000,
        uptake,
        stimulus * 4 + 1.8 * warmth,
      );
      data.ventilation[t] = volume.ventilation;
      data.tidal[t] = volume.tidal;
      // Extent of the illustrative model. Do not silently clip the two
      // linked outputs independently or turn this into a reference interval.
      if (volume.tidal > 3000 || volume.ventilation > 150) flags.add('volume');
      data.flow[t] = flow + (gain * o2 * mass) / 1000 + 0.9 * stimulus + 0.7 * warmth + 0.18 * activation;
      // Two derived volumes per heartbeat. Neither ratio is an independent
      // physiological observation. The second includes peripheral extraction.
      data.stroke[t] = (1000 * data.flow[t]) / pulse;
      data.o2Pulse[t] = (data.oxygen[t] * mass) / pulse;
      data.energy[t] = extra;
      data.caffeine[t] = concentration;
      data.water[t] = absorbed - sweating;
      if (t) {
        data.diuresis[t] = urineStep(data.water[t - 1], data.water[t], data.diuresis[t - 1], v.clearance);
        if (waterInput.intake[t] - waterInput.intake[Math.max(0, t - 30)] > 1000.000001) flags.add('waterRate');
      }
      data.retained[t] = data.water[t] - data.diuresis[t];
      data.sweat[t] = sweating;
      // Mean rate over the minute just completed. No future sample.
      data.sweatRate[t] = t ? 60 * (sweating - data.sweat[t - 1]) : 0;
      if (shortfall > 2) flags.add('fluid');
      if (t === n) break;
      const effort = active(bouts, t);
      const target = effort?.reserve ?? 0;
      // Small walking studies show a faster rise than oxygen reserve
      // predicts. This empirical increment and its lag are uncertain.
      const walking = effort?.kind === 'walk' ? Math.min(1, effort.amount / 4) : 0;
      if (walkTarget) {
        // Consecutive stages share the same onset. A future meal cannot
        // affect the current minute. No added sink during recovery.
        walkingMinutes = walking ? walkingMinutes + 1 : 0;
        if (walking && meals.some((e) => t >= e.at && t < e.at + (e.duration || 0) + 120))
          walkTarget[t] = walkGlucoseTarget(target * capacity, walkingMinutes - 0.5);
      }
      if (intervals) {
        bin = {};
        intervals.push(bin);
      }
      walkingBreaths = evolve(walkingBreaths, (v.walkBreaths ?? 4) * walking, walking ? 0.5 : 1.2, 'walk');
      // A separate low-power calibration bout must not fit its own data.
      // Taper smoothly between 50 and 100 W, keep other modes independent.
      if (effort?.kind === 'ergometer' && effort.amount > 50) {
        const factor = clip((effort.amount - 50) / 50, 0, 1);
        cycleBreaths = evolve(cycleBreaths, cycleAdjustment * factor, 0.75, 'cycle');
      } else if (effort) {
        // The minute model resets this correction without specifying a lag.
        if (intervals) bin.cycle = { from: cycleBreaths, to: 0, tau: null };
        cycleBreaths = 0;
      } else cycleBreaths = evolve(cycleBreaths, 0, 1.2, 'cycle');
      const stress = active(tension, t);
      stimulus = evolve(stimulus, (stress?.amount || 0) / 10, stress ? 2 : 12, 'stress');
      const temp = active(hot, t)?.amount ?? 22;
      warmth = evolve(warmth, positive(temp - 22) / 15, temp > 22 ? 12 : 18, 'heat');
      // Extra sweat only, in mL. Background losses cancel in both comparisons.
      if (sweatTargets) {
        // Integrate the first-order response exactly over one minute.
        // The rate carries over into rest and after a change of climate.
        const goal = sweatTargets[t],
          end = approach(secretion, goal, 10);
        sweating += (positive(goal + 10 * (secretion - end)) / 60) * (v.sweat ?? 1);
        secretion = end;
      } else {
        // The sport term mirrors plugins/respiratory_renal.py. Its 0.4 L/h
        // floor is inappropriate for light sink tasks. Keep the environmental
        // response here and the full heat budget in thermal mode.
        const sport =
          effort && !['wash', 'dishes', 'cook'].includes(effort.kind) ? 0.4 + 0.9 * effort.intensity : 0;
        sweating += (1000 / 60) * (v.sweat ?? 1) * (sport + warmth * (0.24 + 0.42 * target));
      }
      const drive =
        (v.reactivity ?? 1) *
        (stimulus * 18 +
          warmth * (6 + 7 * target) +
          Math.min(3, shortfall) * 4 * target +
          activation * 5 +
          loss * 0.7);
      // The same correction applies to the pulse target during every
      // scheduled sleep minute. Keep earlier food, heat and activity
      // responses. Per-beat signals use this pulse in their denominator.
      const sleepShift = person.sleepPulse && sleeping.length && active(sleeping, t) ? sleepOffsets[0] : 0;
      const aim = Math.min(hrMax, (effort?.pulseTarget ?? hr) + drive + sleepShift);
      pulse = evolve(pulse, aim, (aim > pulse ? 0.65 : 2.1) * (v.kinetics ?? 1), 'pulse');
      const prev = uptake;
      const tau = (target > prev ? 0.75 : 1.2) * (v.kinetics ?? 1);
      uptake = evolve(prev, target, tau, 'uptake');
      const gait = effort?.kind === 'walk' || effort?.kind === 'run';
      const pedal = effort?.kind === 'cycle' || effort?.kind === 'ergometer';
      locomotion.gait[t + 1] = approach(locomotion.gait[t], gait ? target : 0, tau);
      locomotion.pedal[t + 1] = approach(locomotion.pedal[t], pedal ? target : 0, tau);
      extra += (((prev + uptake) * 0.5 * capacity * mass) / 1000) * 4.9;
      load[t] = muscleLoad(t + 0.5, bouts);
      reactivity[t] = 0.32 * stimulus * (v.reactivity ?? 1);
    }
    const si = (v.si ?? 1) * (1 - loss * 0.035);
    const flux = { filtered: new Float64Array(n + 1), excreted: new Float64Array(n + 1) };
    // Preserve all four glucose evaluations only in the requested replay.
    // The overflow across a threshold cannot be recovered from the endpoints.
    if (audit) flux.glucoseStages = new Float64Array(4 * n);
    const sugars = glucoseTrace(
      person,
      meals,
      n,
      start,
      load,
      reactivity,
      si,
      v.absorption,
      false,
      walkTarget,
      audit?.rows,
      audit?.terms,
      flux,
      v.mixedEmptying,
      delay,
      v.uptakeChange,
    );
    const renal = bladder(person, list, n, data, flux);
    if (audit) audit.renal = renal;
    data.bladder = renal.volume;
    for (let t = 0; t <= n; t++) {
      data.voided[t] = (t ? data.voided[t - 1] : 0) + renal.voided[t];
      data.glucoseLoss[t] = (t ? data.glucoseLoss[t - 1] : 0) + renal.excreted[t];
    }
    if (renal.beforeVolume.some((v) => v > 600)) flags.add('bladderRange');
    if (sugars.glucose.some((g) => g < 70 || g > 200)) flags.add('glucose');
    Object.assign(data, sugars);
    return {
      data,
      locomotion,
      samples: renal.samples,
      flags: Array.from(flags),
      n,
      start,
      person,
      events: list,
      walkAdjustment,
      cycleAdjustment,
    };
  }

  // An optional prior 2-minute observation, supplied separately from the
  // CSV being compared. Never consult future observations or a scenario's
  // own output. Use one offset per profile, fixed across parameter probes.
  function walkingOffset(person) {
    if (!person.walkReading) return 0;
    const { speed, slope, pulse } = person.walkReading;
    const bout = makeEvent('walk', 0, { amount: speed, grade: slope, duration: 2 });
    const expected = simulate(person, [bout], 2, 480).data.hr[2];
    return clip(0.7 * (pulse - expected), -20, 20);
  }

  function cycleOffset(person) {
    if (!person.cycleReading) return 0;
    const { rest, active } = person.cycleReading;
    const test = makeEvent('ergometer', 0, { amount: 50, duration: 5 });
    const { breaths } = simulate(person, [test], 5, 480).data;
    return clip(0.5 * (active - rest - (breaths[5] - breaths[0])), -6, 6);
  }

  function planInputs(person, list, n, start) {
    if (!Number.isInteger(n) || n < 1 || n > 1440 || !Number.isInteger(start) || start < 0 || start >= 1440)
      throw new RangeError('time');
    const checked = check(list);
    if (checked.some((e) => e.at + (e.duration || 1) > n)) throw new RangeError('time');
    return [personOf(person), checked];
  }

  function plan(person, list, n = span(list), start = 480) {
    const [subject, checked] = planInputs(person, list, n, start);
    return simulate(subject, checked, n, start, {}, walkingOffset(subject), cycleOffset(subject));
  }

  function cardioIntervals(run) {
    const intervals = [];
    const { person, events, n, start, walkAdjustment, cycleAdjustment } = run;
    simulate(person, events, n, start, {}, walkAdjustment, cycleAdjustment, null, intervals);
    const coffee = events.filter((event) => event.kind === 'coffee');
    return { intervals, activationAt: (t) => caffeineDrive(caffeineAt(person, coffee, t)) };
  }

  // At t, admit the delayed flux from (t-delay-1,t-delay] before a void
  // at exactly t. Before t=0 the delay line carries fasting urine. Its
  // contents are separate from the initial bladder volume.
  function bladder(subject, list, n, data, flux) {
    const settings = kidney(subject.renal);
    const { background, delay, initial } = settings;
    const baseline = filtrationAt(subject.glucose, settings).excreted;
    const initialDensity =
      settings.concentration === undefined ? baseline / background : settings.concentration / 100;
    const initialMass = initial * initialDensity;
    const samples = [];
    const events = new Map(list.filter((e) => e.kind === 'void').map((e) => [e.at, e.amount]));
    const { filtered, excreted } = flux;
    const fields = [
      'reabsorbed',
      'formed',
      'incoming',
      'delivered',
      'beforeVolume',
      'beforeMass',
      'volume',
      'mass',
      'voided',
      'released',
      'transitMass',
      'transitVolume',
    ];
    const series = Object.fromEntries(fields.map((k) => [k, new Float64Array(n + 1)]));
    const concentration = Array(n + 1).fill(null);
    let volume = initial,
      mass = initialMass,
      travelling = delay * baseline,
      water = delay * background;
    for (let t = 0; t <= n; t++) {
      if (t) {
        const origin = t - delay;
        series.reabsorbed[t] = filtered[t] - excreted[t];
        series.formed[t] = background + (data.diuresis[t] - data.diuresis[t - 1]);
        series.incoming[t] = origin > 0 ? series.formed[origin] : background;
        series.delivered[t] = origin > 0 ? excreted[origin] : baseline;
        water += series.formed[t] - series.incoming[t];
        travelling += excreted[t] - series.delivered[t];
        volume += series.incoming[t];
        mass += series.delivered[t];
      }
      series.transitVolume[t] = water;
      series.transitMass[t] = travelling;
      series.beforeVolume[t] = volume;
      series.beforeMass[t] = mass;
      if (volume > 0) concentration[t] = (100 * mass) / volume;
      if (events.has(t)) {
        const percent = events.get(t),
          fraction = percent / 100;
        const ml = volume * fraction,
          mg = mass * fraction;
        series.voided[t] = ml;
        series.released[t] = mg;
        volume -= ml;
        mass -= mg;
        const mgDl = concentration[t];
        samples.push({
          at: t,
          percent,
          ml,
          mg,
          mgDl,
          weightVolumePct: mgDl === null ? null : mgDl / 1000,
          remaining: volume,
          residual: mass,
        });
      }
      series.volume[t] = volume;
      series.mass[t] = mass;
    }
    return {
      settings,
      coupled: !!subject.renal,
      baseline,
      initialMass,
      samples,
      ...flux,
      ...series,
      concentration,
    };
  }

  // Re-run only the central schedule on demand. This avoids allocating
  // meal and stage histories for the sensitivity ensemble. Tract masses are
  // grams, systemicRate is the instantaneous exogenous appearance in g/min.
  // Each term is a change over the previous minute, in mg/dL or µU/mL.
  const glucoseTerms = Object.freeze([
    'appearance',
    'baseline',
    'insulinAction',
    'exercise',
    'walking',
    'excess',
    'buffer',
    'stress',
  ]);
  const insulinTerms = Object.freeze(['release', 'decay']);
  // Counterfactual coefficient probes leave the ordinary scenario, the
  // pure-drink delivery limit and the mass entering the tract untouched.
  // Fixed bounds and evaluation design in tools/evidence/MEAL_PROTOCOL.md.
  function metabolism(run, probe = {}) {
    if (
      !probe ||
      typeof probe !== 'object' ||
      Array.isArray(probe) ||
      Object.keys(probe).some((k) => !['emptying', 'sensitivity'].includes(k))
    )
      throw new RangeError('probe');
    const { emptying = 1, sensitivity = 1 } = probe;
    if (![emptying, sensitivity].every((x) => Number.isFinite(x) && x >= 0.6 && x <= 1.4))
      throw new RangeError('probe');
    return auditMetabolism(run, { mixedEmptying: emptying, si: sensitivity });
  }
  // Hypothetical whole-intestine transport perturbation. This has no
  // anatomical, pharmacological or fitted interpretation. Do not reuse
  // v.absorption here. That existing parameter alters gastric delivery.
  function uptakeExperiment(run, at, factor) {
    if (!Number.isInteger(at) || at < 0 || at > run.n) throw new RangeError('time');
    if (!Number.isFinite(factor) || factor < 0.5 || factor > 1.5) throw new RangeError('factor');
    return auditMetabolism(run, { uptakeChange: { at, factor } });
  }
  // Isolated liquid research model. Exchange the two serial coefficients
  // without changing the cap, profile or downstream response. Do not let
  // this parameterization leak into the regular meal and insulin controls.
  function liquidTransport(run, gastric, intestinal) {
    if (![gastric, intestinal].every((r) => Number.isFinite(r) && r >= 0.015 && r <= 0.1))
      throw new RangeError('coefficient');
    if (run?.person?.renal !== undefined) throw new RangeError('renal');
    const events = run?.events;
    if (
      !Array.isArray(events) ||
      !events.length ||
      !events.every((e) => e?.kind === 'meal' && e.drinkRate != null && e.drinkRate === events[0].drinkRate)
    )
      throw new RangeError('drink');
    return auditMetabolism(run, { uptakeChange: { gastric, intestinal } });
  }
  function auditMetabolism({ person, events, n, start }, variation) {
    const [subject, list] = planInputs(person, events, n, start);
    const rows = tractRows(
      list.filter((e) => e.kind === 'meal'),
      n,
    );
    const series = (keys) => Object.fromEntries(keys.map((k) => [k, new Float64Array(n + 1)]));
    const terms = series([...glucoseTerms, ...insulinTerms]);
    const audit = { rows, terms };
    const { data } = simulate(
      subject,
      list,
      n,
      start,
      variation,
      walkingOffset(subject),
      cycleOffset(subject),
      audit,
    );
    const { renal } = audit;
    const totals = ['consumed', 'stomach', 'intestine', 'absorbed'];
    const mass = series([...totals, 'systemic', 'systemicRate']);
    for (const row of rows) {
      for (const key of totals) for (let t = 0; t <= n; t++) mass[key][t] += row[key][t];
    }
    for (let t = 0; t <= n; t++) {
      mass.systemic[t] = systemicFraction * mass.absorbed[t];
      mass.systemicRate[t] = systemicFraction * uptakeAt(t, variation.uptakeChange) * mass.intestine[t];
    }
    return { rows, terms, mass, renal, data, distribution: spacePerKg * subject.mass };
  }

  // Fixed low-discrepancy samples of model parameters, not a fitted population
  // distribution. The envelope is a sensitivity visualisation, not a CI.
  function variation(i) {
    function sample(base, width, center = 1) {
      let x = 0,
        f = 1 / base;
      for (let k = i; k > 0; k = Math.floor(k / base)) {
        x += f * (k % base);
        f /= base;
      }
      return center + (x * 2 - 1) * width;
    }
    return {
      si: sample(2, 0.27),
      absorption: sample(3, 0.22),
      maxHr: sample(5, 10, 0),
      cost: sample(7, 0.12),
      kinetics: sample(11, 0.25),
      reactivity: sample(13, 0.35),
      halfOffset: sample(17, 2, 0),
      sweat: sample(19, 0.35),
      walkBreaths: sample(23, 4, 4),
      gainOffset: sample(29, 1.5, 0),
      clearance: sample(31, 26, clearanceTime),
    };
  }
  function envelope(run) {
    const { person, events, n, start } = run;
    const bands = {};
    for (const id of metricNames) {
      const values = run.data[id];
      bands[id] = { low: values.slice(), high: values.slice() };
    }
    const samples = 24;
    for (let i = 1; i <= samples; i++) {
      const { data } = simulate(person, events, n, start, variation(i), run.walkAdjustment, run.cycleAdjustment);
      for (const id of metricNames) {
        const values = data[id],
          { low, high } = bands[id];
        for (let t = 0; t <= n; t++) {
          if (values[t] < low[t]) low[t] = values[t];
          if (values[t] > high[t]) high[t] = values[t];
        }
      }
    }
    return bands;
  }
  function compare(person, list, reference = [], start = 480, length, referencePerson = person) {
    const n = length ?? span(list, reference);
    const current = plan(person, list, n, start);
    // Each run derives its own reserve, work rate per kg and optional walking
    // adjustment. The sensitivity envelope still describes the current run.
    const base = plan(referencePerson, reference, n, start);
    const bands = envelope(current);
    const effects = {};
    for (const id of metricNames) {
      const x = current.data[id],
        y = base.data[id];
      let max = 0,
        min = 0,
        impact = 0,
        sum = 0;
      for (let t = 0; t <= n; t++) {
        if (x[t] > x[max]) max = t;
        if (x[t] < x[min]) min = t;
        if (Math.abs(x[t] - y[t]) > Math.abs(x[impact] - y[impact])) impact = t;
        if (t > 0) sum += (x[t] + x[t - 1] - y[t] - y[t - 1]) / 2;
      }
      effects[id] = { max, min, impact, delta: x[impact] - y[impact], meanDelta: sum / n };
    }
    return { current, base, bands, effects };
  }

  // Remove exactly one event and re-integrate the other events.
  // Effects need not add up, since uptake, clearance and exertion interact.
  function contributions(run) {
    return run.events.map((event, i) => {
      const rest = run.events.filter((_, j) => j !== i);
      const { data } = simulate(run.person, rest, run.n, run.start, {}, run.walkAdjustment, run.cycleAdjustment);
      for (const key of metricNames) {
        const values = data[key];
        for (let t = 0; t <= run.n; t++) values[t] = run.data[key][t] - values[t];
      }
      return { event, data };
    });
  }

  // Observed points stay separate from model outputs. Each row has an
  // elapsed minute and any subset of the supported measurement types.
  // Input bounds catch accidental units. They are not reference intervals.
  const readingLimits = Object.freeze({
    hr: range(20, 260),
    sbp: range(40, 300),
    glucose: range(20, 600),
    breaths: range(2, 100),
    tidal: range(50, 6000),
    ventilation: range(1, 300),
    oxygen: range(1, 130),
    caffeine: range(0, 100),
    flow: range(1, 50),
    stroke: range(10, 300),
    o2Pulse: range(0.1, 65),
  });
  function parseMeasurements(raw) {
    if (typeof raw !== 'string' || raw.length > 100000) throw new RangeError('rows');
    const lines = raw
      .replace(/^\uFEFF/, '')
      .trim()
      .split(/\r?\n/);
    if (!raw.trim()) return [];
    const cells = (line) => line.split(/[,;\t]/).map((v) => v.trim());
    const columns = new Map(Object.keys(readingLimits).map((k) => [k.toLowerCase(), k]));
    const keys = cells(lines[0].toLowerCase()).map((k) => columns.get(k) ?? k);
    if (
      keys[0] !== 'minute' ||
      keys.length < 2 ||
      keys.length > 1 + Object.keys(readingLimits).length ||
      new Set(keys).size !== keys.length ||
      !keys.slice(1).every((k) => Object.hasOwn(readingLimits, k))
    )
      throw new RangeError('header');
    const rows = new Map();
    const limits = { minute: range(0, 1440), ...readingLimits };
    for (const line of lines.slice(1)) {
      if (!line.trim()) continue;
      const row = cells(line);
      if (row.length !== keys.length || !/^\d+$/.test(row[0]) || !row.slice(1).some(Boolean))
        throw new RangeError('row');
      const minute = Number(row[0]),
        point = rows.get(minute) || { minute };
      for (let j = 0; j < keys.length; j++) {
        if (!row[j]) continue;
        const v = Number(row[j]),
          key = keys[j];
        if (!/^\d+(?:\.\d+)?$/.test(row[j]) || !within(v, limits[key]) || (j > 0 && Object.hasOwn(point, key)))
          throw new RangeError('row');
        point[key] = v;
      }
      rows.set(minute, point);
    }
    if (!rows.size) throw new RangeError('rows');
    return Array.from(rows.values()).sort((a, b) => a.minute - b.minute);
  }
  function readings(run, points, key) {
    return points.filter((p) => p.minute <= run.n && Object.hasOwn(p, key));
  }
  function evaluate(run, points, key) {
    const rows = readings(run, points, key);
    if (!rows.length) return null;
    let sum = 0,
      abs = 0;
    for (const row of rows) {
      const error = run.data[key][row.minute] - row[key];
      sum += error;
      abs += Math.abs(error);
    }
    return { count: rows.length, mae: abs / rows.length, bias: sum / rows.length };
  }

  studio.Dynamics = Object.freeze({
    profile,
    events,
    metrics,
    maxEvents,
    maxDuration,
    grade,
    rpm,
    stairRise,
    stairDirections,
    stairsCost,
    ingredients,
    intakeRate,
    mealDetails,
    kidney,
    renalLimits,
    renalMeanSaturation: meanSaturation,
    filtrationAt,
    climate,
    windEffect,
    windAt,
    thermalAt,
    sleepStart,
    sleepStep,
    sleepOffsets,
    nightPulse,
    sleepSeries,
    maxNights,
    heatBalance,
    vapor,
    respiratoryLatent,
    vaporTransport,
    bareVaporTransport,
    sweatTarget,
    sweatLimit,
    drinking,
    clearanceTime,
    clearanceLimit,
    urineStep,
    mealKinetics,
    pacedPortion,
    recordTract,
    mealDelay,
    offered,
    serve,
    drinkRate,
    digestion,
    metabolism,
    uptakeRate,
    uptakeExperiment,
    liquidTransport,
    glucoseTerms,
    insulinTerms,
    systemicFraction,
    walkGlucoseTarget,
    walkReading,
    walkingOffset,
    breathVolumes,
    cardioIntervals,
    cycleReading,
    cycleOffset,
    fromPayload,
    insulinGain,
    personOf,
    makeEvent,
    check,
    span,
    plan,
    compare,
    contributions,
    caffeine,
    demand,
    levelWalk,
    levelRun,
    stepMinutes,
    walkMinutes,
    exerciseDemand,
    walkingPressure,
    afterWarmup,
    parseMeasurements,
    readingLimits,
    readings,
    evaluate,
    referenceTrace,
  });
})(globalThis);
