"""Local learning on numeric meal diaries. All examples are synthetic."""

import io
import json
import os
from dataclasses import replace

import pytest

np = pytest.importorskip("numpy")
from human_worldmodel.learning import meal_training as t
from human_worldmodel.learning.passage import MealWorld, Portion, SensorModel


@pytest.fixture(scope="module")
def data():
    return list(t.sample())


@pytest.fixture(scope="module")
def fitted(data):
    return t.train(reversed(data))


def test_roundtrip_and_balanced_report(data, fitted):
    m, r = fitted
    assert len(data) == 80 and r.source == "synthetic"
    assert r.people == r.folds == r.scored_people == 8
    assert r.split == "person" and r.embargoed == 0 and not r.rank_warning
    assert r.meals == r.scored_meals == r.complete_hours == 80
    assert r.full_score == pytest.approx(0.07876122308, abs=1e-9)
    assert r.frequency_score == pytest.approx(0.12966411565, abs=1e-9)
    assert 0 < r.predicted_by_60 < 1 and r.observed_by_60 == pytest.approx(73 / 80)
    assert SensorModel.loads(m.dumps()) == m
    assert set(json.loads(m.dumps())) == {"source", "format", "second", "weights"}
    assert not hasattr(r, "person")
    assert len(m.dumps()) < 4096 and "response" not in repr(data[0])
    rows = io.StringIO()
    t.write_csv(rows, data)
    rows.seek(0)
    assert list(t.read_csv(rows)) == data


def test_missing_bins_small_offsets_and_partial_future(data):
    a = data[0]
    b = replace(
        a,
        intake=Portion(1e-7, 120, 11, 0, 1e-8),
        history=(None,) * 6 + a.history[6:],
        response=(None,) * 4 + a.response[4:],
    )
    io_data = io.StringIO()
    t.write_csv(io_data, [b])
    io_data.seek(0)
    assert list(t.read_csv(io_data)) == [b]
    partial = replace(data[1], response=data[1].response[:20] + (None,) * 4)
    m, r = t.train([b, partial, *data[2:20]])
    assert r.scored_meals == 19 and r.complete_hours == 19 and r.meals == 20
    assert r.rank_warning and r.scored_people == 2
    assert np.isfinite(m.second).all()
    for options in (
        {"response": (None,) * 5 + a.response[5:]},
        {"history": a.history[:-1] + (None,)},
        {"response": (401,) * 24},
        {"intake": Portion(5, 20, 40)},
        {"intake": Portion(0, 10, 9)},
        {"start": 1},
        {"person": 2**31},
    ):
        with pytest.raises(ValueError):
            replace(a, **options)


def test_fold_split_guards_future_and_unseen_people(data):
    series = t._Series.assemble(data[:20])
    for take, test in t._folds(series):
        assert not set(series.people[take]).intersection(series.people[test])
        before, _ = t._fit(series, take)
        series.delta[test] += 10
        after, _ = t._fit(series, take)
        assert before == after
        series.delta[test] -= 10
    sparse = [replace(e, person=3, start=i * 120) for i, e in enumerate(data[:8])]
    forward = t._Series.assemble(sparse)
    ((take, test),) = t._folds(forward)
    assert take.sum() == 5 and test.sum() == 2
    assert max(forward.times[take]) + 120 == min(forward.times[test]) - 120
    model, r = t.train(sparse)
    assert r.scored_meals == 2 and r.split == "forward" and r.embargoed == 1
    assert r.rank_warning and model == t._fit(forward, np.ones(8, bool))[0]
    with pytest.raises(ValueError, match="embargo"):
        t.train(sparse[:2])
    with pytest.raises(ValueError, match="time split"):
        t.train(sparse[:1])
    with pytest.raises(ValueError, match="both sides"):
        t.train(
            [
                replace(sparse[0], person=1),
                replace(sparse[1], response=(None,) + sparse[1].response[1:]),
            ]
        )
    many = t._Series.assemble([replace(e, person=i) for i, e in enumerate(data)])
    folds = list(t._folds(many))
    assert len(folds) == 10 and np.all(np.sum([f[1] for f in folds], axis=0) == 1)


