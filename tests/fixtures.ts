import { readFileSync } from 'fs';
import { DEFAULT_CAMPAIGN_PLAN } from '../lib/defaults';
import type { Raw } from '../lib/engine';
export function seedRaw(): Raw {
  const s = JSON.parse(readFileSync(new URL('../data/seed.json', import.meta.url), 'utf8'));
  s.campaigns = s.campaigns.map((c: any, i: number) => ({ ...c, row_id: i + 1, status: 'active', target_cpr_inr: null, expected_showup: null, assumed_cpv_inr: null, hard_stop_cpr_inr: null, elasticity_override: null, ...DEFAULT_CAMPAIGN_PLAN[c.campaign_id] }));
  return { ...s, tasks: [], settings: null };
}
