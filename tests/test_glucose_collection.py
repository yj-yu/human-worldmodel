"""One-way urinary observation model under arbitrary plasma trajectories."""

from __future__ import annotations

import itertools
import json
import random
import shutil
import subprocess
from pathlib import Path

import pytest

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="uses studio JS")
ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "src/human_worldmodel/studio3d/assets"


def run(source, args=None):
    pre = """
    require('./hwm_dynamics.js')
    require('./hwm_collection.js')
    const { Dynamics:D, Collection:C }=HWMStudio
    const data=JSON.parse(require('node:fs').readFileSync(0,'utf8'))
    const print=x=>console.log(JSON.stringify(x))
    """
    return json.loads(
        subprocess.run(
            ["node", "-e", pre + source],
            cwd=ASSETS,
            input=json.dumps(args),
            text=True,
            capture_output=True,
            check=True,
            timeout=15,
        ).stdout
    )


def integral(a, b, threshold, filtration, trace):
    """Use the antiderivative of the two positive parts, independently of JS."""
    width = 2 * (33700 / 139 - threshold)

    def cubic(g):
        return (max(g - threshold, 0) ** 3 - max(g - threshold - width, 0) ** 3) / (
            6 * width
        )

    overflow = (cubic(b) - cubic(a)) / (b - a)
    return filtration / 100 * ((a + b) * trace / 200 + (1 - trace / 100) * overflow)


def test_exact_integrals_across_both_bends_with_reversals():
    rng = random.Random(3857)
    cases = []
    expected = []
    for threshold in (135, 172.4, 190, 230):
        for trace in (0, 0.03, 0.12):
            for a, b in [
                (0, 440),
                (500, 30),
                (threshold, threshold + 40),
                (threshold - 80, threshold),
            ] + [(rng.uniform(20, 500), rng.uniform(20, 500)) for _ in range(12)]:
                f = rng.uniform(55, 180)
                cases.append(
                    [
                        [[0, a], [1, b]],
                        {
                            "delay": 0,
                            "threshold": threshold,
                            "trace": trace,
                            "filtration": f,
                        },
                    ]
                )
                expected.append(integral(a, b, threshold, f, trace))
    assert run(
        "print(data.map(args=>C.collect(...args).collected))", cases
    ) == pytest.approx(expected, abs=2e-9, rel=1e-10)


def test_delayed_ramp_baseline_and_censored_endpoint():
    rows = run("""
        const path=[[0,80],[10,180],[11,500]]
        print([0,1,5,15].map(delay=>{
          const r=C.collect(path,{delay})
          return {g:[...r.g],formed:[...r.formed],incoming:[...r.incoming],
             total:r.collected,bound:r.bound}
        }))
    """)
    times = [80 + 10 * t for t in range(11)] + [500]
    generated = [integral(a, b, 190, 120, 0.03) for a, b in itertools.pairwise(times)]
    for row, delay in zip(rows, [0, 1, 5, 15], strict=True):
        arrived = ([0.0003 * 1.2 * 80] * delay + generated)[:11]
        assert row["g"] == times
        assert row["formed"] == pytest.approx([0] + generated)
        assert row["incoming"] == pytest.approx([0] + arrived)
        assert row["total"] == pytest.approx(sum(arrived))
        assert row["bound"] == pytest.approx(
            0.0003 * 1.2 * (min(11, delay) * 80 + max(0, 11 - delay) * 190)
        )
        assert (row["total"] > row["bound"] + 1e-9) == (delay == 0)


def test_prior_contents_partial_mixing_and_water_weighted_concentration():
    rows = run("""
      const g=[[0,100],[6,100]]
      const initial={initial:40,concentration:20}
      print([[],[[2,50],[4,100]]].map(schedule=>{
        const r=C.collect(g,initial,[1,2,4,5,6,7],schedule)
        return [r.initialMass,r.collected,r.waterTotal,r.mgDl,r.balance,r.samples]
      }))
    """)
    exp = 8 + 6 * 0.036
    for row in rows:
        assert row[:5] == pytest.approx([8, exp, 65, 100 * exp / 65, 0])
    shots = rows[1][-1]
    for x, ml, mg in zip(shots, [21.5, 30.5, 13], [4.036, 4.108, 0.072], strict=True):
        assert x["ml"] == pytest.approx(ml)
        assert x["mg"] == pytest.approx(mg)
        assert x["mgDl"] == pytest.approx(100 * mg / ml)
    assert sum(s["mgDl"] for s in shots) / 3 != pytest.approx(rows[0][3])


def test_stays_in_sync_with_fasting_body_and_does_not_infer_urine_from_water_intake():
    rows = run("""
        print([0,300,600].map(water=>{
          const e=D.makeEvent,renal={initial:125,delay:12}, person={glucose:91,renal}
          const events=[e('void',21,{amount:60}),e('void',90,{amount:100})]
          if(water)events.unshift(e('water',0,{amount:water,duration:15}))
          const body=D.metabolism(D.plan(person,events,91))
          const r=C.collect([[0,91],[90,91]],renal,body.renal.incoming.slice(1,91),[[21,60]])
          return {r:r.samples,s:body.renal.samples}
        }))
    """)
    for row in rows:
        for r, s in zip(row["r"], row["s"], strict=True):
            for k in ["mg", "ml", "mgDl"]:
                assert r[k] == pytest.approx(s[k], abs=1e-8)
    ml = [sum(s["ml"] for s in row["r"]) for row in rows]
    assert ml[0] < ml[1] < ml[2] < ml[0] + 600


