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
