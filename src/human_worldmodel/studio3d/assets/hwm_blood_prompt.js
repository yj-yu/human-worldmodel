/* This grammar requires explicit multiples of fasting. It does not silently
 * convert a dose, a concentration or a food name to a challenge response. */
(function (S) {
  'use strict';
  const patterns = [
    /^(?:혈당|glucose)\s*/u,
    /^(?:인슐린|insulin)\s*/u,
    /^(?:c[-\s]?(?:펩타이드|peptide)|씨펩타이드)\s*/u,
    /^(?:글루카곤|glucagon)\s*/u,
  ];
  function request(text) {
    if (typeof text !== 'string' || text.length > 480) return null;
    const normalized = text.normalize('NFKC').trim().toLowerCase();
    const ranges = normalized.match(
      /^(?:혈액\s*(?:곡선\s*)?(?:예측\s*)?(?:범위|구간)(?:\s*검증)?|blood\s+(?:curve\s+)?(?:bands?|coverage|intervals?))(?:$|[\s,:·]+)(.*)$/u,
    );
    if (ranges) {
      const view = { blood: true, section: 4, bands: true, curve: 90 };
      const s = ranges[1].trim().replace(/[.!?]$/u, '');
      if (!s) return view;
      const match = s.match(/^(30|60|90)\s*(?:분(?:까지)?|min(?:utes?)?)$/u);
      return match ? { ...view, curve: Number(match[1]) } : { ...view, badCurve: true };
    }
    const curve = normalized.match(
      /^(?:혈액\s*(?:반응\s*)?곡선|blood\s+(?:response\s+)?curves?)(?:$|[\s,:·]+)(.*)$/u,
    );
    if (curve) {
      const view = { blood: true, section: 4 };
      const tail = curve[1].trim().replace(/[.!?]$/u, '');
      if (!tail) return view;
      const when = tail.match(/^(30|60|90)\s*(?:분(?:까지)?|min(?:utes?)?)$/u);
      return when ? { ...view, curve: +when[1] } : { ...view, badCurve: true };
    }
    const head = normalized.match(/^(?:혈액\s*반응|blood\s+response)(?:$|[\s,:·]+)(.*)$/u);
    if (!head) return null;
    let rest = head[1].trim().replace(/[.!?]$/u, '');
    const invalid = { blood: true, bad: true };
    if (!rest) return { blood: true };
    if (/^(?:검증|validation|evidence)$/u.test(rest)) return { blood: true, section: 1 };
    if (/^(?:집단\s*보정|전이|transfer|calibration)$/u.test(rest)) return { blood: true, section: 3 };
    if (/^(?:학습|train)$/u.test(rest)) return { blood: true, section: 2 };
    rest = rest.replace(/^(?:공복\s*대비\s*)?(?:30\s*(?:분|min(?:utes?)?)\s*[:,]?\s*)?/u, '');
    const entered = [null, null, null, null];
    let only = false;
    while (rest) {
      const i = patterns.findIndex((re) => re.test(rest));
      if (i === -1 || entered[i] !== null) return invalid;
      rest = rest.replace(patterns[i], '');
      if (/^(?:만|only\b)/u.test(rest)) {
        only = true;
        rest = rest.replace(/^(?:만|only\b)\s*/u, '');
      }
      const token = rest.match(/^(\d+(?:\.\d+)?)\s*(?:배|x|×)(?:$|[\s,·]+)/u);
      if (!token || !Number.isFinite(+token[1]) || +token[1] <= 0) return invalid;
      entered[i] = Math.log(+token[1]);
      rest = rest.slice(token[0].length);
    }
    const count = entered.filter((v) => v !== null).length;
    if (!count || (only && count !== 1)) return invalid;
    return { blood: true, entered };
  }
  S.BloodPrompt = Object.freeze({ request });
})(globalThis.HWMStudio);
