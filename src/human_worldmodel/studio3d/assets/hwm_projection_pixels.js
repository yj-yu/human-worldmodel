/* Display only. All readouts come from pre-window line integrals. */
(function (S) {
  'use strict';
  const colors = Object.freeze(['#9baed0', '#58dbe1', '#ff765c', '#e396fc', '#f2c058', '#4e86f4', '#f0ebe0']);
  // A separable neighbourhood mean with edge replication. Exclude air
  // outside the outline to avoid a bright halo at a skin boundary.
  function local(data, occupied, width, height, radius) {
    const out = new Float32Array(data.length),
      tmp = new Float32Array(data.length);
    function pass(src, dst, length, lines, step, stride) {
      for (let j = 0; j < lines; j++) {
        const start = j * stride;
        let sum = 0,
          weight = 0;
        for (let i = -radius; i <= radius; i++) {
          const k = start + Math.max(0, Math.min(length - 1, i)) * step;
          sum += src[k];
          weight += occupied[k];
        }
        for (let i = 0; i < length; i++) {
          const k = start + i * step;
          if (occupied[k]) dst[k] = sum / weight;
          const a = start + Math.max(0, i - radius) * step,
            b = start + Math.min(length - 1, i + radius + 1) * step;
          sum += src[b] - src[a];
          weight += occupied[b] - occupied[a];
        }
      }
    }
    pass(data, tmp, width, height, 1, width);
    pass(tmp, out, height, width, width, 1);
    return out;
  }
  const clip = (x) => (x > 1 ? 1 : x < 0 ? 0 : x);
  function render(image, scale, { mu, mode = 'film', gain = 1, detail = true }, reference = null) {
    const { width, height, mm, invalid } = image;
    const n = width * height,
      rgba = new Uint8ClampedArray(4 * n),
      base = new Float32Array(n),
      occupied = new Uint8Array(n);
    const film = mode === 'film',
      bone = mode === 'bone',
      organ = mode === 'organ',
      delta = mode === 'delta' && reference;
    function tau(values, i, weights = mu) {
      return (
        weights[0] * (values[i] + values[i + 2] + values[i + 3]) +
        weights[1] * values[i + 1] +
        weights[4] * values[i + 4] +
        weights[5] * values[i + 5] +
        weights[6] * values[i + 6]
      );
    }
    for (let k = 0, i = 0; k < n; k++, i += 7) {
      const a = bone ? mm[i + 6] * 0.075 : tau(mm, i) * 0.25;
      if (a > 0) {
        occupied[k] = 1;
        base[k] = 1 - 1 / (1 + a);
      }
    }
    const sharpen = (film || bone) && detail;
    const surround = sharpen
      ? local(base, occupied, width, height, Math.max(2, Math.round(scale * 0.018)))
      : null;
    const fine = sharpen
      ? local(base, occupied, width, height, Math.max(1, Math.round(scale * 0.0035)))
      : null;
    for (let k = 0, i = 0, q = 0; k < n; k++, i += 7, q += 4) {
      let r = 4,
        g = 11,
        b = 22;
      const value = base[k];
      if (invalid[k] || (delta && reference.invalid[k])) {
        r = 120;
        g = 52;
        b = 120;
      } else if (delta) {
        const diff = tau(mm, i) - tau(reference.mm, i, reference.mu);
        const faint = Math.max(value, reference.mm[i] > 0 ? 0.28 : 0) * 0.39;
        const d = 1 - 1 / (1 + Math.abs(diff) * 6 * gain);
        r += faint * 118 + d * (diff >= 0 ? 226 : 41);
        g += faint * 157 + d * (diff >= 0 ? 98 : 182);
        b += faint * 188 + d * (diff >= 0 ? 31 : 216);
      } else if (organ && value > 0) {
        // The anatomy map encodes component path lengths, not measured
        // material colours. Organ emphasis can be changed independently.
        const soft = mm[i],
          lung = mm[i + 1],
          heart = mm[i + 2],
          kidney = mm[i + 3],
          water = mm[i + 4],
          air = mm[i + 5],
          hard = mm[i + 6];
        const veil = soft / (soft + 96),
          os = hard / (hard + 17);
        r += veil * 59 + os * 143;
        g += veil * 74 + os * 146;
        b += veil * 104 + os * 126;
        const a = lung * 0.026,
          c = heart * 0.09,
          d = kidney * 0.062,
          e = water * 0.048,
          h = air * 0.12;
        const weight = a + c + d + e + h;
        if (weight > 0.0001) {
          const t = 1 / (weight + 0.42 / gain),
            ghost = 1 - t * weight * 0.9;
          r = r * ghost + t * (49 * a + 255 * c + 229 * d + 242 * e + 71 * h) + os * 44;
          g = g * ghost + t * (198 * a + 86 * c + 134 * d + 185 * e + 122 * h) + os * 39;
          b = b * ghost + t * (212 * a + 63 * c + 254 * d + 62 * e + 246 * h) + os * 34;
        }
      } else if (value > 0) {
        const boost = sharpen ? (value - surround[k]) * 2.12 + (value - fine[k]) * 1.14 : 0;
        const v = clip((value + boost) * (bone ? 0.96 : 1.27) * gain);
        r += 233 * Math.pow(v, 1.46);
        g += 238 * Math.pow(v, 1.25);
        b += 232 * Math.pow(v, 1.11);
      }
      rgba[q] = r;
      rgba[q + 1] = g;
      rgba[q + 2] = b;
      rgba[q + 3] = 255;
    }
    return rgba;
  }
  function source() {
    return 'const clip=' + clip.toString() + ';\n' + local.toString() + '\n' + render.toString();
  }
  S.ProjectionPixels = Object.freeze({ render, colors, source });
})(globalThis.HWMStudio);
