# When does a second sensor improve a glucose forecast?

[Replay a synthetic example](https://yj-yu.github.io/human-worldmodel/#world/feedback) · [User guide](../../docs/69-feedback.md) · [Primary plan](https://github.com/yj-yu/human-worldmodel/blob/3adf41607ddf53cb8c07e40d1b207a062f4efdf1/tools/evidence/FEEDBACK_PROTOCOL.md) · [Transfer plan](https://github.com/yj-yu/human-worldmodel/blob/d76f15feac3e2f1f13379c07c7eaab1aecba1ae8/tools/evidence/FEEDBACK_TRANSFER_PROTOCOL.md) · [First report](feedback.json) · [Transfer report](feedback_transfer.json)

**Retrospective research note.** A two-sensor recurrent model could use another 30 minutes of glucose readings to revise its one-hour forecast. The incremental contribution of pulse was small and changed direction across sites. Adding pulse reduced continuous glucose monitor (CGM) mean absolute error by 0.092 mg/dL in Brno and increased it by 0.250 mg/dL at Duke. All 15 participant means moved toward higher error at Duke. The result failed our stated replication criterion. In a third release, the uncertainty and magnitude depended on the clock alignment. The model should always be compared with carrying forward the latest target measurement.

![Adding pulse reduces one-hour glucose error at Brno and increases it at Duke. The Glucdict local-time interval crosses zero.](feedback.svg)

## A comparison that preserves the lead time

The [training report](DYNAMICS_TRAINING.md) scored two hours of prediction without new observations. Here the target stays at the same clock time while we vary which messages reach the model.

1. Start from blank memory at −120 minutes. Process 24 five-minute bins of both signals, including missingness. Use the previous study's two-member ensemble trained on 44 Brno participants, 17,471 eligible starts. Each scoring script retrains on CPU and checks the SHA-256 of the complete weights before use. No held-out or transfer participant contributes to these fits. The public weights in the app used all 56 Brno participants and are unsuitable for this test.
2. At the issue time, copy the state. Forecast the next bin **before** ingesting its readings. Repeat through +30 minutes under four conditions, releasing neither signal, only CGM, only pulse or both. Missing readings stay missing. No reading after +30 enters a prediction. Score the same +60 and +120 endpoints for all four copies. A forecast made at +30 has 30 or 90 minutes left.
3. Compare both with CGM alone to measure the incremental value of pulse. Compare both with pulse alone for the reverse question. Compare against holding the last reading at the original issue and at +30. These are sensor predictions. The exercise cannot establish the effects of changing a person's activity or diet.

Half-hour starts require at least 18 readings per signal in the prefix, both readings at issue and both at +30, +60 and +120. **Eligibility depends on future availability.** For each comparison we average absolute errors within participant and then equally across participants. We resample intact participant pairs 10,000 times at fixed weights and use percentile intervals. The original seeds are 40107 and 40108. Overlapping starts are dependent. Counts below refer to participants whose mean error fell.

## Results with the recorded diary

The primary analysis includes future diary entries known in hindsight. The Duke reader has no activity log. The prior-only errors reproduce the original uninterrupted forecasts. Hold 0 and Hold 30 use the latest target value at those respective minutes. MAE uses mg/dL for CGM and bpm for pulse.

| Target at +60 | Hold 0 | No update | Hold 30 | Target only | Both | Both − target only [95%] | Improved |
|---|---:|---:|---:|---:|---:|---:|---:|
| Brno CGM | 15.179 | 11.901 | 13.180 | 10.870 | 10.778 | −0.092 [−0.168, −0.017] | 7/12 |
| Duke CGM | 14.080 | 14.505 | 10.247 | 11.204 | 11.454 | +0.250 [+0.192, +0.309] | 0/15 |
| Brno pulse | 10.554 | 8.454 | 8.462 | 7.411 | 7.296 | −0.115 [−0.168, −0.067] | 11/12 |
| Duke pulse | 10.005 | 8.604 | 8.978 | 7.758 | 7.756 | −0.002 [−0.063, +0.049] | 6/15 |

The 4,535 Brno starts contributed 27,031 CGM and 27,136 pulse arrivals, counting repeated windows. The 3,795 Duke starts contributed 22,762 and 22,742. Adding pulse moved the glucose point forecast by an average absolute 0.914 and 1.094 mg/dL respectively. Leaving one participant out at a time gave mean error changes from −0.108 to −0.069 and +0.234 to +0.264 mg/dL. Hiding all new diary entries while finishing previously started meals gave −0.112 and +0.247. The corresponding primary changes at **+120** with the recorded diary were −0.031 [−0.069, +0.010] and +0.094 [+0.057, +0.132].

The nominal 90% intervals with both updates covered 87.7% and 86.9% of +60 CGM outcomes at mean full widths of 42.69 and 43.40 mg/dL. Pulse coverage was 94.0% and 93.0% at widths of 35.85 and 40.32 bpm. Coverage is a participant average. The bands have no personal calibration guarantee.

### Was the value important or did the update itself matter?

We repeated the update with the genuine target and the same availability of the second signal, substituting the model's own pre-update mean for the second reading whenever it arrived. No substitution needed clipping. A substituted reading changes age, moving averages and member-specific state. This comparison probes how the model uses information. It cannot identify a physiological mechanism.

- At +60, real pulse compared with substituted pulse changed CGM MAE by **−0.101 [−0.164, −0.041]** at Brno and **+0.184 [+0.107, +0.262]** at Duke.
- Real CGM compared with substituted CGM changed pulse MAE by **+0.006 [−0.022, +0.030]** and **+0.021 [−0.016, +0.061]** bpm. The Brno advantage over pulse alone was compatible with the update process carrying much of the benefit.

## Same inputs across releases

After seeing the initial direction change we documented the [extension](FEEDBACK_TRANSFER_PROTOCOL.md) before evaluating it. We hid all meal and movement logs and availability bits in history and future. For Glucdict we used the [existing reader](GLUCDICT.md#data-and-clock) and the same start criteria as above. The [source study](https://doi.org/10.1371/journal.pone.0307136) reports 12 people. The release has 13 recording folders. We used folders as uncertain clusters with seed 40109. Each clock alignment uses the same release.

| CGM at +60 | Units | Starts | Hold 30 | CGM only | Both | Both − CGM only [95%] | Improved | Coverage / width |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Brno | 12 | 4,535 | 13.180 | 11.315 | 11.202 | −0.114 [−0.193, −0.041] | 8 | 86.8% / 42.53 |
| Duke | 15 | 3,795 | 10.247 | 11.708 | 11.955 | +0.247 [+0.194, +0.298] | 0 | 86.7% / 45.68 |
| Glucdict local | 13 | 1,791 | 11.797 | 11.348 | 11.477 | +0.129 [−0.038, +0.294] | 6 | 91.3% / 53.34 |
| Glucdict UTC | 13 | 1,786 | 11.437 | 11.321 | 11.625 | +0.304 [+0.171, +0.444] | 2 | 89.8% / 50.98 |

Local time leaves the written CGM clock unchanged and renders watch epochs in `Asia/Jerusalem`. The sensitivity check assumes both clocks use UTC. These assumptions also affect which bins qualify. The primary local-time interval spans both improvement and harm. The estimate moved further toward harm under UTC. We lack an independent reference to select a better clock. With the pulse history also masked on the same origins, the changes were −0.149, +0.250, +0.234 and +0.536 mg/dL in table order. This also changes past availability. The [transfer file](feedback_transfer.json) includes both horizons, the reverse target, substitutions, calibration and absolute prediction shifts under each clock.

## Limits and next experiment

This exploratory comparison uses previously studied releases and no independent registration. Small cluster counts, uncertain folder membership, measurement timing, overlap, filtering on availability, diary quality and device or population differences all affect interpretation. Brno pulse was derived from ECG, while wearable measurements may have different errors and lag. Site differences cannot be attributed to a single factor. Intervals are conditional on one fit and one release. There was no multiplicity adjustment. **These results do not validate blood glucose, organ dynamics, urine composition, medical decisions or a personal digital twin.**

A useful new experiment would compare three frozen choices on a further cohort with verified device clocks. Retain the latest CGM, update the recurrent model from CGM only, or let the second sensor alter the forecast only when a gate trained on development participants expects smaller error. Choose the gate and clock rules without access to the new site. Use the same starts, report paired differences versus both simpler alternatives and measure calibration and error by lag. Keep a missing-pulse arm and a substituted-pulse arm. Declare the comparison before evaluating, including a failure criterion for the more complex model.

## Reproduce

Follow [Brno and Duke retrieval](ROLLOUT.md#reproduce-the-calculations) and [Glucdict retrieval](GLUCDICT.md#reproduction-and-credit) outside the checkout. Use the [training environment](DYNAMICS_TRAINING.md#reproduce-the-aggregate-report) for byte comparisons. The scripts check input digests, population counts and frozen weights. The first script also checks uninterrupted and hold-at-issue scores. Scores were regenerated with both scripts' `--check` mode. The [figure](feedback_plot.py) reads only aggregate results.

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/feedback_study.py "$work/brno" "$work/duke" --check
python tools/evidence/feedback_transfer.py "$work/brno" "$work/duke" "$work/glucdict" --check
python tools/evidence/feedback_plot.py --check
python -m pytest -q tests/test_feedback.py
```

The model SHA-256 is `cd5518681cf288f8e79aaca4eb7cbaf55659602c1d86ca99a13ecc9e7e400cce`. The [prediction code](../../src/human_worldmodel/learning/feedback.py) takes history and action logs separately from arrivals. Python and browser tests check the numerical agreement of both models on artificial inputs, including withheld logs and missing observations.

**Attribution.** Derived from Šaclová et al., [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), Cho et al., [BIG IDEAs Lab v1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/), and Sean Pikulin, [Glucdict v1](https://doi.org/10.6084/m9.figshare.25939312.v1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected channels, resolved timestamps, summarized measurements in five-minute bins, fitted on a Brno subset and replayed the selected histories. This release includes aggregate scores only from the real recordings. The source authors have not reviewed or endorsed these conclusions.
