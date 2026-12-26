/* A macroscopic atlas study inside the glucose / microscopy lab. */
(function (S) {
  'use strict';
  const P = S.Pancreas,
    V = S.WorldView;
  const colors = ['#ffb369', '#70edda', '#ff796f', '#83b4ff', '#df9777', '#eb7896'];
  const layers = (t) => [
    t('췌장 실질', 'Pancreas'),
    t('췌관', 'Duct'),
    t('동맥', 'Arteries'),
    t('정맥', 'Veins'),
    t('십이지장', 'Duodenum'),
    t('비장', 'Spleen'),
  ];
  const btn = (k, s, label = s) => `<button type="button" data-pn="${k}" aria-label="${label}">${s}</button>`;
  const icon = (k, name, label) => btn(k, V.icon(name, 15), label);
  function toolbar(t) {
    const options = [t('표면', 'Surface'), t('투시창', 'Window'), t('안쪽', 'Inside'), t('절단', 'Cut')];
    return `<div id="pn-tools">
    <div class="ch-pills" role="group" aria-label="${t('실질 표시', 'Parenchyma view')}">${options.map((s, i) => btn('mode' + i, s)).join('')}</div>
    ${btn('csv', V.icon('data', 14) + ' CSV', t('표면 거리와 단면 CSV', 'Surface distance and section CSV'))}
   </div>`;
  }
  function markup(t) {
    return `<section id="pn-card">
    <section class="pn-left">
     <div id="pn-stage">
      <canvas id="pn-image" tabindex="0" role="img" aria-label="${t('3D 췌장 · 화살표로 회전, Shift와 화살표로 창 이동, 더하기와 빼기로 확대와 축소, Enter로 중앙 측정', '3D pancreas · arrows rotate, Shift and arrows move window, plus and minus zoom, Enter samples centre')}"></canvas>
      <canvas id="pn-marks" aria-hidden="true"></canvas>
      <div id="pn-empty" hidden>${t('남은 쪽에 표시할 구조가 없습니다. 절단 위치나 층을 바꿔 보세요.', 'No visible surface on this side. Move the cut or change layers.')}</div>
      <div class="pn-badge"><b>${t('췌장', 'Pancreas')}</b><span id="pn-status" role="status"></span>${btn('retry', t('다시 시도', 'Retry'))}</div>
      <div class="pn-zoom">${icon('out', 'remove', t('축소', 'Zoom out'))}<output id="pn-power"></output>${icon('in', 'add', t('확대', 'Zoom in'))}${icon('reset', 'reset', t('시점 초기화', 'Reset view'))}</div>
      <div class="pn-cut-tools" hidden>
       ${btn('flip', t('반대쪽', 'Flip'), t('반대쪽 절단면 보기', 'Show the other cut face'))}
       ${btn('align', t('단면 정면', 'Face on'))}
      </div>
      <div class="pn-views">${btn('front', t('앞', 'Front'))}${btn('back', t('뒤', 'Back'))}${btn('above', t('위', 'Top'))}</div>
     </div>
     <div id="pn-strip" hidden>
      <div><span id="pn-kept"></span><b id="pn-volume"></b></div>
      <div class="pn-area-graph">
       <canvas id="pn-profile" aria-hidden="true"></canvas>
       <input type="range" id="pn-saw" step="0.1" aria-label="${t('실질 단면적 곡선 위 절단 위치 (mm)', 'Cut position on the parenchyma area curve (mm)')}">
      </div>
      <div class="pn-offset-box"><span>${t('절단 위치', 'Position')}</span><output for="pn-saw" id="pn-offset"></output></div>
     </div>
     <div id="pn-controls">
      <div class="pn-layers" role="group" aria-label="${t('장기와 혈관 표시', 'Organ and vessel layers')}">
       ${layers(t)
         .map((name, i) => btn('layer' + i, `<i style="--tone:${colors[i]}"></i>${name}`, name))
         .join('')}
      </div>
      <div class="pn-sliders">
       <label for="pn-radius"><span>${t('투시창 반경', 'Radius')}</span><input id="pn-radius" min="10" max="65" value="36" step="1" type="range"><output for="pn-radius" id="pn-size"></output></label>
       <label for="pn-light"><span>${t('조명', 'Light')}</span><input id="pn-light" min="-180" max="180" value="0" step="1" type="range"><output for="pn-light" id="pn-angle"></output></label>
      </div>
      <p id="pn-tip"></p>
     </div>
    </section>
    <section class="pn-right">
     <div class="ch-line">
       <h3>${t('선택한 구조', 'Selected structure')}</h3>
       ${btn('solo', t('단독 보기', 'Isolate'))}
     </div>
     <select aria-label="${t('췌장과 주변 구조', 'Pancreas and neighbours')}" id="pn-part"></select>
     <div class="pn-stats">
      <div><span>${t('췌관 표면까지', 'To duct surface')}</span><b id="pn-distance"></b></div>
      <div><span>${t('실질 단면적', 'Pancreas section')}</span><b id="pn-area"></b></div>
     </div>
     <div class="ch-line pn-slice-h">
       <h4>${t('시상 단면', 'Sagittal section')}</h4>
       ${btn('guide', t('절단선', 'Contours'))}
       ${btn('locate', t('선택점으로', 'To point'))}
     </div>
     <canvas id="pn-plane" role="img" tabindex="0"></canvas>
     <label for="pn-x" class="pn-axis"><span>${t('오른쪽', 'Right')}</span><input type="range" min="-67" max="115" step="0.1" id="pn-x" aria-label="${t('시상면 위치 (mm)', 'Sagittal position in mm')}"><span>${t('왼쪽', 'Left')}</span></label>
     <div class="ch-line pn-values"><output id="pn-level" for="pn-x"></output><span id="pn-duct"></span></div>
     <div class="ch-pills" id="pn-scales" role="group" aria-label="${t('단면 확대', 'Section scale')}">
      ${btn('scale0', t('전체 단면', 'All'))}
      ${btn('scale1', t('췌장 맞춤', 'Fit pancreas'))}
      ${btn('scale2', t('국소 3×', 'Local 3×'))}
     </div>
     <p id="pn-probe-note" role="status"></p>
     <div class="pn-next">
      ${btn('islet', t('이자섬 68단면 열기', 'Open 68 islet planes') + V.icon('more', 14), t('다른 표본의 이자섬 단면', 'Islet planes in a separate specimen'))}
      ${btn('blood', t('혈액 반응', 'Blood response'))}
     </div>
     <p>${t('현미경 조직과 혈액 검사는 이 장기와 별개의 자료입니다.', 'The microscopy field and blood studies are independent of this organ.')}</p>
     <details class="pn-credit">
      <summary>${t('자료와 측정 범위', 'Sources and measurements')}</summary>
      <p>${t('3D에서 숨겨둔 구조도 단면에 포함됩니다. 거리는 선택한 표면점과 췌관 표면 사이의 최단 직선입니다.', 'Sections include layers hidden in 3D. Distance is the shortest straight line from the probe to the duct surface.')}</p>
      <p>BodyParts3D v4.0 © DBCLS · CC BY 4.0 · <span id="pn-count"></span></p>
      <p>${t('원본 아틀라스에서 24개 구조를 골랐습니다. 색, 광택과 투시창은 탐색을 위한 표현입니다. 조직의 일부가 겹치거나 혈관이 중간에 끝납니다. 치수는 참조 메시에서 계산한 값이며 개인에게 적용할 수 없습니다.', '24 atlas structures. Colours, gloss and the viewing window are illustrative. Some surfaces overlap and vessels end at model boundaries. Measurements describe only this reference mesh.')}</p>
     </details>
    </section>
   </section>`;
  }

  function pen(canvas) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w < 2 || h < 2) return null;
    const d = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(w * d),
      height = Math.round(h * d);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const g = canvas.getContext('2d');
    g.setTransform(width / w, 0, 0, height / h, 0, 0);
    g.clearRect(0, 0, w, h);
    g.font = '600 11px system-ui,sans-serif';
    return { w, h, g };
  }
  function line(g, a, b, color, width = 1) {
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  }
  function dot(g, [x, y], tone, rad = 4) {
    g.beginPath();
    g.arc(x, y, rad, 0, 2 * Math.PI);
    g.lineWidth = 1.7;
    g.strokeStyle = '#0b1822';
    g.fillStyle = tone;
    g.fill();
    g.stroke();
  }
  function ruler(g, s, x, y) {
    const mm = [1, 2, 5, 10, 20, 50].filter((v) => v * s < 79).pop() || 1;
    const right = x + mm * s,
      color = '#e6f4fa';
    g.save();
    g.shadowColor = '#020609';
    g.shadowBlur = 4;
    g.fillStyle = color;
    g.textAlign = 'left';
    g.fillText(mm + ' mm', x, y - 8);
    line(g, [x, y], [right, y], color, 1.5);
    for (const a of [x, right]) line(g, [a, y - 4], [a, y + 2], color, 1.5);
    g.restore();
  }
  function trace(g, row, project) {
    g.beginPath();
    for (const loop of row.loops) {
      const p = project(loop[0]);
      g.moveTo(p[0], p[1]);
      for (let i = 1; i < loop.length; i++) {
        const q = project(loop[i]);
        g.lineTo(q[0], q[1]);
      }
    }
  }
  function plane(canvas, t, cut, sample, level, anchor, anterior) {
    const frame = pen(canvas);
    if (!frame) return null;
    const { g, w, h } = frame;
    const linked = sample && Math.abs(sample.point[0] - cut.x) < 1e-5;
    const map = S.PancreasSlice.planeFrame(cut, w, h, anchor, level === 2 ? 3 : 1, level === 0, anterior);
    const { scale: s, project } = map;
    const origin = project([0, 0, 0]);
    const mm = s > 12 ? 1 : s > 5 ? 5 : 10;
    const cell = mm * s;
    if (!(cell > 0)) return null;
    for (let x = origin[0] % cell; x < w; x += cell) line(g, [x, 0], [x, h], '#183141', 0.7);
    for (let y = origin[1] % cell; y < h; y += cell) line(g, [0, y], [w, y], '#183141', 0.7);
    const order = [5, 4, 0, 3, 2, 1];
    for (const layer of order)
      for (const row of cut.result) {
        if (row.part.layer !== layer || !row.loops.length) continue;
        const color = colors[layer];
        trace(g, row, project);
        g.fillStyle = color + (layer === 0 ? '73' : layer < 4 ? 'c8' : '49');
        if (row.area !== null) g.fill('evenodd');
        g.lineWidth = layer === 1 ? 1.75 : 1.2;
        g.strokeStyle = color;
        g.stroke();
      }
    if (linked) {
      const p = project(sample.point);
      dot(g, p, '#fff7d3');
    }
    g.fillStyle = '#b2c9d6';
    g.textAlign = 'left';
    g.fillText(anterior > 0 ? t('뒤', 'P') : t('앞', 'A'), 9, 16);
    g.textAlign = 'right';
    g.fillText(anterior > 0 ? t('앞', 'A') : t('뒤', 'P'), w - 9, 16);
    ruler(g, s, 10, h - 10);
    return map;
  }

  function overlay(canvas, t, view, cut, sample, guide) {
    const layer = pen(canvas);
    if (!layer) return;
    const { g, w, h } = layer,
      c = P.frame(view, w, h);
    if (view.mode === 1 && !view.solo && view.layers[0]) {
      const [x, y] = c.lens,
        r = c.radius;
      g.beginPath();
      g.arc(x, y, r, 0, 2 * Math.PI);
      g.lineWidth = 3;
      g.strokeStyle = '#07182791';
      g.stroke();
      g.lineWidth = 1.25;
      g.strokeStyle = '#8be4dcdd';
      g.stroke();
      for (let j = 0; j < 32; j++) {
        const a = (j * Math.PI) / 16,
          u = Math.cos(a),
          v = Math.sin(a),
          k = j % 8 === 0 ? 8 : 3;
        line(g, [x + (r - k) * u, y + (r - k) * v], [x + r * u, y + r * v], '#b7fff4b7', 1.2);
      }
      dot(g, [x + r * Math.SQRT1_2, y + r * Math.SQRT1_2], '#80e1d4', 5);
    }
    if (guide) {
      for (const row of cut.result)
        if (P.visible(view, row.part)) {
          trace(g, row, c.project);
          g.strokeStyle = '#071725bf';
          g.lineWidth = 3.6;
          g.stroke();
          g.strokeStyle = row.part.layer === 0 ? '#ffe79a' : colors[row.part.layer];
          g.lineWidth = 1.6;
          g.stroke();
        }
    }
    if (sample && (view.mode !== 3 || (sample.point[0] - cut.x) * view.face <= 1e-5)) {
      const a = c.project(sample.point),
        b = c.project(sample.near.other);
      if (!view.solo && view.layers[1] && sample.near.distance > 0.01) {
        line(g, a, b, '#052033bd', 3.5);
        g.setLineDash([4, 2.6]);
        line(g, a, b, '#fcfcd4', 1.6);
        g.setLineDash([]);
        dot(g, b, colors[1], 4.6);
      }
      dot(g, a, '#ffe5a4', 5.2);
      g.beginPath();
      g.arc(a[0], a[1], 8.6, 0, 2 * Math.PI);
      g.strokeStyle = '#fff7cc';
      g.lineWidth = 1.3;
      g.stroke();
    }
    ruler(g, c.scale, 17, h - 19);
  }
  // A top-down graph of area against anatomic X, coloured on the retained
  // half. Heights describe parenchyma only. The duct has a separate scale.
  function profile(canvas, series, x, face, current) {
    const frame = pen(canvas);
    if (!frame) return;
    const { g, w, h } = frame;
    const { area, start, end, peak } = series;
    const x0 = ((x - start) / (end - start)) * w,
      base = h - 4;
    const y = (a) => base - (h - 9) * Math.min(1, a / peak);
    g.beginPath();
    g.moveTo(0, base);
    for (let i = 0; i < area.length; i++) g.lineTo((i * w) / (area.length - 1), y(area[i]));
    g.lineTo(w, base);
    g.fillStyle = '#23394b';
    g.fill();
    g.lineWidth = 1.3;
    g.strokeStyle = '#5d788e';
    g.stroke();
    g.save();
    g.clip();
    const band = g.createLinearGradient(0, 0, 0, h);
    band.addColorStop(0, '#ffc980');
    band.addColorStop(1, '#b56f3f');
    g.fillStyle = band;
    if (face > 0) g.fillRect(0, 0, x0, h);
    else g.fillRect(x0, 0, w - x0, h);
    g.restore();
    line(g, [x0, 1], [x0, base + 2], '#cafff7', 1.5);
    dot(g, [x0, y(current)], '#80f4df', 4.6);
  }
  S.PancreasView = Object.freeze({ markup, toolbar, layers, colors, overlay, plane, profile });
})(globalThis.HWMStudio);
