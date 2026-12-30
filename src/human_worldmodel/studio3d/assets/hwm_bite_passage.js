/* One labelled bite, two clocks. Pause the seated gesture at handoff.
 * The transit clock has its own origin (proximal signal maximum) and
 * never advances the day, adds a dose, or edits the glucose ledger. */
(function (S) {
  'use strict';
  const route = '#world/motion/compare/day/bolus';
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  function request(input) {
    if (typeof input !== 'string' || input.length > 480) return null;
    const line = input
      .trim()
      .replace(/[.!?。！？]+$/u, '')
      .trimEnd();
    // Only accept a final display request. Keep the original schedule and
    // water/walk grammar, including ordinal validation, in the day parser.
    const tail = line.match(
      /(?:^|[,，;。]\s*(?:(?:그리고|then|and)\s+)?|\s+(?:그리고|then|and)\s+)(?:(?:(첫|마지막|\d{1,4}\s*번째)\s*)?한\s*입(?:이|의|을)?\s*(?:식도\s*통과(?:\s*과정)?|(?:삼키고\s*)?위까지(?:\s*따라가)?|위로\s*내려가는\s*(?:과정|모습))(?:\s*(?:(?:를|을)?\s*보여\s*|해|따라가\s*)?(?:줘|주세요)|\s*보기)?|(?:please\s+)?(?:show|follow|trace)(?:\s+me)?\s+(?:the\s+)?(?:(first|last|\d{1,4}(?:st|nd|rd|th))\s+)?(?:a\s+|one\s+)?bite\s+(?:down\s+to\s+(?:the\s+)?stomach|to\s+(?:the\s+)?stomach|through\s+(?:the\s+)?(?:oe|e)sophagus))$/iu,
    );
    if (!tail) return null;
    const prefix = line.slice(0, tail.index).trim();
    const order = tail[2] ? 'trace digestion of the ' + tail[2] + ' bite' : (tail[1] ?? '') + '한입 소화';
    return S.BiteTrace.request((prefix ? prefix + ', ' : '') + order);
  }
  function program(focus, q = 1) {
    if (
      !focus ||
      !Number.isFinite(focus.handoff) ||
      focus.handoff > focus.end ||
      !Number.isInteger(q) ||
      q < 0 ||
      q > 2
    )
      throw RangeError('solid transit');
    const W = S.HomeSwallow;
    const end = W.reference.seated.jelly[q];
    const { plan, dose, i } = focus;
    const grams = dose?.grams ?? null;
    function read(seconds) {
      if (!Number.isFinite(seconds)) throw RangeError('transit time');
      const sample = W.sample('jelly', seconds, q);
      const { regions, left, entered, tail, width } = sample;
      const distribute = (amount) => (amount == null ? null : regions.map((v) => amount * v));
      return {
        ...sample,
        center: tail + width / 2,
        grams,
        portions: distribute(grams),
        carbs: distribute(dose?.carbs),
        sugars: distribute(dose?.sugars),
        inTube: grams == null ? null : grams * left,
        inStomach: grams == null ? null : grams * entered,
      };
    }
    // The modeled packet is symmetric in material coordinates. Find
    // the first instant its median reaches a selected interface/region.
    function locate(landmark, value) {
      let a = 0,
        b = end;
      for (let j = 0; j < 45; j++) {
        const m = (a + b) * 0.5;
        if (value(read(m)) < landmark) a = m;
        else b = m;
      }
      return (a + b) * 0.5;
    }
    function region(i) {
      if (!Number.isInteger(i) || i < 0 || i > 3) throw RangeError('passage region');
      // Midpoints of the upper, middle and lower thirds or the junction itself.
      return locate(i === 3 ? 1 : (i + 0.5) / 3, (s) => s.center);
    }
    function fraction(target) {
      if (!(target >= 0 && target <= 0.9 && Number.isFinite(target))) throw RangeError('passage fraction');
      if (!target) return 0;
      if (target === 0.9) return end;
      return locate(target, (s) => s.entered);
    }
    function csv(regional = false) {
      return W.csv(
        {
          type: 'jelly',
          unit: grams == null ? null : 'g',
          amount: grams,
          index: dose ? i : null,
          count: dose ? plan.count : null,
          carbs: dose?.carbs,
          sugars: dose?.sugars,
        },
        q,
        regional,
      );
    }
    return { q, at: focus.handoff, end, half: fraction(0.5), read, fraction, region, csv };
  }
  S.BitePassage = Object.freeze({ request, program, route });
})(globalThis.HWMStudio);
