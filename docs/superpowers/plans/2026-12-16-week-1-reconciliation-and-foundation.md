# Week 1 Spec Reconciliation and Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reconcile pre-build spec/schema/security contradictions, replace the duplicate workspace `docs/` folder with a symlink, and implement the Week 1 PostgreSQL/Drizzle schema, custom magic-link auth, RBAC permissions, append-only audit log, i18n dictionary, Lakeside seed script, CSV import, and authenticated UI shell.

**Architecture:** All network data lives in PostgreSQL via Drizzle ORM with explicit `network_id` columns on every table and server-side session scoping. Authentication uses custom CSPRNG magic-link tokens (15-min single-use) and database `sessions` rows (30-day TTL, deleted immediately on user disable), paired with a central `src/lib/permissions/index.ts` guard and Next.js 16 `<Suspense>` boundaries compatible with `cacheComponents: true`.

**Tech Stack:** Next.js `16.5.1`, React `19.3.1`, TypeScript `5`, Tailwind CSS `4.3.3`, PostgreSQL `17`, Drizzle ORM `0.45.4` + `drizzle-kit`, `postgres`, `zod`, `nodemailer`, `resend`, `vitest`, `tsx`.

---

## File Map

- Workspace root:
  - Replace `/Users/simunza/Sites/ZBAN/docs` with symlink `-> angel-network-os/docs`
  - Modify `/Users/simunza/Sites/ZBAN/planning/start-here.md`
  - Modify `/Users/simunza/Sites/ZBAN/planning/PRD-v1.3-Angel-Network-OS.md`
- `angel-network-os/docs/` & root docs:
  - Modify `docs/mvp-scope.md`, `docs/demo-script.md`, `docs/demo-network.md`, `docs/settings.md`, `docs/schema.md`, `docs/security.md`, `docs/consent-template.md`, `ADOPTING.md`
- Infra & config:
  - Modify `package.json`, `next.config.ts`, `docker-compose.yml`, `.env.example`
  - Create `drizzle.config.ts`, `vitest.config.ts`, `src/app/robots.ts`
- Database & Seed:
  - Create `src/db/schema.ts`, `src/db/index.ts`, `src/db/migrations/*`, `src/db/seed.ts`
- Core server modules:
  - Create `src/lib/env.ts`, `src/lib/settings/schema.ts`, `src/messages/en.json`, `src/lib/i18n/index.ts`
  - Create `src/lib/audit/index.ts`, `src/lib/permissions/index.ts`, `src/lib/import/csv.ts`
  - Create `src/lib/auth/tokens.ts`, `src/lib/auth/rate-limit.ts`, `src/lib/auth/tenant.ts`, `src/lib/auth/session.ts`, `src/lib/auth/mailer.ts`
- App routes & UI:
  - Modify `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`
  - Create `src/app/login/page.tsx`, `src/app/login/actions.ts`, `src/app/api/auth/verify/route.ts`, `src/app/api/auth/logout/route.ts`, `src/app/admin/import/page.tsx`, `src/app/admin/import/actions.ts`
- Tests:
  - Create `src/lib/settings/__tests__/settings.test.ts`, `src/lib/permissions/__tests__/permissions.test.ts`, `src/lib/auth/__tests__/auth.test.ts`, `src/lib/import/__tests__/csv.test.ts`

---

### Task 1: Replace duplicate `docs/` directory with symlink & update `planning/`

**Files:**
- Remove & replace with symlink: `/Users/simunza/Sites/ZBAN/docs` -> `angel-network-os/docs`
- Modify: `/Users/simunza/Sites/ZBAN/planning/start-here.md`
- Modify: `/Users/simunza/Sites/ZBAN/planning/PRD-v1.3-Angel-Network-OS.md`

