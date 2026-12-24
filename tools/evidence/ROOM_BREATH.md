# What changes when the person moves through the apartment?

[Open the route](https://yj-yu.github.io/human-worldmodel/#world/air-trace) · [Korean guide](../../docs/68-home.md#들이마신-공기-속-초미세먼지) · [Sensor data and source credits](ROOM_AIR.md)

In this **simulated** 30-minute morning the moving person breathes air containing **7.84 µg** of outdoor-origin PM₂.₅. Sampling the same airflow into the lungs at a point near the window gives **13.69 µg**. Holding the window closed throughout the original route gives **5.54 µg**. The order and magnitudes depend on the assumed apartment, activities and weather. No part of this calculation estimates retained lung mass, uptake into blood or risk.

## Reproduce the comparison

Run `node tools/evidence/room_breath.cjs` from the repository root. `node tests/home_room_flow.cjs` checks the linear product, reset, elapsed clock, CSV and one-room agreement. Neither command reads a saved diary.

The demo starts at 08:00, opens the sash fully, cycles at 100 W for 10 minutes and rests on the sofa for 20 minutes. It uses the public synthetic character, 71.92 kg, and a constant 32.64 µg/m³ outdoor boundary from the [mean of 25 Seoul station readings for 7 December 2021, 08:00](ROOM_AIR.md#outdoor-examples-in-seoul). The indoor field starts at a uniform 8.87324 µg/m³, the app's default prior. The outdoor series only drives the subsequent evolution. No indoor observations or personal measurements are available here.

The 199.92 m³ mesh has 1,920 control volumes, a distributed background exchange of 0.5/h with 84% penetration, unattenuated extra window supply for 3/h total, surface removal of 0.21/h and no cleaner in this example. Simplified projected flows, upwind transport and an assumed diffusivity approximate mixing. Walls restrict the fluxes. Furniture, thermal plumes and indoor sources are omitted. A changed window reuses the body trace and initial state. Air quality does not alter exercise effort or breathing.

## A time-matched comparison

For a completed minute, use the body model's two endpoint ventilation rates in L/min. At each numerical substep of duration 1/N minutes, let C and V be the initial concentration (µg/m³) and ventilation. Let ΔC and ΔV be the substep changes. The integral with linear interpolation of each variable is

```text
mass increment in µg = [C (V + ΔV/2) + ΔC (V/2 + ΔV/3)] / (1000 N)
```

The ΔC ΔV term matters when the two quantities change together. Each cell has its own running integral. For the **route**, accumulate increments at the occupied cell for each minute. Differencing two cumulative readings at different positions would count a change in history. The map and white line show independent **fixed** samplers using exactly the same ventilation, without removing particles. Their volume-weighted mean in the CSV differs from a **single room**, which solves the separate well-mixed equation analytically. All respiratory counters start at zero at the beginning of the preview, including when the day is already under way.

The occupied cell uses the action midpoint and an approximate breathing zone from the body support position, or the crossing of each accumulated minute of walking. A displayed transition need not occupy its own biological minute. The orange point describes the preceding minute. For this route the last cycling minute accounts for 40.29 L and 0.480 µg, the first rest minute for 30.88 L and 0.612 µg. Mean concentrations at the sampled cells rise from 11.90 to 19.82 µg/m³. Total air volume at 08:30 is 556.60 L.

## Does the ordering survive nearby positions?

For each simulated minute, allow the route sample to move to any cell sharing an open face with the original cell, or stay put. Sum per-minute minima and maxima, even if their sequence would require impossible movements. Keep the window sampler in a single cell for the entire route, enumerating the same neighbourhood around its selected cell (target x = −0.965, y = 1.53, z = −2.876 m). Repeat with the incoming stream below or above the outgoing stream. All entries after the inlet are µg at 30 minutes. These deterministic bounds describe **location choices** for this one case. They have no probability interpretation.

| Diffusivity (m²/s) | Inlet | Route | Route bounds | Fixed window | Fixed bounds | Closed route |
| ---: | :--- | ---: | :--- | ---: | :--- | ---: |
| 0.004 | Lower | 7.6883 | 7.4728–8.0577 | 15.2060 | 12.5519–17.3418 | 5.5357 |
| 0.004 | Upper | 8.0613 | 7.7666–8.3222 | 17.2921 | 14.2957–17.9255 | 5.5357 |
| 0.012 | Lower | 7.8433 | 7.6305–8.0667 | 13.6927 | 11.9412–15.7992 | 5.5355 |
| 0.012 | Upper | 7.8977 | 7.6545–8.1408 | 15.5856 | 13.1976–17.0989 | 5.5355 |
| 0.036 | Lower | 8.0883 | 7.9298–8.2524 | 11.9742 | 11.1069–13.2533 | 5.5354 |
| 0.036 | Upper | 8.0732 | 7.9124–8.2412 | 13.0527 | 11.6919–14.9076 | 5.5354 |

Even the largest perturbed route total is below the lowest perturbed window total for this input. Fixed-location discrepancies are larger than changes among the route totals. The well-mixed comparison yields 9.0695 µg across settings because that equation has no position or inlet direction. Cleaner outdoor air, changed exercise timing, another room layout or indoor production could give different rankings. Experiments with colocated, time-synchronised indoor, outdoor and wearable sensors would be needed to test predictive accuracy.

## Time-integration error on the same mesh

Run `python tools/evidence/room_breath.py` with Node and the Python `biomechanics` extra. The script uses no saved sessions or network connections. It rebuilds the concentration operator from the face list, geometry, steady volumetric flows and removal terms. For this particular 30-minute replay the outdoor boundary and air settings are constant. Python applies the sparse matrix exponential to the augmented state

```text
C′ = B C + b,  1′ = 0,  I′ = C,  J′ = I,  I(0) = J(0) = 0.
```

Over a unit minute, the left moment L = ΔJ − I(start) equals the integral of (1 − u) C(start + u). The right moment R = ΔI − L integrates u C(start + u). Multiplying these moments by the two endpoint ventilation rates and dividing the sum by 1,000 gives the reference mass for each cell. A manufactured linear ramp and exponential decay exercise both moments. A separate forward solution uses Simpson integration of the within-step product and reproduces the browser's route totals to 10⁻¹⁰ µg.

Each error below is the maximum absolute difference from the exponential solution across all **30 minute endpoints**. Concentration and fixed totals include all **1,920 cells**. Route errors use the same assumed breathing positions. The last two columns halve and quarter the browser step in Python, leaving spatial resolution fixed.

| Diffusivity | Inlet | Steps/min | PM₂.₅ (µg/m³) | Fixed (µg) | Route (µg) | Half step (µg) | Quarter step (µg) |
| ---: | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0.004 | Lower | 25 | 0.34674 | 0.01598 | 0.000982 | 0.000490 | 0.000245 |
| 0.004 | Upper | 25 | 0.30602 | 0.01632 | 0.002022 | 0.001011 | 0.000505 |
| 0.012 | Lower | 37 | 0.11392 | 0.00744 | 0.000579 | 0.000289 | 0.000144 |
| 0.012 | Upper | 37 | 0.11393 | 0.00796 | 0.000673 | 0.000336 | 0.000168 |
| 0.036 | Lower | 75 | 0.01869 | 0.00243 | 0.000235 | 0.000118 | 0.000059 |
| 0.036 | Upper | 75 | 0.01980 | 0.00252 | 0.000251 | 0.000125 | 0.000063 |

The route error nearly halves with each halving of the step, consistent with first-order time integration. In the default case the 30-minute total is 7.84297 µg in the reference and 7.84330 µg in the browser. The largest fixed-point error in this sweep exceeds the display increment of 0.01 µg. Interpret the displayed decimals as a way of comparing simulations. Temporal agreement cannot bound errors due to mesh spacing, flux assumptions, breathing location or missing indoor sources.

## Does the breathing coordinate matter?

The route totals above use one **support-based** breathing zone for each minute. This baseline is still the location of the CO₂ source. Two further samplers follow a point at (0, −0.038, −0.140) m in the rendered head frame. They use the same pose as the apartment animation at the midpoint of the biological minute, including the non-linear action timeline. Walking uses the exact crossing of a minute of accumulated travel. A momentary animation is a proxy for that minute. It does not reconstruct continuous breathing or movement.

- **Face cell** uses the single volume containing the posed point. Crossing a face can change the result discontinuously.
- **Blended face** interpolates from up to eight cells. Within each half-cell, tensor weights blend its corners. At a shared corner, centre-distance weights are normalised over incident cells reachable through open faces at that corner. A wall keeps its two sides separate. At a doorway, air can reach the other side around the jamb. Outer boundaries extend the end cell value. Interpolation smooths a spatial approximation without increasing physical resolution.

All three samplers use the same air field and ventilation. The respiratory mass is passive. For each alternative, subtract the two fixed integrals at the **current** location before adding that minute's contribution. The numerical check applies the chosen stencil to matrix-exponential increments and compares every endpoint with the JavaScript result. It shares the chosen poses and face geometry. Tests also transform the sampling point with the full mesh's head matrix, compare all 1,920 centres, probe each of 5,112 open faces and check partitions separately.

| Diffusivity | Inlet | Support (µg) | Face cell (µg) | Blended face (µg) | Larger of the two max face time errors (µg) |
| ---: | :--- | ---: | ---: | ---: | ---: |
| 0.004 | Lower | 7.6883 | 7.6883 | 7.6234 | 0.000992 |
| 0.004 | Upper | 8.0613 | 8.0613 | 8.0285 | 0.002022 |
| 0.012 | Lower | 7.8433 | 7.8433 | 7.7681 | 0.000596 |
| 0.012 | Upper | 7.8977 | 7.8977 | 7.8419 | 0.000673 |
| 0.036 | Lower | 8.0883 | 8.0883 | 8.0300 | 0.000236 |
| 0.036 | Upper | 8.0732 | 8.0732 | 8.0257 | 0.000253 |

With the current seated posture the two positions happen to lie in the same cells at all 30 midpoints. The coordinates still differ. In the default replay, changing from face cell to blended face shifts the 30-minute total by about 0.0752 µg. The sampling convention has a larger effect here than reducing the numerical time step. This comparison cannot identify which convention better estimates real exposure.
