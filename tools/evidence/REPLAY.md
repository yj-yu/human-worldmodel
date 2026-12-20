# Learning from a new person's past sensor errors

[Specification committed before analysis](https://github.com/yj-yu/human-worldmodel/blob/bf323f4/tools/evidence/REPLAY_PROTOCOL.md) · [All outputs](replay_results.json) · [Batch computation](rollout_replay.py) · [Chronological implementation](../../src/human_worldmodel/studio3d/assets/hwm_replay.js)

**A bounded correction lowered joint error in 34/56 people in Brno and 14/15 at Duke.** Mean glucose error fell in both cohorts. In Brno there was no clear pulse improvement. Early updates sometimes made both signals worse. These are descriptive comparisons in data previously analyzed for other questions. We did not observe advance plans.

## How a model changes during replay

We primed a pair of frozen 32-unit GRUs with the last two hours of glucose and pulse and local time, masking all action logs throughout. Every half hour with a complete final bin and at least 18 of the preceding 24 five-minute readings per channel was eligible, including near the end of a recording. Each issuance generated 24 forecasts per channel, with no new measurements during the two-hour forecast. Only delivered measurements scored an earlier forecast.

We trained a separate linear model of the remaining prediction error for each channel and horizon within each recording. Predictors were time of day, the history mean, the difference of the last value from the mean, and the difference of the frozen forecast from the last reading. All corrections share the [fixed transformations and penalty](REPLAY_PROTOCOL.md#frozen-prediction-and-three-comparators). The offset comparator learns just the intercept. The first estimates equal the frozen forecast. A later measurement updates the learner for subsequent estimates and can enter the next history. It cannot revise an issued prediction. The correction is limited to 20 mg/dL for glucose and 15 bpm for pulse. These bounds govern the correction, not the absolute estimates.

In Brno, a participant's frozen network fit excluded all of their sessions. We checked seven fold assignments against the original training digest. Each of the 60 sessions started with an empty learner. The Duke analysis used the fixed full Brno ensemble and 15 previously selected records, one per person. The personalized component was fitted on earlier outcomes from the **same recording**. No weight or choice of hyperparameter was transferred from Duke to Brno.

## Results under immediate delivery

Mean absolute errors (MAEs) use mg/dL and bpm. We computed means for each signal and horizon within participant, divided by 20 mg/dL or 15 bpm for the joint score and averaged over the six cells and then over people. All participants contributed all six summaries. An individual forecast could have only some targets observed. Lower scores are better.

| Data | Method | 30 / 60 / 120 min glucose MAE | 30 / 60 / 120 min pulse MAE | Joint |
|---|---|---:|---:|---:|
| Brno | Hold last | 12.64 / 14.49 / 16.31 | 8.88 / 11.17 / 14.04 | 0.74077 |
| Brno | Fixed GRUs | 10.63 / 11.69 / 12.66 | 8.22 / 9.69 / 10.99 | 0.61257 |
| Brno | Offset | 10.61 / 11.61 / 12.52 | 8.27 / 9.74 / 11.01 | 0.61196 |
| Brno | Linear correction | 10.48 / 11.48 / 12.23 | 8.27 / 9.74 / 10.91 | 0.60624 |
| Duke | Hold last | 10.34 / 14.32 / 17.65 | 8.92 / 9.89 / 11.15 | 0.68548 |
| Duke | Fixed GRUs | 10.72 / 13.30 / 15.02 | 7.52 / 8.11 / 9.05 | 0.59972 |
| Duke | Offset | 10.59 / 13.08 / 14.84 | 7.55 / 8.10 / 8.94 | 0.59417 |
| Duke | Linear correction | 9.81 / 12.43 / 14.02 | 7.45 / 7.97 / 8.62 | 0.56934 |

The prespecified Brno joint difference versus fixed was −0.00632 [−0.01134, −0.00169]. At Duke it was −0.03038 [−0.03895, −0.02191]. Compared with offset alone the corresponding changes were −0.00572 [−0.00947, −0.00246] and −0.02483 [−0.03136, −0.01820]. These are paired percentile limits from 10,000 participant resamples, with training and replay fixed. They do not capture variation from training new networks, device changes or reuse of these data.

| Linear minus fixed, averaged over horizons | Brno, 56 people | Duke, 15 people |
|---|---:|---:|
| Glucose, mg/dL | −0.263 [−0.362, −0.168] | −0.927 [−1.271, −0.605] |
| Pulse, bpm | +0.008 [−0.118, +0.117] | −0.216 [−0.476, −0.047] |

**Warm-up matters.** At 60 minutes in Brno, the first stratum (fewer than 48 previous results for that horizon and signal) had glucose MAE 12.96 → 13.08 and pulse MAE 10.06 → 10.19. In the later stratum it was 11.51 → 11.26 and 9.62 → 9.65. At Duke, later glucose MAE fell from 13.14 to 12.13, while later pulse MAE changed from 7.85 to 7.88. The strata can differ in wear, activity and time of day. They do not justify a universal number of required observations. At Duke the last reading alone beat the frozen model for 30-minute glucose.

## Missing and delayed results

| Site | Arrival rule | Candidates | No final pair | Short history | Issued | Linear minus fixed, joint [95% limits] |
|---|---|---:|---:|---:|---:|---:|
| Brno | Immediate | 28,708 | 3,976 | 649 | 24,083 | −0.00632 [−0.01134, −0.00169] |
| Brno | Delayed | 28,708 | 8,919 | 607 | 19,182 | −0.00604 [−0.01096, −0.00159] |
| Duke | Immediate | 5,910 | 1,373 | 281 | 4,256 | −0.03038 [−0.03895, −0.02191] |
| Duke | Delayed | 5,910 | 2,284 | 238 | 3,388 | −0.02838 [−0.03670, −0.02011] |

Exclusions are sequential. For example, only 23,629 glucose and 23,567 pulse readings were available to score Brno's 24,083 one-hour forecasts. The delay rule retained every fifth five-minute reading for 30 more minutes, including a potential final history bin. Ineligible origins were skipped. Records arriving after the end were unavailable. The sets of issued forecasts therefore differ. Smaller errors in one condition alone would not indicate that slower delivery helps.

The original [schedule comparison](ROLLOUT.md) included only origins with complete future targets at all three horizons. It used additional inputs. Its point estimates cannot serve as matched controls here. Wearable and glucose readings are proxy measurements and may already include processing delays. The replay does not establish a physiological response to activity, a capacity to forecast urine composition or an estimate of safety.

## Numerical replication

Run the [original setup and training](ROLLOUT.md#reproduce-the-calculations) with the same private `work` directory and the verified Duke files available. The commands below use only those local releases, Python 3.12, NumPy, pandas and Node. The browser calculation does not require Python.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/rollout_replay.py "$work/brno" "$work/folds" "$work/duke" --check
python tools/evidence/replay_verify.py "$work/brno" "$work/folds" "$work/duke"
python -m pytest tests/test_rollout_replay.py tests/test_sensor_rollout.py
node tests/world_replay.cjs
```

Replaying with a second training run reproduced the JSON exactly here. The NumPy reference uses batched prefix sums and linear solves. The browser processes arrival events, keeps sufficient statistics and solves by Cholesky decomposition. The [cross-check](replay_verify.py) uses the same binned recordings and network parameters. It compares every issue time, update count, received outcome, last value and forecast at every five-minute horizon. Under the two delivery rules it checked 2,076,720 Brno and 366,912 Duke channel–horizon pairs per method, with maximum absolute differences below 0.000005 in the original units. The counts include repeated recordings under alternative delivery rules and forecasts lacking observed endpoints. This checks implementation agreement only. Neither underlying sensor processing nor biological validity was independently verified.

## Attribution

The [original credits](ROLLOUT.md#source-changes-and-reuse) apply. We realigned pulse and glucose into bins, trained local corrections from earlier readings and reported new aggregate comparisons.

* Šaclová et al., [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
* Cho, Kim, Bent and Dunn, [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/).

Keep private traces and parameters out of the checkout. The study stores no per-person outcomes or learned personal weights in the repository.
