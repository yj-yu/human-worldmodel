# A flow-weighted arrival clock for the reconstructed kidney

This extends the [steady reduction](KIDNEY_FLOW.md). We know the geometry, differences between lengths and endpoint distances, steady flow distribution, supply checks and pressure sensitivity. We have not computed volumes or arrival times for this tree, tested an arrival approximation or chosen the display clock from any result. Freeze this secondary engineering comparison first.

## Define the hypothetical tracer

Use the same pinned inputs, 16,384 retained junctions and 66 pressure and caliber settings from the [original plan](KIDNEY_FLOW_PLAN.md). Inject a passive mark into steady inflow at time zero, distributing it at branches in exact flow proportions. Assume rigid cylindrical segments and plug flow at the segment-average speed with no mixing or recirculation. The target is the time to the **distal end of the last tabulated vessel**, before the lumped terminal resistance. Give that load no invented volume. Exclude downstream transit, exchange, filtration, uptake, tracer dispersion, autoregulation and heart pulsation. These assumptions do not describe the time of arrival in urine or in a clinical scan.

Use the supplied hydraulic lengths and radii in mm. In each segment take `V = π r² L / 1000` mL and `τ = 60 V / q` seconds for q in mL/min. Update both area and resistance on the perturbed edge. Add times down each path. Distribute weight `qᵢ/Q` to terminal i at its arrival, where Q is inflow. This weights circulating material. Counting terminals answers a different question.

### Identities and proposed reduction

- Full mean arrival time equals `60 Σ V / Q` by exchanging the sums over paths and vessels. Every edge carries the flow of all its descendants. Compare this identity with direct summation and with the browser. An arbitrarily small flow can give an enormous transit time with a tiny weight. Report this limitation.
- Each omitted subtree has unchanged lengths and radii, and all outlets have the same pressure. Within a hidden group j, each leaf's flow is proportional to junction driving head h. Its additional transit time beyond that junction scales as 1/h. The flow weights **conditional on that group** are fixed.
- Store the conditional weighted inverse CDF of additional time times h at the 64 midpoint probabilities `(k + 0.5) / 64`, k = 0 to 63. One value suffices for a single outlet. Use the first value reaching each cumulative probability. At runtime divide by the new head and add the time of the explicit path to that junction. Weight each atom equally within that group and weight groups by their current fraction of inflow. Compute the mean separately by the volume identity. Do not claim these atoms recover the mean.
- With exact inputs the absolute CDF error is at most `1 / 128` by midpoint counting, even for distributions with atoms. Nonnegative group weights sum to one, so mixing, translating and rescaling the conditional curves preserves the bound. This bound assumes exact arithmetic and positive heads. It does not bound time error at a chosen percentile.

## Comparisons to publish

1. Compute the full reference independently for all 66 settings. Test the shipped, quantized browser calculation at 2001 equally spaced log₁₀ time points from −5 to +5 seconds on the log scale. Require maximum absolute CDF error **below 0.008**, maximum relative mean error below 0.001 and maximum relative difference between full weighted mean and full volume identity below 10⁻⁸. Evaluate the numerical criteria as written, even if rounding breaks the exact argument. Report the size of the payload and its precision.
2. Compare with collapsing each hidden group's delay to its conditional flow-weighted mean. This preserves the total mean in exact arithmetic. Compare maximum grid error in every setting.
3. Report the full weighted 10th, 50th, 90th and 99th percentiles, the terminal-count median, and flow fraction still in transit at 1 s, 10 s and 60 s for the unchanged 115 mmHg condition. Report the largest relative median error of the browser across settings. Recompute the baseline with every length set to the endpoint distance, updating **both** resistance and volume. This is a sensitivity check.
4. Rendering aids may carry time codes for a sample of terminals and peripheral paths. Keep them out of the numerical comparisons. The purpose is to test speed and precision of a reduced circulation in an interactive model. Do not use this study for validation against a person, an imaging bolus, food absorption or elimination.
