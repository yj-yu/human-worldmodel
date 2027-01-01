# Does the synthetic cohort pass numerical screens at realistic rates?

[Plan before joint screening, b9a3751e](EXPOSURE_COHORT_SCREENING_PLAN.md) ·
[Screen rules](../../src/human_worldmodel/trials/screening.py) ·
[Scorer](cohort_screening.py) · [All aggregate results](cohort_screening.json)

**Can the generator reproduce the proportion passing several criteria
at once?** On 201 fasting participants in a later US health survey,
the mean absolute pass-rate error was **3.03 percentage points** across
ten designs. The prespecified comparisons favored the joint generator
on two seeds. A group-independent historical rate did better on a
separate six-rule comparison in the broader exam sample. Improvement
depends on the population being compared.

This retrospective check uses **numerical rules only**. It estimates
the probability of clearing those rules among survey respondents within
the generator's restricted support. It cannot predict consent, adherence,
full protocol eligibility, willingness to enroll, drug safety or efficacy.

## Populations

Use the [earlier survey processing](EXPOSURE_COHORT_FIT.md) and [ten
trial designs](EXPOSURE_COHORT_PLAN.md). The rules were already used
for trial outcome comparisons. The age of diagnosis, anthropometric,
renal and glucose restrictions omit people at the extremes. Self-reported
diabetes diagnosed in adulthood is a proxy. The baseline generator was
fit with NHANES 2011–March 2020 data, using 1,547 adults, 707 with
eligible fasting measurements. Some analyses of the later data were
known before specifying this new comparison.

* Primary denominator is the restricted NHANES August 2021–August 2023
  fasting sample (201, Kish effective size 122.4). Apply fasting weights
  even for screens without an extra FPG cutoff. All observations are
  within 75–260 mg/dL. In a separate comparison use the broader lab
  sample of 383 (effective 252.7), with phlebotomy weights, for six
  screens requiring no further FPG restriction. Do not impute a fasting
  sample for people missing that test.
* For each demographic input, generate 512 synthetic sets of baseline
  measurements. Use the same random draws for competing methods.
  Compare the weighted **mean of the replicate pass fractions** with
  the weighted observed proportion. A synthetic replicate does not
  increase the survey sample size. Equal weight per design for the
  summary metric. All errors below are in percentage points.
* “Joint” uses age, recorded sex and US survey race and Hispanic origin
  strata as inputs to a joint measurement distribution. “Pooled” uses
  age and recorded sex, with associations between measurements.
  “Independent” draws measurements separately. “Fresh” uses 200,000
  independently recruited synthetic adults with the default demographic
  mix. “Empirical” applies the rules directly to the earlier survey.
  Comparisons between generators cannot identify a biological effect
  of any demographic descriptor.
* The [ten numerical approximations](cohort_baselines.py) include a
  working eGFR floor of 45 or 60 mL/min/1.73 m². They do not recreate
  all inclusion and exclusion criteria. The generator caps HbA1c at
  10.5%. Two designs use a strict lower BMI cutoff. The stepped study
  is excluded. There is no adjustment to match trial means in this test.

## Error across designs

Entries are MAEs at seeds 240311 and 240312. Each control uses the same
historical or fresh population across seeds.

| Method | 201 fasting, ten designs | 383 exam, six designs |
|---|---:|---:|
| Joint | 3.034 / 3.274 | 2.037 / 2.046 |
| Pooled | 3.505 / 3.719 | 2.139 / 2.139 |
| Independent | 3.772 / 4.035 | 1.611 / 1.642 |
| Empirical | 5.017 / 5.017 | 1.469 / 1.469 |
| Fresh | 3.830 / 3.830 | 1.713 / 1.713 |
| Joint with rounded measurements | 1.862 / 1.862 | 2.006 / 2.105 |

The first-seed joint estimate was closer on 9/10 screens than pooled
and 8/10 than independent or empirical. Its average signed error was
−2.82 points. The following table shows the observed weighted percentage,
the conditional joint estimate, their difference, and a pointwise
95% range for its **later survey component**. The last column shows
the difference after rounding just the synthetic measurements at
screening. A minus sign means too few cleared the rules in simulation.

