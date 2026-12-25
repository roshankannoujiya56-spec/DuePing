# DuePing — Get Paid Without Chasing

Accounts receivable and payment collection platform built for Indian freelancers, consultants, and digital agencies.

## Features Included

- **Landing Page**: Conversion-focused marketing site (Hero, Problem/Solution, Asymmetric Features, Dashboard Preview, How It Works, INR Pricing, FAQ, Quiet Footer). Zero invented testimonials or customer counts.
- **Authentication & Demo Workspace**: Sign up, Sign in, Forgot password, Reset password wired to Supabase Auth when configured, plus an explicit local Demo Workspace for immediate exploration (`?autostart=1` jumps straight to the dashboard).
- **Financial Dashboard**: Summary cards (Total Outstanding, Overdue Amount, Collected This Month, Upcoming Payments), Collection Overview chart, Overdue Invoices table, Today's Follow-ups queue, Upcoming Payments, and Client Payment Insights.
- **Client Management**: Full CRUD, search, filter, optional GSTIN validation, client profile view with total billed, total collected, outstanding balance, average payment delay, on-time percentage, and transparent internal reliability label.
- **Invoice & Payment Ledger**: Integer-paise INR math (`amount_paise`, `paid_amount_paise`), automatic overdue derivation, partial payment recording (UPI/NEFT/RTGS/IMPS/Bank Transfer/Card/Cash), mark-as-paid, draft-only deletion, search/status filters, due-date sorting, and print-ready PDF invoice view.
- **AI Payment Reminder Engine**: Server-side `/api/reminders/generate` endpoint using `@google/genai` (`gemini-helium` via `ai.interactions.create`), Zod validation, sliding-window rate limiting, English & Hinglish support across 4 tones (`Friendly`, `Professional`, `Polite but firm`, `Urgent`), editable messages, copy, regenerate, reminder history, and deterministic template fallback when AI is unavailable.
- **WhatsApp-Assisted Workflow**: Properly encoded `https://wa.me/<digits>?text=<encoded>` click-to-chat links, copy button, and manual `"Prepared"` / `"Marked as sent"` tracking (never claims automated delivery).
- **Smart Follow-up Rules & Queue**: Configurable cadence rules (before due, on due, 3d/7d/14d overdue) driving a manual execution queue.
- **Analytics & CSV Export**: Recharts visualizations (Monthly Collections, Outstanding Balance Trend, Overdue Ageing buckets, Paid vs Unpaid, Client-wise Outstanding), date filters (`7d`, `30d`, `90d`, `year`, `custom`), and formula-safe CSV export.
- **Pricing & Subscription Entitlements**: Free (`₹0/mo`), Pro (`₹499/mo`), and Agency (`₹999/mo`) plans with enforced feature gates and development preview switching (ready for future Razorpay integration).

## Architecture

```
server.ts                     Express server + Vite dev middleware + /api/reminders/generate + rate limiting
render.yaml                   Free-tier Render Blueprint (Node 22, builds Vite dist, runs node server.ts)
supabase/schema.sql           PostgreSQL schema, integrity triggers, atomic rule seeding & strict RLS policies
src/types/domain.ts           Shared TypeScript types using integer paise
src/utils/money.ts            INR formatting and integer-paise parsing
src/utils/invoices.ts         Overdue derivation, ageing buckets, client metrics, WhatsApp URL, GSTIN validator
src/utils/reminderTemplates.ts Deterministic English & Hinglish reminder templates
src/utils/csv.ts              CSV builder with formula-injection neutralization
src/utils/domain.test.ts      Domain unit tests (node:test)
src/utils/schema.test.ts      Static SQL RLS & seeding contract tests (node:test)
src/lib/supabase.ts           Safe Supabase client initializer (public anon key only)
src/services/duepingDb.ts     Authenticated Supabase CRUD layer (profiles, clients, invoices, payments, reminders, follow_up_rules, read-only subscription_records)
src/services/storage.ts       Demo Mode persistence + DEFAULT_FOLLOW_UP_RULES
src/data/demoSeed.ts          Sample Indian agency data strictly scoped to Demo Mode
src/components/*              Modular React UI views & reusable primitives
```

## Environment Variables (₹0 Free Stack)

Copy `.env.example` to `.env` locally — or add these inside **Google AI Studio → Settings → Secrets** (never paste secret keys into chat and never commit `.env`).

