"""Local training, private files and sensor branches on synthetic timelines."""

from __future__ import annotations

import csv
import hashlib
import json
from dataclasses import replace
from importlib.resources import files
from io import StringIO

import pytest

np = pytest.importorskip("numpy")

from human_worldmodel.learning import _dynamics_eval as score
from human_worldmodel.learning import _dynamics_fit as fit
from human_worldmodel.learning import _streams as source
from human_worldmodel.learning import dynamics_training as cli
from human_worldmodel.learning.dynamics import MAX_BYTES, Dynamics
from human_worldmodel.learning.observer import PUBLIC_SHA256, Observer
from human_worldmodel.learning.timeline import Activity, Meal, Timeline


def records(people=3, length=164):
    for p in range(people):
        for i in range(length):
            glucose = 91 + p + i % 23
            pulse = 67 + p + 25 * (27 <= i < 32)
            yield [
                p,
                1,
                5 * i % 1440,
                glucose,
                pulse,
                50 * (i == 23),
                0,
                0,
                int(27 <= i < 32),
                0,
                0,
                0,
                0,
                0,
            ]


def encode(rows):
    s = StringIO()
    out = csv.writer(s)
    out.writerow(source.FIELDS)
    out.writerows(rows)
    return s.getvalue()


def read(rows):
    return source.read_csv(StringIO(encode(rows)))


def model_data():
    text = (
        files("human_worldmodel.learning").joinpath("sensor_weights.json").read_text()
    )
    return {
        "format": "hwm.dynamics/1",
        "source": "local",
        "net": json.loads(text)["net"],
    }


def test_clock_gaps_zeros_partially_observed_and_eligibility():
    rows = list(records(1, 300))
    rows[5][3] = ""
    rows[7][4] = ""
    rows[10][5:] = [""] * 9
    s = read(rows)[0]
    assert np.isnan(s.series[5, 0]) and np.isnan(s.series[7, 1])
    assert np.array_equal(s.diary[0, :2], s.diary[288, :2])
    assert not s.diary[10, 12:].any() and s.diary[11, 12:].all()
    assert fit.eligible(s)[0] == 24
    rows[29][4] = ""
    assert 24 not in fit.eligible(read(rows)[0])
    with pytest.raises(ValueError, match="missing times"):
        read(rows[:15] + rows[16:])
    with pytest.raises(ValueError, match="stay together"):
        read([rows[0], [1, *rows[0][1:]], rows[1]])
    with pytest.raises(ValueError, match="exact header"):
        source.read_csv(StringIO("name,email\n"))


@pytest.mark.parametrize(
    "col,value",
    [
        (0, "NameHere"),
        (1, "2021-01-01"),
        (2, 7),
        (3, 39.9),
        (4, 221),
        (5, 151),
        (7, ""),
        (8, -0.1),
        (9, 2),
        (12, "nan"),
        (13, "Infinity"),
    ],
)
def test_reject_without_echoing_csv(col, value):
    row = next(records())
    row[col] = value
    with pytest.raises(ValueError, match="Row 2") as e:
        read([row])
    assert "NameHere" not in str(e.value)


def test_people_sessions_and_disjoint_time_partitions():
    r = read(records(5))
    train, test, split = source.split((*r, r[1]))
    assert split == "held_people" and {s.person for s in train}.isdisjoint(
        s.person for s in test
    )
    train, test, split = source.split((r[0], r[0], r[0]))
    assert split == "later_sessions" and len(test) == 1
    train, test, split = source.split(r[:1])
    assert split == "later_bins"
    assert train[0].start + len(train[0].series) == test[0].start
    assert not np.shares_memory(train[0].series, test[0].series)
    assert np.array_equal(
        np.concatenate([s.series for s in (*train, *test)]), r[0].series
    )
    assert [
        len(fit.eligible(group[0])) for group in source.split(read(records(1, 96)))[:2]
    ] == [1, 1]
    with pytest.raises(ValueError):
        source.split(read(records(1, 95)))


