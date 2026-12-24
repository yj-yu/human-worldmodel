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
    asleep: 'bed',
    wash: 'basin',
    dishes: 'sink',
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
  function toBalcony(day, explicit = false) {
    const visit = { id: 'balcony', visit: true };
    if (day.opening >= M.balcony.min) return [visit];
    if (explicit) error('balconyNarrow');
    return [{ id: 'window', input: { kind: 'window', opening: 100 } }, visit];
  }
  function destination(text) {
    if (
      /^(?:(?:거실\s*)?(?:발코니|베란다)(?:로|에)?\s*(?:걸어\s*)?(?:나가(?:기|자|\s*줘)?|가(?:기|자|\s*줘)?|이동)?|(?:(?:go|step|move|walk)(?:\s+out)?\s+(?:to|onto)\s+(?:the\s+)?)?balcony)[.!? ]*$/iu.test(
        text,
      )
    )
      return 'balcony';
    if (
      /^(?:냉장고(?:를)?\s*(?:문\s*)?(?:열기|열어(?:\s*줘)?)|open\s+(?:the\s+)?(?:fridge|refrigerator))[.!? ]*$/iu.test(
        text,
      )
    )
      return 'fridge';
    const s = text
      .toLowerCase()
      .replace(/^(?:(?:walk|go|move)\s+to\s+(?:the\s+)?)/u, '')
      .replace(/\s*(?:앞\s*)?(?:으로|로|에)?\s*(?:걸어\s*)?(?:가자|이동|가\s*줘|가기|가)?[.!? ]*$/u, '');
    const names = {
      창문: 'window',
      거실창: 'window',
      '거실 창문': 'window',
      'living room window': 'window',
      주방: 'sink',
      냄비: 'hob',
      가열대: 'hob',
      조리대: 'hob',
      stove: 'hob',
      pot: 'hob',
      'induction hob': 'hob',
      부엌: 'sink',
      거실: 'sofa',
      쇼파: 'sofa',
      couch: 'sofa',
      침실: 'bed',
      욕실: 'toilet',
      커피머신: 'coffee',
      kitchen: 'sink',
      bedroom: 'bed',
      bathroom: 'toilet',
      washbasin: 'basin',
      'bathroom sink': 'basin',
      'living room': 'sofa',
      자전거: 'bike',
    };
    if (Object.hasOwn(names, s)) return names[s];
    return Object.keys(M.stations).find((k) => M.stations[k][2].some((v) => v.toLowerCase() === s));
  }
  // A prospective sleep interval at home has its own duration. Never
  // rewrite "I slept" or last night's history into a new bed visit.
  function sleepVisit(line) {
    const text = S.ScenarioPrompt.normalize(line)
      .toLowerCase()
      .replace(/[.! ]+$/u, '')
      .replace(/^(?:지금부터|오늘은?|이제)\s*/u, '')
      .replace(/^(?:침대|침실)(?:에서|에)?\s*/u, '')
      .replace(/\s+in (?:the )?bed$/u, '');
    const ko =
      /^(.*?)(?:\s*동안)?\s*(?:(?:낮잠|잠)을?\s*)?(?:자고|자기|자자|자고\s*싶어|잘래|수면|낮잠|잠들기|취침)$/u.exec(
        text,
      );
    const en = /^(?:sleep|nap|take a nap)(?:\s+(?:for\s+)?(.+))?$/u.exec(text);
    const before = /^(?:take a )?(\d+(?:\.\d+)?\s*(?:hours?|h|min(?:ute)?s?))\s+(?:nap|sleep)$/u.exec(text);
    const prefixed = /^(?:낮잠|잠|수면|취침)을?\s*(\d.+)$/u.exec(text);
    if (!ko && !en && !before && !prefixed) return null;
    const raw = (ko?.[1] || prefixed?.[1] || en?.[1] || before?.[1] || '')
      .replace(/^(?:잠|낮잠)을?\s*/u, '')
      .trim();
    const span = /^(?:(\d+(?:\.\d+)?)\s*(?:시간|hours?|h)\s*)?(?:(\d+)\s*(?:분|min(?:ute)?s?))?$/u.exec(raw);
    if (!span) return null;
    const duration = raw ? Number(span[1] || 0) * 60 + Number(span[2] || 0) : 30;
    if (!Number.isInteger(duration) || duration < 1 || duration > S.Dynamics.maxDuration('asleep'))
      error('sleepLength');
    return { id: 'bed', input: { kind: 'asleep', duration } };
  }
  // A separate visit makes washing schedulable on either side of any
  // activity. A destination alone still opens the form on arrival.
  function washing(raw) {
    const s = S.ScenarioPrompt.normalize(raw)
      .replace(/[.! ]+$/, '')
      .replace(/^(?:먼저|다시)?\s*(?:(?:세면대|화장실|욕실)(?:에서|(?:(?:으)?로|에)?\s*가서))?\s*/, '')
      .replace(/(?:\s+(?:in|at)\s+(?:the\s+)?(?:bathroom(?:\s+sink)?|washbasin|basin))$/, '');
    if (!/손[^,]*씻|\bwash(?:ing)?\s+(?:(?:my|your|both|our)\s+)?hands\b/.test(s)) return null;
    const match =
      /^(?:(\d+(?:\.\d+)?)\s*분(?:간|\s*동안)?\s*)?손(?:을)?\s*(?:(\d+(?:\.\d+)?)\s*분(?:간|\s*동안)?\s*)?씻(?:기|자|고(?:\s*나서)?|은\s*후|을래|어(?:\s*줘)?|는다|다)$/.exec(
        s,
      );
    const en =
      /^wash(?:ing)?\s+(?:(?:my|your|both|our)\s+)?hands(?:\s+(?:for\s+)?(\d+(?:\.\d+)?)\s*(?:min|minutes?|mins))?$/.exec(
        s,
      );
    if (!(match || en) || (match?.[1] && match[2])) error('washTime');
    const spec = S.Dynamics.events.wash;
    const duration = Number(match?.[1] ?? match?.[2] ?? en?.[1] ?? spec.duration);
    if (!Number.isInteger(duration) || duration < 1 || duration > S.Dynamics.maxDuration('wash'))
      error('washTime');
    return { id: 'basin', input: { kind: 'wash', amount: spec.value, duration } };
  }
  // Kitchen dishes and grooming share a metabolic unit, not a place.
  // Keep both ends anchored. A misplaced duration must not silently
  // turn into a five-minute task or be assigned to a neighbouring job.
  function dishes(raw) {
    const s = S.ScenarioPrompt.normalize(raw)
      .replace(/[.! ]+$/u, '')
      .replace(/^(?:먼저|다시)?\s*(?:(?:주방|부엌|싱크대)(?:에서|(?:(?:으)?로|에)?\s*가서))?\s*/u, '')
      .replace(/\s+(?:in|at)\s+(?:the\s+)?(?:kitchen(?:\s+sink)?|sink)$/u, '');
    if (
      !/설거지|(?:그릇|접시)[^,]*씻|\b(?:wash(?:ing)?|do(?:ing)?)\s+(?:the\s+)?(?:dishes|plates)\b|\bdishwashing\b/u.test(
        s,
      )
    )
      return null;
    const ko = s.replace(
      /(?:그릇|접시)(?:을|를)?\s*((?:\d+(?:\.\d+)?\s*분(?:간|\s*동안)?)?)\s*씻(고|기|자|어(?:\s*줘)?|는다|다)$/u,
      (_, span, verb) => '설거지 ' + span + (verb === '고' ? '하고' : '하기'),
    );
    const match =
      /^(?:(\d+(?:\.\d+)?)\s*분(?:간|\s*동안)?\s*)?설거지(?:를)?\s*(?:(\d+(?:\.\d+)?)\s*분(?:간|\s*동안)?\s*)?(?:하기|하자|하고|할래|하다가|하다|한다|해(?:\s*줘)?)?$/u.exec(
        ko,
      );
    const en =
      /^(?:(?:wash(?:ing)?|do(?:ing)?)\s+(?:the\s+)?(?:dishes|plates)|dishwashing)(?:\s+(?:for\s+)?(\d+(?:\.\d+)?)\s*(?:minutes?|mins?))?$/u.exec(
        s,
      );
    const spec = S.Dynamics.events.dishes;
    if (!(match || en) || (match?.[1] && match[2])) error('dishTime');
    const duration = Number(match?.[1] ?? match?.[2] ?? en?.[1] ?? spec.duration);
    if (!Number.isInteger(duration) || duration < 1 || duration > S.Dynamics.maxDuration('dishes'))
      error('dishTime');
    return { id: 'sink', input: { kind: 'dishes', amount: spec.value, duration } };
  }
  function rest(raw) {
    const text = S.ScenarioPrompt.normalize(raw)
      .replace(
        /(?:거실\s*)?(?:발코니|베란다)(?:로\s*(?:걸어\s*)?나가서|에\s*나가서|에서|에)?/gu,
        '발코니에서 ',
      )
      .replace(
        /^(rest|wait|relax)\s+(?:on|at|in)\s+(?:the\s+)?balcony\s+((?:for\s+)?\d+\s*(?:min(?:ute)?s?|hours?|h))[.!? ]*$/iu,
        '$1 $2 on the balcony',
      )
      .replace(/\s+(?:바람\s*(?:쐬기|쐬고|쐬자)|머물기|머물고)[.!? ]*$/u, ' 휴식')
      .replace(/^(?:거실\s*)?(?:쇼|소)파(?=에서|에|\s)/u, '소파')
      .replace(/^소파(?:에서|에)?\s*앉아(?:서)?\s*(?=\d+)/u, '소파에서 ')
      .replace(/(\d+\s*(?:분|시간))간(?=\s*(?:소파|침대|책상|발코니|쉬|휴식|기다리|누워|앉))/u, '$1 동안')
      .replace(/^(\d+\s*(?:분|시간))\s*(?:동안\s*)?((?:소파|침대|책상|발코니)(?:에서|에)?)\s*/u, '$2 $1 ')
      .replace(/앉아\s*(?:있다가|있다|있어|쉬고|쉬기|쉬어|있고|있자)[.!? ]*$/u, '휴식')
      .replace(/^sit(?:\s+down)?(?:\s+on\s+(?:the\s+)?(?:sofa|couch))?(?=\s|[.!?]|$)/iu, 'rest')
      .replace(/\bon\s+(?:the\s+)?couch[.!? ]*$/iu, 'on the sofa')
      .replace(
        /^(?:(?:책상|컴퓨터|키보드)(?:에서|로|에)?\s*)?((?:\d+\s*(?:분|시간)\s*(?:동안\s*)?)?)(?:타이핑(?:하기|해\s*줘|해|하고)?|키보드\s*치기)[.!? ]*$/u,
        '책상에서 $1휴식',
      )
      .replace(
        /^(?:type|work)(?:\s+at\s+(?:the\s+)?(?:desk|computer|keyboard))?((?:\s+(?:for\s+)?\d+\s*(?:min(?:ute)?s?|hours?|h))?)(?:\s+at\s+(?:the\s+)?(?:desk|computer|keyboard))?[.!? ]*$/iu,
        'rest$1 at the desk',
      )
      // Keep a separate rest clause out of the preceding exercise's
      // duration, including noun-first Korean and duration-first English.
      .replace(
        /^((?:(?:소파|침대|책상|발코니)(?:에서|에)?\s*)?)(?:휴식|쉬기|기다리기)\s*(\d+\s*(?:분|시간))(?:간|\s*동안)?(?:\s*(?:하기|하고|취하기|취하고))?[.!? ]*$/u,
        '$1$2 휴식',
      )
      .replace(
        /^(?:(?:take|have)\s+)?(?:a\s+)?(\d+\s*(?:min(?:ute)?s?|hours?|h))\s+(?:of\s+)?(?:rest|break|wait)(\s+(?:on|at|in)\s+(?:the\s+)?(?:sofa|bed|desk|balcony))?[.!? ]*$/iu,
        'rest $1$2',
      )
      .replace(/^(책상(?:에서|에)?\s*.*?)(?:작업하기|일하기|작업하고|일하고|작업|업무)[.!? ]*$/u, '$1휴식')
      .replace(/(쉬고|앉아|앉기|앉고|앉아\s*있기|잠깐\s*쉬기|잠시\s*휴식|휴식하고|휴식하기)[.!? ]*$/u, '휴식');
    const ko =
      /^(?:(소파|침대|책상|발코니)(?:에서|에)?\s*)?(?:(\d+)\s*(분|시간)\s*(?:동안\s*)?)?(?:쉬기|쉬자|쉬어|쉬고\s*싶어|휴식|기다리기|기다려|누워\s*있기)[.!? ]*$/u.exec(
        text,
      );
    const en =
      /^(?:rest|wait|relax)(?:\s+(?:for\s+)?(\d+)\s*(min(?:ute)?s?|hours?|h))?(?:\s+(?:on|at|in)\s+(?:the\s+)?(sofa|bed|desk|balcony))?[.!? ]*$/iu.exec(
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
  // Window commands remain in the route at the point where the user
  // placed them. They have no invented duration or metabolic effect.
  // Window changes occupy a boundary. A duration attached to an opening
  // is an explicit interval, whereas "in an hour" delays just the change.
  function opening(raw, previous) {
    const text = S.ScenarioPrompt.normalize(raw)
      .replace(/[.! ]+$/u, '')
      .replace(/^(?:please\s+|(?:나서|다시)\s*)/u, '');
    const set = (value) => ({ id: 'window', input: { kind: 'window', opening: value } });
    const wait = (amount, unit) => {
      const duration = Number(amount) * (/^(시간|h)/.test(unit) ? 60 : 1);
      if (duration < 1 || duration > 240) error('duration');
      return { id: 'wait', input: { kind: 'rest', duration } };
    };
    const later =
      /^(\d+)\s*(분|시간)\s*(?:(?:뒤|후)에?|있다가)\s*(.+)$/.exec(text) ||
      /^(?:after |in )?(\d+)\s*(min(?:ute)?s?|hours?|h)(?: later)?\s+(.+)$/.exec(text);
    if (later) {
      const value = panel(later[3].replace(/^다시\s*/u, ''), previous);
      if (value != null) return [wait(later[1], later[2]), set(value)];
    }
    const timed =
      /^(?:거실\s*)?(?:(?:집|방)(?:을)?\s*)?(\d+)\s*(분|시간)\s*(?:간|동안)?\s*환기(?:를)?\s*(?:해|하고|하기|시켜)?(?:\s*(?:줘|주세요))?$/.exec(
        text,
      ) ||
      /^(?:환기(?:를)?\s*|(?:ventilate|air out)(?: the room)?(?: for)?\s+)(\d+)\s*(분|시간|min(?:ute)?s?|hours?|h)(?:\s*(?:해|해줘))?$/.exec(
        text,
      );
    if (timed) return [set(100), wait(timed[1], timed[2]), set(0)];
    const interval = /^((?:거실\s*)?(?:창문|창)(?:을|은)?\s*)?(\d+)\s*(분|시간)\s*(?:간|동안)?\s*(.+)$/.exec(text);
    const english = /^(.*\bwindow.*?) for (\d+)\s*(min(?:ute)?s?|hours?|h)$/.exec(text);
    if (interval || english) {
      const value = panel(english ? english[1] : (interval[1] || '') + interval[4], previous);
      if (value != null) {
        if (value === 0) error('roomSyntax');
        const [, , amount, unit] = english || interval;
        return [set(value), wait(amount, unit), set(0)];
      }
    }
    const value = panel(text, previous);
    if (value != null) return [set(value)];
    if (
      /창문|거실\s*창(?!밖)|환기(?!량)|\bwindow\b|\bventilate\b/.test(text) ||
      (previous && /(?:닫|열어|열고|\b(?:shut|close) it\b)/u.test(text))
    )
      error('roomSyntax');
    return null;
  }
  function panel(text, previous) {
    if (
      /^(?:환기(?:를)?\s*(?:해|하고|하기|시켜)(?:\s*(?:줘|주세요))?|ventilate(?: the room)?|air out(?: the room)?)$/.test(
        text,
      )
    )
      return 100;
    const hasWindow = /^(?:거실\s*)?(?:창문|창)(?:을|은)?\s*/.exec(text);
    if (hasWindow || previous) {
      const part = text
        .slice(hasWindow?.[0].length || 0)
        .replace(/(?:\s*(?:줘|주세요))$/, '')
        .trim();
      if (/^(?:닫아|닫고|닫기|닫아\s*(?:두고|놓고|둬|놔))$/.test(part)) return 0;
      const ko =
        /^(?:(활짝|끝까지|완전히|절반|반)(?:만|쯤)?|(\d+)\s*(?:%|퍼센트)(?:만|로)?)?\s*(?:열어(?:\s*(?:두고|놓고|둬|놔)|서)?|열고|열기|개방(?:해|하고)?)$/.exec(
          part,
        );
      if (ko) return ko[2] ? Number(ko[2]) : ko[1]?.endsWith('반') ? 50 : 100;
    }
    if (
      /^(?:close|shut)\s+(?:the\s+)?(?:living room\s+)?window$/.test(text) ||
      (previous && /^(?:close|shut) it$/.test(text))
    )
      return 0;
    const en =
      /^(half[- ]|fully )?open (?:the )?(?:living room )?window(?: (?:to )?(?:(halfway|half|fully|wide)|(\d+)\s*(?:%|percent)))?$/.exec(
        text,
      );
    if (en && !(en[1] && (en[2] || en[3])))
      return en[3] ? Number(en[3]) : (en[1] || en[2])?.startsWith('half') ? 50 : 100;
    return null;
  }
  // Resolve a reference against the diary when this clause is reached.
  // Do not let a general meal parser turn "leftover" into a fresh portion.
  // An ingredient name alone can only choose a single-ingredient plate.
  function leftoverClause(raw) {
    const s = S.ScenarioPrompt.normalize(raw)
      .toLowerCase()
      .trim()
      .replace(/[.!? ]+$/u, '');
    if (!/(?:남은|남겨\s*(?:둔|놓은)|먹던|마저\s*먹|이어(?:서)?\s*먹)|\bleftovers?\b/u.test(s)) return null;
    const ko = s.replace(/^(?:(?:지금|다시)\s*)?(?:식탁(?:에서|에|으로\s*가서)\s*)?/u, '');
    const en = /^(?:eat|finish)(?:\s+eating)?\s+(?:the\s+)?leftovers?(?:\s+(.+))?$/u.exec(
      s.replace(/\s+at\s+(?:the\s+)?table$/u, ''),
    );
    const m =
      /^(?:(남은|남겨\s*(?:둔|놓은)|먹던)\s*)?(.*?)\s*(?:을|를)?\s*(?:(\d+)\s*분(?:만|간|\s*동안)?\s*)?(?:(마저|이어(?:서)?)\s*)?먹(?:기|고|자|을래|는다|다가|어(?:\s*(?:줘|주세요))?)$/u.exec(
        ko,
      );
    if (!en && !(m?.[1] || m?.[4])) error('homeLeftSyntax');
    const name = (en ? en[1] : m[2])?.trim();
    let food;
    if (name && !/^(?:거|것|걸|음식|식사|간식|한\s*끼|food|meal)$/u.test(name)) {
      food = S.ScenarioPrompt.foodId(name);
      if (!food) error('homeLeftSyntax');
    }
    return { food, minutes: m?.[3] ? Number(m[3]) : undefined };
  }
  function resumeJob(day, { food, minutes }) {
    const choices = H.leftovers(day).filter(
      ({ source }) => !food || (source.items.length === 1 && source.items[0].id === food),
    );
    if (!choices.length) error('homeLeftover');
    if (choices.length !== 1) error('homeChoice');
    if (minutes !== undefined && (minutes < 1 || minutes > choices[0].left)) error('homeLeftTime');
    return { id: 'table', input: H.resume(day, choices[0].at, minutes) };
  }
  // A timed sequence of place names means walking past those positions.
  // It never starts a meal or operates the appliance at a waypoint.
  function namedRoute(ko, raw) {
    let line;
    if (ko) {
      line = ko[1].replace(/(?:왕복하며|왕복|오가며)$/u, '').replace(/(?:까지|으로|로)$/u, '');
      line = line.replace(/(?:에서|부터|(?:을|를)?거쳐(?:서)?)(?=.)/gu, '→');
    } else if (/^(?:walk|stroll)\s+/u.test(raw)) {
      line = raw.replace(/^(?:walk|stroll)\s+(?:from\s+)?/u, '').replace(/\s+(?:via|to)\s+/gu, '→');
    } else return null;
    const parts = line.split(/→|->|⇄/u);
    if (parts.length === 1) return null;
    if (parts.length > M.waypointLimit) error('courseCount');
    const labels = new Map();
    for (const [key, station] of Object.entries(M.stations))
      for (const name of station[2]) labels.set(name.toLowerCase().replaceAll(' ', ''), key);
    labels.set('livingroom', 'sofa');
    labels.set('bathroomsink', 'basin');
    labels.set('거실창문', 'window');
    return parts.map((raw) => {
      const name = raw
        .trim()
        .replace(/^the\s+/u, '')
        .replace(/\s+/gu, '');
      // A draft can carry a point that has no named station. The number
      // pair is in apartment metres. Reject stale labels and invalid pins.
      const pin = /^([a-z가-힣]+)\((-?\d+(?:\.\d{1,3})?)\/(-?\d+(?:\.\d{1,3})?)\)$/u.exec(name);
      if (pin) {
        const q = pin.slice(2).map(Number);
        if (
          !M.free(q, M.radius, 100) ||
          !M.roomNames(q).some((label) => label.toLowerCase().replaceAll(' ', '') === pin[1])
        )
          error('courseFloor');
        return q;
      }
      const id = labels.get(name) ?? destination(name);
      if (id === 'balcony') return M.balcony.stand.slice();
      if (!id || !Object.hasOwn(M.stations, id)) error('courseName');
      return M.stations[id][0].slice();
    });
  }
  function courseText({ points, duration }, t) {
    const path = points.map((p) => t(...M.roomNames(p)) + '(' + p.join('/') + ')').join(' → ');
    return t(path + ' ' + duration + '분 걷기', 'Walk ' + path + ' for ' + duration + ' min');
  }
  // Treat walking as a timed path, independent of destination-only
  // phrases such as "walk to the kitchen". Only complete clauses match.
  function strollClause(raw) {
    const line = raw
      .toLowerCase()
      .replace(/[.!? ]+$/u, '')
      .trim();
    const time =
      /(?:\bfor\s+)?(\d+|한|두|세|다섯|십|one|two|three|five)\s*(분|시간|min(?:ute)?s?\b|hours?\b)(?:간|\s*동안)?/iu.exec(
        line,
      );
    if (!time) return null;
    const rawPath = (line.slice(0, time.index) + ' ' + line.slice(time.index + time[0].length)).trim();
    const body = rawPath.replace(/\s+/gu, '');
    const where = body.match(/^(.*?)(?:걷기|걷고|걷자|걸어(?:줘|요)?|산책(?:하기|하고|하자|해줘)?)$/u);
    let area;
    if (where) {
      const place = where[1];
      if (/^(?:(?:집안?|안|방안?|실내|거실)(?:에서|을|를)?)?$/u.test(place)) area = 'home';
      else if (/^(?:발코니|베란다)(?:에서|를|로가서|로나가서)?$/u.test(place)) area = 'deck';
      else if (
        /^(?:(?:실내외|왕복|안팎|집안팎)|(?:(?:거실|실내|집안)(?:과|와|에서)(?:발코니|베란다)|(?:발코니|베란다)(?:와|랑|에서)(?:거실|실내|집안))(?:를|을)?)?(?:오가며|오가면서|왕복하며|왕복|번갈아)?$/u.test(
          place,
        )
      )
        area = 'both';
    } else if (/^(?:walk|stroll|takeawalk)(?:inside|indoors|athome|inthehouse|intheapartment)?$/u.test(body))
      area = 'home';
    else if (/^(?:walk|stroll|takeawalk)(?:on|along)(?:the)?balcony$/u.test(body)) area = 'deck';
    else if (
      /^(?:walk|stroll)(?:backandforth)?(?:inandout|between(?:the)?livingroomand(?:the)?balcony|between(?:the)?balconyand(?:the)?livingroom)$/u.test(
        body,
      )
    )
      area = 'both';
    const points = area ? null : namedRoute(where, rawPath);
    if (points) area = 'custom';
    if (!area) return null;
    const n =
      { 한: 1, 두: 2, 세: 3, 다섯: 5, 십: 10, one: 1, two: 2, three: 3, five: 5 }[time[1]] ?? Number(time[1]);
    const duration = n * (/시간|hours?/iu.test(time[2]) ? 60 : 1);
    return {
      id: 'walk',
      input: { kind: 'walk', duration, area, amount: H.speed * 3.6, ...(points ? { points } : {}) },
    };
  }
  function clauses(source, windowMentioned, wipes) {
    // Join “an hour and a half” before splitting independent actions at “and”.
    const text = S.ScenarioPrompt.joinDurations(source)
      .replace(
        /((?:발코니|베란다)(?:로\s*나가서|에서|에)?\s*(?:(?:\d+|한|두)\s*(?:분|시간)\s*(?:간|동안)?\s*)?)(?:쉬었다가|쉬다가|머물다가|머물고|바람\s*쐬고)/gu,
        '$1쉬고 ',
      )
      .replace(
        /(?:다시\s*)?(?:(?:거실로|안으로)\s*)?(?:돌아와서|들어와서|돌아와|들어와)\s*(?=(?:거실\s*)?창문)/gu,
        '',
      )
      .replace(
        /\b(?:come|walk|go)\s+back\s+inside\s+(?:and(?: then)?|then)\s+(?=(?:close|shut)\s+(?:the\s+)?window)/giu,
        '',
      );
    const slices = text
      .replace(
        /\b(back|in|balcony|living room)\s+and\s+(?=forth\b|out\b|(?:the\s+)?(?:living room|balcony)\b)/giu,
        '$1and',
      )
      .replace(/걷다가|걷고\s*나서|걸은\s*(?:후|뒤)(?:에)?/gu, '걷고 ')
      // Rising is the end of the same seated interval. Keep any next
      // action separate. An untimed sit-and-rise takes the minimum minute.
      .replace(
        /\bsit(?:\s+down)?(?:\s+on\s+(?:the\s+)?(?:sofa|couch))?(?:\s+(?:and(?: then)?|then)\s+|\s*,\s*)stand\s+(?:back\s+)?up\b/giu,
        'rest for 1 minute on the sofa',
      )
      .replace(/앉았다(?:가)?\s*(?:다시\s*)?일어나(?:서|고|기)?(?=\s|[.!?,，]|$)/gu, (_, at, line) =>
        /(?:분|시간)\s*(?:동안\s*)?$/.test(line.slice(0, at)) ? '쉬고 ' : '1분 쉬고 ',
      )
      .replace(/(?:앉아\s*있다가|앉아\s*있다|쉬고)\s*(?:다시\s*)?일어나(?:서|고|기)?\s*/gu, '쉬고 ')
      .replace(/앉아\s*있다가(?=\s|[,，.!?]|$)/gu, '쉬고')
      // A lid belongs to the pan. Do not split "닫고" as a second
      // window setting. Keep digit grouping in appliance quantities.
      .replace(/뚜껑(?:을)?\s*닫고/gu, '뚜껑 덮고')
      .replace(/끓인\s*(?:다음|뒤|후)에?\s*/gu, '끓이고 ')
      .replace(/(\d),(?=\d{3}\s*(?:w(?:att)?s?\b|w|와트|ml|밀리리터))/giu, '$1')
      .replace(/\bcook\s+and\s+eat\b/giu, 'cook & eat')
      .replace(/열어\s*(?:두고|놓고)\s*/gu, '열고 ')
      .replace(/(설거지(?:를)?\s*(?:\d+\s*분(?:간|\s*동안)?)?\s*)하고\s*나서\s*/gu, '$1하고 ')
      .replace(/(설거지(?:를)?\s*)(?:한\s*)?(?:후|뒤)(?:에)?\s*/gu, '$1하고 ')
      .replace(/닦(?:고\s*나서|은\s*(?:후|뒤|다음)(?:에)?)\s*/gu, '닦고 ')
      .replace(/자고\s*(?:일어나서|나서)\s*/gu, '자고 ')
      .replace(/씻(?:고\s*나서|은\s*(?:후|뒤)(?:에)?)\s*/gu, '씻고 ')
      .replace(/(?:소변(?:을)?\s*본|쉬(?:를)?\s*한|배뇨한)\s*(?:후|뒤)(?:에)?\s*/gu, '소변 보고 ')
      .replace(/(?:타고|탄\s*(?:후|뒤)에?)\s*(?=(?:(?:다시|거실)\s*)?(?:창문|창|닫아|닫고|닫기|환기))/gu, '타고 ')
      .split(
        /(?<=끓이고|닦고|열고|열어두고|열어놓고|닫고|환기하고|먹고|마시고|씻고|설거지(?:를)?\s*(?:\d+\s*분(?:간|\s*동안)?)?\s*하고|보고|배뇨하고|걷고|산책하고|쉬(?:를\s*)?하고|한 다음|앉고|쉬고|자고(?!\s*싶어)|타고|휴식하고|작업하고|일하고|타이핑하고)\s*|(?:\s*[,，;]\s*|\s*그리고\s*|\s+(?:and(?: then)?|then)\s+)/iu,
      )
      .map((s) => s.trim())
      .filter(Boolean);
    const parts = [];
    let phrases = [],
      mentioned = windowMentioned;
    function flush() {
      if (phrases.length) parts.push({ text: phrases.join(', ') });
      phrases = [];
    }
    for (const s of slices) {
      if (!phrases.length && parts.at(-1)?.pause?.id === 'sofa' && /^stand\s+(?:back\s+)?up[.!? ]*$/iu.test(s))
        continue;
      const previous = parts.at(-1)?.hob;
      const cooked = !phrases.length && previous?.pot?.dish === 'ramyeon' && !previous.take;
      const hob = S.HomeHob?.command(s, cooked);
      if (hob) {
        flush();
        if (hob.delay) parts.push({ jobs: [{ id: 'wait', input: { kind: 'rest', duration: hob.delay } }] });
        parts.push({ hob });
        continue;
      }
      const leftover = leftoverClause(s);
      if (leftover) {
        flush();
        parts.push({ leftover });
        continue;
      }
      if (wipes && S.HomeDew?.wiping(s)) {
        flush();
        mentioned = true;
        parts.push({ jobs: [{ id: 'window', visit: true, wipe: true }] });
        continue;
      }
      const jobs = opening(s, mentioned);
      if (jobs) {
        mentioned = true;
        flush();
        parts.push({ jobs });
        continue;
      }
      const pause = strollClause(s) || washing(s) || dishes(s) || sleepVisit(s) || rest(s);
      if (pause) {
        flush();
        parts.push({ pause });
      } else phrases.push(s);
    }
    flush();
    return parts.some((p) => p.pause || p.jobs || p.leftover || p.hob) ? parts : [{ text }];
  }
  function ending(text) {
    // "Go to" opens the controls without inferring that someone eats, works
    // under stress or voids just by visiting the room.
    const m =
      /(?:^|\s+|[,，])((?:거실\s*)?(?:발코니|베란다)(?:로|에)?\s*(?:걸어\s*)?(?:나가(?:기|자|\s*줘)?|가(?:기|자|\s*줘)?|이동)|(?:go|step|move|walk)(?:\s+out)?\s+(?:to|onto)\s+(?:the\s+)?balcony|냉장고(?:를)?\s*(?:문\s*)?(?:열기|열어(?:\s*줘)?)|open\s+(?:the\s+)?(?:fridge|refrigerator)|(?:주방|부엌|식탁|냉장고|침실|침대|소파|거실|화장실|욕실|세면대|책상|실내 자전거|싱크대|커피 머신|인덕션|냄비|(?:거실\s*)?창문)\s*(?:앞\s*)?(?:으로|로|에)?\s*(?:걸어\s*)?(?:가자|이동|가\s*줘|가기|가)|(?:go|move|walk)\s+to\s+(?:the\s+)?[a-z ]+)[.?! ]*$/iu.exec(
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
    // A fridge pickup changes the walking route only. Keep the amount,
    // timing and every later action in the ordinary food grammar.
    const carry =
      /^냉장고(?:에서|에\s*있는)\s*(.+?)\s*(?:꺼내(?:서)?\s*)?(?:식탁에서|식탁으로\s*(?:가서|옮겨서))\s*((?:앉아서\s*)?먹.*)$/u.exec(
        text,
      );
    if (carry)
      return { text: carry[1] + ' ' + carry[2].replace(/^앉아서\s*/u, ''), id: 'table', pickup: 'fridge' };
    const take =
      /^(?:take|get|bring)\s+(.+?)\s+(?:out of|from)\s+(?:the\s+)?fridge(?:\s*,)?\s+(?:(?:and|then)\s+)?eat(?:\s+(?:it|them))?\s+at\s+(?:the\s+)?table\b(.*)$/iu.exec(
        text,
      );
    if (take) return { text: 'eat ' + take[1] + take[2], id: 'table', pickup: 'fridge' };
    const serve = /^eat\s+(.+?)\s+from\s+(?:the\s+)?fridge\s+at\s+(?:the\s+)?table\b(.*)$/iu.exec(text);
    if (serve) return { text: 'eat ' + serve[1] + serve[2], id: 'table', pickup: 'fridge' };
    const ko = /^(냉장고|식탁|싱크대|주방|부엌|커피\s*머신)(?:에서|로\s*가서|에\s*가서)\s*/u.exec(text);
    const en = /\s+(?:at|from)\s+(?:the\s+)?(fridge|table|sink|kitchen)$/iu.exec(text);
    const source = ko || en;
    if (!source) return { text };
    return { text: text.replace(source[0], '').trim(), id: destination(source[1].replace(/\s+/gu, '')) };
  }
  // Only accept a complete instruction here. A request to drink water
  // in the rain must never disappear into a weather setting.
  function weather(raw) {
    const text = raw
      .trim()
      .toLowerCase()
      .replace(/[.! ]+$/u, '');
    const ko = text
      .replace(/\s+/gu, '')
      .replace(/^(?:창밖(?:에|을|은)?|바깥(?:에|을|은)?)?(?:날씨(?:를|는)?)?/u, '')
      .replace(/(?:해|바꿔|설정해)(?:줘|주세요)?$/u, '');
    if (
      /^(?:맑음|맑게|맑은날)(?:으로)?$/u.test(ko) ||
      /^(?:clear skies|make it sunny|stop the rain|clear weather)$/u.test(text)
    )
      return 'clear';
    if (
      /^(?:흐림|흐리게|흐린날)(?:으로)?$/u.test(ko) ||
      /^(?:make it cloudy|overcast|cloudy weather)$/u.test(text)
    )
      return 'cloudy';
    if (
      /^비(?:가)?(?:로|오게|내리게|내려(?:줘|주세요)?|오는날)?$/u.test(ko) ||
      /^(?:make it rain|rain outside|rainy weather)$/u.test(text)
    )
      return 'rain';
    if (
      /^눈(?:이)?(?:으로|오게|내리게|내려(?:줘|주세요)?|오는날)$/u.test(ko) ||
      /^(?:make it snow|let it snow|snow outside|snowy weather)$/u.test(text)
    )
      return 'snow';
    return null;
  }
  async function read(raw, day, analyze, windowMentioned = false, keepReferences = false, wipes = false) {
    const text = raw.normalize('NFKC').trim();
    if (!text) error('empty');
    if (text.length > S.ScenarioPrompt.MAX_LENGTH) error('long');
    const sky = weather(text);
    if (sky) return { sky };
    const id = destination(text);
    if (id === 'balcony') return { jobs: toBalcony(day), suggested: false };
    if (id) return { id };
    const tail = ending(text);
    const parts = clauses(tail ? tail.text : text, windowMentioned, wipes);
    if (!parts.length || parts.length > 24) error('count');
    const jobs = [];
    let cursor = day,
      suggested = false;
    for (const { text: line, pause, jobs: windows, leftover, hob } of parts) {
      let items;
      if (hob) items = S.HomeHob.jobs(cursor, hob);
      else if (leftover) {
        const job = resumeJob(cursor, leftover);
        if (keepReferences) job.reference = leftover;
        items = [job];
      } else if (windows) items = windows;
      else if (
        pause?.id === 'balcony' ||
        (pause?.id === 'walk' &&
          (pause.input.points ? pause.input.points.some(M.passage) : pause.input.area !== 'home'))
      ) {
        const approach = toBalcony(
          cursor,
          jobs.some((j) => j.id === 'window'),
        );
        approach[approach.length - 1] = pause;
        items = approach;
      } else if (pause) items = [pause];
      else {
        // In a reviewed home route the stand-alone noun after an explicit
        // rest means a void. Leave destination names and measurement queries alone.
        const source = location(
          line.replace(/(^|(?:마시고|먹고|쉬고|그리고|,)\s*)소변(?=[.!?]?$)/u, '$1배뇨'),
        );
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
          if (source.pickup) {
            if (first.input.kind !== 'meal' || !first.input.items?.length) error('homeEvent');
            first.pickup = source.pickup;
          }
          if (source.id === 'sink' && /^(?:주방|부엌)|\bkitchen$/iu.test(line) && first.input.kind === 'meal')
            first.id = 'table';
          else first.id = source.id;
        }
      }
      for (const item of items) {
        if (jobs.length >= 24) error('count');
        if (item.wipe) {
          jobs.push(item);
          continue;
        }
        if (item.id === 'walk') cursor = H.stroll(cursor, item.input);
        else if (item.id === 'window') cursor = H.vent(cursor, item.input.opening);
        else if (item.id === 'wait') cursor = H.wait(cursor, item.input.duration);
        else cursor = H.use(cursor, M.station(item.id)[0], item.id, item.input);
        jobs.push(item);
      }
    }
    if (tail?.id === 'balcony')
      jobs.push(
        ...toBalcony(
          cursor,
          jobs.some((j) => j.id === 'window'),
        ),
      );
    else if (tail) jobs.push({ id: tail.id, visit: true });
    if (jobs.length > 24) error('count');
    return { jobs, suggested };
  }
  S.HomeIntent = Object.freeze({
    link,
    destination,
    compile,
    read,
    weather,
    resumeJob,
    toBalcony,
    courseText,
  });
})(globalThis);
