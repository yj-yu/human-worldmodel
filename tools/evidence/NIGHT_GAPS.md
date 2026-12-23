# All completions of a partially scored night

[Post hoc plan](https://github.com/yj-yu/human-worldmodel/blob/640da1847867108b2d4505051a0d4dd6fa1033d6/tools/evidence/NIGHT_GAPS_PROTOCOL.md) · [Original study](NIGHT.md) · [Age comparison](NIGHT_AGE.md) · [Search](night_gaps.py) · [Aggregate results](night_gaps_results.json) · [Checks](../../tests/test_night_gaps.py)

We know the full and complete-record results. The hospital energy difference for Memory minus Duration was −0.236 in 22 participants and −0.059 in the 12 with every position scored. Could any assignment of the missing positions alone erase the gain **in the original group**?

## Fixed people and fixed forecasts

We kept all 75 eligible nights in 38 people at home, and all 22 placebo nights from 22 people in hospital. The original first six hours have 64 and 119 unscored half minutes. In the original masked analysis we omitted those positions from both predictions and observations. Here we use all 720 epochs of each simulated path. At each unknown observation we allow all five labels, including wake. The same completed observation is scored against every competing generator. Movement and unobserved times need not have a unique stage. This is a stress test.

An outcome has 60 coordinates, minutes in each stage within each half hour. It suffices to enumerate the unordered counts for the missing epochs in each block. For m unknowns the number is (m+4 choose 4). For a night, multiply across the affected blocks. The largest hospital search contains 4,953,375 vectors, from 33, 1 and 2 unknowns in separate blocks. The sum of the per-night search sizes is 211,101 at home and 5,897,382 in hospital. No label crosses block boundaries.

## Which contrasts can change sign?

For each difference, negative favors the first model. All scores are in the units of the occupancy energy score, minutes. First compare historical memory with run length and elapsed time. Then compare the observed age assignment in the post hoc model with the expected score under random reassignment or with the model that ignores age. The first age comparator averages scores after assignment. See the [separate anonymous mixture](NIGHT_MIX.md) for the distinction.

| Setting | Difference | Masked | Full-grid attainable endpoints | Number improved |
| --- | --- | ---: | --- | ---: |
| Home | Memory − Duration | −0.15113 | [−0.15277, −0.14899] | 25–26 of 38 |
| Hospital | Memory − Duration | −0.23597 | [−0.23811, −0.20590] | 15 of 22 |
| Home | Assigned age − random | −0.61131 | [−0.61830, −0.60628] | 27 of 38 |
| Hospital | Assigned age − random | −0.38900 | [−0.41338, −0.37078] | 19 of 22 |
| Home | Assigned age − Memory | −0.31183 | [−0.31809, −0.30656] | 22 of 38 |
| Hospital | Assigned age − Memory | −0.70898 | [−0.75282, −0.68398] | 17 of 22 |

Every attainable group difference stays negative. The hospital estimate of −0.059 from complete records falls outside the full-cohort range. Dropping nights can change membership, weights and scores. These results cannot attribute an effect to the process causing missingness. The endpoints are rounded, need not be jointly attained across contrasts, and do not imply every intermediate value is possible.

Absolute agreement remains poor. Assigning none or all of the unknown positions to stages 3+4 gives a recorded mean from 42.05 to 42.47 minutes at home and 65.64 to 68.34 minutes in hospital. On the full grid, Memory generates 32.68 minutes on average in both settings. Matching age generates 31.72 and 41.11. The mean shortfall in hospital is at least 24.52 minutes even with age. Absolute errors remain possible when a contrast improves.

## Computing attainable limits

For one night, write the empirical energy score as the mean distance to the outcome minus half the mean distance between independent path pairs. The second term does not depend on any missing labels on the full grid. A contrast of such scores is a weighted sum with both positive and negative weights.

Choose a feasible completion as an anchor. For a given simulated path let v be the vector from that path to the anchor, r its length, h a change in the outcome, Q = ‖h‖² and s = ‖v+h‖. For r > 0,

```text
D = s² − r² = 2 v·h + Q
s = r + D/(2r) − D²/[2r(r+s)²].
```

If every remaining h has length at most R and the length of v on unaffected blocks is f, then max(f, r−R) ≤ s ≤ r+R. Insert these two bounds only in the final denominator. D² is a quadratic form in the augmented coordinates (h,Q). Averaging the two matrices over the path bank bounds the mean distance at every candidate. Reverse the inequalities for negative model weights. A path at r = 0 contributes ‖h‖ exactly.

At each step we evaluate the true objective at a feasible anchor, retaining the best endpoint found. Eliminate a completion only if its best possible bound is already worse, with a 10⁻⁹ minute margin for floating point comparisons. Choose a remaining candidate with the most favorable bound as the next anchor. Evaluate small remaining sets directly. Termination follows from eliminating at least the anchor. Maximization uses the same search after reversing signs. These calculations use double precision, with no interval arithmetic guarantee.

Outcomes on different nights can be chosen independently, and averaging weights are nonnegative. Thus both endpoints of each participant's mean are attained by combining the corresponding night endpoints. Their means give the endpoints of the group difference. A participant always improves if the upper endpoint is negative and can improve if the lower endpoint is negative.

## Independent check with fractional labels

As an additional check after obtaining the integer results, allow the missing half minutes to be divided in any proportion among stages. Spread each unknown evenly as a new center, with mⱼ missing positions in block j. Every admissible shift has Q ≤ R² = Σⱼ mⱼ²/5. Let f be the norm on untouched blocks as above. For r > 0,

```text
Q f² / [2 r² (r + R)] ≤ s − r − v·h / r ≤ Q / (2r).
```

The tangent of the square root gives the right inequality. For the left, multiply the remainder by s+r+v·h/r. The product is Q−(v·h)²/r² ≥ Q f²/r² since h vanishes on untouched blocks. The multiplier cannot exceed 2(r+R). If it is zero the lower bound is zero and the norm is above its supporting plane. A zero-distance anchor contributes between 0 and R.

Average these bounds and combine model weights with the appropriate signs. The largest linear term is the sum over blocks of half the missing count times the difference between the largest gradient component and its mean in that block. Use R² for a positive upper coefficient of Q, zero otherwise. Reverse signs for the lower bound. This calculation works directly on all simulated vectors. It uses neither enumeration nor the search matrices.

All three upper bounds remain below zero even for fractional labels. Values are rounded outward. They enclose, and need not attain, the possible scores.

| Difference | Home outer bounds | Hospital outer bounds |
| --- | --- | --- |
| Memory − Duration | [−0.15320, −0.14856] | [−0.31071, −0.13330] |
| Assigned age − random | [−0.61869, −0.60590] | [−0.46964, −0.31559] |
| Assigned age − Memory | [−0.31853, −0.30613] | [−0.82825, −0.61121] |

## Reproduction and limits

With the [original files and packages](NIGHT.md#reproduce-locally), run

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python tools/evidence/night_gaps.py /tmp/sleep-edfx
pytest -q tests/test_night_gaps.py
```

The program checks all masked contrasts before verifying the aggregate file. Tests compare the search to exhaustive labeling, test zero distances and random fractional completions, and verify unequal numbers of nights. Uncertainty in training, simulations, recruitment or future people is outside these limits. Holding the finite bank fixed does not turn the results into clinical evidence. The calculation does not apply to conditional forecasts or switch timing, which depend on order.
