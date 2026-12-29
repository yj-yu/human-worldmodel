/* A plasma molecule can lead here, but the coordinates, occupancies and
 * distances always belong to the archive. This view cannot change a run. */
(function (S) {
  'use strict';
  const G = S.Glut3,
    C = S.Glut3Camera,
    R = S.Glut3Scene,
    H = S.Glut3Marks,
    F = S.Glut3Files;
  const btn = (k, title, hint = '', extra = '') =>
    `<button type="button" data-g3="${k}" ${hint ? 'title="' + hint + '" aria-label="' + hint + '"' : ''} ${extra}>${title}</button>`;
  const choice = (k, n) => `<option value="${k}">${n}</option>`;
  const pressed = (el, on) => el.setAttribute('aria-pressed', String(!!on));
  const modes = ['whole', 'pocket', 'pair'];
  const name = (d) => d.pdb + ' ' + d.protein;
  const shape = (i, t) => (i < 2 ? t('바깥 닫힘', 'Outward occluded') : t('바깥 열림', 'Outward open'));
  const ligand = (i, t) => (i ? t('맥아당', 'Maltose') : t('포도당', 'Glucose'));
  const delta = (n) => (n >= 0 ? '+' : '') + H.angstrom(n);
  function markup({ t }) {
    return `<div id="w-glut3">
     <section class="g3-stage" aria-label="${t('분자 구조', 'Molecular structure')}">
      <div class="g3-tabs">
       ${btn('whole', t('수송체 전체', 'Transporter'))}
       ${btn('pocket', t('결합 자리', 'Binding site'))}
       ${btn('pair', t('두 구조 비교', 'Compare'))}
       ${btn('expand', '⛶', t('넓게 보기 전환', 'Toggle wide view'))}
      </div>
      <div id="g3-window">
       <canvas id="g3-canvas" tabindex="0" role="img" aria-label="${t('GLUT3. 방향키로 회전, Shift와 방향키로 이동, 더하기와 빼기로 확대와 축소, Enter로 선택 확대, Home으로 복귀', 'GLUT3. Arrows rotate, Shift and arrows pan, plus and minus zoom, Enter frames selection, Home resets')}"></canvas>
      </div>
      <div class="g3-tools">
       <div>${btn('out', '−', t('축소', 'Zoom out'))}${btn('in', '+', t('확대', 'Zoom in'))}${btn('reset', '↺', t('시점 복원', 'Reset camera'))}</div>
       <div>${btn('spin', t('회전', 'Spin'))}${btn('cut', t('단면', 'Cutaway'))}${btn('labels', t('표시', 'Labels'))}${btn('png', 'PNG', t('현재 장면 저장', 'Save view'))}</div>
      </div>
      <div class="g3-quick" id="g3-visual">
       <div id="g3-whole">${btn('ribbon', t('리본', 'Ribbon'))}${btn('space', t('공간 채움', 'Space fill'))}${btn('membrane', t('막 모식도', 'Membrane'))}</div>
       <div id="g3-pocket" hidden>${btn('contacts', t('거리선', 'Contacts'))}${btn('one', t('주변 숨김', 'Isolate'))}${btn('water', t('물', 'Water'))}${btn('map', t('전자밀도', 'Density'))}</div>
       <div id="g3-pair" hidden>${btn('dual', t('나란히', 'Both'))}${btn('left', t('닫힘', 'Closed'))}${btn('right', t('열림', 'Open'))}${btn('reference', t('기준선', 'Trace'))}</div>
      </div>
      <div class="g3-gesture" id="g3-gesture"></div>
     </section>
     <section class="g3-inspect" aria-label="${t('구조 선택과 측정', 'Select and measure')}">
      <div class="g3-scroll" tabindex="0">
      <div id="g3-model">
        <label class="g3-select"><span>${t('결정 구조', 'Crystal')}</span>
         <select id="g3-pdb">${G.cases.map((d, i) => choice(i, name(d) + ' · ' + ligand(i, t) + ' · ' + shape(i, t))).join('')}</select>
        </label>
        <div id="g3-placement">
         <div class="g3-subhead"><span>${t('포도당 점유율', 'Glucose occupancy')}</span>${btn('overlay', t('다른 배치 겹침', 'Overlay other'))}</div>
         <div class="g3-row">${btn('alpha', 'α <b>0.69</b>')}${btn('beta', 'β <b>0.31</b>')}</div>
        </div>
        <div id="g3-structure"></div>
      </div>
      <div id="g3-binding" hidden>
       <div class="g3-subhead"><span>${t('당과 단백질의 근접 원자', 'Sugar to protein contacts')}</span><span id="g3-n"></span></div>
       <div class="g3-row g3-step">${btn('prev', '‹', t('이전 원자 쌍', 'Previous contact'))}
          <select id="g3-contact" aria-label="${t('근접 원자 쌍', 'Nearby atom pair')}"></select>
          ${btn('next', '›', t('다음 원자 쌍', 'Next contact'))}</div>
       <div class="g3-subhead" id="g3-density" hidden><label for="g3-sigma">${t('전자밀도', 'Density')}</label><input type="range" id="g3-sigma" min="0.5" max="4" step="0.1" value="1"><output id="g3-sig" for="g3-sigma"></output></div>
      </div>
      <div id="g3-compare" hidden>
       <div class="g3-subhead"><span>${t('맥아당이 결합한 두 구조', 'Maltose in both structures')}</span></div>
       <div class="g3-row g3-copies"><span>4ZWB A</span><i>↔</i>${btn('copyA', '4ZWC A')}${btn('copyB', '4ZWC B')}</div>
       <div class="g3-metrics" id="g3-gap"></div>
       <div class="g3-row g3-form">
        <label>Cα 1 <input id="g3-a" type="number" min="3" max="470" step="1" required></label>
        <label>Cα 2 <input id="g3-b" type="number" min="3" max="470" step="1" required></label>
        ${btn('measure', t('적용', 'Apply'))}${btn('example', t('예시', 'Example'))}
       </div>
       <p id="g3-error" role="alert" hidden></p>
       <div class="g3-row">${btn('isolate', t('구간만', 'Segments'))}${btn('showSugar', t('맥아당', 'Maltose'))}${btn('shifts', t('차이 표', 'Offsets') + ' · CSV')}</div>
      </div>
      <div id="g3-readout">
       <div class="g3-subhead"><span id="g3-selected"></span><b id="g3-value"></b></div>
       <div id="g3-atom" aria-live="polite"></div>
       <div class="g3-row">${btn('focus', t('선택 확대', 'Frame'))}${btn('clear', t('선택 해제', 'Clear'))}${btn('paircsv', t('측정', 'Gap') + ' · CSV')}</div>
       <details id="g3-names"><summary>${t('이름으로 원자 선택', 'Select atom by name')}</summary>
        <div class="g3-row g3-lookup">
         <select id="g3-residue" aria-label="${t('성분과 저자 번호', 'Component and author number')}"></select>
         <select id="g3-site" aria-label="${t('원자명', 'Atom name')}"></select>
         ${btn('add', t('선택', 'Pick'))}
        </div>
       </details>
      </div>
      <div id="g3-tm-block">
       <div class="g3-subhead"><span id="g3-tm-label"></span><span id="g3-rms"></span></div>
       <div id="g3-tm">${G.spans.map((range, k) => btn('tm-' + (k + 1), '<i>TM' + (k + 1) + '</i><b></b>', 'TM' + (k + 1) + ' · ' + range.join('–'))).join('')}</div>
       <p id="g3-tm-value"></p>
      </div>
      <p class="g3-limit" id="g3-limit"></p>
      <details id="g3-help"><summary>${t('좌표와 측정 방법', 'Coordinates and methods')}</summary>
       <p>${t('사람 GLUT3 N43T의 X선 결정 구조입니다. 막의 방향은 UniProt P11169의 막관통 구간 12개로 추정했습니다. 리본을 누르면 인접한 α탄소(Cα)를 고릅니다.', 'X-ray structures of human GLUT3 N43T. The membrane orientation uses 12 UniProt P11169 spans. A ribbon tap picks a nearby alpha carbon (Cα).')}</p>
       <p>${t('4ZW9에서 α와 β는 한 자리에 대한 대체 배치입니다. 전자밀도는 두 배치와 주위 원자를 포함하는 PDBe 지도의 일부입니다. 근접 원자는 당의 산소와 3.5 Å 안에 있는 단백질의 산소 또는 질소입니다.', 'The two 4ZW9 glucose placements share one site. The local PDBe map includes both and their neighbours. Contacts pair a sugar O with a protein O or N within 3.5 Å.')}</p>
       <p>${t('같은 맥아당이 결합한 4ZWB와 4ZWC를 비교합니다. 3–470번 Cα를 4ZWB A에 맞춘 후 위치 차이의 제곱평균제곱근(RMSD)을 계산합니다. 청록색 기준선은 닫힌 사본의 Cα 경로입니다.', 'To compare two maltose complexes, align Cα 3–470 to 4ZWB A and calculate the root mean square displacement (RMSD). The teal trace follows Cα in the closed structure.')}</p>
       <p>${t('Å은 0.1 nm입니다. B는 원자 변위 인자, 점유율은 결정 모델의 값입니다. 좌표의 소수 자릿수가 측정 정밀도를 나타내지는 않습니다.', '1 Å is 0.1 nm. B is the atomic displacement factor. Occupancy belongs to the crystal model. Decimal places do not imply measurement precision.')}</p>
       <p>${t('드래그로 회전하고 두 손가락 또는 휠로 확대합니다. Shift를 누르고 드래그하면 이동합니다.', 'Drag to rotate, pinch or scroll to zoom. Shift-drag to pan.')}</p>
       <p>Deng et al. · Nature 2015 · DOI 10.1038/nature14655<br>wwPDB 4ZW9, 4ZWB, 4ZWC · UniProt P11169</p>
       <div class="g3-row">${btn('atoms', t('좌표', 'Atoms') + ' · CSV')}${btn('list', t('근접 원자', 'Contacts') + ' · CSV')}</div>
      </details>
     </div>
     <div class="g3-bottom">${btn('back', '← ' + t('혈장', 'Plasma'))}${btn('table', 'CSV')}${btn('forward', '')}</div>
    </section>
   </div>`;
  }
  function create(root, { t }, save, back, params = {}) {
    const el = (k) => root.querySelector('#g3-' + k),
      act = (k) => root.querySelector('[data-g3="' + k + '"]');
    const visible = (k, on) => (el(k).hidden = !on);
    const flag = (k, on) => pressed(act(k), on);
    const text = (k, txt) => {
      const e = el(k);
      if (e.textContent !== txt) e.textContent = txt;
    };
    const tk = (k, txt) => (act(k).textContent = txt);
    const abort = new AbortController(),
      on = (target, k, fn) => target.addEventListener(k, fn, { signal: abort.signal });
    const models = Object.fromEntries(modes.map((k) => [k, C.view(k)]));
    let v = models[params.mode] || models.whole;
    if (params.form === 1) models.whole.form = models.pocket.form = 1;
    if (params.map) {
      v.isolate = true;
      v.map = true;
    }
    let rotating = false,
      contactKey,
      lookupKey,
      choices = [],
      prevPair = 0;
    const scene = R.scene(el('window'), t, pick, params.onFrame);
    const readout = () => {
      const points = H.selection(v),
        snap = points.length && !v.points?.length;
      text(
        'selected',
        points.length === 2
          ? snap
            ? t('근접 거리', 'Contact')
            : t('원자 사이 거리', 'Distance')
          : points.length
            ? t('다음 원자를 고르세요', 'Pick a second atom')
            : t('원자 두 개를 눌러 거리 측정', 'Pick two atoms to measure'),
      );
      text('value', points.length === 2 ? H.angstrom(G.distance(points[0].p, points[1].p)) : '');
      el('atom').innerHTML = points
        .map(
          (a) =>
            `<div><b>${H.atomTag(a)}</b><span>B ${a.B.toFixed(2)} Å²</span><span>${t('점유', 'Occ.')} ${a.occ.toFixed(2)}</span></div>`,
        )
        .join('');
      act('focus').disabled = !points.length;
      act('clear').disabled = !v.points?.length;
      act('paircsv').disabled = points.length !== 2;
    };
    function named() {
      const index = Number(el('residue').value);
      const list = choices[index] || [];
      el('site').innerHTML = list.map((a) => choice(a.id, a.name + (a.alt ? ' · ' + a.alt : ''))).join('');
      const ca = list.find((a) => a.name === 'CA');
      if (ca) el('site').value = ca.id;
    }
    function lookup() {
      if (!el('names').open || v.mode === 'pair') return;
      const key = [v.i, v.mode, v.form, v.isolate, v.space, v.contact, v.water].join('|');
      if (lookupKey === key) return;
      lookupKey = key;
      const q = G.pose(v.i),
        pk = G.pocket(v.i, v.form),
        near = new Set(pk.contacts.map((c) => c.b.n));
      const residues =
        v.mode === 'pocket'
          ? pk.near
              .filter(({ r, gap }) =>
                v.isolate ? r.n === pk.contacts[v.contact].b.n : gap <= 4.8 || near.has(r.n),
              )
              .map(({ r }) => r.atoms)
          : q.chain.map((r) => (v.space ? r.atoms : [r.ca]));
      choices = [...pk.rings.map((r) => r.atoms), ...residues];
      if (v.mode === 'pocket' && v.water) choices.push(...q.waters.map((a) => [a]));
      el('residue').innerHTML = choices
        .map(([a], i) => choice(i, a.type === 'protein' ? G.tag(a) : a.aa + ' ' + a.n))
        .join('');
      named();
    }
    function tm() {
      const pair = v.mode === 'pair',
        cmp = G.compare(v.i);
      text(
        'tm-label',
        pair ? t('구간별 Cα RMSD', 'Cα RMSD by segment') : t('막관통 구간', 'Transmembrane segments'),
      );
      text('rms', pair ? t('전체 ', 'All ') + H.angstrom(cmp.total) : 'P11169');
      const peak = Math.max(...cmp.tm);
      G.spans.forEach(([a, b], j) => {
        const k = 'tm-' + (j + 1),
          button = act(k);
        flag(k, v.tm === j + 1);
        const dist = cmp.tm[j].toFixed(2);
        button.style.setProperty('--heat', pair ? roundPct(cmp.tm[j] / peak) : '0%');
        button.querySelector('b').textContent = pair ? dist : a + '–' + b;
        button.setAttribute('aria-label', button.title + (pair ? ' · ' + dist + ' Å' : ''));
      });
      const span = G.spans[v.tm - 1],
        q = G.pose(v.i);
      const head = span ? 'TM' + v.tm + '   ·   ' + span.map((n) => G.tag(q.by[n])).join(' – ') : '';
      text(
        'tm-value',
        span
          ? head + (pair ? '   ·   ' + H.angstrom(cmp.tm[v.tm - 1]) : '')
          : t(
              '청록색은 앞쪽 절반, 주황색은 뒤쪽 절반입니다.',
              'Teal and orange mark the first and second halves of the sequence.',
            ),
      );
    }
    function roundPct(x) {
      return Math.round(100 * x) + '%';
    }
    function binding(pk) {
      const id = v.i + '-' + v.form;
      if (id !== contactKey) {
        el('contact').innerHTML = pk.contacts
          .map(({ a, b, gap }, i) =>
            choice(i, (v.i ? a.n + '·' : '') + a.name + ' – ' + H.atomTag(b) + '   ' + H.angstrom(gap)),
          )
          .join('');
        contactKey = id;
      }
      el('contact').value = v.contact;
      text('n', v.contact + 1 + ' / ' + pk.contacts.length);
      visible('density', v.map && !v.i);
      el('sigma').value = v.sigma;
      text('sig', v.sigma.toFixed(1) + ' σ');
      for (const k of ['contacts', 'water', 'map']) flag(k, v[k]);
      flag('one', v.isolate);
      act('map').hidden = !!v.i;
    }
    function compare() {
      for (const k of ['isolate', 'reference', 'showSugar']) flag(k, v[k]);
      for (const k of ['dual', 'left', 'right']) flag(k, (v.deck || 'dual') === k);
      act('reference').disabled = v.deck === 'left';
      flag('copyA', v.i === 2);
      flag('copyB', v.i === 3);
      const u = G.between(1, v.a, v.b),
        z = G.between(v.i, v.a, v.b),
        q = G.pose(1);
      el('gap').innerHTML =
        `<b>${[v.a, v.b].map((n) => G.tag(q.by[n])).join(' – ')}  ·  Cα</b><strong>${delta(z - u)}</strong>
       <span>${t('닫힘', 'Closed')}  ${H.angstrom(u)}</span><span>${t('열림', 'Open')}  ${H.angstrom(z)}</span>`;
      el('a').value = v.a;
      el('b').value = v.b;
      visible('error', false);
    }
    function paint(tour = false) {
      const pair = v.mode === 'pair',
        pocket = v.mode === 'pocket',
        whole = v.mode === 'whole';
      const pk = G.pocket(v.i, v.form),
        q = G.pose(v.i);
      root.dataset.mode = v.mode;
      for (const k of modes) {
        flag(k, k === v.mode);
        visible(k, k === v.mode);
      }
      visible('model', !pair);
      visible('binding', pocket);
      visible('compare', pair);
      visible('readout', !pair);
      visible('tm-block', !pocket);
      visible('placement', !v.i);
      for (const k of ['cut', 'labels', 'membrane', 'space', 'overlay']) flag(k, v[k]);
      flag('spin', rotating);
      flag('ribbon', !v.space);
      flag('alpha', !v.form);
      flag('beta', v.form);
      act('overlay').hidden = !pocket;
      if (!pair) {
        el('pdb').value = v.i;
        let desc;
        if (!v.i) {
          const ring = pk.rings[0];
          const fit = ring.aa + ' ' + ring.n + ' · RSCC ' + ring.fit.toFixed(3);
          const o1 = pk.contacts.filter((c) => c.a.name === 'O1').length;
          const offset = G.distance(q.rings[0].named.O1.p, q.rings[1].named.O1.p).toFixed(3);
          desc = pocket
            ? fit +
              '   ·   ' +
              (v.overlay
                ? t('두 O1 간격 ', 'O1 offset ') + offset + ' Å'
                : t('O1 근접 ', 'O1 contacts ') + o1)
            : t('한 결합 자리에서 관측된 두 배치', 'Two alternative placements at one site');
        } else
          desc =
            t('단백질 사슬 ', 'Protein chain ') +
            q.d.protein +
            ' · ' +
            t('맥아당 사슬 ', 'Maltose chain ') +
            q.d.sugar +
            ' · ' +
            q.d.resolution.toFixed(2) +
            ' Å';
        const stat =
          q.chain.length +
          t('개 잔기', ' residues') +
          '   ·   ' +
          q.protein.length.toLocaleString('en-US') +
          t('개 단백질 원자', ' protein atoms');
        text('structure', (whole ? stat + '\n' : '') + desc);
        readout();
        lookup();
      }
      if (!pocket) tm();
      if (pair) compare();
      if (pocket) binding(pk);
      text(
        'gesture',
        pair
          ? t(
              '좌우 동시 회전 · 리본에서 두 지점을 고르면 Cα 간격을 비교합니다.',
              'Both views turn together. Pick two ribbon sites to compare Cα distances.',
            )
          : t(
              '드래그로 회전 · 두 손가락으로 확대 · 원자 두 개로 거리 측정',
              'Drag to rotate · pinch or scroll to zoom · pick two atoms to measure',
            ),
      );
      const caveat = pair
        ? t(
            '같은 맥아당 억제제가 결합한 결정입니다. A와 B는 같은 열린 결정의 두 사본입니다. Cα 간격으로 통로의 지름을 알 수 없습니다.',
            'Both structures contain the inhibitor maltose. A and B are copies in one open crystal. Cα spacing does not measure pore diameter.',
          )
        : (pocket
            ? t(
                '3.5 Å 이내의 산소·질소 쌍입니다. 수소결합 여부는 거리만으로 판정할 수 없습니다. ',
                'O or N contacts within 3.5 Å. Distance alone cannot establish hydrogen bonding. ',
              )
            : '') +
          (!v.i
            ? t(
                '점유율은 결정에서 추정한 값입니다. 혈장 속 비율과 다릅니다.',
                'Occupancies describe this crystal. Plasma has a different mixture.',
              )
            : t('맥아당은 이 구조에서 억제제입니다.', 'Maltose acts as an inhibitor in these structures.'));
      text(
        'limit',
        caveat +
          ' ' +
          t(
            '실험체 N43T의 정지 구조로, 수송 속도는 알 수 없습니다.',
            'These static N43T structures cannot determine transport rates.',
          ),
      );
      tk(
        'table',
        (pair ? t('간격', 'Gaps') : pocket ? t('근접', 'Contacts') : t('좌표', 'Atoms')) + ' · CSV',
      );
      tk(
        'forward',
        (whole
          ? t('결합 자리', 'Binding site')
          : pocket
            ? t('구조 비교', 'Compare')
            : t('수송체 전체', 'Transporter')) + ' →',
      );
      scene.set(v, tour);
    }
    function clear() {
      v.points = [];
      v.highlight = null;
    }
    function go(mode) {
      if (mode === v.mode) return;
      const prev = v;
      v = models[mode];
      prevPair = 0;
      if (prev.mode !== 'pair' && mode !== 'pair') {
        if (prev.i !== v.i || prev.form !== v.form) {
          v.i = prev.i;
          v.form = prev.form;
          clear();
          v.contact = 0;
          R.reset(v);
        }
      }
      paint(true);
      root.querySelector('.g3-scroll').scrollTop = 0;
    }
    function form(k) {
      if (v.form === k) return;
      const p = G.pocket(0, v.form).contacts[v.contact];
      v.form = k;
      const j = G.pocket(0, k).contacts.findIndex((c) => c.b.id === p?.b.id && c.a.name === p.a.name);
      v.contact = Math.max(0, j);
      clear();
    }
    function probe(a, b, fit = true) {
      if (![a, b].every((x) => Number.isInteger(x) && x >= 3 && x <= 470) || a === b) {
        text(
          'error',
          t(
            '3에서 470 사이의 서로 다른 정수 두 개를 입력하세요.',
            'Enter two different integers from 3 to 470.',
          ),
        );
        visible('error', true);
        return;
      }
      v.a = a;
      v.b = b;
      if (fit) R.fitPair(v);
      paint();
    }
    function pick(atom) {
      if (!atom) return;
      if (v.mode === 'pair') {
        if (atom.type !== 'protein') return;
        if (!prevPair) {
          prevPair = atom.n;
          probe(atom.n, atom.n === v.b ? v.a : v.b, false);
          text('gesture', G.tag(atom) + ' · ' + t('두 번째 위치를 고르세요.', 'Pick the second site.'));
        } else if (atom.n !== prevPair) {
          const first = prevPair;
          prevPair = 0;
          probe(first, atom.n, false);
        }
        return;
      }
      if (v.i === 0 && atom.type === 'sugar') form(atom.aa === 'BGC' ? 1 : 0);
      const points = v.points || [];
      v.points = points.length === 1 && points[0] !== atom.id ? [points[0], atom.id] : [atom.id];
      if (v.mode === 'whole') v.highlight = atom.type === 'protein' ? atom.n : null;
      paint();
    }
    function contact(k) {
      const n = G.pocket(v.i, v.form).contacts.length;
      v.contact = (n + k) % n;
      clear();
      paint();
    }
    async function photo() {
      const button = act('png');
      button.disabled = true;
      try {
        const layer = scene.photo();
        if (!layer) return;
        const [b, n] = await F.png(layer, v, t);
        if (b && !abort.signal.aborted) save(b, n);
      } finally {
        button.disabled = false;
      }
    }
    function command(k) {
      if (modes.includes(k)) return go(k);
      if (k === 'back') return back();
      if (k === 'forward') return go(modes[(modes.indexOf(v.mode) + 1) % 3]);
      if (k === 'expand') {
        const full = root.classList.toggle('g3-full');
        flag(k, full);
        tk(k, full ? '↙' : '⛶');
        scene.request();
        return;
      }
      if (k === 'png') return photo();
      if (k === 'table') k = v.mode === 'pair' ? 'paircsv' : v.mode === 'pocket' ? 'list' : 'atoms';
      if (k === 'atoms') return save(...F.atoms(v));
      if (k === 'list') return save(...F.contacts(v));
      if (k === 'shifts') return save(...F.differences(v));
      if (k === 'paircsv') return save(...F.pair(v));
      if (k === 'out' || k === 'in') {
        C.dolly(v, k === 'in' ? 1.24 : 1 / 1.24);
        return scene.busy();
      }
      if (k === 'reset') return scene.reset();
      if (k === 'focus') return scene.focus();
      if (k === 'spin') {
        rotating = !rotating;
        flag('spin', rotating);
        return scene.spin(rotating);
      }
      if (k === 'measure' || k === 'example') {
        prevPair = 0;
        if (k === 'example') {
          v.tm = 7;
          return probe(29, 290);
        }
        return probe(el('a').valueAsNumber, el('b').valueAsNumber);
      }
      if (k === 'prev' || k === 'next') return contact(v.contact + (k === 'prev' ? -1 : 1));
      if (k === 'add') return pick(G.pose(v.i).all[Number(el('site').value) - 1]);
      if (k === 'clear') clear();
      else if (k === 'copyA' || k === 'copyB') v.i = k === 'copyA' ? 2 : 3;
      else if (['dual', 'left', 'right'].includes(k)) v.deck = k;
      else if (k === 'alpha' || k === 'beta') form(k === 'beta' ? 1 : 0);
      else if (k === 'space' || k === 'ribbon') {
        v.space = k === 'space';
        clear();
      } else if (k === 'one') {
        v.isolate = !v.isolate;
        clear();
      } else if (k.startsWith('tm-')) {
        const tm = Number(k.slice(3));
        v.tm = v.mode === 'whole' && v.tm === tm ? 0 : tm;
        if (v.mode === 'pair') R.fitPair(v);
        else clear();
      } else if (
        [
          'membrane',
          'cut',
          'labels',
          'contacts',
          'water',
          'map',
          'overlay',
          'isolate',
          'reference',
          'showSugar',
        ].includes(k)
      ) {
        v[k] = !v[k];
        if (k === 'water' && !v.water && v.points?.some((id) => G.pose(v.i).all[id - 1].type === 'water'))
          clear();
        if (k === 'map' && v.map) {
          v.isolate = true;
          clear();
        }
      } else return;
      paint();
    }
    on(root, 'click', (e) => {
      const b = e.target.closest('[data-g3]');
      if (b && !b.disabled) command(b.dataset.g3);
    });
    on(el('contact'), 'change', (e) => contact(Number(e.target.value)));
    on(el('pdb'), 'change', (e) => {
      v.i = Number(e.target.value);
      v.contact = 0;
      v.form = 0;
      v.map = v.overlay = false;
      clear();
      R.reset(v);
      paint();
    });
    on(el('sigma'), 'input', (e) => {
      v.sigma = e.target.valueAsNumber;
      text('sig', v.sigma.toFixed(1) + ' σ');
      scene.busy();
    });
    on(el('names'), 'toggle', lookup);
    on(el('residue'), 'change', named);
    for (const id of ['a', 'b'])
      on(el(id), 'keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          command('measure');
        }
      });
    paint();
    return {
      dispose() {
        abort.abort();
        scene.dispose();
      },
    };
  }
  S.Glut3Lab = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
