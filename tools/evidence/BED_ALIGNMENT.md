# How much does a shared start matter?

We translated both versions of a movement together. The revised [rotation timing](BED_RENDER.md) retained a lower mean error than the original for **every assignment of onset offsets up to a quarter of a second** in this sample. At half a second the answer depended on whether a different offset could be used for each movement. The data do not supply real offsets or their probability.

[Plan](BED_ALIGNMENT_PLAN.md) recorded at `cbcb2ee` after the aligned results were known. [Computed ranges](bed_alignment_results.json) · [independent calculation](bed_alignment_check.json). This reuses the same nine UCI HAPT test participants, two movements each way per person. It adds no participants and changes no timing or graphics parameter.

## What moves

Each distribution puts unit mass on the time of rotation. The measured curve uses cumulative waist angular speed. The animated curve uses the cumulative angles between successive virtual trunk orientations. Each proposal begins at δ relative to the observation. Positive means later. Shift its full distribution including the tails, preserving the observed clip boundaries. Evaluate revised minus original Wasserstein distance W₁ in milliseconds, with negative values favoring the revision. The two proposals in a pair have the **same** offset and duration.

With typical training durations of 4.14 and 3.70 s, the sharp ranges below permit any offsets with |δ| ≤ r. For one shift, all 36 bouts use the same offset. For separate shifts, all 36 offsets can vary independently, even in response to the errors. The extrema refer to the equally weighted mean across participants after averaging repeats and directions. They are attained on these interpolated curves. They are not confidence intervals.

| Maximum offset | One shift, ms | Separate shifts, ms |
|---:|---:|---:|
| 0 ms | −110.4 to −110.4 | −110.4 to −110.4 |
| 20 ms | −112.2 to −107.9 | −115.3 to −104.9 |
| 50 ms | −113.9 to −102.8 | −121.2 to −96.0 |
| 100 ms | −114.5 to −90.0 | −129.1 to −79.4 |
| 250 ms | −114.5 to −46.4 | −145.3 to −31.1 |
| 500 ms | −114.5 to −1.3 | −155.5 to 18.0 |
| 1000 ms | −114.5 to 2.7 | −164.4 to 40.4 |
| 2000 ms | −114.5 to 8.4 | −164.9 to 44.4 |
| Any offset | −114.5 to 11.9 | −164.9 to 47.5 |

With one shift, an offset of −0.50 s still leaves a small advantage of 1.3 ms. At +0.50 s the advantage is 67.4 ms. At −0.55 s the ordering reverses by 1.4 ms. The offset sign matters and the difference need not vary monotonically. Increasing the *allowed radius* can only widen the attainable range.

## Where a reversal first becomes possible

For fixed radii, maximize the mean contrast and find the first radius making this maximum nonnegative. A uniform guarantee that needs no distribution shape follows from the triangle inequality. Each W₁ changes by at most |δ|. The difference changes by at most twice that. Half the zero-offset margin suffices as a lower bound on the critical radius.

| Duration rule | Triangle bound | Separate shifts | One shift |
|---|---:|---:|---:|
| Typical | 55.2 ms | 380–381 ms | 521–522 ms |
| Known afterwards | 88.2 ms | 445–446 ms | 558–559 ms |

The numerical brackets are conditional on piecewise linear interpolation of the 50 Hz observations and the game poses. The acquisition interval was 20 ms. None of these brackets locates the true beginning of a transfer to within a millisecond. No assumption about the actual offset distribution follows from the calculation.

## Why the extrema are attainable

For a probability rank p, write R(p) for observed time minus proposed time at that rank. Then W₁(δ) = ∫₀¹ |R(p) − δ| dp. Between consecutive knots in the union of the two sets of cumulative probabilities, both inverse functions are affine. A plateau makes different one-sided limits at one rank. Never join them with a sloping line. A uniform random rank on one interval produces a uniform residual on [a,b], or a point mass when a = b.

For a uniform component of mass m with a < b, its contribution to W₁ inside the endpoints is m ((δ − a)² + (b − δ)²) / (2 (b − a)). Outside, it is m times the absolute distance from the midpoint. For an atom use m |δ − a|. Each component thus has a quadratic or linear expression between consecutive residual endpoints. Summing with positive weights for revised and negative weights for original makes a continuous contrast with constant tails. The [implementation](bed_alignment.py) checks radius endpoints, all enclosed knots and all stationary points of the intervening quadratics. For separate shifts one can choose the optimizer for each movement independently. For one shift, first average the functions and then optimize.

## A time-domain cross-check

The [second implementation](bed_alignment_check.py) integrates the absolute **CDF** difference in seconds with each pair of start times. It uses none of the quantile inversions, quadratic coefficients or stationary points. A 1 ms grid alone could miss a maximum. Convexity of each individual W₁ as a function of shift controls this gap.

In an interval of length h, the revised loss is at most its chord. The original loss is at least both extended neighboring secants. Let a ≤ b ≤ c be the three adjacent slopes of the original loss. The possible deficit of the original below its chord at fraction u is at most h min((b − a)u, (c − b)(1 − u)). This is bounded by h(c − a)/4. Add that amount to the larger endpoint contrast for an upper bound throughout the interval. Evaluate one extra grid node at either end to supply both neighbors.

For the typical durations, separate shifts up to 380 ms give an upper bound of −0.105 ms on the maximum. At 381 ms grid values already attain +0.094 ms. The corresponding bounds at 521 and 522 ms for a shared shift are −0.031 and +0.026 ms. Values use floating-point arithmetic. The checks do not guarantee a physical resolution finer than the recordings.

## With hindsight

Let each proposal choose its own offset for each observed bout. A median of R minimizes its absolute error, while the mean aligns the rotation centroids. These answer a different question about shape. Each uses the whole observed movement. Paired descriptive intervals resample participants 5,000 times, holding the trained clocks fixed.

| Duration | Alignment | Original, ms | Revised, ms | Difference and percentile interval, ms |
|---|---|---:|---:|---:|
| Typical | Best possible | 295.7 | 163.4 | −132.3 [−192.8, −66.8] |
| Typical | Match centroids | 304.0 | 169.4 | −134.6 [−195.0, −68.4] |
| Known | Best possible | 285.1 | 90.4 | −194.8 [−215.9, −175.6] |
| Known | Match centroids | 295.0 | 92.1 | −202.9 [−226.2, −181.4] |

The revision has lower error for seven of nine people with typical durations under either hindsight alignment, nine of nine with known durations. These results concern normalized timing. They cannot validate posture, amount or direction of rotation, joint trajectories, comfort, balance or perceived realism.

## Method references

[Vallender (1974)](https://doi.org/10.1137/1118101) gives the relation between W₁ on the line and the area between cumulative distributions. [Huynh (2009)](https://doi.org/10.1007/s10851-009-0161-2) compares three-dimensional rotation metrics. The [earlier clocks](BED.md) include a quintic minimum-jerk profile as a reference. [Flash and Hogan (1985)](https://doi.org/10.1523/JNEUROSCI.05-07-01688.1985) studied arm movements. We make no assumption that a bed transfer obeys their model.

## Reproduction

Use the [UCI 341 data and licence](BED.md), Python 3.11+, NumPy and Node 20+. No person-specific outputs are needed in the repository.

```sh
python tools/evidence/bed_alignment.py /path/to/hapt.zip --check
python tools/evidence/bed_alignment_check.py /path/to/hapt.zip --check
python -m pytest -q tests/test_bed_alignment.py tests/test_bed_render.py
```
