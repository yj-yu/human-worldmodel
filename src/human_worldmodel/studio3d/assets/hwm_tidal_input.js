/* Only interpret amounts that explicitly belong to inspired air. Remove the
 * entire trailing view request before the day parser sees liquid units. */
(function (S) {
  'use strict';
  const ko =
    /(?:^|[,;。]\s*(?:그리고\s+)?|\s+그리고\s+)((?:기도|기관지)\s*(?:안쪽|내부|안)(?:에서)?[, ]*)?(?:들숨|들이(?:마신|마시는|쉴|쉬는|쉰)\s*공기)(?:의|에서)?\s*(첫|처음|앞|끝|마지막|뒤)\s*([+\-]?\d+(?:\.\d+)?)\s*(ml|밀리리터|l|리터|%|퍼센트)\s*(?:만|를|을)?\s*(?:표시|표식|추적|따라가|보기)(?:해)?(?:\s*(?:줘|주세요))?$/iu;
  const en =
    /(?:^|[,;。]\s*(?:(?:and |and then |then ))?|\s+(?:and|and then|then)\s+)(?:please\s+)?(inside (?:the )?(?:airways?|bronchi),?\s+)?(?:track|tag|follow|mark|trace)\s+(?:the\s+)?(first|last)\s+([+\-]?\d+(?:\.\d+)?)\s*(ml|l|milliliters?|millilitres?|liters?|litres?|%|percent)\s+(?:of|in)\s+(?:(?:the|a|one)\s+)?(?:inhaled air|inspired air|inhalation|breath|inhale|intake)(?: please)?$/iu;
  function request(raw) {
    if (typeof raw !== 'string' || raw.length > 480) return null;
    const s = raw
      .normalize('NFKC')
      .trim()
      .replace(/[.!?。！？]+$/u, '')
      .replace(/\s+/gu, ' ')
      .trimEnd();
    const match = ko.exec(s) ?? en.exec(s);
    if (!match) return null;
    const [_, inside, position, digits, unit] = match;
    const tail = /^(?:끝|마지막|뒤|last)$/iu.test(position);
    const share = /^(?:%|퍼센트|percent)$/iu.test(unit);
    const litres = /^(?:l|liters?|litres?|리터)$/iu.test(unit);
    const rawAmount = Number(digits) * (litres ? 1000 : 1);
    const amount = Math.round(rawAmount);
    if (amount < 1 || amount > (share ? 100 : 5000) || Math.abs(rawAmount - amount) > 1e-9)
      return { invalid: true };
    const tag = share
      ? tail
        ? { start: 100 - amount, end: 100 }
        : { start: 0, end: amount }
      : { fixed: amount, tail };
    return { text: s.slice(0, match.index).trim(), inside: !!inside, tag };
  }
  S.TidalInput = Object.freeze({ request });
})(globalThis.HWMStudio);
