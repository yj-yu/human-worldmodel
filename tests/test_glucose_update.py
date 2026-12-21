"""Tests use synthetic measurements and the released population points."""

from __future__ import annotations

import json
import shutil
import subprocess

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("scipy")
pytest.importorskip("openpyxl")
from tools.evidence import glucose_update as m
from tools.evidence import glucose_update_study as study
from tools.evidence import glucose_update_verify as verify


def synthetic():
    rng = np.random.default_rng(338)
    base = m.transit.evaluate(np.zeros(14), m.HISTORY[:3])[:, :, m.TIMES]
    return (
        base[None]
        + rng.normal(0, 1, (5, 3, 2, len(m.TIMES)))
        * np.array([0.04, 10])[None, None, :, None]
    )


def test_moment_matching_before_limits():
    a = np.random.default_rng(8).normal(size=(11, 6))
    a[:, -1] = a[:, 0] + a[:, 1]
    out = m.moment_points(a)
    np.testing.assert_allclose(out.mean(axis=0), a.mean(axis=0), atol=1e-14)
    np.testing.assert_allclose(np.cov(out.T, ddof=0), np.cov(a.T), atol=1e-12)
    with pytest.raises(ValueError):
        m.moment_points(a[:1])


@pytest.mark.parametrize("method", ["joint", "glucose"])
def test_offset_derivatives_and_no_tracer_in_glucose_training(method):
    obs = synthetic()
    dim = len(m.coordinates(method)[0])
    z = np.linspace(-0.4, 0.6, dim)

    def obj(point):
        return m.objective(
            point, np.linspace(-0.1, 0.3, 14), m.HISTORY[2], obs[3, 2], method
        )

    _, deriv = obj(z)
    for j, delta in enumerate(np.eye(dim) * 1e-4):
        fd = (obj(z + delta)[0] - obj(z - delta)[0]) / 2e-4
        np.testing.assert_allclose(fd, deriv[:, j], rtol=1e-6, atol=1e-8)
    initial = m.train(obs, method)
    assert initial.points.shape == (2 * dim, 14)
    assert initial.conservation() < 1e-9
    if method == "glucose":
        obs[:, :, 0] += 2.0
        np.testing.assert_array_equal(initial.points, m.train(obs, method).points)
        assert not initial.points[:, 12].any()


def test_whole_person_holdout_and_future_measurements_do_not_change_issued_values():
    obs = synthetic()
    fit = study.fit(obs, 3)
    modified = obs.copy()
    modified[3] = np.nan
    fit2 = study.fit(modified, 3)
    for k in study.METHODS:
        np.testing.assert_array_equal(getattr(fit, k).points, getattr(fit2, k).points)
    np.testing.assert_array_equal(fit.linear.covariance, fit2.linear.covariance)
    # Fix the training models. Only +30 change enters the paired forecast.
    original = study.crossover(obs, [fit] * 5, (30,))
    altered = obs.copy()
    altered[:, :, 1, 3:] += 120
    altered[:, :, 0] += 1
    after = study.crossover(altered, [fit] * 5, (30,))
    for key in original:
        np.testing.assert_array_equal(original[key], after[key])
    changed = obs.copy()
    changed[3, :, 1, 2] += 30
    update = study.crossover(changed, [fit] * 5, (30,))
    assert not np.array_equal(original["joint"][3], update["joint"][3])
    np.testing.assert_array_equal(original["mismatched"][3], update["mismatched"][3])


def test_conditional_weights_prefixes_and_invalid_readings():
    bank = np.zeros((2, 2, 121))
    bank[1, 1, 30] = 30
    bank[0, 1, 60] = 30
    bank[1, 0, 70] = 0.45
    w = m.weights(bank, [30], [30])
    np.testing.assert_allclose(w, [1 / (1 + np.exp(2)), 1 / (1 + np.exp(-2))])
    assert m.forecast(bank, [30], [30])[0, 70] == pytest.approx(0.45 * w[1])
    np.testing.assert_allclose(m.weights(bank, [30, 60], [30, 30]), [0.5, 0.5])
    bank[:, :, 31:] = np.nan
    np.testing.assert_array_equal(m.weights(bank, [30], [30]), w)
    for hours, values in [
        ([0], [0]),
        ([1, 1], [12, 21]),
        ([60, 30], [2, 3]),
        ([31.5], [12]),
        ([121], [5]),
        ([30], []),
        ([30], [np.nan]),
    ]:
        with pytest.raises(ValueError):
            m.weights(bank, hours, values)


