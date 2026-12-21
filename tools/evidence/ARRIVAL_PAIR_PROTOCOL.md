# Does the dose in a late report help predict the difference between two breakfasts?

**Versioned, exploratory transfer test.** No new fit. The [Brno observer](https://github.com/yj-yu/human-worldmodel/blob/3a472756e395542f7470ae7dc40215e97c0d1390/src/human_worldmodel/learning/observer.py) and [the late-message results](ARRIVAL.md) are public. We saw that supplying an entry helped relative to omission, and that the preferred timestamp differed between sites. The [exchange analysis](ARRIVAL_SHIFT.md) changed entire forecast shifts. Those shifts depend on both the entry and the recipient's history. Here we change only the amounts given to the model.

We have previously analyzed paired breakfasts and future glucose in [CGMacros](DUAL_CGM.md), including their device differences, repeats and near-fixed order. We have read the descriptor, dictionary and [Saha's interpolation audit abstract](https://doi.org/10.5281/zenodo.23526695). This is a previously studied dataset, withheld from development of these weights. We have yet to run the observer on it or count usable episodes under this new design. This plan has no independent registration.

## Question and primary contrast

A meal becomes known at +30 minutes relative to its logged timestamp. For a given person, predict the **difference** in sensor levels in the bin ending at +60 after a lower-carbohydrate breakfast versus the reference. Compare the same frozen network given the reported amounts versus one given the same midpoint composition at both starts. Both learn of a breakfast at the correct logged time, see each occasion's own sensor history and know no further meals. This removes the advantage of simply announcing a meal.

Primary estimate in mg/dL is **reported minus midpoint** absolute error of the lower-carbohydrate **difference**, averaged equally over Dexcom and Libre used as both the input and the output sensor (D→D and L→L), then equally over participants. Negative favors the reported amount. We do not assume that a reduction for a particular meal, an accurate dose response or improved transfer to the other device follows from this comparison.

## Frozen source and prefixes

- Use Gutierrez-Osuna, Kerr, Mortazavi and Das, [CGMacros v1.0.0](https://doi.org/10.13026/3z8q-x658), PhysioNet, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), for this noncommercial analysis. Use the archive pinned in [the earlier protocol](DUAL_CGM_PROTOCOL.md), SHA-256 `05c8b0e6f1a2757050aced55ce4bf6ab2ac9b30f2fd8ca193056812d9c621d4d`. No photos, identity, diagnoses, clinical variables, private files, participant summaries or fits from this dataset will be published. Report only code, counts and research statistics. Use the [study description](https://doi.org/10.1038/s41597-025-05851-7) and released dictionary. The reference clock is the time of the photograph in the supplied shifted table. We know neither the first bite nor the actual delay.
- Use each numbered CSV, column names stripped, sorted by the recorded time. One start per row labeled breakfast with exactly 100% consumed. Use the previously defined compositions in the following table. Keep all eligible episodes, even if there is no repeat. The earlier paired study required two occasions per recipe and inspected later intake. This selection never requires either.
- For each potential issue, require a contiguous grid at one-minute increments from −120 through +29, anchored on the start. Exclude duplicate minutes in this range and episodes with any other labeled food from −120 through +29 inclusive. Selection does not inspect entries at +30 or later. Tabulate sequential reasons.
- Form 30 five-minute bins anchored to the start, left closed and right open. Take the median of available readings for each device, glucose 40–400 mg/dL, and Fitbit HR 35–220 bpm. Use both CGMs on exactly the same occasions. Time of day is supplied from the left edge of each bin, retaining any fractional minute. Do not use sleep, MET, calories or any subject label.
- The source interpolates glucose linearly onto minutes from nominal five-minute Dexcom and fifteen-minute Libre readings. A one-minute timestamp cannot establish that a value was available then. **Withhold both glucose channels from +15 inclusive to +30.** Thus the last eligible minute is +14, whose next nominal native endpoint is no later than +29. This is a common guard against interpolation across the issue boundary under the documented intervals. It does not reconstruct raw device signals or guarantee the handling of undocumented gaps, smoothing or transmission lags. The main experiment requires a valid final retained bin and ≥18 valid bins among the last 24 **retained positions** for each sensor, i.e. [−105,+15) for both glucose channels and [−90,+30) for pulse. No future sample is used to decide eligibility.
- Score the median on [55,60) relative to the meal, in the released time series. Require all five timestamps uniquely, with ≥1 valid glucose for **each** device in that bin. Missing outcomes affect scoring only. Published interpolation also affects targets, so these are processed retrospective outcomes. We do not model diagnoses or medication, and do not infer real-time applicability.

| Composition | Carbohydrate (g) | Fat (g) | Protein (g) | Fiber (g) |
|---|---:|---:|---:|---:|
| Reference A | 66 | 10.5 | 22 | 0 |
| Lower carbohydrate D | 24 | 10.5 | 22 | 0 |
| More protein B | 66 | 10.5 | 66 | 0 |
| More fat C | 66 | 42 | 22 | 0 |

## Forecasts

Use only the released two-member ensemble (SHA-256 `82e99a6606633e472b635be3c662cac0d40114ed822e52abcbfa06a40fde60cf`), unchanged centers and scales and [five-minute transitions](ARRIVAL_PROTOCOL.md). For each episode initialize an empty state at −120. Use available food logs and unavailable movement logs, then hide both at issue. The two input histories each combine one CGM and the same pulse. Deliver one dose uniformly over 15 minutes. For each of D, B and C versus A apply all the following rules.

| Rule | Information delivered to the observer |
|---|---|
| Reported | Exact composition, at the logged start, then repeat all sensor updates until issue |
| Midpoint | Same, with the arithmetic midpoint of A and the alternative at **each** occasion |
| Exchanged | Same, with A and the alternative interchanged |
| Omit | Supply no meal on either occasion |
| Now | Actual amounts starting at issue, keeping future log flags hidden |
| Hold | Use the last retained glucose reading, without a network |

Use no measurement at or after issue. Make no surrounding meal corrections or participant-level calibrations. Replaying from the prefix at zero must match computing with the dose from the beginning. Verify against a second implementation. Neither device's target is an input. Verify invariance to changes in all post-issue inputs and to withheld glucose. Reuse of a person's state across meals is prohibited. Each model start uses its own short window.

## Estimation and failure conditions

1. Average all eligible, scored forecasts and corresponding targets for each recipe within person and device. Keep people with ≥1 such episode per side of a contrast. For person i, input u and evaluation device v, the difference error is `|(F_alt,u − F_A,u) − (Y_alt,v − Y_A,v)|`. Also report the mean of the two recipe-level absolute errors. Take the device average **after** the absolute value. Report separate device paths and the average switched path D→L, L→D. Never treat devices as independent participants.
2. Report average observed differences and predicted differences for all six policies. Decompose the reported prediction into half the sum of reported and exchanged differences (a history term) and half their difference (the model's controlled change with meal input). This is an exact algebraic identity, including for nonlinear networks. Report the mean and sign of this change. Compare its magnitude with the reference midpoint method. A post-meal sensor history is downstream of eating. This calculation cannot identify an intervention effect.
3. For the main comparison repeat with both glucose channels hidden from 0 to +30 and with both hidden from −15 to +30. The latter removes any nominal interpolation from the meal window. Also remove **both pulse and glucose** from −15 onward in a separate check. Use the original scored cases in each, with identical other inputs. Report coverage of the nominal 90% interval for individual reported forecasts by device, and mean full widths, averaging episodes within person and recipe before pooling. Do not assign a distribution to the difference from the marginal widths.
4. Report the secondary B and C comparisons, order of the earliest included starts, case counts, people improving, and leave-one-person-out ranges. Paired 95% percentile intervals for mean changes use 10,000 draws of people with replacement (NumPy default generator, seed 60831, restarted for each comparison in sorted person order). Suppress a comparison below ten people, including the primary if needed. Use no multiplicity adjustments. The model was chosen after examining other datasets, and these data informed earlier hypotheses. Treat all effects as exploratory.
5. If input support, timing or numerical checks fail, document the issue without substituting another primary endpoint. Preserve null and unfavorable results. In particular, the amount may help even if replay is poorly calibrated. Check against Hold and both the error on individual breakfasts and their difference.

The four recipes differ in total energy. They were given in a nearly fixed sequence. Even perfect prediction of the measured difference would not establish a response to changing one nutrient under otherwise identical conditions. Evidence of such an effect requires independent variation of order and doses and measurements of timing and adherence.
