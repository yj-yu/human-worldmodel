# Can a turn onto the bed be run backwards?

On 36 held-out movements a separate clock for each direction had a mean absolute error of **3.36 percentage points** of total waist rotation, versus 4.70 for the opposite clock run backwards. This is a comparison at matched fractions of a known interval. It leaves out errors in predicting the length of the move, so we report those separately.

## Source and boundaries

[Jorge Reyes-Ortiz, Davide Anguita, Luca Oneto and Xavier Parra, HAPT, UCI 341](https://doi.org/10.24432/C54G7M), 2015, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The UCI record and archive README list all four authors. The DataCite creator field merges two names. This is an independent adaptation covering integration, time normalization, aggregation and evaluation. Original signals stay out of the game and repository. [Park, Bold and Cha](https://doi.org/10.3390/s26196073) evaluated **classification** on windows from this cohort, including the contribution of the gyroscope. Here we use annotated beginnings, ends and known directions. We do not detect transfers.

- The 30 volunteers were 19–48 years old. A phone at the waist recorded angular velocity in radians per second at 50 Hz. Activity labels were manually assigned with video. No exact bed or joint coordinates are available from this signal.
- We used the official window participant lists only to assign people to groups. Training contained 42 sit-to-lie bouts (21 people, two each, 2.72–6.52 s) and 42 lie-to-sit bouts (20 people, two or three each, 2.46–5.60 s). One training participant had no lie-to-sit label. That participant contributes only to the available direction. Test covered nine other people, 18 bouts each way, two per direction per person (3.08–5.94 s and 2.28–5.56 s respectively).
- Labels 9 and 10 select sit-to-lie and lie-to-sit. Samples contribute the Euclidean norm of angular velocity times 0.02 s. This accumulates **path length in rotation**, so a turn and its undoing both advance the clock. Divide by the total and linearly interpolate cumulative progress at 101 evenly spaced points. No activity before or after a bout enters the primary analysis.
- In 642 pairs of consecutive labels from the same recording, the next start equals the previous end plus one. This supports inclusive ends. Neither the README nor bounds distinguish a zero from a one based index. Across 61 files the smallest start is 136 and the smallest margin after the last label is 631 rows. We used zero based inclusive bounds, then refit and retested all nine combinations shifting start and end independently by −1, 0 and +1 sample. This includes one based inclusive bounds. The primary difference below ranged from −0.518 to −0.281 points, versus reverse from −1.804 to −0.951.

## What the clocks predict

[Analysis plan](BED_PROTOCOL.md), repository revision `6672ffe`. [Training export](../../src/human_worldmodel/studio3d/assets/hwm_bed_motion.js) frozen at `459e367` before scoring test signals. The export uses pointwise training means with repeats averaged first. The clocks reach 55.9% of total rotation halfway through lying down and 48.6% halfway through sitting up.

The error is absolute at each of 99 interior fractions. Average within bouts first, then across bouts in each direction and person, then directions, then people. Reverse applies 1 − F(1 − u) to the opposite training direction. The pooled curve splits the difference between that and the direction-specific curve. Minimum jerk uses 10u³ − 15u⁴ + 6u⁵. The percentages refer to **accumulated rotation**. A camera observer cannot infer that percent from a still image.

| Clock | Lie down | Sit up | Both | Separate minus row, 95% interval | People favoring separate |
|---|---:|---:|---:|---|---:|
| Separate | 3.177 | 3.535 | 3.356 | — | — |
| Pooled | 3.602 | 3.889 | 3.745 | −0.389 [−0.715, −0.030] | 6/9 |
| Reverse | 4.721 | 4.671 | 4.696 | −1.340 [−1.946, −0.644] | 8/9 |
| Constant speed | 5.916 | 6.271 | 6.094 | −2.738 [−3.090, −2.395] | 9/9 |
| Minimum jerk | 7.068 | 5.253 | 6.161 | −2.804 [−3.194, −2.388] | 9/9 |

These descriptive percentile intervals resample nine test participants with replacement 5,000 times using PCG64 seed 8064. They omit training uncertainty. In the primary comparison with pooled timing, the sit-up interval alone reaches +0.225. Restricting each curve to the central 90% and renormalizing both axes yields 3.534 versus 3.959 points, −0.426 [−0.832, +0.038]. This smaller test group gives little precision on the advantage over pooling.

Typical lengths are training medians of person means, 4.14 s down and 3.70 s up. The paired pooled median across 20 people is 3.83 s. Mean absolute duration errors in seconds are 0.629 down, 0.572 up, 0.601 combined for separate, 0.648 combined for pooled, 0.736 for reverse. Separate minus pooled was −0.047 [−0.099, +0.011] s with six wins and one tie.

## After rendering

[The clock seen in the trunk](BED_RENDER.md) measures the rotation of the actor in the apartment at typical durations and with each actual duration supplied in hindsight. It uses the same nine test participants.

## Reproduce

From the repository root with Python 3.11+ and NumPy installed, download the [original ZIP](https://archive.ics.uci.edu/static/public/341/smartphone+based+recognition+of+human+activities+and+postural+transitions.zip) outside the repository. Both commands verify its SHA-256. Omit `--check` to rebuild.

```sh
python tools/evidence/bed_motion.py /path/to/hapt.zip --check
python tools/evidence/bed_study.py /path/to/hapt.zip --check
python -m pytest -q tests/test_bed_motion.py
```

[All scores, duration comparisons, central window and boundary shifts](bed_results.json). This analysis supports a choice of time parameter for illustration. It does not measure an avatar's orientation, anatomy, mattress and foot contacts, sleep, disability or risk. It offers no evidence about clinical monitoring or transfer safety.
