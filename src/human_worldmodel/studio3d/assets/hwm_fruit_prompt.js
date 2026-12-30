/* Narrow, bilingual recognition for the controlled fruit challenge.
 * Reject unsupported quantities and unmatched instructions. */
(function (S) {
  'use strict';
  const F = S.FruitModel;
  const options = [
    ['CONTROL', /^(?:포도당(?:\s*음료)?|glucose(?:\s*drink)?|control)$/iu],
    ['PRODUCT', /^(?:(?:기본\s*)?스무디|(?:standard\s+)?smoothie|product)$/iu],
    ['SLOW', /^(?:느린\s*(?:섭취|스무디)|스무디\s*천천히|slow(?:\s+smoothie)?)$/iu],
    ['DOSE', /^(?:작은\s*스무디|적은\s*양|소량|small(?:\s+smoothie)?|smaller\s+serving|dose)$/iu],
    ['FIBRE', /^(?:이눌린(?:\s*추가)?|섬유질\s*추가|(?:added\s+)?inulin|fib(?:re|er))$/iu],
    ['WHOLE', /^(?:통\s*과일|whole(?:\s+fruit)?)$/iu],
    ['BLEND', /^(?:갈아\s*마신\s*과일|간\s*과일|blend(?:ed\s+fruit)?)$/iu],
  ];
  function read(text, current = 'capillary') {
    if (!['capillary', 'sensor'].includes(current)) throw new RangeError('channel');
    if (typeof text !== 'string' || text.length > 220) throw new RangeError('sentence');
    let command = text
      .normalize('NFKC')
      .trim()
      .replace(/[.!。]$/u, '')
      .trim();
    if (!command) throw new RangeError('sentence');
    const sensor = /^(?:연속혈당계|센서|CGM|sensor)(?:\s*:\s*|\s+)/iu;
    const meter = /^(?:손끝(?:\s*채혈)?|채혈|meter)(?:\s*:\s*|\s+)/iu;
    const channel = sensor.test(command) ? 'sensor' : meter.test(command) ? 'capillary' : current;
    command = command.replace(channel === 'sensor' ? sensor : meter, '').trim();
    if (/^(?:섭취\s*속도(?:\s*비교)?|천천히\s*마시면|pace|drinking speed)$/iu.test(command))
      return { channel, section: 'contrasts', code: 'SLOW-PRODUCT' };
    const code = (s) => options.find(([, re]) => re.test(s.trim()))?.[0];
    const words = command.split(/\s*(?:대신에?|대\s+|vs\.?|versus|비교\s*[:·]|−|↔)\s*/iu);
    if (words.length === 2) {
      const [a, b] = words.map(code);
      if (!a || !b) throw new RangeError('pair');
      const key = (command.includes('대신') ? [b, a] : [a, b]).join('-');
      if (!F.pairs.includes(key)) throw new RangeError('pair');
      return { channel, section: 'contrasts', code: key };
    }
    const one = code(command);
    if (one) return { channel, section: 'meals', code: one };
    // A custom drink always starts from PRODUCT. All changes and all
    // unchanged recipe fields remain explicit in the controls.
    const prefix = /^(?:스무디|smoothie)(?:\s*[,，:]\s*|\s+)/iu;
    if (!prefix.test(command)) throw new RangeError('sentence');
    const fields = [
      ['grams', /^(?:탄수화물|가용\s*탄수화물|carbs?|available\s+carbs?)\s*(\d+(?:\.\d+)?)\s*(?:g|그램)/iu],
      ['grams', /^(\d+(?:\.\d+)?)\s*g\s*(?:of\s+)?(?:carbs?|탄수화물)/iu],
      ['fiber', /^(?:식이섬유|섬유질?|fib(?:re|er))\s*(\d+(?:\.\d+)?)\s*(?:g|그램)/iu],
      ['fiber', /^(\d+(?:\.\d+)?)\s*g\s*(?:of\s+)?(?:fib(?:re|er)|식이섬유)/iu],
      ['ratio', /^(?:과당비|과당\s*\/\s*포도당|ratio)\s*(\d+(?:\.\d+)?)/iu],
      [
        'minutes',
        /^(?:(?:over|in)\s+)?(\d+(?:\.\d+)?)\s*(?:분(?:\s*(?:간|동안|에\s*걸쳐))?|min(?:ute)?s?)(?:\s*마시기)?/iu,
      ],
    ];
    let rest = command.replace(prefix, '').trim();
    const row = F.recipe('PRODUCT'),
      used = new Set();
    while (rest) {
      let found = false;
      for (const [key, re] of fields) {
        const m = re.exec(rest);
        if (!m) continue;
        if (used.has(key)) throw new RangeError('duplicate');
        used.add(key);
        row[key] = Number(m[1]);
        rest = rest.slice(m[0].length);
        if (rest && !/^[\s,·]/u.test(rest)) throw new RangeError('sentence');
        rest = rest.replace(/^[\s,·]+/u, '');
        found = true;
        break;
      }
      if (!found) throw new RangeError('sentence');
    }
    if (!used.size) throw new RangeError('sentence');
    return { channel, section: 'edit', row: F.validate(row) };
  }
  function request(value) {
    if (typeof value !== 'string' || value.length > 480) return null;
    const m =
      /^(?:식후\s*(?:실험|검증)|스무디\s*실험|과일\s*실험|(?:meal|fruit)\s+trial)(?=$|[:·\s])(?:[:·\s]+([\s\S]*))?$/iu.exec(
        value.trim(),
      );
    if (!m) return null;
    let draft = m[1] || '';
    if (
      draft &&
      /^스무디\s*실험/u.test(value.trim()) &&
      /^(?:탄수화물|식이섬유|섬유|과당|[0-9])/u.test(draft)
    )
      draft = '스무디 ' + draft;
    return { tissue: true, foodStudy: true, draft };
  }
  S.FruitPrompt = Object.freeze({ read, request });
})(globalThis.HWMStudio);
