# When does a meal forecast miss activity?

[Protocol fixed before this analysis](https://github.com/yj-yu/human-worldmodel/blob/436d6b1bd57ce2198e654300a583542ca008fae6/tools/evidence/PULSE_WIDTH_PROTOCOL.md) · [Try the two experiments](../../docs/44-trajectory-updates.md) · [Original trajectory model](CONDITION.md) · [All results](pulse_width_results.json) · [Pooled fits](pulse_width_fits.json)

A rise in heart rate before the forecast can signal that a fixed-width interval is too narrow. **The hard case was activity first logged after the forecast.** For these meals in Brno, the original model underestimated pulse by an average of 33.85 bpm. After the width adjustment, just 48.6% of the measured values were in the nominal 90% interval. All misses in that subgroup were above the upper limit. No information from the activity subgroups entered the primary predictor.

![Pulse coverage for four activity timings and the score contrast](pulse_width.svg)

## The question

We asked at 30 minutes after a logged meal how much uncertainty to attach to pulse at minute 60. We reused two previously analyzed public releases. The [prior analysis](CONDITION.md) found that coverage fell to 63.8% for Brno meals followed by any logged activity in the first hour. That analysis combined activity already under way and activity still to come. We fixed the new methods and comparisons before separating those times. **This is exploratory follow-up on reused data.** We have no new prospective sample.

- [Saclova et al., BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Brno provided 3,074 meal bins from 56 people.
- [Cho et al., BIG IDEAs Lab v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). Duke provided 392 bins from 14 people. No Duke participant entered training. This release did not supply movement or sleep logs for the analysis.
- The [same clock and eligibility rules](DOSE_PROTOCOL.md) apply throughout, including the requirement for paired readings at 30, 60 and 120 minutes. The index meal and nutritional amount were assumed known at the start of the five-minute bin, together with prior information. We hid later meals and all activity and sleep from meal time onward. A separate **recorded** policy had access to diary entries through the target. It represents a matching plan in hindsight.

### Primary result

The 90% interval score adds the width of the interval to 20 times the distance of a miss beyond its nearest end. Smaller is better. Both the pulse-scaled and constant methods took exactly the same predicted centers and starting widths from the [previous model](CONDITION.md). Both estimated a multiplier with the same loss. The **constant** multiplier could depend on the training split and target. Only the **pulse-scaled** multiplier used pulse history from each test case.

| +60 pulse, current meal only | Constant score | Pulse-scaled score | Paired difference [95% interval], bpm | People improving | Width, before → after | Coverage, before → after |
|---|---:|---:|---:|---:|---:|---:|
| Brno | 70.11 | 66.82 | **−3.29 [−5.50, −1.44]** | 35/56 | 49.72 → 48.25 | 92.9 → 93.4% |
| Duke | 60.71 | 59.11 | −1.60 [−3.23, +0.12] | 10/14 | 50.81 → 48.95 | 96.2 → 96.4% |

The result was stronger in Brno. The Duke interval includes zero. Compared to the original, unadjusted Gaussian intervals, the score differences were −2.91 [−5.23, −0.96] and −0.65 [−2.16, +0.94]. Under the recorded policy the primary contrast was −0.92 [−2.09, +0.21] in Brno and −0.63 [−1.34, +0.12] at Duke.

The primary estimate is an average of within-person averages. All intervals for paired differences resample people 10,000 times with fixed fits. They omit training uncertainty and dependence introduced by overlapping training folds. These intervals are distinct from the 90% model intervals for individual sensor readings. Subgroups and other targets are exploratory without multiplicity correction.

## A difference hidden by overall coverage

We marked any nonzero logged activity fraction, including “other” and excluding sleep, separately for the first and second 30 minutes. The second half was hidden at prediction time under the index policy. No log does not establish rest. Some people contributed to multiple strata, and the separately weighted percentages cannot be pooled by counting bins.

| Activity logged | Bins | People | Signed error¹ | Original coverage | Pulse-scaled coverage | Pulse-scaled width | Pulse-scaled coverage with diary |
|---|---:|---:|---:|---:|---:|---:|---:|
| Neither half | 2,819 | 56 | +1.40 | 95.4% | 95.2% | 46.51 | 92.5% |
| First half only | 27 | 17 | +9.58 | 80.9% | 94.1% | 66.80 | 94.1% |
| Both halves | 129 | 39 | −5.84 | 75.5% | 91.8% | 74.25 | 89.0% |
| Second half only | 99 | 40 | **−33.85** | **43.6%** | **48.6%** | 56.26 | 76.5% |

¹ Prediction minus observation, bpm, current meal only. Widths in bpm. Scaling does not change this error. The last column uses the recorded policy for both the original forecast and calibration.

Of the 129 bins with activity in both halves, 126 had activity in both five-minute bins adjacent to the update. Among these, adjusted coverage was 91.8% with mean width 74.09 bpm. This need not have been one continuous event. The other three bins represented three people, below the reporting threshold.

For second-half activity only, the adjusted interval score changed by −10.67 [−27.77, +5.81] against the original. Supplying the recorded diary instead changed the **original** pulse MAE from 35.31 to 15.77 bpm, a difference of −19.54 [−27.35, −11.77]. Original coverage increased by 27.0 percentage points [9.8, 43.5]. The recorded policy changed *all* later diary inputs, including food, and used its own learned error law. The comparison cannot isolate the causal contribution of a workout. It does motivate testing how soon a model can detect a change of activity.

## What does one later reading buy?

This comparison used the original error law and widths. After conditioning on available readings through minute 30, we revealed just the five-minute bin ending at minute 45. Bins ending at 35 and 40 were still hidden. The pair request used either available sensor. Pulse was present in 3,066 of 3,074 Brno bins and 391 of 392 Duke bins. Both were present in 3,043 and 390, respectively.

| +60, current meal only | Pulse MAE, bpm | Pulse interval score | Glucose MAE, mg/dL | Glucose interval score |
|---|---:|---:|---:|---:|
| Brno, through +30 | 10.07 | 69.73 | 16.17 | 98.27 |
| Brno, add +45 pulse | 8.42 | 59.68 | 16.02 | 97.59 |
| Brno, add +45 pair | 8.42 | 59.68 | 12.03 | 74.15 |
| Duke, through +30 | 8.97 | 59.76 | 19.39 | 120.86 |
| Duke, add +45 pulse | 8.42 | 56.41 | 19.38 | 122.08 |
| Duke, add +45 pair | 8.44 | 56.43 | 12.51 | 75.19 |

The extra pulse alone changed pulse MAE by −1.65 [−1.92, −1.37] in Brno and −0.55 [−1.13, +0.03] at Duke. In the Brno group with activity only after the cutoff, the same change was −8.01 [−11.88, −4.58]. Yet pulse coverage there was still only 45.6% after this extra reading. The time to target had halved, and a new activity could still begin after +45. The gain cannot be attributed to sampling frequency alone. Earlier pulse information did little to replace a new glucose observation.

## A failure to transfer between sensors

Against its own constant comparator, pulse scaling **increased** the 60-minute glucose interval score in Brno by 1.17 [0.24, 2.32] mg/dL and at Duke by 1.54 [0.33, 2.70]. At 120 minutes the pulse score contrast was −1.18 [−2.55, −0.06] bpm in Brno and +0.75 [−0.17, +1.66] at Duke. The result for the primary pulse target does not justify applying pulse scaling across the body or over every horizon.

For Brno +60 pulse the scores using glucose features alone and both sensors were 70.15 and 66.89. Omitting one pulse feature at a time gave 66.57 without the signed change, 66.42 without its absolute value, 66.92 without the largest step and 67.26 without the original prediction error. With a matching diary, adding planned movement to both sensors gave 55.82 in Brno and 54.39 at Duke, where movement inputs were zero at application. The [full table](pulse_width_results.json) includes both sensors at both horizons and the omitted-feature checks. We did not choose a new model from these tests.

## Fitting, audit and reproduction

[Scale optimizer](pulse_width_model.py) · [Data flow](pulse_width_fit.py) · [Paired scoring](pulse_width_score.py) · [Independent checks](pulse_width_check.py)

Each of seven Brno splits used a GRU trained with 40 people, eight distinct calibration people and eight others for evaluation. For each of the calibration people we learned the error law from the other seven before computing the held person's standardized absolute errors. The eight people's inner predictions supplied labels for scale training. The test center and original width used the law fitted with all eight. At Duke we pooled each Brno person's inner predictions exactly once and used the full-data GRU. This changes the underlying GRU fit from those used for inner prediction.

The four features were pulse change since the meal bin started, its absolute value, maximum absolute step between adjacent observed values, and observation minus initial forecast at +30. Changes used the last pre-meal pair and the available readings through +30. Each feature was divided by 15 bpm and bounded at ±4. The glucose features used 20 mg/dL. A missing step did not supply a zero-valued sensor. If no adjacent pair was present, the largest observed step was set to zero.

For each endpoint, let `f` be these features, `r` be absolute error divided by the existing conditional standard deviation, `q = b + f β` and `w` be weights giving each person the same total weight. The multiplier on the original half-width was `exp(q)`. We minimized

```text
sum w (q + 0.5 r² exp(−2q)) + 0.10 ||β||² .
```

Given `β`, the optimal intercept is `0.5 log(sum w r² exp(−2 f β))`. This also gives the intercept-only reference when `β = 0`. Substitution yields a convex slope objective whose Hessian is twice a weighted feature covariance plus 0.20 times the identity. The primary solver used these derivatives and a line search. The [second implementation](pulse_width_check.py) built features independently, reconstructed calibration targets in physical units with scalar updates in reverse order, then solved the full score equations numerically. Across all Brno folds the two calculations of pulse width differed by less than 0.000001 bpm. The original model estimates and intervals were reproduced before each new comparison.

Use the [same verified data and checkpoints](DOSE.md#reproduction) outside the checkout. We used Python 3.12, NumPy 2.5.5, SciPy 1.18.1 and the original CPU PyTorch environment. The release contains population coefficients and aggregate scores only.

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python tools/evidence/pulse_width_study.py "$work/brno" "$work/duke" "$work/folds" --check
python tools/evidence/pulse_width_figure.py --check
python -m pytest -q tests/test_pulse_width.py
```

Use `--write` to regenerate the two JSON files and omit `--check` to redraw the figure. The score checks distinguish unknown activity from an empty log, ensure the four subgroups partition the bins and change unobserved future readings without changing any estimate issued before those readings. No sensor range here establishes safety, a diagnosis or personal treatment guidance.
