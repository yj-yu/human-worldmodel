# When should training expose meal and movement logs together?

[Plan before fitting](https://github.com/yj-yu/human-worldmodel/blob/12a9070/tools/evidence/LOG_PAIRING_PROTOCOL.md) · [Training and scoring code](https://github.com/yj-yu/human-worldmodel/commit/128bde3) · [Model checksums](log_pairing_fits.json) · [Aggregate results](log_pairing_results.json) · [한국어](../../docs/35-training-plan.md)

In a comparison with matched amounts of training information, **showing a meal and movement together lowered pulse error by 0.50 bpm on average** compared with showing each separately. Glucose differences were uncertain. The ordinarily masked reference had the lowest mean pulse error of the three. We retain the existing model.

This follow-up uses the same records as the [window exclusion study](COMPOSITION.md). We designed it after seeing that exclusion removed 85% of the windows with future movement. This is an exploratory study with no unused replication cohort.

## What was controlled?

All 22,006 origins in the Brno data remained eligible. We matched every four-hour window containing both types of entry to a different window from the same person, using 3,306 with neither entry and 113 with a single type. For each pair, following the ordinary randomized schedule masking, we presented two copies of each window.

| Arm | Original contains both | Matched control | Remaining windows |
|---|---|---|---|
| Together | Both logs available on one copy, both hidden on the other | One log per copy | Ordinary masking twice |
| Split | One log per copy | Both logs available on one copy, both hidden on the other | Ordinary masking twice |
| Plain | Ordinary masking twice | Ordinary masking twice | Ordinary masking twice |

“Available” here means still available after ordinary masking. We also masked the corresponding availability indicators, in both the past and the forecast. Together and Split saw the same sensor information, targets, clock, sleep, examples and batches. Every single meal and activity cell was visible equally often in both arms. Even the counts of combinations of availability indicators per update matched. **Which windows carry which missingness pattern** still differs. The network may use such patterns as predictors. The number of visible cells in Plain can be larger.

At evaluation the network always sees the realized future schedule one bin at a time (J). For the alternative calculation D, we combined three passes of the same fitted network by adding predictions with only future meals and only future movement, then subtracting a pass with neither. Empty channels are known empty. A hidden entry during training is different from an empty log at evaluation.

## Results on the shared test windows

We scored 1,494 held-out origins in 55 participants from the first five-minute bin containing the later of the first two entry types through two hours. The 15,178 appearances of paired bins overlap. We averaged absolute errors over bins within origin, origins within person, then people equally. The scaled error averages glucose MAE / 20 and pulse MAE / 15. Negative changes favor the first method. All 95% limits use 10,000 paired person resamples with the fitted models fixed.

| Joint prediction J | Glucose MAE (mg/dL) | Pulse MAE (bpm) | Scaled |
|---|---:|---:|---:|
| Together | 15.363 | 15.017 | 0.88463 |
| Split | 15.400 | 15.520 | 0.90232 |
| Plain | 15.418 | 14.783 | 0.87823 |
| Together − Split | −0.037 [−0.127, +0.051] | −0.503 [−0.800, −0.195] | **−0.01768 [−0.02801, −0.00734]** |
| People with lower error in Together than Split | 31/55 | 40/55 | 38/55 |

The primary scaled change ranged from −0.01971 to −0.01571 when leaving out one test participant at a time. Each seed alone gave the same direction (−0.01572 and −0.02169). With a further 15-minute delay the change was −0.01925 [−0.03095, −0.00764] in 54 participants and 1,301 origins. The scaled differences against Plain were +0.00641 [−0.00309, +0.01605] for Together and +0.02409 [+0.01146, +0.03696] for Split. Plain uses the new paired sampler, so the original All model is a different fit.

The direction of the joint prediction comparison agrees with the earlier lower error for All than Apart. These training contrasts answer different questions. Their magnitudes cannot be subtracted to assign an effect to excluded windows.

## Was the gain specific to combining inputs?

| Arm | Scaled J | Scaled D | J − D [95% limits] | Mean absolute distance between J and D (mg/dL, bpm) |
|---|---:|---:|---:|---:|
| Together | 0.88463 | 0.88146 | +0.00317 [−0.00357, +0.01050] | 1.12, 1.24 |
| Split | 0.90232 | 0.89417 | +0.00814 [+0.00142, +0.01540] | 1.01, 1.26 |
| Plain | 0.87823 | 0.87763 | +0.00060 [−0.00712, +0.00861] | 1.15, 1.36 |

Of the −0.01768 change in J, −0.01271 was already present when adding separately predicted changes (D). The remaining change in J minus D was −0.00497 [−0.00721, −0.00269]. This arithmetic splits the difference between two errors. It does not isolate an interaction in the body.

| Entries from origin through 60 minutes | People | Origins | Pulse MAE change (bpm) | Scaled change [95% limits] |
|---|---:|---:|---:|---:|
| Neither | 56 | 15,689 | +0.010 | +0.00032 [−0.00036, +0.00102] |
| Meal only | 56 | 4,636 | +0.023 | +0.00065 [−0.00164, +0.00296] |
| Movement only | 56 | 1,184 | −0.625 | −0.01561 [−0.02617, −0.00514] |
| Both | 52 | 497 | −0.349 | −0.01264 [−0.02639, +0.00254] |

Movement-only windows also favored Together at 30 and 120 minutes (scaled changes −0.01160 and −0.01378). At 60 minutes the pulse improvement for movement alone came with a mean **increase** in glucose error of 0.209 mg/dL. A previous meal can still be present. On the main trajectory, meal-first origins gave a pulse change of −0.761 [−1.202, −0.309] bpm and movement-first origins gave −0.096 [−0.463, +0.256]. These subgroups differ in exposure and timing. No test that the two order effects differ was specified. See [all secondary estimates](log_pairing_results.json) for walking, same-bin, recent motion and the three lead times. No multiple-comparison adjustment was made.

The result could reflect changes in the representation of movement, past diary information, or missingness. No randomized meal or exercise intervention was observed. Only the recorded outcome is known. The schedules used here would be unavailable in prospective forecasting. Repeated analyses, sensor delay, unrecorded behaviors and uncertainty from retraining limit interpretation. These errors cannot establish a clinical benefit.

## Reproduction

Use the [original CPU environment](ROLLOUT.md#reproduce-the-calculations) and the private Brno directory. The fit folder must be new. No earlier weights or external cohorts are required.

```sh
python tools/evidence/log_pairing_train.py "$work/brno" "$work/pairs" --jobs 2 --check
python tools/evidence/log_pairing_study.py "$work/brno" "$work/pairs" --check
python -m pytest -q tests/test_log_pairing.py
```

We compared NumPy and PyTorch on all 143,424 joint predictions in the two main arms, counting each signal and time separately. The largest discrepancy was below 0.00002 in physical units. A separate implementation also recovered each participant's primary difference directly from the raw window labels. A second run in a fresh folder reproduced all 21 files for 42 networks across seven grouped folds and the complete aggregate result byte for byte.

Source records by Lucie Saclova, Andrea Nemcova, Tobias Goldschmidt, Martin Kralik, Daniela Chlibkova, Lukas Smital, Radovan Smisek and Jaromir Hubalek, [Brno University of Technology Continuous Glycaemia, ECG, Activity and Food Intake Database, v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes include QRS-derived rates, temporal aggregation, pairing, masking, refitting and error summaries. Neither raw records nor participant-level predictions are distributed here.
