/* Compare weights or change only the coming movement schedule. No
 * observations or previous predictions are written during preview. */
(function (S) {
  'use strict';
  const D = S.Dynamics;
  const choices = Object.freeze(['models', 'delay10', 'reverse', 'withheld']);
  // Reflect the occupied portion of each activity, including a partial
  // first or last bin. Midpoint reflection preserves the occupancy vector
  // reversed on the five-minute grid. Food and environmental inputs stay put.
  function rearrange(events, now, minutes, policy) {
    const end = now + minutes;
    if (!choices.includes(policy)) throw new RangeError('motion');
    if (policy === 'models' || policy === 'withheld') return events;
    const updated = [];
    for (const e of events) {
      const first = e.at,
        last = first + e.duration;
      if (!D.events[e.kind].exercise || first >= end || last <= now) {
        updated.push(e);
        continue;
      }
      const chunks = [];
      function add(a, b) {
        if (b <= a) return;
        const prev = chunks.at(-1);
        if (prev && prev.at + prev.duration === a) prev.duration += b - a;
        else chunks.push({ ...e, at: a, duration: b - a });
      }
      add(first, now);
      const left = Math.max(first, now),
        right = Math.min(last, end);
      if (policy === 'delay10') add(left + 10, Math.min(end, right + 10));
      else add(now + end - right, now + end - left);
      add(end, last);
      updated.push(...chunks);
    }
    return updated;
  }
  function shifted(run, now, minutes, policy) {
    const events = rearrange(run.events, now, minutes, policy);
    if (events === run.events) return run;
    if (now + minutes > run.n) throw new RangeError('time');
    return D.plan(run.person, events, run.n, run.start);
  }
  // A pinned local model and the public model always share the same agenda
  // when comparing weights. Timing changes compare a single model to itself.
  function compare(stream, model, policy, minutes, useLocal) {
    if (!choices.includes(policy)) throw new RangeError('motion');
    const both = policy === 'models';
    const aModel = !both && useLocal ? model : null;
    if ((both || useLocal) && !model) throw new RangeError('model');
    const a = stream.project(minutes, { model: aModel });
    const b = stream.project(minutes, { model: both ? model : aModel, motion: both ? 'plan' : policy });
    return { a, b, policy, minutes, modelA: aModel, modelB: both ? model : aModel };
  }
  function motionRows(stream, policy, minutes) {
    const inputs = Array.from({ length: minutes / 5 }, () => Array(6).fill(0));
    const kinds = S.Timeline.activities;
    for (const e of stream.actions.values()) {
      if (!e.kind) continue;
      const j = kinds.indexOf(e.kind);
      for (const [i, row] of inputs.entries()) {
        const at = stream.time + i * 5;
        const overlap = Math.max(0, Math.min(at + 5, e.start + e.duration) - Math.max(at, e.start));
        row[j] = Math.min(1, row[j] + overlap / 5);
      }
    }
    const other = inputs.map((v, i) => {
      if (policy === 'withheld') return null;
      if (policy === 'reverse') return inputs[inputs.length - 1 - i];
      if (policy === 'delay10') return inputs[i - 2] ?? Array(6).fill(0);
      return v;
    });
    return stream.diary[1] ? [inputs, other] : [inputs.map(() => null), other.map(() => null)];
  }
  function csv(view) {
    const {
      pair: { a, b, policy },
      stream,
      source,
      clock,
    } = view;
    const cols = [
      'row',
      'minute_from_issue',
      'source',
      'simulated_prefix',
      'motion',
      'model_sha256',
      'model_source',
      'glucose_mg_dl',
      'glucose_half_width',
      'pulse_bpm',
      'pulse_half_width',
      'motion_known',
      ...S.Timeline.activities,
    ];
    const lines = [cols.join(',')];
    const path = motionRows(stream, policy, a.points.length * 5);
    for (const [index, r] of [a, b].entries()) {
      const label = (index ? view.pair.modelB : view.pair.modelA)?.source || 'public';
      for (const [i, p] of r.points.entries()) {
        const input = path[index][i];
        lines.push(
          [
            index ? 'B' : 'A',
            p.end - clock,
            source,
            Number(stream.simulatedThrough > 0),
            index && policy !== 'models' ? policy : 'plan',
            r.model,
            label,
            p.glucose,
            p.glucose_radius,
            p.pulse,
            p.pulse_radius,
            Number(input != null),
            ...(input || Array(6).fill('')),
          ].join(','),
        );
      }
    }
    return lines.join('\r\n') + '\r\n';
  }
  S.TimelineCompare = Object.freeze({ choices, rearrange, shifted, compare, motionRows, csv });
})(globalThis.HWMStudio);
