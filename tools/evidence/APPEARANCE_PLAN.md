# Does learning from tracer data improve timing in two other laboratories?

This is a prospective specification for a secondary analysis of published aggregate curves. It is not a clinical registration. The training curves, their prior [flux](GLUCOSE_FLUX.md), [transit](TRANSIT.md) and [collection](COLLECTION.md) comparisons, and the articles' metadata, methods, arm labels and figure headings are known. We have not read the external plotted coordinates or scored the models on them. The plan will be pushed before inspecting those curves. Document any changes and retain failures.

## Question

A glucose concentration can look plausible when the rate at which ingested glucose reaches systemic circulation is wrong. For a 75 g drink at rest after fasting, does supervising both glucose and tracer-derived appearance in one study reduce the **timing** error of the oral source in each of two other studies, compared with training on glucose alone? Does any improvement carry over to the corresponding plasma glucose changes? We do not infer gastric emptying, hepatic extraction, a urinary contribution or the kinetics of mixed food.

## Predictions, locked before tracing

- Reuse the complete Bath fits from [TRANSIT](TRANSIT.md). Use `Transit.predict` with `TransitData.weights.joint` and `.glucose`, design `[1,0,0]` (no breakfast, no cycling) and unit scale. Use the same 75 g over five minutes in every study. These are **the primary pair**. No external marker, body mass, diet or individual covariate sets a parameter. Evaluate the existing pooled variants as sensitivity checks.
- For timing, include the existing isolated test drink in `Dynamics.metabolism` at 2.5 kcal/min and GI 1, a linearly interpolated equal average of the three Bath mean appearance profiles (BR, FE, BE), and a flat 0.5 g/min profile after minute zero. The history-specific Bath fasted-rest arm was never observed. The three-visit mean tests whether the extra dynamics add value beyond replaying a typical curve.
- Fit one new two-parameter oral transit kernel to those three mean rate vectors only. A gram entering at time `s` leaves with an Erlang delay, integer shape 1–8 and mean 20–150 minutes in one-minute steps. Assume 80% of outflow appears systemically. Uniform input yields the minute-t rate `0.8 × (75/5) × [F(t) − F(t−5)]` where F is the delay CDF and zero at nonpositive times. Minimise mean squared error in g/min across the three group means at 10, 20, …, 120 minutes. Break a tie by smaller shape then shorter mean. Report the training error and check mass conservation. This reduced model predicts only the oral input. Neither the fraction nor the delay has a unique anatomical interpretation.
- Source snapshots are `hwm_transit.js` (SHA-256 `f478b0ce6de0271be5a653dd07670c62d3554ff81163756b27b786fd2bbbc929`), `hwm_transit_data.js` (`ee24ea853b42a7d0de7eb4dc7e77c819332f2b6fc86c7ae9e59c427ad63318b5`) and `hwm_flux_data.js` (`efe4844514f4ee1c311b585a62b5edd77d335584421f44d1ed8b8dc195000802`). Check the solver at the original sample grid against `FluxData.model`. Do not refit after opening the figures.

## Test data

1. [Nichol et al.](https://doi.org/10.3390/nu12010029), Figures 3 and 2. Use **water** before the glucose challenge, with the normal-weight and obesity groups kept separate. Exclude sucralose and sham exposure. Use the stated 75 g oral challenge convention despite added labelled glucose. Do not use total glucose appearance in place of the oral component.
2. [Eelderink et al.](https://doi.org/10.1093/ajcn/nqz017), Figures 4B and 3A. Use both diet visits (low dairy and high dairy) in the crossover. Treat them as correlated measurements from the same study.

Use numeric means if supplied. Otherwise transcribe plotted group means from the open versions. Preserve the input hash, axis calibration, marker centres and ambiguous points before computing the comparisons. Prefer vector coordinates or high-resolution markers. Do not fit to error bars or use model residuals to resolve ambiguous symbols. For persistent ambiguity record a range and use the midpoint. Do not replace a missing control with a different arm. Keep the source units for the rate, including per-kg units, because shape is invariant to positive rescaling. Convert plasma glucose from mmol/L using 18.0182 mg/dL per mmol/L if needed.

## Outcomes and decision

1. Use observed sample times from 0 to 120 min. Give the oral source zero at 0, before any of the drink reaches plasma. Clip negative oral rates at zero for the timing comparison and list any clipping. Use the observed minute-zero plasma mean (or the nearest pre-drink mean if absent) as baseline. Do not subtract an oral rate from a plasma concentration. Omit missing interior samples. Linearly interpolate a missing 120 min endpoint only if bracketed. Require the endpoint and at least five post-dose samples including one at or before 30 min. Report any unusable series.
2. Use the trapezoidal weights on each observed grid. For each curve of rates y, set `pᵢ = wᵢ yᵢ / Σ wⱼ yⱼ`. Compare the predicted and observed shares by `D = ½ Σ |pᵢ − qᵢ|`. This is a discrete total variation distance on time bins. It discards absolute scale, is zero for proportional curves, and is not a percentage of the ingested dose. The primary contrast is **joint D minus glucose-only D**. Average the two contrasts within a study equally, then average the two studies equally. Require a reduction in both studies for a consistent improvement. Show all four curves and all competitors, including simpler ones that win. Report the first sampled peak time on each grid as a descriptive check.
3. Separately score the models' plasma changes over the same two hours using trapezoidal mean absolute error on the glucose sampling grid. Compare joint, glucose-only and flat zero change. Report the paired contrast per study. Claim simultaneous improvement only if both primary outcomes improve in both laboratories. Repeated visits, time points and pixels are not independent subjects. No group-level p values or individual-level uncertainty claims.
4. As a sensitivity check on plotting error, allow each post-dose rate to vary by ±2% of that curve's largest value, or the transcribed ambiguity interval if wider. Truncate the lower endpoint at zero. Bound each normalised bin by placing its numerator at one extreme and all other weighted values at the opposite extreme. The difference of two absolute distances is monotone in that bin, so summing endpoint bounds gives conservative bounds for each paired contrast. Use ±0.1 mmol/L per glucose mean, including baseline, or the wider transcribed interval. These are perturbations of plotted points, **not** sampling intervals. Report the nominal ordering even when the bounds cross zero.

## Intended use

Release small attributed tables of group means, predictions, reconstruction instructions and tests. The interactive comparison should let the reader inspect measured points, predicted trajectories, the original units, sample times and the effect of normalisation. Neither fitting nor this comparison changes the default body or its estimates for a box of snacks. A meal or activity feature would need its own validation.

## Pre-extraction prediction lock

The [training code](appearance_kernel.py) reads [the shipped equations](appearance_paths.cjs) and the previously released group means only. The minimum training MSE is 0.0013437761 (g/min)² at shape 3 and mean 83 minutes. The [locked digest and peak times](appearance_kernel.json) cover the predictions before transcription. The fixed reference peaks at minute 107 on a one-minute grid and at minute 100 on the ten-minute training grid. The fitted kernel peaks at minute 58. These are model times, not timings observed in the two test papers.

```sh
python tools/evidence/appearance_kernel.py --check
python -m pytest tests/test_appearance_kernel.py
```
