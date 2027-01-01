# Where the apparent benefit of knowing blood reverses

[Original study analysis](EXPOSURE_PET.md) · [Secondary plan 7c8736e6](EXPOSURE_PET_POOLING_PLAN.md) · [Results](exposure_pet_pooling.json) · [Code](exposure_pet_pooling.py) · [Checks](../../tests/test_exposure_pet_pooling.py)

## Error cancellation

An integrated [¹¹C]glyburide PET budget predicts each tissue area as a
blood area times a partition. For every held-out volunteer, substituting
the observed second blood area while keeping the partition estimate
gives the earlier conditional liver-replacement model exactly. This
is a controlled change in the **information supplied** to the estimator.

Write b for log estimated / measured blood area, k for log estimated /
measured partition, and e for log estimated / measured tissue area.
Then e = b + k. Knowing blood changes e to k. With each error on a
natural-log scale, e² − k² = b² + 2bk. The substitution can therefore
**increase** absolute error when b and k have opposite signs and the
second term outweighs b² in magnitude.

| Site | Pairs | Mean b² | Mean k² | Mean 2bk | Mean e² | Opposing signs | Improved | Worsened |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Liver | 10 | .03876 | .02194 | +.02014 | .08083 | 3 | 7 | 3 |
| Kidneys | 10 | .03876 | .02911 | +.00319 | .07106 | 5 | 6 | 4 |
| Spleen | 10 | .03876 | .00958 | −.00332 | .04502 | 3 | 8 | 2 |
| Myocardium | 10 | .03876 | .06071 | +.02569 | .12516 | 2 | 9 | 1 |
| Pancreas | 10 | .03876 | .05385 | −.00550 | .08711 | 5 | 7 | 3 |
| Brain | 9 | .00803 | .06103 | +.01087 | .07993 | 2 | 7 | 2 |
| Muscle | 10 | .03876 | .04730 | −.00926 | .07680 | 5 | 7 | 3 |

Of 69 tissue–volunteer comparisons, 51 improved and 18 worsened.
These concern **ten volunteers**. No ties. All 18 deteriorations
occurred with opposing signs, which alone were insufficient to cause
a deterioration in seven more comparisons. A positive mean cross term
can coexist with individual cancellations. Blood from one scan appears
in every partition on that visit, so neither the cross term nor the
count establishes a biological mechanism. Brain has a different
complete-case set. The reduced mean b² in that row reflects exclusion
of a missing pair and cannot be attributed to the tissue.

## Can partial pooling reduce this error?

We reused the original scans with the original outcomes already known.
The [secondary plan](EXPOSURE_PET_POOLING_PLAN.md) fixed the fitting
rule and comparisons before learning weights. For each outer held-out
volunteer, fit the following predictor on all the others.

```text
log estimate = mean(log second) + w × (log first − mean(log first))
```

In the first task the inputs and targets are measured areas. In the
second they are partitions. Convert predicted partitions back to areas
using **measured** follow-up blood. Estimate a shared tissue slope w
by inner leave-one-volunteer-out least squares on log deviations,
with equal weights per tissue and bounds [0,1]. Fit blood separately
in the first task. Repeat the complete procedure after removing each
volunteer in turn. No retrospective selection by outer scores.

| Input | Weight rule | 7-tissue factor | MAE (SUV·min) | Direction |
|---|---|---:|---:|---:|
| Baseline | 0 · group | **1.18707** | 23.68 | 58/69 |
| Baseline | ½ | 1.19115 | 23.90 | 56/69 |
| Baseline | Fitted shared | 1.19412 | 24.71 | 55/69 |
| Baseline + blood | 0 · group | 1.13669 | 16.88 | 62/69 |
| Baseline + blood | ½ | 1.13567 | 16.30 | 61/69 |
| Baseline + blood | Fitted shared | **1.13431** | 16.20 | 61/69 |

The seven-tissue factor is exp(mean absolute log error) with equal
weights for the seven site means. The same weighting applies to MAE.
Directional counts have one contribution per available tissue pair.
The [full results](exposure_pet_pooling.json) also show w = 1 (paired
change) and diagnostic slopes per site. Neither task met the criterion
for shared weights. The full-set conditional advantage over group K
was −0.00238, but deleting one volunteer at a time moved it from
−0.01101 to +0.00350. It beat group K in eight of ten refits and the
half-weight rule in six. Baseline-only fitting won just one refit versus
the group estimate. Against group K, the conditional model improved
liver, kidneys, spleen and muscle but worsened heart wall, pancreas
and brain. The mean conditional weight on centered first-visit log K
was 0.266 (outer range 0.207–0.332). Conditional direction agreement
fell by one. **No change to the default model** follows from these
retrospective comparisons.

The nested fit used squared log loss. The primary endpoint used
absolute log loss to retain compatibility with the first analysis.
These losses need not prefer the same weight. The ten deletion refits
share data and describe sensitivity only. An independent paired study,
ideally with repeat blood measurements and a prespecified measurement
error model, would better test the value of the first visit.

## Reproduction

Use [the same external supplement](EXPOSURE_PET.md#reproduction).
No single-volunteer rows or identifiers enter the repository.

```sh
python -m tools.evidence.exposure_pet_pooling /tmp/glyburide-pet-s1.pdf --check
python -m pytest -q tests/test_exposure_pet_pooling.py
```

Checks include an alternative inner fit by rescaling centered logs,
agreement of both anchors with the previous aggregate analysis,
synthetic held-out perturbations, and the blood substitution identity.
The observed areas were adapted from [Marie et al. 2025, Table
S1](https://doi.org/10.1016/j.apsb.2025.03.030), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
This analysis concerns tracer signal. It cannot support dosing or
individual clinical inference.
