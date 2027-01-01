/* Keep a complete synthetic candidate pool for preview. Screens are
 * based solely on pre-treatment measurements. No individual edits. */
(function (S) {
  'use strict';
  const T = S.Trial,
    V = S.ExposureView;
  const { num, signed } = S.TrialCharts;
  const { presets, checks } = S.TrialData.screening;
  const fields = T.screenKeys;
  const start = 'NCT01734785';
  const btn = (k, label, attr) => V.btn('vp-s-' + k, label, attr);
  const names = (t) => ({
    age: t('나이', 'Age'),
    bmi: 'BMI',
    egfr: 'eGFR',
    a1c: 'HbA1c',
    fpg: t('공복혈당', 'FPG'),
    duration: t('진단 후', 'Duration'),
  });
  const units = (t) => ({
    age: t('세', 'years'),
    duration: t('년', 'years'),
    bmi: 'kg/m²',
    egfr: 'mL/min/1.73 m²',
    fpg: 'mg/dL',
    a1c: '%',
  });
  function person(t) {
    return `<div class="vp-s-person" hidden id="xp-vp-s-person">
      <div class="xp-row"><b id="xp-vp-s-match"></b><div class="xp-tools">
       ${btn('pass', t('다음 통과자', 'Next match'))}${btn('fail', t('다음 제외자', 'Next excluded'))}
      </div></div>
      <div id="xp-vp-s-traits"></div><small id="xp-vp-s-person-note"></small>
     </div>`;
  }
  function banner(t) {
    return `<div class="vp-s-flag" id="xp-vp-s-flag" hidden><span id="xp-vp-s-active"></span><div class="xp-tools">${btn('open', t('조건 보기', 'Review criteria'))}${btn('clear', t('전체 복원', 'Restore pool'))}</div></div>`;
  }
  function markup(t) {
    const options = Object.fromEntries(Object.keys(presets).map((k) => [k, k]));
    const label = names(t),
      unit = units(t);
    const low = t('최솟값', 'Min'),
      high = t('최댓값', 'Max');
    const field = (k, j) => {
      const [lo, hi] = T.limits[k];
      const step = k === 'duration' || k === 'age' ? 1 : 'any';
      return `<input id="xp-vp-s-${k}-${j}" type="number" min="${lo}" max="${hi}" step="${step}" required title="${lo} – ${hi} ${unit[k]}" inputmode="${step === 1 ? 'numeric' : 'decimal'}" aria-label="${label[k]} · ${j ? high : low} · ${unit[k]}" autocomplete="off">`;
    };
    return `<section id="xp-vp-screening" class="xp-card vp-pane" hidden>
      <div class="xp-row"><h3>${t('누가 시험 조건을 통과할까?', 'Who meets the study criteria?')}</h3>
       <div class="xp-tools">${btn('all', t('제한 풀기', 'Clear limits'))}${btn('apply', t('통과자만 적용', 'Enroll matches'), 'class="xp-fill"')}</div>
      </div>
      <div class="vp-s-rules">
       ${V.select('vp-s-preset', t('선별 기준', 'Eligibility filters'), { all: t('전체 후보', 'All candidates'), ...options, custom: t('직접 설정', 'Custom') })}
       ${V.select('vp-s-precision', t('선별 시 정밀도', 'Screening precision'), { raw: t('계산값 그대로', 'Continuous'), rounded: t('검사값 반올림', 'Rounded labs') })}
       <div id="xp-vp-s-source" class="xp-links-row"></div>
      </div>
      <small>${t('등록된 시험의 수치 기준 일부를 근사합니다. 약물·기간은 위 설정을 유지합니다. 적용 전까지 기존 집단은 그대로입니다.', 'These filters approximate part of each protocol. Drug settings stay as shown. Changes remain a preview until enrollment.')}</small>
      <div id="xp-vp-s-error" class="vp-alert" role="alert" hidden></div>
      <div id="xp-vp-s-preview">
       <div class="vp-s-totals">
        <div><small>${t('통과 / 전체 후보', 'Eligible / candidates')}</small><strong id="xp-vp-s-count"></strong></div>
        <div><small>${t('통과율', 'Pass rate')}</small><strong id="xp-vp-s-rate"></strong></div>
        <div><small>${t('제외 · 두 조건 이상', 'Excluded · Multiple')}</small><b id="xp-vp-s-overlap"></b></div>
        <div class="vp-s-stack" aria-hidden="true" id="xp-vp-s-stack"></div>
       </div>
      </div>
      <div class="vp-s-grid">
       <div class="vp-s-range vp-head"><span>${t('기준', 'Criterion')}</span><span>${low}</span><span>${high}</span><span>${t('제외', 'Fail')}</span><span>${t('단독', 'Only')}</span></div>
       ${fields
         .map(
           (
             k,
           ) => `<div class="vp-s-range"><span>${label[k]}<small>${unit[k]}</small></span>${field(k, 0)}${field(k, 1)}
        <b id="xp-vp-s-any-${k}"></b><span id="xp-vp-s-only-${k}"></span></div>`,
         )
         .join('')}
      </div>
      <div class="xp-row"><label class="vp-s-open"><input type="checkbox" id="xp-vp-s-strict">${t('BMI 하한과 같은 값은 제외', 'Exclude the exact BMI lower bound')}</label>
       ${btn('ur', t('eGFR 하한 60', 'Set eGFR min to 60'))}
      </div>
      <small id="xp-vp-s-method"></small>
      <div id="xp-vp-s-results">
       <div class="xp-row"><h4>${t('선별로 달라진 모의 평균', 'How selection changes the means')}</h4><small id="xp-vp-s-endpoint"></small></div>
       <div id="xp-vp-s-comparison"></div>
       <div class="xp-row"><h4>${t('집단별 통과율', 'Pass rates by group')}</h4>
        ${V.select('vp-s-split', t('집단 나누기', 'Compare by'), { age: t('연령', 'Age'), sex: t('기록된 성별', 'Recorded sex'), group: t('인종·민족', 'Race and origin') })}
       </div>
       <div id="xp-vp-s-bands"></div><small id="xp-vp-s-groups"></small>
       <details><summary>${t('여러 이유가 겹치면 어떻게 세나요?', 'How do overlapping exclusions count?')}</summary><div id="xp-vp-s-reasons"></div>
        <small>${t('한 사람이 세 조건에 걸리면 각 조건에 ⅓명씩 배분합니다. 조건을 검사하는 순서와 관계없이 합이 전체 제외 인원입니다.', 'A person failing three filters contributes one third to each. These shares sum to everyone excluded, regardless of filter order.')}</small>
       </details>
       <details><summary>${t('실제 미국 조사 자료와 비교', 'Check against a later US survey')}</summary>
         <div id="xp-vp-s-proof"></div>
       </details>
       <small>${t('개별 편집값은 선별하지 않습니다. 적용하면 현재 편집은 초기화되고, 통과자의 기존 번호와 개인차는 유지됩니다. 임상 참여 자격을 판단할 수 없습니다.', 'Individual edits are excluded and reset on enrollment. Eligible candidates retain their IDs and random effects. These filters cannot establish clinical eligibility.')}</small>
      </div>
    </section>`;
  }
  function create({ t, node, html, write, show, bind, listen, set, val, draw, enroll }) {
    const label = names(t);
    const raw = t('계산값', 'Continuous'),
      rounded = t('반올림', 'Rounded');
    const pct = (x) => num(x * 100) + '%';
    let position = 0,
      pool,
      sim,
      settings,
      screen,
      activeRule,
      signature;
    function reset(config) {
      const rule = T.screenRule(config);
      set('s-preset', rule.preset ?? (config?.ranges ? 'custom' : 'all'));
      set('s-precision', rule.reported ? 'rounded' : 'raw');
      node('s-strict').checked = rule.open_bmi;
      for (const k of fields) rule.ranges[k].forEach((v, j) => set('s-' + k + '-' + j, v));
      signature = null;
    }
    function selected() {
      const ranges = {};
      for (const k of fields) {
        const pair = [0, 1].map((j) => node('s-' + k + '-' + j));
        if (pair.some((e) => !e.validity.valid) || pair[0].valueAsNumber > pair[1].valueAsNumber) {
          throw RangeError(
            label[k] +
              ' · ' +
              T.limits[k].join(' – ') +
              ' ' +
              units(t)[k] +
              ' · ' +
              t('최솟값과 최댓값을 확인하세요.', 'Check both limits and their order.'),
          );
        }
        ranges[k] = pair.map((e) => e.valueAsNumber);
      }
      const preset = Object.hasOwn(presets, val('s-preset')) ? val('s-preset') : null;
      return T.screenRule({
        ranges,
        open_bmi: node('s-strict').checked,
        preset,
        reported: val('s-precision') === 'rounded',
      });
    }
    function startPool(design, current, example = null) {
      pool = T.generate({ ...design, screen: null });
      position = Math.max(
        0,
        pool.findIndex((q) => q.id === current),
      );
      settings = sim = screen = null;
      reset(design.screen ?? { preset: example || start });
    }
    function drill(match) {
      if (!screen) return;
      for (let j = 1; j <= pool.length; j++) {
        const k = (position + j) % pool.length;
        if ((screen.misses[k].length === 0) === match) {
          position = k;
          draw();
          return;
        }
      }
    }
    bind('s-all', () => {
      reset({});
      draw();
    });
    bind('s-ur', () => {
      set('s-egfr-0', 60);
      customize();
    });
    bind('s-pass', () => drill(true));
    bind('s-fail', () => drill(false));
    bind('s-apply', () => {
      if (!screen?.enrolled.length) return;
      const rule = selected();
      const unrestricted =
        fields.every((k) => rule.ranges[k].every((v, j) => v === T.limits[k][j])) && !rule.open_bmi;
      enroll(unrestricted ? null : rule, pool[position].id);
    });
    listen('s-preset', 'change', () => {
      const preset = val('s-preset');
      if (preset === 'custom') {
        customize();
        return;
      }
      reset({ preset: preset === 'all' ? null : preset, reported: val('s-precision') === 'rounded' });
      draw();
    });
    function customize() {
      set('s-preset', 'custom');
      draw();
    }
    for (const k of fields) for (const i of [0, 1]) listen('s-' + k + '-' + i, 'input', customize);
    listen('s-strict', 'change', customize);
    listen('s-precision', 'change', draw);
    listen('s-split', 'change', draw);
    function proof(preset) {
      const rates = checks.fasting.rates[preset];
      const overview = ({ n, mae, rates }) =>
        V.row(
          t(
            `${n}명 · ${Object.keys(rates).length}개 기준`,
            `${n} people · ${Object.keys(rates).length} rules`,
          ),
          [mae.joint[0], mae.rounded[0], mae.empirical[0]].map((v) => num(v, 2)).join(' / '),
        );
      html(
        's-proof',
        `<p>${t('2021~23년 미국 NHANES 공복검사 201명과 연령·성별·조사 집단을 맞춘 별도 비교입니다. 선별 기준을 전부 통과하는 비율을 조사 가중치로 비교했습니다.', 'A separate comparison matched to 201 fasting participants in US NHANES 2021–23. Survey weights were used to compare the proportion passing every numerical criterion.')}</p>
       ${
         rates
           ? V.row(
               preset + ' · ' + t('조사 / 모형 / 반올림', 'Survey / Model / Rounded'),
               rates
                 .slice(0, 3)
                 .map((v) => num(v, 1) + '%')
                 .join(' / '),
             ) +
             V.row(
               t('모형 − 조사 · 조사 오차 95% 범위', 'Model − survey · 95% survey range'),
               rates
                 .slice(3)
                 .map((v) => signed(v, 1))
                 .join(' – ') + t(' %p', ' pp'),
             )
           : `<small>${t('기본 시험을 선택하면 해당 결과가 나옵니다. 사용자 설정은 검증되지 않았습니다.', 'Choose a study to see its check. No evidence for custom ranges.')}</small>`
       }
       <p>${t('평균 절대오차(%p) · 계산값 / 반올림 / 과거 조사율', 'MAE (pp) · Continuous / Rounded / Earlier survey rate')}</p>
       ${overview(checks.fasting)}${overview(checks.exam)}
       <small>${t('첫 난수 시드의 결과입니다. 공복검사 외 인원도 포함한 383명에서는 과거 조사율이 더 가까웠습니다. 이 비교로 실제 임상 모집률을 예측할 수 없습니다.', 'Results for the first seed. In the broader 383-person subset, historical rates were closer. Actual trial enrollment is untested.')}</small> ${V.link('COHORT_FIT', t('조사 근거', 'Survey sources'))}`,
      );
    }
    function outcomes(cfg) {
      const pass = [],
        fail = [];
      for (const [i, row] of sim.rows.entries()) (screen.misses[i].length ? fail : pass).push(row);
      const format = (title, group) =>
        group
          ? [title, group.n, signed(group.h.mean, 3), signed(group.f.mean, 1), num(group.auc.mean, 0)]
          : [title, 0, '—', '—', '—'];
      html(
        's-comparison',
        V.table(
          [t('집단', 'Group'), 'n', 'Δ HbA1c', 'Δ FPG', 'AUC'],
          [
            format(t('전체', 'All'), sim.summary),
            format(t('통과', 'Eligible'), T.summarize(pass)),
            format(t('제외', 'Excluded'), T.summarize(fail)),
          ],
        ),
      );
      write(
        's-endpoint',
        cfg.mg + ' mg · ' + cfg.weeks + t('주 · %p, mg/dL, ng·h/mL', 'w · pp, mg/dL, ng·h/mL'),
      );
      const split = val('s-split');
      const group =
        split === 'age'
          ? ['20–44', '45–64', '65–79']
          : split === 'sex'
            ? [t('여성', 'Female'), t('남성', 'Male')]
            : Object.values(S.TrialView.groups(t));
      const tally = group.map(() => [0, 0]);
      pool.forEach((q, i) => {
        const k =
          split === 'age' ? (q.age < 45 ? 0 : q.age < 65 ? 1 : 2) : split === 'sex' ? +!q.female : q.group;
        tally[k][0]++;
        if (!screen.misses[i].length) tally[k][1]++;
      });
      html(
        's-bands',
        tally
          .map(([n, m], i) =>
            n
              ? `<div class="vp-s-band"><span>${group[i]}</span><span>${m} / ${n}</span><div><i style="width:${pct(m / n)}"></i></div><b>${pct(m / n)}</b></div>`
              : '',
          )
          .join(''),
      );
      write(
        's-groups',
        (split === 'group' ? S.TrialView.groupInfo(t) + ' ' : '') +
          t(
            '같은 가상 인물을 유지하고 통과 여부만 바꿉니다. 30명 미만 집단의 수치는 특히 불안정합니다.',
            'The same synthetic people are retained for every filter. Counts below 30 can be particularly unstable.',
          ),
      );
    }
    function summary(cfg) {
      const { eligible: m, candidates: n, fraction, reasons, overlap } = screen.report;
      const preset = activeRule.preset;
      write('s-count', m + ' / ' + n);
      write('s-rate', pct(fraction));
      write('s-overlap', n - m + ' · ' + overlap);
      html(
        's-stack',
        `<i style="width:${pct(fraction)}"></i><i style="width:${pct((n - m - overlap) / n)}"></i><i style="width:${pct(overlap / n)}"></i>`,
      );
      html(
        's-source',
        preset ? V.link(preset, t('등록 자료', 'Registry')) : V.link('COHORT', t('근거', 'Sources')),
      );
      for (const k of fields) {
        write('s-any-' + k, reasons[k].any);
        write('s-only-' + k, reasons[k].only);
      }
      html(
        's-reasons',
        fields
          .filter((k) => reasons[k].any)
          .map((k) => V.row(label[k], num(reasons[k].share, 2)))
          .join('') || t('모두 통과', 'Everyone passes'),
      );
      outcomes(cfg);
      proof(preset);
      write(
        's-method',
        t(
          '제외는 해당 조건을 벗어난 수, 단독은 그 조건만 벗어난 수입니다. eGFR 하한은 근사치입니다.',
          '“Fail” counts everyone outside the limit. “Only” counts those who miss this criterion alone. eGFR thresholds are approximate.',
        ) +
          (activeRule.reported
            ? t(
                ' 선별에만 BMI·HbA1c는 소수 첫째 자리, 공복혈당은 정수로 반올림합니다.',
                ' Only for screening, round BMI and HbA1c to tenths and FPG to whole mg/dL.',
              )
            : ''),
      );
    }
    function candidate() {
      const q = pool[position];
      const failed = screen?.misses[position] ?? [];
      const match = !failed.length;
      write(
        's-match',
        !screen
          ? t('조건 확인 필요', 'Check filters')
          : match
            ? t('통과', 'Eligible')
            : t('제외', 'Excluded') + ' · ' + failed.map((k) => label[k]).join(', '),
      );
      node('s-match').dataset.match = screen && match ? 'yes' : 'no';
      for (const [key, available] of [
        ['pass', screen?.enrolled.length],
        ['fail', screen && pool.length - screen.enrolled.length],
      ])
        node('s-' + key).disabled = !available;
      html(
        's-traits',
        fields
          .map((k) => {
            const x = T.screenValue(k, q[k], activeRule?.reported);
            const digits = k === 'age' || k === 'duration' ? 0 : activeRule?.reported && k === 'fpg' ? 0 : 2;
            const display = num(x, digits);
            // Display rounding must not make a candidate look exactly on a cutoff.
            const edge = activeRule?.ranges[k].find(
              (v) => Math.sign(x - v) !== Math.sign(Number(display) - v),
            );
            const value = edge === undefined ? display : (x < edge ? '&lt;' : x > edge ? '&gt;' : '=') + edge;
            return `<div data-fail="${failed.includes(k)}" title="${x} ${units(t)[k]}"><span>${label[k]}</span><b>${value}</b></div>`;
          })
          .join(''),
      );
      write(
        's-person-note',
        t(
          '원래 후보의 선별값입니다. 제외자도 같은 조건으로 모의 계산합니다.',
          'Baseline screening values. Excluded candidates are also simulated for comparison.',
        ),
      );
    }
    function preview(cfg) {
      if (!pool) throw Error('Missing candidate pool');
      const key = JSON.stringify(cfg);
      if (!sim || key !== settings) {
        sim = T.simulate(pool, cfg);
        settings = key;
        signature = null;
      }
      let error = '';
      try {
        activeRule = selected();
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        error = e.message;
        activeRule = screen = signature = null;
      }
      if (activeRule) {
        const sig = JSON.stringify([activeRule, val('s-split')]);
        if (sig !== signature) {
          screen = T.screening(pool, activeRule);
          summary(cfg);
          signature = sig;
        }
        if (!screen.enrolled.length)
          error = t(
            '통과자가 없습니다. 조건을 넓히거나 제한을 풀어 보세요. 기존 모집 집단은 유지됩니다.',
            'No matches. Widen or clear the limits. Current enrollment stays intact.',
          );
      } else {
        for (const k of fields) {
          write('s-any-' + k, '—');
          write('s-only-' + k, '—');
        }
        html('s-source', '');
        write('s-method', '');
      }
      show('s-preview', !!screen);
      show('s-results', !!screen);
      show('s-error', !!error);
      write('s-error', error);
      node('s-apply').disabled = !!error;
      candidate();
      return { row: sim.rows[position], n: pool.length, position };
    }
    function note(design, n, edited = null) {
      const rule = design.screen;
      if (!rule) return '';
      const main = `${rule.preset ?? t('직접 설정', 'Custom')} · ${rule.reported ? rounded : raw} · ${t('통과', 'Eligible')} ${n}/${design.n}`;
      if (!edited) return main;
      const misses = T.screening([edited], rule)
        .misses[0].map((k) => label[k])
        .join(', ');
      return (
        main +
        ' · ' +
        (misses
          ? t(
              `개인 편집값이 ${misses} 기준을 벗어납니다. 모집 집단은 그대로입니다.`,
              `Edited values outside limits (${misses}). Enrollment stays unchanged.`,
            )
          : t('편집값도 기준을 통과합니다.', 'Edits also meet these criteria.'))
      );
    }
    function leave() {
      screen = pool = sim = settings = signature = activeRule = null;
    }
    return {
      preview,
      startPool,
      leave,
      note,
      move(delta) {
        position = (position + delta + pool.length) % pool.length;
        draw();
      },
      select(i) {
        if (i >= 0 && i < pool.length) {
          position = i;
          draw();
        }
      },
    };
  }
  S.TrialScreenUI = Object.freeze({ markup, person, banner, create });
})(globalThis.HWMStudio);
