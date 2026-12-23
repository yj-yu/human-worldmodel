/* The desk and cycle screens share the visible simulation clock. Neither
 * may read the unplayed suffix of a preview, even to set the vertical scale. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  function draw(canvas, { at, minute, data }) {
    const g = canvas.getContext('2d');
    const left = Math.max(0, at - 60);
    const label = (msg, x, y, size, c, weight = '600') => {
      g.fillStyle = c;
      g.font = weight + ' ' + size + 'px sans-serif';
      g.fillText(msg, x, y);
    };
    g.fillStyle = '#0a1723';
    g.fillRect(0, 0, 512, 288);
    label('HUMAN   /   SIM', 22, 37, 20, '#b2d6dc');
    label(S.WorldView.clock(minute), 425, 37, 22, '#a4eed6');
    for (const [i, key, name, unit, colour] of [
      [0, 'hr', 'HEART', 'bpm', '#ff998c'],
      [1, 'glucose', 'GLUCOSE', 'mg/dL', '#f6cc79'],
    ]) {
      const c = 62 + 108 * i;
      const values = data[key].subarray(left, at + 1);
      const min = Math.min(...values),
        max = Math.max(...values);
      const scale = Math.max(8, max - min);
      const y = (v) => c + 51 - ((v - (max + min) * 0.5) / scale) * 67;
      g.fillStyle = '#142736';
      g.fillRect(15, c, 482, 99);
      label(name, 27, c + 26, 16, colour);
      const value = Math.round(values.at(-1)).toString();
      label(value, 25, c + 78, 48, '#f2f8fa');
      label(unit, value.length * 27 + 33, c + 77, 15, '#b6c7d0', '500');
      g.beginPath();
      for (let x = 184; x <= 485; x += 50) {
        g.moveTo(x, c + 11);
        g.lineTo(x, c + 90);
      }
      g.strokeStyle = '#324657';
      g.lineWidth = 1.3;
      g.stroke();
      g.strokeStyle = colour;
      g.lineWidth = 4;
      g.lineJoin = 'round';
      g.beginPath();
      for (let j = 0; j < values.length; j++) g.lineTo(484 - 5 * (values.length - 1 - j), y(values[j]));
      g.stroke();
      g.beginPath();
      g.fillStyle = colour;
      g.arc(484, y(values.at(-1)), 5.1, 0, Math.PI * 2);
      g.fill();
    }
  }
  // One texture for both wall surfaces. Its contents are independent of the
  // body trace and are refreshed even if a setting changes at the same time.
  function wall(canvas, { temperature = 22, humidity = 50, air = 1, lights = 'auto', cleaner }) {
    const g = canvas.getContext('2d');
    const rect = (x, y, w, h, c) => {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    };
    const text = (str, x, y, size, c, weight = 600, align = 'left') => {
      g.font = weight + ' ' + size + 'px sans-serif';
      g.fillStyle = c;
      g.textAlign = align;
      g.fillText(str, x, y);
    };
    const snow = '#effdf7',
      slate = '#adbec8',
      mint = '#96f0d1',
      amber = '#ffd898';
    const tone = temperature >= 29 ? amber : temperature <= 21 ? '#8bd7ff' : mint;
    rect(0, 0, 512, 512, '#0c1b21');
    // Large, two-tone readout under the unit's smoked insert.
    text(temperature + '°', 258, 161, Number.isInteger(temperature) ? 178 : 151, tone, 500, 'center');
    rect(0, 224, 512, 288, '#10252b');
    rect(19, 241, 474, 45, '#193942');
    const dot = (x, y, r, c) => {
      g.beginPath();
      g.fillStyle = c;
      g.arc(x, y, r, 0, 2 * Math.PI);
      g.fill();
    };
    dot(41, 264, 6, tone);
    text('ROOM', 62, 272, 21, snow);
    text('LIGHTS   ' + lights.toUpperCase(), 474, 271, 18, lights === 'on' ? amber : slate, 500, 'right');
    text(temperature + '°', 25, 416, Number.isInteger(temperature) ? 128 : 98, snow, 500);
    text('C E L S I U S', 36, 468, 17, slate, 500);
    rect(268, 314, 2, 166, '#30515a');
    text(humidity + '%', 296, 354, 52, '#a2d7f9');
    text('RH', 481, 354, 21, slate, 500, 'right');
    text(air.toFixed(1), 296, 426, 53, tone);
    text('m/s', 481, 426, 26, slate, 500, 'right');
    for (let i = 0; i < 12; i++) rect(298 + i * 15.4, 459, 11, 10, i < air * 3 ? tone : '#30515a');
    // Lower half of the same atlas. Only display the supplied minute,
    // never the final value of a future activity or a saved day.
    const { indoor, cadr = 0, ahead = 0 } = cleaner || {};
    const digits = Number.isFinite(indoor) ? indoor.toFixed(1) : '—';
    const active = cadr > 0 ? mint : slate;
    rect(0, 512, 512, 512, '#0b1920');
    text('PM₂.₅', 25, 596, 30, snow);
    text(ahead ? '+' + ahead + ' min' : 'SIM', 485, 596, 28, ahead ? amber : slate, 500, 'right');
    rect(26, 615, 458, 2, '#385058');
    text(digits, 26, 714, digits.length > 4 ? 79 : 90, snow, 500);
    text('µg/m³', 29, 763, 30, slate, 500);
    text(cadr ? String(cadr) : 'OFF', 486, 711, 66, active, 500, 'right');
    text('CADR  m³/h', 485, 763, 28, slate, 500, 'right');
    if (cleaner?.range) S.HomeRangeView.draw(cleaner.range, { g, text, dot, rect, mint, amber, slate, snow });
    // Top cover. Each additional arc indicates a larger fraction of the
    // available clean-air flow, with no air-quality thresholds implied.
    const cx = 256,
      cy = 912;
    dot(cx, cy, 100, '#15262c');
    for (let i = 0; i < 48; i++) {
      const angle = S.HomeMap.cleaner.start + (i * S.HomeMap.cleaner.span) / 48;
      const lit = i < (cadr * 48) / 600;
      g.beginPath();
      g.lineWidth = lit ? 9 : 5;
      g.strokeStyle = lit ? mint : '#3b4e55';
      g.arc(cx, cy, 87, angle + 0.015, angle + 0.099);
      g.stroke();
    }
    g.lineWidth = 7;
    g.beginPath();
    g.strokeStyle = active;
    g.arc(cx, cy, 33, -Math.PI * 0.344, Math.PI * 1.344);
    g.stroke();
    rect(cx - 3.5, cy - 43, 7, 41, active);
  }
  // Upper left is the bike. The desk has its own upper-right screen so
  // typing never leaks onto the handlebars. Draw only synthetic content.
  function desktop(canvas, scene, state) {
    const g = canvas.getContext('2d');
    g.save();
    g.translate(512, 0);
    if (!state) {
      g.drawImage(canvas, 0, 0, 512, 288, 0, 0, 512, 288);
      g.restore();
      return;
    }
    g.fillStyle = '#102330';
    g.fillRect(0, 0, 512, 288);
    const text = (label, x, y, n, c, mono = false) => {
      g.font = '600 ' + n + 'px ' + (mono ? 'monospace' : 'sans-serif');
      g.fillStyle = c;
      g.fillText(label, x, y);
    };
    g.fillStyle = '#1a3847';
    g.fillRect(0, 0, 512, 58);
    text('DAILY   /   NOTES', 23, 37, 19, '#bde4e2');
    text(S.WorldView.clock(scene.minute), 414, 38, 22, '#fbfaf0');
    text('DESK', 23, 91, 14, '#72cbb9');
    const lines = [''];
    g.font = '600 28px monospace';
    for (const ch of state.typed) {
      const next = lines.at(-1) + ch;
      if (g.measureText(next).width > 456) lines.push(ch);
      else lines[lines.length - 1] = next;
    }
    const y = 128;
    const size = 28;
    for (const [i, s] of lines.slice(-3).entries()) text(s, 23, y + 34 * i, size, '#fefff9', true);
    g.fillStyle = '#87efc8';
    g.fillRect(23 + g.measureText(lines.at(-1)).width, y - 23 + 34 * (Math.min(3, lines.length) - 1), 3, 27);
    g.fillStyle = '#36505d';
    g.fillRect(24, 225, 464, 3);
    g.fillStyle = '#88eed3';
    g.fillRect(24, 225, (464 * state.count) / state.clip.text.length, 3);
    text('HEART   ' + Math.round(scene.data.hr[scene.at]) + ' bpm', 77, 263, 18, '#ffa89f');
    text('GLUCOSE   ' + Math.round(scene.data.glucose[scene.at]) + ' mg/dL', 270, 263, 18, '#f5d69d');
    g.restore();
  }
  function legends(canvas, hangul = false) {
    const g = canvas.getContext('2d');
    g.save();
    g.fillStyle = '#233739';
    g.fillRect(0, 288, 1024, 224);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const key of S.HomeTyping.keys) {
      const x = 512 + (key.x - S.HomeTyping.center) * 3.4,
        y = 400 + (key.z + 350.1) * 2.12;
      const mint = key.ch === ' ',
        light = key.ch && !mint;
      g.fillStyle = mint ? '#418680' : light ? '#f2eadc' : '#54676e';
      const w = (key.width + 1.0) * 3.4;
      g.fillRect(x - w / 2, y - 19.7, w, 39.4);
      g.fillStyle = light ? '#263b3f' : '#f6f3e9';
      const alt = hangul && key.ch && S.HomeTypingText.legend(key.ch);
      const size = key.label.length > 1 ? 12 : alt ? 13 : 16;
      g.font = '600 ' + size + 'px sans-serif';
      g.save();
      g.translate(x, y);
      g.scale(1.38, 1);
      g.fillText(key.label, alt ? -8 : 0, alt ? -5.4 : 0.6);
      if (alt) {
        g.fillStyle = '#23665f';
        g.fillText(alt, 8, 5.6);
      }
      g.restore();
    }
    g.restore();
  }
  S.HomeScreen = Object.freeze({ draw, wall, desktop, legends });
})(globalThis);
