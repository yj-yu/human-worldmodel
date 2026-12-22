"""Five-minute forecast replay with only the observations released so far."""

import copy
import io
import json
import shutil
import subprocess
from pathlib import Path

import pytest

np = pytest.importorskip("numpy")
from human_worldmodel.learning import _dynamics_eval as score
from human_worldmodel.learning import _dynamics_fit as fit
from human_worldmodel.learning import _streams as streams
from human_worldmodel.learning import dynamics_training as cli
from human_worldmodel.learning import feedback as f
from human_worldmodel.learning.observer import Observer
from tools.evidence import dynamics_example

ASSETS = Path(__file__).resolve().parents[1] / "src/human_worldmodel/studio3d/assets"


@pytest.fixture(scope="module")
def held():
    sample = io.StringIO()
    streams.write_sample(sample)
    sample.seek(0)
    records = streams.read_csv(sample)
    return streams.split(records)[1]


def test_cli_selects_the_exact_evaluation_rows_only_and_refuses_overwrite(
    tmp_path, held, capsys
):
    csv = tmp_path / "series.csv"
    path = tmp_path / "sample.hwm-window.json"
    cli.main(["sample", str(csv)])
    cli.main(["window", str(csv), str(path), "--index", "61"])
    assert "61 of 320" in capsys.readouterr().out
    expected = f.select(held, 61, source="synthetic")
    assert f.load(path) == expected
    assert set(expected) == {
        "format",
        "source",
        "start_minute",
        "history",
        "actions",
        "outcomes",
    }
    assert expected["start_minute"] == 660
    assert path.stat().st_mode & 0o077 == 0
    with pytest.raises(SystemExit):
        cli.main(["window", str(csv), str(path)])
    assert f.load(path) == expected
    for k in (0, 321):
        with pytest.raises(ValueError):
            f.select(held, k)
    # A local stream must not carry a synthetic claim. Change a reading
    # without changing group boundaries, so the split stays the same.
    lines = csv.read_text().splitlines()
    row = lines[1].split(",")
    row[3] = "200"
    lines[1] = ",".join(row)
    csv.write_text("\n".join(lines) + "\n")
    local = tmp_path / "a.hwm-window.json"
    cli.main(["window", str(csv), str(local), "--index", "61"])
    assert f.load(local) == dict(expected, source="local")


def test_validation_and_missing_groups(held, tmp_path):
    p = tmp_path / "records.hwm-window.json"
    w = f.select(held, 61)
    w["history"][1] = [None, None]
    w["actions"][2] = [None] * 9
    w["outcomes"][1] = [None, 101.25]
    raw = f.dumps(w)
    p.write_text(raw)
    assert f.load(p) == w
    for broken in [
        raw.replace('"format":', '"format":true,"format":'),
        " " * 65537,
        raw.replace("null", "NaN", 1),
    ]:
        p.write_text(broken)
        with pytest.raises(ValueError):
            f.load(p)
    for edit in [
        dict(w, person=1),
        dict(w, source="id"),
        dict(w, start_minute=True),
        dict(w, start_minute=1435),
        dict(w, history=w["history"][:-1]),
    ]:
        with pytest.raises(ValueError):
            f.dumps(edit)
    for name, i, j, v in [
        ("history", -1, 1, None),
        ("history", 0, 0, 0),
        ("outcomes", 5, 0, None),
        ("outcomes", 2, 0, "90"),
        ("actions", 2, 0, True),
        ("actions", 2, 7, 0.5),
        ("actions", 2, 0, 7),
        ("actions", 1, 0, 150.1),
    ]:
        bad = copy.deepcopy(w)
        bad[name][i][j] = v
        with pytest.raises(ValueError):
            f.dumps(bad)


def test_blind_rollout_preserves_prior_at_each_arrival_and_does_not_use_later_ticks(
    held,
):
    w = f.select(held, 61)
    w["outcomes"][0] = [116.0, 65.0]
    w["outcomes"][1] = [101.0, None]
    shifted = copy.deepcopy(w)
    shifted["outcomes"][1:] = [[130.0, 138.0]] * 23
    old = f.replay(w, 0)
    just = f.replay(w, 5)
    changed = f.replay(shifted, 10)
    for field in ["mean", "radius"]:
        a = getattr(just, field)
        np.testing.assert_array_equal(getattr(old, field)[:, 0], a[:, 0])
        np.testing.assert_array_equal(getattr(changed, field)[:, :2], a[:, :2])
        np.testing.assert_array_equal(getattr(f.replay(shifted, 5), field), a)
        np.testing.assert_array_equal(
            getattr(f.replay(w, 120, mask="none"), field), getattr(old, field)
        )
    assert not np.allclose(changed.mean[:, 2:], just.mean[:, 2:])
    one = f.replay(w, 10, mask="pulse")
    np.testing.assert_array_equal(one.mean, f.replay(w, 5, mask="pulse").mean)
    for k in [-5, 1, True, 125]:
        with pytest.raises(ValueError):
            f.replay(w, k)
    with pytest.raises(ValueError):
        f.replay(w, 15, mask="poor")
    with pytest.raises(ValueError):
        f.replay(w, 15, policy="unknown")


