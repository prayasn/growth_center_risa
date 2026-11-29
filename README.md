# CampusFest Growth Center

**Live app:** https://growth-center-risa-brown.vercel.app

**Challenge A: Attendee growth.** This is the command center a festival growth team would use to run, monitor and adjust its attendee campaign:

- **Analytics dashboard:** measure and diagnose performance.
- **Campaign and task tool:** decide and execute.
- **Embedded AI copilot:** answers from the live campaign data and turns insights into tasks once you confirm them.

Companion to the 3-slide strategy deck (Chennai, next edition). The deck's numbers and the app's numbers come from the same calculations.

---

## 1. What it does

| Need from the brief | Where it lives | What it does |
|---|---|---|
| **Measure** | Overview, Campaigns | The full funnel: identified → registered → confirmed → verified visitors. Also targets vs actuals (the target version in force on the selected date), spend vs budget, conversion rates, cost per identified person / registration / visitor, and a projection of final visitors. A date picker replays any day from 15 Jan to 20 Apr. |
| **Diagnose** | Diagnose, Campaigns | Stage conversion by campaign against the all-campaign rate, with each campaign's bottleneck stage. Also: share of spend vs share of visitors; a spend saturation check (cost per registration, first vs second half); engagement signals vs show-up; show-up by registration lead time; opt-outs; gate losses; peak entry hour. |
| **Support decisions** | Plan & decide | A scale / change / stop call per campaign, with the numbers behind it. Also a next-edition budget planner (downside / base / stretch) that matches the deck: 2,177 / 2,603 / 3,177 visitors on ₹3,00,000. |
| **Manage execution** | Tasks, Data, Settings | Tasks with owner, deadline, priority and status. Campaign owner / status / plan / thresholds. Every source record can be edited, added or deleted. Every change recalculates all analytics and is written to a change log. |
| **AI copilot** | Right-hand panel | Gemini with 14 tools that run the same calculations as the dashboard on the live database. It proposes tasks and campaign changes; nothing is saved until you click **Confirm**. It says when the data cannot answer. |

**Reset:** Settings → *Restore original dataset* reloads every original row, duplicates included, so reviewers can change data, test, and restore.

---

## 2. How the numbers are counted

The provided workbook's *Read me* and *Field guide* set the rules. They are applied in code every time a number is calculated (`lib/engine.ts`). The source rows are never altered.

| Rule | Source |
|---|---|
| Rows with a repeated source ID (`activity_id`, `history_id`, `event_id`, `interaction_id`) are import copies and count once. 2 marketing, 4 status and 20 check-in rows in the original data. | Read me |
| A selected date means the end of that day in IST. Nothing after it is visible, so there is no leakage into earlier snapshots. | Read me |
| A registration's status on a date = its latest status version at or before that date. | Read me, Field guide |
| Attendance = check-in with result `admitted` **and** verification `verified`, by an **external** person. Each person counts once, however many admissions they have. | Read me, Field guide |
| Internal, staff and test people are excluded from every target metric. | Field guide (targets count distinct external people) |
| Targets in force = the latest target version effective on or before the date. The goal changes from 1,800 to 2,200 visitors on 15 Mar. | Read me |
| Spend = net posted amounts. Vendor credits are negative. | Field guide |
| Reach, impressions, clicks and sessions are anonymous event counts. They are shown as activity, never as people, and never used to claim attendance. | Read me |
| **Choice:** campaign attribution = the campaign recorded on the registration / check-in (the same as first-touch in this data). Walk-ins with no campaign (125) count in totals but in no campaign. | Read me asks that the attribution choice be explained |

**Check (Data page):** 3,390 check-in rows → 3,370 after duplicates → 3,330 external → 3,250 admitted and verified → **2,050 unique verified visitors** (1,925 via campaigns + 125 walk-ins).

**Verified two ways.** The engine (`tests/engine.test.ts`) reproduces an independent pandas analysis exactly. The pandas script is in `analysis/`. Both give:
- 3,625 identified, 2,800 registered, 2,500 confirmed and 2,050 visitors, on ₹2,74,000 spend.
- On 15 Mar: 2,393 identified, 1,562 registered, 1,279 confirmed, ₹1,89,575 spent.
- Every campaign figure in the deck.

---

## 3. Calculations behind the deck

