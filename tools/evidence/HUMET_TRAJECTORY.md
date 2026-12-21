# Better trajectories can still leave a poor lunch comparison

[Study plan before the new fits](https://github.com/yj-yu/human-worldmodel/blob/f2d882830691595f8bda0678fc517fb9dad2171a/tools/evidence/HUMET_TRAJECTORY_PROTOCOL.md) · [Data and first study](HUMET.md) · [Training](humet_trajectory.py) · [Evaluation](humet_trajectory_study.py) · [Aggregate results](humet_trajectory_results.json)

A model trained on its own repeated predictions had lower plasma glucose error for **each lunch separately** in the same 15 held-out people. Error in the difference between those lunches changed by +0.09 mg/dL. When we replaced the first forecast with actual lab readings, the next prediction of that difference got worse. These results concern this model and this small, previously inspected cohort.

## What changed

Use the HuMet protocol described by [Krug et al.](https://doi.org/10.1096/fj.11-198093) and [Weinisch et al.](https://doi.org/10.1016/j.celrep.2024.114416). Young men followed a fixed sequence. Each received the same prescribed liquid lunch twice. Lunch A followed a formula breakfast after an extended fast. Lunch B followed a morning glucose challenge. Visit order, breakfast and prior fasting history are confounded.

For each person we trained on the other 14 and calculated separate four-hour forecasts from A and B. Each model predicts plasma glucose, insulin and lactate together. The inputs, regularization, affine transition and evaluation clocks are identical. Both forecasts start from measured noon levels with the previous action traces and the summary of two morning blood draws. Both feed their own predictions back after noon. Only training differs.

- **Hourly** training uses the measured previous value to predict each next measurement.
- **Trajectory** training starts each of six episodes from its initial measurement. All subsequent inputs within that episode come from the predictions and decaying traces. We differentiate through the entire sequence. Both losses include each of the same 20 future time points per person once, plus a unit penalty on all slopes in standardized units.

## Held-person results

| Mean absolute error | Glucose (mg/dL) | Insulin (µU/mL) | Lactate (mg/dL) |
|---|---:|---:|---:|
| A, hourly | 13.413 | 14.256 | 3.221 |
| A, trajectory | 12.134 | 12.369 | 2.860 |
| B, hourly | 8.879 | 10.324 | 2.621 |
| B, trajectory | 8.767 | 10.418 | 2.396 |
| B − A, hourly | 15.226 | 14.063 | 3.711 |
| B − A, trajectory | 15.319 | 15.009 | 3.426 |
| Predict zero difference | 13.990 | 13.640 | 3.953 |
| Other 14 people's mean B − A by hour | 13.712 | 11.953 | 3.758 |

**Primary estimate.** For each person take the mean of the four absolute errors in B − A glucose. The average paired change with trajectory training was **+0.092 mg/dL**. Eight people improved and seven worsened. The 2.5 and 97.5 percentiles in 10,000 person resamples were −1.453 and +1.936 with predictions held fixed. Removing one more person and refitting all folds gave changes between −0.295 and +0.498. These checks describe sensitivity within overlapping training sets. Removing the morning measurement summary and refitting both models gave a change of +0.711. Retaining negative values made no difference to the primary estimate.

| Hours after lunch | Measured mean B − A | Hourly mean | Trajectory mean | Hourly bias | Trajectory bias | Hourly MAE | Trajectory MAE |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | −7.34 | −4.33 | −4.17 | +3.01 | +3.17 | 20.71 | 22.83 |
| 2 | +1.51 | −2.79 | −0.25 | −4.30 | −1.76 | 14.33 | 12.97 |
| 3 | +12.13 | −1.84 | −0.74 | −13.97 | −12.86 | 17.34 | 16.79 |
| 4 | +3.02 | −1.23 | −0.83 | −4.25 | −3.85 | 8.53 | 8.69 |

Bias is prediction minus observation. All units in this table are mg/dL. B exceeded A at three hours in 13 of 15 people. Hourly training predicted that direction in three, trajectory training in five. Of eight people with a negative measured difference at one hour and a positive one at three hours, the models identified zero and one respectively. The latter model also predicted that reversal for two others. We knew of the observed reversal before designing this experiment.

### How both visits can improve without a better comparison

Here is an accounting identity applied **after** seeing the scores. Let eA and eB be the two signed errors for a given person and hour. The absolute error of the difference obeys

```text
|eB − eA| = |eA| + |eB| − 2 min(|eA|, |eB|) 1{eA eB > 0}.
```

| Mean value in mg/dL | Sum of glucose errors | Canceled by subtraction | Error of the difference |
|---|---:|---:|---:|
| Hourly | 22.291 | 7.065 | 15.226 |
| Trajectory | 20.902 | 5.583 | 15.319 |
| Change | −1.390 | −1.482 | +0.092 |

The two errors had the same sign at 31 of 60 person-hour pairs with hourly training and 28 with trajectory training. Less error canceled in subtraction, offsetting the lower error on the separate visits. The identity describes the predictions and cannot explain the physiology behind them.

There is a structural limit too. Add exactly the same new input to both modeled visits. Because the update is affine, that common input drops out of their difference at this and every subsequent step unless a floor activates. Changing the loss cannot make this model learn that an identical lunch might act differently depending on the morning. We need to vary both the morning state and the lunch to identify such an interaction.

## What if the first actual measurement arrives?

[Subsequent analysis of partial replacement and individual assays](HUMET_UPDATE.md)

Keep the original onset memory and decaying traces. Replace only the three predicted one-hour levels by measured levels and reissue forecasts for hours 2, 3 and 4. Compare the same targets with and without that correction. We supplied measurements from the two respective visits to each separate model.

| B − A error, hours 2 to 4 | Glucose (mg/dL) | Insulin (µU/mL) | Lactate (mg/dL) |
|---|---:|---:|---:|
| Hourly, unchanged | 13.399 | 8.754 | 3.797 |
| Hourly, updated | 13.785 | 9.341 | 4.286 |
| Trajectory, unchanged | 12.815 | 9.114 | 3.528 |
| Trajectory, updated | 15.689 | 10.178 | 5.592 |

Trajectory training gave 12.97 mg/dL at hour 2 without this update and 22.71 with it. Mean signed error shifted from −1.76 to −19.02. Hours 3 and 4 improved slightly. This particular model was trained to continue from its own predictions. An inserted observation can take it into a part of state space it did not encounter at that time in training. It is also possible that the small sample, measurement variability and missing state variables matter. These results give no reason to withhold clinical measurements.

## Generalization and stability

When the target sequence was absent for **every** training person, hourly and trajectory glucose MAEs on A were 15.09 and 14.11. On B they were 10.05 and 9.73. Simply using the other lunch's training mean gave 12.63 and 9.66. We excluded subsequent cycling as well as B when holding B out. The cycling episode in the full experiment starts from the actual post-B value. Its hourly and trajectory errors were 4.76 and 4.55. After a cold exposure they were 5.25 and 6.26. All these comparisons are descriptive.

In the main folds the spectral radius of the state matrix was 0.355–0.592 with hourly training and 0.783–0.890 with trajectory training. Average penalized training loss on complete trajectories declined from 298.33 to 268.92. All 15 main trajectory fits reached the gradient threshold in 37–43 iterations. Two cold-test insulin predictions fell below zero and were floored at evaluation. No lunch forecast required that floor. See the report for all outputs, errors, stability and exclusion checks.

## Reproduction and checks

To avoid passing individual records to a browser, compress the training set by **horizon**. Let Z contain standardized onset inputs and W the transition matrix, with columns for the three outputs. Write the raw standardized h-hour prediction as Z R(h). Then

```text
R(1) = W
R(h+1) = R(h) W_state + D(h) W.
```

W_state contains the current-state rows. D(h) is diagonal with one for the intercept, zeros for the current state and the known h-step decay factors elsewhere. At each horizon only the eligible episodes enter. The squared loss depends on the sums ZᵀZ, ZᵀY(h) and the sum of squares of Y(h). This works because the training recurrence has no clipping. We keep only population sums and aggregate evaluations in the public results.

Start from the hourly ridge weights. Use BFGS with the inverse hourly curvature at initialization and an Armijo backtracking search. Stop at maximum absolute gradient of the half-objective ≤10⁻⁵ or 400 iterations. The objective is nonconvex. The procedure finds a local fit. The script checks the direct rollout loss, directional derivatives, invariance to changes in excluded people and the original hourly scores.

Use the pinned [download and environment instructions](HUMET.md#reproduce) and keep the raw data outside the project. The original run used Python 3.12, NumPy 2.5.5, pandas 3.1.2 and pyreadr 0.5.9.

```sh
OPENBLAS_NUM_THREADS=1 python tools/evidence/humet_trajectory_study.py "$folder" --check
python -m pytest -q tests/test_humet.py tests/test_humet_trajectory.py
```

Omit `--check` to regenerate the aggregate report. External evaluation, counterbalanced orders, multiple repeated visits and a more diverse study population remain necessary. These weights do not model oral dose response, physiological safety, urine chemistry or treatment.
