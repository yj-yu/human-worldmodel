/* Explicitly loaded, integrity-checked SPARC microscopy at the native XY
 * spacing. Zero pixels have no stored value. A rank index allows one voxel
 * to be read without expanding a 214 MB dense image. */
(function (S) {
  'use strict';
  const I = S.Islet,
    D = S.IsletData,
    M = S.IsletNativeMeta;
  function count(x) {
    x = x - ((x >>> 1) & 0x55555555);
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
  }
  function index(bytes) {
    if (M.format !== 1 || bytes.length !== M.expanded) throw new RangeError('Native dimensions');
    const [nx, ny, nz] = D.shape;
    const blocks = (nx * ny * nz) / 32;
    const source = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 0;
    function channel(n) {
      const mask = at;
      at += blocks * 4;
      const values = at;
      at += n;
      // Each group has at most 32,768 occupied slots, so relative ranks
      // fit in two bytes. A block contains 8 columns and 4 rows.
      const base = new Uint32Array(blocks / 1024);
      const offset = new Uint16Array(blocks);
      let prefix = 0;
      for (let k = 0; k < blocks; k++) {
        const group = k >>> 10;
        if ((k & 1023) === 0) base[group] = prefix;
        offset[k] = prefix - base[group];
        prefix += count(source.getUint32(mask + k * 4, true));
      }
      if (prefix !== n) throw new RangeError('Stain length');
      return (block, bit) => {
        const live = source.getUint32(mask + 4 * block, true);
        if (!(live & bit)) return 0;
        return bytes[values + base[block >>> 10] + offset[block] + count(live & (bit - 1))];
      };
    }
    const [a, b, c] = M.nonzero.map(channel);
    if (at !== bytes.length) throw new RangeError('Unexpected native field length');
    const columns = Uint16Array.from({ length: nx }, (_, j) =>
      Math.floor(I.coordinate((j + 0.5) * D.nativePitch[0])),
    );
    function reader() {
      // Vessel coverage is an independent annotation grid at the overview
      // pitch. Do not generate artificial sub-pixel detail for this layer.
      const { vessel } = I.field();
      const stride = D.size[0];
      return (x, y, z) => {
        const block = (z * (ny >>> 2) + (y >>> 2)) * (nx >>> 3) + (x >>> 3);
        const bit = 1 << ((y & 3) * 8 + (x & 7));
        const path = vessel[(z * stride + columns[y]) * stride + columns[x]];
        return a(block, bit) | (b(block, bit) << 8) | (c(block, bit) << 16) | (path << 24);
      };
    }
    function sample(cell) {
      const word = reader()(...cell);
      return [word & 255, (word >>> 8) & 255, (word >>> 16) & 255, word >>> 24];
    }
    return Object.freeze({
      native: true,
      size: D.shape,
      edge: (x, k) => x / D.nativePitch[k],
      center: (i, k) => (i + 0.5) * D.nativePitch[k],
      width: (i, k) => D.nativePitch[k],
      reader,
      sample,
    });
  }
  async function collect(stream, limit, signal, progress) {
    const reader = stream.getReader();
    const data = new Uint8Array(limit);
    let position = 0;
    try {
      for (;;) {
        signal?.throwIfAborted();
        const { done, value } = await reader.read();
        if (done) break;
        if (position + value.length > limit) throw new RangeError('Excess field data');
        data.set(value, position);
        position += value.length;
        progress?.(position / limit);
      }
      if (position !== limit) throw new RangeError('Truncated field');
      return data;
    } finally {
      await reader.cancel().catch(() => {});
    }
  }
  async function verify(bytes, signal) {
    if (bytes.length !== M.bytes) throw new RangeError('Pack size');
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const hex = Array.from(hash, (i) => i.toString(16).padStart(2, '0')).join('');
    if (hex !== M.sha256) throw new Error('Microscopy checksum');
    signal?.throwIfAborted();
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const raw = await collect(stream, M.expanded, signal);
    return index(raw);
  }
  async function load(file, signal, progress) {
    let stream;
    if (file) {
      if (file.size !== M.bytes) throw new RangeError('Pack size');
      stream = file.stream();
    } else {
      if (!S.isletResource || S.isletResource !== 'islet-' + M.sha256.slice(0, 16) + '.pack')
        throw new Error('No local pack');
      const response = await fetch('./assets/' + S.isletResource, {
        mode: 'same-origin',
        credentials: 'omit',
        redirect: 'error',
        signal,
      });
      if (!response.ok) {
        response.body?.cancel().catch(() => {});
        throw new Error('Microscopy download');
      }
      stream = response.body;
    }
    const compressed = await collect(stream, M.bytes, signal, progress);
    return verify(compressed, signal);
  }
  S.IsletNative = Object.freeze({ verify, load });
})(globalThis.HWMStudio);
