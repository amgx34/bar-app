# Overnight log (owner asleep)

Started 2026-11-25. The owner delegated every open decision to reasoning agents: **Fable = general manager** (decides and reviews), **Sonnet = implements and researches**, **Opus = debugs failing gates**. This file is the bookmark: where things stand, what was decided and why, and what is waiting for a human. Newest entries at the bottom.

## Guardrails in force
- Nothing live: no live DB, no live migration, no push, no deploy, no key rotation, no branch deletion, no real email, SMS or payment.
- Money, tips, stock and tenancy: failing test first, one separate revertable commit each.
- Every task ends green on `npx tsc --noEmit`, `npm test`, `npm run audit:scope`, and no new lint errors (baseline 60 problems, 27 errors), then a local commit. Branch: `rebuild/foundation`.
- If a gate cannot be made green: revert that task's uncommitted changes, record the failure here, and move to the next task.

## State at start
- Commits so far: Plan 1 close-out, P1 fixes (live-key guard, routing validation, payout tolerance, tips double-count on pay run and day-split, honest delete error), archive-employee feature, dashboard redesign, competitor matrix, screen pruning (4 dead files removed), link fixes.
- Waiting for a human, cannot be done by an agent: apply `supabase/migrations/20261125000000_employees_archived_at.sql` to dev, then live before deploying; rotate Gmail, Twilio and Groq keys; run the two real-data tips queries in `2026-11-25-decisions.md`.

## Entries

- **N1 done** (sonnet): no-access page uses `BUSINESS.email`; join notification link now `/app/payroll/employees`. 2 commits. Gates green (tsc, 1014 tests, audit:scope). Not browser-checked.
- **N2 done** (sonnet): deleted unused `updateBarSettings`; lint 60/27 -> 45/12 (new baseline for later items). 2 commits. Gates green.
- **N3 done** (sonnet): Supabase CLI guard (`npm run supabase -- ...`), 11 tests, `supabase/README.md`. 1 commit. Gates green; lint unchanged (45/12). Orchestrator review found a gap: the guard takes the target from the env, not from the project the CLI is actually linked to (`supabase/.temp/project-ref`), so a CLI linked to live by another route would pass. Follow-up N3b dispatched.
- **N3b done** (sonnet): guard also checks the CLI's linked project (`supabase/.temp/project-ref`); 7 tests, 3 red first. 1 commit. Note: the agent used `git stash` in a shared tree while another agent worked; verified nothing was lost; later agents are told not to stash.
- **N4 done** (sonnet): `npm run audit:tokens`. 54/56 pairs pass; `border-strong` and `input` on `background` (light) are 2.997:1 vs the 3:1 target (same colour is 3.14:1 on card). No token changed; recorded in `2026-11-25-token-audit.md`. The script exits 1 until a human nudges `#7C93B5` slightly darker. 1 commit.
- **N5 done** (sonnet): walk #14 (16 low-contrast classes -> `accent-text`) and #15 (well date row wraps at 390px, aria-labels). 1 commit, class names and labels only. Browser-checked the 390px overflow; the amber text on tax and direct-deposit is checked against token ratios only. Lint unchanged (45/12).
- **N6 done** (sonnet): `navigation-validation.md` and `lib/nav/destinations.ts` (+50 tests, red first), not wired. 2 commits. Click counts from code, not measured: 17 -> 16 total; tasks 5 (order from a rep) and 7 (tips page) are one click longer on desktop. Finding: no page-level role gates exist (all 7 permission helpers gate actions), so every role sees all five destinations. Visible rebuild (Task 7 steps 3-4) stays deferred to a human plus watched browser checks.
- **N7 done** (13 sonnet agents): six screens critiqued twice plus measured evidence, in `docs/superpowers/findings/critique/` (`summary.md` first). Averages: Payroll Review 21.5, Books 22.0, Inventory 22.5, Shipments 24.5, Sales 24.5, Payroll 26.0; spreads 0 to 3, no third reviews needed. **Needs a human, not fixed:** (1) Payroll Review has a local-only 'Confirm Payroll' button beside the real approval and the Approved badge sits over live recomputed figures; (2) Books shows $0 COGS as 0.0% pour cost and 87.4% profit with no warning; (3) Inventory's Low/In Stock chips write `?stock=` the page never reads; (4) Shipments voided rows look live. 1 commit, documents only. The day-split label inconsistency ("15% of tips" vs "58% of tips") is folded into N9.
- **N9 done** (sonnet): day split applies tip removals like the pay run (`nightForSharing`, 7 tests red first), shows the over-allocation warning, and labels every percentage with its base ("85% / 15% of the shared pool"). Verified in the browser for 2026-11-19 (reconciles to the cent). The removal line and over-allocation alert were not seen in the browser (the demo has neither). `removalOverdrawn` is computed but not shown anywhere. `computePayroll` not edited. 1 commit (the three parts share the same files).
- **N8 done** (sonnet): Items 'Top Sellers' now counts `pos_sale` minus `pos_reversal` only (`lib/inventory/usage-rank.ts`, 7 tests, 4 red first); empty state says it counts POS sales. Browser-checked. Biggest Losses untouched. Known limit: the page's usage_logs query is capped at 500 recent rows. 1 commit.

