# Week 1 Spec Reconciliation and Foundation Design

**Date:** 2026-12-16
**Branch:** `feature/week-1-foundation`
**Scope:** Reconcile pre-build spec/schema/security contradictions, eliminate duplicate workspace docs, and build the Week 1 database, auth, RBAC, audit, i18n, seed, and UI foundation.

---

## 1. Documentation & Spec Reconciliation

### 1.1 Duplicate `docs/` Cleanup
- Replace the workspace-root duplicate `docs/` folder (outside `angel-network-os/`) with a relative symlink to `angel-network-os/docs` so `angel-network-os/docs/` is the single canonical source of truth.
- Update planning catch-up notes outside the public repo so status tables reflect actual progress (5 initial commits, Next.js 16 + Drizzle + Postgres scaffold, and the `docs/` symlink).

### 1.2 MVP Scope, Demo Script & Adopter Guide Alignment
- Confirm `docs/mvp-scope.md` (`Proposed` → `Confirmed`).
- Rename Scene 3 in `docs/demo-script.md` from *"Rejecting in bulk (2 min)"* to *"Rejecting a deal (2 min)"* to match single-deal rejection (`PayKwacha`) and keep bulk folder email/move deferred after the demo.
- Update `ADOPTING.md` to state CSV import covers *"members and portfolio companies"* (removing *"applications"*, which is deferred) and clarify that replies to `EMAIL_REPLY_TO` land in the coordinator's mailbox rather than the deal's `messages` timeline in MVP.
- Remove unused `Pledge-to-close target | 14 days` from `docs/demo-network.md` (keeping it marked `Fixed (used after the MVP)` in `docs/settings.md`).

### 1.3 Schema Reconciliation (`docs/schema.md` & `docs/settings.md`)
- Add `network_id` (`uuid`, FK to `networks.id`, `NOT NULL`) to the five tables that previously omitted it: `committee_members`, `conflict_declarations`, `votes`, `portfolio_investors`, and `portfolio_company_users`.
- Add `sessions` and `verification_tokens` tables (both scoped by `network_id`) for custom Drizzle magic-link authentication.
- Add `sector` (`text`, `NOT NULL`, default `'Other'` on CSV import when omitted) to `portfolio_companies` so sector-level capital deployed reporting works for imported companies without a `deal_id`.
- Standardize `created_at` (`timestamptz`) on every table and `updated_at` (`timestamptz`) on mutable tables.
- Add `rejected_at` (`timestamptz`, nullable) on `deals` and document the 24-month retention job behavior: delete DB `documents` and R2 objects, delete `messages`, `notes`, and `committee_reviews` (with child conflicts/votes), and scrub founder PII from `audit_logs.metadata` while keeping non-PII event records.
- Specify lazy/scheduled `reports` row creation per reporting period with a unique constraint on `(portfolio_company_id, period_label)`.
- Replace `commitments` unique `(deal_id, user_id)` with a partial unique index `WHERE withdrawn_at IS NULL` so withdrawn commitments remain in history when a member re-commits.
- Clarify in `docs/settings.md` that folders, committees, and email templates reside in dedicated normalized tables (`folders`, `committees`, `email_templates`), while `network_settings.settings` stores the JSONB configuration object.

### 1.4 Security, RBAC & Consent Reconciliation (`docs/security.md`, `docs/consent-template.md`, `docs/demo-network.md`)
- **Immediate session revocation:** Disabling a user deletes all rows in `sessions` for that `(network_id, user_id)`, and every authenticated request verifies `users.status === 'active'`.
- **Committee chair (`is_chair`):** In MVP, `Admin` opens and closes committee votes (preserving non-voting coordinator separation), while `is_chair` designates the chair in the UI and exported decision records.
- **Committee history visibility:** Committee members retain read-only access to deals that have a `committee_reviews` record for their committee even after the deal exits that committee's folder (founder email and phone remain hidden).
- **Conflict visibility:** Add an explicit RBAC row specifying that `Admin`, `Analyst`, and `Committee` members can view conflict declarations both while a review is open and after it closes.
- **Non-investor separation:** Clarify `Edit own profile` vs `Edit own thesis` so `Admin` and `Analyst` edit only their profile (`name`, `phone`), while `Member` and `Committee member` edit both profile and `member_theses`.
- **Member document access & consent:** Restrict `Member` (`Visible`) document access to `kind = 'deck'` (excluding `financials` and `diligence`), matching `docs/consent-template.md`; update `consent-template.md` wording from *"If you reach the investment stage"* to *"When a deal is shared with our angel members"*.
- **`invested` template & folder mappings:** Restrict sending the `invested` template to `Admin` only (`docs/settings.md`) and specify default `stage_email_template` mappings on the 8 seeded folders in `docs/demo-network.md`.
- **Unauthenticated `network_id` resolution:** Resolve `network_id` on `/login` and `/apply` via `Host`/slug lookup with a single-network fallback for `localhost:3000` (and document `localhost:3000` alongside `demo.localhost:3000`).

---

## 2. Week 1 Implementation Architecture

