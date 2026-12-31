# Why a better average flow can still miss a renal pulse

[Plan before refitting](https://github.com/yj-yu/human-worldmodel/blob/c025b498917a8c351218eb22d3b829d1492304dd/tools/evidence/RENAL_CLOCK_PLAN.md) · [Plan in this directory](RENAL_INLET_PLAN.md) · [Computed comparisons](renal_inlet_results.json) · [Independent replay](renal_inlet_verify.py)

A model with the correct **cycle mean by construction** still peaked too late and too high. In separate training-only comparisons, fitting the velocity profile pushed parameters to the edge of the grid. Among 6,075 choices using ultrasound-based timing, the one minimizing training squared error made held-out peak timing **worse** than the generic tree. This is an exploratory check on the same volunteers as the [opposite-artery experiment](RENAL_WAVE.md). It suggests a limit of this model and fitting procedure. It cannot identify a unique cause of the mismatch.

## Three distinct measurements

1. In [Sørensen et al., 2018](https://doi.org/10.1038/s41598-018-33675-6), Tables 2–6, the average ultrasound events were 55 ms after ECG R for aortic opening, 128 ms for peak systolic velocity and 342 ms for closure. There were 42 included volunteers, with fewer observations for some landmarks. The methods specify the peak of the aortic profile in the five-chamber view. We use this timing to shape the ventricular volume input. A velocity peak need not be a volume-flow peak.
2. In the [Guardian impedance comparison](EJECTION_CLOCK.md) we estimated a supine R–B median of 97.74 ms using an inferred R. Moving the entire inlet to this onset is a sensitivity exercise. The impedance feature, valve event and renal scanner trigger were never measured together.
3. In [Keegan et al., 2015](https://doi.org/10.1186/s12968-014-0105-x) we digitized **mean speed across a fixed cross-section** in Figure 3, 1–2 cm from each renal origin. Of 20 repeat recordings, use the 19 included by the study. Average the two sides within a person then average people. The observed mean time of each trace's maximum was 132 ms, and its mean maximum was 492 mm/s. These are peaks of individual digitized curves. The maximum of their average can be different. ECG trigger and digitization error remain possible. The 10 ms grid interpolates curves acquired at a nominal 19 ms resolution.

Sørensen and Keegan are CC BY 4.0 ([terms](https://creativecommons.org/licenses/by/4.0/)). The adaptations are event-based waveform construction, curve extraction, aggregation and model fitting. [Willemet et al., Table A1](https://doi.org/10.1152/ajpheart.00175.2015) is the source for the existing [55-artery simulation](../../docs/78-arterial-pulse.md).

## Keeping the total volume fixed

At 70 beats/min and 72 mL per beat the ascending aorta receives 5,040 mL/min. In the generic tree the two renal arteries together receive about 1,323 mL/min. Table 1 of the MRI paper reports mean flow 413 mL/min **per kidney** and mean velocity 253.5 mm/s in the first scans. Their ratio gives an effective area 27.15 mm² or diameter 5.880 mm. A ratio of means is not a measured mean diameter. These summaries include the same volunteers as the repeats, so the fixed comparisons describe consistency, not generalization.

Keep the segment taper. Change both renal diameters to reach that effective area at 15 mm, recompute the transmission lines and characteristic impedances, then solve for a common terminal resistance multiplier of about 1.83. The mean rates are now 412.88 and 413.12 mL/min. Calculate velocities with Q/A, keeping the diameter constant over a cycle. The instantaneous rate through both kidneys can differ from their cycle mean. All other terminals continue to receive the remaining mean flow in the same network.

The normalized ultrasound-based input has a beta profile and one unit of integrated volume before scaling. The 32-harmonic taper places 0.263 mL of absolute input outside the nominal ejection interval in the reference example. Its tiny negative lobe is numerical. The table gives the error at 15 mm over 50–650 ms after R. Every row uses the original 10-person sample.

| Fixed choices | Velocity MAE (mm/s) | Time of maximum MAE (ms) | Maximum MAE (mm/s) |
|---|---:|---:|---:|
| Original ventricular input | 323.76 | 98.0 | 693.92 |
| Ultrasound timing | 330.85 | 88.0 | 663.68 |
| Plus width only | 212.48 | 83.5 | 504.29 |
| Plus resistance only | 167.92 | 83.5 | 504.78 |
| Plus both adjustments | 152.95 | 78.0 | 382.45 |
| Both, original input | 137.67 | 93.5 | 385.79 |
| Both, onset at estimated impedance B | 176.57 | 123.5 | 381.55 |
| Both, 0.75× wave speed | 136.64 | 98.0 | 270.46 |
| Both, 1.25× wave speed | 173.94 | 73.5 | 500.67 |
| Both, hypothetical opening at R | 148.92 | 28.5 | 381.64 |

The earlier benchmark sampled at the branch origin. The original 323.14 mm/s error there changed by just 0.62 mm/s at 15 mm. In the adjusted ultrasound case the right speed peaks at 213 ms, 883 mm/s. At the unmodified speed factor the peak is about 84 ms after the smoothed aortic input maximum. This difference includes reflections and waveform shape, so it cannot be read as pure travel time. Moving the assumed onset all the way to R improves one timing measure, but does not establish that ejection actually began there.

## Training on other people

For each held-out person, select the smallest mean squared error on the remaining participants. Exclude both arteries of that person and use no first recording in the grid fits. Never use the Table 1 mean targets for these fits. Width, flow share, wave speed and timing are shared across all training people and both sides. No velocity gain or clock advance is added. The last comparison alone receives the opposite first scan as input.

| Train-only selection | Choices | Velocity MAE (mm/s) | Centered MAE (mm/s) | Maximum time MAE (ms) |
|---|---:|---:|---:|---:|
| Width and bilateral flow fraction | 25 | 141.12 | 139.74 | 78.0 |
| Add speed, source shape and three event times | 6,075 | 105.41 | 95.53 | 117.0 |
| Also allow earlier peaks and onset at R | 10,800 | 84.11 | 69.97 | 97.5 |
| Mean waveform for each side | — | 61.74 | 37.64 | 33.0 |
| Opposite first scan and one learned weight | — | 42.30 | 25.09 | 21.0 |

All ten constrained folds selected 6.4 mm, 0.8× speed, 42/150/372 ms and exponent 1. The bilateral fraction varied between 17% and 20%. Only one volunteer improved over the mean waveform. All ten expanded fits selected onset at R. We retain that grid only to diagnose model limitations. The constrained velocity MAE was 105.34 and 105.42 mm/s at color thresholds 35 and 85.

Only three constrained settings were within 5% of the lowest all-person mean squared error. All were at the upper width and lower speed edges. A narrow set of edge solutions on a restricted grid cannot identify a volunteer's physiological parameters. An independent simultaneous recording of ECG, proximal aortic flow and both renal waveforms, with lumen areas and trigger calibration, would help distinguish the source, propagation and observation effects.

## Reproduction

Use the external image from [the first MRI experiment](RENAL_WAVE.md#reproduction). The numerical implementation needs Node and NumPy. The digitizer also needs Pillow. The browser uses the same network as the primary fit. The second program composes complex two-port matrices in SI units, solves its own steady resistances, uses a separate pixel reader and repeats the 10,800-choice scoring.

```sh
python -m tools.evidence.renal_inlet "$dir/wave-000.jpg" --check
python -m tools.evidence.renal_inlet_verify "$dir/wave-000.jpg"
python -m pytest -q tests/test_renal_inlet.py tests/test_renal_wave.py
```
