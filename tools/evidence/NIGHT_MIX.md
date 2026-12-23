# Knowing someone's age versus knowing the cohort

[Post hoc plan](https://github.com/yj-yu/human-worldmodel/blob/2469092d11c393a62334df5442fa98f9138f5dac/tools/evidence/NIGHT_MIX_PROTOCOL.md) · [Original age comparison](NIGHT_AGE.md) · [Code](night_mix.py) · [Results](night_mix_results.json) · [Checks](../../tests/test_night_mix.py)

We asked if the age model actually benefits from knowing **whose age goes where**. Randomly reassigning ages is useful for a permutation check. But a generator without individual information could offer a distribution over all ages. How much does it matter whether we average before or after scoring?

## What differs between the two controls?

Take a two-person example with one number per night, 0 and 4. Suppose each age predicts the corresponding number with certainty. The matched energy score is 0. Scoring a random assignment gives 2 on average. The anonymous predictor puts half its mass at each number. Its score is 1. Both controls have the same average forecast distribution. Only the second conveys uncertainty about which age to use.

For one recipient, let Fₐ be the mean distance from the paths for age a to the observed night, and Dₐᵦ half the mean distance between independent draws at ages a and b. All quantities use that recipient's observed positions. Let wₐ be the frequency of cue a in the sample, one vote per participant. Draw one cue for each whole path. Random assignment uses the same cue for both draws in the spread term. The anonymous mixture draws cues independently.

- Mean score after random assignment = Σₐ wₐ (Fₐ − Dₐₐ).
- Score of the anonymous mixture = Σₐ wₐ Fₐ − Σₐᵦ wₐ wᵦ Dₐᵦ.
- Random minus mixture = Σₐᵦ wₐ wᵦ [Dₐᵦ − (Dₐₐ + Dᵦᵦ) / 2].

The last expression is a weighted sum of energy distances up to scale. It is nonnegative in expectation for these Euclidean scores. Its finite-simulation estimate can fluctuate. We enumerated all cue pairs. For the 32,768 draws per cue, each even-indexed draw was compared with its odd-indexed partner, starting at zero. The two cue orders were averaged. The same random uniforms across cues reduce numerical noise, while the two partners use independent uniforms.

## What does matching buy?

Lower scores are better. Occupancy energy is in minutes and scores a distribution over 60 coordinates. Changes use continuous ranked probability score (CRPS) in counts. The reported gain of matching over the anonymous model is the signed score difference, matched minus mixture. Negative values favor matching. Intervals use 5,000 participant resamples, with donor frequencies recomputed every time. Win counts compare individual mean scores. Monte Carlo SE uses 16 independent blocks.

| Sample | Score | Matched | Random | Mixture | Matched − mixture [95%] | Wins | MC SE |
| --- | --- | ---: | ---: | ---: | --- | ---: | ---: |
| Home | Energy | 36.991 | 37.602 | 37.335 | −0.344 [−0.640, −0.037] | 22/38 | 0.0043 |
| Hospital | Energy | 37.950 | 38.339 | 38.194 | −0.245 [−0.489, +0.033] | 18/22 | 0.0057 |
| Home | Switch CRPS | 18.860 | 19.383 | 19.184 | −0.323 [−0.873, +0.213] | 19/38 | 0.0118 |
| Hospital | Switch CRPS | 17.201 | 18.318 | 18.186 | −0.985 [−1.574, −0.308] | 15/22 | 0.0099 |

Against random reassignment, matching reduced energy by 0.611 at home and 0.389 in hospital. Giving the comparator access to the same age composition as a **mixture** accounts for 0.268 and 0.144 of those differences. That reduces the apparent gain by 44% and 37% respectively. The hospital interval crosses zero for the mixture contrast. The different comparisons answer different questions. This result does not invalidate the original permutation check.

| Restriction | People | Nights | Matched − mixture energy [95%] | Wins |
| --- | ---: | ---: | --- | ---: |
| Home, all six hours scored | 32 | 51 | −0.236 [−0.574, +0.109] | 18 |
| Hospital, all six hours scored | 12 | 12 | −0.154 [−0.456, +0.184] | 6 |
| Home, original age 25–95 | 35 | 69 | −0.299 [−0.557, −0.034] | 20 |
| Hospital, original age 25–95 | 15 | 15 | −0.121 [−0.420, +0.188] | 8 |

Restricting to complete records left intervals crossing zero in both settings. Both membership and the cue histogram change. No fitting uncertainty, multiplicity correction or formal replication is included. An anonymous benchmark uses information about the evaluated cohort. Future deployment with a different age distribution could yield different scores. These comparisons do not validate personal forecasting, the effect of aging, or an effect of waking someone.

## Reproduction

With the [local files and environment](NIGHT.md#reproduce-locally), run

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python tools/evidence/night_mix.py /tmp/sleep-edfx
pytest -q tests/test_night_mix.py
```

The script reads the frozen age fit and checks the matched and random scores in all six samples before comparing the aggregate output. The tests include enumeration of repeated donor pairs inside resamples. Only aggregate scores are committed.
