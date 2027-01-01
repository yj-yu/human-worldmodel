# Do the two formulations still track after one day?

Separate extension to the [through-24-hour results](EXPOSURE_REFERENCE.md).
Before scoring this extension the study designs, reference curves,
figure for Jiang and test profiles through 24 h are known. The test
TSVs have been downloaded and checked as byte strings. The readers
so far have parsed the times but skipped the test concentrations after
24 h. The studies overlap earlier analyses. This is a further numerical
holdback in those same studies with substantial prior knowledge.

## Freeze before inspecting the remaining test concentrations

Use the same two archived fasted trial pairs, [files, units and model
choices](EXPOSURE_REFERENCE_PLAN.md). Eligible times are 36, 48, 72 h
in Chen and 34, 48 h in Jiang. Reference readings are positive at all
five. Keep the early fits, learned coefficient and the two starts of
each 31-state model frozen at `92039685`. Advance the single-event
states to the actual times by a matrix exponential with the same
per-hour generator. Check positivity, sum of all amounts including
sinks and continuity with the 24 h archive. Reuse the empirical bank
without fitting any additional observations.

1. Freeze the same seven predictions, including all start combinations.
   Primary learned weight 0.7454051421 vs unadjusted, direct reference
   copy and fixed half. The remaining comparators guard against
   attributing the result to a specific mechanism.
2. Freeze three **additional-information** comparisons separately.
   They can use the now known test means through 24 h. At every later
   time multiply the measured reference by the test/reference ratio at
   24 h. Alternatively project the test arm alone by continuing the
   single exponential through 12 and 24 h. Finally, take the physical
   test path with the closer absolute error at 24 h (primary if tied)
   and continue it without changing its scale. Do not use any of
   these test observations to choose the primary fit.
3. Keep the after-day predictions in a new commit. Check the existing
   prediction and score digests before opening the test tail.

## Read and compare

Use one-to-one identical scheduled times only. List every reading and
signed error. Missing, negative, duplicate or unmatched times fail the
complete evaluation. Show MAE including any reported zero. Compute
exp(mean absolute log ratio) on strictly positive pairs only and list
any exclusions. Require at least one positive per study. Average times
within a study and average studies equally, taking logs before combining
factors. Do not pool with the earlier measurements. Count improvement
over a comparator only if both MAE and factor are strictly smaller.
Report every comparison to the learned rule, with no promotion of an
estimator from five points.

The [Jiang methods](https://pmc.ncbi.nlm.nih.gov/articles/PMC10377562/)
give a calibration range of 2–1500 ng/mL. Flag group means outside that
range. A calibration range cannot define the reliability of digitized
group means. No corresponding verified lower bound in Chen. Inspect a
common sensitivity dropping times where **either** arm falls below
2 ng/mL. Also probe absolute reading offsets to all later means of
an arm, independently ±0.5 or 0 ng/mL in Chen and ±0.05 or 0 in
Jiang (coarse and fine plot resolutions). Keep the early and 24 h
data fixed. Recalculate every method using a changed late reference.
Report the count of valid strictly positive settings and improvements
out of 81 combinations. These are scenarios, without probability weights.

Use this to ask whether later plasma can distinguish the two slow
return paths. Both paths offer predictions, not tissue measurements.
No inference about individual dosing, bioequivalence, safety or
clinical benefit is planned.
