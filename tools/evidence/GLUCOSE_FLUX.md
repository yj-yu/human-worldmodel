# Falsifying the meal model with an independent flow measurement

[World model plan](../../docs/17-action-world-model.md) · [Drink experiments](README.md#gastric-volume-and-motion-on-mri)

## What the new readout measures

`Dynamics.metabolism(run)` repeats the unperturbed scenario with the same clock,
inputs and RK4 solver. It records an extra history only when requested.
No model parameters change. For each available-carbohydrate dose the
tract accounting in grams is

```text
consumed = stomach + small intestine + cumulative intestinal uptake
stomach = solid + liquid
systemic appearance = 0.80 × cumulative intestinal uptake
instantaneous systemic rate (g/min) = 0.80 × 0.06/min × intestinal grams
```

Consumption excludes declared fibre and future bites. Uptake accumulates
mass that has left the simulated intestine. The remaining 20% is unassigned.
One cannot infer a portal, liver or brain concentration from these equations.
The model's availability factor is an assumption shared across all meals.

At each of the four solver stages per minute, we record contributions to
plasma glucose (mg/dL) and circulating insulin (µU/mL). Combining them with
weights 1, 2, 2 and 1 divided by 6 gives the change during the preceding
minute. Index 0 has no preceding interval. Glucose terms are direct appearance,
relaxation to baseline, insulin action, exertion, the optional extra walking
effect, attenuation above 180 mg/dL, a low-glucose buffer and stress. The
two insulin terms are response and decay. The high-glucose term is an
empirical sink and has not been validated as urine glucose. The signs are
components of one equation. Removing one event and rerunning can have a
different effect because later terms respond in turn.

The integrated glucose appearance multiplied by 1.88 dL/kg × body mass
and divided by 1,000 must equal the change in systemic grams. This
identity is checked independently of the capillary or plasma fit. The
instantaneous rate at t and the mean rate over [t−1,t] differ.

## Public experiment

- [Edinburgh et al. 2018](https://doi.org/10.1152/ajpendo.00163.2018)
  ([full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC6293167/)).
  Randomized crossover in 12 active young men with three visits each.
  A porridge breakfast (65 g carbohydrate, 11 g fat, 19 g protein) or
  fasting preceded 60 minutes of rest or cycling at 50% peak power.
  Breakfast began 180 minutes before the 75 g oral test. The glucose drink
  supplied 73 g glucose and 2 g labelled glucose. The authors fitted
  glucose and enrichment series before deriving the appearance rates.
- [University of Bath archive, Edinburgh et al.](https://doi.org/10.15125/bath-00608),
  [2019 release](https://researchdata.bath.ac.uk/608/), CC BY 4.0.
  Changes consist of selecting protocol columns, aligning the three visits
  by participant, converting units and summarizing rates and discrepancies.
  No participant rows, direct article graphics or workbook are embedded.

## Plan before scoring the production equations

This is an exploratory comparison. The published results and group means
in the public sheet have already been inspected. We record the choices
below before comparing simulator predictions to those observations.

1. Verify the workbook and the archive guide by SHA-256. Require one complete
   record for each of the three conditions per participant. Check sheet
   headings, units, ten-minute sampling and visit pairs before aggregation.
   Use FQ–GC for OGTT-derived plasma appearance (g/min), HV for total
   OGTT-derived appearance (g) and S–AE for plasma glucose (mmol/L).
   Retain all 12 participants. The total rate of appearance also includes
   endogenous sources and is a different variable.
2. Primary model is the unchanged 75 g glucose-only drink at 2.5 kcal/min.
   Drinking time is unspecified. Assume five minutes, examine 1 and 10 min,
   and check 1 and 4 kcal/min for sensitivity. Compare a GI 1 solid meal of
   the same mass and duration, zero, and constant appearance of 60 g over
   120 minutes. These are simple benchmarks, not physiological fit targets.
   Compute the contribution of the labelled test drink alone. Background
   porridge uptake must not be attributed to it.
3. Compare instantaneous appearance at +10 to +120 min, every 10 minutes.
   Average absolute errors within each participant and condition first,
   then equally over conditions and participants. For model differences
   resample the 12 people as intact crossover blocks, 5,000 replicates,
   NumPy `default_rng(42)`, percentile 2.5 and 97.5. Report the rate and
   first peak of the group mean on the same grid. Do not count repeated
   times as independent people.
4. Separately compare cumulative appearance at 120 minutes with the
   archive summary HV and a trapezoidal integral over all 13 samples.
   HV agrees with the rounded text of the publication, while the
   trapezoidal areas are around 5% higher. The archive does not explain
   the discrepancy. We do not replace one by the other or force agreement.
5. Secondary comparison uses plasma glucose change from each visit's
   pre-drink sample (18.0182 mg/dL per mmol/L) and the corresponding
   model change. Replay the full schedule using a common profile based on
   group means. Use the mean of all pre-breakfast glucose samples, group
   mean body mass, age, height, peak power and the 11 recorded fitness
   estimates. Approximate breakfast GI by 0.69 (the oats value in the
   paper). Use 10 min for breakfast, a common 08:00 start and default
   unreported model parameters. These are group inputs. There is no fitting
   to the measured trajectory, no insulin-unit conversion and no claim
   that the parameter set describes an individual.
6. The fixed model makes a testable prediction of exactly zero difference
   in test-drink appearance between arms. Exercise changes other terms of
   the plasma equation. Report paired arm differences in the archived
   totals. The paper's adjusted pairwise tests do not establish a
   significant difference between breakfast plus exercise and either
   alternative at 0.05. Any new interval is descriptive and unadjusted.
   No inference from a glucose solution to solid foods is warranted.
