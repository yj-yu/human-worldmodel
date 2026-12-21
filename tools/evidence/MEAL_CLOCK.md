# Should the forecast follow the meal clock or the forecast clock?

[Interactive comparison](https://yj-yu.github.io/human-worldmodel/#world/meal-clock) · [Study results](https://yj-yu.github.io/human-worldmodel/#world/meal-clock-evidence) · [한국어 안내](../../docs/51-meal-clock.md) · [Plan](MEAL_CLOCK_PLAN.md) · [Frozen calibration](meal_clock_fit.json) · [All scores](meal_clock_results.json)

A recorded meal may be announced before a forecast is made. At each five-minute step we can show all of the glucose change predicted by a recurrent model, some fraction of it, or none. Does learning that fraction from time since the start of the meal improve forecasts in a second study?

**We found no overall advantage over a single learned fraction.** The two methods gave different answers by an average of 1.978 mg/dL in absolute value. The error difference was only +0.013 mg/dL, 95% interval −0.035 to +0.061. In Brno, 25 of 56 participants had lower error with time from the meal. Estimates on dropping one participant ranged from +0.005 to +0.021. Results depended on when the comparison was made.

## Separating the clocks

The same two-seed [Duke GRU](WRIST.md) reads 12 five-minute bins of glucose, pulse and food history. We then generate 12 more steps. At every step **F** receives the corresponding food log and **Z** receives an explicitly empty plan. Neither forecast receives future measurements. **U** instead has an unavailable future diary. A missing log and a log specifying no meal can give different forecasts. Before the first meal bin, F and Z agree exactly.

Write the displayed glucose as `Z + w × (F − Z)`. We fit three alternative rules on predictions made while each calibration participant was excluded from the GRU fit. Temperature, conductance, exercise, treatment and time of day are unavailable in all three conditions. The weights change a glucose forecast only. They do not measure absorption or alter the recurrent state.

| Minutes on the indicated clock | 5 | 10 | 15 | 20 | 25 | 30 | 35 | 40 | 45 | 50 | 55 | 60 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Elapsed since meal bin, % | 18.7 | 18.7 | 18.7 | 18.7 | 29.7 | 59.1 | 80.0 | 100 | 100 | 100 | 100 | 100 |
| Since issue, % | 17.3 | 22.5 | 22.5 | 25.9 | 34.4 | 42.2 | 54.5 | 64.9 | 76.9 | 94.5 | 100 | 100 |
| Calibration steps by elapsed time | 916 | 916 | 916 | 916 | 916 | 916 | 916 | 824 | 741 | 469 | 374 | 281 |
| Calibration steps by issue time | 281 | 374 | 469 | 741 | 824 | 916 | 916 | 916 | 916 | 916 | 916 | 916 |

The shared fraction was 69.97%. For an entry in the bin from +20 to +25, the prediction at +30 uses 10 minutes on the meal clock and 30 minutes on the issue clock. Another entry does not restart either clock. Times are counted from bin boundaries. Actual meal start may differ by up to five minutes.

We constrained the two curves to be nondecreasing in [0, 1]. The [fit](meal_clock_fit.py) minimizes weighted absolute errors via pooled weighted medians with lower ties. We checked both optima by [enumerating all 2,048 contiguous partitions](meal_clock_check.py) of each 12-level clock. Every participant has equal total weight, every eligible origin for that participant has equal weight and every scored step at that origin has equal weight. This avoids giving an early meal more weight simply because more bins follow it.

## Evaluation outside the calibration study

Issue times are 15 minutes apart, within recordings. We require complete prior glucose and pulse, complete future glucose, and at least one meal in the first six future bins. We include missing nutrient quantities with the availability bit. Each bin aggregates up to 150 g carbohydrate, 60 g fat and 75 g protein as inputs. Errors before the first affected bin are excluded from the primary endpoint.

| Study | Role | People with eligible origins | Origins | Post-start bins | One start | Quantity known |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Duke | Learn weights | 14 | 916 | 9,101 | 778 | 805 |
| Brno | Score fixed models | 56 | 5,311 | 51,256 | 4,077 | 5,311 |

Duke's full sensor model was trained on 15 people. The fitted calibration MAE was 13.317 for Elapsed and 13.543 for Shared. This reuses the weight-fitting observations. We used a separate 60-recording cohort for transfer. Its pulse channel was derived from QRS timing. The study had already been used for other models. No network, split, threshold or calibration for this comparison was fitted in Brno.

| Brno comparator | MAE, mg/dL | Elapsed minus comparator | Fixed-fit 95% | Mean absolute shift | People improved |
| --- | ---: | ---: | --- | ---: | ---: |
| Elapsed | 16.110 | — | — | — | — |
| **Shared, primary** | **16.097** | **+0.013** | **−0.035 to +0.061** | **1.978** | **25** |
| Time since issue | 16.021 | +0.089 | +0.064 to +0.114 | 0.945 | 8 |
| Full plan F | 16.083 | +0.028 | −0.045 to +0.099 | 2.166 | 25 |
| Empty plan Z | 17.049 | −0.938 | −1.173 to −0.708 | 4.195 | 46 |
| Unknown future U | 17.018 | −0.908 | −1.164 to −0.659 | 4.476 | 46 |
| Last glucose | 18.446 | −2.336 | −2.721 to −1.963 | 7.602 | 54 |

Paired percentile intervals resample people 10,000 times in Brno. Separately resampling people at both sites and refitting only the weights 2,000 times widened the primary interval to **[−0.129, +0.103]**. For the comparison to time since issue it became **[−0.003, +0.143]**. Neither accounts for training the base GRU again.

### What gets lost in an overall average?

| Time since the first meal bin | Elapsed MAE | Shared MAE | Difference, mg/dL | Fixed-fit 95% | People improved |
| --- | ---: | ---: | ---: | --- | ---: |
| First 15 min | 11.863 | 12.074 | −0.212 | −0.287 to −0.138 | 40 |
| Next 15 min | 17.140 | 16.805 | +0.335 | +0.244 to +0.426 | 8 |
| After 30 min | 18.706 | 18.816 | −0.110 | −0.253 to +0.027 | 30 |

At +15 from **issue**, 2,513 forecasts were still before the first meal bin. The difference was −0.116 mg/dL across all origins there. Restricting to a single meal with known quantity gave a whole post-start difference of +0.050. Early and late starts gave +0.005 and +0.022. Subsets have different weighting. All secondary contrasts are unadjusted. These retrospective logs can contain information unavailable at the time of a real forecast. Different clocks, sensors, treatment, populations and logging habits can change the result. Neither the weight curve nor the evidence from a planned diary identifies the effect of eating.

## Reproduce

[Motivating post hoc result](WRIST_FOLLOWUP.md#a-separate-question-about-food) · [Public project plan](https://github.com/yj-yu/human-worldmodel/commit/7ef04f8c515aeb4b43d386ef7f66a9d022a809e5) · [Weight freeze](https://github.com/yj-yu/human-worldmodel/commit/1746c1a529d07c5cecbb1cfa732e18797f555815) · [Scoring code](https://github.com/yj-yu/human-worldmodel/commit/e674a6d19bec3d720c94ffac7caeb7d72b2852c8) · [Results](https://github.com/yj-yu/human-worldmodel/commit/e45e4990bae5be008557622f3d0269af2ac557b7). There was no independent registration.

Use the [Duke preparation and fitting commands](WRIST.md#reproduce) through `wrist_fit.py` in a private folder. The second transfer wrist data are unnecessary. Keep all files containing individual records outside the checkout. Continue in the same shell after reviewing data terms.

```bash
python tools/evidence/meal_clock_fit.py "$work/windows" --check
python tools/evidence/meal_clock_check.py "$work/windows"
python -c 'import sys
from tools.evidence.rollout_data import brno
brno(sys.argv[1], download=True)' "$work/brno"
python tools/evidence/meal_clock_score.py "$work/windows" "$work/brno" --check
python tools/evidence/meal_clock_assets.py --check
python tools/evidence/meal_clock_browser.py "$work/windows" "$work/brno"
python -m pytest tests/test_meal_clock.py tests/test_wrist_world.py
```

[Node verification](meal_clock_browser.py) plays all 5,311 origins through the same model and clock code shipped to the browser. The 446,124 scalar predictions across 12 steps and seven rules agreed with Python to within 2.85 × 10⁻¹⁴. It also recalculates aggregate errors. This checks the implementation of the study.

- Cho, Kim, Bent & Dunn. [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44). PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/).
- Saclova et al. [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60). PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Human World Model aligned the sensor streams and meals, fitted recurrent models and calibration weights, and computed grouped scores. The source teams do not endorse this forecast. No individual recordings accompany the demonstration.
