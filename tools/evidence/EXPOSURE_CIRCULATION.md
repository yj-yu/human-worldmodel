# A 31-state drug circulation model in the browser

[Live circulation](https://yj-yu.github.io/human-worldmodel/?lang=en#world/exposure/circulation) ·
[한국어 실험 안내](../../docs/169-drug-circulation.md) ·
[Compiler](exposure_circulation.py) · [Rate archive](exposure_circulation.json) ·
[Solver](../../src/human_worldmodel/studio3d/assets/hwm_exposure_circulation.js) ·
[Tests](../../tests/test_exposure_circulation.py) ·
[Comparison](EXPOSURE_EXTERNAL.md) · [Time dependence](EXPOSURE_TRANSIENT.md)

These computations describe historical mean profiles of empagliflozin
and allow exploratory changes in model assumptions. They do not identify
compartment sizes, inhibition constants, clinical responses or treatment
options for a person. No changes are fed back into the day simulator.

## From SBML to a positive flow network

The [same pinned release](EXPOSURE_EXTERNAL_PLAN.md) supplies parameters
for six impaired renal groups and four pairs of oral events. Preserve
different meal conditions, weights and the two separate readings of a
common control. This gives 14 settings including repeated controls.
In these fixed settings, the drug equations are linear in amounts.
Urinary glucose responds downstream and has no return edge to parent
or conjugate. The oral tablet is the only nonzero initial state.
Intravenous and repeated administration are outside this calculation.

Evaluate the reaction rates for one mmol separately in each of 30 parent
and glucuronide states, then for the equivalent mg in the residual
tablet. Multiply by the respective columns of the stoichiometric matrix
and account for dissolution leaving the tablet. Verify zero input,
superposition on two additional mixtures, nonnegative off-diagonal
entries, and row sums of zero. The result is a common set of 42 directed
transfers with 14 vectors of coefficients per minute. The browser uses
mg of **parent equivalents** throughout, including the conjugated
material. Conjugation adds molecular mass, so this is not a gravimetric
assay of the conjugate.

The 31 states are the residual input, lumen and five intestinal transit
states, parent and conjugate in nine plasma spaces each, lung tissue,
two other tissue pools, parent and conjugate collected in urine and
parent in feces. The nine plasma spaces are gut, portal, liver, hepatic
vein, kidney, arterial, venous, lung and remainder. The slowly exchanging
remainder has no named anatomical location. A liver or kidney **plasma**
readout is not a tissue concentration. The mass display sums across
spaces, and renal or hepatic conversion rates are flows in mg equivalents
per hour. Do not add an instantaneous rate to a cumulative amount.

For a row of amounts y, use y′ = y A, where A has the off-diagonal
transfer rates and negative row exit rates on the diagonal. With
r = max exit rate and B = I + A/r, propagate using

    T(d) = exp(−r d) Σ (r d)ʲ Bʲ / j!
    y(t+d) = y(t) T(d).

Scale down d by powers of two until r d ≤ 1. Sum up to 20 terms beyond
identity, normalize rows, and square and normalize back. This shares
the [regional solver's positive kernel](../../src/human_worldmodel/studio3d/assets/hwm_exposure_flow.js)
but uses a different graph and initial conditions. Under transient
inhibition, interpolate between complete stochastic matrices at the
two surrounding activity values on 32 equal subintervals using
the clock midpoint. This retains positivity at each step. A check
of positivity does not guarantee convergence, so we also compare
against a separately integrated trajectory.

Use 3 s intervals in the first 2 h for time-dependent activity and
12 s for fixed activity, then 30 s until the display endpoint.
Keep the first 2 h every 12 s, then minute samples. Linear interpolation
between stored amounts preserves totals. Static trials have 47 or
48 h common paired data, or 96 h recovery. For the single rifampicin
pair continue with a 4 min step to 240 h solely for the trapezoid area
and to include the 72 h registry clock in the sampled peak calculation.

## What changes under a slider

* Changing the apparent inhibition constant changes the time-dependent
  liver conversion term via K/(K+I(t)). Changing a fixed factor scales
  only this term. The [ceiling](EXPOSURE_TRANSIENT.md) applies only at
  unchanged input, other loss and distribution rates.
* The input speed multiplier scales tablet dissolution and both outgoing
  lumen rates. Entry fraction divides the latter sum between absorption
  and intestinal transit. This parameter alone does not equal absolute
  bioavailability of unchanged systemic parent.
* Deep capacity changes the reverse rate at fixed forward transfer.
  The urinary rate factor changes the kidney plasma → urine parent rate.
  This is a sensitivity of one effective coefficient. It neither infers
  a change in filtration nor alters the kidney conjugation path.
* All transfer controls are exploratory. The study dose and data are
  fixed. The 23/24 h adjustment, last-ratio carry, and HWM group
  estimates in the score tables are separate comparators. None
  modifies the network, even if a late comparison looks better.

## Instantaneous transfers

Open **Follow incoming and outgoing drug** and select a plasma space
or follow a 3D label. For each arrow i → j the displayed rate in
parent-equivalent mg/h is 60 yᵢ Aᵢⱼ. The hepatic term uses the activity
at the selected time. The net rate is the sum of inflows minus the
sum of outflows using unrounded values. Each vascular transfer appears
in both spaces with opposite signs. Glucuronidation leaves the parent
and enters the conjugate at equal rates expressed in parent equivalents.
Throughput can exceed the administered mass over an hour due to
recirculation. A molecule-level path or an anatomical blood flow
measurement cannot be recovered from this display.

The site buttons follow adjacent plasma spaces, including the hepatic
vein, lung and remaining circulation. They leave the anatomical focus
unchanged. Select a 3D label again to follow it. On the **Sites** plot
the highlighted curve follows the 3D site, and the selected model,
original release and control switches operate on the anatomical view
and this plot. Error metrics always use the selected model. Observed
points, the displayed model and the alternative 23/24 h adjustments
can be exported at group sampling times. The 96 h recovery columns
are group summaries repeated on each row. The separate **42 transfers**
CSV captures the active 3D condition at the cursor, including between
draws. Each row gives the origin and destination, instantaneous
transfer rate and both amounts. Count each amount once per state,
even when multiple edges share that endpoint.

## Verification

The Python calculation checks all 236 published-model sample times
(including initial conditions, urine clocks and two unmatched later
draws) with an independent matrix exponential. Maximum discrepancies
were below 0.0000003 ng/mL venous plasma and 10⁻⁸ percentage points of
parent recovered. The browser checks the 234 comparable times, 162
observation rows in the 10 comparison files, and the mass balance
with combined changes to five parameters. The two extra unpaired
samples, 71 h with gemfibrozil and 72 h with probenecid, are excluded
from the ratios. The 96 h urinary observation for Japanese mild
impairment remains in the recovery fields even though the plasma
series ends at 72 h.

On the duplicate integration against [the tighter CVODE
archive](exposure_transient_profiles.json), maximum errors across
retained times through 48 h were below 0.00025 ng/mL across available
vascular sites, 0.00000018 mg equivalents/h for four rates, 0.0000037 mg
equivalents for nine grouped amounts and 0.002 ng·h/mL for area to 240 h.
These are numerical differences on the tested settings. Clinical
residuals are much larger. The checks also change the last measured
value and require the clinical score to change while the independent
prediction stays fixed.

```sh
python -m tools.evidence.exposure_circulation --check
python -m pytest -q tests/test_exposure_circulation.py
# Optional source replay with libroadrunner 2.12.0
python -m tools.evidence.exposure_circulation --model-dir /tmp/emp-ref --fetch --check
```

Adapted rate arrays, aggregate observations, and derived model output
from Jennesse Alejandro, Michelle Elias, Mariia Babaeva and Matthias
König (2026), [Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677)
are [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
See the [inhibition analysis](EXPOSURE_TRANSIENT.md) for the external
[Mori et al.](https://doi.org/10.1002/cpt.1695) probe measurements,
and [the curated data description](EXPOSURE_CURATED.md) for provenance.