### 2025 baseline (data)

| Campaign | Spend | Registered | Visitors | Show-up (visitors ÷ registered) | ₹ per visitor |
|---|---|---|---|---|---|
| Student Referrals | ₹19,000 | 350 | 275 | 79% | 69 |
| Organic Search | ₹14,000 | 250 | 195 | 78% | 72 |
| College Partnerships | ₹31,000 | 450 | 385 | 86% | 81 |
| Community Groups | ₹16,000 | 200 | 165 | 83% | 97 |
| Campus Ambassadors | ₹42,000 | 520 | 390 | 75% | 108 |
| Paid Social | ₹93,000 | 680 | 340 | 50% | 274 |
| Creator Partners | ₹59,000 | 350 | 175 | 50% | 337 |
| **Total** | **₹2,74,000** | **2,800** | **1,925 + 125 walk-ins = 2,050** | 69% | 134 |

Key findings:
- **Paid channels:** Paid Social and Creators took 55% of spend for 27% of campaign visitors.
- **Saturation:** Paid Social's first ₹52,800 cost ₹222 per visitor; its last ₹40,200 cost ₹394.
- **Nurture emails:** no difference in show-up (77.2% with vs 76.9% without).
- **Active interest:** brochure downloaders showed up at 82% vs 71%, and question askers at 86% vs 76%. These are associations only.

### Target model (Slide 1)

```
campaign visitors(plan) = visitors(2025) × (plan spend ÷ spend(2025))^e
e = 0.6 base. Measured: Paid Social's visitors grew with spend^0.63 within 2025.
    0.8 stretch, 0.4 downside. Paid Social keeps its measured 0.6 in every scenario.
+ show-up program: +4 / +8 percentage points on confirmed registrants (base / stretch)
+ gate fixes: recover 50% / 100% of the 60 external people seen at the gate but never verified
+ walk-ins: 125 / 188
```

| | Downside | Base | Stretch |
|---|---|---|---|
| Visitors | 2,177 | **2,603** | 3,177 |
| vs 2025 | +6% | +27% | +55% |
| ₹ per visitor (₹3,00,000) | 138 | 115 | 94 |

**Plan spend per channel:**

| Channel | 2025 | Plan |
|---|---|---|
| College Partnerships | ₹31k | ₹95k |
| Referrals | ₹19k | ₹45k |
| Ambassadors | ₹42k | ₹55k |
| Paid Social | ₹93k | ₹40k |
| Creators | ₹59k | ₹0 |
| Community | ₹16k | ₹25k |
| Organic | ₹14k | ₹20k |
| Show-up program + gate | new | ₹20k |

The model is live in **Plan & decide**. Change any spend, elasticity or assumption and every number updates.

### Prioritisation (Slide 2)

Expected gain = extra visitors (base) × confidence. Confidence is High (0.8) when rates were measured in 2025 with no saturation seen, and Medium (0.6) when the case rests only on an association.

| Bet | Extra visitors | Extra ₹ | ₹ per extra visitor | Confidence | Expected gain |
|---|---|---|---|---|---|
| College Crews | +369 | +64k | 173 | High | 295 |
| Attendance-paid referrals | +186 | +26k | 140 | High | 149 |
| Show-up program + gate | +142 | +20k | 141 | Medium | 85 |
| Pay-per-visitor ambassadors | +68 | +13k | 191 | High | 54 |
| Retargeting-only paid social | −135 | −53k | saves 393 | High | frees budget |

### Scale / change / stop (Slide 3 and the app)

- **Signal:** cost per registration against the campaign's target.
- **Default target:** marketing budget ÷ registration goal of the target in force (₹86 until 14 Mar, ₹94 after). Each campaign can have its own target.
- **Bands:** scale at or under 1×; change up to 1.5×; stop above 1.5× for 2 weeks in a row. Paid Social also has a hard stop at ₹200 in any single week.

**Refinement found while building the app.** Applied week by week, this rule would have stopped **College Partnerships**, the best channel, in early March 2025. Its spend is paid in alternate weeks and sign-ups lag spend: ₹4,725 in the week of 24 Feb bought 8 registrations, then 64–97 a week from mid-March. So the app uses:
- a **4-week rolling** cost per registration;
- STOP only after a campaign has 4 active weeks.

