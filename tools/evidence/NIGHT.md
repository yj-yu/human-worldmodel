# Generating a night from lights out

[Locked comparison](NIGHT_PROTOCOL.md) · [Data checks](night_data.py) · [Fit](night_train.py) · [Parameters](night_fit.json) · [Generator](night_kernel.py)

## Reproduce locally

The data are from Kemp and colleagues, [Sleep-EDF Database Expanded 1.0.0](https://doi.org/10.13026/C2X676), via [PhysioNet](https://physionet.org/content/sleep-edfx/1.0.0/). The original database is available under [ODC Attribution 1.0](https://opendatacommons.org/licenses/by/1-0/). This analysis uses derived stage categories. Only the learned coefficients and aggregate counts are included here. Place the source files **outside the repository**. No signal files are needed. The optional download reads the checksummed source manifest, both workbooks, the Cassette annotations and only the placebo annotations for Telemetry.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python -m pip install numpy==2.5.5 scipy==1.18.1 xlrd==2.0.2 torch==2.12.1
python tools/evidence/night_data.py /tmp/sleep-edfx --fetch
python tools/evidence/night_train.py /tmp/sleep-edfx
pytest -q tests/test_night_kernel.py
```

Training checks the published parameters by default. Use `--write` to replace them in a separate checkout. We used Python 3.12, x86-64 CPU PyTorch and one thread. Numerical libraries and CPUs can affect the final digits. Prediction from the frozen parameters needs only NumPy.

The workbook assigns a lights-off clock time. A negative offset can occur when recording starts after lights out. We align on the nearest day, mark any initial gap as unscored and leave holes between annotations intact. The older Cassette slow-wave comparison continues to require contiguous files. The kernel processes a half-minute grid forward. Missing labels interrupt the input sequence. The first observed label after each such break initializes state, and its successor is the first possible target.

Of 78 training nights in 40 participants, one lacked 90% coverage of the first six hours. The 77 included nights have 55,392 scored half minutes in this interval. Using up to eight hours for fitting gave 73,841 targets with a known preceding stage, including a nominal awake state before the first epoch of a night. There is no participant-specific tuning. The direct transition fits target summed unweighted log loss plus a fixed penalty. For the neural comparator, padding only follows each valid run. The GRU resets between runs and never sees unobserved future labels. One recurrent training batch contains every run.

Published parameters are for a hypothetical process. No personal hypnograms or real-time sensor readings are supplied by the game.
