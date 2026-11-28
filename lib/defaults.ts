// Defaults for app-only settings. Every value here is an ASSUMPTION or a PLAN choice, not a
// sourced fact. All of them are editable in the app (Manage → Settings / Campaign plan).

export interface Settings {
  elasticity: { base: number; stretch: number; downside: number };
  showup_lift_pts: { base: number; stretch: number; downside: number };
  gate_recovery_share: { base: number; stretch: number; downside: number };
  walkins_multiplier: { base: number; stretch: number; downside: number };
  plan_budget_inr: number;
  plan_target_visitors: number;
  stop_multiplier: number;
  consecutive_stop_weeks: number;
  projection_alert_pct: number;
  registration_close_date: string | null; // null → derived: 2 days before event start
  expected_walkins_current: number;       // walk-ins assumed in the live projection
  default_showup: number | null;          // null → derived: visitors goal ÷ registration goal in force
  showup_program_spend_inr: number;       // bet 3 budget, not tied to one campaign
  window_weeks: number;                   // rolling window for cost per registration (smooths lumpy spend and sign-up lag)
}

export const DEFAULT_SETTINGS: Settings = {
  elasticity: { base: 0.6, stretch: 0.8, downside: 0.4 },
  showup_lift_pts: { base: 0.04, stretch: 0.08, downside: 0 },
  gate_recovery_share: { base: 0.5, stretch: 1, downside: 0 },
  walkins_multiplier: { base: 1, stretch: 1.5, downside: 1 },
  plan_budget_inr: 300000,
  plan_target_visitors: 2600,
  stop_multiplier: 1.5,
  consecutive_stop_weeks: 2,
  projection_alert_pct: 0.1,
  registration_close_date: null,
  expected_walkins_current: 0,
  default_showup: null,
  showup_program_spend_inr: 20000,
  window_weeks: 4,
};

// Next-edition plan spend per campaign (from the strategy deck) and optional per-campaign rules.
export const DEFAULT_CAMPAIGN_PLAN: Record<string, { plan_spend_inr: number; hard_stop_cpr_inr?: number; elasticity_override?: number; notes?: string }> = {
  C01: { plan_spend_inr: 55000, notes: 'Bet 4: pay ambassadors per verified visitor' },
  C02: { plan_spend_inr: 40000, hard_stop_cpr_inr: 200, elasticity_override: 0.6, notes: 'Bet 5: retargeting only, first 6 weeks' },
  C03: { plan_spend_inr: 0, notes: 'Rejected: paid creators cut to zero' },
  C04: { plan_spend_inr: 95000, notes: 'Bet 1: College Crews' },
  C05: { plan_spend_inr: 45000, notes: 'Bet 2: referrals paid on gate admission' },
  C06: { plan_spend_inr: 20000, notes: 'Always-on' },
  C07: { plan_spend_inr: 25000, notes: 'Always-on' },
};

export function mergeSettings(s: Partial<Settings> | null | undefined): Settings {
  const d = DEFAULT_SETTINGS;
  const o: any = { ...d, ...(s || {}) };
  for (const k of ['elasticity', 'showup_lift_pts', 'gate_recovery_share', 'walkins_multiplier'] as const) {
    o[k] = { ...d[k], ...((s as any)?.[k] || {}) };
  }
  return o as Settings;
}
