"""Compare learned estimates across controlled menus and two sensor logs."""

from __future__ import annotations

import argparse
from collections import defaultdict
from dataclasses import asdict
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_common as m
    from . import meal_common_data as data
    from . import meal_common_plot as plot
    from . import meal_common_verify as verify
    from . import meal_memory as logs
    from . import meal_repeats_data as train
    from .dual_cgm_study import native, text
else:
    import meal_common as m
    import meal_common_data as data
    import meal_common_plot as plot
    import meal_common_verify as verify
    import meal_memory as logs
    import meal_repeats_data as train
    from dual_cgm_study import native, text

PLAN = "3b32e272bed1f0c97952c8de2437b835c7e8eb76"
OUTPUT = Path(__file__).with_name("meal_common_results.json")


def portable(episodes, w):
    """First three complete meals in one recording. No site template."""
    grouped = defaultdict(list)
    base = logs.frozen()
    for log in episodes:
        if len(log) < 5:
            continue
        pred = logs.predict(log, 3, base)
        u = m.offsets(log.x[:3] @ base, log.y[:3])
        pred["common"] = pred["population"] + w.common * u
        m.check_contrast(pred, "population", ("common",))
        obs = log.y[3:5]
        costs = {
            k: np.array(
                [np.abs(v - obs).mean(), np.abs(np.diff(v - obs, axis=0)).mean()]
            )
            for k, v in pred.items()
        }
        grouped[log.person].append(costs)
    if len(grouped) < 5:
        return {"omitted": "Fewer than five participants"}
    out = {"people": len(grouped), "recordings": sum(map(len, grouped.values()))}
    for j, task in enumerate(("level", "contrast")):
        rows = {
            k: np.array(
                [
                    np.mean([record[k][j] for record in values])
                    for values in grouped.values()
                ]
            )
            for k in pred
        }
        out[task] = {
            "mae": {k: v.mean() for k, v in rows.items()},
            "commonVsPopulation": m.change(rows["common"], rows["population"]),
        }
    return out


def run(wu, archive, brno, duke):
    weights, people = m.fit(train.wu(wu)[0])
    subject, earlier, flow = data.load(archive)
    brno_rows = logs.brno(brno)
    duke_rows = logs.big_ideas(duke)
    checks = {
        "cgmacros": verify.check(verify.site(subject, weights), weights),
        "earlier": verify.check(verify.site(earlier, weights), weights),
        "brno": verify.check(verify.logs(brno_rows, logs.frozen(), weights), weights),
        "duke": verify.check(verify.logs(duke_rows, logs.frozen(), weights), weights),
    }
    primary = m.summary(m.lunches(subject, weights))
    primary["rangeAfterOmission"] = m.omission(subject, weights)
    return native(
        {
            "plan": PLAN,
            "forecastChecks": checks,
            "archive": data.d.SHA,
            "wu": train.CGM_SHA256,
            "nutrientModel": logs.BASE,
            "weights": asdict(weights),
            "trainingPeople": people,
            "seed": m.SEED,
            "selection": flow,
            "primary": primary,
            "early": m.summary(m.lunches(earlier, weights)),
            "inclusive": m.summary(m.lunches(subject, weights, include_prior=True)),
            "excludeFromReference": m.summary(
                m.lunches(subject, weights, clean_site=True)
            ),
            "repeated": m.summary(m.breakfasts(subject, weights), "separate", "shrink"),
            "brno": portable(brno_rows, weights),
            "duke": portable(duke_rows, weights),
        }
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ["wu", "cgmacros", "brno", "duke"]:
        parser.add_argument(name, type=Path)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--check", action="store_true")
    group.add_argument("--write", action="store_true")
    opt = parser.parse_args()
    result = run(opt.wu, opt.cgmacros, opt.brno, opt.duke)
    files = {OUTPUT: text(result), plot.PLOT: plot.render(result)}
    for path, raw in files.items():
        if opt.write:
            path.write_text(raw, encoding="utf-8")
        elif opt.check:
            if raw != path.read_text(encoding="utf-8"):
                raise ValueError(f"Stale {path.name}")
        elif path == OUTPUT:
            print(raw)
    print(result["weights"])
    print("Switched, lunch", result["primary"]["switched"]["level"]["comparison"])


if __name__ == "__main__":
    main()
