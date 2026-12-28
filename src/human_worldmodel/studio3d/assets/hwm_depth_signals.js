/* Link an anatomical selection to the existing minute solver. A whole-body
 * reading is contextual, never presented as a per-triangle observation.
 * Void events have two states at one minute, even for a partial void. */
(function (S) {
  'use strict';
  const D = S.Dynamics;
  const definitions = {
    stored: ['방광 속 부피', 'Bladder volume', 'mL', 1],
    sugar: ['방광 속 포도당', 'Glucose in bladder', 'mg', 3],
    concentration: ['방광 속 농도', 'Bladder concentration', 'mg/dL', 2],
    ratio: ['포도당 질량/부피', 'Glucose mass/volume', '% w/v', 5],
    filtered: ['포도당 여과', 'Glucose filtered', 'mg/min', 2],
    reabsorbed: ['포도당 재흡수', 'Glucose reclaimed', 'mg/min', 2],
    excreted: ['포도당 배설', 'Glucose excreted', 'mg/min', 3],
  };
  const urinary = new Set(['stored', 'sugar', 'concentration', 'ratio']);
  const kidney = new Set(['filtered', 'reabsorbed', 'excreted']);
  function channels(p) {
    if (p.group === 'kidney' || p.group === 'renal arteries' || p.group === 'renal veins')
      return ['filtered', 'reabsorbed', 'excreted', 'glucose'];
    if (p.group === 'urinary') return ['stored', 'sugar', 'concentration', 'ratio'];
    if (p.layer === 6) return ['hr', 'stroke', 'flow'];
    if (p.layer === 5) return ['ventilation', 'tidal', 'breaths', 'oxygen'];
    if (p.layer === 7) return ['flow', 'hr', 'glucose'];
    if (p.layer === 0) return ['sweatRate', 'sweat', 'evap', 'water'];
    if (p.layer === 1 || p.layer === 2) return ['oxygen', 'energy', 'hr', 'steps'];
    if (p.layer === 3) return ['pressure', 'caffeine', 'hr'];
    if (['FJ2629', 'FJ2630'].includes(p.key)) return ['insulin', 'glucose', 'gut'];
    if (p.group === 'digestive' || p.key === 'FJ2564') return ['gut', 'glucose', 'insulin'];
    return ['glucose', 'insulin', 'gut'];
  }
  function description(key, l) {
    const custom = definitions[key],
      { name, t } = l;
    const id =
      key === 'glucoseLoss' || key === 'diuresis'
        ? 'kidneys_total'
        : key === 'voided'
          ? 'voids_total'
          : urinary.has(key)
            ? 'bladder'
            : kidney.has(key)
              ? 'both_kidneys_1min'
              : ['hr', 'stroke', 'flow'].includes(key)
                ? 'heart'
                : ['ventilation', 'tidal', 'breaths'].includes(key)
                  ? 'both_lungs'
                  : key === 'gut'
                    ? 'gut'
                    : 'whole_body';
    const scope = {
      bladder: t('방광 안', 'In the bladder'),
      kidneys_total: t('두 콩팥 · 누적', 'Both kidneys · total'),
      voids_total: t('누적 배뇨', 'All voids'),
      both_kidneys_1min: t('두 콩팥 · 직전 1분', 'Both kidneys · last minute'),
      heart: t('심장', 'Heart'),
      both_lungs: t('양쪽 폐', 'Both lungs'),
      gut: t('위와 소장', 'Stomach and intestine'),
      whole_body: t('전신 지표', 'Whole body'),
    }[id];
    if (custom) return { key, id, name: t(custom[0], custom[1]), unit: custom[2], digits: custom[3], scope };
    const [unit, digits] = D.metrics[key];
    return { key, id, name: name(key), unit, digits: key === 'steps' ? 0 : Math.max(1, digits), scope };
  }
  function source(run) {
    const samples = new Map(run.samples.map((e) => [e.at, e]));
    const cache = new Map();
    let ledger;
    const renal = () => (ledger ??= D.metabolism(run).renal);
    function volume(t, pre = false) {
      const event = pre && samples.get(t);
      return event ? event.remaining + event.ml : run.data.bladder[t];
    }
    function value(key, t, pre = false) {
      if (t < 0 || t > run.n || !Number.isInteger(t)) return null;
      if (key === 'stored') return volume(t, pre);
      if (key === 'voided') {
        const event = pre && samples.get(t);
        return run.data.voided[t] - (event ? event.ml : 0);
      }
      if (kidney.has(key)) return t === 0 ? null : renal()[key][t];
      if (urinary.has(key)) {
        const event = pre && samples.get(t);
        const mg = event ? event.residual + event.mg : renal().mass[t];
        if (key === 'sugar') return mg;
        const ml = volume(t, pre);
        if (!(ml > 0)) return null;
        return key === 'ratio' ? mg / (10 * ml) : (100 * mg) / ml;
      }
      return run.data[key][t];
    }
    function series(key) {
      if (!cache.has(key)) {
        const points = [];
        let low = Infinity,
          high = -Infinity,
          peak = null;
        const add = (t, pre) => {
          const x = value(key, t, pre);
          const p = { t, pre, x };
          points.push(p);
          if (!Number.isFinite(x)) return;
          if (x < low) low = x;
          if (x > high) {
            high = x;
            peak = p;
          }
        };
        for (let t = 0; t <= run.n; t++) {
          if ((urinary.has(key) || key === 'voided') && samples.has(t)) add(t, true);
          add(t, false);
        }
        cache.set(key, { points, low, high, peak });
      }
      return cache.get(key);
    }
    function point(t, pre, beat, breath) {
      return {
        t,
        pre: !!pre && samples.has(t),
        beat,
        breath,
        tidal: run.data.tidal[t],
        volume: volume(t, pre),
      };
    }
    function read(key, t, pre, beat, breath, mark) {
      const at = point(t, pre, beat, breath);
      const event = samples.get(t);
      const pair = !!event && (urinary.has(key) || key === 'voided') && !mark;
      const start = kidney.has(key) && t > 0 ? 1 : 0;
      const ref = mark
        ? point(mark.t, mark.pre, mark.beat, mark.breath)
        : pair
          ? point(t, !at.pre, beat, breath)
          : point(start, false, beat, breath);
      const a = value(key, at.t, at.pre),
        b = value(key, ref.t, ref.pre);
      return {
        key,
        at,
        ref,
        event,
        pair,
        current: a,
        prior: b,
        delta: a == null || b == null ? null : a - b,
      };
    }
    return { run, samples, volume, value, series, read, point };
  }
  // Compare two poses at a single minute with the other oscillator held.
  // The LV trace uses the same fixed ejection fraction as the chest view.
  function cycle(part, run, now, ref) {
    const heart = part.layer === 6;
    if (!heart && part.layer !== 5) return null;
    const read = (p) => S.ChestView.read(run, p.t, p.breath, p.beat);
    const s = read(now),
      r = read(ref);
    const field = heart ? 'ventricle' : 'inspired';
    return {
      key: heart ? 'beat' : 'breath',
      phase: heart ? now.beat : now.breath,
      peak: heart ? S.Ventricle.peak : s.peak,
      current: s[field],
      prior: r[field],
      clipped: !heart && (Math.abs(s.inspired - s.shown) > 1e-6 || Math.abs(r.inspired - r.shown) > 1e-6),
    };
  }
  S.DepthSignals = Object.freeze({ source, description, channels, cycle });
})(globalThis.HWMStudio);
