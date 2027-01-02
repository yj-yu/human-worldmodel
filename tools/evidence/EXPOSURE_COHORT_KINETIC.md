# Six plasma profiles and a failed assumption about the first sample

[Plan](EXPOSURE_COHORT_KINETIC_PLAN.md) ·
[Forecast lock](EXPOSURE_COHORT_KINETIC_LOCK.md) ·
[All scores](cohort_kinetic_score.json) ·
[Error probes](cohort_kinetic_cases.json)

A distribution of possible concentration curves allowed a different
forecast for each person. The five-sample update improved on its own
prior, but scaling the median curve to the most recent sample was
more accurate. A large virtual population does not create additional
evidence about clinical performance.

## What was known at hour two

Six selected, digitized profiles in [Figure 3 of an assay
paper](https://doi.org/10.1016/j.jchromb.2020.122257) had the expected
schedule. All 54 observations matched the original figure extraction
before and after conversion. The two representations come from the
same source. The [plan commit](https://github.com/yj-yu/human-worldmodel/commit/c9d4143f04cef4dfb961b9aadd905523c6ae643c)
specifies assumptions about oral input, the patients and the
uncertainties. The [forecast commit](https://github.com/yj-yu/human-worldmodel/commit/33d3a3f5f524218b275b5eb7b2f91f698061aa38)
used only the 30 observations up to two hours. We then opened the
24 later values. The profile is the unit of analysis.

| Mean concentration across six profiles, ng/mL | 150 min | 180 min | 210 min | 240 min |
|---|---:|---:|---:|---:|
| Measured | 60.42 | 52.91 | 45.03 | 40.88 |
| Without a measurement | 81.52 | 67.77 | 56.66 | 47.99 |
| Update with five samples | 76.60 | 65.77 | 57.24 | 50.30 |
| Scale to the 120 min reading | 60.74 | 50.49 | 42.21 | 35.76 |

## Locked comparisons

The primary mean paired change in MAE was **−5.29 ng/mL**. Five
people improved and one worsened. The median paired change was −8.20.
Dropping each person in turn gave a range of −9.92 to −3.08.
Using ten days of dosing in place of six weeks gave −5.29.
None of these ranges are sampling confidence intervals.

| Forecast | MAE | RMSE | Bias | Inside latent range / 24 |
|---|---:|---:|---:|---:|
| Unconditioned prior | 19.30 | 22.28 | +13.68 | 17 |
| Five samples | 14.02 | 15.35 | +12.67 | 7 |
| Carry 120 min | 23.50 | 26.04 | +23.50 | — |
| Scale at 120 min | **5.14** | 5.90 | −2.51 | — |
| Predose only | 31.58 | 34.26 | +28.59 | 4 |
| 30 min only | 16.15 | 19.32 | +12.39 | 18 |
| 120 min only | 6.36 | 7.86 | +1.23 | 22 |
| 30 and 120 min | 5.51 | 6.83 | +1.05 | 23 |
| Through 60 min | 25.64 | 28.88 | +25.14 | 4 |

Errors are in ng/mL. Bias is forecast minus observation. The latent
interval spans the 10th–90th percentiles of simulated concentrations.
It excludes assay noise. Its mean width fell from 62.88 to 27.40 ng/mL,
while the count inside fell from 17 to 7. Narrow intervals did not
translate to more reliable coverage.

Scaling preserves the population median shape after hour two and
multiplies it by the person's measured-to-median ratio at that hour.
Against scaling, five samples increased MAE by 8.88 ng/mL and lost on
five of six profiles. Among the 720 assignments of intact forecasts
to outcomes, the mean error after shuffling was 17.83 for scaling
and 20.62 for the five-sample update. Three assignments for scaling
and 60 for the update did at least as well as the actual pairing.
Some permuted histories therefore beat the correct one. No clinical
hypothesis test is implied.

## Error investigation after scoring

We repeated the calculation for all 32 subsets of early samples.
Adding the predose observation increased MAE in **all 16** comparisons
holding the remaining subset fixed. Removing it from the full model
lowered MAE from 14.02 to 6.12 ng/mL. Including it raised all 24
forecasts by 12.53 ng/mL on average. Twenty were then above the
observation.

| Time added | Predose | 30 min | 60 min | 90 min | 120 min |
|---|---:|---:|---:|---:|---:|
| Mean change in MAE, ng/mL | +10.20 | −1.19 | −0.62 | −5.40 | −8.28 |

These are marginal changes averaged over all orders of addition
(Shapley values for the error function). Their sum before rounding
is the primary paired change. They describe this model on these six
profiles and have no causal meaning.

The measured predose-to-two-hour ratio had a median of 14.65%.
The virtual latent ratio had a median of 5.76% and a 90th percentile
of 11.65%. The observed ratio exceeded the latent median in all six
and the 90th percentile in four. In this model, high predose levels
can favor trajectories with slow clearance. The following experiments
test the model's internal expectations.

### Does the generator predict this failure?

We simulated a separate 2,048 adults with the same assumptions using
a different seed. We generated noisy samples for both the early and
the held window. A second run retained the same adults and standardized
residuals but shortened only the interval preceding the final dose
from 24 to 16 hours in the simulator. The forecasting algorithm still
assumed 24 hours. These timings are diagnostic perturbations, with
no implication for drug use.

| Scenario | Five samples | Omit predose | Scale | Median predose / 2 h |
|---|---:|---:|---:|---:|
| Same assumptions | 14.80 | 16.19 | 18.06 | 5.62% |
| Artificial interval mismatch | 15.85 | 16.97 | 18.66 | 8.85% |
| Six observations per time | 14.02 | 6.12 | 5.14 | 14.65% |

In both synthetic experiments the model expected a benefit from the
first sample and a better result than scaling. In the published profiles
the ordering reversed. The single timing perturbation did not reproduce
this failure. These six curves cannot distinguish carryover, assay or
digitization errors, disease-specific disposition, sampling choices and
a mismatch in the distribution of virtual participants. We have no
patient covariates to adjudicate these explanations.

Before external testing, keep the prior, the last-reading scale and the
five-sample update visible together. The result does not justify
removing a clinical measurement, inferring an individual clearance
or choosing treatment. A larger independent study with recorded
pre-dose timing, body size, kidney measurements and actual personal
serial concentrations should evaluate both the ordering of methods
and predictions of the width of observed outcomes.

## Replay

Use the [source and cache instructions](EXPOSURE_COHORT_KINETIC_LOCK.md).
The score rechecks the pinned stages before opening future values.
The case study uses an independent matrix form of the likelihood and
compares every locked subset with the original estimator.

```sh
python -m tools.evidence.cohort_kinetic_score ../hwm-six --cache ../synthetic-plasma.npy --check
python -m tools.evidence.cohort_kinetic_cases ../hwm-six --cache ../synthetic-plasma.npy --check
python -m pytest -q tests/test_cohort_kinetic*.py
```

Aggregate tables adapt [van der Aart-van der Beek et al.](https://doi.org/10.1016/j.jchromb.2020.122257)
as extracted by [Nemitz, Elias & König](https://doi.org/10.5281/zenodo.13987865)
and carry [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
We converted units and computed new errors and diagnostics. The
public demo has no participant-level file.
