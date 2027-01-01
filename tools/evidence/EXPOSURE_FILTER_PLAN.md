# Can early plasma observations rescue exposure estimates?

Retrospective software test after [the second transfer](EXPOSURE_COMPARISON.md).
Public files and abstracts are available. The study designs, some
summaries and qualitative interaction results are already known. Freeze
the estimator before extracting the following concentrations. No claim
of complete blinding. All input observations are group averages, never
a participant trace or a prescription.

## Development and constraints

Use only the digitized single-oral curves from Sarashina, Jin, and
the two Mexican reports. The Mexican outcomes have now informed a
third model, so keep their transfer scores separate. Estimate a
distribution of time courses. Preserve nonnegative transfer, total
amount and the identity between systemic removal and integrated plasma.
Use explicit transit, disposition and exposure-scale parameters.
Model separate oral arrival and scale uncertainty. Reveal the
plasma mean at **1 h**, then also **2 h**, then also **4 h**, in
that order. Compare future concentrations after each reveal.
An unobserved sample never contributes to fitting or weighting.
No time shifting to align true peaks. Use group means as published,
not synthetic pseudo-replicates.

Report an uncertainty band for this distribution of hypothetical
group profiles. Compare to simple empirical rescaling of the *same*
unconditioned forecast, a last observed value, and the earlier
fast-exchange forecast from the first lock. Test a stronger comparison
that already receives the same early data but updates exposure scale
alone. Keep plots before and after each reveal and record failed
time points. Validate mass, identifiability limits, updated weights
and absence of future leakage by unit tests.

## Outcomes kept out of development

**Primary.** Three additional published adult cohorts, using only
the following empagliflozin-only conditions. PMC13171293 single
10 mg after a standard meal (Day 1), PMC10432875 and PMC8089085
after the fifth daily 25 mg fasting event. Use the latter period's
nominal grid, include exposure remaining from earlier events and
do not invent a steady-state infinite history. Keep each paired arm
with interacting drug separate. If the plots cannot discriminate the
reference, show the approximation and its sensitivity instead of
silently assigning a series. Use peak and AUC∞ or AUC over the last
interval only as diagnostic targets. Their definitions differ from a
maximum of means or a time integral over a restricted grid.

**Supplementary.** Extract further unseen curves where feasible.
PMC10377562 (reference 25 mg), PMC5451423 (25 mg, through 12 h)
and PMC8167502 (10 mg, both timing conditions) have **known**
summaries in the first benchmark. Test only future plasma samples.
Treat an immediate post-dose meal as fed and re-score as fasted.
In PMC10079507, day-five empagliflozin with metformin, try both meal
states if not determined. Do not pool with the primary test. Do not
count the overlapping population fit PMC11054906 as a new trial.

**Primary endpoint.** After the first two samples, forecast every
subsequent legible mean through 24 h, including the 24 h point.
Use mean absolute error normalized by the maximum legible mean across
that arm, then weight each trial equally. Also show exp(mean absolute
log ratio) at positive values. Require a lower error on both scales
than the unconditioned ensemble and its simple common rescaling.
For evidence of added value beyond learning just a scale, require
lower normalized error than scale-only updating too. Report the
one- and three-observation versions and every comparator regardless.
Use exact nominal draws without interpolation. If unavailable omit
that conditional check for that study with a reason. Exclude times
where an arm or unit cannot be resolved, check uncertainty in plotted
positions, and state which information was used. A small number of
healthy cohorts cannot establish accuracy for individual people,
organ concentrations or clinical outcomes.

**Paired perturbations.** As a separate conditional test, give
the first interaction models the published AUC ratio for the same
three pairs plus PMC10079507 where reported. Predict Cmax ratio
under the original fast and slow clearance-only hypotheses vs
unchanged or AUC-proportional peak. Use five daily events where
specified. Report whether the slow version's advantage from the
first comparison repeats on mean absolute percentage error. A paired
endpoint as an input is not discovery of a new interaction.
