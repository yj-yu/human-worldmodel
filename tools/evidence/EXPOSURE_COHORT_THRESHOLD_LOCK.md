# Frozen expectations for the 7% endpoint

[Plan in 139274d8](EXPOSURE_COHORT_THRESHOLD_PLAN.md) ·
[Calculator](../../src/human_worldmodel/trials/threshold.py) · [Study wrapper](cohort_threshold.py) ·
[All scenarios](cohort_threshold.json) · [Observed comparison](EXPOSURE_COHORT_THRESHOLD.md)

The predictions below are for the proportion with HbA1c strictly below
7.0% at the original trial endpoint. We used the archived design and
baseline means. The scoring code for these proportions follows in a
separate commit. This is a retrospective experiment. The earlier work
included the continuous outcomes.

The first four numerical columns are percentages of an arm. Linked
applies a different simulated response to each adult. Mean applies
the group's average change to everyone. Independent combines every
baseline with the full distribution of responses using product weights.
The last two columns give linked minus placebo in percentage points
(pp) for two independent candidate seeds. Only the first is primary.

| Study | mg | Control | Linked | Mean | Independent | Gap, pp | Second seed, pp |
|---|---:|---:|---:|---:|---:|---:|---:|
| NCT01193218 | 10 | 13.797 | 36.245 | 37.074 | 36.866 | 22.449 | 22.561 |
| NCT01193218 | 25 | 13.797 | 39.685 | 40.761 | 40.230 | 25.888 | 26.020 |
| NCT01370005 | 10 | 14.425 | 35.777 | 36.620 | 36.448 | 21.352 | 21.459 |
| NCT01370005 | 25 | 14.425 | 38.957 | 40.038 | 39.570 | 24.532 | 24.649 |
| NCT03351478 | 25 | 12.949 | 37.517 | 39.100 | 38.475 | 24.567 | 24.700 |
| NCT04233801 | 10 | 3.950 | 19.477 | 19.235 | 20.606 | 15.527 | 15.643 |
| NCT04233801 | 25 | 3.950 | 22.433 | 22.366 | 23.642 | 18.483 | 18.619 |

Both continuous predictions and the original design file are checked
before computing any new expectation. No study threshold rate enters
the calculation. The normal background SD of 0.60 pp is an assumption
borrowed from a placebo change in one of these four trials. Each arm
uses the same simulated study population and weights. There is no
adjustment for rescue, attrition, imputation or rounding of assays.

## Calculation checks

For positive SD, discretize the weighted marginal distributions separately
with linear interpolation at spacing SD / 256. Convolve with zero padding,
then integrate the normal CDF. This implements the independent
baseline-response comparator. The CDF approximation error plus a bound
for the two linear interpolations is about 0.0001 percentage points.
For zero SD, compare sums directly using sorted effects. Tests check
both methods against enumeration, including strict ties and zero weights.

There is a separate ambiguity about whether a given person would meet
the endpoint on the active arm alone. For given probabilities a and c of
being below the threshold in the two arms, the active-only probability
can range from max(0, a − c) to min(a, 1 − c). Shared background ranks
give the lower bound. Independent background errors give a(1 − c).
The archive averages these conditional scenarios over simulated adults,
as well as the reverse cases. All preserve the same marginal arm rates.
These hypotheses about paired outcomes cannot be tested using the
published percentages. Neither the bounds nor the threshold imply a
recommended treatment or individual target.

## Reproduction

```bash
python -m tools.evidence.cohort_threshold
python -m pytest -q tests/test_cohort_threshold.py
```

The commands work offline with the forecast dependencies. The full
precision JSON uses fractions. Its SHA-256 digest is
`9067899a7bc58bf3d474437cfa6162823ef079b98e97b1c834a3b9a93ebd719f`.
