# How much is an early pulse reading worth?

Thirty minutes after the start of breakfast, a single pulse summary improved the meal-start forecast at all three sites. **We could not show that the learned update was better than simply carrying the latest reading forward or averaging it with baseline.** At one external site a five-network ensemble increased error by 1.40 bpm relative to the linear update. A band designed to include 90% of future readings included only 71% there.

[Plan fixed before evaluation](MEAL_INNOVATION_PLAN.md) · [Before any readings](MEAL_HEART.md) · [Data and code](#reproducible-artifacts)

[Interactive forecast](https://yj-yu.github.io/human-worldmodel/?lang=en#world/meal-heart) · [Local comparison](https://yj-yu.github.io/human-worldmodel/?lang=en#world/meal-heart/record) · [Korean guide](../../docs/158-breakfast-pulse.md)

## What was known at minute 30

We supplied the median heart rate during the 15 minutes before the recorded meal, local start time, planned energy and three macronutrients. At minute 30 we additionally supplied the median in minutes 20–29. The targets were medians in minutes 50–59, 80–89 and 110–119. All windows required at least two thirds of minutes. The model receives only the available observations. It cannot look up a target for the same person in another episode.

This retrospective analysis uses the same [development](MEAL_HEART_PLAN.md) and [external](MEAL_HEART_TRANSFER_PLAN.md) panels as our start forecasts. In CGMacros the four shakes were fully consumed according to the log. The other studies include morning meals with estimated energy from 200 to 900 kcal. We required no other logged food in the three preceding hours and two following hours. Completeness and isolation use information available only retrospectively. Morning selection, participant mix, unrecorded activity and measurement error limit interpretation.

We refitted with each CGMacros participant excluded in turn. Within the remaining participants a second leave-person-out loop provided residuals for the correction. We applied the pooled fit, including its error widths, to both external sites without adjustment. The earlier aggregate results for these sites were known. This tests transport of a new calculation on previously used datasets. It is not prospective validation.

## A test against simple alternatives

Values below are mean absolute errors in beats/min, averaged over target times within meal, meals within person and finally people with equal weight. Each column has a separate population. The rows use identical meals within a column.

| Forecast for minutes 60, 90, 120 | CGMacros wrist | BUT CGM ECG | BIG IDEAs wrist |
| --- | ---: | ---: | ---: |
| Participants / meals | 34 / 228 | 50 / 205 | 12 / 36 |
| Pre-meal pulse carried forward | 9.92 | 19.11 | 11.27 |
| Meal-start ridge | 8.85 | 16.90 | 9.03 |
| Latest reading at 30 min | 8.51 | 15.07 | 7.33 |
| Average of baseline and latest | 8.42 | 15.00 | 8.39 |
| **Learned residual update** | **8.02** | **14.88** | **7.23** |
| Fixed half-residual update | 8.00 | 14.79 | 7.17 |
| Learned update without food inputs | 8.10 | 14.88 | 7.29 |
| Direct ridge with early reading | 8.02 | 14.84 | 7.18 |
| Five neural networks | 8.03 | 16.28 | 7.30 |

Subtracting each comparator's error from the learned update gives the following paired differences. Brackets show 95% percentile intervals from 10,000 participant resamples with predictions held fixed. Negative differences favor the update.

| Reference | CGMacros | BUT CGM | BIG IDEAs |
| --- | ---: | ---: | ---: |
| Meal-start ridge | −0.83 [−1.19, −0.45] | −2.01 [−4.13, −0.50] | −1.80 [−3.82, −0.30] |
| Latest reading | −0.48 [−0.99, +0.01] | −0.18 [−1.39, +1.06] | −0.10 [−2.23, +2.83] |
| Average of two readings | −0.40 [−0.86, +0.05] | −0.12 [−1.26, +1.13] | −1.16 [−2.62, +0.46] |

Against the meal-start estimate, 28 of 34, 32 of 50 and 8 of 12 participants improved. The [decision rule](MEAL_INNOVATION_PLAN.md) required an improvement against all three references at a site. **No site passed.** Intervals are conditional on these shared training folds. There is no multiplicity adjustment. The point differences against the half-update and the model without food were small and all their intervals included zero.

Each neural network had eight hidden tanh units and three outputs. All 170 held-person fits and five pooled fits converged with the fixed 3,000-iteration limit. For neural minus learned update the paired differences were +0.01 [−0.21, +0.25], +1.40 [+0.45, +2.88] and +0.07 [−0.42, +0.57] bpm. This offers little justification for choosing the ensemble as the default.

## What the correction learned

The pooled gains are 0.508, 0.350 and 0.483. If the early reading is 10 bpm above the prediction, add 5.08, 3.50 and 4.83 bpm to the initial estimates at minutes 60, 90 and 120 respectively. In the half-update add 5 bpm to each. An initial overprediction leads to subtraction. The [solver](meal_innovation_fit.py) estimates a regularized linear map from the available residuals to the remaining ones. With two or three readings every residual is relative to the original forecast. The model never adds the same surprise twice.

| Update time and remaining targets | CGMacros | BUT CGM | BIG IDEAs |
| --- | ---: | ---: | ---: |
| 30 → 60, 90, 120 | 8.02 | 14.88 | 7.23 |
| 60 → 90, 120 | 8.09 | 13.21 | 7.11 |
| 90 → 120 | 7.22 | 11.72 | 7.87 |

The horizons differ between rows. At minute 90 simply carrying the latest reading gave 7.74, 10.49 and 8.14 bpm. Restricting to narrower meal energies, longer baselines or more complete minutes also failed the primary test against all three controls. Relaxing the morning restriction to include any time of day hurt particularly. BUT CGM and BIG IDEAs gave updated errors of 16.76 and 13.33 versus 12.86 and 8.77 for the latest pulse alone. We do not recommend applying this breakfast correction across an unrestricted day.

## Does the reading have to come from this particular meal?

For an offline control we substituted each other eligible meal's early residual from the same participant and recording session. We took absolute errors **before** averaging across donors. Some donors were later in time. This is a diagnostic only. The matched correction minus mismatched correction gave −1.05 [−1.43, −0.70] bpm in 32 CGMacros people, −0.67 [−1.65, +0.20] in 40 at BUT CGM and +0.13 [−0.54, +1.18] in seven at BIG IDEAs. The benefit of pairing was clearest in the development cohort. We cannot attribute it specifically to eating.

## Calibration of the error bands

For each target estimate the participant-weighted 90th percentile of absolute errors in training. The pooled half-widths after updating were 15.07, 17.06 and 19.70 bpm. Before updating they were 16.60, 17.82 and 20.93 bpm. The training residual table excludes the target person from the calculation of their correction gain. Residuals share training data. The widths are empirical and lack a formal coverage guarantee.

| Observed inclusion after the update | 60 min | 90 min | 120 min | Mean | All three together |
| --- | ---: | ---: | ---: | ---: | ---: |
| CGMacros | 87.7% | 90.0% | 90.1% | 89.2% | 73.8% |
| BUT CGM | 69.9% | 67.1% | 76.5% | 71.2% | 50.5% |
| BIG IDEAs | 95.3% | 87.7% | 96.2% | 93.1% | 81.8% |

The CGMacros evaluation uses a separate width inside each outer training fold. The external tests share the pooled widths. The mean is over the three target-specific coverage rates. Requiring all three readings inside is more stringent. These widths describe errors of a particular sensor forecast. They should not be used as reference limits, as a confidence interval for a physiological quantity or to assess safety.

## Reproducible artifacts

[Decision record](https://github.com/yj-yu/human-worldmodel/blob/bf43d371/tools/evidence/MEAL_INNOVATION_PLAN.md) · [Fit](meal_innovation_fit.py) · [Evaluation](meal_innovation_score.py) · [Pooled estimators](meal_innovation_fit.json) · [Results](meal_innovation_results.json) · [Replay](meal_innovation_verify.py)

Use the versions and archive layout specified in the [start forecast](MEAL_HEART.md#reproduce). Set `CGM`, `BRNO` and `DUKE` to the local release paths. The first command refits all models. Without `--check` it writes the two JSON files. No source files are required at prediction time.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python -m tools.evidence.meal_innovation "$CGM" "$BRNO" "$DUKE" --check
python -m tools.evidence.meal_innovation_verify "$CGM" "$BRNO" "$DUKE"
python -m tools.evidence.meal_innovation_assets --archive "$CGM" --check
python -m pytest -q tests/test_meal_heart.py tests/test_meal_innovation.py tests/test_meal_heart_browser.py
```

The second command rebuilds the development panel using a separate pandas implementation, fits the base regressions by augmented least squares and uses pseudo-observations to recover update coefficients. It also uses weighted order statistics for error widths, checks donor substitutions directly and independently calculates the external predictions from the common sensor and food extracts. The primary update errors, paired comparisons and band coverage agreed across the development panel and ten external analysis windows within numerical tolerance. Neural fits can vary across software versions.

## Sources and reuse

- Gutierrez-Osuna, Kerr, Mortazavi and Das, [CGMacros 1.0.0](https://doi.org/10.13026/3z8q-x658), 2025. [Study description](https://doi.org/10.1038/s41597-025-05851-7). CGMacros-derived analyses, model parameters and results here are for noncommercial research under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
- Saclova, Nemcova, Goldschmidt, Kralik, Chlibkova, Smital, Smisek and Hubalek, [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Cho, Kim, Bent and Dunn, [BIG IDEAs 1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/).
- [PhysioNet](https://doi.org/10.1161/01.CIR.101.23.e215). We screened episodes, converted pulse timing, grouped meals, trained predictors and calculated aggregate errors. We distribute no individual measurements or images here. No endorsement is implied.
