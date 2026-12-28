/* The two recordings do not share a clock. Anchor the start of the
 * scintigraphy illustration to the pose at the lips for navigation.
 * Never use lip contact to estimate a swallow or change a scheduled dose. */
(function (S) {
  'use strict';
  const ml = 15; // scale of the water bolus in Sood et al.
  function program(pair, q = 1) {
    const focus = [pair.A, pair.B].filter(Boolean);
    if (!focus.length || !Number.isInteger(q) || q < 0 || q > 2) throw new RangeError('sip reference');
    const duration = S.HomeSwallow.reference.seated.liquid[q];
    const start = Math.min(...focus.map((x) => x.peak));
    const end = Math.max(...focus.map((x) => x.peak)) + duration;
    function at(drink, seconds) {
      if (!drink || seconds < drink.peak) return null;
      const volume = Math.min(ml, drink.amount);
      const s = S.HomeSwallow.sample('liquid', seconds - drink.peak, q);
      const regions = s.regions.map((x) => volume * x);
      const entered = regions[3];
      return { ...s, regions, volume, entered, remaining: volume - entered };
    }
    function read(seconds) {
      const t = Math.min(end, Math.max(start, seconds));
      return { q, start, end, duration, elapsed: t - start, left: at(pair.A, t), right: at(pair.B, t) };
    }
    // With a common start the two clocks have identical fractions,
    // even when the available volumes differ. Otherwise follow the last.
    function fraction(target) {
      if (target <= 0) return start;
      if (target >= 0.9) return end;
      let a = end - duration,
        b = end;
      for (let i = 0; i < 40; i++) {
        const mid = (a + b) / 2;
        if (S.HomeSwallow.sample('liquid', mid - (end - duration), q).entered < target) a = mid;
        else b = mid;
      }
      return (a + b) * 0.5;
    }
    return { at: pair.at, side: pair.side, start, end, q, read, fraction };
  }
  const routes = Object.freeze(['sip', 'transit'].map((k) => '#world/motion/compare/day/' + k));
  // Strip only a final display instruction. An amount elsewhere in
  // the sentence must still pass the day parser and scenario checks.
  function request(input) {
    if (typeof input !== 'string' || input.length > 480) return null;
    const line = input
      .trim()
      .replace(/[.!?。！？]+$/u, '')
      .trimEnd();
    const m = line.match(
      /(?:^|[,，;。]\s*(?:(?:그리고|then|and)\s+)?|\s+(?:그리고|then|and)\s+)(?:please\s+)?(?:show(?: me)?\s+(?:the\s+)?)?(식도\s*통과|물\s*한\s*모금|한\s*모금|esophageal transit|oesophageal transit|one sip|a sip)(?:\s*비교)?(?:\s*(?:를|을)?\s*보여\s*(?:줘|주세요)|\s*보기)?$/iu,
    );
    if (!m) return null;
    const mode = /식도|transit/i.test(m[1]) ? 'transit' : 'sip';
    const prefix = line.slice(0, m.index).trim();
    if (!prefix) return { mode, text: '' };
    const day = S.WalkDay.request(prefix);
    if (!day || !['water', 'both'].includes(day.options.mode)) return null;
    return { mode, ...day };
  }
  S.MotionSwallow = Object.freeze({ program, ml, request, routes });
})(globalThis.HWMStudio);
