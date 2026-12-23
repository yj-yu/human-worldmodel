# The clock seen in the trunk

A numeric clock can fit well while its animation does something quite different. With the same HAPT profiles and exactly the same poses, changing **when** the actor passes through each pose cut the mean error in the time distribution of rotation from **426 to 316 ms**. Comparing just the two centers of rotation would have shown a change of only **0.21 ms**.

This is a post hoc follow-up to [the first timing analysis](BED.md), with the same held-out observations. We saw the clock results before [recording the follow-up](BED_RENDER_PLAN.md) at `5b69e31` and fixing the new playback at `900e531`. There was no refit to the test signals. We have no evidence that these participants turned or reached toward a pillow the way this actor does.

## Where the clock goes

Let F(u) be the running fraction of accumulated **waist** angular speed in the training mean at normalized time u. The game has a path of rigid trunk orientations R(q), q from 0 to 1, implemented by composing a yaw in the room with the chest's yaw, roll and pitch. The initial animation set q = F(u) for lying down and q = 1 − F(u) for sitting up. This spends too little of the rotation near the ends. The chest turns toward the pillow while the person is already leaning back.

Measure angular distance between rotations U and V by the angle θ of their relative rotation. For the Frobenius norm, ‖U − V‖² = 6 − 2 tr(UᵀV) = 8 sin²(θ/2). The game accumulates these angles on 512 intervals in q and normalizes by their sum. Call the resulting increasing function A. Use q = A⁻¹(F(u)) with the same return convention inside the inverse. In the continuous strictly increasing case the resulting progress is exactly F. The actual path is flat near both ends. To keep the hands and feet moving continuously, join each endpoint to the first interior knot at least 1% of rotation away. A cubic matches zero speed at the endpoint and the slope of the inverse at that knot.

A separate [Node program](bed_render.cjs) reads the actor's registered section matrix, used to draw internal anatomy, at 401 equally spaced instants per direction. It also implements the old pose geometry at `5037a1b` and checks it against the same revised poses. Maximum axis discrepancy is below 3 × 10⁻⁸. [Python](bed_render.py) takes the angle using atan2 of the skew-vector length and trace minus one. Dropping alternate frames changes normalized progress by at most 0.0021 percentage points at common instants. This measures the animation, independent of screen perspective and playback frame rate.

| Motion | Before, mean absolute error vs F | After | Before, maximum | After |
|---|---:|---:|---:|---:|
| Lie down | 7.941 pp | 0.012 pp | 14.598 pp | 0.437 pp |
| Sit up | 7.653 pp | 0.014 pp | 14.597 pp | 0.438 pp |

The mean includes the 399 interior samples. All four total angular path lengths round to 2.477 rad. Agreement here measures implementation fidelity. The human comparison follows.

## Which clock is closer to the recordings?

Start the observed and proposed transfers at the same instant. The proposal has the typical training duration, 4.14 s down and 3.70 s up, unless stated otherwise. Use the raw 50 Hz cumulative knots of all 36 test bouts. Between knots interpolate linearly. Extend each curve at 1 after its final knot. For normalized rotation curves F and G, use the integral of |F − G| over time. This is the one-dimensional Wasserstein distance W₁ between the two distributions of rotation in time. Equivalently it averages the absolute difference between the times at which the same fraction of rotation is reached. Split a crossing interval into triangles. This calculation is exact for linear interpolation. At sample resolution, fractions of a millisecond should not be interpreted as sensor precision.

| Source | Down, ms | Up, ms | Mean, ms | With true duration, ms | Centroid gap, typical duration, ms |
|---|---:|---:|---:|---:|---:|
| Trunk, original | 438.4 | 413.7 | 426.1 | 308.0 | 288.7 |
| Trunk, revised | 318.4 | 312.9 | 315.7 | 131.6 | 288.5 |
| Input, separate | 318.3 | 312.9 | 315.6 | 131.5 | 288.5 |
| Input, pooled | 322.1 | 343.4 | 332.7 | 148.0 | 301.2 |
| Input, reverse | 336.2 | 463.0 | 399.6 | 186.7 | 369.2 |
| Constant speed | 365.3 | 373.3 | 369.3 | 237.0 | 309.1 |
| Minimum jerk | 445.3 | 349.4 | 397.4 | 244.8 | 309.1 |

Average repeat bouts within person and direction first. Average directions equally, then the nine people equally. Paired percentile intervals resample people, 5,000 draws, PCG64 seed 8064. Their uncertainty excludes training and post hoc choices.

- Revised minus original trunk is −110.4 ms [−153.7, −65.5], with 8/9 people lower. For down alone the change is −120.0 ms [−192.1, −49.5], for up −100.8 ms [−122.6, −75.3]. Moving the two test boundaries independently by zero or one sample either way gives a combined difference from −112.0 to −108.3 ms.
- With the actual duration supplied in hindsight, revised minus original is −176.3 ms [−204.0, −152.7], lower for 9/9. The drop to 131.6 ms for the revised trunk depends on knowing the future end time.
- Separate minus reversed input clocks is −84.0 ms [−143.9, −22.5]. Separate minus pooled input is −17.1 ms [−45.1, +10.3], lower for 5/9. The pooled clock uses a common duration of 3.83 s. Separate shape with pooled duration gives 325.4 ms. Pooled shape with separate durations gives 329.4 ms. Assuming true durations makes separate minus pooled −16.5 ms [−29.4, −3.0]. We have little evidence for superiority over pooling when duration is unknown.

## Why means missed the change

Let P and N be the positive and negative areas between the CDFs, both taken as positive magnitudes. W₁ = P + N. The absolute difference of the two mean times of rotation is |P − N|, by integrating the survival curves. Thus W₁ equals the centroid gap plus **2 min(P,N)**. A clock can be early in one part and late in another. For example, uniform rotation over [0,4] and over [1,3] has the same center at 2 s, yet W₁ is 0.5 s.

Averaging the decomposition after computing it per bout gives 426.07 = 288.69 + 137.38 ms for the old trunk and 315.67 = 288.48 + 27.19 ms for the new one. A timing test that measured only the centroid gap would miss almost the whole change. Neither measure ranks how natural the motion looks to a viewer. The duration-sensitive result still depends on annotated onset. The waist sensor and virtual trunk have different attachments. Normalization discards the amount, axis and sign of rotation and the experiment cannot measure limb anatomy, balance, muscle loads or the quality of getting in and out of a bed.

[Onset sensitivity](BED_ALIGNMENT.md) varies the two proposals’ shared start without altering the observed samples. At all offsets within 250 ms the revised trunk retains lower mean W₁, even when a different offset can be chosen for every movement.

## Reproduce

Use the [UCI 341 download, authors and licence](BED.md) with Python 3.11+, NumPy and Node 20+. The program checks the original ZIP and the frozen training asset before scoring. Omit `--check` to regenerate [the aggregate results and 101-knot samples for plotting](bed_render_results.json).

```sh
python tools/evidence/bed_render.py /path/to/hapt.zip --check
python -m pytest -q tests/test_bed_motion.py tests/test_bed_render.py
node tests/home_bed.cjs
```
