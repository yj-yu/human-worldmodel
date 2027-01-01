# One daily exposure, two different peaks

[Analysis fixed before reading the BID profile](EXPOSURE_COHORT_SPLIT_PLAN.md) · [Lock commit](https://github.com/yj-yu/human-worldmodel/commit/5aa9d6c8d3124b8b3650bf87e47749416bb60a5e) · [Scores and converted group means](cohort_split_score.json) · [Offline calculation](cohort_split_score.py)

## The evening comparison

[Macha et al.](https://doi.org/10.1016/j.clinthera.2015.06.003) compared
two daily schedules of empagliflozin in 16 healthy adults. We used the
previously read once-daily series as a template and checked 22 group
means from the other schedule, including ten after hour 12. The
published peak summaries were known. The time series from the second
schedule was held back until the transfer rules were frozen. Both arms
come from the same crossover. Ten averages do not constitute ten trials.

**After 12 hours, delaying the second input reduced mean absolute error
from 16.65 to 4.71 ng/mL (71.7%).** Nine of ten time points improved.
The largest remaining error with that model was at 13 h, where the
predicted plasma mean was 42.70 vs 31.84 ng/mL. At 16 h delay made
the error worse (47.90 vs 43.59 observed, 44.19 for the baseline).

| Model | 0–12 h MAE | >12–24 h MAE | Evening bias | All 22 MAE | Area, 0–24 h |
| --- | ---: | ---: | ---: | ---: | ---: |
| Observed group means | — | — | — | — | 855.32 |
| Same input twice, empirical QD template | 3.75 | 16.65 | +13.28 | 9.62 | 854.48 |
| Second input delayed | 2.53 | 4.71 | +3.73 | 3.52 | 854.05 |
| Delay and reduced extent | 3.59 | 3.14 | −1.16 | 3.39 | 785.70 |
| Individual PK model, median covariates by sex | 6.02 | 14.89 | +14.87 | 10.05 | 976.31 |

Errors in ng/mL. Bias is predicted minus observed. Trapezoidal areas
in ng h/mL use the same 22 samples for all rows, distinct from the
one-minute forecasts in the plan and study summaries of individual AUC.
The 12 h observation counts once in MAE. It bounds both area integrals.
The unmodified template underpredicted morning area by 33.32 and
overpredicted evening area by 32.48. The two almost cancel. Reduced
extent gave smaller evening error but underestimated total area by
8.14%. A good daily area alone cannot verify timing.

| Curve on the sampling grid | Morning peak | Time | Evening peak | Time |
| --- | ---: | ---: | ---: | ---: |
| Observed | 83.00 | 1 h | 48.88 | 15 h |
| Same input twice | 77.04 | 1 h | 77.04 | 13 h |
| Delayed | 79.24 | 1 h | 52.21 | 14 h |
| Delay and reduced extent | 77.48 | 1 h | 45.08 | 14 h |
| Individual PK model | 73.99 | 1 h | 74.00 | 13 h |

The empirical model borrows the paired QD group curve and a prior input
rate ratio from a separate food study. It assumes a different absorption
history on the second event. The timing of meals, posture, circadian
physiology, interpolation over sparse QD measurements and assay
variation remain possible explanations. We do not identify a food
effect in this trial. The individual model uses no observed QD values.
The empirical improvement cannot be transferred to personal forecasts
without testing such a step on independent data.

## A physical lower bound discovered after scoring

Suppose each event has the same nonnegative plasma impulse response h,
the amount d repeats every 12 hours, the system is linear and time
invariant, and there is no drug at the start. For equal times u after
the morning and evening events on day five, with 0 ≤ u < 12 h, all
ten events through the evening contribute the same terms as the first
nine through the morning, plus d × h(u + 108 h). Thus the predicted
evening value must be **at least** the predicted morning value. This
order is preserved under any fixed mixture of participants satisfying
these assumptions, even with different individual clearances.

The morning mean exceeded the evening mean in **8 of 10 matched
pairs**. At 1 h vs 13 h they differed by 51.17 ng/mL. At least one
point must miss by ≥25.58 under that ordering. Sum the positive
morning-minus-evening differences over disjoint pairs and divide by
22 to obtain a lower bound of **8.54 ng/mL** on all-day MAE. At
periodicity, paired values must coincide. Use absolute differences
and the range of the three values at 0, 12 and 24 h (counting each
observation once). This strengthens the bound to **8.86**. Delaying
only the evening input relaxes the equal-response assumption. The
bound is conditional on the study clock, common membership and the
digitized group values. It is independent of age or sex weights.

Two additional checks are descriptive. Omitting any one evening point
leaves an advantage of 9.45–13.67 ng/mL for the delay assumption.
The positive, area-preserving filters and linear interpolation are
non-expansive in maximum absolute error. If every QD and BID value
moves by at most ε ng/mL on a fixed clock, either absolute error moves
by at most 2ε. The paired MAE difference therefore keeps its sign
for ε <2.98 ng/mL. This is a perturbation bound without any estimate
of digitization or sampling uncertainty.

## Link to the virtual population

The [Chinese combination study](EXPOSURE_COHORT_TRANSFER.md) frequently
used two tablets per day. Its locked glycaemic model uses daily exposure,
while the [two-input plasma kernel](../../src/human_worldmodel/trials/split.py)
can distinguish a single event and two separate events. The latter
is symmetric at periodicity. The new comparison shows where that
assumption can fail. Neither model supplies metformin blood levels.
A separate interaction study in 16 healthy men
([Macha et al., 2013](https://doi.org/10.5414/cp201794)) reported an
empagliflozin area ratio of 96.9% with metformin under its own protocol.
[Rojas et al.](https://doi.org/10.5414/cp202425) compared combinations
with separate tablets under fed conditions. Neither trial establishes
an individual's response or justifies equating schedules for treatment.

## Sources and replay

The underlying group curves are from Macha et al. (2015), curated by
Jennesse Alejandro, Michelle Elias, Mariia Babaeva and Matthias König
(2026), [Zenodo](https://doi.org/10.5281/zenodo.18480677),
[pinned tables](https://github.com/matthiaskoenig/empagliflozin-model/tree/14369f425c66c87e1a65e0aca561edc35fb839ea/simulations/Macha2015a/datasets).
Converted concentrations, paired comparisons and derived waveform data
are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
We converted units, interpolated the first group profile, constructed
additional curves and computed errors. We distribute no subject records
or original figure. The paper and earlier assays are listed in the
[bibliography](../../docs/15-source-index.md).

```sh
python -m tools.evidence.cohort_split_score
python -m pytest -q tests/test_cohort_split*.py
```

To verify the original transcription, save the two files beginning
`Macha2015a_empagliflozin_EMP` from the pinned tables in a directory
outside the repository. Pass that directory as an argument to the
score command. It checks both SHA-256 digests, units, sample size,
clock, and agreement with the pre-scoring values. All 22 sampling
times were present in the frozen forecast file. The unobserved 22 h
forecast was omitted.