def test_incompatible_groups_and_duplicates(data):
    with pytest.raises(ValueError, match="one source"):
        t.train([])
    with pytest.raises(ValueError, match="one source"):
        t.train([replace(data[0], source="local"), data[1]])
    for gap in [0, 5, 115]:
        with pytest.raises(ValueError, match="duplicate"):
            t.train([data[0], replace(data[1], start=data[0].start + gap)])


def test_model_is_active_on_all_continuations(fitted):
    m, _ = fitted
    prior = MealWorld((100.0,) * 24, 480, (Portion(0, 40, 80),))
    learner = replace(prior, model=SensorModel.loads(m.dumps()))
    assert learner.forecast().expected != prior.forecast().expected
    obs = learner.observe(5, 99).observe(10, 101)
    b = obs.fork((Portion(0, 10, 20),))
    assert b.model == obs.model == m and b.observed == (99, 101)
    assert b.forecast().expected != obs.forecast().expected
    assert b.rollout([0] * 10).generated == b.forecast().expected

    def change(frame):
        if frame.minute == 15:
            return [Portion(0, 15, 30)]

    route = obs.rollout([0] * 10, change)
    assert route.generated[0] == pytest.approx(obs.forecast().expected[0])
    assert route.changed == (15,) and route.generated[-1] != obs.forecast().expected[-1]
    with pytest.raises(ValueError, match="checked"):
        replace(prior, model=json.loads(m.dumps()))


def test_private_schema_is_closed(data):
    original = io.StringIO()
    t.write_csv(original, data[:1])
    header, values = original.getvalue().splitlines()
    for record in [
        header + ",private\n" + values + ",private",
        header + "\n" + values + ",private",
        header + "\n" + values.replace("synthetic", "private"),
        header + "\n" + values.replace("synthetic,1,", "local,private,"),
        header + "\n" + values.rsplit(",", 1)[0] + ",private",
        header + "\n" + values.rsplit(",", 1)[0] + ",NaN",
    ]:
        with pytest.raises(ValueError) as exc:
            list(t.read_csv(io.StringIO(record)))
        assert "private" not in str(exc.value)


def test_invalid_model_file(fitted):
    m, _ = fitted
    good = json.loads(m.dumps())
    for invalid in [
        {"format": "other"},
        {"source": "brno"},
        {"extra": 17},
        {"weights": [46] * 21},
        {"weights": [False] * 21},
        {"weights": []},
        {"weights": [1e200] * 21},
        {"weights": [float("nan")] * 21},
        {"second": np.zeros((12, 12)).tolist()},
        {"second": (np.eye(12) * 1e-9).tolist()},
        {"second": (np.eye(12) * 1e10).tolist()},
        {"second": (np.eye(12) + np.eye(12, k=1)).tolist()},
        {"second": [[2] * 11] * 11},
    ]:
        with pytest.raises(ValueError):
            SensorModel.loads(json.dumps(good | invalid))
    for text in [
        "{}",
        "null",
        "[]",
        "0",
        m.dumps() + " " * 32768,
        "[" * 1800 + "]" * 1800,
    ]:
        with pytest.raises(ValueError):
            SensorModel.loads(text)


def test_cli_exclusive_synthetic_template_and_fit(tmp_path, capsys, fitted):
    files = [
        tmp_path / x
        for x in (
            "demo.hwm-episodes.csv",
            "demo.hwm-model.json",
            "demo.hwm-report.json",
        )
    ]
    raw, out, report = map(str, files)
    t.main(["sample", raw])
    for args in [
        ["sample", raw],
        ["fit", raw, out, "--report", out],
        ["fit", raw, out, "--report", raw],
        ["fit", raw, out, "--report", str(tmp_path / "missing" / "report.json")],
    ]:
        with pytest.raises(SystemExit):
            t.main(args)
    assert not files[1].exists()
    t.main(["fit", raw, out, "--report", report])
    snap, metrics = fitted
    assert SensorModel.loads(files[1].read_text()) == snap
    assert files[2].read_text().strip() == metrics.dumps()
    assert "Research only" in capsys.readouterr().out
    if os.name == "posix":
        for path in files:
            assert path.stat().st_mode & 0o077 == 0
    with pytest.raises(SystemExit):
        t.main(["fit", raw, out])
    assert files[1].read_text().strip() == snap.dumps()
