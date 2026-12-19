// Fetch only content-addressed resources from this build and origin.
(async function openDemo() {
  'use strict';
  const files = /*@SCRIPTS@*/ [];
  const meshes = /*@MESHES@*/ [];
  const byId = (id) => document.getElementById(id);
  const opening = byId('opening');
  const message = byId('demo-message');
  const track = byId('body-track');
  const retry = byId('retry-demo');
  const resume = byId('resume-demo');
  const root = byId('hwm-studio-root');
  const exporter = byId('btn-export-html');
  const frame = () => new Promise(requestAnimationFrame);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const studio = window.HWMStudio = window.HWMStudio || {};
  const scripts = new Map();

  // A hint, not a route parser. Studio can request a different stream if
  // the user follows a link during startup or opens a saved camera.
  function prioritize(hash) {
    if (!hash || /^#(?:system-integumentary$|skin(?:-|$)|atlas\/1\/skin)/.test(hash)) return null;
    if (/^#(?:organ_lungs$|lungs?(?:-|$)|atlas\/1\/lungs-)/.test(hash)) return 'lung';
    if (/^#(?:atlas\/1\/L3\/[^/]+\/[^/]+\/)?(?:kidney-(?!section)|renal-[lr]-)/.test(hash)) return 'renal';
    return 'body';
  }
  const priority = prioritize(location.hash);
  const covers = { body: 'vascular', lung: 'lungs-tree', renal: 'kidney-interior' };
  // Keep the skin preview for the default link. Reuse the gallery's own
  // thumbnail for direct links, without downloading extra cover images.
  const preview = opening.querySelector('img');
  const symbol = opening.querySelector('svg');
  function showPreview(key) {
    const url = key && studio.AtlasData?.chapterImages?.[key];
    preview.hidden = !!key && !url;
    symbol.toggleAttribute('hidden', !preview.hidden);
    if (url) preview.src = url;
  }
  if (priority) showPreview(priority);
  const first = meshes.find(mesh => mesh.key === priority);
  const later = meshes.filter(mesh => mesh !== first);
  const initialSize = files.reduce((sum, file) => sum + file[2], first?.file[2] || 0);
  const remainingSize = later.reduce((sum, mesh) => sum + mesh.file[2], 0);
  let received = 0;
  let pending = null;
  let save = false;
  let background = false;

  function percent(count, size) {
    return Math.max(0, Math.min(99, Math.floor(100 * count / size)));
  }
  function display(value) {
    byId('demo-pct').textContent = value + '%';
    opening.querySelector('.track i').style.width = value + '%';
  }
  function progress(delta) {
    received += delta;
    if (!background) return display(percent(received, initialSize));
    const value = percent(received, remainingSize);
    track.firstElementChild.style.width = value + '%';
    track.setAttribute('aria-valuenow', value);
    if (save) display(value);
    else if (pending) display(percent(pending.received, pending.file[2]));
  }

  async function source([name, stem, size, packed], report = progress) {
    const raw = new Uint8Array(size);
    let pos = 0;
    async function download(compressed) {
      const suffix = compressed ? '.bin' : name.slice(name.lastIndexOf('.'));
      const res = await fetch('./assets/' + stem + suffix, {
        mode: 'same-origin', credentials: 'omit', redirect: 'error',
      });
      if (!res.ok) throw Error(name + ' HTTP ' + res.status);
      let stream = res.body;
      if (compressed) stream = stream.pipeThrough(new DecompressionStream('gzip'));
      if (!stream) {
        const data = new Uint8Array(await res.arrayBuffer());
        raw.set(data);
        pos = data.length;
        report(pos);
      } else {
        const reader = stream.getReader();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          raw.set(value, pos);
          pos += value.length;
          report(value.length);
        }
      }
      if (pos !== size) throw Error('Incomplete ' + name);
      if (window.crypto?.subtle) {
        const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
        const digest = Array.from(bytes.slice(0, 8), n => n.toString(16).padStart(2, '0')).join('');
        if (!stem.endsWith('-' + digest)) throw Error('Unexpected data in ' + name);
      }
    }
    if (packed && typeof DecompressionStream === 'function') {
      try {
        await download(true);
      } catch {
        report(-pos);
        pos = 0;
        await download(false);
      }
    } else await download(false);
    return raw;
  }

  function inline(bytes) {
    if (bytes.toBase64) return bytes.toBase64();
    // Each chunk ends on a complete base64 triplet, except the last.
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 24576) {
      chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
    }
    return chunks.join('');
  }

  function showRetry() {
    message.textContent = '3D 모형을 불러오지 못했습니다.';
    byId('demo-pct').hidden = true;
    if (retry.hidden) {
      retry.hidden = false;
      retry.focus();
    }
  }

  // The click handler in the packaged Studio serializes synchronously.
  // Put each original script back for just that snapshot, including both
  // studies in the same details script, then release the base64 copies.
  function exportDemo(event) {
    if (meshes.some(mesh => !mesh.stream.bytes)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      save = true;
      for (const mesh of later) load(mesh);
      update();
      return;
    }
    for (const [name, script] of scripts) {
      const template = script.textContent;
      let restored = template;
      for (const mesh of meshes) {
        if (name === mesh.script && restored.includes(mesh.stub)) {
          restored = restored.replace(mesh.stub, 'const ' + mesh.field + '="' + inline(mesh.stream.bytes) + '";');
        }
      }
      if (template === restored) continue;
      script.textContent = restored;
      setTimeout(() => { script.textContent = template; }, 0);
    }
  }

  function update() {
    if (!background) return;
    const complete = later.every(mesh => mesh.stream.bytes);
    const waiting = save ? !complete : pending && !pending.stream.bytes;
    root.inert = !!waiting;
    opening.hidden = !waiting;
    track.hidden = later.some(mesh => mesh.failed) || !later.some(mesh => mesh.loading);
    if (waiting) {
      resume.hidden = false;
      resume.textContent = save ? '저장 취소' : '피부 보기';
      showPreview(save ? 'skin' : covers[pending.key]);
      const failed = save ? later.some(mesh => mesh.failed) : pending.failed;
      if (failed) return showRetry();
      retry.hidden = true;
      byId('demo-pct').hidden = false;
      message.textContent = save ? '오프라인 저장에 필요한 데이터 준비 중'
        : {body:'전신', lung:'폐', renal:'신장'}[pending.key] + ' 3D 데이터 불러오는 중';
      progress(0);
      return;
    }
    if (complete) {
      background = false;
      document.querySelectorAll('[data-demo]').forEach(node => node.remove());
    }
    if (pending) {
      const redraw = pending.redraw;
      pending = null;
      redraw();
    }
    if (save) exporter.click();
  }

  async function load(mesh) {
    if (mesh.loading || mesh.failed || mesh.stream.bytes) return;
    mesh.loading = true;
    try {
      mesh.stream.bytes = await source(mesh.file, delta => {
        mesh.received += delta;
        progress(delta);
      });
    } catch (error) {
      console.warn(error);
      mesh.failed = true;
      progress(-mesh.received);
      mesh.received = 0;
    }
    mesh.loading = false;
    update();
  }

  // Parse the packaged modules and show the matching illustration while
  // a large first specimen is still downloading. Only boot starts drawing.
  async function prepareStudio() {
    const sources = await Promise.all(files.map(async file => decoder.decode(await source(file))));
    for (let i = 0; i < sources.length; i++) {
      const name = files[i][0];
      const script = document.createElement('script');
      script.dataset.hwmAsset = name;
      script.textContent = sources[i];
      if (meshes.some(mesh => mesh.script === name)) scripts.set(name, script);
      sources[i] = null;
      if (name === 'hwm_studio_app.js') return script;
      document.body.appendChild(script);
      if (name === 'hwm_atlas_artwork.js' && priority) {
        const key = location.hash.slice(1);
        showPreview(studio.AtlasData?.chapterImages?.[key] ? key : covers[priority]);
      }
    }
    throw Error('Missing Studio app');
  }

  try {
    for (const mesh of meshes) {
      mesh.received = 0;
      mesh.stub = 'const ' + mesh.field + '=studio.' + mesh.key + 'Stream;';
      mesh.stream = {
        byteLength: mesh.file[2],
        bytes: null,
        dismiss() {
          if (pending === mesh) {
            pending = null;
            update();
          }
        },
        wait(redraw) {
          if (pending === mesh) return;
          pending = mesh;
          mesh.redraw = redraw;
          if (background) {
            load(mesh);
            update();
          }
        },
      };
      studio[mesh.key + 'Stream'] = mesh.stream;
    }
    const [boot, geometry] = await Promise.all([
      prepareStudio(),
      first ? source(first.file) : null,
    ]);
    message.textContent = '조명과 단면 준비 중';
    if (first) first.stream.bytes = geometry;
    await frame();
    await frame();
    window.__HWM_STUDIO_CONFIG__.publicDemo = true;
    window.__HWM_STUDIO_CONFIG__.studioView = { language: 'ko', scale: 1, study: !location.hash };
    document.body.appendChild(boot);
    if (document.readyState === 'loading') {
      await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
    }
    const app = window.__HWM_STUDIO_API__;
    if (!app || meshes.some(mesh => !scripts.get(mesh.script)?.textContent.includes(mesh.stub))) {
      throw Error('Studio did not start');
    }
    for (const mesh of meshes) delete studio[mesh.key + 'Stream'];
    exporter.addEventListener('click', exportDemo, true);
    await frame();
    if (!app.getDiagnostics().frameCount) app.renderFrameNow(.5);
    await frame();

    // A failed background request must not lock a working study. Retry
    // only missing streams and keep the current camera and selection.
    resume.onclick = () => {
      if (save) {
        save = false;
        update();
      } else {
        if (location.hash === '#system-integumentary') app.explorer.showSkin();
        else location.hash = 'system-integumentary';
      }
    };
    retry.onclick = () => {
      for (const mesh of later) {
        if (!mesh.failed || (mesh !== pending && !save)) continue;
        mesh.failed = false;
        load(mesh);
      }
      update();
    };
    background = true;
    received = 0;
    progress(0);
    if (pending) load(pending);
    if (!navigator.connection?.saveData) {
      for (const mesh of later) load(mesh);
    }
    update();
  } catch (error) {
    console.error(error);
    opening.hidden = false;
    showRetry();
    retry.onclick = () => location.reload();
  }
})();
