# One recurrent transition, two clocks and an external glucose challenge

## Motivation

On an independent Norwegian [paired test](HUMET_ASSIGNMENT.md), the original trajectory learner with a second update map gave 45–47 mg/dL glucose MAE at individual visits. Matching forecasts to people helped, yet carrying the last glucose difference forward was competitive. Here we ask about **levels** in another study. Can a small recurrent predictor trained on a better-matched clock beat the latest observed value at two hours? It should cope with missing updates and reveal when the error grows.

This is a project plan before fitting the new model or scoring the external sample. No registry entry. The Norwegian records are now development data, including records used in the preceding analysis. We have inspected the SUGAR column names, available times, unique count, missingness, subgroup sizes, fasting medians for unit plausibility and published summaries. We have not inspected participant response trajectories or scored these data. Keep source files, resamples, individual outputs and all participant identifiers out of the repository and the release.

## Samples

- Train on [Isaksen et al., DataverseNO 1.3](https://doi.org/10.18710/KRYLXN). Use only baseline visits with observed glucose and insulin at all five times (0, 30, 60, 90, 120 minutes after 75 g oral glucose). In the 67-row workbook 58 records have these observations. Omit all rows with a repeated ID, leaving **57**. Use the same verified workbook and [unit convention](HUMET_ASSIGNMENT.md), 18.0156 mg/dL per mmol/L. Acknowledge uncertain insulin units. Fasting glucose and insulin reproduce the supplied HOMA-IR within 1% for 52 of the 57, four disagree and one lacks a comparable index. Include all 57 in the primary fit. Freeze a sensitivity fit with only the 52 consistent baseline records in the same commit.
- Test once on [A. Ahmadi, SUGAR study metadata, version 1](https://doi.org/10.6084/m9.figshare.24978102.v1), CC BY 4.0 per the [DataCite record](https://api.datacite.org/dois/10.6084/m9.figshare.24978102.v1). Use the oral challenge columns `og.` and `oi.` at the same five times. No clamp or IV trajectories. The sheet contains 99 rows with distinct participant codes, 98 with combined kidney filtration estimates. The [main study](https://doi.org/10.1681/ASN.2015070756) and [incretin study](https://doi.org/10.2215/CJN.0000000000000566) describe 59 people with kidney disease and 39 matched controls. Four workbook rows lack at least one of the ten required lab values. Use the remaining **95** including 56 with `gfr_comb` below 60 and 39 at or above. Treat these as numerical strata of this column, without reclassifying individuals or inferring other diagnoses.
- The external worksheet headers do not give units. Use mg/dL and µIU/mL-equivalent scales based on the literature and fasting medians of 101.5 and 6.9. Report sensitivity to multiplying external insulin by 0.85 and 1.15. Require hashes and the above counts. No demographic, kidney, medication or identifier predictors. Do not interpolate missing measurements or remove inconvenient trajectories.

## Model and selection

Use normalized state `x = ((glucose − 100)/40, log((1 + insulin)/11))`. Invert analytically and floor both outputs to zero. Keep counts of raw negative outputs. The baseline state is b. Time t counts half hours from the oral load. Let d be the difference from the preceding state, zero at t = 0. Fit a single linear transition shared across the four intervals

```text
x(t+1) − b = period(t) + B b + D (x(t) − b) + V d
```

The four period intercepts are unpenalized. Fit all 4 × 57 measured transitions jointly by ridge least squares with one common penalty on the remaining rows. Only the four observed intervals are defined. One glucose challenge was studied. These data cannot identify the response to a different dose or meal, nor distinguish time after ingestion from every other phase effect. At forecast time put the nonnegative predictions back into the state including the updated d. No measurement after issue enters the forecast.

Select λ from 0.01, 0.1, 1, 10, 100 by leave-one-person-out MAE of **120-minute glucose from records through 60 minutes**. Exclude all transitions of the held person during fitting. In a tie within 1e−10 favor the larger penalty. Refit on all training subjects. Separately repeat this selection procedure for each comparator with fitted parameters.

- No velocity, by removing d in the same two-assay transition.
- Glucose-only, with fasting, level and velocity, excluding insulin from inputs and outputs.
- A direct ridge predictor from b, the 30-minute and 60-minute deviations from b, with intercept, to the deviation at 120 minutes. No intermediate recurrence. No 90-minute inputs.
- Predict the last value, the fasting value, their midpoint, the training mean at +120, or a continuation by the fixed [HuMet correction](HUMET_OBSERVER.md) driven by a glucose challenge with fasting and +60 information only.

For the recurrent model form an exploratory 80% error band at each signal and forecast step. Use the order statistic at `ceil(0.8(n+1))` of absolute leave-one-person-out errors at the chosen penalty. Floor the lower endpoint to zero. The choice of penalty shares training errors with these bands and the populations differ. Do not claim a coverage guarantee. Freeze all model coefficients, selected settings, training summaries and band widths in Git before scoring SUGAR.

## Test and reporting

Primary statistic is the change in **person-level MAE of 120-minute glucose**, full recurrent model minus carrying 60-minute glucose forward in the 95 complete external records. Negative favors the recurrent fit. Use all six measurements through 60 minutes. The input is cut before 90 minutes. Report the number improving, tied and worsening, signed bias, the mean paired change, the range on leaving out one person, and the 95% percentile interval over 10,000 paired resamples of people (NumPy default_rng seed 122123). This interval conditions on training. The source studied matched groups. Pair or recruitment cluster keys are unavailable, so resampling individual records cannot capture dependence from matching.

Secondary analyses use the same fixed weights. Report glucose and insulin at every later step from 0, 30, 60 and 90 minutes with all earlier readings available, band coverage and average width, and differences versus the above controls. Report the external primary comparison separately by filtration stratum. Check forecasts after masking one or both 60-minute assays with predictions from +30, as well as errors of HuMet and the two unit sensitivities. Never give a model a later true reading when assessing an earlier forecast. Do not tune using these results. Additional experiments after seeing test errors will be distinguished as such. Verify cross-person exclusions, the issue boundary, coefficient stability, comparator input sets and an independent implementation of the primary outcome.
