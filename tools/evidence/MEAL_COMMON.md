# When does a personal adjustment carry over to another meal?

[Plan before fitting](https://github.com/yj-yu/human-worldmodel/blob/3b32e272bed1f0c97952c8de2437b835c7e8eb76/tools/evidence/MEAL_COMMON_PROTOCOL.md) · [Results](meal_common_results.json) · [Browser estimator](../../src/human_worldmodel/studio3d/assets/hwm_meal_common.js) · [Reproduction](#reproduce)

**The shared adjustment hurt the primary forecast.** We learned two weights from a study of seven foods. We used four earlier breakfast responses per person to predict their glucose changes after different, later lunches measured on another sensor. Adding the shared adjustment increased mean absolute error (MAE) from **25.04 to 30.81 mg/dL**. Only 3 of 21 people improved. Yet the same learned coefficient helped when predicting repeated breakfasts relative to a simpler recipe-specific update. The comparisons answer different questions.

![Single-meal error increased when transferring a personal adjustment from breakfasts to lunches. The error decreased relative to a recipe-specific update for repeated breakfasts. Changes with a nutrient-only model varied by site.](meal_common.svg)

## What the model learns

A memory of past actions may help with the **level** of future responses and still supply little information about the **difference** between possible actions. This follow-up to [the two-device analysis](DUAL_CGM.md) deliberately splits those two uses of history. All estimates are changes in interstitial glucose from a meal-specific baseline. Every vector element refers to the same elapsed time after a meal.

1. Set the prior `m` of each recipe to the average of other people's first exposures, averaging over both sensors per person. Use a single sensor to supply a person's actual history. For each earlier meal, store the residual `r = measured − m`. The common state `u` is the mean of these residuals across foods.
2. For a new food with a known site reference, predict `m + a u`. For a repeat, use `m + a u + b (r − u)`. Every food uses the same state. The result for A is independent of whether the next question compares A to B, C or both. Missing history means a return to `m`.
3. Learn `a` on [Wu's plain foods](MEAL_REPEATS.md) by hiding both members of each eligible pair and predicting their label-2 residuals from the remaining label-1 responses. Learn `b` on differences from the same study. A ridge penalty of 25 (mg/dL)² and equal participant weights give **a = 0.5584, b = 0.2296**. There were 36 contributors for the shared fit. The Wu labels identify repetitions and do not establish chronology.
4. Freeze the two numbers. Site recipe averages still require data from other people. Test participants never contribute to their own site averages. Holding `b` fixed, changing `a` leaves differences between two repeats unchanged. A common update for two new foods cancels completely. The implementation checks these identities numerically.

This is a conditional prediction benchmark. The coefficient is a transfer rule fitted under squared loss. We score absolute error. There is no physiological or causal interpretation of the fitted fraction.

## The primary test

We used CGMacros 1.0.0, already analyzed here, and the [prespecified meal and timing filters](MEAL_COMMON_PROTOCOL.md#chronological-transfer). Of 45 files, two lacked a consumption column. There were 415 lunches in the remainder, 405 of which matched the ten specified nutrient tuples. Each tuple occurred at most once per person. We lost 113 without explicit 100% consumption, 15 with insufficient run-in, 28 with another logged intake, five with irregular timing and four with missing sensor values. We retained **240 meals** for site references with 6 to 30 people per recipe before excluding the test person. A nutrient tuple is a proxy for a recipe.

We found 31 people with four usable first breakfasts and 91 eligible lunches at least 12 h after the last of those starts. Of these people, 27 supplied at least two later lunches. Omitting prior development participants from the test set yielded **21 people, 72 lunches and 93 pairs**. Other people's eligible meals could still supply site reference curves. The primary forecaster used no second breakfasts, later glucose measurements or individual laboratory information. Prior development membership was reconstructed locally solely for exclusion.

We score changes every 15 min up to 120 min from the median at −15, −10 and −5 min. Dexcom history is evaluated on Libre and vice versa. We average errors over the two directions, times and meals within each person, then equally across people. The release includes interpolated readings. Neither device supplies a reference blood assay.

| Lunch forecast | Meal MAE | Difference MAE |
|---|---:|---:|
| Always predict zero | 29.60 | 36.20 |
| Site recipe mean | **25.04** | 31.25 |
| Breakfast average, no site reference | 47.19 | 36.20 |
| Add 55.84% of the shared offset | 30.81 | 31.25 |
| Add the full offset | 40.74 | 31.25 |
| Add 22.96% of the offset | 26.26 | 31.25 |
| Fit a gain from the four breakfasts | 27.90 | 30.93 |
| Retain 16.77% of that gain | 25.08 | 30.69 |
| Add 55.84% from another person's history | 30.24 | 31.25 |

All errors are in mg/dL. The difference task gives each eligible pair equal weight within person. For the last line we average each recipient's errors over alternative donors. Donors contribute to the site averages. Own minus other was +0.57 (−3.47 to +4.83). An error on a new food can reflect poor calibration of the recipe mean, context, heterogeneous responses or measurement noise.

### Robustness

| Common minus site mean | People | MAE change | 95% interval | Improved |
|---|---:|---:|---:|---:|
| **Switch sensors** | **21** | **+5.78** | **+1.95 to +9.55** | **3** |
| Same sensor | 21 | +4.25 | +0.59 to +7.91 | 5 |
| Earlier baseline at −30, −25, −20 min | 21 | +6.86 | +2.55 to +10.96 | 4 |
| Keep previous development recipients | 27 | +5.04 | +1.98 to +8.17 | 6 |
| Remove prior development people from site means too | 21 | +5.91 | +2.53 to +9.10 | 3 |

For Dexcom history scored on Libre, MAE rose from 24.17 to 30.68. For Libre history scored on Dexcom it rose from 25.90 to 30.95. Omitting each source file in turn and refitting the site means gave primary changes from **+4.87 to +6.95**. Intervals throughout are descriptive 2.5th to 97.5th percentiles of 10,000 resamples of people with predictions fixed. They condition on observed menus and shared reference fits. There is no multiple-comparison adjustment.

## What happened with the same menu?

All 27 people with four complete repeat breakfasts and the required gap contributed. All methods had the same four earlier responses available. We use the [original three contrasts against A](DUAL_CGM.md), so A contributes once per pair to the single-meal score. There are 108 distinct later breakfasts in 81 comparisons.

| Earlier breakfast rule | Meal, same | Meal, switched | Difference, same | Difference, switched |
|---|---:|---:|---:|---:|
| Site mean | 39.19 | 39.19 | 30.55 | 30.55 |
| Copy | 24.83 | 29.24 | 36.39 | 37.54 |
| Retain 22.96% for each recipe | 33.20 | 33.85 | 30.27 | 30.71 |
| Shared only | 27.00 | 28.73 | 30.55 | 30.55 |
| Separate shared and recipe terms | 26.61 | 28.54 | 30.27 | 30.71 |

Separating the shared term reduced meal error relative to retaining 22.96% of each recipe residual by **5.31 mg/dL** (3.31 to 7.58, 22/27 improved) across sensors and 6.59 (4.69 to 8.82, 24/27) on the same sensor. The corresponding differences are identical by construction. Against shared only, the switched meal change was −0.19 (−0.76 to +0.37). Repeats and lunches use different participants, references and endpoints. The sign reversal is descriptive. It does not identify a cause such as circadian rhythm or novelty.

## No recipe reference

A different question arises when the only reference is the [nutrient model trained on seven foods](FOOD_TRANSFER.md). Use all three earlier meals, then predict meals four and five at 60 and 120 min as in the [history study](MEAL_MEMORY.md). No recipe matching occurs here. The shared correction uses the first three residuals from a person's recording. Separate recordings are averaged within person.

| MAE in mg/dL | Brno meal | Brno difference | Duke meal | Duke difference |
|---|---:|---:|---:|---:|
| Zero | 18.11 | 19.73 | 21.44 | 24.56 |
| Average earlier change | 18.57 | 19.73 | 20.72 | 24.56 |
| Nutrient prior | 29.15 | 25.84 | 21.08 | 27.43 |
| Shared update | 20.66 | 25.84 | 18.31 | 27.43 |
| Fit one scale | 17.39 | 20.18 | 17.05 | 24.63 |
| Adapt nutrient coefficients | 17.12 | 20.10 | 16.74 | 24.29 |

Compared with the unadapted nutrient prior, the shared update changed meal MAE by −8.49 (−11.51 to −5.63) at Brno, 51 participants and 56 recordings, and −2.77 (−6.02 to +0.20) at Duke, nine participants. Both sites had simpler or alternative models with smaller meal errors. Neither difference changed. Menus, environments, baselines, times, methods and populations differ. These evaluations cannot determine whether the common signal is personal physiology, calibration error or another factor.

**Decision for the world model.** Keep the common estimator available for experiments. A personal shift is unreliable as a default for unfamiliar meals. Future models should be tested separately on familiar and unseen foods, with repeated randomized order, sensor context and the same alternatives. A useful predictor of internal transport or urine composition requires dedicated measurements.

## Reproduce

Use Python 3.12, NumPy 2.5.5, pandas 3.1.2, SciPy 1.18.1 and Node 24. Obtain `WU` and `CGMACROS` as in [the dual-sensor analysis](DUAL_CGM.md#reproduce). Obtain `BRNO` and `DUKE` as the two data directories in [the history analysis](MEAL_MEMORY.md#reproduce). Keep the original files outside the checkout.

```sh
python tools/evidence/meal_common_study.py "$WU" "$CGMACROS" "$BRNO" "$DUKE" --check
python -m pytest tests/test_meal_common.py
```

Use `--write` to rebuild the [summary](meal_common_results.json) and figure. The [numerical check](meal_common_verify.py) compares unrounded Python forecasts with the browser estimator on 430 CGMacros curves per baseline, 112 Brno and 18 Duke curves. The local JS subprocess receives historical changes, references and forecasts in memory, without identifiers or future outcomes. Counts include forecasts for all eligible histories even when there are too few later observations for the outcome analysis.

**Sources and use.** [Wu et al.](https://doi.org/10.1038/s41591-025-03719-2), Stanford. Gutierrez-Osuna, Kerr, Mortazavi and Das, [CGMacros v1.0.0](https://doi.org/10.13026/3z8q-x658), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Šaclová et al., [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Cho et al., [BIG IDEAs v1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). [PhysioNet](https://doi.org/10.1161/01.CIR.101.23.e215). Noncommercial research. We aligned meals, subtracted baselines, fitted and transferred rules and calculated aggregates. Original terms apply to source and adapted material. No participant records or CGMacros reference curves are distributed.
