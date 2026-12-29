# Does a delayed response to a measured plasma trajectory transfer across studies?

## Scope of this lock

This is an analysis plan for **published group means**. The study designs, abstracts, figure captions and some summary results are public and known. This plan precedes reading coordinates off the two curves and running the comparison. It is a dated decision record in the repository, not a registered or blinded trial. Preserve any departures from it in a separate note.

Predict the change from baseline in occipital glucose measured by proton magnetic resonance spectroscopy (¹H MRS) during a hyperglycaemic clamp, given the group's measured plasma glucose history through the corresponding acquisition. No prediction of future plasma levels is required. This is distinct from a forecast at meal time. The unit of comparison is a series of group means over acquisition windows. No subject-level data, tail extrapolation or request for personal records is part of this experiment.

## Split

1. Fit **only** the lean series from [Hwang et al., JCI Insight 2017](https://doi.org/10.1172/jci.insight.95913), Figure 1 A and C (9 participants). Reserve the two other groups (10 with obesity and 6 with type 2 diabetes) for same-study checks. They do not determine model selection.
2. Freeze fitted coefficients and predictions using plasma alone for the [Sanchez-Rangel et al., Diabetologia 2022](https://doi.org/10.1007/s00125-022-05664-y) Figure 3b plasma inputs. Score against Figure 3a. There are **8 people measured twice**, before and after 12 weeks. Report both visits and average with equal weight. The studies share investigators, a site and a related protocol. Participant overlap across publications cannot be excluded. Do not treat the visits as independent cohorts or time points as independent replications.
3. Do not pool participants from other publications. No additional per-group gain, delay, fitted baseline, scale correction or adjustment using the target brain data.

## Readings and clocks

Use plotted marker centres for the means, ignoring error bar tips. Retain the source, pixel calibration, ambiguities and all coordinates used. Use labelled time grids, plasma in mmol/L (divide mg/dL by 18.0156 where necessary), and brain change in mmol/kg. Use the mean of all plotted pre-infusion plasma means through minute 0 for the reference. If only one baseline is shown, use it. Subtract it from the plasma input and set the pre-infusion change to zero. Linearly interpolate measured plasma within the observation span. Hold the nearest endpoint to complete a window only if it is within half a sampling interval. Report any such use.

Both methods describe successive **10 min** acquisition blocks after baseline. Assign the first post-infusion point to 0–10 min and continue in order through 110–120. Exclude baseline brain values from scoring. Document the time printed in each panel as well as the assigned interval. Flag missing values and restrict every competitor to the same observed windows. Do not infer unreported data from group differences. As a timing sensitivity, score point samples at the *ends* of the same windows, with the model fitted using that convention on training as well.

## Candidates and loss

Let x be the measured change in plasma glucose, t be minutes after infusion starts, and b be the predicted change in tissue. Use the mean predicted b over the acquisition interval. Fit by equally weighted least squares across training windows. Estimate the nonnegative gain g (L/kg) by the through-origin projection for each candidate transfer function. Break ties by shorter delay.

- Zero change, b = 0.
- Instantaneous, b = g x.
- **Primary delayed model**, τ db/dt = g x − b with b(0) = 0. Search τ from 1 to 90 min by 0.25 min. This is a descriptive relaxation time, not a transporter rate.
- Fixed shift as a timing control, b(t) = g x(t − d). Search d from 0 to 60 min by 0.25 min.

Integrate each segment of piecewise-linear input analytically. Compare to a separate fine-step implementation as a numerical check. Do not use any synthetic day or model output in place of a measured plasma input in the comparison.

## Reporting

The **primary contrast** is the equal-visit average of MAE(delayed) − MAE(instantaneous) in mmol/kg in the second publication, all complete post-infusion windows through minute 120. A negative difference favours delay. Report all four candidates by visit, signed mean error (prediction minus group mean), and the same MAEs separately for 0–60 and 60–120 min. Include training and same-study results apart from the main contrast. No significance tests. No omission of unfavourable groups or competitors.

Check sensitivity to coordinate reading by perturbing the vertical position of every marker independently within ±2 original pixels (uniform draws, fixed seed, 1,000 refits), with common perturbations across models. Report the 2.5th and 97.5th percentiles of the primary contrast and the fraction below zero. This is digitization sensitivity conditional on the chosen axes and clocks. It does not measure sampling uncertainty, within-person variation or error in MRS calibration.

An oral mixed meal, lower plasma levels, a single neuron's cytosol, transporter activity and a person's neurological function are outside this evidence. An interactive use may only show an explicitly marked hypothetical transfer, alongside the actual test errors and source conditions. It must not change the whole-body mass balance, clinical markers, or measured study curves.

## Axis check before fitting or reading the held-out brain curve

At the [initial lock](https://github.com/yj-yu/human-worldmodel/commit/b979337b79ae2ab2f13dfff4ade23e6b8cc72b18) we expected brain change per kg because both methods calibrate to creatine per kg. **Both** Figure 1C and Figure 3a actually label brain change **mmol/L**. Retain their plotted unit with no density conversion. This makes g dimensionless. The training plots, held-out input panel and brain axis label have been inspected for this check. The held-out output curve has not been read.

Figure 3b prints ticks 0, 0.5, 1 and 1.5 mmol/L. The plateau appears near 1.2. The methods describe a target of 12.2 mmol/L and pre-infusion normalization to 5 mmol/L. The same scale is visible in the PDF and the [PMC rendering](https://pmc.ncbi.nlm.nih.gov/articles/PMC8960594/figure/Fig3/). Neither a plausible 10-fold reinterpretation nor the protocol target verifies what was actually measured. The existing decision to score the printed axis stands. Also run and lock a separate **×10 input sensitivity**, including baseline, before reading the target brain curve. Report errors under both conventions, including digitization and timing sensitivities. Never normalize these means to the target. No claim of successful external validation under either interpretation. The same-study groups use unmodified printed units.

The repeated-measures text and abstract give a direction for the week difference that is hard to reconcile with the separate 60–120 min means in the results. The [trial registry](https://clinicaltrials.gov/study/NCT03469492?tab=results) lists those two numbers under “Plasma Glucose” without a plasma time course. Use the figure legends as printed. Do not swap weeks, infer an intervention effect, or use these summary numbers for calibration. Report any ambiguous or overlapping markers. A timing comparison under uncertain units requires a further, cleanly labelled dataset before use in a predictive model.