def test_hidden_diary_finishes_started_meals_and_matches_training_scoring(held):
    engine = Observer.public()
    w = f.select(held, 61)
    w["actions"][23][:3] = [72, 12, 3]
    w["actions"][24][:3] = [36, 9, 18]
    issue = f.issue(
        engine,
        start_minute=w["start_minute"],
        history=w["history"],
        actions=w["actions"],
        policy="unplanned",
    )
    np.testing.assert_allclose(issue.grams[0, :2], [[24, 4, 1], [24, 4, 1]])
    assert np.all(issue.grams[:, 2:] == 0) and np.all(issue.known == 0)
    index = fit.locations(held)
    pos = [0, 60, 319]
    sel = [(held[index.session[k]], index.step[k]) for k in pos]
    past = np.stack([s.series[t - 24 : t] for s, t in sel])
    logs = np.stack([s.diary[t - 24 : t + 24] for s, t in sel])
    start = np.array([((s.start + t - 24) % 288) * 5 for s, t in sel])
    preds = score.simulate(engine, start, logs, past)
    for policy in ["plan", "unplanned"]:
        for i, k in enumerate(pos):
            out = f.replay(f.select(held, k + 1), 0, engine=engine, policy=policy)
            np.testing.assert_allclose(
                out.mean[0], preds[policy][i, :, :2], atol=1e-9, rtol=0
            )
            np.testing.assert_allclose(
                out.radius[0], preds[policy][i, :, 2:], atol=1e-9, rtol=0
            )


@pytest.mark.skipif(
    not shutil.which("node"), reason="Node checks the numeric browser engine"
)
def test_python_and_browser_use_the_same_held_partition_and_masked_predictions(held):
    js = """
    globalThis.HWMStudio={};
    globalThis.crypto??=require('node:crypto').webcrypto;
    const assert=require('node:assert/strict');
    for(const k of ['arrival_data','sensor_step','dynamics_example','feedback'])require('./hwm_'+k);
    const {Feedback:F,SensorStep:S,DynamicsExample:D}=HWMStudio;
    (async()=>{
      const model=await S.load(D.weights);
      const w=F.example(61);
      const raw=JSON.stringify(w);
      assert.deepEqual(F.load(raw),w);
      for(const bad of [raw.replace('"source":','"source":0,"source":'),raw.replace('"history":','"person":7,"history":'),' '.repeat(65537)])assert.throws(()=>F.load(bad));
      for(const v of [true,0,null,"1",Infinity]){
        const bad=F.example(61);bad.history[23][1]=v;
        assert.throws(()=>F.validate(bad));
      }
      assert.throws(()=>F.example(0));assert.throws(()=>F.example(321));
      const z=F.example(61);z.actions[0]=[null,0,null,...Array(6).fill(0)];
      assert.throws(()=>F.validate(z));
      const set=[1,61,319,320].map(i=>F.example(i));
      const answers=[];
      for(const [i,window] of set.entries()){
        const {outcomes,...past}=window;
        const phase=F.prepare(past,{policy:i===2?'blind':i%2?'unplanned':'plan',model:i<=1?null:model});
        const a=F.compare(phase,outcomes.slice(0,6));
        assert.deepEqual(phase.forecast(),a.none);
        assert.deepEqual(a.both[0],a.pulse[0]);
        assert.deepEqual(phase.forecast(outcomes.slice(0,7)).slice(0,7),a.both.slice(0,7));
        answers.push(a);
      }
      console.log(JSON.stringify([set,answers]));
    })().catch(e=>{console.error(e);process.exitCode=1})
    """
    raw = subprocess.check_output(["node", "-e", js], cwd=ASSETS, timeout=25)
    windows, answers = json.loads(raw)
    toy = dynamics_example.unpack().observer
    for i, k in enumerate([1, 61, 319, 320]):
        payload = f.select(held, k, source="synthetic")
        assert windows[i] == payload
        for mask in f.MASKS:
            rows = answers[i][mask]
            pred = f.replay(
                payload,
                30,
                mask=mask,
                engine=toy if i > 1 else None,
                policy="blind" if i == 2 else "unplanned" if i % 2 else "plan",
            )
            for j, name in enumerate(["glucose", "pulse"]):
                np.testing.assert_allclose(
                    pred.mean[0, :, j], [a[name] for a in rows], rtol=0, atol=1e-9
                )
                np.testing.assert_allclose(
                    pred.radius[0, :, j],
                    [a[name + "_radius"] for a in rows],
                    rtol=0,
                    atol=1e-9,
                )


