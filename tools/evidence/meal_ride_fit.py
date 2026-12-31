"""Dublin fit, same-person repeats and outcome-free forecasts for two other sites."""

from __future__ import annotations

import argparse
from dataclasses import asdict

import numpy as np

if __package__:
    from . import meal_ride_model as m
    from . import meal_ride_world as w
else:
    import meal_ride_model as m
    import meal_ride_world as w

c = m.c
# Times from the Dunedin methods, clock starts with food.
CHECKS = (15, 30, 45, 60, 90, 120)
SCHEDULES = {
    "sensor": ("immediate", "delayed", "breaks"),
    "capillary": ("early", "late"),
}


def internal(clock, source, target):
    x = clock.design()
    weights = m.train(x, source)
    traces = m.predictions(x, weights, clock.effect)
    out = {}
    for endpoint, key in zip(m.SIGNALS, "CG", strict=True):
        time, delta = m.readings(key, target)
        candidates = (
            ("sensor", "filtered_capillary", "filtered_studio")
            if key == "G"
            else ("capillary", "studio")
        )
        out[endpoint] = {
            "minutes": time,
            "data": delta,
            "predicted": {k: traces[k][time] for k in candidates},
            "error": {k: m.assess(delta, traces[k][time]) for k in candidates}
            | {"zero": m.assess(delta, np.zeros_like(delta))},
        }
    return out


def block_means(u):
    if u.shape[0] != 121 or not np.isfinite(u).all():
        raise ValueError("Require a complete two-hour clock")
    interval = (u[:-1] + u[1:]) * 0.5
    blocks = interval.reshape((4, 30, *u.shape[1:]))
    return blocks.mean(axis=1)


def external(weights, *, constant=False, lag=10, earlier=False, unloaded=None):
    """Never read measured outcomes at external sites."""
    clocks = w.simulate()
    forecasts = {}
    for signal, schedules in SCHEDULES.items():
        for label in schedules:
            clock = clocks["breaks_25" if label == "breaks" and earlier else label]
            load = unloaded if signal == "capillary" else None
            results = m.predictions(
                clock.design(constant, load), weights, clock.effect, lag
            )
            if signal == "capillary":
                start = clock.condition.bouts[0][0]
                t = np.array([t for t in CHECKS if t > start])
                forecasts[label] = {"minutes": t, signal: results[signal][t]}
            else:
                forecasts[label] = {
                    "blocks": np.arange(30, 121, 30),
                    **{
                        k: block_means(results[k])
                        for k in ("sensor", "filtered_studio", "filtered_capillary")
                    },
                }
    return forecasts


def fit_all():
    clocks = w.simulate()
    main = clocks["dublin"]
    x = main.design()
    weights = m.train(x)
    report = {
        "plan": m.PLAN,
        "dynamics": m.SHA,
        "world": m.WORLD,
        "digitization": c.audit(),
        "ridge": m.PENALTY,
        "features": m.FEATURES,
        "weights": weights,
        "drive_cost": m.COST,
        "primary": internal(main, "primary", "primary"),
        "first_to_second": internal(main, "1", "2"),
        "second_to_first": internal(main, "2", "1"),
    }
    checks = {
        "primary": external(weights),
        "appendix": external(m.train(x, "appendix")),
        "centered": external(m.train(x, "centered")),
        "constant": external(m.train(main.design(True)), constant=True),
        "lag5": external(weights, lag=5),
        "lag15": external(weights, lag=15),
        "breaks_25": external(weights, earlier=True),
        "unloaded": external(weights, unloaded=0.0000076 * 40**3),
        **{
            k: external(m.train(clocks[k].design()))
            for k in ("light", "heavy", "short")
        },
    }
    # Keep the pixel perturbation law fixed, without 18,000 extra stored numbers.
    pixels = external(m.train(x, "pixels"))
    quantiles = {
        k: np.quantile(
            row["sensor" if k in SCHEDULES["sensor"] else "capillary"],
            [0.025, 0.5, 0.975],
            axis=1,
        )
        for k, row in pixels.items()
    }
    out = {
        "plan": m.PLAN,
        "dynamics": m.SHA,
        "units": "mg/dL, cycling minus seated",
        "conditions": {k: asdict(v.condition) for k, v in clocks.items()},
        "pixel_checks": {
            "draws": m.REPS,
            "seed": m.SEED,
            "prediction_quantiles": quantiles,
        },
        **checks,
    }
    return m.rounded(report), m.rounded(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="verify without writing")
    args = parser.parse_args()
    report, forecasts = fit_all()
    for path, value in ((m.FIT, report), (m.PREDICTIONS, forecasts)):
        data = m.serialize(value)
        if args.check:
            if path.read_text() != data:
                raise SystemExit("Stale " + path.name)
        else:
            path.write_text(data, encoding="utf-8")
        print(path.name, m.digest(path))
    for key in ("primary", "first_to_second", "second_to_first"):
        print(
            key,
            {
                k: {arm: round(value["mae"], 2) for arm, value in row["error"].items()}
                for k, row in report[key].items()
            },
        )


if __name__ == "__main__":
    main()
