/* Two weather windows over one day's workload. Only temperature, relative
 * humidity and air speed vary. Neither branch changes the day's events,
 * fluid ledger, person or observations. See docs/85-climate.md. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    H = S.RegionalHeat,
    Q = S.SweatBudget;
  const fields = ['gap', 'skin', 'core', 'artery', 'vein', 'flow', 'demand', 'capacity', 'effective', 'loss'];
  const sweatFields = ['gap', 'demand', 'capacity', 'effective'];
  const moisture = (key) => sweatFields.includes(key);
  const assigned = (e) => ({
    amount: e.amount,
    humidity: e.humidity ?? D.climate.humidity.value,
    air: e.air ?? D.climate.air.value,
  });
  // Only accept an entire, unambiguous A/B request. No raw text, HTML or
  // user-selected command is passed to the renderer. windowFor applies the
  // same numeric and timeline limits as the editor before changing views.
  function parse(text) {
    if (typeof text !== 'string' || text.length > 180) return null;
    const line = text
      .normalize('NFKC')
      .trim()
      .toLowerCase()
      .replace(/[.!?。]+$/u, '')
      .replace(/ +/g, ' ');
    if (/\d\s+\d/.test(line)) return null;
    const ko = line
      .replace(/ /g, '')
      .match(
        /^(?:기온)?(\d{1,3}(?:\.\d)?)(?:도|°c|c)(?:에서)?(?:상대)?습도(\d{1,3})%(?:와|과|랑|대|vs\.?|,)(\d{1,3})%(?:를|을|로)?(?:풍속(\d{1,2}(?:\.\d)?)m\/s)?(\d{1,4})분(?:간|동안)?비교(?:해(?:줘|주세요|줄래)?)?$/u,
      );
    const en = line.match(
      /^(?:please )?compare (?:humidity )?(\d{1,3})\s*% (?:vs\.?|and|with) (\d{1,3})\s*% (?:humidity |rh )?at (\d{1,3}(?:\.\d)?)\s*°?c(?: (?:and |at )?(\d{1,2}(?:\.\d)?)\s*m\/s)? for (\d{1,4})\s*(?:min|minutes?)$/u,
    );
    if (!ko && !en) return null;
    const [, amount, a, b, air = '0.2', duration] = ko ?? [en[0], en[3], en[1], en[2], en[4], en[5]];
    return {
      duration: Number(duration),
      rooms: [a, b].map((humidity) => ({
        amount: Number(amount),
        humidity: Number(humidity),
        air: Number(air),
      })),
    };
  }
  function initial(run, minute) {
    // At a boundary, the last complete minute belongs to the earlier window.
    const room =
      run.events.find((e) => e.kind === 'heat' && e.at < minute && e.at + e.duration >= minute) ??
      run.events.find((e) => e.kind === 'heat' && e.at === minute);
    if (room) {
      const b = assigned(room);
      const a = { ...b, humidity: b.humidity >= 55 ? b.humidity - 30 : b.humidity + 30 };
      return { at: room.at, duration: room.duration, rooms: [a, b] };
    }
    const duration = Math.min(15, run.n);
    return {
      at: Math.min(minute, run.n - duration),
      duration,
      rooms: [
        { amount: 33, humidity: 40, air: 0.2 },
        { amount: 33, humidity: 70, air: 0.2 },
      ],
    };
  }
  function windowFor(run, { at, duration, rooms }) {
    if (
      !Number.isInteger(at) ||
      at < 0 ||
      !Number.isInteger(duration) ||
      duration < 1 ||
      duration > D.maxDuration('heat') ||
      at + duration > run.n ||
      !Array.isArray(rooms) ||
      rooms.length !== 2
    )
      throw new RangeError('window');
    const events = rooms.map((r) => {
      if (!r || ![r.amount, r.humidity, r.air].every(Number.isFinite)) throw new RangeError('weather');
      return D.check([{ kind: 'heat', at, duration, amount: r.amount, humidity: r.humidity, air: r.air }])[0];
    });
    const end = at + duration;
    const overlaps = (e) => e.at < end && e.at + e.duration > at;
    const overlap = run.events.find((e) => e.kind === 'heat' && overlaps(e));
    const wind = run.events.some((e) => e.kind === 'wind' && overlaps(e));
    let apply = 'add';
    if (overlap) apply = overlap.at === at && overlap.duration === duration ? 'replace' : 'overlap';
    else if (run.events.length >= D.maxEvents) apply = 'count';
    return { at, end, duration, events, apply, wind };
  }
  function solve(run, choices, input, previous = null) {
    const experiment = windowFor(run, input);
    const branches = [];
    for (const weather of experiment.events) {
      const key = JSON.stringify([choices.clo, choices.collar, choices.fat, choices.sex, weather]);
      const reusable =
        branches.find((b) => b.key === key) ??
        (previous?.run === run && previous.branches.find((b) => b.key === key));
      if (reusable) {
        branches.push(reusable);
        continue;
      }
      const heat = H.trace(run, { ...choices, weather });
      const sweat = Q.timeline(heat);
      branches.push({ key, heat, sweat });
    }
    return { run, experiment, branches };
  }
  function values(branch, minute, key) {
    if (!moisture(key)) return H.sample(branch.heat, minute, key);
    const s = branch.sweat[minute];
    if (!s) return null;
    if (key !== 'gap') return s[key];
    return s.demand.map((x, i) => x - s.capacity[i]);
  }
  function read(pair, minute, key) {
    if (!fields.includes(key)) throw new RangeError('field');
    const data = pair.branches.map((b) => values(b, minute, key));
    const reasons = pair.branches.map((b, i) =>
      data[i] ? null : minute === 0 ? 'start' : b.heat.blocked || 'vapor',
    );
    let largest = null;
    if (data.every(Boolean)) {
      let gap = 0;
      for (let k = 0; k < 17; k++) {
        const difference = Math.abs(data[1][k] - data[0][k]);
        if (difference > gap) {
          gap = difference;
          largest = k;
        }
      }
    }
    return {
      values: data,
      reasons,
      blocked: reasons.find(Boolean) || null,
      largest,
      readings: pair.branches.map((b) => ({ step: b.sweat[minute], point: b.heat.points[minute] })),
    };
  }
  // One row per simulation minute and condition, for the selected site.
  // Retain missing rows after an invalid vapor gradient. Never export a subject,
  // civil time, prompt, or the day's private event labels.
  function csv(pair, site) {
    if (!Number.isInteger(site) || site < 0 || site >= 17) throw new RangeError('site');
    const { at, end } = pair.experiment;
    const rows = [
      'source,arm,site_index,minute_from_start,phase,status,temperature_C,humidity_pct,air_m_s,skin_C,deep_C,arterial_C,venous_C,skin_flow_mL_min_m2,loss_W_m2,demand_mg_cm2_min,capacity_mg_cm2_min,evaporated_mg_cm2_min,whole_evaporated_g_min,mean_skin_C,central_blood_C',
    ];
    const number = (x) => (Number.isFinite(x) ? Number(x.toFixed(8)) : '');
    for (let t = 0; t <= pair.run.n; t++) {
      const phase = t <= at ? 'before' : t <= end ? 'exposure' : 'after';
      pair.branches.forEach(({ heat, sweat }, index) => {
        const p = heat.points[t],
          s = sweat[t],
          room = p?.room;
        const status = !t ? 'neutral' : !p ? heat.blocked || 'range' : !s ? 'vapor' : 'ok';
        rows.push(
          [
            'simulation',
            index ? 'B' : 'A',
            site,
            t - at,
            phase,
            status,
            ...[
              room?.temperature,
              room?.humidity,
              room?.air,
              p?.skin[site],
              p?.core[site],
              p?.artery[site],
              p?.vein[site],
              H.sample(heat, t, 'flow')?.[site],
              H.sample(heat, t, 'loss')?.[site],
              s?.demand[site],
              s?.capacity[site],
              s?.effective[site],
              s?.sweat,
              p?.mean,
              p?.central,
            ].map(number),
          ].join(','),
        );
      });
    }
    return rows.join('\r\n') + '\r\n';
  }
  S.HeatPair = Object.freeze({ fields, parse, initial, moisture, windowFor, solve, values, read, csv });
})(globalThis.HWMStudio);
