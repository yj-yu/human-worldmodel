/* Local-only controls for profile, field data, evidence and optional inference. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    V = S.WorldView;
  const { icon, tool, btn, clock, value, difference, unit, metrics } = V;
  function save(blob, file) {
    const url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function csv(result, deltas = false) {
    const { current, base, bands } = result;
    const head = ['minute', 'time', 'day'];
    // Preserve earlier column positions even when related metrics are
    // grouped together in the on-screen list.
    const added = ['diuresis', 'retained', 'bladder', 'voided', 'glucoseLoss'];
    const columns = metrics.filter((k) => !added.includes(k)).concat(added);
    for (const k of columns) {
      const suffix = '_' + k + '_' + unit(k).replaceAll('/', '_per_').replace('µ', 'u');
      for (const kind of ['model', 'reference', 'sensitivity_min', 'sensitivity_max']) head.push(kind + suffix);
      if (deltas) head.push('delta' + suffix);
    }
    const lines = [head.join(',')];
    for (let t = 0; t <= current.n; t++) {
      const out = [t, clock(current.start + t), Math.floor((current.start + t) / 1440)];
      for (const k of columns) {
        for (const data of [current.data[k], base.data[k], bands[k].low, bands[k].high])
          out.push(data[t].toFixed(4));
        if (deltas) out.push((current.data[k][t] - base.data[k][t]).toFixed(4));
      }
      lines.push(out.join(','));
    }
    return new Blob(['\uFEFF', lines.join('\r\n'), '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  function evidence(st, info, studies) {
    const { t } = st.l;
    const sourceCount = (info.parts - 5).toLocaleString('en-US');
    return `<div id="w-studies">${studies.html()}</div>
    <p class="w-notice">${t('가상 조건을 비교하는 연구용 모형입니다. 개인의 실제 상태를 예측하거나 진단·치료·투약·운동 안전성을 판단할 수 없습니다.', 'Research model for comparing scenarios. Do not use for personal predictions, diagnosis, treatment, dosing or exercise clearance.')}</p>
    <h3>${t('계산 방식과 제한', 'Methods and limitations')}</h3>
    <p>${t('시작 시각부터 분 단위로 최대 24시간을 계산합니다. 혈당·인슐린은 축약한 흡수·피드백 모형을 사용하고 걷기·달리기는 속도와 경사로 산소 소비량을 추정합니다. 수면과 긴장, 열, 수분의 상호작용은 탐색적 가정입니다.', 'The model integrates up to 24 hours at one-minute intervals. Reduced glucose–insulin feedback and absorption dynamics are coupled to estimates of oxygen demand from walking and running speed and grade. Interactions of sleep, stress, heat and water are exploratory.')}</p>
    <p>${t('음영은 24가지 매개변수 변경과 기본 실행의 최솟값–최댓값입니다. 통계적 신뢰구간이나 개인의 정상 범위로 해석할 수 없습니다. 나이는 18–80세 범위이며, 임신·질환·약물의 효과는 적용하지 않습니다.', 'Shading spans the nominal trajectory and 24 parameter perturbations. It has no confidence level or clinical interpretation. Ages 18–80 only. Pregnancy, illness and medication effects are outside scope.')}</p>
    <details><summary>${t('논문과 공개 데이터 출처', 'Papers and public data')}</summary>
      <ul class="w-citations">
        <li>Cramer &amp; Jay 2019 · DOI 10.1152/japplphysiol.00191.2018 · ${t('열 교환 계산식', 'Partitional calorimetry')}</li>
        <li>Peel et al. 2022 · DOI 10.1371/journal.pone.0278652 · CC BY 4.0 · ${t('S1 데이터 재분석', 'S1 Data reanalysis')}</li>
        <li>Jang et al. 2019 · DOI 10.3390/jcm8122191 · CC BY 4.0 · ${t('한국 성인 체력 표 2 재구성', 'adapted KISS FitS Table 2')}</li>
        <li>Formenti et al. 2015 · DOI 10.14814/phy2.12500 · ${t('자전거 출력·회전수', 'Cycling power and cadence')}</li>
        <li>Crouter et al. 2019 · DOI 10.1371/journal.pone.0226290 · CC BY 4.0 · ${t('S1 재분석', 'S1 reanalysis')}</li>
        <li>Schantz et al. 2019 · DOI 10.1371/journal.pone.0219741 · CC BY 4.0 · ${t('표 1·3 재계산', 'adapted Tables 1 & 3')}</li>
        <li>CGMacros · PhysioNet · DOI 10.13026/3z8q-x658 · DOI 10.1038/s41597-025-05851-7 · CC BY-NC-SA 4.0</li>
        <li>Molina Arias, Ciężarek, Smoleń, Broniec-Wójcik & Zyznawska · AGH (2026) · DOI 10.58032/AGH/D5WLM0 · CC BY 4.0</li>
        <li>Philip et al. · DOI 10.1136/bmjresp-2021-000959 · Chiba et al. · DOI 10.7759/cureus.93367 · Engeroff et al. · DOI 10.1186/s12995-024-00428-3</li>
        <li>Cho Kim et al. · DOI 10.6084/m9.figshare.14933463.v3 · CC BY 4.0 · ${t('좌심실 평균 형상', 'registered LV means')}</li>
        <li>Yan et al. · DOI 10.1186/s12933-021-01262-1 · CC BY 4.0 · ${t('그림 3, 표 2 재구성', 'adapted Fig. 3 and Table 2')}</li>
        <li>Hofrichter et al. · DOI 10.1007/s10554-021-02213-3 · CC BY 4.0 · ${t('표 2 회전각 크기', 'Table 2 rotation magnitudes')}</li>
        <li>Reiss & Stricker · PAMAP2 · UCI · DOI 10.24432/C5NW2H</li>
        <li>CDC/NCHS · NHANES 2021–2023 · DEMO_L, BMX_L, BPXO_L, GLU_L</li>
        <li>CDC/NCHS · NHANES 1999–2004 · CVX, BPX, DEMO</li>
        <li>ACSM · DOI 10.2486/indhealth.2024-0015 · DOI 10.3390/sports11120235</li>
        <li>Dalla Man, Rizza & Cobelli (2007) · Meal Simulation Model of the Glucose-Insulin System · IEEE TBME</li>
        <li>Morris et al. (2015) · PNAS · DOI 10.1073/pnas.1418955112</li>
        <li>Rao et al. (2015) · JCEM · DOI 10.1210/jc.2014-3911</li>
        <li>DiPietro et al. (2013) · Diabetes Care · DOI 10.2337/dc13-0084</li>
        <li>Tanaka et al. (2001) · JACC · PMID 11153730</li>
        <li>Swain et al. (1998) · Med Sci Sports Exerc · PMID 9502363</li>
        <li>2024 Adult Compendium · DOI 10.1016/j.jshs.2023.10.010</li>
        <li>Baker (2017) · Sports Med · PMC5371639</li>
        <li>Grzegorzewski et al. (2021) · DOI 10.3389/fphar.2021.752826</li>
        <li>Borbély (2022) · J Sleep Res · DOI 10.1111/jsr.13598</li>
      </ul>
      <p>${t('가정과 재현 방법은 저장소의 두 문서에서 확인할 수 있습니다.', 'See the two repository documents for assumptions and reproduction.')}</p>
      <code>docs/14-world-state.md · tools/evidence/README.md</code>
    </details>
    <details><summary>${t('3D 자료와 라이선스', '3D data and licenses')}</summary>
      <p>${t(`BodyParts3D 4.0 성인 남성 참조 구조 ${sourceCount}개와 3.0의 폐엽 5개를 단순화하고 조명을 계산했습니다. 폐엽은 흉곽에 맞게 변형했습니다. 체형은 입력과 독립적입니다. 신경 경로는 일부만 포함됩니다. 심장·폐 움직임은 주기를 설명하는 도식입니다.`, `${sourceCount} BodyParts3D 4.0 adult male structures and 5 fitted v3.0 lobes with reduced geometry and baked lighting. Anatomy is independent of the inputs. Nerve coverage is partial. Cardiac and respiratory motion illustrate rates only.`)}</p>
      <p>BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International. BodyParts3D, Copyright© The Database Center for Life Science, licensed under CC BY 4.0.</p>
      <code>creativecommons.org/licenses/by/4.0/ · tools/atlas/README.md</code>
      <p>${info.backend} · ${info.triangleCount.toLocaleString('en-US')} △</p>
    </details>`;
  }

  function create(host, st, a) {
    const { l } = st,
      { t, name, at, info: eventInfo } = l;
    const $ = (id) => host.querySelector('#w-' + id);
    const dialog = $('dialog'),
      pack = a.pack;
    const observedKeys = Object.keys(D.readingLimits);
    const presentKeys = (points) => observedKeys.filter((key) => points.some((p) => Object.hasOwn(p, key)));
    let moleculeFrames = 0;
    let brainFrames = 0;
    function applyGlucoseTime(minute) {
      close();
      a.metric('glucose');
      a.setTime(minute);
      $('surface').focus({ preventScroll: true });
    }
    const onMoleculeFrame = () => ++moleculeFrames;
    let studies,
      studyViewer = null,
      home = null,
      active = '',
      arg = null,
      editPerson = null,
      priorFocus = null;
    const ok = (key, label) => btn(key, label, '', 'w-primary');
    const moveButton = (k, symbol, label, copy) =>
      btn(
        k,
        label,
        icon(symbol, 21) + '<span><b>' + label + '</b><small>' + copy + '</small></span>' + icon('more', 16),
        'w-row-link',
      );
    const chooser = () =>
      metrics
        .map((k) => btn('choose-' + k, name(k), name(k), 'w-chip', `aria-pressed="${k === st.metric}"`))
        .join('');
    function show(k, title, html, bottom = '', wide = false) {
      a.play(false);
      studyViewer?.dispose();
      studyViewer = null;
      if (active === 'apartment' && k !== active) a.resumeMotion();
      active = k;
      if (!dialog.open) priorFocus = document.activeElement;
      dialog.className = wide ? 'w-wide' : '';
      const labs = S.WorldLabs.lab(k) || k === 'cycle-breath' || k === 'meal-ride' || k === 'sensor-trend' || k === 'exercise-step' || k === 'cooldown' || k === 'stairs' || k === 'effort' || k === 'daily' || k === 'joint-power' || k === 'kidney' || k === 'renal-mri' || k === 'exposure' || k === 'meal-flow-study' || k === 'meal-heart' || k === 'tilt' || k === 'urine-signal'
        ? tool('lab-list', t('3D 실험실 목록', 'All 3D labs'), 'labs', 'w-lab-home')
        : '';
      dialog.innerHTML = `<div class="w-dialog-head">${labs}<h2 id="w-title">${title}</h2>${tool('dismiss', t('닫기', 'Close'), 'close')}</div>
        <div class="w-dialog-body">${html}</div>
        <div class="w-form-error" role="alert" hidden></div>
        ${bottom ? `<div class="w-dialog-end">${bottom}</div>` : ''}`;
      if (!dialog.open) dialog.showModal();
      else dialog.querySelector('.w-dialog-head button')?.focus({ preventScroll: true });
      dialog.scrollTop = 0;
    }
    function error(text) {
      const n = dialog.querySelector('.w-form-error');
      if (n) {
        n.textContent = text;
        n.hidden = !text;
      }
    }
    function close() {
      studyViewer?.dispose();
      studyViewer = null;
      if (dialog.open) dialog.close();
      a.exitView?.();
      a.resumeMotion();
      active = '';
      studies = null;
      arg = null;
      editPerson = null;
      dialog.replaceChildren();
      if (priorFocus?.isConnected && st.active) priorFocus.focus({ preventScroll: true });
      priorFocus = null;
    }
    const fromHome = () => active === 'challenge-lab' && dialog.classList.contains('ch-from-home');
    function dismiss() {
      if (fromHome()) return open('apartment', { resumeSection: true });
      close();
    }
    // A subview of the apartment shares its native dialog. After several
    // returns Chromium can issue an uncancelable close request. Handle
    // the keyboard navigation before it can hide the restored apartment.
    dialog.addEventListener('keydown', (e) => {
      if (!fromHome() || e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) dismiss();
    });
    dialog.addEventListener('cancel', (e) => {
      if (!e.cancelable) return close();
      e.preventDefault();
      dismiss();
    });
    function nearestPoint(rows, tick) {
      return rows.reduce(
        (prev, p) => (!prev || Math.abs(p.minute - tick) < Math.abs(prev.minute - tick) ? p : prev),
        null,
      );
    }
    function measurementStepper(key) {
      if (!D.readings(st.result.current, st.points, key).length) return '';
      return `<div id="w-reading-step">
          ${tool('reading-before', t('이전 측정 시점', 'Previous reading'), 'left')}
          <output id="w-reading-value"></output>
          ${tool('reading-after', t('다음 측정 시점', 'Next reading'), 'right')}
          ${btn('reading-largest', t('절대오차가 가장 큰 시점', 'Largest absolute error'), t('최대 오차', 'Max error'), 'w-chip')}
        </div>`;
    }
    function readingAt(key, tick) {
      const row = $('reading-step');
      if (!row) return;
      const run = st.result.current;
      const pts = D.readings(run, st.points, key);
      if (!pts.length) return;
      const find = (before) => (before ? pts.findLast((p) => p.minute < tick) : pts.find((p) => p.minute > tick));
      const display = (v) => Number(v.toFixed(2));
      for (const prev of [true, false]) {
        const point = find(prev);
        const button = row.querySelector(prev ? '[data-w="reading-before"]' : '[data-w="reading-after"]');
        button.disabled = !point;
        button.dataset.tick = point?.minute;
      }
      const error = (p) => run.data[key][p.minute] - p[key];
      const largest = pts.reduce((a, b) => (Math.abs(error(b)) > Math.abs(error(a)) ? b : a));
      row.querySelector('[data-w="reading-largest"]').dataset.tick = largest.minute;
      const here = pts.find((p) => p.minute === tick);
      const text = $('reading-value');
      if (!here) text.textContent = t('이 시각에 측정값 없음', 'No reading at this time');
      else {
        const delta = display(error(here));
        text.textContent =
          t('측정 ', 'Reading ') +
          display(here[key]) +
          ' ' +
          unit(key) +
          ' · ' +
          t('오차 ', 'Error ') +
          (delta > 0 ? '+' : '') +
          delta;
      }
    }
    function refresh() {
      if (!active) return;
      if (active === 'labs') return S.WorldLabs.refresh(dialog, st);
      if (active === 'graph' || active === 'effects') {
        const k = st.metric,
          tick = st.minute,
          { bands } = st.result;
        $('graph-clock').textContent = at(st.start, tick);
        if (active === 'graph') {
          const c = bands[k];
          readingAt(k, tick);
          $('interval').textContent = value(k, c.low[tick]) + ' – ' + value(k, c.high[tick]) + ' ' + unit(k);
        }
        if (active === 'effects') {
          const rows = st.contributions
            .map(({ event, data }) => ({ event, delta: data[k][tick] }))
            .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
          const span = Math.max(...rows.map((r) => Math.abs(r.delta)), 0.001);
          $('effect-list').innerHTML =
            rows
              .map(
                ({ event: e, delta }) => `<div class="w-effect-row">
            <div><strong>${l.eventName(e.kind)}</strong> · ${at(st.start, e.at)}<small>${l.eventLine(e)}</small></div>
            <div><b>${difference(k, delta)}</b> ${k === 'pressure' ? 'pp' : unit(k)}</div>
            <i style="width:${(Math.abs(delta) * 50) / span}%;left:${delta < 0 ? 50 + (delta * 50) / span : 50}%;background:${delta < 0 ? '#62c9f5' : '#ff9776'}"></i>
          </div>`,
              )
              .join('') || `<p>${t('먼저 상황을 입력하세요.', 'Enter a scenario first.')}</p>`;
        }
      }
    }
    function graph(k) {
      const big = k === 'graph';
      const { metric: key } = st,
        run = st.result.current;
      if (!big) st.contributions ||= D.contributions(run);
      const title = big ? t('시간별 변화', 'Time course') : t('조건별 영향', 'Event contributions');
      const text = big
        ? eventInfo(key)
        : t(
            '각 조건 하나만 빼고 다시 계산해, 전체 실행과의 차이를 표시합니다. 상호작용이 있어 각 값을 더해도 전체 차이와 일치하지 않을 수 있습니다.',
            'Each difference removes one event and reruns the simulation. Interactions mean the differences may not add up.',
          );
      show(
        k,
        title,
        `<div class="w-metric-picker">${chooser()}</div>
        <div class="w-row w-graph-time"><h3 id="w-graph-clock"></h3>${big ? '<span id="w-interval"></span>' : ''}</div>
        ${a.graphFeature(st, true)}
        ${big && ['oxygen', 'steps', 'stepRate', 'hr', 'ventilation', 'tidal', 'breaths', 'energy', 'flow'].includes(key) && st.events.some((e) => e.kind === 'walk' && !e.grade) ? btn('compare-level', t('평지 걷기의 두 산소식 비교', 'Compare oxygen equations on level walks'), icon('sliders', 15) + t('ACSM ↔ 평지 산소식', 'ACSM ↔ Level VO₂'), 'w-inline') : ''}
        ${big && ['sweat', 'sweatRate', 'evap', 'ceiling'].includes(key) ? btn('compare-sweat', t('같은 일정에서 두 발한 방식 비교', 'Compare both sweat methods with these events'), icon('sliders', 15) + t('기본 ↔ 열수지 발한 비교', 'Standard ↔ Heat-based sweat'), 'w-inline') : ''}
        ${big ? measurementStepper(key) : ''}
        ${big && st.points.length ? `<div class="w-residuals">${residuals(true)}</div><p>${t('MAE는 측정값과의 평균 절대오차, 편향은 모의값에서 측정값을 뺀 평균입니다.', 'MAE is the mean absolute error against readings. Bias is the mean of model minus reading.')}</p>` : ''}
        <p>${text}</p>
        ${big && ['steps', 'stepRate'].includes(key) ? `<p>${t('민감도 계산에서 키와 속도를 고정해 음영의 폭이 0입니다. 걷기 오차는 공개 데이터의 연령별 비교에서, 달리기 오차는 달리기 연구 결과에서 확인하세요.', 'Sensitivity holds speed and height fixed, so the band has zero width. For errors see age groups in Public data for walking, or Study in the running lab.')}</p>` : big ? `<p>${t('음영과 위 범위는 24가지 매개변수 변화에서 얻은 최솟값과 최댓값입니다. 개인의 예측 구간이 아닙니다.', 'Band and range show extrema from 24 parameter perturbations. They have no predictive coverage.')}</p>` : '<div id="w-effect-list"></div>'}
        ${a.warningsForRuns() ? `<p class="w-notice">${a.warningsForRuns()}</p>` : ''}
        ${st.referencePerson ? `<p class="w-ab">A → B · ${V.profileChanges(st)}</p>` : ''}`,
        btn(
          big ? 'effects' : 'graph',
          big ? t('조건별 영향', 'Event contributions') : t('시간별 변화', 'Time course'),
          '',
          'w-inline',
        ) + ok('dismiss', t('완료', 'Done')),
        true,
      );
      a.values();
    }
    function referenceFields(reading) {
      const labels = {
        speed: t('속도', 'Speed'),
        slope: t('오르막 경사', 'Grade'),
        pulse: t('2분 시점 심박수', 'HR at 2 min'),
      };
      return `<section class="w-offset">
        <label><input type="checkbox" id="w-anchor-on" ${reading ? 'checked' : ''}>${t('이전 보행 기록으로 심박수 보정', 'Adjust walking HR using an earlier reading')}</label>
        <div id="w-anchor" hidden>
          <p>${t('기존 기록 중 일정한 속도로 걷기 시작하고 2분이 된 시점의 값을 사용합니다. 새로 운동할 필요가 없습니다.', 'Use a prior pulse reading two minutes after starting a walk at constant speed. No new exercise is needed.')}</p>
          <div class="w-anchor-grid">${Object.entries(D.walkReading)
            .map(
              ([key, limits]) =>
                `<label>${labels[key]}<span><input type="number" min="${limits.min}" max="${limits.max}" step="any" placeholder="${limits.min}–${limits.max}" value="${reading?.[key] ?? ''}" data-w-anchor="${key}" id="w-anchor-${key}" autocomplete="off" required disabled>${limits.unit}</span></label>`,
            )
            .join('')}
          </div>
          <output id="w-adjust" role="status"></output>
          <p>${t('모의값과 기록 차이의 70%를 걷기 중 목표 심박수에 더합니다. 보정 한도는 ±20 bpm입니다. 18–49세의 경사 보행에서만 비교한 실험 기능입니다. 같은 기록을 정확도 평가에 재사용하지 마세요.', 'Adds 70% of the observed minus modeled pulse to the walking target, limited to ±20 bpm. Exploratory, tested only for treadmill walks at ages 18–49. Keep this reading separate from accuracy comparisons.')}</p>
        </div>
      </section>`;
    }
    function cycleFields(reading) {
      const labels = {
        rest: t('운동 전 앉은 자세', 'Seated rest'),
        active: t('50 W 5분 시점', 'After 5 min at 50 W'),
      };
      return `<section class="w-offset"><label><input type="checkbox" id="w-cycle-on" ${reading ? 'checked' : ''}>${t('이전 실내 자전거 기록으로 호흡수 보정', 'Adjust cycling breaths from a prior 50 W record')}</label>
       <div id="w-cycle-anchor" hidden>
         <p>${t('이전에 일정한 50 W에서 페달을 밟았을 때의 호흡수와 같은 날의 안정 호흡수가 있으면 입력하세요. 별도 운동은 필요 없습니다.', 'Use existing breathing rates from one 50 W ergometer session. No new exercise needed.')}</p>
         <div class="w-anchor-grid">${Object.entries(D.cycleReading)
           .map(
             ([k, r]) =>
               `<label>${labels[k]}<span><input type="number" id="w-cycle-${k}" min="${r.min}" max="${r.max}" step="any" value="${reading?.[k] ?? ''}" placeholder="${r.min}–${r.max}" autocomplete="off" required disabled>${r.unit}</span></label>`,
           )
           .join('')}</div>
         <output id="w-cycle-adjust" role="status"></output>
         <p>${t('50 W에서 예측한 호흡수 증가분과 기록의 차이를 절반만 반영합니다. 50~100 W에서 점차 적용하며 100~200 W에서 최대 ±6회/분입니다. 100 W 검산은 토론토 20명과 녹스빌 13명으로 제한됩니다.', 'Adds half the observed minus predicted rise at 50 W, gradually from 50 to 100 W. Limit ±6/min from 100–200 W. The 100 W check covers 20 people in Toronto and 13 in Knoxville.')}</p>
       </div></section>`;
    }
    function updateAnchor() {
      const validCirculation = ['hr', 'flow', 'flowGain'].every((k) => $('val-' + k).validity.valid);
      $('flow-info').textContent = validCirculation
        ? t('안정 시 1회 박출량 ', 'Resting stroke volume ') +
          ((1000 * editPerson.flow) / editPerson.hr).toFixed(1) +
          ' mL · ΔQ/ΔVO₂ ' +
          editPerson.flowGain.toFixed(1)
        : '';
      const validPK = ['caffeineHalf', 'caffeineRate'].every((k) => $('val-' + k).validity.valid);
      const ka = editPerson.caffeineRate,
        ke = Math.LN2 / editPerson.caffeineHalf;
      $('coffee-peak').textContent = validPK
        ? t('한 번에 마실 때 예상 최고점은 약 ', 'Estimated peak after a single dose ≈ ') +
          Math.round((60 * Math.log(ka / ke)) / (ka - ke)) +
          t('분 뒤입니다.', ' min.')
        : '';
      if ($('walk-glucose').checked) editPerson.walkGlucose = true;
      else delete editPerson.walkGlucose;
      if ($('thermal-on').checked) editPerson.thermalSweat = true;
      else delete editPerson.thermalSweat;
      const on = $('anchor-on').checked;
      $('anchor').hidden = !on;
      delete editPerson.walkReading;
      const reading = {};
      for (const n of dialog.querySelectorAll('[data-w-anchor]')) {
        n.disabled = !on;
        reading[n.dataset.wAnchor] = n.valueAsNumber;
      }
      $('adjust').textContent = '';
      const cycling = $('cycle-on').checked;
      $('cycle-anchor').hidden = !cycling;
      delete editPerson.cycleReading;
      const breaths = {};
      for (const k of Object.keys(D.cycleReading)) {
        const n = $('cycle-' + k);
        n.disabled = !cycling;
        breaths[k] = n.valueAsNumber;
      }
      $('cycle-adjust').textContent = '';
      const valid = !dialog.querySelector('input:invalid');
      if (on && valid) editPerson.walkReading = reading;
      if (cycling && valid) {
        editPerson.cycleReading = breaths;
        const offset = D.cycleOffset(editPerson);
        $('cycle-adjust').textContent =
          t('100 W 이상 보정량 ', 'Adjustment ≥100 W ') + (offset > 0 ? '+' : '') + offset.toFixed(1) + ' /min';
      }
      const base = st.referencePerson ?? st.person;
      const different =
        valid &&
        (st.referencePerson ||
          editPerson.thermalSweat !== base.thermalSweat ||
          editPerson.walkGlucose !== base.walkGlucose ||
          Object.keys(D.profile).some((k) => editPerson[k] !== base[k]) ||
          JSON.stringify(editPerson.walkReading) !== JSON.stringify(base.walkReading) ||
          JSON.stringify(editPerson.cycleReading) !== JSON.stringify(base.cycleReading));
      const ab = $('profile-changes');
      ab.hidden = !different;
      ab.textContent = different ? 'A → B · ' + V.profileChanges(st, base, editPerson) : '';
      dialog.querySelector('[data-w="profile-compare"]').disabled = !different;
      if (!on || !valid) return;
      const offset = D.walkingOffset(editPerson);
      $('adjust').textContent =
        t('보행 중 보정량 ', 'Walking adjustment ') + (offset > 0 ? '+' : '') + offset.toFixed(1) + ' bpm';
    }
    function profile(person = st.person) {
      editPerson = { ...person };
      const labels = {
        hr: t('안정 심박수', 'Resting heart rate'),
        sbp: t('앉아서 잰 수축기압', 'Seated systolic BP'),
        flow: t('안정 심박출량', 'Resting cardiac output'),
        glucose: t('공복 혈당', 'Fasting glucose'),
        breaths: t('안정 호흡수', 'Resting breaths'),
        tidal: t('안정 시 1회 호흡량', 'Resting tidal volume'),
      };
      const fields = Object.entries(D.profile)
        .map(([k, spec]) => a.rangeInput(k, labels[k] || name(k), spec, +editPerson[k].toFixed(2)))
        .join('');
      const source = st.defaults.used.map((k) => labels[k] || name(k)).join(', ');
      const note = source
        ? t('초기 데이터에서 가져온 항목은 ', 'Values from the initial state include ') + source + '.'
        : '';
      show(
        'profile',
        t('기준 설정', 'Baseline settings'),
        `<p>${st.referencePerson ? t('설정 B를 수정 중입니다. 비교를 계속하면 설정 A를 유지합니다. 적용을 누르면 B만 사용합니다.', 'Editing B. Keep comparing to retain A, or apply B alone.') : t('적용하면 두 일정에 같은 값을 씁니다. 설정 비교를 누르면 기존 값 A와 수정한 값 B를 같은 일정으로 비교합니다.', 'Apply uses one profile for both schedules. Compare profiles runs the current schedule with the original (A) and edited (B) settings.')} ${note}</p>
      <div class="w-profile">
        <div class="w-fields">${fields}
        <div class="w-coffee-reference">
        <strong id="w-flow-info"></strong>
        <small>${t('운동 중 산소 섭취가 1 L/min 늘 때 심박출량이 얼마나 증가하는지 설정합니다. 3.3–7은 한 자전거 연구의 관찰 범위입니다. 개인별 정상 범위는 알 수 없습니다.', 'Set the increase in cardiac output per extra L/min of oxygen uptake during exercise. The observed slopes of 3.3–7 in one cycling study are population examples, not individual reference limits.')} Bentley et al. (2018) · 10.14814/phy2.13570</small></div>
        <div class="w-coffee-reference">
        <strong id="w-coffee-peak"></strong>
        <div class="w-row">
        ${btn('coffee-normal', t('기본 흡수 2.2/h', 'Default 2.2/h'), '', 'w-chip')}
        ${btn('coffee-quick', t('빠른 흡수 6/h', 'Faster 6/h'), '', 'w-chip')}</div>
        <small>${t('흡수 속도는 혈중 농도가 오르는 속도에, 반감기는 이후 농도 감소에 영향을 줍니다. 빠른 흡수는 한 공복 연구를 토대로 한 가정입니다.', 'Absorption affects the initial rise, and half-life affects the decline. The faster setting is based on a single fasting study.')}</small>
        </div>
        <p id="w-profile-changes" class="w-ab"></p></div>
        <section class="w-survey">
          <div class="w-switch">
            ${btn('survey-korea', t('한국 · 체력', 'Korea · Fitness'), '', '', 'aria-pressed="true"')}
            ${btn('survey-us', t('미국 · 건강', 'US · Health'), '', '', 'aria-pressed="false"')}
          </div>
          <div id="w-korea">
            <h3>${t('최대 산소 섭취량', 'VO₂max')} <small>mL/kg/min</small></h3>
            <p id="w-fitness-band"></p>
            <div id="w-fitness-chart"></div>
            <div id="w-fitness-options"></div>
            <p id="w-fitness-value" role="status"></p>
            <p>${t('건강한 한국 성인의 연령별 평균 ± 표준편차입니다. 러닝머신 검사로 간접 추정했으며 개인의 정상 범위를 뜻하지 않습니다.', 'Mean ± SD in healthy Korean adults, estimated indirectly on a treadmill. These cross-sectional groups do not define individual norms.')}</p>
            <p class="w-study-credit">Jang et al. 2019 · 10.3390/jcm8122191</p>
          </div>
          <div id="w-us" hidden>
          <h3>${t('미국 성인 공개 통계', 'US adult reference')}</h3><p id="w-age-band"></p>
          <div id="w-stats"></div>
          <p>${t('각 선은 25·50·75백분위입니다. 점은 입력값이며, n은 지표별 표본 수입니다. 조사 시점의 맥박은 안정 심박수와 환경이 다를 수 있습니다.', 'Lines show the 25th, 50th and 75th percentiles. The dot is your input. n is sample size. Survey pulse conditions can differ from resting measurements.')}</p>
          <p>${t('미국 조사 가중치 적용 · 한국인 정상 범위나 진단 기준으로 사용할 수 없습니다.', 'US survey weights applied. These distributions are unsuitable as diagnostic thresholds or Korean norms.')}</p>
          </div>
        </section>
      </div>
      <section class="w-offset w-sweat-choice">
        <label><input type="checkbox" id="w-thermal-on" ${person.thermalSweat ? 'checked' : ''}>${t('열수지 발한 · 습도와 풍속 반영', 'Heat-based sweat · include humidity and air speed')}</label>
        <p>${t('기본 계산은 운동 강도와 기온을 사용합니다. 이 옵션은 증발 냉각 필요량과 한도를 이용해 발한율이 약 10분의 시정수로 변하게 합니다. 운동을 멈춘 뒤에도 잠시 발한이 이어집니다.', 'The default uses activity and temperature. This option estimates secretion from cooling demand and capacity. The response has a 10 min time constant and continues into recovery.')}</p>
        <small>${t('실험적 추정입니다. 체온, 탈수나 필요한 음수량을 판단할 수 없습니다.', 'Experimental estimate. Cannot assess body temperature, dehydration or drinking needs.')}</small>
      </section>
      <section class="w-offset">
        <label><input type="checkbox" id="w-walk-glucose" ${person.walkGlucose ? 'checked' : ''}>${t('식후 걷기 · 초반 반응 실험', 'Post-meal walk · early response')}</label>
        <p>${t('식후 걷기 초반에 혈당이 더 빨리 떨어졌다가 회복할 수 있습니다. 모형을 만든 여섯 식사 조건에서 걷기와 휴식의 차이를 더 가깝게 재현했습니다.', 'Allows a steeper fall early in a post-meal walk, followed by recovery. Fitted to walking vs sitting on six breakfasts.')}</p>
        <small>${t('다른 두 연구에서는 결과가 엇갈렸습니다. 공개 데이터 → 식후 혈당 → 식후 걷기에서 오차를 보세요.', 'Results were mixed in two other studies. See Public data → Glucose → After walking.')}</small>
      </section>
      ${referenceFields(person.walkReading)}${cycleFields(person.cycleReading)}`,
        btn('profile-reset', t('초기값', 'Reset'), '', 'w-inline') +
          btn(
            'profile-compare',
            st.referencePerson ? t('비교 유지', 'Keep A/B') : t('설정 비교', 'Compare profiles'),
            '',
            'w-inline',
          ) +
          ok('profile-save', st.referencePerson ? t('B만 적용', 'Apply B') : t('적용', 'Apply')),
        true,
      );
      survey();
      updateAnchor();
    }
    function fitnessIndex() {
      const age = $('val-age').valueAsNumber;
      return S.Studies.fitness.findIndex((g) => g.low <= age && age <= g.high && Number.isInteger(age));
    }
    function fitnessChart(index) {
      const rows = S.Studies.fitness;
      const x = (i) => 31 + 43 * i,
        y = (v) => 94 - (v - 20) * 3.2;
      const grid = [20, 30, 40]
        .map((v) => `<path d="M18 ${y(v)}H263" stroke="#284154"/><text x="0" y="${y(v) + 3}">${v}</text>`)
        .join('');
      const axis = rows
        .map(
          (g, i) =>
            `<text text-anchor="middle" x="${x(i)}" y="112" fill="${i === index ? '#fff' : '#95acbe'}">${g.low}–${g.high}</text>`,
        )
        .join('');
      const series = ['men', 'women']
        .map((k) => {
          const coords = rows.map((g, i) => [x(i), y(g[k].mean)]);
          const points = coords
            .map(
              ([a, b], i) =>
                `<circle cx="${a}" cy="${b}" r="${i === index ? 4 : 2.7}" stroke="${i === index ? 'white' : '#0a1622'}"/>`,
            )
            .join('');
          return `<g class="w-fit-${k}"><polyline points="${coords.join(' ')}" fill="none" stroke="currentColor" stroke-width="2" ${k === 'women' ? 'stroke-dasharray="5 3"' : ''}/>${points}</g>`;
        })
        .join('');
      const shade =
        index < 0 ? '' : `<rect x="${x(index) - 16}" y="5" width="32" height="95" fill="#1c3843" rx="5"/>`;
      return `<svg viewBox="0 0 270 119" aria-hidden="true" width="100%" fill="#95acbe" font-size="10">${shade}${grid}${axis}${series}</svg>`;
    }
    function fitnessReference() {
      const index = fitnessIndex();
      const g = S.Studies.fitness[index],
        area = $('fitness-options');
      if (area.dataset.index !== String(index)) {
        area.dataset.index = index;
        $('fitness-band').textContent =
          'KISS FitS 2014–15 · ' +
          (g ? g.low + '–' + g.high + t('세', ' yr') : t('19–79세 자료만 제공', 'Ages 19–79 only'));
        $('fitness-chart').innerHTML = fitnessChart(index);
        area.innerHTML = ['men', 'women']
          .map((k) => {
            const label = k === 'men' ? t('남성', 'Men') : t('여성', 'Women');
            const row = g?.[k];
            const title = t('시나리오에 평균값 입력', 'Use mean in scenario');
            return `<div class="w-row"><span class="w-fit-${k}">${label} <small>${row ? 'n = ' + row.n : ''}</small></span>
           ${row ? `<b>${row.mean.toFixed(1)} ± ${row.sd.toFixed(1)}</b>${btn('fitness-' + k, label + ' · ' + title + ' ' + row.mean, t('입력', 'Use'), 'w-inline')}` : ''}</div>`;
          })
          .join('');
      }
      const estimate = $('val-fitness');
      $('fitness-value').textContent = estimate.validity.valid
        ? t('입력값 ', 'Scenario ') + estimate.value + ' mL/kg/min'
        : '';
    }
    function survey() {
      fitnessReference();
      const data = S.population(editPerson.age);
      const last = data.age === 18 ? 29 : data.age === 70 ? '' : data.age + 9;
      const age = last ? data.age + '–' + last : data.age + '+';
      $('age-band').textContent = 'NHANES 2021–23 · ' + age + t('세', ' yr');
      $('stats').innerHTML = ['mass', 'hr', 'glucose', 'sbp']
        .map((k) => {
          const u = D.profile[k].unit,
            v = editPerson[k],
            { quartiles: q, n } = data[k];
          const left = Math.min(q[0], v),
            right = Math.max(q[2], v),
            pos = (x) => 6 + (88 * (x - left)) / (right - left);
          return `<div class="w-distribution"><div class="w-row"><strong>${k === 'sbp' ? t('안정 수축기압', 'Seated systolic BP') : name(k)} <small>${u}</small></strong><small>n = ${n.toLocaleString('en')}</small></div>
          <div class="w-percentile"><i style="left:${pos(q[0])}%;width:${pos(q[2]) - pos(q[0])}%"></i><b style="left:${pos(q[1])}%"></b>
          <em style="left:${pos(v)}%" title="${v} ${u}"></em></div>
          <div class="w-row w-qs">${q.map((n, i) => `<span>Q${i + 1} <b>${n}</b></span>`).join('')}</div>
        </div>`;
        })
        .join('');
    }
    function residuals(link = false) {
      const run = st.result.current;
      const rows = observedKeys
        .map((k) => {
          const res = D.evaluate(run, st.points, k);
          if (!res) return '';
          const ref = D.evaluate(st.result.base, st.points, k);
          const heading = link
            ? btn('reading-graph-' + k, name(k), name(k) + icon('right', 13), 'w-text-button')
            : name(k);
          return `<div class="w-row w-residual"><b>${heading}<small>n = ${res.count} · ${t('기준 MAE', 'Ref. MAE')} ${ref.mae.toFixed(1)} ${unit(k)}</small></b><span>MAE ${res.mae.toFixed(1)} ${unit(k)}<small>${t('편향', 'Bias')} ${res.bias.toFixed(1)} ${unit(k)}</small></span></div>`;
        })
        .join('');
      const skipped = st.points.filter((r) => r.minute > run.n).length;
      return (
        rows +
        (skipped
          ? `<p>${skipped} ${t('개 시점은 현재 구간 밖입니다.', 'time points outside this window.')}</p>`
          : '')
      );
    }
    function measure() {
      const example = 'minute,hr,glucose,breaths,oxygen\n0,68,94,14,3.5\n15,70,,15,\n45,97,128,21,12.6';
      show(
        'measure',
        t('측정값 비교', 'Compare readings'),
        `<p>${t('첫 열은 시작 후 경과한 분(minute)입니다. 다음 열은 아래 중 하나 이상을 고릅니다. 빈칸은 건너뜁니다. 식별 정보는 제외하세요.', 'Start with elapsed minutes (minute), then any of the columns below. Leave unmeasured cells blank. Omit identifiers.')}</p>
        <div class="w-reading-fields">${observedKeys.map((k) => `<span><b>${k}</b> ${name(k)} · ${unit(k)}</span>`).join('')}</div>
        <p>${t('oxygen은 체중당 산소 섭취량입니다. 산소포화도(SpO₂) 값은 사용할 수 없습니다. caffeine은 혈장 농도(mg/L)입니다.', 'oxygen is oxygen uptake per kg. Do not enter oxygen saturation (SpO₂). Use plasma levels in mg/L for caffeine.')}</p>
        <p>${t('분 단위로 같은 시점만 비교합니다. 측정값은 이 탭의 메모리에서만 쓰며 모형 추정이나 내보내기에 포함되지 않습니다.', 'Only exact minutes are compared. Readings stay in this tab and are excluded from simulation and exports.')}</p>
        <p>${clock(st.start)} · 0 – ${st.result.current.n} min</p>
        <textarea id="w-observed" rows="6" wrap="off" maxlength="100000" spellcheck="false" autocomplete="off" placeholder="${example}" aria-label="CSV"></textarea>
        <div class="w-row">${btn('csv-open', t('CSV 열기', 'Open CSV'), icon('import', 16) + t('CSV 열기', 'Open CSV'), 'w-inline')}
        <input id="w-readings-file" type="file" accept=".csv,.tsv,.txt,text/csv" hidden>
        ${btn('csv-example', t('가상 예시 넣기', 'Insert synthetic example'), '', 'w-text-button')}</div>
        <div class="w-residuals">${residuals()}</div>
        <p>${t('MAE는 평균 절대오차입니다. 편향은 모의값에서 측정값을 뺀 평균입니다. 소수의 측정만으로 실제 예측력을 검증할 수 없습니다.', 'MAE is mean absolute error. Bias is the mean of model minus reading. A few samples cannot validate a forecast.')}</p>`,
        btn('csv-clear', t('측정값 삭제', 'Clear readings'), '', 'w-inline') +
          ok('csv-save', t('차트에 표시', 'Plot readings')),
      );
      if (st.points.length) {
        const headers = ['minute', ...presentKeys(st.points)];
        $('observed').value = [
          headers.join(','),
          ...st.points.map((p) => headers.map((k) => p[k] ?? '').join(',')),
        ].join('\n');
      }
    }

    function model() {
      show(
        'model',
        t('기기 내 언어 모델', 'On-device language model'),
        `<div class="w-model-info">${icon('ai', 26)}<div><b>multilingual-e5-small</b>
        <small>intfloat · ONNX INT8 · MIT · ${(S.LanguagePack.size / 1000000).toFixed(1)} MB</small></div></div>
        <p>${t('기본 입력은 설치 없이 한국어와 영어를 해석합니다. 선택 모델은 애매한 표현에 가까운 활동을 찾는 다국어 문장 임베딩 모델입니다. 제안을 확인한 후에만 반영합니다.', 'Built-in Korean and English rules work without a download. This optional multilingual embedding encoder matches unfamiliar expressions to supported events. Review suggestions before applying.')}</p>
        <p>${t('언어 모델은 수치나 진단을 생성하지 않습니다. 생리 계산식은 동일합니다. 입력 문장은 서버로 보내지 않습니다.', 'The model generates neither medical values nor diagnoses. The physiology solver stays the same. Prompts stay on the device.')}</p>
        <div id="w-pack"></div>
        <input type="file" id="w-model-file" accept=".hwml" hidden>
        <details><summary>${t('저장 위치 및 라이선스', 'Storage and licenses')}</summary>
        <p>${t('받기를 누르면 이 사이트에서 모델·런타임을 내려받고 무결성을 검사합니다. 브라우저의 IndexedDB에 저장되며 이곳에서 삭제할 수 있습니다. 다른 기기에서는 저장한 .hwml 파일을 열 수 있습니다.', 'Download retrieves the model and runtime from this site, verifies the package and caches it in IndexedDB when available. Remove the saved copy here. Use the .hwml file to load the same package on another device.')}</p>
        <p>intfloat/multilingual-e5-small · MIT<br>ONNX Runtime Web 1.23.2 · MIT<br>Hugging Face Tokenizers 0.2.0 · Apache 2.0</p>
        <code>SHA-256 · ${S.LanguagePack.digest}</code></details>`,
      );
      packChange(pack.info());
      pack.inspect();
    }
    function packChange(item) {
      const { state, enabled, saved, hosted, progress } = item;
      const ready = state === 'ready',
        idle = ['idle', 'stored'].includes(state);
      if ($('model-chip')) $('model-chip').textContent = enabled ? 'E5 · ON' : t('언어 모델', 'Language model');
      if (active !== 'model' || !$('pack')) return;
      const text = {
        idle: t('기본 해석 사용 중', 'Built-in rules active'),
        stored: t('저장됨 · 메모리에서 해제됨', 'Cached · unloaded'),
        download: t('받는 중', 'Downloading') + ' ' + Math.floor(progress * 100) + '%',
        read: t('저장된 모델 읽는 중', 'Reading cached package'),
        verify: t('무결성 확인 중', 'Verifying package'),
        load: t('CPU에서 불러오는 중', 'Loading on CPU'),
        save: t('기기에 저장 중', 'Caching locally'),
        ready: enabled
          ? t('기기에서 실행 중', 'Running on device')
          : t('기본 해석 사용 중', 'Built-in rules active'),
      };
      const download = hosted ? ok('model-download', t('모델 받기 · 147.8 MB', 'Download · 147.8 MB')) : '';
      const cached = saved ? ok('model-cached', t('저장된 모델 켜기', 'Load saved model')) : '';
      const choose = btn(
        'model-open',
        t('파일 열기', 'Open .hwml'),
        icon('import', 16) + t('파일 열기', 'Open .hwml'),
        'w-inline',
      );
      const readyControls =
        ok('model-toggle', enabled ? t('해석 끄기', 'Disable matching') : t('해석 켜기', 'Enable matching')) +
        btn('model-unload', t('메모리 해제', 'Unload'), '', 'w-inline') +
        btn(
          'model-save',
          t('파일 저장', 'Save file'),
          icon('cloud', 16) + t('파일 저장', 'Save file'),
          'w-inline',
        ) +
        btn('model-notices', t('라이선스 전문', 'License texts'), '', 'w-text-button');
      $('pack').innerHTML = `<div class="w-model-state"><b>${text[state]}</b>
        ${ready ? `<p>${saved ? t('기기에 저장됨', 'Cached locally') : t('저장 공간에 쓸 수 없어 이 탭에서만 실행합니다.', 'Storage unavailable. Active only in this tab.')}</p>` : ''}
        ${!hosted && idle ? `<p>${t('오프라인 파일에서는 데모에서 저장한 e5.hwml을 열 수 있습니다.', 'Open the e5.hwml file saved from the public demo.')}</p>` : ''}
        ${state === 'download' ? `<progress value="${progress}" max="1"></progress>` : ''}
        <div class="w-pack-actions">${idle ? (cached || download) + choose : ready ? readyControls : btn('model-cancel', t('취소', 'Cancel'), '', 'w-inline')}
        ${saved && (idle || ready) ? btn('model-delete', t('저장본 삭제', 'Delete saved copy'), '', 'w-text-button') : ''}</div></div>`;
    }
    async function modelAction(k, file) {
      error('');
      try {
        if (k === 'open') $('model-file').click();
        else if (k === 'toggle') pack.enable(!pack.info().enabled);
        else if (k === 'unload' || k === 'cancel') pack.release();
        else if (k === 'delete') await pack.remove();
        else if (k === 'save' && pack.file()) save(pack.file(), 'e5.hwml');
        else if (k === 'notices') {
          const text = await pack.licenses();
          if (active !== 'model') return;
          show(
            'licenses',
            t('포함된 라이선스', 'Bundled licenses'),
            '<pre id="w-notices"></pre>',
            ok('model', t('돌아가기', 'Back')),
          );
          $('notices').textContent = text;
        } else await pack.install(file || k);
      } catch (e) {
        const issues = {
          integrity: t(
            '등록된 모델 파일과 일치하지 않습니다.',
            'The file differs from the verified model package.',
          ),
          network: t('다운로드에 실패했습니다. 연결을 확인하세요.', 'Download failed. Check your connection.'),
          storage: t('브라우저 저장 공간을 사용할 수 없습니다.', 'Browser storage is unavailable.'),
          unavailable: t(
            '이 브라우저에서는 모델을 실행할 수 없습니다.',
            'This browser cannot run the optional model.',
          ),
        };
        if (e.message === 'abort') return;
        const text =
          issues[e.message] ||
          t(
            '모델을 열 수 없습니다. 기본 해석은 계속 사용할 수 있습니다.',
            'Could not load the model. Built-in rules remain available.',
          );
        packChange(pack.info());
        if (active === 'model') error(text);
        else a.toast(text);
      }
    }
    function importReview(plan) {
      const { events, reference, person, referencePerson, metric, start, minute } = plan;
      const list = (items) =>
        items
          .map(
            (e, i) =>
              `<div class="w-review-row">${icon(e.kind)}<b>${l.eventName(e.kind)}</b>
         <span>${e.kind === 'sleep' ? t('전날', 'Prior') : at(start, e.at)} · ${l.eventLine(e)}${items === events && plan.assumptions[i].length ? ' *' : ''}</span></div>`,
          )
          .join('') || `<p>${t('조건 없음 · 휴식', 'No events · rest')}</p>`;
      return `<div class="w-file-head"><b>${clock(start)} → ${at(start, minute)}</b><span>${name(metric)}</span></div>
      <div><h3>${t('현재 조건', 'Scenario')} · ${events.length}</h3>${list(events)}
      ${plan.assumptions.some((g) => g.length) ? `<p>${t('* 입력에서 추정한 값 포함', '* Includes inferred defaults')}</p>` : ''}</div>
      ${reference ? `<details><summary>${t('고정할 비교 조건', 'Pinned reference')} · ${reference.length}</summary>${list(reference)}</details>` : ''}
      ${
        person
          ? `<div class="w-file-settings">
        <label><input type="checkbox" id="w-load-profile" checked> ${referencePerson ? t('파일의 두 기준 설정을 함께 적용', 'Apply both profiles from the file') : t('파일에 든 기준 설정 적용', 'Apply the saved profile')}</label>
        <p>${t('현재 설정 → 파일', 'Current → file')}${referencePerson ? ' B' : ''}<br>${V.profileChanges(st, st.person, person)}</p>
        ${referencePerson ? `<p>A → B<br>${V.profileChanges(st, referencePerson, person)}</p>` : ''}
        <small>${t('체크를 풀면 지금 몸에 일정만 적용합니다.', 'Uncheck to keep your current profile and use just the schedule.')}</small>
      </div>`
          : `<p>${t('파일에 개인 설정이 없어 이 화면의 기준 설정으로 계산합니다.', 'No profile in the file. The simulator will use your current profile.')}</p>`
      }
      <p class="w-notice">${t('지금 일정과 비교 조건을 바꾸고 이 버전의 모형으로 다시 계산합니다. 실행 취소로 복원할 수 있습니다.', 'Replaces the schedule and comparison and reruns this version of the model. You can undo this change.')}
      ${st.points.length ? t('현재 탭의 측정값은 같은 경과 시간에 남습니다.', 'Readings in this tab stay at their elapsed minutes.') : ''}</p>`;
    }
    function open(k, data) {
      arg = data;
      if (k === 'labs' || k === 'lab-list') {
        const from = active;
        show('labs', t('3D 실험실', '3D labs'), S.WorldLabs.hub(st), '', true);
        dialog.classList.add('wl-dialog');
        refresh();
        if (S.WorldLabs.lab(from)) dialog.querySelector('[data-w="' + from + '"]')?.focus();
      } else if (k === 'graph' || k === 'effects') graph(k);
      else if (k === 'regions') {
        show(k, t('피부 지도 · 공개 측정', 'Skin map · Public study'), S.SurfaceMap.markup(l), '', true);
        dialog.classList.add('w-region-dialog');
        studyViewer = S.SurfaceMap.create(dialog, l);
      } else if (k === 'apartment') {
        arg = null;
        if (data?.park && active === k && studyViewer?.openParkLink?.(data)) return;
        show(k, t('집에서 생활하기', 'Life at home'), S.HomeView.markup(l), '', true);
        dialog.classList.add('hm-dialog');
        studyViewer = S.HomeLab.create(dialog, st, data || {}, {
          save,
          close,
          errorText: a.errorText,
          blood: (study) => open('challenge-lab', { ...study, fromHome: true }),
          saved: [home?.from, JSON.stringify(home?.day.person)].includes(JSON.stringify(D.personOf(st.person)))
            ? home
            : null,
          remember: (next) => {
            home = next;
          },
          analyze: (text, opts) => pack.analyze(text, opts),
          apply(day, key) {
            close();
            a.applyHome(day, key);
          },
        });
      } else if (k === 'rhythm-lab') {
        arg = null;
        show(k, S.RhythmView.title(t), S.RhythmView.markup(l), '', true);
        dialog.classList.add('rh-dialog');
        studyViewer = S.RhythmLab.create(dialog, st, data || {}, save);
      } else if (k === 'intake-lab' || k === 'timeline-lab') {
        arg = null;
        const timeline = k === 'timeline-lab';
        const view = timeline ? S.TimelineView : S.IntakeView;
        const lab = timeline ? S.TimelineLab : S.IntakeLab;
        show(k, view.title(t), view.markup(l), '', true);
        dialog.classList.add('ic-dialog');
        studyViewer = lab.create(dialog, st, data || {}, {
          save,
          assumption: a.assumption,
          errorText: a.errorText,
          analyze: (text, opts) => pack.analyze(text, opts),
          apply(plan) {
            close();
            a.applyIntake(plan);
          },
        });
      } else if (k === 'wrist-forecast') {
        arg = null;
        show(k, S.WristView.title(t), S.WristView.markup(l), '', true);
        dialog.classList.add('wfc-dialog');
        studyViewer = S.WristForecast.create(dialog, st, data || {}, {
          save,
          analyze: (text, opts) => pack.analyze(text, opts),
        });
      } else if (k === 'wrist-lab') {
        arg = null;
        show(k, S.WristExplorer.title(t), S.WristExplorer.markup(l), '', true);
        dialog.classList.add('wx-dialog');
        studyViewer = S.WristExplorer.create(dialog, st, data || {});
      } else if (k === 'prior-lab') {
        arg = null;
        show(k, S.PriorView.title(t), S.PriorView.markup(l), '', true);
        dialog.classList.add('vm-dialog');
        studyViewer = S.PriorLab.create(dialog, l, data || {}, save);
      } else if (k === 'challenge-lab') {
        arg = null;
        show(k, S.ChallengeView.title(t), S.ChallengeView.markup(l), '', true);
        dialog.classList.add('ht-dialog', 'ch-dialog');
        if (data?.fromHome) {
          dialog.classList.add('ch-from-home');
          const label = t('집으로', 'Home');
          const link = btn('home-return', label, icon('left', 15) + label, 'br-home');
          const header = dialog.querySelector('.w-dialog-head');
          header.querySelector('[data-w="lab-list"]')?.remove();
          header.insertAdjacentHTML('afterbegin', link);
          header.querySelector('[data-w="home-return"]').focus({ preventScroll: true });
        }
        studyViewer = S.ChallengeLab.create(dialog, st, data || {}, save);
      } else if (k === 'observer-lab') {
        arg = null;
        show(k, S.ObserverView.title(t), S.ObserverView.markup(l), '', true);
        dialog.classList.add('ht-dialog', 'ob-dialog');
        studyViewer = S.ObserverLab.create(dialog, st, data || {});
      } else if (k === 'humet-lab') {
        arg = null;
        show(k, t('대사 학습 · HuMet', 'Metabolic lab · HuMet'), S.HumetLab.markup(l), '', true);
        dialog.classList.add('ht-dialog');
        studyViewer = S.HumetLab.create(dialog, st, data || {});
      } else if (k === 'breaks-lab') {
        arg = null;
        show(k, t('보행 비교 · 피부와 심박', 'Walking · Skin and pulse'), S.BreaksLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'bk-dialog');
        studyViewer = S.BreaksLab.create(dialog, st, data || {});
      } else if (k === 'fork') {
        const apply = t('두 몸으로 비교', 'Compare bodies');
        show(
          k,
          t('여기서 비교', 'Branch here'),
          S.Future.markup(l),
          `<div id="wf-status" role="status"></div>${btn('future-apply', apply, icon('fork', 17) + apply, 'w-primary', 'disabled')}`,
          true,
        );
        dialog.classList.add('wf-dialog');
        studyViewer = S.Future.create(dialog, st, a, data);
      } else if (k === 'calibration-lab') {
        arg = null;
        show(k, t('AI 센서 보정', 'AI sensor calibration'), S.CalibrationView.markup(l), '', true);
        dialog.classList.add('ca-dialog');
        studyViewer = S.CalibrationLab.create(dialog, st, data || {}, save, a.stageInfo()?.backend === 'Canvas 2D');
      } else if (k === 'rollout-lab') {
        arg = null;
        show(
          k,
          t('2시간 예측 · 혈당과 심박', 'Two-hour forecast · Glucose and pulse'),
          S.RolloutLab.markup(l),
          '',
          true,
        );
        dialog.classList.add('w-region-dialog', 'w-roll-dialog');
        studyViewer = S.RolloutLab.create(dialog, st, a, data || {});
      } else if (k === 'meal-lab' || k === 'meal-learn') {
        arg = null;
        show('meal-lab', t('식사 비교와 학습', 'Meal comparison and learning'), S.MealLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'mw-dialog');
        studyViewer = S.MealLab.create(dialog, st, k === 'meal-learn' ? { learn: true } : data || {});
      } else if (k === 'sensor-lab') {
        const meal = active === 'pathway-lab' ? dialog.querySelector('#pf-meal')?.value : null;
        arg = null;
        show(k, t('식후 센서 예측', 'Post-meal sensor forecast'), S.SensorLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'w-sensor-dialog');
        studyViewer = S.SensorLab.create(dialog, st, meal != null ? { event: Number(meal) } : data || {});
      } else if (k === 'liquid-lab') {
        show(k, t('위와 소장 · 속도 학습', 'Stomach and intestine · Fit rates'), S.LiquidLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'w-liquid-dialog');
        studyViewer = S.LiquidLab.create(dialog, l, data || {});
      } else if (k === 'absorption-lab') {
        const opts =
          active === 'pathway-lab'
            ? { minute: studyViewer.result().minute }
            : active === 'gastric-lab'
              ? { minute: studyViewer.minute(), meal: studyViewer.meal() }
              : data || {};
        show(k, t('소장 융모와 흡수', 'Intestinal villi and uptake'), S.AbsorptionLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'w-absorption-dialog');
        studyViewer = S.AbsorptionLab.create(dialog, l, st, opts);
      } else if (/^jets(?:-tube|-grid|-study|-meal|-map|-journey|-dwell|-body|-tour|-compare)?-lab$/.test(k)) {
        show(k, t('두 콩팥에서 방광까지', 'From kidneys to bladder'), S.JetLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'jt-dialog');
        studyViewer = S.JetLab.create(dialog.querySelector('#w-jets'), l, {
          save, minute: data?.specimen ?? st.minute, run: st.result.current, changes: data?.changes,
          variant: data?.variant,
          draft: !$('prompt').value.trim(),
          compose(text) {
            close();
            a.mealPrompt(text, k);
          },
          tab: k === 'jets-lab' ? 'watch' : k.split('-')[1],
          clock: m => clock(st.start + m),
          apply(at) {
            close();
            a.setTime(at);
            $('surface').focus({ preventScroll: true });
          },
        });
      } else if (/^beats(?:-study|-train)?-lab$/.test(k)) {
        show(k, t('호흡과 박동', 'Breath and beat'), S.BeatLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'btl-dialog');
        studyViewer = S.BeatLab.create(dialog.querySelector('#w-beats'), l, {
          save, minute: st.minute, run: st.result.current, breath: st.breath, beat: st.beat,
          tab: k === 'beats-lab' ? 'compare' : k.split('-')[1], gain: data?.gain,
          software: a.stageInfo().backend === 'Canvas 2D',
          clock: m => clock(st.start + m),
          apply(at, phase, beat) {
            close();
            st.breath = phase;
            st.beat = beat;
            a.setTime(at);
            $('surface').focus({ preventScroll: true });
          },
        });
      } else if (/^tidal(?:-inside|-tag)?-lab$/.test(k)) {
        const minute = active === 'lung-lab' ? studyViewer.minute() : st.minute;
        show(k, t('일상 호흡과 공기 추적', 'Air movement in one breath'), S.ExpirationLab.markup(l, true), '', true);
        dialog.classList.add('w-region-dialog', 'xp-dialog');
        studyViewer = S.ExpirationLab.create(dialog.querySelector('#w-expiration'), l, {
          save,
          start: { inside: k === 'tidal-inside-lab', tab: k === 'tidal-tag-lab' || data?.tag ? 'tag' : 'day' },
          daily: {
            minute, run: st.result.current, phase: data?.tag ? S.Gas.frame(st.result.current, minute).breath.inspiratory : st.breath,
            tag: data?.tag,
            route: data?.route,
            time: (m) => clock(st.start + m),
            apply(at, phase) {
              close();
              st.breath = phase;
              a.setTime(at);
              $('surface').focus({ preventScroll: true });
            },
          },
        });
      } else if (/^expiration(?:-edit|-train|-study|-inside)?-lab$/.test(k)) {
        show(k, t('날숨과 기관지', 'Expiration and airways'), S.ExpirationLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'xp-dialog');
        studyViewer = S.ExpirationLab.create(dialog.querySelector('#w-expiration'), l, {
          save, start: {
            tab: k === 'expiration-lab' ? 'edit' : k === 'expiration-inside-lab' ? 'route' : k.split('-')[1],
            inside: k === 'expiration-inside-lab',
            text: data?.text,
          },
        });
      } else if (/^projection(?:-\w+)?-lab$/.test(k)) {
        show(k, t('전신 투과', 'Body projection'), S.ProjectionLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'pj-dialog');
        studyViewer = S.ProjectionLab.create(dialog.querySelector('#w-projection'), l, st, {
          save, start: k === 'projection-lab' ? 'whole' : k.split('-')[1],
          onApply(minute) {
            close();
            a.setTime(minute);
            $('surface').focus({ preventScroll: true });
          },
        });
      } else if (/^brain-sequence(?:-edit|-study)?-lab$/.test(k)) {
        show(k, t('좌우 운동과 뇌 신호', 'Movement and brain signals'), S.MotorSequenceLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'mx-dialog', 'msq-dialog');
        studyViewer = S.MotorSequenceLab.create(dialog.querySelector('#w-motor-sequence'), l, {
          save, start: { study: k === 'brain-sequence-study-lab', edit: k === 'brain-sequence-edit-lab', text: data?.text },
          onFrame: () => ++brainFrames,
          onTime: () => open('brain-time-lab', { brain: data?.brain }),
          onAtlas: (task) => open('brain-motor-lab', { brain: data?.brain, task }),
        });
      } else if (/^brain-time(?:-edit|-study)?-lab$/.test(k)) {
        show(k, t('동작과 뇌 신호', 'Motor cues and BOLD'), S.MotorTimeLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'mx-dialog', 'mtx-dialog');
        studyViewer = S.MotorTimeLab.create(dialog.querySelector('#w-motor-time'), l, {
          save, start: { study: k === 'brain-time-study-lab', edit: k === 'brain-time-edit-lab', text: data?.text },
          onFrame: () => ++brainFrames,
          onSequence: () => open('brain-sequence-lab', { brain: data?.brain }),
          onAtlas: () => open('brain-motor-lab', { brain: data?.brain, task: data?.task }),
        });
      } else if (/^brain-motor(?:-[0-4]|-study)?-lab$/.test(k)) {
        show(k, t('뇌 · 움직임과 fMRI', 'Brain · Movement and fMRI'), S.MotorLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'mx-dialog');
        studyViewer = S.MotorLab.create(dialog.querySelector('#w-motor'), l, {
          save, start: { task: data?.task ?? Number(k.split('-')[2]), study: k === 'brain-motor-study-lab' },
          onTime: (task) => open('brain-time-lab', { brain: data?.brain, task }),
          onFrame: () => ++brainFrames, onMRI: () => open('brain-lab', data?.brain),
        });
      } else if (['brain-lab', 'brain-slice-lab', 'brain-study-lab'].includes(k)) {
        show(k, t('뇌 · MRI와 포도당 반응', 'Brain · MRI and glucose response'), S.NeuroLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'nr-dialog');
        studyViewer = S.NeuroLab.create(dialog.querySelector('#w-brain'), l, st, {
          start: { review: k === 'brain-study-lab', slices: k === 'brain-slice-lab', ...data },
          save, onFrame: () => ++brainFrames, onApply: applyGlucoseTime,
          onMotor: (brain) => open('brain-motor-lab', { brain }),
          onPlasma: (brain, transporter) => open('plasma-lab', { brain, transporter }),
        });
      } else if (['glut3-lab', 'glut3-site-lab', 'glut3-density-lab', 'glut3-pair-lab'].includes(k)) {
        show(k, t('GLUT3 · 포도당 수송체', 'GLUT3 · Glucose transporter'), S.Glut3Lab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'g3-dialog');
        const mode = k === 'glut3-lab' ? 'whole' : k === 'glut3-pair-lab' ? 'pair' : 'pocket';
        studyViewer = S.Glut3Lab.create(dialog.querySelector('#w-glut3'), l, save, () => open('plasma-lab'), {
          mode,
          map: k === 'glut3-density-lab',
          onFrame: onMoleculeFrame,
        });
      } else if (k === 'plasma-lab' || k === 'appearance-lab') {
        show(k, t('혈장 속 포도당', 'Glucose in plasma'), S.PlasmaLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'pm-dialog');
        studyViewer = S.PlasmaLab.create(dialog, l, st, k === 'appearance-lab', save, onMoleculeFrame, {
          ...data, onBrain: (minute) => open('brain-lab', { ...data?.brain, minute }),
        });
      } else if (k === 'pathway-lab') {
        show(k, t('포도당의 이동', 'Glucose pathways'), S.PathwayLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'w-pathway-dialog');
        studyViewer = S.PathwayLab.create(dialog, l, st, data);
      } else if (k === 'water-lab' || k === 'water-studies') {
        const study = k === 'water-studies' || active === 'evidence';
        show('water-lab', t('신장과 방광', 'Kidneys and bladder'), S.WaterLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'w-water-dialog');
        studyViewer = S.WaterLab.create(dialog, l, st, study ? { tab: 2 } : data);
      } else if (k === 'reach-lab' || k === 'reach-study') {
        show('reach-lab', t('손목 경로 예측', 'Wrist forecast'), S.ReachLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'w-reach-dialog');
        studyViewer = S.ReachLab.create(dialog, l, a.stageInfo().reach);
      } else if (k === 'urine-signal') {
        show(k, t('소변 포도당 비교', 'Urine glucose comparison'), S.UrineSignalLab.markup(l), '', true);
        dialog.classList.add('ys-dialog','u4h-dialog');
        studyViewer = S.UrineSignalLab.create(dialog,l,st,data || {},save);
      } else if (k === 'exposure') {
        show(k, t('약물의 이동과 반응', 'Drug distribution and response'), S.ExposureLab.markup(l), '', true);
        dialog.classList.add('ys-dialog','xp-dialog');
        studyViewer = S.ExposureLab.create(dialog,l,st,data || {},save,a.stageInfo()?.backend !== 'WebGL 2');
      } else if (k === 'renal-mri') {
        show(k, t('신동맥 유속', 'Renal artery velocity'), S.RenalMRILab.markup(l), '', true);
        dialog.classList.add('ys-dialog','rm-dialog');
        studyViewer = S.RenalMRILab.create(dialog,l,st,data || {},save,a.stageInfo()?.backend !== 'WebGL 2');
      } else if (k === 'tilt') {
        show(k, t('자세와 심장', 'Posture and heart'), S.TiltLab.markup(l), '', true);
        dialog.classList.add('ys-dialog','tt-dialog');
        studyViewer = S.TiltLab.create(dialog,l,st,data || {},save,a.stageInfo()?.backend !== 'WebGL 2');
      } else if (k === 'meal-heart') {
        show(k, t('식후 맥박 예측', 'Breakfast pulse forecast'), S.MealHeartLab.markup(l), '', true);
        dialog.classList.add('ys-dialog','hbp-dialog');
        studyViewer = S.MealHeartLab.create(dialog,l,data || {},save,a.stageInfo()?.backend !== 'WebGL 2');
      } else if (k === 'meal-flow-study') {
        show(k, t('식사와 혈액 순환', 'Meals and circulation'), S.MealFlowLab.markup(l), '', true);
        dialog.classList.add('ys-dialog','mf-dialog');
        studyViewer = S.MealFlowLab.create(dialog,l,st,a.stageInfo()?.mealFlow,save);
      } else if (k === 'kidney') {
        show(k, t('신장 동맥과 혈류', 'Renal arteries and flow'), S.KidneyLab.markup(l), '', true);
        dialog.classList.add('ys-dialog', 'kb-dialog');
        studyViewer = S.KidneyLab.create(dialog, l, st, data || {}, save, a.stageInfo()?.backend === 'Canvas 2D');
      } else if (k === 'joint-power') {
        show(k, t('경사 보행과 관절 파워', 'Walking and joint power'), S.JointPowerLab.markup(l), '', true);
        dialog.classList.add('ys-dialog', 'jp-dialog');
        studyViewer = S.JointPowerLab.create(dialog, l, st, data || {}, save, a.stageInfo()?.backend === 'Canvas 2D');
      } else if (k === 'daily') {
        show(k, t('일상 동작과 예측', 'Daily activity'), S.DailyLab.markup(l), '', true);
        dialog.classList.add('ys-dialog', 'dy-dialog');
        studyViewer = S.DailyLab.create(dialog, l, st, data || {}, save, a.stageInfo()?.backend === 'Canvas 2D');
      } else if (k === 'effort') {
        show(k, t('운동 전환과 근전도', 'Activity switch and EMG'), S.EffortLab.markup(l), '', true);
        dialog.classList.add('ys-dialog', 'ef-dialog');
        studyViewer = S.EffortLab.create(dialog, l, st, data || {}, save, a.stageInfo()?.backend === 'Canvas 2D');
      } else if (k === 'stairs') {
        show(k, t('계단과 무릎', 'Stair lab'), S.StairsLab.markup(l), '', true);
        dialog.classList.add('ys-dialog', 'stair-dialog');
        studyViewer = S.StairsLab.create(dialog, l, st, data || {}, save, a.stageInfo()?.backend === 'Canvas 2D');
      } else if (k === 'cooldown') {
        show(k, t('회복 보행', 'Active recovery'), S.CooldownLab.markup(l), '', true);
        dialog.classList.add('ys-dialog', 'cd-dialog');
        studyViewer = S.CooldownLab.create(dialog, l, st, data || {}, save, a.stageInfo()?.backend === 'Canvas 2D');
      } else if (k === 'exercise-step') {
        const options = data || (active === 'meal-ride' ? studyViewer.trend() : null) || {};
        show(k, t('운동 반응', 'Exercise response'), S.ExerciseStepLab.markup(l), '', true);
        dialog.classList.add('ys-dialog');
        studyViewer = S.ExerciseStepLab.create(dialog, l, st, options, save, a.stageInfo()?.backend === 'Canvas 2D');
      } else if (k === 'sensor-trend') {
        const options = data || (active === 'meal-ride' ? studyViewer.trend() : null) || {};
        show(k, t('다음 센서값', 'Next sensor reading'), S.SensorTrendLab.markup(l), '', true);
        dialog.classList.add('tg-dialog', 'qt-dialog');
        studyViewer = S.SensorTrendLab.create(dialog, l, st, options, save, a.stageInfo()?.backend === 'Canvas 2D');
      } else if (k === 'meal-ride') {
        show(k, t('식후 운동 비교', 'Exercise after a meal'), S.MealRideLab.markup(l), '', true);
        dialog.classList.add('mr-dialog');
        studyViewer = S.MealRideLab.create(dialog, l, st, data || {}, save, a.stageInfo()?.backend === 'Canvas 2D');
      } else if (k === 'cycle-breath') {
        show(k, t('운동 호흡 보정', 'Cycling and breath calibration'), S.CycleBreathLab.markup(l), '', true);
        dialog.classList.add('cb-dialog');
        studyViewer = S.CycleBreathLab.create(dialog, l, st, data || {}, save, a.stageInfo()?.backend === 'Canvas 2D');
      } else if (k === 'pedal-lab') {
        show(k, t('페달과 무릎', 'Pedaling and knee moment'), S.PedalLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'w-pedal-dialog');
        const pair = a.stageInfo().stride;
        const sample = pair?.current?.riding ? pair.current : pair?.reference?.riding ? pair.reference : null;
        studyViewer = S.PedalLab.create(dialog, l, st, data || sample || {});
      } else if (k === 'run-lab') {
        show(k, t('달리기 · 관절과 힘', 'Running · Angles and forces'), S.RunLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'w-run-dialog');
        const pair = a.stageInfo().stride;
        const sample = pair?.current?.running ? pair.current : pair?.reference?.running ? pair.reference : null;
        studyViewer = S.RunLab.create(dialog, l, st, data || sample || {});
      } else if (k === 'gait-lab') {
        show(k, t('보행 · 한 주기', 'Gait · One stride'), S.GaitLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'w-gait-dialog');
        studyViewer = S.GaitLab.create(dialog, l, st, data);
      } else if (k === 'sleep-lab') {
        show(k, t('수면과 뇌파', 'Sleep and EEG'), S.SleepLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'w-sleep-dialog');
        studyViewer = S.SleepLab.create(dialog, l, st, data);
      } else if (k === 'gastric-lab') {
        show(k, t('위와 소화', 'Stomach and digestion'), S.GastricLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'w-gastric-dialog');
        studyViewer = S.GastricLab.create(dialog, l, st, data || {});
      } else if (k === 'lung-lab') {
        show(k, t('폐 · 한 번의 호흡', 'Lungs · One breath'), S.LungLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'w-lung-dialog');
        studyViewer = S.LungLab.create(dialog, l, st);
      } else if (k === 'lv-lab') {
        show(k, t('좌심실 · 한 번의 박동', 'Left ventricle · One beat'), S.LVLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'w-lv-dialog');
        studyViewer = S.LVLab.create(dialog, l, st);
      } else if (k === 'arch-lab') {
        show(k, t('대동맥궁 · 맥파와 유량', 'Aortic arch · Pulse and flow'), S.ArchLab.markup(l), '', true);
        dialog.classList.add('w-region-dialog', 'w-arch-dialog');
        studyViewer = S.ArchLab.create(dialog, l);
      } else if (k === 'trial-lab') {
        show(
          k,
          t('운동 실험 · 심폐와 근육', 'Exercise lab · Heart, lungs & muscle'),
          S.TrialMap.markup(l),
          '',
          true,
        );
        dialog.classList.add('w-region-dialog', 'w-lab-dialog');
        studyViewer = S.TrialMap.create(dialog, l, st.metric);
      } else if (k === 'report')
        show(
          k,
          t('변화 요약', 'Change summary'),
          V.report(st),
          btn('effects', t('조건별 영향 분석', 'Event contributions'), '', 'w-inline') +
            ok('dismiss', t('완료', 'Done')),
          true,
        );
      else if (k === 'add') {
        const items = Object.keys(D.events)
          .map((type) => btn('add-' + type, l.eventName(type), icon(type) + l.eventName(type), 'w-kind'))
          .join('');
        show(
          k,
          t('조건 추가', 'Add an event'),
          `<p>${t('기본값으로 추가한 뒤 시간과 수치를 조절할 수 있습니다.', 'Add an event with defaults, then change its timing and values.')}</p><div class="w-kind-grid">${items}</div>`,
        );
      } else if (k === 'review') {
        const rows = data.events
          .map(
            (e, i) =>
              `<div class="w-review-row">${icon(e.kind)}<b>${l.eventName(e.kind)}</b> <span>${at(data.start, e.at)} · ${l.eventLine(e)}${data.assumptions[i]?.length ? ' *' : ''}</span></div>`,
          )
          .join('');
        show(
          k,
          t('언어 모델 제안 확인', 'Check model suggestions'),
          `<p class="w-notice">${t('입력에서 확실하지 않은 표현을 모델이 추정했습니다. 조건과 수치가 맞는지 확인하세요.', 'The model inferred an uncertain phrase. Review all events and amounts.')}</p>${rows}
          <p>${t('* 표시에는 입력하지 않은 기본값이 포함됩니다. 모든 조건은 적용 후 수정할 수 있습니다.', '* Includes assumed defaults. All events remain editable after applying.')}</p>`,
          btn('dismiss', t('입력 수정', 'Edit input'), '', 'w-inline') +
            ok(
              'review-save',
              data.view === 'sequence'
                ? t('이 조건으로 동작 재생', 'Animate these events')
                : t('이 조건으로 실행', 'Run these events'),
            ),
        );
      } else if (k === 'metric-menu')
        show(k, t('지표 선택', 'Choose a metric'), '<div class="w-metric-picker">' + chooser() + '</div>');
      else if (k === 'profile') profile();
      else if (k === 'measure') measure();
      else if (k === 'model') model();
      else if (k === 'evidence' || k === 'meal-walk') {
        studies = S.WorldStudies.create(
          l,
          st.metric,
          st.events.some((e) => e.kind === 'ergometer'),
          k === 'meal-walk',
          data?.topic,
          data?.query,
        );
        show(
          'evidence',
          t('공개 데이터와 모형의 한계', 'Public data and model limits'),
          evidence(st, a.stageInfo(), studies),
          studies.footer(),
          true,
        );
        dialog.classList.add('w-studies-dialog');
        studies.reveal(dialog);
      } else if (k === 'scenario-preview') {
        show(
          k,
          t('불러올 상황 확인', 'Review saved scenario'),
          importReview(data),
          btn('export', t('돌아가기', 'Back'), '', 'w-inline') +
            ok('scenario-apply', t('적용하고 계산', 'Apply and run')),
        );
      } else if (k === 'export') {
        show(
          k,
          t('저장·열기', 'Files'),
          `<section class="w-file-settings">
          <div class="w-file-head"><b>${t('상황 파일', 'Scenario')} · JSON</b>
          <span>${t('조건', 'Events')} ${st.events.length} · ${clock(st.start)}</span></div>
          <p>${t('시간, 입력 조건, 고정한 일정과 선택 지표를 저장합니다. 문장과 측정 CSV는 제외합니다.', 'Save times, events, pinned schedule and selected metric. Prompt text and CSV readings are excluded.')}</p>
          <label><input type="checkbox" id="w-save-profile"> ${st.referencePerson ? t('두 기준 설정도 저장', 'Include both profiles') : t('기준 설정도 저장', 'Include baseline profile')}</label>
          <small>${t('선택 시 나이, 체중, 안정 수치, 직접 입력한 보정값과 실험 옵션이 들어갑니다. 파일 공유에 유의하세요.', 'Adds age, mass, baseline values, manual calibration and model options. Share with care.')}</small>
          <small class="w-file-exclude">${t('선택하지 않으면 파일을 연 기기의 기준 설정으로 계산하므로 수치가 달라질 수 있습니다.', 'If omitted, results use the recipient’s profile and can differ.')}</small>
          <input type="file" id="w-scenario-file" accept=".json,application/json" hidden>
          <div class="w-file-actions">
            ${btn('scenario-save', t('상황 파일 저장', 'Save scenario'), icon('cloud') + t('저장', 'Save'), 'w-primary')}
            ${btn('scenario-open', t('상황 파일 열기', 'Open scenario'), icon('folder') + t('열기', 'Open'), 'w-inline')}
          </div>
          </section>` +
            `<div class="w-file-csv">` +
            moveButton(
              'csv-download',
              'data',
              t('모의값 CSV', 'Simulation CSV'),
              t(
                '분 단위 모의값, 비교 기준, 민감도 범위 · 측정값 제외',
                'One-minute estimates, reference and sensitivity range. No readings.',
              ),
            ) +
            `<label><input id="w-csv-delta" type="checkbox"> ${t('지표별 차이 열 추가 · 모의값 − 기준', 'Add differences · scenario − reference')}</label></div>` +
            moveButton(
              'html-download',
              'cube',
              t('오프라인 3D 스튜디오', 'Offline 3D studio'),
              t(
                '전체 해부 모형을 포함합니다. 현재 입력과 측정값, 언어 모델은 제외합니다.',
                'Full anatomy included. Current entries, readings and language model excluded.',
              ),
            ) +
            moveButton(
              'model',
              'ai',
              t('언어 모델 관리', 'Manage language model'),
              t('선택 설치 및 별도 파일 저장', 'Optional install and portable file'),
            ) +
            `<p class="w-notice">${t('모의값 CSV에는 조건과 개인 설정의 영향이 담깁니다. 파일 공유에 유의하세요. 오프라인 HTML에는 스튜디오가 처음 불러온 기준 자료가 포함됩니다.', 'Scenario CSV reflects inputs and profile. Share carefully. The offline HTML includes the initial Studio dataset.')}</p>`,
        );
      } else if (k === 'time' || k === 'now') {
        const origin = k === 'time';
        show(
          k,
          origin ? t('시작 시각', 'Start time') : t('시각 이동', 'Jump to time'),
          `<label class="w-row">${origin ? t('시작 시각', 'Start time') : t('경과 시간 (분)', 'Elapsed minutes')}
          <input id="w-time-entry" ${origin ? 'type="time" value="' + clock(st.start) + '"' : 'type="number" min="0" max="' + st.result.current.n + '" step="1" value="' + st.minute + '"'} required></label>
          <p>${origin ? t('조건과 측정값의 경과 시간은 유지하고, 기준과 현재 상황의 시작 시각을 함께 이동합니다.', 'Shift the common start while keeping elapsed minutes for events and readings.') : t('시작부터 경과한 분을 입력하세요.', 'Enter minutes from the start.')}</p>`,
          ok('time-save', t('적용', 'Apply')),
        );
      }
    }

    function command(k) {
      if (k === 'dismiss' || k === 'home-return') dismiss();
      else if (active === 'pathway-lab' && k === 'appearance-lab') open(k);
      else if ((active === 'plasma-lab' || active === 'appearance-lab') && k === 'plasma-time') {
        applyGlucoseTime(studyViewer.minute());
      } else if (active === 'liquid-lab' && k === 'liquid-csv')
        save(studyViewer.records(), 'simulated-liquid-order.csv');
      else if (active === 'absorption-lab' && k === 'va-csv')
        save(studyViewer.records(), 'simulated-intestinal-uptake.csv');
      else if (active === 'absorption-lab' && k === 'va-path')
        open('pathway-lab', { key: 'intestine', minute: studyViewer.minute() });
      else if (active === 'absorption-lab' && k === 'va-gastric')
        open('gastric-lab', { minute: studyViewer.minute(), meal: studyViewer.meal() });
      else if (active === 'absorption-lab' && k === 'va-time') {
        const minute = studyViewer.minute();
        close();
        a.metric('gut');
        a.setTime(minute);
        $('surface').focus({ preventScroll: true });
      } else if (active === 'wrist-lab' && k === 'wrist-here')
        open('wrist-forecast', { at: studyViewer.minute() });
      else if (
        (active === 'challenge-lab' && k === 'challenge-csv') ||
        (active === 'observer-lab' && k === 'observer-csv')
      ) {
        const file = studyViewer.file();
        if (file) save(...file);
      } else if (active === 'humet-lab' && (k === 'humet-csv' || k === 'humet-weights')) {
        const file = studyViewer.file(k === 'humet-weights');
        if (file) save(...file);
      } else if (active === 'breaks-lab' && k === 'breaks-apply') {
        const patch = studyViewer.result();
        if (patch) {
          close();
          a.applyFuture(patch);
          $('surface').focus({ preventScroll: true });
        }
      } else if (active === 'breaks-lab' && k === 'breaks-csv') {
        const text = studyViewer.csv();
        if (text) save(new Blob([text], { type: 'text/csv;charset=utf-8' }), 'walking-responses.csv');
      } else if (active === 'meal-lab' && k === 'meal-apply') {
        const patch = studyViewer.result();
        if (patch) {
          close();
          a.applyFuture(patch);
          $('surface').focus({ preventScroll: true });
        }
      } else if (
        active === 'meal-lab' &&
        [
          'meal-export',
          'meal-template',
          'meal-example',
          'meal-fork-csv',
          'meal-fork-template',
          'meal-fork-model',
          'meal-fork-selected',
        ].includes(k)
      ) {
        const file = studyViewer.records(k);
        if (file) save(file.blob, file.name);
      } else if (active === 'fork' && k === 'future-model') {
        const pair = studyViewer.result();
        if (pair) open('rollout-lab', pair);
      } else if (active === 'rollout-lab' && k.startsWith('roll-sample-')) {
        const patch = studyViewer.result();
        const tick = Number(k.slice('roll-sample-'.length));
        if (patch && patch.preview.after.samples.some((s) => s.at === tick)) {
          close();
          a.applyFuture({ ...patch, key: 'voided', tick, animateRun: false });
          open('pathway-lab', { key: 'bladder' });
        }
      } else if (active === 'rollout-lab' && ['roll-cx-pair', 'roll-mx-pair', 'roll-ds-pair'].includes(k)) {
        const patch =
          k === 'roll-ds-pair'
            ? studyViewer.dose()
            : k === 'roll-cx-pair'
              ? studyViewer.composition()
              : studyViewer.memory();
        if (patch) {
          close();
          a.applyFuture(patch);
          $('surface').focus({ preventScroll: true });
        }
      } else if (active === 'rollout-lab' && k === 'roll-apply') {
        const patch = studyViewer.result();
        if (patch) {
          close();
          a.applyFuture(patch);
          $('surface').focus({ preventScroll: true });
        }
      } else if (
        active === 'rollout-lab' &&
        [
          'roll-template',
          'roll-export',
          'roll-weight',
          'roll-learn-template',
          'roll-plans',
          'roll-cx-model',
          'roll-mx-template',
          'roll-mx-model',
          'roll-mx-csv',
          'roll-cx-csv',
          'roll-ds-csv',
        ].includes(k)
      ) {
        const file = studyViewer.records(k);
        if (file) save(file.blob, file.name);
      } else if (active === 'fork' && k === 'future-apply') {
        const patch = studyViewer.result();
        if (patch) {
          close();
          a.applyFuture(patch);
        }
      } else if (active === 'graph' && k.startsWith('reading-graph-')) {
        const key = k.slice('reading-graph-'.length);
        a.metric(key);
        const p = nearestPoint(D.readings(st.result.current, st.points, key), st.minute);
        if (p) a.setTime(p.minute);
        graph('graph');
      } else if (active === 'graph' && k.startsWith('reading-')) {
        const tick = Number(dialog.querySelector('[data-w="' + k + '"]').dataset.tick);
        if (Number.isFinite(tick)) a.setTime(tick);
      } else if ((active === 'graph' || active === 'effects') && k === 'meal-walk') {
        open(k);
      } else if (active === 'graph' && k === 'compare-level') {
        close();
        a.compareLevel(st.metric);
      } else if (active === 'graph' && k === 'compare-sweat') {
        close();
        a.compareSweat();
      } else if (active === 'sensor-lab' && (k === 'os-example' || k === 'os-export')) {
        const { blob, name } = studyViewer.records(k === 'os-example');
        save(blob, name);
      } else if (active === 'reach-lab' && (k === 'arm-example' || k === 'arm-export')) {
        const { blob, name } = studyViewer.records(k === 'arm-example');
        save(blob, name);
      } else if (active === 'pedal-lab' && (k === 'pedal-template' || k === 'pedal-export')) {
        const { blob, name } = studyViewer.records(k === 'pedal-template');
        save(blob, name);
      } else if (active === 'run-lab' && (k === 'run-template' || k === 'run-export')) {
        const { blob, name } = studyViewer.records(k === 'run-template');
        save(blob, name);
      } else if (
        (active === 'pedal-lab' && k === 'pedal-apply') ||
        (active === 'meal-ride' && k === 'meal-ride-apply') ||
        (active === 'cycle-breath' && k === 'cycle-breath-apply') ||
        (active === 'run-lab' && k === 'run-apply')
      ) {
        const trial = studyViewer.trial();
        if (trial) {
          close();
          a.applyFuture({ ...trial, animateRun: true });
          $('surface').focus({ preventScroll: true });
        }
      } else if (active === 'gait-lab' && k === 'gait-replay') {
        const plan = studyViewer.replay();
        close();
        a.replay(plan);
      } else if (
        active === 'pathway-lab' &&
        ['transit-export', 'collection-export', 'transfer-export', 'specimen-export'].includes(k)
      ) {
        const file = studyViewer.studyRecords();
        if (file) save(file.blob, file.name);
      } else if (active === 'pathway-lab' && k === 'pathway-time') {
        const patch = studyViewer.result();
        const compare = dialog.querySelector('[data-w="pathway-time"]').dataset.compare === 'true';
        close();
        a.applyPathway(patch, compare);
        $('surface').focus({ preventScroll: true });
      } else if (active === 'water-lab' && k === 'water-time') {
        const minute = studyViewer.minute();
        close();
        a.metric('retained');
        a.setTime(minute);
        $('surface').focus({ preventScroll: true });
      } else if (active === 'water-lab' && k === 'water-apply') {
        const plan = studyViewer.trial();
        if (plan) {
          close();
          a.replay(plan);
        }
      } else if (active === 'water-lab' && k === 'water-atlas') {
        const pending = studyViewer;
        pending.openAtlas().then((ready) => {
          if (!ready || studyViewer !== pending) return;
          close();
          location.hash = 'kidney-pyramids';
        });
      } else if (
        (active === 'gait-lab' && k === 'gait-export') ||
        (active === 'water-lab' && k === 'water-export')
      ) {
        const { blob, name } = studyViewer.records();
        save(blob, name);
      } else if (active === 'sleep-lab' && k === 'sleep-apply') {
        const plan = studyViewer.plan();
        if (plan) {
          close();
          a.compareSleep(plan);
        }
      } else if (active === 'gastric-lab' && k === 'gas-time') {
        const minute = studyViewer.minute();
        close();
        a.metric('gut');
        a.setTime(minute);
        $('surface').focus({ preventScroll: true });
      } else if (active === 'gastric-lab' && k === 'gas-apply') {
        const plan = studyViewer.trial();
        if (plan) {
          close();
          a.replay(plan);
        }
      } else if (active === 'lung-lab' && k === 'lung-time') {
        const minute = studyViewer.minute();
        close();
        a.metric('tidal');
        a.setTime(minute);
        $('surface').focus({ preventScroll: true });
      } else if (active === 'lv-lab' && k === 'lv-time') {
        const minute = studyViewer.minute();
        close();
        a.metric('stroke');
        a.setTime(minute);
        $('surface').focus({ preventScroll: true });
      } else if ((active === 'cooldown' && k === 'cooldown-apply') || (active === 'stairs' && k === 'stairs-apply') || (active === 'effort' && k === 'effort-apply')) {
        const workload = studyViewer.trial();
        if (!workload) return;
        close();
        a.replay(workload);
      } else if (active === 'trial-lab' && k === 'lab-replay') {
        const workload = studyViewer.replay();
        close();
        a.replay(workload);
      } else if (active === 'evidence' && k === 'study-apply') {
        const workload = studies.replay();
        close();
        a.replay(workload);
      } else if (active === 'evidence' && k === 'study-download') save(...studies.file());
      else if (active === 'evidence' && k.startsWith('study-')) studies.command(k, dialog);
      else if (k.startsWith('add-')) a.add(k.slice(4));
      else if (k === 'heat-chart') open('graph');
      else if (k === 'graph' || k === 'effects' || k === 'model') open(k);
      else if (k.startsWith('model-')) modelAction(k.slice(6));
      else if (k === 'review-save') {
        const plan = arg;
        close();
        a.applyPlan(plan);
      } else if (k.startsWith('choose-')) {
        const key = k.slice(7),
          mode = active;
        if (mode === 'metric-menu') close();
        a.metric(key);
        if (mode === 'effects' || mode === 'graph') graph(mode);
      } else if (active === 'profile' && (k === 'survey-us' || k === 'survey-korea')) {
        const us = k === 'survey-us';
        $('us').hidden = !us;
        $('korea').hidden = us;
        for (const b of dialog.querySelectorAll('.w-survey button[data-w^="survey-"]'))
          b.setAttribute('aria-pressed', String(b.dataset.w === k));
      } else if (active === 'profile' && (k === 'fitness-men' || k === 'fitness-women')) {
        const group = S.Studies.fitness[fitnessIndex()];
        if (group) {
          $('val-fitness').value = group[k.slice(8)].mean.toFixed(1);
          input($('val-fitness'));
        }
      } else if (active === 'profile' && (k === 'coffee-normal' || k === 'coffee-quick')) {
        $('val-caffeineRate').value = k === 'coffee-quick' ? 6 : 2.2;
        input($('val-caffeineRate'));
      } else if (k === 'profile-reset') profile(st.defaults.person);
      else if (k === 'profile-save' || k === 'profile-compare') {
        const bad = dialog.querySelector('input:invalid');
        if (bad) {
          bad.reportValidity();
          return true;
        }
        try {
          updateAnchor();
          const person = D.personOf(editPerson);
          close();
          a.changeProfile(person, k === 'profile-compare');
        } catch {
          error(t('입력 범위를 확인하세요.', 'Check the input range.'));
        }
      } else if (k === 'time-save') {
        const field = $('time-entry');
        if (!field.reportValidity()) return true;
        const num = field.valueAsNumber;
        if (active === 'time') {
          a.remember();
          st.start = Math.round(num / 60000);
          close();
          a.compute();
        } else {
          close();
          a.setTime(num);
        }
      } else if (active === 'export' && k === 'scenario-save') {
        try {
          const include = $('save-profile').checked;
          const contents = S.ScenarioFile.serialize(st, include);
          save(
            new Blob([contents], { type: 'application/json' }),
            include ? 'body-with-profile.json' : 'body-scenario.json',
          );
          error('');
        } catch {
          error(
            t('저장할 수 없습니다. 조건과 시간을 확인하세요.', 'Unable to save. Check event values and times.'),
          );
        }
      } else if (active === 'export' && k === 'scenario-open') $('scenario-file').click();
      else if (active === 'scenario-preview' && k === 'scenario-apply') {
        const plan = arg,
          profiles = !!$('load-profile')?.checked;
        close();
        a.restoreScenario(plan, profiles);
      } else if (k === 'csv-download') save(csv(st.result, !!$('csv-delta')?.checked), 'body-simulation.csv');
      else if (k === 'html-download') {
        close();
        a.exportHtml();
      } else if (k === 'csv-open') $('readings-file').click();
      else if (k === 'csv-example') $('observed').value = $('observed').placeholder;
      else if (k === 'csv-save' || k === 'csv-clear') {
        try {
          const points = k === 'csv-clear' ? [] : D.parseMeasurements($('observed').value);
          st.points = points;
          close();
          if (points.length) {
            const keys = presentKeys(points);
            const available = keys.filter((k) => D.readings(st.result.current, points, k).length);
            const options = available.length ? available : keys;
            const key = options.includes(st.metric) ? st.metric : options[0];
            a.metric(key);
            const p = nearestPoint(D.readings(st.result.current, points, key), st.minute);
            if (p) a.setTime(p.minute);
            graph('graph');
          } else {
            a.compute();
            a.toast(t('측정값을 지웠습니다.', 'Readings cleared.'));
          }
        } catch {
          error(
            t(
              '중복과 범위를 확인하세요. minute 0–1440, hr 20–260, glucose 20–600, breaths 2–100, ventilation 1–300, tidal 50–6000, oxygen 1–130, caffeine 0–100, flow 1–50, stroke 10–300, o2Pulse 0.1–65, sbp 40–300.',
              'Check duplicates and ranges. Use minute 0–1440, hr 20–260, glucose 20–600, breaths 2–100, ventilation 1–300, tidal 50–6000, oxygen 1–130, caffeine 0–100, flow 1–50, stroke 10–300, o2Pulse 0.1–65, sbp 40–300.',
            ),
          );
        }
      } else return false;
      return true;
    }
    function input(el) {
      if (active === 'labs' && el.id === 'w-labs-time') a.setTime(el.valueAsNumber);
      if (active === 'evidence') studies.input(el, dialog);
      if (active === 'profile' && el.dataset.value && el.validity.valid) {
        const key = el.dataset.value;
        editPerson[key] = el.valueAsNumber;
        for (const peer of dialog.querySelectorAll('[data-value="' + key + '"]'))
          if (peer !== el) peer.value = el.value;
        survey();
      }
      if (active === 'profile') {
        if (el.dataset.value && !el.validity.valid) fitnessReference();
        updateAnchor();
        if (el === $('cycle-on') && el.checked) $('cycle-anchor').scrollIntoView({ block: 'nearest' });
        if (el === $('anchor-on') && el.checked) $('anchor').scrollIntoView({ block: 'nearest' });
      }
      if (active === 'measure') error('');
    }
    async function file(el) {
      // Lab-owned file selections can be used together and must survive this change event.
      if (!['w-model-file', 'w-scenario-file', 'w-readings-file'].includes(el.id)) return;
      const file = el.files[0];
      el.value = '';
      if (!file) return;
      if (el.id === 'w-model-file') return modelAction('file', file);
      if (el.id === 'w-scenario-file') {
        if (file.size > S.ScenarioFile.maxBytes)
          return error(t('32 kB 이하인 상황 JSON 파일을 선택하세요.', 'Choose a scenario JSON file up to 32 kB.'));
        try {
          el.disabled = true;
          const plan = S.ScenarioFile.parse(await file.text());
          if (el.isConnected && active === 'export') open('scenario-preview', plan);
        } catch (e) {
          if (el.isConnected)
            error(
              e.message === 'version'
                ? t('지원하지 않는 상황 파일 버전입니다.', 'Unsupported scenario file version.')
                : t(
                    '상황 파일의 형식이나 수치가 올바르지 않습니다. 현재 일정은 그대로입니다.',
                    'Invalid scenario file or values. Your schedule is unchanged.',
                  ),
            );
        } finally {
          el.disabled = false;
        }
        return;
      }
      if (el.id === 'w-readings-file') {
        if (file.size > 100000) return error(t('100 kB 이하의 CSV를 사용하세요.', 'Use a CSV file up to 100 kB.'));
        try {
          const text = await file.text();
          D.parseMeasurements(text);
          if (el.isConnected && active === 'measure') {
            $('observed').value = text;
            error('');
          }
        } catch {
          if (el.isConnected)
            error(
              t(
                '식별자를 제외하고 minute 다음에 표시된 지표 중 하나 이상을 넣으세요.',
                'Use minute, then at least one of the listed metrics. Omit identifiers.',
              ),
            );
        }
      }
    }
    const walking = () => (active === 'breaks-lab' ? studyViewer?.info() : null);
    return {
      open, close, dismiss, command, refresh, packChange, file, input, error, walking,
      moleculeFrames: () => moleculeFrames,
      brainFrames: () => brainFrames,
    };
  }
  S.WorldPanels = Object.freeze({ create, csv, save });
})(globalThis);
