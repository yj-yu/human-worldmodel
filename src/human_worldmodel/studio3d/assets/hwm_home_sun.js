/* Geometric solar direction in the apartment frame. Seoul wall time (UTC+9),
 * no use of system time or location. Reference and bounds in tools/atlas/HOME.md.
 * East is right of north. The living room's long windows look along -Z. */
(function (root) {
  'use strict';
  const standard = Object.freeze({ date: '2026-05-05', facing: 123 });
  function valid({ date, facing } = {}) {
    if (
      typeof date !== 'string' ||
      !/^20\d\d-\d\d-\d\d$/.test(date) ||
      !Number.isInteger(facing) ||
      facing < 0 ||
      facing >= 360
    )
      return false;
    const ms = Date.parse(date);
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date;
  }
  const degrees = Math.PI / 180;
  // The geometric position from the NOAA GML daily worksheet (Meeus).
  // Use one clock for the sky, both shadow maps and the preview panel.
  function position(minute, { date, facing: az } = standard) {
    const { sin, cos } = Math;
    const latitude = 37.5665 * degrees,
      longitude = 126.978;
    const facing = az * degrees;
    const midnight = Date.parse(date) / 86400000 + 2440587.5 - 9 / 24;
    const t = (midnight - 2451545 + minute / 1440) / 36525;
    const mean = ((280.46646 + t * (36000.76983 + 0.0003032 * t)) % 360) * degrees;
    const anomaly = (357.52911 + t * (35999.05029 - 0.0001537 * t)) * degrees;
    const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
    const node = (125.04 - 1934.136 * t) * degrees;
    const correction =
      sin(anomaly) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
      sin(2 * anomaly) * (0.019993 - 0.000101 * t) +
      0.000289 * sin(3 * anomaly);
    const apparent = mean + degrees * (correction - 0.00569 - 0.00478 * sin(node));
    const seconds = 21.448 - t * (46.815 + t * (0.00059 - 0.001813 * t));
    const tilt = (23 + (26 + seconds / 60) / 60 + 0.00256 * cos(node)) * degrees;
    const dec = Math.asin(sin(tilt) * sin(apparent));
    const y = Math.tan(tilt / 2) ** 2;
    const bias =
      (4 / degrees) *
      (y * sin(2 * mean) -
        2 * e * sin(anomaly) +
        4 * e * y * sin(anomaly) * cos(2 * mean) -
        (y * y * sin(4 * mean)) / 2 -
        1.25 * e * e * sin(2 * anomaly));
    const hour = ((minute + bias + 4 * longitude - 9 * 60 - 720) * degrees) / 4;
    const east = -cos(dec) * sin(hour);
    const north = cos(latitude) * sin(dec) - sin(latitude) * cos(dec) * cos(hour);
    const up = sin(latitude) * sin(dec) + cos(latitude) * cos(dec) * cos(hour);
    return {
      altitude: Math.asin(up) / degrees,
      azimuth: (Math.atan2(east, north) / degrees + 360) % 360,
      ray: [east * cos(facing) - north * sin(facing), up, -east * sin(facing) - north * cos(facing)],
    };
  }

  function daylight(ray, lights, sky) {
    // Normalized visual exposure. The body has its own heat balance.
    const fade = (a, b, x) => {
      const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
      return u * u * (3 - 2 * u);
    };
    const day = fade(-0.105, 0.226, ray[1]);
    // Approximate obstruction by the distant wooded ridge and skyline.
    const sun = fade(0.078, 0.205, ray[1]) * (0.28 + 0.77 * Math.pow(Math.max(0, ray[1]), 0.75));
    const clear = sky === 'clear';
    const automatic = 0.122 + 0.878 * (1 - day) + (sky === 'rain' ? 0.181 : clear ? 0 : 0.066) * day;
    return [day, clear ? sun : 0, lights === 'on' ? 1 : lights === 'off' ? 0.015 : automatic];
  }
  // ATUS clock tables predict a target 15 minutes AFTER their origin.
  // Sum the five primary activities that explicitly require home or yard.
  // The table has no 04:00 target. Hold the nearest boundary value for
  // the graphic and never interpolate across two survey days.
  let activityTable;
  function neighbourhood(minute, { date } = standard) {
    const offset = minute - 240;
    const day = Math.floor(offset / 1440);
    const weekday = new Date(Date.parse(date) + day * 86400000).getUTCDay();
    const weekend = weekday === 6 || weekday === 0;
    const rhythm = root.HWMStudio.HomeRhythm;
    if (!activityTable) {
      const home = ['eat', 'household', 'work', 'leisure', 'exercise'].map((k) => rhythm.names.indexOf(k));
      activityTable = [false, true].map((off) =>
        Array.from({ length: 95 }, (_, i) => {
          const origin = (240 + 15 * i) % 1440;
          const p = rhythm.predict(origin, off, null).probabilities;
          return home.reduce((s, k) => s + p[k], 0);
        }),
      );
    }
    const at = (offset - day * 1440) / 15 - 1;
    const i = Math.min(94, Math.max(0, at));
    const lo = Math.floor(i),
      hi = Math.ceil(i);
    const rate = activityTable[+weekend];
    const share = rate[lo] + (i - lo) * (rate[hi] - rate[lo]);
    return { share, weekend, held: i !== at };
  }
  // Six directional sky slabs, six fixture slabs, one common sun mask.
  // Decode once for the eye probe and the renderer's RGB8 texture upload.
  const volumes = new WeakMap();
  function volume(light) {
    const cached = volumes.get(light);
    if (cached) return cached;
    const [nx, ny, nz] = light.grid.size;
    const n = nx * ny * nz;
    const planes = atob(light.planes);
    if (planes.length !== n * 13) throw new RangeError('Invalid light planes');
    const bytes = new Uint8Array(n * 18);
    for (let i = 0; i < n * 6; ++i) {
      bytes[3 * i] = planes.charCodeAt(i);
      bytes[3 * i + 1] = planes.charCodeAt(12 * n + (i % n));
      bytes[3 * i + 2] = planes.charCodeAt(6 * n + i);
    }
    volumes.set(light, bytes);
    return bytes;
  }
  root.HWMStudio.HomeSun = Object.freeze({
    volume,
    standard,
    valid,
    position,
    daylight,
    neighbourhood,
    same: (a, b) => a.date === b.date && a.facing === b.facing,
  });
})(globalThis);
