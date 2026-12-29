/* One local worker per open study, with a synchronous, same-algorithm
 * fallback. Drag events overwrite pending work, never the current pose. */
(function (S) {
  'use strict';
  const Scan = S.ProjectionScan,
    Pixels = S.ProjectionPixels;
  function processor(scan, slice, render) {
    let surfaces = new Map(),
      frames = new Map();
    return function compute({ camera, current, baseline, style, row }) {
      const keep = new Map(),
        maps = new Map();
      function view(state) {
        if (!state) return null;
        const { id, geometry } = state;
        const posed = geometry || surfaces.get(id);
        if (!posed) throw Error('Missing projection pose');
        keep.set(id, posed);
        const k = JSON.stringify([
          id,
          camera.width,
          camera.height,
          camera.x,
          camera.y,
          camera.scale,
          camera.m,
        ]);
        let frame = maps.get(k) || frames.get(k);
        if (!frame) {
          const image = scan(posed, camera, row);
          frame = { image, line: null };
          if (row !== null) {
            const width = camera.width,
              start = width * row;
            const invalid = image.invalid.slice(start, start + width);
            frame.line = {
              row,
              width,
              height: 1,
              mm: image.mm.slice(7 * start, 7 * (start + width)),
              invalid,
              sections: image.sections,
              rejected: invalid.reduce((a, b) => a + b, 0),
            };
            image.sections = null;
          }
        } else if (row !== null && frame.line?.row !== row)
          frame.line = { row, ...slice(posed, camera, row) };
        maps.set(k, frame);
        return frame;
      }
      const a = view(current),
        b = view(baseline);
      // Reuse the processed image when only the marker or cut has
      // changed. Worker messaging clones these bounded, cached planes.
      const key = JSON.stringify([style, baseline?.id, baseline?.mu]);
      if (a.key !== key) {
        a.rgba = render(a.image, camera.scale, style, b ? { ...b.image, mu: baseline.mu } : null);
        a.pair =
          style.match && b
            ? render(b.image, camera.scale, { ...style, mu: baseline.mu })
            : style.second
              ? render(a.image, camera.scale, { ...style, mode: style.second })
              : null;
        a.key = key;
      }
      const { rgba, pair } = a;
      surfaces = keep;
      frames = maps;
      return {
        rgba,
        pair,
        line: row === null ? null : a.line,
        other: row === null ? null : b?.line,
        rejected: a.image.rejected,
        omitted: b?.image.rejected ?? 0,
      };
    };
  }
  function workerSource() {
    return [
      "'use strict';",
      Scan.scan.toString(),
      Scan.slice.toString(),
      Pixels.source(),
      'const compute=(' + processor.toString() + ')(scan,slice,render);',
      'self.onmessage=({data})=>self.postMessage(compute(data));',
    ].join('\n');
  }
  function create(ready, fail) {
    let worker = null,
      busy = null,
      next = null,
      closed = false,
      schedule = 0,
      known = new Set();
    const local = processor(Scan.scan, Scan.slice, Pixels.render);
    function fallback() {
      worker?.terminate();
      worker = null;
      known.clear();
      next = next || busy;
      busy = null;
      if (!closed && next) schedule = window.setTimeout(send, 0);
    }
    function finish(result) {
      if (closed) return;
      const job = busy;
      busy = null;
      ready(job, result, !!next);
      if (next && !busy) send();
    }
    try {
      const url = URL.createObjectURL(new Blob([workerSource()], { type: 'text/javascript' }));
      try {
        worker = new Worker(url);
        worker.onmessage = (e) => finish(e.data);
        worker.onerror = (e) => {
          e.preventDefault();
          fallback();
        };
        worker.onmessageerror = fallback;
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch {
      worker = null;
    }
    function send() {
      if (closed || busy || !next) return;
      const job = next;
      next = null;
      busy = job;
      let packet;
      try {
        packet = job.prepare();
      } catch (e) {
        busy = null;
        fail(e);
        return;
      }
      if (worker) {
        const present = new Set();
        for (const entry of [packet.current, packet.baseline]) {
          if (!entry) continue;
          if (known.has(entry.id)) delete entry.geometry;
          present.add(entry.id);
        }
        known = present;
        try {
          worker.postMessage(packet);
        } catch {
          fallback();
        }
      } else {
        schedule = window.setTimeout(() => {
          if (closed) return;
          let result;
          try {
            result = local(packet);
          } catch (e) {
            busy = null;
            fail(e);
            return;
          }
          finish(result);
        }, 0);
      }
    }
    return {
      submit(job) {
        if (closed) return;
        next = job;
        if (!busy) send();
      },
      threaded: () => !!worker,
      dispose() {
        closed = true;
        worker?.terminate();
        clearTimeout(schedule);
        next = busy = null;
        known.clear();
      },
    };
  }
  S.ProjectionPipeline = Object.freeze({ processor, workerSource, create });
})(globalThis.HWMStudio);
