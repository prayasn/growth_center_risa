# CampusFest Growth Center

**Live app:** https://growth-center-risa-brown.vercel.app

Hi! This is my submission for the RISA Labs Growth APM assignment. I picked **Challenge A: attendee growth**. The idea is simple: if I were running growth for a college fest, this is the one place I'd want open every morning. It shows where we stand, tells me why, suggests what to do next, and lets me turn that into a task without leaving the page.

It has three parts:
- **A dashboard**, to see what's happening and why.
- **A campaign and task tool**, to decide and act.
- **An AI copilot**, which you can chat with about the live data. It can also create tasks for you, but only after you click Confirm.

The 3-slide deck (Chennai, next edition) and the app use exactly the same numbers, so nothing on the slides is hand-typed.

---

## What you can do in the app

- **Overview:** see the whole funnel (identified → registered → confirmed → verified visitors) against the goals in force on any date, plus spend vs budget and a projection of final visitors. A date picker lets you replay the campaign from 15 Jan to 20 Apr.
- **Campaigns:** every campaign's funnel, show-up rate and cost per registration / visitor, and a weekly chart of cost per registration against its target.
- **Diagnose:**
  - where people drop out, and which campaign's weakest stage is where;
  - which campaigns take a big share of spend but bring a small share of visitors;
  - whether spend hit diminishing returns;
  - which behaviours go with people actually turning up;
  - what happened at the gate.
- **Plan & decide:** a scale / change / stop call for each campaign, with the reason in numbers. Plus a planner for next year's budget: change any channel's spend and the downside / base / stretch visitor numbers update.
- **Tasks:** owners, deadlines, priority and status. Tasks the copilot proposes land here once you confirm them.
- **Data:** every original record is editable. Change a spend figure, add a check-in, delete a row, and every number in the app recalculates. The page also shows exactly how 3,390 raw check-in rows become 2,050 counted visitors.
- **Settings:** targets, decision thresholds and planner assumptions. There's also a **Restore original dataset** button, so you can change data, test, and reset.

---

## How I counted things (and why)

The dataset came with a *Read me* sheet with some traps in it, so I followed its rules everywhere. I never modified the original data; the rules are applied each time a number is calculated:

- Some rows repeat after an import retry (same ID). They count once.
- When you pick a date, you only see what was known by the end of that day. Nothing from the future leaks in.
- A registration's status is its latest version as of that date.
- Someone counts as a visitor only if they were **admitted and verified** and are **external** (not staff, internal or test). Each person counts once, even if they scanned in several times.
- Reach and impressions aren't unique people, so I never treat them as people.
- **My choice:** a visitor is credited to the campaign on their registration. The 125 walk-ins count in the total but not in any campaign.

To make sure I got this right, I calculated everything twice: once in Python (pandas, in `analysis/`) and once in the app's own engine. They match exactly: 3,625 identified, 2,800 registered, 2,500 confirmed and 2,050 visitors, on ₹2,74,000 spend.

---

## What the data told me

| Campaign | Spend | Registered | Visitors | Show-up | ₹ per visitor |
|---|---|---|---|---|---|
| Student Referrals | ₹19,000 | 350 | 275 | 79% | 69 |
| Organic Search | ₹14,000 | 250 | 195 | 78% | 72 |
| College Partnerships | ₹31,000 | 450 | 385 | 86% | 81 |
| Community Groups | ₹16,000 | 200 | 165 | 83% | 97 |
| Campus Ambassadors | ₹42,000 | 520 | 390 | 75% | 108 |
| Paid Social | ₹93,000 | 680 | 340 | 50% | 274 |
| Creator Partners | ₹59,000 | 350 | 175 | 50% | 337 |

The fest missed its visitor goal by 150 (2,050 vs 2,200) and left ₹26,000 of budget unspent. The main reasons:

- **Paid channels:** Paid Social and Creators took **55% of the money but brought 27% of the visitors**, and only half the people they signed up actually showed up.
- **Diminishing returns:** Paid Social's first ₹52,800 cost ₹222 per visitor; the last ₹40,200 cost ₹394 per visitor.
- **Nurture emails:** they made no difference to show-up (77.2% vs 76.9%).
- **Active interest:** people who downloaded the brochure (82% vs 71%) or asked a question (86% vs 76%) were much more likely to come. These are associations, not proof of cause.

So the problem wasn't reach. It was *who* we reached and whether they turned up.

---

## The target and how I got there

**Base target: about 2,600 verified visitors (+27%). Stretch: about 3,200 (+55%). Same ₹3,00,000 budget.**

The model is simple on purpose:

```
channel visitors next year = last year's visitors × (new spend ÷ last year's spend)^e
```

- `e` is the diminishing-returns factor. I measured it from Paid Social's own data (about 0.6), used 0.6 for every channel in the base case, 0.8 for stretch and 0.4 for the downside.
- On top of that: a show-up program (+4 / +8 points), fixing gate losses (recovering 30 / 60 of the 60 people stuck at the gate), and walk-ins (125 / 188).

| | Downside | Base | Stretch |
|---|---|---|---|
| Visitors | 2,177 | 2,603 | 3,177 |
| ₹ per visitor | 138 | 115 | 94 |

The money moves like this:

| Channel | Last year | Next year |
|---|---|---|
| College Partnerships | ₹31k | ₹95k |
| Referrals | ₹19k | ₹45k |
| Ambassadors | ₹42k | ₹55k |
| Community + Organic | ₹30k | ₹45k |
| Show-up program | — | ₹20k |
| Paid Social | ₹93k | ₹40k (retargeting only) |
| Creators | ₹59k | ₹0 |

This planner runs live in the app, so you can change any number yourself.

**How I prioritised the bets:** expected gain = extra visitors × how confident I am. Confidence is 0.8 when last year's data directly backs it, and 0.6 when it rests only on an association.

