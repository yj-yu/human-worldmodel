# How much of a trial miss is consistent with random enrollment?

[Inspect each repeat range](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/resampling) ·
[Locked means](EXPOSURE_COHORT_LOCK.md) · [Original score](EXPOSURE_COHORT.md) ·
[Code](cohort_dispersion.py) · [All results](cohort_dispersion.json)

**Post hoc diagnostic.** We had seen all outcomes and the ordering
reversal before designing this analysis. It changes no forecast. We
ask how much a new trial could move if the selected model were correct.
The calculation does not provide a validated patient or trial interval.

## Results in brief

At the illustrative background SD of 0.60 percentage points (pp),
8 of 17 differences against placebo fall outside the middle 95% of
simulated repeats. All seven observed 25 minus 10 mg contrasts fall
inside. A study can have a substantial error in both amounts that
largely cancels when the two are compared. These counts are dependent,
sensitive to the assumed variation and sometimes to rounding.

| Trial | Model 25 − 10 | Observed | Simulated P2.5 to P97.5 | Average error vs control | Error in 25 − 10 |
|---|---:|---:|---:|---:|---:|
| [NCT01193218](https://clinicaltrials.gov/study/NCT01193218?tab=results) | −0.094 | −0.25 | −0.289 to +0.101 | +0.112 | +0.156 |
| [NCT01306214](https://clinicaltrials.gov/study/NCT01306214?tab=results) | −0.095 | −0.08 | −0.244 to +0.055 | −0.260 | −0.015 |
| [NCT01370005](https://clinicaltrials.gov/study/NCT01370005?tab=results) | −0.085 | −0.04 | −0.206 to +0.033 | −0.022 | −0.045 |
| [NCT01649297](https://clinicaltrials.gov/study/NCT01649297?tab=results) | −0.088 | −0.08 | −0.227 to +0.049 | −0.215 | −0.008 |
| [NCT01734785](https://clinicaltrials.gov/study/NCT01734785?tab=results) | −0.103 | +0.09 | −0.305 to +0.099 | −0.042 | −0.193 |
| [NCT02589639](https://clinicaltrials.gov/study/NCT02589639?tab=results) | −0.099 | −0.08 | −0.319 to +0.124 | +0.183 | −0.019 |
| [NCT04233801](https://clinicaltrials.gov/study/NCT04233801?tab=results) | −0.096 | 0.00 | −0.344 to +0.150 | +0.231 | −0.096 |

All values concern the change in HbA1c, in pp. Errors are forecast
minus the difference of arm changes. The seven comparisons use the
same placebo group for the two amounts within each trial.

In NCT01734785, n = 106, 109 and 110 in the placebo, 10 and 25 mg
groups. In 3,105 of 20,000 repeats the mean change was more positive
at 25 than at 10 mg. Only 613 reached the observed +0.09 pp or higher.
For σ = 0 the two counts are 939 and 20. For σ = 1 they are 4,804
and 1,953. This is a scenario sensitivity check. The precise threshold
is vulnerable to the rounding of two arm means. The +0.09 value is
only 0.009 pp below the upper quantile at the default scale.

## Errors shared across the two comparisons

Write e₁₀ and e₂₅ for the two errors against placebo in a trial.
Average the two to measure a shared departure. Subtract e₁₀ from e₂₅
to eliminate the common control error. Take the root mean square (RMS)
across the seven studies for each quantity. The observed RMS values
are **0.175 and 0.103 pp**. Five of seven trials have like-signed errors.
The table gives the root of the mean theoretical variance and, in
brackets, quantiles of the RMS over 20,000 batches of seven simulated
studies. We hold each study’s reported arm sizes fixed.

| Background SD | Outside vs control | Outside 25 − 10 | Average RMS scale [middle 95%] | Difference RMS scale [middle 95%] |
|---:|---:|---:|---:|---:|
| 0.00 | 12/17 | 2/7 | 0.028 [0.013, 0.045] | 0.056 [0.026, 0.088] |
| 0.60 | 8/17 | 0/7 | 0.074 [0.035, 0.115] | 0.095 [0.045, 0.148] |
| 1.00 | 4/17 | 0/7 | 0.117 [0.055, 0.182] | 0.140 [0.066, 0.218] |

The common departure exceeds the central simulation range at σ = 0.60
and lies within it at σ = 1.00. In the latter scenario the simulated
SD is also larger than the normal-reference scale for **all 16**
available direct comparisons against placebo. We approximated this
scale by the registered contrast interval width divided by twice
the normal quantile at the stated confidence level (95 or 97.5%).
The median simulated-to-reference ratio is 0.41, 0.92 and 1.42 at
the three respective settings. A trial's adjusted interval can have
a different variance from our unadjusted estimator. The comparison
is descriptive. Increasing σ widens the range and leaves the expected
contrast unchanged.

NCT02453555 illustrates a systematic miss. The registered −1.14 pp lies
outside the simulated range [−0.896, −0.568] at the default setting
and remains outside with σ = 1.00. The [case replay](EXPOSURE_COHORT_GLUCOSE.md)
checks five additional baseline means. These did little to explain the
error. Variation in run-in, background treatment, overlapping rescue
policies, estimand definitions and the fasting-only response remain
possible contributors. The aggregate comparisons cannot identify which.

## Design and assumptions

1. Recreate 100,000 synthetic profiles using the frozen generator, screens,
   entropy weights, regimen and timing. Stop on a discrepancy above
   10⁻⁷ pp relative to any locked mean. Omit the separate stepped study.
2. For each of ten studies, draw a fresh independent sample with
   replacement from the matched empirical distribution in each arm.
   Use the denominator reported for the **outcome**. Other arms outside
   these contrasts do not enter the synthetic cohort. With independent
   recruitment, partitioning new iid draws at random into fixed sizes
   has the same distribution. Unlike [the allocation experiment](EXPOSURE_COHORT_PARALLEL.md),
   these repeats include variation in recruitment as well as allocation.
3. Use the same hypothetical background change across a person's
   potential outcomes. For assigned arm *a*, the Gaussian term in its
   sample mean is generated directly with SD σ/√nₐ. Reuse each arm
   draw across contrasts, including the common placebo. The default σ
   uses the observed week-12 placebo SD in NCT01370005, one of the
   ten studies. Reuse standard normal draws and synthetic recruits
   across σ settings. Each study uses an independent PCG64 stream
   seeded by 1245109 plus its numeric registry identifier.
4. If Dₐ is a modelled change relative to placebo for a random synthetic
   participant, set Vₐ = (Var(Dₐ) + σ²)/nₐ. The total variance of
   the parallel difference a − b is Vₐ + Vᵦ. The paired recruitment
   component is Var(Dₐ − Dᵦ)/N for N total included participants.
   The rest is the mean conditional assignment variance, including
   background imbalance. A given person's background cancels when
   comparing their own two outcomes.
5. The covariance of the two contrasts against placebo equals V₀.
   Thus the variance of their average is V₀ + (V₁₀ + V₂₅)/4, and
   that of their difference is V₁₀ + V₂₅. Across all scenarios the
   Monte Carlo SD and theoretical SD disagree by under 0.002 pp.
   [Tests](../../tests/test_cohort_dispersion.py) check an enumerated
   small case, reproduce a complete study and audit both projections.

This thought experiment assumes complete follow-up, independent enrollment
and unadjusted means from the specified synthetic distribution. It omits
parameter uncertainty, missing visits and time-varying background.
Several registrations report least squares means. Their analysis is
not reproduced. These ranges cannot be used for individual decisions,
significance tests, sample size recommendations or probabilities of
clinical success.

```sh
python -m tools.evidence.cohort_dispersion
python -m pytest -q tests/test_cohort_dispersion.py
```
