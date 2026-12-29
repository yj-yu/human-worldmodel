/* Export the unwindowed row behind the selected point, including the
 * camera and material assumptions. No network or clinical data import. */
(function (S) {
  'use strict';
  const P = S.ProjectionPhysics;
  const disclaimer = 'Synthetic projection, not for clinical use';
  function csv({ frame, view, row, col, current, baseline, result, settings }, clock) {
    const columns = [
      'type',
      'minute',
      'clock',
      'pre_void',
      'breath_phase',
      'heartbeat_phase',
      'inhaled_ml',
      'shown_inhaled_ml',
      'bladder_ml',
      'shown_fluid_ml',
      'urine_glucose_mg',
      'urine_glucose_mg_dl',
      'urine_glucose_percent_w_v',
      'blood_glucose_mg_dl',
      'keV',
      'cortical_fraction',
      'rest_air_fraction',
      'air_fraction',
      'rotation_yaw_rad',
      'rotation_pitch_rad',
      'frame_width_px',
      'frame_height_px',
      'scale_px_m',
      'frame_x_m',
      'frame_y_m',
      'row_px',
      'col_px',
      'probe',
      'ray_x_at_depth_zero_mm',
      'ray_y_at_depth_zero_mm',
      'ray_z_at_depth_zero_mm',
      'valid',
      ...P.classes.map((x) => x + '_mm'),
      ...P.classes.map((x) => x + '_mu_per_mm'),
      'occupied_mm',
      'optical_depth',
      'primary_fraction',
      'water_equivalent_mm',
    ];
    const lines = [columns.join(',')];
    function add(a, ray, kind) {
      const meta = [
        kind,
        a.t,
        clock(a.t),
        Number(a.pre),
        a.breath,
        a.beat,
        a.inspired,
        a.shown,
        a.volume,
        a.drawn,
        a.mass,
        a.concentration,
        a.ratio,
        a.glucose,
        settings.energy,
        settings.cortical,
        settings.gas,
        a.gas,
        view.yaw,
        view.pitch,
        frame.width,
        frame.height,
        frame.scale,
        frame.x,
        frame.y,
        row,
      ];
      for (let i = 0; i < frame.width; i++) {
        const position = S.BodyRay.onRay(frame, i + 0.5, row + 0.5).map((d) => d * 1000);
        const q = P.sample(ray, i, 0, a.mu);
        const values = [
          ...meta,
          i,
          Number(i === col),
          ...position,
          Number(!!q),
          ...(q?.lengths ?? Array(7).fill(null)),
          ...a.mu,
          q?.total,
          q?.tau,
          q?.primary,
          q?.water,
        ];
        lines.push(
          values
            .map((n) =>
              typeof n === 'number' && Number.isFinite(n)
                ? Number(n.toPrecision(12))
                : typeof n === 'string'
                  ? n
                  : '',
            )
            .join(','),
        );
      }
    }
    add(current, result.line, 'synthetic_current');
    if (baseline && result.other) add(baseline, result.other, 'synthetic_reference');
    return lines.join('\n') + '\n';
  }
  function record({ frame, view, pair, point, row, col, current, baseline, result, settings }, clock) {
    const { width, height, scale, m, x, y } = frame;
    const reading = (a, line) =>
      a && line
        ? { ...a, clock: clock(a.t), probe: P.sample(line, col, 0, a.mu), intervals: P.intervals(line, col) }
        : null;
    return (
      JSON.stringify(
        {
          format: 'human-worldmodel.projection.1',
          notice: disclaimer,
          atlas: 'BodyParts3D © The Database Center for Life Science, CC BY 4.0. Adapted surfaces.',
          source: 'NIST SRD 126, doi:10.18434/t4d01f',
          settings,
          layout: { pair: !!pair, comparison: settings.match ? 'matched' : baseline ? 'change' : null },
          view,
          point_m: point,
          camera: { width, height, pixels_per_m: scale, m, x_m: x, y_m: y },
          row,
          col,
          classes: P.classes,
          units: {
            mu: 'mm^-1',
            lengths: 'mm',
            terms: '1',
            primary: 'fraction',
            total: 'mm',
            water: 'mm H2O',
            tau: '1',
            near: 'mm toward observer',
            far: 'mm toward observer',
            breath: 'cycle',
            beat: 'cycle',
            t: 'min',
            volume: 'mL',
            drawn: 'mL',
            inspired: 'mL',
            shown: 'mL',
            mass: 'mg',
            concentration: 'mg/dL',
            ratio: '% w/v',
            glucose: 'mg/dL',
            ventricle: 'mL',
            gas: 'fraction',
            energy: 'keV',
            seam: 'current view width in percent',
            rest: 'mL',
            hr: 'beats/min',
            rate: 'breaths/min',
            tidal: 'mL',
            flow: 'mL/s',
            voided: 'mL',
          },
          current: reading(current, result.line),
          reference: reading(baseline, result.other),
          excluded: { current: result.rejected, reference: result.omitted },
        },
        null,
        2,
      ) + '\n'
    );
  }
  // One layout in logical units, keeping the native detector image and
  // rerendering the HUD, cross section and tissue profile as vector marks.
  function png(job, el, clock, save, { t, l, place }) {
    const {
      frame: f,
      pair,
      current: a,
      baseline: b,
      settings: s,
      result: r,
      col,
      row,
      distance,
      style,
    } = job;
    const D = S.ProjectionDrawing,
      palette = S.ProjectionPixels.colors;
    const q = P.sample(r.line, col, 0, a.mu);
    const ref = b && r.other ? P.sample(r.other, col, 0, b.mu) : null;
    const active = P.intervals(r.line, col);
    const other = ref ? P.intervals(r.other, col) : [];
    const image = document.createElement('canvas');
    const cols = pair ? 2 : 1,
      w = 1000 / cols;
    const h = (f.height * w) / f.width;
    // A pathological browser aspect ratio must not request an unbounded canvas.
    const W = 1000,
      H = 76 + h + 302;
    const d = Math.min(3, Math.max(1.4, (cols * f.width) / W), 7680 / H, Math.sqrt(16e6 / (W * H)));
    image.width = Math.ceil(W * d);
    image.height = Math.ceil(H * d);
    const c = image.getContext('2d');
    c.scale(d, d);
    const mint = '#96f3df',
      white = '#ebf4fb',
      sub = '#abc8dc',
      muted = '#84a3bc',
      sand = '#ffdda0';
    function rect(x, y, w, h, fill) {
      c.fillStyle = fill;
      c.fillRect(x, y, w, h);
    }
    function text(str, x, y, size = 13, color = white, bold = 500, align = 'left', max = 984) {
      c.fillStyle = color;
      c.font = bold + ' ' + size + 'px system-ui,sans-serif';
      c.textAlign = align;
      c.textBaseline = 'middle';
      c.fillText(str, x, y, max);
    }
    function layer(x, y, w, h, draw) {
      c.save();
      c.translate(x, y);
      c.beginPath();
      c.rect(0, 0, w, h);
      c.clip();
      draw({ c, w, h });
      c.restore();
    }
    function unit(n, k, digits = 1) {
      return Number.isFinite(n) ? n.toFixed(digits) + ' ' + k : '—';
    }
    function fraction(value) {
      if (value == null) return '—';
      return (value * 100).toPrecision(4) + ' %';
    }
    function stamp(o) {
      if (place === 'pelvis' || (b && a.pre !== b.pre && a.voided !== null && b.voided !== null)) {
        const phase = o.voided !== null ? (o.pre ? l.before : l.after) : t('방광', 'Bladder');
        return (
          clock(o.t) +
          '   ·   ' +
          phase +
          '   ' +
          unit(o.volume, 'mL', 0) +
          '   ·   ' +
          t('모의 요당 ', 'Urine glucose ') +
          (o.concentration == null
            ? t('액체 없음', 'No fluid')
            : unit(o.concentration, 'mg/dL', 2) + '   ' + unit(o.ratio, '% w/v', 5))
        );
      }
      const phase = t('흡기량 ', 'Inhaled ') + Math.round(o.shown) + ' mL';
      return (
        clock(o.t) + '   ·   ' + phase + '   ·   ' + t('좌심실 ', 'LV ') + Math.round(o.ventricle) + ' mL'
      );
    }
    rect(0, 0, W + 1, H + 1, '#061321');
    rect(0, 0, 7, 76, mint);
    text('Human Worldmodel', 26, 26, 20, white, 640);
    text(
      t('전신 투과', 'Body projection') +
        '   /   ' +
        l.regions[place] +
        '   /   ' +
        l.modes[s.mode] +
        '    ·    ' +
        s.energy +
        ' keV',
      26,
      55,
      14,
      sub,
    );
    text((b ? t('현재   ', 'Current   ') : '') + stamp(a), 974, 25, 15, mint, 600, 'right', 590);
    text(
      b
        ? t('기준   ', 'Reference   ') + stamp(b)
        : t('혈당 ', 'Blood glucose ') +
            unit(a.glucose, 'mg/dL') +
            '   ·   ' +
            t('방광 ', 'Bladder ') +
            unit(a.volume, 'mL', 0),
      974,
      54,
      14,
      b ? sand : sub,
      530,
      'right',
      560,
    );
    rect(0, 75, W, 1, '#213648');
    for (let i = 0; i < cols; i++) {
      layer(i * w, 76, w, h, (scene) => {
        c.drawImage(el('film' + i), 0, 0, w, h);
        if (s.match && !pair) {
          const x = (W * s.seam) / 100;
          c.save();
          c.beginPath();
          c.rect(x, 0, W - x, h);
          c.clip();
          c.drawImage(el('film1'), 0, 0, w, h);
          c.restore();
          rect(x - 0.7, 0, 1.4, h, '#aaf8e5');
        }
        const m = i ? style.second : s.mode;
        D.hud(
          null,
          f,
          col,
          row,
          s.match ? '' : l.modes[m],
          s.match ? '' : i ? '' : s.energy + ' keV',
          m === 'delta',
          scene,
        );
      });
    }
    if (pair) rect(w - 0.5, 76, 1, h, '#2a4c63');
    if (s.match) {
      text(t('현재', 'Current'), 18, 99, 14, mint, 600);
      text(t('기준', 'Reference'), 982, 99, 14, sand, 600, 'right');
    }
    const y = 76 + h;
    rect(0, y, W, 1, '#2d455b');
    rect(382, y, 1, 230, '#253c52');
    text(t('측정선을 따라 본 단면', 'Section through the probe'), 22, y + 23, 14, white, 620);
    text(unit(job.point[1] * 100, 'cm'), 362, y + 23, 12, mint, 500, 'right');
    rect(22, y + 44, 340, 163, '#0a1929');
    layer(22, y + 44, 340, 163, (g) => D.section(null, f, r.line, distance, col, r.other, t, g));
    const descriptors = [
      t('통과 두께', 'Path length'),
      t('1차 투과율', 'Transmission'),
      t('물 등가 두께', 'Water equivalent'),
    ];
    const metrics = (z) => [unit(z?.total, 'mm', 2), fraction(z?.primary), unit(z?.water, 'mm', 2)];
    const current = metrics(q),
      before = metrics(ref);
    for (let i = 0; i < 3; i++) {
      const x = 406 + i * 196;
      text(descriptors[i], x, y + 23, 13, sub);
      text(current[i], x, y + 48, 20, i === 1 ? mint : white, 630, 'left', 172);
      if (b) text(t('기준  ', 'Ref  ') + before[i], x, y + 73, 13, sand);
    }
    const p = y + (b ? 91 : 78);
    text(t('관찰자 쪽', 'Near'), 406, p + 6, 11, muted);
    text(t('먼 쪽', 'Far'), 976, p + 6, 11, muted, 550, 'right');
    rect(406, p + 20, 570, 18, '#101f2f');
    layer(406, p + 20, 570, 18, (g) => D.stripe(null, active, other, g));
    let n = 0;
    for (let i = 0; i < 7; i++) {
      const length = q?.lengths[i],
        prev = ref?.lengths[i];
      if (!length && !prev) continue;
      const x = 406 + (n % 3) * 196,
        r = p + 57 + 23 * Math.floor(n / 3);
      rect(x, r - 4, 8, 8, palette[i]);
      text(l.names[i], x + 14, r, 12, sub, 550, 'left', 83);
      text(unit(length, 'mm'), x + 174, r, 12, white, 590, 'right');
      n++;
    }
    if (!n)
      text(
        q
          ? t('선택한 광선은 몸 바깥을 통과합니다.', 'Selected ray misses the body.')
          : t('경계 오류로 제외한 광선', 'Unpaired ray excluded'),
        406,
        p + 57,
        13,
        sub,
      );
    rect(0, y + 222, W, 80, '#0c2132');
    const limitation = t('모의 투과 영상 · 진단에 사용할 수 없음', 'Synthetic projection · No clinical use');
    text(limitation, 22, y + 244, 13, sand, 620);
    text('NIST SRD 126   ·   DOI 10.18434/t4d01f', 976, y + 244, 12, sub, 500, 'right');
    text(
      'BodyParts3D © The Database Center for Life Science    /    CC BY 4.0    ·    Adapted model    ·    creativecommons.org/licenses/by/4.0/',
      22,
      y + 276,
      12,
      sub,
      500,
      'left',
      754,
    );
    text('Human World Model   /   #world/projection', 976, y + 276, 11, mint, 540, 'right', 186);
    image.toBlob((blob) => {
      if (blob) save(blob, 'body-projection.png');
    }, 'image/png');
  }
  S.ProjectionFiles = Object.freeze({ csv, record, png });
})(globalThis.HWMStudio);
