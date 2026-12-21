/* Project two walking plans onto one day. Keep the shared clock,
 * profile, earlier actions and all events outside the edited slots.
 * The leg learner reads only speed. The full-body and Brno engines
 * each read their own supported channels from the same two plans. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    K = S.Breaks,
    P = S.ScenarioPrompt,
    R = S.WorldRollout;
  const ensure = (ok, message) => {
    if (!ok) throw new RangeError(message);
  };
  const levels = (e) => e.kind === 'walk' && !e.grade;
  const row = (e, assumed = []) => ({ ...e, assumed: [...assumed] });
  const walk = (at, amount, duration = 5) => row(D.makeEvent('walk', at, { amount, duration }));
  const lower =
    /^(?:보행\s*(?:학습|비교)|걷기\s*(?:학습|비교)|다리\s*온도(?:\s*비교)?|compare (?:walking|walks|paces)|pace (?:study|lab|comparison)|walking breaks)(?:[\s,:.?!]+|$)/iu;
  function request(text) {
    const source = text.trim();
    return lower.test(source) ? { text: source.replace(lower, '').trim(), source: text } : null;
  }
  function scope(run, assumptions, at) {
    ensure(Number.isInteger(at) && at >= 0 && at <= run.n && at < 1440, 'branch');
    const n = Math.min(K.maximum, 1440 - at);
    const kept = [],
      saved = [];
    for (const [i, e] of run.events.entries()) {
      const item = row(e, assumptions?.[i]);
      const end = e.at + e.duration,
        stop = at + n;
      if (!levels(e) || e.at >= stop || end <= at) {
        kept.push(item);
        continue;
      }
      // Retain the past of a walk in progress and any suffix beyond this
      // forecast. Splitting a level bout leaves its per-minute drive intact.
      const piece = (from, to, offset = 0) => ({
        ...item,
        at: from - offset,
        duration: to - from,
        assumed: item.assumed.filter((k) => k !== 'duration' || (from === e.at && to === end)),
      });
      if (e.at < at) kept.push(piece(e.at, at));
      saved.push(piece(Math.max(at, e.at), Math.min(stop, end), at));
      if (end > stop) kept.push(piece(stop, end));
    }
    const blocked = kept.filter((e) => D.events[e.kind].exercise && e.at < at + n && e.at + e.duration > at);
    return { run, at, n, start: (run.start + at) % 1440, kept, saved, blocked };
  }
  function parse(input, ctx) {
    const raw = input.trim();
    ensure(raw.length > 0 && raw.length <= P.MAX_LENGTH, 'prompt');
    if (/^(?:휴식|앉기|계속\s*앉기|쉬기|앉아서\s*쉬기|sit|sitting|seated rest|rest)[.!]?$/iu.test(raw)) return [];
    const repeat =
      /^(?:(\d{1,3})\s*분\s*(?:마다|간격(?:으로)?)|every\s+(\d{1,3})\s*min(?:ute)?s?\b)[,，\s]*/iu.exec(raw);
    const text = repeat ? raw.slice(repeat[0].length) : raw;
    const plan = P.parse(text, { start: ctx.start, height: ctx.run.person.height });
    ensure(plan.ok, plan.error || 'prompt');
    ensure(!plan.keep && !plan.view && plan.events.length && plan.events.every(levels), 'level');
    ensure(plan.start === ctx.start, 'window');
    let result = plan.events.map((e, i) => row(e, plan.assumptions[i]));
    if (repeat) {
      const gap = Number(repeat[1] || repeat[2]);
      ensure(result.length === 1 && result[0].at === 0 && gap > 0 && gap >= result[0].duration, 'repeat');
      const proto = result[0];
      result = [];
      for (let at = gap; at + proto.duration <= ctx.n; at += gap) {
        ensure(result.length < D.maxEvents, 'count');
        result.push({ ...proto, at, assumed: proto.assumed.slice() });
      }
      ensure(result.length, 'repeat');
    }
    K.trace(result, ctx.n);
    return result;
  }
  function prompts(text, ctx) {
    const pieces = text.split(/\s*(?:\bvs\.?(?=\s|$)|대비|↔|\|)\s*/iu);
    ensure(pieces.length <= 2, 'prompt');
    const tracks = pieces.map((line) => parse(line, ctx));
    if (tracks.length === 1) tracks.unshift([]);
    return tracks;
  }
  function schedules(ctx, tracks) {
    ensure(Array.isArray(tracks) && tracks.length === 2, 'branch');
    const arms = tracks.map((list) => {
      K.trace(list, ctx.n);
      const items = [...ctx.kept, ...list.map((e) => ({ ...e, at: ctx.at + e.at }))];
      return { events: D.check(items), assumptions: items.map(({ assumed }) => [...(assumed || [])]) };
    });
    const n = Math.max(ctx.at + ctx.n, ctx.run.n, D.span(...arms.map((a) => a.events)));
    return { arms, n };
  }
  function simulate(ctx, tracks) {
    const { arms, n } = schedules(ctx, tracks);
    const runs = arms.map((arm) => D.plan(ctx.run.person, arm.events, n, ctx.run.start));
    const [before, after] = runs,
      at = ctx.at;
    const { first, differences } = S.WorldSession.compare(before, after, at);
    const preview = { before, after, at, differences, first, assumptions: arms[1].assumptions };
    const motion = tracks.map((events) => D.plan(ctx.run.person, events, ctx.n, ctx.start));
    const physical = Array.from({ length: ctx.n + 1 }, (_, i) => after.data.hr[at + i] - before.data.hr[at + i]);
    const prediction = R.compare(before, at, { changed: after });
    // Both branches use precisely the same causal history. The network
    // reports one pair per complete five-minute bin through two hours.
    const capped = prediction.log.clipped.length + prediction.right.clipped.length > 0;
    const network =
      capped || prediction.outside
        ? []
        : [0, ...prediction.a.slice(0, Math.floor(ctx.n / 5)).map((v, i) => prediction.b[i][1] - v[1])];
    const [a, b] = tracks.map((w) => K.trace(w, ctx.n));
    return {
      tracks,
      sharedExercise: ctx.blocked.length > 0,
      n: ctx.n,
      preview,
      motion,
      physical,
      network,
      unchanged: first === null && a.every((v, i) => v === b[i]),
    };
  }
  function apply(pair, t, source) {
    ensure(Number.isInteger(t) && t >= 0 && t <= pair.n, 'time');
    ensure(!pair.unchanged, 'unchanged');
    return { preview: pair.preview, tick: pair.preview.at + t, key: 'hr', sequence: true, walking: true, source };
  }
  function file(pair, result) {
    const { preview, n, network, physical } = pair;
    const { method, target, paths, differences } = result;
    const rows = [
      [
        'minute_after_fork',
        'day_minute',
        'clock_minute',
        'training',
        'target',
        'shared_exercise',
        'a_kmh_previous_min',
        'b_kmh_previous_min',
        'physical_b_minus_a_bpm',
        'brno_b_minus_a_bpm',
        ...K.keys.flatMap((k) =>
          ['a_vs_still', 'b_vs_still', 'b_minus_a', 'study_mean_if_matched'].map(
            (v) => v + '_' + k + '_' + (k === 'hr' ? 'bpm' : k === 'calf' || k === 'thigh' ? 'celsius' : 'mmHg'),
          ),
        ),
      ],
    ];
    for (let i = 0; i <= n; i++) {
      rows.push([
        i,
        preview.at + i,
        (preview.before.start + preview.at + i) % 1440,
        method,
        target,
        +pair.sharedExercise,
        ...paths.map((p) => (i ? p.speed[i - 1] : null)),
        physical[i],
        network[i / 5] ?? null,
        ...K.keys.flatMap((k) => [
          ...paths.map((p) => p.series[k][i]),
          differences[k][i],
          K.observation(paths, k, target, i),
        ]),
      ]);
    }
    return (
      rows
        .map((row) => row.map((n) => (typeof n === 'number' ? +n.toFixed(7) : (n ?? ''))).join(','))
        .join('\r\n') + '\r\n'
    );
  }
  S.BreaksWorld = Object.freeze({ request, walk, scope, parse, prompts, schedules, simulate, apply, file });
})(globalThis.HWMStudio);
