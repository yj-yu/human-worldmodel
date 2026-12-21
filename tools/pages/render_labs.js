({ key }) => {
  const S = globalThis.HWMStudio,
    B = S.Body;
  const host = document.body.appendChild(document.createElement('div'));
  const side = 160;
  host.style.cssText = 'position:absolute;width:' + side + 'px;height:' + side + 'px;left:0;top:0;';
  let renderer;
  const noop = () => {};
  if (key === 'gastric-lab') {
    renderer = S.GastricRenderer.create(host, noop);
    renderer.draw(
      { mode: 'wall', phase: 0.33, cut: 4, stomach: 0.22, intestine: 0.08, motion: S.GastricData.motion[1] },
      { yaw: -0.22, pitch: 0.17, zoom: 1.1 },
      false,
    );
  } else if (key === 'lv-lab') {
    const L = S.Ventricle,
      model = L.model(0);
    L.pose(model, 0.88, L.beat(69, 81, 63));
    renderer = S.LVRenderer.create(host, noop);
    renderer.draw(
      [{ model, opening: 20, blood: false, cut: L.section(model, 0.51).y }],
      { yaw: -0.22, pitch: 0.32, roll: 0.35, zoom: 1.02 },
      115,
    );
  } else if (key === 'lung-lab') {
    renderer = S.LungRender.create(host, noop);
    renderer.draw(
      [
        {
          volume: 630,
          maxDepth: 820,
          mapLimit: 1,
          mode: 'free',
          map: 0,
          split: false,
          opacity: 0.81,
          selected: -1,
          airway: true,
          vessels: true,
        },
      ],
      { yaw: 0.24, pitch: 0.08, zoom: 0.99 },
      355,
      false,
    );
  } else if (key === 'pathway-lab') {
    renderer = S.PathwayStage.thumbnail(host, side);
  } else if (key === 'water-lab') {
    renderer = S.UrinaryRenderer.create(host, noop);
    renderer.draw(
      { mode: 1, ml: 160, vessels: true, reveal: false, selected: 0 },
      { yaw: 0.2, pitch: 0.05, zoom: 1.025 },
    );
  } else if (key === 'sleep-lab') {
    const h = S.SleepHead;
    renderer = B.create(host, { studyLayers: h.geometry().layers });
    renderer.draw(h.camera(1.07, -0.31, side, side, 1.06), h.state(0));
  } else if (key === 'reach-lab') {
    renderer = S.ReachScene.thumbnail(host, side);
  } else if (key === 'pedal-lab') {
    renderer = B.create(host, { rig: S.ReachRig });
    renderer.draw(
      { ...B.initialView(), yaw: -1.29, pitch: -0.1, zoom: 1.36, y: 0.298 },
      { pose: S.PedalRig.frame(11), levels: [0.1, 1, 0.72, 0, 0, 0, 0, 0], reveal: false },
    );
  } else if (key === 'run-lab') {
    renderer = B.create(host, { rig: S.ReachRig });
    const pose = S.ReachRig.walk(S.WorldStride.makePose({ group: S.RunRig.group(16.2) }, 36));
    renderer.draw(
      { ...B.initialView(), yaw: -1.17, pitch: -0.06, zoom: 1.085, y: 0.015 },
      { pose, levels: [0.11, 1, 0.6, 0, 0.3, 0, 0, 0], reveal: false },
    );
  } else if (key === 'gait-lab') {
    renderer = B.create(host, { rig: S.GaitRig });
    renderer.draw(
      { ...B.initialView(), yaw: -1.24, pitch: -0.12, zoom: 1.95, y: 0.414 },
      { levels: [0.06, 1, 0.41, 0, 0, 0, 0, 0], pose: S.GaitRig.frame(S.GaitData.speeds[2], 2), reveal: false },
    );
  } else if (key === 'arch-lab') {
    const a = S.Arch;
    renderer = B.create(host, { studyLayers: a.geometry().layers });
    renderer.draw(a.camera(1.39, 0.17, side, side, 0.92), {
      levels: [0, 0, 0, 0, 0, 0, 0, 1],
      part: 0,
      reveal: false,
      arch: [1, 0.57, 0, 0],
    });
  } else if (key === 'regions') {
    renderer = B.create(host, { skinOverlay: S.SurfaceMap.overlay });
    renderer.draw(
      { ...B.initialView(), yaw: -0.39, zoom: 2.14, y: -0.46 },
      {
        ...S.SurfaceMap.tints(
          'sweat',
          1,
          [
            { group: 0, phase: 1 },
            { group: 1, phase: 1 },
          ],
          false,
        ),
        levels: [1, 0, 0, 0, 0, 0, 0, 0],
        reveal: false,
      },
    );
  } else if (key === 'trial-lab') {
    renderer = B.create(host);
    const view = { ...B.initialView(), yaw: -0.79, pitch: 0.09 };
    const site = [-0.14575, 0.6021875, 0.033125];
    const f = B.frame(view, side, side),
      [x, y] = f.project(site);
    view.x = (side / 2 - x) / f.scale;
    view.y = (y - side / 2) / f.scale + 0.015;
    view.zoom = 3.85;
    renderer.draw(view, {
      levels: [0.06, 1, 0.21, 0.02, 0, 0, 0, 0.1],
      focus: 1,
      reveal: false,
      spot: {
        position: site,
        radius: 0.026,
        target: B.anatomy().ranges.get('FJ1442').id,
        color: S.TrialMap.dye(-29.2),
      },
    });
  }
  const c = host.querySelector('canvas');
  if (!c.getContext('webgl2')) throw new Error('WebGL 2 required');
  const webp = c.toDataURL('image/webp', 0.8);
  renderer.dispose();
  host.remove();
  return webp;
};
