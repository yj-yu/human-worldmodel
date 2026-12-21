# Can an action model remember a person across days?

[Protocol before fitting](https://github.com/yj-yu/human-worldmodel/blob/9fa931f/tools/evidence/STREAM_PROTOCOL.md) · [Training](https://github.com/yj-yu/human-worldmodel/commit/9482b76) · [Evaluator](https://github.com/yj-yu/human-worldmodel/commit/ca75a1b) · [Weights manifest](stream_fits.json) · [Aggregate results](stream_results.json) · [한국어](../../docs/35-training-plan.md)

**Remembering the full measurement stream helped in Brno. The gain over a separately trained two-hour model did not transfer clearly to Duke.** In both places, erasing the memory of the full-stream model at test time made forecasts worse. Those comparisons answer different questions. The previously implemented [online correction](REPLAY.md) remains a strong benchmark.

## What persists?

A recorded glucose or pulse measurement updates a shared GRU every five minutes. Missing channels retain the last measured level, drop their fresh flag and age by one bin, up to 24. Before a measurement arrives the level starts at the training convention of 100 mg/dL or 75 bpm with maximal age. The model also sees local time. In the main test it receives no past or future diary entries or availability indicators. Each issued forecast operates on a separate copy of the state for 24 unmeasured steps. A prediction never becomes a measurement.

We fitted a two-by-two comparison. **Stream** carries recurrent state, held levels, ages and slow statistics from the start of the recording. **Window** fits the same parameterization separately, rebuilding state from just the last two hours. For each sensor the additional statistics are exponentially weighted sums of standardized levels clipped at ±3, their squares and a count, with a 12-hour half-life. They enter the model divided by that count plus 24. Both **Basic** fits omit these six inputs. **Stream reset** uses the Stream weights with only 24 bins at test time. That deliberately changes the length distribution seen by the model.

We used all 22,006 eligible training origins before grouped exclusions, 16 chronological passes and two initializations. The networks could receive different kinds of action logs in training according to the [fixed schedule of masks](STREAM_PROTOCOL.md#fitting). The same people, observation times, masks, optimizer settings and target weights applied to all four fits. Elapsed blocks contained at most 48 bins per session. Persistent hidden states between blocks were detached from gradients and can predate a weight update in training. At test the weights were fixed. A separate recording, even for the same person, always started fresh.

## Evaluation without access to the next action

Test on seven groups of held-out people in Brno and a frozen all-Brno fit at Duke. No Duke measurements entered fitting. Both datasets were analyzed in previous studies here. For rolling evaluation, issue every half hour if the most recent bin has both measurements and each signal is present in at least 18 of the past 24 bins. Issuance never uses future availability. Assume delivery at bin end. Score each available outcome at 30, 60 and 120 minutes. The primary stratum begins after one full day, including the 24-hour boundary.

| Recording site | People | Sessions | All issues | After one day | Scored glucose at 30 / 60 / 120 min | Scored pulse at 30 / 60 / 120 min |
|---|---:|---:|---:|---:|---:|---:|
| Brno | 56 | 60 | 24,083 | 21,659 | 21,331 / 21,241 / 21,123 | 21,340 / 21,164 / 20,868 |
| Duke | 15 | 15 | 4,256 | 3,759 | 3,731 / 3,709 / 3,675 | 3,655 / 3,588 / 3,503 |

Average absolute errors within each person, signal and horizon across all available outcomes. Scale glucose by 20 mg/dL and pulse by 15 bpm. Average the six cells and then people equally. All participants supplied all six primary summaries. Errors for overlapping forecasts are dependent. Intervals use 10,000 paired participant resamples, keeping fits fixed. A negative difference favors the first method. The scaled score is dimensionless and carries no clinical threshold.

| Fit | Brno glucose MAE (mg/dL) | Brno pulse MAE (bpm) | Brno scaled | Duke glucose MAE (mg/dL) | Duke pulse MAE (bpm) | Duke scaled |
|---|---|---|---:|---|---|---:|
| Stream | 10.46 / 11.28 / 11.92 | 8.23 / 9.67 / 10.82 | 0.59951 | 10.92 / 13.52 / 14.81 | 7.75 / 8.19 / 8.78 | 0.60175 |
| Window | 10.68 / 11.66 / 12.54 | 8.26 / 9.76 / 11.14 | 0.61463 | 10.62 / 13.13 / 14.74 | 7.81 / 8.33 / 9.14 | 0.60157 |
| Stream basic | 10.48 / 11.30 / 12.08 | 8.35 / 9.77 / 11.07 | 0.60646 | 10.65 / 13.36 / 14.69 | 7.81 / 8.23 / 8.80 | 0.59850 |
| Window basic | 10.57 / 11.55 / 12.51 | 8.38 / 9.86 / 11.22 | 0.61585 | 10.45 / 13.04 / 14.61 | 7.89 / 8.40 / 9.13 | 0.59997 |
| Stream reset at test | 10.96 / 12.15 / 13.11 | 8.28 / 9.91 / 11.20 | 0.62835 | 11.37 / 14.29 / 15.95 | 7.78 / 8.42 / 9.22 | 0.62913 |
| Last pair | 12.45 / 14.32 / 16.13 | 8.79 / 11.05 / 13.90 | 0.73256 | 10.12 / 14.12 / 17.53 | 8.93 / 9.97 / 11.26 | 0.68307 |
| Original GRUs | 10.50 / 11.53 / 12.48 | 8.16 / 9.62 / 10.94 | 0.60669 | 10.57 / 13.18 / 14.97 | 7.57 / 8.17 / 9.05 | 0.59811 |
| Original + online linear correction | 10.32 / 11.28 / 11.99 | 8.21 / 9.65 / 10.84 | 0.59876 | 9.60 / 12.23 / 13.83 | 7.50 / 8.03 / 8.58 | 0.56505 |

### Which comparison matters?

| Scaled error difference [95% limits] | Brno | Duke |
|---|---:|---:|
| **Stream − Window** | **−0.01512 [−0.01964, −0.01082]** | **+0.00017 [−0.01534, +0.01167]** |
| Stream basic − Window basic | −0.00939 [−0.01248, −0.00645] | −0.00147 [−0.01516, +0.00794] |
| Change in the carry advantage with slow statistics | −0.00573 [−0.00834, −0.00310] | +0.00164 [−0.00172, +0.00478] |
| Stream − Stream basic | −0.00695 [−0.01035, −0.00389] | +0.00325 [+0.00019, +0.00668] |
| Stream − Stream reset at test | −0.02884 [−0.03665, −0.02167] | −0.02739 [−0.04356, −0.01233] |
| Stream − (original + correction)¹ | +0.00075 [−0.00326, +0.00478] | +0.03670 [+0.02585, +0.04756] |

¹ Stream compared with the original model after online correction. That benchmark can use earlier resolved forecast errors, including results that arrived during day one. The stream GRUs do not update weights at test.

In Brno 45/56 participants had lower combined error with Stream than Window. Averaged over horizons the changes were −0.408 [−0.528, −0.293] mg/dL and −0.147 [−0.231, −0.066] bpm. The combined difference ranged from −0.01562 to −0.01429 when dropping one person at a time. Neither seed reversed it (−0.01600 and −0.01391).

At Duke 5/15 participants improved on the combined score. Glucose and pulse moved in opposite directions on average, +0.255 [−0.050, +0.549] mg/dL and −0.186 [−0.627, +0.072] bpm. The two seeds straddled zero. By comparison, 13/15 participants did better when the Stream model kept its state than when the **same weights** had their state erased. A network relying on a memory can suffer from its removal even if another network trained with short histories performs as well. The linear correction outperformed Stream at Duke in 14/15 participants.

Earlier than one day the mean scaled changes were +0.00483 in Brno and −0.00073 in Duke, with both intervals spanning zero. With historical diary alone, after one day, the corresponding changes were −0.01526 and +0.00113. Revealing the recorded future action log yielded −0.01197 and −0.00064. See the [complete tables](stream_results.json) for every stratum, available and used counts, endpoints, participant omission and initialization checks. These additional comparisons are unadjusted.

## If the sensors go quiet

We selected issues after one day with **13 complete preceding pairs**. We then masked the last 12 bins and restored the last 0, 1, 3, 6 or 12 pairs. At 0 the last visible reading is an hour old. We forced these predictions even if the artificial data failed the ordinary issuance rule. All rows below use the same 19,440 Brno issues and the same 3,695 Duke issues.

| Most recent bins restored | Brno Stream / Window | Brno change [95% limits] | Duke Stream / Window | Duke change [95% limits] |
|---:|---:|---:|---:|---:|
| 0 | 0.65408 / 0.69508 | −0.04099 [−0.05152, −0.03155] | 0.66178 / 0.69448 | −0.03270 [−0.07020, −0.00581] |
| 1 | 0.60689 / 0.63598 | −0.02909 [−0.03810, −0.02093] | 0.61875 / 0.63966 | −0.02091 [−0.05351, +0.00240] |
| 3 | 0.60032 / 0.62412 | −0.02380 [−0.03145, −0.01701] | 0.61148 / 0.62458 | −0.01309 [−0.03950, +0.00571] |
| 6 | 0.59569 / 0.61537 | −0.01968 [−0.02580, −0.01422] | 0.60566 / 0.61224 | −0.00659 [−0.02759, +0.00836] |
| 12 | 0.59342 / 0.60857 | −0.01515 [−0.01969, −0.01091] | 0.60154 / 0.60131 | +0.00023 [−0.01532, +0.01174] |

In this masked hour 53/56 Brno participants and 13/15 Duke participants had smaller errors with Stream. For both models and sites the absolute errors were larger without fresh measurements. Carrying forward the last visible pair at zero restored bins scored 0.85743 and 0.81898. **The apparent advantage under artificial loss is a hypothesis for further testing.** Neither model was trained to issue from so little recent information. The experiment changes both recency and available history. Under ordinary issuance only 29 Duke origins in ten participants had a missing value in the last six bins after day one. Real outages can coincide with motion or other difficult conditions. Recorded outcomes do not exist during a true joint outage.

## Reproduction and cost

Use the CPU environment and private directory layout in [the original instructions](ROLLOUT.md#reproduce-the-calculations) through the verified Duke download. No HUPA data are used here. The two fitting folders below must start empty. Keep derived checkpoints and sensor files outside the repository.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
for label in stream repeat
do
  python tools/evidence/stream_train.py "$work/brno" "$work/$label" --jobs 2 --check
  python tools/evidence/stream_study.py "$work/brno" "$work/folds" "$work/duke" "$work/$label" --check
done
python tools/evidence/stream_assets.py --fits "$work/stream" --check
python tools/evidence/stream_verify.py "$work/brno" "$work/duke"
python -m pytest -q tests/test_stream*.py
node tools/evidence/stream_benchmark.cjs
```

We used Python 3.12, NumPy 2.5.5 and PyTorch 2.12.1+cpu. A second run in a fresh folder reproduced all 32 files (64 networks) and the full aggregate results byte for byte. [An independent float64 implementation](stream_review.py) reconstructed the primary states and forecasts, checked issuance and reproduced participant differences. Across both sites the two main fits and two seeds yielded 5,441,088 scalar forecasts for this check. The maximum absolute difference was below 0.000021 in the original units. After restoring 12 pairs both outage branches returned to the original predictions within 0.000001.

[The Node comparison](stream_verify.py) used all four exported full-Brno fits, all eligible issues with no diary and a subset with future actions available (first two hours of each elapsed day). These 5,865,792 calculations agreed with Torch within 0.000026. Brno recordings here are only inputs for software verification. No accuracy estimate uses training participants.

One Stream checkpoint contains 2 × 32 hidden activations, two held values, two ages, six moment accumulators and local clock, **75 numeric values** plus a version marker. The eligibility rule also needs a recent mask. Interactive rewind keeps additional checkpoints. At a five-minute cadence one pass requires 173,604 observed-grid transitions in Brno versus 577,992 to re-encode 24 bins at every half-hour issue. At Duke those counts are 35,801 and 102,144. Both approaches also need 24 forecasting transitions per issued path. Counts treat the ensemble as one paired operation and exclude padding and replay for late readings.

On an AMD EPYC 9V74 x64 cloud worker running Node v24.22.3, the median times over nine rounds of 400 synthetic calls were 0.030 ms for one new pair, 0.448 ms for re-encoding 24 bins with Window and 0.395 ms for a 24-step Stream forecast. These are local CPU measurements, excluding data ingestion, rendering and device overhead. Use the benchmark script for the current machine.

## Limitations and credit

Different devices, subject selection, measurement timing, finite samples, correlated sessions, diary masking, training only on complete endpoints and reuse of both datasets all limit transport. Percentile intervals do not propagate uncertainty from refitting on other participants. There are no measured internal fluxes, joint counterfactuals, clinical outcomes, or individual urine labels in this study. Recurrent state is a predictor of sensor readings. It cannot identify unobserved organ processes from these results.

We aligned bins, derived pulse from QRS positions in Brno, masked logs and observations, trained networks on Brno, and computed aggregate forecast errors. See [the original credits and transformations](ROLLOUT.md#source-changes-and-reuse).

- Šaclová and colleagues, [Brno University of Technology Continuous Glycaemia, ECG, Activity and Food Intake Database v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Cho, Kim, Bent and Dunn, [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). The database is available from the source. Only aggregate results derived from this site appear here.
