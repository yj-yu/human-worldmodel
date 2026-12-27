# Does a cued hand movement improve a short forecast?

[Plan committed before scoring](FINGER_GOAL_PROTOCOL.md) · [Python](finger_goal.py) · [Numerical tables](finger_goal.json) · [Glove data](https://doi.org/10.6084/m9.figshare.23502060.v1) · [Data descriptor](https://doi.org/10.1038/s41597-023-02738-3)

A known action label reduced mean absolute error by 6.3% relative to an otherwise matched regression at the primary horizon. **We kept the forecast out of the application.** The simpler rule of advancing one recent displacement was more accurate. Goal information appeared more useful at a longer horizon and during movement. The latter are secondary results in a single cohort.

## Reproduce

Download the CC0 1.0 archive `Data.zip` (603,917,869 bytes, [Figshare file 43081648](https://figshare.com/ndownloader/files/43081648)) to a location outside the repository. The reader checks its SHA-256 digest. Python 3.12 and NumPy suffice. Run from the repository root.

```sh
OPENBLAS_NUM_THREADS=1 python tools/evidence/finger_goal.py /path/to/Data.zip --check
python -m pytest -q tests/test_finger_goal.py
```

Omit `--check` to regenerate both files. Keep the raw archive private to the analysis. The published derivatives contain group values only. The test suite uses synthetic recordings to compare training statistics to a direct centered refit, change the future of a held-out recording, check duplicates, test sign counts and check the packed curves. It needs no participant downloads.

## Design

Muschter and colleagues recorded 63 adults aged 20–80 wearing a CyberGlove III on their dominant hand. Seated participants reproduced video cues. From the recalibrated release we read all 14,885 trials, trimmed extra frames in 110, and found no incomplete or nonfinite records. We removed all four files in two byte-identical pairs. No equal trimmed numerical trial spanned different people. All 63 people had all 40 actions. We retained 14,881 trials with 2–9 repeats per person and action.

At 39.6 Hz the primary 20-frame horizon is 505 ms. We used 989,905 eligible times, starting at sample 12 and stepping by four. For each held-out person a training clock describes the mean recent history and the mean upcoming change in each of twelve flexion channels. A common ridge fit adjusts this reference for the actual recent movement. Both regressions use the time since the recording started, its planned duration, the current posture and two previous displacements. Only the goal model knows which of the twenty cues of that duration was given. The cue comes from the experiment. Nothing in this analysis recovers a person's intention from spontaneous motion.

Training and evaluation average origins, trials, actions and people in that order. All repeats and cues of the test person are excluded before computing either clocks or regression coefficients. The primary paired difference across 63 people was −0.274° (goal minus blind). The 2.5th and 97.5th percentiles from 10,000 resamples of those people were −0.315° and −0.227°. Improvement occurred in 58 of 63 people. These resamples keep the fits fixed. They omit retraining uncertainty, calibration error and differences across labs.

## Absolute error, degrees

| Method | 253 ms | **505 ms** | 1,010 ms |
| --- | ---: | ---: | ---: |
| Keep current pose | 2.132 | 3.961 | 7.142 |
| Extrapolate velocity | 2.479 | 5.643 | 12.491 |
| Advance one four-frame displacement | 1.895 | 3.713 | 6.924 |
| Goal-specific future mean | 8.315 | 8.476 | 8.645 |
| Current pose plus goal-specific mean change | 2.390 | 4.247 | 6.882 |
| Regression with clock and duration | 2.211 | 4.335 | 7.491 |
| Regression with clock, duration and cue | 2.179 | 4.061 | 6.363 |

During movement defined strictly from the previous twelve frames, 138,343 origins contributed. Goal error was 5.440°, blind error 6.063° and one more displacement 5.694°. At the primary horizon including rest, the reduction relative to blind was 14.4% for individual finger cues, 8.6% for hand and wrist postures and 1.2% for functional grasps. A gain in a subset or at a different horizon cannot reopen the primary gate. The JSON reports all joints, fingers and actions. Its secondary `met` flags describe the same numerical inequality for context only. No subgroup is authorized by that flag.

## Exploratory wrist check

Wrist channels were excluded from training and scoring. We subsequently paired both calibration folders by full trial identity for B13–B16. For pitch, take frames 69–128 minus frames 0–19 within each person after averaging repeats. Compare signs for wrist flexion (B13) and extension (B14). Zero counts as neither sign.

| Channel and contrast | Offset-only release | Recalibrated release |
| --- | ---: | ---: |
| Pitch, mean B13 change | +18.89° | +2.20° |
| Pitch, mean B14 change | −55.08° | +15.49° |
| People with opposite pitch signs | 60/63 | 3/63 |
| Same comparison, frames 89–108 | 58/63 | 3/63 |
| Same comparison, frames 49–148 | 54/63 | 3/63 |
| Same comparison, last 20 frames as baseline | 60/63 | 11/63 |
| Yaw, opposite signs for B15 and B16 | 36/63 | 21/63 |

The two releases do not supply independent angle measurements. This check shows why using a released channel directly to orient a wrist can be misleading. There is no external simultaneous goniometer reference here. The [separate audit plan](WRIST_CHANNEL_PROTOCOL.md) records an observed mathematical pattern and a check across the remaining actions.

## Compact reference

The JS data contain no fitted forecast. Average repeats within person, then compute means and pointwise 25th and 75th percentiles across people at the same frame. The twenty-two channels follow `motion_channels.tsv`. For B13–B16 append the two matched offset-only wrist channels. Keep every third frame and the exact last frame. Store centidegrees as signed little-endian 16-bit integers, in time, statistic, channel order. Rounding contributes at most 0.005° at retained frames. Linear interpolation can miss faster structure. The last sample times are 197/39.6 and 395/39.6 seconds.

Group means describe no single hand. The middle 50% is a pointwise description of people after repetition averaging. The joint angles are glove-derived estimates, the contact and force histories are unknown, and a single forecast step cannot establish stable repeated rollout. In particular a mean grasp cannot be used to infer object dimensions, grip strength or clinical range of motion.
