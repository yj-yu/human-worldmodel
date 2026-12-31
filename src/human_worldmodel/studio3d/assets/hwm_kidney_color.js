/* All color scales refer to the current steady solve. Depth and lighting
   affect brightness, and the numerical probe reports the exact local values. */
(function (S) {
  'use strict';
  const { clamp } = S.KidneyCamera;
  const ramps = {
    artery: [
      [201, 58, 53],
      [217, 58, 51],
      [236, 88, 66],
      [244, 131, 91],
      [255, 176, 133],
    ],
    pressure: [
      [67, 110, 176],
      [67, 194, 209],
      [119, 223, 186],
      [250, 194, 93],
      [247, 95, 76],
    ],
    flow: [
      [76, 66, 126],
      [143, 85, 129],
      [230, 108, 88],
      [255, 165, 83],
      [255, 231, 164],
    ],
    change: [
      [104, 121, 253],
      [85, 183, 229],
      [164, 184, 183],
      [253, 179, 99],
      [244, 84, 65],
    ],
    supply: [
      [95, 132, 207],
      [113, 188, 216],
      [109, 209, 192],
      [116, 214, 183],
      [129, 216, 181],
    ],
  };
  function value(f, b, mode, q, p, owner) {
    if (mode === 'pressure') return (p - 50) / 85;
    if (mode === 'flow') return (Math.log10(Math.max(q, 1e-8)) + 5) / 7;
    if (mode === 'change') return 0.5 + (0.5 * (f.head[owner] / b.head[owner] - 1)) / 0.5;
    return 0;
  }
  function ramp(mode, a, colors, k) {
    const q = ramps[mode],
      v = clamp(a, 0, 1) * 4,
      i = Math.min(3, v | 0),
      r = v - i;
    for (let j = 0; j < 3; j++) colors[k + j] = q[i][j] * (1 - r) + q[i + 1][j] * r;
  }
  function color(t, f, ui, flags, out) {
    const d = t.display,
      b = t.baseField,
      mode = ui.mode;
    const extra = d.paths,
      n = t.n;
    for (let i = 0; i < d.size; i++) {
      const j = d.owner[i],
        flag = flags[j],
        k = 3 * i;
      const point = i >= extra;
      if (
        (ui.isolate && !flag) ||
        (point && ui.layer === 'arteries') ||
        (!point && ui.layer === 'ends' && j !== f.selected)
      ) {
        out[k] = -1;
        continue;
      }
      if (mode === 'artery') {
        if (point) {
          out[k] = 67;
          out[k + 1] = 171;
          out[k + 2] = 176;
        } else ramp('artery', 1 - Math.sqrt(d.r[i] / 2700), out, k);
      } else {
        const q = i < n ? f.flow[i] : d.gain[i] * f.head[j];
        const p =
          i < n ? f.pressure[i] : point ? 50 + (q * 5000) / 0.999915 : 50 + d.drop[i] * (f.pressure[j] - 50);
        if (mode === 'supply') {
          if (point) {
            const over = q * (ui.plasma - 0.06875) < 6.875e-6;
            if (over) {
              out[k] = 255;
              out[k + 1] = 123;
              out[k + 2] = 82;
            } else {
              out[k] = 81;
              out[k + 1] = 201;
              out[k + 2] = 206;
            }
          } else {
            out[k] = 135;
            out[k + 1] = 148;
            out[k + 2] = 177;
          }
        } else {
          const a = mode === 'change' && i < n ? 0.5 + (q / b.flow[i] - 1) : value(f, b, mode, q, p, j);
          ramp(mode, a, out, k);
        }
      }
      if (ui.dim && !flag) {
        out[k] = 0.24 * out[k] + 41;
        out[k + 1] = 0.26 * out[k + 1] + 65;
        out[k + 2] = 0.36 * out[k + 2] + 82;
      }
    }
    return out;
  }
  S.KidneyColor = Object.freeze({ ramps, ramp, color });
})(globalThis.HWMStudio);
