# Same meal, different timing. What transfers across exercise studies?

A response fitted to capillary glucose in Dublin improved on predicting
zero change in two Dunedin timing groups using the printed means. The
early group's small improvement can reverse with rounding or a different
baseline convention. **The sensor-specific fit failed its transfer
criterion.** The capillary fit followed by a fixed 10-minute filter gave
smaller errors than the sensor fit for every Frankfurt schedule.
These are exploratory comparisons of group statistics. They do not show
that any device, exercise time or person benefits from this model.

[Plan before fitting](https://github.com/yj-yu/human-worldmodel/blob/79e39cab1bc59836f2d4a331601a8f8a0d53a3bd/tools/evidence/MEAL_RIDE_PLAN.md)
· [Dublin fit and visit checks](MEAL_RIDE_LOCK.md)
· [External predictions before scoring](https://github.com/yj-yu/human-worldmodel/blob/9dc871518eb5022ca00cfcf3cc67a105a41fabf1/tools/evidence/meal_ride_predictions.json)
· [All estimates and errors](meal_ride_transfer.json)
· [Reporting precision](meal_ride_precision.json)

We knew the Frankfurt results when designing the model. We extracted
the Dunedin outcome table after committing predictions. No outcome from
either site entered the numerical fit. Both comparisons are retrospective.
Neither is an independent replication of a clinical effect.

## Different instruments, different targets

All effects are **cycling minus seated control** in mg/dL. Each arm
had the same planned meal within that study. A time block is an
average over its full interval. In Dunedin a point is a single draw.

**Frankfurt.** 20 people, four conditions. Compare continuous sensor
means on a clock starting with meal completion. The study reported
93.8 W on average. A full 15-minute bout started immediately or 20 min
later, or the same duration was split into three 5-minute bouts. We
placed these at 30, 60 and 90 minutes. These are contrasts of the
rounded Table 2 means.

| Start | 0–30 | 30–60 | 60–90 | 90–120 | Separate 2 h mean |
| --- | ---: | ---: | ---: | ---: | ---: |
| Immediate | −23 | −13 | +2 | −2 | −8 |
| +20 min | −11 | −24 | +10 | +2 | −5 |
| Breaks | −3 | −10 | −6 | −1 | −4 |

The immediate arm's four printed contrasts average −9. The separately
printed two-hour means give −8. Keep the latter for the two-hour
endpoint. The article reports a 95% interval from −14.03 to −3.43
for the immediate two-hour comparison. The reported intervals for
the other two two-hour differences include zero.

| MAE | Immediate | Delayed | Breaks | Equal schedules | Two-hour endpoint |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sensor readout | 9.16 | 9.05 | 4.44 | 7.55 | 5.56 |
| Filtered capillary readout | 6.74 | 7.93 | 3.23 | 5.97 | 2.66 |
| Filtered whole-body difference | 7.91 | 10.09 | 3.63 | 7.21 | 3.99 |
| No change | 10.00 | 11.75 | 5.00 | 8.92 | 5.67 |

The sensor readout predicted −2.90 for the immediate first half hour
and +2.65 for the delayed first half hour. It missed both the size of
the initial drop and, in the latter, the sign. The filtered capillary
alternative missed much of the drop too. Even correcting for each
pre-meal difference, MAE was 7.19 for the sensor readout and 5.68 for
the filtered capillary estimate. We have no evidence that a 10-minute
filter is a physical description of either sensor. Dublin used Libre 2
and Frankfurt used Libre 3. Meal, allocation, processing, schedules and
site all changed together.

**Dunedin.** 38 people in the 15-minute group and 40 in the 45-minute
group, each crossing over between cycling and rest. They ate white
bread. The clock started at first bite. Pedaling at 40 rpm for 10 min at
zero external resistance is well outside the Studio ergometer domain.
Only the seated world supplies glucose. Use an assumed extra oxygen
cost for unloaded cycling as specified in the plan.

| Start | Post-start draws, min | Observed, ordered | Learned, ordered | MAE learned | MAE zero |
| --- | --- | --- | --- | ---: | ---: |
| 15 | 30, 45, 60, 90, 120 | −1.80, −1.80, −1.80, −3.60, −3.60 | −2.13, −0.25, +0.29, +0.07, −0.01 | 2.25 | 2.52 |
| 45 | 60, 90, 120 | −9.01, +5.40, +1.80 | −2.41, +0.33, +0.07 | 4.47 | 5.40 |
| Equal schedules | | | | **3.36** | **3.96** |

Averaging by schedule avoids giving more weight to the earlier group.
At 60 min in the late group, the printed arm means give −0.50 mmol/L.
The article text describes a 0.44 mmol/L reduction (95% CI 0.14–0.74).
The trial found no detectable iAUC difference at either start time.
Both the drop and the following increase are substantially underestimated.
Using the alternate cadence cost shrank the average improvement to
0.09 mg/dL. A gain in this small comparison is insufficient for deployment
as a patient model or for selecting an exercise regimen.

## Robustness

1. **Planned sensitivity checks.** [Full outputs](meal_ride_transfer.json).
   For pooled-figure reads perturbed independently by ±2 pixels, the
   central 95% range for MAE was 3.35–3.37 for capillary and 7.48–7.63 for
   sensor. Refitting the mean of the two appendix curves gave 3.37 and
   7.65. Neither calculation represents uncertainty between people.
   The filtered capillary comparator remained ahead under both lag
   alternatives, the other break schedule and all other planned variants.
2. **Additional checks after scoring.** Using reported Dunedin baseline
   differences changes the early comparison to 1.26 versus 0.72 for
   no change. Replacing only the 60-minute late contrast with the value
   from the text gives 4.11 versus 5.04. We retain the planned analysis.
3. **Reporting precision, after scoring.** Allow means to vary by half
   the final digit independently (0.05 mmol/L for Dunedin and 0.5 mg/dL
   for Frankfurt). For each common control, absolute error differences
   are monotone in each active mean. Their conditional extrema occur at
   endpoints. Optimize the remaining piecewise linear sum over the control
   endpoints and all residual-zero knots. All three Frankfurt schedules
   share each block's control. This calculation uses no extra constraint
   from separately printed two-hour means.
4. The possible MAE gap of capillary fit minus zero spans −0.67 to −0.17
   overall, −0.41 to +0.54 early and −0.94 to −0.89 late. Sensor minus
   filtered capillary spans +1.10 to +2.07 overall. These bounds reflect
   rounding alone. Time points are correlated. Participant-level
   variability, possible noise in exercise dose and sensor traces, and
   the choice of training site remain unresolved.

## Reproduction

Run from this revision with Node and NumPy. The production dynamics
checksum is checked. Changing the simulator requires a new comparison.

```sh
python tools/evidence/meal_ride_fit.py --check
python tools/evidence/meal_ride_transfer.py --check
python tools/evidence/meal_ride_precision.py --check
python tools/evidence/meal_ride_verify.py
python -m pytest -q tests/test_meal_ride.py
```

The verifier uses discrete convolution of geometric impulse responses
and a normal equation solve in place of recurrent filters and augmented
least squares. Both use the same simulator and public means. To compare
all 52 external source means directly with the two XML articles, install
`defusedxml` and keep the files outside the repository.

```sh
dir=$(mktemp -d)
for id in PMC13792078 PMC6267507; do
  curl -fsSL "https://pmc-oa-opendata.s3.amazonaws.com/$id.1/$id.1.xml" -o "$dir/$id.xml"
done
python tools/evidence/meal_ride_verify.py --articles "$dir"
```

For the [Dublin PDF](https://pmc-oa-opendata.s3.amazonaws.com/PMC13830226.1/PMC13830226.1.pdf)
run `pdfimages -f 7 -l 7 -j source.pdf pooled` and repeat for page 25.
Check the hashes in [the digitization file](meal_ride_curves.py). It
contains axis endpoints and every reconstructed marker center in the
2050-pixel-wide source images. Red circles mark exercise in Fig. 2,
blue circles in Fig. A2. We used colored marker centers and the midpoint
of visible symmetric caps for overlapping symbols. Do not expect
the two figures or the published tables to agree exactly.

## Sources and changes

All three articles are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
We digitized, transcribed, converted units, calculated contrasts and
fitted the model. The original authors did not evaluate these models.

- [Merlo, Nolan, Branigan, Holton, Fitzgibbon and Horner (2026), Experimental Physiology](https://doi.org/10.1113/EP093894).
  Figs. 2 and A2, Tables 1, A3 and A5. Replicate exercise and rest.
- [Euring, Niederer, Groneberg and Engeroff (2026), Frontiers in Sports and Active Living](https://doi.org/10.3389/fspor.2026.1979309).
  Tables 1 and 2 and study design. Matched-duration cycling.
- [Reynolds and Venn (2018), Nutrients](https://doi.org/10.3390/nu10111743).
  Tables 1 and 2 and study design. Unloaded cycling.
