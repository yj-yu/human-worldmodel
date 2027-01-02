# Repeat the small-training comparison

Read [the plan](change.md) for the comparison, the [forecast guide](../README.md) for the environment variables, data access and licenses, and [the hospital procedure](hospital-replay.md) for the separate hourly study. All records remain outside the checkout. The software compares aggregate reports and whole-array digests without writing predictions to disk.

The first command uses only adults in the 2012 A archive. It verifies all the hourly fitting decisions, including predictions held out inside each training subset, before any new hospital data are used.

```sh
python "$pkg/replay.py" test
python "$pkg/change.py" development --data "$data"
python "$pkg/change.py" forecast --data "$data" --eicu "$demo"
python "$pkg/change.py" score --data "$data" --eicu "$demo"
```

The last two commands use the seven-test protocol in the 2012 test set and the eICU demo. For the separate six-test protocol, first verify the hospital sample and run the original hospital forecast command. Insert the extra forecast before running the original score command. Only then run the extra score command. This order keeps the existing primary analysis separate.

```sh
python "$pkg/change.py" hourly-forecast --data "$data" --hospital "$hospital"
python "$pkg/held.py" score --data "$data" --hospital "$hospital" --notes "$notes"
python "$pkg/change.py" hourly-score --data "$data" --hospital "$hospital" --notes "$notes"
```

To store a new aggregate report outside the repository, add `--output "$study/reports"` on that stage. Prior-stage reports are still verified. Later stages require the corresponding prediction digests, and the hourly score also requires the original held scores. Commands can only verify stages for which a reference file has been released.

## How to check the estimates

Use [change_fit.py](../change_fit.py) for model and control definitions, [change_forecast.py](../change_forecast.py) for training budgets and source inputs, [change.py](../change.py) for the information boundary, and [change_score.py](../change_score.py) for paired estimates. In each table of results, `linear` uses the latest reading with an intercept, `tree` uses absolute-loss boosting, and a change model predicts an increment from the latest reading. The two discounted methods fit one weight per assay on predictions held out within A. The comparison is `discounted_change` minus the method named. Negative means smaller mean absolute error for the proposed forecast.

The distinction between discounting and fitting the change matters. If a person's latest measurement is L, the direct tree estimate f(x) becomes (1-w)L + w f(x) after discounting. For a predicted change g(x), the corresponding estimate is (1-w)L + w max(0, L + g(x)). Both have access to the same readings and the same weight fitting rule. A tree trained to estimate levels cannot extrapolate a constant increment to an arbitrarily high L outside its training range. A change tree can. Whether that helps under realistic laboratory and care variation is an empirical question.
