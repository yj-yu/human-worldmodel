/* A local checkpoint contains simulation inputs only. Accept the exact
 * compact format emitted by this version, without arbitrary text or extra
 * fields. Always re-derive the schedule and the body before offering it. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const format = 'hwm.home/1',
    limit = 256 * 1024;
  const check = (ok) => {
    if (!ok) throw new RangeError('homeFile');
  };
  function dump({ day, player, lights }) {
    const { person, entry, start, temperature, metres, pending } = day;
    const { p, yaw, pitch, heading, phase, follow, plan } = player;
    const visits = day.log.map((x) => [x.id, x.end - x.at, x.temperature, x.place, x.action]);
    const raw =
      JSON.stringify({
        format,
        person,
        start,
        entry,
        visits,
        metres,
        pending,
        temperature,
        lights,
        player: { p, yaw, pitch, heading, phase, follow, plan },
      }) + '\n';
    check(raw.length <= limit);
    return raw;
  }
  function load(raw) {
    try {
      check(typeof raw === 'string' && raw.length <= limit && new TextEncoder().encode(raw).length <= limit);
      const data = JSON.parse(raw);
      check(data?.format === format && ['auto', 'on', 'off'].includes(data.lights));
      const { p, yaw, pitch, heading, phase, follow, plan } = data.player;
      check(Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && S.HomeMap.free(p));
      check([yaw, pitch, heading, phase].every(Number.isFinite) && Math.abs(yaw) < 1e8 && Math.abs(heading) < 1e8);
      check(pitch >= -1.2 && pitch <= 0.97 && phase >= 0 && phase < Math.PI * 2);
      check(typeof plan === 'boolean' && typeof follow === 'boolean');
      check(Array.isArray(data.entry.events) && data.entry.events.every((e) => typeof e.kind === 'string'));
      const player = { ...S.HomePlayer.initial(), p, yaw, pitch, heading, phase, follow, plan };
      const day = S.HomeDay.replay(data);
      const result = { day, player, lights: data.lights };
      // Re-encoding also rejects duplicate keys, arbitrary extra fields,
      // inconsistent positions and unrecognised profile or recipe fields.
      check(raw.trim() === dump(result).trim());
      return result;
    } catch {
      throw new RangeError('homeFile');
    }
  }
  S.HomeArchive = Object.freeze({ load, dump, limit });
})(globalThis);
