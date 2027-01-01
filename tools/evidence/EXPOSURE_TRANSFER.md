# What transferred to another empagliflozin study?

[Plan](EXPOSURE_PLAN.md) at `4ec4c21c` ·
[Development and units](EXPOSURE_DEVELOPMENT.md) at `b203195b` ·
[Detailed results](exposure_transfer.json)

These are retrospective checks of **adult study averages**. PK denotes
pharmacokinetics, UGE is urinary glucose excretion, and AUC is the area
under a plasma concentration curve. All predictions below use the earlier
development commit. No adjustment to an external outcome except the
explicitly conditional use of paired AUC in the interaction analysis.
The results concern short-term exposure and urine collection. They do
not support clinical dosing, health decisions or equivalence claims.

The subsequent [urine audit](EXPOSURE_COHORT_URINE_AUDIT.md) rules out
using the Egyptian urinary glucose comparison as a reliable mass endpoint.

## What to fix first

1. **The early rise and the peak.** In a 10 mg Chinese study, mean
   plasma concentration was already 26.9 ng/mL (fasted) or 8.2 ng/mL
   (fed) at 15 minutes. The model's hard 20.2 minute delay forces
   both estimates to zero. At 30 minutes the error remains large.
   A distribution of arrival times and variability across participants
   could smooth the onset. The peak of a group mean curve and the mean
   of individual peaks have different mathematical definitions.
2. **Food.** A rate-only adjustment after matching extent delays the
   fast-absorption model's peak to 3.31 h versus a reported 1.67 h.
   The equivalent slow-absorption model gives 1.98 h. The best check
   would use new trials separating formulations and reporting food
   timing alongside concentration profiles.
3. **Terminal decline.** The locked half-life is high for all three
   external articles. Short sampling (only 12 h in one report), assay
   limits and how the terminal slope was estimated matter. Test the
   same estimator on the actual sampling grid before changing elimination.
4. **Redistribution and interactions.** AUC alone misses a large
   peak increase with a single rifampicin co-exposure. The proportional
   input hypothesis also misses it. Examine renal and nonrenal
   pathways and the distribution kinetics separately.
5. **Renal function and glucose.** In a severe impairment stratum
   the model predicts a 1.31-fold AUC ratio versus 1.67 observed.
   Replacing the assumed renal clearance with the measured ratio
   gives 1.36. Holding nonrenal clearance, binding and availability
   fixed may be too restrictive. Group filtration ranges, indexed
   vs absolute GFR, time-resolved glycaemia, baseline glycosuria and
   residual reabsorption all matter. A 96 h extrapolation also
   substantially overestimates UGE in a healthy comparison.

## Plasma

Primary fasted single-dose or stand-alone comparator arms. No mixed
concentration units. Each study contributes once to each eligible
endpoint. Ratios below are predicted over observed values. AUC∞ and
Cmax are different endpoints. Some registry means are geometric or
adjusted, some articles report arithmetic summaries.

| Source | AUC ratio | Peak ratio | Context |
|---|---:|---:|---|
| NCT01242176 | 1.065 | 0.843 | Final formulation |
| NCT01301742 | 1.176 | 1.069 | Standalone arm |
| NCT01634100 | 0.989 | 0.856 | Same standalone arm for two contrasts |
| NCT01304329 | 0.994 | 0.832 | Standalone arm |
| NCT01276301 | 1.067 | — | Cmax unit listed as nmol, 0.820 if nmol/L |
| PMC10377562 | 0.815 | 0.665 | Seoul, 27 reference exposures |
| PMC5451423 | 1.350 | 1.118 | Six men, sampling stops at 12 h |
| PMC12988607 | 0.750 | 0.622 | Pooled test and reference formulation |

Registry monotherapy arms refer to the standalone oral condition.
Meal separation is not equally detailed in every record. For
PMC12988607, 56 fasted and 58 fed profile records pool the two
formulations from 28 and 29 participants respectively. Counting each
record as an independent person would double the sample size.

| Forecast | AUC∞, 8 studies | Cmax, 7 studies |
|---|---:|---:|
| Dose rule | 1.207 | 1.206 |
| One compartment plus anchor | 1.147 | 1.704 |
| Exchange plus anchor | 1.147 | 1.252 |
| Exchange before anchor | 1.224 | 1.180 |

