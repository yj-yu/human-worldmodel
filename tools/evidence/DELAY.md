# Does a two-hour sensor forecast benefit from delayed meal features?

[Analysis plan fixed at 0542ab9](https://github.com/yj-yu/human-worldmodel/blob/0542ab907527401a303dc9198c1ee7fa9fcea76f/tools/evidence/DELAY_PROTOCOL.md) · [Aggregate tables](delay_results.json) · [Browser weights](delay_fit.json) · [Training roadmap](../../docs/17-action-world-model.md)

**The delayed model did not improve the primary result.** In 422 Duke windows from 14 people with a recorded meal in the first 30 minutes, mean absolute glucose error was 15.96 mg/dL with added meal features and 15.94 with the [original model](ROLLOUT.md). The paired change was +0.016 mg/dL [−0.222, +0.271]. Seven people improved. Leaving each person out in turn gave a range of −0.049 to +0.084. Neither equivalence nor a meaningful gain is established. We retain the original forecast and make the new model available for experiments.

![Paired changes in absolute glucose error. Shifting diary timestamps gives opposite signs in the two sources.](delay.svg)

## What the model learns

A model that receives meals only at their onset can already remember them. We asked whether an explicit memory of **unfinished intake and previous meals** helps that model predict a new glucose and pulse trajectory. The GRU receives two hours of observations and events. At the origin its entire state can be copied. Each copy receives a sequence of five-minute action bins for the next two hours. Any future readings, including intermediate ones, stay hidden.

* **Original** has 22 inputs, including standardized paired levels, observation ages, masks, clock, meal, movement and sleep.
* **Delayed** adds twelve channels. The four inputs are a meal indicator and the available recorded grams of carbohydrate, fat and protein after the original scaling, clipping and masking. Each drives a fixed 46-minute eating pulse and three unit-peak filters at 20, 50 and 105 minutes. The state starts at rest two hours before the origin. Previous inputs continue even when all future actions are hidden. Overlapping responses sum. [Minute-by-minute updates](../../src/human_worldmodel/studio3d/assets/hwm_delay.js) and [batched training](delay_model.py) compute the same features. These dimensionless channels have no mass, absorption or organ labels.
* **Instant** instead supplies three copies of each masked input divided by √3. It has the same parameter count as Delayed and lower effective input rank.
* Both augmented models use the original seeded weights with twelve extra columns initially zero. We learn all weights with the same 16 epochs, participant-balanced sampling, random policies, masks, loss and optimizer. Each model averages two 32-state GRUs. Features enter after masking. Predictions never replace missing measurements.

Brno training and grouped testing use 56 people, 60 recordings and 22,006 origins. Testing for each person excludes all of their recordings and the next fold from training. We also train on all of Brno and apply the resulting models unchanged to 3,795 Duke origins from 15 people. Duke has neither activity nor sleep logs available in this analysis. The meal subset leaves 14 people. We average absolute errors at 30, 60 and 120 minutes, then over origins for each person, then over people. Brackets give 95% percentile limits from 10,000 paired resamples of people with predictions fixed. Repeated windows overlap. Datasets have been used in earlier work. The plan is exploratory and was committed before the new fits, without external registration.

## Origins with a meal in [0, 30) minutes

All quantities are participant-balanced MAEs. Glucose uses mg/dL and pulse uses bpm. F discloses available logs in the bin when they occurred. T masks future nutrient amounts. H hides all future logs. A disclosed diary is a retrospective approximation to a plan. This selection of windows also relies on knowing a meal will occur.

| Forecast | Brno glucose | Duke glucose | Brno pulse | Duke pulse |
|---|---:|---:|---:|---:|
| Repeat final reading | 19.99 | 18.26 | 13.71 | 11.36 |
| Direct ridge F | 15.71 | 16.71 | 10.73 | 9.30 |
| Original F | 15.00 | 15.94 | 10.10 | 8.90 |
| Instant F | 14.98 | 15.81 | 10.16 | 8.96 |
| Delayed F | 14.98 | 15.96 | 10.13 | 8.90 |
| Delayed T | 15.45 | 16.41 | 10.09 | 8.85 |
| Delayed H | 16.18 | 16.87 | 11.45 | 9.01 |
| Delayed F, meals 15 min later | 15.33 | 15.52 | 10.27 | 8.91 |
| Delayed F, twelve channels suppressed | 17.08 | 17.84 | 10.23 | 9.04 |

Brno contributes 2,781 meal origins. Delayed minus Original glucose error was −0.029 [−0.146, +0.097] there. In Duke the estimated change was +0.040 for seed 1701 and +0.103 for seed 2903 before averaging the predictions. Delayed minus Instant was +0.147 [−0.053, +0.376] in Duke. Suppressing the new features after training increased glucose error, including in Duke. Removing an input from a fitted system can create unfamiliar states. That result says little about the value of adding it to an independently trained system.

| Glucose MAE at meal origins | Brno 30 | Brno 60 | Brno 120 | Duke 30 | Duke 60 | Duke 120 |
|---|---:|---:|---:|---:|---:|---:|
| Repeat final reading | 18.31 | 23.13 | 18.53 | 12.06 | 22.98 | 19.73 |
| Original F | 14.55 | 16.93 | 13.54 | 13.61 | 18.84 | 15.37 |
| Instant F | 14.52 | 16.89 | 13.54 | 13.56 | 18.66 | 15.21 |
| Delayed F | 14.45 | 16.92 | 13.56 | 13.03 | 19.43 | 15.40 |
| Delayed H | 15.37 | 19.01 | 14.16 | 12.85 | 21.62 | 16.14 |

**When did the meal start?** Moving all future meal entries 15 minutes later changed Delayed glucose error by +0.353 [+0.203, +0.498] mg/dL in Brno and −0.436 [−0.739, −0.153] in Duke. The direction matches [the earlier all-window comparison](ROLLOUT.md). A shifted entry can cross an endpoint or leave the window. Diary conventions, meal duration, accompanying activity, sensor dynamics and population differ. The two signs do not identify a physiological delay. Lock a separate test with equal event exposure and independent timestamps before estimating a timing adjustment.

## Where did the delayed features matter?

| Set | People | Origins | Original / Delayed glucose | Change [95% limits] | Original / Delayed pulse |
|---|---:|---:|---:|---:|---:|
| Brno, all | 56 | 22,006 | 10.93 / 10.93 | +0.003 [−0.031, +0.038] | 8.14 / 8.16 |
| Duke, all | 15 | 3,795 | 12.07 / 12.15 | +0.078 [−0.016, +0.184] | 8.33 / 8.33 |
| Brno, no start in first 30 min | 56 | 19,225 | 10.35 / 10.36 | +0.008 [−0.019, +0.036] | 7.85 / 7.88 |
| Duke, no start in first 30 min | 15 | 3,373 | 11.67 / 11.76 | +0.091 [+0.002, +0.197] | 8.22 / 8.23 |
| Brno, recent meal only | 56 | 1,453 | 13.87 / 13.85 | −0.018 [−0.156, +0.130] | 10.14 / 10.19 |
| Duke, recent meal only | 14 | 253 | 17.17 / 17.62 | +0.454 [+0.210, +0.680] | 9.23 / 9.18 |

Recent meal only means at least one meal during the final 30 minutes of history and no further meal in the two-hour forecast. Only three of 14 Duke participants improved in that subset. These overlapping descriptive tests supply a reason for caution about transfer. They do not yield independent confirmations.

## Can we separate history from the next meal?

Take the next eligible meal origin in the same recording, allowing at least 120 minutes between starts. Reject too-close neighbors without skipping forward. For each endpoint the recorded target is the second change from its own last reading, minus the first change from its own last reading. Origins can belong to two pairs. We evaluate the same model four times for each pair. Feeding future meal sequence j to history i gives change `P(i,j)`. The history includes its own ongoing meal signals. Local clock, movement and sleep stay with i. Only future meal inputs and their availability flags switch.

| Prediction of that difference, glucose MAE | Brno, 56 people and 1,728 pairs | Duke, 14 people and 284 pairs |
|---|---:|---:|
| Always zero | 27.27 | 24.69 |
| Original, each actual sequence | 20.54 | 22.80 |
| Instant, each actual sequence | 20.57 | 22.51 |
| Delayed, each actual sequence | 20.53 | 22.62 |
| Delayed, interchanged sequences | 24.33 | 25.22 |
| Delayed, mean effect of switching meals within a history | 25.97 | 24.11 |

The actual comparison is `P(2,2) − P(1,1)`. Interchanging meals gives `P(2,1) − P(1,2)`. In Duke, actual minus interchanged MAE was −2.60 [−4.07, −0.94] mg/dL, with lower error in 12 of 14 participants. The mean within-history change is half the difference of those predictions. It changes one input family at a time. Its Duke MAE relative to zero was −0.58 [−1.30, +0.22]. The recorded target also contains history, time and activity differences. Predictions at the two actual histories can exploit those differences.

A second question is whether switching the same two meal sequences produces the same **direction** from both histories. We compare the signs of `P(1,2) − P(1,1)` and `P(2,2) − P(2,1)` after averaging the three endpoints. In the delayed model the two predicted glucose changes had opposite signs in 8.7% of pairs in Brno and 12.4% in Duke, weighting each person equally. For pulse the corresponding rates were 32.8% and 27.7%. The pulse errors for Delayed in Duke were 12.85 bpm with recorded meals and 12.95 bpm with exchanged meals. The observational records never show both meals from exactly the same state. A change of sign demonstrates model dependence on context. It cannot validate an individual treatment effect or justify choosing a meal.

## Reproduction

Follow the [original installation and data instructions](ROLLOUT.md#reproduce-the-calculations) through the Brno fits and the Duke data check. Set the same `work` directory and single-thread environment. Keep source files and fold checkpoints outside the checkout. Use Python 3.12, NumPy 2.5.5, CPU PyTorch 2.12.1 and Node 24. The `--check` path compares the full fit and public aggregates to the release. Each run needs a new private output directory.

```sh
python tools/evidence/delay_train.py "$work/brno" "$work/folds" "$work/delay" --jobs 3 --check
python tools/evidence/delay_study.py "$work/brno" "$work/duke" "$work/folds" "$work/delay" --check
python tools/evidence/delay_assets.py --check
python tools/evidence/delay_verify.py "$work/duke"
python -m pytest tests/test_sensor_rollout.py tests/test_delay_model.py
```

Two CPU runs took 287 and 295 seconds for the delayed and instant fits. All 16 JSON files matched byte for byte. A fresh run of the original fit matched all eight reference files. Recomputed summaries and the figure matched. Different CPU libraries can produce rounding differences. Only the all-Brno delayed model ships with these results. Its SHA-256 is `3138bcefeb021172a9b1196683051df9844db75e3418079ba3138be483d061a5`.

The verification tool uses observed histories, crossed schedules and active historical pulses. Some histories appear in multiple checks. Across 1,502 input windows, five policies and 24 forecast steps (180,240 glucose/pulse pairs), maximum absolute browser discrepancies were 0.000016 against PyTorch and 0.000003 against NumPy, rounded up. The largest feature discrepancy was below 0.0000006. Removing all future sensor labels left inputs unchanged. Splitting each JavaScript continuation after nine bins, serializing and restoring it reproduced the full trajectory and state exactly. These checks concern implementation fidelity. The MAEs above describe prediction performance.

Brno training uses Šaclová et al., [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Duke testing uses Cho, Kim, Bent and Dunn, [BIG IDEAs Lab v1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). Both are from [PhysioNet](https://doi.org/10.1161/01.CIR.101.23.e215). We aligned times, aggregated sensor readings, constructed masked inputs and response filters, trained recurrent predictors on Brno and summarized prediction errors. No individual records or trajectories are included.
