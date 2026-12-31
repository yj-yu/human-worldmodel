# Kidney flow at 1% of the branch count

[Plan committed before solving](https://github.com/yj-yu/human-worldmodel/blob/d5c2d7de8b560bde1400d07d75d59968c55d3e02/tools/evidence/KIDNEY_FLOW_PLAN.md) · [All 66 conditions](kidney_flow_results.json) · [Independent pressure check](kidney_nodal.py) · [Human stress comparison](KIDNEY_STRESS.md)

The browser retains **16,384 of 1,624,206** hydraulic elements in one reconstructed kidney. Keeping the conductance of the hidden paths recovers inflow. Keeping a second number per junction also recovers the dispersion of terminal flow. This matters because the global filtration formula admits a local interpretation that can exceed available supply at many terminals.

## Inputs, changes and credit

The tree and supplied operating conditions come from **Yousef Javanmardi, [KidneyFlowModel v1.0.0](https://doi.org/10.5281/zenodo.23279552)**, [source tag and files](https://github.com/yousefjavanmardi/KidneyFlowModel/tree/1f365ab29d97859990215c000b24bfef38b87af7), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We release the reduced numerical data and display coordinates under the same license. We reordered branches, collapsed downstream networks, quantized parameters, subsampled terminal positions and implemented independent solvers and a supply audit. There is no endorsement by the authors.

- [Rahmani et al.](https://doi.org/10.1038/s44303-025-00090-2) describe the ex vivo phase-contrast imaging behind the human vascular map.
- [Javanmardi et al.](https://doi.org/10.64898/2025.12.30.696985) describe the image-informed synthetic reconstruction in a preprint. We used its public software release, including **modeled** terminal connections. One cannot infer which individual tiny vessel was imaged from the visualization.
- Column four of Elements supplies length. Vessel numbers use one-based source row IDs. The tree has 340 generations and 813,926 terminal elements. Only the root node has one outgoing edge. Every other nonterminal bifurcates or has more children, so Strahler order one agrees with the leaves.

## What is conserved

A vessel with resistance R and distal conductance G conducts `G / (1 + R G)` from its inlet to a common downstream pressure. Each hidden terminal j under a retained junction has flow `qⱼ = aⱼ h` at local driving head h. The coefficients stay fixed when only a retained vessel is changed. For a junction store `g = Σ aⱼ`, the number of its hidden terminals and `s = Σ (aⱼ / g)²`. That group then contributes `h g` to hidden flow and `(h g)² s` to the sum of squares. Children that remain explicit are handled separately. Apply this at every junction, including branches that retain some daughters but lose others.

For N terminals the population coefficient of variation (CV) is `sqrt(N Σ qⱼ² / (Σ qⱼ)² − 1)`. Assigning the group total equally would set s to the lower bound 1/n for a group with n terminals. It underestimates the true CV here by **31.2–36.1%**. Retaining only the parallel terminal loads in discarded branches overestimates inflow by **65.3–114.9%**.

We used the diameter-dependent viscosity and boundary settings of release 1.0.0. [The equation implementation](kidney_flow.py) uses lengths and radii in µm converted to m, 0.001 Pa s base viscosity, outlet pressure 50 mmHg and a series load of 5000 mmHg min/mL per terminal. Computed pressures use the same inlet and reporting conversion of 133.322 Pa/mmHg. The release's rounded resistance conversion is 8 × 10⁹ Pa s/m³ per mmHg min/mL. Using 133.322 × 6 × 10⁷ instead throughout changes baseline flow from 644.7355 to 644.7512 mL/min.

## Full solution compared with the JavaScript shipped to the viewer

At inlet pressures 85, 115 and 135 mmHg, we solved the unchanged tree and 21 single-vessel perturbations per pressure. For each of source IDs 1, 3, 2, 5, 195, 219304 and 45287, the radius was multiplied by 0.30, 0.60 and 1.30 in separate trials. The IDs follow the fixed ranks by number of downstream terminals. Recalculate viscosity at the modified diameter. All prespecified numerical criteria passed.

| Metric over 66 comparisons | Maximum error | Limit |
|---|---:|---:|
| Total flow, relative | 3.23 × 10⁻⁸ | 0.001 |
| Aggregate filtration, relative | 2.90 × 10⁻⁸ | 0.001 |
| Terminal CV, relative | 1.77 × 10⁻⁸ | 0.001 |
| Retained flow difference / inflow | 3.40 × 10⁻⁸ | 0.00001 |
| Retained junction pressure, mmHg | 4.85 × 10⁻⁶ | 0.01 |
| Full reference nodal imbalance / inflow | 2.03 × 10⁻¹⁶ | 10⁻⁸ |

The independent sparse solver joined by original node ID and applied terminal loads as conductances to ground in SI units. The maximum pressure difference across **all** junctions at the 115 mmHg baseline was 1.58 × 10⁻⁸ mmHg. Its inlet estimate was 644.73549853 mL/min. The global expression is affine in inflow, so agreement for filtration adds little independent evidence.

### A geometric sensitivity

At baseline the highest-flow tenth of terminals receives 59.04% of flow. The lowest tenth receives a fraction of only 1.08 × 10⁻¹⁰ of the total. Each tail contains 81,392 terminals. Very small flows in this synthetic branching model are numerical predictions far below any physiological resolution.

For 780,996 vessels the supplied length is below 99.9% of the distance between its endpoints. Replacing **all** lengths with that distance gives the following changes. We make no assumption about the cause or which representation better reflects path lengths.

| Length convention | Inflow (mL/min) | Filtration (mL/min) | Terminal CV | Highest tenth share |
|---|---:|---:|---:|---:|
| Source | 644.74 | 49.92 | 1.927 | 59.04% |
| Endpoint distance | 418.25 | 34.35 | 2.598 | 75.34% |

This 35.13% difference in flow is much larger than the effect of numerical rounding. A line drawn from one endpoint to another cannot silently replace the hydraulic length.

## Can an aggregate formula be read locally?

The release's summed filtration expression can be decomposed under identical loads as `f(q) = 0.06875 q + 0.000006875` per terminal in mL/min. The positive intercept implies f exceeds blood supply for q below about **7.38 nL/min**. With uniform hematocrit 45%, f exceeds incoming plasma below about **14.29 nL/min**. This test is about that particular decomposition. A whole-organ total alone does not require a unique allocation.

| Inlet | Flow | Affine filtration | f above blood | Blood cap sum | f above plasma | Plasma cap sum |
|---|---:|---:|---:|---:|---:|---:|
| 85 | 347.17 | 29.46 | 322,992 | 27.49 | 354,469 | 27.31 |
| 115 | 644.74 | 49.92 | 297,599 | 48.09 | 324,695 | 47.94 |
| 135 | 843.12 | 63.56 | 288,034 | 61.79 | 313,541 | 61.64 |

Inlet in mmHg. Totals in mL/min. Counts are out of 813,926 model terminals. Capping sums the smaller of f and local supply. At 115 mmHg the aggregate is 7.74% of inflow, yet **36.56% of terminals** would filter more than their entire inflow under that allocation. The blood and plasma caps reduce the total by 1.83 and 1.98 mL/min. At 35% and 50% hematocrit the plasma counts are 316,830 and 329,529. The independent sparse solver found the same two primary counts.

Across all trials, the largest excess occurred at 85 mmHg with vessel 3 scaled to 30%. Blood excess was 2.39 mL/min across 398,151 terminals. Plasma excess was 2.64 mL/min across 441,085. Aggregate ratios were below both limits in every trial. The caps test feasibility only. Even filtering all incoming plasma would leave an implausible efferent stream. A validated model would need pressure-dependent filtration, oncotic changes, red-cell partitioning and regulation.

### Browser precision and payload

[The payload](kidney_payload.py) uses 425,984 bytes for the hydraulic reduction, 1,164,620 for the optional supply calculation and 1,817,934 for rendering, before transport encoding. Of 16,384 simulated junctions, 16,084 have hidden outlets. The display includes 43,136 extra connected paths and every eighth terminal by source ID (101,741 points). Neither is used for hydraulic resistance.

The supply calculation was added after the primary plan. For groups larger than one, store outlet conductances on a log₂ grid with 65,536 bins between 2⁻²⁴ and 2⁻¹². Smaller conductances always produce a local exceedance in the operating range, so only their sum and count are needed. Apply the excess formula at both edges of each bin using prefix sums. The displayed midpoint is approximate. The two edges bracket binning at fixed head, excluding other sources of error. For both supply limits in all 66 trials the full counts and excesses fell inside those intervals. The widest count interval spanned 13 terminals. Maximum absolute midpoint excess error was below 0.00000008 mL/min.

These are deterministic tests on one geometry. They establish numerical fidelity to a chosen network. The [MRI comparison](KIDNEY_STRESS.md) illustrates why geometry and pressure alone cannot predict a person's kidney response. No clinical thresholds, urinary glucose values or predictions of treatment effects follow from this simulation.

## Reproduce

Use Python 3.12, NumPy 2.5.5, SciPy 1.18.1, Node 24 and pytest. Place the input files outside the checkout. No upstream script is executed. From the repository root run the following.

```sh
folder=$(mktemp -d)
rev=1f365ab29d97859990215c000b24bfef38b87af7
for f in Nodes.txt Elements.txt
do
  curl -fSL "https://raw.githubusercontent.com/yousefjavanmardi/KidneyFlowModel/$rev/$f" -o "$folder/$f"
done
python -m tools.evidence.kidney_payload "$folder" --check
python -m tools.evidence.kidney_bench "$folder" --check
python -m pytest -q tests/test_kidney_flow.py
```

SHA-256 digests are pinned in [the plan](KIDNEY_FLOW_PLAN.md) and verified before parsing. To regenerate, omit `--check` for the payload and replace it with `--write` for the benchmark.
