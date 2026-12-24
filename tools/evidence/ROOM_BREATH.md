# What changes when the person moves through the apartment?

[Open the route](https://yj-yu.github.io/human-worldmodel/#world/air-trace) · [Korean guide](../../docs/68-home.md#들이마신-공기-속-초미세먼지) · [Sensor data and source credits](ROOM_AIR.md)

In this **simulated** 30-minute morning the moving person breathes air containing **7.84 µg** of outdoor-origin PM₂.₅. Sampling the same airflow into the lungs at a point near the window gives **13.69 µg**. Holding the window closed throughout the original route gives **5.54 µg**. The order and magnitudes depend on the assumed apartment, activities and weather. No part of this calculation estimates retained lung mass, uptake into blood or risk.

## Reproduce the comparison

Run `node tools/evidence/room_breath.cjs` from the repository root. `node tests/home_room_flow.cjs` checks the cubic integrand, interrupted steps, reset, elapsed clock, CSV and one-room agreement. Neither command reads a saved diary.

The demo starts at 08:00, opens the sash fully, cycles at 100 W for 10 minutes and rests on the sofa for 20 minutes. It uses the public synthetic character, 71.92 kg, and a constant 32.64 µg/m³ outdoor boundary from the [mean of 25 Seoul station readings for 7 December 2021, 08:00](ROOM_AIR.md#outdoor-examples-in-seoul). The indoor field starts at a uniform 8.87324 µg/m³, the app's default prior. The outdoor series only drives the subsequent evolution. No indoor observations or personal measurements are available here.

The 199.92 m³ mesh has 1,920 control volumes, a distributed background exchange of 0.5/h with 84% penetration, unattenuated extra window supply for 3/h total, surface removal of 0.21/h and no cleaner in this example. Simplified projected flows, upwind transport and an assumed diffusivity approximate mixing. Walls restrict the fluxes. Furniture, thermal plumes and indoor sources are omitted. A changed window reuses the body trace and initial state. Air quality does not alter exercise effort or breathing.

## A time-matched comparison

Use the body model's two endpoint ventilation rates in L/min. Each minute is divided into N equal steps. For both scalars the browser evaluates the flux at the start, predicts an endpoint with one forward step, then takes the mean of the initial and predicted-end slopes (Heun's method). Outward weights sum to at most 0.94 per stage. Mass accounting uses those same two evaluations.

Let u run from zero to one during a step. Write C for initial concentration (µg/m³), B for the predicted change, D for the corrected change minus B, V for initial ventilation and ΔV for its change. The quadratic interpolant C + Bu + Du² has the initial slope, ends at the corrected concentration and stays nonnegative. Integrate it against the linear rate V + uΔV.

```text
mass increment (µg) =
   [C (V + ΔV/2) + B (V/2 + ΔV/3) + D (V/3 + ΔV/4)] / (1000 N)
```

Each cell has its own running integral. For the **route**, accumulate increments at the occupied cell for each minute. Differencing two cumulative readings at different positions would count a change in history. The map and white line show independent **fixed** samplers using exactly the same ventilation, without removing particles. Their volume-weighted mean in the CSV differs from a **single room**, which solves the separate well-mixed equation analytically. All respiratory counters start at zero at the beginning of the preview, including when the day is already under way.

The occupied cell uses the action midpoint and an approximate breathing zone from the body support position, or the crossing of each accumulated minute of walking. A displayed transition need not occupy its own biological minute. The orange point describes the preceding minute. For this route the last cycling minute accounts for 40.29 L and 0.479 µg, the first rest minute for 30.88 L and 0.612 µg. Mean concentrations at the sampled cells rise from 11.90 to 19.83 µg/m³. Total air volume at 08:30 is 556.60 L.

## Does the ordering survive nearby positions?

For each simulated minute, allow the route sample to move to any cell sharing an open face with the original cell, or stay put. Sum per-minute minima and maxima, even if their sequence would require impossible movements. Keep the window sampler in a single cell for the entire route, enumerating the same neighbourhood around its selected cell (target x = −0.965, y = 1.53, z = −2.876 m). Repeat with the incoming stream below or above the outgoing stream. All entries after the inlet are µg at 30 minutes. These deterministic bounds describe **location choices** for this one case. They have no probability interpretation.

| Diffusivity (m²/s) | Inlet | Route | Route bounds | Fixed window | Fixed bounds | Closed route |
| ---: | :--- | ---: | :--- | ---: | :--- | ---: |
| 0.004 | Lower | 7.6873 | 7.4719–8.0569 | 15.1948 | 12.5420–17.3338 | 5.5353 |
| 0.004 | Upper | 8.0592 | 7.7645–8.3204 | 17.2831 | 14.2850–17.9184 | 5.5353 |
| 0.012 | Lower | 7.8430 | 7.6303–8.0662 | 13.6866 | 11.9356–15.7938 | 5.5353 |
| 0.012 | Upper | 7.8974 | 7.6543–8.1404 | 15.5799 | 13.1917–17.0941 | 5.5353 |
| 0.036 | Lower | 8.0881 | 7.9296–8.2521 | 11.9720 | 11.1047–13.2511 | 5.5353 |
| 0.036 | Upper | 8.0730 | 7.9123–8.2409 | 13.0505 | 11.6897–14.9055 | 5.5353 |

Even the largest perturbed route total is below the lowest perturbed window total for this input. Fixed-location discrepancies are larger than changes among the route totals. The well-mixed comparison yields 9.0695 µg across settings because that equation has no position or inlet direction. Cleaner outdoor air, changed exercise timing, another room layout or indoor production could give different rankings. Experiments with colocated, time-synchronised indoor, outdoor and wearable sensors would be needed to test predictive accuracy.

## Time-integration error on the same mesh

Run `python tools/evidence/room_breath.py` with Node and the Python `biomechanics` extra. The script uses no saved sessions or network connections. It rebuilds the concentration operator from the face list, geometry, steady volumetric flows and removal terms. For this particular 30-minute replay the outdoor boundary and air settings are constant. Python applies the sparse matrix exponential to the augmented state

```text
C′ = B C + b,  1′ = 0,  I′ = C,  J′ = I,  I(0) = J(0) = 0.
```

Over a unit minute, the left moment L = ΔJ − I(start) equals the integral of (1 − u) C(start + u). The right moment R = ΔI − L integrates u C(start + u). Multiplying these moments by the two endpoint ventilation rates and dividing the sum by 1,000 gives the reference mass for each cell. A manufactured linear ramp and exponential decay exercise both moments. An independent Heun implementation in Python uses Simpson integration of the within-step product and reproduces the browser's route totals to 10⁻¹⁰ µg.

For CO₂ the emission rate changes linearly during each minute, and the emitting cell can move at each boundary. Python augments the concentration vector with local time and a constant. This integrates the two endpoints of the rate ramp without reusing the browser's numerical steps.

Each error below is the maximum absolute difference from the exponential solution across all **30 minute endpoints**. Concentration and fixed totals include all **1,920 cells**. Route errors use the same assumed breathing positions. The last two columns halve and quarter the browser step in Python, leaving spatial resolution fixed.

| Diffusivity | Inlet | Steps/min | CO₂ (ppm) | PM₂.₅ (µg/m³) | Fixed (µg) | Euler route (µg) | Heun route (µg) | Half step (µg) | Quarter step (µg) |
| ---: | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0.004 | Lower | 25 | 0.56075 | 0.012051 | 0.0015413 | 0.0009822 | 0.000002233 | 0.000000560 | 0.000000140 |
| 0.004 | Upper | 25 | 0.56061 | 0.009504 | 0.0017313 | 0.0020215 | 0.000005328 | 0.000001329 | 0.000000332 |
| 0.012 | Lower | 37 | 0.03893 | 0.002654 | 0.0006433 | 0.0005790 | 0.000001885 | 0.000000472 | 0.000000118 |
| 0.012 | Upper | 37 | 0.03878 | 0.002549 | 0.0007119 | 0.0006725 | 0.000001287 | 0.000000322 | 0.000000081 |
| 0.036 | Lower | 75 | 0.00278 | 0.000237 | 0.0001354 | 0.0002351 | 0.000000794 | 0.000000199 | 0.000000050 |
| 0.036 | Upper | 75 | 0.00280 | 0.000245 | 0.0001479 | 0.0002510 | 0.000000787 | 0.000000197 | 0.000000049 |

The previous Euler result is recomputed on the **same postures** with the same step count. The maximum route error falls by a factor of 296 to 522 across these six settings, at two flux evaluations per step. Halving the step now reduces that error to about one quarter, consistent with second-order time integration. The largest error in a single minute increment is 0.00000132 µg. The default 30-minute total is 7.84297497 µg in the reference and 7.84297550 µg in the browser. These digits compare calculations. Temporal agreement cannot bound errors due to mesh spacing, flux assumptions, breathing location or missing indoor sources.

## Does the breathing coordinate matter?

The route totals above use one **support-based** breathing zone for each minute. This baseline is still the location of the CO₂ source. Two further samplers follow a point at (0, −0.038, −0.140) m in the rendered head frame. They use the same pose as the apartment animation at the midpoint of the biological minute, including the non-linear action timeline. Walking uses the exact crossing of a minute of accumulated travel. A momentary animation is a proxy for that minute. It does not reconstruct continuous breathing or movement.

- **Face cell** uses the single volume containing the posed point. Crossing a face can change the result discontinuously.
- **Blended face** interpolates from up to eight cells. Within each half-cell, tensor weights blend its corners. At a shared corner, centre-distance weights are normalised over incident cells reachable through open faces at that corner. A wall keeps its two sides separate. At a doorway, air can reach the other side around the jamb. Outer boundaries extend the end cell value. Interpolation smooths a spatial approximation without increasing physical resolution.

All three samplers use the same air field and ventilation. The respiratory mass is passive. For each alternative, subtract the two fixed integrals at the **current** location before adding that minute's contribution. The numerical check applies the chosen stencil to matrix-exponential increments and compares every endpoint with the JavaScript result. It shares the chosen poses and face geometry. Tests also transform the sampling point with the full mesh's head matrix, compare all 1,920 centres, probe each of 5,112 open faces and check partitions separately.

| Diffusivity | Inlet | Support (µg) | Face cell (µg) | Blended face (µg) | Larger of the two max face time errors (µg) |
| ---: | :--- | ---: | ---: | ---: | ---: |
| 0.004 | Lower | 7.6873 | 7.6873 | 7.6226 | 0.000002233 |
| 0.004 | Upper | 8.0592 | 8.0592 | 8.0266 | 0.000005328 |
| 0.012 | Lower | 7.8430 | 7.8430 | 7.7678 | 0.000001885 |
| 0.012 | Upper | 7.8974 | 7.8974 | 7.8417 | 0.000001287 |
| 0.036 | Lower | 8.0881 | 8.0881 | 8.0298 | 0.000000794 |
| 0.036 | Upper | 8.0730 | 8.0730 | 8.0255 | 0.000000787 |

With the current seated posture the two positions happen to lie in the same cells at all 30 midpoints. The coordinates still differ. In the default replay, changing from face cell to blended face shifts the 30-minute total by about 0.0751 µg. The sampling convention has a larger effect here than reducing the numerical time step. This comparison cannot identify which convention better estimates real exposure.
