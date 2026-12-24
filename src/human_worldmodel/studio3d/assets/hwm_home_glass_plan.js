/* Without WebGL, inspect two front elevations against the same skyline.
 * Wipes use the very same material coordinates and measured cell areas. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    C = S.HomeWipe,
    M = S.HomeMap;
  let surface, bitmap, token, sprite;
  function frames({ x, y, width: w, height: h }, single) {
    const side = w < 600 ? 12 : 26,
      top = h > 480 ? 70 : 52;
    const footer = h > 480 ? 121 : h < 265 ? 72 : 104;
    const height = Math.max(46, h - top - footer);
    const whole = Math.min(single ? 740 : 1120, w - side * 2),
      left = x + (w - whole) / 2;
    const width = single ? whole : (whole - 12) / 2;
    const box = (i) => ({ x: left + i * (width + 12), y: y + top, width, height });
    return single ? [null, box(0)] : [box(0), box(1)];
  }
  function hit(rect, zone, x, y, single, opening) {
    const { x: l, y: t, width: w, height: h } = frames(rect, single)[1];
    if (x < l || y < t || x >= l + w || y >= t + h) return null;
    const [a, b, c, d] = C.planes[zone];
    const wx = a + ((x - l) * (c - a)) / w,
      wy = d - ((y - t) * (d - b)) / h;
    let u = wx;
    if (!zone) {
      const { end, origin, travel } = M.sash,
        shift = (opening * travel) / 100;
      if (wx < origin + shift) return null;
      if (wx <= end + shift) u -= shift;
    }
    return C.part(zone, u, wy) < 0 ? null : [u, wy];
  }
  function city(ctx, w, h, dusk, zone) {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, dusk ? '#102342' : '#79adcf');
    sky.addColorStop(0.58, dusk ? '#674d64' : '#fce5cc');
    sky.addColorStop(1, dusk ? '#1d2947' : '#a4bec9');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    let seed = 292 + zone * 47;
    const rng = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let r = 0; r < 2; r++) {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let k = 0; k <= 72; k++)
        ctx.lineTo((k * w) / 72, h * (0.32 + 0.12 * r + 0.037 * Math.sin(k * 0.25) + 0.028 * rng()));
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = dusk ? '#293b57a8' : '#678f9e77';
      ctx.fill();
    }
    for (let band = 0; band < 3; band++) {
      let x = -w * 0.07;
      while (x < w) {
        const span = w * (0.084 + 0.035 * band + 0.115 * rng());
        const y = h * (0.33 + band * 0.155 + rng() * 0.16);
        const floor = Math.max(4, h * (0.021 + 0.017 * band)),
          pitch = Math.max(3, span / (4 + Math.floor(6 * rng())));
        const depth = span * 0.17;
        ctx.fillStyle = (dusk ? ['#33364a', '#282d43', '#191f2f'] : ['#84919c', '#7a7676', '#54616d'])[band];
        ctx.fillRect(x, y, span, h - y);
        ctx.fillRect(x + span * 0.2, y - floor * 0.48, span * 0.31, floor);
        ctx.fillStyle = '#15233352';
        ctx.fillRect(x, y, depth, h - y);
        ctx.fillStyle = dusk ? '#c391533d' : '#f8f4e749';
        ctx.fillRect(x, y, span, Math.max(1, floor * 0.06));
        for (let row = y + floor * 0.34; row < h; row += floor) {
          ctx.fillStyle = dusk ? '#b9ccf50f' : '#fffae72b';
          ctx.fillRect(x + depth, row + floor * 0.55, span - depth, 1);
          for (let k = x + depth + pitch * 0.28; k < x + span - 0.82 * pitch; k += pitch) {
            ctx.fillStyle = dusk
              ? rng() > 0.69
                ? '#efc892'
                : '#1d2335'
              : rng() > 0.44
                ? '#446276'
                : '#abc4d1';
            ctx.fillRect(k, row, pitch * 0.67, floor * 0.49);
          }
        }
        x += span + w * 0.009;
      }
    }
    for (let i = 0; i < 54; i++) {
      const x = rng() * w,
        y = h * (0.773 + 0.274 * rng());
      ctx.fillStyle = dusk ? '#112735' : i % 3 ? '#456956' : '#67865a';
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2, Math.min(0.1 * w, 0.102 * h) * (0.35 + 0.64 * rng())), 0, Math.PI * 2);
      ctx.fill();
    }
    if (zone === 0) {
      ctx.fillStyle = dusk ? '#101923' : '#374859';
      for (let n = 0; n < 19; n++)
        ctx.fillRect((w * (n + 0.35)) / 19, 0.69 * h, Math.max(1, w / 250), h * 0.31);
      ctx.fillRect(0, 0.68 * h, w, Math.max(2, h * 0.019));
    }
  }
  function texture(mask) {
    if (!bitmap) {
      bitmap = document.createElement('canvas');
      bitmap.width = C.width;
      bitmap.height = C.height * 3;
      sprite = bitmap
        .getContext('2d', { willReadFrequently: true })
        .createImageData(bitmap.width, bitmap.height);
      sprite.data.fill(255);
    }
    if (token !== mask.token) {
      const g = bitmap.getContext('2d'),
        pixels = mask.pixels;
      for (let i = 0; i < pixels.length; i++) sprite.data[4 * i + 3] = pixels[i];
      g.putImageData(sprite, 0, 0);
      token = mask.token;
    }
    return bitmap;
  }
  // Skyline and beads are static during a drag. Redraw only the
  // alpha mask and its two placements. Keep at most two fog bitmaps.
  const layers = [{}, {}, {}];
  function cache(layer, w, h, key, paint) {
    const scale = Math.min(1.5, root.devicePixelRatio || 1);
    const code = [w, h, scale, ...key].join('|');
    if (code !== layer.code) {
      layer.canvas ??= document.createElement('canvas');
      layer.canvas.width = Math.round(w * scale);
      layer.canvas.height = Math.round(h * scale);
      const ctx = layer.canvas.getContext('2d', { willReadFrequently: true });
      ctx.scale(scale, scale);
      paint(ctx);
      layer.code = code;
    }
    return layer.canvas;
  }
  function fog(g, w, h, dew, dusk) {
    const weight = 1 - Math.exp(-0.2 * dew);
    const veil = g.createLinearGradient(0, 0, w, h);
    veil.addColorStop(0, dusk ? '#9abcdd' : '#c7e4f4');
    veil.addColorStop(0.5, dusk ? '#7aa2c7' : '#c9e4ea');
    veil.addColorStop(1, dusk ? '#c5cfdd' : '#edf7fc');
    g.fillStyle = veil;
    g.globalAlpha = weight * (dusk ? 0.64 : 0.82);
    g.fillRect(0, 0, w, h);
    g.globalAlpha = Math.min(1, weight * 1.55);
    const n = Math.max(80, Math.min(4200, w * h * 0.017));
    let seed = 217;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < n; i++) {
      const x = w * random(),
        y = h * random();
      const r = 0.25 + Math.pow(random(), 7) * 2.56 * Math.min(1.6, weight * 1.7);
      g.fillStyle = '#2b5b7a70';
      g.beginPath();
      g.ellipse(x, y, r, 1.27 * r, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#f1fcffda';
      g.beginPath();
      g.arc(x + 0.23 * r, y + 0.53 * r, 0.68 * r, 0, Math.PI * 2);
      g.fill();
    }
  }
  function cut(source, z, mask) {
    if (!mask) return source;
    surface ??= document.createElement('canvas');
    if (surface.width !== source.width || surface.height !== source.height) {
      surface.width = source.width;
      surface.height = source.height;
    }
    const w = surface.width,
      h = surface.height,
      g = surface.getContext('2d', { willReadFrequently: true });
    g.save();
    g.globalCompositeOperation = 'copy';
    g.drawImage(source, 0, 0);
    g.globalCompositeOperation = 'destination-in';
    g.translate(0, h);
    g.scale(1, -1);
    g.drawImage(texture(mask), 0, z * C.height, C.width, C.height, 0, 0, w, h);
    g.restore();
    return surface;
  }
  function draw(ctx, rect, zone, point, key, tone, single, mask, minute) {
    ctx.save();
    ctx.fillStyle = '#122431';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const dusk = minute % 1440 < 367 || minute % 1440 > 1140;
    const shade = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.height);
    shade.addColorStop(0, '#223c50');
    shade.addColorStop(1, '#102030');
    ctx.fillStyle = shade;
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
    const [left, , right] = C.planes[zone];
    frames(rect, single).forEach((r, i) => {
      if (!r) return;
      const side = i ? 'b' : 'a',
        s = point[side],
        room = s.rooms[zone];
      const w = r.width,
        h = r.height;
      const film = s.patches?.[zone]?.[0].depth ?? room.depth;
      const offset = zone ? 0 : (w * (s.opening / 100) * M.sash.travel) / (right - left);
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.strokeStyle = tone[side];
      ctx.lineWidth = key === side ? 3 : 1;
      ctx.strokeRect(-1, -1, w + 2, h + 2);
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.clip();
      ctx.drawImage(
        cache(layers[0], w, h, [zone, dusk], (g) => city(g, w, h, dusk, zone)),
        0,
        0,
        w,
        h,
      );
      // The clear opening has no glass. The stationary sheet is behind
      // the moving one, so the shared part is painted only once.
      const centre = w * 0.5;
      if (film > 0) {
        const mist = cache(layers[i + 1], w, h, [film, dusk], (g) => fog(g, w, h, film, dusk));
        const frame = cut(mist, zone, i ? mask : null);
        for (const fixed of [false, true]) {
          ctx.save();
          ctx.beginPath();
          ctx.rect((fixed ? centre : 0) + offset, 0, centre - (fixed ? offset : 0), h);
          ctx.clip();
          if (!fixed) ctx.translate(offset, 0);
          ctx.drawImage(frame, 0, 0, w, h);
          ctx.restore();
        }
      }
      ctx.fillStyle = '#192c3c';
      ctx.fillRect(centre + offset - 2, 0, 4, h);
      if (offset) ctx.fillRect(offset - 2, 0, 4, h);
      ctx.fillStyle = '#172937e8';
      const label = side.toUpperCase() + ' · ' + room.depth.toFixed(2) + ' µm';
      ctx.font = '600 ' + (w < 200 ? 12 : 14) + 'px system-ui';
      ctx.textAlign = 'center';
      const span = ctx.measureText(label).width + 26;
      ctx.fillRect((w - span) * 0.5, 4, span, 24);
      ctx.fillStyle = tone[side];
      ctx.fillText(label, w * 0.5, 21);
      ctx.restore();
    });
    ctx.restore();
  }
  S.HomeGlassPlan = Object.freeze({ draw, hit, frames });
})(globalThis);
