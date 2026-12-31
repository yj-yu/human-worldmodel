# How well does the original glucose model capture brief stair bouts after a meal?

[Fixed simulator](https://github.com/yj-yu/human-worldmodel/commit/cfbf4152260dceaaefcb3f9e7016a1ba7efc5461) · [Executable forecast](meal_stairs_prior.cjs) · [Frozen predictions](meal_stairs_prior.json)

## Timing of this check

The title of [Moore et al., 2024](https://doi.org/10.1016/j.jesf.2024.03.004) gives the direction of the result. We selected the study for its mixed meal, multiple bout durations and venous measures. We read the methods, Table 1, figure identifiers and licence. At this point we have not inspected the numerical study outcomes or the figures. This is a documented check against a published experiment. It cannot give a blinded estimate of prospective performance. The SHA-256 of `PMC10987319.1.xml` from the public PMC archive is `90cfaf49f06913b2c7ba619530aa74160dcf25d9d69a031ff66a9c39e279ef9c`.

## Fixed prediction

Use a representative profile based on the 31 participants' averages in Table 1. Age 23.7 years, mass 69.6 kg, height 170.7 cm and fasting glucose 91 mg/dL. Start the meal at 09:00. Use the existing defaults for all other inputs. The model starts insulin at 6.5 μU/mL, whereas the paper reports a group fasting value of 14 μU/mL. Evaluate changes without tuning an intercept.

- Use 650 kcal with 53% carbohydrate, 33% fat and 14% protein. Convert with 4, 9 and 4 kcal/g respectively. The trial allows up to 15 minutes for eating. Set the main run to 15 minutes with the simulator's default glycemic index of 0.65. The paper gives no measured index, fibre dose or individual ingestion curves. Model an even rate with no additional fibre subtraction.
- Every exercise bout ends 28 minutes **after the last bite**. Compare sitting with 1, 3 and 10 minutes of repeated ascent and descent. The rise was 150 mm and subjects selected 90–110 steps/min. Use the centre of that range and a 300 mm illustrative tread. Assume equal numbers of rising and falling steps. Omit landings and turn time.
- The target oxygen cost in mL/kg/min is `3.5 + cadence × (0.1 × tread + 1.8 × rise × (1 + 0.33)/2)` with distances in metres. This combines the horizontal component of level walking with positive and negative vertical coefficients suggested by the [1.33 factor in the ACSM bench-stepping formula](https://doi.org/10.21037/jtd.2020.03.13). That formula counts complete bench cycles and has a different horizontal component. Its 1.33 factor does not identify a separate descent curve. Splitting the vertical cost and using tread travel are hypotheses. No effort measurements from the meal experiment are used.
- Pass the equivalent MET demand through the existing general workload field (`lift`) for this numerical comparison. Keep its ordinary cardiac and glucose time constants. Once an explicit stair event is available, require it to reproduce these glucose and insulin forecasts. The generic workload supplies no stair motion, height change or step count.
- Repeat with one change at a time, using 90 and 110 steps/min, a five-minute meal or glycemic index 0.50 and 0.80. Preserve every setting. Never choose a sensitivity setting by its outcome.

## Primary contrast

For each arm, compute the change from pre-meal baseline at 30 minutes after the last bite. Subtract the sitting change from each exercise change. Use all three signed differences. Equal-weight mean absolute error on these glucose contrasts (mg/dL) is the primary metric. Compare with predicting zero contrast for every duration. Repeat as a secondary analysis for insulin (μU/mL). Report both the absolute changes and the differences where the source permits. The fixed model predicts the following exercise-minus-sitting differences.

| Minutes | Glucose (mg/dL) | Insulin (μU/mL) |
| ---: | ---: | ---: |
| 1 | −2.115 | −0.508 |
| 3 | −4.342 | −1.592 |
| 10 | −10.171 | −6.829 |

For each outcome prefer the fixed model only if the mean absolute error is lower than the zero-contrast baseline and at least two of three individual absolute errors are lower. If numerical group means or direct contrasts appear in the text, prefer them and check the plotted means for consistency. When only a chart is available, record the plot coordinates, describe the extraction and propagate at least one pixel of uncertainty on each ordinate. Withhold a verdict if ambiguous units, missing values or chart precision can change it. Treat rounding of text as half of the last printed unit.

The three contrasts share people and the control. Do not interpret their variation as between-person uncertainty. Do not treat [a closely related 2022 capillary study](https://doi.org/10.1016/j.metop.2022.100200) as an independent replication. The same investigators report a nearly identical protocol. New calibrations after viewing outcomes require a new test. No interpretation as dosing, treatment or an individual's expected response.

```sh
node tools/evidence/meal_stairs_prior.cjs --check
```
