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
  function record({ frame, view, point, row, col, current, baseline, result, settings }, clock) {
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
  function png({ frame, pair, current, settings, result, col }, el, clock, save) {
    const image = document.createElement('canvas');
    const w = frame.width,
      h = frame.height,
      cols = pair ? 2 : 1;
    // Preserve raw raster resolution. When the user has a very narrow
    // phone, pad the labels rather than cropping any part of the frame.
    image.width = Math.max(w * cols, 660);
    image.height = h + 105;
    const c = image.getContext('2d');
    c.fillStyle = '#071421';
    c.fillRect(0, 0, image.width, image.height);
    for (let i = 0; i < cols; i++) {
      const x = (image.width - cols * w) * 0.5 + i * w;
      c.drawImage(el('film' + i), x, 0, w, h);
      c.drawImage(el('hud' + i), x, 0, w, h);
    }
    const q = P.sample(result.line, col, 0, current.mu);
    c.font = '600 16px system-ui';
    c.fillStyle = '#b1f1e7';
    const label =
      'Human Worldmodel    /    ' + clock(current.t) + '    /    ' + settings.energy + ' keV    /    ';
    c.fillText(
      label + (q ? q.total.toFixed(2) + ' mm    ·    ' + (100 * q.primary).toPrecision(4) + ' %' : '—'),
      16,
      h + 26,
    );
    c.font = '13px system-ui';
    c.fillStyle = '#aec6d8';
    c.fillText(disclaimer + '   ·   NIST SRD 126    /    DOI 10.18434/t4d01f', 16, h + 50);
    c.fillText(
      'BodyParts3D © The Database Center for Life Science   ·   CC BY 4.0   ·   Adapted model',
      16,
      h + 72,
    );
    c.fillText('creativecommons.org/licenses/by/4.0/   ·   yj-yu.github.io/human-worldmodel/', 16, h + 91);
    image.toBlob((blob) => {
      if (blob) save(blob, 'body-projection.png');
    }, 'image/png');
  }
  S.ProjectionFiles = Object.freeze({ csv, record, png });
})(globalThis.HWMStudio);
