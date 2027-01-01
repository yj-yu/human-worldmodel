# Protocol for moving renal recovery to impaired groups

Freeze the route model and the analysis below **before retrieving the
additional curated urinary time series**. This follows the [case
review](EXPOSURE_PARTITION.md). Earlier publications, registry metadata,
pharmacodynamic results and some reported summaries have already been
examined, as have both renal plasma sets. The methods have been developed
using controls in other studies. The new endpoint check is retrospective.
It cannot provide patient-level validation or blinded confirmation.

## Primary question

For a single historical study event, can splitting clearance routes
improve the absolute error of unchanged empagliflozin recovered in urine
relative to the [linked route](exposure_partition.py) with the same
plasma inputs and total-clearance rule?

* Use the [aggregate curation](EXPOSURE_CURATED.md#attribution-and-files)
  at `14369f425c66c87e1a65e0aca561edc35fb839ea`. Read the cumulative
  urine amount and recovery files for Sarashina2014 (25 mg, PMID
  25199997) and Macha2014f (50 mg, PMID 23859488). Compare against
  [NCT01581658](https://clinicaltrials.gov/study/NCT01581658) and
  [NCT01907113](https://clinicaltrials.gov/study/NCT01907113)
  where the same outcome and interval are available.
* Match study, analyte, group, event, clock, tissue and units. Use the
  **last common collection endpoint from 24 through 96 h** in each
  study. Retain reported percent where duplicated as an amount. For
  amounts use molecular mass 450.91 g/mol and the group's event mass.
  No interpolation across missing collections. Report non-monotone
  series, summary-type differences and material conflicts. Do not mix a
  geometric registry summary with a plotted arithmetic series to fill
  omissions. If there is a conflict, retain the curated primary and
  show the registry as a sensitivity when definitions permit. Exclude
  radiolabel, metabolites, ambiguous analytes or time bases. Require
  both studies and at least two eligible impaired strata in each.
* Use the existing mild, moderate and severe strata. Exclude kidney
  failure and dialysis. Show normal groups separately. Keep the
  [earlier group eGFR values](exposure_revision.py) and plasma files,
  with mean parent levels at 1, 2, 6 h. No urine inputs for the primary
  endpoint. Use the existing clock alignment and units. Fasted prior,
  bounded entry (0.08, 0.02), order three, direct input. Multiply
  baseline total clearance by (eGFR / 100)^(1/3), then apply the route
  rule **once**. For linked use the earlier renal component times
  eGFR / 100. For fixed use 34.5 mL/min times that ratio. For varied
  use the fixed median with log SD 0.25, five nodes. Track projection
  onto the feasible interval. Change no prior or parameters in response
  to outcomes.
* Success requires the **varied** rule to beat **linked** on MAE in
  percentage points, weighting studies equally and groups equally within
  study. Also report signed error, per-study results, the fixed rule,
  multiplicative error for positive outcomes, latent 5–95% inclusion
  and interval widths. Include linked unchanged and linked renal-only
  sensitivity comparisons. A gain on one outcome does not establish
  better pharmacokinetics. Show plasma MAE / group maximum after 6 h
  through 24 h for the same support. These blood curves are known.

## Secondary checks

For all eligible groups with matched 4, 12 or 24 h collections compare
the corresponding 24 h cumulative and 4–24 or 12–24 h incremental errors
as in the [audit](exposure_split_audit.py). Keep the same log widths
(0.16, 0.10), including the simple ratio comparator. Only the 12–24 h
contrast is strictly after all observations.

Separately check transfer to Macha2014b hepatic impairment (50 mg,
exclude the earlier control), and Zhao2015 type 2 diabetes (single
10 or 25 mg events). Use the 24 h endpoint if available, eGFR reference
100 for both as a modeling convention, and no additional covariates.
No pooled decision with the primary analysis. If the endpoints are
missing or ineligible, say so and do not select replacement studies.
