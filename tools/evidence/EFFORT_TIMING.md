# Setting the rhythm of an exercise change

[Protocol fixed before the comparison](https://github.com/yj-yu/human-worldmodel/blob/aff123042529aa790ca10bae527a2802e8c8613d/tools/evidence/EFFORT_TIMING_PLAN.md) · [Data description and archive](https://doi.org/10.6084/m9.figshare.7473191.v4) · [Code](effort_timing.py) · [Independent lag check](timing_verify.py) · [All aggregates](effort_timing.json)

## How closely did ankle timing match the prescribed pedalling rate?

The primary rule met the prespecified 90% target exactly. Of 40 cycling stages, 36 were within 5% of the prescribed cadence. One fewer successful stage would have missed the threshold. All ten participants contributed four stages each. The middle half of per-person agreement fractions spanned 81–100%. These are repeated observations in a small sample. Three out of four conditions requested 70 rpm, and no crank angle signal measures compliance.

| Target | Attempted | Accepted | Within 5% | Mean absolute difference among accepted, rpm |
| --- | ---: | ---: | ---: | ---: |
| 70 rpm | 30 | 30 | 29 | 2.07 |
| 100 rpm | 10 | 10 | 7 | 6.37 |
| Both | 40 | 40 | 36 | 3.15 |
| Both, strongest spectral peak | 40 | 39 | 35 | 3.37 |

The comparison based on the largest spectral peak missed the threshold. It rejected one stage, counted here as a failure. Across tasks, it sometimes selected two cycles per stride. At 0.9 m/s on level ground it gave 183.1 steps/min among five accepted people, compared with 93.0 among ten using the time lag. A peak alone gives no guarantee that a foot contacted a surface.

## How often was this usable outside of cycling?

Select the same two 120-second windows per stage, beginning 60 and 210 seconds into the activity. Estimate an ankle period using mean-centered three-axis autocorrelation. The shortest peak of at least 0.35 and at least 85% of the largest peak sets the timing. Require both ankles to agree in each window, then agreement between windows. Walking, running and stepping use two steps per ankle period. The same inputs and rule were used for all tasks. There were 195 supported stages. Three additional active stages in the [response study](EFFORT.md) used unsupported code 10.

| Code | Setting | Accepted / recorded | Median [middle half], steps/min or rpm |
| --- | --- | ---: | ---: |
| 1 | Walk 0.6 m/s | 6/10 | 81.53 [74.43, 85.16] |
| 2 | Walk 0.9 m/s | 10/10 | 92.95 [89.35, 97.48] |
| 3 | Walk 1.2 m/s | 9/10 | 109.33 [104.64, 110.67] |
| 4 | Walk 0.6 m/s, 4° | 4/10 | — |
| 5 | Walk 1.2 m/s, 4° | 10/10 | 104.48 [103.18, 107.53] |
| 6 | Walk 0.6 m/s, 9° | 3/10 | — |
| 7 | Walk 1.2 m/s, 9° | 10/10 | 105.86 [103.50, 108.72] |
| 8 | Backward 0.4 m/s | 3/10 | — |
| 9 | Backward 0.7 m/s | 3/10 | — |
| 11 | Walk 1.2 m/s | 10/10 | 107.08 [105.56, 111.18] |
| 12 | Run 1.8 m/s | 10/10 | 150.40 [145.62, 158.89] |
| 13 | Run 2.2 m/s | 9/9 | 156.49 [154.72, 166.63] |
| 14 | Run 2.7 m/s | 9/9 | 162.15 [158.68, 165.96] |
| 15 | R1, 70 rpm | 10/10 | 69.03 [68.33, 69.87] |
| 16 | R3, 70 rpm | 10/10 | 68.84 [68.30, 69.77] |
| 17 | R5, 70 rpm | 10/10 | 69.64 [68.54, 70.71] |
| 18 | R1, 100 rpm | 10/10 | 96.35 [94.96, 96.60] |
| 19–21 | Stairmill | 0/9, 1/9, 2/9 | — |

Only groups of five or more contribute timing estimates. The two 1.2 m/s walks were part of different activity sets. In the nine paired records, the median absolute difference was 1.47 steps/min [1.21, 1.97]. Estimated cadence increased in order in four of five complete walking records and eight of nine walk/run records. The other comparisons each had fewer than five complete records.

The demo uses these population medians solely for movement timing. The cycle follows commanded rpm. At unsupported rates the motion uses an illustrative reference. The stairmill uses the explicitly [exploratory directional spectrum](STAIRS.md) from the earlier analysis. The motion does not recover the first stride after a switch or the phase of either leg's EMG. It cannot inform, recalibrate or score the [gas and pulse](EFFORT.md) or [15-second sensor](EMG_EARLY.md) models.

## Reproduce

Start with the [synchronized cache](STAIRS.md#reproduce). Keep the original data outside the repository.

```sh
python tools/evidence/effort_timing.py "$work/effort" --check
python tools/evidence/timing_verify.py "$work/effort"
python tools/evidence/effort_assets.py --check
python -m pytest -q tests/test_effort_timing.py tests/test_effort_lab.py
```

The direct time-domain check recomputed the primary estimates on 780 ankle traces, checked command agreement and group quartiles, and verified each selected spectral bin against its two neighbors by direct Fourier projection. The largest primary rate difference versus FFT autocorrelation was 2.14 × 10⁻¹³ cycles/min or less.

## Transitions on the display

A 1.25 s quintic blend carries stride phase and belt travel across the new command. Integrate the same blend for step count and travel, and interpolate the angle with its instantaneous value. This is an animation convention. Neither the individual acceleration nor event timing within a stride was observed. The running belt follows the command. Its marker template is limited to 2.5–4.5 m/s, so the 1.8 and 2.2 m/s runs use the slowest reference shape with adjusted stance travel. The incline profiles cover 0.8–1.2 m/s at 0–10°. The 0.6 m/s incline uses the nearest shape. Backward playback reverses the phase of a level-walk template. The repeated stair geometry uses a 146 mm illustration height.

The lowest point of each moving tread includes the rounded lugs, with the same tread detail during playback and pause. Add the lowest bare-foot height from the leg solver to a 0.05 mm tolerance above the transverse stripe. This retains airborne periods in the run. Test both shoe meshes directly against the plane at −1.60 mm. The belt itself is at −1.80 mm. Raised side markings begin at 201 mm from center.

```sh
node tests/world_effort_motion.cjs --dense
```

At 96 or more samples/s for all 45 same-task treadmill command pairs, including unchanged settings, the check examined 5,327 poses and 10,654 shoe surfaces (two detail levels). The minimum gap after subtracting flight height was 0.04997 mm. Maximum lateral extent was 189.22 mm. Maximum longitudinal extent was 584.54 mm inside an 820 mm half deck. A total of 249 poses had more than 1 mm of flight. These checks concern geometry in the simulation and supply no measured stride or force accuracy.
