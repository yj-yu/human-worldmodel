/* The same OLED canvas is a texture on the wrist and an
 * accessible, full-size dial in the floor-plan fallback. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    O = S.HomeOptics;
  const tau = Math.PI * 2;
  const mint = '#64f5cc',
    warm = '#ffbb67',
    white = '#f7fcfa',
    muted = '#9cb4b9',
    red = '#ff6d69';
  const norm = (x) => Math.max(0.01, ...x.map(Math.abs));
  function trace(g, values, extent, x, y, w, h, color, weight, start = 0, end = 1) {
    g.beginPath();
    for (let i = Math.floor(start * (values.length - 1)); i <= Math.round(end * (values.length - 1)); i++) {
      const u = i / (values.length - 1);
      g.lineTo(x + w * u, y - (h * values[i]) / extent);
    }
    g.strokeStyle = color;
    g.lineWidth = weight;
    g.stroke();
  }
  // Standby displays the last simulated minute. Only the raised view
  // estimates a pulse from the synthetic optical channels.
  function standby(target, minute, hr) {
    const g = target.getContext('2d');
    const m = ((minute % 1440) + 1440) % 1440;
    const t = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    g.save();
    const gradient = g.createRadialGradient(132, 37, 22, 216, 135, 389);
    gradient.addColorStop(0, '#193442');
    gradient.addColorStop(0.64, '#06121a');
    gradient.addColorStop(1, '#02080f');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 512, 512);
    g.translate(256, 256);
    for (let i = 0; i < 60; i++) {
      const major = i % 5 === 0,
        now = i === m % 60;
      g.fillStyle = now ? warm : i < m % 60 ? mint : major ? '#728793' : '#273d48';
      const w = now ? 13 : major ? 8 : 5;
      g.fillRect(-w / 2, -239, w, now ? 33 : major ? 24 : 14);
      g.rotate(tau / 60);
    }
    g.fillStyle = white;
    g.font = '680 128px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(t, 0, 9, 407);
    g.fillStyle = mint;
    g.font = '680 55px system-ui, sans-serif';
    g.fillText('SIM', 0, -111);
    if (Number.isFinite(hr)) {
      g.fillStyle = red;
      g.beginPath();
      g.moveTo(-84, 111);
      g.bezierCurveTo(-150, 57, -101, 37, -84, 63);
      g.bezierCurveTo(-68, 37, -18, 57, -84, 111);
      g.fill();
      g.fillStyle = white;
      g.font = '640 78px system-ui, sans-serif';
      g.textAlign = 'left';
      g.fillText(String(hr), -30, 108, 150);
    }
    g.restore();
  }
  function display(target, read, key, clock, phase, history) {
    const g = target.getContext('2d');
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const gradient = g.createRadialGradient(196, 68, 10, 219, 143, 402);
    gradient.addColorStop(0, '#122330');
    gradient.addColorStop(0.46, '#071019');
    gradient.addColorStop(1, '#020607');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 512, 512);
    function ring(r, a, b, c, w) {
      g.beginPath();
      g.arc(256, 256, r, a - tau / 4, b - tau / 4);
      g.strokeStyle = c;
      g.lineWidth = w;
      g.stroke();
    }
    const bpm = read[key];
    const diff = bpm - read.hr,
      warn = Math.abs(diff) > 10;
    const accent = warn ? warm : mint;
    const names = { optical: 'PPG', discount: 'PPG + ACC', learned: 'PPG · RIDGE' };
    function text(v, x, y, px, c, weight = 600, align = 'center') {
      g.fillStyle = c;
      g.textAlign = align;
      g.font = weight + ' ' + px + 'px system-ui, sans-serif';
      g.fillText(v, x, y);
    }
    ring(237, 0.056, tau - 0.056, '#20313b', 8);
    const marker = history ? history.index / (history.rows.length - 1) : phase;
    ring(237, 0.056, 0.056 + (tau - 0.112) * marker, accent, 8);
    for (let i = 0; i < 60; i++) {
      const a = (tau * i) / 60;
      ring(220, a, a + 0.001, i % 5 ? '#526775' : '#98b2bb', i % 5 ? 2.2 : 4.7);
    }
    text(clock, 256, 101, 42, white, 610);
    const q = (phase * 8 * read.hr) / 60;
    const pulse = 0.92 + 0.19 * Math.exp(-(((q - Math.floor(q) - 0.18) / 0.112) ** 2));
    g.save();
    g.translate(256, 134);
    g.scale(pulse, pulse);
    g.beginPath();
    g.moveTo(0, 14);
    g.bezierCurveTo(-24, -3, -9, -19, 0, -8);
    g.bezierCurveTo(9, -19, 24, -3, 0, 14);
    g.fillStyle = red;
    g.fill();
    g.restore();
    text(bpm, 252, 257, 126, white, 650);
    text((history ? 'DAY · ' + names[key] : names[key]) + '    /    BPM', 256, 295, 25, accent, 590);
    if (history) S.HomeWatchReview.trace(g, history.rows, history.index, key, 81, 322, 348, 60, true);
    else {
      const wave = read.channels[0],
        scale = norm(wave);
      const index = Math.round(phase * (wave.length - 1));
      trace(g, wave, scale, 70, 353, 372, 35, '#37484e', 3.6);
      g.shadowColor = accent;
      g.shadowBlur = 7;
      trace(g, wave, scale, 70, 353, 372, 35, accent, 3.8, 0, phase);
      g.shadowBlur = 0;
      g.beginPath();
      g.arc(70 + (372 * index) / (wave.length - 1), 353 - (35 * wave[index]) / scale, 5.6, 0, tau);
      g.fillStyle = accent;
      g.fill();
    }
    text('SIM', 207, 423, 25, muted, 620);
    text(Math.round(read.hr), 287, 425, 36, red, 640);
    g.restore();
  }
  function chart(canvas, read, phase, power) {
    const g = canvas.getContext('2d'),
      x = read.channels[0];
    const w = canvas.width,
      h = canvas.height;
    g.clearRect(0, 0, w, h);
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = '#77949829';
    g.lineWidth = 1.6;
    g.beginPath();
    for (let i = 0; i <= 8; i++) {
      g.moveTo((i * w) / 8, 1);
      g.lineTo((i * w) / 8, h - 1);
    }
    for (let i = 1; i < 4; i++) {
      g.moveTo(1, (i * h) / 4);
      g.lineTo(w - 1, (i * h) / 4);
    }
    g.stroke();
    if (power) {
      const mark = ((read.hr - O.first) / (O.last - O.first)) * w;
      g.fillStyle = '#ff848349';
      g.fillRect(mark - 3, 0, 6, h);
      trace(g, read.a, 1, 0, h - 6, w, h - 13, warm, 3.4);
      trace(g, read.p, 1, 0, h - 6, w, h - 13, mint, 3.4);
    } else {
      const sy = (h / 2 - 8) / Math.max(norm(x), norm(read.clean), norm(read.arm));
      trace(g, read.clean, 1, 0, h / 2, w, sy, red, 2.7);
      trace(g, read.arm, 1, 0, h / 2, w, sy, warm, 2.7);
      trace(g, x, 1, 0, h / 2, w, sy, mint, 3.8);
      g.fillStyle = '#eefffdac';
      g.fillRect(w * phase - 1.6, 0, 3.2, h);
    }
    g.restore();
  }
  S.HomeDial = Object.freeze({ display, chart, standby });
})(globalThis);
