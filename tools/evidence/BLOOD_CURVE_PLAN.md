# Does another assay help predict the rest of a measured trajectory?

## Scope and prior knowledge

This exploratory plan precedes fitting or scoring the new trajectory models. The archives have been used before. In [four-marker 120 min changes](BLOOD_RESPONSE.md) and [missing inputs](BLOOD_MISSING.md), a shared response plus context improved on some population references. Other markers added little in aggregate against stronger references. The [two-analyte challenge](CHALLENGE.md) already evaluated updates to glucose. We have read the article and column names, counted missing and repeated observations, and checked average fasting levels for plausible units.

[Wang et al.](https://storage.googleapis.com/deepmind-media/gemma/cellgemma-report.pdf) motivated separating shared structure from context deviations and comparing against a strong reference. This study uses a small regression on blood assays. It runs no CellGemma weights, uses no cell measurements and connects no tissue donor with an assay participant.

**Primary question.** At minute 30, does using other markers improve absolute log level forecasts at 60, 90 and 120 min over fitting the same model with only the target marker's own history? We expect small, uneven gains. This tests cross-marker information without putting the same fasting denominator on both sides of the regression.

## Measurements

- Use the digest-checked [SUGAR Figshare v1 workbook](https://doi.org/10.6084/m9.figshare.24978102.v1) from [challenge_data.py](challenge_data.py). [Ahmadi et al.](https://doi.org/10.2215/CJN.0000000000000566) report fasting averages of −10, −5 and 0 min. Keep oral glucose (`og`, mg/dL), insulin (`oi`, µU/mL) and total GLP-1 (`GLP.1`, pM). Use these three markers with repeated baselines and collection times explicitly described in the article. Glucagon lacks repeated fasting and intermediate columns.
- Verify 99 unique participant IDs. Require finite positive observations at all seven times for all three markers, leaving 91 people. The arithmetic mean of the three pre-load observations defines B before taking logs. The four post-load panels are at 30, 60, 90 and 120 min after the fixed oral 75 g load.
- Allocate one row per person. No interpolation, demographics, derived area, future value or measurement of renal function enters a predictor. Keep raw records and individual scores outside the repository. Publish only aggregate results, model parameters and generated examples.
- A dose, an ordinary meal, tissue fluorescence and a person's disease status cannot be inferred from these predictions. No injection, therapy, secretion or treatment response is modeled.

## Rules fixed in advance

Fit a separate model at each of the cutoffs 30, 60 and 90 min. Use only B and observations through that cutoff. Predict every later log concentration directly. The output intercept is the training mean for each time and marker. Standardize each input within the training fold, using population standard deviations. A constant column becomes zero. Fit the deviations with ridge penalty **0.1** on the mean squared loss, excluding the intercept. No hyperparameter search.

1. **Own** uses log B and all available log concentrations for just the predicted marker.
2. **Joint** uses the same inputs for all three markers.
3. **Time median** uses the training median log concentration at each future time.
4. **Carry** repeats the most recent observed log concentration.
5. **Latest only** uses the three log concentrations from the cutoff alone.
6. **Fasting only** uses all three fasting log levels.
7. **Change** uses the joint history of log ratios to B, excluding B itself. Fit future log ratios and add log B back to score on the same scale.

For each origin omit a whole person, refit on the others and then expose only that person's prefix. The primary loss is each participant's absolute difference between predicted and observed log concentrations averaged with equal weight across the nine future values at the 30 min origin. Compare **joint minus own**, averaged over people. Report paired wins, ties (tolerance 10⁻¹²), losses and a 95% percentile interval from 5,000 participant bootstrap refits, NumPy PCG64 seed 261227. Each resampled fit must leave out **all copies** of the scored person and weight the held-out loss by that person's multiplicity. Keep normalization inside each fit. A negative difference favors joint.

## Secondary checks

- Break down the primary contrast by marker and time. Report log errors as well as errors in assay units, and error in the two subsequent log changes from 60 to 90 and 90 to 120 min. A good mean level can coexist with a poorly predicted direction.
- Repeat own and joint using only minute 0 as B. Compare three pre-load samples against one on the same participants, with the same paired bootstrap refits at the 30 min origin. These draws can differ biologically and analytically. They are not technical replicates.
- Measure 120 min errors when 60 min, then 90 min observations become available. Use no future information to choose a model for a person. Compare time median, carry and refits at their corresponding origins. Describe the effect of transferring the joint and own fits across the numerical `gfr_comb` split at 60 in each direction, 55 and 36 people. This is internal subgroup transport.
- External check for **glucose alone**. Use the 57 first visits in [Isaksen et al.](https://doi.org/10.18710/KRYLXN) from the existing loader. Use the SUGAR complete-case cohort, minute 0 only for B, fit through minute 30, and freeze before transfer. Compare same-marker log levels against adding the log 30-to-0 insulin ratio. Include carry and the source time median. Use only the insulin ratio because documentation on absolute units is inconsistent. No external GLP-1 claim.
- Secondary results are descriptive, without multiplicity adjustment. No marker ranking, clinical rule or independent validation claim from these reused records. Changing cutoff or baseline changes the information available. It does not establish an effect of drawing more blood on health.
