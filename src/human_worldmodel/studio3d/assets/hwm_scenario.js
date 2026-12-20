/* A portable, data-only plan. No patient file, text prompt, observations,
 * generated values, camera tracks, URLs or executable content. Re-solving
 * with a different simulator release can change the results.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics;
  const format = 'human-worldmodel/scenario',
    version = 1,
    maxBytes = 32000;
  const labels = ['gi', 'portion', 'amount', 'duration'];
  const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const valid = (ok, message = 'format') => {
    if (!ok) throw new RangeError(message);
  };
  const integer = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  // Compare with bounded, normalized solver output. Reject ignored fields,
  // implicit type conversions, extra nested objects and omitted quantities.
  function same(input, canonical) {
    if (Array.isArray(canonical))
      return (
        Array.isArray(input) &&
        input.length === canonical.length &&
        canonical.every((value, i) => same(input[i], value))
      );
    if (!record(canonical)) return input === canonical;
    return (
      record(input) &&
      Object.keys(input).length === Object.keys(canonical).length &&
      Object.keys(canonical).every((k) => Object.hasOwn(input, k) && same(input[k], canonical[k]))
    );
  }
  function events(list) {
    valid(Array.isArray(list) && list.length <= D.maxEvents);
    valid(list.every((e) => record(e) && typeof e.kind === 'string'));
    const result = D.check(list);
    valid(result.every((e, i) => same(list[i], e)));
    return result;
  }
  function profile(value) {
    valid(record(value));
    const p = D.personOf(value);
    valid(same(value, p));
    return p;
  }
  function parse(text) {
    valid(typeof text === 'string' && text.length <= maxBytes, 'size');
    const data = JSON.parse(text);
    valid(record(data) && data.format === format);
    valid(data.version === version, 'version');
    const { start, minute, metric, shortRun, horizon, paired, delta, singleDelta } = data;
    valid(integer(start, 0, 1439) && integer(horizon, 0, 1440) && horizon % 60 === 0);
    valid([shortRun, paired, delta, singleDelta].every((v) => typeof v === 'boolean'));
    valid(typeof metric === 'string' && Object.hasOwn(D.metrics, metric));
    const current = events(data.events);
    const reference = data.reference === null ? null : events(data.reference);
    const lists = [current, reference || []];
    if (shortRun)
      valid(lists.flat().every((e) => ['walk', 'ergometer'].includes(e.kind) && e.at + e.duration <= 10));
    valid(integer(minute, 0, shortRun ? 18 : Math.max(horizon, D.span(...lists))));
    const guesses = data.assumptions;
    valid(Array.isArray(guesses) && guesses.length === current.length);
    valid(
      guesses.every(
        (row) =>
          Array.isArray(row) &&
          row.length <= labels.length &&
          new Set(row).size === row.length &&
          row.every((k) => labels.includes(k)),
      ),
    );
    const plan = {
      format,
      version,
      start,
      minute,
      metric,
      shortRun,
      horizon,
      paired,
      delta,
      singleDelta,
      events: current,
      assumptions: guesses,
      reference,
    };
    if (Object.hasOwn(data, 'person')) {
      plan.person = profile(data.person);
      if (Object.hasOwn(data, 'referencePerson')) {
        valid(reference === null);
        plan.referencePerson = profile(data.referencePerson);
      }
    }
    valid(Object.keys(data).every((k) => Object.hasOwn(plan, k)));
    return plan;
  }
  function serialize(st, profiles = false) {
    const { start, minute, metric, shortRun, horizon } = st;
    const omitPair = st.referencePerson && !profiles;
    const singleDelta = st.pair ? (st.deltaBeforePair ?? st.delta) : st.delta;
    const plan = {
      format,
      version,
      start,
      minute,
      metric,
      shortRun,
      horizon,
      paired: !omitPair && st.pair,
      delta: omitPair ? singleDelta : st.delta,
      singleDelta,
      events: D.check(st.events),
      assumptions: st.events.map((_, i) => st.assumed[i] || []),
      reference: st.pinned ? D.check(st.pinned) : null,
    };
    if (profiles) {
      plan.person = D.personOf(st.person);
      if (st.referencePerson) plan.referencePerson = D.personOf(st.referencePerson);
    }
    const pretty = JSON.stringify(plan, null, 2) + '\n';
    // A full pair may contain 32 meals with multiple ingredients.
    const output = pretty.length > maxBytes ? JSON.stringify(plan) + '\n' : pretty;
    parse(output);
    return output;
  }
  // All model flags and manual calibration values belong to the profile.
  // On a schedule-only import retain the recipient's profile, clear any
  // old profile comparison, and use only the file's event reference.
  function settings(data, person, profiles = false) {
    const use = profiles && !!data.person;
    const pair = data.paired && (!data.referencePerson || use);
    return {
      events: data.events,
      assumed: data.assumptions,
      pinned: data.reference,
      start: data.start,
      minute: data.minute,
      metric: data.metric,
      horizon: data.horizon,
      shortRun: data.shortRun,
      pair,
      delta: pair ? data.delta : data.singleDelta,
      deltaBeforePair: data.singleDelta,
      person: use ? data.person : person,
      referencePerson: (use && data.referencePerson) || null,
    };
  }
  S.ScenarioFile = Object.freeze({ serialize, parse, settings, maxBytes });
})(globalThis);
