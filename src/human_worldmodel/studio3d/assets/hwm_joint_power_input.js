/* Read an explicit joint mechanics request without changing the daily walk. */
(function (S) {
  'use strict';
  function request(text) {
    if (typeof text !== 'string' || text.length > 320) return null;
    const s = text.toLowerCase().normalize('NFKC').replace(/[−–]/g, '-').replace(/\s+/g, ' ').trim();
    const down = /(내리막|내려갈|내려가기|downhill|descent|decline)/.test(s);
    const up = /(오르막|올라갈|올라가기|uphill|ascent)/.test(s);
    const level = /(평지|수평|level walk|flat walk)/.test(s);
    const hip = /(고관절|엉덩관절|\bhip\b)/.test(s),
      ankle = /(발목|\bankle\b)/.test(s),
      knee = /(무릎|\bknee\b)/.test(s);
    const named = /(관절|경사|파워|보행|걸을|걸어|\bjoint\b|\bwalking\b|\bramp\b|\bgait\b)/.test(s);
    const quantity =
      /(파워|일률|기계적 일|에너지 (?:생성|흡수)|\bpower\b|\b(?:joint|mechanical) work\b)/.test(s);
    const special =
      /(?:관절|보행|경사로)\s*(?:파워\s*)?(?:보정|경사 보행|에너지 흐름)|(?:joint|ramp) (?:power |walking )?calibration/.test(
        s,
      );
    const focus = hip || ankle || knee;
    if (
      !special &&
      !(quantity && (up || down || focus || (named && !/^파워$/.test(s)))) &&
      !((up || down) && focus && /(보행|걷기|걷는|걸을|걸어|걸으|3d|walk)/.test(s))
    )
      return null;
    if (
      /계단|자전거|달리기|식후|먹고|계획|심박|혈압|소변|stair|cycling|running|heart rate|glucose|kcal|열량|혈당|통증|아파|pain/.test(
        s,
      )
    )
      return null;
    if (!(up || down || focus || /(관절|경사|보행|\bjoint\b|walking|ramp|gait)/.test(s))) return null;
    if (/\d\s*(?:분|시간|min(?:utes?)?\b|h(?:ours?)?\b)/.test(s)) return null;
    const invalid = { invalid: true };
    const angles = [...s.matchAll(/([+\-]?(?:\d+\.?\d*|\.\d+))\s*(°|도|deg(?:ree)?s?|%)/g)];
    const speed = [
      ...s.matchAll(
        /([+\-]?(?:\d+\.?\d*|\.\d+))\s*(m\s*\/\s*s|km\s*\/\s*h|kph|kmh|mps|미터\s*\/\s*초|미터(?=\s|$)|km|m\b)/g,
      ),
    ];
    const weights = [...s.matchAll(/([+\-]?(?:\d+\.?\d*|\.\d+))\s*(kg|킬로그램)/g)];
    if ([angles, speed, weights].some((a) => a.length > 1) || (up && down) || +hip + ankle + knee > 1)
      return invalid;
    const cfg = {};
    if (angles.length) {
      const [, a, unit] = angles[0],
        x = +a;
      let d = unit === '%' ? (Math.atan(x / 100) * 180) / Math.PI : x;
      if (Math.abs(d) > 10 || (up && d <= 0) || (down && (a[0] === '+' || !d))) return invalid;
      if (down) d = -Math.abs(d);
      cfg.degrees = Math.round(10 * d) / 10;
    } else if (up || down) cfg.degrees = down ? -10 : 10;
    else if (level && !special) cfg.degrees = 0;
    if (speed.length) {
      const [, a, unit] = speed[0],
        n = +a / (/k/.test(unit) || s.includes('시속') ? 3.6 : 1);
      if (n < 0.8 - 1e-9 || n > 1.2 + 1e-9) return invalid;
      cfg.speed = Math.round(100 * n) / 100;
    }
    if (weights.length) {
      const n = +weights[0][1];
      if (n < 25 || n > 250) return invalid;
      cfg.mass = Math.round(n * 2) / 2;
    }
    if (focus) cfg.joint = hip ? 0 : knee ? 1 : 2;
    if (/근육|muscle/.test(s)) cfg.layer = 'muscle';
    if (/골격|뼈|bones?|skeleton/.test(s)) cfg.layer = 'skeleton';
    if (/분할|split/.test(s)) cfg.layer = 'split';
    if (/(외부|다른 연구|다른 실험실|external|transfer|example|예시)/.test(s)) cfg.example = true;
    if (/검증|오차|validation|accuracy|errors?/.test(s)) cfg.tab = 'test';
    else if (/csv|파일|내 기록|내 평지|my (level|record)|file/.test(s) || (special && !cfg.example))
      cfg.tab = 'file';
    else if (/기계적 일|누적|mechanical work|joint work/.test(s)) cfg.tab = 'work';
    const d = Math.abs(cfg.degrees ?? 10);
    const v = cfg.speed ?? 1;
    if (cfg.example && (v !== 1 || d !== 10)) return { invalid: 'sample' };
    if (cfg.tab === 'test') {
      const belt = /트레드밀|러닝머신|treadmill/.test(s) || (!cfg.example && (d === 5 || v !== 1));
      if (belt) {
        if (cfg.example || ![0.8, 1, 1.2].includes(v) || (angles.length && d !== 5) || d === 0)
          return { invalid: 'test' };
        cfg.design = 'treadmill';
        cfg.degrees = up || cfg.degrees > 0 ? 5 : -5;
      } else if (d !== 10) return { invalid: 'test' };
      else if (/직접|direct/.test(s)) cfg.design = 'direct';
    }
    return cfg;
  }
  S.JointPowerInput = Object.freeze({ request });
})(globalThis.HWMStudio);
