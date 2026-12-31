# Does a meal–cycling response learned at one time travel to another?

Exploratory, retrospective analysis, 2026-12-31. This record precedes
fitting the response and computing external prediction errors. We have
read the Dublin curves, checked approximate digitization against the
appendix, and **seen the Frankfurt results**. We selected the studies
and model with this knowledge. For Dunedin we retrieved the article
and inspected its design, sample details and table captions. Defer
extracting the outcome table until after committing the model, scripts
and all external predictions. This is a different low-load regime.
No prospective registration, participant-level validation or advice.

## One counterfactual

Predict the group **difference** in mg/dL between a given cycling
schedule and sitting after the same meal. Zero means no effect, and
a negative number means lower glucose after cycling. Estimate two
different signals, capillary glucose and interstitial sensor glucose.
Neither is a personal forecast. Do not change the shared solver, its
renal accounting or any earlier result with these estimates.

Use three open articles under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
All source curves or tables used here are transformed group statistics.
Credit their authors and link the articles and license in the release.

1. **Training.** [Merlo et al.](https://doi.org/10.1113/EP093894),
   University College Dublin, 12 completers with two visits of each kind.
   Read mean marker centers in Fig. 2, using midpoint of symmetric
   error-bar caps where symbols overlap. Record pixel coordinates,
   axes, extraction and source hashes. In each panel subtract rest
   from exercise for the reported changes from fasting. Convert mmol/L
   with factor 18.0156. Check time 60 and trapezoidal signed area over
   120 min against Table 1 and replay the two pairs in Fig. A2 against
   Table A5. The pooled and appendix curves already show discrepancies.
   Do not adjust individual points to force agreement.
2. **Sensor test.** [Euring et al.](https://doi.org/10.3389/fspor.2026.1979309),
   Frankfurt, 20 adults, four conditions per person. Use the rounded
   Table 2 means, subtract control separately in each of four consecutive
   30-minute blocks per active condition. Compare the separately printed
   two-hour means as a secondary check. Avoid deriving individuals or
   paired variances from arm summaries.
3. **Fingerstick test.** [Reynolds and Venn](https://doi.org/10.3390/nu10111743),
   Dunedin, two timing groups (38 and 40) with within-group crossovers.
   Use Table 2 active minus seated means converted to mg/dL at every
   recorded follow-up strictly after starting exercise up to 120 min.
   Keep timing groups separate. Preserve any text/table inconsistencies.

## Clocks and inputs

Simulate at one-minute resolution from first bite using the Studio
dynamics at [1165aebc](https://github.com/yj-yu/human-worldmodel/tree/1165aebc610785ffc01e7b5b20e137bfe997e744).
Use 08:00 unless specified, a single uniform meal over the allowed
eating time, GI parameter 0.65, other unreported fields at Studio
defaults, mass 70 kg when unknown. These are conventions. Use listed
macronutrients without reconstructing them from energy. Dublin Table A3
reports 225 kcal versus 190 + 135 listed separately. Frankfurt lists
729 kcal alongside 99 g carbohydrate, 12.9 g protein and 8.12 g fat.
Do not add 42.7 g glucose to reported carbohydrate.

- Dublin, age 21.3, peak oxygen uptake 43.6 mL/kg/min, carbohydrate
  62 g, protein 3 g, fat 7 g over 10 min. Use minutes after completion.
  Start at 30 and ride 30 min at a proxy gross oxygen cost of
  1.10 × 21.1 mL/kg/min from the reported first ventilatory threshold.
  Convert to power with the Studio cadence-unspecified equation
  `W/kg = (cost − 7) / 10.8`. Neither mass nor power was observed here.
- Frankfurt, age 27.1, 71.2 kg, 173 cm, 15 min meal as above. Use
  minutes after completion. Ride at 93.8 W for 15 min starting at 0
  or 20, or 5 min each at 30, 60 and 90. Break onset is an assumption.
  Use trapezoidal time averages on the exact block boundaries.
- Dunedin, ages 21.4 and 22.3, 50 g available carbohydrate in white
  bread over 10 min. Times here start with the **first bite**. Cycle
  at 40 rpm, zero external resistance, for 10 min starting at 15 or 45.
  This is outside the simulator's power and cadence limits. Use only
  the seated glucose trajectory and assume 3.5 mL/kg/min extra for
  unloaded pedaling. Never replace zero with the minimum 50 W.

## Fixed response model

At each minute use the glucose concentration G in the **seated** run
at the left endpoint. Set drive to zero off the bicycle. On it, use

```text
d = (3.5 + 10.8 × W/kg) / (1.10 × 21.1 − 3.5)
u = clip(d, 0, 1.5) × clip(G / 120, 0.5, 1.5)
```

This assumes proportional availability of glucose, a linear workload
term and a bounded drive. It does not measure muscle uptake. Filter u
with a 4-min low-pass state and eight serial 8-min states. All start
at zero. Each update adds `(1 − exp(−1/τ)) × (input − state)`.
Use the previous state of the preceding stage as input for stages
2–8. Take the fast state and stages 2, 4, 6 and 8 as features. The
states make both onset and recovery possible, including changes in
sign. They have no anatomical labels.

Fit one five-weight linear readout per signal to all post-onset Dublin
samples through 120 min, no intercept. Minimize the sum of squared
errors in mg/dL plus 0.10 times the squared coefficient norm. Retain
sign and magnitude without outcome clipping. Fit once using the
pooled figure. Report apparent fit and both directions of a separate
first/second-pair exercise in Dublin. The repeats are the same people.

Compare to zero, to the fixed Studio cycling-minus-rest trace when
supported, and for sensor glucose to an exponential filter of the
learned capillary effect. For the Studio sensor proxy filter its
glucose difference likewise. The filter starts at zero and uses a
10-min time constant with the preceding minute as input. This
simplified lag has no device-specific calibration.

## Decision and sensitivity

Primary descriptive endpoint per instrument is the mean of the
within-schedule mean absolute errors, equal weight to each schedule.
Report signed error, individual schedules, means, directions, every
target and prediction. A transfer gain for the sensor requires smaller
primary error than zero, filtered Studio and filtered learned capillary
estimates, and smaller error than zero on **each** schedule.
For capillary require smaller error than zero overall and at each
timing. No combined score and no participant sampling intervals for
these correlated group means. Never promote the fit into the shared
whole-body equations in this study.

Report separate checks without choosing among variants using test
errors. Refit on the average of Fig. A2, on Fig. 2 centered at 30 min,
and with constant availability (u = clipped d). Perturb every nonzero-time
marker independently by uniform ±2 pixels for 1,000 refits (NumPy PCG64,
seed 20261231). Report central 95% spread of errors as sensitivity to
reading the plot only. Check unknown training mass at 55 and 85 kg,
a shorter five-minute training meal, and passive lags of 5 and 15 min.
For Frankfurt check breaks starting at 25, 55 and 85, and contrasts
adjusted by published baseline differences. For Dunedin check an
unloaded cost of `0.0000076 × 40³` from the cadence equation extrapolated
outside its supported range. Keep the original analysis visible.
