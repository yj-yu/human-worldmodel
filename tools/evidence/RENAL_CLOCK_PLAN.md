# How much of an early renal peak can a conservative arterial tree explain?

**Exploratory reanalysis.** We know the Keegan figure, the [velocity results](RENAL_WAVE.md), the generic inlet peak near 152 ms, a right renal peak near 230 ms and the mismatch with the estimated impedance clock in [unrelated volunteers](EJECTION_CLOCK.md). The following specification precedes computing the new pressure and velocity simulations. It cannot turn the ten volunteers into a fresh external test set.

## Independent clock and targets

- [Sørensen et al. 2018](https://doi.org/10.1038/s41598-018-33675-6), methods and Tables 2–6, CC BY 4.0. Supine SCG and ultrasound, 42 included. Use the **ultrasound** means ± between-person SD measured from ECG R in Table 6. Aortic opening was 55 ± 13 ms, peak 128 ± 22 ms and closure 342 ± 30 ms. The table calls the middle event peak systolic inflow. The methods specify the top of the aortic profile from the five-chamber view. The sample sizes differ by landmark. This is a shape assumption for volume flow inferred from timing of Doppler velocity events. It does not describe the renal MRI volunteers. In particular, an impedance B point is a different marker.
- [Keegan et al. 2015](https://doi.org/10.1186/s12968-014-0105-x), methods, Table 1 and Figure 3, CC BY 4.0. Use the [existing fixed extraction](RENAL_WAVE_PLAN.md) over 50–650 ms after R, 19 repeat arteries in 10 people. Speed in mm/s is the observation. Use a site **15 mm** along the renal artery (midpoint of the reported 1–2 cm placement) and also report the original root convention. The figure measures velocity with a fixed region of interest. The aggregate mean of initial measurements is 413 mL/min per kidney and 253.5 mm/s. The ratio gives an effective area of about 27.15 mm². It is a flow-to-speed ratio of means, not a personal lumen measurement. Any use of these summaries involves the same cohort.
- Keep HR at 70 bpm and total SV at 72 mL per cycle. Use [Willemet et al.](https://doi.org/10.1152/ajpheart.00175.2015) as implemented in the 55-segment network. Preserve the inlet volume, segment continuity, terminal outflow and common branch pressure. Do not scale a computed velocity to fit the target as part of this model. Use the same 32 harmonics and spectral taper as the existing CMR inlet. Report timing and volume outside the source support after tapering. Do not allow ejection to begin before R.

## Fixed comparisons

Use a normalized systolic input proportional to `x^a (1−x)^b` on the interval opening to closure with x the fraction elapsed. Set `a = 1.5`, `b = a (close−peak)/(peak−open)`. Integrate 1,024 midpoint masses, normalize to a unit sum, rotate Fourier coefficients by onset and apply the same taper. Compare the following configurations.

1. Reference geometry, loads and CMR input.
2. Reference tree and ultrasound-timed beta input.
3. Change only renal widths to match the effective area at 15 mm. Multiply both ends by the same factor and preserve the tabulated local wave speeds and terminal resistance and compliance. Recompute characteristic impedances. Use the ultrasound input.
4. Change only the two terminal resistances by a common positive multiplier, solved for a combined mean of 826 mL/min, with reference widths and ultrasound input.
5. Combine the width and load changes with each of the two input waveforms. The two mean constraints are cohort descriptions. They cannot establish held-out accuracy.
6. At that combined setting compare a 97.74 ms onset based on the separate Guardian R–B estimate, shifting the other two events together. For attribution, vary wave speeds by 0.75× and 1.25×, and look at a zero onset with the remaining two events shifted equally. The last setting is a numerical limit.

## Fitting on the other volunteers

Use the repeat observations on the training participants only. Use **no** individual first-scan curve, estimated area from Table 1 or velocity gain. Fit the same parameters for both sides and for all training people. Minimize time-average squared error across sides within each person, then average people. Compare three prespecified grids.

- Fit renal diameter at 15 mm (4.8, 5.2, 5.6, 6.0, 6.4 mm) and mean bilateral fraction (14, 17, 20, 23, 26%) with the ultrasound reference times and `a=1.5`.
- Keep those choices and additionally vary the whole-tree speed factor (0.8, 1.0, 1.2), opening (42, 55, 68), peak (106, 128, 150), closure (312, 342, 372 ms) and `a` (1.0, 1.5, 2.0). Independent variation uses published one-SD spans as a stress test. The combinations need not co-occur in a real heart.
- Use the same grid except that the opening can be at R and the peak can occur 73 ms after R. Include these extra options explicitly as a **timing diagnostic**. Report how often the less constrained fit chooses one. Do not use them to set a default physiological model.

Resolve exact ties in ascending lexicographic order (diameter, fraction, speed, opening, peak, closure, exponent). Hold out all the arteries and both visits of the target volunteer. Refit for each volunteer. Report mean absolute error, separately centered waveforms, mean, maximum and first-maximum timing errors, with sides then people equally weighted as in the original study. Compare with the population speed by side and with the existing opposite-artery update, which receives more information. Report the range of settings selected and the range of geometry and flow within 5% of the best all-person mean squared error. Check sensitivity to the two existing alternate color thresholds. These are descriptive comparisons with re-used data. No new success criterion or inference about individual renal perfusion.

## Implementation checks

Use a separate direct frequency-domain calculation to verify the selected solutions and absolute units. Check integrated volumes, branch sums, invariance of the default solution, and the consistency of the browser replay with the saved group estimates. No clinical records or individual curves enter the browser bundle. Retain the original inlet outside the new experiment.
