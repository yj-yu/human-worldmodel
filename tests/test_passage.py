"""Stochastic sensor dynamics, split schedules and guarded app assets."""

from __future__ import annotations

import json
from dataclasses import replace

import pytest

from tools.evidence import passage_assets as export

np = pytest.importorskip("numpy")
from human_worldmodel.learning import _passage as core
from human_worldmodel.learning.passage import MealWorld, Portion


def world(memory="full"):
    return MealWorld([100] * 24, 480, [Portion(0, 40, 80, 15, 12)], memory=memory)


def test_assets_follow_the_locked_fit_and_current_results():
    assert export.WEIGHTS.read_text(encoding="utf-8") == export.render()
    assert export.DEST.read_text(encoding="utf-8") == export.browser()
    result = export.read("passage_results")
    for site, count in [("brno", 783), ("duke", 171)]:
        v = result[site]["rise20"]
        assert v["starts"] == count
        assert v["models"]["independent"]["score"] > v["models"]["full"]["score"]
        assert (
            abs(
                v["full_minus"]["adjacent"]["delta"]
                - v["numerics"]["long_minus_adjacent_sobol"]["delta"]
            )
            < 0.0004
        )
        later = result[site]["after15"]
        assert later["starts"] < count and later["full_minus"]["last"]["delta"] < 0


def test_the_same_marginals_do_not_determine_first_visits():
    k = np.array(json.loads(export.render())["second"])
    a = core.factor(k, "adjacent")
    b = core.factor(k)
    assert np.array_equal(a, np.tril(a)) and np.array_equal(b, np.tril(b))
    np.testing.assert_allclose(b @ b.T, k, rtol=0, atol=2e-12)
    for lag in (0, 1):
        np.testing.assert_allclose(
            np.diag(a @ a.T, lag), np.diag(k, lag), atol=2e-12, rtol=0
        )
    assert np.max(abs(a @ a.T - k)) > 1
    p, q, r = [world(v).forecast() for v in ("full", "adjacent", "independent")]
    assert p.expected == q.expected == r.expected
    np.testing.assert_allclose([p.sd, q.sd], [r.sd] * 2, rtol=0, atol=1e-12)
    assert p.none != q.none and q.none != r.none
    for v in [p, q, r]:
        assert sum(v.first) + v.none == pytest.approx(1)
        assert all(x >= 0 for x in v.first)
        assert np.max(np.diff(v.by)) > 0
    high = world().forecast(10000)
    assert high.none == 1 and not any(high.first)


def test_sequential_observations_are_immutable_and_keep_earlier_visits():
    h = [100.0] * 24
    p = [Portion(0, 15, 40)]
    first = MealWorld(h, 480, p)
    h[-1] = 300
    p.pop()
    assert first.history[-1] == 100 and len(first.plan) == 1
    receipt = first.forecast()
    s = first.observe(5, 118)
    assert s.forecast().by[0] == 0
    original = s.forecast()
    done = s.observe(10, 120).observe(15, 100)
    assert done.forecast().by == (0.0,) + (1.0,) * 11
    assert done.forecast().first[1] == 1 and done.forecast().none == 0
    assert original == s.forecast() and receipt == first.forecast()
    for t in range(20, 61, 5):
        done = done.observe(t, 100)
    assert done.forecast().expected == ()
    assert done.forecast(21).none == 1 and done.rollout([]).generated == ()
    for k, v in [(5, 110), (15, 110), (10, 3999), (10, True), (10, np.nan)]:
        with pytest.raises(ValueError):
            s.observe(k, v)
    with pytest.raises(ValueError):
        done.observe(65, 101)


