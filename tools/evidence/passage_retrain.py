"""Re-create the locked Brno path study via the portable local trainer.

The UTF-8 CSV stays in memory and is discarded. Only group results and the
largest absolute parameter deltas are printed. No transfer data or fitting
decisions based on the target site. See docs/62-train.md.
"""

from __future__ import annotations

import argparse
import io
import json
import subprocess
from pathlib import Path

import numpy as np

from human_worldmodel.learning import meal_training as t

if __package__:
    from . import passage_fit as fit
else:
    import passage_fit as fit


def rows(episodes):
    def levels(a):
        return tuple(None if np.isnan(v) else float(v) for v in a)

    keys = {}
    for day, e in enumerate(episodes):
        # Only the clock and person partition are used in a grouped fit.
        # The public selector drops absolute dates. Give each start a
        # separate dummy day to avoid collisions in this round-trip check.
        # This adapter must never be used for forward validation.
        assert (
            e.single
            and e.quiet
            and all(m.at == e.items[0].at and m.minutes == 15 for m in e.items)
        )
        dose = np.sum([m.grams for m in e.items], axis=0).tolist()
        yield t.MealRecord(
            "local",
            keys.setdefault(e.person, len(keys)),
            day * 1440 + int(e.minute),
            t.Portion(float(e.items[0].at), 15, *dose),
            levels(e.history),
            levels(e.target),
        )
    if len(keys) < 2:
        raise ValueError("Expected multiple participants for this grouped check")


def check(brno, *, node=False):
    stream = io.StringIO(newline="")
    t.write_csv(stream, rows(fit.data.load(brno, "brno").single))
    stream.seek(0)
    model, r = t.train(t.read_csv(stream))
    release = json.loads(fit.FIT.read_bytes())
    study = json.loads(fit.RESULTS.read_bytes())["brno"]["rise20"]
    print(r.dumps())
    assert r.split == "person" and r.scored_people == study["people"]
    assert r.scored_meals == study["starts"]
    for key in ("weights", "second"):
        gap = np.max(np.abs(np.array(getattr(model, key)) - release["fit"][key]))
        print(key, format(gap, ".4g"))
        assert gap < 1e-9
    for key in ("full", "adjacent", "frequency"):
        assert abs(getattr(r, key + "_score") - study["models"][key]["score"]) < 5.1e-10
    assert abs(r.predicted_by_60 - study["models"]["full"]["by_quarter"][-1]) < 5.1e-10
    assert abs(r.observed_by_60 - study["by_quarter"][-1]) < 5.1e-10
    print("Held-out scores and visit rates match to nine decimals.")
    if node:
        other = json.loads(
            subprocess.run(
                ["node", Path(__file__).with_name("meal_parity.cjs")],
                input=stream.getvalue(),
                encoding="utf-8",
                capture_output=True,
                check=True,
            ).stdout
        )
        from_browser = t.SensorModel.loads(json.dumps(other["model"]))
        assert from_browser.source == model.source
        for key in ("weights", "second"):
            gap = np.max(
                np.abs(np.array(getattr(model, key)) - getattr(from_browser, key))
            )
            print("JS / Python", key, format(gap, ".4g"))
            assert gap < 1e-9
        report = json.loads(r.dumps())
        for key, value in report.items():
            if isinstance(value, float):
                assert abs(other["report"][key] - value) < 1e-12
            else:
                assert other["report"][key] == value
        print("Two independent trainer reports agree to 1e-12.")


if __name__ == "__main__":
    cmd = argparse.ArgumentParser(description=__doc__)
    cmd.add_argument("brno", type=Path)
    cmd.add_argument(
        "--node",
        action="store_true",
        help="repeat locally using the browser trainer in Node",
    )
    args = cmd.parse_args()
    check(args.brno, node=args.node)
