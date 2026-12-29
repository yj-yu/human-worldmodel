# A better glucose forecast does not guarantee better timing of oral appearance

[Explore both studies in 3D](https://yj-yu.github.io/human-worldmodel/#world/appearance) · [Bilingual draft](https://yj-yu.github.io/human-worldmodel/research/appearance.html) · [Reading the display and CSV files](../../docs/117-plasma.md)

On plotted 75 g challenge means, the model trained with both tracers and plasma glucose predicted the change in glucose better in both external studies. Timing improved in only one study. The [prespecified](APPEARANCE_PLAN.md) criterion for joint success failed. An elementary flat-rate control achieved the smallest average timing distance. These are comparisons of two-hour **group curves**. No model has been adopted for the whole body on this evidence.

[Prediction lock](https://github.com/yj-yu/human-worldmodel/tree/8191060e3f1dd61b7a7bd653a5076505fa2fce2f/tools/evidence) · [Reading lock and panel correction](https://github.com/yj-yu/human-worldmodel/blob/1e75b006eaf84efa855551891dc2beb02a5ccf83/tools/evidence/APPEARANCE_POINTS.md) · [Points](appearance_points.json) · [Python](appearance_transfer.py) · [All scores](appearance_results.json)

## Design

The [Bath training set](TRANSIT.md) includes breakfast with rest, fasting with cycling and breakfast with cycling, with 12 participants measured across visits. For every external condition the same model received a simulated 75 g drink over five minutes, without preceding breakfast or cycling. This combination was absent from the training visits. Do not interpret the forecasts as adjusted for body weight, six weeks of diet, sex or the individual participant. Even the two primary models differ in more than access to a label. The plasma-only model fixes the appearing fraction at 0.8 while the joint model can fit it. The estimand compares training procedures.

In each study we give equal weight to two curves. Then we give each study half the total weight. The two Eelderink visits share participants. Compare each rate on its own sample grid and use the matching plasma panel for the second endpoint. Plasma glucose was plotted for 45 people and exogenous appearance for 43 in Eelderink. Comparisons across endpoints do not match individuals. See [sources and sample counts](APPEARANCE_POINTS.md). In Nichol, use Appendix Figure A5 for the water controls. Main Figure 3 combines exposures.

## When did ingested glucose reach the systemic circulation?

Trapezoidal weights multiply each rate by the minutes it represents. Divide these weighted rates by their sum within a curve, then compute half the absolute difference summed across time bins. This total variation distance D spans 0 to 1. Lower is better. The normalisation removes the distinction between µmol/min, mg/kg/min and g/min but **discards absolute amount**. The method cannot identify total exposure, gastric emptying, first-pass extraction or excretion. It counts a local displacement of a share as much as a distant one. Endpoint bins have half weights.

The first sampled maxima were 20, 30, 45 and 45 minutes in table order. These times depend on sampling and the resolution of the original figures. Values in parentheses are the first sampled maxima of each prediction. For the flat control those times reflect ties across all post-dose samples.

| Model | Normal | Obesity | Low dairy | High dairy | Nichol | Eelderink | Average |
|---|---:|---:|---:|---:|---:|---:|---:|
| Joint | 0.0940 (30) | 0.1046 (30) | **0.0403** (30) | 0.0452 (30) | 0.0993 | **0.0427** | 0.0710 |
| Plasma only | 0.1132 (20) | **0.0537** (20) | 0.1106 (30) | 0.1127 (30) | **0.0834** | 0.1117 | 0.0975 |
| Pooled joint | 0.1179 (50) | 0.1027 (50) | 0.0619 (60) | 0.0649 (60) | 0.1103 | 0.0634 | 0.0868 |
| Pooled plasma | 0.1204 (30) | 0.0617 (30) | 0.1157 (30) | 0.1147 (30) | 0.0910 | 0.1152 | 0.1031 |
| Fixed solver | 0.1068 (100) | 0.1566 (100) | 0.0505 (90) | 0.0489 (90) | 0.1317 | 0.0497 | 0.0907 |
| Bath mean | 0.1663 (60) | 0.1781 (60) | 0.1128 (60) | 0.1103 (60) | 0.1722 | 0.1115 | 0.1419 |
| Flat | **0.0496** (10) | 0.1198 (10) | 0.0474 (15) | **0.0444** (15) | 0.0847 | 0.0459 | **0.0653** |
| Erlang | 0.1688 (60) | 0.1850 (60) | 0.1176 (60) | 0.1151 (60) | 0.1769 | 0.1164 | 0.1466 |

The pooled variants remove both history inputs. The fixed solver comes from the isolated test drink. The Bath mean replays the interpolated average of all three training conditions. The Erlang model fits a single delay distribution to those same three means. Its training RMSE of 0.0367 g/min and 58-minute peak on a one-minute grid did not imply low external timing error. The flat control holds oral appearance at 0.5 g/min after time zero throughout this comparison. **Only its shape matters** and it would eventually exceed the dose if run indefinitely.

## What happened to plasma glucose?

Compare changes since the plotted baseline, with 18.0182 mg/dL per mmol/L. Report trapezoidal mean absolute error (mg/dL) over 120 minutes. The observed first sampled maxima were 50, 50, 45 and 60 minutes. Flat means no change (a tie including baseline). There are no concentration outputs for the three rate-only references.

| Model | Normal | Obesity | Low dairy | High dairy | Nichol | Eelderink | Average |
|---|---:|---:|---:|---:|---:|---:|---:|
| Joint | 22.81 (40) | 13.81 (40) | 14.33 (45) | 15.57 (45) | 18.31 | 14.95 | 16.63 |
| Plasma only | 23.52 (30) | 18.84 (30) | 19.63 (30) | 20.32 (30) | 21.18 | 19.98 | 20.58 |
| Pooled joint | 16.67 (50) | **7.92** (50) | **8.72** (45) | **9.41** (45) | **12.29** | **9.07** | **10.68** |
| Pooled plasma | **15.48** (40) | 12.88 (40) | 13.38 (30) | 13.89 (30) | 14.18 | 13.63 | 13.91 |
| Flat | 66.25 (0) | 57.25 (0) | 57.80 (0) | 59.05 (0) | 61.75 | 58.43 | 60.09 |

## Primary contrast and reading uncertainty

Differences are joint minus plasma-only error. Negative favours joint. Ranges allow each rate marker to vary by 2% of its curve maximum and each plasma marker by 0.1 mmol/L including baseline. A wider visible ambiguity takes precedence. The bounds conservatively combine normalisation and baseline effects. These are **plot-reading bounds**. They omit sampling error, errors in tracer-based rate inference and systematic differences between laboratories. They cannot support significance statements.

| Study or arm | ΔD and bounds | ΔMAE and bounds (mg/dL) |
|---|---:|---:|
| Normal weight | −0.0192 [−0.0321, −0.0079] | −0.71 [−0.99, −0.71] |
| Obesity | +0.0509 [+0.0127, +0.0816] | −5.03 [−6.84, −3.53] |
| Low dairy | −0.0703 [−0.0817, −0.0497] | −5.31 [−6.02, −4.41] |
| High dairy | −0.0675 [−0.0856, −0.0434] | −4.75 [−5.65, −3.84] |
| Nichol | +0.0159 [−0.0097, +0.0369] | −2.87 [−3.91, −2.12] |
| Eelderink | −0.0689 [−0.0837, −0.0466] | −5.03 [−5.83, −4.13] |
| Equal study mean | −0.0265 [−0.0467, −0.0048] | −3.95 [−4.87, −3.12] |

In Nichol the nominal average change in D is positive and the reading bounds straddle zero. The two groups move in opposite directions. Even though the mean across studies improves on both outcomes, the protocol required both studies to improve. This distinction matters for selecting a model. The two best averages also belong to different competitors. The pooled joint model gives the lowest average glucose MAE. The flat control leads on D. Choosing either after seeing these outcomes requires a new evaluation set.

The next useful experiment would collect paired oral tracer and concentration trajectories in a separate sample with a prespecified fasting-rest arm, explicit dosing times and individual-level scoring. Keep a shape-only criterion, add an absolute error on the same mass scale and a metric sensitive to displacement in minutes, and keep the flat control. Mixed snacks and urinary glucose would require independent matched measurements of intake, plasma, urine volume, collection time and solute amount.

## Reproduce

The [point extractor](appearance_extract.py) is optional for the offline analysis. The [two-stage lock](APPEARANCE_POINTS.md) fixes every input. The [checks](../../tests/test_appearance_transfer.py) integrate over the original intervals independently and exercise all endpoint combinations of the marker bounds.

```sh
python tools/evidence/appearance_kernel.py --check
python tools/evidence/appearance_transfer.py --check --export /tmp/appearance
python -m pytest tests/test_appearance_kernel.py tests/test_appearance_transfer.py
```

The point CSV repeats an observation for each eligible model. The observed, model and scored units are separate fields. Only the scored fields are directly comparable. The model plasma field is already a change in mg/dL. In the summary, the contrast appears once per endpoint and group on the joint row. The files omit individual measurements.

Training means from [Edinburgh et al., Bath 608](https://doi.org/10.15125/bath-00608) and transcribed group means from [Nichol et al.](https://doi.org/10.3390/nu12010029) and [Eelderink et al.](https://doi.org/10.1093/ajcn/nqz017) are adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Transformations include selection, digitisation, baseline adjustment, normalisation and model fitting on Bath only. No raw participant data are included.
