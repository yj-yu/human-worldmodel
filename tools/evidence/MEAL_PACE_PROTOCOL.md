# Which observations transfer to another meal or to the next glucose reading?

Analysis plan, 2026-12-28. We downloaded the files, read the catalogue, README and column headings and identified the two associated 2025 papers. We have not examined participant values, associations, outcome summaries or fitted models. This repository commit fixes two separate prediction studies before scoring. This is a dated analysis plan for secondary data, without external registration.

## Source and scope

Dimitra Zannidi (2026), [Data supporting the thesis on food texture, oral processing, eating rate, energy intake and appetite](https://doi.org/10.17864/1947.001546), University of Reading, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use only the following quantitative files, outside the checkout. No interviews, free text, linkage across studies or participant-level outputs. Report attrition and the SHA-256 of each file.

| File | SHA-256 |
|---|---|
| `Chapter5and6Study2OA.csv` | `52ab7166a340b90077ee13a0a575a5ee1814ee8bbf8ebcc1216deda4fd8b7b0b` |
| `Chapter5and6Study2YA.csv` | `a83f1ce70f7e6621bc1af52585b243870f14037e211f52371e1d32c1405785a9` |
| `Chapter3and4Study1.csv` | `325298ecb50c12830b77e436d43cacb7bbf547616bf81d6ac48352b70ff7f78b` |

Treat IDs as local to a file. Check that each person has only one row within a study. Remove exact duplicate analysis rows for the same ID. Exclude unresolved conflicting duplicates, missing IDs, missing measurements, non-finite inputs and non-positive physical quantities. Use complete cases within each primary comparison, keeping all observations for one person together. Check for documented missing-value codes and units before fitting. Record any unexpected data structure or amendment. Do not remove values based on residuals. If fewer than ten eligible people remain on either side of a split, limit that analysis to feasibility.

## A. Choosing a single reference food

**Question.** When predicting how fast someone eats one food from one other measured food, is a matching ingredient or a matching preparation a better guide? This is conditional prediction from observed foods. Order of consumption is not assumed.

Use the reported eating rates in g/min in the two study 2 files. Each person needs all four rates. Match the headers using the prefixes MP (mashed potato), RP (roasted potato), MB (minced beef), RB (roast beef). Use the following preassigned reference for each target. The second choice is a rough parallel in processing, with no claim that hardness or viscosity actually matches.

| Target | Same ingredient | Parallel preparation | Remaining food |
|---|---|---|---|
| MP | RP | MB | RB |
| RP | MP | RB | MB |
| MB | RB | MP | RP |
| RB | MB | RP | MP |

Train exclusively on the OA file. Keep the YA file for testing and do not shift its means to the training cohort. For each ordered pair fit a separate linear regression on natural log g/min with an intercept by ordinary least squares. The sole predictor is the person's log rate on the reference food. If training input variance vanishes, use the mean training log target. Compare to the training mean log target alone and to using the remaining food as reference. Also report a slope-one correction using the mean training log difference for that pair. No target food mass, chews, finishing time, other rates, age or outcome-informed scaling enter a one-reference prediction.

Average the four absolute log errors within each person before averaging across test people. **The primary contrast is the error with parallel preparation minus the error with matching ingredient.** Negative favours preparation. Show per-target results, signed errors and errors in g/min after exponentiation as secondary descriptions. Repeat in reverse and leave one person out within each file as sensitivity analyses. A transfer score uses different age groups in one deposit and does not demonstrate generalization to another lab, recipe or an individual eating at home.

## B. What does one glucose measurement add?

**Question.** At the recorded 30-minute visit, how much information does a glucose reading add compared with knowing how long the fixed meal took? This uses study 1, independent of the food-pair task. Check the study protocol in [Experimental Gerontology](https://doi.org/10.1016/j.exger.2025.112893) and [Appetite](https://doi.org/10.1016/j.appet.2025.107917). Use the dataset's sampling labels. Summaries of the whole meal are eligible only if the meal took at most 30 minutes.

Use age, recorded sex, BMI, fasting glucose, total meal duration in minutes, glucose at 30 minutes, and glucose at 45, 60, 90, 120, 150 and 180 minutes. The 120-minute level is spelled `GluoseT120`. Check levels against the change fields for data quality without using changes as features. Use the recorded mmol/L levels as outcomes.

Use leave-one-person-out predictions. In each fold, center and scale each input by the training mean and population SD, dropping constant inputs by assigning zero. Encode recorded sex as an indicator for one of the two categories. Fit an intercept and six direct linear predictions jointly. Minimize average squared training error per output plus 0.1 times the sum of squared standardized-input coefficients for that output. Do not penalize the intercept. Fixed shrinkage avoids selecting a tuning parameter on the test people.

- B uses age, recorded sex, BMI and fasting glucose.
- D adds log meal duration to B.
- G adds the 30-minute glucose level to B.
- DG adds both to B.
- Descriptive comparators carry forward fasting glucose or the 30-minute observation. In a secondary subset with valid total bites and chews, add their log counts to DG and refit DG for the identical subset. Exclude all future-derived summaries, gastric emptying estimates and appetite scores from every input set.

Average absolute errors across the six later time points within each held-out person, then across people. **The primary contrast is G minus D in mmol/L.** Negative favours the direct reading. Show individual horizons, B, DG, the two persistence comparators and mean signed errors as secondary results. No causal interpretation of changing meal speed. A fixed meal in older adults cannot validate predictions for confectionery, a different dose, glycosuria or an individual user.

## Uncertainty, decisions and release

Use 2,000 paired participant bootstrap repetitions and 2.5th and 97.5th percentiles (NumPy PCG64, seeds 4501 and 4502 respectively). In A resample training and test participants separately and refit each regression. In B resample people and refit each fold, keeping **all** copies of each held-out person out of training. Weight the evaluation by sampling multiplicity. Report paired 95% intervals for each primary contrast, and for its component comparisons against the baseline. Report any failed replicates. Also show 98.75th and 1.25th percentile endpoints in ascending order as a two-question sensitivity check. Intervals quantify sampling instability under these assumptions. Make no definitive superiority or equivalence claim from this small secondary analysis.

Do not optimize a browser model against the held-out files. Keep fitted transfers separate from the existing day solver. Any example mapping meal rate to chewing, wrist timing, skin deformation or glucose outside these studies is illustrative. Release reproducible code, aggregate scores and clearly labelled educational or research examples even when a proposed input fails to help.

## File audit and pre-scoring amendment, 2026-12-28

After inspecting availability, ranges and consistency but **before fitting or scoring any comparison**, we found that the YA file is a mixed-age sheet. Of 72 rows, three lack IDs (two sparse summaries and one blank), 50 have age category 1 or 2 and age ≥65, and 19 have category 0 and age <65. All 50 older rows have an exact four-rate tuple in the OA file. Using the entire sheet would leak training measurements into evaluation. Restrict the YA sample everywhere in A to category 0 and age <65. Require the excluded older multiset of four rates to equal the OA multiset and require zero overlap of four-rate tuples between the retained samples. This is a consistency check on published measurements, without matching identities or joining records. Keep the original OA file as training data and make no changes to the models, losses or seeds. The deposit's README describes only the 50 older quantitative participants for study 2. Treat the 19 younger records as a small comparison group with limited recruitment documentation.

In study 1 the level-minus-fasting fields agree at every recorded time. The meal duration field includes time without food in the mouth. Grams per minute in this file uses only oral exposure time, so do not derive meal duration from that rate. The maximum chew count (999) is a possible sentinel, though the other reported ratios are consistent with it and we found no missing-code declaration. Retain the reported positive count in the planned secondary check and repeat that check excluding 999 as a sensitivity analysis. Neither chew counts nor eating rate enter the primary comparison.
