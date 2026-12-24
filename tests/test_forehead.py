"""Forehead fluid transport and a two-point literature comparison. No network."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from tools.evidence import forehead

ASSETS = Path(__file__).resolve().parents[1] / "src/human_worldmodel/studio3d/assets"


def script(code):
    if not shutil.which("node"):
        pytest.skip("Node checks the browser solver")
    return subprocess.check_output(
        [
            "node",
            "-e",
            """
            const assert=require('node:assert/strict')
for(const n of 'food_data foods dynamics session home_map home_sun home_outdoor home_day home_air home_particles home_air_goal home_hob garment_data home_garment home_forehead'.split(' '))require('./hwm_'+n);
const {HomeDay:H, HomeForehead:F, HomeGarment:G, Dynamics:D, HomeMap:M}=HWMStudio;
            const near=(a,b,tol=1e-9)=>assert(Math.abs(a-b)<tol,[a,b]);
            """
            + code,
        ],
        cwd=ASSETS,
        text=True,
        timeout=25,
    )


def test_baker_digitisation_and_candidate_ratios(tmp_path):
    bad = tmp_path / "other.jpg"
    bad.write_bytes(b"wrong")
    with pytest.raises(ValueError):
        forehead.pixels(bad)
    data = forehead.evaluate()
    assert data["observed"] == pytest.approx([4.57219, 5.91979], abs=1e-5)
    assert data["mae_change"] == pytest.approx(-2.6743538)
    for key, n in (("pixels", 25), ("pixels_and_anchors", 625)):
        check = data[key]
        assert check["supported"] and check["cases"] == n
        assert max(check["largest_change"]) < 0
        assert all(lo > forehead.RATIOS["F"] for lo, _ in check["observations"])
    for estimate in data["scores"].values():
        assert all(x < 0 for x in estimate["errors"])


def test_browser_uses_fixed_values():
    ratios = json.loads(script("console.log(JSON.stringify(F.regions))"))
    for model, code in (("site", "F"), ("even", "U"), ("head", "H")):
        assert ratios[model]["active"] == pytest.approx(forehead.RATIOS[code])
    assert ratios["site"]["rest"] == pytest.approx(2.677974)


def test_closed_form_against_partition_and_separate_numerical_solution():
    script("""
    const k=F.integrate;
    for(const t of [0,.05,.2,1,3,7,100])
    for(const L of [0,1e-9,.1,1,5,20,50,100,500])
    for(const q of [0,.001,.12,1,2,3,10,20,200,500])
    for(const d of [0,2.5,3,3.01,23,59.99,60]){
      const r=k(d,q,L,t),a=k(d,q,L,t*.37),b=k(a.depth,q,L,t*.63);
      near(r.depth,b.depth);
      near(r.runoff,a.runoff+b.runoff);
      near(r.evaporated,a.evaporated+b.evaporated);
      near(r.depth+r.runoff+r.evaporated,d+t*q);
      assert(r.evaporated>=0&&r.runoff>=0&&r.depth>=0&&r.depth<=60);
      assert(r.evaporated<=t*L+1e-10);
    }
    assert.deepEqual(k(58,10,0),{depth:60,evaporated:0,runoff:8});
    near(k(60,26,12).runoff,14);
    for(const args of [[0,-1,2],[61,0,0],[1,NaN,0],[2,0,-1],[0,0,3,-1]]){
      assert.throws(()=>k(...args),RangeError);
    }
    // Independent forward integration, including both crossings and spills.
    const N=50000;
    for(const L of [0,2,15,57])for(const q of [0,2,7,40,137])for(const start of [0,3,3.4,55,60]){
      let x=start,evap=0,spill=0;
      for(let i=0;i<N;i++){
        const e=L*(x<=3?x/20:.15+.85*(x-3)/57);
        x+=(q-e)/N;
        evap+=e/N;
        spill+=Math.max(0,x-60);
        x=Math.min(x,60);
      }
      const result=k(start,q,L);
      near(x,result.depth,.001); near(evap,result.evaporated,.001); near(spill,result.runoff,.001);
    }
    """)


def test_forehead_water_is_in_the_remainder_for_both_fabrics():
    script("""
    const alt=H.initial({person:{mass:160,height:220},at:60,events:[
      D.makeEvent('ergometer',10,{amount:120,duration:32})]});
    assert(alt.run.data.sweat[60]>0);
    near(F.read(alt).input,0);
    assert.equal(F.read(alt,'site',59),null);
    assert.equal(F.read(alt,'toString'),null);
    for(const thermalSweat of [false,true])for(const [mass,height] of [[40,130],[160,220],[72,170]]){
      const base=H.initial({person:{thermalSweat,mass,height}});
      const hot=H.climate(base,36,100,4);
      near(D.bareVaporTransport(34,hot),0);
      const active=H.use(hot,M.stations.bike[0],'bike',{kind:'ergometer',amount:180,duration:90});
      const still=H.wait(H.climate(active,20,20,.1),3);
      const fast=H.wait(H.climate(active,20,20,4),3);
      const stopped=H.wait(H.climate(fast,20,20,4),100);
      const before=JSON.stringify(stopped);
      assert(F.read(active).runoff>0);
      near(F.read(active).evaporated,0);
      assert(F.read(still).depth>F.read(fast).depth);
      for(const model of Object.keys(F.regions))for(const cloth of Object.keys(G.fabrics)){
        for(let t=stopped.at;t>=0;t--){
          const {face:f,shirt:g,other}=F.balance(stopped,model,cloth,t);
          near(f.input,f.evaporated+f.retained+f.runoff);
          near(stopped.run.data.sweat[t],g.input);
          near(g.input,g.retained+g.evaporated+g.overflow+f.input+other);
          assert(f.input<=g.outside+1e-10);
          assert(other>=0&&f.loss>=0&&f.drained>=0&&f.added>=0);
          assert(f.retained<=f.area*F.depthLimit);
          near(f.area,0.0025*.007184*height**.725*mass**.425);
          if(t<=active.at)assert.deepEqual(f,F.read(active,model,t));
          if(t>0){
            const prev=F.read(stopped,model,t-1);
            near(prev.retained+f.added,f.retained+f.loss+f.drained);
          }
        }
      }
      assert.equal(JSON.stringify(stopped),before);
      const earlier={...stopped,at:active.at};
      assert.deepEqual(F.read(earlier),F.read(active));
      assert.equal(F.read(earlier,'site',earlier.at+1),null);
      assert.deepEqual(F.read(H.climate(active,22,50,2)),F.read(active));
    }
    """)


def test_controlled_recovery_keeps_the_original_day_and_exports_both_branches():
    script("""
    (async()=>{
      for(const thermalSweat of [false,true]){
        const base=H.wait(H.initial({person:{thermalSweat},start:1420}),15);
        const before=JSON.stringify(base);
        const args={watts:100,work:12,rest:20,air:3};
        const pair=F.pair(base,args);
        const {room,fan,begin,split}=pair;
        assert.equal(split,27); assert.equal(begin,15);
        for(let t=begin;t<=split;t++){
          assert.deepEqual(F.read(room,'site',t),F.read(fan,'site',t));
          near(room.run.data.sweat[t],fan.run.data.sweat[t]);
        }
        assert(F.read(room,'site',split+3).retained>F.read(fan,'site',split+3).retained);
        const same=F.pair(base,{...args,air:base.air});
        assert.deepEqual(F.read(same.room),F.read(same.fan));
        const quiet=F.pair(base,{...args,work:0});
        assert.equal(quiet.begin,quiet.split);
        near(F.read(quiet.fan).retained,0);
        assert.throws(()=>F.pair(base,{...args,rest:0}),RangeError);
        assert.throws(()=>F.pair(base,{...args,air:7}),RangeError);
        assert.throws(()=>F.pair(base,{...args,humidity:NaN}),RangeError);
        const rows=(await F.csv(base,'site','cotton',pair).text()).trimEnd()
          .split('\\r\\n').map(r=>r.split(','));
        const headings=rows.shift();
        assert.equal(rows.length,66);
        for(const [i,r] of rows.entries()){
          assert.equal(r.length,headings.length);
          const k=i%33, end=begin+k, expected=i<33?'room':'fan';
          assert.equal(r[0],expected);
          assert.equal(+r[1],end);
          assert.equal(+r[2],(base.start+end)%1440);
          assert.equal(r[3],'site');
          if(!k){ assert.equal(r[18],''); assert.equal(r[8],''); }
          else near(+r[8],end<=split||i<33?base.air:args.air);
          near(+r[10],+r[11]+ +r[12]+ +r[13],3e-8);
          near(+r[13],+r[14]+ +r[15]+ +r[16],3e-8);
          near(+r[14],F.read(pair[expected],'site',end).retained,1e-8);
        }
        const history=await F.csv(room,'head','polyester').text();
        assert.equal(history.trim().split('\\r\\n').length,room.at+2);
        assert.equal(JSON.stringify(base),before);
      }
    })().catch(e=>{console.error(e);process.exitCode=1});
    """)


def test_explicit_commands_do_not_consume_day_plans_or_unbounded_inputs():
    script("""
    require('./hwm_home_forehead_view');
    const parse=HWMStudio.HomeForeheadView.request;
    assert.deepEqual(parse('이마에 땀이 얼마나 남았어?'),{compare:false});
    assert.deepEqual(parse('show my forehead sweat'),{compare:false});
    const expected={compare:true,watts:100,work:15,rest:20,air:2.8,humidity:75,temperature:31};
    assert.deepEqual(parse('이마 땀 비교, 31도, 75%, 자전거 100W 15분 타고 20분 쉬기 2.8 m/s'),expected);
    assert.deepEqual(parse('compare forehead sweat 31°C 75% bike at 100 W for 15 min then rest 20 min at 2.8m/s'),expected);
    for(const suffix of ['2m/s 3m/s','50W 51W','-0.2m/s','14분 15분 16분','18도','2.51m/s','150%','2분 0분','2분 10분 물 마시기']){
      assert.throws(()=>parse('이마 땀 비교 '+suffix),RangeError);
    }
    assert.equal(parse('실내 자전거 100W 20분 타고 30분 쉬기'),undefined);
    assert.equal(parse('면 셔츠 수분 지도'),undefined);
    """)
