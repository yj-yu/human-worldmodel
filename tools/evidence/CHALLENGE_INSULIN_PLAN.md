# Which part of the measured insulin history contributes to a glucose forecast?

## Status

Exploratory follow-up to the [fixed external glucose test](CHALLENGE_PROTOCOL.md). Its results are known. The full model had 21.40 mg/dL MAE on SUGAR, compared with 23.59 using glucose alone and 23.50 using the fasting/60-minute midpoint. We inspected paired error contrasts. We also saw the analytic glucose slopes for the three log-insulin inputs, approximately +2.00, +11.75 and −15.77. This motivates the following decomposition. We have not calculated the resulting assignment losses, component allocations or direct reduced models. This is **not** a new independent test of the hypothesis. We keep the open results distinct from the original comparisons.

## Algebra and an assignment diagnostic

Use the 57 development and 95 external records, clock, scalings and [frozen coefficients](https://github.com/yj-yu/human-worldmodel/blob/53abb117a8780cf242d7a2ae15d69388cf16c8d0/tools/evidence/challenge_fit.json) unchanged. Derive the exact linear map for the two steps from 60 to 120 minutes in normalized space while the observation floor is inactive. Check the identity with the implementation on the external sample. Denote log((1 + insulin)/11) at minutes 0, 30, 60 by z₀, z₁ and z₂. Use three invertible components.

- Level L = (z₀ + z₁ + z₂) / 3
- Rise R = (z₁ + z₂) / 2 − z₀
- Late change T = z₂ − z₁

The last component is a log ratio of one plus the two post-load values. A common additive shift in log units affects only L. T cannot identify exact peak time, insulin sensitivity or a causal insulin effect.

Hold a recipient's glucose fixed. Exchange none, some or all of the three components with one distinct donor from the same test cohort. Evaluate all 95 × 94 ordered pairs, keeping exchanged components together. Use the actual recurrent forecast and post-step floor on every combination. Report the number of hybrid inputs below zero on inversion before setting those inputs to zero. These mixtures need not describe feasible humans. No donor data are used for fitting. Do not call exchanged profiles observations.

Report MAE for all eight subsets. Allocate the change in MAE on restoring the correct person's inputs by averaging the incremental decrease over all six restoration orders. Negative contributions are possible. Compute 95% approximate delete-one jackknife t intervals dropping a person's entire row and column. Evaluate the total effect and all three components. No inference treating assignments as independent, no p-value. Repeat using a log ratio without the +1 only for the simplified predictor below.

## Separate direct regressions

Fit six direct linear models of +120 glucose minus fasting glucose, scaled by 40, to the Norwegian development records. All include a free intercept, scaled fasting glucose and scaled 30- and 60-minute glucose excursions. Add (a) no insulin, (b) L, (c) R, (d) T, (e) L, R and T together, or (f) log(insulin at 60 / insulin at 30) on strictly positive assays. Use the same ridge penalty grid and leave-one-person-out rule as the earlier study, chosen separately. Freeze all six prior to scoring. Compare MAE against the no-insulin refit, with 10,000 person resamples, seed 122123. Report all, including negative results. On the fixed recurrent model also disclose paired secondary intervals against midpoint, glucose only, the transition without velocity and the original direct comparator.

If the two-reading contrast helps in this already inspected cohort, seek an independent test with a different OGTT archive. The present findings would generate that hypothesis. They cannot validate it independently, recommend blood sampling or justify clinical use.
