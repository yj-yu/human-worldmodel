"""Make the fixed-run research brief and four standalone vector figures."""
from pathlib import Path
import csv,textwrap
import matplotlib
matplotlib.use('Agg')
from matplotlib import pyplot as plt
from matplotlib.backends.backend_pdf import PdfPages
from matplotlib.lines import Line2D
from matplotlib.patches import Rectangle
from matplotlib.transforms import Bbox
import numpy as np
plt.rcParams.update({'font.family':'DejaVu Sans','pdf.fonttype':42,'axes.spines.top':False,'axes.spines.right':False})
root=Path(__file__).parent
dest=root/'figures';dest.mkdir(exist_ok=True)
navy='#162C43'; teal='#007D72'; orange='#BE491D'; grey='#506479'; border='#D6DFE5'; tint='#EDF5F4'
def rows(name):
    return list(csv.DictReader((root/'results'/(name+'.csv')).open()))
def T(x,y,s,size=10,c=navy,bold=False,align='left'):
    return fig.text(x,y,s,fontsize=size,color=c,ha=align,va='top',weight='bold' if bold else 'normal',linespacing=1.38)
def L(y):
    fig.add_artist(Line2D([.073,.927],[y,y],transform=fig.transFigure,color=border,lw=.75))
def page(n,tag,title,lead):
    global fig
    fig=plt.figure(figsize=(8.3,10.8),facecolor='white')
    T(.073,.951,'VIRTUAL PATIENT SELECTION     /     '+tag.upper(),9,teal,True)
    T(.927,.951,f'{n:02d}   /   04',9,grey,True,'right')
    L(.925)
    T(.073,.901,title,20.3,navy,True)
    T(.073,.855,lead,10.7,grey)
    L(.066)
    T(.073,.051,'Exploratory analysis   /   IST v2 and UCI SUPPORT2   /   4,000 paired bootstrap replicates',8,grey)
    T(.927,.051,'JAN 2027',8,teal,True,'right')
def table(y,cols,data,xs,step=.0335):
    for j,s in enumerate(cols):T(xs[j],y,s,8.8,teal,True,'right' if j else 'left')
    L(y-.020)
    for i,row in enumerate(data):
        yy=y-.030-i*step
        for j,s in enumerate(row):T(xs[j],yy,s,9.5,navy,j==0,'right' if j else 'left')
        L(yy-.022)
def call(y,header,body):
    fig.add_artist(Rectangle((.073,y-.103),.854,.103,facecolor=tint,edgecolor='none',transform=fig.transFigure))
    T(.09,y-.013,header,10,teal,True)
    T(.09,y-.039,body,9.35)
def chart(x,y,w,h):
    ax=fig.add_axes([x,y,w,h])
    ax.tick_params(labelsize=8.5,colors=grey,length=0,pad=5)
    ax.set_axisbelow(True)
    ax.spines['left'].set_visible(False)
    ax.spines['bottom'].set_color(border)
    return ax
def save(name,lower=.494,upper=.791):
    fig.savefig(dest/(name+'.pdf'),bbox_inches=Bbox.from_extents(.055*8.3,lower*10.8,.947*8.3,upper*10.8))
    pdf.savefig(fig)
    plt.close(fig)
def title(ax,s):
    ax.set_title(s,loc='left',fontsize=10,pad=11,color=navy,fontweight='bold')
def curves(ax,values,labels,xticks,colors,lim):
    ax.grid(axis='y',color=border,lw=.65)
    ax.set_xticks(np.arange(len(xticks)),xticks)
    ax.set_ylim(*lim);ax.set_xlim(-.13,len(xticks)-.86)
    for j,(v,label,c) in enumerate(zip(values,labels,colors)):
        ax.plot(v,lw=2,ms=5,marker=['o','s','^'][j],color=c,label=label)
    ax.legend(loc='best',fontsize=7.9,frameon=True,facecolor='white',framealpha=.93,edgecolor='none',labelcolor=navy)
