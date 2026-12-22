/* Turn the existing local grammar (or a reviewed language-pack proposal)
 * into visits. No simulation result is part of the instruction. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    M = S.HomeMap;
  const targets = {
    meal: 'table',
    coffee: 'coffee',
    water: 'sink',
    ergometer: 'bike',
    stress: 'desk',
    void: 'toilet',
    rest: 'sofa',
  };
  const error = (reason) => {
    throw new RangeError(reason);
  };
  function link(text) {
    const match =
      /^(?:우리\s*집|집으로|집\s*둘러보기|집에서|집|가상\s*집|at home|home|apartment)(?:[\s,.:]+|$)/iu.exec(
        text.trim(),
      );
    if (!match) return null;
    return { request: text.trim().slice(match[0].length).trim() };
  }
  function destination(text) {
    const s = text
      .toLowerCase()
      .replace(/^(?:(?:walk|go|move)\s+to\s+(?:the\s+)?)/u, '')
      .replace(/\s*(?:으로|로|에)?\s*(?:가자|이동|가\s*줘|가기|가)?[.!? ]*$/u, '');
    const names = {
      주방: 'sink',
      부엌: 'sink',
      거실: 'sofa',
      침실: 'bed',
      욕실: 'toilet',
      커피머신: 'coffee',
      kitchen: 'sink',
      bedroom: 'bed',
      bathroom: 'toilet',
      'living room': 'sofa',
      자전거: 'bike',
    };
    if (Object.hasOwn(names, s)) return names[s];
    return Object.keys(M.stations).find((k) => M.stations[k][2].some((v) => v.toLowerCase() === s));
  }
  function rest(raw) {
    const text = S.ScenarioPrompt.normalize(raw)
      .replace(/^(책상(?:에서|에)?\s*.*?)(?:작업하기|일하기|작업하고|일하고|작업|업무)[.!? ]*$/u, '$1휴식')
      .replace(/(쉬고|앉아|앉기|앉고|앉아\s*있기|잠깐\s*쉬기|휴식하고|휴식하기)[.!? ]*$/u, '휴식');
    const ko =
      /^(?:(소파|침대|책상)(?:에서|에)?\s*)?(?:(\d+)\s*(분|시간)\s*(?:동안\s*)?)?(?:쉬기|쉬자|쉬어|쉬고\s*싶어|휴식|기다리기|기다려|누워\s*있기)[.!? ]*$/u.exec(
        text,
      );
    const en =
      /^(?:rest|wait|relax)(?:\s+(?:for\s+)?(\d+)\s*(min(?:ute)?s?|hours?|h))?(?:\s+(?:on|at|in)\s+(?:the\s+)?(sofa|bed|desk))?[.!? ]*$/iu.exec(
        text,
      );
    if (!ko && !en) return null;
    const n = ko ? ko[2] : en[1],
      unit = ko ? ko[3] : en[2];
    const duration = n == null ? 15 : Number(n) * (unit && /^(시간|h)/i.test(unit) ? 60 : 1);
    return { id: destination(ko ? ko[1] || '소파' : en[3] || 'sofa'), input: { kind: 'rest', duration } };
  }
  function compile(day, result) {
    if (!result?.ok) error(result?.error || 'unknown');
    if (result.keep || !result.events?.length || result.start !== (day.start + day.at) % 1440) error('homeTime');
    const jobs = [];
    let probe = day;
    function add(id, input) {
      probe = H.use(probe, M.stations[id][0], id, input);
      jobs.push({ id, input });
    }
    let lastPulse = null;
    for (const event of result.events) {
      const { at, ...action } = event;
      if (!Object.hasOwn(targets, action.kind)) error('homeEvent');
      let wait = day.at + at - probe.at;
      // Untimed pulses in the body grammar share a timestamp. At home each
      // visit occupies at least one minute, with ties in instruction order.
      if (wait < 0 && lastPulse === at) wait = 0;
      if (wait < 0) error('homeTime');
      while (wait > 0) {
        const duration = Math.min(240, wait);
        add('sofa', { kind: 'rest', duration });
        wait -= duration;
      }
      add(targets[action.kind], action);
      lastPulse = action.duration ? null : at;
    }
    if (Number.isInteger(result.inspect)) {
      let extra = day.at + result.inspect - probe.at;
      while (extra > 0) {
        const duration = Math.min(240, extra);
        add('sofa', { kind: 'rest', duration });
        extra -= duration;
      }
    }
    if (jobs.length > 24) error('count');
    return { jobs, suggested: !!result.suggested };
  }
  // Split only at an explicit pause or destination. Let the quantity
  // grammar bind other conjunctions, durations and delays as one instruction.
  function clauses(text) {
    const slices = text
      .split(
        /(?<=먹고|마시고|한 다음|앉고|쉬고|타고|휴식하고|작업하고|일하고)\s*|(?:\s*[,，;]\s*|\s*그리고\s*|\s+(?:and(?: then)?|then)\s+)/iu,
      )
      .map((s) => s.trim())
      .filter(Boolean);
    const parts = [];
    let phrases = [];
    function flush() {
      if (phrases.length) parts.push({ text: phrases.join(', ') });
      phrases = [];
    }
    for (const s of slices) {
      const pause = rest(s);
      if (pause) {
        flush();
        parts.push({ pause });
      } else phrases.push(s);
    }
    flush();
    return parts.some((p) => p.pause) ? parts : [{ text }];
  }
  function ending(text) {
    // "Go to" opens the controls without inferring that someone eats, works
    // under stress or voids just by visiting the room.
    const m =
      /(?:^|\s+|[,，])((?:주방|부엌|식탁|냉장고|침실|침대|소파|거실|화장실|욕실|책상|실내 자전거|싱크대|커피 머신)\s*(?:으로|로|에)?\s*(?:가자|이동|가\s*줘|가기|가)|(?:go|move|walk)\s+to\s+(?:the\s+)?[a-z ]+)[.?! ]*$/iu.exec(
        text,
      );
    if (!m || !m.index) return null;
    const id = destination(m[1]);
    if (!id) return null;
    let rest = text
      .slice(0, m.index)
      .trim()
      .replace(/(?:[,，]|그리고|\band(?: then)?|\bthen)\s*$/iu, '')
      .trim();
    if (/(?:후에?|뒤에?)$/u.test(rest)) rest += ' 휴식';
    return { text: rest, id };
  }
  function location(text) {
    const ko = /^(냉장고|식탁|싱크대|주방|부엌|커피\s*머신)(?:에서|로\s*가서|에\s*가서)\s*/u.exec(text);
    const en = /\s+(?:at|from)\s+(?:the\s+)?(fridge|table|sink|kitchen)$/iu.exec(text);
    const source = ko || en;
    if (!source) return { text };
    return { text: text.replace(source[0], '').trim(), id: destination(source[1].replace(/\s+/gu, '')) };
  }
  async function read(raw, day, analyze) {
    const text = raw.normalize('NFKC').trim();
    if (!text) error('empty');
    if (text.length > S.ScenarioPrompt.MAX_LENGTH) error('long');
    const id = destination(text);
    if (id) return { id };
    const tail = ending(text);
    const parts = clauses(tail ? tail.text : text);
    if (!parts.length || parts.length > 24) error('count');
    const jobs = [];
    let cursor = day,
      suggested = false;
    for (const { text: line, pause } of parts) {
      let items;
      if (pause) items = [pause];
      else {
        // In a reviewed home route the stand-alone noun after an explicit
        // rest means a void. Leave destination names and measurement queries alone.
        const source = location(/^소변[.!]?$/u.test(line) ? '배뇨' : line);
        const result = await analyze(source.text, {
          start: (cursor.start + cursor.at) % 1440,
          height: day.person.height,
        });
        const list = compile(cursor, result);
        suggested ||= list.suggested;
        items = list.jobs;
        if (source.id) {
          const first = items.find((j) => j.input.kind !== 'rest');
          if (!first) error('homeEvent');
          if (source.id === 'sink' && /^(?:주방|부엌)|\bkitchen$/iu.test(line) && first.input.kind === 'meal')
            first.id = 'table';
          else first.id = source.id;
        }
      }
      for (const item of items) {
        if (jobs.length >= 24) error('count');
        cursor = H.use(cursor, M.stations[item.id][0], item.id, item.input);
        jobs.push(item);
      }
    }
    if (tail) jobs.push({ id: tail.id, visit: true });
    return { jobs, suggested };
  }
  S.HomeIntent = Object.freeze({ link, destination, compile, read });
})(globalThis);
