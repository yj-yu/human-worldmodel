/* Keep the day interactive during volume decoding and the full-resolution
 * surface extraction. One task is in flight, and only the last layer choice
 * can publish a new mesh. The same routines also work without blob workers. */
(function (S) {
  'use strict';
  function worker(installMRI, installMesh) {
    const scope = {};
    let fields;
    self.onmessage = async ({ data }) => {
      try {
        if (data.volume) {
          scope.NeuroVolume = data.volume;
          installMRI(scope);
          installMesh(scope);
          fields = await scope.NeuroMRI.fields();
          self.postMessage({ fields });
          return;
        }
        const mesh = scope.NeuroMesh.make(fields[data.key], data.level, data.step);
        self.postMessage({ task: data, mesh }, [mesh.vertices.buffer, mesh.indices.buffer]);
      } catch (e) {
        self.postMessage({ error: e.message || String(e) });
      }
    };
  }
  const level = { t1: 150.5, gm: 127.5, wm: 127.5, csf: 127.5 };
  function create({ onFields, onShape, onError }, background = true) {
    const media = {};
    let thread = null,
      script = '',
      disposed = false,
      task = null,
      key = '',
      timer = 0;
    let data = null,
      failed = false,
      outline = null,
      finished = null;
    function stop() {
      thread?.terminate();
      thread = null;
      if (script) URL.revokeObjectURL(script);
      script = '';
    }
    function fail(e) {
      if (disposed || failed) return;
      failed = true;
      stop();
      onError(e);
    }
    function run(next) {
      task = next;
      if (thread) {
        try {
          thread.postMessage(next);
          return;
        } catch {
          stop();
        }
      }
      timer = setTimeout(() => {
        if (disposed || failed) return;
        try {
          const shape = S.NeuroMesh.make(data[next.key], next.level, next.step);
          receive({ task: next, mesh: shape });
        } catch (e) {
          fail(e);
        }
      }, 0);
    }
    function next() {
      if (task || !data || disposed || !key || failed) return;
      if (!media[key]) return run({ key, level: level[key], step: 3 });
      if ((key === 'wm' || key === 'csf') && !outline)
        return run({ key: 't1', level: 138, step: 3, outline: true });
      if (finished?.key !== key) return run({ key, level: level[key], step: 1 });
    }
    function show() {
      if (!key || !media[key]) return;
      const ghost = key === 'wm' || key === 'csf' ? outline : null;
      onShape(key, media[key], finished?.key === key ? finished.mesh : null, ghost);
    }
    function receive(result) {
      if (disposed || failed) return;
      if (result.error) {
        fail(new Error(result.error));
        return;
      }
      if (result.fields) {
        data = result.fields;
        onFields(data);
      } else {
        const { task: request, mesh } = result;
        task = null;
        if (request.outline) outline = mesh;
        else if (request.step === 1) {
          if (request.key === key) finished = { key, mesh };
        } else media[request.key] = mesh;
        if (request.outline || request.key === key) show();
      }
      next();
    }
    function fallback() {
      if (disposed || failed) return;
      stop();
      task = null;
      if (data) next();
      else
        S.NeuroMRI.fields()
          .then((fields) => receive({ fields }))
          .catch(fail);
    }
    function boot() {
      if (background && typeof Worker === 'function') {
        try {
          const text =
            '(' +
            worker.toString() +
            ')(' +
            S.NeuroMRI.installMRI.toString() +
            ',' +
            S.NeuroMesh.install.toString() +
            ');';
          script = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
          thread = new Worker(script);
          thread.onmessage = (e) => receive(e.data);
          thread.onerror = (e) => {
            e.preventDefault();
            fallback();
          };
          thread.postMessage({ volume: S.NeuroVolume });
          return;
        } catch {
          stop();
        }
      }
      fallback();
    }
    function select(k) {
      if (!Object.hasOwn(level, k) || disposed || failed || k === key) return;
      key = k;
      show();
      next();
    }
    function destroy() {
      disposed = true;
      stop();
      clearTimeout(timer);
      finished = null;
      outline = null;
      data = null;
      for (const k of Object.keys(media)) delete media[k];
    }
    boot();
    return { select, destroy, worker: () => !!thread };
  }
  S.NeuroBuilder = Object.freeze({ create, level: Object.freeze(level) });
})(globalThis.HWMStudio);
