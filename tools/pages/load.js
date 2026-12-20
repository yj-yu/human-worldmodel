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

  // Load each script and the small base surface needed for breathing.
  // Detailed subdivisions and the rest of the atlas remain on demand.
  const pages = meshes.flatMap(mesh => mesh.pages);
  const primary = pages.filter(page => page.primary);
  const primarySize = files.concat(primary.map(p => p.file)).reduce((sum, file) => sum + file[2], 0);
  const geometrySize = pages.reduce((sum, page) => sum + page.file[2], 0);
  const titles = {
    heart: '심장', brain: '뇌', eye: '눈', lung: '폐', renal: '신장',
    spine: '척추', airways: '기도', cerebral: '뇌동맥',
    bones: '골격', skull: '두개골', muscle: '근육', vessels: '혈관', gut: '소화관', abdomen: '복부',
  };
  const covers = {
    heart: 'heart', brain: 'brain', eye: 'eye', lung: 'lungs-tree', renal: 'kidney-interior',
    spine: 'spine', airways: 'respiratory', cerebral: 'brain-arteries',
    bones: 'skeleton', skull: 'skull', muscle: 'muscles', vessels: 'vascular', gut: 'digestion', abdomen: 'liver',
  };
  const preview = opening.querySelector('img');
  const symbol = opening.querySelector('svg');
  const bodyPreview = preview.src;
  const isWorld = !location.hash || location.hash === '#world';
  function showPreview(key) {
    const image = key === 'world' ? bodyPreview : studio.AtlasData?.chapterImages?.[key];
    const url = typeof image === 'string' && image.startsWith('data:image/webp;base64,') && image;
    preview.hidden = !url;
    symbol.toggleAttribute('hidden', !!url);
    if (url) preview.src = url;
  }
  if (/^#(?:system-integumentary$|skin|atlas\/1\/skin)/.test(location.hash)) preview.src = preview.dataset.skin;
  else if (!isWorld) showPreview(null);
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
    if (!background) return display(percent(received, primarySize));
    const value = percent(received, geometrySize);
    track.firstElementChild.style.width = value + '%';
    track.setAttribute('aria-valuenow', value);
    if (save) display(value);
    else if (pending) display(percent(pending.pages.reduce((n, page) => n + page.received, 0), pending.size));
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
    const english = document.documentElement.lang === 'en';
    message.textContent = english ? 'Could not load the 3D model.' : '3D 모형을 불러오지 못했습니다.';
    retry.textContent = english ? 'Try again' : '다시 시도';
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

  function prepareMesh(mesh) {
    const byGroup = new Map(), ranges = [];
    let bytes;
    for (const page of mesh.pages) {
      page.received = 0;
      page.region = page.file[0].slice(4, -5);
      for (const [group, start, end] of page.ranges || []) {
        byGroup.set(group, page);
        ranges.push({ start, end, page });
      }
      page.store = data => {
        if (page.primary) mesh.stream.primary = data;
        if (!page.ranges) bytes = data;
        else {
          // Restore the original offsets even when pages arrive out of order.
          bytes ||= new Uint8Array(mesh.stream.byteLength);
          let offset = 0;
          for (const [, start, end] of page.ranges) {
            bytes.set(data.subarray(offset, offset + end - start), start);
            offset += end - start;
          }
          if (offset !== data.length) throw Error('Invalid atlas page');
        }
        page.done = true;
        mesh.stream.complete = mesh.pages.every(p => p.done);
      };
    }
    mesh.stub = 'const ' + mesh.field + '=studio.' + mesh.key + 'Stream;';
    mesh.stream = {
      byteLength: mesh.pages.reduce((n, page) => n + page.file[2], 0),
      complete: false,
      get bytes() { return this.complete ? bytes : null; },
      // A local study can refine its own surface without blocking the
      // entire page or replacing the active atlas or export request.
      async refine() {
        await Promise.all(mesh.pages.filter(p => !p.done).map(load));
        return this.complete;
      },
      read(offset, size) {
        if (!this.complete && !ranges.some(r => r.page.done && offset >= r.start && offset + size <= r.end)) {
          throw Error('Atlas group is not ready');
        }
        return bytes.subarray(offset, offset + size);
      },
      pending(groups) {
        if (this.complete) return null;
        const needed = groups?.length ? [...new Set(groups.map(group => byGroup.get(group)))] : mesh.pages.filter(p => !p.done);
        if (needed.includes(undefined)) throw Error('Unknown atlas group');
        if (needed.every(page => page.done)) return null;
        if (pending && needed.length === pending.pages.length && needed.every(page => pending.pages.includes(page))) {
          return pending;
        }
        return {
          pages: needed,
          size: needed.reduce((n, page) => n + page.file[2], 0),
          wait(redraw) {
            this.redraw = redraw;
            pending = this;
            update();
          },
          dismiss() {
            if (pending !== this) return;
            pending = null;
            update();
          },
        };
      },
    };
    studio[mesh.key + 'Stream'] = mesh.stream;
  }

  // Prioritize all pages of the current scene. On an ordinary connection
  // fill spare slots in the background, smallest pages first. Data Saver
  // users get only explicit requests, including a full offline export.
  function update() {
    if (!background) return;
    const requested = save ? pages : pending?.pages || [];
    const waiting = requested.some(p => !p.done);
    const complete = pages.every(p => p.done);
    const idle = p => !p.done && !p.loading && !p.failed;
    if (waiting) {
      for (const page of requested.filter(idle)) load(page);
    } else if (!root.hasAttribute('data-world') && !navigator.connection?.saveData) {
      const slots = Math.max(0, 3 - pages.filter(p => p.loading).length);
      for (const page of pages.filter(idle).slice(0, slots)) load(page);
    }
    root.inert = waiting;
    opening.hidden = !waiting;
    track.hidden = !pages.some(p => p.loading);
    if (waiting) {
      resume.hidden = false;
      const english = document.documentElement.lang === 'en';
      resume.textContent = english ? (save ? 'Cancel export' : 'Open skin') : (save ? '저장 취소' : '피부 보기');
      const region = requested.length === 1 ? requested[0].region : 'body';
      const view = window.__HWM_STUDIO_API__?.explorer;
      const key = region === 'lung' ? 'lungs-' + view.getLungMode() : view.getIsolated();
      const cover = studio.AtlasData.chapterImages[key] ? key : covers[region] || 'vascular';
      showPreview(root.hasAttribute('data-world') ? 'world' : save && view.isSkinStudy() ? 'skin' : cover);
      if (requested.some(p => p.failed)) return showRetry();
      retry.hidden = true;
      byId('demo-pct').hidden = false;
      message.textContent = english
        ? (save ? 'Preparing offline export' : 'Loading 3D anatomy')
        : (save ? '오프라인 저장에 필요한 데이터 준비 중' : (titles[region] || '인체') + ' 3D 데이터 불러오는 중');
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

  function load(page) {
    if (!page.loading) page.task = transfer(page);
    return page.task;
  }

  async function transfer(page) {
    page.failed = false;
    page.loading = true;
    try {
      page.store(await source(page.file, delta => {
        page.received += delta;
        progress(delta);
      }));
    } catch (error) {
      console.warn(error);
      page.failed = true;
      progress(-page.received);
      page.received = 0;
    }
    page.loading = false;
    update();
  }

  try {
    for (const mesh of meshes) prepareMesh(mesh);
    pages.sort((a, b) => a.file[2] - b.file[2]);
    const [sources] = await Promise.all([
      Promise.all(files.map(async file => decoder.decode(await source(file)))),
      Promise.all(primary.map(async page => {
        const data = await source(page.file);
        page.received = data.length;
        page.store(data);
      })),
    ]);
    message.textContent = isWorld ? '전신 레이어와 지표 준비 중' : '조명과 단면 준비 중';
    await frame();
    window.__HWM_STUDIO_CONFIG__.publicDemo = true;
    window.__HWM_STUDIO_CONFIG__.languagePack = /*@LANGUAGE@*/ false;
    window.__HWM_STUDIO_CONFIG__.studioView = { language: 'ko', scale: 1, study: !location.hash || location.hash === '#atlas' };
    for (let i = 0; i < sources.length; i++) {
      const name = files[i][0];
      const script = document.createElement('script');
      script.dataset.hwmAsset = name;
      script.textContent = sources[i];
      if (meshes.some(mesh => mesh.script === name)) scripts.set(name, script);
      sources[i] = null;
      document.body.appendChild(script);
    }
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
    if (!app.world?.active() && !app.getDiagnostics().frameCount) app.renderFrameNow(.5);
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
      for (const page of save ? pages : pending.pages) page.failed = false;
      update();
    };
    background = true;
    window.addEventListener('hashchange', update);
    received = primary.reduce((sum, page) => sum + page.received, 0);
    progress(0);
    update();
  } catch (error) {
    console.error(error);
    opening.hidden = false;
    showRetry();
    retry.onclick = () => location.reload();
  }
})();
