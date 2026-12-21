"""Paired visit browser release, blind measurements and coupled estimates."""

from __future__ import annotations

import shutil
import subprocess

import pytest

from tools.evidence import prior_assets as data


def node(script):
    if not shutil.which("node"):
        pytest.skip("Node is optional")
    prelude = """
    const assert=require('node:assert/strict');
    require('./hwm_prior_data');
    require('./hwm_prior');
    const {Prior:P,PriorData:D}=HWMStudio;
    const close=(a,b)=>assert(Number.isFinite(a+b)&&Math.abs(a-b)<1e-7);
    const input=P.defaults();
    """
    subprocess.run(
        ["node", "-e", prelude + script], check=True, cwd=data.DEST.parent, timeout=20
    )


def test_export_uses_aggregate_fit_and_separate_score_tables():
    assert data.DEST.read_text() == data.render()
    payload = data.stored()
    assert set(payload) == {"fit", "report", "sha256", "credit"}
    assert payload["fit"]["n"] == 95
    assert set(payload["sha256"]) == {"fit", "results", "update_results"}
    assert payload["report"]["targets"] == [60, 90, 120]
    assert payload["report"]["primary"]["improving"] == 59
    assert payload["report"]["interaction"]["positive"] == 65
    assert payload["report"]["matched"]["both"]["paired"]["negative"] == 44
    assert "CC BY 4.0" in payload["credit"]


def test_conditional_forecast_and_innovation_accounting():
    node("""
    const ref=JSON.stringify(D.fit);
    for(let k=0;k<4;k++){
        const {a,b,delta,oral}=P.issue(input,k);
        assert.equal(oral.length,k+1);
        close(a.path[4][0],[155.1849820065,153.0762787816,151.1946848409,153.3378300855][k]);
        close(a.path[4][1],[55.2221323583,55.8808940008,54.9824489549,53.0865756274][k]);
        close(b.path[4][0]+delta,a.path[4][0]);
        for(const key of P.methods){
            const q=P.rollout(input.iv,oral,key);
            close(q.trace.reduce((s,v)=>s+v.change,q.fasting),q.path[4][0]);
            close(q.trace.filter(v=>v.index<8).reduce((s,v)=>s+v.change,q.fasting),q.before);
            for(let j=0;j<2;j++)for(let t=1;t<=4;t++){
                if(t<=k)assert.equal(q.band[t][j],null);
                else {
                    const [lo,hi]=q.band[t][j];
                    assert(lo<q.path[t][j]&&hi>q.path[t][j]);
                }
            }
        }
    }
    assert.equal(JSON.stringify(D.fit),ref);
    assert.throws(()=>P.issue(input,4),RangeError);
    assert.throws(()=>P.rollout(input.iv,input.oral.slice(0,3),'__proto__'),RangeError);
    """)


def test_masked_inputs_have_no_influence_and_measured_zero_is_not_missing():
    node("""
    const mask=[[],[true,false],[false,false]];
    const saved=P.issue(input,1,mask);
    const horizon=saved.a.path[4][0];
    input.oral[1][1]=500;
    input.oral[2][0]=270;
    input.oral[3]=[180,0];
    input.oral[4]=[100,50];
    assert.deepEqual(P.issue(input,1,mask),saved);
    close(P.issue(input,2,mask).a.path[4][0],horizon);
    mask[1][1]=true;
    input.oral[1][1]=0;
    assert.notEqual(P.issue(input,1,mask).a.path[4][0],horizon);
    const b=P.issue(input,1,mask).b;
    const insulin=P.issue(input,1,mask,'iv_insulin').a;
    const onlyEarly=P.issue(input,1,mask,'early').a;
    input.iv[17][0]+=55;
    assert.deepEqual(P.issue(input,1,mask,'iv_insulin').a,insulin);
    input.iv[17][1]+=70;
    assert.deepEqual(P.issue(input,1,mask,'early').a,onlyEarly);
    assert.deepEqual(P.issue(input,1,mask).b,b);
    input.iv[0][1]+=1;
    assert.notDeepEqual(P.issue(input,1,mask).b,b);
    """)


