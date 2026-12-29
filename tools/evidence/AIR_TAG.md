# Following part of one tidal breath

The unit of account is a **millilitre of labelled air at the inlet of the illustrated trachea**. A numerical label marks a chosen interval of inspired volume. It affects no physiology. One cycle starts with no label anywhere. Rewinding starts that same experiment again.

## What is constrained

- [The day model](../../src/human_worldmodel/studio3d/assets/hwm_dynamics.js) supplies expired minute ventilation and breathing frequency for a chosen minute. Tidal volume in mL is 1,000 times L/min divided by breaths/min. [The chest](../../src/human_worldmodel/studio3d/assets/hwm_lung_model.js) and [gas balance](GAS_EXCHANGE.md) share the half-cosine excursion, with 41% of the cycle assigned to inspiration. Flow is the analytic time derivative, positive inward here. The two minutes in a comparison share the **phase**, so their elapsed seconds can differ.
- We use equal inward and outward volume excursions in this idealized tracer calculation. The separate dry gas budget distinguishes the two streams. We never identify a labelled air volume with O₂ transfer or with a CO₂ fraction. [The forced effort forecast](EXPIRATION.md) has a different time axis and supplies no part of this simulation.
- The atlas contributes [91 paths and 2,009 central segments](../atlas/AIRWAY.md). We reuse the frustum volumes from the route animation. Radii are estimates from the outer reference surface and extraction procedure. The tag uses the base atlas weights even when the visible mesh refines. Within each of five lobes, every terminal path gets the same share of that lobe's flow. Storage is held fixed during each cycle. The 3D display can expand by up to 3 L. The numerical volume is uncapped.
- The sum of the frusta is **132.309645 mL**. This is specific to the mesh. It leaves out the upper airway and the many small airways beyond the ends. Changing central storage to 50–150% is a sensitivity experiment. The illustrative pool beyond the ends defaults to 2,000 mL and can be varied from zero to 5,000 mL. Neither number estimates a person's anatomical dead space or functional residual capacity.

## Volume accounting

Let `w_i` be the proportion of all flow following path i. On segment e let `q_e` be the sum of its downstream path shares, and `U_e` its rest volume in mL. With storage multiplier k, the displacement needed to reach the end of path i, in **whole-breath mL**, is

```text
C_i = k Σ_{e on i} U_e / q_e
Σ_i w_i C_i = k Σ_e U_e
```

Every shared segment is counted exactly once. At k = 1 the 91 displacements run from 67.02 to 265.57 mL. Within a segment of linearly varying radius, the fraction of volume swept at axial fraction t is `t(a² + ar + r²) / (a² + ab + b²)`, where a and b are the radii and `r = a + t(b − a)`. The small moving dots use the inverse, including for very similar radii.

V is tidal volume. Tag the inspired interval [l,h) in volume coordinates. Its accumulated amount at displacement x is `G(x) = max(0, min(h, x) − l)`. Let `B = G(V)` and let R denote the unlabelled pool at the start of the cycle. All of the following terms are multiplied by the path's share and then summed.

The [interactive comparison](../../docs/124-tidal.md) supports two conventions. For a percentage interval use `l = V × start / 100`, `h = V × end / 100`. For a requested amount M in mL use `a = min(M,V)` and either `[0,a)` or `[V−a,V)`. Apply this independently at each minute. The CSV records both windows and flags M > V separately from the 3 L display limit. All return fractions divide by the amount actually marked in the corresponding breath.

During inspiration at displacement v, the central tube contains `G(v) − G(v − C_i)`, the store contains `G(v − C_i)` and no label has left at the inlet. Initial unlabelled contents of a tube flow into its store before the incoming label. The store receives its share of the full inspired volume.

At reversal each store has uniform labelled fraction `f_i = G(V − C_i) / (R + V)`. During expiration the store drains at this fraction. Let e be the cumulative expired equivalent volume and `v = V − e`. The three terms are

```text
central = max(0, G(v) − G(V − C_i)) + f_i min(C_i, e)
distal  = f_i (R + v)
out     = B − G(V − min(C_i, e)) + f_i max(0, e − C_i)
```

The sum must equal B. Some returned store air still occupies the conducting airways at the end of the breath. The amount that has left the store and the amount that has reached the tracheal inlet therefore differ.

A cross section x along a path sees the delayed indicator of the label window at v − x until store gas arrives from that end. During exhalation it sees the store fraction once e reaches `C_i − x`. At a merge we report a conditional flow-weighted average across paths passing the cross section. At zero flow this is a one-sided composition convention, with no implied transfer. The outer view samples each segment at its midpoint and quantizes the stroke brightness. Colored dots give a deterministic sample of the parcel fraction. Read values from the equations, never by counting rendered dots. The label follows the actual volume clock. The separate forced effort visualization still uses its 50-fold display slowdown.

## Checks and interpretation

`node tests/airway_tag.cjs` compares the closed form to explicit 1 mL parcel queues in a bifurcation with a shared parent, unequal daughter shares and unequal delays. It checks 36 combinations of tag windows, storage and pool volume, including a stroke shorter than one path. Another 7,035 states cover the full tree from 30 to 3,400 mL, including the instant of reversal, balances by lobe and the total. Time integration, access to the same station from either camera, tracer depth, mixed colors and preserving the day are checked separately. `python tools/atlas/airway_compare.py` compares central airway pixels between WebGL2 and software.

For a 500 mL breath, default storage and R = 2,000 mL, changing the marked part alone gives

| Tagged volume | Beyond the ends at peak | Returned at the inlet by the end | In the tree at the end | In stores at the end |
| --- | ---: | ---: | ---: | ---: |
| First 100 mL | 100.000 | 14.708 | 5.292 | 80.000 |
| Last 100 mL | 4.060 | 96.626 | 0.126 | 3.248 |

These differences are implications of plug transport and instantaneous mixing in the stores. There is no observation of an individual, diffusion, axial dispersion, upper airway, pendelluft, collateral ventilation, tissue exchange of the tag, or multi-breath carryover. The inhaled tag is an abstract computational label. No test gas or breathing maneuver is needed.

## Scientific context

- [Fowler, 1948](https://doi.org/10.1152/ajplegacy.1948.154.3.405) is a historical reference for respiratory dead space. We do not perform Fowler's measurement.
- [Verbanck and Paiva, 2011](https://doi.org/10.1002/cphy.c100018) review convection, diffusion, dispersion and geometry in gas transport. Only bulk convection and a terminal mixing assumption are represented here.
- [Robinson and colleagues, 2013](https://doi.org/10.1183/09031936.00069712) discuss measurement standards for single- and multiple-breath washout. No clinical washout index is computed. Numerical conservation cannot establish accuracy against a measured washout curve.

BodyParts3D 3.0 © The Database Center for Life Science, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified surfaces, routes, segment storage estimates and synthetic tracer display.
