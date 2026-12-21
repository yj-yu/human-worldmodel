"""Independent synthetic checks for measuring the effect of a new blood draw."""

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import humet_observer as o

m = o.m


def test_held_person_never_supplies_their_own_transition():
    a = m.CENTER + np.random.default_rng(761).normal(size=(5, 56, 3)) * [13, 3, 1.5]
    other = a.copy()
    other[2] += [5, 1, 2]
    original = o.cross_fit(a)
    altered = o.cross_fit(other)
    for key, w in original.items():
        np.testing.assert_allclose(w[2], altered[key][2], atol=1e-10, rtol=0)
        assert not np.allclose(w[1], altered[key][1])
        x, y = o.residuals(a, w)
        assert x.shape == (30, 2) and y.shape == (30, 3)
        k = o.solve(x, y)
        np.testing.assert_allclose(x.T @ (x @ k - y) + k, np.zeros_like(k), atol=1e-9)


def test_identity_after_floor_and_strict_measurement_cutoff():
    rng = np.random.default_rng(339)
    x = np.zeros((m.DIM, 3))
    x[0] = [-5, -3, 2]
    x[1:4] = rng.normal(size=(3, 3))
    observer = o.Observer(x, rng.normal(size=(2, 3)), 10)
    samples = np.array([[90, 10], [116, 21], [98, 11]])
    original = observer.issue(samples[:2])
    assert (original.first[:2] < 0).all()
    np.testing.assert_allclose(
        original.raw("replace"), observer.advance(np.array([116, 21, 22]), 1)
    )
    np.testing.assert_allclose(original.base, original.raw("preserve"))
    samples[2] = 0
    assert np.array_equal(
        original.raw("correct"), observer.issue(samples[:2]).raw("correct")
    )
    for bad in [samples, samples[:1], samples[:2] * np.nan, -samples[:2]]:
        with pytest.raises(ValueError, match="only the measured"):
            observer.issue(bad)


def test_frozen_observer_agrees_with_direct_computation():
    for obs in o.load().values():
        assert obs.correction.shape == (2, 3)
        known = np.array([[[85, 9], [120, 37]], [[91, 13], [118, 29]]])
        issue = obs.issue(known)
        first = obs.advance(
            np.column_stack([known[:, 0], np.full(2, obs.lactate)]), 0
        ).clip(min=0)
        expected = (
            obs.advance(first, 1)
            + (((known[:, 1] - first[:, :2]) / m.SCALE[:2]) @ obs.correction) * m.SCALE
        )
        np.testing.assert_allclose(issue.raw("correct"), expected)
        # If the observation confirms the forecast exactly, every intervention vanishes.
        known = known.astype(float)
        known[:, 1] = first[:, :2]
        updated = obs.issue(known)
        for key in o.POLICIES:
            np.testing.assert_allclose(updated.raw(key), updated.base)
        with pytest.raises(ValueError):
            obs.policy("invalid")


def test_separate_sections_distinct_keys_robust_to_row_shifts_and_duplicates():
    from tools.evidence import humet_repeated_meals as d

    class Sheet:
        def __init__(self, header):
            self.header = header

        def cell_value(self, i, j):
            return float(100 * i + j) if (i, j) != (4, 14) else ""

        def col_values(self, j):
            assert j == 0
            return self.header

    h = Sheet(["Males", 1.0, 2.0, "Females", 1.0, "", "Combined", 1.0])
    g = d.extract(h, (2, 1))
    # The second assay starts a row later with the two men in reverse order.
    i = d.extract(Sheet(["", "Males", 2.0, 1.0, "", "Females", 1.0, ""]), (2, 1))
    both = d.merge(g, i)
    assert both.shape == (3, 3, 3, 2)
    assert np.array_equal(both[1, 0, 0], [102, 302])
    assert np.array_equal(both[2, 0, 0], [202, 202])
    assert np.array_equal(both[0, 2, 0], [434, 634])
    assert len(d.complete(both, 1)) == 2
    assert len(d.complete(both, 2)) == 3
    h.header[1] = 2.0
    with pytest.raises(ValueError, match="Duplicate"):
        d.extract(h, (2, 1))
    with pytest.raises(ValueError, match="different keys"):
        d.merge(g, {})


def test_sign_and_bootstrap_sampling_unit_and_episode_cutoff():
    from tools.evidence import humet_observer_study as s

    rng = np.random.default_rng(31)
    x = rng.uniform([81, 10], [119, 23], size=(8, 2, 3, 2))
    obs = o.load()["trajectory"]
    base = obs.issue(x[:, :, :2])
    a = s.summarize({"m": obs}, x)
    y = x.copy()
    y[:, :, 2] += 100
    b = s.summarize({"m": obs}, y)
    assert np.allclose(a["mean_gap"], b["mean_gap"])
    for k in o.POLICIES:
        v = a["methods"]["m"]["policies"][k]
        other = b["methods"]["m"]["policies"][k]
        assert np.allclose(v["gap_mae"], other["gap_mae"])
        assert not np.allclose(v["level_mae"], other["level_mae"])
        np.testing.assert_allclose(v["gap_mean"], s.gap(base.final(k))[..., :2].mean(0))
    e = np.arange(20).reshape(10, 2) - 7
    z = s.paired(e)
    assert z["wins"].tolist() == [4, 3]
    assert z["ties"].tolist() == [0, 1]
    assert z["losses"].tolist() == [6, 6]
    removed = np.array([np.delete(e, j, axis=0).mean(0) for j in range(10)])
    assert np.array_equal(
        z["omit_one"], np.stack([removed.min(0), removed.max(0)], axis=1)
    )
    np.testing.assert_allclose(z["interval"][1] - z["interval"][0], 1)
    assert s.summarize({"m": obs}, x[:4]) == {"people": 4}


def test_frozen_summary_keeps_the_negative_primary_and_full_denominators():
    import json

    from tools.evidence import humet_observer_study as s

    stats = json.loads(s.OUTPUT.read_bytes())
    assert stats["freeze"] == s.FREEZE and stats["plan"] == o.PLAN
    p = stats["diets"]["High Pro"]["dinner_lunch"]
    assert p["people"] == 11
    assert stats["primary"] == p["methods"]["trajectory"]["paired"]
    assert stats["primary"]["change"][1] == pytest.approx(2.23473074)
    assert stats["primary"]["wins"][1] == 3
    for diet in stats["diets"].values():
        for key in ("dinner_lunch", "lunch_breakfast"):
            pair = diet[key]
            for method in pair["methods"].values():
                policies = method["policies"]
                comp = method["paired"]
                assert np.all(
                    np.sum([comp[k] for k in ("wins", "ties", "losses")], 0)
                    == pair["people"]
                )
                np.testing.assert_allclose(
                    np.subtract(
                        policies["correct"]["gap_mae"], policies["replace"]["gap_mae"]
                    ),
                    comp["change"],
                    atol=2e-8,
                )
                for mode in ("replace", "correct"):
                    z = policies[mode]
                    np.testing.assert_allclose(
                        np.sum(z["by_input"], axis=0)
                        + z["floor"]
                        + np.array(policies["preserve"]["gap_mean"]),
                        z["gap_mean"],
                        atol=4e-8,
                    )
