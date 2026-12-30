"""Learn fixed one-step coefficients in Brno and test adaptation in unseen people."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_next_data as data
    from . import meal_next_model as m
    from . import meal_next_score as score
    from . import meal_path_fit as path
else:
    import meal_next_data as data
    import meal_next_model as m
    import meal_next_score as score
    import meal_path_fit as path


def train(panel):
    return m.learn(panel.ids, panel.past, panel.previous, panel.truth)


def develop(panel):
    out = score.Outputs.empty(len(panel.ids))
    counts = []
    for train_mask, cal_mask, test_mask in path.splits(panel.ids):
        train_set, cal, test = [
            panel.take(ix) for ix in (train_mask, cal_mask, test_mask)
        ]
        counts.append([len(np.unique(p.ids)) for p in (train_set, cal, test)])
        coeff = train(train_set)
        scores = m.predict(cal.past, cal.previous, coeff)
        width = m.calibrate(cal.ids, scores, cal.truth, cal.past.spread)
        out.assign(np.flatnonzero(test_mask), test, coeff, width)
    dev = score.summarize(panel, out)
    spec = {
        **m.SPEC,
        "manifest": data.clock.source.MANIFEST,
        "people": dev["all"]["people"],
        "meals": dev["all"]["series"],
    }
    fit = {
        **spec,
        "pooled": train(panel),
        "factor": m.calibrate(panel.ids, out.center, panel.truth, panel.past.spread),
    }
    return fit, {**spec, "partitions": counts, **dev}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("brno", type=Path)
    p.add_argument("--download", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    panel, flow = data.brno(args.brno, args.download)
    if (len(panel.ids), len(np.unique(panel.ids)), panel.matched.sum()) != (
        578,
        58,
        566,
    ):
        raise ValueError("Unexpected Brno sample")
    fit, dev = develop(panel)
    score.common.dump(m.FIT, fit, args.check)
    score.common.dump(m.DEV, {**dev, "flow": flow}, args.check)
    print("Brno population", fit["pooled"], flush=True)
    for name in ("local_vs_hold", "local_vs_pooled", "pooled_vs_hold"):
        print(name, dev["all"]["paired"][name]["mae"])


if __name__ == "__main__":
    main()
