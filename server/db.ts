// Database access. One Postgres connection string (DATABASE_URL) is all the app needs:
// on Supabase use the "Transaction pooler" URI (port 6543). Locally, dev/server.ts starts an
// in-process Postgres (PGlite) and sets DATABASE_URL to it.
import postgres from 'postgres';

let _sql: postgres.Sql | null = null;

export function sql(): postgres.Sql {
  if (!_sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set. Add it in Vercel → Settings → Environment Variables.');
    _sql = postgres(url, {
      prepare: false,            // required for Supabase's transaction pooler
      max: 1,                    // one connection per function instance; queries run one after another
      idle_timeout: 20,
      connect_timeout: 15,
      onnotice: () => {},
      fetch_types: false,        // skip the array-type lookup on connect (not needed here)
      ssl: url.includes('localhost') || url.includes('127.0.0.1') ? false : 'require',
    });
  }
  return _sql;
}

// Raw source tables: every column of the provided workbook is kept, plus a surrogate row_id.
// Source IDs are NOT primary keys on purpose: the workbook contains import-retry duplicates,
// and the read-me asks us to keep the original data and deduplicate when counting.
export const SOURCE_TABLES: Record<string, string[]> = {
  event: ['event_name', 'history_start', 'history_end', 'event_starts_at', 'event_ends_at', 'timezone', 'currency', 'fictional'],
  targets: ['effective_at', 'identified_external_people_goal', 'registration_goal', 'unique_external_visitors_goal', 'marketing_budget_inr', 'target_version'],
  campaigns: ['campaign_name', 'channel', 'target_audience', 'objective', 'owner_name', 'created_at', 'planned_start_at', 'planned_end_at', 'campaign_id', 'owner_id'],
  daily_marketing: ['campaign_name', 'owner_name', 'activity_date', 'impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr', 'platform', 'activity_id', 'campaign_id', 'owner_id'],
  people: ['person_name', 'person_type', 'first_seen_at', 'first_touch_source', 'first_campaign_name', 'owner_name', 'person_id', 'first_campaign_id', 'owner_id'],
  interactions: ['person_name', 'campaign_name', 'owner_name', 'occurred_at', 'event_type', 'detail', 'interaction_id', 'person_id', 'campaign_id', 'owner_id'],
  registrations: ['person_name', 'campaign_name', 'owner_name', 'registered_at', 'registration_id', 'person_id', 'campaign_id', 'owner_id'],
  registration_history: ['person_name', 'campaign_name', 'owner_name', 'effective_at', 'status', 'history_id', 'registration_id', 'person_id', 'campaign_id', 'owner_id'],
  checkins: ['person_name', 'campaign_name', 'owner_name', 'occurred_at', 'result', 'verification', 'source', 'event_id', 'person_id', 'registration_id', 'campaign_id', 'owner_id'],
};

const INT_COLS = new Set(['identified_external_people_goal', 'registration_goal', 'unique_external_visitors_goal', 'marketing_budget_inr',
  'impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr']);
export const isIntCol = (c: string) => INT_COLS.has(c);

// App-only columns added to campaigns (plan and threshold settings). Null = use the default rule.
export const CAMPAIGN_APP_COLS = ['status', 'plan_spend_inr', 'target_cpr_inr', 'hard_stop_cpr_inr', 'expected_showup', 'assumed_cpv_inr', 'elasticity_override', 'notes'];

export function schemaSQL(): string {
  const parts: string[] = [];
  for (const [t, cols] of Object.entries(SOURCE_TABLES)) {
    const defs = cols.map(c => {
      if (c === 'fictional') return `${c} boolean`;
      if (INT_COLS.has(c)) return `${c} integer`;
      return `${c} text`;
    });
    if (t === 'campaigns') {
      defs.push(`status text default 'active'`, 'plan_spend_inr integer', 'target_cpr_inr double precision', 'hard_stop_cpr_inr double precision',
        'expected_showup double precision', 'assumed_cpv_inr double precision', 'elasticity_override double precision', 'notes text');
    }
    parts.push(`create table if not exists ${t} (row_id serial primary key, ${defs.join(', ')});`);
  }
  parts.push(`create table if not exists tasks (row_id serial primary key, title text not null, description text, campaign_id text,
    owner_name text, due_date text, status text default 'todo', priority text default 'medium', source text default 'user',
    created_at text, updated_at text);`);
  parts.push(`create table if not exists activity_log (row_id serial primary key, at text, actor text, action text, entity text, entity_id text, detail jsonb);`);
  parts.push(`create table if not exists app_meta (key text primary key, value jsonb);`);
  parts.push(`create index if not exists idx_inter_person on interactions(person_id);`);
  parts.push(`create index if not exists idx_rh_reg on registration_history(registration_id);`);
  return parts.join('\n');
}

let schemaReady = false;
export async function ensureSchema() {
  if (schemaReady) return;
  const s = sql();
  await s.unsafe(schemaSQL());
  schemaReady = true;
}

export function nowIST(): string {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000);
  return d.toISOString().slice(0, 19);
}

export async function bumpVersion(): Promise<number> {
  const s = sql();
  const r = await s`insert into app_meta(key, value) values ('version', '1'::jsonb)
    on conflict (key) do update set value = to_jsonb(coalesce((app_meta.value)::text::int, 0) + 1) returning value`;
  return Number(r[0].value);
}

export async function logActivity(actor: string, action: string, entity: string, entityId: string | null, detail: unknown) {
  const s = sql();
  await s`insert into activity_log(at, actor, action, entity, entity_id, detail) values (${nowIST()}, ${actor}, ${action}, ${entity}, ${entityId}, ${s.json(detail as any)})`;
}
