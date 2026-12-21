/* A bounded bilingual measurement grammar. Unrecognized units, doses and
 * actions are never applied as if they were valid 75 g test observations. */
(function (S) {
  'use strict';
  const M = S.Challenge;
  const clean = (value) =>
    value
      .normalize('NFKC')
      .toLowerCase()
      .trim()
      .replace(/[.!?]$/u, '')
      .trim();
  function request(value) {
    if (typeof value !== 'string' || value.length > 800) return null;
    const text = clean(value);
    const head =
      /^(혈당\s*곡선|(?:경구\s*)?포도당\s*부하(?:\s*검사)?|(?:췌장\s*)?이자섬|랑게르한스섬|췌장\s*확대|ogtt|glucose\s+(?:curve|challenge)|(?:pancreatic\s+)?islets?)(?:[\s,:·]+|$)/u;
    const hit = text.match(head);
    if (!hit) return null;
    const rest = text.slice(hit[0].length);
    if (/^(?:결과|실측(?:\s*평가)?|evaluation|evidence|results)$/u.test(rest)) return { evaluation: true };
    return { scope: /섬|확대|islet/u.test(hit[1]), input: rest };
  }
  function parse(value) {
    if (typeof value !== 'string' || !value.trim() || value.length > 800) return { error: 'syntax' };
    let text = clean(value);
    let when = -1,
      cut = 0,
      need = false,
      fasting = 0;
    const rows = M.defaults(),
      use = M.masks(false),
      seen = new Set();
    const next = (re) => {
      const hit = text.match(re);
      if (hit) text = text.slice(hit[0].length).replace(/^[\s,:;·]+/u, '');
      return hit;
    };
    const load = next(/^(\d+(?:\.\d+)?)\s*(?:g(?![a-z])|그램)(?:\s*포도당)?을?/u);
    if (load && Number(load[1]) !== 75) return { error: 'dose' };
    if (load) next(/^(?:마시고|먹고|마신\s*(?:뒤|후))/u);
    while (text) {
      const t = next(
        /^(공복|시작|처음|fasting|start|baseline|\+?(?:0|30|60|90|120)\s*(?:분|min(?:ute)?s?)|한\s*시간\s*반|(?:한|두|1|2)\s*시간|(?:one|two|1|2)\s*hours?)(?:\s*(?:측정|뒤|후|때|에|later))?/u,
      );
      if (t) {
        if (need) return { error: 'syntax' };
        const stamp = t[1];
        if (/분|min/u.test(stamp)) when = Number(stamp.match(/\d+/u)[0]) / 30;
        else if (/반/u.test(stamp)) when = 3;
        else if (/시간|hour/u.test(stamp)) when = /두|two|2/u.test(stamp) ? 4 : 2;
        else when = 0;
        need = true;
      }
      if (when < 0) return { error: 'time' };
      const label = next(/^(혈당|인슐린|(?:blood\s+)?glucose|insulin)(?:\s*(?:수치|농도))?\s*(?:은|는|이|=)?/u);
      if (!label) return { error: 'syntax' };
      const j = Number(/인슐린|insulin/u.test(label[1]));
      const id = 2 * when + j;
      if (seen.has(id)) return { error: 'duplicate' };
      const given = next(/^\d{1,3}(?:\.\d{1,3})?(?![\d.])/u);
      if (!given) return { error: 'syntax' };
      let n = Number(given[0]);
      if (j) next(/^(?:[uμ]i?u\s*\/\s*ml|mu\s*\/\s*l)/u);
      else if (next(/^mmol\s*\/\s*l/u)) n = Math.round(n * 18.0156 * 10000) / 10000;
      else next(/^mg\s*\/\s*dl/u);
      if (!M.valid(n, j)) return { error: 'range' };
      next(/^(?:이고|으로|로|에|그리고|and)\s*/u);
      if (when === 0) fasting++;
      rows[when][j] = n;
      use[when][j] = true;
      seen.add(id);
      need = false;
      if (when < 4) cut = Math.max(cut, when);
    }
    if (need || !seen.size) return { error: 'syntax' };
    return { rows, use, cut, fasting, baseline: [seen.has(0), seen.has(1)], hasOutcome: use[4].some(Boolean) };
  }
  S.ChallengePrompt = Object.freeze({ request, parse });
})(globalThis.HWMStudio);
