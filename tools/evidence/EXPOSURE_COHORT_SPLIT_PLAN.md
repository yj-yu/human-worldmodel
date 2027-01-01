# Can a one-day plasma curve recover two unequal peaks?

[Plasma implementation](../../src/human_worldmodel/trials/split.py) · [Frozen comparison](cohort_split.py) · [Forecasts](cohort_split_lock.json) · [External input fit](exposure_fit.json)

## Scope and information already available

[Macha et al. (2015)](https://doi.org/10.1016/j.clinthera.2015.06.003)
studied 16 healthy volunteers in a randomized two-period crossover with
washout. We know the abstract and summary statistics, **including the
unequal morning and evening peaks**, and had already used the day-five
10 mg once daily (QD) group means in an [earlier study](EXPOSURE_FED.md).
We have not read the separate 5 mg twice daily (BID) concentration file
for this comparison. The left-out material is the **time series**, not
a study, a participant or the summary endpoints. This is exploratory,
retrospective and informed by the known peak discrepancy.

The reported 24-hour exposure ratio BID/QD is 99.36% (90% interval
94.29–104.71%). Reported mean peak concentrations were 330 nmol/L QD,
193 after the morning BID event and 120 after the evening event.
Median times from each event to peak were 1, 1 and 2 hours. Peak of
a mean trajectory need not equal mean of individual peaks. Both
treatment conditions are historical. No new protocol or clinical
recommendation is proposed.

We use independent curation of study aggregates by Jennesse Alejandro,
Michelle Elias, Mariia Babaeva and Matthias König (2026),
[Zenodo](https://doi.org/10.5281/zenodo.18480677),
[pinned revision](https://github.com/matthiaskoenig/empagliflozin-model/tree/14369f425c66c87e1a65e0aca561edc35fb839ea/simulations/Macha2015a/datasets).
Documentation and models are [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The derived concentration series and calculations here are credited to
these sources and offered under the same terms. No individual records,
external code, models or artwork are included. See the
[attribution notes](EXPOSURE_CURATED.md). Convert the public averages
from nmol/L to ng/mL by multiplying by 0.45091.

## Two kinds of comparison

1. **Profile model.** Replay the [Baron et al.](https://doi.org/10.1007/s13300-016-0174-y)
   linear disposition equations with the lagged oral input, fixed effects,
   median age 38, median BMI 23.3 and weights 7/16 male and 9/16 female.
   Assume never smoking and eGFR 100, with sensitivity to 80 and 120.
   Age, sex, size, filtration and smoking enter PK. No glucose endpoint
   from the diabetes model is used in healthy volunteers. Sum all events
   on days one through five. The 12 h sample includes the new amount
   in the depot. Its plasma contribution starts after the 30-minute
   lag. The end of the window excludes the next day. AUC is 1,000
   times apparent mass lost divided by apparent clearance. Under
   repeated identical inputs at periodicity, a symmetric split yields
   two equal peaks and the same area as QD. These are model consequences.
2. **Paired schedule transfer.** Use the measured mean QD day as a
   periodic template Q(t), linearly interpolating between time points.
   This assumes approximate periodicity by day five. Use the actual
   first and last values at 0 and 24 h. A small seam is possible.
   The base curve is one half Q(t) plus one half Q(t shifted by
   12 h modulo 24). This follows from linear superposition. It differs
   from an independent forecast, since the same people supplied Q.

### A hypothesis for the second input

Use the previously fitted [food comparison](EXPOSURE_DEVELOPMENT.md)
from [NCT01451775](https://clinicaltrials.gov/study/NCT01451775).
The estimated fast and slow absorption rates a and b are 1.70875
and 0.53884 per hour, with relative extent 0.84015. The first-order
oral input transform b/(s+b) divided by a/(s+a) equals
`b/a + (1 − b/a) × b/(s+b)`. Therefore, if disposition is linear
and unchanged, the slower curve can be obtained from Q alone. Solve
`z′ = b(Q − z)` with periodic initial condition z(0) = z(24). On
each linear segment the solution is analytic. Replace **only** the
shifted Q by `(b/a)Q + (1 − b/a)z`. This preserves area. Separately
apply the relative extent factor to that shifted waveform.

These two sensitivity models assume an extra delay for the second
input on every day. The meal timing and composition in the crossover
are unresolved. A high-fat breakfast in another study cannot establish
an evening effect. The unaltered disposition model stays separate from
the empirical transfer. Do not infer individual absorption or use any
of these calculations for timing treatment.

| BID model | Peak 1, ng/mL | Peak 2, ng/mL | Second peak clock, h | AUC₀₋₂₄, ng h/mL |
| --- | ---: | ---: | ---: | ---: |
| Profile, day five | 74.22 | 74.24 | 13.08 | 968.17 |
| Periodic Q | 77.04 | 77.04 | 13.00 | 852.85 |
| Second input delayed | 79.24 | 52.92 | 14.43 | 852.85 |
| Delay and reduced extent | 77.48 | 45.64 | 14.42 | 784.69 |

## Time points and scoring fixed before reading the BID file

Use `Macha2015a_empagliflozin_EMP5.tsv` from the same revision.
Check that this is the five-day BID publication, group size 16, plasma
empagliflozin averages with time in hours. Preserve the reported clock.
Exclude nonpositive or missing concentrations. Flag any ambiguity
in the schedule, study, clock or duplicates. If no series after 12 h
can be identified, report the evening comparison unavailable.

* Primary descriptive score is MAE (ng/mL) at every available mean
  **after 12 h through 24 h**. Compare evening delay with unmodified
  periodic superposition on the same samples. Negative difference
  favors delay. Secondary comparisons include the profile model and
  delay with reduced extent. Also show mean signed error, all-day MAE
  and the first window [0, 12] separately. Compute values at actual
  times using the frozen code. No fitted alignment or rescaling.
* Report the largest plotted mean and its time in each window
  separately from the abstract's summaries. Compare trapezoidal areas
  using a common observation grid where possible. A single series of
  group means supplies no independent replications.

To reproduce the lock place `Macha2015a_empagliflozin_EMP10.tsv` from
the linked revision in a directory and use NumPy 2.2 or later.

```sh
python -m tools.evidence.cohort_split DIRECTORY
python -m pytest -q tests/test_cohort_split.py
```

The forecast file SHA-256 is
`1e0da62fe6c8b02066bdd0c1006eaa853a6c35c6f64491bd8c7e20757415a54e`.
The day-five source and input-model digests are recorded within it.
