# Can the preceding minute of oxygen uptake help explain pulmonary CO₂ output?

**Analysis plan fixed before estimating gas errors.** This is a public
secondary analysis for a simulated adult. We have inspected the protocols,
table columns, units, marker vocabulary, number of records per file and
clock continuity. We have not fitted the rules or computed performance.
The release must contain only code, fitted coefficients and group summaries.

## Distinguish two tasks

1. **Primary, conditional reconstruction.** If the simulation supplies the
   present minute's pulmonary oxygen uptake U, can the preceding U help
   estimate this minute's carbon dioxide output C? The device measured
   both fluxes in mL/min. An estimate given the current U is a nowcast.
   It cannot establish future prediction, energy substrate, arterial
   values or the accuracy of the simulator's oxygen estimates.
2. **Secondary, actual look-ahead.** Predict C one full analysis bin ahead
   using only the preceding minute's C and U. No value from the target
   minute may enter that prediction. This is a separate fit and comparison.

Respiratory exchange at the mouth during changing effort can lag metabolic
demand. A lag could also reflect the instrument, filtering, speed changes
or unobserved context. No causal or mechanistic identification is possible.

## Two fixed data releases

* Development and leave-one-identifier-out testing use Biancardi, Bona,
  Parada et al. (2025), [lateral walking](https://doi.org/10.60895/redata/gxgohs).
  REDATA file 2307, 51 files, 24 source participant codes. SHA-256
  `8eaf2e099535c82f58ee183f20b347c290fda9680e4bf2cea7c62ddd244d2919`.
* Transfer without refitting uses Torres, Biancardi, Fábrica et al. (2025),
  [walking and tango at self-selected speed](https://doi.org/10.60895/redata/mzjkha).
  REDATA file 2273, 17 files and 17 codes. SHA-256
  `ca5d15bd52d377b058a162e7dd3fdcd23d30791370c934d7b531a05c337774b9`.
* Both [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Analyze all phases together without interpreting markers, demographics,
  dates, geography or activity labels. No cross-study matching. Codes
  group repeated files **within** a release only. Overlapping authorship,
  equipment and possible participants preclude a claim of independent
  sites, a population sample or independent people across releases.

## Data reduction

Use `parsed_data.data_table.records`. Parse elapsed h:m:s. Split whenever
the clock decreases. For ties use the first reading. Use adjacent elapsed
times only. Each breath at time t represents the preceding interval. Drop
the first row and intervals longer than 15 s. Accept finite positive U
(VO2) and C (VCO2). No clipping. Place t in the one-minute bin (60k,
60k+60] from protocol time zero. Truncate the interval at the bin's
left edge. Never reach forward for a breath after the end of a bin. No
breath is used in two bins. Keep bins with at least 45 s covered and at
least eight accepted intervals. Use duration-weighted mean fluxes. Keep
only adjacent pairs of valid bins in the same file and monotone segment.
No interpolation of missing minutes or concatenation across files.
Count all exclusions. If fields are structurally inconsistent, describe
any repair before looking at errors. Sensitivity repeats the whole pipeline
with (i) a 30 s offset and (ii) equal-breath rather than time weights
using the same eligible bins. Keep these separate from the main result.

Weight each code equally, then each eligible file for that code equally,
then each eligible pair in that file equally. Use the same weighting in
fitting, measuring errors and reporting paired differences. Never split a
code between training and test folds. Files with no eligible pair cannot
enter these averages. If a subset is shown, renormalize at all levels.

## Rules, fixed before estimation

Fit nonnegative linear rules by weighted least squares through the origin.
For two inputs solve the full unconstrained model when admissible and
compare both boundary optima and zero. No hyperparameter search.

| Task | Rule | Inputs to estimate C(t) |
|---|---|---|
| Conditional | illustrative constant | 0.85 U(t) |
| Conditional | fitted ratio (primary comparator) | a U(t) |
| Conditional | lag | b U(t) + c U(t−1) |
| Forecast | persistence (primary comparator for forecast) | C(t−1) |
| Forecast | prior C alone | d C(t−1) |
| Forecast | prior U and C | e U(t−1) + f C(t−1) |

Report absolute error, bias (estimate minus observation) and root mean
square error, all mL/min. The primary contrast is **lag MAE minus fitted
ratio MAE on the untouched walking/tango release**. Negative favors lag.
The secondary forecast contrast is prior U and C minus persistence.
For both give number of codes improved, the range on omitting one test
code from the average and descriptive 95% intervals from 10,000 paired
resamples of code means with seed 20873, conditional on the fitted folds.
These are summaries of sampled codes without refitting, not confidence
intervals for a population. Also report primary performance on development
holdouts, and subgroups of paired bins with U rising by at least 20%,
falling by at least 20%, and the remainder. These are outcome-time
subgroups, not forecast inputs. Suppress estimates below five codes.
Report coefficients for the development fit. Use a lag default for the
new gas view only if MAE falls and a strict majority of codes improves
both internally and in transfer. Otherwise keep it as a comparison.
Existing whole-body workload, heart rate, glucose, heat, room and ventilation
calculations must not change as a consequence of this experiment.

## Separate physical consistency check

Without learning any additional parameters, reconstruct mixed expired
fractions assuming dry ambient O₂ 20.93%, CO₂ 0.04%, fixed pressure
760 mmHg, water vapor pressure 47 mmHg, 37 °C gas and conservation of
inert gas over the interval. Convert observed VE (L/min, assumed BTPS)
to dry standard mL/min E by multiplying by 1000 × (760−47)/760 ×
273.15/310.15. For inspired volume I = E + U − C, expired mole fractions
are (0.2093 I − U)/E and (0.0004 I + C)/E. Compare to observed FeO2 and
FeCO2 in percentage points using available rows with positive VE and
both fractions between 0 and 100. Recompute averages on these common
intervals, weighting the observed fractions by expired volume, with
the same coverage and count limits. Compare measured C to the conditional
lag estimate as two inputs to this balance. Report missing coverage and
invalid predicted mixtures. No inference about end-tidal gas or blood
saturation follows. Device estimates are interdependent and the exercise
files cannot independently establish this identity or calibrate altitude.
