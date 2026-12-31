(function (root) {
  'use strict';
  const studio = (root.HWMStudio = root.HWMStudio || {});

  const MathLib = studio.Math;
  const { buildSkinModel, skinCatalog } = studio.Skin;
  const {
    REF_INDEX,
    REF_DATA,
    MOTION_PARTS,
    MOTION_DATA,
    LUNG_INDEX,
    LUNG_DATA,
    RENAL_INDEX,
    RENAL_DATA,
    CARDIAC_LIGHTING,
    CORTICAL_LIGHTING,
  } = studio.AtlasData;
  // Distances in the cut plane, not on screen. Keep a tile per structure
  // so neighboring bones never imprint their edges onto one another.
  function sectionField(vertices, axis, contours, range = 0.004) {
    const X = (axis + 1) % 3,
      Y = (axis + 2) % 3;
    const tiles = contours
      .map(({ segments, start, end }) => {
        let x0 = Infinity,
          y0 = Infinity,
          x1 = -Infinity,
          y1 = -Infinity;
        for (let i = start; i < end; i += 4) {
          const a = vertices[i + X],
            b = vertices[i + Y];
          x0 = Math.min(x0, a);
          y0 = Math.min(y0, b);
          x1 = Math.max(x1, a);
          y1 = Math.max(y1, b);
        }
        return { segments, start, end, x0, y0, x1, y1 };
      })
      .sort((a, b) => b.y1 - b.y0 - (a.y1 - a.y0));
    // A compact R8 atlas. Store the nearest 4 mm by default.
    // Cap its dimensions even on a longitudinal section of both legs.
    const max = 1024;
    // A hair shaft can be narrower than a single texel at bone scale.
    let step = range < 0.0001 ? range / 34 : Math.max(0.00032, range / 26),
      width,
      height;
    for (let attempt = 0; attempt < 32; attempt++) {
      let x = 0,
        y = 0,
        row = 0;
      width = 0;
      for (const t of tiles) {
        t.w = 4 + Math.ceil((t.x1 - t.x0) / step);
        t.h = 4 + Math.ceil((t.y1 - t.y0) / step);
        if (x + t.w > max) {
          x = 0;
          y += row;
          row = 0;
        }
        t.u = x + 1.5;
        t.v = y + 1.5;
        x += t.w;
        row = Math.max(row, t.h);
        width = Math.max(width, x);
      }
      height = y + row;
      if (width <= max && height <= max) break;
      step *= 1.5;
    }
    if (width > max || height > max) throw Error('Unable to pack section contours');
    width = (width + 3) & ~3;
    const pixels = new Uint8Array(width * height).fill(255);
    const coords = new Float32Array(vertices.length / 2);
    const radius = range / step;
    for (const t of tiles) {
      const px = (x) => t.u + (x - t.x0) / step;
      const py = (y) => t.v + (y - t.y0) / step;
      for (let i = t.start; i < t.end; i += 4) {
        coords[i / 2] = px(vertices[i + X]) / width;
        coords[i / 2 + 1] = py(vertices[i + Y]) / height;
      }
      // Restrict each segment to a narrow strip of its own tile.
      for (const [a, b] of t.segments) {
        const x0 = px(a[0]) - 0.5,
          y0 = py(a[1]) - 0.5;
        const x1 = px(b[0]) - 0.5,
          y1 = py(b[1]) - 0.5;
        const left = Math.max(t.u - 1.5, Math.floor(Math.min(x0, x1) - radius));
        const top = Math.max(t.v - 1.5, Math.floor(Math.min(y0, y1) - radius));
        const right = Math.min(t.u - 1.5 + t.w, Math.ceil(Math.max(x0, x1) + radius));
        const bottom = Math.min(t.v - 1.5 + t.h, Math.ceil(Math.max(y0, y1) + radius));
        const dx = x1 - x0,
          dy = y1 - y0;
        const r2 = 1 / Math.max(1e-12, dx * dx + dy * dy);
        for (let y = top; y < bottom; y++) {
          const fy = y - y0;
          for (let x = left; x < right; x++) {
            const fx = x - x0;
            const along = Math.min(1, Math.max(0, (fx * dx + fy * dy) * r2));
            const u = fx - along * dx,
              v = fy - along * dy;
            const k = y * width + x;
            pixels[k] = Math.min(pixels[k], Math.round((Math.sqrt(u * u + v * v) * 255) / radius));
          }
        }
      }
    }
    return { width, height, pixels, coords };
  }

  function sectionTexture(gl) {
    const field = gl.createTexture();
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, field);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([255]));
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
    for (const dim of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, dim, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    return field;
  }

  // Match the plane to the moving surface in model space, before the vertex
  // shader contracts the heart. Fill pairs of crossings, keeping lumens open.
  function sectionTriangles(mesh, parts, axis, depth, contours = null) {
    const { positions: v, indices: indices } = mesh;
    const X = (axis + 1) % 3,
      Y = (axis + 2) % 3;
    const triangles = [];
    const point = [0, 0, 0];
    point[axis] = depth;
    function crossing(i, j) {
      if (i > j) [i, j] = [j, i];
      const t = (depth - v[i + axis]) / (v[j + axis] - v[i + axis]);
      const a = v[i + X] + t * (v[j + X] - v[i + X]);
      const b = v[i + Y] + t * (v[j + Y] - v[i + Y]);
      return [a, b];
    }
    function vertex(x, y, id) {
      point[X] = x;
      point[Y] = y;
      triangles.push(point[0], point[1], point[2], id);
    }
    const bodies = parts[0]?.renalStudy
      ? renalSections(parts)
      : parts.some((p) => p.sections)
        ? parts.flatMap((p) => p.sections || [p])
        : parts;
    for (const part of bodies) {
      if (part.key === 'FJ3553') continue; // The source vessel has an open end.
      if (!mesh.projected && (part.bounds.max[axis] <= depth || part.bounds.min[axis] >= depth)) continue;
      const events = [],
        segments = contours ? [] : null;
      const start = triangles.length;
      const end = part.start + part.m * 3;
      for (let i = part.start; i < end; i += 3) {
        const a = indices[i] * 3,
          b = indices[i + 1] * 3,
          c = indices[i + 2] * 3;
        const ba = v[a + axis] >= depth,
          bb = v[b + axis] >= depth,
          bc = v[c + axis] >= depth;
        if (ba === bb && ba === bc) continue;
        const p = ba !== bb ? crossing(a, b) : crossing(c, a);
        const q = bb !== bc ? crossing(b, c) : crossing(c, a);
        if (segments) segments.push([p, q]);
        if (p[1] === q[1]) continue;
        const slope = (q[0] - p[0]) / (q[1] - p[1]);
        const edge = { at: (y) => p[0] + (y - p[1]) * slope };
        events.push({ edge, y: Math.min(p[1], q[1]), add: true }, { edge, y: Math.max(p[1], q[1]), add: false });
      }
      events.sort((a, b) => a.y - b.y);
      const open = new Set();
      for (let i = 0; i + 1 < events.length; i++) {
        const { edge, y: y0, add } = events[i];
        if (add) open.add(edge);
        else open.delete(edge);
        const y1 = events[i + 1].y;
        if (y1 - y0 < 1e-9) continue;
        // An imported open shell has no defined interior. Never invent a lid.
        if (open.size % 2) {
          triangles.length = start;
          break;
        }
        const mid = (y0 + y1) * 0.5;
        const edges = [...open].sort((a, b) => a.at(mid) - b.at(mid));
        for (let j = 0; j < edges.length; j += 2) {
          const left = edges[j],
            right = edges[j + 1];
          const x00 = left.at(y0),
            x01 = left.at(y1),
            x10 = right.at(y0),
            x11 = right.at(y1);
          if (x10 - x00 > 1e-9) {
            vertex(x00, y0, part.id);
            vertex(x10, y0, part.id);
            vertex(x01, y1, part.id);
          }
          if (x11 - x01 > 1e-9) {
            vertex(x10, y0, part.id);
            vertex(x11, y1, part.id);
            vertex(x01, y1, part.id);
          }
        }
      }
      if (contours && triangles.length > start)
        contours.push({ segments, start, end: triangles.length, source: part });
    }
    return new Float32Array(triangles);
  }

  const isOblique = (plane) =>
    plane[0] !== 0 ? plane[1] !== 0 || plane[2] !== 0 : plane[1] !== 0 && plane[2] !== 0;
  // Project the displayed heart (including its systolic scale) into an
  // orthonormal frame. Triangulation and the edge field use distances
  // along the actual plane. The vertex shader expects the unscaled mesh.
  function obliqueSection(mesh, parts, plane, pump, shift, contours = null) {
    const [nx, ny, nz, w] = plane;
    const length = Math.hypot(nx, ny, nz),
      horizontal = Math.hypot(nx, nz);
    const x = nx / length,
      y = ny / length,
      z = nz / length;
    const ax = nz / horizontal,
      az = -nx / horizontal;
    const bx = y * az,
      by = horizontal / length,
      bz = -y * ax;
    const sx = 1 - 0.047 * pump,
      sy = 1 - 0.021 * pump,
      sz = 1 - 0.046 * pump;
    const ox = 0.026,
      oy = 1.303,
      oz = 0.044;
    const depth = -w / length - x * (ox + shift[0]) - y * (oy + shift[1]) - z * (oz + shift[2]);
    const { positions, indices } = mesh;
    const local = new Float64Array(positions.length);
    for (let i = 0; i < positions.length; i += 3) {
      const a = (positions[i] - ox) * sx,
        b = (positions[i + 1] - oy) * sy,
        c = (positions[i + 2] - oz) * sz;
      local[i] = ax * a + az * c;
      local[i + 1] = bx * a + by * b + bz * c;
      local[i + 2] = x * a + y * b + z * c;
    }
    const planar = sectionTriangles({ positions: local, indices, projected: true }, parts, 2, depth, contours);
    const vertices = new Float32Array(planar.length);
    for (let i = 0; i < planar.length; i += 4) {
      const u = planar[i],
        v = planar[i + 1];
      vertices[i] = ox + (u * ax + v * bx + depth * x) / sx;
      vertices[i + 1] = oy + (v * by + depth * y) / sy;
      vertices[i + 2] = oz + (u * az + v * bz + depth * z) / sz;
      vertices[i + 3] = planar[i + 3];
    }
    return { planar, vertices };
  }

  // Root, bone and gingiva overlap in the source. Rank only the cut
  // faces so coplanar fragments cannot alternate as the camera turns.
  const cutRank = (finish) =>
    finish >= 70 && finish <= 75
      ? finish === 70
        ? 0
        : finish === 71
          ? 3
          : finish <= 73
            ? 2
            : 1
      : finish === 1
        ? -1
        : finish === 32
          ? 1
          : finish >= 40 && finish <= 43
            ? finish - 39
            : 0;
  // Preserve each swept wall on the plane, even where the two
  // sheaths meet. Both belong to one selectable follicle.
  function wallLabels(geometry, vertices, contours) {
    const uv = new Float32Array(vertices.length);
    for (const { source, start, end } of contours) {
      const first = geometry.indices[source.start];
      const tag = geometry.fibers[first * 4 + 3];
      for (let j = start; j < end; j += 4) uv[j + 3] = tag;
    }
    return uv;
  }
  function createCutSurface(gl, frames) {
    const buffer = gl.createBuffer(),
      vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 16, 12);
    gl.bindVertexArray(null);
    let cache = '',
      count = 0,
      field = null,
      coords = null;
    return (batch, members, plane, pump, shift) => {
      const angled = isOblique(plane);
      const d = angled ? 2 : plane.findIndex((c) => c !== 0);
      const axis = [0.026, 1.303, 0.044][d];
      const radius = 1 - [0.047, 0.021, 0.046][d] * pump;
      const position = angled ? null : axis + (-plane[3] / plane[d] - axis - shift[d]) / radius;
      const pose = angled ? [...plane, pump, ...shift] : [d, position];
      const key = [...pose, members?.map((member) => member.id).join(',')].join('|');
      if (cache !== key) {
        const organ = organs[batch.group];
        const neural = organ >= organs.brain && organ <= organs.ventricles;
        const kidney = organ === organs.kidney;
        const disc = batch.group === 'discs';
        const renal = batch.kind === 14;
        const fibrous = batch.kind === 3 || batch.kind === -1;
        const shaft = batch.group === 'skin-shaft';
        const sheath = batch.group === 'skin-follicle';
        const contours =
          renal ||
          fibrous ||
          shaft ||
          sheath ||
          batch.kind === 0 ||
          (batch.kind === 2 && !disc) ||
          batch.group === 'heart' ||
          neural ||
          kidney ||
          organ === organs.digestive
            ? []
            : null;
        const parts = members || batch.parts;
        const cut = angled && obliqueSection(batch.geometry, parts, plane, pump, shift, contours);
        const vertices = angled ? cut.vertices : sectionTriangles(batch.geometry, parts, d, position, contours);
        count = vertices.length / 4;
        if (count) {
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
          if (contours || disc) {
            const tile =
              disc || sheath
                ? null
                : sectionField(
                    angled ? cut.planar : vertices,
                    d,
                    contours,
                    shaft
                      ? 0.000065
                      : kidney
                        ? 0.015
                        : renal
                          ? 0.009
                          : organ === organs.digestive
                            ? gutRange
                            : 0.004,
                  );
            const ranked =
              renal || batch.group === 'skull' || batch.group === 'digestive' || batch.group === 'heart';
            let uv = disc ? discCoordinates(batch, vertices) : tile?.coords;
            if (sheath) {
              uv = wallLabels(batch.geometry, vertices, contours);
            } else if (fibrous || renal) {
              // Locations 4 and 1 carry the edge map and the local fiber
              // direction. Cap normals themselves come from the plane.
              const axes = new Map(
                batch.parts.map((p) => [
                  p.id,
                  renal
                    ? { axis: p.tip || stationary, rank: cutRank(partFinish(p)[3]) }
                    : { axis: frames.get(p.key).axis, tendon: tendonRanges.get(p.key) },
                ]),
              );
              uv = new Float32Array(count * 7);
              for (let j = 0; j < count; j++) {
                const { axis, tendon, rank } = axes.get(vertices[j * 4 + 3]);
                uv[7 * j + 2] = rank || 0;
                uv[7 * j] = tile.coords[2 * j];
                uv[7 * j + 1] = tile.coords[2 * j + 1];
                uv[7 * j + 3] = tendon?.(vertices[4 * j + 1]) || 0;
                uv.set(axis, 7 * j + 4);
              }
            } else if (ranked) {
              const rank = new Map(batch.parts.map((p) => [p.id, cutRank(partFinish(p)?.[3])]));
              uv = new Float32Array(count * 3);
              for (let j = 0; j < count; j++) {
                uv[3 * j] = tile.coords[2 * j];
                uv[3 * j + 1] = tile.coords[2 * j + 1];
                uv[3 * j + 2] = rank.get(vertices[j * 4 + 3]) || 0;
              }
            }
            if (!coords) {
              coords = gl.createBuffer();
              gl.bindVertexArray(vao);
              gl.bindBuffer(gl.ARRAY_BUFFER, coords);
              gl.enableVertexAttribArray(4);
              gl.vertexAttribPointer(
                4,
                disc || fibrous || renal || sheath ? 4 : ranked ? 3 : 2,
                gl.FLOAT,
                false,
                fibrous || renal ? 28 : 0,
                0,
              );
              if (fibrous || renal) {
                gl.enableVertexAttribArray(1);
                gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
              }
            }
            gl.bindBuffer(gl.ARRAY_BUFFER, coords);
            gl.bufferData(gl.ARRAY_BUFFER, uv, gl.DYNAMIC_DRAW);
            if (tile) {
              if (!field) field = sectionTexture(gl);
              gl.activeTexture(gl.TEXTURE3);
              gl.bindTexture(gl.TEXTURE_2D, field);
              gl.texImage2D(
                gl.TEXTURE_2D,
                0,
                gl.R8,
                tile.width,
                tile.height,
                0,
                gl.RED,
                gl.UNSIGNED_BYTE,
                tile.pixels,
              );
              gl.activeTexture(gl.TEXTURE0);
            }
          }
        }
        cache = key;
      }
      if (count) {
        if (field) {
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, field);
          gl.activeTexture(gl.TEXTURE0);
        }
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.TRIANGLES, 0, count);
      }
      return count / 3;
    };
  }
  // A separate depth buffer keeps neighboring structures behind the focal organ.
  // Camera motion changes the projected anatomy. Heartbeats reuse the last view.
  function makeContextPass(renderer, meshes) {
    const gl = renderer.gl;
    const surface = renderer._linkProgram(
      `#version 300 es
      layout(location=0) in vec3 p;
      layout(location=1) in vec3 n;
      uniform mat4 camera;
      out vec3 normal,position;
      void main() {
        position=p;
        normal=n;
        gl_Position=camera*vec4(p,1.);
      }`,
      `#version 300 es
      precision highp float;
      in vec3 normal,position;
      uniform vec3 eye,center,tint;
      out vec4 frag;
      void main(){
        vec3 V=normalize(eye-center);
        vec3 delta=position-center;
        float depth=dot(delta,V);
        if(depth>.015)discard;
        vec3 N=normalize(normal);
        float wrap=max(0.,.4+.6*dot(normalize(vec3(-.5,.9,.1)+V),N));
        float intensity=.09+.96*wrap*wrap+.22*pow(max(0.,1.-abs(dot(N,V))),3.);
        float falloff=1.-smoothstep(.03,.22,abs(depth));
        vec3 color=mix(vec3(.21,.28,.36),tint,.78);
        float alpha=(1.-smoothstep(-.04,.015,depth))*(.36+.64*falloff);
        frag=vec4(color*intensity*alpha,alpha);
      }`,
      'Surrounding structures',
    );
    const screen = renderer._linkProgram(
      `#version 300 es
      out vec2 uv;
      void main(){
        uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
        gl_Position=vec4(uv*2.-1.,0.,1.);
      }`,
      `#version 300 es
      precision highp float;
      in vec2 uv;
      uniform sampler2D surroundings;
      out vec4 frag;
      void main() {
        vec4 sampleColor=texture(surroundings,uv)*.20;
        vec2 d=1./vec2(textureSize(surroundings,0));
        for(int i=0;i<8;i++){
          float angle=2.399963*float(i);
          vec2 offset=d*(.73*sqrt(float(i+1)))*vec2(cos(angle),sin(angle));
          sampleColor+=.10*texture(surroundings,uv+offset);
        }
        float dist=length((uv-.5)*vec2(1.22,1.));
        float vignette=1.-smoothstep(.27,.68,dist);
        frag=sampleColor*mix(.012,.28,vignette);
      }`,
      'Anatomical depth of field',
    );
    if (!screen || !surface) throw Error('Unable to prepare the anatomical context shaders.');
    const uniforms = {};
    for (const key of ['camera', 'center', 'eye', 'tint']) uniforms[key] = gl.getUniformLocation(surface, key);
    const source = gl.getUniformLocation(screen, 'surroundings');
    const fbo = gl.createFramebuffer(),
      image = gl.createTexture(),
      z = gl.createRenderbuffer();
    const size = 256;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, image);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, z);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('Anatomical context buffer incomplete');
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    let projection = null;
    const shared = ['spine', 'thorax', 'veins', 'arteries', 'discs'];
    const neighbors = {
      heart: [...shared, 'airway', 'bronchi', 'liver', 'digestive'],
      liver: [...shared, 'digestive', 'spleen', 'kidney', 'heart', 'caval', 'aortic'],
    };
    return (camera, width, height, organ) => {
      const matrix = camera.getViewProjMatrix(width / height);
      const key = organ + '/' + matrix.join('/');
      let triangles = 0,
        calls = 0;
      if (key !== projection) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, size, size);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(surface);
        gl.uniformMatrix4fv(uniforms.camera, false, matrix);
        gl.uniform3fv(uniforms.eye, camera.getEyePosition());
        gl.uniform3fv(uniforms.center, camera.target);
        for (const group of neighbors[organ]) {
          const batch = meshes.get(group);
          if (!batch) continue;
          gl.uniform3fv(uniforms.tint, batch.color);
          gl.bindVertexArray(batch.mesh.vao);
          gl.drawElements(gl.TRIANGLES, batch.triangles * 3, gl.UNSIGNED_INT, 0);
          triangles += batch.triangles;
          calls++;
        }
        gl.bindVertexArray(null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, width, height);
        projection = key;
      }
      gl.useProgram(screen);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, image);
      gl.uniform1i(source, 0);
      gl.disable(gl.DEPTH_TEST);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return { calls: calls + 1, triangles };
    };
  }
  // Draw the frame of reference first and reset only its depth. The selected
  // element then keeps its own color, depth ordering, and single-pixel pick ID.
  function makeLocatorPass(renderer, full, reduced) {
    const gl = renderer.gl;
    const shader = renderer._linkProgram(
      `#version 300 es
      layout(location=0) in vec3 p;
      layout(location=1) in vec3 n;
      layout(location=2) in vec2 attrs;
      uniform mat4 camera;
      out vec3 normal,position;
      out float light;
      void main(){
        normal=n;
        position=p;
        light=attrs.y;
        gl_Position=camera*vec4(p,1.);
      }`,
      `#version 300 es
      precision highp float;
      in vec3 normal,position;
      in float light;
      uniform vec3 eye;
      uniform float detail,skeleton;
      uniform vec2 viewport,framing;
      uniform int layer;
      out vec4 frag;
      void main(){
        vec3 N=normalize(normal);
        vec3 V=normalize(eye-position);
        float bend=pow(max(0.,1.-abs(dot(N,V))),1.5);
        float diffuse=smoothstep(-.7,1.,dot(N,normalize(V+vec3(-.5,.63,0.))));
        float glow=(.27+.73*light)*(.15+.84*diffuse*diffuse+.28*bend);
        float edge=length((gl_FragCoord.xy-.5*viewport)/viewport.y);
        float fade=1.-detail*.82*smoothstep(.22,.64,edge);
        if(layer==3){
          vec2 delta=gl_FragCoord.xy-viewport*vec2(.5,.5+.5*framing.y);
          float v=length(delta)/max(1.,min(viewport.x,viewport.y*framing.x));
          float feather=1.-smoothstep(.35,.585,v);
          float a=(.31+.45*bend)*feather;
          vec3 ink=mix(vec3(.25,.42,.54),vec3(.54,.78,.86),.40*diffuse+.56*bend);
          frag=vec4((ink*(.29+.90*glow)+vec3(.09,.14,.16)*bend)*a,a);
        }else if(layer==2){
          float a=(.052+.63*bend)*fade*mix(1.,.4,detail);
          frag=vec4(vec3(.21,.59,.68)*(.31+.47*diffuse+.26*bend)*a,a);
        }else{
          vec3 ink=layer==0?vec3(.56,.72,.83):vec3(.43,.64,.74);
          float a=fade*(layer==0?skeleton:mix(.42,.61,detail));
          frag=vec4(ink*glow*a,a);
        }
      }`,
      'Structure location',
    );
    if (!shader) throw Error('Unable to prepare the anatomical locator.');
    const view = gl.getUniformLocation(shader, 'camera'),
      eye = gl.getUniformLocation(shader, 'eye');
    const layer = gl.getUniformLocation(shader, 'layer');
    const detail = gl.getUniformLocation(shader, 'detail'),
      skeleton = gl.getUniformLocation(shader, 'skeleton');
    const viewport = gl.getUniformLocation(shader, 'viewport'),
      framing = gl.getUniformLocation(shader, 'framing');
    return (camera, width, height, selected, motion, heart) => {
      gl.useProgram(shader);
      gl.uniformMatrix4fv(view, false, camera.getViewProjMatrix(width / height));
      gl.uniform3fv(eye, camera.getEyePosition());
      const layerName = refGroups[selected.group][0];
      const zoom = Math.max(0, Math.min(1, (2 - camera.radius) / 1.4));
      gl.uniform2f(viewport, width, height);
      gl.uniform2f(framing, camera.frameFraction ?? 1, camera.frameOffset ?? 0);
      gl.uniform1f(detail, zoom);
      gl.uniform1f(skeleton, layerName === 'skeleton' ? 0.6 : 0.47 - 0.23 * zoom);
      const geometry = motion || camera.radius > 1.35 ? reduced : full;
      const stats = { triangles: 0, calls: 0 };
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.disable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (heart) {
        gl.uniform1i(layer, 3);
        for (const key of heart) {
          if (key === 'chamber') continue;
          const batch = geometry.get(key);
          if (!batch) continue;
          gl.bindVertexArray(batch.mesh.vao);
          gl.drawElements(gl.TRIANGLES, 3 * batch.triangles, gl.UNSIGNED_INT, 0);
          stats.triangles += batch.triangles;
          stats.calls++;
        }
      }
      for (let pass = 0; !heart && pass < 3; pass++) {
        // Start a fresh depth layer so the cranium and ribs don't hide
        // the brain and heart when locating an internal structure.
        if (pass > 0) {
          gl.clear(gl.DEPTH_BUFFER_BIT);
          gl.enable(gl.BLEND);
        }
        gl.uniform1i(layer, pass);
        for (const group of geometry.values())
          for (const batch of group.pages || [group]) {
            if (pass === 0 && batch.layer !== 'skeleton') continue;
            if (
              pass === 1 &&
              (layerName === 'skeleton' ||
                layerName === 'skin' ||
                batch.layer !== layerName ||
                batch.group === 'chamber' ||
                batch.group === 'meninges')
            )
              continue;
            if (pass === 2 && batch.group !== 'skin') continue;
            gl.bindVertexArray(batch.mesh.vao);
            function draw(start, length) {
              if (!length) return;
              gl.drawElements(gl.TRIANGLES, length, gl.UNSIGNED_INT, 4 * start);
              stats.triangles += length / 3;
              stats.calls++;
            }
            const except = batch.group === selected.group && batch.parts.find((p) => p.key === selected.key);
            if (!except) draw(0, batch.triangles * 3);
            else {
              draw(0, except.start);
              const tail = except.start + except.m * 3;
              draw(tail, batch.triangles * 3 - tail);
            }
          }
      }
      gl.bindVertexArray(null);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      return stats;
    };
  }

  // Orthographic depth from the key light. The atlas and its texture are in
  // model space, so a heartbeat can reuse the previous contact shadow.
  function makeLightPass(renderer) {
    const gl = renderer.gl;
    const depthProgram = renderer._linkProgram(
      `#version 300 es
      layout(location=0) in vec3 position;
      uniform mat4 light;
      uniform vec3 shift;
      uniform vec4 plane;
      out float distanceToPlane;
      void main(){
        vec4 point=vec4(position+shift,1.);
        distanceToPlane=dot(point,plane);
        gl_Position=light*point;
      }`,
      `#version 300 es
      precision highp float;
      in float distanceToPlane;
      uniform float slab;
      void main(){if(distanceToPlane<0.||(slab>0.&&distanceToPlane>slab))discard;}`,
      'Anatomical contact shadows',
    );
    if (!depthProgram) throw Error('Unable to prepare the atlas light pass.');
    const matrixLoc = gl.getUniformLocation(depthProgram, 'light');
    const translation = gl.getUniformLocation(depthProgram, 'shift');
    const clip = gl.getUniformLocation(depthProgram, 'plane');
    const thickness = gl.getUniformLocation(depthProgram, 'slab');
    const size = 1024;
    const map = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
    for (const mode of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, mode, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.bindTexture(gl.TEXTURE_2D, null);
    // Read the same depth both raw (distance to the occluder) and as
    // hardware-filtered comparisons. Only one copy of the map is stored.
    const nearest = gl.createSampler();
    for (const mode of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.samplerParameteri(nearest, mode, gl.NEAREST);
    gl.samplerParameteri(nearest, gl.TEXTURE_COMPARE_MODE, gl.NONE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    let key = null,
      projection = null,
      depthSpan = 0;
    function update(camera, w, h, batches, part, plane = [0, 0, 0, 1], slab = 0) {
      const stats = { calls: 0, triangles: 0, enabled: false };
      if (!complete || camera.radius > 1.25) return stats;
      const opaque = batches.filter(({ batch, alpha }) => batch.kind !== 1 && alpha >= 0.998);
      if (!opaque.length) return stats;
      const signature = [
        ...camera.target,
        camera.azimuth,
        camera.elevation,
        camera.radius,
        camera.fovY,
        part?.id,
        ...plane,
        slab,
        ...opaque.map(
          ({ batch, shift, members }) =>
            batch.group + shift.join(',') + ':' + (members?.map((p) => p.id).join(',') || ''),
        ),
      ].join('/');
      stats.enabled = true;
      if (signature === key) return stats;
      key = signature;
      const { Mat4 } = MathLib;
      const span = 1.34 * camera.radius * Math.tan(camera.fovY * 0.5);
      depthSpan = 4 * span;
      const yaw = camera.azimuth;
      const s = Math.sin(yaw),
        c = Math.cos(yaw);
      const up = camera.getUpDirection(),
        ce = Math.cos(camera.elevation);
      const forward = [s * ce, Math.sin(camera.elevation), c * ce];
      const right = [c, 0, -s];
      const dir = up.map((v, i) => 0.72 * v + 0.51 * forward[i] - 0.53 * right[i]);
      const eye = dir.map((v, i) => camera.target[i] + (2 * span * v) / Math.hypot(...dir));
      const view = Mat4.lookAt(eye, camera.target, up);
      const ortho = Mat4.fromScaling([1 / span, 1 / span, -0.5 / span]);
      ortho[14] = -1;
      projection = Mat4.multiply(ortho, view);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, size, size);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.15, 1.5);
      gl.useProgram(depthProgram);
      gl.uniformMatrix4fv(matrixLoc, false, projection);
      gl.uniform4fv(clip, plane);
      gl.uniform1f(thickness, slab);
      const inside = clipTest(projection, null, size, size);
      for (const { batch, shift, members: items } of opaque) {
        const members = shift === stationary ? onScreen(batch, items, inside) : items;
        if (members?.length === 0) continue;
        gl.uniform3fv(translation, shift);
        gl.bindVertexArray(batch.mesh.vao);
        eachRange(batch, members, (start, count) => {
          gl.drawElements(gl.TRIANGLES, 3 * count, gl.UNSIGNED_INT, start * 4);
          stats.triangles += count;
          stats.calls++;
        });
      }
      gl.bindVertexArray(null);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      return stats;
    }
    function bind(uniforms, enabled) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, map);
      gl.uniform1i(uniforms.shadows, 1);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, map);
      gl.bindSampler(4, nearest);
      gl.uniform1i(uniforms.lightDepth, 4);
      gl.uniform1f(uniforms.depthSpan, depthSpan);
      gl.uniform1i(uniforms.shaded, enabled ? 1 : 0);
      if (enabled) gl.uniformMatrix4fv(uniforms.toLight, false, projection);
      gl.activeTexture(gl.TEXTURE0);
    }
    // Depth to the outer body is independent of the key light. Use the
    // same perspective matrix as the color pass, including a trimmed print.
    let surfaceDepth = null,
      surfaceTarget = null,
      surfacePose = '',
      surfaceValid = false;
    function envelope(view, batch, width, height) {
      if (!surfaceTarget) {
        surfaceDepth = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, surfaceDepth);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
        for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
          gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
        for (const mode of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
          gl.texParameteri(gl.TEXTURE_2D, mode, gl.NEAREST);
        gl.bindTexture(gl.TEXTURE_2D, null);
        surfaceTarget = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, surfaceTarget);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, surfaceDepth, 0);
        gl.drawBuffers([gl.NONE]);
        gl.readBuffer(gl.NONE);
        surfaceValid = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      if (!surfaceValid) return false;
      const signature = view.join('/');
      if (surfacePose === signature) return false;
      surfacePose = signature;
      gl.bindFramebuffer(gl.FRAMEBUFFER, surfaceTarget);
      gl.viewport(0, 0, size, size);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(depthProgram);
      gl.uniformMatrix4fv(matrixLoc, false, view);
      gl.uniform4f(clip, 0, 0, 0, 1);
      gl.uniform3f(translation, 0, 0, 0);
      gl.bindVertexArray(batch.mesh.vao);
      gl.drawElements(gl.TRIANGLES, batch.triangles * 3, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      return true;
    }
    function bindEnvelope(uni, active, camera, width, height) {
      if (!uni.anteriorWall) return;
      if (!surfaceValid || !active) {
        gl.uniform1i(uni.anteriorWall, 4);
        gl.uniform1f(uni.outerLayer, 0);
        return;
      }
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, surfaceDepth);
      gl.uniform1i(uni.anteriorWall, 7);
      const p = camera.getProjMatrix(width / height);
      gl.uniform4f(uni.wallProjection, 1 / width, 1 / height, p[10] - 1, p[14]);
      gl.uniform1f(uni.outerLayer, active);
      gl.activeTexture(gl.TEXTURE0);
    }
    return { update, bind, envelope, bindEnvelope };
  }
  // Resolve the exact transformed component, including separated mitochondria.
  // Leaders and signaling edges are annotations and never occlude a pick.
  function makeCellPick(renderer, target) {
    const gl = renderer.gl;
    const program = renderer._linkProgram(
      `#version 300 es
      layout(location=0) in vec3 point;
      uniform mat4 model;
      uniform mat4 view;
      void main(){ gl_Position=view*model*vec4(point,1.); }
    `,
      `#version 300 es
      precision highp float;
      uniform float key;
      out vec4 frag;
      void main(){frag=vec4(key/255.,0.,0.,1.);}
    `,
      'Cell selection',
    );
    const model = gl.getUniformLocation(program, 'model'),
      view = gl.getUniformLocation(program, 'view');
    const key = gl.getUniformLocation(program, 'key');
    return (camera, x, y, items) => {
      if (renderer.contextLost || !items.length) return null;
      const [w, h] = renderer.stats.viewport;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, 1, 1);
      gl.viewport(-Math.floor(x * w), Math.floor(y * h) + 1 - h, w, h);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.DITHER);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program);
      gl.uniformMatrix4fv(view, false, camera.getViewProjMatrix(w / h));
      const candidates = items.filter((item) => item.componentId !== 'pathway_edges' && item.gpuMesh?.vao);
      for (let i = 0; i < candidates.length; i++) {
        const item = candidates[i],
          mesh = item.gpuMesh;
        gl.uniform1f(key, i + 1);
        gl.uniformMatrix4fv(model, false, item.modelMatrix);
        gl.bindVertexArray(mesh.vao);
        gl.drawElements(gl.TRIANGLES, mesh.indexCount, mesh.indexType, 0);
        // Treat the transparent cell membrane as a fallback for empty space.
        if (item.componentId === 'cell_plasma_membrane') gl.clear(gl.DEPTH_BUFFER_BIT);
      }
      const color = new Uint8Array(4);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, color);
      gl.disable(gl.SCISSOR_TEST);
      gl.enable(gl.DITHER);
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      return candidates[color[0] - 1]?.componentId;
    };
  }
  // Small repeatable volume shared by the software materials.
  function sampleNoise() {
    const { floor } = Math;
    const { lerp } = MathLib;
    const grains = new Uint32Array(32768);
    let seed = 131;
    for (let i = 0; i < grains.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      grains[i] = seed;
    }
    function grain(t, a) {
      return lerp(grains[t & 32767], grains[(t + 1) & 32767], a);
    }
    function noise(x, y, z) {
      const i = floor(x),
        j = floor(y),
        k = floor(z);
      const a = x - i,
        b = y - j,
        c = z - k;
      const n = i + j * 127 + k * 2311;
      return (
        lerp(lerp(grain(n, a), grain(n + 127, a), b), lerp(grain(n + 2311, a), grain(n + 2438, a), b), c) /
        4294967296
      );
    }
    // The same cellular field continues through a cut or an exploded layer.
    // The two nearest jittered centers define a membrane between them.
    const cell = { radial: 0, margin: 0 };
    function cells(x, y, z, flat = false) {
      const X = floor(x),
        Y = floor(y),
        Z = floor(z);
      const u = x - X - 0.16,
        v = y - Y - 0.16,
        w = z - Z - 0.16;
      let best = 20,
        second = 20;
      for (let k = flat ? 0 : -1; k <= (flat ? 0 : 1); k++)
        for (let j = -1; j <= 1; j++) {
          const base = X + (Y + j) * 127 + (Z + k) * 2311;
          for (let i = -1; i <= 1; i++) {
            const r = grains[(base + i) & 32767];
            const dx = u - i - 0.00266 * ((r >>> 8) & 255);
            const dy = v - j - 0.00266 * ((r >>> 16) & 255);
            const dz = flat ? 0 : w - k - 0.00266 * (r >>> 24);
            const dist = dx * dx + dy * dy + dz * dz;
            if (dist < best) {
              second = best;
              best = dist;
            } else if (dist < second) second = dist;
          }
        }
      cell.radial = Math.sqrt(best);
      cell.margin = Math.sqrt(second) - cell.radial;
      return cell;
    }
    return { noise, cells };
  }

  // Interpolate the shared section distance texture at texel centres.
  function bilinear(field, width, s, t, stride = 1, channel = 0) {
    const { lerp } = MathLib;
    const x = Math.floor(s),
      y = Math.floor(t),
      u = s - x,
      v = t - y;
    const i = (y * width + x) * stride + channel,
      j = i + stride * width;
    return lerp(lerp(field[i], field[i + stride], u), lerp(field[j], field[j + stride], u), v) / 255;
  }
  function contourDepth(tile, z, a, b, c, range = 4) {
    const tex = tile.coords;
    const s = tile.width * (a * tex[z] + b * tex[z + 2] + c * tex[z + 4]) - 0.5;
    const t = tile.height * (a * tex[z + 1] + b * tex[z + 3] + c * tex[z + 5]) - 0.5;
    return range * bilinear(tile.pixels, tile.width, s, t);
  }
  // Resolve material detail for the front sample only. The software path
  // stores the face and two perspective-correct barycentric weights while
  // rasterizing. Shadows, texture and sheen never change the picking IDs.
  function canvasSkin(groups) {
    const { min, max, abs, floor, sqrt, sin } = Math;
    const { smoothstep, lerp } = MathLib;
    const surface = groups.get('skin-epidermis').parts[0];
    const { cols, rows } = surface.sheet;
    const height = surface.geometry.positions;
    const length = cols * rows;
    function boundary(x, z, lower) {
      const u = ((x * 0.001 - height[0]) * (cols - 1)) / (height[(length - 1) * 3] - height[0]);
      const v = ((z * 0.001 - height[2]) * (rows - 1)) / (height[(length - 1) * 3 + 2] - height[2]);
      const j = min(cols - 2, max(0, floor(u))),
        k = min(rows - 2, max(0, floor(v)));
      const i = 3 * (j + k * cols + (lower ? length : 0)) + 1;
      return (
        1000 *
        lerp(
          lerp(height[i], height[i + 3], u - j),
          lerp(height[i + 3 * cols], height[i + 3 * cols + 3], u - j),
          v - k,
        )
      );
    }
    const { noise, cells } = sampleNoise();
    const model = [];
    for (const batch of groups.values()) {
      const p = batch.parts[0];
      model[p.id] = {
        group: p.key,
        positions: p.geometry.positions,
        indices: p.geometry.indices,
        fibers: p.geometry.fibers,
        rgb: batch.color.map((v) => 255 * v),
        cut: null,
        tags: null,
        tile: null,
      };
    }
    function section(part, vertices, axis, contours) {
      const material = model[part.id];
      material.cut = vertices;
      material.axis = axis;
      if (part.key === 'skin-shaft') material.tile = sectionField(vertices, axis, contours, 0.000065);
      if (part.key === 'skin-follicle') material.tags = wallLabels(part.geometry, vertices, contours);
    }

    function resolve(out, ids, depth, width, h, pixel, { faces, weights }) {
      const detail = 1 - smoothstep(0.003, 0.009, pixel);
      const close = 1 - smoothstep(0.001, 0.003, pixel);
      const hair = 1 - smoothstep(0.0014, 0.004, pixel);
      const offsets = [1, -1, width, -width, 3 + 2 * width, -3 + 2 * width, 3 - 2 * width, -3 - 2 * width];
      for (let y = 0; y < h; y++)
        for (let x = 0; x < width; x++) {
          const idx = y * width + x,
            id = ids[idx];
          if (!id) continue;
          const data = model[id],
            face = faces[idx],
            cut = face < 0;
          const p = 4 * ((h - y - 1) * width + x);
          const a = weights[2 * idx] / 65535,
            b = weights[2 * idx + 1] / 65535,
            c = 1 - a - b;
          const idxs = data.indices;
          const i = cut ? -face - 1 : idxs[face],
            j = cut ? i + 4 : idxs[face + 1],
            k = cut ? i + 8 : idxs[face + 2];
          const v = cut ? data.cut : data.positions;
          const s = cut ? 1 : 3;
          const X = 1000 * (a * v[i * s] + b * v[j * s] + c * v[k * s]);
          const Y = 1000 * (a * v[i * s + 1] + b * v[j * s + 1] + c * v[k * s + 1]);
          const Z = 1000 * (a * v[i * s + 2] + b * v[j * s + 2] + c * v[k * s + 2]);
          const f = data.fibers;
          const u = cut ? 0 : a * f[4 * i] + b * f[4 * j] + c * f[4 * k];
          const t = cut ? 0 : a * f[4 * i + 1] + b * f[4 * j + 1] + c * f[4 * k + 1];
          const arc = cut ? 0 : a * f[4 * i + 2] + b * f[4 * j + 2] + c * f[4 * k + 2];
          const tag = cut ? data.tags?.[i + 3] || 0 : a * f[4 * i + 3] + b * f[4 * j + 3] + c * f[4 * k + 3];
          let r = data.rgb[0],
            g = data.rgb[1],
            blue = data.rgb[2];
          let light = out[p] / 160;
          const rim = out[p + 1] / 255,
            highlight = out[p + 2] / 255;
          const field = noise(X * 6, Y * 6, Z * 6);
          const mid = noise(X * 19, Y * 19, Z * 19);
          const fine = noise(X * 87, Y * 87, Z * 87);
          const micro = close ? noise(X * 314, Y * 314, Z * 314) : 0.5;
          light *= 0.854 + 0.15 * field + 0.078 * mid + 0.064 * fine + 0.068 * (micro - 0.5);
          let glint = 7 * rim;
          switch (data.group) {
            case 'skin-epidermis': {
              // The thickness at a cut comes from the same two height grids
              // as the mesh. Away from cuts the mesh carries both distances.
              const below = cut ? boundary(X, Z, false) - Y : t;
              const basal = cut ? Y - boundary(X, Z, true) : arc;
              if (tag > 0.5) {
                const { radial, margin } = cells(
                  7.9 * (X + 0.23 * Z) + 0.29 * mid,
                  7.9 * (Z - 0.29 * X) + 0.29 * field,
                  0,
                  true,
                );
                const groove = 1 - smoothstep(0.011, 0.102, margin);
                const furrow = 1 - smoothstep(0.018, 0.16, abs(noise(X * 6, Y * 2, Z * 16) - 0.54));
                r = 248;
                g = 187;
                blue = 132;
                light *= 1 - 0.11 * groove - 0.067 * furrow - 0.17 * (1 - smoothstep(0.016, 0.084, radial));
                glint += 7 * detail * fine;
              } else if (below < 0.026 + 0.003 * (mid - 0.5)) {
                r = 255;
                g = 213;
                blue = 166;
                light *= 1 + 0.058 * detail * sin(1150 * below + 4 * fine);
              } else {
                const transverse = cut ? data.axis === 1 : tag < -0.5;
                const side = cut ? data.axis === 0 : abs(abs(X) - 2.44) < 0.00002;
                const along = side ? Z : X;
                const { radial, margin } = cells(
                  along * 51 + 0.31 * mid + 0.12 * fine,
                  (transverse ? Z : below) * 65 + 0.34 * field + 1.17 * smoothstep(0.026, 0.059, below),
                  0,
                  true,
                );
                const edge = 1 - smoothstep(0.01, 0.117, margin);
                const nucleus = 1 - smoothstep(0.104, 0.216, radial + 0.103 * (micro - 0.5));
                const base = 1 - smoothstep(0.011, 0.021, basal + 0.005 * (fine - 0.5));
                const dark = 0.52 * (1 - smoothstep(0.03, 0.056, below));
                r = 234 - 53 * dark;
                g = 144 - 61 * dark;
                blue = 119 - 38 * dark;
                light *= 1 + (0.057 - 0.164 * edge - 0.083 * radial - 0.39 * nucleus) * detail * (1 - base);
                if (base) {
                  const u = 87 * along + 0.31 * mid + 0.14 * fine;
                  const v = (u - floor(u) - 0.5) * 1.74,
                    w = (basal - 0.008) * 89;
                  const focus = 1 - smoothstep(0.216, 0.578, sqrt(v * v + w * w));
                  light *= 1 - base * (0.124 + detail * (0.41 * focus + 0.17 * smoothstep(0.62, 0.86, abs(v))));
                  g -= 23 * base;
                  blue -= 15 * base;
                }
              }
              break;
            }
            case 'skin-dermis': {
              const q = Y + 0.34 * X + 0.057 * field + 0.019 * sin(9 * X);
              const a = noise(X * 5, q * 61, Z * 7);
              const b = noise(X * 4, (Y - 0.26 * X + 0.064 * mid) * 81, Z * 6);
              light *= 0.883 + 0.165 * lerp(a, b, field) + 0.061 * mid;
              glint += 11 * smoothstep(0.51, 0.87, a);
              r = 201;
              g = 126;
              blue = 107;
              break;
            }
            case 'skin-subcutis':
            case 'skin-sebaceous': {
              const sebum = data.group === 'skin-sebaceous';
              const scale = sebum ? 44 : tag > 2.5 ? 13.2 : 5.5;
              const { radial, margin } = cells(
                scale * X + 0.158 * mid,
                scale * Y + 0.158 * field,
                scale * Z + 0.121 * mid,
              );
              const layer = (1 - smoothstep(0.01, 0.113, margin)) * (sebum ? 0.41 * detail : 0.52);
              if (tag > 3.5 && !sebum) {
                r = 244;
                g = 189;
                blue = 126;
              } else {
                r = lerp(sebum ? 237 : 244, 255, layer);
                g = lerp(sebum ? 183 : 175, 235, layer);
                blue = lerp(sebum ? 109 : 66, 193, layer);
                light *= 1.09 - 0.21 * radial + 0.091 * (fine - 0.5);
              }
              break;
            }
            case 'skin-shaft': {
              if (cut) {
                const d = contourDepth(data.tile, i / 2, a, b, c, 65);
                const cortex = smoothstep(2.4, 4.7, d + 0.92 * (fine - 0.5));
                const core = smoothstep(32, 39, d + 4.6 * (mid - 0.5));
                r = lerp(lerp(228, 95, cortex), 45, core);
                g = lerp(lerp(151, 48, cortex), 20, core);
                blue = lerp(lerp(74, 27, cortex), 13, core);
                light *= 1 + 0.27 * (micro - 0.5) + 0.23 * (fine - 0.5);
              } else {
                const pitch = arc * 129 + 0.39 * fine + 0.42 * mid + 0.71 * noise(u * 5, t * 5, arc * 43);
                const layer = pitch - floor(pitch);
                const streak = noise(u * 28, t * 28, arc * 4);
                const tint = streak + 0.29 * tag;
                r = 47 + 53 * tint;
                g = 18 + 39 * tint;
                blue = 9 + 20 * tint;
                light *= 1 - hair * 0.344 * (1 - smoothstep(0.031, 0.201, layer));
                glint += hair * 19 * (1 - smoothstep(0.01, 0.133, abs(layer - 0.83))) + 6 * streak;
              }
              break;
            }
            case 'skin-follicle': {
              if (tag < 1.5) {
                r = 201;
                g = 99;
                blue = 86;
              } else if (tag < 2.5) {
                r = 248;
                g = 194;
                blue = 148;
              } else if (tag < 3.5) {
                r = 163;
                g = 67;
                blue = 65;
              } else {
                r = 242;
                g = 139;
                blue = 105;
              }
              if (detail > 0) {
                const core = tag > 2.5;
                const { radial, margin } = cells(
                  (X + 0.17 * Y) * 70 + 0.21 * fine,
                  Y * (core ? 79 : 42) + 0.31 * mid,
                  Z * 71,
                );
                light *=
                  1 +
                  detail *
                    (0.05 -
                      0.147 * (1 - smoothstep(0.009, 0.106, margin)) -
                      0.32 * (1 - smoothstep(0.091, 0.231, radial)) -
                      0.07 * radial);
              }
              break;
            }
            case 'skin-sweat': {
              const duct = smoothstep(1.07, 1.9, tag);
              const inner = cut ? 0 : 1 - smoothstep(0.68, 0.82, u * u + t * t);
              r = lerp(112 + 46 * field, 213, duct);
              g = lerp(204, 230, duct);
              blue = lerp(198, 183, duct);
              if (inner) {
                r *= 1 - 0.61 * inner;
                g *= 1 - 0.52 * inner;
                blue *= 1 - 0.52 * inner;
              }
              if (detail > 0) {
                const { radial, margin } = cells(X * 61 + 0.19 * mid, Y * 56 + 0.14 * fine, Z * 68);
                const wall = 1 - smoothstep(0.012, 0.142, margin);
                const nucleus = 1 - smoothstep(0.051, 0.21, radial);
                light *= 1 + detail * (0.064 - 0.141 * wall - (cut ? 0.52 : 0.29) * nucleus - 0.08 * radial);
              }
              break;
            }
            case 'skin-arteriole':
            case 'skin-venule': {
              const junction = smoothstep(0.87, 1.06, Y) * smoothstep(0.12, 0.85, tag);
              r = lerp(r, 212, junction);
              g = lerp(g, 62, junction);
              blue = lerp(blue, 68, junction);
              if (!cut) light *= 0.61 + 0.39 * smoothstep(0.61, 0.86, u * u + t * t);
              glint += 15 * detail * fine;
              break;
            }
            case 'skin-receptor': {
              const lip = cut ? 0.76 : smoothstep(1.13, 1.99, tag);
              if (tag > 2.5) {
                r = 253;
                g = 172;
                blue = 33;
              } else {
                r = 194 + 60 * lip;
                g = 97 + 116 * lip;
                blue = 53 + 101 * lip;
              }
              break;
            }
          }
          // Sample only nearby occluders. A remote edge cannot cast a halo
          // across the air gap between separately displayed tissue layers.
          if (x >= 3 && y >= 3 && x < width - 3 && y < h - 3) {
            const center = 1 / depth[idx];
            let cover = 0;
            for (const offset of offsets) {
              const gap = 1000 * (center - 1 / depth[idx + offset]);
              if (gap > pixel * 2.8 && gap < 0.14) cover += 1 - gap / 0.14;
            }
            light *= 1 - 0.057 * cover;
          }
          const value = light > 1 ? 1 + (light - 1) * 0.48 : light;
          const gloss = min(1, max(0, (light - 0.83) * 2.3));
          glint += gloss ** 4 * 14 + 34 * rim * rim;
          out[p] = r * value + glint + 40 * highlight;
          out[p + 1] = g * value + glint + 165 * highlight;
          out[p + 2] = blue * value + glint * 1.18 + 130 * highlight;
          out[p + 3] = 255;
        }
    }
    return { section, resolve };
  }
  // Resolve visible samples only, using the same local coordinates,
  // selection IDs and per-vertex tissue weights as the GPU pass.
  const chamberColors = {
    FJ2422: [204, 66, 62],
    FJ2425: [235, 125, 97],
    FJ2423: [46, 118, 188],
    FJ2424: [71, 169, 193],
  };
  function canvasOrgans(finishes) {
    const { max, min, abs, floor, sin, cos } = Math;
    const { lerp, smoothstep } = MathLib;
    const { noise, cells } = sampleNoise();
    const meshes = new WeakMap();
    const sources = [],
      casts = [],
      slices = [],
      discRadius = [];
    const neural = neuralMaterial(noise);
    const digestive = digestiveSoftware(noise, cells);
    const skeletal = skeletalSoftware(noise);
    const annulus = discSoftware(noise);
    const pulmonary = pulmonaryMaterial(noise, cells);
    const kidneys = renalSoftware(noise, cells),
      renalParts = [];
    const sample = { red: 0, green: 0, blue: 0, light: 0, shine: 0 };
    function load(batch) {
      if (meshes.has(batch)) return meshes.get(batch);
      const wall = batch.group === 'heart',
        valve = batch.group === 'valves';
      const surface = batch.group === 'aortic' ? aorticSurface(batch) : batch.geometry;
      const cortex = batch.group === 'brain';
      const air = batch.group === 'lung-trachea' || batch.group === 'lung-bronchi';
      const data = {
        ...surface,
        source: batch,
        wall,
        valve,
        digestive: batch.group === 'digestive',
        bone: batch.kind === 2,
        rgb: batch.color.map((c) => 255 * c),
        neural: batch.kind === 6,
        lung: batch.kind === 0,
        organ: organs[batch.group],
        field:
          batch.group === 'discs'
            ? discCoordinates(batch)
            : batch.group === 'skull'
              ? enamelCoordinates(batch)
              : air
                ? airwayRelief(batch)
                : wall
                  ? wallWeights(batch)
                  : valve
                    ? valveCoordinates(batch)
                    : cortex
                      ? corticalWeights(batch)
                      : null,
      };
      meshes.set(batch, data);
      for (const part of batch.parts) {
        sources[part.id] = data;
        if (batch.group === 'discs') discRadius[part.id] = 500 * (part.bounds.max[0] - part.bounds.min[0]);
        if (part.renalStudy) renalParts[part.id] = part;
        if (batch.group === 'chamber') casts[part.id] = chamberColors[part.key];
      }
      return data;
    }
    function section(parts, cut, edges, disc) {
      // A batch can appear at several offsets. Keep each slice with its
      // own parts so displaced hemispheres never share a cap texture.
      const surface = { cut, edges, disc };
      for (const p of parts) slices[p.id] = surface;
    }
    function resolve(out, ids, depth, width, h, pixel, { faces, weights }, view, neuralColors, regional) {
      const fine = 1 - smoothstep(0.08, 0.33, pixel);
      const neighbors = [
        -2,
        2,
        -2 * width,
        2 * width,
        4 + 3 * width,
        -4 + 3 * width,
        4 - 3 * width,
        -4 - 3 * width,
      ];
      for (let y = 0; y < h; y++)
        for (let x = 0; x < width; x++) {
          const offset = y * width + x,
            data = sources[ids[offset]];
          if (!data || (regional && !data.digestive && !data.bone)) continue;
          const p = 4 * ((h - y - 1) * width + x),
            face = faces[offset],
            cut = face < 0;
          const a = weights[2 * offset] / 65535,
            b = weights[2 * offset + 1] / 65535,
            c = 1 - a - b;
          const ix = data.indices;
          const i = cut ? -face - 1 : ix[face],
            j = cut ? i + 4 : ix[face + 1],
            k = cut ? i + 8 : ix[face + 2];
          const slice = cut ? slices[ids[offset]] : null;
          const v = cut ? slice.cut : data.positions;
          const s = cut ? 1 : 3;
          const X = 1000 * (a * v[i * s] + b * v[j * s] + c * v[k * s]) - 28;
          const Y = 1000 * (a * v[i * s + 1] + b * v[j * s + 1] + c * v[k * s + 1]) - 1298;
          const Z = 1000 * (a * v[i * s + 2] + b * v[j * s + 2] + c * v[k * s + 2]) - 40;
          const f = data.field;
          const u = f && !cut ? a * f[i * 4] + b * f[j * 4] + c * f[k * 4] : 0;
          const t = f && !cut ? a * f[i * 4 + 1] + b * f[j * 4 + 1] + c * f[k * 4 + 1] : 0;
          const grain = noise(X * 2.13, Y * 2.13, Z * 2.13);
          const film = noise(X * 0.089, Y * 0.089, Z * 0.089);
          const bed = data.neural ? 0 : noise(X * 0.2 + film, Y * 0.2, Z * 0.2);
          let light = out[p] / 160;
          const rim = out[p + 1] / 255,
            highlight = out[p + 2] / 255;
          const rgb = casts[ids[offset]] || data.rgb;
          let red = rgb[0],
            green = rgb[1],
            blue = rgb[2];
          let shine = 0;
          if (!cut) {
            const n = data.normals;
            const nx = a * n[i * 3] + b * n[j * 3] + c * n[k * 3];
            const ny = a * n[i * 3 + 1] + b * n[j * 3 + 1] + c * n[k * 3 + 1];
            const nz = a * n[i * 3 + 2] + b * n[j * 3 + 2] + c * n[k * 3 + 2];
            if (data.digestive) {
              sample.nx = nx;
              sample.ny = ny;
              sample.nz = nz;
            }
            const r = view[0] * nx + view[4] * ny + view[8] * nz;
            const up = view[1] * nx + view[5] * ny + view[9] * nz;
            const front = view[2] * nx + view[6] * ny + view[10] * nz;
            const facing = front < 0 ? -1 : 1;
            const half = facing * (0.89 * front - 0.28 * r + 0.36 * up) + 0.011 * (grain - 0.5);
            const side = facing * (0.916 * front + 0.38 * r + 0.12 * up) + 0.017 * (film - 0.5);
            shine = 53 * max(0, min(1, half)) ** 52 + 24 * max(0, min(1, side)) ** 86;
            shine *= min(1, light * 1.21);
          }
          if (data.digestive) {
            sample.light = light;
            sample.shine = shine;
            digestive(
              sample,
              finishes[ids[offset]] || rgb,
              pixel,
              X + 28,
              Y + 119,
              Z + 40,
              cut,
              out[p + 3] / 255,
              grain,
              film,
              bed,
            );
            ({ red, green, blue, light, shine } = sample);
          } else if (discRadius[ids[offset]]) {
            const field = cut ? slice.disc : f;
            const q = cut ? 1 : 4;
            const lateral = a * field[i * q] + b * field[j * q] + c * field[k * q];
            const front = a * field[i * q + 1] + b * field[j * q + 1] + c * field[k * q + 1];
            const height = a * field[i * q + 3] + b * field[j * q + 3] + c * field[k * q + 3];
            sample.light = light;
            sample.shine = shine;
            annulus(sample, lateral, front, height, pixel / discRadius[ids[offset]], grain, film, bed, cut);
            ({ red, green, blue, light, shine } = sample);
          } else if (data.bone) {
            sample.light = light;
            sample.shine = shine;
            skeletal(
              sample,
              finishes[ids[offset]] || rgb,
              pixel,
              X + 28,
              Y + 1298,
              Z + 40,
              grain,
              film,
              bed,
              rim,
              u,
              slice,
              i,
              a,
              b,
              c,
            );
            ({ red, green, blue, light, shine } = sample);
          } else if (renalParts[ids[offset]]) {
            sample.light = light;
            sample.shine = shine;
            kidneys(sample, renalParts[ids[offset]], pixel, X + 28, Y + 1298, Z + 40, slice, i, a, b, c);
            ({ red, green, blue, light, shine } = sample);
          } else if (data.lung) {
            sample.light = light;
            sample.shine = shine;
            pulmonary.shade(
              sample,
              data,
              pixel,
              X + 28,
              Y - 42,
              Z + 40,
              grain,
              film,
              bed,
              u,
              t,
              slice,
              i,
              j,
              k,
              a,
              b,
              c,
            );
            ({ red, green, blue, light, shine } = sample);
          } else if (data.neural) {
            const coat = finishes[ids[offset]];
            sample.light = light;
            sample.shine = shine;
            neural.shade(
              sample,
              data,
              coat,
              neuralColors,
              pixel,
              X + 28,
              Y - 328,
              Z + 52,
              grain,
              film,
              u,
              rim,
              slice,
              i,
              j,
              k,
              a,
              b,
              c,
            );
            ({ red, green, blue, light, shine } = sample);
          } else if (data.wall) {
            const axial = -0.49 * X + 0.84 * Y - 0.32 * Z;
            const angle = axial * (0.031 + 0.00013 * axial) + 0.22;
            const left = 0.863 * X + 0.504 * Y;
            const deep = 0.161 * X - 0.276 * Y - 0.95 * Z;
            const along = cos(angle) * left + sin(angle) * deep;
            const across = cos(angle) * deep - sin(angle) * left;
            const bundle = noise(along * 0.28 + 0.64 * film, across * 0.215 + 0.65 * film, axial * 0.028);
            const line = noise(along * 1.066 + 0.61 * bed, across * 0.67 + film, axial * 0.066 + film);
            const cord = noise(along * 2.44 + 0.44 * line, across * 1.87 + bed, axial * 0.18);
            const tissue = 0.31 * film + 0.26 * bed + 0.22 * bundle + 0.21 * grain;
            if (cut) {
              const tile = slice.edges,
                z = i / 2,
                tex = tile.coords;
              const sx = floor(tile.width * (a * tex[z] + b * tex[z + 2] + c * tex[z + 4]));
              const sy = floor(tile.height * (a * tex[z + 1] + b * tex[z + 3] + c * tex[z + 5]));
              const margin = 1 - smoothstep(0, 0.67, (4 * tile.pixels[sy * tile.width + sx]) / 255);
              const speckle = noise(
                0.53 * left + 0.39 * axial + bed,
                0.72 * deep - 0.22 * axial + film,
                0.47 * axial,
              );
              const flesh = 0.57 * tissue + 0.29 * speckle + 0.14 * cord;
              red = 105 + 135 * flesh;
              green = 37 + 104 * flesh;
              blue = 43 + 78 * flesh;
              light = 1.041 + 0.16 * fine * (grain - 0.5);
              shine = 28 * margin;
            } else {
              const lining = smoothstep(0.068, 0.86, t);
              const lipid =
                smoothstep(0.316, 0.919, 0.92 * u + 0.861 * (tissue - 0.39) + 0.21 * bundle) *
                smoothstep(0.015, 0.29, u);
              const strand = 0.49 * tissue + 0.22 * bundle + 0.19 * line + 0.1 * cord;
              const ridge =
                1 -
                smoothstep(
                  0.026,
                  0.213,
                  abs(noise(left * 0.196 + 0.42 * film, deep * 0.219, axial * 0.05) - 0.485),
                );
              red = lerp(96 + 156 * strand, 203 + 62 * bed, lipid);
              green = lerp(21 + 87 * strand + 17 * lining, 99 + 114 * tissue, lipid);
              blue = lerp(22 + 70 * strand + 15 * lining, 58 + 108 * tissue, lipid);
              light *= 0.936 + 0.112 * line + 0.157 * fine * (cord - 0.5) + 0.095 * lining * (ridge - 0.35);
              shine *= 1 + 0.51 * lining - 0.29 * lipid;
            }
          } else if (data.valve) {
            const z = cut ? 0 : a * f[i * 4 + 2] + b * f[j * 4 + 2] + c * f[k * 4 + 2];
            const arc = t + 0.03 * u * u;
            const cross = noise(0.216 * u + film, 2.66 * arc + film, 3.37 * z);
            const striae = noise(2.63 * u + 0.75 * bed, 2.42 * t - 0.34 * z, 0.18 * z);
            const tone = 0.35 * grain + 0.22 * bed + 0.43 * lerp(cross, striae, smoothstep(5, 13, z));
            red = 172 + 102 * tone;
            green = 115 + 146 * tone;
            blue = 99 + 142 * tone;
            light = cut ? 1.02 : 0.86 * light + 0.14;
            shine *= 0.86;
          } else {
            light *= 0.808 + 0.191 * film + 0.12 * grain + 0.1 * bed;
          }
          if (x > 3 && x + 4 < width && y > 2 && y + 3 < h && !cut) {
            const here = 1 / depth[offset];
            for (const other of neighbors) {
              const dz = 1000 * (here - 1 / depth[offset + other]);
              if (dz > pixel * 2 && dz < 6) light *= 0.955 + 0.007 * dz;
            }
          }
          const value = light > 1 ? 1 + (light - 1) * 0.49 : light;
          const glint = shine + 32 * rim * rim;
          out[p] = value * red + glint + 40 * highlight;
          out[p + 1] = value * green + glint + 165 * highlight;
          out[p + 2] = value * blue + 1.12 * glint + 130 * highlight;
          out[p + 3] = 255;
        }
    }
    return { load, section, resolve };
  }

  // Software neural study plates. Work in unshifted atlas millimetres:
  // separating a hemisphere must not slide the vessels across its surface.
  function neuralMaterial(noise) {
    const { abs, min, max, sqrt, sin, cos, atan2 } = Math;
    const { smoothstep, lerp } = MathLib;
    const size = 2048;
    let pia = null;
    // Reuse the equal-area hemispheric chart and the same arterial roots.
    // Fade the small branches on inward-facing surfaces and at a distance.
    function vessels(data, x, y, z, pixel, i, j, k, a, b, c) {
      const hx = (x + 0.68) / 66,
        hy = (y - 18) / 61,
        hz = (z - 3) / 86;
      const r = sqrt(hx * hx + hy * hy + hz * hz);
      if (r < 0.659 || abs(hx) < 0.03 * r || pixel >= 0.76) return 0;
      const n = data.normals;
      const nx = a * n[3 * i] + b * n[3 * j] + c * n[3 * k];
      const ny = a * n[3 * i + 1] + b * n[3 * j + 1] + c * n[3 * k + 1];
      const nz = a * n[3 * i + 2] + b * n[3 * j + 2] + c * n[3 * k + 2];
      const inside = (hx * nx + hy * ny + hz * nz) / r;
      if (inside < 0.087) return 0;
      const angle = abs(hx) / r;
      const cover =
        smoothstep(0.659, 0.929, r) *
        smoothstep(0.03, 0.212, angle) *
        smoothstep(0.087, 0.484, inside) *
        (1 - smoothstep(0.18, 0.76, pixel));
      const scale = ((66 / 204) * size * sqrt(2 / (1 + angle))) / r;
      if (!pia) pia = corticalVessels(data.source, size);
      const half = size / 2 - 0.5;
      return cover * bilinear(pia, size, half + hz * scale, half + hy * scale, 2, Number(hx < 0));
    }

    function shade(sample, data, coat, colors, pixel, x, y, z, grain, tissue, u, rim, slice, i, j, k, a, b, c) {
      const code = coat?.[3];
      const organ = data.organ;
      const depth = slice ? contourDepth(slice.edges, i / 2, a, b, c) : 0;
      const m = noise(0.343 * x + 0.33 * tissue, 0.343 * y, 0.343 * z + 0.31 * grain);
      const cell = noise(1.32 * x + 0.74 * m, 1.32 * y + 0.53 * tissue, 1.32 * z + 0.57 * m);
      const glow = 0.788 + 0.172 * tissue + 0.111 * m + 0.092 * cell + 0.075 * grain;
      let red,
        green,
        blue,
        shine = sample.shine;
      let light = slice ? 1 : 0.945 * sample.light + 0.084;
      if (code === 50) {
        const line = noise(1.382 * x + 0.37 * m, 0.229 * y + cell, 0.857 * z + 0.83 * tissue);
        if (slice) {
          const layer = depth + 0.24 * (grain - 0.5) + 0.57 * (m - 0.5);
          const inner = smoothstep(0.15, 2.87, layer);
          const band = 1 - smoothstep(0.04, 0.29, abs(layer - 1.33 - 0.35 * tissue));
          const outer = 1 - smoothstep(0.08, 0.413, depth);
          red = 162 + 85 * inner + 21 * band + 20 * outer;
          green = 76 + 91 * inner + 17 * band + 19 * outer;
          blue = 73 + 65 * inner + 15 * band + 16 * outer;
          light *= 0.89 + 0.178 * line;
        } else {
          const trace = vessels(data, x, y, z, pixel, i, j, k, a, b, c);
          const wash = smoothstep(0.058, 0.86, u);
          const artery = min(0.845, 0.645 * trace + 0.458 * wash);
          const lobe = noise(0.064 * x + 0.08 * cell, 0.064 * y, 0.064 * z);
          const tone = 0.24 + 0.72 * lobe;
          const sheen = smoothstep(0.372, 0.798, line);
          const crease = 1 - smoothstep(0.3, 0.82, light);
          red = lerp(206 + 49 * tone - 17 * crease, 144, artery) + 23 * sheen;
          green = lerp(103 + 96 * tone - 36 * crease, 22, artery) + 16 * sheen;
          blue = lerp(95 + 76 * tone - 28 * crease, 26, artery) + 13 * sheen;
          shine *= 0.64 + 0.63 * cell + 0.33 * trace;
        }
      } else if (code === 51) {
        const bud = noise(2.47 * x + 0.34 * m, 2.47 * y + 0.47 * tissue, 2.47 * z + 0.32 * cell);
        const blush = 0.79 * smoothstep(0.26, 0.76, bud) + 0.19 * m;
        red = 138 + 122 * blush;
        green = 32 + 131 * blush;
        blue = 36 + 91 * blush;
        shine *= 0.43 + 1.47 * blush;
      } else if (code === 55) {
        const side = abs(x) + 0.421 * abs(z - 25);
        const fibers = noise(2.85 * side + 0.39 * m, 1.88 * (y + 0.155 * z), 0.152 * z);
        red = 229 + 46 * fibers;
        green = 190 + 59 * fibers;
        blue = 134 + 53 * fibers;
      } else if (organ === organs.cerebellum) {
        const dx = x + 0.68,
          dy = y + 33,
          dz = z + 37.7;
        if (slice) {
          const threads = noise(dx * 0.24 + tissue, dy * 0.787 - dz * 0.214 + tissue, dz * 0.253 + tissue);
          const soft = depth + 0.65 * (tissue - 0.5) + 0.34 * (threads - 0.5) + 0.16 * (grain - 0.5);
          const pale = smoothstep(0.56, 1.62, soft);
          const limen = 1 - smoothstep(0.035, 0.321, abs(soft - 0.648));
          red = 176 + 93 * pale - 25 * limen;
          green = 79 + 146 * pale - 23 * limen;
          blue = 71 + 110 * pale - 20 * limen;
          light *= 0.841 + 0.18 * threads + 0.102 * m;
        } else {
          // Angular harmonics wrap around each half. Attenuate frequencies
          // using the projected arc per pixel to avoid aliasing on zoom-out.
          const side = abs(dx),
            arch = smoothstep(2, 25, side);
          const low = noise(0.045 * dx, 0.066 * dy, 0.071 * dz);
          const base = dy + 7.8 * arch - 1.5 * smoothstep(31, 53, side) - 1.2;
          const left = -dz - 1.3 * arch,
            up = (base - 0.083 * dz) * (1 + 0.33 * arch);
          const radius = max(0.01, sqrt(left * left + up * up));
          const phi =
            atan2(up, left) +
            0.009 * side -
            0.014 * max(0, side - 26) +
            0.174 * (low - 0.5) +
            0.047 * (tissue - 0.5) +
            0.0077 * (m - 0.5);
          const major = 11 * phi + 2.73 * low + 0.169 * side - 0.053 * radius;
          const lobe = sin(major);
          const phase = 79 * phi + 1.94 * lobe + 2.14 * tissue + 0.063 * radius + 0.045 * side;
          const detail = 2 * phase + 3.74 * low + 3.18 * m;
          const width = ((82 + 19 * cos(major)) * pixel) / radius;
          const arc = smoothstep(3.4, 13, radius);
          const folds = arc * (1 - smoothstep(0.94, 2.98, width));
          const fine = arc * (1 - smoothstep(0.61, 1.68, width));
          const folia = (0.5 + 0.5 * cos(phase)) ** 3.39 * folds;
          const secondary = (0.5 + 0.5 * cos(detail)) ** 3.75 * fine;
          const crease = (0.5 + 0.5 * cos(major)) ** 7.38 * arc;
          const furrow = 0.557 * folia + 0.187 * secondary + 0.427 * crease + 0.096 * (1 - folds);
          const groove = 0.093 * (1 - arch) + 0.87 * furrow + 0.114 * low;
          red = 248 - 108 * groove;
          green = 176 - 134 * groove;
          blue = 148 - 106 * groove;
          const slope =
            (0.083 + folia) * sin(phase) * folds + 0.256 * secondary * sin(detail) + 0.887 * crease * lobe;
          light *= 0.902 + 0.171 * low + 0.036 * tissue + 0.247 * slope;
          shine *= max(0, 0.8 + 0.88 * slope - 0.89 * groove);
        }
      } else if (organ === organs.brainstem) {
        const height = y + 0.275 * z;
        const bundle = noise(x * 1.254 + tissue * 0.83, height * 0.106, (z - 0.17 * height) * 1.35);
        const transverse = noise(x * 0.17 + tissue, height * 1.314, z * 0.729);
        const bands = lerp(bundle, transverse, smoothstep(-43, -31, height) * (1 - smoothstep(-21, -14, height)));
        red = 216 + 35 * bands;
        green = 146 + 63 * bands;
        blue = 116 + 53 * bands;
        if (slice) light *= 0.866 + 0.155 * smoothstep(0.046, 1.62, depth);
      } else if (organ === organs['white matter']) {
        const radius = sqrt((y - 0.7) ** 2 + (0.49 * z) ** 2);
        const thread = noise(x * 0.174 + 0.535 * tissue, radius * 2.4, z * 0.209 + 0.535 * tissue);
        red = 241 + 38 * thread;
        green = 212 + 51 * thread;
        blue = 167 + 58 * thread;
        if (slice) light *= 0.858 + 0.178 * smoothstep(0.039, 1.63, depth);
      } else if (organ === organs.ventricles) {
        const tint = 0.21 + 0.33 * rim + 0.28 * tissue;
        red = 49 + 131 * tint;
        green = 127 + 111 * tint;
        blue = 151 + 95 * tint;
        if (slice) light *= 0.741 + 0.306 * smoothstep(0.036, 2.13, depth);
        shine *= 1.25;
      } else {
        const tint = 0.235 + 0.434 * tissue + 0.18 * m;
        red = 169 + 85 * tint;
        green = 79 + 91 * tint;
        blue = 77 + 53 * tint;
        if (slice) light *= 0.849 + 0.188 * smoothstep(0.097, 1.74, depth);
      }
      if (colors && code >= 50 && code !== 51) {
        const value = (0.42 * red + 0.4 * green + 0.18 * blue) / 255;
        const scale = max(0.45, min(1.24, value * (code === 54 || code === 55 ? 1.15 : 1.455)));
        const paint = code === 52 ? 0.955 : 0.871;
        red = lerp(red, coat[0] * scale, paint);
        green = lerp(green, coat[1] * scale, paint);
        blue = lerp(blue, coat[2] * scale, paint);
      }
      sample.red = red;
      sample.green = green;
      sample.blue = blue;
      sample.shine = shine;
      sample.light = light * (organ === organs.ventricles ? 1 : glow);
    }
    return { shade };
  }

  // Match the digestive shader in organ space. Units are millimetres
  // relative to the stomach, including when a clip plane or camera moves.
  function digestiveSoftware(noise, cells) {
    const { abs, max, cos, sin, atan2, sqrt, floor } = Math;
    const { lerp, smoothstep } = MathLib;
    let vessels;
    // Project the same branching pattern as the GPU onto the outer coat.
    // The two channels contribute to one stain strength in the CPU pass.
    const n = 512;
    function trace(u, v) {
      const a = u * n - 0.5,
        b = v * n - 0.5;
      const x = floor(a),
        y = floor(b);
      const left = x & (n - 1),
        right = (x + 1) & (n - 1);
      const low = (y & (n - 1)) * n,
        high = ((y + 1) & (n - 1)) * n;
      return (
        lerp(
          lerp(vessels[low + left], vessels[low + right], a - x),
          lerp(vessels[high + left], vessels[high + right], a - x),
          b - y,
        ) / 255
      );
    }
    function network(nx, ny, nz, x, y, z) {
      if (!vessels) {
        const layers = serosaPattern(n);
        vessels = new Uint8ClampedArray(n * n);
        for (let i = 0; i < vessels.length; i++) vessels[i] = layers[i * 2] + 0.68 * layers[i * 2 + 1];
      }
      const a = nx * nx * nx * nx,
        b = ny * ny * ny * ny,
        c = nz * nz * nz * nz;
      const xz = b > 0.005 ? b * trace(x + 0.661, z + 0.661) : 0;
      const xy = c > 0.005 ? c * trace(x + 0.314, y + 0.314) : 0;
      const zy = a > 0.005 ? a * trace(z, y) : 0;
      return (xz + xy + zy) / max(0.001, a + b + c);
    }
    return (s, coat, pixel, x, y, z, cut, depth, grain, cloud, body) => {
      const code = coat[3],
        tube = code >= 20 && code <= 27;
      const close = 1 - smoothstep(0.15, 0.64, pixel);
      const film = noise(0.54 * x + 0.61 * body, 0.54 * y + 0.61 * body, 0.54 * z + 0.61 * body);
      const tone = 0.738 + 0.202 * cloud + 0.19 * body + 0.086 * film + 0.049 * grain;
      let [red, green, blue] = coat;
      let light = s.light,
        shine = s.shine;
      if (tube && cut) {
        // Keep the open lumen. Only the retained margin is tissue, with
        // pale outer serosa, a muscle layer, submucosa and mucosal rim.
        const d = depth + 0.048 * (grain - 0.5);
        const muscle = smoothstep(0.025, 0.136, d),
          coatBand = smoothstep(0.461, 0.589, d);
        const lining = smoothstep(0.624, 0.741, d);
        red = lerp(lerp(lerp(255, 208, muscle), 252, coatBand), 216, lining);
        green = lerp(lerp(lerp(227, 102, muscle), 196, coatBand), 89, lining);
        blue = lerp(lerp(lerp(171, 70, muscle), 139, coatBand), 68, lining);
        light =
          (0.822 + 0.122 * film + 0.069 * grain + 0.03 * close * sin(d * 62 + film)) *
          (1 - 0.198 * smoothstep(0.81, 1, depth));
        shine = 0;
      } else if (tube && depth) {
        // Visible far wall. The phase follows the bent gastric axis so
        // folds wrap around the interior instead of crossing the opening.
        const gastric = code === 20;
        const radius = sqrt((x + 3) * (x + 3) + (y - 3) * (y - 3));
        const bend = atan2(y - 3, x + 3);
        const u = gastric ? radius : code === 21 ? x + 0.33 * z : y;
        const v = gastric ? bend * 42 : code === 21 ? y : x + 0.36 * z;
        const w = z + (gastric ? 4.32 : 2.32) * (cloud - 0.5);
        const broad = noise(0.156 * u + 0.57 * body, 0.043 * v + 0.094 * film, 0.173 * w + 0.16);
        const strip = noise(0.297 * u + 0.46 * broad, 0.061 * v + 0.46 * broad, 0.32 * w + 0.14 * body);
        const ripple = lerp(strip, broad, 0.72);
        let relief = smoothstep(0.179, 0.736, ripple);
        let crease = 1 - smoothstep(0.024, 0.246, abs(ripple - 0.449));
        let sheen = 0;
        if (gastric) {
          const r = 36 + 30 * smoothstep(-1.65, -0.19, bend) - 32 * smoothstep(0.3, 1.14, bend);
          const center = 77 - 33 * smoothstep(-1.15, 0, bend) - 13 * smoothstep(0.18, 1.24, bend);
          const a = radius - r,
            b = z - center,
            span = sqrt(a * a + b * b);
          const phi = atan2(b, a + 0.00001);
          const scale = 5.1 / max(1, span);
          const large = noise(a * scale, b * scale, bend * 2.73);
          const drift = noise(
            2.1 * a * scale + 0.49 * body,
            2.1 * b * scale + 0.49 * body,
            bend * 5.733 + 0.49 * body,
          );
          const wave = 23 * phi + 10.2 * large + 4.31 * drift + 1.33 * body + 0.84 * film;
          const ridge = 0.5 + 0.336 * cos(wave) + 0.164 * cos(17 * phi + 9.21 * broad + 0.88 * body);
          const ends = smoothstep(0.14, 0.53, 0.62 * body + 0.38 * large) * smoothstep(5, 19, span);
          relief = lerp(relief, ridge, 0.821 * ends);
          crease = lerp(crease, 1 - smoothstep(0.46, 0.856, ridge), 0.717 * ends);
          sheen = ends * smoothstep(0.754, 0.965, ridge + 0.18 * sin(wave)) * smoothstep(0.28, 0.8, film);
        }
        const p = 0.59 * relief + 0.26 * film + 0.15 * grain;
        red = 146 + 104 * p;
        green = 49 + 88 * p;
        blue = 37 + 74 * p;
        light =
          (0.49 + 0.504 * light) *
          tone *
          (0.863 + 0.183 * relief - 0.169 * crease + 0.079 * close * (grain - 0.5));
        shine = shine * (0.27 + 0.714 * relief) + 37 * sheen + 27 * smoothstep(0.773, 0.947, p);
      } else {
        const stain =
          !cut && close > 0 && (code <= 29 || code === 31 || code === 32)
            ? network(s.nx, s.ny, s.nz, (x + 0.37 * body) / 96, (y + 0.34 * film) / 96, (z + 0.5 * cloud) / 96) *
              close
            : 0;
        if (tube) {
          const fiber = noise(1.036 * x + 0.34 * film, 0.126 * y + 0.51 * body, 0.916 * z + 0.42 * cloud);
          const cross = noise(0.155 * x + 0.59 * body, 1.117 * y + 0.57 * cloud, 1.389 * z + 0.56 * film);
          const veil = 0.69 * fiber + 0.31 * cross;
          const pearl = close * smoothstep(0.61, 0.838, 0.6 * veil + 0.28 * film + 0.12 * grain);
          red += 22 * pearl - 17 * stain;
          green += 43 * pearl - 59 * stain;
          blue += 34 * pearl - 36 * stain;
          light = (0.2 + 0.798 * light) * tone * (0.899 + 0.149 * veil + 0.061 * grain);
          shine *= 0.87 + 0.44 * film;
        } else if (code === 29 || code === 31 || code === 34) {
          const scale = code === 29 ? 0.357 : code === 34 ? 0.529 : 0.388;
          const cell = cells(scale * x + 0.19 * body, scale * y + 0.341 * film, scale * z + 0.69 * cloud);
          const ridge = 1 - smoothstep(0.013, 0.169, cell.margin);
          const lobe = 1 - smoothstep(0.12, 0.74, cell.radial);
          const fill = 0.272 * lobe + 0.224 * film + 0.127 * grain + 0.21 * body + 0.197 * cloud;
          red = red * (0.883 + 0.217 * fill) - 21 * stain;
          green = green * (0.742 + 0.538 * fill) - 38 * stain;
          blue = blue * (0.796 + 0.764 * fill) - 23 * stain;
          light = (cut ? 1 : 0.254 + 0.746 * light) * tone * (0.981 + 0.06 * lobe - 0.079 * ridge);
          shine *= 0.45 + 0.32 * lobe;
        } else if (code === 33) {
          if (cut) {
            const dy = y - 330,
              dz = z - 26;
            const ray = atan2(dy, dz),
              r = sqrt(dy * dy + dz * dz);
            const strand = noise(0.346 * r + 1.1 * body, 23 * ray + 2.95 * film, 1.78 * x + 0.65 * grain);
            const thread = noise(0.87 * r + 0.34 * grain, 67 * ray + 0.55 * strand, 5.3 * x + 0.38 * strand);
            const band = smoothstep(0.414, 0.874, 0.74 * strand + 0.26 * thread);
            red = 181 + 41 * band;
            green = 71 + 68 * band;
            blue = 57 + 49 * band;
            light = tone * (0.91 + 0.146 * grain);
            shine = 0;
          } else {
            const cell = cells(x * 1.425 + 0.19 * body, z * 1.425 + 0.18 * film, 0, true);
            const top = smoothstep(-0.14, 0.65, s.ny);
            const bud = (1 - smoothstep(0.042, 0.532, cell.radial)) * top * close;
            const line = x + 0.32 + 0.91 * (body - 0.5) + 0.264 * (film - 0.5);
            const groove =
              top * Math.exp((-line * line) / 0.524) * smoothstep(9, 25, z) * (1 - smoothstep(56, 72, z));
            const filmLight = smoothstep(0.33, 0.73, 0.61 * body + 0.39 * film);
            red += 11 * top + 26 * bud;
            green += top * (19 + 10 * filmLight) + 46 * bud;
            blue += top * (12 + 5 * filmLight) + 37 * bud;
            light = (0.174 + 0.826 * light) * tone * (1 - 0.247 * groove);
            shine *= 0.88;
          }
        } else {
          light *= tone;
          green -= 35 * stain;
          blue -= 21 * stain;
        }
      }
      s.red = red;
      s.green = green;
      s.blue = blue;
      s.light = light;
      s.shine = shine;
    };
  }

  // Compact bone and the spongy interior share the mesh contour. The
  // tissue pattern and cortical thickness are illustrative, as on WebGL.
  function skeletalSoftware(noise) {
    const { lerp, smoothstep } = MathLib;
    const { abs, max } = Math;
    return (s, coat, pixel, x, y, z, grain, cloud, marble, rim, depth, slice, i, a, b, c) => {
      const finish = coat[3];
      const flakes = noise(x * 0.682 + 0.28 * cloud, y * 0.682 + 0.28 * cloud, z * 0.682 + 0.28 * cloud);
      const fine = 1 - smoothstep(0.16, 0.68, pixel);
      const fleck = noise(3.78 * x, 3.78 * y, 3.78 * z);
      const pores = fine * smoothstep(0.64, 0.892, 0.67 * grain + 0.33 * fleck);
      let [red, green, blue] = coat;
      let light = s.light,
        shine = s.shine;
      if (slice) {
        const inner = contourDepth(slice.edges, i / 2, a, b, c);
        light = 1;
        shine = 0;
        if (finish === 1) {
          const root = smoothstep(0.04, 0.94, inner);
          red = 252 - 3 * root;
          green = 249 - 36 * root;
          blue = 235 - 82 * root;
          light = 0.961 + 0.076 * grain;
        } else if (!finish) {
          const u = 0.64 * x + 0.94 * marble,
            v = 0.51 * y + cloud,
            w = 0.69 * z + flakes * 0.61;
          const plate = noise(u * 1.25, v * 1.25, w * 1.25);
          const filament = noise(u * 2.76 + 0.5 * plate, v * 2.76 + 0.5 * plate, w * 2.76 + 0.5 * plate);
          const gaps = abs(0.67 * plate + 0.23 * filament + 0.1 * grain - 0.5);
          const branches = 0.55 * filament + 0.27 * plate + 0.18 * grain;
          const strands = 1 - smoothstep(0.018, 0.094, abs(branches - 0.479));
          const core = 1 - smoothstep(0.012, 0.106, gaps);
          const strut = lerp(0.76 * core, max(core, 0.83 * strands), smoothstep(0.19, 0.7, marble));
          const veil = 0.49 * grain + 0.26 * marble + 0.25 * cloud;
          const margin = 0.5 + 0.73 * cloud + 0.37 * marble + 0.12 * plate;
          const inside = smoothstep(margin - 0.15, margin + 0.16, inner);
          const shadow =
            (1 - 0.41 * smoothstep(0.13, 0.41, gaps)) * (0.81 + 0.19 * smoothstep(0, 1.3, inner - margin));
          const lattice = strut * (0.44 + 0.36 * veil);
          const edge = (0.82 + 0.36 * grain) * (1 - 0.106 * smoothstep(0.09, 0.45, abs(inner - margin + 0.4)));
          red = lerp(272 * edge, lerp((99 + 169 * veil + 32 * (filament - 0.48)) * shadow, 274, lattice), inside);
          green = lerp(
            242 * edge,
            lerp((32 + 162 * veil + 38 * (filament - 0.48)) * shadow, 227, lattice),
            inside,
          );
          blue = lerp(192 * edge, lerp((18 + 108 * veil + 29 * (filament - 0.48)) * shadow, 177, lattice), inside);
        }
      } else if (finish === 1) {
        // The original tooth's crown-to-root coordinate follows the tooth
        // even when the dentition is separated for inspection.
        const d = depth + 0.16 * (marble - 0.5) + 0.046 * (flakes - 0.5);
        const crown = 1 - smoothstep(0.88, 1.19, d);
        const edge = 1 - smoothstep(0.025, 0.46, d);
        const column = noise(x * 2.48 + marble, y * 0.25 + marble, z * 2.74 + marble);
        const root = 0.909 + 0.137 * marble + 0.071 * grain + 0.044 * (column - 0.5) - 0.075 * pores;
        const ivory = 1 - smoothstep(0.27, 0.98, d);
        red = lerp(235 * root, 257 - 12 * (edge + 0.66 * rim), crown);
        green = lerp(206 * root, 233 + 19 * ivory, crown);
        blue = lerp(164 * root, 204 + 31 * ivory + 16 * (edge + 0.66 * rim), crown);
        light = 0.174 + 0.826 * light;
        shine *= 0.42 + 0.79 * crown;
      } else if (finish) {
        light =
          (0.185 + 0.815 * light) * (0.831 + 0.142 * marble + 0.094 * flakes + 0.086 * cloud + 0.034 * grain);
        shine *= 0.72;
      } else {
        const stain = smoothstep(0.52, 0.849, 0.4 * cloud + 0.36 * marble + 0.24 * flakes);
        const line = abs(noise(x * 0.34 + 0.48 * cloud, y * 0.34 + 0.55 * marble, z * 0.34 + 0.3 * grain) - 0.5);
        const tracer = 1 - smoothstep(0.015, 0.087, line);
        red = lerp(red, 250, 0.276) - 26 * stain - 47 * pores + 12 * tracer;
        green = lerp(green, 235, 0.276) - 37 * stain - 52 * pores + 10 * tracer;
        blue = lerp(blue, 210, 0.276) - 40 * stain - 48 * pores + 7 * tracer;
        light *= 0.783 + 0.14 * cloud + 0.116 * marble + 0.1 * flakes + 0.052 * grain + 0.047 * fleck;
        shine *= 0.247 + 0.122 * flakes;
      }
      s.red = red;
      s.green = green;
      s.blue = blue;
      s.light = light;
      s.shine = shine;
    };
  }

  // Disc coordinates follow the fitted inclination of each level. Filter
  // the finest concentric lamellae when they are thinner than a pixel.
  function discSoftware(noise) {
    const { abs, cos, sin, sqrt } = Math;
    const { lerp, smoothstep } = MathLib;
    return (s, x, y, z, pixel, grain, cloud, body, cut) => {
      const ap = y + 0.102 - 0.166 * x * x;
      const radial = sqrt(1.024 * x * x + 1.311 * ap * ap);
      const edge = smoothstep(0.69, 0.962, abs(z));
      if (!cut) {
        const phase = 81 * (radial + 0.034 * z * z + 0.045 * (body - 0.53)) + 1.37 * cloud + 0.51 * grain;
        const turn = sin(0.5 * phase);
        const strand = noise(x * 8.93, y * 8.93, z * 26 + 4.6 * turn);
        const cross = z * 17.2 + 6.5 * turn * x * y + 1.89 * body;
        const threads = sin(cross) * (0.5 + 0.5 * sin(0.57 * cross + body));
        const layer = 0.15 + 0.55 * (0.62 * strand + 0.27 * body + 0.11 * grain) + 0.23 * edge;
        s.red = 161 + 85 * layer;
        s.green = 185 + 52 * layer;
        s.blue = 199 + 14 * layer;
        s.light *=
          0.773 +
          0.242 * body +
          0.115 * strand +
          0.086 * grain +
          0.072 * threads * (1 - smoothstep(1.3, 3.1, 81 * pixel));
        s.shine *= 0.54;
        return;
      }
      const drift = noise(x * 7.1 + cloud, y * 9.6, z * 5.5);
      const radius = radial - 0.073 * z * z + 0.053 * (body - 0.5) + 0.021 * (drift - 0.5);
      const ring = 164 * radius + 0.79 * cloud + 0.86 * drift + 0.89 * sin(27 * radius + 2.25 * grain);
      const aa = 1 - smoothstep(1.42, 3.48, 164 * pixel);
      const strand = 0.5 + 0.5 * sin(ring * 2.16 + 11.42 * z + 3.33 * body);
      const curl = noise(radius * 114, z * 8.3 + grain, radial * 4 + x * 1.77);
      const layer = smoothstep(-0.88, 0.27, cos(ring));
      const height = z + 0.054 * (grain - 0.5);
      const core = 1 - smoothstep(0.372, 0.587, sqrt(radius * radius + height * height) + 0.061 * (grain - 0.49));
      const bands = 0.636 + aa * (0.282 * layer + 0.093 * strand + 0.26 * curl - 0.342);
      const frost = noise(x * 66 + 0.62 * body, y * 66 + 0.62 * body, z * 18 + 0.62 * body);
      const tone = 0.724 + 0.163 * body + 0.109 * cloud + 0.166 * grain + 0.143 * frost;
      const gel = 0.28 * cloud + 0.26 * grain + 0.24 * drift + 0.14 * frost + 0.08 * body;
      const glint = smoothstep(0.605, 0.864, 0.588 * frost + 0.412 * grain);
      s.red = lerp(lerp((125 + 146 * bands) * tone, 212, edge), 79 + 129 * gel + 47 * glint, core);
      s.green = lerp(lerp((132 + 122 * bands) * tone, 198, edge), 122 + 119 * gel + 63 * glint, core);
      s.blue = lerp(lerp((127 + 94 * bands) * tone, 180, edge), 145 + 106 * gel + 68 * glint, core);
      s.light = 1;
      s.shine = 0;
    };
  }
  // Software rendering of the independent pulmonary reconstruction.
  // Map each section to its own mesh contour in millimetres. All tissue
  // coordinates stay on the unshifted lobe while the lobes are separated.
  function pulmonaryMaterial(noise, cells) {
    const { abs, min, sin, floor } = Math;
    const { lerp, smoothstep } = MathLib;
    function shade(sample, data, pixel, x, y, z, grain, film, bed, u, t, slice, i, j, k, a, b, c) {
      let { light, shine } = sample;
      const rgb = data.rgb;
      let red = rgb[0],
        green = rgb[1],
        blue = rgb[2];
      const weave = noise(0.531 * x + 0.68 * bed, 0.517 * y, 0.506 * z + 0.24 * film);
      const ground = 0.41 * film + 0.34 * bed + 0.25 * weave;
      const depth = slice ? contourDepth(slice.edges, i / 2, a, b, c) : 0;
      if (data.source.parts[0].isLobe) {
        // The same two closest cell centres define septa on the cut and
        // the pleural surface. Resolve finer pores at close zoom.
        const wx = x * 0.098 + 0.37 * film + 0.12 * bed;
        const wy = y * 0.091 + 0.31 * noise(x * 0.056, y * 0.066, z * 0.067) + 0.15 * weave;
        const wz = z * 0.105 + 0.43 * noise(x * 0.078, y * 0.051, z * 0.047) + 0.13 * bed;
        const { margin } = cells(wx, wy, wz);
        const septum = (1 - smoothstep(0.01, 0.082 + 0.09 * pixel, margin)) * smoothstep(0.234, 0.73, ground);
        const pores = noise(1.76 * x + 0.38 * bed, 1.62 * y, 1.77 * z + 0.36 * weave);
        const pit = smoothstep(0.512, 0.761, 0.5 * grain + 0.28 * pores + 0.22 * weave);
        if (slice) {
          const border = 1 - smoothstep(0.138, 0.717, depth);
          const fill = smoothstep(0.248, 0.76, 0.4 * film + 0.39 * bed + 0.21 * weave);
          const open = smoothstep(0.418, 0.674, 0.57 * pores + 0.28 * grain + 0.15 * weave);
          const tissue = (0.888 + 0.269 * weave + 0.151 * grain) * (1 - 0.267 * open - 0.071 * pit);
          const rim = 0.87 * border + 0.31 * septum * (1 - border);
          red = lerp((142 + 111 * fill) * tissue, 255, rim);
          green = lerp((56 + 106 * fill) * tissue, 209, rim);
          blue = lerp((52 + 82 * fill) * tissue, 177, rim);
          light = 1;
          shine = 0;
        } else {
          const pigment = smoothstep(0.235, 0.79, ground);
          red *= 0.833 + 0.213 * pigment;
          green *= 0.693 + 0.434 * pigment;
          blue *= 0.731 + 0.417 * pigment;
          light *= 0.836 + 0.227 * weave + 0.106 * grain - 0.147 * pit - 0.163 * septum;
          shine *= 0.86 + 0.27 * weave;
        }
      } else if (data.organ === organs['lung-artery'] || data.organ === organs['lung-vein']) {
        if (slice) {
          const artery = data.organ === organs['lung-artery'];
          const dist = depth / (artery ? 0.62 : 0.39);
          const line = 0.19 + 0.43 * (1 - smoothstep(0.069, 0.39, dist)) + 0.156 * ground;
          const lumen = smoothstep(0.741, 1.128, dist);
          const tint = 0.394 + 0.461 * (1 - smoothstep(0.451, 2.71, dist));
          red = lerp(lerp(red * 1.19, 255, line), red * tint + 8, lumen);
          green = lerp(lerp(green * 1.19, 211, line), green * tint + 3, lumen);
          blue = lerp(lerp(blue * 1.19, 186, line), blue * tint + 8, lumen);
          light = 0.862 + 0.16 * grain + 0.122 * weave;
          shine = 0;
        } else {
          light *= 0.781 + 0.351 * ground + 0.115 * grain;
          shine *= 0.93 + 0.35 * weave;
        }
      } else if (slice) {
        const width = data.organ === organs['lung-trachea'] ? 1.32 : 0.71;
        const aa = min(width * 0.31, pixel * 0.28);
        const pleat = smoothstep(0.53, 0.76, 0.73 * weave + 0.27 * grain);
        const dist = depth + 0.094 * (bed - 0.5) - 0.143 * pleat;
        const wall = 1 - smoothstep(width * 0.79 - aa, width * 1.15 + aa, dist);
        const throat = smoothstep(width, 1.59 + width * 1.75, dist);
        const edge = smoothstep(0, width, dist);
        red = lerp(62 - 48 * throat, 269 - 31 * edge, wall);
        green = lerp(35 - 26 * throat, 244 - 91 * edge, wall);
        blue = lerp(29 - 16 * throat, 205 - 91 * edge, wall);
        light = 0.867 + 0.189 * grain + 0.111 * weave;
        shine = 35 * wall * (1 - smoothstep(0.025, 0.284 + aa, abs(dist - 0.675 * width)));
      } else {
        // Curvature on the trachea and the proximal axes of both main
        // bronchi are shared with WebGL, including the posterior gap.
        let plate = lerp(0.18 + 0.484 * smoothstep(0.28, 0.69, ground), smoothstep(0.159, 0.836, u), t);
        let depression = 0;
        if (data.organ === organs['lung-bronchi']) {
          const f = data.field;
          const along = a * f[i * 4 + 2] + b * f[j * 4 + 2] + c * f[k * 4 + 2];
          const mask = a * f[i * 4 + 3] + b * f[j * 4 + 3] + c * f[k * 4 + 3];
          const aa = min(0.31, pixel * 0.12);
          const band =
            along * (0.17 + 0.00043 * along) +
            0.148 * film +
            0.119 * bed +
            0.025 * weave +
            0.09 * sin(0.38 * along + 0.1 * z) +
            0.04 * sin(0.64 * x + 0.2 * z);
          const ridge = abs(band - floor(band) - 0.5);
          const crest = 1 - smoothstep(0.19 - aa, 0.355 + aa, ridge + 0.104 * (bed - 0.5));
          const arc = mask * (0.39 + 0.61 * smoothstep(0.232, 0.543, ground)) * (1 - smoothstep(0.11, 0.31, aa));
          plate = lerp(plate, crest, 0.86 * arc);
          depression = arc * (1 - crest) * 0.134;
        }
        red = 212 + 53 * plate;
        green = 119 + 112 * plate;
        blue = 94 + 106 * plate;
        light *= 0.846 + 0.111 * film + 0.11 * weave + 0.094 * grain - depression;
        shine *= 0.84 + 0.33 * plate;
      }
      sample.red = red;
      sample.green = green;
      sample.blue = blue;
      sample.light = light;
      sample.shine = shine;
    }
    return { shade };
  }

  // The software renderer traces toward each HRA papilla in the same
  // unshifted millimetres as the GPU. No screen-space stripe textures.
  function renalSoftware(noise, cells) {
    const { lerp, smoothstep } = MathLib;
    return (sample, part, pixel, x, y, z, slice, i, a, b, c) => {
      const { role, tip } = part;
      const depth = slice ? contourDepth(slice.edges, i / 2, a, b, c, 9) : 9;
      const edge = 1 - smoothstep(0, 0.42 + 0.27 * pixel, depth);
      const wash = noise(0.072 * x, 0.072 * y, 0.072 * z);
      const patch = noise(0.313 * x + 0.57 * wash, 0.313 * y + 0.57 * wash, 0.313 * z + 0.57 * wash);
      const grain = noise(x * 1.621 + 0.44 * patch, y * 1.621 + 0.44 * patch, z * 1.621 + 0.44 * patch);
      const fine = noise(x * 5.14, y * 5.14, z * 5.14);
      let red, green, blue;
      if (slice) {
        sample.shine = 0;
        sample.light = 1;
      }
      if (role === 'pyramid' || role === 'papilla') {
        const dx = x - 1000 * tip[0],
          dy = y - 1000 * tip[1],
          dz = z - 1000 * tip[2];
        const radius = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const w = (7 + 0.067 * radius) / Math.max(0.74, radius) + 0.025;
        const u = dx * w + 0.075 * wash,
          v = dy * w + 0.075 * noise(0.17 * x, 0.17 * y, 0.17 * z),
          t = dz * w + 0.075 * patch;
        const cones = noise(1.79 * u, 1.79 * v, 1.79 * t);
        const fibers = noise(3.62 * u + 0.22 * cones, 3.62 * v + 0.22 * cones, 3.62 * t + 0.22 * cones);
        const silk = noise(9.68 * u + 0.32 * fibers, 9.68 * v + 0.32 * fibers, 9.68 * t + 0.32 * fibers);
        const tone = 0.41 * cones + 0.28 * fibers + 0.21 * silk + 0.1 * fine;
        const line = smoothstep(0.2, 0.8, tone);
        const tipFade = role === 'papilla' ? 1 : 0.69 * (1 - smoothstep(2.4, 8.64, radius));
        const core = 0.767 + 0.233 * smoothstep(0.073, 1.3, depth);
        red = lerp(114 + 124 * line, 237 + 24 * fine, tipFade) * core + 19 * edge;
        green = lerp(35 + 94 * line, 158 + 57 * grain, tipFade) * core + 13 * edge;
        blue = lerp(38 + 49 * line, 89 + 51 * grain, tipFade) * core + 8 * edge;
        sample.shine *= 0.57;
      } else if (role === 'capsule' || (role === 'cortex' && !slice)) {
        const lace = cells(x * 0.221 + 1.38 * wash, y * 0.221 + 0.67 * patch, z * 0.221 + 1.44 * wash).margin;
        const veil = (1 - smoothstep(0.02, 0.117 + 0.08 * pixel, lace)) * smoothstep(0.43, 0.72, patch);
        const band = noise(x * 0.73 + 0.67 * wash, y * 0.132 + 0.48 * patch, z * 0.69);
        const tone = 0.41 * wash + 0.33 * patch + 0.174 * band + 0.086 * grain;
        const layer = slice ? 0.68 : role === 'capsule' ? 0.117 : 0.26;
        red = lerp(115 + 119 * tone, 249, layer) + 23 * veil;
        green = lerp(26 + 79 * tone, 155, layer) + 19 * veil;
        blue = lerp(21 + 58 * tone, 104, layer) + 15 * veil;
        sample.light *= 0.847 + 0.121 * band + 0.117 * grain + 0.061 * fine;
      } else {
        const dots = cells(x * 1.73 + 0.33 * patch, y * 1.51 + 0.33 * patch, z * 1.61 + 0.33 * patch).radial;
        const close = 1 - smoothstep(0.059, 0.32, pixel);
        const pit = (1 - smoothstep(0.044, 0.195 + 0.71 * pixel, dots)) * (0.21 + 0.79 * close);
        const roll = smoothstep(0.25, 7.74, depth + 0.65 * patch);
        const tone = 0.24 * wash + 0.31 * patch + 0.31 * grain + 0.14 * fine;
        const tint = (0.576 + 0.83 * tone) * (0.833 + 0.167 * smoothstep(0.17, 0.97, depth)) * (1 - 0.41 * pit);
        const pale = role === 'cortex' ? 0.115 : role === 'column' ? 0.559 : 0.923;
        red = lerp(164 + 66 * roll, 259, pale) * tint + 25 * edge;
        green = lerp(45 + 39 * roll, 142 + 68 * roll, pale) * tint + 19 * edge;
        blue = lerp(31 + 24 * roll, 94 + 34 * roll, pale) * tint + 9 * edge;
        sample.shine *= 0.63;
      }
      sample.red = red;
      sample.green = green;
      sample.blue = blue;
    };
  }

  // When WebGL2 is unavailable, project the *same* indexed anatomy into
  // a Canvas2D image on demand. The depth and ID buffers stay in bottom-left
  // coordinates so a label, a click, and the visible surface agree.
  function canvasAtlas(renderer, source) {
    const {
      groups,
      reduced,
      lungs,
      renal,
      microGroups,
      tissueInMotion,
      visibleBatches,
      cardiac,
      allParts,
      visibilityMap,
    } = source;
    const canvas = renderer.canvas,
      ctx = renderer.ctx2d;
    const finishes = [null, ...allParts.map(partFinish)];
    const teeth = [null, ...allParts.map(toothGuide)];
    const tendons = [null, ...allParts.map((p) => tendonRanges.get(p.key))];
    let width = 0,
      height = 0,
      image,
      depth,
      layer,
      ids,
      overlay,
      screen = new Float32Array();
    let matrix,
      view,
      plane,
      slab,
      clipAxis,
      partId,
      overId,
      faces,
      calls,
      caps,
      arterialView,
      abdominalView,
      neuralColors;
    // Screen x/y, reciprocal eye depth, shading, rim, signed depth on the cut.
    const stride = 6;
    let skin, organsView, fragments, organDetail, regional;
    const regionalMaterial = (batch) =>
      batch.group === 'digestive' || (batch.kind === 2 && batch.group !== 'meninges');
    function allocate(w, h) {
      if (width === w && height === h && canvas.width === w && canvas.height === h) {
        image.data.fill(0);
        depth.fill(0);
        ids.fill(0);
        return;
      }
      canvas.width = width = w;
      canvas.height = height = h;
      image = ctx.createImageData(w, h);
      depth = new Float32Array(w * h);
      ids = new Uint16Array(w * h);
      // Opaque plates (including 4K tissue prints) need no extra color
      // or ID buffer for transparent geometry.
      layer = overlay = null;
    }
    function transform(v, normals, uv, first, end, cap, kind, shift, recess = false) {
      if (screen.length < stride * end) screen = new Float32Array(stride * end);
      const m = matrix,
        a = view;
      for (let i = first; i < end; i++) {
        const j = i * (cap ? 4 : 3),
          k = i * stride,
          x = v[j] + shift[0],
          y = v[j + 1] + shift[1],
          z = v[j + 2] + shift[2];
        const w = m[3] * x + m[7] * y + m[11] * z + m[15];
        const inv = 1 / w;
        screen[k] = (0.5 + 0.5 * (m[0] * x + m[4] * y + m[8] * z + m[12]) * inv) * width;
        screen[k + 1] = (0.5 + 0.5 * (m[1] * x + m[5] * y + m[9] * z + m[13]) * inv) * height;
        screen[k + 2] = cap && ((kind >= 10 && kind <= 12) || recess) ? inv * 0.99999 : inv;
        screen[k + 5] = !cap && plane ? (x * plane[0] + y * plane[1] + z * plane[2] + plane[3]) * inv : 1;
        if (cap) {
          screen[k + 2] *= 1 - 0.00002 * cutRank(finishes[v[j + 3]]?.[3]);
          screen[k + 3] = 1.12;
          screen[k + 4] = 0;
          continue;
        }
        const nx = normals[j],
          ny = normals[j + 1],
          nz = normals[j + 2];
        const u = nx * a[0] + ny * a[4] + nz * a[8],
          t = nx * a[1] + ny * a[5] + nz * a[9],
          f = nx * a[2] + ny * a[6] + nz * a[10];
        const light = Math.max(0, (0.8 * f - 0.38 * u + 0.46 * t) * (f < 0 ? -1 : 1));
        const rim = (1 - Math.min(1, Math.abs(f))) ** 2;
        let ao = uv[2 * i + 1];
        if (kind === 2 && teeth[uv[2 * i]]) {
          const guide = teeth[uv[2 * i]];
          const root = MathLib.clamp(((v[j + 1] - guide.start) * guide.scale - 0.8) * 3, 0, 1);
          ao = MathLib.lerp(ao, 1, 0.61) - 0.28 * root;
        }
        screen[k + 3] = (0.43 + 0.68 * light + 0.2 * rim) * (0.38 + 0.62 * ao);
        if (arterialView === 2 && kind === 4 && uv[2 * i] !== partId && uv[2 * i] !== overId) {
          const d = Math.hypot(x + 0.00068, (y - 1.613) * 1.24, z - 0.014);
          const t = Math.min(1, Math.max(0, (d - 0.011) / 0.023));
          screen[k + 3] *= 1 - 0.57 * t * t * (3 - 2 * t);
        }
        screen[k + 4] = rim;
      }
    }
    // Rasterize at pixel centers. Interpolate reciprocal depth for the depth
    // test, and the homogeneous cut distance to clip edges crossing the plane.
    function triangle(i, j, k, id, paint, face) {
      const v = screen;
      const za = v[i + 2],
        zb = v[j + 2],
        zc = v[k + 2];
      if (!(za > 0 && zb > 0 && zc > 0)) return;
      const sa = v[i + 5],
        sb = v[j + 5],
        sc = v[k + 5];
      if (sa < 0 && sb < 0 && sc < 0) return;
      const ax = v[i],
        ay = v[i + 1],
        bx = v[j],
        by = v[j + 1],
        cx = v[k],
        cy = v[k + 1];
      const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
      const right = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
      if (left > right) return;
      const bottom = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
      const top = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
      if (bottom > top) return;
      const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(area) < 1e-8) return;
      const dx = (by - cy) / area,
        dy = (cx - bx) / area,
        ex = (cy - ay) / area,
        ey = (ax - cx) / area;
      const { alpha, ghost, shell, target, map } = paint;
      const coat = paint.usePalette && finishes[id];
      const border = coat && gutWalls[coat[3] - 20];
      // Keep the transition to tendon in object space. The cut has a
      // four-component position, the skin of a muscle has three.
      const tendon = paint.muscle && tendons[id];
      let ha, hb, hc;
      if (tendon) {
        const f = (paint.cap ? 4 : 3) / stride;
        ha = paint.muscle[i * f + 1] * za;
        hb = paint.muscle[j * f + 1] * zb;
        hc = paint.muscle[k * f + 1] * zc;
      }
      const tile = (border || paint.fibrous) && paint.section;
      const inner = border && !tile && area < 0 && plane;
      const rgb = inner
        ? [185, 74, 66]
        : tile && border
          ? [249, 186, 141]
          : paint.assembledEye && coat?.[3] === 12
            ? [10, 16, 19]
            : coat || paint.rgb;
      const highlight = !ghost && (overId === id ? 0.17 : partId === id ? 0.075 : 0);
      for (let y = bottom; y <= top; y++) {
        let u = (left + 0.5 - cx) * dx + (y + 0.5 - cy) * dy,
          q = (left + 0.5 - cx) * ex + (y + 0.5 - cy) * ey;
        let off = y * width + left;
        for (let x = left; x <= right; x++, off++, u += dx, q += ex) {
          const r = 1 - u - q;
          if (u < 0 || q < 0 || r < 0) continue;
          const inv = u * za + q * zb + r * zc;
          if (inv <= depth[off]) continue;
          const distanceToPlane = u * sa + q * sb + r * sc;
          if (distanceToPlane < 0 || (slab && !paint.cap && distanceToPlane > slab * inv)) continue;
          let margin = 0;
          if (tile) {
            // Perspective-correct lookup in the same contour field as GL.
            const a = i / 3,
              b = j / 3,
              c = k / 3,
              tex = tile.coords;
            const s = ((u * za * tex[a] + q * zb * tex[b] + r * zc * tex[c]) * tile.width) / inv;
            const t = ((u * za * tex[a + 1] + q * zb * tex[b + 1] + r * zc * tex[c + 1]) * tile.height) / inv;
            const distance = tile.pixels[Math.floor(t) * tile.width + Math.floor(s)] / 255;
            if (paint.fibrous) margin = 1 - MathLib.smoothstep(0.067, 0.53, 4 * distance);
            else {
              margin = (distance * 1000 * gutRange) / border;
              if (margin >= 1) continue;
            }
          }
          depth[off] = inv;
          const shade = u * v[i + 3] + q * v[j + 3] + r * v[k + 3];
          const rim = u * v[i + 4] + q * v[j + 4] + r * v[k + 4];
          const edge = 26 * rim;
          const p = ((height - 1 - y) * width + x) * 4;
          if (paint.deferred) {
            // Keep unshifted surface coordinates for deferred tissue shading.
            // A negative face offset identifies a four-component section.
            fragments.faces[off] = face;
            fragments.weights[2 * off] = (65535 * u * za) / inv;
            fragments.weights[2 * off + 1] = (65535 * q * zb) / inv;
            target[p] = 160 * shade;
            target[p + 1] = 255 * rim;
            target[p + 2] = 255 * highlight;
            // Until material resolution the spare alpha byte can distinguish
            // the back wall from the outer coat, or carry the cut wall depth.
            if (border) target[p + 3] = tile ? 255 * margin : inner ? 255 : 0;
            map[off] = id;
            continue;
          }
          target[p] = rgb[0] * shade + edge + 40 * highlight;
          target[p + 1] = rgb[1] * shade + edge + 165 * highlight;
          target[p + 2] = rgb[2] * shade + edge * 1.3 + 130 * highlight;
          target[p + 3] = 255 * alpha * (shell ? 0.2 + 0.76 * rim : 1);
          if (tendon) {
            const blend = 0.92 * tendon((u * ha + q * hb + r * hc) / inv) * shade;
            target[p] += blend * (224 - rgb[0]);
            target[p + 1] += blend * (195 - rgb[1]);
            target[p + 2] += blend * (167 - rgb[2]);
          }
          if (paint.fibrous) {
            // Keep the pale sheath registered to each muscle even when viewed
            // obliquely. Use lower-frequency shading than the GPU material.
            const coords = paint.fibrous,
              a = (i * 2) / 3,
              b = (j * 2) / 3,
              c = (k * 2) / 3;
            const x = (clipAxis + 1) % 3,
              y = (clipAxis + 2) % 3;
            const s = (u * za * coords[a + x] + q * zb * coords[b + x] + r * zc * coords[c + x]) / inv;
            const t = (u * za * coords[a + y] + q * zb * coords[b + y] + r * zc * coords[c + y]) / inv;
            const bands = Math.sin(s * 340 + id + Math.sin(t * 183)) + 0.67 * Math.sin(t * 416 + id);
            const tone = (0.953 + 0.061 * bands) * (1 - margin);
            target[p] = tone * target[p] + 242 * margin;
            target[p + 1] = tone * target[p + 1] + 202 * margin;
            target[p + 2] = tone * target[p + 2] + 166 * margin;
          }
          if (paint.disc) {
            const coords = paint.disc,
              a = (i * 2) / 3,
              b = (j * 2) / 3,
              c = (k * 2) / 3;
            const lateral = (u * za * coords[a] + q * zb * coords[b] + r * zc * coords[c]) / inv;
            const front =
              (u * za * coords[a + 1] + q * zb * coords[b + 1] + r * zc * coords[c + 1]) / inv +
              0.102 -
              0.166 * lateral * lateral;
            const height = (u * za * coords[a + 3] + q * zb * coords[b + 3] + r * zc * coords[c + 3]) / inv;
            const radial = Math.hypot(lateral * 1.012, front * 1.145) - 0.073 * height * height;
            const gel = MathLib.clamp((0.577 - Math.hypot(radial, height)) * 5.3, 0, 1);
            const bands = 10 * Math.sin(110 * radial + Math.sin(19 * radial + height)) * (1 - gel);
            target[p] = 203 + bands - 59 * gel + 40 * highlight;
            target[p + 1] = 194 + bands - 6 * gel + 165 * highlight;
            target[p + 2] = 177 + bands + 26 * gel + 130 * highlight;
          }
          if (paint.eye && coat) {
            const mm = 1000 / inv;
            paintEye(
              target,
              p,
              coat[3],
              paint.eye,
              i / 2,
              j / 2,
              k / 2,
              u * za * mm,
              q * zb * mm,
              r * zc * mm,
              shade,
            );
            target[p + 1] += 129 * highlight;
            target[p + 2] += 71 * highlight;
          }
          if (!ghost && alpha >= 0.13) map[off] = id;
        }
      }
    }
    let clearEye = false,
      eyeDetail = false,
      eyeField;
    // On the software path, reconstruct the unshifted position from the
    // perspective-correct weights. Only shade close, stationary surfaces.
    function paintEye(out, index, finish, v, i, j, k, a, b, c, light) {
      const x = a * v[i] + b * v[j] + c * v[k],
        y = a * v[i + 1] + b * v[j + 1] + c * v[k + 1],
        z = a * v[i + 2] + b * v[j + 2] + c * v[k + 2];
      const dx = x - (x > 0 ? 29.78 : -31.1),
        dy = y - 1595.88;
      if (finish === 11) {
        const r = Math.sqrt(dx * dx + dy * dy),
          t = Math.max(0, Math.min(1, (r - 1.59) / 4.84));
        const angle = Math.atan2(dy, dx);
        const wave = Math.sin(17 * angle - 1.1 * r) + 0.4 * Math.cos(33 * angle + 2 * r);
        const u = angle + 0.012 * wave + 0.013 * Math.sin(6 * angle - 1.4 * r);
        const rays = Math.sin(113 * u + 0.6 * r) + 0.39 * Math.cos(343 * u) + 0.75 * Math.sin(217 * u - 3 * r);
        const gold = Math.min(1, Math.max(0, 3.4 - 8.6 * t + 0.42 * wave));
        const rim = Math.min(1, 14 * t, 5 * (1 - t));
        const grain =
          (0.88 + 0.13 * wave + 0.23 * rays + 0.074 * Math.sin(31 * r + wave * 2)) * rim * (0.46 + 0.56 * light);
        out[index] = 17 + (50 + 143 * gold) * grain;
        out[index + 1] = 24 + (105 + 49 * gold) * grain;
        out[index + 2] = 27 + (123 - 37 * gold) * grain;
      } else if (finish === 15 && clearEye) {
        const dz = z - 67.59,
          inv = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
        const h = (view[0] * dx + view[4] * dy + view[8] * dz) * inv + 0.127;
        const u = (view[1] * dx + view[5] * dy + view[9] * dz) * inv - 0.207;
        const d = h * h + u * u;
        const glare = Math.min(1, Math.exp(-107 * d) * 0.58 + Number(Math.abs(h) < 0.061 && Math.abs(u) < 0.042));
        out[index] = 74 + 181 * glare;
        out[index + 1] = 125 + 130 * glare;
        out[index + 2] = 154 + 87 * glare;
        out[index + 3] = 18 + 228 * glare;
      } else if (finish === 8 || finish === 10) {
        const sclera = finish === 8;
        const gx = x - (x > 0 ? 29.15 : -30.51),
          gy = y - 1596.19,
          gz = z - 61.13;
        const length = Math.sqrt(gx * gx + gy * gy + gz * gz),
          zDir = gz / length;
        const scale =
          ((sclera ? 13 : 10.9) * Math.sqrt(2 / Math.max(0.0001, 1 + (sclera ? zDir : -zDir)))) / length;
        const qx = scale * gx * (x > 0 ? 1 : -1),
          qy = scale * gy;
        const n = 768,
          mapScale = n / (sclera ? 52 : 44);
        const col = Math.floor(n / 2 + qx * mapScale),
          row = Math.floor(n / 2 + qy * mapScale);
        if (col < 0 || row < 0 || col >= n || row >= n) return;
        if (!eyeField) eyeField = ocularVessels(n);
        const offset = 4 * (row * n + col);
        if (sclera) {
          const veins = eyeField[offset + 2] * Math.max(0, Math.min(0.72, (zDir + 0.18) * 4, (0.86 - zDir) * 9));
          out[index] -= 0.21 * veins;
          out[index + 1] -= 0.65 * veins;
          out[index + 2] -= 0.58 * veins;
        } else {
          const veins = Math.max(eyeField[offset], eyeField[offset + 1]);
          const disc = Math.max(0, 1 - ((qx + 1.26) ** 2 + ((qy - 2.14) * 0.8) ** 2));
          const spot = Math.max(0, 1 - 0.38 * ((qx - 3.3) ** 2 + (qy - 1.1) ** 2));
          out[index] = 178 + 47 * light - 0.34 * veins + 78 * disc - 71 * spot;
          out[index + 1] = 76 + 50 * light - 0.39 * veins + 119 * disc - 53 * spot;
          out[index + 2] = 38 + 30 * light - 0.09 * veins + 104 * disc - 18 * spot;
        }
      }
    }
    // Two export lids close the ascending aorta and arch at the same
    // transverse seam. Remove their nearly horizontal faces in a joined
    // section, preserving the lid when either part is viewed alone.
    function aorticLid(v, a, b, c) {
      const height = (v[a + 1] + v[b + 1] + v[c + 1]) / 3;
      if (Math.abs(height - 1.3600112) > 0.0011 || v[a + 2] + v[b + 2] + v[c + 2] < 0.045) return false;
      const x = v[b] - v[a],
        y = v[b + 1] - v[a + 1],
        z = v[b + 2] - v[a + 2];
      const dx = v[c] - v[a],
        dy = v[c + 1] - v[a + 1],
        dz = v[c + 2] - v[a + 2];
      const ny = z * dx - x * dz;
      return Math.abs(ny) > 0.7 * Math.hypot(y * dz - z * dy, ny, x * dy - y * dx);
    }
    function surface(batch, alpha, subset, ghost, tint, shift = stationary) {
      const exterior = batch.kind === 1;
      const lobe = batch.parts[0].isLobe;
      const guide =
        ((batch.group === 'digestive' || batch.group === 'heart' || batch.kind === 14) && alpha < 0.13) ||
        (lobe && alpha < 0.13) ||
        ((arterialView === 1 || (neuralColors && alpha < 0.13)) && batch.kind === 6) ||
        (abdominalView > 1 && alpha < 0.13);
      const rgb = tint || (guide ? [86, 184, 214] : exterior ? [50, 137, 161] : batch.color.map((c) => c * 255));
      const translucent = alpha < 0.998;
      if (translucent && !layer) {
        layer = new Uint8ClampedArray(width * height * 4);
        overlay = new Uint16Array(width * height);
      }
      const paint = {
        rgb,
        alpha,
        assembledEye: clearEye,
        usePalette:
          !guide &&
          !tint &&
          ((neuralColors && batch.kind === 6) ||
            batch.group === 'digestive' ||
            batch.kind === 13 ||
            batch.kind === 14 ||
            (batch.kind === 0 && !lobe) ||
            batch.kind === 2 ||
            (abdominalView === 1 && batch.group === 'liver') ||
            (arterialView === 2 && batch.group === 'cerebral arteries')),
        shell: exterior,
        ghost,
        target: translucent ? layer : image.data,
        map: translucent ? overlay : ids,
      };
      paint.skin = !!fragments && !translucent && !!batch.parts[0].skinStudy;
      paint.deferred =
        paint.skin || (organDetail && !translucent && !ghost && !tint && (!regional || regionalMaterial(batch)));
      const { positions, indices, normals, uvs } =
        paint.deferred && organDetail ? organsView.load(batch) : batch.geometry;
      if (batch.kind === 3 && !tint && !ghost) paint.muscle = positions;
      paint.eye = eyeDetail && batch.kind === 13 && !ghost ? positions : null;
      const selected = subset || batch.parts;
      const joint =
        plane &&
        batch.group === 'aortic' &&
        selected.some((p) => p.key === 'FJ3411') &&
        selected.some((p) => p.key === 'FJ3413');
      if (subset) {
        if (screen.length < stride * batch.count) screen = new Float32Array(stride * batch.count);
        for (const p of subset) {
          transform(positions, normals, uvs, p.vertex, p.vertex + p.n, false, batch.kind, shift);
          draw(p.start, p.m);
        }
      } else {
        transform(positions, normals, uvs, 0, positions.length / 3, false, batch.kind, shift);
        draw(0, batch.triangles);
      }
      function draw(start, count) {
        calls++;
        faces += count;
        for (let i = start, finish = start + 3 * count; i < finish; i += 3) {
          const a = indices[i],
            b = indices[i + 1],
            c = indices[i + 2];
          if (joint && aorticLid(positions, 3 * a, 3 * b, 3 * c)) continue;
          triangle(stride * a, stride * b, stride * c, uvs[a * 2], paint, i);
        }
      }
      if (!plane || ghost || guide || [1, 4].includes(batch.kind)) return;
      paint.cap = true;
      paint.eye = null;
      const angled = isOblique(plane);
      const distance = angled ? 0 : -plane[3] / plane[clipAxis] - shift[clipAxis];
      cap(distance);
      if (slab) cap(distance + slab * plane[clipAxis]);
      function cap(position) {
        const muscle = batch.kind === 3 || batch.kind === -1;
        const hair = paint.skin && (batch.group === 'skin-shaft' || batch.group === 'skin-follicle');
        const wall =
          paint.deferred &&
          organDetail &&
          batch.group !== 'discs' &&
          (regional || batch.group === 'heart' || batch.kind === 6 || batch.kind === 14 || batch.kind === 0);
        const outlines = batch.group === 'digestive' || muscle || hair || wall ? [] : null;
        const projected = angled && obliqueSection(batch.geometry, selected, plane, 0, shift, outlines);
        const cut = angled
          ? projected.vertices
          : sectionTriangles(batch.geometry, selected, clipAxis, position, outlines);
        if (!cut.length) return;
        if (batch.group === 'discs') paint.disc = discCoordinates(batch, cut);
        if (paint.skin) skin.section(batch.parts[0], cut, clipAxis, outlines);
        else if (paint.deferred && organDetail) {
          const range = batch.group === 'digestive' ? gutRange : batch.kind === 14 ? 0.009 : 0.004;
          const field = wall
            ? sectionField(angled ? projected.planar : cut, angled ? 2 : clipAxis, outlines, range)
            : null;
          if (batch.group === 'digestive') paint.section = field;
          organsView.section(selected, cut, field, paint.disc);
        } else if (outlines) paint.section = sectionField(cut, clipAxis, outlines, muscle ? 0.004 : gutRange);
        if (muscle) paint.fibrous = cut;
        if (paint.muscle) paint.muscle = cut;
        transform(
          cut,
          null,
          null,
          0,
          cut.length / 4,
          true,
          batch.kind,
          shift,
          lobe || batch.group === 'ocular attachments',
        );
        for (let j = 0; j < cut.length; j += 12) {
          const i = (stride * j) / 4;
          triangle(i, i + stride, i + 2 * stride, cut[j + 3], paint, -1 - j);
        }
        caps += cut.length / 12;
        calls++;
      }
    }
    function composite(shell, framing = null) {
      if (!layer) return;
      const out = image.data;
      for (let p = 0; p < layer.length; p += 4) {
        let a = layer[p + 3] / 255;
        if (!a) continue;
        if (framing) {
          const index = p >> 2;
          const x = (index % width) + 0.5 - width * 0.5;
          const y = Math.floor(index / width) + 0.5 - framing.middle;
          const distance = Math.sqrt(x * x + y * y) / framing.span;
          const t = Math.min(1, Math.max(0, (distance - 0.36) / 0.25));
          a *= 1 - t * t * (3 - 2 * t);
          if (!a) continue;
        }
        const b = ((1 - a) * out[p + 3]) / 255;
        for (let k = p; k < p + 3; k++) out[k] = (a * layer[k] + b * out[k]) / (a + b);
        out[p + 3] = 255 * (a + b);
      }
      for (let i = 0; i < ids.length; i++) {
        if (overlay[i] && (!shell || !ids[i])) ids[i] = overlay[i];
      }
      overlay.fill(0);
      layer.fill(0);
    }
    function surroundings(opt, part, camera) {
      if (!opt.where && !opt.flow && !opt.context) return;
      const name = part && refGroups[part.group][0];
      const heart = opt.flow || opt.context === 'heart';
      for (const batch of reduced.values()) {
        const show = opt.context
          ? ['thorax', 'spine', 'discs'].includes(batch.group)
          : heart
            ? cardiac.includes(batch.group) && batch.group !== 'chamber'
            : batch.layer === 'skeleton' || (batch.layer === name && batch.group !== 'chamber');
        if (show) surface(batch, opt.context ? 0.21 : 0.5, null, true, [106, 164, 188]);
      }
      composite(
        false,
        opt.flow || opt.context
          ? {
              middle: 0.5 * (1 - camera.frameOffset) * height,
              span: Math.max(1, Math.min(width, height * camera.frameFraction)),
            }
          : null,
      );
      depth.fill(0);
    }
    function render(camera, opt) {
      const moving = !!opt.motion && !opt.plane && !opt.only && !opt.flow;
      const visible = opt.renal
        ? renal.groups
        : opt.lung
          ? moving
            ? lungs.motion
            : lungs.groups
          : opt.study
            ? moving
              ? tissueInMotion()
              : microGroups
            : moving && !opt.keepDetail
              ? reduced
              : groups;
      const { part, batches } = visibleBatches(visible, opt, false);
      const w = Math.max(1, canvas.clientWidth),
        h = Math.max(1, canvas.clientHeight);
      const detailedSkin = opt.study && !moving;
      // Gut and bone studies can also include vessels or other guides.
      // Preserve their own renderers and process only the opaque tissue.
      regional =
        (!opt.motion || !!opt.printSize) &&
        !opt.slab &&
        (opt.tissueStudy ||
          opt.only?.group === 'digestive' ||
          refGroups[opt.only?.group]?.[0] === 'skeleton' ||
          (opt.level === 2 && opt.plane)) &&
        batches.some(({ batch, alpha }) => regionalMaterial(batch) && alpha >= 0.998);
      organDetail =
        !moving &&
        !opt.study &&
        !opt.flow &&
        !opt.where &&
        !opt.trace &&
        batches.length > 0 &&
        (regional ||
          opt.renal ||
          opt.lung ||
          (camera.radius < 0.62 &&
            (batches.every((b) => cardiac.includes(b.batch.group)) ||
              batches.every(
                ({ batch }) =>
                  batch.kind === 6 &&
                  (opt.neuralColors ||
                    (organs[batch.group] >= organs.brain && organs[batch.group] <= organs.ventricles)),
              ))));
      const detail = detailedSkin || organDetail;
      const density = Math.min(
        moving ? 0.8 : detail ? 2 : 1.6,
        Math.sqrt((moving ? 130000 : detail ? 1520000 : 850000) / (w * h)),
      );
      if (opt.printSize) allocate(...opt.printSize);
      else allocate(Math.max(1, Math.round(w * density)), Math.max(1, Math.round(h * density)));
      view = camera.getViewMatrix();
      matrix = camera.getViewProjMatrix(w / h);
      if (detail) {
        const count = width * height;
        if (fragments?.faces.length !== count) {
          fragments = { faces: new Int32Array(count), weights: new Uint16Array(2 * count) };
        }
        if (detailedSkin && !skin) skin = canvasSkin(microGroups);
        if (organDetail && !organsView) organsView = canvasOrgans(finishes);
      } else fragments = null;
      if (!opt.study) skin = null;
      if (!organDetail && !moving) organsView = null;
      const solo = opt.only && !opt.where;
      partId = solo ? 0 : opt.selected?.id || 0;
      overId = solo ? 0 : opt.hover?.id || 0;
      plane = opt.plane;
      slab = (plane && opt.slab) || 0;
      arterialView = opt.arterialView;
      neuralColors = opt.neuralColors;
      eyeDetail = !moving && camera.radius < 0.25;
      clearEye = !opt.only && !opt.trace && !opt.plane && opt.eyeSpread == null && !opt.uncoveredEye;
      abdominalView = opt.abdominalView;
      clipAxis = plane?.findIndex((x) => x !== 0);
      faces = calls = caps = 0;
      surroundings(opt, part, camera);
      const tint = opt.flow
        ? opt.flow.oxygenated
          ? [240, 123, 96]
          : [87, 170, 218]
        : opt.where
          ? [241, 134, 100]
          : null;
      // Resolve opaque tissue, partially visible organs and the technical
      // outer shell separately. The shell never steals a pick from an organ.
      const inside = clipTest(matrix, null, width, height);
      for (let pass = 0; pass < 3; pass++) {
        let painted = false;
        for (const { batch, alpha, shift, members: items, cast } of batches) {
          if ((batch.kind === 1 ? 2 : alpha < 0.998 ? 1 : 0) !== pass) continue;
          const members = shift === stationary ? onScreen(batch, items, inside) : items;
          if (members?.length === 0) continue;
          surface(batch, alpha, members, !!opt.trace && alpha < 0.13, tint || (!organDetail && cast), shift);
          painted = true;
        }
        if (painted && pass === 0 && detail) {
          const pixel =
            (2000 * camera.radius * Math.tan(0.5 * camera.fovY)) / (height * (camera.frameFraction || 1));
          if (detailedSkin) skin.resolve(image.data, ids, depth, width, height, pixel, fragments);
          else
            organsView.resolve(
              image.data,
              ids,
              depth,
              width,
              height,
              pixel,
              fragments,
              view,
              neuralColors,
              regional,
            );
        }
        if (painted && pass) composite(pass === 2);
      }
      ctx.putImageData(image, 0, 0);
      Object.assign(renderer.stats, {
        moving,
        drawCalls: calls,
        triangleCount: faces + caps,
        cutTriangles: caps,
        particleCount: 0,
        viewport: [width, height],
        frameCount: renderer.stats.frameCount + 1,
      });
      renderer.activeScale = opt.level || 1;
    }
    function pick(camera, x, y) {
      if (x < 0 || x >= 1 || y < 0 || y >= 1 || !ids) return;
      return allParts[ids[(height - 1 - Math.floor(y * height)) * width + Math.floor(x * width)] - 1];
    }
    const visibility = () => (ids ? visibilityMap(ids.slice(), width, width, height, 0) : null);
    return { render, pick, visibility, pickCell: () => null };
  }

  // Each lobe or tree occupies one draw batch. Restore the three
  // original corners from the first three child faces at each level.
  // This shares all source coordinates, normals and IDs with the still
  // model without embedding another vertex stream for motion.
  function lungMotion(batch, part, n, m) {
    const coarse = { group: part.group, count: n, triangles: m, parts: [{ ...part, n, m }] };
    Object.defineProperty(coarse, 'geometry', {
      configurable: true,
      get() {
        let { indices, positions, normals, uvs } = batch.geometry;
        for (let count = part.m; count > m; count /= 4) {
          const step = (3 * count) / 4;
          const parent = new Uint32Array(step);
          for (let i = 0; i < step; i += 3) {
            parent[i] = indices[i];
            parent[i + 1] = indices[step + i + 1];
            parent[i + 2] = indices[2 * step + i + 2];
          }
          indices = parent;
        }
        const data = {
          indices,
          positions: positions.subarray(0, 3 * n),
          normals: normals.subarray(0, 3 * n),
          uvs: uvs.subarray(0, 2 * n),
        };
        Object.defineProperty(coarse, 'geometry', { value: data });
        return data;
      },
    });
    return coarse;
  }
  // BodyParts3D 3.0 is a different reconstruction. Keep the nine meshes
  // together, apart from the 4.0 whole-body batches and their locator pass.
  const stationary = [0, 0, 0];
  function pulmonaryStudy(allowBase = false) {
    // Pages ships the original parent triangles first. Standalone and
    // atlas views keep the full stream and the pre-existing lazy decoder.
    if (allowBase && LUNG_DATA.primary && !LUNG_DATA.complete) {
      const variants = LUNG_INDEX.map(row => [row[10], row[11], row[7]]);
      const reader = { read: () => LUNG_DATA.primary };
      const { groups, parts } = decodeGeometry(LUNG_INDEX, reader, REF_INDEX.length + 1, variants);
      return { groups, parts, motion: groups, refine: () => LUNG_DATA.refine() };
    }
    const { groups, parts } = decodeGeometry(LUNG_INDEX, LUNG_DATA, REF_INDEX.length + 1);
    // Translation only. Separating the lobes is an exploded illustration,
    // never a respiratory cycle or a measured physical displacement.
    const offsets = {
      'lung-right-upper': [-0.141, 0.139, 0],
      'lung-right-middle': [-0.153, 0.015, 0.007],
      'lung-right-lower': [-0.139, -0.156, 0],
      'lung-left-upper': [0.139, 0.126, 0.006],
      'lung-left-lower': [0.132, -0.121, 0],
    };
    const full = [],
      apart = [],
      motion = new Map();
    for (const p of parts) {
      p.lungStudy = true;
      const batch = groups.get(p.group);
      Object.defineProperty(p, 'geometry', { get: () => batch.geometry });
      p.pulmonaryVessel = p.key === 'lung-artery' || p.key === 'lung-vein';
      p.offset = offsets[p.key] || stationary;
      p.isLobe = !!offsets[p.key];
      const vertices = [...p.bounds.min, ...p.bounds.max];
      const moved = vertices.map((value, i) => value + p.offset[i % 3]);
      p.splitBounds = MathLib.computeBounds(moved);
      full.push(...vertices);
      apart.push(...moved);
      const row = LUNG_INDEX[p.id - 1 - REF_INDEX.length];
      motion.set(p.group, lungMotion(batch, p, row[10], row[11]));
    }
    return {
      groups,
      motion,
      parts,
      bounds: MathLib.computeBounds(full),
      splitBounds: MathLib.computeBounds(apart),
    };
  }

  // Use the fitted proximal axes of FMA7409 in this reconstruction.
  // The arcs illustrate cartilage. They fade at the posterior membrane,
  // at side branches and before the more distal divisions of the tree.
  function mainBronchi(batch, field) {
    const { positions: p } = batch.geometry;
    const fade = MathLib.smoothstep;
    for (let i = 0; i < batch.count; i++) {
      const right = p[3 * i] < 0;
      const x = p[3 * i] * 1000 + (right ? 5.4 : -7);
      const y = p[3 * i + 1] * 1000 - (right ? 1382.4 : 1383);
      const z = p[3 * i + 2] * 1000 + (right ? 6.8 : 5.4);
      const a = right ? -0.5 : 0.667,
        b = right ? -0.855 : -0.735,
        c = right ? -0.137 : -0.123;
      const t = a * x + b * y + c * z;
      const back = z - t * c;
      const r = Math.sqrt((x - t * a) ** 2 + (y - t * b) ** 2 + back * back);
      const origin = fade(1.2, 6, t) * fade(1, 5, Math.abs(p[3 * i] * 1000));
      const branch = 1 - fade(right ? 8 : 7.6, right ? 10.2 : 9.7, r);
      const distal = 1 - fade(right ? 31 : 44, right ? 44 : 58, t);
      field[4 * i + 2] = Math.max(0, t);
      field[4 * i + 3] = origin * branch * distal * fade(-6.1, -2.5, back);
    }
    return field;
  }

  // Weight highlights by actual cartilage relief. Signed turning along
  // adjacent edges distinguishes raised rings from the grooves, including
  // where their spacing changes or the main bronchus forks.
  function airwayRelief(batch) {
    const { positions: p, normals: n, indices: t } = batch.geometry;
    const field = new Float32Array(4 * batch.count);
    if (batch.group === 'lung-bronchi') return mainBronchi(batch, field);
    for (const part of batch.parts) {
      if (!['lung-trachea', 'FJ2541', 'FJ2450', 'FJ2539'].includes(part.key)) continue;
      const end = part.start + part.m * 3;
      for (let k = part.start; k < end; k += 3) {
        for (let i = 0; i < 3; i++) {
          const id = t[k + i],
            a = id * 3,
            b = t[k + ((i + 1) % 3)] * 3;
          const x = p[a] - p[b],
            y = p[a + 1] - p[b + 1],
            z = p[a + 2] - p[b + 2];
          const length2 = x * x + y * y + z * z;
          if (length2 < 1e-10) continue;
          const turn = x * (n[a] - n[b]) + y * (n[a + 1] - n[b + 1]) + z * (n[a + 2] - n[b + 2]);
          const axial = part.group === 'lung-trachea' || part.key === 'FJ2541' ? (y * y) / length2 : 1;
          const weight = 0.16 + axial;
          field[4 * id] += (weight * turn) / length2;
          field[4 * id + 1] += weight;
        }
      }
      for (let i = part.vertex; i < part.vertex + part.n; i++) {
        const k = i * 4;
        const curvature = field[k] / Math.max(0.001, field[k + 1]);
        field[k] = Math.min(1, Math.max(0, 0.48 + 0.0028 * curvature));
        field[k + 1] = 1;
      }
    }
    return field;
  }
  // 3D Reference Organ for Kidney, Male, Left and Right v1.3 (HRA).
  // K. Browne & H. Schlehlein, 2024. CC BY 4.0. The native frame
  // is separate from both BodyParts3D reconstructions.
  const renalFinishes = {
    capsule: [171, 63, 50, 70],
    cortex: [205, 103, 72, 71],
    column: [227, 145, 97, 72],
    hilum: [246, 200, 142, 73],
    pyramid: [174, 67, 65, 74],
    papilla: [255, 210, 146, 75],
  };
  function renalAtlas(firstId) {
    const { groups, parts } = decodeGeometry(RENAL_INDEX, RENAL_DATA, firstId);
    const full = [];
    for (const p of parts) {
      const [, side, role, letter] = p.key.split('-');
      p.renalStudy = true;
      p.side = side;
      p.role = role;
      p.letter = letter;
      const batch = groups.get(p.group);
      Object.defineProperty(p, 'geometry', { get: () => batch.geometry });
      full.push(...p.bounds.min, ...p.bounds.max);
    }
    for (const { parts: items } of groups.values()) {
      for (let i = 0; i < items.length; i++) {
        const root = items[i];
        if (root.role !== 'pyramid' && root.role !== 'column') continue;
        const tip = items[++i];
        if (
          !tip ||
          tip.side !== root.side ||
          root.letter !== tip.letter ||
          tip.start !== root.start + 3 * root.m ||
          tip.role !== (root.role === 'pyramid' ? 'papilla' : 'hilum')
        )
          throw Error('Invalid renal seam at ' + root.key);
        root.peer = tip.key;
        tip.peer = root.key;
        root.tip = tip.tip = tip.bounds.center;
        root.solid = {
          id: root.id,
          key: root.key,
          start: root.start,
          m: root.m + tip.m,
          bounds: MathLib.computeBounds([
            ...root.bounds.min,
            ...root.bounds.max,
            ...tip.bounds.min,
            ...tip.bounds.max,
          ]),
        };
      }
    }
    return { groups, parts, bounds: MathLib.computeBounds(full) };
  }
  // The HRA pyramid and its matching papilla are two adjoining patches,
  // as are the column and hilum. Cap only a complete shared volume.
  // When a single patch is isolated its original rim stays open.
  function renalSections(parts) {
    const visible = new Set(parts.map((p) => p.key));
    return parts.flatMap((p) => (!p.peer ? [p] : p.solid && visible.has(p.peer) ? [p.solid] : []));
  }

  function renalOrigins(batch) {
    const values = new Float32Array(batch.count * 4);
    for (const p of batch.parts) {
      for (let i = p.vertex; i < p.vertex + p.n; i++) values.set(p.tip, 4 * i);
    }
    return values;
  }

  // The papilla of each individual HRA pyramid provides its own pole.
  // All grain, radial streaks and wet highlights are illustrative.
  const renalMaterial = `
    vec3 p=local*1000.;
    float px=max(length(dFdx(p)),length(dFdy(p)));
    float closeUp=1.-smoothstep(.059,.32,px);
    float wash=noise3(.072*p);
    float patchTone=noise3(.313*p+.57*wash);
    float sand=noise3(p*1.621+.44*patchTone);
    float pores=noise3(p*5.14);
    float depth=cutting?9.*texture(sectionEdges,weave.xy).r:9.;
    float edge=1.-smoothstep(0.,.42+.27*px,depth);
    if(finish==74||finish==75){
      vec3 origin=cutting?tissueAxis:weave.xyz;
      vec3 fromTip=p-origin*1000.;
      float radius=length(fromTip);
      vec3 ray=fromTip/max(.74,radius);
      // Arc-length coordinates keep the streaks anchored during orbit.
      vec3 q=ray*(7.+.067*radius)+.025*fromTip;
      q+=.075*vec3(wash,noise3(.17*p),noise3(.19*p+11.));
      float cones=noise3(q*1.79);
      float bundle=noise3(3.62*q+.22*cones);
      float fine=noise3(q*9.68+.325*bundle);
      float filament=noise3(21.*q+.166*cones+.36*fine);
      float thread=smoothstep(.67,.922,filament+.177*fine);
      float line=.41*cones+.278*bundle+.191*fine+.121*filament;
      vec3 heart=mix(vec3(.471,.115,.145),vec3(.911,.474,.354),smoothstep(.226,.787,line));
      heart+=vec3(.106,.095,.071)*thread;
      float peak=1.-smoothstep(2.4,8.64,radius);
      if(finish==75){
        float duct=1.-smoothstep(.083,.208,abs(noise3(2.97*p+.197*patchTone)-.79));
        color=mix(vec3(.926,.621,.381),vec3(1.,.867,.646),.19+.54*sand+.28*pores);
        color*=1.-.23*duct*closeUp;
      }else{
        color=mix(heart,vec3(.98,.693,.407),peak*.668);
        color*=.666+.239*bundle+.199*fine+.079*pores+.142*filament;
        if(!cutting)color=mix(color,vec3(.625,.243,.175),.16);
        color*=.737+.263*smoothstep(.08,1.4,depth);
        color=mix(color,vec3(1.,.607,.329),.22*edge);
      }
      N=microNormal(N,.000092*cones+.000044*bundle+.000018*fine+.000005*filament+.000006*pores+.000041*edge);
      spec=cutting?.006:.011;
      gloss=.213+.069*line;
    }else if(finish==70||finish==71&&!cutting){
      float membrane=noise3(p*.167+.65*patchTone);
      vec3 q=p+2.87*vec3(wash,noise3(p*.078+3.),noise3(p*.087+7.));
      float bands=noise3(q*vec3(.73,.132,.691));
      float thin=noise3(q*vec3(1.96,.319,1.46)+.41*bands);
      vec2 cells=lobules(.221*q);
      float lace=(1.-smoothstep(.017,.117+.083*px,cells.y-cells.x))*smoothstep(.44,.76,patchTone);
      color=mix(vec3(.495,.129,.126),vec3(.921,.396,.267),.41*wash+.38*membrane+.21*bands);
      color*=.829+.154*patchTone+.127*thin+.092*sand+.034*pores;
      color+=vec3(.111,.097,.087)*lace;
      if(finish==70){
        color=mix(color,vec3(.98,.675,.421),cutting?.73:.085+.076*thin);
      }else color*=vec3(1.16,1.23,1.116);
      N=microNormal(N,.000172*wash+.000080*membrane+.000049*bands+.000023*thin+.000007*pores);
      gloss=finish==70?.136+.061*sand:.234;
      spec=finish==70?.017:.009;
    }else{
      // Fine granular cortex and the intervening cortical columns.
      vec2 cells=lobules(p*vec3(1.73,1.51,1.61)+.33*patchTone);
      float dots=(1.-smoothstep(.044,.195+.71*px,cells.x))*(.21+.79*closeUp);
      float pale=finish==71?.086:finish==72?.592:.967;
      float grain=.24*wash+.31*patchTone+.31*sand+.14*pores;
      vec3 base=mix(vec3(.747,.236,.155),vec3(1.,.776,.507),pale);
      float roll=smoothstep(.25,7.74,depth+.65*patchTone);
      if(finish==71)base*=mix(vec3(.83,.67,.744),vec3(1.183,1.39,1.318),roll);
      if(finish==72)base*=mix(vec3(.92,.76,.77),vec3(1.09,1.18,1.16),roll);
      float lattice=noise3(p*.714+.259*noise3(p*1.09));
      base+=vec3(.112,.083,.052)*smoothstep(.498,.876,lattice);
      color=base*(.557+.838*grain);
      color=mix(color,vec3(.514,.142,.097),.58*dots);
      color+=vec3(.125,.098,.042)*edge;
      color*=.833+.167*smoothstep(.17,.97,depth);
      N=microNormal(N,.000129*wash+.000065*patchTone+.000023*sand+.000012*pores-.000027*dots+.000044*edge+.000010*lattice);
      gloss=.168+.136*sand;
      spec=cutting?.006:.012;
    }
  `;

  // BodyParts3D merges many distal tendons into the muscle surface. Use
  // soft material transitions in model space, with no new anatomical IDs.
  // Values are illustrative heights above the sole of this reconstruction.
  const tendonRanges = new Map();
  for (const [begin, end, names] of [
    [0.892, 0.981, [1472, 1473, 1475, 1487, 1489, 1490, 1491, 1492, 1496, 1497, 1498, 1499, 1517, 1518]],
    [0.884, 0.934, [1484, 1493, 1494, 1495]],
    [0.97, 1.045, [1502]],
    [0.114, 0.199, [1406, 1408, 1409, 1410, 1414, 1415, 1439, 1440]],
    [0.092, 0.131, [1411]],
    [0.366, 0.448, [1429]],
    [0.462, 0.517, [1433, 1441, 1442, 1443]],
    [0.401, 0.462, [1395, 1421, 1434, 1435, 1436, 1444]],
  ])
    for (const n of names) {
      const mask = (y) => 1 - MathLib.smoothstep(begin, end, y);
      tendonRanges.set('FJ' + n, mask);
      tendonRanges.set('FJ' + n + 'M', mask);
    }

  // Surface shading for the reference meshes, not a measurement of muscle
  // architecture. Long bundles follow a principal axis. Broad fan-shaped
  // muscles need a longitudinal guide because their widest axis can run
  // across the fibres. Use the same frame for full and moving geometry.
  function tissueFrame(part, positions) {
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const unit = (v) => {
      const n = Math.hypot(...v) || 1;
      return v.map((x) => x / n);
    };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const start = 3 * part.vertex,
      end = start + 3 * part.n;
    const origin = part.bounds.center,
      side = origin[0] < 0 ? -1 : 1;
    const name = part.name.toLowerCase();
    // The serratus wraps around the ribs. An axis through the tallest
    // dimension would draw vertical stripes across the individual slips.
    // Use distance around the rib cage and fan out from the medial border
    // of the scapula. These are illustrative, body-fixed material coordinates.
    if (name.includes('serratus anterior')) {
      return Object.assign(
        (v, index, out) => {
          const k = 3 * index,
            j = 4 * index;
          const x = Math.abs(v[k]) * 800,
            y = v[k + 1] * 1000,
            z = v[k + 2] * 1000 + 11;
          const azimuth = Math.atan2(z, x);
          const s = MathLib.clamp((azimuth + 0.96) / 1.57, 0, 1);
          const slope = MathLib.smoothstep(1270, 1380, y);
          const u = (y - 1317) / (0.44 + 0.87 * s + (0.27 - 0.56 * s) * slope);
          out[j] = 105 * azimuth;
          out[j + 1] = u;
          out[j + 2] = 0.125 * (Math.sqrt(x * x + z * z) - 103);
          out[j + 3] = 0.59 * (1 - MathLib.smoothstep(0, 0.17, s));
        },
        { axis: unit([side * 0.54, -0.19, 1]) },
      );
    }
    // Both halves of trapezius converge towards the shoulder. The middle
    // fibers run nearly horizontally between the upper and lower fans.
    if (name.includes('trapezius') && !name.includes('transverse')) {
      const ascending = name.includes('ascending');
      const axis = unit([side, ascending ? 1.33 : -1, 0.23]);
      return Object.assign(
        (v, index, out) => {
          const k = 3 * index,
            j = 4 * index;
          const x = 172 - Math.abs(v[k]) * 1000;
          const y = (ascending ? 1430 : 1410) - v[k + 1] * 1000;
          const d = Math.hypot(x, y);
          out[j] = d;
          out[j + 1] = Math.atan2(y, x) * 149;
          out[j + 2] = 0.12 * v[k + 2] * 1000;
          out[j + 3] = 0.65 * (1 - MathLib.smoothstep(24, 63, d));
        },
        { axis },
      );
    }
    function longitudinal() {
      if (part.group === 'pectorals') {
        if (name.includes('clavicular')) return [side, -0.41, -0.3];
        if (name.includes('abdominal')) return [side, 0.62, -0.52];
        return [side, 0.29, -0.48];
      }
      if (part.group === 'deltoids')
        return [side * 0.13, -1, name.includes('spinal') ? 0.55 : name.includes('clavicular') ? -0.31 : 0];
      if (name.includes('latissimus')) return [side, 0.94, 0.16];
      if (name.includes('trapezius')) return [side, 0.07, 0.19];
      if (name.includes('gluteus maximus')) return [side, -0.92, 0.09];
      if (name.includes('external oblique')) return [side, 0.93, -0.28];
      if (name.includes('internal oblique')) return [side, -1, -0.23];
      if (name.includes('transversus abdominis')) return [side, 0.06, -0.37];
      if (name.includes('intercostal')) return [side, name.includes('external') ? 0.84 : -0.9, -0.9];
      let xx = 0,
        xy = 0,
        xz = 0,
        yy = 0,
        yz = 0,
        zz = 0;
      for (let i = start; i < end; i += 3) {
        const x = positions[i] - origin[0],
          y = positions[i + 1] - origin[1],
          z = positions[i + 2] - origin[2];
        xx += x * x;
        xy += x * y;
        xz += x * z;
        yy += y * y;
        yz += y * z;
        zz += z * z;
      }
      let v = xx >= yy && xx >= zz ? [side, 0, 0] : yy >= zz ? [0, 1, 0] : [0, 0, 1];
      for (let step = 0; step < 12; step++) {
        const [x, y, z] = v;
        v = unit([xx * x + xy * y + xz * z, xy * x + yy * y + yz * z, xz * x + yz * y + zz * z]);
      }
      return dot(v, v) > 0.5 ? v : [0, 1, 0];
    }
    const axis = unit(longitudinal());
    const across = unit(cross(axis, Math.abs(axis[2]) < 0.86 ? [0, 0, 1] : [0, 1, 0]));
    const normal = cross(axis, across);
    const project = (v, i, u) =>
      1000 * ((v[i] - origin[0]) * u[0] + (v[i + 1] - origin[1]) * u[1] + (v[i + 2] - origin[2]) * u[2]);
    let low = Infinity,
      high = -Infinity;
    for (let i = start; i < end; i += 3) {
      const s = project(positions, i, axis);
      low = Math.min(low, s);
      high = Math.max(high, s);
    }
    // Collect the local centre and width in a small longitudinal profile.
    // Smooth neighbouring samples to keep broad streaks continuous.
    const length = Math.max(0.01, high - low),
      steps = 12;
    const bins = Array.from({ length: steps + 1 }, () => [0, 0, 0, 0]);
    const clamp01 = (x) => Math.min(1, Math.max(0, x));
    for (let i = start; i < end; i += 3) {
      const k = clamp01((project(positions, i, axis) - low) / length) * steps;
      const t = project(positions, i, across),
        u = project(positions, i, normal);
      const bin = bins[Math.round(k)];
      bin[0]++;
      bin[1] += t;
      bin[2] += u;
      bin[3] += t * t + u * u;
    }
    const profile = bins.map((_, k) => {
      let n = 0,
        x = 0,
        y = 0,
        r = 0;
      for (let j = 0; j <= steps; j++) {
        const [count, t, u, d] = bins[j],
          w = Math.exp(-0.29 * (j - k) ** 2);
        n += w * count;
        x += w * t;
        y += w * u;
        r += w * d;
      }
      x /= n;
      y /= n;
      return [x, y, Math.sqrt(Math.max(0.01, r / n - x * x - y * y))];
    });
    const width = Math.max(...profile.map((row) => row[2]));
    return Object.assign(
      (v, index, result) => {
        const i = 3 * index,
          out = 4 * index,
          s = project(v, i, axis);
        const u = clamp01((s - low) / length);
        const j = Math.min(steps - 1, Math.floor(steps * u)),
          f = steps * u - j;
        const a = profile[j],
          b = profile[j + 1];
        const lateral = project(v, i, across) - MathLib.lerp(a[0], b[0], f);
        const depth = project(v, i, normal) - MathLib.lerp(a[1], b[1], f);
        const ratio = MathLib.lerp(a[2], b[2], f) / width;
        const pull = 1 / (0.43 + 0.57 * ratio);
        result[out] = s;
        result[out + 1] = lateral * pull;
        result[out + 2] = depth * pull;
        result[out + 3] =
          (1 - MathLib.smoothstep(0.21, 0.74, ratio)) * (1 - MathLib.smoothstep(0.03, 0.29, Math.min(u, 1 - u)));
      },
      { axis },
    );
  }

  function tissueCoordinates(batch, frames, source = batch) {
    // The first upload may be the drag mesh. Anchor fiber directions
    // to the full geometry regardless of which view is opened first.
    if (source !== batch)
      for (const page of source.pages || [source])
        for (const p of page.parts) {
          if (!frames.has(p.key)) frames.set(p.key, tissueFrame(p, page.geometry.positions));
        }
    const { positions } = batch.geometry;
    const field = new Float32Array(batch.count * 4);
    for (const part of batch.parts) {
      if (!frames.has(part.key)) frames.set(part.key, tissueFrame(part, positions));
      const map = frames.get(part.key);
      const tendon = tendonRanges.get(part.key);
      for (let i = part.vertex; i < part.vertex + part.n; i++) {
        map(positions, i, field);
        if (tendon) field[4 * i + 3] = Math.max(field[4 * i + 3], tendon(positions[3 * i + 1]));
      }
    }
    return field;
  }

  // Cut the same local fiber field on any of the three planes. The
  // perimeter comes from the intersected mesh. The sheaths and internal
  // bundles are an educational pattern in millimetres, not histology.
  const fiberInterior = `
    vec3 d=normalize(tissueAxis);
    vec3 across=normalize(cross(d,abs(d.z)<.89?vec3(0.,0.,1.):vec3(0.,1.,0.)));
    vec3 mm=local*1000.;
    vec3 q=vec3(dot(mm,d),dot(mm,across),dot(mm,cross(d,across)));
    vec3 seed=fract(float(id)*vec3(.4943,.8971,.4378))*41.;
    q+=seed;
    float edge=texture(sectionEdges,weave.xy).r*4.;
    vec3 slow=q*vec3(.04,.15,.15);
    float wash=noise3(slow);
    float pools=noise3(slow*1.8+.7*wash);
    vec4 rough=texture(noiseField,(q*vec3(.194,1.7,1.7)+wash)/64.);
    float detail=rough.r;
    vec4 fine=texture(noiseField,(mm*4.13+seed)/64.);
    float pepper=fine.r;
    float secondary=noise3(q*vec3(.038,.492,.492)-pools);
    vec2 field=q.yz*.451+vec2(wash,pools)*.843+vec2(secondary,detail)*vec2(.394,.083);
    vec2 grid=floor(field),p=fract(field);
    vec2 nearest=vec2(10.);
    float pigment=.5;
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 offset=vec2(i,j);
      vec2 g=grid+offset;
      vec3 a=fract(g.xyx*vec3(.1031,.11369,.13787));
      a+=dot(a,a.yzx+19.19);
      vec3 h=fract((a.xxy+a.yzz)*a.zyx);
      vec2 diff=offset+.16+.68*h.xy-p;
      float r=dot(diff,diff);
      if(r<nearest.x){pigment=h.z;nearest.y=nearest.x;nearest.x=r;}
      else nearest.y=min(nearest.y,r);
    }
    vec2 radii=sqrt(nearest);
    float footprint=max(length(dFdx(field)),length(dFdy(field)));
    float aa=clamp(footprint*.57,.019,.175);
    float focus=1.-smoothstep(.12,.49,footprint);
    float walls=1.-smoothstep(.004,.037+aa,radii.y-radii.x);
    float linen=1.-smoothstep(.037,.118,abs(pools*.68+detail*.32-.474));
    float strands=1.-smoothstep(.018,.111,abs(detail-.392));
    float band=.71*wash+.29*pools;
    float film=1.-smoothstep(.092,.29+.36*band,edge);
    vec3 fascia=vec3(.977,.848,.716)*(.78+.23*wash+.22*detail+.084*pepper);
    vec3 flesh=tint*vec3(.969,.856,.889)*(.58+.53*band+.25*detail+.118*pepper);
    flesh*=1.+.34*focus*(pigment-.5)+.154*(seed.x/41.-.5);
    flesh+=vec3(.106,.026,.018)*smoothstep(.11,.76,band);
    float lace=1.-smoothstep(.014,.107,abs(.51*wash+.31*secondary+.18*detail-.453));
    float septa=.044*linen+.094*strands+.11*lace+focus*walls*(.206+.206*secondary);
    color=mix(flesh,fascia,septa);
    color*=.72+.28*smoothstep(.03,1.3,edge);
    color=mix(color,fascia,connective?.91:max(.91*weave.w,.84*film));
    // Filter gradients together with their height samples so highlights
    // stay soft even across adjacent fibers and sub-pixel section edges.
    vec3 g=(rough.gba-vec3(128./255.))*vec3(.044,.478,.478);
    vec3 slope=g.x*d+g.y*across+g.z*cross(d,across)+.172*(fine.gba-vec3(128./255.));
    N=normalize(N-(slope-dot(N,slope)*N));
    gloss=.22+.099*band;
    spec=.014+.012*film;
  `;

  // Illustrative microvasculature. Paint the two retinal arcades and the
  // anterior scleral field once, in mm, then sample them on the real tissue.
  // The two hemispheres use opposite Lambert azimuthal projections. Mipmaps
  // keep thin branches stable when zooming out.
  function ocularVessels(n = 1024) {
    const data = new Uint8Array(n * n * 4);
    let seed = 31041;
    const unit = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) | 0;
      return (seed >>> 0) / 4294967296;
    };
    const vary = () => 2 * unit() - 1;
    function dab(channel, x, y, radius, strength) {
      const scale = n / (channel === 2 ? 52 : 44);
      const a = x * scale + n * 0.5,
        b = y * scale + n * 0.5,
        r = radius * scale;
      const reach = Math.ceil(r + 1);
      for (let j = Math.max(0, Math.floor(b) - reach); j <= Math.min(n - 1, b + reach); j++) {
        for (let i = Math.max(0, Math.floor(a) - reach); i <= Math.min(n - 1, a + reach); i++) {
          const dx = i + 0.5 - a,
            dy = j + 0.5 - b;
          const coverage = Math.min(1, 2 * r, r + 0.62 - Math.sqrt(dx * dx + dy * dy));
          const k = (n * j + i) * 4 + channel;
          if (coverage > 0) data[k] = Math.max(data[k], Math.round(255 * strength * coverage));
        }
      }
    }
    function vessel(channel, x, y, angle, turn, length, radius, depth, strength) {
      const phase = unit() * Math.PI * 2;
      const step = 0.03;
      let fork = length * (0.17 + 0.14 * unit()),
        sign = vary() > 0 ? 1 : -1;
      let wobble = 0;
      for (let s = 0; s < length; s += step) {
        const f = s / length;
        const r = radius * (1 - 0.77 * f);
        if (channel === 2 && x * x + y * y < 53) break;
        dab(channel, x, y, r, strength * Math.min(1, (1 - f) * 4.2));
        wobble = 0.91 * wobble + 0.022 * vary();
        const a = angle + 0.092 * Math.sin(phase + s * 2.47) + 0.035 * Math.sin(phase + s * 7.4) + wobble;
        x += Math.cos(a) * step;
        y += Math.sin(a) * step;
        angle += (turn * (1 - f) * 1.63 + 1.2 * vary()) * step;
        if (s > fork && depth > 0) {
          const offset = sign * (0.32 + 0.61 * unit());
          const child = length * (0.23 + 0.29 * unit());
          vessel(
            channel,
            x,
            y,
            a + offset,
            (-offset * 0.74) / child + 0.089 * vary(),
            child,
            r * 0.58,
            depth - 1,
            strength * 0.91,
          );
          fork += length * (0.16 + 0.18 * unit());
          sign = -sign;
          angle -= offset * 0.075;
        }
      }
    }
    // The disc lies near the closest points of FJ1313 and FJ1316.
    for (const h of [-1, 1])
      for (const channel of [0, 1]) {
        const w = channel === 1 ? 0.112 : 0.085;
        const a = 1.615 - channel * 0.34;
        vessel(channel, -1.26, 2.14, h * a, -h * (0.123 - 0.014 * channel), 17, w, 3, 0.99);
        vessel(channel, -1.26, 2.14, h * (2.07 + channel * 0.27), h * 0.076, 14, w * 0.9, 3, 0.933);
        vessel(channel, -1.26, 2.14, h * (2.78 + 0.23 * channel), h * 0.05, 9, w * 0.6, 2, 0.81);
      }
    for (let i = 0; i < 35; i++) {
      const angle = ((i + 0.79 * unit()) * 2 * Math.PI) / 35;
      const radius = 18.8 + 1.8 * vary();
      vessel(
        2,
        Math.cos(angle) * radius,
        Math.sin(angle) * radius,
        angle + Math.PI + 0.36 * vary(),
        0.077 * vary(),
        11.2 + 3.73 * vary(),
        0.035 + 0.064 * unit(),
        2,
        0.64 + 0.36 * unit(),
      );
    }
    return data;
  }
  function ocularTexture(gl) {
    const texture = gl.createTexture(),
      n = 1024;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, ocularVessels(n));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }

  // Project the two lateral surfaces separately in a Lambert equal-area
  // map, with one texture channel per side. Only real near-artery samples
  // can start a tree. The fine branches are illustrative, not pickable.
  function corticalRoots(batch, weights) {
    const { positions: v } = batch.geometry;
    const candidates = [[], []];
    for (let i = 0; i < batch.count; i++) {
      const strength = weights[i * 4];
      if (strength < 0.306) continue;
      const x = (v[i * 3] * 1000 + 0.68) / 66;
      const y = (v[i * 3 + 1] * 1000 - 1644) / 61;
      const z = (v[i * 3 + 2] * 1000 + 9) / 86;
      const r = Math.hypot(x, y, z);
      if (r < 0.696 || Math.abs(x) < 0.115 * r) continue;
      const s = (66 * Math.sqrt(2 / (1 + Math.abs(x) / r))) / r;
      candidates[Number(x < 0)].push([z * s, y * s, strength]);
    }
    return candidates.map((points) => {
      const centers = [];
      points.sort((a, b) => b[2] - a[2]);
      for (const [x, y, weight] of points) {
        if (centers.some((c) => (c[0] - x) ** 2 + (c[1] - y) ** 2 < 201)) continue;
        centers.push([x, y, weight]);
      }
      return centers;
    });
  }
  function corticalVessels(batch, n = 2048) {
    const roots = corticalRoots(batch, corticalWeights(batch));
    const data = new Uint8Array(n * n * 2);
    const density = n / 204;
    let seed = 17093;
    const unit = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      return (seed >>> 0) / 4294967296;
    };
    const signed = () => 2 * unit() - 1;
    // Rasterize short tapered strokes. Their length is measured on the
    // chart in mm, independent of texture resolution or viewing distance.
    function stroke(x, y, dx, dy, r, opacity, side) {
      const a = x * density + 0.5 * n - 0.5,
        b = y * density + 0.5 * n - 0.5;
      dx *= density;
      dy *= density;
      const radius = r * density,
        reach = radius + 0.61;
      const low = Math.ceil(Math.min(a, a + dx) - reach);
      const high = Math.floor(Math.max(a, a + dx) + reach);
      const top = Math.ceil(Math.min(b, b + dy) - reach);
      const bottom = Math.floor(Math.max(b, b + dy) + reach);
      const inv = 1 / (dx * dx + dy * dy);
      for (let j = top; j <= bottom; j++) {
        for (let i = low; i <= high; i++) {
          const t = Math.max(0, Math.min(1, ((i - a) * dx + (j - b) * dy) * inv));
          const d2 = (i - a - dx * t) ** 2 + (j - b - dy * t) ** 2;
          if (d2 >= reach * reach) continue;
          const cover = Math.min(1, 1.49 * radius, reach - Math.sqrt(d2));
          const k = (n * j + i) * 2 + side;
          data[k] = Math.max(data[k], Math.round(cover * opacity * 255));
        }
      }
    }
    function branch(side, x, y, heading, length, radius, brightness, level) {
      const phase = unit() * 2 * Math.PI,
        bend = signed() * 1.07;
      let angle = heading,
        wave = 0;
      let fork = length * (0.17 + 0.11 * unit()),
        parity = unit() < 0.5 ? 1 : -1;
      const step = 0.229;
      for (let d = 0; d < length; d += step) {
        if (x * x + y * y > 92 * 92) break;
        const t = d / length;
        const r = radius * (1 - 0.74 * t);
        const beat = Math.sin(phase + 1.92 * d);
        wave = 0.722 * wave + 0.079 * signed();
        const a = angle + wave + 0.112 * beat + 0.042 * Math.sin(6.75 * d + phase);
        const dx = step * Math.cos(a),
          dy = step * Math.sin(a);
        stroke(x, y, dx, dy, r * (1 + 0.079 * beat), brightness * Math.min(1, (1 - t) * 4.8), side);
        x += dx;
        y += dy;
        angle += step * (bend / length + 0.47 * signed() + 0.118 * Math.sin(0.57 * d + phase));
        if (d >= fork && level > 0) {
          const offset = parity * (0.39 + 0.77 * unit());
          branch(
            side,
            x,
            y,
            a + offset,
            length * (0.224 + 0.259 * unit()),
            r * 0.68,
            brightness * 0.91,
            level - 1,
          );
          fork += length * (0.15 + 0.17 * unit());
          angle -= offset * 0.12;
          parity = -parity;
        }
      }
    }
    for (let side = 0; side < 2; side++)
      for (const [x, y, w] of roots[side]) {
        const base = Math.atan2(y, x) + 0.69 * signed();
        const scale = 0.669 + w * 0.295;
        for (let k = 0; k < 3; k++) {
          const angle = base + 2.094 * k + 0.65 * signed();
          branch(
            side,
            x,
            y,
            angle,
            (14 + 12 * unit()) * scale,
            (0.102 + 0.083 * unit()) * scale,
            0.81 + 0.19 * unit(),
            w > 0.59 ? 3 : 2,
          );
        }
      }
    return data;
  }
  function pialTexture(gl, batch) {
    const texture = gl.createTexture();
    const size = 2048;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, size, size, 0, gl.RG, gl.UNSIGNED_BYTE, corticalVessels(batch, size));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }
  // Match bilateral structures by atlas keys. The teaching colours are
  // opt-in, so individual parts and normal sections retain tissue shading.
  const corticalAreas = [
    ['Frontal', '전두엽', [238, 126, 101], [1744, 1745, 1787, 1788, 1793, 1794, 1800, 1801, 1833, 1834]],
    ['Parietal', '두정엽', [80, 192, 188], [1732, 1733, 1797, 1798, 1835, 1836, 1841, 1842]],
    ['Temporal', '측두엽', [247, 199, 92], [1746, 1747, 1783, 1784, 1789, 1790, 1837, 1838, 1839, 1840]],
    ['Occipital', '후두엽', [129, 150, 227], [1791, 1792]],
    ['Insula', '섬엽', [198, 144, 229], [1748, 1749]],
    ['Limbic gyri', '변연이랑', [224, 100, 131], [1739, 1740, 1785, 1786]],
  ];
  const neuralPalette = new Map();
  for (const [code, rgb, parts] of [
    ...corticalAreas.map(([, , rgb, ids]) => [50, rgb, ids]),
    [51, [193, 67, 83], [1755, 1803]], // Choroid plexus
    [52, [81, 186, 221], [1767, 1814]], // Ventricular spaces
    [52, [103, 208, 178], [1730]],
    [52, [121, 158, 236], [1731]],
    [52, [245, 194, 95], [1738, 1752]],
    [53, [235, 131, 92], [1754, 1802]], // Caudate nucleus
    [53, [87, 189, 167], [1776, 1823]], // Putamen
    [53, [240, 196, 104], [1757, 1805]], // Globus pallidus
    [53, [164, 141, 215], [1782, 1827]], // Thalamus
    [53, [218, 108, 144], [1753, 1829, 1760, 1808]], // Amygdala, hypothalamus
    [53, [231, 148, 83], [1759, 1807, 1766, 1813, 1779, 1826]], // Hippocampus, LGN, superior colliculi
    [53, [78, 180, 184], [1762, 1810, 1816, '1816M', 1795]], // Inferior colliculi, MGN, pineal
    [53, [228, 173, 123], [1769, 1831]], // Medulla
    [53, [240, 155, 116], [1775, 1822]], // Pons
    [53, [168, 159, 211], [1770, 1817]], // Midbrain
    [53, [219, 142, 129], [1763, 1811, 1764, 1812, 1780, 1828, 1832]],
    [54, [251, 220, 152], [1734, 1741, 1756, 1804, 1799, 1768, 1815]],
    [54, [144, 166, 217], [1750, 1751, 1778, 1825, 1735, 1736]],
    [54, [249, 235, 198], [1742, 1758, 1806, 1774, 1821, 1777, 1824, 1761, 1809, 1743]],
    [55, [241, 200, 109], [1772, 1819]], // Optic nerves
    [55, [230, 115, 97], [1771, 1818]], // Chiasm
    [55, [91, 189, 184], [1773, 1820]], // Optic tracts
  ]) {
    for (const k of parts) neuralPalette.set('FJ' + k, [...rgb, code]);
  }

  // Surface codes are shared with the motion and software renderers.
  // Coordinates are mm in the unshifted 4.0 frame. The iris, cornea
  // and lens are separate surfaces, with a real opening at the pupil.
  const ocularFinishes = [
    [
      [1317, 1368],
      [247, 239, 225, 8],
    ], // sclera
    [
      [1285, 1286, 1336, 1337],
      [116, 45, 32, 9],
    ], // choroid
    [
      [1316, 1367],
      [238, 149, 66, 10],
    ], // retina
    [
      [1297, 1348],
      [70, 151, 147, 11],
    ], // iris
    [
      [1305, 1356],
      [162, 201, 212, 12],
    ], // lens
    [
      [1331, 1382],
      [71, 116, 145, 13],
    ], // vitreous body
    [
      [1287, 1338],
      [135, 57, 43, 14],
    ], // corona ciliaris
    [
      [1289, 1340],
      [136, 196, 215, 15],
    ], // cornea
    [
      [1282, 1332],
      [108, 174, 197, 16],
    ], // anterior chamber
  ];
  const eyeFinish = new Map(ocularFinishes.flatMap(([keys, rgba]) => keys.map((n) => ['FJ' + n, rgba])));
  // Translate the anterior elements along the optical axis. Keep their
  // scale and their source coordinates for all material calculations.
  function layoutOptics(groups) {
    const spacing = { FJ1289: 0.0265, FJ1297: 0.012, FJ1305: -0.003, FJ1320: -0.022, FJ1287: -0.022 };
    for (const name of ['cornea', 'eyeball', 'ocular attachments']) {
      for (const p of groups.get(name)?.parts || []) {
        if (!Object.hasOwn(spacing, p.key)) continue;
        p.frontShift = [0, 0, spacing[p.key]];
        const points = [...p.bounds.min, ...p.bounds.max];
        p.frontBounds = MathLib.computeBounds(points.map((v, i) => v + p.frontShift[i % 3]));
      }
    }
  }
  const ocularMaterial = `
        vec3 p=local*1000.;
        float side=sign(p.x);
        vec3 pole=vec3(side>0.?29.78:-31.10,1595.88,71.2);
        vec3 origin=vec3(side>0.?29.15:-30.51,1596.19,61.13);
        vec3 offset=p-pole;
        vec2 iris=offset.xy;
        float r=length(iris);
        vec2 dir=iris/max(r,.00001);
        float theta=atan(iris.y,iris.x);
        float mm=max(length(dFdx(p)),length(dFdy(p)));
        float close=1.-smoothstep(.046,.36,mm);
        float detail=1.-smoothstep(.016,.097,mm);
        float wash=noise3(p*.61),grain=noise3(p*8.12);
        gloss=.247;
        spec=.012;
        if(finish==8){
          // Episcleral vessels grow toward the limbus. Warp a local,
          // periodic angular field to make tapering tributaries.
          vec3 globe=normalize(p-origin);
          float polar=acos(clamp(globe.z,-1.,1.));
          vec2 cap=vec2(globe.x*side,globe.y)*sqrt(2./max(.0001,1.+globe.z))*13.;
          float mesh=texture(ocularField,cap/52.+.5).b;
          float strength=.87*mesh*smoothstep(.55,.667,polar)*(1.-smoothstep(1.56,1.84,polar));
          float blush=smoothstep(.82,1.33,polar);
          vec3 white=mix(vec3(1.,.992,.947),vec3(1.,.717,.67),blush*(.155+.7*wash));
          white*=.883+.113*wash+.084*grain;
          color=mix(white,vec3(.666,.168,.117),cutting?0.:strength*close);
          if(!cutting)color*=1.-.052*strength;
          float limbus=1.-smoothstep(6.55,7.19,r);
          color=mix(color,vec3(.159,.234,.283),.46*limbus*smoothstep(9.73,11.92,p.z-origin.z));
          N=organicNormal(N,p*3.6,.062);
          N=organicNormal(N,p*12.5,.034);
          gloss=.19;
          spec=.019;
        }else if(finish==11){
          // Radial streaks, crypts along the collarette, and outer
          // contraction folds. Angular noise uses the unit direction
          // rather than an angle coordinate to avoid a meridian seam.
          float t=clamp((r-1.59)/4.84,0.,1.);
          float bend=(noise3(vec3(dir*5.,t*3.1))-.5)*.217;
          vec2 turn=dir+vec2(-dir.y,dir.x)*bend;
          float twist=.66*bend+.017*sin(r*4.2+.73*wash)+.013*(noise3(p*3.66)-.5);
          vec2 curls=dir+vec2(-dir.y,dir.x)*twist;
          float w=noise3(vec3(curls*19.7,t*6.16));
          float spoke=noise3(vec3(curls*46.4,t*7.19));
          float lace=noise3(vec3(turn*24.4,t*3.6));
          float ray=noise3(vec3(curls*112.,t*13.8));
          float cell=noise3(vec3(turn*39.,t*19.3));
          float cracks=noise3(vec3(turn*32.,t*7.8));
          float fleck=noise3(p*23.);
          float rimBand=1.-smoothstep(.76,.995,t+.052*(w-.5));
          float ridge=.351+.244*(w-.5)+.127*(lace-.5);
          float collarette=1.-smoothstep(.015,.096,abs(t-ridge));
          float inner=1.-smoothstep(ridge-.12,ridge+.127,t);
          float crypt=smoothstep(.48,.75,lace)*collarette;
          crypt+=.66*smoothstep(.615,.79,cracks)*smoothstep(.23,.348,t);
          float lines=sin(31.*r+4.31*wash+2.7*w)*smoothstep(.51,.79,t);
          float freckles=smoothstep(.734,.936,cell)*smoothstep(.32,.61,t);
          vec3 outer=mix(vec3(.086,.218,.222),vec3(.438,.666,.682),smoothstep(.13,.907,w));
          vec3 gold=mix(vec3(.368,.269,.133),vec3(.846,.718,.44),smoothstep(.211,.818,spoke));
          color=mix(outer,gold,inner*(.53+.44*w));
          color*=.126+.84*spoke+.551*ray+.178*lace+.083*lines+.166*fleck+.182*cell;
          color+=vec3(.472,.362,.149)*collarette*spoke+.035*grain;
          color=mix(color,vec3(.458,.296,.064),.944*freckles);
          color*=1.-min(.863,.75*crypt);
          color=mix(vec3(.033,.071,.090),color,rimBand*smoothstep(0.,.078,t));
          float ridgeHeight=.057*spoke+.021*ray+.009*lines+.016*w+.029*cell+.067*(collarette-crypt);
          if(cutting)color=mix(vec3(.115,.216,.222),vec3(.232,.549,.488),.3+.53*wash);
          if(!cutting)N=microNormal(N,ridgeHeight*.001);
          gloss=.37;spec=.002;
        }else if(finish==9||finish==10){
          // Pigmented choroid beneath the lighter curved retina. The
          // fine branching pattern is illustrative, not a vessel map.
          vec3 globe=normalize(p-origin);
          vec2 q=vec2(globe.x*side,globe.y)*sqrt(2./max(.0001,1.-globe.z))*10.9;
          vec2 ink=texture(ocularField,q/44.+.5).rg;
          float plexus=clamp(ink.r+ink.g,0.,1.)*close;
          float wave=noise3(.132*p);
          float disc=length((q-vec2(-1.26,2.14))*vec2(.98,.8));
          if(finish==10){
            color=mix(vec3(.878,.315,.13),vec3(1.10,.79,.437),wash*.64+.3*wave);
            color*=.807+.269*grain+.151*noise3(p*1.87);
            color=mix(color,vec3(.52,.139,.154),.49*(1.-smoothstep(.36,1.69,length(q-vec2(3.3,1.1)))));
            float nerveHead=1.-smoothstep(.678,1.022,disc+.168*(grain-.5));
            color=mix(color,vec3(1.45,1.073,.755)-.28*disc*vec3(.38,.94,1.),nerveHead);
            plexus*=smoothstep(.087,.685,disc)*smoothstep(.43,1.28,length(q-vec2(3.3,1.1)));
            color=mix(color,mix(vec3(.724,.122,.075),vec3(.43,.078,.069),ink.g),.945*plexus);
          }else{
            color*=.535+.578*wash+.477*grain+.42*plexus;
            if(assembledEye)color=mix(color,vec3(.025,.067,.085),smoothstep(65.,69.6,p.z));
          }
          N=organicNormal(N,p*4.2,.073);gloss=.25;
        }else if(finish==14){
          float furrow=.5+.5*cos(theta*73.+wash);
          color=mix(vec3(.288,.064,.035),vec3(.855,.396,.229),.454*furrow+.46*wash);
          if(!cutting)N=microNormal(N,.000016*furrow+.000004*grain);
          gloss=.19;
        }else if(finish==12||finish==13||finish==16){
          // Behind the iris the pupil is an aperture into a dark globe.
          // In section the lens and fluid spaces have distinct tints.
          float edge=pow(1.-ndv,1.25);
          color=mix(color,vec3(.796,.971,1.),.61*edge);
          if(finish==12){
            float fiber=sin(r*42.+.71*wash);
            color+=vec3(.038,.037,.025)*fiber*detail;
            if(assembledEye){
              color=mix(vec3(.011,.026,.034),color,smoothstep(3.74,5.3,r));
              spec=.00018;
            }
          }
          if(finish==12&&!assembledEye&&!cutting){
            float poles=smoothstep(.15,.64,abs(N.z));
            vec3 axis=normalize(vec3(iris*(N.z<0.?1.37:1.),(p.z-69.5)*4.2));
            N=normalize(mix(N,axis,.56*poles));
            vec2 fan=dir+vec2(-dir.y,dir.x)*(.027*wash+.117*(5.2-r));
            float fibers=noise3(vec3(fan*149.,p.z*.5));
            color=mix(vec3(.195,.462,.538),vec3(.865,.959,.838),.23+.52*ndv);
            color+=.126*fibers*detail*smoothstep(.28,4.8,r)-.133*grain*detail;
            spec=.015;
          }
          if(cutting){
            vec3 l=(p-vec3(pole.x,1596.,69.26))/vec3(5.1,5.1,2.36);
            float d=length(l);
            if(finish==12){
              float capsule=smoothstep(.82,1.046,d);
              float striae=sin(112.*d+4.*wash+.67*grain);
              color=mix(vec3(1.052,1.062,.951),vec3(.338,.738,.827),smoothstep(.24,1.16,d));
              color+=.021*striae*detail+.043*(wash-.5)+.096*capsule;
            }
            if(finish==13){
              float wall=length((p-origin)*vec3(.965,.965,1.069));
              float pocket=smoothstep(1.01,2.06,d);
              vec3 gel=mix(vec3(.627,.813,.862),vec3(.124,.304,.427),smoothstep(1.64,10.7,wall));
              gel*=.53+.47*pocket;
              gel+=vec3(.098,.17,.211)*exp(-abs(wall-10.13)*3.36);
              gel+=vec3(.16,.246,.26)*exp(-abs(d-1.12)*10.4);
              color=gel+.033*(wash-.5)+.047*noise3(p*.253);
            }
            if(finish==16)color=mix(vec3(.228,.521,.625),vec3(.783,.937,1.),.19+.63*smoothstep(71.42,75.4,p.z));
          }
          gloss=.14;
        }else if(finish==15){
          vec3 axis=normalize(offset+vec3(0.,0.,3.61));
          if(!cutting&&N.z>.14)N=normalize(mix(N,axis,.72));
          vec3 R=reflect(-V,N);
          float dt=dot(R,front);
          vec2 spot=vec2(dot(R,right),dot(R,up))+.014*(wash-.5);
          vec2 windowUV=mat2(.961,-.276,.276,.961)*(spot-vec2(-.245,.392));
          float glint=1.-smoothstep(.013,.067,length(max(abs(windowUV)-vec2(.087,.046),0.)));
          glint*=.61+.39*smoothstep(.003,.017,abs(windowUV.x-.032));
          float glint2=1.-smoothstep(.48,1.,length((spot-vec2(.51,.254))*vec2(19.,8.7)));
          float field=clamp((glint+glint2*.648)*smoothstep(.22,.51,dt),0.,1.);
          float sky=pow(max(0.,dot(R,normalize(.45*up+.75*front+.3*right))),4.);
          color=mix(vec3(.213,.42,.51),vec3(.712,.914,.953),.17+.389*sky);
          gloss=.095;spec=.021;
          if(assembledEye){
            // Respect the depth of the actual front shell. The iris and
            // pupil were depth-tested first, as were any obscuring lids.
            float dry=pow(1.-ndv,3.);
            float film=mix(.049,.284,sky)+.56*dry;
            float reflection=specular(N,V,key,.133);
            float spark=clamp(field+.019*reflection,0.,.978);
            vec3 window=mix(vec3(.186,.316,.449)+vec3(.36,.41,.49)*sky,vec3(1.,.992,.939),spark);
            if(activePart||hovered==id)window+=vec3(.018,.28,.195);
            frag=vec4(window,max(spark,min(1.,film)*min(1.,opacity*7.5)));
            return;
          }else if(!cutting){
            color+=vec3(.802,.88,.94)*field+.14*sky+.223*pow(1.-ndv,1.5);
          }else{
            color=mix(vec3(.156,.335,.443),vec3(.668,.891,.954),smoothstep(71.15,76.07,p.z));
            color+=.027*cos(length(offset+vec3(.0,.0,5.1))*49.)*detail;
          }
        }
        if(cutting)color*=.962+.071*grain;
  `;
  // RGB and a finish index per anatomical ID. One lookup handles both the
  // regular mesh and its cut face. The picking IDs and draw batches stay intact.
  // FMA50454 in the BodyParts3D 4.0 part-of table. The five records
  // describe the highlighted segments, not every visible feeding vessel.
  const circleParts = new Set(['FJ1655', 'FJ1713', 'FJ1713M', 'FJ1723', 'FJ1723M']);
  // Same FMA, same hue. The two meshes for segment VIII retain their IDs.
  const segmentTones = Object.freeze({
    FMA13365: [223, 171, 93],
    FMA15739: [240, 142, 76],
    FMA15741: [139, 172, 106],
    FMA15742: [211, 98, 93],
    FMA15743: [98, 171, 198],
    FMA15744: [188, 128, 187],
    FMA15745: [99, 131, 202],
    FMA15746: [69, 182, 164],
    FMA15747: [219, 151, 93],
  });
  // The 4.0 release assigns distinct IDs to geometries that overlap.
  // Show all ten pieces in an inspection layout, retaining their scale
  // and orientation. Translation never modifies the assembled model.
  const segmentLayout = [
    ['FJ2816', -1, 1, 'I'],
    ['FJ2818', 0, 1, 'II'],
    ['FJ2819', 1, 1, 'III'],
    ['FJ2820', -1.5, 0, 'IV'],
    ['FJ2821', -0.5, 0, 'V'],
    ['FJ2822', 0.5, 0, 'VI'],
    ['FJ2409', 1.5, 0, 'VII'],
    ['FJ2823', -1, -1, 'VIII'],
    ['FJ2824', 0, -1, 'VIII'],
    ['FJ1858', 1, -1, 'IX'],
  ];
  function layoutLiver(groups, reduced) {
    const full = groups.get('liver').parts,
      moving = reduced.get('liver').parts;
    for (const [id, col, row, number] of segmentLayout) {
      const source = full.find((p) => p.key === id);
      const dest = [-0.011 + col * 0.123, 1.184 + row * 0.127, 0.033];
      const delta = source.bounds.center.map((value, i) => dest[i] - value);
      for (const part of [source, moving.find((p) => p.key === id)]) {
        if (!part) continue;
        part.offset = delta;
        part.segmentNumber = number;
        part.segmentOrder = segmentLayout.findIndex(([key]) => key === id);
        part.segmentTint = 'rgb(' + segmentTones[part.fma].join(',') + ')';
        const bounds = [...part.bounds.min, ...part.bounds.max];
        part.splitBounds = MathLib.computeBounds(bounds.map((v, i) => v + delta[i % 3]));
      }
    }
  }
  function partFinish(part) {
    if (part.renalStudy) return renalFinishes[part.role];
    if (part.group === 'heart') {
      // Ventricular wall, the two atria and the papillary muscles may
      // overlap at their insertions. Their cut surfaces have a fixed order.
      const code = part.key === 'FJ2428' ? 40 : part.key === 'FJ2438' ? 41 : part.key === 'FJ2439' ? 42 : 43;
      return [169, 62, 55, code];
    }
    if (part.group === 'valves') return [255, 227, 181, 44 + valveFrame(part)];
    if (part.group === 'digestive') return gutPalette.get(part.key) || gutPalette.get(part.fma);
    if (part.group === 'liver' && segmentTones[part.fma]) return [...segmentTones[part.fma], 7];
    if (neuralPalette.has(part.key)) return neuralPalette.get(part.key);
    if (eyeFinish.has(part.key)) return eyeFinish.get(part.key);
    if (circleParts.has(part.key)) return [255, 182, 66, 6];
    const { group, name } = part;
    if (group === 'discs') return [159, 192, 201, 3];
    if (group === 'lung-trachea' || group === 'lung-bronchi') return [245, 211, 171, 4];
    if (group === 'meninges') return [224, 219, 198, 5];
    if (group === 'skull' && / tooth$/i.test(name)) return [255, 246, 220, 1];
    if (/cartilage/i.test(name) && refGroups[group]?.[2] === 2) return [181, 208, 211, 2];
    return null;
  }

  // Resample both heights of the actual epidermal sheet on arbitrary
  // section planes. This tiny map is produced from the matching grid vertices.
  function skinBoundaries(gl, surface) {
    const { cols, rows } = surface.sheet;
    const grid = surface.geometry.positions,
      n = cols * rows;
    const heights = new Uint8ClampedArray(2 * n);
    for (let i = 0; i < n; i++) {
      heights[2 * i] = Math.round((grid[3 * i + 1] * 1000 - 1) * 510);
      heights[2 * i + 1] = Math.round((grid[3 * (i + n) + 1] * 1000 - 0.8) * 510);
    }
    const map = gl.createTexture();
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, cols, rows, 0, gl.RG, gl.UNSIGNED_BYTE, heights);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const mode of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, mode, gl.LINEAR);
    for (const mode of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, mode, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    const dx = grid[3 * (n - 1)] - grid[0],
      dz = grid[3 * (n - 1) + 2] - grid[2];
    const x = (cols - 1) / (cols * dx),
      z = (rows - 1) / (rows * dz);
    return { map, uv: [x, z, 0.5 / cols - grid[0] * x, 0.5 / rows - grid[2] * z] };
  }

  // A shading guide, not a reconstruction of the enamel–cementum junction.
  // Start at the biting end of each tooth. Use the unsplit reference
  // positions so orbit, isolation and arch separation preserve the texture.
  function toothGuide(part) {
    if (part.group !== 'skull' || !part.name.endsWith(' tooth')) return null;
    const upper = part.name.includes(' upper ');
    const start = upper ? part.bounds.min[1] : part.bounds.max[1];
    const crown = part.name.includes(' incisor ')
      ? 10.3
      : part.name.includes(' canine ')
        ? 10.6
        : part.name.includes(' premolar ')
          ? 8.25
          : 7.25;
    return { start, scale: (upper ? 1000 : -1000) / crown };
  }
  function enamelCoordinates(batch) {
    const data = new Float32Array(batch.count * 4);
    const positions = batch.geometry.positions;
    for (const part of batch.parts) {
      const guide = toothGuide(part);
      if (!guide) continue;
      for (let i = part.vertex; i < part.vertex + part.n; i++) {
        data[i * 4] = (positions[i * 3 + 1] - guide.start) * guide.scale;
      }
    }
    return data;
  }

  function materialPalette(gl, parts) {
    const rows = Math.ceil((parts.length + 1) / 256);
    const pixels = new Uint8Array(rows * 256 * 4);
    for (const part of parts) {
      const rgba = partFinish(part);
      if (rgba) pixels.set(rgba, part.id * 4);
    }
    const palette = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, palette);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8UI, 256, rows, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, pixels);
    for (const mode of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, mode, gl.NEAREST);
    gl.activeTexture(gl.TEXTURE0);
    return palette;
  }

  // Fit the inclination of each intervertebral disc in the sagittal plane.
  // The resulting coordinates are continuous on the outside and on any
  // moving section. Internal layers are a shading aid within a single ID.
  const discFrames = new WeakMap();
  function discFrame(part, points) {
    if (discFrames.has(part)) return discFrames.get(part);
    const { min, max, center } = part.bounds;
    const start = part.vertex * 3,
      end = start + part.n * 3;
    let yy = 0,
      yz = 0,
      zz = 0;
    for (let i = start; i < end; i += 3) {
      const y = points[i + 1] - center[1],
        z = points[i + 2] - center[2];
      yy += y * y;
      yz += y * z;
      zz += z * z;
    }
    const slope = Math.atan2(2 * yz, zz - yy) * 0.5;
    const s = Math.sin(slope),
      c = Math.cos(slope);
    let low = Infinity,
      high = -Infinity,
      back = Infinity,
      front = -Infinity;
    for (let i = start; i < end; i += 3) {
      const y = points[i + 1],
        z = points[i + 2];
      const a = y * s + z * c,
        h = y * c - z * s;
      low = Math.min(low, h);
      high = Math.max(high, h);
      back = Math.min(back, a);
      front = Math.max(front, a);
    }
    const scale = (span) => 2 / Math.max(1e-6, span);
    const X = scale(max[0] - min[0]),
      H = scale(high - low),
      A = scale(front - back);
    const project = (array, i, out, j) => {
      const y = array[i + 1],
        z = array[i + 2];
      out[j] = (array[i] - center[0]) * X;
      out[j + 1] = (y * s + z * c - (front + back) * 0.5) * A;
      // Leave component 2 at zero. It supplies the cut-surface depth bias.
      out[j + 3] = (y * c - z * s - (low + high) * 0.5) * H;
    };
    discFrames.set(part, project);
    return project;
  }
  function discCoordinates(batch, cut = null) {
    const { positions } = batch.geometry;
    const coords = new Float32Array(cut?.length ?? batch.count * 4);
    const byId = new Map();
    for (const part of batch.parts) {
      const project = discFrame(part, positions);
      if (cut) byId.set(part.id, project);
      else for (let i = part.vertex; i < part.vertex + part.n; i++) project(positions, i * 3, coords, i * 4);
    }
    if (cut) for (let i = 0; i < cut.length; i += 4) byId.get(cut[i + 3])(cut, i, coords, i);
    return coords;
  }
  const annulusMaterial = `
    // Collagen bundles run obliquely, reversing from one lamella to the
    // next. Fade the finest bands before they shrink below a screen pixel.
    vec3 uvw=weave.xyw;
    float ap=uvw.y+.105-.155*uvw.x*uvw.x;
    float rr=length(vec2(.978*uvw.x,1.13*ap));
    float radial=rr+.034*uvw.z*uvw.z+.045*(marble-.53)+.017*(flakes-.5);
    float phase=radial*81.+1.37*cloud+.51*chip;
    float aa=1.-smoothstep(1.3,3.1,fwidth(phase));
    float turn=sin(phase*.5);
    float crossing=uvw.z*17.2+6.5*turn*uvw.x*uvw.y+1.89*luster;
    float threads=sin(crossing)*(.5+.5*sin(.57*crossing+marble));
    float strand=noise3(vec3(uvw.xy*8.93,uvw.z*26.+4.6*turn));
    float striation=.62*strand+.27*luster+.11*flakes;
    float endPlate=smoothstep(.638,.962,abs(uvw.z));
    vec3 edgeTint=mix(vec3(.631,.728,.78),vec3(.965,.929,.834),.15+.55*striation+.23*endPlate);
    color=edgeTint*(.82+.264*marble+.102*flakes+.084*chip+.064*threads*aa);
    rough=.000037*strand+.000013*chip+.000026*flakes+.000012*aa*threads;
    gloss=.212+.094*strand;
    spec=.016;
    wrap=.283;
  `;
  const discInterior = `
    vec3 q=weave.xyw;
    float ap=q.y+.102-.166*q.x*q.x;
    float radial=length(vec2(1.012*q.x,1.145*ap));
    float ripple=.6*broad+.4*plate;
    float frost=noise3(mm*3.68+.62*mottling);
    float radius=radial-.073*q.z*q.z+.064*(mottling-.5)+.008*(filament-.5)+.021*(plate-.5);
    float ring=radius*164.+.79*broad+.86*plate+.89*sin(27.*radius+2.25*tissue);
    float strength=1.-smoothstep(1.42,3.48,fwidth(ring));
    float layer=smoothstep(-.88,.27,cos(ring));
    float strand=.5+.5*sin(ring*2.16+11.42*q.z+3.33*mottling);
    float curl=noise3(vec3(radius*114.,q.z*8.3+frost,radial*4.+q.x*1.77));
    float height=abs(q.z+.054*(tissue-.5));
    float edge=smoothstep(.735,.967,height);
    float core=length(vec2(radius,1.002*height));
    float nucleus=1.-smoothstep(.372,.587,core+.067*(frost-.49));
    vec3 ringColor=mix(vec3(.489,.516,.497),vec3(1.064,.995,.868),
       .636+strength*(.282*layer+.093*strand+.26*curl-.342));
    ringColor*=.669+.21*mottling+.132*broad+.124*filament+.156*tissue+.14*frost;
    ringColor+=vec3(.062,.071,.079)*smoothstep(.75,.95,radius);
    ringColor=mix(ringColor,vec3(.87,.823,.741)*(.83+.22*tissue),edge*.76);
    float pool=.276*broad+.254*tissue+.239*plate+.141*frost+.09*filament;
    vec3 gel=mix(vec3(.269,.444,.527),vec3(.862,1.006,1.036),.076+.876*pool);
    float glint=noise3(mm*vec3(1.48,3.36,1.59)+.92*plate);
    gel+=vec3(.19,.274,.285)*smoothstep(.605,.864,.588*glint+.412*tissue);
    gel*=.784+.206*ripple+.181*frost+.132*glint;
    gel+=vec3(.087,.133,.128)*(plate-.5)+.045*(filament-.5);
    color=mix(ringColor,gel,nucleus);
    tissue=mix((strength*(.135*layer+.163*curl+.047*strand)+.23*tissue+.14*filament+.063*frost)*(1.-edge*.61),
      .34*pool+.136*filament+.214*glint+.063*frost,nucleus);
  `;

  // Origins in atlas mm. Fit the two AV frames at the atrial attachment
  // and the outlet frames to all three cusps. Direct AV height into the
  // ventricle and semilunar height toward the vessel.
  const valveFrames = [
    [
      [24.03, 1300.78, 8.0],
      [0.667, -0.338, 0.664],
      ['FJ2420', 'FJ2432'],
    ],
    [
      [-7.07, 1300.98, 35.69],
      [0.805, -0.273, 0.527],
      ['FJ2421', 'FJ2433', 'FJ2436'],
    ],
    [
      [21.32, 1322.7, 30.3],
      [-0.461, 0.887, 0.031],
      ['FJ2426', 'FJ2431', 'FJ2435'],
    ],
    [
      [26.46, 1331.92, 53.73],
      [0.303, 0.953, 0.013],
      ['FJ2417', 'FJ2427', 'FJ2434'],
    ],
  ];
  function valveFrame(part) {
    return valveFrames.findIndex(([, , keys]) => keys.includes(part.key));
  }
  // A separate orientation for each leaflet. Keep the radial and chordal
  // pattern attached to the original mesh while the whole heart contracts.
  function valveCoordinates(batch) {
    const { positions: p } = batch.geometry;
    const coords = new Float32Array(batch.count * 4);
    for (const part of batch.parts) {
      const [origin, axis] = valveFrames[valveFrame(part)];
      const h = Math.hypot(...axis);
      const [x, y, z] = axis.map((a) => a / h);
      let a = 0,
        b = 0,
        c = 0;
      const end = part.vertex + part.n;
      for (let k = part.vertex; k < end; k++) {
        a += p[3 * k] * 1000 - origin[0];
        b += p[3 * k + 1] * 1000 - origin[1];
        c += p[3 * k + 2] * 1000 - origin[2];
      }
      const lateral = [y * c - z * b, z * a - x * c, x * b - y * a];
      const span = Math.hypot(...lateral);
      const [u, v, w] = lateral.map((q) => q / span);
      for (let k = part.vertex; k < end; k++) {
        a = p[3 * k] * 1000 - origin[0];
        b = p[3 * k + 1] * 1000 - origin[1];
        c = p[3 * k + 2] * 1000 - origin[2];
        const across = a * u + b * v + c * w;
        const radial = a * (v * z - w * y) + b * (w * x - u * z) + c * (u * y - v * x);
        coords[4 * k] = across;
        coords[4 * k + 1] = radial;
        coords[4 * k + 2] = a * x + b * y + c * z;
        coords[4 * k + 3] = Math.hypot(across, radial);
      }
    }
    return coords;
  }

  // Repeatable accent map on the heart wall. Only use nearby points on the
  // atlas coronary vessels, never projected screen coordinates. This is a
  // shading cue, not a segmentation or measurement of epicardial fat.
  function coronaryField(batch, groups) {
    return vesselField(batch, groups, ['coronary', 'cardiac vein'], 0.006, (part) =>
      ['FJ2428', 'FJ2438', 'FJ2439'].includes(part.key),
    );
  }
  // A nearby chamber faces the inner wall. Check both normal directions
  // so the texture cannot pass straight through an atrium to the outside.
  // The source cavities are independent meshes and may not touch the wall.
  function cardiacField(batch, groups) {
    const out = coronaryField(batch, groups);
    const cavities = vesselField(
      batch,
      groups,
      ['chamber'],
      0.0048,
      (p) => p.key === 'FJ2428' || p.key === 'FJ2438' || p.key === 'FJ2439',
      true,
    );
    for (let i = 0; i < out.length; i += 4) {
      const lining = MathLib.smoothstep(0.083, 0.586, cavities[i]);
      out[i] *= 1 - lining;
      out[i + 1] = lining;
    }
    return out;
  }
  // Reuse the offline field on the stationary mesh. Two weights in
  // each nibble, followed by just the nonconstant Float32 values.
  function wallWeights(batch) {
    const bytes = decodeBytes(CARDIAC_LIGHTING);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const out = new Float32Array(4 * batch.count);
    let cursor = Math.ceil(batch.count / 2);
    for (let i = 0; i < batch.count; i++) {
      const codes = bytes[i >> 1] >> (4 * (i & 1));
      for (let c = 0; c < 2; c++) {
        const tag = (codes >> (2 * c)) & 3;
        if (tag === 3) throw Error('Invalid cardiac field');
        if (tag === 2) {
          out[i * 4 + c] = view.getFloat32(cursor, true);
          cursor += 4;
        } else out[i * 4 + c] = tag;
      }
    }
    if (cursor !== bytes.length) throw Error('Cardiac field size mismatch');
    return out;
  }

  function corticalWeights(batch) {
    const bytes = decodeBytes(CORTICAL_LIGHTING);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const out = new Float32Array(batch.count * 4);
    let cursor = Math.ceil(batch.count / 8);
    for (let i = 0; i < batch.count; i++) {
      if (bytes[i >> 3] & (1 << (i & 7))) {
        out[i * 4] = view.getFloat32(cursor, true);
        cursor += 4;
      }
    }
    if (cursor !== bytes.length) throw Error('Cortical field size mismatch');
    return out;
  }

  // The cortical blush uses only proximity to nearby atlas arteries on
  // the outward side of the surface. It does not encode blood flow.
  function vesselField(batch, groups, names, radius, accept, facing = false) {
    const cell = (x) => Math.floor(x / radius);
    const hash = (x, y, z) => x + 1024 * y + 1048576 * z;
    const grid = new Map();
    for (const name of names) {
      const { positions: p, normals: q } = groups.get(name).geometry;
      for (let i = 0; i < p.length; i += 3) {
        const key = hash(cell(p[i]), cell(p[i + 1]), cell(p[i + 2]));
        if (!grid.has(key)) grid.set(key, []);
        const list = grid.get(key);
        list.push(p[i], p[i + 1], p[i + 2]);
        if (facing) list.push(q[i], q[i + 1], q[i + 2]);
      }
    }
    const { positions: v, normals: n } = batch.geometry;
    const out = new Float32Array(batch.count * 4);
    const radius2 = radius * radius,
      stride = facing ? 6 : 3;
    for (const part of batch.parts) {
      if (accept && !accept(part)) continue;
      for (let k = part.vertex; k < part.vertex + part.n; k++) {
        const a = k * 3,
          base = hash(cell(v[a]), cell(v[a + 1]), cell(v[a + 2]));
        let best = radius2;
        for (let z = -1; z <= 1; z++)
          for (let y = -1; y <= 1; y++)
            for (let x = -1; x <= 1; x++) {
              const list = grid.get(base + hash(x, y, z));
              if (!list) continue;
              for (let j = 0; j < list.length; j += stride) {
                const dx = list[j] - v[a],
                  dy = list[j + 1] - v[a + 1],
                  dz = list[j + 2] - v[a + 2];
                const r2 = dx * dx + dy * dy + dz * dz;
                if (r2 >= best || dx * n[a] + dy * n[a + 1] + dz * n[a + 2] < -0.00055) continue;
                if (facing && n[a] * list[j + 3] + n[a + 1] * list[j + 4] + n[a + 2] * list[j + 5] > -0.28)
                  continue;
                best = r2;
              }
            }
        out[k * 4] = 1 - Math.sqrt(best) / radius;
      }
    }
    return out;
  }

  const organs = Object.freeze({
    heart: 1,
    valves: 2,
    chamber: 3,
    brain: 4,
    cerebellum: 5,
    'white matter': 6,
    'deep brain': 7,
    brainstem: 8,
    ventricles: 9,
    liver: 10,
    kidney: 11,
    spleen: 12,
    bile: 13,
    digestive: 14,
    coronary: 15,
    'cardiac vein': 16,
    bronchi: 17,
    airway: 18,
    aortic: 19,
    'skin-follicle': 20,
    'skin-sebaceous': 21,
    'skin-sweat': 22,
    'skin-pili': 23,
    'skin-receptor': 24,
    'skin-ending': 25,
    'cerebral arteries': 26,
    'hepatic arteries': 27,
    portal: 28,
    'hepatic veins': 29,
    'renal arteries': 30,
    'renal veins': 31,
    urinary: 32,
    'lung-trachea': 18,
    'lung-bronchi': 17,
    'lung-artery': 33,
    'lung-vein': 34,
  });

  // One finish per tissue, regardless of the number of FJ elements in
  // each FMA subdivision. Units on the illustrative rim are shader mm.
  const gutPalette = new Map();
  for (const [coat, keys] of [
    [[216, 116, 105, 20], [2564]], // stomach
    [[195, 132, 113, 21], [2563]], // oesophagus
    [[228, 151, 116, 22], [2573]], // duodenum
    [
      [228, 137, 109, 23],
      ['FMA16981', 'FMA16982', 'FMA16983'],
    ], // jejunum
    [
      [218, 151, 126, 24],
      ['FMA14964', 'FMA14965', 'FMA14966'],
    ], // ileum
    [
      [203, 136, 121, 25],
      [2566, 2567, 2572, 2599],
    ], // colon and ileocaecal junction
    [[208, 113, 106, 26], [2571]],
    [[211, 129, 121, 27], [2565]],
    [
      [244, 196, 149, 28],
      [2568, 2569, 2570],
    ], // longitudinal bands
    [
      [237, 169, 100, 29],
      [1895, 2629],
    ], // pancreas
    [
      [111, 212, 198, 30],
      [1896, 2630],
    ], // ducts
    [
      [242, 202, 139, 31],
      [3396, 3397, 3398],
    ], // mesenteries
    [
      [201, 93, 99, 32],
      [1252, 1253],
    ], // gingiva
    [[206, 92, 98, 33], [2761]], // tongue
    [
      [231, 160, 108, 34],
      [2765, 2766, 2767, 2768],
    ],
    [[180, 76, 82, 35], [2814]],
  ]) {
    for (const key of keys) gutPalette.set(typeof key === 'number' ? 'FJ' + key : key, coat);
  }
  // The source encloses these organs as solids. Keep the outer contour
  // and expose the far wall on a cut by giving the cap a diagrammatic
  // margin. Use the same profile in the GL, ID and software passes.
  const gutWalls = [3.9, 2.48, 2.03, 1.84, 1.47, 2.52, 2.67, 1.29];
  const gutRange = 0.006;
  const gutSection = `
    float rimDepth=0.,margin=0.;
    if(cutting&&organ==${organs.digestive}){
      int lining=int(texelFetch(materialCodes,ivec2(id&255,id>>8),0).a)-20;
      if(lining>=0&&lining<8){
        const float border[8]=float[8](${gutWalls.join(',')});
        margin=border[lining];
        rimDepth=texture(sectionEdges,weave.xy).r*${(gutRange * 1000).toFixed(1)};
        if(rimDepth>=margin)discard;
      }
    }
  `;
  const digestiveMaterial = `
        ${gutSection}
        vec3 p=local*1000.-vec3(0.,1179.,0.);
        float px=max(length(dFdx(p)),length(dFdy(p)));
        float macro=1.-smoothstep(.16,.65,px);
        float cloud=noise3(.046*p);
        vec3 q=p+2.2*(vec3(cloud,noise3(p*.073),noise3(p*.081+5.))-.5);
        float body=noise3(q*.14);
        float tissue=noise3(q*.502+.626*body);
        float film=noise3(p*1.421+.309*cloud);
        float grain=noise3(p*5.81);
        float salt=noise3(p*14.53);
        vec2 network=vec2(0.);
        if(!cutting&&(finish<30||finish==31||finish==32)){
          vec3 weight=N*N;weight*=weight;
          weight/=dot(weight,vec3(1.));
          vec3 uv=(p+.34*(q-p)+.223*(tissue-.5))/96.;
          network=texture(serosa,uv.zy).rg*weight.x+
            texture(serosa,uv.xz+.661).rg*weight.y+
            texture(serosa,uv.xy+.314).rg*weight.z;
        }
        float tinting=.729+.218*cloud+.148*body+.093*tissue+.056*film+.038*grain;
        float wet=smoothstep(.22,.73,.58*body+.42*film);
        gloss=.127+.065*tissue+.048*(1.-wet);
        spec=.021+.008*film;
        wrap=.39;
        if(finish>=20&&finish<=27){
          // Folds run around the lesser curvature. The mesh is a closed
          // envelope, so only a clipped view reveals this shaded interior.
          float gastric=finish==20?1.:0.;
          vec2 center=vec2(.921*q.x,q.y)+vec2(3.,-3.);
          float radius=length(center);
          float arc=atan(center.y,center.x);
          float u=finish==20?radius:finish==21?q.x+.33*q.z:q.y;
          float v=finish==20?arc*42.:finish==21?q.y:q.x+.36*q.z;
          float w=q.z+(2.32+2.*gastric)*(cloud-.5);
          vec3 map=vec3(u,v,w)+.52*(tissue-.5);
          float longFiber=noise3(map*vec3(1.036,.113,.926)+.37*body);
          float fine=noise3(map*vec3(3.236,.26,3.18)+.396*longFiber);
          if(cutting){
            float x=rimDepth/margin;
            float boundary=x+.055*(film-.5);
            float smoothMuscle=smoothstep(.026,.13,boundary);
            float coat=smoothstep(.47,.59,boundary);
            float lining=smoothstep(.61,.74,boundary);
            float relief=sin(62.*boundary+1.53*tissue)*.5+.5;
            vec3 wall=mix(vec3(1.,.904,.718),vec3(.829,.397,.272),smoothMuscle);
            wall=mix(wall,vec3(1.,.775,.501),coat);
            wall=mix(wall,vec3(.861,.359,.264),lining);
            wall*=.88+.16*film+.089*grain+.074*relief;
            color=wall*(1.-.19*smoothstep(.8,1.,x));
            N=microNormal(N,.000036*tissue+.000027*relief);
            gloss=.34;spec=.011;
          }else if(!gl_FrontFacing&&any(notEqual(plane.xyz,vec3(0.)))){
            vec3 groove=map*vec3(.156,.043,.173);
            float broad=noise3(groove+vec3(.57*body,.094*tissue,.16));
            float strip=noise3(groove*vec3(1.91,1.42,1.85)+.46*broad+.14*body);
            float ripple=mix(strip,broad,.72);
            float relief=smoothstep(.179,.736,ripple);
            float crease=1.-smoothstep(.025,.271,abs(ripple-.449));
            if(finish==20){
              // Bend the long folds around the stomach. Mapping the phase
              // onto a circle avoids a seam across the greater curvature.
              float bend=atan(p.y-3.,p.x+3.);
              float r=36.+30.*smoothstep(-1.65,-.19,bend)-32.*smoothstep(.30,1.14,bend);
              float z=77.-33.*smoothstep(-1.15,0.,bend)-13.*smoothstep(.18,1.24,bend);
              vec2 ray=vec2(length(p.xy+vec2(3.,-3.))-r,p.z-z);
              float phi=atan(ray.y,ray.x+1.e-5);
              vec3 tube=vec3(ray*(5.1/max(1.,length(ray))),bend*2.73);
              float large=noise3(tube);
              float meander=noise3(tube*2.1+.49*body);
              float wave=23.*phi+10.2*large+4.31*meander+1.33*body+.84*tissue;
              float ridge=.5+.336*cos(wave)+.164*cos(17.*phi+9.21*broad+.88*body);
              float pinch=smoothstep(.46,.856,ridge);
              float ends=smoothstep(.14,.53,.62*body+.38*large);
              ends*=smoothstep(5.,19.,length(ray));
              relief=mix(relief,ridge,.821*ends);
              crease=mix(crease,1.-pinch,.717*ends);
            }
            float papilla=noise3(p*2.392+.45*longFiber);
            float pits=smoothstep(.699,.856,.63*grain+.37*salt);
            vec3 lining=mix(vec3(.593,.186,.136),vec3(1.054,.536,.417),.54*relief+.27*film+.19*papilla);
            float shadow=smoothstep(0.,6.,planeDist*1000.);
            color=lining*tinting*(.72+.28*shadow-.236*crease-.136*pits*macro);
            float bump=(.96*relief-1.06*crease)*(.54+.855*gastric)+.083*longFiber+.037*papilla;
            N=microNormal(N,bump*.001);
            N=organicNormal(N,p*1.44,.087);
            gloss=.14+.096*grain;spec=.022;wrap=.437;
          }else{
            // Fine, crossed fibres below a continuous serosal highlight.
            float crossGrain=noise3(map*vec3(.138,1.147,1.543)+.354*body);
            float veil=.66*longFiber+.34*crossGrain;
            float pearly=smoothstep(.596,.819,.54*veil+.297*film+.163*fine);
            float lining=.57+.264*body+.393*veil;
            color*=tinting*(.908+.105*veil+.084*fine);
            color+=vec3(.089,.176,.141)*pearly;
            color-=lining*(vec3(.053,.239,.154)*network.x+vec3(.204,.134,.055)*network.y);
            color=mix(color,vec3(1.,.748,.602),.096*rim+.076*wet);
            N=microNormal(N,.00013*veil+.000036*fine+.000105*body);
            N=organicNormal(N,p*1.384,.103);
          }
        }else if(finish==29||finish==31||finish==34){
          // Fat and glandular tissue have differently sized lobules.
          float scale=finish==29?.357:finish==34?.529:.388;
          vec3 seed=q*scale+.162*tissue+vec3(.171*body,.63*noise3(p*.227),.715*tissue);
          vec2 cell=lobules(seed);
          vec2 lobule=lobules(.42*seed+.413*grain);
          float ridge=1.-smoothstep(.017,.148,cell.y-cell.x);
          float lobe=1.-smoothstep(.14,.797,cell.x);
          float septum=1.-smoothstep(.024,.128,abs(.54-body));
          float fill=.31*lobe+.183*film+.072*grain+.31*body+.16*cloud;
          color=mix(color*vec3(.89,.693,.75),color*vec3(1.14,1.264,1.49),fill);
          float planeMark=smoothstep(.026,.119,lobule.y-lobule.x);
          color*=tinting*(.945-.061*ridge-.037*septum+.086*planeMark);
          color-=vec3(.107,.179,.079)*(network.x+.67*network.y);
          color+=vec3(.163,.144,.094)*smoothstep(.546,.803,tissue)*ridge;
          if(finish==31)color=mix(color,vec3(.982,.821,.644),.262);
          N=microNormal(N,.000212*lobe-.000056*ridge+.000138*film+.000034*grain+.000366*body+.000043*planeMark);
          N=organicNormal(N,p*2.34,.109);
          gloss=.185+.185*grain;spec=.017;
        }else if(finish==28||finish==30){
          color*=tinting;
          if(finish==28)color+=vec3(.109,.122,.093)*(tissue-.47);
          else color+=vec3(.056,.147,.105)*rim;
          N=organicNormal(N,p*.561,.157);
        }else{
          // Tongue papillae are strongest on the dorsal surface.
          vec4 cell=skinCell(p.xz*1.425+vec2(.19*body,.18*film));
          float top=finish==33?smoothstep(-.14,.65,N.y):0.;
          float midline=p.x+.32+.91*(body-.5)+.264*(film-.5);
          float sulcus=top*exp(-midline*midline/.524)*smoothstep(9.,25.,p.z)*(1.-smoothstep(56.,72.,p.z));
          float bud=1.-smoothstep(.042,.532,cell.z);
          float streak=noise3(q*vec3(1.932,.336,1.612));
          float blush=noise3(.241*q+vec3(.52*body));
          color*=tinting*(.92+.16*streak);
          color+=vec3(.156,.066,.072)*(blush-.46);
          color=mix(color,vec3(.956,.734,.638),(.047+.322*bud+.108*grain+.233*blush)*top);
          color*=1.-.327*sulcus;
          color+=vec3(.047,.121,.113)*rim-vec3(.105,.069,.031)*(network.y+.622*network.x);
          N=microNormal(N,.000123*top*bud+.000033*film+.000032*streak-.000352*sulcus);
          N=organicNormal(N,p*3.68,.119);
          gloss=.169+.085*film;spec=.018;
          if(cutting&&finish==33){
            // Directional fascicles and pale sheets inside the tongue.
            vec2 fibers=p.yz-vec2(330.,26.);
            float ray=atan(fibers.x,fibers.y);
            vec3 core=vec3(length(fibers)*.346,ray*23.,p.x*1.78);
            float bundles=noise3(core+vec3(1.1*body,2.95*tissue,.65*film));
            float thread=noise3(core*3.42+.385*bundles);
            float light=smoothstep(.47,.864,.813*bundles+.187*thread);
            float shell=1.-smoothstep(.041,.121,texture(sectionEdges,weave.xy).r);
            color=mix(vec3(.68,.209,.193),vec3(.939,.709,.543),.14*film+.10*thread+.35*light+.21*shell);
            color*=tinting;
            N=microNormal(N,.000035*thread+.000091*bundles);
          }
        }
  `;

  // Faint branching colour under the serosa. The repeating pattern has no
  // anatomical IDs, flow values or vessel paths. The eight gastric trunks
  // in the vascular view come directly from the separate atlas meshes.
  function serosaPattern(n = 1024) {
    const pixels = new Uint8Array(n * n * 2);
    let seed = 47389;
    const rand = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) | 0;
      return (seed >>> 0) / 4294967296;
    };
    const vary = () => 2 * rand() - 1;
    const scale = n / 96;
    function line(x, y, angle, radius, length, depth, channel, power) {
      const phase = 6.28 * rand(),
        step = 0.053;
      let splay = rand() < 0.5 ? -1 : 1,
        fork = length * (0.12 + 0.16 * rand());
      let drift = 0;
      for (let s = 0; s < length; s += step) {
        const t = s / length;
        const r = radius * (1 - 0.79 * t) * scale;
        const strength = power * Math.min(1, 5 * (1 - t), depth === 3 ? 6 * t : 1);
        const a = x * scale,
          b = y * scale;
        for (let py = Math.floor(b - r - 0.8); py <= b + r + 0.8; py++)
          for (let px = Math.floor(a - r - 0.8); px <= a + r + 0.8; px++) {
            const u = px + 0.5 - a,
              v = py + 0.5 - b;
            const weight = Math.min(1, 1.7 * r, r + 0.8 - Math.sqrt(u * u + v * v));
            if (weight <= 0) continue;
            const i = (((py + n) % n) * n + ((px + n) % n)) * 2 + channel;
            pixels[i] = Math.max(pixels[i], Math.round(255 * weight * strength));
          }
        drift = 0.963 * drift + 0.0083 * vary();
        angle += drift * 0.17 + 0.013 * vary();
        const a0 = angle + 0.162 * Math.sin(phase + 1.31 * s) + 0.103 * Math.cos(phase + 3.87 * s);
        x += Math.cos(a0) * step;
        y += Math.sin(a0) * step;
        if (s > fork && depth > 0) {
          const offset = (0.31 + 0.57 * rand()) * splay;
          line(
            x,
            y,
            a0 + offset,
            radius * (0.43 + 0.16 * rand()),
            length * (0.213 + 0.254 * rand()),
            depth - 1,
            channel,
            power * 0.86,
          );
          angle -= 0.22 * offset;
          splay = -splay;
          fork += length * (0.191 + 0.124 * rand());
        }
      }
    }
    for (let j = 0; j < 19; j++) {
      const x = 96 * rand(),
        y = 96 * rand(),
        d = 6.28 * rand();
      const channel = j % 3 === 0 ? 1 : 0;
      const length = 12 + 13 * rand();
      line(x, y, d, 0.122 + 0.159 * rand(), length, 3, channel, 1);
      if (j % 5 === 1) line(x + 0.593, y + 0.713, d - 0.085, 0.192, length * 0.83, 3, 1 - channel, 0.775);
    }
    return pixels;
  }
  function serosaTexture(gl) {
    const tex = gl.createTexture(),
      n = 1024;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, n, n, 0, gl.RG, gl.UNSIGNED_BYTE, serosaPattern(n));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  }

  // All section-capable passes use identical clipping and vertex positions.
  // The ID shader tests open margins on cuts and skips all lighting.
  const clipFragment = `
      // The two source meshes close the aorta at their junction. Hide
      // the lids only in the joined section. Isolated parts remain closed.
      if(organ==${organs.aortic}&&any(notEqual(plane.xyz,vec3(0.)))){
        vec3 face=cross(dFdx(local),dFdy(local));
        bool atJoint=abs(local.y-1.3600112)<.0011&&local.z>.015;
        if(atJoint&&abs(face.y)>.70*length(face))discard;
      }
      float planeDist=dot(vec4(pos,1.),plane);
      if(!cutting&&nearSection==0.&&(planeDist<0.||(slab>0.&&planeDist>slab)))discard;
  `;
  // In the basal close-up the light follows the vessel group in model
  // space. Zoom, rotation and clipping cannot move it across a branch.
  const circleLight = `
    vec3 ringIllumination(vec3 light){
      if(arterialView!=2||organ!=${organs['cerebral arteries']}||id==selected||id==hovered)return light;
      vec3 d=(local-vec3(-.00068,1.613,.014))*vec3(1.,1.24,1.);
      float focus=smoothstep(.011,.034,length(d));
      return mix(light,light*vec3(.132,.254,.35)+vec3(.002,.004,.009),focus);
    }
  `;
  // A translucent educational shell. The two soft sources and the dark
  // reflected horizon turn with the camera so the silhouette is legible on
  // both sides of the body. Keep the central field open over the vessels.
  const shellSurface = `
    vec4 shellColor(vec3 N,vec3 V,float nv){
      float grazing=1.-nv;
      float edge=grazing*grazing;
      float fresnel=edge*edge*grazing;
      vec3 front=normalize(cross(right,up));
      float x=dot(N,right),y=dot(N,up);
      float key=clamp(-.63*x+.61*y+.46*nv,0.,1.);
      float fill=clamp(.74*x+.26*y+.28*nv,0.,1.);
      float upper=clamp(.43+.53*y-.12*x,0.,1.);
      vec3 R=reflect(-V,N);
      float top=max(0.,dot(R,normalize(.86*up-.42*right+.213*front)));
      float panel=pow(top,8.);
      float line=dot(R,normalize(.72*right+.25*up+.65*front));
      float sweep=pow(max(0.,line),6.);
      float arc=clamp(dot(N,normalize(.35*right+.82*up-.5*front)),0.,1.);
      float diffuse=.42+.58*ao;
      vec3 base=mix(vec3(.036,.113,.186),vec3(.065,.261,.413),upper);
      base+=vec3(.102,.232,.243)*key*key+vec3(.107,.158,.28)*fill;
      base+=vec3(.245,.492,.515)*edge+vec3(.418,.511,.526)*fresnel;
      base+=vec3(.22,.41,.434)*panel+vec3(.132,.227,.251)*sweep;
      base+=vec3(.239,.496,.371)*arc*arc;
      float density=.094+.068*fill+.14*key*key+.694*edge+.187*fresnel;
      density+=.081*panel+.04*sweep+.095*arc;
      return vec4(base*diffuse,opacity*min(.979,density));
    }
  `;
  const interactionHeader = `#version 300 es
    precision highp float;
    precision highp int;
    in vec3 pos,local;
    flat in int id;
    uniform vec4 plane;
    uniform float slab,nearSection;
    uniform int organ;
    uniform bool cutting;
    out vec4 frag;
  `;
  const depthTreatment = `
    uniform highp sampler2D anteriorWall;
    uniform vec4 wallProjection;
    uniform float outerLayer;

    vec3 underSkin(vec3 linear,float nl,float rim) {
      // Eye-space separation between this vessel and the first visible
      // skin intersection. A shallow branch catches the cool fill light.
        float z=texture(anteriorWall,gl_FragCoord.xy*wallProjection.xy).r;
        float wall=wallProjection.w/(2.*z+wallProjection.z);
        float depth=max(0.,1./gl_FragCoord.w-wall);
        float close=1.-smoothstep(.023,.179,depth);
        float red=smoothstep(.32,.68,tint.r);
        vec3 glow=mix(vec3(.043,.289,.712),vec3(.83,.094,.042),red);
        if(organ==${organs.portal})glow=vec3(.038,.601,.498);
        float ambient=.12+.68*close;
        vec3 contour=glow*(.14+.31*max(0.,nl)+.32*rim)*ambient;
        vec3 vein=linear*(.38+1.03*close)+contour;
      return mix(linear,vein,outerLayer);
    }
  `;
  // At whole-body scale the finest vessel fibers and pores are
  // smaller than a pixel. Integrate diffuse, edge and specular light at
  // the vertices and interpolate them on the original, unsimplified mesh.
  const vesselVertex = `
    uniform vec3 up,right,eye,tint;
    uniform int selected,hovered;
    centroid out vec4 radiance;
    centroid out float incidence;
  `;
  const vesselLight = `
      vec3 V=normalize(eye-pos);
      vec3 N=n;
      float facing=abs(dot(N,V));
      float rim=(1.-facing)*(1.-facing);
      vec3 front=cross(right,up);
      vec3 key=.72*up+.51*front-.53*right;
      float nl=dot(key,N);
      float diffuse=max(0.,.78*nl+.22);
      float rightLight=max(0.,dot(.18*up+.455*front+.79*right,N));
      float back=max(0.,dot(.32*up-.65*front+.65*right,N));
      vec3 lights=vec3(1.49,1.331,1.188)*diffuse*sqrt(diffuse)+
        vec3(.167,.216,.274)*rightLight+vec3(.17,.38,.49)*back+.14;
      float lobe=max(0.,dot(normalize(V+key),N));
      lobe*=lobe;lobe*=lobe;lobe*=lobe;lobe*=lobe;lobe*=lobe;
      vec3 lit=tint*tint*(lights+.12*rim)*(.21+.79*ao);
      lit+=vec3(.191,.168,.15)*lobe*ao+vec3(.048,.079,.11)*back*rim;
      if(id==selected||id==hovered)lit+=vec3(.115,.83,.69)*(.066+.55*rim);
      radiance=vec4(lit,rim);
      incidence=nl;
  `;
  const VESSEL_FS =
    interactionHeader +
    `
    centroid in vec4 radiance;
    centroid in float incidence;
    uniform vec3 tint;
    uniform float opacity;
    uniform bool shaded;
    uniform mat4 toLight;
    uniform highp sampler2DShadow shadows;
    ${depthTreatment}
    void main(){
      vec3 lit=radiance.rgb;
      if(shaded){
        vec3 q=(toLight*vec4(local,1.)).xyz*.5+.5;
        q.z-=(1.14-max(0.,incidence))/float(textureSize(shadows,0).x);
        if(max(abs(q.x-.5),abs(q.y-.5))<.498)lit*=.38+.62*texture(shadows,q);
      }
      if(!gl_FrontFacing)lit*=.32;
      else if(outerLayer>0.)lit=underSkin(lit,incidence,radiance.a);
      frag=vec4(sqrt(max(vec3(0.),lit/(.93+.62*lit))),opacity);
    }
  `;
  const PICK_FS =
    interactionHeader +
    `
    centroid in vec4 weave;
    uniform highp usampler2D materialCodes;
    uniform highp sampler2D sectionEdges;
    void main(){
      ${clipFragment}
      ${gutSection}
      frag=vec4(float(id & 255)/255.,float((id>>8)&255)/255.,0.,1.);
    }
  `;
  // A separate shader for drags. Approximate the key, fill, back and
  // highlights from the final pass without evaluating its fine relief.
  const MOTION_FS =
    interactionHeader +
    `
    centroid in vec3 normal;
    centroid in vec4 weave;
    centroid in float ao;
    uniform vec3 eye,tint,up,right;
    uniform highp usampler2D materialCodes;
    uniform highp sampler2D sectionEdges;
    uniform int kind,route,selected,hovered,arterialView,abdominalView;
    uniform bool assembledEye,neuralColors;
    uniform float opacity,emphasis;
    ${circleLight}
    ${shellSurface}
    void main(){
      ${clipFragment}
      vec3 V=normalize(eye-pos);
      vec3 N=normalize(normal);
      if(dot(N,V)<0.&&(kind<7||cutting))N=-N;
      float nv=clamp(dot(N,V),0.,1.);
      float rim=(1.-nv)*(1.-nv);
      if(kind==1){
        frag=shellColor(N,V,nv);
        return;
      }
      vec3 front=cross(right,up);
      vec3 key=.70*up+.494*front-.515*right;
      float nl=dot(key,N);
      float diffuse=max(0.,.79*nl+.21);
      vec3 base=tint;
      if(arterialView==2&&organ==${organs['cerebral arteries']}){
        uvec4 entry=texelFetch(materialCodes,ivec2(id&255,id>>8),0);
        if(entry.a==6u)base=vec3(1.35,.774,.229);
      }else if(((kind==14||kind==0&&organ==0)&&opacity<.13)||(kind==5&&(organ==${organs.digestive}||organ==${organs.heart})&&opacity<.13)||((arterialView==1||neuralColors&&opacity<.13)&&kind==6)||
          (abdominalView>=2&&abdominalView<=4&&(organ==${organs.liver}||organ==${organs.kidney}))){
        frag=vec4(.35,.76,.87,opacity*(.462+rim));return;
      }else if(kind==14||neuralColors&&kind==6){
        uvec4 entry=texelFetch(materialCodes,ivec2(id&255,id>>8),0);
        if(entry.a>=50u)base=vec3(entry.rgb)/255.;
      }else if(abdominalView==1&&organ==${organs.liver}){
        base=vec3(texelFetch(materialCodes,ivec2(id&255,id>>8),0).rgb)/255.;
      }else if(kind==0&&organ!=0){
        if(!cutting)base=mix(base,vec3(.79,.408,.283),weave.y*(1.-weave.x)*.67);
        else base*=.63;
      }else if(kind==13){
        uvec4 entry=texelFetch(materialCodes,ivec2(id&255,id>>8),0);
        base=vec3(entry.rgb)/255.;
        if(entry.a==12u&&assembledEye)base=vec3(.017,.032,.041);
        if(entry.a==11u){
          vec2 p=local.xy*1000.-vec2(local.x>.0?29.78:-31.1,1595.88);
          float r=length(p);
          base=mix(vec3(.49,.291,.118),base,smoothstep(2.71,3.7,r));
          base*=.38+.62*(1.-smoothstep(5.46,6.43,r));
        }
      }else if(kind==5&&organ==${organs.digestive}){
        ${gutSection}
        uvec4 entry=texelFetch(materialCodes,ivec2(id&255,id>>8),0);
        base=vec3(entry.rgb)/255.;
        if(cutting&&margin>0.)base=mix(vec3(.993,.835,.65),vec3(.778,.347,.294),rimDepth/margin);
        else if(!gl_FrontFacing&&entry.a<28u)base=vec3(.726,.292,.257);
      }else if(kind==2){
        uvec4 entry=texelFetch(materialCodes,ivec2(id&255,id>>8),0);
        if(entry.a>0u)base=vec3(entry.rgb)/255.;
        else if(cutting)base=vec3(.95,.624,.46);
      }else if(kind==5&&organ==${organs.heart}&&!cutting){
        base=mix(tint,vec3(.952,.72,.47),.76*smoothstep(.37,.94,weave.x));
      }else if(kind==3&&!cutting){
        base=mix(tint,vec3(.92,.813,.702),.63*weave.w);
      }
      if(cutting)base*=1.16;
      float rightLight=max(0.,dot(.2*up+.54*front+.82*right,N));
      float back=max(0.,dot(.34*up-.68*front+.66*right,N));
      float darkening=.29+.71*ao;
      vec3 color=base*base*(vec3(1.43,1.27,1.12)*diffuse*sqrt(diffuse)+
        vec3(.16,.212,.285)*rightLight+vec3(.173,.358,.49)*back+.13)*darkening;
      float lobe=max(0.,dot(normalize(V+key),N));
      lobe*=lobe;lobe*=lobe;lobe*=lobe;lobe*=lobe;lobe*=lobe;
      color+=vec3(.125,.105,.088)*lobe*ao+vec3(.05,.08,.104)*back*rim;
      if(route!=0){
        vec3 highlight=route>0?vec3(1.,.155,.056):vec3(.025,.478,1.);
        color=highlight*(.17+.9*diffuse+.37*rim)+vec3(.15*lobe)+.2*rim;
      }
      if(id==selected||id==hovered||emphasis>0.)color+=vec3(.10,.79,.64)*(.044+.48*rim);
      if(kind==4&&!gl_FrontFacing)color*=.31;
      if(kind==4)color=ringIllumination(color);
      frag=vec4(sqrt(max(vec3(0.),color/(.96+.59*color))),opacity);
    }
  `;

  // BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.
  // The study uses simplified, re-oriented and quantized meshes from release 4.0.
  const refGroups = {
    'renal-capsule': ['organs', '#ab3f32', 14],
    'renal-cortex': ['organs', '#cd6748', 14],
    'renal-columns': ['organs', '#e39161', 14],
    'renal-medulla': ['organs', '#ae4341', 14],
    'lung-right-upper': ['organs', '#d97e7a', 0],
    'lung-left-upper': ['organs', '#db817b', 0],
    'lung-right-middle': ['organs', '#e78b73', 0],
    'lung-right-lower': ['organs', '#ae5464', 0],
    'lung-left-lower': ['organs', '#b95c6b', 0],
    'lung-trachea': ['organs', '#f7d4bb', 0],
    'lung-bronchi': ['organs', '#f4bd98', 0],
    'lung-artery': ['vasculature', '#4095e6', 0],
    'lung-vein': ['vasculature', '#ef5045', 0],
    skin: ['skin', '#8fcdc8', 1],
    bone: ['skeleton', '#ecd6ad', 2],
    tendon: ['skeleton', '#e4cfb3', -1],
    'ocular attachments': ['nervous', '#ead9c5', -1],
    eyeball: ['nervous', '#e4d9cf', 13],
    cornea: ['nervous', '#91c6ca', 13],
    aqueous: ['nervous', '#6994af', 13],
    muscle: ['muscles', '#be5142', 3],
    'pulmonary arteries': ['vasculature', '#428ad9', 4],
    'pulmonary veins': ['vasculature', '#ec4a39', 4],
    'cerebral arteries': ['vasculature', '#db4736', 4],
    'renal arteries': ['vasculature', '#df4331', 4],
    'renal veins': ['vasculature', '#468dd9', 4],
    'hepatic arteries': ['vasculature', '#e74d32', 4],
    'hepatic veins': ['vasculature', '#558fdb', 4],
    portal: ['vasculature', '#45afa9', 4],
    arteries: ['vasculature', '#e44334', 4],
    veins: ['vasculature', '#478ec8', 4],
    aortic: ['vasculature', '#b33128', 4],
    caval: ['vasculature', '#486fa6', 4],
    pulmonary: ['vasculature', '#428ad9', 4],
    'pulmonary vein': ['vasculature', '#ec4a39', 4],
    coronary: ['organs', '#d45732', 4],
    'cardiac vein': ['organs', '#456c99', 4],
    heart: ['organs', '#a93e37', 5],
    valves: ['organs', '#ffe3b5', 5],
    chamber: ['organs', '#c35553', 5],
    'white matter': ['nervous', '#f4d5ac', 6],
    'deep brain': ['nervous', '#cc7f75', 6],
    ventricles: ['nervous', '#769faa', 6],
    meninges: ['nervous', '#e4e0cb', 2],
    brainstem: ['nervous', '#ddb192', 6],
    cerebellum: ['nervous', '#de9d79', 6],
    brain: ['nervous', '#ebaa85', 6],
    nerves: ['nervous', '#f3cb73', 6],
    liver: ['organs', '#933d3f', 5],
    bile: ['organs', '#76a169', 5],
    kidney: ['organs', '#b54330', 5],
    bronchii: ['organs', '#d99471', 5],
    bronchi: ['organs', '#f4bd98', 0],
    airway: ['organs', '#f7d4bb', 0],
    urinary: ['organs', '#d8a16e', 5],
    digestive: ['organs', '#c58168', 5],
    other: ['organs', '#ca7164', 5],
    endocrine: ['organs', '#c0765c', 5],
    hair: ['skin', '#3a5262', 1],
    sensory: ['nervous', '#b8c7cc', 6],
    spleen: ['organs', '#854052', 5],
    reproductive: ['organs', '#b57b66', 5],
    skull: ['skeleton', '#ecd6ad', 2],
    spine: ['skeleton', '#ead0a6', 2],
    thorax: ['skeleton', '#ebcfaa', 2],
    pelvis: ['skeleton', '#ebd0ab', 2],
    discs: ['skeleton', '#9cbdc0', 2],
    'arm bones': ['skeleton', '#ecd6ad', 2],
    'leg bones': ['skeleton', '#ecd6ad', 2],
    pectorals: ['muscles', '#c45646', 3],
    deltoids: ['muscles', '#ba5341', 3],
    'upper arm': ['muscles', '#ba4736', 3],
    'erector spinae': ['muscles', '#c45646', 3],
    gluteals: ['muscles', '#ae473b', 3],
    quadriceps: ['muscles', '#bd4b3b', 3],
    hamstrings: ['muscles', '#b74b3b', 3],
    calf: ['muscles', '#c3543d', 3],
  };
  function textureNoise(gl) {
    const tex = gl.createTexture(),
      width = 64;
    const pixels = new Uint8Array(width * width * width);
    let seed = 57649;
    for (let i = 0; i < pixels.length; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      pixels[i] = (seed >>> 16) & 255;
    }
    // Pre-filter the three central differences in the same mip pyramid.
    // Sampling the gradient removes the 2x2 derivative blocks in wet highlights.
    const field = new Uint8Array(4 * pixels.length);
    const at = (x, y, z) => pixels[(x & 63) + ((y & 63) << 6) + ((z & 63) << 12)];
    for (let i = 0; i < pixels.length; i++) {
      const x = i & 63,
        y = (i >> 6) & 63,
        z = i >> 12;
      field[4 * i] = pixels[i];
      field[4 * i + 1] = 128 + ((at(x + 1, y, z) - at(x - 1, y, z)) >> 1);
      field[4 * i + 2] = 128 + ((at(x, y + 1, z) - at(x, y - 1, z)) >> 1);
      field[4 * i + 3] = 128 + ((at(x, y, z + 1) - at(x, y, z - 1)) >> 1);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_3D, tex);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, width, width, width, 0, gl.RGBA, gl.UNSIGNED_BYTE, field);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_3D);
    return tex;
  }
  const refVertex = (distant) => `#version 300 es
    precision highp float;
    invariant gl_Position;
    layout(location=0) in vec3 p;
    layout(location=1) in vec3 n;
    layout(location=2) in vec2 attrs;
    layout(location=4) in vec4 fibers;
    // Thin cap triangles can cover a sample but miss the pixel center.
    // Never extrapolate an adjacent structure's edge map in that case.
    centroid out vec4 weave;
    flat out vec3 tissueAxis;
    uniform mat4 camera;
    uniform float beat;
    uniform float pump;
    uniform float nearSection;
    uniform vec3 shift;
    uniform bool cutting;
    uniform vec4 plane;
    out vec3 pos, local;
    centroid out vec3 normal;
    flat out int id;
    centroid out float ao;
    ${distant ? vesselVertex : ''}
    void main(){
      id=int(attrs.x+0.5);
      vec3 center=vec3(0.026,1.303,0.044);
      vec3 d=p-center;
      // Use a shared origin for the cardiac wall, valves and coronary vessels.
      pos=p+shift-d*vec3(.047,.021,.046)*beat*pump;
      local=p;
      weave=fibers;
      tissueAxis=n;
      normal=cutting?-plane.xyz:n;
      ao=cutting?1.:attrs.y;
      gl_Position=camera*vec4(pos,1.);
      if(nearSection>0.){
        // Clip each sample against the actual section rather than discarding
        // a whole pixel at its center. Leave room for the cap ordering.
        float dz=cutting?(1.+fibers.z)*.00075*gl_Position.w:
          dot(vec4(pos,1.),plane)*nearSection;
        gl_Position.z=dz-gl_Position.w;
      }else if(cutting)gl_Position.z+=fibers.z*.000002*gl_Position.w;
      ${distant ? vesselLight : ''}
    }
  `;
  // A constant lets the driver remove branches for unrelated tissues.
  // Programs are shared by every mesh in a family, compiled on first use.
  const detailFragment = (kind, early) => `#version 300 es
    precision highp float;
    precision highp int;
    in vec3 pos, local;
    centroid in vec3 normal;
    centroid in vec4 weave;
    flat in vec3 tissueAxis;
    uniform highp sampler3D noiseField;
    uniform highp usampler2D materialCodes;
    uniform highp sampler2D sectionEdges,skinDepth,ocularField,serosa,pialField;
    uniform vec4 skinUV;
    uniform highp sampler2DShadow shadows;
    uniform highp sampler2D lightDepth;
    uniform float depthSpan;
    uniform mat4 toLight;
    uniform bool shaded;
    flat in int id;
    centroid in float ao;
    uniform vec3 eye, tint, up, right, shift;
    uniform vec4 plane;
    uniform float slab,nearSection;
    const int kind=${kind};
    uniform int organ, selected, hovered, route, arterialView, abdominalView;
    uniform bool cutting, exposed, assembledEye, neuralColors;
    uniform float opacity, emphasis;
    out vec4 frag;
    vec2 visibility(float ndl){
      if(!shaded)return vec2(1.,0.);
      vec3 q=(toLight*vec4(local+shift,1.)).xyz*.5+.5;
      float bound=max(max(abs(q.x-.5),abs(q.y-.5)),abs(q.z-.5));
      if(bound>=.5)return vec2(1.,0.);
      float stepSize=1./float(textureSize(shadows,0).x);
      q.z-=stepSize*(.24+.94*(1.-max(ndl,0.)));
            if(kind>=7&&kind<=12){
        // A wide source is especially visible on the millimetre-scale model.
        // Project a local tangent plane to avoid darkening its own slope.
        vec3 slope=cross(dFdx(q),dFdy(q));
        vec2 grad=abs(slope.z)<1.e-13?vec2(0.):clamp(-slope.xy/slope.z,vec2(-1.54),vec2(1.54));
        float width=clamp(.000034/depthSpan,.00196,.0122);
        float trans=0.,shadow=0.;
        for(int i=0;i<19;i++){
          float a=float(i)*2.399963;
          vec2 offset=vec2(cos(a),sin(a))*sqrt(float(i)/18.)*width;
          vec2 uv=q.xy+offset;
          float z=q.z+dot(grad,offset);
          float cover=1.-texture(shadows,vec3(uv,z));
          float gap=max(0.,z-texture(lightDepth,uv).r)*depthSpan;
          shadow+=cover;
          trans+=cover*exp(-gap/.000118);
        }
        float k=(1.-smoothstep(.42,.499,bound))/19.;
        return vec2(1.-.87*shadow*k,trans*k);
      }
      float dz=max(0.,q.z-texture(lightDepth,q.xy).r);
      float separation=dz*depthSpan;
      float penumbra=.66+1.39*smoothstep(.001,.071,dz);
      float light=0.;
      for(int i=0;i<9;i++){
        float a=float(i)*2.399963;
        vec2 offset=vec2(cos(a),sin(a))*sqrt(float(i))*stepSize*penumbra;
        light+=texture(shadows,vec3(q.xy+offset,q.z));
      }
      float visible=mix(light/9.,1.,smoothstep(.42,.5,bound));
      float depth=kind>=7&&kind<=13?.000177:kind==4?.00171:.00286;
      return vec2(visible,(1.-visible)*exp(-separation/depth));
    }
    float noise3(vec3 p){
      return texture(noiseField,p*(1./64.)).r;
    }
    vec3 organicNormal(vec3 n,vec3 p,float amplitude){
      vec3 g=texture(noiseField,p*(1./64.)).gba-vec3(128./255.);
      return normalize(n-amplitude*(g-dot(n,g)*n));
    }
    // Distances to the closest two fat lobules. Evaluating in physical
    // coordinates keeps the septa aligned when the section plane is moved.
    vec2 lobules(vec3 p) {
      vec3 base=floor(p),f=fract(p);
      vec2 best=vec2(9.);
      for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        vec3 cell=vec3(x,y,z);
        vec3 seed=fract((base+cell)*vec3(.1031,.11369,.13787));
        seed+=dot(seed,seed.yzx+19.19);
        vec3 jitter=fract((seed.xxy+seed.yxx)*seed.zyx);
        vec3 d=cell+.18+.64*jitter-f;
        float r=dot(d,d);
        best=vec2(min(best.x,r),min(best.y,max(best.x,r)));
      }
      return sqrt(max(best,vec2(0.)));
    }
    // A gently perturbed cell mosaic. Return the distance from the
    // membrane and the local radial direction for stable, filtered relief.
    vec4 skinCell(vec2 p){
      vec2 f=fract(p),base=floor(p),radial=vec2(0.);
      vec2 best=vec2(9.);
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        vec2 cell=vec2(x,y);
        vec3 a=fract((base+cell).xyx*vec3(.1031,.1030,.0973));
        a+=dot(a,a.yzx+33.33);
        vec2 d=f-cell-.127-.746*fract((a.xx+a.yz)*a.zy);
        float r=dot(d,d);
        if(r<best.x)radial=d;
        best=vec2(min(best.x,r),min(best.y,max(best.x,r)));
      }
      best=sqrt(best);
      return vec4(radial,best.x,best.y-best.x);
    }
    vec3 microNormal(vec3 n,float bump){
      vec3 x=dFdx(pos), y=dFdy(pos);
      vec3 u=cross(y,n),v=cross(n,x);
      float det=dot(x,u);
      vec3 tilt=u*dFdx(bump)+v*dFdy(bump);
      if(kind>=6&&kind<=12){
        if(abs(det)<1.e-19)return n;
        vec3 grad=tilt/det;
        return normalize(n-grad/(1.+length(grad)*1.72));
      }
      if (abs(det)<1.e-12) return n;
      return normalize(n-tilt/det);
    }
    ${circleLight}
    ${shellSurface}
    ${depthTreatment}
    float specular(vec3 n,vec3 v,vec3 l,float spread){
      vec3 h=normalize(v+l);
      float nh=max(0.,dot(n,h));
      float a=spread*spread;
      float d=1.+nh*nh*(a-1.);
      return a/(d*d+0.00001)*max(dot(n,l),0.);
    }
    void main(){
      ${early ? 'float planeDist=dot(vec4(pos,1.),plane);' : clipFragment}
      bool activePart=selected==id;
      vec3 V=normalize(eye-pos);
      vec3 N=normalize(normal);
      // At grazing angles a smooth normal can face just beyond the
      // silhouette. Do not invert the lighting on closed skin surfaces.
      if(dot(N,V)<0.&&(kind<6||cutting||dot(N,V)<-.28))N=-N;
      float ndv=clamp(dot(N,V),0.,1.);
      float rim=pow(1.-ndv,2.);
      float alpha=opacity;
      // The cortex in the arterial view is an unpickable orientation
      // guide. Use little opacity at the center to preserve fine branches.
      bool husk=abdominalView>=2&&abdominalView<=4&&kind==5&&(organ==${organs.liver}||organ==${organs.kidney});
      if(((kind==14||kind==0&&organ==0)&&opacity<.13)||(kind==5&&(organ==${organs.digestive}||organ==${organs.heart})&&opacity<.13)||((arterialView==1||neuralColors&&opacity<.13)&&kind==6)||husk){
        float facing=max(0.,dot(N,normalize(-right+.83*up+.44*V)));
        vec3 shell=mix(vec3(.126,.426,.545),vec3(.64,.929,1.),rim);
        frag=vec4(shell*(.766+.233*ao),opacity*(.355+1.42*rim+.314*facing));
        return;
      }
      if(kind==1) {
        frag=shellColor(N,V,ndv);
        return;
      }
      vec3 front=normalize(cross(right,up));
      vec3 key=normalize(.72*up+.51*front-.53*right);
      vec3 fill=normalize(.17*up+.44*front+.75*right);
      vec3 back=normalize(.31*up-.65*front+.65*right);

      float wrap=kind==2 ? .12:.28;

      vec3 color=tint;
      bool neural=kind==6&&((organ>=${organs.brain}&&organ<=${organs.ventricles})||neuralColors);
      bool digestive=kind==5&&organ==${organs.digestive};
      bool abdominal=kind==5&&((organ>=${organs.liver}&&organ<=${organs.bile})||organ==${organs.urinary});
      int finish=0;
      if(kind==2||kind==13||kind==14||digestive||kind==5&&(organ==${organs.heart}||organ==${organs.valves})){
        uvec4 surface=texelFetch(materialCodes,ivec2(id&255,id>>8),0);
        finish=int(surface.a);
        if(finish>0)color=vec3(surface.rgb)/255.;
      }
      float gloss=.25;
      float spec=.008;
      if(kind==14){
        ${kind === 14 ? renalMaterial : ''}
      }else if(kind==13){
        ${kind === 13 ? ocularMaterial : ''}
      }else if(kind==0){
        // Work in unshifted millimetres so the pattern follows a lobe
        // through separation and intersects the moving section plane.
        vec3 p=local*1000.;
        float wash=noise3(.038*p);
        vec3 warp=vec3(wash,noise3(.057*p+8.),noise3(.067*p+21.))-.5;
        vec3 q=p+4.87*warp;
        q+=1.136*(vec3(noise3(.196*p),noise3(.257*p+29.),noise3(.278*p+13.))-.5);
        float tinting=noise3(q*.166);
        float weave1=noise3(q*.527+.8*tinting);
        float granules=noise3(1.754*p+.52*weave1);
        float fine=noise3(4.9*p);
        float pixel=max(length(dFdx(p)),length(dFdy(p)));
        if(organ==0){
          // A network of interlobular septa beneath the pleura.
          // Gradually resolve the smaller air spaces as the camera nears.
          vec2 cells=lobules(q*vec3(.098,.091,.105));
          float gap=cells.y-cells.x;
          float aa=.034+min(.20,.112*pixel);
          float wall=(1.-smoothstep(.0,aa,gap))*(.04/aa);
          float visibilityMask=smoothstep(.22,.72,.52*wash+.27*tinting+.21*weave1);
          float border=(1.-smoothstep(.0,.126,gap))*(.17+.83*visibilityMask);
          wall*=visibilityMask;
          float streaks=abs(noise3(.25*q+.57*weave1)-.5);
          float threads=1.-smoothstep(.00,.055+.13*pixel,streaks);
          float filament=threads*(1.-smoothstep(.24,.76,pixel))*border;
          float salt=noise3(q*.893+.27*wash);
          float pits=smoothstep(.586,.899,.51*granules+.32*salt+.17*fine);
          float pigment=smoothstep(.247,.77,.44*wash+.42*tinting+.14*weave1);
          color*=vec3(.855,.71,.734)+vec3(.182,.305,.421)*pigment;
          color*=.807+.242*weave1+.098*salt+.108*granules+.076*fine;
          color=mix(color,vec3(.293,.075,.141),.328*pits+.122*border+.184*wall);
          color+=vec3(.085,.078,.089)*filament;
          float rise=.00049*wash+.000174*tinting+.000042*weave1+.000009*granules;
          rise-=.000059*border+.000022*wall+.000016*pits;
          gloss=.146+.081*tinting;
          spec=.018;
          wrap=.31;
          if(cutting){
            float depth=4.*texture(sectionEdges,weave.xy).r;
            float rind=1.-smoothstep(.17,.717,depth);
            float vein=smoothstep(.26,.75,.45*tinting+.38*wash+.17*salt);
            float foam=noise3(p*vec3(1.98,1.62,1.81)+.63*weave1);
            float openCells=smoothstep(.426,.659,.57*foam+.18*granules+.12*fine+.13*salt);
            vec3 body=mix(vec3(.545,.143,.119),vec3(1.03,.612,.492),vein);
            body*=.756+.422*weave1+.142*granules;
            body*=1.-.36*openCells;
            body+=vec3(.115,.112,.102)*(1.-pits);
            body=mix(body,vec3(1.,.763,.624),.242*border+.33*wall);
            color=mix(.16*color+.84*body,vec3(1.04,.802,.663),rind*.88);
            rise=.000047*weave1-.000021*openCells+.000028*wall+.000003*fine;
            spec=.006;
            gloss=.285;
          }
          N=microNormal(N,rise);
        }else if(organ==${organs['lung-artery']}||organ==${organs['lung-vein']}){
          // The two pulmonary casts share the airway coordinate frame.
          // Oxygenation colours are schematic. A wall on the cut follows
          // the actual vessel boundary, in local millimetres.
          bool arterial=organ==${organs['lung-artery']};
          float bed=.355*wash+.419*tinting+.226*weave1;
          float seam=abs(noise3(q*.691+.74*wash)-.49);
          float silk=1.-smoothstep(.018,.122,seam);
          color*=.78+.329*bed+.113*granules+.078*fine;
          color+=vec3(.062,.042,.033)*silk*(1.-smoothstep(.23,.64,pixel));
          color+=rim*vec3(.047,.072,.132);
          N=microNormal(N,.000027*weave1+.000005*fine+.000031*silk);
          gloss=.145+.081*granules;
          spec=.024;
          wrap=.374;
          if(cutting){
            float depth=4.*texture(sectionEdges,weave.xy).r;
            float dist=depth/(arterial?.62:.39);
            float rim=1.-smoothstep(.069,.39,dist);
            float lumen=smoothstep(.741,1.128,dist);
            float shade=.394+.461*(1.-smoothstep(.451,2.71,dist));
            vec3 lumenTint=tint*shade+vec3(.037,.011,.032);
            vec3 wall=mix(tint*1.19,vec3(1.,.825,.729),.19+.43*rim+.156*bed);
            color=mix(wall,lumenTint,lumen)*(.805+.281*granules+.119*weave1);
            spec=.008*(1.-lumen);
            gloss=.267;
          }
        }else{
          // Cartilage and flexible, vascular connective tissue.
          float arc=weave.y*smoothstep(.159,.836,weave.x);
          float variation=.26*wash+.48*tinting+.26*weave1;
          float plate=mix(.18+.484*smoothstep(.28,.69,variation),arc,weave.y);
          float seam=abs(noise3(.42*p+.55*tinting)-.53);
          float cord=1.-smoothstep(.01,.074,seam);
          color=mix(vec3(.841,.484,.376),vec3(1.06,.917,.766),plate);
          color*=.858+.11*wash+.081*weave1+.107*granules+.041*fine;
          color+=vec3(.059,.059,.046)*cord+vec3(-.026,.023,.082)*rim;
          float rise=.00012*tinting+.000051*weave1+.000021*cord+.000014*granules;
          spec=.019;
          gloss=.163+.091*weave1;
          wrap=.35;
          if(organ==${organs['lung-bronchi']}&&!cutting){
            // Soft, interrupted arcs follow the local centreline. Break up
            // the long bands and low-pass the grooves at a distance.
            float along=weave.z;
            float band=along*(.17+.00043*along)+.148*wash+.119*tinting+.025*weave1;
            band+=.09*sin(.38*along+.1*p.z)+.04*sin(.64*p.x+.2*p.z);
            float aa=min(.31,fwidth(band)*.62);
            float mask=weave.w*smoothstep(0.,2.,along)*(1.-smoothstep(.11,.31,aa));
            float ridge=abs(fract(band)-.5);
            float crest=1.-smoothstep(.19-aa,.355+aa,ridge+.104*(tinting-.5));
            float arcMask=mask*(.39+.61*smoothstep(.232,.543,variation));
            float slope=arcMask*(crest-.49);
            vec3 cartilage=vec3(1.048,.923,.824)*(.884+.147*weave1+.102*granules);
            vec3 muscle=vec3(.768,.382,.283)*(.93+.172*tinting);
            color=mix(color,mix(muscle,cartilage,crest),.743*arcMask);
            color+=vec3(.067,.042,.047)*cord*(.25+.75*mask);
            rise+=.000319*slope+.000011*fine*mask;
            spec+=.006*mask*crest;
          }
          if(cutting){
            // Color the section from its mesh intersections. Wall
            // thickness and the shaded recess are instructional cues.
            float depth=4.*texture(sectionEdges,weave.xy).r;
            float width=organ==${organs.airway}?1.32:.71;
            float aa=min(width*.31,pixel*.28);
            float pleat=smoothstep(.53,.76,.73*weave1+.27*granules);
            float dist=depth+.094*(tinting-.5)-.143*pleat;
            float wall=1.-smoothstep(width*.79-aa,width*1.15+aa,dist);
            float lip=1.-smoothstep(.025,.284+aa,abs(dist-.675*width));
            float throat=smoothstep(width,1.59+width*1.75,dist);
            vec3 recess=mix(vec3(.244,.138,.113),vec3(.053,.037,.051),throat);
            vec3 tube=mix(vec3(1.076,.958,.803),vec3(.935,.599,.446),smoothstep(.0,width,dist));
            tube+=vec3(.147,.16,.152)*lip;
            color=mix(recess,tube,wall)*(.883+.189*granules+.11*weave1);
            rise=.000033*weave1+.000163*wall+.000052*lip+.000012*granules;
            gloss=.23;
            spec=.009*wall;
          }
          N=microNormal(N,rise);
        }
      } else if(kind==2){
        // Compact bone, enamel, cartilage and the intervertebral disks
        // retain separate finishes even when they share a draw batch.
        vec3 p=local*1000.;
        float cloud=noise3(p*.038);
        vec3 grainP=p+vec3(cloud,.63*cloud,noise3(p*.12))*.82;
        float marble=noise3(grainP*.184);
        float flakes=noise3(grainP*.682+.3*cloud);
        float chip=noise3(p*1.53);
        float fleck=noise3(p*3.78);
        float pores=smoothstep(.63,.89,.67*chip+.33*fleck);
        float luster=noise3(p*vec3(.7,.13,.88)+.28*marble);
        float rough=.00024*cloud+.000068*marble+.000041*flakes+.000018*chip+.000011*fleck;
        if(finish==1){
          // Transition from a cooler translucent edge to the warmer,
          // more diffuse root. These surface cues do not define a tissue boundary.
          float depth=weave.x+.16*(marble-.5)+.046*(flakes-.5);
          float crown=1.-smoothstep(.88,1.19,depth);
          float edge=1.-smoothstep(.025,.46,depth);
          float column=noise3(p*vec3(2.48,.25,2.74)+luster);
          float ridges=noise3(p*vec3(.86,4.03,.69)+vec3(.52*column));
          vec3 enamel=mix(vec3(1.01,.93,.81),vec3(1.02,.992,.943),1.-smoothstep(.27,.98,depth));
          enamel+=vec3(-.059,.004,.071)*(edge+.66*rim);
          enamel+=vec3(.012,.025,.039)*(luster+.42*column-.7);
          vec3 root=vec3(.924,.814,.643)*(.89+.167*marble+.093*chip);
          root+=vec3(.06,.051,.036)*(column-.55)-.083*pores;
          color=mix(root,enamel,crown);
          rough=mix(.000029*chip+.000022*column+.000026*flakes,.000006*luster+.000003*column+.0000015*ridges,crown);
          gloss=mix(.379,.13+.042*flakes,crown);
          spec=mix(.009,.025,crown);
          wrap=.24+.12*crown;
        }else if(finish==3){
          ${kind === 2 ? annulusMaterial : ''}
        }else if(finish>1){
          float layer=marble;
          color*=.839+.145*layer+.09*flakes+.067*cloud+.038*chip;
          color+=vec3(.042,.052,.075)*rim+vec3(.047,.023,-.01)*(flakes-.4);
          rough=.000035*layer+.000018*flakes+.000005*chip;
          gloss=.174+.060*marble;
          spec=.018;
          wrap=.36;
        }else{
          float stains=smoothstep(.51,.85,.40*cloud+.36*marble+.24*flakes);
          float line=abs(noise3(grainP*.34+vec3(.48*cloud,.55*marble,.3*chip))-.50);
          float tracery=1.-smoothstep(.015,.087,line);
          color=mix(color,vec3(.98,.92,.821),.276);
          color*=.787+.136*cloud+.121*marble+.101*flakes+.048*chip+.042*fleck;
          color-=vec3(.103,.147,.158)*stains+vec3(.19,.208,.19)*pores;
          color+=vec3(.049,.038,.026)*tracery;
          rough+=.000009*tracery-.000059*pores;
          gloss=.275+.126*flakes;
          spec=.012;
        }
        N=microNormal(N,rough);
      } else if(kind==3||kind==-1){
        bool connective=kind==-1;
        if(cutting){
          ${kind === 3 || kind === -1 ? fiberInterior : ''}
        }else{
          // The longitudinal coordinate is in millimetres, with compressed
          // cross-coordinates near the narrow ends of the muscle belly.
          vec3 q=weave.xyz;
          float weight=weave.w;
          vec3 seed=fract(float(id)*vec3(.78531,.3193,.11709))*58.;
          vec3 t=q*vec3(.019,.29,.29)+seed;
          float bundle=noise3(t*.58);
          vec3 warp=vec3(bundle,noise3(t*.29+.5),noise3(t*.25-.6));
          t+=(warp-.5)*.76;
          float coarse=noise3(t);
          float thread=noise3(t*vec3(1.54,2.8,2.8));
          float strand=noise3(t*vec3(5.1,8.9,8.9));
          float speckle=noise3(local*2370.);
          float line=smoothstep(.6,.86,coarse*.72+thread*.28);
          float lace=smoothstep(.61,.81,thread*.65+strand*.35);
          float grain=.31*bundle+.37*coarse+.22*thread+.10*strand;
          float film=connective?1.:smoothstep(.38,1.12,weight*.94+.38*bundle+.28*line);
          float cavity=1.-smoothstep(.08,.46,grain);
          vec3 flesh=tint*mix(vec3(.67,.42,.57),vec3(1.32,1.35,1.15),grain);
          flesh+=vec3(.054,.013,.005)*(seed.x/58.-.5);
          flesh*=.84+.19*thread+.13*strand+.08*speckle;
          flesh*=1.-cavity*.23;
          vec3 fascia=vec3(.93,.825,.705)*(.69+.24*grain+.23*thread+.14*strand);
          color=mix(flesh,fascia,film*.88);
          color=mix(color,vec3(.992,.835,.70),(.15+.14*film)*line+.11*lace);
          float height=.00055*bundle+.00034*coarse+.00014*thread+.000054*strand+.000018*speckle;
          N=microNormal(N,height*(1.-.33*film));
          // Directional sheen breaks up along the fibre bundles.
          vec3 a=dFdx(pos),b=dFdy(pos);
          vec3 along=normalize(cross(b,N)*dFdx(q.x)+cross(N,a)*dFdy(q.x)+vec3(1.e-16));
          vec3 halfDir=normalize(key+V);
          float bend=dot(along,halfDir);
          float satin=exp(-bend*bend*30.)*max(0.,dot(key,N));
          float shiftTint=.09*satin*(.53+thread+.41*film);
          color+=vec3(.9,.69,.5)*shiftTint;
          gloss=mix(.29,.18,film)+.047*(thread-.5);
          spec=.012+.009*film+.007*line;
        }
      } else if(kind>=7) {
        vec3 p=local*1000.;
        float fine=noise3(p*48.7),mid=noise3(p*14.7);
        float field=noise3(p*4.32),grain=noise3(p*126.);
        float pixel=max(length(dFdx(p)),length(dFdy(p)));
        float close=1.-smoothstep(.007,.018,pixel);
        float nearDetail=1.-smoothstep(.0024,.0072,pixel);
        color*=.818+.115*fine+.102*mid+.121*field+.026*grain;
        gloss=.315;
        spec=.010;
        if(kind==11||kind==12){
          // For cut faces use the grid heights. For the exterior use the
          // interpolated distances from the exact, piecewise linear surface.
          vec2 heights=vec2(1.,.80)+.5*texture(skinDepth,local.xz*skinUV.xy+skinUV.zw).rg;
          float below=cutting?heights.x-p.y:weave.y;
          float basal=cutting?p.y-heights.y:weave.z;
          if(kind==11){
            float top=cutting?0.:max(0.,weave.w);
            vec3 warp=p+.054*vec3(field,mid,field-mid)+.011*vec3(mid,fine,fine-mid);
            vec2 relief=vec2(warp.x+.23*warp.z,warp.z-.29*warp.x);
            vec4 plates=skinCell(relief*7.92+.062*mid+.026*fine);
            float fissure=1.-smoothstep(.014,.138,plates.w);
            float valleys=1.-smoothstep(.008,.118,abs(noise3(warp*vec3(8.,1.9,15.)+plates.z*.36)-.50));
            float pores=(1.-smoothstep(.026,.097,plates.z))*smoothstep(.34,.66,field);
            float creases=abs(noise3(warp*vec3(3.54,1.,18.))-.49);
            float fineLines=1.-smoothstep(.018,.144,creases);
            float rough=.307*fissure+.251*valleys+.766*pores+.128*fineLines;
            vec3 surface=vec3(.942,.687,.494);
            surface*=.766+.201*field+.118*mid+.146*fine-.328*rough;
            surface+=vec3(.021,.032,.038)*(grain-.39);
            // At the surface, the smaller corneocytes overlap the larger
            // fields defined by the primary skin furrows.
            vec4 flakes=skinCell(vec2(p.x+.39*p.z,p.z-.34*p.x)*vec2(24.,35.)+.63*mid+.18*grain);
            float sliver=(1.-smoothstep(.014,.134,flakes.w))*nearDetail;
            float keratin=noise3(p*419.+.144*grain);
            float microFold=sin(736.*dot(p.xz,vec2(.593,.805))+4.1*fine+2.13*grain);
            surface*=1.+nearDetail*(.11*(keratin-.48)+.086*(grain-.5)-.16*sliver-.068*(flakes.z-.52)
              +.021*microFold*(1.-smoothstep(.0011,.0023,pixel)));
            // The uppermost squames have shed their nuclei. Spinous cells
            // below them become flatter approaching the granular layer.
            float height=below+.007*(mid-.5)+.0035*(fine-.5);
            float horn=1.-smoothstep(.023,.031,height);
            float keratohyalin=smoothstep(.021,.031,height)*(1.-smoothstep(.038,.053,height));
            float basalDepth=basal+.0029*(grain-.5)+.007*(fine-.52);
            float basalRow=1.-smoothstep(.011,.021,basalDepth);
            float membraneBase=1.-smoothstep(.001,.005,basalDepth);
            float xz=abs(normal.z)>abs(normal.x)?p.x:p.z;
            vec2 crossSection=abs(normal.y)>.71?vec2(p.x,p.z):vec2(xz,height);
            vec2 center=crossSection*vec2(51.,65.)+vec2(mid,field)*.36+vec2(fine,grain)*.14;
            center.y+=1.21*smoothstep(.026,.058,height);
            vec4 cells=skinCell(center);
            float wall=1.-smoothstep(.009,.11,cells.w);
            float radial=cells.z+.106*(grain-.5)+.064*(keratin-.5);
            float nucleus=1.-smoothstep(.123,.203,radial);
            float granules=smoothstep(.567,.812,keratin)*keratohyalin;
            float gradient=clamp(.75*close+.25*nearDetail,0.,1.);
            float tone=.901+.083*fine+.081*grain+.089*mid+.18*nearDetail*(keratin-.5);
            vec3 inner=vec3(.912,.535,.429)*tone;
            inner=mix(inner,vec3(.704,.309,.302)*tone,.52*keratohyalin+.228*granules);
            vec3 border=mix(vec3(.714,.367,.338),vec3(.944,.618,.519),fine);
            inner=mix(inner,border,.54*nearDetail*wall);
            inner*=1.+gradient*(.119*(.39-cells.z)-.182*wall+.104*smoothstep(.661,.791,fine));
            inner=mix(inner,vec3(.452,.173,.212)*(.73+.38*grain+.288*keratin),
               nucleus*gradient*(.486+.284*nearDetail));
            // A separate row follows the folded dermal interface.
            float strand=fract(xz*87.+.34*mid+.13*fine)-.5;
            float seed=length(vec2(strand*1.74,(basalDepth-.008)*89.));
            float focus=(1.-smoothstep(.219,.569,seed))*(.48+.52*close);
            vec3 row=mix(vec3(.693,.326,.318),vec3(.89,.445,.329),field)*tone;
            row*=1.-.218*smoothstep(.39,.5,abs(strand))*(.308+.692*nearDetail);
            row=mix(row,vec3(.404,.176,.201),focus);
            inner=mix(inner,row,basalRow);
            inner=mix(inner,vec3(.488,.193,.209),.8*membraneBase);
            float scales=sin(1187.*height+3.1*mid+1.35*fine);
            vec3 layer=mix(vec3(.926,.635,.446),vec3(1.,.873,.719),.54+.194*scales*nearDetail+.136*grain);
            inner=mix(inner,layer*tone,horn);
            color=mix(inner,surface,top);
            float ridge=mix(.13*scales*horn-(wall*.326+.47*cells.z+.262*nucleus)*(1.-horn)
              -.16*focus,-.52*sliver-.42*flakes.z-1.24*fissure-1.98*pores-.66*valleys,top);
            N=microNormal(N,.00000187*ridge*nearDetail+.00000029*keratin*nearDetail);
            N=organicNormal(N,warp*11.6,.056+.113*top);
            N=organicNormal(N,warp*58.,.081+.107*top);
            N=organicNormal(N,p*133.,.102);
            vec2 ramp=plates.xy*(.186+.173*fissure-.63*pores);
            N=normalize(N+top*vec3(ramp.x,0.,ramp.y));
            gloss=.338-.101*top+.058*fine;
            spec=.013+.009*top;
          }else{
            float papillary=1.-smoothstep(.015,.404,below);
            // Two oblique, interlacing populations of collagen bundles.
            vec3 warp=p+.072*vec3(mid,field,mid-field);
            vec3 a=vec3(p.x+.29*p.z,p.y+.19*p.x+.036*sin(9.*p.x)+.087*field,p.z-.41*p.x);
            vec3 b=vec3(p.z-.56*p.x,p.y-.34*p.x-.033*sin(11.*p.x+.87)+.067*field,p.z+.71*p.x);
            float strand=noise3(a*vec3(2.29,56.,6.7)+mid*.47);
            float crossThread=noise3(b*vec3(4.9,79.,4.22)+fine*.29);
            float threads=mix(strand,crossThread,smoothstep(.22,.81,field));
            float wisp=noise3(a*vec3(4.23,181.,16.4)+.35*field);
            float glint=smoothstep(.48,.924,threads);
            color*=.814+.166*field+.113*mid+.135*threads+.051*wisp;
            color+=vec3(.132,.113,.102)*glint+vec3(.065,.076,.067)*papillary;
            color+=vec3(.088,.128,.097)*(wisp-.5);
            color=mix(color,vec3(.805,.282,.222),.115*smoothstep(.651,.774,mid));
            color*=.876+.124*smoothstep(0.,.064,below);
            N=organicNormal(N,warp*6.7,.092);
            N=organicNormal(N,a*vec3(3.83,49.,11.),.156);
            N=organicNormal(N,b*vec3(8.2,89.,7.),.09);
            gloss=.35-.096*glint;
            spec=.009+.006*glint;
          }
        }else if(kind==10){
          vec2 cells=lobules(p*vec3(5.28,5.07,4.59)+.138*field);
          float capsule=1.-smoothstep(.007,.094,cells.y-cells.x);
          float large=cutting||weave.w<1.5?1.:0.;
          float tissue=1.-smoothstep(.034,.17,abs(mid-.52));
          vec3 volume=mix(color*(1.14-.28*cells.x),vec3(1.,.884,.654),.64*capsule);
          float web=smoothstep(.49,.907,fine)*(.22+.78*close);
          vec3 lobule=mix(color,vec3(.98,.853,.651),.27*web+.12*tissue);
          lobule*=.952+.146*mid+.092*field;
          color=mix(lobule,volume,large);
          if(!cutting&&weave.w>3.5)color=vec3(.981,.803,.58)*(.86+.19*fine);
          if(!cutting&&weave.w>2.5&&weave.w<3.5){
            // Fine septa follow the adipocytes within a coarser lobule.
            vec2 lipid=lobules(p*vec3(12.68,13.87,15.32)+.34*mid+.081*grain);
            float border=1.-smoothstep(.01,.115,lipid.y-lipid.x);
            color*=.901+.167*mid+.096*fine+.11*grain+.138*(.42-lipid.x);
            color=mix(color,vec3(1.,.92,.761),(.134+.329*close)*border);
            color=mix(color,vec3(.956,.68,.22),.14*smoothstep(.449,.78,mid));
            N=microNormal(N,close*(.0000019*fine-.0000046*lipid.x-.0000026*border));
          }
          N=organicNormal(N,p*24.,.186);
          N=organicNormal(N,p*63.,.085);
          if(!cutting){
            vec3 relief=microNormal(N,-.000009*capsule-.000013*cells.x);
            N=normalize(mix(N,relief,large));
          }
          gloss=.26-.04*web;
          spec=.017;
        }else if(kind==9){
          // Use the arc length of each hair. Scales overlap in the growth
          // direction, and the highlight stays continuous around the seam.
          if(cutting){
            float depth=65.*texture(sectionEdges,weave.xy).r;
            float coat=1.-smoothstep(2.4,4.7,depth+.96*(grain-.5));
            float core=smoothstep(32.,39.,depth+4.6*(mid-.5));
            float speck=noise3(p*392.);
            color=mix(vec3(.322,.155,.084),vec3(.883,.581,.297),coat);
            color=mix(color,vec3(.137,.068,.035),core);
            color*=.69+.16*fine+.27*speck+.274*grain+.154*noise3(p*686.+grain);
          }else{
            vec2 q=weave.xy;
            float lengthwise=weave.z;
            float pigment=noise3(vec3(q*17.7,lengthwise*3.8));
            float spindle=noise3(vec3(q*48.2,lengthwise*8.1));
            float drift=noise3(vec3(q*3.8,lengthwise*28.6));
            float pitch=lengthwise*129.+1.08*drift+.39*mid+.21*fine
              +.679*noise3(vec3(q*5.65,lengthwise*59.3)+.335*grain);
            float resolve=1.-smoothstep(.17,.47,fwidth(pitch));
            float scale=fract(pitch);
            float overlap=(1.-smoothstep(.022,.198,scale))*resolve;
            float shine=(1.-smoothstep(.006,.152,abs(scale-.873)))*resolve;
            vec3 amber=mix(vec3(.137,.046,.027),vec3(.465,.247,.112),pigment);
            color=mix(amber,vec3(.604,.339,.174),.41*weave.w);
            color*=.651+.28*spindle+.31*grain+.131*field-.264*overlap;
            color=mix(vec3(.504,.207,.144)*(.69+.57*fine),color,smoothstep(.012,.133,lengthwise));
            color+=vec3(.084,.053,.036)*shine;
            N=organicNormal(N,vec3(q*14.,lengthwise*2.1),.117);
            N=microNormal(N,.000000281*(shine-.82*overlap)+.000000114*spindle);
            gloss=.196+.09*pigment+.06*shine;
            spec=.017+.011*shine;
          }
        }else if(kind==8){
          float fineVessel=smoothstep(.17,.95,weave.w);
          // Both branches converge to the same hue at a capillary summit.
          float tip=clamp(.256+.684*smoothstep(.87,1.067,p.y),0.,1.)*fineVessel;
          color=mix(color,vec3(.802,.242,.279),tip);
          float axis=noise3(vec3(weave.xy*9.21,weave.z*5.3)+.65*mid);
          float band=noise3(vec3(weave.xy*3.1,weave.z*45.1)+.86*mid+.36*axis);
          float fiber=smoothstep(.49,.76,band+.12*(axis-.5));
          float endothelium=noise3(p*93.1);
          color*=.805+.174*mid+.094*axis+.122*fine+.100*endothelium;
          color+=vec3(.069,.073,.052)*fiber*nearDetail;
          if(!cutting){
            float cavity=1.-smoothstep(.797,.949,length(weave.xy));
            color*=1.-.37*cavity;
            N=microNormal(N,.00000055*band+.00000031*axis+.00000036*endothelium);
          }
          N=organicNormal(N,p*44.,.085);
          gloss=.212+.075*axis;
          spec=.017;
        }else{
          N=organicNormal(N,p*17.3,.138);
          N=organicNormal(N,p*54.,.085);
          if(organ==${organs['skin-follicle']}){
            float striae=noise3(vec3(weave.xy*18.,weave.z*4.9));
            if(weave.w<2.5){
              color=mix(vec3(.802,.391,.349),vec3(1.,.794,.616),weave.w-1.);
              color*=.763+.219*striae+.127*mid+.083*field;
              N=organicNormal(N,vec3(weave.xy*9.,weave.z*4.),.13);
            }else{
              color=mix(vec3(.613,.251,.232),vec3(.954,.542,.418),weave.w-3.);
              color*=.711+.245*mid+.212*fine+.06*grain;
            }
            // Resolve the inner and outer root sheaths and the matrix
            // in model space so their grain moves with the follicle.
            float thick=weave.w>2.5?1.:0.;
            vec3 wallCoords=vec3(p.x+.168*p.y,p.z-.109*p.x,p.y);
            vec2 neighbors=lobules(wallCoords*mix(vec3(66.,69.,39.),vec3(84.),thick)+.273*grain+.28*fine);
            float membrane=1.-smoothstep(.026,.128,neighbors.y-neighbors.x);
            float nucleus=1.-smoothstep(.122,.267,neighbors.x);
            float thread=noise3(wallCoords*vec3(172.,161.,29.7)+mid);
            float intact=1.-smoothstep(.0028,.0078,pixel);
            color*=.906+.117*thread+.085*grain+intact*(.071-.143*membrane-.067*neighbors.x);
            color=mix(color,vec3(.387,.112,.173),(.31+.29*thick)*intact*nucleus);
            N=microNormal(N,intact*(.0000006*thread-.00000058*membrane-.00000065*neighbors.x));
            gloss=.296;
            spec=.013;
          }else if(organ==${organs['skin-pili']}){
            float strand=noise3(vec3(weave.xy*6.97,weave.z*5.37));
            color*=.734+.396*strand+.121*mid;
            color+=vec3(.081,.026,.009);
            gloss=.263;
          }else if(organ==${organs['skin-sweat']}){
            // Spindle-like myoepithelial cells run along the coil. Inside,
            // the folded lining surrounds the actual hollow channel.
            float duct=smoothstep(1.08,1.91,weave.w);
            float radial=length(weave.xy);
            float lumen=cutting?0.:1.-smoothstep(.44,.72,radial);
            vec3 q=vec3(weave.xy*3.8,17.7*weave.z);
            float lattice=noise3(q+field*.81+.42*mid);
            float strands=noise3(vec3(weave.xy*6.58,weave.z*7.5)+.65*lattice+.35*fine);
            float mesh=smoothstep(.47,.72,strands)*(.35+.65*nearDetail);
            float pale=pow(clamp(.36+strands-lattice,0.,1.),2.);
            float nucleus=smoothstep(.55,.868,lattice)*smoothstep(.54,.84,strands);
            vec3 scaleWarp=vec3(p.x+.56*p.z,p.z-.34*p.y,p.y+.22*p.x);
            vec2 gland=lobules(scaleWarp*vec3(67.,53.,61.)+.688*fine+.158*grain);
            float disk=1.-smoothstep(.016,.158,gland.y-gland.x);
            float grainy=noise3(p*279.);
            float boundary=nearDetail*disk;
            float shadowing=nearDetail*(.24-gland.x);
            vec3 acinus=mix(vec3(.254,.579,.629),vec3(.594,.917,.866),.39*field+.31*mid+.21*fine+.157*grainy);
            color=mix(acinus,vec3(.815,.935,.759)*(.92+.19*mid),duct);
            color*=.892+.11*lattice+.12*strands+.096*grainy+.24*shadowing-.094*boundary;
            color=mix(color,vec3(.921,.964,.746),(.137*mesh+.194*pale)*nearDetail);
            color=mix(color,vec3(.145,.232,.343),.82*nucleus);
            color=mix(color,vec3(.118,.265,.267),.82*lumen);
            if(cutting){
              color=vec3(.572,.836,.776)*(.88+.184*grain+.242*shadowing-.09*disk);
              color=mix(color,vec3(.189,.331,.397),.76*(1.-smoothstep(.051,.255,gland.x)));
            }else{
              N=microNormal(N,.0000009*mesh+.00000108*pale+.00000075*shadowing-.00000022*boundary+.0000002*grainy);
            }
            gloss=.246+.075*strands;
            spec=.017+.007*pale;
          }else if(organ==${organs['skin-sebaceous']}){
            vec2 lipid=lobules(p*47.+.273*mid+.149*grain);
            float membrane=1.-smoothstep(.019,.131,lipid.y-lipid.x);
            float core=smoothstep(.244,.716,mid);
            float grainy=noise3(p*211.);
            color=mix(color,vec3(.984,.824,.57),.45*core);
            color*=.87+.172*mid+.126*fine+.16*nearDetail*(grainy-.5);
            color=mix(color,vec3(1.,.918,.757),.42*membrane*nearDetail);
            color*=1.-.136*smoothstep(.67,.84,grainy)*nearDetail;
            N=microNormal(N,-nearDetail*(.0000021*lipid.x+.0000017*membrane-.00000041*grainy));
            gloss=.265;
            spec=.017;
            spec=.015;
          }else if(organ==${organs['skin-receptor']}){
            float lip=cutting?.76:smoothstep(1.17,1.97,weave.w);
            float radial=length(weave.xy);
            float fineLining=noise3(vec3(p.x*31.,p.y*48.,p.z*74.)+.36*grain);
            float fiber=noise3(vec3(radial*251.,weave.xy*5.81)+.22*fine);
            vec3 sheath=mix(vec3(.739,.352,.211),vec3(.998,.843,.596),lip);
            sheath*=.808+.198*fineLining+.109*mid+.086*grain+.15*fiber;
            color=weave.w>2.5?vec3(1.,.704,.195)*(.88+.26*fiber):sheath;
            N=organicNormal(N,p*103.,.088);
            gloss=.269+.081*lip;
            spec=.018;
          }else{
            float bundle=noise3(vec3(weave.xy*5.88,weave.z*6.));
            color*=.894+.24*bundle;
            spec=.011;
          }
        }
      } else if(kind==5&&organ==${organs.heart}){
        // Helical surface coordinates around a long axis through the
        // ventricular mass. The model-space pattern moves with the wall.
        vec3 p=local*1000.-vec3(28.,1298.,40.);
        vec3 axis=normalize(vec3(-.49,.84,-.32));
        vec3 u=normalize(cross(axis,vec3(0.,0.,1.)));
        vec3 v=cross(axis,u);
        float h=dot(p,axis);
        float turn=h*(.031+.00013*h)+.22;
        vec2 radial=vec2(dot(p,u),dot(p,v));
        radial=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*radial;
        float film=noise3(p*.079);
        float beds=noise3(p*.19+film);
        vec3 t=vec3(radial*vec2(.28,.215),h*.028)+.64*film;
        vec3 microWarp=vec3(noise3(p*.088),noise3(p*.057),noise3(p*.17));
        t+=(microWarp-.5)*.81;
        float bundle=noise3(t);
        float weaveLine=noise3(t*vec3(3.81,3.17,2.08)+beds*.53);
        float fine=noise3(t*vec3(8.13,8.72,4.16)+bundle*.60);
        float threads=smoothstep(.578,.832,.57*weaveLine+.43*fine);
        float stipple=noise3(p*2.46);
        float glaze=.36*film+.28*beds+.21*bundle+.15*stipple;
        float fascia=smoothstep(.57,.873,.55*bundle+.28*weaveLine+.17*film);
        vec3 red=tint*mix(vec3(.628,.405,.551),vec3(1.41,1.53,1.38),glaze);
        red*=.762+.18*bundle+.16*weaveLine+.13*fine;
        red+=vec3(.068,.055,.039)*(weaveLine-.41);
        red=mix(red,vec3(.95,.695,.486),.155*threads+.273*fascia);
        float pixel=max(length(dFdx(p)),length(dFdy(p)));
        float detail=1.-smoothstep(.147,.39,pixel);
        float close=1.-smoothstep(.046,.198,pixel);
        // Opposing fiber directions cross in a section of the myocardium.
        // This is a material on the reference wall, not tractography.
        vec3 cords=t*vec3(5.2,5.74,3.4)+vec3(1.057*beds,.83*film,.4*glaze);
        float filament=noise3(cords*2.04+.71*fine);
        float fibril=noise3(cords*vec3(4.14,4.79,2.31)+.73*weaveLine);
        float veil=smoothstep(.55,.82,filament*.51+weaveLine*.31+bundle*.18);
        if(cutting){
          float edge=4.*texture(sectionEdges,weave.xy).r;
          float border=1.-smoothstep(.046,max(.63,pixel*1.13),edge);
          float oblique=dot(normalize(normal),axis);
          vec3 cut=vec3(dot(p,u)+.73*h,dot(p,v)-.31*h,h-.55*radial.x)*vec3(.53,.72,.47);
          cut+=vec3(.83*beds,.53*bundle,.34*film);
          float strand=noise3(cut+.214*stipple);
          float speck=noise3(p*4.72+.71*film);
          float septum=(1.-smoothstep(.01,.083,abs(.68*strand+.32*weaveLine-.521)))*smoothstep(.32,.768,film);
          float flesh=.19*film+.22*beds+.25*bundle+.25*strand+.09*fine;
          float grain=mix(filament,.51*filament+.49*speck,oblique*oblique);
          color=mix(vec3(.385,.079,.102),vec3(1.13,.541,.386),flesh);
          color*=1.+.151*(grain-.471)+.104*close*(fibril-.51);
          color+=vec3(.259,.176,.137)*(.54*veil+.43*septum*detail);
          float wet=1.-smoothstep(.16,1.9,edge);
          color*=1.-.143*wet;
          color=mix(color,vec3(.949,.638,.476),border*(finish==43?.137:.379));
          color+=vec3(.128,.078,.055)*detail*(.54*strand+.46*filament-.42);
          N=organicNormal(N,p*1.32,.078);
          N=organicNormal(N,p*3.49+.56*strand,.096*detail+.071*close);
          gloss=.324-.093*wet;spec=.008+.004*wet;
        }else{
          float lining=smoothstep(.068,.86,weave.y);
          float nearby=weave.x;
          float gland=.37*film+.35*beds+.28*stipple;
          float layer=smoothstep(.316,.919,nearby*.92+.861*(gland-.39)+.25*fascia);
          layer*=smoothstep(.015,.29,nearby)*(.77+.23*smoothstep(.31,.65,film));
          float cell=noise3(p*.91+.54*beds);
          float septa=0.,roundness=0.;
          if(layer>.003){
            vec2 field=lobules(p*.702+.245*film+.192*stipple);
            septa=1.-smoothstep(.014,.149,field.y-field.x);
            roundness=1.-field.x;
          }
          vec3 adipose=mix(vec3(.819,.426,.226),vec3(1.169,.992,.736),.62*cell+.38*gland);
          adipose+=vec3(.095,.083,.058)*smoothstep(.672,.907,stipple);
          adipose*=.847+.271*roundness;
          adipose=mix(adipose,vec3(1.,.822,.624),.36*septa*detail);
          red*=1.+.24*detail*(filament-.5)+.17*close*(fibril-.5);
          red+=vec3(.072,.043,.038)*veil;
          color=mix(red,adipose,layer);
          // Irregular relief near the apex. Restrict this shading cue to
          // interior surfaces identified by the separate cavity meshes.
          vec3 inner=vec3(dot(p,u),dot(p,v),h);
          vec3 track=inner*vec3(.192,.218,.047)+.48*(microWarp-.5);
          vec4 cable=texture(noiseField,(track+.42*film)*(1./64.));
          vec4 branch=texture(noiseField,(track*vec3(1.68,1.41,2.71)+.77*beds)*(1./64.));
          float fold=.752*cable.r+.248*branch.r-.48;
          float ridge=1.-smoothstep(.035,.214,abs(fold));
          float net=1.-smoothstep(.011,.108,abs(branch.r-.46));
          float inWall=lining*(finish==40?1.-smoothstep(8.,39.,h):.1);
          float ridges=(.706*ridge+.36*net)*inWall*(.48+.57*beds);
          vec3 liningColor=mix(red,vec3(.748,.39,.294)*(.713+.51*film),.53);
          liningColor=mix(liningColor,vec3(.387,.102,.099),.39*inWall);
          color=mix(color,liningColor,.87*lining);
          color+=vec3(.178,.096,.073)*ridges;
          if(finish==43){
            float pennate=noise3(track*vec3(4.34,4.87,2.46)+.71*film);
            color=mix(red,vec3(.771,.314,.218)*(.61+.683*pennate),.46);
          }
          N=organicNormal(N,p*.272,.082);
          N=organicNormal(N,p*.963,.077+layer*.193);
          // Rotate the filtered gradients into the actual tissue frame.
          // Avoid screen-space derivatives in the moist highlights.
          vec3 delta=cable.gba-vec3(128./255.);
          vec3 extra=branch.gba-vec3(128./255.);
          delta=(delta+.41*extra)*clamp(11.*fold,-1.,1.)*ridge*(1.-ridge)
            +extra*clamp(15.*(branch.r-.46),-1.,1.)*net*(1.-net)*.57;
          vec3 relief=delta.x*u+delta.y*v+.27*delta.z*axis;
          N=normalize(N+(relief-dot(relief,N)*N)*inWall*3.91);
          N=organicNormal(N,p*2.38+.53*weaveLine,.072*detail+.046*close);
          gloss=.163+.064*beds+.08*layer+.031*lining;
          spec=.015+.004*film+.004*lining;
          wrap=.393;
        }
      } else if(kind==5&&organ==${organs.valves}){
        // Leaflets have curved cross fibres. Their pale longitudinal
        // strands continue toward the papillary muscles only on AV valves.
        vec3 p=local*1000.;
        float film=noise3(p*.278);
        float veil=noise3(p*.597+.42*film);
        vec3 q=weave.xyz;
        float pixel=max(length(dFdx(p)),length(dFdy(p)));
        float detail=1.-smoothstep(.063,.204,pixel);
        float fineScale=1.-smoothstep(.022,.089,pixel);
        if(cutting){
          float grain=noise3(p*3.73+.38*veil);
          color=mix(vec3(.87,.637,.46),vec3(1.04,.951,.788),.61*grain+.39*film);
          N=organicNormal(N,p*3.62,.12);
          gloss=.396;spec=.008;
        }else{
          bool atrioventricular=finish<=45;
          float cord=atrioventricular?smoothstep(5.,13.,q.z):0.;
          float base=atrioventricular?1.-smoothstep(-1.,3.,q.z):
            smoothstep(9.,14.6,weave.w)*(1.-smoothstep(2.,7.,q.z));
          float arc=q.y+q.x*q.x*(atrioventricular?.026:.043);
          float margin=q.z+(atrioventricular?-.19:.064)*arc;
          vec3 crosswise=vec3(q.x*.176,arc*2.2,margin*3.1);
          vec3 strands=vec3(q.x*.917,q.y-.127*q.z,q.z*.076);
          strands*=vec3(3.9,3.66,3.45);
          float folds=noise3(crosswise*.548+.481*film+.28*veil);
          float fibers=noise3(crosswise*2.34+.49*folds+.542*film);
          float bundles=noise3(strands*.64+.617*film);
          float thread=noise3(strands*2.74+.67*bundles+.356*veil);
          float knot=noise3(p*5.7+.87*veil);
          float bloom=atrioventricular?1.-smoothstep(5.,10.,q.z):smoothstep(3.,7.,q.z);
          float tone=mix(.18*film+.21*veil+.34*folds+.27*fibers,
            .25*veil+.46*bundles+.19*thread+.10*knot,cord);
          vec3 collagen=mix(vec3(.647,.367,.277),vec3(1.18,1.084,.969),tone);
          collagen=mix(collagen,vec3(.785,.372,.239),base*(.17+.19*film));
          collagen+=vec3(.037,.077,.084)*bloom;
          collagen+=vec3(.081,.085,.085)*cord;
          float line=mix(noise3(crosswise*4.683+.85*film+.48*knot),noise3(strands*4.6+.62*veil+.424*knot),cord);
          color=collagen*(.938+.163*knot+.181*fineScale*(line-.5));
          color+=vec3(.083,.111,.141)*(rim+.432*detail*smoothstep(.558,.83,tone));
          N=organicNormal(N,p*1.26+.348*film,.085);
          N=organicNormal(N,p*3.76+.267*veil,.078*detail);
          gloss=.166+.061*veil-.035*cord;
          spec=.019+.006*film;
          wrap=.54;
        }
      } else if(digestive){
        ${kind === 5 ? digestiveMaterial : ''}
      } else if(abdominal){
        vec3 p=local*1000.-vec3(0.,1136.,0.);
        float cloud=noise3(p*.044);
        vec3 warp=p+2.05*(vec3(cloud,noise3(p*.073),noise3(p*.083))-.5);
        float bed=noise3(warp*.15);
        float mottling=noise3(warp*.341+.43*cloud);
        float grit=noise3(warp*1.454);
        float fine=noise3(warp*3.514);
        float grain=.781+.103*cloud+.115*bed+.131*mottling+.073*grit+.036*fine;
        float wet=smoothstep(.342,.777,.44*bed+.56*mottling);
        gloss=.126+.093*grit+.057*(1.-wet);
        spec=.019;wrap=.331;
        if(organ==${organs.liver}){
          // Light on the capsule spans segment boundaries. A separate
          // palette encodes the source's hepatovenous regions on demand.
          float pool=noise3(warp*.062+.272*bed);
          float tiny=noise3(warp*.788+pool*.406);
          float w=length(fwidth(p));
          float resolve=1.-smoothstep(.67,1.73,w);
          vec2 cells=lobules(warp*vec3(.62,.647,.535)+.23*bed);
          float septa=(1.-smoothstep(.017,.09,cells.y-cells.x))*resolve;
          float core=(1.-smoothstep(.035,.139,cells.x))*resolve;
          vec3 red=mix(vec3(.399,.115,.127),vec3(.791,.328,.299),.37*cloud+.44*pool+.167*tiny);
          color=red*grain-vec3(.099,.068,.044)*core;
          color+=vec3(.126,.087,.052)*septa*(cutting?.85:.377);
          color+=vec3(.071,.041,.036)*(tiny-.5);
          color=mix(color,vec3(.774,.405,.339),.096*rim);
          if(abdominalView==1){
            vec3 segment=vec3(texelFetch(materialCodes,ivec2(id&255,id>>8),0).rgb)/255.;
            color=mix(color,segment*(.86+.12*grain+.058*tiny-.091*core),.945);
          }
          if(cutting)color*=vec3(1.154,1.064,1.019)*(.852+.273*tiny);
          N=organicNormal(N,p*.243,.114);
          N=organicNormal(N,warp*.927,.082);
          N=organicNormal(N,warp*2.15,.048);
          gloss=.132+.065*mottling;
          spec=.0164;
        }else if(organ==${organs.kidney}){
          bool left=p.x>0.;
          vec3 d=p-(left?vec3(61.6,-20.4,-10.1):vec3(-59.,-38.9,-1.7));
          d.x=left?d.x+.081*d.y:-d.x;
          d.z+=.152*d.y;
          float speckle=noise3(warp*vec3(1.21,.371,.843)+bed*.56);
          vec3 red=mix(vec3(.493,.112,.113),vec3(.851,.317,.234),.56*bed+.278*cloud+.176*speckle);
          float capillary=1.-smoothstep(.009,.077,abs(noise3(warp*.265+.55*mottling)-.48));
          color=red*grain+vec3(.039,.021,.016)*(speckle-.53);
          color-=vec3(.045,.036,.029)*capillary*(.28+.51*cloud);
          color+=vec3(.116,.086,.071)*rim;
          N=organicNormal(N,p*.212,.111);
          N=organicNormal(N,warp*.808,.082);
          N=organicNormal(N,warp*2.34,.043);
          if(cutting){
            // The cortex follows the actual kidney/plane intersection.
            // The radial grain and taper only illustrate tissue contrast.
            float depth=15.*texture(sectionEdges,weave.xy).r;
            vec2 crossSection=vec2(d.x+11.5,d.y*.59)+vec2(1.23*(mottling-.5),.869*(cloud-.5));
            float angle=atan(crossSection.y,crossSection.x+.001);
            float radius=length(crossSection);
            float col=angle*7.+.43*sin(angle*3.)+.061*d.z+.65*bed+.172*speckle;
            float spread=.364+.534*smoothstep(6.,24.,radius);
            float ray=abs(sin(col));
            float segment=1.-smoothstep(spread-.137,spread+.114,ray);
            float medulla=smoothstep(3.36,7.43,depth+.76*bed+.46*speckle);
            float center=length(vec3((d.x+9.)*1.063,d.y*.431,d.z*.91));
            float sinus=(1.-smoothstep(6.64,11.45,center+2.33*bed+2.17*speckle+1.66*segment-1.5))*smoothstep(.48,3.46,depth);
            vec3 striae=vec3(angle*38.,d.z*1.04,radius*.148);
            float striation=noise3(striae+.68*mottling);
            vec3 cortex=mix(vec3(.617,.198,.137),vec3(1.046,.53,.352),.38*mottling+.32*grit+.151*fine+.142*speckle);
            vec3 fan=mix(vec3(.452,.09,.097),vec3(.904,.484,.369),.13*grit+.594*striation+.203*bed);
            color=mix(cortex,fan,segment*medulla);
            color=mix(color,vec3(.952,.693,.455)*(.776+.304*speckle+.091*grit),sinus);
            color*=grain*(.91+.17*smoothstep(.21,1.34,depth));
          }
        }else if(organ==${organs.bile}){
          float band=noise3(warp*vec3(.762,.168,.589)+mottling*.47);
          color=mix(vec3(.234,.388,.196),vec3(.766,.863,.341),.19+.31*band+.344*bed);
          color*=grain;
          if(abdominalView==3)color+=vec3(.106,.082,.028);
          N=organicNormal(N,p*vec3(.872,.221,.627),.155);
          N=organicNormal(N,p*1.9,.094);
        }else if(organ==${organs.spleen}){
          float lines=noise3(warp*vec3(.443,.16,1.182)+mottling);
          vec3 red=mix(vec3(.348,.098,.175),vec3(.785,.387,.424),.53*cloud+.321*bed+.174*lines);
          color=red*grain+vec3(.14,.102,.091)*rim;
          N=organicNormal(N,p*.355,.132);
          N=organicNormal(N,p*1.48,.112);
          if(cutting){
            float spot=smoothstep(.654,.851,.644*grit+.356*mottling);
            color=mix(color,vec3(.976,.669,.501),.68*spot);
          }
        }else{
          float bundles=noise3(warp*vec3(.81,.105,.969)+.35*bed);
          float line=noise3(warp*vec3(2.1,.331,.876)+.42*mottling);
          color=mix(vec3(.716,.404,.247),vec3(1.079,.844,.577),.325+.36*bundles+.185*line)*grain;
          N=organicNormal(N,warp*vec3(.844,.181,.766),.138);
          N=organicNormal(N,warp*1.28,.104);
        }
        if(cutting){
          N=organicNormal(normalize(normal),warp*.846,.128);
          gloss=.398;spec=.009;
        }
      } else if(neural){
        vec3 p=local*1000.-vec3(0.,1626.,-12.);
        float tissue=noise3(p*.093);
        vec3 warp=p+vec3(tissue,noise3(p*.142),noise3(p*.179))*.93;
        float m=noise3(warp*.343),cell=noise3(warp*1.32);
        float grain=noise3(warp*3.28);
        float depth=cutting?texture(sectionEdges,weave.xy).r*4.:0.;
        float wet=smoothstep(.28,.791,m);
        float glow=.792+.163*tissue+.12*m+.079*cell+.048*grain;
        wrap=.413;spec=.018;gloss=.167+.066*cell+.045*wet;
        uint tissueCode=texelFetch(materialCodes,ivec2(id&255,id>>8),0).a;
        if(tissueCode==50u){
          // Drive the stronger blush with the closest atlas artery. The
          // finer pial network is an illustrative surface detail in mm.
          float sulcus=1.-smoothstep(.39,.934,ao);
          float vessels=cutting?0.:smoothstep(.058,.86,weave.x);
          float lobe=noise3(p*.064+cell*.08);
          vec3 cortex=mix(vec3(.809,.405,.371),vec3(1.,.78,.671),.255+.715*lobe);
          color=mix(cortex,vec3(.747,.293,.271),sulcus*.408);
          vec3 q=(p+vec3(.68,-18.,-3.))/vec3(66.,61.,86.);
          float radial=max(length(q),.001);
          vec3 hemi=q/radial;
          float coverage=smoothstep(.659,.929,radial)*smoothstep(.03,.212,abs(hemi.x));
          coverage*=smoothstep(.087,.484,dot(hemi,N))*mix(.76,1.,ao);
          vec2 uv=.5+hemi.zy*((66./204.)*sqrt(2./(1.+abs(hemi.x))));
          vec2 branching=texture(pialField,uv).rg;
          float trace=coverage*(hemi.x<0.?branching.g:branching.r);
          float red=clamp(.645*trace+.458*vessels,0.,.845);
          color=mix(color,vec3(.565,.086,.103),red);
          float line=noise3(warp*vec3(1.382,.229,.857)+vec3(.37*m,cell,.83*tissue));
          color+=vec3(.103,.076,.067)*smoothstep(.372,.798,line);
          color*=glow;
          if(cutting){
            // Cortical bands are measured inwards from the actual cut.
            float layer=depth+.24*(grain-.5)+.57*(m-.5);
            float inner=smoothstep(.15,2.87,layer);
            float band=1.-smoothstep(.04,.29,abs(layer-1.33-.35*tissue));
            float outer=1.-smoothstep(.08,.413,depth);
            color=mix(vec3(.635,.299,.285),vec3(.968,.653,.541),inner)*glow;
            color+=vec3(.083,.067,.058)*band+vec3(.08,.076,.062)*outer;
            color*=.89+.158*line;
          }else{
            N=microNormal(N,.000042*trace+.000089*vessels+.000029*m);
            N=organicNormal(N,warp*.229,.086);
            N=organicNormal(N,p*.784,.137);
            N=organicNormal(N,p*2.17,.058);
          }
        }else if(tissueCode==51u){
          // An illustrative scalloped texture follows the actual plexus
          // surface. Metal colours would hide the folds when viewed end on.
          float bud=noise3(2.47*warp+.34*m);
          float blush=smoothstep(.26,.76,bud);
          color=mix(vec3(.542,.127,.142),vec3(1.018,.639,.498),.79*blush+.19*m)*glow;
          N=organicNormal(N,2.47*warp,.68);
          N=organicNormal(N,p*5.24,.166);
          gloss=.21;spec=.023;
        }else if(tissueCode==55u){
          float side=sign(p.x);
          float direction=abs(p.x)+.421*abs(p.z-25.);
          float fibers=noise3(vec3(2.85*direction,1.88*(p.y+.155*p.z),.152*p.z)+.39*m);
          color=mix(vec3(.826,.652,.441),vec3(1.087,.984,.742),.28+.69*fibers)*glow;
          N=organicNormal(N,vec3(side*p.x,p.y,p.z*.17)*2.1,.172);
          spec=.018;gloss=.238;
        }else if(organ==${organs.cerebellum}){
          // Folia wrap in the sagittal direction around the two sides
          // of the cerebellum. Follow the arch from the vermis toward the
          // hemispheres instead of projecting stripes through the volume.
          vec3 d=p-vec3(-.68,-33.,-37.7);
          float side=abs(d.x);
          float arch=smoothstep(2.,25.,side);
          float edge=smoothstep(31.,53.,side);
          float low=noise3(d*vec3(.045,.066,.071));
          float base=d.y+7.8*arch-1.5*edge-1.2;
          float stretch=1.+.33*arch;
          vec2 curve=vec2(-d.z-1.3*arch,(base-.083*d.z)*stretch);
          float radius=max(.01,length(curve));
          float phi=atan(curve.y,curve.x)+.009*side-.014*max(0.,side-26.)
            +.174*(low-.5)+.047*(tissue-.5)+.0077*(m-.5);
          // Integral angular frequencies meet at the seam. The width of
          // the projected arc determines which folds a pixel can resolve.
          float major=11.*phi+2.73*low+.169*side-.053*radius;
          float lobe=sin(major);
          float phase=79.*phi+1.94*lobe+2.14*tissue+.063*radius+.045*side;
          float detail=2.*phase+3.74*low+3.18*m;
          vec2 tangent=vec2(-curve.y,curve.x)/radius;
          float sampleArc=length(vec2(dot(tangent,dFdx(curve)),dot(tangent,dFdy(curve))));
          float width=(82.+19.*cos(major))*sampleArc/radius;
          float arc=smoothstep(3.4,13.,radius);
          float folds=arc*(1.-smoothstep(.94,2.98,width));
          float fine=arc*(1.-smoothstep(.61,1.68,width));
          float folia=pow(.5+.5*cos(phase),3.39)*folds;
          float secondary=pow(.5+.5*cos(detail),3.75)*fine;
          float crease=pow(.5+.5*cos(major),7.38)*arc;
          float furrow=.557*folia+.187*secondary+.427*crease+.096*(1.-folds);
          color=mix(vec3(.973,.69,.579),vec3(.55,.164,.164),
                    .093*(1.-arch)+.87*furrow+.114*low);
          color*=glow*(.902+.171*low+.036*tissue);
          if(cutting){
            // The branching silhouette comes from the mesh. The pale core
            // and bands distinguish the tissues without implying tractography.
            float threads=noise3(vec3(d.x*.24,d.y*.787-d.z*.214,d.z*.253)+tissue);
            float soft=depth+.65*(tissue-.5)+.34*(threads-.5)+.16*(grain-.5);
            float pale=smoothstep(.56,1.62,soft);
            float limen=1.-smoothstep(.035,.321,abs(soft-.648));
            vec3 core=mix(vec3(.69,.31,.28),vec3(1.055,.883,.71),pale);
            core-=vec3(.098,.09,.08)*limen;
            color=core*glow*(.841+.18*threads+.102*m);
          }else{
            // An analytic slope avoids differentiating a screen derivative.
            vec3 dir=vec3(0.,stretch*tangent.y,-tangent.x-.083*stretch*tangent.y);
            float slope=(.083+1.07*folia)*sin(phase)*folds+.256*secondary*sin(detail)
                       +.887*crease*lobe;
            N=normalize(N-(dir-dot(dir,N)*N)*slope);
            N=organicNormal(N,d*vec3(.65,1.83,1.11),.149);
          }
          spec=.014;gloss=.258;
        }else if(organ==${organs.brainstem}){
          float height=p.y+.275*p.z;
          float bundle=noise3(vec3(p.x*1.254,height*.106,(p.z-.17*height)*1.35)+tissue*.83);
          float transverse=noise3(vec3(p.x*.17,height*1.314,p.z*.729)+tissue);
          float bands=mix(bundle,transverse,smoothstep(-43.,-31.,height)*(1.-smoothstep(-21.,-14.,height)));
          color=mix(vec3(.801,.489,.382),vec3(1.,.85,.686),.235+.68*bands)*glow;
          N=organicNormal(N,p*vec3(1.11,.171,.942),.135);
          if(cutting)color*=.866+.155*smoothstep(.046,1.62,depth);
          spec=.012;gloss=.25;
        }else if(organ==${organs['white matter']}){
          // Fine fibers are only a material cue. These are not tractograms.
          float radius=length(vec2(p.y-.7,.49*p.z));
          float thread=noise3(vec3(p.x*.174,radius*2.4,p.z*.209)+.535*tissue);
          color=mix(vec3(.885,.751,.561),vec3(1.12,1.07,.923),.258+.628*thread);
          color*=glow;
          if(cutting)color*=.858+.178*smoothstep(.039,1.63,depth);
          N=organicNormal(N,p*1.74,.094);
          gloss=.288;spec=.013;
        }else if(organ==${organs.ventricles}){
          color=mix(vec3(.192,.498,.594),vec3(.707,.935,.968),.21+.33*rim+.28*tissue);
          if(cutting)color*=.741+.306*smoothstep(.036,2.13,depth);
          gloss=.143;spec=.021;
        }else{
          color=mix(vec3(.663,.309,.302),vec3(.996,.666,.51),.235+.434*tissue+.18*m)*glow;
          if(cutting)color*=.849+.188*smoothstep(.097,1.74,depth);
          N=organicNormal(N,p*1.24,.126);
        }
        if(neuralColors&&tissueCode>=50u&&tissueCode!=51u){
          // Preserve fine shading and surface vessels in the study palette.
          vec3 paint=vec3(texelFetch(materialCodes,ivec2(id&255,id>>8),0).rgb)/255.;
          float light=dot(color,vec3(.42,.4,.18));
          float value=clamp(light*(tissueCode==54u||tissueCode==55u?1.15:1.455),.45,1.24);
          color=mix(color,paint*value,tissueCode==52u?.955:.871);
        }
        if(cutting){
          gloss=.384;spec=.009;
          N=organicNormal(normalize(normal),warp*1.147,.105);
        }
      } else if(kind==4) {
        // Broad color variation under a fine, slightly reflective outer coat.
        float marbling=noise3(local*163.);
        float fibers=noise3(local*vec3(820.,194.,870.)+marbling*1.57);
        float pores=noise3(2260.*local);
        float strands=abs(noise3(local*535.+vec3(fibers,marbling,pores))-.51);
        color*=.71+.28*marbling+.14*fibers+.10*pores;
        color+=vec3(.074,.058,.041)*smoothstep(.18,.40,strands);
        vec3 warp=local*1000.;
        float bloom=noise3(warp*.092+strands*.16);
        color*=.834+.201*bloom+.131*pores;
        bool coronary=organ==${organs.coronary}||organ==${organs['cardiac vein']};
        if(coronary){
          color+=vec3(.033,.012,.009)*smoothstep(.33,.78,fibers);
          color*=1.-.16*smoothstep(.58,.861,bloom);
        }else{
          float mesh=noise3(warp*vec3(.21,1.49,.38)+.47*bloom);
          color+=vec3(.097,.064,.035)*smoothstep(.62,.894,.54*fibers+.46*mesh);
        }
        N=organicNormal(N,warp*.284,.111);
        N=organicNormal(N,warp*.824,.072);
        N=organicNormal(N,warp*2.26,.036);
        gloss=.139+.061*fibers;
        spec=coronary?.023:.016;
        if(organ==${organs['cerebral arteries']}){
          color*=vec3(1.12,.928,.881);
          spec=.021;
          if(arterialView==2){
            bool arc=texelFetch(materialCodes,ivec2(id&255,id>>8),0).a==6u;
            color=arc?vec3(1.40,.848,.302)*(.92+.26*fibers):color*.844;
          }
        }
      } else {
        // Two scales of vascular mottling. Keep high-frequency detail in local space.
        vec3 c=local*vec3(1.15,.9,1.1);
        float m=noise3(c*109.);
        float m2=noise3(c*446.);
        float m3=noise3(c*1180.);
        float grain=noise3(c*3550.);
        float fibers=noise3(vec3(c.x-.6*c.y,c.y+.55*c.x,c.z)*vec3(450.,73.,270.)+m);
        float wet=kind==5?1.:.5;
        color*=.64+.28*m+.16*m2+.15*fibers+.088*m3;
        if(kind==5){
          float fine=noise3(1850.*c+vec3(m3*2.,m*10.,m2*4.));
          color+=vec3(.075,.052,.025)*(smoothstep(.60,.86,fine)-.2);
          color*=mix(vec3(.96,.8,.72),vec3(1.04,1.16,1.12),smoothstep(.2,.8,m));
        }
        color+=vec3(.045,.03,.025)*(m2-.5);
        N=microNormal(N,wet*(.00024*m+.000097*m2+.000063*m3+.000021*grain+.000085*fibers));
        gloss=.088+.094*m2+.080*(1.-wet);
        spec=.018*wet;
      }
      if(cutting&&kind!=0&&kind!=14&&kind!=13&&kind!=3&&kind!=-1&&!neural&&!abdominal&&!digestive&&!(kind==5&&(organ==${organs.heart}||organ==${organs.valves}))) {
        vec3 grain=local*(kind>=7?44200.:1880.);
        float tissue=.65*noise3(grain)+.35*noise3(grain*.22);
        if(kind>=7)color*=.97+.18*tissue;
        else color=mix(color,color*vec3(1.75,1.46,1.33),.25+tissue*.65);
        if(kind==2){
          // The boundaries come from the actual triangle intersections.
          // Thickness and trabecular texture are illustrative.
          float inner=4.*texture(sectionEdges,weave.xy).r;
          vec3 mm=local*1000.;
          float broad=noise3(mm*.108);
          float mottling=noise3(mm*.32+.48*broad);
          vec3 p=mm*vec3(.64,.51,.69);
          p+=.94*vec3(mottling,noise3(p*.41),noise3(p*.34+.27*mottling));
          float plate=noise3(p*1.25);
          float filament=noise3(p*2.76+.5*plate);
          float gaps=abs(.67*plate+.23*filament+.1*tissue-.5);
          float branches=.55*filament+.27*plate+.18*tissue;
          float strands=1.-smoothstep(.018,.094,abs(branches-.479));
          float core=1.-smoothstep(.012,.106,gaps);
          float strut=mix(.76*core,max(core,.83*strands),smoothstep(.19,.7,mottling));
          float pores=smoothstep(.13,.41,gaps);
          float margin=.5+.73*broad+.37*mottling+.12*plate;
          float interior=smoothstep(margin-.15,margin+.16,inner);
          float veil=.49*tissue+.26*mottling+.25*broad;
          vec3 marrow=mix(vec3(.39,.125,.069),vec3(1.06,.764,.493),veil);
          marrow+=vec3(.126,.149,.115)*(filament-.48);
          marrow*=1.-.41*pores;
          vec3 sponge=mix(marrow,vec3(1.09,.893,.695),strut*(.44+.36*veil));
          vec3 cortex=vec3(1.13,.966,.757)*(.82+.36*tissue);
          cortex*=1.-.106*smoothstep(.09,.45,abs(inner-margin+.4));
          if(finish==0){
            sponge*=.81+.19*smoothstep(.0,1.3,inner-margin);
            color=mix(cortex,sponge,interior);
            tissue=mix(.48*tissue,.77*strut+.23*tissue,interior);
          }else if(finish==1){
            color=mix(vec3(1.,.98,.923),vec3(.979,.836,.594),smoothstep(.04,.94,inner));
            tissue*=.24;
          }else if(finish==3){
            ${kind === 2 ? discInterior : ''}
          }
        }
        if(kind==5) color=mix(color,vec3(.96,.76,.50),.18*tissue);
        N=microNormal(normalize(normal),(kind>=7?.000003:kind==2?.000129:.000048)*tissue);
        gloss=finish==3?.279:.54;
        spec=finish==3?.018:.006;
      }
      float nl=dot(N,key),nf=dot(N,fill),nb=dot(N,back);
      vec2 illumination=visibility(nl);
      float vis=illumination.x;
      float keyDiffuse=pow(max(0.,(nl+wrap)/(1.+wrap)),1.45)*mix(.17,1.,vis);
      vec3 base=pow(max(vec3(.007),color),vec3(2.2));
      vec3 lights=vec3(1.,.89,.81)*1.50*keyDiffuse
        +vec3(.6,.77,1.)*.28*max(nf,0.)+vec3(.35,.80,1.)*.48*max(nb,0.);
      float diffuseAO=pow(.24+.76*clamp(ao,0.,1.),1.45);
      if(kind==13){
        diffuseAO=mix(diffuseAO,1.,.62);
        if(finish==11)lights+=vec3(.26,.235,.22);
        if(finish==10)lights=mix(vec3(.838,.702,.638),lights,.358);
        if(cutting)lights+=vec3(.185,.194,.225);
      }
      if(digestive&&!cutting&&!gl_FrontFacing&&finish<=27){
        // Reflected warm light from the surrounding mucosal surface.
        lights+=vec3(.38,.32,.245)*(.322+.678*ndv);
      }
      if(kind==2&&finish==1)diffuseAO=mix(diffuseAO,1.,exposed?.76:.30);
      if(kind==2&&finish==0&&exposed)diffuseAO=mix(diffuseAO,1.,.55);
      if(exposed && kind>=7)diffuseAO=mix(diffuseAO,1.,.51);
      if(digestive)diffuseAO=mix(diffuseAO,1.,exposed?.47:finish==29||finish==30?.4:.146);
      if(neuralColors&&kind==6&&!cutting){
        diffuseAO=mix(diffuseAO,1.,organ==${organs.brain}?.24:.58);
        lights+=vec3(.135,.159,.177);
      }
      if(abdominalView==1&&organ==${organs.liver})diffuseAO=mix(diffuseAO,1.,.773);
      vec3 indirect=base*(.071+.048*N.y+.062*ndv);
      vec3 linear=(base*lights+indirect)*diffuseAO;
      if(kind==0||kind==3||kind==4||kind==5||kind==6||kind==7||kind>9){
        float scatter=(1.-smoothstep(-.4,.75,nl))*smoothstep(-.95,.0,nl)*diffuseAO;
        vec3 transmittance=kind==6?vec3(.166,.075,.046):vec3(.193,.051,.028);
        linear+=base*transmittance*(scatter+1.2*illumination.y*diffuseAO);
        linear+=vec3(.033,.006,.003)*illumination.y*diffuseAO;
      }
      linear+=vec3(1.,.88,.76)*spec*specular(N,V,key,gloss)*ao*vis;
      linear+=vec3(1.,.96,.9)*spec*.52*specular(N,V,normalize(.1*up+.9*front-.27*right),gloss*.67)*ao;
      linear+=vec3(.83,.92,1.)*spec*.55*specular(N,V,fill,gloss*1.28)*ao;
      linear+=vec3(.52,.78,1.)*(spec*2.35*specular(N,V,back,.24)+rim*.094)*smoothstep(-.3,.6,nb)*ao;
      linear+=vec3(1.,.40,.15)*rim*max(nl,0.)*.08;
      if(neuralColors&&organ==${organs.ventricles}&&!cutting){
        vec3 R=reflect(-V,N);
        vec3 pane=vec3(dot(R,right),dot(R,up),dot(R,front));
        float line=exp(-pow(7.*abs(pane.x-.414),2.)-pow(2.41*abs(pane.y-.153),4.));
        linear+=vec3(.53,.886,1.)*(.16*rim+.147*line*smoothstep(-.63,.65,pane.z));
      }
      // A broad warm window and cool strip reflected in the thin film
      // covering the endocardium and leaflets. Keep cut faces matte.
      if(!cutting&&kind==5&&(organ==${organs.heart}||organ==${organs.valves})){
        vec3 R=reflect(-V,N);
        vec3 pane=vec3(dot(R,right),dot(R,up),dot(R,front));
        float windowLight=exp(-pow(4.8*abs(pane.x+.547),4.)-pow(3.2*abs(pane.y-.247),4.));
        float strip=exp(-pow(11.3*abs(pane.x-.543),2.)-pow(2.12*abs(pane.y+.073),4.));
        float film=organ==${organs.valves}?.136:.062+.043*weave.y;
        float fresnel=.57+.86*rim;
        linear+=(vec3(1.,.878,.73)*windowLight+vec3(.744,.88,1.)*strip)*
          film*fresnel*diffuseAO*smoothstep(-.32,.71,pane.z);
        if(organ==${organs.valves}){
          // Warm light from the muscle behind the thinner curtain.
          linear+=vec3(.055,.029,.016)*(.27+.73*max(-nl,0.))*diffuseAO;
        }
      }
      if(!cutting && kind==2 && finish==1){
        vec3 R=reflect(-V,N);
        float crown=1.-smoothstep(.88,1.07,weave.x);
        vec2 pane=vec2(dot(R,right),dot(R,up));
        float reflection=exp(-pow(10.*abs(pane.x+.465),2.)-pow(2.44*abs(pane.y-.3),4.));
        reflection+=.46*exp(-pow(14.*abs(pane.x-.629),2.)-pow(2.82*abs(pane.y-.25),4.));
        linear+=vec3(.96,.99,1.)*.133*reflection*crown*diffuseAO*smoothstep(0.,.62,dot(R,front));
        linear+=vec3(.17,.179,.201)*(.52+rim)*crown*(1.-smoothstep(.0,.49,weave.x))*diffuseAO;
      }
      if(!cutting && (kind==0||kind==4||kind==5||kind==6)){
        // Two soft studio strips in the clear upper layer.
        vec3 R=reflect(-V,N);
        float strip=exp(-pow(abs(dot(R,front)-.44)*4.3,2.)-pow(abs(dot(R,right)+.72)*7.1,2.));
        float sheen=pow(clamp(dot(R,normalize(.26*right+.48*front+.8*up)),0.,1.),13.);
        linear+=vec3(1.,.86,.75)*(.045*strip+.026*sheen)*ao;
      }
      if(route!=0){
        vec3 highlight=route>0?vec3(1.,.155,.056):vec3(.025,.478,1.);
        float diffuse=.17+.89*keyDiffuse+.24*max(0.,nf);
        float reflection=specular(N,V,key,.245)+specular(N,V,fill,.31)*.5;
        float relief=clamp(length(color)/max(.01,length(tint)),.45,1.33);
        linear=highlight*(diffuse*relief*(.4+.6*diffuseAO)+.37*rim)+vec3(.024*reflection)+.23*rim;
      }
      if(kind==4&&outerLayer>0.&&route==0&&gl_FrontFacing){
        linear=underSkin(linear,nl,rim);
      }
      if(hovered==id)linear+=vec3(.10,.80,.63)*(.065+.35*rim);
      if(route==0 && (activePart || emphasis>0.)) linear+=vec3(.11,.73,.64)*(.03+.49*rim)*(activePart?1.:emphasis);
      if(emphasis>0.)linear+=vec3(.085,.036,.011)+.24*base;
      if(kind==13&&!assembledEye&&!cutting&&(finish==12||finish==15)){
        vec3 R=reflect(-V,N);
        // An isolated anterior surface reflects the studio and transmits
        // a cool backdrop. The highlights turn with the actual local normal.
        vec3 T=refract(-V,N,finish==12?.706:.728);
        float fresnel=pow(1.-clamp(dot(N,V),0.,1.),3.2);
        float fold=dot(T,normalize(.4*right-.75*front-.6*up));
        vec2 reflection=vec2(dot(R,right),dot(R,up));
        float wall=dot(R,front);
        float skylight=pow(max(0.,dot(R,normalize(.64*up-.24*right+.61*front))),14.);
        float horizon=exp(-abs(dot(R,normalize(.75*up+.286*right+.43*front)))*7.);
        float panel=(1.-smoothstep(.012,.081,length(max(abs(reflection-vec2(-.34,.57))-vec2(.22,.040),0.))))*smoothstep(.19,.76,wall);
        float panel2=exp(-abs(reflection.x-.83)*32.)*smoothstep(-.33,.01,reflection.y)*(1.-smoothstep(.1,.59,reflection.y));
        float focus=exp(-32.*abs(fold-.83));
        vec3 glass=mix(vec3(.017,.061,.096),vec3(.072,.234,.321),.5+.5*dot(T,up));
        glass+=vec3(.31,.58,.614)*(.272*focus+.246*horizon+.528*skylight+.052*panel2);
        glass+=vec3(.71,.921,1.)*(.838*panel+.334*panel2+1.68*fresnel);
        linear=glass+linear*(finish==15?.398:.56);
      }
      if(kind==13&&finish==12&&assembledEye)linear*=.078;
      if(kind==4)linear=ringIllumination(linear);
      bool lumen=kind==4 && !gl_FrontFacing;
      if(lumen)linear=linear*.237+base*vec3(.116,.092,.088);
      float contour=kind==4?.00083:kind>=7&&kind<=13?.000004:.0001;
      float edge=cutting?0.:1.-smoothstep(0.,max(contour,fwidth(planeDist)*1.6),planeDist);
      // Wall caps already include their own distance-to-edge texture.
      // A second silhouette on the receding wall breaks up at AV seams.
      if(kind==5&&(organ==${organs.heart}||organ==${organs.valves}))edge=0.;
      linear=mix(linear,kind==4?vec3(.98,.7,.55):vec3(.9,.55,.28),edge*(kind==0||kind==14||neural||abdominal||digestive?.243:kind>=7&&kind<=12?.205:1.));
      vec3 mapped=linear/(.98+.59*linear);
      frag=vec4(pow(mapped,vec3(.454545)),alpha);
    }
  `;

  // The geometry is stored inline. All integer positions, baked light values
  // and oriented faces survive packing. No fetch or asynchronous decoder.
  function decodeBytes(encoded) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
    const raw = atob(encoded);
    const source = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) source[i] = raw.charCodeAt(i);
    return source;
  }
  function geometryReader(encoded, offset = 0, bytes = null) {
    // Decode just this batch, including the partial base64 triples at its
    // ends. The compact whole-body motion stream uses a single reader.
    // A hosted studio may fetch the mesh bytes separately. The local
    // and exported documents keep the identical base64 geometry inline.
    const binary = typeof encoded !== 'string';
    const skip = binary ? 0 : offset % 3;
    if (!binary && bytes !== null)
      encoded = encoded.slice(Math.floor(offset / 3) * 4, Math.ceil((offset + bytes) / 3) * 4);
    const source = binary ? encoded.read(offset, bytes) : decodeBytes(encoded);
    let cursor = skip;
    const stop = bytes === null ? source.length : skip + bytes;
    if (stop > source.length) throw Error('Truncated atlas batch');
    function delta() {
      let value = source[cursor++];
      if (value >= 128) {
        value = (value & 127) | (source[cursor++] << 7);
        if (value >= 16384) value = (value & 16383) | (source[cursor++] << 14);
        if (value >= 2097152) value = (value & 2097151) | (source[cursor++] << 21);
      }
      return (value >>> 1) ^ -(value & 1);
    }
    function unpack(part, xyz, uv, indices, baseN = part.n, baseM = part.m) {
      const limit = part.vertex + baseN;
      let x = 0,
        y = 0,
        z = 0;
      for (let i = part.vertex; i < limit; i++) {
        x += delta();
        y += delta();
        z += delta();
        xyz[3 * i] = x;
        xyz[3 * i + 1] = y;
        xyz[3 * i + 2] = z;
        uv[2 * i] = part.id;
        uv[2 * i + 1] = source[cursor++] / 255;
      }
      // The order of first use determines vertex IDs. Zero introduces a new
      // vertex. Other codes are backwards distances with one/two-byte escapes.
      let next = part.vertex;
      const read = (code) => {
        if (!code) return next++;
        const distance =
          code < 14 ? code : code === 14 ? source[cursor++] : source[cursor++] | (source[cursor++] << 8);
        return next - distance;
      };
      for (let i = part.start; i < part.start + baseM * 3; i += 3) {
        const byte = source[cursor++];
        if (byte < 240) {
          // Reverse a shared edge of one of the last five triangles.
          const edge = i - (byte >> 4) - 1;
          indices[i] = indices[edge % 3 === 2 ? edge - 2 : edge + 1];
          indices[i + 1] = indices[edge];
          indices[i + 2] = read(byte & 15);
        } else {
          const pair = source[cursor++];
          indices[i] = read(byte & 15);
          indices[i + 1] = read(pair & 15);
          indices[i + 2] = read(pair >> 4);
        }
      }
      if (next !== limit) throw Error('Unexpected vertex count for ' + part.key);
      const end = part.vertex + part.n;
      for (let faces = baseM; faces < part.m; faces *= 4) {
        if (!faces || faces * 4 > part.m) throw Error('Invalid refinement for ' + part.key);
        const shared = new Map();
        function midpoint(a, b) {
          const key = Math.min(a, b) * end + Math.max(a, b);
          const known = shared.get(key);
          if (known !== undefined) return known;
          const at = next++;
          shared.set(key, at);
          // Match pack_edge in tools/atlas/build_atlas.py. The common
          // corrections are three base-six digits biased by two.
          const code = source[cursor++];
          const small = code < 216;
          const dx = small ? Math.floor(code / 36) - 2 : code === 255 ? delta() : code - 235;
          const dy = small ? (Math.floor(code / 6) % 6) - 2 : delta();
          const dz = small ? (code % 6) - 2 : delta();
          xyz[3 * at] = ((xyz[3 * a] + xyz[3 * b]) >> 1) + dx;
          xyz[3 * at + 1] = ((xyz[3 * a + 1] + xyz[3 * b + 1]) >> 1) + dy;
          xyz[3 * at + 2] = ((xyz[3 * a + 2] + xyz[3 * b + 2]) >> 1) + dz;
          uv[2 * at] = part.id;
          uv[2 * at + 1] = source[cursor++] / 255;
          return at;
        }
        const step = 3 * faces;
        for (let i = part.start; i < part.start + step; i += 3) {
          const a = indices[i],
            b = indices[i + 1],
            c = indices[i + 2];
          const u = midpoint(a, b),
            w = midpoint(b, c),
            t = midpoint(c, a);
          indices[i + 1] = u;
          indices[i + 2] = t;
          let j = i + step;
          indices[j] = u;
          indices[j + 1] = b;
          indices[j + 2] = w;
          j += step;
          indices[j] = t;
          indices[j + 1] = w;
          indices[j + 2] = c;
          j += step;
          indices[j] = u;
          indices[j + 1] = w;
          indices[j + 2] = t;
        }
      }
      if (next !== end) throw Error('Unexpected shared edge count for ' + part.key);
    }
    function counterpart(part, parent, units, prior, xyz, uv, indices) {
      if (
        !parent ||
        parent.group !== part.group ||
        parent.n !== part.n ||
        parent.m !== part.m ||
        parent.id >= part.id
      )
        throw Error('Invalid atlas pair for ' + part.key);
      const offset = part.vertex - parent.vertex;
      // Geometry alone is predictable. Each side has its own positions,
      // illumination and picking ID. Restore the original opposite winding.
      for (let i = part.vertex; i < part.vertex + part.n; i++) {
        const j = 3 * (i - offset),
          k = i * 3;
        xyz[k] = Math.floor(((1024 * prior - xyz[j]) * units + prior / 2) / prior);
        xyz[k + 1] = Math.floor((xyz[j + 1] * units + prior / 2) / prior);
        xyz[k + 2] = Math.floor((xyz[j + 2] * units + prior / 2) / prior);
        uv[i * 2] = part.id;
        uv[i * 2 + 1] = source[cursor++] / 255;
      }
      const end = 3 * (part.vertex + part.n);
      for (let i = part.vertex * 3; i < end; ) {
        const count = delta();
        if (count < 0 || i + count > end) throw Error('Invalid atlas offset for ' + part.key);
        i += count;
        if (i < end) xyz[i++] += delta();
      }
      for (let i = 0; i < part.m * 3; i += 3) {
        const k = part.start + i,
          j = parent.start + i;
        indices[k] = offset + indices[j];
        indices[k + 1] = offset + indices[j + 2];
        indices[k + 2] = offset + indices[j + 1];
      }
    }
    return { unpack, counterpart, complete: () => cursor === stop };
  }
  function decodeAtlas(moving = false, paged = false) {
    return decodeGeometry(REF_INDEX, moving ? MOTION_DATA : REF_DATA, 1, moving ? MOTION_PARTS : null, paged);
  }
  // Small multi-organ studies can use exactly the reference triangles without
  // allocating the entire digestive and vascular atlas. A compact hosted stream
  // is the selected records concatenated in original manifest order. Each
  // independent record can also supply a subsequent paired record via
  // the caller's temporary, local map. Never retain it after assembly.
  function studySurfaces(keys, packed = null, shared = null) {
    const wanted = new Set(keys);
    if (!wanted.size || wanted.size !== keys.length) throw Error('Invalid study part list');
    const records = [];
    let sourceOffset = 0,
      size = 0;
    for (const [i, row] of REF_INDEX.entries()) {
      if (wanted.has(row[0])) {
        if (row[12] !== undefined && !shared?.has(REF_INDEX[row[12]][0])) throw Error('Paired reference surface');
        records.push({ row, id: i + 1, sourceOffset, dest: size });
        size += row[8];
      }
      sourceOffset += row[8];
    }
    if (records.length !== keys.length) throw Error('Missing study surface');
    if (packed !== null && (!(packed instanceof Uint8Array) || packed.length !== size))
      throw Error('Study length mismatch');
    return records.map(({ row, id, sourceOffset, dest }) => {
      const length = row[8];
      let bytes;
      if (packed) bytes = packed.subarray(dest, dest + length);
      else if (typeof REF_DATA === 'string') {
        const start = Math.floor(sourceOffset / 3) * 4;
        const end = Math.ceil((sourceOffset + length) / 3) * 4;
        const skip = sourceOffset % 3;
        bytes = decodeBytes(REF_DATA.slice(start, end)).subarray(skip, skip + length);
      } else bytes = REF_DATA.read(sourceOffset, length);
      if (row[12] !== undefined) {
        // Restore the source's side-specific integer residuals, UVs
        // and winding with the same reader as the full atlas. Reuse the
        // original compressed parent from the other regional module.
        const parent = REF_INDEX[row[12]];
        const prior = shared.get(parent[0]);
        if (!(prior instanceof Uint8Array) || prior.length !== parent[8])
          throw Error('Missing study parent');
        const block = new Uint8Array(prior.length + bytes.length);
        block.set(prior);
        block.set(bytes, prior.length);
        const pair = row.slice();
        pair[12] = 0;
        const input = { byteLength: block.length, read: (i, n) => block.subarray(i, i + n) };
        const { groups, parts } = decodeGeometry([parent, pair], input, id - 1);
        const part = parts[1], g = groups.get(part.group).geometry;
        const indices = g.indices.slice(part.start);
        for (let i = 0; i < indices.length; i++) indices[i] -= part.vertex;
        return {
          ...part, start: 0, vertex: 0,
          geometry: {
            positions: g.positions.slice(3 * part.vertex),
            normals: g.normals.slice(3 * part.vertex),
            uvs: g.uvs.slice(2 * part.vertex),
            indices,
          },
        };
      }
      shared?.set(row[0], bytes);
      const input = { byteLength: bytes.byteLength, read: (i, n) => bytes.subarray(i, i + n) };
      const { groups, parts } = decodeGeometry([row], input, id);
      const part = parts[0];
      return { ...part, geometry: groups.get(part.group).geometry };
    });
  }
  // The overview LOD retains the same element IDs. It also has a fitted
  // breathing envelope, separate from the original dedicated lung study.
  function decodeWorld() {
    const { sizes, packed } = studio.WorldData;
    const manifest = REF_INDEX.concat(LUNG_INDEX.slice(0, 5));
    if (sizes.length !== manifest.length) throw Error('State mesh index mismatch');
    return decodeGeometry(manifest, packed, 1, sizes);
  }
  // A single connected display shell, so normals cross the OBJs' trim
  // planes. The study assigns face ranges back to their original part IDs.
  function decodeArch() {
    const {size, packed} = studio.ArchMesh;
    const manifest = [['arch', 'Aorta', '', 'aortic', ...size.slice(0, 2), '', size[2]]];
    return decodeGeometry(manifest, packed, 1).groups.get('aortic').geometry;
  }
  // Independent micrometre frame, unrelated to the atlas world transform.
  function decodeGlomerulus() {
    const { meta, packed } = studio.GlomerularCast;
    const { vertices: n, triangles: m } = meta.surface;
    const positions = new Float32Array(3 * n);
    const uv = new Float32Array(2 * n);
    const indices = new Uint32Array(3 * m);
    const stream = decodeBytes(packed);
    const extra = stream.subarray(stream.length - 2 * n);
    const reader = geometryReader({ read: () => stream.subarray(0, stream.length - extra.length) });
    reader.unpack({ key: 'glomerular-cast', id: 1, start: 0, vertex: 0, n, m }, positions, uv, indices);
    if (!reader.complete()) throw Error('Glomerular cast length');
    for (let j = 0; j < positions.length; j++) positions[j] /= meta.units;
    return { positions, normals: MathLib.computeSmoothNormals(positions, indices), indices, uv, extra };
  }
  // Native-resolution urinary surfaces use the atlas concept map but
  // load independently of the on-demand full-body artwork.
  function decodeUrinary() {
    const { summary, packed } = studio.UrinaryData;
    const byId = new Map(REF_INDEX.map((row) => [row[0], row]));
    const records = summary.map(([key]) => byId.get(key));
    return decodeGeometry(records, packed, 1, summary.map((row) => row.slice(1)));
  }
  function decodeGeometry(manifest, encoded, firstId, variants = null, paged = false) {
    const indexed = !variants && manifest[0]?.[8] !== undefined;
    const stream = indexed ? null : geometryReader(encoded);
    const groups = new Map(),
      parts = [];
    for (let i = 0; i < manifest.length; i++) {
      const [key, name, fma, group, fullN, fullM, ko] = manifest[i];
      const [n, m] = variants ? variants[i] : [fullN, fullM];
      if (m === 0) continue;
      if (!groups.has(group)) groups.set(group, { group, parts: [], count: 0, triangles: 0 });
      const batch = groups.get(group);
      const part = {
        key,
        name,
        fma,
        ko,
        group,
        n,
        m,
        id: firstId + i,
        start: batch.triangles * 3,
        vertex: batch.count,
      };
      batch.count += n;
      batch.triangles += m;
      parts.push(part);
      batch.parts.push(part);
    }
    function loadBatch(batch, reader) {
      const v = new Float32Array(batch.count * 3),
        uv = new Float32Array(batch.count * 2);
      const indices = new Uint32Array(batch.triangles * 3);
      // Retain the integer triplets until the whole batch is decoded.
      // The float positions reuse the same buffer in the final pass.
      const xyz = new Int32Array(v.buffer);
      for (const part of batch.parts) {
        const row = manifest[part.id - firstId];
        if (variants) reader.unpack(part, xyz, uv, indices);
        else if (row[12] !== undefined) {
          const parent = row[12];
          reader.counterpart(
            part,
            batch.parts[parent + firstId - batch.parts[0].id],
            row[7],
            manifest[parent][7],
            xyz,
            uv,
            indices,
          );
        } else reader.unpack(part, xyz, uv, indices, row[10], row[11]);
      }
      for (const part of batch.parts) {
        const index = part.id - firstId;
        const units = (variants ? variants[index][2] : manifest[index][7]) || 32;
        const start = 3 * part.vertex,
          end = start + part.n * 3;
        for (let i = start; i < end; i += 3) {
          v[i] = (xyz[i] - 512 * units) / (1000 * units);
          v[i + 1] = (xyz[i + 1] - 100 * units) / (1000 * units);
          v[i + 2] = (xyz[i + 2] - 512 * units) / (1000 * units);
        }
        if (!indexed) part.bounds = MathLib.computeBounds(v.subarray(start, end));
      }
      if (indexed && !reader.complete()) throw Error('Reference mesh size mismatch in ' + batch.group);
      return { positions: v, uvs: uv, indices, normals: MathLib.computeSmoothNormals(v, indices) };
    }
    function lazy(batch, start, bytes) {
      Object.defineProperty(batch, 'geometry', {
        configurable: true,
        enumerable: true,
        get() {
          const data = loadBatch(batch, geometryReader(encoded, start, bytes));
          Object.defineProperty(batch, 'geometry', { value: data, enumerable: true });
          return data;
        },
      });
    }
    // Keep one logical group for search, framing and bookmarks. Give the
    // renderer smaller contiguous runs so opening a single muscle does not
    // decode and upload the rest of the body. Never split a predicted pair.
    function partition(batch, start) {
      const pages = [];
      let page,
        bytes = 0;
      for (const p of batch.parts) {
        const row = manifest[p.id - firstId];
        if (!page || (row[12] === undefined && page.triangles + p.m > 48000)) {
          if (page) lazy(page, start, bytes);
          start += bytes;
          bytes = 0;
          page = { group: batch.group, count: 0, triangles: 0, parts: [] };
          pages.push(page);
        }
        if (row[12] !== undefined && row[12] + firstId < page.parts[0].id)
          throw Error('Split atlas pair ' + p.key);
        page.parts.push({ ...p, vertex: page.count, start: 3 * page.triangles });
        page.count += p.n;
        page.triangles += p.m;
        bytes += row[8];
      }
      lazy(page, start, bytes);
      batch.pages = pages;
    }
    // Expose every name and bound immediately. Camera presets, FMA search
    // and frustum rejection do not need to allocate the high-resolution mesh.
    let offset = 0;
    for (const batch of groups.values()) {
      if (!indexed) {
        batch.geometry = loadBatch(batch, stream);
        continue;
      }
      const start = offset;
      for (const p of batch.parts) {
        const row = manifest[p.id - firstId],
          divisor = row[7] * 1000,
          box = row[9];
        offset += row[8];
        p.bounds = MathLib.computeBounds(box.slice(0, 6).map((x) => Math.fround(x / divisor)));
        p.bounds.radius = Math.sqrt(box[6]);
      }
      lazy(batch, start, offset - start);
      if (paged && ['muscle', 'arm bones', 'leg bones', 'arteries', 'veins'].includes(batch.group))
        partition(batch, start);
    }
    const size =
      typeof encoded !== 'string'
        ? encoded.byteLength
        : (encoded.length / 4) * 3 - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0);
    if (indexed ? offset !== size : !stream.complete()) throw Error('Reference mesh size mismatch.');
    return { groups, parts };
  }
  // The arch and ascending aorta meet at a common trim plane in release 4.
  // Near their junction interpolate lighting from the two neighboring walls.
  // Keep original triangles, IDs and coordinates for inspection and sections.
  function aorticSurface(batch) {
    const { positions, indices } = batch.geometry;
    const normals = batch.geometry.normals.slice();
    const uvs = batch.geometry.uvs.slice();
    const seam = [],
      walls = [],
      height = 1.3600112;
    for (const part of batch.parts) {
      if (!['FJ3411', 'FJ3413'].includes(part.key)) continue;
      for (let i = part.vertex; i < part.vertex + part.n; i++) {
        if (positions[i * 3 + 2] < 0.015) continue;
        const dy = Math.abs(positions[i * 3 + 1] - height);
        if (dy < 0.0038) seam.push(i);
        if (dy > 0.0026 && dy < 0.0095 && Math.abs(normals[i * 3 + 1]) < 0.8) walls.push(i);
      }
    }
    for (const i of seam) {
      const at = 3 * i;
      let sum = 0,
        nx = 0,
        ny = 0,
        nz = 0,
        luminance = 0;
      for (const j of walls) {
        const near = 3 * j;
        const dx = positions[at] - positions[near],
          dy = positions[at + 1] - positions[near + 1],
          dz = positions[at + 2] - positions[near + 2];
        const weight = Math.exp(-(dx * dx + 0.45 * dy * dy + dz * dz) / 0.000017);
        nx += normals[near] * weight;
        ny += normals[near + 1] * weight;
        nz += normals[near + 2] * weight;
        luminance += uvs[j * 2 + 1] * weight;
        sum += weight;
      }
      if (sum < 0.001) continue;
      const f = 1 - MathLib.smoothstep(0.00125, 0.0038, Math.abs(positions[at + 1] - height));
      const length = Math.hypot(nx, ny, nz) || 1;
      normals[at] = MathLib.lerp(normals[at], nx / length, f);
      normals[at + 1] = MathLib.lerp(normals[at + 1], ny / length, f);
      normals[at + 2] = MathLib.lerp(normals[at + 2], nz / length, f);
      uvs[2 * i + 1] = MathLib.lerp(uvs[2 * i + 1], luminance / sum, f);
    }
    return { positions, indices, normals, uvs };
  }
  // Keep segmentation in the index buffer, but reconstruct the outer surface
  // lighting from nearby exposed vertices across artificial segment boundaries.
  function liverSurface({ geometry }) {
    const { positions: p, indices, normals: n, uvs: uv } = geometry;
    const normals = n.slice(),
      uvs = uv.slice();
    const grid = new Map(),
      range = 0.0078;
    const cell = (axis, i) => Math.floor(p[i * 3 + axis] / range);
    const hash = (x, y, z) => x + y * 256 + z * 65536;
    for (let i = 0; i < uv.length / 2; i++) {
      if (uv[2 * i + 1] < 0.76) continue;
      const k = hash(cell(0, i), cell(1, i), cell(2, i));
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    }
    for (let i = 0; i < uv.length / 2; i++) {
      if (uv[2 * i + 1] > 0.985) continue;
      const a = 3 * i;
      const x = cell(0, i),
        y = cell(1, i),
        z = cell(2, i);
      let nx = 0,
        ny = 0,
        nz = 0,
        light = 0,
        sum = 0,
        other = 0;
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const points = grid.get(hash(x + dx, y + dy, z + dz));
            if (!points) continue;
            for (const j of points) {
              const b = 3 * j;
              const r = (p[a] - p[b]) ** 2 + (p[a + 1] - p[b + 1]) ** 2 + (p[a + 2] - p[b + 2]) ** 2;
              if (r > range * range) continue;
              const weight = (1 - r / (range * range)) ** 2 * uv[2 * j + 1];
              nx += n[b] * weight;
              ny += n[b + 1] * weight;
              nz += n[b + 2] * weight;
              light += uv[2 * j + 1] * weight;
              if (uv[2 * j] !== uv[2 * i]) other += weight;
              sum += weight;
            }
          }
      if (!other) continue;
      const length = Math.hypot(nx, ny, nz);
      if (length < sum * 0.8) continue;
      const f = MathLib.smoothstep(0.02, 0.25, other) * MathLib.smoothstep(0.45, 1.95, sum);
      normals[a] = MathLib.lerp(n[a], nx / length, f);
      normals[a + 1] = MathLib.lerp(n[a + 1], ny / length, f);
      normals[a + 2] = MathLib.lerp(n[a + 2], nz / length, f);
      uvs[2 * i + 1] = MathLib.lerp(uv[2 * i + 1], light / sum, f);
    }
    return { positions: p, indices, normals, uvs };
  }
  // The displayed or exported view may be off-center. For any point on
  // a visible ray, distance to a plane in front of the eye divided by w
  // increases with depth. Its upper bound is the longest corner ray.
  function nearSectionScale(view, camera, plane) {
    function extent(row) {
      const a = view[row],
        b = view[row + 4],
        c = view[row + 8];
      const offset = a * view[3] + b * view[7] + c * view[11];
      const scale = Math.hypot(a - offset * view[3], b - offset * view[7], c - offset * view[11]);
      return (1 + Math.abs(offset)) / scale;
    }
    const reach = Math.hypot(1, extent(0), extent(1));
    const [a, b, c, d] = plane,
      [x, y, z] = camera.getEyePosition();
    const limit = reach * Math.hypot(a, b, c);
    // If a corner of the usual near rectangle crosses this plane, keep
    // the original projection and do the clipping in the fragment shader.
    // Match the near-distance floor in Mat4.perspective at macro scale.
    return a * x + b * y + c * z + d < -Math.max(camera.near, 0.0001) * limit ? 1.5 / limit : 0;
  }

  // Reject a box only if its furthest point lies outside one of the
  // homogeneous clip planes. A tap uses a small rectangle around the
  // exact sample. The visibility map and print paths supply their own
  // projection, including any crop, insets and partially sampled edge.
  function clipTest(view, tap, width, height) {
    const single = tap && !tap.map;
    const x = single ? Math.floor(tap.x * width) : 0;
    const y = single ? Math.floor(tap.y * height) : 0;
    const left = single ? (2 * (x - 2)) / width - 1 : -1;
    const right = single ? (2 * (x + 3)) / width - 1 : 1;
    const bottom = single ? 1 - (2 * (y + 3)) / height : -1;
    const top = single ? 1 - (2 * (y - 2)) / height : 1;
    function plane(axis, side, offset) {
      return [0, 4, 8, 12].map((i) => side * view[i + axis] + offset * view[i + 3]);
    }
    const planes = [
      plane(0, 1, -left),
      plane(0, -1, right),
      plane(1, 1, -bottom),
      plane(1, -1, top),
      plane(2, 1, 1),
      plane(2, -1, 1),
    ];
    return ({ bounds: { min, max } }) => {
      for (const p of planes) {
        const d =
          p[0] * (p[0] < 0 ? min[0] : max[0]) +
          p[1] * (p[1] < 0 ? min[1] : max[1]) +
          p[2] * (p[2] < 0 ? min[2] : max[2]) +
          p[3];
        if (d < -0.00001) return false;
      }
      return true;
    };
  }
  // Keep moving, exploded and individually selected objects on their
  // original paths. The large static batches dominate vessel close-ups.
  function onScreen(batch, members, test) {
    if (members || !(batch.kind === 4 || batch.kind === 3 || batch.kind === 2 || batch.kind === 6)) return members;
    const visible = batch.parts.filter(test);
    return visible.length === batch.parts.length ? null : visible;
  }
  function eachRange(batch, members, draw) {
    if (!members) {
      draw(0, batch.triangles);
      return;
    }
    let start = 0,
      count = 0;
    for (const part of members) {
      if (count && part.start !== start + count * 3) {
        draw(start, count);
        count = 0;
      }
      if (!count) start = part.start;
      count += part.m;
    }
    if (count) draw(start, count);
  }
  // Pages have local index ranges and the original picking IDs. The same
  // list drives light, color, selection, export and the Canvas2D fallback.
  function drawPages(batches) {
    const draws = [];
    for (const command of batches) {
      const { batch, members } = command;
      if (!batch.pages) {
        draws.push(command);
        continue;
      }
      const ids = members && new Set(members.map((p) => p.id));
      for (const page of batch.pages) {
        const subset = ids ? page.parts.filter((p) => ids.has(p.id)) : null;
        if (subset?.length === 0) continue;
        draws.push({ ...command, batch: page, members: subset });
      }
    }
    return draws;
  }
  function referenceRenderer(renderer) {
    const { groups, parts } = decodeAtlas(false, true);
    const reduced = decodeAtlas(true).groups;
    layoutLiver(groups, reduced);
    layoutOptics(groups);
    layoutOptics(reduced);
    const gl = renderer.gl;
    const byKey = new Map(parts.map((part) => [part.key, part]));
    const lungs = pulmonaryStudy();
    for (const p of lungs.parts) byKey.set(p.key, p);
    const skinId = parts.length + lungs.parts.length + 1;
    const tissue = skinCatalog(skinId);
    const renal = renalAtlas(skinId + tissue.size);
    for (const p of renal.parts) byKey.set(p.key, p);
    const allParts = parts.concat(lungs.parts, [...tissue.values()], renal.parts);
    const microGroups = new Map();
    for (const p of tissue.values()) {
      byKey.set(p.key, p);
      microGroups.set(p.group, {
        group: p.key,
        parts: [p],
        get geometry() { return p.geometry; },
        get count() { return p.n; },
        get triangles() { return p.m; },
      });
      refGroups[p.key] = [
        p.layer,
        p.color,
        p.layer === 'blood'
          ? 8
          : p.key === 'skin-shaft'
            ? 9
            : { 'skin-subcutis': 10, 'skin-epidermis': 11, 'skin-dermis': 12 }[p.key] || 7,
      ];
    }
    const cardiac = [
      'heart',
      'coronary',
      'cardiac vein',
      'valves',
      'chamber',
      'aortic',
      'caval',
      'pulmonary',
      'pulmonary vein',
    ];
    const surfaces = [
      ...groups.values(),
      ...reduced.values(),
      ...lungs.groups.values(),
      ...lungs.motion.values(),
      ...renal.groups.values(),
      ...microGroups.values(),
    ];
    for (const batch of surfaces) {
      const [layer, hex, kind] = refGroups[batch.group];
      batch.color = hex.match(/[a-f0-9]{2}/gi).map((c) => parseInt(c, 16) / 255);
      batch.kind = kind;
      batch.layer = layer;
      if (batch.pages) for (const page of batch.pages) Object.assign(page, { color: batch.color, layer, kind });
    }
    function assembledEye(opt) {
      return !opt.only && !opt.trace && !opt.plane && opt.eyeSpread == null && !opt.uncoveredEye;
    }
    function visibleBatches(visible, opt, tap) {
      const segments = opt.flow?.keys.map((key) => byKey.get(key));
      const part = segments ? segments[0] : opt.only;
      const batches = [];
      for (const entry of visible.values()) {
        // The small communicating branches must not vanish during a turn.
        const g = entry.group;
        const branches =
          (opt.arterialView && g === 'cerebral arteries') ||
          (opt.abdominalView && (entry.kind === 4 || g === 'urinary' || g === 'bile'));
        const batch = branches ? groups.get(g) : entry;
        if (part && g !== part.group) continue;
        if (g === 'chamber' && opt.selected?.group !== 'chamber' && !segments && !opt.include) continue;
        let alpha = part ? 1 : opt.layers[batch.layer] || 0;
        if (opt.mask && !segments) alpha = opt.mask[g] ?? alpha;
        if (opt.onlyHeart && !cardiac.includes(g)) continue;
        if (assembledEye(opt)) {
          // Leave a clear optical path to the iris. A cornea seen in
          // section or isolated is opaque and can itself be picked.
          if (g === 'aqueous') continue;
          if (g === 'cornea') alpha = Math.min(alpha, 0.119);
        }
        if (alpha <= 0.006 || (tap && alpha < 0.13)) continue;
        if (g === 'skin' || g === 'hair') alpha = Math.min(alpha, 0.99);
        if (g === 'liver' && opt.abdominalView === 1 && !part) {
          const spread = opt.spread ?? 1;
          for (const p of batch.parts) {
            batches.push({ batch, alpha, shift: p.offset.map((v) => v * spread), members: [p] });
          }
          continue;
        }
        const offset = opt.spread && batch.parts[0]?.offset;
        const shift = offset ? offset.map((n) => n * opt.spread) : stationary;
        let members = segments || (part ? [part] : null);
        if (opt.include) {
          if (opt.guide && !tap && (g === 'digestive' || g === 'heart' || batch.kind === 6 || batch.kind === 14)) {
            // Translucent organ outlines give the named branches context.
            // The solid draw, shadow pass and hit map use the same subset.
            const context = batch.parts.filter(opt.guide);
            if (context.length) batches.push({ batch, alpha: 0.108, shift, members: context });
          }
          const selected = batch.parts.filter(opt.include);
          if (!selected.length) continue;
          if (opt.chamberCasts && g === 'chamber') {
            for (const p of selected)
              batches.push({ batch, alpha, shift, members: [p], cast: chamberColors[p.key] });
            continue;
          }
          if (opt.boneOffset) {
            // Draw contiguous ranges together within each rigid group.
            // Lighting, clipping and the ID buffer receive the same shift.
            const clusters = new Map();
            for (const p of selected) {
              const key = opt.boneOffset(p);
              if (!clusters.has(key)) clusters.set(key, []);
              clusters.get(key).push(p);
            }
            for (const [delta, group] of clusters) {
              const shift = delta.map((x) => x * opt.boneSpread);
              batches.push({ batch, alpha, shift, members: group });
            }
            continue;
          }
          if (opt.eyeSpread != null) {
            for (const p of selected) {
              const shift = p.frontShift.map((x) => x * opt.eyeSpread);
              batches.push({ batch, alpha, shift, members: [p] });
            }
            continue;
          }
          if (opt.trace) {
            // Keep the member at its true coordinates. Surrounding members
            // contribute context, never a label, hit, or opaque shadow.
            const target = selected.find((p) => p.key === opt.trace.key);
            if (target) batches.push({ batch, alpha, shift, members: [target] });
            if (!tap && selected.length > Number(!!target)) {
              const others = target ? selected.filter((p) => p !== target) : selected;
              batches.push({
                batch,
                alpha: 0.095,
                shift,
                members: others.length === batch.parts.length ? null : others,
              });
            }
            continue;
          }
          // Preserve a single draw when the study includes the full batch.
          members = selected.length === batch.parts.length ? null : selected;
        }
        batches.push({ batch, alpha, shift, members });
      }
      return { segments, part, batches: drawPages(batches) };
    }
    let detail,
      interactive,
      selection,
      target,
      fitTarget,
      noise,
      palette,
      skinField,
      eyeField,
      pia,
      liningField,
      edgeMap,
      contextPass,
      lightPass,
      cellPick,
      locate;
    // An area budget keeps portrait phones at native picking resolution.
    // Keep both axes within the WebGL 2 minimum renderbuffer limit.
    const sampleBudget = 1280 * 1024;
    const maxSampleEdge = 2048;
    let previous = null,
      smallTissue = null,
      exactHits = null;
    // Allocate this compact geometry only if the skin is actually rotated.
    // Intersections, section caps, and stable views use the original mesh.
    function tissueInMotion() {
      if (!smallTissue) {
        smallTissue = new Map();
        for (const [key, p] of buildSkinModel(skinId, true)) {
          const { group, kind, layer, color } = microGroups.get(key);
          smallTissue.set(key, {
            group,
            kind,
            layer,
            color,
            parts: [p],
            triangles: p.m,
            geometry: gl ? null : p.geometry,
            mesh: gl ? renderer.uploadMesh(p.geometry) : null,
          });
        }
      }
      return smallTissue;
    }
    function prepare() {
      if (!gl) return;
      function pass(source, label, distant = false) {
        const program = renderer._linkProgram(refVertex(distant), source, label);
        if (!program) throw Error(renderer.shaderErrors.join('\n'));
        const uni = {};
        const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < count; i++) {
          const name = gl.getActiveUniform(program, i).name;
          uni[name] = gl.getUniformLocation(program, name);
        }
        return { program, uni };
      }
      const families = new Map();
      eyeField = null;
      pia = null;
      detail = (kind, distant, early) => {
        const key = distant ? 'distant vessels' : early ? 'opaque tissue ' + kind : kind;
        if (!families.has(key))
          families.set(
            key,
            pass(distant ? VESSEL_FS : detailFragment(kind, early), 'Anatomy material ' + key, distant),
          );
        return families.get(key);
      };
      interactive = pass(MOTION_FS, 'Anatomy in motion');
      selection = pass(PICK_FS, 'Anatomy selection');
      liningField = null;
      noise = textureNoise(gl);
      palette = materialPalette(gl, allParts);
      skinField = null;
      edgeMap = sectionTexture(gl);
      const frames = new Map();
      for (const batch of surfaces.flatMap((b) => b.pages || b)) {
        // Upload and decorate only a batch that is about to be drawn.
        // Slots are reinstalled on each WebGL context restoration.
        let mesh = null;
        const cuts = [];
        Object.defineProperty(batch, 'mesh', {
          configurable: true,
          get() {
            if (mesh) return mesh;
            const surface =
              batch.group === 'aortic'
                ? aorticSurface(batch)
                : batch.group === 'liver'
                  ? liverSurface(batch)
                  : batch.geometry;
            const fibers =
              batch.group === 'renal-medulla'
                ? renalOrigins(batch)
                : batch.group === 'skull'
                  ? enamelCoordinates(batch)
                  : batch.group === 'discs'
                    ? discCoordinates(batch)
                    : batch.group === 'lung-trachea' || batch.group === 'lung-bronchi' || batch.group === 'airway'
                      ? airwayRelief(batch)
                      : batch.kind === 3 || batch.kind === -1
                        ? tissueCoordinates(
                            batch,
                            frames,
                            batch === reduced.get(batch.group) ? groups.get(batch.group) : batch,
                          )
                        : batch.group === 'valves'
                          ? valveCoordinates(batch)
                          : batch.group === 'heart'
                            ? batch === groups.get('heart')
                              ? wallWeights(batch)
                              : coronaryField(batch, groups)
                            : batch.group === 'brain' && batch === groups.get('brain')
                              ? corticalWeights(batch)
                              : null;
            mesh = renderer.uploadMesh(fibers ? { ...surface, fibers } : surface);
            return mesh;
          },
        });
        batch.section = (side, ...args) => (cuts[side] ??= createCutSurface(gl, frames))(...args);
      }
      // Reuse one non-MSAA framebuffer for taps and label visibility. Grow
      // it on demand, allowing the other axis to shrink after rotation.
      target = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      const attachments = [
        [gl.createRenderbuffer(), gl.RGBA8, gl.COLOR_ATTACHMENT0],
        [gl.createRenderbuffer(), gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
      ];
      let capacityX = 0,
        capacityY = 0;
      fitTarget = (w, h) => {
        if (w <= capacityX && h <= capacityY) return;
        capacityX = Math.ceil(w / 32) * 32;
        capacityY = Math.ceil(h / 32) * 32;
        for (const [rb, format, point] of attachments) {
          gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
          gl.renderbufferStorage(gl.RENDERBUFFER, format, capacityX, capacityY);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, rb);
        }
        gl.bindRenderbuffer(gl.RENDERBUFFER, null);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
          throw Error('Selection buffer incomplete');
      };
      fitTarget(1, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      contextPass = makeContextPass(renderer, reduced);
      locate = makeLocatorPass(renderer, groups, reduced);
      lightPass = makeLightPass(renderer);
      cellPick = makeCellPick(renderer, target);
      previous = null;
      exactHits = null;
      smallTissue = null;
    }
    // Make a fresh render at the requested pixel size using the same
    // buffers, section, palette and projection as the current atlas view.
    // Restore the display and both picking paths before yielding to the UI.
    function withImageOutput(draw) {
      let last = null;
      function capture(camera, destination, w, h, framed = camera) {
        if (!last || last.motion || renderer.contextLost) return false;
        try {
          draw(framed, { ...last, printSize: [w, h], hover: null });
          if (
            renderer.contextLost ||
            (gl && (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h || gl.getError() !== gl.NO_ERROR))
          )
            return false;
          destination.drawImage(renderer.canvas, 0, 0, w, h);
          return true;
        } finally {
          if (!renderer.contextLost) draw(camera, last);
        }
      }
      // Standalone files already include every stream as a base64 string.
      // The hosted demo supplies a lazy, independently loaded buffer instead.
      const deferred = (data) => (typeof data === 'string' ? null : data);
      return {
        bodyStream: deferred(REF_DATA),
        lungStream: deferred(LUNG_DATA),
        renalStream: deferred(RENAL_DATA),
        render(camera, opt) {
          draw(camera, opt);
          last = opt;
        },
        capture,
      };
    }
    if (!gl) {
      const cpu = canvasAtlas(renderer, {
        groups,
        reduced,
        lungs,
        renal,
        microGroups,
        tissueInMotion,
        visibleBatches,
        cardiac,
        allParts,
        visibilityMap,
      });
      return {
        parts,
        tissue,
        byKey,
        groups,
        lungs,
        renal,
        inCircle: (key) => circleParts.has(key),
        ...cpu,
        ...withImageOutput(cpu.render),
      };
    }
    // Browsing the body only needs the catalog. Keep the atlas programs,
    // picking targets and material textures out of the first body frame.
    function ensurePasses() {
      if (!detail && !renderer.contextLost) prepare();
    }
    // A visibility pass can sit behind several expensive frames. Request
    // an asynchronous transfer and return to the UI before waiting for it.
    // Only an explicit single-pixel pick needs an immediate answer.
    function requestPixels(width, height, ready) {
      if (gl.isContextLost()) return null;
      const buffer = gl.createBuffer();
      if (!buffer) return null;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      const size = 4 * width * height;
      gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_READ);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      let pending = setTimeout(check, 0);
      function cancel() {
        if (pending === null) return;
        clearTimeout(pending);
        pending = null;
        if (fence) gl.deleteSync(fence);
        gl.deleteBuffer(buffer);
      }
      function check() {
        if (gl.isContextLost()) {
          cancel();
          return;
        }
        if (fence && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
          pending = setTimeout(check, 16);
          return;
        }
        const pixels = new Uint8Array(size);
        try {
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
          gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixels);
        } finally {
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
          cancel();
        }
        if (!gl.isContextLost()) ready(pixels);
      }
      return cancel;
    }
    // A settled full-resolution ID image already contains the exact
    // single-sample result for every pixel. Keep just the ID array, not
    // the larger per-structure lists. Discard it on every new color frame.
    function pick(camera, x, y) {
      if (!previous || renderer.contextLost) return null;
      const cache = exactHits;
      if (
        cache &&
        x >= 0 &&
        x < 1 &&
        y >= 0 &&
        y < 1 &&
        cache.w === gl.drawingBufferWidth &&
        cache.h === gl.drawingBufferHeight
      ) {
        const { w, h, ids, view } = cache;
        const matrix = camera.getViewProjMatrix(w / h);
        if (view.every((value, i) => value === matrix[i])) {
          const at = Math.floor(x * w) + (h - 1 - Math.floor(y * h)) * w;
          return allParts[ids[at] - 1] || null;
        }
      }
      return render(camera, previous, { x, y });
    }
    function render(camera, opt, tap) {
      ensurePasses();
      if (!detail || renderer.contextLost) return;
      const shared = tap ? selection : opt.motion ? interactive : null;
      const moving = !opt.only && !opt.flow && !tap && opt.motion && !(opt.study && opt.plane);
      const visible = opt.renal
        ? renal.groups
        : opt.lung
          ? moving && !opt.plane
            ? lungs.motion
            : lungs.groups
          : opt.study
            ? moving
              ? tissueInMotion()
              : microGroups
            : moving && !opt.keepDetail
              ? reduced
              : groups;
      if (!tap) renderer.motionQuality = opt.motion ? opt.quality || 1 : 0;
      const [w, h] = opt.printSize || renderer._syncCanvasSize();
      if (opt.printSize) {
        renderer.canvas.width = w;
        renderer.canvas.height = h;
      }
      // Use an odd stride so each cached sample is centered on a real tap
      // pixel, even when the viewport is wider than the visibility buffer.
      const stride = tap?.map
        ? Math.ceil(Math.max(w / maxSampleEdge, h / maxSampleEdge, Math.sqrt((w * h) / sampleBudget))) | 1
        : 1;
      const width = tap?.map ? Math.ceil(w / stride) : 1;
      const height = tap?.map ? Math.ceil(h / stride) : 1;
      gl.bindFramebuffer(gl.FRAMEBUFFER, tap ? target : null);
      if (tap) {
        fitTarget(width, height);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, 0, width, height);
        if (tap.map) gl.viewport(0, 0, width, height);
        else gl.viewport(-Math.floor(tap.x * w), Math.floor(tap.y * h) + 1 - h, w, h);
      } else gl.viewport(0, 0, w, h);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.DITHER);
      gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const surrounds = tap
        ? { calls: 0, triangles: 0 }
        : opt.flow
          ? locate(camera, w, h, byKey.get(opt.flow.keys[0]), opt.motion, cardiac)
          : opt.where && opt.only
            ? locate(camera, w, h, opt.only, opt.motion)
            : opt.context
              ? contextPass(camera, w, h, opt.context)
              : { calls: 0, triangles: 0 };
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_3D, noise);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, palette);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, edgeMap);
      gl.activeTexture(gl.TEXTURE0);
      const view = camera.getViewProjMatrix(w / h).slice();
      if (stride > 1) {
        // A partial last row or column must not stretch the sampling grid.
        const sx = w / (width * stride),
          sy = h / (height * stride);
        for (let i = 0; i < 16; i += 4) {
          view[i] = sx * view[i] + (sx - 1) * view[i + 3];
          view[i + 1] = sy * view[i + 1] + (sy - 1) * view[i + 3];
        }
      }
      let calls = surrounds.calls,
        triangles = surrounds.triangles,
        cutTriangles = 0;
      const { segments, part, batches } = visibleBatches(visible, opt, tap);
      const slab = (opt.plane && opt.slab) || 0;
      const nearSection =
        opt.plane &&
        !slab &&
        !opt.context &&
        !opt.flow &&
        !opt.where &&
        (opt.study || opt.renal || opt.lung || batches.every((b) => cardiac.includes(b.batch.group)))
          ? nearSectionScale(view, camera, opt.plane)
          : 0;
      // Without fragment discards the depth test can reject covered tissue
      // before the noise volume and the area-light samples are evaluated.
      // Keep software clipping for a view from the far side of the plane.
      const early = (opt.study || opt.renal || opt.lung) && (!opt.plane || nearSection > 0);
      const reverse = slab && [-opt.plane[0], -opt.plane[1], -opt.plane[2], slab - opt.plane[3]];
      const light =
        !tap && !segments && !moving && !opt.motion && !opt.unlit
          ? lightPass.update(camera, w, h, batches, part, opt.plane || undefined, slab)
          : { enabled: false, calls: 0, triangles: 0 };
      const exterior =
        !tap &&
        !opt.motion &&
        !opt.unlit &&
        !opt.plane &&
        batches.some((x) => x.batch.kind === 4) &&
        batches.find((x) => x.batch.group === 'skin' && x.alpha > 0.34);
      if (exterior && lightPass.envelope(view, exterior.batch, w, h)) {
        ++calls;
        triangles += exterior.batch.triangles;
      }
      let current;
      function bind(pass) {
        if (current === pass) return pass.uni;
        current = pass;
        const { program, uni } = pass;
        gl.useProgram(program);
        gl.uniform1i(uni.noiseField, 0);
        gl.uniform1i(uni.materialCodes, 2);
        gl.uniform1i(uni.sectionEdges, 3);
        if (uni.serosa) {
          const coat = batches.some((b) => b.batch.group === 'digestive');
          if (coat) {
            gl.activeTexture(gl.TEXTURE8);
            if (!liningField) liningField = serosaTexture(gl);
            gl.bindTexture(gl.TEXTURE_2D, liningField);
            gl.activeTexture(gl.TEXTURE0);
          }
          gl.uniform1i(uni.serosa, coat ? 8 : 3);
        }
        if (uni.pialField) {
          const visible = batches.some(
            (b) =>
              b.batch.group === 'brain' &&
              b.alpha >= 0.13 &&
              (!b.members || b.members.some((p) => neuralPalette.get(p.key)?.[3] === 50)),
          );
          if (visible) {
            gl.activeTexture(gl.TEXTURE9);
            if (!pia) pia = pialTexture(gl, groups.get('brain'));
            gl.bindTexture(gl.TEXTURE_2D, pia);
            gl.activeTexture(gl.TEXTURE0);
          }
          gl.uniform1i(uni.pialField, visible ? 9 : 3);
        }
        if (uni.ocularField) {
          gl.activeTexture(gl.TEXTURE6);
          if (!eyeField) eyeField = ocularTexture(gl);
          gl.bindTexture(gl.TEXTURE_2D, eyeField);
          gl.uniform1i(uni.ocularField, 6);
          gl.activeTexture(gl.TEXTURE0);
        }
        if (uni.skinDepth) {
          // The surface shader is shared with other atlas views. Only
          // epidermis and dermis cuts need the two sheet heights.
          const skin = batches.some((b) => microGroups.has(b.batch.group));
          if (skin) {
            skinField ??= skinBoundaries(gl, tissue.get('skin-epidermis'));
            gl.activeTexture(gl.TEXTURE5);
            gl.bindTexture(gl.TEXTURE_2D, skinField.map);
            gl.uniform4fv(uni.skinUV, skinField.uv);
            gl.activeTexture(gl.TEXTURE0);
          }
          gl.uniform1i(uni.skinDepth, skin ? 5 : 3);
        }
        gl.uniformMatrix4fv(uni.camera, false, view);
        gl.uniform3fv(uni.eye, camera.getEyePosition());
        gl.uniform3fv(uni.up, camera.getUpDirection());
        gl.uniform3f(uni.right, Math.cos(camera.azimuth), 0, -Math.sin(camera.azimuth));
        gl.uniform4fv(uni.plane, opt.plane || [0, 0, 0, 1]);
        gl.uniform1f(uni.slab, slab);
        gl.uniform1f(uni.nearSection, nearSection);
        gl.uniform1i(uni.route, opt.flow ? (opt.flow.oxygenated ? 1 : -1) : 0);
        gl.uniform1i(uni.arterialView, opt.arterialView || 0);
        gl.uniform1i(uni.neuralColors, !!opt.neuralColors);
        gl.uniform1i(uni.abdominalView, opt.abdominalView || 0);
        // A single exposed surface needs no selection tint. This keeps
        // oblique tissue below a section from taking on the UI accent.
        const solo = opt.only && !opt.where;
        gl.uniform1i(uni.selected, solo ? 0 : opt.selected?.id || 0);
        gl.uniform1i(uni.hovered, solo ? 0 : opt.hover?.id || 0);
        gl.uniform1f(uni.beat, opt.beat || 0);
        gl.uniform1i(uni.assembledEye, assembledEye(opt) ? 1 : 0);
        gl.uniform1i(
          uni.exposed,
          (opt.study && (opt.inside || opt.only || opt.plane || opt.spread)) ||
            opt.exposeBone ||
            part?.group === 'skull'
            ? 1
            : 0,
        );
        gl.uniform1i(uni.cutting, 0);
        lightPass.bind(uni, light.enabled);
        lightPass.bindEnvelope(uni, exterior?.alpha || 0, camera, w, h);
        return uni;
      }
      calls += light.calls;
      triangles += light.triangles;
      batches.sort((a, b) => (a.batch.group === 'skin' ? 1 : b.batch.group === 'skin' ? -1 : b.alpha - a.alpha));
      const inside = clipTest(view, tap, w, h);
      const pixelSize = (2 * camera.radius) / (h * Math.hypot(view[1], view[5], view[9]));
      const broadView =
        pixelSize > 0.00044 && !opt.plane && !opt.flow && !opt.arterialView && !opt.printSize && !opt.where;
      for (const { batch, alpha, shift, members: items, cast } of batches) {
        const members =
          cardiac.includes(batch.group) || shift !== stationary ? items : onScreen(batch, items, inside);
        if (members?.length === 0) continue;
        if (tap && batch.kind === 1 && batches.some((b) => b.batch.kind !== 1)) continue;
        // Several hundred closed solids share these twelve IDs. Cull only
        // the surface draws. Section caches and light maps keep the complete
        // source, including off-screen occluders and the full edge field.
        const solids = opt.study && shift === stationary && batch.parts[0].sections;
        const ranges = solids && solids.length ? solids.filter(inside) : members;
        if (ranges && ranges.length === 0) continue;
        if (opt.study && !opt.plane) {
          gl.enable(gl.CULL_FACE);
          gl.cullFace(gl.BACK);
        }
        // The skin has an inner wall. Shade only its nearest sample.
        // Blending both walls in index order leaves triangular overlaps
        // on the cheeks, shoulders and behind fingers seen edge-on.
        const shell =
          !tap &&
          (batch.kind === 1 || (opt.guide && (batch.group === 'heart' || batch.kind === 6) && alpha < 0.13));
        if (shell) {
          const pre = bind(selection);
          gl.uniform3fv(pre.shift, shift);
          gl.uniform1i(pre.organ, 0);
          gl.uniform1f(pre.pump, 0);
          if (opt.plane) gl.disable(gl.CULL_FACE);
          else gl.enable(gl.CULL_FACE);
          gl.cullFace(gl.BACK);
          gl.colorMask(false, false, false, false);
          gl.bindVertexArray(batch.mesh.vao);
          drawMembers();
          gl.colorMask(true, true, true, true);
          gl.depthFunc(gl.EQUAL);
        }
        // In the transparent teaching view these unpickable sheets and
        // lobules are only a silhouette guide. Retain their full mesh and
        // baked occlusion without evaluating the cell field behind the ducts.
        const ghost = opt.study && alpha < 0.13;
        const uni = bind(
          shared || (ghost ? interactive : detail(batch.kind, batch.kind === 4 && broadView, early)),
        );
        gl.uniform3fv(uni.shift, shift);
        if (!tap && alpha < 0.998) {
          gl.enable(gl.BLEND);
          gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          if (opt.plane) gl.disable(gl.CULL_FACE);
          else gl.enable(gl.CULL_FACE);
          gl.cullFace(gl.BACK);
        }
        gl.uniform1f(uni.pump, cardiac.includes(batch.group) ? 1 : 0);
        gl.uniform3fv(uni.tint, cast ? cast.map((v) => v / 255) : batch.color);
        if (uni.kind) gl.uniform1i(uni.kind, batch.kind);
        gl.uniform1i(uni.organ, part && batch.group === 'aortic' ? 0 : organs[batch.group] || 0);
        gl.uniform1f(uni.opacity, alpha);
        gl.uniform1f(uni.emphasis, opt.where ? 1 : 0);
        gl.bindVertexArray(batch.mesh.vao);
        function drawMembers() {
          eachRange(batch, ranges, (start, count) => {
            gl.drawElements(gl.TRIANGLES, count * 3, gl.UNSIGNED_INT, start * 4);
            calls++;
            triangles += count;
          });
        }
        // Every cap lies on the nearest visible surface. Reserve the
        // first depth codes for those coplanar layers so a cut wall
        // cannot show through another chamber's section.
        if (nearSection) gl.depthRange(0.003, 1);
        drawMembers();
        if (nearSection) gl.depthRange(0, 1);
        if (shell) gl.depthFunc(gl.LESS);
        if (
          opt.plane &&
          !((opt.trace || opt.guide) && alpha < 0.13) &&
          !(batch.parts[0].isLobe && alpha < 0.13) &&
          !(opt.arterialView && batch.kind === 6) &&
          !(opt.abdominalView > 1 && alpha < 0.13) &&
          batch.kind !== 1 &&
          batch.kind !== 4
        ) {
          gl.disable(gl.CULL_FACE);
          gl.uniform1i(uni.cutting, 1);
          const pump = cardiac.includes(batch.group) ? opt.beat || 0 : 0;
          // Recess tissue caps so co-planar follicles, ducts and
          // bronchi keep their color and anatomical picking IDs.
          const zonule = batch.group === 'ocular attachments';
          if (zonule || batch.layer === 'tissue' || batch.parts[0].isLobe) {
            gl.enable(gl.POLYGON_OFFSET_FILL);
            gl.polygonOffset(1, zonule ? 14 : batch.layer === 'tissue' ? 12 : 6);
          }
          const n = batch.section(0, batch, members, opt.plane, pump, shift);
          if (reverse) {
            // Opposite normal, independent geometry and contour textures.
            // Rebind the near plane before the next draw sharing this shader.
            gl.uniform4fv(uni.plane, reverse);
            const far = batch.section(1, batch, members, reverse, pump, shift);
            if (far) {
              cutTriangles += far;
              calls++;
            }
            gl.uniform4fv(uni.plane, opt.plane);
          }
          if (zonule || batch.layer === 'tissue' || batch.parts[0].isLobe) gl.disable(gl.POLYGON_OFFSET_FILL);
          gl.uniform1i(uni.cutting, 0);
          if (n) {
            cutTriangles += n;
            calls++;
          }
        }
      }
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
      gl.enable(gl.DITHER);
      if (tap) {
        const frame = renderer.stats.frameCount;
        function resolveIds(pixels) {
          const ids = new Uint16Array(pixels.length / 4);
          for (let i = 0; i < ids.length; i++) ids[i] = pixels[4 * i] + 256 * pixels[4 * i + 1];
          // Reject stale readbacks and all maps sampled on a coarser grid.
          if (stride === 1 && previous === opt && !opt.motion && frame === renderer.stats.frameCount)
            exactHits = { ids, w, h, view };
          return visibilityMap(ids, width, w / stride, h / stride, opt.beat || 0);
        }
        try {
          if (tap.ready) {
            return requestPixels(width, height, (pixels) => tap.ready(resolveIds(pixels)));
          }
          const pixel = new Uint8Array(width * height * 4);
          gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          if (tap.map) return resolveIds(pixel);
          return allParts[pixel[0] + 256 * pixel[1] - 1];
        } finally {
          gl.disable(gl.SCISSOR_TEST);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.viewport(0, 0, w, h);
        }
      }
      previous = opt;
      exactHits = null;
      Object.assign(renderer.stats, {
        moving: !!opt.motion,
        drawCalls: calls,
        triangleCount: triangles + cutTriangles,
        cutTriangles,
        particleCount: 0,
        viewport: [w, h],
        frameCount: renderer.stats.frameCount + 1,
      });
      renderer.activeScale = opt.level || 1;
    }
    function visibilityMap(ids, w, spanX, spanY, beat) {
      // Count each visible ID first, then pack its samples in scan order.
      // One pixel index costs four bytes even in a full-screen close-up.
      const start = new Uint32Array(allParts.length + 2);
      for (let k = 0; k < ids.length; k++) {
        if (ids[k]) start[ids[k] + 1]++;
      }
      for (let id = 1; id < start.length; id++) start[id] += start[id - 1];
      const points = new Uint32Array(start[start.length - 1]);
      const cursor = start.slice();
      for (let k = 0; k < ids.length; k++) {
        const id = ids[k];
        if (id) points[cursor[id]++] = k;
      }
      const area = (id) => start[id + 1] - start[id] || 0;
      const near = new Map();
      function nearest(id, px, py, centerVisible = false, interior = false) {
        if (!area(id)) return null;
        if (near.has(id)) return near.get(id);
        const pixels = points.subarray(start[id], start[id + 1]);
        if (centerVisible) {
          // The centre of the root often projects behind a neighbouring crown.
          // Use the centroid of the visible pixels as a goal, then snap back
          // to a real ID sample even if the projected shape is concave.
          let sx = 0,
            sy = 0;
          for (const k of pixels) {
            sx += (k % w) + 0.5;
            sy += ((k / w) | 0) + 0.5;
          }
          px = sx / (spanX * pixels.length);
          py = 1 - sy / (spanY * pixels.length);
        }
        let best = Infinity,
          hit;
        for (const k of pixels) {
          const x = (k % w) + 0.5,
            y = ((k / w) | 0) + 0.5;
          if (x >= spanX || y >= spanY) continue;
          let score = (x - px * spanX) ** 2 + (y - (1 - py) * spanY) ** 2;
          if (score >= best) continue;
          // Favor pixels just inside a surface, away from depth discontinuities.
          if (ids[k - 1] !== id || ids[k + 1] !== id || ids[k - w] !== id || ids[k + w] !== id) score += 55;
          if (interior) {
            // Prefer a marker-sized patch of the same visible structure.
            // Retain the closest real sample when a cut leaves only a sliver.
            const r = Math.max(2, Math.round(Math.min(spanX, spanY) * 0.009));
            const d = Math.ceil(0.7 * r);
            if (
              x < r ||
              x >= spanX - r ||
              y < r ||
              y >= spanY - r ||
              ids[k - r] !== id ||
              ids[k + r] !== id ||
              ids[k - r * w] !== id ||
              ids[k + r * w] !== id ||
              ids[k - d * w - d] !== id ||
              ids[k - d * w + d] !== id ||
              ids[k + d * w - d] !== id ||
              ids[k + d * w + d] !== id
            )
              score += r * r * 65;
          }
          if (score < best) {
            best = score;
            hit = [x / spanX, 1 - y / spanY];
          }
        }
        near.set(id, hit);
        return hit;
      }
      function at(x, y) {
        if (x < 0 || y < 0 || x >= 1 || y >= 1) return null;
        return allParts[ids[Math.floor(x * spanX) + (Math.ceil((1 - y) * spanY) - 1) * w] - 1] || null;
      }
      return { nearest, beat, at, area };
    }
    return {
      parts,
      tissue,
      byKey,
      groups,
      lungs,
      renal,
      inCircle: (key) => circleParts.has(key),
      ...withImageOutput(render),
      prepare,
      pickCell(...args) {
        if (renderer.contextLost) return null;
        ensurePasses();
        return cellPick(...args);
      },
      visibility: (camera) => (previous ? render(camera, previous, { map: true }) : null),
      requestVisibility: (camera, ready) => (previous ? render(camera, previous, { map: true, ready }) : null),
      pick,
    };
  }

  studio.AtlasRenderer = Object.freeze({
    refGroups,
    referenceRenderer,
    sectionTriangles,
    obliqueSection,
    decodeAtlas,
    studySurfaces,
    decodeWorld,
    decodeArch,
    decodeGlomerulus,
    decodeUrinary,
    pulmonaryStudy,
    renalAtlas,
    tissueCoordinates,
    partFinish,
    toothGuide,
    enamelCoordinates,
    discCoordinates,
    sectionField,
    coronaryField,
    cardiacField,
    wallWeights,
    corticalWeights,
    corticalRoots,
    corticalVessels,
    corticalAreas,
    valveCoordinates,
    vesselField,
    layoutLiver,
    airwayRelief,
    ocularVessels,
    layoutOptics,
    nearSectionScale,
    clipTest,
  });
})(typeof window !== 'undefined' ? window : globalThis);
