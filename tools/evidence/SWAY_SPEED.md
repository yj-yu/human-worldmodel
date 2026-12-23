# What transfers from a minute of standing?

A minute of eyes-open head motion gave better point estimates of mean head speed in another task than a fixed population value in two small samples. A single ratio of geometric means was also competitive. **The result supports using an initial observation to estimate absolute speed. It does not establish that we can infer an individual's specific sensitivity to closing their eyes or changing the surface.**

## Where the evidence comes from

- [Original motion study and source details](SWAY.md). [PDS v1](https://doi.org/10.6084/m9.figshare.4525082.v1) by Dos Santos, Fukuchi, Fukuchi and Duarte (2017), CC0. [TU Delft v1.1](https://doi.org/10.34894/rawehm) by Leeuwis, van Aerts, Seth and Forbes (2026), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We transformed and summarised marker paths for a separate prediction question.
- [Question and primary comparisons](SWAY_SPEED_PROTOCOL.md) at [dca268d](https://github.com/yj-yu/human-worldmodel/commit/dca268d), [fit](sway_speed_fit.json) and [code](sway_speed.py) at [467ba71](https://github.com/yj-yu/human-worldmodel/commit/467ba71).
- [Primary results](sway_speed.json) and [post-hoc questions](SWAY_SPEED_SENSITIVITY.md) at [fd5b92d](https://github.com/yj-yu/human-worldmodel/commit/fd5b92d). [Follow-up code](sway_speed_sensitivity.py) at [1c9eca7](https://github.com/yj-yu/human-worldmodel/commit/1c9eca7) and [results](sway_speed_sensitivity.json).

These are retrospective analyses on two previously studied datasets. Aggregate PDS speeds were known when the new question was chosen. The Delft observations had already contributed to the 250 ms study. Task order was randomised in PDS. An input recording can occur after a target recording in the original experiment. We test prediction across tasks without claiming prospective ordering or a causal effect. Timing and filtering limitations in the earlier studies still apply.

## One observation and three estimates

For each participant, x is mean horizontal speed of the head-marker centroid in the first eyes-open minute on firm ground, in mm/s. This uses 1,199 successive displacements of non-overlapping 50 ms averages. Never join disjoint intervals. For each target condition, y uses all eligible pairs in all its repetitions. We used 38 training participants with at least one valid recording for every condition. The standard deviation of ln(x) was 0.219. Its median on the original scale was 6.55 mm/s. We fitted ln(y) = a + b ln(x), separately per condition, with natural logs relative to 1 mm/s. We exponentiated the fitted log values without a bias correction. They estimate the conditional geometric mean.

| Task | Intercept a | Slope b | Ratio, slope fixed to one |
| --- | ---: | ---: | ---: |
| CR · eyes closed, firm | 0.411570 | 0.846655 | 1.137437 |
| OF · eyes open, foam | 0.732974 | 0.995042 | 2.062316 |
| CF · eyes closed, foam | 1.344719 | 0.853402 | 2.928144 |

The fixed population forecast is the geometric mean training target. The ratio is the geometric mean of training y/x, with one vote per person. Persistence carries x forward unchanged. The designated PDS comparison was CF, with the other two conditions secondary. The Delft evaluation used only the PDS CR coefficients. All 13 people had an eligible first V minute and usable NV records. We used 15,587 V and 149,969 NV steps, including 25 NV recordings.

## Prediction error

Each cell gives root mean squared log error followed by mean absolute error in mm/s. Columns use the same people and records within each row.

| Target | People | Population | Regression | Ratio | Persistence |
| --- | ---: | ---: | ---: | ---: | ---: |
| PDS CR | 10 | 0.234 / 1.54 | 0.162 / 1.03 | 0.161 / 1.02 | 0.222 / 1.50 |
| PDS OF | 10 | 0.246 / 2.73 | 0.190 / 2.14 | 0.190 / 2.15 | 0.781 / 7.60 |
| **PDS CF** | **10** | **0.295 / 4.85** | **0.228 / 3.37** | **0.225 / 3.13** | **1.167 / 14.51** |
| **Delft NV** | **13** | **0.502 / 4.14** | **0.232 / 1.79** | **0.213 / 1.53** | **0.305 / 2.40** |

The specified endpoint was the mean difference in **squared** log error (regression minus population). A negative change favours regression. Percentile intervals resample participants 20,000 times with seed 3626. They omit training uncertainty.

| Target | Mean difference | 95% interval | Improved | Regression minus ratio, 95% interval |
| --- | ---: | ---: | ---: | ---: |
| PDS CR | −0.02854 | [−0.06365, +0.00245] | 7/10 | [−0.00481, +0.00556] |
| PDS OF | −0.02466 | [−0.05346, −0.00370] | 7/10 | [−0.00019, +0.00013] |
| PDS CF | −0.03492 | [−0.06455, −0.00711] | 7/10 | [−0.00305, +0.00512] |
| Delft NV | −0.19861 | [−0.34783, −0.07189] | 10/13 | [−0.00030, +0.01916] |

The regression reduced mean squared log error by 40.1% for CF and 78.7% for NV relative to a constant. The change versus a learned ratio was small and uncertain. The two labs tested different changes in task.

## Whose movement was measured?

We asked this follow-up **after** seeing the primary analysis. Gains here have the opposite sign to error differences. We separated the benefit of moving the prediction mean toward the target mean from the benefit of matching a variable forecast to each person. The latter equals twice the covariance of the forecast and target minus the variance of the forecast, all in log units. Its comparator uses the test group's mean forecast, a descriptive reference unavailable for one new subject.

| Designated test | Total gain | From mean shift | Remaining gain, 95% interval | Pearson r | Adjusted p |
| --- | ---: | ---: | ---: | ---: | ---: |
| PDS CF | 0.03492 | 0.00206 | 0.03286 [0.00457, 0.05594] | 0.654 | 0.04092 |
| Delft NV | 0.19861 | 0.12844 | 0.07017 [0.00784, 0.12916] | 0.848 | 0.00044 |

A shift in the average accounted for 5.9% of the PDS gain and 64.7% of the Delft gain. A two-sided test compared absolute centred cross-products with 199,999 reassignments of the target values. We used a plus-one correction and Holm adjustment over these two associations only. The tests address pairing, not superiority over the ratio model.

**A different minute mattered.** Using the first minute from a second open-eye recording increased CF regression RMS log error from 0.228 to 0.254. In the 11 Delft participants with two valid open-eye trials it increased from 0.217 to 0.347. The mean squared log differences against the population estimate were still negative, but the second-input intervals extended above zero for CF (−0.063 to +0.018) and Delft (−0.363 to +0.089). The second tests reuse the targets. Neither the sharpness of the fitted slope nor the benefit of a particular minute is established.

## Reproduction

Start with the [four-condition cache](SWAY.md#reproduce-all-four-conditions) and the [Delft preferred trials](SWAY.md#reproduce-the-delft-check). No additional data downloads are needed.

```sh
python tools/evidence/sway_speed.py ../pds --fit --check
python tools/evidence/sway_speed.py ../pds --delft ../delft --check
python tools/evidence/sway_speed_sensitivity.py ../pds ../delft --check
python -m pytest -q tests/test_sway_speed.py
```

The apartment is a demonstration with a synthetic character. This analysis does not estimate an individual user's fall risk, identify an illness or measure centre of pressure. A new study should use different participants, prospective timing, a fixed reference protocol and multiple independent observations before deployment in any personal assessment.

## From group frequencies to a synthetic person

The [apartment](https://yj-yu.github.io/human-worldmodel/#world/home) accepts `Baseline head speed 8 mm/s, stand on foam with eyes closed`. Select **Speed** in the Q view to compare the fitted slope with the ratio. A sampled profile combines the fitted slopes with a single correlated draw. The first observation is a parameter here. No camera or sensor reads the user's motion.

The [export script](sway_profiles.py) recomputes the frozen models, estimates the three-task residual covariance as EᵀE / (38 − 2) and stores its Cholesky factor. For a new draw we sample a log-normal baseline from the empirical log mean and standard deviation, round to tenths and reject values outside the UI limits of 4–11 mm/s. Three further standard normal variates multiplied by the factor give correlated offsets on the log scale. Moving the slider keeps the offsets and oscillator phases fixed. The same 32-bit seed recreates both generators. [Exported statistics](sway_profiles.json) contain no marker records.

The model sets a target speed for each spectrum. To choose a gain without reading the future animation, we sum the covariance of one 50 ms head increment over the quantised modes. For each oscillator with cosine and sine amplitude vectors a and b, the contribution is (aaᵀ + bbᵀ) × (1 − E[cos(ω × 0.05)]), averaging over the uniform frequency offset within ±0.45 bins. A zero-mean Gaussian approximation to that step gives its mean length by radial integration and 256 uniformly spaced directions. The nominal speeds before scaling are 6.695, 7.524, 15.096 and 20.576 mm/s for OR, CR, OF and CF. Multiply all six coordinates in a task by target / nominal before applying the existing excursion limits. The two position forecasts keep their original coefficients. A summary across the generated minute measures the realised speed independently.

We replayed seeds 3626 through 3753 with the [browser code](../../src/human_worldmodel/studio3d/assets/hwm_home_sway.js). The table compares 5th–95th percentiles of head speed (mm/s) and the mean absolute difference between realised and target speeds. The limited column counts time points where any position was bounded, out of 153,600 per task. [Full descriptive results](sway_profile_score.json).

| Task | Original 128 | Sampled 128 | Held-out 10 | Mean absolute difference | Limited |
| --- | ---: | ---: | ---: | ---: | ---: |
| OR | 6.27–7.17 | 4.44–9.37 | 5.24–8.30 | 0.210 | 8 |
| CR | 7.04–8.01 | 5.06–11.13 | 5.93–11.04 | 0.242 | 0 |
| OF | 14.20–16.02 | 8.13–23.81 | 10.43–20.86 | 0.435 | 2,195 |
| CF | 19.30–21.89 | 12.24–32.06 | 13.27–31.08 | 0.656 | 4,192 |

The held-out participant means average multiple trials. Each synthetic estimate uses one minute. These spreads were already known at the time of development, so this is a descriptive check. Sampling broadened every distribution and sometimes overestimated the spread. A shared gain also assumes pelvic and shoulder motion scale like head motion. We have not verified that assumption or tested whether the synthetic residual covariance generalises.

```sh
python tools/evidence/sway_profiles.py ../pds --check
python tools/evidence/sway_profile_score.py --check
node tests/home_sway.cjs
```
