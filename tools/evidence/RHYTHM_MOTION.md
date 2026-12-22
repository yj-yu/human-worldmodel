# Is a breathing cue equally predictive of walking motion?

[Before calculation](https://github.com/yj-yu/human-worldmodel/blob/5fb4f4995e423916be2e3b173305ce31c6e115d7/tools/evidence/RHYTHM_MOTION_PROTOCOL.md) · [Code](rhythm_motion.py) · [Aggregate results](rhythm_motion_results.json) · [Tests](../../tests/test_rhythm_motion.py) · [Prior clock experiment](RHYTHM_DRIFT.md)

**The cue predicted the direction of the chest belt more accurately than any of the five measured movement signals.** During 84 guided treadmill walks we predicted 48 changes in each of 420 disjoint 24 s intervals. We observed the cue and cadence up to the start of each interval. We fit one four-term linear model for each sensor using only other people walking to other instructions. The belt predictions agreed with 77.50% of half-second changes. For each person we selected the most predictable motion signal after scoring, giving an average agreement of 54.12%. The paired difference was +23.38 percentage points [18.64, 27.63]. The belt had higher agreement in all 14 people. Leaving one person's scores out at a time gave +22.58 to +24.88 points.

## Same control input, different targets

| Signal | Direction agreement | Absolute change error | Zero-change reference error |
|---|---:|---:|---:|
| Chest belt | 77.50% | 0.686 | 0.887 |
| Trunk angular velocity X | 49.25% | 1.239 | 1.239 |
| Chest acceleration X | 49.32% | 1.255 | 1.253 |
| Chest acceleration Y | 50.25% | 1.016 | 1.015 |
| Chest acceleration Z | 54.00% | 0.941 | 0.941 |
| Chest acceleration norm | 49.23% | 1.003 | 1.003 |

A change is the difference of trailing 100 ms means spaced 500 ms apart. A tie would contribute half a point. There were no measured ties. Absolute errors are in standard deviations of that channel's level over the previous 30 seconds. No movement channel improved absolute error over a zero change. The score of the per-person maximum is a deliberately demanding comparison. It selects no model for future use. Controlling the predictor family does not equalize sensor spectra, placement, gain or noise. A cue at the breathing frequency should be less useful at a step frequency.

## Removing a component shared with motion

A separate regression learned a mapping from concurrent and lagged motion to the belt in seconds 60–115 of each walk. We subtracted the mapped component from the later **target**, keeping the earlier [Current](RHYTHM_DRIFT.md) predictions fixed. This check needs motion from the future and cannot be used to issue a forecast. It yields a score on a different target.

| Target | Current | Same four-term model as above | Relative spread of changes |
|---|---:|---:|---:|
| Original belt | 77.98% | 77.50% | 1.000 |
| Subtract gyroscope component | 79.13% | 78.68% | 0.958 |
| Subtract all five components together | 72.03% | 71.57% | 0.768 |

For Current, subtracting the gyroscope component changed agreement by +1.15 points [0.51, 1.86]. Using all motion channels changed agreement by −5.95 points [−9.30, −2.78]. Even an accelerometer at the belt can register breathing. Subtraction can remove some of that movement, leave nonrespiratory noise or add noise. The remaining 72% agreement is not a measure of true flow accuracy.

## Clock uncertainty

All five offsets retained all 20,160 increments. Shifting the belt endpoint **earlier** by 250 or 100 ms gave Current agreement of 71.41% and 76.14% respectively. The original alignment gave 77.98%. Sampling **later** by 100 or 250 ms gave 77.74% and 74.63%. The clock alignment at release was retained throughout. No tuning of offsets. The effect of a 250 ms error in this stress test can exceed the benefit of updating cues during a forecast.

These analyses use the same small cohort as the preceding experiments. Intervals resample whole people with previously fit models fixed, using 10,000 paired draws. The data were used repeatedly and no multiplicity correction was applied. They cannot establish breath timing under a new device, in free walking, or under an abrupt cue change. See [the group tables](rhythm_motion_results.json) for all six assigned step counts, all offsets and all five sensor comparisons. No individual-level records or fitted personal parameters are released.

## Reproduce

With the [same verified download and environment](RHYTHM_PHASE.md), run `OPENBLAS_NUM_THREADS=1 python tools/evidence/rhythm_motion.py "$AGH" --check`. Omit `--check` to regenerate. Use `python -m pytest -q tests/test_rhythm_motion.py` to test synthetic mixtures, offsets, right-closed binning, fit separation and group summaries.

Ludwin Molina Arias, Patryk Ciężarek, Magdalena Smoleń, Anna Broniec-Wójcik, Joanna Zyznawska. [AGH University of Krakow, RODBUK v1, 2026](https://doi.org/10.58032/AGH/D5WLM0), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Derived binned motion channels, cue predictions, sensitivity analyses and grouped comparisons.
