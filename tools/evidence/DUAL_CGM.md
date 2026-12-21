# When the sensor changes between learning and evaluation

[Plan committed before computing the new contrasts](https://github.com/yj-yu/human-worldmodel/blob/aa4b3a019b720b32e71980d20d6998d208449c72/tools/evidence/DUAL_CGM_PROTOCOL.md) · [Aggregate results](dual_cgm_results.json) · [Code](dual_cgm.py) · [Reproduction](#reproduce)

The primary result was essentially zero. A rule that retained 22.96% of earlier deviations from the group response changed mean absolute error (MAE) for a later breakfast difference by **−0.003 mg/dL** when we switched devices for evaluation. The descriptive 95% interval was −1.14 to +1.16 mg/dL. This is compatible with both benefit and harm. It does not establish equivalence.

The same rule reduced error for individual meals by **5.26 mg/dL**. Copying earlier curves reduced individual error even more, while making the predicted difference **worse**. We observed the reversal on each device arrangement, as in [other repeated meals](MEAL_REPEATS.md). These were secondary comparisons.

![Changes in mean absolute prediction error using each person's past curves for each meal and for the paired difference. Separate meals improve under partial or full retention. Full retention increases contrast error.](dual_cgm.svg)

## Four breakfasts, two visits each, two sensors

We used [CGMacros 1.0.0](https://doi.org/10.13026/3z8q-x658), a public study with simultaneous Dexcom G6 Pro (D) and FreeStyle Libre Pro (L) measurements, [described by Das et al.](https://doi.org/10.1038/s41597-025-05851-7). Each comparison uses an earlier and later pair of breakfast shakes. A contains 66 g of carbohydrate, 22 g of protein, 10.5 g of fat and 0 g of fiber. Three different recipes change one recorded quantity at a time. Energy also changes.

| Alternative to A | Pairs | A came first in round one | A came first in round two |
|---|---:|---:|---:|
| Protein 66 g | 30 | 30 | 30 |
| Fat 42 g | 31 | 31 | 30 |
| Carbohydrate 24 g | 29 | 29 | 29 |

The dataset has 45 files, two without a consumption field. Of 416 breakfast entries in the remaining files, 338 matched one of the four compositions. Four did not belong to an exact two-occasion sequence and 62 of the rest lacked explicit 100% consumption. Two overlapped another intake in the window, four had irregular times, and four were missing signal values. This left 262 usable episodes. The numbers with both repeats for A, B, C, D were 32, 30, 33, 31. The 12 h gap between rounds excluded one further pair. **32 people supplied 90 pairs.** One supplied one, four supplied two and 27 supplied all three. All comparisons reusing A are dependent. The sequence is almost fixed. Food and date effects are difficult to separate.

The target for each breakfast is the device's change from its own premeal baseline every 15 minutes to two hours. We predict the entire later pair given the earlier pair. Predictions do not use later baseline readings. The release interpolated signals measured every 5 and 15 minutes to a 1 min grid. Its values are processed measurements. We make no claim of a real-time input stream or independent errors.

## How did we change the sensor?

For each held-out person and recipe, average the first responses of **other** people, across devices then people. The first exposures of 33, 31, 34 and 33 eligible people, before holding one out, supply the four site references. Earlier responses must be usable, regardless of the later signal. Apply the coefficient from [the full Wu plain-food training set](MEAL_REPEATS_PROTOCOL.md) to the person's earlier deviation from each reference. The comparison transfers the degree of retention and estimates the recipe means locally.

For history from D we score each forecast against D and L on the later day. Repeat with history from L. **Same** averages D → D and L → L. **Switched** averages D → L and L → D. The predictions for a given history do not change with the evaluation sensor. We aggregate absolute errors across times and pairs within each person and then weight people equally. The **meal** score averages the two absolute errors. The **contrast** score takes the absolute error of the difference, always alternative minus A. Both use the same inputs and weights.

| MAE in mg/dL | Meal, same | Meal, switched | Contrast, same | Contrast, switched |
|---|---:|---:|---:|---:|
| Always predict zero | 46.98 | 46.98 | 31.37 | 31.37 |
| Other-person mean | 37.87 | 37.87 | 30.128 | **30.128** |
| Copy each first curve | 24.31 | 29.23 | 34.85 | 35.99 |
| Retain 22.96% | 31.85 | 32.60 | 29.741 | **30.125** |
| Retain 22.96% after averaging histories | 32.15 | 32.15 | 29.85 | 29.85 |

We score the averaged-history model against each later device separately. Its score is the same under either ordering by construction. In the main contrast comparison, partial retention reduced error in 17/32 people. Leaving each of the 45 source files out in turn and rebuilding the reference gave estimates between −0.27 and +0.28 mg/dL. The intervals in the figure and tables resample people 10,000 times with predictions held fixed. They describe variability in this sample conditional on the reference fits. They omit dependencies induced by shared training data. Secondary intervals are descriptive without adjustment for multiple comparisons.

## Did one device hide a useful effect?

| Contrast MAE in mg/dL | D → D | D → L | L → D | L → L |
|---|---:|---:|---:|---:|
| Other-person mean | 32.77 | 27.48 | 32.77 | 27.48 |
| Copy | 38.12 | 34.88 | 37.09 | 31.58 |
| Retain 22.96% | 32.41 | 27.54 | 32.71 | 27.07 |

These are errors against different observations. A smaller error against L does not tell us that L is more accurate. Switching the evaluation sensor increased MAE for Copy by 4.92 (2.46 to 7.81) for one meal and 1.14 (−0.17 to 2.62) for the contrast. For partial retention the increases were 0.76 (0.32 to 1.34) and 0.38 (−0.04 to 0.86). A switched score compares two measurement procedures, not two cohorts.

The two devices disagreed on later glucose change by 18.29 mg/dL per meal and on the difference by 19.56 mg/dL on average. At **17 of 90 pairs** they disagreed on the sign of the time-average difference. With equal weight per person, opposite signs occurred in 18.2% and the same sign in 81.8%. There were no ties. These are eight-sample averages, distinct from integrated area or a causal ranking.

### Why a large reading disagreement can give a small change in error

For one time point, mark the two predictions on a number line. Mark the two later observations on the same line. Swapping which observation is compared to each prediction changes mean absolute error by the **length of overlap between the two segments**, with positive sign if the order of the devices agrees, negative if it reverses.

For example, predictions 0 and 3 against observations 4 and 5 have identical average error under both assignments. The two segments do not overlap. Against observations 1 and 2 the average error increases by 1 when swapped. The segment intersection runs from 1 to 2. Sorting the four endpoints gives the [absolute-error identity](DUAL_CGM_PROTOCOL.md#secondary-and-diagnostic-comparisons). The change in squared error is the product of the signed D-minus-L spreads in predictions and observations.

| Contrast | Prediction spread | Nonzero overlap | Increases | Reductions | Net cost | MSE change |
|---|---:|---:|---:|---:|---:|---:|
| Copy | 19.50 | 39.5% | 2.69 | 1.55 | +1.14 | +112.18 |
| Retain 22.96% | 4.48 | 30.2% | 0.76 | 0.38 | +0.38 | +25.76 |

Increases and reductions are positive magnitudes averaged over **all** samples with the same person weights. Units are mg/dL, except for overlap and the last column in (mg/dL)². The shared reference makes the MSE switch cost scale exactly with retention. The MAE cost depends on the overlap. A weak switch effect in MAE does not imply agreement between devices.

## What changed with the recipe and baseline?

| Switched contrast, partial retention minus mean | People | MAE change | 95% interval |
|---|---:|---:|---:|
| Higher protein | 30 | −0.18 | −1.77 to +1.44 |
| Higher fat | 31 | +1.22 | +0.21 to +2.27 |
| Lower carbohydrate | 29 | −0.99 | −2.85 to +0.95 |
| Complete four-recipe sets | 27 | +0.17 | −1.13 to +1.53 |
| Earlier baseline | 32 | +0.07 | −1.06 to +1.30 |

Using another person's two earlier curves while keeping the reference and later pair fixed gave 30.76 mg/dL. Own minus other was −0.63 (−1.77 to +0.56), 20/32 improved. We average errors across eligible donors. Donors contribute to the group reference and differ in day, behavior and sensor instance.

**Interpretation.** A past observation can carry a strong shared component that helps both meal forecasts. When we take a difference this component cancels. A model can thus predict levels well while predicting a choice poorly. The findings make a case for scoring both tasks on the same data. They cannot show whether device placement, measurement error, diet, day order or physiological variation caused the patterns. The nearly fixed order and selected meal records limit interpretation even with two devices. No score estimates an individual treatment effect or validates the urinary model.

## Reproduce

Use Python 3.12, NumPy 2.5.5, SciPy as in the [earlier analysis](MEAL_REPEATS.md#reproduce), and Node. Obtain the [Stanford CGM file](https://cgmdb.stanford.edu/data/) and [CGMacros 1.0.0](https://physionet.org/content/cgmacros/1.0.0/) outside the checkout. Set `WU` and `CGMACROS` to the CSV and the unopened `CGMacros_dateshifted365.zip`. Both SHA-256s are checked.

```sh
python tools/evidence/dual_cgm_study.py "$WU" "$CGMACROS" --check
python -m pytest tests/test_dual_cgm.py
```

`--write` rebuilds the aggregate JSON and SVG. The study also checks the [browser predictor](../../src/human_worldmodel/studio3d/assets/hwm_meal_repeats.js) against Python for 90 pairs × two devices × two baselines. Numerical inputs go to a local subprocess in memory. The reproducible script emits no participant curves, photos or identifiers.

**Attribution and use.** Gutierrez-Osuna R, Kerr D, Mortazavi B, Das A. [CGMacros](https://doi.org/10.13026/3z8q-x658), version 1.0.0, 2025. [PhysioNet](https://doi.org/10.1161/01.CIR.101.23.e215). [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Noncommercial research analysis. We selected breakfast windows, subtracted baselines and calculated summary statistics. The source terms apply to CGMacros and any adapted material. [Wu et al.](https://doi.org/10.1038/s41591-025-03719-2) supplied the separate training study. See the [protocol](DUAL_CGM_PROTOCOL.md) for prior use, references and data handling.
