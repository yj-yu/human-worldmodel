/* The parser supplies events, never predictions. “Ago” anchors the start of
 * a report at body minute zero. “Now” separates the last measured bin from
 * a prospective plan. In journal mode all times are relative to receipt. */
(function (S) {
  'use strict';
  const D = S.Dynamics;
  const check = (ok, key) => {
    if (!ok) throw new RangeError(key);
  };
  const prefix = /^(?:상태\s*갱신|시간\s*기록|시계열\s*예측|live\s+timeline|update\s+state)(?:[,\s:|]+|$)/iu;
  const training = /^(?:모델\s*실험|활동\s*시각\s*비교|compare\s+models|motion\s+timing)(?:[,\s:|]+|$)/iu;
  function request(raw) {
    if (typeof raw !== 'string' || raw.length > S.ScenarioPrompt.MAX_LENGTH) return null;
    const s = raw.normalize('NFKC').trim();
    if (training.test(s)) return { text: s.replace(training, ''), training: true };
    return prefix.test(s) ? { text: s.replace(prefix, '') } : null;
  }
  const clean = (s) => s.replace(/^[,，.;:\s|]+|[,，.;:\s|]+$/gu, '');
  const ago =
    /^(?:(\d{1,4})\s*(분|시간)\s*전(?:에)?|한\s*시간\s*전(?:에)?|(\d{1,4})\s*(min(?:ute)?s?|hours?|hrs?)\s+ago\b|(?:an|one)\s+hour\s+ago\b)/iu;
  const now = /(?:지금(?:은|부터|의)?|현재(?:는)?|\bnow\b|\bcurrently\b)/iu;
  function split(raw) {
    check(typeof raw === 'string' && raw.trim().length && raw.length <= S.ScenarioPrompt.MAX_LENGTH, 'text');
    let text = clean(request(raw)?.text ?? raw.normalize('NFKC'));
    const hit = ago.exec(text);
    let delay = null;
    if (hit) {
      delay = hit[1]
        ? +hit[1] * (hit[2] === '시간' ? 60 : 1)
        : hit[3]
          ? +hit[3] * (/^h/i.test(hit[4]) ? 60 : 1)
          : 60;
      check(delay > 0 && delay <= 1440, 'delay');
      text = clean(text.slice(hit[0].length));
    }
    const mid = now.exec(text);
    let past = mid ? clean(text.slice(0, mid.index)) : delay == null ? '' : text;
    let rest = mid ? clean(text.slice(mid.index + mid[0].length)) : delay == null ? text : '';
    check(!now.test(rest), 'oneNow');
    // “혈당은 112야” is a number at the chosen boundary. Keep glucose
    // separate from laboratory, urine, capillary and post-meal qualifiers.
    rest = rest
      .replace(/(혈당|맥박|심박수?|포도당)(?:은|는|이|가)\s*(?=\d)/gu, '$1 ')
      .replace(/(\d)(?:야|이야|이에요|입니다|이었어)(?=[\s,]|$)/gu, '$1')
      .replace(/(\d)(?:이고|이고요)(?=[\s,]|$)/gu, '$1 ');
    if (past) past = clean(past.replace(/(?:,\s*)?(?:그리고|\band)$/iu, ''));
    const { values, rest: future } = rest ? S.WristWorld.assumptions(rest) : { values: [null, null], rest: '' };
    check(
      values.slice(2).every((x) => x == null),
      'sensor',
    );
    check(
      !/(?:혈당|맥박|심박|포도당|\bcgm\b|\bglucose\b|\bpulse\b|heart rate)\s*(?:[은는이가]\s*)?\d/iu.test(
        past + ' ' + future,
      ),
      'sensor',
    );
    check(past || future || values.some((x) => x != null), 'text');
    return { delay, past, future: clean(future), readings: values.slice(0, 2), explicit: !!mid };
  }
  const correction =
    /^(?:(?:방금|아까|앞의|마지막)\s*)?(?:(걷기|산책|달리기|러닝|자전거|사이클|근력\s*운동)(?:은|는|를|을)?\s*)?(\d{1,3})\s*분\s*만(?:\s*(?:걷고|걸었어|뛰고|뛰었어|타고|했어|하고|걷기|운동|멈췄어|중단|으로\s*수정))*$/u;
  const english =
    /^(?:actually[,\s]+)?(?:only\s+)?(walk(?:ed)?|ran|run|cycled?|lifted|worked out)?\s*(?:for\s+)?(?:only\s+)?(\d{1,3})\s*min(?:ute)?s?\s*(?:only|and stopped)?$/iu;
  function revise(text) {
    const s = clean(text),
      m = correction.exec(s) || (/only|stopped/iu.test(s) && english.exec(s));
    if (!m) return null;
    const label = m[1] || s.replace(/\d+\s*분\s*만/u, '');
    const kind = /걷|걸|산책|walk/iu.test(label)
      ? 'walk'
      : /달리|러닝|뛰|run|ran/iu.test(label)
        ? 'run'
        : /자전거|사이클|타고|cycl/iu.test(label)
          ? 'cycle'
          : /근력|lift/iu.test(label)
            ? 'strength'
            : null;
    return { kind, duration: +m[2] };
  }
  // If a correction follows full clauses in a single sentence, revise the
  // identified bout in place before appending the next events.
  function corrected(raw) {
    const chunks = raw.split(/(?:[.;,]\s*|\s+그리고\s+)/u);
    const last = chunks.length > 1 ? revise(chunks.at(-1)) : null;
    return last ? { line: clean(chunks.slice(0, -1).join(', ')), edit: last } : { line: raw, edit: null };
  }
  const motion = Object.freeze({
    walk: 'walk',
    run: 'run',
    cycle: 'cycle',
    ergometer: 'cycle',
    lift: 'strength',
    wash: 'other',
    dishes: 'other',
    cook: 'other',
    asleep: 'sleep',
    sleep: 'sleep',
  });
  function edit(rows, fix, latest = Infinity) {
    const j = rows.findLastIndex(
      ({ e }) => D.events[e.kind].exercise && e.at <= latest && (!fix.kind || motion[e.kind] === fix.kind),
    );
    check(j >= 0 && fix.duration > 0, 'correction');
    rows[j] = {
      e: { ...rows[j].e, duration: fix.duration },
      notes: rows[j].notes.filter((k) => k !== 'duration'),
    };
  }
  function project(e, base) {
    const start = e.at + base;
    if (e.kind === 'meal')
      return { start, duration: e.duration ?? 15, carbs: e.amount, fat: e.fat ?? 0, protein: e.protein ?? 0 };
    if (e.kind === 'sleep') {
      // Prior sleep ends at wake time, which may predate the entire history window.
      const end = Math.max(0, base - (e.awake ?? 0));
      const duration = Math.min(end, 60 * e.amount);
      return duration ? { start: end - duration, duration, kind: 'sleep' } : null;
    }
    if (Object.hasOwn(motion, e.kind)) return { start, duration: e.duration, kind: motion[e.kind] };
    return null;
  }
  function rowsOf(run, assumed) {
    return run.events.map((e, i) => ({ e: { ...e }, notes: [...(assumed?.[i] || [])] }));
  }
  async function read(text, analyze, start, after, height) {
    if (!text) return { rows: [], start, suggested: false };
    const { line, edit: fix } = corrected(text);
    const plan = await analyze(line, { start, after, height });
    check(plan.ok, plan.error || 'text');
    check(!plan.keep && plan.events?.length, 'actions');
    const rows = rowsOf(plan, plan.assumptions);
    if (fix) edit(rows, fix);
    return { rows, start: plan.start, suggested: !!plan.suggested };
  }
  async function body(raw, run, assumed, clock, analyze) {
    const { past, future, delay, readings, explicit } = split(raw);
    const height = run.person.height;
    const fix = revise(past || future);
    if (fix) {
      check(!delay && !(past && future), 'correction');
      const rows = rowsOf(run, assumed);
      edit(rows, fix, clock);
      return { rows, clock, readings, start: run.start, revision: true };
    }
    if (!past && !future) return { rows: rowsOf(run, assumed), start: run.start, clock, readings, sensors: true };
    const a = await read(past, analyze, run.start, 0, height);
    const end = Math.max(0, ...a.rows.map(({ e }) => e.at + (e.duration ?? 0)));
    const at = delay ?? (explicit ? end : 0);
    check(!delay || a.rows.length, 'actions');
    const b = await read(future, analyze, a.start, at, height);
    check(!a.rows.length || a.start === b.start, 'time');
    const rows = [...a.rows, ...b.rows];
    const first = rows.find(({ e }) => e.kind === 'meal') || rows.find(({ e }) => e.kind !== 'sleep');
    const anchor = explicit || delay || readings.some((x) => x !== null) ? at : (first?.e.at ?? 0) + 30;
    return {
      rows,
      clock: Math.min(1440, anchor),
      start: b.start,
      readings,
      suggested: a.suggested || b.suggested,
    };
  }
  S.TimelineLanguage = Object.freeze({ request, split, revise, motion, edit, project, rowsOf, read, body, check });
})(globalThis.HWMStudio);
