"""Three CPU analyses. Outputs are aggregates only. See README.md for estimands."""
import os, argparse, json, sys, csv, platform
for k in ['OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS','NUMEXPR_NUM_THREADS','BLIS_NUM_THREADS']:
    os.environ[k]='1'
from pathlib import Path
import numpy as np
import scipy
from scipy.spatial.distance import pdist
from collections import defaultdict

p=argparse.ArgumentParser()
p.add_argument('task',choices=['bands','stages','support','exact','ct'])
p.add_argument('--repo',type=Path,required=True)
p.add_argument('--data',type=Path,required=True, help='Private folder outside source checkout')
p.add_argument('--out',type=Path,default=Path('results'))
p.add_argument('--seed',type=int,choices=[731421,4753802],default=731421)
args=p.parse_args()
repo=args.repo.resolve()
pkg=repo/'experiments/scenario_selection'
sys.path[:0]=list(map(str,[repo,repo/'src',pkg]))
import ist_pairs as ist, stroke_completion as sc, representation, pairs
from human_worldmodel.trials import stroke
ref=json.loads((pkg/'report/heldout.json').read_text())
seed=args.seed
R=ref['stroke' if seed==731421 else 'stroke_secondary']
fields=R['targets']['primary']
joint=R['targets']['joint']
B,K=4000,256
assert len(fields)==14 and len(joint)==16
out=args.out;out.mkdir(parents=True,exist_ok=True)
checks=dict(python=platform.python_version(), numpy=np.__version__,scipy=scipy.__version__,repo='9fdc885bfae3ac7c23227e28395c909dd0662255',bootstrap=B)
def save(name,rows):
    assert rows
    with (out/(name+'.csv')).open('w',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0]))
        writer.writeheader()
        for row in rows:
            writer.writerow({k:round(float(v),10) if isinstance(v,(np.floating,float)) else v for k,v in row.items()})
def meta(name):
    (out/(name+'.json')).write_text(json.dumps(checks,indent=2)+'\n')
def check(a,b,tol=2e-9):
    if not np.allclose(a,b,atol=tol,rtol=0):
        raise ArithmeticError('Reference check failed. Largest error '+str(np.max(np.abs(np.array(a)-np.array(b)))))
class Boot:
    """Row 0 is the empirical sample. Subsequent rows are paired cluster resamples."""
    def __init__(self,groups):
        _,self.g=np.unique(groups,return_inverse=True)
        n=self.g.max()+1
        rng=np.random.default_rng(270102)
        w=np.zeros((B+1,n))
        w[0]=1
        for i in range(1,B+1):
            w[i]=np.bincount(rng.integers(n,size=n),minlength=n)
        self.w=w/(w@np.bincount(self.g))[:,None]
    def avg(self,x):
        a=np.asarray(x,dtype=float)
        g=np.zeros((self.w.shape[1],)+a.shape[1:])
        np.add.at(g,self.g,a)
        return (self.w@g.reshape(len(g),-1)).reshape((len(self.w),)+a.shape[1:])
def ci(a):
    lo,hi=np.quantile(a[1:],[.025,.975])
    return {'estimate':a[0],'lo':lo,'hi':hi}
def trial():
    x,arms,site,y,_,par=ist.prepared(args.data.resolve())
    assert (len(x),len(np.unique(site)),int(y.sum()))==(6051,143,3677)
    checks.update(ist_data_model_plan_and_forecast_verified=True,n=len(x),hospitals=143,seed=seed)
    return x,arms,site,y,par
def simulate(x,arms,par,stages):
    rng=np.random.default_rng(seed)
    for start in range(0,len(x),128):
        sl=slice(start,start+128)
        a,h=np.repeat(arms[sl],K,axis=0).T
        u=rng.random((len(a),len(sc.ORDER)))
        for stage in stages:
            given=sc.prefix(x[sl],stage)
            profiles=sc.complete(par['enrollment'],np.repeat(given,K,axis=0),u)
            v=stroke.forward(par['outcomes'],profiles,a,h).reshape(len(given),K,5)
            check(v.sum(2),1,2e-14)
            yield sl,stage,v,profiles
def flags(x,names):
    f=ist.flags(x)
    return np.column_stack([f[k] for k in names])
