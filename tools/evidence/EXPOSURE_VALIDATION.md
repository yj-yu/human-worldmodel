# What the validation lab tests

[Bilingual report](../../docs/research/plasma-recovery.html) ·
[Formulations](https://yj-yu.github.io/human-worldmodel/?lang=en#world/exposure/reference) ·
[Sampling](https://yj-yu.github.io/human-worldmodel/?lang=en#world/exposure/sampling) ·
[Recovery](https://yj-yu.github.io/human-worldmodel/?lang=en#world/exposure/recovery) ·
[한국어 안내](../../docs/172-exposure-validation.md)

The lab replays public oral empagliflozin **group summaries**. It has no
personal inputs. Treatment, efficacy, safety and individual concentrations
are outside its scope. The mounted atlas and the person's event timeline
remain separate. The displayed dose amounts identify historic comparisons.

| Panel | Inputs available to a method | Scored outcome | Analytic record |
|---|---|---|---|
| Formulations | Test means through 2 h or 24 h, matched reference draws only for the stated methods | 17 later means through 24 h and five further means through 48 or 72 h | [First lock](EXPOSURE_REFERENCE_LOCK.md) · [Score](EXPOSURE_REFERENCE.md) · [Later lock](EXPOSURE_REFERENCE_LATE_LOCK.md) · [Later score](EXPOSURE_REFERENCE_LATE.md) |
| Sampling | 1, 2, 4 or 6 h subsets, fitted in advance | Plasma after 6 h, urinary parent separately at 24 or 96 h | [Baseline](EXPOSURE_HORIZON.md) · [Third sample](EXPOSURE_ANCHOR.md) · [Exchange](EXPOSURE_EXCHANGE.md) |
| Recovery | Optional registry plasma area, event amount and first or repeated interval | Twelve registered percentages at 24 h | [Forecasts](EXPOSURE_URINARY_TRIAL_LOCK.md) · [Negative transfer and conflicting summaries](EXPOSURE_URINARY_TRIAL.md) |

The reference measurements are available at the **same times** as
predictions that condition on them. Hiding the reference excludes those
methods from the controls, figure, table and export. All public data
are already in the browser. This is an input comparison in a retrospective
replay, not blinding during a study. Scoring the next group mean in a
known trial does not demonstrate transport to a new population.

## Reading the display

* An outlined orange circle is a group observation, a diamond marks a
  test value used as input. Time is log(1 + hour) on the full single-event
  display and linear in the late view and repeated-interval comparison.
  Select a residual to inspect that sample. The bars use model minus
  observation. MAE averages absolute differences. The factor is the
  exponential of mean absolute log ratio. It is undefined at zero.
* A statistical estimate is only shown at the available sampling times.
  The 3D inventory uses a named physical path even when a statistical
  estimate is selected. Anatomic markers show modeled local plasma
  concentrations, not measured tissue levels. The slow store is a lumped
  mass compartment. Its two possible paths illustrate sensitivity to
  optimization. They are not confidence limits.
* The sampling tab also includes two additional formulation studies as
  diagnostics. The original exchange experiment uses eight groups in
  five publications. Its pooled scores balance studies, then groups
  within each study, then samples. The current tab scores one group at
  a time. Empirical estimates use the comparator for the 3D display only.
* Holding the sum of both renal exit coefficients constant leaves parent
  plasma unchanged. The slider partitions renal parent loss into excretion
  of unchanged parent and conversion into conjugate. Only C, D, E and F
  have renal fractions fitted on the **other** publications. Changing
  groups clears a sampling adjustment. The registry tab applies one
  fraction across all twelve conditions. It uses reported percentages
  and displays available amount-based conversions separately.
* Periodic mass starts with the new event plus drug remaining in the body,
  without earlier exits. The denominator for recovery is one event.
  Circulating concentrations are ng/mL. State amounts are mg, with
  conjugate expressed as parent equivalents. The chart shows recovered
  parent as % of the event. Errors in recovery are percentage points.

## Reproducibility

[Generator](exposure_validation.py) · [Browser engine](../../src/human_worldmodel/studio3d/assets/hwm_exposure_validation.js)
· [Cross-runtime checks](../../tests/test_exposure_validation.py)

The compact file stores observations, fitted factors and empirical-bank
estimates. The browser propagates the 31 states, evaluates the correction,
recalculates all estimates affected by the controls and reports residuals.
There is no runtime model download. Browser/Python agreement checks software
consistency. Replaying one observation under multiple settings adds no new
clinical evidence.

```sh
python -m tools.evidence.exposure_validation
python -m pytest -q tests/test_exposure_validation.py tests/test_exposure_exchange.py
python -m pytest -q tests/test_pages_demo.py::test_locked_formulation_sampling_and_recovery_reviews_are_separate_from_the_day
```

Alejandro, Elias, Babaeva and König (2026), [Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677)
v0.6.0, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The [adaptations](EXPOSURE_CURATED.md#attribution-and-files) include a
31-state mass model, group-level inputs, and derived trajectories and
comparisons under that license. The repository contains neither
participant records nor copies of the original figures.
