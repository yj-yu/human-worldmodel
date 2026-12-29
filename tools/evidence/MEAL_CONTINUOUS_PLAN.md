# How does the continuous pool model resolve the minute ties?

Exploratory protocol after the [elapsed-time analysis](MEAL_ELAPSED.md). The six ambiguous settings, minute trajectories, fluxes and index results are already known. We have not yet calculated the continuous tail shares or their medians. The same simulated conditions are reused, with no external registration.

## Target

Select the label recovered in a fixed specimen as in [the original protocol](MEAL_DWELL_PROTOCOL.md). Now use the actual within-minute equations of the simulator. Keep its pool sizes, piecewise-constant input, output, marked input, renal fluxes, retention factors and balanced exchange exactly as they stand. Allow no change to the dose, specimen or transport. Measure time from input to renal loss, excluding prior digestion and subsequent urinary transit.

For an age threshold τ, evaluate the fraction of recovered marked mass with actual elapsed time at least τ. The primary threshold is 15 minutes. Compare this fraction with the bin-step share, the bounds implied by the whole minute table and the half-share classification using a 10⁻⁹ tie tolerance. Which of the six ambiguous cases resolve above or below half? Report all changes and how much the index question overstates the time question in percentage points. Use 5 and 30 minutes as secondary thresholds. Report min, median, max over the 96 whole meals, the 72 lower-dose subset and the two examples separately. Keep both partial-meal checks. Summarize the signed difference between continuous and discrete lower medians, including the examples. Treat threshold crossings as model outputs. Do not treat a finer clock as evidence of improved accuracy for human physiology.

## Computation

At renal loss time t ≥ τ the eligible label is the stock at t−τ propagated with no further marked input through t. The ordinary pool and background fluxes continue. Compute its fraction of the current pool and multiply by the retained urine glucose flux. Integrate over t, dividing by the marked specimen mass. A stable approach is to use cumulative dilution from the input flux and the pool, splitting quadrature at every production breakpoint and its shift by τ. Compare to the oral-label transfer at τ = 0 and to an independently implemented integration over the raw flux and bladder history.

## Checks

- Check containment of all three tail shares between the fixed-table limits for each of 98 settings. Verify monotonicity on every integer minute and a lower-median crossing within one minute of the discrete lower median. Report any flat interval at the crossing. Confirm that per-minute contributions sum to the total and never exceed the corresponding specimen-weighted renal losses.
- Independently reconstruct the two-sided retention weights in Python. Use a separate solver expressed in **mass and output rate**, not the browser's fraction and input rate. Compare all three shares to absolute error 10⁻⁷ and check the median by evaluating its tail. Report maximum discrepancies. Confirm an analytic example with constant size and input, equal output and full recovery of renal flux. Include zero supply or loss, boundaries that cut through minutes, dilution without net change and a schedule with an earlier withdrawal. Check convergence if numerical integration is used.
- Disclose changes to this plan, failures and extra analyses. A sample from a person does not supply the continuous fluxes. No model retraining, personal prediction or medical claim follows from this exercise.