Multiplicative score = exp(mean absolute log ratio), best 1. The
calibration targets AUC. It improves AUC but hurts peak accuracy.
The locked exchange model has 13.9% and 19.6% absolute percentage
errors, respectively. Its half-life score is 1.46 in three articles.
The equal AUC scores after anchoring follow from the same clearance.

**Time series.** PMC12988607 Table 2 gives 19 positive means per food
condition. Mean absolute log error includes 18 times starting at 0.5 h.
The 0.25 h error is retained for peak-normalized absolute error. The
predose value is below quantitation. Never impute it as a measured zero.

| Model | Multiplicative score | Fasted error / peak | Fed error / peak |
|---|---:|---:|---:|
| Single | 1.793 | 25.49% | 30.56% |
| Exchange, fast input | 1.374 | 16.32% | 16.22% |
| Equivalent slower input | 1.293 | 16.32% | 11.70% |

The exchange model passes both planned comparisons against the single
compartment here. This is **one** external study. Different absorption
models can be indistinguishable on the development plasma curves.

**Departures.** Keep PMC8879246 separate. The reference AUC to last
sample exceeds reported AUC∞ (596.55 vs 527.05) and Table 1 does not
separate the fasted and fed reference summaries. The raw fasted model
ratio against that reference AUC∞ is 1.90. In PMC8167502, participants
fasted then ate immediately after the tablet. The two reported periods
are a separate sensitivity, with predicted-to-observed peak ratios 0.98
and 0.92. No training on either report. The trial order is fixed and
the two periods cannot isolate circadian effects.

## Urinary glucose

**Later source check.** The [worksheet audit](EXPOSURE_COHORT_URINE_AUDIT.md)
found that the cumulative column changes with sample order within
intervals. Exclude the Egypt column and the two-study summary below
from mass validation. They remain here to document the original test.

Compare **grams collected in 24 h**. Seman et al. (PMID 27121669)
is one separate study. Read the six eligible 0.5–100 mg bars from
Figure 2 of the review PMC3927118. Checking the text instead for the
0.5 and 50 mg references (the latter from a food comparison) changes
the exchange model error from 4.44 to 4.03 g. No artwork is distributed.

| Prediction | Seman MAE, g | Egypt MAE, g | Study mean, g |
|---|---:|---:|---:|
| Dose response | 5.76 | 15.00 | 10.38 |
| One compartment | 4.28 | 15.00 | 9.64 |
| Exchange | 4.44 | 15.00 | 9.72 |

PMC8167502 gives 69 and 39 g in its text as the evening and morning
totals. Table 2 places them in a 12–24 h row, with smaller values
in earlier intervals and inconsistent use of the word cumulative.
The narrative primary and summed-row sensitivity stay separate.
Every predicted value between 39 and 69 g ties at 15 g average error
when timing is ignored. Summing the four rows would instead give
53.74 g mean error for the exchange model. There is no credible
interval-by-interval score here. PMC12988607 reports a urine
**concentration**. It cannot supply the missing collected mass.

The exchange model did not beat the dose rule in two studies, so the
planned glucose transfer criterion failed. The NCT01111318 normal
liver comparator reported 86.6 g in 96 h after a historical 50 mg study
condition. Our 96 h extrapolation overshoots by 52.92 g.

## Interaction diagnostics

Input the published paired AUC ratio. Predict the Cmax ratio with
unchanged input and a change in **total** clearance, adjusting only
enough to match AUC. For steady intervals use five daily events
for the nominal day-5 comparison. Warfarin had a different multi-day
coadministration schedule, so this is a steady-interval approximation.
Input-only scales Cmax by the AUC ratio. It can require impossible
availability. Both are conditional diagnostic calculations. Ratios and
90% CIs below come from the registry analyses, with separate units
checked for the underlying measurements.

