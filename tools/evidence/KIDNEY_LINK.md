# Which other flows change when one renal load changes?

[Protocol frozen before joint replay](https://github.com/yj-yu/human-worldmodel/blob/b9a383551eea8fffc897e90d72a1c91eaf8652bc/tools/evidence/KIDNEY_LINK_PLAN.md) · [176 settings and 8 illustrations](kidney_link_results.json) · [Organ model and credit](KIDNEY_FLOW.md) · [Exercise transfer limitations](LEG_FLOW.md)

The two systems put different constraints on flow. The organ test fixes inlet and downstream pressure. The 55-branch arterial system specifies total cardiac output. Keeping the other organ flows fixed while changing one renal flow violates the second constraint. We tested a fixed-output connection, including high-demand states that cannot be displayed safely within the organ experiment's chosen domain.

## Example at 5.04 L/min

Connect the reconstructed kidney to branch 36, the left renal artery. Halve the diameter of **internal segment 3**. This increases equivalent renal resistance by 33.18%. Proportional transfer of this change to the systemic terminal load gives the following cycle means.

| Region | Original (mL/min) | Altered | Difference |
|---|---:|---:|---:|
| Head and neck | 871.83 | 900.69 | +28.87 |
| Arms | 513.57 | 530.58 | +17.01 |
| Trunk | 1,669.34 | 1,725.22 | +55.88 |
| Both kidneys | 1,322.61 | 1,198.53 | −124.08 |
| Pelvis | 188.03 | 194.36 | +6.33 |
| Legs | 474.63 | 490.61 | +15.98 |
| **Cardiac output** | **5,040** | **5,040** | **0** |

The left flow changes from 661.55 to 515.21 mL/min and the right flow from 661.06 to 683.32. These two are already counted in the renal row. Holding the original driving pressure and the other flows fixed would leave a shortfall of **164.81 mL/min**. The matched organ inlet goes from 116.70 to 119.17 mmHg relative to an outlet at 50. These organ pressures do not estimate the person's blood pressure. This illustration was reserved separately from the grid below.

## How to join two effective models

Use the original terminal resistance R and its change factor r = Q₀(115) / Q₁(115), with organ totals taken at the same pressure difference. Multiply only R by r. The renal artery's own series resistance remains. The initial regional fractions are unchanged at r = 1. Use the same reconstructed geometry on either side in separate trials. We have no matched left and right reconstructions in the same person.

At a fixed source flow, replacing everything upstream of a single resistance with its Thévenin equivalent gives

```text
a = q(1)/q(2) − 1 = R/(R + R_th)
q(r) = q(1) / [1 + a (r − 1)]
u(r) = u(1) + [u(2) − u(1)] [q(1) − q(r)] / [q(1) − q(2)]
p₁ = 50 + 65 q(r) / Q₁(115)
```

Here q is the connected renal flow, u any other cut through the linear resistive network, and p₁ the organ inlet required to match q. Two systemic solutions suffice across all positive load ratios for a given state and side. The browser recomputes those two when recruitment or side changes. Neither pressure origin is substituted into the other model. The inverse mapping uses steady linearity at any one fixed set of diameters and viscosities.

For a structural sensitivity check, add `60 × 65 [1/Q₁(115) − 1/Q₀(115)]` to R in mmHg s/mL instead. This also preserves the original split. All altered loads stayed positive but the two choices moved the target renal flow apart by up to **35.89 mL/min** (10 L/min, left, segment 3 at 30%). No individual data distinguish the two. This is a sensitivity analysis, with no probability coverage attached.

## Independent calculation

We reconstructed the steady equations at 56 systemic nodes from the branch resistances, terminal loads and exercise conductances. The numerical reference solves the incidence matrix with a prescribed source flow and uses all 1,624,206 organ segments. The browser uses frequency-zero transmission through the arterial segments, the two-solve formula and 16,384 retained organ segments. Both sides share the same systemic segment values, recruitment settings, organ viscosity law and matching convention. This check can catch implementation errors. It cannot validate the shared choices.

| Check | Worst absolute difference | Threshold |
|---|---:|---:|
| Original and altered region and side flows, mL/min | 0.0000185 | 0.01 |
| Sensitivity flows, mL/min | 0.0000186 | 0.01 |
| Required inlet, mmHg | 0.00000076 | 0.01 |
| Six-region sum vs output, mL/min | 0.0000000134 | 0.00001 |
| In-range organ flow vs target, mL/min | 0.0000127 | 0.01 |

| Output (L/min) | Initial leg setting | Organ inlet range (mmHg) | Outside 85–135 |
|---:|---|---:|---:|
| 4 | Original loads | 102.72–106.46 | 0 / 44 |
| 5.04 | Original loads | 116.42–121.14 | 0 / 44 |
| 10 | 65.1456% | 100.23–101.91 | 0 / 44 |
| 18 | 65.1456% | 140.41–143.56 | 44 / 44 |

With other loads unchanged the opposite kidney gained flow in all 112 narrowing settings (0.00091 to 39.89 mL/min). The largest missed change on that side was at 5.04 L/min, left, segment 3 at 30%. The largest absolute imbalance from holding the pressure fixed was 391.79 mL/min at 18 L/min, in the group outside the display domain. The 85–135 range belongs to this demonstration. It has no diagnostic meaning.

These are passive redistributions with a prescribed source. The model has no active renal autoregulation, change in vessel tone in response to the perturbation, changes in cardiac output from the perturbation, or filtration feedback. Its mean flows cannot establish renal perfusion in exercise or a clinical response to stenosis. The [independent measurements in people](KIDNEY_STRESS.md) test different quantities. The sign consistency observed here follows from the circuit constraints.

## Replay

Use Python with NumPy, Node with DecompressionStream and the [two original tables](KIDNEY_FLOW.md). To run without the full tables, the test reuses 23 archived organ totals and reconstructs the systemic equations, then compares with a fresh browser solve. No patient information or individual daily events are required.

```sh
python -m tools.evidence.kidney_link path/to/tables --check
python -m pytest -q tests/test_kidney_link.py
```
