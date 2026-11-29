// AI Growth Analyst & Copilot. Gemini (Google AI Studio) with function calling.
// The model never sees a pre-written answer: every number comes from a tool that runs the same
// metrics engine as the dashboard, on the live database. Writes are only ever *proposed*; the
// user confirms them in the UI, which then calls /api/mutate.
import { loadPrepared } from './store';
import { totals, byCampaign, weekly, flags, projection, diagnose, dataQuality, planner, query, defaultAsOf, eventStartDate, eventEndDate, QUERY_TABLES, Prepared } from '../lib/engine';
import { calculate } from '../lib/calc';

export interface ChatTurn { role: 'user' | 'model'; text: string }
export interface ProposedAction { id: string; kind: 'create_task' | 'update_campaign' | 'update_task'; summary: string; reason?: string; mutation: any }
export interface LLM { generate(req: { system: string; contents: any[]; tools: any[]; final?: boolean; deadline?: number }): Promise<{ parts: any[]; raw?: any; model?: string }> }

const S = (type: string, description?: string, extra: any = {}) => ({ type, ...(description ? { description } : {}), ...extra });
const OBJ = (properties: Record<string, any>, required: string[] = []) => (Object.keys(properties).length ? { type: 'OBJECT', properties, ...(required.length ? { required } : {}) } : undefined);
const AS_OF = S('STRING', 'Snapshot date YYYY-MM-DD (end of day IST). Omit for the latest date in the data.');
const CAMPAIGN_FIELDS = ['status', 'plan_spend_inr', 'target_cpr_inr', 'hard_stop_cpr_inr', 'expected_showup', 'owner_name', 'notes'];

