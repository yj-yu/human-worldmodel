# Can a meal be interrupted without changing its past?

Plan written after observing the previous [intake](INTAKE.md) and [update](INTAKE_UPDATE.md) results in both cohorts, before fitting the representations below. A repository protocol, without external registration. Both sources have been used here repeatedly.

## Two distinct questions

1. Does a whole-body simulation have to consult the future to decide how fast the stomach empties? At revision 9a92733, two hypothetical meals with identical rates up to minute ten give different glucose values at that boundary. A 20 minute intake of 300 g carbohydrate, 84 g fat and 24 g protein gives about 94.26 mg/dL at the default baseline with renal coupling. Taking half of each amount over the first ten minutes gives 95.73. Both are simulations outside ordinary validation ranges. The former calculation uses the entire eventual dose to slow emptying at minute zero.
2. What does refusing that information cost in sensor prediction, after learning a readout? A schedule can be known in advance, but a state at minute ten should survive a change of mind at minute ten. Compare representations on the same recipients. The diaries contain neither measured within-meal rates nor randomized decisions to stop. We can test software consistency and conditional prediction separately. A useful estimate of a downstream sensor cannot verify stomach, plasma, renal or urinary states.

## Proposed transition

For timed, uniformly delivered mixed meals, keep a single dimensionless delay state B, initially zero, driven by the current fat, protein and fibre rates in g/min.

    u = (9 fat + 4 protein) / 600 + fibre / 12
    dB/dt = u - 0.01 B
    factor = 1 + min(2, B)

Keep the existing coefficients and upper bound. Borrow the model's solid breakdown rate for decay as an engineering convention. This state carries earlier intakes across pauses. It is not a gastric retention measurement or an identified physiological time constant. Use the exact exponential solution at each RK4 stage over a one-minute interval of fixed input. The emptying term for each paced mixed meal uses the shared factor. A separate pure carbohydrate solution keeps its existing limit. Food moisture in these mixed meals uses the same midpoint factor in the exponential water response. Unpaced pulses with a prescribed shape retain their old transfer. Their onset, dose and shape are one atomic input.

At the boundary of a stop, discard only the remaining input. For both the original and stopped worlds, check exact equality of all displayed signals at every pre-intervention minute, unchanged integrated quantities at the boundary, agreement of past observations and continued transit after the stop. Include hydration, caffeine, glucose drinks, simultaneous exposures, fractional amounts, replay, and a third branch. For an independently re-entered equal-rate split, allow 1e−8 absolute arithmetic error in underlying units. Check mass accounting for carbohydrate, explicit water and bladder contents. Keep the published solver used by previous fixed experiments replayable.

## Prediction experiment

Use the previous [selection](INTAKE_PROTOCOL.md) and checked files without further sampling or thresholds.

- Development comes from [Šaclová et al., BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), CC BY 4.0. Fit only the 831 isolated single starts in 56 people. Exclude all sessions from the evaluated person. **Primary** evaluation uses 594 multiple-start sequences in the same 56 people and forecasts issued at the left edge of the initial five-minute bin.
- Apply the all-Brno coefficients without updating them to [Cho et al., BIG IDEAs Lab v1.1.3](https://doi.org/10.13026/aw6y-fc44), ODC-By 1.0. Use the 61 multiple-start sequences from 11 people. Show the 831 and 172 isolated single starts separately. Also repeat the Duke single-start comparison in the prior 65 quiet starts with a common reported end in 5–60 min, using reported duration and a nominal duration. Flag small denominators.
- Use the three recorded macronutrients, no fibre subtraction and no moisture input. All rows at an identical start form one portion. Floor offsets to an integer minute for every model, use 15 min per portion except in the reported-duration check, and round durations to the nearest minute with halves up. Different starts may overlap. At issue, use only the preceding 24 bins of CGM for context. The schedule is supplied retrospectively. Targets are the medians in the 24 subsequent five-minute bins. No future sensor value enters the predictors.
- Use the 12 context features, participant weighting and ridge estimator from [intake_state.py](intake_state.py) and [intake_fit.py](intake_fit.py). Fit change from the last premeal observation divided by 25, with a common penalty of 0.005 on all coefficients, no additional intercept and no tuning. Fit each representation independently. Freeze the all-person fits before scoring transfer.
- For three models, replace the nine intake features by the solid, fast stomach and intestinal states for each of the three normalized inputs (divisors 50, 20, 25 g in carbohydrate, fat, protein order). Use the same linear cascade for each for comparable feature timing. The latter two are auxiliary delay features, not a fat or protein digestion model. Each gets a 20% immediate fast share, solid breakdown 0.01/min, fast emptying 0.0654/min divided by the relevant factor (GI 0.65), and intestinal uptake 0.06/min. Sum states over starts. Do not use identity, number of items, or a post-hoc duration feature.
- **Running** uses B above, **planned** fixes each portion's factor from that whole portion from its start with no decay, **plain** always uses 1. Include the prior 21-feature delay bank with the same input clock, a retrained 12-feature context-only predictor and persistence. No coefficients feed back into the body.

## Reporting

Use MAE in mg/dL averaged over observed bins within episode, then episodes per person, then equally across recipients. Primary contrast is running minus planned, with paired forecast displacement and the number of people with lower error. Give 95% percentile intervals from 2,000 paired participant bootstrap samples, NumPy default_rng seeds 26401 for Brno and 26402 for Duke. Refit for every replicate. Exclude every copy of a recipient for Brno, resample sites independently for Duke. Also report contrasts with plain and the delay bank using the same samples. Show four 30-minute blocks, single starts and the reported-end check descriptively. No clinical equivalence margin or positive result is presupposed.

Cross-check against an independent implementation including deliberate stops and adjacent partitions. Compare the actual timed carbohydrate compartments with the research features under matching inputs. Publish only coefficients, methods, tests and aggregate errors. Do not publish participant keys, measurements or diary rows. The browser transition is chosen for its history property, independent of which sensor estimator wins.

## Correction after scoring, 2026-12-22

The illustrative concentrations 94.26 and 95.73 in the [original plan](https://github.com/yj-yu/human-worldmodel/blob/8abc965805945311a77b7cb1d9ca50f1f125f38e/tools/evidence/PORTION_PROTOCOL.md) were computed with 72 g of fat. With the stated 84 g they are 93.96 and 95.46 mg/dL. [Both examples](PORTION.md) are now tested. This correction affects the synthetic example only. The selection, equations, comparisons and analysis of the diaries are unchanged.
