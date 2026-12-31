# Predicting exercise physiology every 15 seconds

[Plan fixed at 75c44c41](https://github.com/yj-yu/human-worldmodel/blob/75c44c412e6e70da9f96b0b21de3b05b07c26840/tools/evidence/STREAM_PLAN.md) · [Source data](https://doi.org/10.6084/m9.figshare.7473191.v4) · [Windows](rolling_effort_data.py) · [Training](rolling_effort_model.py) · [Scoring](rolling_effort_score.py) · [Results](rolling_effort_results.json) · [Population weights](rolling_effort_fit.json)

**The sensor changes helped forecast oxygen uptake. The alert rule missed all 123 changes.** Adding muscle and movement signals lowered oxygen mean absolute error from 138.39 to 120.33 mL/min, a difference of **−18.06** [−20.96, −15.15]. The difference favored the sensors in all ten held-out people. The same inputs were poor evidence that an activity code had changed within the latest 15 seconds. The measured gain supports updating the forecast when measurements arrive. Automatic changes of the avatar's exercise would be misleading.

## Prediction time

The [previous experiment](EMG_EARLY.md) sampled known change points. Even when the next command was hidden, the moment of transition was supplied and activity codes entered signal selection. Here a clock keeps ticking through exercise. Every recording has a predefined initial offset. Neither the activity track, clock phase, task, session duration, participant ID nor name of the next action is a predictor. This is a new analysis of the same ten people and six activities. The earlier experiment informed the plan.

| Relative to the end of the 15 s sensor window | Available information |
| --- | --- |
| −135 to −15 s | Four 30 s means of oxygen, carbon dioxide, ventilation, breathing rate and heart rate |
| −75 to −15 s | Reference levels of eight bilateral EMG envelopes and four dynamic acceleration magnitudes |
| −15 to 0 s | The same sensors, summarized as bounded log₂ changes against the reference |
| 0 s | Issue two forecasts and score evidence for a change during the last 15 s |
| +45 to +75 s and +75 to +105 s | Two target averages, each revealed only after it ends |

All intervals include the left endpoint and exclude the right. This table uses issue time as zero. The plan and source use the beginning of the final sensor window as zero. No future breath enters the forecast. A real device would also need to handle transport delays.

We used 61 recordings in the [Ingraham, Ferris & Remy archive](https://doi.org/10.1152/japplphysiol.00714.2018), version 4. Among 6,920 candidate windows we excluded 112 with irregular device coverage, 3,283 outside supported exercise codes, eight with incomplete history and two with incomplete outcomes. The 3,515 remaining windows represent 14.65 hours of eligible 15 s opportunities. The 240 s intervals overlap. Every one of the 123 changes between supported codes appeared once in a positive window. A decision about a change came a median 7.50 s after its timestamp (quartiles 3.50 and 10.50 s).

The eligibility rule checks that exercise continues through the end of the target, using future data to select the evaluation set. Results are conditional on this restriction. They cannot establish performance at the start or end of exercise, during rest or with frequent dropout. Requiring regular timing uses measured periods within 0.1% of 1/128 s, allowing for floating point error, and checks both edges. An exact sample count would reject some continuous recordings. The session order sorts the full cache keys before removing file suffixes.

Of 28,120 muscle ratios, 141 used one usable side. None lost both sides. Three per-side changes exceeded ±3 log₂ units before averaging. All 14,060 motion ratios were usable and within range. The [processing description](EMG_EARLY.md) and [archive reader](effort_archive.py) explain the causal envelope. Activity labels are discarded before summarizing any of these channels.

## What helped

Values are mean absolute errors. We averaged the two future intervals and gave equal weight to each held-out person. VO₂ and VCO₂ are in mL/min, ventilation in L/min, respiratory rate in breaths/min and pulse in beats/min. The final column is the oxygen difference from history ridge and its paired 95% interval.

| Method | VO₂ | VCO₂ | Ventilation | Rate | Pulse | VO₂ difference |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Prior two-minute mean | 169.52 | 180.80 | 4.57 | 2.07 | 7.07 | +31.14 [25.47, 36.56] |
| Last half-minute | 133.67 | 138.15 | 3.65 | 2.10 | 5.51 | −4.72 [−8.17, −1.35] |
| History ridge | 138.39 | 131.53 | 3.42 | 1.91 | 5.34 | reference |
| With the earlier sensor window | 127.42 | 123.75 | 3.26 | 1.90 | 5.01 | −10.97 [−13.82, −8.08] |
| With current motion | 130.57 | 126.82 | 3.32 | 1.89 | 5.10 | −7.82 [−11.85, −2.17] |
| With current EMG | 120.54 | 118.54 | 3.15 | 1.88 | 4.82 | −17.85 [−19.88, −15.83] |
| **With both sensors** | **120.33** | **118.61** | **3.16** | **1.88** | **4.80** | **−18.06 [−20.96, −15.15]** |
| Three neural networks | 118.66 | 114.96 | 3.02 | 1.86 | 4.79 | −19.72 [−23.27, −16.56] |

The timing control compares the last 15 s of history against its preceding 45 s. It already reduces error, showing that some of the information survives in older measurements. The EMG-only and combined fits are close. The neural ensemble's numerical advantage over the combined ridge is secondary. The [commanded model](EFFORT.md) handles a different question and remains available.

The combined ridge oxygen errors were 106.14 and 134.51 for the nearer and farther intervals. Overall signed bias was +0.60 mL/min. The forecast floor of 1 affected two oxygen, two CO₂ and two ventilation estimates. Such forecasts should be flagged before animation. No ensemble output hit the floor. See the [full results](rolling_effort_results.json) for signed errors, floors and interval-specific scores for all five signals.

| Timing of a change | Windows | History | With both sensors |
| --- | ---: | ---: | ---: |
| Most recent 15 seconds | 123 | 356.42 | 239.16 |
| Change still ahead | 861 | 178.92 | 182.87 |
| Earlier in the input history | 982 | 170.76 | 122.20 |
| Steady throughout | 1,549 | 78.21 | 74.91 |

The groups follow this order of precedence. They are defined after forecasting. **When the change was still ahead, error increased.** The model has no information about a future instruction. The fixed-clock sensitivity analysis moved every phase by 7.5 s modulo 15 s and reused the original fits. In these 3,515 substantially overlapping windows, oxygen MAE fell from 137.04 to 119.40, a difference of −17.64 [−21.02, −14.08]. The same pattern of worse error before a change persisted.

## Detection and calibration

The detector has a separate objective. It uses absolute log changes, with no oversampling of positives and no threshold search. Its target is an activity-code change during the just-finished interval. The person-balanced frequency was 3.50%. The reference Brier score was 0.033746. The combined detector reached 0.033415, a change of −0.000331 [−0.001494, +0.000752], with six people improving. Log loss fell from 0.15161 to 0.14142. Brier score and log loss summarize probabilities across all intervals, including many negatives.

| Cut | True alerts | False alerts | Misses | Correct negatives | Miss rate | False positive rate | False alerts per eligible hour |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0.50 | 0 | 4 | 123 | 3,388 | 100% | 0.11% | 0.27 |
| 0.10 | 22 | 111 | 101 | 3,281 | 82.05% | 3.28% | 7.58 |

Counts and false alerts per eligible hour are pooled. Miss and false positive rates average the corresponding rates within people. At 0.10, 22 of 133 alerts were correct. At 0.50 on the offset grid two changes were detected, three alerts were false and 121 changes were missed. The shifts may capture movement before or after the protocol timestamp. A change in sensor intensity can also arise without a new activity code.

| Probability band | Windows | People | Events | Mean prediction | Observed frequency |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0–<5% | 3,206 | 10 | 78 | 2.64% | 2.43% |
| 5–<20% | 266 | 10 | 37 | 8.98% | 13.92% |
| 20–100% | 43 | 10 | 8 | 33.90% | 18.58% |

Adjacent bands were combined for the public display when too few people contributed. Percentages use the original person weights. The highest band is small and substantially overconfident. A low score does not establish stable physical effort or safety.

## Reproduce

Use the private [archive preparation](STAIRS.md#reproduce) and the [exercise training environment](EFFORT.md#reproduction-and-limits). CPU training used PyTorch 2.12.1 with float64, 16 hidden units, seeds 6601–6603 and 200 full-batch Adam steps. The linear comparison uses ridge penalty 8. The three logistic fits use a unit penalty on slopes. Each training person's total weight is equal. The model for demonstration was refit on all ten people after evaluation.

```sh
umask 077
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/rolling_effort_score.py "$work/effort" --check
python tools/evidence/rolling_effort_verify.py "$work/effort"
python -m pytest -q tests/test_rolling_effort.py tests/test_early_effort.py tests/test_effort.py
```

The [second calculation](rolling_effort_verify.py) shares the cache and its causal filter. It reconstructs all windows, computes RMS via axis variances, uses log ratios of scalar means, solves augmented least squares and fits signed logistic margins by trust-region optimization. It compares the original gradients, coefficients, probabilities, error tables, calibration, thresholds and intervals. It reuses the neural trainer and checks forward evaluation separately. The two reconstructions agreed on all 7,030 windows and all breath means. The largest absolute difference in a sensor feature was below 7 × 10⁻¹⁵.

The reported intervals resample ten whole participants in 10,000 paired draws with fixed predictions and seed 65901. Overlap of training sets, refitting variability and selection across comparisons are outside the interval calculation. This study has no external cohort. The forecasts estimate transient means during supported laboratory exercise. They cannot diagnose a condition, establish personal physiology or prescribe a safe workload.


## Continuous replays and browser inference

The [replay builder](rolling_effort_assets.py) identifies 16 consecutive eligible origins in the original grid, eight before the origin containing a change and eight beginning with that origin. It groups illustrations by activity pair after forecasts have been made. There are 10 eligible pairs with 54 group memberships. The same person can appear in several groups. Keeping a complete strip for each contributor avoids changing the sample during a replay. Each strip shows a selected change, so it cannot be used to measure alert frequency.

The viewer uses the start of the change window as zero. The first issue time is −105 s, the last +120 s. The last target becomes observable at +225 s. A displayed forecast is the participant-weighted mean of held-out forecasts. Its MAE is the mean of participants' absolute errors, computed before averaging. As a check, identical target intervals reached from different issue times have identical measured means. All exercise labels are for display. The avatar's motion is reconstructed using [separate cadence estimates](EFFORT_TIMING.md).

For the heartbeat and ventilation animation, the most recent forecast whose target covers the current time supplies the rates. Before the first such interval, the last available history bin supplies the rates. Counts integrate these rates to preserve continuous phase. Editing a measurement compares two fresh evaluations of the population fit on the same mean history, with the original and edited inputs. A single edited forecast may override the two future display intervals it covers. The original predictions and their errors remain available. A hypothetical sensor value cannot show the causal effect of changing muscle activity.

```sh
python tools/evidence/rolling_effort_assets.py --replay "$work/effort" --check
python tools/evidence/rolling_effort_browser.py "$work/effort"
node tests/world_effort_clock.cjs
```

The [JavaScript comparison](rolling_effort_browser.py) ran each window on both grids with the corresponding held-person fit and with the deployment model. Across 14,060 evaluations, the largest absolute differences from Python were 9.10 × 10⁻¹³ on 984,200 forecast values and 3.89 × 10⁻¹⁶ on 56,240 change probabilities. This is a numerical replication check. Only the held-person fits contribute to the study's error estimates.
