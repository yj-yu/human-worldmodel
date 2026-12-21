# Predicting a meal and movement after training on separate log entries

[Locked plan](https://github.com/yj-yu/human-worldmodel/blob/2562470/tools/evidence/COMPOSITION_PROTOCOL.md) · [Code before scoring](https://github.com/yj-yu/human-worldmodel/commit/8c89b73) · [Fitted file checksums](composition_fits.json) · [Aggregate results](composition_results.json) · [한국어 학습 계획](../../docs/35-training-plan.md)

Can a network make better use of a meal and movement by receiving them together than by predicting each change separately? The answer depended on what we withheld in training. **After removing every four-hour training example with both types of entry, predicting the two together was slightly worse on a paired score.** The difference was close to zero under unrestricted training. Both approaches made substantial errors.

## Test

The [original study](ROLLOUT.md) conditioned a two-signal GRU on 24 past five-minute bins, then generated 24 steps without new sensor measurements. We kept the estimator, scales, two seeds and participant split. We changed which windows reached training. We scored held-out participants using the diary recorded in the study, revealed one bin at a time. This is retrospective.

* **Apart** excludes any co-occurrence in the history or prediction period, including pairs across the boundary.
* **Random** retains exactly the same number of windows per person, sampled without regard to their activity or diet.
* **Separate futures** excludes co-occurrences in the prediction period alone.
* **All** uses the original training set.

We compared **J**, one pass with both sets of entries, with **D = M + A − Z**. The network, sensors, past events, sleep and clock are identical in all four passes. M retains future meals, A retains future movement, and Z empties both logs. Empty logs retain their known flags. D adds the two changes from Z to a single copy of Z. All predictions were evaluated against what actually happened.

Each origin contributed its mean absolute error over paired bins beginning with the later of the two first entries. Average origins within person, then people equally. The normalized score averages glucose MAE divided by 20 mg/dL and pulse MAE divided by 15 bpm. It has no clinical threshold. Negative differences favor J. The 95% intervals resample 55 people 10,000 times, holding trained weights fixed.

## What happened on the same 1,494 origins?

| Training | Eligible origins before folds | With future movement, including pairs | J | D | J − D [95% interval] | People with lower J error |
|---|---:|---:|---:|---:|---:|---:|
| Apart, primary | 18,587 | 376 | 0.96528 | 0.95603 | +0.00925 [+0.00313, +0.01599] | 18/55 |
| Random | 18,587 | 1,983 | 0.88152 | 0.87866 | +0.00286 [−0.00501, +0.01142] | 31/55 |
| Separate futures | 20,512 | 1,032 | 0.91112 | 0.90308 | +0.00804 [+0.00144, +0.01576] | 24/55 |
| All | 22,006 | 2,526 | 0.88094 | 0.88127 | −0.00033 [−0.00772, +0.00761] | 29/55 |

The 15,178 paired bin appearances overlap in time. They are not independent replicates. For the primary comparison each seed separately gave a positive change (+0.00967 and +0.00783). Omitting one person at a time gave +0.00796 to +0.01010.

| Training | Signal | J MAE | D MAE | J − D [95% interval] | Mean absolute distance between predictions |
|---|---|---:|---:|---:|---:|
| Apart | Glucose (mg/dL) | 16.05 | 16.11 | −0.058 [−0.193, +0.072] | 1.10 |
| Apart | Pulse (bpm) | 16.92 | 16.60 | +0.321 [+0.156, +0.502] | 1.07 |
| All | Glucose (mg/dL) | 15.54 | 15.57 | −0.030 [−0.150, +0.090] | 1.21 |
| All | Pulse (bpm) | 14.78 | 14.76 | +0.013 [−0.195, +0.233] | 1.35 |

The primary result was driven by pulse. A 1.10 mg/dL change in the prediction does not translate to a reduction of that size in glucose error. In the prespecified delayed analysis, omitting the first three bins from the point at which both entries had occurred, the Apart joint-minus-additive difference fell to +0.00436 [−0.00299, +0.01229] in 54 people, 1,301 origins. The set of included origins also changed.

## Interpreting the difference

For Apart the normalized error with the realized schedule was 0.96528 versus 1.33536 with an unavailable schedule, 1.58971 for last reading carried forward, 1.29247 with only meals and 0.99860 with only movement. For origins already containing both by 60 minutes, that endpoint scored 0.95004 with J and 1.09655 with direct ridge (497 origins from 52 people). This endpoint has a different risk set from the main trajectory estimate. The [full output](composition_results.json) includes the individual log orders, walking, no immediately preceding activity, by-seed checks, all three leads and all four exposure strata.

The extra J-versus-D cost for Apart compared with All was +0.00958 [+0.00307, +0.01695]. **The absolute loss in J compared with All was much larger**, +0.08434 [+0.06114, +0.10905]. Apart also trailed the equal-size random subset by +0.08376 [+0.06152, +0.10746]. It loses 2,150 of 2,526 future movement examples, including movement without a meal in the future. A past meal alone can trigger exclusion when there is future activity. Equal training counts do not control this loss of support. The [matched follow-up](LOG_PAIRING.md) kept the same activity and meal examples and changed which logs were presented together.

This cohort has been used in other analyses here. We saw prior results before designing this test. There is no external validation of these combinations, no adjustment for secondary comparisons and no propagation of training uncertainty through the interval. A positive fraction of activity may be very short and several windows may share the same bout. Unmeasured exposure, self-selection, sensor delay, data preprocessing, overlapping windows, missingness and errors in log time matter. Hidden effects of past behaviors can persist after a window begins. Seeing what someone did in a future bin is unavailable in a real-time forecast. These are prediction comparisons, with no clinical or causal interpretation.

## Reproduction

Follow the [original CPU setup](ROLLOUT.md#reproduce-the-calculations) through `rollout_train.py`, keeping the private `work` folder outside the repository. Python 3.12.14, NumPy 2.5.5 and PyTorch 2.12.1+cpu were used. No Duke or HUPA download is needed.

```sh
python tools/evidence/composition_train.py "$work/brno" "$work/folds" "$work/composition" --jobs 2 --check
python tools/evidence/composition_study.py "$work/brno" "$work/folds" "$work/composition" --check
python tools/evidence/composition_assets.py --fits "$work/composition" --check
python tools/evidence/composition_verify.py "$work/brno"
python -m pytest -q tests/test_composition.py tests/test_composition_assets.py
```

A second run in a fresh folder reproduced all 24 new files byte for byte (two trained networks per file). The analysis checks model and split fingerprints. [An independent implementation](composition_review.py) reconstructed the inputs, four paths, additive estimates, eligible observations and primary comparison using NumPy. All 358,560 scalar predictions from the primary arm across joint origins (five paths, 24 bins and two signals) agreed with PyTorch to within 0.00002 in physical units.

## Browser comparison

In the [demo](https://yj-yu.github.io/human-worldmodel/#world), enter `combine actions eat an apple, 20 min later walk for 20 min` or open **P → Combine**. The four conditions in the figure selector use the all-person fits (fold index 7). Only the error table uses held-out participants. See the [Korean guide](../../docs/36-action-composition.md) for the schedule controls, CSV and JSON downloads.

A separate implementation check sent all 1,494 eligible joint schedules and histories to the local JavaScript engine for each full-data fit. Across Z, M, A, J and D, 24 bins and two signals, all 1,434,240 scalar outputs agreed with the corresponding PyTorch fits to within 0.000023 in physical units. This checks export and computation only. Scoring such full-data predictions for accuracy would put the same people in training and evaluation.

The source is Lucie Saclova, Andrea Nemcova, Tobias Goldschmidt, Martin Kralik, Daniela Chlibkova, Lukas Smital, Radovan Smisek and Jaromir Hubalek, [Brno University of Technology Continuous Glycaemia, ECG, Activity and Food Intake Database, version 1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes include QRS-derived rates, five-minute summaries, filtering windows, refitting models and computing group statistics. Keep the attribution with derived weights.
