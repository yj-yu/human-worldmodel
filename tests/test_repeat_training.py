"""The two targets are scored on held-out people and nutrient triples."""

from __future__ import annotations

import csv
import io
import json
import os
from dataclasses import replace

import pytest

np = pytest.importorskip("numpy")

from human_worldmodel.learning import repeat_training as r


@pytest.fixture(scope="module")
def rows():
    return list(r.sample())


@pytest.fixture(scope="module")
def fitted(rows):
    return r.train(rows)


def test_inputs_and_inference_are_distinct_from_stored_outcomes(rows, fitted):
    state = r.MealState((50, 10, 25), 90, 100, 110)
    assert state._inputs() == pytest.approx([1, 1, 0.5, 1, 0, 1, 1])
    b = replace(state, ten=110)
    model, report = fitted
    assert (report.visits, report.pairs, report.people, report.folds) == (
        144,
        72,
        12,
        72,
    )
    assert np.isclose(report.single["joint"].rmse, 8.451168794)
    assert np.isclose(report.repeat["zero"].rmse, 8.850992568)
    assert np.isclose(report.repeat["direct"].rmse, 9.221782491)
    assert np.isclose(report.after_35["direct"].rmse, 6.599134744)
    v = model.compare(state, b)
    assert v.direct == pytest.approx(-25 * np.array(model.direct[2]))
    assert v.first == model.predict(state)
    assert v.subtracted == pytest.approx(np.subtract(v.second, v.first))
    assert v.direct != v.subtracted
    assert model.compare(state, state).direct == (0,) * 6
    assert model.compare(b, state).direct == pytest.approx(-np.array(v.direct))
    assert model.compare(b, state).subtracted == pytest.approx(-np.array(v.subtracted))
    with pytest.raises(ValueError, match="nutrient"):
        model.compare(state, replace(b, grams=(50.0001, 10, 25)))
    # New nutrients can change the two levels but contribute no constant
    # difference when both portions have identical composition.
    dose = (27.3, 2.5, 4)
    test = model.compare(replace(state, grams=dose), replace(b, grams=dose))
    assert test.direct == v.direct and test.first != v.first
    assert test.subtracted == pytest.approx(v.subtracted)
    assert r.train(reversed(rows)) == fitted


def test_exclude_whole_person_and_whole_dose_before_every_fit(rows):
    p = r._Panel.assemble(rows)
    a, b = r._held_out(p)
    i = p.first[5]
    same_person = p.ids == p.ids[i]
    same_dose = p.group == p.group[i]
    test = same_person & same_dose
    for withheld in (same_person, same_dose):
        swapped = p.y.copy()
        swapped[withheld] = np.arange(withheld.sum())[:, None] ** 2
        c, d = r._held_out(replace(p, y=swapped))
        for key, v in a.items():
            assert np.allclose(v[test], c[key][test])
        for key, v in b.items():
            assert np.allclose(v[test[p.first]], d[key][test[p.first]])
        assert not np.allclose(c["joint"][~withheld], a["joint"][~withheld])
    # Subtracting the first future forecast is exactly a refit on increments.
    c, d = r._held_out(replace(p, y=r._increments(p.y)))
    for orig, new in [(a, c), (b, d)]:
        for key in orig:
            assert np.allclose(r._increments(orig[key]), new[key], atol=1e-9, rtol=0)


def test_weight_by_person_and_disjoint_pairs(rows):
    scores = r._scores(
        {"zero": np.zeros((3, 6))}, np.tile([1, 1, 10], (6, 1)).T, np.array([1, 1, 5])
    )
    assert scores["zero"].mae == 5.5
    assert scores["zero"].rmse == pytest.approx(np.sqrt(50.5))
    a = rows[0]
    same = [replace(a, start=i * 65) for i in range(5)]
    p = r._Panel.assemble(reversed(same))
    assert p.first.tolist() == [0, 2] and p.second.tolist() == [1, 3]
    with pytest.raises(ValueError, match="overlap|Overlap"):
        r.train([a, replace(a, start=a.start + 64)])
    with pytest.raises(ValueError, match="matched"):
        r.train([a])
    with pytest.raises(ValueError, match="independent"):
        r.train(same)
    with pytest.raises(ValueError, match="one source"):
        r.train([replace(a, source="local"), *rows[1:]])
    # All single fits possible, but all training pairs belong to one person.
    with pytest.raises(ValueError, match="independent"):
        r.train([q for q in rows if q.person == 1] + [rows[13], rows[26], rows[48]])


def test_odd_predictor_and_unpenalized_intercept_on_constant_data(rows):
    fixed = []
    for row in rows:
        state = r.MealState((row.state.grams[0], 10, 10), 100, 100, 100)
        fixed.append(replace(row, state=state, later=(125.0,) * 6))
    m, v = r.train(fixed)
    assert v.repeat["direct"].rmse == 0 and v.improved == 0
    assert np.max(np.abs(m.direct)) == 0
    assert np.max(np.abs(m.joint[1:])) < 1e-10
    assert m.joint[0] == pytest.approx(np.ones(6))
    assert v.single["average"].mae < 1e-10
    assert v.after_35["zero"].rmse == 0


