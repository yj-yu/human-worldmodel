# Wrist pitch in two releases of CeTI-Age

[Check specified before the cross-action test](WRIST_CHANNEL_PROTOCOL.md) · [Code](wrist_channel.py) · [All 22 channels](wrist_channel.json) · [Independent check](wrist_pitch_check.py) · [Finger benchmark](FINGER_GOAL.md) · [Bilingual draft](../../docs/research/hand.html)

## Observation

In [CeTI-Age version 1](https://doi.org/10.6084/m9.figshare.23502060.v1), a positive constant per person times the **square** of the offset-only wrist pitch reproduces the recalibrated wrist pitch. This is a numerical finding about one published column. For a given constant, positive and negative inputs of equal magnitude have identical outputs. The output alone cannot specify a wrist rotation. The full multichannel record and the cue can contain additional information.

This relation was noticed while investigating the discrepancy between B13 (flexion) and B14 (extension) in the [finger study](FINGER_GOAL.md). We first looked at all four wrist exercises. We [recorded the audit plan](https://github.com/yj-yu/human-worldmodel/blob/91816ae/tools/evidence/WRIST_CHANNEL_PROTOCOL.md) before comparing the paired signals in the other 36 movements. This is an exploratory, within-archive check on additional tasks from the same people.

## Records and results

The [descriptor](https://doi.org/10.1038/s41597-023-02738-3) describes a brief initial calibration followed by a postprocessing step using population gains and cross-coupling corrections. The archive describes the 21st column as wrist pitch and the 22nd as wrist yaw. Read 198 rows for A/B and 396 for C. Match the same participant folder, movement, repetition and block across `kinem` and `kinem_recalibrated` before comparing samples. Remove every member of a pair of identical recalibrated files, as in the main analysis. Of 14,885 recalibrated paths, one had no offset counterpart. It belonged to the four duplicate copies and the other three were removed at the subsequent duplicate check. All **14,881** retained trials matched. No incomplete or invalid pairs remained.

Fit a separate coefficient for each person by least squares through the origin, using all 291,456 frames in 1,472 wrist trials across the cohort. For x in the offset-only release and y in the recalibrated release, compare the functions x, |x| and x². Apply each coefficient unchanged to the 13,409 remaining trials. A person passes only if every test observation is within 0.000001° of the recalibrated value. Negative counts refer to individual file values. They are distinct from the signs of **changes** from baseline in the finger study.

| Unseen actions | Trials | Frames | Negative pitch before | Negative pitch after | Within tolerance for x² |
| --- | ---: | ---: | ---: | ---: | ---: |
| A · finger exercises | 2,977 | 589,446 | 361,183 | 0 | 589,446 |
| B · postures | 2,985 | 591,030 | 375,274 | 0 | 591,030 |
| C · functional grasps | 7,447 | 2,949,012 | 1,798,344 | 0 | 2,949,012 |
| Total | 13,409 | 4,129,488 | 2,534,801 | 0 | 4,129,488 |

The largest pitch residual was 1.06 × 10⁻¹²° or less for x² (63/63 people). Linear and absolute-value maximum residuals were 38.82° and 34.05° (0/63 each). There were two distinct quadratic coefficients after rounding to eight places. All 63 had signed inputs on both sides of zero. We did not use participant metadata to interpret the coefficient groups. The negative control, wrist yaw, had 0/63 people within tolerance for x², with a 126.65° maximum residual. No other channel passed the same quadratic check for all people. The 12 non-thumb finger flexion channels used in the original forecast followed sign-preserving linear scaling to the same tolerance.

The independent program uses only Python's standard library, reads the CSV paths separately, uses a **single** B13 sample with |x| ≥ 2° to set the scale for each person and evaluates all 4,129,488 test frames. Maximum residual was below 5 × 10⁻¹⁴°. Both checks use the same released numbers. Correlated frames can test a mathematical identity but do not constitute four million independent samples for a population effect.

## Reproduction and interpretation

Use the pinned archive outside the checkout. Download and checksum details are in [the original analysis](FINGER_GOAL.md). Run from the repository root without Python's optimization flag.

```sh
python -m tools.evidence.wrist_channel /path/to/Data.zip --check
python tools/evidence/wrist_pitch_check.py /path/to/Data.zip
python -m pytest -q tests/test_wrist_channel.py tests/test_finger_goal.py
python tools/evidence/hand_paper.py --check
```

The first command can regenerate the report by omitting `--check`. Regenerate the draft only after reviewing any changed source digests. Maximum errors near roundoff can depend on numerical implementation.

The signal transformation does not establish a fault in the source code, an individual participant's movement or the accuracy of either calibration. The analysis neither changes the primary forecast nor reconstructs a ground truth. A signed optical or goniometric comparison and confirmation of intended channel semantics by the data authors are needed. The viewer offers a comparison and defaults to offset-only change for the cued wrist axis. It never silently takes a square root or chooses a sign for the user.
