/* Regional measurements from Coull et al. (2021), supplements 2 and 3.
 * Surface boundaries are an illustrative registration on the reference
 * mesh, not original pad polygons, a thermogram or a personal simulation.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.Body;
  const clip = (x, lo, hi) => Math.max(lo, Math.min(x, hi));

  // One decision tree per measurement scheme, shared by WebGL and CPU.
  // Distances are mm in the static mesh. Pool left and right like the
  // published summaries. -1 denotes a surface outside our mapped regions.
  const split = (a, b, c, lim, low, high) => ({ a, b, c, lim, low, high });
  const x = (lim, left, right) => split(1, 0, 0, lim, left, right);
  const y = (lim, below, above) => split(0, 1, 0, lim, below, above);
  const z = (lim, back, front) => split(0, 0, 1, lim, back, front);
  function layout(temp) {
    const chest = temp ? z(0, 7, 4) : z(0, x(45, 8, 7), x(53, 2, 1));
    const back = x(42, 11, y(1104, 10, 9));
    const middle = temp ? z(0, 8, 5) : z(-38, back, z(52, 5, x(45, 4, 3)));
    const waist = temp ? z(0, 9, 6) : z(0, 12, 6);
    const trunk = y(953, -1, y(1018, waist, y(1190, middle, chest)));
    // Axillae and the proximal arm follow a sloped lateral boundary.
    const shoulder = temp ? z(-10, 2, 0) : 0;
    const upperArm = split(0, 0.142, 1, 137, temp ? 2 : 21, temp ? 0 : 20);
    const forearm = split(0, 0.294, 1, 276, temp ? 3 : 23, temp ? 1 : 22);
    const arm = y(
      893,
      temp ? 14 : 26,
      y(1060, forearm, y(1084, temp ? forearm : -1, y(1287, upperArm, shoulder))),
    );
    const torso = y(1415, y(1346, trunk, x(57, -1, trunk)), -1);
    const upper = y(1140, split(1, 0.145, 0, 323, torso, arm), x(160, torso, arm));
    // The leg bands leave the knee exposed between the collection pads.
    // Taper the lateral and medial sectors along the thigh centre line.
    const thigh = temp
      ? z(0, 12, 10)
      : split(1, -0.047, 1, 56, split(1, -0.047, -1, 56, 14, 15), split(1, -0.047, -1, 56, 13, 16));
    const shin = temp ? z(-27, 13, 11) : z(-31, 19, x(83, 18, 17));
    const ankle = temp ? shin : x(77, 24, 25);
    const lower = y(
      104,
      temp ? 15 : 27,
      y(157, ankle, y(425, shin, y(539, temp ? y(475, shin, thigh) : -1, thigh))),
    );
    return y(708, lower, y(797, x(194, lower, arm), y(1434, upper, -1)));
  }
  const sweatTree = layout(false),
    skinTree = layout(true);
  function regionAt(px, py, pz, temp = false) {
    let r = temp ? skinTree : sweatTree;
    const x = Math.abs(px) * 1000,
      y = py * 1000,
      z = pz * 1000;
    while (typeof r !== 'number') r = r.a * x + r.b * y + r.c * z < r.lim ? r.low : r.high;
    return r;
  }
  function glsl(r) {
    if (typeof r === 'number') return String(r);
    const numbers = [r.a, r.b, r.c].map((n) => n.toFixed(4));
    return `(dot(p,vec3(${numbers.join(',')}))<${r.lim.toFixed(3)}?${glsl(r.low)}:${glsl(r.high)})`;
  }

  const gradients = {
    sweat: [
      [58, 69, 145],
      [69, 154, 229],
      [39, 203, 204],
      [136, 220, 126],
      [255, 197, 78],
      [245, 85, 58],
    ],
    skin: [
      [58, 77, 164],
      [67, 177, 238],
      [58, 219, 191],
      [240, 220, 103],
      [254, 142, 58],
      [235, 62, 72],
    ],
    delta: [
      [59, 128, 237],
      [63, 207, 236],
      [143, 161, 177],
      [247, 165, 76],
      [244, 73, 52],
    ],
  };
  const limits = { sweat: [0, 625], skin: [30, 36.5] };
  const neutral = [83, 107, 128];
  function domain(mode, delta) {
    const edge = mode === 'sweat' ? 520 : 6;
    return delta ? [-edge, edge] : limits[mode];
  }
  function color(mode, n, delta = false) {
    const [min, max] = domain(mode, delta);
    const stops = gradients[delta ? 'delta' : mode];
    const t = clip((n - min) / (max - min), 0, 1) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(t));
    return stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * (t - i)));
  }
  function value(mode, region, group, phase) {
    const record = S.Studies.regions[mode][region].values[2 * phase + group];
    return record[mode === 'sweat' ? 2 : 0];
  }
  function tints(mode, column, cols, delta) {
    const data = new Float32Array(29 * 3);
    for (let i = -1; i < S.Studies.regions[mode].length; i++) {
      let rgb = neutral;
      if (i >= 0) {
        const measures = cols.map((c) => value(mode, i, c.group, c.phase));
        rgb = delta && column === 1 ? color(mode, measures[1] - measures[0], true) : color(mode, measures[column]);
      }
      for (let j = 0; j < 3; j++) data[3 * (i + 1) + j] = rgb[j] / 255;
    }
    return { tints: data, temperature: mode === 'skin' };
  }

  // The skin pass supplies lighting, silhouette and a 16-bit surface depth.
  // Reproject the nearest fragment before classifying any region. Boundaries
  // follow the body through orbit, magnification and side-by-side views.
  const shader = `#version 300 es
  precision highp float;
  precision highp sampler2DArray;
  uniform sampler2DArray uColor;
  uniform sampler2DArray uTags;
  uniform vec4 uFrame;
  uniform vec2 uSize;
  uniform mat3 uRot;
  uniform ivec2 uPick;
  uniform vec3 uTints[29];
  uniform bool uTemperature;
  uniform int uSelected;
  out vec4 result;
  int region(vec3 p){
    p.x=abs(p.x);
    p.y+=.86;
    p*=1000.;
    if(uTemperature)return ${glsl(skinTree)};
    return ${glsl(sweatTree)};
  }
  void main(){
    bool picking=uPick.x>=0;
    ivec2 pt=picking?uPick:ivec2(gl_FragCoord.xy);
    vec4 lit=texelFetch(uColor,ivec3(pt,0),0);
    if(lit.a<=0.){result=vec4(0.);return;}
    vec4 tag=texelFetch(uTags,ivec3(pt,0),0);
    vec2 xy=((vec2(pt)+.5)/uSize*2.-1.)/uFrame.zw-uFrame.xy;
    float depth=(lit.a*256.+tag.a)/257.;
    vec3 body=transpose(uRot)*vec3(xy,depth*2.-1.);
    int site=region(body);
    if(picking){
      result=vec4(float(site+2)/255.,0.,0.,1.);
      return;
    }
    bool activeSite=site>=0&&site==uSelected;
    float shade=dot(lit.rgb,vec3(.27,.60,.13));
    vec3 color=uTints[site+1]*clamp(.50+1.13*shade,.51,1.11);
    color+=vec3(.075,.12,.15)*tag.b;
    if(site<0)color*=.69;
    float boundary=length(vec2(dFdx(float(site)),dFdy(float(site))));
    if(boundary>.1)color=mix(color,activeSite?vec3(.95,.99,.99):vec3(.06,.11,.17),activeSite?.74:.21);
    result=vec4(min(vec3(1.),color),1.);
  }`;
  function uniforms(gl, mix, s) {
    gl.uniform3fv(mix.uTints, s.tints);
    gl.uniform1i(mix.uTemperature, +s.temperature);
    gl.uniform1i(mix.uSelected, s.focus);
  }
  function paint(f, s, buffer, image, ids) {
    const { width: w, height: h, m } = f;
    const rgba = image.data,
      c = buffer.rgba;
    rgba.fill(0);
    ids.fill(0);
    for (let i = 0; i < ids.length; i++) {
      if (!buffer.ids[i]) continue;
      const xx = ((i % w) + 0.5 - w * 0.5) / f.scale - f.x;
      const yy = (h * 0.5 - 0.5 - Math.floor(i / w)) / f.scale - f.y;
      const zz = buffer.depth[i];
      const site = regionAt(
        m[0] * xx + m[1] * yy + m[2] * zz,
        0.86 + m[4] * yy + m[5] * zz,
        m[6] * xx + m[7] * yy + m[8] * zz,
        s.temperature,
      );
      const active = site >= 0 && s.focus === site,
        j = i * 4,
        index = 3 * (site + 1);
      ids[i] = site + 2;
      const edge = (ids[i - 1] && ids[i] !== ids[i - 1]) || (ids[i - w] && ids[i] !== ids[i - w]);
      const shade = clip(130 + 1.1 * (c[j] * 0.27 + c[j + 1] * 0.6 + c[j + 2] * 0.13), 125, 280);
      for (let k = 0; k < 3; k++) {
        let n = s.tints[index + k] * shade + c[j + 3] * (k === 0 ? 0.075 : 0.135);
        if (site < 0) n *= 0.69;
        if (edge) n = active ? n * 0.26 + 186 : n * 0.79 + 6;
        rgba[j + k] = n;
      }
      rgba[j + 3] = 255;
    }
  }
  const overlay = { shader, uniforms, paint };

  const terms = {
    sweat: [
      '어깨',
      '윗가슴 바깥',
      '윗가슴 안쪽',
      '배 바깥',
      '배 안쪽',
      '옆구리',
      '아랫배',
      '등 위쪽 바깥',
      '등 위쪽 중앙',
      '등 중간 바깥 위',
      '등 중간 바깥 아래',
      '등 중간 중앙',
      '등 아래쪽',
      '허벅지 앞',
      '허벅지 안쪽',
      '허벅지 뒤',
      '허벅지 바깥',
      '종아리 바깥',
      '종아리 안쪽',
      '종아리 뒤',
      '위팔 앞',
      '위팔 뒤',
      '아래팔 앞',
      '아래팔 뒤',
      '발목 안쪽',
      '발목 바깥',
      '손',
      '발',
    ],
    skin: [
      '위팔 앞',
      '아래팔 앞',
      '위팔 뒤',
      '아래팔 뒤',
      '가슴',
      '배',
      '아랫배',
      '등 위쪽',
      '등 중간',
      '등 아래쪽',
      '허벅지 앞',
      '정강이',
      '허벅지 뒤',
      '종아리 뒤',
      '손',
      '발',
    ],
  };
  const rear = { sweat: [7, 8, 9, 10, 11, 12, 15, 19, 21, 23], skin: [2, 3, 7, 8, 9, 12, 13] };
  // Transfer the current region when switching instruments. The finer
  // sweat pad map has no unique inverse for a large thermography region.
  const peer = {
    sweat: [0, 4, 4, 5, 5, 5, 6, 7, 7, 8, 8, 8, 9, 10, 10, 12, 10, 11, 11, 13, 0, 2, 1, 3, 11, 11, 14, 15],
    skin: [20, 22, 21, 23, 2, 4, 6, 8, 11, 12, 13, 18, 15, 19, 26, 27],
  };
  function orientation(mode, site) {
    if (mode === 'sweat' && [5, 14, 16, 17, 25].includes(site)) return site === 14 ? 0.67 : 1.24;
    return rear[mode].includes(site) ? Math.PI + 0.045 : 0.045;
  }
  const rgb = (c) => 'rgb(' + c.join(',') + ')';
  const fmt = (n) => n.toFixed(1).replace('-', '−');
  const change = (n) => (n > 0.049 ? '+' : '') + fmt(n);
  const badge = (i) => `<b class="w-rg-badge">${i ? 'B' : 'A'}</b>`;
  function markup({ t }) {
    const button = (key, str, label = str) =>
      `<button type="button" data-rg="${key}" aria-label="${label}" title="${label}">${str}</button>`;
    const ages = [t('18–30세', '18–30 yr'), t('60–80세', '60–80 yr')];
    const controls = [0, 1]
      .map(
        (i) => `<div data-rg-column="${i}">
     ${badge(i)}
     <select data-rg-group="${i}" aria-label="${i ? 'B' : 'A'} · ${t('연령', 'Age')}">
       ${ages.map((a, g) => `<option value="${g}">${a}</option>`).join('')}
     </select>
     <select data-rg-phase="${i}" aria-label="${i ? 'B' : 'A'} · ${t('시점', 'Time point')}"></select>
     <output data-rg-value="${i}"></output>
    </div>`,
      )
      .join('');
    return `<section id="w-region">
      <div class="w-rg-tools">
        <div>${button('sweat', t('발한율', 'Sweat rate'))}${button('skin', t('피부 온도', 'Skin temp.'))}</div>
        <div>${button('absolute', t('측정값', 'Values'))}${button('delta', t('차이', 'B − A'))}</div>
      </div>
      <div class="w-rg-stage">
        <div class="w-rg-cols">${controls}</div>
        <div id="w-rg-canvas" role="img" tabindex="0" aria-label="${t('인체 두 개를 함께 드래그해 돌리고 부위를 선택하세요. 방향키로 회전하고 더하기와 빼기로 확대 및 축소합니다.', 'Drag to orbit both bodies and select a site. Use arrow keys to rotate, plus and minus to zoom.')}"></div>
        <div class="w-rg-nav">
          ${button('front', t('앞', 'Front'))}${button('back', t('뒤', 'Back'))}
          ${button('out', '−', t('축소', 'Zoom out'))}${button('reset', '1×', t('시점 초기화', 'Reset view'))}${button('in', '+', t('확대', 'Zoom in'))}
        </div>
        <div class="w-rg-scale"></div>
      </div>
      <div class="w-rg-rail">
        <div class="w-rg-preset">
          ${button('ages', t('연령 비교', 'By age'))}
          ${button('periods', t('휴식 → 걷기', 'Rest → walk'))}
          ${button('swap', '⇄', t('두 조건 맞바꾸기', 'Swap conditions'))}
        </div>
        <div class="w-rg-detail" aria-live="polite"></div>
        <div class="w-rg-method"></div>
        <div class="w-rg-rank"></div>
        <p class="w-rg-credit">Coull et al. · <i>Eur J Appl Physiol</i> (2021) · <span>DOI 10.1007/s00421-020-04503-5</span><br>${t('보충 표 2·3의 집단 통계를 3D에 근사 배치했습니다.', 'Group statistics from supplements 2 & 3, placed approximately on the 3D surface.')} CC BY 4.0</p>
      </div>
    </section>`;
  }
  function create(dialog, { t }) {
    const el = dialog.querySelector('#w-region');
    const find = (sel) => el.querySelector(sel);
    const btn = (k) => find(`[data-rg="${k}"]`);
    const canvas = find('#w-rg-canvas'),
      rail = find('.w-rg-rail');
    const bd = B.create(canvas, { skinOverlay: overlay });
    const scale = find('.w-rg-scale'),
      details = find('.w-rg-detail');
    const periods = {
      sweat: [t('휴식', 'Rest'), t('걷기', 'Walk')],
      skin: [
        t('시작', 'Baseline'),
        t('휴식 · 패드 전', 'Rest · pre-pad'),
        t('휴식 · 패드 후', 'Rest · post-pad'),
        t('걷기 · 패드 전', 'Walk · pre-pad'),
        t('걷기 · 패드 후', 'Walk · post-pad'),
      ],
    };
    const cols = [
      { group: 0, phase: 1 },
      { group: 1, phase: 1 },
    ];
    let mode = 'sweat',
      selected = 8,
      delta = false;
    let view = { ...B.initialView(), yaw: orientation(mode, selected) };
    let snapshot,
      raf = 0,
      disposed = false;
    const data = () => S.Studies.regions[mode];
    const name = (i) => t(terms[mode][i], data()[i].site);
    const unit = () => (mode === 'sweat' ? 'g/m²/h' : '°C');
    const pair = (i) => cols.map((c) => value(mode, i, c.group, c.phase));
    const difference = (i) => {
      const [a, b] = pair(i);
      return b - a;
    };
    const markers = [0, 1].map(() => {
      const marker = document.createElement('i');
      marker.className = 'w-rg-marker';
      marker.hidden = true;
      canvas.appendChild(marker);
      return marker;
    });
    // Anchor to a front-facing vertex near the site centre and check the
    // rendered ID. Never mark a patch hidden by the arm or around a bend.
    const patchCache = new Map();
    function anchor(f) {
      if (!f || selected < 0) return null;
      const key = mode + selected;
      if (!patchCache.has(key)) {
        const points = [[], []];
        const { vertices: v } = B.anatomy().layers[0];
        for (let j = 0; j < v.length; j += 12) {
          if (regionAt(v[j], v[j + 1], v[j + 2], mode === 'skin') === selected)
            points[Number(v[j] < 0)].push(v.subarray(j, j + 6));
        }
        patchCache.set(
          key,
          points.map((vertices) => {
            const mean = [0, 1, 2].map((k) => vertices.reduce((sum, p) => sum + p[k], 0) / (vertices.length || 1));
            return vertices.map((p) => ({ p, r: Math.hypot(...mean.map((v, k) => p[k] - v)) }));
          }),
        );
      }
      const candidates = [];
      for (const group of patchCache.get(key)) {
        let best = Infinity,
          xy;
        for (const { p, r } of group) {
          const dot = f.m[2] * p[3] + f.m[5] * p[4] + f.m[8] * p[5];
          const score = r + 0.03 * (1 - dot);
          if (dot < 0.18 || score >= best) continue;
          const [x, y] = f.project(p);
          if (x < 4 || y < 4 || x >= f.width - 4 || y >= f.height - 4) continue;
          best = score;
          xy = [x, y];
        }
        if (xy) candidates.push({ xy, best });
      }
      for (const { xy } of candidates.sort((a, b) => a.best - b.best))
        if (bd.pick(...xy)?.region === selected) return xy;
      return null;
    }
    function draw(moving = false) {
      if (disposed) return;
      root.cancelAnimationFrame(raf);
      raf = root.requestAnimationFrame(() => {
        if (disposed) return;
        const f = bd.draw(view, snapshot, moving);
        const pt = moving ? null : anchor(f);
        markers.forEach((marker, index) => {
          marker.hidden = !pt;
          if (pt) {
            marker.style.left = pt[0] + index * f.width + 'px';
            marker.style.top = pt[1] + 'px';
          }
        });
        btn('reset').textContent = Number(view.zoom.toFixed(1)) + '×';
      });
    }
    function legend(diff) {
      const [lo, hi] = domain(mode, diff);
      const gradient = gradients[diff ? 'delta' : mode].map(rgb).join(',');
      return `<div>${delta ? (diff ? 'B − A' : 'A') : ''} <span>${lo}</span><i style="background:linear-gradient(90deg,${gradient})"></i>${diff ? '+' : ''}${hi} ${unit()}</div>`;
    }

    function describe() {
      const i = selected;
      snapshot.focus = i;
      const valid = i >= 0;
      const vals = valid ? pair(i) : [];
      const labels = valid ? [fmt(vals[0]), fmt(vals[1])] : ['—', '—'];
      if (valid && delta) labels[1] = change(difference(i));
      for (const n of [0, 1]) find(`[data-rg-value="${n}"]`).textContent = (delta && n ? 'Δ ' : '') + labels[n];
      for (const item of el.querySelectorAll('[data-rg-site]'))
        item.setAttribute('aria-pressed', String(Number(item.dataset.rgSite) === i));
      const sweat = mode === 'sweat';
      const stat = sweat ? t('중앙값 · 최솟값–최댓값', 'Median · range') : t('평균 ± 표준편차', 'Mean ± SD');
      const select = `<select id="w-rg-site" aria-label="${t('측정 부위', 'Measurement site')}">
       <option value="-1" disabled>${t('자료 없는 부위', 'Unmapped site')}</option>
       ${data()
         .map((_, s) => `<option value="${s}">${name(s)}</option>`)
         .join('')}
      </select>`;
      let body = `<p>${t('회색은 이 연구에서 지도에 표시할 값이 없는 영역입니다. 몸을 돌려 색칠된 부위를 선택하세요.', 'Gray areas have no mapped measurement. Turn the bodies and choose a colored site.')}</p>`;
      if (valid) {
        const rows = cols
          .map((c, n) => {
            const row = data()[i].values[2 * c.phase + c.group];
            const str = sweat ? fmt(row[0]) + '–' + fmt(row[1]) : '± ' + fmt(row[1]);
            return `<div class="w-rg-row">${badge(n)} <strong>${fmt(vals[n])}</strong> <span>${str}</span></div>`;
          })
          .join('');
        const duplicate = sweat && [15, 16, 17, 19].includes(i) && cols.some((c) => c.phase === 0);
        const diff = difference(i);
        body = `<div class="w-rg-stat">${stat} <span>${unit()}</span></div>${rows}
         <div class="w-rg-diff">B − A <strong style="color:${diff > 0 ? '#ffba75' : diff < 0 ? '#76d7fd' : 'inherit'}">${change(diff)} ${unit()}</strong></div>
         ${duplicate ? `<p class="w-rg-flag">${t('휴식 표에서 허벅지와 종아리의 해당 통계가 중복됩니다. 출판된 값을 그대로 표시합니다.', 'Rest table repeats these statistics across the thigh and lower leg. Values shown as published.')}</p>` : ''}`;
      }
      const hadFocus = document.activeElement === find('#w-rg-site');
      details.innerHTML = select + body;
      const menu = find('#w-rg-site');
      menu.value = String(i);
      if (hadFocus) menu.focus({ preventScroll: true });
      draw();
    }
    function methods() {
      const sweat = mode === 'sweat';
      const note = sweat
        ? t('28곳 · 발한율', '28 sites · Sweat rate')
        : t('16곳 · 피부 온도', '16 sites · Skin temperature');
      const how = sweat
        ? t(
            '각 구간 마지막 5분간 패드로 채취했습니다. 상·하체는 다른 날 측정했습니다. 이 값을 더해 전신 땀의 양을 구할 수 없습니다.',
            'Pads collected sweat in the last 5 min of each period. Upper and lower body were studied on separate days. Do not sum to obtain a whole-body loss.',
          )
        : t(
            '우측 적외선 측정을 양쪽에 표시했습니다. 논문 그림 7은 각 10명입니다. 패드 전후 피부 온도로 심부 체온을 알 수 없습니다.',
            'Right-side infrared values are mirrored. Figure 7 reports 10 per group. Pre- and post-pad skin temperatures do not measure core temperature.',
          );
      find('.w-rg-method').innerHTML = `<b>${note} · 32 °C / 50% RH</b>
        <p>${t('남성 28명이 참여한 연구의 집단 통계입니다. 개인 예측값과 분리됩니다. 회색은 자료 없음입니다.', 'Study aggregates from a trial of 28 men. Separate from personal projections. Gray indicates no mapped data.')}</p>
        <details><summary>${t('측정과 해석', 'Methods & limitations')}</summary>
        <p>${t('활동적인 서유럽 백인 남성 각 14명이 30분 앉아서 쉰 뒤 30분간 3.5 km/h로 걸었습니다. 대사 열생산 200 W/m²에 맞춰 경사를 조절했습니다.', 'Each group enrolled 14 active White Western European men. After 30 min seated, they walked for 30 min at 3.5 km/h with incline set for 200 W/m² metabolic heat production.')}</p>
        <p>${how}</p>
        <p>${t('부위 경계는 근사 위치입니다. 좌우를 대칭으로 표시하며 B − A는 두 통계의 단순 차이입니다. 연령의 인과 효과나 통계적 유의성을 뜻하지 않습니다.', 'Regions are approximate and mirrored. B − A subtracts group summaries. It does not establish a causal age effect or statistical significance.')}</p></details>`;
    }
    function rank() {
      const items = data()
        .map((_, i) => ({ i, d: difference(i) }))
        .sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
      const max = Math.max(1, Math.abs(items[0].d));
      find('.w-rg-rank').innerHTML =
        `<div>${t('차이가 큰 부위부터', 'Largest differences first')} <span>B − A · ${unit()}</span></div>` +
        items
          .map(
            ({ i, d }) =>
              `<button type="button" data-rg-site="${i}" style="--span:${(Math.abs(d) / max) * 50}%"><span>${name(i)}</span><i class="${d < 0 ? 'neg' : 'pos'}"></i>${change(d)}</button>`,
          )
          .join('');
    }
    function refresh(changedMode = false) {
      for (const key of ['skin', 'sweat', 'absolute', 'delta'])
        btn(key).setAttribute('aria-pressed', String(key === mode || key === (delta ? 'delta' : 'absolute')));
      cols.forEach((c, i) => {
        find(`[data-rg-group="${i}"]`).value = String(c.group);
        const phase = find(`[data-rg-phase="${i}"]`);
        if (changedMode)
          phase.innerHTML = periods[mode].map((p, n) => `<option value="${n}">${p}</option>`).join('');
        phase.value = String(c.phase);
      });
      if (changedMode) methods();
      scale.innerHTML = legend(false) + (delta ? legend(true) : '');
      snapshot = {
        ...tints(mode, 1, cols, delta),
        reference: tints(mode, 0, cols, delta),
        levels: [1, 0, 0, 0, 0, 0, 0, 0],
        reveal: false,
      };
      rank();
      describe();
    }
    function choose(i, turn) {
      if (turn) {
        view = { ...B.initialView(), yaw: orientation(mode, i) };
        rail.scrollTop = 0;
      }
      selected = i;
      describe();
    }
    function centerZoom(zoom, dx = 0, dy = 0) {
      const cur = view.zoom;
      view.zoom = clip(zoom, 1, 4);
      const k =
        (1 / cur - 1 / view.zoom) /
        B.frame({ ...view, zoom: 1 }, canvas.clientWidth / 2, canvas.clientHeight).scale;
      const span = 1 - 1 / view.zoom;
      view.x = clip(view.x - dx * k, -0.38 * span, 0.38 * span);
      view.y = clip(view.y + dy * k, -0.98 * span, 0.98 * span);
    }
    function action(k) {
      if (k === 'sweat' || k === 'skin') {
        if (mode === k) return;
        selected = selected < 0 ? -1 : peer[mode][selected];
        for (const c of cols) c.phase = k === 'skin' ? (c.phase ? 3 : 1) : Number(c.phase >= 3);
        mode = k;
        rail.scrollTop = 0;
        refresh(true);
        return;
      }
      if (k === 'delta' || k === 'absolute') delta = k === 'delta';
      else if (k === 'swap') cols.reverse();
      else if (k === 'ages') {
        cols[0].group = 0;
        cols[1] = { ...cols[0], group: 1 };
      } else if (k === 'periods') {
        cols[0].phase = mode === 'sweat' ? 0 : 1;
        cols[1] = { ...cols[0], phase: mode === 'sweat' ? 1 : 3 };
      } else {
        if (k === 'in' || k === 'out') centerZoom(view.zoom * (k === 'in' ? 1.25 : 0.8));
        else
          view = {
            ...B.initialView(),
            yaw:
              k === 'reset' && selected >= 0
                ? orientation(mode, selected)
                : k === 'front'
                  ? 0.045
                  : Math.PI + 0.045,
          };
        draw();
        return;
      }
      refresh();
    }

    el.addEventListener('click', (e) => {
      const item = e.target.closest('button');
      if (item?.dataset.rgSite !== undefined) {
        choose(Number(item.dataset.rgSite), true);
        find('#w-rg-site').focus({ preventScroll: true });
      } else if (item?.dataset.rg) action(item.dataset.rg);
    });
    el.addEventListener('change', (e) => {
      const n = Number(e.target.value),
        d = e.target.dataset;
      if (e.target.id === 'w-rg-site') choose(n, true);
      else {
        if (d.rgGroup !== undefined) cols[d.rgGroup].group = n;
        if (d.rgPhase !== undefined) cols[d.rgPhase].phase = n;
        refresh();
      }
    });
    const zoomAt = (x, y, factor) => {
      const r = canvas.getBoundingClientRect();
      centerZoom(view.zoom * factor, ((x - r.left) % (r.width / 2)) - r.width / 4, y - r.top - r.height / 2);
    };
    let timer;
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode ? 0.04 : 0.002)));
        draw(true);
        root.clearTimeout(timer);
        timer = root.setTimeout(() => draw(), 130);
      },
      { passive: false },
    );
    const fingers = new Map();
    let drag = false;
    const distance = () => {
      const [a, b] = fingers.values();
      return Math.max(10, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || fingers.size >= 2) return;
      canvas.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, e);
      drag = fingers.size === 2;
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = fingers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.clientX,
        dy = e.clientY - p.clientY;
      if (!drag && Math.hypot(dx, dy) < 4) return;
      drag = true;
      const pinch = fingers.size === 2 ? distance() : 0;
      fingers.set(e.pointerId, e);
      if (pinch) {
        const [a, b] = fingers.values();
        zoomAt((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2, distance() / pinch);
      } else {
        view.yaw += dx * 0.012;
        if (view.zoom > 1.03) {
          const m = 0.98 * (1 - 1 / view.zoom);
          view.y = clip(view.y - dy / B.frame(view, canvas.clientWidth / 2, canvas.clientHeight).scale, -m, m);
        } else view.pitch = clip(view.pitch + dy * 0.006, -0.46, 0.46);
      }
      draw(true);
    });
    function end(e) {
      if (!fingers.delete(e.pointerId)) return;
      if (!drag && e.type === 'pointerup') {
        const r = canvas.getBoundingClientRect();
        const hit = bd.pick(e.clientX - r.left, e.clientY - r.top);
        if (hit) {
          rail.scrollTop = 0;
          choose(hit.region, false);
        }
      }
      if (!fingers.size) draw();
    }
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(ev, end);
    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') view.yaw += e.key === 'ArrowLeft' ? -0.24 : 0.24;
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const dir = e.key === 'ArrowUp' ? 1 : -1;
        if (view.zoom > 1) {
          const m = 0.98 * (1 - 1 / view.zoom);
          view.y = clip(view.y - 0.09 * dir, -m, m);
        } else view.pitch = clip(view.pitch - 0.08 * dir, -0.46, 0.46);
      } else if (['+', '=', '-', '0'].includes(e.key))
        action(e.key === '0' ? 'reset' : e.key === '-' ? 'out' : 'in');
      else return;
      e.preventDefault();
      draw();
    });
    const obs = new ResizeObserver(() => draw());
    obs.observe(canvas);
    refresh(true);
    return {
      dispose() {
        disposed = true;
        obs.disconnect();
        root.clearTimeout(timer);
        root.cancelAnimationFrame(raf);
        bd.dispose();
      },
    };
  }
  S.SurfaceMap = Object.freeze({ regionAt, tints, overlay, value, markup, create });
})(globalThis);
