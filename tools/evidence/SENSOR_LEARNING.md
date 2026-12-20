# Can knowing a meal’s composition improve the next glucose forecast?

[한국어 연구 노트](../../docs/19-sensor-forecast.md) · [Locked protocol](SENSOR_PROTOCOL.md) · [Fit and internal scores](sensor_fit.json) · [All external results](sensor_external.json) · [Plot source](sensor_figure.py)

**The small internal gain reversed on external data.** In 58 people with 652 eligible meals in Brno, adding a nutrient-dependent term to a learned sensor predictor increased participant-weighted mean absolute error (MAE) by **0.78 mg/dL** (paired bootstrap 95% interval +0.07 to +1.54). Only 24 of 58 people had lower mean error. The point estimate is smaller than the 1 mg/dL reporting convention fixed in [673be4d](https://github.com/yj-yu/human-worldmodel/commit/673be4d). That convention has no clinical interpretation. A simple physical model with one sensor update performed better on this cohort. We retain the learned filter as an experimental comparator.

![The incremental value of meal composition in development and external testing. The direction of the difference varies with the quantity of carbohydrate.](sensor_transfer.svg)

## Design

Measure change from the median pre-meal sensor value. Give two models the same start time, same observed changes through **30 minutes after onset**, same response basis, same initial covariance and exactly the same gains at each observed time. Only one uses the nutrient-dependent component of the existing simulator. Each filter updates a distribution over seven response coefficients. At a given observation time, a projection onto the response basis gives the expected sensor change. Between observations, time advances without any hidden target values. All weights were frozen at [3586cbd](https://github.com/yj-yu/human-worldmodel/commit/3586cbd).

The outcomes are changes in glucose at 60 and 120 minutes **from meal onset**. The corresponding forecast lengths from the cutoff are 30 and 90 minutes. Absolute errors are averaged over horizons, then meals and people. All methods use identical eligible meals. The earlier [Duke test](MEAL_LEARNING.md) assessed different methods. Duke is now development data and cannot serve as fresh evidence.

* Development includes 29 Stanford participants (120 standardized breakfasts) and 14 Duke participants (150 isolated logged meals). Internal estimates for the new filters hold every episode of one person out, refit on all others and repeat. Adding composition reduced internal MAE by 0.71 mg/dL [−1.31, −0.22]. This small difference does not establish performance at a new site.
* Brno has 65 records for 60 participants. Two records lacked a required file. The paired records contained 4,218 logged meals and 176,539 sensor rows. Sequentially excluded 3,455 nearby meals, 25 without required recording span, 44 failing composition checks, 18 without baseline, 18 missing an endpoint and 6 lacking the early readings. Repeated records stay with their participant. The 652 remaining meals constitute 15.5% of the logged groups. This selection favors isolated meals and cannot represent all-day use.
* All external series passed the predeclared mmol/L check. The Brno column headers have no unit label. We used 18.0182 mg/dL per mmol/L. The logs have no separate fiber field. The input uses zero fiber, without assuming that people ate none. Dietary carbohydrate definitions can differ by country.
* The simultaneous sensor and venous evaluation used a different cohort, device, meal, measurement schedule and baseline definition. It is secondary. The study-specific data stay outside the repository. Details and links are in [the protocol](SENSOR_PROTOCOL.md).

## Brno external scores

MAE in mg/dL of change. A and C denote the reference and previously fitted physical equations. The simple update adds the latest sensor residual to the forecast with exponential decay over 45 minutes. Signed bias means predicted minus observed change. Values in the machine-readable report retain four decimals. Differences are calculated before rounding.

| Predictor | 60 min | 120 min | Both | Bias |
|---|---:|---:|---:|---:|
| No change from baseline | 21.48 | 15.62 | 18.55 | −9.86 |
| Hold latest sensor | 20.36 | 20.75 | 20.55 | +8.74 |
| Recent trend | 53.14 | 137.06 | 95.10 | +48.81 |
| Damped trend | 30.66 | 36.00 | 33.33 | +17.81 |
| A | 22.11 | 14.84 | 18.48 | +8.90 |
| A + latest residual | 21.27 | 14.35 | **17.81** | +9.47 |
| C | 28.51 | 15.23 | 21.87 | +14.28 |
| C + latest residual | 26.34 | 14.62 | 20.48 | +13.49 |
| Learned timing, no update | 24.36 | 15.73 | 20.04 | +12.13 |
| Learned action, no update | 28.03 | 15.45 | 21.74 | +14.83 |
| Learned timing, through 15 min | 28.14 | 17.98 | 23.06 | +15.85 |
| Learned action, through 15 min | 32.23 | 17.93 | 25.08 | +18.50 |
| Learned timing, through 30 min | 24.76 | 16.85 | **20.80** | +12.71 |
| Learned action, through 30 min | 26.55 | 16.62 | **21.58** | +13.62 |

At 60 min the nutrient term increased MAE by 1.80 [0.68, 2.99]. At 120 min the difference was −0.23 [−0.72, +0.27]. Weighting meals equally instead of participants changed the combined difference to +1.02. Moving **all** logged meals ten minutes earlier, then repeating eligibility and scoring, yielded 657 meals in 58 people and a combined difference of +0.35 [−0.30, +1.02]. The sign persisted but the interval included zero. These sensitivity results use different samples and have no role in model selection.

The learned action predictor had 3.77 [2.83, 4.75] more MAE than A with the recent residual, and 1.03 [−0.54, +2.56] more than holding the last reading. The per-horizon 90% bands calibrated on internal out-of-person residuals covered **80.2% and 95.6%** of Brno target readings, with mean full widths of **83.49 and 100.61 mg/dL**. Overall coverage masks undercoverage at 60 min and wide intervals. The bands do not establish clinical reliability.

### Where did the direction change?

These ranges were specified before scoring. Each row averages over people with at least one eligible meal in that range. People overlap across rows.

| Recorded carbohydrate | People | Meals | Action minus timing MAE | Paired 95% interval |
|---|---:|---:|---:|---:|
| Below 40 g | 53 | 246 | −2.53 | −3.24 to −1.81 |
| 40 through 80 g | 46 | 239 | +1.25 | +0.85 to +1.64 |
| Over 80 g | 49 | 167 | +4.75 | +3.37 to +6.06 |

The direction differs by portion size. The large-meal difference was concentrated at 60 min (+8.56 mg/dL). The study does not establish a threshold or identify a cause. Plausible explanations include a shifted response scale in the active cohort, timing errors, missing information on food composition or activities, and overconfident modeling of absorption at larger intakes. A gate tuned to these three rows would use the external outcomes to design a new predictor. We did not introduce one.

## Identical forecasts against two modalities

[Jin et al.](https://doi.org/10.1038/s41430-026-01727-0) set time zero at **completion** of a fixed breakfast. Use source minute −15 for modeled onset in the primary alignment. The baseline is a pre-breakfast sensor median. For the plasma endpoint only, subtract its own pre-breakfast blood sample. Of 30 participant sheets, 2 lacked a required baseline, 1 lacked sufficient early data and 6 lacked at least one matched outcome. The 21 complete pairs yield these descriptive MAEs.

| Predictor | Sensor at 60 | Sensor at 120 | Sensor mean | Plasma at 60 | Plasma at 120 | Plasma mean |
|---|---:|---:|---:|---:|---:|---:|
| A + latest residual | 25.34 | 17.93 | 21.64 | 32.12 | 17.12 | 24.62 |
| Learned timing, through 30 | 22.91 | 16.95 | 19.93 | 46.39 | 20.37 | 33.38 |
| Learned action, no update | 20.38 | 15.78 | 18.08 | 48.98 | 18.58 | 33.78 |
| Learned action, through 30 | 24.12 | 17.23 | 20.67 | 54.47 | 20.10 | 37.28 |

The mean absolute discrepancy of the **measured changes themselves** was 35.51 mg/dL. It includes timing, baseline, compartment, device and sampling differences. No prediction algorithm enters this number. Sensor-to-plasma conversion cannot be inferred from it.

Updating the learned action model changed sensor MAE by +2.59 [−0.71, +6.23] and plasma MAE by +3.50 [−0.79, +7.74]. The paired difference in changes was +0.91 [−3.60, +4.81]. That interval includes zero. Using meal completion as the alternative origin with 20 complete pairs, the gap was +6.92 [+2.97, +11.55]. Both the eligible sample and the measured times changed. The data cannot distinguish their effects. The cohort of healthy young women with one standardized meal does not identify the effect of varying food composition.

## Reproduction

Use a private work directory outside the checkout. Node 24 and Python 3.12 were used. Versions below describe the recorded run. Obtain the original sources under the [terms and credits in the protocol](SENSOR_PROTOCOL.md). The last evaluation includes the Loughborough release for **noncommercial research only**. Omit the external and audit steps to reproduce the learned model without those data.

```sh
work=$(mktemp -d)
python -m venv "$work/env"
. "$work/env/bin/activate"
python -m pip install numpy==2.5.5 openpyxl==3.1.5 pandas==3.1.2 pytest
export OPENBLAS_NUM_THREADS=1
curl -fL https://ndownloader.figshare.com/files/12486680 -o "$work/hall.tsv"
python tools/evidence/meal_external.py "$work/duke" --download --check
python tools/evidence/sensor_train.py "$work/hall.tsv" "$work/duke" --check
python -m pytest -q tests/test_meal_sensor.py
python tools/evidence/sensor_external.py "$work/evaluation" --download --check
python tools/evidence/sensor_audit.py "$work/evaluation"
python tools/evidence/sensor_figure.py --check
```

The historical solver digest stays pinned at [673be4d](https://github.com/yj-yu/human-worldmodel/commit/673be4d). The wind-enabled and subsequent running versions each have an explicit digest. To compare either with the historical version in a checkout containing that commit, run `python tools/evidence/sensor_replay.py "$work/hall.tsv" "$work/duke" "$work/evaluation"`. Both trajectories for each input matched bit for bit across all 121 minutes in development (270 meals), Brno (652 and 657 under the two alignments), and Loughborough (21 and 20). These are overlapping evaluations, not five independent cohorts. The check does not admit future code automatically.

Omit `--download` when verified local files are available. Omitting `--check` rebuilds a given aggregate artifact. An altered weight file will fail the frozen external scorer. To try another architecture use a distinct output file, report both studies as known benchmarks and reserve another cohort for confirmation.

* [Filter and fitting](sensor_model.py), [sampling and errors](sensor_study.py), [training](sensor_train.py), [release validation](sensor_sources.py) and [external evaluation](sensor_external.py).
* [Second calculation](sensor_audit.py) reads both evaluation releases with pandas and uses joint Gaussian conditioning of the entire prefix. It reaches the same analysis counts and MAEs for both learned filters and A with the last residual. It shares the browser equations and frozen weights. It is a computational cross-check, without independent researchers or a new sample.
* [Tests](../../tests/test_meal_sensor.py) replace hidden outcomes, another meal from the same person, future inputs and the reference blood measurements. They check individual timing rules, tied timestamps, unit scales, weighting, numerical equivalence and pre-update forecasts.
* Aggregate results reflect paired resampling of test people with fixed weights. Internal folds share training participants. Confidence intervals do not include training variability. Coverage bands are empirical, per horizon and potentially miscalibrated after transfer. We make no diagnostic or treatment recommendation.

### Credits

Development coefficients and internal metrics derive from [Hall et al. 2018](https://doi.org/10.1371/journal.pbio.2005143), Stanford standardized breakfast data, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and Cho, Kim, Bent & Dunn, [BIG IDEAs Lab Glycemic Variability and Wearable Device Data 1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). External aggregates use Šaclová et al., [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and Jin, Thackray, King, Deighton, Stensel and Davies, [paired CGM and VPG data](https://doi.org/10.17028/rd.lboro.23814873.v1), Loughborough University, 2023, [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Derived changes, scores, comparisons and graphics are ours. No endorsement is implied. Raw study data and per-person fitted values are excluded.

## Browser and session interface

`python tools/evidence/sensor_browser.py --check` checks the browser weights against the frozen development and external reports. Only development parameters, credits and development and Brno aggregates enter the browser package. See [the session example](../../docs/18-interventions.md#한-식사에-관측을-추가해서-예측하기). `node tests/world_sensor.cjs` checks branch isolation, rejection of malformed inputs, calibration conditions and exports with hidden outcomes. The Python test compares numerical forecasts at irregular times with the JS implementation. The two languages also agreed to less than 1e−9 mg/dL for the three estimators and available band radii across the external analyses at both time origins.