def test_participants_are_weighted_equally_and_only_participants_are_resampled():
    from tools.evidence import feedback_study as study

    people = np.array([4, 4, 4, 8])
    # Errors of 1 vs 2 for the first person, 8 vs 5 for the second.
    obs = np.zeros((4, 2, 2))
    both = obs + np.array([1, 1, 1, 8])[:, None, None]
    own = obs + np.array([2, 2, 2, 5])[:, None, None]
    mu = {key: both if key == "both" else own for key in study.ARMS}
    held = {"hold0": own[:, 0], "hold30": own[:, 0]}
    radii = {key: obs + 1 for key in mu}
    draws = np.array([[0, 0], [1, 1], [0, 1], [1, 0]])
    results = study.score(people, draws, obs, mu, radii, held)
    for signal, value in results.items():
        for row in value.values():
            d = row["both_minus"][signal.split("_")[0]]
            assert row["mae"]["both"] == 4.5
            assert row["nominal90"]["both"] == {"coverage": 0.5, "full_width": 2.0}
            assert (
                d["change"] == 1
                and d["improved"] == 1
                and d["mean_absolute_shift"] == 2
            )
            assert d["interval"] == pytest.approx([-0.85, 2.85])
            assert d["omit_one_range"] == [-1, 3]


def test_fixed_fit_transfer_and_display_use_the_matching_aggregate_reports():
    from tools.evidence import feedback_plot as plot
    from tools.evidence import feedback_study as study
    from tools.evidence import feedback_transfer as transfer
    from tools.evidence.glucdict_source import READINGS

    base = json.loads(study.check.OUTPUT.read_text())
    first = json.loads(study.OUTPUT.read_text())
    extra = json.loads(transfer.OUTPUT.read_text())
    assert base["model"] == study.PIN == first["model"] == extra["model"]
    assert first["training"] == base["training"]
    assert first["sources"] == base["sources"] and extra["sources"] == base[
        "sources"
    ] + [READINGS]
    assert first["plan"] == study.PLAN and extra["plan"] == transfer.PLAN
    for i, (site, starts, n) in enumerate(
        [
            ("brno", 4535, 12),
            ("duke", 3795, 15),
            ("glucdict_local", 1791, 13),
            ("glucdict_utc", 1786, 13),
        ]
    ):
        block = extra[site]
        evaluation = block["evaluation"]
        assert (
            evaluation["origins"] == starts
            and evaluation.get("people", evaluation.get("folders")) == n
        )
        assert block["seed"] == 40107 + min(i, 2)
        policies = [block]
        if i < 2:
            prior = base if not i else base[site]
            assert first[site]["seed"] == block["seed"]
            assert first[site]["evaluation"] == evaluation == prior["evaluation"]
            for policy in ["plan", "unplanned"]:
                row = first[site][policy]
                policies.append(row)
                assert row["arrivals"] == block["arrivals"]
                for sig in study.SIGNALS:
                    for h in ("60", "120"):
                        m = row["scores"][sig][h]["mae"]
                        assert m["none"] == pytest.approx(
                            prior["errors"]["local"][policy][sig][h]["mae"], abs=1e-9
                        )
                        assert m["hold0"] == pytest.approx(
                            prior["errors"]["last"][sig][h]["mae"], abs=1e-9
                        )
                        for k in ("hold0", "hold30"):
                            assert m[k] == block["scores"][sig][h]["mae"][k]
        for policy in policies:
            assert all(starts <= k <= starts * 6 for k in policy["arrivals"])
            assert set(policy["clipped"].values()) == {0}
            for scores in policy["scores"].values():
                assert set(scores) == {"60", "120"}
                for col in scores.values():
                    m = col["mae"]
                    for comparison, stat in col["both_minus"].items():
                        diff = m["both"] - m[comparison]
                        assert diff == pytest.approx(stat["change"], abs=1e-10)
                        assert stat["mean_absolute_shift"] + 1e-10 >= abs(diff)
                        assert 0 <= stat["improved"] <= n
                        for low, high in [stat["interval"], stat["omit_one_range"]]:
                            assert low <= diff <= high
                    for interval in col["nominal90"].values():
                        assert (
                            0 <= interval["coverage"] <= 1
                            and interval["full_width"] > 0
                        )
    assert plot.OUTPUT.read_text() == plot.figure()
    view = (ASSETS / "hwm_feedback_view.js").read_text()
    for name, source, stat in plot.comparisons():
        if name.endswith("UTC"):
            continue
        change = plot.signed(stat["change"])
        limits = ", ".join(map(plot.signed, stat["interval"]))
        assert f"{source['origins']}, '{change}', '{limits}'" in view
