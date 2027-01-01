# Why changing only the average cannot repair the Korean trial miss

[Main comparison](EXPOSURE_COHORT_KOREA.md) · [Exploratory calculations](cohort_korea_diagnostics.py) · [All values](cohort_korea_diagnostics.json)

**After seeing outcomes.** These diagnostics address the shape of the
endpoint distribution and the differences between categories reported
by Lim et al. Neither was used to fit or select any default. The
published data are aggregate summaries. We have no measurements linking
an individual participant to a model prediction.

## A limit on any prediction at the original residual SD

Subtract the reported rate below 6.5% from the rate below 7% to obtain
the share in [6.5%, 7%). The two binary outcomes must refer to the
same participants under the same missing-data rules.

| Study | Group | Observed | Original | Trained on four earlier controls |
|---|---|---:|---:|---:|
| [Lee 2026](https://doi.org/10.1111/dom.70386) | Control | 17.80% | 12.11% | 11.91% |
| Lee | 10 mg | 26.30% | 20.71% | 23.63% |
| Lee | 25 mg | 25.90% | 21.14% | 24.08% |
| [Lim 2026](https://doi.org/10.1111/dom.70669) | Control | 18.42% | 14.48% | 15.26% |
| Lim | 10 mg | 35.53% | 21.42% | 24.94% |
| Lim | 25 mg | 41.90% | 21.46% | 24.81% |

The original model adds normal residual noise with SD σ = 0.60 pp
to every conditional prediction. For any interval of width h, the
largest probability in a normal distribution of fixed SD occurs when
the mean falls at the center, by symmetry and the density decreasing
on either side. Each simulated patient therefore contributes at most
**2 Φ(h / (2 σ)) − 1**. The same bound holds after any non-negative
normalized reweighting of the patients, or even a different predicted
mean for every patient. With h = 0.5 pp this gives **32.308%**.

This is a bound on the model's **expectation**. Sampling variation can
produce higher observed percentages. Assay rounding, unequal variance,
enrollment and missingness may also matter. Treating a missing value as
a failure on both thresholds does not place it in the middle band.
None of these summary rates identifies the cause of the discrepancy.

### What if we knew Lim's adjusted changes in advance?

Move every conditional mean in one arm by the same amount to match
the trial's reported least-squares change. Keep the weighted baseline,
response differences between people and residual SD fixed. This is a
deliberately outcome-informed diagnostic. An adjusted model estimate
and the mean change in the cohort analyzed for responder rates need not
coincide. The column using the control change adds −0.22 pp to every
prediction. The arm-specific column instead centers mean changes at
−0.22, −0.76 and −0.83 pp from Lim Table 2.

| Arm | Target | Original | Control change | Arm-specific change | Observed |
|---|---|---:|---:|---:|---:|
| Control | <7% | 21.12% | 30.45% | 30.45% | 25.00% |
| Control | <6.5% | 6.65% | 11.73% | 11.73% | 6.58% |
| 10 mg | <7% | 47.12% | 56.65% | 53.49% | 53.95% |
| 10 mg | <6.5% | 25.70% | 34.73% | 31.56% | 18.42% |
| 25 mg | <7% | 50.31% | 59.53% | 56.11% | 55.41% |
| 25 mg | <6.5% | 28.85% | 38.04% | 34.45% | 13.51% |

Matching both active changes yields absolute errors below 1 pp at 7%
while pushing the largest error over 20 pp at 6.5%. This is a reason
to evaluate multiple thresholds and continuous outcomes together.
Fitting to one threshold can conceal a large error elsewhere.

## Separate question about variation across patients

[Lim et al., supplementary Table S3](https://pmc.ncbi.nlm.nih.gov/articles/PMC13146161/)
gives adjusted changes versus placebo for pooled 10 and 25 mg. Take
the unchanged model from the locked forecast and split the weighted
cohort. Do not rematch the subgroups. Combine the two dose predictions
with overall active weights 76/150 and 74/150. The exact dose mixture
in each cell is unknown. The estimates in pp of HbA1c are comparisons
against concurrent control. They are not differences between the raw
HbA1c levels in two sets of people.

| Subgroup | Active / control N | Reported difference [95% CI] | Model |
|---|---:|---:|---:|
| Male | 83 / 34 | −0.56 [−0.87, −0.25] | −0.701 |
| Female | 67 / 42 | −0.55 [−0.83, −0.27] | −0.602 |
| <65 years | 98 / 46 | −0.63 [−0.89, −0.36] | −0.699 |
| ≥65 years | 52 / 30 | −0.47 [−0.81, −0.13] | −0.577 |
| BMI ≥25 | 71 / 40 | −0.57 [−0.91, −0.22] | −0.646 |
| BMI <25 | 79 / 36 | −0.59 [−0.84, −0.34] | −0.660 |

For sensitivity enumerate every possible allocation of the 76 lower-dose
recipients across a pair of cells given its two active Ns. Each combination
keeps the modeled dose mean within a cell fixed. Extreme allocations can
be implausible. The resulting envelopes convey only allocation uncertainty.
They exclude sampling error and do not estimate a confidence interval.

| Difference between effects | Reported | Model | Equal dose shares | Feasible dose allocation range |
|---|---:|---:|---:|---:|
| Female minus male | +0.010 | +0.099 | +0.099 | +0.028 to +0.169 |
| ≥65 minus <65 | +0.160 | +0.122 | +0.122 | +0.065 to +0.178 |
| BMI <25 minus ≥25 | −0.020 | −0.014 | −0.014 | −0.088 to +0.063 |

Across these three overlapping comparisons MAE was 0.0445 pp versus
0.0633 for always predicting equal effects. The age contrast drives
most of that gain. Sex is closer to zero than to the model estimate.
The comparisons share people, the reported point estimates are noisy,
and the subgroups can differ in other characteristics. No causal claim
about sex, age, BMI or an identifiable person follows. The country of
the trial does not define a race or a pharmacological coefficient.

The main [outcome reader](cohort_korea_outcomes.py) and the S3 reader
use [attributed aggregate facts](EXPOSURE_COHORT_KOREA_PLAN.md).
Reproduce the diagnostics offline or add `--folder` with the pinned
supplement downloaded as in the main comparison.

```bash
python -m tools.evidence.cohort_korea_diagnostics
python -m pytest -q tests/test_cohort_korea_diagnostics.py
```
