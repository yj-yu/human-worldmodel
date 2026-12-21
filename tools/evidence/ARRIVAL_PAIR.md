# Knowing the dose and knowing the person

[Illustrated draft](https://yj-yu.github.io/human-worldmodel/research/arrival.html#amounts) · [Recipe protocol](https://github.com/yj-yu/human-worldmodel/blob/284ebce4e5bf0590c0f1ba2da82622db796a0f53/tools/evidence/ARRIVAL_PAIR_PROTOCOL.md) · [Recipe results](arrival_pair_results.json) · [Donor protocol](https://github.com/yj-yu/human-worldmodel/blob/0c221b37a6f4965748b4e90d1c0f79b766a2a292/tools/evidence/ARRIVAL_MATCH_PROTOCOL.md) · [Donor results](arrival_match_results.json) · [한국어](../../docs/54-learning.md)

The [observer](ARRIVAL.md) learned in Brno. We tested it without refitting on other people's breakfasts in a third study. In the primary comparison, supplying the recorded grams instead of the same dose at both meals reduced the error on the **difference** by 3.56 mg/dL. Much of this gain could be obtained by adding a common change. We found **no clear advantage** in matching each change to its own pair of histories. Errors on the **levels** were large and the nominal 90% intervals often missed.

These are exploratory reanalyses. We had already studied [repeats, order and cross-device scores](DUAL_CGM.md) in this dataset. We specified the recipe test before running this model on it and the donor test after seeing the recipe result. Neither was independently registered. All results here concern retrospective forecasts of processed sensor readings.

## What was available

We used the four recorded shakes of [CGMacros](https://doi.org/10.13026/3z8q-x658) with reported completion of 100%. A supplied 66 g carbohydrate, 10.5 g fat and 22 g protein. D lowered the carbohydrate to 24 g. B raised the protein to 66 g and C the fat to 42 g, each relative to A. All four had 0 g fiber. Energy also changed. The timestamp refers to a photograph. First bite and actual reporting delay are unknown.

- Simulate receiving the breakfast at +30 minutes and forecast the median on [55,60). Start afresh at −120. Use one glucose sensor at a time and the same pulse. Retain food reports, hide activity logs and reveal no later starts. The study supplies linearly interpolated minutes for two glucose sensors, nominally sampled every five and fifteen minutes. We withheld glucose from +15 onwards, including during the last 15 minutes before issue. This reduces the risk of a native value at or after issue entering a feature through interpolation. Undocumented gaps or earlier smoothing can defeat this guard.
- Two of 45 files lacked the consumption field. Of 416 breakfasts in the remaining files, 78 had other recipes, 63 lacked confirmed completion, four failed the prefix time-grid check, one included another food log in [−120,+30) and 37 lacked adequate sensors. We issued 233 forecasts per policy and input device, then excluded three incomplete target grids from scoring. The 230 scored episodes came from 33 people. Each comparison contained 32 people with at least one scored episode on each side.
- Average repeated measurements and forecasts per person, recipe and device. Subtract A from the alternative before computing absolute error. For the meal score, take the mean of the two recipe-level absolute errors. In both cases average the two device errors, then give each person equal weight. Use paired participant bootstrap intervals with 10,000 draws and fixed networks. Point estimates and intervals below are in mg/dL unless marked otherwise. Negative changes favor the named first method.

## Does the reported amount improve the difference?

D and A differ by 42 g of carbohydrate. The midpoint reports 45 g on both occasions and retains the other nutrients. Both methods announce a meal at the original photo time and replay the subsequent sensor history. There were 58 A and 54 D occasions in these 32 people. A came first in 29. The observed mean D − A was −36.88, with a negative sign in 28 people after averaging the devices.

| Input | Mean D − A | Difference MAE | Reported minus method [95%] | Meal MAE |
|---|---:|---:|---:|---:|
| Reported | −8.98 | 33.950 | — | 60.325 |
| Midpoint | −2.89 | 37.513 | **−3.563 [−4.941, −2.073]** | 60.283 |
| Exchange A and D | +3.20 | 42.102 | −8.152 [−10.495, −5.585] | 60.249 |
| Omit food | −3.23 | 37.136 | −3.187 [−4.630, −1.689] | 62.787 |
| Insert at issue | −11.74 | 32.629 | +1.321 [+0.499, +2.112] | 57.014 |
| Hold last glucose | −4.58 | 36.405 | −2.456 [−5.481, +0.477] | 47.620 |

Reported beat the midpoint on the difference in 25 of 32 people. Omitting any one person gave a change between −3.879 and −3.439. Switching evaluation sensors gave −4.033 [−5.178, −2.799]. The same-device estimates were −3.256 for Dexcom and −3.870 for Libre. The forecast with the photo time still had higher error than inserting the shake at issue. On meal levels the change against the midpoint was +0.043 [−0.079, +0.183] and against Hold it was **+12.705 [+7.216, +18.864]**.

Nominal 90% intervals for the reported forecasts included just **39.8%** of Dexcom and **47.7%** of Libre targets with mean full widths 73.10 and 72.01. Inclusion and width are averaged within each recipe over individual occasions, then over recipes and people. These intervals do not apply to differences. The guard, beverages, dose, study population, clock and sensors changed together across studies. We cannot ascribe the shortfall to any one of them.

## Would another person's predicted change do as well?

For each input device, let R be the predicted D − A using reported grams and X the prediction when the grams are exchanged. H = (R + X) / 2 holds the part symmetric in that exchange. C = (R − X) / 2 is the part that changes sign. R = H + C even for a nonlinear model. H depends on both histories and can still contain meal information. C is a property of the forecast calculation.

| Prediction on those same outcomes | MAE | Matched minus method [95%] |
|---|---:|---:|
| Matched Hᵢ + Cᵢ | 33.950 | — |
| Hᵢ + Cⱼ, average errors over the other 31 people | 33.807 | **+0.142 [−0.090, +0.418]** |
| Hᵢ + mean of the other 31 changes | 33.802 | +0.147 [−0.088, +0.428] |
| Hᵢ alone | 37.513 | −3.563 [−4.922, −2.062] |

C was negative in all 32 people, mean −6.09, sample SD 1.24, range −7.33 to −2.36 after averaging devices. The mean same-device distance between distinct people's changes was 1.270 [0.765, 1.830]. By the triangle inequality, exchanging the changes can alter mean absolute error by at most that distance. A common shift can help even with little variation to match. An interval overlapping zero cannot establish equivalence.

Donors were held together across devices. We recomputed donors on every resample, excluding **every** copy of the recipient and weighting other identities by multiplicity. No resample had only one unique identity. The bootstrap seeds for the two analyses differ. The following are secondary estimates from the same people. The times in columns two and three give the first hidden minute, relative to the photograph.

| Contrast | Glucose | Pulse | Reported − midpoint [95%] | Matched − donor [95%] |
|---|---:|---:|---:|---:|
| D − A | +15 | +30 | −3.56 [−4.94, −2.07] | +0.14 [−0.09, +0.42] |
| D − A | 0 | +30 | −3.90 [−5.25, −2.43] | +0.01 [−0.20, +0.23] |
| D − A | −15 | +30 | −3.88 [−5.20, −2.46] | +0.03 [−0.17, +0.24] |
| D − A | −15 | −15 | −5.58 [−7.36, −3.66] | +0.03 [−0.40, +0.43] |
| B − A | +15 | +30 | −2.78 [−3.93, −1.52] | −0.04 [−0.52, +0.46] |
| C − A | +15 | +30 | −0.71 [−1.78, +0.38] | +0.14 [−0.20, +0.48] |

On switched sensors the D matched minus donor estimate was +0.110 [−0.071, +0.321]. For the higher-fat C comparison it was unfavorable at +0.463 [+0.125, +0.825]. We made no multiplicity adjustment. The B and C comparisons had 55 and 62 alternative breakfasts respectively. A came first in 30 and 28 people. Every device path and history cut appears in the linked tables of results.

**References that see other outcomes in this study.** For D − A, predicting only the average target of the other people gave 30.047 MAE. Adding their average residual to R gave 28.732, and adding the corresponding residual to H gave 28.296. These estimates use labels from the evaluation site and no label from the recipient. They are calibration diagnostics. The frozen model had no such information.

A meal's postprandial trajectory can already reveal what happened, even if the entry is hidden. Recipe order, day, energy and the time of the photo limit interpretation. None of these tests identifies what would happen to a particular person if we changed the recipe. Repeated meals in balanced random order, measured intake times, independently delayed reports and synchronized native sensor data would help separate those questions.

## Reproduce

Use Python 3.12, the [CPU environment and release model](ARRIVAL.md#reproduction-and-credits) and the unopened `CGMacros_dateshifted365.zip` from [PhysioNet](https://physionet.org/content/cgmacros/1.0.0/). Set `CGMACROS` to its path outside the repository. No fitting, participant files or study photos are required in the checkout.

```bash
python tools/evidence/arrival_pair_study.py "$CGMACROS" --check
python tools/evidence/arrival_pair_check.py "$CGMACROS"
python tools/evidence/arrival_match.py "$CGMACROS" --check
python -m pytest -q tests/test_arrival_pair.py tests/test_arrival_match.py
```

A separate reader and PyTorch calculation recovered the same 233 issues and targets. Maximum discrepancies across 16,776 locations and the same number of radii were 0.00001030 and 0.00000671 respectively. Direct loops checked the point estimates of the donor analysis. Tests include repeated identities, switched devices, suppression, missing and future readings, and the forecast identities.

**Data and terms.** Gutierrez-Osuna R, Kerr D, Mortazavi B and Das A. [CGMacros v1.0.0](https://doi.org/10.13026/3z8q-x658), PhysioNet. [Study description](https://doi.org/10.1038/s41597-025-05851-7) and [Saha's interpolation audit](https://doi.org/10.5281/zenodo.23526695), abstract consulted for the latter. [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) applies to the study and any adaptations. This noncommercial research analysis selected time windows and calculated aggregate errors on processed readings. No records, photos, individual estimates or parameters learned from this dataset are distributed.
