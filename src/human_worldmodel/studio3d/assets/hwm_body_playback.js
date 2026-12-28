/* CPU rendering for synchronized anatomical playback. Prepare complete
 * frames with the atlas' own vertices, poses, Z buffer and picking IDs.
 * A worker receives only the animation geometry and mechanical phases.
 * No day, profile, observations, URL or external script enters a job. */
(function (S) {
  'use strict';

  // Handed to a worker along with the exact same lighting, raster and
  // composite functions used synchronously by Body. The worker owns its
  // scratch arrays and only transfers finished panels.
  function kernel({ center, projectVertices, rasterize, compositeImage, deform, resolve }) {
    let layers, buffers, points, lights, f, state, stamp, scratch;

    // Every point except myocardium and lungs translates affinely in the
    // expansion parameter. A face outside the same side of the viewport
    // at both ends cannot cross the viewport in between. Allow one pixel
    // of slack for Float32 storage. Retain the original face order.
    function crop(row, index) {
      const v = row.vertices,
        d = row.offsets,
        m = f.m,
        n = v.length / 12;
      const slab = new Uint8Array(n),
        used = new Uint8Array(n);
      const end = index === 1 && state.diaphragmOnly ? row.limit : row.indices.length;
      for (let j = 0, k = 0, i = 0; i < n; i++, j += 12, k += 6) {
        const x = v[j] + d[k],
          y = v[j + 1] + d[k + 1] - center,
          z = v[j + 2] + d[k + 2];
        const u = f.width * 0.5 + f.scale * (m[0] * x + m[6] * z + f.x) - 0.5;
        const h = f.height * 0.5 - f.scale * (m[1] * x + m[4] * y + m[7] * z + f.y) - 0.5;
        const du = f.scale * (m[0] * d[k + 3] + m[6] * d[k + 5]),
          dh = -f.scale * (m[1] * d[k + 3] + m[4] * d[k + 4] + m[7] * d[k + 5]);
        slab[i] =
          (u < -1 && u + du < -1 ? 1 : 0) |
          (u >= f.width && u + du >= f.width ? 2 : 0) |
          (h < -1 && h + dh < -1 ? 4 : 0) |
          (h >= f.height && h + dh >= f.height ? 8 : 0);
      }
      const list = new Uint32Array(end);
      let count = 0;
      const pose = [];
      for (let j = 0; j < end; j += 3) {
        const a = row.indices[j],
          b = row.indices[j + 1],
          c = row.indices[j + 2];
        if (slab[a] & slab[b] & slab[c]) continue;
        list[count++] = a;
        list[count++] = b;
        list[count++] = c;
        used[a] = used[b] = used[c] = 1;
      }
      for (let i = 0, k = 0; i < n; i++, k += 6)
        if (used[i] && (d[k] || d[k + 1] || d[k + 2] || d[k + 3] || d[k + 4] || d[k + 5])) pose.push(i);
      const changed = Uint32Array.from(pose);
      const surface = { vertices: v, indices: list.subarray(0, count) };
      const pp = new Float32Array(8 * n);
      projectVertices(surface, pp, f, 0, 0, state.plane);
      function update(t) {
        // Reproduce the Float32 write in Thorax.deform before projecting.
        for (let j = 0; j < changed.length; j++) {
          const i = changed[j],
            k = i * 6,
            a = i * 12,
            b = i * 8;
          const x = Math.fround(v[a] + (d[k] + d[k + 3] * t));
          const y = Math.fround(v[a + 1] + (d[k + 1] + d[k + 4] * t)) - center;
          const z = Math.fround(v[a + 2] + (d[k + 2] + d[k + 5] * t));
          pp[b] = f.width * 0.5 + f.scale * (m[0] * x + m[6] * z + f.x) - 0.5;
          pp[b + 1] = f.height * 0.5 - f.scale * (m[1] * x + m[4] * y + m[7] * z + f.y) - 0.5;
          pp[b + 2] = m[2] * x + m[5] * y + m[8] * z;
        }
        rasterize(surface, pp, f.width, f.height, buffers[index]);
      }
      return update;
    }
    function setup(scene) {
      f = scene.frame;
      state = scene.state;
      stamp = scene.stamp;
      const n = f.width * f.height;
      scratch = new Uint8ClampedArray(4 * n);
      buffers = layers.map(() => ({
        depth: new Float32Array(n),
        ids: new Uint16Array(n),
        rgba: new Uint8ClampedArray(4 * n),
      }));
      lights = layers.map((row, i) => (!state.levels[i] || i === 5 || i === 6 ? null : crop(row, i)));
      points = new Float32Array((8 * Math.max(layers[5].vertices.length, layers[6].vertices.length)) / 12);
    }
    function paint(i, pump) {
      const row = layers[i];
      projectVertices(row.moving, points, f, pump, 0, state.plane);
      rasterize(row.moving, points, f.width, f.height, buffers[i]);
    }
    function render({ scene, chest, air, sides }) {
      if (stamp !== scene.stamp) setup(scene);
      for (const update of lights) if (update) update(chest.t);
      for (const i of [5, 6]) {
        const row = layers[i];
        row.moving ??= { vertices: new Float32Array(row.vertices.length), indices: row.indices };
        deform(row.vertices, row.moving.vertices, row.offsets, i, chest);
      }
      paint(5, 0);
      const n = f.width * f.height;
      return sides.map(({ beat, pump }) => {
        paint(6, pump);
        const pixels = new Uint8ClampedArray(4 * n),
          ids = new Uint16Array(n);
        compositeImage(f, { ...state, beat, pump, air }, buffers, { data: pixels }, ids, null);
        resolve(pixels, ids, f.width, f.height, scratch);
        return { pixels, ids };
      });
    }
    return {
      load(geometry) {
        layers = geometry;
        stamp = null;
      },
      render,
    };
  }
  function run(port, core) {
    port.onmessage = ({ data }) => {
      if (data.layers) core.load(data.layers);
      const pair = core.render(data);
      port.postMessage(
        { seq: data.seq, time: data.time, pair },
        pair.flatMap((p) => [p.pixels.buffer, p.ids.buffer]),
      );
    };
  }

  function workerText(helpers, renderer) {
    // These are bundled functions, never interpolated user data.
    const definitions = Object.entries(helpers).map(
      ([key, value]) => 'const ' + key + ' = ' + value.toString() + ';',
    );
    return [
      '"use strict";',
      ...definitions,
      '(' +
        run.toString() +
        ')(self, (' +
        renderer.toString() +
        ')({' +
        Object.keys(helpers).join(',') +
        '}));',
    ].join('\n');
  }
  function geometry(layers, s) {
    return layers.map((row) => {
      const source = row.tract ? row.tract.project(s.bladder, s.tractOnly) : row;
      return {
        vertices: source.vertices,
        indices: source.indices,
        offsets: row.vent.offsets,
        limit: row.vent.limit,
      };
    });
  }
  function scene(f, s) {
    const { width, height, m, scale, x, y } = f;
    const { levels, reveal, cut, diaphragmOnly, plane, part, focus, effects } = s;
    const frame = { width, height, m, scale, x, y };
    const state = { levels, reveal, cut, diaphragmOnly, plane, part, focus, effects };
    const stamp = JSON.stringify([frame, state, s.bladder, s.tractOnly]);
    return { frame, state, stamp };
  }
  function create(elapsed, speed, until, sample, adapter = {}) {
    const { renderer = kernel, surfaces = geometry, camera = scene, live = false } = adapter;
    let threads = Math.min(3, Math.max(1, (globalThis.navigator?.hardwareConcurrency || 2) - 1));
    // On a multi-core CPU spend part of the saved time on finer vessels.
    // Drop to the standard preview size on sustained load or a blocked worker.
    let pixels = threads === 3 ? 210000 : 140000;
    let lanes = [],
      generation = 0,
      initialized = false,
      disabled = false,
      shown = elapsed,
      desired = elapsed,
      issued = elapsed;
    let current = null,
      ready = [],
      pending = null,
      request = null,
      duration = 120,
      presented = 0,
      direct = 0,
      immediate = false,
      skipped = 0;
    function dispose() {
      for (const lane of lanes) lane.worker.terminate();
      lanes = [];
      ready = [];
      request = pending = current = null;
      immediate = false;
      generation++;
      initialized = false;
    }
    function fallback(event) {
      event?.preventDefault?.();
      disabled = true;
      pixels = 140000;
      dispose();
    }
    function invalidate() {
      ready = [];
      pending = null;
      immediate = false;
      generation++;
      issued = desired = shown;
    }
    function start(helpers) {
      const url = URL.createObjectURL(new Blob([workerText(helpers, renderer)], { type: 'text/javascript' }));
      try {
        for (let i = 0; i < threads; i++) {
          const worker = new Worker(url);
          const lane = { worker, busy: false, geometry: null };
          lanes.push(lane);
          worker.onerror = worker.onmessageerror = fallback;
          worker.onmessage = ({ data }) => {
            lane.busy = false;
            if (data.seq !== generation) return;
            if (lane.warm)
              duration = 0.85 * duration + 0.15 * Math.min(450, performance.now() - lane.started);
            if (presented >= 12 && duration > 235) pixels = 140000;
            lane.warm = true;
            if (data.time > shown) ready.push(data);
            else skipped++;
            if (request) {
              try {
                dispatch(request.layers, request.inputs);
              } catch {
                fallback();
              }
            }
          };
        }
      } finally {
        URL.revokeObjectURL(url);
      }
    }

    // A first frame includes thread startup, geometry transfer and JIT
    // compilation. Both views can render locally during that time.
    const late = (lane, now) => now - lane.started > (lane.warm ? 2500 : 10000);
    function dispatch(layers, s) {
      const id = [s.bladder, s.tractOnly, s.leftBladder].join('/');
      const now = performance.now();
      for (const lane of lanes) {
        if (lane.busy) {
          if (late(lane, now)) return fallback();
          continue;
        }
        if (issued >= until || ready.length >= 5) continue;
        const step = Math.max(1 / 24, Math.min(0.15, (duration * 0.00108) / lanes.length)) * speed;
        // Jobs are asynchronous. Schedule beyond the most recent screen
        // refresh, but cap the lead when a tab is hidden or under load.
        const lead = Math.min(0.23, duration * 0.001 + 0.028) * speed;
        const target = !presented || issued === shown ? desired + step : desired + lead;
        const time = Math.min(until, shown + 0.36 * speed, Math.max(issued + step, target));
        if (time <= issued || time - desired > 0.35 * speed) continue;
        const payload = {
          time,
          scene: { frame: current.frame, state: current.state, stamp: generation },
          seq: generation,
          ...sample(time, current.frame),
        };
        if (lane.geometry !== id) {
          payload.layers = surfaces(layers, s);
          lane.geometry = id;
        }
        lane.worker.postMessage(payload);
        lane.busy = true;
        lane.started = performance.now();
        issued = time;
      }
    }

    // The caller only advances to an entire rendered frame. Slow frames
    // delay the local clock instead of separating the two heartbeats,
    // the curves, the readouts or the active picking buffers.
    function advance(dt, rate) {
      if (!initialized || disabled) {
        speed = rate;
        shown = Math.min(until, shown + dt * speed);
        return shown;
      }
      if (rate !== speed) {
        speed = rate;
        invalidate();
      }
      desired = Math.min(until, desired + dt * speed, live ? until : shown + 0.36 * speed);
      if (request && lanes.some((lane) => !lane.busy || late(lane, performance.now()))) {
        try {
          dispatch(request.layers, request.inputs);
        } catch {
          fallback();
        }
      }
      let best = null;
      for (const row of ready) if (row.time <= desired && (!best || row.time > best.time)) best = row;
      // Preserve the live time base while cold workers start. If a slow
      // compositor or worker falls behind, render the current instant
      // synchronously. Never retain an old bitmap with a newer pose.
      const cold = !lanes.some((lane) => lane.warm);
      const behind = desired - (best?.time ?? shown) > 0.28 * speed;
      // Keep a paired preview moving through startup too. Once ready,
      // the recovery view advances on complete worker pairs as before.
      if (live ? cold || behind : cold && behind) {
        const keep = ready.filter((row) => row.time > desired);
        skipped += ready.length - keep.length;
        ready = keep;
        shown = desired;
        issued = Math.max(issued, shown);
        pending = null;
        immediate = true;
      } else if (best) {
        immediate = false;
        const count = ready.length;
        ready = ready.filter((row) => row.time > best.time);
        skipped += count - ready.length - 1;
        pending = best.pair;
        shown = best.time;
      }
      return shown;
    }

    function present(f, s, layers, helpers) {
      if (disabled) return null;
      try {
        const next = camera(f, s);
        const fresh = current?.stamp !== next.stamp;
        if (fresh) {
          if (!lanes.length) start(helpers);
          invalidate();
          current = next;
          request = {
            layers,
            inputs: { bladder: s.bladder, tractOnly: s.tractOnly, leftBladder: s.leftBladder },
          };
          initialized = true;
        }
        dispatch(layers, s);
        if (fresh || disabled || immediate) {
          direct++;
          immediate = false;
          return null;
        }
        const pair = pending;
        pending = null;
        if (pair) presented++;
        return pair || [];
      } catch {
        fallback();
        return null;
      }
    }
    function info() {
      return {
        workers: lanes.length,
        presented,
        direct,
        skipped,
        disabled,
        ready: ready.length,
        ms: Math.round(duration),
      };
    }
    return {
      advance,
      present,
      dispose,
      info,
      ready: () => immediate || !!pending,
      waiting: () => initialized && !pending && !immediate,
      emulated() {
        // Leave CPU capacity for the software GPU compositor's work.
        if (!initialized) {
          threads = 1;
          pixels = 140000;
        }
      },
      pixels: () => pixels,
    };
  }
  S.BodyPlayback = Object.freeze({ create, kernel, scene, geometry });
})(globalThis.HWMStudio);
