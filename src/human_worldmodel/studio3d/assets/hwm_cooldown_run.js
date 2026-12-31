/* One motion and circulation clock for eight minutes of walking and
 * 110 s of observed recovery protocol. The skin, lungs and floor do not
 * get re-simulated when a pulse forecast changes. */
(function (S) {
  'use strict';
  const M = S.CooldownModel,
    D = S.Dynamics;
  const thresholds = [-480, -360, -180, 0, 120],
    durations = [2, 3, 3, 2],
    start = thresholds[0],
    end = 110;
  const check = (ok, msg) => {
    if (!ok) throw new RangeError(msg);
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const frac = (x) => x - Math.floor(x);
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (x) => x * x * (3 - 2 * x);
  const stepOf = (s) => (s < -360 ? 0 : s < -180 ? 1 : s < 0 ? 2 : 3);
  function workload(id, offset = 0) {
    const { speeds, grades } = M.protocol(id);
    return speeds.map((amount, j) =>
      D.makeEvent('walk', offset + (thresholds[j] - start) / 60, {
        amount,
        grade: grades[j],
        duration: durations[j],
      }),
    );
  }
  // The older public-studies panel rounded speeds to two decimals. Match
  // only that rounding and the exact settings, never a nearby arbitrary walk.
  function locate(run, minute) {
    let best = null,
      distance = Infinity;
    if (!run || !Number.isFinite(minute)) return null;
    const walks = run.events.filter((e) => e.kind === 'walk').sort((a, b) => a.at - b.at);
    for (let j = 0; j <= walks.length - 4; j++) {
      const at = walks[j].at;
      if (at + 10 > run.n) continue;
      const dist = Math.abs(at + 8 - minute);
      if (dist >= distance) continue;
      for (let id = 1; id <= 8; id++) {
        const tasks = workload(id, at);
        const same = tasks.every((e, k) => {
          const v = walks[j + k];
          return (
            e.at === v.at &&
            e.duration === v.duration &&
            e.grade === (v.grade ?? 0) &&
            (Math.abs(e.amount - v.amount) < 1e-8 || Number(e.amount.toFixed(2)) === v.amount)
          );
        });
        if (!same) continue;
        best = { id, at };
        distance = dist;
        break;
      }
    }
    return best;
  }
  function context(run, id, at = 0, source = 'profile') {
    const clock = S.CardioClock.compile(run);
    const zero = 60 * (at + 8);
    const get = (s) => clock.frame(zero + s);
    const profile = run.person;
    const seed = Object.freeze({
      R: profile.hr,
      RIDAGEYR: profile.age,
      CVDVOMAX: profile.fitness,
      CVDWHR: get(-360).hr,
      CVDS1HR: get(-180).hr,
      E: get(0).hr,
      P: run.data.sbp[at + 8],
    });
    const protocol = M.protocol(id);
    return Object.freeze({ id, source, at, zero, run, clock, get, seed, protocol });
  }
  function generated(person = {}, id = 4) {
    return context(D.plan(person, workload(id), 10), id);
  }
  function fromDay(run, minute) {
    const hit = locate(run, minute);
    return hit ? context(run, hit.id, hit.at, 'day') : null;
  }
  function group(id) {
    const info = S.CooldownData.groups[id];
    check(!!info, 'group');
    const x = info.means;
    const run = D.plan({ age: x.RIDAGEYR, fitness: x.CVDVOMAX, hr: x.R }, workload(id), 10);
    return context(run, id, 0, 'group');
  }
  function scenario(ctx) {
    // This is a public workload only, for the main day editor. A pressure,
    // profile, group outcome or local reading must never be carried into it.
    const events = workload(ctx.id);
    return { events, pinned: events.slice(0, 3).map((e) => ({ ...e })), cooldown: true, signal: 'hr' };
  }
  function reference(ctx, s) {
    const f = ctx.get(s);
    const at = ctx.zero / 60 + s / 60,
      i = Math.floor(at),
      q = ctx.run.data.sbp;
    return { ...f, sbp: mix(q[i], q[i + 1], at - i) };
  }
  function issue(ctx, values = null, mode = 'update') {
    check(ctx.source !== 'group', 'replay');
    const x = values == null ? ctx.seed : { ...ctx.seed, P: null, ...values };
    // An omitted P stays absent when entering observations.
    const a = M.issue(ctx.id, x, mode);
    return x.F != null || x.Q != null ? M.advance(a, x) : a;
  }
  function clock(ctx, state) {
    check(ctx.id === state.id && !!state.group === (ctx.source === 'group'), 'source');
    const x = state.row,
      early = state.early;
    const origin = ctx.get(0).beats;
    const paths = ['body', 'before', ...(state.after ? ['after'] : [])];
    const pressure = (f) => f?.sbp?.value ?? null;
    // The trapezoid integrates a linear ramp exactly, including any jump
    // at a measured timestamp. Do not smooth F backwards into the first leg.
    function sample(s, path = paths.at(-1)) {
      check(Number.isFinite(s) && s >= start && s <= end, 'seconds');
      check(paths.includes(path), 'path');
      const raw = reference(ctx, s);
      if (s < 0 || path === 'body') return { ...raw, elapsed: s, window: stepOf(s), adjusted: false };
      const visible = s >= 50 && path === 'after';
      const target = visible ? state.after : state.before;
      const f = early.hr.value,
        h = visible ? (x.F ?? f) : f;
      const q = pressure(early),
        b = visible ? (x.Q ?? q) : q;
      const hr = s < 50 ? mix(x.E, f, s / 50) : mix(h, target.hr.value, (s - 50) / 60);
      const sbp =
        x.P == null ? raw.sbp : s < 50 ? mix(x.P, q, s / 50) : mix(b, pressure(target), (s - 50) / 60);
      const beats = origin + (s < 50 ? s * (x.E + hr) : 50 * (x.E + f) + (s - 50) * (h + hr)) / 120;
      return {
        ...raw,
        hr,
        sbp,
        elapsed: s,
        window: 3,
        adjusted: visible,
        beat: frac(beats),
        beats,
        stroke: (1000 * raw.flow) / hr,
        o2Pulse: (raw.oxygen * ctx.run.person.mass) / hr,
      };
    }
    function ticks(s, path, span = 5) {
      check(Number.isFinite(span) && span > 0 && span <= 15, 'span');
      const limit = sample(s, path).beats;
      const first = Math.max(s - span, start);
      const list = [];
      for (let j = Math.floor(sample(first, path).beats) + 1; j <= limit; j++) {
        let a = first,
          b = s;
        for (let k = 0; k < 26; k++) {
          const t = (a + b) / 2;
          if (sample(t, path).beats < j) a = t;
          else b = t;
        }
        list.push((a + b) / 2);
      }
      return list;
    }
    return Object.freeze({ state, paths: Object.freeze(paths), sample, ticks });
  }
  function cuffFill(s) {
    // Scheduled cuff windows from the field manual. Only start/capture
    // times are known. Shape and deformation convey no pressure estimate.
    const d = s < 60 ? s - 10 : s - 70;
    if (d < 0 || d >= 40) return 0;
    return d < 7 ? smooth(d / 7) : 1 - smooth((d - 7) / 33);
  }

  // Motion is an independent reference matched to the programmed belt.
  // Carry bilateral phase across grade changes. Never restart at +50 s.
  function motion(ctx) {
    const { speeds, grades } = ctx.protocol;
    let distance = 0,
      steps = 0;
    const samples = speeds.map((v, j) => {
      const group = S.Incline.group(v, grades[j]);
      const stride = S.GaitRig.displayStride(group);
      const speed = group.speed / 3.6;
      const cadence = group.motion.cadence;
      const out = {
        group,
        cadence,
        stride,
        distance,
        steps,
        speed,
        setting: v,
        limited: group.incline.limited,
      };
      distance += speed * durations[j] * 60;
      steps += cadence * durations[j];
      return out;
    });
    function settings(s) {
      check(Number.isFinite(s) && s >= start && s <= end, 'seconds');
      const j = stepOf(s);
      const elapsed = s - thresholds[j];
      const row = samples[j],
        prev = j ? samples[j - 1] : null;
      const u = clamp(elapsed / 1.25, 0, 1);
      const angle = mix(prev?.group.incline.degrees ?? 0, row.group.incline.degrees, smooth(u));
      const steps = row.steps + (elapsed * row.cadence) / 60;
      const phase = 100 * frac(0.03 + steps / 2);
      return { j, u, angle, steps, phase, row, prev, travel: row.distance + row.speed * elapsed };
    }
    function pose(s) {
      const kin = settings(s);
      const { row, prev, phase, u, angle } = kin;
      const target = S.WorldStride.makePose(row, phase);
      const current = u === 1 || !prev ? target : S.WorldStride.makePose(prev, phase);
      const blend = S.StrideTransition.join(current, target, u);
      const result = S.ReachRig.walk(S.Incline.tilt(blend, angle));
      return { ...kin, pose: result };
    }
    return Object.freeze({ samples, settings, pose });
  }
  // Export the issued estimates and revealed outcomes separately. No synthetic
  // intermediate frame, identifier, free text or unrevealed outcome is a label.
  function csv(session, rule = 'fixed', joint = null) {
    const source = session.group ? 'published_group_mean' : 'local_example';
    const bands = M.ranges(session, rule, joint);
    const out = [
      [
        'source',
        'protocol',
        'paired_n',
        'issue_s',
        'target_s',
        'signal',
        'units',
        'method',
        'forecast',
        'low',
        'high',
        'observation',
        'error',
        'individual_mae',
        'range',
      ],
    ];
    for (const [key, pre, at] of [
      ['early', 0, 50],
      ['before', 0, 110],
      ['after', 50, 110],
    ]) {
      const row = session[key];
      if (!row) continue;
      for (const k of ['hr', 'sbp']) {
        const p = row[k];
        if (!p || (key === 'after' && p === session.before[k])) continue;
        const v = at === 50 ? session.row[k === 'hr' ? 'F' : 'Q'] : session.answer?.[k === 'hr' ? 'Y' : 'Z'];
        const range = bands?.[key]?.[k] ?? [];
        const method = !bands
          ? ''
          : key === 'after' && joint
            ? joint
            : k === 'hr' && M.modes.includes(p.key)
              ? rule
              : 'fixed';
        const n = (x) => (x == null ? '' : x.toFixed(6));
        out.push([
          source,
          session.id,
          session.group || '',
          pre,
          at,
          k,
          k === 'hr' ? 'bpm' : 'mmHg',
          p.key,
          n(p.value),
          n(range[0]),
          n(range[1]),
          n(v),
          n(v == null ? null : p.value - v),
          n(v == null ? null : p.mae),
          method,
        ]);
      }
    }
    return out.map((a) => a.join(',')).join('\r\n') + '\r\n';
  }
  S.CooldownRun = Object.freeze({
    start,
    end,
    thresholds,
    durations,
    workload,
    stepOf,
    locate,
    generated,
    fromDay,
    group,
    scenario,
    reference,
    issue,
    clock,
    cuffFill,
    motion,
    csv,
  });
})(globalThis.HWMStudio);
