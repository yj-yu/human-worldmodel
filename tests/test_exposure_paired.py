"""Check paired browser summaries, mass conservation and the observation firewall."""

import json
import shutil
import subprocess

import numpy as np
import pytest

from tools.evidence import exposure_paired as d


def test_published_profiles_and_display_precision():
    data = json.loads(d.ASSET.read_text().split(" = ", 1)[1].rstrip(";\n"))
    assert d.render(data) == d.ASSET.read_text()
    assert data["scale"] == d.w.SCALE
    assert data["clock"] == list(d.CLOCK)
    assert data["fields"] == list(d.w.NAMES)
    diag = json.loads(d.OUT.read_text())
    studies = d.m.inputs()
    assert len(diag) == 8 and len(data["pairs"]) == 4
    paired = json.loads(d.m.b.OUT.read_text())["contrasts"]
    for ref, key in d.PAIRS.items():
        pair = data["pairs"][key]
        assert pair["ref"] == ref and pair["trial"] == paired[ref]["trial"]
        for arm, k in [("alone", ref + "0"), ("together", ref)]:
            record = pair[arm]
            want = studies[k]
            assert all(record[a] == want[a] for a in ("study", "mg", "meal", "n"))
            assert record["through"] == paired[ref]["hours"][-1]
            assert dict(record["plasma"]) == {
                h: round(y, 9)
                for h, y in (want["early"] | want["later"]).items()
                if h <= record["through"]
            }
            assert list(record["models"]) == list(d.MODES)
            for mode, sim in record["models"].items():
                z = np.asarray(sim["trajectory"]) / d.w.SCALE
                assert z.shape == (d.CLOCK.index(record["through"]) + 1, len(d.w.NAMES))
                assert z.min() >= 0 and np.isfinite(z).all()
                assert abs(z[:, :-4].sum(axis=1) - record["mg"]).max() < 1e-6
                q = diag[k][mode]
                assert q["moment"] < 1e-8 and q["mass"] < 1e-8
                assert q["parent"] < 1e-8 and q["plasma"] < 1e-8
                assert q["effective"] > 960
                assert q["displacement"]["vein"] < 0.0005
                assert q["displacement"]["urine"] < 0.00007


def test_balance_cannot_force_unsupported_moments():
    mat = np.arange(1, 10, dtype=float)[:, None]
    target = np.array([7.25])
    vector, err = d.balanced(mat, target)
    assert vector.min() == 0 and vector.sum() == pytest.approx(1)
    assert vector @ mat == pytest.approx(target)
    assert err < 1e-7
    with pytest.raises(ArithmeticError):
        d.balanced(mat, np.array([27.0]))
    with pytest.raises(ValueError):
        d.balanced(mat, np.zeros(1))
    with pytest.raises(ValueError):
        d.compress(None, None, 63, 0.5)
    with pytest.raises(ValueError):
        d.compress(None, None, 100, 1.0)


def test_excluded_measurements_cannot_enter_the_replay():
    pytest.importorskip("scipy")
    v = d.m.inputs()["gem"]
    paths = list(d.e.paths("fed", d.e.nodes(19001, 5)))
    bank = d.m.expand(paths)
    core = [p for _, p, _ in paths]
    key = "wide_last"

    def run(group):
        return d.replay(group, bank, core, key, (0, *d.HOURS), n=1024)[0]

    initial = run(v)
    edited = {**v, "early": {**v["early"], 12: 555.0}, "later": {36: 501.0, 47: 403.0}}
    np.testing.assert_array_equal(run(edited), initial)
    edited["early"][23] *= 0.8
    assert abs(run(edited) - initial).max() > 0.0001
    np.testing.assert_allclose(initial[:, :-4].sum(axis=1), v["mg"])
    with pytest.raises(ValueError):
        d.replay(v, bank, core, "hold_both", d.HOURS)