- [ ] **Step 1: Verify `docs/` directories are identical, then replace outer `docs/` with symlink**
Run:
```bash
diff -ruN /Users/simunza/Sites/ZBAN/docs /Users/simunza/Sites/ZBAN/angel-network-os/docs && rm -rf /Users/simunza/Sites/ZBAN/docs && ln -s angel-network-os/docs /Users/simunza/Sites/ZBAN/docs
```
Expected: exit 0; `/Users/simunza/Sites/ZBAN/docs` is now a symlink pointing to `angel-network-os/docs`.

- [ ] **Step 2: Update `planning/start-here.md` and `planning/PRD-v1.3-Angel-Network-OS.md` status tables**
Update `planning/start-here.md` (`lines 34, 43, 50-60, 66`) to note `docs/` is a symlink to `angel-network-os/docs`, the repo has Next.js 16 + Drizzle + local Postgres scaffolded, and `mvp-scope.md` is confirmed. Update `planning/PRD-v1.3-Angel-Network-OS.md` Part 2 (`lines 260-278`) statuses for Items 2–7, 11, and 12 to match reality (`Drafted`/`Reconciled`/`Done`) and cross-link `docs/mvp-scope.md` in §4.

---

### Task 2: Reconcile `angel-network-os` documentation (`docs/*.md` & `ADOPTING.md`)

**Files:**
- Modify: `docs/mvp-scope.md`, `docs/demo-script.md`, `docs/demo-network.md`, `docs/settings.md`, `docs/schema.md`, `docs/security.md`, `docs/consent-template.md`, `ADOPTING.md`

- [ ] **Step 1: Align `docs/mvp-scope.md`, `docs/demo-script.md`, `docs/demo-network.md`, and `ADOPTING.md`**
  - `docs/mvp-scope.md`: Change `> **Proposed.**` to `> **Confirmed.**`.
  - `docs/demo-script.md`: Rename `## Scene 3: Rejecting in bulk (2 min)` to `## Scene 3: Rejecting a deal (2 min)`.
  - `docs/demo-network.md`: Update platform address to `localhost:3000` (or `demo.localhost:3000` with single-network localhost fallback), remove `Pledge-to-close target | 14 days`, and document default `stage_email_template` links on seeded folders (`Pipeline Committee Vote` → `shortlisted`, `Invested` → `invested`, `Rejected` → `rejected`).
  - `ADOPTING.md`: Change line 30 to *"The platform imports CSV exports of members and portfolio companies."* and note that replies sent to `EMAIL_REPLY_TO` go to the coordinator's mailbox rather than the deal timeline in MVP.

- [ ] **Step 2: Reconcile `docs/schema.md` and `docs/settings.md`**
  - Add `network_id` (`uuid`, FK → `networks.id`, `NOT NULL`) to `committee_members`, `conflict_declarations`, `votes`, `portfolio_investors`, and `portfolio_company_users`.
  - Add `sessions` and `verification_tokens` table definitions for custom Drizzle magic-link auth.
  - Add `sector` (`text`) to `portfolio_companies`.
  - Add `created_at` (`timestamptz`) and `updated_at` (`timestamptz`) consistently across all table definitions.
  - Add `rejected_at` (`timestamptz, nullable`) on `deals`, and document 24-month retention cascade/PII-scrubbing rules (`documents` DB + R2, `messages`, `notes`, `committee_reviews`, and `audit_logs.metadata`).
  - Document `reports` period row creation + unique `(portfolio_company_id, period_label)` and `commitments` partial unique index `WHERE withdrawn_at IS NULL`.
  - Update `docs/settings.md` line 3 to clarify that folders, committees, and email templates live in dedicated tables (`folders`, `committees`, `email_templates`).

