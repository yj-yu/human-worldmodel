# Does an extra reading after two hours improve the tail forecast?

[The return analysis](EXPOSURE_RETURN.md) showed a recurring tendency
to pull glucose down too early in several groups. A return to fasting
along a line often worked better. We have already examined five
studies of 75 g challenges in type 2 diabetes. They are development
data for this question. Their papers and prior model choices were
visible. This repository record freezes a retrospective experiment,
without formal prospective registration.

## Rule

Observe group glucose G at 0, 120 and 150 min. Predict the levels at
t = 180 and 240 min. All values are in mg/dL. Do not fit an intercept
or choose a return speed by publication or arm.

* Let B(t) = G120 + (G0 − G120)(t − 120)/120. This uses two readings.
* The additional observation yields r = G150 − B(150). **Primary**
  forecast B(t) + r. This retains the 120-minute forecast slope and
  moves the line through the new observation. No extrapolation beyond
  four hours. This is a short-term correction of level only.
* Reference forecasts are B(t), a new straight line from G150 to
  G0 at 240 min, holding G150 and extending the 120–150 slope.
* Secondary methods are half of r, 1.25 r and a separate gain per
  future time estimated by ridge regression toward a gain of one.
  For the latter, minimize the study-weighted mean of squared errors
  plus 20²(gain − 1)². Use all five development studies to estimate
  it for external forecasts. Also test multiplying r by the fraction
  (G120 − G0)/100 clipped to [0,1]. This explores a possible loss of
  transfer at small or negative excursions. The 100 mg/dL scale is
  a design choice and has no diagnostic interpretation.

Exploration on development data included updates at 150 or 180,
shifts with gains 0, 0.5, 2/3, 1 and 1.25, and study-held-out
ridge fits with penalty scales 0, 5, 10, 20 and 40 around zero or
one. For level forecasts, carrying r forward gave 9.33 versus 14.85
for B(t) on these five studies. The 1.25 multiplier gave 8.66.
The unscaled update is primary for simplicity. Freeze development
errors including within-development study holdout of the learned
gains. Report negative findings without changing the primary.

## Transfer outside development

I searched literature metadata, study methods, data availability
and captions and saw some high-level glucose patterns in titles and
captions. No ordinates from the following five new figures have been
read. These are deliberately different populations. Do not interpret
this as independent validation in the same type 2 diabetes population.

1. [PMID 39482542](https://doi.org/10.1038/s42255-024-01153-1),
   Figure 1b, blood glucose of TBC1D4 variant carriers and controls.
2. [PMID 36054143](https://doi.org/10.1111/dom.14851), plasma glucose
   in panel A of the six-hour moxifloxacin and placebo comparison.
   Acetaminophen was present during both oral challenges. Do not
   infer its isolated effect.
3. [PMID 40185804](https://doi.org/10.1038/s41598-025-91544-5),
   Figure 2 overall only. Exclude overlapping subgroups in Figure 3.
4. [PMID 19934000](https://doi.org/10.2337/db09-1169), Figure 1,
   controls and carriers, oral (filled) symbols only. Exclude
   intravenous infusions. There is a published comment, PMID 20508220.
5. [PMID 19491206](https://doi.org/10.2337/db09-0025), Figure 1A,
   E/E and K/K groups, oral glucose only.

Use each study's glucose scale, converting mmol/L by 18.0156.
Retain the distinction between blood and plasma and document chart
units. Seek vector plots or original image files. Locate the axes
first with plot values masked. Extract just 0, 120 and 150 through
spatial masks or vector positions. Use these to lock forecasts before
opening the 180 and 240 min readings. Require distinct visible paths,
error bars or symbols to resolve overlaps. No imputation from other
conditions. Omit a group missing conditioning data or all later data.
Handle missing targets by averaging available times. Never use a
value from an earlier visit to replace a missing value.

## Evaluation

Compute absolute and signed errors (prediction minus reading), mean
over times, groups within each study and finally studies. Primary
improvement requires lower mean absolute error than B(t), the new
line from 150 and holding 150, and a win over B(t) in a majority of
publications. Report each publication separately, and both time
points. Also report the observed and estimated drug minus placebo
differences at the two targets in the moxifloxacin trial. No clinical
claim. Report whether the methods predict a value below fasting at
240. Report values below 70 or above 400 without clipping them.

Check simultaneous movement of all measured ordinates within ±2 mg/dL
for vector plots and ±3 pixels for raster plots. Increase and justify
a tolerance if needed. Compute the sharp box bounds on paired MAE
differences between the primary update and its three decision
references using the [signed linear optimization](EXPOSURE_RETURN.md).
Late and early readings must move consistently across methods.
Sensitivity ranges concern plot reading only. Separate averages by
publication do not establish independence of participants across
related papers. No participant records, images or genotype inference
from a glucose profile.
