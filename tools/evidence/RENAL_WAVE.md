# Predicting one renal artery's velocity from the other

[Plan before digitizing](https://github.com/yj-yu/human-worldmodel/blob/e26f79f0b2d7400ba4b930b2383cf0a904b21dc7/tools/evidence/RENAL_WAVE_PLAN.md) · [Scores](renal_wave_results.json) · [Pooled parameters](renal_wave_fit.json) · [Column extraction](renal_wave_source.py) · [Held-out evaluation](renal_wave.py) · [Separate replay](renal_wave_verify.py)

The first MRI trace on the opposite side reduced the error in the second scan from **61.74 to 42.30 mm/s**. That is a 31.5% reduction against the mean of other people for the target artery. Eight of ten volunteers improved. A different time grid or color threshold can change that count to seven. This is a small, retrospective result from curves printed together in one figure.

## What was observed

[Keegan et al., 2015](https://doi.org/10.1186/s12968-014-0105-x) scanned the proximal renal arteries of 10 healthy volunteers (24–37 years, 8 male), supine in a 3 T scanner. Typically about 30 minutes separated scans, with the volunteer leaving the scanner between them. The acquisition time resolution was 19 ms and the reconstruction used 50 cine phases. We digitized the first observer's curves in [Figure 3](https://pmc.ncbi.nlm.nih.gov/articles/PMC4316806/figure/Fig3/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We converted the colored strokes into speed vs time, interpolated, fitted models and released aggregate statistics. Neither the authors nor the journal endorse this work.

We followed the study exclusion for one repeat left acquisition with a trigger error. That left 19 target arteries in 10 people. **The volunteer is the sampling unit.** We withheld all data for that volunteer from every fitting step. The one stated source curve was then available at prediction. For example, to estimate the second right artery curve, use the initial left artery curve.

The outcome is velocity in mm/s from 50 to 650 ms after the ECG R-wave. This window is visible in all target plots. Mean error across a 10 ms grid approximates an interval average. Interpolation does not create new measurements. The window does not cover the entire cardiac cycle and the figure supplies no paired arterial areas for conversion to volume.

### Reading overlaid curves

Each plot places the red repeat trace over the blue first trace. Filling covered blue pixels with red values would pass target information back into the input. We instead read colors separately. Use the central visible color in each pixel column and interpolate in time between columns of the **same** color. We calibrated the gray axis ticks for each panel. The top labeled y tick in the eighth right panel is below the plot border.

| Color threshold | First grid positions visible | Least visible first trace | Longest gap in first trace | Repeat positions visible |
|---|---:|---:|---:|---:|
| 35 | 92.7% | 75.4% | 87.7 ms | 100% |
| **55** | **89.7%** | **70.5%** | **95.5 ms** | **100%** |
| 85 | 85.7% | 60.7% | 110.5 ms | 100% |

Visible here means that a column with the specified red/blue channel contrast exists within 2 ms. Two of the 20 first acquisitions require short endpoint extensions at the strictest threshold. All 39 usable curves cover the interval at the primary threshold. Partial covering can shift the visible center even where we detect both colors. The final digitized result is approximate. The first trace's visibility can itself reveal something about its repeat. Using a different panel for the target removes a direct overlap but cannot eliminate every such dependency.

## One coefficient

Let X be the available first curve and Y the target repeat curve. Use separate training means for each target side, estimated at each time on available pairs. Predict

```text
Y_hat(t) = mean_Y(t) + w [X(t) − mean_X(t)] .
```

We chose w by least squares on training deviations pooled over both directions and clipped it to [0, 1]. The fitted weight ranged from 0.621 to 0.775 across held-out folds. The full-data estimate for future illustration is 0.685. A first measurement 100 mm/s above its source mean thus moves the prediction about 69 mm/s above the target mean. The fitted weight describes this protocol. It has no interpretation as a percentage of total flow transferred between kidneys.

Average the absolute error across times, then sides per volunteer, then volunteers. Give each volunteer equal total weight in the scalar fit as well. Means for each side include only volunteers with that target. Grouping both sides was essential because one person's other curve could otherwise enter training.

| Held-out method | Speed MAE | Window mean MAE | Centered shape MAE | Maximum MAE | Peak time MAE |
|---|---:|---:|---:|---:|---:|
| Population mean by side | 61.74 | 45.22 | 37.64 | 89.87 | 33.0 |
| Copy opposite initial trace | 59.11 | 54.53 | 29.65 | 107.47 | 10.0 |
| Add its entire deviation | 47.46 | 38.09 | 26.09 | 74.25 | 29.0 |
| **One fitted weight** | **42.30** | **31.37** | **25.09** | **68.24** | **21.0** |
| Mean component only | 53.05 | 31.84 | 37.64 | 67.37 | 33.0 |
| Centered shape only | 54.52 | 45.22 | 24.93 | 75.66 | 20.5 |
| Separate weights | 41.58 | 31.84 | 24.93 | 67.26 | 20.5 |
| Linear kernel ridge | 46.18 | 34.61 | 27.30 | 69.34 | 23.5 |
| Gaussian kernel ridge | 56.33 | 44.30 | 31.17 | 83.44 | 27.5 |
| Blue visibility only | 61.18 | 44.54 | 37.51 | 91.85 | 32.0 |
| Update only where blue visible | 46.46 | 33.46 | 29.22 | 71.05 | 26.0 |

Speed errors are in mm/s. Peak time errors are in ms. Centering subtracts each curve's own mean only for scoring shape. Ties use the earliest grid maximum. Direct copying was much better for the timing of the peak than for its amplitude. The separate-weights fit gave the best overall point estimate, but its advantage over the primary rule was just 0.72 mm/s. Its pooled coefficients were 0.610 for mean and 0.775 for shape.

### Sensitivity and assignment

- The primary paired change was −19.44 mm/s. A 95% percentile interval from 10,000 volunteer resamples of the fixed held-out errors was −37.16 to −4.34. The 8/10 count just met the second part of the rule. Training sets overlap. The interval omits training and digitization uncertainty.
- Deleting one volunteer and **refitting** the entire evaluation gave differences from −23.17 to −14.14. Thresholds 35 and 85 gave −19.23 (7/10 improved) and −19.26 (8/10). The two 20 ms grids gave −19.13 (7/10) and −19.76 (8/10). The average benefit was stable. The improvement count was sensitive to small choices.
- With two people held out together, assigning the correct initial opposite artery instead of the other person's trace reduced average error from 74.78 to 42.15 across 45 unordered pairs. The matched assignment won 41 comparisons. The pairs overlap.
- The same-artery first curve gave 38.41 mm/s, with 7/10 improving. Same-panel occlusion can bias this comparison. Using the other red repeat curve as input in nine complete pairs of arteries gave 34.69 against 61.63, with 8/9 improving. This is a within-visit comparison with both traces in the foreground.

### Why the conserved circulation still needs work

For comparison, we drove the [existing pulse network](../../docs/78-arterial-pulse.md) at 70 beats/min and 72 mL/beat, referenced ejection onset to the R-wave and divided the proximal station flows by the reference cross-sectional areas. The simulated peak for the right artery was 1,201 mm/s. This generic model has no matched ejection shape, timing, area, whole-body partition or cardiac output for the volunteers. The accuracy of its flow sums does not guarantee accuracy of velocity.

| Reference | Speed MAE (mm/s) | Peak time MAE (ms) | Held-out delay selection |
|---|---:|---:|---|
| Fixed waveform | 323.14 | 98 | 0 |
| Fitted nonnegative multiplier | 77.64 | 98 | 0 |
| Multiplier plus 0–100 ms delay | 77.64 | 98 | Always 0 |
| Diagnostic allowing advance | 71.03 | 46 | −60 to −45 ms |

Positive delays could only make the existing peak later. An advance implies ejection before the ECG trigger in this construction, so we do not use it in the simulation. These results motivate testing the assumed ejection shape, upstream delays and reference areas separately. The learned velocity update is an observation model. It does not alter either kidney's blood supply, pressure, filtration or urine production.

## Reproduction

Obtain the [public PDF](https://pmc-oa-opendata.s3.amazonaws.com/PMC4316806.1/PMC4316806.1.pdf). Use Poppler, Python with NumPy and Pillow, and Node. Keep the paper and extracted image outside the repository. The [plan](RENAL_WAVE_PLAN.md) lists the two file digests.

```sh
pdfimages -f 6 -l 6 -j "$dir/article.pdf" "$dir/wave"
python -m tools.evidence.renal_wave "$dir/wave-000.jpg" --check
python -m tools.evidence.renal_wave_verify "$dir/wave-000.jpg"
python -m pytest -q tests/test_renal_wave.py
```

The second program independently reads pixel columns, interpolates, fits the scalar coefficient and calculates the three pairings, original bootstrap, refits and assignment comparisons. It shares the source image, tick coordinates, exclusion and random draws. The tests use artificial curves to check held-person isolation and recover a known delay. Variation across JPEG decoders could affect exact reproduction. We used Poppler pdfimages, Pillow 11.1.0 and NumPy 2.2.4.
