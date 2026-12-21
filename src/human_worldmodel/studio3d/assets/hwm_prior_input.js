/* Bounded assay inputs for two independent clocks. No uploads or eval. */
(function (S) {
  'use strict';
  const M = S.Prior;
  const clean = (v) =>
    v
      .normalize('NFKC')
      .replace(/−/gu, '-')
      .trim()
      .toLowerCase()
      .replace(/[.!?]$/u, '')
      .trim();
  const masks = (show = true) => M.oralTimes.map((_, k) => [k === 0 || show, k === 0 || show]);
  const defaults = () => ({
    ...M.defaults(),
    mask: masks(),
    cut: 0,
    source: 'median',
    custom: { iv: M.ivTimes.map(() => [false, false]), oral: M.oralTimes.map(() => [false, false]) },
  });
  const number = /^(?:0|[1-9]\d{0,3})(?:\.\d{1,5})?$/u;
  function request(value) {
    if (typeof value !== 'string' || value.length > 2000) return null;
    const text = clean(value);
    const hit = text.match(
      /^(검사\s*(?:이력|기억)|두\s*검사\s*비교|visit\s+memory|prior\s+response|paired\s+tests?)(?:[\s,:·]+|$)/u,
    );
    if (!hit) return null;
    const rest = text.slice(hit[0].length);
    if (/^(?:연구|결과|평가|실측|실측\s*평가|evidence|study|results?)$/u.test(rest)) return { evidence: true };
    if (/^(?:경로|두\s*경로|경로\s*3d|3d|routes?)$/u.test(rest)) return { routes: true };
    return { input: rest };
  }
  function parse(value) {
    if (typeof value !== 'string' || !value.trim() || value.length > 2000) return { error: 'syntax' };
    let text = clean(value),
      when = -1,
      need = false;
    const out = defaults(),
      used = new Set();
    out.source = 'prompt';
    out.mask = masks(false);
    const next = (re) => {
      const h = text.match(re);
      if (h) text = text.slice(h[0].length).replace(/^[\s,:;·]+/u, '');
      return h;
    };
    if (next(/^(?:이전\s*)?(?:정맥(?:\s*검사)?|iv(?:gtt)?)(?=[\s,:;·]|$)/u)) {
      while (text && !/^(?:경구|오늘|oral|ogtt)/u.test(text)) {
        const clock = next(/^([+-]?\d{1,3})\s*(?:분|min(?:ute)?s?)\s*(?:측정|때|후|에)?/u);
        if (clock) {
          if (need) return { error: 'syntax' };
          when = M.ivTimes.indexOf(Number(clock[1]));
          need = true;
        }
        if (when < 0) return { error: 'ivClock' };
        const signal = next(/^(혈당|인슐린|(?:blood\s+)?glucose|insulin)(?:\s*(?:수치|농도))?\s*(?:은|는|이|=)?/u);
        const amount = next(/^\d{1,4}(?:\.\d{1,4})?(?![\d.])/u);
        if (!signal || !amount) return { error: 'syntax' };
        const j = Number(/인슐린|insulin/u.test(signal[1]));
        const key = 2 * when + j;
        let x = Number(amount[0]);
        if (j) next(/^(?:[uμ]i?u\s*\/\s*ml|mu\s*\/\s*l)/u);
        else if (next(/^mmol\s*\/\s*l/u)) x = Math.round(x * 18.0156 * 10000) / 10000;
        else next(/^mg\s*\/\s*dl/u);
        if (!M.valid(x, j)) return { error: 'range' };
        if (used.has(key)) return { error: 'duplicate' };
        next(/^(?:이고|으로|로|에|그리고|and)\s*/u);
        out.iv[when][j] = x;
        out.custom.iv[when][j] = true;
        used.add(key);
        need = false;
      }
      if (need || !used.size) return { error: 'syntax' };
    }
    const today =
      next(/^(?:오늘\s*)?(?:경구(?:\s*검사)?|oral|ogtt)(?=[\s,:;·]|$)/u) || next(/^오늘(?=[\s,:;·]|$)/u);
    if (text) {
      const r = S.ChallengePrompt.parse(/^(혈당|인슐린|glucose|insulin)/u.test(text) ? 'fasting ' + text : text);
      if (r.error) return { error: r.error };
      out.cut = r.cut;
      out.mask = r.use;
      // Unspecified fasting assays keep these visit medians. ChallengePrompt
      // supports sparse baselines, so distinguish them from its own defaults.
      for (let k = 0; k < 5; k++)
        for (let j = 0; j < 2; j++) {
          if (k === 0 ? r.baseline[j] : r.use[k][j]) {
            out.oral[k][j] = r.rows[k][j];
            out.custom.oral[k][j] = true;
          }
        }
    } else if (today || !used.size) return { error: 'syntax' };
    return out;
  }
  const header = 'visit,minute,glucose_mg_dl,insulin_uiu_ml';
  function inputCSV(state) {
    const lines = [header];
    for (const [visit, clock] of [
      ['iv', M.ivTimes],
      ['oral', M.oralTimes],
    ]) {
      for (const [k, time] of clock.entries()) {
        const values = state[visit][k].map((v, j) => (visit === 'oral' && !state.mask[k][j] ? '' : v));
        lines.push([visit, time, ...values].join(','));
      }
    }
    return lines.join('\r\n') + '\r\n';
  }
  function readCSV(value) {
    if (typeof value !== 'string' || value.length > 16384) return { error: 'csv' };
    const lines = value
      .replace(/^\uFEFF/u, '')
      .trim()
      .split(/\r?\n/u);
    if (lines.shift() !== header || lines.length < 19 || lines.length > 23) return { error: 'csv' };
    const out = defaults();
    out.source = 'csv';
    out.mask = masks(false);
    let last = -1;
    for (let n = 0; n < lines.length; n++) {
      const fields = lines[n].split(',').map((v) => v.trim());
      const [visit, time] = fields;
      const iv = n < 18;
      if (fields.length !== 4 || visit !== (iv ? 'iv' : 'oral')) return { error: 'csv' };
      const i = (iv ? M.ivTimes : M.oralTimes).findIndex((t) => String(t) === time);
      if (i < 0 || (iv ? i !== n : i <= last || (n === 18 && i !== 0))) return { error: 'csv' };
      if (!iv) last = i;
      for (const j of [0, 1]) {
        const field = fields[j + 2];
        if (!iv && i > 0 && !field) continue;
        if (!number.test(field) || !M.valid(Number(field), j)) return { error: 'csv' };
        out[visit][i][j] = Number(field);
        out.custom[visit][i][j] = true;
        if (!iv) {
          out.mask[i][j] = true;
          if (i < 4) out.cut = Math.max(i, out.cut);
        }
      }
    }
    return out;
  }
  function outputCSV(issue) {
    const lines = [
      'issue_min,model,target_min,glucose_mg_dl,glucose_low80,glucose_high80,insulin_uiu_ml,insulin_low80,insulin_high80',
    ];
    for (const v of [issue.a, issue.b]) {
      for (let k = issue.cut + 1; k <= 4; k++) {
        const a = [0, 1].flatMap((j) => [v.path[k][j], ...v.band[k][j]]).map((x) => x.toFixed(6));
        lines.push([issue.cut * 30, v.method, k * 30, ...a].join(','));
      }
    }
    return lines.join('\r\n') + '\r\n';
  }
  function evidenceCSV() {
    const { fit, report: r } = S.PriorData;
    const lines = [
      'analysis,n,current_30min,targets_min,b_fasting_mae_mg_dl,a_prior_mae_mg_dl,change_mg_dl,lo95,hi95,improved,refits,source_doi',
    ];
    const p = r.primary;
    lines.push(
      [
        'initial',
        fit.n,
        'none',
        '30|60|90|120',
        p.pair_mae,
        p.prior_mae,
        p.change,
        ...p.refit95,
        p.improving,
        p.replicates,
        fit.dataset,
      ].join(','),
    );
    for (const [key, row] of Object.entries(r.matched)) {
      lines.push(
        [
          'post_hoc',
          fit.n,
          key,
          r.targets.join('|'),
          row.mae.fasting,
          row.mae.prior,
          row.paired.mean,
          ...row.paired.refit95,
          row.paired.negative,
          p.replicates,
          fit.dataset,
        ].join(','),
      );
    }
    return lines.join('\r\n') + '\r\n';
  }
  S.PriorInput = Object.freeze({ request, defaults, parse, inputCSV, readCSV, outputCSV, evidenceCSV });
})(globalThis.HWMStudio);