| Variable | Scope | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | **Server only** | Gemini API key for `/api/reminders/generate` (never prefixed with `VITE_`) |
| `VITE_SUPABASE_URL` | Client public | Supabase Project URL (`https://<project-ref>.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | Client public | Supabase public `anon` key (protected by PostgreSQL RLS) |
| `SUPABASE_URL` | Server only | Same Supabase Project URL for server-side Bearer JWT verification |
| `SUPABASE_ANON_KEY` | Server only | Same Supabase `anon` key for server-side Bearer JWT verification |
| `APP_URL` | Server only | Hosted base URL for redirects/callbacks |
| `SUPABASE_SERVICE_ROLE_KEY` | **Not used by app** | Never expose to the browser or prefix with `VITE_` |

When `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are unset, DuePing explicitly stays in **Demo Mode** (browser `localStorage` only, clearly labeled in the UI).

## Supabase Free Setup

1. Create a free account and project at **supabase.com** (Free tier — ₹0, no card required).
2. In your project, open **SQL Editor → New query**, paste the full contents of `supabase/schema.sql`, and click **Run**.
   - Enables RLS on all 7 tables (`profiles`, `clients`, `invoices`, `payments`, `reminders`, `follow_up_rules`, `subscription_records`).
   - Enforces `reminders_insert_own` and `reminders_update_own` (`USING` + `WITH CHECK`) plus `guard_reminder_integrity()` trigger so reminders cannot be linked to another user's invoice or client or mismatched pairs.
   - Atomically seeds default `follow_up_rules` inside `handle_new_user()` via `seed_default_follow_up_rules()` using an advisory transaction lock and `ON CONFLICT DO NOTHING`.
   - Keeps `subscription_records` read-only for clients (`REVOKE INSERT, UPDATE, DELETE FROM anon, authenticated`).
3. In **Authentication → URL Configuration**, set your Site URL and Redirect URLs to your Google AI Studio app URL (and live host URL once deployed).
4. In **Project Settings → API**, copy **Project URL** and the public **`anon` key** (never copy `service_role`).
5. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY` in **Google AI Studio → Settings → Secrets**, then restart the preview.
6. Verify `/api/health` returns `"auth_enforced": true` and `"ai_configured": true`, then sign up with a test user and confirm a row is created in `profiles`, `subscription_records` (`free`), and 5 rows in `follow_up_rules`.

## Free Deployment (₹0 — Render Free Web Service)

Because DuePing serves both the Vite frontend and the Express `/api/reminders/generate` route from `node server.ts` (requires **Node 22.18+** for native TypeScript stripping), a free Node web service works out of the box:

1. Push this repository to GitHub (private or public).
2. Sign in to **render.com** (Free tier — ₹0).
3. Click **New → Blueprint** and select this repo (reads `render.yaml` automatically), or create a **Web Service** with:
   - **Plan:** Free
   - **Build Command:** `npm install --include=dev && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Enter `GEMINI_API_KEY`, `APP_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY` in Render's Environment panel.
5. Update Supabase **Authentication → URL Configuration** with your live Render URL.

*Free-tier notes:* Supabase Free pauses after 7 days of inactivity (1-click resume in dashboard); Render Free spins down after idle time (short cold-start delay on first request); Gemini API Free tier has rate limits (DuePing automatically falls back to deterministic templates if rate-limited or unavailable).

*Vercel note:* Vercel Free can host the static Vite build (`dist/`), but `server.ts` Express routes would need to be adapted into Vercel serverless functions under `api/` to keep `GEMINI_API_KEY` server-side.

## Running Locally & Testing

```bash
npm install
npx --yes tsx --test src/utils/domain.test.ts src/utils/schema.test.ts   # Run unit & SQL contract tests
npm run lint                                                             # Type-check TypeScript
npm run build                                                            # Production Vite build
npm run dev                                                              # Start Express + Vite dev server on port 3000
```

## Implementation Status

- **Frontend & Responsive Dashboard**: Complete (Landing page, dashboard, mobile navigation, print-ready invoices, Demo Mode banner).
- **Supabase Auth, Schema & RLS**: Complete in code (`supabase/schema.sql`, `src/lib/supabase.ts`, `src/services/duepingDb.ts`); requires live Supabase Free project credentials to connect and verify live multi-user isolation.
- **Authenticated CRUD**: Complete across `profiles`, `clients`, `invoices`, `payments`, `reminders`, `follow_up_rules`, plus read-only `subscription_records`.
- **Payments, Analytics & CSV**: Complete (integer-paise partial payments, atomic DB sync trigger, Recharts analytics, formula-safe CSV export).
- **Gemini AI Reminder Engine**: Complete server-side (`/api/reminders/generate`) with optional Supabase Bearer JWT enforcement (active once Supabase env vars are set), Zod validation, rate limiting, and deterministic template fallback.
- **WhatsApp-Assisted Follow-up**: Complete (`wa.me` click-to-chat encoding and manual sent tracking).
- **Subscriptions & Entitlements**: Plan gating complete with read-only `subscription_records`; live payment gateway checkout intentionally deferred.

