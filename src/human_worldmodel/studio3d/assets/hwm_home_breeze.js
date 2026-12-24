/* A pinned, inextensible strip model for the four curtains and the
 * blades of the four houseplants. The air balance sets a visual scale.
 * Neither the flex angles nor the gusts are measurements of wind. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const { sin, cos, sqrt, hypot, exp } = Math;
  const stride = 13;
  // Exchange above background, in m³/s. At the default full opening
  // this is about 139 L/s for the whole flat. Saturate large settings.
  function sample(scene) {
    const air = S.HomeAir;
    const opening = scene.opening || 0;
    const spread = scene.curtains || 0;
    if (scene.cabinet || !air) return null;
    if (!opening) return spread ? { spread, gain: 0, flow: 0, key: 'still/' + spread } : null;
    const maxAch = scene.maxAch ?? scene.shown?.maxAch ?? 3;
    const extra = air.exchange({ opening, maxAch }) - air.background;
    if (!(extra > 0)) return null;
    const flow = (air.volume * extra) / 3600;
    const gain = 1.6 * sqrt(extra / (extra + 3.9));
    const time = scene.breezeTime ?? scene.weatherTime ?? 0;
    const { origin, travel } = S.HomeMap.sash;
    const source = origin + 0.005 * opening * travel;
    const reverse = !!scene.breezeReverse;
    return {
      flow,
      gain,
      time,
      source,
      reverse,
      spread,
      key: [opening, maxAch, reverse, time, spread].join('/'),
    };
  }

  // Rotate a rest vector about x and then z. Accumulating the rotated
  // edge vectors from the support to the free end allows the hem to rise
  // without stretching the cloth. Apply the same rotations to the normals.
  function turn(source, k, target, p, x, y, z, a, b) {
    const ca = cos(a),
      sa = sin(a),
      cb = cos(b),
      sb = sin(b);
    const X = source[k] - x,
      Y = source[k + 1] - y,
      Z = source[k + 2] - z;
    const dY = ca * Y - sa * Z;
    target[p] = cb * X - sb * dY;
    target[p + 1] = sb * X + cb * dY;
    target[p + 2] = sa * Y + ca * Z;
    const A = source[k + 3],
      B = source[k + 4],
      C = source[k + 5];
    const dB = ca * B - sa * C;
    target[p + 3] = cb * A - sb * dB;
    target[p + 4] = sb * A + cb * dB;
    target[p + 5] = sa * B + ca * C;
  }

  // Details travel up from the low inlet with a phase difference across
  // folds. Reverse exchange pushes the lower hem back toward the glass,
  // with much less clearance there. The top row never leaves its rail.
  function curtain({ base, nx, ny, h }, r, v, { gain, source, time: t, reverse }) {
    const row = stride * (nx + 1);
    const center = r[base + stride * (nx >> 1)];
    const weight = gain * (0.12 + 0.88 * exp(-0.41 * (center - source) ** 2));
    const wave = sqrt(9.81 / h) * t;
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      let k = base + i * stride + ny * row;
      const phase = 1.53 * r[k] + 0.47 * u;
      const roll = sin(0.81 * wave + 0.83 * phase) + 0.31 * sin(1.86 * wave - 3.1 * u);
      const pulse = 0.65 + 0.25 * sin(wave + phase) + 0.1 * sin(2.17 * wave - 1.62 * phase);
      for (let j = ny - 1; j >= 0; j--) {
        k -= row;
        const q = k + row;
        const d = (ny - j - 0.5) / ny;
        const f = reverse ? d : 1 - d;
        const ripple = sin(3.63 * wave - 4.78 * f + 4.1 * u + phase);
        const bow = 0.043 + 0.19 * d - 0.074 * d * d;
        const a = weight * bow * (reverse ? 0.084 : -1) * (pulse + 0.112 * ripple);
        const b = weight * d * (0.035 * roll + 0.012 * sin(2.38 * wave - 3.17 * f + phase));
        turn(r, k, v, k, r[q], r[q + 1], r[q + 2], a, b);
        v[k] += v[q];
        v[k + 1] += v[q + 1];
        v[k + 2] += v[q + 2];
      }
    }
  }

  // The woody stalk remains fixed. Turn each blade cross-section as a
  // unit about the preceding midrib station, preserving both the blade
  // width and every midrib segment. Small plants respond more quickly.
  function leaf({ base, nx, ny, h }, r, v, { gain, source, time: t, reverse }) {
    const row = stride * (nx + 1),
      middle = stride * (nx >> 1);
    const root = base + middle;
    const x = r[root],
      z = r[root + 2];
    const distance = hypot(x - source, z - S.HomeMap.sash.track);
    const phase = 4.7 * r[root + 1] + 2.35 * x - 0.29 * z;
    const beat = (2.04 + 0.49 / sqrt(h)) * (t - 0.21 * distance);
    const gust = 0.62 + 0.38 * sin(1.57 * t + 0.7 * x);
    const force = gain * exp(-0.235 * distance) * (reverse ? -1 : 1);
    for (let j = 1; j <= ny; j++) {
      const d = j / ny,
        power = force * d;
      const flap = sin(beat + phase - 1.04 * d);
      const a = power * (0.143 * gust + 0.123 * flap + 0.05 * sin(2.1 * beat - 2.6 * d));
      const b = power * (0.158 * cos(beat * 0.72 + phase) + 0.059 * sin(beat * 1.46 + 2 * d));
      const start = base + j * row;
      const q = start + middle - row;
      for (let k = start; k < start + row; k += stride) {
        turn(r, k, v, k, r[q], r[q + 1], r[q + 2], a, b);
        v[k] += v[q];
        v[k + 1] += v[q + 1];
        v[k + 2] += v[q + 2];
      }
    }
  }

  // Slide the inner pair along their rails. For a requested pleat depth,
  // intersect two circles at each node after removing the depth component
  // from the weft and warp lengths. Choose the branch toward the free edge.
  // Cost is paid once when the user changes the setting, never per gust.
  function unfold({ base, nx, ny, track }, r, v, spread) {
    if (track == null) return;
    const row = stride * (nx + 1);
    const a = spread * 0.01;
    const depth = sqrt(1 - 0.84 * a * (0.24 + 0.76 * a));
    const length2 = (p, q) =>
      (r[p] - r[q]) ** 2 +
      (r[p + 1] - r[q + 1]) ** 2 +
      (r[p + 2] - r[q + 2]) ** 2 -
      (v[p + 2] - v[q + 2]) ** 2;
    for (let j = ny; j >= 0; j--) {
      const start = base + j * row;
      for (let i = 0; i <= nx; i++) {
        const k = start + i * stride;
        const above = k + row,
          prev = k - stride;
        v[k + 2] = track + (r[k + 2] - track) * depth;
        if (j === ny) {
          if (i) v[k] = v[prev] + sqrt(Math.max(0, length2(k, prev) - (v[k + 1] - v[prev + 1]) ** 2));
        } else if (!i) {
          v[k + 1] = v[above + 1] - sqrt(Math.max(0, length2(k, above) - (v[k] - v[above]) ** 2));
        } else {
          const dx = v[above] - v[prev],
            dy = v[above + 1] - v[prev + 1];
          const d2 = dx * dx + dy * dy;
          const side = length2(k, prev);
          const along = (0.5 * (side - length2(k, above) + d2)) / d2;
          const across = sqrt(Math.max(0, side / d2 - along * along));
          v[k] = v[prev] + along * dx + across * dy;
          v[k + 1] = v[prev + 1] + along * dy - across * dx;
        }
      }
      for (let i = 0; i <= nx; i++) {
        const k = start + i * stride;
        const left = i ? k - stride : k,
          right = i < nx ? k + stride : k;
        const x = v[left + 2] - v[right + 2],
          z = v[right] - v[left];
        const ramp = Math.min(1, a * 4);
        const d = ramp / hypot(x, z);
        const X = x * d + (1 - ramp) * r[k + 3],
          Y = r[k + 4] * (1 - ramp),
          Z = z * d + (1 - ramp) * r[k + 5];
        const n = hypot(X, Y, Z);
        v[k + 3] = X / n;
        v[k + 4] = Y / n;
        v[k + 5] = Z / n;
      }
    }
  }

  function create(patches, size) {
    const geometry = S.HomeMesh.arrays(patches, size);
    const vertices = geometry.vertices;
    let base = 0;
    const parts = patches.map(({ breeze, nx, ny, h, track }) => {
      const part = { base, nx, ny, h, track, move: breeze === 'curtain' ? curtain : leaf };
      // Use otherwise unused fractional bits of the integer material
      // and layer attributes. Keep the original colour and baked UVs.
      for (let j = 0; j <= ny; j++)
        for (let i = 0; i <= nx; i++) {
          vertices[base + 9] += 0.125 + (0.5 * i) / nx;
          vertices[base + 10] += (0.5 * j) / ny;
          base += stride;
        }
      return part;
    });
    const original = vertices.slice(),
      rest = original.slice();
    let spread = 0;
    let key = '';
    function pose(frame) {
      const next = frame?.key ?? '';
      if (key === next) return false;
      key = next;
      if (spread !== (frame?.spread ?? 0)) {
        spread = frame?.spread ?? 0;
        rest.set(original);
        if (spread) for (const p of parts) unfold(p, original, rest, spread);
        vertices.set(rest);
      }
      if (frame?.gain) for (const p of parts) p.move(p, rest, vertices, frame);
      else vertices.set(rest);
      return true;
    }
    return { geometry, pose };
  }
  S.HomeBreeze = Object.freeze({ create, sample });
})(globalThis);
