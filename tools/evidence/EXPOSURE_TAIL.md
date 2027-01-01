# A larger slow compartment helps at 96 h and hurts at 36 h

[Protocol at cf35d0ad](EXPOSURE_TAIL_PLAN.md) · [Input and estimator](exposure_tail.py) · [All groups and folds](exposure_tail.json) · [Numerical refinement](exposure_tail_refined.json) · [Next experiment](EXPOSURE_GUARD_PLAN.md)

The hypothesis **failed the first-day requirement**. After leaving
out a publication, each of the five fits chose twice the slow capacity
and unchanged exchange conductance. That change reduced the factor
error and absolute error after the first day, but increased first-day
error by 0.569 percentage points against a limit of 0.10. It should
not replace the reference model. These are retrospective tests on
aggregate adult empagliflozin curves.

## Data and scope

Include the 17 single-event groups with measured plasma after 24 h from
the [recovery](EXPOSURE_RECOVERY.md) and [route](EXPOSURE_ROUTE.md)
sources. These datasets, early profiles and some later summaries were
already known. Previous primary scores stopped at 24 h. This comparison
uses 58 later means and retains their recorded coordinates. Seman's
first later column is 34 h in the curated table. No 96 h values are
inserted for the missing groups. All later observations are positive.
The 17 groups and 58 positions are repeated measurements from **five**
studies. The nominal group size may differ from the number with a
quantifiable last draw.

| Study | Groups | Later points | Late factor, base → selected | Late MAE, ng/mL | First day, % of peak |
|---|---:|---:|---:|---:|---:|
| [Seman](https://pubmed.ncbi.nlm.nih.gov/27121669/) | 3 | 9 | 1.176 → 1.466 | 0.48 → 1.10 | 0.89 → 1.13 |
| [Zhao](https://pubmed.ncbi.nlm.nih.gov/26101175/) | 2 | 4 | 1.506 → 1.318 | 4.63 → 4.24 | 2.41 → 3.12 |
| [Macha, hepatic](https://pubmed.ncbi.nlm.nih.gov/23859534/) | 4 | 16 | 1.986 → 1.327 | 4.74 → 3.60 | 4.25 → 4.81 |
| [Sarashina](https://pubmed.ncbi.nlm.nih.gov/25199997/) | 4 | 14 | 1.492 → 1.252 | 2.75 → 2.55 | 1.56 → 2.95 |
| [Macha, renal](https://pubmed.ncbi.nlm.nih.gov/23859488/) | 4 | 15 | 1.430 → 1.133 | 2.27 → 2.02 | 1.59 → 1.53 |

Each publication contributes equally, with the same rule for its groups
and each group's times. The factor is exp(mean absolute log ratio),
where 1 is a perfect match. The first-day comparison uses plasma
strictly after 6 h through 24 h divided by the observed maximum through
24 h. Recovery is the error in intact oral parent as a percentage of one
event, at 96 h in the renal studies and 24 h otherwise. Mixing these
endpoints is a secondary check. Trial-level errors are kept separately.

## Whole-publication omission

For each omitted study, start all realizations with the same one-event
regional prior and linked clearance, and use only nominal eGFR, amount,
and plasma at 1, 2 and 6 h in the omitted groups. Evaluate 16 pairs of
capacity and conductance multipliers. Fit one pair on the remaining
four studies. No urine observation enters this selection. The comparison
uses the same posterior update in each circuit and retraces every
compartment. The whole path retains mass and nonnegativity.

| Predictor | Late factor | MAE ng/mL | Bias ng/mL | First day | Recovery MAE, pp |
|---|---:|---:|---:|---:|---:|
| Reference | 1.497 | 2.972 | −2.811 | 2.140% | 3.894 |
| Selected pair | 1.295 | 2.699 | −2.254 | 2.708% | 3.195 |
| Capacity only | 1.295 | 2.699 | −2.254 | 2.708% | 3.195 |
| Conductance only | 1.497 | 2.972 | −2.811 | 2.140% | 3.894 |
| Multiply by training log offset | 1.382 | 2.904 | +0.578 | 9.808% | — |
| Scale to observed 6 h | 1.499 | 2.979 | −2.824 | 2.105% | — |

The last two controls multiply concentrations alone. They provide no
mass-consistent urine estimate. Existing portal calibration already
anchors the prediction near 6 h. The 6 h rescaling adds little.

## Why a better terminal fit can be misleading

| Later draw | Groups | MAE ng/mL, base → selected | Factor, base → selected |
|---|---:|---:|---:|
| 34 h | 3 | 1.007 → 1.970 | 1.152 → 1.338 |
| 36 h | 14 | 5.224 → 6.450 | 1.288 → 1.365 |
| 48 h | 17 | 2.621 → 2.156 | 1.326 → 1.216 |
| 72 h | 15 | 2.023 → 0.774 | 1.620 → 1.334 |
| 96 h | 9 | 2.451 → 0.786 | 2.792 → 1.215 |

In the Macha moderate renal group, 96 h plasma improved from
1.38 to about 3.6 ng/mL against 3.61 observed. But the same change
**lowered** the 24 h estimate from 45.52 to about 38.6 ng/mL against
55.82 observed. At 36 h the prediction fell from 21.6 to 18.8 against
29.6 observed. In Seman 25 mg it predicted about 1.6 at 72 h against
0.57. In all three Seman groups the late factor worsened.

For a slow store of effective capacity V and exchange conductance PS,
return flux is PS × amount / V. Doubling V halves the return rate
constant. With input and clearance unchanged the infinite plasma area
of that realization is fixed. Delaying return can raise a late value
at the expense of earlier concentrations. Reconditioning on the three
input measurements can still change the mixture's area. These data
do not identify the store's anatomical location or imply that its
physical size doubled.

## Challenges to the result

* Omitting each group's last draw changes the late MAE comparison to
  **3.744 → 3.818 ng/mL**. Factor error still improves, 1.350 → 1.295.
* Removing the two observations below 1 ng/mL gives 2.983 → 2.702
  and factor 1.488 → 1.262. This check cannot undo selective reporting
  near detection limits.
* Removing one test publication from the pooled score gives factors
  1.394–1.589 vs 1.255–1.339. Every training fold selected the same
  grid point. The six impaired renal groups alone give 1.546 → 1.209,
  with MAE 3.100 → 2.811 ng/mL.
* Recompute the selected pair and reference using five quadrature nodes
  per prior dimension (1,875 paths vs 243). Factors are 1.472 → 1.291,
  MAE 2.809 → 2.654 and first-day error 1.955 → 2.442%. The first-day
  failure remains. These calculations keep the chosen pair fixed.

## Reproduction

Use the verified [download commands](EXPOSURE_ROUTES.md#reproduce).
Keep input files outside the repository. The refined run reads
the committed order-three selection.

```sh
python -W error -m tools.evidence.exposure_tail /tmp/route /tmp/recovery --out /tmp/tail.json
python -W error -m tools.evidence.exposure_tail /tmp/route /tmp/recovery --refine --out /tmp/tail5.json
python -m pytest -q tests/test_exposure_tail.py
```

Group-mean data adapted from Alejandro, Elias, Babaeva and König (2026),
[Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677), CC BY-SA 4.0.
See [revision, usage and licensing](EXPOSURE_CURATED.md#attribution-and-files).
Application to another drug, new patient, treatment choice or dose is outside
the evidence.
