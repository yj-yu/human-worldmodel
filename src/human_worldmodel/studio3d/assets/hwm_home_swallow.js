/* A separate display clock for one bolus. No update of the minute
 * solver, action controller or plate. Times start at the proximal peak
 * in Sood et al. (2020), DOI 10.4103/ijnm.ijnm_204_19, abstract.
 * Only the whole-esophagus T90 landmarks come from scintigraphy.
 * Everything between them is an illustrative transport construction. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const reference = Object.freeze({
    seated: Object.freeze({
      liquid: Object.freeze([8, 9.3, 13.3]),
      jelly: Object.freeze([8, 11.7, 16.7]),
    }),
    doi: '10.4103/ijnm.ijnm_204_19',
    volunteers: 33,
    groups: Object.freeze({ liquid: 29, jelly: 31, both: 27 }),
  });
  const clamp = (x) => Math.min(1, Math.max(0, x));
  // Density 6r(1-r) in material coordinates. Use its exact primitive at
  // each interface, never accumulate frame deltas. At T90 the junction
  // is at its 10th percentile so 10% is still in the esophagus.
  const tenth = 0.19580010565909172;
  function cumulative(x) {
    const r = clamp(x);
    return r * r * (3 - 2 * r);
  }
  // An expanding band, faster at the front. Both bounds move downstream,
  // including for a long clock. 'Liquid' is shown more dispersed. Thirds
  // refer to projected height, not transit times from independent ROIs.
  function sample(type, seconds, quartile = 1) {
    const times = reference.seated[type],
      end = times[quartile],
      time = Math.min(end, Math.max(0, seconds)),
      t = time / end;
    const drink = type === 'liquid';
    const base = drink ? 0.26 : 0.17,
      spread = drink ? 0.56 : 0.4;
    const tail = t * (1 - tenth * spread) * (1 + 0.35 * (1 - t));
    const front = base * (1 - t) + t * (1 + (1 - tenth) * spread) + (drink ? 0.97 : 0.59) * t * (1 - t);
    const width = front - tail;
    const at = (u) => cumulative((u - tail) / width);
    const top = at(1 / 3),
      mid = at(2 / 3),
      left = at(1),
      entered = 1 - left;
    const regions = [top, mid - top, left - mid, entered];
    return { time, end, tail, width, front, regions, left, entered, signal: [tail, width, entered, +drink] };
  }
  // The study used ~2 g jelly and 15 mL water. Associate the posed food
  // with one of those two reference clocks. Do not convert caffeine dose
  // or an entire drink into a measured sip.
  function portion(cfg, fraction, selection) {
    if (!['meal', 'water', 'coffee'].includes(cfg?.kind)) return null;
    const n = cfg.plate?.bites || cfg.plate?.portions;
    const bite = S.HomeChew.focus(cfg, n && selection != null ? clamp(selection / n) : fraction);
    if (bite) {
      if (!(bite.full > 1e-8)) return null;
      const from = bite.read(0),
        to = bite.read(bite.end);
      return {
        type: 'jelly',
        index: bite.i,
        count: Math.ceil(S.HomeServing.index(cfg.plate, 1)),
        amount: bite.full,
        unit: 'g',
        carbs: to.carbs - from.carbs,
        sugars: to.sugars == null ? null : to.sugars - from.sugars,
        phase: to.phase,
      };
    }
    const dish = S.HomeKitchen.describe({ ...cfg, phase: fraction });
    if (cfg.kind === 'water') {
      // One illustrative 15 mL sip or the smaller remainder, constrained
      // to the actual retained mugs even on a shortened replay.
      const n = S.HomeCup.cycles(cfg);
      const last = S.HomeCup.timeline(cfg).end;
      const finalCup = Math.max(0, Math.ceil(last * n - 1e-10) - 1);
      const end = S.HomeCup.serving(cfg, finalCup, clamp(last * n - finalCup));
      const perCup = Math.ceil(end.amount / 15 - 1e-9);
      const lastML = end.amount * end.consumed;
      const count = finalCup * perCup + Math.max(0, Math.ceil(lastML / 15 - 1e-9));
      if (!count) return null;
      const at =
        dish.index * perCup + Math.min(perCup - 1, Math.floor((dish.consumed * dish.amount) / 15 + 1e-9));
      const index = Math.min(count - 1, Math.max(0, selection ?? at));
      const cup = Math.floor(index / perCup);
      const available = cup === finalCup ? lastML : end.amount;
      return {
        type: 'liquid',
        index,
        count,
        cup,
        cups: n,
        amount: Math.min(15, available - (index % perCup) * 15),
        unit: 'mL',
        phase: Math.min(last, (cup + 0.98) / n),
      };
    }
    // Generic food and coffee gestures do not define gram portions.
    return { type: dish.drink ? 'liquid' : 'jelly', phase: fraction };
  }
  function csv(item, quartile = 1, regional = false) {
    const { type, amount, unit } = item,
      end = reference.seated[type][quartile];
    const rows = [
      'clock,quartile,reference_T90_s,seconds_since_proximal_peak,portion_number,portion_count,cup_number,portion,unit,upper_fraction,middle_fraction,lower_fraction,stomach_fraction,esophagus_fraction,stomach_amount,esophagus_amount,portion_carbs_g,portion_sugars_g,reference_doi',
    ];
    // Optional solid-bite export. Other downloads retain the original schema.
    if (regional) {
      const names = ['food_g', 'carbs_g', 'sugars_g'];
      for (const part of ['upper', 'middle', 'lower', 'stomach']) {
        for (const k of names) rows[0] += ',' + part + '_' + k;
      }
    }
    for (let i = 0; i <= Math.round(end * 100); i++) {
      const { time, regions, left, entered } = sample(type, i / 100, quartile);
      rows.push(
        [
          type,
          quartile + 1,
          end,
          time.toFixed(2),
          item.index == null ? null : item.index + 1,
          item.count,
          item.cup == null ? null : item.cup + 1,
          amount,
          unit,
          ...regions,
          left,
          amount == null ? null : amount * entered,
          amount == null ? null : amount * left,
          item.carbs,
          item.sugars,
          reference.doi,
          ...(regional
            ? regions.flatMap((f) =>
                [unit === 'g' ? amount : null, item.carbs, item.sugars].map((v) =>
                  v == null ? null : f * v,
                ),
              )
            : []),
        ]
          .map((x) => (typeof x === 'number' ? Number(x.toFixed(12)) : x))
          .join(','),
      );
    }
    return new Blob([rows.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  S.HomeSwallow = Object.freeze({ reference, sample, portion, csv });
})(globalThis);
