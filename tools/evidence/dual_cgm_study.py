"""Score a prespecified sensor-switch test and write aggregates only."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import dual_cgm as m
    from . import dual_cgm_data as data
    from . import dual_cgm_plot as plot
    from . import meal_repeats as repeat
    from . import meal_repeats_data as old
else:
    import dual_cgm as m
    import dual_cgm_data as data
    import dual_cgm_plot as plot
    import meal_repeats as repeat
    import meal_repeats_data as old


PLAN = "aa4b3a019b720b32e71980d20d6998d208449c72"
OUTPUT = Path(__file__).with_name("dual_cgm_results.json")
ASSET = OUTPUT.parents[2] / "src/human_worldmodel/studio3d/assets/hwm_meal_repeats.js"
JS = r"""
require(process.argv[1])
const {MealRepeats}=HWMStudio
const {alpha,rows}=JSON.parse(require('fs').readFileSync(0,'utf8'))
for(const {mean,history,expected} of rows) {
  const m=MealRepeats.create()
  for(const i of [0,1]) m.add(i,mean[i],history[i])
  const r=m.pair(0,1,[alpha,alpha])
  const close=(x,y)=>Math.abs(x-y)<1e-9
  if (!r.a.every((x,j)=>close(x,expected[0][j])) ||
      !r.b.every((x,j)=>close(x,expected[1][j])) ||
      !r.difference.every((x,j)=>close(x,expected[1][j]-expected[0][j]))) {
    throw Error('Disagreement in repeat prediction')
  }
}
console.log(rows.length)
"""


def check_javascript(predicted):
    """Local pipe only, with no target curves, dates or identifiers."""
    rows = []
    for i in range(len(predicted.owner)):
        for side in (0, 1):
            rows.append(
                {
                    key: predicted.forecasts[method][i, :, side].tolist()
                    for key, method in [
                        ("mean", "mean"),
                        ("history", "copy"),
                        ("expected", "shrink"),
                    ]
                }
            )
    process = subprocess.run(
        ["node", "-e", JS, str(ASSET)],
        input=json.dumps({"alpha": m.ALPHA, "rows": rows}, allow_nan=False),
        check=True,
        capture_output=True,
        text=True,
    )
    if int(process.stdout) != len(rows):
        raise ValueError("Incomplete check")
    return len(rows)


def native(value):
    if isinstance(value, dict):
        return {k: native(v) for k, v in value.items()}
    if isinstance(value, (list, np.ndarray, tuple)):
        return [native(v) for v in value]
    if isinstance(value, np.integer):
        return int(value)
    if isinstance(value, (float, np.floating)):
        result = round(float(value), 8)
        return result if result else 0.0
    return value


def study(wu, archive):
    slope = repeat.fit(old.wu(wu)[0])["shrink"]
    if not np.allclose(slope, [m.ALPHA] * 2, atol=1e-12, rtol=0):
        raise ValueError("Training changed")
    panel, early, flow = data.load(archive)
    model_checks = sum(check_javascript(m.evaluate(p)) for p in (panel, early))
    return native(
        {
            "plan": PLAN,
            "archive": data.SHA,
            "wu": old.CGM_SHA256,
            "weight": m.ALPHA,
            "seed": m.SEED,
            "eligibility": flow,
            "forecastChecks": model_checks,
            **m.report(panel, early),
        }
    )


def text(report):
    return json.dumps(report, indent=2, allow_nan=False, ensure_ascii=False) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wu", type=Path)
    parser.add_argument("cgmacros", type=Path)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    report = study(args.wu, args.cgmacros)
    raw = text(report)
    figure = plot.render(report)
    if args.write:
        OUTPUT.write_text(raw, encoding="utf-8")
        plot.PLOT.write_text(figure, encoding="utf-8")
    elif args.check:
        if raw != OUTPUT.read_text(encoding="utf-8") or figure != plot.PLOT.read_text(
            encoding="utf-8"
        ):
            raise ValueError("Stale summary")
    else:
        print(raw)
    print(report["forecastChecks"], "local forecast checks")
    print(report["primary"])


if __name__ == "__main__":
    main()
