# Retaining the renal circulation in a browser

We want a visitor to vary inlet pressure or one vessel's caliber and see redistribution live in a human-scale kidney. Does retaining only about 1% of the vessels require losing the spatial variability of terminal perfusion? Is a single aggregate filtration number physically consistent at every outlet?

This is a computational replication, reduction and stress test on **one reconstructed organ**. We have read the upstream abstract and implementation, checked the files and inspected graph order, connectivity, radii, coordinates, lengths and descendant counts. We have not solved this network, measured the errors of a reduction or computed the supply checks. Record this protocol before doing so. This is a repository timestamp, with no external registration.

## Frozen inputs

Use Yousef Javanmardi's [KidneyFlowModel v1.0.0](https://doi.org/10.5281/zenodo.23279552), [source release](https://github.com/yousefjavanmardi/KidneyFlowModel/tree/1f365ab29d97859990215c000b24bfef38b87af7), CC BY 4.0. See the [preprint](https://doi.org/10.64898/2025.12.30.696985) on image-informed synthetic branching and [Rahmani et al.](https://doi.org/10.1038/s44303-025-00090-2) for human imaging. Use the model's processed tree, with synthetic extensions to terminal units. Coordinates and branch caliber in this tree do not constitute a complete set of measurements in a living kidney.

| File | SHA-256 |
|---|---|
| Nodes.txt | `560cd75ada300c85f4be9a8af90594bcb2e6b7b6caa0822b7d474241b69a05ae` |
| Elements.txt | `f378035789940dd1ef9a10951f1195b8341339fd33a05c954b9e0ea32e84d1ce` |

- Verify one rooted directed tree with 1,624,206 edges, 813,926 leaves and no non-root node of out-degree one. Each leaf is one model glomerulus. Use the file's 1-based row number as the vessel ID.
- Primary lengths come from column 4 of Elements in µm. In inspection 780,996 lengths were below 99.9% of their endpoint distance. As a sensitivity test only, recompute the complete reference tree with **every** length set to the 3D endpoint distance. Do not infer that one convention is truer from this comparison.

## Operating conditions

Reimplement the stationary pressure-driven equations independently. Use the release's diameter-dependent viscosity with base 0.001 Pa s, Poiseuille resistance with length and radius in m, fixed downstream 50 mmHg and terminal series load of 5000 mmHg min/mL. Match the source conversion factors, 133.322 Pa per mmHg for the inlet difference, 8 × 10⁹ Pa s/m³ per resistance unit, 6 × 10⁷ mL/min per m³/s. Report inlet and branch pressures on a common gauge scaled back using 133.322. Quantify the effect on total flow of using a mutually consistent conversion instead.

Use inlet 115 mmHg as supplied, plus 85 and 135 with the same downstream pressure. At each inlet solve the unchanged network and separately multiply **one** vessel's radius by 0.3, 0.6 or 1.3, recomputing viscosity too. Select the trunk and rows at zero-based ranks 1, 2, 15, 255, 4095 and 16383 of descending terminal count, ties by increasing vessel ID. This gives 66 distinct steady conditions. There is no autoregulation, wall motion, venous tree, glucose transport or time course in this experiment.

## Reduction and numerical target

Keep the 16,384 most connected vessels by the ranking above, including their common ancestors. A discarded daughter tree connects to a single retained junction and has only fixed outlet pressures. For each such junction, store the conductance into all those daughters and the first two moments of the flows they feed under unit pressure drop. Flow scales linearly with the local pressure difference, and the raw second moment scales with its square. Compute terminal coefficient of variation (CV) across the whole organ using population variance, weighting each terminal once.

Compare with direct calculation on the complete tree. Include two deliberately simpler comparisons.

1. For the same exact conductances, distribute each hidden group's total flow equally across its terminals when calculating CV.
2. Keep only the terminal loads in the discarded trees, in parallel. Test whether preserving counts alone captures total flow.

Compare all 66 conditions. To pass, require **all** of the following for the browser payload with its final precision, using the complete network as denominator.

- Maximum absolute relative error in whole-organ inflow, summed filtration and terminal CV below 0.001 each.
- Maximum absolute error in any retained vessel flow divided by whole-organ inflow below 0.00001, and maximum absolute retained junction pressure error below 0.01 mmHg.
- Largest nodal imbalance in the double precision full reference divided by inflow below 10⁻⁸. Cross-check the unchanged 115 mmHg condition with an independent nodal pressure solver.

Report the two simpler comparisons even if they match well. Show the baseline share reaching the lowest and highest tenth of terminal flows, using equal-sized tails rounded down. These are deterministic calculations, with no sampling intervals. Count the actual bytes needed for the interactive coefficients separately from drawing aids.

## Filtration and supply check

Apply the source's affine whole-kidney expression. For the per-terminal diagnostic decompose it under the common coefficient and common outlet pressure assumption. For a flow q in mL/min, the contribution is

```text
f(q) = 27.5 × 10⁻⁶ × (5000 q / 2 + 50 − 15 − 34.75) mL/min
```

The constant term is positive even as supply approaches zero. Count terminals where f exceeds q and, separately, exceeds 0.55 q. The latter assumes an illustrative uniform 45% hematocrit. Also show 35% and 50% hematocrit at the unchanged 115 mmHg setting. Report total excess and the effect of capping f at available supply, for the three unchanged inlet conditions and the largest exceedance across perturbations. Check whether this can be hidden by a whole-organ ratio below the corresponding limit. This is a feasibility bound on the interpretation of a formula. Capping does not establish a new filtration law.

Use one visible kidney throughout. No matching of free parameters to normal ranges, no extrapolating to both kidneys, no subject-level validation or claims about stenosis, disease thresholds, actual glomerular filtration, urine composition or treatment. Report later analyses separately.
