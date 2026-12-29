# A fitted lag in occipital glucose does not reliably transfer

[Plan](https://github.com/yj-yu/human-worldmodel/blob/b979337b79ae2ab2f13dfff4ade23e6b8cc72b18/tools/evidence/OCCIPITAL_PLAN.md) · [Axis check](https://github.com/yj-yu/human-worldmodel/blob/1c17a87986e0a819c9ab901381a9cb6912b8088f/tools/evidence/OCCIPITAL_PLAN.md) · [Frozen predictions](https://github.com/yj-yu/human-worldmodel/tree/d322db11f1ea12563ddfca097631bbc9831bee98/tools/evidence)

Given the measured **group plasma trajectory**, does one time constant trained on a lean group improve estimates of occipital brain glucose change in other groups? The answer on these aggregate curves is mixed at best. There is a clear improvement in the fitted series, a loss in both held-back groups of the first study, and a second paper with an unresolved input scale and timing problem.

This is a conditional estimate during an intravenous hyperglycaemic clamp. The brain signal is the baseline-subtracted mean of a **30 × 20 × 30 mm** magnetic resonance spectroscopy region (18 mL). The plotted unit in both papers is mmol/L. It is neither an absolute tissue level nor an individual neuron measurement. There is no spatial map of glucose. None of these curves was an oral mixed meal.

## Estimates from nine people

[Hwang et al. (2017), Fig. 1A and 1C](https://doi.org/10.1172/jci.insight.95913). The diagram has a shared baseline and 12 ten-minute intervals. We estimated one gain per model and, where applicable, a time scale, using least squares on the lean series only. For the lag model τ db/dt = g x − b, x is change from baseline in plasma glucose and b is predicted change from baseline in the spectroscopy signal. b starts at zero. The primary fit gives τ = 15.75 min, g ≈ 0.206. After an ideal input step, 63% of the asymptotic response is reached in one τ. This is not a transit time for a molecule. A pure time shift fit gives 2.75 min. Using only end-of-window values changes the fitted relaxation time to 21.25 min.

|Group mean, ten-minute averages|Zero change|Instantaneous|Relaxation|Fixed shift|
|---|---:|---:|---:|---:|
|Lean, 9, fitted|1.2534|0.1996|0.1334|0.2016|
|Obesity, 10, same study|0.9354|0.2556|0.2875|0.2580|
|Type 2 diabetes, 6, same study|0.6624|0.2832|0.3040|0.2877|

Entries are mean absolute errors (MAE, mmol/L). The first row is training error. The third row uses an input interpolation over minutes 50–80, including later plasma information for earlier windows. Report it as a retrospective comparison only.

## Two visits and an axis discrepancy

[Sanchez-Rangel et al. (2022), Fig. 3](https://doi.org/10.1007/s00125-022-05664-y), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We digitized means from the figure, transformed coordinates to axis values, and generated new predictions. There are eight people with type 2 diabetes observed twice. Both visits have equal weight. Both papers come from the same research setting. The trial registry [NCT03469492](https://clinicaltrials.gov/study/NCT03469492?tab=results) does not resolve the discrepancy between Fig. 3b and the stated 12.2 mmol/L target. The plateau on the printed scale is approximately 1.2 mmol/L. Multiplication by ten is an explicitly hypothetical sensitivity. We obtained no verified corrected scale and did not change the observations.

The methods describe 10 min acquisitions. On opening the held-out response panel we found **13** post-baseline markers, at 5 min and 10 through 120 min. There are 12 frozen prediction windows. No assignment is unambiguous. We retained the following readings without optimizing their alignment.

- **Ordinal** implements the first-point rule literally. The 5 min point is compared with window 1, 10 min with window 2 and so on through 110 min with window 12. The last point is left over. This violates printed-time alignment and includes future plasma information. The nominal primary contrast is reported for transparency only.
- **Ticks** matches the last 12 points by printed end time, excluding 5 min. This is the only pairing that matches all 12 planned end times.
- **First** uses the first point in place of minute 10 and then pairs by printed time.
- **Split** averages the two early points for the first window and then pairs by printed time. Only this sensitivity uses all 13 points. It is not a claim about scan duration.

|Window convention and plasma scale|Zero|Instantaneous|Relaxation|Shift|Relaxation − instantaneous|
|---|---:|---:|---:|---:|---:|
|Ordinal, as printed|0.8188|0.7248|0.7286|0.7260|+0.0038|
|Ordinal, ×10 input|0.8188|0.1246|0.1316|0.1181|+0.0070|
|Ticks, as printed|0.8808|0.7868|0.7906|0.7879|+0.0038|
|Ticks, ×10 input|0.8808|0.0726|0.1724|0.0806|+0.0998|

Keep all readings together. Under the ×10 ordinal interpretation the contrast switches to −0.0167 for point samples at window ends. The same endpoint scoring gives +0.0743 when aligned by printed time. The sensitivity to interpretation precludes claims of external validation. The intervention is not evaluated here.

## Reading uncertainty

Pixel positions start from zero at the top left. We used native-resolution marker centres, inspecting colour masks and the exposed edges or line intersections of partly covered markers. Symmetric error bar caps can locate a centre when both caps are visible. Error bar tips are not outcomes. Two entirely obscured first-study plasma points remain null. The same-day input is piecewise linear between readable points with no extrapolation. The SHA-256 values and references for the source figures are in [the input ledger](occipital_pixels.json), with held-out brain points [separately](occipital_targets.json). Neither source image is redistributed here.

Over 1,000 refits with uniform ±2 px independent vertical reading perturbations, the central 95% range for τ was 15.00–16.25 min. For the nominal printed-scale contrast the range was +0.00366 to +0.00391 mmol/L. No draw favoured relaxation. For ordinal ×10 inputs it was +0.00369 to +0.01030, again with no negative draws. These ranges only probe coordinate reading, with shared perturbations across models. They do not cover systematic scale or timing choices, hidden markers, calibration to creatine, biological variability or sampling error.

[Full results](occipital_results.json) include visit-specific MAE, signed mean error, early and late MAE, both fits, all alignments, both scales and all competitors. A negative signed error means underprediction. In ordinal analyses early and late refer to assigned windows rather than clock times of the markers.

## Supplementary analysis decision

After the comparison above, we identified a further [2019 publication](https://doi.org/10.2337/db18-0722) with a compatible method. Its participant description explicitly links the nine controls to the earlier paper (ref. 27). **Exclude all controls** from any new evaluation. This protocol extension is exploratory and does not change the original split or claims. Before reading its curves, specify a separate test on the group of 14 people with type 1 diabetes, using the four already frozen models, measured plasma from Fig. 1A, the change in brain glucose from Fig. 1C and both window conventions. Match printed end times for ten-minute windows, excluding baseline and any additional early markers. Flag unit conflicts and alignments. Report MAE, bias and first and second hour MAE for each method. Do not tune on this study or pool any of its results with the primary contrast.

## What changes between the first and second hours?

[Decision before extracting this panel](https://github.com/yj-yu/human-worldmodel/commit/6425c42dd5b4c92c6c118e1effb75edbdf8662ce). The additional group comprises 14 people with type 1 diabetes. We used the 13 plasma points including minute 0 and the 12 changes at labelled times 10–120 min. Only the black circles in the human panels of Figure 1 were read. Both panels label mmol/L. [Full ledger and estimates](occipital_extra.json).

|Window convention|Model|MAE|Mean error|First hour MAE|Second hour MAE|
|---|---|---:|---:|---:|---:|
|Intervals|Zero|0.8797|−0.8797|0.6914|1.0680|
|Intervals|Instantaneous|0.2861|+0.2861|0.3428|0.2294|
|Intervals|Relaxation|0.2732|+0.2362|0.1751|0.3713|
|Intervals|Shift|0.2845|+0.2716|0.3193|0.2497|
|Endpoints|Zero|0.8797|−0.8797|0.6914|1.0680|
|Endpoints|Instantaneous|0.2909|+0.2909|0.4101|0.1718|
|Endpoints|Relaxation|0.2709|+0.2537|0.1668|0.3750|
|Endpoints|Shift|0.2809|+0.2809|0.3250|0.2368|

The fitted relaxation reduced error early in this series and increased it late. The first paper's obesity and type 2 diabetes series show the same reversal. **The compared models change gain as well as timing.** A larger gain can worsen overprediction at a plateau. The pattern alone does not identify a biological delay or show how to adjust a person's curve. The paired 2022 series under the printed-time ×10 sensitivity does not show the same first-hour benefit. Studies use a shared research setting. No pooled estimate is justified.

## Exploratory crossover of timing and gain

We asked this question **after seeing the errors**. What changes when the two already fitted gains are exchanged? This makes four combinations of two response shapes and two gains. There are no additional fitted values. The crossover did not form part of the prediction lock.

|Group mean, 10 min averages|Instant, own gain|Instant, larger gain|Relaxation, smaller gain|Relaxation, own gain|
|---|---:|---:|---:|---:|
|Lean, fitted|0.200|0.224|0.178|0.133|
|Obesity|0.256|0.396|0.193|0.287|
|Type 2 diabetes|0.283|0.394|0.228|0.304|
|Type 1 diabetes|0.286|0.423|0.164|0.273|

Each entry is MAE in mmol/L. Holding the smaller gain fixed, adding relaxation lowers first-hour MAE by 0.135, 0.087 and 0.235 mmol/L in the three unfitted series above. Holding the shape fixed at relaxation, using its own larger gain instead increases second-hour MAE by 0.148, 0.119 and 0.151. The paired 2022 series give **worse** first-hour errors with the same lag substitution, including under the ×10 scale reading. [All crossed comparisons](occipital_components.json) include the endpoint clock and both input scales with printed times.

For a future experiment, measure the late gain and test its transfer independently of the transient shape. Freeze a second, genuinely independent site with known acquisition start and end times, explicit venous/plasma units, an independently recorded input trajectory, and a disjoint participant list before looking at outcomes. Include a descending input and an oral challenge to test the symmetry assumed by the linear model. This post hoc result does not select a production predictor.

## Could the unknown axis scale reverse the comparison?

This **post hoc** check uses only the frozen predictions and the two published group curves. Both models are linear in the baseline-centred input. Changing the displayed plasma scale by a common positive factor *s* therefore multiplies both predicted changes by *s*. We examined 1 ≤ *s* ≤ 10 as a stress test spanning the two scale readings. Values in between are not proposed corrections.

For predicted changes *r* (gradual) and *i* (instant) and reading *y*, the error gap is |*sr* − *y*| − |*si* − *y*|. Its slope can change only at *y/r* and *y/i*, omitting zero denominators. The average gap is affine between consecutive breakpoints. [The calculation](occipital_scale.py) uses rational arithmetic on the transcribed pixel coordinates and the printed-scale predictions stored to ten decimal places. It evaluates all vertices and interpolates every zero crossing. [All vertices, extrema and perturbation results](occipital_scale.json) are available for each visit, clock and pairing.

|Two visits with equal weights|Minimum MAE gap|Maximum MAE gap|Interior scale range favouring gradual response|
|---|---:|---:|---|
|Window means, printed times|+0.00379|+0.10000|None|
|Window means, first point in place of minute 10|+0.00379|+0.08773|None|
|Window means, mean of first two readings|+0.00379|+0.09386|None|
|Window means, ordinal|−0.03213|+0.01612|5.709 to 9.267|
|Endpoint fit, printed times|−0.01371|+0.07427|6.214 to 8.418|

**Conditional result.** With 10-minute means and printed times, the gap is positive in each visit throughout the scale range. The smallest gaps are +0.00360 and +0.00399 mmol/L. This still holds if the first observation varies anywhere between its 5- and 10-minute readings independently at each visit. For fixed predictions the difference of two absolute distances is monotone in that observation. Its minimum occurs at one of the two endpoints. The other eleven times remain matched. This argument does not extend to shifting every target by a whole window, changing the clock or adjusting the gain.

We repeated the original 1,000 pixel perturbations. For each draw we allowed the two visits to use different multipliers and different first-point weights. The minimum equal-visit gap across those choices stayed positive in all draws. Its smallest value was +0.00358 mmol/L. With endpoint fits and matched times every draw admitted a negative value somewhere in the scale range. These are stress tests on the same digitized series. They cannot resolve the actual axis, MRS clock, biological lag or statistical uncertainty. No fitted model uses a multiplier selected here.

## Reproduction

From a checkout with the development dependencies installed, run

```sh
python -m tools.evidence.occipital --check
python -m tools.evidence.occipital_score --check
python -m tools.evidence.occipital_extra --check
python -m tools.evidence.occipital_components --check
python -m tools.evidence.occipital_scale --check
python -m tools.evidence.occipital_browser --check
python -m pytest -q tests/test_occipital*.py
```

The fit has no dependence on the held-out brain file. Each linear input ramp is integrated analytically and tested against an independent uniform-step calculation at 0.01 min. The scoring script verifies hashes before comparing with the second publication. No external request is needed for these checks.
