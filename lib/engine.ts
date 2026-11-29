// CampusFest Growth Center — metrics engine.
// Pure functions over the raw source rows. The dashboard, the planner and the AI copilot all call
// these same functions, so a number on screen and a number in a copilot answer cannot disagree.
//
// Counting rules (from the dataset's Read me / Field guide):
//  R1 Exact repeated source IDs are import copies: count once.
//  R2 A selected date = end of that day in IST; nothing later is visible (no leakage).
//  R3 Registration status on a date = latest history version at or before the cut-off.
//  R4 Verified attendance = check-in with result 'admitted' AND verification 'verified'.
//  R5 Targets count distinct EXTERNAL people; internal / staff / test are excluded.
//  R6 A person counts once, however many registrations, status versions or admissions.
//  R7 Targets in force = latest target version effective at or before the cut-off.
//  R8 Spend = net posted amounts (credits negative) with activity_date on or before the date.
//  R9 Reach / impressions / sessions are anonymous event counts, never unique people.
//  A1 (choice) Campaign attribution = campaign recorded on the registration / check-in.
//     Walk-ins without a campaign count in totals, not in any campaign.

import { Settings, mergeSettings } from './defaults';

export type Row = Record<string, any>;
export interface Raw {
  event: Row[]; targets: Row[]; campaigns: Row[]; daily_marketing: Row[]; people: Row[];
  interactions: Row[]; registrations: Row[]; registration_history: Row[]; checkins: Row[];
  tasks?: Row[]; settings?: Partial<Settings> | null;
}

const ID_KEY: Record<string, string> = {
  daily_marketing: 'activity_id', interactions: 'interaction_id', registration_history: 'history_id',
  checkins: 'event_id', people: 'person_id', registrations: 'registration_id', campaigns: 'campaign_id',
};

export interface Prepared {
  raw: Raw;
  event: Row; settings: Settings;
  targets: Row[]; campaigns: Row[]; daily: Row[]; people: Row[]; interactions: Row[];
  registrations: Row[]; history: Row[]; checkins: Row[]; tasks: Row[];
  dupes: Record<string, number>;
  personType: Map<string, string>;
  campaignName: Map<string, string>;
}

function dedupe(rows: Row[], key: string): [Row[], number] {
  const seen = new Set<string>(); const out: Row[] = []; let d = 0;
  for (const r of rows) {
    const k = r[key];
    if (k === null || k === undefined || k === '') { out.push(r); continue; }
    if (seen.has(k)) { d++; continue; }
    seen.add(k); out.push(r);
  }
  return [out, d];
}
const num = (v: any) => (v === null || v === undefined || v === '' ? 0 : Number(v));
const ts = (v: any) => (v ? String(v).replace(' ', 'T') : '');

export function prepare(raw: Raw): Prepared {
  const dupes: Record<string, number> = {};
  const dd = (name: keyof Raw, key: string) => {
    const [rows, d] = dedupe((raw[name] as Row[]) || [], key); dupes[name as string] = d; return rows;
  };
  const people = dd('people', 'person_id');
  const personType = new Map<string, string>();
  for (const p of people) personType.set(p.person_id, p.person_type);
  const campaigns = dd('campaigns', 'campaign_id');
  const campaignName = new Map<string, string>();
  for (const c of campaigns) campaignName.set(c.campaign_id, c.campaign_name);
  // fill names from the campaigns / people tables when the loader skipped them
  const ownerOf = new Map<string, string>(campaigns.map(c => [c.campaign_id, c.owner_name]));
  const named = (rows: Row[]) => rows.map(r => (r.campaign_id && r.campaign_name === undefined ? { ...r, campaign_name: campaignName.get(r.campaign_id) ?? null, owner_name: r.owner_name ?? ownerOf.get(r.campaign_id) ?? null } : r));
  for (const p of people) if (p.first_campaign_id && p.first_campaign_name === undefined) p.first_campaign_name = campaignName.get(p.first_campaign_id) ?? null;
  return {
    raw, event: (raw.event || [])[0] || {}, settings: mergeSettings(raw.settings),
    targets: [...(raw.targets || [])].sort((a, b) => ts(a.effective_at).localeCompare(ts(b.effective_at))),
    campaigns, daily: named(dd('daily_marketing', 'activity_id')), people,
    interactions: named(dd('interactions', 'interaction_id')), registrations: named(dd('registrations', 'registration_id')),
    history: dd('registration_history', 'history_id'), checkins: named(dd('checkins', 'event_id')),
    tasks: raw.tasks || [], dupes, personType, campaignName,
  };
}

// ---------- dates ----------
export const cutoff = (d: string) => `${d}T23:59:59`;
const dayNum = (d: string) => Math.floor(Date.parse(d.slice(0, 10) + 'T00:00:00Z') / 864e5);
const fromDayNum = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10);
export const addDays = (d: string, k: number) => fromDayNum(dayNum(d) + k);
const weekStart = (d: string) => { const n = dayNum(d); const dow = (new Date(n * 864e5).getUTCDay() + 6) % 7; return fromDayNum(n - dow); };
export function defaultAsOf(P: Prepared): string { return String(P.event.history_end || '').slice(0, 10) || new Date().toISOString().slice(0, 10); }
export const eventStartDate = (P: Prepared) => String(P.event.event_starts_at || '').slice(0, 10);
export const eventEndDate = (P: Prepared) => String(P.event.event_ends_at || '').slice(0, 10);

// ---------- snapshot ----------
export interface Snapshot {
  asOf: string; c: string; daily: Row[]; people: Row[]; interactions: Row[];
  regs: Row[];               // external registrations with latest status (enriched)
  regsAll: Row[];            // all registrations visible
  checkins: Row[];           // visible check-ins with person_type
  verified: Row[];           // admitted + verified + external
  visitorIds: Set<string>;
  target: Row | null;
}

