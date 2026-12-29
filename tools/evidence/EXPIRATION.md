# Forecasting repeated forced expirations in one examination

A first effort is an informative baseline. In 3,850 adults in the held-out 2011–12 NHANES release, the error of a history-only forecast fell from 105.10 mL to 72.12 mL after an update using the preceding prediction error. Reusing the previous measured trajectory did better at 55.60 mL. **The second test failed.** A separate model trained directly on changes between efforts reached 50.84 mL in an exploratory analysis.

All errors here concern the **trajectory of additional volume over the next five seconds**. A millilitre error in that trajectory has no established clinical threshold. This experiment does not validate a spirometer, an anatomical animation, a clinical FEV₁ or FVC estimate, or a personalized forecast for another day.

## Analysis history

- The [analysis plan](https://github.com/yj-yu/human-worldmodel/blob/531b3acf6350f62288bf267132519f1af5e54ddd/tools/evidence/EXPIRATION_PROTOCOL.md) predates opening records in the tuning and assessment cycles. We had inspected 2007–08. The public commit is a time-stamped analysis plan without external registry review.
- The [addendum and implementation](https://github.com/yj-yu/human-worldmodel/tree/65d0ea6c38dc39b818f0abec3ad1fded48c7180d/tools/evidence) fix the [development choices](expiration_tuning.json) before evaluation of 2011–12 records. We added change predictors **after** seeing the tuning scores, including a strong replay result.
- The first run on the last cycle completed with the frozen code and settings. A verification run reproduced the [aggregate report](expiration_results.json). No method repairs, replacements or changes to the gate were needed. Reproduction is a deterministic recalculation on the same sample.

## Sample and target

| CDC/NCHS NHANES public use | All maneuvers | Positive-weight adults 20–79 | Pre curves | Standing, acceptable, plateau | Eligible A | Short | People with one or more | With a pair |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [2007–08 training](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2007/DataFiles/SPXRAW_E.htm) | 34,857 | 5,318 | 20,630 | 15,673 | 11,219 | 30 | 3,954 | 3,527 |
| [2009–10 tuning](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2009/DataFiles/SPXRAW_F.htm) | 36,421 | 5,663 | 22,269 | 16,773 | 12,944 | 16 | 4,562 | 4,136 |
| [2011–12 assessment](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2011/DataFiles/SPXRAW_G.htm) | 37,661 | 4,993 | 22,143 | 16,352 | 12,400 | 4 | 4,123 | 3,850 |

Each release links SPXRAW to its own DEMO file. All six files are [digest checked](expiration_data.py). The analysis rejects any overlap in survey identifiers across releases. Select the first two qualifying efforts by ascending maneuver number, skipping any shorter than 640 samples. No additional invalid curves were excluded after the duration check. The A grade refers to the recorded **effort**. It differs from an overall session quality grade. Some inclusion criteria require the completed effort. The results are conditional on successful acquisition. Applying this selection at prediction time would use information from the future.

The input is a vector of ten **signed** 100 ms increments. Multiply signed 10 ms increments in mL by the supplied BTPS factor. Skip the first 40 samples, sum in groups of ten and work internally in litres. Cut after sample 139, counting from zero. The outcome at horizon k is the signed sum from sample 140 through 139 + 10k, k = 1…50. Keep small measured reversals. There is no alignment using a future peak, normalization by final volume, selection by best performance, or clinical back-extrapolation.

At each horizon estimate additional expired volume. Apply a running maximum including zero to each prediction. This permits flat segments and does not guarantee physiological feasibility. For each person take the mean absolute error across the 50 horizons, then take the weighted mean across people with one WTMEC2YR weight per person. This is different from an absolute error only at the last time point or an error in flow.

## Frozen estimators

[Source code](expiration_models.py) uses weighted ridge with an unpenalized intercept, normalized weights, weighted population standard deviations, all unique degree-two products and a single penalty across horizons. Training uses the first eligible effort of 3,954 adults. The four base features are the total, maximum bin, ninth bin and last bin. Adding the first seven bins retains the complete history. The two feature sets give 14 and 77 columns. Tune each penalty on second efforts in 2009–10 by trajectory error, favoring stronger regularization in ties. The selected penalties are 0.0001 and 0.001.

Let H₁ and H₂ denote the constrained forecasts for each effort, Y₁ the signed measured additional volumes of the preceding effort and C the nonnegative cumulative maximum. The calibrated residual forecast is C(H₂ + 0.75 × (Y₁ − H₁)). Direct replay is C(Y₁). The tuned blend is 0.25 × H₂ + 0.75 × C(Y₁). Rotate the previous residual to the next subject in survey ID order, with wraparound, as a diagnostic control.

| Second qualifying effort, mL | Trajectory MAE | Unweighted MAE | Last MAE | Last bias, forecast − observed |
| --- | ---: | ---: | ---: | ---: |
| No additional volume | 621.20 | 564.11 | 815.47 | −815.32 |
| Four summaries | 103.98 | 103.24 | 162.60 | +31.11 |
| Current history H₂ | 105.10 | 104.76 | 163.46 | +31.79 |
| Residual update | 72.12 | 73.49 | 102.99 | +18.07 |
| Replay | 55.60 | 56.34 | 73.18 | +12.37 |
| Blend | 55.34 | 55.27 | 77.60 | +17.23 |
| Rotated residual | 135.20 | 133.49 | 208.63 | +0.63 |

### Fixed testing order

Positive differences favor the residual update. The columns give paired differences in trajectory MAE. The confidence intervals condition on fixed development and calibration. The delete-one-PSU jackknife retains the full positive-weight assessment design, including cells empty in the analytic subset. Within each stratum rescale the other m−1 units by m/(m−1). Use the sum over strata of (m−1)/m times the squared deviations about each stratum's replicate mean, with a t critical value and 17 design degrees of freedom (31 PSUs across 14 strata).

| Comparator minus residual | Gain, mL | Two-sided 95% interval | Lower error, raw count | Weighted share | Decision |
| --- | ---: | --- | ---: | ---: | --- |
| History | +32.99 | +27.24 to +38.73 | 2,568 | 66.36% | Pass |
| Replay | −16.51 | −18.80 to −14.23 | 1,526 | 38.80% | Fail, stop |
| Blend | −16.78 | −18.07 to −15.49 | 1,453 | 38.28% | Descriptive only |

Three ties occurred for each contrast. Within ages 20–39, 40–59 and 60–79 the primary gains are 48.60, 23.04 and 21.87 mL (1,569, 1,405 and 876 participants). These descriptive comparisons cannot establish age effects. Across 4,123 first efforts, errors are 105.04 mL with summaries and 106.47 mL with history. Widening selection to grades A and B gives 4,128 pairs and a primary gain of 23.89 mL (17.96 to 29.82). Its replay error of 77.64 mL still improves on 86.14 mL with the residual update.

## Exploratory change forecasts

[Definitions](EXPIRATION_UPDATE.md) and [implementation](expiration_update.py) fit weighted linear ridge to Y₂ − Y₁ with 3,527 development pairs, add the result to measured Y₁ and apply C. In this table each entry is a trajectory MAE in mL. The last column repeats the selection and pairing from scratch with effort grades A and B. The middle comparison is restricted to people with three qualifying A efforts. These two samples overlap the first.

| Predictor | A · 1 → 2 | A · 2 → 3 | A+B · 1 → 2 |
| --- | ---: | ---: | ---: |
| People | 3,850 | 3,130 | 4,128 |
| Replay | 55.60 | 49.98 | 77.64 |
| Blend | 55.34 | 49.64 | 71.29 |
| Change in total early volume | 55.01 | 50.11 | 75.25 |
| Change in last bin | 53.50 | 47.53 | 70.61 |
| Both changes | 52.76 | 47.63 | 67.00 |
| All ten changes | 52.79 | 48.00 | 67.68 |
| Reversed signs for all ten | 65.22 | 58.71 | 95.30 |
| Six previous post-cut landmarks | 54.34 | 49.34 | 75.28 |
| Joint, prior bins + landmarks + changes | 50.84 | 46.24 | 63.14 |

Blend minus joint is +4.50 mL (+2.95 to +6.04) in the assessment pairs, +3.39 (+1.42 to +5.36) in the second-to-third comparison, and +8.16 (+6.17 to +10.14) with A+B. Two changes alone come close to using all ten in the main sample (two minus ten, −0.03 mL, −0.34 to +0.28). The ten-minus-joint estimate is +1.95 mL (+1.17 to +2.73). These are exploratory intervals without simultaneous coverage. Taking a simpler predictor seriously matters. Gains against current-only estimation greatly exceed the incremental gains over carrying forward the last effort.

A next study should lock the 26-feature predictor and simple controls before opening data from another device or site. Define an acquisition-time eligibility rule without any plateau, quality or duration filters that require future data. Record abstentions, dropouts and prediction intervals. A later visit should be a separate endpoint. The present data cannot isolate stable anatomy, instrument effects, coaching, fatigue or effort.

## Context and reproduction

- [Graham et al., ATS/ERS technical statement](https://doi.org/10.1164/rccm.201908-1590ST) defines clinical time zero by back-extrapolation and specifies acceptability and repeatability. Our fixed window starts 0.4 s from record start and is unsuitable for applying clinical thresholds.
- [Yamamoto et al.](https://doi.org/10.2147/COPD.S285086) studied variation across three acceptable flow–volume curves in COPD. That sample and its scalar repeatability outcomes differ from these forecasts.
- [Ioachimescu et al.](https://doi.org/10.1136/jim-2021-002057) describe flow–volume areas from these survey years. Their abstract reports 108,939 spirometry tests, matching the sum of raw records above. Our outcome concerns successive cumulative volumes in the time domain.
- This is secondary analysis of public-use files under the [NCHS data use agreement](https://www.cdc.gov/nchs/policy/data-user-agreement.html). We distribute aggregate statistics. No clinical or participant-level data are needed to read this report.

Use Python 3.12 with NumPy, pandas and SciPy. Keep the download folder outside the repository. With the original files available omit `--download`. The frozen calibration is checked before the assessment release is read.

```sh
python -m tools.evidence.expiration "$HWM_SPX" --development --download
python -m tools.evidence.expiration "$HWM_SPX" --check --download
python -m pytest -q tests/test_expiration.py
```
