/* Water balance, urographic anatomy and cumulative study collections.
 * The laboratory is a local copy until a hand-off is explicitly chosen. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    V = S.WorldView,
    D = S.Dynamics,
    U = S.Urinary,
    W = S.WaterStudies,
    { survey, trials } = S.WaterData;
  const btn = (key, label, title = '', attrs = '') =>
    `<button data-wr="${key}" type="button" ${title ? `aria-label="${title}" title="${title}"` : ''} ${attrs}>${label}</button>`;
  const tool = (id, icon, title) => btn(id, V.icon(icon, 16), title);
  const group = (key, labels) =>
    `<div class="wr-group">${labels.map((txt, i) => btn(key + i, txt)).join('')}</div>`;
  const range = (id, label, min, max, step = 1) =>
    `<input type="range" min="${min}" max="${max}" step="${step}" id="wr-${id}" aria-label="${label}">`;
  const number = (id, label, min, max, step = 1) =>
    `<input type="number" inputmode="${step < 1 ? 'decimal' : 'numeric'}" min="${min}" max="${max}" step="${step}" id="wr-${id}" aria-label="${label}">`;
  const adjust = (id, title, unit, min, max, step = 1) =>
    `<label class="wr-adjust"><span>${title}</span>${range(id + '-slide', title + ' · ' + unit, min, max, step)}<span>${number(id, title + ' · ' + unit, min, max, step)} ${unit}</span></label>`;
  function markup({ t }) {
    const shape = t('방광 안쪽 부피', 'Lumen volume');
    const hint = t(
      '몸속 구조를 누르면 이름을 볼 수 있습니다. 드래그나 화살표로 회전, Shift로 이동, +와 −로 확대와 축소, 0으로 복원합니다.',
      'Select a structure for its name. Drag or use arrows to rotate. Hold Shift to pan. Plus and minus zoom, 0 resets.',
    );
    return `<section id="w-water">
  <div class="wr-nav">
   ${group('mode', [t('요로 전체', 'Tract'), t('신장 혈관', 'Renal vessels'), t('방광 정면', 'Bladder'), t('측면 단면', 'Sagittal')])}
   <div id="wr-layers" class="wr-group">${btn('vessels', V.icon('group', 14) + t('혈관', 'Vessels'))}${btn('reveal', t('신장 투시', 'Reveal pelvis'))}</div>
   <span id="wr-view"></span>
  </div>
  <div class="wr-stage">
    <div id="wr-model" tabindex="0" role="img" aria-label="${hint}" title="${hint}"></div>
    <canvas id="wr-pins" aria-hidden="true"></canvas>
    <div class="wr-float"><span id="wr-state"></span><div><b id="wr-total"></b> mL</div>
    <small id="wr-clamp"></small></div>
    <div class="wr-tools">
     ${tool('home', 'reset', t('시점 복원', 'Reset view'))}${tool('in', 'add', t('확대', 'Zoom in'))}${tool('out', 'remove', t('축소', 'Zoom out'))}${tool('guides', 'tag', t('이름과 치수 표시', 'Labels and measurements'))}
    </div>
    <div id="wr-jet" hidden>${btn('jet', '')}<span></span></div>
   </div>
  <div class="wr-player">
    <div id="wr-recognize">
      <select id="wr-part" aria-label="${t('해부 구조 선택', 'Anatomical structure')}"></select>
      <span id="wr-id" aria-live="polite"></span>
      ${V.btn('water-atlas', t('다른 표본으로 신장 내부 보기', 'See a different kidney specimen'), t('신장 내부', 'Inside a kidney') + V.icon('more', 13), 'w-inline')}
    </div>
    <small id="wr-atlas-note" role="status" hidden></small>
    <div id="wr-size"><span id="wr-diameter"></span><span id="wr-wall"></span></div>
    <div id="wr-playback">
      <div class="wr-controls">${tool('prev', 'back', t('1분 전', 'Previous minute'))}${tool('play', 'play', t('재생', 'Play'))}${tool('next', 'forward', t('1분 뒤', 'Next minute'))}<span id="wr-time-label"></span>
      <span id="wr-meter"></span></div>
      ${range('time', t('경과 시간', 'Minutes elapsed'), 0, 360)}
    </div>
    <div id="wr-manual">${adjust('ml', shape, 'mL', U.low, U.high)}
      <div class="wr-presets">${[60, 140, 338, 500].map((x) => btn('ml' + x, x + ' mL')).join('')}</div>
    </div>
  </div>
  <div class="wr-read">
    ${group('tab', [t('수분 변화', 'Water balance'), t('부피 조절', 'Volume'), t('연구와 비교', 'Studies')])}
    <div class="wr-scroll">
    <section id="wr-flow">
     ${group('source', [t('현재 일정', 'Current'), t('비교 기준', 'Reference'), t('물만 설정', 'Water only')])}
     <div id="wr-example">
        ${adjust('dose', t('물', 'Water'), 'mL', 10, 1500)}
        ${adjust('duration', t('섭취 시간', 'Over'), 'min', 0, 240)}
        <p id="wr-fast" class="wr-warn">${t('빠른 섭취 구간은 모형의 한계를 넘을 수 있습니다. 섭취 권고량으로 쓰지 마세요.', 'Rapid intakes may exceed model limits. Do not use this as an intake target.')}</p>
     </div>
     <div id="wr-nodrink">${btn('try', V.icon('water', 14) + t('물 500mL · 20분 예시', 'Try 500 mL over 20 min'))}</div>
     <div class="wr-reading"><div>${t('수분 순변화', 'Net water change')}<strong id="wr-net"></strong></div><div>${t('누적 섭취', 'Intake')}<strong id="wr-drank"></strong></div></div>
     <div id="wr-chart"></div>
     <div class="wr-keys"><span>${t('순변화', 'Net change')}</span><span>${t('추가 소변량', 'Extra urine')}</span><i>min · mL</i></div>
     <div class="wr-formula">${[
       [t('흡수', 'Absorbed'), 'absorbed'],
       [t('추가 땀', 'Extra sweat'), 'sweat'],
       [t('추가 소변', 'Extra urine'), 'extra'],
     ]
       .map(([a, k]) => `<div>${a}<strong id="wr-${k}"></strong></div>`)
       .join('')}</div>
     <p>${t('기록한 물과 식품 수분의 흡수량에서 추가 땀과 추가 소변을 뺀 모의값입니다. 평소 손실은 제외합니다.', 'Net change includes drinks and logged food moisture, less extra sweat and urine. Usual losses are excluded.')}</p>
     <div class="wr-section">
       <div class="wr-study-title"><span>${t('방광에 모인 양', 'Collected volume')}</span>${btn('void', t('지금 비우기', 'Empty now'))}</div>
       ${adjust('rate', t('배경값', 'Base'), 'mL/min', 0, 4, 0.001)}
       ${adjust('empty', t('비울 시점', 'Void at'), 'min', 0, 1440)}
       <small id="wr-pending" hidden>${t('설정한 배뇨 시각 전까지는 시작 시점부터의 양을 표시합니다.', 'Before the selected void, volume is counted from the start.')}</small>
       <div id="wr-account"></div>
       <p>${t('시작 후 몇 분에 비울지 정합니다. 배경값은 여기에만 더하며 전신 수치에는 영향을 주지 않습니다. 배뇨 시점과 필요량은 예측하지 않습니다.', 'Choose the void time in minutes from the start. The background rate only affects this collection. It does not predict when to void or how much to drink.')}</p>
     </div>
     <div class="wr-section" id="wr-survey"></div>
     <details><summary>${t('흡수·배출식의 근거', 'Absorption and output model')}</summary>
      <p>${t('물 흡수 반감기는 12.48분입니다. 동위원소 표지수 300mL 연구의 두 집단에서는 10.9분과 12.9분이었습니다. 운동과 식사 뒤에는 달라질 수 있습니다.', 'Absorption half-time is 12.48 min. Two groups given 300 mL labelled water had means of 10.9 and 12.9 min. Food and exercise may change these kinetics.')} Péronnet · DOI 10.1007/s00421-011-2194-7</p>
      <p>${t('추가 배출은 잉여 수분에 시간 상수 113분을 적용한 탐색 모형입니다. 1분당 최대 14mL라는 수치 제한을 뒀습니다. 안전한 섭취 기준이 아닙니다.', 'Extra output uses a 113 min time constant for surplus water and a numerical limit of 14 mL per minute. Neither sets a safe intake.')} Berry 2020 · DOI 10.3390/nu12051502</p>
     </details>
    </section>
    <section id="wr-shape" hidden>
      <div class="wr-reading"><div>${shape}<strong id="wr-volume"></strong></div><div>${t('벽 조직 가정', 'Wall tissue')}<strong>44.6 mL</strong></div></div>
      <p>${t('슬라이더로 내강 부피를 바꾸면 바닥을 고정한 채 윗부분이 더 늘어납니다. 전신 일정은 유지됩니다.', 'Vary the lumen volume with the slider. The base stays fixed as the dome expands. Your schedule is unchanged.')}</p>
      <div class="wr-section"><div class="wr-study-title"><span>${t('정중시상면 측정', 'Midsagittal plane')}</span>${btn('measure', t('자로 보기', 'Show calipers'))}</div>
      <div id="wr-sectors" class="wr-quartiles"></div>
      <div class="wr-samples" id="wr-ct">
        <div><span>${t('내강 길이', 'Chord')}</span><span>n</span><span>CT · mm</span><span>${t('차이', 'Error')}</span></div>
        ${['50–<70', '70–<90', '≥90'].map((v, i) => btn('band' + i, `<span>${v.replace('<', '&lt;')}</span><span>${[40, 26, 10][i]}</span><span>${[3.23, 2.54, 1.9][i].toFixed(2)}</span><span></span>`)).join('')}
      </div>
      <p>${t('내강에서 가장 긴 선분을 찾고 앞쪽 끝에서 바깥벽까지 최단 거리를 잽니다. 표의 행을 누르면 예시 부피로 이동합니다.', 'We measure the longest inner chord and the shortest path from its front endpoint to the outer wall. Select a row for a sample volume.')}</p>
      <p>${t('CT 연구는 16세 이상 여성 111명에서 앞벽을 수직 측정했습니다. 여기서는 겹치는 세 구간만 비교합니다. 표본과 측정법이 달라 개인의 정상 범위를 뜻하지 않습니다.', 'The CT study used a perpendicular caliper in 111 female patients aged 16 and over. Only the three overlapping bands are shown. Samples and methods differ.')} Feinberg 2026 · DOI 10.7759/cureus.116549</p></div>
      <div class="wr-section"><div class="wr-study-title"><span>${t('오른쪽 요관 분출', 'Right ureteric jet')}</span>${btn('doppler', t('6.24초 보기', 'Watch 6.24 s'))}</div>
      <p>${t('도플러 검사에서 성인 여성 102명의 평균 지속시간은 덜 찼을 때 6.24초, 찼을 때 6.23초였습니다. 경로와 색은 설명용이며 분출량이나 속도를 계산하지 않습니다.', 'Mean duration on Doppler was 6.24 s with less filling and 6.23 s when full in 102 adult women. Path and colour are illustrative. There is no inferred speed or volume.')} p = 0.81 · Leung 2007 · DOI 10.1007/s00247-007-0433-1</p></div>
      <details><summary>${t('형상과 가정', 'Shape assumptions')}</summary>
      <p>${t('BodyParts3D 표면을 확대하고 성인 95명의 평균 방광벽 질량 44.6g을 부피로 환산했습니다. 조직 밀도는 1g/mL로 가정했습니다. 연구 평균은 338mL에서 벽 두께 2.0±0.4mm였습니다. 이 모형은 압력과 요의를 계산하지 않습니다.', 'We scale a BodyParts3D surface and assume 1 g/mL for the mean 44.6 g wall mass from 95 adults. That study reported 338 mL and a wall thickness of 2.0 ± 0.4 mm. We do not estimate pressure or urgency.')} Kanyilmaz 2013 · PMID 23914210</p></details>
    </section>
    <section id="wr-trials" hidden></section>
    </div><div id="wr-end">
      <span id="wr-disclaimer"></span>
      ${V.btn('water-time', t('전신 시각 맞추기', 'Set body time'), t('전신에 시각 적용', 'Set body time') + V.icon('right', 14), 'w-primary')}
      ${V.btn('water-apply', t('전신 일정을 이 예시로 교체', 'Replace schedule with this example'), t('예시로 교체', 'Use example') + V.icon('right', 14), 'w-primary')}
      ${V.btn('water-export', t('7개 연구 조건 CSV', 'CSV of seven trial arms'), V.icon('cloud', 14) + t('연구 CSV', 'Study CSV'), 'w-inline')}
    </div>
  </div>
 </section>`;
  }
  function create(dialog, l, st, opts = {}) {
    const { t, at } = l,
      app = dialog.querySelector('#w-water');
    const $ = (id) => app.querySelector('#wr-' + id);
    const find = (id) => app.querySelector('[data-wr="' + id + '"]');
    const action = (id) => app.querySelector('[data-w="water-' + id + '"]');
    const show = (el, visible) => (el.hidden = !visible);
    const pressed = (key, v) => find(key).setAttribute('aria-pressed', String(v));
    const select = (key, i, n) => {
      for (let j = 0; j < n; j++) pressed(key + j, i === j);
    };
    const setValue = (id, v) => {
      const el = $(id);
      if (el !== document.activeElement || el.type === 'range') el.value = v;
      if ($(id + '-slide')) $(id + '-slide').value = v;
    };
    const local = new AbortController(),
      { signal } = local;
    const parts = U.anatomy(),
      row = U.template(3);
    const current = st.result.current,
      base = st.result.base;
    let tab = opts?.tab ?? 0,
      mode = opts?.mode ?? (tab === 1 ? 3 : tab === 2 ? 2 : 0);
    const o = { mode, ml: 0, vessels: true, reveal: mode === 1, guides: true, selected: 0 };
    let source = 0,
      rate = 1,
      empty = 0,
      dose = 500,
      duration = 20,
      ml = opts?.ml ?? 338,
      age = 0;
    let trialIndex = 1,
      alternate = false,
      research,
      run,
      water,
      point;
    let minute = st.minute,
      last = [st.minute, st.minute, 80],
      researchMinute = null;
    let playing = false,
      frame = 0,
      began,
      startMinute,
      disposed = false;
    const units = (v) => Math.round(v) + ' mL';
    const groupTitle = () =>
      [t('현재 일정', 'Current'), t('비교 기준', 'Reference'), t('물만 설정', 'Water only')][source];
    const structure = (id) => parts.find((r) => r.part.id === id)?.part;
    const partName = (p) => t(p.ko, p.name);
    function jetClock(ms, on) {
      const speed = (ms / 1000).toFixed(2);
      const label = on ? t('일시 정지', 'Pause') : t('요관 분출 재생', 'Play ureteric jet');
      const b = find('jet');
      if (b.title !== label) {
        b.title = label;
        b.setAttribute('aria-label', label);
        b.innerHTML = V.icon(on ? 'pause' : 'play', 14) + t('요관 분출', 'Jet');
      }
      $('jet').querySelector('span').textContent = speed + ' / 6.24 s · ' + t('예시', 'illustration');
    }
    const scene = S.WaterScene.create($('model'), $('pins'), t, signal, pick, jetClock);
    function identify() {
      const p = structure(o.selected);
      $('part').value = o.selected;
      $('id').textContent = p ? `${p.key} · ${p.fma}` : t('누르면 선택', 'Tap to select');
    }
    function pick(id) {
      o.selected = o.selected === id ? 0 : id;
      identify();
      scene.draw(o);
    }
    function choices() {
      const items = parts.filter((r) => (mode !== 1 || r.type < 4) && (o.vessels || ![0, 3].includes(r.type)));
      const code = items.map((r) => r.part.id);
      if (!code.includes(o.selected)) o.selected = 0;
      const options = [new Option(t('구조 선택', 'Select structure'), '0')];
      for (const { part: p } of items) {
        const duplicate = items.filter((r) => partName(r.part) === partName(p)).length > 1;
        options.push(new Option(partName(p) + (duplicate ? ' · ' + p.key : ''), String(p.id)));
      }
      $('part').replaceChildren(...options);
      identify();
    }
    function refreshMode() {
      select('mode', mode, 4);
      o.mode = mode;
      const section = mode >= 2;
      app.dataset.mode = String(mode);
      show($('layers'), !section);
      show($('jet'), mode === 2);
      show($('recognize'), !section);
      show($('atlas-note'), false);
      show($('size'), section);
      pressed('vessels', o.vessels);
      pressed('reveal', o.reveal);
      pressed('guides', o.guides);
      if (!section) choices();
      $('view').textContent = [
        t('신장부터 요도까지', 'Kidneys to urethra'),
        t('신장동맥 · 신장정맥 · 신우', 'Renal vessels and pelvis'),
        t('관상 단면 · 앞에서', 'Coronal · anterior'),
        t('정중시상면 · 오른쪽에서', 'Sagittal · right'),
      ][mode];
    }
    function chooseMode(i) {
      if (mode === i) return;
      mode = i;
      o.selected = 0;
      if (i === 1) {
        o.reveal = true;
        o.vessels = true;
      }
      if (i === 0) o.reveal = false;
      refreshMode();
    }
    function flowChart() {
      point = W.plot($('chart'), run.data.retained, {
        label: t('수분 순변화와 추가 소변량 · 분', 'Net change and extra urine over minutes'),
        now: minute,
        inc: run.data.diuresis,
      });
    }
    function setRun() {
      if (source === 2) {
        const e = D.makeEvent('water', 0, { amount: dose, duration });
        run = D.plan(current.person, [e], Math.max(360, Math.ceil((duration + 240) / 60) * 60), st.start);
      } else run = source === 1 ? base : current;
      minute = Math.min(run.n, minute);
      empty = Math.min(run.n, empty);
      water = D.drinking(run.events, run.n);
      show($('example'), source === 2);
      show($('fast'), run.flags.includes('waterRate'));
      show($('nodrink'), !run.events.some((e) => e.kind === 'water' || e.moisture));
      setValue('dose', dose);
      setValue('duration', duration);
      select('source', source, 3);
      flowChart();
    }
    function setTrial() {
      research = W.replay(trials[trialIndex], alternate);
      minute = researchMinute ?? research.samples[0];
      $('trials').innerHTML = W.studyText(t, research, alternate);
      point = W.plot($('plot'), research.total, {
        label: t('누적량과 연구별 관찰 시점', 'Cumulative output with observations at sample times'),
        marks: research.samples,
        observed: research.g.observed,
        lookup: research.transferred,
        offset: research.offset,
        now: minute,
      });
    }
    function actions() {
      const manual = tab === 1,
        study = tab === 2;
      select('tab', tab, 3);
      show($('flow'), tab === 0);
      show($('shape'), manual);
      show($('trials'), study);
      show($('playback'), !manual);
      show($('manual'), manual);
      show(action('time'), !tab && source !== 2);
      show(action('apply'), !tab && source === 2);
      show(action('export'), study);
      $('disclaimer').textContent = study
        ? t('집단 누적량과 구간량은 다릅니다.', 'Cumulative and interval volumes differ.')
        : manual
          ? t(
              '3D 형태 실험 · 압력이나 요의를 예측하지 않습니다.',
              'Geometry only. No pressure or urgency estimate.',
            )
          : source === 2
            ? t('일정과 비교 기준을 바꿉니다. 실행 취소 가능', 'Replaces schedule and reference. Undo available.')
            : t('개인 배뇨량 예측에는 쓸 수 없습니다.', 'Cannot predict personal output.');
      $('time').max = study ? research.run.n : run.n;
    }
    function shapeText(s) {
      const { length: x, thickness: b } = U.calipers(row, s);
      $('diameter').innerHTML = `${t('내강 길이', 'Chord')} <b>${x.toFixed(1)} mm</b>`;
      $('wall').innerHTML = `${t('앞벽 두께', 'Front wall')} <b>${b.toFixed(2)} mm</b>`;
      if (tab !== 1) return;
      const size = `${t('너비', 'Width')}<b>${s.size[0].toFixed(1)} mm</b>`;
      $('sectors').innerHTML =
        `<span>${size}</span><span>${$('diameter').innerHTML}</span><span>${$('wall').innerHTML}</span>`;
      const band = x < 50 ? -1 : x < 70 ? 0 : x < 90 ? 1 : 2;
      for (const [i, mean] of [3.23, 2.54, 1.9].entries()) {
        pressed('band' + i, i === band);
        find('band' + i).lastElementChild.textContent = i === band ? W.signed(b - mean, 2) : '—';
      }
    }
    function fillText() {
      const d = run.data;
      const lastVoid = empty <= minute ? empty : 0,
        c = U.collected(run, minute, lastVoid, rate);
      const k = units(water.intake[minute]);
      $('net').textContent = W.signed(d.retained[minute]) + ' mL';
      $('drank').textContent = k;
      $('absorbed').textContent = units(water.absorbed[minute]);
      $('sweat').textContent = units(d.sweat[minute]);
      $('extra').textContent = units(d.diuresis[minute]);
      $('time').value = minute;
      $('time').setAttribute('aria-valuetext', at(run.start, minute) + ' · +' + minute + ' min');
      $('time-label').textContent = at(run.start, minute) + ' · +' + minute + ' min';
      $('meter').textContent = c.current.toFixed(2) + ' mL/min';
      $('empty').max = $('empty-slide').max = run.n;
      setValue('empty', empty);
      show($('pending'), empty > minute);
      setValue('rate', rate);
      $('account').innerHTML =
        `<span>${t('배경', 'Base')} <b>${units(c.baseline)}</b></span> + <span>${t('추가', 'Extra')} <b>${units(c.extra)}</b></span> ≈ <strong>${units(c.total)}</strong>`;
      return c.total;
    }
    function sampleText() {
      const pic = research.at(minute),
        { samples, offset, total } = research;
      $('time').value = minute;
      const lab = W.signed(minute + offset) + ' min';
      $('time-label').textContent = lab;
      $('time').setAttribute('aria-valuetext', lab);
      $('meter').textContent =
        minute < research.start ? t('수집 전', 'Before collection') : t('누적 ', 'Total ') + units(total[minute]);
      samples.forEach((v, i) => pressed('point' + i, minute === v));
      return pic.total;
    }
    function paint(moving = false) {
      const study = tab === 2,
        manual = tab === 1;
      if (manual) {
        setValue('ml', ml);
        $('volume').textContent = units(ml);
        for (const v of [60, 140, 338, 500]) pressed('ml' + v, v === ml);
      } else {
        if (!study) {
          last[source] = minute;
        } else researchMinute = minute;
        point(minute);
        find('next').disabled = minute === Number($('time').max);
        find('prev').disabled = minute === 0;
      }
      o.ml = manual ? ml : study ? sampleText() : fillText();
      const s = U.shape(row, o.ml);
      $('total').textContent = Math.round(o.ml);
      $('state').textContent = manual
        ? t('모형 내강', 'Model lumen')
        : study
          ? t('구간량 · 모의', 'Interval · sim')
          : t('비운 후 · 모의', 'Since void · sim');
      $('clamp').textContent =
        mode === 1
          ? t('신장 크기 고정', 'Fixed kidneys')
          : o.ml !== s.shown
            ? `3D · ${s.shown} mL ${t('표시 한계', 'limit')}`
            : manual
              ? '40–550 mL'
              : study
                ? '1 L · ' + research.g.id
                : groupTitle();
      $('clamp').classList.toggle('wr-limit', o.ml !== s.shown && mode !== 1);
      if (mode >= 2 || manual) shapeText(s);
      scene.draw(o, moving);
    }
    function play(on, finish = true) {
      cancelAnimationFrame(frame);
      if (playing === on && !on) return;
      playing = on;
      const b = find('play'),
        label = on ? t('멈춤', 'Pause') : t('재생', 'Play');
      b.title = label;
      b.setAttribute('aria-label', label);
      b.innerHTML = V.icon(on ? 'pause' : 'play', 17);
      if (!on) {
        if (finish) paint();
        return;
      }
      scene.halt(true);
      const end = Number($('time').max);
      if (minute === end) {
        minute = 0;
        paint();
      }
      began = performance.now();
      startMinute = minute;
      const animate = (now) => {
        if (!playing || disposed) return;
        const m = Math.min(end, startMinute + Math.floor(((now - began) * Math.max(16, end / 16)) / 1000));
        if (m !== minute) {
          minute = m;
          paint(m !== end);
        }
        if (m === end) return play(false);
        frame = requestAnimationFrame(animate);
      };
      frame = requestAnimationFrame(animate);
    }
    function stop() {
      play(false, false);
      scene.halt(true);
    }
    function setSource(key) {
      if (source === key) return paint();
      source = key;
      minute = last[key];
      empty = 0;
      setRun();
      actions();
      paint();
    }
    function changeTab(i) {
      if (i === tab) return;
      tab = i;
      if (tab === 0) {
        minute = last[source];
        setRun();
      } else if (tab === 1) {
        if (mode < 2) chooseMode(3);
        ml = Math.max(U.low, Math.min(U.high, Math.round(o.ml)));
      } else {
        if (mode < 2) chooseMode(2);
        setTrial();
      }
      actions();
      app.querySelector('.wr-scroll').scrollTop = 0;
    }
    function surveyField() {
      $('survey').innerHTML = W.surveyText(t, age);
    }
    function beginJet() {
      play(false, false);
      if (mode !== 2) chooseMode(2);
      paint();
      scene.control('jet');
    }
    function seek(v) {
      stop();
      minute = Math.max(0, Math.min(Number($('time').max), v));
      paint();
    }
    app.addEventListener(
      'click',
      (e) => {
        const b = e.target.closest('[data-wr]');
        if (!b) return;
        const id = b.dataset.wr,
          n = Number(id.match(/\d+$/)?.[0]);
        if (id === 'play') return play(!playing);
        if (id === 'jet' || id === 'doppler') return beginJet();
        if (['home', 'in', 'out'].includes(id)) return scene.control(id);
        if (id === 'prev' || id === 'next') return seek(minute + (id === 'prev' ? -1 : 1));
        if (id.startsWith('point')) return seek(research.samples[n]);
        stop();
        if (id.startsWith('tab')) changeTab(n);
        else if (id.startsWith('mode')) chooseMode(n);
        else if (id.startsWith('source')) return setSource(n);
        else if (id === 'try') {
          dose = 500;
          duration = 20;
          last[2] = 80;
          return setSource(2);
        } else if (['guides', 'reveal', 'vessels'].includes(id)) {
          o[id] = !o[id];
          refreshMode();
        } else if (id === 'measure' || id.startsWith('band')) {
          chooseMode(3);
          o.guides = true;
          refreshMode();
          if (id !== 'measure') ml = [60, 140, 338][n];
          scene.control('home');
        } else if (id.startsWith('ml')) ml = n;
        else if (id === 'void') empty = minute;
        else if (id === 'median') rate = survey[age].quartiles[1];
        else if (id === 'alternate') {
          alternate = !alternate;
          setTrial();
          find('alternate').focus({ preventScroll: true });
        }
        paint();
      },
      { signal },
    );
    const edit = (node, finish) => {
      const key = node.id.replace(/^wr-/, '').replace(/-slide$/, '');
      if (!['dose', 'duration', 'ml', 'time', 'rate', 'empty'].includes(key)) return;
      stop();
      const v = node.valueAsNumber;
      if (Number.isFinite(v) && node.validity.valid) {
        if (key === 'dose' || key === 'duration') {
          if (key === 'dose') dose = v;
          else duration = v;
          setRun();
          actions();
        } else if (key === 'rate') rate = v;
        else if (key === 'empty') empty = v;
        else if (key === 'ml') ml = v;
        else minute = v;
      } else if (finish) {
        node.value = { dose, duration, ml, rate, empty }[key];
      } else return;
      paint(!finish && node.type === 'range');
    };
    app.addEventListener('input', (e) => edit(e.target, false), { signal });
    app.addEventListener(
      'change',
      (e) => {
        const node = e.target;
        if (node === $('age')) {
          age = Number(node.value);
          surveyField();
          $('age').focus({ preventScroll: true });
        } else if (node === $('protocol')) {
          stop();
          trialIndex = Number(node.value);
          alternate = false;
          researchMinute = null;
          setTrial();
          actions();
          paint();
          $('protocol').focus({ preventScroll: true });
        } else if (node === $('part')) {
          o.selected = Number(node.value);
          identify();
          scene.draw(o);
        } else edit(node, true);
      },
      { signal },
    );
    app.addEventListener(
      'pointerdown',
      (e) => {
        const target = e.target.closest('#wr-plot,#wr-chart');
        if (!target) return;
        const r = target.querySelector('svg').getBoundingClientRect();
        seek(Math.round((((380 * (e.clientX - r.left)) / r.width - 44) / 320) * Number($('time').max)));
      },
      { signal },
    );
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) {
          play(false);
          scene.halt();
        }
      },
      { signal },
    );
    setRun();
    if (tab === 2) setTrial();
    surveyField();
    actions();
    refreshMode();
    paint();
    if (opts?.jet) beginJet();
    return {
      async openAtlas() {
        const link = action('atlas'),
          note = $('atlas-note');
        if (disposed || link.disabled || mode >= 2) return false;
        const file = S.AtlasData.RENAL_DATA;
        if (typeof file === 'string' || file.complete) return true;
        link.disabled = true;
        show(note, true);
        note.textContent = t('신장 내부 표본을 준비하고 있습니다.', 'Loading the separate kidney specimen.');
        try {
          if (navigator.onLine && (await file.refine())) return !disposed && mode < 2;
        } catch {
          // Stay in the lab when the independent atlas stream fails.
        } finally {
          link.disabled = false;
        }
        if (!disposed)
          note.textContent = t(
            '신장 내부 표본을 받으려면 연결 후 다시 눌러 주세요. 현재 실험은 계속할 수 있습니다.',
            'Reconnect and select the kidney specimen again. This experiment is still available.',
          );
        return false;
      },
      minute: () => minute,
      trial: () =>
        source === 2 && tab === 0
          ? { events: run.events, pinned: null, trialMinute: minute, waterSpan: run.n, signal: 'retained' }
          : null,
      records: () => ({
        blob: new Blob([W.records()], { type: 'text/csv;charset=utf-8' }),
        name: 'water-study-collections.csv',
      }),
      dispose() {
        disposed = true;
        local.abort();
        cancelAnimationFrame(frame);
        scene.dispose();
      },
    };
  }
  S.WaterLab = Object.freeze({ create, markup });
})(globalThis);
