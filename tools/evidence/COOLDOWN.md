# Predicting a second recovery measurement during continued walking

The next minute of slow walking is easier to predict after observing the first one. In the 2003–04 NHANES treadmill sample, using the +50 s pulse reduced mean absolute error at +110 s by **1.01 bpm** relative to forecasting from seated and late exercise pulses. For 423 of 1,177 people it **increased** the absolute error. The same measurement helped forecast systolic pressure by a small amount. Pressure added little to a pulse forecast.

[Plan](COOLDOWN_PLAN.md) · [Frozen fits](COOLDOWN_LOCK.md) · [Full aggregates](cooldown_results.json) · [Scoring code](cooldown_score.py) · [Independent replay](cooldown_verify.py) · [Joint coverage](COOLDOWN_RANGES.md) · [Unusual inputs](COOLDOWN_SUPPORT.md)

## Measurement and data reuse

[NCHS](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2003/DataFiles/CVX_C.htm) reports graded, submaximal treadmill tests with four chest and abdominal electrodes and a blood pressure monitor. Screening was based in part on conditions, medication, mobility, pulse, pressure and rhythm. We used eligible adults aged 18–49 with complete 2 + 3 + 3 minute stages and two one-minute active recovery stages, at a prescribed 2 mph on the level. Workloads could depend on preceding responses. The last graded reading was scheduled 10–20 s before the change. The two recovery readings were scheduled at +50 and +110 s. These are protocol times.

