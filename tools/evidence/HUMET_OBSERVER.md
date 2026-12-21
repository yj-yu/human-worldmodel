# Same meal at different times, different conclusions for two assays

[Plan](https://github.com/yj-yu/human-worldmodel/blob/b73ba048c679cc07f77c1f96477a1cacb57b1c63/tools/evidence/HUMET_OBSERVER_PROTOCOL.md) · [Training freeze](https://github.com/yj-yu/human-worldmodel/blob/da2ff0fce3ad4cdcec4da4fdd80c079cc1b262ad/tools/evidence/humet_observer_fit.json) · [All results](humet_observer_results.json)

**The learned update missed its primary objective.** For the difference in two-hour insulin after dinner versus lunch on a high-protein diet, the mean absolute error (MAE) rose from 7.53 with direct replacement to 9.77 with learned correction. The paired change was +2.23 µIU/mL (95% participant bootstrap interval −0.21 to +4.84). Three of eleven participants improved, eight worsened and none tied. The interval includes zero. The same update decreased error in the corresponding glucose difference by 3.59 mg/dL, with a wide interval of −10.59 to +3.21. Glucose is secondary.

## One calculation, two decisions

[HuMet](HUMET.md) offers three plasma measurements for 15 people across six challenges. We fit a transition that takes an initial state and scheduled actions and predicts several steps of the trajectory. The [previous studies](HUMET_TRANSFER.md) gave us reason to question its response to new measurements.

We trained a second coefficient matrix on 90 pairs of forecast errors, one per episode per person. For every row the transition generating the errors saw only the other fourteen people. We regressed the errors at +120 on the two errors at +60 in scaled units, using a unit ridge penalty. We refit the transition to the complete training cohort. The two maps below were frozen before scoring a separate data source.

**Change in next raw forecast per +1 unit of surprise at 60 minutes** with all other inputs fixed. Glucose is in mg/dL and insulin in µIU/mL. Negative slopes reflect associations in the fitted model.

| Extra unit in the measurement | Replace, glucose | Correct, glucose | Replace, insulin | Correct, insulin |
|---|---:|---:|---:|---:|
| Glucose | −0.317 | +0.205 | −0.365 | +0.047 |
| Insulin | +0.716 | −0.067 | +0.435 | +0.155 |

For example, an insulin measurement 10 units above the original forecast changes next-hour glucose by **+7.16** under replacement and **−0.67** with learned correction. Neither coefficient estimates an effect of giving insulin. They are consequences of different training targets. In both cases the initial forecast, the new measurement and the later forecast remain separately observable.

## External test

The Warwick release has pairs of glucose and insulin sheets. We used 42 records across four diets. There is participant overlap across diets. We matched within the original sheet sections and ignored the duplicated combined block. The two high-fat sheets place one section on different rows. Joining them by physical row would shift the measurements. We excluded pairs missing any of the six required readings per meal.

Each participant ate the same meal at breakfast, lunch and dinner, four hours apart. At each meal independently, we supplied the two starting measurements, mean HuMet lunch lactate and one HuMet formula pulse without previous traces. At sixty minutes we used the two actual assays and forecast the next hour. We scored differences between forecasts saved separately, including each participant's own error before averaging. Using the same input for different diets tests the update under a shifted protocol. The model does not know the actual meals.

### High-protein dinner minus lunch, 11 people

| Method | Glucose MAE | Insulin MAE |
|---|---:|---:|
| Predict zero difference | 9.82 | 11.82 |
| Keep premeal measurements | 10.09 | 13.00 |
| Keep +60 measurements | 9.64 | 9.73 |
| Trajectory, preserve | 10.08 | 11.87 |
| Trajectory, replace | 12.38 | 7.53 |
| Trajectory, correct | 8.79 | 9.77 |
| Trajectory, diagonal correction | 8.67 | 9.91 |
| Hourly, replace | 9.19 | 8.55 |
| Hourly, correct | 9.07 | 7.72 |
| Restart, replace | 9.35 | 8.32 |
| Restart, correct | 9.15 | 7.94 |

The observed mean insulin difference was +5.27. Direct replacement forecast +0.79 on average. Correction forecast −1.00. Insulin MAE for individual meals rose from 12.71 to 20.44. Neither method produced a negative value in this primary comparison. The discrepancy persists without the floor. For glucose the observed mean was −4.36. The two estimates were −0.12 and −1.04. Computing errors on the group means would hide the individual variation.

Omitting each person in turn left the primary change between +1.53 and +2.76. Scaling all external insulin values, including forecasts' inputs and scoring targets, by 0.85 and 1.15 changed the estimate to +1.71 [−0.50, +4.05] and +2.76 [+0.07, +5.65]. These are unit sensitivities. They do not represent random assay noise or multiple independent confirmations.

### Other comparisons

D−L is dinner minus lunch, L−B is lunch minus breakfast. Both blocks below use the trajectory estimator. Columns show **MAE**. For each diet and contrast the same participants enter all methods.

| Diet | Pair | n | Glucose replace | Glucose correct | Insulin replace | Insulin correct |
|---|---|---:|---:|---:|---:|---:|
| High protein | D−L | 11 | 12.38 | 8.79 | 7.53 | 9.77 |
| High protein | L−B | 11 | 16.94 | 11.26 | 16.92 | 16.52 |
| Standard | D−L | 6 | 20.47 | 6.95 | 16.11 | 10.30 |
| Standard | L−B | 9 | 24.67 | 12.95 | 15.05 | 11.82 |
| High carbohydrate | D−L | 10 | 23.44 | 17.89 | 13.34 | 14.10 |
| High carbohydrate | L−B | 9 | 32.02 | 11.60 | 17.68 | 21.93 |
| High fat | D−L | 9 | 18.40 | 11.41 | 19.14 | 17.24 |
| High fat | L−B | 6 | 23.86 | 17.87 | 18.45 | 17.67 |

Glucose error fell in **all eight comparisons** against direct replacement, in seven against zero difference, and in five against the simpler hourly model with replacement. These counts were noticed after scoring. Comparisons share participants and meals. The direct-replacement baseline performs poorly, especially for glucose, so a comparison against that baseline alone can make a small improvement over zero look substantial. There is no pooled test. One raw insulin output in the standard L−B comparison was negative with replacement and was set to zero. The [result file](humet_observer_results.json) preserves negative counts, signed assay contributions, interval estimates and errors for every fit.

## Interactive check

Open the [world view](https://yj-yu.github.io/human-worldmodel/#world) and enter `lab updates lunch glucose 132 insulin 47 dinner glucose 116 insulin 64`. The surfaces show the dinner minus lunch forecast as a function of two one-hour readings. Changing λ refits the correction matrix from aggregate error cross-products. The evaluation tab always uses the frozen study, with λ = 1. No individual study rows enter the browser bundle. The [independent checker](humet_observer_check.py) reads the separate combined blocks in the source workbooks and runs the browser model locally to check 432 group statistics.

## Reproduce

Use the [HuMet environment](HUMET.md#reproduce) and xlrd 2.0.2. Set `folder` to the HuMet input directory and `meals` to another directory outside Git. Only the verification command for the fit needs HuMet.

```sh
OPENBLAS_NUM_THREADS=1 python tools/evidence/humet_observer.py "$folder" --check
python tools/evidence/humet_repeated_meals.py "$meals" --download
python tools/evidence/humet_observer_study.py "$meals" --check
OPENBLAS_NUM_THREADS=1 python tools/evidence/humet_observer_moments.py "$folder" --check
python tools/evidence/humet_observer_assets.py --check
python tools/evidence/humet_observer_check.py "$meals"
python -m pytest -q tests/test_humet_observer.py tests/test_observer_lab.py
```

The paired interval resamples 11 participant differences 10,000 times with the weights fixed. It omits training variability. We did not amend the planned estimate, switch the primary assay or retune on the meal records. These are small archival data. The spreadsheet headers omit units. We assumed glucose in mg/dL and insulin in µIU/mL from scale and context. We have no individual lactate, real-time meal intake, individualized meal model or prospective test.

**Sources.** Eichenlaub, Hattersley, Gannon, Nuttall & Khovanova, [University of Warwick dataset v1](https://doi.org/10.82444/warw.33817999.v1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected matched draws and derived aggregate estimates. [Ahmed et al., 1976](https://doi.org/10.1007/BF01221966) and [Nuttall et al., 1985](https://doi.org/10.1080/07315724.1985.10720086) describe the diets. [Eichenlaub et al., 2021](https://doi.org/10.1016/j.cmpb.2020.105911) and [the glucose-only analysis](https://doi.org/10.1177/19322968211026978) used these profiles for physiological model identification. We address a different question about updating forecasts on a new dataset. The data creators did not conduct or endorse this analysis.
