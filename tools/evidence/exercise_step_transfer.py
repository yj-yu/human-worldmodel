"""Transfer the fitted Brno respiratory models unchanged, blinded to power and pulse."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

if __package__:
    from . import exercise_step_data as data
    from . import exercise_step_model as m
    from . import exercise_step_score as score
else:
    import exercise_step_data as data
    import exercise_step_model as m
    import exercise_step_score as score

SHA = "8e13ba1f571f21adf53e664cbb65ad69a54eef6e1b4ac8c8837fcb851bd61637"
SITES = ("lateral", "walk", "treadmill")


def frozen():
    raw = m.FIT.read_bytes()
    if sha256(raw).hexdigest() != SHA:
        raise ValueError("changed Brno weights")
    return json.loads(raw)["models"]


def exercise(files, models):
    results = {}
    for key, offset, weighted in (
        ("nominal", 0, False),
        ("shift", 15, False),
        ("duration", 0, True),
    ):
        bins, counts = data.summarize(files, False, offset, weighted)
        windows, missing = data.windows(bins, bike=False)
        report = score.score(windows, score.ahead(windows, models, score.TRAVEL))
        report.update(counts=counts, excluded=missing)
        results[key] = report
    return results


def meets(r):
    rows = r["metrics"]["oxygen"]["models"]
    return score.smaller(r, "joint-own") and rows["joint"]["mae"] < rows["hold"]["mae"]


def results(root):
    models = frozen()
    by = {}
    for site in SITES:
        files = data.treadmill(root) if site == "treadmill" else data.redata(root, site)
        by[site] = exercise(files, models)
    return {
        "plan": m.PLAN,
        "sha256": SHA,
        "transfer": all(meets(r["nominal"]) for r in by.values()),
        "studies": by,
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("root", type=Path)
    ap.add_argument("--check", action="store_true")
    opt = ap.parse_args()
    if not m.CV.exists() or json.loads(m.CV.read_bytes())["sha256"] != SHA:
        raise ValueError("run grouped evaluation first")
    m.save(results(opt.root), m.TRANSFER, opt.check)


if __name__ == "__main__":
    main()
