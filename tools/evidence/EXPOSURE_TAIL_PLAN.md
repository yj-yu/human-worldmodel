# Protocol for plasma after the first day

Baseline [e4c9f5fa](EXPOSURE_ROUTES.md). The clinical error at 24 h
can greatly exceed the interpolation error. Does slower or faster
exchange improve the next three days of the curve?

This is a retrospective analysis of means. The input files were downloaded
earlier. Prior reads for scoring these trials discarded plasma times beyond
24 h. Published summaries, previously inspected sources, first-day curves
and the urinary endpoints are already known. The clocks and numbers of
later rows have been inventoried. This protocol precedes scoring those
late rows. This is neither prospective registration nor an independent
cohort. No patient data, tissue localization or dosing conclusions.

## Material and endpoints

* Use all single-event groups with later plasma in the pinned
  [recovery](EXPOSURE_RECOVERY.md) and [route](EXPOSURE_ROUTE.md)
  inputs. Expect 17 groups in five trials. Seman 3 × 34, 48, 72 h,
  Zhao 2 × 36, 48 h, Macha hepatic 4 × 36, 48, 72, 96 h. Macha
  renal and Sarashina have four groups each, with 36, 48, 72 h and
  five 96 h samples across the two studies. In total expect 58 later
  group means. Keep the recorded 34 h time. Do not impute missing
  terminal points. Require valid source units, analyte, denominators,
  clocks, treatment and hash. Use 0.45091 ng/mL per nmol/L.
* On each group, use only 1, 2 and 6 h plasma, event amount and
  the existing eGFR convention. Apply the same fasted order-three
  regional prior, linked clearance and bounded portal update as the
  viewer. No 24 h concentration, later area, terminal slope, renal
  recovery, clearance assay or other group in the omitted study
  may enter the new fit for that study. Report any ties or missing data.
* Primary score is the mean absolute log ratio after 24 h, averaged
  first over times within a group, then groups within a trial and
  finally trials. Exponentiate to show a factor. Use only strictly
  positive observations in ratios. Retain any zeros for absolute
  errors and report them. Check mean absolute error (MAE) and signed
  bias in ng/mL and the signed log ratio. Also show per-trial,
  per-time and per-group results. Check the common 48 h clock,
  observations ≥1 ng/mL, deletion of the final draw per group,
  and study deletions. Small concentrations amplify relative errors.
  Missing late draws may be informative.
* Secondary checks are plasma MAE after 6 h through 24 h normalized by
  the measured group peak through 24 h, and absolute recovery error
  at the existing 24/96 h endpoint. Use the same trial and group
  weighting. Recovery is assessed on all 17 groups, including the
  normal anchors. Include a renal impairment subset separately.
  Keep the 24 and 96 h studies identifiable.

## Intervention and controls

Keep each path's apparent clearance, availability, flow rates and
eventual renal fraction fixed. Vary only the effective capacity
and bidirectional conductance of the slow exchange pool by factors
in {0.5, 1, 2, 4} for each. Recompute early posterior weights
for each candidate. Check total mass, per-path infinite AUC, and
agreement of the unmodified prediction with the existing records.
The fitted population mix can change after conditioning.

Train by leaving out an entire publication at a time. Among the 16
pairs minimize training late mean absolute log ratio on the other
four publications. Break ties by smaller total absolute log2 change,
then by ascending capacity and conductance. This single pair per fold
is the primary challenger. Keep the unmodified prior and two diagnostic
subsets (capacity only and conductance only). Compare a simple empirical
offset, multiplying future concentrations by exp(−training signed mean
log ratio) for that fold. This is a point-prediction comparator without
a mass interpretation. A second reference scales the baseline curve by
observed divided by estimated plasma at 6 h.

Call the mechanistic change promising only if it reduces both the
pooled primary score and the absolute ng/mL MAE vs the unmodified
prediction, improves the primary score in at least three trials and
increases neither first-day normalized error by more than 0.10
percentage points nor recovery error by more than 0.20 percentage
points. Report whether the empirical controls beat it. Recheck numerical
sensitivity by evaluating selected pairs and baseline on a refined
quadrature. No default change from this retrospective test. Subsequent
hypotheses prompted by the errors require a separate analysis.