| Numerical rules from | Survey % | Joint % | Error | Survey range | With rounding |
|---|---:|---:|---:|---:|---:|
| [NCT01193218](https://clinicaltrials.gov/study/NCT01193218) | 52.11 | 53.16 | +1.06 | −7.53 to +9.64 | +3.98 |
| [NCT01306214](https://clinicaltrials.gov/study/NCT01306214) | 41.15 | 40.39 | −0.76 | −12.14 to +10.63 | +1.26 |
| [NCT01370005](https://clinicaltrials.gov/study/NCT01370005) | 61.57 | 59.02 | −2.54 | −11.91 to +6.83 | +0.75 |
| [NCT01649297](https://clinicaltrials.gov/study/NCT01649297) | 61.57 | 57.61 | −3.96 | −13.32 to +5.40 | −0.69 |
| [NCT01734785](https://clinicaltrials.gov/study/NCT01734785) | 36.21 | 31.53 | −4.68 | −11.97 to +2.60 | −3.66 |
| [NCT02453555](https://clinicaltrials.gov/study/NCT02453555) | 41.57 | 36.83 | −4.74 | −13.77 to +4.29 | −2.85 |
| [NCT02589639](https://clinicaltrials.gov/study/NCT02589639) | 36.56 | 34.22 | −2.33 | −10.02 to +5.36 | −0.61 |
| [NCT03351478](https://clinicaltrials.gov/study/NCT03351478) | 68.43 | 63.65 | −4.77 | −11.09 to +1.54 | −1.87 |
| [NCT04233801](https://clinicaltrials.gov/study/NCT04233801) | 44.74 | 43.27 | −1.47 | −10.37 to +7.42 | +0.11 |
| [NCT04531462](https://clinicaltrials.gov/study/NCT04531462) | 23.21 | 19.19 | −4.02 | −8.22 to +0.18 | −2.84 |

All these ranges include zero. Estimate paired errors using masked
PSUs and strata, retaining zero contributions from units outside the
domain, with-replacement linearization and t critical values at 15
degrees of freedom. The ranges omit training uncertainty and uncertainty
in the model and numerical rules. No simultaneous coverage or independent
tests across these overlapping designs.

Rounding to a tenth for BMI and HbA1c and a whole mg/dL for fasting
glucose can change who crosses a cutoff. For example, 7.96% becomes
8.0% and now clears an inclusive 8% floor. This option acts only on the
screen. The measured value in the response equation stays fixed. Rounding
reduced fasting MAE on both seeds, but in the larger sample the benefit
changed sign across seeds. This sensitivity also worsened two individual
designs on the primary seed. Different denominators and rules prevent
attributing the change to sample size alone. Keep continuous screening
as the default.

## Reproduction

Use a private directory outside the checkout and the environment in
[the fit documentation](EXPOSURE_COHORT_FIT.md), including pandas and
SciPy. If files are present, omit `--download`. Never copy the survey
files into this project.

```sh
python -m tools.evidence.cohort_sources fit /outside/nh --download
python -m tools.evidence.cohort_sources validation /outside/nh --download
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.cohort_screening /outside/nh
python -m pytest -q tests/test_trial_screening.py
```

The following commands use fresh synthetic adults only. Their pass
fractions can differ from estimates standardized to the survey. Choosing
a screen changes no treatment, follow-up time or background therapy.

```sh
hwm cohort --n 500 --seed 1245 --screen NCT01734785 --arms 3
hwm cohort --n 500 --seed 1245 --screen NCT01734785 --reported --json
hwm cohort --n 1000 --screen-age 50 74 --screen-egfr 45 90 --screen-a1c 7 9
```

With continuous NCT01734785 limits, 154/500 pass and 22 fail several
limits. Any failures overlap. Dividing each exclusion equally among
its failed rules gives 330.83 for HbA1c, 7.83 for eGFR and 7.33 for
BMI. These contributions sum to 346 before rounding. Equivalently
they count the first failing rule averaged over all orders. They
are descriptive. The synthetic paired 24-week 10 mg vs placebo means
are −0.633 pp for all, −0.583 pp among those excluded and −0.746 pp
among those included. These differences result from selection on
baseline measurements, with identical potential outcomes retained for
each person. No replacement recruitment.