def test_irregular_grid_in_log_space_and_bad_measurements():
    node("""
    const iv=P.ivTimes.map(t=>[100+3*Math.max(0,t),Math.expm1(1+Math.max(0,t)*.1)]);
    P.ivState(iv).forEach((x,j)=>close(x,[100,1,18,.6,60,2][j]));
    input.oral[0]=[100,null];assert.throws(()=>P.issue(input,1),RangeError);
    assert.throws(()=>P.ivState(iv.slice(1)),RangeError);
    for(const v of [null,'220',NaN,999,-5,Infinity]){iv[6][0]=v;assert.throws(()=>P.ivState(iv),RangeError);}
    """)


def test_synthetic_private_replay_matches_all_views():
    if not shutil.which("node"):
        pytest.skip("Node is optional")
    np = pytest.importorskip("numpy")
    from tools.evidence import prior as p
    from tools.evidence import prior_browser_check as browser

    rng = np.random.default_rng(20907)

    def panel(width):
        return rng.uniform([90, 4], [165, 74], (33, width, 2))

    summary = browser.verify(p.Visits(panel(18), panel(5), np.ones(33)))
    assert summary["issues"] == 33 * 40
    assert summary["values"] == 33 * 270
    assert summary["max_abs"] < 1e-7


def inputs(script):
    node(
        """
    require('./hwm_challenge_data');require('./hwm_challenge');require('./hwm_challenge_prompt');
    require('./hwm_prior_input');
    const I=HWMStudio.PriorInput;
    """
        + script
    )


def test_two_visit_prompt_and_partial_readings():
    inputs("""
    const prompt=I.request('검사 기억 정맥 5분 인슐린 27 경구 공복 혈당 98 인슐린 11, 30분 혈당 163 인슐린 62');
    const r=I.parse(prompt.input);
    assert.equal(r.iv[6][1],27);assert.equal(r.cut,1);
    assert.equal(r.custom.iv.flat().filter(Boolean).length,1);
    assert.equal(r.custom.oral.flat().filter(Boolean).length,4);
    assert.deepEqual(P.prefix(r.oral,r.cut,r.mask),[[98,11],[163,62]]);
    const s=I.parse('iv -5 min glucose 5 mmol/L insulin 8.1 µIU/mL, oral glucose 99, 30 min insulin 0, 60 min glucose 150, 120 min insulin 16');
    close(s.iv[1][0],90.078);close(s.iv[1][1],8.1);
    assert.equal(s.cut,2);
    assert.deepEqual(P.prefix(s.oral,s.cut,s.mask),[[99,7],[null,0],[150,null]]);
    assert.deepEqual(s.custom.oral[0],[true,false]);
    assert.deepEqual(s.mask[4],[false,true]);
    assert.deepEqual(I.parse('정맥 2분 혈당 220').mask[1],[false,false]);
    assert.ok(I.request('검사 이력 결과').evidence);assert.ok(I.request('visit memory routes').routes);
    assert.equal(I.request('eat a pie'),null);
    for(const line of ['정맥 1분 혈당 180','정맥 2분 혈당 9','iv 5min glucose 235 glucose 234','정맥 5분 인슐린 1 mg','oral 90g fasting glucose 104','iv 3min 40','정맥 2분 인슐린 10 초코파이 한 개','oral','oral 120 min insulin -1','오늘 1시간 뒤 걷기','30 min glucose 18 g','fasting glucose 104 and oral glucose 115']){
        assert.ok(I.parse(line).error,line);
    }
    """)


