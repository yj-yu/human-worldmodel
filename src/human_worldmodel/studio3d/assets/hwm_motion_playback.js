/* The moving body needs one camera and a 57-joint skin instead of a
 * pair of static poses. Share the local queue, projection, Z test, tone
 * mapping and selection buffers with the existing software preview. */
(function (S) {
  'use strict';
  function kernel({ skin, pose, rgb, projectVertices, rasterize, compositeImage, deform, resolve }) {
    const cache = new WeakMap();
    let slots, points, scratch, width, height;
    function load(layers) {
      slots = layers.map(({ vertices, indices, weights, offsets, limit, ranges, leftTissue }) => {
        // Only the pelvic insert can differ in the bind geometry. The
        // panels use the same registration, weights and scratch buffers.
        const left = leftTissue ? vertices.slice() : null;
        if (left) left.set(leftTissue, left.length - leftTissue.length);
        return {
          left,
          ranges,
          vertices,
          weights,
          offsets,
          indices,
          prefix: indices.subarray(0, limit),
          surface: { vertices: new Float32Array(vertices.length), indices },
        };
      });
      points = new Float32Array(8 * Math.max(...layers.map((row) => row.vertices.length / 12)));
      width = 0;
    }
    // A foot crop is defined in the *bind* mesh. It stays valid as the
    // joints move. Keep a boundary triangle intact even if only one vertex
    // lies inside, then let the normal fragment test clip its edge.
    function compact(row, faces, foot) {
      const n = row.vertices.length / 12;
      const remap = new Uint32Array(n);
      let used = 0;
      if (foot) {
        const inside = new Uint8Array(n);
        const side = Math.sign(foot),
          high = Math.abs(foot);
        for (let i = 0; i < n; ++i)
          inside[i] = side * row.vertices[i * 12] >= 0 && row.vertices[i * 12 + 1] <= high;
        const kept = new Uint32Array(faces.length);
        for (let i = 0; i < faces.length; i += 3) {
          const a = faces[i],
            b = faces[i + 1],
            c = faces[i + 2];
          if (!inside[a] && !inside[b] && !inside[c]) continue;
          kept[used++] = a;
          kept[used++] = b;
          kept[used++] = c;
        }
        faces = kept.subarray(0, used);
      }
      if (!faces.length) return null;
      // Retain vertex and triangle order. The skinning pass reads tuples
      // from the beginning of the weight buffer, so give it its own copy.
      for (let i = 0; i < faces.length; ++i) remap[faces[i]] = 1;
      let total = 0;
      for (let i = 0; i < n; ++i) if (remap[i]) remap[i] = ++total;
      if (total === n && row.indices.length === faces.length) return row;
      const vertices = new Float32Array(12 * total);
      const weights = new Uint8Array(8 * total);
      const offsets = new Float32Array(6 * total);
      for (let i = 0; i < n; ++i) {
        if (!remap[i]) continue;
        const d = remap[i] - 1;
        for (let j = 0; j < 12; ++j) vertices[d * 12 + j] = row.vertices[i * 12 + j];
        for (let j = 0; j < 8; ++j) weights[d * 8 + j] = row.weights[i * 8 + j];
        for (let j = 0; j < 6; ++j) offsets[d * 6 + j] = row.offsets[i * 6 + j];
      }
      const indices = new Uint32Array(faces.length);
      for (let i = 0; i < faces.length; ++i) indices[i] = remap[faces[i]] - 1;
      return {
        vertices,
        weights,
        offsets,
        surface: { vertices: new Float32Array(vertices.length), indices },
      };
    }
    // Keep only the most recent crop on each layer. Rotation or a new
    // time sample does not invalidate it. A new set of meshes does.
    function subset(row, i, state) {
      const foot = state.footScan || 0;
      const part = i === 1 ? state.muscleOnly || (state.diaphragmOnly ? -1 : 0) : 0;
      if (!foot && !part) return row;
      if (row.foot === foot && row.part === part) return row.crop;
      let faces = row.indices;
      if (part > 0) {
        const [first, count] = row.ranges.get(part) || [0, 0];
        faces = faces.subarray(first, first + count);
      } else if (part === -1) faces = row.prefix;
      row.foot = foot;
      row.part = part;
      row.crop = compact(row, faces, foot);
      return row.crop;
    }
    function resize(w, h) {
      width = w;
      height = h;
      const n = w * h;
      scratch = new Uint8ClampedArray(4 * n);
      for (const row of slots)
        row.buffer = {
          depth: new Float32Array(n),
          ids: new Uint16Array(n),
          rgba: new Uint8ClampedArray(4 * n),
        };
    }
    function pane(scene, { x, y, actor, colors, chest, beat, pump, air }, left = false) {
      const f = { ...scene.frame, x, y };
      const state = scene.state;
      if (width !== f.width || height !== f.height) resize(f.width, f.height);
      for (let i = 0; i < slots.length; i++) {
        const { buffer } = slots[i];
        const shape =
          !i || state.levels[i] || state.layerSplit?.levels[i] ? subset(slots[i], i, state) : null;
        if (!shape) {
          buffer.ids.fill(0);
          continue;
        }
        const { weights, offsets, surface } = shape;
        const vertices = left && shape.left ? shape.left : shape.vertices;
        // Respiratory expansion, contraction in the local frame and
        // articulation each happen once, in the ordinary renderer's order.
        deform(vertices, surface.vertices, offsets, i, chest);
        const mesh = actor ? skin(surface, actor, pump, 0, weights, cache, pose, colors, rgb) : surface;
        projectVertices(mesh, points, f, actor ? 0 : pump, 0, state.plane, 0, state.footScan, vertices);
        rasterize(mesh, points, width, height, buffer, true, null, false, null, null, state.pane);
      }
      const pixels = new Uint8ClampedArray(width * height * 4),
        ids = new Uint16Array(width * height);
      compositeImage(
        f,
        { ...state, pose: actor, beat, pump, air },
        slots.map((row) => row.buffer),
        { data: pixels },
        ids,
        null,
      );
      resolve(pixels, ids, width, height, scratch);
      return { pixels, ids };
    }
    function render(data) {
      // Finish and resolve both panes before publishing either set of IDs.
      const panes = [];
      if (data.left) panes.push(pane(data.scene, data.left, true));
      panes.push(pane(data.scene, data));
      return panes;
    }
    return { load, render };
  }

  function surfaces(layers, s) {
    const rows = S.BodyPlayback.geometry(layers, s);
    for (let i = 0; i < rows.length; i++) {
      const layer = layers[i];
      const source = layer.tract ? layer.tract.project(s.bladder, s.tractOnly) : layer;
      if (layer.tract && s.leftBladder != null && s.leftBladder !== s.bladder)
        rows[i].leftTissue = layer.tract.vertices(s.leftBladder).slice();
      if (i === 1) rows[i].ranges = S.Body.partRanges(layer);
      rows[i].weights = S.ReachBinding.bind(source.bindSource || source, true);
    }
    return rows;
  }

  // Pan with a moving chest without invalidating future frames. The
  // view chosen by the user, viewport size, visibility and bladder volume
  // still invalidate the cache. Only geometry goes to a worker.
  function camera(frame, s) {
    const scene = S.BodyPlayback.scene({ ...frame, x: 0, y: 0 }, s);
    scene.state.arterialOnly = !!s.arterialOnly;
    scene.state.muscleOnly = s.muscleOnly || 0;
    scene.state.footScan = s.footScan || 0;
    scene.state.layerSplit = s.layerSplit;
    if (s.layerSplit?.only) scene.state.pane = S.Body.splitBounds(s.layerSplit, frame.width, frame.height);
    scene.stamp += JSON.stringify([
      s.motionView,
      s.leftBladder,
      scene.state.arterialOnly,
      scene.state.muscleOnly,
      scene.state.footScan,
      scene.state.layerSplit,
    ]);
    return scene;
  }

  function sample(row, view) {
    const { beat, breath, tidal } = row.state;
    const p = row.pose;
    return {
      x: view.x,
      y: view.y,
      beat,
      pump: S.Body.wave(beat),
      air: S.Body.expiration(breath, tidal),
      chest: S.Thorax.frame(breath, tidal),
      actor: p
        ? { bones: p.bones, coordinates: p.coordinates, signal: p.signal, activity: p.activity }
        : null,
      colors: p?.activity ? S.GaitRig.preview.palette(p.signal) : [],
    };
  }
  function create(start, speed, until, sampleAt) {
    return S.BodyPlayback.create(start, speed, until, sampleAt, {
      renderer: kernel,
      surfaces,
      camera,
      live: true,
    });
  }
  S.MotionPlayback = Object.freeze({ create, kernel, surfaces, camera, sample });
})(globalThis.HWMStudio);
