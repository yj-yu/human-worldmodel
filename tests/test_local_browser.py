"""Deliver one journal to the browser and the installable readout."""

from __future__ import annotations

import json
import shutil
import subprocess
from dataclasses import asdict

import pytest

pytest.importorskip("numpy")
from human_worldmodel.learning.timeline import Activity, Meal, Timeline
from tools.evidence import arrival_assets as assets


def test_browser_history_and_intra_minute_releases_match_python():
    if not shutil.which("node"):
        pytest.skip("Node optional")
    # Unit fixture for checking arithmetic. All entries stay in memory.
    t = Timeline(1385)
    for end in range(5, 436, 5):
        t.advance(end)
        if end in (180, 205):
            t.observe(end, pulse=77)
        else:
            t.observe(end, glucose=94 + end % 45, pulse=69 + end % 18)
        if end == 120:
            t.post("a", Meal(89, 19, 31, 9, 8))
        if end == 150:
            t.post("a", Meal(107, 18, 47, 10, 5))
            t.issue(with_plan=True)
        if end == 195:
            t.post("z", Activity(175.5, 22, "run"))
        if end == 210:
            t.post("a", None)
        if end == 225:
            # Newer end first, then issue, then an older sample at the same minute.
            t.observe(205, glucose=147)
            focus = t.issue()
            t.observe(180, glucose=122)
            t.issue()
        if end % 30 == 0 or end == 175:
            t.issue()
    expected = [asdict(r) for r in t.personal(measured=True)]
    script = """
    'use strict';
    const assert=require('node:assert/strict');
    globalThis.HWMStudio={};
    for(const name of ["arrival_data","sensor_step","timeline","personal_readout"])require("./hwm_"+name);
    const {Timeline,PersonalReadout:a}=globalThis.HWMStudio;
    const raw=JSON.parse(require("fs").readFileSync(0,"utf8"));
    const d=Timeline.load(raw.text),before=d.dump();
    assert.throws(()=>a.review(d),/measurements/);
    const mixed=d.fork();
    mixed.markSimulated();
    assert.throws(()=>a.review(mixed,{measured:true}),/simulation/);
    const rows=a.review(d,{measured:true});
    const v=a.stats(rows,"glucose",30,raw.focus);
    assert.equal(v.focus.at,225);
    assert.equal(v.focus.measured,null);
    assert.equal(v.data.find(item=>item.end===205).measured,147);
    assert.equal(v.data.find(item=>item.end===180).measured,null);
    assert.equal(v.values[0].n,v.focus.prior);
    assert(Object.isFrozen(v.focus.action));
    assert(!a.stats(rows,"pulse",30,-1));
    const all=a.stats(rows,"glucose",30);
    assert.equal(all.data.filter(item=>item.at===225).length,1);
    assert.equal(all.data.find(item=>item.end===180).measured,122);
    assert.equal(before,d.dump());
    const one=a.channel(0).forecast(360,91,95,[1,0,0,0,0],120,15);
    one.receive(129);
    assert.throws(()=>one.receive(129));
    process.stdout.write(JSON.stringify(rows));
    """
    proc = subprocess.run(
        ["node", "-e", script],
        cwd=assets.ASSETS,
        input=json.dumps({"text": t.dump(), "focus": focus.serial}),
        text=True,
        stdout=subprocess.PIPE,
        check=True,
        timeout=45,
    )
    for a, b in zip(expected, json.loads(proc.stdout), strict=True):
        assert a.keys() == b.keys()
        for k, v in a.items():
            if isinstance(v, dict):
                assert b[k] == pytest.approx(v, abs=1e-9)
            else:
                assert b[k] == v
