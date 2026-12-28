/* Follow a named atlas muscle in the running day. Timing is the day's
 * expected step count. Surface EMG is a phase-matched population reference,
 * not an estimate of an individual's force or energy use. */
(function (S) {
  'use strict';
  const G = S.GaitRig,
    K = G.skeleton;
  const cameraYaws = {
    FJ1439: -0.48,
    FJ1442: -1.03,
    FJ1433: -0.24,
    FJ1397: -3.46,
    FJ1436: -2.87,
    FJ1394: -2.26,
    FJ1437: -2.43,
    FJ1443: 0.45,
    FJ1418: -2.76,
    FJ1419: -1.87,
  };
  function site(key) {
    if (!G.sites.includes(key)) return null;
    const part = S.Body.anatomy().ranges.get(key);
    const left = key.endsWith('M');
    const base = left ? key.slice(0, -1) : key;
    return {
      key,
      part,
      side: left ? 1 : 0,
      yaw: cameraYaws[base] * (left ? -1 : 1),
      height: part.bounds.center[1] < 0.45 ? 0.68 : 0.82,
    };
  }
  function knee(pose, side) {
    if (!pose) return { point: K.sidePoint('knee', side ? 1 : -1), degrees: null, stance: null };
    const { hip, knee, ankle, stance } = pose.markers[side];
    const a = K.sub(knee, hip),
      b = K.sub(ankle, knee);
    return { point: knee, degrees: (180 / Math.PI) * Math.atan2(K.norm(K.cross(a, b)), K.dot(a, b)), stance };
  }
  function profile(group, selected) {
    if (!selected || !group?.emg || group.running) return null;
    const { emg, motion } = group;
    const index = (emg.sites || G.parts).indexOf(selected.key);
    if (index < 0 || !emg.amplitude?.center[index]) return null;
    const values = emg.amplitude.center[index];
    const start = selected.side ? (motion.leftOn ?? 50) : 0;
    const duration = selected.side ? (motion.leftStance ?? motion.stance) : motion.stance;
    const end = start + duration;
    const bands =
      end > 100
        ? [
            [0, end - 100],
            [start, 100],
          ]
        : [[start, end]];
    // Respect the source peak before display rounding. At 1.8 km/h
    // the left shin has two entries that both round to 68.4%.
    const peak = emg.peak[index];
    return {
      group,
      index,
      bands,
      values,
      key: selected.key,
      n: emg.n,
      speed: group.speed,
      walkway: !!emg.sites,
      low: emg.amplitude.q1[index],
      high: emg.amplitude.q3[index],
      mav: emg.mav[index],
      peak,
      sensitivity: emg.sensitivity[index],
    };
  }
  function reading(p, phase) {
    if (!p) return null;
    return {
      value: G.at(p.values, phase),
      low: G.at(p.low, phase),
      high: G.at(p.high, phase),
      microvolts: G.at(p.mav, phase),
      phase,
      peak: p.peak,
      sensitivity: p.sensitivity,
      n: p.n,
      speed: p.speed,
    };
  }
  // Stay in this stride where possible. Only move to an adjacent stride
  // of the same exercise if the requested phase falls in a transition.
  // This uses the global clock's inverse, never a second playback clock.
  function timeAt(session, row, range, progress, origin = 0) {
    const { bout, item, state } = row;
    if (!bout || !item || row.transition || !row.channels.length || !Number.isFinite(progress)) return null;
    const a = Math.max(range.from, 60 * bout.start),
      b = Math.min(range.to, 60 * bout.end);
    // Left stance can cross the right-contact seam. Keep both points in
    // the same cycle of the selected foot as the slider passes 100%.
    const steps = state.steps + (G.loop(progress - origin) - G.loop(row.phase - origin)) / 50;
    for (const offset of [0, 2, -2, 4, -4]) {
      const time = session.clock.crossing('steps', steps + offset);
      if (time === null || time < a || time >= b) continue;
      const next = session.frame(time);
      if (next.bout?.index === bout.index && next.item?.group === item.group && !next.transition) return time;
    }
    return null;
  }
  // Match only named sites with a reference channel in at least one group.
  // A missing side defaults to the right, the common ground of both studies.
  const names = {
    FJ1439: ['tibialis anterior', '전경골근', '앞정강근'],
    FJ1442: ['vastus lateralis', '외측광근', '가쪽넓은근'],
    FJ1433: ['rectus femoris', '대퇴직근', '넙다리곧은근'],
    FJ1397: ['medial gastrocnemius', '비복근내측두', '안쪽장딴지근'],
    FJ1436: ['semitendinosus', '반건양근', '반힘줄근'],
    FJ1394: ['lateral gastrocnemius', '비복근외측두', '가쪽장딴지근'],
    FJ1437: ['soleus', '가자미근'],
    FJ1443: ['vastus medialis', '내측광근', '안쪽넓은근'],
    FJ1418: ['gluteus maximus', '대둔근', '큰볼기근'],
    FJ1419: ['gluteus medius', '중둔근', '중간볼기근'],
  };
  function views() {
    return G.sites.map((key) => {
      const left = key.endsWith('M');
      const [en, ...ko] = names[left ? key.slice(0, -1) : key];
      const choices = [];
      for (const start of left ? ['왼쪽'] : ['오른쪽', '']) {
        for (const name of ko) {
          const part = start + name;
          choices.push(part, part + '추적', part + '근전도', part + '따라가기');
        }
      }
      for (const start of left ? ['left '] : ['right ', '']) {
        const part = start + en;
        choices.push(part, part + ' emg');
      }
      return ['state', ['mv-open', 'mv-layer-muscle', 'mv-pick-' + key], choices.join('|')];
    });
  }
  function path(hash) {
    const key = /^#world\/motion\/(fj\d{4}m?)$/i.exec(hash)?.[1].toUpperCase();
    return key && G.sites.includes(key) ? key : null;
  }
  S.MuscleFollow = Object.freeze({ site, knee, profile, reading, timeAt, views, path });
})(globalThis.HWMStudio);