def bands():
    x,arms,site,y,par=trial()
    boot=Boot(site)
    radii=[0.5,1.,2.,5.]
    samples={e:[] for e in radii}
    reference=[]
    for sl,st,f,z in simulate(x,arms,par,['age_sex']):
        risk=f[:,:,:3].sum(2)
        reference.extend((risk.mean(1)-y[sl])**2)
        bit=flags(z,fields).reshape(len(f),K,-1)
        for v,p,h in zip(f,risk,bit):
            d=abs(p-p.mean())
            for eps in radii:
                take=d<=eps/100
                n=take.sum()
                row={'candidates':int(n)}
                if n>=2:
                    a=v[take]; m=a[:,:2].sum(1)
                    r=p[take]
                    tv=pdist(a,'cityblock')*50
                    gap=pdist(m[:,None],'cityblock')*100
                    b=h[take];c=b.sum(0)
                    row.update(mortality_range_pp=np.ptp(m)*100,
                       dependence_range_pp=np.ptp(a[:,2])*100,
                       full_recovery_range_pp=np.ptp(a[:,4])*100,
                       incomplete_range_pp=np.ptp(a[:,3])*100,
                       early_death_range_pp=np.ptp(a[:,0])*100,
                       later_death_range_pp=np.ptp(a[:,1])*100,
                       composite_range_pp=np.ptp(r)*100,
                       max_tv_pp=tv.max(),mean_pair_tv_pp=tv.mean(),
                       mean_pair_mortality_gap_pp=gap.mean(),
                       pair_mortality_gap_ge10_pct=100*(gap>=10).mean(),
                       bank_mortality_range_ge10_pct=100.*(gap.max()>=10),
                       bank_mortality_range_ge20_pct=100.*(gap.max()>=20),
                       mean_pair_feature_disagreement_pct=100.*(2*c*(n-c)/(n*(n-1))).mean(),
                       max_pair_feature_disagreement_pct=100*pdist(b,'hamming').max(),
                       impaired_both_statuses_pct=100.*(0<c[fields.index('impaired')]<n))
                    assert row['composite_range_pp']<=2*eps+1e-9
                samples[eps].append(row)
    baseline=json.loads((pkg/f'report/ist-pairs-{seed}.json').read_text())
    check(np.mean(reference),baseline['measures']['loss.integrated']['mean'])
    checks['bank_brier']=float(np.mean(reference))
    output=[]
    for e,s in samples.items():
        eligible=np.array([len(r)>1 for r in s])
        assert len(s)==len(x)
        cols=list(next(r for r in s if len(r)>1))
        v=np.array([[r.get(col,0) for col in cols] for r in s])
        avg=boot.avg(v);cov=boot.avg(eligible)
        for i,col in enumerate(cols+['coverage_pct']):
            if col=='coverage_pct':
                vals=100.*eligible; a=100.*cov
            elif col=='candidates':
                vals=v[:,i]; a=avg[:,i]
            else:
                vals=v[eligible,i]; a=avg[:,i]/cov
            output.append(dict(seed=seed,band_pp=e,eligible=int(eligible.sum()),n=len(x),
                      metric=col,**ci(a),**dict(zip(['p25','median','p75','p90'],np.quantile(vals,[.25,.5,.75,.90])))))
    save('bands_'+str(seed),output)
    meta('checks_bands_'+str(seed))
    print('Verified bands',seed,flush=True)
if args.task=='bands':
    bands()
    sys.exit()

def amplification(name,reference,boot,actual,q,names,cat=False):
    """Repeat prevalence estimation *within* bootstrap replicates, then take distances."""
    group='diagnosis' if cat else 'clinical'
    policies=list(q)
    mu={k:boot.avg(a)*100 for k,a in {**q,'observed':actual}.items()}
    for k,m in mu.items():
        check(m[0]/100,[reference['pooled'][k][j] for j in names])
    obs=mu['observed']; base=mu['bank']
    def distance(x):
        return (.5*x.sum(1)) if cat else x.mean(1)
    err0=abs(base-obs)
    rows=[]; per=[];totals={}
    for k in policies:
        err=abs(mu[k]-obs)
        change=err-err0
        totals[k]=distance(err)
        check(totals[k][0]/100,reference['distances']['primary.'+k+'.vs_observed'])
        delta=distance(change)
        rows.append(dict(sample=name,metric='TV_pp' if cat else 'MAE_pp',policy=k,
                     bank_error_pp=distance(err0)[0],error_pp=totals[k][0],vs_bank_pp=distance(abs(mu[k]-base))[0],
                     closer=int((change[0]<-1e-9).sum()),farther=int((change[0]>1e-9).sum()),
                     **ci(delta)))
        for j,label in enumerate(names):
            per.append(dict(sample=name,field=label,policy=k,recorded_pct=obs[0,j],candidate_pct=base[0,j],
                selected_pct=mu[k][0,j],initial_signed_error_pp=base[0,j]-obs[0,j],
                selected_signed_error_pp=mu[k][0,j]-obs[0,j],**ci(change[:,j])))
    save('error_'+name,rows)
    save('fields_'+name,per)
    save('contrasts_'+name,[dict(sample=name,metric=group,contrast=k+' minus '+l,**ci(totals[k]-totals[l]))
         for k,l in [('sorted','anchor'),('sorted','nearest'),('consensus','nearest')]])
    checks['all_pooled_references_match_'+name]=True

