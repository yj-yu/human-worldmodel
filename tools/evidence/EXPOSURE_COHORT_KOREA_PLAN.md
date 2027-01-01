# Will the same model transfer to two Korean combination trials?

## What is already known

This is a **retrospective** evaluation. The US survey generator, response
equations and earlier clinical results are fixed. The
[four-study threshold check](EXPOSURE_COHORT_THRESHOLD.md) missed its
consistency rule. It motivated a background model estimated with control
arms only. We selected a pair of recent open full texts because their
protocols align, after searching Europe PMC for randomized empagliflozin
studies with HbA1c endpoints. This is a targeted comparison and makes no
claim of systematic review, blinding, independence between sites or
prospective registration.

We have the published documents including results. For this step
we inspected descriptive metadata, study methods, inclusion criteria
and the overall baseline tables. Freeze procedures here and estimates
in a separate commit before extracting the arm outcomes. Do not change
a study, endpoint, estimate or weighting rule after the comparison.
Report if a result proves unavailable.

| Publication | Trial | Design | Baseline source |
|---|---|---|---|
| [Lee et al., Diabetes Obesity and Metabolism 2026](https://doi.org/10.1111/dom.70386) | [NCT05566028](https://clinicaltrials.gov/study/NCT05566028) | 26 Korean centers, 172 randomized | [Table 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC12890737/), total 171 |
| [Lim et al., Diabetes Obesity and Metabolism 2026](https://doi.org/10.1111/dom.70669) | [NCT07076056](https://clinicaltrials.gov/study/NCT07076056) | 25 Korean centers, 230 randomized | [Table 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC13146161/), total 226 |

The second registry entry first appeared in 2025 after completion in
2024. Do not infer preregistration from its identifier. Both compare
fixed empagliflozin 10 or 25 mg against a concurrent control, all on
metformin and sitagliptin. Limit comparisons to week 24. Controls can
change therapy after that. The two papers are available under
[CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/).
Link to the originals. Store derived numerical facts with attribution.
Do not redistribute the papers, images, supplement or participant rows.

## Baseline transfer

Use the [earlier design](EXPOSURE_COHORT_LOCK.md), 100,000 candidates,
seed 124501, and common candidates across protocols. Apply the joint
generator's survey recruitment mix. Korean study location never assigns
a US group. No race or nationality term in the response equations or in
filtration. Preserve the fixed metformin scenario and default latent FPG,
unobserved response variation and non-smoking scenario. The simulator
has no sitagliptin coefficient or formulation effect. Treat these as
unmodelled on top of the metformin scenario. Apply the same weights in
all arms. No post-treatment data or arm-specific baseline imbalance will
be used to match populations.

1. Restrict the generator to its existing support, including age 20–79
   and FPG 75–260 mg/dL. Both trials allowed ages 19–85 and excluded FPG
   over 270. Use the final HbA1c windows 7–10% and 7–10.5%, respectively,
   BMI 18.5–40 and 18–45 kg/m² within model support and eGFR ≥45 in
   both. Do not simulate prior adherence, run-in, rescue, missing
   observations, changes to co-medications or other exclusions.
2. Match Table 1 across **all arms** by entropy balancing. Use age,
   recorded female fraction, BMI, HbA1c, fasting glucose and duration in
   years. Include average eGFR in Lee and the proportion below 90 in Lim.
   **Primary population** also matches the printed SD for age, BMI,
   duration, HbA1c, FPG and Lee's eGFR by treating the sample variance
   times (n−1)/n as the variance of an empirical distribution. Match
   Lim's proportion below HbA1c 8.5%. The binned targets have no extra
   tolerance. Report any infeasibility. If infeasible do not substitute
   the means-only analysis. Show effective N, largest weight and maximum
   absolute balancing error. Flag effective N below 500 or any weight
   above 1%.
3. For sensitivity, repeat with the means and sex plus the same renal
   margin, omitting SDs and the extra HbA1c bin. Repeat screening without
   balancing. Repeat the primary model separately with the pooled
   generator, candidate seed 124502 and direct measured FPG. Do not
   treat differences as race effects. Replication ablates neither
   treatment nor random effects.

## Training on control summaries only

For each of the [four earlier studies](EXPOSURE_COHORT_THRESHOLD.md)
recover the age, sex and other available baseline targets and original
weights. Take its published control mean HbA1c change as the working
shift μⱼ, even when a least-squares summary or a different denominator
was used for that outcome. Keep the disparity visible. Given σ, the
expected control rate below 7% is the weighted average of
Φ((7 − Bᵢ − μⱼ)/σ), with Bᵢ baseline HbA1c. Fit a single σ by minimizing
the equal-study mean of squared errors to the four control proportions
on the fixed grid 0.10, 0.11, …, 1.50 pp. Use the lower value on a tie.
No active rates, dose effects or Korean outcomes enter this fit.

For transfer, average **probabilities** across the empirical mixture of
the four control shifts at the fitted σ. This assumes exchangeability
of these protocols, not guaranteed across drug backgrounds, endpoints,
populations or durations. Use the same shift and SD distribution on
active and control. Keep the prior **zero drift and SD 0.60 pp** as
an untrained comparison. Also compare shift mixture with SD 0.60 and
fitted SD with zero drift. For training diagnostics, leave one **entire
study** out, fit σ on the other three and use only their three shifts
when predicting the held control. Report this diagnostic separately.
If the fit reaches a boundary, report it. Do not refit on this pair.

## Scores to fix in advance

* Primary test of this additional training is **arm rate MAE** for
  strict HbA1c below 7% at week 24. Compare trained mixture and original
  background on the primary population with linked responses. Give each
  trial one vote, and equal weight to its control, 10 and 25 mg arms.
  Require a lower arm MAE in **each** Korean trial and no increase
  overall in active-minus-control gap MAE to describe improvement in
  transfer. Both trials need the endpoint for that judgment. Give
  individual control and active errors and mean bias, plus RMSE.
* As a separate check repeat the individual-linkage question on the
  original SD and primary population. Compare gap MAE between linked,
  common mean, and product of the two marginals, retaining the same
  responses in distribution where appropriate. Call a result consistent
  only if linked beats both controls on each study. Also check the
  trained version. A shared mean is a useful comparator even if the
  detailed model fits the survey. Neither outcome identifies treatment
  effects for real people.
* Use reported full-analysis rate estimates at week 24. Take counts
  over their specified denominators when available. Otherwise use printed
  percentages, with no count reconstruction. If only a graph reports
  rates, use explicit numeric labels with a transcription check. Do
  not measure bar heights. Keep <6.5% as a secondary comparison under
  the same assumptions when available.
* Report active-minus-control **change** in HbA1c (pp) and FPG (mg/dL)
  at week 24 using the authors' primary analysis estimate. If a direct
  difference is available, use it and note any discrepancy from arm
  subtraction. Otherwise subtract comparable arm means. Keep methods,
  precision and interval estimates explicit. Include single −0.71 pp
  and null comparators for continuous HbA1c. Equal weights within and
  across studies. No post hoc significance tests.
* If the main tables report changes stratified by starting HbA1c below
  or at least 8%, compute linked estimates in those two strata,
  retaining the original weights within each stratum. Do not reconstruct
  an interaction from a graphic lacking numbers. This is descriptive.

Methods are informed by the distinction between
[context-specific evaluation](https://pubmed.ncbi.nlm.nih.gov/40108310/),
[virtual diabetes cohorts](https://pubmed.ncbi.nlm.nih.gov/40690490/)
and [training on linked outcomes](https://pubmed.ncbi.nlm.nih.gov/40229450/).
These are examples of different workflows. No parameters or external
performance claims are borrowed from them. This comparison is a model
check for research only. It does not support clinical decisions.
