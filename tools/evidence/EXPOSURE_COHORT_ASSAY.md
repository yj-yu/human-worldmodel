# Would a future blood draw land inside the interval?

[Original lock](EXPOSURE_COHORT_KINETIC_LOCK.md) · [Observed scores](EXPOSURE_COHORT_KINETIC.md) · [Further results](cohort_kinetic_assay.json)

This is a **post hoc** check after inspection of the six profiles and
all 32 subsets. No change to the locked results. The original interval
described the range of underlying concentrations in the simulated
population after reweighting. A future blood test can also vary around
that underlying level. We now forecast that measurement directly.

## Computation

Keep the 65,536 simulated profiles, the early likelihood and every
observation fixed. For latent concentration C in ng/mL let the expected
reading be C before censoring. Use independent Gaussian errors with
SD √(0.465² + (0.207 C)²) at each time, the same working model as
the early update. This term represents residual variability, including
sources beyond instrument accuracy. Assume a floor at zero for reporting.

At each of the four later times, average the Gaussian cumulative
probabilities over trajectories with their updated weights. Invert this
mixture at 10%, 50% and 90%. This is a pointwise interval for one
reading. The four readings on a person are correlated. They cannot be
counted as four independent people or used as a simultaneous band.

Compare with the original latent percentiles against the same observed
outcomes. For an 80% interval [L, U] score width plus ten times the
distance outside the interval
([Gneiting & Raftery, 2007](https://doi.org/10.1198/016214506000001437)).
Lower is better. The width, score and mean absolute error of the median
use ng/mL. Show the latent result first in each pair.

| Early samples | Inside / 24 | Mean width | Mean interval score | Median MAE |
|---|---:|---:|---:|---:|
| None | 17 → 20 | 62.88 → 71.77 | 81.43 → 80.48 | 19.30 → 18.78 |
| Five | 7 → 22 | 27.40 → 43.43 | 59.98 → 46.17 | 14.02 → 13.54 |
| 30–120 min | 22 → 24 | 30.93 → 41.20 | 32.19 → 41.20 | 6.12 → 6.17 |
| 30 and 120 min | 23 → 24 | 34.85 → 44.67 | 36.03 → 44.67 | 5.51 → 5.53 |
| 120 min | 22 → 24 | 37.27 → 46.83 | 38.78 → 46.83 | 6.36 → 6.34 |

## Where the gain came from

For the five-sample update the interval score decreased 13.82 ng/mL.
Four people improved and two worsened. Dropping each person in turn
gave changes from −20.39 to −7.92. These are sensitivity checks with no confidence level assigned. Both missed readings lay **below** the new
lower endpoint. Bias of the median remained +11.91 ng/mL.
Broadening the forecast did little to correct systematic overprediction.

For the 30- and 120-minute update, adding measurement error brought
one more reading inside. Its interval score **increased** 8.65 ng/mL
as the extra width outweighed the smaller miss penalty. All six people
showed a higher score. A small set of 24 covered readings can still
be consistent with poorly calibrated uncertainty.

Using a consistent measurement target, the five-sample update scored
46.17 against 80.48 for the measurement prior. All six people improved
on this comparison. No tuning of residual SDs was attempted. The data
cannot identify optimal sampling times, medication effects by ancestry,
an effective dose or an individual's assay variability. Future checks
need an independent study with known draw and dosing times.

## Reproduce

Use the same external directory and numerical environment described in
the [original report](EXPOSURE_COHORT_KINETIC.md#replay). The assay
command verifies the locked forecasts before requesting future samples.
Only aggregates are written to the project.

```sh
python -m tools.evidence.cohort_kinetic_assay ../hwm-six --cache ../synthetic-plasma.npy --check
python -m pytest -q tests/test_cohort_kinetic*.py
```

Aggregate tables adapt [van der Aart-van der Beek et al.](https://doi.org/10.1016/j.jchromb.2020.122257)
as extracted by [Nemitz, Elias & König](https://doi.org/10.5281/zenodo.13987865)
and carry [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