def test_conversion_and_closed_input_schema(rows):
    stream = io.StringIO()
    r.write_csv(stream, rows)
    text = stream.getvalue()
    assert list(r.read_csv(io.StringIO(text))) == rows
    header, data = text.splitlines()[:2]
    assert tuple(header.split(",")) == r.FIELDS
    for change in [
        "extra," + header + "\n" + data,
        header + "\n" + data + ",",
        header + "\n" + data.rsplit(",", 1)[0] + ",",
        header + "\n" + data.replace("synthetic", "unknown"),
        header + "\n" + data.replace(",1,480,", ",identifier,480,"),
        header + "\n" + data.replace(",1,480,", ",2.1,480,"),
    ]:
        with pytest.raises((ValueError, csv.Error)) as e:
            list(r.read_csv(io.StringIO(change)))
        assert "identifier" not in str(e.value)
    meal = next(r.meals.sample())
    visit = r.Visit.from_meal(meal)
    assert visit.state.ten == meal.response[1]
    assert visit.state.fifteen == meal.response[2]
    assert visit.later == meal.response[6:12]
    for idx in (1, 2, 6, 11):
        values = list(meal.response)
        values[idx] = None
        with pytest.raises(ValueError, match="readings"):
            r.Visit.from_meal(replace(meal, response=tuple(values)))
    for idx in (0, 3, 4, 5, 12, 23):
        values = list(meal.response)
        values[idx] = None
        assert r.Visit.from_meal(replace(meal, response=tuple(values))) == visit


def test_parameters_and_cli(tmp_path, capsys, fitted):
    m, rpt = fitted
    snap = json.loads(m.dumps())
    assert set(snap) == {"format", "source", "joint", "direct"}
    assert r.RepeatModel.loads(m.dumps()) == m
    for k, bad in [
        ("format", "other"),
        ("personal", []),
        ("source", "public"),
        ("joint", snap["joint"][:-1]),
        ("joint", [[float("nan")] * 6] * 7),
        ("joint", [[True] * 6] * 7),
        ("joint", [[100] * 6] * 7),
        ("direct", [[170.0] * 6] * 3),
        ("direct", [[1e9] * 6] * 3),
        ("direct", [[1.0] * 7] * 3),
    ]:
        with pytest.raises(ValueError):
            r.RepeatModel.loads(json.dumps({**snap, k: bad}))
    for text in ("!" * 20000, "[]", "[", None):
        with pytest.raises(ValueError):
            r.RepeatModel.loads(text)
    files = [
        tmp_path / filename
        for filename in (
            "repeat.hwm-episodes.csv",
            "repeat.hwm-model.json",
            "repeat.hwm-report.json",
        )
    ]
    data, out, summary = map(str, files)
    r.main(["sample", data])
    r.main(["fit", data, out, "--report", summary])
    assert files[2].read_text().strip() == rpt.dumps()
    assert r.RepeatModel.loads(files[1].read_text()) == m
    assert "Research only" in capsys.readouterr().out
    with pytest.raises(SystemExit):
        r.main(["fit", data, out])
    if os.name == "posix":
        assert all((p.stat().st_mode & 0o077) == 0 for p in files)


def test_both_trainers_agree_without_sharing_parameters(rows):
    import shutil
    import subprocess
    from pathlib import Path

    if shutil.which("node") is None:
        pytest.skip("Optional Node")
    script = Path(__file__).resolve().parents[1] / "tools/evidence/repeat_parity.cjs"
    studies = []
    for data in [
        rows,
        [replace(row, source="local") for i, row in enumerate(rows) if i % 11],
        [*rows, *[replace(v, start=v.start + 20 * 1440) for v in rows[:13]]],
    ]:
        fitted, report = r.train(data)
        buf = io.StringIO()
        r.write_csv(buf, data)
        studies.append(
            {
                "csv": buf.getvalue(),
                "model": json.loads(fitted.dumps()),
                "report": json.loads(report.dumps()),
                "input": [[67, 12, 10], [98, 113, 120], [110, 115, 123]],
            }
        )
    output = json.loads(
        subprocess.run(
            ["node", script],
            input=json.dumps(studies),
            text=True,
            timeout=25,
            capture_output=True,
            check=True,
        ).stdout
    )
    for study, actual in zip(studies, output, strict=True):
        model = r.RepeatModel.loads(json.dumps(actual["model"]))
        ref = study["model"]
        for field in ("joint", "direct"):
            np.testing.assert_allclose(
                getattr(model, field), ref[field], atol=1e-10, rtol=0
            )
        grams, a, b = study["input"]
        values = model.compare(r.MealState(grams, *a), r.MealState(grams, *b))
        for key, series in actual["predictions"].items():
            assert series == pytest.approx(getattr(values, key), abs=1e-9)
        for k, q in study["report"].items():
            if isinstance(q, dict):
                for method, stats in q.items():
                    assert actual["report"][k][method] == pytest.approx(
                        stats, abs=1e-10
                    )
            else:
                assert actual["report"][k] == q
