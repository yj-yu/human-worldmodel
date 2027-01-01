# Reading two plasma curves on one anatomical clock

[Open the comparison](https://yj-yu.github.io/human-worldmodel/?lang=en#world/exposure/paired) · [한국어 설명](../../docs/166-paired-plasma.md) · [Integration](EXPOSURE_INTEGRATION.md) · [Reconstruction](exposure_paired.py) · [Display checks](exposure_paired.json) · [Minute audit](exposure_clock.json)

The selected drug in the simulation is empagliflozin. Each partner selects
a real historical group comparison. The concentration of the partner is
unobserved here. This tool estimates a later *group mean* from earlier
measurements in **both** arms. It cannot predict what will happen when a
person takes the pair or when an unknown compound is added.

## Source windows

| Partner | Trial | Empagliflozin event | Recorded counts alone / together | L | Later common draws |
|---|---|---|---:|---:|---|
| [Gemfibrozil](https://pubmed.ncbi.nlm.nih.gov/24491572/) | [NCT01301742](https://clinicaltrials.gov/study/NCT01301742) | 25 mg fed | 18 / 18 | 23 h | 36, 47 h |
| [Rifampicin once](https://pubmed.ncbi.nlm.nih.gov/24491572/) | [NCT01634100](https://clinicaltrials.gov/study/NCT01634100) | 10 mg fasted | 18 / 18 | 24 h | 36, 48 h |
| [Probenecid](https://pubmed.ncbi.nlm.nih.gov/24491572/) | [NCT01634100](https://clinicaltrials.gov/study/NCT01634100) | 10 mg fasted | 18 / 16 | 24 h | 36, 48 h |
| [Verapamil](https://pubmed.ncbi.nlm.nih.gov/23497760/) | [NCT01276301](https://clinicaltrials.gov/study/NCT01276301) | 25 mg fasted | 16 / 16 | 24 h | 36, 48 h |

Counts are from the curated arms. No assumption of a common individual
sample, independence or complete pairs follows. The two control plots of
NCT01634100 were read separately. The [source checks](exposure_tail_test.py)
preserve their small differences. A single rifampicin exposure cannot
test long-term induction. The verapamil registry peak has a unit caveat.
Use the [registry](EXPOSURE_TRANSFER.md) only for the dimensionless AUC
ratio. Use plasma means and time units from the digitized study profiles.
Do not infer unavailable 71 or 72 h comparators.

Input is always 1, 2 and 6 h. Switch between original and wider priors
or add 12 h, L or both with the wider prior. The model-to-model comparison
is descriptive. Prior and schedules were already assessed in these papers.
The symbol at any draw is independent of the moving cursor.

* `input` marks observations that condition the entire curve, including
  earlier times. `prior` denotes earlier omitted observations, influenced
  by later input. `future` denotes a measurement beyond the last input.
* Form R(t) = mean with partner / mean alone. Restrict observed ratios to
  common positive draws. The modeled ratio starts at the first such time.
  This differs from a within-person ratio and from a geometric mean AUC
  ratio. The area summary and the known late means never enter the update.
* The comparison line holds the **last supplied** ratio constant. The late
  score for each line is exp(mean |log R_est − log R_obs|) over the two
  common draws after 24 h. The largest miss button ranks absolute differences
  in ratio units. The readout also reports the signed percentage error.
  On log scales, ratio error equals numerator error minus denominator error.

## Case checks

| Partner | Observed ratio at the two draws | Original through 6 h | Wide with L only added | Wide with 12 and L | Held at L |
|---|---:|---:|---:|---:|---:|
| Gemfibrozil | 3.01, 3.00 | 0.84, 0.83 | 2.46, 2.41 | 2.42, 2.36 | 2.28 |
| Rifampicin once | 1.00, 0.96 | 1.35, 1.26 | 0.98, 1.02 | 0.84, 0.73 | 0.99 |
| Probenecid | 2.72, 2.18 | 1.50, 1.52 | 2.13, 2.16 | 2.12, 2.15 | 2.06 |
| Verapamil | 0.85, 1.00 | 1.07, 1.09 | 0.98, 1.01 | 0.96, 0.97 | 1.00 |

At 36 h with gemfibrozil, 15.51 vs 15.06 ng/mL with the partner looks
close. But the model gives 6.41 vs 5.01 alone. The ratio is 19.6% too
low. At 36 h with rifampicin, adding 12 h lowers the error on the
coexposed mean (3.39 → 2.89, observed 2.34), yet worsens the ratio. The
control is still too high (3.45 → 3.44, also observed 2.34). Errors
that cancel in a ratio need separate scrutiny. In the four comparisons
the geometric error factor with both added samples is 1.180, compared
with 1.146 holding the last observed ratio. Changing control readings
changes this ordering. See [numerical sensitivity](EXPOSURE_INTEGRATION.md).

## Physical and display checks

* The prior conserves mass across 24 states. Two million integration paths
  would be unwieldy in a web page. For each arm and input panel select
  1,024 equal-probability strata at their midpoints on the posterior CDF.
  A path may be selected more than once. Carry its conditional mean portal
  fraction into the physical propagator. With one event and linear flow,
  post-entry states are linear in that probability.
* Match the **full simulated** plasma and cumulative urinary mass at
  1, 2, 6, 12, 23, 24, 34, 36, 47 and 48 h. No measured later values
  or urine endpoints enter compression. Scale each column by its target,
  include a unit column, and find a minimum-norm adjustment to uniform
  weights. Remove negative support and solve again if necessary. Stop on
  an unsupported target or excessive mismatch. The maximum relative
  discrepancy before serialization was 7.54 × 10⁻¹⁰. Checking against
  the pooled plasma estimates in the browser gives agreement to within
  0.000022 ng/mL at the late draws.
* Double the strata and shift the within-stratum phase from 0.5 to 0.2718.
  Largest changes on the stored clocks were 0.000483 mg in venous blood,
  0.00192 mg in liver, 0.00422 mg in muscle and 0.000065 mg in cumulative
  unchanged drug in urine. This check compares two approximations.
* Propagate physical amounts at 69 or 70 time points and store rounded
  values at 10⁻⁷ mg or mg/h. Reuse [slope and conservation rules](EXPOSURE_ROUTES.md).
  [Audit](exposure_clock.py) the actual JavaScript interpolator against
  a direct exp(Q/60) calculation on the *same* mixture. Across 114,640
  arm-minutes including time zero, the largest differences were 0.01097
  ng/mL in plasma (verapamil control at minute 27), 0.000034 mg in urinary
  recovery and 0.000268 in a ratio (gemfibrozil at minute 1,566).
  The audit verifies the numerical display, independently of clinical accuracy.

Blood cell partition, free drug, organ concentrations and elimination
routes are illustrative. Blood alone cannot identify their accuracy.
The [regional counterexample](EXPOSURE_REGIONAL.md) preserves the plasma
curve while changing where a slow store appears. No dose, safety,
efficacy or individual treatment inference follows.

## Reproduce

Use the versions in [integration](EXPOSURE_INTEGRATION.md) and Node.js
for the browser check. These commands are CPU intensive. The minute
audit reads the installed JS data, so compare any new asset first.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python -m tools.evidence.exposure_paired --out /tmp/display.json --asset /tmp/pairs.js
cmp /tmp/pairs.js src/human_worldmodel/studio3d/assets/hwm_exposure_paired_data.js
python -m tools.evidence.exposure_clock --out /tmp/clock.json
python -m pytest -q tests/test_exposure_paired.py
```

Group profiles, trial labels, source times and the CSV adapt numerical
observations curated by Jennesse Alejandro, Michelle Elias, Mariia Babaeva
and Matthias König (2026), [Zenodo](https://doi.org/10.5281/zenodo.18480677),
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The adapted numerical data retain that license. The [file inventory](EXPOSURE_CURATED.md#attribution-and-files)
links originals and explains unit conversions. Changes include common
clock selection, derived ratios, conditional estimates and residuals.
No patient records or source artwork are included.