def test_rejects_ambiguous_or_invalid_observations():
    assert run("""
        const p=[[0,90],[2,90]];
        const bad=[[[]],[p.slice(1)],[[[1,2],[2,3]]],[[[0,4],[0,7]]],[[[0,4],[1.5,7]]],
            [[[0,90],[1441,100]]],[[[0,NaN],[3,100]]],[[[0,1],[2,-1]]],
            [p,null],[p,{trace:1}],[p,{delay:.5}],[p,{},[1]],[p,{},[1,0]],
            [p,{},[1,-1]],[p,{},[NaN,1]],[p,{},null,[[0,20]]],[p,{},null,[[2,90]]],
            [p,{},null,[[1,0]]],[p,{},null,[[1,10],[1,50]]]]
        print(bad.every(args=>{try {C.collect(...args)}catch(e){return e instanceof RangeError}return false}))
    """)


def test_bounds_are_attained_with_exact_delay_and_partial_collections():
    # Enumerate all integer paths on a small grid. Integer endpoints and rate
    # guarantee both analytical extrema are members of this finite subfamily.
    rows = run("""
        require('./hwm_collection_compare.js')
        const W=HWMStudio.CollectionCompare
        print([40,189,199,299].flatMap(g=>[0,1,3,5].map(delay=>{
          const input={points:[[0,g],[4,g]],deliveredMl:[1,0.8,1.2,0.9],
            renal:{initial:50,concentration:9.1,delay},voids:[[2,80]]}
          const r=W.compare(input,[],2)
          const metrics=s=>[s.collected,s.mgDl,...s.samples.flatMap(x=>[x.mg,x.mgDl])]
          const all=[]
          for(let a=g-2;a<=g+2;a++)for(let b=a-2;b<=a+2;b++)
            for(let c=b-2;c<=b+2;c++){
              if(Math.abs(c-g)>2||Math.min(a,b,c)<40||Math.max(a,b,c)>300)continue
              all.push(metrics(C.collect([[0,g],[1,a],[2,b],[3,c],[4,g]],input.renal,input.deliveredMl,input.voids)))
            }
          return {all,lo:metrics(r.lower),hi:metrics(r.upper)}
        })))
    """)
    for row in rows:
        outcomes = list(zip(*row["all"], strict=True))
        assert row["lo"] == pytest.approx(list(map(min, outcomes)))
        assert row["hi"] == pytest.approx(list(map(max, outcomes)))


def test_revealing_points_shrinks_the_feasible_set_and_keeps_hidden_curve_fixed():
    rows = run("""
        require('./hwm_collection_compare.js')
        const W=HWMStudio.CollectionCompare
        const input={points:[[0,90.091],[60,210],[120,99.1001]]}
        const rr=[[],[60],[90,60,60],[30,60,90],Array.from({length:121},(_,i)=>i)]
        print(rr.map(obs=>{
            const x=W.compare(input,obs)
            return [x.lower.collected,x.sparse.collected,x.path.collected,x.upper.collected,
                  x.indices.length,x.admissible]
        }))
    """)
    assert rows[0][:4] == pytest.approx(
        [2.261062062, 4.07064922, 22.43536329, 34.90760548]
    )
    for k, (lo, s, p, hi, n, accepted) in enumerate(rows):
        assert n == [2, 3, 4, 5, 121][k]
        assert accepted
        assert p == pytest.approx(rows[0][2])
        assert lo - 1e-8 <= min(p, s) <= max(p, s) <= hi + 1e-8
        if k:
            assert lo >= rows[k - 1][0] - 1e-8 and hi <= rows[k - 1][3] + 1e-8
    assert rows[-1][0] == pytest.approx(rows[-1][3])


def test_infeasible_bounds_and_unseen_path_are_distinct():
    row = run("""
        require('./hwm_collection_compare.js')
        const W=HWMStudio.CollectionCompare
        const points=[[0,90],[30,301],[60,120]]
        const a=W.compare({points},[],.5),b=W.compare({points},[30],5)
        const c=W.compare({points},[],.4)
        const d=W.compare({points:[[0,95],[60,95]]},[],0)
        print([a.admissible,a.need.speed,a.lower!==null,b.reason,b.upper,c.reason,c.lower,d.lower.collected===d.upper.collected])
    """)
    assert row == [False, 0.5, True, "range", None, "speed", None, True]


def test_copying_body_uses_only_prefix_and_keeps_earlier_voids():
    row = run("""
        require('./hwm_collection_compare.js')
        const W=HWMStudio.CollectionCompare, e=D.makeEvent
        const events=[e('void',0,{amount:25}),e('meal',1,{amount:75}),
          e('water',8,{amount:200}),e('void',33,{amount:40}),e('void',83,{amount:50})]
        const build=list=>({...D.metabolism(D.plan({renal:{initial:120,concentration:10}},list,120)),n:120})
        const a=build(events),b=build(events.concat(e('meal',89,{amount:120})))
        const capture=W.capture(a,83)
        const r=W.compare(capture,[],8)
        const sample=a.renal.samples[2]
        print([capture.renal.initial,capture.points.length,capture.deliveredMl.length,capture.voids,
          JSON.stringify(capture)===JSON.stringify(W.capture(b,83)),
          r.volume[83],a.renal.samples[1].ml+sample.ml*2,r.path.initialMass,capture.reference.percent,
          capture.reference.lastMg,sample.mg*2,r.path.collected,capture.reference.mg])
    """)
    assert row[:5] == [90, 84, 83, [[33, 40]], True]
    assert row[5] == pytest.approx(row[6])
    assert row[7:9] == pytest.approx([9, 50])
    assert row[9] == pytest.approx(row[10])
    assert row[11] == pytest.approx(row[12], abs=0.1)
