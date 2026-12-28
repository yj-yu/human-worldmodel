/* Thermal sites live in the scan's rest coordinates, including when the
 * body bends. A color is a segment mean. Neither the sensor panels nor
 * the atlas locate a subject's skin probe to the nearest millimetre.
 */
(function (S) {
  'use strict';
  const landmarks = [
    [0, 1.633, 0.09],
    [0, 1.459, 0.06],
    [0.058, 1.29, 0.145],
    [0.079, 1.268, -0.127],
    [-0.059, 0.908, 0.129],
    [0.205, 1.251, 0.051],
    [0.232, 1.006, 0.061],
    [0.273, 0.801, 0.052],
    [-0.205, 1.251, 0.051],
    [-0.232, 1.006, 0.061],
    [-0.273, 0.801, 0.052],
    [0.084, 0.635, 0.109],
    [0.069, 0.278, 0.05],
    [0.071, 0.054, 0.102],
    [-0.084, 0.635, 0.109],
    [-0.069, 0.278, 0.05],
    [-0.071, 0.054, 0.102],
  ];
  let pins;
  // Two bytes in the existing pick buffer. The low byte always identifies
  // the original site. The high byte stores its neighbour and an optional
  // 0..1/2 display weight for short transitions at the joints. Measurements,
  // chart values, and all heat calculations still use whole segments.
  function pack(site, neighbor, distance, width) {
    if (distance >= width) return site + 2;
    const t = 1 - distance / width;
    const weight = Math.round(14 * t * t * (3 - 2 * t));
    return (site + 2) | ((15 * neighbor + weight) << 8);
  }
  function tagged(x, y, z) {
    const a = Math.abs(x),
      arm = x < 0 ? 8 : 5,
      leg = x < 0 ? 14 : 11;
    const chin = y - 1.51 + 0.3 * z,
      neck = y - 1.404 - 0.32 * a;
    const trunk = z > -0.015 ? 2 : 3;
    if (chin > 0) return pack(0, 1, chin, 0.021);
    if (neck > 0 && a < 0.101) return -chin < neck ? pack(1, 0, -chin, 0.021) : pack(1, trunk, neck, 0.025);
    const sleeve =
      a -
      0.156 -
      0.14 * Math.max(0, 1.13 - y) -
      0.17 * Math.max(-0.035, Math.min(0.025, z)) * Math.min(1, Math.max(0, (y - 1.01) * 8)) -
      0.107 * Math.max(0, y - 1.2);
    if (y > 0.699 && sleeve > 0) {
      if (y < 0.88) return pack(arm + 2, arm + 1, 0.88 - y, 0.022);
      if (y < 1.12)
        return y < 1 ? pack(arm + 1, arm + 2, y - 0.88, 0.022) : pack(arm + 1, arm, 1.12 - y, 0.038);
      return y < 1.195 ? pack(arm, arm + 1, y - 1.12, 0.038) : pack(arm, trunk, sleeve, 0.024);
    }
    if (y > 1.017) {
      if (a < 0.095 && neck > -0.025) return pack(trunk, 1, -neck, 0.025);
      if (y > 1.195 && sleeve > -0.024) return pack(trunk, arm, -sleeve, 0.024);
      const waist = y - 1.017,
        side = Math.abs(z + 0.015);
      return waist < side ? pack(trunk, 4, waist, 0.055) : pack(trunk, 5 - trunk, side, 0.043);
    }
    const hip = y - 0.744 - a * (0.45 + 1.65 * Math.max(-0.12, Math.min(0.12, z)));
    if (hip > 0) return y > 0.929 ? pack(4, trunk, 1.017 - y, 0.055) : pack(4, leg, hip, 0.047);
    const ankle = y - 0.079 - 0.14 * z;
    if (ankle < 0) return pack(leg + 2, leg + 1, -ankle, 0.021);
    if (y < 0.456)
      return y < 0.27 ? pack(leg + 1, leg + 2, ankle, 0.021) : pack(leg + 1, leg, 0.456 - y, 0.042);
    return y < 0.64 ? pack(leg, leg + 1, y - 0.456, 0.042) : pack(leg, 4, -hip, 0.047);
  }
  const region = (x, y, z) => (tagged(x, y, z) & 255) - 2;
  const tag = `
    vec2 heatTag(int site,int neighbor,float distanceToJoint,float width){
      float t=clamp(1.-distanceToJoint/width,0.,1.);
      float w=floor(14.*t*t*(3.-2.*t)+.5);
      return vec2(float(site+2),t>0.?float(15*neighbor)+w:0.)/255.;
    }
    vec2 thermalRegion(vec3 p){
      float a=abs(p.x),y=p.y,z=p.z;
      int arm=p.x<0.?8:5,leg=p.x<0.?14:11,trunk=z>-.015?2:3;
      float chin=y-1.51+.30*z,neck=y-1.404-.32*a;
      if(chin>0.)return heatTag(0,1,chin,.021);
      if(neck>0.&&a<.101)return -chin<neck?heatTag(1,0,-chin,.021):heatTag(1,trunk,neck,.025);
      float sleeve=a-.156-.14*max(0.,1.13-y)-.17*clamp(z,-.035,.025)*clamp((y-1.01)*8.,0.,1.)-.107*max(0.,y-1.2);
      if(y>.699 && sleeve>0.){
        if(y<.88)return heatTag(arm+2,arm+1,.88-y,.022);
        if(y<1.12)return y<1.?heatTag(arm+1,arm+2,y-.88,.022):heatTag(arm+1,arm,1.12-y,.038);
        return y<1.195?heatTag(arm,arm+1,y-1.12,.038):heatTag(arm,trunk,sleeve,.024);
      }
      if(y>1.017){
        if(a<.095&&neck>-.025)return heatTag(trunk,1,-neck,.025);
        if(y>1.195&&sleeve>-.024)return heatTag(trunk,arm,-sleeve,.024);
        float waist=y-1.017,side=abs(z+.015);
        return waist<side?heatTag(trunk,4,waist,.055):heatTag(trunk,5-trunk,side,.043);
      }
      float hip=y-.744-a*(.45+1.65*clamp(z,-.12,.12));
      if(hip>0.)return y>.929?heatTag(4,trunk,1.017-y,.055):heatTag(4,leg,hip,.047);
      float ankle=y-.079-.14*z;
      if(ankle<0.)return heatTag(leg+2,leg+1,-ankle,.021);
      if(y<.456)return y<.27?heatTag(leg+1,leg+2,ankle,.021):heatTag(leg+1,leg,.456-y,.042);
      return y<.64?heatTag(leg,leg+1,y-.456,.042):heatTag(leg,4,-hip,.047);
    }
  `;
  // Snap to actual skin vertices and retain their exact articulated weights.
  function anchors() {
    if (pins) return pins;
    const v = S.Body.anatomy().layers[0].vertices;
    pins = landmarks.concat([[0, 1.461, -0.08]]).map((ref, j) => {
      const i = j === 17 ? 1 : j;
      let d = Infinity,
        index = 0;
      for (let k = 0; k < v.length; k += 12) {
        const x = v[k],
          y = v[k + 1],
          z = v[k + 2],
          dd = (x - ref[0]) ** 2 + (y - ref[1]) ** 2 + (z - ref[2]) ** 2;
        if (dd < d && region(x, y, z) === i) {
          index = k;
          d = dd;
        }
      }
      return {
        layer: 0,
        layerVertex: index / 12,
        n: 1,
        bounds: { center: Array.from(v.subarray(index, index + 3)) },
      };
    });
    return pins;
  }
  function anchor(i, pose, posterior) {
    const mark = anchors()[posterior && i === 1 ? 17 : i];
    return S.ReachRig.anchor(mark, pose);
  }
  // Partition the native index buffer by its arterial attribute. Each
  // pane gets its own depth test, so a superficial vein cannot erase the
  // artery behind it. There are four contiguous runs for each system.
  const ranges = new WeakMap();
  function vessels({ indices, vertices }, tissue) {
    if (!ranges.has(indices)) {
      const result = { 3: { spans: [] }, 4: { spans: [] } };
      let previous = 0,
        span;
      for (let i = 0; i < indices.length; i += 3) {
        const key = vertices[12 * indices[i] + 6] > 0.5 ? 3 : 4;
        if (key !== previous) {
          span = [i, 0];
          result[key].spans.push(span);
          previous = key;
        }
        span[1] += 3;
      }
      ranges.set(indices, result);
    }
    return ranges.get(indices)[tissue];
  }
  function subset(layer, tissue) {
    const data = vessels(layer, tissue);
    if (!data.indices) {
      const n = data.spans.reduce((sum, p) => sum + p[1], 0);
      const out = new Uint32Array(n);
      let j = 0;
      for (const [start, count] of data.spans) {
        out.set(layer.indices.subarray(start, start + count), j);
        j += count;
      }
      data.indices = out;
    }
    return { ...layer, indices: data.indices };
  }
  const thermal = ['6252c4', '357ddd', '2db3d2', '48dac1', 'ffd65d', 'ff803e', 'f74349', 'ffcfad'];
  const diverge = ['4ca0ff', '75ddf9', '759da6', 'ffd174', 'ff6452'];
  const flux = ['7884f3', '45c5ea', '86ead2', 'f6cf54', 'fd6352'];
  const temperature = { min: 27, max: 38.5, colors: thermal, unit: '°C' };
  const change = { min: -3, max: 3, colors: diverge, unit: '°C' };
  const vessel = { min: 32, max: 38, colors: thermal, unit: '°C' };
  const wind = { min: 26, max: 37, colors: thermal, unit: '°C' };
  const sweat = {
    min: 0,
    max: 1.2,
    colors: ['5267ba', '389ada', '43dacb', '8ee990', 'ffda73', 'fa8b4a', 'fa516f'],
    unit: '',
  };
  const scales = {
    sweat: [sweat, sweat],
    layers: [temperature, temperature],
    fan: [wind, wind],
    records: [change, change],
    vessels: [vessel, vessel],
    exchange: [
      { min: 0, max: 220, colors: flux, unit: 'mL/min/m²' },
      { min: -20, max: 200, colors: flux, unit: 'W/m²' },
    ],
  };
  function rgba(value, { min, max, colors }, bright) {
    if (!Number.isFinite(value)) return [0.23, 0.37, 0.47, 0];
    const i = Math.min(1, Math.max(0, (value - min) / (max - min))) * (colors.length - 1);
    const left = Math.floor(i),
      right = Math.ceil(i),
      z = i - left;
    const channel = (j, k) => parseInt(colors[j].slice(2 * k, 2 * k + 2), 16) / 255;
    return [0, 1, 2].map((k) => (1 - z) * channel(left, k) + z * channel(right, k)).concat(bright ? 1 : 0);
  }
  const outer = [0.82, 0.96, 0.25, 0.72, 0, 0, 0, 0];
  const solid = [1, 0, 0, 0.7, 0, 0, 0, 0];
  const inner = [0.115, 0.92, 0.6, 0.35, 0.96, 0.93, 1, 0.42];
  const veins = [0.19, 0.13, 0.46, 0.04, 0, 0, 0.38, 1];
  function material(mode, side, values, site, pose, delta, customScale = null) {
    const tissue = mode === 'vessels' ? 3 + side : mode === 'layers' && side ? 2 : 1;
    const levels = tissue === 1 ? (mode === 'records' ? solid : outer) : tissue === 2 ? inner : veins;
    const palette = new Float32Array(17 * 4);
    const scale = customScale ?? (delta ? change : scales[mode][side]);
    for (let i = 0; i < 17; i++) palette.set(rgba(values?.[i], scale, site === i), 4 * i);
    return {
      pose,
      levels,
      reveal: tissue === 2,
      regional: { tissue, palette, blend: mode !== 'records' },
      plane: [0, 0, 0, 1],
      effects: [0, 0, 0, 0, 0, 0, 0, 0],
      delta: false,
      cut: 0,
      part: 0,
      focus: -1,
      arterialOnly: false,
    };
  }
  S.ThermalMesh = { anchor, anchors, region, tagged, tag, scales, vessels, subset, material, rgba };
})(globalThis.HWMStudio);