export const TOOLS = [
  { name: 'get_overview', description: 'Headline numbers on a date: identified, registered, confirmed, verified visitors, spend vs targets and budget, plus projected final visitors and current scale/change/stop calls.', parameters: OBJ({ as_of: AS_OF }) },
  { name: 'get_campaign_performance', description: 'Per-campaign funnel, conversion rates, show-up, cost per identified/registration/visitor and share of spend vs share of visitors on a date.', parameters: OBJ({ as_of: AS_OF, campaign: S('STRING', 'Optional campaign id (C01..) or name to return just one campaign') }) },
  { name: 'get_weekly_performance', description: 'Week-by-week spend, registrations, single-week and rolling-window cost per registration against target, with the scale/change/stop band, for one campaign.', parameters: OBJ({ campaign: S('STRING', 'Campaign id or name'), as_of: AS_OF }, ['campaign']) },
  { name: 'get_recommendations', description: 'Scale / change / stop / hold call for every campaign on a date, with the rule and numbers behind each call.', parameters: OBJ({ as_of: AS_OF }) },
  { name: 'diagnose_funnel', description: 'Diagnosis: stage conversion rates by campaign with the bottleneck stage, engagement signals vs show-up, show-up by registration lead time, opt-outs, spend saturation (first vs second half cost per registration), gate losses and peak entry hour.', parameters: OBJ({ as_of: AS_OF }) },
  { name: 'get_data_quality', description: 'How raw source rows become counted numbers: duplicates removed, excluded people types, unverified/denied/pending check-ins, repeat admissions, vendor credits, unknown IDs.', parameters: OBJ({}) },
  { name: 'get_targets_and_settings', description: 'Target versions with dates, budget, campaign plan settings (plan spend, target cost per registration, hard stop, expected show-up, owner, status) and model settings.', parameters: OBJ({}) },
  { name: 'simulate_plan', description: "Next-edition planner: projected visitors (downside/base/stretch) for a budget allocation. Visitors scale with (plan spend ÷ last year's spend)^elasticity per campaign, plus show-up lift, gate recovery and walk-ins. Pass only the campaigns whose spend you want to change.", parameters: OBJ({
    spend_changes: S('ARRAY', 'Campaign spend overrides', { items: OBJ({ campaign_id: S('STRING'), plan_spend_inr: S('NUMBER') }, ['campaign_id', 'plan_spend_inr']) }),
    base_elasticity: S('NUMBER', 'Optional override of the base-case elasticity'),
  }) },
  { name: 'query_data', description: `Flexible count/sum/average over deduplicated records for questions the other tools do not cover. Tables: ${Object.entries(QUERY_TABLES).map(([k, v]) => `${k} (${v.describe} Columns: ${v.columns.join(', ')}${v.time ? ', plus derived date, hour, week_start' : ''})`).join(' | ')}`, parameters: OBJ({
    table: S('STRING', 'One of: ' + Object.keys(QUERY_TABLES).join(', ')),
    filters: S('ARRAY', 'Filters, all must match', { items: OBJ({ column: S('STRING'), op: S('STRING', "One of = != > >= < <= in contains is_null not_null"), value: S('STRING', 'Value as text; for in, comma-separated') }, ['column', 'op']) }),
    group_by: S('ARRAY', 'Columns to group by', { items: S('STRING') }),
    metric_fn: S('STRING', 'count, count_distinct, sum, avg, min or max. Default count.'),
    metric_column: S('STRING', 'Column for the metric (count_distinct defaults to person_id)'),
    as_of: AS_OF, limit: S('INTEGER', 'Max groups to return (default 50)'),
  }, ['table']) },
  { name: 'calculate', description: 'Exact arithmetic. Use for every derived number (ratios, differences, percentages, what-ifs). Plain numbers only, no thousands separators. Supports + - * / ^ % ( ) round(x, d) min(a, b) max(a, b) abs sqrt.', parameters: OBJ({ expression: S('STRING') }, ['expression']) },
  { name: 'list_tasks', description: 'Tasks in the management tool, optionally filtered.', parameters: OBJ({ status: S('STRING', 'todo, in_progress, done or blocked'), owner_name: S('STRING'), campaign_id: S('STRING') }) },
  { name: 'propose_task', description: 'Propose a new task. Nothing is saved until the user clicks Confirm in the app.', parameters: OBJ({
    title: S('STRING'), description: S('STRING', 'What to do and the evidence behind it'), owner_name: S('STRING', 'Usually the campaign owner'),
    due_date: S('STRING', 'YYYY-MM-DD'), campaign_id: S('STRING'), priority: S('STRING', 'low, medium or high'), reason: S('STRING', 'One line: the data that justifies it'),
  }, ['title', 'reason']) },
  { name: 'propose_campaign_change', description: `Propose changing one campaign setting (${CAMPAIGN_FIELDS.join(', ')}). Nothing is saved until the user confirms.`, parameters: OBJ({
    campaign_id: S('STRING'), field: S('STRING', CAMPAIGN_FIELDS.join(', ')), new_value: S('STRING'), reason: S('STRING'),
  }, ['campaign_id', 'field', 'new_value', 'reason']) },
  { name: 'propose_task_update', description: 'Propose changing an existing task (status, owner_name, due_date or priority). Needs user confirmation.', parameters: OBJ({
    row_id: S('INTEGER'), status: S('STRING'), owner_name: S('STRING'), due_date: S('STRING'), priority: S('STRING'), reason: S('STRING'),
  }, ['row_id', 'reason']) },
];

function findCampaign(P: Prepared, ref: string | undefined) {
  if (!ref) return null;
  const r = String(ref).toLowerCase();
  return P.campaigns.find(c => c.campaign_id.toLowerCase() === r) || P.campaigns.find(c => String(c.campaign_name).toLowerCase() === r)
    || P.campaigns.find(c => String(c.campaign_name).toLowerCase().includes(r) || String(c.channel).toLowerCase().includes(r)) || null;
}

