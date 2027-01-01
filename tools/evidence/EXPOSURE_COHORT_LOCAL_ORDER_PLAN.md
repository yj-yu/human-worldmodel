# Can a small *local* sample help predict relative concentrations?

**Post hoc plan.** We already know the [pairwise ordering results](EXPOSURE_COHORT_ORDER.md)
and [single-visit calibration](EXPOSURE_COHORT_RECALIBRATION.md).
This plan precedes fitting any two-held-out regressions to predict
differences. No fitted coefficients, participant rows or individual
forecasts will be shipped. We reuse exactly the two hash-checked CC0
workbooks, periods, unlinked visits within each period, times and
orientation-invariant Brier scoring of the ordering comparison.
There are still just 16 volunteers in one study.

## Train on 14, compare the two left out

Fit every candidate separately by period and target time on the other
14 visits. Both held-out inputs are allowed only at prediction. No
held-out outcome or covariate contributes to a fit, a residual variance
or centering. Never subtract two separate leave-one-out predictions
when either would see the other's target.

Let y be log future concentration and x2, x6 the logs of early readings.
Use ordinary least squares with an intercept. Fit the following models.

1. **Fixed slope**. Model y − x6 with an intercept only.
2. **Latest**. Model y with x6 and a free slope.
3. **Shape**. Model y − x6 with x6 − x2 as the only predictor. A
   common multiplicative shift of the early measurements must pass
   through into the prediction.
4. **Both**. Model y with x6 and x6 − x2. Equivalent to two free
   slopes using x2 and x6.
5. **Mechanistic residuals**. Fit an intercept only to y minus the
   log geometric center from the original two-reading reweighting.
   This can change uncertainty for ranking. The intercept cancels
   in the difference.

For an input design matrix X (including the intercept), let d be the
difference of the two new design rows. Use a Student t predictive
distribution with 14 − rank(X) degrees of freedom, center equal to
the held difference in offsets plus d times fitted coefficients, and
scale s √(2 + d (XᵀX)⁻¹ dᵀ), with s the residual standard error on
the training visits. The factor of two represents two new independent
outcomes. The intercept is shared, so it cancels. Assume independent
Gaussian log errors within one period and time in this working model.
Stop if a training matrix is rank-deficient or s is zero. Do not use
these distributional assumptions to declare significance.

## Comparisons

The simple common-shape rule in the earlier analysis had the lowest
pooled Brier score of the frozen methods. Compare directly against it
and against reweighting at 2 h + 6 h. New primary candidate is the
**fixed slope** location and uncertainty calibration, chosen for the
near-horizon success of common scaling. Require lower per-period
time-averaged Brier error than both frozen references in both periods.
Repeat by leaving an additional complete visit out before *every*
training and scoring operation (13 train, two held), separately
within period. Report the range of differences against common scaling.

Report the alternative slopes descriptively, log-ratio RMSE,
concordance and equal-tail 80% ratio coverage for each trained method.
Compare times separately, particularly the late 24 h target where we
know common scaling struggled. Do not select a new winner after scoring
and call it a validated method. No dosing or treatment inference.
