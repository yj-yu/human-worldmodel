# When the virtual population gets a sex contrast backwards

[Bilingual report and CSVs](../../docs/research/trial-contrast.html) ·
[Forecast commit](https://github.com/yj-yu/human-worldmodel/commit/3c70dc02b717a9167f6d0b98368274165453819f) ·
[Plan](EXPOSURE_COHORT_EFFISAEM_PLAN.md) · [Frozen predictions](cohort_effisaem_lock.json) ·
[Source checks](cohort_effisaem_outcomes.json) · [Planned scores](cohort_effisaem_score.json) ·
[Post hoc cases](cohort_effisaem_cases.json) · [Equation limits](cohort_effisaem_bounds.json) ·
[Compare sex](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/effisaem) ·
[Compare age](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/age-gap) ·
[Browser inputs](cohort_effisaem_browser.py)

**The predicted female minus male change in HbA1c was +0.101 percentage
points (pp). The reported contrast was −0.300 pp.** The prediction
was worse than assuming equal changes. The younger group had a larger
fall than the older group, as predicted. In that comparison, rounding
alone could reverse a small improvement over the equal-change baseline.
The model underestimated the fall in all 13 subgroups.

These are 12-week changes in one open-label observational cohort.
[Saifuddin et al.](https://doi.org/10.4103/ijem.ijem_189_23)
allowed adjustments of other glucose-lowering drugs and intensified
lifestyle counseling. The simulation assumes no additional drift.
The observed differences include concurrent care and selection.
They cannot identify sex-specific drug effects or individual benefit.

## Study and arithmetic

The article's disposition paragraph reports 1,600 screened, 1,498
enrolled, 1,449 seen at week 6, 1,411 continuing and 1,355 seen at
week 12. The abstract describes 1,449 as initiating treatment. We kept
that discrepancy. Tables 1–3 cover 1,340 completers, including 102 on
the higher dose by study end. Baseline summaries are conditional on
completion. We cannot recover outcomes for people lost to follow-up.

We used **week 12 minus baseline**. We reversed the published reduction
and interval endpoints together. Direct subtraction of the printed means
agrees in each scored cell. Table 1 uses the heading "Sex" and Table 2
uses "Gender". We retain the two reported categories without assuming
how they were assigned. Counts below come from Table 1. The two tables
disagree on where exactly 10% HbA1c belongs. Counts in that partition
are illustrative for the outcomes.

| Group | Baseline n | Reported change (95% interval) | Forecast | Error (pp) |
|---|---:|---:|---:|---:|
| All | 1340 | −1.6 [−1.6, −1.5] | −0.708 | +0.892 |
| Female | 636 | −1.7 [−1.9, −1.6] | −0.655 | +1.045 |
| Male | 704 | −1.4 [−1.5, −1.3] | −0.756 | +0.644 |
| 20–50 years | 678 | −1.6 [−1.7, −1.5] | −0.798 | +0.802 |
| >50 years | 662 | −1.5 [−1.6, −1.4] | −0.616 | +0.884 |
| BMI <23 | 74 | −1.9 [−2.4, −1.5] | −0.681 | +1.219 |
| BMI 23 to <27.5 | 318 | −1.9 [−2.1, −1.6] | −0.736 | +1.164 |
| BMI ≥27.5 | 948 | −1.4 [−1.52, −1.3] | −0.701 | +0.699 |
| HbA1c 7.5 to <8.5% | 178 | −0.9 [−1.1, −0.8] | −0.587 | +0.313 |
| HbA1c middle | 612 | −1.2 [−1.3, −1.2] | −0.694 | +0.506 |
| HbA1c high | 550 | −2.1 [−2.3, −1.9] | −0.762 | +1.338 |
| eGFR ≥90 | 240 | −1.7 [−1.9, −1.5] | −0.852 | +0.848 |
| eGFR 60 to <90 | 656 | −1.5 [−1.6, −1.4] | −0.727 | +0.773 |
| eGFR 30 to <60 | 444 | −1.6 [−1.7, −1.4] | −0.601 | +0.999 |

The first BMI band has a synthetic effective size of about 75.
The baseline distribution of HbA1c cannot fit the model's range,
even allowing for rounding. High HbA1c is a **category** for grouping
and weighting. Neither target rates nor final values are scored.
These are predictions from the model of change with this limitation.

## Planned comparisons

| Difference (pp) | Observed | Forecast | Absolute error | Equal-change error | Difference of errors |
|---|---:|---:|---:|---:|---:|
| Female − male | −0.300 | +0.101 | 0.401 | 0.300 | +0.101 |
| 20–50 − older | −0.100 | −0.182 | 0.082 | 0.100 | −0.018 |

Rounding each printed change by ±0.05 puts the observed contrasts in
[−0.40, −0.20] and [−0.20, 0.00]. The excess absolute error stays
+0.101 pp for sex and spans −0.182 to +0.182 pp for age. Subtracting
opposite endpoints of group intervals gives [−0.60, −0.10] and
[−0.30, +0.10]. Treating the printed intervals as independent normal
approximations gives [−0.480, −0.120] and [−0.241, +0.041]. Neither
construction is a reported contrast interval. Width rounding, site
effects and a dispersion inconsistency below limit inference.

| Partition | Cell MAE | MAE after centering | Centered MAE with equal changes |
|---|---:|---:|---:|
| Sex | 0.845 | 0.201 | 0.150 |
| Age | 0.843 | 0.049 | 0.050 |
| BMI | 1.027 | 0.264 | 0.267 |
| Initial HbA1c | 0.719 | 0.471 | 0.533 |
| eGFR | 0.873 | 0.090 | 0.067 |

Centering subtracts each series' own all-participant mean change.
It uses the observed outcome and cannot serve as a prediction.
It shows why an average shift fitted to this study would leave the
sex contrast wrong and the severity gradient too flat. The same
people contribute to every partition. No pooled test across them.

All nine sensitivity forecasts retained a positive female minus male
difference. Direct FPG input changed the overall prediction from
−0.708 to −1.002 pp but increased the sex contrast to +0.156 pp.
Holding clinical inputs fixed in the paired model accounts for
+0.070 pp of the primary forecast. Profile composition accounts for
+0.032 pp. Rounding affects the sum. The predicted exposure difference
was +114 ng·h/mL despite a smaller predicted reduction in women.
There are no observed plasma profiles for this comparison.

## Post hoc error investigation

### Do the reported spreads agree?

If the sex rows partition the same 1,340, the two week 12 SDs,
1.2 and 1.3, imply a pooled sample SD of at least

`sqrt((635 × 1.15² + 703 × 1.25²) / 1339) = 1.203`.

This even discards the nonnegative between-group contribution and
rounds both SDs down. The overall 1.1 can round up to only 1.15.
The [consistency check](cohort_effisaem_cases.py) found no similar
contradiction in the other partitions. The cause is unresolved.
We keep the published means and avoid reconstructing individuals,
within-person correlations or precise standard errors from these SDs.

### Can selection explain the discrepancy?

* At fixed synthetic weights, allow **any** fraction 102/1340 to
  switch after six weeks. Ranking by each profile's signed contribution
  to the difference gives an exact range with fractional weights.
  The simulated female minus male difference stays +0.083 to +0.122 pp.
  The overall change stays −0.719 to −0.710 pp. This bounds only
  that one change in protocol. Background treatment can also change.
* Keeping the 26 baseline constraints, a relative entropy radius of
  0.05 allows the simulated sex contrast to cross zero but only reaches
  −0.030 pp. The age contrast can reach the observed value. Hypothetically
  fixing the two groups' FPG and eGFR differences at their modeled values
  narrows the sex and age ranges by 66% and 67%, respectively.
* Once outcomes are known, we can construct a population that reproduces
  **only** the sex contrast. The nearest such distribution on this support
  has divergence 0.665 nats per person and a female minus male baseline
  FPG difference of +65.2 mg/dL, age difference −10.7 years and eGFR
  difference +21.5. These are artificial assumptions. Other solutions
  can have different values. Its overall mean change is still −0.707 pp.
  The corresponding age fit takes 0.0254 nats and gives −0.704 pp overall.

### Which link failed?

The fasting glucose change was −3.0 mmol/L (−54.05 mg/dL) in Table 3.
The model predicted −28.20 mg/dL. Multiplying the fasting error by
the model's ratio of mean changes gives +0.649 pp of the +0.892 pp
HbA1c error. Substituting the observed fasting change still leaves
+0.243 pp. This is arithmetic with future data. It cannot attribute
causes or predict a new case.

For this [turnover model](../../src/human_worldmodel/trials/response.py),
let F(t) denote the size of the **fall** in fasting glucose in mmol/L and
H(t) the fall in HbA1c in pp. Starting at zero difference, H follows
`dH/dt = kh × (0.466 F − H)`. With fixed or increasing exposure
and fixed background, F increases monotonically toward its target.
Thus H(t) ≤ 0.466 F(t) for each profile, and also for their means.
Applying that relation to the reported 3.0 gives at most 1.398 pp.
Even 1.55 − 0.466 × 3.05 = 0.129 pp remains after rounding.
This assumes an identical cohort and treats printed means as targets,
without sampling error. A nonmonotone course or other treatment
could change the conclusion.

The observed two-hour post-breakfast fall was 4.8 mmol/L. Two points
cannot specify daily exposure. A useful follow-up needs joint time
courses of glucose, medication changes and longer-term HbA1c.
A larger glucose-to-HbA1c coefficient chosen after this case could
hurt other trials.

### Can a completely different generator recover the mean?

A separate [numerical bound](cohort_effisaem_bounds.py) goes beyond the
sample of 65,536. Allow **any dependence**, any distribution of supported
duration, sex and smoking, and only require the **four** printed means of
age, BMI, eGFR and FPG within their rounding intervals. Keep fixed effects,
the model's baseline glucose formula and no additional drift. The bound
also permits choosing freely among all four model backgrounds. The
tighter bound fixes the background proportions assumed in the forecast.

| Maximum allowed exposure protocol | Background mix | Upper bound on mean FPG fall (mg/dL) | Upper bound on HbA1c fall (pp) |
|---|---|---:|---:|
| 10 mg | As assumed | 41.77 | 1.081 |
| 10 mg | Free | 48.65 | 1.259 |
| Through 25 mg | As assumed | 46.82 | 1.212 |
| Through 25 mg | Free | 54.23 | 1.403 |

These limits describe the simulator. They have no clinical interpretation.
The HbA1c bounds are rounded **up** to three decimals. Even 1.403 is
below 1.55, the low end of the rounding interval for 1.6.

We divide BMI, eGFR and FPG into 20 × 28 × 38 boxes and check all 51
integer ages. For each background and sex, bound baseline glucose and
maximum stimulation from above and clearance from below within each
box. For positive stimulation s and baseline B the target fall B s/(1+s)
increases in both. This covers continuous inputs between grid points.
Choose coefficients β, reference means m and inputs x. For each
background j take cⱼ at least the largest box ceiling minus the smallest
β·(x−m) in the same box. Thus each fall is at most cⱼ + β·(x−m).
Taking expectations gives either the largest intercept or their
fixed-share average plus 0.05 Σ|βᵢ| for rounding. Multiply by 0.466
for the HbA1c limit. The [stored coefficients](cohort_effisaem_bounds.json)
are checked over all 1,085,280 boxes, including an upward buffer.
This floating-point check applies to the stated equations and ranges.
Measured-baseline and random-effect alternatives are outside this bound.

## Reproduce

[Source, license and baseline steps](EXPOSURE_COHORT_EFFISAEM_PLAN.md#reproduction).
Skip the first command to use the pinned aggregate observations offline.

```sh
python -m tools.evidence.cohort_effisaem_outcomes "$XML"
python -m tools.evidence.cohort_effisaem_score
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.cohort_effisaem_cases
python -m tools.evidence.cohort_effisaem_bounds
python -m pytest -q tests/test_cohort_effisaem*.py tests/test_trial_margins.py
```

## Reproduce the comparison offline

The [Studio](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/effisaem)
generates all 65,536 profiles in the browser. It uses marginal grids and
precomputed coefficients for the reference and constrained populations.
It verifies unfiltered contrasts against the archive before displaying them.
Intermediate positions mix the reference and an endpoint on the probability
scale. Both obey the specified linear constraints. KL is computed before
any lab filtering. Subset views hide the observed overlay and disable
outcome fitting. The historical table stays fixed.

The A/B examples select the first profile reaching the requested proportion
of weighted mass within each group, sorted by FPG then synthetic ID.
A tied glucose value does not imply identical covariates. The reference
female and male examples at P50 are J33997 and J35518. Their simulated
steady-state AUCs are 1,187.3 and 1,027.1 ng·h/mL. Neither the profiles nor
the curves correspond to measurements from Bangladesh. Switching to the
first-dose curve changes the plasma window only. Changes in glucose and
HbA1c still refer to 12 weeks and average the three background scenarios.

```sh
python -m tools.evidence.cohort_effisaem_browser
python -m pytest -q tests/test_cohort_browser.py -k joint
python -m pytest -q tests/test_pages_demo.py -k synthetic_trial_checks_sex
```

## Paper and aggregate downloads

The [bilingual report](../../docs/research/trial-contrast.html) contains
two static CSV downloads. Table 1 uses counts from the study's Table 1
and paired means and intervals from Table 2. The 10% boundary conflict
is flagged explicitly in rows where it matters. The contrast file
contains the two prespecified comparisons, each repeated under five
weighting settings. These rows do not represent independent studies.
The reported 95% intervals apply to changes within groups. The simulated
limits in the second CSV describe possible population weights only.

```sh
python -m tools.evidence.cohort_effisaem_paper --check
python -m tools.evidence.cohort_effisaem_tables > /tmp/hwm-effisaem-12-week.csv
python -m tools.evidence.cohort_effisaem_tables --table contrasts > /tmp/hwm-effisaem-contrasts.csv
python -m pytest -q tests/test_cohort_paper.py -k effisaem
```
