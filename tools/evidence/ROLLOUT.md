# Joint pulse and glucose rollouts

[Protocol](https://github.com/yj-yu/human-worldmodel/blob/6846fea/tools/evidence/ROLLOUT_PROTOCOL.md) · [Implementation](https://github.com/yj-yu/human-worldmodel/commit/58fc720) · [Full training fit](rollout_fit.json)

## Source, changes and reuse

The full fit derives from Lucie Saclova, Andrea Nemcova, Tobias Goldschmidt, Martin Kralik, Daniela Chlibkova, Lukas Smital, Radovan Smisek and Jaromir Hubalek, [Brno University of Technology Continuous Glycaemia, ECG, Activity and Food Intake Database (BUT CGM), version 1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Please keep this attribution with the derived parameters.

We reconstructed pulse from successive QRS positions, summarized sensor channels in five-minute bins, encoded past observations and logs with availability indicators, and trained two GRUs and direct ridge regressors. Only aggregated parameters, training metadata and training losses are in the full fit. The linear models stored alongside the GRUs omit the movement and sleep channels for the transfer comparison. The recurrent weights were trained with random masks including complete schedules. No transfer cohort entered this fit.

The frozen file SHA256 is `e0168d7c928e8c64b10d7a0d537e78d8d6e829871a762359ebc8296be73e30af`. The model is experimental. It has no individual clinical or causal interpretation.
