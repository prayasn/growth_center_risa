import sys; sys.path.insert(0,'analysis')
import pandas as pd, numpy as np
from rules import *
pd.set_option('display.width',250); pd.set_option('display.max_columns',40)
d=load('data/Attendee_Dataset_original.xlsx')
s=snapshot(d,'2025-04-20')
ppl=d['people']; ext=ppl[ppl.person_type=='external']
reg=d['registrations'].merge(ppl[['person_id','person_type']],on='person_id'); reg=reg[reg.person_type=='external'].merge(s['status'],on='registration_id')
vis=set(s['verified_external'].person_id)
reg['visited']=reg.person_id.isin(vis)
ev=pd.Timestamp('2025-04-12 10:00')
reg['days_before']=((ev-reg.registered_at).dt.total_seconds()/86400)
reg['lead_bucket']=pd.cut(reg.days_before,[0,7,14,28,42,56,100],labels=['0-7d','8-14d','15-28d','29-42d','43-56d','57+d'])
print('== show-up by registration lead time'); print(reg.groupby('lead_bucket',observed=True).agg(n=('person_id','size'),showup=('visited','mean')).round(3))
print(pd.crosstab(reg.lead_bucket,reg.campaign_name,values=reg.visited,aggfunc='mean').round(2))
reg['week']=reg.registered_at.dt.to_period('W-SUN')
print('== registrations per week'); print(reg.groupby('week').size().to_string())
print('== status x visited'); print(pd.crosstab(reg.status,reg.visited))
# engagement signals
ia=d['interactions']
for et in ['brochure_download','event_question_submitted','nurture_email_sent','nurture_email_opened','nurture_email_clicked','opted_out']:
    p=set(ia[ia.event_type==et].person_id); reg[et]=reg.person_id.isin(p)
print('== show-up by signal among registered (confirmed only)')
rc=reg[reg.status=='confirmed']
for et in ['brochure_download','event_question_submitted','nurture_email_sent','nurture_email_opened','nurture_email_clicked','opted_out']:
    g=rc.groupby(et).visited.agg(['size','mean']); print(et, g.round(3).to_dict())
print('== signal rates by campaign (registered)')
print(reg.groupby('campaign_name')[['brochure_download','event_question_submitted','nurture_email_sent','nurture_email_opened','nurture_email_clicked','opted_out']].mean().round(3))
# opt-outs across all identified
ia2=ia.merge(ppl[['person_id','first_campaign_name']],on='person_id')
oo=ia[ia.event_type=='opted_out'].person_id.nunique(); print('opted out people', oo)
print(ia[ia.event_type=='opted_out'].groupby('campaign_name').person_id.nunique())
print('nurture email sent by campaign', ia[ia.event_type=='nurture_email_sent'].groupby('campaign_name').person_id.nunique().to_dict())
# email timing vs opt-out
# unregistered L people signals
L=ext[ext.person_id.str.startswith('L')]
print('L by campaign', L.groupby('first_campaign_name').size().to_dict())
li=ia[ia.person_id.isin(L.person_id)]; print('L events', li.event_type.value_counts().to_dict())
# checkins day split and repeat
ve=s['verified_external']
pd_=ve.groupby('person_id').occurred_at.apply(lambda x: tuple(sorted(set(x.dt.date.astype(str)))))
print('visit days', pd_.value_counts().to_dict())
print('admissions by hour day1', ve[ve.occurred_at.dt.date.astype(str)=='2025-04-12'].occurred_at.dt.hour.value_counts().sort_index().to_dict())
ch=s['checkins']; ext_ch=ch[ch.person_type=='external']
nv=set(ext_ch.person_id)-vis; x=ext_ch[ext_ch.person_id.isin(nv)]; print('never verified ext people', len(nv), x.groupby(['result','verification']).person_id.nunique().to_dict())
# walk-in timing
w=ve[ve.campaign_id.isna()]; print('walkin days', w.drop_duplicates('person_id').occurred_at.dt.date.value_counts().to_dict(), 'manual share walkin', (w.source=='manual').mean())
# weekly spend & registrations per campaign -> marginal
dm=d['daily']; dm['week']=dm.activity_date.dt.to_period('W-SUN')
sp=dm.pivot_table(index='week',columns='campaign_name',values='marketing_spend_inr',aggfunc='sum').fillna(0)
rg=reg.pivot_table(index='week',columns='campaign_name',values='person_id',aggfunc='count').fillna(0)
print('== weekly spend'); print(sp.astype(int).to_string()); print('== weekly regs'); print(rg.astype(int).to_string())
