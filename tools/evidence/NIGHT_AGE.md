# Does a sleep generator use the right age?

[Anonymous comparison](NIGHT_MIX.md) · [Full-grid checks](NIGHT_GAPS.md) · [Post hoc plan](NIGHT_AGE_PROTOCOL.md) · [Age fit](night_age.py) · [Frozen weights](https://github.com/yj-yu/human-worldmodel/commit/552ac25ec96ade00fdeae6ea0b5e4623ca06ae75) · [Reassignment](night_reassign.py) · [Results](night_age_results.json) · [Tests](../../tests/test_night_reassign.py)

The [first comparison](NIGHT.md) had already identified poor agreement for slow-wave sleep in the external sample. We used that observation and the age distributions to design this follow-up. Neither evaluation set is new. We tested one continuous age feature per current stage in Memory with age rounded to the nearest five years and clipped to 25–95. There are no age-specific training subsets. The transition model is refitted jointly. R&K stages 3 and 4 are combined.

Using the local [Sleep-EDF Expanded 1.0.0](https://doi.org/10.13026/C2X676) data and environment [described here](NIGHT.md#reproduce-locally), run

```sh
python tools/evidence/night_age.py /tmp/sleep-edfx
python tools/evidence/night_reassign.py /tmp/sleep-edfx
pytest -q tests/test_night_reassign.py
```

The scores average nights within participant then participants within setting. Predictions use the same 32,768 random paths per distinct cue across recipients, generated from common uniforms. The matched score averages the diagonal of a square matrix of recipient and cue-donor scores. The random score averages all cells, including the diagonal. This is exactly the expected score over all random reassignments. We use 19,999 sampled permutations only for the tail check. The anonymous age mixture could yield a different score.

## Assignment versus overall performance

Lower is better. The primary score measures six-hour time allocation (energy, in minutes). Conditional log loss uses natural logs and switch CRPS is in counts. The intervals are paired descriptive bootstrap percentiles with 5,000 participant draws on both axes. The p column is the one-sided permutation fraction with a plus-one correction. Tests assume exchangeable assignment under the null. Related scores and subsets are unadjusted.

| Setting | Score | No age | Matched | Random | Matched − random [95%] | MC SE | p |
| --- | --- | ---: | ---: | ---: | --- | ---: | ---: |
| Home | Energy | 37.303 | 36.991 | 37.602 | −0.611 [−0.939, −0.256] | 0.0028 | 0.00010 |
| Hospital | Energy | 38.659 | 37.950 | 38.339 | −0.389 [−0.623, −0.121] | 0.0040 | 0.01420 |
| Home | Log loss | 0.41405 | 0.41346 | 0.41543 | −0.00197 [−0.00288, −0.00101] | — | 0.00005 |
| Hospital | Log loss | 0.38923 | 0.38829 | 0.38931 | −0.00102 [−0.00189, −0.00014] | — | 0.02365 |
| Home | Switch CRPS | 19.365 | 18.860 | 19.383 | −0.522 [−1.093, +0.027] | 0.0058 | 0.04835 |
| Hospital | Switch CRPS | 17.532 | 17.201 | 18.318 | −1.117 [−1.727, −0.403] | 0.0094 | 0.00395 |

At home, 27/38 matched scores beat the same person's mean across assigned ages. The contrast against simply ignoring age was smaller, −0.312 [−0.647, +0.030] with 22/38 improved. In hospital these counts were 19/22 and 17/22, with −0.709 [−1.176, −0.226] against ignoring age. The two quantities differ because randomly assigning ages from the hospital sample already improved its mean energy score by 0.320 relative to Memory. At home it worsened that score by 0.299. This prevents attributing all of a change between fits to assignment.

## Sensitivity to eligibility

The donor distribution is rebuilt within each subset. The two restrictions are applied separately to the original sample.

| Setting | Restriction | People | Nights | Matched − random energy [95%] | p |
| --- | --- | ---: | ---: | --- | ---: |
| Home | Complete first six hours | 32 | 51 | −0.499 [−0.876, −0.114] | 0.0023 |
| Home | Original age 25–95 | 35 | 69 | −0.522 [−0.810, −0.220] | 0.0002 |
| Hospital | Complete first six hours | 12 | 12 | −0.248 [−0.566, +0.113] | 0.0975 |
| Hospital | Original age 25–95 | 15 | 15 | −0.228 [−0.511, +0.088] | 0.1256 |

The hospital assignment estimate became less negative and its interval included zero in both checks. These smaller samples have narrower age coverage or more complete scoring and different participants. This analysis cannot separate those explanations or isolate age from other correlates.

## Absolute agreement

Minutes are averaged over available positions in the first six hours. MAE compares each person's recorded mean with that person's model expectation. It does not score a single simulated night. For random ages we average errors across donors after scoring each assignment separately.

| Setting | Stage | Observed | No age | Matched | Random | MAE no age | MAE matched | MAE random |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 3+4 | 42.05 | 32.64 | 31.67 | 31.68 | 28.71 | 23.80 | 29.58 |
| Hospital | 3+4 | 65.64 | 32.60 | 40.99 | 41.01 | 41.22 | 34.42 | 37.98 |
| Home | W | 48.33 | 63.50 | 63.27 | 63.27 | 29.68 | 28.66 | 30.08 |
| Hospital | W | 41.11 | 62.20 | 54.19 | 54.16 | 34.19 | 28.96 | 31.39 |

In the complete subset, matching leaves each predicted cohort average exactly unchanged relative to random reassignment. Each cue contributes once either way. Averaging absolute errors can still reward matching. With missing positions the predicted mean also depends on the recipient's mask.

An association is visible despite sizeable residual errors. Even after adding age, the model missed almost 25 minutes of mean slow-wave sleep in hospital. It cannot predict an individual's sleep or what would happen as someone grows older. A new independent study with comparable age coverage, scoring practices and missingness is needed.
