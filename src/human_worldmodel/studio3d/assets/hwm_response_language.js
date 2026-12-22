/* Translate guarded instructions into observations and relative actions.
 * Keep conditionals out of the ordinary event matcher. It is never safe to
 * throw away an unknown condition and execute just the trailing action. */
(function (S) {
  'use strict';
  const Q = S.ScenarioPrompt,
    W = S.WorldSession,
    R = S.WorldResponse;
  const check = (ok, why = 'rule') => {
    if (!ok) throw RangeError(why);
  };
  const aliases = {
    roomCO2:
      '(?:(?:(?:실내|거실|집\\s*안|방\\s*안)\\s*(?:공기(?:\\s*중)?)?|공기\\s*중|indoor|room|living\\s+room)\\s*)?(?:이산화탄소|co2|carbon\\s+dioxide)(?:\\s*(?:농도|level|concentration))?',
    bladder: '방광(?:에|의)?\\s*(?:소변량?|오줌|용량|부피|잔량)?|bladder(?:\\s+(?:volume|contents))?',
    hr: '심박수?|맥박수?|heart\\s*rate|pulse|hr\\b',
    glucose: '혈당(?:치)?|(?:blood\\s+)?glucose',
    steps: '(?:누적\\s*)?(?:걸음\\s*수|걸음수|걸음)|step\\s*count|steps',
    sweat: '(?:누적\\s*|총\\s*)?(?:땀(?:의\\s*양)?|발한량)|sweat(?:\\s+(?:volume|loss))?',
    energy: '소모\\s*(?:열량|에너지|칼로리)|열량\\s*소모|energy(?:\\s+spent)?|calories(?:\\s+burned)?',
    breaths: '호흡수|호흡\\s*빈도|breathing\\s*rate|respiratory\\s*rate',
    water: '수분\\s*수지|water\\s*balance',
    gut: '위장\\s*탄수화물|gut\\s*carbs',
    diuresis: '추가\\s*소변량|extra\\s*urine',
    pressure: '수면\\s*압력|sleep\\s*pressure',
    caffeine: '카페인\\s*농도|caffeine\\s*(?:level|concentration)',
    glucoseLoss: '누적\\s*(?:포도당\\s*배설량|요당)|glucose\\s*loss',
  };
  const units = {
    roomCO2: 'ppm',
    bladder: 'ml|cc|밀리리터',
    hr: 'bpm|회/분|회',
    glucose: 'mg/dl',
    steps: '걸음|보|steps?',
    sweat: 'ml|밀리리터',
    energy: 'kcal|킬로칼로리',
    breaths: '/min|회/분|breaths/min|회',
    water: 'ml|밀리리터',
    gut: 'g|그램',
    diuresis: 'ml|밀리리터',
    pressure: '%|퍼센트',
    caffeine: 'mg/l',
    glucoseLoss: 'mg|밀리그램',
  };
  const words = Object.entries(aliases).map(([k, v]) => [k, new RegExp('^(?:' + v + ')$', 'iu')]);
  const unit = '(?:' + [...new Set(Object.values(units))].join('|') + ')';
  const operator =
    '>=|<=|≥|≤|>|<|(?:is\\s+)?(?:at\\s+least|at\\s+most|above|over|below|under|greater\\s+than|less\\s+than)|reaches?|hits?|falls?\\s+below|drops?\\s+below|exceeds?|goes?\\s+above';
  const condition = new RegExp(
    '(?:(?:만약|\\b(?:if|when|once)(?:\\s+(?:the|my))?)\\s*)?(' +
      Object.values(aliases).join('|') +
      ')(?:이|가|은|는|에)?\\s*(' +
      operator +
      ')?\\s*(-?\\d+(?:\\.\\d+)?)(?:\\s*(' +
      unit +
      '))?',
    'iu',
  );
  const triggers =
    /(?:이상|이하|미만|초과)\s*(?:이(?:면|되)|[을이]?\s*\d+\s*분|되면)|넘(?:으|어가|어서)?면|만약|차면|도달하면|채워지면|떨어지면|[≥≤<>]|\bif\b|\bwhen\b|\bonce\b.{0,58}(?:reaches?|exceeds?|hits?|below|above|at least|at most|over|under)|\b(?:reaches?|hits?|exceeds?|falls? below|drops? below|goes? above)\s*\d/iu;
  function matches(input) {
    if (typeof input !== 'string') return false;
    // Keep ordinary "What if I run?" questions in the action parser.
    const s = input.normalize('NFKC').replace(/\bwhat\s+if\s+(?=i\b|we\b)/giu, '');
    return (
      // Don't pass a partial/qualitative air condition to a model that
      // might recognise only the subsequent action.
      /이산화탄소|\bco2|\bcarbon\s+dioxide|\d\s*ppm/iu.test(s) ||
      triggers.test(s) ||
      !!condition.exec(s)?.[2] ||
      (/(?:이면|일\s*때|될\s*때|되면|찼을\s*때|넘을\s*때|(?:높으|낮으|내려가|내려오|오르|올라가|떨어지|넘치|이르)면|가득|이상이?면|이하이면)/u.test(
        s,
      ) &&
        condition.test(s))
    );
  }
  const comparePrefix = (raw) => {
    const op = raw.toLowerCase().replace(/^is\s+/, '');
    if (/^(?:>=|≥|reach|hit|at\s+least)/.test(op)) return 'ge';
    if (/^(?:<=|≤|at\s+most)/.test(op)) return 'le';
    return /^(?:>|above|over|greater|exceed|go)/.test(op) ? 'gt' : 'lt';
  };
  const suffixes = [
    ['lt', '미만(?:이|으로|일)?|(?:아래|밑)(?:(?:으?로)?\\s*(?:떨어지|내려가|내려오)|[이가]|일)'],
    ['gt', '초과(?:하|이|일)?|넘(?:으|었을|을|어가|어서)?|위(?:(?:로)?\\s*(?:오르|올라가)|[이가]|일)'],
    ['le', '이하(?:이|가|일|로(?:\\s*(?:내려가|내려오|떨어지))?)?|(?:으)?로\\s*(?:떨어지|내려가|내려오)'],
    [
      'ge',
      '이상(?:이|일|으로(?:\\s*올라가)?)?|(?:으)?로\\s*(?:오르|올라가)|(?:까지\\s*)?(?:차|찼을|채워지|쌓이|도달하|되|될|일)',
    ],
  ];
  const suffix = suffixes.map(([op, pattern]) => [
    op,
    new RegExp('^(?:을|를|이|가|에|씩)?\\s*(?:' + pattern + ')(?:\\s*되)?\\s*(?:면|때)', 'u'),
  ]);
  const sustained =
    /^(이상|이하|초과|미만)(?:이|가|을|를|으로|로)?\s*(\d+)\s*분(?:간|\s*동안)?\s*(?:연속으로\s*)?유지(?:되|하)면/u;
  function segment(raw, validate = R.checkGate) {
    check(typeof raw === 'string' && raw.length <= Q.MAX_LENGTH, 'long');
    const text = raw.normalize('NFKC').trim();
    const m = condition.exec(text);
    check(m);
    const metric = words.find(([, v]) => v.test(m[1]))?.[0];
    check(metric);
    if (metric === 'roomCO2') {
      // Exhaled, arterial and dissolved CO2 are not room measurements.
      check(
        !/(?:혈중|혈액|혈관|체내|호기|날숨|폐포|정맥|동맥|이산화탄소\s*분압|\b(?:blood|arterial|venous|exhaled|breath|dissolved|end[- ]tidal)\b)/iu.test(
          text,
        ),
      );
    }
    check(!m[4] || new RegExp('^(?:' + units[metric] + ')$', 'iu').test(m[4]), 'ruleUnit');
    const level = Number(m[3]);
    let tail = text.slice(m.index + m[0].length).trim(),
      op,
      hold = 0;
    if (m[2]) {
      op = comparePrefix(m[2]);
      const delay = /^for\s+(\d+)\s*min(?:ute)?s?\b/i.exec(tail);
      if (delay) {
        hold = +delay[1];
        tail = tail.slice(delay[0].length);
      }
      tail = tail.replace(/^(?:이면|일\s*때|가\s*되면)/, '');
    } else {
      const wait = sustained.exec(tail);
      if (wait) {
        op = { 이상: 'ge', 이하: 'le', 초과: 'gt', 미만: 'lt' }[wait[1]];
        hold = +wait[2];
        tail = tail.slice(wait[0].length);
      } else {
        const pair = suffix.find(([, re]) => re.test(tail));
        check(pair, 'ruleUnit');
        op = pair[0];
        tail = tail.replace(pair[1], '');
      }
    }
    // No number suffix can be silently swallowed by the action grammar.
    // Reject partial units, ranges and compound predicates.
    check(!/^(?:[a-zµ°%/]|[-+.]\d)/iu.test(m.input.slice(m.index + m[0].length)) || !m[2], 'ruleUnit');
    const action = tail
      .replace(/^[\s,:.]+/, '')
      .replace(/^(?:then\b|그때|그럼)\s*/iu, '')
      .trim();
    check(
      action &&
        !/^(?:\d+\s*분\s*연속|for\b|mmol|밀리|킬로|그램|리터|섭씨|도씨|[µ°%/<>=≥≤]|(?:kg|g|mg|dl|ml|bpm|l|cc|kcal|cm|mmhg|min|hours?|hr|degrees?|to|and|or)\b)/iu.test(
          action,
        ),
      'ruleUnit',
    );
    const base = text
      .slice(0, m.index)
      .trim()
      .replace(/(?:[\s,.:]|그리고|\b(?:and|then))+$/iu, '')
      .trim();
    check(!matches(base) && !condition.test(action), 'ruleCount');
    return { base, gate: validate({ metric, op, level, hold }), action };
  }
  function read(input, validate = R.checkGate) {
    check(typeof input === 'string' && input.length <= Q.MAX_LENGTH, 'long');
    const line = input.normalize('NFKC').trim();
    const animation = /^(?:동작\s*재생|모션\s*재생|animate(?:\s+(?:actions|schedule))?)(?:[\s,:]+|$)/iu;
    const core = line.replace(animation, '').trim();
    const parts = core.split(/[;→]/u);
    // A semicolon before the first condition can separate the starting plan.
    if (parts.length > 1 && !matches(parts[0])) parts.unshift(parts.splice(0, 2).join(', '));
    const { base, gate, action } = segment(parts[0], validate);
    const tail = [action, ...parts.slice(1)].join('; ');
    check(tail.length <= Q.MAX_LENGTH, 'long');
    return { base, gate, text: tail, animate: core !== line };
  }
  function parseEvents(text, options) {
    const q = Q.parse(text, options);
    check(q.ok, q.error);
    check(!q.keep && q.events.length && (!q.view || q.view === 'sequence'), 'ruleAction');
    return q;
  }
  function guardAction(s) {
    check(s && !matches(s) && !condition.test(s), 'ruleCount');
    check(
      !/(?:않|지\s*마|지\s*말|안\s*(?:먹|멈|마시|쉬|비우)|무시|제외|대신|말고|\b(?:not|no|never|don't|instead|except|without|ignore)\b)/iu.test(
        s,
      ),
      'negative',
    );
    check(!/(?:\d{1,2}:\d{2}|\d+\s*시(?!간|속)|오전|오후|\d+\s*(?:am|pm)\b)/iu.test(s), 'ruleTime');
    check(
      !/(?:복용|주사|투약|인슐린|약물|약을|투여|처방|치료|병원|\b(?:medication|drug|inject|insulin|dose|pill)s?\b)/iu.test(
        s,
      ),
      'ruleAction',
    );
  }
  function action(text, height, active) {
    let s = text.trim().replace(/[.!?]+$/, '');
    guardAction(s);
    s = s
      .replace(/^그만\s*걷(?:고|자|기)(?=$|[\s,])/u, '걷기 중단')
      .replace(/^그만\s*(?:달리|뛰)(?:고|자|기)(?=$|[\s,])/u, '달리기 중단');
    const bare = /^(?:멈춰|멈추고|중단하고|멈추기|중단|stop)(?=$|[\s,])/iu;
    if (bare.test(s) && !/^(?:stop\s+(?!(?:and|then)\b))/iu.test(s)) {
      const set = new Set(active.map(W.interruptible).filter(Boolean));
      check(set.size === 1, 'interruption');
      const name = {
        exercise: '운동',
        heat: '열 노출',
        wind: '바람',
        stress: '스트레스',
        meal: '식사',
        water: '물',
        coffee: '커피',
      }[[...set][0]];
      s = s.replace(bare, name + ' 중단');
    }
    const { text: rest, kind, channel: stop } = W.response(s);
    const body =
      /^(?:소변(?:을?\s*보(?:기|자|고|자고))?|쉬(?:를?\s*하(?:기|자)|해)?|오줌|(?:방광(?:을)?\s*)?비(?:우기|워|우자)|배뇨|empty (?:the |my )?bladder)$/iu.test(
        rest,
      )
        ? '배뇨하기'
        : rest;
    const plan = body ? parseEvents(body, { start: 0, after: 0, height }) : { events: [], assumptions: [] };
    check(!plan.start, 'ruleTime');
    return { stop, kind, events: plan.events, assumptions: plan.assumptions };
  }
  function rules(gate, text, source) {
    check(typeof text === 'string' && text.length <= Q.MAX_LENGTH, 'long');
    const parts = text.normalize('NFKC').split(/[;→]/u);
    check(parts.length <= 4, 'ruleCount');
    const active = source.events.slice();
    return parts.map((v, index) => {
      const next = index ? segment(v) : { base: '', gate, action: v };
      check(!next.base);
      const result = action(next.action, source.person.height, active);
      active.push(...result.events);
      return R.validate({ ...next.gate, ...result });
    });
  }
  function prepare(input, source, { history, append = false, from = 0, animate = false } = {}) {
    const command = read(input);
    const extras = { source: input, text: command.text, gate: command.gate, animate: animate || command.animate };
    if (!command.base || /^((?:지금|여기|현재)(?:부터|에서|서)?|from (?:here|now))$/iu.test(command.base))
      return { ...extras, from };
    const prior = append ? source.events : [];
    const offset = Math.max(0, ...prior.map((e) => e.at + (e.duration || 0)));
    const plan = parseEvents(command.base, { start: source.start, height: source.person.height, after: offset });
    check(!append || plan.start === source.start, 'past');
    const events = S.Dynamics.check([...prior, ...plan.events]);
    const assumed = prior.map((_, i) => history?.[i] || []).concat(plan.assumptions);
    const basis = S.Dynamics.plan(source.person, events, undefined, plan.start);
    return { ...extras, basis, assumed, from: offset, animate: extras.animate || plan.view === 'sequence' };
  }
  S.ResponseLanguage = Object.freeze({ matches, read, rules, parseEvents, prepare, guardAction });
})(globalThis.HWMStudio);