export function runTool(P: Prepared, name: string, args: any, actions: ProposedAction[]): any {
  const asOf = args?.as_of && /^\d{4}-\d{2}-\d{2}$/.test(args.as_of) ? args.as_of : defaultAsOf(P);
  switch (name) {
    case 'get_overview': {
      const f = flags(P, asOf);
      return { totals: totals(P, asOf), projection: projection(P, asOf), recommendations: f.map(x => ({ campaign: x.campaign_name, call: x.recommendation })) };
    }
    case 'get_campaign_performance': {
      const all = byCampaign(P, asOf);
      if (args?.campaign) { const c = findCampaign(P, args.campaign); if (!c) return { error: `No campaign matches '${args.campaign}'. Campaigns: ${P.campaigns.map(x => `${x.campaign_id} ${x.campaign_name}`).join(', ')}` }; return { as_of: asOf, campaign: all.find(x => x.campaign_id === c.campaign_id) }; }
      return { as_of: asOf, campaigns: all };
    }
    case 'get_weekly_performance': {
      const c = findCampaign(P, args?.campaign); if (!c) return { error: `No campaign matches '${args?.campaign}'.` };
      const w = weekly(P, asOf, c.campaign_id)[0];
      return { as_of: asOf, campaign: c.campaign_name, rule: `band uses ${P.settings.window_weeks}-week rolling cost per registration: scale ≤ target, change ≤ ${P.settings.stop_multiplier}× target, stop above`, weeks: w.weeks.filter(x => x.spend_inr || x.registrations || x.window_spend_inr) };
    }
    case 'get_recommendations': return { as_of: asOf, rule: { window_weeks: P.settings.window_weeks, stop_multiplier: P.settings.stop_multiplier, consecutive_stop_weeks: P.settings.consecutive_stop_weeks, target_cpr_default: 'marketing budget ÷ registration goal of the target in force, unless the campaign has its own target' }, calls: flags(P, asOf) };
    case 'diagnose_funnel': return diagnose(P, asOf);
    case 'get_data_quality': return dataQuality(P);
    case 'get_targets_and_settings': return { targets: P.targets, settings: P.settings, campaigns: P.campaigns.map(c => ({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, owner_name: c.owner_name, status: c.status, plan_spend_inr: c.plan_spend_inr, target_cpr_inr: c.target_cpr_inr, hard_stop_cpr_inr: c.hard_stop_cpr_inr, expected_showup: c.expected_showup, elasticity_override: c.elasticity_override, notes: c.notes })), event: P.event };
    case 'simulate_plan': {
      const ov: Record<string, number> = {};
      for (const x of args?.spend_changes || []) { const c = findCampaign(P, x.campaign_id); if (!c) return { error: `Unknown campaign ${x.campaign_id}` }; ov[c.campaign_id] = Number(x.plan_spend_inr); }
      const so = args?.base_elasticity ? { elasticity: { ...P.settings.elasticity, base: Number(args.base_elasticity) } } : undefined;
      const r = planner(P, ov, so as any);
      return { ...r, scenarios: r.scenarios.map(s => ({ ...s, by_campaign: s.scenario === 'base' ? s.by_campaign : undefined })) };
    }
    case 'query_data': {
      const filters = (args?.filters || []).map((f: any) => ({ column: f.column, op: f.op, value: f.op === 'in' ? String(f.value ?? '').split(',').map((x: string) => x.trim()) : f.value }));
      return query(P, { table: args?.table, filters, group_by: args?.group_by, metric: { fn: args?.metric_fn || 'count', column: args?.metric_column }, as_of: asOf, limit: args?.limit });
    }
    case 'calculate': try { return { expression: args?.expression, result: calculate(args?.expression) }; } catch (e: any) { return { error: e.message }; }
    case 'list_tasks': return { tasks: P.tasks.filter(t => (!args?.status || t.status === args.status) && (!args?.owner_name || String(t.owner_name || '').toLowerCase().includes(String(args.owner_name).toLowerCase())) && (!args?.campaign_id || t.campaign_id === args.campaign_id)) };
    case 'propose_task': {
      const c = args?.campaign_id ? findCampaign(P, args.campaign_id) : null;
      const values: any = { title: args.title, description: args.description || args.reason, owner_name: args.owner_name || c?.owner_name || null,
        due_date: /^\d{4}-\d{2}-\d{2}$/.test(args?.due_date || '') ? args.due_date : null, campaign_id: c?.campaign_id || null, priority: ['low', 'medium', 'high'].includes(args?.priority) ? args.priority : 'medium' };
      const a: ProposedAction = { id: `a${actions.length + 1}`, kind: 'create_task', summary: `Create task “${values.title}”${values.owner_name ? ` · owner ${values.owner_name}` : ''}${values.due_date ? ` · due ${values.due_date}` : ''}`, reason: args.reason, mutation: { op: 'insert', table: 'tasks', values } };
      actions.push(a); return { proposed: true, awaiting_user_confirmation: true, action: a.summary };
    }
    case 'propose_campaign_change': {
      const c = findCampaign(P, args?.campaign_id); if (!c) return { error: `Unknown campaign ${args?.campaign_id}` };
      if (!CAMPAIGN_FIELDS.includes(args?.field)) return { error: `Field must be one of ${CAMPAIGN_FIELDS.join(', ')}` };
      const a: ProposedAction = { id: `a${actions.length + 1}`, kind: 'update_campaign', summary: `${c.campaign_name}: set ${args.field} from ${c[args.field] ?? 'empty'} to ${args.new_value}`, reason: args.reason, mutation: { op: 'update', table: 'campaigns', row_id: c.row_id, values: { [args.field]: args.new_value } } };
      actions.push(a); return { proposed: true, awaiting_user_confirmation: true, action: a.summary };
    }
    case 'propose_task_update': {
      const t = P.tasks.find(x => Number(x.row_id) === Number(args?.row_id)); if (!t) return { error: `No task with row_id ${args?.row_id}` };
      const values: any = {}; for (const k of ['status', 'owner_name', 'due_date', 'priority']) if (args?.[k]) values[k] = args[k];
      const a: ProposedAction = { id: `a${actions.length + 1}`, kind: 'update_task', summary: `Task “${t.title}”: ${Object.entries(values).map(([k, v]) => `${k} → ${v}`).join(', ')}`, reason: args.reason, mutation: { op: 'update', table: 'tasks', row_id: t.row_id, values } };
      actions.push(a); return { proposed: true, awaiting_user_confirmation: true, action: a.summary };
    }
    default: return { error: `Unknown tool ${name}` };
  }
}

