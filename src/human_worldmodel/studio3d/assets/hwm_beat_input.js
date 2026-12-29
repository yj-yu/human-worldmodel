/* Bind percentages only to an explicit respiratory modulation request.
 * Return the untouched schedule prefix for the regular event interpreter. */
(function (S) {
  'use strict';
  const ko =
    /(?:^|[,;。]\s*(?:그리고\s+)?|\s+그리고\s+)(?:호흡(?:에\s*따라|마다|과)?|숨(?:을)?\s*쉴\s*때(?:마다)?|호흡성)\s*(?:심박(?:수)?|박동)(?:이|가|을|를)?\s*(?:변동\s*폭|변동|변화|비교)?\s*(?:±\s*)?([+-]?\d+(?:\.\d+)?)\s*(?:%|퍼센트)(?:씩|로|만큼)?\s*(?:변화|변동|조절|바꾸기|설정|비교|바꿔|바뀌게|변하게)?(?:\s*(?:해|하기|하게))?(?:\s*(?:줘|주세요))?$/iu;
  const en =
    /(?:^|[,;。]\s*(?:(?:and |and then |then ))?|\s+(?:and|and then|then)\s+)(?:please\s+)?(?:(?:vary|modulate|change)\s+(?:the\s+)?heart rate\s+(?:by\s+)?|(?:compare\s+)?(?:breath[- ]linked|respiratory|breath and beat)\s+(?:heart rate|beats|variation|modulation)?\s*(?:by\s+|at\s+)?)±?\s*([+-]?\d+(?:\.\d+)?)\s*(?:%|percent)\s*((?:per|with(?: each)?|on each|during)\s+(?:breathing|breath))?(?:\s+please)?$/iu;
  function request(raw) {
    if (typeof raw !== 'string' || raw.length > 480) return null;
    const s = raw
      .trim()
      .normalize('NFKC')
      .replace(/[.!?。！？]+$/u, '')
      .replace(/\s+/gu, ' ')
      .trimEnd();
    const m = ko.exec(s) ?? en.exec(s);
    if (!m) return null;
    if (/(?:vary|modulate|change)\s+(?:the\s+)?heart rate/i.test(m[0]) && !m[2]) return null;
    const value = Number(m[1]);
    if (!(value >= 0 && value <= 20) || Math.abs(value * 100 - Math.round(value * 100)) > 1e-8)
      return { invalid: true };
    return { text: s.slice(0, m.index).trim(), gain: value / 100 };
  }
  S.BeatInput = Object.freeze({ request });
})(globalThis.HWMStudio);
