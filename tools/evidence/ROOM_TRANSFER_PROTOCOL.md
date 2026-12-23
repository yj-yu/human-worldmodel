# Can a bedroom sensor improve a living room prediction in a different home?

## Scope

This plan is written after checking the file inventory, column labels and storage layout, before reading concentrations, inspecting outcome distributions or estimating any coefficients. The spatial apartment model motivated a test of predictive information in another room. Its geometry and airflow parameters are separate assumptions. A relationship in occupied homes could also arise from common outdoor conditions, ventilation habits, occupancy, instrument properties or data processing.

Use [Van Rooyen, Fenech, Dimitroulopoulou, Davies and Elwell, version 2, CC BY 4.0](https://doi.org/10.17632/47gjkbm29h.2). Use only the timestamp and two CO₂ channels from the first processed table of each of seven homes. Use `living_co2`, paired with `bedroom_co2` in P1 and `bedroom1_co2` in P2–P7. No choice among multiple bedrooms after looking at performance. Avoid questionnaires, personal records and address details. Retain only aggregate results, model parameters and reproducibility code in this repository.

## Observations

* Target living room CO₂ in ppm 30 minutes ahead. Use origins at minute 00 or 30 in the release clock. Require all 19 consecutive timestamps on a five-minute grid from −60 to +30 minutes. Exclude ambiguous duplicates, gaps, reversals and any nonfinite or out-of-range required reading. Use 250–5000 ppm inclusive as a broad analysis range. Do not interpolate.
* Require living room values at 0, −5, −10, −15, −30, −60 and +30 minutes and the current bedroom value. Apply the identical mask to all main comparisons. Publish calendar coverage as counts, sample attrition and exclusions by home. Require 250 usable origins on at least 14 distinct days per home. Do not make a transfer claim with fewer than five qualifying homes.
* These are the released processed measurements. Review supplied documentation for smoothing or interpolation. This retrospective exercise cannot establish prospective performance when the upstream processing is uncertain.

## Predictors and evaluation

1. Persistence predicts the current living room reading.
2. Fit ridge regression for the change at +30 minutes from the current level. The six living room readings above (0 through −60) and sine and cosine of the local 24-hour phase are inputs.
3. Add one feature, current bedroom minus current living room CO₂. Fit everything else in the same way.

Leave one qualifying home out at a time. In each fit give equal weight to each training home and equal weight to each of its eligible origins. Use training-weighted feature means and population standard deviations, map constant features to zero, and leave the intercept unpenalized. Minimize weighted mean squared error plus 0.01 times the squared Euclidean norm of standardized slopes. Do not tune, calibrate or clip on the target home. The split tests transfer to a different building and can include overlapping dates across homes.

Primary estimate is the reduction in mean absolute error (living only minus augmented, in ppm), averaged equally across the held-out homes. Report each paired reduction, the number positive, RMSE and mean signed error (prediction minus observation). Describe sensitivity by omitting each scored home from the macro average in turn. Shared training sets and the small number of homes preclude a claim of independent replications. Report a consistent descriptive gain only if the mean is positive, all omit-one means are positive and at least 70% of homes improve. Otherwise describe the mixed or negative results. Check persistence separately.

As a secondary timing control compare the same two models to adding the bedroom reading from exactly one day earlier minus the current living room level. Restrict all three fits and their scores to the matched subset with an available valid prior-day bedroom reading and apply the same eligibility rules. Use the same threshold of five homes for a pooled comparison. This control may retain daily routines. Never use future measurements as predictors.

These measurements do not identify air transport rates in the 3D apartment. This experiment cannot validate its particle maps, infer a change caused by a window, or measure anyone's inhaled dose. No automatic change to the simulator follows from the result.
