# What can a measured PK interaction explain about an oral glucose challenge?

This retrospective calculation uses the 2026 report by
[Liu et al.](https://doi.org/10.1038/s41467-026-71798-x)
and the endpoints registered under [NCT03790787](https://clinicaltrials.gov/study/NCT03790787).
We have seen the results including Table 3 and Figures 1 and 2. Set
the comparisons before simulating or inferring any extra parameters.

## Question

Do the observed *changes in empagliflozin exposure* by themselves
account for the much lower glucose iAUC in the combined period under
a simple mass-conserving model? How large a shift in another process
would match the observed difference, and is any mechanism identified?
The study was single sequence, open label, and small. Its urine glucose
results were deferred. Do not reconstruct them.

## Fixed analysis

1. Use the original 25 mg fasted 24-state circulation, with a daily
   periodic input and a 24 h plasma area scaled to the reported
   empagliflozin monotherapy geometric mean, 3,102 ng·h/mL. For the
   combined period multiply the concentration signal by the adjusted
   AUC ratio 0.9753 and check 0.9435 and 1.0082 (90% interval endpoints).
   Also simulate a clearance-only shape change preserving systemic F
   and the ultimate parent fraction at each ratio. Use the same scale
   as the reference. Check peak levels and the ratio against Table 3.
   These are conditional approximations to a steady interval. Oral
   glucose was given 30 ± 5 minutes after the tablet on sampling days.
2. Take a 75 g test at 30 minutes. Track only the increment from the
   fasting level (160.4 mg/dL from Table 1). Assume a 14 L effective
   volume, appearance fraction 0.8, gamma density of shape two and
   rate λ = 2/h, absolute filtration 100 mL/min, and the earlier
   fractional drug effect on top of glucose-dependent background
   (the `fraction` sensitivity in [the acute replay](EXPOSURE_CLAMP.md)).
   This gives the following incremental mass balance with t in hours
   after the glucose drink and X in grams.

```text
G = G0 + 100 X / V
dX/dt = 75 f λ² t exp(−λt) − k X − [U(C,G) − U(C,G0)]
iAUC = integral of (G − G0) from 0 to 4 h
```

   Nonrenal net removal k summarizes multiple processes including
   suppression of endogenous glucose production. U is glucose in g/h
   excreted at the same drug concentration. No drug action on glucose
   production is imposed. Check mass conservation and repeat with half
   the integration step. Use the integrated appearance as a check.
3. Solve for a nonnegative k using only the reported mean empagliflozin
   glucose iAUC 465.10 mg·h/dL. Predict the combined period keeping
   k and f fixed. Report errors versus 290.30 and the unchanged
   response. Then estimate the alternative k alone or f alone required
   to match that mean. These inverse calculations use the endpoint
   itself and are explanatory, without out-of-sample status.
4. Optionally compare two explicitly conditional scenarios. Multiply
   half of k by the observed 4 h insulin iAUC ratio (118.39/96.05),
   then repeat including the ratio of fitted insulin sensitivities
   (6.37/3.85) in this product. The half is illustrative. These are
   proxies. Sensitivity was estimated from the same challenge, insulin
   measurements cover unequal samples, and timing and co-variation
   are unknown. Do not interpret closeness as predictive accuracy.
5. Stress the exposure-only calculation over the 64 joint endpoints
   of a rectangular range. Use V = 11.2 or 16.8 L, f = 0.65 or 0.95,
   λ = 1.5 or 3/h, filtration = 70 or 130 mL/min, G0 = 137.9 or
   182.9 mg/dL, and the two AUC endpoints. Fit k again on the single
   arm for each case. Report infeasible fits separately. This is a
   scenario envelope without probabilistic coverage. Separately
   examine changing the glucose clock by ±5 minutes, a 4 h interval
   measured from the tablet instead, and sensitivity to the acute
   single-capacity and original constant-background models.
6. Never treat measured geometric means, adjusted ratios, arithmetic
   challenge means and the output of a synthetic person as equivalent
   estimands. The analysis cannot determine a molecular mechanism,
   recommend treatment, or predict efficacy in a new trial.
