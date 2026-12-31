"""In-memory browser parity, strict masking, and illustrative path constraints."""

import shutil

import pytest

from tools.evidence import load_forecast_assets as assets
from tools.evidence import load_forecast_browser as browser

js = pytest.mark.skipif(not shutil.which("node"), reason="Needs Node.js")


def test_aggregate_and_frozen_asset_current():
    assert assets.TARGET.read_text() == assets.render()
    assert len(assets.render()) < 36000


@js
def test_six_network_and_linear_forecasts_all_conditioning_sets():
    browser.synthetic()


@js
def test_unchanged_endpoint_and_observations_and_transport():
    browser.node(r"""
     const eq=require('node:assert/strict');
     const near=(a,b)=>eq.ok(Math.abs(a-b)<1e-7);
     const v={fasting:90,age:35,bmi:25};
     const g=M.forecast(v,{60:210});
     const h=M.forecast({...v,a1c:6.4},{60:210});
     eq.deepEqual(h.point,g.point);
     eq.ok(!g.nets.a1c_net && h.nets.a1c_net.mid>0);
     near(g.prior,87.99423826896175);
     near(g.point[3],167.3242743376547);
     eq.equal(g.midpoint,150);
     eq.equal(g.point[1],210);
     eq.equal(g.lo[1],210);
     eq.equal(g.hi[1],210);
     eq.deepEqual(g.hidden,[30,90,120]);
     const original=JSON.stringify(g);
     const run=M.simulate(g);
     const r=M.compare(g,100);
     near(r.error,67.3242743376547);
     eq.equal(r.within,false);
     eq.equal(M.compare(g,190).within,true);
     near(C.at(run,60).stock.mg,7.325610284721202);
     near(run.active.collected,53.71241847441818);
     for(const delay of [0,5,15])for(const amount of [-2,0,1,2]){
       const q=M.simulate(g,{pivot:90,amount,renal:{delay}});
       eq.equal(q.values[3],g.point[3]);
       eq.equal(q.values[1],210);
       eq.ok(q.active.balance<1e-7);
       for(let j=0;j<=120;j++){
         const p=C.at(q,j);
         near(p.stock.mg+p.moving.mg,delay*q.initial+q.formedPrefix[j]);
         near(p.filtered,p.returned+p.rate);
         near(p.stock.ml,j*.8);
       }
     }
     near(M.simulate(g,{pivot:90,amount:-2}).active.collected,28.129237369740405);
     near(M.simulate(g,{pivot:90,amount:2}).active.collected,288.08418157675123);
     eq.equal(JSON.stringify(g),original);
     const csv=M.csv(run,100).trim().split('\r\n').map(r=>r.split(','));
     eq.equal(csv.length,122);
     eq.ok(csv.every(row=>row.length===csv[0].length));
     eq.equal(csv[61][4],'210');
     eq.equal(csv[121][4],'');
     eq.equal(csv[121][5],'100');
     eq.equal(csv[2][7],'');
     eq.equal(csv[1][23],'');
     near(+csv[121][6],g.point[3]);
     eq.ok(!M.csv(run).match(/undefined|NaN|Infinity|[<>]/));
     for(const bad of [0,-1,120,60,40])eq.throws(()=>M.alternate(g,bad,1));
     for(const bad of [{120:3},{45:100},{30:150,60:NaN},{60:410},{60:'150'},[110,20]]){
       eq.throws(()=>M.forecast(v,bad));
     }
     for(const bad of [{age:19},{age:80},{fasting:39},{bmi:100},{a1c:null},{endpoint:125}]){
       eq.throws(()=>M.forecast({...v,...bad}));
     }
     eq.throws(()=>M.simulate(g,{renal:{initial:40}}));
     eq.throws(()=>M.simulate(g,{renal:{delay:2.25}}));
     eq.throws(()=>M.simulate(g,{pivot:90,amount:NaN}));
     eq.throws(()=>M.compare(g,null));
     eq.throws(()=>M.forecast(v,{},'__proto__'));
    """)


@js
def test_free_text_scope_and_no_leakage():
    browser.node(r"""
     const eq=require('node:assert/strict');
     eq.equal(M.request('75 g 혈당 90 210 100'),null);
     eq.equal(M.request('초코파이 한 상자'),null);
     eq.deepEqual(M.request('부하 예측'),{tab:4});
     eq.deepEqual(M.request('OGTT forecast study'),{tab:4,page:'accuracy'});
     const a=M.request('부하 예측 90 35 25 60분 210 120분 100');
     const b=M.request('OGTT forecast 90, 35, 25 120 min = 100 60m 210');
     eq.deepEqual(a,b);
     eq.deepEqual(a.test,{input:{fasting:90,age:35,bmi:25},readings:{60:210},endpoint:100});
     eq.deepEqual(M.request('75g 부하 예측 105 39.8 26.4 5.7 30분 144 90분 123').test.readings,{30:144,90:123});
     eq.equal(M.request('혈당 부하 예측 90 40 26 6.0').test.input.a1c,6);
     eq.deepEqual(M.body({mass:72,height:170,age:40,glucose:90}),{age:40,fasting:90,bmi:24.91});
     for(const s of ['90 18 25','96 40 28 12','95 40 26 45분 187','90 35 25 90m','100 45 26 60m 123 60m 145','112 40 23 120m 122 120m 123','90 30 26 60m 456','100 45 26 <img>'])eq.ok(M.request('부하 예측 '+s).invalid);
    """)
