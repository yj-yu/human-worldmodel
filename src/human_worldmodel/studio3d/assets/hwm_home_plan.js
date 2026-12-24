/* Orthographic plan shared by the navigation sheet, inset and the
 * non-WebGL view. All layers come from the same apartment, in metres. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMap;
  const [a, b, c, d] = M.extent,
    w = c - a,
    h = d - b;
  function exposure(scene) {
    const sun = S.HomeSun,
      cfg = S.HomeFloor.cases.sun;
    const ray = sun.position(scene.sunMinute ?? scene.minute, scene.sun).ray;
    const [day, beam, lamp] = sun.daylight(ray, scene.lights, scene.sky ?? 'clear');
    const reference = sun.position(cfg.minute, cfg.sun).ray;
    // Dim the directional pass as the sun departs from its sampled
    // azimuth and altitude. At night leave a little light for navigation.
    const facing = ray.reduce((sum, x, i) => sum + x * reference[i], 0);
    const shine = Math.max(0, Math.min(1, (facing - 0.78) / 0.21)) * Math.min(1, beam * 2.1);
    const warm = (1 - 0.65 * day) * lamp;
    return [shine, warm, (1 - day) * (1 - lamp) * 0.63];
  }
  // Shared by the floor view, route sheet and first-person inset. Draw
  // the tiles in metres so the opening and rail stay aligned with steps.
  function deck(ctx, scene, cx, cy, k) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(k, k);
    const box = (x, z, u, v, col) => {
      ctx.fillStyle = col;
      ctx.fillRect(x, z, u, v);
    };
    const top = M.balcony.edge;
    box(a, top, w, b - top, '#938d83');
    ctx.beginPath();
    ctx.rect(a, top, w, b - top);
    ctx.clip();
    for (let i = 0; i < 20; i++)
      for (let j = 0; j < 4; j++) {
        const tone = ['#bfb6a9', '#c4b8a8', '#bfb5a4'][(i * i + 3 * i + j) % 3];
        box(a + i * 0.5, top + j * 0.5, 0.485, 0.485, tone);
      }
    const shadow = ctx.createLinearGradient(0, top, 0, b);
    shadow.addColorStop(0, '#252d3a70');
    shadow.addColorStop(0.23, '#30394504');
    shadow.addColorStop(0.78, '#3039450a');
    shadow.addColorStop(1, '#12101e5c');
    box(a, top, w, b - top, shadow);
    ctx.save();
    ctx.transform(1, 0, 0.45, 1, 2.44, 0);
    for (let i = -6.5; i < c; i += 0.164) box(i, top, 0.025, 2, '#24304031');
    ctx.restore();
    box(a, top, w, 0.134, '#766f61');
    box(a, top + 0.035, w, 0.031, '#e9dcbd');
    for (const x of [a, c - 0.071]) box(x, top, 0.071, b - top, '#746c5e');
    box(a, b - 0.095, w, 0.095, '#625853');
    box(M.sash.origin, b - 0.095, (M.sash.travel * scene.opening) / 100, 0.095, '#dbcaac');
    for (const x of M.balcony.planters) {
      box(x - 0.414, -5.18, 0.9, 0.515, '#2f2e2e5f');
      box(x - 0.391, -5.2, 0.782, 0.4, x < 0 ? '#ae6944' : '#7b6956');
      box(x - 0.349, -5.15, 0.698, 0.3, '#49301e');
      for (let i = 0; i < 46; i++) {
        const theta = i * 2.4 + x,
          u = x + 0.34 * Math.cos(theta),
          v = -5 + 0.162 * Math.sin(i * 0.68 + x);
        ctx.fillStyle = i % 9 === 0 ? '#fa8b65' : ['#3a5439', '#608546', '#819846', '#94a85d'][i % 4];
        ctx.beginPath();
        ctx.ellipse(u, v, 0.084, 0.048, theta, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    box(a, top, w, b - top, 'rgba(8,26,46,' + Math.min(0.65, exposure(scene)[2]) + ')');
    ctx.restore();
  }
  function surface(redraw, signal) {
    const images = {};
    const cache = new WeakMap();
    let count = 0;
    for (const key of ['day', 'sun', 'lamp']) {
      const image = new Image();
      image.addEventListener(
        'load',
        () => {
          images[key] = image;
          count++;
          redraw();
        },
        { once: true, signal },
      );
      image.src = 'data:image/webp;base64,' + S.HomeFloor[key];
    }
    // Keep the vector plan while the embedded images decode, or when
    // a browser cannot render WebP. No external assets are requested.
    function background(ctx, scene, x, y, width, height) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(width / w, height / h);
      ctx.translate(-a, -b);
      const rect = ([x, z, u, v], color) => {
        ctx.fillStyle = color;
        ctx.fillRect(x, z, u - x, v - z);
      };
      if (images.day) {
        const [shine, warm, shade] = exposure(scene);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(images.day, a, b, w, h);
        if (shine && images.sun) {
          ctx.globalAlpha = shine;
          ctx.drawImage(images.sun, a, b, w, h);
        }
        if (warm && images.lamp) {
          ctx.globalAlpha = warm;
          ctx.drawImage(images.lamp, a, b, w, h);
        }
        if (shade) {
          ctx.globalAlpha = shade;
          rect(M.extent, '#0a2037');
        }
      } else {
        rect(M.extent, '#dec8ae');
        rect([1.96, 0.83, 5, 3.75], '#c8d8d4');
        for (const r of Object.values(M.furniture)) rect(r, '#a98c73');
      }
      ctx.globalAlpha = 0.86;
      for (const r of M.walls) rect(r, '#3d3731');
      ctx.restore();
    }
    function stamp(canvas, scene) {
      if (!canvas) return;
      const full = canvas.id === 'hm-inset' ? M.showDeck(scene) : canvas.dataset?.deck === 'true';
      const key = [count, full ? scene.opening : -1, ...exposure(scene).map((t) => Math.round(t * 32))].join(
        ',',
      );
      if (cache.get(canvas) === key) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      if (full) {
        const [l, t, r] = M.inset(true),
          k = canvas.width / (r - l);
        ctx.fillStyle = '#29333a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        background(ctx, scene, (a - l) * k, (b - t) * k, w * k, h * k);
        deck(ctx, scene, -l * k, -t * k, k);
      } else background(ctx, scene, 0, 0, canvas.width, canvas.height);
      if (canvas.id === 'hm-inset') {
        const [l, t, r, bt] = M.inset(full);
        canvas.nextElementSibling.setAttribute('viewBox', [l, t, r - l, bt - t].join(' '));
      }
      cache.set(canvas, key);
    }
    return {
      stamp,
      background,
      get ready() {
        return count === 3;
      },
    };
  }
  // Miniature at the same root, with arms and shoes driven by the pose
  // already used in the side view. Enlarge the silhouette on small screens.
  function person(ctx, scene, cx, cy, k) {
    const placed = S.HomeActor.floorPose(scene);
    const {
      center: [x, z],
      angle,
      gait,
      legs,
    } = placed;
    const asleep = scene.action?.kind === 'asleep' && (!scene.action.transfer || placed.chair.recline > 0.58);
    const carrying = !!scene.tray?.length;
    const size = asleep ? k : Math.max(47, k);
    ctx.save();
    ctx.translate(cx + x * k, cy + z * k);
    ctx.rotate(angle);
    ctx.scale(size, size);
    ctx.lineCap = 'round';
    const oval = (x, y, u, v, color, dir = 0) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, u, v, dir, 0, 2 * Math.PI);
      ctx.fill();
    };
    const stroke = (x, y, u, v, color, r) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = r;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(u, v);
      ctx.stroke();
    };
    const lit = (x, y, r, a, b) => {
      const g = ctx.createRadialGradient(x - 0.3 * r, y - 0.23 * r, r * 0.08, x, y, r);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      return g;
    };
    const skin = '#d89c74',
      shirt = '#19635e',
      dark = '#0c3d40';
    if (asleep) {
      // The blanket stays on the bed while the user inspects sleep.
      oval(0, 0.598, 0.178, 0.154, '#ffffffb5');
      ctx.translate(0, 0.59);
      oval(0, -0.07, 0.234, 0.201, shirt);
      if (placed.chair?.bed) {
        for (const f of gait.feet) stroke(f.hip[0], -0.59, f.ankle[0], f.ankle[2] - 0.59, '#30415a', 0.164);
      }
      const shift = placed.chair?.bed ? -0.82 * (1 - placed.chair.quilt) : 0;
      ctx.fillStyle = '#decfbd';
      ctx.fillRect(shift - 0.35, -1.35, 0.7, 1.186);
      ctx.fillStyle = '#faf3e5';
      ctx.fillRect(shift - 0.35, -0.265, 0.7, 0.15);
    } else {
      oval(0.043, 0.041, 0.297, 0.222, '#28160f42');
      // A light locator ring and forward chevron double as a heading cue.
      ctx.beginPath();
      ctx.arc(0, 0, 0.279, 0.16 - Math.PI * 0.5, Math.PI * 1.5 - 0.16);
      ctx.lineWidth = 0.036;
      ctx.strokeStyle = '#143236af';
      ctx.stroke();
      ctx.strokeStyle = '#f5fff3';
      ctx.lineWidth = 0.019;
      ctx.stroke();
      const dy = carrying ? -0.627 : -0.39;
      ctx.beginPath();
      ctx.moveTo(0, dy);
      ctx.lineTo(0.065, dy + 0.104);
      ctx.lineTo(-0.065, dy + 0.104);
      ctx.closePath();
      ctx.fillStyle = '#beffe9';
      ctx.fill();
      ctx.strokeStyle = dark;
      ctx.lineWidth = 0.012;
      ctx.stroke();
      if (gait || scene.action?.kind === 'ergometer')
        for (const [j, [u, , v]] of legs.entries()) {
          const side = j ? 1 : -1;
          const foot = gait?.feet[j];
          const knee = foot?.knee || [u, 0, v];
          oval(u + 0.015, v - 0.055, 0.068, 0.15, '#24160c48');
          oval(u, v - 0.067, 0.056, 0.136, '#f1ede2', -(foot?.toeOut || 0));
          stroke(side * 0.088, 0, knee[0], knee[2], '#223552', 0.118);
          stroke(knee[0], knee[2], u, v, '#2b4763', 0.095);
        }
      for (const side of [-1, 1]) {
        const arm = gait?.feet[side > 0 ? 1 : 0].arm ?? -0.36;
        const towards = carrying ? -0.323 : 0.475 * Math.sin(arm) - 0.092;
        stroke(0.182 * side, 0, 0.252 * side, towards, dark, 0.094);
        stroke(0.182 * side, 0.004, 0.252 * side, towards, shirt, 0.073);
        oval(0.252 * side, towards, 0.045, 0.055, skin);
      }
      if (carrying) {
        const [dx, , dz] = S.HomeTray.pose(scene.phase, scene.walking).base;
        ctx.fillStyle = '#854921';
        ctx.fillRect(dx - 0.234, dz - 0.154, 0.468, 0.308);
        ctx.fillStyle = '#cf9254';
        ctx.fillRect(dx - 0.217, dz - 0.139, 0.434, 0.278);
        for (const slot of S.HomeTray.layout(scene.tray)) {
          const r = slot.diameter * 0.48 * slot.scale;
          oval(dx + slot.x, dz + slot.z, r, r, '#fff5da');
          oval(dx + slot.x, dz + slot.z, r * 0.69, r * 0.69, '#b75f31');
        }
      }
      const turn = -(gait?.root.chest || 0);
      oval(0, 0, 0.235, 0.145, lit(0, 0, 0.24, '#389289', dark), turn);
      for (const side of [-1, 1])
        oval(0.176 * side, 0.176 * side * turn, 0.073, 0.094, lit(0.176 * side, 0, 0.105, '#358980', dark));
    }
    oval(0.006, -0.022, 0.109, 0.119, skin);
    oval(0, -0.136, 0.026, 0.026, skin);
    oval(0, -0.017, 0.105, 0.117, lit(0, -0.017, 0.121, '#604335', '#271b18'));
    for (let i = 0; i < 6; i++)
      stroke(-0.056 + i * 0.018, -0.1 + i * 0.001, -0.078 + i * 0.024, -0.024 + i * 0.013, '#23171151', 0.009);
    ctx.restore();
  }
  function overhead(canvas, surface) {
    const ctx = canvas.getContext('2d');
    const room = document.createElement('canvas');
    room.width = 1176;
    room.height = 900;
    const iris = S.HomeIris.create();
    function draw(scene, size = canvas) {
      const width = size.clientWidth,
        height = size.clientHeight;
      const compact = height <= 532 && !scene.previewSun;
      const area = scene.mapFrame;
      const full = M.showDeck(scene);
      const extra = full ? b - M.balcony.edge : 0;
      const k = area
        ? Math.min(area.width / 10.6, area.height / (8.2 + extra))
        : Math.max(
            0.1,
            Math.min(width / 10.6, compact ? (height - 128) / (7.9 + extra) : height / (9.8 + extra)),
          );
      const cx = (area ? area.x + area.width / 2 : width * 0.5) - 0.1 * k,
        cy =
          (area ? area.y + area.height / 2 : compact ? (height - 12) / 2 : height * 0.49) + (extra * k) / 2;
      const r = Math.min(2, root.devicePixelRatio || 1);
      const pixels = Math.round(width * r),
        rows = Math.round(height * r);
      if (canvas.width !== pixels || canvas.height !== rows) {
        canvas.width = pixels;
        canvas.height = rows;
      }
      ctx.setTransform(r, 0, 0, r, 0, 0);
      const view = {
        project: ([x, , z]) => [cx + x * k, cy + z * k, 1],
        ground: (x, y) => [(x - cx) / k, (y - cy) / k],
      };
      if (scene.breezeProfile) {
        scene.breezeProfile(ctx, width, height, scene);
        return view;
      }
      if (scene.dewDiagram) {
        ctx.clearRect(0, 0, width, height);
        scene.dewDiagram(ctx);
        return view;
      }
      if (scene.foreheadDiagram) {
        scene.foreheadDiagram(ctx);
        return view;
      }
      if (scene.eyeDiagram) {
        iris(ctx, width, height, scene.eyeDiagram);
        return view;
      }
      const light = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(width, height) * 0.65);
      light.addColorStop(0, '#435358');
      light.addColorStop(1, '#101b24');
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, width, height);
      const x = cx + k * a,
        y = cy + k * b;
      ctx.fillStyle = '#10191fd4';
      ctx.fillRect(x - 5, y - 5, k * w + 10, k * h + 16);
      ctx.fillStyle = '#cbb59c';
      ctx.fillRect(x - 3, y - 3, k * w + 6, k * h + 6);
      surface.stamp(room, scene);
      ctx.drawImage(room, x, y, k * w, k * h);
      if (full) deck(ctx, scene, cx, cy, k);
      if (scene.path.length && scene.target !== 'walk') {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (const [a, b] of [scene.p, ...scene.path]) ctx.lineTo(cx + a * k, cy + b * k);
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#083237b8';
        ctx.stroke();
        ctx.setLineDash([5, 6]);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#adffe8';
        ctx.stroke();
        ctx.restore();
      }
      person(ctx, scene, cx, cy, k);
      return view;
    }
    return { draw };
  }
  S.HomePlan = Object.freeze({ surface, overhead, exposure });
})(globalThis);
