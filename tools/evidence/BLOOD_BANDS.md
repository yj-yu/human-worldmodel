# Can an 80% band cover a person's entire sequence of forecasts?

[Plan fixed before scoring](https://github.com/yj-yu/human-worldmodel/blob/eff500d4e386de96abc085dc75c1137d7f04ac3e/tools/evidence/BLOOD_BANDS_PLAN.md) · [All aggregates](blood_bands_results.json) · [Forecaster](../../src/human_worldmodel/learning/blood_bands.py) · [Replay](blood_bands.py) · [Independent calculation](check_blood_bands.py)

**The answer depended on what the band had to cover.** When calibrated one value at a time, intervals contained 80.5% of measured values but only 20.8% of complete sequences. Calibrating for the full sequence raised the latter to 81.0% at roughly twice the mean log width. This is a result about uncertainty in repeated forecasts made during one standardized oral glucose test.

## What counted as a success?

We reused the 91 participants with complete panels in [SUGAR v1](https://doi.org/10.6084/m9.figshare.24978102.v1), [Ahmadi et al.](https://doi.org/10.2215/CJN.0000000000000566). See the [prior trajectory study](BLOOD_CURVE.md) for assay definitions, missing records and point errors. The load was 75 g of glucose. The initial levels are the arithmetic means of three fasting draws at −10, −5 and 0 min. Each update receives all observed levels up to that time.

| Forecast issued | Later draws to predict | Markers per draw | Predictions |
| ---: | --- | ---: | ---: |
| 30 min | 60, 90, 120 min | 3 | 9 |
| 60 min | 90, 120 min | 3 | 6 |
| 90 min | 120 min | 3 | 3 |

Glucose, insulin and total GLP-1 form each panel. A single 120-minute glucose measurement tests three predictions issued at different times. These dependent comparisons belong to one person. No requirement is made between draws.

The main forecaster is a joint regression of future log levels on standardized observed log levels with ridge penalty 0.1. We compared three ways of calibrating 80% ranges around **exactly the same** forecasts in each split.

| Calibration target | Individual values | All 9 from 30 | All 6 from 60 | All 3 from 90 | All 18 | Mean log width | Upper / lower¹ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Each value | 80.5% | 28.8% | 35.8% | 62.0% | **20.8%** | 0.922 | 2.51 |
| Each update | 95.3% | 79.9% | 80.9% | 81.8% | **68.0%** | 1.589 | 4.90 |
| Entire series | 97.7% | 88.9% | 87.3% | 92.3% | **81.0%** | 1.906 | 6.73 |

¹ Geometric mean of upper endpoint divided by lower endpoint, across all slots, participants and permutations. Wide multiplicative ranges describe imprecision. They are unsuitable for making an individual treatment decision.

The paired change from individual to full-series calibration was **+60.12 percentage points** in complete coverage and **+0.9841** in mean natural-log width. Across the 24 permutations, complete coverage ranged from 16.5 to 27.5%, 63.7 to 71.4%, and 76.9 to 85.7%, respectively. These ranges describe sensitivity to split assignment.

For the pointwise rule, the first miss occurred at the 30, 60 and 90 min updates in 71.2%, 7.4% and 0.6% of all tests respectively. With full-series calibration, the corresponding values were 11.1%, 6.4% and 1.5%. All three percentages use the full denominator. The first update has the largest number of targets and the longest horizons.

## Does more context help?

Following the [earlier test of context](BLOOD_RESPONSE.md), compare to both a shared forecast and a strong within-marker forecast. The table uses full-series calibration throughout. The point estimates change here because each method uses different inputs.

| Model | Complete coverage | Mean log width | Upper / lower |
| --- | ---: | ---: | ---: |
| Training median for each target | 80.8% | 2.369 | 10.69 |
| Repeat the last value | 80.4% | 2.514 | 12.36 |
| Fasting measurements alone | 80.7% | 1.969 | 7.16 |
| Most recent panel alone | 80.6% | 2.010 | 7.46 |
| Log changes from fasting | 80.4% | 2.038 | 7.67 |
| Own assay history | 79.8% | 1.893 | 6.64 |
| Joint history | 81.0% | 1.906 | 6.73 |

Compared with the training median, the joint model changed complete coverage by +0.14 percentage points and mean log width by −0.4630 (−19.5%). Compared with own history, the corresponding differences were +1.19 percentage points and **+0.0132**. Joint inputs did not give the narrowest intervals. All methods were fixed before the test. We do not use these outcomes to select one.

### Sensitivity

Using just the 0 min sample as the fasting reference, joint complete coverage was 20.4%, 67.8% and 80.7% in the same rule order. Average log widths were 0.916, 1.574 and 1.892.

In the primary analysis, group membership based on the workbook's filtration variable was used **only to summarize errors**. The 55 people below 60 had complete coverage of 28.6%, 74.4% and 84.4%. The other 36 had 9.0%, 58.3% and 75.7%. These small strata differ in multiple ways. Neither a subgroup coverage guarantee nor a causal effect of filtration follows.

## How we constructed the bands

[Split conformal prediction](https://arxiv.org/abs/2107.07511) ranks calibration scores. We used a finite-grid version of the [scaled maximum over multiple responses](https://doi.org/10.1016/j.jmva.2021.104879) ([equations 3–4](https://arxiv.org/abs/2106.01792)). For each of 24 fixed random permutations we held out each participant once, fit on the next 60 in cyclic order and calibrated on the remaining 30.

1. Fit the regression on the 60 training participants. For each forecast slot j, compute the root mean squared training log error sⱼ, floored at 10⁻⁶. Scaling, intercepts, coefficients and error scales come from those 60 alone.
2. For each calibration participant take the largest absolute log error divided by sⱼ across the chosen set of slots. A single point, one update and the fixed series use different sets. The maximum is taken **before** ranking people.
3. Choose the 25th smallest of 30 scores, using ceil(0.80 × 31). Each log prediction gets a symmetric interval with that score times sⱼ on either side. Exponentiate for the endpoints in the original units. Check endpoints inclusively.
4. Each held-out participant contributes equal weight after averaging over permutations. Test results from these repeated and overlapping splits are dependent. The sample size remains 91.

The finite-sample statement is marginal over exchangeable calibration and test people with the rule and training data fixed. It need not hold for a particular person, subgroup, observed prefix or realized calibration set. Changing method after seeing outcomes, changing the schedule, applying a different load or transferring to a new cohort can change coverage. This archive has been analysed repeatedly. Even full-series calibration here has no validation for mixed meals, apartment activity, urine or continuous glucose sensors.

## Reproduce

Use the [existing external workbook setup](BLOOD_CURVE.md#reproduce) for SUGAR v1 with NumPy and openpyxl. Keep the workbook outside the checkout.

```sh
OPENBLAS_NUM_THREADS=1 python tools/evidence/blood_bands.py "$folder" --check
OPENBLAS_NUM_THREADS=1 python tools/evidence/check_blood_bands.py "$folder"
python -m pytest -q tests/test_blood_bands.py
```

The second command independently uses augmented least squares, explicit sorted scores and endpoint comparisons after exponentiation. For both fasting definitions and every method, origin and coverage target in the first permutation, all 68,796 interval decisions agreed. The largest absolute difference in full log width was below 2 × 10⁻¹⁴ on this run. These numerical checks do not establish generalization.

## Interactive split

[Open the range explorer](https://yj-yu.github.io/human-worldmodel/#world/blood-bands) or use `blood bands 90 min`. It uses the planned first 60 training participants and last 31 calibration participants. For each calibration family use the 26th ordered score out of 31. The point estimates and slider limits in this view come from those 60 training participants. The adjacent descriptive curve view uses all 91. Its coefficients and error deciles remain separate. The summary rates always use the 60/30/1 replays, independently of the synthetic readings being edited.

The [bundle](blood_bands_assets.py) carries fitted coefficients, log radii, input slider percentiles and evaluation aggregates. For the [JavaScript comparison](blood_bands_browser.py), run all available prefixes of all 91 histories locally and check earlier updates against truncated prefixes. All 22,932 centers and 137,592 limits agreed with Python to within 2 × 10⁻¹² assay units on this build. This comparison includes the training rows and only checks implementation agreement.

```sh
OPENBLAS_NUM_THREADS=1 python tools/evidence/blood_bands_assets.py "$folder" --check
OPENBLAS_NUM_THREADS=1 python tools/evidence/blood_bands_browser.py "$folder"
python -m pytest -q tests/test_blood_curve_client.py
```
