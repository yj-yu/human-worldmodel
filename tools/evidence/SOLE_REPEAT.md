# Transfer at a known number of comfortable passes

## What changed when the target was slower?

In 37 Brazilian walkers with at least eight right-foot comfortable passes, adjusting the influence of that foot's average path for the number of passes **reduced expected squared error by 5.46%** compared with a fitted constant fraction. The difference was concentrated at one or two passes. A fixed half fraction scored better than either learned rule when averaged over the five input sizes on the right. The data do not establish an optimal number of repeats or justify preferring the adaptive predictor for an individual.

The [plan at 84fba33c](https://github.com/yj-yu/human-worldmodel/blob/84fba33c9772faf2c6bb859220b53f7eef501968/tools/evidence/SOLE_REPEAT_PROTOCOL.md) followed the earlier [fast-target test and contact audit](SOLE_TRANSFER.md). We had seen the comfortable inputs and the metadata. The [training artifact at 0c32179e](https://github.com/yj-yu/human-worldmodel/blob/0c32179eae6d8af513c374b8c14c584c4a2c614c/tools/evidence/sole_repeat_model.json) was frozen before calculating slower Brazilian pressures or scores. A single missing-plate entry used three dashes instead of two. After a parse error, before scoring, both spellings were treated as unassigned. We checked the earlier outputs byte for byte. There is no reassignment and no post-score change to either rule.

## Training

Data are [Schreiber & Moissenet 2019](https://doi.org/10.1038/s41597-019-0124-4), [Figshare v8](https://doi.org/10.6084/m9.figshare.7734767.v8) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We used C4 self-selected comfortable walking and the C3 range of 0.8 to 1.2 m/s, paced by metronome. The [source eligibility and plate transformation](SOLE_PATH.md) admitted 138 and 106 contacts for the right foot and 126 and 86 for the left. None failed the additional geometry screen. We checked 474,932 force samples in 456 matched contacts against the ezc3d extraction. This tests computational agreement, not instrument accuracy.

| Foot | Paired people | Comfortable passes | Slower passes | Mean km/h | B | W | C | V |
| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| R | 34 | 120 | 102 | 4.20 → 3.54 | 79.22 | 36.48 | 66.92 | 66.35 |
| L | 30 | 96 | 83 | 4.21 → 3.59 | 70.10 | 36.90 | 52.43 | 54.72 |

B is between-person variance of comfortable means, W is the degree-of-freedom weighted within-person variance across comfortable passes, C is cross-condition covariance of the means, and V subtracts the estimated contribution of within-person variance from B. Each uses the inner product averaged over 81 stance knots and summed over two coordinates.

| Coefficient | Constant | 1 pass | 2 passes | 3 passes | 5 passes | 8 passes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| R | 0.845 | 0.651 | 0.791 | 0.852 | 0.909 | 0.944 |
| L | 0.748 | 0.572 | 0.717 | 0.782 | 0.844 | 0.884 |

Both rules add a fraction of the deviation from the source comfortable mean to the source slower mean. The constant rule uses C/B, the adaptive rule C/(V + W/k), clipped to [0,1]. The latter assumes common, independent additive errors and noninformative repeat counts. Higher reliability for a longer series is plausible. The training variance may be inappropriate in a second laboratory.

## Slower test in Brazil

We used the overground component of [Fukuchi, Fukuchi & Duarte 2018](https://doi.org/10.7717/peerj.4640), [Figshare v6](https://doi.org/10.6084/m9.figshare.5722711.v6) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The slow protocol targeted 30% below comfortable speed. The [target extraction](SOLE_TRANSFER_PROTOCOL.md) and [predefined geometry check](sole_audit.py) admitted 615 right comfortable and 583 right slower contacts, and 634 and 576 on the left. One left comfortable contact and one right slower contact were outside the broad position bounds. Earlier and current analyses use the same two laboratories and overlapping participants.

We held people fixed across k. For the right foot 37 people contributed 402 comfortable and 369 slower passes, with mean speeds 4.56 and 3.22 km/h. On the left 34 contributed 370 and 315 passes at 4.63 and 3.25 km/h. Each person's slower target is the mean of all their slower passes. The model receives only the selected comfortable passes, foot and k. There is no site calibration.

### Expected squared distance

We average over all k-subsets of a person's M recorded comfortable passes without replacement. For an affine predictor with slope a, let D be the squared loss using the mean of all M passes and s² the sample variance across them. The exact risk is

    R(k) = D + a² (1/k − 1/M) s².

The cross term disappears because a random subset mean is unbiased for the full recorded mean. For adaptive predictions D and a both depend on k. The formula is exact conditional on this finite set, including when the recorded passes are correlated. It cannot predict performance on the next chronological k measurements without further assumptions. [Tests](../../tests/test_sole_repeat.py) enumerate all subsets of small synthetic collections.

The table gives squared percentage points of heel-to-metatarsal span. The final column uses 10,000 participant bootstrap samples with fixed training parameters, paired across models and counts. The primary comparison is the equal-count average on the right.

| Side | k | Mean | Unchanged | Half | Full | Constant | Adaptive | Adaptive − constant [95%] |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| R | 1 | 146.85 | 249.87 | 138.82 | 237.96 | 195.69 | 157.44 | −38.26 [−74.02, −13.74] |
| R | 2 | 146.85 | 176.93 | 120.59 | 165.02 | 143.65 | 137.86 | −5.79 [−11.18, −1.93] |
| R | 3 | 146.85 | 152.61 | 114.51 | 140.71 | 126.30 | 126.89 | 0.58 [0.17, 1.12] |
| R | 5 | 146.85 | 133.16 | 109.65 | 121.26 | 112.43 | 115.50 | 3.07 [0.53, 6.03] |
| R | 8 | 146.85 | 122.22 | 106.91 | 110.32 | 104.62 | 107.77 | 3.15 [−0.15, 6.64] |
| R | All | 146.85 | 166.96 | 118.10 | 155.05 | 136.54 | 129.09 | −7.45 [−14.60, −2.66] |
| L | 1 | 138.47 | 127.50 | 96.06 | 122.57 | 100.60 | 95.63 | −4.96 [−16.42, 3.55] |
| L | 2 | 138.47 | 98.07 | 88.71 | 93.15 | 84.13 | 83.97 | −0.16 [−1.50, 0.93] |
| L | 3 | 138.47 | 88.26 | 86.25 | 83.34 | 78.64 | 78.55 | −0.10 [−1.12, 1.16] |
| L | 5 | 138.47 | 80.42 | 84.29 | 75.49 | 74.25 | 73.36 | −0.89 [−3.43, 2.25] |
| L | 8 | 138.47 | 76.00 | 83.19 | 71.07 | 71.78 | 70.04 | −1.74 [−5.10, 2.49] |
| L | All | 138.47 | 94.05 | 87.70 | 89.12 | 81.88 | 80.31 | −1.57 [−3.21, −0.46] |

Averaged over k the right difference was **−7.45 [−14.60, −2.66]**. The adaptive rule improved on the constant rule in 32/37 people. The left difference was −1.57 [−3.21, −0.46], with 30/34 improved. The feet and input sizes overlap. All secondary intervals are unadjusted. Without the geometry screen the corresponding differences were −7.29 [−14.25, −2.44] and −9.80 [−27.14, −0.60]. Absolute losses moved much more than these differences. Right mean-baseline risk changed from 146.85 to 190.42, and left constant risk from 81.88 to 134.69.

### What depends on averaging?

Fixed minus unchanged on the right had a full-mean term of −16.17 and a sampling term of −38.00 at k = 1, the latter shrinking to −1.43 at k = 8. For the left foot the corresponding terms were −3.56, −23.35 and −0.66. The total difference increased by 36.57 [15.06, 68.37] on the right and 22.69 [12.16, 39.80] on the left. This direction is algebraically guaranteed for a fixed slope in [0,1]. Neither difference changed sign. The reversal in the descriptive fast-walk analysis concerns a **different target and score**.

The second table gives √(mean expected squared loss) followed by the mean of the individual root losses, the latter estimated over 1,000 permutations with common prefixes. Both use ordinary span points. Averaging before taking the square root assigns greater influence to large deviations.

| Side | k | Mean | Unchanged | Half | Full | Constant | Adaptive |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| R | 1 | 12.12 / 10.31 | 15.81 / 11.45 | 11.78 / 8.83 | 15.43 / 10.57 | 13.99 / 9.71 | 12.55 / 9.01 |
| R | 2 | 12.12 / 10.31 | 13.30 / 10.51 | 10.98 / 8.47 | 12.85 / 9.47 | 11.99 / 8.83 | 11.74 / 8.67 |
| R | 3 | 12.12 / 10.31 | 12.35 / 10.08 | 10.70 / 8.31 | 11.86 / 8.93 | 11.24 / 8.40 | 11.26 / 8.42 |
| R | 5 | 12.12 / 10.31 | 11.54 / 9.69 | 10.47 / 8.17 | 11.01 / 8.48 | 10.60 / 8.07 | 10.75 / 8.21 |
| R | 8 | 12.12 / 10.31 | 11.06 / 9.42 | 10.34 / 8.06 | 10.50 / 8.17 | 10.23 / 7.83 | 10.38 / 8.02 |
| L | 1 | 11.77 / 11.13 | 11.29 / 9.43 | 9.80 / 8.85 | 11.07 / 9.05 | 10.03 / 8.58 | 9.78 / 8.70 |
| L | 2 | 11.77 / 11.13 | 9.90 / 8.60 | 9.42 / 8.60 | 9.65 / 8.17 | 9.17 / 8.06 | 9.16 / 8.09 |
| L | 3 | 11.77 / 11.13 | 9.39 / 8.26 | 9.29 / 8.50 | 9.13 / 7.81 | 8.87 / 7.84 | 8.86 / 7.80 |
| L | 5 | 11.77 / 11.13 | 8.97 / 7.97 | 9.18 / 8.41 | 8.69 / 7.50 | 8.62 / 7.66 | 8.57 / 7.52 |
| L | 8 | 11.77 / 11.13 | 8.72 / 7.80 | 9.12 / 8.36 | 8.43 / 7.32 | 8.47 / 7.55 | 8.37 / 7.34 |

### Limits

The overall improvement depends on how often each input size is used. At k = 1 the adaptive right risk was worse than always using the source slower mean, even though the mean of the individual root losses was better. At k = 8, fixed right risk was lower than adaptive risk. This experiment does not establish superiority to a fixed half fraction, which also has no learned slope. The two slower protocols used different speed instructions. The subject and marker placement were shared between conditions in each visit. All analyses condition on observed stance timing. A pressure centre under one foot does not specify the distribution over tissue. No paper has been submitted from this analysis.

## Reproduce

Keep the public input files outside the repository. Use Python 3.12, NumPy 2.5.5, SciPy 1.18.1 and ezc3d 1.7.3. See [source download](SOLE_PATH.md#reproduction) and [target download](SOLE_TRANSFER.md#reproduce) to populate the two directories. The [evaluation](sole_repeat_eval.py) rejects any alteration of the frozen coefficients. [All scores](sole_repeat_results.json) and the model are aggregate only.

```sh
python tools/evidence/sole_repeat.py /tmp/pressure-source --check
python tools/evidence/sole_repeat_eval.py /tmp/pressure-wbds --check
python -m pytest tests/test_sole_path.py tests/test_sole_transfer.py tests/test_sole_repeat.py
```