def test_history_updates_recover_true_conditional_moments():
    for memory in ("adjacent", "full", "independent"):
        initial = world(memory)
        a = initial.observe(5, 92).observe(10, 99).observe(15, 110).forecast()
        b = initial.observe(5, 115).observe(10, 116).observe(15, 110).forecast()
        if memory == "full":
            assert (
                max(abs(x - y) for x, y in zip(a.expected, b.expected, strict=True)) > 1
            )
        else:
            np.testing.assert_allclose(a.expected, b.expected, atol=1e-12, rtol=0)
        l = core.factor(export.weights()["second"], memory)
        k = l @ l.T
        regression = k[3:, :3] @ np.linalg.inv(k[:3, :3])
        mu = initial.forecast().expected
        expected = mu[3:] + regression @ (np.array(a.observed) - mu[:3])
        variance = np.diag(k[3:, 3:] - regression @ k[:3, 3:])
        np.testing.assert_allclose(a.expected, expected, rtol=0, atol=2e-12)
        np.testing.assert_allclose(np.square(a.sd), variance, rtol=0, atol=3e-12)


def test_innovations_and_reactions_share_only_the_exposed_prefix():
    w = world()

    # The same rule can produce several reaction times, or no reaction.
    def stop(s):
        if s.generated[-1] - s.baseline >= 10 and s.minute < s.plan[0].minutes:
            return [Portion(0, s.minute, *s.delivered)]
        return None

    for noise, expected in [(0, (20,)), (0.4, (10,)), (-0.4, ())]:
        z = [noise] * 12
        p = w.rollout(z, stop)
        q = w.rollout(z)
        assert p.changed == expected and q.plan == w.plan
        assert p.observed == w.observed == ()
        until = p.changed[0] // 5 if expected else 12
        assert p.generated[:until] == q.generated[:until]
        if expected:
            assert p.plan[0].carbs == 2 * p.changed[0]
            assert p.generated[-1] != q.generated[-1]
        replay = w.fork(p.plan).rollout(z)
        np.testing.assert_allclose(p.generated, replay.generated, rtol=0, atol=1e-10)
        later = w.rollout(z[:until] + [3] * (12 - until), stop)
        assert (
            later.changed == p.changed
            and later.generated[:until] == p.generated[:until]
        )
    measured = w.observe(5, 108)
    p = measured.rollout([0] * 11)
    assert p.observed == (108,) and p.generated == measured.forecast().expected
    with pytest.raises(ValueError):
        measured.rollout([0] * 12)
    with pytest.raises(ValueError):
        w.rollout([0] * 12, lambda _: [])


def test_equal_rate_split_and_reject_a_mid_bin_rewrite():
    w = world().observe(5, 101).observe(10, 103)
    half = Portion(0, 10, 20, 3.75, 3)
    partial = w.fork([half])
    assert partial.forecast() != w.forecast()
    equal_rate = [replace(half, at=t) for t in (0, 10, 20, 30)]
    again = w.fork(equal_rate)
    np.testing.assert_allclose(
        again.forecast().expected, w.forecast().expected, atol=1e-10, rtol=0
    )
    assert again.forecast().by == w.forecast().by
    # Same grams by minute 5 and 10, different schedule inside the first bin.
    with pytest.raises(ValueError, match="past"):
        w.fork([Portion(0, 2, 10, 1.875, 1.5), Portion(5, 5, 10, 1.875, 1.5)])


def test_history_and_unsupported_schedules_fail_closed():
    for h in ([None] * 24, [100] * 23, [100] * 23 + [None], [400.1] * 24, [True] * 24):
        with pytest.raises(ValueError):
            MealWorld(h, 0, [])
    h = world().history
    for plan in ([Portion(0, 15, 151)], [Portion(0, 10, 10, 50)] * 2, [None]):
        with pytest.raises(ValueError):
            MealWorld(h, 0, plan)
    for args in [(0, 0, 20), (-1, 15, 5), (0, 10, -1), (0, 15, float("nan"))]:
        with pytest.raises(ValueError):
            Portion(*args)
    for bad in [0, -1, np.nan, np.inf, True]:
        with pytest.raises(ValueError):
            world().forecast(bad)
    with pytest.raises(ValueError):
        world("unknown")