## Queue complete
All nine items done (N1 to N9, plus N3b). See `2026-11-25-manager-plan.md` for what was deliberately not done tonight.

## Final gates (end of the night)
`tsc` clean · 1105 tests across 65 files · `audit:scope` 0 unjustified · lint 45 problems / 12 errors (was 64 / 30 at the Plan 1 baseline) · `npm run build` exit 0 · `audit:tokens` fails on exactly 2 known pairs (see below).

## For the owner, in the morning (only a human can do these)
1. **Apply the migration to dev**, then live before deploying: `supabase/migrations/20261125000000_employees_archived_at.sql`. Then tell Claude to test archive and restore in the browser. Until it is applied, Archive says so plainly and nothing breaks.
2. **Rotate the Gmail, Twilio and Groq keys** (they were printed to a session terminal and one real Groq call was made before the dev guard existed). Order and steps are in `2026-11-25-decisions.md` item 5.
3. **Two real-data checks** for the tips fix (queries in `2026-11-25-decisions.md` item 1): does any real bar have `individual` or `sales_pct` staff, and do agent-fed per-server tips sum to the Z total?
4. **Payroll Review money-integrity findings** (two reviewers agreed; see `findings/critique/summary.md`): a local-only "Confirm Payroll" button beside the real approval, and an Approved badge over live recomputed figures with the diff running only while pending. Decide the approval rules before anyone changes this screen.
5. **Books shows $0 COGS as 0.0% pour cost / 87.4% profit** with no warning. Needs a rule for "no cost data".
6. **Nudge `--border-strong` and `--input` (light) slightly darker** than `#7C93B5` to clear 3:1 against the page background (now 2.997:1); then `npm run audit:tokens` passes.
7. **Supabase CLI**: install it and link it to the DEV project only, then use `npm run supabase -- ...` (guard refuses anything aimed at live). Read `supabase/README.md`; the migration history on dev needs a one-time repair.
8. **Navigation rebuild (Plan 2 Task 7 steps 3-4)** stays deferred until you confirm `findings/navigation-validation.md` (notably Reps under Stock) and can watch the result at 1280 and 390 as owner and accountant.
9. **Decisions parked as DEFER by the manager:** org switcher (needs the two-membership query on live), unused UI primitives and the Radix/cmdk dependencies, the `/api/poll-2touch` gate (any signed-in user, including a demo account, can trigger the cross-bar mailbox poll; `/api/cron/2touch` is open when `CRON_SECRET` is unset), and the 12 remaining lint errors (8 `no-explicit-any` on the pay and import path, 4 set-state-in-effect).
10. **Review the money-touching commits** (each is separate and revertable): payout tolerance `aa986f4`, routing validation `8cb1f33`, tips carve-out and day split `6f8d000`/`e49b661`/`525e769`, archive `4c035ef`, Top Sellers `c34a5a7`.

