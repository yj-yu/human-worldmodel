# From one meal to a 55-segment pulsatile network

[Body](https://yj-yu.github.io/human-worldmodel/?lang=en#world/meal-flow) · [Comparison](https://yj-yu.github.io/human-worldmodel/?lang=en#world/meal-flow/study) · [Korean walkthrough](../../docs/157-meal-flow.md) · [Meal study](MEAL_FLOW.md) · [Exercise allocation](LEG_FLOW.md) · [Renal coupling](KIDNEY_LINK.md)

The current scenario supplies the heart rate, stroke volume, exercise recruitment and clock. We apply a response from an independently fitted model of group means to a **copy** of this circulation. The regular scenario, reference, exports, personal calibration and time series retain their original estimates. The model estimates flow through the superior mesenteric artery (SMA). This variable alone cannot identify how much glucose was absorbed, how much blood was filtered by the kidneys or what was excreted.

## The intervention

For the selected event we estimate energy from the recorded nutrients. Available carbohydrate and protein count as 4 kcal/g, fat as 9 kcal/g. Missing macros and fibre are omitted. A stopped meal uses consumed quantities. The browser accepts one meal in [1, 3] MJ with zero through fifteen specified minutes of intake. Zero in the schedule means the existing [digestion model](../../src/human_worldmodel/studio3d/assets/hwm_dynamics.js)'s default eating profile. The comparison window ends 120 minutes from the end of a specified meal, or 120 minutes from start when duration is unknown. A move outside the window restores the baseline with a notice. **An estimate can remain elevated at that boundary.** This is a display limit, with no claim of instantaneous recovery. Future or overlapping meals do not add a second response to the selected one.

With a known duration we evaluate the trained response at the midpoints of the elapsed intake minutes and sum with uniform weights. With the default profile we use the same midpoint rule weighted by the fractions returned by `Dynamics.intakeRate`. Fractions yet to be consumed contribute zero. The fitted amplitude uses the selected **total** size throughout, including during intake. This is a planned intervention with known final size. A truly online forecast cannot assume a subsequent early stop is known. A study that specifies a bolus retains an impulse at its timestamp for evaluation. The displayed behavior with default intake and with simultaneous exercise has no independent human test.

## Solving for mean flows

Write H for baseline heart rate in beats/min, Q for baseline cardiac output in mL/min and F for the baseline mean flow at the origin of segment 34 (SMA). Denote the three predicted changes by h, q and f, converting q from L/min to mL/min. We prescribe the new inlet Q′ = Q + q, the new pulse rate H′ = H + h and the new stroke volume Q′ / H′. The target for segment 34 is F′ = F + f. Other arterial territories must share the remaining Q′ − F′. The exercise shunts stay in place. Their post-meal flow fraction is free to change.

**Unchanged renal loads.** At fixed unit inlet the rest of the linear DC network as seen from one terminal has a source pressure and a series resistance. Let s and d be the fractions received by the terminal with its original load R and with 2R. Then w = s/d − 1 is R divided by the sum of R and the series resistance. For target fraction u = F′ / Q′, the new load is R times 1 + (s/u − 1)/w. Re-solve the entire tree with this load, keeping the two renal terminal loads unchanged.

**Unchanged renal flows.** We target three branch flows simultaneously at segments 34, 36 (left kidney) and 38 (right kidney). Use three unit-inlet perturbations relative to the reference solution, each doubling just one terminal load. The differences satisfy the homogeneous interior equations including both iliac shunts. Solve a three-by-three linear system for the combination that supplies the three required fractional changes. Combine the corresponding distal pressures, divide by target flows to recover the three loads and re-solve. This is a counterfactual boundary condition. It does not simulate the renal autoregulatory response. The observation of little right renal flow change after an 800 kcal meal in [Muller et al.](https://doi.org/10.1159/000200952) motivates examining this sensitivity. It cannot establish that either kidney would hold its exact starting flow.

The [arterial solver](../../src/human_worldmodel/studio3d/assets/hwm_pulse_wave.js) receives the changed loads, HR and stroke. Terminal resistance is split at the original characteristic impedance, capped at the total to keep the residual resistance nonnegative. Compliance is unchanged. The 32 harmonics plus mean term supply local pressure changes and flow in mL/s, including reverse instantaneous flow where the equations give it. The 3D view marks the selected artery in gold, with a propagating white timing marker. Emphasized diameters aid visibility. Atlas surface widths, tissue colors and the moving marker do not measure local dilation, perfusion or movement of food particles.

## Independent equation check

[Replay](meal_flow_link.cjs) exports the recruited base resistances, topology, shunt conductances and predictions. [Verification](meal_flow_link.py) refits the kinetic response from the development inputs with NumPy, builds a 56-node incidence matrix and grounds the unchanged loads. It removes each constrained load and prescribes its flow as a sink. Solving directly gives nodal pressures, the removed resistances by Ohm's law and all 55 flows. The browser's fitted outlet resistances are comparison outputs only.

We crossed three wave speeds (0.75, 1, 1.25), four recruitment states, four inlet flows (2.6, 5.04, 10 and 18 L/min), three meals (1 MJ, 448 kcal and 3 MJ), three intake times (bolus, 5 and 15 min), six times from the end of intake (1, 15, 30, 60, 90 and 120 min), two response functions and two renal assumptions. Some combinations deliberately stress the software beyond the human comparisons.

| Largest absolute discrepancy across 10,368 solutions | Value |
| --- | ---: |
| Browser vs direct branch flow, mL/min | 8.76 × 10⁻⁷ |
| Load multiplier | 5.90 × 10⁻¹⁰ |
| Sum of six regional cuts vs output, mL/min | 1.82 × 10⁻¹¹ |
| Constrained flow vs target, mL/min | 5.01 × 10⁻¹² |

This verifies numerical agreement. [External group errors](MEAL_FLOW.md) are much larger. An additional [test](../../tests/world_meal_flow.cjs) covers shared feeding, the pressure and flow components of all harmonics, the locked comparison summaries, a stopped meal, repeated meals, changes of activity and the unchanged baseline path. The browser reports each total to whole mL/min, using a rounded remainder for the displayed balance.

```sh
python -m tools.evidence.meal_flow --check
python -m tools.evidence.meal_flow_assets --check
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.meal_flow_link
node tests/world_meal_flow.cjs
python -m pytest -q tests/test_meal_flow.py tests/test_meal_heart.py tests/test_kidney_link.py
```