if args.task=='support':
    import support,sklearn
    lock,x,_,banks=support.prepare(args.data/'support.csv')
    target=json.loads(support.FILE.read_text())
    diffs=[k for k in target if lock[k]!=target[k]]
    if set(diffs)-{'python'}: raise ValueError('Reproduction mismatch '+str(diffs))
    checks.update(sklearn=sklearn.__version__,metadata_diff=diffs,all_support_digests_match=True)
    te=x['test']; label=x['dzgroup']; classes=np.unique(label[~te])
    actual=label[te,None]==classes
    risks,mask,index=banks['age_sex']
    assert mask.all() and not te[index].any() and len(actual)==2907
    values=label[index,None]==classes
    boot=Boot(np.arange(len(actual)))
    for k,risk in risks.items():
        q,_=representation.frequencies(risk,values)
        amplification('support_'+k,ref['support'][k],boot,actual,q,classes,True)
    meta('checks_support')
    print('SUPPORT2 validated',flush=True)
    sys.exit()

def stages():
    x,arms,site,y,par=trial()
    boot=Boot(site)
    actual=flags(x,fields)
    allnames=list(sc.BLOCKS)
    prior=json.loads((pkg/'report/cohort_stroke_completion.json').read_text())['evaluation']['stages']
    data={k:defaultdict(list) for k in allnames}
    for sl,st,v,profiles in simulate(x,arms,par,allnames):
        store=data[st]
        n=len(v)
        risk=v[:,:,:3].sum(2)
        h=flags(profiles,fields).reshape(n,K,-1)
        # All variants count a displayed position once. The two weighted rules
        # use the bank mean for forecasting. Never score their unweighted average.
        q,_=representation.frequencies(risk,h)
        for policy,freq in q.items():
            store[policy].append(freq)
        stats=pairs.exact(risk)
        bm=(stats['mean']-y[sl])**2
        sq=(risk-y[sl,None])**2
        brier={k:bm for k in ['bank','anchor','sorted']}
        brier['nearest']=(stats['nearest_weight']*sq).sum(1)
        brier['consensus']=(representation.consensus(h)*sq).sum(1)
        d=abs(risk-stats['mean'][:,None])
        for r in (1,5):
            w=representation.equal_mass(d<=np.maximum(r/100,d.min(1,keepdims=True)))
            brier[f'band_{r}']=(w*sq).sum(1)
        for k,a in brier.items():
            store['loss_'+k].append(a)
        store['sd'].append(np.std(risk,axis=1)*100)
    stage_rows=[]; byfeature=[]; contrast=[]; summaries={}
    # Each number below is the original column of the finding. In particular
    # unknown_face becomes fixed together with the observed facial deficit.
    source_col=[7,2,3,4,5,8,9,10,11,12,13,14,15,10]
    assert fields==['af','sbp180','delay24','waking','aspirin_before','impaired','visible','face','arm','leg','language','visual','spatial','unknown_face']
    for si,st in enumerate(allnames):
        entry={k:np.concatenate(v) for k,v in data[st].items()}
        q={k:v for k,v in entry.items() if k!='sd' and not k.startswith('loss_')}
        if si==0:
            amplification('ist_'+str(seed),R,boot,actual,q,fields)
        if seed==731421: check(entry['loss_bank'].mean(),prior[st]['brier']['finite']['mean'])
        sorted_sd=boot.avg(entry['sd'])
        base=q['bank']
        known=set(sc.ORDER[:sc.BLOCKS[st]])
        hidden=[j for j,k in enumerate(source_col) if k not in known]
        for j in set(range(len(fields)))-set(hidden):
            for m in q: check(q[m][:,j],actual[:,j].astype(float))
        # Common four indicators across stages 1–4, CT across 1–5.
        subsets={'remaining':hidden}
        if si<=3:subsets['common4']=[fields.index(k) for k in ('language','visual','spatial','visible')]
        if si<=4:subsets['CT']=[fields.index('visible')]
        if si==5:
            for m in q: check(entry['loss_'+m],entry['loss_bank'])
            assert not hidden
        obs=boot.avg(actual)*100
        bank=boot.avg(base)*100
        diversity=boot.avg(2*base*(1-base))*100
        for m,v in q.items():
            selected=boot.avg(v)*100
            within=boot.avg(np.abs(v-base))*100
            loss=boot.avg(entry['loss_'+m])
            for j in hidden:
                byfeature.append(dict(seed=seed,stage=st,policy=m,feature=fields[j],recorded_pct=obs[0,j],
                                     bank_pct=bank[0,j],display_pct=selected[0,j],within_abs_shift_pp=within[0,j],
                                     **ci(selected[:,j]-bank[:,j])))
            for subset,cols in subsets.items():
                vals={'outcome_Brier':loss, 'mean_risk_SD_pp':sorted_sd}
                if cols:
                    assert set(cols)<=set(hidden)
                    vals.update(
                       within_abs_shift_pp=within[:,cols].mean(1),
                       pooled_abs_shift_pp=abs(selected[:,cols]-bank[:,cols]).mean(1),
                       observed_MAE_pp=abs(selected[:,cols]-obs[:,cols]).mean(1),
                       bank_pair_disagreement_pct=diversity[:,cols].mean(1))
                for label,a in vals.items():
                    row=dict(seed=seed,stage=st,known=sc.BLOCKS[st],subset=subset,hidden=len(cols),policy=m,metric=label)
                    stage_rows.append(dict(**row,**ci(a)))
                    summaries[st,subset,m,label]=a
                    if si>0 and (subset!='remaining' or label in ['outcome_Brier','mean_risk_SD_pp']):
                        contrast.append(dict(**row,vs='age_sex',**ci(a-summaries['age_sex',subset,m,label])))
        for subset,cols in subsets.items():
            if not cols: continue
            for label in ('within_abs_shift_pp','pooled_abs_shift_pp','observed_MAE_pp'):
                for other in ('nearest','anchor'):
                    contrast.append(dict(seed=seed,stage=st,known=sc.BLOCKS[st],subset=subset,hidden=len(cols),
                        policy='sorted',metric=label,vs=other,
                        **ci(summaries[st,subset,'sorted',label]-summaries[st,subset,other,label])))
        print('Checked',seed,st,flush=True)
    checks.update(all_revealed_bits_match=True,checked_finite_Brier_vs_reference=(seed==731421))
    save('stages_'+str(seed),stage_rows)
    save('stage_changes_'+str(seed),contrast)
    save('stage_fields_'+str(seed),byfeature)
    meta('checks_stages_'+str(seed))
