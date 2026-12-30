# When the meter and the sensor disagree

[Before-fit plan](https://github.com/yj-yu/human-worldmodel/blob/01133453b461a1a22d08c88d1f90be68f0cf4853/tools/evidence/SENSOR_GAP_PLAN.md) · [Development release](sensor_gap_develop.json) · [Reader](sensor_gap_source.py) · [Fitting](sensor_gap_model.py) · [Scoring](sensor_gap_study.py)

A capillary meter check and a flash glucose monitor reading can differ for several reasons. We study the **recorded meter minus sensor difference**, conditional on the presence of a meter check. The 15-minute sensor grid cannot resolve the actual collection time of each meter measurement within a row. Neither device directly measures venous plasma. A smaller disagreement does not establish physiological accuracy, clinical utility or the direction of transport.

## Development results before testing on type 1 records

From 109 type 2 recordings in 100 people, we counted 3,265 rows with both readings. We excluded 125 pairs from two recordings with no units in their headers, four outside the prespecified range and four without the preceding 15-minute sensor observation. This left 3,132 checks from 92 recordings in 86 people. Each test held out all visits of one person. Thirty minutes after each row we allowed its outcome to update the local offset for future checks in that visit. Device delivery times were unavailable. One person's updates never affect another's predictions.

| Prediction of meter minus sensor | Mean absolute error (mg/dL) |
| --- | ---: |
| Zero difference | 22.35 |
| 9.7 × observed sensor rate | 23.74 |
| Fitted intercept | 19.13 |
| Intercept and level | 19.13 |
| Intercept, level and rate | 18.94 |
| Local offset on zero | 16.85 |
| Local offset on the fixed fit | 15.45 |

Updating the fixed fit reduced error by 3.49 mg/dL on average (paired change −3.49, descriptive 95% interval [−4.66, −2.39]). Of the 86 people, 58 improved and four tied. Against the simpler update on zero, the change was −1.40 [−2.28, −0.55]. The first check in each of 92 visits has no prior local measurement, so the updated and fixed fits agree. Including the two unitless files as mg/dL gave 3,257 pairs in 88 people with updated error 15.68. Signed errors in the JSON use predicted minus observed difference. All summaries first compute each person's score, including the square root for RMSE, before averaging. Intervals resample whole people 10,000 times at fixed fits.

The learned rate coefficient is **negative**. When sensor glucose rose at least 1 mg/dL per minute, the mean meter minus sensor difference was −7.18 mg/dL (84 checks, 41 people). When it fell at least as quickly, it was +23.00 (219 checks, 55 people). These subgroups have different people, time points and sensor values. The same noisy reading enters both the discrepancy and the rate with opposite signs. Timing, device processing, selection of checks and this mathematical coupling can all affect a slope. It is unsafe to interpret the coefficient as a physiological lag or invert the regression to produce a sensor curve from a blood curve.

## Locked coefficients

The type 2 release SHA256 is `2d87785871c414d006548f9781f85998a375ae366c706d83ecb3e9edbff8c9f7`. The fixed prediction is `13.2796262364 − 4.1693024652 × level − 6.0831853671 × rate` in mg/dL. The level is `(sensor − 140) / 80` limited to ±3. The rate is `(sensor − preceding sensor) / 15` limited to ±4. These coefficients came from 40 iterations of reweighted least squares with equal total weight per person, Huber transition 15 and penalty 0.01 on both slopes. No selection by held-out performance was allowed.

For every earlier available check in this visit, take the measured discrepancy minus its **original** fixed prediction, limit to ±60 and accumulate. Divide by four plus the number of available checks and add to the next fixed prediction. The simple offset repeats the procedure with zero as the original prediction. A fit in the type 1 group is not permitted.

## Locked transfer to type 1 records

The [development checkpoint and reader](https://github.com/yj-yu/human-worldmodel/tree/fb1287b073dce23ed61f67f1088aba98ba15aa5b/tools/evidence) preceded the [transfer scores](sensor_gap_transfer.json). Of 16 recordings from 12 people, 14 recordings from 10 people contributed all 750 paired rows. One lacked an eligible prior sensor value. All ten people have equal weight in the primary error over 749 pairs. The transfer used the locked type 2 coefficients. It allows earlier checks in each new recording to update its offset. These are conditional agreement scores at observed meter checks, with a 30-minute availability assumption.

| Method | MAE (mg/dL) |
| --- | ---: |
| Zero difference | 32.30 |
| 9.7 × observed rate | 34.40 |
| Fitted intercept | 27.05 |
| Intercept and level | 27.14 |
| Intercept, level and rate | 26.55 |
| Local offset on zero | 20.37 |
| Local offset on the fixed fit | 18.84 |

**Primary comparison.** Adding the local offset to the fixed fit reduced MAE by 29.0%. The paired change was −7.71 mg/dL (descriptive 95% interval [−13.45, −2.51]) with improvement for eight of ten people. Against the simple offset on zero the change was −1.54 [−2.29, −0.87] and all ten improved. Most of the improvement relative to raw agreement was available with the simple offset alone. The planned overall ordering against raw, fixed and simple local alternatives held in both groups. The small differences between fixed rate and rate-free models were −0.19 [−0.51, +0.14] in development and −0.59 [−1.09, −0.16] at transfer.

| Type 1 stratum | People | Pairs | Signed meter − sensor | Simple MAE | Updated MAE |
| --- | ---: | ---: | ---: | ---: | ---: |
| No check available yet | 10 | 14 | +14.04 | 26.76 | 20.39 |
| With an available check | 10 | 735 | +23.98 | 20.24 | 18.81 |
| Rate ≥ 1 | 9 | 28 | +8.66 | 20.68 | 22.03 |
| −1 < rate < 1 | 10 | 673 | +23.08 | 18.93 | 17.73 |
| Rate ≤ −1 | 10 | 48 | +39.96 | 34.29 | 28.13 |

Rates are mg/dL per minute and other values are mg/dL. The simpler alternative was better by 1.35 during rapid rises. In the development group the same contrast favored the updated model by 2.90. Membership differs across strata. With no prior checks, the updated method equals the fixed fit and the simple alternative predicts zero. Intervals hold fits fixed, omit model selection uncertainty and have no multiplicity adjustment. One small held-out group from this release cannot establish transportability across instruments, clinical populations or sites.

### Clock sensitivity

Changing the feedback delay to 15 or 60 minutes left the updated transfer MAE at 18.84 to two decimals. In a separate diagnostic, matching each meter check to sensor values at −15, 0 or +15 minutes on the 748 pairs with both neighbors gave raw MAEs of 30.63, 32.29 and 35.61. The corresponding development values over 3,130 pairs were 22.28, 22.35 and 24.09. The earlier sensor did better than the simultaneous entry on transfer. A difference in clocks, device smoothing, sampling and the shared noisy term can all affect direction. The later observation is unavailable to every estimator. This diagnostic does not change the planned pairing.

### Relation to the simulator

The [two-page study](https://yj-yu.github.io/human-worldmodel/research/sensor-gap.html) and [browser comparison](https://yj-yu.github.io/human-worldmodel/?lang=auto#world/calibration/devices) read these same aggregate files. An optional local replay uses only a single recording, the frozen coefficients and prior pairs. It returns aggregate errors. The separate [tissue simulation](https://yj-yu.github.io/human-worldmodel/?lang=auto#world/calibration/tissue) illustrates a causal first-order response to synthetic blood glucose with a range of time constants. Neither the Shanghai coefficients nor uploaded checks drive any bodily compartment. No measured or predicted meter value is fed to the forecast, the kidney or the simulated blood pool.

## Reproduction and credit

Jinhao Zhu (2022), [Diabetes Datasets-ShanghaiT1DM and ShanghaiT2DM v3](https://doi.org/10.6084/m9.figshare.20444397.v3), Figshare. [DataCite](https://api.datacite.org/dois/10.6084/m9.figshare.20444397.v3) lists [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [the release paper](https://doi.org/10.1038/s41597-023-01940-7) for design and instruments. We selected three columns in individual measurement sheets, checked units and adjacent timestamps, derived changes, fitted regressions and retained aggregate comparisons. Summary workbooks, medications and other patient information are unused.

Use Python 3.12 with NumPy 2.5.5, xlrd 2.0.2, openpyxl 3.1.5 and defusedxml 0.7.1 in a separate environment. Review the source terms first. The output always excludes individual traces. Keep the source archive outside the checkout.

```sh
umask 077
work="$(mktemp -d)"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python tools/evidence/sensor_gap_study.py develop "$work" --download --check
python tools/evidence/sensor_gap_study.py transfer "$work" --check
python tools/evidence/sensor_gap_assets.py --check
python tools/evidence/sensor_gap_paper.py --check
python -m pytest tests/test_sensor_gap.py
```

Both JSON files were reproduced twice on the same machine. The transfer command first checks the development digest and reads its ten-decimal coefficients. The published transfer SHA256 is `8c6d0e963f6d4296bb2a43cde7cceac7905599c12d0a357da7754647267e35a8`. The latter two generators need only the released aggregates. Run the assets generator without `--check` and the report generator with `--write` to refresh their outputs.