def test_bundle_fingerprint_and_rejections(tmp_path):
    raw = json.dumps(model_data(), separators=(",", ":")) + "\n"
    path = tmp_path / "portable.hwm-dynamics.json"
    path.write_bytes(raw.encode())
    model = Dynamics.load(path)
    assert model.pin == hashlib.sha256(path.read_bytes()).hexdigest()
    assert model.pin != PUBLIC_SHA256 and model.dumps() == raw
    assert model == Dynamics(raw)
    for bad in (
        "[]",
        "null",
        "not JSON",
        raw.replace('"net":', '"net":0,"net":'),
        raw + "x",
        " " * (MAX_BYTES + 1),
    ):
        with pytest.raises(ValueError):
            Dynamics(bad)
    for name, value in (
        ("id", "X"),
        ("format", "hwm.timeline/1"),
        ("net", []),
        ("source", "unknown"),
    ):
        with pytest.raises(ValueError):
            Dynamics(json.dumps({**model_data(), name: value}))
    for v in ("1", True, None, np.nan, np.inf, 101):
        d = model_data()
        d["net"][1]["read.bias"][0] = v
        with pytest.raises(ValueError):
            Dynamics(json.dumps(d))
    d = model_data()
    d["net"][0]["drive.weight_ih"].pop()
    with pytest.raises(ValueError):
        Dynamics(json.dumps(d))


def history():
    stream = Timeline(0)
    stream.post("cake", Meal(115, 15, 50, 0, 0))
    stream.post("walk", Activity(135, 25, "walk"))
    for i, row in enumerate(list(records(1, 24))):
        stream.advance(5 * i + 5)
        stream.observe(stream.time, glucose=row[3], pulse=row[4])
    return stream


def test_forecast_agrees_with_evaluation_and_never_inherits_future_observations():
    s = read(records(1, 48))[0]
    paths = score.simulate(
        Observer.public(), np.zeros(1), s.diary[None], s.series[None, :24]
    )
    stream = history()
    for policy, values in paths.items():
        report = stream.project(
            120,
            with_plan=policy != "unplanned",
            motion="plan" if policy == "unplanned" else policy,
        )
        rows = [
            [p.glucose, p.pulse, p.glucose_radius, p.pulse_radius]
            for p in report.points
        ]
        np.testing.assert_allclose(values[0], rows, atol=1e-8, rtol=0)
    assert not stream.forecasts
    with pytest.raises(ValueError):
        score.simulate(Observer.public(), np.zeros(1), s.diary[None], s.series[None])


def test_custom_forecasts_start_fresh_without_altering_archived_scores():
    s = history()
    recorded = s.issue(60, with_plan=True)
    same = Dynamics(json.dumps(model_data()))
    changed = model_data()
    changed["net"][0]["read.bias"][0] += 0.15
    local = Dynamics(json.dumps(changed))
    old = s.dump()
    assert s.project(model=same).points == recorded.points
    a = s.project(model=local)
    b = s.project(model=local, motion="delay10")
    assert a.model == local.pin and a.serial == 0
    assert (
        a.points != recorded.points
        and a.points[:3] == b.points[:3]
        and a.points[3] != b.points[3]
    )
    reversed = s.fork()
    reversed.post("walk", Activity(140, 25, "walk"))
    assert (
        s.project(model=local, motion="reverse").points
        == reversed.project(model=local).points
    )
    assert s.dump() == old and s.forecasts == (recorded,)
    with pytest.raises(ValueError):
        s.project(with_plan=False, motion="reverse")
    with pytest.raises(ValueError):
        s.project(motion="malformed")
    s.advance(125)
    scores = s.observe(125, glucose=120, pulse=82)
    assert len(scores) == 2 and all(x.serial == 1 for x in scores)
    assert (
        s.project(model=local).points
        == Timeline.load(s.dump()).project(model=local).points
    )


