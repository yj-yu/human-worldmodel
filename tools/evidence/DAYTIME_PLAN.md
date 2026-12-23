# Day and night responses to a meal

## Status of this check

This is a design note for a retrospective model audit. The reference is [Leung, Huggins, Ware and Bonham](https://doi.org/10.1080/07420528.2019.1683856), with public [supplementary material](https://doi.org/10.6084/m9.figshare.11298530) under CC BY 4.0. The question arose because a simulated large meal produced very different urinary glucose at two start times. The direction of the usual glucose effect is known. We downloaded the appendices and inspected the labels, units and times in the comparison tables. The group means, SD columns and forest plots have not been inspected for this audit at this commit. This is a repository commitment, not a prospective clinical registration.

Two inputs are frozen by SHA-256.

| Source file | SHA-256 |
| --- | --- |
| ICBI_A_1683856_Appendix3.pdf | 2273fc19361b9c678928e841ca76a08926191c7dd6f9dc6f39b3cdd3676dbcbf |
| ICBI_A_1683856_Appendix4.pdf | 4b4493c34edcb96d16b23676b1eb9f052b9d812b1c21ddb756fb4917b4b6c8d3 |

Use all 13 day/night glucose pairs and all 11 insulin pairs. Keep each table's reported unit, integrated total or incremental area and observation window. Compute a dimensionless contrast within each row before comparing responses. No conversion between insulin mass and activity is needed. Keep the printed arm order. Group both Holmback publications as one family in the joint analysis. In all, the glucose table lists nine reference families, and insulin eight. The reference is the grouping unit, not necessarily a unique cohort or a measure of sample size. A table row with an illegible or missing mean stays in the inventory and is omitted only for the affected outcome. Do not use the adjusted dispersions as if they were paired individual measurements.

## Frozen model

Run `node tools/evidence/daytime_probe.cjs`. It reads no results. It checks the exact browser solver from [522f2dd](https://github.com/yj-yu/human-worldmodel/blob/522f2dd1cdf8e13ae09ff190125990884a0106bd/src/human_worldmodel/studio3d/assets/hwm_dynamics.js). Its SHA-256 is `18fc36a0ab5b6ef96bbdf0fc624c3f23432b9059d900214e3a1d163b7a0af982`. The response to a meal depends on the factor

`1 + a cos(2π (local minute − 570) / 1440)`.

The current model applies this factor to insulin-mediated glucose disposal with a = 0.22. Its insulin release depends on circulating glucose above baseline. There is no independent time-of-day adjustment to release. A disabled clock has a = 0. An offline variant multiplies release by a second factor with the same phase and amplitude b. It leaves insulin clearance unchanged. The shipped model has b = 0.

Evaluate a fresh 35-year-old 72 kg reference subject with basal glucose 90 mg/dL for each condition. Start at the tabulated day or night time and take the one-minute trapezoid over the stated duration. Use a signed integral above the simulated fasting level for iAUC. When the duration is unstated in these appendices, use 180 min. AUC includes baseline. Treat the two Van Cauter fasting arms as distinct observations with the same simulated inputs. The model does not reconstruct earlier meals, fasting history, sleep phase, light, sex, work schedules or sample collection.

The appendices contain insufficient input details to reproduce all original challenges. Use fixed meal proxies. The primary comparison tests the **relative contrast**, not absolute glucose, insulin concentrations or treatment effects.

| Proxy | Carbohydrate g | Fat g | Protein g | GI fraction | Duration min |
| --- | ---: | ---: | ---: | ---: | ---: |
| Unspecified mixed meal | 75 | 15 | 15 | 0.65 | 15 |
| Low and high GI | 75 | 15 | 15 | 0.45 and 0.85 | 15 |
| High carbohydrate | 90 | 10 | 15 | 0.65 | 15 |
| High fat | 45 | 30 | 15 | 0.65 | 15 |
| Explicit OGTT | 75 | 0 | 0 | 1 | 5 |

The OGTT uses the model’s 2.5 kcal/min drink option. Recheck the shipped result with all windows 120 min, all windows 240 min, an integral of positive increments only, one identical mixed proxy throughout, and the same mixed proxy changed to 45 or 105 g of carbohydrate. These analyses do not change the primary test.

## Scoring and learning

1. For day D and night N compute `C = 200 (N − D) / (|N| + |D|)`, zero when both are zero. Positive values indicate more nighttime area. Report observed and predicted values, absolute errors in percentage points and the number of reference families with lower error. Average absolute errors within each publication family, then equally across families. Use the same weighting for signed residuals, predicted and observed contrasts.
2. Primary comparison is the glucose error of the existing clock minus the error of predicting zero difference. Report insulin separately. For the joint comparison, first average the available outcome errors equally in each family. Compare the direction of observed glucose and insulin contrasts among matching rows, distinguishing the two Holmback publications and the Gil-Lozano window mismatch. Opposite signs may expose a limitation of their coupling. No urine response is measured here.
3. Show the range of mean differences with one reference family removed. Also report a paired cluster bootstrap percentile interval over 50,000 resamples, sampling reference families with replacement, using NumPy PCG64 with seed 12873. For small numbers of families the interval is descriptive.
4. For a learning check hold out one complete publication family at a time. Select parameters solely on joint absolute training error. Use every combination of a from 0 to 0.33 by 0.055 and b from −0.22 to 0.22 by 0.055. Compare a alone, b alone at fixed a = 0.22 and the two together. Break ties within 1e−10 by smallest squared displacement from the shipped model, then smaller a and b. Include a reference predicting a constant contrast per analyte. Fit each constant by minimizing family-balanced absolute training error over observed training contrasts, choosing the smaller constant on ties. Report every held-out prediction. No independent validation is claimed for the selected grid or mechanism.
5. Quantify propagation separately for a synthetic, deliberately extreme single 468 g serving in the apartment. Compare an 08:00 and 22:10 start, eating over 20 minutes followed by 60 minutes at rest and a complete void. Use the current clock, no clock and the two-parameter fits from each held-out fold. Record peak glucose, glucose at the sample, void volume, glucose mass and concentration. This calculation is a sensitivity analysis outside the established meal range. It cannot validate kidney handling or estimate how a person responds to food.

Report negative and inconsistent results. Keep all trial coefficients outside the browser defaults. A decision to change the public physiological model would require further, independent evidence.
