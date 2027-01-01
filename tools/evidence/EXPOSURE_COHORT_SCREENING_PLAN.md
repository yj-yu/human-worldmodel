# Can synthetic recruitment predict who clears a trial screen?

**Retrospective plan.** We know the survey associations, calibration
checks, subgroup errors and trial outcomes from the [original
analysis](EXPOSURE_COHORT_PLAN.md). We also know the earlier simulation
counts and arm predictions. This document fixes a separate joint
eligibility check before computing weighted pass rates in the later
survey. The experiment cannot predict willingness, consent, exclusions
outside this list, treatment safety or any person's eligibility.

## Frozen rules

Use the ten fixed-dose designs in [the earlier specification](cohort_baselines.py)
and exactly [its numerical predicates](cohort_forecast.py). Check the
new implementation against each rule. Apply the generator's support.
Use the working eGFR floor of 45 (60 for NCT01193218). Respect the
strict lower BMI limits for NCT02589639 and NCT03351478. Exclude the
stepped design and all race and ethnicity labels from the predicates.
Do not imply that incomplete numerical rules reproduce registration,
protocol exclusions or investigator judgments. Do not use trial baseline
means, outcomes or participant-flow counts to match or weight candidates.

We compare the proportion passing **each entire rule** in the
[2021–2023 NHANES](https://wwwn.cdc.gov/nchs/nhanes/continuousnhanes/default.aspx?Cycle=2021-2023)
analysis subset against predictions derived from the earlier public waves.
The target is a later US survey subset under a set of filters. It is not
a count of participants in a recruitment database.

* Primary denominator is the same 201 fasting respondents in the
  [generator evaluation](cohort_validation.py), support-restricted to
  fasting glucose of 75–260 mg/dL. Use their fasting subsample weights
  for every rule, including those that do not use fasting glucose. Do
  not silently assign values to people missing that test. Separately
  use all 383 exam records with the phlebotomy weights for the six
  designs without an additional fasting restriction.
* Generate 512 independent innovation vectors per set of later
  demographic inputs, holding age, recorded sex and self-reported US
  survey group fixed. Use seed 240311, a second seed 240312 for
  Monte Carlo sensitivity, and the same draws across methods. The
  model files are frozen. No fitting on the later data.
* Compare the joint, pooled and independent generators on identical
  inputs. Also use 200,000 fresh joint recruits at the default
  demographic mix (seed 240313), and as a simple baseline use weighted
  empirical pass rates in the 2011–March 2020 training data. For the
  empirical baseline use the original laboratory bridges, restrictions
  and analysis weights. Hold those two baselines fixed for this check.
* Use continuous simulated values for the primary prediction. Test the
  fixed hypothesis that rounding simulated HbA1c and BMI to tenths,
  fasting glucose to whole mg/dL before comparing thresholds, can reduce
  error at inclusive cutoffs. Round halves up, keep eGFR continuous.
  Apply this only in a separate screen of the same joint draws. Keep
  the response equations and measurements unchanged. Do not search
  over rounding conventions or change the default.
* For each design, average pass/fail over the synthetic replicates of
  each respondent before combining with normalized survey weights.
  Report signed errors in percentage points. For the survey component
  compute pointwise 95% t ranges for the weighted mean of paired
  differences using masked strata and PSUs, zero influence for units
  outside the subset, and degrees of freedom equal to units minus strata.
  Treat calibration, fitted parameters and simulation as fixed in those
  ranges. Do not interpret ten overlapping rules as independent tests.
* **Main metric** equals the unweighted mean of the ten absolute errors
  in percentage points. Also report the largest absolute error, signed
  mean and number of lower absolute errors than each baseline. The
  descriptive check favors the joint continuous method only if both
  seeds beat pooled, independent and historical empirical rates on
  the main metric. Report discrepancies even when the average improves.
  No interval-based selection or per-design tuning.

## Limits and privacy

Do not report records, linked data, individual scores, very small cells
or PSU effects. Only the overall rule comparisons leave the analysis.
The ten rules overlap, share a population and cover part of each
protocol. The aggregate validation is separate from the interactive
simulator, where users can inspect every *synthetic* candidate and change
their screen. Keep synthetic identities and innovations fixed while
narrowing eligibility. Apply a screen before assigning arms. Screen
failures do not count as treatment failures. Do not replace exclusions
by top-up sampling or screen on post-treatment outcomes.
