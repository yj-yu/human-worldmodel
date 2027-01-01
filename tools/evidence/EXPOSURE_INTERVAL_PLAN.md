# Can a first urine measurement predict the repeated interval?

Historical comparison on publicly registered aggregate outcomes.
Design written after the [negative transfer](EXPOSURE_URINARY_TRIAL.md),
at [e23feabe](https://github.com/yj-yu/human-worldmodel/commit/e23feabe).
No treatment, dosing, efficacy or safety use.

## What was known

We know the 10 and 25 mg 24 h outcomes on both occasions in each of
three registrations from a [previous lock](EXPOSURE_URINARY_TRIAL_LOCK.md).
Full public records, related publications, some plotted results and
other endpoints have been available. We checked titles, units, class
labels and dose groups. We will fix the new analysis and estimates in
git before extracting **the additional numerical targets** from the
digest-checked documents. This is a limited retrospective extension in
**the same three studies**, not an external clinical validation. In
particular, the 100 mg study groups fall far outside the simulator's
original support. They are separate historical observations, never
options for administration.

| ClinicalTrials.gov | Known 24 h amounts (mg) | Further amounts (mg) | First plasma area | Other fields to test |
|---|---|---|---|---|
| [NCT00558571](https://clinicaltrials.gov/study/NCT00558571) | 10, 25 | 100 | ∞ only | — |
| [NCT00885118](https://clinicaltrials.gov/study/NCT00885118) | 10, 25 | 1, 5 | 24 h and ∞ | Apparent renal clearance, area ratio |
| [NCT01924767](https://clinicaltrials.gov/study/NCT01924767) | 10, 25 | 2.5, 100 | 24 h and ∞ | First and repeated 12 h recovery, clearance, area ratio |

Every new 24 h estimate may use the first 24 h fraction of the oral
amount recovered unchanged (F1, in percent), available single-exposure
plasma areas and study amount. Use a **separate** set of conditional
methods that also receive the repeated interval plasma area. Keep
first-dose extrapolation to infinity distinct from genuinely early
information. One cannot obtain a reliable extrapolation without
observations of the terminal decline. Preserve reported percentages
even if separate amounts disagree. Record missing fields. Never use
12 h fractions, repeated urine, ratios or renal clearances from
the new groups to construct the forecasts.

## Mass and time

Use the frozen neutral, fasted 31-state oral template. Q is its
transient parent block, M the transient block including conjugates,
e the row vector for one new event, T = 24 h. At interval start the
first event has state e and the repeated case has state

    v = e (I − exp(M T))⁻¹

Embed these in the full space with all prior irreversible exits set to
zero. The interval trajectory is a single propagation under the original
generator, including new exits. Recover urine by reading the parent
sink, plasma AUC by integration of the venous state. Verify positivity,
conservation, interval reset, full area at periodicity, half-interval
plus tail additivity, and convergence from finite sums. Check again
with a separate exponential implementation. Percentages divide by
**one** event even when residual mass is present.

**Primary physical forecast S.** Use first AUC to rescale entry, using
the 24 h area where possible and the whole first area otherwise. Set the
proportion p of kidney parent loss going to urine to reproduce the first
24 h percentage. Hold entry, p and the remaining generator fixed.
For a fixed template F1 times the ratio of periodic to first-interval
renal loss yields the same forecast. Fit no new rate to the repeated
occasion. Report infeasible fractions and exclude the entire candidate
from promotion if it would require p or entry outside [0, 1]. Keep the
implied scalar ratios separate from any realizable trajectory.

**Shape test H.** When both first areas are available, vary only the
slow capacity multiplier c to match the fraction AUC(0–24) / AUC(0–∞)
before rescaling entry and estimating p. Search c in [1/3.5,3.5]
on a fixed 41-point logarithmic grid including 1. Refine sign changes
by bisection, choose the root nearest log c = 0. When outside the
represented ratios, record the mismatch and keep the closest grid point.
When no such pair of areas exists keep c = 1. Both disappearance
branches and the template's bidirectional accounting remain in force.

## Controls and transfer rule

* **Original**, same first plasma input as S but the original renal split.
  Include an unconditional **nominal** curve and **copy** F1 unchanged.
* **Single area**. With both areas, predict F1 times the ratio of whole
  first AUC to first-interval AUC. The corresponding steady-state AUC
  identity follows by superposition in a stable time-invariant linear
  system. A fixed excretion-to-plasma factor is an additional assumption.
  Fall back to S when no finite first area exists.
* **History**. Estimate the mean repeated-minus-first percentage-point
  increment on the previously known pairs in the **other two trials**.
  Add it to F1. Also show the geometric mean of repeated/first ratios,
  the mean repeated percentage alone, and the increment and mean
  repeated percentage from other amounts within the same trial. For the
  known series leave the target out within the same trial too.
* **Conditional**. Repeat the original AUC-conditioned estimate from
  the previous experiment and apply the same first-derived p. Use the
  reported repeated AUC. Treat these comparisons as conditional summaries
  without the forecasting interpretation.

The single new primary endpoint is **repeated 24 h recovery for the five
additional groups**. Average absolute error (percentage points) and
absolute log error within each trial first, then weight the three trials
equally. Report signed bias and exponentiated mean absolute log error.
For S to advance require both errors strictly smaller than original, copy
and history, and first and repeated states to be physically feasible.
For H also require improvement over S and single area on both metrics.
No default changes from these data alone. Report each group, known
six separately, study omissions and the ≤25 mg sensitivity. A singleton
study contributes as much as one with two amounts in the primary score.

## Additional endpoints and audits

* In 1245.2 evaluate the predicted **repeated** 12 h percentage by
  S, H, original and nominal against a 12 h proxy F1 / 2. Also estimate
  first 12 h given first 24 h, explicitly a reconstruction. Compare the
  early share of recovery against 1/2, independent of the p calibration.
  Do not pool 12 and 24 h or treat repeated groups as new participants.
* Check the ratio of the two registered interval AUC means against the
  reported accumulation ratio, and unchanged amount / AUC against the
  renal clearance on the **same interval only**. Convert registered
  percentages back to nmol and compare. A 0–48 h first renal clearance in
  1245.2 cannot be tested using a 0–24 h denominator. Group summaries
  need not represent identical people. Flag absolute discrepancies over
  5% of the reported parameter for inspection without overwriting data.
* Preserve the original test even if these checks show disagreement.
  Show a sensitivity replacing percentages by direct amount conversions
  where possible and label it post hoc. Report any missing fields.
  Do not infer a change in physiology or transporter activity.

### Literature

[Superposition and its limits](https://pubmed.ncbi.nlm.nih.gov/39200307/) ·
[Derivation using the area outside the first interval](https://pubmed.ncbi.nlm.nih.gov/25327367/) ·
[Study design review](https://pubmed.ncbi.nlm.nih.gov/23701162/) ·
[Tissue and plasma kinetics](https://pubmed.ncbi.nlm.nih.gov/20528003/) ·
[2026 review of human PK validation and hybrid models](https://pubmed.ncbi.nlm.nih.gov/43152195/).

We use the linear exposure identity. Accumulation thresholds and
modified-release recommendations are outside this study. Derived kinetics
and tables credit Alejandro, Elias, Babaeva and König (2026),
[Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677),
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
