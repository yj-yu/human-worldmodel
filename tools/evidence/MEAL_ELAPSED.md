# How much time can a one-minute record conceal?

[Versioned plan](https://github.com/yj-yu/human-worldmodel/blob/e5ba147bc5d446664ab56d939200bc972b5e3a9d/tools/evidence/MEAL_ELAPSED_PLAN.md) · [Pointwise index results](MEAL_WINDOWS.md) · [Full summaries](meal_elapsed_results.json)

On the same 96 simulated whole meals, **six decisions become indeterminate** when “15 bin steps” becomes “15 elapsed minutes”. This happens even with every entry and loss paired at one-minute resolution. In each case, the bin-step share is above half. Unknown positions inside those bins allow a share below half as well. The other 90 cases remain decisive under the two mixing restrictions.

## A change of units changes the question

Take the virtual glucose attributed to a single meal and retained in a fixed urine sample. We study its time between entry into an effective systemic pool and renal loss. Entry in bin i means a time in [i,i+1). Loss in bin j likewise means [j,j+1). Time is in minutes. For any positive integer d:

- If j−i ≥ d+1 then the elapsed time exceeds d.
- If j−i ≤ d−1 then the elapsed time is less than d.
- If j−i = d, then either answer is possible. For example, 08:00:50 to 08:15:10 takes 14 min 20 s, while 08:00:10 to 08:15:50 takes 15 min 40 s.

Allow each positive cell to be placed anywhere within its two bins, with entry no later than loss. For a given minute table P let Tₚ(k) denote its share with index difference at least k. In any one of the classes below, the exact limits for d elapsed minutes are

```text
minimum over P of Tₚ(d+1)    through    maximum over P of Tₚ(d).
```

For the lower endpoint use a table minimizing Tₚ(d+1). In each off-diagonal cell place entry at i+0.75 and loss at j+0.25. For diagonal mass use i+0.25 for both. To attain the upper endpoint use a table maximizing Tₚ(d) and place every entry at i+0.25 and loss at j+0.75. Both assignments preserve every minute total and every chronological pairing. The underlying restrictions on loss apply to the minute totals. The proof need not assign a single sub-minute phase to an entire row or column. For d = 0 all mass qualifies.

These are sharp bounds under deliberate coarsening. A fixed flow equation can impose additional within-minute structure. No real urine measurement supplies these paired records.

## Four levels of information

**Order** fixes the entry and renal margins and their chronology. **Older** adds common proportional loss from previously accumulated mass. **Capped** also limits the fraction lost from new entries to that of the older mass. **Model** fixes every cell of the original simulated table, leaving only the times within each minute free. The 72-setting subset omits 300 g extrapolations. Changed counts measure cases that were decisive with bin steps and became unresolved with elapsed minutes. Each row sums to the indicated number of settings across the three decisions. Widths are in percentage points.

| Min | Meals | Information | Width, min / median / max | ≥ half | < half | Either | Changed |
| ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 15 | 96 | order | 43.12 / 72.12 / 94.43 | 0 | 4 | 92 | 0 |
| 15 | 96 | older | 6.83 / 14.74 / 31.70 | 0 | 74 | 22 | 0 |
| 15 | 96 | capped | 2.29 / 3.38 / 4.32 | 14 | 76 | 6 | 6 |
| 15 | 96 | model | 1.71 / 2.62 / 3.22 | 14 | 76 | 6 | 6 |
| 15 | 72 | order | 50.45 / 80.96 / 94.43 | 0 | 0 | 72 | 0 |
| 15 | 72 | older | 6.83 / 15.47 / 31.70 | 0 | 50 | 22 | 0 |
| 15 | 72 | capped | 2.29 / 3.19 / 4.32 | 14 | 52 | 6 | 6 |
| 15 | 72 | model | 1.71 / 2.64 / 3.22 | 14 | 52 | 6 | 6 |
| 5 | 96 | order | 52.79 / 72.74 / 87.85 | 0 | 0 | 96 | 0 |
| 5 | 96 | older | 17.85 / 40.03 / 60.96 | 10 | 0 | 86 | 0 |
| 5 | 96 | capped | 3.25 / 7.12 / 8.39 | 96 | 0 | 0 | 0 |
| 5 | 96 | model | 1.89 / 5.01 / 6.45 | 96 | 0 | 0 | 0 |
| 5 | 72 | order | 57.85 / 73.31 / 87.85 | 0 | 0 | 72 | 0 |
| 5 | 72 | older | 21.82 / 40.77 / 60.96 | 6 | 0 | 66 | 0 |
| 5 | 72 | capped | 3.25 / 6.82 / 8.16 | 72 | 0 | 0 | 0 |
| 5 | 72 | model | 1.89 / 4.56 / 6.45 | 72 | 0 | 0 | 0 |

For the six newly ambiguous settings, the full minute table and the capped class both allow either decision. Those settings are the following three combinations with both transport clocks and no prior void. None use 300 g.

| Carbohydrate | Wait after intake | Exchange setting | Capped range with the time clock |
| ---: | ---: | ---: | ---: |
| 30 g | 60 min | 0 | 49.60–52.46% |
| 30 g | 120 min | 5 | 49.44–52.33% |
| 120 g | 120 min | 0 | 49.45–52.38% |

For the prespecified examples with the time clock, no prior history and no exchange:

| Meal and wait | Capped, 15 steps | Capped, 15 minutes | Model pairs, 15 minutes |
| --- | ---: | ---: | ---: |
| 75 g, 120 min | 60.38–61.02% | 58.26–61.02% | 58.54–60.70% |
| 300 g, 60 min | 32.80–33.55% | 30.10–33.55% | 30.57–33.21% |

The two partial-meal checks are stored separately in the JSON. The 5-minute secondary comparison produced no decision changes in any class. All comparisons count settings for one synthetic adult, with no replication or population inference.

## Reproduce and inspect

```sh
PYTHONPATH=src:. python -m tools.evidence.meal_elapsed --csv elapsed.csv
PYTHONPATH=src:. python -m pytest -q tests/test_meal_elapsed.py tests/test_meal_windows.py
```

[The calculation](meal_elapsed.py) reconstructs 1,568 endpoint tables with explicit timestamps, checks chronology, mass, both margins, objective and nesting at a tolerance of 10⁻⁹, and compares the same threshold across clocks. The largest residual in a tail share was 1.34 × 10⁻¹⁵ or less. Independent small-table tests enumerate both phases for the individual entries and exits, including same-bin cases and zero thresholds. There were no departures from [the plan](MEAL_ELAPSED_PLAN.md).

In the [demo](https://yj-yu.github.io/human-worldmodel/#world/jets/dwell), select **Compare → Find exact limits** and switch between steps and minutes. The steps download retains its original schema. The minutes download adds `low_steps` and `high_steps`, plus the fixed-table limits `model_low` and `model_high`. Rebuild the minimum and maximum from their own same-bin columns and apply the respective quarter-minute phases. Both downloads use the same sample and time origin. The clock switch is local to this comparison and leaves the body and selected dose unchanged.

[The continuous-time follow-up](MEAL_CONTINUOUS.md) resolves the six ambiguous settings using the simulator's flow equations. The same sample can also be explored by age of the circulating stock in [the 3D view](../../docs/133-body-explorer.md).