def test_cli_validation_and_private_destinations(tmp_path):
    csv_path = tmp_path / "demo.hwm-streams.csv"
    cli.main(["sample", str(csv_path)])
    assert csv_path.stat().st_mode & 0o777 == 0o600
    with csv_path.open() as f:
        assert cli._sample_input(source.read_csv(f))
    with pytest.raises(SystemExit):
        cli.main(["sample", str(csv_path)])
    target = tmp_path / "both.json"
    with pytest.raises(SystemExit):
        cli.main(["fit", str(csv_path), str(target), "--report", str(target)])
    assert not target.exists()
    with pytest.raises(SystemExit):
        cli.main(["fit", str(csv_path), str(csv_path)])


def test_training_holds_out_people_from_weights_and_restores_torch_settings(tmp_path):
    torch = pytest.importorskip("torch")
    path = tmp_path / "local.hwm-streams.csv"
    model = tmp_path / "fit.hwm-dynamics.json"
    report = tmp_path / "summary.hwm-report.json"
    path.write_text(encode(records()))
    state = torch.get_rng_state()
    threads = torch.get_num_threads()
    deterministic = torch.are_deterministic_algorithms_enabled()
    cli.main(["fit", str(path), str(model), "--epochs", "1", "--report", str(report)])
    assert torch.equal(state, torch.get_rng_state())
    assert (
        torch.get_num_threads() == threads
        and torch.are_deterministic_algorithms_enabled() == deterministic
    )
    output = Dynamics.load(model)
    info = json.loads(report.read_text())
    assert info["source"] == "local" and info["model"] == output.pin
    assert model.stat().st_mode & 0o777 == report.stat().st_mode & 0o777 == 0o600
    assert info["training"]["people"] == 2 and info["evaluation"]["people"] == 1
    assert info["errors"]["local"]["plan"]["pulse_bpm"]["60"]["mae"] > 0
    cli.main(["inspect", str(model)])
    normal = read(records())
    _, test, _ = source.split(normal)
    poisoned = [
        replace(s, series=np.full_like(s.series, 200))
        if s.person == test[0].person
        else s
        for s in normal
    ]
    other, changed = cli.train(poisoned, epochs=1)
    assert other.dumps() == output.dumps()
    assert (
        changed["objectives"] == info["objectives"]
        and changed["errors"] != info["errors"]
    )
    assert set(json.loads(model.read_bytes())) == {"net", "source", "format"}
    with pytest.raises(ValueError):
        cli.train(normal, epochs=0)


def test_delaying_a_missing_motion_log_cannot_invent_availability():
    diary = read(records(1, 48))[0].diary[None].copy()
    diary[:, :, 14:] = 0
    plan = score._actions(diary, "plan")
    delayed = score._actions(diary, "delay10")
    assert all(np.array_equal(a, b) for a, b in zip(plan, delayed, strict=True))


def test_real_data_aggregates_keep_sites_and_sources_separate():
    from tools.evidence import dynamics_cli_check as benchmark

    doc = json.loads(benchmark.OUTPUT.read_bytes())
    assert doc["public"] == PUBLIC_SHA256
    assert doc["sources"] == list(benchmark.published.SOURCES)
    assert (doc["training"]["people"], doc["evaluation"]["people"]) == (44, 12)
    assert "public" not in doc["errors"]
    assert doc["duke"]["evaluation"]["origins"] == 3795
    for name in ("local", "public"):
        metrics = doc["duke"]["errors"][name]
        assert metrics["plan"] == metrics["delay10"] == metrics["withheld"]
        assert metrics["plan"]["pulse_bpm"]["active_curve60"] == {
            "people": 0,
            "origins": 0,
        }
    assert doc["errors"]["local"]["plan"]["glucose_mg_dl"]["60"][
        "mae"
    ] == pytest.approx(11.90104473)
