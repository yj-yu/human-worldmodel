/* A room request is a validated prefix of settings followed by an ordinary
 * activity or route. It cannot enter the day until the review is accepted.
 * A single weather shortcut keeps the existing one-step visual toggle. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    I = S.HomeIntent,
    P = S.ScenarioPrompt;
  function fail(reason = 'roomSyntax') {
    throw new RangeError(reason);
  }
  // Only number words attached to a room unit. "스물네도" contains
  // 물 (water), which must never reach the activity parser on its own.
  const digits = '영일이삼사오육칠팔구';
  const native = ['한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'];
  function numbers(raw) {
    return raw.replace(
      /(^|[\s,;·:+]|온도|습도|시|오전|오후|저녁|아침|밤|새벽)(?:(스물|서른|열)(한|두|세|네|다섯|여섯|일곱|여덟|아홉)?|([이삼사오육칠팔구]?십)([일이삼사오육칠팔구])?)(?=\s*(?:도|시(?!간|속)|분|퍼센트|%))/gu,
      (_, p, tens, unit, han, last) => {
        const n = tens
          ? { 열: 10, 스물: 20, 서른: 30 }[tens] + native.indexOf(unit) + 1
          : 10 * (han.length === 1 ? 1 : digits.indexOf(han[0])) + (last ? digits.indexOf(last) : 0);
        return p + String(n);
      },
    );
  }
  const temperature =
    /^(?:(?:(?:집|방|거실|실내)\s*(?:안|의)?\s*)?(?:온도|기온|실내|에어컨|냉방|난방)|(?:indoor|room)\s*(?:temp(?:erature)?)?|temperature|thermostat|air conditioner|ac\b)\s*(?:[를을은는]|to\b|at\b|[:=])?\s*([+-]?\d+(?:\.\d+)?)\s*(?:°\s*c\b|도|degrees?\s*(?:celsius\b|c\b)?|c\b|°)?/;
  const humidity =
    /^(?:(?:실내|방|거실|indoor|room)\s*)?(?:상대\s*습도|습도|(?:relative\s+)?humidity|rh\b)\s*(?:[를을은는]|to\b|at\b|[:=])?\s*([+-]?\d+(?:\.\d+)?)\s*(?:%|퍼센트|percent\b)?/;
  const speed =
    /^(?:(?:실내|방|거실|indoor|room)\s*)?(?:바람(?:\s*세기)?|풍속|기류|air\s*speed|airflow|fan\s*speed)\s*(?:[를을은는]|to\b|at\b|[:=])?\s*(?:초속\s*)?([+-]?\d+(?:\.\d+)?)\s*(?:m\s*\/\s*s(?:ec)?\b|미터(?:\s*\/\s*초)?|m\b)?/;
  const particles =
    /^(?:(?:실외|바깥|외부|창밖|outside|outdoor)\s*)?(?:초미세먼지|pm\s*2\.5)\s*(?:농도|level)?\s*(?:[를을은는]|to\b|at\b|[:=])?\s*([+-]?\d+(?:\.\d+)?)\s*(?:(?:μg|ug)\s*\/\s*m3\b|마이크로그램(?:\s*\/\s*세제곱미터)?)?/;
  const entryParticles =
    /^(?:초기\s*실내|실내\s*초기|initial\s+(?:indoor|room))\s*(?:초미세먼지|pm\s*2\.5)\s*(?:농도|level)?\s*(?:[를을은는]|to\b|at\b|[:=])?\s*([+-]?\d+(?:\.\d+)?)\s*(?:(?:μg|ug)\s*\/\s*m3\b|마이크로그램(?:\s*\/\s*세제곱미터)?)?/;
  const cleanAir =
    /^(?:공기\s*청정기|청정기|air cleaner|air purifier|purifier|cadr)\s*(?:풍량|유량|cadr)?\s*(?:[를을은는]|to\b|at\b|[:=])?\s*([+-]?\d+(?:\.\d+)?)\s*(?:m3\s*\/\s*(?:h(?:r)?\b|시간))?/;
  const suffix =
    /^(?:(?:으)?로|에서|에)?\s*(?:(?:바꿔|맞춘\s*다음|맞춰(?:놓고)?|설정(?:해|하고|하고서)?|변경(?:해|하고)?|만들어|해|올려|내려|낮춰|높여|켜|꺼|해줘|시작(?:해|하고)?)\s*(?:주세요|주고|줘|서)?|하자|하고|해서)?/;
  function quantity(line, kind, re) {
    const m = re.exec(line);
    if (!m) return null;
    const value = Number(m[1]);
    const n = m[0].trimEnd().length,
      tail = line.slice(n);
    // No covert clamping or unit conversions. Keep parity with the sliders.
    if (!Number.isFinite(value) || /^(?:°?\s*(?:f|fahrenheit|km\/h|mph|ft\/s)\b|[a-z/%°])/i.test(tail))
      fail();
    if (kind === 'ambient' || kind === 'cadr' || kind === 'initialPM') {
      // A suffix in the wrong units must never reach the action parser.
      if (
        !Number.isInteger(value * (kind === 'initialPM' ? 10 : 1)) ||
        (kind === 'initialPM' && (value < 0 || value > 500)) ||
        /^\s*(?:[a-zμ]+\s*\/|(?:ppm|ppb|mg|μg|ug|ng|m3|w|kw|cfm)\b|%)/i.test(tail)
      )
        fail(kind === 'initialPM' ? 'homeDustStart' : kind === 'ambient' ? 'homeDust' : 'homeCadr');
      return { kind, value, n, numeric: true };
    }
    const resolution = { temperature: 2, humidity: 1, air: 10 }[kind];
    if (!Number.isInteger(value * resolution)) fail('roomStep');
    return { kind, value, n, numeric: true };
  }
  function part(text) {
    const prefix = /^(?:please\s+)?(?:set\s+|change\s+)?(?:the\s+)?/.exec(text)[0];
    const line = text.slice(prefix.length);
    const hours =
      /^(?:(?:(?:시계|시각|시작\s*시각|시간)\s*(?:을|를)?|(?:clock|start time|time)\b\s*(?:to|at)?)\s*[:=]?\s*|(?:start at|at|from)\s+|지금은\s*)?/.exec(
        line,
      )[0];
    let stamp;
    try {
      stamp = P.leadingTime(line.slice(hours.length));
    } catch {
      fail('roomClock');
    }
    let token;
    if (stamp) token = { kind: 'clock', value: stamp.at, n: hours.length + stamp.length, numeric: true };
    // "온도 2도 내려" is relative, while "온도 24도로 내려" sets a target.
    // Requiring the verb or English "by" prevents silently treating an
    // out-of-range absolute set point as an increment.
    if (!token) {
      const ko =
        /^(?:(?:(?:실내|방|거실)\s*)?온도(?:를)?\s*)?(\d+(?:\.\d+)?)\s*도(?:만)?\s*(낮춰|내려|올려|높여|낮추고|내리고|올리고|높이고)\s*(?:줘|주세요|서)?/.exec(
          line,
        );
      const en =
        /^(lower|raise|increase|decrease)\s+(?:the\s+)?(?:(?:room|indoor)\s+)?temperature\s+by\s+(\d+(?:\.\d+)?)\s*(?:degrees?\s*(?:celsius\b|c\b)?|°\s*c\b|c\b)/.exec(
          line,
        );
      if (ko || en) {
        const value = Number(ko ? ko[1] : en[2]);
        if (!Number.isInteger(value * 2)) fail('roomStep');
        const down = ko ? /^(?:낮|내)/.test(ko[2]) : /^(?:lower|decrease)/.test(en[1]);
        token = { kind: 'temperature', value: { by: down ? -value : value }, n: (ko || en)[0].trimEnd().length };
      }
    }
    if (!token) {
      const series =
        /^(?:서울|seoul)\s*(?:초미세먼지|pm\s*2\.5)\s*(?:자료|기록|on|[:=])?\s*(\d{4}-\d{2}-\d{2})/.exec(
          line,
        );
      if (series) token = { kind: 'ambient', value: series[1], n: series[0].length, numeric: true };
    }
    if (!token)
      token =
        quantity(line, 'initialPM', entryParticles) ||
        quantity(line, 'ambient', particles) ||
        quantity(line, 'cadr', cleanAir) ||
        quantity(line, 'temperature', temperature) ||
        quantity(line, 'temperature', /^([+-]?\d+(?:\.\d+)?)\s*(?:°\s*c\b|도|degrees?\s*(?:celsius\b|c\b)|c\b)/) ||
        quantity(line, 'humidity', humidity) ||
        quantity(line, 'humidity', /^(\d+(?:\.\d+)?)\s*%\s*(?:rh\b|humidity\b|습도)/) ||
        quantity(line, 'air', speed) ||
        quantity(line, 'air', /^([+-]?\d+(?:\.\d+)?)\s*(?:m\s*\/\s*s(?:ec)?\b|미터\s*\/\s*초)/);
    if (!token) {
      const controls = [
        [
          'lights',
          'auto',
          /^(?:(?:실내|방|거실)?\s*(?:조명|전등|불)(?:은|을)?\s*자동(?:으로)?|(?:lights?|lighting)\s+(?:to\s+)?auto(?:matic)?\b)/,
        ],
        [
          'lights',
          'on',
          /^(?:(?:실내|방|거실)?\s*(?:조명|전등|불)(?:을|은)?\s*(?:켜(?:고|서|기|짐)?|키고|키기)\s*(?:주세요|줘)?|(?:turn\s+on\s+(?:the\s+)?lights?|(?:turn\s+)?(?:the\s+)?lights?\s+(?:to\s+)?on)\b)/,
        ],
        [
          'lights',
          'off',
          /^(?:(?:실내|방|거실)?\s*(?:조명|전등|불)(?:을|은)?\s*(?:끄고|끄기|꺼(?:서|짐)?)\s*(?:주세요|줘)?|(?:turn\s+off\s+(?:the\s+)?lights?|(?:turn\s+)?(?:the\s+)?lights?\s+(?:to\s+)?off)\b)/,
        ],
        [
          'sky',
          'rain',
          /^(?:(?:창밖(?:에(?:는)?)?|밖에|날씨(?:를|는)?)?\s*비(?:가)?\s*(?:오는\s*날|오는|오게|오고|내리게|내리는\s*날|내려|로)|(?:make it rain|rainy(?: weather)?|rain outside|rain)\b)/,
        ],
        [
          'sky',
          'snow',
          /^(?:(?:창밖(?:에(?:는)?)?|밖에|날씨(?:를|는)?)?\s*눈(?:이)?\s*(?:오는\s*날|오는|오게|오고|내리게|내리는\s*날|내려|으로)|(?:let it snow|snowy(?: weather)?|snow outside|snow)\b)/,
        ],
        [
          'sky',
          'cloudy',
          /^(?:(?:창밖|날씨(?:를|는)?)?\s*흐(?:리게|림|린\s*날)|(?:make it cloudy|overcast|cloudy(?: weather)?)\b)/,
        ],
        [
          'sky',
          'clear',
          /^(?:(?:창밖|날씨(?:를|는)?)?\s*맑(?:게|음|은\s*날)|(?:make it sunny|clear skies|sunny|clear weather)\b)/,
        ],
      ];
      for (const [kind, value, pattern] of controls) {
        const m = pattern.exec(line);
        if (!m) continue;
        token = { kind, value, n: m[0].trimEnd().length };
        break;
      }
    }
    if (!token) return null;
    const rest = line.slice(token.n);
    const until = token.kind === 'clock' && /^까지/.test(rest);
    const tail = until ? rest.slice(2) : rest;
    const chg = token.numeric || token.kind === 'sky' || token.value === 'auto' ? suffix.exec(tail)[0] : '';
    const n = prefix.length + token.n + (until ? 2 : 0) + chg.trimEnd().length;
    return { ...token, n, until };
  }
  const budgetPrefix =
    /^(?:(?:초미세먼지|pm\s*2\.5)\s*)?(?:들숨\s*(?:목표|한도)|inhaled (?:mass )?(?:budget|target))\s*(?:를|를?\s*[:=]|of\s*)?(\d+(?:\.\d+)?)\s*(?:μg|µg|ug|마이크로그램)(?:으로|로)?(?:\s*,\s*|\s+)/iu;
  function parse(raw) {
    let text = P.normalize(numbers(raw))
      .replace(/[.!?]+$/u, '')
      .trim();
    const edit = {};
    for (;;) {
      const item = part(text);
      if (!item) break;
      const { kind, value, n, until } = item;
      if (Object.hasOwn(edit, kind)) fail('roomDuplicate');
      edit[kind] = value;
      if (until) edit.until = true;
      const tail = text.slice(n);
      if (tail && !/^[\s,;·+]|^그리고|^하고/.test(tail)) fail();
      // Only one settings block. Never discard a following activity.
      text = tail
        .replace(/^[\s,;·+]+/, '')
        .replace(/^(?:그리고|하고|그다음에?|(?:and\s+)?then\b|and\b|이후에?|후에?)\s*/, '')
        .trim();
      if (!text) break;
    }
    if (
      /미세먼지|청정기|pm\s*(?:2\.5|10)|\b(?:air cleaner|purifier|cadr)\b/i.test(
        text.replace(budgetPrefix, ''),
      )
    )
      fail('homeDust');
    // Do not silently execute the recognizable half of a mixed request.
    if (
      /(?:\d\s*°\s*f\b)|(?:^|\s)(?:온도|기온)\s*\d|실내\s*(?:환경|온도|[가-힣]+도(?=\s|,|$)|[\d.]+\s*(?:°|도))|방\s*온도|에어컨|냉방|조명|전등|불(?:을)?\s*(?:켜|꺼|끄)|습도|풍속|창밖(?:에)?\s*(?:눈|비)|(?:비|눈)(?:가|이)?\s*(?:오게|오는|와서|오면|내리|내려)|\b(?:lights?|thermostat|room temperature|humidity|air speed|air conditioner|ac|make it rain|rainy|snowy)\b/i.test(
        text,
      )
    )
      fail();
    return Object.keys(edit).length ? { edit, text } : null;
  }
  function simulate(record, edit) {
    const { clock, until, temperature, humidity, air, lights = record.lights, sky = record.sky } = edit;
    let d = record.day,
      rebased = false,
      minutes = 0;
    if (clock != null && clock !== (d.start + d.at) % 1440) {
      if (!d.at && !d.events.length && !until) {
        // An empty day can start later without advancing the body clock.
        // Keep the distance already walked, even if it is under one minute.
        d = { ...d, start: clock, run: H.initial({ person: d.person, start: clock }).run };
        rebased = true;
      } else {
        minutes = (clock - d.start - d.at + 2880) % 1440;
        if (d.at + minutes > 1440) fail('time');
        for (let left = minutes; left > 0; left -= 240) d = H.wait(d, Math.min(240, left), record.position);
      }
    }
    const setting = temperature?.by == null ? temperature : d.temperature + temperature.by;
    const climate = H.climate(d, setting ?? d.temperature, humidity ?? d.humidity, air ?? d.air);
    let day = H.vent(climate, d.opening, d.maxAch, edit.ambient, edit.cadr);
    if (edit.initialPM != null) {
      if (!S.HomeParticles.canStart(day)) fail('homeDustLocked');
      day = S.HomeParticles.prime(day, { level: edit.initialPM });
    }
    return { day, lights, sky, minutes, rebased };
  }
  // An opt-in request opens the editable game panel. Reject mixed verbs
  // and unknown goals rather than silently dropping part of the prompt.
  function living(raw) {
    let text = raw
      .replace(/[.!?]+$/u, '')
      .trim()
      .toLowerCase();
    const marker =
      /스스로|알아서|자율\s*생활|자유\s*생활|(?:auto\s*play|live (?:on your own|autonomously))\b/iu;
    const budget = budgetPrefix.exec(text);
    if (!marker.test(text)) {
      if (budget || /들숨\s*(?:목표|한도)|inhaled (?:mass )?(?:budget|target)/i.test(text))
        fail('homeAirBudget');
      return null;
    }
    if (budget) text = text.slice(budget[0].length);
    // Require an explicit day type. The clock itself never implies
    // permission to mix a population forecast into the game score.
    const recall =
      /^(?:직전\s*활동(?:의)?\s*(?:(길이|시간)(?:까지|도|를|을)?|을)?\s*(?:기억하고|기억해서|반영해서)|(?:remember|use) (?:the )?(?:last|previous) activity(?: (duration|length))?(?: and)?)\s+/u;
    const first = recall.exec(text);
    if (first) text = text.slice(first[0].length);
    const hint =
      /^(평일|주말)(?:\s*(?:생활\s*)?(?:패턴|리듬))?(?:으로|처럼|에)?\s+|^(weekday|weekend)\s+/u.exec(text);
    const mode = hint
      ? { mode: ['주말', 'weekend'].includes(hint[1] || hint[2]) ? 'weekend' : 'weekday' }
      : {};
    if (budget) mode.airBudget = S.HomeAirGoal.validate(Number(budget[1]));
    if (hint) text = text.slice(hint[0].length);
    const after = recall.exec(text);
    if (first || after) {
      if (!hint || (first && after)) fail('homeAutoSyntax');
      if (after) text = text.slice(after[0].length);
      mode.history = true;
      const match = first || after;
      if (match[1] || match[2]) mode.duration = true;
    }
    const ko =
      /^(?:(?:집에서|혼자|이제부터)\s*)?(?:스스로|알아서|자율\s*생활|자유\s*생활)\s*(?:일상\s*)?(?:(?:생활|지내|살아)(?:하기|하자|해|기|자|봐|해봐)?\s*(?:줘|봐|보자)?|모드)?$/u;
    const en = /^(?:auto\s*play|live (?:on your own|autonomously))$/u;
    const qty =
      /(?:^\s*|(?<=\s))(?:for\s+)?(?:(\d{1,4}|한|두|세|an?|one|two|three)\s*(시간|hours?|h)(?:\s*(반|\d{1,3}\s*(?:분|min(?:utes?)?)))?|(\d{1,4})\s*(?:분|min(?:utes?)?))(?:\s*(?:간|동안))?/iu;
    const part = qty.exec(text);
    const action = part ? text.replace(qty, '').trim() : text;
    if (!ko.test(action) && !en.test(action)) fail('homeAutoSyntax');
    if (!part) return mode;
    const hours = { 한: 1, 두: 2, 세: 3, a: 1, an: 1, one: 1, two: 2, three: 3 };
    const minutes = part[4]
      ? Number(part[4])
      : 60 * (Object.hasOwn(hours, part[1]) ? hours[part[1]] : Number(part[1])) +
        (part[3] === '반' ? 30 : parseInt(part[3] || '0', 10));
    return { ...mode, minutes };
  }
  // Consume only complete inspection requests. A phrase containing
  // another activity must still reach the everyday action parser.
  function stanceTask(s) {
    let text = s
      .toLowerCase()
      .replace(/[.!?]+$/u, '')
      .trim();
    const eye =
      /(?:눈(?:을)?\s*(감은\s*(?:채(?:로)?|상태로)|감고|감기|감아|뜨고|뜬\s*채(?:로)?)|(?:with\s+)?(?:my\s+)?eyes?\s+(?:closed|open)|close\s+(?:my\s+)?eyes\s+and)/u;
    const pad =
      /(?:폼\s*(?:패드|매트)?|말랑한\s*(?:바닥|매트)|단단한\s*바닥|맨바닥)(?:\s*위)?(?:에서|에)?|(?:on\s+)?(?:(?:a|the)\s+)?(?:foam(?:\s+(?:pads?|mat))?|(?:rigid|hard)\s+(?:floor|ground))/u;
    const vision = eye.exec(text);
    if (vision) text = text.replace(eye, ' ');
    const surface = pad.exec(text);
    if (!surface && !vision) return;
    if (surface) text = text.replace(pad, ' ');
    text = text.replace(/\s+/gu, ' ').trim();
    const ko =
      /^(?:가만히\s*)?(?:서\s*(?:있(?:어|기|는)(?:\s*(?:줘|봐|자세))?|기|줘)|(?:선\s*)?(?:자세|균형|몸의\s*흔들림))(?:를|을)?(?:\s*(?:보기|보여\s*줘|분석))?$/u;
    const en =
      /^(?:show (?:me )?)?(?:(?:quiet |standing )?(?:balance|posture|sway)|stand(?:ing)?(?: still| quietly| upright)?|quiet standing)$/u;
    if (!ko.test(text) && !en.test(text)) return;
    const closed = /감|clos/u.test(vision?.[0] || '');
    const foam = /폼|말랑|foam/u.test(surface?.[0] || '');
    return (closed ? 'C' : 'O') + (foam ? 'F' : 'R');
  }
  // A trace is a request to inspect the proposed route, never a command
  // to apply it. Parse the underlying actions through the usual grammar.
  // A trailing request opens a read-only spatial comparison. Keep
  // the ordinary route parser in charge of every activity and setting.
  function roomRoute(s) {
    const face =
      /(?:^|[,;·]\s*|\s+(?:그리고|and)\s+)(?:코\s*앞\s*(?:공기|초?미세먼지)(?:를|을)?(?:\s*(?:추적|보여\s*줘|확대))?|(?:show\s+)?(?:air|PM2[.]5)\s+at\s+(?:my|the)\s+nose)[.!? ]*$/iu.exec(
        s,
      );
    if (face) return { text: s.slice(0, face.index).trim() || '30분 쉬기', key: 'face' };
    const breath =
      /(?:^|[,;·]\s*|\s+(?:그리고|and)\s+)(?:(?:들이마신\s*(?:공기\s*속\s*)?(?:초?미세먼지|먼지)|(?:초?미세먼지|PM2[.]5)\s*노출(?:량)?|호흡\s*경로)(?:를|을)?(?:\s*(?:추적(?:해\s*줘)?|보여\s*줘))?|(?:(?:show|trace)\s+)?(?:my\s+)?(?:inhaled\s+(?:PM2[.]5|particles|dust)|(?:PM2[.]5|particle)\s+exposure|air\s+breathed))[.!? ]*$/iu.exec(
        s,
      );
    if (breath) return { text: s.slice(0, breath.index).trim() || '30분 쉬기', key: 'inspired' };
    const m =
      /(?:^|[,;·]\s*|\s+(?:그리고|and)\s+)((?:집\s*안\s*)?(?:공기\s*(?:흐름|분포|지도)|(?:초?미세먼지|이산화탄소|CO[₂2]|PM2[.]5)\s*(?:분포|지도))(?:를|을)?(?:\s*보여\s*줘)?|(?:show\s+)?(?:the\s+)?(?:air\s*flow|air\s+map|(?:CO[₂2]|PM2[.]5)\s+map))[.!? ]*$/iu.exec(
        s,
      );
    if (!m) return null;
    const text = s.slice(0, m.index).trim();
    return { text: text || '30분 쉬기', key: /이산화탄소|CO[₂2]/iu.test(m[1]) ? 'co2' : 'pm' };
  }
  function foodRoute(input) {
    const suffix =
      /(?:[,;·]\s*|\s+(?:그리고|and)\s+)(?:(?:(?:첫(?:\s*번째)?|마지막|(\d+)\s*번째)\s*(?:한\s*)?|한\s*)입(?:을)?\s*추적(?:해\s*줘)?|trace (?:(?:the )?(?:a |first |last )?bite|bite\s+(\d+)))[.!?]*\s*$/iu.exec(
        input,
      );
    if (!suffix) return null;
    const text = input.slice(0, suffix.index).trim();
    if (!text) fail('foodTraceSyntax');
    const digits = suffix[1] ?? suffix[2];
    const number = digits ? Number(digits) : /마지막|last/iu.test(suffix[0]) ? 'last' : 'first';
    if (digits && (!Number.isSafeInteger(number) || number < 1)) fail('foodTraceRange');
    return { text, number };
  }
  function urineRoute(input) {
    const text = input
      .trim()
      .replace(/[.!?]+$/u, '')
      .trim();
    const suffix =
      /(?:[,;·]\s*|\s+(?:그리고|and)\s+)(?:(?:요당|소변)\s*(?:1\s*분\s*치\s*)?추적|trace (?:urine glucose|(?:one|1) minute of urine))$/iu.exec(
        text,
      );
    let body = suffix ? text.slice(0, suffix.index).trim() : text;
    // Do not turn "한 시간 쉬" (rest for an hour) into a void.
    // Only disambiguate bare 쉬 after an explicit delay and urine cue.
    if (suffix)
      body = body
        .replace(/((?:뒤|후)(?:에)?\s*)쉬$/u, '$1소변 보기')
        .replace(/((?:시간|분)\s*)쉬$/u, '$1휴식');
    const question =
      /(?:소변(?:을?\s*(?:볼|보는)\s*때|에서|의|으로|에)?|쉬를?\s*(?:할|하는|눌)\s*때|배뇨\s*(?:시|할\s*때))\s*(?:상태에\s*따라\s*)?(?:요당|(?:포도)?당(?:분)?)(?:이|의|은|을)?\s*(?:(?:농도|비율|양)(?:이|은|을|까지)?\s*)?(?:(?:얼마나|얼마|몇\s*퍼센트)(?:\s*나올까|\s*나와|일까|야|인지|죠)?|알려\s*줘|보여\s*줘)?(?:\s*맞추고\s*내부\s*시뮬(?:레이션)?까지(?:\s*해\s*줘)?)?$/u.exec(
        body,
      );
    if (question) return { text: body.slice(0, question.index) + '소변 보기', showSample: true };
    const english = /\s+and\s+(?:check|show|measure)\s+(?:my\s+)?urine glucose$/iu.exec(body);
    if (english && /\b(pee|void|urinate)\b/iu.test(body))
      return { text: body.slice(0, english.index).trim(), showSample: true };
    return suffix && body ? { text: body } : null;
  }
  async function read(raw, record, analyze) {
    const s = raw.normalize('NFKC').trim();
    if (s.length > P.MAX_LENGTH) fail('long');
    const range = S.HomeRanges?.request(s);
    if (range) return { menu: 'particles', range };
    if (S.HomeUroflow?.request(s)) return { uroflow: true };
    const night = S.HomeNightView?.request(s);
    if (night) return { night };
    const wrist = S.HomeWatch?.request(s);
    if (wrist) return { wrist };
    const dew = S.HomeDew?.request(s);
    if (dew) {
      if (!dew.text) return { dew };
      if (S.HomeDew.request(dew.text)) fail('dewSyntax');
      const nested = await read(dew.text, record, analyze);
      const plan = nested.dew?.plan ?? nested;
      if (
        !plan.jobs?.some((job) => !job.visit && job.id !== 'window') ||
        plan.suggested ||
        plan.condition ||
        plan.airMap ||
        plan.foodTrace ||
        plan.urineTrace
      )
        fail('dewSyntax');
      return { dew: { ...dew, plan } };
    }
    const forehead = S.HomeForeheadView?.request(s);
    if (forehead) return { forehead };
    const pupil = S.HomePupil?.request(s);
    if (pupil) return { pupil };
    if (
      /^(?:(?:공기\s*)?청정기(?:\s*(?:설정|보기|확대|보여\s*줘))?|(?:(?:show|inspect|view)\s+)?(?:the\s+)?(?:air\s+(?:cleaner|purifier)|purifier))[.!? ]*$/iu.test(
        s,
      )
    )
      return { menu: 'particles', device: true };
    if (
      /^(?:(?:실외|실내|서울|바깥|outdoor|indoor)\s*)?(?:초?미세먼지|공기\s*청정기|pm\s*2\.5|particle exposure|air purifier|cadr)(?:\s*(?:설정|보기|보여\s*줘|settings))?[.!? ]*$/iu.test(
        s,
      )
    )
      return { menu: 'particles' };
    if (
      /^(?:집\s*설정|환경\s*설정|환경|집안\s*환경|(?:실내\s*)?(?:날씨|조명)\s*설정|home settings|settings|environment)[.!?]*$/iu.test(
        s,
      )
    )
      return { menu: 'time' };
    if (
      /^(?:(?:(?:방|실내)\s*)?(?:온도|습도|풍속|에어컨|냉방)(?:\s*(?:설정|조절|(?:낮춰|높여|켜)\s*줘|켜기))?|(?:turn on (?:the )?)?(?:air conditioner|ac)|climate|room settings)[.!?]*$/iu.test(
        s,
      )
    )
      return { menu: 'air' };
    if (
      /^(?:(?:창가(?:의)?\s*바람|커튼(?:의)?\s*(?:움직임|바람))(?:(?:을|이)?\s*(?:보여\s*줘|보기|볼래))?|(?:show\s+(?:me\s+)?)?(?:the\s+)?(?:window breeze|curtain movement|curtain breeze))[.!? ]*$/iu.test(
        s,
      )
    )
      return { breeze: true };
    if (
      /^(?:(?:실내\s*)?(?:공기|환기|창문\s*설정|이산화탄소|co[2₂])|window settings|air quality|room co2|ventilation)[.!? ]*$/iu.test(
        s,
      )
    )
      return { menu: 'window' };
    if (
      /^(?:(?:서\s*있는\s*)?(?:자세|몸(?:의)?\s*흔들림|미세\s*움직임|균형)(?:을|를|이)?\s*(?:보기|분석|측정|보여\s*줘|어때)?|(?:show\s+(?:me\s+)?(?:my\s+)?)?(?:standing\s+(?:posture|balance)|quiet\s+standing|postural\s+sway))[.!?]*$/iu.test(
        s,
      )
    )
      return { stance: true };
    const reference =
      /^(?:(?:평소|기준)\s*머리\s*속도|baseline\s+head\s+speed)\s*(?:[:=]\s*)?([+-]?\d+(?:\.\d+)?)\s*(?:mm\s*\/\s*(?:s|초)|밀리미터\s*\/\s*초)\s*(?:[,，]\s*)?(.*)$/iu.exec(
        s,
      );
    if (reference) {
      const baseline = Number(reference[1]);
      const task = /^[.!?]*$/u.test(reference[2]) ? 'OR' : stanceTask(reference[2]);
      if (!task || !(baseline >= 4 && baseline <= 11 && Number.isInteger(baseline * 10))) fail('stanceSpeed');
      return { stance: true, baseline, task };
    }
    const task = stanceTask(s);
    if (task) return { stance: true, task };
    const shirt =
      /^(?:(면|폴리에스터|폴리|cotton|polyester)\s*)?(?:티?셔츠|옷)(?:의|에|이|가)?\s*(?:(?:땀(?:이)?|수분|젖은\s*정도|남은\s*땀)(?:을|를)?\s*)?(?:(?:얼마나\s*)?(?:젖었어|남았어|남아|찼어)|비교|입어|(?:분포|지도)?\s*(?:보여\s*줘|보기)?)[?.!]*$/iu.exec(
        s,
      ) ||
      /^(?:show\s+(?:me\s+)?(?:the\s+)?|wear\s+(?:a\s+)?|compare\s+)?(?:(cotton|polyester)\s+)?(?:t-?)?shirt(?:s|\s+(?:moisture|water|sweat)(?:\s+map)?)?[?.!]*$/iu.exec(
        s,
      );
    if (shirt || /^(?:how wet is (?:my|the) shirt|옷에\s*땀이?\s*얼마나\s*남았어)[?.!]*$/iu.test(s)) {
      const material = shirt?.[1]?.toLowerCase();
      return {
        shirt: {
          fabric: material ? (['면', 'cotton'].includes(material) ? 'cotton' : 'polyester') : null,
          map: /지도|분포|map/i.test(s),
        },
      };
    }
    const weather = I.weather(s);
    if (weather) return { sky: weather };
    const text = I.link(s)?.request || s;
    const air = roomRoute(text);
    const food = !air && foodRoute(text);
    const trace = !air && urineRoute(food?.text ?? text);
    const direct = air?.text ?? trace?.text ?? food?.text ?? text;
    const inspection = air ? { airMap: air.key } : food ? { foodTrace: food.number } : {};
    const span = S.HomeOvernight?.interval(direct);
    async function overnight(goal, edit) {
      const setup = edit ? simulate(record, edit) : null;
      const options = await S.HomeOvernight.resolve(goal, setup?.day ?? record.day, analyze);
      return {
        ...inspection,
        overnight: trace && !food ? { ...options, urineTrace: true } : options,
        ...(setup ? { setup } : {}),
      };
    }
    if (span) return overnight(span.goal, span.edit);
    const request = parse(direct);
    const goal = S.HomeOvernight?.request(request?.text ?? direct);
    if (goal) return overnight(goal, request?.edit);
    const route = async (source, day) => {
      const action = await S.HomeResponse.read(source, day, analyze, true);
      if (action.jobs?.some((j) => j.wipe)) {
        if (
          food ||
          air ||
          trace ||
          action.suggested ||
          action.condition ||
          !action.jobs.some((j) => !j.visit && j.id !== 'window')
        )
          fail('dewSyntax');
        return { dew: { mode: 'route', plan: action } };
      }
      if (food) {
        if (
          !action.condition &&
          !action.jobs?.some((j) => j.input?.kind === 'meal' && j.input.duration && !j.input.drinkRate)
        )
          fail('foodTraceSyntax');
        return { ...action, ...inspection };
      }
      if (air) {
        if (!action.condition && !action.jobs?.some((j) => !j.visit && j.id !== 'window'))
          fail('airMapSyntax');
        return { ...action, ...inspection };
      }
      if (!trace) return action;
      if (!action.condition && !action.jobs?.some((j) => !j.visit && j.id !== 'window')) fail('traceSyntax');
      return { ...action, urineTrace: trace.showSample ? 'sample' : true };
    };
    const tasks = S.HomeTasks?.request(request?.text ?? direct);
    if (tasks)
      return {
        tasks,
        ...inspection,
        ...(trace && !food ? { urineTrace: true } : {}),
        ...(request ? { setup: simulate(record, request.edit) } : {}),
      };
    const auto = living(request?.text ?? direct);
    if (air && (auto || (request && !request.text))) fail('airMapSyntax');
    if ((food || trace) && (auto || (request && !request.text)))
      fail(food ? 'foodTraceSyntax' : 'traceSyntax');
    if (!request) return auto ? { living: auto } : route(direct, record.day);
    const setup = simulate(record, request.edit);
    if (auto?.airBudget && request.edit.cadr != null) fail('homeAirConflict');
    if (auto) return { living: auto, setup };
    if (!request.text) return { jobs: [], setup };
    const action = await route(request.text, setup.day);
    if (action.sky) fail('roomSyntax');
    if (action.dew) return { dew: { ...action.dew, plan: { ...action.dew.plan, setup } } };
    return {
      jobs: action.id ? [{ id: action.id, visit: true }] : action.jobs,
      ...(action.condition ? { condition: action.condition } : {}),
      suggested: action.suggested,
      ...inspection,
      ...(action.urineTrace ? { urineTrace: action.urineTrace } : {}),
      setup,
    };
  }
  S.HomeCommand = Object.freeze({ parse, simulate, read });
})(globalThis);
