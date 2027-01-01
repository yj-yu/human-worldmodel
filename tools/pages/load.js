// Fetch only content-addressed resources from this build and origin.
(async function openDemo() {
  'use strict';
  const files = /*@SCRIPTS@*/ [];
  const modules = /*@MODULES@*/ [];
  const meshes = /*@MESHES@*/ [];
  const byId = (id) => document.getElementById(id);
  const opening = byId('opening');
  const message = byId('demo-message');
  const track = byId('body-track');
  const retry = byId('retry-demo');
  const resume = byId('resume-demo');
  const root = byId('hwm-studio-root');
  const exporter = byId('btn-export-html');
  // Only shared links opt into language detection. Keep existing links
  // in Korean, including links with unknown or duplicate parameters.
  function entryLanguage() {
    const values = new URLSearchParams(location.search).getAll('lang');
    if (values.length !== 1) return 'ko';
    if (values[0] !== 'auto') return values[0] === 'en' ? 'en' : 'ko';
    for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language]) {
      const base = tag?.toLowerCase().split('-')[0];
      if (base === 'ko' || base === 'en') return base;
    }
    return 'en';
  }
  const initialLanguage = entryLanguage();
  const inEnglish = initialLanguage === 'en';
  if (inEnglish) {
    document.documentElement.lang = 'en';
    document.title = 'Human World Model · 3D body simulator';
    track.setAttribute('aria-label', 'Additional 3D data');
    opening.setAttribute('aria-label', 'Loading 3D simulator');
    opening.querySelector('footer').textContent =
      'Simulated adult · Results cannot be used for diagnosis or treatment.';
    opening.querySelector('.home-guide').textContent =
      'Select furniture or describe a day to begin.';
    retry.textContent = 'Try again';
    resume.textContent = 'View skin';
    message.textContent = 'Loading the 3D model';
  }
  const frame = () => new Promise(requestAnimationFrame);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const studio = window.HWMStudio = window.HWMStudio || {};
  studio.isletResource = /*@ISLET@*/ null;
  // This slice is already in the full atlas used for export. Fetch it only
  // for the organ study, with the same origin and digest checks as a mesh.
  const pancreasFile = /*@PANCREAS@*/ null;
  studio.loadPancreas = () => {
    if (!pancreasFile || !window.crypto?.subtle) throw Error('Cannot verify pancreas detail');
    return source(pancreasFile, () => {});
  };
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
  const isNight = location.hash === '#world/night';
  const isHome = isNight || ['#world/home', '#world/dew', '#world/wipe', '#world/stroll', '#world/walk-timing', '#world/balcony', '#world/balcony-rain', '#world/balcony-snow', '#world/forehead'].includes(location.hash);
  function showPreview(key) {
    opening.toggleAttribute('data-home', key === 'home');
    const image = key === 'home' ? preview.dataset.home
      : key === 'world' ? bodyPreview : studio.AtlasData?.chapterImages?.[key];
    const url = typeof image === 'string' && image.startsWith('data:image/webp;base64,') && image;
    preview.hidden = !url;
    symbol.toggleAttribute('hidden', !!url);
    if (url) preview.src = url;
  }
  if (/^#(?:system-integumentary$|skin|atlas\/1\/skin)/.test(location.hash)) preview.src = preview.dataset.skin;
  else if (isHome) {
    showPreview('home');
    message.textContent = inEnglish ? 'Loading the home and body' : '집과 가상 신체 불러오는 중';
  } else if (!isWorld) showPreview(null);
  let received = 0;
  let pending = null;
  let save = false;
  let background = false;

  function percent(count, size) {
    return Math.max(0, Math.min(99, Math.floor(100 * count / size)));
  }
  // One compressed asset can yield thousands of tiny chunks. Retain
  // exact byte totals for retries, and only mutate visible percentages.
  const percentText = byId('demo-pct');
  const percentBar = opening.querySelector('.track i');
  let shown = -1, geometryShown = -1;
  function display(value) {
    if (value === shown) return;
    shown = value;
    percentText.textContent = value + '%';
    percentBar.style.width = value + '%';
  }
  function progress(delta) {
    received += delta;
    if (!background) return display(percent(received, primarySize));
    const value = percent(received, geometrySize);
    if (geometryShown !== value) {
      geometryShown = value;
      track.firstElementChild.style.width = value + '%';
      track.setAttribute('aria-valuenow', value);
    }
    if (save) display(value);
    else if (pending) display(percent(pending.pages.reduce((n, page) => n + page.received, 0), pending.size));
  }

  async function source([name, stem, size, packed], report = progress) {
    const raw = new Uint8Array(size);
    let pos = 0;
    async function download(compressed, refresh) {
      const suffix = compressed ? '.bin' : name.slice(name.lastIndexOf('.'));
      const res = await fetch('./assets/' + stem + suffix, {
        mode: 'same-origin', credentials: 'omit', redirect: 'error',
        cache: refresh ? 'reload' : 'default',
        signal: globalThis.AbortSignal?.timeout?.(60000),
      });
      if (!res.ok) {
        const after = res.headers.get('Retry-After');
        const delay = !after ? 0 : /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now();
        const permanent = res.status < 500 && ![408, 425, 429].includes(res.status);
        res.body?.cancel().catch(() => {});
        throw Object.assign(Error(name + ' HTTP ' + res.status), { permanent, delay });
      }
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
      if (pos !== size) throw Object.assign(Error('Incomplete ' + name), { invalid: true });
      if (window.crypto?.subtle) {
        const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
        const digest = Array.from(bytes.slice(0, 8), n => n.toString(16).padStart(2, '0')).join('');
        if (!stem.endsWith('-' + digest)) throw Object.assign(Error('Unexpected data in ' + name), { invalid: true });
      }
    }
    const gzip = packed && typeof DecompressionStream === 'function';
    // A transient error on a single edge request should not make the
    // entire viewer unavailable. Never insert an unchecked partial script.
    for (let attempt = 0; ; attempt++) {
      const compressed = gzip && attempt < 2;
      try {
        await download(compressed, attempt > 0);
        return raw;
      } catch (err) {
        report(-pos);
        pos = 0;
        if (attempt >= 2 || err.permanent && !compressed) throw err;
        // On an unsupported codec, corrupt stream or 404 prefer the raw
        // copy immediately. Network errors may recover on a fresh request.
        if (compressed && (err.permanent || err.invalid)) {
          attempt = 1;
          continue;
        }
        if (err.delay > 4000) throw err;
        await new Promise(resolve => setTimeout(resolve, Math.max(err.delay || 0, 330 * (attempt + 1))));
      }
    }
  }

  // Only controller modules without a literal tab can use this marker.
  // Expand the verified range before parsing, including any template text.
  function moduleSource(bytes) {
    const source = decoder.decode(bytes);
    return source[0] === '\t' ? source.slice(1).replace(/\t/g, '    ') : source;
  }

  async function initialScripts() {
    const sources = new Array(modules.length);
    const jobs = files.map((file, index) => async () => {
      const bytes = await source(file);
      for (let i = 0; i < modules.length; i++) {
        const [name, slot, offset, size] = modules[i];
        if (slot !== index) continue;
        if (offset < 0 || size < 1 || offset + size > bytes.length) throw Error('Invalid range for ' + name);
        sources[i] = moduleSource(bytes.subarray(offset, offset + size));
      }
    });
    for (const page of primary) jobs.push(async () => {
      const data = await source(page.file);
      page.received = data.length;
      page.store(data);
    });
    // Keep successfully decoded groups across a manual retry. None of the
    // scripts run before the whole startup set is present and verified.
    let missing = jobs;
    while (missing.length) {
      const results = await Promise.allSettled(missing.map(job => job()));
      missing = missing.filter((job, i) => results[i].status === 'rejected');
      if (missing.length) {
        for (const result of results) if (result.status === 'rejected') console.warn(result.reason);
        showRetry();
        const english = document.documentElement.lang === 'en';
        message.textContent = english ? 'Some files could not load.' : '일부 파일을 받지 못했습니다.';
        resume.textContent = english ? 'Reload page' : '새로고침';
        resume.hidden = false;
        resume.onclick = () => location.reload();
        await new Promise(resolve => { retry.onclick = resolve; });
        retry.onclick = resume.onclick = null;
        retry.hidden = resume.hidden = true;
        byId('demo-pct').hidden = false;
        message.textContent = english ? 'Retrying missing files' : '빠진 파일을 다시 받는 중';
      }
    }
    return sources;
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
      if (name === 'hwm_achilles_mesh.js') {
        restored = restored.replace(/const achillesRecords = '[A-Za-z0-9+/=]+';/, "const achillesRecords = '';");
      }
      if (name === 'hwm_pulse_mesh.js') {
        restored = restored.replace(/const pulseRecords = '[A-Za-z0-9+/=]+';/, "const pulseRecords = '';");
      }
      if (name === 'hwm_cardiac_data.js') {
        restored = restored.replace(/const cardiacRecords = '[A-Za-z0-9+/=]+';/, "const cardiacRecords = '';");
      }
      if (name === 'hwm_digestive_data.js') {
        // The offline copy has the complete source atlas again.
        restored = restored.replace(/const digestiveRecords = '[A-Za-z0-9+/=]+';/, "const digestiveRecords = '';");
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
      // The arterial model and travel-time tables have no role in the
      // ordinary atlas. Fetch only from their lab or for an offline copy.
      page.onDemand = mesh.key.startsWith('kidney');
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
      for (const page of pages.filter(p => !p.onDemand && idle(p)).slice(0, slots)) load(page);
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
    const sources = await initialScripts();
    message.textContent = isNight ? (inEnglish ? 'Preparing the sleep experiment' : '침실 조명과 수면 실험 준비 중')
      : isHome ? (inEnglish ? 'Preparing light and movement' : '거실 조명과 동작 준비 중')
      : isWorld ? (inEnglish ? 'Preparing body layers and measurements' : '전신 레이어와 지표 준비 중')
      : (inEnglish ? 'Preparing lighting and sections' : '조명과 단면 준비 중');
    await frame();
    window.__HWM_STUDIO_CONFIG__.publicDemo = true;
    window.__HWM_STUDIO_CONFIG__.languagePack = /*@LANGUAGE@*/ false;
    window.__HWM_STUDIO_CONFIG__.studioView = { language: initialLanguage, scale: 1, study: !location.hash || location.hash === '#atlas' };
    for (let i = 0; i < sources.length; i++) {
      const name = modules[i][0];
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
    // The world has its own first-frame loop. Release the initialized
    // controls before a slow software driver presents its first canvas.
    if (!app.world?.active()) {
      await frame();
      if (!app.world?.active() && !app.getDiagnostics().frameCount) app.renderFrameNow(.5);
      await frame();
    }

    // A failed background request must not lock a working study. Retry
    // only missing streams and keep the current camera and selection.
    resume.textContent = document.documentElement.lang === 'en' ? 'View skin' : '피부 보기';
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
