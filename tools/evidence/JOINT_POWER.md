# Calibrating sagittal joint power from level walking

[Plan, fixed in 977423c8](JOINT_POWER_PLAN.md) · [Results, including direction, joint, speed and work](joint_power_results.json)

A level-walking laboratory measurement from the same person helped on this treadmill. Whether learning the amount to transfer helped beyond direct addition remains unresolved. These are small-sample, within-study predictions of a median stride waveform. They need a same-speed power trace to personalize.

## Held-out person and grade

In the Reznick et al. dataset we held out each of ten people in turn. Only the other nine people's 0° and ±10° conditions were used to fit the reference and transfer rule. A personal input could use the held-out person's 0° trial. The targets were their ±5° trials at 0.8, 1.0 and 1.2 m/s. Thus the 60 test conditions include repeated observations within person. Mean absolute errors in W/kg give equal weight to phase, joint, direction, speed and person.

| Prediction | Overall | Hip | Knee | Ankle |
|---|---:|---:|---:|---:|
| Level group | 0.26162 | 0.26189 | 0.26862 | 0.25434 |
| Group midpoint | 0.20450 | 0.20186 | 0.20187 | 0.20977 |
| Interpolate angle, moment and duration first | 0.20345 | 0.20357 | 0.19824 | 0.20855 |
| Own level, unchanged | 0.22974 | 0.23146 | 0.24760 | 0.21017 |
| Midpoint plus full level deviation | 0.16630 | 0.16010 | 0.17736 | 0.16143 |
| Midpoint plus learned fraction | 0.16366 | 0.15852 | 0.17271 | 0.15975 |

- Learned correction minus group midpoint was **−0.04084 W/kg** (paired person bootstrap 95% interval −0.06746 to −0.02184, 10/10 better). This met the primary criterion. The relative reduction was 20.0%.
- Versus full transfer the difference was −0.00264 (−0.00677 to +0.00247, 8/10 better). The extra benefit of fitting six coefficients is uncertain.
- Swapping in someone else's level measurement increased error. With **both** people excluded from fitting, using the recipient's own trace yielded 0.16452 and the donor's 0.23756. Mean paired difference −0.07304 (−0.09450 to −0.05783), averaged over donors per recipient. This does not isolate anatomy from shared session, marker placement or instrumentation.
- Errors were larger at 1.2 m/s (0.19139) than 0.8 (0.13973). Average errors in peak generation and absorption magnitude were 0.29082 and 0.21787 W/kg. Positive and negative work magnitude errors were 0.05042 and 0.04612 J/kg using observed durations, 0.05406 and 0.04613 J/kg using predicted durations. The latter comparison includes a duration MAE of 0.063 s.

Intervals resample ten people, keeping fits fixed. Their training sets overlap. Secondary comparisons are descriptive. Scores apply to held-out predictions, separate from any viewer that refits the measured grid.

## Why reconstruct power?

Of 7,450 strides across 150 participant conditions, one had nonfinite inputs. In the remaining 7,449, all three first-axis power traces were zero for 755/4,524 training-condition strides and 435/2,925 withheld-condition strides. Their sagittal moment × angular velocity products were nonzero. Every other stride showed a negative inner product between these signals at each joint across the 148 interior phases. The sign and flat fields could reflect upstream conventions or processing. Their cause is unknown.

We used P = M × dθ/dt for **every** stride, with internal sagittal moments and radians, as planned. The mean ankle waveform at 1 m/s peaked positively at 55.7–57.0% of the stride, consistent with the push-off region in Fig. 3 of [the data paper](https://doi.org/10.1038/s41597-021-01057-9). Summed net work across three joints was greater at +10° than −10° in all 30 person-speed pairs. These checks support the orientation but cannot establish absolute accuracy. Using negated nonzero recorded power traces as a sensitivity target left seven complete people. The corresponding errors were 0.19340 for midpoint and 0.15026 for learned transfer (difference −0.04314, interval −0.07910 to −0.01871). Four cells lacked the optional force-based support estimate used for visualization. All 150 cells remained eligible for power.

This planar inverse-dynamics quantity can be positive or negative. It cannot be read as muscle oxygen consumption, metabolic energy, tissue load, impact injury risk or a clinical measurement of the viewer.

## Reproduce

Obtain the CC0 [normalized MAT archive](https://doi.org/10.6084/m9.figshare.14558184.v1) and [documentation](https://doi.org/10.6084/m9.figshare.14125814.v1) credited to Gregg, Reznick and colleagues. Keep the input outside the repository. The loader checks its digest. With NumPy 2.5.5, h5py 3.16.0 and pytest, run from the repository root.

```sh
python -m tools.evidence.joint_power_score /path/to/Normalized.mat --check
python -m tools.evidence.joint_power_verify /path/to/Normalized.mat
python -m pytest -q tests/test_joint_power.py
```

The verifier independently reads the raw strides and recalculates mechanics and held-out comparisons. Public results contain pooled statistics only.
