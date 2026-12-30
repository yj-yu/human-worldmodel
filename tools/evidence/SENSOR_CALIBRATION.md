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

## What transferred?

[Locked release](https://github.com/yj-yu/human-worldmodel/commit/f1e8ad2d48abe1da7d5dc6c3a2a1dac1cc116639) · [Transfer scores](calibration_external.json) · [Paired local learning experiment](PERSONAL_FEEDBACK.md)

**The new network did not pass the promotion rule.** Duke joint error at 60 minutes was 0.60672 versus 0.60159 with the original GRU. Both beat carrying the last readings (0.68271). The paired difference was +0.00514 [−0.00926, +0.02346], with 8 of 15 people improving. This is compatible with either direction. The default forecast stays on the original model. The day model is a selectable research comparison.

| Source, after day one | Pairs at 60 min | CGM MAE, original → day | Pulse MAE, original → day | Day coverage, CGM / pulse | Day width, mg/dL / bpm |
| --- | ---: | ---: | ---: | ---: | ---: |
| Brno, 56 people | 20,851 | 11.52 → 11.06 | 9.58 → 9.34 | 90.4% / 90.3% | 49.15 / 40.64 |
| Duke, 15 people | 3,562 | 13.15 → 13.32 | 8.19 → 8.21 | 89.6% / 91.3% | 61.44 / 38.65 |
| Glucdict, 13 folders | 1,796 | 14.42 → 14.04 | 12.97 → 13.34 | 89.7% / 88.4% | 65.20 / 58.50 |
| Same folders, UTC | 1,800 | 14.58 → 14.33 | 13.02 → 13.70 | 89.4% / 88.4% | 64.19 / 61.32 |

| Source | Joint change at 30 min | At 60 min | At 120 min |
| --- | ---: | ---: | ---: |
| Brno | −0.01654 | −0.01964 | −0.02438 |
| Duke | −0.00173 | +0.00514 | +0.00843 |
| Glucdict | −0.00344 | +0.00273 | +0.00713 |
| Same folders, UTC | −0.00040 | +0.01643 | +0.02533 |

The local Glucdict change at 60 minutes is +0.00273 [−0.02304, +0.03625]. CGM improves while pulse worsens. Under UTC the joint change is +0.01643 [−0.00450, +0.03845]. Both clock assumptions use the same recordings. Glucdict has 13 folders with data for both channels. [The paper](https://doi.org/10.1371/journal.pone.0307136) reports 12 people. We cannot verify independence across folders. See [clock handling](GLUCDICT.md) for the ambiguous-hour exclusion. The primary local alignment uses the written glucose clock and watch epochs localized to Asia/Jerusalem.

Comparing only the new network with and without the longer history gives 0.60672 vs 0.60166 at Duke and 0.79577 vs 0.78344 at Glucdict. With all available logs revealed at Duke, the original and day models score 0.5814 and 0.5868. This release has meal logs without activity or sleep. The original reader excludes one nonstandard food log, retaining 15 of 16 participants. These cohorts differ in population, device, timing, activity and observation density. The comparisons cannot attribute the differences to any one of these factors.

### Repeat the transfer check

Continue the previous shell session. No network or raw data access is needed to view the published aggregate files. To reproduce predictions from the underlying data, review the source terms first.

```sh
python -c 'import sys; from tools.evidence import rollout_data as d; d.external(sys.argv[1],download=True)' "$work/duke"
python tools/evidence/glucdict_source.py "$work/glucdict" --download
python tools/evidence/calibration_study.py external "$work/duke" "$work/glucdict" "$work/transfer"
```

We ran two complete sets of eight original and eight new fits. Both sets of local fits matched byte for byte on this machine. The generated checkpoint and internal and external JSON files also matched on repetition. These are reproducibility checks on one platform.

### Transfer credits

Contains information from Cho, Kim, Bent and Dunn, [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, made available under the [ODC Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/). Additional evaluation uses Sean Pikulin, [Glucdict – Wearable Sensors and CGM v1](https://doi.org/10.6084/m9.figshare.25939312.v1), Figshare, 2024, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected glucose and watch pulse, checked file integrity, aligned clocks, summarized measurements and derived aggregate scores. No transfer data contributed to the shared weights.
