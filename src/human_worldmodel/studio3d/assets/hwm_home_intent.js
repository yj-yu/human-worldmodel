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
  function rest(text) {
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
    for (const event of result.events) {
      const { at, ...action } = event;
      if (!Object.hasOwn(targets, action.kind)) error('homeEvent');
      let wait = day.at + at - probe.at;
      if (wait < 0) error('homeTime');
      while (wait > 0) {
        const duration = Math.min(240, wait);
        add('sofa', { kind: 'rest', duration });
        wait -= duration;
      }
      add(targets[action.kind], action);
    }
    if (jobs.length > 24) error('count');
    return { jobs, suggested: !!result.suggested };
  }
  async function read(raw, day, analyze) {
    const text = raw.normalize('NFKC').trim();
    if (!text) error('empty');
    if (text.length > S.ScenarioPrompt.MAX_LENGTH) error('long');
    const id = destination(text);
    if (id) return { id };
    const pause = rest(text);
    if (pause) {
      H.use(day, M.stations[pause.id][0], pause.id, pause.input);
      return { jobs: [pause] };
    }
    return compile(day, await analyze(text, { start: (day.start + day.at) % 1440, height: day.person.height }));
  }
  S.HomeIntent = Object.freeze({ link, destination, compile, read });
})(globalThis);
