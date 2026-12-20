"""Locked wind-tunnel analysis. All trial rows in these tests are synthetic."""

from __future__ import annotations

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import wind_external as test_site
from tools.evidence import wind_train as model


def development():
    # Person 0 has extra wind settings. Fit each direction per participant
    # with equal total case weight, not one vote per test.
    return [
        model.Contrast(who, u, u**2 * (front if u > 0 else back))
        for who, (front, back) in enumerate(
            ((0.01, -0.03), (0.02, -0.04), (0.025, -0.01))
        )
        for u in ((2, 4, 6, -3, -5) if who == 0 else (4, -4))
    ]


def trial():
    rows = [
        [
            "Condition",
            "ID",
            "Selected",
            "runningspeed",
            "sex",
            "direction",
            "wind speed",
            "signed",
            "VO2 (ml/kg/min)",
        ]
    ]
    for i, belt in enumerate([7.2, 10.8, 12.6]):
        for d in (1, 2):
            for u in (0, 2, 4, 6):
                change = u**2 * (0.01 if d == 1 else -0.02) * belt / 3.6 * 60 / 20.5
                rows.append(
                    [
                        "",
                        i,
                        1,
                        belt,
                        0,
                        d,
                        u,
                        u if d == 1 else -u,
                        25 + 3 * i + d + change,
                    ]
                )
    rows.append(["", 0, 0, 7.2, 0, 2, 4, -4, 111])
    return rows


def test_balanced_slopes_leave_each_person_out_and_lock_coefficients():
    data = development()
    coefs = model.fit(data)
    # mean(x^2) for 2,4,6 on subject zero, x=u^2.
    a = (2**4 + 4**4 + 6**4) / 3
    assert coefs["front"] == pytest.approx((0.01 * a + 0.045 * 4**4) / (a + 2 * 4**4))
    assert model.response(0, coefs) == 0
    assert model.response(-3, coefs) == pytest.approx(9 * coefs["back"])
    assert model.response(-3, coefs, True) == -model.response(3, coefs, True)
    before = model.leave_one_out(data)
    assert model.leave_one_out(data[::-1]) == before
    assert 0 < before["directed"]["mae"] < before["ignored"]["mae"]
    assert set(test_site.frozen()) == {"run", "walk"}
    with pytest.raises(ValueError):
        model.oxygen(3, 0, coefs)


def test_session_specific_controls_units_unselected_rows_and_missingness():
    raw = trial()
    counts, pairs, sides = test_site.paired(iter(raw), "run")
    assert counts == {"finite": 24, "rows": 24, "people": 3, "matched_speeds": 9}
    assert [len(sides[k]) for k in [1, 2]] == [9, 9]
    b = {"front": 0.01, "back": -0.02, "symmetric": 0.015}
    main = test_site.score(pairs, b)
    assert main["directed"]["mae"] < 1e-10
    assert main["symmetric"]["mae"] < 1e-10
    assert test_site.score(pairs, b, raw=True)["directed"]["mae"] == pytest.approx(1)
    assert test_site.score(sides[1], b, False)["directed"]["mae"] < 1e-10
    assert test_site.score(sides[2], b, False)["directed"]["mae"] < 1e-10
    assert test_site.score(sides[2], b, False)["symmetric"]["mae"] > 0
    raw[2][-1] = None
    counts, pairs, sides = test_site.paired(iter(raw), "run")
    assert counts["finite"] == 23 and len(pairs) == 8
    assert len(test_site.complete(pairs)) == 6
    raw[1][-1] = None
    assert len(test_site.paired(iter(raw), "run")[1]) == 6
    with pytest.raises(ValueError, match="Duplicate"):
        test_site.paired(iter([*raw, raw[3]]), "run")
    raw[3][7] = -4
    with pytest.raises(ValueError, match="inputs"):
        test_site.paired(iter(raw), "run")


def test_two_cohort_bootstrap_matches_literal_refitting_of_duplicated_people():
    train = development()
    b = model.fit(train)
    _, pairs, _ = test_site.paired(iter(trial()), "run")
    result = test_site.bootstrap(train, pairs, b, draws=160)
    rng = np.random.default_rng(test_site.SEED)
    outside = rng.integers(3, size=(160, 3))
    inside = rng.integers(3, size=(160, 3))
    fixed = []
    refits = []

    def errors(rows, fit):
        return test_site.score(rows, fit)["directed-ignored"]["mae_difference"]

    for a, c in zip(outside, inside, strict=True):
        obs = [
            test_site.Cell(j, r.u, r.speed, r.change, r.raw)
            for j, i in enumerate(a)
            for r in pairs
            if r.person == i
        ]
        data = [
            model.Contrast(j, r.wind, r.change)
            for j, i in enumerate(c)
            for r in train
            if r.person == i
        ]
        fixed.append(errors(obs, b))
        refits.append(errors(obs, model.fit(data)))
    assert result["fixed"] == pytest.approx(np.quantile(fixed, [0.025, 0.975]))
    assert result["two_sample"] == pytest.approx(np.quantile(refits, [0.025, 0.975]))
