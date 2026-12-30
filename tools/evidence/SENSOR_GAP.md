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

## Reproduction and credit

Jinhao Zhu (2022), [Diabetes Datasets-ShanghaiT1DM and ShanghaiT2DM v3](https://doi.org/10.6084/m9.figshare.20444397.v3), Figshare. [DataCite](https://api.datacite.org/dois/10.6084/m9.figshare.20444397.v3) lists [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [the release paper](https://doi.org/10.1038/s41597-023-01940-7) for design and instruments. We selected three columns in individual measurement sheets, checked units and adjacent timestamps, derived changes, fitted regressions and retained aggregate comparisons. Summary workbooks, medications and other patient information are unused.

Use Python 3.12 with NumPy 2.5.5, xlrd 2.0.2, openpyxl 3.1.5 and defusedxml 0.7.1 in a separate environment. Review the source terms first. The output always excludes individual traces. Keep the source archive outside the checkout.

```sh
umask 077
work="$(mktemp -d)"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python tools/evidence/sensor_gap_study.py develop "$work" --download --check
python -m pytest tests/test_sensor_gap.py
```

The development JSON was regenerated twice on the same machine. The planned transfer command first checks its digest and reads the ten-decimal coefficients from that file.
