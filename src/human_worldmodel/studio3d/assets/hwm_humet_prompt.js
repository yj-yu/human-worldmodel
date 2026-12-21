/* A bounded language for the study's hourly event inputs. Reject unparsed
 * fragments and quantities. A failed edit cannot replace the active plan. */
(function (S) {
  'use strict';
  const request = (input) => {
    if (typeof input !== 'string' || input.length > S.ScenarioPrompt.MAX_LENGTH) return null;
    const text = input.normalize('NFKC').trim();
    if (/^(?:대사\s*외부\s*시험|(?:metabolic|humet)\s+transfer)[.!?]?$/iu.test(text))
      return { text: '', train: false, external: true };
    if (/^(?:대사\s*학습법\s*비교|(?:metabolic|humet)\s+(?:loss|objective)\s+comparison)[.!?]?$/iu.test(text))
      return { text: '', train: false, methods: true };
    const repeat = /^(?:대사\s*연속\s*학습|(?:metabolic|humet)\s+rollout\s+training)(?:[\s,:.?!]+|$)/iu;
    if (repeat.test(text)) return { text: text.replace(repeat, '').trim(), train: true, trajectory: true };
    const prefix =
      /^(?:대사\s*(?:학습|비교|실험)|(?:metabolic|metabolism)\s+(?:lab|training|study)|humet)(?:[\s,:.?!]+|$)/iu;
    return prefix.test(text)
      ? {
          text: text.replace(prefix, '').trim(),
          train: /^(대사\s*학습|(?:metabolic|metabolism)\s+training)/iu.test(text),
        }
      : null;
  };
  const number = (x) => ({ 한: 1, 두: 2, 세: 3, 네: 4, one: 1, two: 2, three: 3, four: 4 })[x] ?? Number(x);
  const actions = [
    [
      'formula',
      /^(?:(?:영양|영양식|표준)\s*음료|유동식|(?:nutrition(?:al)? |formula )(?:drink|shake)|formula|liquid meal|sld)/u,
    ],
    ['glucose', /^(?:포도당\s*(?:음료|용액)?|glucose(?: drink)?|ogtt)/u],
    ['lipid', /^(?:고지방\s*(?:음료|식이)|(?:high[- ]fat|lipid)(?: drink)?|oltt)/u],
    ['cycling', /^(?:실내\s*자전거|자전거(?:\s*운동)?|사이클|cycling|cycle|ride(?: a)? bike|bike)/u],
    ['cold', /^(?:한랭\s*자극|냉\s*자극|cold(?: (?:exposure|stress))?)/u],
    ['none', /^(?:추가\s*없음|쉬기|휴식|없음|nothing|none|rest|no event)/u],
  ];
  // A draw requires its own time. Adjacent assays within a draw may share it.
  // Bare "glucose" still means the drink when it has no numeric reading.
  const measures = [
    /^(?:혈당|포도당\s*수치|blood\s+glucose|glucose\s+reading)/u,
    /^(?:인슐린|insulin)/u,
    /^(?:젖산|lactate)/u,
  ];
  function parse(text) {
    if (typeof text !== 'string' || text.length > 240) return { error: 'unsupported' };
    let left = text
        .normalize('NFKC')
        .trim()
        .toLowerCase()
        .replace(/[.!?]+$/u, '')
        .trim(),
      prev = -1;
    const plan = Array(4).fill('none');
    const seen = new Set(),
      updates = [];
    let lastDraw = false;
    const next = () => {
      if (!left.trim()) return true;
      const connector = left.match(/^(?:\s*[,;→]+\s*|\s*(?:그리고|이어서|다음에|다음|then\b|and\b)\s*|\s+)/u);
      if (!connector) return false;
      left = left
        .slice(connector[0].length)
        .replace(/^(?:then|and|그리고)\s+/u, '')
        .trimStart();
      return !!left;
    };
    while (left) {
      let at = prev + 1;
      const clock = left.match(
        /^(?:at\s*)?(?:(?:오후\s*)?([0-9]{1,2})(?::00|시(?:에)?|\s*p\.?m\.?)|정오(?:에)?|점심(?:에)?|noon|lunch)\s*/u,
      );
      const relative = left.match(
        /^(?:after\s+([0-9]+|one|two|three|four)\s*(?:hours?|hrs?|h)|([0-9]+|한|두|세|네|one|two|three|four)\s*(?:시간|hours?|hrs?|h)\s*(?:뒤(?:에)?|후(?:에)?|later))[\s,]*/u,
      );
      if (clock) {
        const h = clock[1] == null ? 12 : Number(clock[1]);
        at = h >= 1 && h <= 3 && /(오후|p\.?m)/u.test(clock[0]) ? h : h - 12;
        left = left.slice(clock[0].length);
      } else if (relative) {
        const delta = number(relative[1] || relative[2]);
        if (!delta) return { error: 'order' };
        at = Math.max(0, prev) + delta;
        left = left.slice(relative[0].length);
      }
      const i = measures.findIndex((rx) => rx.test(left));
      if (i !== -1) {
        if (!clock && !relative) {
          if (!lastDraw) return { error: 'draw' };
          at = prev;
        }
        if (at < 1 || at > 3 || at < prev || updates.some((x) => x.hour === at && x.index === i))
          return { error: 'draw' };
        left = left.replace(measures[i], '');
        const reading = left.match(/^\s*(?:은|는|이|가|=|:|of|is)?\s*(\d{1,3}(?:\.\d{1,4})?)(?![\d.])/u);
        if (!reading) return { error: 'draw' };
        const value = Number(reading[1]);
        const [min, max] = S.Humet.limits[i];
        if (value < min || value > max) return { error: 'range', index: i };
        left = left
          .slice(reading[0].length)
          .replace(i === 1 ? /^\s*(?:μ|µ|u)i?u\s*\/\s*ml/u : /^\s*mg\s*\/\s*dl/u, '');
        updates.push({ hour: at, index: i, value });
        lastDraw = true;
        prev = at;
        if (!next()) return { error: 'draw' };
        continue;
      }
      lastDraw = false;
      if (at < 0 || at > 3) return { error: 'time' };
      if (seen.has(at) || at < prev) return { error: 'order' };
      const verb = left.match(/^(?:drink|have|take)\s+/u);
      if (verb) left = left.slice(verb[0].length);
      const pair = actions.find(([, rx]) => rx.test(left));
      if (!pair) return { error: 'unsupported' };
      const [event, rx] = pair;
      if (verb && ['cold', 'cycling', 'none'].includes(event)) return { error: 'unsupported' };
      left = left.replace(rx, '');
      if (!['cycling', 'cold', 'none'].includes(event)) {
        left = left.replace(
          /^(?:을|를)?\s*(?:마신다|마신\s*(?:후|뒤)(?!\s*[에])|마시기|섭취(?:하고|하기)?|먹기|먹고|마시고|마셔요)/u,
          '',
        );
      } else if (event === 'cycling') {
        left = left.replace(/^(?:을|를)?\s*(?:타기|탄다|타고|타요)/u, '');
      }
      seen.add(at);
      plan[at] = event;
      prev = at;
      if (!next()) return { error: 'unsupported' };
    }
    if (updates.length) return seen.size ? { plan, updates } : { updates };
    return seen.size ? { plan } : { error: 'empty' };
  }
  S.HumetPrompt = Object.freeze({ request, parse });
})(globalThis.HWMStudio);