export function snapshot(P: Prepared, asOf: string): Snapshot {
  const c = cutoff(asOf);
  const daily = P.daily.filter(r => String(r.activity_date).slice(0, 10) <= asOf);
  const people = P.people.filter(r => ts(r.first_seen_at) <= c);
  const interactions = P.interactions.filter(r => ts(r.occurred_at) <= c);
  const regsAll = P.registrations.filter(r => ts(r.registered_at) <= c);
  const latest = new Map<string, Row>();
  for (const h of P.history) {
    if (ts(h.effective_at) > c) continue;
    const prev = latest.get(h.registration_id);
    if (!prev || ts(h.effective_at) > ts(prev.effective_at) ||
        (ts(h.effective_at) === ts(prev.effective_at) && String(h.history_id) > String(prev.history_id))) latest.set(h.registration_id, h);
  }
  const checkins: Row[] = P.checkins.filter(r => ts(r.occurred_at) <= c).map(r => ({ ...r, person_type: P.personType.get(r.person_id) ?? 'unknown' }));
  const verified = checkins.filter(r => r.result === 'admitted' && r.verification === 'verified' && r.person_type === 'external');
  const visitorIds = new Set(verified.map(r => r.person_id));
  const regs = regsAll
    .map(r => ({ ...r, person_type: P.personType.get(r.person_id) ?? 'unknown', status: latest.get(r.registration_id)?.status ?? null, visited: visitorIds.has(r.person_id) }))
    .filter(r => r.person_type === 'external');
  const tgts = P.targets.filter(t => ts(t.effective_at) <= c);
  return { asOf, c, daily, people, interactions, regs, regsAll, checkins, verified, visitorIds, target: tgts.length ? tgts[tgts.length - 1] : null };
}

const uniq = (rows: Row[], k: string) => new Set(rows.map(r => r[k])).size;
const sum = (rows: Row[], k: string) => rows.reduce((s, r) => s + num(r[k]), 0);
const ratio = (a: number, b: number) => (b ? a / b : null);
const round = (x: number | null, d = 1) => (x === null || !isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);

// ---------- totals ----------
export function totals(P: Prepared, asOf: string) {
  const S = snapshot(P, asOf);
  const ext = S.people.filter(p => p.person_type === 'external');
  const statusCounts: Record<string, number> = {};
  for (const r of S.regs) { const k = r.status ?? 'no status yet'; statusCounts[k] = (statusCounts[k] || 0) + 1; }
  const registered = uniq(S.regs, 'person_id');
  const confirmed = uniq(S.regs.filter(r => r.status === 'confirmed'), 'person_id');
  const visitors = S.visitorIds.size;
  const campaignVisitors = new Set(S.verified.filter(r => r.campaign_id).map(r => r.person_id)).size;
  const spend = sum(S.daily, 'marketing_spend_inr');
  const t = S.target;
  return {
    as_of: asOf,
    identified_external_people: uniq(ext, 'person_id'),
    registered_external_people: registered,
    confirmed_external_people: confirmed,
    registration_status_counts: statusCounts,
    verified_external_visitors: visitors,
    visitors_from_campaigns: campaignVisitors,
    walk_in_or_unattributed_visitors: visitors - campaignVisitors,
    marketing_spend_inr: spend,
    activity: { reported_reach: sum(S.daily, 'reported_reach'), impressions: sum(S.daily, 'impressions'), clicks: sum(S.daily, 'clicks'),
      landing_page_sessions: sum(S.daily, 'landing_page_sessions'), registration_starts_events: sum(S.daily, 'registration_starts') },
    target: t ? {
      version: t.target_version, effective_at: t.effective_at,
      identified_goal: num(t.identified_external_people_goal), registration_goal: num(t.registration_goal),
      visitors_goal: num(t.unique_external_visitors_goal), budget_inr: num(t.marketing_budget_inr),
    } : null,
    vs_target: t ? {
      identified_pct: round(100 * uniq(ext, 'person_id') / num(t.identified_external_people_goal)),
      registered_pct: round(100 * registered / num(t.registration_goal)),
      visitors_pct: round(100 * visitors / num(t.unique_external_visitors_goal)),
      budget_used_pct: round(100 * spend / num(t.marketing_budget_inr)),
    } : null,
  };
}

// ---------- per campaign ----------
export function byCampaign(P: Prepared, asOf: string) {
  const S = snapshot(P, asOf);
  const out = P.campaigns.map(c => {
    const id = c.campaign_id;
    const d = S.daily.filter(r => r.campaign_id === id);
    const identified = uniq(S.people.filter(p => p.person_type === 'external' && p.first_campaign_id === id), 'person_id');
    const started = uniq(S.interactions.filter(i => i.campaign_id === id && i.event_type === 'registration_start'), 'person_id');
    const regs = S.regs.filter(r => r.campaign_id === id);
    const registered = uniq(regs, 'person_id');
    const confirmed = uniq(regs.filter(r => r.status === 'confirmed'), 'person_id');
    const cancelled = uniq(regs.filter(r => r.status === 'cancelled'), 'person_id');
    const waitlisted = uniq(regs.filter(r => r.status === 'waitlisted'), 'person_id');
    const visitors = new Set(S.verified.filter(r => r.campaign_id === id).map(r => r.person_id)).size;
    const spend = sum(d, 'marketing_spend_inr');
    return {
      campaign_id: id, campaign_name: c.campaign_name, channel: c.channel, owner_name: c.owner_name, status: c.status ?? 'active',
      spend_inr: spend, impressions: sum(d, 'impressions'), clicks: sum(d, 'clicks'), reported_reach: sum(d, 'reported_reach'),
      landing_page_sessions: sum(d, 'landing_page_sessions'), registration_start_events: sum(d, 'registration_starts'),
      identified_people: identified, people_started_registration: started, registered_people: registered,
      confirmed_people: confirmed, cancelled_people: cancelled, waitlisted_people: waitlisted, verified_visitors: visitors,
      ctr_pct: round(100 * (ratio(sum(d, 'clicks'), sum(d, 'impressions')) ?? NaN)),
      identified_to_registered_pct: round(100 * (ratio(registered, identified) ?? NaN)),
      registered_to_confirmed_pct: round(100 * (ratio(confirmed, registered) ?? NaN)),
      showup_pct: round(100 * (ratio(visitors, registered) ?? NaN)),
      confirmed_to_visit_pct: round(100 * (ratio(visitors, confirmed) ?? NaN)),
      cost_per_identified_inr: round(ratio(spend, identified), 0),
      cost_per_registration_inr: round(ratio(spend, registered), 0),
      cost_per_visitor_inr: round(ratio(spend, visitors), 0),
    };
  });
  const totSpend = out.reduce((s, r) => s + r.spend_inr, 0);
  const totVis = out.reduce((s, r) => s + r.verified_visitors, 0);
  return out.map(r => ({ ...r, share_of_spend_pct: round(100 * (ratio(r.spend_inr, totSpend) ?? NaN)), share_of_campaign_visitors_pct: round(100 * (ratio(r.verified_visitors, totVis) ?? NaN)) }));
}

