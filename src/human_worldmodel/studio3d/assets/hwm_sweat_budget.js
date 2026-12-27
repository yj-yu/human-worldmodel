/* A local surface demand and a reference evaporation budget, in water
 * equivalents. The thermal state already includes evaporative cooling.
 * Do not remove it again or treat a patch as a whole-body collection.
 */
(function (S) {
  'use strict';
  const grams = 60 / 2418; // joules per gram, for a one minute step
  const sum = (a) => a.reduce((s, x) => s + x, 0);
  function minute(x, area) {
    if (
      !x ||
      x.condensation ||
      !Number.isFinite(x.respiratoryVapor) ||
      x.respiratoryVapor < 0 ||
      [area, x.sweatDemand, x.sweatCapacity, x.evaporation].some((a) => a?.length !== 17)
    )
      return null;
    const demand = new Float64Array(17),
      effective = new Float64Array(17),
      capacity = new Float64Array(17);
    let gross = 0,
      vapor = 0,
      room = 0;
    for (let i = 0; i < 17; i++) {
      const power = x.sweatDemand[i],
        maximum = x.sweatCapacity[i];
      if (
        !(area[i] > 0 && maximum > 0 && power >= 0 && x.evaporation[i] >= 0) ||
        !Number.isFinite(area[i] + power + maximum + x.evaporation[i])
      )
        return null;
      const usable = Math.min(maximum, power);
      const scale = grams / (10 * area[i]); // W to mg/cm²/min
      demand[i] = power * scale;
      effective[i] = usable * scale;
      capacity[i] = maximum * scale;
      gross += power;
      vapor += usable;
      room += maximum;
    }
    // JOS-3 reports (effective sweat + 0.06 Emax + latent respiration)
    // in its weight-loss channel. Skin latent heat itself uses .94 rather
    // than 1 as the coefficient on effective sweat. Report both.
    const liquid = gross * grams,
      sweat = vapor * grams,
      diffusion = 0.06 * room * grams,
      breath = x.respiratoryVapor * grams;
    return {
      demand,
      effective,
      capacity,
      liquid,
      sweat,
      diffusion,
      breath,
      skin: sum(x.evaporation) * grams,
      reference: sweat + diffusion + breath,
    };
  }

  // A replay starts at the neutral thermal state. Do not count it as
  // another minute of exposure. Never span a missing measurement.
  function timeline(heat) {
    const entries = [null];
    let reference = 0,
      liquid = 0,
      sweat = 0;
    for (let t = 1; t < heat.points.length; t++) {
      const step = minute(heat.points[t], heat.area);
      if (!step) break;
      liquid += step.liquid;
      sweat += step.sweat;
      reference += step.reference;
      entries.push({ ...step, total: { reference, liquid, sweat } });
    }
    return entries;
  }
  function windowMean(entries, t, site) {
    if (!Number.isInteger(t) || t < 5 || !Number.isInteger(site) || site < 0 || site > 16) return null;
    let demand = 0,
      effective = 0;
    for (let i = t - 4; i <= t; i++) {
      const step = entries[i];
      if (!step) return null;
      demand += step.demand[site];
      effective += step.effective[site];
    }
    return { demand: demand / 5, effective: effective / 5 };
  }
  // Interactive estimate for an additional person. Training uses only
  // trial-one exercise means and optional slopes. The study separately
  // refits these means with the evaluated participant held out.
  function estimate(rate, first = S.ScapulaData.visits.patch[0], slopes = [1, 1]) {
    if (!Number.isFinite(rate) || rate < 0 || first.length !== 4 || !first.every(Number.isFinite))
      return null;
    if (slopes.length !== 2 || !slopes.every((x) => Number.isFinite(x) && x >= 0)) return null;
    return [2, 3].map((i) => Math.max(0, first[i] + (rate - first[1]) * slopes[i - 2]));
  }
  S.SweatBudget = Object.freeze({ minute, timeline, windowMean, estimate });
})(globalThis.HWMStudio);
