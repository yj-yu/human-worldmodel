# Can a distributed onset repair the early plasma errors?

Second round, retrospective. Commit `bc672645` contains the
[first transfer check](EXPOSURE_TRANSFER.md). Its outcomes may inform
development from here on. Neither repeating its scores nor simulating
people can provide independent replication. Keep all original results.

## Development

The first model had a hard 20 minute wait. It assigns zero concentration
at a time where another study already found circulating parent. Also,
typical early peaks are low, and the high-fat condition over-delays
the peak. The food and interaction comparisons favor a slower input
interpretation of the two mathematically equivalent fasted fits. Use
that branch to initialize the new fit. Check whether the ambiguity
persists. Retain both earlier branches as comparators.

* Pass oral input through two equal transit stages and then a first
  order absorption stage. Both transit time and absorption rate may
  differ after food. Preserve the two exchanging spaces, analytical
  AUC, positive amounts and conservation. No fitted dose-specific,
  ethnicity, ingredient, site or clock correction. Fit normalized
  shape to the **two** studies with plasma time data used so far,
  Sarashina and Jin (including fed). Use log and peak-normalized
  residuals to retain the tail without losing the initial rise.
* Scale the common fasted exposure to the median per-mg AUC∞ across
  the two original calibration studies and all eight first transfer
  studies with eligible AUC (count Jin just once). Use a geometric
  average of the Jin and NCT01451775 within-study fed/fasted ratios
  for the meal effect on extent. Estimate the peak statistic separately
  by the median study ratio Cmax/AUC∞ and geometric average of the two
  within-study food effects on that ratio. Keep the actual maximum
  of the simulated curve too. A mean of individual maxima can differ
  from the maximum of a mean curve. Do not distort drug mass, response
  or transfers to force both to match.
* Lock parameters, objective and per-mg forecasts before extracting
  the following outcomes. Include a dose-only rule from the first
  Japanese table (use first food ratios for the fed version). Preserve
  the slower, faster and single-space anchored models. No changes to
  urinary response coefficients based on these new plasma tests.
  Any later use of the repaired plasma curve to drive glucose needs
  separate checks.

## New tests

Articles and records are already public. We have searched metadata,
protocols, methods, headers and some abstracts. Individual files and a
bulk trial download are available. No claim of a prospective trial or
complete blinding. The following scores have not been calculated.
Select on reported conditions, units and endpoint availability before
comparing performance. Leave out under-specified arms and list them.
Use human adult group summaries only.

1. **Primary new comparison.** Mexican reference tablets in
   [PMID 42356460](https://doi.org/10.3390/ph19060842), 25 mg fasting,
   and [PMID 42653697](https://doi.org/10.3390/ph19081200), four
   separate immediate-release empagliflozin/metformin trials after
   breakfast. The protocols include 250 mL of 10% glucose solution.
   Assume each stated strength per administration unless the methods
   specify otherwise. Apply the fed model after the standardized meal,
   assume no interaction with metformin and keep that assumption
   visible. Do not estimate a patient effect. Report a separate row
   per study. Give the fasted article and the average across the four
   fed studies equal weight. These articles share investigators and
   procedures, so a narrow sampling interval would be misleading.
2. **Cross-check.** ClinicalTrials.gov comparison set, adult single
   administration of empagliflozin with metformin. Screen NCT01211197,
   NCT01672788, NCT01811953, NCT01844531, NCT01975220, NCT02028767,
   NCT02102932, NCT02106923, NCT02230995, NCT02266472, NCT02577315 and
   NCT05083949. Use immediate-release combinations with identifiable
   doses, fasted/fed state, absolute Cmax and/or AUC∞ for empagliflozin.
   List modified-release metformin comparisons separately. Include both
   fixed and loose combinations when eligible, using the **actual**
   totals per administration. Count each trial once after averaging
   over arms. Publication of the same study twice adds no evidence.
   Screen 2025–26 human bioequivalence articles found in Europe PMC
   for additional absolute endpoint summaries and flag inaccessible
   material. Keep these supplementary.
3. **New time points.** Extract means from the above Mexican figures
   if the marks, units and series can be verified. Prioritize the
   reference. For near-overlaps include an arm-blind sensitivity using
   the average of test and reference, or flag unresolved positions.
   Include early times at or below 1 h as a separate check. Include
   low values in linear errors if legible. No log transformation of
   zeros, BQL or unresolved points. Quantify extraction uncertainty.
   No adapting the training to these results.

Use exp(mean absolute log ratio) for positive AUC∞ and Cmax and
absolute time error in hours for Tmax. For time profiles use mean
absolute error divided by the maximum measured mean within each
condition and the same log metric on matched positive values. If an
old model predicts zero at an early time, show the miss on the linear
scale and start the log comparison at 0.5 h as before. Show signed
ratios. Aim to improve Cmax over both the original anchored exchange
model and dose rule and preserve AUC (multiplicative error at most
0.02 worse than the anchored model). Judge primary and cross-check
sets separately. Claim better curve prediction only with lower
peak-normalized errors both over all times and early (≤ 1 h) versus
**both** original exchange realizations. Report failures and sensitivity
to equally weighting trials rather than articles.

## Mechanism follow-up

Separately use the original trials to ask which joint AUC and peak
changes are physically compatible with only altered input extent and
clearance under stated absolute availability assumptions. Check the
renal parent mass balance and simultaneous glucose loss in the FDA
review of the probenecid study. These comparisons use known outcomes,
as do any experiments with alternate renal filtration and secretion.
Use independent interaction or glucose studies only after defining
their own eligibility, estimand and forecast. The project cannot infer
clinical efficacy, safety or dose choice for an untested compound.
