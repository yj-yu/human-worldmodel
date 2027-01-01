# A second blood test helps. What does the model add?

[Pre-outcome design](https://github.com/yj-yu/human-worldmodel/blob/4edb0d0c1a2ade0d8d6df695838209cea772b2e6/tools/evidence/EXPOSURE_COHORT_CHICAGO_PLAN.md)
· [Forecasts before month 24](https://github.com/yj-yu/human-worldmodel/blob/d0edc783d315986ad5c9ee344dce44bffbab70f8/tools/evidence/EXPOSURE_COHORT_CHICAGO_LOCK.md)
· [Scores](cohort_chicago_score.json) · [Additional analyses](cohort_chicago_cases.json)

At month 12, each person in this Chicago randomized study switched
between usual care and a pharmacist and health coach program. We used
only first-year data from **other** participants to predict each
person's second year. This is a retrospective, within-trial check of the
value of new information. The study does not compare individual drugs.

## Primary result

Adding HbA1c from month 18 reduced month-24 mean absolute error from
**1.147 to 0.952 percentage points (pp)**, a 17.0% decrease. The paired
difference was −0.195 pp (95% bootstrap interval −0.320 to −0.083).
There were 156 complete second years. The update improved 99 forecasts
and worsened 57. At least one first-year measurement was missing for
6 of the 156, so they never contributed a full training record.
For the other 150 we removed their first year from their own fit,
including every copy in 5,000 sequence-stratified participant resamples.

**A newer measurement is a strong competitor.** Carrying forward the
18-month value gave 0.974 pp. Update minus this simple rule was −0.022
(−0.102 to +0.102). Exactly 78 were better and 78 worse. Only 60/156
updates were within 0.5 pp, versus 70/156 for carry-forward. The update
had lower root mean squared error (1.267 versus 1.346) but higher median
absolute error (0.777 versus 0.700). We cannot claim a consistent
advantage over using the newer lab alone.

| Mean absolute error in pp | First year • 174 | Second year • 156 |
|---|---:|---:|
| Carry start forward | 1.318 | 1.353 |
| Program-specific mean change | 1.284 | 1.311 |
| Starting HbA1c and current program | 1.147 | 1.134 |
| Entry • add age, sex, BMI, duration | 1.149 | 1.147 |
| Latest reading | 1.007 | 0.974 |
| Two labs and program | 0.907 | 0.945 |
| Update • entry and midpoint | 0.904 | 0.952 |
| Context • update plus reported habits | 0.913 | 0.944 |

First-year entries are also predictions with the test person removed.
Among the 156, mean observed HbA1c was 8.531%, mean updated prediction
8.416%, and mean carry-forward 8.513%. Using update instead of two labs
and program added 0.006 pp of absolute error (−0.031 to +0.077).
Self-reported adherence, diet and exercise added −0.008 pp (−0.039 to
+0.047) relative to update. These comparisons were exploratory.

The descriptive error envelopes transferred from nested first-year
deletions covered 139/156 observations (89.1%) with mean half-width
2.060 pp. An envelope this wide is a warning against individual clinical
use even when coverage approaches its 90% target. There is no external
coverage guarantee or established individual counterfactual.

## Who was included?

The two study files contain 221 enrollment rows and a 221 × 4 follow-up
grid. Available HbA1c counts at 0, 6, 12, 18 and 24 months were
221, 195, 183, 183 and 170. The 183 people seen at month 12 were not
identical to the 183 at month 18. Of 172 with both, 156 also had a final
value. All available levels passed the declared range. Across the 162
with starting and final second-year levels, using entry when the
midpoint was absent yielded MAE 0.951 versus 1.139 for entry alone.
The subset missing the midpoint is too small to report separately.

| Year-two audit | Complete / enrolled | Entry | Update | Latest | Update − Entry, 95% interval |
|---|---:|---:|---:|---:|---:|
| African American | 108 / 148 | 1.151 | 0.941 | 0.954 | −0.210 [−0.366, −0.071] |
| Latino/Hispanic | 48 / 73 | 1.137 | 0.976 | 1.019 | −0.161 [−0.342, +0.007] |
| Female | 113 / 154 | 1.131 | 0.929 | 0.938 | −0.202 [−0.347, −0.074] |
| Male | 43 / 67 | 1.189 | 1.012 | 1.067 | −0.177 [−0.393, +0.057] |
| Entry age ≥60 | 58 / 79 | 0.955 | 0.789 | 0.795 | −0.166 [−0.343, −0.021] |
| Entry age below 60 | 98 / 142 | 1.260 | 1.048 | 1.080 | −0.212 [−0.373, −0.054] |
| Program first | 73 / 109 | 1.167 | 1.061 | 1.116 | −0.106 [−0.285, +0.060] |
| Usual care first | 83 / 112 | 1.130 | 0.856 | 0.848 | −0.274 [−0.431, −0.127] |

The table uses the two categories recorded in this study. The investigators
asked participants to self-identify. These labels and the trial's
eligibility criteria do not transfer directly to other surveys.
**Compare the changes in error directly.** Latino/Hispanic minus African
American was +0.050 pp (−0.176 to +0.276). One interval for a single
group excluding zero while another includes it does not establish a gap.
Female minus male was −0.025 (−0.301 to +0.218). The age contrast
was +0.046 (−0.183 to +0.259). Differing completion rates and small
denominators further limit interpretation.

The full [results](cohort_chicago_score.json) include 23 eligible
subgroups per year, counting overlapping two- and three-way combinations
of entry age band, sex and recorded group. Do not sum the rows.
We suppress score cells below 15. For example, the estimate for those
aged ≥60 in the Latino/Hispanic group was +0.029 pp (17 people,
−0.241 to +0.269). The number of comparisons is large. None warrants
a race multiplier or a claim that the model is fair for all groups.

## Additional checks after unmasking

### Can the 16 missing final observations overturn the main result?

For any true value y, the difference between |p − y| and |q − y|
lies in [−|p − q|, +|p − q|]. Sum the measured differences and add
the most adverse or most favorable possible contribution for **each**
unobserved endpoint. Both extremes are attainable by choosing y equal
to the better or worse prediction for that case.

| Second-year comparison | Observed difference | Possible mean over all with inputs |
|---|---:|---:|
| Update − Entry, n = 172 | −0.195 | [−0.247, −0.107] |
| Update − Latest, n = 172 | −0.022 | [−0.079, +0.040] |
| Update − Two labs, n = 172 | +0.006 | [−0.005, +0.017] |
| Update if possible − Entry, n = 183 | −0.188 | [−0.232, −0.101] |

The sign of the primary difference survives arbitrary missing final
outcomes **within the forecastable cohort**. These are finite-sample
bounds, separate from the sampling intervals above. They say nothing
about people who lack the required inputs, or about a new site.

### When did an update matter?

For 62 people whose measured value moved by at least 1 pp between
months 12 and 18, MAE fell from 1.404 to 1.002. For 94 with smaller
movements, it fell from 0.977 to 0.918. Keeping the latest value gave
1.019 and 0.944, respectively. This split was selected after seeing
results. It is a question for replication, not an update threshold.

### A different estimand in the original article

We independently reconstructed the adjusted HbA1c rows from
[Gerber et al., Table 2](https://doi.org/10.1001/jamanetworkopen.2023.33629)
using the [released specification](https://doi.org/10.25417/uic.24002007.v1).
The paper models **follow-up levels across visits** within each year.
The frozen prediction experiment models **a particular person's last
level**. Its complete-case differences in change are descriptive.

| Adjusted analysis | People | Measurements | Program mean (SE) | Usual care mean (SE) | Difference |
|---|---:|---:|---:|---:|---:|
| Year 1 | 204 | 378 | 8.33 (0.30) | 8.95 (0.29) | −0.62 |
| Year 2 | 190 | 353 | 8.68 (0.38) | 8.76 (0.38) | −0.08 |
| Both years | 209 | 731 | 8.51 (0.27) | 8.83 (0.27) | −0.32 |

The current-program columns in year two reverse the trial's original
sequence labels. The two annual means, standard errors and all three
contrasts reproduce the published rounding. The two pooled means were
computed here. The [replication code](cohort_chicago_replication.py)
profiles the restricted likelihood of an exchangeable covariance per
person. A random intercept plus compound symmetric noise is equivalent
to a single marginal variance and within-person correlation. The design
includes current program, visit, site, recorded sex and ethnicity,
insurance and age, plus year for pooled analyses. Categorical factors
are averaged evenly. This separate calculation uses outcomes. It does
not supply coefficients or inputs to the forecast. In particular, site,
insurance and ethnic group are absent from the prediction equations.

### What if we impute the missing lab with the demo's example?

We ran a separate exploratory check after scoring the measured visits.
In the demo we generate a hypothetical midyear value from enrollment
features, program and starting HbA1c using 195 first-year pairs. The
forecast uses 174 complete first years. In evaluation, we remove the
test person from **both** regressions. We repeat these fits for each
of the same 5,000 participant resamples, excluding every copy of the
held-out person. The forecast using the simulated value sees no test
midpoint. Comparison on the same participants requires measured outcomes
at all three visits.

| Mean absolute error, pp | First year · 174 | Second year · 156 |
|---|---:|---:|
| Entry | 1.149 | 1.147 |
| Generated lab | 1.148 | 1.138 |
| Measured lab | 0.904 | 0.952 |

Adding a generated lab to entry changed second-year error by −0.009 pp
(95% interval −0.027 to +0.008). Replacing it with the measured lab
changed error by −0.186 pp (−0.310 to −0.078). That change helped 94 and
hurt 62. The 90th percentile of absolute error was 2.37 pp with a generated
lab and 2.20 pp with a measured lab. These are empirical error distributions.
They give no individual coverage guarantee.

For each fit the generated midpoint is itself affine in the observed
features. Substituting it into the second equation produces another linear
forecast of the same inputs. Differences from entry can reflect additional
training pairs, coefficients and regularization. A generated value cannot
provide a new observation of the person. [Compare the results](cohort_chicago_synthetic.json)
and [try the synthetic editor](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/visits).

## Reproduction

Use original sources outside this checkout. The scorer checks the
[design](EXPOSURE_COHORT_CHICAGO_PLAN.md) and the
[18-month lock](EXPOSURE_COHORT_CHICAGO_LOCK.md) before scoring.
The second command verifies the first before running the post-hoc checks.

```bash
python -m tools.evidence.cohort_chicago_score /data/JNO_data1.csv /data/JNO_data2.csv
python -m tools.evidence.cohort_chicago_cases /data/JNO_data1.csv /data/JNO_data2.csv
python -m tools.evidence.cohort_chicago_example /data/JNO_data1.csv /data/JNO_data2.csv
python -m tools.evidence.cohort_chicago_synthetic /data/JNO_data1.csv /data/JNO_data2.csv
python -m tools.evidence.cohort_record_browser
python -m pytest -q tests/test_cohort_chicago*.py tests/test_cohort_browser.py
```

Sources are Lisa Sharp and colleagues, [UIC INDIGO v1, 2023](https://doi.org/10.25417/uic.24002007.v1)
and [Gerber et al., 2023](https://doi.org/10.1001/jamanetworkopen.2023.33629).
The dataset remains in copyright. See the included README and the plan for
the explicit use terms. These are derived aggregates for research.