### 2.1 Environment, Docker & Next.js Configuration
- `docker-compose.yml`: Keep `postgres:17-alpine` on `127.0.0.1:5432` and add `mailpit` (`127.0.0.1:1025` SMTP, `127.0.0.1:8025` web UI) for local magic-link & email testing.
- `.env.example`: Add `STORAGE_REGION=auto` and optional `MAIL_SMTP_URL=smtp://127.0.0.1:1025` for local Mailpit testing.
- `next.config.ts`: Add `output: "standalone"` and HTTP security headers (`X-Robots-Tag: noindex, nofollow`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`).
- `src/app/robots.ts`: Disallow all crawlers (`Disallow: /`).
- Next.js 16 `cacheComponents` safety: Never use `"use cache"` on tenant/user-scoped queries; read `cookies()`, `headers()`, and session state inside dynamic `<Suspense>` boundaries (or `await connection()`).

### 2.2 Database Layer (`drizzle.config.ts`, `src/db/`)
- `src/db/schema.ts`: Define all 21 PostgreSQL tables (19 MVP tables + `sessions` + `verification_tokens`) using `drizzle-orm/pg-core` with explicit `network_id` columns, enums, foreign keys, and indexes:
  - Unique `(network_id, email)` on `users`.
  - Unique `(network_id, key, locale)` on `email_templates`.
  - Partial unique index on `commitments (deal_id, user_id) WHERE withdrawn_at IS NULL`.
  - Unique `(portfolio_company_id, period_label)` on `reports`.
- `src/db/index.ts`: Export singleton `postgres` client and Drizzle instance with schema.
- `src/db/migrations/`: Initial SQL migration generated via `drizzle-kit generate` and applied via `drizzle-kit migrate`.
- `src/db/seed.ts`: Idempotent script seeding **Lakeside Angel Network** per `docs/demo-network.md` (network, `network_settings`, 2 committees, 8 folders with template links, 12 users, 10 theses, 10 seeded deals + sample notes/reviews/conflicts/votes/commitments, 3 portfolio companies including `KopaRide` with an overdue report, and email templates).

### 2.3 Server Foundations (`src/lib/`)
- `src/lib/env.ts`: Zod-validated environment parser.
- `src/lib/settings/schema.ts`: Zod schema & defaults for `network_settings.settings` JSONB (`version: 1`, identity, deals, matching, portfolio, consent retention).
- `src/lib/i18n/`: `src/messages/en.json` + typed `t(key, params)` helper so UI strings stay out of components.
- `src/lib/audit/index.ts`: Append-only `writeAuditLog(executor, entry)` helper (never logs tokens, document contents, or full email bodies).
- `src/lib/permissions/index.ts`: Single server-side RBAC module (`can(actor, action, resource)` + `authorize(...)`) enforcing role, `network_id`, committee membership/history, `visible_to_members`, `kind = 'deck'` for members, and `invested` template admin-only restriction.
- `src/lib/auth/`:
  - `tokens.ts`: CSPRNG token generation + SHA-256 hashing (`verification_tokens` 15-min TTL, single-use; `sessions` 30-day TTL).
  - `session.ts`: `createSession`, `getCurrentSession` (reads signed/HTTP-only cookie, checks `sessions.expires_at` and `users.status === 'active'`), `revokeSession`, `revokeAllUserSessions`.
  - `rate-limit.ts`: In-memory sliding-window rate limiter keyed by IP and normalized email for `/login` magic-link requests.
  - `tenant.ts`: `resolvePublicNetwork(host)` resolving `network_id` by host/slug with single-network default fallback on localhost.
  - `mailer.ts`: Sends magic-link emails via Resend when `RESEND_API_KEY` is configured (non-placeholder), or via `MAIL_SMTP_URL` (Mailpit) in local development.
- `src/lib/import/csv.ts`: RFC-4180-safe CSV parser and Zod row validators for members (`name, email, role, phone, committees`) and portfolio companies (`name, sector, instrument, amount, currency, invested_on, status, contact_email`).

### 2.4 Week 1 Vertical Slice UI & Admin Import
- `/login`: Clean magic-link request page + server action returning an identical generic confirmation message regardless of whether the email exists.
- `/api/auth/verify`: Route handler validating the single-use 15-min token, marking user `active` on first sign-in, updating `last_sign_in_at`, creating the 30-day `sessions` row, writing `auth.signed_in` audit log, setting `httpOnly` cookie, and redirecting to `next` (validated relative path) or `/`.
- `/api/auth/logout`: `POST` handler deleting the current `sessions` row, clearing the cookie, and redirecting to `/login`.
- `/`: Authenticated shell guarded inside `<Suspense>` displaying network identity, signed-in user role badge, role-appropriate navigation links, and sign-out button (unauthenticated visitors see sign-in link or redirect to `/login`).
- `/admin/import`: Admin-only CSV import page (guarded by `authorize(actor, 'import.csv')`) supporting member and portfolio company CSV upload/preview/import inside a DB transaction with `audit_logs` entries.

### 2.5 Automated Tests (Vitest)
- `src/lib/permissions/__tests__/permissions.test.ts`: Matrix tests across all 5 authenticated roles + cross-network isolation (`network_id` mismatch denied).
- `src/lib/auth/__tests__/auth.test.ts`: Token hashing, single-use verification, 15-min expiry, session revocation on disable, and rate limiter checks.
- `src/lib/settings/__tests__/settings.test.ts`: `network_settings` Zod defaults and validation checks.
- `src/lib/import/__tests__/csv.test.ts`: Member and portfolio CSV parsing, validation, and error reporting.
