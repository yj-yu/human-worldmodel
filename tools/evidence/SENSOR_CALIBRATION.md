# A personal day of sensor history

[Analysis plan before fitting](https://github.com/yj-yu/human-worldmodel/blob/312d4f85f2023cecd6721779a8780dfac907b00e/tools/evidence/SENSOR_CALIBRATION_PLAN.md) · [Development results](calibration_develop.json) · [Offline checkpoint](../../src/human_worldmodel/studio3d/assets/hwm_calibration_data.js)

## The question

Can summarizing up to 24 hours of previous readings improve a two-hour forecast of five-minute sensor glucose and pulse? Both channels run together. Every forecast starts with an observed pair. No patient identifier, diagnosis, demographic field, future sensor reading or device name enters the model. The two numbers are predictions of sensor outputs. Do not interpret them as laboratory assays, urine glucose, individual treatment effects or medical advice.

## Development in Brno

This is a retrospective secondary analysis of data previously used by the project. We specified the comparison before fitting. We used the first training recipe with no hyperparameter search or epoch selection. Following the [plan](SENSOR_CALIBRATION_PLAN.md), each of seven tests leaves out eight people and an additional eight people for range calibration. All recordings from one person stay together. No future outcome is required at issue. The target is a five-minute median in the bin ending at a given lead. Only forecasts with both targets at that lead contribute to that comparison. Adjacent forecasts overlap.

For the **primary comparison** there are 21,659 issues after the first day, 20,851 observed pairs at 60 minutes and 56 people. Neither model sees a diary. The scaled error is the average of CGM absolute error divided by 20 and pulse absolute error divided by 15, averaged first within each person and then over people. Smaller is better.

| Forecast | CGM MAE, mg/dL | Pulse MAE, bpm | Scaled error |
| --- | ---: | ---: | ---: |
| Last readings | 14.29 | 11.00 | 0.7241 |
| Recent personal mean, up to 24 h | 13.57 | 14.79 | 0.8323 |
| Original two-hour GRU refit | 11.52 | 9.58 | 0.6075 |
| New network limited to two hours | 11.42 | 9.46 | 0.6009 |
| New network with up to one day | 11.06 | 9.34 | 0.5878 |

The new model improves the joint score for 48 of 56 people relative to the GRU. The paired difference is −0.01964 with a descriptive 95% interval of [−0.02497, −0.01469]. Relative to limiting the same new network to two hours, the difference is −0.01304 [−0.01654, −0.00962]. The latter comparison isolates additional historical context. The GRU comparison also changes the training objective, masks and features. Intervals resample whole people 10,000 times with fits fixed. They omit uncertainty from training, dependence across folds and selection of this question.

**Limits within Brno.** On the first day the scaled change at one hour is −0.0020 [−0.0105, +0.0073]. CGM MAE is 13.23 for both models. Given both historical and realized future logs after day one, pulse MAE rises from 8.17 to 8.22 bpm even though joint error falls. A known future schedule here uses recorded behavior. A user-edited schedule is a hypothesis. Accuracy on one does not validate the other.

## Frozen recipe

- Reuse the [paired data loader](rollout_data.py) and [stream eligibility check](stream_data.py). A person needs both latest readings and at least 18 of the last 24 bins per signal. The training set additionally needs complete pairs at 30, 60 and 120 minutes. This yields 22,006 training windows from 24,083 issued windows across 60 recordings. Online replay must also honor delivery times.
- For signal values available in the last 288 bins, shrink the sample mean toward 100 mg/dL or 75 bpm with 24 pseudo-observations. Estimate each variance from squared deviations from its own unshrunk mean plus 24 prior terms at 0.75 times the reference scale (20 or 15). Bound the resulting standard deviation to 0.45–2 times that reference scale. Missing readings have zero weight. Both channels retain separate counts.
- Encode the final 24 bins and then advance 24 steps without observations. Use local clock sine and cosine, masked logs, last level, presence and age, changes over 5 and 15 minutes and flags for the endpoints of each change. An action in a future bin enters only the forecast at its end and later. No recurrent state carries between calls.
- Average two independent 32-unit GRUs trained on CPU with seeds 2069 and 3109, 18 epochs, batch 192, AdamW with learning rate 0.003, weight decay 0.001 and gradient norm limit 1. Sample people uniformly, then windows within people. Sample hidden logs, past only, both and future only with probabilities 0.31, 0.23, 0.34 and 0.12. Mask motion and sleep on 25% of windows and limit history to two hours on 20%.
- Predict the change since the last reading in personal units. Use smooth L1 loss with transition 0.12. Learn two positive distances per channel from detached signed residuals using 0.90 pinball losses on both tails. Use the observed targets per channel across the path with equal total weight per channel and window.
- Scale these asymmetric distances by the weighted empirical 90th percentile of the corresponding one-sided residual ratios, per channel, lead and diary policy. Give each person with that label equal mass. The original GRU uses unit distances for its constant-width comparator. Published coefficients come from predictions on held-out Brno folds. Internal test intervals instead use the eight separate calibration people in each round. Marginal 90% ranges have no individual, simultaneous path or transfer guarantee.

The published model has SHA256 `bbb99a363f8d4d6211e79b446fd82e3d09d476081571dae26d4737f0354ef04f`. The release uses the full Brno training set. No transfer source enters the weights or interval factors.

## Reproduction

Start with the source and license steps in [ROLLOUT.md](ROLLOUT.md). Use Python 3.12.14, NumPy 2.5.5 and CPU PyTorch 2.12.1+cpu in a separate environment. The application needs only NumPy for Python inference. The browser implementation runs locally with the same checkpoint.

```sh
umask 077
work="$(mktemp -d)"
export PYTHONPATH="$PWD:$PWD/src" OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/rollout_train.py "$work/brno" "$work/original" --download --scratch-only --jobs 2
python tools/evidence/calibration_fit.py "$work/brno" "$work/fit" --jobs 2
python tools/evidence/calibration_study.py develop "$work/brno" "$work/original" "$work/fit" "$work/internal"
python -m pytest tests/test_sensor_calibration.py
```

The original exact byte check failed on this CPU. The maximum absolute recurrent or readout parameter difference from the shipped comparator was 0.00000465. After observing that difference we added a numerical check at 0.00001 for the local all-person refit and recorded both hashes. Internal comparisons use split-specific refits. External scores require the exact pre-existing release (`e0168d7c928e8c64b10d7a0d537e78d8d6e829871a762359ebc8296be73e30af`). The refit never overwrites it with the commands above. Keep private scratch files outside the checkout.

## Attribution

Derived from Lucie Saclova, Andrea Nemcova, Tobias Goldschmidt, Martin Kralik, Daniela Chlibkova, Lukas Smital, Radovan Smisek and Jaromir Hubalek, [Brno University of Technology Continuous Glycaemia, ECG, Activity and Food Intake Database (BUT CGM) v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We converted QRS timing to pulse, summarized signals into bins, encoded diaries, fitted recurrent models and calibrated ranges. Preserve attribution and the description of these changes with derived parameters.