if args.task=='stages':
    stages()

def exact():
    # Composite-risk exactness check using each original policy's actual law.
    import weighted
    x,arms,site,y,par=trial()
    boot=Boot(site)
    metrics=defaultdict(list)
    ends=['composite','mortality','early_death','later_death','dependence','incomplete','full_recovery']
    for sl,st,v,profiles in simulate(x,arms,par,['age_sex']):
        for f in v:
            p=f[:,:3].sum(1)
            m=p.mean()
            d=p-m
            z=np.column_stack([p,f[:,:2].sum(1),f])
            z-=z.mean(0)
            # Arbitrary mass on center points is handled by singleton rows.
            l=np.where(d<0)[0]; r=np.where(d>0)[0]; s=np.where(d==0)[0]
            assert len(l)>0 and len(r)>0
            a=-d[l,None]; b=d[None,r]; t=a+b
            prob=t/(K*a.sum())
            assert abs(prob.sum()+len(s)/K-1)<1e-11
            w=b/t
            diffs=[w*z[l,j,None]+(1-w)*z[None,r,j] for j in range(z.shape[1])]
            anchor=np.array([(prob*(e**2)).sum() for e in diffs])+np.sum(z[s]**2,0)/K
            tv=sum((prob*abs(e)).sum() for e in diffs[2:])/2+abs(z[s,2:]).sum()/(2*K)
            rate=(prob*(abs(diffs[1])>=.10)).sum()+(abs(z[s,1])>=.10).sum()/K
            plan=weighted.selected_plan(p)
            w=plan.weight[:,None]
            delta=w*z[plan.left]+(1-w)*z[plan.right]
            sorted_mse=plan.probability@(delta**2)
            check(plan.probability@delta,0,1e-12)
            for method,sq,td,pr in [('anchor',anchor,tv,rate),('sorted',sorted_mse,
                        plan.probability@abs(delta[:,2:]).sum(1)/2,plan.probability@(abs(delta[:,1])>=.10))]:
                assert sq[0]<1e-24 and abs(sq[1]-sq[4])<1e-12
                metrics[method].append([*sq,td,pr])
    check(np.mean(metrics['anchor'],axis=0)[1],json.loads((pkg/f'report/ist-pairs-{seed}.json').read_text())['measures']['secondary.anchored']['mean'])
    checks.update(checked_anchor_mortality_MSE=True,checked_exact_composite=True)
    res=[]
    stats={}
    for k,v in metrics.items():
        t=boot.avg(np.array(v))
        t[:,:len(ends)]=np.sqrt(t[:,:len(ends)])
        stats[k]=t*100
    stats['sorted_minus_anchor']=stats['sorted']-stats['anchor']
    for k,t in stats.items():
        for j,metric in enumerate([e+'_RMS_pp' for e in ends]+['mean_tv_pp','mortality_abs_gap_ge10_pct']):
            res.append(dict(seed=seed,policy=k,metric=metric,**ci(t[:,j])))
    save('exact_'+str(seed),res)
    meta('checks_exact_'+str(seed))
