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
  S.HomeScreen = Object.freeze({ draw });
})(globalThis);
