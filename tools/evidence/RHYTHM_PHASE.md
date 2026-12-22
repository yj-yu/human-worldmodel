# How much of the next chest movement follows a walking cue?

[Plan before reading guided belt data](https://github.com/yj-yu/human-worldmodel/blob/6a7917165afe440e5c69ab9c583a626f837c60e7/tools/evidence/RHYTHM_PHASE_PROTOCOL.md) · [Full results](rhythm_phase_results.json) · [24 s projections and the need for an anchor](RHYTHM_DRIFT.md) · [Respiration and ventilation](RHYTHM.md)

An instructed rate was a strong predictor of mean breathing rate. It did not establish the phase of the next movement of the thorax. We tested a model of this shorter timescale using the guidance and respiratory belt streams. A recent belt history and the cadence already provide much of the information. The current phase of the guidance cue made a small further improvement at two seconds.

## Predicting from the past

The AGH v1 release includes a 100 Hz EXL guidance log and a 400 Hz chest belt, with the same recorded start on the lab streaming layer clock. The belt timestamps were reconstructed by the provider. We checked start times and uniform sampling in all 84 guided trials. We used the provider’s rising direction for inspiration. We never shift traces to maximize their agreement. No spirometer signal was used for these timing predictions.

Every two seconds between 120 and 236 seconds of the bout, we used the measured cadence of the previous three seconds and the assigned ratio to project the cue forward. The last six seconds of chest samples set the initial chest displacement and direction. Each prediction was frozen from that point. We did not look up the future cadence, cues or measurements. We predicted 100 ms trailing means standardized by the 30 s **before** issue. There were 59 issues per trial, 4,956 across 14 adults. All were eligible. Even though some forecast windows overlap, the statistical unit is a person.

- **Mean** uses the previous 30 s mean. **Last** carries the most recent bin.
- **Carry** rotates the estimated chest state at the instructed rate. **Damped** also learns how fast to reduce its amplitude. Both know cadence and ratio.
- **Driven** allows the chest to relax toward a moving target determined by the current phase of the cue. We learn its phase shift and amplitude as a function of frequency, and the rate of relaxation. **Reversed** shifts that cue input half a cycle using the same trained coefficients.
- **Earlier** estimates the cue-to-belt relation from seconds 60–115 of this same trial. Only the decay comes from training participants. The other models receive the same latest chest history. No other bout of the participant is used.

The [continuous transition](rhythm_phase_fit.py) rotates both states analytically for arbitrary durations. A four-second step can be split at any intermediate time when cadence stays constant. We checked that property and independently refitted the selected regression by augmented least squares. [Signal extraction](rhythm_phase_data.py) and [scoring](rhythm_phase.py) are separate. A test replaces future belt and cue values and requires identical initial states.

## Withholding both person and assigned ratio

The table shows mean absolute error in units of each issue’s **past belt standard deviation**. The final two columns are paired differences, with 95% intervals from 10,000 participant resamples. We weighted issues within a trial equally, trials within a person equally and then people equally. Each participant and each commanded ratio were withheld together from coefficient and decay selection.

| Seconds ahead | Mean | Last | Carry | Damped | Driven | Reversed | Earlier | Driven − Damped | Earlier − Driven |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.5 | 0.85757 | 0.89434 | 0.48874 | 0.48800 | 0.48635 | 0.48979 | 0.47783 | −0.00165 [−0.00237, −0.00092] | −0.00852 [−0.01080, −0.00626] |
| 1 | 0.86949 | 1.33486 | 0.49389 | 0.49400 | 0.49056 | 0.50745 | 0.47972 | −0.00343 [−0.00470, −0.00225] | −0.01085 [−0.01478, −0.00711] |
| **2** | 0.85520 | 1.32134 | 0.50126 | 0.49927 | 0.49468 | 0.53647 | 0.48458 | **−0.00459 [−0.00751, −0.00163]** | −0.01010 [−0.01720, −0.00225] |
| 4 | 0.86039 | 1.06200 | 0.51994 | 0.52259 | 0.51695 | 0.63770 | 0.49954 | −0.00564 [−0.01297, +0.00198] | −0.01741 [−0.02729, −0.00766] |

At two seconds, Driven improved on Damped in 11 of 14 people. The difference ranged from −0.00549 to −0.00375 omitting one participant at a time. Corresponding root mean squared errors were 0.66567 and 0.67363. The change in MAE was −0.00508 [−0.00729, −0.00233] on interior ratios and −0.00361 [−0.01148, +0.00411] on the two extremes. Holding out only the person gave −0.00558 [−0.00826, −0.00265] across ratios. An intentionally reversed cue made estimates worse in all 14. This is a check of sensitivity to the input phase. No one was asked to reverse breathing.

Every joint Driven fold selected 0.1/s. Damped selected 0.025/s in 29 fits and 0.05/s in 55. The earlier relation used 0.4/s in 46 fits and 0.8/s in 38. Using seconds 60–115 helped 10 of 14 people compared with Driven at two seconds. This is calibration **within** an already guided bout. There is no evidence here about a different visit or abruptly changing the instruction.

## What the timing does not show

The improvement from including the control phase was less than one percent of Damped MAE. Gait artifact, belt response, the reconstructed clock, the mostly fixed order of the six cues and time-varying behavior can all affect it. Overlap of training folds and repeated use of this study are outside the reported resampling intervals. There is no adjustment for multiple comparisons. Predictions concern one recorded waveform. They cannot measure tidal volume, locate a diaphragm or determine oxygen use. No clinical or training recommendations follow.

## Reproduction

From the project root with Python 3.12, NumPy 2.5.5 and curl. Keep the source folder outside the repository. The second download verifies 84 additional public files (725,324,179 uncompressed bytes) and stores them locally as gzip files. The reader verifies hashes of the original uncompressed bytes.

```bash
python tools/evidence/rhythm_download.py "$work/agh-walk"
python tools/evidence/rhythm_download.py "$work/agh-walk" --belt
OPENBLAS_NUM_THREADS=1 python tools/evidence/rhythm_phase.py "$work/agh-walk" --check
python -m pytest -q tests/test_rhythm_phase.py
```

**Source.** Ludwin Molina Arias, Patryk Ciężarek, Magdalena Smoleń, Anna Broniec-Wójcik and Joanna Zyznawska. [Treadmill walking at prescribed strides per breath, kinematics, respiration, and gas exchange](https://doi.org/10.58032/AGH/D5WLM0), AGH University of Krakow, RODBUK v1, 2026. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We aggregated trailing bins, trained and scored timing models and published group results. No individual traces or personal fits are included.

## Starting a 3D clock when no belt is available

[Follow-up plan](https://github.com/yj-yu/human-worldmodel/blob/3e607d917173765f7f79daa05616a5f59c54d72d/tools/evidence/RHYTHM_CLOCK_PROTOCOL.md) · [Results including all baselines](rhythm_clock_results.json) · [Scoring](rhythm_clock.py)

The main demonstration has no measured chest movement. Can the control clock alone predict even the direction of change? We initialized the oscillator at its equilibrium with the recorded cadence, guidance phase and command. These estimates used no chest data from the test walker. The measured belt and its recent scale define the target during scoring. The task still assumes a known, active metronome.

The primary two-second MAE was 0.6210, a difference of −0.2342 [−0.3088, −0.1513] from the centered baseline of 0.8552. This favored the projected phase in 13 of 14 people. Differences remained between −0.2594 and −0.2229 when leaving out one person. At the same horizon, fitting the projection directly gave 0.6315, reversing the sign gave 1.2990, using the most recent chest state gave 0.4947 and knowing the 60–115 s calibration alone gave 0.4946. The last two estimates each require a belt at some point in the trial.

**Direction** means whether the signal rose or fell over the half-second ending at the forecast horizon. At two seconds this uses the change from 1.5 to 2.0 seconds after issue. There were no measured ties or dropped bouts. Each horizon uses 4,956 issues, averaged over bouts and then people. Intervals use the earlier paired resampling scheme.

| Horizon | No belt MAE | Agreement | Balanced accuracy | Always rising | Recent chest | Earlier calibration |
|---|---:|---:|---:|---:|---:|---:|
| 0.5 s | 0.6254 | 80.31% | 80.48% | 49.35% | 84.89% | 84.08% |
| 1 s | 0.6207 | 77.97% | 78.18% | 49.23% | 84.26% | 83.58% |
| 2 s | 0.6210 | 79.30% | 79.52% | 48.75% | 83.09% | 83.29% |
| 4 s | 0.6309 | 79.08% | 79.30% | 49.01% | 82.26% | 82.93% |

Two-second agreement was 29.30 [23.71, 34.22] percentage points above chance and 30.55 [24.70, 35.82] above always guessing a rise. All 14 participants had agreement above chance. The interior and extreme ratios gave 80.51% and 76.88%. Omitting the person alone gave 79.18%. The earlier calibration improved agreement by 4.00 [1.94, 6.44] points over using the guidance clock alone.

The signal can reflect other motion, including stepping. The clock identifies no absolute phase of airflow and supplies no respiratory volume, health state or diagnosis. In particular, the measured cue phase was known in each trial. Matching an animation to a metronome cannot tell us how an uncued walker breathes. This is an exploratory follow-up on the same people.

Run `OPENBLAS_NUM_THREADS=1 python tools/evidence/rhythm_clock.py "$work/agh-walk" --check` with the same pinned files to reproduce the second analysis.