def test_javascript_paths_match_including_conditioning_and_no_visit():
    import shutil
    import subprocess

    if shutil.which("node") is None:
        pytest.skip("Node is optional")
    checks = []
    for memory in ("full", "independent", "adjacent"):
        w = world(memory)
        for before in (
            (),
            (105, 102, 111),
            (130, 113),
            (100,) * 12,
            (None,),
            (119, None, 119),
            (None, None, 102),
            (120, None, 111, None),
            (None, 108, None, 113, None, 118) * 2,
            (None,) * 12,
        ):
            updated = replace(w, observed=before)
            f = updated.forecast(20)
            index = 999
            draw = updated.rollout(
                core.normals()[index, : len(updated.innovation_minutes)]
            )
            checks.append(
                [
                    ["?" if x is None else x for x in before],
                    memory,
                    [*f.first, *f.by, f.none],
                    index,
                    draw.values,
                    f.already,
                    f.if_no_visit,
                ]
            )
    program = """
    'use strict';
    globalThis.HWMStudio={};
    for(const k of ['intake_data','intake_model','passage_data','passage','passage_plot','passage_view']){
        require('./hwm_'+k);
    }
    const assert=require('node:assert/strict');
    const {Passage:p, PassageView:view}=HWMStudio;
    const same=(xs,ys)=> {
      assert.equal(xs.length,ys.length);
      assert.ok(xs.every((v,i)=>Math.abs(v-ys[i])<1e-9))
    };
    for (const [prefix,memory,probs,index,draw,already,survivors] of JSON.parse(require('node:fs').readFileSync(0,'utf8'))){
        const sim=p.compute(Array(24).fill(100),480,[{at:0,minutes:40,grams:[80,15,12]}],prefix,memory);
        const v=sim.visit();
        same([...v.first,...v.by,v.none],probs);
        same(sim.path(index).slice(1),draw);
        same([v.already],[already]);
        if(survivors===null)assert.equal(v.ifNoVisit,null);
        else same(v.ifNoVisit,survivors);
        for(let j=0;j<prefix.length;j++){
          assert.equal(sim.sd[j+1]>0,prefix[j]==='?');
        }
        assert.throws(()=>sim.path(-1),RangeError);
        assert.throws(()=>sim.path(4096),RangeError);
        assert.throws(()=>sim.visit(0),RangeError);
        assert.throws(()=>sim.visit(NaN),RangeError);
    }
    const h=Array(13).fill(110);
    assert.throws(()=>p.paths(h,[null]),RangeError);
    assert.throws(()=>p.paths(h,[undefined]),RangeError);
    assert.throws(()=>p.paths(h,[NaN]),RangeError);
    assert.throws(()=>p.paths(h,Array(2)),RangeError);
    const gap=p.paths(h,['?',112]);
    assert.ok(gap.sd[1]>0);
    assert.equal(gap.sd[2],0);
    same(p.paths(h,Array(12).fill('?')).visit().by,p.paths(h).visit().by);
    assert.throws(()=>p.paths(h,[123,402]),RangeError);
    assert.throws(()=>p.paths(h,[],'bogus'),RangeError);
    assert.throws(()=>p.compute(Array(24).fill(100),480,[{at:0,minutes:20,grams:[300,84,24]}]),RangeError);
    assert.deepEqual(view.readings(' 99.1, 102; 96 100 '),[99.1,102,96,100]);
    assert.deepEqual(view.readings('99, ?, 110'),[99,'?',110]);
    assert.deepEqual(view.extract('eat 80g carbs, CGM readings: 99 ? 110'),
          {text:'eat 80g carbs',prefix:[99,'?',110]});
    assert.deepEqual(view.extract('센서값 119 118 119'),{text:'',prefix:[119,118,119]});
    assert.throws(()=>view.extract('센서값 99,,110'),RangeError);
    assert.deepEqual(view.extract('초코파이 1개'),{text:'초코파이 1개'});
    for(const text of ['','88 - 92','90,,99','40.0 401','102,','two','90 mg/dL','88 '.repeat(13)]){
        assert.throws(()=>view.readings(text),RangeError);
    }
    """
    subprocess.run(
        ["node", "-e", program],
        cwd=export.DEST.parent,
        input=json.dumps(checks),
        text=True,
        check=True,
        timeout=15,
    )
