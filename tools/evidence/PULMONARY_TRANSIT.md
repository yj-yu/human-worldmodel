# How long does a capillary volume take to pass through the lungs?

[Breathing model](../../docs/88-gas.md) · [Equations](../../src/human_worldmodel/studio3d/assets/hwm_gas_transit.js) · [Numerical audit](../../tests/world_gas.cjs)

## Reference observations

Bouwsema, Tedjasaputra and Stickland, 2017,
[Are there sex differences in the capillary blood volume and diffusing capacity response to exercise?](https://pmc.ncbi.nlm.nih.gov/articles/PMC5401957/).
The paper compared groups of 16 men and 16 women matched for height.
Cardiac output Q was estimated with impedance cardiography during
incremental cycling. In a separate protocol the authors estimated pulmonary
capillary blood volume Vc with the multiple inspired oxygen diffusing
capacity method. The group values below pertain to exercise stages.
They are neither simultaneous direct measurements of individual capillaries
nor reference intervals for a population.

We use the two complete groups, each with equal weight. The paired entries
are the two group means in the order used in Tables 1 and 2. The 30%, 50%,
70% and 90% stages use fractions of peak oxygen uptake. Threshold and
threshold +25 W stages are separate workloads and are omitted. The two
seven-person subsets in the paper overlap with the main sample and are
not counted again.

| Stage | Q in L/min | Vc in mL | Mean Q | Mean Vc | 0.06 × Vc / Q in s | Figure 5A in s |
|---|---:|---:|---:|---:|---:|---:|
| Rest | 7.1 / 7.2 | 89.3 / 76.0 | 7.15 | 82.65 | 0.694 | ≈0.77 / 0.66 |
| 30% | 10.6 / 11.4 | ≈101 / 77 | 11.00 | 89.0 | 0.485 | ≈0.59 / 0.41 |
| 50% | 13.8 / 14.2 | ≈109 / 88 | 14.00 | 98.5 | 0.422 | ≈0.49 / 0.37 |
| 70% | 16.9 / 17.0 | ≈124 / 103 | 16.95 | 113.5 | 0.402 | ≈0.45 / 0.35 |
| 90% | 20.1 / 19.7 | ≈137 / 114 | 19.90 | 125.5 | 0.378 | ≈0.42 / 0.34 |

**Reading the figures.** Q comes from Table 2 and resting Vc from Table 1.
We visually read exercise Vc to the nearest mL from the middle right panel
of Figure 1. In the 701 × 733 JPEG (zero-based coordinates from top left),
the 160, 120 and 80 mL ticks lie near y = 253.5, 324.3 and 395.0.
The four exercise marker centers for the two groups are near
(359, 400.5), (343, 381), (317.5, 355), (294.5, 334.5) in y pixels.
At 70% the nearby threshold markers overlap. The associated imprecision
can exceed a pixel. A 2 px perturbation changes Vc by about 1.13 mL,
or time by 0.006 s at 11 L/min. This sensitivity excludes sampling and
instrument errors. Figure 5A (upper right of the 700 × 822 JPEG)
uses 1.0 and 0.2 s near y = 35 and 197. Its time estimates were read
separately and were not fitted. The illustrated pooled ratios are within
0.022 s of the midpoints of these approximate time readings. Ratios of
group means need not equal the means of individual ratios. The figure and
tables come from the same study. This is a consistency check.

## Local experiment in the simulator

1. Take Q from the existing whole-body cardiac output at the chosen minute.
   The local flow slider scales Q without changing oxygen demand, heart
   rate, ventilation or the day's events. This is an isolated perturbation.
2. Interpolate Vc linearly between mean Q knots in the table. Hold Vc
   at the nearest endpoint when Q is outside 7.15–19.90 L/min. Warn at
   both ends. The optional volume multiplier applies **after** interpolation.
   Q itself is never clamped. The simulated resting flow can be considerably
   below the mean of the lowest stage.
3. Under steady equal systemic and pulmonary flow, 1 L/min is 1,000/60 mL/s.
   The time τ to move one Vc is 0.06 Vc/Q seconds. It is a mean turnover
   time. It cannot resolve the distribution of paths and does not give the
   speed of a specific erythrocyte. The red cell advances two illustrative
   spacings per τ, with a visible tag for one such interval. A micrometre
   scale describes the mesh only. The effect of recruitment on the number
   and arrangement of open vessels is not drawn.
4. For u mL/min O₂ entering blood and c mL/min CO₂ leaving it, the steady
   Fick differences required per dL are u/(10 Q) for arterial minus mixed
   venous O₂ and c/(10 Q) for mixed venous minus arterial CO₂. The direction
   is opposite for the two gases. Over s seconds, the ledger transfers
   1,000 Q s/60 mL of blood and u s/60 and c s/60 mL of dry gas. Pulse times
   s/60 counts equivalent heartbeats. All amounts concern the **whole bed**.
   They do not describe the concentration along one selected cell.
5. A gas mixture that cannot supply the requested exchange leaves gas
   results empty. Blood throughput can still be calculated. Feasible
   mouth gas volumes do not establish feasible oxygen delivery by blood.
   Extreme slider settings can imply impossible content differences.
   Neither blood content, hemoglobin, shunt, diffusion limitation nor
   saturation is estimated. The per-minute steady approximation can
   break down during rapid changes or changing body gas stores.

For examples of cardiac output, pulmonary oxygen consumption and
arteriovenous oxygen difference, see [Canada et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC10331991/)
and [De Cort et al.](https://pubmed.ncbi.nlm.nih.gov/1816384/).
The interpolation between group means is our descriptive choice. The
cycling study does not validate the virtual adult's flow, the use of
these means during walking, the cell's motion or a person's gas levels.

Run `node tests/world_gas.cjs` to verify the five comparisons, 599
positive flows, reciprocal time/flow behavior, beat, gas and volume
identities, the effect of each local setting, infeasible gas handling
and CSV totals. No participant records or article images are bundled.
