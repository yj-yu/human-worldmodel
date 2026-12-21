# When one glucose measurement changes two forecasts

[Before-fit protocol](https://github.com/yj-yu/human-worldmodel/blob/eeef769938e93b6754da755b9c85a07f2c32ccc7/tools/evidence/GLUCOSE_UPDATE_PROTOCOL.md) · [All errors and parameters](glucose_update_results.json) · [Model equations and earlier fits](TRANSIT.md) · [Checks against other studies](COLLECTION.md) · [Separating response from transit and testing action contrasts](GLUCOSE_TRANSFER.md) · [Viewer guide](../../docs/29-glucose-updates.md) · [Training plan](../../docs/17-action-world-model.md)

**A glucose observation helped the next few glucose predictions and hurt most subsequent estimates of the drink's appearance rate in this model.** An update at 30 minutes reduced glucose mean absolute error by 0.82 mg/dL on average over the next 90 minutes in a small crossover. Rate error increased by 0.0101 g/min. We required both errors to fall relative to the model's own prior and a training mean. The update failed that criterion. The separate 120-minute glucose comparison also went in the wrong direction. This experiment leaves the whole-body model unchanged.

![Change in held-person mean absolute error after one and then two observations. The first update helps glucose at 40 through 70 minutes and increases appearance error at 40 through 110 minutes.](glucose_update.svg)

The first row compares forecasts with and without a 30-minute observation. The second compares having both 30- and 60-minute observations with having just the first. Each bar measures the difference at one future time for the same people. Glucose is change in plasma concentration since the start of the drink. Appearance is glucose from the drink reaching systemic circulation per minute, estimated using tracers. We never supply a tracer value for a held-out person.

## What the model learns

At drink onset we have a history of intake and cycling and a fixed 75 g glucose drink. Many combinations of transit times, appearing fraction, effective volume and response dynamics could explain a rise in plasma glucose. We retain several possibilities and advance each one minute at a time. This is a small, testable model of uncertainty about an evolving system.

1. Fit one [population model](glucose_transit_model.py) to the training group. Fit regularized deviations in six coordinates for each training visit. Compress their mean and covariance into 12 equal-weight parameter vectors. A second version trained on glucose alone fixes the appearing fraction and uses ten vectors. We keep no fitted person or visit in the distributed model.
2. At a measurement, compare the observed change with each predicted change. Multiply each previous weight by `exp(−0.5 × (discrepancy / 15)²)` and normalize. Continue each underlying trajectory without adding mass or forcing its glucose to meet the measurement. The forecast is the weighted average. The discrepancy scale in mg/dL is an assumption. The weights do not express calibrated individual probabilities.
3. Keep the original forecast. A new hypothesis about how much glucose appeared earlier can revise the current cumulative amount. For **each fixed set of weights**, cumulative appearance is nondecreasing and the sum of grams in transit, appeared and unassigned equals the amount consumed. Subtracting totals across updates would mix physical movement with a revision to an estimate.
4. Compare to the training mean at each time for the same history. The linear reference uses a regularized covariance of deviations from those means to predict future deviations from early glucose. Its outputs have no mass constraint. It produced zero negative rate estimates in these tests. The [protocol](GLUCOSE_UPDATE_PROTOCOL.md) specifies all fits, transformations, references and checks, and summarizes related methods.

## One observation at 30 minutes

[Bath 608](https://doi.org/10.15125/bath-00608) includes 12 active young men. Each had three histories before the drink, breakfast with rest, fasting with cycling and breakfast with cycling. We refit every quantity, including the spread and linear reference, without **any** visit from the person tested. Each visit starts independently. Only the starting glucose and minute 30 are needed for the glucose change. We do not look at observations at 10 or 20 minutes. Score nine future samples per visit at ten-minute intervals from 40 through 120 minutes.

| Input or method | Glucose MAE, mg/dL | Glucose bias | Rate MAE, g/min | Rate bias |
|---|---:|---:|---:|---:|
| Training mean by history | 25.07 | 0.00 | 0.1528 | 0.0000 |
| Carry last change forward | 34.01 | +24.50 | — | — |
| Linear update | 22.38 | −0.03 | 0.1534 | −0.0039 |
| Joint point fit | 25.38 | +2.33 | 0.1539 | −0.0216 |
| Joint before update | 25.74 | +4.61 | 0.1538 | −0.0282 |
| **Joint after update** | **24.93** | **+5.88** | **0.1639** | **−0.0227** |
| Glucose-only before update | 25.18 | +2.68 | 0.1543 | −0.0688 |
| Glucose-only after update | 23.15 | −0.19 | 0.1547 | −0.0681 |
| Joint with scale 7.5 | 26.30 | +6.93 | 0.1691 | −0.0236 |
| Joint with scale 30 | 24.60 | +4.72 | 0.1561 | −0.0228 |
| Joint with someone else's reading | 26.95 | +5.89 | 0.1528 | −0.0222 |

Bias is prediction minus observation in the same units as mean absolute error (MAE). Mean errors weight times within visit, visits within person and people equally. Changing the assumed discrepancy scale did not reverse the increased rate error.

| Joint update minus reference MAE | Glucose difference and interval | People improved | Rate difference and interval | People improved |
|---|---:|---:|---:|---:|
| **Own prior** | **−0.82 [−2.30, +0.52]** | 6/12 | **+0.0101 [+0.0006, +0.0203]** | 4/12 |
| Training mean | −0.15 [−2.33, +1.93] | 6/12 | +0.0111 [−0.0025, +0.0272] | 5/12 |
| Linear update | +2.54 [+0.05, +4.71] | 2/12 | +0.0105 [−0.0047, +0.0292] | 5/12 |
| Someone else's reading | −2.02 [−3.33, −0.84] | 10/12 | +0.0111 [+0.0029, +0.0212] | 3/12 |

The observed concentration and the hidden flow respond differently. At minute 40, glucose MAE falls by 7.43 mg/dL and rate MAE **rises** by 0.0123 g/min. At minute 120, the changes are +1.23 mg/dL and −0.0002 g/min. Intermediate times tell a different story from the last sample alone.

For the last row replace each participant's minute-30 change with each of the other 11 changes from the same condition. Keep the evaluated participant's targets and fitted fold fixed. Take absolute errors **before** averaging replacements. Correct pairing helps glucose, yet pairing with another person gives a smaller rate error on average. This flags a possible problem in how the learned hypotheses couple the two outcomes. Replacements include training participants and share underlying measurements. This diagnostic gives no justification for substituting anyone's observations.

## What did the second measurement add?

Keep the comparison window identical for every row below, minutes 70 through 120. Using both readings improves mean glucose error by 4.48 mg/dL over using just the first (paired change −4.48, interval −7.96 to −1.30, 8/12 improved). Rate error changes by −0.0031 g/min (−0.0157 to +0.0093, 7/12). It remains higher than with no observations, the mean or linear updating. Glucose-only training yields low errors here, with rate bias −0.0753 g/min against −0.0329 for joint training.

| Method | Glucose MAE, mg/dL | Rate MAE, g/min |
|---|---:|---:|
| Training mean | 25.71 | 0.1285 |
| Carry minute 60 forward | 32.68 | — |
| Linear, 30 only | 24.87 | 0.1323 |
| Linear, 30 and 60 | 22.65 | 0.1265 |
| Joint point fit | 26.17 | 0.1285 |
| Joint before update | 26.56 | 0.1286 |
| Joint, 30 only | 27.37 | 0.1356 |
| **Joint, 30 and 60** | **22.89** | **0.1325** |
| Glucose-only before update | 25.77 | 0.1311 |
| Glucose-only, 30 and 60 | 20.77 | 0.1259 |
| Joint with scale 7.5 | 23.49 | 0.1329 |
| Joint with scale 30 | 22.66 | 0.1296 |

## A different site and history

[Hall et al.](https://doi.org/10.1371/journal.pbio.2005143) provide 51 complete oral glucose records in [S5](https://doi.org/10.1371/journal.pbio.2005143.s014) and [S8](https://doi.org/10.1371/journal.pbio.2005143.s017) after matching and checking the time zero for the drink. Train once on all 12 Bath participants and assume fasting and rest at Stanford. This combination was absent from training. Take the change at 30 minutes and predict the change at **120 minutes only**.

| Method | MAE, mg/dL |
|---|---:|
| Overall Bath mean / linear update | 25.96 / 25.89 |
| Additive history extrapolation / linear update | 26.13 / 26.00 |
| Carry forward | 37.12 |
| Joint point fit | 27.22 |
| Joint before / after | 27.52 / 28.00 |
| Glucose-only before / after | 26.11 / 27.73 |
| Joint with scale 7.5 / 30 | 29.14 / 27.31 |
| Joint with another participant's reading | 27.50 |

Paired difference for joint updating versus the prior is +0.48 mg/dL (−0.55 to +1.48, 25/51 improved). The site, population, history and sampling circumstances differ. This cohort has no reference appearance rate. No subject's urinary glucose can be deduced from this comparison.

## What would test the mechanism?

The [scale ambiguity](TRANSIT.md#why-measuring-another-variable-matters) persists under repeated glucose measurements. Two hypotheses giving the same concentration curve receive identical likelihood factors at every measurement. Their relative weight remains fixed irrespective of the amount of glucose that actually appeared. Any association learned about such an amount comes from the prior or another measurement. A useful next study would compare an update confined to glucose response with one that also changes inferred transit. Hold out a dose, a history and an entire second tracer cohort. Check the directions of response to a changed action as well as concentration and flow.

The paired intervals resample intact participants 10,000 times, with percentile limits of 2.5 and 97.5 and fixed predictions. They omit refitting, dependence across overlapping training sets, selection of model and scale, and uncertainty in tracer estimates. The same baseline enters multiple readings. Both cohorts had been examined in earlier experiments. All findings are exploratory. The protocol is a dated project record. There was no external preregistration, confirmatory replication or evaluation of treatment, disease states, mixed meals or personal safety.

## Reproduction and credit

Use the [earlier setup and four downloads](TRANSIT.md#reproduction-and-credits) with Python 3.12, NumPy 2.5.5, SciPy 1.18.1, openpyxl 3.1.5 and Node 24. Keep the same `work` directory and thread settings.

```sh
python tools/evidence/glucose_update_study.py "$work" "$work" --check
python tools/evidence/glucose_update_verify.py "$work" "$work"
python -m pytest -q tests/test_glucose_update.py
```

[Training](glucose_update.py) · [Folds and scoring](glucose_update_study.py) · [Independent checks](glucose_update_verify.py) · [Browser predictor](../../src/human_worldmodel/studio3d/assets/hwm_glucose_update.js). Omitting `--check` regenerates the [aggregate scores](glucose_update_results.json), [figure](glucose_update.svg) and [population asset](../../src/human_worldmodel/studio3d/assets/hwm_update_data.js). Roundoff in the fits can vary by platform.

All optimization stages converged within 22 evaluations for joint and 36 for glucose-only training. The full joint fit clips 4 of 72 coordinates (4–5 per fold). The glucose-only fit clips none of 50. This changes the spread. The full-data viewer and held-person evaluation use separate fits. We exported no participant-level data.

The browser and training code agree on 900 forecasts with unrounded parameters and 478 using rounded population parameters. Maximum absolute differences across the two checks are below 3 × 10⁻¹⁰ in weight, 7 × 10⁻¹¹ g/min in rate, 6 × 10⁻⁹ mg/dL in glucose change and 5 × 10⁻⁹ g in mass. The browser mass discrepancy was below 8 × 10⁻¹⁴ g. These tests establish numerical consistency only.

Edinburgh et al., University of Bath release 608, and Hall et al., PLOS Biology S5 and S8, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We matched and selected records, converted units, differenced measurements, learned population parameters and drew aggregate summaries. Source authors have not evaluated this model.