Replayed on 2025 data:
- Paid Social is stopped in the week of 3–9 Mar by the hard stop (₹411 per registration).
- Creators are stopped by 9 Mar.
- College Partnerships is never stopped.

The window, multiplier and weeks are all editable in Settings, and tested in `tests/engine.test.ts`.

### Live projection (Overview)

```
projected visitors = Σ campaigns (registrations so far × expected show-up)
                   + (registrations in last 14 days ÷ 14) × days until registration closes × default show-up
                   + expected walk-ins
default show-up  = visitors goal ÷ registration goal in force (2,200 ÷ 3,200 = 68.8%), unless set per campaign
```

It is deliberately simple and conservative. On 15 Mar 2025 it projected 1,608 against an actual 2,050, because registrations accelerated late. It raises an alert when the projection is more than 10% under goal, which is the deck's week-8 rule.

---

## 4. Research and sources

The 2025 figures come from the provided Attendee Dataset (synthetic). Public sources for the Chennai case:

| Fact | Source |
|---|---|
| Tamil Nadu higher-education GER 52.3% (2023-24), 35.8 lakh enrolled | [GKToday, from AISHE](https://www.gktoday.in/tamil-nadu-tops-india-in-higher-education-ger/) |
| Chennai district: 28 universities, 415 colleges | [RAYSolute](https://www.raysolute.com/education-consulting-chennai.html) |
| Chennai: 186 engineering colleges | [Careers360](https://engineering.careers360.com/colleges/ranking/top-engineering-colleges-in-chennai) |
| Shaastra 2026: 80,000+ expected visitors (January) | [Careers360](https://news.careers360.com/iit-madras-shaastra-2026-technical-festival-january-2-6-campus-80-events-130-stalls-icon26-digital-governance-hear4you-5k-run/amp) |
| Saarang 2026: 80,000+ expected visitors (January) | [Careers360](https://news.careers360.com/iit-madras-to-hold-saarang-cultural-festival-from-january-8-12-footfall-over-80-thousand-social-campaign-pro-shows-world-music-fest/amp) |
| Rendezvous (IIT Delhi) 1,60,000+ footfall; Mood Indigo (IIT Bombay) ~1,45,000 (2018) | [rdv-iitd.org](https://rdv-iitd.org), [IIT Bombay](https://iitb.ac.in/breaking-news/mood-indigo-2018) |
| Sanity check: Instagram CPM ₹45–400, CPC ₹4–55 in India (2026). The dataset's Paid Social works out to CPM ₹286 and CPC ₹13.5, which is within range. | [upGrowth](https://upgrowth.in/instagram-ads-pricing-india-2026/) |

**Assumptions:** marked (A) on the slides and labelled in the app.
- about 2 friends per registrant;
- about 1,000 students per institution;
- elasticities 0.4 / 0.6 / 0.8;
- show-up lift of 4 / 8 points;
- gate recovery of 50% / 100%;
- walk-in growth;
- registration closes 2 days before the event;
- early-signal levels on Slide 3;
- the venue holds the day-1 crowd;
- April exam calendars.

---

## 5. The AI copilot

**Model:** Gemini via the Google AI Studio API (free tier). The deployment uses `gemini-3.6-flash`, falling back to `gemini-3.5-flash`.
- If `GEMINI_MODEL` is unset, it uses the `gemini-flash-latest` alias.
- If that fails, it falls back to the Flash models the key can access (read from the models list), then to `gemini-2.5-flash`.
- Thought signatures are passed back unchanged, as Gemini 3+ requires for function calling.

**Tools** (`server/copilot.ts`): all read the live database through the same engine as the dashboard.

| Tool | Purpose |
|---|---|
| `get_overview`, `get_campaign_performance`, `get_weekly_performance` | Measure |
| `diagnose_funnel`, `get_data_quality` | Diagnose |
| `get_recommendations`, `simulate_plan`, `get_targets_and_settings` | Decide |
| `query_data` | Flexible count / sum / average over deduplicated records, for unfamiliar questions. An unknown column returns an error, which the model treats as "not in the data". |
| `calculate` | Exact arithmetic (safe parser, no `eval`) for every ratio or difference the model states |
| `list_tasks`, `propose_task`, `propose_campaign_change`, `propose_task_update` | Execution. Proposals only; the user confirms in the UI. |

**Behaviour rules** (system prompt):
- every number comes from a tool;
- name the date;
- label evidence vs assumption, and association vs cause;
- say what is missing when the data can't answer (ticket revenue, demographics, per-college results, sponsor money, causal uplift);
- keep context across follow-ups;
- never claim an action is saved before the user confirms.

**Example workflow:**
1. "How are we doing against the visitor goal, and why?" → overview + diagnosis.
2. "Which campaign should we cut?" → scale/change/stop rule → Paid Social, with the numbers.
3. "Create a task for its owner" → **Proposed task** card → Confirm → it appears in Tasks, the change log records *copilot (confirmed by user)*, and the dashboard updates.
4. "What was the ticket revenue?" → "Not in the data", plus what the data can say instead.

---

## 6. Setup

### Run locally (no accounts needed)
```bash
npm install
npm run dev            # starts an in-process Postgres (PGlite) + the app on http://localhost:5173
# optional: GEMINI_API_KEY=... npm run dev   (real copilot)
#           COPILOT_MOCK=1 npm run dev        (scripted stand-in, for UI testing without a key)
npm test               # engine parity, API integration, Gemini payload tests
```

### Deploy (free: Supabase + Google AI Studio + Vercel)
1. **Supabase** → New project (free). Copy its *Transaction pooler* connection string (port 6543) from Project → Connect, and put in the database password.
2. **Google AI Studio** → *Get API key*.
3. **Vercel** → *Add New Project* → import this GitHub repo. Leave the framework as "Other"; `vercel.json` sets build and output. Add environment variables:
   - `DATABASE_URL`: the Supabase pooler URI
   - `GEMINI_API_KEY`: the AI Studio key
   - `GEMINI_MODEL`: one model or a comma-separated list, used in that order. The live deployment uses `gemini-3.6-flash,gemini-3.5-flash`.
     - To pick yours, open `/api/status?copilot=1`. It pings each Flash model your key can use and shows which ones answer and how fast.
     - On the free tier, the newest models often don't answer at all.
4. Deploy, open the site, and click **Load original data**. The app creates its own tables on first run, so no SQL editor is needed.

`api/*.js` are pre-bundled from `functions/`, `server/` and `lib/`. Run `npm run build:api` after changing server code.

---

## 7. Tools used

| Tool | Plan | Used for |
|---|---|---|
| Claude (Anthropic) | Claude app | Data analysis, strategy drafting, code, tests and README with me. I reviewed every assumption, the counting rules and the outputs. |
| Python, pandas | Free | Independent baseline analysis (`analysis/`) |
| TypeScript, React 19, Vite, Recharts | Open source | Frontend and calculations |
| PostgreSQL on Supabase | Free tier | Persistent data |
| Vercel | Hobby (free) | Hosting and serverless API |
| Gemini API (Google AI Studio) | Free tier | Copilot model |
| PGlite, esbuild, Playwright | Open source | Local Postgres for tests, API bundling, UI screenshots |

Nothing was copied from templates. The counting rules follow the dataset's read-me.

**Verified:**
- the engine against pandas;
- API integration on a real Postgres wire protocol: seed, read, edit (analytics change), validation errors, settings, copilot proposal → confirm → saved, reset;
- the exact Gemini request payloads, with a fake network;
- a UI walk-through of every page, with screenshots.

---

## 8. Known limitations

- **No login:** anyone with the link can edit (it is a demo). Settings → Reset restores the original data, and every change is logged.
- **Free-tier Gemini:** the copilot answers within a 50-second budget to stay inside Vercel's 60-second limit.
  - It keeps thinking short and asks for its tools in as few rounds as possible.
  - If a model is busy, it retries once and then moves to the next model.
  - If time runs out, it says so plainly rather than failing.
  - Free-tier availability changes; `/api/status?copilot=1` shows which models currently answer.
- **Projection:** a trailing-rate projection; it under-predicts late surges (see §3).
- **Associations:** engagement signals vs show-up are associations; the show-up program needs its holdout test to prove an effect.
- **Planner:** its elasticities are assumptions anchored on one measured channel.
- **Supabase free tier:** pauses after about a week without traffic. Open the app once before a review.
- **Synthetic data:** names, people and campaigns are fictional.