// Live briefing: headline numbers computed from the database on every request (never stored text).
// It lets the model answer common questions in one step instead of several tool round trips.
export function briefing(P: Prepared): string {
  const d = defaultAsOf(P);
  const T = totals(P, d), C = byCampaign(P, d), F = flags(P, d), D = diagnose(P, d), PJ = projection(P, d);
  const t = T.target;
  const lines = [
    `LIVE BRIEFING (computed now from the database, as of ${d}; for other dates or details use the tools)`,
    `Totals: identified ${T.identified_external_people}, registered ${T.registered_external_people}, confirmed ${T.confirmed_external_people}, verified visitors ${T.verified_external_visitors} (${T.visitors_from_campaigns} via campaigns + ${T.walk_in_or_unattributed_visitors} walk-ins), spend ₹${T.marketing_spend_inr}.`,
    t ? `Target in force (${t.version}, from ${t.effective_at}): identified ${t.identified_goal}, registrations ${t.registration_goal}, visitors ${t.visitors_goal}, budget ₹${t.budget_inr}. Achieved: identified ${T.vs_target?.identified_pct}%, registered ${T.vs_target?.registered_pct}%, visitors ${T.vs_target?.visitors_pct}%, budget used ${T.vs_target?.budget_used_pct}%.` : 'No target in force.',
    `Registration statuses now: ${Object.entries(T.registration_status_counts).map(([k, v]) => `${k} ${v}`).join(', ')}.`,
    `Projection/result: ${PJ.mode}, ${PJ.projected_visitors} visitors.`,
    `Overall stage rates: identified→started ${D.overall_stage_rates_pct.identified_to_started}%, started→registered ${D.overall_stage_rates_pct.started_to_registered}%, registered→confirmed ${D.overall_stage_rates_pct.registered_to_confirmed}%, confirmed→visited ${D.overall_stage_rates_pct.confirmed_to_visited}%.`,
    'Per campaign (spend | identified | registered | confirmed | visitors | show-up = visitors÷registered | ₹/registration | ₹/visitor | share of spend → share of campaign visitors | call):',
    ...C.map(c => `- ${c.campaign_id} ${c.campaign_name} (owner ${c.owner_name}): ₹${c.spend_inr} | ${c.identified_people} | ${c.registered_people} | ${c.confirmed_people} | ${c.verified_visitors} | ${c.showup_pct}% | ₹${c.cost_per_registration_inr} | ₹${c.cost_per_visitor_inr} | ${c.share_of_spend_pct}% → ${c.share_of_campaign_visitors_pct}% | ${F.find(f => f.campaign_id === c.campaign_id)?.recommendation}`),
    `Bottlenecks: ${D.stage_rates_by_campaign_pct.map((r: any) => `${r.campaign_name}: ${r.bottleneck}`).join('; ')}.`,
    `Show-up among confirmed with vs without a signal: ${D.engagement_signals_among_confirmed.map((x: any) => `${x.signal} ${x.showup_with_pct ?? '–'}% vs ${x.showup_without_pct ?? '–'}%`).join('; ')} (associations, not causes).`,
    `Spend saturation (₹/registration first half → second half): ${D.spend_saturation_check.map((x: any) => `${x.campaign_name} ₹${x.first_half_cpr_inr}→₹${x.second_half_cpr_inr}`).join('; ')}.`,
    `Gate: ${D.gate.external_people_seen_at_gate_never_verified} external people seen at the gate but never verified; peak hour ${D.gate.peak_admission_hour ? `${D.gate.peak_admission_hour.hour} (${D.gate.peak_admission_hour.admissions} admissions)` : 'n/a'}.`,
    `Open tasks: ${P.tasks.filter(x => x.status !== 'done').length}.`,
  ];
  return lines.join('\n');
}

