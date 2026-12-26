# Can the early response predict departures from a common two-hour curve?

## Question and scope

Given **only** the fasting and 30 min blood panel from a 75 g oral glucose tolerance test (OGTT), does correcting a population response reduce error at 120 min in another person? A second question is whether the *other* early markers help once we know a marker's own early change. We will show failures by output even if the joint score improves.

[CellGemma, Wang et al.](https://storage.googleapis.com/deepmind-media/gemma/cellgemma-report.pdf) separates a shared response from a context-specific deviation. Here we borrow this statistical question for people and measured circulating markers. We use ordinary regression on four measured ratios. No cell-level targets, generated expression, treatments or transfer of weights. A plasma concentration combines production and clearance. The experiment cannot read secretion from a tissue image, predict an individual's response to a mixed meal or estimate a causal effect.

This is an exploratory reuse of **previously seen cohorts**. Prior work [predicted absolute glucose and insulin](CHALLENGE.md) from different histories. Before writing this plan we read the source documentation and column names for the new targets. We have not compared these forecasts or inspected their errors. This is an internal analysis plan, not a registered clinical study.

## Records

- Primary panel from [A. Ahmadi, SUGAR, Figshare v1](https://doi.org/10.6084/m9.figshare.24978102.v1). Reuse the exact file digest and unique-person check in [challenge_data.py](challenge_data.py). Include one row per person with all twelve strictly positive finite measurements. Use columns `og`, `oi`, `ocpep`, `glucagon` (glucose, insulin, C-peptide, glucagon) each suffixed by `.0`, `.30`, `.120`. No clamp or integrated variables. Count exclusions. Keep identifiers out of all features and exports. Retain `gfr_comb` only for a separate split.
- Source headers omit some units. Ratios within one marker and one person cancel a constant positive unit multiplier. They do not remove a time-varying assay bias. Report no cross-marker concentration ratios.
- External stress test for glucose and insulin only. Take the exact [Isaksen et al.](https://doi.org/10.18710/KRYLXN) baseline panel from `challenge_data.development` with its previous complete-case rules. No Norwegian row or statistic enters a fit. The existing selection uses availability at intermediate times. Only 0, 30 and 120 min values enter this analysis. These people were used in earlier studies, so this is a test of transfer between data sources and is not a previously untouched cohort.

## Frozen forecasts and score

For each analyte, write x = ln(C30/C0) and y = ln(C120/C0). Use one leave-one-person-out fold per complete SUGAR record. Refit everything inside the fold. A person receives four predictions per method.

1. Carry the 30 min measurement forward, predicting x.
2. Use the training mean of y for that marker. On the original ratio scale this is a geometric mean.
3. Add a correction learned from just the same marker's x.
4. Add a correction learned from all four x values (**primary model**).
5. For glucose and insulin also fit a correction using the first two x values alone. Carry this two-input fit, the training mean, same-marker fit and last observation to the external study after refitting on all complete SUGAR rows.

For corrections, center the training targets and center and scale each input by its training mean and population standard deviation. A constant input contributes zero. Fit each target with mean squared error plus 0.10 times the sum of squared coefficients. No hyperparameter search. Add the predicted residual back to the target mean. Do not truncate any forecast in scoring. Log effects add, their exponentiated factors multiply.

The primary comparison is the mean over people of each person's four-marker mean absolute log error for method 4 **minus** method 2. A negative difference favors conditioning. Log errors weight proportional over- and undershoots equally. A factor of exp(mean absolute log error) is an average multiplicative miss, not a percent of variance explained. A joint gain can be driven by one high-variance channel. Report method 4 versus 3, all individual marker errors and signed mean errors. Compare 4 with 5 on glucose and insulin. For paired differences use 10,000 percentile bootstrap resamples of complete person-level error vectors with NumPy PCG64 seed 261226. These are conditional summaries of the scored predictions. They do not model refit uncertainty or make secondary analyses confirmatory.

## Checks against misleading gains

- Estimate how often each prediction beats its comparator, counting ties separately. Check portability by fitting within one numerical filtration stratum (below 60 vs at least 60) and testing in the other, then reverse. Drop missing filtration values just for these splits. Suppress any split with fewer than 15 people on either side. No diagnosis is inferred from this split.
- A common denominator can induce correlation and a frozen last observation can benefit from shared measurement error. Repeat the four-marker comparison using **ln(C120/C30)** as the prediction target and the same inputs. Restore the fasting reference by adding x before scoring. This changes the reference forecast and tests dependence on the anchor. Neither specification identifies a biological mechanism.
- Quantify dispersion as the 10th and 90th percentiles of signed observed-minus-predicted log errors by marker in the primary out-of-fold predictions. These are empirical errors, not a personal range or a coverage guarantee.
- Verify row-order and positive unit-scale invariance, held-out endpoint isolation, constant-feature handling, and browser vs offline agreement on artificial inputs. Publish only aggregate scores, limits and model coefficients or sufficient statistics. Keep workbooks and per-person predictions outside the repository.