// ---------- weekly + scale / change / stop ----------
export function targetCprAt(P: Prepared, campaign: Row, date: string): { value: number | null; source: string } {
  if (campaign.target_cpr_inr !== null && campaign.target_cpr_inr !== undefined && campaign.target_cpr_inr !== '')
    return { value: Number(campaign.target_cpr_inr), source: 'campaign setting' };
  const c = cutoff(date);
  const t = P.targets.filter(x => ts(x.effective_at) <= c).pop() || P.targets[0];
  if (!t || !num(t.registration_goal)) return { value: null, source: 'no target' };
  return { value: num(t.marketing_budget_inr) / num(t.registration_goal), source: `budget ÷ registration goal (${t.target_version})` };
}

export function weekly(P: Prepared, asOf: string, campaignId?: string) {
  const start = weekStart(String(P.event.history_start || P.daily[0]?.activity_date || asOf).slice(0, 10));
  const weeks: string[] = [];
  for (let w = start; w <= asOf; w = addDays(w, 7)) weeks.push(w);
  const S = snapshot(P, asOf);
  const st = P.settings;
  const W = Math.max(1, st.window_weeks || 1);
  const camps = P.campaigns.filter(c => !campaignId || c.campaign_id === campaignId);
  return camps.map(c => {
    const base = weeks.map(w => {
      const we = addDays(w, 6);
      const spend = S.daily.filter(r => r.campaign_id === c.campaign_id && String(r.activity_date).slice(0, 10) >= w && String(r.activity_date).slice(0, 10) <= we).reduce((s, r) => s + num(r.marketing_spend_inr), 0);
      const regs = S.regs.filter(r => r.campaign_id === c.campaign_id && ts(r.registered_at).slice(0, 10) >= w && ts(r.registered_at).slice(0, 10) <= we).length;
      return { w, we, spend, regs };
    });
    const hard = c.hard_stop_cpr_inr ? Number(c.hard_stop_cpr_inr) : null;
    const rows = base.map((b, i) => {
      const win = base.slice(Math.max(0, i - W + 1), i + 1);
      const wSpend = win.reduce((s, x) => s + x.spend, 0), wRegs = win.reduce((s, x) => s + x.regs, 0);
      const weekCpr = b.spend > 0 ? (b.regs > 0 ? b.spend / b.regs : Infinity) : null;
      const winCpr = wSpend > 0 ? (wRegs > 0 ? wSpend / wRegs : Infinity) : null;
      const tgt = targetCprAt(P, c, b.we).value;
      let band: 'scale' | 'change' | 'stop' | 'no spend' | 'no target' = 'no spend';
      if (winCpr !== null) {
        if (!tgt) band = 'no target';
        else if (winCpr <= tgt) band = 'scale';
        else if (winCpr <= st.stop_multiplier * tgt) band = 'change';
        else band = 'stop';
      }
      const fmt = (x: number | null) => (x === null ? null : isFinite(x) ? Math.round(x) : 'no registrations');
      return { week_start: b.w, week_end: b.we, complete: b.we <= asOf, spend_inr: b.spend, registrations: b.regs,
        cost_per_registration_inr: fmt(weekCpr), window_weeks: W, window_spend_inr: wSpend, window_registrations: wRegs,
        window_cost_per_registration_inr: fmt(winCpr), target_cpr_inr: tgt === null ? null : Math.round(tgt), band,
        over_hard_stop: hard !== null && weekCpr !== null && weekCpr > hard };
    });
    return { campaign_id: c.campaign_id, campaign_name: c.campaign_name, weeks: rows };
  });
}

