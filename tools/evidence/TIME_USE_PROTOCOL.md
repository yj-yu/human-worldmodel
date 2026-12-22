# Does knowing how long an activity has lasted help predict the next quarter hour?

## Frozen comparison

This internal analysis plan predates fitting and computing test statistics. We checked file availability, headers, codebooks and the shutdown notice first. It is a repository record without formal registration.

A household simulation has a clock and a diary. Does an estimate of elapsed time improve the probability it assigns to the **observed activity 15 minutes later**, over and above today's clock, day type and present activity? We test a population forecasting model, separately from the apartment controller. The survey has no simultaneous physiological measurements. We cannot establish how an action changes a person's health, or what particular action someone should take.

### Data and units

Use the [BLS American Time Use Survey public files](https://www.bls.gov/tus/data.htm). Train on 2022–24 pooled and evaluate once on 2025. Restrict to respondents aged at least 18 using respondent and roster line numbers. Join on case within year, use a positive final weight and require a complete 1,440-minute diary. Report exclusions. Never carry a person across the 04:00 boundary. The [2025 fieldwork gap](https://www.bls.gov/tus/notices/2026/october2025shutdown.htm) runs from September 30 through November 11. Do not impute these dates. Use diary weights `TUFINLWGT` scaled to mean one among included adults within each year. Keep the weekday or weekend of the diary day, including after midnight.

Convert primary activities to half-open intervals using `TUACTDUR24` and check `TUCUMDUR24`. Use the following mutually exclusive classes. The [guide](https://www.bls.gov/tus/atususersguide.pdf) and [2025 dictionary](https://www.bls.gov/tus/dictionaries/atusintcodebk25.pdf) specify when location was collected.

| Class | Six-digit activity code or prefix | Location |
| --- | --- | --- |
| Sleep | 010101 | Unobserved |
| Eating or drinking | 1101 | Home or yard, `TEWHERE=1` |
| Household activities | 02 | Home or yard |
| Work or education | 05, 06 | Home or yard |
| Leisure and socializing | 12 | Home or yard |
| Participating in sport, exercise or recreation | 1301 | Home or yard |
| Other | Remainder, including private care, unknowns and activity outside the home | Any |

Take 95 origins per complete diary, every 15 minutes from 04:00 through 03:30. Define the target by the class at the instant 15 minutes later. Include excursions into Other in both the training and test sets. Pool adjacent equal classes. Track the minutes since the last **observed change of class**, with a separate left-censored category until the first such change. Never use eventual episode length or the next diary entry as features. A scheduled exercise bout or the length of a game visit must not leak into the forecast.

### Nested models

1. **Clock** estimates the target mix by diary day type and quarter hour, adding one unit per class. A **current class** comparison pools across clock bins with the same smoothing.
2. **Clock and class** fits a separate seven-way distribution for each clock bin, day type and current class. Shrink the weighted counts toward the current-class comparison with 24 additional observations.
3. **Elapsed** retains the previous model's conditional distribution over destinations on changing class. Refit the log odds of change for each current class with an intercept per clock and day-type cell and an additive offset per elapsed bucket. The buckets are 0–14, 15–29, 30–59, 60–119, 120+ minutes and left-censored. Retain the same 24 pseudo-observations on the intercepts, without offsets. Add 25 times half the sum of squared offsets to the weighted binary negative log likelihood. Fix all choices before evaluation.

### Measurements and decision

The primary contrast is **Elapsed minus Clock and class**, in weighted mean natural log loss per origin over all classes in the later year. Negative favours elapsed time. Calculate paired differences by diary and resample whole diaries with replacement 10,000 times using NumPy PCG64 seed 73015. Keep weights inside the ratio. Report a central 95% percentile interval. This measures sensitivity to the sampled diaries with a fixed fit. It does not reproduce BLS survey-design variance or training uncertainty.

Also report Brier score (sum of squared class errors), top-one accuracy, conditional change probability and performance at changes, and contrasts stratified by current class. Repeat the primary comparison excluding sleep and Other at the origin. Shift all origins and targets seven minutes later as a separate sensitivity to heaped reports. Retain the preceding clock bin, recompute elapsed time from observed past minutes, and never refit. Secondary contrasts are descriptive.

Only enable an elapsed-time cue in the apartment if the primary interval lies below zero and the two sensitivity point estimates are negative. Otherwise retain the simpler model if it beats Clock and label the duration test inconclusive or unfavourable. Keep the existing goal controller as default. If the population model is exposed, display the category Other, the reference population and the difference between a statistical forecast and the chosen game action. No individual diaries or case identifiers may enter the application or repository.
