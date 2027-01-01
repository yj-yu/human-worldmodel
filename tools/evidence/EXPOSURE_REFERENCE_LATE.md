# After one day the two physical paths miss in opposite directions

[Plan fae68c9d](EXPOSURE_REFERENCE_LATE_PLAN.md) ·
[Lock 8d04b8c8](EXPOSURE_REFERENCE_LATE_LOCK.md) · [Earlier test](EXPOSURE_REFERENCE.md)
· [Full score file](exposure_reference_late_score.json) · [Evaluation](exposure_reference_late_score.py)

Five positive group means from the same two trials, all at the exact
scheduled times. There were no missing points or log exclusions. The
test concentrations after hour 24 were opened after the second lock.
We already knew summaries, graphs and earlier data. This is a small
extension within two studies, without independent subjects or a new
clinical validation cohort.

## Signed errors in ng/mL

Positive means too high. Both unadjusted physical projections come
from the same two early test draws. A was the primary solution.
B was closer at 24 h for both studies, yet it missed all five later
observations on the high side. A missed all five on the low side.

| Trial | h | Test mean | A | B | Learned | Half | Full | Copy | Early ratio | Empirical | 24 h ratio | 12–24 h decay |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Chen | 36 | 3.458 | −0.873 | +3.956 | +0.487 | −0.026 | +1.099 | +1.019 | +1.144 | +0.510 | +0.598 | −0.465 |
| | 48 | 2.306 | −1.537 | +3.660 | −0.004 | −0.701 | +1.043 | +0.989 | +1.081 | −0.337 | +0.679 | −1.368 |
| | 72 | 0.990 | −0.922 | +2.956 | −0.484 | −0.729 | +0.013 | 0.000 | +0.028 | −0.474 | −0.093 | −0.898 |
| Jiang | 34 | 10.200 | −2.235 | +9.023 | −0.374 | −1.031 | +0.356 | −0.300 | +0.260 | +0.911 | −0.057 | +0.059 |
| | 48 | 4.700 | −2.746 | +10.038 | −1.084 | −1.747 | −0.237 | −0.500 | −0.262 | +0.222 | −0.397 | −1.752 |

At 48 h in Jiang the two physical predictions are 1.95 and 14.74
against 4.70. The excellent 24 h learned estimate in the previous
test did not carry over. The residuals are consistent with an
inadequate slow return, a difference in elimination, or averaging
over different participants. The plasma record alone cannot choose
among them.

## Comparing both errors

Average over times per study, then equally across studies. The factor
is the exponential of the mean absolute log ratio. Lower is better,
with a minimum of one. The final column compares the learned adjustment
to each row across 81 absolute reading offsets (reference and test
independent per study, ±0.5 or zero in Chen, ±0.05 or zero in Jiang).
All 81 were positive. A win requires strictly lower MAE and factor.
A split means neither dominates. The counts describe sensitivity,
not probabilities.

| Method | MAE | Factor | MAE ≥2 | Factor ≥2 | Learned wins / comparator wins / split |
|---|---:|---:|---:|---:|---:|
| Learned | 0.527 | 1.233 | 0.487 | 1.114 | — |
| Half | 0.937 | 1.532 | 0.876 | 1.265 | 81 / 0 / 0 |
| A, no adjustment | 1.801 | 2.609 | 1.848 | 1.875 | 81 / 0 / 0 |
| Full | 0.507 | 1.141 | 0.684 | 1.202 | 27 / 51 / 3 |
| Copy | 0.535 | 1.148 | 0.702 | 1.208 | 27 / 48 / 6 |
| Reference × early ratio | 0.506 | 1.147 | 0.687 | 1.207 | 27 / 52 / 2 |
| Empirical, no reference | 0.503 | 1.210 | 0.495 | 1.113 | 4 / 58 / 19 |
| **Additional test data through hour 24** | | | | | |
| Reference × 24 h ratio | **0.342** | **1.116** | 0.433 | 1.136 | 9 / 63 / 9 |
| Extrapolate 12 and 24 h | 0.908 | 1.989 | 0.911 | 1.461 | 72 / 0 / 9 |
| Closest at 24 h (B) | 6.527 | 2.612 | 6.669 | 2.393 | 81 / 0 / 0 |

* The learned adjustment beat half and A. It lost to full, the early
  ratio and even the early empirical predictor on both criteria.
  Copying was worse on MAE but better on log error. Of the three
  strategies with **more test data**, scaling the reference by the
  observed 24 h ratio gave the lowest errors overall. It still needs
  a complete reference. A single test exponential fell too quickly.
* The Jiang assay calibration range is 2–1500 ng/mL
  ([methods](https://pmc.ncbi.nlm.nih.gov/articles/PMC10377562/)).
  Neither later arm mean falls outside. We could not verify the Chen
  assay floor. The ≥2 analysis drops only Chen at 72 h. Both readings
  there are 0.990, which strongly favors a copy on the log scale.
  Removing this point reverses the learned comparison with copy, full
  and early scaling. It also splits the comparison with the 24 h
  ratio. This sensitivity makes no assertion about the Chen assay.
* Using B for both modeled arms raises learned MAE to 1.513 (factor
  1.389). B for test and A for reference gives 17.646 (5.778).
  A for test and B for reference gives 2.980 (4.905). Unstable model
  ratios can amplify errors. Adjusted plasma points never change
  the 31 mass states. Do not identify a tissue amount from them.

```sh
python -m tools.evidence.exposure_reference_late_score
python -m tools.evidence.exposure_reference_late_score --sources /tmp/reference-means
python -m pytest -q tests/test_exposure_reference*.py
```

Derived data adapted under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
from Alejandro, Elias, Babaeva and König (2026), [Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677).
The archived measurements are group means converted from mol/m³,
rounded here for reproducibility. The results do not justify changing
an individual's medication or assuming equivalence.
