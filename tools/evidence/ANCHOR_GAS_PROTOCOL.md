# One measured gas ratio at the beginning of a recording

**Timestamped analysis plan, before fitting the added rule or scoring the
treadmill release.** This is a project log, not a registry entry. The
[two prior datasets and their performance](GAS_EXCHANGE.md) are already
known. The first is the fitting set. The second is a previously examined
stress test, not an untouched validation set. We inspected the treadmill
release description, headers, file counts, units, grouping and time formats
before this plan. We have not evaluated U or C in that release.

## Question

If this minute's oxygen uptake U is given, does a single observed ratio of
carbon dioxide output to oxygen uptake at the start of a run improve the
estimated output C later in that run? Does discounting the initial ratio
help relative to retaining it unchanged?

This is a conditional estimation task, **not a future forecast**. No new C
measurements after the initial minute may enter the primary estimators.
One calibration per uninterrupted sequence is more information than a
simulator has by default. It is a specific experimental input, not an
automatic personalization claim. Results cannot establish gas transport
in a particular cell or clinical accuracy.

## Data, scope and structure

1. Development and within-release leave-one-code-out testing on lateral
   walking, plus transfer to walking and tango. Use the two REDATA files,
   checksums and preprocessing in the [original plan](GAS_EXCHANGE_PROTOCOL.md).
2. Additional transfer on Carlo Massimo Biancardi (2020), *Cardiopulmonary
   excercise breath-by-breath data during locomotion in 6 healthy young
   subjects*, [Mendeley Data v1](https://doi.org/10.17632/vmwrtj29kr.1),
   [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Contributors
   Germán Pequera, Renata Bona, Artur Bonezi, Patricia Polero and Carlo
   Massimo Biancardi. Shared investigators and equipment, possible people
   overlap. No cross-source matching. Six codes do not support inference
   about a population or gait-specific performance.
3. The SHA-256 of the concatenated sorted lowercase SHA-256 hex digests of
   all 42 original workbook payloads, ASCII with no separators, must be
   `b483cd7e258ad10af6b9ed4405f124220f32fd6b48ebf5533a68163c5188aeaa`.
   Outer ZIP timestamps are immaterial. Use sheet 1 with t, VO2 and VCO2 in
   J, O and P and units s, mL/min and mL/min as in the legend. Accept
   numeric Excel day fractions converted to nearest second and text mm:ss.
   Start at row 4. Exclude empty clock rows. The headers match 41 files
   and 6,917 clocked rows across six codes. One workbook has a different
   schema, gas units and clock encoding. Exclude it regardless of values.
   Combine all available phases. Use the initial S-number only to group
   within this release. Keep no raw data, file identifiers, timestamps,
   locations, individual results or demographic fields in exports.
4. Same time bins as the original tests. Split at file boundaries, clock
   restarts and missing eligible minute bins. Take the first eligible bin
   of each continuous series as the anchor. Evaluate every subsequent
   eligible bin in order, without scoring the anchor. Use the same pairs
   as the original tests and verify that mechanically. Singletons do
   not supply targets. Record sequence counts and horizon summaries.

## Estimators and fitting

For each training fold fit r by weighted least squares through zero on
the current (U,C) pairs, exactly as the earlier ratio model. Let A be C/U
at the anchor, and h the positive integer number of bins since then.

- **Primary candidate** at h is U × [r + (A − r) × λ^h]. Choose λ on
  {0, 0.01, …, 1} by minimum training mean absolute error, breaking ties
  toward the smaller λ. Do not tune r, grid or λ on transfer recordings.
- **Primary comparisons** use the same targets and weights. Compare
  against rU (λ=0) and AU (λ=1), separately. Include the earlier
  default 0.85U and two-term oxygen-history model as descriptive checks.
- **Information boundary.** Also report U × (Cprev/Uprev) and U ×
  [r + (Cprev/Uprev − r) × λ] as explicitly repeated-measurement
  controls. These get the previous C every minute, so their performance
  is unavailable to a one-reading simulator. Do not use them to select λ.
- Reuse the earlier true one-minute forecast and C carry-forward as a
  separate treadmill replication. They get only previous U,C. Evaluate
  the earlier lag minus ratio comparison for all bins and for the
  previously defined ≥20% rises and ≥20% falls in U.
- Fit without each entire development code for its evaluation, including
  fitting λ. For both transfers fit once using all development codes. No
  subgroup normalizations, alternate initial times or post hoc subsetting.

## Reporting rule

Give each code equal weight, its files equal weight, and the included
targets within each file equal weight. Primary metric is mean absolute
error in mL/min. Report signed bias and root mean square error. Paired
differences are candidate minus comparator. Give the number of improving
codes, the delete-one-code range and a descriptive percentile interval
from resampling entire code effects with the original seed and algorithm.
Show horizons 1, 2–4 and ≥5, recalculating weights on each subset, and
repeat all-bin estimation with 30 s offset and equal breath weighting.
Suppress subgroup scores with fewer than five codes. Do not treat minutes
as independent people or report a test of significance.

Call the one-anchor advantage consistent only if **both** primary
comparisons reduce all-bin MAE and improve a strict majority of codes
in **each** main analysis. No default simulator change follows from this
test. Report failure and signs that reverse, including the full results
even if λ is at a boundary. The horizon and replication checks are
secondary. No result is a model for estimating someone's actual blood gas
concentrations.
