"""Agenda comparisons on synthetic messages. No downloaded record is needed."""

from __future__ import annotations

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import arrival_study as study

f = study.f
s = f.s


def recording():
    signal = np.column_stack((100 + np.linspace(0, 15, 90), np.full(90, 75)))
    diary = np.zeros((90, 16), np.float32)
    diary[:, 12:] = 1
    diary[[26, 34, 50, 85], 2:6] = [1, 1.2, 0.4, 0.2]
    diary[49:52, 6] = 1
    times = np.array([26, 34, 50, 85])
    session = s.replay.Session(0, 12, signal, diary)
    foods = f.dose.Meals(0, times, diary[times, 3:6] * s.d.DOSE, np.zeros(4), 4, {})
    return session, foods


def test_eligibility_at_issue_never_requires_a_future_target():
    z, foods = recording()
    ix, counts = f.cases([z], [foods], 6)
    assert counts == {"starts": 4, "issued": 3, "grid": 1}
    assert ix.step.tolist() == [32, 40, 56]
    z.series[56:] = np.nan
    other, counts = f.cases([z], [foods], 6)
    assert other.step.tolist() == ix.step.tolist()
    assert np.isnan(f.observations([z], other)[2]).all()
    z.series[55, 1] = np.nan
    assert f.cases([z], [foods], 6)[1]["coverage"] == 1


def test_late_branches_do_not_mutate_archives_or_use_future_sensors():
    torch = pytest.importorskip("torch")
    torch.manual_seed(823)
    nets = [f.a.model().eval(), f.a.model().eval()]
    z, foods = recording()
    ix, _ = f.cases([z], [foods], 6)
    snapshots = f.record(nets, [z])
    old = snapshots.latent.copy()
    branches, err = f.branches(nets, [z], ix, snapshots, 6)
    assert err < 1e-5 and np.array_equal(old, snapshots.latent)
    assert not np.allclose(branches["omit"].mean, branches["now"].mean)
    assert not np.allclose(branches["replay"].mean, branches["omit"].mean)
    for j, t in enumerate(ix.step):
        new, _ = recording()
        new.series[t:] = np.nan
        new.diary[t:, 2:] = 0
        one = ix.subset(ix.step == t)
        repeated, _ = f.branches(nets, [new], one, f.record(nets, [new]), 6)
        for p in branches:
            np.testing.assert_allclose(
                repeated[p].mean[0], branches[p].mean[j], rtol=0, atol=1e-5
            )
            np.testing.assert_allclose(
                repeated[p].radius[0], branches[p].radius[j], rtol=0, atol=1e-5
            )
        # Remove this event in the original stream and encode again from scratch.
        new.diary[t - 6, 2:6] = 0
        direct = f.project(
            nets,
            f.a.inputs(s.gather([z], one, 0, 24, diary=True), "H"),
            f.record(nets, [new]).at(one),
        )
        np.testing.assert_allclose(
            direct.mean[0], branches["omit"].mean[j], rtol=0, atol=1e-5
        )


def test_paired_aggregation_equalizes_people_and_preserves_missing_outcomes():
    # The final person has three targets and another missing. Four rows do not
    # make them four participants. Every other person supplies a single value.
    people = np.minimum(np.arange(13), 9)
    full = np.full((13, 4, 2), 100.0)
    d = {"person": people, "target": full.copy(), "hold": full.copy()}
    d["target"][-1, 1, 0] = np.nan
    for k in ("omit", "replay", "now"):
        d[k] = full.copy()
        d["previous_" + k] = full.copy()
        d[k + "_radius"] = np.ones_like(full)
    d["omit"][:9] += 1
    d["replay"][9:] += 10
    all_rows = np.ones(13, dtype=bool)
    r = study.measure(d, False, 6, 0, all_rows)
    assert (r["scored"], r["people"]) == (12, 10)
    assert r["mae"]["replay"] == 1
    assert r["mae"]["omit"] == 0.9
    change = r["paired"]["replay-omit"]
    assert change["improved"] == 9 and change["mae_change"] == pytest.approx(0.1)
    assert change["mean_absolute_shift"] == pytest.approx(1.9)
    assert r["interval90"]["replay"]["coverage"] == pytest.approx(0.9)
    small = study.measure(d, False, 6, 0, people < 9)
    assert small == {"people": 9, "issued": 9, "scored": 9}
