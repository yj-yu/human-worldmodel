# Plasma, renal transport and a separate specimen experiment

[Interactive replay](https://yj-yu.github.io/human-worldmodel/?lang=en#world/exposure/routes) · [Korean guide](../../docs/165-drug-recovery.md) · [Generator](exposure_routes.py) · [Numerical audit](exposure_route_display.json)

This is an offline reanalysis of group means in seven adult studies of
empagliflozin. Nineteen groups support 95 combinations of group and
estimator. Multiple estimators on one group share observations. The
replay offers no treatment recommendation, prediction for an individual,
or validation for an unstudied compound.

## Which values have measurements?

* The [recovery audit](EXPOSURE_RECOVERY.md#sources-and-exclusions)
  supplies six 24 h groups. Use the fifth event in Brand and Friedrich
  and the first event elsewhere. Earlier excretion remains in the ledger
  and is subtracted from the amount for the current interval. Start time
  means just after placing the current amount in the first oral stage.
* The [independent endpoint protocol](EXPOSURE_ROUTE.md) adds eight renal
  groups observed for 96 h and five secondary groups shown through 24 h.
  Time-matched plasma checks here end at 24 h. Recovery denotes unchanged
  parent as a percentage of **one** historical event. Total radioactivity,
  glucose, urine concentration and cumulative parent are different outcomes.
* See the [PMDA and FDA checks](EXPOSURE_ROUTE.md#audit-of-timings-means-and-sample-counts).
  Japanese plasma counts are 8 per group and recovery counts 7/7/8/6.
  Do not pair individual observations across mean curves. The references
  in the viewer use reported or curated arithmetic summaries where
  available. The registry sensitivity uses separate geometric means.
* Diamonds denote inputs. The last input sets the right edge of the
  reconstruction window, including in the other panel. All methods see
  1, 2 and 6 h plasma. Only the indicated joint updates see cumulative
  urine at 4 or 12 h. Earlier points omitted from fitting are still
  retrospective. End totals include any earlier measured portion.
  Compare the incremental loss too. A 4–24 h increment overlaps the
  plasma input window through 6 h.
* The largest late plasma error is chosen by absolute difference in
  ng/mL among times strictly after the last input. The plotted cursor
  rounds source times to the nearest displayed minute. The readout and
  route CSV evaluate at exact study times. Select early zoom for a
  continuous ln(1 + hours) axis or turn it off to compare linear slopes.

## What changes in the circuit?

The [regional flow model](EXPOSURE_REGIONAL.md) propagates mass across
24 states. The [route split](EXPOSURE_PARTITION.md) changes effective
renal clearance while holding systemic clearance, availability and
exchange fixed on each prior path. The bounded entry update then
conditions that family on early observations. It scales only states
downstream of portal entry. Compute oral stock and unabsorbed loss with
the complementary weights. The aggregated renal flux at each instant
is a weighted sum of **path-specific** products of rate and stock.

    dK/dt = delivery − venous return − urinary loss
    dU/dt = urinary loss
    recovery(t) = 100 × [U(t) − U(0)] / event_mg

K and U are amounts in mg. Rates are in mg/h. A change of kidney stock
can have either sign. The other elimination rate includes first pass.
The 18 ledger columns group together duplicate labels for first pass and
one extra exchange store. Study-level clearance summaries and fitted
infinite area are repeated on every CSV row. Neither describes an
instantaneous flow. The mean of a product need not equal the product of
means. Plasma, unbound and whole blood concentrations share an assumed
red-cell partition and unbound fraction. Different choices of slow storage
site can produce identical blood curves. Tissue distribution remains
underidentified.

The opening contrast uses the proportional comparison from the
[leave-one-study-out audit](EXPOSURE_RATE.md). Among six impaired groups
the linked → proportional mean absolute recovery error was 3.136 → 1.193
percentage points. The corresponding results within Macha and Sarashina
were 5.029 → 0.914 and **1.243 → 1.471**. The free exponent was the
predeclared primary fit, with pooled error 1.509. Both publications were
known before this revision. The screen shows examples of both directions,
with no adoption as a general clinical rule. The 5–95% bounds concern
latent trajectories under the assumed model and integration settings.

## Collection below the kidneys

A second clock starts with drug-free fluid in transit and a drug-free
40 mL bladder residual even at the fifth event. Use a fixed delay or the
exact one-minute update of [two well-mixed pools](SPECIMEN.md) for
piecewise constant input. Uniform carrier flow through each pool sets
its volume to flow × half the chosen mean delay. Zero delay gives
immediate transfer. Each collection removes the same fraction of mass and
volume and leaves 40 mL. Manual events can be undone. Changing settings
replays from the start. For every displayed minute the code checks

    U(t) − U(0) = in transit + in bladder + removed
    carrier flow × elapsed minutes = bladder mL − 40 + collected mL

The specimen CSV contains hypothetical minute values only. It reports
source concentration in the last minute and bladder concentration after
any removal. The concentration of that removal is calculated before
emptying. The two concentrations agree immediately after a perfectly
mixed draw. The model assumes steady incoming water at the bladder.
The anatomy shows a combined tracer on both sides. Neither the color in a
kidney nor the animation measures local tissue uptake or ureter velocity.
No bladder value feeds back into the clinical comparisons.

## Numerical checks

The generator verifies each trajectory against its archived plasma
error, endpoint, clearance and area. It saves stocks and rates rounded
to 10⁻⁷ of their units. Cubic splines on an irregular grid preserve
turning points more accurately than forcing a zero slope at each
sampled extremum. Apply a monotone Hermite bound to cumulative losses,
using renal loss as the derivative of urinary mass. Enforce nonnegativity
and restore total stock after subtracting sinks. The added early samples
are 0.01, 0.02, 0.03, 0.04 and 0.07 h in model time.

[Direct calculation](exposure_route_display.py) reconstructs the input
posterior, computes fresh one-minute transition matrices and advances
all paths through the whole interval. It does not read any saved
trajectory values to construct its reference. The JavaScript engine
evaluates the same 326,975 minute positions, including both endpoints.
Every position has equal weight here, so longer curves count more.
The trial metrics above weight studies separately.

| Absolute difference from direct propagation | Mean | Maximum |
|---|---:|---:|
| Venous plasma, ng/mL | 0.000388 | 0.034323 |
| Recovery, percentage points | 0.00000554 | 0.000156 |
| Renal excretion rate, mg/h | 0.000000584 | 0.0000847 |
| Kidney storage rate, mg/h | 0.000000095 | 0.0000837 |
| Retained mass, mg | 0.0000170 | 0.000413 |

For comparison, monotone Hermite interpolation of all fields on the
coarser grid gave 0.00695 ng/mL mean and 0.7843 maximum plasma error.
The largest final difference occurs at 17 min in the Friedrich 4 h
urine update. The reference gives 223.4801 and the display 223.4458
ng/mL. These are **numerical** errors. In the opening example the
24 h plasma difference from the measured mean is 10.34 ng/mL.

## Reproduce

Use Python with the project dependencies, NumPy, SciPy, PyMuPDF and
Node. The last two checks can run offline with the committed data.

```sh
python -m tools.evidence.exposure_recovery_inputs /tmp/recovery --fetch
python -m tools.evidence.exposure_route_inputs /tmp/route --fetch --registries
python -W error -m tools.evidence.exposure_routes /tmp/route /tmp/recovery --check
python -W error -m tools.evidence.exposure_route_display --out /tmp/display.json
python -m pytest -q tests/test_exposure_routes.py tests/test_pages_demo.py -k 'exposure_routes or drug_distribution'
```

The curated group series are adapted from Jennesse Alejandro, Michelle
Elias, Mariia Babaeva and Matthias König (2026),
[Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677),
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
See [pinned revision and attribution](EXPOSURE_CURATED.md#attribution-and-files).
Converted and selected group observations in the data asset and exports
retain that license. The circulation and reconstruction code are independent.
The anatomical surfaces are derived from BodyParts3D, DBCLS, CC BY 4.0.
