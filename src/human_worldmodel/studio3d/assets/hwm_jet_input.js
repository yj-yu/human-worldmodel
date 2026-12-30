/* Keep ureter timing and B-only meal changes out of the primary
 * scenario parser. Both commands accept bounded trailing clauses. */
(function (S) {
  'use strict';
  const ko =
    /(?:^|[,.。]\s*|\s+)(?:양쪽\s*)?(?:(왼쪽?|오른쪽?|좌측|우측)\s*)?요관(?:\s*(?:분출|제트|흐름))?(?:\s*(?:간격|주기))?(?:을|를|이|가|은|는)?\s*(?:(왼쪽?|오른쪽?|좌측|우측)\s*)?([+-]?\d+(?:\.\d+)?)\s*초(?:마다|\s*간격)?(?:\s*(?:,|와|에|로|이고|그리고)?\s*(왼쪽?|오른쪽?|좌측|우측)\s*(?:요관(?:\s*(?:간격|주기))?)?(?:은|는)?\s*([+-]?\d+(?:\.\d+)?)\s*초(?:마다|\s*간격)?)?(?:로|로만)?(?:\s*(?:맞춰|바꿔|설정해|비교해|보여|열어)(?:\s*(?:줘|주세요))?)?$/u;
  const en =
    /(?:^|[,.]\s*|\s+(?:(?:and|then)\s+)?)(?:please )?(?:(?:set|show|compare|change) (?:the )?)?(?:(left|right) )?ureter(?:al|ic)?(?: jets?| flow)?(?: (?:intervals?|periods?))?\s*(?:(left|right)\s*)?(?:(?:to|at|every)\s*)?([+-]?\d+(?:\.\d+)?)\s*s(?:ec(?:ond)?s?)?(?:\s*,?\s*(?:and\s+)?(left|right)\s+(?:ureter(?:al|ic)?(?: jets?)?\s+)?(?:(?:to|at|every)\s+)?([+-]?\d+(?:\.\d+)?)\s*s(?:ec(?:ond)?s?)?)?(?: please)?$/iu;
  function request(raw) {
    if (typeof raw !== 'string' || raw.length > 480) return null;
    const text = raw
      .trim()
      .normalize('NFKC')
      .replace(/[.!?。！？]+$/u, '')
      .replace(/\s+/gu, ' ')
      .trimEnd();
    const m = ko.exec(text) ?? en.exec(text);
    if (!m) return null;
    const side = (v) => (/^(?:왼|좌|left)/i.test(v) ? 'left' : 'right');
    const a = m[1] || m[2],
      b = m[4],
      p = +m[3],
      q = +m[5];
    const [min, max] = S.Jets.limits.left;
    const valid = (x) => x >= min && x <= max && Math.abs(10 * x - Math.round(10 * x)) < 1e-8;
    if (!valid(p) || (m[1] && m[2]) || (b && (!a || side(a) === side(b) || !valid(q))))
      return { invalid: true };
    const changes = a ? { [side(a)]: p } : { left: p, right: p };
    if (b) changes[side(b)] = q;
    return {
      text: text
        .slice(0, m.index)
        .trim()
        .replace(/(?:,|\s+and|\s+then)$/iu, '')
        .trimEnd(),
      changes,
    };
  }
  // Capture only an explicit B or a supported "compare ... with" suffix.
  // The primary day parser (including optional local models) must never
  // schedule part of the comparison as a second meal or drink on A.
  const target = {
    한입: 'bite',
    bite: 'bite',
    bites: 'bite',
    입안: 'mouth',
    mouth: 'mouth',
    chewing: 'mouth',
    소화: 'digest',
    digestion: 'digest',
    혈당: 'circulation',
    'blood glucose': 'circulation',
    요로: 'tract',
    요당: 'tract',
    방광: 'tract',
    검체: 'tract',
    소변농도: 'tract',
    'urine glucose': 'tract',
    bladder: 'tract',
  };
  const fieldB = /^(?:조건\s*)?b(?:에는|에만|에서는|는|만|에서|에|:|\s+(?:(?:at|with|eats?)\s+)?)/iu;
  const command =
    /(?:^|[,;。]\s*|\s+)(?:(?=(?:조건\s*)?b(?:는|만|에|:))|((?:please )?compare (?:(bites?|mouth|chewing|digestion|blood glucose|urine glucose|bladder|meal sizes?|portions?|bodies) )?with ))/iu;
  const ending =
    /(?:^|[\s,])(?:(한\s*입|입\s*안|소화|혈당|요로|요당|방광|검체|소변\s*농도|식사량|몸속|두 몸)(?:을|를)?\s*)?비교(?:해(?:\s*(?:줘|주세요))?)?$/u;
  const unit =
    /^(\d+(?:\.\d{1,5})?|[a-z가-힣]{1,8}?)\s*(%|그램|grams?|g(?![a-z])|개|공기|그릇|줄|잔|장|상자|박스|pieces?|eggs?|fruits?|bowls?|rolls?|glasses|glass|slices?|boxes|box)/u;
  function number(s) {
    if (s === '반' || s === 'half') return 0.5;
    return /^\d/.test(s) ? +s : S.ScenarioPrompt.numberWords[s];
  }
  function dose(text) {
    const P = S.ScenarioPrompt;
    const product = P.foodPrefix(text);
    const item = product ? text.slice(product.j).trimStart() : text;
    const m = unit.exec(item);
    if (m) {
      const n = number(m[1]);
      if (!Number.isFinite(n)) return null;
      const key = m[2]
        .replace(/^(?:박스|상자|boxes)$/u, 'box')
        .replace(/^(?:그램|grams?)$/u, 'g')
        .replace(/^glasses$/, 'glass')
        .replace(/^(piece|egg|fruit|bowl|roll|slice)s$/, '$1');
      let end = text.length - item.length + m[0].length;
      let id = product?.id;
      if (!id) {
        const rest = text.slice(end).replace(/^\s+(?:of )?/u, '');
        const after = P.foodPrefix(rest);
        if (after) {
          end = text.length - rest.length + after.j;
          id = after.id;
        }
      }
      return [text.slice(0, end), { n, unit: key, ...(id ? { id } : {}) }];
    }
    // A counted product such as "six Choco Pies" must match the
    // selected food. It cannot substitute a different recipe.
    const count = /^(\d+(?:\.\d{1,5})?|[a-z]{1,8})\s+/u.exec(text);
    if (count) {
      const hit = P.foodPrefix(text.slice(count[0].length));
      const n = number(count[1]);
      if (hit && Number.isFinite(n))
        return [text.slice(0, count[0].length + hit.j), { n, unit: 'portion', id: hit.id }];
    }
    const part =
      /^(절반|반|half(?: as much)?|식사(?:를)?\s*(?:빼|없이|제외)|안\s*먹|no meal|without (?:the )?meal|같은 양|그대로|same (?:amount|meal))/u.exec(
        text,
      );
    if (!part) return null;
    const n = /^(?:절반|반|half)/u.test(part[0]) ? 50 : /^(?:같은|그대로|same)/u.test(part[0]) ? 100 : 0;
    return [part[0], { n, unit: '%' }];
  }
  function parameters(s, focus) {
    const spec = {};
    // At most one food amount, one *additional* drink and one threshold.
    for (let i = 0; i < 3 && s; ++i) {
      const water =
        /^(?:물(?:을|만)?\s*|(?:add )?water\s+)(\d+(?:\.\d{1,5})?)\s*(ml|l|밀리리터|리터)/u.exec(s) ??
        /^(\d+(?:\.\d{1,5})?)\s*(ml|l)\s+(?:of )?(?:(?:extra|more) )?water\b/u.exec(s);
      const kidney =
        /^(?:(?:신장|콩팥|신장 포도당)\s*역치(?:를|는)?|(?:renal )?threshold(?: (?:of|at))?)\s*(\d+(?:\.\d{1,5})?)\s*mg\s*\/\s*dl/u.exec(
          s,
        );
      if (water) {
        const n = +(+water[1] * (/^(l|리터)$/u.test(water[2]) ? 1000 : 1)).toFixed(8);
        const { min, max } = S.Dynamics.events.water;
        if ('water' in spec || (n !== 0 && n < min) || n > max) return null;
        spec.water = n;
        s = s
          .slice(water[0].length)
          .replace(
            /^\s*(?:만|를|을)?\s*(?:(?:더\s*)?마(?:셔서|시면|시고|신다면|셔)|추가(?:하고|해서|하면)?|더(?:해서)?|extra)?/u,
            '',
          );
      } else if (kidney) {
        const { min, max } = S.Dynamics.renalLimits.threshold;
        if ('threshold' in spec || +kidney[1] < min || +kidney[1] > max) return null;
        spec.threshold = +kidney[1];
        s = s.slice(kidney[0].length).replace(/^\s*(?:으로|로)?/u, '');
      } else {
        s = s.replace(/^(?:식사량(?:을|은)?\s*|(?:eat|only|just) )/u, '');
        const parsed = dose(s);
        if (!parsed || spec.dose) return null;
        spec.dose = parsed[1];
        s = s
          .slice(parsed[0].length)
          .replace(/^\s*(?:으로|로|만|을|를)?\s*(?:먹(?:고|으면|어서|는다면)?|고|하고|해서|only)?/u, '');
      }
      s = s.trim();
      if (s && /^(?:,|\+|그리고|and\b|plus\b|와|과)/u.test(s)) {
        s = s.replace(/^(?:,\s*(?:and\b|그리고)?|\+|그리고|and\b|plus\b|와|과)/u, '').trim();
        if (!s) return null;
      }
    }
    if (s || !Object.keys(spec).length) return null;
    if (focus) spec.focus = focus;
    return spec;
  }
  function comparison(raw, inline = false) {
    if (typeof raw !== 'string' || raw.length > 480) return null;
    const input = raw
      .normalize('NFKC')
      .trim()
      .replace(/\s+/gu, ' ')
      .replace(/[.!?。]+$/u, '')
      .trim();
    const match = command.exec(input);
    if (!match && !inline) return null;
    const text = match
      ? input
          .slice(0, match.index)
          .trim()
          .replace(/(?:[,;]|\b(?:and|then))$/iu, '')
          .trim()
      : '';
    if (inline && text) return { invalid: true };
    let part = input.slice(match ? match.index + match[0].length : 0).toLowerCase();
    const english = match?.[1];
    // Unqualified water or walking comparisons belong to the day editor.
    if (!inline && english && !match[2] && !fieldB.test(part) && !dose(part)) return null;
    part = part.replace(fieldB, '').trim();
    const end = ending.exec(part);
    if (end) part = part.slice(0, end.index).trim().replace(/,$/, '').trimEnd();
    const focus = target[match?.[2]?.toLowerCase()] ?? target[end?.[1]?.replace(/\s/g, '')];
    const variant = parameters(part, focus);
    return variant ? { text, variant } : { invalid: true };
  }
  S.JetInput = Object.freeze({ request, comparison });
})(globalThis.HWMStudio);