## Native app workstream (2026-11-25)
Same handoff rules: Fable manager decides, Sonnet implements, Opus debugs, every item gated and committed by the orchestrator. Plan and decisions: `specs/2026-11-25-native-app-architecture.md` and `findings/2026-11-25-native-manager-plan.md`. Toolchain fact: Swift 6.4 command-line tools only (no Xcode.app, no iOS SDK): `swift test` works for a macOS-only package using Swift Testing; app targets, signing and TestFlight are owner steps.
- **Manager done** (fable): SwiftUI multiplatform; `RailKit` package; server-only money (decimal strings); `/api/v1` bearer-only Route Handlers, Zod-first, OpenAPI generated; read-only first; subscription sold on the web (guideline 3.1.3(c)), no purchase UI in the app. **Flag:** `getCurrentOrg()` selects memberships without a `user_id` filter and relies on an RLS policy that lets any member read every membership in their bar, so a manager or accountant may be treated as `owner` (read from code and schema export only, not run against live). Queued as A1; after it ships managers and accountants lose any owner powers they were using, so the owner confirms on live first.
- **A1, A2, A3 done** (sonnet): (A1) `getCurrentOrg` now filters memberships on the caller's `user_id` (2 commits; pure `selectActive` helper, 9 tests). **Owner must confirm on live before deploying**: managers and accountants lose any owner powers they were getting by accident; demo session verified still resolving on dashboard, payroll, inventory, settings. (A2) envelope and bearer helpers, 79 tests across `lib/api`. (A3) decimal-string money helpers that throw rather than round; 32 tests. All gates green (tsc, 1184 tests, audit:scope, lint 45/12). Not wired into any route yet.
- **A4 to A8 done** (sonnet) plus one **Opus debug**: (A4) Zod contract, generated `docs/api/openapi.json` with a byte-drift test, six shared fixtures. (A5) `GET /api/v1/me`, bearer-only (cookie alone is rejected, verified), caller's own memberships only, never uses the admin client; **not tried with a real token** (needs a human sign-in) and `employee_accounts` RLS for staff callers is untested. (A6, A6b) `RailKit` Swift package: models decode the same fixtures the server validates; money and quantity enforce scale. (A7) API client and single-flight token session. (A8) offline count queue. **Opus** diagnosed a flaky gate: SwiftPM with the Swift 6.4.2 command-line tools sometimes drops the Testing macro plugin path, so plain `swift test` fails about half the time; run Swift tests with the command in `native/RailKit/README.md`. Gates: tsc clean, 1220 tests, audit:scope 0, lint 45/12, `swift test` 54 passing (with the documented flag). Nothing is compiled for iOS (no Xcode here).