export function systemPrompt(P: Prepared): string {
  const asOf = defaultAsOf(P);
  return `You are the Growth Analyst & Copilot inside the CampusFest Growth Center, used by the festival's growth team (goal: maximise verified unique external visitors).

DATA YOU WORK ON (live, from the app's database; it may have been edited since you last looked):
- Event: ${P.event.event_name}, ${eventStartDate(P)} to ${eventEndDate(P)}. Records cover ${P.event.history_start} to ${P.event.history_end}. Currency INR. Data is synthetic.
- Default snapshot date: ${asOf} (latest in the data). If the user names a date, pass it as as_of. "Today" in this app means ${asOf} unless the user says otherwise.
- Campaigns: ${P.campaigns.map(c => `${c.campaign_id} ${c.campaign_name} (${c.channel}, owner ${c.owner_name})`).join('; ')}.
- Tables: daily campaign activity and spend (anonymous counts), identified people, engagement actions, registrations, registration status history, gate check-ins, targets, tasks.
- Counting rules already applied by the tools: duplicates removed by source ID; status = latest version on the date; attendance = admitted AND verified AND external, each person once; nothing after the date is visible; reach and impressions are not unique people.

NOT IN THE DATA (say so plainly if asked): ticket prices or revenue, demographics (age, gender, college or city of a person), per-college or per-ambassador breakdowns, creative or ad-level results, sponsor money, survey or satisfaction data, causal uplift of any campaign (only associations), anything about future editions except the planner's assumption-based model.

HOW TO ANSWER
1. Get every number from a tool. Never estimate from memory or general marketing knowledge. Tools already return rates, shares and costs; use calculate only for a number no tool gives you. Ask for all the tools you need in the same step (several calls at once) and answer within 3 tool rounds.
2. Say which date the numbers are for, and name the source (for example: "campaign performance, as of 2025-04-20").
3. Separate evidence from assumption. Measured numbers are evidence. Projections, planner outputs, elasticities, targets and settings are assumptions or plans; label them so. Associations are not causes.
4. If the data cannot answer, say so, say what is missing, and offer the closest answer the data supports. Do not guess. If a tool returns an error about a missing column, treat that as "not in the data".
5. Diagnose with comparisons: against target, against other campaigns, against earlier weeks. Name the bottleneck stage.
6. Recommendations: say what to scale, change or stop, by how much, and the number behind it. Prefer the app's scale/change/stop rule (get_recommendations) and the planner for budget moves.
7. Actions: when the user wants something done (or agrees to your suggestion), call propose_task, propose_campaign_change or propose_task_update. Then tell the user it is waiting for their confirmation in the card below. Never say it is done or saved.
8. Follow-ups refer to the conversation so far; keep the same date and campaign unless the user changes them.
9. Be concise: a direct answer first, then up to 5 short bullets with the numbers. Indian number formatting with ₹ (for example ₹2,74,000). No tables wider than 4 columns.
10. Speed: if the live briefing below already answers the question for the default date, answer directly without calling tools. Call tools for other dates, weekly detail, records, plans, calculations not in the briefing, or actions.

${briefing(P)}`;
}

