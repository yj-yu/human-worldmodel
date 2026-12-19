(function (root) {
  'use strict';

  const MathLib = (root && root.HWMStudio && root.HWMStudio.Math)
    || (typeof require === 'function' ? require('./hwm_math.js') : null);

  const PI = Math.PI;
  const TWO_PI = Math.PI * 2.0;

  function computeSmoothNormals(positions, indices) {
    return MathLib.computeSmoothNormals(positions, indices);
  }

  function finalizeGeometry(positions, normals, uvs, stress, indices) {
    const posArr = positions instanceof Float32Array ? positions : new Float32Array(positions);
    const vertexCount = Math.floor(posArr.length / 3);
    const idxArr = indices instanceof Uint32Array ? indices : new Uint32Array(indices);
    const nrmArr = (normals && normals.length === vertexCount * 3)
      ? (normals instanceof Float32Array ? normals : new Float32Array(normals))
      : computeSmoothNormals(posArr, idxArr);
    const bounds = MathLib.computeBounds(posArr);
    let uvArr;
    if (uvs && uvs.length === vertexCount * 2) {
      uvArr = uvs instanceof Float32Array ? uvs : new Float32Array(uvs);
    } else {
      uvArr = new Float32Array(vertexCount * 2);
      const minY = bounds.min[1];
      const spanY = Math.max(bounds.size[1], 1e-5);
      for (let i = 0; i < vertexCount; i++) {
        uvArr[i * 2] = Math.atan2(posArr[i * 3 + 2] - bounds.center[2], posArr[i * 3] - bounds.center[0]) / TWO_PI + 0.5;
        uvArr[i * 2 + 1] = MathLib.clamp((posArr[i * 3 + 1] - minY) / spanY, 0.0, 1.0);
      }
    }
    const stressArr = (stress && stress.length === vertexCount)
      ? (stress instanceof Float32Array ? stress : new Float32Array(stress))
      : new Float32Array(vertexCount);

    return {
      positions: posArr,
      normals: nrmArr,
      uvs: uvArr,
      stress: stressArr,
      indices: idxArr,
      bounds,
      vertexCount,
      triangleCount: Math.floor(idxArr.length / 3),
    };
  }

  function transformGeometry(geom, opts) {
    const o = opts || {};
    const t = o.translate || [0.0, 0.0, 0.0];
    const r = o.rotateXYZ || [0.0, 0.0, 0.0];
    const s = o.scale || [1.0, 1.0, 1.0];
    const mat = MathLib.Mat4.composeTRS(t, r, s);
    const nMat = MathLib.Mat4.normalMatrix3(mat);

    const nVerts = geom.vertexCount;
    const pos = new Float32Array(nVerts * 3);
    const nrm = new Float32Array(nVerts * 3);
    const tmpV = new Float32Array(3);
    const tmpN = new Float32Array(3);

    for (let i = 0; i < nVerts; i++) {
      const k = i * 3;
      MathLib.Vec3.transformMat4([geom.positions[k], geom.positions[k + 1], geom.positions[k + 2]], mat, tmpV);
      pos[k] = tmpV[0]; pos[k + 1] = tmpV[1]; pos[k + 2] = tmpV[2];

      MathLib.Vec3.transformMat3([geom.normals[k], geom.normals[k + 1], geom.normals[k + 2]], nMat, tmpN);
      MathLib.Vec3.normalize(tmpN, tmpN);
      if (tmpN[0] === 0 && tmpN[1] === 0 && tmpN[2] === 0) tmpN[1] = 1.0;
      nrm[k] = tmpN[0]; nrm[k + 1] = tmpN[1]; nrm[k + 2] = tmpN[2];
    }

    const negDet = (s[0] * s[1] * s[2]) < 0.0;
    const idx = new Uint32Array(geom.indices);
    if (negDet) {
      for (let i = 0; i + 2 < idx.length; i += 3) {
        const tmp = idx[i + 1];
        idx[i + 1] = idx[i + 2];
        idx[i + 2] = tmp;
      }
    }

    return finalizeGeometry(pos, nrm, new Float32Array(geom.uvs), new Float32Array(geom.stress), idx);
  }

  function mergeGeometries(geoms) {
    const valid = (geoms || []).filter((g) => g && g.vertexCount > 0 && g.indices.length >= 3);
    let totalVerts = 0;
    let totalIndices = 0;
    for (let i = 0; i < valid.length; i++) {
      totalVerts += valid[i].vertexCount;
      totalIndices += valid[i].indices.length;
    }
    const pos = new Float32Array(totalVerts * 3);
    const nrm = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const stress = new Float32Array(totalVerts);
    const idx = new Uint32Array(totalIndices);

    let vOff = 0;
    let iOff = 0;
    for (let gIdx = 0; gIdx < valid.length; gIdx++) {
      const g = valid[gIdx];
      pos.set(g.positions, vOff * 3);
      nrm.set(g.normals, vOff * 3);
      uvs.set(g.uvs, vOff * 2);
      stress.set(g.stress, vOff);
      for (let k = 0; k < g.indices.length; k++) {
        idx[iOff + k] = g.indices[k] + vOff;
      }
      vOff += g.vertexCount;
      iOff += g.indices.length;
    }
    return finalizeGeometry(pos, nrm, uvs, stress, idx);
  }

  function createLathe(profilePoints, segments, opts) {
    const segs = Math.max(6, (segments || 28) | 0);
    const o = opts || {};
    const phiStart = o.phiStart || 0.0;
    const phiLength = o.phiLength !== undefined ? o.phiLength : TWO_PI;
    const scaleX = o.scaleX !== undefined ? o.scaleX : 1.0;
    const scaleZ = o.scaleZ !== undefined ? o.scaleZ : 1.0;

    const pts = profilePoints;
    const rows = pts.length;
    const cols = segs + 1;
    const positions = [];
    const uvs = [];
    const stress = [];
    const indices = [];

    for (let r = 0; r < rows; r++) {
      const rad = Math.max(pts[r][0], 1e-5);
      const y = pts[r][1];
      const st = pts[r].length > 2 ? pts[r][2] : 0.0;
      const v = r / Math.max(rows - 1, 1);
      for (let c = 0; c <= segs; c++) {
        const u = c / segs;
        const phi = phiStart + u * phiLength;
        positions.push(Math.cos(phi) * rad * scaleX, y, Math.sin(phi) * rad * scaleZ);
        uvs.push(u, v);
        stress.push(st);
      }
    }

    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < segs; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = (r + 1) * cols + c;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }

    return finalizeGeometry(positions, null, uvs, stress, indices);
  }

  function catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * (
      (2.0 * p1) +
      (-p0 + p2) * t +
      (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 +
      (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
    );
  }

  function createLoftedSpline(crossSections, radialSegments, opts) {
    const segs = Math.max(8, (radialSegments || 26) | 0);
    const o = opts || {};
    const subdiv = Math.max(1, (o.verticalSubdivisions || 3) | 0);
    const nSec = crossSections.length;

    const stations = [];
    const getSec = (i) => crossSections[MathLib.clamp(i, 0, nSec - 1)];
    for (let i = 0; i < nSec - 1; i++) {
      const s0 = getSec(i - 1);
      const s1 = getSec(i);
      const s2 = getSec(i + 1);
      const s3 = getSec(i + 2);
      const steps = i === nSec - 2 ? subdiv + 1 : subdiv;
      for (let k = 0; k < steps; k++) {
        const t = k / subdiv;
        stations.push({
          y: catmullRom(s0.y, s1.y, s2.y, s3.y, t),
          cx: catmullRom(s0.cx || 0, s1.cx || 0, s2.cx || 0, s3.cx || 0, t),
          cz: catmullRom(s0.cz || 0, s1.cz || 0, s2.cz || 0, s3.cz || 0, t),
          rx: Math.max(1e-4, catmullRom(s0.rx, s1.rx, s2.rx, s3.rx, t)),
          rz: Math.max(1e-4, catmullRom(s0.rz, s1.rz, s2.rz, s3.rz, t)),
          frontFlatness: MathLib.lerp(s1.frontFlatness || 0, s2.frontFlatness || 0, t),
          backGroove: MathLib.lerp(s1.backGroove || 0, s2.backGroove || 0, t),
          stress: MathLib.lerp(s1.stress || 0, s2.stress || 0, t),
        });
      }
    }

    const rows = stations.length;
    const cols = segs + 1;
    const positions = [];
    const uvs = [];
    const stress = [];
    const indices = [];

    for (let r = 0; r < rows; r++) {
      const st = stations[r];
      const v = r / Math.max(rows - 1, 1);
      for (let c = 0; c <= segs; c++) {
        const u = c / segs;
        const theta = u * TWO_PI;
        const ct = Math.cos(theta);
        const snt = Math.sin(theta);

        let rx = st.rx;
        let rz = st.rz;
        // Anatomical dorsal furrow at theta ≈ -PI/2 (sin ≈ -1)
        const backDist = Math.atan2(Math.sin(theta + PI * 0.5), Math.cos(theta + PI * 0.5));
        const groove = st.backGroove * Math.exp(-Math.pow(backDist / 0.36, 2.0));
        // Subtle anterior chest/sternal contour at theta ≈ +PI/2 (sin ≈ +1)
        const frontMod = st.frontFlatness * Math.max(0.0, snt) * Math.cos(2.0 * theta);

        const mod = Math.max(0.45, 1.0 - groove - frontMod * 0.25);
        const px = st.cx + ct * rx * mod;
        const pz = st.cz + snt * rz * mod;
        positions.push(px, st.y, pz);
        uvs.push(u, v);
        stress.push(st.stress);
      }
    }

    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < segs; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = (r + 1) * cols + c;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }

    // Analytic pole caps if requested
    if (o.capEnds !== false && rows >= 2) {
      const botSt = stations[0];
      const botCenter = positions.length / 3;
      positions.push(botSt.cx, botSt.y, botSt.cz);
      uvs.push(0.5, 0.0);
      stress.push(botSt.stress);
      for (let c = 0; c < segs; c++) {
        indices.push(botCenter, c, c + 1);
      }

      const topSt = stations[rows - 1];
      const topCenter = positions.length / 3;
      const topRow = (rows - 1) * cols;
      positions.push(topSt.cx, topSt.y, topSt.cz);
      uvs.push(0.5, 1.0);
      stress.push(topSt.stress);
      for (let c = 0; c < segs; c++) {
        indices.push(topCenter, topRow + c + 1, topRow + c);
      }
    }

    return finalizeGeometry(positions, null, uvs, stress, indices);
  }

  function evalPolyBezier(pts, t) {
    const n = pts.length;
    if (n === 2) {
      return [
        MathLib.lerp(pts[0][0], pts[1][0], t),
        MathLib.lerp(pts[0][1], pts[1][1], t),
        MathLib.lerp(pts[0][2], pts[1][2], t),
      ];
    }
    if (n === 3) {
      const u = 1.0 - t;
      return [
        u * u * pts[0][0] + 2 * u * t * pts[1][0] + t * t * pts[2][0],
        u * u * pts[0][1] + 2 * u * t * pts[1][1] + t * t * pts[2][1],
        u * u * pts[0][2] + 2 * u * t * pts[1][2] + t * t * pts[2][2],
      ];
    }
    if (n === 4) {
      return [
        MathLib.Easing.cubicBezier(pts[0][0], pts[1][0], pts[2][0], pts[3][0], t),
        MathLib.Easing.cubicBezier(pts[0][1], pts[1][1], pts[2][1], pts[3][1], t),
        MathLib.Easing.cubicBezier(pts[0][2], pts[1][2], pts[2][2], pts[3][2], t),
      ];
    }
    // General Catmull-Rom polyline for >4 control points
    const scaled = MathLib.clamp(t, 0.0, 1.0) * (n - 1);
    const i = Math.min(Math.floor(scaled), n - 2);
    const localT = scaled - i;
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[Math.min(n - 1, i + 1)];
    const p3 = pts[Math.min(n - 1, i + 2)];
    return [
      catmullRom(p0[0], p1[0], p2[0], p3[0], localT),
      catmullRom(p0[1], p1[1], p2[1], p3[1], localT),
      catmullRom(p0[2], p1[2], p2[2], p3[2], localT),
    ];
  }

  function createTubeAlongBezier(controlPoints, radiusFn, tubularSegments, radialSegments, opts) {
    const tSegs = Math.max(4, (tubularSegments || 24) | 0);
    const rSegs = Math.max(6, (radialSegments || 10) | 0);
    const o = opts || {};
    const ellipseAspect = o.ellipseAspect !== undefined ? o.ellipseAspect : 1.0;
    const stressFn = typeof o.stressFn === 'function' ? o.stressFn : null;
    const fixedStress = o.stress !== undefined ? o.stress : 0.0;

    const spine = [];
    for (let i = 0; i <= tSegs; i++) {
      spine.push(evalPolyBezier(controlPoints, i / tSegs));
    }

    const tangents = [];
    for (let i = 0; i <= tSegs; i++) {
      const prev = spine[Math.max(0, i - 1)];
      const next = spine[Math.min(tSegs, i + 1)];
      const tan = MathLib.Vec3.normalize([next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]]);
      if (tan[0] === 0 && tan[1] === 0 && tan[2] === 0) tan[1] = 1.0;
      tangents.push(tan);
    }

    // Parallel Transport Frame (rotation-minimizing, zero Frenet flips)
    const normals = [];
    const binormals = [];
    const refAxis = Math.abs(tangents[0][1]) > 0.9 ? [1.0, 0.0, 0.0] : [0.0, 1.0, 0.0];
    let N = MathLib.Vec3.normalize(MathLib.Vec3.cross(tangents[0], refAxis));
    let B = MathLib.Vec3.normalize(MathLib.Vec3.cross(tangents[0], N));
    normals.push(N);
    binormals.push(B);

    for (let i = 1; i <= tSegs; i++) {
      const prevT = tangents[i - 1];
      const curT = tangents[i];
      const axis = MathLib.Vec3.cross(prevT, curT);
      const axisLen = MathLib.Vec3.length(axis);
      if (axisLen > 1e-6) {
        const dot = MathLib.clamp(MathLib.Vec3.dot(prevT, curT), -1.0, 1.0);
        const angle = Math.acos(dot);
        const q = MathLib.Quat.fromAxisAngle(axis, angle);
        const rotM = MathLib.Mat4.fromQuat(q);
        N = MathLib.Vec3.normalize(MathLib.Vec3.transformMat4(N, rotM));
      }
      // Re-orthogonalize against curT
      const proj = MathLib.Vec3.dot(N, curT);
      N = MathLib.Vec3.normalize([N[0] - curT[0] * proj, N[1] - curT[1] * proj, N[2] - curT[2] * proj]);
      B = MathLib.Vec3.normalize(MathLib.Vec3.cross(curT, N));
      normals.push(N);
      binormals.push(B);
    }

    const cols = rSegs + 1;
    const positions = [];
    const uvs = [];
    const stress = [];
    const indices = [];

    for (let i = 0; i <= tSegs; i++) {
      const t = i / tSegs;
      const p = spine[i];
      const ni = normals[i];
      const bi = binormals[i];
      const rad = typeof radiusFn === 'function' ? Math.max(1e-4, radiusFn(t)) : Math.max(1e-4, radiusFn || 0.01);
      for (let j = 0; j <= rSegs; j++) {
        const u = j / rSegs;
        const theta = u * TWO_PI;
        const ct = Math.cos(theta) * rad;
        const st = Math.sin(theta) * rad * ellipseAspect;
        positions.push(
          p[0] + ni[0] * ct + bi[0] * st,
          p[1] + ni[1] * ct + bi[1] * st,
          p[2] + ni[2] * ct + bi[2] * st
        );
        uvs.push(u, t);
        stress.push(stressFn ? stressFn(t, theta) : fixedStress);
      }
    }

    for (let i = 0; i < tSegs; i++) {
      for (let j = 0; j < rSegs; j++) {
        const a = i * cols + j;
        const b = a + 1;
        const d = (i + 1) * cols + j;
        const e = d + 1;
        indices.push(a, b, d, b, e, d);
      }
    }

    if (o.capEnds !== false) {
      const startCenter = positions.length / 3;
      positions.push(spine[0][0], spine[0][1], spine[0][2]);
      uvs.push(0.5, 0.0);
      stress.push(stressFn ? stressFn(0, 0) : fixedStress);
      for (let j = 0; j < rSegs; j++) {
        indices.push(startCenter, j + 1, j);
      }
      const endCenter = positions.length / 3;
      const endRow = tSegs * cols;
      positions.push(spine[tSegs][0], spine[tSegs][1], spine[tSegs][2]);
      uvs.push(0.5, 1.0);
      stress.push(stressFn ? stressFn(1, 0) : fixedStress);
      for (let j = 0; j < rSegs; j++) {
        indices.push(endCenter, endRow + j, endRow + j + 1);
      }
    }

    return finalizeGeometry(positions, null, uvs, stress, indices);
  }

  function createDeformedSphere(radius, latSegs, lonSegs, deformFn, stressFn) {
    const r0 = radius !== undefined ? radius : 0.1;
    const lat = Math.max(6, (latSegs || 22) | 0);
    const lon = Math.max(8, (lonSegs || 28) | 0);
    const cols = lon + 1;
    const positions = [];
    const uvs = [];
    const stress = [];
    const indices = [];

    for (let y = 0; y <= lat; y++) {
      const v = y / lat;
      const phi = v * PI;
      const sp = Math.sin(phi);
      const cp = Math.cos(phi);
      for (let x = 0; x <= lon; x++) {
        const u = x / lon;
        const theta = u * TWO_PI;
        const nx = sp * Math.cos(theta);
        const ny = cp;
        const nz = sp * Math.sin(theta);

        let rScale = 1.0;
        let ox = 0.0, oy = 0.0, oz = 0.0;
        if (typeof deformFn === 'function') {
          const res = deformFn(nx, ny, nz, u, v);
          if (typeof res === 'number') {
            rScale = res;
          } else if (res && typeof res === 'object') {
            if (res.rScale !== undefined) rScale = res.rScale;
            if (res.offset) {
              ox = res.offset[0] || 0.0;
              oy = res.offset[1] || 0.0;
              oz = res.offset[2] || 0.0;
            }
          }
        }
        positions.push(nx * r0 * rScale + ox, ny * r0 * rScale + oy, nz * r0 * rScale + oz);
        uvs.push(u, 1.0 - v);
        stress.push(typeof stressFn === 'function' ? stressFn(nx, ny, nz, u, v) : 0.0);
      }
    }

    for (let y = 0; y < lat; y++) {
      for (let x = 0; x < lon; x++) {
        const a = y * cols + x;
        const b = a + 1;
        const d = (y + 1) * cols + x;
        const e = d + 1;
        if (y > 0) indices.push(a, b, d);
        if (y < lat - 1) indices.push(b, e, d);
      }
    }

    return finalizeGeometry(positions, null, uvs, stress, indices);
  }

  function orientUnitYToSegment(geom, p0, p1) {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return geom;
    const dir = [dx / len, dy / len, dz / len];
    const up = [0.0, 1.0, 0.0];
    const dot = MathLib.clamp(MathLib.Vec3.dot(up, dir), -1.0, 1.0);
    let q;
    if (dot > 0.9999) {
      q = [0.0, 0.0, 0.0, 1.0];
    } else if (dot < -0.9999) {
      q = MathLib.Quat.fromAxisAngle([1.0, 0.0, 0.0], PI);
    } else {
      const axis = MathLib.Vec3.cross(up, dir);
      q = MathLib.Quat.fromAxisAngle(axis, Math.acos(dot));
    }
    const rotM = MathLib.Mat4.fromQuat(q);
    const mat = MathLib.Mat4.composeTRS(p0, q, [1.0, 1.0, 1.0]);
    const nMat = MathLib.Mat4.normalMatrix3(rotM);
    const nV = geom.vertexCount;
    const pos = new Float32Array(nV * 3);
    const nrm = new Float32Array(nV * 3);
    const tv = new Float32Array(3);
    const tn = new Float32Array(3);
    for (let i = 0; i < nV; i++) {
      const k = i * 3;
      MathLib.Vec3.transformMat4([geom.positions[k], geom.positions[k + 1], geom.positions[k + 2]], mat, tv);
      pos[k] = tv[0]; pos[k + 1] = tv[1]; pos[k + 2] = tv[2];
      MathLib.Vec3.transformMat3([geom.normals[k], geom.normals[k + 1], geom.normals[k + 2]], nMat, tn);
      MathLib.Vec3.normalize(tn, tn);
      nrm[k] = tn[0]; nrm[k + 1] = tn[1]; nrm[k + 2] = tn[2];
    }
    return finalizeGeometry(pos, nrm, new Float32Array(geom.uvs), new Float32Array(geom.stress), new Uint32Array(geom.indices));
  }

  function createCapsule(p0, p1, r0, r1, radialSegs, capRings, opts) {
    const rad0 = r0 || 0.015;
    const rad1 = r1 !== undefined ? r1 : rad0;
    const segs = Math.max(8, (radialSegs || 14) | 0);
    const rings = Math.max(3, (capRings || 5) | 0);
    const o = opts || {};
    const waist = o.waistFactor !== undefined ? o.waistFactor : 1.0;
    const stressVal = o.stress !== undefined ? o.stress : 0.0;
    const len = MathLib.Vec3.distance(p0, p1);
    const profile = [];

    for (let i = 0; i <= rings; i++) {
      const a = (i / rings) * (PI * 0.5);
      profile.push([Math.max(1e-4, Math.sin(a) * rad0), -Math.cos(a) * rad0, stressVal]);
    }
    const shaftSteps = 6;
    for (let i = 1; i < shaftSteps; i++) {
      const t = i / shaftSteps;
      const baseR = MathLib.lerp(rad0, rad1, t);
      const pinch = MathLib.lerp(1.0, waist, Math.sin(t * PI));
      profile.push([baseR * pinch, t * len, stressVal]);
    }
    for (let i = 0; i <= rings; i++) {
      const a = (i / rings) * (PI * 0.5);
      profile.push([Math.max(1e-4, Math.cos(a) * rad1), len + Math.sin(a) * rad1, stressVal]);
    }

    const lathe = createLathe(profile, segs, { scaleX: o.scaleX || 1.0, scaleZ: o.scaleZ || 1.0 });
    return orientUnitYToSegment(lathe, p0, p1);
  }

  function createMuscleBelly(origin, insertion, maxRadius, opts) {
    const o = opts || {};
    const len = Math.max(MathLib.Vec3.distance(origin, insertion), 0.01);
    const flat = o.flatness !== undefined ? o.flatness : 0.72;
    const bowAmt = o.bowAmount !== undefined ? o.bowAmount : 0.012;
    const bowX = o.bowX !== undefined ? o.bowX : 0.0;
    const bowZ = o.bowZ !== undefined ? o.bowZ : 1.0;
    const rMax = maxRadius || 0.032;

    const fractions = [0.0, 0.08, 0.22, 0.42, 0.58, 0.78, 0.92, 1.0];
    const radiiScale = [0.16, 0.34, 0.78, 1.0, 0.96, 0.72, 0.32, 0.16];
    const sections = fractions.map((t, i) => {
      const belly = Math.sin(t * PI);
      const r = rMax * radiiScale[i];
      return {
        y: t * len,
        cx: bowX * bowAmt * belly,
        cz: bowZ * bowAmt * belly,
        rx: r,
        rz: r * flat,
        stress: belly,
      };
    });

    const loft = createLoftedSpline(sections, o.radialSegments || 18, { verticalSubdivisions: 2, capEnds: true });
    return orientUnitYToSegment(loft, origin, insertion);
  }

  function createArrowVector(length, shaftRadius, headRadius, headLength, segs) {
    const L = length || 0.25;
    const sr = shaftRadius || 0.008;
    const hr = headRadius || 0.022;
    const hl = Math.min(headLength || 0.055, L * 0.45);
    const shaftTop = Math.max(0.01, L - hl);
    const profile = [
      [1e-4, 0.0, 0.3],
      [sr * 1.15, 0.004, 0.4],
      [sr, shaftTop * 0.15, 0.55],
      [sr * 0.92, shaftTop, 0.75],
      [hr, shaftTop, 0.92],
      [hr * 0.48, shaftTop + hl * 0.55, 0.98],
      [1e-4, L, 1.0],
    ];
    return createLathe(profile, segs || 18);
  }

  function createCutawayShell(radius, latSegs, lonSegs, cutPlaneAzimuth, thickness) {
    const rOuter = radius || 0.34;
    const thick = thickness || 0.018;
    const rInner = Math.max(rOuter - thick, 0.02);
    const lat = Math.max(12, (latSegs || 28) | 0);
    const lon = Math.max(16, (lonSegs || 40) | 0);
    const azMin = cutPlaneAzimuth ? cutPlaneAzimuth[0] : -0.55;
    const azMax = cutPlaneAzimuth ? cutPlaneAzimuth[1] : 1.55;
    // Shell spans the complement outside [azMin, azMax], exposing a ~3/4 cross-section facing camera (+Z)
    const startPhi = azMax;
    const spanPhi = TWO_PI - (azMax - azMin);
    const cols = lon + 1;

    const positions = [];
    const uvs = [];
    const stress = [];
    const indices = [];

    // Outer shell
    const outerStart = 0;
    for (let y = 0; y <= lat; y++) {
      const v = y / lat;
      const theta = 0.03 + v * (PI - 0.06);
      const st = Math.sin(theta), ct = Math.cos(theta);
      for (let x = 0; x <= lon; x++) {
        const u = x / lon;
        const phi = startPhi + u * spanPhi;
        positions.push(st * Math.sin(phi) * rOuter, ct * rOuter, st * Math.cos(phi) * rOuter);
        uvs.push(u, v);
        stress.push(0.2);
      }
    }
    for (let y = 0; y < lat; y++) {
      for (let x = 0; x < lon; x++) {
        const a = outerStart + y * cols + x;
        const b = a + 1;
        const d = outerStart + (y + 1) * cols + x;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }

    // Inner shell (reversed winding)
    const innerStart = positions.length / 3;
    for (let y = 0; y <= lat; y++) {
      const v = y / lat;
      const theta = 0.03 + v * (PI - 0.06);
      const st = Math.sin(theta), ct = Math.cos(theta);
      for (let x = 0; x <= lon; x++) {
        const u = x / lon;
        const phi = startPhi + u * spanPhi;
        positions.push(st * Math.sin(phi) * rInner, ct * rInner, st * Math.cos(phi) * rInner);
        uvs.push(u, v);
        stress.push(0.5);
      }
    }
    for (let y = 0; y < lat; y++) {
      for (let x = 0; x < lon; x++) {
        const a = innerStart + y * cols + x;
        const b = a + 1;
        const d = innerStart + (y + 1) * cols + x;
        const e = d + 1;
        indices.push(a, b, d, b, e, d);
      }
    }

    // Cutaway rim caps connecting outer and inner edges at x=0 and x=lon
    const addRim = (edgeX, flip) => {
      for (let y = 0; y < lat; y++) {
        const o0 = outerStart + y * cols + edgeX;
        const o1 = outerStart + (y + 1) * cols + edgeX;
        const i0 = innerStart + y * cols + edgeX;
        const i1 = innerStart + (y + 1) * cols + edgeX;
        if (flip) {
          indices.push(o0, i0, o1, o1, i0, i1);
        } else {
          indices.push(o0, o1, i0, o1, i1, i0);
        }
      }
    };
    addRim(0, false);
    addRim(lon, true);

    return finalizeGeometry(positions, null, uvs, stress, indices);
  }

  function createVertebra(scale, region) {
    const s = scale || 1.0;
    const reg = region || 'lumbar';
    const bodyRx = (reg === 'lumbar' ? 0.022 : reg === 'thoracic' ? 0.017 : 0.013) * s;
    const bodyRz = (reg === 'lumbar' ? 0.017 : reg === 'thoracic' ? 0.015 : 0.011) * s;
    const bodyH = (reg === 'lumbar' ? 0.024 : reg === 'thoracic' ? 0.019 : 0.013) * s;

    const body = createLoftedSpline([
      { y: -bodyH * 0.5, cx: 0, cz: 0, rx: bodyRx * 1.06, rz: bodyRz * 1.04, backGroove: 0.16, stress: 0.62 },
      { y: 0.0,          cx: 0, cz: 0, rx: bodyRx * 0.94, rz: bodyRz * 0.92, backGroove: 0.18, stress: 0.35 },
      { y: bodyH * 0.5,  cx: 0, cz: 0, rx: bodyRx * 1.06, rz: bodyRz * 1.04, backGroove: 0.16, stress: 0.62 },
    ], 16, { verticalSubdivisions: 2 });

    const parts = [body];
    // Bilateral pedicles + laminae + transverse processes
    for (let side = -1; side <= 1; side += 2) {
      parts.push(createCapsule(
        [side * bodyRx * 0.65, 0, -bodyRz * 0.65],
        [side * bodyRx * 0.85, -bodyH * 0.08, -bodyRz * 1.65],
        0.0042 * s, 0.0036 * s, 8, 3, { stress: 0.42 }
      ));
      parts.push(createCapsule(
        [side * bodyRx * 0.85, -bodyH * 0.08, -bodyRz * 1.65],
        [0, -bodyH * 0.14, -bodyRz * 2.15],
        0.0040 * s, 0.0035 * s, 8, 3, { stress: 0.30 }
      ));
      const tpLen = (reg === 'lumbar' ? 0.036 : reg === 'thoracic' ? 0.028 : 0.021) * s;
      parts.push(createCapsule(
        [side * bodyRx * 0.78, 0, -bodyRz * 1.45],
        [side * tpLen, -bodyH * 0.05, -bodyRz * 1.95],
        0.0042 * s, 0.0028 * s, 8, 3, { stress: 0.25 }
      ));
    }
    // Dorsal spinous process
    const spDrop = (reg === 'thoracic' ? -bodyH * 0.85 : -bodyH * 0.28);
    parts.push(createCapsule(
      [0, -bodyH * 0.10, -bodyRz * 1.95],
      [0, spDrop, -bodyRz * 3.10],
      0.0048 * s, 0.0030 * s, 8, 3, { scaleX: 0.55, scaleZ: 1.2, stress: 0.22 }
    ));

    return mergeGeometries(parts);
  }

  function createRibPair(ribIndex, yLevel, halfWidth, depth, droop) {
    const parts = [];
    const floating = ribIndex >= 10;
    const falseRib = ribIndex >= 7 && ribIndex < 10;
    for (let side = -1; side <= 1; side += 2) {
      const p0 = [side * 0.020, yLevel, -0.044];
      const p1 = [side * halfWidth * 0.92, yLevel - droop * 0.25, -0.058];
      const p2 = [side * halfWidth, yLevel - droop * 0.65, depth * 0.35];
      const p3 = floating
        ? [side * halfWidth * 0.72, yLevel - droop * 0.85, depth * 0.12]
        : falseRib
          ? [side * halfWidth * 0.42, yLevel - droop * 0.82, depth * 0.86]
          : [side * 0.024, yLevel - droop, depth];
      parts.push(createTubeAlongBezier(
        [p0, p1, p2, p3],
        (t) => 0.0052 * (1.0 - 0.18 * t),
        18,
        8,
        { ellipseAspect: 1.65, stress: 0.2 }
      ));
    }
    return mergeGeometries(parts);
  }

  function createDiscFEMMesh(radiusX, radiusZ, height, radialRings, angularSegs, heightSegs) {
    const rx = radiusX || 0.024;
    const rz = radiusZ || 0.018;
    const h = height || 0.0112;
    const rRings = Math.max(4, (radialRings || 10) | 0);
    const aSegs = Math.max(16, (angularSegs || 36) | 0);
    const hSegs = Math.max(4, (heightSegs || 8) | 0);

    const kidneyPoint = (theta, fracR) => {
      // Kidney/bean indentation posteriorly at theta ≈ -PI/2 (sin ≈ -1)
      const backIndent = 0.22 * Math.exp(-Math.pow(Math.atan2(Math.sin(theta + PI * 0.5), Math.cos(theta + PI * 0.5)) / 0.55, 2.0));
      const rMod = (1.0 - backIndent) * fracR;
      return [Math.cos(theta) * rx * rMod, Math.sin(theta) * rz * rMod];
    };

    const evalVonMisesStress = (x, y, z, fracR) => {
      const nx = x / Math.max(rx, 1e-4);
      const nz = z / Math.max(rz, 1e-4);
      const ny = y / Math.max(h * 0.5, 1e-4);
      // Clinically authentic posterolateral annulus peak + hydrostatic nucleus core
      const plLeft = Math.exp(-((nx + 0.58) * (nx + 0.58) / 0.24 + (nz + 0.52) * (nz + 0.52) / 0.22));
      const plRight = Math.exp(-((nx - 0.58) * (nx - 0.58) / 0.24 + (nz + 0.52) * (nz + 0.52) / 0.22));
      const nucleus = 0.64 * Math.exp(-(nx * nx + nz * nz) * 2.1);
      const antRim = 0.48 * Math.max(0.0, nz) * fracR;
      const axialPeak = 0.85 + 0.15 * (1.0 - ny * ny);
      return MathLib.clamp((0.20 + 0.78 * Math.max(plLeft, plRight) + 0.40 * nucleus + 0.25 * antRim) * axialPeak, 0.08, 1.0);
    };

    const positions = [];
    const uvs = [];
    const stress = [];
    const indices = [];

    // Outer annulus wall
    const cols = aSegs + 1;
    for (let hi = 0; hi <= hSegs; hi++) {
      const v = hi / hSegs;
      const y = (v - 0.5) * h;
      const barrel = 1.0 + 0.08 * Math.sin(v * PI);
      for (let ai = 0; ai <= aSegs; ai++) {
        const u = ai / aSegs;
        const theta = u * TWO_PI;
        const [px, pz] = kidneyPoint(theta, barrel);
        positions.push(px, y, pz);
        uvs.push(u, v);
        stress.push(evalVonMisesStress(px, y, pz, 1.0));
      }
    }
    for (let hi = 0; hi < hSegs; hi++) {
      for (let ai = 0; ai < aSegs; ai++) {
        const a = hi * cols + ai;
        const b = a + 1;
        const d = (hi + 1) * cols + ai;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }

    // Top and bottom tessellated endplate caps with radial stress gradient
    const addCap = (ySign) => {
      const y = ySign * h * 0.5;
      const baseV = positions.length / 3;
      for (let ri = 0; ri <= rRings; ri++) {
        const frac = ri / rRings;
        for (let ai = 0; ai <= aSegs; ai++) {
          const u = ai / aSegs;
          const theta = u * TWO_PI;
          const [px, pz] = kidneyPoint(theta, Math.max(frac, 1e-4));
          positions.push(px, y, pz);
          uvs.push(0.5 + 0.5 * frac * Math.cos(theta), 0.5 + 0.5 * frac * Math.sin(theta));
          stress.push(evalVonMisesStress(px, y, pz, frac));
        }
      }
      for (let ri = 0; ri < rRings; ri++) {
        for (let ai = 0; ai < aSegs; ai++) {
          const a = baseV + ri * cols + ai;
          const b = a + 1;
          const d = baseV + (ri + 1) * cols + ai;
          const e = d + 1;
          if (ySign > 0) {
            indices.push(a, b, d, b, e, d);
          } else {
            indices.push(a, d, b, b, d, e);
          }
        }
      }
    };
    addCap(1.0);
    addCap(-1.0);

    return finalizeGeometry(positions, null, uvs, stress, indices);
  }

  function createCartilagePlateauFEMMesh(widthX, depthZ, thickness, gridX, gridZ) {
    const wx = widthX || 0.078;
    const dz = depthZ || 0.052;
    const th = thickness || 0.0055;
    const gx = Math.max(10, (gridX || 26) | 0);
    const gz = Math.max(8, (gridZ || 20) | 0);
    const cols = gx + 1;

    const evalTopY = (nx, nz) => {
      // Bi-condylar concave cups + central intercondylar eminence ridge
      const medialCup = -0.0032 * Math.exp(-((nx + 0.48) * (nx + 0.48) * 4.5 + nz * nz * 3.2));
      const lateralCup = -0.0026 * Math.exp(-((nx - 0.50) * (nx - 0.50) * 4.5 + nz * nz * 3.2));
      const ridge = 0.0036 * Math.exp(-(nx * nx * 24.0 + nz * nz * 3.5));
      const rimRoll = -0.0018 * Math.pow(Math.min(1.0, Math.hypot(nx, nz)), 3.0);
      return th * 0.5 + medialCup + lateralCup + ridge + rimRoll;
    };

    const evalContactStress = (nx, nz) => {
      const medialHot = 1.00 * Math.exp(-((nx + 0.48) * (nx + 0.48) * 6.5 + (nz - 0.05) * (nz - 0.05) * 5.2));
      const lateralHot = 0.82 * Math.exp(-((nx - 0.50) * (nx - 0.50) * 6.5 + (nz + 0.05) * (nz + 0.05) * 5.2));
      return MathLib.clamp(0.12 + Math.max(medialHot, lateralHot) * 0.88, 0.10, 1.0);
    };

    const positions = [];
    const uvs = [];
    const stress = [];
    const indices = [];

    // Top articular surface (elliptical rounded plateau)
    for (let j = 0; j <= gz; j++) {
      const v = j / gz;
      const nzRaw = v * 2.0 - 1.0;
      for (let i = 0; i <= gx; i++) {
        const u = i / gx;
        const nxRaw = u * 2.0 - 1.0;
        // Map square grid smoothly onto bi-condylar kidney disk
        const r = Math.hypot(nxRaw, nzRaw);
        const squeeze = r > 1e-5 ? Math.max(Math.abs(nxRaw), Math.abs(nzRaw)) / r : 1.0;
        const nx = nxRaw * squeeze;
        const nz = nzRaw * squeeze * (1.0 - 0.16 * Math.exp(-nx * nx * 12.0));
        positions.push(nx * wx * 0.5, evalTopY(nx, nz), nz * dz * 0.5);
        uvs.push(u, v);
        stress.push(evalContactStress(nx, nz));
      }
    }
    const topCount = positions.length / 3;
    for (let j = 0; j < gz; j++) {
      for (let i = 0; i < gx; i++) {
        const a = j * cols + i;
        const b = a + 1;
        const d = (j + 1) * cols + i;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }

    // Bottom subchondral plate
    for (let k = 0; k < topCount; k++) {
      positions.push(positions[k * 3], -th * 0.5, positions[k * 3 + 2]);
      uvs.push(uvs[k * 2], uvs[k * 2 + 1]);
      stress.push(stress[k] * 0.72);
    }
    for (let j = 0; j < gz; j++) {
      for (let i = 0; i < gx; i++) {
        const a = topCount + j * cols + i;
        const b = a + 1;
        const d = topCount + (j + 1) * cols + i;
        const e = d + 1;
        indices.push(a, b, d, b, e, d);
      }
    }

    // Perimeter rim stitching
    const stitchEdge = (idxList) => {
      for (let k = 0; k < idxList.length - 1; k++) {
        const t0 = idxList[k], t1 = idxList[k + 1];
        const b0 = topCount + t0, b1 = topCount + t1;
        indices.push(t0, t1, b0, t1, b1, b0);
      }
    };
    const topEdge = [], botEdge = [], leftEdge = [], rightEdge = [];
    for (let i = 0; i <= gx; i++) { topEdge.push(i); botEdge.push(gz * cols + (gx - i)); }
    for (let j = 0; j <= gz; j++) { rightEdge.push(j * cols + gx); leftEdge.push((gz - j) * cols); }
    stitchEdge(topEdge);
    stitchEdge(rightEdge);
    stitchEdge(botEdge);
    stitchEdge(leftEdge);

    return finalizeGeometry(positions, null, uvs, stress, indices);
  }

  function createHeartFourChamber(scale) {
    const s = scale || 1.0;
    // Left ventricle (conical apex pointing +X, -Y, +Z)
    const lv = transformGeometry(
      createDeformedSphere(0.036 * s, 20, 24, (nx, ny, nz) => {
        const taper = ny < 0 ? (1.0 + ny * 0.45) : (1.0 - ny * 0.12);
        const sulcus = 1.0 - 0.06 * Math.exp(-Math.pow(nx + 0.35, 2.0) * 14.0);
        return { rScale: Math.max(0.32, taper) * sulcus, offset: [ny < 0 ? -ny * 0.012 * s : 0, ny * 0.014 * s, 0] };
      }, () => 1.0),
      { translate: [0.012 * s, -0.012 * s, 0.004 * s], rotateXYZ: [0.12, 0.0, -0.26] }
    );

    // Right ventricle (anterior-right crescent wrap)
    const rv = transformGeometry(
      createDeformedSphere(0.030 * s, 18, 22, (nx, ny) => 1.0 + 0.14 * ny - 0.10 * Math.abs(nx), () => 0.85),
      { translate: [-0.014 * s, -0.008 * s, 0.014 * s], scale: [0.95, 1.15, 0.85] }
    );

    // Right atrium & Left atrium
    const ra = transformGeometry(
      createDeformedSphere(0.024 * s, 14, 18, null, () => 0.35),
      { translate: [-0.024 * s, 0.024 * s, 0.002 * s], scale: [0.95, 1.05, 0.92] }
    );
    const la = transformGeometry(
      createDeformedSphere(0.022 * s, 14, 18, null, () => 0.35),
      { translate: [0.014 * s, 0.028 * s, -0.014 * s], scale: [1.05, 0.92, 0.90] }
    );

    // Ascending aorta root + pulmonary trunk stub + SVC stub
    const aortaRoot = createTubeAlongBezier(
      [[0.0, 0.022 * s, 0.004 * s], [-0.004 * s, 0.056 * s, 0.006 * s], [0.006 * s, 0.072 * s, -0.012 * s]],
      0.0115 * s, 14, 10, { stress: 0.15 }
    );
    const pulmTrunk = createTubeAlongBezier(
      [[-0.008 * s, 0.018 * s, 0.020 * s], [0.004 * s, 0.048 * s, 0.016 * s], [0.022 * s, 0.054 * s, -0.006 * s]],
      0.010 * s, 12, 10, { stress: 0.15 }
    );
    const svcStub = createTubeAlongBezier(
      [[-0.024 * s, 0.028 * s, -0.002 * s], [-0.026 * s, 0.068 * s, -0.006 * s]],
      0.0085 * s, 8, 8, { stress: 0.10 }
    );

    return mergeGeometries([lv, rv, ra, la, aortaRoot, pulmTrunk, svcStub]);
  }

  function createBiLobedLiver(scale) {
    const s = scale || 1.0;
    return createDeformedSphere(0.068 * s, 22, 30, (nx, ny, nz) => {
      // Wedge shape: thick domed right lobe (-X), tapering left lobe (+X), concave visceral bottom
      const rightThick = nx < 0 ? 1.28 : (1.0 - 0.56 * nx);
      const flatBottom = ny < -0.15 ? 0.55 : 1.0;
      const falciformCrease = 1.0 - 0.12 * Math.exp(-Math.pow((nx - 0.16) / 0.14, 2.0));
      const dome = ny > 0 ? 1.0 + 0.16 * (1.0 - Math.abs(nx)) : 1.0;
      return {
        rScale: Math.max(0.28, rightThick * flatBottom * falciformCrease * dome),
        offset: [nx * 0.028 * s, (nx < 0 ? 0.008 : -0.010) * s * Math.abs(nx), nz * 0.008 * s],
      };
    }, (nx) => MathLib.clamp(0.4 + 0.3 * (-nx), 0.1, 0.9));
  }

  function createLungLobe(side, scale) {
    const s = scale || 1.0;
    const isLeft = side === 'left';
    const signX = isLeft ? 1.0 : -1.0;
    return createDeformedSphere(0.072 * s, 22, 28, (nx, ny, nz) => {
      // Conical apex (+Y), flat diaphragmatic base (-Y), convex costal, concave mediastinal
      const apexTaper = ny > 0.1 ? (1.0 - 0.42 * ny) : 1.0;
      const baseFlatten = ny < -0.55 ? 0.72 : 1.0;
      const medialFace = (nx * signX < -0.1) ? 0.78 : 1.06;
      // Left lung authentic cardiac notch (medial-inferior-anterior)
      let notch = 1.0;
      if (isLeft && nx < 0.05 && ny < 0.15 && nz > -0.2) {
        const d = Math.hypot(nx + 0.55, ny + 0.35, nz - 0.45);
        notch = 1.0 - 0.36 * Math.exp(-d * d * 3.8);
      }
      return {
        rScale: Math.max(0.35, apexTaper * baseFlatten * medialFace * notch),
        offset: [0, ny * 0.042 * s, nz * 0.012 * s],
      };
    }, (_, ny) => MathLib.clamp(0.5 - ny * 0.35, 0.15, 0.95));
  }

  function createKidneyBean(side, scale) {
    const s = scale || 1.0;
    const isLeft = side === 'left';
    const medialSign = isLeft ? -1.0 : 1.0;
    const body = createDeformedSphere(0.032 * s, 16, 22, (nx, ny, nz) => {
      const hilum = (nx * medialSign > 0.1 && Math.abs(ny) < 0.55)
        ? 1.0 - 0.42 * Math.exp(-(ny * ny * 7.0 + nz * nz * 4.0))
        : 1.0;
      return {
        rScale: hilum,
        offset: [nx * -0.005 * s, ny * 0.018 * s, nz * -0.008 * s],
      };
    }, () => 0.4);
    const pedicle = createCapsule(
      [medialSign * 0.012 * s, 0, 0],
      [medialSign * 0.036 * s, -0.004 * s, 0.006 * s],
      0.0045 * s, 0.004 * s, 8, 3, { stress: 0.25 }
    );
    return mergeGeometries([body, pedicle]);
  }

  function createCorticalHemisphere(side, latSegs, lonSegs) {
    const isLeft = side === 'left';
    const signX = isLeft ? 1.0 : -1.0;
    return createDeformedSphere(0.068, latSegs || 34, lonSegs || 40, (nx, ny, nz) => {
      // Flatten medial longitudinal fissure facing x = 0
      const medialWall = (nx * signX < -0.08) ? 0.30 : 1.0;
      // Temporal lobe ventrolateral bulge & occipital/frontal elongation
      const temporalBulge = (ny < 0.05 && ny > -0.65 && nx * signX > 0.15 && Math.abs(nz) < 0.55) ? 0.14 : 0.0;
      const flatBase = ny < -0.45 ? 0.72 : 1.0;

      // 3-octave curled gyri & sulci folding
      const f1 = Math.sin(nx * 14.0 + Math.cos(nz * 11.0) * 1.4) * Math.cos(ny * 13.0 + Math.sin(nx * 9.0));
      const f2 = Math.sin(nz * 22.0 - ny * 17.0 + f1 * 1.2);
      const gyralRidge = 1.0 - Math.pow(Math.abs(f1 * 0.65 + f2 * 0.35), 0.7);
      const foldAmp = medialWall < 0.5 ? 0.015 : 0.068;
      const foldR = 1.0 + (gyralRidge - 0.45) * foldAmp;

      return {
        rScale: Math.max(0.28, (0.94 + temporalBulge) * flatBase * foldR),
        offset: [
          nx * (medialWall < 0.5 ? -0.036 : 0.0) * signX,
          ny * -0.008,
          nz * 0.018,
        ],
      };
    }, (nx, ny, nz) => {
      const f1 = Math.sin(nx * 14.0 + Math.cos(nz * 11.0) * 1.4) * Math.cos(ny * 13.0 + Math.sin(nx * 9.0));
      const f2 = Math.sin(nz * 22.0 - ny * 17.0 + f1 * 1.2);
      return MathLib.clamp(1.0 - Math.pow(Math.abs(f1 * 0.65 + f2 * 0.35), 0.7), 0.05, 1.0);
    });
  }

  function createMitochondrion(length, radius) {
    const L = length || 0.11;
    const R = radius || 0.034;
    // Cutaway outer bean membrane
    const outer = transformGeometry(
      createCutawayShell(R, 18, 24, [-0.55, 1.45], R * 0.16),
      { scale: [L / (2.0 * R), 0.88, 0.92] }
    );

    // Folded serpentine cristae ribbons weaving inside matrix
    const cristaePts = [];
    const folds = 9;
    for (let i = 0; i <= folds; i++) {
      const t = i / folds;
      const x = (t - 0.5) * L * 0.72;
      const y = (i % 2 === 0 ? 1.0 : -1.0) * R * 0.46;
      const z = Math.sin(t * PI) * R * 0.12;
      cristaePts.push([x, y, z]);
    }
    const cristae = createTubeAlongBezier(cristaePts, R * 0.13, 36, 8, {
      ellipseAspect: 0.65,
      stress: 0.92,
    });

    return mergeGeometries([outer, cristae]);
  }

  function createTransmembraneChannel(type) {
    const kind = type || 'glut4';
    if (kind === 'insr') {
      // Y-shaped dimeric tyrosine kinase insulin receptor
      const stem = createCapsule([0, -0.020, 0], [0, 0.016, 0], 0.006, 0.007, 10, 3, { stress: 0.85 });
      const armL = createCapsule([0, 0.014, 0], [-0.016, 0.036, 0.004], 0.0055, 0.0085, 10, 3, { stress: 0.95 });
      const armR = createCapsule([0, 0.014, 0], [0.016, 0.036, -0.004], 0.0055, 0.0085, 10, 3, { stress: 0.95 });
      return mergeGeometries([stem, armL, armR]);
    }
    // GLUT4 barrel channel pore
    const barrel = createLathe([
      [0.011, -0.022, 0.5],
      [0.014, -0.012, 0.75],
      [0.010,  0.000, 0.95],
      [0.014,  0.012, 0.75],
      [0.011,  0.022, 0.5],
    ], 14);
    return barrel;
  }

  function createPhospholipidBilayer(radius, thickness) {
    const R = radius || 0.34;
    const thick = thickness || 0.020;
    const dome = createCutawayShell(R, 30, 44, [-0.55, 1.55], thick);
    const parts = [dome];

    // Sculpted hydrophilic head-group beads along both cutaway cross-section lips
    const azEdges = [-0.55, 1.55];
    const beadBase = createDeformedSphere(0.0068, 6, 8, null, () => 0.85);
    for (let e = 0; e < azEdges.length; e++) {
      const phi = azEdges[e];
      const sp = Math.sin(phi), cp = Math.cos(phi);
      for (let k = 1; k < 17; k++) {
        const theta = 0.14 + (k / 17) * (PI - 0.28);
        const st = Math.sin(theta), ct = Math.cos(theta);
        parts.push(transformGeometry(beadBase, {
          translate: [st * sp * R, ct * R, st * cp * R],
        }));
        parts.push(transformGeometry(beadBase, {
          translate: [st * sp * (R - thick), ct * (R - thick), st * cp * (R - thick)],
        }));
      }
    }

    // Embedded GLUT4 & INSR transmembrane channels on membrane wall
    const glut4 = createTransmembraneChannel('glut4');
    const insr = createTransmembraneChannel('insr');
    const channelSpecs = [
      { mesh: glut4, phi: -0.62, theta: 1.48 },
      { mesh: glut4, phi: -0.78, theta: 1.75 },
      { mesh: glut4, phi: 1.62,  theta: 1.50 },
      { mesh: glut4, phi: 1.78,  theta: 1.80 },
      { mesh: insr,  phi: -0.68, theta: 1.15 },
      { mesh: insr,  phi: 1.66,  theta: 1.18 },
    ];
    for (let i = 0; i < channelSpecs.length; i++) {
      const cs = channelSpecs[i];
      const st = Math.sin(cs.theta), ct = Math.cos(cs.theta);
      const nx = st * Math.sin(cs.phi), ny = ct, nz = st * Math.cos(cs.phi);
      parts.push(orientUnitYToSegment(
        cs.mesh,
        [nx * (R - thick * 0.5), ny * (R - thick * 0.5), nz * (R - thick * 0.5)],
        [nx * (R + 0.04), ny * (R + 0.04), nz * (R + 0.04)]
      ));
    }

    return mergeGeometries(parts);
  }

  function createDoubleHelix(turns, radius, height, basePairs) {
    const nTurns = turns || 3.5;
    const rad = radius || 0.022;
    const H = height || 0.13;
    const pairs = Math.max(8, (basePairs || 20) | 0);

    const strandA = [];
    const strandB = [];
    const steps = pairs * 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = t * nTurns * TWO_PI;
      const y = (t - 0.5) * H;
      strandA.push([Math.cos(a) * rad, y, Math.sin(a) * rad]);
      strandB.push([Math.cos(a + PI) * rad, y, Math.sin(a + PI) * rad]);
    }

    const parts = [
      createTubeAlongBezier(strandA, 0.0034, 44, 8, { stress: 0.75 }),
      createTubeAlongBezier(strandB, 0.0034, 44, 8, { stress: 0.75 }),
    ];

    for (let i = 1; i < pairs; i++) {
      const t = i / pairs;
      const a = t * nTurns * TWO_PI;
      const y = (t - 0.5) * H;
      const p0 = [Math.cos(a) * rad, y, Math.sin(a) * rad];
      const p1 = [Math.cos(a + PI) * rad, y, Math.sin(a + PI) * rad];
      parts.push(createCapsule(p0, p1, 0.0020, 0.0020, 6, 2, { stress: i % 3 === 0 ? 1.0 : 0.45 }));
    }

    return mergeGeometries(parts);
  }

  function createStudioFloorGrid(radius, rings, radialLines) {
    const R = radius || 1.65;
    const nRings = Math.max(4, (rings || 6) | 0);
    const segs = Math.max(24, (radialLines || 16) * 3);
    const cols = segs + 1;
    const positions = [];
    const normals = [];
    const uvs = [];
    const stress = [];
    const indices = [];

    const ringSteps = nRings * 4;
    for (let ri = 0; ri <= ringSteps; ri++) {
      const frac = ri / ringSteps;
      const rad = frac * R;
      const isMajorRing = ri > 0 && ri % 4 === 0;
      for (let si = 0; si <= segs; si++) {
        const u = si / segs;
        const theta = u * TWO_PI;
        const isAxis = si % (segs / 4) === 0;
        positions.push(Math.cos(theta) * rad, 0.0, Math.sin(theta) * rad);
        normals.push(0.0, 1.0, 0.0);
        uvs.push(0.5 + 0.5 * frac * Math.cos(theta), 0.5 + 0.5 * frac * Math.sin(theta));
        const fade = Math.max(0.0, 1.0 - frac * 0.85);
        stress.push((isMajorRing ? 0.72 : (isAxis ? 0.42 : 0.0)) * fade);
      }
    }

    for (let ri = 0; ri < ringSteps; ri++) {
      for (let si = 0; si < segs; si++) {
        const a = ri * cols + si;
        const b = a + 1;
        const d = (ri + 1) * cols + si;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }

    return finalizeGeometry(positions, normals, uvs, stress, indices);
  }

  function createPelvisHalf(side) {
    const s = side === 'left' ? 1.0 : -1.0;
    const wing = transformGeometry(
      createDeformedSphere(0.072, 14, 18, (nx, ny, nz) => {
        const flare = 1.0 + 0.25 * ny;
        return { rScale: Math.max(0.4, flare), offset: [nx * -0.025, ny * 0.015, nz * 0.012] };
      }, () => 0.35),
      { translate: [s * 0.095, 0.955, -0.012], rotateXYZ: [0.15, s * -0.45, s * -0.32], scale: [0.38, 1.15, 0.92] }
    );
    const pubis = createCapsule([s * 0.088, 0.885, 0.005], [s * 0.010, 0.865, 0.056], 0.012, 0.011, 10, 3, { stress: 0.3 });
    const ischium = createCapsule([s * 0.092, 0.895, -0.008], [s * 0.062, 0.835, -0.022], 0.014, 0.012, 10, 3, { stress: 0.3 });
    const socket = transformGeometry(
      createDeformedSphere(0.028, 10, 14, null, () => 0.55),
      { translate: [s * 0.098, 0.898, 0.0] }
    );
    return mergeGeometries([wing, pubis, ischium, socket]);
  }

  function createCranium() {
    const vault = transformGeometry(
      createDeformedSphere(0.082, 20, 26, (nx, ny, nz) => {
        // Cranial vault ovoid + subtle brow ridge & facial taper anteriorly
        const faceTaper = (nz > 0.2 && ny < 0.1) ? 0.82 : 1.0;
        const brow = (nz > 0.65 && Math.abs(ny - 0.12) < 0.18) ? 1.06 : 1.0;
        const orbit = (nz > 0.72 && Math.abs(ny + 0.04) < 0.16 && Math.abs(Math.abs(nx) - 0.34) < 0.18) ? 0.86 : 1.0;
        return {
          rScale: faceTaper * brow * orbit,
          offset: [0, ny * 0.014, nz * 0.014],
        };
      }, () => 0.25),
      { translate: [0.0, 1.648, 0.006] }
    );
    const maxilla = transformGeometry(
      createDeformedSphere(0.046, 12, 16, null, () => 0.22),
      { translate: [0.0, 1.588, 0.046], scale: [1.05, 0.88, 0.82] }
    );
    return mergeGeometries([vault, maxilla]);
  }

  function createMandible() {
    const jawPts = [
      [-0.052, 1.592, 0.012],
      [-0.048, 1.548, 0.032],
      [-0.026, 1.530, 0.070],
      [ 0.000, 1.526, 0.080],
      [ 0.026, 1.530, 0.070],
      [ 0.048, 1.548, 0.032],
      [ 0.052, 1.592, 0.012],
    ];
    return createTubeAlongBezier(jawPts, 0.011, 22, 10, { ellipseAspect: 1.25, stress: 0.20 });
  }

  function createDermalBody(heightScale, massScale, fatScale) {
    const hS = heightScale || 1.0;
    const mS = massScale || 1.0;
    const fS = fatScale || 1.0;
    const wS = Math.sqrt(Math.max(0.65, mS)) * (0.94 + 0.06 * fS);
    const dS = Math.sqrt(Math.max(0.65, mS)) * (0.92 + 0.10 * fS);

    // Cohesive sculpted head + neck + torso + pelvis loft
    const torso = createLoftedSpline([
      { y: 0.82 * hS, cx: 0, cz: -0.005, rx: 0.125 * wS, rz: 0.095 * dS, backGroove: 0.10 },
      { y: 0.91 * hS, cx: 0, cz: -0.008, rx: 0.168 * wS, rz: 0.112 * dS, backGroove: 0.14 },
      { y: 1.04 * hS, cx: 0, cz:  0.002, rx: 0.144 * wS, rz: 0.102 * dS, backGroove: 0.16, frontFlatness: 0.08 },
      { y: 1.20 * hS, cx: 0, cz:  0.008, rx: 0.166 * wS, rz: 0.118 * dS, backGroove: 0.14, frontFlatness: 0.10 },
      { y: 1.34 * hS, cx: 0, cz:  0.008, rx: 0.194 * wS, rz: 0.122 * dS, backGroove: 0.12, frontFlatness: 0.14 },
      { y: 1.44 * hS, cx: 0, cz: -0.002, rx: 0.215 * wS, rz: 0.096 * dS, backGroove: 0.08 },
      { y: 1.49 * hS, cx: 0, cz: -0.004, rx: 0.064 * wS, rz: 0.062 * dS },
      { y: 1.54 * hS, cx: 0, cz:  0.002, rx: 0.060 * wS, rz: 0.060 * dS },
      { y: 1.61 * hS, cx: 0, cz:  0.012, rx: 0.076,      rz: 0.096 },
      { y: 1.69 * hS, cx: 0, cz:  0.006, rx: 0.078,      rz: 0.096 },
      { y: 1.75 * hS, cx: 0, cz:  0.000, rx: 0.014,      rz: 0.014 },
    ], 30, { verticalSubdivisions: 3, capEnds: true });

    const parts = [torso];

    // Bilateral sculpted legs (hip -> thigh -> knee -> calf -> ankle -> foot)
    for (let side = -1; side <= 1; side += 2) {
      const leg = createLoftedSpline([
        { y: 0.03 * hS, cx: side * 0.095, cz:  0.015, rx: 0.044,       rz: 0.064 },
        { y: 0.09 * hS, cx: side * 0.095, cz:  0.000, rx: 0.038 * wS,  rz: 0.042 * dS },
        { y: 0.28 * hS, cx: side * 0.098, cz: -0.008, rx: 0.056 * wS,  rz: 0.060 * dS },
        { y: 0.48 * hS, cx: side * 0.095, cz:  0.006, rx: 0.054 * wS,  rz: 0.058 * dS },
        { y: 0.68 * hS, cx: side * 0.098, cz:  0.002, rx: 0.076 * wS,  rz: 0.080 * dS },
        { y: 0.89 * hS, cx: side * 0.092, cz: -0.006, rx: 0.086 * wS,  rz: 0.092 * dS },
      ], 20, { verticalSubdivisions: 2, capEnds: true });
      const foot = transformGeometry(
        createDeformedSphere(0.052, 10, 14),
        { translate: [side * 0.095, 0.030 * hS, 0.055], scale: [0.82, 0.56, 2.05] }
      );
      parts.push(leg, foot);

      // Bilateral sculpted arms (deltoid -> upper arm -> elbow -> forearm -> wrist -> hand)
      const arm = createLoftedSpline([
        { y: 0.78 * hS, cx: side * 0.262, cz:  0.022, rx: 0.022,       rz: 0.036 },
        { y: 0.87 * hS, cx: side * 0.255, cz:  0.018, rx: 0.028 * wS,  rz: 0.028 * dS },
        { y: 1.02 * hS, cx: side * 0.244, cz:  0.002, rx: 0.042 * wS,  rz: 0.042 * dS },
        { y: 1.13 * hS, cx: side * 0.235, cz: -0.008, rx: 0.040 * wS,  rz: 0.040 * dS },
        { y: 1.29 * hS, cx: side * 0.220, cz: -0.006, rx: 0.050 * wS,  rz: 0.052 * dS },
        { y: 1.43 * hS, cx: side * 0.200, cz: -0.004, rx: 0.056 * wS,  rz: 0.058 * dS },
      ], 18, { verticalSubdivisions: 2, capEnds: true });
      parts.push(arm);
    }

    return mergeGeometries(parts);
  }

  const AnatomyGeom = {
    finalizeGeometry,
    computeSmoothNormals,
    transformGeometry,
    mergeGeometries,
    createLathe,
    createLoftedSpline,
    createTubeAlongBezier,
    createDeformedSphere,
    createCapsule,
    createMuscleBelly,
    createArrowVector,
    createCutawayShell,
    createVertebra,
    createRibPair,
    createDiscFEMMesh,
    createCartilagePlateauFEMMesh,
    createHeartFourChamber,
    createBiLobedLiver,
    createLungLobe,
    createKidneyBean,
    createCorticalHemisphere,
    createMitochondrion,
    createTransmembraneChannel,
    createPhospholipidBilayer,
    createDoubleHelix,
    createStudioFloorGrid,
    createPelvisHalf,
    createCranium,
    createMandible,
    createDermalBody,
  };

  if (typeof root !== 'undefined' && root) {
    root.HWMStudio = root.HWMStudio || {};
    root.HWMStudio.AnatomyGeom = AnatomyGeom;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AnatomyGeom;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
