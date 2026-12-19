// Only same-origin, content-addressed resources from this build are fetched.
// The independent skin and lung studies can start before the full body arrives.
(async function openDemo() {
  'use strict';
  const files = /*@SCRIPTS@*/ [];
  const body = /*@BODY@*/ [];
  const byId = (id) => document.getElementById(id);
  const opening = byId('opening');
  const message = byId('demo-message');
  const track = byId('body-track');
  const retry = byId('retry-demo');
  const root = byId('hwm-studio-root');
  const exporter = byId('btn-export-html');
  const frame = () => new Promise(requestAnimationFrame);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const early = !location.hash || /^#(?:system-integumentary$|skin(?:-|$)|lungs(?:-|$)|atlas\/1\/(?:skin|lungs-))/.test(location.hash);
  const first = files.reduce((sum, file) => sum + file[2], early ? 0 : body[2]);
  let received = 0;
  let resume = null;
  let save = false;
  let background = false;
  let failed = false;

  function progress(delta) {
    received += delta;
    const total = background ? body[2] : first;
    const value = Math.min(99, Math.floor(100 * received / total));
    if (background) {
      track.firstElementChild.style.width = value + '%';
      track.setAttribute('aria-valuenow', value);
    }
    byId('demo-pct').textContent = value + '%';
    opening.querySelector('.track i').style.width = value + '%';
  }

  async function source([name, stem, size, packed]) {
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
        progress(pos);
      } else {
        const reader = stream.getReader();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          raw.set(value, pos);
          pos += value.length;
          progress(value.length);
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
        progress(-pos);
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

  function waitForBody(redraw) {
    if (redraw) resume = redraw;
    if (!background || !opening.hidden) return;
    message.textContent = save ? '오프라인 저장에 필요한 데이터 준비 중' : '전신 3D 데이터 불러오는 중';
    root.inert = true;
    opening.hidden = false;
    if (failed) showRetry();
  }
  function showRetry() {
    message.textContent = '3D 모형을 불러오지 못했습니다.';
    byId('demo-pct').hidden = true;
    retry.hidden = false;
    retry.focus();
  }
  function intercept(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    save = true;
    waitForBody();
  }
  function finish() {
    exporter.removeEventListener('click', intercept, true);
    root.inert = false;
    document.querySelectorAll('[data-demo]').forEach((node) => node.remove());
    if (resume) resume();
    if (save) exporter.click();
  }

  try {
    const stream = { byteLength: body[2], bytes: null, wait: waitForBody };
    const studio = window.HWMStudio = window.HWMStudio || {};
    studio.bodyStream = stream;
    const [scripts, geometry] = await Promise.all([
      Promise.all(files.map(async file => decoder.decode(await source(file)))),
      early ? null : source(body),
    ]);
    message.textContent = '조명과 단면 준비 중';
    if (geometry) stream.bytes = geometry;
    await frame();
    await frame();
    const config = window.__HWM_STUDIO_CONFIG__;
    config.studioView = { language: 'ko', scale: 1, study: !location.hash };
    let index;
    for (let i = 0; i < scripts.length; i++) {
      const script = document.createElement('script');
      script.dataset.hwmAsset = files[i][0];
      script.textContent = scripts[i];
      if (files[i][0] === 'hwm_atlas_data.js') index = script;
      scripts[i] = null;
      document.body.appendChild(script);
    }
    if (document.readyState === 'loading') {
      await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
    }
    const app = window.__HWM_STUDIO_API__;
    if (!app || !index || !index.textContent.includes('const REF_DATA=studio.bodyStream;')) {
      throw Error('Studio did not start');
    }
    delete studio.bodyStream;
    // Keep only the binary geometry while exploring. Restore the original
    // script for the synchronous standalone snapshot, then release the
    // extra base64 copy. An already-executed script is not evaluated again.
    exporter.addEventListener('click', () => {
      if (!stream.bytes) return;
      const template = index.textContent;
      if (!template.includes('const REF_DATA=studio.bodyStream;')) return;
      index.textContent = template.replace('const REF_DATA=studio.bodyStream;', 'const REF_DATA="' + inline(stream.bytes) + '";');
      setTimeout(() => { index.textContent = template; }, 0);
    }, true);
    await frame();
    if (!app.getDiagnostics().frameCount) app.renderFrameNow(.5);
    await frame();
    if (!early) return finish();

    // Let the user orbit and inspect the first study during the download.
    // A different chapter, or an early export, resumes on the same view.
    background = true;
    received = 0;
    progress(0);
    opening.hidden = true;
    track.hidden = false;
    exporter.addEventListener('click', intercept, true);
    if (resume) waitForBody(resume);
    async function hydrate() {
      failed = false;
      retry.hidden = true;
      byId('demo-pct').hidden = false;
      received = 0;
      progress(0);
      try {
        stream.bytes = await source(body);
      } catch (error) {
        console.warn(error);
        failed = true;
        track.hidden = true;
        retry.onclick = hydrate;
        if (!opening.hidden) showRetry();
        return;
      }
      finish();
    }
    await hydrate();
  } catch (error) {
    console.error(error);
    opening.hidden = false;
    showRetry();
    retry.onclick = () => location.reload();
  }
})();