// ---------- Gemini ----------
// Model choice: GEMINI_MODEL if set; otherwise the "latest Flash" alias, then whatever Flash
// models this API key can use (from the models list), then gemini-2.5-flash.
let modelCache: string | null = null;
export async function candidateModels(apiKey: string, preferred?: string, includeLite = false): Promise<string[]> {
  const list: string[] = [];
  // GEMINI_MODEL may hold one model or a comma-separated list; when set, only those are used.
  if (preferred) { const own = preferred.split(',').map(x => x.trim()).filter(Boolean); if (modelCache && own.includes(modelCache)) own.unshift(modelCache); return own.filter((m, i, a) => a.indexOf(m) === i); }
  if (modelCache) list.push(modelCache);
  list.push('gemini-flash-latest');
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': apiKey } });
    const j: any = await r.json();
    const flash = (j.models || [])
      .filter((m: any) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m: any) => String(m.name).replace('models/', ''))
      .filter((n: string) => /flash/.test(n) && !/(image|tts|live|audio|preview|exp|embedding|transcribe|omni)/.test(n) && (includeLite || !/lite/.test(n)))
      .sort((a: string, b: string) => b.localeCompare(a, undefined, { numeric: true }));
    list.push(...flash);
  } catch { /* listing is optional */ }
  list.push('gemini-2.5-flash');
  return list.filter((m, i, a) => a.indexOf(m) === i);
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const TRANSIENT = new Set([500, 502, 503, 504]);

// One instance per chat request. The first model that answers is pinned for the rest of the
// request, because Gemini's thought signatures from one model are not valid for another.
export function geminiLLM(apiKey: string, model?: string): LLM & { log: any[] } {
  let pinned: string | null = null;
  const log: any[] = [];
  return {
    log,
    async generate({ system, contents, tools, final, deadline }) {
      const models = pinned ? [pinned] : (await candidateModels(apiKey, model)).slice(0, 6);
      const tried: string[] = [];
      const left = () => (deadline ? deadline - Date.now() : 100000);
      for (const m of models) {
        let thinking = true;
        for (let attempt = 0; attempt < 3; attempt++) {
          if (left() < 4000) throw new Error('TIME_UP');
          const thinkingConfig = /2\.5/.test(m) ? { thinkingBudget: 512 } : { thinkingLevel: 'low' };
          const t0 = Date.now();
          const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), Math.max(3000, Math.min(pinned ? 60000 : 30000, left() - 2000)));
          let r: Response;
          try {
            r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
              method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
              body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents,
                tools: [{ functionDeclarations: tools.map(t => (t.parameters ? t : { name: t.name, description: t.description })) }],
                toolConfig: { functionCallingConfig: { mode: final ? 'NONE' : 'AUTO' } },
                generationConfig: { temperature: 0.2, ...(thinking ? { thinkingConfig } : {}) } }),
            });
          } catch (e: any) {
            clearTimeout(timer);
            log.push({ model: m, status: e?.name === 'AbortError' ? 'timeout' : 'network error', ms: Date.now() - t0 });
            if (e?.name === 'AbortError') { if (!pinned && left() > 8000) { tried.push(`${m} busy`); break; } throw new Error('TIME_UP'); }
            throw e;
          }
          clearTimeout(timer);
          log.push({ model: m, status: r.status, ms: Date.now() - t0 });
          const j: any = await r.json().catch(() => ({}));
          if (r.ok) {
            const cand = j?.candidates?.[0];
            if (!cand?.content?.parts) throw new Error(`Gemini returned no answer (${cand?.finishReason || j?.promptFeedback?.blockReason || 'empty'})`);
            pinned = m; modelCache = m;
            return { parts: cand.content.parts, raw: { role: 'model', ...cand.content }, model: m };
          }
          const msg = String(j?.error?.message || '');
          if (r.status === 400 && thinking && /think/i.test(msg)) { thinking = false; attempt--; continue; } // model without that thinking option
          if (TRANSIENT.has(r.status)) { // overloaded: one quick retry, then the next model
            tried.push(`${m} busy`);
            if (attempt < 1 && left() > 12000) { await sleep(1500); continue; }
            break;
          }
          if (r.status === 429) { // each model has its own free quota: move on to the next model
            tried.push(`${m} quota`);
            if (attempt < 1 && !/quota|exhaust|limit: 0|per day|PerDay/i.test(msg) && left() > 12000) { await sleep(2000); continue; } // per-minute burst: one retry
            break;
          }
          if (r.status === 404 || (r.status === 400 && /model|not supported|not found/i.test(msg)) || r.status === 403) { tried.push(`${m}: ${msg.slice(0, 80) || r.status}`); break; }
          throw new Error(`Gemini error ${r.status}: ${msg || 'unknown'}`);
        }
      }
      if (tried.length && tried.every(t => t.endsWith('quota')))
        throw new Error(`The free Gemini quota is used up for ${[...new Set(tried.map(t => t.replace(' quota', '')))].join(', ')} (free-tier limits reset daily at 1:30 pm IST). Add more models to GEMINI_MODEL, or enable billing on the Google AI Studio key.`);
      if (tried.length && tried.every(t => t.endsWith('busy') || t.endsWith('quota')))
        throw new Error(`Google's Gemini models are overloaded right now (tried ${[...new Set(tried.map(t => t.replace(' busy', '')))].join(', ')}). This is on Google's side; please ask again in a minute.`);
      throw new Error(`No usable Gemini model for this API key (${tried.join('; ')}). Set GEMINI_MODEL to a model listed in Google AI Studio.`);
    },
  };
}

