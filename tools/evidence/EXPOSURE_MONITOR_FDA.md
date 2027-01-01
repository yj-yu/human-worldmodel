# A day-one plasma update in five FDA trial graphs

[Plan 1b11596a](EXPOSURE_MONITOR_FDA_PLAN.md) · [Readings and code](exposure_monitor_fda.py) · [All estimates and sensitivity counts](exposure_monitor_fda.json) · [Prior comparison](EXPOSURE_MONITOR.md)

The two primary fed trial curves pass the locked rule on common
34 and 48 h means. **Every primary estimate with both added samples
is still too high.** Two of the three transfer curves change rank
with integration order. These are low-resolution estimates from
previously inspected graphs. They are insufficient for clinical
prediction, equivalence assessment, efficacy or safety decisions.

## Which readings were used?

The [source notes](EXPOSURE_FORMULATIONS.md#sensitivity-and-provenance)
give the FDA reviews, legends, event amounts, sample counts, registry
links and averaging caveats. Verify each SHA-256, page object, size,
registration, analyte and clock before using any point. All five
first exposure windows are after food. Take the previous 1, 2, 6, 12
and 24 h marker heights. Preserve the same dosage and prior meal
assignment. Use reference filtration. No added fitting.

| Registered trial | Coexposure and marker | 34 h | 48 h | 72 h | ng/mL per vertical pixel |
|---|---|---:|---:|---:|---:|
| [1276.15](https://clinicaltrials.gov/study/NCT02230995) | Metformin XR, filled reference | 8.16 | 3.50 | 1.31 | 0.37 |
| [1276.28](https://clinicaltrials.gov/study/NCT02266472) | Metformin XR, filled reference | 3.26 | 1.46 | — | 0.19 |
| [1275.3](https://clinicaltrials.gov/study/NCT01189201) | Linagliptin, red fed | 9.04 | 3.88 | 1.29 | 1.29 |
| [1361.3](https://clinicaltrials.gov/study/NCT03259490) | Triple, black fixed | 8.82 | 3.64 | 1.07 | 0.43 |
| [1361.11](https://clinicaltrials.gov/study/NCT03629054) | Triple, black fixed | 3.72 | 1.61 | — | 0.17 |

Values are ng/mL, converted from nmol/L by 0.45091. The registered
time after 24 h is **34 h**. The 10 mg panels end at 48 h although
the registry lists a 72 h draw. No inferred 72 h concentration or
overlapped open marker. For the two primary graphs the precise
averaging convention is unclear. In 1275.3 the caption specifies
mean. In the two triple formulations the curves are geometric
means. Keep them separate in the transfer table.

For the dark circles use the same filled-disk contrast reading as
for the early points. For red squares take the centre of the nine
filled rows excluding the joining lines. For 1275.3 the horizontal
fit to early markers (9.95 px/h) drifts by more than the registration
tolerance at 48 and 72 h. For later **clock checks only**, use the
actual full-width x ticks at 298 + 10 × h. The original early time
assignments, vertical axis and conversion are unchanged. One pixel
moves the final red point to zero. This sensitivity drops it from
log metrics while retaining it in the absolute score.

## Results at the common two times

Use absolute error in ng/mL, then exp(mean absolute log ratio). Average
times and then trials equally. The main forecast adds 12 and 24 h
to 1, 2 and 6 h and updates a wider distribution of conserved paths.
Rescaling adjusts the height of the original forecast to the known 24 h
observation. No future value enters either update.

| Trial or pool | Original MAE / factor | Rescaled | Main |
|---|---:|---:|---:|
| 1276.15 | 2.765 / 1.515 | 1.396 / 1.273 | 0.867 / 1.175 |
| 1276.28 | 0.907 / 1.411 | 0.505 / 1.237 | 0.269 / 1.125 |
| **Primary** | **1.836 / 1.462** | **0.951 / 1.255** | **0.568 / 1.150** |
| 1275.3 | 2.079 / 1.358 | 1.358 / 1.243 | 0.780 / 1.147 |
| 1361.3 | 0.636 / 1.143 | 1.394 / 1.269 | 0.735 / 1.137 |
| 1361.11 | 0.144 / 1.073 | 0.427 / 1.191 | 0.199 / 1.086 |
| Transfer | 0.953 / 1.185 | 1.060 / 1.234 | 0.571 / 1.123 |
| All five | 1.306 / 1.289 | 1.016 / 1.242 | 0.570 / 1.134 |

* In 1276.15 at 34 h, the original, rescaled and main forecasts are
  11.49, 9.66 and 9.02 ng/mL vs 8.16 observed. At 48 h the main
  forecast is 4.37 vs 3.50. All four primary residuals are positive.
* In the primary trials a wide prior alone gives 3.066 / 1.741.
  Adding only 12 h gives 0.541 / 1.118 and only 24 h gives
  0.478 / 1.124. Both beat the main method. The narrow prior with
  both draws gives 0.811 / 1.165. Using the last level alone gives
  9.285 / 3.547 and continuing the last log slope 1.141 / 1.629.
* Including the three 72 h readings, the five-trial MAE goes from
  1.090 to 0.528 and factor from 1.340 to 1.190. At 72 h alone the
  main factor is 1.471. The final observations merit less confidence
  because they are close to the axis.
* With five quadrature nodes per dimension, primary MAE goes from
  2.416 to 0.463 (rescaled 1.011) and factor from 1.614 to 1.119
  (rescaled 1.272). In the triple panels the MAE comparisons reverse
  to 2.020 → 0.785 and 0.655 → 0.204. Treat the apparent harm in
  both panels at order three as numerically unstable.

## Graph reading test

Within each trial vary each of seven y coordinates independently by
−1, 0 or +1 pixel, retaining identical readings for every method.
This gives 2,187 cases per trial and 4,782,969 paired primary cases.
Repeat with −2, 0, +2 pixels. Negative differences favor the main
forecast. In the JSON the four columns are MAE and mean absolute
log error differences against the original, then the same two
differences against rescaling. A log score difference is on the
natural-log scale.

| Displacement | MAE vs original | MAE vs rescaled | All primary criteria met |
|---|---:|---:|---:|
| One pixel | −1.395 to −1.141 | −0.408 to −0.357 | 4,782,969 |
| Two pixels | −1.524 to −0.882 | −0.432 to +0.032 | 4,605,822 |

For the two-pixel comparison all scenarios improve both pooled metrics
vs original. Only 4,605,822 preserve the lower log error vs rescaling.
Separately moving both primary zero lines together by one pixel in
either direction preserves the comparison. The trial-specific counts
in the other three studies are far less stable. These are deterministic
perturbations of published graphs. They do not sample people or a
known reading-error distribution.

## Reproduction

Use the external folder for verified public PDFs. The registry switch
rechecks the registered schedule over HTTPS. Repetition offline needs
only the PDFs and removal of the two optional network switches.

```sh
python -W error -m tools.evidence.exposure_monitor_fda /tmp/fda-fed --fetch --registries --out /tmp/monitor-fda.json
python -m pytest -q tests/test_exposure_monitor_fda.py
```

The subsequent [higher resolution integration audit](EXPOSURE_INTEGRATION.md)
revisits the reversal using eight scrambles. It preserves these original
results and the distinction between integration error and reading error.
