'use strict';
const overlay = document.querySelector('canvas');
const S = HWMStudio,
  T = S.AirwayTravel,
  L = S.Lung,
  R = S.AirwayRoutes,
  gpu = S.AirwayGL.create(overlay, true);
const sw = document.createElement('canvas'),
  ctx = sw.getContext('2d', { willReadFrequently: true });
const w = 427,
  h = 321,
  f = 198.6;
sw.width = w;
sw.height = h;
let model, cal, graph, surface, cpu, spray;
function setup(reduced) {
  model = L.model(reduced);
  cal = model.setup('free');
  graph = T.graph(R.prepare(cal));
  surface = S.AirwayShell.surface(model);
  cpu = S.AirwayRaster.raster(surface);
  spray = S.AirwayFlow.spray(graph);
  return surface.full;
}
function test([lobe, d, volume, yaw, pitch, mode, stream]) {
  const p = graph.choose(0, lobe),
    cam = T.camera(p, d, T.stretch(cal, volume), yaw, pitch);
  let sample = { volume: volume / 480, flow: 6.4 };
  if (stream >= 2) {
    const cycle = S.AirwayTag.prepare(S.AirwayTag.central(), 500);
    const flow = stream === 2 ? 0.3 : -0.22;
    const { transport } = cycle.at(volume, flow > 0, flow);
    sample = { volume: volume / 1000, flow, transport };
  }
  const points = stream ? spray.create(cam, sample, w, h, f) : null;
  if (stream >= 2 && !points.some((v, i) => i % 5 === 4 && v < 0))
    throw Error('No colored samples');
  if (!gpu.draw(surface, cam, w, h, f, mode, points)) throw Error('WebGL2 unavailable');
  ctx.drawImage(overlay, 0, 0);
  const read = ctx.getImageData(0, 0, w, h).data;

  const s = cpu.draw(cam, w, h, f),
    buf = new Uint8ClampedArray(4 * w * h);
  S.AirwayMaterial.shade(s, buf, mode);
  if (points) S.AirwayFlow.composite(s, buf, points);
  let big = 0,
    best = 0,
    total = 0,
    miss = 0;
  for (let i = 0; i < read.length; i += 4) {
    let r = Math.abs(read[i] - buf[i]),
      g = Math.abs(read[i + 1] - buf[i + 1]),
      b = Math.abs(read[i + 2] - buf[i + 2]);
    total += r + g + b;
    const e = Math.max(r, g, b);
    if (e > 16) big++;
    best = Math.max(best, e);
    if (s.depth[i / 4] === 0) miss++;
  }
  const err = overlay.getContext('webgl2').getError();
  return {
    mean: Number((total / (3 * w * h)).toFixed(5)),
    over16: big,
    maximum: best,
    holes: miss,
    error: err,
  };
}
