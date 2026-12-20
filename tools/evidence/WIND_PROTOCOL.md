# Can a change in airflow predict the change in oxygen uptake?

## Question and scope

Keep the person, gait and treadmill speed fixed. What is the change in steady oxygen uptake when the air comes from the front instead of the back? In the simulator, an imposed speed is known exogenously. No physiological measurement made under the new condition enters the forecast.

This repository commit fixes an exploratory analysis before fitting coefficients or computing external outcomes. It is not a registry entry. We saw both papers' reported effects, the development workbook's variables and coverage, the external dictionary, input layout and counts by speed and direction. The direction of the published association is already known. The question here is the numerical transfer of a simple response learned at a different site. Neither an association with wind nor the quadratic model is a discovery of this project.

## Frozen inputs

* **Development** uses Luciano et al., [paper](https://doi.org/10.1098/rsif.2026.0154), [workbook v2](https://doi.org/10.6084/m9.figshare.30627491.v2), CC BY 4.0 per DataCite. Eight trained male runners walked at 1.5 m/s and ran at 4 m/s in a wind tunnel in Milan. Only the first sheet, `Variable wind speed`, is used. The progression-speed sheet contains overlapping trials. The file `Dataset.xlsx` has SHA-256 `bf8cfccc1cf5ed0e947021276386cfc68405a6ebcb955fae4fcb8374ca84dfaf`.
* **External evaluation** uses Yamashita, Ly, Smallcombe and Havenith, [paper](https://doi.org/10.1152/japplphysiol.00159.2024), [Loughborough workbook v1](https://doi.org/10.17028/rd.lboro.25895398.v1), CC BY-SA 4.0. Keep rows flagged as selected in `RUN` and `WALK`. Speed is in km/h, wind in m/s. Oxygen uptake is in mL/kg/min. Match the same ID, gait, treadmill speed and direction to zero wind. Use finite complete pairs, discard no outliers and impute no missing values. Count people separately by gait. The file `Final Windstudy datafiles 24052024.xlsx` has SHA-256 `10dcf0649b3bf6f9f12be95ad998a4001f347b9ecca0f59c18448454e5968bb8`. Attribute and share any adaptations of this workbook under the same terms. No participant records are distributed.

## Fitting a response

Let `u` be the signed air speed relative to the treadmill, positive from the front. There is no addition of belt speed. For each gait, use a person's measured cost `C` (J/kg/m) at zero wind as the origin. Fit changes `C(u) − C(0)` with zero intercept and separate least-squares coefficients on `u²` for positive and negative `u`. Use all finite nonzero contrasts at that gait, each weighted by the inverse of that person's number of contrasts **on that side**. Use the same fit on signed drag per mass (`D`), stride frequency and duty factor for descriptive mechanical checks. For drag, the physical zero is the origin. Mechanical fits and responses do not enter the oxygen prediction.

Report leave-one-person-out error on each change in Milan. All gaits for the held-out person are excluded. Fit once more on all eight people to predict the other study. Lock the coefficients and prediction code before computing the external errors. No tuning on Loughborough. Compare with a predictor that ignores wind and with a constrained symmetric response `C(u) − C(0) = b u |u|`, fitted per gait by the same rule with equal participant weight over all nonzero contrasts.

Convert a cost change to oxygen uptake by multiplying by `60 × (belt speed in m/s) / 20.5`. This constant oxygen energy equivalent (J/mL) is an approximation. The source measured respiratory exchange ratio. Heat exchange and changes in resting cost are absent from this conversion.

## Primary comparison

Running is primary because all 14 runners have rows under both directions at 0, 2, 4 and 6 m/s. For each person and magnitude `u` in 2, 4 and 6, form a difference of changes

```text
observed = [VO₂(front,u) − VO₂(front,0)] − [VO₂(back,u) − VO₂(back,0)]
predicted = (b_front − b_back) × u² × 60 × belt_speed / 20.5
```

Compute `|predicted − observed| − |observed|` in mL/kg/min. A negative result favors giving the model the direction of airflow. Average the three speeds within participant and then average participants equally, requiring a complete set for the primary analysis. The direction-blind comparator always forecasts zero contrast. Report both mean absolute errors (MAEs) and the difference, the number improved, a paired 95% percentile bootstrap interval over 10,000 resamples of people (NumPy default_rng, seed 1729) and an interval propagating both cohorts' sampling variation by independently resampling people in each and refitting. These intervals cannot capture lab-to-lab heterogeneity. A reduction smaller than 0.5 mL/kg/min in magnitude is modest for this engineering comparison. It is not a clinical threshold.

## Secondary checks and boundaries

* Report the walking result using available matched speeds. Also report by gait and air speed, including sample sizes. Compare each side's individual change against the matched zero condition, signed symmetric predictions and zero predictions. Include bias. The asymmetric model might not improve on a symmetric one.
* Repeat the primary calculation for unadjusted front minus back and for conversion constants of 19.6 and 21.1 J/mL. Report all results regardless of sign, with no selection on error. Align condition coding, input units and group summaries with the workbook. Check the primary estimate independently from raw sheets using a second implementation.
* A wind-tunnel result at two development belt speeds cannot validate outdoors, gusts, altitude, clothing, drafting, crosswind, individual athletic performance, incline, muscle loading, sweat loss, cardiac dynamics, or transient responses. Transfers to the rest of the simulation remain explicit assumptions. The drag and gait predictions have internal checks only.
* Use the learned response only for an explicitly directed flow. Preserve the existing simulation for schedules without it. Runtime bounds, extrapolation warnings, thermal limits and graceful behavior after reaching a modeled capacity are separate product tests. No training or exercise recommendations follow from this study.
