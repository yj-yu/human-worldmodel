/* True oblique cuts of selected BodyParts3D parts. Every surface is
 * clipped before projection. Tissue shading, cuff and rim accents are
 * illustrative. In particular no lumen or wall thickness is inferred. */
(function (S) {
  'use strict';
  const { forSide } = S.CooldownArm,
    V = S.Math.Vec3,
    M = S.MicroMesh;
  const K = {
    skin: 11,
    soft: 12,
    edge: 13,
    cortex: 14,
    bone: 15,
    vein: 16,
    blue: 17,
    outer: 18,
    inner: 19,
    seam: 20,
    triceps: 22,
    medial: 23,
    biceps: 24,
    brachialis: 25,
    fascia: 26,
    artery: 0,
    scarlet: 27,
  };
  const color = {
    0: 0xc71429,
    11: 0xedab91,
    12: 0xe8a84c,
    13: 0xf8c5a5,
    14: 0xffedd1,
    15: 0xe9c498,
    16: 0x37528c,
    17: 0x719fc7,
    18: 0x265267,
    19: 0x1b3347,
    20: 0x41dbc4,
    22: 0xa23645,
    23: 0xb04c48,
    24: 0xb43e42,
    25: 0x95313e,
    26: 0xf6b98f,
    27: 0xf86a5d,
  };
  const colors = Object.fromEntries(
    Object.entries(color).map(([k, v]) => [k, [v >> 16, (v >> 8) & 255, v & 255]]),
  );
  function role(id) {
    switch (id) {
      case 1781:
        return [0, K.skin, K.edge];
      case 69:
      case 32:
        return [2, K.bone, K.cortex];
      case 213:
      case 178:
        return [4, K.artery, K.scarlet];
      case 2053:
      case 2054:
      case 2081:
      case 2036:
      case 2037:
      case 2068:
        return [3, K.vein, K.blue];
      case 1943:
      case 1944:
        return [1, K.triceps, K.fascia];
      case 1939:
      case 1945:
      case 1940:
      case 1946:
        return [1, K.medial, K.fascia];
      case 1941:
      case 1947:
      case 1942:
      case 1948:
        return [1, K.biceps, K.fascia];
      default:
        return [1, K.brachialis, K.fascia];
    }
  }
  function above(a, b, c) {
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  }
  function triangles(p) {
    const left = p.map((_, i) => i),
      out = [];
    while (left.length > 2) {
      let found = false;
      for (let i = 0, n = left.length; i < n; i++) {
        const a = left[(i + n - 1) % n],
          b = left[i],
          c = left[(i + 1) % n];
        const cross = above(p[a], p[b], p[c]);
        if (cross < -1e-9) continue;
        if (cross > 1e-9) {
          if (
            left.some(
              (j) =>
                j !== a &&
                j !== b &&
                j !== c &&
                above(p[a], p[b], p[j]) >= 0 &&
                above(p[b], p[c], p[j]) >= 0 &&
                above(p[c], p[a], p[j]) >= 0,
            )
          )
            continue;
          out.push(a, b, c);
        }
        left.splice(i, 1);
        found = true;
        break;
      }
      if (!found) throw Error('Invalid arm boundary');
    }
    return out;
  }
  function trim(q, h, side) {
    const out = [];
    for (let i = 0; i < q.length; i++) {
      const a = q[i],
        b = q[(i + 1) % q.length];
      const include = (a[1] - h) * side >= 0;
      if (include) out.push(a);
      if (include === (b[1] - h) * side >= 0) continue;
      const t = (h - a[1]) / (b[1] - a[1]);
      out.push(a.map((v, j) => v + (b[j] - v) * t));
    }
    return out;
  }
  // Keep the side walls of a 22 mm slab. Skin also includes the torso
  // so label the connected components of the surviving skin triangles.
  function walls(A, item, h) {
    const part = item.part,
      layer = S.Body.anatomy().layers[part.layer];
    const xyz = A.table(layer),
      faces = layer.indices;
    const polygons = [],
      join = new Map();
    function root(i) {
      let a = i;
      while (join.has(a)) a = join.get(a);
      if (i !== a) join.set(i, a);
      return a;
    }
    function link(i, j) {
      const a = root(i),
        b = root(j);
      if (a !== b) join.set(b, a);
    }
    const v = (i) => [xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]];
    for (let i = part.layerStart, stop = i + 3 * part.m; i < stop; i += 3) {
      const a = faces[i],
        b = faces[i + 1],
        c = faces[i + 2];
      const t = xyz[3 * a + 1],
        u = xyz[3 * b + 1],
        w = xyz[3 * c + 1];
      if (Math.max(t, u, w) < h - 22 || Math.min(t, u, w) > h) continue;
      const pts = trim(trim([v(a), v(b), v(c)], h, -1), h - 22, 1);
      if (pts.length < 3) continue;
      if (part.id === 1781) {
        // Join only at vertices or edges within the slab. A shared vertex
        // beyond the clipping plane can belong to the proximal skin bridge.
        const q = [a, b, c].filter((j) => xyz[j * 3 + 1] >= h - 22 && xyz[j * 3 + 1] <= h);
        if (q.length) for (const j of q) link(q[0], j);
      }
      polygons.push({ pts, a, b, c });
    }
    if (part.id !== 1781) return polygons;
    const good = new Set();
    for (const { pts, a, b, c } of polygons)
      if (pts.some((v) => v[0] < -20)) {
        for (const j of [a, b, c]) if (xyz[3 * j + 1] >= h - 22 && xyz[3 * j + 1] <= h) good.add(root(j));
      }
    return polygons.filter(
      ({ pts, a, b, c }) =>
        [a, b, c].some((j) => good.has(root(j))) ||
        pts.every((p) => Math.hypot(p[0], p[2]) < 75 && p[0] < 33),
    );
  }
  function clipped(A, id, h, item) {
    const [stage, surface, edge] = role(id);
    const pos = [],
      normals = [],
      values = [],
      indices = [],
      trimLines = M.builder();
    const plane = 0.16 * stage;
    const vertex = (p, n, k) => {
      pos.push(...p);
      normals.push(...n);
      values.push(k, id / 2100, 0);
    };
    for (const { pts } of walls(A, item, h)) {
      const a = pts[0];
      for (let i = 1; i < pts.length - 1; i++) {
        const p = [a, pts[i], pts[i + 1]].map((q) => [q[0], q[2], q[1] - h]);
        const face = V.cross(V.sub(p[1], p[0]), V.sub(p[2], p[0]));
        if (Math.hypot(...face) < 1e-8) continue;
        const n = V.normalize(face);
        for (const q of p) {
          indices.push(pos.length / 3);
          vertex(q, n, surface);
        }
      }
    }
    item.rings.forEach((ring, j) => {
      const n = pos.length / 3;
      const z = plane + j * 0.074;
      for (const p of ring) vertex([...p, z], [0, 0, 1], j === 1 && id === 1781 ? K.soft : surface);
      indices.push(...triangles(ring).map((i) => i + n));
      const line = [...ring, ring[0]].map((v) => [...v, z + 0.045]);
      M.line(
        trimLines,
        edge,
        line,
        id === A.ids.bone ? 0.64 : stage === 1 ? 0.235 : stage === 0 ? 0.34 : 0.212,
        8,
        1,
        false,
      );
    });
    return [
      {
        positions: new Float32Array(pos),
        normals: new Float32Array(normals),
        values: new Float32Array(values),
        indices: new Uint32Array(indices),
      },
      trimLines.finish(),
    ];
  }
  function cuff(A, h) {
    const m = M.builder();
    const bands = [
      [2, 0],
      [2, -20, K.inner],
      [6, -20, K.inner],
      [6, 0, K.outer],
      [5.25, 0, K.seam],
      [3.4, 0, K.outer],
      [2, 0, K.inner],
    ];
    for (let i = 1; i < bands.length; i++) {
      const [r, z, k] = bands[i],
        last = bands[i - 1];
      m.patch(
        120,
        Math.abs(z - last[1]) > 3 ? 10 : 1,
        (u, v) => {
          const pos = z * v + last[1] * (1 - v);
          const [x, , y] = A.wrap(u, h + pos, r * v + last[0] * (1 - v));
          return [[x, y, pos], k];
        },
        true,
      );
    }
    return m.finish();
  }
  function compile(h, side = -1) {
    const A = forSide(side);
    const { byId } = A.section(h);
    const layers = [{ id: -1, mesh: cuff(A, h), level: -0.1 }];
    for (const id of A.parts) {
      const meshes = clipped(A, id, h, byId[id]);
      for (const mesh of meshes) layers.push({ id, mesh, level: role(id)[0] });
    }
    return layers;
  }
  function lift(id, separation) {
    return (role(id)[0] - 2) * separation * 12;
  }
  function anchor(h, id, gap, side = -1) {
    const A = forSide(side);
    const item = A.section(h).byId[id];
    return [...item.center, lift(id, gap) + 0.16 * role(id)[0]];
  }
  function layers(store, view, clock) {
    const models = (store[[view.side, view.h]] ??= compile(view.h, view.side));
    return models.map(({ id, mesh, level }) => {
      const pulse = role(id)[0] === 4;
      const pose = {
        ...M.identity,
        marked: view.focus === id,
        center: [0, 0, (level - 2) * view.gap * 12],
        tint: pulse ? 0.67 + 0.66 * S.Body.wave(clock.beat) : 1,
      };
      return { pose, mesh, fixed: !pulse };
    });
  }
  // The cap texture represents the material family. The reference atlas
  // supplies surface boundaries only, with no measured fibre or bone texture.
  const fragment = (noise) => `#version 300 es
precision highp float;
precision highp int;
in vec3 dir;
in vec3 point;
in vec2 uv;
flat in int kind;
uniform float tint;
uniform bool marked;
out vec4 color;
${noise}
vec3 pigment(int k){
    ${Object.entries(colors)
      .map(
        ([k, rgb]) => 'if(k==' + k + ')return vec3(' + rgb.map((x) => (x / 255).toFixed(5)).join(',') + ');',
      )
      .join('\n')}
    return vec3(.7);
}
float membrane(vec2 p) {
 vec2 id=floor(p),v=fract(p);
 float a=5.,b=5.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
   vec2 o=vec2(i,j);
   vec3 s=vec3(id+o,9.);
   vec2 d=o+.15+.7*vec2(hash(s),hash(s.yzx+29.))-v;
   float u=dot(d,d);
   b=min(b,max(a,u));a=min(a,u);
 }
 return sqrt(b)-sqrt(a);
}
void main(){
 vec3 p=point, n=normalize(dir);
 if(n.z<0.)n=-n;
 vec3 base=pigment(kind);
 float grain=field(p*3.15);
 float fine=field(p*9.45+.9*grain);
 float large=field(p*.265);
 float gloss=.22;
 float relief=(grain-.5)*.32+(fine-.5)*.24;
 float wet=.31;
 if(kind==12){
    float wall=membrane(.44*p.xy+vec2(.15*large,.11*grain));
    base=mix(base*vec3(.89,.62,.7),vec3(1.,.81,.42),smoothstep(.04,.28,wall)*(.7+.3*grain));
    base=mix(base,vec3(1.,.86,.71),.53*(1.-smoothstep(.01,.055,wall)));
    base+=.15*(fine-.4);
    relief+=.37*smoothstep(0.,.14,wall);
    wet=.62;
 }else if(kind>=22&&kind<=25){
    vec2 r=p.xy+vec2(.52*field(p*.45),.74*field(p.zxy*.32));
    float pocket=membrane(.18*r);
    float angle=uv.x*25.;
    vec2 u=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*r;
    float fibre=field(vec3(u*vec2(1.36,4.5),p.z*.08));
    base*=.78+large*.31+fibre*.24+fine*.27;
    base=mix(base,vec3(.96,.65,.52),.33*(1.-smoothstep(.0,.045,pocket)));
    base=mix(base,vec3(.96,.85,.76),.24*(1.-smoothstep(.031,.05,abs(grain-.52)))*(.12+large));
    relief+=.22*fibre+.17*smoothstep(0.,.12,pocket);
    wet=.67;
 }else if(kind==15){
    float pore=field(p*.79+.7*grain);
    base=mix(vec3(.45,.17,.124),base,smoothstep(.19,.68,pore));
    base+=.19*(fine-.5);
    relief+=.5*pore;
 }else if(kind==11){
    base=mix(vec3(.73,.4,.34),base,.32+.61*large);
    base+=.09*(grain-.5);
    wet=.36;
 }else if(kind==0||kind==16){
    base*=.64+.35*large+.12*fine;
    wet=.87;
    if(kind==0)base*=.64+.39*tint;
    relief*=.13;
    gloss=.62;
 }else if(kind==18||kind==19||kind==20){
    float weave=.25*(sin(point.x*8.)*cos(point.y*10.)+sin(point.z*18.));
    base*=.89+.27*grain+.41*weave;
    relief+=.3*weave;
    wet=.09;
 }else{
    base+=.084*(large-.5)+.105*(grain-.5);wet=.47;
 }
 vec2 slope=vec2(dFdx(relief),dFdy(relief));
 vec3 normal=normalize(n+vec3(-.48*slope,0.));
 vec3 l=normalize(vec3(-.56,.78,.83));
 vec3 r=normalize(vec3(.81,-.12,.39));
 vec3 view=vec3(0.,0.,1.);
 float light=clamp(.32+.68*dot(normal,l),0.,1.);
 float strip=pow(max(0.,dot(normal,normalize(l+view))),85.);
 float side=pow(max(0.,dot(normal,normalize(r+view))),29.);
 vec3 c=base*(vec3(.275,.213,.24)+vec3(.978,.853,.768)*light+vec3(.134,.175,.227)*max(0.,dot(r,normal)));
 c+=wet*(gloss*strip*vec3(1.,.97,.85)+.34*side*vec3(.67,.91,1.));
 c+=vec3(.13,.23,.29)*pow(1.-clamp(normal.z,0.,1.),2.);
 if(kind==0)c+=vec3(.155,.024,.045)*max(0.,tint-.55);
 if(marked)c+=vec3(.075,.13,.147);
 color=vec4(c,1.);
}`;
  const views = { arm: [[-5, -10, -6], 142, 141, 163, -0.46, 0.37] };
  function framing({ h, gap, focus, side }) {
    if (focus) return [anchor(h, focus, gap, side), 42, 47, 163, 0];
    return [[-5, -10, -7 - 4 * gap], 142 + gap * 19, 139 + gap * 18, 163, 0];
  }
  const api = S.MicroRender.configure({
    views,
    framing,
    color: (k) => colors[k],
    fragment,
    layers,
    cacheStatic: true,
    sharp: ['arm'],
  });
  S.CooldownCut = Object.freeze({ ...api, compile, anchor, triangles, layers });
})(globalThis.HWMStudio);
