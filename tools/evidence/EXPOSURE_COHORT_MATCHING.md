# Why can a simulated group contrast reverse?

[Open the comparison](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/matched) ·
[Survey fit](EXPOSURE_COHORT_FIT.md) · [Survey support](EXPOSURE_COHORT_CELLS.md) ·
[Drug equations](https://doi.org/10.1007/s13300-016-0174-y) ·
[Independent trial comparisons](EXPOSURE_COHORT.md) ·
[Code](../../src/human_worldmodel/trials/matching.py)

This is a sensitivity experiment in the virtual patient generator. The
comparison asks how the assumed **composition of a sample** and the
**equations evaluated on the same measurements** contribute to a modeled
difference. There are no paired clinical outcomes behind these plots.
Their signs do not establish response differences in real populations.

## Reproduce the example

Install the forecast extra with `pip install -e ".[forecast]"`. This uses
the synthetic reference S0001 for the shared values. Keep the unrounded
numbers throughout.

```python
from human_worldmodel.trials.generator import TRAITS, generate
from human_worldmodel.trials.matching import Stratum, compare

a = Stratum(68, False, "asian")
b = Stratum(48, True, "asian")
ref = generate(n=1, seed=1245)
for fields in ((), ("bmi",), ("egfr",), ("bmi", "egfr"), TRAITS):
    fixed = {key: ref[key][0] for key in fields}
    result = compare(a, b, fixed=fixed, n=1024, seed=1245, mg=10, weeks=24)
    auc = result["endpoints"]["auc"]
    print(fields, result["below_four"])
    print(*(round(auc[key], 4) for key in ("a", "b", "difference", "direct", "measurements")))
```

The two primary settings differ in age and recorded sex. Both use the
same non-Hispanic Asian US survey category. The outcome is the mean area
under the systemic plasma concentration curve over a steady-state day,
in ng·h/mL.

| Shared fields | A | B | B − A | Age and sex terms | Measurement mix |
|---|---:|---:|---:|---:|---:|
| None | 1147.8796 | 1043.5262 | −104.3534 | +40.4700 | −144.8234 |
| BMI | 1142.7148 | 1085.9603 | −56.7545 | +41.2147 | −97.9692 |
| eGFR | 1058.3317 | 1050.5684 | −7.7633 | +39.0581 | −46.8214 |
| BMI and eGFR | 1053.2590 | 1093.0649 | +39.8059 | +39.8059 | 0 |
| All six | 1053.2590 | 1093.0649 | +39.8059 | +39.8059 | 0 |

**Check the mechanism by hand.** In the first row the synthetic mean
BMI is 26.70 vs 30.73 kg/m² and mean eGFR is 80.93 vs 103.10
mL/min/1.73 m². In this implementation each raises apparent clearance.
The latter two rows hold both at common levels. With the same dose,
smoking setting and latent clearance effect, `AUC = 1000 × mg / (CL/F)`.
The remaining ratio B/A must be `(48 / 68)^0.241 / 0.886 = 1.037793`
for *every* pair. The equation and parameters come from the simplified
[implementation of Baron et al.](../../src/human_worldmodel/trials/response.py)
used throughout the project. Height, duration, fasting glucose and HbA1c
have no path to this AUC in the implementation. This calculation also
explains why fixing BMI and eGFR suffices here.

**Exposure is only one endpoint.** For the first row, the model gives
mean week-24 placebo-adjusted HbA1c changes of −0.609 and −0.693 percentage
points. At the same time the active arms have 54.86% and 49.08% below
7%, respectively. Initial HbA1c was also higher in B (7.172 vs 7.017%).
A larger reduction and a lower fraction meeting a target can coexist.
Use the [rate error analysis](EXPOSURE_COHORT_KOREA_DIAGNOSTICS.md)
before interpreting a cutoff. In the last row the model gives endpoints
below 4% for 2 of 1,024 in A and 5 of 1,024 in B before residual change.
We report these values as a warning about extrapolation. No values are
silently clipped or discarded.

## What is paired

1. Set age (20–79), recorded sex and survey category independently
   for A and B. The sampler uses a separate counter range starting
   at 2²². A pair shares six baseline normal draws and six latent
   drug effects. A common seed keeps those draws identical when an
   input changes. This reduces simulation noise for many contrasts.
   The pairing itself is arbitrary. In particular the fraction of pairs
   in which B is higher depends on this choice.
2. Sample height, BMI, eGFR, HbA1c, duration and fasting glucose.
   Use the joint survey fit, the fit omitting survey category effects,
   or the independent-marginal comparator. Duration respects the
   age at recruitment. Then override any selected fields and derive
   weight from height and BMI. Fixing a lab value leaves all the
   remaining measurements alone. Artificial combinations are possible.
   No missing laboratory value is inferred from the fixed subset.
3. Calculate outcomes, including mean placebo-adjusted contrasts
   and fractions below a cutoff. The browser uses zero drift and
   an independent normal residual SD of 0.60 percentage points after
   baseline. At week zero the target comparison is deterministic.
   The Python rate fields are fractions. Multiply a difference by
   100 for percentage points. The continuous response excludes this
   background. AUC always describes a steady-state day even when the
   separate time slider displays a first dose.
4. Write `f(D, M)` for the selected endpoint with demographic inputs
   D and measurements M under one shared draw. For each pair evaluate
   `f(B, M_A) − f(A, M_A)` and `f(B, M_B) − f(A, M_B)`. Average the
   feasible terms to give `direct`. Subtract it from the paired
   difference to give `measurements`. Both orders share interactions
   equally when feasible. In 80 of 1,024 default pairs the longer
   duration would imply diagnosis before 20 for the younger adult.
   Only the valid order contributes in each of those pairs. The
   younger person's duration fits both ages. No pair is lost.
   The results are associative arithmetic within the simulator.
5. Sort paired B − A values to inspect a percentile or a single
   profile. The two plasma curves use the same clock. A and B share
   the anatomy mesh and each uses its own systemic kinetics. The
   3D overlay does not model individual anatomy, tissue measurements
   or spatially resolved concentration.

## Guardrails and negative controls

The US survey label only influences recruitment. It is absent from
clearance, CKD-EPI 2021 and the response equations. Keeping age and sex
equal, a label-only change yields a zero direct contribution, and the
entire contrast vanishes when all inputs are held fixed or category
effects are omitted. Switching A and B reverses the contrast, including
when only one substitution order is feasible. Tests cover these invariants
and independently compare the Python and browser implementations.

Only 4 of 30 survey cells met the project's support rule for exam
measurements and one did for fasting glucose. These checks use age
bands and do not establish support at a particular combination of fixed
inputs. Neither survey category nor recorded sex is a complete description
of a person. These are cross-sectional recruitment scenarios, with no
inference about aging, ancestry or real treatment effects by race.
Do not use the outputs for drug choice, dosing or individual care.

```sh
python -m pytest -q tests/test_cohort_matching.py tests/test_cohort_browser.py
```
