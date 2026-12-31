# Does a renal flow response transfer across measurement methods?

A follow-up to the [steady kidney experiment](KIDNEY_FLOW_PLAN.md). Our pressure-only calculation already missed the direction of a human MRI response. Freeze this secondary test before opening the second study's response plots. We have seen both abstracts, methods, baseline tables, plot captions and the MRI outcomes. We know approximate pressure changes at the highest suction level from the Doppler abstract. We have downloaded the second study's figures and checked their dimensions and digests. We have not read the heights of the plotted responses or scored any transfer.

## Development data

Use [van der Bel et al.](https://doi.org/10.1007/s10286-018-0570-7), Table 2. Eight healthy adults underwent lower body negative pressure (LBNP). Use the group means under suction and the preceding baseline. For the two levels, x is suction magnitude divided by 30 mmHg, so x = 0.5 and 1. Both stages followed baseline in sequence. Time, dose and carryover can be confounded.

| Phase | Mean arterial pressure P, mmHg | Renal flow Q, mL/min |
|---|---:|---:|
| Baseline | 85 | 1152 |
| −15 mmHg | 83 | 1039 |
| −30 mmHg | 86 | 950 |
| Recovery | 85 | 1012 |

The authors measured right renal artery flow by phase-contrast MRI and assumed symmetry. Use dimensionless ratios. No conversion to the reconstructed kidney's size. Do not mix the table and abstract values. Do not fit recovery. Report it as a check on assuming an immediate return to baseline.

## Models

Keep geometry and the downstream pressure fixed. When body pressure is used as the inlet proxy, the pressure-only flow ratio in the full passive network reduces to `D = (P − 50) / (P0 − 50)`. Fit a shared increase in effective resistance with LBNP, `exp(b x)`. Learn b by unweighted least squares of `log(D) − log(Q/Q0)` on x through zero, using the two MRI stages only. Predict `D exp(−b x)`. The coefficient summarizes a whole bed and cannot identify where a branch constricted.

Use the following comparisons.

- Constant response, ratio 1.
- Pressure only, D.
- Perfect pressure buffering plus an empirical stage response. Replace D by 1 for both fitting and prediction and estimate a second slope by the same method.
- Zero downstream pressure. Use P/P0 throughout instead, report both the pressure-only and fitted predictions.

These are competing descriptions. At a fixed driving pressure change, every possible geometry with linear resistances has the same D. Successful transfer would not establish the spatial mechanism.

## External data

Use [Clark, Monahan and Drew](https://doi.org/10.14814/phy2.13674), Table 1 and Figures 3 and 4A. The younger and older groups each have ten people. Compare the two stages before supplementation, weighting each of these four age-by-stage group summaries equally. Read the relative change in renal blood flow velocity by Doppler. Use their plotted change from baseline in mean arterial pressure and Table 1 baselines. Convert absolute changes to percent using the respective group baseline if plotted in absolute units. If already in percent, use those changes as published. Preserve signs and units. This study reports the same pre-intervention observations as the group's earlier publication. Count them once. Use repeat visits after supplementation separately as a sensitivity analysis. Make no claim about supplementation.

Use the public copies `PHY2-6-e13674-g003.jpg` and `PHY2-6-e13674-g004.jpg` from the PMC open access release PMC5907940.1. Their SHA-256 values start `0bcc47b1e60ca308` and `65a86aca7679686e`. Record pixel landmarks and the affine scale defined by the outermost labeled axis ticks. Use the center of each marker or terminal edge of each bar, with the caption and text as cross-checks. Keep original images outside the repository.

## Scoring rule

For comparison only, assume fractional velocity change equals fractional volumetric flow change. This requires stable effective cross-section and comparable velocity profiles. Velocity cannot establish volumetric accuracy. Differences between ratios of group means and group means of individual ratios also remain.

1. Primary contrast is mean absolute error (percentage points) of the fitted pressure + suction model minus that of D alone across the four first-visit comparisons. A favorable result requires a negative difference and improvement in both age groups. Report the errors for each stage, all other models and repeat visits regardless of the result.
2. Shift every extracted pressure and velocity marker independently within ±2 vertical pixels, with the axis mapping fixed. Report the most and least favorable primary difference across integer pixel offsets. This only tests digitization. Do not construct participant intervals from published group data.
3. Compare the fitted flow response with what recovery would imply at x = 0. Do not select or refit a model from the external results. No change to personal calibration or to the daily model based on these aggregate data.
