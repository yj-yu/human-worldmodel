# Repeat responses when the reference reading also changes

[Plan c36f252](https://github.com/yj-yu/human-worldmodel/blob/c36f252a3f6a61695f2bab879f935f314690064f/tools/evidence/REPEAT_CHANGE_PROTOCOL.md) · [Local trainer da7363a](https://github.com/yj-yu/human-worldmodel/blob/da7363abbcf4e63f062cab36b45344766ee6b123/src/human_worldmodel/learning/repeat_training.py) · [Full report](repeat_change.json) · [Earlier comparisons](PASSAGE_DEVICES.md) · [Training tutorial](../../docs/64-repeat.md)

**The ranking of the two trained approaches changed across studies.** In CGMacros the difference between separate predictions was worse than directly fitting the difference. In Hall its mean squared error was numerically lower than the direct predictor’s. Neither dataset gave a clear advantage of direct fitting over the simpler forecast of zero difference. The intervals are wide. We make no claim of equivalence.

## A second release and an alternative outcome

Use Hall et al. [S6 Data](https://doi.org/10.1371/journal.pbio.2005143.s015) on three breakfasts, with total carbohydrate, fat and protein from [S5 Table](https://doi.org/10.1371/journal.pbio.2005143.s009). We have previously analyzed [entire prior episodes](MEAL_REPEATS.md) and [simulated breakfasts](README.md). This is an exploratory extension with prespecified contrasts after those earlier studies. It reuses each study separately. It does not test deployment of CGMacros parameters in Hall.

The released Hall windows run from 30 minutes before the meal to 150 minutes after. We align the earliest timestamp to −30, take the median of finite readings in 40–400 mg/dL at each exact timestamp and never fill a gap. Of 176 labelled breakfast groups from 30 participants, 26 lacked the required span, nine more lacked an early reading and 14 more lacked a target reading. The retained 127 occasions formed 84 occupied person-food cells in 30 participants. There were 43 cells with both repetition labels in 24 people. None shared timestamps between repetitions. These counts differ from the earlier study with other grid and coverage rules.

Fit the same small ridge regressions at each of six times, with no participant or food identifier as input. Use logged nutrient amounts, glucose at +15, its rise from −5 and its change since +10 as specified in the plan. Include all other qualifying occasions in the training set **except** any with the same person or food as the tested cell. Only two distinct foods can remain in a Hall training fold. Forecast at +30 and measure change from +15 to +35, +40, …, +60. For the paired target take repetition 2 minus repetition 1. Both prefixes are known. We use the replication label for orientation only. The training example count is never the number of independent subjects.

In CGMacros use the [previous paired sensor windows](PASSAGE_DEVICES_PROTOCOL.md). Input and outcome are measured on opposite devices in the primary comparison. The Hall data use a single stream. The populations, alignment, foods, measurement pipeline and direction of observation differ. We cannot attribute the disagreement to any one factor.

| Dataset and reference | Pair RMSE zero | Subtract two forecasts | Direct fit | Direct minus zero MSE [95% interval] | People improved |
|---|---:|---:|---:|---:|---:|
| Hall +15 | 22.29 | 20.00 | 20.81 | −63.82 [−199.62, 86.36] | 16/24 |
| CGMacros +15 | 28.62 | 32.23 | 27.89 | −41.46 [−170.84, 67.74] | 16/34 |
| Hall +35 | 16.12 | 15.69 | 16.31 | +6.14 [−42.41, 55.65] | 14/24 |
| CGMacros +35 | 22.72 | 23.69 | 21.86 | −38.56 [−129.34, 37.74] | 16/34 |

RMSE in mg/dL, MSE differences in (mg/dL)². The +15 comparison in Hall is primary for this follow-up. Direct minus separate MSE there was +32.98 [−73.30, 135.95], with nine participants improving. Removing any one test person left the direct minus zero estimate between −112.19 and −35.86. This is compatible with the wider resampling interval crossing zero. In CGMacros, direct minus separate was −260.62 [−546.02, −31.85]. We do not test a between-study interaction. The earlier estimates used another resampling seed.

### Why use +35 as a control?

For each visit let the outcome at t be `g(t) − g(15)`. The term `g(15)` is also a predictor on the same device. A model could learn how measurement error in this shared value affects the target. Freeze all predictions and subtract the forecast at +35 from each later forecast. The corresponding target is now `g(t) − g(35)` at +40, +45, …, +60. No observed +35 value is supplied to the prediction. The entire target falls after issue. This change cancels the shared +15 measurement, but it also removes genuine early response. Comparing absolute scores between the two target definitions cannot quantify measurement error.

On the new outcome in CGMacros, direct minus zero was +24.33 for Dexcom input and Libre scoring, and −101.46 going the other way. With +15 as reference these contrasts were +26.88 and −109.80. Device direction remained important. The nominal 15-minute guard before issue still cannot guarantee real-time availability of the interpolated values.

### Matched single visits

| Dataset and reference | Nutrients RMSE | Joint RMSE | Joint minus nutrients MSE | Matched visit MSE change | Pair mean component | Quarter difference component |
|---|---:|---:|---:|---:|---:|---:|
| Hall +15 | 24.75 | 24.10 | −31.56 | −10.57 | +13.63 | −24.20 |
| CGMacros +15 | 42.01 | 37.02 | −394.18 | −393.56 | −448.35 | +54.79 |
| Hall +35 | 16.83 | 16.44 | −12.86 | +40.46 | +43.94 | −3.48 |
| CGMacros +35 | 24.28 | 22.47 | −84.50 | −78.66 | −89.90 | +11.24 |

The first three numerical columns score all eligible visits. The last three retain only paired visits. We checked the decomposition separately at every endpoint. In Hall, the difference component for +15 favored joint prediction on average. Its interval [−48.54, 0.07] included zero. The reversal in the earlier CGMacros study is not a universal property of the estimator.

Errors average over horizons and sensor directions where applicable, then visits or pairs per participant, then participants equally. Intervals use 10,000 paired resamples of people with forecasts held fixed, seed 38171. They omit refitting, dependence across folds, choice of analyses and selection of meals. Repeated comparisons, complete-case selection, three or four compositions and the absence of a randomized intervention restrict interpretation.

## Reproduce

Use Python 3.12, NumPy 2.5.5, SciPy 1.18.1 and the unopened CGMacros archive [as before](PASSAGE_DEVICES.md#reproduce). Set `HALL` to the S6 tab-separated file. Keep both files outside the repository. The script checks both digests, tests the shifted-response fits with a second implementation based on augmented least squares, and verifies all original CGMacros predictions of the shared methods against the earlier implementation to within 10⁻⁹ mg/dL.

```sh
export PYTHONPATH=src OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python tools/evidence/repeat_change.py "$HALL" "$CGMACROS" --check
python -m pytest -q tests/test_repeat_training.py tests/test_repeat_change.py tests/test_prefix_devices.py
```

The [interactive repeat trainer](https://yj-yu.github.io/human-worldmodel/#world/repeats) begins with 144 synthetic meals. For an optional local implementation check with Node.js, run the following command in the same environment.

```sh
python tools/evidence/repeat_parity.py "$HALL" "$CGMACROS"
```

It fits the Hall visits (127) and each of the two CGMacros channels (264 visits per channel) separately in Python and the demo's JavaScript module. This checks same-sensor training only. The cross-device evaluation above uses separate streams for scoring. Maximum absolute discrepancies across the three runs were below 6 × 10⁻¹⁴ for coefficients, 1.5 × 10⁻¹³ for held-out error summaries and 4 × 10⁻¹³ mg/dL for forecasts on a fixed synthetic input after exchanging models. This check tests numerical agreement. It says nothing about accuracy for a new person.

Hall H, Perelman D, Breschi A et al. [Glucotypes reveal new patterns of glucose dysregulation](https://doi.org/10.1371/journal.pbio.2005143), PLOS Biology 2018, S5 Table and S6 Data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Gutierrez-Osuna R, Kerr D, Mortazavi B, Das A. [CGMacros 1.0.0](https://doi.org/10.13026/3z8q-x658), PhysioNet, used under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) for noncommercial methods research. We selected windows and computed new aggregate scores. Adaptations retain the applicable data terms. Neither dataset contributes participant records or fitted coefficients to the local repeat training example.
