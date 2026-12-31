# Will a level walking trial help on a ramp in a second laboratory?

[Pre-specified analysis at 097918a8](RAMP_TRANSFER_PLAN.md) · [Six coefficients](ramp_transfer_fit.json) · [All aggregate scores](ramp_transfer_results.json) · [Treadmill development](JOINT_POWER.md)

Yes for average waveform error in these data. A personal correction reduced error for 17 of 19 people compared with a local ramp reference. Transferring the original laboratory's entire model without any ramp records from the second one also helped relative to that model's own baseline. The latter errors remained larger. The experiment requires laboratory power measurements during level walking. It does not establish accuracy from a phone, a motion label or body mass alone.

## Design and completeness

The [source study](https://doi.org/10.1038/s41597-021-01057-9) contributed ten people. Fit one bounded multiplier per joint and direction across all three treadmill speeds at 0° and ±10° only. For a given direction and hip, knee or ankle, add b × (the person's level waveform − the reference level waveform) to the reference ramp waveform. Both references come from the same laboratory within each comparison. No refitting of b used the new study. The target here is ±10°, with the entire multiplier b applied. At ±5° in development the multiplier was (1 + b)/2.

The [other study](https://doi.org/10.1038/s41597-026-08739-2) measured movement in twenty young adults without known significant gait or neuromuscular disorders. Use each person's trial means, unweighted across people. Of 20, one had 25 missing ascent phases across all three original power channels. The other **19** had positive point counts ranging from 1 to 6 at level, 1 to 5 downhill and 1 to 6 uphill. Two people lacked complete filtered ascent power, leaving **18** for that sensitivity. We performed no gap filling.

The investigators' [processing code v1.0.0](https://doi.org/10.5281/zenodo.17122075) uses toe-off for ascent and foot strike otherwise. For each held-out participant the other 18 participants' vertical forces put initial contact 35 samples later on ascent, out of 100 samples. This also held for all two-person holdouts using 17 for alignment. The target waveforms were untouched. No held-out ramp signal informed its own prediction.

## With local reference curves

For each participant the other 18 provided mean ramp and level profiles at the target laboratory. Absolute errors in W/kg average all phases, joints, directions and people equally. Peak columns use the largest positive value and magnitude of the most negative value of each mean waveform, with absent peaks set to zero.

| Prediction | All | Down | Up | Peak generation | Peak absorption |
|---|---:|---:|---:|---:|---:|
| Own level carried forward | 0.40008 | 0.39650 | 0.40366 | 0.78484 | 0.67875 |
| Local ramp mean | 0.23332 | 0.24380 | 0.22284 | 0.55464 | 0.39419 |
| Add full level deviation | 0.22521 | 0.24149 | 0.20892 | 0.45459 | 0.36351 |
| Add weighted deviation, skip alignment | 0.25318 | 0.22827 | 0.27810 | 0.55518 | 0.41300 |
| Add weighted deviation, align | 0.21569 | 0.22827 | 0.20310 | 0.44686 | 0.35887 |

The primary difference against the local ramp mean was **−0.01763 W/kg** (7.6% reduction, 95% paired participant bootstrap interval −0.02878 to −0.00675). This met the pre-specified criterion. The additional difference against full transfer was −0.00952 (−0.01504 to −0.00408, 15/19 better). Filtering gave 0.21522 → 0.19464 versus the corresponding mean (difference −0.02058, interval −0.03160 to −0.00974, 16/18 better).

Two further controls help interpret this result. Withholding both recipient and donor, the correct personal trial yielded 0.21612 versus 0.25860 when swapped, averaged across donors per person (18/19 better, difference −0.04248, interval −0.05292 to −0.03100). Skipping the alignment made performance worse than the ramp mean. Only ascent changes in this last comparison.

## Without local ramp data

Use the source treadmill average at 1.0 m/s and the new person's normal level measurement only. Use the fixed shift of 36 points for ascent. The overground walking speed is unknown to the model. The other two nominal speeds are sensitivity checks.

| Prediction | All | Down | Up | Peak generation | Peak absorption |
|---|---:|---:|---:|---:|---:|
| Treadmill ramp mean | 0.31709 | 0.33022 | 0.30396 | 0.67962 | 0.49472 |
| Add full level deviation | 0.28588 | 0.29643 | 0.27533 | 0.54177 | 0.35671 |
| Add weighted deviation | 0.27104 | 0.28035 | 0.26173 | 0.56027 | 0.39368 |

Relative to the treadmill mean, weighting reduced average error by 14.5% (−0.04605 W/kg, −0.05954 to −0.03187, 17/19 better). Relative to full addition, the difference was −0.01484 (−0.02069 to −0.00897, 16/19 better). **Full addition did better for both peak errors.** The 0.8 and 1.2 m/s assumptions gave mean → weighted errors of 0.34796 → 0.28806 and 0.32842 → 0.27336 respectively. Downhill knee power had the largest remaining direction-by-joint error with either reference (0.36623 local, 0.45393 transferred).

All secondary contrasts are descriptive. Intervals resample people with fits fixed. Local training sets overlap, the cohorts are small, and identical names and units do not ensure comparable measurements. The target study uses the released PowerZ fields that the authors plot as flexion-extension power. Our source estimates multiply internal sagittal moments by angle rates. Same-session placement, subject speed, signal processing, timing and other factors can all contribute. There is no prospective individual accuracy guarantee or inference of clinical outcomes.

## Reproduction

Use the [source MAT archive](https://doi.org/10.6084/m9.figshare.14558184.v1) and [Baetens et al. v2](https://doi.org/10.25452/figshare.plus.30294658.v2), both CC0. Several ZIP files share names. Choose exactly the reference-trajectory files in [the manifest](ramp_transfer_files.json), named Subject1.zip through Subject20.zip in an external folder. Match by Figshare file ID, size and SHA-256. The code reads selected CSV members in memory. The script does not fetch files or save participant records. For the original segmentation and plotting conventions see `LocomotionAnalysisTools.py` and `feature_calculations/lat_visuals.py` in the study software, revision `9e0d70db9dd853e72d6804be884e2ad80674f1fa`.

Use NumPy 2.5.5 and h5py 3.16.0 for reproduction. The verifier separately parses the measurements, fits multipliers by least squares, computes phase shifts by circular correlation, and checks comparisons, bootstrap bounds and donor assignments.

```sh
python -m tools.evidence.ramp_transfer_score /path/to/Normalized.mat /path/to/reference-zips --check
python -m tools.evidence.ramp_transfer_verify /path/to/Normalized.mat /path/to/reference-zips
python -m pytest -q tests/test_joint_power.py tests/test_ramp_transfer.py
```