if args.task=='exact':
    exact()

def ct_check():
    """Explicitly integrate over all three CT codes, without Monte Carlo."""
    from human_worldmodel.trials import stroke_population as pop
    x,arms,site,y,par=trial()
    boot=Boot(site)
    z=pop.roots(np.where(x[:,0]<0,70,x[:,0]),x[:,1])
    for j in pop.STEPS[:-1]:
        z=pop.expand(z,pop.simplify(x[:,j],j),j)
    last=par['enrollment']['stages'][-1]
    assert last['j']==9==pop.STEPS[-1] and last['levels']==[0,1,2]
    q0,q1=map(lambda co:stroke.logistic(z@co),last['coefficients'])
    p=np.column_stack([q0,(1-q0)*q1,(1-q0)*(1-q1)])
    check(p.sum(1),1)
    assert (p>0).all()
    # Cross-check generator boundaries with each interval midpoint.
    risks=[]
    for j in range(3):
        u=np.full(x.shape,0.5)
        u[:,9]=p[:,:j].sum(1)+p[:,j]*.5
        prof=sc.complete(par['enrollment'],sc.prefix(x,'other_deficits'),u)
        check(prof[:,9],j)
        risks.append(stroke.forward(par['outcomes'],prof,*arms.T)[:,:3].sum(1))
    r=np.column_stack(risks)
    mu=(p*r).sum(1)
    gap=abs(r-mu[:,None])
    w=p*(gap==gap.min(1,keepdims=True));w/=w.sum(1,keepdims=True)
    labs=['no_scan','scan_no_visible_infarct','scan_visible_infarct']
    vals={}
    for j,name in enumerate(labs):
        vals[name+'.recorded_pct']=100.*(x[:,9]==j)
        vals[name+'.model_pct']=100*p[:,j]
        vals[name+'.nearest_pct']=100*w[:,j]
        vals[name+'.mean_risk_pct']=100*r[:,j]
        vals[name+'.mean_gap_pp']=100*gap[:,j]
        vals[name+'.middle_risk_pct']=100.*(r[:,j]==np.median(r,axis=1))
    vals['unknown_recorded_pct']=100.*(x[:,9]<0)
    vals['visible.selection_shift_pp']=100*(w[:,2]-p[:,2])
    vals['visible.selected_below_50pct']=100*w[:,2]*(p[:,2]<.5)
    vals['visible.selected_nonmodal_pct']=100*w[:,2]*(p[:,2]<p.max(1))
    vals['nearest_minus_mean_brier']=(((r-y[:,None])**2)*w).sum(1)-(mu-y)**2
    rows=[dict(metric=k,**ci(boot.avg(v))) for k,v in vals.items()]
    seen=(x[:,9]>=1)
    given=p[:,2]/(1-p[:,0])
    decision=(p[:,2]>p[:,1]).astype(float)
    avg=(r[:,1]*(1-given)+r[:,2]*given)
    check(decision,(abs(r[:,2]-avg)<abs(r[:,1]-avg)).astype(float))
    vals={'recorded_visible':x[:,9]==2, 'masked_all_model':p[:,2],'masked_all_nearest':w[:,2],
          'model_visible':given,'nearest_visible':decision,'change_in_nearest':decision-w[:,2],
          'change_in_shift':(decision-given)-(w[:,2]-p[:,2])}
    assert not np.any(p[:,2]==p[:,1])
    for k,a in vals.items():
        rows.append(dict(metric='recorded_scan_subset.'+k+'_pct',**ci(100*boot.avg(a*seen)/boot.avg(seen))))
    checks.update(subset_scanned=int(seen.sum()),probabilities_checked_by_interval_midpoints=True)
    save('ct_mechanism',rows)
    meta('checks_ct')
if args.task=='ct':
    ct_check()
