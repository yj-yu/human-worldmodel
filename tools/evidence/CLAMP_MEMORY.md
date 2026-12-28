# A single collection did not reliably calibrate renal glucose loss

[한국어 · English research draft](../../docs/research/clamp.html) · [Decision recorded before reading the plots](https://github.com/yj-yu/human-worldmodel/blob/5d891424af919e20dbfcc4c7a1fdd8a9c5d63682/tools/evidence/CLAMP_PROTOCOL.md) · [Coordinates](clamp_pixels.json) · [Full scores, including signed errors](clamp_results.json) · [Reproduction](clamp_memory.py) · [How the specimen is formed](TUBULE.md)

**Do not apply this correction to the virtual adult.** At a predetermined plasma glucose target, can one observed urinary glucose excretion rate correct later estimates? The mean absolute error fell by 4.14 mg/min across three equally weighted curves, yet the correction made one curve worse. A simple continuation at the assumed filtration slope was more accurate on average. These are retrospective aggregate checks of conditional output. We did not forecast plasma glucose, predict an individual's next urine test, or fit a new patient's physiology.

## Each study group gets its own earlier reading

| Curve | Earlier target | Earlier rate read | Fixed estimate there | Later steps | Fixed MAE | Carry MAE | Updated MAE | Straight line MAE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| DeFronzo, healthy | 300 | 51.25 | 67.30 | 5 | 41.18 | 214.17 | 36.46 | 36.16 |
| DeFronzo, type 2 diabetes | 300 | 50.70 | 66.77 | 5 | 44.07 | 220.38 | 47.28 | 46.97 |
| Polidori, part 1 | 261 | 39.83 | 28.92 | 1 | 15.84 | 52.35 | 4.92 | 1.65 |
| Equal group mean | | | | | **33.69** | 162.30 | **29.55** | **28.26** |

Targets are mg/dL. All rates and errors are mg/min. Each plotted group has one calibration input, and none of the later observations feeds back into predictions. Carry repeats the measured rate. The update adds the signed residual at the anchor to each later fixed estimate, bounded between zero and the filtered amount per minute. The straight line uses the anchor and the assumed filtration rate alone.

The [existing renal law](RENAL_GLUCOSE.md) becomes exactly linear above 294.89 mg/dL. Both 300 mg/dL anchors therefore sit in a region where the update would equal a straight line for instantaneous measurements. The previous 250 mg/dL step still contributes to the 40-minute collection in the model. This accounts for the small difference between the two predictors in the first two groups. The 261 mg/dL anchor of the third group is still in the curved part. Carry is a weak comparator here because targets increase by design.

## What was scored

| Group | Target | Read | Fixed | Updated | Straight line |
| --- | ---: | ---: | ---: | ---: | ---: |
| Healthy | 350 | 118.83 | 129.76 | 113.71 | 115.25 |
| | 400 | 153.71 | 193.76 | 177.71 | 179.25 |
| | 450 | 248.87 | 257.76 | 241.71 | 243.25 |
| | 500 | 297.82 | 321.76 | 305.71 | 307.25 |
| | 550 | 507.86 | 385.76 | 369.71 | 371.25 |
| Type 2 diabetes | 350 | 95.27 | 128.75 | 112.68 | 114.20 |
| | 400 | 153.90 | 192.25 | 176.18 | 177.70 |
| | 450 | 270.06 | 255.75 | 239.68 | 241.20 |
| | 500 | 330.70 | 319.25 | 303.18 | 304.70 |
| | 550 | 505.49 | 382.75 | 366.68 | 368.20 |
| Part 1 | 306 | 92.19 | 76.35 | 87.27 | 93.83 |

The two 550 mg/dL means are much higher than all predictions. We retained both. In the diabetes curve, the correction lowers every estimate even after the signed fixed error has reversed. With a single late target the third group has the same weight as a five-target curve. It cannot demonstrate persistence by itself.

## How sensitive was the decision?

Numbers below are updated minus fixed MAE in mg/min. A negative value favors updating. The declared rule also requires lower error than carry within every group. For sensitivity checks only one setting changed at a time.

| Assumption | Healthy | Type 2 diabetes | Part 1 | All three pass |
| --- | ---: | ---: | ---: | --- |
| As specified | −4.72 | +3.21 | −10.91 | No |
| Absolute filtration 120 mL/min throughout | +4.44 | +2.48 | −10.91 | No |
| No delay | −9.83 | +4.50 | −10.91 | No |
| 15 min delay | +0.62 | +0.65 | −10.91 | No |
| Filtration × 0.85 | +3.57 | +1.21 | −15.25 | No |
| Filtration × 1.15 | −15.69 | −14.84 | −2.19 | Yes |

The last row is an unselected sensitivity check. We did not raise the model settings. For independent read positions at the marked center or two pixels either side vertically, the largest updated minus fixed differences were −1.07, +3.94 and −9.53 mg/min. The corresponding worst differences against carry were −170.92, −167.25 and −47.43. The enumeration covers 729, 729 and 9 paired combinations, including the earlier readings. These bounds concern reading the ordinate only. Sampling error, tick choice, within-step changes and the unknown filtration at each step are separate sources of uncertainty.

## Measurement record

* [DeFronzo et al., Figure 3A](https://pmc.ncbi.nlm.nih.gov/articles/PMC3781504/). Read the dashed open circles, right and left panels. The vertical axis is mean glucose amount per 40 minutes. Zero is the labeled tick **above** the bottom frame. The horizontal labels are mmol/L. We identified the 300–550 mg/dL steps by their sequence using the stated 100 mg/dL start and 50 mg/dL increments. We used the target from the protocol rather than estimating a delivered concentration. The reported baseline group GFR means were 128 and 127 mL/min. Of each 40-min collection, the first 5 minutes come from the preceding target in this delay model. All 24 subjects (12 in each group) completed the study. The text discusses one unusual healthy participant for other estimands. Figure 3A gives no per-point denominator or directions to remove them. We read the means as shown. We did not combine the percentages in panel B, which are geometric means, with the amounts in A.
* [Polidori et al., panel B](https://pmc.ncbi.nlm.nih.gov/articles/PMC3706739/). Use tops of solid bars 4 and 5, away from the central error lines. The values are rates during the final 90 minutes after 60 minutes at each step. The assumed delay has elapsed. All 14 participants in part 1 were taking metformin. No per-bar counts are given. Creatinine clearance is indexed by surface area, so we used the prespecified absolute default instead. No study-drug arm entered the test.

Coordinates in the JSON use the top-left pixel center as (0,0) at native resolution. The circle centers were visually located then refined with local dark pixel centroids within a radius of about 4.8 pixels and rounded to 0.1 pixel. Bar tops use the transition at approximately half darkness. A straight line through all labeled y ticks by least squares and the published time unit give each rate. Extra digits allow a computation check, not physiological precision. We examined group mean curves under highly controlled glucose clamps. The plotted means and a mean filtration rate need not describe the same subject or even the same time period. This was a deliberately small test without independent participant rows. No clinical thresholds or individual certainty follow from it.

## Reproduction

```sh
python tools/evidence/clamp_memory.py --check
pytest -q tests/test_clamp_memory.py
```

The latter verifies the Python rate against the actual browser implementation, checks the location of the information boundary and repeats the sensitivity grid. For optional source identification only, save the two linked public rasters locally as `defronzo.jpg` and `polidori.jpg` outside the working tree. Pass `--plots DIRECTORY` to verify their SHA-256 hashes. No external images, treatment data or individual records are stored in the repository.
