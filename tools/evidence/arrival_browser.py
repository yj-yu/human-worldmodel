"""Exercise the browser transition in V8 against all PyTorch study outputs.

The original recordings and split-specific parameters stay local. Pipes carry
each batch into Node and return counts and maximum errors only. The external
site uses the actual bundled population weights.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import arrival_check as checks
else:
    import arrival_check as checks

study = checks.study
f = study.f
SCRIPT = Path(__file__).with_suffix(".cjs")


def compare(sessions, foods, root, old, external):
    totals = {"point": 0, "radius": 0, "max_point": 0.0, "max_radius": 0.0}
    jobs = {}

    def run():
        if not jobs:
            return
        result = subprocess.run(
            ["node", str(SCRIPT)],
            check=True,
            text=True,
            input=json.dumps(jobs, separators=(",", ":"), allow_nan=False),
            stdout=subprocess.PIPE,
            timeout=600,
        )
        report = json.loads(result.stdout)
        for key, count in totals.items():
            if key.startswith("max_"):
                totals[key] = max(count, report[key])
            else:
                totals[key] += report[key]
        print("V8", jobs["fold"], report, flush=True)
        jobs.clear()

    def audit(k, lag, test, ix, answer):
        if k != jobs.get("fold"):
            run()
            jobs.update(fold=k, recordings=[])
            if k != 7:
                jobs["net"] = f.weights(root, old, k)[0]
            for i in test:
                z = sessions[i]
                d = z.diary
                rows = np.column_stack(
                    (
                        d[:, 3:6] * [50.0, 20.0, 25.0],
                        d[:, 6:12],
                        d[:, 13:15],
                        np.nan_to_num(z.series, nan=-1.0),
                    )
                )
                jobs["recordings"].append(
                    {"clock": 5 * int(z.start), "rows": rows.tolist(), "work": []}
                )
        arms = ("replay", "full") if not lag else ("replay", "omit", "now")
        outputs = {
            arm: np.concatenate([answer[arm], answer[arm + "_radius"]], axis=-1)
            for arm in arms
        }
        for j, (r, t) in enumerate(zip(ix.session, ix.step, strict=True)):
            expected = {arm: v[j].tolist() for arm, v in outputs.items()}
            jobs["recordings"][r]["work"].append((int(t), int(lag), expected))

    report = study.evaluate(sessions, foods, root, old, external, audit=audit)
    run()
    original = json.loads(study.OUTPUT.read_text())["duke" if external else "brno"]
    checks.check(study.pack(report) == original, "Posted report changed")
    expected = sum(
        2 * 4 * (2 if key == "rolling" else 3) * r["glucose"]["30"]["issued"]
        for key, r in original["scores"].items()
    )
    checks.check(totals["point"] == expected == totals["radius"], "Unverified outputs")
    return totals


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for folder in ("brno", "duke", "new", "old"):
        p.add_argument(folder, type=Path)
    args = p.parse_args()
    for place in ("brno", "duke"):
        ext = place == "duke"
        z, g = f.load(getattr(args, place), ext)
        print(place, compare(z, g, args.new, args.old, ext))
