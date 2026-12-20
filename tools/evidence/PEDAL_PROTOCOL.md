# What can we predict from the settings of an indoor cycle?

This within-project specification precedes fitting and scoring. We read the two papers, checked file conventions, completeness, endpoint differences and angle ranges, and inspected the pooled Monark motion to set directions. The hypotheses draw on published findings. This is secondary data analysis without an independent registry or a new clinical sample.

## Primary question

Can a model predict the **signed external sagittal knee moment over a revolution** for a new participant at an omitted setting more accurately by adding squared angular speed to nominal crank torque? Faster circular motion can change inertial demands even at similar torque. A predictive improvement would not separate that mechanism from changes in posture, protocol, power or technique.

Use [Ebbecke, OSF](https://doi.org/10.17605/osf.io/dkp4j), described by [Ebbecke et al.](https://doi.org/10.1111/sms.70259). Keep all 492 available participant–condition rows from all 56 recreational cyclists. Pool the three groups. Do not impute the twelve missing rows. Parse only the assigned condition, in {60, 80, 100} rpm × {157, 210, 261} W, for predictors. Ignore measured torque, power and cadence, other outcomes and participant attributes. Use component 0 of the released knee moments in N·m, indices 0 through 359 of 361, excluding the repeated phase at the end. Retain signs and the supplied phase origin. Do not shift peaks to improve agreement.

Fit the intercept and sine/cosine coefficients through harmonic six by linear least squares with one total unit of weight per training participant, equally divided across their available training rows. Consider the following four design matrices. Use a common constant column of ones in all cases. For power `P` in W and cadence `c` in rpm, set `T = (60 P / (2π c) − 25) / 10`.

* Mean profile alone.
* Torque, adding `T`.
* Torque and speed squared, adding `T` and `(c/80)² − 1`. This is the proposed model.
* Power and cadence, adding `(P−210)/50` and `(c−80)/20`.

For each test row train without **that person's entire record** and without **that setting across all people**. Evaluate the reconstructed waveforms against all 360 original samples. Take mean absolute error (MAE) across samples, then available settings for each person, then people. The primary contrast is proposed minus torque MAE, negative favoring the proposal. Report paired percentile limits (2.5%, 97.5%) for the mean of person differences from 10,000 whole-person draws with replacement, NumPy default_rng seed 17061, keeping fits fixed. Report count improved, every model and results by setting, including failures. Intervals do not account for re-training or correlated folds. The condition grid and participants are fixed experimental data. We will not tune on these results.

## Secondary checks

1. For riders with both 60 rpm / 157 W and 100 rpm / 261 W, train a single fit per rider excluding that person and **both settings**. Predict the within-person high minus low cadence curve. Score its 360-point MAE against the observed difference. Include a zero change comparator. These settings deliver nearly equal nominal torque. The source paper already studied torque and cumulative loading. This comparison focuses on predicting the *shape of the change*.
2. Could one observed reference curve help with a different setting? Reuse the primary omissions for each test setting other than 80 rpm / 210 W. Restrict evaluation to people with that center condition available. Compare the proposed model with adding the person's first six harmonics and constant of the observed minus predicted reference curve, using the same omitted-person and omitted-setting population fit to predict both curves. Also report copying just the smoothed reference. The reference is assumed available in advance. Its collection order is immaterial to this retrospective transfer experiment. No outcome from a different rider at the target setting enters the fit.
3. Report MAE of each model's maximum absolute moment against the observed maximum absolute moment per test row, averaged as above. Report secondary paired comparisons descriptively. No claim about tissue loading, safe exercise or effects on health follows.

## Independent geometry experiment

Use [Rico-Bini et al., La Trobe](https://doi.org/10.26181/32978849.v1) and the [associated methods](https://doi.org/10.1186/s13102-026-01881-9). Select the standard Monark ergometer (`MB_MO = 2`), a 170 mm crank. Take each of 13 people's mean left-side hip, knee and ankle flexion curves over minutes 4, 9 and 14. Keep 360 samples. These are different participants, exercise conditions and instruments from OSF. Never join the records or use a predicted angle as a known input to the moment model.

Evaluate knee flexion in degrees and hip and ankle *excursions relative to their respective cycle means*. Hip and ankle reference frames differ between the scan and the laboratory. Center each curve independently for scoring. Never use the held-out offset for synthesis. Hold out one participant at a time. Compare a static training mean, an unconstrained six-harmonic group fit, a linkage with constant foot pitch and the same linkage with three harmonics of foot pitch. Report per-angle MAE across phase and people. No significance test. Check closure, reachability and rigidity of the displayed mechanism separately. A more flexible fit can have better scores and fail to close the chain.

Use the reference anatomy's hip-to-knee and knee-to-ankle segment lengths `a` and `b`. Let phase `θ` run from the assumed top of the left pedal's path toward the front. Write vectors as (up, forward) in metres. Set ankle position relative to the hip to

```text
u = −H + 0.17 cos θ − (−0.095 cos β + f sin β)
v =  Z + 0.17 sin θ − ( 0.095 sin β + f cos β)
f = sqrt(0.047² + 0.097² − 0.021²)
r = hypot(u, v)
knee = acos((r²−a²−b²)/(2ab))
hip = atan2(v,−u) + acos((r²+a²−b²)/(2ar))
ankle = β − hip + knee
```

Fit height `H` in [0.58, 0.84], setback `Z` in [0.05, 0.32] and foot pitch `β` (degrees, constant plus optional harmonics) by bounded nonlinear least squares to the training mean. Start at (0.68, 0.195, −8°), harmonics zero. Use degree errors on the three angle series. At each phase add residuals `0.18(β+8)`, twice the distance in degrees outside [−40,15] for pitch and [18,125] for knee, `2000` times excess reach in metres, `20(H−0.68)` and `20(Z−0.195)`. Clip inverse cosine arguments numerically. Reject unreachable deployed fits. The opposite leg is a half-turn mirror and upper-body motion is illustrative.

## Release boundaries

The browser may use full-data fits for demonstration after cross-validation. Label any assumption about matching phase across studies and any interpolation between the nine settings. Do not claim to estimate the actual load on the rendered person. Keep the existing whole-body model's input limits independent. Publish aggregate results and fitted population coefficients only. Both data releases use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

| Private input | SHA-256 |
|---|---|
| `knee.csv`, [OSF file](https://osf.io/download/aejv4/) | `c2b0d3c36c0977bb12f220c47c9ddd6953d9c533cb4c094e5e1a9e696967a871` |
| `monark.zip`, [La Trobe v1](https://api.figshare.com/v2/file/download/66597764) | `17b10afaf3e026840db2d21ae91619baef0b6310f6c438a574ac068672421a66` |