This project previously analyzed the same cycles. The [plan](https://github.com/yj-yu/human-worldmodel/commit/f2861850748942fd8e4a2e48c556899eee9a7d7e) preceded new fitting and the [lock](https://github.com/yj-yu/human-worldmodel/commit/916fe871b9004fec18732ff45d0b8008f5ecbef5) preceded the new forecast comparison. Fit, range calibration and scoring used successive cycles starting in 1999, 2001 and 2003. This time split does not imply an independent replication. These unweighted results describe people with complete tests. Survey weights, strata and clusters did not enter. See [selection and ranges](COOLDOWN_PLAN.md) for details.

## Heart rate

R denotes seated pulse, E final graded pulse, F the first recovery reading. All errors are in bpm. Each row is scored on all 1,177 people at +110 s. The percentage is empirical inclusion within a nominal 90% range. Range width is the full span in bpm.

| Prior information and rule | MAE | Bias | 90th percentile absolute error | Inclusion | Width |
|---|---:|---:|---:|---:|---:|
| Body schedule | 11.24 | +1.05 | 22.29 | | |
| Schedule and warm-up reading | 9.76 | −1.52 | 20.20 | | |
| Exponential from E toward R | 6.88 | +0.69 | 14.60 | | |
| R, E · initial ridge | 6.74 | +0.76 | 14.36 | 90.1% | 28.84 |
| R, E · initial neural | 6.63 | +0.94 | 13.92 | 89.9% | 27.67 |
| F minus 18 bpm | 6.95 | +0.65 | 14.00 | | |
| F alone · ridge | 6.39 | −0.39 | 13.05 | 89.0% | 25.54 |
| E, F · ridge | 6.39 | −0.41 | 13.04 | 88.9% | 25.46 |
| R, E, F · updated ridge | 5.72 | +0.13 | 11.76 | 89.5% | 23.21 |
| R, E, F · updated neural | 5.54 | +0.39 | 11.44 | 89.8% | 22.79 |
| R, E, F with stage history and profile · ridge | 5.12 | −0.34 | 10.77 | 86.7% | 19.77 |

**Primary comparisons.** Updated minus initial ridge MAE was −1.01 [−1.25, −0.77] bpm with 754 smaller errors. Updated minus F with the training median change was −1.23 [−1.51, −0.95] with 690 smaller errors. Both planned criteria passed. Intervals are paired percentile intervals from 10,000 person resamples conditional on the fitted models. Values round independently. Earlier exercise readings, current load and recovery information vary between rows.

**Other comparisons.** The neural ensemble reduced error versus the three-pulse regression by 0.18 [0.05, 0.34] bpm. Adding the actual stage history, age and pretest fitness to the regression reduced it by 0.60 [0.43, 0.77]. The latter had lower coverage. At +50 s the R, E forecast had an MAE of 5.16 bpm with bias +0.99. The warm-up-adjusted simulator had 12.58 bpm with bias −8.08 at that time. Only the first of those had access to E.

**Failure modes.** With F shifted by −5 or +5 bpm in isolation, updated ridge MAE rose to 6.31 and 6.34. Updated neural MAE rose to 6.34 and 6.56. The fixed ridge range included 1,054 values. Among 25 whose pulse rose from E to F, it included only 15 (60%) and MAE reached 12.99 bpm. For a fall of at least 15 bpm inclusion was 86.3%, compared with 91.9% for a smaller nonnegative fall. By age it was 87.7% at 18–34 and 94.4% at 35–49. The small rising group is particularly uncertain. Reported range coverage is a marginal frequency, not a person's probability.

## Systolic pressure

Among 1,120 in the same evaluation with three positive cuff values, the following estimates predict systolic pressure at +110 s. P denotes late exercise and Q denotes the first recovery cuff value. Pulse and pressure models in this table use the same nested training and scoring subsets for comparisons.

| Inputs | MAE, mmHg | Bias, mmHg | Inclusion | Width, mmHg |
|---|---:|---:|---:|---:|
| P | 11.09 | +1.23 | 88.3% | 44.19 |
| P, R, E, F | 10.80 | +1.19 | 89.4% | 44.01 |
| Q minus 6 mmHg | 10.02 | −0.05 | | |
| P, Q | 9.17 | +0.68 | 88.4% | 36.89 |
| P, Q, R, E, F | 8.75 | +0.80 | 88.9% | 35.57 |

Adding Q to P changed MAE by −1.92 [−2.29, −1.55] mmHg, with 677 smaller errors. Adding the pulse history to those two cuff readings changed it by −0.42 [−0.57, −0.26] mmHg, with 626 smaller errors. The reverse comparison changed pulse MAE from 5.668 to 5.665 bpm, a difference of −0.003 [−0.024, +0.018] bpm. No convincing added pulse accuracy. Cross-signal comparisons are exploratory, use no multiplicity adjustment and do not imply a causal effect.

## Is a simple relaxation plausible?

If E is the pulse at the switch and the decline is convex, the first 50 s must fall at least as fast on average as the next 60 s. The mean fall was 11.62 then 18.65 bpm. In 789 people the second fall exceeded 1.2 times the first. For 84, the inequality would still fail if every point moved by up to 5 bpm in the most favorable direction. The mean signed excess was 5.80, 4.26 and 4.71 bpm in the three successive cycles.

**Timing matters.** Just 3.92 bpm of additional mean rise between the final graded reading and belt change could reconcile the last cycle's mean. A +5 bpm shift reduces the number violating the inequality to 522. The test cannot distinguish a physiological lag from capture timing, speed transitions or noise. Do not fit an individual's time constant with these two observations.

## Reproduce

Start with the environment and data in [the lock](COOLDOWN_LOCK.md). The reference simulation additionally needs Node. Neither command writes participant information. The verifier repeats the raw joins in a separate path, solves augmented least squares in original units, replays each neural member with scalar arithmetic, and checks coverage and both primary intervals.

```sh
python tools/evidence/cooldown_score.py "$work"
python tools/evidence/cooldown_verify.py "$work"
python -m pytest -q tests/test_cooldown.py
```

Do not use these forecasts as exercise guidance, diagnosis or a prescription. No evidence here establishes accuracy during rest, cycling, another day or a different activity. Interpolation between protocol measurements is an illustration.