export function flags(P: Prepared, asOf: string) {
  const st = P.settings;
  // After the event, the question is no longer "is this week's spend working" but "did this channel
  // deliver visitors efficiently": judge season cost per verified visitor against the average.
  const evEnd = eventEndDate(P);
  if (evEnd && asOf >= evEnd) {
    const C = byCampaign(P, asOf);
    const spend = C.reduce((a, c) => a + c.spend_inr, 0), vis = C.reduce((a, c) => a + c.verified_visitors, 0);
    const avg = vis ? spend / vis : null;
    return C.map(c => {
      const cpv = c.verified_visitors ? c.spend_inr / c.verified_visitors : Infinity;
      let rec: 'SCALE' | 'CHANGE' | 'STOP' | 'HOLD' = 'HOLD'; let reason = 'No spend or visitors.';
      if (avg && c.spend_inr > 0) {
        rec = cpv <= avg ? 'SCALE' : cpv <= st.stop_multiplier * avg ? 'CHANGE' : 'STOP';
        reason = `Post-event review: ₹${isFinite(cpv) ? Math.round(cpv) : '∞'} per verified visitor vs campaign average ₹${Math.round(avg)} (show-up ${c.showup_pct}%).`;
      }
      return { campaign_id: c.campaign_id, campaign_name: c.campaign_name, recommendation: rec, reason, last_week: null as any };
    });
  }
  return weekly(P, asOf).map(cw => {
    const c = P.campaigns.find(x => x.campaign_id === cw.campaign_id)!;
    const active = cw.weeks.filter(w => w.complete && w.window_spend_inr > 0);
    const last = active[active.length - 1];
    const lastN = active.slice(-st.consecutive_stop_weeks);
    let rec: 'SCALE' | 'CHANGE' | 'STOP' | 'HOLD' = 'HOLD'; let reason = 'No completed week with spend yet.';
    if (last) {
      const fmt = (w: any) => `₹${w.window_cost_per_registration_inr}/reg over ${w.window_weeks} wks to ${w.week_end.slice(5)} vs target ₹${w.target_cpr_inr}`;
      const hardWeek = active.slice(-1).find(w => w.over_hard_stop);
      if (hardWeek) { rec = 'STOP'; reason = `Week of ${hardWeek.week_start} cost ₹${hardWeek.cost_per_registration_inr} per registration, over the hard stop of ₹${c.hard_stop_cpr_inr}.`; }
      else if (lastN.length === st.consecutive_stop_weeks && lastN.every(w => w.band === 'stop') && active.length < st.window_weeks) { rec = 'CHANGE'; reason = `Above ${st.stop_multiplier}× target but still ramping up (${active.length} active weeks; STOP needs ${st.window_weeks}). ${fmt(last)}.`; }
      else if (lastN.length === st.consecutive_stop_weeks && lastN.every(w => w.band === 'stop')) { rec = 'STOP'; reason = `${st.consecutive_stop_weeks} weeks in a row above ${st.stop_multiplier}× target (${lastN.map(fmt).join('; ')}).`; }
      else if (last.band === 'stop' || last.band === 'change') { rec = 'CHANGE'; reason = `Above target (${fmt(last)}).`; }
      else if (last.band === 'scale') { rec = 'SCALE'; reason = `At or under target (${fmt(last)}).`; }
      else { rec = 'HOLD'; reason = 'No target cost per registration set.'; }
    }
    return { campaign_id: cw.campaign_id, campaign_name: cw.campaign_name, recommendation: rec, reason, last_week: last ?? null };
  });
}

// ---------- time series ----------
export function timeseries(P: Prepared, asOf: string) {
  const start = String(P.event.history_start || asOf).slice(0, 10);
  const out: Row[] = [];
  const extRegs = P.registrations.filter(r => P.personType.get(r.person_id) === 'external');
  const histSorted = [...P.history].sort((a, b) => ts(a.effective_at).localeCompare(ts(b.effective_at)) || String(a.history_id).localeCompare(String(b.history_id)));
  const verifiedAll = P.checkins.filter(r => r.result === 'admitted' && r.verification === 'verified' && P.personType.get(r.person_id) === 'external')
    .sort((a, b) => ts(a.occurred_at).localeCompare(ts(b.occurred_at)));
  const extPeople = P.people.filter(p => p.person_type === 'external');
  const regPerson = new Map(extRegs.map(r => [r.registration_id, r.person_id]));
  for (let d = start; d <= asOf; d = addDays(d, 1)) {
    const c = cutoff(d);
    const status = new Map<string, string>();
    for (const h of histSorted) { if (ts(h.effective_at) > c) break; status.set(h.registration_id, h.status); }
    const conf = new Set<string>();
    for (const [rid, s] of status) if (s === 'confirmed' && regPerson.has(rid)) conf.add(regPerson.get(rid)!);
    const vis = new Set<string>(); for (const v of verifiedAll) { if (ts(v.occurred_at) > c) break; vis.add(v.person_id); }
    const t = P.targets.filter(x => ts(x.effective_at) <= c).pop();
    out.push({
      date: d,
      identified: new Set(extPeople.filter(p => ts(p.first_seen_at) <= c).map(p => p.person_id)).size,
      registered: new Set(extRegs.filter(r => ts(r.registered_at) <= c).map(r => r.person_id)).size,
      confirmed: conf.size, visitors: vis.size,
      spend_inr: P.daily.filter(r => String(r.activity_date).slice(0, 10) <= d).reduce((s, r) => s + num(r.marketing_spend_inr), 0),
      registration_goal: t ? num(t.registration_goal) : null, visitors_goal: t ? num(t.unique_external_visitors_goal) : null,
      budget_inr: t ? num(t.marketing_budget_inr) : null,
    });
  }
  return out;
}