- [ ] **Step 3: Reconcile `docs/security.md` and `docs/consent-template.md`**
  - Update `docs/security.md`:
    - Session revocation: disabling a user deletes all rows in `sessions` for that user; every request verifies `users.status = 'active'`.
    - `is_chair`: informational/display-only in decision records and UI in MVP (`Admin` opens/closes reviews).
    - Committee history: committee members retain read-only visibility on deals that have a `committee_reviews` row for their committee.
    - Conflict declarations: add RBAC row allowing `Admin`, `Analyst`, and `Committee` to see conflict declarations while open and after close.
    - Non-investor separation: clarify `Edit own profile` (all staff + members) vs `Edit own investment thesis` (`Committee member` and `Member` only).
    - Restrict `Member` (`Visible`) document viewing to `kind = 'deck'` only, and restrict `invested` applicant emails to `Admin` only.
    - Specify `Host`/slug tenant lookup with single-network default fallback on unauthenticated routes (`/login`, `/apply`).
  - Update `docs/consent-template.md` line 13 to: *"When a deal is shared with our angel members, they see a summary and your pitch deck."*

- [ ] **Step 4: Commit reconciled docs**
```bash
git -C /Users/simunza/Sites/ZBAN/angel-network-os add docs ADOPTING.md
git -C /Users/simunza/Sites/ZBAN/angel-network-os commit -s -m "docs: reconcile MVP scope, schema, security, and consent specs"
```

---

### Task 3: Install Week 1 dependencies, update Docker/env/Next.js config, and configure test runner

**Files:**
- Modify: `package.json`, `next.config.ts`, `docker-compose.yml`, `.env.example`
- Create: `vitest.config.ts`, `drizzle.config.ts`, `src/app/robots.ts`

- [ ] **Step 1: Install dependencies and devDependencies**
Run in `angel-network-os`:
```bash
npm install zod resend nodemailer
npm install -D vitest vite-tsconfig-paths tsx @types/nodemailer
```

- [ ] **Step 2: Add npm scripts to `package.json`**
Add `"typecheck": "tsc --noEmit"`, `"db:generate": "drizzle-kit generate"`, `"db:migrate": "drizzle-kit migrate"`, `"db:seed": "tsx src/db/seed.ts"`, `"test": "vitest run"`, `"test:watch": "vitest"`.

- [ ] **Step 3: Create `vitest.config.ts` and `drizzle.config.ts`**
Configure `vitest.config.ts` with `vite-tsconfig-paths` and `node` environment; configure `drizzle.config.ts` pointing to `src/db/schema.ts` and `src/db/migrations`.

