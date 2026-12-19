// The only network traffic is a fixed list of same-origin Studio assets.
// Replace the loader with inline modules before the first offline export.
(async function openDemo() {
  'use strict';
  const files = /*@SCRIPTS@*/ [];
  const total = files.reduce((sum, file) => sum + file[2], 0);
  const byId = (id) => document.getElementById(id);
  const message = byId('demo-message');
  let received = 0;
  function progress(delta) {
    received += delta;
    const value = Math.min(99, Math.floor(100 * received / total));
    byId('demo-pct').textContent = value + '%';
    document.querySelector('#opening .track i').style.width = value + '%';
  }
  async function source([name, stem, size, packed]) {
    const raw = new Uint8Array(size);
    let pos = 0;
    async function download(compressed) {
      const url = './assets/' + stem + (compressed ? '.bin' : '.js');
      const res = await fetch(url, { mode: 'same-origin', credentials: 'omit', redirect: 'error' });
      if (!res.ok) throw Error(name + ' HTTP ' + res.status);
      let body = res.body;
      if (compressed) body = body.pipeThrough(new DecompressionStream('gzip'));
      if (!body) {
        const data = new Uint8Array(await res.arrayBuffer());
        raw.set(data);
        pos = data.length;
        progress(pos);
      } else {
        const reader = body.getReader();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          raw.set(value, pos);
          pos += value.length;
          progress(value.length);
        }
      }
      if (pos !== size) throw Error('Incomplete ' + name);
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
    return new TextDecoder('utf-8', { fatal: true }).decode(raw);
  }

  try {
    const scripts = await Promise.all(files.map(source));
    message.textContent = '조명과 단면 준비 중';
    const frame = () => new Promise(requestAnimationFrame);
    await frame();
    await frame();
    const config = window.__HWM_STUDIO_CONFIG__;
    config.studioView = { language: 'ko', scale: 1, study: !location.hash };
    for (let i = 0; i < scripts.length; i++) {
      const script = document.createElement('script');
      script.dataset.hwmAsset = files[i][0];
      script.textContent = scripts[i];
      scripts[i] = null;
      document.body.appendChild(script);
    }
    if (document.readyState === 'loading') {
      await new Promise((resolve) => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
    }
    const app = window.__HWM_STUDIO_API__;
    if (!app) throw Error('Studio did not start');
    await frame();
    if (!app.getDiagnostics().frameCount) app.renderFrameNow(.5);
    await frame();
    document.querySelectorAll('[data-demo]').forEach((node) => node.remove());
  } catch (error) {
    console.error(error);
    message.textContent = '3D 모형을 불러오지 못했습니다.';
    byId('demo-pct').hidden = true;
    byId('retry-demo').hidden = false;
    byId('retry-demo').onclick = () => location.reload();
  }
})();
