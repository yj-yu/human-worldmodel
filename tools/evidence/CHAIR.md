# Chair transfers in a furnished room

A small model can forecast rising and lowering better than extending velocity over a quarter second in an external motion laboratory. A model given only the history of hip height came close. When the hips barely moved, predicting a change could make the forecast worse. [Inspect sitting and rising](../atlas/HOME.md#sofa-transfers) · [Korean summary](../../docs/70-chair.md) · [Primary numbers](chair_results.json) · [Stronger baselines](chair_controls.json).

## Sources

- [Kahina Chalabi and colleagues, COMFI](https://doi.org/10.5281/zenodo.18163808), [dataset paper](https://doi.org/10.1177/02783649261468361). Only `mocap/raw/*/SitToStand/joint_center_positions.csv` was used. These are the 100 Hz joint centres. The aligned camera streams have a different rate.
- [Paola Di Florio and colleagues, LG-MIAR V1.0.0](https://doi.org/10.5281/zenodo.15913753). Only the supervised `*_sit2stand.edf` recordings. The EDF reader selects named optical channels. It skips force, inertial and other signals. The Zenodo description retains an earlier embargo note. On 2026-12-22 the published record and latest record marked access open, with no embargo date, and the release README and DataCite listed CC BY 4.0.
- Both studies are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This independent adaptation covers orientation, smoothing, time alignment, aggregation, model fitting and comparisons. Individual records remain outside the repository.
- [Schenkman and colleagues](https://doi.org/10.1093/ptj/70.10.638) describe flexion momentum, momentum transfer, extension and stabilization. Height crossings do not identify seat-off, peak dorsiflexion or the boundaries of these four phases. [Buraschi and colleagues](https://doi.org/10.3390/s26216808) discuss the variation in segmentation and definitions in a review of inertial measurements. Our endpoints use optical measurements only.

## Reproduce

Use Python 3.11 or newer and NumPy. From the repository root the downloader reads the ZIP directories and selected compressed members via HTTP ranges. It retries interrupted transfers and will reuse complete files. It stores the supervised files privately in the specified external directory. Select an empty external folder. If byte ranges are unavailable, download the original `mocap.zip` and `LGMIAR.zip` from the links above into that directory and skip the first Python command. Both options verify the ordered contents against the same digest for each study.

```sh
work=$(mktemp -d)
python tools/evidence/chair_download.py "$work"
python tools/evidence/chair_transfer.py "$work" > "$work/shape.json"
python tools/evidence/chair_controls.py "$work" > "$work/controls.json"
python tools/evidence/chair_motion.py "$work" --check
diff -u tools/evidence/chair_results.json "$work/shape.json"
diff -u tools/evidence/chair_controls.json "$work/controls.json"
python -m pytest -q tests/test_chair_transfer.py
```

## Analysis plan

Exploratory protocol dated 2026-12-22, before aggregate scoring. This is a local analysis plan. The source files are available separately. The pilot check covered the COMFI 1012 header, first frame, and hip height over time and the LG-MIAR 001 EDF layout, coordinate units and first frame. No test outcomes have been used to choose a model. Report changes below.

## Questions

Can the same body rise and lower with a single path played both ways? Which parts transfer across laboratories? Can a small model use only past posture to anticipate how far a moving pelvis will travel in the next quarter second?

1. Primary offline endpoint. Absolute error in forward trunk inclination (degrees relative to upright) on **LG-MIAR** using one COMFI trajectory per direction versus the pooled trajectory (reverse the descents into rising time before fitting). Difference is directional minus pooled. Also report literal reversal of the opposite direction and upright throughout. Secondary outcomes are hip height and backward displacement in percentage points of each record's vertical excursion. Compare with a minimum-jerk rise mapped to the same 10% and 90% crossing times, and zero backward offset. Include held-out-person results within COMFI. Timing is supplied by the observed hips. This evaluates time-normalized shape.
2. Separate future-motion task. Given the preceding 200 ms at 20 Hz, estimate the next 250 ms change in hip height in millimetres. Train a fixed ridge regression on COMFI. Compare with holding still and constant vertical velocity from the last 100 ms. Score all usable windows and separately those for which the absolute vertical speed over that past 100 ms exceeds 0.10 m/s. Use COMFI leave-one-person-out and transfer unchanged to LG-MIAR. Never use future phase, trial-level reference heights, final durations, participant identity, anthropometry, a chair sensor, activity labels or readings after the forecast time in the inputs.

## Sources and processing

Use every available COMFI raw SitToStand joint-center file (18 people, 100 Hz) and every LG-MIAR supervised sit2stand optical record (12 people, 200 Hz). Use the average of bilateral hip and shoulder centres in COMFI and of greater trochanter and clavicle markers in LG-MIAR. Use ankle and heel-to-toe pairs, with the large toe in COMFI. Convert COMFI millimetres to metres. LG-MIAR physical values after EDF calibration look like metres despite the mm label. Check anatomical distances before accepting the scale. Vertical is Z then Y, respectively. Use the mean foot axis projected onto the floor as forward. No identifying, wearable, clinical or diary variables.

For shape, fill internal gaps of at most 100 ms linearly. Use centred triangular smoothing (50 ms each side). Find low and high plateaux by the record's 10th and 90th percentiles of midpoint hip height. Require 0.15–0.65 m excursion. Define upright reference trunk inclination and forward hip position relative to ankles by medians above 90% of that excursion. Trunk inclination uses atan2 of forward and vertical shoulder minus hip. Positive is forward. Record successive opposite crossings of 10% and 90% excursion. Take the last exit of the first band and first entry into the other, interpolate the crossing times and require a span D of 0.15–2.5 s. Resample from 0.5 D before to 0.5 D after this interval at 101 points. Reject incomplete intervals, missing points and implausible geometry. Count exclusions. Use medians per person and direction then across people, weighting people equally. For each participant pool both directions by averaging the aligned direction templates. Compute mean absolute deviation across time, trials per direction, then average directions and people equally. Use participants with both directions for the paired result. Include a paired resampling interval (10,000 draws of people with replacement, percentile 95%, seed 1729). It describes the evaluated people with fixed fitted models.

For forecasting, sample at 20 Hz. Each state contains hip height, hip forward relative to ankles, sagittal trunk inclination and its upward component (sine and cosine of the angle). Resolve forward from the feet at that frame. Use the latest state and four first differences. Use no smoothing or interpolation and drop windows containing invalid samples. Standardize predictors on training data using equal total weight per participant. Regress height change in metres, with unpenalized intercept, minimizing weighted MSE plus 0.01 times the sum of squared slopes. No tuning. Score mean absolute error per person, then average people equally. For the moving subset, also report a paired resampling interval comparing ridge with each simple method. All estimates are conditional on having the markers. The optical protocols and marker locations differ.

Do not select the simpler or more detailed rig by inspecting the external results. Use the direction templates from COMFI for animation, with explicit adjustments for seat geometry, locked feet, settling the trunk and endpoint continuity, and describe those adjustments separately. No claims about clinical readiness, balance, forces or fatigue.

## Calibration details fixed before scoring

After the pilot, a scale check on the selected releases revealed LG-MIAR channels pinned to the EDF limit (e.g. coordinates of −3, −3, −3 giving a foot longer than 5 m). Mark these and all-zero marker triplets missing. Missingness was especially common for one heel at a time. Use both complete heel-to-toe vectors when present, or the single remaining vector. Require both ankles, hips and shoulders, and at least one complete foot. Repeat external evaluation requiring both feet. Treat foot length outside 0.11–0.38 m, midpoint hip height outside 0.25–1.4 m, trunk length outside 0.25–0.85 m, non-positive vertical trunk extent or undefined heading as missing. For the offline analysis use one median heading for each record and fill short marker gaps before smoothing. Do not smooth over long gaps. Require valid marker geometry throughout each scored segment. Count incomplete clock windows separately. For the forecasting analysis require valid input at five successive samples and valid outcome geometry at the endpoint. Intermediate future samples do not enter the computation. Use the same fitted COMFI models for both LG-MIAR visibility conditions.

## Fixed comparisons

![Direction templates and external forecast error](chair.svg)

All reported errors are means of per-person mean absolute errors. Each direction has equal weight in the shape summary. The LG-MIAR archive contributes 12 people to the forecast and 11 to the paired shape analysis. Shape and forecast have distinct denominators. In COMFI there were 154 rises and 154 descents. In LG-MIAR we excluded 24 crossing pairs on duration or gaps and 17 additional windows with missing observations. Of the remaining 38 rises and 38 descents, one rise belonged to a person with no retained descent. The 11 pairs of records therefore covered 37 rises and 38 descents. The two feet sensitivity analysis retained only five paired participants.

| Shape test | Direction | Pooled | Opposite reversed | Simple |
| --- | ---: | ---: | ---: | ---: |
| COMFI leave-one-person-out lean, ° | 6.03 | 6.09 | 6.87 | 22.10 |
| LG-MIAR lean, ° | 7.21 | 7.40 | 8.42 | 25.76 |
| LG-MIAR height, percentage points | 1.33 | 1.30 | 1.37 | 1.47 |
| LG-MIAR setback, percentage points | 17.72 | 17.98 | 18.20 | 59.35 |

The primary paired difference in external lean error was −0.18° (95% resampling interval −0.65 to +0.28, smaller for 6 of 11 people). Requiring both feet gave +0.04° (−0.67 to +0.74). The data did not resolve a directional advantage over pooling. Against simply reversing the other direction the difference was −1.21° (−1.94 to −0.48), a secondary comparison. Supplying height crossings anchors the endpoints of the central half of every curve. This makes the small height errors easy to achieve.

| 250 ms forecast | People | Windows | Ridge, mm | Hold, mm | Velocity, mm |
| --- | ---: | ---: | ---: | ---: | ---: |
| COMFI, all | 18 | 15,597 | 12.08 | 31.43 | 19.88 |
| COMFI, moving | 18 | 5,201 | 16.16 | 73.21 | 39.09 |
| LG-MIAR, all | 12 | 4,795 | 14.76 | 31.27 | 19.05 |
| LG-MIAR, moving | 12 | 1,524 | 20.60 | 78.95 | 43.37 |
| LG-MIAR, moving with both feet | 9 | 733 | 18.68 | 70.24 | 41.85 |

All 12 external moving-window averages favored ridge over velocity. Their paired difference was −22.77 mm (−27.47 to −18.21). `chair_transfer.py` forms the label from the observed hip midpoint five samples ahead. Past indices are 0 through 4 at 20 Hz and the label index is 9. Every comparison uses the same valid times within its visibility condition. No interpolation is applied in the prediction branch.

## Exploratory checks after the first results

After seeing the fixed comparison with constant velocity, test whether other body segments add information over the same model using just vertical hip height, its four differences, and an intercept. Include a one-parameter attenuated constant-velocity rule fitted on training records by squared error with equal participant weights. Compare moving (>0.10 m/s absolute trailing speed), remaining and all windows. Report the effect of using the original model only for moving inputs and carrying forward the current height otherwise. Split remaining windows by whether the next 250 ms moves at least 25 mm. This last label is for evaluation only. Assess sensitivity of the forecast to missing markers using the same both-feet subset. No parameter selection on these results. They reuse LG-MIAR, so they are exploratory. No patient-level clinical targets.

| LG-MIAR | Full, mm | Height only, mm | Damped velocity, mm | Hold, mm |
| --- | ---: | ---: | ---: | ---: |
| Moving | 20.60 | 21.29 | 41.18 | 78.95 |
| Other | 12.33 | 13.80 | 8.59 | 8.69 |
| Other, next change at least 25 mm | 15.58 | 29.76 | 45.87 | 52.66 |
| Other, next change under 25 mm | 12.02 | 11.68 | 3.61 | 2.88 |

The full model’s moving-window error averaged 0.69 mm below height alone (95% interval for the difference −1.99 to +0.72 mm). A rule that holds height when current absolute speed is at most 0.10 m/s lowered the overall external error from 14.76 to 12.18 mm. The same rule had little effect within COMFI (12.08 to 12.17 mm). Of the 3,271 slower external windows, 356 preceded a change of at least 25 mm. The full model did well there but often anticipated motion in the other 2,915. Conditioning on the outcome can favor one predictor. The two last rows diagnose errors retrospectively. They cannot be used to decide when to move.

## Limits and next experiment

- Both releases cover structured lab tasks with repeated transitions. Hip centres and greater trochanters are different measurement sites. A different seat, slow transfer, arm support or deliberate interruption may change both the shape and the errors. The estimates do not establish balance, effort, fall risk, treatment effects or clinical validity.
- Conditions on visible markers remove different portions of a task. The more stringent analysis changes which people can contribute. The offline interval is defined by an excursion in the same trial. It omits some preparatory and settling movement. Retargeting a virtual person changes the endpoints again.
- Windows overlap. We average within people first and sample people in the interval calculation. These intervals omit model-fitting uncertainty. Many comparisons share data. The follow-up requires new data for confirmation.
- A useful next test is a prospectively frozen model on a third release containing comfortable pauses, false starts and ascent into walking. Compare the history of hip height alone with a history that adds only trunk motion, then add ankle-relative translation. Use the same available history across fits. Score before the first foot leaves, with both false anticipations during rest and delays in detecting movement. A mixed archive with only pelvic markers cannot answer the trunk question.
