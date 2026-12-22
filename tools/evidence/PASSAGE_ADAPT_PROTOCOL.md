# Which part of a transferred meal response needs to be learned again?

**Exploratory diagnostic written after [the two-device scores](prefix_devices.json), before computing these decompositions or fitting local corrections.** In 264 matched CGMacros breakfasts the Brno model benefited from the additional +10 reading but had higher root mean squared error than zero change. We have seen other CGMacros results including order, composition contrasts and repeated meals. This analysis can generate hypotheses. A new cohort is needed to test them. No coefficients fitted to these data go into the product.

Keep the exact [windows, sensors, guard period, change target and weights](PASSAGE_DEVICES_PROTOCOL.md). Use the same archive, 34 participants and six target endpoints. Use d for time index, x for the source CGM channel and y for the change on the scoring channel. At each time the endpoint and recent frozen forecasts are e and r. Use both sensor directions. Compare forecasts on the **same held-out person**, averaged over horizons, then starts within person, then people.

## Diagnose the error without claiming the diagnostic is a forecaster

For the zero, endpoint and recent methods report the following identity separately by input/target direction, with equal weight per person at each horizon.

```text
MSE = mean_d ( E[forecast − y]² + Var[forecast − y] )
```

In this display the first term means the square of the mean error. The variance uses the population denominator. Report both terms, observed and predicted mean change by time, and their averages over the two crossed directions. The decomposition uses evaluation outcomes. It estimates where the error lies and cannot be used at issue.

## Learn on other people

Train every correction from scratch omitting one participant entirely. **Only one device supplies readings and outcomes for each training fit.** Use that same device for the held-out person's inputs. Score the resulting forecasts against its own and the other simultaneous device's change. Do not recalibrate against the scoring device. In training, weight people equally and starts equally within person. For the stratified means below, normalize these original weights within a stratum. Never use later meals of a held-out person, identifiers, group labels, the other device or realized timing as model inputs.

1. Use the average change at each horizon from the other participants. Compare the same average calculated separately for the four observed recipes. These are intentionally strong study-specific references. They cannot predict an arbitrary new meal.
2. Add the mean training error correction E[y − r] to the frozen recent forecast at each horizon. Repeat within recipe for endpoint and recent. Compare to the respective mean-only references. This separates a stable mean shift from the value of the transferred variations around that mean.
3. Directly learn a linear response on this study's training people. Use four unpenalized recipe intercepts, latest CGM centered at 110 and divided by 25, and change from premeal to +15 divided by 20. In the second model add the difference from +10 to +15 divided by 10. Use one regression per time, weighted mean squared error for change divided by 25, plus 0.01 times the squared slope norm. Include the same recipe intercepts in both. Do not search over penalties or feature sets.

The main diagnostic contrast is **crossed MSE of the recipe-corrected recent model minus the recipe mean alone**. This compares a frozen world model's variation across starting states with a template after correcting both to the same training means. Report the direct models with and without the recent change against that reference and each other. Also compare zero change, frozen recent, the training average, mean-corrected recent, recipe-corrected endpoint and recipe-corrected recent on matching cases. Report root mean squared error and mean absolute error, plus paired MSE differences, 95% percentile intervals with 10,000 fixed-prediction person resamples (default_rng 38141), and number of participants with lower error. Show the main contrast by direction as well as pooled.

Check that held-out source and target outcomes cannot enter predictions, the two sensors remain isolated, the weights sum to one, and the decomposition and regression identities hold. No deployable procedure is chosen from this study. Paired intervals omit shared training uncertainty. Differences in drink order, site, interstitial processing and coverage may affect findings. This is a noncommercial research comparison using [CGMacros 1.0.0](https://doi.org/10.13026/3z8q-x658) under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Keep source data, subject outputs and fitted corrections private. Release only code, assumptions and aggregate diagnostics.
