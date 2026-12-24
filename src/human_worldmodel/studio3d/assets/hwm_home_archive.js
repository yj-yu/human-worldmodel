/* A local checkpoint contains simulation inputs and the saved view. Accept the exact
 * compact format emitted by this version, without arbitrary text or extra
 * fields. Always re-derive the schedule and the body before offering it. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const original = 'hwm.home/1',
    climate = 'hwm.home/2',
    outside = 'hwm.home/3',
    sunlight = 'hwm.home/4',
    windowed = 'hwm.home/5',
    resumed = 'hwm.home/6',
    appliance = 'hwm.home/7',
    particles = 'hwm.home/8',
    seeded = 'hwm.home/9',
    walked = 'hwm.home/10',
    limit = 256 * 1024;
  const check = (ok) => {
    if (!ok) throw new RangeError('homeFile');
  };
  function dump({ day, player, lights, sky = 'clear', sun = S.HomeSun.standard }) {
    check(S.HomeSun.valid(sun));
    const seasonal = !S.HomeSun.same(sun, S.HomeSun.standard);
    check(S.HomeMap.skies.includes(sky));
    const { person, entry, start, temperature, metres, pending } = day;
    const { p, yaw, pitch, heading, phase, follow, plan } = player;
    // Keep producing old, byte-compatible files when all air settings
    // are implicit. A version 2 visit names both settings, even at defaults.
    const changed = (x) => x.opening !== 0 || x.maxAch !== 3;
    // A tenth field points to an earlier interrupted visit. Food mass
    // and nutrients are always recomputed, never restored as a balance.
    const cooked = day.log.some((x) => x.id === 'hob');
    const returns = day.log.some((x) => x.resumeAt !== undefined);
    // A walk has no single place. For that row only, the place slot
    // holds pairs of distances where the path is beyond the doorway.
    const crossing = !!day.pendingOutdoor || day.log.some((x) => x.outdoorWalk);
    const dust = S.HomeDay.hasParticles(day) || day.log.some(S.HomeDay.hasParticles);
    const ventilation = dust || returns || changed(day) || day.log.some(changed);
    const extended =
      ventilation ||
      seasonal ||
      sky !== 'clear' ||
      S.HomeDay.nonstandardAir(day) ||
      day.log.some(S.HomeDay.nonstandardAir);
    const visits = day.log.map((x) => [
      x.id,
      x.end - x.at,
      x.temperature,
      x.outdoorWalk ?? x.place,
      x.action,
      ...(extended ? [x.humidity, x.air] : []),
      ...(ventilation ? [x.opening, x.maxAch] : []),
      ...(dust ? [x.ambient, x.cadr] : []),
      ...(x.resumeAt === undefined ? [] : [x.resumeAt]),
    ]);
    const raw =
      JSON.stringify({
        format: crossing
          ? walked
          : entry.pm !== undefined
            ? seeded
            : dust
              ? particles
              : cooked
                ? appliance
                : returns
                  ? resumed
                  : ventilation
                    ? windowed
                    : seasonal
                      ? sunlight
                      : sky !== 'clear'
                        ? outside
                        : extended
                          ? climate
                          : original,
        person,
        start,
        entry,
        visits,
        metres,
        pending,
        ...(day.pendingOutdoor ? { pendingOutdoor: day.pendingOutdoor } : {}),
        temperature,
        ...(extended ? { humidity: day.humidity, air: day.air } : {}),
        ...(ventilation ? { opening: day.opening, maxAch: day.maxAch } : {}),
        ...(dust ? { ambient: day.ambient, cadr: day.cadr } : {}),
        lights,
        ...(seasonal || sky !== 'clear' ? { sky } : {}),
        ...(seasonal ? { sun: { date: sun.date, facing: sun.facing } } : {}),
        player: { p, yaw, pitch, heading, phase, follow, plan },
      }) + '\n';
    check(raw.length <= limit);
    return raw;
  }
  function load(raw) {
    try {
      check(typeof raw === 'string' && raw.length <= limit && new TextEncoder().encode(raw).length <= limit);
      const data = JSON.parse(raw);
      check(
        [
          original,
          climate,
          outside,
          sunlight,
          windowed,
          resumed,
          appliance,
          particles,
          seeded,
          walked,
        ].includes(data?.format) && ['auto', 'on', 'off'].includes(data.lights),
      );
      const { p, yaw, pitch, heading, phase, follow, plan } = data.player;
      check(Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
      const position = S.HomeMap.fromArchive(p, data.opening ?? 0);
      check(position);
      check(
        [yaw, pitch, heading, phase].every(Number.isFinite) && Math.abs(yaw) < 1e8 && Math.abs(heading) < 1e8,
      );
      check(pitch >= S.HomePlayer.lookDown && pitch <= 0.97 && phase >= 0 && phase < Math.PI * 2);
      check(typeof plan === 'boolean' && typeof follow === 'boolean');
      check(Array.isArray(data.entry.events) && data.entry.events.every((e) => typeof e.kind === 'string'));
      const player = { ...S.HomePlayer.initial(), p, yaw, pitch, heading, phase, follow, plan };
      const day = S.HomeDay.replay(data);
      check(S.HomeMap.free(position, S.HomeMap.radius, day.opening));
      const result = {
        day,
        player,
        lights: data.lights,
        sky: data.sky ?? 'clear',
        sun: data.sun ?? S.HomeSun.standard,
      };
      // Re-encoding also rejects duplicate keys, arbitrary extra fields,
      // inconsistent positions and unrecognised profile or recipe fields.
      check(raw.trim() === dump(result).trim());
      if (position !== p) {
        result.relocated = true;
        result.player.p = position;
      }
      return result;
    } catch {
      throw new RangeError('homeFile');
    }
  }
  S.HomeArchive = Object.freeze({ load, dump, limit });
})(globalThis);
