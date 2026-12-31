# A faster pulse can conceal a smaller stroke

[Analysis plan](https://github.com/yj-yu/human-worldmodel/blob/0fe29e4b0976d03c0185122bd5faa7bba82d1bc7/tools/evidence/TILT_RESPONSE_PLAN.md) · [Results](tilt_response_results.json) · [All-person fit](tilt_response_fit.json) · [Independent check](tilt_response_verify.py)

**Early pulse did not resolve subsequent stroke volume.** On tilt up the absolute error in stroke volume after 30 seconds was 10.30 mL per beat before and 10.37 after adding the early pulse measurement. By contrast, carrying an observed early stroke volume forward gave 4.17 mL. The reference is an impedance monitor's beat estimate. There was no simultaneous invasive measurement of stroke volume.

## Signals and clock checks

[Schellenberger et al., 2020](https://doi.org/10.1038/s41597-020-00629-5), [Figshare revision 2](https://doi.org/10.6084/m9.figshare.12186516.v2) ([CC BY 4.0 per DataCite](https://api.datacite.org/dois/10.6084/m9.figshare.12186516.v2)). We derived phase summaries and fitted trajectories. See the [authors in the source index](../../docs/15-source-index.md). These records overlap the population in the [PEPbench timing experiment](EJECTION_CLOCK.md).

The experiment used passive 70° tilt and then a return to horizontal. The staff marked movement start and end. At each press the signal dropped below 1.7 V for at least 150 ms. Median movement duration was 16.19 s up (15.09–17.59) and 15.46 s down (14.23–17.04). A smooth movement between these markers is illustrative. The exact angle as a function of time is unknown.

Of 30 people, 26 had a resting monitor record. From the three phases take the 71 files with monitor parameters available according to the study workbook. Check against the second ECG channel. The largest median absolute bandpassed waveform within ±6 s of the monitor clock occurred within 50 ms of zero for all 213 stacks (three per recording). This is a timing check on stacks of 30 beats. Individual beat times and button presses have additional uncertainty.

| Phase | Records | Timed movements | Beats | Complete beats |
|---|---:|---:|---:|---:|
| Rest | 26 | — | 16,565 | 15,749 |
| Tilt up | 22 | 22 | 19,606 | 18,822 |
| Return | 23 | 22 | 14,812 | 14,705 |

Skip nonpositive or missing values, inconsistent ordered pressures and ejection times at least one cycle long. Keep a participant when the starting reference contains at least 20 valid beats and each window at least three. Use medians within people, then give people equal weight. During movement there are three equal-duration bins. After movement there are 18 ten-second bins.

For ascent 22 people had both records, 21 had a usable resting baseline and 17 had every bin. For return, 22 had both records, 21 had two button marks and all 21 had complete bins. Completeness can select for stable signals. The starting reference is the last two minutes of the earlier resting record on ascent, the last two minutes of the elevated recording on return. Other maneuvers intervene before ascent. A return begins after a prolonged elevated phase, so the two three-minute displays cannot be concatenated as a continuous recording.

## Observed panel means

| Window | HR (bpm) | SV (mL) | LVET (ms) | Mean pressure (mmHg) | CO (L/min) |
|---|---:|---:|---:|---:|---:|
| Up · earlier rest | 59.0 | 91.7 | 324 | 84.9 | 5.35 |
| Up · 20–30 s | 77.4 | 67.7 | 277 | 90.4 | 5.14 |
| Up · 170–180 s | 84.0 | 64.8 | 275 | 92.3 | 5.42 |
| Down · previous elevation | 85.1 | 67.8 | 271 | 95.4 | 5.71 |
| Down · 20–30 s | 63.6 | 92.8 | 318 | 87.1 | 5.80 |
| Down · 170–180 s | 57.1 | 93.3 | 325 | 90.3 | 5.19 |

HR is heart rate, SV stroke volume, LVET left ventricular ejection time, CO cardiac output. Calculate CO on each beat by multiplying HR and SV and dividing by 1,000. This is consistent with the monitor's HZV field to an average absolute difference below 0.000001 L/min, an arithmetic check only. A mean of within-person median products differs from the product of two group means. The simulator recomputes CO from the displayed trajectory before rounding.

## What was predictable for a new person?

Hold out all records of one person. Fit separately by direction, channel and time. The initial ridge regression uses starting HR and the starting value of that channel. The pulse model adds HR change through the 20–30 s observation. The joint model also sees the observed change of the channel in question. Standardize on training people only. Minimize mean squared error plus 0.1 times squared slopes. The measured outcomes of the held-out person are unavailable except for the designated starting and optional update windows.

On the full ascent trajectory, using baseline values unchanged gave HR, SV and LVET mean absolute errors (MAE) of 20.80 bpm, 24.32 mL and 45.51 ms. The initial regression gave 7.74, 10.54 and 19.37. On return, the same comparison was 23.22, 26.32 and 47.59 versus 7.39, 19.15 and 16.48. An average change added to the baseline did better for return SV at 16.43 mL. The starting pressure was already competitive. Full ascent systolic error was 8.88 mmHg using the unchanged starting value and 9.65 for initial regression.

### Later period, 30–180 s after movement stops

Errors average over 15 bins per person. Carrying early measurements assumes all six channels are available. An update with HR alone has less information.

| Direction and inputs | HR | SV | LVET | Systolic | Mean | Diastolic | CO |
|---|---:|---:|---:|---:|---:|---:|---:|
| Up · initial regression | 7.70 | 10.30 | 19.22 | 9.54 | 8.97 | 8.48 | 0.99 |
| Up · add early HR | 6.59 | 10.37 | 19.90 | 10.19 | 9.29 | 8.67 | 1.07 |
| Up · joint update | 6.59 | 6.75 | 17.17 | 6.62 | 4.68 | 4.25 | 0.82 |
| Up · carry early measurements | 7.91 | 4.17 | 14.91 | 5.95 | 4.01 | 3.59 | 0.48 |
| Down · initial regression | 7.67 | 20.60 | 16.06 | 9.42 | 9.05 | 8.90 | 1.07 |
| Down · add early HR | 4.39 | 18.96 | 15.72 | 9.77 | 9.21 | 9.20 | 1.07 |
| Down · joint update | 4.39 | 6.59 | 10.09 | 6.69 | 4.52 | 3.86 | 0.46 |
| Down · carry early measurements | 5.44 | 4.11 | 9.92 | 6.12 | 4.79 | 4.39 | 0.53 |

The primary SV change was +0.069 mL, with 9/17 improving and a 95% percentile interval from −1.37 to +1.93. This failed both accuracy criteria. Deleting a person and refitting gave changes between −1.86 and +0.76. Shifting both markers by −3 or +3 s gave +0.03 and −0.25, using releases −0.41, and keeping only HR and SV validity criteria +0.02 (20 people). Cohort membership can change in these checks.

On return the HR error fell by 3.28 bpm (20/21 improved, −4.75 to −1.89) but the SV difference was −1.64 mL (14/21, −4.29 to +1.63). These secondary intervals resample the fixed held-out errors 10,000 times by participant. They omit the effects of refitting overlapping training sets and of selecting among endpoints.

### Additional comparisons after seeing the results

When a channel is observed, start from its new value and add the average change since that bin in the other people. This simple continuation gave HR and SV errors of 6.06 bpm and 4.17 mL on ascent, 3.66 bpm and 4.31 mL on return. With both inputs CO error was 0.42 and 0.35 L/min. These replay choices were explored on the same sample. They need independent validation. A pulse-only correction should leave SV, LVET and pressure estimates alone. The product will still change.

We also revisited [Q–B and estimated R–B](EJECTION_CLOCK.md). Fit on the earlier supine interval with direction-specific regression and hold out the entire person. For 18 paired tilt-up phases, Q–B MAE was 10.16 ms, versus 22.53 preserving the baseline, 26.12 with the frozen interview rule, 10.76 adding the mean change and 10.78 including both rates. On return (19 people) the corresponding errors were 8.75, 9.39, 9.55, 9.57 and 9.62 ms. Estimated R–B errors using the early interval alone were 10.73 and 8.53 ms. These are phase summaries from separate annotation windows. Q–B describes time **before** ejection. LVET describes its duration. Interpolated beat animation between the phases is illustrative.

## Reproduce with external data

Use Python, NumPy, SciPy and openpyxl. Put the three unmodified Figshare v2 ZIPs and `additional_data.xlsx` in one external directory. Use the [Guardian annotation ZIP revision 2](https://doi.org/10.17605/osf.io/gyh75) separately. The loader checks an aggregate hash of the actual channels. A local selection of MAT variables can substitute for the archives if this hash is identical. No data download occurs during repository tests.

```sh
python -m tools.evidence.tilt_response_study "$FIGSHARE" "$LABELS" --check
python -m tools.evidence.tilt_response_verify "$FIGSHARE" "$LABELS"
python -m pytest -q tests/test_tilt_response.py
```

The second program recomputes the intervention marks, bins, held-person forecasts, primary interval and timing models via separate algorithms. It shares the file loader. The first also verifies all three alternative clock settings.