def test_all_browser_pairs_match_frozen_late_ratios_and_the_dose_every_minute():
    if not (node := shutil.which("node")):
        pytest.skip("Requires Node for browser calculations")
    body = r"""
const assert=require('node:assert/strict');
for (const k of ['data','flow','routes_data','paired_data','routes','paired'])
    require('./hwm_exposure_'+k+'.js');
const S=globalThis.HWMStudio,P=S.ExposurePaired,D=S.ExposurePairedData;
const close=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<=t,a+' vs '+b);
const scores={};
for(const [key,v] of Object.entries(D.pairs)){
    scores[v.ref]={};
    for(const mode of P.modes){
        const m=P.create(key,mode);
        const H=m.through, ref=m.held;
        assert.equal(m.at(0).ratio,null);
        assert.equal(m.draw(0),undefined);
        assert.ok(m.at(m.minHour).ratio>0);
        assert.throws(()=>m.at(H+1),RangeError);
        assert.equal(m.cutoff,m.panel.at(-1));
        assert.equal(ref,m.draw(m.cutoff).ratio);
        assert.deepEqual(m.points.filter(p=>p.role==='input').map(p=>p.h),m.panel);
        assert.deepEqual(m.late.map(p=>p.h),[36,H]);
        const rows=P.exportCsv(m).trim().split('\n').map(s=>s.split(','));
        assert.equal(rows.length,m.points.length+1);
        for(const [i,p]of m.points.entries()){
            const row=rows[i+1];
            assert.equal(row.length,rows[0].length);
            assert.equal(row[5],m.panel.join('+'));
            assert.equal(+row[6],p.h);
            assert.equal(row[7],p.role);
            assert.equal(+row[8],Number(p.h>24));
            assert.equal(row.at(-1),'CC BY-SA 4.0');
            close(p.y/p.x,p.ratio);close(p.fit.ratio-p.ratio,p.residual);
            close(+row[14],p.fit.ratio,1e-7);
            close(+row[15],p.residual,1e-7);
        }
        let last={alone:{},together:{}};
        for(let i=0;i<=60*H;i++){
            const c=m.at(i/60);
            for (const name of ['alone','together']){
                const r=c[name], amounts=Object.values(r.mass);
                assert.ok([...amounts,...r.flows].every(x=>Number.isFinite(x)&&x>=0));
                close(amounts.reduce((a,b)=>a+b),v[name].mg);
                close(r.sample.plasma*.138,r.sample.free);
                for(const k of S.ExposureFlow.sinks)
                    assert.ok(r.mass[k]+1e-12>=(last[name][k]||0));
                last[name]=r.mass;
            }
        }
        assert.ok(m.late.every(p=>p.role==='future'&&Math.abs(p.residual)<=Math.abs(m.worst.residual)));
        scores[v.ref][mode]=[m.factor,m.persistence,m.late.map(p=>[p.h,p.ratio,p.fit.ratio,p.fit.x,p.fit.y])];
    }
}
assert.throws(()=>P.create('warfarin'),RangeError);
assert.throws(()=>P.create('gemfibrozil','wrong'),RangeError);
assert.throws(()=>S.ExposureRoutes.paired('probenecid','bad',P.modes[0]),RangeError);
console.log(JSON.stringify(scores));
"""
    scores = json.loads(
        subprocess.check_output([node, "-e", body], cwd=d.ASSET.parent, text=True)
    )
    archive = json.loads(d.e.OUT.read_text())["pooled"]
    pairs = archive["contrasts"]["pairs"]
    assert set(scores) == set(pairs)
    for k, res in scores.items():
        assert set(res) == set(d.MODES)
        y = pairs[k]
        for mode, (factor, baseline, table) in res.items():
            assert factor == pytest.approx(np.exp(y["malr"][mode]), abs=3e-5)
            if mode in ("wide_last", "wide_both"):
                assert baseline == pytest.approx(
                    np.exp(y["malr"]["hold_both"]), abs=1e-9
                )
            for j, (hour, obs, pred, x, z) in enumerate(table):
                assert hour == y["hours"][j]
                assert obs == pytest.approx(y["observed"][j], abs=1e-10)
                assert pred == pytest.approx(y["estimates"][mode][j], abs=3e-5)
                for ref, value in [(k + "0", x), (k, z)]:
                    ref_est = archive["groups"][ref]["fit"][mode]["later"][
                        str(float(hour))
                    ]
                    assert value == pytest.approx(ref_est, abs=2.2e-5)


def test_minute_propagation_is_independent_of_spline():
    from tools.evidence import exposure_clock as c

    rows = json.loads(c.OUT.read_text())
    assert len(rows) == 20
    assert sum(x["minutes"] for x in rows.values()) * 2 == 114640
    for pair in rows.values():
        assert pair["ratio"]["max"] < 0.00027
        for arm in ("alone", "together"):
            assert list(pair[arm]) == list(c.FIELDS)
            assert pair[arm]["plasma"]["max"] < 0.011
            assert pair[arm]["urine"]["max"] < 0.000034
    with pytest.raises(ValueError):
        c.browser("fake", "wide_last")
    pytest.importorskip("scipy")
    paths = [v for _, v, _ in d.e.r.prior("fed", order=1)]
    weights = np.array([0.25, 0.75])
    z = c.minutes(paths, weights, 25, 2)
    expected = d.simulate(paths, weights, 25, (0.0, 0.5, 1.0, 2.0))
    np.testing.assert_allclose(z[[0, 30, 60, 120], :-1], expected, atol=1e-8)
    actual = np.stack((z, z), axis=1)
    other = actual.copy()
    other[30, 1, -1] *= 1.1
    q = c.differences(other, actual, 0.3)
    assert q["ratio"]["minute"] == 30
    assert q["ratio"]["max"] == pytest.approx(0.1)
    assert q["together"]["plasma"]["max"] == pytest.approx(0.1 * z[30, -1])
    assert q["alone"]["vein"]["max"] == 0
