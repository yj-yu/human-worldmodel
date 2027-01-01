# Updating a distribution of conservative circulations

[Anatomical model](EXPOSURE_REGIONAL.md) · [Development](exposure_circuits.json) ·
[Retrospective results](exposure_reweight.json) · [Next test](EXPOSURE_CIRCUITS_PLAN.md)

## Why the change

A single reference simulation missed all 22 late study means low.
The [prior filter](EXPOSURE_FILTER.md) can adjust total plasma by
learning shape weights and integrating a continuous log gain. Scaling
organ amounts by that gain would create or destroy parent mass. Here
a different clearance, capacity and absorption hypothesis generates
each entire trajectory. We condition their **probabilities**. Every
path represents the same oral mass and the same number of intact events.
Published summaries and the earlier replay motivated the design.
This page reports a retrospective comparison, not a new test.

## Fit

Use the same 200 aggregate observations as the earlier filter. Fit
each of the five protocols to the variable-area circulation. Optimize
log AUC∞ per mg, ka, transit, common tissue capacity factor, slow
capacity and PS. Use the same mixture of squared log and peak-normalized
errors (48% and 52%), equalize the constituent curves and add a soft
log-parameter penalty. Three starting points. Preserve the explicit
local hepatic and renal paths. F = 0.75 fasted, scaled by 0.84015 for
the fed assumption. The oral recovery share scales with F. This
convention and the fitted anatomical assumptions are unverified.

| Profile | Points | Area per mg | Peak per mg | Time (h) |
|---|---:|---:|---:|---:|
| Japanese fasted | 63 | 111.70 | 11.92 | 1.82 |
| Chinese fasted | 19 | 131.15 | 16.47 | 1.32 |
| Chinese fed | 19 | 96.90 | 9.26 | 1.82 |
| Mexican glucose drink | 19 | 174.56 | 16.86 | 3.33 |
| Mexican meal and drink | 80 | 136.84 | 11.50 | 4.15 |

Concentrations in ng/mL, areas in ng h/mL. The protocol labels are
study identifiers. They are not physiological classes or evidence
of an ancestry effect. Regimen, assay and meal composition can differ.

For each relevant protocol, draw quadrature nodes of four independent
log perturbations with mean zero. Let u be exposure gain (SD of log
0.21), v overall speed (0.12), a input speed (0.18), b transit speed
(0.29). Replace area by u times area, ka by va times ka and transit
by vb times transit. Divide both capacity factors by uv and PS by u.
Keep physical volumes, blood ratio and reference perfusion unchanged.
Reconstruct exact local clearances and portal entry from the fixed
fractional anchors and new area. This changes peak and timing as well
as magnitude. Reject physically impossible constructions.

Three Gaussian nodes per coordinate give 243 fasted and 162 fed paths.
Use the product weights divided by protocol count. Given a prefix of
plasma means at 1, 2 and 4 h, add independent Gaussian log likelihoods
on log concentration with SDs 0.18, 0.115 and 0.09. Normalize, then
average concentrations and physical state amounts. For the alternative
tissue map exchange the matched bed labels and relocate the store. The
weights are identical for the two assignments. Quantiles describe the
weighted *curves*, without an added measurement noise term. No person
or clinical outcome distribution is identified.

## Three-study replay

Use the same [three prior trials](EXPOSURE_FORWARD.md), sample windows,
denominators and study weights. The scale comparisons below include
geometric rescaling with all inputs and proportional rescaling using
the last observed value. The compact support uses the five baseline
shapes with the exposure axis only, retaining protocol reweighting.

| Samples | Subsequent means | Prior | Geometric | Last | Compact | Full | Inside 5–95% |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 h | 28 | 9.76% | 19.70% | 19.70% | 10.57% | 10.30% | 28 |
| 1, 2 h | 22 | 7.61% | 16.68% | 12.13% | 3.88% | 2.59% | 22 |
| 1, 2, 4 h | 14 | 5.19% | 10.78% | 3.59% | 2.89% | 2.53% | 10 |

The one-observation update worsens the average. With two observations
the normalized error is lower than the earlier empirical filter's
2.92%, but the absolute error **increases** from 7.79 to 8.75 ng/mL.
Changing to five quadrature nodes per dimension gives 2.49% and 7.38
ng/mL. That sensitivity is large relative to the differences between
models. Retain three nodes for the next test. At four hours the ranges
already miss four of fourteen late values. Do not interpret them as
calibrated 90% intervals.

| Study | Prior → two samples | Forecast at 24 h | Observed | Predicted adipose mass A / B (mg) |
|---|---:|---:|---:|---:|
| PMC8089085 | 4.53 → 3.37% | 32.89 | 47.09 | 0.177 / 1.733 |
| PMC13171293 | 5.52 → 2.26% | 10.13 | 10.42 | 0.069 / 0.534 |
| PMC10432875 | 12.76 → 2.12% | 27.48 | 28.18 | 0.192 / 1.849 |

In the repeated studies five 25 mg events contribute, including the
earlier eliminated amounts in the ledger. The fed study has one 10 mg
event. The paired tissue results are examples of structural ambiguity.
The largest late miss in the first study remains about 30% at 24 h.
On additional curves the compact alternative is better for PMC10377562.
Neither response direction nor individual benefit follows from these data.

## Reproduce locally

Prepare the development directory as in [the first filter](EXPOSURE_FILTER.md).
Run from repository root. Use NumPy, SciPy and PyMuPDF. The second
command needs only the checked-in aggregate inputs.

```sh
python -m tools.evidence.exposure_circuits /path/to/sources --out /tmp/circuits.json
python -m tools.evidence.exposure_reweight --out /tmp/reweight.json
python -m pytest -q tests/test_exposure_reweight.py
```
