# Walking power in the browser

[Source analysis](JOINT_POWER.md) · [Independent study](RAMP_TRANSFER.md)

## What changes with the inputs

The uncalibrated view interpolates 15 observed condition means in speed (0.8, 1.0, 1.2 m/s) and slope (−10°, −5°, 0°, +5°, +10°). Each treadmill participant contributes the same weight. At every joint the model stores the mean power waveform, the 10th and 90th percentiles of ten individual median waveforms, mean angle and mean moment. Multiplying displayed group means would change the calculation. Power was calculated before aggregation. Between conditions the display linearly blends adjacent summaries. The percentile envelope describes variation in this group. It gives no coverage guarantee for a new person.

The browser reports **one limb** over a complete stride from heel strike to heel strike. It draws the opposite leg half a stride later for orientation. Power is signed, in W/kg. Positive and negative work magnitudes integrate the corresponding rectified samples, using trapezoids with step duration T/(n−1). Net work is positive work minus the absorbed magnitude. Multiplying by a mass gives illustrative W and J. Mass alone cannot personalize a normalized waveform. These quantities never feed into the daily energy balance.

### A level trial

Use a numeric time-normalized CSV with the exact header `phase_pct,hip_w_kg,knee_w_kg,ankle_w_kg`. Provide signed power for the complete **level** stride in W/kg. Phase runs from 0 to 100 inclusive with tolerance 0.01 percentage points. Use comma separators, decimal points and a single header. No metadata, identifying details, units in cells, blank rows, ragged data or formulas. The reader rejects missing or nonfinite values, flat all-zero channels and magnitudes beyond 20 W/kg. These thresholds limit the file format and display range. They have no diagnostic interpretation. Only local in-memory processing is required.

- **150 rows, treadmill.** Select the trial's actual speed from 0.8, 1.0 or 1.2 m/s. For ±5° the group prediction uses only the source level and ±10° endpoints, as does the duration. Add either all the level residual or (1+b)/2 times the residual. The deployed coefficients and endpoint means use all ten source participants. Leave-one-person-out scores in the study use nine.
- **100 rows, overground.** Use normal walking and the fixed 1.0 m/s source template. Predict ±10° using b, the mean and timing from the corresponding treadmill endpoint, and a 100-point resampling including both endpoints. For ascent a 36-sample forward rotation of this prediction gives the alignment used in the independent study. For display the inverse rotation instead puts the study outcome on the heel-strike axis. Work on this axis uses an assumed treadmill stride duration. There is no measured overground duration in this file.
- **Example.** The mean normal-walking waveform from 19 complete people in the second study provides a reproducible public trial. Only this built-in case includes its corresponding measured group-average ramp outcome. A difference between group means is distinct from the mean of the 19 individual absolute errors in the report.

For the validation chart, ascent errors are reindexed on the heel-strike axis. The observed local training lags all agree at 35 samples. The direct model uses 36. We verify that all local holdouts agree before rotating a pooled error profile. Neither rotation changes the mean error.

A personal trial changes only kinetic predictions. The angles, stance window and other visual cues use the reference group. Personal power at untested intermediate grades is unavailable.

## Contact and consistency checks

Using an unqualified arithmetic mean of the released first foot orientation component can distort a joint chain. At 696 of 22,500 person-condition-phase points, `−FootProgress − 90°` differs by more than 90° from `hip − pelvis − knee + ankle`. The median absolute discrepancy is 0.72°, but even the mean across ten people differs by up to 36.17°. We do not know the source of these differences. The moving foot uses the relative joint chain throughout. This display choice never alters the scored power. Only motion curves smooth the endpoint seam. The numerical plots preserve both samples.

The display uses a two-link inverse kinematics solve for fixed bone lengths and contact on the tilted belt. The rolling constraint follows the rendered shoe tread, including toe blending. In the 15 grid conditions at 201 phase points per stride, the largest absolute difference between right knee flexion in the rig and the input mean was 1.76°. The lowest tread point remained within 0.051 mm of the top plane. All four base pads stay level on descents and ascents. The same bounds held at 81,405 sampled phases in 405 conditions on a denser grid of five speeds and 0.25° steps. These are renderer consistency checks. There are no paired 3D scans of these individuals or measured soft tissue motions, arm motion or breathing in this model.

## Build and check

With the same verified inputs as the independent study, use Node and the Python versions listed there.

```sh
python -m tools.evidence.joint_power_export /path/to/Normalized.mat /path/to/reference-zips --check
python -m tools.evidence.joint_power_browser /path/to/Normalized.mat /path/to/reference-zips
python -m pytest -q tests/test_joint_power_studio.py
node tests/world_joint_power.cjs --sweep
```

The browser check compares 309 profiles (121,950 power values, 309 timings and 1,170 treadmill work values) against NumPy using a local pipe. Maximum absolute differences in this build were below 0.000001 W/kg and 0.00000007 J/kg. The JavaScript table contains only pooled summaries, fit parameters, identifiers for source studies and aggregate errors.
