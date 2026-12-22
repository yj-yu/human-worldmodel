/* Bounded natural-language control for one level walk. Extract an ordered
 * list of commands, never a row in a set of example trajectories. */
(function (S) {
  'use strict';
  const R = S.Rhythm;
  const prefix =
    /^(?:보행과?\s*호흡(?:\s*리듬)?|호흡\s*리듬|걸음과?\s*호흡|호흡\s*보행|breathing\s+rhythm|walk\s+and\s+breathe|guided\s+walk)(?:[\s,|:]+|$)/iu;
  const order =
    /(?:걸음(?:에|마다|당|\s*\/)|보마다|steps?\s*(?:\/|per|for each)\s*breath|(?:breathe|breath)\s+(?:once\s+)?every)/iu;
  const wordMap = {
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    세: 3,
    셋: 3,
    삼: 3,
    네: 4,
    넷: 4,
    사: 4,
    다섯: 5,
    오: 5,
    여섯: 6,
    육: 6,
    일곱: 7,
    칠: 7,
    여덟: 8,
    팔: 8,
  };
  const numbers = (s) =>
    s
      .replace(/\b(three|four|five|six|seven|eight)\b/giu, (_, k) => String(wordMap[k.toLowerCase()]))
      .replace(/(다섯|여섯|일곱|여덟|세|셋|삼|네|넷|사|오|육|칠|팔)(?=\s*(?:걸음|초|보(?:마다|에|당)))/gu, (k) =>
        String(wordMap[k]),
      );
  function request(raw) {
    if (typeof raw !== 'string' || raw.length > S.ScenarioPrompt.MAX_LENGTH) return null;
    const s = raw.normalize('NFKC').trim();
    if (prefix.test(s)) return { text: s.replace(prefix, '') };
    if (order.test(s) && /(?:숨|호흡|breath)/iu.test(s)) return { text: s };
    return null;
  }
  function fail(reason) {
    throw new RangeError(reason);
  }
  const number = String.raw`\d+(?:\.\d+)?`;
  const token = new RegExp(
    String.raw`(?:시속\s*)?(${number})\s*(?:km\s*\/\s*h(?:r)?|kmh|kph|킬로미터|km|키로)(?:로|의)?|(?:시속\s*)(${number})(?:로)?|(?:(after|at|in)\s+)?(${number})\s*(?:seconds?|secs?|s\b|초)\s*(후에?|뒤에?|지나(?:서)?|에|부터|later)?|(${number})\s*(?:걸음|보(?=마다|에|당|로|\s|$)|steps?\b)(?:씩|마다|에|당|으로는|으로|로)?`,
    'giu',
  );
  function strip(s) {
    return s
      .replace(/한\s*(?:번|호흡|숨)|1\s*(?:번|회|호흡)/gu, ' ')
      .replace(
        /숨쉬기|숨(?:을|은요|은)?|호흡(?:을|은|의|할\s*때|당|마다|해(?:줘|요|서|봐)?|하고|하다가|하기)?|번씩|리듬(?:을|은)?/gu,
        ' ',
      )
      .replace(
        /(?:걸어(?:서|요|줘)?|걷(?:고|기|다가|는\s*동안|는|다|으면서|자|습니다)?|걸으면서|걸을\s*때|쉬(?:었다가|다가|고|기|자|어(?:봐|요|줘)?|면서|는|다)?|마시(?:고|기)?|해(?:봐|줘|요|서)?|변경(?:해|하고)?|바꿔(?:줘|요|서)?|바꾸(?:고|기)|다음에는|그다음|그\s*다음|그\s*후|그리고|처음엔|처음에|속도|한번|번|으로|로|씩|에서|에|당|마다|줘)/gu,
        ' ',
      )
      .replace(
        /\b(?:per|one|a|at|walk|walking|while|take|breathe|breathing|breath|once|every|and|then|switch|to|change|for|each|from|with|the|start|of|on)\b/giu,
        ' ',
      )
      .replace(/[\s,.;:/|→+!?]+/gu, '');
  }
  function parse(raw) {
    if (typeof raw !== 'string' || raw.length > S.ScenarioPrompt.MAX_LENGTH) fail('length');
    let text = numbers(raw.normalize('NFKC').trim().replace(prefix, ''));
    if (/(?:^|[^0-9])\.\d|\d[,.]\d+[,.]\d|\d,\d/u.test(text)) fail('syntax');
    const append = /^(?:지금부터|지금|from\s+now|now)(?:[\s,|:]+|$)/iu.test(text);
    text = text.replace(/^(?:지금부터|지금|from\s+now|now)(?:[\s,|:]+|$)/iu, '');
    let speed = null,
      at = 0,
      timed = false;
    const changes = [];
    const rest = text.replace(token, (_, km, si, rel, delay, end, count) => {
      if (km != null || si != null) {
        if (append || speed != null || changes.length) fail('speed');
        speed = Number(km ?? si);
        if (speed < R.limits.speed[0] || speed > R.limits.speed[1]) fail('speed');
      } else if (delay != null) {
        if (timed || !changes.length || !(Number(delay) > 0) || (!end && !rel)) fail('time');
        const absolute = rel?.toLowerCase() === 'at' || end === '에' || end === '부터';
        const next = (absolute ? 0 : at) + Number(delay);
        if (Math.abs(next * 1000 - Math.round(next * 1000)) > 1e-7) fail('time');
        if (next <= at || next >= R.maxDuration) fail('time');
        timed = true;
        at = Math.round(next * 1000) / 1000;
      } else {
        if (changes.length && !timed) fail('time');
        const steps = Number(count);
        if (steps < R.limits.steps[0] || steps > R.limits.steps[1]) fail('steps');
        if (changes.length >= R.maxActions) fail('length');
        changes.push({ at, steps });
        timed = false;
      }
      return ' ';
    });
    if (!changes.length || timed || strip(rest)) fail('syntax');
    return { changes, speed, append };
  }
  function edit(current, t, future) {
    const at = Math.round(t * 1000) / 1000;
    const out = [
      ...current.filter((c) => c.at < at),
      ...future.map((c) => ({ at: Math.round((c.at + at) * 1000) / 1000, steps: c.steps })),
    ];
    if (out.length > R.maxActions) fail('length');
    if (out.at(-1).at >= R.maxDuration) fail('time');
    return out;
  }
  S.RhythmLanguage = Object.freeze({ request, parse, edit });
})(globalThis.HWMStudio);