// ---------- projection of final visitors ----------
export function projection(P: Prepared, asOf: string) {
  const st = P.settings;
  const T = totals(P, asOf);
  const evStart = eventStartDate(P), evEnd = eventEndDate(P);
  const regClose = st.registration_close_date || (evStart ? addDays(evStart, -2) : asOf);
  const t = T.target;
  const defaultShowup = st.default_showup ?? (t && t.registration_goal ? t.visitors_goal / t.registration_goal : 0.7);
  const assumptions = [
    `Registration closes ${regClose}${st.registration_close_date ? ' (setting)' : ' (assumed: 2 days before the event)'}`,
    `Show-up per registration: campaign setting if set, else ${(defaultShowup * 100).toFixed(1)}% ${st.default_showup ? '(setting)' : '(visitors goal ÷ registration goal in force)'}`,
    `Expected walk-ins: ${st.expected_walkins_current} (setting)`,
  ];
  if (evStart && asOf >= evStart) {
    return { as_of: asOf, mode: asOf >= evEnd ? 'actual (event over)' : 'actual so far (event in progress)', projected_visitors: T.verified_external_visitors,
      target_visitors: t?.visitors_goal ?? null, gap_vs_target: t ? T.verified_external_visitors - t.visitors_goal : null, components: null, assumptions: [] };
  }
  const S = snapshot(P, asOf);
  const comp = P.campaigns.map(c => {
    const regs = new Set(S.regs.filter(r => r.campaign_id === c.campaign_id).map(r => r.person_id)).size;
    const s = c.expected_showup !== null && c.expected_showup !== undefined && c.expected_showup !== '' ? Number(c.expected_showup) : defaultShowup;
    return { campaign_id: c.campaign_id, campaign_name: c.campaign_name, registrations_so_far: regs, showup_used: round(s, 3), expected_visitors: regs * s };
  });
  const from14 = addDays(asOf, -13);
  const recent = S.regs.filter(r => ts(r.registered_at).slice(0, 10) >= from14).length;
  const daysLeft = Math.max(0, dayNum(regClose) - dayNum(asOf));
  const futureRegs = (recent / 14) * daysLeft;
  const fromExisting = comp.reduce((s, x) => s + x.expected_visitors, 0);
  const total = fromExisting + futureRegs * defaultShowup + st.expected_walkins_current;
  return {
    as_of: asOf, mode: 'projection', projected_visitors: Math.round(total), target_visitors: t?.visitors_goal ?? null,
    gap_vs_target: t ? Math.round(total - t.visitors_goal) : null,
    below_alert_threshold: t ? total < t.visitors_goal * (1 - st.projection_alert_pct) : null,
    components: { from_existing_registrations: Math.round(fromExisting), registrations_last_14_days: recent, days_until_registration_close: daysLeft,
      expected_further_registrations: Math.round(futureRegs), visitors_from_further_registrations: Math.round(futureRegs * defaultShowup),
      expected_walkins: st.expected_walkins_current, by_campaign: comp.map(x => ({ ...x, expected_visitors: Math.round(x.expected_visitors) })) },
    assumptions,
  };
}

// ---------- diagnosis ----------
export function diagnose(P: Prepared, asOf: string) {
  const S = snapshot(P, asOf);
  const camps = byCampaign(P, asOf);
  const all = camps.reduce((a, c) => ({ identified: a.identified + c.identified_people, started: a.started + c.people_started_registration,
    registered: a.registered + c.registered_people, confirmed: a.confirmed + c.confirmed_people, visitors: a.visitors + c.verified_visitors }),
    { identified: 0, started: 0, registered: 0, confirmed: 0, visitors: 0 });
  const stages = [
    { key: 'identified_to_started', label: 'Identified → started registration', num: 'people_started_registration', den: 'identified_people', overall: ratio(all.started, all.identified) },
    { key: 'started_to_registered', label: 'Started → registered', num: 'registered_people', den: 'people_started_registration', overall: ratio(all.registered, all.started) },
    { key: 'registered_to_confirmed', label: 'Registered → confirmed', num: 'confirmed_people', den: 'registered_people', overall: ratio(all.confirmed, all.registered) },
    { key: 'confirmed_to_visited', label: 'Confirmed → verified visitor', num: 'verified_visitors', den: 'confirmed_people', overall: ratio(all.visitors, all.confirmed) },
  ];
  const stageTable = camps.map(c => {
    const rates: Row = {}; let worst: { label: string; gap: number } | null = null;
    for (const s of stages) {
      const r = ratio((c as any)[s.num], (c as any)[s.den]);
      rates[s.key] = r === null ? null : round(100 * r);
      if (r !== null && s.overall) { const gap = (r - s.overall) / s.overall; if (!worst || gap < worst.gap) worst = { label: s.label, gap }; }
    }
    return { campaign_id: c.campaign_id, campaign_name: c.campaign_name, ...rates,
      bottleneck: worst && worst.gap < -0.05 ? `${worst.label} (${round(100 * worst.gap)}% vs all campaigns)` : 'none clearly below average' };
  });
  const evStart = eventStartDate(P);
  const postEvent = !!evStart && asOf >= evStart;
  // engagement signals among confirmed registrants
  const conf = S.regs.filter(r => r.status === 'confirmed');
  const signals = ['brochure_download', 'event_question_submitted', 'nurture_email_sent', 'nurture_email_opened', 'nurture_email_clicked', 'opted_out'].map(et => {
    const ppl = new Set(S.interactions.filter(i => i.event_type === et).map(i => i.person_id));
    const w = conf.filter(r => ppl.has(r.person_id)), wo = conf.filter(r => !ppl.has(r.person_id));
    return { signal: et, confirmed_with: w.length, showup_with_pct: postEvent ? round(100 * (ratio(w.filter(r => r.visited).length, w.length) ?? NaN)) : null,
      confirmed_without: wo.length, showup_without_pct: postEvent ? round(100 * (ratio(wo.filter(r => r.visited).length, wo.length) ?? NaN)) : null };
  });
  // lead time
  const buckets = [[0, 7], [8, 14], [15, 28], [29, 42], [43, 56], [57, 999]];
  const leadTime = postEvent ? buckets.map(([a, b]) => {
    const rs = S.regs.filter(r => { const dl = dayNum(evStart) - dayNum(ts(r.registered_at).slice(0, 10)); return dl >= a && dl <= b; });
    return { days_before_event: b === 999 ? `${a}+` : `${a}-${b}`, registrations: rs.length, showup_pct: round(100 * (ratio(rs.filter(r => r.visited).length, rs.length) ?? NaN)) };
  }) : null;
  const optouts = P.campaigns.map(c => ({ campaign_name: c.campaign_name,
    people_opted_out: uniq(S.interactions.filter(i => i.event_type === 'opted_out' && i.campaign_id === c.campaign_id), 'person_id') }));
  // spend efficiency first half vs second half of each campaign's activity (saturation check)
  const saturation = P.campaigns.map(c => {
    const d = S.daily.filter(r => r.campaign_id === c.campaign_id).sort((a, b) => String(a.activity_date).localeCompare(String(b.activity_date)));
    if (d.length < 4) return { campaign_name: c.campaign_name, note: 'not enough days' };
    const total = sum(d, 'marketing_spend_inr'); let acc = 0; let mid = String(d[d.length - 1].activity_date).slice(0, 10);
    for (const r of d) { acc += num(r.marketing_spend_inr); if (acc >= total / 2) { mid = String(r.activity_date).slice(0, 10); break; } }
    const regs = S.regs.filter(r => r.campaign_id === c.campaign_id);
    const r1 = regs.filter(r => ts(r.registered_at).slice(0, 10) <= mid).length, r2 = regs.length - r1;
    const s1 = sum(d.filter(r => String(r.activity_date).slice(0, 10) <= mid), 'marketing_spend_inr'), s2 = total - s1;
    return { campaign_name: c.campaign_name, split_date: mid, first_half_spend_inr: s1, first_half_registrations: r1, first_half_cpr_inr: round(ratio(s1, r1), 0),
      second_half_spend_inr: s2, second_half_registrations: r2, second_half_cpr_inr: round(ratio(s2, r2), 0) };
  });
  // gate
  const ext = S.checkins.filter(r => r.person_type === 'external');
  const notVerified = [...new Set(ext.map(r => r.person_id))].filter(p => !S.visitorIds.has(p));
  const hours: Record<string, number> = {};
  for (const v of S.verified) { const k = `${ts(v.occurred_at).slice(0, 10)} ${ts(v.occurred_at).slice(11, 13)}:00`; hours[k] = (hours[k] || 0) + 1; }
  const peak = Object.entries(hours).sort((a, b) => b[1] - a[1])[0];
  return {
    as_of: asOf, overall_stage_rates_pct: Object.fromEntries(stages.map(s => [s.key, s.overall === null ? null : round(100 * s.overall)])),
    stage_rates_by_campaign_pct: stageTable, engagement_signals_among_confirmed: signals,
    signals_note: postEvent ? 'Associations only, not proof of cause.' : 'Show-up is unknown before the event starts.',
    showup_by_registration_lead_time: leadTime, opt_outs_by_campaign: optouts, spend_saturation_check: saturation,
    gate: { external_people_seen_at_gate_never_verified: notVerified.length, peak_admission_hour: peak ? { hour: peak[0], admissions: peak[1] } : null },
  };
}

