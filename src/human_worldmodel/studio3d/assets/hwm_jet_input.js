/* A bounded clock edit at the end of a world prompt. Never feed
 * ureter intervals to the meal or exercise timing parser. */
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
  S.JetInput = Object.freeze({ request });
})(globalThis.HWMStudio);