## Go-to-market workstream (2026-11-25)
- **Manager done** (fable): `docs/go-to-market/strategy.md` (read sections 1, 2 and 8 first) and `findings/2026-11-25-gtm-manager-plan.md`. **Needs the owner first:** (1) the front page (`app/page.tsx`) claims a Toast integration (PRODUCT.md allows only 2Touch and Clover), "28+ inventory items tracked", "5 hrs saved per week on average", "100% automated tip calculations", "under an hour" and "in minutes" setup, and "every type of venue" (verified in the code, not changed: the owner decides the copy); (2) nothing can be charged yet (no billing code, no legal entity or domain on record; the Vercel Hobby plan's commercial terms are unchecked); (3) cold calling is on hold pending counsel (Ohio's telephone solicitor law may not exempt a new company's B2B calls: unverified); (4) before any install at a stranger's bar: the Payroll Review approval issues, the A1 role fix confirmed on live, the two real-data tips checks, and the open `/api/poll-2touch` and cron gates.
- **G1 to G9 done and reviewed** (9 sonnet drafts, one fable review with 64 edits): `docs/go-to-market/` (claims-register, positioning-and-icp, pricing-and-packaging, sales-playbook, outreach-rules-for-counsel, onboarding-checklist, metrics-sheet, battlecards, launch-and-content-plan) plus `findings/2026-11-25-gtm-review.md` (verdicts, every edit, a reading order and the top five actions). Documents only; no copy or code changed.

## Final gates (native and go-to-market workstreams)
`tsc` clean · 1220 tests across 72 files · `audit:scope` 0 unjustified · lint 45 problems / 12 errors · `npm run build` exit 0 (`/api/v1/me` is in the route table; no token returns 401) · Swift: 54 tests pass with the flag in `native/RailKit/README.md` · `audit:tokens` still fails on exactly 2 known pairs.

## For the owner: what only a human can do (consolidated, highest stakes first)
1. **Decide the public copy** (`claims-register.md`, ranked list at the end): the front page claims a Toast integration, "5 hrs saved", "28+ items", "100% automated", "minutes / under an hour"; the legal pages promise data export and account deletion that no code backs; the thank-you page promises a confirmation email nothing sends. Nothing has been edited.
2. **Confirm on live before deploying** `getCurrentOrg`'s `user_id` filter (commit `dbf5390`): managers and accountants lose any owner powers they got by accident. Also check the six tables with row security off, and the Supabase "allow new sign-ups" setting (anyone with a magic link may be able to create a bar).
3. **Payroll Review** (two reviewers, both P0): a local-only "Confirm Payroll" button beside the real approval; the Approved badge over live recomputed figures with no drift check; Approve has no amount summary. Decide the approval rules first.
4. **Books** shows no cost data as 0.0% pour cost / 87.4% profit. Decide the "no cost data" rule.
5. **Gate `/api/poll-2touch`** (any signed-in user, including a demo account, can trigger the cross-bar mailbox poll) and make `/api/cron/2touch` fail closed when `CRON_SECRET` is unset.
6. **Apply the archive migration** (`20261125000000_employees_archived_at.sql`) to dev, then live; tell Claude to test archive and restore.
7. **Rotate the Gmail, Twilio and Groq keys**; run the two real-data tips checks (`2026-11-25-decisions.md` item 1).
8. **Counsel and accountant**: hand `outreach-rules-for-counsel.md` to a lawyer (22 questions; Ohio's telephone-solicitor law may not exempt a new company's B2B calls); decide the legal entity; sales-tax treatment of SaaS. Cold calls, texts and emails stay on hold until then.
9. **Pricing is hypotheses only**: no price on the website; no invoice before the entity, the tax answer and the fix list (items 1 to 5 of the strategy) are done.
10. **Apple**: install full Xcode, enrol in the Apple Developer Program as an organisation (needs a legal entity, a D-U-N-S number and a website on your own domain); the subscription is sold on the web, with no purchase UI in the app. Plan: `specs/2026-11-25-native-app-architecture.md`, `findings/2026-11-25-native-manager-plan.md`.
11. **Supabase CLI**: install and link to DEV only; use `npm run supabase -- ...`.
12. **Two small design calls**: nudge `--border-strong` and `--input` (light) darker than `#7C93B5`; confirm whether an accountant should see all five destinations (the fixture and `visibleDestinations` currently say yes).
13. **Review the money-touching commits** (each separate and revertable): `aa986f4`, `8cb1f33`, `6f8d000`, `e49b661`, `525e769`, `4c035ef`, `c34a5a7`, `dbf5390`.

## 2026-11-25: value cycle results

Pieces S1 to S6 and V1 are built, tested and committed; S5 is the one piece that still fails its audit (light-mode keyboard focus on the POS setup screens). Journey scores, open blockers, the ordered owner steps and everything unverified are in `docs/superpowers/findings/2026-11-25-cycle-results.md`. The final gates pass except the known lint baseline and two light-mode token pairs. Nothing was pushed, deployed or applied, and public sign-up stays off until `NEXT_PUBLIC_SIGNUP_OPEN=true`.

## 2026-11-26: fix pass results

Fixes F1 to F5, demo prep, final gates, journey scores J1 to J14, the safe and avoid lists and outstanding owner steps are in `docs/superpowers/findings/2026-11-26-fix-pass-results.md`. Start a fresh demo before showing a bar owner; the cookie-jar demo has expired.

## 2026-11-27: universal read-only demo

One shared sample bar replaces per-visitor demos. Audit verdict: not ready to show an owner, and not safe to open on live until the direct-to-Supabase write path is closed. Load times, blockers, the owner's live seed and retire commands, and the safe and avoid lists are in `docs/superpowers/findings/2026-11-27-universal-demo-results.md`. Nothing was pushed, deployed or applied.

## 2026-11-27: demo-ready cycle

Final audit: ready for a guided walkthrough with an owner (skip Tax, stay with them), no P0, four P1s, not cleared for public launch. The read-only migration is written but not applied, and live may let the public key call direct deposit functions (unchecked: check first). Blockers, owner steps and the safe and avoid lists are in `docs/superpowers/findings/2026-11-27-demo-ready-results.md`; the walkthrough is `docs/demo/bar-owner-walkthrough.md`. Nothing was pushed, deployed or applied.
