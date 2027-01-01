# Can a physical path follow the three-sample statistical forecast?

Retrospective development after [the third sample](EXPOSURE_ANCHOR.md).
All study data have been seen. The empirical forecast based on 1, 2
and 6 h was much closer to the later plasma means than the constrained
fits. The same [eight control groups](EXPOSURE_HORIZON.md) supply
the primary diagnostic. There is no new validation cohort.

1. Keep the empirical forecast based on 1, 2 and 6 h as the **only
   target** of the new projection. Use the same 16 times through
   72 h, the same objective, log bounds, penalty, nominal rates and
   two numerical starts as C. Denote this four-factor solution E.
2. Add one multiplier on the exchange conductance to and from the
   slow store, keeping its equilibrium ratio at fixed capacity.
   Scale the two rates rest → deep and deep → rest by the same
   positive value and reconstruct both donor diagonals. Use log
   width 0.35 and bounds [1/3.5,3.5]. Initialize it at unity for
   both starts. Denote this sensitivity F. Choose the lower squared
   cost per estimator. Use an independent matrix exponential to
   check mass and plasma. Quantify how well each path follows the
   same smooth target, separately from errors in observed plasma.
3. Score after 6 h as before. Compare E and F separately with D, C,
   scaling at 6 h, and the empirical forecast. To improve on D and
   C, require late MAE and log error below each, and first-day
   normalized MAE within 0.10 percentage points of D. Report every
   loss to scaling and the empirical benchmark. Keep ≤25 mg and the
   separate formulation comparisons. Do not select the better variant
   after opening scores or pool the formulations into the primary.
4. Report unadjusted urinary recovery and its MAE. Keep the **nominal**
   split as the physical readout in view of the [registry failure](EXPOSURE_URINARY_TRIAL.md).
   Repeat the earlier held-publication partition fit as a diagnostic
   only. Do not claim a urinary improvement without beating both D
   at nominal partition and the held-publication training mean.
   Do not promote a default. A useful forecast can still have a
   badly biased cumulative exit.

This is a test of preserving useful empirical information in a
mass-conserving trajectory. The slow pool is an effective compartment.
No anatomical localization or measured organ amount is implied.
