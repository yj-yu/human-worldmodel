# Additional trajectory comparisons after tuning the first study

The [original protocol](https://github.com/yj-yu/human-worldmodel/blob/531b3acf6350f62288bf267132519f1af5e54ddd/tools/evidence/EXPIRATION_PROTOCOL.md) remains the confirmatory analysis. All additions here are **exploratory**. They reflect the E and F data. The G archives have been downloaded and hashed. I have inspected their file names, sizes and public codebooks and have yet to read the G participant records, evaluate forecasts on G or calculate its outcome statistics.

## Why add another comparison?

The [recorded tuning grid](expiration_tuning.json) shows a difference worth explaining. In 4,136 eligible pairs from 2009–10 the current-only history predictor has 99.88 mL weighted mean trajectory error. The best previous-error update has 69.14 mL, direct replay has 54.54 mL and the best blend of current-only and replay has 52.64 mL. A model trained between people may interpret changes across two efforts by one person incorrectly. A different update can learn which changes matter directly from paired efforts.

## Predict the change between efforts

Keep the original selection, cut, ten input bins, 50 cumulative horizons, weights, error definition and fixed tuning grid. Use **pairs** from E for the following linear ridge regressions. Use one WTMEC2YR weight per pair. Standardize nonconstant features using the weighted development distribution and fit an unpenalized intercept. Choose λ separately for each row by minimizing the same F loss and favor larger λ in ties. Keep every training coefficient fixed when assessing G.

The label is the signed difference Y₂ − Y₁ at each horizon. Add predictions to the previous measured trajectory Y₁, then apply the original nonnegative cumulative maximum. Let Δx be x₂ − x₁ and ΔV be the sum of those ten bin changes. Compare these feature sets without quadratic terms.

| Predictor | Features |
| --- | --- |
| Volume | ΔV |
| Last | Δx₁₀ |
| Two | ΔV and Δx₁₀ |
| Profile | All ten elements of Δx |
| Prior | Six previous values of Y₁ at 0.1, 0.3, 0.5, 1, 2 and 5 s after the cut |
| Joint | The ten previous x₁ bins, six previous Y₁ values and the ten elements of Δx |

Describe the gain in mean absolute trajectory error for each estimator relative to the original tuned blend in G. Positive gain favors the new estimator. Also report Two minus Profile and Profile minus Joint. Use the original conditional jackknife and A+B sensitivity. Show a sign reversal control for Profile with −Δx. Repeat unchanged on efforts two and three among G participants with at least three eligible grade A maneuvers. These pairs overlap the main group and do not form a new independent cohort. Do not interpret these exploratory intervals as multiple-comparison corrected tests. Do not switch the original endpoint or gate.

## Reproduction

Use Python 3.12, NumPy, pandas and SciPy. From the repository root, the following command verifies the published file digests and prints the E/F calibration without reading G. Set the environment variable to an outside directory chosen for the downloads. Omit `--download` with local copies.

```sh
python -m tools.evidence.expiration "$HWM_SPX" --development --download
```

Each release supplies the DEMO transport and SPXRAW archive. Only the latter requires a SAS7BDAT reader. A strict identifier intersection check precedes comparisons between releases. The raw data are subject to the [NCHS public-use agreement](https://www.cdc.gov/nchs/policy/data-user-agreement.html). Keep all source files, survey keys and row-level predictions outside this repository.
