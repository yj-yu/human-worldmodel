# Can one spectral model animate and predict quiet standing?

Locked design for a first, exploratory motion study. Written after reading the report and inspecting the header and first row of training record PDS01OR1, before fitting, feature summaries or outcome scoring. Files were acquired by name and checked against the repository's hashes. This is a versioned analysis plan, not a registered trial.

## Data and boundary

[dos Santos, Fukuchi, Fukuchi and Duarte (2017)](https://doi.org/10.7717/peerj.3626), [PDS v1](https://doi.org/10.6084/m9.figshare.4525082.v1). Use only the three standing repetitions with eyes open on rigid ground (OR) per participant. The protocol involved barefoot standing still with arms down, heels 10 cm apart and gaze on a fixed target. This cannot validate balance while walking, using furniture, in shoes, in illness or under perturbation.

Keep every trial from a participant together. Withhold identifiers 04, 09, 14, 19, 24, 29, 34, 39, 44 and 49 (the remainder 4 modulo 5). Fit once on the remaining 39 participants. Each person receives equal weight. Do not read health or demographic data. No held-out trajectories, identities or individual attributes will ship.

## Measurements

Each 60 s marker file has 6,000 frames at 100 Hz. Take the horizontal x (anterior) and z (right) coordinates in millimetres for each of three points.

1. Average of the left and right ASIS and PSIS markers
2. Midpoint of the shoulders
3. Average of all four head markers

Use means of five successive non-overlapping frames (20 Hz). A forecast is issued after the last contributing frame. Exclude trials with corrupt, missing or non-finite required samples and report exclusions. A transfer from marker centroids to body segments will be a visual approximation. Neither these centroids nor the camera are measures of centre of pressure.

## Model

Estimate the training cross-spectrum of the six channels. Subtract each trial mean, apply a 60 s periodic Hann window, divide powers by the window mean square, average within person and then across people. Drop DC. Keep the full spectrum through 10 Hz for forecasts. All detrending and tapering is training-only. A real-time forecast takes position differences, so it requires no test-record mean.

Use the same spectrum for two purposes.

- For rendering, retain oscillatory modes through 3 Hz. Generate fresh phases from a deterministic seed with slight frequency offsets within bins. Bound the excursions for the character rig. Do not replay a volunteer. Compare generated scale and inter-segment coordination descriptively to the data, and test that both feet stay fixed. The renderer gets no feedback from the evaluation.
- For prediction, derive joint second moments from the spectrum. Regress displacement from the current position on backward differences from the current position to lags of 1, 2, 4, 8, 16 and 32 samples. Add 0.001 times each input variance to its covariance diagonal. Solve either for each channel separately or with all channels together. Compare with holding the current pose and extending the last 250 ms of velocity. Use identical time origins for all methods and forecast horizons from index 32 through index 1159 inclusive, in every trial.

## Primary comparison

Does sharing the other motion channels improve **head position 250 ms ahead** over the single-channel spectral model? For each person take the root of mean squared 2D Euclidean displacement error across all their evaluated frames and trials. Report the mean of the ten participant values and the paired difference (joint minus separate) in mm. Use a paired 95% percentile interval resampling people 20,000 times with NumPy seed 3626. Report how many people improve. Interpret any interval spanning zero as inconclusive. Report all four methods, including if a simple baseline wins. Also describe pelvis, shoulders and longer horizons of 0.5, 1 and 2 seconds without confirmatory claims.

Check analytic covariance direction and lag signs on synthetic data before scoring. Save a reproducible training-only model and code revision before evaluating the held-out records. No model or hyperparameter selection on those results. A good short-horizon forecast would not establish individual physiology, long-term stability or causal control of balance.