- [ ] **Step 4: Update `docker-compose.yml`, `.env.example`, `next.config.ts`, and create `src/app/robots.ts`**
  - `docker-compose.yml`: Add `mailpit` (`axllent/mailpit`, `127.0.0.1:1025:1025`, `127.0.0.1:8025:8025`).
  - `.env.example`: Add `STORAGE_REGION=auto` and `MAIL_SMTP_URL=smtp://127.0.0.1:1025`.
  - `next.config.ts`: Add `output: "standalone"` and `headers()` returning `X-Robots-Tag: noindex, nofollow`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`.
  - `src/app/robots.ts`: Return `{ rules: { userAgent: '*', disallow: '/' } }`.

- [ ] **Step 5: Verify tooling & commit**
Run `npm run typecheck && npm run lint && docker-compose config -q`, then commit with `git commit -s`.

---

### Task 4: Implement Drizzle schema (`src/db/schema.ts`), connection, migration, and env/settings Zod validation

**Files:**
- Create: `src/db/schema.ts`, `src/db/index.ts`, `src/lib/env.ts`, `src/lib/settings/schema.ts`, `src/lib/settings/__tests__/settings.test.ts`

- [ ] **Step 1: Write failing unit tests in `src/lib/settings/__tests__/settings.test.ts`**
Test `networkSettingsSchema.parse({})` defaults, currency/sector/stage validation, and invalid hex color rejection.

- [ ] **Step 2: Run test to verify it fails**
Run: `npx vitest run src/lib/settings/__tests__/settings.test.ts`

- [ ] **Step 3: Implement `src/lib/env.ts`, `src/lib/settings/schema.ts`, `src/db/schema.ts`, and `src/db/index.ts`**
Define all 21 tables with strict `network_id` columns, enums, FKs, `created_at`/`updated_at`, partial unique index on `commitments (deal_id, user_id) WHERE withdrawn_at IS NULL`, unique `(network_id, email)` on `users`, and unique `(portfolio_company_id, period_label)` on `reports`.

- [ ] **Step 4: Run tests, generate Drizzle migration, start Postgres + Mailpit, and migrate**
Run:
```bash
npx vitest run src/lib/settings/__tests__/settings.test.ts
npx drizzle-kit generate
docker-compose up -d
npx drizzle-kit migrate
```
Commit with `git commit -s`.

---

### Task 5: Implement i18n dictionary, append-only audit logger, and central RBAC permission module (TDD)

**Files:**
- Create: `src/messages/en.json`, `src/lib/i18n/index.ts`, `src/lib/audit/index.ts`, `src/lib/permissions/index.ts`, `src/lib/permissions/__tests__/permissions.test.ts`

- [ ] **Step 1: Write failing RBAC tests in `src/lib/permissions/__tests__/permissions.test.ts`**
Cover:
- Cross-network isolation (`actor.networkId !== resource.networkId` always false).
- Inactive/disabled user rejected.
- `Admin` vs `Analyst` vs `Committee member` vs `Member` vs `Portfolio company` across all 25+ actions in `docs/security.md`.
- `Member` document access restricted to `kind === 'deck'` on `visible_to_members` deals.
- `Committee member` access to current committee folder AND historical `reviewedCommitteeIds`, excluding `founder_email`/`founder_phone`.
- `Admin`-only restriction for sending `invested` template.
- Voting blocked when `hasConflict === true` or `review.status === 'closed'`; individual votes hidden while open.

- [ ] **Step 2: Run tests to verify they fail**
Run: `npx vitest run src/lib/permissions/__tests__/permissions.test.ts`

- [ ] **Step 3: Implement `src/messages/en.json`, `src/lib/i18n/index.ts`, `src/lib/audit/index.ts`, and `src/lib/permissions/index.ts`**
Ensure `permissions/index.ts` is pure, type-safe, and serves as the single permission module called by all routes and server actions.

- [ ] **Step 4: Run tests to verify pass and commit**
Run: `npx vitest run src/lib/permissions/__tests__/permissions.test.ts` -> PASS. Commit with `git commit -s`.

---

### Task 6: Implement custom magic-link auth, DB sessions, rate limiter, tenant resolver, and mailer (TDD)

**Files:**
- Create: `src/lib/auth/tokens.ts`, `src/lib/auth/rate-limit.ts`, `src/lib/auth/tenant.ts`, `src/lib/auth/session.ts`, `src/lib/auth/mailer.ts`, `src/lib/auth/__tests__/auth.test.ts`

- [ ] **Step 1: Write failing unit tests in `src/lib/auth/__tests__/auth.test.ts`**
Test token generation/SHA-256 hashing, expiration & single-use checks, sliding-window rate limiter (IP + email limits), and relative `next` redirect sanitization (preventing open redirects).

- [ ] **Step 2: Run tests to verify they fail**
Run: `npx vitest run src/lib/auth/__tests__/auth.test.ts`

- [ ] **Step 3: Implement auth modules**
  - `tokens.ts`: CSPRNG token generation + SHA-256 hashing, 15-min TTL, relative path validator `sanitizeNextPath()`.
  - `rate-limit.ts`: Sliding-window rate limiter keyed by IP + email.
  - `tenant.ts`: `resolvePublicNetwork(hostHeader)` resolving by domain/slug or single-network fallback.
  - `session.ts`: Signed/HTTP-only cookie management, DB `sessions` creation (30-day TTL), `getCurrentSession()` verifying active session + `users.status === 'active'` + loading `committeeIds`, `revokeSession()`, `revokeAllUserSessions(networkId, userId)`.
  - `mailer.ts`: Sends magic-link emails via Resend if `RESEND_API_KEY` is real, else via `nodemailer` to `MAIL_SMTP_URL` (Mailpit) or structured console log without leaking secrets in prod.

- [ ] **Step 4: Run tests to verify pass and commit**
Run: `npx vitest run src/lib/auth/__tests__/auth.test.ts` -> PASS. Commit with `git commit -s`.

---

### Task 7: Implement Lakeside Angel Network seed script & CSV import parser/validator (TDD)

**Files:**
- Create: `src/lib/import/csv.ts`, `src/lib/import/__tests__/csv.test.ts`, `src/db/seed.ts`

- [ ] **Step 1: Write failing tests in `src/lib/import/__tests__/csv.test.ts`**
Test quoted fields, commas inside quotes, header normalization, member CSV row validation (roles, email lowercasing, committee names), and portfolio CSV row validation (currency, amount, sector fallback to `'Other'`, status).

- [ ] **Step 2: Run tests to verify they fail**
Run: `npx vitest run src/lib/import/__tests__/csv.test.ts`

- [ ] **Step 3: Implement `src/lib/import/csv.ts` and `src/db/seed.ts`**
`src/db/seed.ts` seeds Lakeside Angel Network idempotently per `docs/demo-network.md` (network, `network_settings`, 2 committees, 8 folders with template keys, 12 users, 10 theses, 10 seeded deals, sample notes/reviews/conflicts/votes/commitments, 3 portfolio companies + `KopaRide` overdue report, and 9 email templates).

- [ ] **Step 4: Run tests and execute `npm run db:seed` against local Postgres**
Run:
```bash
npx vitest run src/lib/import/__tests__/csv.test.ts
npm run db:seed
```
Commit with `git commit -s`.

---

### Task 8: Build `/login`, `/api/auth/verify`, `/api/auth/logout`, authenticated `/` shell, and `/admin/import`

**Files:**
- Modify: `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`
- Create: `src/app/login/page.tsx`, `src/app/login/actions.ts`, `src/app/api/auth/verify/route.ts`, `src/app/api/auth/logout/route.ts`, `src/app/admin/import/page.tsx`, `src/app/admin/import/actions.ts`

- [ ] **Step 1: Consult `modern-web-guidance` skill for forms, validation, accessible navigation, and table markup**
Run `npx -y modern-web-guidance@latest search` for form validation / accessible status messages and apply best practices.

- [ ] **Step 2: Implement auth routes and login UI**
  - `src/app/login/actions.ts`: `requestMagicLinkAction` (rate-limited by IP + email, creates `verification_tokens` row for active/invited users, sends email, always returns identical generic message).
  - `src/app/login/page.tsx`: Accessible form wrapped in `<Suspense>`, supporting `next` redirect param.
  - `src/app/api/auth/verify/route.ts`: Atomic single-use token verification, activates `invited` user, updates `last_sign_in_at`, creates 30-day DB session, writes `auth.signed_in` audit log, sets `httpOnly` cookie, redirects to `sanitizeNextPath(next)`.
  - `src/app/api/auth/logout/route.ts`: `POST` handler deleting session row, clearing cookie, redirecting to `/login`.

- [ ] **Step 3: Implement authenticated `/` shell and `/admin/import` CSV importer**
  - `src/app/page.tsx`: Dynamic `<Suspense>` boundary reading `getCurrentSession()`, rendering signed-in user identity, role, network name, role-gated navigation links (including `/admin/import` for `admin`), and sign-out form; redirects unauthenticated visitors to `/login`.
  - `src/app/admin/import/page.tsx` & `actions.ts`: Enforces `authorize(actor, 'import.csv')` on server, parses/validates member or portfolio CSV, upserts inside `db.transaction`, writes `users.imported` / `portfolio.imported` audit logs, and returns row counts + validation errors.

- [ ] **Step 4: Run full verification suite**
Run:
```bash
npm run test
npm run typecheck
npm run lint
npm run build
```
Ensure zero errors and clean git commit (`git commit -s`).