| Bet | Expected gain |
|---|---|
| College Crews | 295 |
| Paid-on-attendance referrals | 149 |
| Show-up program | 85 |
| Pay-per-visitor ambassadors | 54 |
| Paid social | kept small with a strict stop rule |

---

## How we'll know if it's working

Each week, every channel's **4-week rolling cost per registration** is compared to its target:
- at or under the target: **scale**;
- up to 1.5× the target: **change** something;
- above 1.5× for two weeks in a row: **stop**. A campaign needs 4 active weeks before it can be stopped.

One thing I only found while building the app: with a plain week-by-week version of this rule, College Partnerships (the best channel) would have been stopped in early March. Its spend is paid every other week and sign-ups come in later. The 4-week rolling window fixes that. Replaying last year, the rule:
- stops Paid Social in the week of 3–9 March (₹411 per registration that week);
- stops Creators by 9 March;
- never stops College Partnerships.

After the event, the app switches to judging each campaign on its full-season cost per visitor against the average.

---

## The AI copilot

It runs on Google's Gemini (free tier) and **can't make up numbers**: every number it uses comes from tools that run the same calculations as the dashboard, on the live database. It can:
- answer questions, including follow-ups and unusual ones (it has a flexible query tool over the raw records);
- do exact maths with a calculator tool;
- run the planner;
- propose tasks or campaign changes. These only get saved when you click **Confirm**, and the change log records them as *copilot (confirmed by user)*.

It's also told to say plainly when the data can't answer something: ticket revenue, demographics, per-college results, sponsor money, or whether a campaign *caused* anything.

A workflow to try:
1. "How are we doing against the visitor goal, and why?"
2. "Which campaign should we cut?"
3. "Create a task for its owner." Then click Confirm, and check that it appears in Tasks.
4. "What was the ticket revenue?" It should tell you that isn't in the data.

---

## Sources

- Tamil Nadu higher-education enrolment rate of 52.3% (2023-24): [GKToday, from AISHE](https://www.gktoday.in/tamil-nadu-tops-india-in-higher-education-ger/)
- Chennai district has 28 universities and 415 colleges: [RAYSolute](https://www.raysolute.com/education-consulting-chennai.html)
- 186 engineering colleges in Chennai: [Careers360](https://engineering.careers360.com/colleges/ranking/top-engineering-colleges-in-chennai)
- Shaastra and Saarang 2026 each expect 80,000+ visitors, both in January: [Shaastra](https://news.careers360.com/iit-madras-shaastra-2026-technical-festival-january-2-6-campus-80-events-130-stalls-icon26-digital-governance-hear4you-5k-run/amp), [Saarang](https://news.careers360.com/iit-madras-to-hold-saarang-cultural-festival-from-january-8-12-footfall-over-80-thousand-social-campaign-pro-shows-world-music-fest/amp)
- Rendezvous (IIT Delhi) and Mood Indigo (IIT Bombay) footfall: [rdv-iitd.org](https://rdv-iitd.org), [IIT Bombay](https://iitb.ac.in/breaking-news/mood-indigo-2018)
- All 2025 campaign numbers are from the provided (synthetic) attendee dataset.

**Assumptions** (marked "(A)" on the slides):
- about 2 friends per registrant;
- about 1,000 students per institution;
- the diminishing-returns factors;
- the show-up lift and gate recovery;
- the venue can hold the day-1 crowd;
- April exam calendars won't clash.

---

## Running it yourself

- **Locally:** `npm install` then `npm run dev`. This starts a local database and the app, with no accounts needed. `npm test` runs all the checks.
- **Deploy:** this runs on Supabase (free) + Vercel (free). Set these environment variables in Vercel:
  - `DATABASE_URL`: the Supabase transaction pooler string
  - `GEMINI_API_KEY`: from Google AI Studio
  - `GEMINI_MODEL`: a comma-separated list, such as `gemini-3.6-flash,gemini-3.5-flash`

  Open the site and click **Load original data**; the app creates its own tables. To see which Gemini models your key can use right now, open `/api/status?copilot=all`.

---

## Tools I used

| Tool | Plan | What for |
|---|---|---|
| Claude (Anthropic) | Claude app | My working partner for the analysis, strategy, code and tests. I checked the assumptions, the counting rules and the outputs myself. |
| Python + pandas | free | An independent check of every number |
| React, TypeScript, Vite, Recharts | open source | The app |
| Supabase (Postgres) | free tier | The database |
| Vercel | Hobby (free) | Hosting |
| Gemini API via Google AI Studio | free tier | The copilot |
| PGlite, esbuild, Playwright | open source | Local testing, bundling, screenshots |

No templates were used.

**What I checked:**
- the app's numbers match pandas exactly;
- editing data changes the analytics;
- copilot proposals only save after Confirm;
- reset restores everything;
- the copilot handles a slow or overloaded Gemini gracefully.

---

## Known limitations (being honest)

- **Gemini free tier:** each model has a small daily request limit and is sometimes overloaded. The app moves through a list of models, retries, and tells you plainly if it can't get an answer, but on a heavy day the copilot can still run out. Limits reset daily at about 1:30 pm IST. Enabling billing on the key would remove this.
- **No login:** anyone with the link can edit. It's a demo, every change is logged, and Reset brings back the original data.
- **The live projection is simple:** it under-predicts late surges. On 15 March it projected 1,608 visitors against an actual 2,050.
- **"What moves show-up" is correlation:** the show-up program needs its holdout test to prove it works.
- **The planner's diminishing-returns factors are assumptions,** anchored on one channel's data.
- **Supabase's free tier pauses after about a week of no use,** so open the app once before reviewing.
- **The data is synthetic:** all names, people and campaigns are made up.
