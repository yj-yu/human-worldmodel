# Can a longer physical projection repair the late plasma deficit?

Retrospective model development after the [matched formulation test](EXPOSURE_REFERENCE_LATE.md).
The earlier problems are known. Extending a different model's slow store
hurt first-day plasma in [prior work](EXPOSURE_TAIL.md). Its plasma and
urine outputs are not a new evaluation set. This is a calculation plan
before fitting the following variant to archived *predictions*. Do not
tune parameters to these measured outcomes or claim external validation.

## Two separate questions

1. Can a mass-conserving model better follow its own empirical prior
   after the first day, using only 1 h and 2 h group measurements?
2. Can a renal partition calibrated on **other studies** improve urinary
   parent recovery, while leaving the parent plasma trajectory unchanged?

Use the two test arms and reference arms in the [previous forecasts](EXPOSURE_REFERENCE_LOCK.md)
for development. Show results in the test arms separately. For a
second check, keep only the eight single-event, normal control or
healthy-adult groups with paired plasma and urinary parent in the
[tail archive](exposure_tail.json). Seman10/25/50, Zhao10/25, both
normal renal study controls, hepatic study control. All group
concentrations and summaries have been seen. The conjugate and parent
are not interchangeable. Exclude radioactivity endpoints, impaired
groups, multiple events and studies without a documented recovery time.

The curation, underlying model and previous calibrations overlap
historical trials. The plasma and urine units and collection schedules
follow [recovery](EXPOSURE_RECOVERY.md) and [renal transfer](EXPOSURE_ROUTE.md).
These comparisons test numerical behavior across conditions. Neither
study independence from the original kinetic model nor identification
of an individual's metabolism is established.

## Projection

Use the 81-shape fasted bank and one event of the neutral fasted
31-state template. For each arm supply only plasma at 1 and 2 h.
No later reference measurements, outcome summaries or urine inputs.
Use the common template in all arms, including ambiguous meal status.
Apply dose linearity to the historical 50 mg groups using half the
two measurements at the bank's supported 25 mg scale and then doubling
the group prediction. Report a ≤25 mg sensitivity. Do not extend
the public user input range.

* A and B are the same two starts with the original empirical target
  grid through 24 h. Compare a simple 50/50 mixture of complete paths.
  It describes two equally weighted subgroups without rate mixing.
* C, candidate. Add 36, 48 and 72 h to the target grid. No later
  observed concentrations enter. Keep the penalties, bounds and starts
  from [the first projection](exposure_reference.py). Use the smaller
  squared cost, ties favor the zero start. Report disagreements. Show
  a profile over the slow capacity factor for the two formulation
  test arms, optimizing the remaining three factors over a fixed log
  grid from 1/3.5 to 3.5, 41 points. This is a profile of penalized
  discrepancy with the empirical bank, without likelihood intervals.
* Include the empirical posterior directly for plasma through 72 h.
  Test mass conservation, positivity, blocked exits and agreement of
  the plasma solution with a full matrix exponential. Use the same
  clock and endpoint definitions for A, B and C. No renormalization
  to observed peaks, areas or urine.

## Renal ambiguity test

At fixed total removal from kidney parent into urine and conjugate,
write p for the fraction transferred unchanged into urine. The parent
subsystem has no return from either product. Its matrix and thus
every parent concentration are invariant in p. On each path, cumulative
unchanged urine is p times cumulative renal parent loss. Verify both
parts with complete 31-state solutions at two interior values and at
the original and fitted fractions. This is an accounting experiment.
Do not infer renal enzyme activity or mechanism from the partition.

For C, estimate p minimizing squared error in unchanged recovery
percentage points. Give publications equal weight after averaging arms
within studies. Restrict p to [0,1]. Leave **one whole publication out**
per fold. Exclude all its arms. Compare the nominal partition in C,
the previous path A and a constant recovery percentage learned from
the same training studies, with a separate sensitivity that uses only
training studies with matching collection duration. Report cases
where duration cannot be matched. Do not use either formulation trial
for partition calibration. No parent recovery is observed there.

## Readout and decision

Average times within arm, arms within publication, then publications.
Report normalized plasma MAE (per largest measured mean through 24 h),
absolute MAE in ng/mL and exp(mean absolute log ratio), in (2,24]
and after 24 h through 72 h. Also disclose any more remote measurement
separately for A, B and C, with no extrapolation of the empirical bank.
Score recovery at the documented time, including 96 h even where the
corresponding plasma observation is unavailable. Give signed and
absolute errors in percentage points. Report all cases and losses.

In the eight-group series, qualify C for further evaluation only if it
beats A on both late MAE and log error and worsens first-day normalized
error by no more than 0.10 percentage points. Separately require the
cross-fitted urinary MAE to beat nominal C and the learned constant.
Retain the current default even with positive results. The extra
test-arm series diagnoses the original failure and cannot make up for
a failed comparison.

## Method context

* [Structural identification](https://pubmed.ncbi.nlm.nih.gov/16568353/)
  depends on the observation design. The renal example can be shown
  exactly without a numerical optimizer.
* [Aoki and Sugiyama](https://pmc.ncbi.nlm.nih.gov/articles/PMC10787206/)
  discuss approximate profile likelihoods and the risk of
  underestimating ranges. Here the target is a model prediction.
* A [2026 reproducibility audit](https://pmc.ncbi.nlm.nih.gov/articles/PMC13797347/)
  argues for separate measurement scales and explicit failures.
  A [different-drug example](https://pmc.ncbi.nlm.nih.gov/articles/PMC13436002/)
  compared model averaging and independent validation. No parameters
  or numerical claims are borrowed from those applications.
* Data and network adapted from Alejandro, Elias, Babaeva and König
  (2026) [Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677)
  under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
