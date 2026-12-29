/* Material boundaries for the orthographic transmission study. Adapted
 * from BodyParts3D, © The Database Center for Life Science, CC BY 4.0.
 * The original cutaway, atlas and picking buffers are left intact. */
(function (S) {
  'use strict';
  const outerIndices = new WeakMap();
  // FJ2810 is a closed skin shell. The two margins below separate its
  // inner and outer leaflets. Each directed edge keeps an exterior
  // triangle on its left. See tools/atlas/PROJECTION.md.
  const lids = [
    [
      24419, 24420, 24436, 24439, 24443, 25349, 26278, 26282, 26290, 26962, 26963, 27809, 27820, 28725, 28719,
      28715, 28718, 28714, 27803, 27801, 27799, 27794, 27035, 27029, 27027, 27020, 26202, 26200, 26276, 24428,
      24425, 24418,
    ],
    [
      33229, 33231, 33275, 33914, 33917, 34005, 34019, 34026, 34717, 34718, 34721, 35367, 35371, 36047, 36051,
      36942, 36945, 36935, 36933, 36930, 36924, 36045, 35365, 35363, 35362, 34707, 34705, 34630, 33996, 33990,
      33986, 33979, 33975, 33327, 33322,
    ],
  ];
  function exterior(run) {
    const { index: f, xyz, start, end } = run;
    if (outerIndices.has(f)) return outerIndices.get(f);
    const count = (end - start) / 3;
    if (count !== 115718) throw Error('Unrecognised skin topology');
    const successor = new Int32Array(xyz.length / 3).fill(-1);
    for (const lid of lids)
      for (let i = 0; i < lid.length; i++) successor[lid[i]] = lid[(i + 1) % lid.length];
    // Index half-edges by their first vertex. The lids form the only
    // barriers to the face flood. Bind-space vertex IDs survive breathing.
    const head = new Int32Array(successor.length).fill(-1),
      next = new Int32Array(3 * count);
    for (let i = 0; i < next.length; i++) {
      const u = f[start + i];
      next[i] = head[u];
      head[u] = i;
    }
    const queue = new Int32Array(count),
      seen = new Uint8Array(count);
    let used = 1,
      boundary = 0;
    seen[0] = 1;
    for (let k = 0; k < used; k++) {
      const face = queue[k] * 3;
      for (let e = 0; e < 3; e++) {
        const u = f[start + face + e],
          v = f[start + face + ((e + 1) % 3)];
        if (successor[u] === v) {
          boundary++;
          continue;
        }
        let j = head[v];
        while (j !== -1 && f[start + j + (j % 3 === 2 ? -2 : 1)] !== u) j = next[j];
        if (j === -1) throw Error('Missing half-edge on skin');
        const other = Math.floor(j / 3);
        if (!seen[other]) {
          seen[other] = 1;
          queue[used++] = other;
        }
      }
    }
    if (used !== 62171 || boundary !== 67) throw Error('Skin boundaries have moved');
    const indices = new Uint32Array((used + boundary) * 3);
    let n = 0;
    for (let i = 0; i < count; i++)
      if (seen[i]) {
        const j = start + 3 * i;
        indices[n++] = f[j];
        indices[n++] = f[j + 1];
        indices[n++] = f[j + 2];
      }
    // Close each margin with a small fan. The two added vertices are
    // re-evaluated in the posed coordinates, with reversed boundary order.
    for (const [j, lid] of lids.entries())
      for (const u of lid) {
        indices[n++] = successor[u];
        indices[n++] = u;
        indices[n++] = successor.length + j;
      }
    outerIndices.set(f, indices);
    return indices;
  }
  function envelope(run) {
    const f = exterior(run);
    const xyz = new Float32Array(run.xyz.length + 6);
    xyz.set(run.xyz);
    for (const [i, lid] of lids.entries())
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (const u of lid) s += xyz[3 * u + k];
        xyz[run.xyz.length + i * 3 + k] = s / lid.length;
      }
    return { xyz, index: f };
  }
  // Material 0 is also the occupancy mask. Higher IDs displace lower ones
  // only within the envelope. Muscle, fat and unlabelled tissue share µ.
  // Keep the myocardium and kidneys as landmarks with the same coefficient.
  function material({ key, group, layer, name }) {
    if (layer === 0) return 0;
    if (group.startsWith('lung-')) return 1;
    if (group === 'heart') return 2;
    if (group === 'kidney') return 3;
    if (key === 'FJ3149') return 4;
    if (group === 'bronchi' || ['FJ2450', 'FJ2539', 'FJ2541'].includes(key)) return 5;
    if (layer === 2 && group !== 'tendon' && group !== 'discs' && !/cartilage/i.test(name)) return 6;
    return -1;
  }
  function lumen(volume) {
    const U = S.Urinary,
      row = U.reference(),
      state = U.shape(row, volume);
    // The organ study retains an outer wall down to its display floor.
    // The fluid inside that wall can still drain all the way to zero.
    const shown = Math.min(volume, state.shown);
    const inner = state.inner * Math.cbrt(shown / state.shown);
    const xyz = Float32Array.from(U.shell(row, { ...state, inner }, true), (n) => n / 1000);
    return { xyz, index: shown ? row.faces : new Uint32Array(), shown };
  }
  function assemble(rows, volume, bind) {
    // Pack just the vertices referenced by each material. Keep the surface
    // groups together for independent checks, including signed volumes.
    const spans = [],
      offsets = new Map(),
      owners = new Map();
    let vertices = 0,
      triangles = 0,
      shown;
    for (const row of rows)
      for (const run of row.runs) {
        const m = material(run.part);
        if (m < 0) continue;
        let { xyz, index, start, end } = run;
        if (run.part.group === 'skin' || m === 4) {
          const shell = m === 4 ? lumen(volume) : envelope(run);
          if (m === 4) shown = shell.shown;
          xyz = shell.xyz;
          index = shell.index;
          start = 0;
          end = index.length;
        }
        if (!offsets.has(xyz)) {
          offsets.set(xyz, new Int32Array(xyz.length / 3).fill(-1));
          owners.set(xyz, { row, kind: m });
        }
        const remap = offsets.get(xyz);
        for (let j = start; j < end; j++) if (remap[index[j]] < 0) remap[index[j]] = vertices++;
        const last = triangles + (end - start) / 3;
        spans.push({ key: run.part.key, m, xyz, index, start, end, first: triangles, last });
        triangles = last;
      }
    if (!Number.isFinite(shown)) throw Error('Missing urinary surface');
    const position = new Float32Array(3 * vertices),
      faces = new Uint32Array(3 * triangles),
      labels = new Uint8Array(triangles);
    for (const [xyz, map] of offsets) {
      const owner = owners.get(xyz);
      bind?.(owner.row, map, owner.kind);
      for (let j = 0; j < map.length; j++) {
        if (map[j] === -1) continue;
        for (let k = 0; k < 3; k++) position[3 * map[j] + k] = xyz[3 * j + k];
      }
    }
    for (const { m, xyz, index, start, end, first, last } of spans) {
      const map = offsets.get(xyz);
      labels.fill(m, first, last);
      for (let j = start, i = 3 * first; j < end; j++) faces[i++] = map[index[j]];
    }
    const parts = spans.map(({ key, m, first, last }) => ({ key, m, first, last }));
    return { position, faces, labels, parts, shown };
  }
  // Cache exactly the same per-vertex coefficients as BodyRay.refit.
  // Bounds for unrelated body parts and the original indices are only
  // needed on first use. A comparison can hold two independent poses.
  function compile(ray, state) {
    ray.set(state.beat, state.breath, state.tidal, state.volume);
    const ids = [],
      coefficients = [],
      heart = [];
    let fluid, caps;
    function bind({ vertices: v, ventOffsets: o }, map, kind) {
      if (kind === 4) {
        fluid = map;
        return;
      }
      for (let i = 0; i < map.length && i * 12 < v.length; i++) {
        if (map[i] < 0) continue;
        const j = i * 12,
          k = i * 6,
          pump = v[j + 10] >> 12 === 7;
        if (!pump && !o[k + 3] && !o[k + 4] && !o[k + 5]) continue;
        const loc = 3 * map[i];
        ids.push(loc);
        if (pump) heart.push(loc);
        coefficients.push(
          v[j] + o[k],
          v[j + 1] + o[k + 1],
          v[j + 2] + o[k + 2],
          o[k + 3],
          o[k + 4],
          o[k + 5],
        );
      }
      if (kind === 0 && map.length === v.length / 12 + 2) {
        caps = lids.map((lid, i) => ({
          index: 3 * map[map.length - 2 + i],
          ring: lid.map((id) => 3 * map[id]),
        }));
      }
    }
    const first = assemble(ray.surfaceRows(), state.volume, bind);
    if (!caps || !fluid) throw Error('Missing reference anatomy');
    const index = Int32Array.from(ids),
      values = Float64Array.from(coefficients);
    const hasFluid = first.shown > 0;
    function pose({ beat, breath, tidal, volume }) {
      if (volume > 0 !== hasFluid) throw Error('Projection topology changed');
      const t = tidal > 0 ? S.Thorax.frame(breath, tidal).t : 0;
      const pump = S.Body.wave(beat);
      const p = first.position.slice();
      for (let i = 0, j = 0; i < index.length; i++, j += 6) {
        const k = index[i];
        p[k] = values[j] + t * values[j + 3];
        p[k + 1] = values[j + 1] + t * values[j + 4];
        p[k + 2] = values[j + 2] + t * values[j + 5];
      }
      if (pump) {
        const tmp = new Float64Array(5);
        for (const k of heart) {
          S.Body.pose(p[k], p[k + 1], p[k + 2], 7, pump, 0, tmp);
          p[k] = tmp[0];
          p[k + 1] = tmp[1];
          p[k + 2] = tmp[2];
        }
      }
      for (const { index, ring } of caps)
        for (let k = 0; k < 3; k++) {
          let s = 0;
          for (const j of ring) s += p[j + k];
          p[index + k] = s / ring.length;
        }
      const result = { ...first, position: p };
      if (hasFluid && volume !== first.shown) {
        const inner = lumen(volume);
        result.shown = inner.shown;
        for (let i = 0; i < fluid.length; i++)
          if (fluid[i] !== -1) {
            const j = 3 * fluid[i],
              a = 3 * i;
            p[j] = inner.xyz[a];
            p[j + 1] = inner.xyz[a + 1];
            p[j + 2] = inner.xyz[a + 2];
          }
      }
      return result;
    }
    return { first, pose, hasFluid };
  }
  S.ProjectionGeometry = Object.freeze({ material, assemble, compile });
})(globalThis.HWMStudio);
