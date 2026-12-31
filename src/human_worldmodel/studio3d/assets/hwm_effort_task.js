/* The activity code is the command. Workload units stay specific to
 * each apparatus. In particular, the stairmill has no trusted watts. */
(function (S) {
  'use strict';
  const M = S.EffortResponse;
  const table = {
    1: ['walk', 0.6],
    2: ['walk', 0.9],
    3: ['walk', 1.2],
    4: ['incline', 0.6, 4],
    5: ['incline', 1.2, 4],
    6: ['incline', 0.6, 9],
    7: ['incline', 1.2, 9],
    8: ['back', 0.4],
    9: ['back', 0.7],
    11: ['walk', 1.2],
    12: ['run', 1.8],
    13: ['run', 2.2],
    14: ['run', 2.7],
    15: ['cycle', 70, 1],
    16: ['cycle', 70, 3],
    17: ['cycle', 70, 5],
    18: ['cycle', 100, 1],
    19: ['stairs', 19],
    20: ['stairs', 20],
    21: ['stairs', 21],
  };
  function value(code) {
    const task = M.task(code);
    const [kind, v, aux = 0] = table[code];
    const land = !['cycle', 'stairs'].includes(kind);
    const speed = land ? v : null;
    const angle = kind === 'incline' ? aux : 0;
    return Object.freeze({
      code,
      task,
      kind,
      speed,
      angle,
      grade: Math.tan((angle * Math.PI) / 180) * 100,
      rpm: kind === 'cycle' ? v : null,
      resistance: kind === 'cycle' ? aux : null,
    });
  }
  const kinds = (t) => ({
    walk: t('걷기', 'Walk'),
    incline: t('오르막', 'Incline'),
    back: t('뒤로 걷기', 'Backward'),
    run: t('달리기', 'Run'),
    cycle: t('자전거', 'Cycle'),
    stairs: t('계단 기구', 'Stairmill'),
  });
  const names = (t) => [
    t('평지 걷기', 'Walking'),
    t('경사 보행', 'Incline'),
    t('뒤로 걷기', 'Backward'),
    t('걷기와 달리기', 'Walk and run'),
    t('실내 자전거', 'Cycling'),
    t('계단 기구', 'Stairmill'),
  ];
  function setting(t, code) {
    const a = value(code);
    if (a.rpm) return t('저항 ', 'R') + a.resistance + ' · ' + a.rpm + ' rpm';
    if (a.kind === 'stairs') return t('코드 ', 'Code ') + code;
    return (a.angle ? a.angle + '° · ' : '') + a.speed + ' m/s';
  }
  function title(t, code) {
    return kinds(t)[value(code).kind] + ' ' + setting(t, code);
  }
  function pair(t, a, b) {
    const from = value(a),
      to = value(b);
    if (from.kind !== to.kind) return title(t, a) + ' → ' + title(t, b);
    if (from.rpm && from.rpm === to.rpm)
      return (
        kinds(t).cycle +
        ' ' +
        from.rpm +
        ' rpm · ' +
        t('저항 ', 'R') +
        from.resistance +
        ' → ' +
        to.resistance
      );
    if (from.kind === 'stairs') return title(t, a) + ' → ' + b;
    if (from.rpm || from.angle !== to.angle) return title(t, a) + ' → ' + setting(t, b);
    return (
      kinds(t)[from.kind] +
      ' ' +
      (from.angle ? from.angle + '° · ' : '') +
      from.speed +
      ' → ' +
      to.speed +
      ' m/s'
    );
  }
  function canPlan({ before, after }) {
    return (
      M.task(before) === M.task(after) &&
      [before, after].every((c) => {
        const a = value(c);
        return a.speed && a.kind !== 'back' && a.grade <= 15;
      })
    );
  }
  // Carry the belt settings only. The separate day model has neither
  // these people's histories nor any of the user's lab observations.
  function scenario(row) {
    if (!canPlan(row)) return null;
    const D = S.Dynamics;
    const event = (code, at) => {
      const a = value(code);
      return D.makeEvent(a.kind === 'run' ? 'run' : 'walk', at, {
        amount: +(a.speed * 3.6).toFixed(4),
        grade: a.grade,
        duration: 2,
      });
    };
    const events = D.check([event(row.before, 0), event(row.after, 2)]);
    return { events, pinned: [event(row.before, 0), event(row.before, 2)], signal: 'hr' };
  }
  function locate(day, minute) {
    let best = null,
      dist = Infinity;
    const match = (c, e) => {
      const a = value(c);
      return (
        e.kind === (a.kind === 'run' ? 'run' : 'walk') &&
        Math.abs(e.amount - a.speed * 3.6) < 1e-6 &&
        Math.abs((e.grade ?? 0) - a.grade) < 1e-6 &&
        e.duration >= 2
      );
    };
    for (const prev of day.events) {
      const at = prev.at + prev.duration;
      const next = day.events.find((e) => e.at === at && ['walk', 'run'].includes(e.kind));
      if (!next) continue;
      for (const code of M.tasks.flat()) {
        if (!canPlan({ before: code, after: code }) || !match(code, prev)) continue;
        const to = M.tasks[M.task(code)].find((k) => canPlan({ before: k, after: k }) && match(k, next));
        if (to != null && Math.abs(at - minute) < dist) {
          best = { before: code, after: to, at };
          dist = Math.abs(at - minute);
        }
      }
    }
    return best;
  }
  // Use completed half minutes and the same fixed 0.85 exchange ratio
  // as the cycling lab. Only the first bout is needed to form a seed.
  function history(day, at) {
    return S.ExerciseStepRun.integrate(day, at).map(([o, c, ...r]) => [o * 1000, c * 1000, ...r]);
  }
  function generate(person, before) {
    const trial = scenario({ before, after: before });
    if (!trial) return null;
    return history(S.Dynamics.plan(person, [trial.events[0]], 2), 2);
  }
  // Only claim explicit lab requests. A free-form meal or a comparison
  // must never become a different workload by dropping unparsed words.
  function request(line) {
    const x = line
      .normalize('NFKC')
      .trim()
      .toLowerCase()
      .replace(/[?!.]+$/, '')
      .trim();
    const lab = /운동\s*(?:전환|ai\b)|\b(?:effort(?: lab| ai)?|activity switch|exercise (?:switch|ai))\b/i;
    const standalone = /^(?:근전도|emg)\s*(?:(?:15\s*(?:초|s|seconds?))|ai|3d|연구|study|보정|lab)?$/;
    if (
      /^(?:(?:운동\s*(?:중\s*)?)?(?:5\s*초\s*(?:단위로\s*|마다\s*|씩\s*)?(?:근전도|신호|센서)?\s*(?:로\s*)?(?:운동\s*)?(?:변화|전환)?\s*(?:비교|감지|보기)|(?:내\s*)?(?:운동\s*)?센서\s*csv\s*(?:입력|불러오기|열기)|운동\s*전환\s*감지\s*신경망)|(?:five|5)\s*(?:second|s)\s*(?:sensors?|switch detection)|exercise sensor csv)\s*(?:해\s*줘|보여\s*줘)?$/.test(
        x,
      )
    ) {
      const file = /csv/.test(x),
        network = /신경망/.test(x);
      const entry = {
        tab: 'clock',
        rolling: 'onset',
        layer: file || network ? 'sensors' : 'emg',
        seconds: network ? 30 : 15,
      };
      if (file) entry.onsetFile = true;
      else if (network) Object.assign(entry, { onsetModel: 'network', recorder: 3 });
      else entry.site = 6;
      return entry;
    }
    const clockPrompt =
      /^(?:운동(?:\s*중)?\s*)?(?:(?:산소\s*섭취량|호흡|심박수?)\s*(?:을|를)?\s*)?(?:15\s*초\s*마다\s*(?:다시\s*)?|연속\s*)예측\s*(?:해\s*줘|보기|보여\s*줘)?$|^(?:rolling exercise forecast|forecast oxygen every 15 seconds?)$/;
    if (clockPrompt.test(x) && /운동|산소|호흡|심박|exercise|oxygen/.test(x)) {
      const result = { tab: 'clock', rolling: 'timeline', seconds: 45 };
      if (/심박/.test(x)) Object.assign(result, { layer: 'chest', metric: 4 });
      if (/호흡/.test(x)) Object.assign(result, { layer: 'meter', metric: 3 });
      return result;
    }
    if (/^(?:운동\s*전환\s*감지|activity switch detection)\s*(?:보기|보여\s*줘)?$/.test(x)) {
      return { tab: 'clock', rolling: 'alerts', layer: 'sensors', seconds: 15 };
    }
    if (!lab.test(x) && !standalone.test(x)) return null;
    const result = {};
    let text = x.replace(lab, ' ').trim().replace(/^ai\b/, '');
    if (/근전도|\bemg\b/.test(text)) {
      Object.assign(result, { tab: 'sensor', layer: 'emg', seconds: 15, input: 'emg' });
      text = text.replace(/(?:근전도|\bemg\b)\s*(?:15\s*(?:초|seconds?|s)|ai|lab|보정)?/, ' ');
    }
    if (/심박|맥박|\bpulse\b/.test(text)) {
      Object.assign(result, { tab: 'feedback', layer: 'chest', seconds: 60, update: 'pulse' });
      text = text.replace(/(?:맥박|심박수?|\bpulse\b)\s*(?:60\s*(?:초|seconds?|s)|보정)?/, ' ');
    }
    if (/신경망|\bnetwork\b/.test(text)) {
      result.initial = 'network';
      text = text.replace(/신경망|\bnetwork\b/, ' ');
    }
    if (/연구|\bstudy\b/.test(text)) {
      result.tab = 'study';
      text = text.replace(/연구|\bstudy\b/, ' ');
    }
    const live =
      /연속\s*(?:예측|운동|AI)|운동\s*연속|전환\s*감지|\b(?:rolling(?: forecast)?|switch detection)\b/i;
    if (live.test(text)) {
      const detect = /전환\s*감지|\bswitch detection\b/.test(text);
      result.tab = 'clock';
      result.rolling = detect ? 'alerts' : 'timeline';
      result.seconds = detect ? 15 : 45;
      text = text.replace(live, ' ');
    }
    text = text.replace(/3d|보기|보여\s*줘|열어\s*줘|\b(?:show|open|the)\b/g, ' ').trim();
    if (!text) return result;
    const pair = (before, after) => {
      if (
        before == null ||
        after == null ||
        !M.tasks.some((list) => list.includes(before) && list.includes(after))
      )
        return { invalid: true };
      return { ...result, before, after };
    };
    const codes =
      /^(?:코드|codes?|계단\s*기구|stairmill)\s*(\d{1,2})\s*(?:에서|→|to|->)\s*(\d{1,2})\s*(?:으?로)?$/.exec(
        text,
      );
    if (codes) {
      if (/계단|stairmill/.test(text) && Math.min(+codes[1], +codes[2]) < 19) return { invalid: true };
      return pair(+codes[1], +codes[2]);
    }
    const cycle =
      /^(?:실내\s*)?(?:자전거|cycl(?:e|ing))\s*(?:저항|r|resistance)\s*([135])\s*(?:에서|→|to|->)\s*(?:저항|r|resistance)?\s*([135])(?:\s*(?:으?로|at))?\s*(70|100)\s*rpm$/.exec(
        text,
      );
    if (cycle) {
      const pick = (v) => M.tasks[4].find((c) => table[c][2] === +v && table[c][1] === +cycle[3]);
      return pair(pick(cycle[1]), pick(cycle[2]));
    }
    const parts = text.split(/\s*(?:에서|→|\bto\b|->)\s*/);
    if (parts.length !== 2) return { invalid: true };
    const read = (s) =>
      /^(?:(?:from|초속)\s*)?(걷기|걸음|보행|달리기|뛰기|뒤로\s*걷기|오르막|walk(?:ing)?|run(?:ning)?|backward|incline)?\s*(?:(4|9)\s*(?:°|도|deg)\s*)?(초속\s*)?(\d(?:\.\d+)?)\s*(m\/s|미터|m)?\s*(?:으?로)?$/.exec(
        s,
      );
    const [a, b] = parts.map(read);
    if (!a || !b || (!a[1] && !b[1] && !a[5] && !b[5] && !text.includes('초속'))) return { invalid: true };
    const match = (p, q) => {
      let kind = p[1] || '';
      if (!kind && !p[2] && /뒤로|backward|오르막|incline/.test(q[1])) kind = q[1];
      const angle = +(p[2] ?? (/incline|오르막/.test(kind) ? q[2] : 0) ?? 0);
      return M.tasks.flat().filter((c) => {
        const v = value(c);
        if (v.angle !== angle || v.speed !== +p[4]) return false;
        if (/뒤로|backward/.test(kind)) return v.kind === 'back';
        if (/달리기|뛰기|run/.test(kind)) return v.kind === 'run';
        if (/오르막|incline/.test(kind)) return v.kind === 'incline';
        if (kind) return v.kind === 'walk' || v.kind === 'incline';
        return v.kind !== 'back';
      });
    };
    const to = match(b, a);
    for (const before of match(a, b))
      for (const after of to) if (M.task(before) === M.task(after)) return pair(before, after);
    return { invalid: true };
  }
  S.EffortTask = Object.freeze({
    request,
    value,
    kinds,
    names,
    setting,
    title,
    pair,
    canPlan,
    scenario,
    locate,
    history,
    generate,
  });
})(globalThis.HWMStudio);
