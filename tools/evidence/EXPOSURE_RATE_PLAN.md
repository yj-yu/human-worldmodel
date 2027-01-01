# Lock for leave-one-study-out renal clearance calibration

[Failure and accounting analysis](EXPOSURE_ROUTE.md) ·
[Anchors and assay units](exposure_route_diagnosis.py)

The two studies and their outcomes are known. This **internal** review
addresses a failure discovered on them. Leaving a study out of estimation
does not make it an independent prospective validation. More complex
fits and adding study identifiers as features are out of scope.

## Candidate and scoring

1. Fit log R = a + b log g by unweighted least squares on all four
   group means in one trial. R is its regulator-reported renal
   clearance in mL/min over 96 h. g = indexed eGFR / 100. Estimate a
   second model with b fixed to 1. Also include the training normal
   mean scaled in proportion to g. Predict the three impaired groups
   in the *other* trial. Reverse trials. The test trial provides
   group eGFR and plasma at 1, 2, 6 h. No test clearance, urine,
   area, glucose, protein binding or control-arm observation is an
   input to the candidate. Use the existing linked, renal-only,
   fixed and varied estimators as comparators.
2. Keep the prior, total clearance power 1/3, entry bounds, finite
   flow operator, unit conversion and observation model of `04332736`.
   For a predicted effective rate R, use the fixed split with center
   R / g. Report posterior rates, projection and any change to plasma.
   Do not fit recovery or AUC. Exclude kidney failure and dialysis.
3. Co-primary criteria for the free-exponent fit are lower MAE than
   **both** linked and renal-only on reported R and on the previous
   96 h curated percentage. Require no rise over linked of more than
   0.10 percentage points in the earlier normalized plasma metric.
   Average impaired groups equally within equal-weight trials. Show
   absolute and signed errors by study, multiplicative error, any
   within-study deterioration, the simpler b = 1 fit and the normal
   anchor result even when pooled conditions pass. Do not choose a
   deployment default from these two folds.

## Diagnostics

* Compare renal rates alone to a filtration reference using unbound
  fraction 0.138 and the indexed eGFR at 1.73 m². Also examine a
  fixed-exponent fit scaled by reported 90 min unbound fractions,
  which requires an additional test measurement. Neither comparator
  identifies tubular mechanisms.
* Perturb test eGFR ±10% and drop each training group in turn. For
  training summary uncertainty, use independently sampled positive
  group means with lognormal CV = reported within-group CV divided
  by √n. Match arithmetic means, 4096 draws per trial, seed 124553.
  Use the held-out R metric. Keep outcome summaries fixed. This is
  a sensitivity analysis under assumptions, with neither participant
  sampling nor coverage claims.
* Additionally show the change under order five for the earlier
  linked and varied circulation grid. A numerical effect can change
  a score. Retain order three as the protocol comparison.

New clinical literature or data used to motivate further models must
be distinguished from the evidence used for evaluation.