| Coadministration | Trial | AUC ratio | Observed peak [90% CI] | Fast input | Slow input |
|---|---|---:|---:|---:|---:|
| Gemfibrozil | NCT01301742 | 1.585 | 1.150 [1.062, 1.246] | 1.060 | 1.255 |
| Single rifampicin | NCT01634100 | 1.352 | 1.751 [1.601, 1.916] | 1.041 | 1.167 |
| Probenecid | NCT01634100 | 1.535 | 1.256 [1.137, 1.388] | 1.056 | 1.237 |
| Simvastatin | NCT01304329 | 1.021 | 1.095 [0.969, 1.237] | 1.003 | 1.011 |
| Ramipril | NCT01284621 | 0.966 | 1.045 [0.977, 1.118] | 0.990 | 0.978 |
| Warfarin | NCT01111331 | 1.009 | 1.006 [0.898, 1.128] | 1.003 | 1.006 |
| Verapamil, sensitivity | NCT01276301 | 1.030 | 0.924 [0.854, 1.000] | 1.004 | 1.016 |

Count the two contrasts sharing NCT01634100 as one study. The main
five-study absolute percentage errors are 11.65% for no effect,
14.99% for proportional input, 10.94% for one compartment, 10.02%
for fast absorption and 8.14% for slow absorption with exchange.
Including the dimensionless verapamil contrast gives 11.08%, 14.40%,
10.53%, 9.80% and 8.44%. No claim of safety or clinical relevance.
A single rifampicin dose in this trial does not test chronic induction.

If unchanged urinary recovery is 0.227 of the oral dose, the share of
systemic clearance is 0.227/F. With **assumed** F = 0.75 and everything
else fixed, even complete removal of that route bounds the single-dose
AUC ratio at 1.434. Gemfibrozil and probenecid exceed this bound even
at the lower ends of their reported AUC intervals. At F = 0.55 the
ceiling becomes 1.702. This dependence on unmeasured F is central to
interpreting the mechanism.

## Stress tests

NCT01316341 (PMID 26101175) included days 1 and 3–9. Use day 1 AUC∞,
day 9 AUC over the dosing interval and a matched 24 h UGE change for
each day, excluding placebo from the treatment forecasts. Under the
healthy calibration, the modeled peaks reach just 55–59% of reported
peaks. Replaying the healthy glucose reference underestimates changes
by 17–43 g. Higher glucose test inputs can reverse the error. No
individual glucose was recovered from the summaries.

Use NCT01581658 (PMID 25199997) adjusted 24 h changes to show the
sensitivity to glucose. Assume absolute filtration 100, 75, 45 and
22.5 mL/min as examples across the four groups. At 100, 150 and
200 mg/dL the mean absolute errors are 17.36, 9.92 and 20.52 g.
These are hypothetical inputs. Indexed eGFR categories do not supply
each participant's absolute filtration. NCT01907113 (PMID 23859488)
lists baseline 24 h and follow-up collection windows through 96 h.
Report its glucose contrasts only relative to normal function. Never
silently equate that endpoint with a 24 h mass. Dialysis outcomes were
excluded. See the machine-readable results for all tested strata.

## Reproduce offline after collection

Use NumPy and PyMuPDF, plus SciPy to repeat development. The optional
download helper uses the original journal, public PMC article records
and ClinicalTrials.gov result records. Supply a new directory outside
the repository as `WORK`. Primary material stays there. Respect each
source's terms. If J-STAGE is temporarily unavailable, save the
[publisher PDF](https://www.jstage.jst.go.jp/article/dmpk/28/3/28_DMPK-12-RG-082/_pdf)
to `$WORK/fgJapan.pdf` and repeat. Hash and unit checks stop on changed
articles, figure versions, trial identities or incompatible endpoints.

```sh
python -m tools.evidence.exposure_fetch "$WORK"
python -m tools.evidence.exposure_train "$WORK/fgJapan.pdf" "$WORK/NCT01451775.json" --out "$WORK/refit.json"
python -m tools.evidence.exposure_transfer "$WORK" "$WORK" --out "$WORK/rescore.json"
python -m pytest tests/test_exposure.py tests/test_exposure_transfer.py tests/test_source_index.py
```

The scorer always loads the committed development lock, never the local
refit. A separate per-trial API download and an earlier bulk-registry
export gave byte-identical scores. Optimizer roundoff can vary across
SciPy versions. These checks do not make clinical predictions exact.
