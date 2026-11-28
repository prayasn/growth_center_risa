import pandas as pd, math, json
base=pd.read_csv('analysis/baseline_by_campaign.csv').set_index('campaign_name')
S0=base.marketing_spend_inr; V0=base.verified_visitors; R0=base.registered_people; C0=base.confirmed_people
plan={'College Partnerships':95000,'Student Referrals':45000,'Campus Ambassadors':55000,'Paid Social':40000,'Creator Partners':0,'Community Groups':25000,'Organic Search':20000}
SHOW_GATE=20000
out={}
for name,(ep,epaid,pts,gate,wm) in {'downside':(0.4,0.6,0.0,0,1.0),'base':(0.6,0.6,0.04,30,1.0),'stretch':(0.8,0.6,0.08,60,1.5)}.items():
    rows=[]
    for c,sp in plan.items():
        e=epaid if c=='Paid Social' else ep
        f=(sp/S0[c])**e if sp>0 else 0
        rows.append(dict(campaign=c,spend25=int(S0[c]),vis25=int(V0[c]),cpv25=round(S0[c]/V0[c]),spend=sp,vis=round(V0[c]*f),reg=round(R0[c]*f),conf=round(C0[c]*f)))
    df=pd.DataFrame(rows)
    camp=df.vis.sum(); conf=df.conf.sum(); lift=round(conf*pts); walk=round(125*wm)
    total=camp+lift+gate+walk; spend=df.spend.sum()+SHOW_GATE
    out[name]=dict(table=df.to_dict('records'),campaign_visitors=int(camp),registrations=int(df.reg.sum()),confirmed=int(conf),showup_lift=lift,gate=gate,walkins=walk,total=int(total),spend=int(spend),cost_per_visitor=round(spend/total))
    print('==',name); print(df.to_string(index=False)); print({k:v for k,v in out[name].items() if k!='table'})
json.dump(out,open('analysis/model_out.json','w'),indent=1,default=int)
# peak gate
print('2025 peak hour 400 admissions; scale base', round(400*out['base']['total']/2050), 'stretch', round(400*out['stretch']['total']/2050))
