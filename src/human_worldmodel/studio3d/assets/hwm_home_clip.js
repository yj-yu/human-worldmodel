/* Share a single physical visit and a single animation clock across
 * live actions, log replays and uncommitted previews. No view owns time. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay;
  function config(result, row, hold = false) {
    const { id, at, end, action } = row,
      dt = end - at,
      kind = action?.kind || 'rest';
    const prior =
      row.resumeAt === undefined ? 0 : H.leftovers(result, row.at).find((p) => p.at === row.resumeAt).eaten;
    const config = {
      at,
      hold,
      id,
      kind,
      foods: (action?.offer?.items ?? action?.items)?.map((e) => e.id),
      plate: S.HomeServing.plan(action, prior, id),
      rpm: action?.rpm,
      watts: kind === 'ergometer' ? action.amount : undefined,
      water: kind === 'water' ? S.Dynamics.offered(action).amount : undefined,
      minutes: kind === 'water' ? (action.offer?.duration ?? dt) : dt,
      kept: dt,
      served: id === 'table' && kind === 'meal',
      cooking: kind === 'cook' ? S.HomeHob.schedule(row, action.pot) : null,
      previousPot: action?.fromPot ? null : S.HomeHob.state(result, at),
      washing: kind === 'dishes' ? S.HomeDishes.schedule(H.dishQueue(result, at), dt) : null,
    };

    // Write the values that were available upon sitting down. Replaying
    // a desk visit may seek anywhere without reading the end in advance.
    if (id === 'toilet' && kind === 'void') {
      const sample = result.run.samples.find((s) => s.at === at);
      if (sample) config.bath = S.HomeUroflow.profile(sample);
    }
    if (id === 'bed' && (kind === 'asleep' || kind === 'rest')) config.transfer = true;
    if (id === 'desk') config.typing = S.HomeTyping.note(result.run.data, at);
    if (config.plate?.portions) {
      const start = S.HomeHob.bowl(result, row.resumeAt ?? at, at);
      if (start) config.plate.heat = { start, temperature: row.temperature, air: row.air };
    }
    return config;
  }
  function clock(cfg) {
    const sofa = cfg.id === 'sofa';
    const seated = cfg.transfer
      ? S.HomeBed.clock(cfg)
      : sofa
        ? S.HomeChair.clock(cfg.facing, cfg.kept)
        : cfg.bath
          ? S.HomeBath.clock(cfg)
          : null;
    const seconds =
      cfg.plate?.bites || cfg.plate?.portions
        ? S.HomeServing.seconds(cfg.plate)
        : seated
          ? seated.seconds
          : cfg.cooking
            ? (S.HomeHobRender.seconds * cfg.kept) / cfg.cooking.duration
            : cfg.washing
              ? cfg.washing.seconds
              : cfg.kind === 'wash'
                ? S.HomeWash.seconds
                : cfg.kind === 'water'
                  ? (cfg.id === 'sink' ? 4.6 : 3.05) * S.HomeCup.cycles(cfg)
                  : cfg.kind === 'asleep'
                    ? 4.6
                    : cfg.kind === 'ergometer'
                      ? S.HomePedal.seconds
                      : cfg.kind === 'rest'
                        ? 2
                        : 2.8 * Math.min(4, cfg.foods?.length || 1);
    const timeline = cfg.plate
      ? S.HomeServing.timeline(cfg.plate)
      : cfg.kind === 'water'
        ? S.HomeCup.timeline(cfg)
        : seated;
    const end = timeline?.end ?? 1;

    return { seated, timeline, seconds: cfg.typing ? cfg.typing.ms / 1000 : seconds, end };
  }
  function objects(scene, phase) {
    if (scene.action.cooking) {
      scene.pot = S.HomeHobRender.sample(scene.action.cooking, phase, scene.action.kept);
      scene.action.heating = scene.pot;
    } else scene.pot = scene.action.previousPot && S.HomeHob.state(scene.shown, scene.at);
    if (scene.action.washing) Object.assign(scene.action, S.HomeDishes.sample(scene.action.washing, phase));
  }
  S.HomeClip = Object.freeze({ config, clock, objects });
})(globalThis);
