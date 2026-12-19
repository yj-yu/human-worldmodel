(function (root) {
  'use strict';

  const MathLib = (root && root.HWMStudio && root.HWMStudio.Math)
    || (typeof require === 'function' ? require('./hwm_math.js') : null);

  const MESH_SLOT_SPECS = Object.freeze({
    dermal_shell:        { slotId: 'dermal_shell',        scale: 1, center: [0.0,   0.875,  0.0],    extent: 1.75,  rasToYup: false },
    skeleton_spine:      { slotId: 'skeleton_spine',      scale: 2, center: [0.0,   1.27,  -0.04],   extent: 0.60,  rasToYup: false },
    skeleton_pelvis:     { slotId: 'skeleton_pelvis',     scale: 2, center: [0.0,   0.92,  -0.01],   extent: 0.29,  rasToYup: false },
    skeleton_femur_knee: { slotId: 'skeleton_femur_knee', scale: 2, center: [0.095, 0.69,   0.0],    extent: 0.48,  rasToYup: false },
    muscles_lower_limb:  { slotId: 'muscles_lower_limb',  scale: 2, center: [0.0,   0.55,   0.0],    extent: 0.72,  rasToYup: false },
    muscles_trunk:       { slotId: 'muscles_trunk',       scale: 2, center: [0.0,   1.22,   0.01],   extent: 0.55,  rasToYup: false },
    organ_heart:         { slotId: 'organ_heart',         scale: 3, center: [0.024, 1.30,   0.042],  extent: 0.115, rasToYup: false },
    organ_lungs:         { slotId: 'organ_lungs',         scale: 3, center: [0.0,   1.33,   0.005],  extent: 0.26,  rasToYup: false },
    organ_liver:         { slotId: 'organ_liver',         scale: 3, center: [-0.055,1.185,  0.025],  extent: 0.17,  rasToYup: false },
    organ_kidneys:       { slotId: 'organ_kidneys',       scale: 3, center: [0.0,   1.115, -0.045],  extent: 0.19,  rasToYup: false },
    fem_l4_l5_disc:      { slotId: 'fem_l4_l5_disc',      scale: 3, center: [0.0,   1.03,  -0.035],  extent: 0.055, rasToYup: false },
    fem_knee_cartilage:  { slotId: 'fem_knee_cartilage',  scale: 3, center: [0.095, 0.478,  0.01],   extent: 0.085, rasToYup: false },
    brain_cortex:        { slotId: 'brain_cortex',        scale: 4, center: [0.0,   1.635,  0.005],  extent: 0.175, rasToYup: false },
    dti_tracts:          { slotId: 'dti_tracts',          scale: 4, center: [0.0,   1.62,   0.002],  extent: 0.15,  rasToYup: false },
    custom_micro_mesh:   { slotId: 'custom_micro_mesh',   scale: 5, center: [0.0,   0.0,    0.0],    extent: 0.24,  rasToYup: false },
  });

  function toUint8View(input) {
    if (!input) return null;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    return null;
  }

  function decodeUTF8(bytes) {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8').decode(bytes);
    }
    let out = '';
    for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
    return out;
  }

  function decodeBase64(b64) {
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    if (typeof Buffer !== 'undefined') {
      const buf = Buffer.from(b64, 'base64');
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    }
    throw new Error('Base64 decoding is unavailable in this runtime.');
  }

  function weldMeshVertices(positions, tolerance) {
    const tol = tolerance !== undefined ? tolerance : 1e-5;
    const invTol = 1.0 / Math.max(tol, 1e-9);
    const nVerts = Math.floor(positions.length / 3);
    const triCount = Math.floor(nVerts / 3);
    if (triCount > 250000) {
      const indices = new Uint32Array(nVerts);
      for (let i = 0; i < nVerts; i++) indices[i] = i;
      return { positions: new Float32Array(positions), indices };
    }

    const vertMap = new Map();
    const outPos = [];
    const outIdx = new Uint32Array(nVerts);
    for (let i = 0; i < nVerts; i++) {
      const x = positions[i * 3];
      const y = positions[i * 3 + 1];
      const z = positions[i * 3 + 2];
      const key = `${Math.round(x * invTol)}_${Math.round(y * invTol)}_${Math.round(z * invTol)}`;
      let idx = vertMap.get(key);
      if (idx === undefined) {
        idx = outPos.length / 3;
        outPos.push(x, y, z);
        vertMap.set(key, idx);
      }
      outIdx[i] = idx;
    }
    return { positions: new Float32Array(outPos), indices: outIdx };
  }

  function ensureUVs(positions, bounds) {
    const nVerts = Math.floor(positions.length / 3);
    const uvs = new Float32Array(nVerts * 2);
    const minY = bounds.min[1];
    const spanY = Math.max(bounds.size[1], 1e-5);
    const cx = bounds.center[0];
    const cz = bounds.center[2];
    for (let i = 0; i < nVerts; i++) {
      const x = positions[i * 3] - cx;
      const y = positions[i * 3 + 1];
      const z = positions[i * 3 + 2] - cz;
      uvs[i * 2] = Math.atan2(z, x) / (Math.PI * 2.0) + 0.5;
      uvs[i * 2 + 1] = MathLib.clamp((y - minY) / spanY, 0.0, 1.0);
    }
    return uvs;
  }

  function parseSTL(arrayBuffer, options) {
    const opts = options || {};
    const bytes = toUint8View(arrayBuffer);
    if (!bytes || bytes.byteLength < 15) {
      throw new Error('STL buffer is empty or truncated.');
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let isBinary = false;
    let binTriCount = 0;

    // Critical binary vs ASCII guard: check exact byte length BEFORE checking "solid" prefix!
    if (bytes.byteLength >= 84) {
      binTriCount = view.getUint32(80, true);
      if (binTriCount > 0 && 84 + binTriCount * 50 === bytes.byteLength) {
        isBinary = true;
      }
    }

    if (isBinary) {
      if (binTriCount > 5000000) {
        throw new Error(`STL triangle count (${binTriCount}) exceeds safety limit of 5,000,000.`);
      }
      const rawPositions = new Float32Array(binTriCount * 9);
      let outPtr = 0;
      for (let i = 0; i < binTriCount; i++) {
        const base = 84 + i * 50;
        for (let v = 0; v < 3; v++) {
          const vOff = base + 12 + v * 12;
          const x = view.getFloat32(vOff, true);
          const y = view.getFloat32(vOff + 4, true);
          const z = view.getFloat32(vOff + 8, true);
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
            throw new Error(`Non-finite vertex coordinate found in binary STL at triangle ${i}.`);
          }
          rawPositions[outPtr++] = x;
          rawPositions[outPtr++] = y;
          rawPositions[outPtr++] = z;
        }
      }
      const welded = opts.weld === false
        ? { positions: rawPositions, indices: Uint32Array.from({ length: binTriCount * 3 }, (_, idx) => idx) }
        : weldMeshVertices(rawPositions, opts.weldTolerance);
      const normals = MathLib.computeSmoothNormals(welded.positions, welded.indices);
      const bounds = MathLib.computeBounds(welded.positions);
      const vertexCount = welded.positions.length / 3;
      return {
        positions: welded.positions,
        normals,
        uvs: ensureUVs(welded.positions, bounds),
        stress: new Float32Array(vertexCount),
        indices: welded.indices,
        bounds,
        triangleCount: Math.floor(welded.indices.length / 3),
        vertexCount,
        format: 'stl-binary',
      };
    }

    // ASCII STL path
    const text = decodeUTF8(bytes);
    if (!/facet\s+normal/i.test(text) || !/vertex\s+/i.test(text)) {
      throw new Error('Invalid or truncated STL file (binary size mismatch and no ASCII facets found).');
    }

    const rawList = [];
    const lines = text.split(/\r?\n/);
    let inLoop = false;
    let loopVerts = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      if (/^outer\s+loop/i.test(line)) {
        inLoop = true;
        loopVerts = [];
      } else if (/^endloop/i.test(line)) {
        if (loopVerts.length < 3) {
          throw new Error('Malformed ASCII STL facet with fewer than 3 vertices.');
        }
        for (let k = 1; k < loopVerts.length - 1; k++) {
          rawList.push(
            loopVerts[0][0], loopVerts[0][1], loopVerts[0][2],
            loopVerts[k][0], loopVerts[k][1], loopVerts[k][2],
            loopVerts[k + 1][0], loopVerts[k + 1][1], loopVerts[k + 1][2]
          );
        }
        inLoop = false;
        loopVerts = [];
      } else if (inLoop && /^vertex\s+/i.test(line)) {
        const parts = line.split(/\s+/);
        if (parts.length < 4) {
          throw new Error(`Malformed ASCII STL vertex line: ${line}`);
        }
        const x = Number(parts[1]);
        const y = Number(parts[2]);
        const z = Number(parts[3]);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
          throw new Error('Non-finite coordinate in ASCII STL vertex.');
        }
        loopVerts.push([x, y, z]);
      }
    }

    if (rawList.length < 9) {
      throw new Error('ASCII STL contains zero valid triangles.');
    }
    const rawPositions = new Float32Array(rawList);
    const welded = opts.weld === false
      ? { positions: rawPositions, indices: Uint32Array.from({ length: rawPositions.length / 3 }, (_, idx) => idx) }
      : weldMeshVertices(rawPositions, opts.weldTolerance);
    const normals = MathLib.computeSmoothNormals(welded.positions, welded.indices);
    const bounds = MathLib.computeBounds(welded.positions);
    const vertexCount = welded.positions.length / 3;
    return {
      positions: welded.positions,
      normals,
      uvs: ensureUVs(welded.positions, bounds),
      stress: new Float32Array(vertexCount),
      indices: welded.indices,
      bounds,
      triangleCount: Math.floor(welded.indices.length / 3),
      vertexCount,
      format: 'stl-ascii',
    };
  }

  function parseOBJ(textOrArrayBuffer) {
    let text = '';
    if (typeof textOrArrayBuffer === 'string') {
      text = textOrArrayBuffer;
    } else {
      const bytes = toUint8View(textOrArrayBuffer);
      if (!bytes || bytes.byteLength === 0) {
        throw new Error('OBJ input is empty.');
      }
      text = decodeUTF8(bytes);
    }
    if (!text || !text.trim()) {
      throw new Error('OBJ input is empty.');
    }

    const rawPos = [];
    const rawUV = [];
    const rawNorm = [];
    const outPos = [];
    const outUV = [];
    const outNorm = [];
    const outIdx = [];
    const vertCache = new Map();
    let hasAllNormals = true;
    let hasAnyUV = false;

    const resolveIndex = (rawStr, count) => {
      if (!rawStr) return -1;
      const idx = parseInt(rawStr, 10);
      if (!Number.isInteger(idx) || idx === 0) return -1;
      return idx > 0 ? idx - 1 : count + idx;
    };

    const lines = text.split(/\r?\n/);
    for (let li = 0; li < lines.length; li++) {
      let line = lines[li];
      const commentIdx = line.indexOf('#');
      if (commentIdx !== -1) line = line.slice(0, commentIdx);
      line = line.trim();
      if (!line) continue;

      const parts = line.split(/\s+/);
      const tag = parts[0];
      if (tag === 'v' && parts.length >= 4) {
        const x = Number(parts[1]), y = Number(parts[2]), z = Number(parts[3]);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
          throw new Error(`Non-finite OBJ vertex at line ${li + 1}.`);
        }
        rawPos.push(x, y, z);
      } else if (tag === 'vt' && parts.length >= 3) {
        const u = Number(parts[1]), v = Number(parts[2]);
        if (Number.isFinite(u) && Number.isFinite(v)) {
          rawUV.push(u, v);
        }
      } else if (tag === 'vn' && parts.length >= 4) {
        const nx = Number(parts[1]), ny = Number(parts[2]), nz = Number(parts[3]);
        if (Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)) {
          rawNorm.push(nx, ny, nz);
        }
      } else if (tag === 'f' && parts.length >= 4) {
        const nV = rawPos.length / 3;
        const nVT = rawUV.length / 2;
        const nVN = rawNorm.length / 3;
        const faceVerts = [];

        for (let t = 1; t < parts.length; t++) {
          const segs = parts[t].split('/');
          const vIdx = resolveIndex(segs[0], nV);
          if (vIdx < 0 || vIdx >= nV) {
            throw new Error(`OBJ face vertex index out of range at line ${li + 1}: ${parts[t]}`);
          }
          const vtIdx = segs.length > 1 && segs[1] ? resolveIndex(segs[1], nVT) : -1;
          const vnIdx = segs.length > 2 && segs[2] ? resolveIndex(segs[2], nVN) : -1;
          if (vtIdx >= 0 && vtIdx < nVT) hasAnyUV = true;
          if (vnIdx < 0 || vnIdx >= nVN) hasAllNormals = false;

          const key = `${vIdx}/${vtIdx}/${vnIdx}`;
          let mapped = vertCache.get(key);
          if (mapped === undefined) {
            mapped = outPos.length / 3;
            outPos.push(rawPos[vIdx * 3], rawPos[vIdx * 3 + 1], rawPos[vIdx * 3 + 2]);
            if (vtIdx >= 0 && vtIdx < nVT) {
              outUV.push(rawUV[vtIdx * 2], rawUV[vtIdx * 2 + 1]);
            } else {
              outUV.push(0.0, 0.0);
            }
            if (vnIdx >= 0 && vnIdx < nVN) {
              outNorm.push(rawNorm[vnIdx * 3], rawNorm[vnIdx * 3 + 1], rawNorm[vnIdx * 3 + 2]);
            } else {
              outNorm.push(0.0, 1.0, 0.0);
            }
            vertCache.set(key, mapped);
          }
          faceVerts.push(mapped);
        }

        // Fan triangulation for triangles, quads, and n-gons
        for (let k = 1; k < faceVerts.length - 1; k++) {
          outIdx.push(faceVerts[0], faceVerts[k], faceVerts[k + 1]);
        }
      }
    }

    if (outIdx.length < 3 || outPos.length < 9) {
      throw new Error('OBJ file contains zero valid triangular faces.');
    }

    const positions = new Float32Array(outPos);
    const indices = new Uint32Array(outIdx);
    const normals = (rawNorm.length > 0 && hasAllNormals)
      ? new Float32Array(outNorm)
      : MathLib.computeSmoothNormals(positions, indices);
    const bounds = MathLib.computeBounds(positions);
    const uvs = hasAnyUV ? new Float32Array(outUV) : ensureUVs(positions, bounds);
    const vertexCount = positions.length / 3;

    return {
      positions,
      normals,
      uvs,
      stress: new Float32Array(vertexCount),
      indices,
      bounds,
      triangleCount: Math.floor(indices.length / 3),
      vertexCount,
      format: 'obj',
    };
  }

  const GLTF_TYPE_COMPONENTS = Object.freeze({
    SCALAR: 1,
    VEC2: 2,
    VEC3: 3,
    VEC4: 4,
  });

  const GLTF_COMPONENT_BYTES = Object.freeze({
    5120: 1, // INT8
    5121: 1, // UNSIGNED_BYTE
    5122: 2, // INT16
    5123: 2, // UNSIGNED_SHORT
    5125: 4, // UNSIGNED_INT
    5126: 4, // FLOAT
  });

  function readGltfComponent(view, offset, compType) {
    switch (compType) {
      case 5120: return view.getInt8(offset);
      case 5121: return view.getUint8(offset);
      case 5122: return view.getInt16(offset, true);
      case 5123: return view.getUint16(offset, true);
      case 5125: return view.getUint32(offset, true);
      case 5126: return view.getFloat32(offset, true);
      default:
        throw new Error(`Unsupported glTF componentType: ${compType}`);
    }
  }

  function decodeGltfAccessor(gltf, accessorIndex, buffers) {
    const acc = Array.isArray(gltf.accessors) ? gltf.accessors[accessorIndex] : null;
    if (!acc || typeof acc !== 'object') throw new Error(`Missing glTF accessor at index ${accessorIndex}.`);
    const numComp = GLTF_TYPE_COMPONENTS[acc.type];
    const compBytes = GLTF_COMPONENT_BYTES[acc.componentType];
    if (!numComp || !compBytes) {
      throw new Error(`Unsupported glTF accessor type/componentType: ${acc.type}/${acc.componentType}`);
    }
    const bv = Array.isArray(gltf.bufferViews) ? gltf.bufferViews[acc.bufferView] : null;
    if (!bv || typeof bv !== 'object') throw new Error(`Missing glTF bufferView at index ${acc.bufferView}.`);
    const bufIndex = bv.buffer === undefined ? 0 : bv.buffer;
    if (!Number.isInteger(bufIndex) || bufIndex < 0 || !buffers[bufIndex]) {
      throw new Error(`Missing glTF binary buffer at index ${bufIndex}.`);
    }
    const bufBytes = buffers[bufIndex];

    if (!Number.isInteger(acc.count) || acc.count < 0) {
      throw new Error(`Invalid glTF accessor count: ${acc.count}`);
    }
    const count = acc.count;
    const bvOffset = bv.byteOffset === undefined ? 0 : bv.byteOffset;
    const accOffset = acc.byteOffset === undefined ? 0 : acc.byteOffset;
    if (!Number.isInteger(bvOffset) || bvOffset < 0) {
      throw new Error(`Invalid glTF bufferView byteOffset: ${bvOffset}`);
    }
    if (!Number.isInteger(accOffset) || accOffset < 0) {
      throw new Error(`Invalid glTF accessor byteOffset: ${accOffset}`);
    }
    const bvLength = bv.byteLength;
    if (!Number.isInteger(bvLength) || bvLength < 0 || bvOffset + bvLength > bufBytes.byteLength) {
      throw new Error(`Invalid glTF bufferView byteLength (${bvLength}) exceeding binary buffer bounds.`);
    }
    const elemSize = numComp * compBytes;
    const stride = bv.byteStride === undefined ? elemSize : bv.byteStride;
    if (!Number.isInteger(stride) || stride < elemSize) {
      throw new Error(`Invalid glTF bufferView byteStride (${stride}) smaller than element size (${elemSize}).`);
    }
    const baseOffset = bvOffset + accOffset;
    if (count > 0) {
      const accSpan = accOffset + (count - 1) * stride + elemSize;
      if (accSpan > bvLength || baseOffset + (count - 1) * stride + elemSize > bufBytes.byteLength) {
        throw new Error('glTF accessor exceeds bufferView or binary buffer bounds (truncated GLB).');
      }
    }

    const view = new DataView(bufBytes.buffer, bufBytes.byteOffset, bufBytes.byteLength);
    const out = acc.componentType === 5126
      ? new Float32Array(count * numComp)
      : new Float64Array(count * numComp);

    for (let i = 0; i < count; i++) {
      const rowOff = baseOffset + i * stride;
      for (let c = 0; c < numComp; c++) {
        out[i * numComp + c] = readGltfComponent(view, rowOff + c * compBytes, acc.componentType);
      }
    }
    return { data: out, count, numComp, componentType: acc.componentType };
  }

  function parseGLB(arrayBuffer) {
    const bytes = toUint8View(arrayBuffer);
    if (!bytes || bytes.byteLength < 20) {
      throw new Error('GLB buffer is empty or truncated (< 20 bytes).');
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const magic = view.getUint32(0, true);
    const version = view.getUint32(4, true);
    const totalLength = view.getUint32(8, true);

    if (magic !== 0x46546C67) {
      throw new Error('Invalid GLB header magic (expected "glTF").');
    }
    if (version !== 2) {
      throw new Error(`Unsupported glTF version ${version} (only glTF 2.0 is supported).`);
    }
    if (totalLength < 20 || totalLength > bytes.byteLength) {
      throw new Error('GLB declared length exceeds available bytes (truncated file).');
    }

    let gltf = null;
    let binChunk = null;
    let offset = 12;
    while (offset + 8 <= totalLength) {
      const chunkLen = view.getUint32(offset, true);
      const chunkType = view.getUint32(offset + 4, true);
      if (offset + 8 + chunkLen > totalLength) {
        throw new Error('Truncated GLB chunk encountered.');
      }
      const chunkBytes = bytes.subarray(offset + 8, offset + 8 + chunkLen);
      if (chunkType === 0x4E4F534A) {
        gltf = JSON.parse(decodeUTF8(chunkBytes));
      } else if (chunkType === 0x004E4942) {
        binChunk = chunkBytes;
      }
      offset += 8 + chunkLen;
    }

    if (!gltf || typeof gltf !== 'object') {
      throw new Error('GLB missing JSON chunk.');
    }

    // Explicit Draco compression guard
    const dracoErr = new Error(
      'KHR_draco_mesh_compression is not supported in zero-CDN offline mode. ' +
      'Please export an uncompressed glTF 2.0 (.glb) from 3D Slicer, TotalSegmentator, or Blender.'
    );
    if (
      (Array.isArray(gltf.extensionsRequired) && gltf.extensionsRequired.includes('KHR_draco_mesh_compression')) ||
      (Array.isArray(gltf.extensionsUsed) && gltf.extensionsUsed.includes('KHR_draco_mesh_compression'))
    ) {
      throw dracoErr;
    }
    if (Array.isArray(gltf.meshes)) {
      for (let m = 0; m < gltf.meshes.length; m++) {
        const meshObj = gltf.meshes[m];
        if (!meshObj || typeof meshObj !== 'object') continue;
        const prims = Array.isArray(meshObj.primitives) ? meshObj.primitives : [];
        for (let p = 0; p < prims.length; p++) {
          const primObj = prims[p];
          if (primObj && typeof primObj === 'object' && primObj.extensions && primObj.extensions.KHR_draco_mesh_compression) {
            throw dracoErr;
          }
        }
      }
    }

    // Resolve buffers (BIN chunk or base64 data URI)
    const buffers = [];
    const gltfBuffers = gltf.buffers || [];
    for (let i = 0; i < Math.max(1, gltfBuffers.length); i++) {
      const bDesc = gltfBuffers[i];
      if (i === 0 && binChunk && (!bDesc || !bDesc.uri)) {
        buffers[i] = binChunk;
      } else if (bDesc && typeof bDesc.uri === 'string' && bDesc.uri.startsWith('data:')) {
        const comma = bDesc.uri.indexOf(',');
        buffers[i] = comma !== -1 ? decodeBase64(bDesc.uri.slice(comma + 1)) : binChunk;
      } else if (i === 0 && binChunk) {
        buffers[i] = binChunk;
      }
    }

    const mergedPos = [];
    const mergedNorm = [];
    const mergedUV = [];
    const mergedIdx = [];
    let hasAllNormals = true;
    let hasAnyUV = false;

    const appendMesh = (meshIndex, worldMat) => {
      const mesh = Array.isArray(gltf.meshes) ? gltf.meshes[meshIndex] : null;
      if (!mesh || typeof mesh !== 'object' || !Array.isArray(mesh.primitives)) return;
      const normMat = MathLib.Mat4.normalMatrix3(worldMat);

      for (let p = 0; p < mesh.primitives.length; p++) {
        const prim = mesh.primitives[p];
        if (!prim || typeof prim !== 'object') continue;
        if (prim.mode !== undefined && prim.mode !== 4) continue; // triangles only
        const attrs = (prim.attributes && typeof prim.attributes === 'object') ? prim.attributes : {};
        if (attrs.POSITION === undefined) continue;

        const posAcc = decodeGltfAccessor(gltf, attrs.POSITION, buffers);
        if (posAcc.numComp !== 3) {
          throw new Error(`Invalid glTF POSITION accessor component count: ${posAcc.numComp}`);
        }
        const normAcc = attrs.NORMAL !== undefined ? decodeGltfAccessor(gltf, attrs.NORMAL, buffers) : null;
        if (normAcc && (normAcc.numComp !== 3 || normAcc.count < posAcc.count)) {
          throw new Error('Malformed or short glTF NORMAL accessor (count < POSITION count or non-VEC3).');
        }
        const uvAcc = attrs.TEXCOORD_0 !== undefined ? decodeGltfAccessor(gltf, attrs.TEXCOORD_0, buffers) : null;
        if (uvAcc && (uvAcc.numComp !== 2 || uvAcc.count < posAcc.count)) {
          throw new Error('Malformed or short glTF TEXCOORD_0 accessor (count < POSITION count or non-VEC2).');
        }
        if (!normAcc) hasAllNormals = false;
        if (uvAcc) hasAnyUV = true;

        const vOffset = mergedPos.length / 3;
        const tmpV = new Float32Array(3);
        const tmpN = new Float32Array(3);

        for (let i = 0; i < posAcc.count; i++) {
          const px = posAcc.data[i * 3];
          const py = posAcc.data[i * 3 + 1];
          const pz = posAcc.data[i * 3 + 2];
          if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
            throw new Error('Non-finite POSITION coordinate in GLB.');
          }
          MathLib.Vec3.transformMat4([px, py, pz], worldMat, tmpV);
          if (!Number.isFinite(tmpV[0]) || !Number.isFinite(tmpV[1]) || !Number.isFinite(tmpV[2])) {
            throw new Error('Non-finite transformed POSITION coordinate in GLB.');
          }
          mergedPos.push(tmpV[0], tmpV[1], tmpV[2]);

          if (normAcc) {
            const nx = normAcc.data[i * 3];
            const ny = normAcc.data[i * 3 + 1];
            const nz = normAcc.data[i * 3 + 2];
            if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) {
              throw new Error('Non-finite NORMAL coordinate in GLB.');
            }
            MathLib.Vec3.transformMat3([nx, ny, nz], normMat, tmpN);
            MathLib.Vec3.normalize(tmpN, tmpN);
            const nLen = Math.hypot(tmpN[0], tmpN[1], tmpN[2]);
            if (!Number.isFinite(tmpN[0]) || !Number.isFinite(tmpN[1]) || !Number.isFinite(tmpN[2]) || nLen < 1e-6) {
              hasAllNormals = false;
              mergedNorm.push(0.0, 1.0, 0.0);
            } else {
              mergedNorm.push(tmpN[0], tmpN[1], tmpN[2]);
            }
          } else {
            mergedNorm.push(0.0, 1.0, 0.0);
          }

          if (uvAcc) {
            const u0 = uvAcc.data[i * 2];
            const v0 = uvAcc.data[i * 2 + 1];
            if (!Number.isFinite(u0) || !Number.isFinite(v0)) {
              throw new Error('Non-finite TEXCOORD_0 coordinate in GLB.');
            }
            mergedUV.push(u0, v0);
          } else {
            mergedUV.push(0.0, 0.0);
          }
        }

        if (prim.indices !== undefined) {
          const idxAcc = decodeGltfAccessor(gltf, prim.indices, buffers);
          if (
            idxAcc.numComp !== 1 ||
            (idxAcc.componentType !== 5121 && idxAcc.componentType !== 5123 && idxAcc.componentType !== 5125)
          ) {
            throw new Error(
              `Invalid glTF indices accessor: expected SCALAR unsigned integer (5121/5123/5125), got componentType=${idxAcc.componentType}, numComp=${idxAcc.numComp}`
            );
          }
          for (let i = 0; i < idxAcc.count; i++) {
            const rawIdx = idxAcc.data[i];
            if (!Number.isInteger(rawIdx) || rawIdx < 0 || rawIdx >= posAcc.count) {
              throw new Error(`GLB primitive index out of range: ${rawIdx}`);
            }
            mergedIdx.push(vOffset + rawIdx);
          }
        } else {
          for (let i = 0; i < posAcc.count; i++) {
            mergedIdx.push(vOffset + i);
          }
        }
      }
    };

    const assertFiniteTransformArray = (arr, expectedLen) => {
      if (!Array.isArray(arr) || arr.length !== expectedLen) {
        throw new Error('Invalid non-finite glTF node transform value.');
      }
      for (let i = 0; i < expectedLen; i++) {
        const v = arr[i];
        if (typeof v !== 'number' || !Number.isFinite(v)) {
          throw new Error('Invalid non-finite glTF node transform value.');
        }
      }
    };

    const visitingNodes = new Set();
    const MAX_NODE_DEPTH = 64;
    const visitNode = (nodeIdx, parentMat, depth) => {
      if (depth > MAX_NODE_DEPTH) {
        throw new Error('glTF node hierarchy exceeds maximum supported depth (64).');
      }
      if (!Number.isInteger(nodeIdx) || nodeIdx < 0 || !gltf.nodes || nodeIdx >= gltf.nodes.length) return;
      if (visitingNodes.has(nodeIdx)) {
        throw new Error('Cyclic glTF node hierarchy detected.');
      }
      const node = gltf.nodes[nodeIdx];
      if (!node || typeof node !== 'object') return;
      visitingNodes.add(nodeIdx);
      try {
        let localMat;
        if (node.matrix !== undefined) {
          assertFiniteTransformArray(node.matrix, 16);
          localMat = new Float32Array(node.matrix);
        } else {
          if (node.translation !== undefined) assertFiniteTransformArray(node.translation, 3);
          if (node.rotation !== undefined) assertFiniteTransformArray(node.rotation, 4);
          if (node.scale !== undefined) assertFiniteTransformArray(node.scale, 3);
          localMat = MathLib.Mat4.composeTRS(node.translation, node.rotation, node.scale);
        }
        const worldMat = MathLib.Mat4.multiply(parentMat, localMat);
        for (let k = 0; k < 16; k++) {
          if (!Number.isFinite(worldMat[k])) {
            throw new Error('Invalid non-finite glTF node transform value.');
          }
        }
        if (node.mesh !== undefined) {
          appendMesh(node.mesh, worldMat);
        }
        if (Array.isArray(node.children)) {
          for (let c = 0; c < node.children.length; c++) {
            visitNode(node.children[c], worldMat, depth + 1);
          }
        }
      } finally {
        visitingNodes.delete(nodeIdx);
      }
    };

    const identity = MathLib.Mat4.identity();
    if (Array.isArray(gltf.scenes) && gltf.scenes.length > 0 && Array.isArray(gltf.nodes)) {
      const scene = gltf.scenes[gltf.scene !== undefined ? gltf.scene : 0] || gltf.scenes[0];
      if (!scene || typeof scene !== 'object') {
        throw new Error('GLB scene entry is null or malformed.');
      }
      const roots = Array.isArray(scene.nodes) ? scene.nodes : [];
      for (let i = 0; i < roots.length; i++) {
        visitNode(roots[i], identity, 0);
      }
    } else if (Array.isArray(gltf.meshes)) {
      for (let m = 0; m < gltf.meshes.length; m++) {
        appendMesh(m, identity);
      }
    }

    if (mergedIdx.length < 3 || mergedPos.length < 9) {
      throw new Error('GLB contains zero valid triangle primitives.');
    }

    const positions = new Float32Array(mergedPos);
    const indices = new Uint32Array(mergedIdx);
    const normals = hasAllNormals
      ? new Float32Array(mergedNorm)
      : MathLib.computeSmoothNormals(positions, indices);
    const bounds = MathLib.computeBounds(positions);
    const uvs = hasAnyUV ? new Float32Array(mergedUV) : ensureUVs(positions, bounds);
    const vertexCount = positions.length / 3;

    return {
      positions,
      normals,
      uvs,
      stress: new Float32Array(vertexCount),
      indices,
      bounds,
      triangleCount: Math.floor(indices.length / 3),
      vertexCount,
      format: 'glb',
    };
  }

  function sniffFormat(filename, arrayBuffer) {
    const lower = String(filename || '').toLowerCase().trim();
    if (lower.endsWith('.stl') || lower === 'stl') return 'stl';
    if (lower.endsWith('.obj') || lower === 'obj') return 'obj';
    if (lower.endsWith('.glb') || lower === 'glb') return 'glb';

    const bytes = toUint8View(arrayBuffer);
    if (bytes && bytes.byteLength >= 4) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (view.getUint32(0, true) === 0x46546C67) return 'glb';
      if (bytes.byteLength >= 84) {
        const triCount = view.getUint32(80, true);
        if (triCount > 0 && 84 + triCount * 50 === bytes.byteLength) return 'stl';
      }
      const head = decodeUTF8(bytes.subarray(0, Math.min(bytes.byteLength, 512)));
      if (/facet\s+normal/i.test(head)) return 'stl';
      if (/^\s*v\s+/m.test(head) && /^\s*f\s+/m.test(head)) return 'obj';
    }
    throw new Error(`Unsupported mesh format for "${filename || 'buffer'}" (supported: .stl, .obj, .glb).`);
  }

  function loadMeshFile(filename, arrayBuffer, slotSpec) {
    const fmt = sniffFormat(filename, arrayBuffer);
    let raw;
    if (fmt === 'stl') raw = parseSTL(arrayBuffer);
    else if (fmt === 'obj') raw = parseOBJ(arrayBuffer);
    else raw = parseGLB(arrayBuffer);

    let spec = null;
    let slotId = null;
    if (typeof slotSpec === 'string' && MESH_SLOT_SPECS[slotSpec]) {
      spec = MESH_SLOT_SPECS[slotSpec];
      slotId = spec.slotId;
    } else if (slotSpec && typeof slotSpec === 'object') {
      spec = slotSpec;
      slotId = slotSpec.slotId || null;
    }

    let positions = raw.positions;
    let normals = raw.normals;
    let bounds = raw.bounds;
    let originalBounds = raw.bounds;

    if (spec && spec.center && spec.extent !== undefined) {
      const rasToYup = Boolean(spec.rasToYup);
      const normRes = MathLib.normalizeToSlotBounds(positions, spec.center, spec.extent, {
        rasToYup,
        uniformScale: spec.uniformScale !== undefined ? spec.uniformScale : true,
      });
      positions = normRes.positions;
      bounds = normRes.bounds;
      originalBounds = normRes.originalBounds;
      if (rasToYup) {
        const rotNorm = new Float32Array(normals.length);
        for (let i = 0; i < normals.length; i += 3) {
          rotNorm[i] = -normals[i];
          rotNorm[i + 1] = normals[i + 2];
          rotNorm[i + 2] = normals[i + 1];
        }
        normals = rotNorm;
      }
    }

    const vertexCount = Math.floor(positions.length / 3);
    const uvs = raw.uvs || ensureUVs(positions, bounds);
    const stress = raw.stress || new Float32Array(vertexCount);

    return {
      positions,
      normals,
      uvs,
      stress,
      indices: raw.indices,
      bounds,
      originalBounds,
      triangleCount: raw.triangleCount,
      vertexCount,
      format: raw.format,
      coordinateFrame: 'subject_ras_v1',
      slotId,
    };
  }

  const API = {
    MESH_SLOT_SPECS,
    weldMeshVertices,
    parseSTL,
    parseOBJ,
    parseGLB,
    loadMeshFile,
    parseMesh: loadMeshFile,
  };

  if (typeof root !== 'undefined' && root) {
    root.HWMStudio = root.HWMStudio || {};
    root.HWMStudio.MeshLoaders = API;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