with PdfPages(root/'selection_results.pdf',metadata={'Title':'Which virtual patient represents a risk score? Three CPU studies'}) as pdf:
    page(1,'01   /   Recorded findings','Selection can amplify existing errors',
         'We compared the prevalence of displayed findings with the original records. In both\ncohorts, choosing a single consensus case produced the largest discrepancy.')
    methods=['bank','nearest','consensus','anchor','sorted']
    labels=['All candidates','Nearest risk','Consensus','Anchor pair','Sorted pair']
    source=[]
    for i,(file,head,limit) in enumerate([('ist_731421','IST     Mean absolute error (pp)',27),('support_ridge','SUPPORT2     Diagnosis TV × 100',74)]):
        a={r['policy']:r for r in rows('error_'+file)};source.append(a)
        ax=chart([.248,.614][i],.55,.292,.188)
        title(ax,head)
        v=[float(a[m]['error_pp']) for m in methods]
        ax.set_yticks(range(5),labels if not i else ['']*5)
        ax.set_xlim(0,limit);ax.set_ylim(4.6,-.6);ax.grid(axis='x',color=border,lw=.6)
        ax.barh(range(5),v,height=.52,color=[grey,orange,orange,navy,teal])
        for k,val in enumerate(v):ax.text(val+.018*limit,k,f'{val:.2f}',va='center',fontsize=8.5,color=navy)
    T(.073,.509,'Change in error relative to all candidates',12,navy,True)
    def change(a,m):
        r=a[m]
        return f"{float(r['estimate']):+.2f}   [{float(r['lo']):.2f}, {float(r['hi']):.2f}]".replace('-','−')
    table(.466,['Selection','IST, pp   [95% CI]','SUPPORT2, TV × 100   [95% CI]'],
          [[l,change(source[0],m),change(source[1],m)] for l,m in zip(labels[1:],methods[1:])],[.073,.546,.924])
    call(.29,'The comparison between the two weighted pairs depends on the cohort.',
         'Sorted reduced error relative to anchor by 1.32 pp in IST (95% CI 0.72 to 1.39).\nIn SUPPORT2 the difference was −0.42 TV points (95% CI −2.41 to 1.09).')
    T(.073,.165,'IST averages absolute prevalence errors over 14 indicators in 6,051 records. SUPPORT2 uses half the\nsum of absolute errors over eight diagnoses in 2,907 stays, with logistic risk scores. We count each\ndisplay slot equally. Cohort agreement cannot establish accuracy for each patient. Bootstrap units\nare hospital identifiers in IST and people in SUPPORT2. Intervals are pointwise.',8.7,grey)
    save('01_recorded_error',.516,.784)
    page(2,'02   /   Composite outcomes','One risk score allows different prognoses',
         'In IST, 6,049 of 6,051 banks contained at least two candidates within ±1 percentage\npoint of the mean risk of death or dependence. Mortality alone varied substantially.')
    b={(float(r['band_pp']),r['metric']):r for r in rows('bands_731421')}
    eps=[.5,1.,2.,5.]
    def series(metric):return [float(b[e,metric]['estimate']) for e in eps]
    for i,(head,keys,lab,ylim) in enumerate([
        ('Mortality spread (pp)',['mortality_range_pp','mean_pair_mortality_gap_pp'],['Mean range','Mean pair gap'],(0,21)),
        ('Mortality gap of at least 10 pp (%)',['bank_mortality_range_ge10_pct','pair_mortality_gap_ge10_pct'],['Any pair exists','Uniform pair'],(0,90))]):
        ax=chart([.123,.564][i],.561,.349,.175)
        title(ax,head);curves(ax,[series(k) for k in keys],lab,['±0.5','±1','±2','±5'],[orange,teal],ylim)
        ax.set_xlabel('Composite risk window (pp)',fontsize=8.7,color=grey)
    T(.073,.488,'Even exact agreement on the composite leaves a gap',12,navy,True)
    ex={(r['policy'],r['metric']):r for r in rows('exact_731421')}
    tab=[]
    for k,l in [('composite_RMS_pp','Composite RMS, pp'),('mortality_RMS_pp','Mortality RMS, pp'),('mean_tv_pp','Five-state TV × 100'),('mortality_abs_gap_ge10_pct','Mortality gap ≥10 pp, %')]:
        tab.append([l,*[f"{float(ex[m,k]['estimate']):.2f}" for m in ['anchor','sorted']]])
    table(.451,['Discrepancy from the full bank','Anchor pair','Sorted pair'],tab,[.073,.68,.924])
    call(.277,'At ±1 pp, the choice of denominator matters.',
         'A gap of at least 10 pp was possible in 42.02% of eligible banks. The mean probability\nfor two uniformly drawn candidates was 6.42%. The second seed gave 42.24% and 6.35%.')
    T(.073,.155,'Top panels compare two individual candidates within the window. Wider windows also admit more pairs.\nThe table instead compares each weighted display with the bank mean over all 6,051 records. Sorted\nincreased mortality RMS by 1.14 pp (95% CI 1.10 to 1.18). All gaps compare model predictions. No\nobserved mortality difference or change in clinical management was measured.',8.65,grey)
    save('02_outcome_spread',.502,.784)
    page(3,'03   /   Information availability','More observations improve forecasts',
         'As the number of known fields rose from 2 to 12, the Brier score improved. The shift\nin the remaining findings shrank after pooling, but persisted within individual records.')
    a={(int(r['known']),r['policy'],r['metric'],r['subset']):float(r['estimate']) for r in rows('stages_731421')}
    steps=[2,8,9,12]
    def vec(m,k):return [a[n,m,k,'common4'] for n in steps]
    ax=chart(.145,.561,.332,.175)
    title(ax,'Six-month Brier score')
    curves(ax,[vec('bank','outcome_Brier')],['Bank mean'],steps,[navy],(.18,.22))
    ax.set_xlabel('Known fields',fontsize=9,color=grey)
    ax=chart(.558,.561,.348,.175)
    title(ax,'Nearest selection shift (pp)')
    curves(ax,[vec('nearest',k) for k in ['within_abs_shift_pp','pooled_abs_shift_pp']],['Within records','After pooling'],steps,[orange,teal],(0,41))
    ax.set_xlabel('Known fields',fontsize=9,color=grey)
    T(.073,.489,'Mean absolute shift within records for four common hidden findings',11,navy,True)
    stages=['Age and sex','+ History and BP','+ Consciousness','+ Motor signs']
    table(.45,['Information available','Known','Nearest','Anchor','Sorted'],[[stages[i],str(n),*[f"{a[n,m,'within_abs_shift_pp','common4']:.2f}" for m in ['nearest','anchor','sorted']]] for i,n in enumerate(steps)],[.073,.448,.615,.77,.924])
    call(.275,'Pooling conceals shifts in opposite directions.',
         'From 2 to 12 fields, the nearest rule’s pooled shift fell by 3.85 pp (95% CI 3.12 to 4.55).\nThe within-record shift rose by 0.66 pp (95% CI 0.22 to 1.09).')
    T(.073,.153,'We tracked language, visual field and spatial deficits plus visible CT infarct. The shift compares the\nprobability of showing a finding with its candidate frequency. Taking absolute values before pooling\nprevents cancellation. It measures fidelity to the bank. It does not measure a patient’s probability of\nreceiving a wrong diagnosis. CT alone remains hidden at 17 fields. At 18 fields, Brier is 0.17838.',8.65,grey)
    save('03_observation_stages',.502,.784)
    page(4,'03B   /   CT sensitivity analysis','What changes when scan status is known?',
         'When CT was the only hidden field, the model assigned 32.17% probability on average\nto visible infarct. The closest-risk rule selected that state for 99.49% of records.')
    ct={r['metric']:float(r['estimate']) for r in rows('ct_mechanism')}
    ax=chart(.139,.557,.772,.18)
    keys=['no_scan','scan_no_visible_infarct','scan_visible_infarct']
    title(ax,'CT states across 6,051 IST records (%)')
    ax.set_xticks(range(3),['No CT','CT, no visible infarct','CT, visible infarct'])
    ax.set_ylim(0,117);ax.set_yticks([0,25,50,75,100]);ax.grid(axis='y',color=border,lw=.65)
    for j,(k,label,col) in enumerate([('recorded_pct','Recorded',grey),('model_pct','Model',teal),('nearest_pct','Nearest',orange)]):
        val=[ct[z+'.'+k] for z in keys]
        bars=ax.bar(np.arange(3)+.237*(j-1),val,width=.219,label=label,color=col)
        ax.bar_label(bars,fmt='%.1f',fontsize=8,padding=2,color=navy)
    ax.legend(loc='upper left',fontsize=8.3,labelcolor=navy,frameon=False,ncol=3)
    T(.073,.496,'Why this happens',12,navy,True)
    T(.073,.465,'For every record, the fitted model put the visible-infarct state between the other\ntwo states in predicted risk. It was usually closest to the weighted mean even when\nit was not the most probable state. All three possibilities were evaluated directly.',9.9)
    T(.073,.385,'Same 4,010 people with a recorded scan',11.6,navy,True)
    table(.348,['Visible infarct (%)','Recorded','Model','Nearest'],[
        ['Entire CT code hidden','48.03','34.16','99.33'],
        ['Scan disclosed, result hidden','48.03','48.20','44.06']],[.073,.587,.754,.924])
    call(.241,'The encoding and masking choice matters.',
         'Disclosing that a scan was performed lowered nearest selection of visible infarct by\n55.26 pp (95% CI 51.38 to 58.93). The result depends on this three-state model.')
    T(.073,.117,'Post hoc check. The 256-candidate runs selected visible infarct in 99.21% and 99.09% of all records.\nThe exact calculation above removes sampling variability. These associations do not estimate a CT effect.',8.6,grey)
    save('04_ct_mechanism',.513,.784)
