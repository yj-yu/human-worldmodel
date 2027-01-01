# Can an additional laboratory measurement narrow kidney scenarios?

**Question.** When a virtual participant has no known filtration value
and no serum creatinine, how much does a blood urea nitrogen (BUN)
measurement narrow the plausible range of **same-visit creatinine-based
eGFR**? The project uses eGFR in both apparent clearance and response.
A [paired simulation](EXPOSURE_COHORT_MATCHING.md) changed the sign of
an exposure contrast after holding eGFR and BMI fixed. This gives a
specific reason to study missing eGFR. BUN also depends on fluid status,
protein intake and other processes. It cannot substitute for a filtration
test or identify an individual's pharmacokinetics.

## Scope and time separation

This is a **retrospective** auxiliary task. We have seen eGFR summaries
in the [generator](EXPOSURE_COHORT_LOCK.md), used eGFR when masking
[fasting glucose](EXPOSURE_COHORT_FASTING.md), and inspected the
codebooks including the instruments and units. No score from masking
eGFR and predicting it with BUN has informed this plan. Freeze the
plan, all fitted coefficients and evaluation code before computing
these scores in either comparison period. Publish both results.
Do not retune on those scores. Do not change historical trial predictions
or the generator.

Train on NHANES 2011–12, 2013–14, 2015–16 and 2017–March 2020. Compare
with August 2021–August 2023 and, separately, 2007–08 pooled with 2009–10.
The latter is a backward check. Use [pinned public XPT files](cohort_sources.json).
Never check in row data, identifiers or individual scores.

1. Use the same adult diabetes proxy and baseline definitions as the
   [survey fit](EXPOSURE_COHORT_FIT.md). Age 20–79, diagnosis from age 20,
   reported diabetes with known onset, no known pregnancy, height 130–208 cm,
   BMI 18–48 kg/m², HbA1c 6.5–10.5%, known recorded sex, positive examination
   weight (phlebotomy weight in the later cycle). Keep people with serum
   creatinine ≥0.2 mg/dL and finite positive BUN. There is no fasting
   requirement. **Remove the eGFR range exclusion** before fitting or scoring.
   Report missing BUN, and the number and weighted fraction outside the
   30–135 mL/min/1.73 m² simulator range. The proxy cannot confirm diabetes type.
2. Calculate the target using [2021 CKD-EPI](https://pubmed.ncbi.nlm.nih.gov/34554658/)
   without race and the existing creatinine bridge. Age and recorded
   sex enter the target itself. Always compare with an age and sex
   baseline. The target is a formula result. Measured GFR is unavailable.
   Exclude serum creatinine and everything derived from it from the features.
3. Use LBXSBU in mg/dL. Harmonize to Cobas 6000 as in the
   [pre-pandemic codebook](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/P_BIOPRO.htm)
   and [later bridge](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/BIOPRO_L.htm).
   For 2007–16 apply `0.9992 × BUN − 0.4484`, leave 2017–March 2020
   unchanged, and use `0.09386 + 1.021 × BUN` in 2021–23. The early bridge
   is an assumption for older releases. The units follow the LBXSBU
   variable label and the conversion to mmol/L. Report a sensitivity
   analysis on the same evaluation sets using the as-released BUN and
   creatinine values, keeping fitted coefficients fixed.
4. Use WTMEC2YR or WTMECPRP with factors 2/9.2 and 3.2/9.2 in training,
   WTPH2YR for the later period and WTMEC2YR/2 for the backward check.
   Normalize within period. Use all masked strata and PSUs for variances,
   including units with no eligible participants.

## Models and decision

Fit weighted smooth quantile regressions at 10%, 50% and 90%. Fit each
quantile separately on `(eGFR − 85)/25`. Use pinball loss with the
positive part replaced by a softplus of scale 0.5/25 and a ridge
penalty `0.5 × 2 / effective_n` on the squared coefficients excluding
the intercept. No tuning. Order the three predictions for evaluation,
report the raw crossing frequency and keep predictions unbounded in
the score. Compare the following fixed models.

| ID | Terms in addition to the intercept |
|---|---|
| constant | Weighted training quantiles |
| demographic | a = (age − 60)/15, a², s = female − 0.5 |
| profile | Demographic terms, (height − 165)/10, (BMI − 30)/7, (HbA1c − 8)/1.5, (duration − 10)/10 |
| bun | Demographic terms, u = log(BUN/15), positive part of u |
| full | Profile terms, u, positive part of u |

Report the **full minus profile** paired difference in weighted mean absolute
error of the conditional median (MAE) and average of the three pinball losses. Also report
full minus demographic, BUN plus demographic minus demographic and
full minus BUN plus demographic. Use paired linearized PSU variances and
95% t intervals as in the [fasting check](cohort_fasting_score.py).
These intervals cover evaluation sampling only. No inference conditional
on a specific patient's data. Other diagnostics are weighted bias, RMSE,
central interval width, coverage, both tails and interval score.
For age 20–44, 45–64 and 65–79, each recorded sex, and the five
harmonizable survey groups in the later release report descriptive
diagnostics only for n ≥30 and effective n ≥20. Include an audit by
target below 60 vs at least 60, with the same support rule. Target
stratification makes this a descriptive error audit only.
No clinical classification will be offered.

Offer the full fit as an *optional synthetic scenario* only if it
improves both primary point scores in **both** periods over profile
and demographic, with central 80% coverage between 70% and 90% in
each. Otherwise keep it in the evidence tools only. No optimization
across the other branches. No clinical validation, claim of benefit or
dose advice follows even if this rule passes. A measured eGFR or the
separate CKD-EPI calculator takes precedence. A missing-input experiment
must explicitly exclude eGFR, avoid replacing the original synthetic
profile, and never silently clamp an unsupported prediction into the
pharmacology range. Variation across these three baseline scenarios
cannot capture the full uncertainty in clinical outcomes.
