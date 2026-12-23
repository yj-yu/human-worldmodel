# How often does a small model keep the best action in the apartment?

**One held-out comparison gave a negative result.** Giving the recurrent model the outcome of resting for 30 minutes reduced errors in simulated endpoints. It made no difference to the primary outcome, the cost of the final choice after checking a few candidates in a hot apartment with new foods. A linear model lost less on that test. The app offers an optional short list because the predeclared *absolute* requirements were met. Full search remains the default.

[Try the apartment](https://yj-yu.github.io/human-worldmodel/#world/home) · [Controls and CSV](../atlas/HOME.md#screening-candidate-actions) · [First plan](HOME_FORECAST_PROTOCOL.md) · [Frozen fit](home_forecast_fit.json) · [Test scores](home_forecast_results.json) · [Demo check plan](HOME_FORECAST_RELEASE_PROTOCOL.md) · [Demo results](home_forecast_release.json)

## Question and design

At each turn the game can walk to a reachable object and perform one action, or wait. Every candidate is followed by rest until the same 30-minute mark. We ask how well a small student of this simulator can forecast those alternatives and identify a few candidates worth simulating in full. One option is to spend one of the full calculations in advance on a common reference, the forecast for staying in place.

We committed the [protocol](https://github.com/yj-yu/human-worldmodel/tree/1833def/tools/evidence) before fitting and the [weights and scoring code](https://github.com/yj-yu/human-worldmodel/tree/1505bac/tools/evidence) before computing the two test results. This is a repository record. The developers knew the simulator. All histories, settings and labels are synthetic. The model has no participant records, player logs or targets measured in a person.

The [generator](home_forecast.cjs) makes whole menus using the apartment planner. We split by start, check for matching profile signatures, and keep the complete history with its alternatives. Training used 4,096 starts and 84,956 actions, followed by 512 separate development starts. Ordinary evaluation used fresh histories within the training conditions. The challenge had 32–36 °C rooms, apple and chocolate pie as the only available foods, carbohydrate goals of 52–60 g, and cycling in 712 of 1,024 histories. Neither food appeared during training. Several changes coincide. The challenge also leaves fewer options and makes choosing a high-carbohydrate serving attractive even without a forecast.

The [training script](home_forecast.py) combines 19 features of the candidate, 14 of the context, current values, and for recurrent models a sequence of up to nine observations five minutes apart. The GRU has 16 units. A network with two hidden layers of 64 and 48 units predicts seven scaled changes. In the anchored version we subtract the network output at the wait input and add the simulated wait endpoint. The unanchored GRU uses the current readings as a reference. Training used AdamW and smooth L1 loss. We selected the snapshot and unanchored GRU at epoch 59 and the anchored GRU at 60 by development error. We averaged within each menu first.

Exact route, portion, carbohydrates, pending cleanup and time rules still enter the game score. The numerical model never sees that score, action ranks or goals. The planner checks the three highest-ranked non-wait candidates and the wait option in full. A shared wait counts once. It then picks the lowest game cost among these, retaining the menu order on ties. Regret is the excess full-simulation cost over the optimum. A different action can have zero regret.

## Results

| 30-minute forecast | Ordinary direct pick | Ordinary after checks | Mean regret | Challenge direct pick | Challenge after checks | Mean regret |
|---|---:|---:|---:|---:|---:|---:|
| Current or shared rest only | 22.46% | 56.45% | 0.46320 | 89.45% | 91.41% | 0.07937 |
| Linear ridge | 85.16% | 99.02% | 0.000890 | 98.14% | 99.90% | 0.000068 |
| Ridge with rest | 87.70% | 98.83% | 0.000248 | 98.44% | 99.90% | 0.000068 |
| Current snapshot network | 94.53% | 99.22% | 0.000138 | 98.83% | 99.80% | 0.000450 |
| GRU | 94.14% | 99.41% | 0.000034 | 99.02% | 99.71% | 0.000891 |
| GRU with rest | 96.88% | 99.80% | 0 | 99.32% | 99.71% | 0.000891 |

The planned challenge contrast, anchored minus unanchored GRU regret, was **0** with a paired 95% percentile interval of [0, 0] across 10,000 resamples. Each of the 1,024 paired differences was zero. This degenerate interval describes the empirical sample and cannot establish equivalence on new menus. The ordinary contrast was −0.000034 [−0.000102, 0], with improvement at two starts. On the challenge, scaled endpoint MAE fell from 0.05913 to 0.00849. The numerical improvement did not improve the checked choices. The action-blind rows show how far deterministic game terms alone can go.

## What can run in the app

We set the same three requirements for each test before scoring. Exact action agreement must reach 97%, mean regret must be at most 0.01, and full solver calls must drop by at least 50%. A subsequent [deployment check](https://github.com/yj-yu/human-worldmodel/tree/23259e1/tools/evidence) addressed a difference we found when connecting the UI. The public avatar has an explicit default kidney profile and can choose both new and familiar foods. We kept the first weights, mixed hot and ordinary starts, restored the histories under that profile, and offered the whole menu. These two follow-up streams were specified after seeing the original test results. Their seeds and settings differ from the initial holdouts.

| GRU with rest | Direct matches | Matches after checks | Mean / max regret | Checked / available | Fewer full calls |
|---|---:|---:|---:|---:|---:|
| Ordinary | 496 / 512 | 511 / 512 | 0 / 0 | 2,048 / 10,611 | 80.7% |
| Hot room and new foods | 1,017 / 1,024 | 1,021 / 1,024 | 0.000891 / 0.452 | 4,096 / 14,208 | 71.2% |
| Demo profile, varied histories | 1,005 / 1,024 | 1,022 / 1,024 | 0.000298 / 0.157 | 4,096 / 29,650 | 86.2% |
| Varied profiles, full menu | 1,006 / 1,024 | 1,024 / 1,024 | 0 / 0 | 4,096 / 29,938 | 86.3% |

The 95th percentile of regret was zero for the anchored GRU on both initial tests. In the demo checks, changing resting cardiac output alone did not change any of the seven readings in 59,588 paired evaluations.

| Mean absolute error against this solver | Ordinary | Challenge | Demo | Varied |
|---|---:|---:|---:|---:|
| Active energy, kcal | 0.088 | 0.163 | 0.110 | 0.121 |
| Net fluid, mL | 1.284 | 3.441 | 2.295 | 2.213 |
| Bladder volume, mL | 0.385 | 0.478 | 0.422 | 0.464 |
| Room CO₂, ppm | 0.130 | 0.195 | 0.128 | 0.145 |
| Sleep pressure, percentage points | 0.0051 | 0.0109 | 0.0068 | 0.0074 |
| Blood glucose, mg/dL | 0.091 | 0.112 | 0.119 | 0.130 |
| Pulse, bpm | 0.0027 | 0.0049 | 0.0037 | 0.0040 |

These small errors measure reproduction of software outputs. They provide **no evidence of physiological accuracy, clinical safety or a person's likely decision**. The menu, clock, objective and tie order all favor particular actions. Neither pulse nor glucose enters the game's cost. A comparison of longer plans should include the linear competitor and hold wall time constant.

## Browser and continuity checks

- In one CPU run, median Node time per choice including routing, ranking and rechecks was 5.15 ms for full search and 3.96 ms with screening on ordinary starts. Challenge medians were 5.37 and 4.29 ms. We warmed up on 32 development menus and alternated the order. Reductions in solver calls do not translate directly into elapsed time.
- Across the 24,819 alternatives from both initial tests, the largest absolute discrepancy between JavaScript and PyTorch was below 0.00043 in each output's native units. JavaScript reproduced the match counts and maximum regret.
- In 96 additional three-hour runs the game made 1,257 decisions, using the short list on 229 and falling back to full search on 1,028. These included 91 whole walking minutes, 153 decisions with unfinished food, one resumed plate and 84 dishwashing visits. All runs finished on time with at most 16 events. Archive reloads reproduced the trajectories, dish queue and leftover state. The limited plate reuse and frequent fallbacks constrain what can be inferred about longer games.
- [Operating limits](../../src/human_worldmodel/studio3d/assets/hwm_home_search.js) conservatively restrict screening. A custom kidney profile, histories longer than 200 minutes, active diary influence and other unsupported inputs trigger full evaluation. A short list can miss a better action. Only checked actions ever execute. Predictions are kept out of the state transition.

## Reproduce

Use Node 24.22.3, Python 3.12, NumPy 2.5.5 and CPU PyTorch 2.12.1. Run from the repository root with a fresh scratch directory. The generator writes compressed synthetic streams there. The scoring check uses the committed fit. A second CPU run in this environment reproduced the original fit byte for byte. Different kernels or versions may affect the last digits.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
scratch=$(mktemp -d)
python tools/evidence/home_forecast.py train "$scratch"
cmp "$scratch/home_forecast_fit.json" tools/evidence/home_forecast_fit.json
python tools/evidence/home_forecast.py check "$scratch"
python tools/evidence/export_home_forecast.py --check
python tools/evidence/check_home_forecast.py "$scratch"
node tools/evidence/check_home_forecast.cjs
node tools/evidence/check_home_forecast.cjs --rollouts
node tools/evidence/home_forecast_release.cjs --check
```

Only the small exported model and trial aggregates ship in the apartment. No external inference request, Python process or separate language download is required.
