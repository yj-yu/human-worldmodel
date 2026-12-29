/* A counterfactual at the moving clock. Both branches inherit the
 * same renal production and ureter transport, including partial jets.
 * A pending real withdrawal selects the bladder BEFORE that collection. */
(function (S) {
  'use strict';
  const R = S.JetRender,
    U = S.Urinary;
  const ratio = (n, d) => (d > 0 ? n / d : null);
  function compare(plan, q, gate, percent, before = false) {
    const { stock, u } = gate;
    if (!(Number.isFinite(percent) && percent >= 0 && percent <= 100 && u >= 0 && u <= plan.end))
      throw RangeError('Prior void');
    const live = q.bladder;
    const pending = !!q.frame.bladder.event && !q.after;
    // An extra void at the same instant applies to the residual left by
    // the original day. It cannot change the cup that was already taken.
    const applied = q.t > u || (q.t === u && !before && !pending);
    let fraction = applied ? percent / 100 : 0;
    for (const event of plan.alternative.events) {
      if (event.at > q.t) break;
      if (event.at > u && (event.at < q.t || q.after)) fraction *= 1 - event.percent / 100;
    }
    const value = (key) => {
      const r = live[key],
        x = stock[key] * fraction;
      if (r - x < -2e-7) throw RangeError('Withdrawal exceeds the current stock');
      return r - x <= Math.max(r, x) * 2e-12 ? 0 : r - x;
    };
    const ml = value('ml'),
      mg = value('mg'),
      marked = value('marked');
    if (marked > mg + 2e-7) throw RangeError('Mark exceeds glucose');
    const changed = {
      ml,
      mg,
      marked,
      share: ratio(marked, mg),
      mgDl: ratio(mg * 100, ml),
      markedDl: ratio(marked * 100, ml),
    };
    return { live, changed, applied, pending, fraction };
  }

  // Wrinkles alter lighting only. The signed volumes, positions of the
  // ureter openings and the true cut contours are left untouched. Use
  // material coordinates so the creases follow the deforming surface.
  let rugosity;
  function folds() {
    if (rugosity) return rugosity;
    const ref = U.reference(),
      v = ref.xyz;
    const { sin, cos } = Math;
    const rows = new Float32Array((v.length / 3) * 4);
    function height(x, y, z) {
      const drift = sin(0.26 * x + 0.38 * y + 0.15 * z) + 0.5 * sin(0.36 * z - 0.42 * x + 0.28 * y);
      const a = 0.88 * x - 0.27 * z + 1.9 * drift + 1.8 * sin(0.25 * y - 0.39 * z);
      const b = 0.84 * y + 0.44 * z - 0.29 * x + 2.3 * sin(0.4 * x + 0.13 * y + 0.07 * z);
      const crease = 0.45 + 0.55 * sin(b * 0.41 + x * 0.17);
      return (1 - crease) * sin(a) + crease * cos(b) + 0.21 * sin(1.8 * (a - b)) + 0.17 * cos(2.1 * b);
    }
    for (let i = 0, j = 0; i < v.length; i += 3, j += 4) {
      const x = v[i] - ref.center[0],
        y = v[i + 1] - ref.center[1],
        z = v[i + 2] - ref.center[2];
      // Smooth trigone, more relief on the dome.
      const gain = Math.min(1, Math.max(0, (y + 14) / 13) + Math.max(0, (Math.abs(x) - 11) / 14));
      const h = height(x, y, z);
      const dx = height(x + 0.15, y, z) - h,
        dy = height(x, y + 0.15, z) - h,
        dz = height(x, y, z + 0.15) - h;
      const k = gain / Math.max(0.19, Math.hypot(dx, dy, dz));
      rows[j] = k * dx;
      rows[j + 1] = k * dy;
      rows[j + 2] = k * dz;
      rows[j + 3] = gain * h;
    }
    return (rugosity = rows);
  }
  const walls = new WeakMap();
  function tissue(source, shape, share) {
    if (source.kind !== 6) return source;
    let m = walls.get(source);
    if (!m) {
      const detail = folds(),
        normal = new Float32Array(source.normal),
        light = new Float32Array(normal.length / 3);
      const gain = 0.1 + 0.33 * Math.exp(-(shape.shown - U.low) / 116);
      for (let i = 0, j = 0; i < normal.length; i += 3, j += 4) {
        const x = normal[i],
          y = normal[i + 1],
          z = normal[i + 2];
        const a = gain * detail[j],
          b = gain * detail[j + 1],
          c = gain * detail[j + 2];
        const d = 1 + x * a + y * b + z * c;
        const u = d * x - a,
          v = d * y - b,
          w = d * z - c,
          q = Math.hypot(u, v, w) || 1;
        normal[i] = u / q;
        normal[i + 1] = v / q;
        normal[i + 2] = w / q;
        light[i / 3] = (source.light?.[i / 3] ?? 1) * Math.max(0.44, 1 + 0.51 * gain * detail[j + 3]);
      }
      m = { normal, light };
      walls.set(source, m);
    }
    if (!m.shaded || m.share !== share) {
      m.share = share;
      const tint = share == null ? [195, 85, 77] : [48 + 200 * share, 153 + 23 * share, 197 - 123 * share];
      m.shaded = { ...source, normal: m.normal, light: m.light, tint };
    }
    return m.shaded;
  }
  function sample(pair, frame, gate) {
    const limit = Math.max(frame.pin.bladder.ml, gate.stock.ml, pair.live.ml);
    const match = U.shape(U.reference(), limit);
    return {
      center: match.center,
      width: 1.16 * match.size[0],
      height: 1.31 * match.size[1] + 0.16 * match.size[2],
    };
  }
  function build(frame, reading, key, color) {
    const scene = S.JetMesh.create(frame.plan, frame.q.frame, {
      after: frame.after,
      tag: frame.trace.tag,
      volume: reading.ml,
      bindingKey: key,
    });
    const rows = scene.layers('outlet').map((row) => tissue(row, scene.state, color ? reading.share : null));
    return { ...scene, layers: () => rows };
  }

  function stages({ t }) {
    const { btn, stage } = S.JetMarkup;
    const item = (i, label) => `<div class="jq-case">
   <div class="jq-head"><b>${label}</b><strong id="jt-q-ml-${i}"></strong></div>
   ${stage(i, t, label + ' · ' + t('방광 단면', 'Bladder section'))}
   <div class="jq-stats">
    <span id="jt-q-amount-${i}"></span>
    <b id="jt-q-share-${i}"></b><span class="jq-bar"><i id="jt-q-ratio-${i}"></i></span>
    <small id="jt-q-sugar-${i}"></small>
   </div>
  </div>`;
    const b = (k, label, title = label) =>
      btn('q-' + k, label, 'title="' + title + '" aria-label="' + title + '"');
    const slider = (k, title) =>
      `<label class="jq-range"><span>${title}</span><input id="jt-q-${k}" type="range" step="1" min="0" max="100"><output for="jt-q-${k}" id="jt-q-${k}-v"></output></label>`;
    return `<section id="jt-q-wrap" hidden>
    <div class="jq-cases">${item(4, t('원래', 'Original'))}${item(5, t('추가 배뇨', 'Extra void'))}</div>
    <div class="jq-tools jt-line">
    ${b('before', t('직전', 'Before'), t('추가 배뇨 직전', 'Just before the extra void'))}
    ${b('after', t('직후', 'After'), t('추가 배뇨 직후', 'Just after the extra void'))}
    ${b('pin', t('고정 시각', 'Target'))}
    <span class="jt-advance"></span>
    ${b('rim', t('윤곽', 'Outline'), t('원래 단면을 겹쳐 보기', 'Overlay the original section'))}
    ${b('tone', t('색상', 'Tint'), t('전체 포도당 중 표식의 비율을 안쪽 면에 표시', 'Colour the inner surface by share of glucose marked'))}
    ${b('png', 'PNG', t('3D 비교 그림 저장', 'Save the paired 3D figure'))}
    </div>
    <div class="jq-inputs">${slider('when', t('먼저 비울 때', 'Earlier time'))}${slider('part', t('비율', 'Fraction'))}</div>
    <small id="jt-q-message"></small>
   </section>`;
  }
  const fmt = (v, d = 2) => (v == null ? '—' : v.toFixed(d));
  const pct = (v) => (v == null ? '—' : fmt(100 * v, 1) + '%');
  function outline(c, cam, shape) {
    const project = (p) => cam.project(shape.center.map((a, k) => a + shape.scale[k] * p[k]));
    c.save();
    c.beginPath();
    for (const [a, b] of U.contour(U.reference(), 2)) {
      const [x, y] = project(a),
        [u, v] = project(b);
      c.moveTo(x, y);
      c.lineTo(u, v);
    }
    c.lineJoin = c.lineCap = 'round';
    c.strokeStyle = '#07162aec';
    c.lineWidth = 3.2;
    c.stroke();
    c.strokeStyle = '#89f3db';
    c.lineWidth = 1.35;
    c.stroke();
    c.restore();
  }
  function overlay(c, cam, shape, indicate, clamped, t, w, h) {
    if (indicate) outline(c, cam, shape);
    const distance =
      cam.scale * 20 <= w * 0.28 ? 20 : cam.scale * 10 <= w * 0.28 ? 10 : cam.scale * 5 <= w * 0.3 ? 5 : 1;
    const end = 12 + distance * cam.scale;
    const compact = w < 250 || h < 195;
    const y = h - (compact ? 12 : 19);
    c.save();
    c.fillStyle = '#deeff7';
    c.lineWidth = 1.2;
    c.strokeStyle = '#deeff7';
    c.beginPath();
    c.moveTo(12, y - 4);
    c.lineTo(12, y);
    c.lineTo(end, y);
    c.lineTo(end, y - 4);
    c.stroke();
    c.font = '560 ' + (compact ? 10 : 12) + 'px system-ui,sans-serif';
    c.textAlign = 'left';
    c.shadowColor = '#041423';
    c.shadowBlur = 4;
    c.fillText(distance + ' mm', 11, y - 11);
    if (clamped !== null) {
      const tag = t('표시 ', 'Shown ') + clamped + ' mL';
      c.fillStyle = '#291f1cdd';
      c.fillRect(7, 7, Math.min(w - 14, c.measureText(tag).width + 17), 21);
      c.fillStyle = '#ffd594';
      c.fillText(tag, 15, 18, w - 29);
    }
    c.restore();
  }
  function note(t, color, rim) {
    return [
      t('같은 축척 · 방광 안의 총 농도', 'Shared scale · Total bladder glucose in mg/dL'),
      rim && t('민트 선은 원래 단면', 'Mint line = original section'),
      color && t('표식 비중 0% 청색 → 100% 금색', 'Marked share 0% blue → 100% gold'),
    ]
      .filter(Boolean)
      .join(' · ');
  }
  function create(ui, l, { state, jump, time, clock, play, refresh, save, status, warning }) {
    const { el, on, pressed, set } = ui,
      { t } = l;
    const page = el('meal-page');
    const get = (k) => el('q-' + k),
      write = (k, v) => set('q-' + k, v);
    const wrap = get('wrap');
    let open = false,
      color = false,
      rim = true,
      disposed = false,
      justBefore = null,
      pair;
    const keys = [{}, {}];
    const view = R.home('outlet');
    const devices = [4, 5].map((i) => S.JetStage.bind(ui, () => {}, refresh, i));
    for (const d of devices) d.view = view;
    function toggle(on) {
      open = on;
      wrap.hidden = !on;
      if (on) page.dataset.twin = 'true';
      else delete page.dataset.twin;
      for (const id of ['q-open', 'q-view']) pressed(id, on);
      pressed('m-map', !on);
      justBefore = null;
      write('view', on ? t('지도 보기', 'Show map') : t('3D 비교', 'Compare in 3D'));
      el('area').scrollTop = 0;
      if (on) {
        page.querySelector('.jm-info').scrollTop = 0;
        const {
          frame: { pin },
        } = state();
        jump(pin.t, false, pin.after);
      } else refresh();
    }
    for (const k of ['part', 'when']) {
      on(get(k), 'input', (e) => {
        const input = el('o-' + k);
        input.value = e.target.value;
        input.dispatchEvent(new Event('input'));
        if (k === 'when') {
          justBefore = null;
          jump(+input.value * 60, true, true);
        } else refresh(true);
      });
    }
    function read() {
      const { frame, gate, draft } = state();
      if (frame.q.t !== gate.u || justBefore !== gate || frame.playing) justBefore = null;
      return compare(frame.plan, frame.q, gate, draft.percent, justBefore === gate);
    }
    function draw(capture = false) {
      const { frame, gate, draft } = state();
      if (!open || !gate || !frame?.q) return null;
      const { q, at } = frame;
      pair = read();
      const { live, changed } = pair;
      const extent = sample(pair, frame, gate);
      // Align both cameras in CSS pixels, including when the grid rounds
      // neighbouring slots to different integer widths or heights.
      const width = Math.min(...devices.map((d) => d.host.clientWidth));
      const height = Math.min(...devices.map((d) => d.host.clientHeight));
      if (width < 10 || height < 10) return null;
      const fast = !capture && frame.moving;
      const imgs = [];
      for (const [index, stock] of [live, changed].entries()) {
        const device = devices[index];
        const i = index + 4,
          w = device.host.clientWidth,
          h = device.host.clientHeight;
        view.match = {
          center: extent.center,
          width: extent.width * (w / width),
          height: extent.height * (h / height),
        };
        const key = [frame.plan, q.t, frame.after, frame.trace, stock.ml, color ? stock.share : null];
        if (key.some((u, j) => u !== device.key?.[j])) {
          device.key = key;
          device.scene = build(frame, stock, keys[index], color);
        }
        const cam = (device.cam = device.renderer.draw(device.scene, view, { moving: fast, capture }));
        const large = cam.w >= 300;
        const c = S.JetDraw.init(device.hud, w, h, capture ? 3 : 2);
        const { state: shape } = device.scene;
        const clamp = shape.volume === shape.shown ? null : shape.shown;
        const indicate = index === 1 && rim && Math.abs(live.ml - changed.ml) > 1e-7;
        overlay(c, cam, devices[0].scene.state, indicate, clamp, t, w, h);
        write('ml-' + i, fmt(stock.ml, 1) + ' mL');
        write('amount-' + i, t('표식 ', 'Mark ') + fmt(stock.marked, 3) + ' mg');
        write('share-' + i, pct(stock.share));
        write('sugar-' + i, (large ? t('총 포도당 ', 'Total glucose ') : '') + fmt(stock.mgDl, 3) + ' mg/dL');
        get('ratio-' + i).style.width = 100 * (stock.share ?? 0) + '%';
        Object.assign(device.div.dataset, {
          ml: stock.ml,
          marked: stock.marked,
          mg: stock.mg,
          shown: shape.shown,
          scale: cam.scale,
          yaw: view.yaw,
          pitch: view.pitch,
          zoom: view.zoom,
        });
        imgs.push({ image: device.host.firstElementChild, hud: device.hud, shape, cam, stock, clamp });
      }
      const { u } = gate;
      get('when').max = el('o-when').max;
      for (const [k, value, shown] of [
        ['when', u / 60, clock(u / 60)],
        ['part', draft.percent, draft.percent + '%'],
      ]) {
        if (+get(k).value !== value) get(k).value = value;
        get(k).setAttribute('aria-valuetext', shown);
        write(k + '-v', shown);
      }
      pressed('q-tone', color);
      pressed('q-rim', rim);
      pressed('q-before', justBefore === gate);
      pressed('q-after', pair.applied && at === u);
      const ex = live.ml - changed.ml;
      const extra = !pair.applied
        ? t('추가 배뇨 전', 'Before extra void')
        : ex < 1e-7
          ? t('같은 부피', 'Same volume')
          : t('차이 −', 'Change −') + fmt(ex, 1) + ' mL';
      write('message', extra + ' · ' + note(t, color, rim));
      Object.assign(wrap.dataset, {
        applied: pair.applied,
        now: at,
        prior: u,
        percent: draft.percent,
        part: pair.fraction,
        after: frame.after,
      });
      return { imgs, frame, gate, draft, color, rim, pair };
    }

    async function image() {
      get('png').disabled = true;
      try {
        play(false);
        wrap.dataset.export = 'true';
        const fig = draw(true);
        const file = picture(fig, t, time, warning);
        delete wrap.dataset.export;
        refresh();
        const args = await file;
        if (!disposed) save(...args);
      } catch (e) {
        if (!disposed) status(t('단면 그림을 저장하지 못했습니다.', 'Could not save the paired figure.'));
      } finally {
        delete wrap.dataset.export;
        get('png').disabled = false;
        if (!disposed) refresh();
      }
    }
    function command(k) {
      if (open && k === 'm-map') {
        toggle(false);
        return true;
      }
      if (open && ['m-main', 'm-detail', 'm-replay', 'm-start'].includes(k)) {
        toggle(false);
        return false;
      }
      if (!k.startsWith('q-') && !/^(plus|minus|reset)-[45]$/.test(k)) return false;
      const { frame, gate } = state();
      if (!gate) return true;
      const { pin } = frame;
      if (k === 'q-open' || k === 'q-view') toggle(!open);
      else if (k === 'q-pin') jump(pin.t, false, pin.after);
      else if (k === 'q-after' || k === 'q-before') {
        justBefore = k === 'q-before' ? gate : null;
        // Original schedule first, then the hypothetical residual draw.
        jump(gate.u, false, true);
      } else if (k === 'q-png') image();
      else if (k === 'q-tone' || k === 'q-rim') {
        if (k === 'q-tone') color = !color;
        else rim = !rim;
        refresh();
      } else if (k.startsWith('reset')) devices[0].reset();
      else if (k.startsWith('plus') || k.startsWith('minus'))
        devices[0].change(k.startsWith('plus') ? 1.25 : 0.8);
      return true;
    }
    return {
      draw,
      command,
      active: () => open,
      toggle,
      info: () => devices.map((d) => d.renderer.info()),
      dispose() {
        disposed = true;
        for (const d of devices) {
          d.renderer.dispose();
          d.scene = null;
        }
      },
    };
  }
  function picture({ imgs, frame, gate, draft, color, rim, pair }, t, time, warning) {
    if (imgs.length !== 2) throw Error('Missing pair');
    const canvas = document.createElement('canvas'),
      w = 1100,
      h = 750;
    const c = S.JetDraw.init(canvas, w, h, 2);
    const ink = '#eff7fb',
      dim = '#a8c0d1',
      sea = '#7ee9d6',
      violet = '#d4c1ff',
      gold = '#ffc985';
    const label = (s, x, y, px = 14, hue = ink, weight = 560, align = 'left', max = w - 60) => {
      c.fillStyle = hue;
      c.font = weight + ' ' + px + 'px system-ui,sans-serif';
      c.textAlign = align;
      c.fillText(s, x, y, max);
    };
    const block = (x, y, u, v, bg, r = 12) => {
      c.fillStyle = bg;
      c.beginPath();
      c.roundRect(x, y, u, v, r);
      c.fill();
    };
    c.fillStyle = '#081822';
    c.fillRect(0, 0, w, h);
    label('HUMAN WORLDMODEL     /     URINARY TRACT', 30, 27, 12, sea, 650);
    label(
      t('한 번 더 비우면 방광은 어떻게 달라질까?', 'How does an extra void change the bladder?'),
      30,
      61,
      25,
      ink,
      660,
    );
    label(time(frame.at), w - 30, 60, 23, gold, 650, 'right');
    label(
      t('추가 배뇨  ', 'Extra void  ') +
        time(gate.u) +
        '   /   ' +
        draft.percent +
        '%   /   ' +
        fmt((gate.stock.ml * draft.percent) / 100) +
        ' mL     ·     ' +
        (pair.applied ? t('적용 후', 'After') : t('적용 전', 'Before')) +
        '     ·     ' +
        t('이 시각의 부피 차이 ', 'Volume difference now ') +
        fmt(pair.changed.ml - pair.live.ml) +
        ' mL',
      30,
      94,
      15,
      dim,
    );
    for (const [i, { image, hud, clamp, stock }] of imgs.entries()) {
      const x = 30 + i * 530;
      const hue = i ? violet : sea;
      block(x, 121, 510, 474, '#102735');
      label(
        i ? t('추가 배뇨', 'Extra void') : t('원래 일정', 'Original schedule'),
        x + 18,
        151,
        17,
        hue,
        650,
      );
      label(fmt(stock.ml) + ' mL', x + 490, 151, 21, ink, 680, 'right');
      const r = Math.min(486 / image.width, 298 / image.height),
        u = r * image.width,
        v = r * image.height;
      const cx = x + (510 - u) * 0.5,
        cy = 178 + (298 - v) * 0.5;
      const g = c.createRadialGradient(x + 255, 328, 1, x + 255, 328, 282);
      g.addColorStop(0, '#27465a');
      g.addColorStop(1, '#091b28');
      block(x + 12, 178, 486, 298, g);
      for (const s of [image, hud]) c.drawImage(s, cx, cy, u, v);
      label(
        t('표식 ', 'Marked ') + fmt(stock.marked, 4) + ' mg  /  ' + fmt(stock.mg, 4) + ' mg',
        x + 17,
        501,
        15,
        hue,
        620,
      );
      label(pct(stock.share), x + 492, 501, 17, hue, 680, 'right');
      block(x + 17, 519, 475, 6, '#395367', 3);
      if (stock.share) block(x + 17, 519, 475 * stock.share, 6, hue, 3);
      label(
        t('전체 ', 'Total ') +
          fmt(stock.mgDl, 4) +
          ' mg/dL   ·   ' +
          t('표식 ', 'Marked ') +
          fmt(stock.markedDl, 4) +
          ' mg/dL',
        x + 17,
        548,
        14,
        ink,
      );
      label(
        clamp != null
          ? t('형상만 ', 'Shape shown at ') + clamp + ' mL'
          : t('계산 부피로 변형한 단면', 'Section at the calculated volume'),
        x + 17,
        574,
        13,
        clamp == null ? dim : gold,
      );
    }
    label(note(t, color, rim), 31, 619, 14, ink, 600);
    label(
      t('고정 시각 ', 'Target ') +
        time(frame.pin.t) +
        '    ·    ' +
        (frame.pin.cup ? t('검체 속 표식 ', 'Mark in specimen ') : t('방광 속 표식 ', 'Mark in bladder ')) +
        fmt(frame.pin.target.marked, 4) +
        ' → ' +
        fmt(draft.marked, 4) +
        ' mg    ·    ' +
        t('유입·생산 동일', 'Fixed input and production'),
      31,
      648,
      14,
      violet,
    );
    label(
      warning ||
        t(
          '가상 표식과 모형 단면입니다. 표면 무늬와 색은 연출이며 실제 조직 검사에 사용할 수 없습니다.',
          'Virtual mark and model sections. Lighting and colour are illustrative. No patient-level interpretation.',
        ),
      31,
      680,
      13,
      gold,
    );
    label(
      'BodyParts3D 4.0 © Database Center for Life Science  ·  adapted  ·  CC BY 4.0  ·  creativecommons.org/licenses/by/4.0/',
      31,
      718,
      12,
      dim,
    );
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve([b, 'bladder-comparison.png']) : reject(Error('PNG'))), 'image/png'),
    );
  }
  S.JetTwin = Object.freeze({ create, stages, compare, sample, build, tissue });
})(globalThis.HWMStudio);