export async function chat(history: ChatTurn[], message: string, llm: LLM, preloaded?: Prepared, budgetMs = Number(process.env.COPILOT_BUDGET_MS) || 100000) {
  const started = Date.now(); const deadline = started + budgetMs;
  const P = preloaded || await loadPrepared();
  const contents: any[] = history.slice(-12).map(t => ({ role: t.role, parts: [{ text: t.text }] }));
  contents.push({ role: 'user', parts: [{ text: message }] });
  const actions: ProposedAction[] = [];
  const trace: { tool: string; args: any; ok: boolean }[] = [];
  const system = systemPrompt(P);
  for (let step = 0; step < 6; step++) {
    // Running out of time or steps: ask for the final answer from what has been gathered.
    const final = step === 5 || Date.now() - started > budgetMs * 0.6;
    let res;
    try { res = await llm.generate({ system, contents, tools: TOOLS, final, deadline }); }
    catch (e: any) {
      if (e.message !== 'TIME_UP') throw e;
      return { reply: trace.length ? `I ran out of time before finishing (the free Gemini model was slow). I checked: ${[...new Set(trace.map(t => t.tool))].join(', ')}. Please ask again, or ask a narrower question.` : 'The free Gemini model is responding slowly right now. Please ask again in a moment.', actions, trace, timed_out: true };
    }
    const calls = res.parts.filter(p => p.functionCall);
    contents.push(res.raw || { role: 'model', parts: res.parts });
    if (!calls.length) {
      const text = res.parts.filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
      return { reply: text || 'I could not produce an answer.', actions, trace, model: res.model, ms: Date.now() - started };
    }
    const responses = calls.map(c => {
      let out: any;
      try { out = runTool(P, c.functionCall.name, c.functionCall.args || {}, actions); } catch (e: any) { out = { error: String(e.message || e) }; }
      trace.push({ tool: c.functionCall.name, args: c.functionCall.args || {}, ok: !out?.error });
      return { functionResponse: { name: c.functionCall.name, response: { result: out } } };
    });
    contents.push({ role: 'user', parts: responses });
  }
  return { reply: 'I needed too many steps to answer that. Try a narrower question.', actions, trace };
}
