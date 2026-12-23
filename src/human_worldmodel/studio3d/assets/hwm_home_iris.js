/* Diameter diagram for home sessions without WebGL. Only the central
 * opening is quantitative, with the same 11.7 mm iris as the 3D view.
 * Pigment and corneal reflections are illustrative. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    tau = 2 * Math.PI;
  function disc(ctx, x, y, r, fill) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function radial(ctx, r, stops, x = 0, y = 0) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, c] of stops) g.addColorStop(at, c);
    return g;
  }
  function texture() {
    const image = document.createElement('canvas');
    image.width = image.height = 1024;
    const ctx = image.getContext('2d');
    ctx.translate(512, 512);
    const r = 508;
    ctx.save();
    disc(
      ctx,
      0,
      0,
      r,
      radial(ctx, r, [
        [0, '#3a2018'],
        [0.26, '#7b4623'],
        [0.48, '#9e6b3e'],
        [0.6, '#795233'],
        [0.81, '#865839'],
        [0.94, '#584030'],
        [1, '#101623'],
      ]),
    );
    ctx.clip();
    let seed = 3981;
    function rand() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    // Furrows converge at the collarette and split on the way to the limbus.
    for (let layer = 0; layer < 3; layer++) {
      const count = [680, 2350, 4200][layer];
      const width = [24, 6, 2.3][layer];
      for (let i = 0; i < count; i++) {
        const a = rand() * tau;
        const ca = 0.51 + 0.039 * Math.cos(8 * a + 0.3) + 0.022 * Math.sin(22 * a) + 0.012 * Math.cos(63 * a);
        const start = 0.14 + rand() * 0.37;
        const end = Math.max(start + 0.05, rand() > 0.35 ? 0.71 + rand() * 0.4 : ca + rand() * 0.09);
        const wave = Math.sin(16 * a + 0.6 * Math.cos(7 * a)) + 0.36 * Math.sin(74 * a);
        const twist = (rand() - 0.5) * 20 + wave * 14;
        ctx.save();
        ctx.rotate(a);
        ctx.lineWidth = width * (0.23 + rand());
        ctx.strokeStyle = rand() > 0.5 ? '#ffbd69' : '#180c09';
        ctx.globalAlpha = rand() * (layer === 2 ? 0.52 : 0.29);
        ctx.beginPath();
        ctx.moveTo(r * start, 0);
        ctx.bezierCurveTo(r * (start + 0.035), 0.61 * twist, r * (ca - 0.05), twist, r * ca, twist * 0.42);
        ctx.bezierCurveTo(r * (ca + 0.08), twist * (rand() - 0.5), r * (end - 0.1), twist * 0.36, r * end, 0);
        ctx.stroke();
        ctx.restore();
      }
    }
    for (let i = 0; i < 230; i++) {
      const a = rand() * tau,
        r0 = (0.65 + rand() * 0.32) * r;
      ctx.beginPath();
      ctx.arc(-6, 8, r0, a, a + rand() * 0.51);
      ctx.lineWidth = rand() * 3.4;
      ctx.strokeStyle = rand() > 0.51 ? '#f8cb8344' : '#170b094f';
      ctx.stroke();
    }
    for (let i = 0; i < 16500; i++) {
      const a = rand() * tau,
        s = r * (0.2 + rand() * 0.8);
      disc(ctx, s * Math.cos(a), s * Math.sin(a), rand() * 1.8, rand() > 0.5 ? '#ffe0b342' : '#1f100d63');
    }
    disc(
      ctx,
      0,
      0,
      r,
      radial(ctx, r, [
        [0, '#29121b00'],
        [0.69, '#38241b12'],
        [0.88, '#32191921'],
        [0.955, '#15151ccc'],
        [1, '#12161f'],
      ]),
    );
    const shade = ctx.createLinearGradient(0, -r, 0, r);
    shade.addColorStop(0, '#02080ed1');
    shade.addColorStop(0.49, '#12060832');
    shade.addColorStop(1, '#ffe5a50c');
    disc(ctx, 0, 0, r, shade);
    ctx.restore();
    return image;
  }
  function create() {
    let atlas;
    return function draw(ctx, width, height, { frame, pupilMM }) {
      const w = Math.max(1, width - frame.right);
      const h = Math.max(1, height - frame.top - frame.bottom);
      const x = w / 2,
        y = frame.top + h / 2;
      const r = Math.max(1, Math.min(w * 0.38, h * 0.413, 316)),
        d = (r * pupilMM) / 11.7;
      ctx.save();
      ctx.fillStyle = radial(
        ctx,
        Math.max(width, height) * 0.7,
        [
          [0, '#213f4b'],
          [0.54, '#142c35'],
          [1, '#08141e'],
        ],
        x,
        y,
      );
      ctx.fillRect(0, 0, width, height);
      ctx.translate(x, y);
      disc(
        ctx,
        0,
        0,
        1.2 * r,
        radial(ctx, r * 1.2, [
          [0, '#e9f4f5'],
          [0.83, '#a6b6b8'],
          [0.846, '#596773'],
          [0.91, '#213543'],
          [1, '#0f293600'],
        ]),
      );
      atlas ??= texture();
      ctx.drawImage(atlas, -r, -r, 2 * r, 2 * r);
      const b = d + Math.min(13, 0.09 * r);
      disc(
        ctx,
        0,
        0,
        b,
        radial(ctx, b, [
          [0, '#16080d'],
          [d / b, '#21100c'],
          [(d / b) * 0.32 + 0.68, '#65392046'],
          [1, '#51250f00'],
        ]),
      );
      disc(
        ctx,
        0,
        0,
        d,
        radial(ctx, d, [
          [0, '#020306'],
          [0.92, '#07080b'],
          [1, '#181419'],
        ]),
      );
      const gleam = r * 0.24;
      disc(
        ctx,
        r * 0.27,
        -r * 0.35,
        gleam,
        radial(
          ctx,
          gleam,
          [
            [0, '#efffff52'],
            [1, '#beecff00'],
          ],
          r * 0.27,
          -r * 0.35,
        ),
      );
      ctx.save();
      ctx.translate(r * 0.27, -r * 0.35);
      ctx.rotate(0.13);
      ctx.fillStyle = '#fffaf3c9';
      ctx.fillRect(-0.08 * r, -0.07 * r, 0.105 * r, 0.126 * r);
      ctx.fillStyle = '#fbffff80';
      ctx.fillRect(0.046 * r, -0.069 * r, 0.052 * r, 0.126 * r);
      disc(ctx, -0.13 * r, 0.1 * r, r * 0.027, '#fffae6e6');
      ctx.restore();
      ctx.strokeStyle = '#cdedec49';
      ctx.lineWidth = 1;
      for (let j = 0; j < 96; j++) {
        ctx.rotate(tau / 96);
        ctx.beginPath();
        ctx.moveTo(r * 1.074, 0);
        ctx.lineTo(r * (j % 8 ? 1.092 : 1.133), 0);
        ctx.stroke();
      }
      // Diameter endpoints are tied to the actual aperture.
      ctx.strokeStyle = '#a3ebdfcc';
      ctx.beginPath();
      for (const side of [-1, 1]) {
        ctx.moveTo(side * (d + 1), 0);
        ctx.lineTo(side * (d + 1 + Math.min(12, r * 0.12)), 0);
      }
      ctx.stroke();
      ctx.restore();
    };
  }
  S.HomeIris = Object.freeze({ create });
})(globalThis);
