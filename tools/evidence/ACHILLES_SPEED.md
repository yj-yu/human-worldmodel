# Does a slow walk tell us about Achilles force at another speed?

[3D viewer](https://yj-yu.github.io/human-worldmodel/#world/achilles/speeds) · [Bilingual draft](https://yj-yu.github.io/human-worldmodel/research/achilles.html) · [Protocol committed before scoring](https://github.com/yj-yu/human-worldmodel/blob/4abcb093b86bc145885796e8a76048470b5f8bbe/tools/evidence/ACHILLES_SPEED_PROTOCOL.md) · [Reader](achilles_speed.py) · [Aggregate report](achilles_speed.json)

The mean of the individual peak forces rose by 215.16 N from slow to ordinary walking. Eight participants had a higher peak and six had a lower one. The availability of one slow-walk peak reduced ordinary-walk profile error by 18.84% relative to a held-out-person target template. Carrying a person's whole slow profile forward performed better on amplitude and worse on peak timing. The same calibration underlies both conditions. These observations do not establish a general law of human gait.

## What went into the viewer

[Kharazi M, Theodorakis C, Mersmann F, Bohm S, Arampatzis A (2023). Biology 12, 872](https://doi.org/10.3390/biology12060872) · [Article including Tables 1–3](https://pmc.ncbi.nlm.nih.gov/articles/PMC10295290/) · [Data, Figshare v4](https://doi.org/10.6084/m9.figshare.21075907.v4) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We paired, resampled, aggregated and reanalysed three stance-average files. The public viewer contains summaries of two speeds. No individual data, codes, coefficients per person, sex-specific strata or raw trials are redistributed here.

The authors studied 15 healthy adults (4 female, age 28 ± 4 years, body mass 75.0 ± 9.5 kg). The slow file contains 14 people. All 14 match across all three conditions and have complete data. No one was imputed. We kept participant identity across conditions after trimming surrounding whitespace. There were no identical force curves and no pair with correlation above 0.99999 in the 42 aligned records. The relaxed tendon lengths agreed across speeds for each person.

| Item | Derivation from the Elaborated fields |
| --- | --- |
| Speed | Use 2.5 and 5 km/h file labels. The paper reports 0.7 and 1.4 m/s. These were imposed treadmill speeds. |
| Time | Use the nine stance durations in `Stance_phases` at 250 Hz, cross-checked against `Stance_average`. The average record length differs from the mean of those nine durations. Resample each provided average linearly on 101 equally spaced points including both endpoints. No shifting to align peaks. |
| Estimated force in N | `Force_avg_s`. Five ramp maximum voluntary plantarflexions in a separate session supplied each participant's force–elongation calibration. The authors applied that quadratic relationship to walking elongation. Peak force times the instantaneous lever arm is **not** the peak joint moment in general. We took the peak of the pointwise product divided by 1,000 and checked agreement with the reported peak moment within 3 N·m. |
| Change in length in mm | For each person subtract the first point from all of `AT_length_avg_s`. Add the speed-specific mean length at heel strike to animate the atlas landmarks. The starting means were 203.913 and 203.658 mm. |
| Strain in % | `AT_strain_avg_s` agrees with 100 × elongation / `Rest_length`. This uses the relaxed length at 20° plantarflexion (paired mean 204.724 mm), so zero in the displacement plot need not mean zero strain. |
| Stored energy in J | The sign of `Strain_energy_avg_s` is reversed to match storage. The cumulative trapezoidal integral of force against changes in length in metres agrees with the **change** in sign-adjusted energy to RMSE 0.076 and 0.111 J respectively. This is a consistency check on units and sign. Both use the calibration. Small negative numerical residuals near zero are retained. The published model omits hysteresis. |

The means below use each participant once. Q1 and Q3 are pointwise descriptive quartiles. They carry no prediction coverage guarantee. Elapsed-time playback maps the mean phase curve onto each condition's mean stance duration. Estimating an actual fixed-millisecond population mean would require a different aggregation. When elapsed time goes beyond a condition's duration, the 3D pose holds at toe-off and the numbers and forecast for that side disappear.

| Common 14 | Duration | Cycle | Peak of mean force (phase) | Mean of individual maxima | Max change | Max strain | Max energy |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2.5 km/h | 863.11 ms | 1,353.37 ms | 1,826.37 N (74%) | 1,928.10 N | 8.725 mm | 3.911% | 6.733 J |
| 5.0 km/h | 598.48 ms | 1,010.16 ms | 2,086.06 N (72%) | 2,143.26 N | 9.734 mm | 4.266% | 8.471 J |

The [3D leg](ACHILLES.md#rendering-and-geometry-checks) is a right-side illustration from BodyParts3D 4.0, The Database Center for Life Science (CC BY 4.0). The two views have their own deformed vertices, shared topology and a common projection scale. [Walking pose groups](GAIT.md) at approximately 2.7 and 5.6 km/h are separate sources matched by stance fraction. The force, length, strain and energy are all from the paired treadmill files. No EMG from the [12-week study](ACHILLES.md) is carried into this comparison. Between studies we preserve layer, phase and the close-up choice and clear the input value.

## Internal held-out-person evaluation

For person i exclude all their speeds from training. Let b(t) be the target mean across the other 13, m the mean of their individual source peaks and x the held-out source peak. The primary predictor is b(t) × (1 + x/m)/2. Average absolute errors over the 101 target samples within each person, then over people. Peak timing uses the first maximum, in percentage points (pp) of stance. An amplitude multiplier cannot move a peak. The ridge model fits each target sample on a standardized source peak with unpenalized intercept and penalty 3. The change rule adds the training sample's mean target-minus-source curve to the source curve.

| Method | 2.5 → 5 curve MAE (N) | Peak MAE (N) | Time MAE (pp) | People improved | 5 → 2.5 curve MAE (N) | Peak MAE (N) | Time MAE (pp) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Target mean | 426.61 | 614.42 | 3.64 | — | 418.64 | 499.78 | 4.64 |
| Half adjustment | 346.22 | 426.33 | 3.64 | 9 | 358.97 | 409.03 | 4.64 |
| Full adjustment | 305.96 | 407.92 | 3.64 | 8 | 317.53 | 389.10 | 4.64 |
| Individual source curve | 249.37 | 376.30 | 5.00 | 11 | 249.37 | 376.30 | 5.00 |
| Source plus mean change | 270.11 | 414.11 | 4.57 | 9 | 270.11 | 387.13 | 6.36 |
| Ridge | 322.46 | 420.10 | 3.14 | 9 | 342.69 | 408.01 | 5.93 |

- **Primary contrast.** Mean difference −80.39 N. Percentile limits −160.96 to −14.70 N from 10,000 paired participant resamples with fixed predictions (NumPy seed 251221). Error fell by at least 10%, the upper limit was negative and peak MAE decreased. The viewer enables only this direction and rule as an optional illustration. For use after evaluation the template and denominator use all 14 people. The input spans the observed integer range 609–3,590 N. It changes only the dashed force estimate. It has no effect on the anatomical mesh or simulated day.
- **Reverse.** A 14.25% reduction corresponds to −59.67 N, limits −140.61 to +8.70 N. The interval crosses zero. No reverse adjustment is available.
- **Pairing.** Under exchangeability, four of 9,999 random source permutations matched or exceeded the primary reduction, p = 0.0005 after adding one to numerator and denominator. The median shuffled reduction was −8.16%, central 95% −21.19% to +9.05%. The code precomputes the denominator excluding each candidate source and the target profile excluding each scored target. A unit test repeats the denominator calculation after every permutation. This tests pairing and cannot attribute its value to biology alone.
- **Strain.** Using source strain to estimate target strain reduced MAE from 1.063 to 0.931 pp in the primary direction. The mean change was −0.132 pp, limits −0.236 to −0.037. Ten people improved. Strain still shares the same relaxed-length denominator across speeds.
- **Post hoc influence.** Omitting one person and repeating all training folds gave 13.34–22.82% reductions. Twelve of 14 deletions passed all three criteria. Reverse transfers passed in one deletion. The intervals above hold the overlapping folds fixed. They omit variation due to retraining, new populations or new laboratory calibrations.

### Testing the missing middle condition

We withheld 5 km/h from the two endpoint estimates. The third file says 7.2w (2.0 m/s in the article). The Figshare description says 2.5 m/s. Its use below follows the diagnostic plan only. The direct 5 km/h comparator uses 13 other people's data at that speed. The target participant is absent from all training sets.

| Predictor | Curve MAE (N) | Timing MAE (pp) |
| --- | ---: | ---: |
| Direct | 426.61 | 3.64 |
| Slow only | 435.88 | 3.64 |
| Transition only | 470.89 | 3.29 |
| Linear mixture, weight 2.5 / 4.7 on transition | 443.52 | 3.43 |

The mixture came within 10% of the direct result but failed to beat both endpoints by at least 10%. We therefore expose two empirical speeds. Continuous speed interpolation, running, injury and rehabilitation outcomes remain untested.

### Check against the published values

The following comparisons use all available people at each speed and the maxima on their native sample grids. Parentheses show Tables 1–3 of the article. These values should be compared with individual peaks calculated before averaging, separately from the common-person viewer curves.

| File | n | Stance ms | Peak force N | Peak strain % | Peak energy magnitude J |
| --- | ---: | ---: | ---: | ---: | ---: |
| Slow | 14 | 863.11 (863) | 1,929.97 (1,930) | 4.07 (4.1) | 7.44 (7.2) |
| Ordinary | 15 | 601.10 (601) | 2,174.44 (2,174) | 4.39 (4.4) | 9.01 (8.8) |
| Transition | 15 | 477.84 (477) | 1,621.98 (1,616) | 3.63 (3.6) | 5.73 (5.66) |

The transition force discrepancy and the small differences in energy remain unresolved. We retain the archive values. The [locked specification](ACHILLES_SPEED_PROTOCOL.md) is an internal plan. No journal submission or independent replication is implied. In particular, the 12-week task and speed-transfer task have different clinical questions and different reference methods. An independent lab with repeated raw trials, independently measured forces and a separate calibration session would be needed to distinguish same-session repeatability from generalization.

## Reproduction

Use Python 3.12, NumPy, SciPy for the MATLAB reader, pytest and Node. Obtain only the pinned [CC BY 4.0 files](ACHILLES_SPEED_PROTOCOL.md#sample-and-transformation) in a private working directory outside the repository. The program checks the SHA-256 digests before loading. To regenerate the first manuscript input, use the [earlier workbook](ACHILLES.md) outside the repository as well.

```sh
python tools/evidence/achilles_speed.py /path/to/speed-files --check
python tools/evidence/achilles.py /path/to/pone.0255221.s001.xlsx --check --report /tmp/achilles_reference.json
python tools/evidence/achilles_paper.py --check
python -m pytest -q tests/test_achilles_speed.py
HWM_DENSE_STANCE=1 node tests/world_achilles.cjs
python -m pytest -q tests/test_pages_demo.py -k whole_body_achilles
```

The manuscript renderer verifies hashes of both aggregate reports and the displayed speed curves. Its tests compare every plotted coordinate with those curves. Without `--check`, the data reader writes the paired report and the JavaScript reference. Review changes in the aggregate artifacts before updating any manuscript hashes or using `achilles_paper.py --write`.
