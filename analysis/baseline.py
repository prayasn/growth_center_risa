import sys; sys.path.insert(0,'analysis')
import pandas as pd, numpy as np, json
from rules import *
pd.set_option('display.width',250); pd.set_option('display.max_columns',40)
d=load('data/Attendee_Dataset_original.xlsx')
print('dupes removed', d['_dupes'])
END='2025-04-20'
print('TOTALS end', totals(d,END))
for dt in ['2025-02-15','2025-03-14','2025-03-15','2025-04-01','2025-04-10','2025-04-11','2025-04-12','2025-04-13']:
    print(dt, totals(d,dt))
bc=by_campaign(d,END)
bc['ctr']=bc.clicks/bc.impressions
bc['click_to_session']=bc.landing_page_sessions/bc.clicks
bc['ident_to_start']=bc.people_started_registration/bc.identified_people
bc['ident_to_reg']=bc.registered_people/bc.identified_people
bc['start_to_reg']=bc.registered_people/bc.people_started_registration
bc['reg_to_conf']=bc.confirmed_people/bc.registered_people
bc['reg_to_visit']=bc.verified_visitors/bc.registered_people
bc['conf_to_visit']=bc.verified_visitors/bc.confirmed_people
bc['cost_per_ident']=bc.marketing_spend_inr/bc.identified_people
bc['cost_per_reg']=bc.marketing_spend_inr/bc.registered_people
bc['cost_per_visit']=bc.marketing_spend_inr/bc.verified_visitors
bc['spend_share']=bc.marketing_spend_inr/bc.marketing_spend_inr.sum()
bc['visit_share']=bc.verified_visitors/bc.verified_visitors.sum()
print(bc.drop(columns=['owner_name']).round(3).T.to_string())
bc.to_csv('analysis/baseline_by_campaign.csv')
