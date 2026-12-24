# Can a sharp rise in bathroom moisture help predict the next half hour in the living room?

This is an internal analysis plan for a retrospective experiment. We checked labels and storage, and previously studied [CO₂](ROOM_TRANSFER.md) in the same release. We have yet to extract the temperature and humidity series or calculate these outcomes. There is no external registration. The apartment needs a way to distinguish a local moisture burst from a change shared across rooms. An increase in relative humidity can also follow a drop in temperature. We will therefore predict water vapour pressure and compare a temperature-aware signal with one that holds bathroom temperature fixed.

## Files and clock

Use the [seven processed home tables, Van Rooyen et al. v2, CC BY 4.0](https://doi.org/10.17632/47gjkbm29h.2) and the [existing hash manifest](room_transfer_sources.json). Use only the clock and paired temperature (°C) and relative humidity (%) in three rooms. Choose living, bedroom (P1) or bedroom1 (P2–7), and bathroom (P1–3, P7), bathroom1 (P4–5), or gfbathroom (P6). Ignore surveys, lights, occupant data and other channels. Do not publish individual traces.

Define vapour pressure e(T,H) = 6.116441 × 10^(7.5911386 T / (T + 240.7263)) × H/100 hPa. This is the saturation curve used in the project's [heat balance implementation](../../src/human_worldmodel/studio3d/assets/hwm_dynamics.js), which uses [partitional calorimetry](https://doi.org/10.1152/japplphysiol.00191.2018). Require finite 0–50 °C and 1–100% RH inclusive. Use L for living room, B for bedroom, A for bathroom. Use all candidate origins t on the five-minute release grid. Require consecutive, unique timestamps from −75 through +30 minutes, all three rooms valid from −75 through 0 and a valid living room target at +30. Do not fill any gaps. Document missingness, exclusions and event counts by home.

## Event definition and endpoint

Let dX = X(t) − X(t−15 minutes). Mark a pulse when dA ≥ 2 hPa and dA − dL ≥ 1.5 hPa. Select a marked origin only when the preceding 60 minutes contain no marks, including t−60. Apply this guard using all twelve earlier values even if those times would lack a target. Events use past and current data only. Do not call them showers or assume their source.

Predict L(t+30) − L(t) in hPa. The primary test set is **all selected events**, with no sorting by outcome. A home needs at least 20 events on 10 distinct origin dates. Require at least five eligible homes for a pooled interpretation. If coverage is insufficient, publish coverage and individual results where possible and leave the primary question open.

## Fits and checks

Leave out one eligible home completely. Learn on events in the remaining eligible homes, weighting homes equally and events within home equally. Use the [CO₂ procedure](ROOM_TRANSFER_PROTOCOL.md) for training-only standardization and intercept, minimizing weighted mean squared error plus 0.01 times squared standardized slopes. No clipping or model selection after scoring.

1. **Hold** predicts zero change.
2. **Local** uses L(t), dL, L(t) − L(t−60), B(t) − L(t), dB and sine and cosine of release clock phase over 24 hours.
3. **Pulse** adds A(t) − L(t) and dA to Local.
4. **Fixed temperature** adds the same terms as Pulse, evaluating both bathroom readings at 22 °C with their measured humidity. Select the same events as above. Event detection itself has access to temperature in every arm, so this comparison only concerns features within selected events.

The primary estimate is Local MAE minus Pulse MAE, averaged equally over scored homes. Report each home, number with positive gains, omit-one-home means, MAE, RMSE and signed bias (prediction minus observation). Require a positive mean, positive omit-one means and at least 70% of homes improved to call a descriptive gain consistent. Compare Hold and Fixed temperature separately. Include +30 minute changes and event counts as context. Also report, descriptively, whether the predicted level would exceed saturation at a hypothetical 12 °C indoor surface. Give per-home counts of hits, misses, false alarms and correct negatives against measured vapour pressure above this same threshold. No classification tuning. **There are no measured glass temperatures or condensation outcomes here.**

As a timing check, require valid A at the same time and 15 minutes before it exactly 24 hours earlier, with unique labels. Reapply the same eligibility requirements on the matched subset. Refit Local and Pulse and also replace the two added terms with prior-day A minus current L and prior-day dA. Keep the original event selection. This tests the value of aligned readings conditional on a detected event. It does not remove all daily routine or seasonal information.

The data are processed, dates can overlap across homes and fitted models share training sets. Do not infer independent trials, real-time warning performance, a causal transfer rate, condensation in an actual dwelling or validation of the game's room and body equations. No parameter in the game changes automatically as a result.
