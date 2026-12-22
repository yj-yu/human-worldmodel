/* A perpendicular cut through the same apartment used in HomeRender.
 * Coordinates are normalized directly from HomeMap. No perspective offset.
 * This development driver is not included in the browser Studio. */
globalThis.prepareFloor = () => {
  const S = globalThis.HWMStudio;
  const canvas = document.getElementById('out');
  const [a, b, c, d] = S.HomeMap.extent;
  const m = S.Math.Mat4,
    vp = m.identity();
  vp[0] = 2 / (c - a);
  vp[12] = -(c + a) / (c - a);
  vp[5] = vp[10] = 0;
  vp[9] = -2 / (d - b);
  vp[13] = (d + b) / (d - b);
  vp[6] = -0.5;
  vp[14] = 0.83;
  const eye = [(a + c) / 2, 10, (b + d) / 2],
    lens = { eye, vp, inv: m.invert(vp) };
  const r = S.HomeRender.create(canvas, () => {});
  const day = S.HomeDay.initial();
  // Put the actor and foot contacts outside the entire shadow volume.
  const base = {
    ...S.HomePlayer.initial(),
    data: day.run.data,
    at: 0,
    plan: true,
    p: [15, 8],
    temperature: 22,
    humidity: 50,
    air: 0.1,
  };
  return {
    ready: () => r.info().ready && r.info().glossy > 0,
    geometry: S.HomeLight.geometry,
    extent: S.HomeMap.extent,
    render(cfg) {
      r.render(lens, { ...base, ...cfg }, false);
      return canvas.toDataURL('image/webp', 0.865);
    },
  };
};
