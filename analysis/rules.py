"""Counting rules for the CampusFest attendee dataset.

Read-only: the source workbook is never modified. Every rule below comes from the
dataset's own "Read me" and "Field guide" sheets, except where marked CHOICE.

Rules
R1  Exact repeated source IDs are import copies and count once
    (activity_id, interaction_id, history_id, event_id).
R2  A selected date means the end of that day in Asia/Kolkata. Nothing with a
    timestamp after that cut-off is visible (no later outcome in an earlier snapshot).
R3  Registration status on a date = latest history version with effective_at <= cut-off.
R4  Verified attendance = check-in with result 'admitted' AND verification 'verified'.
R5  Attendance targets count distinct EXTERNAL people; internal/staff/test are excluded.
R6  A person is counted once, however many registrations, status versions or
    admission events they have.
R7  Targets in force on a date = latest target version with effective_at <= cut-off.
R8  Spend = sum of net posted amounts (credits are negative) with activity_date <= date.
R9  Daily reach / impressions / sessions / starts are anonymous event counts; they are
    summed as activity volume only, never treated as unique people.
CHOICE A1  Campaign attribution = the campaign recorded on the person's registration
    (equal to first-touch campaign in this data). Walk-ins with no campaign are counted in
    totals but not credited to any campaign.
"""
import pandas as pd

SHEETS = {
    "event": "Event", "targets": "Targets", "campaigns": "Campaigns",
    "daily": "Daily Marketing", "people": "People", "interactions": "Interest and Engagement",
    "registrations": "Registrations", "history": "Registration History", "checkins": "Check-ins",
}
ID_COL = {"daily": "activity_id", "interactions": "interaction_id",
          "history": "history_id", "checkins": "event_id",
          "people": "person_id", "registrations": "registration_id"}


def load(path):
    xl = pd.ExcelFile(path)
    raw = {k: xl.parse(v) for k, v in SHEETS.items()}
    clean = {}
    dupes = {}
    for k, df in raw.items():
        if k in ID_COL:
            n = len(df)
            df = df.drop_duplicates(ID_COL[k])            # R1
            dupes[k] = n - len(df)
        clean[k] = df.reset_index(drop=True)
    clean["_dupes"] = dupes
    clean["_raw_rows"] = {k: len(v) for k, v in raw.items()}
    return clean


def cutoff(date):
    return pd.Timestamp(date).normalize() + pd.Timedelta(hours=23, minutes=59, seconds=59)  # R2


def snapshot(d, date):
    c = cutoff(date)
    day = pd.Timestamp(date).normalize()
    s = {}
    s["daily"] = d["daily"][d["daily"].activity_date <= day]                     # R2, R8
    ppl = d["people"]
    s["people"] = ppl[ppl.first_seen_at <= c]
    s["interactions"] = d["interactions"][d["interactions"].occurred_at <= c]
    s["registrations"] = d["registrations"][d["registrations"].registered_at <= c]
    h = d["history"][d["history"].effective_at <= c]
    s["status"] = (h.sort_values(["effective_at", "history_id"])
                     .groupby("registration_id").tail(1)[["registration_id", "status", "effective_at"]])  # R3
    ch = d["checkins"][d["checkins"].occurred_at <= c]
    ch = ch.merge(ppl[["person_id", "person_type"]], on="person_id", how="left")
    s["checkins"] = ch
    s["verified_external"] = ch[(ch.result == "admitted") & (ch.verification == "verified")
                                & (ch.person_type == "external")]                 # R4, R5
    t = d["targets"][d["targets"].effective_at <= c].sort_values("effective_at")
    s["target"] = t.iloc[-1] if len(t) else None                                  # R7
    s["cutoff"] = c
    return s


def totals(d, date):
    s = snapshot(d, date)
    ppl_ext = s["people"][s["people"].person_type == "external"]
    reg = s["registrations"].merge(d["people"][["person_id", "person_type"]], on="person_id")
    reg_ext = reg[reg.person_type == "external"]
    st = reg_ext.merge(s["status"], on="registration_id", how="left")
    out = {
        "identified_external_people": ppl_ext.person_id.nunique(),
        "registered_external_people": reg_ext.person_id.nunique(),             # R6
        "status_counts": st.status.value_counts().to_dict(),
        "confirmed_external_people": st[st.status == "confirmed"].person_id.nunique(),
        "verified_external_visitors": s["verified_external"].person_id.nunique(),  # R6
        "spend_inr": int(s["daily"].marketing_spend_inr.sum()),
    }
    t = s["target"]
    if t is not None:
        out.update(target_version=t.target_version,
                   identified_goal=int(t.identified_external_people_goal),
                   registration_goal=int(t.registration_goal),
                   visitors_goal=int(t.unique_external_visitors_goal),
                   budget_inr=int(t.marketing_budget_inr))
    return out


def by_campaign(d, date):
    s = snapshot(d, date)
    camp = d["campaigns"][["campaign_id", "campaign_name", "channel", "owner_name"]].set_index("campaign_id")
    daily = s["daily"].groupby("campaign_id")[["impressions", "clicks", "reported_reach",
        "landing_page_sessions", "registration_starts", "marketing_spend_inr"]].sum()
    ppl = s["people"]
    ident = ppl[ppl.person_type == "external"].groupby("first_campaign_id").person_id.nunique().rename("identified_people")
    ia = s["interactions"]
    started = ia[ia.event_type == "registration_start"].groupby("campaign_id").person_id.nunique().rename("people_started_registration")
    reg = s["registrations"].merge(d["people"][["person_id", "person_type"]], on="person_id")
    reg = reg[reg.person_type == "external"].merge(s["status"], on="registration_id", how="left")
    regd = reg.groupby("campaign_id").person_id.nunique().rename("registered_people")
    conf = reg[reg.status == "confirmed"].groupby("campaign_id").person_id.nunique().rename("confirmed_people")
    canc = reg[reg.status == "cancelled"].groupby("campaign_id").person_id.nunique().rename("cancelled_people")
    wait = reg[reg.status == "waitlisted"].groupby("campaign_id").person_id.nunique().rename("waitlisted_people")
    ve = s["verified_external"].drop_duplicates("person_id")
    att = ve.groupby("campaign_id").person_id.nunique().rename("verified_visitors")   # A1
    out = camp.join([daily, ident, started, regd, conf, canc, wait, att]).fillna(0)
    for col in out.columns:
        if col not in ("campaign_name", "channel", "owner_name"):
            out[col] = out[col].astype(int)
    return out
