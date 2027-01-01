# Separating arrival and removal in the renal transfer failure

[Prior negative result](EXPOSURE_CURATED.md) ·
[Population model sources](../../docs/15-source-index.md)

The Sarashina 2014 series is now a **development** case. In the
severely impaired group the two-point update predicted 19.6 ng/mL
at 24 h against 74.7. Do not assume a small early reading represents
lower availability. Test known renal scaling **before** conditioning
on early plasma. Do not adjust absorption or clearance to the late
measurements. Ignore the glucose response for the plasma check.

## Frozen comparisons

Use the fasted regional distribution with all 243 realizations.
Set g to group indexed eGFR divided by 100. Use it only as a
dimensionless clearance covariate. It is not absolute filtration.
Use a fixed oral availability and preserve distribution parameters
and absorption rates from each realization. Compare three mechanisms.

1. Unchanged kinetics, as in the previous report.
2. Scale only effective renal clearance by g, with other clearance
   unchanged.
3. **Primary revision.** Scale total apparent clearance by g^(1/3),
   renal clearance by g and assign the remaining effective clearance
   to the nonrenal surrogate. Reconstruct local loss and entry from
   the preserved systemic availability. The total exponent is set
   from the sponsor population model in FDA NDA 204629 pp 131 and
   143. Its reported exposure changes at indexed eGFR 60, 30, 15
   imply exponents 0.3323, 0.3323, 0.3330. Do not interpret the
   remainder as measured metabolism. Report sensitivity at 0.25
   and 0.42 and to category reference values 100, 75, 45, 22.5.

Also report the direct two-space population **typical** curve at
reference covariates with only the eGFR effect changed. Report a
population-mean sensitivity via the published log variances and
covariance using deterministic Gaussian quadrature. This comparator
gets no observations. It omits other covariates and residual noise.
No assignment to a demographic group from study location. Compare
updates at 1 h, 1+2 h (primary), 1+2+4 h. Report the mean absolute
errors as in the previous plan and a second comparison using only
the common later time points after 4 h. Report unconditioned and
latest-observation rescaling as well. Flag a wide uncertainty in
assumptions and quantify loss of effective support.

## Separate time course

Use the public aggregate source pinned in the previous lock, the
fasted Macha2014f study, PMID 23859488, 50 mg single exposure in a
historical protocol. Only its summaries, design and eGFR values are
known here, including the 1.67 severe/normal area ratio. Reserve the
four digitized mean series until the revision is implemented. These
study groups may overlap reports of population covariates or other
aggregate sources. The test is not fully blinded. Score the newly read
time profiles separately from Sarashina 2014. Use linear mass scaling
for the historical 50 mg exposure only in the offline comparison.
Exclude dialysis. Keep normal renal function as a separate benchmark.
Report strata without pooling people. Entry into the severe group
did not require diabetes. Group covariates and diabetes prevalence
differ between studies. Do not infer disease effects causally.

Use the independent curation's group eGFRs 109.1, 75.3, 46.8, 20.8
for Sarashina and 108, 75, 46, 23 for Macha in normal-to-severe
order. Use the previous clock and concentration criteria. For a
successful primary revision require lower MAE normalized to each
plotted peak and lower multiplicative error than the unchanged and
renal-only alternatives after two samples, averaging eligible
**impaired** strata equally. Must include at least two impaired
strata. Report failures, including late misses in ng/mL. Do not use
an improvement in the original Japanese development study as a
substitute. If the prior beats the update, explicitly record this.
All results are research comparisons with aggregate human summaries.
