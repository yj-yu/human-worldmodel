# A delayed glucose response from the first two hours

[Plan](EXPOSURE_DELAY_PLAN.md) · [Source and area analysis](EXPOSURE_OGTT.md) ·
[Transfer test](EXPOSURE_MIXTURE.md) · [Paper](https://doi.org/10.1038/s41467-026-71798-x)

At four hours the combination-period glucose median fell below baseline.
We asked whether a delayed response could reproduce this and lower errors
in all three periods. The primary test failed in period three.

## Information available

We knew the complete curves in periods one and two, the thumbnail of all
three curves, mean areas and fitted parameters in the paper. We set the
[plan](EXPOSURE_DELAY_PLAN.md) at `8d6afc25` and archived the
[forecasts](exposure_delay_fit.json) in `4a15aa40` before reading the
precise 150, 180 and 240 minute medians for period three. The scoring code
requires the original forecast hash. This was retrospective model development.

Only time zero and 30, 60, 90 and 120 minutes enter the fits. Each
period uses its own measured starting median (141, 130, 146 mg/dL) and
its own two fitted rates per model. All are from column E of `Data in
FigureS3` (rows 10–17, 107–114, 204–211). The last three measurements in
each block are scored separately. A median at each time need not trace
the physiology of any single participant.

## What was changed

Keep the effective 60 g input, 14 L volume, 100 mL/min filtration and
the glucose-dependent fractional excretion model. Apply normalized
periodic empagliflozin plasma exposure in period one, multiply by 0.9753
in period two and set to zero in period three. There is no fitted
dorzagliatin distribution. The parameters describe an observed response.

Cross two appearance functions (gamma or 120 minutes of constant release
followed by first-order transfer) with immediate or lagged removal.
The lagged state integrates positive incremental mass with a time
constant of about 1.37 h borrowed from the remote effect in Supplementary
Appendix B. The lag represents ongoing action after glucose has peaked.
It has no glucose content and is never counted as a second compartment.
See the plan for the differential equations and assumptions.

Four bounded least-squares starts use only the first two hours, holding
the initial median fixed. All sustained-input main fits hit the upper
limit of 6/h on the appearance rate. A good fit cannot establish that
this rate is physiological. The one-minute midpoint solver integrates
the input analytically. Halving the step and refitting changed the
sampled levels by at most 0.0086 mg/dL. Incremental mass closed to
within 10⁻⁸ g. Initializations differed by less than 10⁻⁷ in squared error.

## Late errors in mg/dL

Each cell is MAE of the 150, 180 and 240 min group medians. The last
column gives equal weight to all nine readings.

| Model | Empagliflozin | Combination | Dorzagliatin | Pooled |
|---|---:|---:|---:|---:|
| Hold at 120 min | 107.67 | 103.67 | 96.33 | 102.56 |
| Gamma, immediate | 44.79 | 37.89 | 29.89 | 37.52 |
| Gamma, delayed | 39.73 | 19.48 | 14.86 | 24.69 |
| Sustained, immediate | 29.33 | 30.04 | 23.29 | 27.55 |
| Sustained, delayed | 7.26 | 20.78 | 32.35 | 20.13 |

The sustained, delayed model reached 105.2 mg/dL at four hours in the
combination period, with the correct sign relative to 130 and near the
observed 102. Its earlier residuals were −25.7 and −33.4. The third
period reveals the problem. Predictions of 240.2, 176.7 and 121.1
against 267, 230 and 138 show a decline that is too fast. At 180 min
the error was −53.3 mg/dL. Even the simple gamma model had lower MAE
in that period. The prespecified all-period criterion fails.

Setting the time constant to 0.5 or 2 h changed third-period MAE to
20.16 or 41.55. The duration values from the paper (140, 144, 144 min)
use information from later measurements and worsened first-period MAE
to 76.74. These are sensitivities only. A blend of the two delayed
forecasts can be learned from these cases and checked in a
[second trial](EXPOSURE_MIXTURE.md).

## Reproduce

```sh
python -m tools.evidence.exposure_delay --out /tmp/delay-refit.json
python -m tools.evidence.exposure_delay_score --out /tmp/delay-score.json
python -m pytest -q tests/test_exposure_delay.py
```

Use NumPy and SciPy. To verify the source with openpyxl, pass
`--book 41467_2026_71798_MOESM4_ESM.xlsx` to the scorer. The scorer always
reads the frozen forecasts. Review new fits separately for numerical drift.
The [score file](exposure_delay_score.json) records signed residuals
(prediction minus observation), bias, early errors and all sensitivities.