// ---------- data quality ----------
export function dataQuality(P: Prepared) {
  const r = P.raw;
  const all: Row[] = P.checkins.map(c => ({ ...c, person_type: P.personType.get(c.person_id) ?? 'unknown' }));
  const ext = all.filter(c => c.person_type === 'external');
  const admittedVerified = ext.filter(c => c.result === 'admitted' && c.verification === 'verified');
  const visitors = new Set(admittedVerified.map(c => c.person_id));
  const unknownCampaign = (P.daily as Row[]).concat(P.registrations).filter(x => x.campaign_id && !P.campaignName.has(x.campaign_id)).length;
  const unknownPerson = P.registrations.concat(P.checkins).filter(x => x.person_id && !P.personType.has(x.person_id)).length;
  const credits = P.daily.filter(d => num(d.marketing_spend_inr) < 0);
  return {
    raw_rows: Object.fromEntries(['daily_marketing', 'people', 'interactions', 'registrations', 'registration_history', 'checkins'].map(k => [k, ((r as any)[k] || []).length])),
    duplicate_rows_removed: P.dupes,
    checkin_funnel: [
      { step: 'Check-in rows in source', rows: (r.checkins || []).length },
      { step: 'After removing duplicate event IDs', rows: P.checkins.length },
      { step: 'External people only (internal / staff / test removed)', rows: ext.length },
      { step: 'Admitted AND verified only (denied / pending / unverified removed)', rows: admittedVerified.length },
      { step: 'Unique people (repeat admissions counted once)', rows: visitors.size },
    ],
    excluded_people_types_in_registrations: P.registrations.filter(x => P.personType.get(x.person_id) !== 'external').length,
    vendor_credits: { rows: credits.length, total_inr: sum(credits, 'marketing_spend_inr') },
    rows_with_unknown_campaign_id: unknownCampaign, rows_with_unknown_person_id: unknownPerson,
    walk_ins_without_campaign: new Set(admittedVerified.filter(c => !c.campaign_id).map(c => c.person_id)).size,
  };
}

