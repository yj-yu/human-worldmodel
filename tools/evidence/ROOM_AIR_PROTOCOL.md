# Can the current outdoor sensor improve the next indoor hour?

This is a prospective analysis plan within the project, without external registration. Before writing it we inspected the descriptions, hashes, headers and first data row of the two South Texas files. We did not compute paired losses or fit a model. We separately audited the coverage and columns of a Seoul outdoor dataset before deciding how to display it. Neither the player nor the game is a study participant.

## One transfer test

Use the hourly **Barkjohn-corrected** indoor and outdoor PM₂.₅ columns in [Shah et al. v2](https://doi.org/10.17632/yk2pz4hcb5.2) and the timestamps printed alongside each column. Treat each labelled hour as a completed bin. Forecast the indoor mean in the following bin. Do not use the raw two-minute signal, the wind data or corrected values measured after the origin as features.

- Fit once in Weslaco, Home 1, with origins and targets both in June 16–30, 2024.
- The primary evaluation is in Mission, Home 2, with both labels in July 1–15, 2024. Keep the same July interval in Weslaco as a temporal check. Exclude July 16 and all other observations. Use the recorded local calendar, without a time shift.
- Require unique labels, finite nonnegative values for the current indoor and outdoor hours, and an indoor observation exactly one hour later. No interpolation, smoothing, outlier exclusions, sensor rescoring or backward filling. Score every method on the same pairs. Report omissions. A failure to parse the published files must be documented.

## Methods and readout

Predict the change in indoor PM₂.₅ in μg/m³. Fit by least absolute deviations with a free intercept and no penalty. Use an unconstrained slope for each feature and clip the resulting concentration at zero. The sole primary contrast is **indoor plus outdoor minus indoor only** in mean absolute error (MAE) in Mission. A negative difference favours the extra measurement. The two models use the current indoor concentration, or the current indoor and outdoor concentrations. The intercept accounts for an average drift. Do not fit a person, dwelling or calendar identifier.

Also compare persistence, persistence with the median training change, and the apartment's fixed closed-window equation. For the latter, treat the current indoor mean as a state, hold the current outdoor value constant, and advance an hour with 0.5 air changes/h, penetration 0.84, surface loss 0.21/h and no filter or indoor source. The last two coefficients follow [Breen et al., equations 5–6](https://doi.org/10.3390/ijerph16183468). An hourly mean used as a boundary gives an approximation. These houses have no measured window or cleaner state in the published table.

Report MAE, root mean square error, mean signed error and the count of days with lower primary MAE. For the primary difference, resample blocks of two consecutive target days with replacement within each test house, wrapping at day 15. Truncate to 15 days per draw. Use 10,000 draws and the 2.5 and 97.5 percentiles of paired, hour-weighted differences with NumPy PCG64 seed 58291. These are descriptive time-block intervals within a single dwelling. There is no population test. Examine training and test means and ranges to help interpret failure. Label any additional analyses exploratory.

The Texas sensors measure a mixture of sources. The proposed visual layer tracks **only outdoor-origin mass** in a virtual apartment under supplied assumptions. A held-out result here cannot validate a change of window opening, a filter, Korean indoor air, inhaled dose or any medical effect. The Seoul series supplies historical outdoor boundaries in a separate simulation. It never enters this fit or test. No home-level series is shipped in the public demo.
