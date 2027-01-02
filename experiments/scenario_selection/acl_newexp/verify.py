"""Independent arithmetic and consistency checks on aggregate outputs."""
from pathlib import Path
import csv,json,math
root=Path(__file__).parent/'results'
def read(name):
    rows=list(csv.DictReader((root/(name+'.csv')).open()))
    assert rows
    for r in rows:
        if 'lo' in r:assert float(r['lo'])<=float(r['hi'])
        assert all(v and v.lower() not in ['nan','inf','-inf'] for v in r.values())
    return rows
def same(x,y):
    assert math.isclose(float(x),float(y),abs_tol=1e-7), (x,y)
for name in ['ist_731421','ist_4753802','support_ridge','support_tree']:
    fields=read('fields_'+name)
    for r in read('error_'+name):
        rows=[f for f in fields if f['policy']==r['policy']]
        denom=2 if 'support' in name else 14
        assert len(rows)==(8 if denom==2 else 14)
        same(sum(abs(float(t['selected_pct'])-float(t['recorded_pct'])) for t in rows)/denom,r['error_pp'])
        same(sum(float(t['estimate']) for t in rows)/denom,r['estimate'])
        same(float(r['error_pp'])-float(r['bank_error_pp']),r['estimate'])
        same(sum(float(t['estimate'])>1e-8 for t in rows),r['farther'])
    read('contrasts_'+name)
for seed in ['731421','4753802']:
    bands=read('bands_'+seed)
    x={(r['band_pp'],r['metric']):float(r['estimate']) for r in bands}
    for a in ['0.5','1.0','2.0','5.0']:
        assert x[a,'composite_range_pp']<=2*float(a)
        assert x[a,'mean_pair_mortality_gap_pp']<=x[a,'mortality_range_pp']<=x[a,'max_tv_pp']
        assert x[a,'pair_mortality_gap_ge10_pct']<=x[a,'bank_mortality_range_ge10_pct']
        same(x[a,'coverage_pct'],100*int(next(r['eligible'] for r in bands if r['band_pp']==a))/6051)
    exact={(r['policy'],r['metric']):float(r['estimate']) for r in read('exact_'+seed)}
    for m in ['sorted','anchor']:
        same(exact[m,'composite_RMS_pp'],0)
        same(exact[m,'mortality_RMS_pp'],exact[m,'dependence_RMS_pp'])
    for k in set(m for _,m in exact): same(exact['sorted',k]-exact['anchor',k],exact['sorted_minus_anchor',k])
    stages={(r['stage'],r['subset'],r['policy'],r['metric']):float(r['estimate']) for r in read('stages_'+seed)}
    for (st,g,k,t),v in stages.items():
        if t=='pooled_abs_shift_pp': assert v<=stages[st,g,k,'within_abs_shift_pp']+1e-7
        if k in ['anchor','sorted'] and t=='outcome_Brier':same(v,stages[st,g,'bank',t])
        if st=='scan' and t=='outcome_Brier':same(v,0.1783760333)
    for r in read('stage_changes_'+seed):
        st,g,k,t,vs=[r[f] for f in ['stage','subset','policy','metric','vs']]
        ref=stages[vs,g,k,t] if vs=='age_sex' else stages[st,g,vs,t]
        same(stages[st,g,k,t]-ref,r['estimate'])
    f=read('stage_fields_'+seed)
    for r in f:same(float(r['display_pct'])-float(r['bank_pct']),r['estimate'])
ct={r['metric']:float(r['estimate']) for r in read('ct_mechanism')}
for m in ['recorded_pct','model_pct','nearest_pct','middle_risk_pct']:
    same(sum(ct[k+'.'+m] for k in ['no_scan','scan_no_visible_infarct','scan_visible_infarct']),100)
assert len(list(root.glob('checks*.json')))==8
for f in root.glob('checks*.json'):
    assert all(v is not False for k,v in json.loads(f.read_text()).items() if k!='checked_finite_Brier_vs_reference')
print('Verified all aggregate outputs and contrasts.')
