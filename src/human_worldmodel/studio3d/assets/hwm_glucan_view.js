/* External crystal reference reached from the glycogen cutaway. No coupling
 * to the body clock, glycogen history or geometry of the lobule. */
(function (S) {
  'use strict';
  const G = S.Glucan,
    R = S.GlucanRender,
    M = S.GlucanMarks;
  const { min, max, round, PI } = Math;
  const { icon } = S.WorldView;
  const num = (x, n = 3) => x.toFixed(n);
  const clamp = (x, a, b) => min(b, max(a, x));
  const formula = (r) => r.donor + ' → ' + r.acceptor;
  const modes = ['map', 'sticks', 'solid'];
  const names = [
    ['전자밀도', 'Map'],
    ['결합', 'Bonds'],
    ['구', 'Spheres'],
  ];
  const picked = (state) => G.links[state.link];
  const defaults = () => ({ style: 'map', link: G.branch.index, sigma: 1, pair: false, picks: [], ring: 2 });
  function markup(t, button) {
    const tool = (key, ko, en, symbol) => button('a' + key, t(ko, en), icon(symbol, 16), 'whv-tool');
    const choose = (r) =>
      button('aLink' + r.index, t('결합 ', 'Link ') + formula(r) + ' · ' + G.label(r), G.label(r));
    return `<div id="whv-atomic" hidden>
  <div id="whv-aTop">
   ${button('aBack', t('간 모형으로 돌아가기', 'Return to liver model'), '<span aria-hidden="true">‹</span>' + t('간 모형', 'Liver'))}
   <b>4J3W <i>·</i> <span>${t('보리 효소에 결합한 당', 'Sugar bound to a barley enzyme')}</span><em>${t('보리 효소', 'Barley')}</em></b>
   ${tool('Home', '시점 초기화', 'Reset camera', 'focus')}
   ${tool('Png', '원자와 측정값 이미지 저장', 'Save atoms and measurements', 'film')}
   ${tool('Close', '전신으로 돌아가기', 'Return to body', 'close')}
  </div>
  <div id="whv-aTools">
    <div role="group" aria-label="${t('원자 표시 방식', 'Molecular style')}">
     ${modes.map((k, i) => button('aStyle' + k, t(...names[i]))).join('')}
    </div>
    ${button('aPair', t('연결된 포도당 두 개만 확대', 'Isolate the two linked glucose rings'), '<span></span>')}
    ${button('aSpin', t('자동 회전', 'Rotate automatically'), '<span></span>')}
    ${tool('Names', '원자 이름 표시', 'Show atom names', 'tag')}
  </div>
  <div id="whv-aScene" role="img" aria-label="${t('4J3W B 사슬의 포도당 6개. 원자를 눌러 거리를 잴 수 있습니다.', 'The six glucose residues in 4J3W chain B. Pick atoms to measure.')}">
    <canvas id="whv-aBase" aria-hidden="true"></canvas><canvas id="whv-aLabels" aria-hidden="true"></canvas>
    <div id="whv-aKey"><span>${t('탄소', 'C')}</span><span>${t('산소', 'O')}</span><span>${t('선택 결합', 'Link')}</span></div>
  </div>
  <div id="whv-aDock">
   <div id="whv-aDockHead">
    <div role="group" aria-label="${t('두 번째 당에서 결합 비교', 'Compare links at residue two')}">${choose(G.branch)}${choose(G.linear)}</div>
    <b id="whv-aDist"></b>
    ${button('aClear', t('선택한 원자 지우기', 'Clear picked atoms'), t('지우기', 'Clear'))}
    ${button('aData', t('수치와 근거 보기', 'Show data and sources'), icon('chart', 15) + '<span>' + t('수치', 'Data') + '</span>')}
   </div>
   <div id="whv-aControls">
     <span id="whv-aHint"></span>
     <label id="whv-aMapLabel">
      <span>${t('등고선', 'Contour')}</span>
      <input type="range" id="whv-aSigma" min="6" max="30" step="1" aria-label="${t('전자밀도 등고선 높이', 'Electron density isolevel')}">
      <output id="whv-aSigmaText" for="whv-aSigma"></output>
     </label>
   </div>
  </div>
 </div>`;
  }
  function boardMarkup(t, button) {
    const select = (first) =>
      `<select id="whv-a${first ? 'From' : 'To'}" aria-label="${first ? t('첫 원자', 'First atom') : t('두 번째 원자', 'Second atom')}"><option value="">${first ? t('원자 1', 'Atom 1') : t('원자 2', 'Atom 2')}</option>${G.atoms.map((a) => '<option value="' + a.id + '">' + G.tag(a.id) + '</option>').join('')}</select>`;
    return `<div id="whv-aBoard" hidden>
   <header><div><strong>${t('포도당의 연결', 'Glucose links')}</strong>
    <span>4J3W · ${t('B 사슬', 'Chain B')} · 1.67 Å</span></div>
    ${button('aCsv', t('결합과 측정값 CSV 저장', 'Save links and measurement as CSV'), 'CSV ' + icon('down', 12))}
   </header>
   <p class="whv-aOrigin">${t('보리 효소에 결합한 당의 X선 구조입니다. 사람 간의 분자 배치나 식후 변화와 구분해 보세요.', 'An X-ray model of a sugar bound to a barley enzyme. These coordinates are separate from human liver and meal dynamics.')}</p>
   <div class="whv-row"><strong>${t('결합 선택', 'Choose a link')}</strong>
    <select id="whv-aLinks" aria-label="${t('다섯 개 연결 중 선택', 'Choose one of five linkages')}">
     ${G.order.map((r) => `<option value="${r.index}">${formula(r)} · ${G.label(r)}</option>`).join('')}
    </select>
   </div>
   <div id="whv-aPath"></div>
   <div id="whv-aGeometry">
     <div><small id="whv-aFirst"></small><b></b></div>
     <div><small id="whv-aSecond"></small><b></b></div>
     <div><small>${t('결합각', 'Angle')}</small><b id="whv-aAngle"></b></div>
   </div>
   <div class="whv-row"><strong>${t('원자 사이 거리', 'Measure atoms')}</strong><b id="whv-aLength"></b></div>
   <div id="whv-aMeasure">${select(true)}<i>↔</i>${select(false)}${button('aReset', t('측정 초기화', 'Clear measurement'), t('초기화', 'Clear'))}</div>
   <p id="whv-aExplanation">${t('원자 두 개를 누르거나 목록에서 고르세요. 10 Å은 1 nm입니다.', 'Pick two atoms in the model or the lists. 10 Å equals 1 nm.')}</p>
   <div class="whv-row"><strong>${t('포도당별 지도 일치도', 'Map fit per residue')}</strong><b id="whv-aRing"></b></div>
   <div id="whv-aRings" role="group" aria-label="${t('포도당 번호', 'Residue number')}">
    ${G.ringAtoms.map((r, i) => button('aRing' + (i + 1), t('포도당 ', 'Residue ') + (i + 1) + ' · RSCC ' + num(G.data.fit[i][0]), 'B' + (i + 1))).join('')}
   </div>
   <div class="whv-row"><span>RSCC · ${t('실공간 상관', 'Correlation')}</span><b id="whv-aRSCC"></b></div>
   <div class="whv-row"><span>RSR · ${t('실공간 잔차', 'Residual')}</span><b id="whv-aRSR"></b></div>
   <p>${t('상관이 높고 잔차가 작을수록 지도와 잘 맞습니다. 번호는 이 구조의 당 하나를 가리킵니다.', 'Higher correlation and lower residual indicate closer agreement. B1 to B6 identify residues in this structure.')}</p>
   <details><summary>${t('구조와 전자밀도를 읽는 법', 'How to read the map')}</summary>
    <p>${t('금색은 선택한 결합의 탄소, 빨간색은 산소입니다. 청록색으로 표시한 두 원자의 중심 간 거리는 카메라를 돌려도 일정합니다. 구와 막대의 굵기는 표시용입니다.', 'Gold marks the linked carbons. Red indicates oxygen. The distance between selected teal atoms is independent of rotation. Sphere sizes and bond widths are illustrative.')}</p>
    <p>${t('지도는 원자 주위 2.3 Å에서 잘랐습니다. σ는 전체 격자의 표준편차입니다. 표시 기준을 올리면 약한 신호가 사라집니다. 주변 물질의 신호나 정제 모형의 영향도 섞여 있습니다.', 'The map is cropped within 2.3 Å of atoms. σ is a whole-map standard deviation. Raising the contour hides weaker signal. Neighbouring material and model bias can affect the map.')}</p>
    <p>${t('좌표에서 계산한 자릿수는 측정의 정밀도를 의미하지 않습니다. 수소 원자는 생략했습니다.', 'Digits reflect coordinate calculations, not experimental precision. Hydrogen atoms are omitted.')}</p>
   </details>
   ${button('aCoords', t('원자 좌표와 잔기별 일치도를 CSV로 저장', 'Download atom positions and residue scores as CSV'), t('원자 좌표 CSV', 'Atom coordinates CSV') + icon('down', 12))}
   <p class="whv-aSources">RCSB PDB · PDBe · wwPDB<br>4J3W · DOI 10.2210/pdb4j3w/pdb<br>Møller et al. 2015 · DOI 10.1016/j.jmb.2014.12.019</p>
   </div>`;
  }
  function coordinates() {
    const header = 'pdb,chain,residue,atom,x_A,y_A,z_A,B_iso_A2,residue_RSCC,residue_RSR';
    const rows = G.atoms.map(({ ring, name, p, B }) =>
      [
        '4J3W',
        'B',
        ring,
        name,
        ...p.map((v) => num(v)),
        num(B, 2),
        ...G.data.fit[ring - 1].map((v) => num(v)),
      ].join(','),
    );
    return [header, ...rows].join('\r\n') + '\r\n';
  }
  function csv(state) {
    const header = [
      'pdb',
      'chain',
      'kind',
      'donor',
      'acceptor',
      'C1',
      'oxygen',
      'carbon',
      'C1_O_A',
      'O_C_A',
      'C_O_C_deg',
      'atom_1',
      'atom_2',
      'distance_A',
      'acceptor_RSCC',
      'acceptor_RSR',
      'selected_link',
    ];
    const rows = G.order.map((r) => [
      '4J3W',
      'B',
      'link',
      r.donor,
      r.acceptor,
      ...r.ids.map((i) => G.atoms[i].name),
      num(r.length),
      num(r.second),
      num(r.angle, 1),
      '',
      '',
      '',
      ...G.data.fit[r.acceptor - 1].map((q) => num(q)),
      r.index === state.link ? 1 : 0,
    ]);
    if (state.picks.length === 2) {
      const id = (i) => 'B' + G.atoms[i].ring + '-' + G.atoms[i].name;
      rows.push([
        '4J3W',
        'B',
        'measurement',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        ...state.picks.map(id),
        num(M.distance(state)),
        '',
        '',
        '',
      ]);
    }
    return [header, ...rows].map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  function png(t, view, state, names, save) {
    const out = document.createElement('canvas'),
      c = out.getContext('2d');
    const w = 1110,
      h = 718,
      dpr = 2;
    out.width = dpr * w;
    out.height = dpr * (h + 208);
    c.scale(dpr, dpr);
    const bg = c.createRadialGradient(510, 380, 0, 505, 348, 700);
    bg.addColorStop(0, '#204057');
    bg.addColorStop(1, '#081523');
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h + 208);
    const cam = G.camera(w, h, view, state.pair ? picked(state) : null, state.style === 'solid');
    const pixels = document.createElement('canvas'),
      labels = document.createElement('canvas');
    R.raster(pixels).render(cam, state, dpr);
    M.draw(labels, cam, { ...state, names }, dpr, t);
    c.drawImage(pixels, 0, 90, w, h);
    c.drawImage(labels, 0, 90, w, h);
    const line = (s, x, y, col, size, align = 'left') => {
      c.font = '600 ' + size + 'px system-ui,sans-serif';
      c.fillStyle = col;
      c.textAlign = align;
      c.fillText(s, x, y, w - 58);
    };
    const link = picked(state),
      source = '4J3W  ·  ' + t('보리 효소에 결합한 당', 'Sugar bound to a barley enzyme');
    line(source, 28, 47, '#f0f7ff', 25);
    line('HUMAN WORLDMODEL', w - 28, 44, '#92ecda', 18, 'right');
    line(
      t('B 사슬', 'Chain B') +
        '   /   ' +
        formula(link) +
        '   /   ' +
        G.label(link) +
        '   ·   ' +
        link.ids.map(G.tag).join('   –   '),
      28,
      77,
      '#ffc985',
      18,
    );
    line(
      state.style === 'map' ? 'PDBe  ·  ' + num(state.sigma, 1) + ' σ' : t(...namesFor(state)),
      w - 28,
      76,
      '#bcd3de',
      18,
      'right',
    );
    const r = G.data.fit[state.ring - 1];
    line(
      'C1–O   ' +
        num(link.length) +
        ' Å     O–C   ' +
        num(link.second) +
        ' Å     C–O–C   ' +
        num(link.angle, 1) +
        '°',
      28,
      h + 122,
      '#ffd190',
      20,
    );
    line(
      'B' + state.ring + '    RSCC ' + num(r[0]) + '    RSR ' + num(r[1]),
      w - 28,
      h + 122,
      '#e4effa',
      17,
      'right',
    );
    line(
      M.measure(state) ||
        t(
          '원자 좌표를 이용한 예시 · 사람 간의 측정값과 구분',
          'Structural example from the barley complex, separate from human liver',
        ),
      28,
      h + 156,
      '#85efdc',
      17,
    );
    line(
      'Sim et al.  ·  PDB 4J3W  ·  1.67 Å  ·  wwPDB / PDBe  ·  doi.org/10.2210/pdb4j3w/pdb',
      28,
      h + 189,
      '#b6cadb',
      16,
    );
    out.toBlob((blob) => {
      if (blob) save(blob, 'glucan-4j3w.png');
    }, 'image/png');
  }
  function namesFor(state) {
    return names[modes.indexOf(state.style)];
  }
  function create(st, t, u, buttons, put, pressed, save, actions) {
    const field = u.aScene;
    let film,
      lastDraw = '',
      lastText = '',
      cam,
      info;
    const state = () => st.liverPlayback.crystal;
    function fit() {
      st.view = { ...S.Body.initialView(), mode: 'atoms', x: 0, y: 0, zoom: 1, yaw: 0, pitch: 0 };
      st.pan = false;
      st.motion = false;
      lastDraw = '';
    }
    function update(a) {
      const link = picked(a),
        atoms = link.ids.map((i) => G.atoms[i]);
      pressed(buttons.aSpin, st.motion);
      pressed(buttons.aPair, a.pair);
      pressed(buttons.aNames, st.labels);
      put(buttons.aSpin.querySelector('span'), st.motion ? t('정지', 'Pause') : t('회전', 'Turn'));
      put(buttons.aPair.querySelector('span'), a.pair ? t('전체', 'All') : t('두 당', 'Pair'));
      for (const mode of modes) pressed(buttons['aStyle' + mode], a.style === mode);
      for (const row of [G.branch, G.linear]) pressed(buttons['aLink' + row.index], link === row);
      buttons.aClear.hidden = a.picks.length === 0;
      u.aMapLabel.hidden = a.style !== 'map';
      const text = num(a.sigma, 1) + ' σ';
      u.aSigma.value = round(a.sigma * 10);
      u.aSigma.setAttribute('aria-valuetext', text);
      put(u.aSigmaText, text);
      const d = M.distance(a);
      put(
        u.aDist,
        d !== null
          ? num(d) + ' Å'
          : a.picks.length
            ? G.tag(a.picks[0])
            : num(link.length) + ' Å · ' + num(link.angle, 1) + '°',
      );
      put(
        u.aHint,
        d !== null
          ? a.picks.map(G.tag).join(' ↔ ')
          : a.picks.length
            ? t('두 번째 원자를 고르세요', 'Pick a second atom')
            : t('원자 두 개를 눌러 거리 측정', 'Pick two atoms to measure'),
      );
      u.aHint.title = u.aHint.textContent;
      u.aLinks.value = link.index;
      put(u.aPath, link.ids.map(G.tag).join('  ─  '));
      put(u.aFirst, atoms[0].name + '–' + atoms[1].name);
      put(u.aSecond, atoms[1].name + '–' + atoms[2].name);
      put(u.aFirst.nextElementSibling, num(link.length) + ' Å');
      put(u.aSecond.nextElementSibling, num(link.second) + ' Å');
      put(u.aAngle, num(link.angle, 1) + '°');
      put(u.aLength, d !== null ? num(d) + ' Å' : '—');
      buttons.aReset.disabled = u.aTo.disabled = !a.picks.length;
      for (const [index, select] of [u.aFrom, u.aTo].entries()) {
        for (const [k, opt] of [...select.options].entries()) {
          if (!k) continue;
          const ring = G.atoms[k - 1].ring;
          opt.disabled =
            k - 1 === a.picks[1 - index] || (a.pair && ring !== link.donor && ring !== link.acceptor);
        }
        select.value = a.picks[index] ?? '';
      }
      for (let n = 1; n <= 6; n++) pressed(buttons['aRing' + n], a.ring === n);
      const [r, s] = G.data.fit[a.ring - 1];
      put(u.aRing, 'B' + a.ring);
      put(u.aRSCC, num(r));
      put(u.aRSR, num(s));
    }
    function tick(low) {
      const a = state();
      const v = st.view;
      const text = [a.link, a.style, a.pair, a.sigma, a.picks, a.ring, st.motion, st.labels].join('/');
      if (text !== lastText) {
        update(a);
        lastText = text;
      }
      const w = field.clientWidth,
        h = field.clientHeight;
      if (!w || !h) return;
      const fast = !!(low || st.motion);
      const ratio = clamp(
        min(fast ? 1 : max(window.devicePixelRatio, 1.55), Math.sqrt((fast ? 427000 : 2500000) / (w * h))),
        0.5,
        2.5,
      );
      const key = [text, v.x, v.y, v.zoom, v.pitch, v.yaw, w, h, ratio, fast].join('/');
      const head = field.offsetTop;
      const changed = key !== lastDraw;
      if (changed) {
        film ??= R.raster(u.aBase);
        cam = G.camera(w, h, v, a.pair ? picked(a) : null, a.style === 'solid');
        info = film.render(cam, a, ratio, fast);
        M.draw(u.aLabels, cam, { ...a, names: st.labels }, max(1.25, ratio), t);
        lastDraw = key;
      }
      return { changed, cam, head };
    }
    function choose(n) {
      if (!G.links[n]) return;
      const a = state();
      a.link = n;
      a.picks = [];
      a.ring = picked(a).acceptor;
      if (a.pair) fit();
      else st.motion = false;
    }
    function slider(el) {
      const a = state();
      if (el === u.aSigma) a.sigma = clamp(round(el.valueAsNumber), 6, 30) / 10;
      else if (el === u.aLinks) choose(Number(el.value));
      else if (el === u.aFrom || el === u.aTo) {
        const i = el === u.aFrom ? 0 : 1,
          v = el.value;
        if (!v) a.picks.splice(i, 1);
        else {
          const id = Number(v);
          if (!G.atoms[id] || a.picks[1 - i] === id) return false;
          if (!a.picks.length) a.picks.push(id);
          else a.picks[i] = id;
        }
        if (a.picks.length) a.ring = G.atoms[a.picks.at(-1)].ring;
      } else return false;
      st.motion = false;
      lastText = '';
      return true;
    }
    function locate(x, y) {
      if (!film || !cam || y < 0 || y > cam.h) return;
      const id = film.pick(x, y, clamp(cam.scale * 0.14, 4, 9));
      if (id === null) return;
      const a = state();
      st.motion = false;
      if (a.picks.length === 1 && a.picks[0] === id) a.picks = [];
      else if (a.picks.length === 1) a.picks.push(id);
      else a.picks = [id];
      a.ring = G.atoms[id].ring;
    }
    function control(k) {
      const a = state();
      if (k === 'aHome' || k === 'home') fit();
      else if (k === 'aSpin' || k === 'play') st.motion = !st.motion;
      else if (k === 'aNames' || k === 'labels') st.labels = !st.labels;
      else if (k.startsWith('aStyle') && modes.includes(k.slice(6))) a.style = k.slice(6);
      else if (/^aLink[0-4]$/.test(k)) choose(Number(k.at(-1)));
      else if (/^aRing[1-6]$/.test(k)) {
        a.ring = Number(k.at(-1));
        if (a.pair && ![picked(a).acceptor, picked(a).donor].includes(a.ring)) {
          a.pair = false;
          fit();
        }
        a.picks = [G.ringAtoms[a.ring - 1][0].id];
        st.motion = false;
      } else if (k === 'aPair') {
        a.pair = !a.pair;
        a.picks = [];
        a.ring = picked(a).acceptor;
        fit();
      } else if (k === 'aData') actions.command('tab-results');
      else if (k === 'aReset' || k === 'aClear') a.picks = [];
      else if (k === 'aCsv' || k === 'csv')
        save(new Blob([csv(a)], { type: 'text/csv;charset=utf-8' }), 'glucan-4j3w.csv');
      else if (k === 'aCoords')
        save(new Blob([coordinates()], { type: 'text/csv;charset=utf-8' }), 'glucan-4j3w-atoms.csv');
      else if (k === 'aPng' || k === 'png') png(t, st.view, a, st.labels, save);
      else return false;
      return true;
    }
    function stats() {
      const a = state();
      return {
        ...a,
        picks: a.picks.slice(),
        fit: G.data.fit[a.ring - 1],
        distance: M.distance(a),
        bridge: picked(a),
        points: cam?.points.map((p) => p?.map((v) => round(v * 100) / 100) ?? null),
        scale: cam?.scale,
        render: info,
      };
    }
    function dispose() {
      film = cam = info = null;
      lastDraw = lastText = '';
      for (const canvas of [u.aBase, u.aLabels]) canvas.width = canvas.height = 1;
    }
    return { tick, fit, control, locate, slider, stats, dispose };
  }
  S.GlucanView = Object.freeze({ markup, boardMarkup, create, defaults, csv, coordinates });
})(globalThis.HWMStudio);