// ---------- next-edition planner ----------
export function planner(P: Prepared, overrides?: Record<string, number>, settingsOverride?: Partial<Settings>) {
  const st = mergeSettings({ ...P.settings, ...(settingsOverride || {}) });
  const end = defaultAsOf(P);
  const base = byCampaign(P, end);
  const S = snapshot(P, end);
  const walkins = new Set(S.verified.filter(v => !v.campaign_id).map(v => v.person_id)).size;
  const ext = S.checkins.filter(r => r.person_type === 'external');
  const lostAtGate = [...new Set(ext.map(r => r.person_id))].filter(p => !S.visitorIds.has(p)).length;
  const lastYearTotal = S.visitorIds.size;
  const lastYearSpend = sum(S.daily, 'marketing_spend_inr');
  const scen = (['downside', 'base', 'stretch'] as const).map(name => {
    const e0 = st.elasticity[name];
    const rows = P.campaigns.map(c => {
      const b = base.find(x => x.campaign_id === c.campaign_id)!;
      const fixedE = c.elasticity_override !== null && c.elasticity_override !== undefined && c.elasticity_override !== '';
      const e = fixedE ? Number(c.elasticity_override) : e0;
      const plan = overrides?.[c.campaign_id] ?? (c.plan_spend_inr === null || c.plan_spend_inr === undefined || c.plan_spend_inr === '' ? b.spend_inr : Number(c.plan_spend_inr));
      let f = 0; let note = '';
      if (plan <= 0) f = 0;
      else if (b.spend_inr > 0) f = Math.pow(plan / b.spend_inr, e);
      else if (c.assumed_cpv_inr) { f = NaN; note = 'no spend history: uses assumed cost per visitor'; }
      else { f = 0; note = 'no spend history and no assumed cost per visitor: counted as 0'; }
      const vis = isNaN(f) ? plan / Number(c.assumed_cpv_inr) : b.verified_visitors * f;
      const reg = isNaN(f) ? vis / 0.7 : b.registered_people * f;
      const conf = isNaN(f) ? reg * 0.9 : b.confirmed_people * f;
      return { campaign_id: c.campaign_id, campaign_name: c.campaign_name, last_year_spend_inr: b.spend_inr, last_year_visitors: b.verified_visitors,
        plan_spend_inr: plan, elasticity: e, visitors: Math.round(vis), registrations: Math.round(reg), confirmed: Math.round(conf), note: note || (fixedE ? 'measured elasticity, fixed in all scenarios' : '') };
    });
    const campV = rows.reduce((s, r) => s + r.visitors, 0);
    const confirmed = rows.reduce((s, r) => s + r.confirmed, 0);
    const lift = Math.round(confirmed * st.showup_lift_pts[name]);
    const gate = Math.round(lostAtGate * st.gate_recovery_share[name]);
    const walk = Math.round(walkins * st.walkins_multiplier[name]);
    const total = campV + lift + gate + walk;
    const spend = rows.reduce((s, r) => s + r.plan_spend_inr, 0) + st.showup_program_spend_inr;
    return { scenario: name, elasticity: e0, campaign_visitors: campV, registrations: rows.reduce((s, r) => s + r.registrations, 0), confirmed,
      showup_program_lift: lift, gate_recovery: gate, walk_ins: walk, total_visitors: total, total_spend_inr: spend,
      cost_per_visitor_inr: total ? Math.round(spend / total) : null, change_vs_last_year_pct: round(100 * (total / lastYearTotal - 1)),
      vs_plan_target: total - st.plan_target_visitors, over_budget_inr: Math.max(0, spend - st.plan_budget_inr), by_campaign: rows };
  });
  return {
    based_on: `last edition's full data (to ${end})`, last_year: { visitors: lastYearTotal, spend_inr: lastYearSpend, walk_ins: walkins, lost_at_gate: lostAtGate },
    plan_budget_inr: st.plan_budget_inr, plan_target_visitors: st.plan_target_visitors, scenarios: scen,
    formula: 'campaign visitors = last year visitors × (plan spend ÷ last year spend)^e; plus show-up lift on confirmed, gate recovery, walk-ins',
    assumptions: [`Elasticity e: downside ${st.elasticity.downside}, base ${st.elasticity.base}, stretch ${st.elasticity.stretch}`,
      `Show-up program lift: ${st.showup_lift_pts.base * 100} / ${st.showup_lift_pts.stretch * 100} pts (base / stretch)`,
      `Gate recovery share of people lost at the gate: ${st.gate_recovery_share.base} / ${st.gate_recovery_share.stretch}`,
      `Walk-in multiplier: ${st.walkins_multiplier.base} / ${st.walkins_multiplier.stretch}`],
  };
}

// ---------- generic query (used by the copilot for unfamiliar questions) ----------
export const QUERY_TABLES: Record<string, { time?: string; columns: string[]; describe: string }> = {
  daily_marketing: { time: 'activity_date', columns: ['campaign_id', 'campaign_name', 'owner_name', 'activity_date', 'impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr', 'platform'], describe: 'Daily anonymous campaign activity and net spend (deduplicated).' },
  people: { time: 'first_seen_at', columns: ['person_id', 'person_name', 'person_type', 'first_seen_at', 'first_touch_source', 'first_campaign_id', 'first_campaign_name'], describe: 'Identified people (one row per person).' },
  interactions: { time: 'occurred_at', columns: ['interaction_id', 'person_id', 'campaign_id', 'campaign_name', 'occurred_at', 'event_type'], describe: 'Identified engagement actions: page_visit, brochure_download, registration_start, event_question_submitted, nurture_email_sent/opened/clicked, opted_out.' },
  registrations: { time: 'registered_at', columns: ['registration_id', 'person_id', 'person_type', 'campaign_id', 'campaign_name', 'registered_at', 'status', 'visited'], describe: 'Registrations with person_type, latest status as of the date, and whether the person became a verified visitor by then.' },
  checkins: { time: 'occurred_at', columns: ['event_id', 'person_id', 'person_type', 'registration_id', 'campaign_id', 'campaign_name', 'occurred_at', 'result', 'verification', 'source'], describe: 'Gate admission events (deduplicated) with person_type.' },
};
export interface QuerySpec { table: string; filters?: { column: string; op: string; value: any }[]; group_by?: string[]; metric?: { fn: string; column?: string }; as_of?: string; limit?: number; }

