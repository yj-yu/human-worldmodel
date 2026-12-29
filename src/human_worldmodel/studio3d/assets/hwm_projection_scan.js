/* Orthographic line integrals through oriented surfaces. Coordinates
 * come from the exact posed body frame. Depth increases towards the eye.
 * Keep this function self-contained for the optional local web worker. */
(function (S) {
  'use strict';
  function scan({ position, faces, labels }, { width, height, m, x, y, scale }, pick = null) {
    const count = labels.length,
      n = width * height;
    if (!(scale > 0) || width < 1 || height < 1 || !Number.isSafeInteger(n) || n > 4000000)
      throw RangeError('Projection size');
    // Pixel centres are at integer coordinates in the private raster frame.
    // A translated face on an exact pixel centre can otherwise drift by
    // one ulp and lose a whole row. Snap only numerical ties in pixels.
    const snap = (v) => (Math.abs(v - Math.round(v)) < 1e-10 ? Math.round(v) : v);
    const coords = new Float64Array(position.length);
    for (let j = 0; j < position.length; j += 3) {
      const a = position[j],
        b = position[j + 1] - 0.86,
        c = position[j + 2];
      coords[j] = snap(width * 0.5 - 0.5 + scale * (a * m[0] + c * m[6] + x));
      coords[j + 1] = snap(height * 0.5 - 0.5 - scale * (a * m[1] + b * m[4] + c * m[7] + y));
      coords[j + 2] = 1000 * (a * m[2] + b * m[5] + c * m[8]);
    }
    // Sweep the image once. Half-open edge intervals and interpolation in
    // increasing y order give adjacent triangles the same seam coordinate.
    const bins = new Int32Array(height).fill(-1),
      links = new Int32Array(count);
    const top = new Int32Array(count),
      mid = new Int32Array(count),
      bottom = new Int32Array(count);
    const side = new Int8Array(count);
    for (let i = 0; i < count; i++) {
      let a = faces[3 * i] * 3,
        b = faces[3 * i + 1] * 3,
        c = faces[3 * i + 2] * 3;
      if (
        Math.max(coords[a], coords[b], coords[c]) <= 0 ||
        Math.min(coords[a], coords[b], coords[c]) > width - 1
      )
        continue;
      const ya = coords[a + 1],
        yb = coords[b + 1],
        yc = coords[c + 1];
      const low = Math.max(0, Math.ceil(Math.min(ya, yb, yc)));
      if (low >= height || low >= Math.max(ya, yb, yc)) continue;
      const area = (coords[b] - coords[a]) * (yc - ya) - (coords[c] - coords[a]) * (yb - ya);
      if (!area) continue;
      side[i] = area < 0 ? 1 : -1;
      if (coords[a + 1] > coords[b + 1]) {
        const t = a;
        a = b;
        b = t;
      }
      if (coords[b + 1] > coords[c + 1]) {
        const t = b;
        b = c;
        c = t;
      }
      if (coords[a + 1] > coords[b + 1]) {
        const t = a;
        a = b;
        b = t;
      }
      top[i] = a;
      mid[i] = b;
      bottom[i] = c;
      links[i] = bins[low];
      bins[low] = i;
    }
    // A depth list is needed for just one scanline. No maximum on how
    // many ribs, vertebrae or limbs may contribute to a particular ray.
    const heads = new Int32Array(width),
      active = new Int32Array(count);
    let size = 0,
      cap = width * 8 + 64;
    let depth = new Float64Array(cap),
      tag = new Int32Array(cap),
      next = new Int32Array(cap);
    function grow() {
      cap *= 2;
      const d = new Float64Array(cap),
        t = new Int32Array(cap),
        u = new Int32Array(cap);
      d.set(depth);
      t.set(tag);
      u.set(next);
      depth = d;
      tag = t;
      next = u;
    }
    const mm = new Float32Array(n * 7),
      invalid = new Uint8Array(n),
      winding = new Int32Array(7);
    // A single linked section can be captured in this same pass.
    const saved = height === 1 || pick !== null ? [] : null;
    let rejected = 0;
    for (let row = 0; row < height; row++) {
      const sections = row === pick || height === 1 ? saved : null;
      heads.fill(0);
      let written = 0,
        used = 0;
      for (let i = bins[row]; i !== -1; i = links[i]) active[size++] = i;
      for (let k = 0; k < size; k++) {
        const i = active[k],
          a = top[i],
          b = mid[i],
          c = bottom[i];
        if (row >= coords[c + 1]) continue;
        active[written++] = i;
        const upper = row < coords[b + 1],
          q = upper ? a : b,
          r = upper ? b : c;
        const t = (row - coords[a + 1]) / (coords[c + 1] - coords[a + 1]),
          u = (row - coords[q + 1]) / (coords[r + 1] - coords[q + 1]);
        const xa = coords[a] + t * (coords[c] - coords[a]),
          xb = coords[q] + u * (coords[r] - coords[q]);
        const lo = Math.max(0, Math.ceil(Math.min(xa, xb))),
          hi = Math.min(width, Math.ceil(Math.max(xa, xb)));
        if (hi <= lo) continue;
        const za = coords[a + 2] + t * (coords[c + 2] - coords[a + 2]),
          zb = coords[q + 2] + u * (coords[r + 2] - coords[q + 2]);
        const dz = (zb - za) / (xb - xa);
        while (used + hi - lo >= cap) grow();
        for (let col = lo; col < hi; col++) {
          const d = za + (col - xa) * dz,
            j = ++used;
          depth[j] = d;
          tag[j] = i;
          let p = heads[col];
          if (!p || d >= depth[p]) {
            next[j] = p;
            heads[col] = j;
            continue;
          }
          while (next[p] && depth[next[p]] > d) p = next[p];
          next[j] = next[p];
          next[p] = j;
        }
      }
      size = written;
      for (let col = 0; col < width; col++) {
        const head = heads[col];
        if (!head) continue;
        const pixel = row * width + col,
          from = sections?.length;
        // Nonzero winding is a union within one class. Count only within
        // the outer surface. The highest priority active material owns the
        // interval, even at an atlas overlap. Empty spaces remain empty.
        let mask = 0;
        for (let j = head; j; j = next[j]) {
          const i = tag[j],
            k = labels[i];
          winding[k] += side[i];
          if (winding[k] !== 0) mask |= 1 << k;
          else mask &= ~(1 << k);
          if (mask & 1 && next[j]) {
            const type = 31 - Math.clz32(mask),
              hi = depth[j],
              lo = depth[next[j]];
            mm[pixel * 7 + type] += hi - lo;
            if (sections && hi > lo) sections.push(col, type, hi, lo);
          }
        }
        if (mask) {
          // Do not display or average an unpaired ray as a measurement.
          mm.fill(0, pixel * 7, pixel * 7 + 7);
          winding.fill(0);
          if (sections) sections.length = from;
          invalid[pixel] = 1;
          rejected++;
        }
      }
    }
    return { width, height, mm, invalid, rejected, sections: saved };
  }
  function slice(geometry, frame, row) {
    const y = frame.y + (row + 0.5 - frame.height / 2) / frame.scale;
    return scan(geometry, { ...frame, y, height: 1 });
  }
  S.ProjectionScan = Object.freeze({ scan, slice });
})(globalThis.HWMStudio);
