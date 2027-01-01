# A fed arrival test with a fixed late window

After the [two-point replication](EXPOSURE_CURATED.md) and
[renal test](EXPOSURE_RENAL.md) we studied a remaining error among
healthy adults after food. This records exploratory choices and locks a
retrospective comparison on **further group curves**. Drug development,
dosing, bioequivalence decisions, individual predictions and extrapolation
to other molecules are outside its scope.

## Why change the timing?

In the Li reference arm the mean plasma concentration fell from
281.3 to 209.6 ng/mL between 4 and 6 h. Conditioning the regional model
on only 1 and 2 h gave 259.1 and 249.2. Conditioning on the large 4 h
mean raised the 6 h estimate to 266.4. It also increased error over
the same subsequent times from 9.64% to 13.27% of the peak. In the
Macha breakfast reference group of the gemfibrozil study the corresponding
error decreased from 19.93% to 5.45%. The early shape alone poorly
separates arrival and extent. Can a sharper end to absorption fit late
changes without changing the amount that reaches circulation?

* [2026 MRI study](https://doi.org/10.1016/j.ijpx.2026.100557), Figure 4.
  Water emptied rapidly, then the average gastric volume fell nearly
  linearly over 41–81 minutes in 12 volunteers. The estimated caloric
  slopes were 2.26 and 2.55 kcal/min. The investigation used a
  non-disintegrating capsule and ended around 82 minutes. It did not
  measure the release of empagliflozin or observe the capsule leaving.
* [2026 population GI model](https://doi.org/10.1007/s11095-026-04210-4),
  abstract. The imaging data include 90 gastric profiles, 26 small-bowel
  profiles and 39 colon-arrival profiles of nonabsorbed markers.
  Meal and formulation influenced emptying. Gastric arrival and intestinal
  transit have different timescales. See also
  [fed dissolution](https://doi.org/10.1016/j.ejps.2024.106788) and
  [transit compartments](https://doi.org/10.1007/s10928-007-9066-0).
  These observations motivate the family of scenarios. No conversion
  from stomach volume, meal energy or measured transit to drug fraction.
* [2026 review](https://doi.org/10.1080/03602532.2026.2668704), abstract,
  selected 28 studies of healthy and clinical pharmacokinetics. We
  searched Europe PMC for empagliflozin with pharmacokinetics or
  bioequivalence in 2025–26 and updated the food and GI-method searches.
  This is a targeted review. Several accessible results were abstracts.
  No claim of comprehensive study retrieval or full-text review.

## State and estimator

Let `x(t) = e₀ exp(Qt)` be the unit response of the
[24-state circulation](EXPOSURE_REGIONAL.md). Speed up only the
original two transit rates and depot exit by the same factor. Route
a fraction `1−f` immediately and release the other fraction into the
same first state at constant rate `f/T` for T hours. For t ≥ 0,

    z(t) = (1−f) x(t)
         + f/T ∫[max(0,t−T), t] x(u) du
         + f max(1−t/T, 0) e₀ .

The last term is held mass, tagged within the first state and not
propagated until released. It cannot be counted again. Compute the
integral from a block exponential using nonnegative uniformization and
squaring. At t > T propagate the accumulated release state forward.
The sum of all entries stays one. Under these linear time-invariant
dynamics, the area extrapolated to infinity and eventual urinary parent
recovery for a given path are unchanged. Timing can change interval
area. Updating weights across paths can change the estimated **total**
area. Carry residues forward at each previous 24 h event. The `area`
field is single-event AUC to infinity even when the clock starts on
day five. Cumulative urinary parent starts with the first event.

Retain the [fed distribution](EXPOSURE_REWEIGHT.md) and its log-scale
observation model, crossing 162 paths with equal weights on f in
{0.5, 0.75, 1} and T in {1, 2, 3} hours. This gives 1,458 hypotheses.
Ranges are quantiles across these paths. Effective count is the inverse
sum of squared posterior weights. Neither statistic measures the
number or dispersion of trial participants. The priors describe
effective delivery and are hypotheses about groups.

### Development decisions

We explored lags, mixing delivery with other disposition profiles,
faster processes and an approximate spread of release times. This
informed the choice of a constant inflow, grid and criterion. These
choices were made after seeing the curves. The final sensitivity table
compares the direct path, an immediate plus delayed pulse (same f and T)
and constant release, each with speeds 1, 2, 4 and 6. Use equal weight
on 1 + 2 h and 1 + 2 + 4 h updates and on four already observed fed
reference groups. For both updates score exactly the positive markers
strictly after 4 h through 24 h. Divide each group's MAE by its highest
observed mean across all eligible times. Choose the constant-release
speed that minimizes this average, preferring slower ties.

| Known group | Regional → release, 1 + 2 h | Regional → release, add 4 h |
|---|---:|---:|
| Chen, fed | 1.93 → 1.91% | 4.08 → 3.23% |
| Li, fed | 9.64 → 1.02% | 13.27 → 3.76% |
| Macha, breakfast | 19.93 → 12.29% | 5.45 → 4.23% |
| Sheng et al., standard meal, PMC13171293 | 1.98 → 1.64% | 2.75 → 2.26% |
| Mean across studies | 8.37 → 4.22% | 6.39 → 3.37% |

[Development output](exposure_duration.json) ·
[Solver](exposure_release.py) · [Selection](exposure_duration.py)

The selected speed is 4. When we withhold each study in turn from
**speed selection alone**, the four speeds are 4, 6, 4 and 4, giving
5.60% and 3.29% on the same 20 late means. Full development errors at
the three-input origin are 14.54 → 6.74 ng/mL, with 3 → 17 means inside
the 5th–95th percentiles. The corresponding Li estimate at 6 h is
227.1 ng/mL, still high. Its weight concentrates on the maximum duration
and maximum held fraction (effective count 4.39). The delayed pulse
at speed 4 gives 3.06% at the third input but 13.34% after two.
Using only two early values actually beats three for the Li group.
This is an unstable small-sample comparison. Keep the original default.

## Further comparison locked here

Use the same code and speed with no further selection. The summaries
and inventories were available, including meal effects and peak
endpoints. The following **time profiles** have not been used to
choose this estimator. The FDA PDFs have already been obtained. Extract
the indicated curves after this commit. Check labels, profile identity,
scales, units, marker overlap and schedule. Do not infer unknown
times or concentrations from the model.

1. Healthy single-event **fed** groups, primary. NDA 204629 clinical
   pharmacology review, trial 1245.79, printed p. 42 Figure 23, 25 mg.
   Also [Seman et al.](https://pubmed.ncbi.nlm.nih.gov/27121669/),
   study 1245.1, 50 mg food comparison, `Seman2013_fed_EMP50`
   from the [locked curation](EXPOSURE_CURATED.md). Use only if verified
   plasma values can be distinguished from endpoint summaries. These
   historical study exposures are not instructions.
2. **Separate transfer**. The 10 mg once-daily arm in
   [Macha et al.](https://pubmed.ncbi.nlm.nih.gov/26138865/),
   `Macha2015a_empagliflozin_EMP10`. The inventory labels it fed.
   Verify five events and clock. Show a fasted sensitivity if meal
   status is uncertain. Separately examine the fed coformulation in
   NDA 206111, study 1276.5, Figure 4, if readable. The two ingredients,
   different amount and known summary endpoints limit interpretation.
3. **Related data**, never primary. Chen2020 fed test formulation,
   `Chen2020_Fed_T_EMP10`, has a crossover reference in development.
   Preserve this dependence. No attempted validation on any participant
   record. Cite the [curators and original trials](EXPOSURE_CURATED.md).

Use the same [time policy](EXPOSURE_CIRCUITS_PLAN.md) for input
eligibility (±0.06 h) and 24 h (±0.12 h). For figures use registered
axis coordinates and legible markers. Record the coordinates before
scoring and inspect sensitivity to reading error. Allow a documented
nominal schedule for points unambiguously aligned to it. No interpolation
or substitution for missing inputs. Require all three early means
and at least three later ones per primary study. Retain the actual
last marker in (4, 24]. Exclude ambiguous figures or groups and list
reasons. With fewer than two distinct eligible trials record an
**inconclusive** test even if the estimates improve. Pool equal-weight
study errors regardless of the number of markers.

Primary score uses 1, 2 and 4 h, then mean absolute error over the
same normalized window. Require lower normalized error **and** lower
mean absolute log error than the previous regional update. Require
lower normalized error than both unconditioned priors and simple
rescaling of the original prior to 4 h. Report failures at either
trial, scores after one or two inputs on the same late window, and
the remaining-window sensitivity. Include absolute, signed and
multiplicative errors and range counts. The metric does not imply
clinical reliability or successful transfer to diseased groups.

### Reproduce the development result

```sh
python -m tools.evidence.exposure_curated /tmp/release-inputs
python -W error -m tools.evidence.exposure_duration /tmp/release-inputs --out /tmp/duration.json
python -m pytest -q tests/test_exposure_release.py
```
