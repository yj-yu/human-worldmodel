/* Nested liver glycogen schematics. Coordinates here are nanometres.
 * The two geometries illustrate hierarchy, never the count in a sample.
 * Sizes, branch conventions and simplifications are in tools/atlas/LIVER.md. */
(function (S) {
  'use strict';
  const {
    Math: { Vec3: V, clamp },
    MicroMesh: M,
    LiverMesh: D,
  } = S;
  const { K, draw, offset, lerp, each, random, tau } = D;
  const { sin, cos, sqrt, abs, PI, max, min, hypot } = Math;
  const O = [0, 0, 0],
    zAxis = [0, 0, 1],
    upAxis = [0, 1, 0];
  const plus = (p, q, k = 1) => V.scaleAndAdd(p, q, k);
  const unit = (p) => V.normalize(p);
  const size = (p) => hypot(...p);
  function circle(axis) {
    const x = unit(V.cross(abs(axis[2]) > 0.83 ? upAxis : zAxis, axis)),
      y = unit(V.cross(axis, x));
    return (a) => plus(V.scale(x, cos(a)), y, sin(a));
  }
  const turn = (axis, angle, a) => unit(plus(V.scale(axis, cos(angle)), circle(axis)(a), sin(angle)));
  function sphere(z, a) {
    const r = sqrt(max(0, 1 - z * z));
    return [cos(a) * r, sin(a) * r, z];
  }
  function direction(rand) {
    return sphere(2 * rand() - 1, tau * rand());
  }

  // A roughly 100 nm aggregate with irregularly packed ~20 nm subunits.
  // Grow outward from touching neighbours, retaining the central and
  // peripheral voids. The ray from a random neighbour prevents rows.
  function centres() {
    const rand = random(418021);
    const out = [{ p: O, r: 10 }];
    for (let i = 1; i < 39; i++) {
      let next = null,
        cost = Infinity;
      const r = 9.24 + rand() * 2.4;
      for (let j = 0; j < 192; j++) {
        const source = out[Math.floor(rand() * out.length)];
        const p = plus(source.p, direction(rand), 0.987 * (source.r + r));
        if (size(p) + r > 55 || out.some((q) => V.distance(p, q.p) < 0.97 * (r + q.r))) continue;
        const d = hypot(p[0], p[1] * 1.12, p[2] * 1.21) + rand() * 9.1;
        if (d < cost) {
          next = { p, r };
          cost = d;
        }
      }
      if (next) out.push(next);
    }
    return out.map(({ p, r }, i) => ({
      p,
      r,
      i,
      near: p[2] > 3 && p[0] > -19,
      neighbors: out.filter((o) => o.p !== p && V.distance(o.p, p) < r + o.r + 5),
    }));
  }
  let nodes;
  function rosette() {
    return (nodes ??= centres());
  }
  function contact(p, neighbours) {
    let factor = 1;
    for (const q of neighbours) {
      const gap = V.distance(q.p, p) - q.r;
      if (gap < 5) factor *= 0.64 + 0.36 * clamp((gap + 1) / 6, 0, 1);
    }
    return max(0.45, factor);
  }
  function beta(b, node, low) {
    const { i, r, neighbors, p: center } = node;
    const rand = random(1031 + i * 719);
    const phase = rand() * tau,
      brightness = 0.86 + 0.21 * rand();
    const point = (angle, u) => {
      const d = sphere(sin(PI * (u - 0.5)), angle);
      const x = d[0],
        y = d[1],
        z = d[2];
      const bump =
        0.04 * sin(5.4 * x + 2.6 * y + phase) * cos(6.3 * z - 2.3 * y) +
        0.027 * sin(13.4 * y + 7.2 * x) * cos(9.7 * z - 4.4 * x + phase);
      return V.scale(d, r * (0.895 + bump));
    };
    b.patch(
      low ? 14 : 30,
      low ? 8 : 19,
      (u, v) => {
        const p = point(u * tau, v);
        const k = contact(plus(center, p), neighbors);
        return [p, K.beta, brightness * k, v];
      },
      true,
      3,
    );
    // Tangled short chains and tips break up the outer silhouette.
    const count = low ? 66 : 107;
    for (let j = 0; j < count; j++) {
      const axis = sphere(((j + 0.5) * 2) / count - 1, phase + j * 2.39996 + 0.26 * rand());
      const side = circle(axis)(rand() * tau);
      const m = rand() * 0.12;
      const p = V.scale(axis, r * (0.827 + m));
      const k = contact(plus(center, p), neighbors);
      const tone = k * brightness * (0.84 + 0.26 * rand());
      const bead = r * (0.069 + 0.061 * rand());
      M.ball(b, j % 5 === 0 ? K.linkTip : K.residue, p, bead, low ? 5 : 7, low ? 3 : 5, tone);
      if (!low && j % 2 === 0) {
        const a = plus(p, side, 1.52 * bead);
        const q = plus(plus(a, axis, -0.73 * bead), V.cross(side, axis), bead * 0.72);
        M.ball(b, K.residue, a, bead * 0.83, 6, 4, tone * 0.96);
        M.line(b, K.glucan, [p, lerp(p, a, 0.47), a, q], bead * 0.49, 5, tone, false);
      }
    }
  }
  // The ER and farther granules supply depth at the cytoplasmic scale.
  // They are not used in the diameter or carbohydrate calculations.
  function backdrop(low, small = false) {
    const rand = random(392);
    const b = M.builder();
    const scale = small ? 0.212 : 1;
    for (let i = 0; i < 8; i++) {
      const a = -2.7 + i * 1.04 + rand() * 0.39,
        d = i % 2 ? 1 : -1;
      const rail = each(low ? 31 : 55, (t) => {
        const x = (t - 0.5) * 430,
          y = (62 + (i % 4) * 27) * d + 15 * sin(t * 8 + i * 2) + 5.8 * cos(t * 18 - i * 4);
        return [
          scale * (x * cos(a) - y * sin(a)),
          scale * (x * sin(a) + y * cos(a)),
          scale * (-111 + 20 * sin(t * 11 + i) + 11 * cos(t * 6 + i)),
        ];
      });
      const radius = (t) => scale * (16 + 3.2 * sin(8 * t + i * 3) + 2 * cos(22 * t - 7 * i));
      M.line(b, K.cistern, rail, radius, low ? 9 : 18, 0.76 + (i % 3) * 0.08, true, 0.78);
      const rail2 = rail.map((p, k) =>
        offset(p, scale * 5 * cos(k * 0.25), scale * 4 * sin(k * 0.216), scale * 15),
      );
      M.line(b, K.reticulum, rail2, (t) => scale * (3 + 0.66 * cos(19 * t + i)), low ? 6 : 12, 0.72);
    }
    // A folded membrane curves under the cluster on its distal side.
    for (let j = 0; j < 3; j++) {
      const arc = each(low ? 24 : 52, (t) => {
        const a = 0.68 + 2.12 * t;
        const d = 62 + 17 * j + 6 * sin(6 * a + j);
        return [
          scale * (-18 + d * cos(a)),
          scale * (-114 + d * sin(a)),
          scale * (-84 + 8 * cos(7 * a + j) - j * 10),
        ];
      });
      M.line(
        b,
        K.cistern,
        arc,
        (t) => scale * (12 + 2 * sin(t * 16)),
        low ? 10 : 21,
        0.52 + j * 0.09,
        true,
        0.89,
      );
    }
    for (let i = 0; i < (low ? 465 : 1120); i++) {
      const z = -82 + rand() * 118;
      const d = direction(rand);
      const p = [d[0] * 106, d[1] * 92, z];
      if (size(p) < 64 || (z > 0 && hypot(p[0], p[1]) < 75)) continue;
      const r = scale * (0.21 + rand() ** 2 * 1.84);
      M.ball(
        b,
        i % 9 === 0 ? K.lipid : K.solute,
        V.scale(p, scale),
        [r, r * 0.87, r * 1.03],
        low ? 5 : 9,
        low ? 3 : 6,
        0.55 + rand() * 0.37,
      );
    }
    return b.finish();
  }
  function alpha(low) {
    const rear = backdrop(low);
    const spots = rosette().map((q) => {
      const b = M.builder();
      beta(b, q, low);
      return { ...q, mesh: b.finish() };
    });
    return { rear, spots };
  }

  // A reduced branch diagram in three dimensions. Represent a segment by
  // a helix with six residues per turn. The segments fan out from the
  // central protein. Attachment sites are illustrative, not atom coordinates.
  function tree() {
    const rand = random(255143);
    const branches = [];
    function strand(start, dir, level, n, phase, parent = null) {
      const a = rand() * tau;
      const sweep = circle(dir),
        lean = sweep(a);
      const path = [start];
      const part = { path, level, sites: [] };
      const h = 0.305 + 0.041 * rand();
      const gap = 0.24;
      for (let j = 1; j <= n; j++) {
        const t = j / n;
        const axis = plus(plus(start, dir, j * gap), lean, t * t * (0.44 + 0.35 * sin(a)));
        const origin = plus(axis, sweep(phase), -h * (1 - t));
        path.push(plus(origin, sweep(phase + (j * tau) / 6.23), h));
      }
      const mid = path[Math.floor(n / 2)];
      // When a branch is removed, remove all its children. Keep the main
      // chains in view so the remaining branches stay attached to the core.
      part.front = !!parent?.front || (level >= 2 && mid[2] > 0.31 * size(mid));
      part.parent = parent ? branches.indexOf(parent) : -1;
      branches.push(part);
      if (level >= 3) return;
      const count = level === 0 ? 5 : level === 1 ? 3 : 2;
      for (let m = 0; m < count; m++) {
        const at = 3 + Math.floor(((n - 5) * (m + rand() * 0.45)) / count);
        const vertex = path[at];
        const outward = unit(vertex);
        const angle = (tau * m) / count + a + 0.33 * rand();
        const radial = turn(outward, (level === 0 ? 1.14 : 0.83) + 0.42 * rand(), angle);
        const child = unit(plus(radial, dir, 0.09));
        const length = min(Math.floor((11.35 - size(vertex)) / 0.225), Math.floor(10 + rand() * 9));
        if (length < 6) continue;
        part.sites.push(at);
        strand(vertex, child, level + 1, length, phase + (at * tau) / 6.23 + 1.1, part);
      }
    }
    for (let i = 0; i < 4; i++) {
      const axis = sphere(i % 2 ? 0.51 : -0.51, 0.82 + PI * 0.5 * i);
      strand(V.scale(axis, 1.36), axis, 0, 24, tau * rand());
    }
    return branches;
  }
  let network;
  function chains() {
    return (network ??= tree());
  }
  function molecule(low) {
    const b = M.builder();
    const rand = random(912);
    for (const d of [-1, 1]) {
      const pos = [0.63 * d, 0.87 * d, -0.33 * d];
      M.ball(b, K.glycogenin, pos, [1.88, 1.73, 2.04], low ? 12 : 22, low ? 9 : 16, 0.88);
      for (let j = 0; j < (low ? 104 : 207); j++) {
        const axis = sphere(2 * rand() - 1, tau * rand());
        const p = plus(pos, axis, 1.53 + 0.46 * rand());
        M.ball(b, K.glycogenin, p, 0.21 + rand() * 0.42, low ? 6 : 9, low ? 4 : 6, 0.84 + 0.31 * rand());
      }
    }
    const front = M.builder(),
      back = M.builder();
    for (const { level, path, sites, front: occluding } of chains()) {
      const target = occluding ? front : back;
      M.line(target, K.glucan, path, 0.145, low ? 5 : 8, 0.72 + 0.048 * level, true);
      for (let j = 1; j < path.length; j++) {
        const branch = sites.includes(j),
          tip = j === path.length - 1;
        const p = path[j],
          tone = 0.75 + level * 0.066 + 0.12 * rand();
        const size = branch ? 0.337 : tip ? 0.302 : 0.254;
        const kind = branch ? K.fork : tip ? K.linkTip : K.residue;
        M.ball(target, kind, p, size, low ? 5 : 8, low ? 3 : 6, tone);
      }
    }
    return { core: b.finish(), rear: backdrop(low, true), front: front.finish(), back: back.finish() };
  }

  // Position relative to a fully packed rosette. The exploded view
  // displaces beta subunits without changing their size.
  const place = (node, spread) => V.scale(node.p, spread ? 1.38 : 1);
  function layers(store, view, c, low) {
    const tone = 1 + (c.glycoTone || 0);
    if (view.mode === 'chain') {
      const d = (store.chain ??= molecule(low));
      const all = [draw(d.rear), draw(d.core), draw(d.back, tone)];
      if (!c.section) all.push(draw(d.front, tone));
      return all;
    }
    const d = (store.glycogen ??= alpha(low));
    const all = [draw(d.rear)];
    for (const q of d.spots) {
      if (c.section && q.near) continue;
      const item = draw(q.mesh, tone);
      item.pose.center = place(q, c.spread);
      all.push(item);
    }
    return all;
  }

  function labels(cam, c, t, add) {
    // Attach labels to visible surfaces in projection, even when turned.
    const near = (items, goal) => {
      let chosen = null,
        distance = Infinity;
      for (const p of items) {
        const [x, y, z] = cam.project(p);
        const weight = hypot(x - cam.w * goal[0], y - cam.h * goal[1]) - z * cam.scale * 0.55;
        if (weight < distance) {
          distance = weight;
          chosen = p;
        }
      }
      return chosen;
    };
    if (cam.mode === 'chain') {
      const strands = chains().filter(({ front }) => !c.section || !front);
      const branches = strands.flatMap((s) => s.sites.map((j) => s.path[j]));
      const tips = strands.map((s) => s.path.at(-1));
      const straight = strands.flatMap((s) => s.path.slice(1, -1).filter((_, j) => !s.sites.includes(j + 1)));
      if (c.section) add([0, 0, 2.08], t('글리코게닌', 'Glycogenin'), '#81e8d6', -1);
      add(near(branches, [0.67, 0.32]), t('α-1,6 가지', 'α-1,6 branch'), '#ff9f8a', 1);
      add(near(straight, [0.32, 0.27]), t('α-1,4 사슬', 'α-1,4 chain'), '#ffdc9e', -1);
      add(near(tips, [0.66, 0.74]), t('비환원 말단', 'Nonreducing end'), '#fff5c6', 1);
    } else {
      const centers = rosette()
        .filter((q) => !c.section || !q.near)
        .map((q) => place(q, c.spread));
      const p = near(centers, [0.7, 0.35]);
      add(plus(p, cam.front, 9), t('β 입자 · 약 20 nm', 'β particle · ~20 nm'), '#ffe5ae', 1);
      if (!c.spread)
        add(near(centers, [0.29, 0.62]), t('α 입자 · 약 100 nm', 'α particle · ~100 nm'), '#ffe5ae', -1);
    }
  }
  S.GlycogenMesh = Object.freeze({ layers, labels, rosette, chains });
})(globalThis.HWMStudio);
