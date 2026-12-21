"""Controlled changes, donor exclusion, frozen prefix and identity checks."""

from __future__ import annotations

import json
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import local_match as study


def record(a=0.0, c=0.0, length=3):
    x = np.ones((length, 11))
    rows = np.zeros(11)
    rows[0] = c
    b = rows.copy()
    b[-1] = a
    return study.Record(rows, b, x, np.full(length, 100.0), np.full(length, 110.0))


def test_matched_exchange_caps_only_the_combined_coefficients():
    own = record(0.2, 0.3)
    donor = record(0.9, -0.25)
    scores = dict(zip(study.COSTS, study.costs(own, donor), strict=True))
    assert scores == pytest.approx(
        {
            "action": 0,
            "fixed": 10,
            "context": 4,
            "exchange": 10,
            "bound": 10,
            "donor_action": 3,
            "donor_context": 15,
            "last_five": 10,
        }
    )
    result = study.costs(own, own)
    assert result[study.COSTS.index("exchange")] == pytest.approx(0)


def test_same_person_never_donates_and_recordings_receive_equal_weight():
    a, b, c = record(0.5), record(0.3), record(1, length=20)
    matrix, common = study.matrix([[a], [b, c]])
    assert (matrix[np.arange(2), np.arange(2)] == 0).all()
    assert np.allclose(matrix[0, 1], (study.costs(a, b) + study.costs(a, c)) / 2)
    assert np.allclose(
        matrix[1, 0], (3 * study.costs(b, a) + 20 * study.costs(c, a)) / 23
    )
    assert np.allclose(study.direct([[a], [b, c]]), matrix.sum(axis=1))
    assert common[0] == pytest.approx(3)
    valid, scores = study.resample(matrix, np.random.default_rng(147))
    assert 4700 < valid.sum() < 5300
    assert np.allclose(scores[valid], matrix.sum(axis=(0, 1)))


def test_prefix_finishes_at_maturity_with_gaps_and_target_independence():
    n = 70
    step = np.arange(n) * 6 + 24
    values = np.ones((n, 3, 2)) * 89.0
    outcomes = values.copy() + 3.0
    outcomes[44] = np.nan
    x = study.sim.Issues(
        2,
        step,
        step % 288,
        np.ones((n, 24, 2)) * 99.0,
        np.zeros((n, 5)),
        values,
        values / 5,
        outcomes,
    )
    first = study.prepare(x, 48, False)
    assert len(first.target) == 21
    assert study.prepare(x, 48, True) is None
    outcomes[49:] += 110
    again = study.prepare(x, 48, False)
    assert np.array_equal(first.action, again.action)
    assert np.all(first.target + 110 == again.target)
    assert study.prepare(x, 69, False) is None


def test_parent_commit_and_controls_on_the_same_people():
    content = study.OUTPUT.read_bytes()
    assert (
        sha256(content).hexdigest()
        == "e3c911534edadd828fa656b27dda318719d0cb954020c49cc6e8d608fba46c9f"
    )
    r = json.loads(content)
    assert study.sim.s.digest(study.study.OUTPUT) == r["parent"] == study.EARLIER
    assert r["protocol"] == study.PLAN
    assert r["model"] == study.study.source.PIN
    for place in ("brno", "duke"):
        for k in ("48", "96", "192"):
            for group in r[place][k].values():
                assert group["people"] >= 10
                assert group["mean_impact"] >= abs(
                    group["paired"]["action-exchange"]["mean"]
                )
                for a, b in study.PAIRS:
                    delta = group["paired"][a + "-" + b]["mean"]
                    assert delta == pytest.approx(
                        group["mae"][a] - group["mae"][b], abs=2e-8
                    )
    first = r["brno"]["96"]["meal"]
    assert first["pairs"] == 392 and first["issues"] == 2183
    assert first["paired"]["action-exchange"]["interval"][1] < 0
    assert first["paired"]["action-context"]["interval"][1] > 0
    other = r["duke"]["96"]["meal"]
    assert other["pairs"] == 182 and other["issues"] == 225
    assert other["paired"]["action-exchange"]["interval"][1] > 0
    assert other["paired"]["action-context"]["interval"][1] < 0