export function query(P: Prepared, spec: QuerySpec) {
  const def = QUERY_TABLES[spec.table];
  if (!def) return { error: `Unknown table '${spec.table}'. Available: ${Object.keys(QUERY_TABLES).join(', ')}` };
  const asOf = spec.as_of || defaultAsOf(P);
  const S = snapshot(P, asOf);
  let rows: Row[] = spec.table === 'daily_marketing' ? S.daily : spec.table === 'people' ? S.people : spec.table === 'interactions' ? S.interactions
    : spec.table === 'registrations' ? S.regsAll.map(r => ({ ...r, person_type: P.personType.get(r.person_id) ?? 'unknown', status: null, visited: S.visitorIds.has(r.person_id) }))
    : S.checkins;
  if (spec.table === 'registrations') {
    const st = new Map<string, any>(); // status for non-external too
    for (const h of P.history) { if (ts(h.effective_at) > S.c) continue; const p = st.get(h.registration_id); if (!p || ts(h.effective_at) >= ts(p.effective_at)) st.set(h.registration_id, h); }
    rows = rows.map(r => ({ ...r, status: st.get(r.registration_id)?.status ?? null }));
  }
  const derived = (r: Row, col: string) => {
    if (col === 'date' && def.time) return ts(r[def.time]).slice(0, 10);
    if (col === 'hour' && def.time) return ts(r[def.time]).slice(11, 13);
    if (col === 'week_start' && def.time) return weekStart(ts(r[def.time]).slice(0, 10));
    return r[col];
  };
  const allowed = new Set([...def.columns, ...(def.time ? ['date', 'hour', 'week_start'] : [])]);
  for (const f of spec.filters || []) if (!allowed.has(f.column)) return { error: `Column '${f.column}' does not exist in ${spec.table}. Available: ${[...allowed].join(', ')}` };
  for (const g of spec.group_by || []) if (!allowed.has(g)) return { error: `Column '${g}' does not exist in ${spec.table}. Available: ${[...allowed].join(', ')}` };
  const m = spec.metric || { fn: 'count' };
  if (m.column && !allowed.has(m.column)) return { error: `Column '${m.column}' does not exist in ${spec.table}. Available: ${[...allowed].join(', ')}` };
  const test = (v: any, op: string, x: any) => {
    const a = typeof v === 'boolean' ? String(v) : v; const b = typeof x === 'boolean' ? String(x) : x;
    const isNum = (z: any) => z !== null && z !== '' && !isNaN(Number(z)) && typeof z !== 'boolean';
    const [A, B] = isNum(a) && isNum(b) ? [Number(a), Number(b)] : [a, b];
    switch (op) {
      case '=': return isNum(a) && isNum(b) ? A === B : String(a) === String(b); case '!=': return isNum(a) && isNum(b) ? A !== B : String(a) !== String(b);
      case '>': return A > B; case '>=': return A >= B; case '<': return A < B; case '<=': return A <= B;
      case 'in': return Array.isArray(b) && b.map(String).includes(String(a));
      case 'contains': return String(a ?? '').toLowerCase().includes(String(b).toLowerCase());
      case 'is_null': return a === null || a === undefined || a === ''; case 'not_null': return !(a === null || a === undefined || a === '');
      default: return false;
    }
  };
  rows = rows.filter(r => (spec.filters || []).every(f => test(derived(r, f.column), f.op, f.value)));
  const groups = new Map<string, Row[]>();
  for (const r of rows) { const k = JSON.stringify((spec.group_by || []).map(g => derived(r, g))); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(r); }
  const agg = (rs: Row[]) => {
    switch (m.fn) {
      case 'count': return rs.length;
      case 'count_distinct': return new Set(rs.map(r => derived(r, m.column || 'person_id'))).size;
      case 'sum': return rs.reduce((s, r) => s + num(derived(r, m.column!)), 0);
      case 'avg': return rs.length ? round(rs.reduce((s, r) => s + num(derived(r, m.column!)), 0) / rs.length, 2) : null;
      case 'min': return rs.reduce((s: any, r) => (s === null || derived(r, m.column!) < s ? derived(r, m.column!) : s), null);
      case 'max': return rs.reduce((s: any, r) => (s === null || derived(r, m.column!) > s ? derived(r, m.column!) : s), null);
      default: return null;
    }
  };
  const result = [...groups.entries()].map(([k, rs]) => { const o: Row = {}; (spec.group_by || []).forEach((g, i) => (o[g] = JSON.parse(k)[i])); o.value = agg(rs); return o; })
    .sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0));
  const limit = Math.min(spec.limit || 50, 200);
  return { table: spec.table, as_of: asOf, metric: m, groups: result.length, rows: result.slice(0, limit), truncated: result.length > limit,
    note: spec.table === 'checkins' || spec.table === 'registrations' ? 'Rows are deduplicated by source ID. Filter person_type = external and, for attendance, result = admitted and verification = verified to match the official counts.' : 'Rows are deduplicated by source ID.' };
}

// ---------- the full dashboard bundle ----------
export function bundle(P: Prepared, asOf: string) {
  return {
    as_of: asOf, default_as_of: defaultAsOf(P), event: P.event, settings: P.settings,
    totals: totals(P, asOf), campaigns: byCampaign(P, asOf), flags: flags(P, asOf), weekly: weekly(P, asOf),
    timeseries: timeseries(P, asOf), projection: projection(P, asOf), diagnose: diagnose(P, asOf), data_quality: dataQuality(P),
    planner: planner(P), targets: P.targets,
    campaign_settings: P.campaigns.map(c => ({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, owner_name: c.owner_name, channel: c.channel, status: c.status ?? 'active',
      plan_spend_inr: c.plan_spend_inr, target_cpr_inr: c.target_cpr_inr, hard_stop_cpr_inr: c.hard_stop_cpr_inr, expected_showup: c.expected_showup, assumed_cpv_inr: c.assumed_cpv_inr, elasticity_override: c.elasticity_override, notes: c.notes, row_id: c.row_id })),
  };
}
