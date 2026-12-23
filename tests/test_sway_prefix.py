"""Synthetic leakage and weighting checks for the short calibration study."""

import numpy as np
import pytest

from tools.evidence import sway_delft as source
from tools.evidence import sway_prefix as p
from tools.evidence.sway_transfer import MODELS


def test_combination_is_bounded_and_minimises_total_vector_loss():
    assert p.coefficient([3, 0]) == 0.5
    assert p.coefficient([-1, 1]) == 0
    assert p.coefficient([5, 2]) == 1
    e = np.array([[2, -3], [0, -1]])
    d = np.array([[0, -2], [4, -1]])
    a = p.coefficient(p.moments(e, d))
    assert a == pytest.approx(1 / 3)
    assert np.square(e - a * d).sum() <= min(
        np.square(e - b * d).sum() for b in np.linspace(0, 1, 51)
    )
    with pytest.raises(ValueError, match="moments"):
        p.coefficient([np.nan, 1])


def test_prefix_and_score_have_disjoint_observations_in_both_directions():
    rng = np.random.default_rng(511)
    w = {k: rng.normal(size=(len(a) * len(b), 2)) for k, (a, b) in MODELS.items()}
    seq = rng.normal(size=(2400, 6))
    first, later = p.partition(seq)
    assert (first[0], first[-1]) == (34, 394)
    assert (later[0], later[-1]) == (434, 2394)
    coeff = p.estimate(seq, first, w, 0.1, 0.9)
    e, d = p.errors(seq, first, w)
    hat = np.linalg.lstsq(d.reshape(-1, 1), e.ravel(), rcond=None)[0]
    np.testing.assert_allclose(coeff[0], np.clip(hat[0], 0, 1), atol=1e-9)
    assert coeff[1:4].tolist() == [0.5, 0, 1] and coeff[5:].tolist() == [0.1, 0.9]
    assert coeff[4] == float(((e - d) ** 2).sum() < (e**2).sum())
    front = seq.copy()
    front[400:] = np.nan
    np.testing.assert_array_equal(coeff, p.estimate(front, first, w, 0.1, 0.9))
    tail = seq.copy()
    tail[:400] = np.nan
    np.testing.assert_array_equal(
        p.loss(seq, later, w, coeff)[1], p.loss(tail, later, w, coeff)[1]
    )
    with pytest.raises(ValueError, match="20 s"):
        p.estimate(seq, first + 1, w, 0.1, 0.9)
    with pytest.raises(ValueError, match="touches"):
        p.loss(seq, later - 1, w, coeff)


def test_people_and_targets_each_get_one_vote_despite_missing_repeats():
    rows = {}
    for i, k in enumerate(source.TASKS):
        for person in range(6):
            rates = np.ones(len(p.METHODS)) * person
            rates[0] += i
            rows[k, person] = [(20 * (i + 1), rates**2 * 20 * (i + 1))]
    # One exceptional trial on one level cannot enter the complete cohort.
    rows[source.TASKS[0], 6] = [(2, np.full(len(p.METHODS), 1e5))]
    for k in source.TASKS:
        rows[k, 3] *= 5
    people, main, by = p.aggregate(rows)
    assert people == list(range(6))
    assert by[source.TASKS[0]]["people"] == 7
    assert main["rms_mm"]["half"] == 2.5
    assert main["rms_mm"]["prefix"] == 5.0
    d = main["prefix_minus"]["half"]
    assert d["interval_mm"] == [2.5, 2.5] and d["people_improved"] == 0
    assert "prefix_minus" not in p.describe(np.ones((4, 7)))


def test_prescribed_selection_never_uses_a_preferred_or_variant_recording():
    for level in source.TASKS:
        for marker in ("target", ""):
            assert source.PRESCRIBED.fullmatch(f"S08_T03_{marker}_{level}_mkr.trc")
    for level in ("pref_V", "_NV", "_4_repetition", "_6_no_EMG", "target_-3", "_-10"):
        assert not source.PRESCRIBED.fullmatch(f"S08_T03_{level}_mkr.trc")
