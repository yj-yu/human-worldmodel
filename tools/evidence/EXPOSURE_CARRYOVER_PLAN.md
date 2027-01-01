# Can a pre-event sample improve the fifth day's plasma forecast?

## Design and provenance

The [previous paired study](EXPOSURE_APPEARANCE.md) showed that
agreement of ratios could hide poor accuracy for both absolute
concentrations. Now predict **absolute empagliflozin group means** in
three published combination arms after a series of five daily events.
We ask whether a pre-event trough helps the 31-state model predict
what follows 2 h. The medicine and surrounding trial conditions are
known. No treatment recommendation or individual clinical interpretation.

* [PMC8089085](https://pubmed.ncbi.nlm.nih.gov/33953542/), Figure 3A,
  empagliflozin + lobeglitazone, fasting.
* [PMC10079507](https://pubmed.ncbi.nlm.nih.gov/37034122/), Figure 2,
  empagliflozin + metformin + lobeglitazone, part 2. The comparator
  already includes metformin. Use the previously assumed fasting
  kinetics and separately examine fed kinetics because the meal
  assignment is less clear.
* [PMC10432875](https://pubmed.ncbi.nlm.nih.gov/37282359/), Figure 1b,
  empagliflozin + evogliptin, fasting.

The figures, reference profiles and aggregate endpoints have been
seen. Reference-arm data from **these very studies** informed selection.
Exploration included regularized direct fits, mixture reweighting,
projection of an existing empirical model, and alternative weights
on the trough. On those three reference curves, including the trough
in the projection looked promising on two and almost neutral on one.
This may not generalize. The later coadministration markers have not
been digitized for this comparison. This is a retrospective numerical
test within known publications. No claim of independent validation.

## Freeze and measurement

Use the [existing pixel maps, sampling clocks and source hashes](exposure_profiles.py).
Read the coadministration series in the original PDFs. First restrict
data areas to the input markers and an edge margin through 2 h.
Check marker shapes and legends, using text and separated non-data
regions if necessary. Measure the means at 0 (pre-fifth), 1 and 2 h
only for prediction. Fit to each of those three readings as the sole
observational inputs from that period. No other arm, later control,
partner-specific model adjustment, reported AUC or peak as input.

Commit all prediction code and forecasts at scheduled later draws,
including sensitivity predictions, **before** reading later
coadministration marker locations. Hash the forecasts before scoring.
Use marker centers. Where overlap permits only a partial read, use
visible edges and documented symbol dimensions. If totally covered,
use the midpoint of a clear pair of mean ± SD bar ends on these
linear axes and flag it. Otherwise omit it, with no interpolation,
model imputation or substitution from another arm. A study needs
three inputs, at least four later means and a 24 h point for the
primary comparison. Report all exclusions. With fewer than two
evaluable publications do not declare a successful transfer.

## Prediction

The [exposure filter](EXPOSURE_FILTER.md) learned five aggregate
profile templates before these publications were used for the
[earlier forward test](EXPOSURE_FORWARD.md). Reuse the frozen prior.
For each template and quadrature node use linear superposition
of five oral 25 mg inputs separated by 24 h, sampled relative to
the last one. Update the profile weights and shared scale by the
existing Gaussian log-error rule. Use the original 1 and 2 h scales
0.18 and 0.115 and include the trough with scale 0.12. These
regularizing values do not quantify assay noise or variability
among people. Use a stronger 0.06 trough scale in sensitivity only.

Map the conditional mean into a **single mass-conserving network**.
Use the original [31-state generator](EXPOSURE_CIRCULATION.md),
`rif0` as neutral fasted template and `gem0` as neutral fed template.
Treat the total as the sum of the current event and the preceding
four events. On the fixed grid 0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 6, 8,
12, 16, 20 and 24 h let T be the posterior mean trajectory and P
the full network's simulated venous plasma. Within positive bounds
fit four effective factors s, f, q, b. Use s on dissolution and both
lumen exits, f on the split going to gut and q on rest → other as
in the [paired experiment](EXPOSURE_APPEARANCE_PLAN.md). Divide
deep → rest by b. Do not change circulation, organ plasma volumes,
renal filtration or other elimination rates. Minimize

```text
sum_i [ w_i² log(P_i/T_i)² + ((P_i−T_i) / max(T))² ]
    + 0.06² sum_j (log(parameter_j) / scale_j)²
```

Use w = 2 at trough and 1 elsewhere, scales 0.35, 0.22, 0.35, 0.35
and upper bounds 2.5, 1.8, 3.5, 3.5, with reciprocal lower bounds.
The permitted entry fraction stays below 1. Start from unit factors,
check a second start, a separate matrix solver, mass at all draws,
and superposition. The predicted trough difference over 24 h should
equal the single event's 120 h value under exact stationarity of
intervals and parameters. Check this identity explicitly. It imposes
a testable constraint even though a real study need not obey it.
Concentration data cannot identify the true tissue amounts or urine
recovery. These remain model consequences.

## Comparisons and decision

Use the following full profiles and simple alternatives.

1. Unchanged 31-state repeated model.
2. Same projection using only 1 and 2 h (**main comparator**).
3. Trough, 1 and 2 h projection (**primary**).
4. Unprojected filter at both information levels. Also tilt the
   original two-observation filter by multiplying by
   `(observed trough / predicted 24 h)^(hour/24)` as an empirical
   comparator. This tilt does not ensure mass conservation.
5. Carry the 2 h measurement. Separately report the entire reference
   arm as a no-interaction prediction with more information.

Score every readable later draw strictly after 2 through 24 h.
Within each study compute mean absolute error divided by the
largest observed coadministration mean (use all readable means
including those up to 2 h), mean absolute log ratio, signed bias
and raw MAE in ng/mL. Average studies equally and exponentiate the
mean log error to give a factor. Secondary endpoints are the last
draw, early vs late errors and projected vs empirical comparisons.
The primary projection has to beat **both** 1 and 2 above in both
normalized MAE and factor. Report any loss to the other rules. No
post hoc changes to the endpoint, algorithm, cases or default model.

Independently perturb the 0, 1 and 2 h readings and shift all later
readings coherently using −1, 0 or +1 times the published extraction
margins of 10, 2 and 5 pixels, respectively. Hold other early means
fixed. Report all 81 settings per eligible study and the range of
paired differences. These are perturbations of a figure, not a
sample of possible patients or statistical intervals.
