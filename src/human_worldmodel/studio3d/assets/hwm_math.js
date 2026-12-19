(function (root) {
  'use strict';

  const DEG2RAD = Math.PI / 180.0;
  const RAD2DEG = 180.0 / Math.PI;

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-12), 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
  }

  function shortestAngleDelta(fromRad, toRad) {
    let diff = (toRad - fromRad) % (Math.PI * 2.0);
    if (diff > Math.PI) diff -= Math.PI * 2.0;
    if (diff < -Math.PI) diff += Math.PI * 2.0;
    return diff;
  }

  const Vec3 = {
    create(x, y, z) {
      const out = new Float32Array(3);
      out[0] = x || 0.0;
      out[1] = y || 0.0;
      out[2] = z || 0.0;
      return out;
    },
    clone(a) {
      const out = new Float32Array(3);
      out[0] = a[0];
      out[1] = a[1];
      out[2] = a[2];
      return out;
    },
    copy(out, a) {
      out[0] = a[0];
      out[1] = a[1];
      out[2] = a[2];
      return out;
    },
    set(out, x, y, z) {
      out[0] = x;
      out[1] = y;
      out[2] = z;
      return out;
    },
    add(a, b, out) {
      const o = out || new Float32Array(3);
      o[0] = a[0] + b[0];
      o[1] = a[1] + b[1];
      o[2] = a[2] + b[2];
      return o;
    },
    sub(a, b, out) {
      const o = out || new Float32Array(3);
      o[0] = a[0] - b[0];
      o[1] = a[1] - b[1];
      o[2] = a[2] - b[2];
      return o;
    },
    scale(a, s, out) {
      const o = out || new Float32Array(3);
      o[0] = a[0] * s;
      o[1] = a[1] * s;
      o[2] = a[2] * s;
      return o;
    },
    scaleAndAdd(a, b, s, out) {
      const o = out || new Float32Array(3);
      o[0] = a[0] + b[0] * s;
      o[1] = a[1] + b[1] * s;
      o[2] = a[2] + b[2] * s;
      return o;
    },
    dot(a, b) {
      return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    },
    cross(a, b, out) {
      const o = out || new Float32Array(3);
      const ax = a[0], ay = a[1], az = a[2];
      const bx = b[0], by = b[1], bz = b[2];
      o[0] = ay * bz - az * by;
      o[1] = az * bx - ax * bz;
      o[2] = ax * by - ay * bx;
      return o;
    },
    lengthSq(a) {
      return a[0] * a[0] + a[1] * a[1] + a[2] * a[2];
    },
    length(a) {
      return Math.hypot(a[0], a[1], a[2]);
    },
    distance(a, b) {
      return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    },
    normalize(a, out) {
      const o = out || new Float32Array(3);
      const ax = a[0], ay = a[1], az = a[2];
      if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az)) {
        o[0] = 0.0;
        o[1] = 0.0;
        o[2] = 0.0;
        return o;
      }
      const maxAbs = Math.max(Math.abs(ax), Math.abs(ay), Math.abs(az));
      if (maxAbs < 1e-12) {
        o[0] = 0.0;
        o[1] = 0.0;
        o[2] = 0.0;
        return o;
      }
      const sx = ax / maxAbs;
      const sy = ay / maxAbs;
      const sz = az / maxAbs;
      const len = Math.hypot(sx, sy, sz);
      if (!Number.isFinite(len) || len < 1e-12) {
        o[0] = 0.0;
        o[1] = 0.0;
        o[2] = 0.0;
        return o;
      }
      const inv = 1.0 / len;
      o[0] = sx * inv;
      o[1] = sy * inv;
      o[2] = sz * inv;
      return o;
    },
    lerp(a, b, t, out) {
      const o = out || new Float32Array(3);
      o[0] = a[0] + (b[0] - a[0]) * t;
      o[1] = a[1] + (b[1] - a[1]) * t;
      o[2] = a[2] + (b[2] - a[2]) * t;
      return o;
    },
    negate(a, out) {
      const o = out || new Float32Array(3);
      o[0] = -a[0];
      o[1] = -a[1];
      o[2] = -a[2];
      return o;
    },
    min(a, b, out) {
      const o = out || new Float32Array(3);
      o[0] = Math.min(a[0], b[0]);
      o[1] = Math.min(a[1], b[1]);
      o[2] = Math.min(a[2], b[2]);
      return o;
    },
    max(a, b, out) {
      const o = out || new Float32Array(3);
      o[0] = Math.max(a[0], b[0]);
      o[1] = Math.max(a[1], b[1]);
      o[2] = Math.max(a[2], b[2]);
      return o;
    },
    transformMat4(v, m, out) {
      const o = out || new Float32Array(3);
      const x = v[0], y = v[1], z = v[2];
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      const invW = Math.abs(w) > 1e-12 ? 1.0 / w : 1.0;
      o[0] = (m[0] * x + m[4] * y + m[8] * z + m[12]) * invW;
      o[1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) * invW;
      o[2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) * invW;
      return o;
    },
    transformMat3(v, m3, out) {
      const o = out || new Float32Array(3);
      const x = v[0], y = v[1], z = v[2];
      o[0] = m3[0] * x + m3[3] * y + m3[6] * z;
      o[1] = m3[1] * x + m3[4] * y + m3[7] * z;
      o[2] = m3[2] * x + m3[5] * y + m3[8] * z;
      return o;
    },
  };

  const Quat = {
    identity(out) {
      const o = out || new Float32Array(4);
      o[0] = 0.0;
      o[1] = 0.0;
      o[2] = 0.0;
      o[3] = 1.0;
      return o;
    },
    normalize(q, out) {
      const o = out || new Float32Array(4);
      const len = Math.hypot(q[0], q[1], q[2], q[3]);
      if (len < 1e-12) {
        o[0] = 0.0; o[1] = 0.0; o[2] = 0.0; o[3] = 1.0;
        return o;
      }
      const inv = 1.0 / len;
      o[0] = q[0] * inv;
      o[1] = q[1] * inv;
      o[2] = q[2] * inv;
      o[3] = q[3] * inv;
      return o;
    },
    fromAxisAngle(axis, rad, out) {
      const o = out || new Float32Array(4);
      const len = Math.hypot(axis[0], axis[1], axis[2]);
      if (len < 1e-12) {
        o[0] = 0.0; o[1] = 0.0; o[2] = 0.0; o[3] = 1.0;
        return o;
      }
      const half = rad * 0.5;
      const s = Math.sin(half) / len;
      o[0] = axis[0] * s;
      o[1] = axis[1] * s;
      o[2] = axis[2] * s;
      o[3] = Math.cos(half);
      return o;
    },
    fromEulerXYZ(rx, ry, rz, out) {
      const o = out || new Float32Array(4);
      const cx = Math.cos(rx * 0.5), sx = Math.sin(rx * 0.5);
      const cy = Math.cos(ry * 0.5), sy = Math.sin(ry * 0.5);
      const cz = Math.cos(rz * 0.5), sz = Math.sin(rz * 0.5);
      o[0] = sx * cy * cz + cx * sy * sz;
      o[1] = cx * sy * cz - sx * cy * sz;
      o[2] = cx * cy * sz + sx * sy * cz;
      o[3] = cx * cy * cz - sx * sy * sz;
      return o;
    },
    multiply(a, b, out) {
      const o = out || new Float32Array(4);
      const ax = a[0], ay = a[1], az = a[2], aw = a[3];
      const bx = b[0], by = b[1], bz = b[2], bw = b[3];
      o[0] = aw * bx + ax * bw + ay * bz - az * by;
      o[1] = aw * by - ax * bz + ay * bw + az * bx;
      o[2] = aw * bz + ax * by - ay * bx + az * bw;
      o[3] = aw * bw - ax * bx - ay * by - az * bz;
      return o;
    },
    slerp(a, b, t, out) {
      const o = out || new Float32Array(4);
      const ax = a[0], ay = a[1], az = a[2], aw = a[3];
      let bx = b[0], by = b[1], bz = b[2], bw = b[3];
      let cosom = ax * bx + ay * by + az * bz + aw * bw;
      if (cosom < 0.0) {
        cosom = -cosom;
        bx = -bx; by = -by; bz = -bz; bw = -bw;
      }
      let s0, s1;
      if (cosom > 0.9995) {
        s0 = 1.0 - t;
        s1 = t;
      } else {
        const omega = Math.acos(clamp(cosom, -1.0, 1.0));
        const sinom = Math.sin(omega);
        s0 = Math.sin((1.0 - t) * omega) / sinom;
        s1 = Math.sin(t * omega) / sinom;
      }
      o[0] = s0 * ax + s1 * bx;
      o[1] = s0 * ay + s1 * by;
      o[2] = s0 * az + s1 * bz;
      o[3] = s0 * aw + s1 * bw;
      return Quat.normalize(o, o);
    },
  };

  const Mat4 = {
    identity(out) {
      const o = out || new Float32Array(16);
      o.fill(0.0);
      o[0] = 1.0; o[5] = 1.0; o[10] = 1.0; o[15] = 1.0;
      return o;
    },
    clone(m) {
      return new Float32Array(m);
    },
    copy(out, m) {
      out.set(m);
      return out;
    },
    multiply(a, b, out) {
      const o = out || new Float32Array(16);
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
      const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
      const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
      const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

      const b00 = b[0], b01 = b[1], b02 = b[2], b03 = b[3];
      const b10 = b[4], b11 = b[5], b12 = b[6], b13 = b[7];
      const b20 = b[8], b21 = b[9], b22 = b[10], b23 = b[11];
      const b30 = b[12], b31 = b[13], b32 = b[14], b33 = b[15];

      o[0] = a00 * b00 + a10 * b01 + a20 * b02 + a30 * b03;
      o[1] = a01 * b00 + a11 * b01 + a21 * b02 + a31 * b03;
      o[2] = a02 * b00 + a12 * b01 + a22 * b02 + a32 * b03;
      o[3] = a03 * b00 + a13 * b01 + a23 * b02 + a33 * b03;

      o[4] = a00 * b10 + a10 * b11 + a20 * b12 + a30 * b13;
      o[5] = a01 * b10 + a11 * b11 + a21 * b12 + a31 * b13;
      o[6] = a02 * b10 + a12 * b11 + a22 * b12 + a32 * b13;
      o[7] = a03 * b10 + a13 * b11 + a23 * b12 + a33 * b13;

      o[8] = a00 * b20 + a10 * b21 + a20 * b22 + a30 * b23;
      o[9] = a01 * b20 + a11 * b21 + a21 * b22 + a31 * b23;
      o[10] = a02 * b20 + a12 * b21 + a22 * b22 + a32 * b23;
      o[11] = a03 * b20 + a13 * b21 + a23 * b22 + a33 * b23;

      o[12] = a00 * b30 + a10 * b31 + a20 * b32 + a30 * b33;
      o[13] = a01 * b30 + a11 * b31 + a21 * b32 + a31 * b33;
      o[14] = a02 * b30 + a12 * b31 + a22 * b32 + a32 * b33;
      o[15] = a03 * b30 + a13 * b31 + a23 * b32 + a33 * b33;
      return o;
    },
    perspective(fovYRad, aspect, near, far, out) {
      const o = out || new Float32Array(16);
      const safeAspect = Math.max(aspect || 1.0, 1e-4);
      const safeNear = Math.max(near || 0.01, 1e-4);
      const safeFar = Math.max(far || 100.0, safeNear + 0.01);
      const f = 1.0 / Math.tan(clamp(fovYRad, 0.05, Math.PI - 0.05) * 0.5);
      const nf = 1.0 / (safeNear - safeFar);
      o.fill(0.0);
      o[0] = f / safeAspect;
      o[5] = f;
      o[10] = (safeFar + safeNear) * nf;
      o[11] = -1.0;
      o[14] = 2.0 * safeFar * safeNear * nf;
      return o;
    },
    lookAt(eye, target, up, out) {
      const o = out || new Float32Array(16);
      let zx = eye[0] - target[0];
      let zy = eye[1] - target[1];
      let zz = eye[2] - target[2];
      let len = Math.hypot(zx, zy, zz);
      if (len < 1e-12) {
        zz = 1.0;
      } else {
        zx /= len; zy /= len; zz /= len;
      }

      let ux = up[0], uy = up[1], uz = up[2];
      const upLen = Math.hypot(ux, uy, uz);
      if (upLen < 1e-12) {
        ux = 0.0; uy = 1.0; uz = 0.0;
      } else {
        ux /= upLen; uy /= upLen; uz /= upLen;
      }
      if (Math.abs(zx * ux + zy * uy + zz * uz) > 0.999) {
        ux = 0.0; uy = 0.0; uz = 1.0;
      }

      let xx = uy * zz - uz * zy;
      let xy = uz * zx - ux * zz;
      let xz = ux * zy - uy * zx;
      len = Math.hypot(xx, xy, xz);
      if (len < 1e-12) {
        xx = 1.0; xy = 0.0; xz = 0.0;
      } else {
        xx /= len; xy /= len; xz /= len;
      }

      const yx = zy * xz - zz * xy;
      const yy = zz * xx - zx * xz;
      const yz = zx * xy - zy * xx;

      o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0.0;
      o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0.0;
      o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0.0;
      o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
      o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
      o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
      o[15] = 1.0;
      return o;
    },
    invert(m, out) {
      const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
      const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
      const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
      const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

      const b00 = a00 * a11 - a01 * a10;
      const b01 = a00 * a12 - a02 * a10;
      const b02 = a00 * a13 - a03 * a10;
      const b03 = a01 * a12 - a02 * a11;
      const b04 = a01 * a13 - a03 * a11;
      const b05 = a02 * a13 - a03 * a12;
      const b06 = a20 * a31 - a21 * a30;
      const b07 = a20 * a32 - a22 * a30;
      const b08 = a20 * a33 - a23 * a30;
      const b09 = a21 * a32 - a22 * a31;
      const b10 = a21 * a33 - a23 * a31;
      const b11 = a22 * a33 - a23 * a32;

      const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (Math.abs(det) < 1e-12) return null;
      const invDet = 1.0 / det;
      const o = out || new Float32Array(16);

      o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * invDet;
      o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * invDet;
      o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * invDet;
      o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * invDet;
      o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * invDet;
      o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * invDet;
      o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * invDet;
      o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * invDet;
      o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * invDet;
      o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * invDet;
      o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * invDet;
      o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * invDet;
      o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * invDet;
      o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * invDet;
      o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * invDet;
      o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * invDet;
      return o;
    },
    transpose(m, out) {
      const o = out || new Float32Array(16);
      const m01 = m[1], m02 = m[2], m03 = m[3];
      const m12 = m[6], m13 = m[7], m23 = m[11];
      if (o !== m) {
        o[0] = m[0]; o[5] = m[5]; o[10] = m[10]; o[15] = m[15];
      }
      o[1] = m[4]; o[4] = m01;
      o[2] = m[8]; o[8] = m02;
      o[3] = m[12]; o[12] = m03;
      o[6] = m[9]; o[9] = m12;
      o[7] = m[13]; o[13] = m13;
      o[11] = m[14]; o[14] = m23;
      return o;
    },
    normalMatrix3(modelMat4, outMat3) {
      const o = outMat3 || new Float32Array(9);
      const a00 = modelMat4[0], a01 = modelMat4[1], a02 = modelMat4[2];
      const a10 = modelMat4[4], a11 = modelMat4[5], a12 = modelMat4[6];
      const a20 = modelMat4[8], a21 = modelMat4[9], a22 = modelMat4[10];

      const fallbackUpper = () => {
        const maxU = Math.max(
          Math.abs(a00), Math.abs(a01), Math.abs(a02),
          Math.abs(a10), Math.abs(a11), Math.abs(a12),
          Math.abs(a20), Math.abs(a21), Math.abs(a22)
        );
        if (!Number.isFinite(maxU) || maxU < 1e-12) {
          o[0] = 1.0; o[1] = 0.0; o[2] = 0.0;
          o[3] = 0.0; o[4] = 1.0; o[5] = 0.0;
          o[6] = 0.0; o[7] = 0.0; o[8] = 1.0;
          return o;
        }
        const invU = 1.0 / maxU;
        o[0] = a00 * invU; o[1] = a01 * invU; o[2] = a02 * invU;
        o[3] = a10 * invU; o[4] = a11 * invU; o[5] = a12 * invU;
        o[6] = a20 * invU; o[7] = a21 * invU; o[8] = a22 * invU;
        return o;
      };

      const c00 = a11 * a22 - a12 * a21;
      const c01 = -(a10 * a22 - a12 * a20);
      const c02 = a10 * a21 - a11 * a20;
      const c10 = -(a01 * a22 - a02 * a21);
      const c11 = a00 * a22 - a02 * a20;
      const c12 = -(a00 * a21 - a01 * a20);
      const c20 = a01 * a12 - a02 * a11;
      const c21 = -(a00 * a12 - a02 * a10);
      const c22 = a00 * a11 - a01 * a10;

      const det = a00 * c00 + a01 * c01 + a02 * c02;
      if (!Number.isFinite(det) || Math.abs(det) < 1e-12) {
        return fallbackUpper();
      }
      const invDet = 1.0 / det;
      // transpose(inverse(A)) in column-major == cofactor matrix / det
      o[0] = c00 * invDet; o[1] = c01 * invDet; o[2] = c02 * invDet;
      o[3] = c10 * invDet; o[4] = c11 * invDet; o[5] = c12 * invDet;
      o[6] = c20 * invDet; o[7] = c21 * invDet; o[8] = c22 * invDet;
      for (let k = 0; k < 9; k++) {
        if (!Number.isFinite(o[k])) {
          return fallbackUpper();
        }
      }
      return o;
    },
    fromTranslation(v, out) {
      const o = Mat4.identity(out);
      o[12] = v[0]; o[13] = v[1]; o[14] = v[2];
      return o;
    },
    fromScaling(v, out) {
      const o = Mat4.identity(out);
      o[0] = v[0]; o[5] = v[1]; o[10] = v[2];
      return o;
    },
    fromRotationX(rad, out) {
      const o = Mat4.identity(out);
      const c = Math.cos(rad), s = Math.sin(rad);
      o[5] = c; o[6] = s;
      o[9] = -s; o[10] = c;
      return o;
    },
    fromRotationY(rad, out) {
      const o = Mat4.identity(out);
      const c = Math.cos(rad), s = Math.sin(rad);
      o[0] = c; o[2] = -s;
      o[8] = s; o[10] = c;
      return o;
    },
    fromRotationZ(rad, out) {
      const o = Mat4.identity(out);
      const c = Math.cos(rad), s = Math.sin(rad);
      o[0] = c; o[1] = s;
      o[4] = -s; o[5] = c;
      return o;
    },
    fromQuat(q, out) {
      const o = out || new Float32Array(16);
      const x = q[0], y = q[1], z = q[2], w = q[3];
      const x2 = x + x, y2 = y + y, z2 = z + z;
      const xx = x * x2, xy = x * y2, xz = x * z2;
      const yy = y * y2, yz = y * z2, zz = z * z2;
      const wx = w * x2, wy = w * y2, wz = w * z2;
      o[0] = 1.0 - (yy + zz); o[1] = xy + wz;         o[2] = xz - wy;         o[3] = 0.0;
      o[4] = xy - wz;         o[5] = 1.0 - (xx + zz); o[6] = yz + wx;         o[7] = 0.0;
      o[8] = xz + wy;         o[9] = yz - wx;         o[10] = 1.0 - (xx + yy); o[11] = 0.0;
      o[12] = 0.0;            o[13] = 0.0;            o[14] = 0.0;            o[15] = 1.0;
      return o;
    },
    translate(m, v, out) {
      const t = Mat4.fromTranslation(v);
      return Mat4.multiply(m, t, out);
    },
    scale(m, v, out) {
      const s = Mat4.fromScaling(v);
      return Mat4.multiply(m, s, out);
    },
    rotateX(m, rad, out) {
      return Mat4.multiply(m, Mat4.fromRotationX(rad), out);
    },
    rotateY(m, rad, out) {
      return Mat4.multiply(m, Mat4.fromRotationY(rad), out);
    },
    rotateZ(m, rad, out) {
      return Mat4.multiply(m, Mat4.fromRotationZ(rad), out);
    },
    composeTRS(translation, rotation, scale, out) {
      const o = out || new Float32Array(16);
      let q;
      if (!rotation) {
        q = [0.0, 0.0, 0.0, 1.0];
      } else if (rotation.length === 4) {
        q = rotation;
      } else {
        q = Quat.fromEulerXYZ(rotation[0] || 0.0, rotation[1] || 0.0, rotation[2] || 0.0);
      }
      const x = q[0], y = q[1], z = q[2], w = q[3];
      const x2 = x + x, y2 = y + y, z2 = z + z;
      const xx = x * x2, xy = x * y2, xz = x * z2;
      const yy = y * y2, yz = y * z2, zz = z * z2;
      const wx = w * x2, wy = w * y2, wz = w * z2;
      const sx = scale ? scale[0] : 1.0;
      const sy = scale ? scale[1] : 1.0;
      const sz = scale ? scale[2] : 1.0;

      o[0] = (1.0 - (yy + zz)) * sx;
      o[1] = (xy + wz) * sx;
      o[2] = (xz - wy) * sx;
      o[3] = 0.0;

      o[4] = (xy - wz) * sy;
      o[5] = (1.0 - (xx + zz)) * sy;
      o[6] = (yz + wx) * sy;
      o[7] = 0.0;

      o[8] = (xz + wy) * sz;
      o[9] = (yz - wx) * sz;
      o[10] = (1.0 - (xx + yy)) * sz;
      o[11] = 0.0;

      o[12] = translation ? translation[0] : 0.0;
      o[13] = translation ? translation[1] : 0.0;
      o[14] = translation ? translation[2] : 0.0;
      o[15] = 1.0;
      return o;
    },
  };

  const Ray = {
    unproject(clientX, clientY, viewportRect, invViewProj) {
      const w = Math.max(viewportRect.width || 1.0, 1.0);
      const h = Math.max(viewportRect.height || 1.0, 1.0);
      const ndcX = ((clientX - (viewportRect.left || 0.0)) / w) * 2.0 - 1.0;
      const ndcY = 1.0 - ((clientY - (viewportRect.top || 0.0)) / h) * 2.0;
      const nearPt = Vec3.transformMat4([ndcX, ndcY, -1.0], invViewProj);
      const farPt = Vec3.transformMat4([ndcX, ndcY, 1.0], invViewProj);
      const dir = Vec3.normalize(Vec3.sub(farPt, nearPt));
      return { origin: nearPt, direction: dir };
    },
    raySphereIntersect(ray, center, radius) {
      const ox = ray.origin[0] - center[0];
      const oy = ray.origin[1] - center[1];
      const oz = ray.origin[2] - center[2];
      const dx = ray.direction[0], dy = ray.direction[1], dz = ray.direction[2];
      const a = dx * dx + dy * dy + dz * dz;
      if (!Number.isFinite(a) || a < 1e-24) return null;
      const b = 2.0 * (ox * dx + oy * dy + oz * dz);
      const c = ox * ox + oy * oy + oz * oz - radius * radius;
      const disc = b * b - 4.0 * a * c;
      if (disc < 0.0) return null;
      const sq = Math.sqrt(disc);
      const t1 = (-b - sq) / (2.0 * a);
      const t2 = (-b + sq) / (2.0 * a);
      if (t1 >= 0.0) return t1;
      if (t2 >= 0.0) return t2;
      return null;
    },
    rayAABBIntersect(ray, min, max) {
      const dx = ray.direction[0], dy = ray.direction[1], dz = ray.direction[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (!Number.isFinite(d2) || d2 < 1e-24) return null;
      let tmin = -Infinity;
      let tmax = Infinity;
      for (let i = 0; i < 3; i++) {
        const o = ray.origin[i];
        const d = ray.direction[i];
        if (Math.abs(d) < 1e-12) {
          if (o < min[i] || o > max[i]) return null;
        } else {
          let t1 = (min[i] - o) / d;
          let t2 = (max[i] - o) / d;
          if (t1 > t2) {
            const tmp = t1;
            t1 = t2;
            t2 = tmp;
          }
          if (t1 > tmin) tmin = t1;
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) return null;
        }
      }
      if (tmax < 0.0) return null;
      return tmin >= 0.0 ? tmin : tmax;
    },
  };

  const Easing = {
    cubicInOut(t) {
      const x = clamp(t, 0.0, 1.0);
      return x < 0.5 ? 4.0 * x * x * x : 1.0 - Math.pow(-2.0 * x + 2.0, 3.0) * 0.5;
    },
    easeInOutCubic(t) {
      return Easing.cubicInOut(t);
    },
    quintOut(t) {
      const x = clamp(t, 0.0, 1.0);
      return 1.0 - Math.pow(1.0 - x, 5.0);
    },
    hermite(p0, m0, p1, m1, t) {
      const t2 = t * t;
      const t3 = t2 * t;
      return (2.0 * t3 - 3.0 * t2 + 1.0) * p0 +
        (t3 - 2.0 * t2 + t) * m0 +
        (-2.0 * t3 + 3.0 * t2) * p1 +
        (t3 - t2) * m1;
    },
    cubicBezier(p0, p1, p2, p3, t) {
      const u = 1.0 - t;
      return u * u * u * p0 + 3.0 * u * u * t * p1 + 3.0 * u * t * t * p2 + t * t * t * p3;
    },
  };

  const MAX_ELEVATION = Math.PI / 2;

  class OrbitCamera {
    constructor(opts) {
      const o = opts || {};
      this.target = Vec3.create(
        o.target ? o.target[0] : 0.0,
        o.target ? o.target[1] : 0.94,
        o.target ? o.target[2] : 0.0
      );
      this.radius = o.radius !== undefined ? o.radius : 2.65;
      this.azimuth = o.azimuth !== undefined ? o.azimuth : (o.yaw !== undefined ? o.yaw : 0.22);
      this.elevation = clamp(
        o.elevation !== undefined ? o.elevation : (o.pitch !== undefined ? o.pitch : 0.08),
        -MAX_ELEVATION,
        MAX_ELEVATION
      );
      this.fovY = o.fovY !== undefined ? o.fovY : (o.fovDeg !== undefined ? o.fovDeg * DEG2RAD : 40.0 * DEG2RAD);
      this.near = o.near !== undefined ? o.near : 0.02;
      this.far = o.far !== undefined ? o.far : 50.0;
      this.minRadius = 0.08;
      this.maxRadius = 8.0;
      this._fly = null;
    }

    flyTo(preset, durationSec) {
      const dur = durationSec !== undefined ? durationSec : 0.78;
      const dstAz = preset.azimuth !== undefined ? preset.azimuth : (preset.yaw !== undefined ? preset.yaw : this.azimuth);
      const dstEl = clamp(
        preset.elevation !== undefined ? preset.elevation : (preset.pitch !== undefined ? preset.pitch : this.elevation),
        -MAX_ELEVATION,
        MAX_ELEVATION
      );
      const dstFov = preset.fovY !== undefined
        ? preset.fovY
        : (preset.fovDeg !== undefined ? preset.fovDeg * DEG2RAD : this.fovY);
      const dstTarget = preset.target ? Vec3.clone(preset.target) : Vec3.clone(this.target);
      const dstRadius = preset.radius !== undefined ? clamp(preset.radius, this.minRadius, this.maxRadius) : this.radius;

      if (dur <= 0.0) {
        Vec3.copy(this.target, dstTarget);
        this.radius = dstRadius;
        this.azimuth = dstAz;
        this.elevation = dstEl;
        this.fovY = dstFov;
        this._fly = null;
        return;
      }

      this._fly = {
        elapsed: 0.0,
        duration: dur,
        srcTarget: Vec3.clone(this.target),
        dstTarget,
        srcRadius: this.radius,
        dstRadius,
        srcAzimuth: this.azimuth,
        deltaAzimuth: shortestAngleDelta(this.azimuth, dstAz),
        srcElevation: this.elevation,
        dstElevation: dstEl,
        srcFov: this.fovY,
        dstFov,
      };
    }

    update(dtSec) {
      if (!this._fly) return false;
      this._fly.elapsed += Math.max(0.0, dtSec || 0.0);
      const rawT = clamp(this._fly.elapsed / Math.max(this._fly.duration, 1e-4), 0.0, 1.0);
      const k = Easing.cubicInOut(rawT);
      Vec3.lerp(this._fly.srcTarget, this._fly.dstTarget, k, this.target);
      this.radius = lerp(this._fly.srcRadius, this._fly.dstRadius, k);
      this.azimuth = this._fly.srcAzimuth + this._fly.deltaAzimuth * k;
      this.elevation = clamp(lerp(this._fly.srcElevation, this._fly.dstElevation, k), -MAX_ELEVATION, MAX_ELEVATION);
      this.fovY = lerp(this._fly.srcFov, this._fly.dstFov, k);
      if (rawT >= 1.0) {
        this._fly = null;
      }
      return true;
    }

    orbit(dAzimuth, dElevation) {
      this._fly = null;
      this.azimuth += dAzimuth;
      this.elevation = clamp(this.elevation + dElevation, -MAX_ELEVATION, MAX_ELEVATION);
    }

    zoom(factor) {
      this._fly = null;
      this.radius = clamp(this.radius * factor, this.minRadius, this.maxRadius);
    }

    pan(dx, dy) {
      this._fly = null;
      const cosA = Math.cos(this.azimuth);
      const sinA = Math.sin(this.azimuth);
      const scale = this.radius * 0.0022;
      const up = this.getUpDirection();
      this.target[0] += (-cosA * dx + up[0] * dy) * scale;
      this.target[2] += (sinA * dx + up[2] * dy) * scale;
      this.target[1] += up[1] * dy * scale;
    }

    getEyePosition(out) {
      const o = out || new Float32Array(3);
      const cosE = Math.cos(this.elevation);
      o[0] = this.target[0] + this.radius * cosE * Math.sin(this.azimuth);
      o[1] = this.target[1] + this.radius * Math.sin(this.elevation);
      o[2] = this.target[2] + this.radius * cosE * Math.cos(this.azimuth);
      return o;
    }

    // At the superior and inferior poles, world up is parallel to the view.
    // A continuous screen basis keeps axial sections and pan directions stable.
    getUpDirection() {
      const sinE = Math.sin(this.elevation);
      return [
        -Math.sin(this.azimuth) * sinE,
        Math.cos(this.elevation),
        -Math.cos(this.azimuth) * sinE,
      ];
    }

    getViewMatrix(out) {
      return Mat4.lookAt(this.getEyePosition(), this.target, this.getUpDirection(), out);
    }

    // Frame the subject between toolbars, while the surrounding margins
    // remain part of the drawable, draggable and pickable viewport.
    setFrameInsets(top, bottom, height) {
      const h = Math.max(1, height);
      this.frameFraction = clamp(1 - (top + bottom) / h, 0.01, 1);
      this.frameOffset = (bottom - top) / h;
    }

    getProjMatrix(aspect, out) {
      const matrix = Mat4.perspective(this.fovY, aspect, this.near, this.far, out);
      if (this.frameFraction !== undefined) {
        matrix[0] *= this.frameFraction;
        matrix[5] *= this.frameFraction;
        matrix[9] -= this.frameOffset;
      }
      return matrix;
    }

    getViewProjMatrix(aspect, out) {
      const proj = this.getProjMatrix(aspect);
      const view = this.getViewMatrix();
      return Mat4.multiply(proj, view, out);
    }

    pickRay(clientX, clientY, viewportRect) {
      const aspect = Math.max((viewportRect.width || 1.0) / Math.max(viewportRect.height || 1.0, 1.0), 1e-4);
      const vp = this.getViewProjMatrix(aspect);
      const invVp = Mat4.invert(vp);
      if (!invVp) {
        return { origin: this.getEyePosition(), direction: Vec3.create(0.0, 0.0, -1.0) };
      }
      return Ray.unproject(clientX, clientY, viewportRect, invVp);
    }
  }

  function computeBounds(positions) {
    if (!positions || positions.length < 3) {
      return {
        min: [0.0, 0.0, 0.0],
        max: [0.0, 0.0, 0.0],
        center: [0.0, 0.0, 0.0],
        size: [0.0, 0.0, 0.0],
        maxExtent: 0.0,
        radius: 0.0,
      };
    }
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i], y = positions[i + 1], z = positions[i + 2];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
    const sx = maxX - minX, sy = maxY - minY, sz = maxZ - minZ;
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    let maxR2 = 0.0;
    for (let i = 0; i < positions.length; i += 3) {
      const dx = positions[i] - cx;
      const dy = positions[i + 1] - cy;
      const dz = positions[i + 2] - cz;
      const r2 = dx * dx + dy * dy + dz * dz;
      if (r2 > maxR2) maxR2 = r2;
    }
    return {
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
      center: [cx, cy, cz],
      size: [sx, sy, sz],
      maxExtent: Math.max(sx, sy, sz),
      radius: Math.sqrt(maxR2),
    };
  }

  function computeSmoothNormals(positions, indices) {
    const nVerts = Math.floor(positions.length / 3);
    const accum = new Float64Array(nVerts * 3);
    const addTri = (i0, i1, i2) => {
      const p0x = positions[i0 * 3], p0y = positions[i0 * 3 + 1], p0z = positions[i0 * 3 + 2];
      let e1x = positions[i1 * 3] - p0x, e1y = positions[i1 * 3 + 1] - p0y, e1z = positions[i1 * 3 + 2] - p0z;
      let e2x = positions[i2 * 3] - p0x, e2y = positions[i2 * 3 + 1] - p0y, e2z = positions[i2 * 3 + 2] - p0z;
      const maxE = Math.max(
        Math.abs(e1x), Math.abs(e1y), Math.abs(e1z),
        Math.abs(e2x), Math.abs(e2y), Math.abs(e2z)
      );
      if (!Number.isFinite(maxE) || maxE === 0.0) return;
      if (maxE > 1e15 || maxE < 1e-15) {
        const invE = 1.0 / maxE;
        e1x *= invE; e1y *= invE; e1z *= invE;
        e2x *= invE; e2y *= invE; e2z *= invE;
      }
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) return;
      accum[i0 * 3] += nx; accum[i0 * 3 + 1] += ny; accum[i0 * 3 + 2] += nz;
      accum[i1 * 3] += nx; accum[i1 * 3 + 1] += ny; accum[i1 * 3 + 2] += nz;
      accum[i2 * 3] += nx; accum[i2 * 3 + 1] += ny; accum[i2 * 3 + 2] += nz;
    };

    if (indices && indices.length >= 3) {
      for (let i = 0; i + 2 < indices.length; i += 3) {
        addTri(indices[i], indices[i + 1], indices[i + 2]);
      }
    } else {
      for (let i = 0; i + 2 < nVerts; i += 3) {
        addTri(i, i + 1, i + 2);
      }
    }

    const normals = new Float32Array(nVerts * 3);
    for (let i = 0; i < nVerts; i++) {
      const idx = i * 3;
      const nx = accum[idx], ny = accum[idx + 1], nz = accum[idx + 2];
      const maxN = Math.max(Math.abs(nx), Math.abs(ny), Math.abs(nz));
      if (!Number.isFinite(maxN) || maxN < 1e-30) {
        normals[idx] = 0.0;
        normals[idx + 1] = 1.0;
        normals[idx + 2] = 0.0;
      } else {
        const sx = nx / maxN;
        const sy = ny / maxN;
        const sz = nz / maxN;
        const len = Math.hypot(sx, sy, sz);
        if (!Number.isFinite(len) || len < 1e-12) {
          normals[idx] = 0.0;
          normals[idx + 1] = 1.0;
          normals[idx + 2] = 0.0;
        } else {
          const inv = 1.0 / len;
          normals[idx] = sx * inv;
          normals[idx + 1] = sy * inv;
          normals[idx + 2] = sz * inv;
        }
      }
    }
    return normals;
  }

  function normalizeToSlotBounds(positions, targetCenter, targetExtent, options) {
    const tc = targetCenter || [0.0, 0.0, 0.0];
    const te = targetExtent !== undefined ? targetExtent : 1.0;
    const opts = options || {};
    const rasToYup = Boolean(opts.rasToYup);
    const uniformScale = opts.uniformScale !== undefined ? Boolean(opts.uniformScale) : true;

    const out = new Float32Array(positions.length);
    if (rasToYup) {
      for (let i = 0; i < positions.length; i += 3) {
        out[i] = -positions[i];
        out[i + 1] = positions[i + 2];
        out[i + 2] = positions[i + 1];
      }
    } else {
      out.set(positions);
    }

    const originalBounds = computeBounds(out);
    let sx, sy, sz;
    if (typeof te === 'number') {
      const s = te / Math.max(originalBounds.maxExtent, 1e-6);
      sx = s; sy = s; sz = s;
    } else if (Array.isArray(te)) {
      const rx = te[0] / Math.max(originalBounds.size[0], 1e-6);
      const ry = te[1] / Math.max(originalBounds.size[1], 1e-6);
      const rz = te[2] / Math.max(originalBounds.size[2], 1e-6);
      if (uniformScale) {
        const s = Math.min(rx, ry, rz);
        sx = s; sy = s; sz = s;
      } else {
        sx = rx; sy = ry; sz = rz;
      }
    } else {
      sx = 1.0; sy = 1.0; sz = 1.0;
    }

    const oc = originalBounds.center;
    for (let i = 0; i < out.length; i += 3) {
      out[i] = (out[i] - oc[0]) * sx + tc[0];
      out[i + 1] = (out[i + 1] - oc[1]) * sy + tc[1];
      out[i + 2] = (out[i + 2] - oc[2]) * sz + tc[2];
    }

    return {
      positions: out,
      bounds: computeBounds(out),
      originalBounds,
      scale: [sx, sy, sz],
    };
  }

  const API = {
    DEG2RAD,
    RAD2DEG,
    clamp,
    lerp,
    smoothstep,
    shortestAngleDelta,
    Vec3,
    Mat4,
    Quat,
    Ray,
    Easing,
    OrbitCamera,
    computeBounds,
    computeSmoothNormals,
    normalizeToSlotBounds,
  };

  if (typeof root !== 'undefined' && root) {
    root.HWMStudio = root.HWMStudio || {};
    root.HWMStudio.Math = API;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
