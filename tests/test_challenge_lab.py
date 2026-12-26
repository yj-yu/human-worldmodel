"""Browser fit parity, assay parsing, counterfactual inputs and blind cutoffs."""

import shutil
import subprocess

import pytest

from tools.evidence import challenge_assets as data


def node(script):
    if not shutil.which("node"):
        pytest.skip("Node is optional")
    code = """
    const assert=require('node:assert/strict');
    require('./hwm_challenge_data');
    require('./hwm_challenge');
    require('./hwm_challenge_prompt');
    const {Challenge:C,ChallengePrompt:P,ChallengeData:D}=HWMStudio;
    const close=(a,b)=>assert(Number.isFinite(a+b)&&Math.abs(a-b)<1e-7);
    const rows=C.defaults(),use=C.masks(),m=C.train();
    """
    subprocess.run(
        ["node", "-e", code + script], check=True, cwd=data.DEST.parent, timeout=25
    )


def test_release_has_training_sums_and_held_out_errors():
    assert data.DEST.read_text() == data.render()
    obj = data.stored()
    stats = obj["train"]
    assert (
        stats["n"] == 57 and stats["intervals"] == 228 and obj["evaluation"]["n"] == 95
    )
    assert set(stats) == {"n", "intervals", "source", "frozen", "rows", "xx", "xy"}
    assert all(len(r) == 10 for r in stats["xx"])
    assert all(len(r) == 2 for r in stats["xy"])
    assert len(stats["xx"]) == len(stats["xy"]) == 10


def test_coefficient_fit_and_full_trajectory():
    node("""
    const read=key=>JSON.parse(require('fs').readFileSync('../../../../tools/evidence/challenge_'+key+'.json','utf8'));
    const frozen=read('fit').main;
    for(const method of C.methods){
      const z=C.train(method);
      const w=frozen[method].weights;
      z.coefficients.forEach((row,j)=>row.forEach((v,k)=>close(v,w[j][k])));
      assert.equal(z.penalty,frozen[method].penalty);
      for(const lambda of C.penalties){
       const fit=C.train(method,lambda);
       const idx=D.train.rows[method];
       const {xx,xy}=D.train;
       idx.forEach((i,r)=>{
        for(let c=0;c<fit.dim;c++){
         const lhs=idx.reduce((a,j,h)=>a+fit.coefficients[h][c]*xx[i][j],0);
         close(lhs+(i>=4?lambda*fit.coefficients[r][c]:0),xy[i][c]);
        }
       });
       for(let cut=0;cut<=3;cut++){
        const a=C.rollout(fit,C.prefix(rows,use,cut));
        assert.equal(!!a.band,lambda===10&&method==='full');
        assert(a.path.flat().every(v=>v===null||Number.isFinite(v)&&v>=0));
       }
      }
    }
    D.evaluation.primary.mae=90000;
    assert.deepEqual(C.train(),m);
    assert.throws(()=>C.train('other'),RangeError);
    assert.throws(()=>C.train('full',0),RangeError);
    C.slopes(m).forEach((v,i)=>close(v,read('insulin_results').affine.per_z[i]));
    """)


def test_hidden_assays_are_never_used_or_exported():
    node("""
    assert.throws(()=>C.rollout(m,rows),RangeError);
    assert.throws(()=>C.rollout(m,[[99,null]]),RangeError);
    assert.throws(()=>C.prefix(rows,use,4),RangeError);
    for(let cut=0;cut<4;cut++){
      const r=C.compare(m,C.prefix(rows,use,cut));
      const other=rows.map((p,i)=>i<=cut?p:[331.018,762.634]);
      assert.deepEqual(C.compare(m,C.prefix(other,use,cut)),r);
      assert(!C.csv(r).includes('331.018'));
      assert.equal(C.csv(r).trim().split('\\n').length,11);
    }
    const g=C.train('glucose');
    const first=C.prefix(rows,use,2);
    assert.deepEqual(C.rollout(g,first),C.rollout(g,first.map(([x])=>[x,9])));
    const no=C.masks(false);
    const a=C.rollout(m,C.prefix(rows,no,3));
    assert.equal(a.band,null);
    assert.deepEqual(a.path,C.rollout(m,[rows[0]]).path);
    no[2][0]=true;
    const b=C.compare(m,C.prefix(rows,no,2));
    assert.notEqual(b.changes[0],0);
    assert.equal(b.current.path[2][0],rows[2][0]);
    assert.equal(b.current.path[2][1],a.path[2][1]);
    assert.equal(b.prior.path[4][0],a.path[4][0]);
    """)


def test_language_rejects_mixed_meals_and_unknown_scales():
    node("""
    const ask=x=>P.parse(P.request(x).input);
    assert.equal(P.request('초코파이 3개 먹고 20분 걷기'),null);
    assert(P.request('혈당 곡선 실측 평가').evaluation);
    assert(P.request('islet').scope&&P.request('이자섬').scope);
    const probe=s=>P.request(s).sections;
    assert.deepEqual(probe('이자섬 33번 단면 글루카곤만 보여줘'),{plane:33,channel:1});
    assert.deepEqual(probe('islet section 33 glucagon'),{plane:33,channel:1});
    assert.deepEqual(probe('이자섬 직교 단면 68 혈관'),{plane:68,channel:3});
    assert.deepEqual(probe('islet plane 1'),{plane:1,channel:null});
    assert(probe('islet plane 0').invalid&&probe('이자섬 단면 69').invalid);
    assert(probe('islet section 12 insulin').invalid);
    const a=ask('혈당 곡선 공복 혈당이 95, 30분 후 혈당 158 인슐린 88, 한 시간 뒤 인슐린 56');
    assert.equal(a.cut,2);
    assert.deepEqual(C.prefix(a.rows,a.use,a.cut),[[95,9],[158,88],[null,56]]);
    const b=ask('OGTT 75 g fasting glucose 5.5 mmol/L insulin 10 µIU/mL 90 min glucose 138 120 min insulin 23');
    assert.equal(b.fasting,2);
    assert.equal(b.rows[0][0],99.0858);
    assert(b.hasOutcome);
    assert.deepEqual(b.use[4],[false,true]);
    assert.equal(b.cut,3);
    assert.deepEqual(ask('포도당 부하 검사 75g을 마시고 한 시간 반 뒤 혈당 180 mg/dL').use[3],[true,false]);
    assert.equal(ask('혈당 곡선 50g 60분 혈당 190').error,'dose');
    assert.equal(ask('OGTT fasting insulin 10 insulin 8').error,'duplicate');
    for(const s of ['glucose 143','45 min insulin 7','60 min insulin 60 pmol/L','fasting glucose 5','30분 혈당 4200','60분 혈당 101 걷기','혈당 20 <script>','fasting glucose 120 mg/dL insulin','90분 인슐린 -5','1시간 혈당 100.1.9'])
     assert(ask('OGTT '+s).error,s);
    """)
