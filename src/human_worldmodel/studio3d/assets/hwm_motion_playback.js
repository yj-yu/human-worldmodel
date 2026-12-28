/* The moving body needs one camera and a 57-joint skin instead of a
 * pair of static poses. Share the local queue, projection, Z test, tone
 * mapping and selection buffers with the existing software preview. */
(function (S) {
  'use strict';
  function kernel({ skin, pose, rgb, projectVertices, rasterize, compositeImage, deform, resolve }) {
    const cache = new WeakMap();
    let slots, points, scratch, width, height;
    function load(layers) {
      slots = layers.map(({ vertices, indices, weights, offsets, limit, ranges }) => ({
        ranges,
        vertices,
        weights,
        offsets,
        indices,
        prefix: indices.subarray(0, limit),
        surface: { vertices: new Float32Array(vertices.length), indices },
      }));
      points = new Float32Array(8 * Math.max(...layers.map((row) => row.vertices.length / 12)));
      width = 0;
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
    function render({ scene, x, y, actor, colors, chest, beat, pump, air }) {
      const f = { ...scene.frame, x, y };
      const state = scene.state;
      if (width !== f.width || height !== f.height) resize(f.width, f.height);
      for (let i = 0; i < slots.length; i++) {
        const { buffer, vertices, weights, offsets, surface, indices, prefix } = slots[i];
        if (i && !state.levels[i]) {
          buffer.ids.fill(0);
          continue;
        }
        if (i === 1 && state.muscleOnly) {
          const [first, count] = slots[i].ranges.get(state.muscleOnly) || [0, 0];
          surface.indices = indices.subarray(first, first + count);
        } else surface.indices = i === 1 && state.diaphragmOnly ? prefix : indices;
        // Respiratory expansion, contraction in the local frame and
        // articulation each happen once, in the ordinary renderer's order.
        deform(vertices, surface.vertices, offsets, i, chest);
        const mesh = actor ? skin(surface, actor, pump, 0, weights, cache, pose, colors, rgb) : surface;
        projectVertices(mesh, points, f, actor ? 0 : pump, 0, state.plane, 0, state.footScan, vertices);
        rasterize(mesh, points, width, height, buffer);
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
      return [{ pixels, ids }];
    }
    return { load, render };
  }

  function surfaces(layers, s) {
    const rows = S.BodyPlayback.geometry(layers, s);
    for (let i = 0; i < rows.length; i++) {
      const layer = layers[i];
      const source = layer.tract ? layer.tract.project(s.bladder, s.tractOnly) : layer;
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
    scene.stamp += JSON.stringify([
      s.motionView,
      scene.state.arterialOnly,
      scene.state.muscleOnly,
      scene.state.footScan,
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
