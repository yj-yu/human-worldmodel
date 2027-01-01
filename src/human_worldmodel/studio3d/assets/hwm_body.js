/* Whole-body, layered reference anatomy for the state viewer.
 * The projection is orthographic. Tissue surfaces, picking and callouts share
 * one transform. Motion is illustrative, with rates supplied by Dynamics.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const keys = ['skin', 'muscles', 'skeleton', 'nervous', 'organs', 'lungs', 'heart', 'blood'];
  const metrics = ['sweat', 'oxygen', 'energy', 'pressure', 'glucose', 'breaths', 'hr', 'flow'];
  const colors = ['#7ad7fa', '#f68e7a', '#ead8b6', '#f8c360', '#ec9565', '#79dcd9', '#ff6376', '#759eff'];
  const presets = {
    state: [0.55, 0.99, 0.97, 0.95, 1, 0.92, 1, 0.91],
    surface: [0.96, 0.41, 0.11, 0.88, 0, 0, 0, 0],
    deep: [0.2, 0.02, 0.18, 1, 1, 0.82, 1, 0.56],
    circulation: [0.2, 0.05, 0.18, 0.09, 0.1, 0.12, 1, 1],
    skeleton: [0.16, 0, 1, 0, 0, 0, 0, 0],
    muscle: [0.08, 1, 0.78, 0.12, 0.18, 0.22, 0.25, 0.25],
    digest: [0.092, 0.045, 0.12, 0.03, 1, 0.056, 0.09, 0.3],
    chest: [0.13, 0.94, 0.23, 0.035, 0.045, 0.84, 1, 0.13],
    tract: [0.112, 0.032, 0.136, 0.028, 1, 0.04, 0.042, 0.064],
  };
  const center = 0.86;
  const clip = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  function layerId(group) {
    // Only external ears from the original 'sensory' group are in this
    // mesh set. Keep them visible when the nervous layer is disabled.
    if (group === 'sensory') return 0;
    if (group.startsWith('lung-') || ['bronchi', 'airway'].includes(group)) return 5;
    if (['coronary', 'cardiac vein', 'heart'].includes(group)) return 6;
    const family = S.AtlasRenderer.refGroups[group]?.[0];
    return family === 'vasculature' ? 7 : keys.indexOf(family);
  }
  // Palette and surface type. The same data also feed the software path.
  function finish(group, name, idx) {
    const mat = S.AtlasRenderer.refGroups[group];
    let color = mat?.[1] || '#edbc95',
      type = 0;
    switch (idx) {
      case 0:
        color = '#5a9fac';
        type = 1;
        break;
      case 1:
        color = ['pectorals', 'quadriceps', 'deltoids'].includes(group) ? '#bd4942' : '#a43e3b';
        type = 2;
        break;
      case 2:
        color =
          group === 'tendon'
            ? '#c7b8a7'
            : group === 'discs'
              ? '#91b3b8'
              : name.includes('cartilage')
                ? '#bad4d4'
                : '#efe0c4';
        type = /(nasal|alar) cartilage/.test(name) ? 10 : 3;
        break;
      case 3:
        color = group === 'nerves' ? '#ffe18b' : '#ed9f78';
        type = 4;
        // Keep the iris opening. The lens behind it reads as a dark pupil.
        if (group === 'eyeball') {
          type = 9;
          color = name.includes('sclera') ? '#adced1' : name.includes('iris') ? '#277383' : '#071724';
        }
        break;
      case 4:
        type = 5;
        if (group === 'liver') color = '#862d36';
        if (group === 'digestive') {
          color = /colon|rectum|caecum|cecum/.test(name)
            ? '#ab5c4e'
            : /stomach|gastric/.test(name)
              ? '#e58875'
              : /pancrea/.test(name)
                ? '#e8af65'
                : '#d88c6f';
        }
        if (group === 'kidney') color = '#c8493e';
        break;
      case 5:
        color = group.startsWith('lung-')
          ? group.endsWith('lower')
            ? '#a55161'
            : group.endsWith('middle')
              ? '#c4676b'
              : '#d6756d'
          : '#f6c9a2';
        type = group.startsWith('lung-') ? 6 : 3;
        break;
      case 6:
        color = group === 'heart' ? '#a33239' : group === 'coronary' ? '#f59067' : '#6b8cd7';
        type = 7;
        break;
      case 7:
        color =
          /veins?|caval|pulmonary arteries|^pulmonary$/.test(group) && !group.startsWith('pulmonary ve')
            ? '#307aca'
            : group === 'portal'
              ? '#49c4bc'
              : '#f04036';
        type = 8;
        break;
    }
    return { rgb: [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255), type };
  }
  // Estimate each muscle's long axis from its own vertices for anisotropic
  // highlights. These are procedural fibres, not measured fascicle paths.
  function fiberAxis(part, p) {
    let a = 0,
      b = 0,
      c = 0,
      d = 0,
      e = 0,
      f = 0;
    const [cx, cy, cz] = part.bounds.center;
    for (let i = part.vertex * 3; i < (part.vertex + part.n) * 3; i += 3) {
      const x = p[i] - cx,
        y = p[i + 1] - cy,
        z = p[i + 2] - cz;
      a += x * x;
      b += x * y;
      c += x * z;
      d += y * y;
      e += y * z;
      f += z * z;
    }
    let x = 0.13,
      y = 1,
      z = 0.27;
    for (let k = 0; k < 9; k++) {
      const nx = x * a + y * b + z * c,
        ny = x * b + y * d + z * e,
        nz = x * c + y * e + z * f;
      const scale = 1 / (Math.hypot(nx, ny, nz) || 1);
      x = nx * scale;
      y = ny * scale;
      z = nz * scale;
    }
    return [x, y, z];
  }
  // Stable face order within each draw range keeps picking, section caps
  // and CPU/GPU overlays identical. Packed IDs occupy the low 12 bits of
  // the first corner's part value. Classify each ID once, then place each
  // triangle directly in its final Uint32 buffer, including replacement
  // tissue after the source faces of its group. A negative group omits it.
  function groupFaces(layer, group, count, additions = []) {
    const v = layer.vertices, f = layer.indices;
    const limits = new Uint32Array(count + 1);
    for (let i = 0; i < f.length; i += 3) {
      const bin = group[v[12 * f[i] + 10] & 4095];
      if (bin >= 0) limits[bin + 1] += 3;
    }
    for (const row of additions) limits[row.group + 1] += row.indices.length;
    for (let i = 1; i <= count; i++) limits[i] += limits[i - 1];
    const indices = new Uint32Array(limits[count]);
    const cursor = limits.slice();
    for (let i = 0; i < f.length; i += 3) {
      const bin = group[v[12 * f[i] + 10] & 4095];
      if (bin < 0) continue;
      const j = cursor[bin];
      indices[j] = f[i];
      indices[j + 1] = f[i + 1];
      indices[j + 2] = f[i + 2];
      cursor[bin] = j + 3;
    }
    for (const row of additions) {
      let j = cursor[row.group];
      for (let i = 0; i < row.indices.length; i++) indices[j++] = row.offset + row.indices[i];
      cursor[row.group] = j;
    }
    return { indices, limits };
  }
  let source, quick;
  function anatomy(coarse = false) {
    if (coarse ? quick : source) return coarse ? quick : source;
    const master = coarse ? anatomy() : null;
    const { groups, parts } = coarse ? S.AtlasRenderer.decodeAtlas(true) : S.AtlasRenderer.decodeWorld();
    const layers = keys.map(() => ({ batches: [], count: 0, triangles: 0 }));
    const byId = [],
      ranges = new Map();
    for (const batch of groups.values()) {
      const idx = layerId(batch.group);
      if (idx < 0) throw Error('Missing surface group: ' + batch.group);
      if (master && (idx === 5 || !batch.parts.some((p) => master.byId[p.id]))) continue;
      const layer = layers[idx];
      layer.batches.push(batch);
      layer.count += batch.count;
      layer.triangles += batch.triangles;
      for (const part of batch.parts) {
        part.layer = idx;
        byId[part.id] = part;
        ranges.set(part.key, part);
        part.finish = finish(batch.group, part.name.toLowerCase(), idx);
      }
    }
    // The compact stream omits small structures. Append only those
    // missing from it, in bind space, so picking, breathing and skinning
    // still see a single contiguous run for every reference part.
    if (master) {
      for (const part of master.parts) {
        if (part.layer === 5 || byId[part.id]) continue;
        const dst = layers[part.layer];
        (dst.missing ??= []).push(part);
        dst.count += part.n;
        dst.triangles += part.m;
      }
    }
    for (const layer of layers) {
      const vertices = new Float32Array(layer.count * 12);
      const indices = new Uint32Array(layer.triangles * 3);
      let first = 0,
        head = 0;
      for (const batch of layer.batches) {
        const { positions, normals, uvs, indices: faces } = batch.geometry;
        for (const part of batch.parts) {
          const { rgb, type } = part.finish;
          // For vessels the first channel is an arterial flag. It follows
          // the vascular tree, including the deoxygenated pulmonary artery.
          const arterial = type === 8 && /arteries|^aortic$|^pulmonary$/.test(part.group);
          const axis = type === 2 ? fiberAxis(part, positions) : [Number(arterial), 1, 0];
          const rgb8 = rgb.map((x) => Math.round(255 * x));
          const packed = rgb8[0] * 65536 + rgb8[1] * 256 + rgb8[2];
          for (let i = part.vertex; i < part.vertex + part.n; i++) {
            const j = (first + i) * 12;
            for (let k = 0; k < 3; k++) {
              vertices[j + k] = positions[i * 3 + k];
              vertices[j + 3 + k] = normals[i * 3 + k];
              vertices[j + 6 + k] = axis[k];
            }
            vertices[j + 9] = packed;
            vertices[j + 10] = part.id + type * 4096;
            vertices[j + 11] = uvs[i * 2 + 1];
          }
        }
        for (const part of batch.parts) {
          if (master && !master.byId[part.id]) continue;
          // The section map traverses each full-resolution part separately.
          if (!master) {
            part.layerVertex = first + part.vertex;
            part.layerStart = head;
          }
          for (let i = part.start; i < part.start + 3 * part.m; i++) indices[head++] = first + faces[i];
        }
        first += batch.count;
      }
      if (layer.missing) {
        for (const part of layer.missing) {
          const src = master.layers[part.layer];
          const start = part.layerVertex;
          vertices.set(src.vertices.subarray(start * 12, (start + part.n) * 12), first * 12);
          const end = part.layerStart + 3 * part.m;
          for (let k = part.layerStart; k < end; ++k) indices[head++] = first + src.indices[k] - start;
          first += part.n;
        }
        delete layer.missing;
      }
      layer.batches = null;
      layer.vertices = vertices;
      layer.indices = indices.subarray(0, head);
    }
    if (master) {
      layers[5] = master.layers[5];
      quick = { layers };
      return quick;
    }
    source = { layers, parts, byId, ranges };
    return source;
  }

  // A few independent muscles intersect the reference skin at the neck
  // and knees. Put the skin first in an opaque, uncut surface view only.
  // At an open eyelid the nearest skin can be behind the eye.
  function outerSkin(s, levels = s.levels) {
    return levels[0] >= 0.8 && !(s.plane[0] || s.plane[1] || s.plane[2]);
  }
  function initialView() {
    return { yaw: 0.115, pitch: 0, zoom: 1, x: 0, y: 0 };
  }
  // A reclined table needs roll as well as yaw and pitch. Columns are the
  // anatomical axes in camera coordinates. Lighting, picking and clipping
  // all use the transpose as the inverse, so reject scale and reflections.
  function cameraBasis(basis) {
    if (basis.length !== 9 || !basis.every(Number.isFinite)) throw RangeError('camera basis');
    const [a,b,c,d,e,f,g,h,i]=basis;
    const errors = [a*a+b*b+c*c-1, d*d+e*e+f*f-1, a*d+b*e+c*f, b*f-c*e-g, c*d-a*f-h, a*e-b*d-i];
    if (errors.some(v => !(Math.abs(v) < 1e-6))) throw RangeError('camera rotation');
    return basis;
  }
  function frame(view, width, height) {
    const { yaw, pitch, x, y, zoom } = view;
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch);
    const m = view.basis ? cameraBasis(view.basis) : [c, s * sp, s * cp, 0, cp, -sp, -s, c * sp, c * cp];
    const scale = Math.min(width / 0.795, height / 1.825) * zoom;
    const sx = (2 * scale) / width,
      sy = (2 * scale) / height;
    function project(p) {
      const a = p[0],
        b = p[1] - center,
        d = p[2];
      return [
        width / 2 + (a * m[0] + b * m[3] + d * m[6] + x) * scale,
        height / 2 - (a * m[1] + b * m[4] + d * m[7] + y) * scale,
        a * m[2] + b * m[5] + d * m[8],
      ];
    }
    return { m, scale, sx, sy, project, x, y, width, height };
  }
  // Rebuild a camera at a CSS point. Its centre ray is the original ray
  // through that point, even after pan, orbit or a portrait resize.
  function detailView(view, width, height, x, y, size, power) {
    const s = frame(view, width, height).scale;
    return {
      ...view,
      x: view.x - (x - width / 2) / s,
      y: view.y + (y - height / 2) / s,
      zoom: (s * power) / frame({ ...view, zoom: 1 }, size, size).scale,
    };
  }
  // A change between hidden and visible needs a new depth buffer. A change
  // in opacity alone can reuse the cached geometry. Keep skin as a landmark.
  function layerMask(s) {
    if (s.sharedMask != null) return s.sharedMask;
    // Isolated heart planes have no skin, reveal map or pose landmarks.
    if (s.heart && !s.layerSplit) return 1 << 6;
    const base = visibleLayers(s.levels);
    return s.layerSplit ? base | visibleLayers(s.layerSplit.levels) : base;
  }
  // Pixel-centre test shared by the two compositors, picking and the
  // moving preview. A positive ID isolates the near (left/top) pane.
  function splitBounds(split, w, h) {
    const column = split?.axis === 'x' ? Math.ceil(w * split.at - 0.5) : w;
    const row = split?.axis === 'y' ? Math.ceil(h * split.at - 0.5) : h;
    return [split?.only || 0, column, row];
  }
  function visibleLayers(levels) {
    return levels.reduce((mask, v, i) => (v ? mask | (1 << i) : mask), 1);
  }
  // Atlas faces are grouped by part. Build this index from the actual
  // surface after the diaphragm prefix was moved by Thorax. The full and
  // preview meshes use different offsets but retain the same part IDs.
  const regions = new WeakMap();
  function partRanges(layer) {
    const { indices, vertices } = layer;
    let ranges = regions.get(indices);
    if (!ranges) {
      ranges = new Map();
      for (let first = 0; first < indices.length;) {
        const id = vertices[12 * indices[first] + 10] & 4095;
        let end = first + 3;
        while (end < indices.length && (vertices[12 * indices[end] + 10] & 4095) === id) end += 3;
        ranges.set(id, [first, end - first]);
        first = end;
      }
      regions.set(indices, ranges);
    }
    return ranges;
  }
  // Remove occluding surfaces before the shared layer's depth test.
  // Resolve IDs in the current stream, including reduced-detail geometry.
  function surfaceSpans(layer, ids) {
    const ranges = partRanges(layer);
    return ids.map(id => ranges.get(id)).filter(Boolean);
  }
  function surfaceSubset(layer, ids) {
    const spans = surfaceSpans(layer, ids);
    const count = spans.reduce((n, span) => n + span[1], 0);
    const indices = new Uint32Array(count);
    let cursor = 0;
    for (const [start, size] of spans) {
      indices.set(layer.indices.subarray(start, start + size), cursor);
      cursor += size;
    }
    return { ...layer, bindSource: layer.bindSource || layer, indices, triangles: count / 3 };
  }
  function wave(cycle) {
    // Use the same normalized CMR trace as the chamber viewer. The whole-
    // body exterior displacement remains illustrative. Standalone geometry
    // tests and asset tools can load the body without the reference pack.
    if (S.Ventricle) return S.Ventricle.wave(cycle);
    const t = cycle - Math.floor(cycle);
    return t < 0.31
      ? 0.5 - 0.5 * Math.cos((Math.PI * t) / 0.31)
      : 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, (t - 0.31) / 0.57));
  }
  function expiration(cycle, tidal) {
    const t = cycle - Math.floor(cycle);
    const phase =
      t < 0.41
        ? 0.5 + 0.5 * Math.cos((Math.PI * t) / 0.41)
        : 0.5 - 0.5 * Math.cos((Math.PI * (t - 0.41)) / 0.59);
    // The full-body lobes have clearance only over [0, 1]. Encode depth
    // monotonically within that envelope. This motion is not volumetry.
    return tidal == null ? phase : 1 - (1 - phase) * Math.sqrt(clip(tidal / 2500, 0, 1));
  }

  // The body viewer and apartment project the same anchored displacement.
  const motionGLSL = `      if(kind==7.){
        vec3 d=p-vec3(.012,1.338,.025);
        float apex=smoothstep(.0,.092,-d.y);
        float pump=uMotion.x;
        float twist=pump*(.18*apex-.045);
        mat2 rot=mat2(cos(twist),sin(twist),-sin(twist),cos(twist));
        d.xz=rot*d.xz*(1.-pump*(.044+.06*apex));
        d.y*=1.-.107*pump;
        p=d+vec3(.012,1.338,.025);
        n.xz=rot*n.xz;
      } else if(kind==6.){
        // Identical to chest_at() in tools/atlas/build_world.py.
        float t=uMotion.y;
        p.x*=1.-.025*t;
        p.y+=.042*t*max(1.44-p.y,0.);
        p.z-=.038*t*(p.z+.030);
      }`;
  const vs = (rig) =>
    '#version 300 es\n' +
    String.raw`
    precision highp float;
    layout(location=0) in vec3 aPos;
    layout(location=1) in vec3 aNorm;
    layout(location=2) in vec3 aFiber;
    layout(location=3) in vec3 aInfo;
    layout(location=6) in vec3 aRegistration;
    layout(location=7) in vec3 aExcursion;
    uniform vec4 uExpansion;
    uniform mat3 uRot;
    uniform vec4 uFrame;  // pan X,Y and clip-per-metre
    uniform vec2 uMotion;
    uniform vec4 uPlane;
    uniform float uProximal;
    uniform float uFootScan;
    out float signedDistance;
    out vec3 local;
    out vec3 normal;
    out vec3 fibre;
    out vec3 base;
    out float light;
    out float viewDepth;
    flat out float part;
    flat out float kind;
    ${rig?.vertex ?? ''}
    void main(){
      part=mod(aInfo.y,4096.);
      kind=floor(aInfo.y/4096.);
      float code=aInfo.x;
      base=vec3(floor(code/65536.),floor(mod(code,65536.)/256.),mod(code,256.))/255.;
      light=aInfo.z;
      vec3 p=aPos;
      vec3 n=aNorm;
      p+=aRegistration+uExpansion.w*aExcursion;
      if(kind==6.)n/=uExpansion.xyz;
      ${motionGLSL}
      ${rig ? 'articulate(p,n,base,kind);' : ''}
      signedDistance=kind==23.?1.:kind==30.?aFiber.x+uPlane.w:dot(uPlane, vec4(p,1.));
      // All five hand layers store the scan's original height in aFiber.y.
      // End them at one plane even when wrist flexion rotates the fingers.
      if(uProximal>0.)signedDistance=min(signedDistance,uProximal-aFiber.y);
      // Select the leg *before* articulation. In the top and sole views the
      // same scan plane also clears the shaft above the ankle.
      if(uFootScan!=0.)signedDistance=min(signedDistance,min(sign(uFootScan)*aPos.x,abs(uFootScan)-aPos.y));
      fibre=aFiber;
      normal=uRot*n;
      local=aPos;
      vec3 q=uRot*(p-vec3(0.,.86,0.));
      viewDepth=q.z;
      // The atlas' digital vessels can protrude slightly through the
      // exterior. Give intact hand skin a small depth preference only
      // during the peel, leaving all physical coordinates unchanged.
      float bias=kind==30.&&uPlane.w<.4?.003:0.;
      // A long deck can extend past the one-metre clip planes on orbit.
      // Only the hardware depth test changes. Stored depths stay metric.
      gl_Position=vec4((q.xy+uFrame.xy)*uFrame.zw,${rig?.wideStage ? '(-q.z-bias)*.5' : '-q.z-bias'},1.);
    }
`;
  const fs = (registerHeight, digestion, lumen = false, part = false, cardiac = false, skinStudy = null) =>
    '#version 300 es\n' +
    String.raw`
    precision highp float;
    in float signedDistance;
    in vec3 local;
    in vec3 normal;
    in vec3 fibre;
    in vec3 base;
    in float light;
    in float viewDepth;
    uniform mat3 uRot;
    uniform float uAntrum;
    uniform float uSipLevel;
    // Actual framebuffer coordinates and signed camera depth in metres.
    uniform vec4 uAperture;
    uniform float uKeep;
    uniform vec3 uPartClip;
    uniform bool uRegional;
    ${skinStudy ? 'uniform vec4 uSkinCentre; uniform vec3 uSkinAxis;' : ''}
    ${lumen ? S.VoidMesh.declarations : ''}
    ${S.ThermalMesh?.tag ?? ''}
    flat in float part;
    flat in float kind;
    layout(location=0) out vec4 albedo;
    layout(location=1) out vec4 metadata;

    float hash(vec3 p){
      p=fract(p*vec3(.1031,.11369,.13787));
      p+=dot(p,p.yxz+19.19);
      return fract((p.x+p.y)*p.z);
    }
    float rough(vec3 p){
      vec3 cell=floor(p),d=fract(p);
      d=d*d*(3.-2.*d);
      return mix(mix(mix(hash(cell), hash(cell+vec3(1,0,0)), d.x),
                     mix(hash(cell+vec3(0,1,0)),hash(cell+vec3(1,1,0)),d.x),d.y),
                 mix(mix(hash(cell+vec3(0,0,1)),hash(cell+vec3(1,0,1)),d.x),
                     mix(hash(cell+vec3(0,1,1)),hash(cell+vec3(1,1,1)),d.x),d.y),d.z);
    }
    void main(){
      if(uPartClip.x!=0.&&part!=abs(uPartClip.x)){
        bool farPane=gl_FragCoord.x>=uPartClip.y||gl_FragCoord.y<uPartClip.z;
        if(farPane==(uPartClip.x<0.))discard;
      }
      float scopeInset=0.;
      if(uAperture.z>0.&&part!=uKeep){
        scopeInset=1.-length(gl_FragCoord.xy-uAperture.xy)/uAperture.z;
        if(scopeInset>0.&&viewDepth>uAperture.w)discard;
      }
      vec3 N=normalize(normal+vec3(0.,0.,.00001));
      if(N.z<0.)N=-N;
      vec3 K=normalize(vec3(-.73,.76,.53));
      vec3 R=normalize(vec3(.72,.13,-.35));
      vec3 V=vec3(0,0,1);
      vec3 H=normalize(K+V);
      float edge=pow(max(0.,1.-N.z),2.0);
      float ao=clamp(light,0.,1.);
      float flank=max(0.,dot(N,R));
      float shine=clamp(dot(N,H),0.,1.);
      vec3 color=base;
      vec3 dx=uRot*dFdx(local), dy=uRot*dFdy(local);
      float footprint=max(length(dx),length(dy));
      float closeUp=1.-smoothstep(.00027,.0010,footprint);
      float fine=1.-smoothstep(.00065,.0027,footprint);
      float textureValue=rough(local*89.);
      float micro=mix(.5,rough(local*430.+1.9),fine);
      float grain=(textureValue-.5)*.106+(micro-.5)*.085;
      float relief=0.;
      float spec=.18;
      float power=39.;
      float scatter=.10;
      float glint=0.;
      if(kind==1.){
        color=mix(vec3(.156,.333,.399),vec3(.476,.735,.79),edge);
        spec=.135;power=33.;
        grain=.046*(textureValue-.5)+.076*(micro-.5);
        relief=.000075*(micro-.5)+.000062*(rough(local*1440.)-.5)*closeUp;
        ${skinStudy?.relief ?? ''}
      }else if(kind==2.){
        // All three spatial scales stay on a fixed, per-muscle basis
        // during orbit. These are appearance cues, not tractography.
        vec3 axis=normalize(fibre+vec3(1e-7));
        vec3 across=normalize(cross(axis,abs(axis.z)<.9?vec3(0,0,1):vec3(0,1,0)));
        vec3 uvw=vec3(dot(local,across),dot(local,cross(axis,across)),dot(local,axis));
        vec3 seed=vec3(.0031,.0052,.0073)*part;
        float bundle=rough(uvw*vec3(152.,152.,15.)+seed);
        vec2 warp=vec2(bundle,textureValue)*.82;
        float strands=rough(uvw*vec3(615.,615.,28.)+vec3(warp,0.)+seed);
        float threads=rough(uvw*vec3(1850.,1850.,53.)+vec3(2.*warp,0.)+seed);
        float strand=(strands-.5)*fine,thread=(threads-.5)*closeUp;
        float glisten=smoothstep(.68,.91,strands)*fine;
        grain=.23*(bundle-.5)+.32*strand+.37*thread;
        color=mix(color,vec3(.96,.73,.59),.22*glisten+.1*smoothstep(.6,.94,bundle));
        relief=.00040*(bundle-.5)+.00028*strand+.000095*thread;
        vec3 inView=uRot*axis;
        vec3 tang=normalize(inView-N*dot(inView,N)+vec3(1e-6));
        float aligned=dot(tang,H);
        glint=pow(max(0.,1.-aligned*aligned),18.)*(.036+.10*glisten)*shine*shine;
        scatter=.17;spec=.14;power=47.;
      }else if(kind==3.||kind==10.){
        grain*=.55;spec=.125;power=29.;
        relief=(micro-.5)*.00013;
      }else if(kind==4.){
        float pia=rough(local*255.+textureValue);
        float mottled=(rough(local*910.+pia*1.17)-.5)*closeUp;
        color=mix(color,color*vec3(.94,.72,.75),.52*textureValue);
        grain=.112*(pia-.45)+.088*mottled;
        relief=.000185*(pia-.5)*fine+.000069*mottled;
        spec=.30;power=51.;scatter=.17;
      }else if(kind==5.){
        // A wet outer film catches the key light. Lower frequencies carry
        // the appearance where narrow specular features become sub-pixel.
        float film=rough(local*205.+textureValue*1.42);
        float detail=(rough(local*1050.+film*1.7)-.5)*closeUp;
        float band=rough(local*51.+.28*textureValue);
        float coat=smoothstep(.41,.85,micro);
        float granules=(rough(local*514.+band*1.1)-.5)*fine;
        if(base.r<.60&&base.g<.22){
          color*=mix(vec3(.87,.72,.81),vec3(1.18,1.26,1.18),band);
          grain=.11*(textureValue-.5)+.14*granules+.19*detail;
          relief=.00020*(film-.5)*fine+.000095*granules+.000034*detail;
          spec=.29;power=75.;scatter=.165;
        }else{
          color=mix(color,color*vec3(.93,.55,.71),textureValue*.41+.085*band);
          color=mix(color,vec3(.99,.78,.61),.18*coat*film);
          grain=.088*(band-.5)+.085*(film-.5)+.082*granules+.12*detail;
          relief=.00019*(film-.5)*fine+.000085*granules+.000047*detail;
          spec=.38+.17*coat;power=82.;scatter=.19;
        }
        glint=.113*pow(shine,16.)*(.6+.7*film)+.08*edge*micro;
        if(fibre.z==4.){
          color=mix(color,vec3(.99,.90,.54),.70); spec=.55; scatter=.57;
        }else if(fibre.z==3.){
          // Soft lobules and thin pale septa breaking up a broad
          // highlight on the pancreas. Visual detail only.
          float lobe=rough(local*290.+band+.6*film);
          float seam=1.-smoothstep(.016,.075+.125*(1.-fine),abs(lobe-.47));
          float speck=rough(local*1430.+2.1*lobe);
          float ridge=smoothstep(.25,.54,lobe)*smoothstep(.1,.51,film);
          color*=mix(vec3(.81,.66,.59),vec3(1.06,1.05,.93),.45*film+.55*ridge);
          color=mix(color,vec3(.99,.88,.66),(.22*seam+.14*speck)*fine);
          grain+=.11*(lobe-.48)+.18*(speck-.47)*closeUp;
          relief+=.00026*(lobe-.47)*fine-.000065*seam*fine+.000054*(speck-.5)*closeUp;
          scatter=.27;
          spec=.25+.13*speck;
          power=64.;
        }else if(fibre.z==1.||fibre.z==2.){
          // Fine vasculature-like coloration in the serosa. It does not
          // represent named vessels and disappears at a distance.
          vec3 coord=local*54.+.28*textureValue+.045*film;
          float web=rough(coord*1.31+vec3(4.,2.,1.));
          float net=rough(coord*2.7+.35*web);
          float filament=1.-smoothstep(.003,.037,abs(web-.49));
          filament+=.51*(1.-smoothstep(.003,.05,abs(net-.47)))*smoothstep(.16,.65,band);
          float veil=.38*filament*fine*smoothstep(.2,.56,micro);
          color=mix(color,vec3(.62,.16,.17),veil);
          relief+=.000066*veil;
          glint+=.06*pow(shine,32.)*film;
        }
      }else if(kind==6.){
        float lobe=rough(local*224.+textureValue);
        color=mix(color,vec3(.45,.18,.24),.37*smoothstep(.45,.80,lobe));
        float pore=(rough(local*1150.+lobe*1.23)-.5)*closeUp;
        grain+=(lobe-.5)*.18+.35*pore;
        relief=.00028*(lobe-.5)*fine+.00012*pore;
        spec=.25;power=65.;scatter=.21;
      }else if(kind==7.){
        if(base.g<.32){
          vec3 wall=local*vec3(1.,1.9,1.);
          wall.y+=local.x*.62+.005*textureValue;
          float tissue=rough(wall*129.);
          float weave=(rough(wall*vec3(352.,510.,363.)+tissue)-.5)*closeUp;
          color=mix(color,vec3(.94,.56,.31),.26*smoothstep(.54,.88,tissue));
          grain+=.10*(tissue-.5)+.16*weave;
          relief=.00029*(tissue-.5)*fine+.00010*weave;
          spec=.39;power=92.;scatter=.205;
        }else{
          spec=.29;power=55.;grain*=.32;
        }
      }else if(kind==8.){
        // Soft red subsurface tint under a narrow, broken surface highlight.
        // The texture is procedural and fades before a fibre is sub-pixel.
        float pores=rough(1710.*local+micro*.65);
        float grainLine=rough(local*vec3(556.,1215.,540.)+textureValue*2.);
        grain=.057*(textureValue-.5)+fine*.084*(micro-.5)+.116*(grainLine-.5)*closeUp;
        relief=closeUp*(.000108*(pores-.5)+.000083*(grainLine-.5));
        spec=.29;power=47.;scatter=.24;
        glint=.165*pow(shine,12.)*(1.-.5*micro);
        color*=vec3(.98,.9,.88)+vec3(.05,.11,.135)*micro;
      }else if(kind==11.){
        // Fired ceramic and the metal edge of the table.
        spec=.52;power=102.;grain=.018*(micro-.5);scatter=.01;
        glint=.125*pow(shine,12.)*(.54+.46*micro);
      }else if(kind==14.){
        // Anodized cycle parts with fine directional machining marks.
        float brush=rough(local*vec3(1180.,96.,138.));
        spec=.78;power=113.;scatter=0.;
        grain=.028*(brush-.5)*fine;
        relief=.000032*(brush-.5)*closeUp;
        glint=.115*pow(shine,8.)*(.55+.45*micro);
      }else if(kind==15.){
        // Textured rubber and saddle foam.
        float dimple=rough(894.*local);
        spec=.15;power=27.;scatter=.008;
        relief=.00016*(dimple-.5)*fine;
        grain=.046*(dimple-.5);
      }else if(kind==12.){
        // A finely mottled fruit or baked surface.
        float fleck=rough(local*844.);
        relief=.000125*(fleck-.5)*fine;
        grain=.092*(textureValue-.5)+.076*(fleck-.5);
        spec=.22;power=41.;scatter=.2;
      }
      ${skinStudy?.material ?? ''}
      ${digestion && S.SwallowMesh?.material ? S.SwallowMesh.material + ' else ' : ''}
      ${digestion?.wallMaterial ?? ''}
      ${digestion || cardiac ? (S.BodyHeart?.material ?? '') : ''}
      ${digestion ? (S.PulseMesh?.material ?? '') : ''}
      ${digestion ? (S.AchillesMesh?.material ?? '') : ''}
      ${digestion || part ? (S.HandMesh?.material ?? '') : ''}
      ${digestion || part ? (S.MouthMesh?.shader ?? '') : ''}
      // Surface gradient of a height field in metres. Only the lighting
      // normal changes. The positions, selection IDs and depths stay exact.
      vec3 u=cross(dy,N), v=cross(N,dx);
      float det=dot(dx,u);
      vec3 grad=(dFdx(relief)*u+dFdy(relief)*v)*sign(det)/max(1e-12,abs(det));
      N=normalize(N-grad/max(1.,length(grad)*(kind==18.?1.34:3.8)));
      shine=clamp(dot(N,H),0.,1.);
      flank=max(0.,dot(N,R));
      float diffuse=clamp(dot(K,N)*.74+.29,0.,1.);
      vec3 keyLight=vec3(1.04,.967,.885)*diffuse*.92;
      vec3 bounce=vec3(.13,.23,.35)*max(0.,dot(N,normalize(vec3(.20,-.63,.84))));
      vec3 ambient=vec3(.185,.199,.22);
      vec3 transmitted=color*vec3(1.,.34,.21)*(1.-diffuse)*scatter;
      vec3 lit=color*(keyLight+bounce+ambient+grain)+transmitted;
      lit*=mix(.19,1.,pow(ao,1.36));
      lit+=ao*vec3(1.,.89,.83)*(pow(shine,power)*spec+glint);
      lit+=pow(flank,2.)*mix(vec3(.10,.37,.53),vec3(.55,.78,.90),edge)*(.22+.50*ao);
      lit+=pow(max(0.,dot(N,normalize(vec3(-.91,-.37,-.13)))),4.)*vec3(.10,.27,.30);
      lit+=vec3(.037,.106,.155)*edge;
      if(kind==1.){
        // The skin mesh also has boundary contours around the eyelids.
        // Keep the bright rim on the external silhouette only.
        vec2 socket=(vec2(abs(local.x+.0006),local.y)-vec2(.0304,1.5959))/vec2(.019,.0125);
        float lid=1.-smoothstep(.58,1.28,length(socket));
        float orbit=lid*smoothstep(.05,.068,local.z);
        // Modulate material at the existing lips and supraorbital ridge.
        vec3 mm=local*1000.;
        float frontal=smoothstep(66.,82.,mm.z);
        float mx=abs(mm.x+.5)/23.;
        float opening=1536.75+.85*cos(5.*mx)-1.07*mx;
        float mouth=mm.y-opening;
        float lip=(1.-smoothstep(.72,1.06,mx))*frontal;
        float crease=(1.-smoothstep(.1,2.1,abs(mouth)))*lip;
        float lower=(1.-smoothstep(.5,5.,abs(mouth+4.5)))*lip;
        lit*=1.-.34*crease;
        lit+=vec3(.037,.017,.015)*(lower+.79*lip*(1.-smoothstep(.0,6.,abs(mouth-3.))));
        float u=(abs(mm.x+.6)-34.)/22.;
        float ridge=(1.-smoothstep(.66,1.2,abs(u)))*frontal;
        float brow=mm.y-(1610.+4.*cos(u*2.6));
        lit*=1.-.21*ridge*(1.-smoothstep(1.,5.,abs(brow)));
        lit+=vec3(.008,.027,.03)*ridge*(1.-smoothstep(.6,5.,abs(brow-4.)));
        lit+=vec3(.05,.22,.26)*edge;
        lit=mix(lit,lit*.64+vec3(.019,.059,.065),orbit);
        ${skinStudy?.finish ?? ''}
      }
      if(kind==9.){
        // In the local coordinates of the two BodyParts3D iris surfaces.
        // No synthetic disk covers the anatomical aperture.
        vec3 mm=local*1000.;
        vec2 d=mm.xy-vec2(mm.x>0.?29.78:-31.10,1595.88);
        float r=length(d);
        float theta=atan(d.y,d.x);
        float subtle=1.-smoothstep(.15,.78,fwidth(r));
        vec3 reflected=vec3(.20,.46,.62)*edge;
        float tint=.57+.40*diffuse;
        float lid=1.-.62*smoothstep(-1.2,4.6,d.y);
        lid*=1.-.29*smoothstep(8.,14.,abs(d.x));
        if(base.r>.52){
          lit=vec3(.415,.526,.554)*(tint+.13*micro);
        }else if(base.g>.25){
          float spokes=(.16*sin(theta*42.+rough(mm*.8)*5.)
             +.11*sin(theta*89.+4.*sin(theta*20.+r*.8)))*subtle;
          float ring=(.12+.88*smoothstep(1.9,3.0,r))*(1.-.62*smoothstep(4.88,6.2,r));
          lit=mix(vec3(.047,.143,.18),vec3(.159,.415,.463),
           clamp(.60+spokes+.19*sin(3.*r+theta*4.)+.2*textureValue,0.,1.))*ring;
        }else lit=vec3(.017,.053,.084);
        vec3 dome=normalize(uRot*vec3(d.x,d.y,9.));
        float gleam=pow(clamp(dot(dome,normalize(vec3(-.238,.204,.949))),0.,1.),270.);
        lit=lit*(lid*.88+.12)+reflected*.37+vec3(.65,.78,.84)*gleam;
      }
      if(kind==8.)lit=mix(lit,color, .22);
      if(kind==7.)lit+=vec3(.021,.002,.003);
      if(kind==5.&&fibre.z==4.)lit+=vec3(.25,.20,.081);
      ${digestion?.wallMark ?? ''}
      ${digestion ? (S.SwallowMesh?.finish ?? '') : ''}
      ${lumen ? S.VoidMesh.finish : ''}
      float feather=clamp(fwidth(signedDistance),.00005,.003);
      // Kind 16 and 17 come only from closed, volume-constrained
      // section meshes. The teal fluid is a key colour, independent of
      // the glucose reading. Distances are measured in millimetres.
      if(kind==16.||kind==17.){
        float inset=min(fibre.x,fibre.y);
        float boundary=1.-smoothstep(.05,.8+footprint*360.,inset);
        if(kind==17.){
          float body=smoothstep(0.,14.,inset);
          vec3 aqua=mix(vec3(.054,.36,.37),vec3(.098,.64,.61),body*.88+.12*textureValue);
          float spec=pow(shine,22.)*.23+pow(shine,116.)*.35;
          lit=aqua*(.86+.18*N.z+.032*micro)+vec3(.21,.46,.49)*spec;
          lit=mix(lit,vec3(.63,.98,.92),boundary*.89);
        }else{
          vec3 tissue=mix(vec3(.71,.265,.214),vec3(1.,.705,.49),.25+.58*micro+.16*textureValue);
          float fibreLine=.048*cos(inset*12.+2.7*textureValue)*closeUp;
          lit=tissue*(.81+.2*N.z+fibreLine)+.10*pow(shine,16.);
          lit=mix(lit,vec3(1.,.82,.65),boundary*.62);
        }
      }else{
        if(signedDistance<0.)discard;
        float rim=1.-smoothstep(.0003,.0003+1.45*feather,signedDistance);
        lit=mix(lit,mix(vec3(.64,.98,.96),base,.32),rim*.88);
      }
      if(scopeInset>0.)lit*=1.-.38*(1.-smoothstep(0.,.22,scopeInset))-.21*smoothstep(.01,.16,uAperture.w-viewDepth);
      float z=floor(clamp(.5+.50*viewDepth,.00393,1.)*65535.);
      albedo=vec4(max(lit,vec3(.018,.025,.032)),floor(z/256.)/255.);
      metadata=vec4(mod(part,256.)/255.,floor(part/256.)/255.,kind==8.?fibre.x:kind==1.?edge:kind==5.?fibre.z/255.:kind>=18.&&kind<=20.?1./255.:((kind==9.||kind==10.)?1.:0.),mod(z,256.)/255.);
      // In the thermal view, retain the site at the original material
      // point. A camera change or a flexed joint cannot move it to another
      // segment. ID 4095 is reserved for props such as the pedal crank.
      ${S.ThermalMesh ? 'if(uRegional && part!=4095.)metadata.rg=thermalRegion(local);' : ''}
      // A regional study can reuse the skin-only picking attachment for
      // height in the reference mesh. Articulation never changes local.
      ${registerHeight ? 'metadata.rg=vec2(abs(local.x)<.194 ? clamp(local.y,0.,1.) : 1.,kind==1.?0.:1.);' : ''}
    }
`;
  const quad =
    '#version 300 es\n' +
    String.raw`
    void main(){
      vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
      gl_Position=vec4(p*2.-1.,0.,1.);
    }
`;
  const compose =
    '#version 300 es\n' +
    String.raw`
    precision highp float;
    precision highp sampler2DArray;
    uniform sampler2DArray uColor;
    uniform sampler2DArray uTags;
    uniform vec4 uFrame;
    uniform vec2 uSize;
    uniform mat3 uRot;
    uniform float uLevels[8];
    // Pixel thresholds and visibility on the far side of a draggable
    // screen divider. Both sides use the very same posed depth layers.
    uniform vec4 uSplit;
    uniform vec4 uAlternate[2];
    uniform float uEffects[8];
    uniform vec4 uMeal;
    uniform float uCut;
    uniform bool uReveal;
    uniform bool uWalking;
    uniform vec4 uBind[4];
    uniform bool uOuterSkin;
    uniform bool uDelta;
    uniform vec3 uPulse;
    uniform ivec2 uPick;
    uniform int uFocus;
    uniform int uPart;
    uniform int uSite;
    uniform vec4 uArch;
    uniform bool uPerfusion;
    uniform int uHeat;
    uniform bool uHeatBlend;
    uniform vec4 uHeatColor[17];
    uniform int uResponse;
    uniform vec4 uResponseSignal[12];
    // One four-bit landmark code per original anatomy id.
    uniform highp uvec4 uTissues[128];
    uniform vec4 uPerfusionColor[8];
    uniform bool uArterialOnly;
    uniform vec4 uProbe;
    uniform vec3 uDye;
    out vec4 result;

    // Reconstruct the signed elevation on the same tissue in millimetres.
    // Opposite samples cancel a constant slope. A missing sample beyond a
    // silhouette invalidates that pair. Reject distant projected surfaces.
    float elevation(ivec2 q,int layer,float z,float radius){
      if(q.x<0||q.y<0||q.x>=int(uSize.x)||q.y>=int(uSize.y))return -1.;
      ivec3 s=ivec3(q,layer);
      float coarse=texelFetch(uColor,s,0).a;
      if(coarse<=0.)return -1.;
      float other=coarse*(256./257.)+texelFetch(uTags,s,0).a/257.;
      float h=(other-z)*2000.;
      float c=h*inversesqrt(radius*radius+h*h);
      return c-max(0.,c)*smoothstep(9.,23.,abs(h));
    }
    float pit(ivec2 p,ivec2 stepPixels,int layer,float z,float mmPerPixel){
      float radius=mmPerPixel*length(vec2(stepPixels));
      float a=elevation(p+stepPixels,layer,z,radius);
      float b=elevation(p-stepPixels,layer,z,radius);
      return min(1.,max(0.,a+b-.09));
    }
    float contact(ivec2 p,int layer,float z){
      float density=.0005*uFrame.z*uSize.x;
      int small=max(1,int(round(density*1.65)));
      int large=max(small+1,int(round(density*4.45)));
      int d=max(1,int(round(float(small)*.707)));
      int e=max(1,int(round(float(large)*.707)));
      float mm=1./density;
      return
        .165*(pit(p,ivec2(small,0),layer,z,mm)+pit(p,ivec2(0,small),layer,z,mm)
             +pit(p,ivec2(d,d),layer,z,mm)+pit(p,ivec2(-d,d),layer,z,mm))
       +.085*(pit(p,ivec2(large,0),layer,z,mm)+pit(p,ivec2(0,large),layer,z,mm)
             +pit(p,ivec2(e,e),layer,z,mm)+pit(p,ivec2(-e,e),layer,z,mm));
    }
    float skinAt(ivec2 p){
      if(p.x<0||p.y<0||p.x>=int(uSize.x)||p.y>=int(uSize.y))return 0.;
      return step(.001,texelFetch(uColor,ivec3(p,0),0).a);
    }
    void main(){
      bool pick=uPick.x>=0;
      ivec2 p=pick ? uPick : ivec2(gl_FragCoord.xy);
      vec2 xy=((vec2(p)+.5)/uSize*2.-1.)/uFrame.zw-uFrame.xy;
      float y=xy.y+.86;
      float x=xy.x;
      bool alt=float(p.x)>=uSplit.x||uSize.y-1.-float(p.y)>=uSplit.y;
      bool reveal=alt?uSplit.w>.5:uReveal;
      float skinLevel=alt?uAlternate[0].x:uLevels[0];
      vec4 tex[8];
      vec4 tag[8];
      float opacity[8];
      float depth[8];
      float anyLayer=0.;
      for(int i=0;i<8;i++){
        tex[i]=texelFetch(uColor,ivec3(p,i),0);
        opacity[i]=tex[i].a>0.?(alt?uAlternate[i>>2][i&3]:uLevels[i]):0.;
        tag[i]=texelFetch(uTags,ivec3(p,i),0);
        depth[i]=tex[i].a*(256./257.)+tag[i].a/257.-.000001*float(i);
        anyLayer+=opacity[i];
      }
      // Element 4095 denotes a separate scene object. It shares
      // skin depth for occlusion but has its own opaque material.
      bool prop=tag[0].x>.999 && abs(tag[0].y*255.-15.)<.1;
      if(anyLayer==0.&&!prop){
        result=vec4(0.);
        return;
      }
      vec3 body=transpose(uRot)*vec3(xy,tex[0].a>0.?depth[0]*2.-1.:0.);
      y=body.y+.86;
      if(uWalking){
        vec4 p0=vec4(body.x,y,body.z,1.);
        float neckMix=smoothstep(1.38,1.49,y);
        vec3 head=vec3(dot(uBind[0],p0),dot(uBind[1],p0),dot(uBind[2],p0));
        y=mix(dot(uBind[3],p0),head.y,neckMix);
        body.xz=mix(body.xz,head.xz,neckMix);
      }
      float silhouette=tag[0].b;
      if(tex[0].a>0.){
        float contour=1.-min(min(skinAt(p+ivec2(0,1)),skinAt(p-ivec2(0,1))),
          min(skinAt(p+ivec2(1,0)),skinAt(p-ivec2(1,0))));
        silhouette=max(silhouette,contour*.94);
      }
      // In this reference the nasal cartilage slightly crosses the skin.
      // A covered fragment cannot occlude an opaque surface.
      if(tag[2].b>.5&&tex[0].a>0.&&depth[2]>depth[0])
        opacity[2]*=1.-smoothstep(.04,.5,skinLevel);
      bool eye=tag[3].b>.5;
      float side=smoothstep(uCut-.009,uCut+.009,x);
      float visceral=max(max(opacity[5],opacity[6]),opacity[4])>0.?1.:0.;
      float openTorso=1.-smoothstep(.72,1.07,length(vec2(x/.164,(y-1.142)/.346)));
      float cranial=smoothstep(1.596,1.650,y);
      float face=smoothstep(1.445,1.538,y)*(1.-smoothstep(1.598,1.649,y));
      float taper=(1.-smoothstep(.022,.068,abs(body.x)))*(1.-smoothstep(.045,.095,abs(y-.739)));
      vec2 socket=(vec2(abs(body.x+.0006),y)-vec2(.0304,1.5959))/vec2(.020,.013);
      float lid=(1.-smoothstep(.75,1.19,length(socket)))*smoothstep(.05,.067,body.z);
      silhouette*=(1.-.85*taper)*(1.-.97*lid);
      if(reveal){
        float cavity=max(openTorso,visceral*smoothstep(.84,1.,y)*(1.-smoothstep(1.42,1.49,y))*.91);
        float neck=smoothstep(1.365,1.465,y)*(1.-smoothstep(1.51,1.56,y));
        float pelvis=smoothstep(.661,.795,y)*(1.-smoothstep(.805,.88,y))*(1.-smoothstep(.048,.11,abs(x)));
        opacity[0]=min(1.,opacity[0]*clamp(.46+1.38*face+.14*neck+.48*pelvis+.1*(1.-side)+silhouette*.68-.22*cavity,.11,1.83));
        if(!eye)opacity[3]*=1.-.92*face;
        opacity[4]*=1.-.93*face;
        opacity[1]*=max(.76*pelvis,mix(.34,.96,side)*(1.-.908*cavity)*(1.-.84*cranial));
        opacity[1]=min(alt?uAlternate[0].y:uLevels[1],opacity[1]*(1.+neck*.46));
        opacity[2]*=mix(.98,.75,side)*(1.-.70*cavity)*(1.-.83*cranial);
        opacity[7]*=mix(1.,.54,side)*(1.-.34*cavity);
        if(opacity[7]>0.)opacity[1]*=mix(.24,.73,side);
        if(opacity[6]>0.){
          opacity[2]*=.21;
          opacity[5]*=.20;
          opacity[7]*=.47;
        }
        if(opacity[3]>0.&&y>1.575)opacity[2]*=.55;
        if(y<.86)opacity[4]*=smoothstep(.76,.86,y);
      }
      if(uPerfusion){
        // Include cardiac and vascular tags in the same lookup as the
        // software compositor. Non-target layers have a zero tissue code.
        for(int i=1;i<=7;i++){
          if(i==2||tex[i].a<=0.)continue;
          int id=int(round(tag[i].x*255.))+int(round(tag[i].y*255.))*256;
          highp uint bits=uTissues[id>>5][(id>>3)&3];
          int tissue=int((bits >> uint((id&7)*4))&15u);
          if(tissue==0||tissue>8)continue;
          vec4 dye=uPerfusionColor[tissue-1];
          float light=dot(tex[i].rgb,vec3(.27,.60,.13));
          tex[i].rgb=.16*tex[i].rgb+dye.rgb*(.14+1.08*light);
          opacity[i]=dye.a;
        }
      }
      // A subtle forward bias keeps vessels legible at subpixel thickness.
      depth[7]+=.0004;
      if(prop)opacity[0]=1.;
      bool cover=(alt?uSplit.z>.5:uOuterSkin)&&!eye&&!prop;
      float weight=0.;
      int foremost=-1;
      vec3 lit=vec3(0.);
      float coverage=0.;
      for(int i=0;i<8;i++){
        float w=opacity[i];
        if(w<.001) continue;
        float sortZ=(i==0&&cover)?2.:depth[i];
        for(int j=0;j<8;j++){
          if((j==0&&cover?2.:depth[j])>sortZ)w*=1.-opacity[j];
        }
        vec3 c=tex[i].rgb;
        float signal = (i==7 && uArterialOnly && tag[i].b<.5) ? 0. : uEffects[i];
        if(uMeal.x> -1.5){
          if(i==4){
            int organ=int(round(tag[4].b*255.));
            signal=organ==1?uMeal.x:organ==2?uMeal.y:organ==3?uMeal.z:0.;
          } else if(i==7){
            signal=tag[i].b>.5?0.:uMeal.w;
          }
        }
        if(i==7&&uArch.x>0.){
          // Study view. Code 0 is an off-path branch. Signal bands follow
          // geodesic distance along the reconstructed vessel centre line.
          float code=tag[i].b*255.;
          float t=(code-32.)/191.;
          float l=dot(c,vec3(.27,.60,.13));
          if(code<.5)c*=.95;
          else {
            float d=abs(t-uArch.y);
            float lead=1.-smoothstep(.008,.025,d);
            float glow=exp(-93.*d*d);
            c+=vec3(.54,.30,.12)*glow;
            c=mix(c,vec3(1.,.97,.77)*(.92+.36*l),lead);
            // Local brightness reflects signed flow only at the two sites.
            float k=abs(t)<abs(t-1.)?0.:1.;
            vec3 dye=mix(vec3(.17,.98,.85),vec3(1.,.66,.26),k);
            float amp=mix(uArch.z,uArch.w,k);
            float width=abs(t-k);
            float rim=1.-smoothstep(.008,.017,width);
            c+=dye*amp*.69*exp(-176.*width*width);
            c=mix(c,dye*(.87+.65*l),rim);
          }
        }else if(i==7&&tag[i].b>.5){
          // Synchronous arterial cue only. Velocity needs a measured path.
          float timing=fract(uPulse.x+.32)-.5;
          float wave=exp(-78.*timing*timing);
          c+=(c.r>c.b?vec3(.38,.125,.047):vec3(.03,.11,.23))*wave;
        }
        if(i==6)c+=vec3(.12,.026,.018)*uPulse.y;
        if(i==5)c+=vec3(.015,.055,.063)*(1.-uPulse.z);
        if(i==0)c=c*(1.-.78*taper)+vec3(.111,.304,.366)*silhouette;
        if(reveal){
          // Avoid harsh highlights at the open seams around the eyes.
          if(i!=0&&!(i==3&&eye))c=mix(c,vec3(.085,.18,.24),face*min(1.,skinLevel*1.5));
          if(i==7&&y>1.56)c=mix(c,vec3(.79,.32,.25),.24);
        }
        float luminance=dot(c,vec3(.27,.6,.13));
        vec3 effect=signal>0.?vec3(1.,.32,.12):vec3(.05,.75,1.);
        if(uDelta){
          vec3 neutral=luminance*vec3(.48,.71,.83)+vec3(.016,.048,.063);
          c=mix(neutral,effect*(.29+.98*luminance),sqrt(abs(signal))*.90);
        }else{
          c+=effect*.13*abs(signal);
        }
        if(uFocus>=0){
          if(i==uFocus)c=c*1.14+vec3(.028,.052,.062);
          else c=mix(c,luminance*vec3(.46,.68,.78),.32);
        }
        if(uPart>0||uSite>0){
          vec2 code=tag[i].xy;
          int id=int(round(code.x*255.))+int(round(code.y*255.))*256;
          if(id==uPart&&uPart>0)c=mix(c,vec3(.95,.79,.38),.32)+.1;
          if(id==uSite&&uSite>0){
            // A local observation, registered to the chosen anatomical
            // surface. Leave the rest of the muscle at its native color.
            vec3 loc=transpose(uRot)*vec3(xy,depth[i]*2.-1.)+vec3(0.,.86,0.);
            float d=distance(loc,uProbe.xyz)/uProbe.w;
            float band=1.-smoothstep(.027,.074,abs(d-1.));
            vec3 tint=uDye*(.69+.59*luminance);
            c=mix(c,tint,.92*(1.-smoothstep(.84,.99,d)));
            c=mix(c,vec3(.88,.98,1.),.92*band);
          }
        }
        if(uResponse!=0&&!prop){
          // Signed signals follow the same IDs in motion. Keep the highlights
          // and material relief rather than replacing tissue with a flat color.
          int id=int(round(tag[i].x*255.))+int(round(tag[i].y*255.))*256;
          highp uint bits=uTissues[id>>5][(id>>3)&3];
          int site=int((bits >> uint((id&7)*4))&15u);
          vec4 s=uResponseSignal[min(11,site)];
          float l=dot(c,vec3(.27,.60,.13));
          vec3 quiet=vec3(.54,.77,.91)*l+vec3(.02,.049,.078);
          float extent=sqrt(abs(s.x))*(.5+.5*s.y);
          vec3 dye=s.x<0.?vec3(.13,.70,1.):vec3(1.,.41,.135);
          vec3 clear=mix(quiet,c,s.z*(.15+.40*extent));
          vec3 hot=dye*(.12+1.16*l)+.24*c;
          c=mix(clear,hot,extent*(.57+.17*s.y));
          if(uResponse==2){
            // A passive mark shares the existing per-mesh ID buffer.
            // Explicit unmarked mass is blue. Untracked tissue stays quiet.
            float part=sqrt(clamp(s.x,0.,1.));
            dye=mix(vec3(.19,.61,.85),vec3(1.,.62,.11),part);
            float lum=.10+1.16*l;
            c=mix(quiet,dye*lum+quiet*.15,s.z*(.72+.18*s.y));
            extent=part;
          }
          if(s.y>.5){
            // Identify boundaries in the nearest sample of the same layer.
            float edge=0.;
            for(int k=0;k<4;k++){
              ivec2 stepPx=k==0?ivec2(1,0):k==1?ivec2(0,1):k==2?ivec2(-1,0):ivec2(0,-1);
              ivec2 to=clamp(p+stepPx,ivec2(0),ivec2(uSize)-1);
              vec2 adj=abs(texelFetch(uTags,ivec3(to,i),0).xy-tag[i].xy);
              edge=max(edge,step(.002,max(adj.x,adj.y)));
            }
            vec3 rim=mix(vec3(.45,.77,.88),dye,extent);
            c+=rim*(.045+.052*extent+.52*edge);
          }
          c*=1.-.36*s.w*(1.-s.y);
        }
        if(uHeat!=0) {
          int site=clamp(int(round(tag[i].x*255.))-2,0,16);
          vec4 heat=uHeatColor[site];
          int code=int(round(tag[i].y*255.));
          if(uHeatBlend && code>0)heat=mix(heat,uHeatColor[min(16,code/15)],float(code%15)/28.);
          float light=dot(c,vec3(.27,.60,.13));
          float lift=.21+min(1.,light*1.65)+heat.a*.045;
          vec3 tint=heat.rgb*lift+.075*c;
          if(uHeat>=3)tint=i==7?heat.rgb*(.72+1.42*light)+.08*c:mix(.77*c,vec3(.11,.22,.29),.48);
          if(uHeat==2 && i==2)tint=mix(tint,c,.64);
          if(uHeat==2 && i==7)tint=c;
          c=tint;
        }
        if(i==0&&prop)c=tex[0].rgb;
        if(w>weight){weight=w;foremost=i;}
        lit+=c*w;
        coverage+=w;
      }
      if(pick){
        result=foremost<0?vec4(0.):vec4(tag[foremost].xy,float(foremost)/255.,1.);
        if(uHeat!=0)result.g=0.;
        return;
      }
      float alpha=clamp(coverage,0.,1.);
      lit/=max(.001,alpha);
      if(foremost>=0&&weight>.08&&!uDelta){
        float z=tex[foremost].a*(256./257.)+tag[foremost].a/257.;
        float a=contact(p,foremost,z);
        float share=smoothstep(.12,.81,weight/max(alpha,.001));
        lit*=vec3(1.)-a*mix(.31,1.,share)*vec3(.48,.61,.67);
      }
      lit+=vec3(.015,.082,.105)*silhouette*skinLevel;
      lit=clamp((lit-.205)*1.065+.201,vec3(.013,.021,.03),vec3(1.));
      // Filter premultiplied colour only, never the picking or depth buffers.
      result=vec4(lit*alpha,alpha);
    }
`;

  // The mesh attachments store packed identifiers and 16-bit depth, so
  // hardware averaging there would produce false anatomical selections.
  // Resolve colour after the depth-sorted tissue composite, along the edge.
  const antialias =
    '#version 300 es\n' +
    String.raw`
    precision highp float;
    uniform sampler2D uImage;
    uniform vec2 uTexel;
    uniform float uOrigin;
    out vec4 outputColor;
    float contrast(vec4 sampleColor){
      return dot(sampleColor,vec4(.25,.55,.20,.18));
    }
    vec4 straight(vec4 c){return vec4(c.rgb/max(.0001,c.a),c.a);}
    void main(){
      vec2 uv=(gl_FragCoord.xy-vec2(uOrigin,0.))*uTexel;
      vec4 center=texture(uImage,uv);
      float value=contrast(center);
      vec4 nw=texture(uImage,uv+uTexel*vec2(-.7,.7));
      vec4 ne=texture(uImage,uv+uTexel*vec2(.7,.7));
      vec4 sw=texture(uImage,uv+uTexel*vec2(-.7,-.7));
      vec4 se=texture(uImage,uv+uTexel*vec2(.7,-.7));
      vec4 q=vec4(contrast(nw),contrast(ne),contrast(sw),contrast(se));
      float high=max(value,max(max(q.x,q.y),max(q.z,q.w)));
      float low=min(value,min(min(q.x,q.y),min(q.z,q.w)));
      float variation=high-low;
      if(variation<max(.031,.102*high)){
        outputColor=straight(center);return;
      }
      vec2 gradient=vec2(q.y+q.w-q.x-q.z,q.x+q.y-q.z-q.w);
      float lengthSq=dot(gradient,gradient);
      vec2 tangent=vec2(gradient.y,-gradient.x)*inversesqrt(lengthSq+.00001);
      vec2 delta=uTexel*tangent;
      vec4 edge=(texture(uImage,uv-.57*delta)+texture(uImage,uv+.57*delta))*.5;
      vec4 farPair=(texture(uImage,uv-1.52*delta)+texture(uImage,uv+1.52*delta))*.5;
      vec4 spread=mix(edge,farPair,.33);
      if(contrast(spread)>=low&&contrast(spread)<=high)edge=spread;
      float contrastMask=smoothstep(.03,.24,variation);
      float strand=1.-smoothstep(.01,.32,lengthSq);
      vec4 filtered=mix(center,edge,.86*contrastMask);
      filtered=mix(filtered,(ne+nw+sw+se)*.25,contrastMask*(.085+.19*strand));
      outputColor=straight(filtered);
    }
  `;

  function material(gl, vertex, fragment) {
    const program = gl.createProgram();
    for (const [type, code] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    const result = { program };
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const { name } = gl.getActiveUniform(program, i);
      result[name.replace('[0]', '')] = gl.getUniformLocation(program, name);
    }
    return result;
  }
  // Cache the nearest lit surface, depth and element ID *per system*, so a
  // change in opacity or simulation minute does not resubmit every triangle.
  function graphics(gl, layers, overlay, rig, partOnly, cardiac) {
    // The home view stays on the static shader until the first walk.
    // Compile just the requested variant. Both use the same geometry,
    // ID attachments, camera, compositing and hit testing.
    const fragment = fs(overlay?.registerHeight, layers[4]?.gut ? S.BodyDigestive : null, false, partOnly, cardiac, rig?.skinStudy);
    let stationary, walking, lumen;
    let attachBase,
      attachRun,
      attachRide,
      mode = 0;
    function programForPose(animated, next) {
      if (!animated) return (stationary ??= material(gl, vs(), fragment));
      if (!walking) {
        walking = material(gl, vs(rig), fragment);
        for (const [i, vao] of vaos.entries()) {
          gl.bindVertexArray(vao);
          const attach = rig.attributes(gl, layers[i], buffers);
          if (!i) attachBase = attach;
        }
        gl.bindVertexArray(null);
      }
      // Running and pedaling have separate outer-skin weights. The
      // same VAO serves both comparison panes. Restore it on a switch.
      if (mode !== next && attachBase) {
        gl.bindVertexArray(vaos[0]);
        if (next === 2 && rig.rideAttributes) {
          if (attachRide) attachRide();
          else attachRide = rig.rideAttributes(gl, layers[0], buffers);
        } else if (next === 1 && rig.runAttributes) {
          if (attachRun) attachRun();
          else attachRun = rig.runAttributes(gl, layers[0], buffers);
        } else attachBase();
        gl.bindVertexArray(null);
        mode = next;
      }
      return walking;
    }
    const mix = material(gl, quad, overlay?.shader ?? compose);
    const resolve = material(gl, quad, antialias);
    const compositeTarget = gl.createFramebuffer();
    let shaded;
    const buffers = [];
    let tractBuffer, windowBuffer, windowVao, windowRevision;
    let armBuffer, armVao, armRevision;
    function upload({ vertices, indices, tract, vent, gut, lining, armPatch }) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      for (const [target, data] of [
        [gl.ARRAY_BUFFER, vertices],
        [gl.ELEMENT_ARRAY_BUFFER, indices],
      ]) {
        const b = gl.createBuffer();
        buffers.push(b);
        gl.bindBuffer(target, b);
        const stream = (tract || gut?.wallStart != null || lining || armPatch) && target === gl.ARRAY_BUFFER;
        if (stream) {
          if (armPatch) armBuffer = b;
          else if (lining) windowBuffer = b;
          else tractBuffer = b;
        }
        gl.bufferData(target, data, stream ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      }
      attributes();
      if (vent) {
        const field = gl.createBuffer();
        buffers.push(field);
        gl.bindBuffer(gl.ARRAY_BUFFER, field);
        gl.bufferData(gl.ARRAY_BUFFER, vent.offsets, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(6);
        gl.vertexAttribPointer(6, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(7);
        gl.vertexAttribPointer(7, 3, gl.FLOAT, false, 24, 12);
      }
      gl.bindVertexArray(null);
      return vao;
    }
    function attributes() {
      for (let i = 0; i < 4; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, 12 * i);
      }
    }
    // Only the static atlas can be cut. A single dynamic buffer holds
    // the most recent section even after scrubbing or changing columns.
    let sectionVao, sectionBuffer, lastSection;
    function drawSection(section) {
      if (!sectionVao) {
        sectionVao = gl.createVertexArray();
        sectionBuffer = gl.createBuffer();
        buffers.push(sectionBuffer);
        gl.bindVertexArray(sectionVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, sectionBuffer);
        attributes();
      }
      gl.bindVertexArray(sectionVao);
      if (lastSection !== section) {
        gl.bindBuffer(gl.ARRAY_BUFFER, sectionBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, section.vertices, gl.DYNAMIC_DRAW);
        lastSection = section;
      }
      gl.drawArrays(gl.TRIANGLES, 0, section.count);
    }
    // Cardiac sections, arteries and calf share one dynamic batch.
    // They are mutually exclusive, with fixed topology in each view.
    let heartVao, heartVertex, heartIndex, heartBatch, heartPhase;
    const dynamicWeights = new WeakMap();
    function drawDynamic(frame) {
      const layer = frame.layer;
      const revision = frame.revision ?? frame.pump;
      if (!heartVao) {
        heartVao = gl.createVertexArray();
        heartVertex = gl.createBuffer();
        heartIndex = gl.createBuffer();
        buffers.push(heartVertex, heartIndex);
        gl.bindVertexArray(heartVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, heartVertex);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, heartIndex);
        attributes();
      }
      gl.bindVertexArray(heartVao);
      // Switching between cycling and a swallow must not allocate a new
      // weight buffer, or reuse joint attributes from the previous mesh.
      if (layer.weights) {
        const attach = dynamicWeights.get(layer.weights);
        if (attach) attach();
        else dynamicWeights.set(layer.weights, rig.attributes(gl, layer, buffers));
      }
      // Paired speeds use different vertex banks but identical indices.
      if (heartBatch !== layer.indices) {
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, layer.indices, gl.STATIC_DRAW);
        heartBatch = layer.indices;
        heartPhase = -1;
      }
      if (heartPhase !== revision) {
        gl.bindBuffer(gl.ARRAY_BUFFER, heartVertex);
        gl.bufferData(gl.ARRAY_BUFFER, layer.vertices, gl.DYNAMIC_DRAW);
        heartPhase = revision;
      }
      gl.drawElements(gl.TRIANGLES, layer.indices.length, gl.UNSIGNED_INT, 0);
      if (frame.cap?.count) drawSection(frame.cap);
    }
    // The cutaway has its own topology, allocated only on first use.
    // Camera, breath, site and comparison changes reuse its index buffer.
    function drawLining(wave) {
      const layer = S.BodyDigestive.build().cutaway(wave);
      if (!windowVao) {
        windowVao = upload({ ...layer, lining: true });
      } else if (windowRevision !== layer.revision) {
        gl.bindBuffer(gl.ARRAY_BUFFER, windowBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, layer.vertices);
      }
      windowRevision = layer.revision;
      gl.bindVertexArray(windowVao);
      gl.drawElements(gl.TRIANGLES, layer.indices.length, gl.UNSIGNED_INT, 0);
    }
    // The posed shoulder has one private skin VAO. Replaying fingers
    // updates the dual quaternions while the arm buffer stays resident.
    function bindArm(pose) {
      const layer = S.HandBody.surface(layers[0], pose);
      if (!armVao) {
        armVao = upload(layer);
        gl.bindVertexArray(armVao);
        rig.attributes(gl, layer, buffers);
      } else {
        gl.bindVertexArray(armVao);
        if (armRevision !== layer.revision) {
          gl.bindBuffer(gl.ARRAY_BUFFER, armBuffer);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, layer.vertices);
        }
      }
      armRevision = layer.revision;
    }
    const vaos = layers.map(upload);
    const props = new Map();
    function propBuffer(layer) {
      // Dimension changes can create many new stair assemblies. Limit
      // the vertex arrays as well as the CPU geometry cached by that rig.
      if (!props.has(layer)) {
        if (rig.maxProps > 0 && props.size >= rig.maxProps) {
          const [old, entry] = props.entries().next().value;
          gl.deleteVertexArray(entry.vao);
          for (const b of entry.owned) {
            gl.deleteBuffer(b);
            buffers.splice(buffers.indexOf(b), 1);
          }
          props.delete(old);
        }
        const start = buffers.length;
        const vao = upload(layer);
        gl.bindVertexArray(vao);
        rig.attributes(gl, layer, buffers);
        props.set(layer, { vao, owned: buffers.slice(start) });
      }
      return props.get(layer).vao;
    }
    gl.disable(gl.DITHER);
    gl.clearColor(0, 0, 0, 0);
    const target = gl.createFramebuffer(),
      cursor = gl.createFramebuffer();
    const single = gl.createTexture(),
      depth = gl.createRenderbuffer();
    const pixel = new Uint8Array(4);
    gl.bindTexture(gl.TEXTURE_2D, single);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, cursor);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, single, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    let textures = [],
      w = 0,
      h = 0,
      last = '',
      cachedPose = null,
      vesselPane = 0,
      pulse = -1,
      storage = null,
      wall = '',
      isolated = false,
      air = -1;
    // All columns reuse the geometry attachments. Keep the exact camera
    // of each column as well as its pose for re-picking after a draw.
    let activeSlot = -1;
    const shown = [],
      shownFrame = [];
    function resize(width, height, columns) {
      if (w === width && h === height && gl.canvas.width === width * columns) return;
      w = width;
      gl.canvas.width = w * columns;
      h = gl.canvas.height = height;
      for (const t of textures) gl.deleteTexture(t);
      textures = [0, 1].map((i) => {
        const texture = gl.createTexture();
        const tex = gl.TEXTURE_2D_ARRAY;
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(tex, texture);
        gl.texStorage3D(tex, 1, gl.RGBA8, w, h, layers.length);
        gl.texParameteri(tex, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(tex, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(tex, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(tex, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return texture;
      });
      if (shaded) gl.deleteTexture(shaded);
      shaded = gl.createTexture();
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, shaded);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, compositeTarget);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shaded, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Insufficient graphics memory');
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      last = '';
    }
    // The atlas fits in x ±.335 m, y .00..1.72, z -.136..+.157.
    // Project a padded box to avoid eight-layer compositing on empty pixels.
    let crop;
    function screenBounds(f) {
      const { m, scale } = f;
      const cx = w / 2 + f.x * scale,
        cy = h / 2 + f.y * scale;
      const dx = (0.36 * Math.abs(m[0]) + 0.88 * Math.abs(m[3]) + 0.19 * Math.abs(m[6])) * scale + 4;
      const dy = (0.36 * Math.abs(m[1]) + 0.88 * Math.abs(m[4]) + 0.19 * Math.abs(m[7])) * scale + 4;
      const x = Math.max(0, Math.floor(cx - dx)),
        y = Math.max(0, Math.floor(cy - dy));
      return [
        x,
        y,
        Math.max(0, Math.ceil(Math.min(w, cx + dx)) - x),
        Math.max(0, Math.ceil(Math.min(h, cy + dy)) - y),
      ];
    }
    function present(offset = 0) {
      // Clear the presentation buffer on the first column only.
      if (offset === 0) gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(crop[0] + offset, crop[1], crop[2], crop[3]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
    }
    function composite(x = -1, y = -1, offset = 0) {
      const pick = x >= 0;
      gl.useProgram(mix.program);
      gl.bindFramebuffer(gl.FRAMEBUFFER, pick ? cursor : compositeTarget);
      gl.viewport(0, 0, pick ? 1 : w, pick ? 1 : h);
      gl.uniform2i(mix.uPick, x, y);
      if (pick) {
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return pixel[0] + 256 * pixel[1];
      }
      present();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(resolve.program);
      gl.uniform1i(resolve.uImage, 2);
      gl.uniform2f(resolve.uTexel, 1 / w, 1 / h);
      gl.uniform1f(resolve.uOrigin, offset);
      gl.viewport(offset, 0, w, h);
      present(offset);
      return 0;
    }
    function draw(f, s, slot = 0, columns = 1, show = true) {
      let draws = 2; // composite and edge resolve, plus any tissues redrawn below
      resize(f.width, f.height, columns);
      shownFrame[slot] = f;
      shown.length = columns;
      shown[slot] = s;
      activeSlot = slot;
      const transform = [f.x, f.y, f.sx, f.sy];
      const mask = layerMask(s);
      const animated = !!(rig && s.pose);
      const organ = s.voidFrame ?? s.swallowFrame;
      const key = f.m
        .concat(
          transform,
          mask,
          s.plane,
          s.aperture,
          s.layerSplit?.only ? splitBounds(s.layerSplit, w, h) : null,
          animated,
          s.chest?.shown,
          s.diaphragmOnly,
          s.muscleOnly,
          s.surfaces?.join("|"),
          s.footScan,
          s.airwayOnly,
          s.gutMode,
          s.heart?.mode,
          s.arteries?.layer.triangles,
          s.limb?.layer.triangles,
          s.limb?.revision,
          !!s.regional,
          !!s.skinStudy,
          !!s.voidFrame,
          !!s.swallowFrame,
        )
        .join('/');
      // Synchronized views share a camera, pose and union of the systems.
      // Redraw a moving mesh once per frame, then composite each view.
      // Thermal and response views reuse an immutable articulated pose when
      // the user changes a reading. Other modes can mutate a pose in place.
      const immutable = s.regional || s.immutablePose;
      const all =
        key !== last || (animated && (immutable ? s.pose !== cachedPose : s.sharedMask == null || !slot));
      cachedPose = immutable ? s.pose : null;
      const field = s.regional?.tissue >= 3 ? s.regional.tissue : 0;
      const switchVessels = vesselPane !== field;
      vesselPane = field;
      // Animated limb positions can extend beyond the reference box.
      if (all) crop = animated || s.limb ? [0, 0, w, h] : screenBounds(f);
      const tract = layers[4]?.tract;
      const open = !animated && s.gastricOpen && s.wave;
      const waveKey = s.wave ? [s.wave.index, s.wave.angle, open ? s.wave.mark : ''].join('/') : '';
      const changed = organ
        ? heartBatch !== organ.layer.indices || heartPhase !== organ.revision
        : (tract && (storage !== s.bladder || isolated !== s.tractOnly)) || waveKey !== wall;
      const arterialChange =
        s.arteries && (heartBatch !== s.arteries.layer.indices || heartPhase !== s.arteries.revision);
      if (all || s.pump !== pulse || s.air !== air || changed || arterialChange || switchVessels) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.viewport(0, 0, w, h);
        gl.enable(gl.DEPTH_TEST);
        // Keep the more expensive optical material off the common path.
        const mesh = s.voidFrame
          ? (lumen ??= material(gl, vs(), fs(false, null, true)))
          : programForPose(animated, s.pose?.riding ? 2 : s.pose?.motionSkin || s.pose?.running ? 1 : 0);
        gl.useProgram(mesh.program);
        gl.uniformMatrix3fv(mesh.uRot, false, f.m);
        gl.uniform4fv(mesh.uFrame, transform);
        gl.uniform2f(mesh.uMotion, s.pump, s.chest ? 0 : s.air);
        gl.uniform4f(mesh.uExpansion, s.chest?.x ?? 1, s.chest?.y ?? 1, s.chest?.z ?? 1, s.chest?.t ?? 0);
        gl.uniform4fv(mesh.uPlane, s.plane);
        const ap = s.aperture;
        if (ap) gl.uniform4f(mesh.uAperture, ap[0], h - ap[1], ap[2], ap[3]);
        else gl.uniform4f(mesh.uAperture, 0, 0, 0, 0);
        gl.uniform1f(mesh.uKeep, ap?.[4] ?? 0);
        const [only, column, row] = splitBounds(s.layerSplit, w, h);
        gl.uniform3f(mesh.uPartClip, only, column, h - row);
        if (s.voidFrame) {
          gl.uniform4fv(mesh.uOutlet, s.voidFrame.motion);
          gl.uniform4fv(mesh.uLumen, s.voidFrame.lens);
        }
        gl.uniform1f(mesh.uProximal, s.hand?.proximal ?? 0);
        gl.uniform1f(mesh.uFootScan, s.footScan || 0);
        if (mesh.uRegional) gl.uniform1i(mesh.uRegional, +!!s.regional);
        if (mesh.uSkinCentre) {
          const mark = s.skinStudy;
          if (mark) {
            gl.uniform4f(mesh.uSkinCentre, ...mark.bounds.center, 1);
            gl.uniform3fv(mesh.uSkinAxis, mark.normal);
          } else gl.uniform4f(mesh.uSkinCentre, 0, 0, 0, 0);
        }
        if (mesh.uSipLevel) gl.uniform1f(mesh.uSipLevel, s.swallowFrame ? s.swallowFrame.level || -1 : 0);
        if (mesh.uAntrum) gl.uniform1f(mesh.uAntrum, s.swallowFrame ? -200 : s.wave?.x ?? 0);
        if (animated) rig.uniforms(gl, mesh, s.pose);
        for (let i = 0; i < layers.length; i++) {
          if (
            !all &&
            !(i === 4 && changed) &&
            !(i === 6 && s.pump !== pulse) &&
            !(i === 5 && s.air !== air) &&
            !(i === 7 && (arterialChange || switchVessels))
          )
            continue;
          for (let j = 0; j < 2; j++)
            gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + j, textures[j], 0, i);
          if (!last && i === 0 && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
            throw Error('Insufficient graphics memory');
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          if (mask & (1 << i)) {
            if (i === 4 && organ) {
              drawDynamic(organ);
              draws++;
              continue;
            }
            if ((i === 1 && s.limb) || (i === 6 && s.heart) || (i === 7 && s.arteries)) {
              drawDynamic(s.heart ?? s.arteries ?? s.limb);
              draws += s.heart?.cap?.count ? 2 : 1;
              continue;
            }
            // In the duct view the independent depth attachment ordinarily
            // used for nerves carries the translucent pancreatic exterior.
            // Reuse the original surface and IDs, with no duplicate mesh.
            const shell = i === 3 && s.gutMode === 'duct';
            const pass = shell ? 4 : i;
            let count = layers[pass].indices.length;
            if (layers[i].vent && S.Thorax.only(s, i)) count = layers[i].vent.limit;
            if (i === 4 && tract) {
              if (s.tractOnly) count = tract.limit;
              // Replace the small vertex range before articulation. The
              // torso, indices, per-joint attributes and IDs stay bound.
              if (storage !== s.bladder) {
                gl.bindBuffer(gl.ARRAY_BUFFER, tractBuffer);
                gl.bufferSubData(gl.ARRAY_BUFFER, tract.offset, tract.vertices(s.bladder));
              }
            }
            if (i === 4 && open) {
              drawLining(s.wave);
              wall = waveKey;
              draws++;
              continue;
            }
            const { gut } = layers[pass];
            let first = 0;
            if (i === 1 && s.muscleOnly) {
              [first, count] = partRanges(layers[i]).get(s.muscleOnly) || [0, 0];
            }
            if (gut && s.gutMode) {
              [first, count] = gut.range(shell ? 'shell' : s.gutMode, layers[pass].tract?.limit || 0);
            }
            if (gut && i === 4 && wall !== waveKey) {
              gl.bindBuffer(gl.ARRAY_BUFFER, tractBuffer);
              gl.bufferSubData(gl.ARRAY_BUFFER, 4 * gut.wallStart, gut.surface(s.wave).vertices);
              wall = waveKey;
            }
            if (pass === 0 && s.pose?.gesture) bindArm(s.pose);
            else gl.bindVertexArray(vaos[pass]);
            if (s.surfaces?.[i]) {
              for (const [idx, n] of surfaceSpans(layers[pass], s.surfaces[i])) {
                gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, idx * 4);
                draws++;
              }
            } else if (i === 7 && field) {
              for (const [idx, n] of S.ThermalMesh.vessels(layers[i], field).spans) {
                gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, idx * 4);
                draws++;
              }
            } else {
              gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
              draws++;
            }
            if (i === 4 && tract && !animated && !s.gutMode) {
              const section = tract.section(s.bladder, s.plane);
              if (section) {
                drawSection(section);
                draws++;
              }
            }
          }
          if (i === 0 && animated && s.pose.props) {
            const layer = s.pose.props;
            gl.bindVertexArray(propBuffer(layer));
            gl.drawElements(gl.TRIANGLES, layer.indices.length, gl.UNSIGNED_INT, 0);
            draws++;
          }
        }
        last = key;
        pulse = s.pump;
        isolated = s.tractOnly;
        storage = mask & 16 && !organ ? s.bladder : null;
        air = s.air;
        gl.bindVertexArray(null);
        gl.disable(gl.DEPTH_TEST);
      }
      gl.useProgram(mix.program);
      gl.uniform1i(mix.uColor, 0);
      gl.uniform1i(mix.uTags, 1);
      gl.uniform4fv(mix.uFrame, transform);
      gl.uniform2f(mix.uSize, w, h);
      gl.uniformMatrix3fv(mix.uRot, false, f.m);
      if (overlay) overlay.uniforms(gl, mix, s);
      else {
        gl.uniform1fv(mix.uLevels, s.levels);
        const split = s.layerSplit;
        if (split) {
          // The same test at pixel centres is used for picking and CPU
          // rendering. Framebuffer Y is bottom-up in WebGL.
          const [, xCut, yCut] = splitBounds(split, w, h);
          gl.uniform4f(mix.uSplit, xCut, yCut, +outerSkin(s, split.levels), +split.reveal);
          gl.uniform4fv(mix.uAlternate, split.levels);
        } else gl.uniform4f(mix.uSplit, w, h, 0, 0);
        gl.uniform1fv(mix.uEffects, s.effects);
        gl.uniform4fv(mix.uMeal, s.meal || [-2, 0, 0, 0]);
        gl.uniform1f(mix.uCut, s.cut);
        gl.uniform1i(mix.uReveal, +s.reveal);
        gl.uniform1i(mix.uWalking, +animated);
        if (animated) gl.uniform4fv(mix.uBind, s.pose.coordinates);
        gl.uniform1i(mix.uOuterSkin, +outerSkin(s));
        gl.uniform1i(mix.uDelta, +s.delta);
        gl.uniform1i(mix.uFocus, s.focus);
        gl.uniform1i(mix.uPart, s.part);
        gl.uniform1i(mix.uSite, s.spot?.target || 0);
        gl.uniform1i(mix.uArterialOnly, s.arterialOnly ? 1 : 0);
        gl.uniform4fv(mix.uArch, s.arch || [0, 0, 0, 0]);
        gl.uniform1i(mix.uResponse, s.response?.oral ? 2 : s.response ? 1 : 0);
        if (s.response) {
          gl.uniform4uiv(mix.uTissues, s.response.words);
          gl.uniform4fv(mix.uResponseSignal, s.response.signals);
        }
        gl.uniform1i(mix.uHeat, s.regional?.tissue ?? 0);
        if (s.regional) {
          gl.uniform1i(mix.uHeatBlend, +s.regional.blend);
          gl.uniform4fv(mix.uHeatColor, s.regional.palette);
        }
        gl.uniform1i(mix.uPerfusion, s.tissues ? 1 : 0);
        if (s.tissues) {
          gl.uniform4uiv(mix.uTissues, s.tissues.words);
          gl.uniform4fv(mix.uPerfusionColor, s.tissues.rgba);
        }
        if (s.spot) {
          gl.uniform4f(mix.uProbe, ...s.spot.position, s.spot.radius);
          gl.uniform3fv(mix.uDye, s.spot.color);
        }
        gl.uniform3f(mix.uPulse, s.beat, pulse, air);
      }
      if (show) composite(-1, -1, slot * w);
      return draws;
    }
    function dispose() {
      if (sectionVao) gl.deleteVertexArray(sectionVao);
      if (windowVao) gl.deleteVertexArray(windowVao);
      if (heartVao) gl.deleteVertexArray(heartVao);
      if (armVao) gl.deleteVertexArray(armVao);
      for (const v of vaos) gl.deleteVertexArray(v);
      for (const { vao } of props.values()) gl.deleteVertexArray(vao);
      for (const b of buffers) gl.deleteBuffer(b);
      for (const t of [...textures, single, shaded]) if (t) gl.deleteTexture(t);
      for (const fb of [target, cursor, compositeTarget]) gl.deleteFramebuffer(fb);
      gl.deleteRenderbuffer(depth);
      for (const m of [stationary, walking, lumen, mix, resolve]) if (m) gl.deleteProgram(m.program);
    }
    return {
      draw,
      dispose,
      pick(x, y, slot) {
        // Rebind the requested instant for identification without changing
        // any displayed pixels. A beating heart need not occupy the same IDs.
        if (slot !== activeSlot) draw(shownFrame[slot], shown[slot], slot, shown.length, false);
        return composite(x, h - 1 - y);
      },
    };
  }

  // A small Gouraud rasterizer keeps real mesh selection, layers and the
  // orthographic camera available when WebGL 2 is blocked. It works on the
  // same geometry and uses a separate depth buffer for each tissue.
  // The software renderer and section contours share the same model-space
  // pose. The final two outputs rotate the surface normal about the y axis.
  function pose(x, y, z, kind, pump, air, out) {
    let co = 1,
      si = 0;
    if (kind === 6) {
      x *= 1 - 0.025 * air;
      y += 0.042 * air * Math.max(1.44 - y, 0);
      z -= 0.038 * air * (z + 0.03);
    } else if (kind === 7 && pump) {
      const r = clip((1.338 - y) / 0.092, 0, 1),
        apex = r * r * (3 - 2 * r);
      const angle = pump * (apex * 0.18 - 0.045);
      co = Math.cos(angle);
      si = Math.sin(angle);
      const size = 1 - pump * (0.044 + 0.06 * apex),
        d = x - 0.012,
        e = z - 0.025;
      x = 0.012 + size * (d * co - e * si);
      z = 0.025 + size * (e * co + d * si);
      y = 1.338 + (y - 1.338) * (1 - 0.107 * pump);
    }
    out[0] = x;
    out[1] = y;
    out[2] = z;
    out[3] = co;
    out[4] = si;
  }
  function projectVertices(layer, out, f, pump, air, plane, proximal = 0, foot = 0, bind = null, skinStudy = null) {
    const tmp = new Float64Array(5);
    const v = layer.vertices,
      m = f.m;
    for (let i = 0, j = 0; i < v.length; i += 12, j += 8) {
      let x = v[i],
        y = v[i + 1],
        z = v[i + 2],
        a = v[i + 3],
        b = v[i + 4],
        c = v[i + 5];
      const kind = v[i + 10] >> 12;
      if ((kind === 6 && air) || (kind === 7 && pump)) {
        pose(x, y, z, kind, pump, air, tmp);
        x = tmp[0];
        y = tmp[1];
        z = tmp[2];
        const previous = a;
        a = previous * tmp[3] - c * tmp[4];
        c = previous * tmp[4] + c * tmp[3];
      }
      out[j + 7] =
        kind === 23
          ? 1
          : kind === 30
            ? v[i + 6] + plane[3]
            : plane[0] * x + plane[1] * y + plane[2] * z + plane[3];
      if (proximal) out[j + 7] = Math.min(out[j + 7], proximal - v[i + 7]);
      if (foot) out[j + 7] = Math.min(out[j + 7], Math.sign(foot) * bind[i], Math.abs(foot) - bind[i + 1]);
      y -= center;
      out[j] = f.width * 0.5 + f.scale * (m[0] * x + m[3] * y + m[6] * z + f.x) - 0.5;
      out[j + 1] = f.height * 0.5 - f.scale * (m[1] * x + m[4] * y + m[7] * z + f.y) - 0.5;
      out[j + 2] = m[2] * x + m[5] * y + m[8] * z + (kind === 30 && plane[3] < 0.4 ? 0.003 : 0);
      const nz = m[2] * a + m[5] * b + m[8] * c;
      const sign = nz < 0 ? -1 : 1;
      const nx = (m[0] * a + m[3] * b + m[6] * c) * sign,
        ny = (m[1] * a + m[4] * b + m[7] * c) * sign;
      const front = Math.abs(nz);
      const edge = (1 - front) * (1 - front),
        ao = v[i + 11];
      const key = clip(0.3 + 0.7 * (-nx * 0.61 + ny * 0.64 + front * 0.45), 0, 1);
      const back = Math.max(0, nx * 0.2 - ny * 0.6 + front * 0.73);
      const gain = (0.24 + 0.76 * ao) * (0.19 + key * 0.92);
      const half = Math.max(0, -nx * 0.357 + ny * 0.377 + front * 0.855);
      const flank = Math.max(0, nx * 0.86 + ny * 0.16 - front * 0.37);
      const highlight = 65 * half ** 32 * ao;
      const rim = edge * 30 + flank * flank * 72;
      const rgb = v[i + 9] | 0;
      let red = (rgb >> 16) * (gain + 0.12 * back + 0.13 * (1 - key)) + highlight + 0.34 * rim;
      let green = ((rgb >> 8) & 255) * (gain * 0.95 + 0.2 * back) + highlight * 0.92 + 0.84 * rim;
      let blue = (rgb & 255) * (gain * 0.91 + 0.28 * back) + highlight * 0.82 + rim;
      if (kind === 28 || kind === 29) {
        const grain = 0.035 * Math.sin(1301 * v[i + 6] + 136 * v[i + 7] + 673 * v[i + 8]) + 1;
        red *= grain;
        green *= grain;
        blue *= grain;
        if (kind === 28) {
          red += 0.45 * highlight;
          green += 0.38 * highlight;
          blue += 0.35 * highlight;
        }
      }
      if (kind === 5 && v[i + 8] === 4) {
        red += 64;
        green += 51;
        blue += 21;
      }
      if (kind === 1) {
        red = 31 * gain + edge * 61 + highlight;
        green = 84 * gain + edge * 160 + rim;
        blue = 109 * gain + edge * 175 + rim;
        if (skinStudy && bind) {
          const p = skinStudy.bounds.center;
          const radius = Math.hypot(bind[i] - p[0], bind[i + 1] - p[1], bind[i + 2] - p[2]);
          const t = 1 - smooth(.123, .177, radius);
          const shade = gain * (.7 + .3 * smooth(.018, .024, radius));
          red += t * (209 * shade + 23 * back + highlight * .62 - red);
          green += t * (145 * shade + 19 * back + highlight * .47 - green);
          blue += t * (112 * shade + 20 * back + highlight * .44 - blue);
        }
      } else if (kind === 36 || kind === 37) {
        // The CPU window uses the same inner surface and ring. Darken
        // deep tissue and preserve the boundary when seen edge on.
        const factor = kind === 37 ? 0.98 : 0.89 + 0.28 * ny;
        red = (rgb >> 16) * factor + 0.39 * highlight;
        green = ((rgb >> 8) & 255) * factor + 0.62 * highlight + 0.35 * rim;
        blue = (rgb & 255) * factor + 0.65 * highlight + 0.38 * rim;
      } else if (kind === 16 || kind === 17) {
        const boundary = 1 - smooth(0.1, 2.3, Math.min(v[i + 6], v[i + 7]));
        const fluid = kind === 17;
        red = fluid ? 27 + 69 * boundary : 220 + 35 * boundary;
        green = fluid ? 151 + 63 * boundary : 118 + 53 * boundary;
        blue = fluid ? 147 + 58 * boundary : 87 + 47 * boundary;
      }
      if (kind >= 18 && kind <= 20) {
        const px = v[i + 6],
          py = v[i + 7],
          pz = v[i + 8];
        if (kind === 18) {
          const t =
            Math.hypot(0.86 * (px - 14), py - 3) -
            0.23 * pz +
            1.65 * Math.sin(0.28 * pz + Math.sin(0.13 * px) + 1);
          const ripple = Math.sin(0.13 * px + 0.21 * py + 0.18 * pz);
          const fold =
            0.5 -
            0.5 *
              Math.cos(
                0.91 * t +
                  0.95 * Math.cos(0.21 * px + 0.12 * py) +
                  ripple +
                  0.69 * Math.sin(0.2 * px - 0.12 * pz + ripple),
              );
          red = red * (0.62 + 0.49 * fold) + 16;
          green = green * (0.44 + 0.58 * fold);
          blue = blue * (0.43 + 0.67 * fold);
        } else if (kind === 19) {
          green += 36 - 19 * pz;
          blue += 27 - 18 * pz;
        }
      }
      if (kind === 21) {
        const thread = Math.sin(v[i + 8]);
        red += thread * 9 + 12 * back;
        green += thread * 4;
        blue += thread * 3;
      } else if (kind === 23 && v[i + 6]) {
        red = red * 0.73 + 66;
        green = green * 0.66 + 46;
        blue = blue * 0.67 + 39;
      }
      out[j + 3] = red;
      out[j + 4] = green;
      out[j + 5] = blue;
      out[j + 6] =
        kind === 8
          ? v[i + 6]
          : kind === 1
            ? edge
            : kind === 5
              ? v[i + 8] / 255
              : kind >= 18 && kind <= 20
                ? 1 / 255
                : kind === 9 || kind === 10
                  ? 1
                  : 0;
    }
  }

  function rasterize(layer, p, w, h, { depth, ids, rgba }, clear = true, site = null, regional = false, ap = null, hit = null, pane = null) {
    if (clear) ids.fill(0);
    const faces = layer.indices,
      v = layer.vertices;
    for (let k = 0; k < faces.length; k += 3) {
      const a = faces[k] * 8,
        b = faces[k + 1] * 8,
        c = faces[k + 2] * 8;
      const da = p[a + 7],
        db = p[b + 7],
        dc = p[c + 7];
      if (da < 0 && db < 0 && dc < 0) continue;
      const x = p[a],
        y = p[a + 1],
        z = p[a + 2],
        x1 = p[b],
        x2 = p[c],
        y1 = p[b + 1],
        y2 = p[c + 1];
      const left = Math.max(0, Math.ceil(Math.min(x, x1, x2))),
        right = Math.min(w - 1, Math.floor(Math.max(x, x1, x2)));
      if (left > right) continue;
      const top = Math.max(0, Math.ceil(Math.min(y, y1, y2))),
        bottom = Math.min(h - 1, Math.floor(Math.max(y, y1, y2)));
      if (top > bottom) continue;
      const dx = x1 - x,
        dy = y1 - y,
        sx = x2 - x,
        sy = y2 - y;
      const det = dx * sy - sx * dy;
      if (Math.abs(det) < 0.000001) continue;
      const dv = sy / det,
        dw = -dy / det;
      const crosses = da < 0 || db < 0 || dc < 0;
      const feather = crosses
        ? clip(
            Math.abs(dv * (db - da) + dw * (dc - da)) + Math.abs((-sx * (db - da) + dx * (dc - da)) / det),
            0.00005,
            0.003,
          )
        : 0;
      // Interpolate the signed distance at each fragment. Tinting only
      // nearby vertices leaves gaps on either side of long edges.
      const ia = faces[k] * 12,
        ib = faces[k + 1] * 12,
        ic = faces[k + 2] * 12;
      const cut = ap && (v[ia + 10] & 4095) !== ap[4];
      const masked = pane && (v[ia + 10] & 4095) !== Math.abs(pane[0]);
      if (masked && (pane[0] > 0 ? right < pane[1] && bottom < pane[2] : left >= pane[1] || top >= pane[2]))
        continue;
      const measure = site != null && v[ia + 10] >> 12 >= 18;
      let ha, hb, hc, aa;
      if (measure) {
        ha = v[ia + 6] - site;
        hb = v[ib + 6] - site;
        hc = v[ic + 6] - site;
        aa = clip(
          Math.abs(dv * (hb - ha) + dw * (hc - ha)) + Math.abs((dx * (hc - ha) - sx * (hb - ha)) / det),
          0.08,
          2,
        );
      }
      for (let j = top; j <= bottom; j++) {
        let f = (left - x) * dv - ((j - y) * sx) / det,
          g = (left - x) * dw + ((j - y) * dx) / det;
        for (let u = left, t = j * w + left; u <= right; u++, t++, f += dv, g += dw) {
          const e = 1 - f - g;
          if (f < 0 || g < 0 || e < 0) {
            // No later sample on this row can reenter these half-planes.
            if ((f < 0 && dv <= 0) || (g < 0 && dw <= 0)) break;
            continue;
          }
          // Clip before the depth test. Otherwise a superficial tissue
          // could hide a selected structure in the very same layer.
          if (masked && (u >= pane[1] || j >= pane[2]) === (pane[0] < 0)) continue;
          const d = e * z + f * p[b + 2] + g * p[c + 2];
          if (ids[t] && d <= depth[t]) continue;
          let light = 1;
          if (cut) {
            const r2 = (u + 0.5 - ap[0]) ** 2 + (j + 0.5 - ap[1]) ** 2;
            if (r2 < ap[2] * ap[2]) {
              if (d > ap[3]) continue;
              light -= 0.38 * (1 - smooth(0, 0.22, 1 - Math.sqrt(r2) / ap[2])) + 0.21 * smooth(0.01, 0.16, ap[3] - d);
            }
          }
          const dist = crosses ? e * da + f * db + g * dc : 1;
          if (dist < 0) continue;
          const edge = dist < 0.005 ? 1 - smooth(0.0003, 0.0003 + 1.45 * feather, dist) : 0;
          depth[t] = d;
          if (hit) {
            hit[t * 2] = k;
            hit[t * 2 + 1] = Math.round(f * 65535) | (Math.round(g * 65535) << 16);
          }
          ids[t] = regional
            ? S.ThermalMesh.tagged(
                e * v[ia] + f * v[ib] + g * v[ic],
                e * v[ia + 1] + f * v[ib + 1] + g * v[ic + 1],
                e * v[ia + 2] + f * v[ib + 2] + g * v[ic + 2],
              )
            : v[ia + 10] & 4095;
          const q = t * 4;
          const red = e * p[a + 3] + f * p[b + 3] + g * p[c + 3];
          const green = e * p[a + 4] + f * p[b + 4] + g * p[c + 4];
          const blue = e * p[a + 5] + f * p[b + 5] + g * p[c + 5];
          if (edge || light !== 1) {
            rgba[q] = light * (red + edge * 0.71 * (161 - red));
            rgba[q + 1] = light * (green + edge * 0.71 * (241 - green));
            rgba[q + 2] = light * (blue + edge * 0.71 * (241 - blue));
          } else {
            rgba[q] = red;
            rgba[q + 1] = green;
            rgba[q + 2] = blue;
          }
          rgba[q + 3] = 255 * (e * p[a + 6] + f * p[b + 6] + g * p[c + 6]);
          if (measure && e * v[ia + 7] + f * v[ib + 7] + g * v[ic + 7] < 0) {
            const mark = 1 - smooth(0.24, 0.3 + 0.95 * aa, Math.abs(e * ha + f * hb + g * hc));
            rgba[q] += (151 - rgba[q]) * mark;
            rgba[q + 1] += (255 - rgba[q + 1]) * mark;
            rgba[q + 2] += (235 - rgba[q + 2]) * mark;
          }
        }
      }
    }
  }
  function smooth(lo, hi, x) {
    const v = clip((x - lo) / (hi - lo), 0, 1);
    return v * v * (3 - 2 * v);
  }

  function compositeImage(f, s, buffers, image, selection, finish) {
    const contact = finish?.shadows(f);
    const { width: w, height: h, m } = f,
      order = new Uint8Array(8),
      opacity = new Float32Array(8);
    const basis = s.pose?.coordinates;
    const pulse = s.beat + 0.32;
    const phase = pulse - Math.floor(pulse) - 0.5;
    const wave = Math.exp(-78 * phase * phase);
    const skin = buffers[0],
      split = s.layerSplit,
      column = split?.axis === 'x' ? Math.ceil(w * split.at - 0.5) : w,
      rowStart = split?.axis === 'y' ? w * Math.ceil(h * split.at - 0.5) : w * h,
      secondSkin = split && outerSkin(s, split.levels),
      firstSkin = outerSkin(s),
      data = image.data;
    data.fill(0);
    selection.fill(0);
    for (let t = 0; t < selection.length; t++) {
      // Most of a full-body frame is empty. Skip depth sorting and the
      // eight opacity writes only when all geometry buffers are empty.
      if (!(skin.ids[t] | buffers[1].ids[t] | buffers[2].ids[t] | buffers[3].ids[t] |
        buffers[4].ids[t] | buffers[5].ids[t] | buffers[6].ids[t] | buffers[7].ids[t])) continue;
      let count = 0;
      const eye = buffers[3].ids[t] && buffers[3].rgba[t * 4 + 3] > 127;
      const prop = skin.ids[t] === 4095;
      const alt = split && (t >= rowStart || t % w >= column);
      const levels = alt ? split.levels : s.levels;
      const first = (alt ? secondSkin : firstSkin) && !eye && !prop && skin.ids[t] ? 1 : 0;
      for (let i = 0; i < 8; i++) {
        if (!buffers[i].ids[t] || (!levels[i] && !(i === 0 && prop))) {
          opacity[i] = 0;
          continue;
        }
        const tissue = s.tissues?.codes[buffers[i].ids[t]];
        opacity[i] = tissue ? s.tissues.rgba[tissue * 4 - 1] : levels[i];
        let j = count++;
        while (j > first && buffers[order[j - 1]].depth[t] < buffers[i].depth[t]) {
          order[j] = order[j - 1];
          j--;
        }
        order[j] = i;
      }
      if (!count) continue;
      const q = t * 4,
        x = ((t % w) + 0.5 - w * 0.5) / f.scale - f.x,
        yy = (h * 0.5 - 0.5 - Math.floor(t / w)) / f.scale - f.y,
        depth = skin.ids[t] ? skin.depth[t] : 0;
      let y = center + x * m[3] + yy * m[4] + depth * m[5];
      let bx = m[0] * x + m[1] * yy + depth * m[2],
        bz = m[6] * x + m[7] * yy + depth * m[8];
      if (basis) {
        const neck = smooth(1.38, 1.49, y);
        const torso = basis[12] * bx + basis[13] * y + basis[14] * bz + basis[15];
        const hx = basis[0] * bx + basis[1] * y + basis[2] * bz + basis[3];
        const hy = basis[4] * bx + basis[5] * y + basis[6] * bz + basis[7];
        const hz = basis[8] * bx + basis[9] * y + basis[10] * bz + basis[11];
        y = torso + (hy - torso) * neck;
        bx += (hx - bx) * neck;
        bz += (hz - bz) * neck;
      }
      let edge = skin.ids[t] ? skin.rgba[q + 3] / 255 : 0;
      if (skin.ids[t] && (!skin.ids[t - 1] || !skin.ids[t + 1] || !skin.ids[t - w] || !skin.ids[t + w]))
        edge = 0.94;
      const taper =
        (1 - smooth(0.022, 0.068, Math.abs(bx))) * (1 - smooth(0.045, 0.095, Math.abs(y - 0.739)));
      edge *= 1 - 0.85 * taper;
      if (y > 1.57 && y < 1.62 && skin.ids[t]) {
        const orbit = Math.hypot((Math.abs(bx + 0.0006) - 0.0304) / 0.02, (y - 1.5959) / 0.013);
        edge *= 1 - 0.97 * (1 - smooth(0.75, 1.19, orbit)) * smooth(0.05, 0.067, bz);
      }
      if (opacity[2] && opacity[0] && buffers[2].rgba[q + 3] > 127 && buffers[2].depth[t] > skin.depth[t])
        opacity[2] *= 1 - smooth(0.04, 0.5, levels[0]);
      if (alt ? split.reveal : s.reveal) {
        const side = smooth(s.cut - 0.009, s.cut + 0.009, x);
        const face = smooth(1.445, 1.538, y) * (1 - smooth(1.598, 1.649, y));
        const skull = smooth(1.596, 1.65, y);
        const neck = smooth(1.365, 1.465, y) * (1 - smooth(1.51, 1.56, y));
        const pelvis =
          smooth(0.661, 0.795, y) * (1 - smooth(0.805, 0.88, y)) * (1 - smooth(0.048, 0.11, Math.abs(x)));
        const cavity = Math.max(
          1 - smooth(0.72, 1.07, Math.sqrt((x / 0.164) ** 2 + ((y - 1.142) / 0.346) ** 2)),
          opacity[4] || opacity[5] || opacity[6]
            ? smooth(0.84, 1, y) * (1 - smooth(1.42, 1.49, y)) * 0.91
            : 0,
        );
        opacity[0] = Math.min(
          1,
          opacity[0] *
            (0.46 +
              1.38 * face +
              0.14 * neck +
              0.48 * pelvis +
              0.1 * (1 - side) +
              edge * 0.68 -
              0.22 * cavity),
        );
        if (buffers[3].rgba[q + 3] < 128) opacity[3] *= 1 - 0.92 * face;
        opacity[4] *= (1 - 0.93 * face) * smooth(0.76, 0.86, y);
        opacity[1] *= Math.min(
          1,
          Math.max(0.76 * pelvis, (0.34 + 0.62 * side) * (1 - 0.908 * cavity) * (1 - 0.84 * skull)) *
            (1 + neck * 0.46),
        );
        opacity[2] *= (0.98 - 0.23 * side) * (1 - 0.7 * cavity) * (1 - 0.83 * skull);
        opacity[7] *= (1 - 0.46 * side) * (1 - 0.34 * cavity);
        if (opacity[7]) opacity[1] *= 0.24 + 0.49 * side;
        if (opacity[6]) {
          opacity[2] *= 0.21;
          opacity[5] *= 0.2;
          opacity[7] *= 0.47;
        }
        if (opacity[3] && y > 1.575) opacity[2] *= 0.55;
      }
      if (prop) opacity[0] = 1;
      let a = 0,
        red = 0,
        green = 0,
        blue = 0,
        foremost = -1,
        best = 0;
      for (let j = 0; j < count; j++) {
        const i = order[j],
          buffer = buffers[i],
          v = buffer.rgba,
          weight = (1 - a) * opacity[i];
        if (weight < 0.001) continue;
        if (weight > best) {
          foremost = i;
          selection[t] = s.regional ? buffer.ids[t] & 255 : buffer.ids[t];
          best = weight;
        }
        let r = v[q],
          g = v[q + 1],
          b = v[q + 2];
        if (!i) {
          const k = 1 - 0.78 * taper;
          r = r * k + edge * 28;
          g = g * k + edge * 77;
          b = b * k + edge * 94;
        }
        const tissue = s.tissues?.codes[buffer.ids[t]];
        if (tissue) {
          const palette = s.tissues.rgba,
            k = (tissue - 1) * 4;
          const light = 35.7 + 1.08 * (0.27 * r + 0.6 * g + 0.13 * b);
          r = 0.16 * r + light * palette[k];
          g = 0.16 * g + light * palette[k + 1];
          b = 0.16 * b + light * palette[k + 2];
        }
        if (i === 7 && s.arch) {
          const code = v[q + 3],
            l = 0.27 * r + 0.6 * g + 0.13 * b;
          if (!code) {
            r *= 0.95;
            g *= 0.95;
            b *= 0.95;
          } else {
            const t = (code - 32) / 191,
              d = Math.abs(t - s.arch[1]);
            const lit = smooth(0.008, 0.025, d);
            const glow = Math.exp(-93 * d * d);
            const lead = (235 + 0.36 * l) * (1 - lit);
            const k = t < 0.5 ? 0 : 1,
              width = Math.abs(t - k);
            const u = smooth(0.008, 0.017, width);
            const ring =
              (222 + 0.65 * l) * (1 - u) + u * s.arch[k + 2] * 176 * Math.exp(-176 * width * width);
            r = (lit * (r + 138 * glow) + lead) * u + (k ? 1 : 0.17) * ring;
            g = (lit * (g + 77 * glow) + 0.97 * lead) * u + (k ? 0.66 : 0.98) * ring;
            b = (lit * (b + 31 * glow) + 0.77 * lead) * u + (k ? 0.26 : 0.85) * ring;
          }
        } else if (i === 7 && v[q + 3] > 127) {
          const artery = r > b;
          r += (artery ? 97 : 8) * wave;
          g += (artery ? 32 : 28) * wave;
          b += (artery ? 12 : 59) * wave;
        }
        if (i === 6 && !s.heart) r += s.pump * 31;
        if (i === 5) {
          g += 14 * (1 - s.air);
          b += 16 * (1 - s.air);
        }
        const lum = r * 0.27 + g * 0.6 + b * 0.13;
        let signal = i === 7 && s.arterialOnly && v[q + 3] < 128 ? 0 : s.effects[i];
        if (s.meal) {
          const role = v[q + 3];
          if (i === 4) signal = role >= 1 && role <= 3 ? s.meal[role - 1] : 0;
          else if (i === 7) signal = role > 127 ? 0 : s.meal[3];
        }
        const er = signal > 0 ? 1 : 0.05,
          eg = signal > 0 ? 0.32 : 0.75,
          eb = signal > 0 ? 0.12 : 1;
        if (s.delta) {
          const k = 0.9 * Math.sqrt(Math.abs(signal)),
            strength = k * (74 + 0.98 * lum);
          r = (0.48 * lum + 4) * (1 - k) + er * strength;
          g = (0.71 * lum + 12) * (1 - k) + eg * strength;
          b = (0.83 * lum + 16) * (1 - k) + eb * strength;
        } else {
          const strength = 33 * Math.abs(signal);
          r += strength * er;
          g += strength * eg;
          b += strength * eb;
        }
        if (s.focus === i) {
          r = r * 1.14 + 7;
          g = g * 1.14 + 13;
          b = b * 1.14 + 16;
        } else if (s.focus >= 0) {
          r = r * 0.68 + 0.15 * lum;
          g = g * 0.68 + 0.22 * lum;
          b = b * 0.68 + 0.25 * lum;
        }
        if (s.part === buffer.ids[t]) {
          r = r * 0.68 + 103;
          g = g * 0.68 + 90;
          b = b * 0.68 + 56;
        }
        if (s.spot && s.spot.target === buffer.ids[t]) {
          const { position: pos, radius, color } = s.spot;
          const yy = (h * 0.5 - 0.5 - Math.floor(t / w)) / f.scale - f.y;
          const zz = buffer.depth[t];
          const d =
            Math.hypot(
              m[0] * x + m[1] * yy + m[2] * zz - pos[0],
              center + m[3] * x + m[4] * yy + m[5] * zz - pos[1],
              m[6] * x + m[7] * yy + m[8] * zz - pos[2],
            ) / radius;
          const band = 0.92 * (1 - smooth(0.027, 0.074, Math.abs(d - 1)));
          const opacity = 0.92 * (1 - smooth(0.84, 0.99, d));
          const tint = opacity * (176 + 0.59 * lum);
          r = (r * (1 - opacity) + color[0] * tint) * (1 - band) + 224 * band;
          g = (g * (1 - opacity) + color[1] * tint) * (1 - band) + 250 * band;
          b = (b * (1 - opacity) + color[2] * tint) * (1 - band) + 255 * band;
        }
        if (s.response?.oral && !prop) {
          const { signals, codes } = s.response,
            ids = buffer.ids,
            id = ids[t],
            k = 4 * codes[id],
            part = Math.sqrt(Math.min(1, Math.max(0, signals[k]))),
            selected = signals[k + 1],
            blend = signals[k + 2] * (0.72 + 0.18 * selected),
            dim = 1 - 0.36 * signals[k + 3] * (1 - selected),
            gray = 0.27 * r + 0.6 * g + 0.13 * b,
            lum = (25.5 + 1.16 * gray) * blend,
            quiet = 1 - 0.85 * blend,
            dr = 0.19 + 0.81 * part,
            dg = 0.61 + 0.01 * part,
            db = 0.85 - 0.74 * part;
          r = dim * (quiet * (0.54 * gray + 5.1) + lum * dr);
          g = dim * (quiet * (0.77 * gray + 12.495) + lum * dg);
          b = dim * (quiet * (0.91 * gray + 19.89) + lum * db);
          if (selected) {
            // As in the atlas shader, use the neighbouring part IDs
            // within this depth layer. Never wrap to the opposite edge.
            const edge = (t % w && ids[t - 1] !== id) || (t % w < w - 1 && ids[t + 1] !== id) ||
              (t >= w && ids[t - w] !== id) || (t < ids.length - w && ids[t + w] !== id);
            const rim = 255 * (0.045 + 0.052 * part + (edge ? 0.52 : 0));
            r += rim * (0.45 + (dr - 0.45) * part);
            g += rim * (0.77 + (dg - 0.77) * part);
            b += rim * (0.88 + (db - 0.88) * part);
          }
        } else if (s.response && !prop) {
          const signals = s.response.signals,
            k = 4 * s.response.codes[buffer.ids[t]],
            value = signals[k],
            selected = signals[k + 1],
            extent = Math.sqrt(Math.abs(value)) * (0.5 + 0.5 * selected),
            retain = signals[k + 2] * (0.15 + 0.40 * extent),
            dim = 1 - 0.36 * signals[k + 3] * (1 - selected),
            gray = 0.27 * r + 0.6 * g + 0.13 * b,
            mix = extent * (0.57 + 0.17 * selected),
            light = mix * (30.6 + 1.16 * gray) + selected * extent * (11.475 + 13.26 * extent),
            rim = selected * (1 - extent) * (11.475 + 13.26 * extent),
            base = dim * ((1 - mix) * retain + 0.24 * mix),
            rest = (1 - mix) * (1 - retain);
          r = base * r + dim * (rest * (0.54 * gray + 5) + light * (value < 0 ? 0.13 : 1) + 0.45 * rim);
          g = base * g + dim * (rest * (0.77 * gray + 12) + light * (value < 0 ? 0.7 : 0.41) + 0.77 * rim);
          b = base * b + dim * (rest * (0.91 * gray + 20) + light * (value < 0 ? 1 : 0.135) + 0.88 * rim);
        }
        if (s.regional && !prop) {
          const { tissue: layer, palette, blend } = s.regional;
          const k = 4 * ((buffer.ids[t] & 255) - 2),
            code = blend ? buffer.ids[t] >> 8 : 0;
          const q = 4 * Math.floor(code / 15),
            w = (code % 15) / 28;
          const luma = 0.27 * r + 0.6 * g + 0.13 * b;
          const light =
            layer >= 3
              ? 0.72 * 255 + 1.42 * luma
              : 0.21 * 255 +
                Math.min(255, luma * 1.65) +
                0.045 * 255 * ((1 - w) * palette[k + 3] + w * palette[q + 3]);
          if (layer >= 3 && i !== 7) {
            r = 0.4004 * r + 13;
            g = 0.4004 * g + 27;
            b = 0.4004 * b + 35;
          } else if (layer !== 2 || i !== 7) {
            const mix = layer === 2 && i === 2 ? 0.36 : 1,
              base = 1 - 0.925 * mix;
            r = ((1 - w) * palette[k] + w * palette[q]) * light * mix + base * r;
            g = ((1 - w) * palette[k + 1] + w * palette[q + 1]) * light * mix + base * g;
            b = ((1 - w) * palette[k + 2] + w * palette[q + 2]) * light * mix + base * b;
          }
        }
        if (prop && i === 0) {
          r = v[q];
          g = v[q + 1];
          b = v[q + 2];
        }
        red += weight * r;
        green += weight * g;
        blue += weight * b;
        a += weight;
      }
      if (!a) continue;
      if (contact && best > 0.08) {
        const shadow = contact(buffers[foremost], t, t % w, Math.floor(t / w));
        const shade = shadow * (0.31 + 0.69 * smooth(0.12, 0.81, best / a));
        red *= 1 - 0.48 * shade;
        green *= 1 - 0.61 * shade;
        blue *= 1 - 0.67 * shade;
      }
      data[q] = (red * 1.065) / a - 4;
      data[q + 1] = (green * 1.065) / a - 4;
      data[q + 2] = (blue * 1.065) / a - 4;
      data[q + 3] = 255 * a;
    }
    finish?.resolve(image, selection);
  }
  // The moving meal marker shares atlas surfaces and part IDs. Its
  // digestive route uses an index subset, so it can use the same depth
  // pass. Keep other diagnostic palettes and custom organ shaders separate.
  function plainAtlas(s, comparison = false) {
    const pairedPose = comparison && (s.pose?.riding || s.pose?.motionSkin);
    const tracer = s.liveMotion && (s.response?.oral || !s.response);
    return !s.depthRay && !s.regional && !s.tissues && !s.arch && !s.arteries && !s.spot &&
      (!s.response || tracer) && (!s.delta || comparison) && !s.meal && !s.heart && !s.pedaling && !s.hand && !s.achilles &&
      !s.limb && (!s.pose || s.liveMotion || pairedPose) && !s.voidFrame && !s.gastricOpen && !s.aperture &&
      (!s.gutMode || (tracer && s.gutMode === 'route' && !s.wave)) &&
      !s.window3d && (!s.plane || (!s.plane[0] && !s.plane[1] && !s.plane[2] && s.plane[3] > 0));
  }
  function softwareRenderer(canvas, layersFor, overlay, rig) {
    const ctx = canvas.getContext('2d');
    let scratch = new Float32Array(0);
    let buffers,
      finishing,
      heartHits,
      previewAA,
      selection,
      image,
      stamp = '',
      cachedPose = null,
      vesselPane = 0,
      pump = -1,
      storage = null,
      isolated = false,
      air = -1,
      circulation = -1;
    function draw(f, s, slot = 0, columns = 1) {
      const layers = layersFor(s);
      const w = f.width,
        h = f.height,
        n = w * h;
      if (!image || w * columns !== canvas.width || w !== image.width || h !== canvas.height) {
        canvas.width = w * columns;
        canvas.height = h;
        buffers = layers.map(() => ({
          depth: new Float32Array(n),
          ids: new Uint16Array(n),
          rgba: new Uint8ClampedArray(n * 4),
        }));
        selection = Array.from({ length: columns }, () => new Uint16Array(n));
        image = ctx.createImageData(w, h);
        heartHits = previewAA = null;
        finishing = null;
        stamp = '';
      }
      const mask = layerMask(s);
      const animated = !!(rig && s.pose);
      const organ = s.voidFrame ?? s.swallowFrame;
      const refined = !!(s.studio && S.BodyFinish && !overlay && !s.draft && plainAtlas(s, columns === 2));
      const finish = refined ? (finishing ??= S.BodyFinish.create(n)) : null;
      const key = f.m
        .concat(
          f.x,
          f.y,
          f.scale,
          mask,
          s.plane,
          s.aperture,
          s.layerSplit?.only ? splitBounds(s.layerSplit, w, h) : null,
          refined,
          animated,
          s.chest?.shown,
          s.diaphragmOnly,
          s.muscleOnly,
          s.surfaces?.join("|"),
          s.footScan,
          s.airwayOnly,
          s.gutMode,
          s.heart?.mode,
          s.arteries?.layer.triangles,
          s.limb?.layer.triangles,
          s.limb?.revision,
          !!s.regional,
          !!s.skinStudy,
          !!s.voidFrame,
          !!s.swallowFrame,
          s.wave?.index,
          s.wave?.angle,
          s.gastricOpen,
          s.gastricOpen ? s.wave?.mark : null,
        )
        .join('/');
      const immutable = s.regional || s.immutablePose;
      const freshPose =
        animated && (immutable ? stamp !== key || s.pose !== cachedPose : s.sharedMask == null || !slot);
      cachedPose = immutable ? s.pose : null;
      const field = s.regional?.tissue >= 3 ? s.regional.tissue : 0;
      const switchVessels = vesselPane !== field;
      vesselPane = field;
      for (let i = 0; i < layers.length; i++) {
        const shell = i === 3 && s.gutMode === 'duct';
        const row =
          i === 4 && organ
            ? organ.layer
            : i === 1 && s.limb
              ? s.limb.layer
              : i === 7 && s.arteries
                ? s.arteries.layer
                : i === 6 && s.heart
                  ? s.heart.layer
                  : i === 4 && !animated && s.gastricOpen && s.wave
                    ? S.BodyDigestive.build().cutaway(s.wave)
                    : layers[shell ? 4 : i];
        const tract = row.tract;
        const changed =
          (i === 4 && organ && storage !== organ.revision) ||
          (tract && (storage !== s.bladder || isolated !== s.tractOnly));
        if (
          !changed &&
          !freshPose &&
          stamp === key &&
          !(i === 7 && switchVessels) &&
          !(i === 7 && s.arteries && circulation !== s.arteries.revision) &&
          !(i === 6 && pump !== s.pump) &&
          !(i === 5 && air !== s.air)
        )
          continue;
        if (!(mask & (1 << i))) {
          if (stamp !== key || (i === 0 && animated)) buffers[i].ids.fill(0);
          continue;
        }
        let source = tract ? tract.project(s.bladder, s.tractOnly) : row;
        if (row.gut && s.gutMode)
          source = row.gut.project(source, shell ? 'shell' : s.gutMode, s.wave, tract?.limit || 0);
        if (row.vent) source = row.vent.project(source, s.chest, S.Thorax.only(s, i));
        if (s.surfaces?.[i]) source = surfaceSubset(source, s.surfaces[i]);
        if (i === 1 && s.muscleOnly) {
          const [start, count] = partRanges(source).get(s.muscleOnly) || [0, 0];
          source = {
            ...source,
            bindSource: source.bindSource || source,
            indices: source.indices.subarray(start, start + count),
            triangles: count / 3,
          };
        }
        const legacyAir = s.chest ? 0 : s.air;
        const layer = animated ? rig.deform(source, s.pose, s.pump, legacyAir) : source;
        // A local shell warp does not articulate the myocardium. Apply
        // its native contraction once, as in the WebGL vertex program.
        if (scratch.length < layer.count * 8) scratch = new Float32Array(layer.count * 8);
        projectVertices(
          layer,
          scratch,
          f,
          animated && !rig.nativeHeart ? 0 : s.pump,
          animated ? 0 : legacyAir,
          s.plane,
          s.hand?.proximal,
          s.footScan,
          layers[i].vertices,
          s.skinStudy,
        );
        if (s.trim) {
          // A retained layer may extend further than the nominal pose.
          // Before committing pixels, verify the actual posed vertices
          // plus a three-pixel halo. Projection is affine on each face.
          for (let k = 0; k < layer.count * 8; k += 8) {
            if (scratch[k] < 3 || scratch[k] >= w - 3) return -1;
          }
        }
        if (overlay?.registerHeight) {
          const bind = layers[i].vertices;
          // The fourth interpolant is the undeformed height here. The
          // software overlay derives silhouettes from the depth buffer.
          for (let k = 0, j = 6; k < bind.length; k += 12, j += 8)
            scratch[j] = Math.abs(bind[k]) < 0.194 ? Math.min(1, bind[k + 1]) : 1;
        }
        const native = i === 6 && s.heart && S.BodyFinish;
        const capture = finish && i > 0 && i < 7 ? finish.begin() : null;
        if (native) heartHits ??= new Uint32Array(n * 2);
        rasterize(
          // A close-up garment can split skin faces along narrow seams.
          // Use those posed vertices and indices together for the skin.
          i === 7 && field ? S.ThermalMesh.subset(source, field) :
            i === 0 && layer.indices !== source.indices ? layer : source,
          scratch,
          w,
          h,
          buffers[i],
          true,
          i === 4 && !animated && s.gastricOpen ? s.wave?.x : null,
          !!s.regional,
          s.aperture,
          native ? heartHits : capture,
          s.layerSplit?.only ? splitBounds(s.layerSplit, w, h) : null,
        );
        // Follow the posed normals while keeping material coordinates in
        // bind space. Otherwise muscle grain swims as the leg swings.
        if (capture) {
          const surface = animated ? {
            indices: source.indices, vertices: layer.vertices,
            bindSource: i === 4 && s.swallowFrame ? source : source.bindSource ?? source,
            swallow: i === 4 ? s.swallowFrame : null,
          } : source;
          finish.finish(buffers[i], surface, f);
        }
        if (i === 6 && s.heart?.cap?.count) {
          const cap = s.heart.cap;
          if (scratch.length < cap.count * 8) scratch = new Float32Array(cap.count * 8);
          projectVertices(cap, scratch, f, 0, 0, [0, 0, 0, 1]);
          // Unlike the live walls, these triangles have no bind surface.
          // The extra interpolant distinguishes myocardium on the cut.
          if (native) {
            for (let k = 0; k < cap.count; k++)
              scratch[k * 8 + 6] = cap.vertices[k * 12 + 6] ? 1 : 254 / 255;
          }
          rasterize(cap, scratch, w, h, buffers[i], false);
        }
        if (native) S.BodyHeart.finish(buffers[i], row, heartHits, f);
        if (tract && !animated && !s.gutMode) {
          const section = tract.section(s.bladder, s.plane);
          if (section) {
            if (scratch.length < section.count * 8) scratch = new Float32Array(section.count * 8);
            projectVertices(section, scratch, f, 0, 0, [0, 0, 0, 1]);
            rasterize(section, scratch, w, h, buffers[i], false);
          }
        }
      }
      if (freshPose && s.pose.props) {
        // WebGL handles these optional offsets through aRegistration and
        // aExcursion. Apply the same chest field before CPU skinning.
        const props = s.pose.props;
        const item = rig.deform(props.vent ? props.vent.project(props, s.chest, false) : props, s.pose);
        if (scratch.length < item.count * 8) scratch = new Float32Array(item.count * 8);
        projectVertices(item, scratch, f, 0, 0, s.plane);
        const hit = finish && rig.finishProps ? finish.begin() : null;
        rasterize(item, scratch, w, h, buffers[0], false, null, false, null, hit);
        if (hit) rig.finishProps(buffers[0], props, hit, f);
      }
      stamp = key;
      circulation = s.arteries?.revision ?? -1;
      pump = s.pump;
      isolated = s.tractOnly;
      storage = mask & 16 ? (organ?.revision ?? s.bladder) : null;
      air = s.air;
      if (overlay) overlay.paint(f, s, buffers[0], image, selection[slot]);
      else compositeImage(f, s, buffers, image, selection[slot], finish);
      if (s.smoothPreview || (s.heart && S.BodyFinish)) {
        previewAA ??= new Uint8ClampedArray(4 * n);
        S.BodyFinish.resolve(image.data, selection[slot], w, h, previewAA);
      }
      ctx.putImageData(image, slot * w, 0);
    }
    // The software preview presents a complete frame (one or two panels)
    // in one paint. Each ID buffer travels with its matching colour buffer.
    function playback(f, s) {
      const { width, height } = f;
      const pipeline = s.playback;
      const layers = layersFor(s);
      const columns = s.reference ? 2 : 1;
      if (!pipeline || !s.chest || !layers.every((row) => row.vent)) return false;
      const pair = pipeline.present(f, s, layers, {
        center, clip, pose, projectVertices, rasterize, smooth, outerSkin, compositeImage,
        deform: S.Thorax.deform,
        ...(s.liveMotion ? { skin: S.GaitRig.preview.skin, rgb: S.GaitRig.preview.rgb } : {}),
        edge: S.BodyFinish.edge,
        resolve: S.BodyFinish.resolve,
      });
      if (!pair || image?.width !== width || image?.height !== height || canvas.width !== columns * width)
        return false;
      for (const [i, pane] of pair.entries()) {
        ctx.putImageData(new ImageData(pane.pixels, width, height), width * i, 0);
        selection[i] = pane.ids;
      }
      return true;
    }
    return {
      draw,
      playback,
      software: true,
      pick: (x, y, slot) => selection[slot][y * image.width + x],
      dispose() {
        buffers = finishing = heartHits = previewAA = null;
        selection = null;
        image = null;
      },
    };
  }
  function create(host, options = {}) {
    const { layers: allLayers, byId, parts, ranges } = anatomy();
    // Regional studies need only the exterior. Their pixel IDs refer to
    // published sampling regions, separate from the atlas part namespace.
    const overlay = options.skinOverlay;
    function bodyLayers(rows) {
      const anatomy = options.digestive ? S.BodyDigestive.layers(rows) : rows;
      const base = options.tract ? S.BodyTract.layers(anatomy) : anatomy;
      return options.thorax ? S.Thorax.layers(base) : base;
    }
    function breathe(s, reference = false) {
      s.pump = wave(s.beat);
      s.air = expiration(s.breath, s.tidal);
      s.limb = s.hand ?? s.achilles ?? s.pedaling ?? s.effortLimb;
      if (s.limb) {
        if (s.hand) s.plane = s.hand.plane;
        s.levels = s.effortLimb?.levels ?? [0, 1, 0, 0, 0, 0, 0, 0];
        s.reveal = false;
        s.pose = s.pedaling?.pose ?? s.effortLimb?.pose ?? null;
        s.pump = s.air = 0;
        return;
      }
      if (s.heart) {
        s.heart = S.BodyHeart.scene(s.heart.mode, s.pump, s.heart.depth, reference);
        s.levels = S.BodyHeart.levels;
        s.plane = s.heart.clip;
        s.reveal = false;
        s.pose = null;
        return;
      }
      if (s.arteries) {
        const { run, emphasis, branches, hot, phase = s.beat, onset = 0 } = s.arteries;
        s.tissues ??= s.arteries.tissues;
        s.arteries = S.PulseMesh.mesh().frame({ run, phase, emphasis, branches, hot, onset }, projection.scale);
        s.reveal = false;
        s.pose = null;
        s.levels = s.tissues?.levels ?? S.PulseMesh.levels;
        s.diaphragmOnly = false;
        s.air = 0;
        // Register to the atlas at rest for the fixed arterial paths.
        if (options.thorax) s.chest = S.Thorax.expansion(0);
        return;
      }
      if (options.thorax) s.chest = s.tidal > 0 ? S.Thorax.frame(s.breath, s.tidal) : S.Thorax.expansion(0);
    }
    // A specimen panel always supplies a posed local mesh. Keep the
    // limb depth slot and avoid uploading unrelated static anatomy there.
    const fixed = options.partOnly
      ? keys.map(() => ({ count: 0, triangles: 0, vertices: new Float32Array(0), indices: new Uint32Array(0) }))
      : overlay ? allLayers.slice(0, 1) : options.studyLayers;
    // The software heart uses its own dynamic positions and section caps.
    // Bind chest, digestive and urinary fields on the first body draw, even
    // when the first interaction is a drag with the reduced geometry.
    let layers = fixed, reduced = fixed;
    const isolated = (s) => s?.heart && layerMask(s) === (1 << 6);
    function fullLayers(s) {
      if (!layers && isolated(s)) return allLayers;
      return (layers ??= bodyLayers(allLayers));
    }
    function previewLayers(s) {
      if (!reduced && isolated(s)) return allLayers;
      return (reduced ??= bodyLayers(anatomy(true).layers));
    }
    const shaderErrors = [];
    let lost = false;
    let canvas,
      engine,
      backend,
      w = 0,
      h = 0,
      projection,
      request,
      drawCalls = 0,
      frames = 0;
    let small, preview, active, auxiliary, auxCanvas, auxMode = '';
    let settledFrame = null;
    let inset = 0;
    function dropAux() {
      auxiliary?.dispose();
      auxCanvas?.remove();
      auxiliary = auxCanvas = null;
      auxMode = '';
    }
    function mount(fallback) {
      engine?.dispose();
      dropAux();
      preview?.dispose();
      small?.remove();
      preview = small = active = null;
      canvas?.remove();
      canvas = host.ownerDocument.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText = 'display:block;width:100%;height:100%';
      const gl = fallback
        ? null
        : canvas.getContext('webgl2', {
            antialias: false,
            premultipliedAlpha: false,
            preserveDrawingBuffer: true,
            alpha: true,
            powerPreference: 'low-power',
          });
      if (gl) {
        // A covered body or a depth-sorted CPU view may never use WebGL.
        // Detect the backend now but only upload layer buffers on a GL draw.
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        let gpu;
        engine = {
          software: ext && /swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)),
          contextLost: () => gl.isContextLost(),
          dispose: () => gpu?.dispose(),
          pick: (...args) => gpu?.pick(...args) ?? 0,
          draw(...args) {
            if (!gpu) {
              try {
                gpu = graphics(gl, fullLayers(), overlay, options.rig, options.partOnly, options.cardiac);
              } catch (err) {
                shaderErrors.push(String(err.message || err));
                gl.getExtension('WEBGL_lose_context')?.loseContext();
                throw err; // The draw handler remounts and replays in Canvas 2D.
              }
            }
            return gpu.draw(...args);
          },
        };
        backend = engine.software ? 'WebGL 2 · software' : 'WebGL 2';
        canvas.addEventListener('webglcontextlost', (event) => {
          event.preventDefault();
          if (event.target !== canvas || !request) return;
          lost = true;
          mount(true);
          draw(...request);
          options.fallback?.();
        });
      } else {
        backend = 'Canvas 2D';
        engine = softwareRenderer(canvas, fullLayers, overlay, options.rig);
      }
      host.appendChild(canvas);
    }
    function draw(view = initialView(), snapshot = {}, moving = false, fullWidth = false) {
      const width = host.clientWidth,
        height = host.clientHeight;
      if (!width || !height) return;
      request = [{ ...view }, { ...snapshot }, moving];
      // Avoid queueing expensive software WebGL frames while dragging on
      // machines without an accelerated context. Release restores all IDs.
      // On an emulated GPU the full fragment program runs for every
      // overlapping triangle, including occluded tissue. For the ordinary
      // atlas retain the full mesh and shade after depth testing instead.
      // Special-purpose study shaders and real GPUs stay on their path.
      const scope = !!(snapshot.depthRay && engine.software && S.DepthRaster);
      // The signed A/B overlay is also implemented by compositeImage.
      // On software WebGL the first comparison would otherwise compile the
      // entire GL pipeline, then shade every occluded triangle in each arm.
      // Keep sending custom study layers and hardware GL down their own paths.
      const compare = !!(engine.software && snapshot.reference && snapshot.delta);
      const regular = options.studio && S.BodyFinish && !overlay && !options.studyLayers &&
        plainAtlas(snapshot, compare) && (!snapshot.reference || plainAtlas(snapshot.reference, compare));
      // The arterial mesh already contains pressure and time colors.
      // Shading its nearest surfaces on CPU also skips the many hidden
      // fragments behind an enlarged abdomen on emulated WebGL.
      const cpuAtlas = (regular || !!snapshot.arteries) && backend === 'WebGL 2 · software';
      const mode = scope ? 'deferred' : cpuAtlas ? 'anatomy' : '';
      if (auxMode !== mode) {
        dropAux();
        if (mode) {
          auxCanvas = canvas.cloneNode(false);
          auxiliary = scope ? S.DepthRaster.create(auxCanvas) : softwareRenderer(auxCanvas, fullLayers, overlay, options.rig);
          host.insertBefore(auxCanvas, canvas);
          auxMode = mode;
        }
      }
      const coarse = moving && engine.software && !scope;
      if (coarse && cpuAtlas) snapshot.playback?.emulated?.();
      if (auxCanvas) auxCanvas.style.display = coarse ? 'none' : 'block';
      if (coarse && !preview) {
        small = canvas.cloneNode(false);
        preview = softwareRenderer(small, previewLayers, overlay, options.rig);
        host.appendChild(small);
      }
      active = coarse ? preview : auxiliary || engine;
      if (small) small.style.display = coarse ? 'block' : 'none';
      canvas.style.display = active === engine ? 'block' : 'none';
      const settledPixels = cpuAtlas && !regular ? 430000 : regular && engine.software ? 664000 :
        backend === 'Canvas 2D' ? 430000 : engine.software ? 810000 : 1230000;
      // Retain the normal playback/drag budget. Explicit inspection spends
      // its extra pixels only on settled frames. CPU layers share a buffer
      // across panels, so bound both its per-panel size and the pair total.
      const inspect = !moving && snapshot.liveMotion && snapshot.highDetail;
      const detailedPixels = engine.software ? (snapshot.reference ? 2220000 : 1260000) : 3360000;
      const limit = inspect ? detailedPixels : scope
        ? moving ? 84000 : 620000
        : coarse ? options.motionPixels || snapshot.playback?.pixels?.() || 140000 : options.pixels || settledPixels;
      // A walking figure occupies only the centre of the day view.
      // Spend the CPU preview budget on that interval. Keep the original
      // CSS projection for labels, ray casting, panning and foot contacts.
      inset = 0;
      if (coarse && !fullWidth && snapshot.dayPose && snapshot.pose?.track &&
          !snapshot.pose.props && !snapshot.reference && !snapshot.playback && !snapshot.systems) {
        const px = height / 1.825;
        const span = snapshot.pose.running ? 1.58 : 1.16;
        const region = Math.max(0.80, (span + 2 * Math.abs(view.x)) * view.zoom);
        inset = Math.max(0, Math.floor((width - region * px) / 2) - 5);
        if (inset < width * 0.05) inset = 0;
      }
      const buffered = width - 2 * inset;
      if (coarse) {
        const widthCSS = inset ? buffered + 'px' : '100%';
        const leftCSS = inset ? inset + 'px' : '';
        if (small.style.width !== widthCSS) small.style.width = widthCSS;
        if (small.style.left !== leftCSS) small.style.left = leftCSS;
      }
      const ratio = Math.min(
        coarse || (scope && moving) ? 1 : Math.max(inspect ? 2.5 : 1.85, root.devicePixelRatio || 1),
        Math.sqrt(limit / buffered / height),
        3500 / buffered,
        3500 / height,
      );
      const systems = !snapshot.reference && snapshot.systems?.length === 3 ? snapshot.systems : null;
      const columns = systems ? systems.length : snapshot.reference ? 2 : 1;
      w = Math.max(1, Math.round((buffered * ratio) / columns));
      h = Math.max(1, Math.round(height * ratio));
      projection = { ...frame(view, width / columns, height), columns };
      const s = {
        levels: presets.state,
        effects: [0, 0, 0, 0, 0, 0, 0, 0],
        cut: 0,
        plane: [0, 0, 0, 1],
        reveal: true,
        delta: false,
        focus: -1,
        part: 0,
        beat: 0,
        breath: 0.38,
        ...snapshot,
        draft: moving,
        trim: inset > 0,
        studio: regular,
        smoothPreview: regular && coarse && !!(snapshot.playback || snapshot.liveMotion),
      };
      breathe(s);
      try {
        const f = frame(view, w, h);
        if (s.window3d) {
          // Both backends clip before updating the depth or picking attachments.
          const { point, radius, id, solo } = s.window3d;
          const [x, y, z] = f.project(point);
          s.aperture = [x, y, radius * f.scale, solo ? -2 : z - 0.000001, id];
        }
        drawCalls = 0;
        if (coarse && regular && s.playback && (snapshot.reference || s.liveMotion) && active.playback(f, s)) {
          drawCalls = columns;
        } else if (systems) {
          const sharedMask = systems.reduce((mask, pane) => mask | visibleLayers(pane.levels), 0);
          for (const [i, { levels, reveal }] of systems.entries()) {
            drawCalls += active.draw(f, { ...s, levels, reveal, sharedMask }, i, columns) ?? 1;
          }
        } else {
          if (snapshot.reference) {
            const other = { ...s, ...snapshot.reference };
            breathe(other, true);
            const left = other.camera ? frame(other.camera, w, h) : f;
            // With matched thermal cameras only the composited field
            // differs. One full-depth pass suffices for both palettes.
            if (
              s.regional &&
              other.regional &&
              s.pose === other.pose &&
              left.x === f.x &&
              left.y === f.y &&
              left.sx === f.sx &&
              left.sy === f.sy &&
              left.m.every((v, i) => v === f.m[i])
            ) {
              s.sharedMask = other.sharedMask = visibleLayers(s.levels) | visibleLayers(other.levels);
            }
            drawCalls += active.draw(left, other, 0, columns) ?? 1;
          }
          const count = active.draw(f, s, columns - 1, columns);
          if (count === -1 && inset) return draw(view, snapshot, moving, true);
          drawCalls += count ?? 1;
        }
      } catch (err) {
        if (backend === 'Canvas 2D') throw err;
        console.warn('3D', err);
        mount(true);
        options.fallback?.();
        return draw(view, snapshot, moving);
      }
      settledFrame = null;
      if (inspect) {
        // These are the scales used by the actual draw buffers. Rounding
        // w and h independently makes a CSS camera estimate less accurate.
        const scales = [frame(view, w, h).scale];
        if (snapshot.reference) scales.unshift(frame(snapshot.reference.camera ?? view, w, h).scale);
        settledFrame = { canvas: auxiliary && active === auxiliary ? auxCanvas : canvas, scales };
      }
      frames++;
      return projection;
    }
    function pick(x, y) {
      if (
        !projection ||
        x < 0 ||
        y < 0 ||
        x >= projection.width * projection.columns ||
        y >= projection.height
      )
        return null;
      const col = Math.floor(x / projection.width);
      const local = x - col * projection.width - inset;
      const span = projection.width - 2 * inset;
      if (local < 0 || local >= span) return null;
      const px = Math.floor((w * local) / span);
      const id = active.pick(px, Math.floor((h * y) / projection.height), col);
      if (request?.[1].regional) return id >= 2 && id < 19 ? { region: id - 2 } : null;
      if (overlay) return id ? { region: id - 2 } : null;
      return request?.[1].heart ? (S.CardiacMotion.model().byId.get(id) ?? null) : byId[id] || null;
    }
    function dispose() {
      request = null;
      projection = null;
      engine.dispose();
      dropAux();
      preview?.dispose();
      small?.remove();
      canvas.remove();
    }
    mount(options.software);
    return {
      draw,
      pick,
      dispose,
      inspection: () => settledFrame,
      find: (key) => ranges.get(key),
      info: () => ({
        backend,
        surfaceBackend: auxiliary && active === auxiliary
          ? 'Canvas 2D · ' + auxMode
          : preview && active === preview ? 'Canvas 2D · preview' : backend,
        frames,
        w: w * (projection?.columns ?? 1),
        previewInset: inset,
        columns: projection?.columns ?? 1,
        h,
        drawCalls,
        triangleCount: (layers || allLayers).reduce((n, layer) => n + layer.triangles, 0),
        contextLost: lost || Boolean(engine.contextLost?.()),
        shaderErrors: [...shaderErrors],
        parts: parts.length,
        software: Boolean(engine.software),
      }),
    };
  }
  S.Body = Object.freeze({
    create,
    anatomy,
    groupFaces,
    partRanges,
    splitBounds,
    frame,
    detailView,
    wave,
    motionGLSL,
    expiration,
    pose,
    initialView,
    // Shared indexed rasterizer and WebGL program builder for small study meshes.
    rasterize,
    material,
    presets,
    keys,
    colors,
    metrics,
  });
})(typeof window !== 'undefined' ? window : globalThis);
