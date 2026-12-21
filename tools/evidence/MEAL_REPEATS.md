# How much of a previous meal response should the model remember?

[Analysis plan committed before inspecting the new outcomes](https://github.com/yj-yu/human-worldmodel/blob/b5f21111bc299c71793d915a82ea1f25444a74e5/tools/evidence/MEAL_REPEATS_PROTOCOL.md) · [Aggregate scores](meal_repeats_results.json) · [Code](meal_repeats.py) · [Reproduction](#reproduce)

**Copying the previous glucose curves helped predict individual meals but hurt the predicted difference between meals.** In the primary panel, copying reduced mean absolute error (MAE) for a meal by 0.53 mg/dL relative to the condition mean. It increased error for a difference by 4.24 mg/dL. The same reversal occurred in a second release and for rice with preloads in a subset of the first release. These are related comparisons.

The **primary** question was whether partial retention of food-specific responses improves on fitting a general response scale. The observed improvement was small and uncertain. A simpler model retaining about 23% of each deviation from the mean did at least as well in the primary dataset. We did not see that benefit for rice with preloads.

![Person-balanced errors for repeat differences and opposite signs for the changes in level and difference errors after copying a meal response](meal_repeats.svg)

## What was held out?

Imagine a person who previously ate bread and pasta on separate days. We know their entire first glucose curve for each. Can we predict how much the next bread curve will differ from the next pasta curve? This is a test of repeated measurements. Replication labels specify the direction of prediction. Their order across all foods cannot be verified from these releases.

We used the seven plain foods from [Wu et al.](https://doi.org/10.1038/s41591-025-03719-2) for the primary comparison. The [public CGM release](https://cgmdb.stanford.edu/data/) includes 38 IDs and 588 smoothed glucose curves. The paper describes more participants. Only the CGM file was used. All 367 curves selected by standard food and repetition labels 1 and 2 were complete at the required times. Thirty-six people had at least two foods with both labels, forming 278 within-person pairs. Two other IDs could contribute to training. Do not count pairs as separate people.

- Each target is the change in interstitial glucose at 15, 30, …, 120 min from the median at −15, −10 and −5 min. We hid **the entire target episode**, including that baseline. A source curve can have been smoothed using later samples of that same episode. This experiment does not evaluate real-time forecasting from the start of a meal.
- Hold out every meal of a test person. Compute per-food mean curves in the remaining people, first averaging a given person's repeats of each food. Fit the update rule using another leave-one-person-out loop inside that training set. Then use the outer person's label-1 curves to predict their label-2 curves. No person, food identifier or date is a slope feature. Food identity selects the training mean and the prior episode.
- Score each ordered-by-label food difference at eight time points. Average equally over times, pairs within person, then people. A participant with one eligible pair and one with 21 pairs have equal weight. Apply the same weights to the levels of the two meals. Compute differences before rounding.
- A secondary test considered rice with a fat, fiber or protein preload versus rice alone. There were 180 complete candidate episodes, including the plain rice tests shared with the main analysis. Sixteen people contributed 39 pairs. Slope training used only the seven plain foods of **other people**. Training means used the corresponding conditions. The preload could already affect the baseline.
- [Hall et al., S6](https://doi.org/10.1371/journal.pbio.2005143.s015) supplied 176 meal groups from 30 IDs. The [existing time and completeness rules](transfer.py) retained 120 curves in 29 people. Only 16 had two foods repeated twice, giving 24 pairs. This is a different publication from the same institution, with previous use in this project. We never joined participants or assumed independence across studies.

## What does the model learn?

For each food we calculate the residual of the first response from the training mean. We project the person's available residuals onto their corresponding training curves with fixed regularization. This gives a single gain across meals. Multiply each training curve by that gain to get the scale component. Subtract it from the residual to get the detail. Detail can include day-specific effects and sensor noise.

```text
prediction = training mean + a × scale + b × detail
           = [1 − b + (a − b) × gain] × training mean + b × previous curve
```

The second form is used in the [browser calculation](../../src/human_worldmodel/studio3d/assets/hwm_meal_repeats.js). Equal coefficients cancel the gain exactly. This gives ordinary shrinkage toward the training mean. Setting both to zero predicts the mean and setting both to one copies the prior test. The fitted coefficients minimize penalized squared **difference** error in the inner folds. The evaluation uses absolute error. [The protocol](MEAL_REPEATS_PROTOCOL.md#training-and-rollout) specifies weighting, bounds and regularization.

## Primary result

| Model | Two-meal difference MAE | Individual meal MAE | MAE of the time-averaged difference | Direction agreement |
|---|---:|---:|---:|---:|
| Zero difference | 22.49 | — | 16.20 | 50.0% |
| Training mean | 20.52 | 18.12 | 15.31 | 59.0% |
| Copy | 24.76 | 17.59 | 18.56 | 53.6% |
| Scale only | 20.54 | 17.52 | 15.34 | 59.0% |
| Scale and detail | 20.11 | 16.58 | 14.91 | 63.0% |
| Shrink both equally | 20.05 | 16.50 | 14.87 | 63.7% |

Errors in mg/dL. Direction refers to the sign of the average over the eight samples. Zero earns half credit. Agreement can change with small errors near zero.

Adding detail to the scale model changed MAE by **−0.43 mg/dL** (descriptive 95% resampling interval −1.00 to +0.07, 21/36 improved). Removing one person at a time and retraining everything yielded changes between −0.53 and −0.29. These two calculations answer different questions. The latter is a sensitivity to individual deletions.

The two-component model used mean outer-fold coefficients of 0.217 for scale (range 0.082–0.260) and 0.223 for detail (0.187–0.240). Simple shrinkage used 0.230 (0.197–0.246) and reduced MAE by 0.47 versus the training mean (−1.05 to +0.05, 22/36 improved). Giving scale and detail separate coefficients increased MAE by 0.057 relative to this simpler baseline. Nothing here establishes that an individual should retain a fixed percentage of an earlier measurement.

## Why copying failed

Suppose the scale model made a signed contrast error `e` and replacing the model changes its prediction by `δ`. The change in mean squared error is `2 mean(e δ) + mean(δ²)`. Revisions can oppose the error on average yet be large enough to make it worse.

| Seven foods, compared with scale | Interaction with error | Squared revision | Change in MSE |
|---|---:|---:|---:|
| Mean | −2.49 | 1.71 | −0.78 |
| Copy | −303.49 | 646.93 | +343.45 |
| Scale and detail | −60.16 | 30.99 | −29.17 |
| Shrink | −66.24 | 33.23 | −33.01 |

All entries in (mg/dL)². The same measurements can also give different conclusions for **levels** and **differences**. If the two level errors are `e_A` and `e_B`, write their average as `c` and their difference as `d`. Then

```text
(|e_A| + |e_B|) / 2 = max(|c|, |d| / 2)
(e_A² + e_B²) / 2  = c² + d² / 4
```

A correction that reduces a shared offset can improve level errors while introducing additional contrast error. This algebraic observation helps interpret the results. It cannot establish which physiological or measurement effect produced the shared offset.

## Other settings

| Two-food difference MAE in mg/dL | People | Pairs | Mean | Copy | Scale | Both | Shrink |
|---|---:|---:|---:|---:|---:|---:|---:|
| Wu, plain foods | 36 | 278 | 20.52 | 24.76 | 20.54 | 20.11 | 20.05 |
| Gain from other foods only | 36 | 278 | 20.52 | 24.76 | 20.56 | 20.11 | 20.05 |
| Reverse labels | 36 | 278 | 20.09 | 24.76 | 20.11 | 19.73 | 19.65 |
| Absolute glucose | 36 | 278 | 21.53 | 27.39 | 21.52 | 21.44 | 21.42 |
| Rice with preloads | 16 | 39 | 19.61 | 27.30 | 19.56 | 19.95 | 19.93 |
| Hall, three breakfasts | 16 | 24 | 21.66 | 23.27 | 22.12 | 20.42 | 19.91 |
| Gain from other foods only | 8 | 16 | 21.04 | 22.47 | 21.34 | 19.55 | 19.34 |
| Reverse labels | 16 | 24 | 21.28 | 23.27 | 19.94 | 20.21 | 20.93 |
| Hall using Wu slopes | 16 | 24 | 21.66 | 23.27 | 21.64 | 20.17 | 20.13 |

Restricting the gain to other foods still permits the detail term to use the two first curves. The transported version still estimates condition means on Hall's other participants. The prediction direction matters. In Hall, the both-minus-scale change was −1.70 (−4.00 to +0.19) with the original labels and +0.27 (−1.66 to +2.91) after reversal.

Rice with preloads is a particularly useful failure. Simple shrinkage improved the individual meal MAE from 21.98 to 19.18 but increased difference MAE from 19.61 to 19.93. Predicting **no difference** scored 19.57. Previous curves alone had difference MAE 27.30, an increase of 7.69 (2.45 to 12.73) over the mean. Predicting a helpful dietary substitution requires much more evidence.

## Limits

The question follows earlier negative findings for [transfer between different visits](GLUCOSE_TRANSFER.md). This is a secondary analysis of public data. Many pairs share the same meal. The intervals use 10,000 participant resamples with fits fixed. They omit refitting, sampling of foods and model selection. We do not know why some episodes were absent. Missing repetitions can select a subset. Study quality control and smoothing occurred before public release. The food contrasts may contain effects of time, prior meals, activity, compliance, sensor differences or underlying changes in health.

These scores concern repeated interstitial glucose measurements. They do not establish metabolic mechanisms, individual causal effects, clinical value or prediction for novel foods. A prospective test would hold out a separate site, log meals in actual chronological order, include multiple days per condition, vary order randomly, preserve measurement dates and assess both joint and separate errors. A future model could learn to retain a shared change differently from an action-specific change.

## Reproduce

Use Python 3.12, NumPy 2.5.5, SciPy 1.18.1 and Node 24. Keep the input directory outside the repository. The scripts need no access to linked files. Removing `--check` regenerates only [aggregate results](meal_repeats_results.json) and the [figure](meal_repeats.svg).

```sh
work=$(mktemp -d)
curl -fsSL https://web.stanford.edu/group/genetics/cgmdb/data/data_cgm.csv -o "$work/data_cgm.csv"
curl -fsSL https://ndownloader.figshare.com/files/12486680 -o "$work/hall-s6.tsv"
python tools/evidence/meal_repeats_study.py "$work/data_cgm.csv" "$work/hall-s6.tsv" --check
python tools/evidence/meal_repeats_verify.py "$work/data_cgm.csv" "$work/hall-s6.tsv"
python -m pytest -q tests/test_meal_repeats.py
```

[Selection](meal_repeats_data.py) · [Update model](meal_repeats.py) · [Scoring](meal_repeats_study.py) · [Numerical checks](meal_repeats_verify.py) · [Tests](../../tests/test_meal_repeats.py)

A separate bounded least-squares implementation fitted 176 sets of coefficients. Maximum discrepancy was under 6 × 10⁻¹⁶. A Node implementation of the update checked 6,195 pairs of eight-sample forecasts across models and settings. Maximum discrepancy in outputs and rounded summaries was under 6 × 10⁻¹¹. These are implementation checks. Synthetic tests change hidden outcomes, reorder labels, remove inputs, check box constraints, and verify averaging and replacement.

Wu et al., Stanford Continuous Glucose Monitoring Database, CGM file accessed 21 December 2026. Hall et al., PLOS Biology S6, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected repeated episodes, computed changes, fitted models and compiled aggregate statistics. No participant data are redistributed. The original authors have not evaluated these analyses.