def test_linear_reference_against_primal_ridge_and_scoring_before_averaging():
    obs = synthetic()
    means = obs.mean(axis=0)
    residuals = (obs - means).reshape(-1, 24)
    x = residuals[:, [14, 17]]
    beta = np.linalg.solve(x.T @ x + (len(x) - 3) * 225 * np.eye(2), x.T @ residuals)
    first = np.array([40.0, 80.0])
    expected = means[1] + ((first - means[1, 1, [2, 5]]) @ beta).reshape(2, 12)
    np.testing.assert_allclose(m.linear(obs).predict(1, (30, 60), first), expected)
    a = np.ones((2, 3, 2, 2, 12))
    a[:, :, 0] *= -1
    result = study.score(
        {"joint": a, "ref": np.zeros_like(a)}, np.zeros((2, 3, 1)), [120], "rate"
    )
    assert result["scores"]["joint"]["mae"] == 1
    assert result["scores"]["joint"]["bias"] == 0
    assert result["scores"]["joint"]["negative"] == 6
    assert result["jointMinus"]["ref"]["delta"] == 1
    assert result["jointMinus"]["ref"]["people"] == 2


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
def test_sequential_browser_updates_and_immutable_origins():
    out = subprocess.run(
        [
            "node",
            "-e",
            """
        const assert=require('node:assert/strict')
        for(const k of ['transit','glucose_update','update_data'])require('./hwm_'+k+'.js')
        const {GlucoseUpdate:U,UpdateData:D}=globalThis.HWMStudio
        const bank=U.bank(D.points.joint,[1,.3,1])
        const readings=[[11,12],[43,62],[64,82]]
        const f=U.successive(bank,readings),snapshot=JSON.stringify(f)
        const next=U.successive(bank,readings.concat([[105,19]]))
        assert.deepEqual(next.slice(0,4),f)
        for(const bad of [[[0,22]],[[60,21],[60,15]],[[4,Infinity]],[[121,4]],[[1,.2,1]]])
            assert.throws(()=>U.forecast(bank,bad))
        assert.throws(()=>U.forecast(bank,[],0))
        assert.equal(JSON.stringify(f),snapshot)
        console.log(JSON.stringify(f.map(x=>[x.at,x.error,x.weights,x.glucose[100],x.appeared[120]])))
    """,
        ],
        check=True,
        cwd=study.ASSET.parent,
        timeout=15,
        text=True,
        capture_output=True,
    )
    points = json.loads(study.RESULT.read_text())["points"]["joint"]
    models = np.stack(
        [m.transit.evaluate(p, np.array([[1, 0.3, 1]]))[0] for p in points]
    )
    for j, (at, error, w, g, total) in enumerate(json.loads(out.stdout)):
        assert at == [0, 11, 43, 64][j]
        assert error < 1e-10
        times = [11, 43, 64][:j]
        y = [12, 62, 82][:j]
        np.testing.assert_allclose(w, m.weights(models, times, y), atol=1e-10)
        r, c = m.forecast(models, times, y)
        assert g == pytest.approx(c[100], abs=1e-7)
        assert total == pytest.approx(r[:-1].sum(), abs=1e-7)


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
def test_replicated_ensemble_scores_match_independent_js_steps(tmp_path):
    obs = synthetic()[:3]
    external = np.array([[33, 12], [49, 27], [91, 65]])
    folds = [study.fit(obs, i) for i in range(len(obs))]
    population = study.fit(obs)
    report = study.results(obs, external, folds, population)
    # Emulate the population export so the validator stays independent of
    # any individual measurements or training workbook.
    asset = tmp_path / "population.cjs"
    asset.write_text(study.web(study.data.rounded(report)))
    rows, scores, external_indices = verify.compare(
        obs, external, folds, population, asset
    )
    verify.check_scores(obs, external, rows, scores, external_indices, report)


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
def test_drink_prompt_and_replay_reject_ambiguous_inputs_and_retain_past_only():
    subprocess.run(
        [
            "node",
            "-e",
            """
            const assert=require('node:assert/strict')
            for (const k of ['dynamics','prompt','transit','glucose_update','update_data','update_replay','transit_compare'])
              require('./hwm_'+k+'.js')
            const {UpdateReplay:R,TransitCompare:C,ScenarioPrompt:P}=globalThis.HWMStudio
            const ko=P.parse('혈당 관측 갱신 0분 92.4, 66분 117, 21분 147.9')
            assert.deepEqual(ko.panel.readings,[[66,24.6],[21,55.5]])
            assert.deepEqual(ko.events,[])
            assert(ko.keep)
            assert.deepEqual(P.parse('glucose forecast update baseline 92.4, 66 min 117, 21 min 147.9').panel,ko.panel)
            assert.deepEqual(P.parse('30분 혈당으로 갱신').panel.readings,[[30,60]])
            for(const bad of [
              '27분 110, 41분 160','0분 100','0분 100, 0분 98, 25분 112',
              '0분 100, 120분 148','0분 100, 32분 8 mmol/L',
              '0분 91, 10분 112, 10분 118','0분 110, 33분 115 그리고 물 한 잔',
              '0분 100, 30분 370','0분 100, 30분 112.35','0분 95, 30분 113, 45분 -20'
            ]){
              const p=P.parse('혈당 관측 갱신 '+bad)
              assert(!p.ok && p.events.length===0)
            }
            const input=C.manual(47,130,35,112)
            for(const m of ['joint','glucose'])for(const scale of [7.5,15,30]){
              const prepare=obs=>R.prepare(input,m,scale,obs)
              const seq=prepare(ko.panel.readings)
              assert.deepEqual(seq.sorted,[[21,55.5],[66,24.6]])
              const mid=R.replay(seq,50)
              assert.deepEqual(mid,R.replay(prepare([[21,55.5]]),50))
              assert.deepEqual(mid,R.replay(prepare([[21,55.5],[52,-60],[67,200]]),51))
              const end=R.replay(seq,120)
              assert.deepEqual(end.issued.slice(0,2),mid.issued)
              assert.deepEqual(R.replay(seq,20).past,[])
              assert.deepEqual(R.replay(seq,66).past,seq.sorted)
              for(const bad of [[[1.5,3]],[[30,NaN]],[[5,201]],[[4,-61]],[[4,2],[4,3]],[[120,22]]])
                  assert.throws(()=>prepare(bad))
              assert.throws(()=>R.replay(seq,-1))
            }
            assert.throws(()=>R.prepare(input,'joint',0,[]))
            assert.throws(()=>R.prepare(input,'bad',15,[]))
          """,
        ],
        check=True,
        capture_output=True,
        text=True,
        cwd=study.ASSET.parent,
        timeout=15,
    )
