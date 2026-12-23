# Does recent sweating help estimate the water left in a shirt?

This is an exploratory repository plan written after reading both source tables and before fitting or scoring these models. There is no external registration. A credible result here concerns reconstruction of group averages during a single exercise protocol. New people, low effort, recovery, other garments and new environments require separate studies.

## Observations

- [Raccuglia et al. 2018](https://doi.org/10.1007/s00421-018-3941-9), tables 1–3. Use both fabrics, 15 region means in g/m² and all five tabulated durations from 10 through 50 minutes. The eight male runners wore cotton. Four also tried polyester. Separate runs ended with dissection of the shirts. Durations share participants. The 150 means are correlated.
- Double the areas of the seven left/right regions listed in the statistical methods. Interpret the cotton lateral abdomen entry `0 029` as 0.029 m² in agreement with polyester. Keep the resulting 0.873 m² even though the text gives 305.5 g / 381 g/m² ≈ 0.802 m². Keep headline retention and saturation out of training and model selection.
- Approximate the drive by a constant Q = 1,083 g / 50 min for both shirts. This uses an external whole-body input from the same study, including in the 50-minute fold. Only regional retention is withheld. Fix temperature, relative humidity and air speed at 27.2 °C, 49.7% and 1.5 m/s.
- [Jerkovic et al. 2025](https://doi.org/10.3390/ma18112655), table 5. For the one-sided heated cylinder, use T95 = 66.3 × thickness in mm + 2.3 minutes. This is a separate fit to fully wetted fabrics. There are no measurements of drying during recovery here.

## Three alternatives

Fit each fabric separately with areas A in m², 15 nonnegative regional gains b in 1/m² and Σ Aᵢ bᵢ ≤ 1. For sweat input q in grams per minute, the proposed water input per area is q a bᵢ. All states start at zero. Use one-minute steps.

1. **Linear** uses a = 1 and k = 0.
2. **Drying** uses a = 1. Scale k = ln(20)/T95 by the ratio of vapour transport to the value at 20 °C, 65% RH and still air. Use the apartment heat model's vapour-pressure formula, evaporative resistance and air coefficient with a fixed 35 °C surface. Use zero transport if the pressure gradient is negative. Still air is our reference assumption. The heated-cylinder experiment did not specify its air speed.
3. **Memory** uses the same k. Let a move exponentially toward min(1, q/Q) with one time constant per fabric. Choose from integers 0 through 60 minutes using training error, with zero denoting instant response. Sample a at mid-minute and use it for the whole interval. This gate describes contact empirically. It stores no water. With no new sweat the shirt can only dry.

Update density by multiplying its old value by exp(−k) and adding q a bᵢ × (1 − exp(−k))/k, with the continuous limit at zero. Fit the unconstrained-in-capacity response by minimising squared density error weighted by area. Project gains onto the mass constraint in that metric, then evaluate with the per-area capacity from table 1, counting excess separately. Resolve ties toward the shorter time constant.

## Evaluation and use

Leave one entire duration out at a time, refitting gains and time constants on the remaining four. Pool squared errors across held durations, weighting by area within each fabric and equally across fabrics. Report RMS density error, mean absolute error of the reconstructed whole-shirt grams and the 50-minute residuals. Compare both fabrics separately too. Report all three, including failures. There are no subject-level intervals or significance tests.

Use memory for a fabric in the interactive view only if it lowers its held RMS density error compared with the drying alternative. The linear model is a useful check on estimation while sweating but cannot dry at rest. Refit the selected variant on all five durations for the demo. The browser will supply **additional** sweat from the existing day trace, taking 1 mL as 1 g, with no second subtraction from body water and no feedback into temperature. Verify mass conservation, no change to body history, replay, the capacity limit and the direction of drying across chamber conditions independently of fit quality.
