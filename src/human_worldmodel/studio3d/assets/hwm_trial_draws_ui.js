/* A virtual study subject supplies the hidden follow-up labs. The
 * conditional distribution uses independently generated trajectories. */
(function (S) {
  'use strict';
  const D = S.TrialDisposition,
    B = S.TrialDraws,
    C = S.TrialCharts,
    V = S.ExposureView,
    { chart, ink } = S.TrialDispositionPlot;
  const { round, abs, min, max } = Math;
  const { num, signed } = C;
  const ng = (x) => num(x, 2) + ' ng/mL';
  const width = (a) => num(a[0], 1) + '–' + num(a[2], 1);
  const targets = B.times.slice(5),
    ticks = targets.map((h) => h + ' h');
  const hours = Object.fromEntries(ticks.map((s, i) => [i, s]));
  const badge = (s, k = '') => `<span class="rv-key ${k}">${s}</span>`;
  function markup(t, { tabs, field, btn, plot }) {
    const point = (i) => (i ? i * 30 + t('분', ' min') : t('직전', 'Pre'));
    return `<div id="xp-vp-rv-blood-draw" class="rv-stack" hidden>
    <small id="xp-vp-rv-lab-size" class="vp-alert" hidden>${t('혈장 실험은 체중 40–160 kg에서 계산합니다.', 'This experiment accepts weights of 40–160 kg.')}</small>
    <div id="xp-vp-rv-lab-config" class="rv-stack">
     <div class="rv-inline lab-label"><b>${t('가상 채혈 · 42일차', 'Simulated draws · Day 42')}</b><small>${t('다파글리플로진', 'Dapagliflozin')} · 10 mg / 24 h</small></div>
     <div class="rv-controls">
      <div class="lab-setup">${field('lab-crcl', 'CrCl', 15, 140, 'any', 'mL/min')}
       <div><b>${t('어떤 집단에서 예측할까?', 'Which prior population?')}</b>
       ${tabs('known', { personal: t('프로필 반영', 'Profile'), mixed: t('조건 미상', 'Unknown') })}</div>
      </div>
      <small id="xp-vp-rv-lab-info"></small>
     </div>
     <div class="rv-anchor">
      <div class="rv-inline"><b>${t('2시간까지의 가상 검사', 'Virtual results through 2 h')} <span>ng/mL</span></b>${btn('new-case', t('다른 개인차', 'New variation'))}</div>
      <div class="lab-list">
       ${[0, 1, 2, 3, 4]
         .map(
           (i) => `<div class="lab-specimen" id="xp-vp-rv-vial-${i}">
         ${btn('keep-' + i, point(i), 'aria-pressed="true"')}
         <i aria-hidden="true"><span></span></i>
         <input type="number" min="0" max="1000" step="any" id="xp-vp-rv-sample-${i}" aria-label="${point(i)} · ng/mL" required autocomplete="off" inputmode="decimal">
       </div>`,
         )
         .join('')}
      </div>
      <div class="rv-inline lab-options">
       ${tabs('scheme', { all: t('모두', 'All'), pair: t('30·120분', '30 + 120'), last: t('120분', '120 only'), none: t('없음', 'None') })}
       <div class="xp-tools">
        ${btn('hold-labs', t('검사 고정', 'Hold labs'), 'aria-pressed="false"')}
        ${btn('reset-case', t('검사값 복원', 'Reset labs'))}
       </div>
      </div>
      <small id="xp-vp-rv-lab-method"></small>
      <small id="xp-vp-rv-lab-error" role="alert" hidden></small>
     </div>
     <div id="xp-vp-rv-waiting" class="rv-anchor">
       <b id="xp-vp-rv-stage-msg" role="status"></b>
       <progress id="xp-vp-rv-lab-progress" max="100" aria-label="${t('가상 경로 계산', 'Computing trajectories')}"></progress>
     </div>
     <div id="xp-vp-rv-posterior" class="rv-stack" hidden>
      <div class="rv-inline">${tabs('quantity', { lab: t('다음 검사', 'Next lab'), latent: t('혈장 농도', 'Latent plasma') })}${btn('reveal-labs', '', 'aria-pressed="false"')}</div>
      <div class="rv-hero">
        <div><span id="xp-vp-rv-predict-name"></span><strong id="xp-vp-rv-predict-value"></strong></div>
        <div class="rv-compare"><span>${t('10–90백분위', '10th–90th percentiles')}</span><b id="xp-vp-rv-predict-range"></b></div>
      </div>
      <div class="rv-anchor" id="xp-vp-rv-vs-labs" hidden>
       <b id="xp-vp-rv-pin-result"></b>
       <small id="xp-vp-rv-pin-note"></small>
      </div>
      <div class="rv-chart lab-plot">
        ${plot('predict-plot')}
        <div class="rv-legend">
         ${badge(t('갱신 중앙값', 'Updated median'))}
         ${badge(t('갱신 전', 'Prior'), 'lilac')}
         <span id="xp-vp-rv-pin-legend">${badge(t('고정 시점 예측', 'Pinned'), 'blue')}</span>
         <span id="xp-vp-rv-scale-legend">${badge(t('2시간 비례', 'Scaled'), 'peach')}</span>
         <span id="xp-vp-rv-held-legend">${badge(t('가상 결과', 'Simulated'), 'pk-white')}</span>
        </div>
        ${tabs('target-time', hours)}
      </div>
      <div class="rv-inline"><small id="xp-vp-rv-predict-hint"></small></div>
      <div class="rv-anchor" id="xp-vp-rv-actual" hidden>
       <b id="xp-vp-rv-actual-head"></b>
       <div id="xp-vp-rv-actual-values"></div>
       <small id="xp-vp-rv-actual-note"></small>
      </div>
      <div class="rv-anchor">
       <div class="rv-inline"><b>${t('예측을 지지하는 경로', 'Trajectory support')}</b><span class="rv-eyebrow">65,536</span></div>
       <div id="xp-vp-rv-weight-summary"></div>
       <small id="xp-vp-rv-weight-note"></small>
       <small id="xp-vp-rv-low-ess" class="vp-alert" hidden>${t('몇 개의 경로에 결과가 집중됩니다. 입력과 가정이 잘 맞지 않을 수 있어 수치가 불안정합니다.', 'A few trajectories dominate. The inputs may have little support and the numerical estimates can be unstable.')}</small>
      </div>
     </div>
     <details>
      <summary>${t('시뮬레이션 방법과 한계', 'Simulation and limits')}</summary>
      <p>${t('매일 같은 시각에 10 mg을 복용한 가상의 42일차입니다. 예시에는 약동학 개인차와 별도 측정 오차가 들어갑니다. 검사 고정을 누르면 초기 수치와 사용 시점이 유지되어 조건에 따른 예측 차이만 비교할 수 있습니다. 예시와 다른 값에는 후속 결과를 표시하지 않습니다.', 'A simulated day 42 at 10 mg per 24 hours. Each example has independent kinetic and measurement variation. Hold labs fixes both early readings and selected times so the effect of changing the profile can be compared. Results different from the example hide the follow-up.')}</p>
      <p>${t('나이, 체중, 기록된 성별, 이상체중 기준 절대 CrCl을 고정하거나 연구용 분포에서 다시 뽑습니다. 조사 집단과 eGFR은 입력에 쓰지 않습니다. 6명 검증과 같은 분포 가정을 사용하되 가상 경로는 브라우저에서 새로 생성합니다.', 'Fix age, weight, recorded sex and absolute CrCl at ideal body weight or draw them from the assumed study distribution. Both priors exclude survey label and indexed eGFR. The browser independently samples the model used for the six-profile experiment.')}</p>
      <p>${t('각 시점의 농도에 따라 오차가 달라지는 정규 모형으로 가중치를 계산합니다. 다음 검사는 측정 오차를 한 번 더 반영한 예측입니다. 띠는 시점별 80% 구간입니다. 실제 환자에서의 보장 범위나 연속 곡선의 구간을 뜻하지 않습니다.', 'Weights use a Gaussian error model whose SD varies with concentration. Next lab includes a new measurement error. Shading spans the middle 80% at each time, with no guarantee for an individual or the complete trajectory.')}</p>
      <p>${t('고정 예시와 연구 대조만 지원합니다. 진단이나 투약 결정을 위한 기능이 아닙니다. 가상 수치만 사용하세요.', 'Use fictional data for research only. Unsuitable for diagnosis or treatment decisions.')}</p>
      <div class="rv-credit">${V.link('pmid:23887724', 'van der Walt · 2013')} ${V.link('pmid:32663790', 'Van der Aart-van der Beek · 2020')}</div>
     </details>
     <div class="rv-credit">${S.WorldView.research(t, 'trialPlasma')}</div>
     <div class="rv-inline"><small>${t('실제 그래프에서 계산한 오차', 'Errors on published data')}</small>${btn('audit-draws', t('6명 결과 열기 →', 'Six people →'))}</div>
    </div>
   </div>`;
  }

  function create({
    t,
    bind,
    read,
    toggle,
    node,
    write,
    show,
    mark,
    html,
    set,
    listen,
    draw,
    go,
    plasma,
    clock,
  }) {
    let held,
      frame,
      requested,
      profile,
      key,
      bank,
      prior,
      observation,
      example,
      response,
      version,
      needle,
      drag;
    let known = 'personal',
      mask = 31,
      iteration = 0,
      lens = 'lab',
      position = 3,
      revealed = false;
    const modes = { all: 31, pair: 18, last: 16, none: 0 };
    const enabled = (i) => Boolean(mask & (1 << i));
    const current = (rows) => (lens === 'lab' ? rows.laboratory : rows.predictions);
    const edited = () => observation.some((x, i) => x !== example.labs[i]);
    const indexed = (values, color, extra = {}) => ({
      points: values.map((v, i) => [targets[i], v]),
      color,
      ...extra,
    });
    const active = () => !!profile && !node('blood-draw').hidden;
    function abort() {
      clearTimeout(frame);
      requested = null;
    }
    function clear() {
      abort();
      held =
        frame =
        profile =
        key =
        bank =
        prior =
        observation =
        example =
        response =
        version =
        needle =
        drag =
          null;
      revealed = false;
      iteration = 0;
      for (let i = 0; i < 5; i++) set('sample-' + i, '');
    }
    function initialize() {
      example = B.example(profile, profile.id + iteration * 5000);
      if (!held) observation = example.labs.slice(0, 5);
      revealed = false;
      version = null;
    }
    function reset() {
      observation = example.labs.slice(0, 5);
      revealed = false;
      draw();
    }
    function warn(k, v) {
      if (!active()) return true;
      if (!node(k).checkValidity()) {
        set(k, v);
        write(
          'lab-error',
          k === 'lab-crcl'
            ? t('CrCl 범위는 15–140 mL/min입니다.', 'CrCl range is 15–140 mL/min.')
            : t('가상 검사 범위는 0–1,000 ng/mL입니다.', 'Synthetic lab range is 0–1,000 ng/mL.'),
        );
        show('lab-error', true);
        return true;
      }
      return false;
    }
    read('lab-crcl', (v) => {
      if (warn('lab-crcl', profile.crcl)) return;
      plasma.editCrcl(+v);
      draw();
    });
    for (let i = 0; i < 5; i++) {
      bind('keep-' + i, () => {
        mask ^= 1 << i;
        draw();
      });
      read('sample-' + i, (v) => {
        if (held || warn('sample-' + i, observation[i])) return;
        if (+v !== observation[i]) revealed = false;
        observation[i] = +v;
        mask |= 1 << i;
        draw();
      });
    }
    bind('new-case', () => {
      iteration = (iteration + 1) % 199;
      initialize();
      draw();
    });
    bind('reset-case', reset);
    bind('hold-labs', () => {
      if (held) held = null;
      else if (response) held = { profile, known, response };
      draw();
    });
    bind('audit-draws', () => go('sampling-check'));
    bind('reveal-labs', () => {
      if (!edited()) {
        revealed = !revealed;
        draw();
      }
    });
    toggle('known', (v) => {
      known = v;
      draw();
    });
    toggle('scheme', (v) => {
      mask = modes[v];
      draw();
    });
    toggle('quantity', (v) => {
      lens = v;
      draw();
    });
    toggle('target-time', (v) => {
      position = +v;
      draw();
    });
    function point(e) {
      const idx = min(3, max(0, round((needle.time(e.clientX) - 2.5) * 2)));
      if (position !== idx) {
        position = idx;
        draw();
      }
    }
    listen('predict-plot', 'pointerdown', (e) => {
      if (e.button !== 0 || !needle) return;
      drag = e.pointerId;
      node('predict-plot').setPointerCapture(drag);
      point(e);
    });
    listen('predict-plot', 'pointermove', (e) => {
      if (drag === e.pointerId) point(e);
    });
    listen('predict-plot', 'lostpointercapture', () => {
      drag = null;
    });
    function sceneState() {
      const h = targets[position],
        minute = round(h * 60);
      const z = response?.predictions[position];
      const level = z ? z[1] : 0;
      const name = t('혈장 중앙값', 'Plasma P50');
      const base = C.overlay(t, profile, { plasma: level, depot: 0 });
      const pin = [['vein'], []];
      const overlay = {
        ...base,
        key: 'vp-blood-draw',
        names: { vein: name },
        parts: { body: pin, trunk: pin, abdomen: [[], []] },
        label: () => (z ? num(z[1], 1) + ' ng/mL' : '…'),
        tints(f, mode) {
          const color = base.tints(f, mode);
          color.rgba[7] = color.rgba[11] = 0.08;
          return color;
        },
      };
      return { overlay, minute, focus: 'vein', stamp: t('42일차', 'Day 42') + ' · ' + clock(minute) };
    }
    function side() {
      const z = response?.predictions[position];
      write('phase', t('혈장 중앙값', 'Plasma median'));
      write('assay', z ? num(z[1], 2) : '…');
      write('cell-tag', 'ng/mL');
      write('clock', t('42일차', 'Day 42') + ' · ' + ticks[position]);
      write('ng', z ? width(z) : '—');
      write(
        'explain',
        t(
          '3D는 측정 오차를 더하기 전의 혈장 중앙값과 10–90백분위(ng/mL)를 표시합니다.',
          'The body shows the latent plasma median and 10th–90th percentiles before measurement noise, in ng/mL.',
        ),
      );
    }

    function results() {
      const stamp = JSON.stringify([mask, observation]);
      if (version !== stamp) {
        response = mask
          ? B.estimate(
              bank,
              observation.map((x, i) => (enabled(i) ? x : null)),
            )
          : prior;
        version = stamp;
      }
      const { scale, ess, share, used } = response;
      const z = current(response),
        p = current(prior),
        v = z[position],
        original = p[position];
      const lab = lens === 'lab',
        changed = edited();
      const label = lab ? t('다음 검사', 'Next lab') : t('혈장 농도', 'Latent plasma');
      const median = z.map((x) => x[1]),
        base = p.map((x) => x[1]);
      const title = t(
        '2.5–4시간의 예측 중앙값과 80% 구간',
        'Pointwise medians and central 80% intervals at 2.5–4 h',
      );
      mark('quantity', lens);
      mark('target-time', String(position));
      write('predict-name', ticks[position] + ' · ' + label);
      write('predict-value', ng(v[1]));
      write('predict-range', width(v) + ' ng/mL');
      const d = signed(v[1] - original[1], 2);
      write(
        'predict-hint',
        t('갱신 전 ', 'Prior ') +
          ng(original[1]) +
          ' (' +
          width(original) +
          ')  ·  Δ ' +
          d +
          ' ng/mL' +
          (scale ? '  ·  ' + t('2시간 비례 ', 'Scaled ') + ng(scale[position]) : ''),
      );
      write('reveal-labs', revealed ? t('결과 숨기기', 'Hide labs') : t('가상 결과 공개', 'Reveal results'));
      node('reveal-labs').setAttribute('aria-pressed', String(revealed));
      show('reveal-labs', !changed);
      show('actual', revealed);
      show('held-legend', revealed);
      show('scale-legend', !!scale);
      const bounds = (i) => targets.map((h, j) => [h, z[j][i]]);
      const lines = [
        { points: [...bounds(2), ...bounds(0).reverse()], color: ink.plasma, ribbon: true },
        indexed(base, ink.reference, { dashed: true }),
      ];
      show('vs-labs', !!held);
      show('pin-legend', !!held);
      if (held) {
        const fixed = current(held.response).map((x) => x[1]);
        lines.push(indexed(fixed, ink.secondary, { dashed: true }));
        const ref = fixed[position];
        const subject = (who, p) =>
          who === 'mixed'
            ? t('조건 미상', 'Unknown')
            : [
                t(p.age + '세', p.age + 'y'),
                p.female ? t('여성', 'F') : t('남성', 'M'),
                num(p.weight, 1) + ' kg',
                'CrCl ' + num(p.crcl, 1),
              ].join(' · ');
        write(
          'pin-result',
          t('검사 고정 시점 대비 ', 'Change from pinned result ') + signed(v[1] - ref, 2) + ' ng/mL',
        );
        write(
          'pin-note',
          subject(held.known, held.profile) +
            '  (' +
            ng(ref) +
            ') → ' +
            subject(known, profile) +
            '  (' +
            ng(v[1]) +
            ')',
        );
      }
      if (scale) lines.push(indexed(scale, ink.metabolite, { dashed: true }));
      lines.push(indexed(median, ink.plasma));
      if (revealed) {
        const answer = (lab ? example.labs : example.truth).slice(5);
        lines.push(indexed(answer, ink.dots, { dots: true }));
        const mae = (point) => ng(point.reduce((sum, x, j) => sum + abs(x - answer[j]), 0) / 4);
        const hits = z.filter(([lo, , hi], j) => lo <= answer[j] && answer[j] <= hi).length;
        write(
          'actual-head',
          ticks[position] +
            ' · ' +
            t('가상 결과 ', 'Simulated ') +
            ng(answer[position]) +
            ' · Δ ' +
            signed(v[1] - answer[position], 2),
        );
        html(
          'actual-values',
          V.row(t('갱신 전 MAE', 'Prior MAE'), mae(base)) +
            V.row(t('갱신 후 MAE', 'Updated MAE'), mae(median)) +
            (scale ? V.row(t('2시간 비례 MAE', 'Scaled MAE'), mae(scale)) : '') +
            V.row(t('80% 구간 안의 시점', 'Inside 80% band'), hits + ' / 4'),
        );
        write(
          'actual-note',
          t(
            'Δ는 선택한 시점의 예측에서 가상 결과를 뺀 값입니다. MAE는 네 시점의 평균 절대 오차입니다. 한 예시에서는 검사값을 추가해도 오차가 커질 수 있습니다.',
            'Δ is median minus simulated result at the selected time. MAE averages absolute errors at all four times. Extra data can increase error on a single example.',
          ),
        );
      }
      needle = chart(node('predict-plot'), {
        id: 'draws',
        lines,
        start: 2.5,
        end: 4,
        ticks: targets,
        title: label + ' · ' + title,
      });
      needle.update(targets[position], ticks[position], [[v[1], ink.plasma]]);
      html(
        'weight-summary',
        V.row(t('반영한 검사', 'Included draws'), used + ' / 5') +
          V.row(t('유효 표본 크기', 'Effective sample size'), num(ess, 1)) +
          V.row(t('가장 큰 가중치', 'Largest weight'), num(100 * share, share < 0.01 ? 4 : 2) + '%'),
      );
      write(
        'weight-note',
        t(
          '검사값과 잘 맞는 경로에 높은 가중치를 줍니다. 유효 표본 크기는 가중치의 분산 정도를 나타내며 실제 환자 수나 임상 정확도를 뜻하지 않습니다.',
          'Trajectories matching the selected labs get more weight. Effective sample size measures weight concentration. It says nothing about patient counts or clinical accuracy.',
        ),
      );
      show('low-ess', ess < 50 || share > 0.1);
    }
    function controls() {
      mark('known', known);
      mark('scheme', Object.keys(modes).find((k) => modes[k] === mask) || 'custom');
      const own = known === 'personal';
      if (document.activeElement !== node('lab-crcl')) set('lab-crcl', profile.crcl);
      write(
        'lab-info',
        t('절대 CrCl은 이상체중 기준입니다. ', 'Absolute CrCl uses ideal body weight. ') +
          (own
            ? t(
                '같은 나이·성별·체중·CrCl에서 약동학 개인차를 생성합니다.',
                'Simulate kinetic variation at this age, recorded sex, weight and CrCl.',
              )
            : t(
                '예측할 때 네 조건을 모른다고 가정합니다. 위 프로필은 가상 예시를 만드는 데만 쓰입니다.',
                'The prior varies all four covariates. The profile still defines the synthetic example.',
              )),
      );
      show('lab-error', false);
      for (const k of ['reset-case', 'new-case']) node(k).disabled = !!held;
      node('hold-labs').setAttribute('aria-pressed', String(!!held));
      write('hold-labs', held ? t('고정 해제', 'Release') : t('검사 고정', 'Hold labs'));
      for (const btn of node('blood-draw').querySelectorAll('[data-xp-vp-rv-scheme]')) btn.disabled = !!held;
      const top = max(1, ...observation);
      observation.forEach((x, i) => {
        const vial = node('vial-' + i);
        node('keep-' + i).disabled = !!held;
        node('sample-' + i).readOnly = !!held;
        vial.dataset.used = String(enabled(i));
        vial.style.setProperty('--level', round((100 * x) / top) + '%');
        node('keep-' + i).setAttribute('aria-pressed', String(enabled(i)));
        if (document.activeElement !== node('sample-' + i)) set('sample-' + i, x);
      });
      write(
        'lab-method',
        held
          ? t(
              '검사를 고정했습니다. 이제 위 프로필이나 CrCl, 예측 집단을 바꿔 같은 값에서의 차이를 확인하세요.',
              'Early results are fixed. Change the profile, CrCl or prior population to see how forecasts differ for the same readings.',
            )
          : edited()
            ? t(
                '직접 입력한 값으로 갱신했습니다. 검사값을 복원하면 가상 결과를 다시 볼 수 있습니다.',
                'Custom results supplied. Reset labs to compare with the synthetic follow-up.',
              )
            : t(
                '시점을 눌러 검사값을 포함하거나 제외하세요. 액면은 가장 높은 수치에 대한 상대 농도입니다.',
                'Toggle times or edit numbers. Fill shows concentration relative to the highest reading.',
              ),
      );
    }
    // Keep the dialog interactive on mobile. Only one bank is retained
    // after a rebuild. A changed prior cancels any incomplete draw.
    function start(mode, params) {
      abort();
      requested = mode;
      const work = B.allocate();
      let col = 0;
      node('lab-progress').value = 0;
      write('stage-msg', t('가상 경로 생성 중', 'Generating virtual trajectories'));
      function step() {
        if (requested !== mode) return;
        try {
          const progress = node('lab-progress');
          if (work.progress < work.size) {
            const stop = performance.now() + 9;
            do B.generate(work, params, 128);
            while (work.progress < work.size && performance.now() < stop);
            progress.value = (84 * work.progress) / work.size;
          } else if (col < B.times.length) {
            write('stage-msg', t('시점별 농도 정렬 중', 'Indexing concentrations'));
            B.indexColumn(work, col++);
            progress.value = 84 + (15 * col) / B.times.length;
          } else {
            prior = B.estimate(work, Array(5).fill(null));
            bank = work;
            version = requested = null;
            progress.value = 100;
            draw();
            return;
          }
        } catch (err) {
          abort();
          node('blood-draw').setAttribute('aria-busy', 'false');
          write(
            'stage-msg',
            t(
              '경로 계산 중 오류가 발생했습니다. 설정을 확인하고 다시 시도하세요.',
              'Could not compute trajectories. Check the inputs and try again.',
            ),
          );
          console.error(err);
          return;
        }
        frame = setTimeout(step, 0);
      }
      frame = setTimeout(step, 0);
    }
    function render(q) {
      const valid = D.accepts(q);
      show('lab-size', !valid);
      show('lab-config', valid);
      if (!valid) {
        abort();
        profile = null;
        node('blood-draw').setAttribute('aria-busy', 'false');
        return false;
      }
      profile = { ...q, crcl: plasma.editCrcl() };
      const covariates = [q.age, q.weight, +q.female, profile.crcl].join('/');
      const mode = known === 'personal' ? covariates : 'mixed';
      const id = q.id + '/' + covariates;
      if (id !== key) {
        key = id;
        initialize();
      }
      controls();
      const ready = bank?.key === mode;
      node('hold-labs').disabled = !ready && !held;
      show('posterior', ready);
      show('waiting', !ready);
      node('blood-draw').setAttribute('aria-busy', String(!ready));
      if (ready) {
        abort();
        results();
      } else {
        response = needle = null;
        version = null;
        if (requested !== mode) start(mode, known === 'personal' ? profile : null);
      }
      side();
      return true;
    }
    return { render, scene: sceneState, clear, abort };
  }
  S.TrialDrawUI = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
