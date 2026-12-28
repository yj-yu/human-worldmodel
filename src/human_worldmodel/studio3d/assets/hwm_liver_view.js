/* One movable liver section. The human assay, hypothetical location fit,
 * microscope time and meal ledger intentionally have distinct controls. */
(function (S) {
  'use strict';
  const {
    WorldView: { btn, icon, research },
    Liver: L,
    LiverMesh: M,
    LiverScope: Q,
    LiverRender: R,
    LiverLens: E,
    LiverZoom: Z,
    GlycogenPanel: G,
    GlucanView: A,
    Math: { clamp },
  } = S;
  const { min, max, abs } = Math;
  const { data, modes, keys } = L;
  const names = {
    lobule: ['간소엽', 'Lobule'],
    vessels: ['혈관망', 'Vessels'],
    sinusoid: ['굴모세혈관', 'Sinusoid'],
    cell: ['간세포', 'Cell'],
    glycogen: ['글리코겐 과립', 'Glycogen granule'],
    chain: ['포도당 사슬', 'Glucose chains'],
    lens: ['연속 확대', 'Continuous zoom'],
  };
  const panels = {
    map: ['단백질', 'Proteins'],
    position: ['위치 추정', 'Position'],
    meal: ['식후 유입', 'Meal flux'],
    glycogen: ['당 저장', 'Glycogen'],
  };
  const active = (st) => st.studyMode === 'liver';
  const prefix = '#world/liver';
  const routes = [
    ...L.routes,
    prefix + '/zoom',
    prefix + '/atoms',
    prefix + '/meal',
    prefix + '/position',
    prefix + '/body',
    prefix + '/cell/glycogen',
    prefix + '/glycogen/chain',
    ...modes.slice(2, 4).flatMap((k) => keys.map((p) => prefix + '/' + k + '/' + p)),
  ];
  function link(st) {
    const c = st.liverPlayback;
    const mode = st.liverMode || 'lobule';
    if (mode === 'atoms') return prefix + '/atoms';
    if (mode === 'lens') return prefix + '/zoom';
    if (mode === 'glycogen') return prefix + '/glycogen' + (c?.glycogen?.branch ? '/chain' : '');
    if (mode === 'cell' && c?.tab === 'glycogen') return prefix + '/cell/glycogen';
    if (mode === 'lobule' && c?.tab && c.tab !== 'map') return prefix + '/' + c.tab;
    return prefix + (mode === 'lobule' ? '' : '/' + mode) + (c?.marker >= 0 ? '/' + keys[c.marker] : '');
  }
  const fmt = (v, n = 2) => (Number.isFinite(v) ? v.toFixed(n) : '—');
  const sign = (v, n = 2) => (v > 0 ? '+' : '') + fmt(v, n).replace('-', '−');
  const zoneText = (i) => fmt(i / 5, 1) + '–' + fmt((i + 1) / 5, 1);
  const proteinRGB = (m) => 'rgb(' + R.spatial(m).map(Math.round).join(',') + ')';
  const button = (k, label, html = '', cls = '') => btn('hv-' + k, label, html, cls);
  const tool = (k, label, symbol) => button(k, label, icon(symbol, 16), 'whv-tool');
  const pressed = (node, b) => {
    const value = String(!!b);
    if (node.getAttribute('aria-pressed') !== value) node.setAttribute('aria-pressed', value);
  };
  const put = (node, text) => {
    if (node.textContent !== text) node.textContent = text;
  };
  const tip = (node, text) => {
    node.title = text;
    node.setAttribute('aria-label', text);
  };
  function options() {
    return data.panel.map((name, i) => `<option value="${i}">${name}</option>`).join('');
  }
  function markup(t) {
    const lens = Z.markup(t, button, icon);
    const short = ['간소엽', '혈관', '굴모세혈관', '간세포', '과립'];
    return `<section id="w-liver" hidden aria-label="${t('간의 미세구조', 'Liver microanatomy')}">
     <div id="whv-top">
       ${lens.entry}${lens.choices}
       <div id="whv-scales" role="group" aria-label="${t('확대 단계', 'Scale')}">${modes.map((k, i) => button(k, t(...names[k]), '<i>0' + (i + 1) + '</i>' + t(short[i], k === 'glycogen' ? 'Granule' : names[k][1]))).join('')}</div>
       ${tool('home', t('시점 초기화', 'Reset camera'), 'focus')}
       ${tool('png', t('고해상도 단면 이미지 저장', 'Save high-resolution section'), 'film')}
       ${tool('close', t('전신으로 돌아가기', 'Return to the body'), 'close')}
     </div>
     <div id="whv-field">
       <div id="whv-scene"></div>
       <canvas id="whv-marks" aria-hidden="true"></canvas>
       <div id="whv-strip" role="group" aria-label="${t('보이는 층', 'Visible layers')}">
         ${lens.sweep}
         ${button('atoms', t('4J3W의 포도당 결합과 전자밀도', 'Glucose links and electron density in 4J3W'), t('원자', 'Atoms'))}
         ${button('blood', t('혈관과 혈류', 'Vessels and blood'), '<i></i>' + t('혈관', 'Blood'))}
         ${button('bile', t('담관과 담세관', 'Bile ducts and canaliculi'), '<i></i>' + t('담즙', 'Bile'))}
         ${button('section', t('단면 열기', 'Open cutaway'), t('단면', 'Cut'))}
         ${button('traces', t('이동 방향 표식', 'Direction markers'), t('표식', 'Traces'))}
         ${button('distance', t('표면의 두 점 사이 직선거리 측정', 'Measure between two sites'), t('거리', 'Ruler'))}
         ${button('branch', t('β 입자 속 사슬', 'Chains inside a β particle'), '<span></span>')}
         ${button('spread', t('입자를 벌려 보기', 'Separate subunits'), t('분리', 'Separate'))}
         ${tool('labels', t('구조 이름', 'Labels'), 'tag')}
       </div>
       <div id="whv-key" aria-hidden="true"><span></span><b></b></div>
       <div id="whv-caption"><span></span><strong></strong></div>
       <div id="whv-base">
         <div id="whv-bar"></div>
         ${lens.rail}
         <div id="whv-direction"></div>
         ${button('next', t('다음 확대 단계', 'Next scale'), '<span></span>' + icon('right', 13))}
       </div>
     </div>
     <div id="whv-dock">
       ${button('play', t('혈류 재생', 'Animate flow'))}
       <select id="whv-speed" aria-label="${t('기준 혈류 속도의 배율', 'Blood velocity playback factor')}">
         ${[100, 40, 10, 1].map((n) => `<option value="${n}">${n === 1 ? '1×' : '1/' + n + '×'}</option>`).join('')}
       </select>
       <select id="whv-protein" aria-label="${t('조직 색과 단백질 분포', 'Tissue color or protein map')}"><option value="-1">${t('조직색', 'Tissue')}</option>${options()}</select>
       ${button('toPeak', t('저장 변화가 가장 클 때', 'Peak glycogen change'), t('최대', 'Peak'))}
       <div id="whv-chart">
          <svg viewBox="0 0 480 48" preserveAspectRatio="none" aria-hidden="true"><path/><path/></svg>
          <i></i>
          <input id="whv-seek" type="range" min="0" step="1" aria-label="${t('인체 시각과 전신 유입 속도', 'Body time and appearance rate')}">
       </div>
       <span id="whv-now"><time></time><b></b></span>
       ${button('read', t('수치와 연구 결과 보기', 'Inspect numerical results'), icon('chart', 15) + '<span>' + t('수치', 'Data') + '</span>')}
     </div>
     ${A.markup(t, button)}
   </section>`;
  }
  function boardMarkup(t) {
    const row = (id, a, b) => `<div class="whv-row"><span>${t(a, b)}</span><b id="whv-${id}"></b></div>`;
    return `<header><div><strong>${t('간소엽', 'Liver lobule')}</strong><span id="whv-kicker"></span></div>
      ${button('csv', t('현재 표를 CSV로 저장', 'Download this table as CSV'), 'CSV ' + icon('down', 12))}</header>
   <div id="whv-tabs" role="group" aria-label="${t('살펴볼 값', 'Data to inspect')}">
     ${Object.entries(panels)
       .map(([k, v]) => button('tab-' + k, t(...v)))
       .join('')}
   </div>
   <div id="whv-spatial">
     <div class="whv-row"><strong>${t('단백질 분포', 'Protein profile')}</strong>
        <select id="whv-gene" aria-label="${t('관측 단백질', 'Observed protein')}">${options()}</select>
     </div>
     <div id="whv-proteinName"></div>
     <div id="whv-bins" role="group" aria-label="${t('구간별 상대량을 log₂로 표시', 'Relative level by position in log₂')}">
       ${data.bins.map((_, i) => button('zone-' + i, 'S ' + zoneText(i), '<i><b></b></i><strong></strong><small>' + zoneText(i) + '</small>')).join('')}
     </div>
     <div class="whv-axis"><span>${t('중심정맥', 'Central vein')}</span><span>S</span><span>${t('문맥', 'Portal vein')}</span></div>
     <div class="whv-row" id="whv-line"><b id="whv-range"></b>${button('color', t('선택한 단백질을 3D에 표시', 'Show this protein in 3D'), '<span></span>')}</div>
   </div>
   <div id="whv-map">
     <article class="whv-box">
       <div class="whv-row"><strong id="whv-proteinLabel"></strong><span>log₂</span></div>
       <div id="whv-level"></div>
       ${row('n', '검출된 표본', 'Detected in')}
       ${row('sd', '사람 간 표준편차', 'SD across people')}
     </article>
     <p>${t('같은 사람의 다른 세포를 기준으로 한 상대량입니다. 구간별로 사람마다 평균을 낸 다음 같은 비중으로 합쳤습니다.', 'Each value is relative to other cells from the same person. Within each interval all measured people carry equal weight.')}</p>
     <div id="whv-gradient"><i></i><div class="whv-axis"><span>−2.5</span><span>0</span><span>+2.5</span></div></div>
     <p id="whv-pick"></p>
     <details><summary>${t('측정과 모형의 경계', 'What was measured')}</summary>
       <p>${t('대조 조직 14명의 간세포 509개에서 측정한 결과입니다. 3D 표면의 2,029개 세포는 관측 구간의 평균을 입힌 모형입니다.', 'The assay covers 509 hepatocytes from 14 people with control tissue. Each of the 2,029 schematic cells carries its interval mean.')}</p>
       <p>${t('S는 두 혈관 사이의 상대 위치입니다. 모형에서는 중심축까지 거리를 중심축과 가장 가까운 문맥 축까지 거리의 합으로 나눕니다.', 'S indicates position. The model divides the distance to the central axis by the sum of that distance and the distance to the nearest portal axis.')}</p>
       <p>${t('전체 단백질의 세포 내 log₂ 중앙값을 먼저 뺐습니다. 색은 ±2.5에서 포화되며 농도나 효소 활성은 알 수 없습니다.', 'Values first subtract the within-cell median log₂ intensity across the assay. Color saturates at ±2.5. Concentration and enzyme activity remain unknown.')}</p>
     </details>
   </div>
   <div id="whv-position" hidden>
     <article class="whv-box">
       <strong>${t('한 사람씩 제외한 검증', 'Held-out people')}</strong>
       ${row('obs', '구간 평균 S', 'Image mean S')}
       ${row('pred', '예측 평균 S', 'Predicted mean S')}
       ${row('error', '구간 평균 절대오차', 'Interval MAE')}
     </article>
     <p>${t('14명 중 12명에서 본인의 다른 세포를 참고하면 오차가 줄었습니다. 양 끝 구간은 중앙 쪽으로 예측이 치우쳤습니다.', 'Using other cells from the same person reduced error in 12 of 14 people. Estimates at both ends tend toward the middle.')}</p>
     <div class="whv-row"><strong>${t('참조 세포 구성', 'Reference cells')}</strong>
       <select id="whv-ref" aria-label="${t('비교할 참조 세포', 'Reference sample')}">
         <option value="all">${t('가능한 전체', 'All available')}</option>
         ${['2', '4', '8', '16', '32'].map((n) => `<option value="${n}">${n === '32' ? t('최대 32개', 'Up to 32') : t('무작위 ' + n + '개', n + ' random')}</option>`).join('')}
         <option value="central">${t('중심 쪽 8개', '8 central')}</option>
         <option value="portal">${t('문맥 쪽 8개', '8 portal')}</option>
       </select></div>
     ${row('shared', '공통 모델 전체 MAE', 'Shared model MAE')}
     ${row('local', '개인 참조 전체 MAE', 'Local model MAE')}
     <p id="whv-bias"></p>
     <div class="whv-divider"></div>
     <div class="whv-row"><strong>${t('가상 입력 · 추정 S', 'Trial input · estimated S')}</strong>${button('reset', t('구간 평균으로 복원', 'Reset to interval means'), t('복원', 'Reset'))}</div>
     <div id="whv-estimate"></div>
     <div id="whv-track"><i></i><b></b></div>
     <div class="whv-axis"><span>0</span><span>1</span></div>
     <p>${t('전체 14명으로 다시 적합한 식에 상대량(log₂)을 넣습니다. 가상 입력은 위의 검증 수치나 인체 상태를 바꾸지 않습니다.', 'Edit log₂ values for a model refitted on all 14 people. This trial leaves validation scores and body state unchanged.')}</p>
     ${data.panel.map((k, i) => `<label class="whv-adjust"><span>${k}</span><input type="range" min="-4" max="4" step=".01" id="whv-weight${i}"><output for="whv-weight${i}" id="whv-input${i}"></output></label>`).join('')}
   </div>
   <div id="whv-meal" hidden>
     <article class="whv-box">
       <div class="whv-row"><strong>${t('전신 유입 속도', 'Systemic appearance')}</strong><time id="whv-at"></time></div>
       <div id="whv-rate"></div>
       ${row('interval', '직전 1분 유입량', 'Over the last minute')}
       ${row('glycemia', '모의 혈당', 'Simulated glucose')}
     </article>
     <div class="whv-row whv-jumps">${button('peak', t('유입 속도가 가장 높은 시각', 'Time of peak appearance'), '<span></span>')}${button('return', t('이전 시각', 'Return'), t('이전 시각', 'Return'))}</div>
     <div class="whv-row"><strong>${t('섭취한 탄수화물', 'Carbohydrate eaten')}</strong><b id="whv-consumed"></b></div>
     <div id="whv-mass" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
     <div id="whv-ledger">
      ${row('stomach', '위에 남은 양', 'In stomach')}
      ${row('bowel', '소장에 남은 양', 'In small intestine')}
      ${row('systemic', '전신 유입 누적', 'Systemic, cumulative')}
      ${row('other', '흡수 후 미배정', 'Absorbed, unassigned')}
     </div>
     ${row('absorbed', '흡수 누적', 'Absorbed, cumulative')}
     <p id="whv-caution"></p>
     <p>${t('흡수량의 80%가 전신에 도달한다고 가정합니다. 나머지 20% 중 얼마가 간에 저장됐는지는 이 모형으로 알 수 없습니다.', 'The model sends 80% of absorbed carbohydrate into circulation. The share of the remaining 20% stored in the liver is unknown.')}</p>
     <div class="whv-row whv-jumps">${btn('ol-open', t('식사 표식', 'Meal tracer'))}${btn('tu-open', t('세뇨관', 'Renal tubule'))}${btn('vo-open', t('배뇨', 'Voiding'))}</div>
   </div>
   <div id="whv-zoomHint" hidden>
     <strong id="whv-zoomSite"></strong>
     <p>${t('간소엽에서 세포를 누르세요. 안으로를 누르거나 시야 폭을 밀어 같은 위치를 따라갑니다.', 'Choose a cell in the lobule. Press Inward or drag the field width to follow it.')}</p>
     <p>${t('같은 세포 단면을 선택한 위치에 놓은 모식도입니다. 사슬에 접근하면 주변 입자를 벌립니다. 금색은 간 전체의 추정 농도 변화를 표시합니다.', 'This schematic places the same cell cutaway at your chosen site. Nearby particles move apart as you approach the chains. Gold shows the estimated liver-wide change.')}</p>
     <p>${t('마지막 분기점을 누르거나 원자를 선택하면 보리 효소에 결합한 당의 결정 구조가 열립니다.', 'Select the final branch or Atoms to open a separate crystal structure of sugars bound to a barley enzyme.')}</p>
   </div>
   ${G.markup(t, button)}
   <div id="whv-evidence"></div>
   <div id="whv-cellStudy">${research(t, 'liver')}</div>
   <div id="whv-storageStudy" hidden>${research(t, 'glycogen')}</div>
   <details><summary>${t('모든 축척과 근거', 'Scales and sources')}</summary>
    <p>${t('굴모세혈관 지름 8.8 µm · 간격 22.6 µm · 적혈구 0.97 mm/s. 11명에서 측정한 평균을 썼습니다.', 'Mean sinusoid diameter 8.8 µm, spacing 22.6 µm and red cell velocity 0.97 mm/s in 11 donors.')}</p>
    <p>${t('간소엽 반지름은 17개에서 측정한 중앙값 595 µm입니다. 담즙은 방향만 표시합니다. 재생 속도는 인체 시계와 독립적입니다.', 'Median radius 595 µm in 17 lobules. Bile markers show direction only. Playback runs independently of the body clock.')}</p>
    <p>${t('표본마다 측정 대상과 조건이 다릅니다. 이 모식도는 개인의 병리나 영양 상태를 판정할 수 없습니다.', 'The measurements come from separate samples and protocols. This schematic cannot assess an individual’s pathology or nutrition.')}</p>
    <div id="whv-refs">${[
      ['Weiss · 2026', data.source],
      ['Puhl · 2003', '10.1097/01.tp.0000056634.18191.1a'],
      ['Fabyan · 2026', '10.1126/sciadv.adz2299'],
      ['Ludvik · 1995', '10.1172/jci117913'],
      ['Petersen · 2001', '10.1053/meta.2001.22561'],
      ['Taylor · 1996', '10.1172/jci118379'],
      ['Deng · 2016', '10.1371/journal.pone.0150540'],
      ['Rousset · 2023', '10.1371/journal.pcbi.1010694'],
    ]
      .map(([title, doi]) => `<div><b>${title}</b><br>DOI ${doi}</div>`)
      .join('')}</div>
   </details>`;
  }

  function create(host, st, actions, redraw) {
    const { t, at } = st.l;
    const root = host.querySelector('#w-liver'),
      board = host.querySelector('#w-liverBoard');
    board.innerHTML = boardMarkup(t) + A.boardMarkup(t, button);
    const collect = (s) => [...root.querySelectorAll(s), ...board.querySelectorAll(s)];
    const u = Object.fromEntries(collect('[id^=whv-]').map((node) => [node.id.slice(4), node]));
    const buttons = Object.fromEntries(
      collect('[data-w^=hv-]').map((node) => [node.dataset.w.slice(3), node]),
    );
    const defaults = () => ({
      time: 0.041,
      speed: 40,
      vessels: true,
      bile: true,
      markers: true,
      section: true,
      tab: 'map',
      zone: 2,
      marker: -1,
      gene: 0,
      sites: [],
      measure: false,
      focus: false,
      values: L.profile(2),
      ref: 'all',
      glycogen: { ...G.defaults(), ...st.glycogenProbe },
      previous: null,
      original: false,
    });
    let c = st.liverPlayback || defaults(),
      run,
      book,
      storage,
      film,
      cam,
      display;
    let head = 0,
      foot = 0,
      frameCount = 0;
    let lastScene = '',
      lastLabel = '',
      lastText = '';
    const mode = () => st.liverMode,
      overview = () => Q.isMap(mode());
    const time = (m) => at(run.start, m);
    const panel = G.create(t, u, buttons, time, actions);
    const lens = () => mode() === 'lens';
    const atoms = () => mode() === 'atoms';
    const optical = Z.create(st, t, u, buttons, icon, put, tip, pressed);
    const nano = () => mode() === 'glycogen' || lens();
    const stored = () => c.tab === 'glycogen';
    const displayMode = () => (mode() === 'glycogen' && c.glycogen.branch ? 'chain' : mode());
    const nextMode = () => (nano() ? 'cell' : modes[(modes.indexOf(mode()) + 1) % modes.length]);
    const scaleName = (unit) =>
      lens() ? Z.length(unit) : String(Number(unit.toPrecision(3))) + (nano() ? ' nm' : ' µm');
    let drawStorage = false;
    const invalidate = () => {
      lastScene = lastLabel = lastText = '';
    };
    const save = (blob, name) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    };
    const crystal = A.create(st, t, u, buttons, put, pressed, save, actions);
    function enterCrystal() {
      if (atoms()) return;
      actions.play(false);
      c.anchor = { mode: mode(), view: { ...st.view }, labels: st.labels };
      c.crystal = A.defaults();
      st.liverPlayback = c;
      st.liverMode = 'atoms';
      st.labels = true;
      crystal.fit();
      cam = null;
      invalidate();
      actions.layersChanged();
    }
    function leaveCrystal() {
      if (!atoms()) return;
      st.motion = false;
      st.liverMode = c.anchor.mode;
      st.view = { ...c.anchor.view };
      st.labels = c.anchor.labels;
      st.pan = false;
      c.anchor = c.crystal = null;
      crystal.dispose();
      cam = null;
      invalidate();
      actions.layersChanged();
    }
    function measureText() {
      const r = Q.span(c.sites);
      if (!r)
        return c.sites.length
          ? t('두 번째 세포 선택', 'Select a second cell')
          : t('표면의 두 세포 선택', 'Pick two cells on the surface');
      return fmt(r.distance, 1) + ' µm  ·  ΔS ' + sign(r.delta);
    }
    function pickText() {
      if (c.measure) return measureText();
      if (!c.sites.length)
        return t(
          '표면을 누르면 해당 구간의 관측값을 볼 수 있습니다.',
          'Pick a surface site to inspect its interval.',
        );
      const s = M.surface()[c.sites.at(-1)].s;
      return t('선택한 모형 위치', 'Selected model position') + '  S ' + fmt(s, 3);
    }
    function describeBins() {
      const i = c.gene;
      const gene = data.panel[i];
      const obs = L.abundance(c.zone, i);
      put(u.proteinName, t(...L.names[i]));
      put(u.range, 'S ' + zoneText(c.zone));
      u.gene.value = String(i);
      pressed(buttons.color, c.marker >= 0);
      put(
        buttons.color.firstChild,
        c.marker === -1 ? t('3D에 표시', 'Map to 3D') : t('조직색으로', 'Tissue color'),
      );
      for (const [j, b] of data.bins.entries()) {
        const bar = buttons['zone-' + j];
        const mean = L.abundance(j, i)?.mean;
        const tone = Number.isFinite(mean) ? proteinRGB(mean) : '#898da2';
        const stem = bar.querySelector('b');
        const text = sign(mean, 2);
        pressed(bar, j === c.zone);
        tip(bar, 'S ' + zoneText(j) + ' · ' + gene + ' ' + text + ' log₂');
        const size = Number.isFinite(mean) ? clamp(abs(mean) * 18.5, 1, 48) : 0;
        stem.style.cssText = `background:${tone};top:${mean > 0 ? 50 - size : 50}%;height:${size}%`;
        put(bar.querySelector('strong'), text);
        bar.querySelector('strong').style.color = tone;
      }
      put(u.proteinLabel, gene);
      put(u.level, sign(obs?.mean));
      u.level.style.color = obs ? proteinRGB(obs.mean) : '#c7c8d1';
      put(
        u.n,
        obs ? t(obs.n + '명 · ' + obs.cells + '개 세포', obs.n + ' people · ' + obs.cells + ' cells') : '—',
      );
      put(u.sd, fmt(obs?.sd));
      put(
        u.pick,
        overview()
          ? pickText()
          : t('선택한 구간을 확대한 모식도입니다.', 'Schematic detail for the selected interval.'),
      );
    }
    function describeFit() {
      const b = data.bins[c.zone];
      const trial = L.estimate(c.values);
      const reference = data.context[c.ref];
      put(u.obs, fmt(b.observed.mean, 3));
      put(u.pred, fmt(b.estimates.local.mean, 3));
      put(u.error, fmt(b.estimates.local.mae, 3));
      u.ref.value = c.ref;
      put(u.shared, fmt(data.scores.shared.mae, 3));
      put(u.local, fmt(reference?.local ?? data.scores.local.mae, 3));
      const bias = reference?.local_bias ?? data.scores.local.bias;
      put(
        u.bias,
        c.ref === 'central' || c.ref === 'portal'
          ? t(
              '영상 위치로 치우침을 만든 실험입니다. 평균 편향 ',
              'Selection stress test using image positions. Mean bias ',
            ) + sign(bias, 3)
          : c.ref === '32'
            ? t('사람별 21~32개를 사용했습니다.', 'Between 21 and 32 cells per person.')
            : t(
                '전체 MAE는 14명의 평균 절대오차입니다. 위 구간 수치는 모든 참조 세포를 사용합니다.',
                'MAE averages absolute errors across 14 people. The interval above uses all available references.',
              ),
      );
      put(
        u.estimate,
        'S ' + fmt(trial.value, 3) + (trial.value !== trial.raw ? t(' · 경계값', ' · clipped') : ''),
      );
      u.track.children[0].style.left = 100 * b.observed.mean + '%';
      u.track.children[1].style.left = 100 * trial.value + '%';
      u.track.title = t(
        '흰 선은 영상 평균, 노란 점은 가상 입력',
        'White line for image mean, gold point for trial',
      );
      for (const [j, x] of c.values.entries()) {
        const input = u['weight' + j];
        input.disabled = x === null;
        input.value = String(x ?? 0);
        put(u['input' + j], sign(x));
      }
    }
    function chart() {
      drawStorage = stored();
      const peak = max(1e-8, drawStorage ? storage.value[storage.peak] : book.peak.rate);
      const d = book.curve
        .map(
          (r, i) =>
            (i ? 'L' : 'M') +
            fmt((i / max(run.n, 1)) * 480, 2) +
            ' ' +
            fmt(45 - (42 * (drawStorage ? storage.value[i] : r.rate)) / peak, 2),
        )
        .join('');
      const curves = u.chart.querySelectorAll('path');
      curves[0].setAttribute('d', d + 'L480 48H0Z');
      curves[1].setAttribute('d', d);
      u.seek.max = run.n;
      u.seek.setAttribute(
        'aria-label',
        drawStorage
          ? t('인체 시각과 간 글리코겐 변화', 'Body time and liver glycogen change')
          : t('인체 시각과 전신 유입 속도', 'Body time and appearance rate'),
      );
      u.chart.dataset.storage = String(drawStorage);
    }
    function describeMeal(row) {
      put(u.at, time(row.minute));
      put(u.rate, fmt(row.rate, 3) + ' g/min');
      put(u.interval, fmt(row.interval, 3) + ' g');
      put(u.glycemia, fmt(row.glucose, 1) + ' mg/dL');
      put(
        buttons.peak.firstChild,
        book.peak.rate > 0
          ? t('최대 유입 ', 'Peak ') + time(book.peak.minute)
          : t('식사 기록 없음', 'No meals'),
      );
      buttons.peak.disabled = book.peak.rate <= 0;
      buttons.return.disabled = c.previous === null;
      for (const k of ['consumed', 'stomach', 'bowel', 'systemic', 'other', 'absorbed'])
        put(u[k], fmt(row[k], 2) + ' g');
      for (const [j, k] of ['stomach', 'bowel', 'systemic', 'other'].entries()) {
        u.mass.children[j].style.width =
          row.consumed > 0 ? clamp((row[k] / row.consumed) * 100, 0, 100) + '%' : '0%';
      }
      const beyond = S.TractView.beyondMeals(run, row.minute);
      u.caution.hidden = !beyond;
      if (beyond)
        put(
          u.caution,
          t(
            '한 끼 160 g 초과로 혈당과 요당은 실험 범위 밖의 추정치입니다.',
            'Over 160 g in a single meal. Blood and urine glucose are extrapolated.',
          ),
        );
    }
    function describe() {
      const row = book.curve[st.minute];
      for (const k of modes) pressed(buttons[k], k === mode());
      for (const k in panels) {
        pressed(buttons['tab-' + k], k === c.tab);
        u[k].hidden = k !== c.tab;
      }
      const signal = storage.read(st.minute);
      const molecular = nano(),
        storageTab = stored();
      u.spatial.hidden = c.tab === 'meal' || storageTab;
      u.cellStudy.hidden = storageTab;
      u.storageStudy.hidden = !storageTab;
      put(
        u.kicker,
        storageTab
          ? c.glycogen.source === 'day'
            ? t('가상 변화량', 'Simulated change')
            : t('연구 비교', 'Study comparison')
          : c.tab === 'meal'
            ? t('오늘의 모형', 'Simulated day')
            : t('14명 · 509개 세포', '14 people · 509 cells'),
      );
      tip(
        buttons.csv,
        storageTab
          ? c.glycogen.source === 'day'
            ? t('글리코겐 분 단위 모형 CSV', 'Glycogen trajectory CSV')
            : t('두 연구의 측정값과 예측 CSV', 'Observed and predicted group data CSV')
          : c.tab === 'meal'
            ? t('분 단위 유입량 CSV', 'Minute ledger CSV')
            : t('구간별 측정과 검증 결과 CSV', 'Interval assay and validation results CSV'),
      );
      if (!u.spatial.hidden) describeBins();
      if (storageTab) panel.describe(c, st.minute);
      if (c.tab === 'position') describeFit();
      if (c.tab === 'meal') describeMeal(row);
      u.speed.value = c.speed;
      u.protein.value = c.marker;
      u.seek.value = row.minute;
      const stamp = time(row.minute),
        value = storageTab ? G.stamp(signal) : fmt(row.glucose, 1) + ' mg/dL';
      put(u.now.firstChild, stamp);
      put(u.now.lastChild, value);
      u.now.title = stamp + ' · ' + value;
      const description =
        stamp +
        ' · ' +
        (storageTab
          ? t('글리코겐 ', 'Glycogen ') + value
          : t('전신 유입 ', 'Systemic ') + fmt(row.rate, 3) + ' g/min');
      u.seek.setAttribute('aria-valuetext', description);
      u.seek.title = description;
      u.chart.querySelector('i').style.left = clamp((100 * row.minute) / max(run.n, 1), 0, 100) + '%';
      const wide = overview(),
        plain = mode() === 'lobule',
        vessels = mode() === 'vessels';
      root.dataset.scale = mode();
      root.dataset.nano = String(molecular);
      root.dataset.storage = String(storageTab);
      buttons.blood.hidden = vessels || molecular;
      buttons.bile.hidden = buttons.traces.hidden = molecular;
      buttons.atoms.hidden = !molecular;
      buttons.branch.hidden = !molecular || lens();
      buttons.spread.hidden = !molecular || lens() || c.glycogen.branch;
      u.speed.hidden = molecular;
      u.protein.hidden = storageTab;
      buttons.toPeak.hidden = !storageTab;
      buttons.toPeak.disabled = storage.value[storage.peak] <= 0;
      const particleName = c.glycogen.branch ? t('α 입자', 'α particle') : t('β 사슬', 'β chains');
      put(buttons.branch.querySelector('span'), particleName);
      tip(
        buttons.branch,
        c.glycogen.branch
          ? t('α 입자 묶음으로', 'Return to α particle')
          : t('β 입자 속 사슬', 'Chains inside a β particle'),
      );
      const playing = molecular ? st.playing && st.minute < run.n : st.motion;
      buttons.section.hidden = wide;
      optical.config(c, lens());
      u.zoomHint.hidden = !lens();
      if (lens())
        put(u.zoomSite, t('연속 확대 · 간세포 #', 'Continuous zoom · cell #') + (E.site(st.view) + 1));
      buttons.distance.hidden = !plain;
      for (const [k, v] of Object.entries({
        blood: c.vessels,
        bile: c.bile,
        section: c.section,
        traces: c.markers,
        distance: c.measure,
        labels: st.labels,
        play: playing,
        spread: c.glycogen.spread,
      }))
        pressed(buttons[k], v);
      const name = playing ? t('정지', 'Pause') : molecular ? t('시간', 'Time') : t('흐름', 'Flow');
      if (buttons.play.textContent !== name)
        buttons.play.innerHTML = icon(playing ? 'pause' : 'play', 15) + '<span>' + name + '</span>';
      tip(
        buttons.play,
        molecular
          ? playing
            ? t('시간 정지', 'Pause timeline')
            : t('시간 재생', 'Play timeline')
          : st.motion
            ? t('혈류 정지', 'Pause flow')
            : t('혈류 재생', 'Animate flow'),
      );
      const next = nextMode();
      put(buttons.next.querySelector('span'), t(...names[next]));
      tip(buttons.next, t(...names[next]));
      const displayS = c.sites.length ? M.surface()[c.sites.at(-1)].s : null;
      const showBand = !vessels && (c.marker >= 0 || (!wide && c.focus));
      const stampS = displayS === null ? 'S ' + zoneText(c.zone) : 'S ' + fmt(displayS, 2);
      u.key.hidden = !showBand || c.measure;
      const level = L.abundance(c.zone, c.gene);
      put(
        u.key.firstChild,
        c.marker < 0
          ? t('모형 위치', 'Model position')
          : data.panel[c.gene] + ' ' + sign(level?.mean) + ' log₂',
      );
      put(u.key.lastChild, stampS);
      u.key.firstChild.style.color = c.marker >= 0 && level ? proteinRGB(level.mean) : '#ebf5fc';
      if (storageTab) {
        u.key.hidden = false;
        const extrapolated = signal.large || signal.small || signal.meals > 1 || signal.early || signal.late;
        put(
          u.key.firstChild,
          extrapolated ? t('모형 · 범위 밖', 'Extrapolation') : t('모형 · 글리코겐 Δ', 'Glycogen Δ · model'),
        );
        put(u.key.lastChild, value);
        u.key.firstChild.style.color = extrapolated ? '#ffbe9b' : '#d7e9ef';
      }
      u.caption.hidden = !c.measure;
      put(u.caption.firstChild, t('모형 직선거리', 'Model distance'));
      put(u.caption.lastChild, measureText());
      const routes = [];
      if (c.vessels || vessels)
        routes.push(
          wide ? t('혈액 → 중심정맥', 'Blood → central vein') : t('혈액 → 중심부', 'Blood → central'),
        );
      if (c.bile) routes.push(t('담즙 → 담관', 'Bile → duct'));
      put(
        u.direction,
        molecular
          ? c.glycogen.branch
            ? t('β 입자 · 가지 구조', 'β particle · branches')
            : c.glycogen.spread
              ? t('β 입자 분리', 'Separated β particles')
              : t('α 입자 · 금색은 모형 변화량', 'α particle · gold maps Δ')
          : routes.join('    ·    '),
      );
      put(
        u.evidence,
        t(
          '모식도 · 의학적 판단에 사용할 수 없습니다.',
          'Schematic for exploration. No clinical interpretation.',
        ),
      );
    }

    // The same view, clock and primitive list drive GL, CPU and PNG output.
    function fit() {
      if (atoms()) return crystal.fit();
      st.view = { ...S.Body.initialView(), ...R.initial(displayMode()) };
      if (lens()) optical.fit(c);
      if (displayMode() === 'glycogen' && c.glycogen.spread) st.view.zoom = 1 / 1.32;
      st.pan = false;
      st.focus = -1;
      st.part = null;
      invalidate();
    }
    function go(k) {
      if (!modes.includes(k) && k !== 'lens') return;
      if (atoms()) leaveCrystal();
      if (k !== mode()) {
        c.section = true;
        c.measure = false;
        if (c.sites.length > 1) c.sites = c.sites.slice(-1);
        if (mode() === 'lobule' && c.marker >= 0 && c.saved) {
          Object.assign(c, c.saved);
          c.saved = null;
        }
      }
      st.motion = false;
      st.liverMode = k;
      if (k === 'lens') {
        c.tab = 'glycogen';
        c.marker = -1;
        c.section = true;
      } else if (k === 'glycogen') {
        c.tab = 'glycogen';
        c.marker = -1;
        c.section = c.glycogen.branch;
      } else if (stored() && k !== 'cell') c.tab = 'map';
      if (k === 'lobule' && c.marker >= 0 && !c.saved) {
        c.saved = { vessels: c.vessels, bile: c.bile };
        c.vessels = c.bile = false;
      }
      fit();
      st.liverPlayback = c;
      actions.layersChanged();
    }
    function pan(dx, dy) {
      if (!cam) return;
      const v = st.view,
        bound = 0.665 * cam.span;
      v.x = clamp(v.x + dx / cam.scale, -bound, bound);
      v.y = clamp(v.y - dy / cam.scale, -bound, bound);
    }
    function zoom(factor, x, y) {
      if (!cam) return;
      if (lens()) return optical.zoom(factor);
      const v = st.view,
        k = clamp(v.zoom * factor, 0.54, overview() ? 5.8 : 4.5) / v.zoom;
      const cx = cam.w * 0.5,
        cy = head + cam.h * 0.5;
      pan(((x ?? cx) - cx) * (1 / k - 1), ((y ?? cy) - cy) * (1 / k - 1));
      v.zoom *= k;
    }
    function chooseZone(z, site = null) {
      c.zone = z;
      c.focus = true;
      c.values = L.profile(z);
      if (site === null) c.sites = [];
      else if (!c.measure || c.sites.length !== 1) c.sites = [site];
      else if (site !== c.sites[0]) c.sites.push(site);
    }
    function locate(x, y) {
      if (atoms()) return crystal.locate(x, y - head);
      if (!cam || (!overview() && !lens())) return;
      if (lens() && optical.here() > 16.9) {
        const fork = E.fork();
        const site = cam.project(E.front().map((v, i) => v + fork[i]));
        if (Math.hypot(x - site[0], y - head - site[1]) <= max(14, cam.scale * 0.27)) return enterCrystal();
      }
      const p = Q.nearest(cam, x, y - head);
      if (lens()) {
        if (p !== null) {
          st.motion = false;
          chooseZone(M.surface()[p].zone, p);
          st.view.site = p;
          st.view.x = st.view.y = 0;
        }
        return;
      }
      if (p === null) {
        if (!c.measure) {
          c.sites = [];
          c.focus = false;
        }
        return;
      }
      chooseZone(M.surface()[p].zone, p);
    }
    function chooseProtein(marker) {
      if (!Number.isInteger(marker) || marker < -1 || marker >= keys.length) return;
      if (marker < 0) {
        if (c.saved) Object.assign(c, c.saved);
        c.saved = null;
        c.marker = -1;
      } else {
        c.marker = c.gene = marker;
        if (c.tab === 'meal' || stored()) c.tab = 'map';
        if (mode() === 'vessels') go('lobule');
        if (mode() === 'lobule' && !c.saved) {
          c.saved = { vessels: c.vessels, bile: c.bile };
          c.vessels = c.bile = false;
          st.motion = false;
        }
      }
      actions.layersChanged();
    }
    function route(key) {
      if (!routes.includes('#world/' + key)) return false;
      const [, name, protein] = key.split('/');
      if (atoms()) leaveCrystal();
      if (name === 'atoms') {
        go('lens');
        optical.set(E.limit);
        enterCrystal();
        return true;
      }
      const k = name === 'zoom' ? 'lens' : modes.includes(name) ? name : 'lobule';
      const tab =
        name === 'glycogen' || protein === 'glycogen' || name === 'zoom'
          ? 'glycogen'
          : name === 'meal' || name === 'position'
            ? name
            : 'map';
      c.glycogen.branch = protein === 'chain';
      const mark = keys.indexOf(protein || name);
      chooseProtein(-1);
      c.tab = tab;
      go(k);
      if (mark >= 0) chooseProtein(mark);
      actions.layersChanged();
      return true;
    }
    function clock() {
      return {
        time: c.time,
        zone: c.zone,
        marker: c.marker,
        section: c.section,
        vessels: c.vessels,
        bile: c.bile,
        markers: c.markers,
        focus: c.focus,
        spread: nano() && !c.glycogen.branch && c.glycogen.spread,
        glycoTone: stored() && storage ? G.heat(storage.value[st.minute]) : null,
      };
    }
    function advance(dt) {
      if (atoms()) {
        if (dt > 0 && Number.isFinite(dt)) st.view.yaw = (st.view.yaw + dt * 0.48) % (2 * Math.PI);
        return false;
      }
      if (lens()) return optical.advance(dt);
      if (Number.isFinite(dt) && dt > 0) c.time += dt / c.speed;
      return false;
    }
    const resize = new ResizeObserver(() => {
      const node = atoms() ? u.aScene : u.scene;
      if (active(st) && (!cam || node.clientWidth !== cam.w || node.clientHeight !== cam.h)) redraw();
    });
    function tick(coarse) {
      const visible = active(st);
      root.hidden = board.hidden = !visible;
      if (!visible) return;
      st.liverPlayback = c;
      if (run !== st.result.current) {
        run = st.result.current;
        book = L.balance(run);
        c.previous = null;
        lastText = '';
        storage = null;
      }
      const newStorage = panel.update(run, c.glycogen);
      if (newStorage !== storage || drawStorage !== stored()) {
        storage = newStorage;
        if (storage.tuned) {
          const { tau, scale } = storage;
          if (tau !== st.glycogenProbe?.tau || scale !== st.glycogenProbe?.scale)
            st.glycogenProbe = { tau, scale };
        } else st.glycogenProbe = null;
        chart();
      }
      if (u.atomic.hidden === atoms()) {
        u.atomic.hidden = u.aBoard.hidden = !atoms();
        root.dataset.atoms = board.dataset.atoms = String(atoms());
        if (atoms()) resize.observe(u.aScene);
        else resize.unobserve(u.aScene);
      }
      if (atoms()) {
        const frame = crystal.tick(coarse);
        if (frame) {
          cam = frame.cam;
          head = frame.head;
          foot = root.clientHeight - head - cam.h;
          if (frame.changed) frameCount++;
        }
        return;
      }
      if (!film) {
        resize.observe(u.scene);
        film = R.create(u.scene, () => {
          invalidate();
          redraw();
        });
      }
      const v = st.view;
      const { time, ...staticState } = clock();
      const textKey = [
        mode(),
        st.minute,
        st.motion,
        st.labels,
        c.speed,
        c.tab,
        st.playing,
        ...Object.values(c.glycogen),
        c.ref,
        c.previous,
        c.gene,
        c.values,
        c.sites,
        c.measure,
        ...Object.values(staticState),
      ].join('/');
      if (textKey !== lastText) {
        describe();
        lastText = textKey;
      }
      const w = u.scene.clientWidth,
        h = u.scene.clientHeight;
      if (!w || !h) return;
      head = u.field.offsetTop;
      foot = root.clientHeight - head - h;
      const preview = !!(coarse || st.motion || (stored() && st.playing && st.minute < run.n));
      const common = [
        w,
        h,
        window.devicePixelRatio,
        mode(),
        v.yaw,
        v.pitch,
        v.zoom,
        v.site,
        v.x,
        v.y,
        ...Object.values(staticState),
      ];
      const scene = [...common, preview, time].join('/');
      const labels = [...common, c.measure, st.labels, c.sites].join('/');
      if (scene !== lastScene) {
        const margin = min(63, h * 0.22);
        const fitted = R.camera(w, max(h - margin, 1), v).scale;
        const k = R.camera(w, h, v).scale;
        display = {
          ...v,
          ...(lens() ? { fit: fitted / k } : { zoom: (v.zoom * fitted) / k }),
          y: v.y - min(3, margin * 0.06) / fitted,
        };
        cam = film.draw(display, clock(), preview);
        if (!cam) return;
        frameCount++;
        lastScene = scene;
      }
      if (lens()) optical.sync(cam);
      if (labels !== lastLabel) {
        const { unit, width } = Q.scale(cam);
        put(u.bar, scaleName(unit));
        u.bar.style.width = width + 'px';
        Q.screen(u.marks, cam, c, t, {
          pad: Math.min(38, h * 0.19),
          bottom: Math.min(37, h * 0.19),
          marks: st.labels,
        });
        lastLabel = labels;
      }
    }
    function slider(el) {
      if (!active(st)) return false;
      if (atoms()) return crystal.slider(el);
      if (el === u.zoom && lens()) optical.set(el.valueAsNumber / 100);
      else if (el === u.seek) actions.setTime(el.valueAsNumber);
      else if (el === u.speed) c.speed = Number(el.value);
      else if (el === u.protein || el === u.gene) chooseProtein(Number(el.value));
      else if (el === u.ref) c.ref = el.value;
      else if (stored() && panel.slider(el, c.glycogen)) return true;
      else if (/^whv-weight[0-7]$/.test(el.id)) c.values[Number(el.id.slice(-1))] = el.valueAsNumber;
      else return false;
      if (el !== u.speed) st.motion = false;
      return true;
    }
    function download() {
      if (stored()) {
        const group = c.glycogen.source !== 'day';
        const text = group ? S.Glycogen.referenceCsv() : S.Glycogen.csv(storage);
        save(
          new Blob([text], { type: 'text/csv;charset=utf-8' }),
          group ? 'glycogen-studies.csv' : 'glycogen-day.csv',
        );
        return;
      }
      const meal = c.tab === 'meal';
      const csv = meal ? L.budgetCsv(run, book) : L.csv();
      save(new Blob([csv], { type: 'text/csv;charset=utf-8' }), meal ? 'liver-meal.csv' : 'liver-assay.csv');
    }

    function png() {
      if (!film || !cam || !display) return;
      st.motion = false;
      // Copy in this call stack before WebGL discards its drawing buffer.
      film.draw(display, clock(), false, true);
      const canvas = u.scene.firstChild;
      const out = document.createElement('canvas');
      const ratio = canvas.width / cam.w;
      const bar = Q.scale(cam),
        narrow = cam.w < 512;
      const top = narrow ? 46 : 36,
        foot = narrow ? 49 : 39;
      out.width = canvas.width;
      out.height = canvas.height + Math.round((top + foot) * ratio);
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#0c1622';
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(canvas, 0, Math.round(top * ratio));
      ctx.scale(ratio, ratio);
      ctx.save();
      ctx.translate(0, top);
      Q.annotate(ctx, cam, c, t, { pad: 3, bottom: 3, marks: st.labels });
      ctx.restore();
      const lab = lens() ? [optical.name(), optical.name()] : names[displayMode()];
      ctx.font = '600 ' + (narrow ? 12 : 14) + 'px system-ui,sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f9dab4';
      ctx.fillText(
        t(...lab) + '   /   ' + t('인체 모식도', 'Anatomical schematic'),
        12,
        narrow ? 14 : 18,
        cam.w - 24,
      );
      ctx.font = '500 11px system-ui,sans-serif';
      if (!narrow) ctx.textAlign = 'right';
      ctx.fillStyle = '#d2dfed';
      const stamp = stored()
        ? time(st.minute) + ' · ' + t('모형 Δ ', 'Model Δ ') + G.stamp(storage.read(st.minute))
        : c.measure
          ? measureText()
          : c.marker >= 0
            ? data.panel[c.marker] +
              '   ·   ' +
              t('상대량 log₂', 'relative log₂') +
              '   ·   S ' +
              zoneText(c.zone)
            : 'Human World Model';
      ctx.fillText(stamp, narrow ? 12 : cam.w - 12, narrow ? 32 : 18, narrow ? cam.w - 24 : cam.w * 0.46);
      ctx.textAlign = 'left';
      const y = top + cam.h + 13;
      ctx.fillStyle = '#ffedc5';
      ctx.fillText(scaleName(bar.unit), 13, y);
      ctx.fillRect(13, y + 10, bar.width, 2);
      ctx.font = '500 10.5px system-ui,sans-serif';
      ctx.fillStyle = '#c3d0df';
      ctx.textAlign = 'right';
      const legend = lens()
        ? t('시야 폭 ', 'Field width ') + Z.length(cam.w / cam.scale)
        : nano()
          ? c.glycogen.branch
            ? t('β 입자 약 20 nm', 'β particle ~20 nm')
            : c.glycogen.spread
              ? t('분리 모식도', 'Separated particles')
              : t('α 입자 약 100 nm', 'α particle ~100 nm')
          : overview()
            ? t('간소엽 반지름 595 µm', 'Lobule radius 595 µm')
            : t('굴모세혈관 내경 8.8 µm', 'Sinusoid diameter 8.8 µm');
      ctx.fillText(legend, cam.w - 12, y, cam.w - bar.width - 34);
      ctx.fillText(
        lens()
          ? t('간세포 #', 'Cell #') + (E.site(st.view) + 1) + t(' · 모식도', ' · schematic')
          : nano()
            ? c.glycogen.branch
              ? 'Rousset et al. 2023'
              : 'Deng et al. 2016'
            : c.marker >= 0
              ? 'Weiss et al. 2026'
              : overview()
                ? 'Fabyan et al. 2026'
                : 'Puhl et al. 2003',
        cam.w - 12,
        y + 14,
        cam.w - bar.width - 35,
      );
      const name = 'liver-' + displayMode() + (c.marker >= 0 ? '-' + keys[c.marker] : '') + '.png';
      out.toBlob((blob) => {
        if (blob) save(blob, name);
      }, 'image/png');
      lastScene = '';
    }
    function command(key) {
      if (!active(st)) return false;
      if (key === 'home') key = 'hv-home';
      if (key === 'motion') key = 'hv-play';
      if (!key.startsWith('hv-')) return false;
      let k = key.slice(3);
      if (k === 'atoms') {
        if (nano()) enterCrystal();
        else route('liver/atoms');
        return true;
      }
      if (atoms()) {
        if (k === 'back' || k === 'aBack') {
          leaveCrystal();
          return true;
        }
        if (k === 'aClose') k = 'close';
        if (crystal.control(k)) return true;
        if (k.startsWith('route-')) return route(k.slice(6));
        if (k !== 'close') leaveCrystal();
      }
      if (k === 'tab-meal-inline') k = 'tab-meal';
      if (k === 'toPeak') k = 'highest';
      if (k === 'undo') k = 'return';
      if (k === 'lens') {
        if (lens()) go('lobule');
        else {
          const start = mode() === 'cell' ? 1 : nano() ? (c.glycogen.branch ? 4 : 3) : 0;
          go('lens');
          optical.set(E.stops[start]);
        }
      } else if (lens() && optical.control(k)) return true;
      else if (modes.includes(k)) {
        if (k === 'glycogen') c.glycogen.branch = false;
        go(k);
      } else if (k === 'next') go(nextMode());
      else if (k === 'branch' && nano()) {
        c.glycogen.branch = !c.glycogen.branch;
        go('glycogen');
      } else if (k === 'spread' && nano()) {
        c.glycogen.spread = !c.glycogen.spread;
        const factor = c.glycogen.spread ? 1 / 1.32 : 1.32;
        st.view.zoom = clamp(st.view.zoom * factor, 0.54, 4.5);
      } else if (k === 'home') {
        st.motion = false;
        c.glycogen.spread = false;
        c.sites = [];
        c.focus = c.measure = false;
        fit();
      } else if (k === 'close') actions.command('preset-state');
      else if (k === 'back') {
        if (lens()) {
          const previous = E.stops.filter((z) => z < optical.here() - 0.005).at(-1);
          st.motion = false;
          if (previous == null) go('lobule');
          else optical.set(previous);
        } else if (c.measure || c.sites.length) {
          c.sites = [];
          c.measure = c.focus = false;
        } else if (nano() && c.glycogen.branch) {
          c.glycogen.branch = false;
          go('glycogen');
        } else if (st.view.zoom !== 1 || c.glycogen.spread) {
          c.glycogen.spread = false;
          fit();
        } else if (mode() === 'lobule') actions.command('preset-state');
        else go(modes[modes.indexOf(mode()) - 1]);
      } else if (k === 'play' && nano()) actions.play(!st.playing);
      else if (k === 'play') {
        actions.play(false);
        if (!st.motion) {
          if (overview()) {
            c.markers = true;
            if (mode() === 'lobule' && !c.bile && !c.vessels) c.vessels = true;
          } else c.vessels = c.section = true;
        }
        st.motion = !st.motion;
      } else if (k === 'blood') c.vessels = !c.vessels;
      else if (k === 'bile') c.bile = !c.bile;
      else if (k === 'section') c.section = !c.section;
      else if (k === 'traces') c.markers = !c.markers;
      else if (k === 'labels') st.labels = !st.labels;
      else if (k === 'distance') {
        c.sites = [];
        c.focus = false;
        c.measure = !c.measure;
      } else if (k === 'color') chooseProtein(c.marker < 0 ? c.gene : -1);
      else if (k === 'read') actions.command('tab-results');
      else if (k === 'peak') {
        if (c.previous === null) c.previous = st.minute;
        actions.setTime(book.peak.minute);
      } else if (k === 'return' && c.previous !== null) {
        const minute = c.previous;
        c.previous = null;
        actions.setTime(minute);
      } else if (k === 'csv') download();
      else if (k === 'png') png();
      else if (k === 'reset') c.values = L.profile(c.zone);
      else if (k.startsWith('route-')) return route(k.slice(6));
      else if (k.startsWith('tab-') && Object.hasOwn(panels, k.slice(4))) {
        const tab = k.slice(4);
        if (tab === 'glycogen') {
          c.glycogen.source = 'day';
          if (!nano() && mode() !== 'cell') go('glycogen');
          chooseProtein(-1);
        } else if (nano()) go(tab === 'meal' ? 'lobule' : 'cell');
        c.tab = tab;
        actions.layersChanged();
      } else if (k.startsWith('protein-') && keys.includes(k.slice(8))) {
        c.tab = 'map';
        chooseProtein(keys.indexOf(k.slice(8)));
      } else if (/^zone-[0-4]$/.test(k)) {
        chooseZone(Number(k.slice(5)));
        if (c.marker < 0) chooseProtein(c.gene);
      } else if (!stored() || !panel.command(k, c, st.minute)) return false;
      return true;
    }
    function open() {
      actions.play(false);
      c = defaults();
      c.original = st.motion;
      st.studyMode = 'liver';
      st.labels = true;
      st.levels = S.Body.presets.digest.slice();
      st.reveal = st.tall = false;
      run = book = cam = display = null;
      go('lobule');
    }
    function dispose() {
      resize.disconnect();
      film?.dispose();
      crystal.dispose();
      film = null;
      invalidate();
    }
    function close() {
      root.hidden = board.hidden = true;
      st.motion = c.original;
      st.liverPlayback = st.liverMode = null;
      run = book = cam = display = null;
      dispose();
    }
    function info() {
      if (!active(st) || !book) return null;
      return {
        mode: mode(),
        display: displayMode(),
        crystal: atoms() ? crystal.stats() : null,
        lens: lens()
          ? {
              site: E.site(st.view),
              level: optical.here(),
              widthNm: cam ? cam.w / cam.scale : null,
              step: E.index(optical.here()),
            }
          : null,
        glycogen: storage ? { ...storage.read(st.minute), ...c.glycogen, peak: storage.peak } : null,
        ...clock(),
        tab: c.tab,
        gene: data.panel[c.gene],
        ref: c.ref,
        measure: c.measure,
        sites: [...c.sites],
        span: Q.span(c.sites),
        selected: c.sites.map((i) => M.surface()[i].s),
        speed: c.speed,
        labels: st.labels,
        playing: st.motion,
        estimate: L.estimate(c.values),
        assay: L.abundance(c.zone, c.gene),
        minute: st.minute,
        flux: book.curve[st.minute],
        peak: book.peak.minute,
        head,
        foot,
        scale: cam?.scale,
        view: { ...st.view },
        render: atoms() ? { backend: 'raster' } : film?.info(),
      };
    }
    return {
      open,
      close,
      fit,
      pan,
      zoom,
      advance,
      tick,
      command,
      slider,
      locate,
      dispose,
      info,
      frames: () => frameCount,
      camera: () => st.view,
      centerX: (w) => w / 2,
      centerY: (h) => (h + head - foot) / 2,
      dual: () => false,
      bodyAt: () => false,
      center: (p) => p?.bounds?.center,
      pick: () => {},
    };
  }
  S.LiverView = Object.freeze({ active, routes, link, markup, create });
})(globalThis.HWMStudio);