def test_csv_only_accepts_relative_observations_and_exports_blind_issues():
    inputs(r"""
    const full=I.inputCSV(I.defaults());
    const rows=full.trim().split('\r\n');
    const trimmed=rows.slice(0,20).join('\r\n')+'\r\noral,30,143,\r\noral,90,,32.5\r\noral,120,140,33\r\n';
    const r=I.readCSV('\uFEFF'+trimmed);
    assert.equal(r.cut,3);assert.equal(r.source,'csv');
    assert.deepEqual(P.prefix(r.oral,r.cut,r.mask),[[102,7],[143,null],[null,null],[null,32.5]]);
    assert.equal(r.custom.iv.flat().filter(Boolean).length,36);
    assert.equal(I.inputCSV(I.readCSV(full)),full);
    assert.equal(I.readCSV(rows.slice(0,20).join('\n')).cut,0);
    const issue=P.issue(r,r.cut,r.mask),csv=I.outputCSV(issue);
    assert.equal(csv.trim().split('\r\n').length,3);
    assert.ok(csv.includes('90,prior,120,'));
    r.oral[4]=[300,400];
    assert.equal(I.outputCSV(P.issue(r,r.cut,r.mask)),csv);
    for(const bad of [full.replace('visit','id'),full.replace('iv,-10,','iv,10,'),
      full.replace('iv,-5,','iv,-10,'),full.replace('iv,-5,102','iv,-5,=sheet'),
      full.replace('oral,0,102','oral,0,'),full.replace('oral,60','oral,90'),
      full.replace('oral,30','oral,45'),full.replace('iv,30','oral,10'),
      full+rows[22],full.replace('oral,0','oral,0,100'),full.repeat(300)]){
        assert.equal(I.readCSV(bad).error,'csv');
    }
    """)


def test_routes_follow_the_two_atlas_regions_with_an_absorption_gap():
    node("""
    for(const k of 'math atlas_data atlas_details skin_model world_data atlas_renderer body urinary_data urinary gastric_data gastric pathway_mesh prior_anatomy'.split(' ')){
        require('./hwm_'+k);
    }
    const {PriorAnatomy:A,Body:B}=HWMStudio;
    const mesh=A.build(),all=mesh.groups.flat();
    assert.equal(new Set(all.map(p=>p.key)).size,mesh.parts);
    assert.equal(mesh.parts,481);
    assert.equal(mesh.triangles,211073);
    assert.deepEqual(mesh.traces.map(r=>r.name),['iv','gut','portal']);
    const [vein,esophagus,portal]=mesh.traces.map(r=>r.points);
    const distance=(x,y)=>Math.hypot(...x.map((v,i)=>v-y[i]));
    assert.ok(vein[0][0]<-.205&&vein.at(-1)[1]>1.35);
    assert.ok(esophagus[0][1]>1.44&&esophagus.at(-1)[1]<1.21);
    assert.ok(portal[0][1]<1.04&&portal.at(-1)[1]>1.17);
    assert.ok(distance(esophagus.at(-1),portal[0])>.14);
    for(const [i,line] of mesh.traces.entries()){
        for(const segment of mesh.lines[i])assert.ok(all.some(p=>p.key===segment.key));
        const pts=line.points;
        assert.ok(pts.length>45);
        for(let j=1;j<pts.length;j++)assert.ok(distance(pts[j-1],pts[j])<.009);
        for(const [w,h] of [[135,270],[260,360],[516,418]]){
          const frame=B.frame(A.camera(A.home(),Number(i!==0),w,h),w,h);
          for(const point of pts){
             const [x,y]=frame.project(point);
             assert.ok(x>0&&x<w&&y>0&&y<h);
          }
        }
    }
    for(const layer of mesh.studyLayers){
        assert.ok(layer.vertices.every(Number.isFinite));
        assert.equal(layer.indices.length,3*layer.triangles);
        assert.ok(layer.indices.every(k=>k<layer.count));
    }
    """)


def test_study_download_is_separate_from_the_current_forecasts():
    inputs(r"""
    const scores=I.evidenceCSV();
    const lines=scores.trim().split('\r\n');
    assert.equal(lines.length,6);
    assert.ok(lines.every(l=>l.split(',').length===12));
    assert.ok(lines[1].startsWith('initial,95,none,30|60|90|120,'));
    assert.ok(lines[5].startsWith('post_hoc,95,both,60|90|120,'));
    assert.ok(lines[1].endsWith(',59,5000,10.6084/m9.figshare.24978102.v1'));
    input.oral[2]=[230,112];
    assert.ok(I.outputCSV(P.issue(input,2)).includes('60,prior,90'));
    assert.equal(I.evidenceCSV(),scores);
    """)
