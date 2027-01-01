# Can plasma and urinary recovery improve together?

[Locked comparison, 51630514](EXPOSURE_RECONCILE_PLAN.md) ·
[Code](exposure_reconcile.py) · [Initial score](exposure_reconcile.json) ·
[Refined score](exposure_reconcile_refined.json) ·
[Regulatory source checks](EXPOSURE_ROUTE.md)

**Both study averages improved on both endpoints. Both severe groups had
worse plasma predictions.** The six compatibility checks pass in this
retrospective comparison. These groups motivated the changes and cannot
serve as independent clinical validation. No change to the default model.

## Inputs and comparison

[Sarashina](https://pubmed.ncbi.nlm.nih.gov/25199997/) and
[Macha](https://pubmed.ncbi.nlm.nih.gov/23859488/) studied empagliflozin
after historical single events of 25 and 50 mg. Use the three impaired
groups of each. Hold out 23 plasma measurements after the first day
(36/48/72/96 h with no 96 h plasma reading in the Japanese mild group)
and six 96 h percentages of unchanged parent recovered in urine.
See [curation and license](EXPOSURE_CURATED.md) for the group plasma
series from [Alejandro et al.](https://doi.org/10.5281/zenodo.18480677),
CC BY-SA 4.0. Use the same arithmetic recovery targets as the
[rate comparison](EXPOSURE_RATE.md). The small rounding differences in
the FDA table and geometric means in one registry are documented there
and in the [original source comparison](EXPOSURE_ROUTE.md). Urinary
parent drug and urinary glucose are separate endpoints.

* For plasma, compare the central disposition cell and 1/2/6 h draws
  to all 27 disposition cells and 1/2/6/12/24 h. The update changes
  both the prior and the length of the observed period. The forecast
  horizon is shorter with a later draw.
* For clearance, compare the linked renal partition to R proportional
  to g (indexed group eGFR divided by 100). Estimate the multiplier as
  the geometric mean of R/g in the **other study**, including its normal
  group. Preserve total clearance after the g^(1/3) law and the cell
  perturbation. Adjust the remaining pathway and first pass, retaining
  systemic availability. No point required projection to feasibility.
* Within a group average the post-day-one absolute errors, then average
  the groups equally in each study and the two studies equally. Bias is
  prediction minus observation. Factor is exp(mean absolute log error).
  Recovery errors are percentage points (pp) of the event mass. Plasma
  errors are ng/mL.

## Results

| Update | Plasma MAE | Bias | Factor | Recovery MAE | Bias | Factor |
|---|---:|---:|---:|---:|---:|---:|
| Original | 2.7794 | −2.7794 | 1.499 | 3.6360 | +3.3547 | 1.474 |
| Plasma only | 2.1501 | −1.1668 | 1.308 | 3.6167 | +3.2749 | 1.472 |
| Clearance only | 2.7829 | −2.7829 | 1.500 | 1.2192 | −0.5898 | 1.163 |
| Both | 2.1504 | −1.1667 | 1.308 | 1.1335 | −0.0254 | 1.150 |

The combined plasma MAE is 0.0003 higher than changing the plasma
experiment alone. This is inside the declared 0.10 tolerance. The
combined recovery MAE is 0.0857 lower than changing clearance alone.
Against the original calculation the reductions are 22.6% and 68.8%.
Apparent exposure MAE fell from 422.5 to 236.4 ng·h/mL and renal rate
MAE from 4.97 to 1.25 mL/min. Thresholds here are engineering comparisons.

| Study | Plasma MAE, original → both | Recovery MAE, original → both |
|---|---:|---:|
| Sarashina | 2.804 → 1.849 | 1.824 → 1.549 |
| Macha | 2.755 → 2.452 | 5.448 → 0.718 |

| Group | Plasma MAE, original → both | Combined residuals at 36, 48, 72, 96 h | Signed recovery error, original → both |
|---|---:|---|---:|
| Sarashina mild | 3.116 → 1.328 | +1.41, −1.22, −1.36, — | +2.312 → +1.133 |
| Moderate | 4.451 → 2.395 | +2.27, −2.84, −2.07, −2.40 | −0.844 → −2.504 |
| Severe | 0.844 → 1.824 | +3.96, +2.62, +0.20, −0.51 | +2.316 → +1.010 |
| Macha mild | 1.577 → 1.262 | +0.88, −0.64, −1.92, −1.60 | +6.580 → −0.112 |
| Moderate | 4.795 → 3.107 | −3.69, −3.64, −3.12, −1.98 | +5.167 → −0.861 |
| Severe | 1.893 → 2.988 | −2.53, −2.98, −4.00, −2.45 | +4.597 → +1.180 |

## Failure analysis

With proportional clearance, the wider prior and 1/2/6 h draws alone
give 2.883 ng/mL and 1.232 pp pooled. Adding only 24 h gives 2.247
and 1.158. In Japanese severe impairment, MAE jumps from 0.603 to
2.355 with that added draw. Including 12 h as well corrects some of
the overshoot. In Macha severe impairment the corresponding errors
are 2.348, 2.770 and 2.988 with persistent underestimation. A correction
with one sign across severe groups would push these cases in conflicting
directions. The two trials also differ in event mass and population.
There is no evidence here for selecting a panel per new subject.

The [five-term recovery decomposition](EXPOSURE_ROUTE.md#why-the-failure-matters)
is particularly informative for Japanese moderate impairment. The
−2.504 pp residual comprises −2.708 from clearance, −0.462 from area,
zero modeled covariance with a common rate, −0.162 after the collection
cut and +0.828 from the study summary gap. For Macha mild impairment,
the much smaller −0.112 residual combines −0.808, −0.305, zero, −0.081
and +1.082. Matching the endpoint can hide large component errors.

## Numerical checks

Replicate the center cell on the earlier order-three quadrature.
Follow the [bounded scrambled Sobol integration](EXPOSURE_INTEGRATION.md).
Use 3 templates × 27 cells × 8 scrambles × 6 groups × 2 partitions.
The 512-node run (3,981,312 paths) moved up to 0.229 ng/mL from the
128-node prefix. This triggered a 2,048-node run (15,925,248 paths).
Against its pooled 512-node prefix, the largest group changes were
0.063 ng/mL and 0.012 pp. All eight separate scrambles passed, though
one group could differ from the pool by 0.329 ng/mL on an individual
scramble. The largest unit mass discrepancy was 2.7 × 10⁻¹⁰. These
counts describe numerical work only.

```sh
python -W error -m tools.evidence.exposure_reconcile --out /tmp/reconcile.json
python -W error -m pytest -q tests/test_exposure_reconcile.py
```

The first command requires NumPy and SciPy and can take hours. It
preserves both resolutions, writing `/tmp/reconcile_refined.json` on
the instability trigger. The tests independently check sample separation,
the nested grid, center-cell agreement, scores and error identities.
