# Does a 150-minute update work beyond a published median?

[Earlier forecast](EXPOSURE_UPDATE.md) · [Previous median exercise](EXPOSURE_OGTT.md) ·
[Liu et al. 2026](https://doi.org/10.1038/s41467-026-71798-x) ·
[Published source workbook, CC BY 4.0](https://doi.org/10.6084/m9.figshare.28761836.v1)

## Scope and timing

This is retrospective work on **published figure data**. We have seen
the study, summary statistics, median curves and study-level errors.
The three curves contributed to earlier work on glucose dynamics. We
cannot regard this as blinded, independent external validation. The
question here concerns within-visit glucose **after** a measured early
response to a 75 g oral challenge. We cannot forecast treatment effects,
assess the efficacy of an investigational compound, make personal
medical decisions or recommend a schedule from this comparison.

Source Data SHA-256
`1a2736b2f835b1312edddeefbd2d4f2d85745a46c551d917ccfd4eb7feb99ea5`.
The [publisher copy](https://pmc-oa-opendata.s3.amazonaws.com/PMC13287472.1/41467_2026_71798_MOESM4_ESM.xlsx)
and the Figshare copy match our earlier median analysis.
Individual participant datasets are subject to the study's access
conditions. Use only the open figure source. Never join records across
figures, visits, demographic or laboratory tables, or assign a case
identity to the chart points. Process outside the checkout and release
only aggregates. No point-level values, codes, predictions, curves or
traces in the repository or browser.

Before fixing this analysis we checked the supplement's structure,
sampling times, counts and medians, with no scoring of eight-point
blocks. The sheet named Glucose Model Simulation Data fails an important
test. Its three visit medians match only 1 of the 24 time-specific
observed medians from Data in FigureS3. Maximum absolute discrepancies
are 44, 45 and 34 mg/dL respectively. It cannot stand in for observed
profiles. **Exclude it and all model predictions.** In contrast the
three time and DV column pairs in Data in FigureS1 have 15 repeats of
the ordered grid 0, 30, 60, 90, 120, 150, 180, 240 minutes and all
24 observed medians agree. DV refers to the observed dependent variable.
The 150-minute forecast and code have been public since earlier work.
Log results even when the observation check or forecast fails.

## Checks on the order of the plotted values

1. Verify the workbook, the [S3 medians](exposure_delay_score.py),
   the labels TIME and DV, the exact schedule and positivity. Read
   A:B, G:H and M:N in rows 3–122 of Data in FigureS1 in the published
   order. Each 8-row run beginning at zero defines a **candidate**
   within-visit path. Stop on unexpected input.
2. Test this ordering against an independent endpoint in the same
   source. Compare the unordered set of **net** trapezoidal areas above
   the individual's time-zero reading in mg·h/dL to the plotted
   Figure 1A glucose areas (A, C and E, rows 3–17, ignoring blanks).
   Verify the latter counts, means and sample SDs against the caption
   within 0.1. Allow for 15 vs 14 values in the last two periods. Use
   sorted one-dimensional matching with at most one omission per
   period. Report the minimum possible maximum absolute discrepancy
   and count within 0.5 mg·h/dL. Require **every** published area
   within 0.5 in all three periods to support a block comparison.
   Do not drop a block from scoring if its corresponding period
   has only 14 areas. As a diagnostic repeat with negative increments
   set to zero at the knots. This cannot change the decision.
3. Even agreement would support only the structure of the published
   figure. It cannot authenticate identifiers, link repeated visits,
   or reconcile the paper's endpoint analysis sets. If the check
   fails, display block scores only as conditional illustrations.
   A useful result even without any row links is the exact range
   of possible MAEs when later values can be permuted freely.

## Fixed calculation and reporting

Keep the [code](exposure_update.py) and [estimated gains](exposure_update_fit.json)
unchanged. Pass only time zero, 120 and 150 minutes to the main
forecast. For 180 and 240 minutes respectively, use

```text
G150 + (G0 − G120) × (t − 150) / 120
```

Compare it to returning linearly from G120 to G0 by 240 (straight),
restarting that line from G150 to G0 by 240 (restart), carrying
forward G150 (hold), and applying the same update once to **the three
early group medians** for everyone in the corresponding period.
Also report the previously frozen last-slope and offset-gain
sensitivities. No fitted gains or thresholds from the new comparison.
Keep implausible outputs and report counts outside 70–400 mg/dL.

For each supplied ordering, score forecast minus DV, absolute error,
RMSE, median absolute error and the 90th percentile of absolute error
by period and time. Compare the MAE on all 90 targets, balanced across
the three periods, to MAE at just the six group medians. Show
the within-period loss differences and win fractions, averaging the
two horizons per block. Require the area check and strict improvement
in pooled block MAE over straight, restart, hold and median-based
update to pass. For a given set of early blocks, report the smallest
and largest possible late MAEs, pairing forecasts with observations
in sorted and reverse order respectively within each period and
time. Compare the observed order with random pairing in expectation.
These bounds keep early blocks intact and allow 180 and 240 outcomes
to be rearranged separately. Calculate a second, fully marginal
comparison using the median-based forecast alone, which requires
**no** row links. Do not misinterpret 45 sets of observations from
one small fixed-sequence study as independent patients, use naive
standard errors, or label a conditional within-visit error a causal
drug contrast.
