# Is it the value, the clock, or other tests?

We have seen the [history results](../report/personal.json) and the benefit of using the correct person's forecast change. Later histories include both a shorter forecasting horizon and information about which tests were ordered. These exploratory controls keep the forecast time fixed and vary the information shown to the same algorithm. Use the [same populations, weights, clock rules and test selection](personal.md). No new data or tuning. No analysis of the 2019 release here.

Construct the following 24-hour models, each fitted from scratch on adult A on exactly the same assay-specific rows. Start with the complete six-hour input, including its original recency fields.

1. Early uses only that input. Reproduce the original fitted six-hour predictions exactly.
2. Timing adds the final count, span and elapsed time since last result for every test. It reads no later values.
3. Own adds only the ten final summaries for the target assay to Timing.
4. Others adds only the ten final summaries for each other assay to Timing.
5. Both adds the final summaries of all seven to Timing.

Drop duplicated timing columns whenever adding values. Use the same point fitter as before. Later summaries can include early values. Inputs to the clock comparison are nested, so the final model now retains early history variables that the original 24-hour fit did not explicitly retain. No setting reads a value after its allowed cutoff. A revision to an earlier entry counts as information available later.

Record aggregate changes and the paired intervals as before. Separate the gain from Timing (Early minus Timing) and the further gain of adding measured values (Timing minus Both). To compare the two blocks of values, average their incremental gains over both possible addition orders. The contribution of the target assay is one half the sum of Timing minus Own and Others minus Both. The other assays receive the complement. The two contributions sum to the measured-value gain. They can have either sign. The results describe these predictors on this task, without a causal interpretation.

Use the same matched pairs as in the history analysis. As a stricter check, pair again within strata of the number of additional target-assay readings by hour 24 (0, 1, 2 or more), besides age, recorded sex and the 0.25 scale limit. Exchange only the difference between Both and Timing, adding it to each patient's own Timing prediction. Record results with the same nonnegative truncation and per-test uncertainty rules. This tests whether the *assignment* of the update still matters with timing forecasts held in place. Sparse cells are combined only in the prespecified per-test aggregates. Show sample sizes. Never export examples from the archives.
